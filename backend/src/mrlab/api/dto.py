"""Serialización de los resultados del núcleo para la API (DTO reutilizables por varios routers).

- ``RunConfigIn`` (y sus partes): el ``RunConfig`` del núcleo con descripciones en español para
  /docs; ``core_config(cfg)`` lo convierte en el ``RunConfig`` del núcleo (misma identidad/hash).
- ``pair_analysis_out(analysis, show_test_period)`` → ``PairAnalysisOut``.
- ``backtest_segment_out(bt)`` → ``BacktestSegmentOut`` (con ``rebalancing``: tabla de tramos,
  rebalanceos por operación y su coste con β recalibrado; null con β fijo, decisión H24).
- ``analysis_out(result)`` → ``AnalysisOut``; ``backtest_out(result)`` → ``BacktestOut``. Los
  dos llevan ``notes``: los avisos de procedencia del servidor (``RunResult.notes``, H28 y H33).

Reglas:
- Nunca NaN/±inf: las series pasan por ``series_out``/``frame_columns`` y los diccionarios libres
  (``details`` de incidencias y eventos) por ``json_safe``. Además, FastAPI serializa con
  pydantic, que escribe ``null`` para cualquier float no finito que quede en un modelo.
- Con un OU NO válido la respuesta no tiene λ, μ, σ, σ_eq, vida media, bandas ni z: el OU se
  serializa como ``OUInvalidOut``, que no tiene esos campos (prohibición de la sección 17).
- Toda respuesta con resultados lleva ``disclaimer`` y ``synthetic`` (y ``data_origin``).
- Las series para gráficos (precios, spread, z) terminan al final de la VALIDACIÓN si la
  ejecución no incluye la prueba: el periodo de prueba no se muestra hasta ejecutarla en un
  estudio (se informa en ``chart_note``). Las estimaciones no cambian: siempre usan solo la
  formación.
- Con β fijo y sin registros de procedencia, el JSON es el de la fase 3 más ``notes = []`` y
  ``rebalancing = null``.
- ``backtest_segment_out`` solo recibe backtests de ``run_pair`` (formación, validación o
  prueba). Un tramo de evaluación del avance por ventanas (``segment = None``, H34) tiene su
  propio DTO.

Universo (fase 4, WP8b; sección «universo» al final del módulo):
- ``UniverseRankRequest`` (POST /universe/rank) → ``to_core()`` → ``RankingRequest`` del núcleo,
  que hace las comprobaciones previas en español (``validate_ranking_request``).
- ``UniverseRankConfigIn`` (POST /universe/rank/replay): la forma EXACTA de
  ``ranking_config.json``; ``to_core()`` → ``UniverseRankConfig``.
- ``UniverseRankExportRequest`` (POST /universe/rank/{job_id}/export): pesos y formato.
- ``RankingResult``: el resultado del núcleo con el aviso educativo de ``EducationalOut``
  (``JobOut.result`` cuando ``kind = «ranking»``). Las filas no llevan metadatos de series:
  ``config_parts`` solo tiene ``pair``, ``frozen_split`` y ``selection_record`` (H36).
- ``synthetic_universe_out()`` → ``SyntheticUniverseOut`` (GET /universe/synthetic, H21).
"""

from __future__ import annotations

import math
import re
from collections.abc import Callable
from datetime import date, datetime
from enum import Enum
from typing import Annotated, Any, Literal

import numpy as np
import pandas as pd
from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    WithJsonSchema,
    field_validator,
    model_validator,
)

from mrlab.analysis.pair_pipeline import (
    STATUS_LABELS,
    STRATEGY_BLOCKING_CODES,
    AnalysisConfig,
    Cause,
    PairAnalysis,
    PairStatus,
)
from mrlab.analysis.ranking import RANKING_SCHEMA_VERSION as CORE_RANKING_SCHEMA_VERSION
from mrlab.analysis.ranking import (
    RankingRequest,
    ScoreWeights,
    UniverseCutDates,
    UniverseRankConfig,
    UniverseSeries,
    _check_schema_version,
)
from mrlab.analysis.ranking import RankingResult as CoreRankingResult
from mrlab.analysis.runner import RunResult
from mrlab.api.errors import RequestValueError
from mrlab.api.openapi_models import EducationalOut, ValidationReportOut, describe
from mrlab.api.schemas import (
    ColumnsOut,
    SeriesOut,
    clean_float,
    frame_columns,
    series_out,
)
from mrlab.backtest.engine import (
    DAILY_COLUMNS,
    EXECUTION_CONVENTION,
    RECALIBRATION_DAILY_COLUMNS,
    BacktestResult,
    Event,
    RebalanceSummary,
    Trade,
)
from mrlab.backtest.metrics import METRIC_HELP, Metrics
from mrlab.backtest.split import SampleSplit, SplitConfig
from mrlab.data.calendar import periods_per_year, time_unit_label
from mrlab.data.presets import SYNTHETIC_UNIVERSE
from mrlab.data.providers.synthetic import PRESET_SEED as SYNTHETIC_UNIVERSE_SEED
from mrlab.data.providers.synthetic import synthetic_universe_truth
from mrlab.data.validation import ValidationIssue, ValidationReport
from mrlab.domain.models import (
    AssetClass,
    CalendarType,
    DataOrigin,
    Segment,
    SeriesMeta,
    SpreadType,
)
from mrlab.model.diagnostics import OUStability, ResidualDiagnostics
from mrlab.model.ou import BANDS_VS_INTERVALS_NOTE, OUFit, OUForecast, OUStatus
from mrlab.model.spread import HedgeFit
from mrlab.reporting.run_config import PairSpec, RunConfig, SeriesRef, ThresholdTuningRecord
from mrlab.stats.cointegration import (
    DIRECTION_ORDER,
    Direction,
    EGDecision,
    EGResult,
    EGStability,
)
from mrlab.stats.integration import IntegrationResult
from mrlab.strategy.params import CostParams, StrategyParams

SEGMENT_LABELS = {
    Segment.TRAIN: "formación",
    Segment.VALIDATION: "validación",
    Segment.TEST: "prueba",
}
SEGMENT_ORDER = (Segment.TRAIN, Segment.VALIDATION, Segment.TEST)

IN_SAMPLE_NOTE = (
    "Formación: dentro de muestra (los parámetros se estimaron con estos mismos datos); el "
    "resultado es solo ilustrativo."
)
BLOCKED_PREFIX = "La simulación de la estrategia está bloqueada para este par."

#: Descripción de ``notes`` (RunResult.notes) en las respuestas de análisis y backtest.
NOTES_DESCRIPTION = (
    "Avisos de procedencia que genera el servidor (decisiones H28 y H33): el par se eligió en un "
    "ranking (su validación ya se usó para elegirlo y es optimista), su estado usa la familia "
    "de la corrección del ranking, o los umbrales salen de la rejilla de validación. Lista vacía "
    "sin esos registros en la configuración. En el backtest también encabezan los avisos de cada "
    "segmento."
)
REBALANCING_DESCRIPTION = (
    "Recalibración de β (decisiones H18, H24 y H32): número y coste de los rebalanceos de la "
    "pierna x, desglose por operación (by_trade) y tabla de tramos (segments: β, validez, ADF "
    "informativo y, si el tramo es válido, el OU del tramo). Sus costes ya están incluidos en "
    "los de las operaciones y en la serie diaria. Null con β fijo."
)


# --------------------------------------------------------------------------- utilidades


def json_safe(value: Any) -> Any:
    """Convierte un valor arbitrario en algo JSON válido: NaN/±inf → None, numpy → Python,
    fechas → ISO, enums → su valor, modelos → dict."""
    if value is None or isinstance(value, (bool, str)):
        return value
    if isinstance(value, int):
        return value
    if isinstance(value, float):
        return clean_float(value)
    if isinstance(value, np.generic):
        return json_safe(value.item())
    if isinstance(value, Enum):
        return json_safe(value.value)
    if isinstance(value, pd.Timestamp):
        return value.isoformat()
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, BaseModel):
        return json_safe(value.model_dump(mode="json"))
    if isinstance(value, dict):
        return {str(k): json_safe(v) for k, v in value.items()}
    if isinstance(value, (list, tuple, set, frozenset)):
        return [json_safe(v) for v in value]
    if isinstance(value, np.ndarray):
        return [json_safe(v) for v in value.tolist()]
    return str(value)


def _plural(time_unit: str) -> str:
    return "días" + time_unit[3:] if time_unit.startswith("día") else time_unit


def _trim(obj: pd.Series | pd.DataFrame | None, end: date | None):
    if obj is None or end is None:
        return obj
    return obj.loc[: pd.Timestamp(end)]


def _safe_issue(issue: ValidationIssue) -> ValidationIssue:
    return issue.model_copy(update={"details": json_safe(issue.details)})


def _safe_report(report: ValidationReport) -> ValidationReportOut:
    """Informe JSON-seguro (``details`` sin NaN) en su versión documentada para /docs."""
    safe = report.model_copy(
        update={
            "issues": [_safe_issue(i) for i in report.issues],
            "series": [
                s.model_copy(update={"issues": [_safe_issue(i) for i in s.issues]})
                for s in report.series
            ],
        }
    )
    return ValidationReportOut.model_validate(safe.model_dump())


# --------------------------------------------------------------------------- entradas (/docs)
#
# Subclases de los modelos del núcleo que SOLO añaden descripciones en español al esquema
# OpenAPI (mismos campos, tipos, valores por defecto y validadores). Antes de usarlas en el
# núcleo se convierten con ``core_config``/``to_core``: el núcleo compara modelos por tipo y la
# identidad (``config_hash``) se calcula sobre el ``RunConfig`` del núcleo.

SERIES_REF_FIELDS = {
    "provider": "Proveedor de datos (p. ej. «yahoo», «csv», «synthetic»).",
    "symbol": "Símbolo de la serie en el proveedor (p. ej. «KO», «^GSPC», «SINT-COI-A»).",
    "snapshot_id": (
        "Instantánea de la caché local. Si se indica, se usa exactamente esa instantánea, sin "
        "red (reproducción exacta). Las respuestas devuelven la configuración ya fijada."
    ),
    "start": "Inicio (AAAA-MM-DD). Obligatorio sin snapshot_id; con él, recorta la instantánea.",
    "end": "Fin (AAAA-MM-DD). Obligatorio sin snapshot_id; con él, recorta la instantánea.",
}
PAIR_FIELDS = {
    "a": "Serie A del par.",
    "b": "Serie B del par.",
    "exec_a": (
        "Instrumento ejecutable (proxy) de la pierna A, para índices y futuros (p. ej. SPY para "
        "^GSPC). Debe elegirse explícitamente: el laboratorio nunca sustituye un índice por su "
        "proxy en silencio; sin él, la simulación queda bloqueada (PROXY_REQUERIDO)."
    ),
    "exec_b": "Instrumento ejecutable (proxy) de la pierna B (ver exec_a).",
}
SPLIT_FIELDS = {
    "train": "Fracción de formación (por defecto 0,6): selección, α, β y OU.",
    "validation": "Fracción de validación (por defecto 0,2): ajuste de umbrales.",
    "test": (
        "Fracción de prueba (por defecto 0,2): se evalúa UNA vez, solo dentro de un estudio. "
        "Las tres fracciones deben sumar 1."
    ),
}
ANALYSIS_FIELDS = {
    "spread_type": "Tipo de spread: «log» (por defecto; log-precios) o «precio».",
    "alpha_level": (
        "Nivel α de las pruebas (por defecto 0,05). La evidencia de cointegración usa el p-value "
        "AJUSTADO por pruebas múltiples de la dirección elegida."
    ),
    "fdr_q": "q de la corrección por pruebas múltiples (por defecto 0,05).",
    "fdr_method": "Corrección: «bh» (Benjamini–Hochberg, por defecto) o «by» (Benjamini–Yekutieli).",
    "maxlag": "Rezagos máximos de ADF y Engle–Granger, elegidos por AIC (por defecto 12).",
    "direction": (
        "Dirección de Engle–Granger: «a_sobre_b» (A dependiente) o «b_sobre_a». Null = automática "
        "(la de menor p-value, indicada en la respuesta)."
    ),
    "split": "División cronológica formación/validación/prueba (60/20/20 por defecto).",
    "min_train_obs": "Mínimo de observaciones comunes en formación (por defecto 500).",
    "stability_window": "Ventana de estabilidad, en observaciones (por defecto 252).",
    "stability_step": "Paso entre ventanas de estabilidad (por defecto 63).",
    "max_fail_frac": (
        "Fracción máxima de ventanas que no rechazan antes de declarar «resultado inestable» "
        "(por defecto 0,40)."
    ),
    "half_life_max": "Vida media máxima operable, en días de negociación (por defecto 126).",
    "half_life_min": "Vida media mínima operable, en días de negociación (por defecto 1).",
    "correlation_filter": (
        "Filtro exploratorio de correlación (por defecto desactivado). Nunca sustituye a la "
        "prueba de cointegración."
    ),
    "correlation_min": "Correlación mínima del filtro, si está activado (por defecto 0,5).",
    "forecast_horizons": "Horizontes de pronóstico del OU, en observaciones (por defecto 1, 5, 20).",
    "forecast_level": "Nivel de los intervalos de pronóstico (por defecto 0,95).",
}
STRATEGY_EXTRA_FIELDS = {
    "initial_capital": "Capital inicial asignado al par (por defecto 10.000, en su moneda).",
    "allow_short": (
        "Permitir ventas en corto (por defecto sí). Sin cortos, las señales que exigen vender "
        "una pierna se registran como «señal no ejecutable»."
    ),
    "zscore_mode": (
        "«fijo» (por defecto: μ y σ_eq fijos de formación) o «movil» (solo comparación pedagógica)."
    ),
    "rolling_window": "Ventana del z móvil (solo con zscore_mode = «movil»).",
}
RUN_CONFIG_FIELDS = {
    "schema_version": "Versión del esquema de run_config.json.",
    "pair": "Par analizado y, si hace falta, sus instrumentos ejecutables.",
    "analysis": "Parámetros del análisis estadístico (todo se estima solo con la formación).",
    "strategy": "Parámetros de la estrategia (umbrales en z, stops, capital, apalancamiento).",
    "costs": "Costes de transacción, préstamo de cortos y financiación.",
    "frozen_split": (
        "Fechas de corte congeladas. Null = se calculan con «analysis.split» y la respuesta las "
        "devuelve fijadas."
    ),
    "seeds": "Semillas usadas (datos SINTÉTICOS); la respuesta las completa.",
    "include_test": (
        "Incluir el segmento de prueba. En /pairs/analyze, /backtest y /export debe ser false: la "
        "prueba solo se ejecuta dentro de un estudio (/api/studies)."
    ),
    "data_origin": "HISTORICO o SINTETICO; lo fija el laboratorio según los datos usados.",
    "series": "Metadatos de las series usadas (los rellena el laboratorio; no forman parte del hash).",
    "test_history": (
        "Hashes de las configuraciones con las que ya se ejecutó la prueba (marca de prueba "
        "contaminada; no forman parte del hash)."
    ),
    "code_version": "Versión del código (hash de git); la rellena el laboratorio.",
    "config_hash": "SHA-256 de la configuración canónica; lo recalcula el laboratorio.",
}


#: Ejemplo para /docs: KO/PEP de Yahoo (cualquier par sirve; ninguno se asume cointegrado).
RUN_CONFIG_EXAMPLE: dict[str, Any] = {
    "pair": {
        "a": {"provider": "yahoo", "symbol": "KO", "start": "2016-01-04", "end": "2021-12-31"},
        "b": {"provider": "yahoo", "symbol": "PEP", "start": "2016-01-04", "end": "2021-12-31"},
    },
    "strategy": {"entry_z": 2.0, "exit_z": 0.5, "stop_z": 3.5},
}


def _with_example(
    descriptions: dict[str, str], example: dict[str, Any]
) -> Callable[[dict[str, Any], type], None]:
    base = describe(descriptions)

    def extra(schema: dict[str, Any], model: type) -> None:
        base(schema, model)
        schema["examples"] = [example]

    return extra


#: Límites de las entradas de la API (el núcleo no los necesita; decisión F30).
MAX_SYMBOL_CHARS = 40
MAX_PROVIDER_CHARS = 40
MAX_SNAPSHOT_CHARS = 200
MAX_TEST_HISTORY = 1000
MAX_HASH_CHARS = 64
MAX_SERIES_META = 4
MAX_SEEDS = 20
_ISO_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")

#: Fecha como texto AAAA-MM-DD (el núcleo guarda el texto tal cual: el hash no cambia).
DateText = Annotated[str, WithJsonSchema({"type": "string", "format": "date"})]
#: Hash SHA-256 de una configuración (hexadecimal).
HashText = Annotated[str, StringConstraints(max_length=MAX_HASH_CHARS)]


class SeriesRefIn(SeriesRef):
    """Referencia a una serie: instantánea de la caché o proveedor + símbolo + rango."""

    model_config = ConfigDict(json_schema_extra=describe(SERIES_REF_FIELDS))

    provider: str = Field(min_length=1, max_length=MAX_PROVIDER_CHARS)
    symbol: str = Field(min_length=1, max_length=MAX_SYMBOL_CHARS)
    snapshot_id: str | None = Field(None, max_length=MAX_SNAPSHOT_CHARS)
    start: DateText | None = None
    end: DateText | None = None

    @field_validator("start", "end")
    @classmethod
    def _iso_date(cls, value: str | None) -> str | None:
        if value is None:
            return None
        try:
            if not _ISO_DATE.fullmatch(value):
                raise ValueError(value)
            date.fromisoformat(value)
        except ValueError:
            raise RequestValueError(
                "fecha inválida: usa el formato AAAA-MM-DD (p. ej. 2020-01-31)"
            ) from None
        return value

    @model_validator(mode="after")
    def _check_range(self) -> SeriesRefIn:
        if not self.snapshot_id and (self.start is None or self.end is None):
            raise RequestValueError(
                "sin «snapshot_id» hay que indicar «start» y «end» (formato AAAA-MM-DD) para "
                "cargar la serie del proveedor"
            )
        if self.start is not None and self.end is not None and self.start > self.end:
            raise RequestValueError(
                f"la fecha de inicio ({self.start}) es posterior a la de fin ({self.end})"
            )
        return self


class PairSpecIn(PairSpec):
    """Par analizado y sus instrumentos ejecutables (proxies) opcionales."""

    model_config = ConfigDict(json_schema_extra=describe(PAIR_FIELDS))

    a: SeriesRefIn
    b: SeriesRefIn
    exec_a: SeriesRefIn | None = None
    exec_b: SeriesRefIn | None = None


# ``allow_inf_nan=False``: un número infinito (JSON 1e999) o NaN es un error de la petición (422
# con el campo exacto), no un 400 al calcular el hash (decisión F30).


class SplitConfigIn(SplitConfig):
    """Proporciones de la división cronológica (deben sumar 1)."""

    model_config = ConfigDict(allow_inf_nan=False, json_schema_extra=describe(SPLIT_FIELDS))


class AnalysisConfigIn(AnalysisConfig):
    """Parámetros del análisis estadístico del par."""

    model_config = ConfigDict(allow_inf_nan=False, json_schema_extra=describe(ANALYSIS_FIELDS))

    split: SplitConfigIn = SplitConfigIn()


class StrategyParamsIn(StrategyParams):
    """Parámetros de la estrategia (sección 7.1)."""

    model_config = ConfigDict(
        allow_inf_nan=False, json_schema_extra=describe(STRATEGY_EXTRA_FIELDS)
    )


class CostParamsIn(CostParams):
    """Costes (sección 9). Comisión y slippage en puntos básicos del nocional operado."""

    model_config = ConfigDict(allow_inf_nan=False)


class RunConfigIn(RunConfig):
    """Configuración completa y reproducible de una ejecución (``run_config.json``)."""

    model_config = ConfigDict(
        allow_inf_nan=False,
        json_schema_extra=_with_example(RUN_CONFIG_FIELDS, RUN_CONFIG_EXAMPLE),
    )

    pair: PairSpecIn
    analysis: AnalysisConfigIn = AnalysisConfigIn()
    strategy: StrategyParamsIn = StrategyParamsIn()
    costs: CostParamsIn = CostParamsIn()
    seeds: dict[str, int] = Field(default_factory=dict, max_length=MAX_SEEDS)
    series: list[SeriesMeta] = Field(default_factory=list, max_length=MAX_SERIES_META)
    test_history: list[HashText] = Field(default_factory=list, max_length=MAX_TEST_HISTORY)


def to_core(model: BaseModel, cls: type[BaseModel]) -> Any:
    """Copia de ``model`` como instancia EXACTA de ``cls`` (clase del núcleo), revalidada."""
    if type(model) is cls:
        return model
    return cls.model_validate(model.model_dump())


def core_config(cfg: RunConfig) -> RunConfig:
    """``RunConfigIn`` (o cualquier subclase) → ``RunConfig`` del núcleo."""
    return to_core(cfg, RunConfig)


# --------------------------------------------------------------------------- modelos


class PricesOut(BaseModel):
    """Precios alineados de las dos piernas (formato columnar, mismas fechas)."""

    symbol_a: str = Field(description="Símbolo de la pierna A")
    symbol_b: str = Field(description="Símbolo de la pierna B")
    dates: list[str] = Field(description="Fechas ISO (AAAA-MM-DD)")
    a: list[float | None] = Field(description="Precios de A")
    b: list[float | None] = Field(description="Precios de B")


class BandsOut(BaseModel):
    """Bandas estacionarias del OU: μ ± 1 y ± 2 σ_eq (solo con un OU válido)."""

    mu: float = Field(description="μ: referencia estadística del modelo (nunca «valor justo»)")
    sigma_eq: float = Field(description="Desviación estacionaria σ_eq = σ/√(2λ)")
    upper1: float = Field(description="μ + 1·σ_eq")
    lower1: float = Field(description="μ − 1·σ_eq")
    upper2: float = Field(description="μ + 2·σ_eq")
    lower2: float = Field(description="μ − 2·σ_eq")
    note: str = Field(BANDS_VS_INTERVALS_NOTE, description="Bandas frente a intervalos predictivos")


class OUUnitsOut(BaseModel):
    """Unidades de los parámetros del OU (Δt = 1 observación)."""

    time_unit: str = Field(description="Unidad de tiempo, p. ej. «día de negociación»")
    lam: str = Field(description="Unidad de λ (velocidad de reversión)")
    half_life: str = Field(description="Unidad de la vida media")
    sigma: str = Field(description="Unidad de σ (volatilidad instantánea)")
    sigma_eq: str = Field(description="Unidad de σ_eq (desviación estacionaria)")
    mu: str = Field(description="Unidad de μ (nivel del spread)")


class _OUCommon(BaseModel):
    nobs: int = Field(description="Transiciones usadas en el AR(1) de formación")
    dt: float = Field(description="Δt en observaciones")
    time_unit: str = Field(description="Unidad de tiempo")
    a: float | None = Field(None, description="Constante del AR(1) X_{t+1} = a + b·X_t + ε")
    b: float | None = Field(None, description="Coeficiente del AR(1)")
    a_se: float | None = Field(None, description="Error estándar de a")
    b_se: float | None = Field(None, description="Error estándar de b")
    s2: float | None = Field(None, description="Varianza residual del AR(1)")
    message: str = Field(description="Interpretación en español")
    warnings: list[str] = Field(default_factory=list, description="Avisos del ajuste")
    df_stat: float | None = Field(None, description="Estadístico de Dickey–Fuller aumentado")
    df_crit: float | None = Field(None, description="Valor crítico de MacKinnon al nivel df_alpha")
    df_pvalue: float | None = Field(None, description="p-value de MacKinnon")
    df_lags: int | None = Field(None, description="Rezagos de las diferencias (AIC)")
    df_alpha: float = Field(description="Nivel de la prueba de raíz unitaria")
    df_estimated_residual: bool = Field(
        description="True: valores críticos de residuo estimado (como Engle–Granger)"
    )
    near_unit_root: bool = Field(description="0 < b < 1 pero b no se distingue de 1")


class OUValidOut(_OUCommon):
    """Ajuste OU válido: 0 < b < 1 y la prueba ADF rechaza la raíz unitaria (decisión O7)."""

    status: Literal["valido"] = Field(description="Estado del ajuste")
    valid: Literal[True] = Field(True, description="Siempre true: el ajuste OU es válido.")
    lam: float = Field(description="λ: velocidad de reversión")
    mu: float = Field(description="μ: referencia estadística del modelo")
    sigma: float = Field(description="σ: volatilidad instantánea")
    sigma_eq: float = Field(description="σ_eq = σ/√(2λ)")
    half_life: float = Field(description="Vida media = ln 2/λ")
    mu_se: float | None = Field(None, description="Error estándar asintótico de μ")
    units: OUUnitsOut = Field(description="Unidades de cada parámetro")


class OUInvalidOut(_OUCommon):
    """Ajuste OU NO válido: sin λ, μ, σ, σ_eq, vida media ni bandas (sección 17)."""

    status: Literal["no_estacionario", "b_no_positivo", "datos_insuficientes"] = Field(
        description="Motivo por el que no es un OU válido"
    )
    valid: Literal[False] = Field(
        False, description="Siempre false: sin λ, μ, σ, σ_eq, vida media ni bandas."
    )


OUOut = Annotated[OUValidOut | OUInvalidOut, Field(discriminator="status")]


class PairAnalysisOut(BaseModel):
    """Análisis completo de un par: estado, causas, pruebas, spread y OU."""

    symbol_a: str = Field(description="Símbolo de la serie A analizada")
    symbol_b: str = Field(description="Símbolo de la serie B analizada")
    exec_symbol_a: str | None = Field(
        None, description="Instrumento ejecutable de A (proxy); null = se opera la propia serie"
    )
    exec_symbol_b: str | None = Field(
        None, description="Instrumento ejecutable de B (proxy); null = se opera la propia serie"
    )
    status: PairStatus = Field(description="Estado del par (uno de exactamente cinco)")
    status_label: str = Field(description="Etiqueta del estado en español, con su símbolo")
    causes: list[Cause] = Field(description="Todas las causas del estado, por precedencia")
    discard_reasons: list[Cause] = Field(description="Panel «¿Por qué se descartó este par?»")
    strategy_allowed: bool = Field(description="True si se puede simular la estrategia")
    illustrative_only: bool = Field(description="True si el resultado es solo ilustrativo")
    illustrative_banner: str | None = Field(None, description="Banner «solo ilustrativo»")
    illustrative_reasons: list[str] = Field(description="Motivos del banner")
    validation: ValidationReportOut = Field(description="Informe de validación de datos")
    calendar: CalendarType | None = Field(None, description="Calendario efectivo")
    time_unit: str | None = Field(None, description="Unidad de tiempo del OU")
    periods_per_year: int | None = Field(None, description="Periodos por año para anualizar")
    split: SampleSplit | None = Field(None, description="Fechas de corte congeladas 60/20/20")
    integration: dict[str, IntegrationResult] = Field(
        default_factory=dict, description="ADF/KPSS por símbolo (niveles y diferencias)"
    )
    eg: list[EGResult] = Field(default_factory=list, description="Engle–Granger por dirección")
    eg_p_adjusted: dict[str, float | None] = Field(
        default_factory=dict, description="p-values ajustados (FDR) por dirección"
    )
    eg_decision: EGDecision | None = Field(None, description="Decisión de Engle–Granger")
    chosen_direction: Direction | None = Field(None, description="Dirección elegida")
    direction_was_auto: bool = Field(description="True si la dirección fue la de menor p-value")
    dependent_symbol: str | None = Field(None, description="Variable dependiente del spread")
    stability: EGStability | None = Field(None, description="Estabilidad por ventanas")
    hedge: HedgeFit | None = Field(None, description="α, β por MCO (solo formación)")
    ou: OUOut | None = Field(None, description="Ajuste OU (formación)")
    forecasts: list[OUForecast] = Field(
        default_factory=list, description="Pronósticos a 1, 5 y 20 desde el fin de formación"
    )
    residuals: ResidualDiagnostics | None = Field(None, description="Diagnóstico de residuos")
    ou_stability: OUStability | None = Field(None, description="Estabilidad de λ, μ, σ")
    correlation_train: float | None = Field(
        None, description="Pearson de log-rendimientos en formación (solo exploratorio)"
    )
    warnings: list[str] = Field(default_factory=list, description="Avisos del análisis")
    prices: PricesOut | None = Field(None, description="Precios analizados, alineados")
    exec_prices: PricesOut | None = Field(
        None, description="Precios de los instrumentos ejecutables (si hay proxy)"
    )
    spread: SeriesOut | None = Field(None, description="Spread con α, β fijos de formación")
    spread_units: str | None = Field(None, description="Unidades del spread")
    zscore: SeriesOut | None = Field(
        None, description="z con μ y σ_eq fijos de formación; null si el OU no es válido"
    )
    bands: BandsOut | None = Field(None, description="Bandas del OU; null si no es válido")
    chart_end: str | None = Field(None, description="Última fecha de las series para gráficos")
    chart_note: str | None = Field(None, description="Por qué las series terminan en chart_end")


class AnalysisOut(EducationalOut):
    """Respuesta de /pairs/analyze."""

    data_origin: DataOrigin = Field(description="HISTORICO o SINTETICO")
    config: RunConfig = Field(
        description=(
            "Configuración fijada (instantáneas, fechas de corte, semillas y hash): reenviarla "
            "reproduce exactamente el análisis"
        )
    )
    analysis: PairAnalysisOut = Field(description="Análisis completo del par")
    notes: list[str] = Field(default_factory=list, description=NOTES_DESCRIPTION)


class LegOut(BaseModel):
    """Pierna del backtest."""

    symbol: str = Field(description="Instrumento operado")
    asset_class: AssetClass = Field(description="Clase de activo (decide el slippage)")


class BacktestSegmentOut(BaseModel):
    """Backtest de un segmento (formación, validación o prueba)."""

    segment: Segment = Field(description="formacion, validacion o prueba")
    label: str = Field(description="Nombre del segmento en español")
    in_sample: bool = Field(description="True para formación (dentro de muestra, ilustrativo)")
    start: str | None = Field(None, description="Primera fecha simulada")
    end: str | None = Field(None, description="Última fecha simulada")
    daily: ColumnsOut | None = Field(
        None,
        description=(
            f"Serie diaria en columnas: {', '.join(DAILY_COLUMNS)}; con β recalibrado, además "
            f"{', '.join(RECALIBRATION_DAILY_COLUMNS)} (β vigente, tramo y z al empezar cada "
            "tramo)"
        ),
    )
    trades: list[Trade] = Field(default_factory=list, description="Operaciones")
    events: list[Event] = Field(default_factory=list, description="Eventos del motor")
    metrics: Metrics | None = Field(None, description="Métricas del segmento")
    metric_help: dict[str, str] = Field(
        default_factory=lambda: dict(METRIC_HELP), description="Ayuda de una línea por métrica"
    )
    warnings: list[str] = Field(default_factory=list, description="Avisos del backtest")
    max_holding_bars: int | None = Field(None, description="Tiempo máximo, en observaciones")
    legs: dict[str, LegOut] | None = Field(None, description="Piernas y (dependiente) y x")
    beta: float | None = Field(
        None,
        description=(
            "β del spread estimado en formación; con β recalibrado, el β vigente cada día está "
            "en la columna beta de daily y los tramos en rebalancing"
        ),
    )
    spread_type: SpreadType | None = Field(None, description="log o precio")
    calendar: CalendarType | None = Field(None, description="Calendario efectivo")
    periods_per_year: int | None = Field(None, description="Periodos por año (252 o 365)")
    rebalancing: RebalanceSummary | None = Field(None, description=REBALANCING_DESCRIPTION)
    error: str | None = Field(None, description="Por qué no se pudo simular el segmento")


class BacktestOut(EducationalOut):
    """Respuesta de /backtest (y del segmento de prueba de un estudio)."""

    data_origin: DataOrigin = Field(description="HISTORICO o SINTETICO")
    config: RunConfig = Field(description="Configuración fijada (instantáneas y división)")
    symbol_a: str = Field(description="Símbolo de la serie A analizada")
    symbol_b: str = Field(description="Símbolo de la serie B analizada")
    exec_symbol_a: str | None = Field(
        None, description="Instrumento ejecutable de A (proxy); null = se opera la propia serie"
    )
    exec_symbol_b: str | None = Field(
        None, description="Instrumento ejecutable de B (proxy); null = se opera la propia serie"
    )
    status: PairStatus = Field(description="Estado del par")
    status_label: str = Field(description="Etiqueta del estado en español")
    strategy_allowed: bool = Field(description="True si se puede simular la estrategia")
    illustrative_only: bool = Field(description="True si el resultado es solo ilustrativo")
    illustrative_banner: str | None = Field(None, description="Banner «solo ilustrativo»")
    illustrative_reasons: list[str] = Field(
        default_factory=list, description="Motivos del banner «solo ilustrativo»"
    )
    discard_reasons: list[Cause] = Field(
        default_factory=list, description="Panel «¿Por qué se descartó este par?»"
    )
    segments: dict[str, BacktestSegmentOut] = Field(
        default_factory=dict, description="Backtest por segmento (formacion, validacion, prueba)"
    )
    blocked_reason: str | None = Field(
        None, description="Por qué no se simuló (si la estrategia está bloqueada)"
    )
    execution_convention: str = Field(EXECUTION_CONVENTION, description="Convención t → t+1")
    in_sample_note: str = Field(IN_SAMPLE_NOTE, description="Nota sobre la formación")
    test_included: bool = Field(description="True si se simuló el segmento de prueba")
    test_contaminated: bool | None = Field(
        None, description="Prueba contaminada (null si la prueba no se simuló)"
    )
    analysis_warnings: list[str] = Field(
        default_factory=list,
        description=(
            "Avisos del análisis del par que afectan a la lectura del backtest (p. ej. riesgo de "
            "base al operar un proxy, fechas excluidas al alinear, datos SINTÉTICOS)"
        ),
    )
    notes: list[str] = Field(default_factory=list, description=NOTES_DESCRIPTION)


# --------------------------------------------------------------------------- constructores


def blocked_reason(analysis: PairAnalysis) -> str | None:
    """Texto en español de por qué no se simula la estrategia (None si se permite)."""
    if analysis.strategy_allowed:
        return None
    if analysis.status == PairStatus.INSUFFICIENT_DATA:
        reasons = [c.message for c in analysis.causes]
    else:
        reasons = [d.message for d in analysis.discard_reasons if d.code in STRATEGY_BLOCKING_CODES]
    return " ".join([BLOCKED_PREFIX, *reasons])


def _prices_out(frame: pd.DataFrame | None, sym_a: str, sym_b: str) -> PricesOut | None:
    if frame is None or frame.empty:
        return None
    return PricesOut(
        symbol_a=sym_a,
        symbol_b=sym_b,
        dates=[pd.Timestamp(t).date().isoformat() for t in frame.index],
        a=[clean_float(v) for v in frame["a"].to_numpy()],
        b=[clean_float(v) for v in frame["b"].to_numpy()],
    )


def _ou_out(ou: OUFit, spread_units: str | None) -> OUValidOut | OUInvalidOut:
    common = {
        "nobs": ou.nobs,
        "dt": ou.dt,
        "time_unit": ou.time_unit,
        "a": clean_float(ou.a),
        "b": clean_float(ou.b),
        "a_se": clean_float(ou.a_se),
        "b_se": clean_float(ou.b_se),
        "s2": clean_float(ou.s2),
        "message": ou.message,
        "warnings": list(ou.warnings),
        "df_stat": clean_float(ou.df_stat),
        "df_crit": clean_float(ou.df_crit),
        "df_pvalue": clean_float(ou.df_pvalue),
        "df_lags": ou.df_lags,
        "df_alpha": ou.df_alpha,
        "df_estimated_residual": ou.df_estimated_residual,
        "near_unit_root": ou.near_unit_root,
    }
    params = (ou.lam, ou.mu, ou.sigma, ou.sigma_eq, ou.half_life)
    if not (ou.valid and all(p is not None and math.isfinite(p) for p in params)):
        status = ou.status.value if ou.status != OUStatus.VALID else "datos_insuficientes"
        return OUInvalidOut(status=status, **common)
    units = spread_units or "unidades del spread"
    tu = ou.time_unit
    return OUValidOut(
        status="valido",
        lam=ou.lam,
        mu=ou.mu,
        sigma=ou.sigma,
        sigma_eq=ou.sigma_eq,
        half_life=ou.half_life,
        mu_se=clean_float(ou.mu_se),
        units=OUUnitsOut(
            time_unit=tu,
            lam=f"1/{tu}",
            half_life=_plural(tu),
            sigma=f"{units} por raíz de {tu}",
            sigma_eq=units,
            mu=units,
        ),
        **common,
    )


def _chart_end(analysis: PairAnalysis, show_test_period: bool) -> date | None:
    split = analysis.split
    if show_test_period or split is None or split.n_test == 0 or split.test_start is None:
        return None
    return split.validation_end or split.train_end


def pair_analysis_out(analysis: PairAnalysis, show_test_period: bool = False) -> PairAnalysisOut:
    """PairAnalysis → PairAnalysisOut. Sin el periodo de prueba en los gráficos salvo que la
    ejecución lo incluya (``show_test_period``)."""
    an = analysis
    ou_valid = an.ou is not None and an.ou.valid
    spread_units = an.hedge.units if an.hedge else None
    end = _chart_end(an, show_test_period)
    chart_note = None
    if end is not None and an.split is not None:
        chart_note = (
            f"Las series de los gráficos terminan el {end.isoformat()}, al final de la validación: "
            f"el periodo de prueba ({an.split.test_start} a {an.split.test_end}) solo se muestra "
            "al ejecutar la prueba dentro de un estudio. Las estimaciones usan solo la formación."
        )
    aligned = an.aligned.prices if an.aligned is not None else None
    exec_frame = an.exec_prices if (an.exec_symbol_a or an.exec_symbol_b) else None
    bands = None
    zscore = None
    ou_out = _ou_out(an.ou, spread_units) if an.ou is not None else None
    if ou_valid and isinstance(ou_out, OUValidOut):
        mu, sd = ou_out.mu, ou_out.sigma_eq
        bands = BandsOut(
            mu=mu,
            sigma_eq=sd,
            upper1=mu + sd,
            lower1=mu - sd,
            upper2=mu + 2 * sd,
            lower2=mu - 2 * sd,
        )
        zscore = series_out(_trim(an.zscore, end))
    calendar = an.calendar
    return PairAnalysisOut(
        symbol_a=an.symbol_a,
        symbol_b=an.symbol_b,
        exec_symbol_a=an.exec_symbol_a,
        exec_symbol_b=an.exec_symbol_b,
        status=an.status,
        status_label=an.status_label,
        causes=list(an.causes),
        discard_reasons=list(an.discard_reasons),
        strategy_allowed=an.strategy_allowed,
        illustrative_only=an.illustrative_only,
        illustrative_banner=an.illustrative_banner,
        illustrative_reasons=list(an.illustrative_reasons),
        validation=_safe_report(an.validation),
        calendar=calendar,
        time_unit=time_unit_label(calendar) if calendar else None,
        periods_per_year=periods_per_year(calendar) if calendar else None,
        split=an.split,
        integration=dict(an.integration),
        eg=[an.eg[d] for d in DIRECTION_ORDER if d in an.eg],
        eg_p_adjusted={d.value: clean_float(p) for d, p in an.eg_p_adjusted.items()},
        eg_decision=an.eg_decision,
        chosen_direction=an.chosen_direction,
        direction_was_auto=an.direction_was_auto,
        dependent_symbol=an.dependent_symbol,
        stability=an.stability,
        hedge=an.hedge,
        ou=ou_out,
        forecasts=list(an.forecasts) if ou_valid else [],
        residuals=an.residuals if ou_valid else None,
        ou_stability=an.ou_stability if ou_valid else None,
        correlation_train=clean_float(an.correlation_train),
        warnings=list(an.warnings),
        prices=_prices_out(_trim(aligned, end), an.symbol_a, an.symbol_b),
        exec_prices=_prices_out(
            _trim(exec_frame, end),
            an.exec_symbol_a or an.symbol_a,
            an.exec_symbol_b or an.symbol_b,
        ),
        spread=series_out(_trim(an.spread, end)),
        spread_units=spread_units,
        zscore=zscore,
        bands=bands,
        chart_end=end.isoformat() if end else None,
        chart_note=chart_note,
    )


def rebalancing_out(summary: RebalanceSummary | None) -> RebalanceSummary | None:
    """Resumen de los rebalanceos JSON-seguro (NaN → null); None con β fijo."""
    if summary is None:
        return None
    return RebalanceSummary.model_validate(json_safe(summary))


def backtest_segment_out(bt: BacktestResult) -> BacktestSegmentOut:
    daily = bt.daily
    dates = daily["date"] if "date" in daily.columns else pd.Series(daily.index)
    start = pd.Timestamp(dates.iloc[0]).date().isoformat() if len(dates) else None
    end = pd.Timestamp(dates.iloc[-1]).date().isoformat() if len(dates) else None
    columns = [c for c in DAILY_COLUMNS if c in daily.columns]
    columns += [c for c in daily.columns if c not in columns]
    return BacktestSegmentOut(
        segment=bt.segment,
        label=SEGMENT_LABELS[bt.segment],
        in_sample=bt.segment == Segment.TRAIN,
        start=start,
        end=end,
        daily=frame_columns(daily[columns]),
        trades=list(bt.trades),
        events=[e.model_copy(update={"details": json_safe(e.details)}) for e in bt.events],
        metrics=bt.metrics,
        warnings=list(bt.warnings),
        max_holding_bars=bt.max_holding_bars,
        legs={
            "y": LegOut(symbol=bt.leg_y.symbol, asset_class=bt.leg_y.asset_class),
            "x": LegOut(symbol=bt.leg_x.symbol, asset_class=bt.leg_x.asset_class),
        },
        beta=clean_float(bt.beta),
        spread_type=bt.spread_type,
        calendar=bt.calendar,
        periods_per_year=bt.metrics.periods_per_year,
        rebalancing=rebalancing_out(bt.rebalancing),
    )


def _failed_segment(segment: Segment, message: str) -> BacktestSegmentOut:
    return BacktestSegmentOut(
        segment=segment,
        label=SEGMENT_LABELS[segment],
        in_sample=segment == Segment.TRAIN,
        error=message,
    )


def analysis_out(result: RunResult) -> AnalysisOut:
    return AnalysisOut(
        synthetic=result.is_synthetic,
        data_origin=result.data_origin,
        config=result.config,
        analysis=pair_analysis_out(result.analysis, show_test_period=result.test_included),
        notes=list(result.notes),
    )


def backtest_out(result: RunResult) -> BacktestOut:
    an = result.analysis
    segments: dict[str, BacktestSegmentOut] = {}
    for segment in SEGMENT_ORDER:
        if segment in result.backtests:
            segments[segment.value] = backtest_segment_out(result.backtests[segment])
        elif segment in result.segment_errors:
            segments[segment.value] = _failed_segment(segment, result.segment_errors[segment])
    return BacktestOut(
        synthetic=result.is_synthetic,
        data_origin=result.data_origin,
        config=result.config,
        symbol_a=an.symbol_a,
        symbol_b=an.symbol_b,
        exec_symbol_a=an.exec_symbol_a,
        exec_symbol_b=an.exec_symbol_b,
        status=an.status,
        status_label=STATUS_LABELS[an.status],
        strategy_allowed=an.strategy_allowed,
        illustrative_only=an.illustrative_only,
        illustrative_banner=an.illustrative_banner,
        illustrative_reasons=list(an.illustrative_reasons),
        discard_reasons=list(an.discard_reasons),
        segments=segments,
        blocked_reason=blocked_reason(an),
        test_included=Segment.TEST in result.backtests,
        test_contaminated=result.test_contaminated,
        analysis_warnings=list(an.warnings),
        notes=list(result.notes),
    )


# --------------------------------------------------------------------------- universo (fase 4)
#
# Ranking de un universo (A.1, A.5, A.7; decisiones H3–H11, H21, H29 y H36). Las entradas son
# subclases del núcleo con descripciones en español y límites de la API (F30); ``to_core()`` las
# convierte en el modelo EXACTO del núcleo antes de calcular (misma identidad y mismo hash).

#: Series de un universo (= ``ranking.MAX_UNIVERSE_SERIES`` = ``MAX_CORRELATION_SERIES``). Con
#: más, la lista no valida (422); con menos de 2, el núcleo responde 400 UNIVERSO_INSUFICIENTE.
MAX_UNIVERSE_SERIES = 30
#: Metadatos de un ranking_config.json: una serie de análisis y su ejecutable por cada serie.
MAX_UNIVERSE_SERIES_META = 2 * MAX_UNIVERSE_SERIES
MAX_CODE_VERSION_CHARS = 200

UNIVERSE_SERIES_FIELDS = {
    "ref": (
        "Serie de análisis: proveedor, símbolo y rango (o instantánea de la caché). Cada serie "
        "aparece una sola vez en el universo (si no, UNIVERSO_DUPLICADO)."
    ),
    "exec": (
        "Instrumento ejecutable (proxy) de ESA serie, para índices y futuros (p. ej. SPY para "
        "^GSPC). Debe elegirse explícitamente: el laboratorio nunca sustituye un índice por su "
        "proxy en silencio. Null = la propia serie; si no es ejecutable, sus pares se analizan "
        "pero no se simulan (PROXY_REQUERIDO)."
    ),
}
UNIVERSE_RANK_FIELDS = {
    "series": (
        f"Series del universo (de 2 a {MAX_UNIVERSE_SERIES}; con n series hay n·(n−1)/2 pares y "
        "como mucho m = n·(n−1) pruebas en la familia). El orden no importa: los pares se "
        "forman en orden (proveedor, símbolo)."
    ),
    "analysis": (
        "Análisis de cada par, igual para todos. La dirección debe ser automática (null: en "
        "cada par se elige la de menor p sin ajustar), «fdr_family» debe ser null (la familia la "
        "crea el ranking con todos sus pares) y la división necesita validación mayor que 0 (el "
        "puntaje usa la validación). «fdr_q» sale en la cabecera, pero no decide."
    ),
    "strategy": (
        "Umbrales y parámetros IGUALES para todos los pares (los de la validación de cada par). "
        "Se acepta la recalibración de β, con la misma regla para todos."
    ),
    "costs": "Costes de la validación de cada par (iguales para todos).",
    "weights": (
        "Pesos del puntaje compuesto (seis pesos ≥ 0 que suman 1; no se normalizan). El puntaje "
        "ordena por evidencia estadística y calidad del modelo, nunca por PnL retrospectivo."
    ),
    "threshold_tuning": (
        "Procedencia de los umbrales de «strategy» si salen de la rejilla de validación de un "
        "par: el resultado lo avisa (la validación de ese par es optimista). No forma parte del "
        "hash del ranking. Null si los umbrales no salen de una rejilla."
    ),
}
UNIVERSE_RANK_CONFIG_FIELDS = {
    "schema_version": (
        f"Versión del esquema de ranking_config.json ({CORE_RANKING_SCHEMA_VERSION}). Otra → 400 "
        "RANKING_CONFIG_VERSION_DESCONOCIDA."
    ),
    "series": (
        "Series del universo fijadas a su instantánea (snapshot_id), en orden (proveedor, "
        "símbolo). Sin instantánea → 400 RANKING_CONFIG_INVALIDO: la reproducción tiene que usar "
        "exactamente los mismos datos."
    ),
    "analysis": "Análisis de cada par (el del ranking original).",
    "strategy": "Umbrales y parámetros iguales para todos los pares.",
    "costs": "Costes de la validación de cada par.",
    "weights": "Pesos del puntaje con los que se exportó el ranking.",
    "cut_dates": (
        "División común CONGELADA: se usa tal cual, sin recalcularla, tras comprobar que coincide "
        "con las series fijadas (si no, error del trabajo DIVISION_INCOHERENTE)."
    ),
    "data_origin": "HISTORICO o SINTETICO (si alguna serie es sintética).",
    "code_version": (
        "Versión del código con la que se calculó (informativa: no interviene). Si es otra, el "
        "resultado lo avisa en sus notas."
    ),
    "series_meta": "Metadatos de las series usadas (informativos: no intervienen en el cálculo).",
    "threshold_tuning": "Procedencia de los umbrales (fuera del hash).",
    "ranking_hash": (
        "SHA-256 de la identidad del ranking. Se recalcula: si no coincide, 400 "
        "RANKING_CONFIG_HASH_DISTINTO (el archivo se modificó después de exportarlo)."
    ),
}
UNIVERSE_EXPORT_FIELDS = {
    "weights": (
        "Pesos con los que ordenar el ZIP (null = los del cálculo). Con otros pesos el ZIP "
        "reordena las filas sin recalcular nada y lo dice en LEEME.txt; ranking_config.json "
        "guarda los pesos aplicados (y su hash cambia). Pesos no válidos → 400 PESOS_INVALIDOS."
    ),
    "excel_es": (
        "CSV para Excel en español: separador «;», coma decimal y UTF-8 con BOM. Por defecto, "
        "separador «,» y punto decimal."
    ),
}

#: Ejemplo para /docs: cuatro series del proveedor «yahoo» (6 pares; ninguno se asume
#: cointegrado).
UNIVERSE_RANK_EXAMPLE: dict[str, Any] = {
    "series": [
        {"ref": {"provider": "yahoo", "symbol": s, "start": "2016-01-04", "end": "2021-12-31"}}
        for s in ("KO", "PEP", "XOM", "CVX")
    ],
    "weights": {
        "cointegracion": 0.25,
        "estabilidad": 0.20,
        "vida_media": 0.15,
        "calidad_ou": 0.15,
        "costes": 0.10,
        "validacion": 0.15,
    },
}


class UniverseSeriesIn(UniverseSeries):
    """Serie del universo y, si no es ejecutable (índice o futuro), su proxy ejecutable."""

    model_config = ConfigDict(extra="forbid", json_schema_extra=describe(UNIVERSE_SERIES_FIELDS))

    ref: SeriesRefIn
    exec: SeriesRefIn | None = None


def _reject_test_period(data: Any, where: str) -> Any:
    """``include_test`` no es un campo del ranking: ``true`` → 400 PRUEBA_SOLO_EN_ESTUDIO (la
    prueba solo se ejecuta en un estudio, §8.1) y ``false`` no cambia nada."""
    if not isinstance(data, dict) or "include_test" not in data:
        return data
    if data["include_test"] is True:
        # Importación diferida: el router de análisis importa este módulo.
        from mrlab.api.routers.analysis import study_only_error

        raise study_only_error(where)
    return {k: v for k, v in data.items() if k != "include_test"}


class UniverseRankRequest(BaseModel):
    """Universo a clasificar (A.1): series, análisis, umbrales y costes iguales para todos los
    pares, y pesos del puntaje. Crea un trabajo en segundo plano de tipo «ranking»."""

    model_config = ConfigDict(
        extra="forbid",
        allow_inf_nan=False,
        json_schema_extra=_with_example(UNIVERSE_RANK_FIELDS, UNIVERSE_RANK_EXAMPLE),
    )

    series: list[UniverseSeriesIn] = Field(max_length=MAX_UNIVERSE_SERIES)
    analysis: AnalysisConfigIn = Field(default_factory=AnalysisConfigIn)
    strategy: StrategyParamsIn = Field(default_factory=StrategyParamsIn)
    costs: CostParamsIn = Field(default_factory=CostParamsIn)
    weights: ScoreWeights = Field(default_factory=ScoreWeights)
    threshold_tuning: ThresholdTuningRecord | None = None

    @model_validator(mode="before")
    @classmethod
    def _no_test_period(cls, data: Any) -> Any:
        return _reject_test_period(data, "El ranking del universo")

    def to_core(self) -> RankingRequest:
        """``RankingRequest`` del núcleo. Sus comprobaciones previas lanzan ConfigError en
        español (400): UNIVERSO_INSUFICIENTE, UNIVERSO_DUPLICADO,
        CONFIGURACION_ANALISIS_INVALIDA y CONFIGURACION_ESTRATEGIA_INVALIDA."""
        return RankingRequest.model_validate(self.model_dump())


class UniverseRankConfigIn(UniverseRankConfig):
    """Contenido de ranking_config.json (la forma EXACTA que exporta el laboratorio), para
    reproducir un ranking con POST /universe/rank/replay (decisión H29)."""

    model_config = ConfigDict(
        extra="forbid",
        allow_inf_nan=False,
        json_schema_extra=describe(UNIVERSE_RANK_CONFIG_FIELDS),
    )

    series: list[UniverseSeriesIn] = Field(max_length=MAX_UNIVERSE_SERIES)
    analysis: AnalysisConfigIn
    strategy: StrategyParamsIn
    costs: CostParamsIn
    weights: ScoreWeights
    cut_dates: UniverseCutDates
    code_version: str | None = Field(None, max_length=MAX_CODE_VERSION_CHARS)
    series_meta: list[SeriesMeta] = Field(default_factory=list, max_length=MAX_UNIVERSE_SERIES_META)
    threshold_tuning: ThresholdTuningRecord | None = None
    ranking_hash: HashText | None = None

    @model_validator(mode="before")
    @classmethod
    def _known_schema_version(cls, data: Any) -> Any:
        """La versión del esquema se comprueba ANTES que el resto (un esquema futuro puede tener
        otra forma): 400 RANKING_CONFIG_VERSION_DESCONOCIDA."""
        if isinstance(data, dict):
            _check_schema_version(data.get("schema_version", CORE_RANKING_SCHEMA_VERSION))
        return data

    def to_core(self) -> UniverseRankConfig:
        """``UniverseRankConfig`` del núcleo (mismo contenido; el hash se verifica después)."""
        return UniverseRankConfig.model_validate(self.model_dump())


class UniverseRankExportRequest(BaseModel):
    """Opciones de la exportación del ranking: pesos con los que ordenar y formato de los CSV."""

    model_config = ConfigDict(
        extra="forbid", allow_inf_nan=False, json_schema_extra=describe(UNIVERSE_EXPORT_FIELDS)
    )

    weights: ScoreWeights | None = None
    excel_es: bool = False


class RankingResult(EducationalOut, CoreRankingResult):
    """Resultado del ranking de un universo (A.5): pares clasificados por puntaje (nunca por
    PnL), descartados con sus causas y no evaluados, con la familia de la corrección por
    pruebas múltiples de TODO el universo (m = 2 × pares en la familia) y la configuración
    reproducible con su hash. Las filas no llevan series diarias ni metadatos de las series: su
    configuración se reconstruye con «config_parts» y «config»."""


# ----- verdad del universo SINTÉTICO (H21)

SYNTHETIC_UNIVERSE_NOTICE = (
    "Datos SINTÉTICOS generados por el laboratorio (semilla fija): no son precios históricos "
    "de ningún activo. La verdad del generador sirve para comparar DESPUÉS del ranking qué "
    "descubrimientos son verdaderos y cuáles falsos; mirarla antes de elegir pares anula el "
    "ejercicio."
)

GroupKindText = Literal["cointegrado", "correlado", "independiente"]


class UniverseSeriesTruthOut(BaseModel):
    """Verdad del generador sobre una serie del universo SINTÉTICO."""

    symbol: str = Field(description="Símbolo de la serie (p. ej. «SINT-UNI-07»).")
    number: int = Field(description="Número de la serie (de 1 a 14).")
    name: str = Field(description="Nombre de la serie («SINTÉTICO — …»).")
    group: str = Field(description="Grupo del generador (G1, G2, G3, LENTO, CNC o IND).")
    kind: GroupKindText = Field(
        description=(
            "Tipo del grupo: «cointegrado» (comparte una tendencia: cointegrada por "
            "construcción), «correlado» (rendimientos correlacionados sin cointegración) o "
            "«independiente» (paseo aleatorio propio)."
        )
    )
    loading: float | None = Field(
        description="Carga sobre la tendencia del grupo (null fuera de un grupo cointegrado)."
    )


class UniverseGroupTruthOut(BaseModel):
    """Verdad del generador sobre un grupo del universo SINTÉTICO."""

    key: str = Field(description="Grupo (G1, G2, G3, LENTO, CNC o IND).")
    kind: GroupKindText = Field(description="Tipo del grupo (ver UniverseSeriesTruthOut.kind).")
    symbols: list[str] = Field(description="Series del grupo.")
    loadings: list[float] | None = Field(
        description="Cargas de las series, alineadas con «symbols» (null si no es cointegrado)."
    )
    ou_lambda: float | None = Field(
        description="λ real del OU idiosincrático (1/sesión; null si no es cointegrado)."
    )
    half_life: float | None = Field(description="Vida media real ln 2/λ, en sesiones.")
    ou_sigma: float | None = Field(description="σ real del OU idiosincrático.")
    lesson: str = Field(description="Qué enseña el grupo, en español.")


class UniverseTruePairOut(BaseModel):
    """Par cointegrado por construcción (dos series del mismo grupo cointegrado). A es la serie
    de número menor: log A = α + β·log B + S, con S un OU exacto."""

    symbol_a: str = Field(description="Serie A (la de número menor).")
    symbol_b: str = Field(description="Serie B.")
    group: str = Field(description="Grupo cointegrado de las dos series.")
    ou_lambda: float = Field(description="λ real del spread (1/sesión).")
    half_life: float = Field(description="Vida media real del spread (ln 2/λ, en sesiones).")
    beta_a_on_b: float = Field(description="β real de A sobre B (cociente de cargas).")
    alpha_a_on_b: float = Field(description="α real de A sobre B.")
    sigma_eq_a_on_b: float = Field(description="σ de equilibrio real del spread de A sobre B.")
    beta_b_on_a: float = Field(description="β real de B sobre A.")
    alpha_b_on_a: float = Field(description="α real de B sobre A.")
    sigma_eq_b_on_a: float = Field(description="σ de equilibrio real del spread de B sobre A.")


class SyntheticUniverseOut(EducationalOut):
    """Universo SINTÉTICO de demostración (H21): sus series, listas para el ranking, y la verdad
    del generador (qué pares están cointegrados por construcción, con λ y β reales). La
    interfaz muestra la verdad solo DESPUÉS del ranking."""

    synthetic: bool = Field(True, description="Siempre true: todos los datos son SINTÉTICOS.")
    data_origin: DataOrigin = Field(
        DataOrigin.SYNTHETIC, description="Siempre SINTETICO: no son precios históricos."
    )
    key: str = Field(description="Clave del universo de ejemplo («sint_uni»).")
    title: str = Field(description="Título en español (empieza por «SINTÉTICO —»).")
    description: str = Field(description="Qué contiene y para qué sirve, en español.")
    seed: int = Field(description="Semilla del generador.")
    start: date = Field(description="Primera sesión de las series.")
    end: date = Field(description="Última sesión de las series.")
    n_obs: int = Field(description="Sesiones de cada serie.")
    n_series: int = Field(description="Series del universo.")
    n_pairs: int = Field(description="Pares del universo (n·(n−1)/2).")
    n_true_pairs: int = Field(description="Pares cointegrados por construcción.")
    series: list[SeriesRef] = Field(
        description=(
            "Referencias de las series (proveedor «synthetic», símbolo y rango completo), listas "
            "para usarlas como «ref» en POST /api/universe/rank."
        )
    )
    series_truth: list[UniverseSeriesTruthOut] = Field(
        description="Verdad de cada serie (grupo y carga), por número."
    )
    groups: list[UniverseGroupTruthOut] = Field(description="Grupos del generador.")
    true_pairs: list[UniverseTruePairOut] = Field(
        description="Pares cointegrados por construcción, en orden (A, B). Los demás no lo están."
    )
    note: str = Field(description="Cómo leer la verdad del generador, en español.")
    notice: str = Field(description="Aviso: datos SINTÉTICOS, no históricos.")


def synthetic_universe_out() -> SyntheticUniverseOut:
    """Universo SINT-UNI (semilla fija) y la verdad de su generador (función pura)."""
    truth = synthetic_universe_truth(SYNTHETIC_UNIVERSE_SEED)
    preset = SYNTHETIC_UNIVERSE
    start, end = truth.start.isoformat(), truth.end.isoformat()
    return SyntheticUniverseOut(
        key=preset.key,
        title=preset.title,
        description=preset.description,
        seed=truth.seed,
        start=truth.start,
        end=truth.end,
        n_obs=truth.n_obs,
        n_series=truth.n_series,
        n_pairs=truth.n_pairs,
        n_true_pairs=len(truth.true_pairs),
        series=[
            SeriesRef(provider=preset.provider, symbol=s.symbol, start=start, end=end)
            for s in truth.series
        ],
        series_truth=[UniverseSeriesTruthOut(**s.model_dump()) for s in truth.series],
        groups=[UniverseGroupTruthOut(**g.model_dump()) for g in truth.groups],
        true_pairs=[UniverseTruePairOut(**p.model_dump()) for p in truth.true_pairs],
        note=truth.note,
        notice=SYNTHETIC_UNIVERSE_NOTICE,
    )
