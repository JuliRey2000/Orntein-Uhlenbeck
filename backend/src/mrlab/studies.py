"""Estudios: configuración congelada y registro persistente de la prueba (sección 8.1, decisión S10).

Un estudio es la ÚNICA vía de la API para ejecutar el segmento de prueba. Se guarda en
``<studies_dir>/<id>.json`` y sobrevive a reinicios (a diferencia de ``RunConfig.test_history``,
que viaja dentro del archivo; ver S10a/S10b).

Reglas (CONTRATO):
- ``create(config, data, name)``: ejecuta ``run_pair(config, data, include_test=False)`` para
  fijar instantáneas (``snapshot_id``) y el split congelado; guarda el RunConfig devuelto (con
  ``include_test=False`` y ``test_history`` vacío). Rechaza (ConfigError en español) un config con
  ``include_test=True``: la prueba se ejecuta solo con ``run_test``.
- ``update_config(id, strategy=None, costs=None, analysis=None)``: solo cambian parámetros; los
  datos (pair, snapshots, frozen_split) NO cambian (para otro par se crea otro estudio). Cada
  cambio queda en ``changes`` (qué campos, hash antes/después, fecha). Si la prueba ya se vio
  (``test_runs`` no vacío) y el hash cambia → ``contaminated = True`` PERMANENTE con
  ``contamination_reason`` en español ("se modificaron umbrales después de ver la prueba").
  Cambiar ``analysis`` (p. ej. α, ventana) también cuenta.
- ``run_test(id, data)``: ejecuta ``run_pair`` con la configuración actual e ``include_test=True``
  y ``test_history`` = hashes de ``test_runs``; registra la ejecución (hash, fecha); si el hash
  difiere de ejecuciones anteriores → contaminado (el runner ya lo detecta con test_history;
  combina ambas señales). Devuelve (Study, RunResult) con ``result.test_contaminated`` igual al
  estado del estudio (True si contaminado por cualquiera de las dos vías).
- ``result(id, data, include_test)``: re-ejecuta (determinista, desde caché) para exportar o
  mostrar; ``include_test`` solo permitido si ya se ejecutó la prueba (si no → ConfigError
  "ejecuta primero la prueba"). El RunResult refleja ``contaminated``.
- ``get``, ``list`` (más recientes primero), ``delete``. Id = uuid4 hex; ids con otro formato →
  DataError(code="ESTUDIO_NO_ENCONTRADO") (evita rutas peligrosas). Escritura atómica
  (temporal + os.replace) y lock por proceso. Marcas de tiempo UTC ISO.

Precisiones de la implementación (decisiones de la fase 2 sobre estudios; ver DECISIONS.md):
- Identidad: los hashes de ``changes`` (``hash_before``/``hash_after``) son los de la
  configuración guardada (``include_test=False``). Los de ``test_runs`` son los de la
  configuración CON la prueba (``include_test=True``), los mismos que registra
  ``RunConfig.test_history`` y que compara el runner. ``StudyChange.test_hash_after`` guarda la
  versión «con prueba» del hash posterior a un cambio.
- Historial que se pasa al runner (``history_hashes``): hashes de ``test_runs`` más los
  ``test_hash_after`` de los cambios hechos DESPUÉS de ver la prueba. Solo un estudio
  contaminado tiene estos últimos, así que no crea falsos positivos, y la marca se conserva al
  reproducir el ``run_config.json`` exportado fuera del estudio (incluso si se volvió a la
  configuración original).
- ``create`` importa el ``test_history`` que traiga la configuración (la prueba ya se vio, p. ej.
  con la demo de la fase 1): esas ejecuciones quedan en ``test_runs`` con ``source =
  "run_config"`` y, si alguna es de otra configuración, el estudio nace contaminado. Así un
  estudio nuevo nunca «lava» un historial existente.
- ``create`` también importa las ejecuciones de la prueba de OTROS estudios (incluidos los
  eliminados) del mismo par (mismas series A y B, en cualquier orden, sin distinguir mayúsculas)
  cuyo periodo de prueba se solapa con el del estudio nuevo, con ``source = "otro_estudio"``. Si
  alguna es de otra configuración, el estudio nace contaminado: crear un estudio nuevo (o borrar
  el anterior y volver a crearlo) con umbrales ajustados después de ver la prueba no «lava» la
  marca. Con la misma configuración (mismo hash) no hay contaminación.
- ``delete`` de un estudio con ejecuciones propias de la prueba lo quita de la lista pero conserva
  su registro en ``<studies_dir>/eliminados/`` (solo para la regla anterior); los demás se borran.
- ``update_config`` rechaza cambiar ``analysis.split`` (``DIVISION_CONGELADA``): la división
  está congelada en ``frozen_split`` y cambiarla no tendría efecto. Un cambio sin diferencias no
  se registra.
- ``apply_config_update(id, sections, threshold_tuning, data)`` (revisión de la fase 4, H55):
  ``sections(config)`` calcula las secciones nuevas DENTRO del lock del estudio a partir de la
  configuración guardada (dos cambios parciales simultáneos no se pisan) y devuelve el cambio
  registrado por esa llamada. Con ``data``, un cambio del análisis que conserva
  ``analysis.fdr_family`` repite el análisis de formación (``analyze_config``) antes de
  escribir: ``FAMILIA_FDR_NO_COINCIDE`` deja el estudio intacto, como al crearlo.
- Procedencia de los umbrales (fase 4, decisiones H28 y H33; sección D.3 del diseño):
  ``update_config(..., threshold_tuning=registro)`` SUSTITUYE ``config.threshold_tuning`` (con
  ``None`` se borra; si no se pasa, se conserva). El registro no forma parte del hash, así que
  por sí solo no es un cambio de parámetros: ``_changed_fields`` sigue mirando solo ``analysis``,
  ``strategy`` y ``costs``, no contamina la prueba y no crea una entrada de parámetros. Se anota
  en ``changes`` como «procedencia de los umbrales actualizada» (``kind = "procedencia"``,
  ``fields = ["threshold_tuning"]``, mismo hash antes y después). Si llega junto con umbrales
  nuevos, la entrada es la del cambio de parámetros (``kind = "parametros"``), que además nombra
  ``threshold_tuning``, y los umbrales cuentan como siempre: después de ver la prueba, la
  contaminan (S10).
- ``run_test`` exige que haya algo que probar: periodo de prueba no vacío (``SIN_PERIODO_PRUEBA``)
  y estrategia permitida (``AnalysisBlocked PRUEBA_NO_SIMULABLE``, con los motivos). En esos
  casos no registra ninguna ejecución.
- ``result(include_test=True)`` con una configuración cuyo hash aún no figura en ``test_runs``
  (se cambió después de ver la prueba) es una ejecución nueva de la prueba: se registra con
  ``source = "exportacion"`` (el estudio ya está contaminado por el cambio).
- El RunResult de ``run_test`` y ``result`` lleva ``test_contamination_note`` con el origen y
  el motivo de la marca (la exportación lo usa en el LEEME).
- Lock: uno por proceso y carpeta para leer y escribir archivos, y otro por estudio que
  serializa las operaciones de lectura-modificación-escritura (incluido el cálculo de
  ``run_test``) sin bloquear los demás estudios.

Revisión adversarial de la fase 2 (decisiones F24–F27):
- La prueba de un par y periodo se evalúa una sola vez (F24): al ejecutarla se importan las
  ejecuciones ajenas anteriores a la PRIMERA ejecución propia (``_test_cutoff``), no solo las
  anteriores a fijar la configuración. Varios estudios pre-registrados con umbrales distintos ya
  no quedan todos «no contaminados».
- Periodo de prueba reservado (F25, ``guard_reserved_test``): mientras un estudio no ejecutó su
  prueba, ninguna ejecución sin la prueba del mismo par (fuera de ese estudio, o la formación y la
  validación de otro estudio) puede mostrar fechas de su periodo de prueba
  (``PERIODO_DE_PRUEBA_RESERVADO``). Y al revés: un estudio nuevo no puede tener su prueba en
  fechas que otro estudio del par (también eliminado) ya mostró como formación o validación
  (``PRUEBA_YA_MOSTRADA``); un estudio antiguo en esa situación no reserva su periodo.
- Reproducir la prueba (F26, ``replay_test``): solo si el registro tiene una ejecución REAL
  (``prueba`` o ``exportacion``) con ese hash; el historial, la marca y la nota salen del
  registro, no del ``test_history`` del archivo.
- Exportar con la estrategia bloqueada (F27): ``result(include_test=True)`` exporta sin la prueba
  y con la marca del registro en lugar de fallar.
"""

from __future__ import annotations

import contextlib
import logging
import os
import re
import tempfile
import threading
import uuid
from collections.abc import Callable, Iterable, Iterator, Mapping
from datetime import UTC, date, datetime
from enum import Enum
from pathlib import Path
from typing import Any, Literal, NamedTuple

from pydantic import BaseModel, Field, ValidationError

from mrlab.analysis.pair_pipeline import STRATEGY_BLOCKING_CODES, AnalysisConfig, PairStatus
from mrlab.analysis.runner import RunResult, analyze_config, run_pair
from mrlab.data.service import DataService
from mrlab.domain.errors import AnalysisBlocked, ConfigError, DataError, LabError
from mrlab.domain.models import Segment
from mrlab.reporting.run_config import RunConfig, ThresholdTuningRecord, config_hash
from mrlab.strategy.params import CostParams, StrategyParams

logger = logging.getLogger("mrlab.studies")

_ID_RE = re.compile(r"^[0-9a-f]{32}$")
_SUFFIX = ".json"
#: Subcarpeta con el registro de los estudios eliminados cuya prueba ya se vio.
DELETED_DIR = "eliminados"

TestRunSource = Literal["prueba", "exportacion", "run_config", "otro_estudio"]
ChangeKind = Literal["parametros", "procedencia"]
#: Texto del historial para un cambio que solo actualiza la procedencia de los umbrales.
PROVENANCE_CHANGE_NOTE = "procedencia de los umbrales actualizada"
#: Campo de procedencia que ``update_config`` puede sustituir (fuera del hash).
THRESHOLD_TUNING_FIELD = "threshold_tuning"


class _Keep(Enum):
    """Marca de «no cambiar» para los argumentos que admiten ``None`` como valor."""

    KEEP = "conservar"


KEEP = _Keep.KEEP

#: Regla de la prueba (para la interfaz y la API).
STUDY_RULE_NOTE = (
    "La prueba fuera de muestra se ejecuta solo dentro de un estudio, con la configuración "
    "congelada. Ver la prueba y después cambiar cualquier parámetro (umbrales, costes o análisis) "
    "marca el estudio como «prueba contaminada» de forma permanente, también en las "
    "exportaciones: sus resultados dejan de ser una evaluación fuera de muestra."
)


class StudyChange(BaseModel):
    """Cambio de configuración registrado en un estudio."""

    at: datetime = Field(description="Fecha y hora del cambio (UTC)")
    fields: list[str] = Field(description="Campos modificados (p. ej. strategy.entry_z)")
    hash_before: str = Field(description="Hash de la configuración guardada antes del cambio")
    hash_after: str = Field(description="Hash de la configuración guardada después del cambio")
    after_test: bool = Field(description="True si el cambio se hizo después de ver la prueba")
    test_hash_after: str | None = Field(
        None,
        description=(
            "Hash de la nueva configuración CON la prueba incluida (el que registra "
            "test_history); solo en cambios hechos después de ver la prueba"
        ),
    )
    kind: ChangeKind = Field(
        "parametros",
        description=(
            "parametros: cambio de parámetros (cuenta para la prueba); procedencia: solo se "
            "actualizó la procedencia de los umbrales (threshold_tuning), que no forma parte del "
            "hash ni contamina la prueba"
        ),
    )
    note: str | None = Field(
        None, description="Nota del historial (p. ej. «procedencia de los umbrales actualizada»)"
    )


class StudyTestRun(BaseModel):
    """Ejecución registrada de la prueba fuera de muestra."""

    at: datetime = Field(description="Fecha y hora de la ejecución (UTC)")
    config_hash: str = Field(description="Hash de la configuración con la que se ejecutó")
    source: TestRunSource = Field(
        "prueba",
        description=(
            "prueba: ejecución pedida; exportacion: ejecución al exportar con una configuración "
            "nueva; run_config: ejecución anterior importada del test_history del run_config.json; "
            "otro_estudio: ejecución de otro estudio del mismo par con un periodo de prueba que "
            "se solapa"
        ),
    )
    study_id: str | None = Field(
        None, description="Estudio donde se ejecutó (solo para source = otro_estudio)"
    )


class Study(BaseModel):
    id: str = Field(description="Identificador del estudio (32 caracteres hexadecimales)")
    name: str = Field(description="Nombre del estudio")
    created_at: datetime = Field(description="Creación (UTC)")
    updated_at: datetime = Field(description="Última modificación (UTC)")
    config: RunConfig = Field(
        description=(
            "Configuración congelada: instantáneas de datos y fechas de corte fijas; los "
            "parámetros solo cambian con PUT /api/studies/{id}/config (y quedan registrados)"
        )
    )
    test_runs: list[StudyTestRun] = Field(
        default_factory=list, description="Ejecuciones registradas de la prueba"
    )
    changes: list[StudyChange] = Field(
        default_factory=list, description="Cambios de configuración registrados"
    )
    contaminated: bool = Field(
        False, description="True si la prueba está contaminada (marca permanente)"
    )
    contamination_reason: str | None = Field(
        None, description="Motivo de la contaminación, en español"
    )

    @property
    def test_viewed(self) -> bool:
        """True si la prueba de este par y periodo ya se vio (aquí, en otro estudio o según el
        historial del run_config.json)."""
        return bool(self.test_runs)

    @property
    def test_run_here(self) -> bool:
        """True si la prueba se ejecutó en ESTE estudio (pedida o al exportar)."""
        return any(r.source in ("prueba", "exportacion") for r in self.test_runs)

    @property
    def symbols(self) -> tuple[str, str]:
        return self.config.pair.a.symbol, self.config.pair.b.symbol

    def history_hashes(self) -> list[str]:
        """Historial para el runner: ejecuciones de la prueba y configuraciones posteriores."""
        hashes = [r.config_hash for r in self.test_runs]
        hashes += [c.test_hash_after for c in self.changes if c.after_test and c.test_hash_after]
        return list(dict.fromkeys(hashes))


# --------------------------------------------------------------------------- utilidades


def _now() -> datetime:
    return datetime.now(UTC)


def _date_text(when: datetime) -> str:
    return when.astimezone(UTC).strftime("%Y-%m-%d %H:%M UTC")


def _lower_first(text: str) -> str:
    return text[:1].lower() + text[1:]


def hash_with_test(config: RunConfig) -> str:
    """Hash de la configuración con la prueba incluida (el que registra ``test_history``)."""
    return config_hash(config.model_copy(update={"include_test": True, "config_hash": None}))


def _stored_hash(config: RunConfig) -> str:
    return config_hash(config.model_copy(update={"include_test": False, "config_hash": None}))


def _flatten(value: Any, prefix: str) -> dict[str, Any]:
    if isinstance(value, dict):
        out: dict[str, Any] = {}
        for key, item in value.items():
            out.update(_flatten(item, f"{prefix}.{key}"))
        return out
    return {prefix: value}


def _changed_fields(before: RunConfig, after: RunConfig) -> list[str]:
    fields: list[str] = []
    for section in ("analysis", "strategy", "costs"):
        old = _flatten(getattr(before, section).model_dump(mode="json"), section)
        new = _flatten(getattr(after, section).model_dump(mode="json"), section)
        fields += [k for k in sorted(set(old) | set(new)) if old.get(k) != new.get(k)]
    return fields


def _not_found(study_id: Any) -> DataError:
    shown = str(study_id)
    if len(shown) > 64:
        shown = shown[:63] + "…"
    return DataError(
        f"No existe el estudio «{shown}». Los identificadores de estudio tienen 32 caracteres "
        "hexadecimales; consulta la lista de estudios.",
        code="ESTUDIO_NO_ENCONTRADO",
        details={"study_id": shown},
    )


def pair_key(refs: Iterable[tuple[str, str]]) -> frozenset[tuple[str, str]]:
    """Identidad de un par a partir de (proveedor, símbolo) de A y B, en cualquier orden."""
    return frozenset(
        (provider.strip().lower(), symbol.strip().upper()) for provider, symbol in refs
    )


def _pair_key(config: RunConfig) -> frozenset[tuple[str, str]]:
    """Identidad del par analizado (series A y B, en cualquier orden)."""
    return pair_key((ref.provider, ref.symbol) for ref in (config.pair.a, config.pair.b))


def _test_start(study: Study) -> date:
    split = study.config.frozen_split
    assert split is not None and split.test_start is not None
    return split.test_start


def _test_overlaps(x: RunConfig, y: RunConfig) -> bool:
    sx, sy = x.frozen_split, y.frozen_split
    if sx is None or sy is None:
        return False
    if None in (sx.test_start, sx.test_end, sy.test_start, sy.test_end):
        return False
    return sx.test_start <= sy.test_end and sy.test_start <= sx.test_end  # type: ignore[operator]


def _test_cutoff(study: Study, now: datetime) -> datetime:
    """Hasta cuándo cuentan las ejecuciones de la prueba de OTROS estudios del mismo par.

    La prueba de un par y periodo se evalúa una sola vez: cuenta toda ejecución ajena anterior a
    la primera ejecución PROPIA de este estudio (o a ahora, si aún no la tiene), aunque la
    configuración de este estudio se hubiera fijado antes. Las ejecuciones ajenas posteriores no
    afectan a este estudio: su evaluación fue la primera (decisión F24)."""
    own = [r.at for r in study.test_runs if r.source in ("prueba", "exportacion")]
    return min(own) if own else now


def shown_range(result: RunResult) -> tuple[date, date] | None:
    """Fechas que una ejecución SIN la prueba muestra o simula (gráficos, formación y validación).

    Si la división tiene periodo de prueba, los gráficos terminan al final de la validación (F5);
    si no lo tiene (p. ej. 80/20/0), muestran todos los datos. None si no hubo división."""
    analysis = result.analysis
    split = analysis.split
    if split is None:
        return None
    index = analysis.aligned.prices.index if analysis.aligned is not None else None
    has_index = index is not None and len(index) > 0
    start = index[0].date() if has_index else split.train_start
    if split.n_test > 0 and split.test_start is not None:
        end = split.validation_end or split.train_end
    else:
        end = index[-1].date() if has_index else (split.validation_end or split.train_end)
    return start, end


def _study_shown_range(study: Study) -> tuple[date, date] | None:
    """Fechas que un estudio muestra sin la prueba: de la formación al final de la validación."""
    split = study.config.frozen_split
    if split is None:
        return None
    return split.train_start, split.validation_end or split.train_end


class _StoredStudy(NamedTuple):
    study: Study
    deleted: bool


def _shown_by_older(target: _StoredStudy, same_pair: list[_StoredStudy]) -> _StoredStudy | None:
    """Estudio anterior del mismo par cuya formación/validación incluye la prueba de ``target``."""
    split = target.study.config.frozen_split
    if split is None or split.test_start is None or split.test_end is None:
        return None
    for other in same_pair:
        if other.study.id == target.study.id or other.study.created_at >= target.study.created_at:
            continue
        shown = _study_shown_range(other.study)
        if shown is not None and split.test_start <= shown[1] and shown[0] <= split.test_end:
            return other
    return None


def _pending_tests(
    same_pair: list[_StoredStudy], start: date, end: date, exclude: str | None
) -> list[Study]:
    """Estudios de ``same_pair`` (un mismo par) cuya prueba, aún no ejecutada, se solapa con
    ``start``–``end``, ordenados por el inicio de su prueba (ver ``reserved_tests``)."""
    found: list[Study] = []
    for stored in same_pair:
        other = stored.study
        if other.id == exclude or stored.deleted:
            continue
        split = other.config.frozen_split
        if other.test_viewed or split is None:
            continue
        if split.test_start is None or split.test_end is None:
            continue
        if not (split.test_start <= end and start <= split.test_end):
            continue
        if _shown_by_older(stored, same_pair) is not None:
            # Su prueba ya se mostró como formación/validación de un estudio anterior: no es
            # fuera de muestra y reservarla no protege nada (solo bloquearía al anterior).
            continue
        found.append(other)
    return sorted(found, key=_test_start)


_locks: dict[tuple[str, str], threading.RLock] = {}
_locks_guard = threading.Lock()


def _lock_for(directory: Path, key: str) -> threading.RLock:
    """Lock por proceso: uno por carpeta (archivos) y uno por estudio (operaciones)."""
    ident = (str(directory.resolve()), key)
    with _locks_guard:
        return _locks.setdefault(ident, threading.RLock())


# --------------------------------------------------------------------------- almacén


class StudyStore:
    def __init__(self, directory: Path | str):
        self.directory = Path(directory)

    # ------------------------------------------------------------------ archivos

    @property
    def _files_lock(self) -> threading.RLock:
        return _lock_for(self.directory, "")

    @contextlib.contextmanager
    def _study_lock(self, study_id: str) -> Iterator[None]:
        self._path(study_id)  # valida el id antes de crear un lock con él
        with _lock_for(self.directory, study_id):
            yield

    def _path(self, study_id: Any) -> Path:
        if not isinstance(study_id, str) or not _ID_RE.fullmatch(study_id):
            raise _not_found(study_id)
        return self.directory / f"{study_id}{_SUFFIX}"

    def _read(self, path: Path, study_id: str) -> Study:
        try:
            raw = path.read_text(encoding="utf-8")
        except FileNotFoundError:
            raise _not_found(study_id) from None
        except UnicodeDecodeError as exc:
            raise self._corrupt(study_id, "el archivo no está en UTF-8") from exc
        except OSError as exc:
            raise self._corrupt(study_id, f"no se pudo leer ({type(exc).__name__})") from exc
        try:
            study = Study.model_validate_json(raw)
        except (ValidationError, ValueError, LabError) as exc:
            raise self._corrupt(study_id, type(exc).__name__) from exc
        if study.id != study_id:
            raise self._corrupt(study_id, "el identificador interno no coincide con el archivo")
        return study

    @staticmethod
    def _corrupt(study_id: str, reason: str) -> DataError:
        return DataError(
            f"El archivo del estudio «{study_id}» está dañado o no tiene el formato esperado, así "
            "que no se puede usar. Si lo editaste a mano, restaura una copia; si no, crea un "
            "estudio nuevo (la prueba ya vista con esta configuración debe considerarse "
            "contaminada).",
            code="ESTUDIO_CORRUPTO",
            details={"study_id": study_id, "motivo": reason},
        )

    def _write(self, study: Study) -> None:
        path = self._path(study.id)
        payload = study.model_dump_json(indent=2) + "\n"
        with self._files_lock:
            self.directory.mkdir(parents=True, exist_ok=True)
            fd, tmp = tempfile.mkstemp(prefix=f".{study.id}.", suffix=".tmp", dir=self.directory)
            try:
                with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as fh:
                    fh.write(payload)
                    fh.flush()
                    os.fsync(fh.fileno())
                os.replace(tmp, path)
            except BaseException:
                with contextlib.suppress(OSError):
                    os.unlink(tmp)
                raise

    # ------------------------------------------------------------------ API pública

    def get(self, study_id: str) -> Study:
        path = self._path(study_id)
        with self._files_lock:
            return self._read(path, study_id)

    def list(self) -> list[Study]:
        studies: list[Study] = []
        with self._files_lock:
            if not self.directory.is_dir():
                return []
            for path in self.directory.glob(f"*{_SUFFIX}"):
                study_id = path.name[: -len(_SUFFIX)]
                if not _ID_RE.fullmatch(study_id):
                    continue
                try:
                    studies.append(self._read(path, study_id))
                except DataError as exc:
                    logger.warning("Se omite el estudio %s: %s", study_id, exc.message)
        return sorted(studies, key=lambda s: (s.created_at, s.id), reverse=True)

    def delete(self, study_id: str) -> None:
        """Quita el estudio. Si su prueba ya se vio, su registro pasa a ``eliminados/``."""
        path = self._path(study_id)
        with self._study_lock(study_id), self._files_lock:
            try:
                study = self._read(path, study_id)
            except DataError as exc:
                if exc.code != "ESTUDIO_CORRUPTO":
                    raise
                study = None
            # Solo hace falta conservar las ejecuciones PROPIAS (las copiadas de otros estudios
            # siguen en su estudio de origen).
            own = study is not None and any(r.source != "otro_estudio" for r in study.test_runs)
            if own:
                trash = self.directory / DELETED_DIR
                trash.mkdir(parents=True, exist_ok=True)
                os.replace(path, trash / path.name)
                return
            try:
                path.unlink()
            except FileNotFoundError:
                raise _not_found(study_id) from None

    # ------------------------------------------------------------------ otros estudios

    def _study_files(self) -> Iterator[tuple[Path, str]]:
        for folder in (self.directory, self.directory / DELETED_DIR):
            if not folder.is_dir():
                continue
            for path in sorted(folder.glob(f"*{_SUFFIX}")):
                study_id = path.name[: -len(_SUFFIX)]
                if _ID_RE.fullmatch(study_id):
                    yield path, study_id

    def _foreign_runs(self, study: Study, until: datetime) -> list[StudyTestRun]:
        """Ejecuciones de la prueba de OTROS estudios (también eliminados) del mismo par con un
        periodo de prueba que se solapa, ocurridas hasta ``until``."""
        key = _pair_key(study.config)
        runs: list[StudyTestRun] = []
        with self._files_lock:
            for path, other_id in self._study_files():
                if other_id == study.id:
                    continue
                try:
                    other = self._read(path, other_id)
                except DataError:
                    continue
                if not other.test_runs or _pair_key(other.config) != key:
                    continue
                if not _test_overlaps(other.config, study.config):
                    continue
                runs += [
                    StudyTestRun(
                        at=run.at,
                        config_hash=run.config_hash,
                        source="otro_estudio",
                        study_id=other.id,
                    )
                    for run in other.test_runs
                    # Las copias de otros estudios ya se leen en su estudio de origen.
                    if run.source != "otro_estudio" and run.at <= until
                ]
        return runs

    def _sync_foreign_runs(self, study: Study, until: datetime) -> bool:
        """Añade a ``study.test_runs`` las ejecuciones ajenas que aún no tenía. True si añadió."""
        known = {
            (r.study_id, r.config_hash, r.at) for r in study.test_runs if r.source == "otro_estudio"
        }
        new = [
            r
            for r in self._foreign_runs(study, until)
            if (r.study_id, r.config_hash, r.at) not in known
        ]
        study.test_runs.extend(sorted(new, key=lambda r: r.at))
        return bool(new)

    def _mark_other_config(self, study: Study, current: str, now: datetime) -> None:
        """Contamina si alguna ejecución registrada usó otra configuración (con su motivo)."""
        if study.contaminated:
            return
        differing = [r for r in study.test_runs if r.config_hash != current]
        if not differing:
            return
        study.contaminated = True
        foreign = next((r for r in differing if r.source == "otro_estudio"), None)
        imported = any(r.source == "run_config" for r in differing)
        if imported:
            study.contamination_reason = (
                "La configuración con la que se creó el estudio ya registraba ejecuciones de la "
                "prueba con otra configuración (historial del run_config.json): la prueba ya se "
                "había visto antes de congelar estos parámetros."
            )
        elif foreign is not None:
            other_name = self._name_of(foreign.study_id)
            study.contamination_reason = (
                f"La prueba de este mismo par, en un periodo que se solapa, ya se había visto en "
                f"el estudio {other_name} el {_date_text(foreign.at)} con otra configuración: "
                "la prueba de un par y periodo se evalúa una sola vez, y evaluarla de nuevo con "
                "otros parámetros (aunque se hayan fijado antes) permitiría quedarse con la "
                "configuración que mejor salió en la prueba, así que los resultados de prueba de "
                "este estudio no son una evaluación fuera de muestra."
            )
        else:
            study.contamination_reason = (
                f"La prueba se volvió a ejecutar el {_date_text(now)} con una configuración "
                f"distinta (hash {current[:12]}…) de la que ya se había evaluado: los "
                "resultados de la prueba ya no son una evaluación fuera de muestra."
            )

    def _name_of(self, study_id: str | None) -> str:
        if study_id is None:
            return "(desconocido)"
        for folder in (self.directory, self.directory / DELETED_DIR):
            path = folder / f"{study_id}{_SUFFIX}"
            if path.is_file():
                try:
                    other = self._read(path, study_id)
                except DataError:
                    break
                deleted = " (eliminado)" if folder.name == DELETED_DIR else ""
                return f"«{other.name}» ({study_id}){deleted}"
        return f"({study_id})"

    # ------------------------------------------------------------------ periodo reservado

    def guard_reserved_test(self, result: RunResult, *, exclude: str | None = None) -> None:
        """Rechaza una ejecución SIN la prueba que mostraría el periodo de prueba de un estudio
        del mismo par cuya prueba aún no se ejecutó (decisión F25).

        Ver ese periodo con otros umbrales antes de ejecutar la prueba permitiría elegir los
        umbrales con la prueba (8.1 y sección 17). ``exclude``: el propio estudio."""
        shown = shown_range(result)
        if shown is None:
            return
        start, end = shown
        for other in self.reserved_tests(_pair_key(result.config), start, end, exclude=exclude):
            raise self.reserved_error(other, start, end)

    def reserved_tests(
        self,
        key: frozenset[tuple[str, str]],
        start: date,
        end: date,
        *,
        exclude: str | None = None,
    ) -> list[Study]:
        """Estudios del par ``key`` cuyo periodo de prueba, aún no ejecutado, se solapa con las
        fechas ``start``–``end`` (decisión F25), ordenados por el inicio de su prueba.

        No cuentan los estudios eliminados, los que ya ejecutaron su prueba ni aquellos cuya
        prueba ya se mostró como formación o validación de un estudio anterior (F44): reservarla
        no protegería nada. ``exclude``: el propio estudio."""
        with self._files_lock:
            same_pair = self._same_pair_studies(key)
        return _pending_tests(same_pair, start, end, exclude)

    def reserved_tests_of_pairs(
        self, ranges: dict[frozenset[tuple[str, str]], tuple[date, date]]
    ) -> list[tuple[frozenset[tuple[str, str]], Study]]:
        """``reserved_tests`` de varios pares a la vez (una sola lectura de los estudios): para
        cada par, los estudios cuya prueba aún no ejecutada se solapa con sus fechas, ordenados
        por el inicio de su prueba (el primero es el corte más temprano; decisión G107)."""
        if not ranges:
            return []
        with self._files_lock:
            by_pair = self._studies_by_pair(set(ranges))
        found = [
            (key, study)
            for key, (start, end) in ranges.items()
            for study in _pending_tests(by_pair.get(key, []), start, end, None)
        ]
        return sorted(found, key=lambda item: _test_start(item[1]))

    def _same_pair_studies(self, key: frozenset[tuple[str, str]]) -> list[_StoredStudy]:
        """Estudios del par (también los eliminados: sus fechas ya se mostraron)."""
        return self._studies_by_pair({key}).get(key, [])

    def _studies_by_pair(
        self, keys: set[frozenset[tuple[str, str]]]
    ) -> dict[frozenset[tuple[str, str]], list[_StoredStudy]]:
        """Estudios (también los eliminados) de cada par de ``keys``, en una sola pasada."""
        found: dict[frozenset[tuple[str, str]], list[_StoredStudy]] = {}
        for path, other_id in self._study_files():
            try:
                other = self._read(path, other_id)
            except DataError:
                continue
            key = _pair_key(other.config)
            if key in keys:
                found.setdefault(key, []).append(
                    _StoredStudy(other, path.parent.name == DELETED_DIR)
                )
        return found

    def _guard_test_not_shown(self, frozen: RunConfig) -> None:
        """Al crear: la prueba del estudio nuevo no puede caer en fechas que otro estudio del
        mismo par ya mostró como formación o validación (decisión F25)."""
        split = frozen.frozen_split
        if split is None or split.test_start is None or split.test_end is None:
            return
        with self._files_lock:
            same_pair = self._same_pair_studies(_pair_key(frozen))
        for other in same_pair:
            shown = _study_shown_range(other.study)
            if shown is None or not (split.test_start <= shown[1] and shown[0] <= split.test_end):
                continue
            deleted = " (eliminado)" if other.deleted else ""
            raise ConfigError(
                f"El periodo de prueba de este estudio ({split.test_start.isoformat()} a "
                f"{split.test_end.isoformat()}) cae dentro de fechas que el estudio "
                f"«{other.study.name}»{deleted} ya mostró como formación o validación "
                f"({shown[0].isoformat()} a {shown[1].isoformat()}): no sería una evaluación "
                "fuera de muestra. Usa un rango cuyo periodo de prueba empiece después del "
                f"{shown[1].isoformat()}.",
                code="PRUEBA_YA_MOSTRADA",
                details={
                    "study_id": other.study.id,
                    "estudio": other.study.name,
                    "test_start": split.test_start.isoformat(),
                    "test_end": split.test_end.isoformat(),
                    "rango_mostrado": [shown[0].isoformat(), shown[1].isoformat()],
                },
            )

    @staticmethod
    def reserved_error(study: Study, start: date, end: date) -> ConfigError:
        split = study.config.frozen_split
        assert split is not None and split.test_start is not None and split.test_end is not None
        return ConfigError(
            f"Las fechas que se mostrarían ({start.isoformat()} a {end.isoformat()}) incluyen el "
            f"periodo de prueba del estudio «{study.name}» ({split.test_start.isoformat()} a "
            f"{split.test_end.isoformat()}), cuya prueba aún no se ha ejecutado. Fuera de ese "
            "estudio no se puede analizar ni simular ese periodo: verlo con otros umbrales antes "
            "de ejecutar la prueba permitiría elegirlos con la prueba. Usa un rango que termine "
            f"antes del {split.test_start.isoformat()}, ejecuta primero la prueba del estudio "
            f"(POST /api/studies/{study.id}/test) o elimina el estudio si ya no lo necesitas.",
            code="PERIODO_DE_PRUEBA_RESERVADO",
            details={
                "study_id": study.id,
                "estudio": study.name,
                "test_start": split.test_start.isoformat(),
                "test_end": split.test_end.isoformat(),
                "rango_mostrado": [start.isoformat(), end.isoformat()],
            },
        )

    # ------------------------------------------------------------------ reproducir la prueba

    def tested_study_for(self, config: RunConfig) -> Study | None:
        """Estudio (también eliminado) que registra una ejecución REAL de la prueba (origen
        ``prueba`` o ``exportacion``) con exactamente esta configuración y este par.

        Las ejecuciones importadas del ``test_history`` de un archivo no cuentan: ese historial
        lo escribe el usuario. Si hay varios, el más antiguo (determinista)."""
        target = config.config_hash or config_hash(config)
        key = _pair_key(config)
        found: list[Study] = []
        with self._files_lock:
            for path, other_id in self._study_files():
                try:
                    other = self._read(path, other_id)
                except DataError:
                    continue
                if _pair_key(other.config) != key:
                    continue
                if any(
                    r.config_hash == target and r.source in ("prueba", "exportacion")
                    for r in other.test_runs
                ):
                    found.append(other)
        return min(found, key=lambda s: (s.created_at, s.id)) if found else None

    def replay_test(self, config: RunConfig, data: DataService) -> tuple[Study, RunResult]:
        """Reproduce una ejecución de la prueba ya registrada (``run_config.json`` con
        ``include_test = true``), sin registrar nada nuevo (decisión F26).

        Solo se acepta si el registro persistente tiene esa ejecución (``tested_study_for``); el
        ``test_history`` del archivo se sustituye por el historial del estudio, así que la marca
        de contaminación y su nota son las del registro (no se pueden «lavar» editando el
        archivo) y el ZIP es el mismo que exporta el estudio."""
        study = self.tested_study_for(config)
        if study is None:
            raise ConfigError(
                "Este run_config.json pide el periodo de prueba, pero ningún estudio de este "
                "servidor registra una ejecución de la prueba con esta configuración: "
                "reproducirlo sería una evaluación nueva de la prueba fuera de un estudio. La "
                "prueba se ejecuta una sola vez, dentro de un estudio (POST /api/studies y POST "
                "/api/studies/{id}/test); el ZIP de un estudio se descarga con GET "
                "/api/studies/{id}/export.",
                code="PRUEBA_SOLO_EN_ESTUDIO",
                details={"include_test": True},
            )
        result = run_pair(
            config.model_copy(update={"test_history": study.history_hashes()}),
            data,
            include_test=True,
        )
        self.guard_reserved_test(result, exclude=study.id)
        result.test_contaminated = study.contaminated if Segment.TEST in result.backtests else None
        result.test_contamination_note = contamination_note(study)
        return study, result

    # ------------------------------------------------------------------ crear y cambiar

    def create(self, config: RunConfig, data: DataService, name: str = "") -> Study:
        if config.include_test:
            raise ConfigError(
                "Un estudio se crea sin la prueba (include_test debe ser false): primero se "
                "congela la configuración y después la prueba se ejecuta una sola vez, desde el "
                "propio estudio.",
                code="PRUEBA_SOLO_EN_ESTUDIO",
                details={"include_test": True},
            )
        imported = list(dict.fromkeys(config.test_history))
        result = run_pair(config, data, include_test=False)
        self.guard_reserved_test(result)
        frozen = result.config.model_copy(update={"include_test": False, "test_history": []})
        frozen = frozen.model_copy(update={"config_hash": config_hash(frozen)})
        self._guard_test_not_shown(frozen)
        now = _now()
        a, b = frozen.pair.a.symbol, frozen.pair.b.symbol
        study = Study(
            id=uuid.uuid4().hex,
            name=name.strip() or f"{a} / {b}",
            created_at=now,
            updated_at=now,
            config=frozen,
            test_runs=[StudyTestRun(at=now, config_hash=h, source="run_config") for h in imported],
        )
        with self._files_lock:
            self._sync_foreign_runs(study, now)
            self._mark_other_config(study, hash_with_test(frozen), now)
            self._write(study)
        return study

    def update_config(
        self,
        study_id: str,
        *,
        strategy: StrategyParams | None = None,
        costs: CostParams | None = None,
        analysis: AnalysisConfig | None = None,
        threshold_tuning: ThresholdTuningRecord | None | _Keep = KEEP,
        data: DataService | None = None,
    ) -> Study:
        """Cambia parámetros (y, con ``threshold_tuning``, sustituye la procedencia de los
        umbrales; ``None`` la borra y ``KEEP``, por defecto, la conserva). Con ``data``, un
        cambio del análisis que deja una familia del ranking se comprueba antes de guardar
        (ver ``apply_config_update``)."""
        sections = {"strategy": strategy, "costs": costs, "analysis": analysis}
        study, _ = self.apply_config_update(
            study_id, lambda _config: sections, threshold_tuning=threshold_tuning, data=data
        )
        return study

    def apply_config_update(
        self,
        study_id: str,
        sections: Callable[[RunConfig], Mapping[str, BaseModel | None]],
        *,
        threshold_tuning: ThresholdTuningRecord | None | _Keep = KEEP,
        data: DataService | None = None,
    ) -> tuple[Study, StudyChange | None]:
        """``update_config`` con las secciones calculadas DENTRO del lock del estudio
        (revisión de la fase 4, decisión H55): ``sections(config)`` recibe la configuración
        guardada en ese momento y devuelve las secciones nuevas (``strategy``, ``costs``,
        ``analysis``; None = sin cambios). Así dos cambios parciales simultáneos de la misma
        sección no se pisan (antes la API leía y mezclaba fuera del lock y la segunda escritura
        borraba la primera). Devuelve el estudio y el cambio registrado por ESTA llamada (None
        si no hubo diferencias), con el que la API decide su aviso.

        Familia del ranking (H55): si el análisis cambia y la configuración nueva conserva
        ``analysis.fdr_family``, con ``data`` se repite el análisis de formación con la
        configuración nueva antes de escribir, con la misma comprobación que al crear el
        estudio: una familia que ya no es la de este par con estos datos (o una inventada) da
        ``FAMILIA_FDR_NO_COINCIDE`` y el estudio no cambia."""
        with self._study_lock(study_id):
            study = self.get(study_id)
            old = study.config
            computed = sections(old)
            strategy = computed.get("strategy")
            costs = computed.get("costs")
            analysis = computed.get("analysis")
            if analysis is not None and (
                analysis.split.model_dump() != old.analysis.split.model_dump()
            ):
                raise ConfigError(
                    "La división formación/validación/prueba de un estudio está congelada (sus "
                    "fechas de corte se fijaron al crearlo) y no se puede cambiar. Para otra "
                    "división, crea un estudio nuevo.",
                    code="DIVISION_CONGELADA",
                    details={"actual": old.analysis.split.model_dump(mode="json")},
                )
            updates: dict[str, Any] = {}
            if strategy is not None:
                updates["strategy"] = strategy
            if costs is not None:
                updates["costs"] = costs
            if analysis is not None:
                updates["analysis"] = analysis
            if threshold_tuning is not KEEP:
                updates[THRESHOLD_TUNING_FIELD] = threshold_tuning
            new = old.model_copy(update={**updates, "config_hash": None})
            # model_copy no valida: las reglas entre secciones (p. ej. la ventana mínima de la
            # recalibración según analysis.maxlag, ConfigError) se comprueban ANTES de escribir,
            # para que un cambio inválido no deje en disco un estudio que ya no se puede leer.
            RunConfig.model_validate(new.model_dump())
            new = new.model_copy(update={"config_hash": config_hash(new)})
            fields = _changed_fields(old, new)
            hash_before, hash_after = _stored_hash(old), _stored_hash(new)
            provenance = threshold_tuning is not KEEP and threshold_tuning != old.threshold_tuning
            if not fields and hash_before == hash_after and not provenance:
                return study, None
            if (
                data is not None
                and new.analysis.fdr_family is not None
                and new.analysis.model_dump() != old.analysis.model_dump()
            ):
                # Misma comprobación que al crear el estudio (analyze_pair → _check_family):
                # FAMILIA_FDR_NO_COINCIDE antes de escribir nada.
                analyze_config(new, data)
            now = _now()
            # Una prueba del mismo par vista en otro estudio antes de este cambio también cuenta.
            self._sync_foreign_runs(study, now)
            after_test = study.test_viewed
            parameters = bool(fields) or hash_before != hash_after
            study.changes.append(
                StudyChange(
                    at=now,
                    fields=fields + ([THRESHOLD_TUNING_FIELD] if provenance else []),
                    hash_before=hash_before,
                    hash_after=hash_after,
                    after_test=after_test,
                    test_hash_after=hash_with_test(new) if after_test and parameters else None,
                    kind="parametros" if parameters else "procedencia",
                    note=PROVENANCE_CHANGE_NOTE if provenance else None,
                )
            )
            study.config = new
            study.updated_at = now
            if after_test and hash_before != hash_after and not study.contaminated:
                shown = ", ".join(fields[:6]) + (
                    f" y {len(fields) - 6} más" if len(fields) > 6 else ""
                )
                study.contaminated = True
                study.contamination_reason = (
                    f"Se modificaron parámetros ({shown}) el {_date_text(now)}, después de ver "
                    "la prueba: los resultados de la prueba ya no son una evaluación fuera de "
                    "muestra."
                )
            self._write(study)
            return study, study.changes[-1]

    def run_test(self, study_id: str, data: DataService) -> tuple[Study, RunResult]:
        with self._study_lock(study_id):
            study = self.get(study_id)
            return self._execute_test(study, data, source="prueba")

    def result(self, study_id: str, data: DataService, include_test: bool = False) -> RunResult:
        with self._study_lock(study_id):
            study = self.get(study_id)
            if include_test:
                if not study.test_viewed:
                    raise ConfigError(
                        "La prueba de este estudio aún no se ha ejecutado: ejecuta primero la "
                        "prueba (una sola vez, con la configuración congelada) para poder "
                        "mostrarla o exportarla.",
                        code="PRUEBA_NO_EJECUTADA",
                        details={"study_id": study_id},
                    )
                try:
                    return self._execute_test(study, data, source="exportacion")[1]
                except AnalysisBlocked:
                    # La configuración actual bloquea la estrategia (p. ej. un cambio hecho
                    # después de ver la prueba): se exporta sin la prueba, con la marca del
                    # registro, en lugar de impedir la exportación (decisión F27).
                    blocked = True
            else:
                blocked = False
            config = study.config.model_copy(update={"test_history": study.history_hashes()})
            result = run_pair(config, data, include_test=False)
            self.guard_reserved_test(result, exclude=study.id)
            result.test_contamination_note = contamination_note(
                study, included=False, blocked=blocked
            )
            return result

    # ------------------------------------------------------------------ prueba

    def _execute_test(
        self, study: Study, data: DataService, *, source: TestRunSource
    ) -> tuple[Study, RunResult]:
        config = study.config
        split = config.frozen_split
        if split is not None and split.n_test == 0:
            raise ConfigError(
                "La división de este estudio no tiene periodo de prueba (0 observaciones): no "
                "hay nada que evaluar fuera de muestra.",
                code="SIN_PERIODO_PRUEBA",
                details={"study_id": study.id},
            )
        history = study.history_hashes()
        result = run_pair(
            config.model_copy(update={"test_history": history}), data, include_test=True
        )
        analysis = result.analysis
        attempted = Segment.TEST in result.backtests or Segment.TEST in result.segment_errors
        if not analysis.strategy_allowed or not attempted:
            raise self._not_testable(result, study)
        self.guard_reserved_test(result, exclude=study.id)
        current = result.config.config_hash
        assert current is not None
        now = _now()
        with self._files_lock:
            # Ejecuciones de otros estudios del mismo par anteriores a la primera ejecución
            # propia de la prueba (o a ahora): la prueba de un par y periodo se evalúa una vez.
            synced = self._sync_foreign_runs(study, _test_cutoff(study, now))
            recorded = {r.config_hash for r in study.test_runs}
            if source == "prueba" or current not in recorded or synced:
                self._mark_other_config(study, current, now)
                if source == "prueba" or current not in recorded:
                    study.test_runs.append(StudyTestRun(at=now, config_hash=current, source=source))
                study.updated_at = now
                self._write(study)
        if result.test_contaminated and not study.contaminated:
            # Defensa: el historial del runner detectó otra configuración que el registro no
            # había marcado (no debería ocurrir; se registra igual para no perderlo).
            study.contaminated = True
            study.contamination_reason = (
                "El historial de la configuración registra ejecuciones de la prueba con otra "
                "configuración."
            )
            self._write(study)
        result.test_contaminated = study.contaminated if Segment.TEST in result.backtests else None
        result.test_contamination_note = contamination_note(study)
        return study, result

    @staticmethod
    def _not_testable(result: RunResult, study: Study) -> AnalysisBlocked:
        analysis = result.analysis
        if analysis.status == PairStatus.INSUFFICIENT_DATA:
            reasons = [c.message for c in analysis.causes]
        else:
            reasons = [
                d.message for d in analysis.discard_reasons if d.code in STRATEGY_BLOCKING_CODES
            ]
        detail = " ".join(reasons)
        details = {"codigos": [d.code for d in analysis.discard_reasons]}
        if study.test_viewed:
            state = (
                "el estudio está marcado como contaminado"
                if study.contaminated
                else "la marca del registro no cambia"
            )
            return AnalysisBlocked(
                f"La prueba de este estudio ya se ejecutó {_times(study, '1 vez')} y queda "
                "registrada, pero con la configuración actual la simulación de la estrategia está "
                f"bloqueada, así que no se puede volver a ejecutar ({state}). Los datos del "
                "estudio no cambian: si el bloqueo se debe a un parámetro que cambiaste, vuelve "
                "a su valor anterior (el estudio seguirá marcado como contaminado si lo estaba)."
                + (f" Motivo: {detail}" if detail else ""),
                code="PRUEBA_NO_SIMULABLE",
                details={**details, "ejecuciones_registradas": len(study.test_runs)},
            )
        return AnalysisBlocked(
            "No hay prueba que ejecutar: la simulación de la estrategia está bloqueada para este "
            "par, así que el estudio no registra ninguna ejecución de la prueba."
            + (f" Motivo: {detail}" if detail else ""),
            code="PRUEBA_NO_SIMULABLE",
            details=details,
        )


# --------------------------------------------------------------------------- textos


def _times(study: Study, once: str) -> str:
    """«1 vez», «3 veces» o «2 veces (1 en otro estudio del mismo par)»."""
    n = len(study.test_runs)
    text = once if n == 1 else f"{n} veces"
    foreign = sum(r.source == "otro_estudio" for r in study.test_runs)
    if foreign:
        text += f" ({foreign} en otro estudio del mismo par)" if n > 1 else " (en otro estudio)"
    return text


def contamination_note(study: Study, *, included: bool = True, blocked: bool = False) -> str:
    """Origen y motivo de la marca, para la exportación (línea «Prueba contaminada: …»).

    ``included`` = la exportación incluye el segmento de prueba; ``blocked`` = no la incluye
    porque la configuración actual bloquea la estrategia."""
    where = f"según el registro persistente del estudio «{study.name}» ({study.id})"
    times = _times(study, "1 vez")
    reason = study.contamination_reason or "La configuración cambió después de ver la prueba."
    if not included:
        if not study.test_viewed:
            return f"{where}, la prueba aún no se ha ejecutado."
        state = (
            f" y el estudio está marcado como contaminado: {_lower_first(reason)}"
            if study.contaminated
            else "."
        )
        why = (
            " (con la configuración actual la estrategia está bloqueada, así que no se puede "
            "simular)"
            if blocked
            else ""
        )
        return f"esta exportación no incluye la prueba{why}; {where}, ya se ejecutó {times}{state}"
    if study.contaminated:
        return f"{where}: {_lower_first(reason)}"
    return (
        f"{where}, la prueba se ha ejecutado {times}, siempre con esta configuración, y la "
        "configuración no se cambió después de verla."
    )


def contamination_text(study: Study) -> str:
    """Texto veraz para la interfaz sobre el estado de la prueba del estudio."""
    if study.contaminated:
        reason = study.contamination_reason or "La configuración cambió después de ver la prueba."
        return f"Prueba contaminada. {reason} La marca es permanente y viaja en las exportaciones."
    if not study.test_viewed:
        return (
            "La prueba aún no se ha ejecutado. Al ejecutarla quedará registrada; si después "
            "cambias cualquier parámetro, el estudio quedará marcado como «prueba contaminada»."
        )
    times = _times(study, "una vez")
    return (
        f"Prueba no contaminada: se ejecutó {times}, siempre con la configuración congelada, y la "
        "configuración no se cambió después de verla. Si cambias cualquier parámetro ahora, el "
        "estudio quedará marcado como «prueba contaminada» de forma permanente."
    )
