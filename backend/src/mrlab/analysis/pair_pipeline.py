"""Orquestación del análisis de un par: validar → pruebas → spread → OU → estado y causas.

Estados posibles (4.5), EXACTAMENTE estos, con la causa explicada:
  ✅ Evidencia de cointegración en la ventana evaluada
  ⚠️ Evidencia insuficiente
  ⚠️ Supuestos dudosos
  ⚠️ Resultado inestable entre ventanas
  ⛔ Datos insuficientes   (también cubre bloqueos por datos no aptos: monedas
                            distintas o desconocidas, precios ≤ 0 con spread
                            logarítmico, el mismo activo dos veces)
Precedencia del estado principal: ⛔ > supuestos dudosos > evidencia
insuficiente > inestable > ✅. Se listan TODAS las causas activas.
Nunca usar "cointegración garantizada" ni "par rentable".

CONTRATO ``analyze_pair(a, b, config, exec_a=None, exec_b=None)``:
 1. ``validate_pair`` (tipo de spread, mínimo 500 en formación). Bloqueado (o el
    mismo activo dos veces) → PairAnalysis con status INSUFFICIENT_DATA,
    causas, y el resto en None.
 2. ``compute_split`` sobre las fechas alineadas (o ``config.frozen_split`` si se
    pasa: entonces se respetan esas fechas).
 3. Transformar (log/precio). Con SOLO formación: ADF/KPSS de cada serie,
    Engle–Granger en ambas direcciones, BH sobre las 2 direcciones (o sobre la
    familia que pase el llamador en ``family_pvalues`` para universos), elección
    de dirección (o la fijada), estabilidad por ventanas (dirección elegida).
 4. Spread: ``fit_hedge_ratio`` con formación (dependiente = A de la dirección
    elegida), ``compute_spread`` sobre TODA la muestra con α, β fijos.
 5. OU con formación: ``fit_ou``; si válido → z con μ, σ_eq fijos sobre toda la
    muestra (o z móvil si zscore_mode="movil", solo pedagógico), pronósticos a
    1, 5, 20 desde el último dato de formación, diagnóstico de residuos,
    estabilidad del OU por ventanas.
 6. Estado + causas + ``discard_reasons`` (para el panel "¿Por qué se descartó
    este par?"): p ajustado > α, inestabilidad, OU no válido, vida media
    fuera de rango (>126 o <1), datos insuficientes, supuestos dudosos,
    filtro de correlación (si se activó y no se cumple), y las razones que
    bloquean la simulación (proxy requerido, precios ejecutables ≤ 0, series
    colineales).
 7. ``strategy_allowed`` = no bloqueado, OU válido y ninguna razón de
    ``STRATEGY_BLOCKING_CODES``. ``illustrative_only`` = estado distinto de ✅
    o alguna razón de descarte (el backtest se permite con el aviso «solo
    ilustrativo», que cita los motivos: ``illustrative_reasons`` e
    ``illustrative_banner``). Las razones que se conocen después del análisis
    (las añade el runner) se registran con ``add_discard_reasons``, que
    mantiene esa regla.
 8. Si se pasan exec_a/exec_b (proxy ejecutable para índices), se alinean con
    las series de análisis; si no, se ejecuta sobre las mismas series.

Precisiones de la implementación:
- ``causes`` son las razones del estado principal, ordenadas por precedencia
  (todas las activas, no solo la que decide). Si no hay ninguna, el estado es ✅
  y ``causes`` contiene una única causa con la decisión de Engle–Granger.
- La validez del OU NO es un estado (la especificación fija cinco): un OU no
  válido bloquea la estrategia y aparece en ``discard_reasons`` con
  ``status=None``, igual que la vida media fuera de rango y el filtro de
  correlación. Decisión O7: el OU solo es válido si 0 < b < 1 y la prueba de
  Dickey–Fuller aumentada (rezagos por AIC hasta ``maxlag``) rechaza la raíz
  unitaria al nivel ``alpha_level``. Como el spread de formación es el residuo
  de la regresión de cointegración, la prueba es EXACTAMENTE el paso interno
  de ``coint`` (ADF sin constante sobre el residuo, p-values de MacKinnon
  N = 2): el OU es válido si y solo si 0 < b < 1 y el p-value de Engle–Granger
  SIN AJUSTAR de la dirección elegida es ≤ α. Si no la rechaza →
  ``OU_NO_ESTACIONARIO``. En la estabilidad del OU por ventanas los parámetros
  se estiman con 0 < b < 1 y la prueba ADF de cada ventana (N = 1: α y β no
  se re-estiman en ella) se informa aparte, sin condicionar λ ni CV(λ).
- Dirección colineal (Engle–Granger con estadístico −∞): no se ajusta el OU
  (``INSUFFICIENT`` con el motivo) y se descarta con ``SERIES_COLINEALES``.
  Además ``fit_ou`` recibe como escala absoluta la desviación de f(y) en
  formación: un spread que es solo ruido de redondeo nunca es un OU válido.
- Índice o futuro sin instrumento ejecutable → ``PROXY_REQUERIDO`` (se sugiere
  el proxy, nunca se sustituye; si el proxy sugerido es la otra pierna del par,
  se dice y se pide otro instrumento); el análisis estadístico se muestra
  igual. Se decide con ``executable`` Y con la clase del activo (un índice o
  futuro nunca es ejecutable, aunque sus metadatos digan lo contrario); un
  índice o futuro elegido como ejecutable → ``PROXY_NO_EJECUTABLE``.
- Si, tras resolver ``exec_a``/``exec_b``, las dos piernas se operarían con el
  mismo instrumento (mismo proveedor y símbolo, sin distinguir mayúsculas ni
  espacios) o con precios proporcionales en las fechas usadas (desviación de
  ln(Pa/Pb) < 1e-10·escala) → ``EJECUTABLES_IDENTICOS``, que bloquea la
  simulación: comprar y vender el mismo activo solo genera costes.
- Precios EJECUTABLES (series o proxy) ≤ 0 en cualquier tramo →
  ``PRECIO_EJECUTABLE_NO_POSITIVO`` (la simulación necesita precios positivos
  para dimensionar y valorar las piernas). Esas fechas no se excluyen.
- Las incidencias de la limpieza de cada instrumento ejecutable se añaden al
  ``ValidationReport`` con el símbolo y la etiqueta «instrumento ejecutable».
  El resumen (``status_message``), ``n_aligned`` y ``n_train_estimate`` se
  recalculan con las fechas realmente usadas (tras la intersección con los
  ejecutables y con la división efectiva) y con TODAS las incidencias: un
  error del ejecutable (p. ej. un precio ≤ 0) nunca se resume como «Datos
  aptos». Si la formación queda por debajo del mínimo, el informe queda
  bloqueado con ``DATOS_INSUFICIENTES``.
- El calendario se determina con las clases de TODOS los instrumentos usados
  (análisis + ejecutables): cripto analizado + ejecutable de bolsa → mixto
  (252 periodos, día de negociación, aviso de desfase de cierre).
- ``zscore`` es siempre el z con μ y σ_eq FIJOS de formación. El z móvil
  (``StrategyParams.zscore_mode="movil"``) lo calcula el runner a partir de
  ``spread``: es solo una comparación pedagógica.
- Si con ``frozen_split`` (o al alinear el proxy ejecutable) la formación queda
  por debajo de ``min_train_obs``, el estado es ⛔ con los números.
- Los errores de datos durante los cálculos (p. ej. una serie constante en
  formación) se convierten en una causa ⛔ ``CALCULO_NO_POSIBLE`` en lugar de
  propagarse. Una ventana de estabilidad no evaluable NO es un error: cuenta
  como ventana fallida.
- ``AnalysisConfig`` valida la coherencia de sus parámetros (ConfigError en
  español), p. ej. ``stability_window ≥ 2·(maxlag + 1) + 30``.
- Familia del ranking (fase 4, decisiones H9, H10 y H25): ``AnalysisConfig.fdr_family``
  (``FdrFamily {ranking_hash, pvalues}`` o ``None``, que es el valor por defecto: la familia
  propia del par, m = 2). ``pvalues`` son los p sin ajustar de la familia del ranking en su orden
  canónico, con el par propio en las posiciones 0 y 1; longitud par entre ``MIN_FAMILY_PVALUES``
  (4) y ``MAX_FAMILY_PVALUES`` (870 = 2 × 435 pares de 30 series), valores en [0, 1] y
  ``ranking_hash`` de 64 caracteres hexadecimales; si no, ConfigError
  ``CONFIGURACION_ANALISIS_INVALIDA``. Con ``None`` el campo no entra en el hash ni en
  ``run_config.json`` (H10). ``analyze_pair`` la usa como familia de la corrección si no recibe
  ``family_pvalues``; si sus dos primeros p-values no son los de este par (tolerancia relativa
  1e-9, la de ``eg_decision``) → ConfigError ``FAMILIA_FDR_NO_COINCIDE``. Si el par queda ⛔
  antes de Engle–Granger, la familia no se aplica (no hay p-values propios).

Fase 4 (decisiones H2, H3, H11, H26 y H27):
- ``analyze_pair(…, cut_dates=CutDates(train_end, validation_end))``: la división se construye
  con ``split_from_cut_dates`` sobre el índice alineado FINAL del par (tras la intersección con
  los ejecutables) y se verifica con ``check_frozen_split``. Es excluyente con
  ``frozen_split``: las dos a la vez → ConfigError ``DIVISION_INCOHERENTE``.
- Con ``frozen_split`` o ``cut_dates``, ``validate_pair`` recibe ``train_end`` y cuenta las
  fechas alineadas ≤ ``train_end`` (H26) en lugar de ``floor(n·train)``.
- ``pair_final_index(a, b, exec_a, exec_b)``: solo las fechas del índice alineado final, con el
  mismo código de alineación que ``analyze_pair`` (``align_pair`` + ``_align_with_exec``).
- ``apply_evidence_family(analysis, family_pvalues)``: re-decide SOLO la evidencia con otra
  familia a partir de las listas crudas que recibió ``_finish`` (guardadas en ``PairAnalysis``:
  ``_status_causes``, ``_discards``, ``_warnings_base`` y las razones tardías de
  ``add_discard_reasons``). Da lo mismo, campo a campo, que ``analyze_pair(…,
  family_pvalues=…)``: la dirección se elige con el p sin ajustar y BH es monótono, y el OU usa
  el p sin ajustar (O7), así que ni la dirección ni el OU cambian.
- ``integration_cache`` (``IntegrationCache``, H11) reutiliza ``integration_tests`` de un activo
  cuando su serie de formación es idéntica (mismas fechas y valores): mismo resultado que sin
  caché. ``defer_ou_stability=True`` omite ``rolling_ou_stability`` (solo diagnóstico, no cambia
  estado ni causas); ``complete_ou_stability`` la calcula después con los mismos argumentos.
"""

from __future__ import annotations

import hashlib
import math
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, field
from dataclasses import replace as dc_replace
from enum import StrEnum
from typing import Literal

import numpy as np
import pandas as pd
from pydantic import BaseModel, Field, model_validator

from mrlab.backtest.split import (
    CutDates,
    SampleSplit,
    SplitConfig,
    check_frozen_split,
    compute_split,
    segment_slice,
    split_from_cut_dates,
)
from mrlab.data.calendar import CLOSE_TIME_MISMATCH_WARNING, calendar_type, time_unit_label
from mrlab.data.validation import (
    EXECUTABLE_ISSUE_KEY,
    AlignedPair,
    SeriesValidation,
    Severity,
    ValidationIssue,
    ValidationReport,
    align_pair,
    clean_series,
    format_dates,
    format_int,
    usable_status,
    validate_pair,
)
from mrlab.domain.errors import AnalysisBlocked, ConfigError, DataError
from mrlab.domain.models import (
    NON_EXECUTABLE_CLASSES,
    CalendarType,
    PriceSeries,
    Segment,
    SpreadType,
)
from mrlab.domain.numbers import format_level
from mrlab.model.diagnostics import (
    OUStability,
    ResidualDiagnostics,
    residual_diagnostics,
    rolling_ou_stability,
)
from mrlab.model.ou import (
    MIN_OBS_OU,
    MU_REFERENCE_NOTE,
    PARAMETER_UNCERTAINTY_NOTE,
    OUFit,
    OUForecast,
    OUStatus,
    fit_ou,
    forecast,
    zscore,
)
from mrlab.model.spread import HedgeFit, compute_spread, fit_hedge_ratio, transform
from mrlab.stats.cointegration import (
    DIRECTION_ORDER,
    Direction,
    EGDecision,
    EGResult,
    EGStability,
    eg_decision,
    engle_granger_both,
    rolling_eg_stability,
)
from mrlab.stats.correlation import log_returns
from mrlab.stats.integration import (
    INTEGRATION_LABELS,
    IntegrationResult,
    format_pvalue,
    integration_tests,
)
from mrlab.stats.multitest import FDR_METHOD_LABELS


class PairStatus(StrEnum):
    EVIDENCE = "evidencia"
    INSUFFICIENT_EVIDENCE = "evidencia_insuficiente"
    DOUBTFUL_ASSUMPTIONS = "supuestos_dudosos"
    UNSTABLE = "inestable"
    INSUFFICIENT_DATA = "datos_insuficientes"


STATUS_LABELS = {
    PairStatus.EVIDENCE: "✅ Evidencia de cointegración en la ventana evaluada",
    PairStatus.INSUFFICIENT_EVIDENCE: "⚠️ Evidencia insuficiente",
    PairStatus.DOUBTFUL_ASSUMPTIONS: "⚠️ Supuestos dudosos",
    PairStatus.UNSTABLE: "⚠️ Resultado inestable entre ventanas",
    PairStatus.INSUFFICIENT_DATA: "⛔ Datos insuficientes",
}

STATUS_PRECEDENCE = (
    PairStatus.INSUFFICIENT_DATA,
    PairStatus.DOUBTFUL_ASSUMPTIONS,
    PairStatus.INSUFFICIENT_EVIDENCE,
    PairStatus.UNSTABLE,
    PairStatus.EVIDENCE,
)

#: Banner permanente de la decisión O5 cuando el par no superó los filtros pero el OU es
#: válido. ``PairAnalysis.illustrative_banner`` lo completa con los motivos concretos.
ILLUSTRATIVE_BANNER = "El par no superó los filtros: resultado solo ilustrativo."

SYNTHETIC_WARNING = (
    "Datos SINTÉTICOS: el par fue generado por el laboratorio con parámetros conocidos; no son "
    "precios históricos."
)

STRATEGY_BLOCKED_NOTE = (
    "Sin un OU válido no hay μ ni σ_eq, así que no se puede calcular el z-score: la estrategia "
    "queda bloqueada para este par."
)

SIMULATION_BLOCKED_NOTE = (
    "La simulación de la estrategia queda bloqueada para este par; el análisis estadístico se "
    "muestra igualmente."
)

COLLINEAR_OU_MESSAGE = (
    "Las dos series son prácticamente idénticas salvo escala (la regresión de formación las "
    "explica casi por completo y Engle–Granger no es fiable): el spread es casi nulo y solo "
    "contiene ruido numérico, así que no se ajusta el OU. Revisa si se eligió dos veces el mismo "
    "activo o dos series duplicadas."
)

#: Razones de descarte que bloquean la simulación (además de las que hacen ⛔ el estado).
STRATEGY_BLOCKING_CODES = frozenset(
    {
        "OU_NO_ESTACIONARIO",
        "OU_B_NO_POSITIVO",
        "OU_DATOS_INSUFICIENTES",
        "SERIES_COLINEALES",
        "PROXY_REQUERIDO",
        "PROXY_NO_EJECUTABLE",
        "PRECIO_EJECUTABLE_NO_POSITIVO",
        "EJECUTABLES_IDENTICOS",
    }
)

#: Códigos de la causa de evidencia de Engle–Granger (``_evidence_cause``): lo único del estado
#: que depende de la familia de la corrección (decisión H2).
EVIDENCE_CAUSE_CODES = frozenset(
    {"EVIDENCIA_COINTEGRACION", "EVIDENCIA_INSUFICIENTE", "EG_NO_FIABLE"}
)

#: Tolerancias con que la familia debe contener los p-values propios del par (las de
#: ``eg_decision``): los p viajan en JSON con repr de ida y vuelta.
FAMILY_RTOL = 1e-9
FAMILY_ATOL = 1e-12

#: Precios ejecutables con desviación de ln(Pa/Pb) menor que esta fracción de la escala de los
#: log-precios: son la misma serie salvo escala (misma tolerancia que el spread en ``fit_ou``).
PROPORTIONAL_REL_TOL = 1e-10

#: Observaciones exigidas por encima del mínimo técnico de Engle–Granger en cada ventana.
STABILITY_WINDOW_MARGIN = 30

SEGMENT_NAMES = {
    Segment.TRAIN: "formación",
    Segment.VALIDATION: "validación",
    Segment.TEST: "prueba",
}


def min_stability_window(maxlag: int) -> int:
    """Ventana mínima de estabilidad: 2·(maxlag + 1) (mínimo de ``coint``) + 30 observaciones."""
    return 2 * (maxlag + 1) + STABILITY_WINDOW_MARGIN


def min_train_observations(maxlag: int) -> int:
    """Formación mínima con la que las pruebas pueden calcularse (ADF con constante sobre las
    diferencias y el OU)."""
    return max(MIN_OBS_OU, 2 * (maxlag + 2) + 1)


#: Longitud de ``FdrFamily.pvalues``: dos direcciones por par, de 2 a 435 pares (30 series).
MIN_FAMILY_PVALUES = 4
MAX_FAMILY_PVALUES = 870
_HEX_DIGITS = frozenset("0123456789abcdef")


class FdrFamily(BaseModel):
    """Familia de p-values de un ranking de pares (corrección por pruebas múltiples sobre todo el
    universo). Con ella, el estado del par usa la misma familia que en el ranking (m = número de
    p-values) en lugar de su familia propia de dos direcciones."""

    ranking_hash: str = Field(
        description="Hash SHA-256 (64 caracteres hexadecimales) del ranking de origen"
    )
    pvalues: tuple[float, ...] = Field(
        description=(
            "p-values sin ajustar de la familia del ranking, en su orden canónico (dos "
            "direcciones por par, con el par propio en las posiciones 0 y 1); entre 4 y 870"
        )
    )

    @model_validator(mode="after")
    def _check(self) -> FdrFamily:
        problems: list[str] = []
        text = self.ranking_hash
        if len(text) != 64 or not set(text) <= _HEX_DIGITS:
            shown = text if len(text) <= 20 else text[:19] + "…"
            problems.append(
                "el hash del ranking («analysis.fdr_family.ranking_hash») debe tener 64 "
                f"caracteres hexadecimales en minúscula (se recibió «{shown}»)"
            )
        n = len(self.pvalues)
        if n % 2 or not MIN_FAMILY_PVALUES <= n <= MAX_FAMILY_PVALUES:
            problems.append(
                "la familia del ranking («analysis.fdr_family.pvalues») debe tener un número par "
                f"de p-values (dos direcciones por par) entre {MIN_FAMILY_PVALUES} y "
                f"{MAX_FAMILY_PVALUES} (se recibieron {n})"
            )
        bad = [i for i, p in enumerate(self.pvalues) if not (math.isfinite(p) and 0.0 <= p <= 1.0)]
        if bad:
            where = ", ".join(str(i) for i in bad[:5]) + (" y más" if len(bad) > 5 else "")
            problems.append(
                "los p-values de la familia del ranking deben estar entre 0 y 1 (posiciones "
                f"fuera de rango: {where})"
            )
        if problems:
            raise ConfigError(
                "Configuración del análisis no válida: " + "; ".join(problems) + ".",
                code="CONFIGURACION_ANALISIS_INVALIDA",
                details={"problemas": problems, "campo": "analysis.fdr_family"},
            )
        return self

    @property
    def n_pairs(self) -> int:
        """Pares de la familia (dos p-values por par)."""
        return len(self.pvalues) // 2


class AnalysisConfig(BaseModel):
    spread_type: SpreadType = SpreadType.LOG
    alpha_level: float = Field(0.05, gt=0, lt=1)
    fdr_q: float = Field(0.05, gt=0, lt=1)
    fdr_method: str = "bh"
    maxlag: int = 12
    direction: Direction | None = None  # None = automática (menor p-value)
    split: SplitConfig = SplitConfig()
    min_train_obs: int = 500
    stability_window: int = 252
    stability_step: int = 63
    max_fail_frac: float = 0.40
    half_life_max: float = 126.0
    half_life_min: float = 1.0
    correlation_filter: bool = False
    correlation_min: float = 0.5
    forecast_horizons: tuple[int, ...] = (1, 5, 20)
    forecast_level: float = 0.95
    #: Valor por defecto None, fijo (decisión H10): con None no entra en el hash ni en el JSON.
    fdr_family: FdrFamily | None = Field(
        None,
        description=(
            "Familia de p-values del ranking del que se abrió el par: el estado usa la "
            "corrección sobre todo el universo (m = número de p-values). Null = familia propia "
            "del par (m = 2, por defecto)"
        ),
    )

    @model_validator(mode="after")
    def _coherent(self) -> AnalysisConfig:
        """Parámetros coherentes entre sí; si no, ConfigError con la explicación en español."""
        problems: list[str] = []
        if self.fdr_method not in FDR_METHOD_LABELS:
            problems.append(
                f"el método de corrección debe ser «bh» (Benjamini–Hochberg) o «by» "
                f"(Benjamini–Yekutieli); se recibió «{self.fdr_method}»"
            )
        if self.maxlag < 0:
            problems.append(f"los rezagos máximos deben ser 0 o más (se recibió {self.maxlag})")
        else:
            min_window = min_stability_window(self.maxlag)
            if self.stability_window < min_window:
                problems.append(
                    f"la ventana de estabilidad debe tener al menos {min_window} observaciones "
                    f"con {self.maxlag} rezagos máximos: 2·(rezagos + 1) = "
                    f"{2 * (self.maxlag + 1)}, que es lo mínimo que exige Engle–Granger, más "
                    f"{STABILITY_WINDOW_MARGIN} para que la prueba tenga sentido (se recibió "
                    f"{self.stability_window})"
                )
            min_train = min_train_observations(self.maxlag)
            if self.min_train_obs < min_train:
                problems.append(
                    f"el mínimo de observaciones en formación debe ser al menos {min_train} con "
                    f"{self.maxlag} rezagos máximos (se recibió {self.min_train_obs})"
                )
        if self.stability_step < 1:
            problems.append(
                f"el paso entre ventanas debe ser al menos 1 (se recibió {self.stability_step})"
            )
        if not 0.0 <= self.max_fail_frac <= 1.0:
            problems.append(
                "la fracción máxima de ventanas fallidas debe estar entre 0 y 1 (se recibió "
                f"{self.max_fail_frac})"
            )
        if not (
            math.isfinite(self.half_life_min)
            and math.isfinite(self.half_life_max)
            and 0.0 <= self.half_life_min < self.half_life_max
        ):
            problems.append(
                "la vida media mínima debe ser 0 o más y menor que la máxima (se recibió "
                f"mínima {self.half_life_min} y máxima {self.half_life_max})"
            )
        if not -1.0 <= self.correlation_min <= 1.0:
            problems.append(
                "la correlación mínima del filtro debe estar entre −1 y 1 (se recibió "
                f"{self.correlation_min})"
            )
        if not self.forecast_horizons or any(h < 1 for h in self.forecast_horizons):
            problems.append(
                "los horizontes de pronóstico deben ser enteros mayores o iguales a 1 (se "
                f"recibió {list(self.forecast_horizons)})"
            )
        if not 0.0 < self.forecast_level < 1.0:
            problems.append(
                "el nivel de los intervalos de pronóstico debe estar entre 0 y 1, por ejemplo "
                f"0,95 (se recibió {self.forecast_level})"
            )
        if problems:
            raise ConfigError(
                "Configuración del análisis no válida: " + "; ".join(problems) + ".",
                code="CONFIGURACION_ANALISIS_INVALIDA",
                details={"problemas": problems},
            )
        return self


class Cause(BaseModel):
    code: str
    status: PairStatus | None  # estado que provoca (None = solo informativa/descartes)
    message: str


@dataclass
class PairAnalysis:
    config: AnalysisConfig
    symbol_a: str
    symbol_b: str
    validation: ValidationReport
    status: PairStatus
    causes: list[Cause]
    discard_reasons: list[Cause]
    strategy_allowed: bool
    illustrative_only: bool
    aligned: AlignedPair | None = None
    exec_prices: pd.DataFrame | None = None  # columnas "a", "b" ejecutables, mismas fechas
    calendar: CalendarType | None = None  # calendario efectivo (análisis + ejecutables)
    #: Muestra con que se estimó el par (H69): «formacion» o «ventana» (la ventana de
    #: estimación del avance por ventanas); las causas la nombran.
    sample: str = "formacion"
    split: SampleSplit | None = None
    integration: dict[str, IntegrationResult] = field(default_factory=dict)
    eg: dict[Direction, EGResult] = field(default_factory=dict)
    eg_p_adjusted: dict[Direction, float] = field(default_factory=dict)
    chosen_direction: Direction | None = None
    direction_was_auto: bool = True
    stability: EGStability | None = None
    hedge: HedgeFit | None = None
    spread: pd.Series | None = None  # toda la muestra, α y β fijos de formación
    ou: OUFit | None = None
    zscore: pd.Series | None = None
    forecasts: list[OUForecast] = field(default_factory=list)
    residuals: ResidualDiagnostics | None = None
    ou_stability: OUStability | None = None
    correlation_train: float | None = None
    warnings: list[str] = field(default_factory=list)
    eg_decision: EGDecision | None = None  # dirección, p ajustados y mensaje de la decisión
    exec_symbol_a: str | None = None  # instrumento ejecutable de cada pierna (None = el mismo)
    exec_symbol_b: str | None = None
    #: Por qué el resultado es solo ilustrativo (estado no ✅ y razones de descarte).
    illustrative_reasons: list[str] = field(default_factory=list)
    # Listas crudas que recibió ``_finish`` (decisión H2): ``apply_evidence_family`` re-decide la
    # evidencia con otra familia sin repetir el análisis. Causas con estado SIN la causa de
    # evidencia, descartes y avisos antes del banner; ``_late_discards``, las razones añadidas
    # después con ``add_discard_reasons``.
    _status_causes: list[Cause] = field(default_factory=list, repr=False)
    _discards: list[Cause] = field(default_factory=list, repr=False)
    _warnings_base: list[str] = field(default_factory=list, repr=False)
    _late_discards: list[Cause] = field(default_factory=list, repr=False)
    # Estabilidad del OU aplazada (``defer_ou_stability``) y la escala con que se calcula.
    _ou_stability_deferred: bool = field(default=False, repr=False)
    _ou_scale: float | None = field(default=None, repr=False)

    @property
    def dependent_symbol(self) -> str | None:
        return self.hedge.dependent if self.hedge else None

    @property
    def status_label(self) -> str:
        return STATUS_LABELS[self.status]

    @property
    def blocked(self) -> bool:
        return self.status == PairStatus.INSUFFICIENT_DATA

    @property
    def illustrative_banner(self) -> str | None:
        """Texto del banner «solo ilustrativo» con sus motivos (None si no corresponde).

        Empieza siempre por ``ILLUSTRATIVE_BANNER``; el runner lo usa en cada backtest.
        """
        if not self.illustrative_only:
            return None
        if not self.illustrative_reasons:
            return ILLUSTRATIVE_BANNER
        label = "Motivo" if len(self.illustrative_reasons) == 1 else "Motivos"
        return f"{ILLUSTRATIVE_BANNER} {label}: " + " ".join(self.illustrative_reasons)


class IntegrationCache:
    """Caché de ``integration_tests`` por activo para analizar muchos pares (decisión H11).

    La clave es el símbolo, el tipo de spread, el nivel α, los rezagos máximos y un resumen
    SHA-256 de las fechas y los valores EXACTOS de la serie de formación transformada: solo hay
    acierto si la formación es idéntica, así que el resultado es el mismo que sin caché por
    construcción (no depende de que la instantánea se llame igual). Un activo que aparece en 29
    pares con la misma formación se prueba una vez. Pensada para un solo hilo (un trabajo de
    ranking); los resultados se comparten entre los análisis, que no los modifican.
    """

    def __init__(self) -> None:
        self._results: dict[tuple, IntegrationResult] = {}
        self.hits = 0
        self.misses = 0

    def __len__(self) -> int:
        return len(self._results)

    @staticmethod
    def key(
        series: pd.Series, symbol: str, *, spread_type: SpreadType, alpha: float, maxlag: int
    ) -> tuple:
        """Clave de la caché: identidad del activo, parámetros y huella de fechas y valores."""
        index = pd.DatetimeIndex(series.index)
        values = np.ascontiguousarray(series.to_numpy(dtype=float))
        dates = np.ascontiguousarray(index.asi8)
        digest = hashlib.sha256(dates.tobytes() + values.tobytes()).hexdigest()
        return (
            symbol,
            SpreadType(spread_type).value,
            float(alpha),
            int(maxlag),
            str(index.dtype),
            len(values),
            digest,
        )

    def integration(
        self, series: pd.Series, symbol: str, *, spread_type: SpreadType, alpha: float, maxlag: int
    ) -> IntegrationResult:
        """``integration_tests(series, symbol, alpha=alpha, maxlag=maxlag)``, reutilizado si la
        misma serie de formación ya se probó con los mismos parámetros."""
        key = self.key(series, symbol, spread_type=spread_type, alpha=alpha, maxlag=maxlag)
        cached = self._results.get(key)
        if cached is not None:
            self.hits += 1
            return cached
        self.misses += 1
        result = integration_tests(series, symbol, alpha=alpha, maxlag=maxlag)
        self._results[key] = result
        return result


# --------------------------------------------------------------------------- formato


def _fmt(x: float, decimals: int = 4) -> str:
    """Número con coma decimal y punto de miles (convención de la interfaz)."""
    return f"{x:,.{decimals}f}".replace(",", "_").replace(".", ",").replace("_", ".")


def _fmt_p(p: float) -> str:
    return "< 0,0001" if p < 1e-4 else _fmt(p)


def _plural(time_unit: str) -> str:
    return "días" + time_unit[3:] if time_unit.startswith("día") else time_unit


def _dedupe(items: list[str]) -> list[str]:
    return list(dict.fromkeys(items))


def _currency(code: str | None) -> str | None:
    return code.strip() if code and code.strip() else None


# --------------------------------------------------------------------------- estado


def resolve_status(causes: list[Cause]) -> PairStatus:
    """Estado principal según la precedencia de la decisión E6 (sin causas → ✅)."""
    active = {c.status for c in causes if c.status is not None}
    return next((s for s in STATUS_PRECEDENCE if s in active), PairStatus.EVIDENCE)


def _by_precedence(causes: list[Cause]) -> list[Cause]:
    order = {s: i for i, s in enumerate(STATUS_PRECEDENCE)}
    return sorted(causes, key=lambda c: order.get(c.status, len(order)))


# --------------------------------------------------------------------------- piezas


EFFECTIVE_MIXED_CALENDAR_WARNING = (
    "Calendario efectivo mixto (cripto + bolsa): se combinan series de cripto con instrumentos "
    "ejecutables de bolsa (o al revés). El análisis y la simulación usan solo las fechas en que "
    "cotizan todos los instrumentos, el OU se mide en días de negociación y la anualización usa "
    "252 periodos."
)


@dataclass(frozen=True)
class _Execution:
    """Instrumentos ejecutables alineados con el análisis (ver ``_executable_prices``)."""

    aligned: AlignedPair
    prices: pd.DataFrame  # columnas "a", "b"
    symbols: tuple[str | None, str | None]  # proxy de cada pierna (None = la propia serie)
    issues: list[ValidationIssue]  # incidencias de la limpieza de los proxies
    calendar: CalendarType  # calendario de TODOS los instrumentos usados


def _same_asset_cause(a: PriceSeries, b: PriceSeries) -> Cause | None:
    """⛔ si las dos piernas son el mismo activo (mismo proveedor y símbolo)."""
    if a.meta.provider != b.meta.provider:
        return None
    if a.symbol.strip().upper() != b.symbol.strip().upper():
        return None
    return Cause(
        code="MISMO_ACTIVO",
        status=PairStatus.INSUFFICIENT_DATA,
        message=(
            f"Se eligió dos veces el mismo activo («{a.symbol}» del proveedor "
            f"«{a.meta.provider}»). Un par necesita dos series distintas: con la misma serie en "
            "las dos piernas el spread es cero salvo ruido numérico y ninguna prueba tiene "
            "sentido. Elige otro activo para una de las piernas."
        ),
    )


def _non_executable_kind(series: PriceSeries) -> str:
    kinds = {"indice": "un índice", "futuro": "un futuro continuo"}
    return kinds.get(series.meta.asset.asset_class.value, "un instrumento no ejecutable")


def _is_non_executable(series: PriceSeries) -> bool:
    """Índice, futuro o activo marcado como no ejecutable (D1). La clase manda aunque los
    metadatos digan ``executable=True`` (p. ej. un ``AssetInfo`` copiado sin validar)."""
    asset = series.meta.asset
    return not asset.executable or asset.asset_class in NON_EXECUTABLE_CLASSES


def _norm_symbol(symbol: str) -> str:
    return symbol.strip().upper()


def _instrument_key(series: PriceSeries) -> tuple[str, str]:
    """Identidad de un instrumento: proveedor y símbolo, sin mayúsculas ni espacios."""
    return series.meta.provider.strip().lower(), _norm_symbol(series.symbol)


def _proxy_required_cause(series: PriceSeries, other_leg_symbols: Iterable[str]) -> Cause:
    """``PROXY_REQUERIDO``; nunca sugiere como proxy un instrumento de la otra pierna."""
    asset = series.meta.asset
    proxy = asset.suggested_proxy
    if proxy and _norm_symbol(proxy) in {_norm_symbol(s) for s in other_leg_symbols}:
        suggestion = (
            f" Su proxy habitual es «{proxy}», pero «{proxy}» ya se usa en la otra pierna de este "
            "par: operar las dos piernas con el mismo instrumento no tiene sentido (las compras y "
            "las ventas se compensan y el resultado solo reflejaría costes). Elige otro instrumento "
            f"ejecutable que replique «{asset.symbol}» (por ejemplo, otro ETF sobre el mismo "
            "índice) o analiza otro par; nunca se sustituye en silencio."
        )
    elif proxy:
        suggestion = (
            f" El proxy sugerido es «{proxy}»: indícalo de forma explícita como instrumento "
            "ejecutable (nunca se sustituye en silencio)."
        )
    else:
        suggestion = (
            " Elige un instrumento ejecutable que lo replique (por ejemplo, un ETF); nunca se "
            "sustituye en silencio."
        )
    return Cause(
        code="PROXY_REQUERIDO",
        status=None,
        message=(
            f"«{asset.symbol}» es {_non_executable_kind(series)}: no se puede comprar ni vender "
            f"directamente, así que la simulación necesita un instrumento ejecutable.{suggestion} "
            f"{SIMULATION_BLOCKED_NOTE}"
        ),
    )


def _fmt_sci(x: float) -> str:
    return f"{x:.2e}".replace(".", ",")


def _identical_executables_cause(
    series: tuple[PriceSeries, PriceSeries],
    traded: tuple[PriceSeries, PriceSeries],
    exec_prices: pd.DataFrame,
) -> Cause | None:
    """``EJECUTABLES_IDENTICOS`` si las dos piernas se operarían con el mismo instrumento
    (mismo proveedor y símbolo) o con precios proporcionales en las fechas usadas."""
    fix = (
        "Comprar uno y vender el otro a la vez se compensa exactamente, así que el resultado de la "
        "simulación solo reflejaría costes. Elige como ejecutable un instrumento distinto para una "
        f"de las piernas. {SIMULATION_BLOCKED_NOTE}"
    )

    def role(analysis: PriceSeries, operated: PriceSeries) -> str:
        if operated is analysis:
            return f"la propia serie de la pierna «{analysis.symbol}»"
        return f"el instrumento ejecutable elegido para «{analysis.symbol}»"

    (sa, sb), (ta, tb) = series, traded
    if _instrument_key(ta) == _instrument_key(tb):
        return Cause(
            code="EJECUTABLES_IDENTICOS",
            status=None,
            message=(
                f"Las dos piernas se operarían con el mismo instrumento, «{ta.symbol}» del "
                f"proveedor «{ta.meta.provider}»: es {role(sa, ta)} y también {role(sb, tb)}. "
                f"{fix}"
            ),
        )
    pa = exec_prices["a"].to_numpy(dtype=float)
    pb = exec_prices["b"].to_numpy(dtype=float)
    ok = np.isfinite(pa) & np.isfinite(pb) & (pa > 0) & (pb > 0)
    if ok.sum() < 2:
        return None
    log_a, log_b = np.log(pa[ok]), np.log(pb[ok])
    scale = max(float(np.std(log_a)), float(np.std(log_b)))
    ratio_sd = float(np.std(log_a - log_b))
    if not (scale > 0 and ratio_sd < PROPORTIONAL_REL_TOL * scale):
        return None
    return Cause(
        code="EJECUTABLES_IDENTICOS",
        status=None,
        message=(
            f"Los precios de los instrumentos que se operarían, «{ta.symbol}» ({role(sa, ta)}) y "
            f"«{tb.symbol}» ({role(sb, tb)}), son proporcionales en todas las fechas usadas "
            f"(desviación de ln(Pa/Pb) de {_fmt_sci(ratio_sd)} frente a una escala de "
            f"{_fmt_sci(scale)}): son la misma serie salvo escala. {fix}"
        ),
    )


def _exec_issue(issue: ValidationIssue, exec_symbol: str, analysis_symbol: str) -> ValidationIssue:
    """Incidencia de la limpieza de un proxy, rotulada como «instrumento ejecutable»."""
    body = issue.message.removeprefix(f"{exec_symbol}: ")
    if issue.code == "PRECIO_NO_POSITIVO":
        body = (
            f"{len(issue.dates)} precio(s) menores o iguales a cero "
            f"({format_dates(issue.dates)}). La simulación necesita precios positivos para "
            "dimensionar y valorar las piernas, así que la estrategia queda bloqueada."
        )
    return issue.model_copy(
        update={
            "symbol": exec_symbol,
            "message": (
                f"Instrumento ejecutable «{exec_symbol}» (se opera en lugar de "
                f"«{analysis_symbol}»): {body}"
            ),
            "details": {**issue.details, EXECUTABLE_ISSUE_KEY: True, "serie": analysis_symbol},
        }
    )


@dataclass(frozen=True)
class _ExecLeg:
    """Instrumento ejecutable de una pierna, limpio (ver ``_align_with_exec``)."""

    close: pd.Series  # cierres limpios (sin rellenar)
    report: SeriesValidation  # incidencias de su limpieza


def _align_with_exec(
    index: pd.DatetimeIndex, execs: tuple[PriceSeries | None, PriceSeries | None]
) -> tuple[pd.DatetimeIndex, dict[str, _ExecLeg]]:
    """Fechas comunes del par con sus instrumentos ejecutables (decisión H3).

    Es el código de alineación que comparten ``analyze_pair`` (vía ``_executable_prices``) y
    ``pair_final_index``: cada ejecutable se limpia con ``clean_series`` (duplicados, faltantes y
    desorden; nunca se rellena) y su índice se interseca con ``index``, pierna a pierna (primero
    A y después B). Devuelve el índice final y, por pierna con ejecutable, sus cierres limpios y
    el informe de su limpieza.
    """
    legs: dict[str, _ExecLeg] = {}
    for leg, exec_series in zip(("a", "b"), execs, strict=True):
        if exec_series is None:
            continue
        clean, report = clean_series(exec_series)
        close = clean.data["close"].astype(float)
        index = index.intersection(close.index)
        legs[leg] = _ExecLeg(close=close, report=report)
    return index, legs


def pair_final_index(
    a: PriceSeries,
    b: PriceSeries,
    exec_a: PriceSeries | None = None,
    exec_b: PriceSeries | None = None,
) -> pd.DatetimeIndex:
    """Fechas del índice alineado final de un par, sin analizarlo (decisión H3).

    A ∩ B (limpias, como ``validate_pair``) ∩ los instrumentos ejecutables (limpios), con el
    mismo código que ``analyze_pair`` (``align_pair`` y ``_align_with_exec``): coincide con
    ``analyze_pair(a, b, exec_a=…, exec_b=…).aligned.prices.index`` siempre que el par no quede
    bloqueado antes de alinear los ejecutables (mismo activo, moneda o validación). Solo devuelve
    fechas: sirve para construir con ``split_from_cut_dates`` la división completa de un par
    (ranking) o el rango de un avance por ventanas sin analizar la muestra completa (H27).
    """
    aligned = align_pair(a, b)
    index, _ = _align_with_exec(aligned.prices.index, (exec_a, exec_b))
    return index


def _executable_prices(
    aligned: AlignedPair,
    series: tuple[PriceSeries, PriceSeries],
    execs: tuple[PriceSeries | None, PriceSeries | None],
    warnings: list[str],
    causes: list[Cause],
    discards: list[Cause],
) -> _Execution:
    """Precios ejecutables (columnas "a", "b") en las mismas fechas que el análisis.

    Sin proxy, cada pierna se ejecuta sobre su propia serie (si es un índice o futuro, la
    simulación queda bloqueada con ``PROXY_REQUERIDO``). Con proxy, solo se usan las fechas
    en que también cotiza el proxy (nunca se rellena); sus precios ≤ 0 se conservan y
    bloquean la simulación más adelante.
    """
    prices = aligned.prices
    columns: dict[str, pd.Series] = {"a": prices["a"], "b": prices["b"]}
    index, exec_legs = _align_with_exec(prices.index, execs)
    exec_symbols: list[str | None] = []
    issues: list[ValidationIssue] = []
    classes = [s.meta.asset.asset_class for s in series]
    traded = (execs[0] or series[0], execs[1] or series[1])  # lo que realmente se opera
    for k, (leg, analysis_series, exec_series) in enumerate(
        zip(("a", "b"), series, execs, strict=True)
    ):
        asset = analysis_series.meta.asset
        if exec_series is None:
            exec_symbols.append(None)
            if _is_non_executable(analysis_series):
                others = {series[1 - k].symbol, traded[1 - k].symbol}
                discards.append(_proxy_required_cause(analysis_series, others))
            continue
        exec_asset = exec_series.meta.asset
        exec_symbols.append(exec_series.symbol)
        classes.append(exec_asset.asset_class)
        cleaned = exec_legs[leg]
        issues.extend(
            _exec_issue(i, exec_series.symbol, asset.symbol) for i in cleaned.report.issues
        )
        if _is_non_executable(exec_series):
            discards.append(
                Cause(
                    code="PROXY_NO_EJECUTABLE",
                    status=None,
                    message=(
                        f"El instrumento elegido para operar «{asset.symbol}», "
                        f"«{exec_series.symbol}», es {_non_executable_kind(exec_series)}: tampoco "
                        "se puede comprar ni vender directamente. Elige un instrumento ejecutable "
                        f"(por ejemplo, un ETF). {SIMULATION_BLOCKED_NOTE}"
                    ),
                )
            )
        cur, cur_exec = _currency(asset.currency), _currency(exec_asset.currency)
        if cur_exec is None:
            causes.append(
                Cause(
                    code="MONEDA_DESCONOCIDA",
                    status=PairStatus.INSUFFICIENT_DATA,
                    message=(
                        f"La moneda del instrumento ejecutable «{exec_series.symbol}» es "
                        f"desconocida («{asset.symbol}» cotiza en {cur}). Sin la moneda no se "
                        "puede comprobar que ambos coticen en la misma, así que el análisis "
                        "queda bloqueado. Si cargaste un CSV, declara su moneda; si no, prueba "
                        "con otro proveedor."
                    ),
                )
            )
        elif cur_exec != cur:
            causes.append(
                Cause(
                    code="MONEDA_PROXY_DISTINTA",
                    status=PairStatus.INSUFFICIENT_DATA,
                    message=(
                        f"«{asset.symbol}» cotiza en {cur} y su instrumento ejecutable "
                        f"«{exec_series.symbol}» en {cur_exec}: deben estar en la misma moneda."
                    ),
                )
            )
        warnings.append(
            f"Se analiza «{asset.symbol}» y se opera «{exec_series.symbol}»: la señal y el PnL "
            "provienen de instrumentos distintos (riesgo de base; por ejemplo, un índice de precios "
            "no incluye dividendos y un ETF ajustado sí)."
        )
        columns[leg] = cleaned.close

    dropped = len(prices.index) - len(index)
    if dropped:
        warnings.append(
            f"{format_int(dropped)} fecha(s) comunes del par no tienen precio del instrumento "
            "ejecutable: se excluyen del análisis (no se rellenan)."
        )
    exec_prices = pd.DataFrame({k: v.reindex(index) for k, v in columns.items()}, index=index)
    exec_prices.index.name = "date"
    if any(e is not None for e in execs):
        identical = _identical_executables_cause(series, traded, exec_prices)
        if identical is not None:
            discards.append(identical)
    calendar = calendar_type(classes)
    if dropped or calendar != aligned.calendar:
        aligned = dc_replace(aligned, prices=prices.loc[index], calendar=calendar)
    return _Execution(
        aligned=aligned,
        prices=exec_prices,
        symbols=(exec_symbols[0], exec_symbols[1]),
        issues=issues,
        calendar=calendar,
    )


def _report_with_execution(
    report: ValidationReport,
    execution: _Execution,
    warnings: list[str],
    *,
    n_train: int,
    min_train_obs: int,
    insufficient_message: str | None = None,
    blocking: Iterable[Cause] = (),
) -> ValidationReport:
    """Informe de validación con las fechas REALMENTE usadas y todas las incidencias.

    Añade las incidencias de los proxies y el calendario efectivo, y recalcula ``n_aligned``,
    ``n_train_estimate`` y ``status_message`` tras la intersección con los ejecutables y la
    división efectiva (A2, D15): un error del ejecutable nunca se resume como «Datos aptos».
    Queda bloqueado si la formación no llega al mínimo o si hay causas ⛔ de los ejecutables
    (``blocking``: p. ej. su moneda es distinta o desconocida).
    """
    blocking = list(blocking)
    added = list(execution.issues)
    if execution.calendar != report.calendar and execution.calendar == CalendarType.MIXED:
        added.append(
            ValidationIssue(
                code="DESFASE_CIERRE_CRIPTO",
                severity=Severity.WARNING,
                message=CLOSE_TIME_MISMATCH_WARNING,
            )
        )
        warnings.append(EFFECTIVE_MIXED_CALENDAR_WARNING)
    n_aligned = len(execution.aligned.prices)
    insufficient = n_train < min_train_obs
    unchanged = (
        not added
        and not blocking
        and execution.calendar == report.calendar
        and n_aligned == report.n_aligned
        and n_train == report.n_train_estimate
        and not insufficient
    )
    if unchanged:
        return report
    issues = [*report.issues, *added]
    block_reasons: list[str] = []
    for cause in blocking:
        issues.append(
            ValidationIssue(
                code=cause.code,
                severity=Severity.ERROR,
                message=cause.message,
                details={EXECUTABLE_ISSUE_KEY: True},
            )
        )
        block_reasons.append(cause.message.split(". ")[0].rstrip("."))
    if insufficient:
        issues.append(
            ValidationIssue(
                code="DATOS_INSUFICIENTES",
                severity=Severity.ERROR,
                details={
                    "n_alineadas": n_aligned,
                    "n_formacion": n_train,
                    "minimo_formacion": min_train_obs,
                },
                message=insufficient_message
                or (
                    f"Datos insuficientes: la muestra de formación tiene {format_int(n_train)} "
                    f"observaciones; se necesitan al menos {format_int(min_train_obs)}."
                ),
            )
        )
        block_reasons.append(
            f"solo {format_int(n_train)} observaciones en formación con las fechas realmente "
            f"usadas (mínimo {format_int(min_train_obs)})"
        )
    if block_reasons:
        status = "Análisis bloqueado: " + "; ".join(block_reasons) + "."
    else:
        status = usable_status(issues, n_aligned, n_train)
        n_exec = sum(i.severity != Severity.INFO for i in execution.issues)
        if n_exec:
            status += f" Incluye {n_exec} incidencia(s) de los instrumentos ejecutables."
    return report.model_copy(
        update={
            "calendar": execution.calendar,
            "issues": issues,
            "n_aligned": n_aligned,
            "n_train_estimate": n_train,
            "insufficient_data": report.insufficient_data or insufficient,
            "blocked": report.blocked or bool(block_reasons),
            "status_message": status,
        }
    )


def _non_positive_exec_discards(
    exec_prices: pd.DataFrame, split: SampleSplit, symbols: dict[str, str]
) -> list[Cause]:
    """Precios ejecutables ≤ 0 en cualquier tramo: la simulación no puede dimensionar ni
    valorar las piernas (cantidad = nocional / precio), así que se bloquea."""
    out: list[Cause] = []
    for leg in ("a", "b"):
        column = exec_prices[leg]
        bad = column[~(column > 0)]
        if bad.empty:
            continue
        segments = [SEGMENT_NAMES[s] for s in Segment if not segment_slice(bad, split, s).empty]
        if len(segments) == 1:
            where = f" en el tramo de {segments[0]}"
        elif segments:
            where = f" en los tramos de {', '.join(segments[:-1])} y {segments[-1]}"
        else:
            where = ""
        first = bad.index[0].date().isoformat()
        out.append(
            Cause(
                code="PRECIO_EJECUTABLE_NO_POSITIVO",
                status=None,
                message=(
                    f"El instrumento ejecutable «{symbols[leg]}» tiene {format_int(len(bad))} "
                    f"precio(s) menores o iguales a cero{where} (el primero el {first}). La "
                    "simulación necesita precios positivos para dimensionar las piernas "
                    "(cantidad = nocional / precio) y valorar la posición. "
                    f"{SIMULATION_BLOCKED_NOTE}"
                ),
            )
        )
    return out


#: Cómo nombran las causas la muestra con que se estima el par (H69): la formación, o la ventana
#: de estimación del avance por ventanas, que puede caer en la validación.
SAMPLE_IN = {"formacion": "en formación", "ventana": "en la ventana de estimación"}
SAMPLE_EVALUATED = {
    "formacion": "en la ventana evaluada (formación)",
    "ventana": "en la ventana de estimación",
}
SAMPLE_EVALUATED_SHORT = {
    "formacion": "en la ventana evaluada",
    "ventana": "en la ventana de estimación",
}


def _integration_cause(res: IntegrationResult, sample: str = "formacion") -> Cause:
    return Cause(
        code="SERIE_NO_I1",
        status=PairStatus.DOUBTFUL_ASSUMPTIONS,
        message=(
            f"«{res.symbol}»: {INTEGRATION_LABELS[res.classification].lower()} "
            f"{SAMPLE_IN[sample]} (no es "
            f"compatible con I(1)). En niveles: ADF {format_pvalue(res.level_adf)}, KPSS "
            f"{format_pvalue(res.level_kpss)}; en diferencias: ADF {format_pvalue(res.diff_adf)}, "
            f"KPSS {format_pvalue(res.diff_kpss)}. Engle–Granger supone que ambas series son I(1), "
            "así que su resultado debe tomarse con cautela."
        ),
    )


def _evidence_cause(
    decision: EGDecision, results: dict[Direction, EGResult], sample: str = "formacion"
) -> Cause:
    chosen = results[decision.direction]
    method = FDR_METHOD_LABELS.get(decision.fdr_method, decision.fdr_method)
    p_adj = decision.p_adjusted[decision.direction]
    p_raw = decision.p_raw[decision.direction]
    detail = (
        f"(p original {_fmt_p(p_raw)}; corrección de {method} sobre m = {decision.family_size} "
        "pruebas)"
    )
    where = f"en la dirección elegida ({chosen.dependent} sobre {chosen.independent})"
    if decision.evidence:
        return Cause(
            code="EVIDENCIA_COINTEGRACION",
            status=PairStatus.EVIDENCE,
            message=(
                f"El p-value ajustado de Engle–Granger {where} es {_fmt_p(p_adj)} ≤ "
                f"{format_level(decision.alpha_level)} {detail}: hay evidencia de cointegración "
                f"{SAMPLE_EVALUATED[sample]}. No garantiza que la relación se mantenga."
            ),
        )
    if not math.isfinite(chosen.statistic):
        return Cause(
            code="EG_NO_FIABLE",
            status=PairStatus.INSUFFICIENT_EVIDENCE,
            message=f"Engle–Granger no es fiable para este par: {chosen.warning or decision.message}",
        )
    return Cause(
        code="EVIDENCIA_INSUFICIENTE",
        status=PairStatus.INSUFFICIENT_EVIDENCE,
        message=(
            f"El p-value ajustado de Engle–Granger {where} es {_fmt_p(p_adj)} > "
            f"{format_level(decision.alpha_level)} {detail}: no hay evidencia suficiente de "
            f"cointegración {SAMPLE_EVALUATED_SHORT[sample]}."
        ),
    )


def _stability_causes(stability: EGStability) -> list[Cause]:
    if not stability.unstable:
        return []
    causes: list[Cause] = []
    if stability.frac_fail is not None and stability.frac_fail > stability.max_fail_frac:
        causes.append(
            Cause(
                code="VENTANAS_FALLIDAS",
                status=PairStatus.UNSTABLE,
                message=stability.reasons[0],
            )
        )
    if stability.beta_sign_change:
        causes.append(
            Cause(
                code="BETA_CAMBIA_SIGNO",
                status=PairStatus.UNSTABLE,
                message=stability.reasons[-1],
            )
        )
    return causes


def _ou_discards(ou: OUFit, cfg: AnalysisConfig) -> list[Cause]:
    """Razones de descarte que vienen del modelo OU (no cambian el estado del par)."""
    if not ou.valid:
        # Incluye b indistinguible de 1 (decisión O7): el mensaje del ajuste lo explica.
        codes = {
            OUStatus.NON_STATIONARY: "OU_NO_ESTACIONARIO",
            OUStatus.NON_POSITIVE_B: "OU_B_NO_POSITIVO",
            OUStatus.INSUFFICIENT: "OU_DATOS_INSUFICIENTES",
        }
        return [
            Cause(
                code=codes[ou.status],
                status=None,
                message=f"{ou.message} {STRATEGY_BLOCKED_NOTE}",
            )
        ]
    assert ou.half_life is not None
    units = _plural(ou.time_unit)
    out: list[Cause] = []
    if ou.half_life > cfg.half_life_max:
        out.append(
            Cause(
                code="VIDA_MEDIA_LARGA",
                status=None,
                message=(
                    f"Vida media de {_fmt(ou.half_life, 1)} {units}, por encima del máximo de "
                    f"{_fmt(cfg.half_life_max, 0)}: la reversión es demasiado lenta para operar con "
                    "este horizonte."
                ),
            )
        )
    if ou.half_life < cfg.half_life_min:
        out.append(
            Cause(
                code="VIDA_MEDIA_CORTA",
                status=None,
                message=(
                    f"Vida media de {_fmt(ou.half_life, 2)} {units}, por debajo del mínimo de "
                    f"{_fmt(cfg.half_life_min, 0)}: con datos diarios no es operable ni fiable."
                ),
            )
        )
    return out


def _train_correlation(train: pd.DataFrame) -> float | None:
    """Pearson de log-rendimientos en formación (None si hay precios ≤ 0)."""
    if (train <= 0).to_numpy().any():
        return None
    corr = log_returns(train["a"]).corr(log_returns(train["b"]))
    return float(corr) if np.isfinite(corr) else None


def _fmt_pvalues(values: Iterable[float]) -> str:
    return "[" + "; ".join(f"{float(v):.6g}".replace(".", ",") for v in values) + "]"


def _check_family(
    results: dict[Direction, EGResult], family: Sequence[float], *, from_config: bool
) -> None:
    """La familia debe empezar por los p-values de ESTE par en el orden [A sobre B, B sobre A]
    (decisión H9); si no → ConfigError ``FAMILIA_FDR_NO_COINCIDE``."""
    own = [float(results[d].pvalue) for d in DIRECTION_ORDER]
    head = [float(p) for p in family[:2]]
    if len(family) >= 2 and np.allclose(head, own, rtol=FAMILY_RTOL, atol=FAMILY_ATOL):
        return
    if from_config:
        message = (
            "La familia del ranking («analysis.fdr_family») no corresponde a este par con estos "
            f"datos: sus dos primeros p-values son {_fmt_pvalues(head)} y Engle–Granger da "
            f"{_fmt_pvalues(own)} en formación (A sobre B, B sobre A). Puede que hayan cambiado "
            "los datos, la división, la configuración del análisis o el orden de las piernas. "
            "Quita la familia (fdr_family = null) para analizar el par con su familia propia "
            "(m = 2) o vuelve a abrirlo desde el ranking."
        )
    else:
        message = (
            "La familia de p-values (family_pvalues) debe empezar por los p-values de este par en "
            f"el orden [A sobre B, B sobre A]: se recibió {_fmt_pvalues(head)} y se esperaba "
            f"{_fmt_pvalues(own)}."
        )
    raise ConfigError(
        message,
        code="FAMILIA_FDR_NO_COINCIDE",
        details={
            "campo": "analysis.fdr_family" if from_config else "family_pvalues",
            "recibido": head,
            "esperado": own,
        },
    )


# --------------------------------------------------------------------------- análisis


def analyze_pair(
    a: PriceSeries,
    b: PriceSeries,
    config: AnalysisConfig | None = None,
    *,
    exec_a: PriceSeries | None = None,
    exec_b: PriceSeries | None = None,
    frozen_split: SampleSplit | None = None,
    family_pvalues: Sequence[float] | None = None,
    cut_dates: CutDates | None = None,
    integration_cache: IntegrationCache | None = None,
    defer_ou_stability: bool = False,
    sample: Literal["formacion", "ventana"] = "formacion",
) -> PairAnalysis:
    """Análisis completo de un par (ver el CONTRATO del módulo).

    - ``sample``: cómo nombran las causas la muestra de estimación (H69): «formacion» o
      «ventana» (la ventana de estimación del avance por ventanas, que puede caer en la
      validación).
    - ``family_pvalues``: familia de la corrección (p sin ajustar, el par propio en 0 y 1); si es
      None se usa ``config.fdr_family`` y, si tampoco hay, las 2 direcciones del par (m = 2).
    - ``cut_dates``: fechas de corte comunes (H3); excluyente con ``frozen_split``.
    - ``integration_cache``: caché de ``integration_tests`` por activo (H11).
    - ``defer_ou_stability``: no calcula ``ou_stability`` (ver ``complete_ou_stability``).
    """
    cfg = config or AnalysisConfig()
    if frozen_split is not None and cut_dates is not None:
        raise ConfigError(
            "No se pueden usar a la vez una división congelada (frozen_split) y fechas de corte "
            "comunes (cut_dates): la división del par sería ambigua. Usa solo una de las dos.",
            code="DIVISION_INCOHERENTE",
            details={"problemas": ["frozen_split y cut_dates a la vez"]},
        )
    family_from_config = family_pvalues is None and cfg.fdr_family is not None
    family: list[float] | None
    if family_pvalues is not None:
        family = [float(p) for p in family_pvalues]
    elif cfg.fdr_family is not None:
        family = list(cfg.fdr_family.pvalues)
    else:
        family = None
    sym_a, sym_b = a.symbol, b.symbol
    frozen_or_cut = frozen_split if frozen_split is not None else cut_dates
    report, aligned = validate_pair(
        a,
        b,
        cfg.spread_type,
        min_train_obs=cfg.min_train_obs,
        train_fraction=cfg.split.train,
        train_end=frozen_or_cut.train_end if frozen_or_cut is not None else None,
    )
    out = PairAnalysis(
        config=cfg,
        symbol_a=sym_a,
        symbol_b=sym_b,
        validation=report,
        status=PairStatus.INSUFFICIENT_DATA,
        causes=[],
        discard_reasons=[],
        strategy_allowed=False,
        illustrative_only=True,
        aligned=aligned,
        calendar=report.calendar,
        sample=sample,
        direction_was_auto=cfg.direction is None,
    )
    warnings: list[str] = []
    if a.is_synthetic or b.is_synthetic:
        warnings.append(SYNTHETIC_WARNING)

    # 1. Bloqueos: el mismo activo dos veces y los de la validación (moneda, precios ≤ 0
    #    con log, < 500 en formación).
    blocking: list[Cause] = []
    same_asset = _same_asset_cause(a, b)
    if same_asset is not None:
        blocking.append(same_asset)
    if report.blocked or aligned is None:
        blocking += [
            Cause(code=i.code, status=PairStatus.INSUFFICIENT_DATA, message=i.message)
            for i in report.issues
            if i.severity == Severity.ERROR and i.symbol is None
        ] or [
            Cause(
                code="ANALISIS_BLOQUEADO",
                status=PairStatus.INSUFFICIENT_DATA,
                message=report.status_message,
            )
        ]
    if blocking or aligned is None:
        return _finish(out, blocking, [], warnings)

    # 2. Precios ejecutables, calendario efectivo y división de la muestra.
    causes: list[Cause] = []
    discards: list[Cause] = []
    execution = _executable_prices(aligned, (a, b), (exec_a, exec_b), warnings, causes, discards)
    aligned = execution.aligned
    out.calendar = execution.calendar
    out.aligned, out.exec_prices = aligned, execution.prices
    out.exec_symbol_a, out.exec_symbol_b = execution.symbols
    prices = aligned.prices
    if len(prices) == 0:
        no_dates = Cause(
            code="DATOS_INSUFICIENTES",
            status=PairStatus.INSUFFICIENT_DATA,
            message="No quedan fechas comunes entre las series de análisis y las ejecutables.",
        )
        causes.append(no_dates)
        out.validation = _report_with_execution(
            report,
            execution,
            warnings,
            n_train=0,
            min_train_obs=cfg.min_train_obs,
            insufficient_message=no_dates.message,
            blocking=[c for c in causes if c is not no_dates],
        )
        return _finish(out, causes, discards, warnings)
    exec_blocking = [c for c in causes if c.status == PairStatus.INSUFFICIENT_DATA]
    if cut_dates is not None and not (prices.index <= pd.Timestamp(cut_dates.train_end)).any():
        # Los ejecutables no tienen fechas en la formación común: ⛔ con los números.
        no_train = Cause(
            code="DATOS_INSUFICIENTES",
            status=PairStatus.INSUFFICIENT_DATA,
            message=(
                "Datos insuficientes: ninguna fecha común del par y de sus instrumentos "
                f"ejecutables es anterior o igual al final de la formación "
                f"({cut_dates.train_end.isoformat()}); se necesitan al menos "
                f"{format_int(cfg.min_train_obs)} observaciones en formación."
            ),
        )
        causes.append(no_train)
        out.validation = _report_with_execution(
            report,
            execution,
            warnings,
            n_train=0,
            min_train_obs=cfg.min_train_obs,
            insufficient_message=no_train.message,
            blocking=exec_blocking,
        )
        return _finish(out, causes, discards, warnings)
    if frozen_split is not None:
        check_frozen_split(frozen_split, prices.index)
        split = frozen_split
    elif cut_dates is not None:
        split = split_from_cut_dates(prices.index, cut_dates)
        check_frozen_split(split, prices.index)  # coherente por construcción (F39)
    else:
        split = compute_split(prices.index, cfg.split)
    out.split = split
    train = segment_slice(prices, split, Segment.TRAIN)
    short_train: str | None = None
    if len(train) < cfg.min_train_obs:
        short_train = (
            f"Datos insuficientes: la muestra de formación ({split.train_start} a "
            f"{split.train_end}) tiene {format_int(len(train))} observaciones comunes; se "
            f"necesitan al menos {format_int(cfg.min_train_obs)}."
        )
        causes.append(
            Cause(
                code="DATOS_INSUFICIENTES", status=PairStatus.INSUFFICIENT_DATA, message=short_train
            )
        )
    out.validation = _report_with_execution(
        report,
        execution,
        warnings,
        n_train=len(train),
        min_train_obs=cfg.min_train_obs,
        insufficient_message=short_train,
        blocking=exec_blocking,
    )
    if any(c.status == PairStatus.INSUFFICIENT_DATA for c in causes):
        return _finish(out, causes, discards, warnings)
    exec_names = {
        "a": execution.symbols[0] or sym_a,
        "b": execution.symbols[1] or sym_b,
    }
    discards.extend(_non_positive_exec_discards(execution.prices, split, exec_names))

    # 3–5. Pruebas, spread y OU (solo formación para estimar).
    try:
        _statistics(
            out,
            cfg,
            prices,
            train,
            causes,
            discards,
            warnings,
            family=family,
            family_from_config=family_from_config,
            integration_cache=integration_cache,
            defer_ou_stability=defer_ou_stability,
        )
    except (DataError, AnalysisBlocked) as exc:
        causes.append(
            Cause(
                code="CALCULO_NO_POSIBLE",
                status=PairStatus.INSUFFICIENT_DATA,
                message=f"No se pudo completar el análisis con estos datos: {exc.message}",
            )
        )
    return _finish(out, causes, discards, warnings)


def _statistics(
    out: PairAnalysis,
    cfg: AnalysisConfig,
    prices: pd.DataFrame,
    train: pd.DataFrame,
    causes: list[Cause],
    discards: list[Cause],
    warnings: list[str],
    *,
    family: list[float] | None,
    family_from_config: bool,
    integration_cache: IntegrationCache | None,
    defer_ou_stability: bool,
) -> None:
    sym = {"a": out.symbol_a, "b": out.symbol_b}
    f_train = {leg: transform(train[leg].rename(sym[leg]), cfg.spread_type) for leg in ("a", "b")}

    # Integración de cada serie (decisión E2), con la caché por activo si se pasa (H11).
    for leg in ("a", "b"):
        if integration_cache is None:
            res = integration_tests(
                f_train[leg], sym[leg], alpha=cfg.alpha_level, maxlag=cfg.maxlag
            )
        else:
            res = integration_cache.integration(
                f_train[leg],
                sym[leg],
                spread_type=cfg.spread_type,
                alpha=cfg.alpha_level,
                maxlag=cfg.maxlag,
            )
        out.integration[sym[leg]] = res
        if res.classification != "compatible_I1":
            causes.append(_integration_cause(res, out.sample))

    # Engle–Granger en ambas direcciones + FDR + dirección (decisiones E3 y E4).
    results = engle_granger_both(f_train["a"], f_train["b"], sym["a"], sym["b"], maxlag=cfg.maxlag)
    if family is not None:
        _check_family(results, family, from_config=family_from_config)
    decision = eg_decision(
        results,
        alpha_level=cfg.alpha_level,
        fdr_q=cfg.fdr_q,
        fdr_method=cfg.fdr_method,
        override=cfg.direction,
        family_pvalues=family,
    )
    out.eg, out.eg_decision = results, decision
    out.eg_p_adjusted = dict(decision.p_adjusted)
    out.chosen_direction = decision.direction
    out.direction_was_auto = decision.direction_was_auto
    evidence_cause = _evidence_cause(decision, results, out.sample)
    if evidence_cause.status != PairStatus.EVIDENCE:
        causes.append(evidence_cause)
    for res in results.values():
        if res.warning:
            warnings.append(res.warning)

    dep, indep = ("a", "b") if decision.direction == Direction.A_ON_B else ("b", "a")
    chosen = results[decision.direction]
    collinear = not math.isfinite(chosen.statistic)
    out.stability = rolling_eg_stability(
        f_train[dep],
        f_train[indep],
        direction=decision.direction,
        dependent=chosen.dependent,
        independent=chosen.independent,
        window=cfg.stability_window,
        step=cfg.stability_step,
        alpha_level=cfg.alpha_level,
        max_fail_frac=cfg.max_fail_frac,
        maxlag=cfg.maxlag,
    )
    causes.extend(_stability_causes(out.stability))

    # Spread con α y β de formación, aplicado a toda la muestra (sección 5).
    hedge = fit_hedge_ratio(
        train[dep], train[indep], cfg.spread_type, chosen.dependent, chosen.independent
    )
    out.hedge = hedge
    warnings.extend(hedge.warnings)
    spread = compute_spread(prices[dep], prices[indep], hedge)
    out.spread = spread
    spread_train = segment_slice(spread, out.split, Segment.TRAIN)

    # OU con formación (sección 6). El spread es el RESIDUO de la regresión de cointegración
    # estimada con estos datos: la prueba ADF es la de Engle–Granger en esta dirección (O7).
    assert out.calendar is not None
    time_unit = time_unit_label(out.calendar)
    if collinear:
        out.ou = OUFit(
            status=OUStatus.INSUFFICIENT,
            valid=False,
            nobs=max(len(spread_train) - 1, 0),
            time_unit=time_unit,
            df_alpha=cfg.alpha_level,
            df_estimated_residual=True,
            message=COLLINEAR_OU_MESSAGE,
        )
        discards.append(
            Cause(
                code="SERIES_COLINEALES",
                status=None,
                message=f"{COLLINEAR_OU_MESSAGE} {STRATEGY_BLOCKED_NOTE}",
            )
        )
    else:
        scale = float(np.std(f_train[dep].to_numpy(dtype=float)))
        scale_arg = scale if math.isfinite(scale) and scale > 0 else None
        ou = fit_ou(
            spread_train,
            time_unit=time_unit,
            half_life_max=cfg.half_life_max,
            half_life_min=cfg.half_life_min,
            unit_root_alpha=cfg.alpha_level,
            estimated_residual=True,  # = paso interno de coint en esta dirección (O7)
            maxlag=cfg.maxlag,
            scale=scale_arg,
        )
        out.ou = ou
        warnings.extend(ou.warnings)
        discards.extend(_ou_discards(ou, cfg))
        if ou.valid:
            out.zscore = zscore(spread, ou)
            out.forecasts = forecast(
                ou, float(spread_train.iloc[-1]), cfg.forecast_horizons, cfg.forecast_level
            )
            out.residuals = residual_diagnostics(spread_train, ou)
            if out.residuals.autocorrelation_detected:
                warnings.append(out.residuals.message)
            out._ou_scale = scale_arg
            if defer_ou_stability:
                out._ou_stability_deferred = True  # ``complete_ou_stability`` la calcula después
            else:
                out.ou_stability = _ou_stability(out, spread_train)
            warnings.extend([PARAMETER_UNCERTAINTY_NOTE, MU_REFERENCE_NOTE])

    # Filtro exploratorio de correlación (opcional; nunca es una prueba de cointegración).
    out.correlation_train = _train_correlation(train)
    if cfg.correlation_filter and (
        out.correlation_train is None or out.correlation_train < cfg.correlation_min
    ):
        corr_txt = (
            "no se pudo calcular (hay precios ≤ 0)"
            if out.correlation_train is None
            else f"es {_fmt(out.correlation_train, 2)}"
        )
        discards.append(
            Cause(
                code="FILTRO_CORRELACION",
                status=None,
                message=(
                    f"La correlación de los rendimientos logarítmicos {SAMPLE_IN[out.sample]} "
                    f"{corr_txt}, por "
                    f"debajo del mínimo de {_fmt(cfg.correlation_min, 2)} del filtro exploratorio "
                    "activado. La correlación no es una prueba de cointegración: este filtro solo "
                    "acota la búsqueda."
                ),
            )
        )


def _ou_stability(out: PairAnalysis, spread_train: pd.Series) -> OUStability:
    """Estabilidad del OU por ventanas (E8) con los argumentos de ``analyze_pair``."""
    cfg = out.config
    assert out.calendar is not None
    return rolling_ou_stability(
        spread_train,
        cfg.stability_window,
        cfg.stability_step,
        time_unit=time_unit_label(out.calendar),
        unit_root_alpha=cfg.alpha_level,
        maxlag=cfg.maxlag,
        scale=out._ou_scale,
    )


def complete_ou_stability(analysis: PairAnalysis) -> OUStability | None:
    """Calcula la estabilidad del OU aplazada con ``defer_ou_stability=True`` (decisión H11).

    Usa exactamente los argumentos de ``analyze_pair`` (spread de formación con α y β fijos,
    ventana, paso, unidad de tiempo, α, rezagos y escala), así que el resultado es el mismo que
    sin aplazarla. Modifica ``analysis.ou_stability`` y lo devuelve; si no estaba aplazada,
    devuelve el valor que ya tenía (None si el OU no es válido)."""
    if not analysis._ou_stability_deferred:
        return analysis.ou_stability
    assert analysis.spread is not None and analysis.split is not None
    spread_train = segment_slice(analysis.spread, analysis.split, Segment.TRAIN)
    analysis.ou_stability = _ou_stability(analysis, spread_train)
    analysis._ou_stability_deferred = False
    return analysis.ou_stability


def _finish(
    out: PairAnalysis, causes: list[Cause], discards: list[Cause], warnings: list[str]
) -> PairAnalysis:
    # Listas crudas para ``apply_evidence_family`` (H2): sin la causa de evidencia, que es lo
    # único que depende de la familia, y con los avisos antes del banner.
    out._status_causes = [
        c for c in causes if c.status is not None and c.code not in EVIDENCE_CAUSE_CODES
    ]
    out._discards = list(discards)
    out._warnings_base = list(warnings)
    status_causes = _by_precedence([c for c in causes if c.status is not None])
    out.status = resolve_status(status_causes)
    if out.status == PairStatus.EVIDENCE and out.eg_decision is not None:
        out.causes = [_evidence_cause(out.eg_decision, out.eg, out.sample)]
    else:
        out.causes = status_causes
    out.discard_reasons = [
        *[c for c in out.causes if c.status != PairStatus.EVIDENCE],
        *discards,
    ]
    blocks_simulation = any(d.code in STRATEGY_BLOCKING_CODES for d in discards)
    out.strategy_allowed = (
        out.status != PairStatus.INSUFFICIENT_DATA
        and out.ou is not None
        and out.ou.valid
        and not blocks_simulation
    )
    # Solo ilustrativo si el par no es ✅ o si el panel «¿Por qué se descartó?» tiene alguna
    # razón (p. ej. vida media fuera de [1, 126]): el banner cita los motivos.
    reasons: list[str] = []
    if out.status != PairStatus.EVIDENCE:
        reasons.append(f"Estado del par: {STATUS_LABELS[out.status]}.")
    reasons.extend(d.message for d in discards)
    out.illustrative_reasons = _dedupe(reasons)
    out.illustrative_only = bool(out.illustrative_reasons)
    banner = out.illustrative_banner
    if out.strategy_allowed and banner is not None:
        warnings.append(banner)
    out.warnings = _dedupe(warnings)
    return out


def add_discard_reasons(analysis: PairAnalysis, causes: Iterable[Cause]) -> None:
    """Añade razones de descarte calculadas DESPUÉS de ``analyze_pair`` (p. ej. por el runner:
    costes que superan el PnL bruto en validación, un segmento que no se pudo simular).

    Mantiene la decisión O5: toda razón del panel «¿Por qué se descartó?» hace el resultado
    solo ilustrativo, así que se actualizan ``illustrative_reasons``, ``illustrative_only`` y
    el banner de ``warnings``. No cambia el estado ni ``strategy_allowed``.
    """
    new = list(causes)
    if not new:
        return
    analysis._late_discards.extend(new)
    old_banner = analysis.illustrative_banner
    analysis.discard_reasons.extend(new)
    analysis.illustrative_reasons = _dedupe(
        [*analysis.illustrative_reasons, *(c.message for c in new)]
    )
    analysis.illustrative_only = True
    warnings = [w for w in analysis.warnings if w != old_banner]
    banner = analysis.illustrative_banner
    if analysis.strategy_allowed and banner is not None:
        warnings.append(banner)
    analysis.warnings = _dedupe(warnings)


def apply_evidence_family(analysis: PairAnalysis, family_pvalues: Sequence[float]) -> PairAnalysis:
    """Re-decide la evidencia de un par ya analizado con otra familia de p-values (decisión H2).

    ``family_pvalues``: p sin ajustar de toda la familia, con los de este par en las posiciones
    0 y 1 (orden [A sobre B, B sobre A]; ver ``mrlab.stats.multitest.family_order``). Devuelve un
    ``PairAnalysis`` NUEVO (no modifica el recibido) igual, campo a campo, al de
    ``analyze_pair(…, family_pvalues=family_pvalues)``: solo cambian ``eg_decision``,
    ``eg_p_adjusted``, la causa de evidencia y, aguas abajo, ``status``, ``causes``,
    ``discard_reasons``, ``illustrative_*``, ``strategy_allowed`` (no cambia: depende del OU y
    de los descartes) y el banner de ``warnings``. La dirección (p sin ajustar; BH es monótono) y
    el OU (O7 usa el p sin ajustar) no cambian. Un par ⛔ con Engle–Granger calculado sigue ⛔
    (precedencia E6) y solo actualiza su ``eg_decision``. Las razones añadidas con
    ``add_discard_reasons`` se conservan. ``analysis.config`` no cambia.

    Sin Engle–Granger (⛔ antes de las pruebas) o con una familia que no empieza por los p-values
    de este par → ConfigError ``FAMILIA_FDR_NO_COINCIDE``.
    """
    if analysis.eg_decision is None or set(analysis.eg) != set(DIRECTION_ORDER):
        raise ConfigError(
            f"El par {analysis.symbol_a}/{analysis.symbol_b} no tiene Engle–Granger calculado "
            "en las dos direcciones (quedó ⛔ antes de las pruebas): no puede entrar en una "
            "familia de la corrección por pruebas múltiples.",
            code="FAMILIA_FDR_NO_COINCIDE",
            details={"campo": "family_pvalues"},
        )
    cfg = analysis.config
    family = [float(p) for p in family_pvalues]
    _check_family(analysis.eg, family, from_config=False)
    decision = eg_decision(
        analysis.eg,
        alpha_level=cfg.alpha_level,
        fdr_q=cfg.fdr_q,
        fdr_method=cfg.fdr_method,
        override=cfg.direction,
        family_pvalues=family,
    )
    # La dirección se elige con el p sin ajustar: la familia nunca la cambia.
    assert decision.direction == analysis.chosen_direction
    out = dc_replace(
        analysis,
        eg_decision=decision,
        eg_p_adjusted=dict(decision.p_adjusted),
        direction_was_auto=decision.direction_was_auto,
        _late_discards=[],
    )
    causes = list(analysis._status_causes)
    evidence = _evidence_cause(decision, analysis.eg, analysis.sample)
    if evidence.status != PairStatus.EVIDENCE:
        causes.append(evidence)
    _finish(out, causes, list(analysis._discards), list(analysis._warnings_base))
    if analysis._late_discards:
        add_discard_reasons(out, analysis._late_discards)
    return out
