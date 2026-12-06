"""Configuración reproducible de una ejecución (sección 15).

CONTRATO:
- ``canonical_json(obj)``: JSON con claves ordenadas, separadores compactos
  (",", ":"), ``ensure_ascii=False``, fechas ISO, floats con ``repr``; acepta
  modelos pydantic (``model_dump(mode="json")``).
- ``config_hash(cfg)``: sha256 hex de ``canonical_json`` del RunConfig SIN los
  campos ``config_hash``, ``code_version``, ``series`` y ``test_history`` ni los
  registros de procedencia de la fase 4 (ver ``HASH_EXCLUDED``), y sin los campos de
  ``HASH_OMIT_IF_NONE`` que son ``None`` (ver «Campos de la fase 4»).
- ``git_version()``: variable de entorno ``GIT_COMMIT`` si existe; si no
  ``git rev-parse HEAD`` (+ "-dirty" si hay cambios sin confirmar); si falla,
  "desconocido". Nunca lanza excepción.
- ``save_run_config(cfg, path)`` escribe JSON legible (indentado, claves
  ordenadas, LF, con ``config_hash`` rellenado); ``load_run_config(path)`` lo
  lee y verifica el hash (ConfigError si no coincide: archivo editado a mano).
  ``parse_run_config(contenido, nombre)`` hace lo mismo desde el contenido (archivo subido a la
  API), con los mismos errores.

Precisiones de la implementación:
- NaN e infinitos no son JSON válido: ``canonical_json`` los rechaza con
  ConfigError en lugar de escribir ``NaN``.
- «Cambios sin confirmar» = archivos versionados modificados (como
  ``git describe --dirty``); los archivos nuevos sin versionar no cuentan.
- Un ``run_config.json`` escrito a mano SIN ``config_hash`` se acepta (no hay
  nada que verificar) y se le calcula el hash al cargarlo; uno con hash que no
  coincide se rechaza. Un ``schema_version`` mayor que el soportado también.
- Identidad (``config_hash``): ``series`` se excluye entero porque solo describe
  los datos (fecha de descarga o lectura, cobertura, notas) y las referencias
  fijadas por ``snapshot_id`` en ``pair`` ya identifican el contenido; así los
  mismos CSV registrados en momentos distintos dan el mismo hash. ``test_history``
  se excluye porque es un registro de ejecuciones, no un parámetro.
- ``include_test`` (forma parte del hash): si la ejecución incluye el segmento
  de prueba. ``test_history``: hashes de las configuraciones con las que se ha
  ejecutado la prueba; el runner lo usa para marcar «prueba contaminada»
  (decisión S10a: el registro viaja dentro del archivo; el registro persistente
  son los estudios de la API, ``mrlab.studies``).
- Versión de esquema 2 (añade ``include_test`` y ``test_history`` y cambia la
  definición del hash). Un archivo de la versión 1 se verifica con la
  definición de entonces (el JSON tal como se guardó, sin
  ``config_hash`` ni ``code_version``) y se devuelve actualizado a la versión 2
  con su hash nuevo; si no coincide, se rechaza como cualquier archivo editado.
- Errores de formato: mensaje propio en español con la ruta de cada campo
  (p. ej. ``strategy.entry_z``), el problema y el valor recibido; los detalles
  (``details["errores"]``) llevan lo mismo estructurado. Un error de
  coherencia de los parámetros (p. ej. ``UMBRALES_INCONSISTENTES`` o
  ``COSTES_INVALIDOS``) conserva su código y nombra el archivo.

Campos de la fase 4 (decisión H10; ``SCHEMA_VERSION`` sigue en 2):
- ``HASH_OMIT_IF_NONE`` (``analysis.fdr_family`` y ``strategy.beta_recalibration``): parámetros
  que SÍ forman parte de la identidad cuando tienen valor, pero que se omiten del hash
  (``_identity_dump``) y de ``run_config.json`` (``run_config_bytes``) cuando son ``None``. Su
  valor por defecto es ``None`` y no puede cambiar: así una configuración de la fase 3 (que no
  los tiene) conserva su hash y sus bytes, y sus archivos y estudios siguen verificando sin
  migrar nada.
- ``threshold_tuning`` (``ThresholdTuningRecord``: procedencia de unos umbrales elegidos con la
  rejilla de la validación, H20 y H33) y ``selection_record`` (``SelectionRecord``: el par se
  eligió en un ranking, H28) son registros de procedencia, no parámetros: van en
  ``HASH_EXCLUDED`` y se omiten de ``run_config.json`` cuando son ``None``.
- ``RunConfig`` comprueba además que la ventana de la recalibración de β alcance el mínimo que
  exigen los rezagos del análisis (``min_recalibration_window``; ConfigError
  ``CONFIGURACION_ESTRATEGIA_INVALIDA``).
- ``pair_label(pair)`` y ``config_pair_key(pair)`` nombran e identifican el par (en cualquier
  orden, sin distinguir mayúsculas en el símbolo) para ``ThresholdTuningRecord``.
"""

from __future__ import annotations

import hashlib
import json
import math
import os
import re
import subprocess
from datetime import date, datetime
from enum import Enum
from pathlib import Path, PurePath
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator, model_validator

from mrlab.analysis.pair_pipeline import AnalysisConfig
from mrlab.backtest.split import SampleSplit
from mrlab.domain.errors import ConfigError, LabError
from mrlab.domain.models import DataOrigin, SeriesMeta
from mrlab.strategy.params import CostParams, StrategyParams, min_recalibration_window

SCHEMA_VERSION = 2
UNKNOWN_VERSION = "desconocido"
#: Registros de procedencia: fuera de la identidad y omitidos de run_config.json si son None.
PROVENANCE_FIELDS = frozenset({"threshold_tuning", "selection_record"})
#: Campos que NO forman parte de la identidad de la configuración.
HASH_EXCLUDED = frozenset(
    {"config_hash", "code_version", "series", "test_history", *PROVENANCE_FIELDS}
)
#: Parámetros de la fase 4 que se omiten del hash y de run_config.json cuando son None (H10).
#: Su valor por defecto es None y no puede cambiar.
HASH_OMIT_IF_NONE = frozenset({"analysis.fdr_family", "strategy.beta_recalibration"})
#: Rejilla de umbrales: como mucho 8 × 6 × 4 combinaciones (decisión H20).
MAX_GRID_ENTRY_VALUES = 8
MAX_GRID_EXIT_VALUES = 6
MAX_GRID_STOP_VALUES = 4
MAX_GRID_CELLS = MAX_GRID_ENTRY_VALUES * MAX_GRID_EXIT_VALUES * MAX_GRID_STOP_VALUES
#: Pares de un ranking: como mucho 435 (30 series).
MAX_RANKING_PAIRS = 435
_HEX64 = re.compile(r"^[0-9a-f]{64}$")
#: Definición del hash en la versión 1 del esquema (solo para verificar archivos antiguos).
_HASH_EXCLUDED_V1 = frozenset({"config_hash", "code_version"})
_GIT_TIMEOUT_S = 5
_MAX_REPORTED_ERRORS = 5
_MAX_VALUE_CHARS = 60


class SeriesRef(BaseModel):
    provider: str
    symbol: str
    snapshot_id: str | None = None
    start: str | None = None  # ISO AAAA-MM-DD
    end: str | None = None


class PairSpec(BaseModel):
    a: SeriesRef
    b: SeriesRef
    exec_a: SeriesRef | None = None  # proxy ejecutable (índices/futuros)
    exec_b: SeriesRef | None = None


def pair_label(pair: PairSpec) -> str:
    """Nombre legible del par, p. ej. «KO/PEP» (símbolos de A y B en su orden)."""
    return f"{pair.a.symbol.strip()}/{pair.b.symbol.strip()}"


def config_pair_key(pair: PairSpec) -> str:
    """Identidad del par como texto: «proveedor:SÍMBOLO» de A y B, ordenados (el orden de las
    piernas no importa), con el mismo criterio que los estudios (``mrlab.studies.pair_key``)."""
    legs = sorted(
        f"{ref.provider.strip().lower()}:{ref.symbol.strip().upper()}" for ref in (pair.a, pair.b)
    )
    return "|".join(legs)


def _hex64(value: str, what: str) -> str:
    if not _HEX64.fullmatch(value):
        shown = value if len(value) <= 20 else value[:19] + "…"
        raise ValueError(
            f"{what} debe ser un hash SHA-256 de 64 caracteres hexadecimales en minúscula "
            f"(se recibió «{shown}»)"
        )
    return value


class ThresholdCell(BaseModel):
    """Umbrales en z de una celda de la rejilla (entrada, salida y stop)."""

    model_config = ConfigDict(allow_inf_nan=False)

    entry_z: float = Field(gt=0, description="Entrada: |z| mayor que este umbral")
    exit_z: float = Field(ge=0, description="Salida normal: |z| menor o igual que este umbral")
    stop_z: float = Field(gt=0, description="Stop-loss en z")


class ThresholdTuningRecord(BaseModel):
    """Procedencia de unos umbrales elegidos con la rejilla de la VALIDACIÓN (decisiones H20 y
    H33). Es un registro, no un parámetro: no forma parte del hash. Sigue a los umbrales, no al
    par: nombra el par en el que se ajustaron, y la validación de ese par queda optimista."""

    model_config = ConfigDict(allow_inf_nan=False)

    k_evaluated: int = Field(
        ge=1,
        le=MAX_GRID_CELLS,
        description="K: combinaciones de umbrales evaluadas en la rejilla (como mucho 192)",
    )
    entry_values: list[float] = Field(
        min_length=1,
        max_length=MAX_GRID_ENTRY_VALUES,
        description="Valores de entrada de la rejilla, en el orden enviado",
    )
    exit_values: list[float] = Field(
        min_length=1,
        max_length=MAX_GRID_EXIT_VALUES,
        description="Valores de salida de la rejilla, en el orden enviado",
    )
    stop_values: list[float] | None = Field(
        None,
        min_length=1,
        max_length=MAX_GRID_STOP_VALUES,
        description="Valores del stop de la rejilla; null = se usó el stop de la estrategia",
    )
    chosen: ThresholdCell = Field(description="Celda de la rejilla elegida por el usuario")
    previous: ThresholdCell = Field(description="Umbrales de la estrategia antes de aplicarla")
    evaluated_config_hash: str = Field(
        description="Hash de la configuración con la que se calculó la rejilla"
    )
    pair_key: str = Field(
        min_length=1,
        max_length=200,
        description="Identidad del par en el que se ajustaron los umbrales (proveedor:símbolo)",
    )
    pair_label: str = Field(
        min_length=1,
        max_length=100,
        description="Nombre del par en el que se ajustaron los umbrales, p. ej. «KO/PEP»",
    )
    applied: ThresholdCell = Field(description="Umbrales aplicados a la estrategia")
    edited_after: bool = Field(
        False, description="True si los umbrales se editaron a mano después de aplicarlos"
    )

    @field_validator("evaluated_config_hash")
    @classmethod
    def _check_hash(cls, value: str) -> str:
        return _hex64(value, "el hash de la configuración evaluada")


class SelectionRecord(BaseModel):
    """Procedencia de un par elegido en un ranking (decisión H28): la validación del par ya se
    usó para elegirlo, así que es optimista. Es un registro, no un parámetro (fuera del hash)."""

    ranking_hash: str = Field(description="Hash SHA-256 del ranking en el que se eligió el par")
    n_pairs: int = Field(
        ge=1, le=MAX_RANKING_PAIRS, description="Pares evaluados en el ranking (N)"
    )
    rank: int = Field(ge=1, le=MAX_RANKING_PAIRS, description="Posición del par en el ranking")

    @field_validator("ranking_hash")
    @classmethod
    def _check_hash(cls, value: str) -> str:
        return _hex64(value, "el hash del ranking")

    @model_validator(mode="after")
    def _check_rank(self) -> SelectionRecord:
        if self.rank > self.n_pairs:
            raise ValueError(
                f"la posición en el ranking ({self.rank}) no puede ser mayor que el número de "
                f"pares evaluados ({self.n_pairs})"
            )
        return self


class RunConfig(BaseModel):
    schema_version: int = SCHEMA_VERSION
    pair: PairSpec
    analysis: AnalysisConfig = AnalysisConfig()
    strategy: StrategyParams = StrategyParams()
    costs: CostParams = CostParams()
    frozen_split: SampleSplit | None = None
    seeds: dict[str, int] = Field(default_factory=dict)
    include_test: bool = False  # ¿la ejecución incluye el segmento de prueba?
    data_origin: DataOrigin | None = None
    series: list[SeriesMeta] = Field(default_factory=list)  # fuera del hash
    test_history: list[str] = Field(default_factory=list)  # fuera del hash (decisión S10)
    code_version: str | None = None  # fuera del hash
    config_hash: str | None = None
    # Procedencia (fase 4): fuera del hash y omitidos de run_config.json si son None (H10).
    threshold_tuning: ThresholdTuningRecord | None = Field(
        None,
        description=(
            "Procedencia de los umbrales si se eligieron con la rejilla de la validación (par en "
            "el que se ajustaron, rejilla y celda). No forma parte del hash"
        ),
    )
    selection_record: SelectionRecord | None = Field(
        None,
        description=(
            "Procedencia del par si se eligió en un ranking (hash del ranking, pares evaluados "
            "y posición): su validación es optimista. No forma parte del hash"
        ),
    )

    @model_validator(mode="after")
    def _check_recalibration_window(self) -> RunConfig:
        recal = self.strategy.beta_recalibration
        if recal is None:
            return self
        minimum = min_recalibration_window(self.analysis.maxlag)
        if recal.window < minimum:
            raise ConfigError(
                "Recalibración de β no válida: «strategy.beta_recalibration.window» "
                f"(observaciones de cada estimación) debe ser al menos {minimum} con "
                f"{self.analysis.maxlag} rezagos máximos: max(60, 2·(rezagos + 2) + 31); "
                f"recibido: {recal.window}.",
                code="CONFIGURACION_ESTRATEGIA_INVALIDA",
                details={
                    "campo": "strategy.beta_recalibration.window",
                    "window": recal.window,
                    "minimo": minimum,
                    "maxlag": self.analysis.maxlag,
                },
            )
        return self


def _json_default(obj: Any) -> Any:
    if isinstance(obj, BaseModel):
        return obj.model_dump(mode="json")
    if isinstance(obj, datetime | date):
        return obj.isoformat()
    if isinstance(obj, Enum):
        return obj.value
    if isinstance(obj, Path):
        return obj.as_posix()
    if isinstance(obj, set | frozenset):
        return sorted(obj)
    raise TypeError(f"Tipo no serializable a JSON: {type(obj).__name__}")


def _to_jsonable(obj: Any) -> Any:
    return obj.model_dump(mode="json") if isinstance(obj, BaseModel) else obj


def _dumps(obj: Any, *, indent: int | None) -> str:
    separators = (",", ":") if indent is None else (",", ": ")
    try:
        return json.dumps(
            _to_jsonable(obj),
            sort_keys=True,
            separators=separators,
            ensure_ascii=False,
            allow_nan=False,
            indent=indent,
            default=_json_default,
        )
    except ValueError as exc:
        fields = _non_finite_fields(_to_jsonable(obj))
        where = f" ({', '.join(fields[:6])})" if fields else ""
        raise ConfigError(
            f"La configuración contiene valores no finitos (NaN o infinito){where}, que no se "
            "pueden guardar en JSON. Revisa los parámetros.",
            code="RUN_CONFIG_NO_SERIALIZABLE",
            details={"campos": fields},
        ) from exc


def _non_finite_fields(value: Any, path: str = "") -> list[str]:
    """Rutas (p. ej. ``strategy.stop_z``) de los valores NaN o infinitos."""
    if isinstance(value, float) and not math.isfinite(value):
        return [path or "(valor)"]
    if isinstance(value, dict):
        out: list[str] = []
        for key, item in value.items():
            out += _non_finite_fields(item, f"{path}.{key}" if path else str(key))
        return out
    if isinstance(value, list | tuple):
        out = []
        for i, item in enumerate(value):
            out += _non_finite_fields(item, f"{path}[{i}]")
        return out
    return []


def canonical_json(obj: Any) -> str:
    """JSON canónico: claves ordenadas, sin espacios, UTF-8 legible, floats con ``repr``."""
    return _dumps(obj, indent=None)


def _sha256(payload: Any) -> str:
    return hashlib.sha256(canonical_json(payload).encode("utf-8")).hexdigest()


def _omit_none(dump: dict[str, Any], *, provenance: bool) -> dict[str, Any]:
    """Quita de un ``RunConfig`` volcado a JSON los campos de ``HASH_OMIT_IF_NONE`` que son
    ``None`` (y, con ``provenance``, los registros de procedencia nulos)."""
    out = dict(dump)
    for path in HASH_OMIT_IF_NONE:
        section, name = path.split(".")
        part = out.get(section)
        if isinstance(part, dict) and name in part and part[name] is None:
            out[section] = {k: v for k, v in part.items() if k != name}
    if provenance:
        for name in PROVENANCE_FIELDS:
            if name in out and out[name] is None:
                del out[name]
    return out


def _identity_dump(cfg: RunConfig) -> dict[str, Any]:
    """Contenido que identifica la configuración: sin ``HASH_EXCLUDED`` y sin los campos de
    ``HASH_OMIT_IF_NONE`` que son ``None`` (decisión H10)."""
    return _omit_none(cfg.model_dump(mode="json", exclude=set(HASH_EXCLUDED)), provenance=False)


def config_hash(cfg: RunConfig) -> str:
    """Identidad de la configuración (sin los campos de ``HASH_EXCLUDED``; los campos de
    ``HASH_OMIT_IF_NONE`` solo cuentan cuando tienen valor)."""
    return _sha256(_identity_dump(cfg))


def _legacy_v1_hash(cfg: RunConfig) -> str:
    """Hash de la versión 1: el JSON tal como se guardó (campos presentes en el archivo),
    sin ``config_hash`` ni ``code_version``."""
    return _sha256(cfg.model_dump(mode="json", exclude=set(_HASH_EXCLUDED_V1), exclude_unset=True))


def _git(*args: str) -> str:
    result = subprocess.run(
        ["git", *args],
        cwd=Path(__file__).resolve().parent,
        capture_output=True,
        text=True,
        timeout=_GIT_TIMEOUT_S,
        check=True,
    )
    return result.stdout.strip()


def git_version() -> str:
    """Hash del commit (``-dirty`` si hay cambios sin confirmar) o ``GIT_COMMIT``."""
    env = os.environ.get("GIT_COMMIT", "").strip()
    if env:
        return env
    try:
        head = _git("rev-parse", "HEAD")
        dirty = _git("status", "--porcelain", "--untracked-files=no")
    except (OSError, subprocess.SubprocessError, ValueError):
        return UNKNOWN_VERSION
    if not head:
        return UNKNOWN_VERSION
    return f"{head}-dirty" if dirty else head


def save_run_config(cfg: RunConfig, path: Path | str) -> Path:
    """Escribe ``run_config.json`` legible (indentado, claves ordenadas, LF) con su hash."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(run_config_bytes(cfg))
    return path


def run_config_bytes(cfg: RunConfig) -> bytes:
    """Mismo contenido que escribe ``save_run_config`` (para exportaciones). Los campos de la
    fase 4 que son ``None`` no se escriben (H10): una configuración sin ellos tiene los mismos
    bytes que en la fase 3."""
    stamped = cfg.model_copy(update={"config_hash": config_hash(cfg)})
    payload = _omit_none(stamped.model_dump(mode="json"), provenance=True)
    return (_dumps(payload, indent=2) + "\n").encode("utf-8")


# --------------------------------------------------------------------------- errores de formato

#: Tipo de error de pydantic → problema en español (``{...}`` se rellena con ``ctx``).
_PROBLEMS_ES: dict[str, str] = {
    "missing": "falta este campo",
    "extra_forbidden": "campo no reconocido",
    "float_parsing": "debe ser un número",
    "float_type": "debe ser un número",
    "finite_number": "debe ser un número finito",
    "int_parsing": "debe ser un número entero",
    "int_type": "debe ser un número entero",
    "int_from_float": "debe ser un número entero (sin decimales)",
    "int_parsing_size": "es un número entero demasiado grande",
    "bool_parsing": "debe ser true o false",
    "bool_type": "debe ser true o false",
    "string_type": "debe ser un texto entre comillas",
    "dict_type": "debe ser un objeto JSON ({…})",
    "model_type": "debe ser un objeto JSON ({…})",
    "model_attributes_type": "debe ser un objeto JSON ({…})",
    "list_type": "debe ser una lista JSON ([…])",
    "date_type": "debe ser una fecha AAAA-MM-DD",
    "date_parsing": "debe ser una fecha AAAA-MM-DD",
    "date_from_datetime_parsing": "debe ser una fecha AAAA-MM-DD",
    "date_from_datetime_inexact": "debe ser una fecha AAAA-MM-DD (sin hora)",
    "datetime_type": "debe ser una fecha y hora ISO (AAAA-MM-DDTHH:MM:SS)",
    "datetime_parsing": "debe ser una fecha y hora ISO (AAAA-MM-DDTHH:MM:SS)",
    "datetime_from_date_parsing": "debe ser una fecha y hora ISO (AAAA-MM-DDTHH:MM:SS)",
    "greater_than": "debe ser mayor que {gt}",
    "greater_than_equal": "debe ser mayor o igual que {ge}",
    "less_than": "debe ser menor que {lt}",
    "less_than_equal": "debe ser como máximo {le}",
    "literal_error": "debe ser uno de estos valores: {expected}",
    "enum": "debe ser uno de estos valores: {expected}",
    "string_too_short": "es demasiado corto",
    "string_too_long": "es demasiado largo",
    "too_short": "tiene muy pocos elementos",
    "too_long": "tiene demasiados elementos",
    "string_pattern_mismatch": "no tiene el formato esperado",
}


def _field_path(loc: tuple[Any, ...]) -> str:
    text = ""
    for part in loc:
        text += f"[{part}]" if isinstance(part, int) else (f".{part}" if text else str(part))
    return text or "configuración"


def _ctx_text(value: Any) -> str:
    text = str(value).replace(" or ", " o ")
    return text.replace(".", ",") if isinstance(value, float) else text


def _problem(err: dict[str, Any]) -> str:
    kind = err.get("type", "")
    ctx = err.get("ctx") or {}
    if kind in ("value_error", "assertion_error") and "error" in ctx:
        return str(ctx["error"])  # mensaje de un validador propio
    template = _PROBLEMS_ES.get(kind)
    if template is None:
        return f"valor no válido (tipo de error «{kind}»)"
    try:
        return template.format(**{k: _ctx_text(v) for k, v in ctx.items()})
    except (KeyError, IndexError):
        return template


def _received(value: Any) -> str:
    if isinstance(value, str):
        text = value
    else:
        try:
            text = json.dumps(value, ensure_ascii=False, sort_keys=True, default=str)
        except (TypeError, ValueError):
            text = repr(value)
    return text if len(text) <= _MAX_VALUE_CHARS else text[: _MAX_VALUE_CHARS - 1] + "…"


def _validation_problems(exc: ValidationError) -> list[dict[str, str | None]]:
    problems = []
    for err in exc.errors():
        missing = err.get("type") == "missing"
        problems.append(
            {
                "campo": _field_path(tuple(err.get("loc", ()))),
                "problema": _problem(err),
                "recibido": None if missing else _received(err.get("input")),
            }
        )
    return problems


def _describe(problem: dict[str, str | None]) -> str:
    text = f"«{problem['campo']}» {problem['problema']}"
    if problem["recibido"] is not None:
        text += f" (recibido: {problem['recibido']})"
    return text


# --------------------------------------------------------------------------- cargar


def load_run_config(path: Path | str) -> RunConfig:
    """Lee un ``run_config.json`` y verifica que su hash corresponda a su contenido."""
    path = Path(path)
    try:
        content = path.read_bytes()
    except FileNotFoundError as exc:
        raise ConfigError(
            f"No se encontró el archivo de configuración {path}.",
            code="RUN_CONFIG_NO_ENCONTRADO",
            details={"path": str(path)},
        ) from exc
    return parse_run_config(content, path.name, location=str(path))


def parse_run_config(
    content: bytes | str, name: str = "run_config.json", *, location: str | None = None
) -> RunConfig:
    """Como ``load_run_config``, pero desde el contenido (p. ej. un archivo subido a la API).

    ``name`` es el nombre que citan los mensajes; ``location`` (por defecto ``name``) va en
    ``details["path"]``. Mismas verificaciones y mismos errores que ``load_run_config``."""
    path = PurePath(name or "run_config.json")
    where = location if location is not None else path.name
    try:
        # «utf-8-sig»: un archivo guardado con BOM (habitual en editores de Windows) es válido.
        text = content.decode("utf-8-sig") if isinstance(content, bytes) else content
        raw = json.loads(text.removeprefix("\ufeff"))
    except UnicodeDecodeError as exc:
        raise ConfigError(
            f"El archivo {path.name} no es un JSON válido (no está codificado en UTF-8). Guárdalo "
            "como UTF-8 o vuelve a exportarlo desde el laboratorio.",
            code="RUN_CONFIG_INVALIDO",
            details={"path": where, "motivo": "codificacion"},
        ) from exc
    except json.JSONDecodeError as exc:
        problem = (
            "el archivo está vacío"
            if not text.strip()
            else f"error de sintaxis en la línea {exc.lineno}, columna {exc.colno}"
        )
        raise ConfigError(
            f"El archivo {path.name} no es un JSON válido ({problem}). Si lo editaste a mano, "
            "revisa comas y comillas, o vuelve a exportarlo desde el laboratorio.",
            code="RUN_CONFIG_INVALIDO",
            details={"path": where, "linea": exc.lineno, "columna": exc.colno},
        ) from exc
    if not isinstance(raw, dict):
        raise ConfigError(
            f"El archivo {path.name} no contiene una configuración (se esperaba un objeto JSON).",
            code="RUN_CONFIG_INVALIDO",
            details={"path": where},
        )
    version = raw.get("schema_version", SCHEMA_VERSION)
    if not isinstance(version, int) or isinstance(version, bool) or version > SCHEMA_VERSION:
        raise ConfigError(
            f"El archivo {path.name} usa la versión de esquema {version!r}, más nueva que la que "
            f"entiende esta versión del laboratorio ({SCHEMA_VERSION}). Actualiza el laboratorio.",
            code="RUN_CONFIG_VERSION",
            details={"path": where, "schema_version": version},
        )
    try:
        cfg = RunConfig.model_validate(raw)
    except ValidationError as exc:
        problems = _validation_problems(exc)
        listed = "; ".join(_describe(p) for p in problems[:_MAX_REPORTED_ERRORS])
        if len(problems) > _MAX_REPORTED_ERRORS:
            listed += f"; y {len(problems) - _MAX_REPORTED_ERRORS} problema(s) más"
        raise ConfigError(
            f"El archivo {path.name} no tiene el formato de un run_config.json: {listed}. Si lo "
            "editaste a mano, corrige esos campos o vuelve a exportarlo desde el laboratorio.",
            code="RUN_CONFIG_INVALIDO",
            details={"path": where, "errores": problems},
        ) from None
    except LabError as exc:  # coherencia de parámetros (umbrales, costes…)
        raise ConfigError(
            f"El archivo {path.name} tiene parámetros no válidos: {exc.message}",
            code=exc.code,
            details={**exc.details, "path": where},
        ) from exc

    legacy = cfg.schema_version < SCHEMA_VERSION
    # Un archivo de la versión 1 se verifica con la definición del hash de entonces.
    stored_def = _legacy_v1_hash(cfg) if legacy else config_hash(cfg)
    if cfg.config_hash is not None and cfg.config_hash != stored_def:
        raise ConfigError(
            f"El hash de {path.name} no coincide con su contenido (guardado {cfg.config_hash[:12]}…, "
            f"calculado {stored_def[:12]}…): el archivo se modificó después de exportarlo. Para "
            "reproducir un análisis usa el archivo original; si quieres cambiar parámetros, hazlo "
            "desde el laboratorio para obtener una configuración nueva con su propio hash.",
            code="RUN_CONFIG_HASH_DISTINTO",
            details={"path": where, "guardado": cfg.config_hash, "calculado": stored_def},
        )
    if legacy:
        cfg = cfg.model_copy(update={"schema_version": SCHEMA_VERSION})
    expected = config_hash(cfg)
    if cfg.config_hash != expected:
        cfg = cfg.model_copy(update={"config_hash": expected})
    return cfg
