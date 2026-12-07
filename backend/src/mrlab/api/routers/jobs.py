"""Trabajos en segundo plano.

CONTRATO:
- GET /jobs → list[JobSummaryOut] (más recientes primero, sin ``result``).
- GET /jobs/{id} → JobOut (con ``result`` cuando está completado). Inexistente → 404
  TRABAJO_NO_ENCONTRADO en español.
- DELETE /jobs/{id} → JobOut (cancelación: si estaba pendiente queda «cancelado»; si ya corre se
  marca ``cancel_requested`` y se detiene en el siguiente punto de control). Si ya terminó → 409
  TRABAJO_YA_TERMINADO en español.
Los resultados nunca contienen NaN ni infinitos (se envían como null).

``JobOut.result`` es una unión DISCRIMINADA por el campo ``kind`` del resultado (decisión H12,
modifica F41): «comparacion» → ``CompareResult``, «ranking» → ``RankingResult`` y
«avance_por_ventanas» → ``WalkForwardResult``. Con la unión
evaluada en orden, un resultado de ranking con una clave ``items`` se convertía en
``CompareResult`` y perdía sus campos. El resultado de un trabajo de un tipo con modelo
(``TYPED_RESULT_KINDS``) tiene que validar como ese modelo y llevar su mismo ``kind``; si no, es un
error de programación (500). Los trabajos de otros tipos (internos o de prueba) devuelven su
resultado tal cual, fuera del esquema. Para añadir un tipo de resultado: su modelo con
``kind: Literal[...]`` entra en ``JobResult`` y su tipo en ``TYPED_RESULT_KINDS``.
"""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Path
from pydantic import BaseModel, ConfigDict, Field, model_validator
from pydantic.json_schema import SkipJsonSchema

from mrlab.analysis.walkforward import WALKFORWARD_KIND
from mrlab.api.dto import RankingResult, WalkForwardResult
from mrlab.api.errors import json_safe, redact_paths, server_path_replacements
from mrlab.api.jobs import COMPARE_KIND, MAX_RANKING_RESULTS, RANKING_KIND, Job, JobSummary
from mrlab.api.openapi_models import describe
from mrlab.api.routers.backtest import CompareResult
from mrlab.api.schemas import ERROR_RESPONSES, ErrorBody, ErrorResponse
from mrlab.api.state import AppState, get_state
from mrlab.domain.errors import ConfigError

router = APIRouter(tags=["trabajos"])

OK = "Respuesta correcta."
CANCEL_REQUESTED_MESSAGE = (
    "Cancelación solicitada: el trabajo se detendrá en el próximo punto de control."
)
#: Rutas que crean trabajos: cada una documenta sus «errores del trabajo» (F45, H25).
JOB_ROUTES = (
    "POST /api/backtest/compare",
    "POST /api/universe/rank",
    "POST /api/universe/rank/replay",
    "POST /api/walkforward",
)
JOB_NOT_FOUND_404 = {
    "model": ErrorResponse,
    "description": (
        "TRABAJO_NO_ENCONTRADO: el trabajo no existe o se descartó por antigüedad (de los "
        f"rankings se guardan como mucho los {MAX_RANKING_RESULTS} resultados más recientes)."
    ),
}

JOB_FIELDS = {
    "id": "Identificador del trabajo.",
    "kind": (
        "Tipo de trabajo: «comparacion» (comparación de pares), «ranking» (ranking de un "
        "universo) o «avance_por_ventanas» (avance por ventanas). El resultado lleva el mismo "
        "valor en su campo «kind»."
    ),
    "title": "Descripción corta.",
    "status": "Estado: «pendiente», «en_curso», «completado», «error» o «cancelado».",
    "progress": "Progreso de 0 a 1.",
    "message": "Último mensaje de progreso, en español.",
    "created_at": "Creación (UTC, ISO 8601).",
    "started_at": "Inicio de la ejecución (UTC).",
    "finished_at": "Fin de la ejecución (UTC).",
    "cancel_requested": "True si se pidió cancelarlo mientras se ejecutaba.",
    "result": (
        "Resultado (solo si está completado), discriminado por su campo «kind», igual al del "
        "trabajo: «comparacion» → CompareResult (una fila por par, en el orden de la petición); "
        "«ranking» → RankingResult (pares clasificados, descartados y no evaluados, con la familia "
        "de la corrección por pruebas múltiples); «avance_por_ventanas» → WalkForwardResult "
        "(ventanas de estimación, tramos de evaluación y su agregado). Null mientras no termina, "
        "si se canceló o si terminó con error."
    ),
    "error": (
        "Error en español {code, message, details} si terminó con error (sin trazas). Los "
        "códigos posibles son los «errores del trabajo» de la ruta que lo creó (F45)."
    ),
    "synthetic": "True si el resultado usa datos SINTÉTICOS (null mientras no termina).",
    "detail": (
        "Resumen breve del resultado, en español, para distinguir trabajos del mismo tipo en un "
        "listado. Rankings: «ranking 1a2b3c4d · 5 pares clasificados de 91 · m = 182» (los 8 "
        "primeros caracteres del ranking_hash, los pares clasificados, los evaluados y la m de "
        "la familia). Null mientras no termina o si el tipo de trabajo no lo da."
    ),
}


#: Resultado de un trabajo según su campo ``kind`` (decisión H12).
JobResult = Annotated[
    CompareResult | RankingResult | WalkForwardResult, Field(discriminator="kind")
]
#: Tipos de trabajo cuyo resultado tiene modelo en ``JobResult``.
TYPED_RESULT_KINDS = frozenset({COMPARE_KIND, RANKING_KIND, WALKFORWARD_KIND})


class JobOut(Job):
    """Trabajo en segundo plano con su progreso y, al terminar, su resultado o su error."""

    model_config = ConfigDict(json_schema_extra=describe(JOB_FIELDS))

    # La unión discriminada se prueba primero; el diccionario libre (fuera del esquema) solo
    # recoge los resultados de tipos sin modelo (trabajos internos o de prueba).
    result: JobResult | SkipJsonSchema[dict[str, Any]] | None = Field(
        None, union_mode="left_to_right"
    )
    error: ErrorBody | None = None

    @model_validator(mode="after")
    def _result_matches_kind(self) -> JobOut:
        """El resultado de un tipo con modelo es ese modelo y lleva el mismo ``kind``."""
        if self.result is None or self.kind not in TYPED_RESULT_KINDS:
            return self
        result_kind = getattr(self.result, "kind", None)
        if not isinstance(self.result, BaseModel) or result_kind != self.kind:
            raise ValueError(
                f"El resultado del trabajo {self.id} (tipo «{self.kind}») no tiene la forma de su "
                f"tipo (kind del resultado: {result_kind!r})."
            )
        return self


class JobSummaryOut(JobSummary):
    """Resumen de un trabajo (sin el resultado)."""

    model_config = ConfigDict(json_schema_extra=describe(JOB_FIELDS))

    error: ErrorBody | None = None


JOB_ID = Path(..., min_length=1, max_length=64, description="Identificador del trabajo.")


def _out(job: Job, state: AppState) -> JobOut:
    data = job.model_dump()
    paths = server_path_replacements(state.settings)  # nunca rutas locales del servidor
    data["result"] = redact_paths(json_safe(data.get("result")), paths)
    data["error"] = redact_paths(json_safe(data.get("error")), paths)
    data["message"] = redact_paths(data.get("message"), paths)
    return JobOut(**data)


@router.get(
    "/jobs",
    response_model=list[JobSummaryOut],
    summary="Listar trabajos",
    description="Trabajos en segundo plano, los más recientes primero (sin el resultado).",
    response_description=OK,
    responses={500: ERROR_RESPONSES[500]},
)
def list_jobs(state: AppState = Depends(get_state)) -> list[JobSummary]:
    paths = server_path_replacements(state.settings)
    return [
        job.model_copy(
            update={
                "message": redact_paths(job.message, paths),
                "error": redact_paths(json_safe(job.error), paths),
            }
        )
        for job in state.jobs.list()
    ]


@router.get(
    "/jobs/{job_id}",
    response_model=JobOut,
    summary="Consultar un trabajo",
    description=(
        "Estado, progreso y, cuando termina, el resultado o el error (en español, sin trazas). "
        "Consulta periódicamente esta ruta para mostrar el progreso. Un trabajo con estado "
        "«error» lleva su código en error.code: los códigos posibles son los «errores del "
        "trabajo» que documenta la ruta que lo creó ("
        + ", ".join(JOB_ROUTES[:-1])
        + f" y {JOB_ROUTES[-1]}). Cualquier trabajo puede terminar también con "
        "CARPETA_DATOS_SIN_PERMISOS (el servidor no puede escribir en su carpeta de datos) o "
        "ERROR_INTERNO (error inesperado, sin trazas)."
    ),
    response_description=OK,
    responses={404: JOB_NOT_FOUND_404, 422: ERROR_RESPONSES[422], 500: ERROR_RESPONSES[500]},
)
def get_job(job_id: str = JOB_ID, state: AppState = Depends(get_state)) -> JobOut:
    return _out(state.jobs.get(job_id), state)


@router.delete(
    "/jobs/{job_id}",
    response_model=JobOut,
    summary="Cancelar un trabajo",
    description=(
        "Cancela un trabajo pendiente, o pide detener uno en curso (se detiene en el próximo "
        "punto de control y queda «cancelado»). Un trabajo que ya terminó no se puede cancelar "
        "(409)."
    ),
    response_description=OK,
    responses={
        404: ERROR_RESPONSES[404],
        409: {"model": ErrorResponse, "description": "El trabajo ya terminó"},
        422: ERROR_RESPONSES[422],
        500: ERROR_RESPONSES[500],
    },
)
def cancel_job(job_id: str = JOB_ID, state: AppState = Depends(get_state)) -> JobOut:
    try:
        job = state.jobs.cancel(job_id)
    except ConfigError as exc:
        if exc.code != "TRABAJO_YA_TERMINADO":
            raise
        raise HTTPException(
            status_code=409,
            detail={"code": exc.code, "message": exc.message, "details": json_safe(exc.details)},
        ) from exc
    out = _out(job, state)
    if job.cancel_requested and job.status in ("pendiente", "en_curso"):
        out = out.model_copy(update={"message": CANCEL_REQUESTED_MESSAGE})
    return out
