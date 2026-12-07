"""Trabajos en segundo plano con progreso (decisión I2: en proceso, sin Redis ni Celery).

- ``JobManager(max_workers)``: ThreadPoolExecutor. ``submit(kind, fn, *, title, exclusive_kind)``
  donde ``fn(report)`` recibe un callback ``report(progress: float 0..1, message: str)`` y
  devuelve un resultado JSON-serializable (dict/list o modelo pydantic). Devuelve el ``Job``.
- Estados: "pendiente" → "en_curso" → "completado" | "error" | "cancelado".
  Una excepción ``LabError`` deja ``error = {code, message, details}`` (en español); cualquier
  otra excepción deja un error genérico en español (code "ERROR_INTERNO") SIN exponer la traza.
- ``get(job_id)`` (KeyError → el router responde 404 en español), ``list()`` (más recientes
  primero), ``cancel(job_id)`` (solo si está pendiente; si ya corre, marca ``cancel_requested`` y
  el callback ``report`` lanza ``JobCancelled`` en la siguiente llamada).
- Retención: guarda como máximo ``max_jobs`` (default 200) trabajos terminados; los más viejos se
  descartan. Además, ``max_results_by_kind`` (default ``{"ranking": 10, "avance": 10}``,
  decisiones H11 y H56) limita los resultados guardados de un tipo: al terminar un trabajo, si
  hay más trabajos completados de ese tipo que el límite, se descartan los más antiguos (su
  consulta da 404 TRABAJO_NO_ENCONTRADO). Los trabajos de otros tipos no cuentan en ese límite.
  El gestor recuerda el tipo de los últimos trabajos descartados (``MAX_DROPPED_REMEMBERED``),
  así que su 404 dice cómo recuperar el resultado (relanzar el avance, reproducir el ranking)
  también en ``GET /api/jobs/{id}``. Thread-safe
  (lock). ``shutdown()`` cancela los pendientes y pide detener los activos (se detienen en su
  siguiente punto de control).
- Un trabajo a la vez por tipo (decisión H36): ``submit(kind, fn, *, title, exclusive_kind)``
  comprueba, DENTRO del lock en el que encola, que no haya otro trabajo de ``exclusive_kind``
  pendiente o en curso; si lo hay, ``ConfigError`` (``RANKING_EN_CURSO`` para los rankings, 400).
  Dos peticiones simultáneas no pueden pasar las dos.
- ``finished_result(job_id, kind)``: resultado de un trabajo terminado de un tipo dado, para
  exportarlo; si no, ``TRABAJO_NO_ENCONTRADO`` (404), ``TRABAJO_DE_OTRO_TIPO`` (400),
  ``TRABAJO_NO_TERMINADO`` o ``TRABAJO_SIN_RESULTADO`` (409), en español (H36, tabla de A.7).
- Marcas de tiempo UTC (``created_at``, ``started_at``, ``finished_at``) en ISO.
"""

from __future__ import annotations

import logging
import threading
import uuid
from collections.abc import Callable, Mapping
from concurrent.futures import CancelledError, Future, ThreadPoolExecutor
from datetime import UTC, datetime
from typing import Any, Literal, NamedTuple

from pydantic import BaseModel, Field

from mrlab.analysis.ranking import RANKING_KIND
from mrlab.analysis.walkforward import WALKFORWARD_KIND
from mrlab.api.errors import is_permission_error, permission_error_payload
from mrlab.domain.errors import ConfigError, DataError, LabError

logger = logging.getLogger("mrlab.jobs")

INTERNAL_ERROR_MESSAGE = (
    "El trabajo falló por un error interno inesperado. Revisa los registros del servidor."
)

JobStatus = Literal["pendiente", "en_curso", "completado", "error", "cancelado"]
ProgressCallback = Callable[[float, str], None]
_FINISHED = frozenset({"completado", "error", "cancelado"})
_ACTIVE = frozenset({"pendiente", "en_curso"})

#: Tipos de trabajo de la API (el resultado lleva el mismo valor en su campo ``kind``, H12).
COMPARE_KIND = "comparacion"
JOB_KINDS = (COMPARE_KIND, RANKING_KIND, WALKFORWARD_KIND)

#: Resultados de ranking que se guardan en memoria (hasta ≈ 2 MB cada uno; decisiones H11 y H42).
MAX_RANKING_RESULTS = 10
#: Resultados del avance por ventanas que se guardan en memoria (decisión H56): de 2,5 a 6,9 MB
#: de JSON cada uno con 7.560 a 20.000 observaciones (≈ 20 MB de memoria del proceso con
#: 20.000). Antes no tenían límite propio y podían acumularse hasta ``max_jobs`` = 200.
MAX_WALKFORWARD_RESULTS = 10
DEFAULT_MAX_RESULTS_BY_KIND: dict[str, int] = {
    RANKING_KIND: MAX_RANKING_RESULTS,
    WALKFORWARD_KIND: MAX_WALKFORWARD_RESULTS,
}
#: Trabajos descartados cuyo tipo se recuerda para el mensaje del 404 (solo id → tipo).
MAX_DROPPED_REMEMBERED = 1_000


class KindText(NamedTuple):
    """Cómo nombrar un tipo de trabajo en los mensajes (en español)."""

    name: str  # «ranking»
    noun: str  # «el ranking» (con artículo, en minúscula)
    pronoun: str  # «lo» (exportarlo) o «la» (exportarla)
    not_found_hint: str = ""  # qué hacer si el trabajo ya no existe


KIND_TEXTS: dict[str, KindText] = {
    COMPARE_KIND: KindText("comparación", "la comparación", "la"),
    RANKING_KIND: KindText(
        "ranking",
        "el ranking",
        "lo",
        "Vuelve a calcular el ranking enviando ranking_config.json a "
        "POST /api/universe/rank/replay.",
    ),
    WALKFORWARD_KIND: KindText(
        "avance por ventanas",
        "el avance por ventanas",
        "lo",
        "El servidor solo guarda los últimos resultados del avance por ventanas: vuelve a "
        "calcularlo con POST /api/walkforward y la misma configuración fijada (el resultado es "
        "el mismo), o descarga su ZIP con POST /api/walkforward/export.",
    ),
}

#: Código y mensaje del 400 cuando ya hay un trabajo de un tipo exclusivo (decisión H36).
EXCLUSIVE_ERRORS: dict[str, tuple[str, str]] = {
    RANKING_KIND: (
        "RANKING_EN_CURSO",
        "Ya se está calculando un ranking: espera a que termine o cancélalo.",
    ),
}
CANCEL_PENDING_NOTE = " Su cancelación ya se pidió: se detendrá en el próximo punto de control."
NOT_FOUND_MESSAGE = "No existe el trabajo «{job_id}» (puede haberse descartado por antigüedad)."


def kind_text(kind: str) -> KindText:
    """Textos de un tipo de trabajo; uno genérico («el trabajo») si no es de la API."""
    return KIND_TEXTS.get(kind, KindText(kind, "el trabajo", "lo"))


def _percent(progress: float) -> str:
    return f"{round(100 * min(1.0, max(0.0, progress)))} %"


def _now() -> datetime:
    return datetime.now(UTC)


def _describe(describe: Callable[[dict[str, Any]], str | None] | None, result: Any) -> str | None:
    """Resumen del resultado para los listados; nunca hace fallar el trabajo."""
    if describe is None or not isinstance(result, dict):
        return None
    try:
        return describe(result)
    except Exception:  # noqa: BLE001 - un resumen roto no invalida el resultado
        return None


class JobCancelled(Exception):
    """Se lanza dentro del trabajo cuando se pidió cancelarlo."""


class Job(BaseModel):
    id: str
    kind: str
    title: str
    status: JobStatus = "pendiente"
    progress: float = 0.0
    message: str = ""
    created_at: datetime
    started_at: datetime | None = None
    finished_at: datetime | None = None
    cancel_requested: bool = False
    result: Any = None
    error: dict[str, Any] | None = None
    #: True/False según el resultado (``result["synthetic"]``); None mientras no termina.
    synthetic: bool | None = None
    #: Resumen breve del resultado para los listados (p. ej. el hash y m de un ranking), que da
    #: la función ``describe`` de ``submit``; None mientras no termina o si no hay función.
    detail: str | None = None


class JobSummary(BaseModel):
    """Vista sin ``result`` (para listados)."""

    id: str
    kind: str
    title: str
    status: JobStatus
    progress: float
    message: str
    created_at: datetime
    finished_at: datetime | None = None
    error: dict[str, Any] | None = Field(default=None)
    synthetic: bool | None = None
    detail: str | None = None


class JobManager:
    def __init__(
        self,
        max_workers: int = 2,
        max_jobs: int = 200,
        max_results_by_kind: Mapping[str, int] | None = None,
    ):
        self.max_workers = max_workers
        self.max_jobs = max_jobs
        #: Máximo de trabajos COMPLETADOS (con resultado) que se guardan de cada tipo.
        self.max_results_by_kind: dict[str, int] = dict(
            DEFAULT_MAX_RESULTS_BY_KIND if max_results_by_kind is None else max_results_by_kind
        )
        self._lock = threading.Lock()
        self._jobs: dict[str, Job] = {}
        #: id → tipo de los últimos trabajos descartados (para el 404; los más viejos salen).
        self._dropped: dict[str, str] = {}
        self._futures: dict[str, Future] = {}
        self._executor = ThreadPoolExecutor(max_workers=max_workers, thread_name_prefix="mrlab-job")

    # ------------------------------------------------------------------ helpers

    def _update(self, job_id: str, **changes: Any) -> None:
        with self._lock:
            job = self._jobs.get(job_id)
            if job is not None:
                self._jobs[job_id] = job.model_copy(update=changes)

    def _drop(self, job_id: str) -> None:
        job = self._jobs.pop(job_id, None)
        self._futures.pop(job_id, None)
        if job is not None:
            self._dropped[job_id] = job.kind
            while len(self._dropped) > MAX_DROPPED_REMEMBERED:
                del self._dropped[next(iter(self._dropped))]

    def _prune(self) -> None:
        """Descarta los trabajos terminados que sobran (llamar con el lock tomado)."""
        for kind, limit in self.max_results_by_kind.items():
            kept = [j for j in self._jobs.values() if j.kind == kind and j.status == "completado"]
            excess = len(kept) - max(0, limit)
            if excess > 0:
                for job in sorted(kept, key=lambda j: j.created_at)[:excess]:
                    self._drop(job.id)
        finished = [j for j in self._jobs.values() if j.status in _FINISHED]
        excess = len(finished) - self.max_jobs
        if excess > 0:
            for job in sorted(finished, key=lambda j: j.created_at)[:excess]:
                self._drop(job.id)

    def _run(
        self,
        job_id: str,
        fn: Callable[[ProgressCallback], Any],
        describe: Callable[[dict[str, Any]], str | None] | None = None,
    ) -> None:
        with self._lock:
            job = self._jobs[job_id]
            if job.status == "cancelado":
                return
            self._jobs[job_id] = job.model_copy(update={"status": "en_curso", "started_at": _now()})

        def report(progress: float, message: str = "") -> None:
            with self._lock:
                current = self._jobs[job_id]
                if current.cancel_requested:
                    raise JobCancelled()
                self._jobs[job_id] = current.model_copy(
                    update={"progress": min(1.0, max(0.0, float(progress))), "message": message}
                )

        try:
            result = fn(report)
            if isinstance(result, BaseModel):
                result = result.model_dump(mode="json")
            synthetic = result.get("synthetic") if isinstance(result, dict) else None
            self._update(
                job_id,
                status="completado",
                progress=1.0,
                result=result,
                synthetic=bool(synthetic) if synthetic is not None else None,
                detail=_describe(describe, result),
                finished_at=_now(),
                message="Trabajo completado.",
            )
        except JobCancelled:
            self._update(
                job_id, status="cancelado", finished_at=_now(), message="Trabajo cancelado."
            )
        except LabError as exc:
            self._update(
                job_id, status="error", error=exc.to_dict(), finished_at=_now(), message=exc.message
            )
        except OSError as exc:
            if not is_permission_error(exc):
                logger.exception("Error no controlado en el trabajo %s", job_id)
                self._fail(job_id)
                return
            error = permission_error_payload(exc, [])["error"]
            self._update(
                job_id, status="error", error=error, finished_at=_now(), message=error["message"]
            )
        except Exception:  # noqa: BLE001 - nunca exponer la traza al cliente
            logger.exception("Error no controlado en el trabajo %s", job_id)
            self._update(
                job_id,
                status="error",
                finished_at=_now(),
                error={"code": "ERROR_INTERNO", "message": INTERNAL_ERROR_MESSAGE, "details": {}},
                message=INTERNAL_ERROR_MESSAGE,
            )
        finally:
            with self._lock:
                self._prune()

    def _fail(self, job_id: str) -> None:
        self._update(
            job_id,
            status="error",
            finished_at=_now(),
            error={"code": "ERROR_INTERNO", "message": INTERNAL_ERROR_MESSAGE, "details": {}},
            message=INTERNAL_ERROR_MESSAGE,
        )

    # ------------------------------------------------------------------ API pública

    def submit(
        self,
        kind: str,
        fn: Callable[[ProgressCallback], Any],
        *,
        title: str = "",
        exclusive_kind: str | None = None,
        describe: Callable[[dict[str, Any]], str | None] | None = None,
    ) -> Job:
        """Crea y encola un trabajo. Con ``exclusive_kind``, la comprobación de que no haya otro
        trabajo de ese tipo pendiente o en curso y el encolado ocurren bajo el MISMO lock: de dos
        llamadas simultáneas, solo una encola su trabajo (decisión H36). La otra recibe
        ``ConfigError`` (``RANKING_EN_CURSO`` para ``exclusive_kind="ranking"``).

        ``describe`` resume el resultado terminado en ``detail`` (para distinguir trabajos del
        mismo tipo en los listados); si falla, el trabajo termina igual, sin resumen."""
        if exclusive_kind is not None and exclusive_kind not in EXCLUSIVE_ERRORS:
            raise ValueError(
                f"exclusive_kind «{exclusive_kind}» no tiene un error registrado en "
                "EXCLUSIVE_ERRORS (código y mensaje en español)."
            )
        job = Job(id=uuid.uuid4().hex, kind=kind, title=title or kind, created_at=_now())
        with self._lock:
            if exclusive_kind is not None:
                busy = self._active_of_kind(exclusive_kind)
                if busy is not None:
                    raise self._busy_error(exclusive_kind, busy)
            self._jobs[job.id] = job
            self._futures[job.id] = self._executor.submit(self._run, job.id, fn, describe)
        return job

    def _active_of_kind(self, kind: str) -> Job | None:
        """El trabajo más antiguo de ``kind`` pendiente o en curso (llamar con el lock)."""
        active = [j for j in self._jobs.values() if j.kind == kind and j.status in _ACTIVE]
        return min(active, key=lambda j: j.created_at) if active else None

    @staticmethod
    def _busy_error(kind: str, busy: Job) -> ConfigError:
        code, message = EXCLUSIVE_ERRORS[kind]
        if busy.cancel_requested:
            message += CANCEL_PENDING_NOTE
        return ConfigError(
            message,
            code=code,
            details={
                "job_id": busy.id,
                "kind": busy.kind,
                "status": busy.status,
                "progress": busy.progress,
                "status_url": f"/api/jobs/{busy.id}",
            },
        )

    @staticmethod
    def _not_found(job_id: str, kind: str | None = None) -> DataError:
        message = NOT_FOUND_MESSAGE.format(job_id=job_id)
        hint = kind_text(kind).not_found_hint if kind else ""
        return DataError(
            f"{message} {hint}" if hint else message,
            code="TRABAJO_NO_ENCONTRADO",
            details={"job_id": job_id},
        )

    def get(self, job_id: str) -> Job:
        with self._lock:
            job = self._jobs.get(job_id)
            dropped = self._dropped.get(job_id)
        if job is None:
            # Si se descartó por la retención, el mensaje dice cómo recuperarlo (H56).
            raise self._not_found(job_id, dropped)
        return job

    def finished_result(self, job_id: str, kind: str) -> Any:
        """Resultado (JSON) de un trabajo terminado de tipo ``kind``, para exportarlo (H36).

        Errores en español (tabla de A.7):
        - no existe o se descartó por antigüedad → DataError ``TRABAJO_NO_ENCONTRADO`` (404),
          con lo que hay que hacer para recuperarlo (en un ranking: ``/universe/rank/replay``);
        - es de otro tipo → ConfigError ``TRABAJO_DE_OTRO_TIPO`` (400);
        - pendiente o en curso → ConfigError ``TRABAJO_NO_TERMINADO`` (409);
        - cancelado, con error o sin resultado → ConfigError ``TRABAJO_SIN_RESULTADO`` (409).
        """
        with self._lock:
            job = self._jobs.get(job_id)
        if job is None:
            raise self._not_found(job_id, kind)
        text = kind_text(kind)
        base = {"job_id": job_id, "kind": job.kind, "status": job.status}
        if job.kind != kind:
            raise ConfigError(
                f"El trabajo {job_id} es de tipo «{job.kind}»: solo se pueden exportar como "
                f"{text.name} los trabajos de tipo «{kind}».",
                code="TRABAJO_DE_OTRO_TIPO",
                details={**base, "kind_esperado": kind},
            )
        subject = text.noun[:1].upper() + text.noun[1:]
        if job.status in _ACTIVE:
            where = (
                f"aún se está calculando ({_percent(job.progress)})"
                if job.status == "en_curso"
                else "aún está en espera de empezar a calcularse"
            )
            raise ConfigError(
                f"{subject} {where}: espera a que termine para exportar{text.pronoun}.",
                code="TRABAJO_NO_TERMINADO",
                details={**base, "progress": job.progress},
            )
        if job.status != "completado" or job.result is None:
            error_code = (job.error or {}).get("code")
            reason = f" (código {error_code})" if error_code else ""
            raise ConfigError(
                f"{subject} terminó con estado «{job.status}»{reason} y no tiene resultado que "
                "exportar.",
                code="TRABAJO_SIN_RESULTADO",
                details={**base, "error_code": error_code},
            )
        return job.result

    def list(self) -> list[JobSummary]:
        with self._lock:
            jobs = sorted(self._jobs.values(), key=lambda j: j.created_at, reverse=True)
        return [
            JobSummary(**j.model_dump(exclude={"result", "started_at", "cancel_requested"}))
            for j in jobs
        ]

    def cancel(self, job_id: str) -> Job:
        self.get(job_id)  # 404 si no existe
        with self._lock:
            # El estado se comprueba DENTRO del lock: si el trabajo terminó entre la consulta y
            # este punto, se responde «ya terminó» en lugar de marcar cancel_requested.
            job = self._jobs.get(job_id)
            if job is None:
                raise self._not_found(job_id)
            if job.status in _FINISHED:
                raise ConfigError(
                    f"El trabajo ya terminó (estado: {job.status}); no se puede cancelar.",
                    code="TRABAJO_YA_TERMINADO",
                    details={"job_id": job_id, "status": job.status},
                )
            future = self._futures.get(job_id)
            if future is not None and future.cancel():
                self._jobs[job_id] = self._jobs[job_id].model_copy(
                    update={
                        "status": "cancelado",
                        "finished_at": _now(),
                        "message": "Trabajo cancelado.",
                    }
                )
            else:
                self._jobs[job_id] = self._jobs[job_id].model_copy(
                    update={"cancel_requested": True}
                )
            return self._jobs[job_id]

    def wait(self, job_id: str, timeout: float | None = None) -> Job:
        self.get(job_id)
        with self._lock:
            future = self._futures.get(job_id)
        if future is not None:
            try:
                future.result(timeout=timeout)
            except CancelledError:
                pass
        return self.get(job_id)

    def shutdown(self) -> None:
        """Detiene el gestor: cancela los pendientes y pide detener los que están en curso (se
        detienen en su siguiente punto de control, p. ej. entre dos pares de una comparación), en
        lugar de esperar a que terminen (decisión F38)."""
        with self._lock:
            running = [j for j in self._jobs.values() if j.status == "en_curso"]
            for job in running:
                self._jobs[job.id] = job.model_copy(update={"cancel_requested": True})
        if running:
            logger.warning(
                "Deteniendo el servidor: cancelando %d trabajo(s) en curso…", len(running)
            )
        self._executor.shutdown(wait=True, cancel_futures=True)
        with self._lock:
            for job_id, job in list(self._jobs.items()):
                if job.status == "pendiente":
                    self._jobs[job_id] = job.model_copy(
                        update={
                            "status": "cancelado",
                            "finished_at": _now(),
                            "message": "Servidor detenido.",
                        }
                    )
