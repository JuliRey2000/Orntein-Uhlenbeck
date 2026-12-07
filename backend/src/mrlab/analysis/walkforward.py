"""Avance por ventanas (walk-forward 504/126/126; sección B del diseño de la fase 4).

CONTRATO ``run_walkforward(config, data, studies, report=None)``:
- ``check_walkforward_config(config)`` primero (no depende de los datos; la API la llama antes de
  crear el trabajo): ``include_test`` → ``PRUEBA_SOLO_EN_ESTUDIO``; recalibración de β →
  ``RECALIBRACION_NO_DISPONIBLE_EN_AVANCE``; ``min_train_obs`` o ``stability_window`` > 504 →
  ``CONFIGURACION_ANALISIS_INVALIDA`` (decisiones H13 y H14).
- Periodo (H13, H27): se cargan A, B y los ejecutables (instantáneas fijadas, como ``run_pair``);
  ``pair_final_index`` da las fechas del par sin analizar la muestra completa; la división es
  ``config.frozen_split`` (verificada con ``check_frozen_split``) o ``compute_split`` (la misma
  que daría ``run_pair``). Rango = [primera fecha, final de la validación], o todas las fechas si
  la división no tiene prueba. Guarda F25: un estudio con la prueba pendiente que reserve fechas
  del rango → ``PERIODO_DE_PRUEBA_RESERVADO``. Cada serie se corta en el final del rango: ningún
  precio posterior llega al avance.
- Ventanas ancladas al final (``window_plan``): E = ``WF_ESTIMATION_OBS`` = 504 de estimación,
  V = ``WF_EVALUATION_OBS`` = 126 de evaluación, paso V, sin solapes; las r = (n − E) mod V
  observaciones más antiguas no se usan (se informa). n < E + V → ``VENTANAS_INSUFICIENTES``.
  E y V son fijos: ninguna función pública del avance los recibe de la petición.
- Cada ventana (H14): ``analyze_pair`` con m = 2 (``fdr_family = None``) SOLO sobre las E fechas
  de estimación (``cut_dates`` con formación = estimación y validación vacía); opera si
  ``strategy_allowed`` (un estado ⚠️ no bloquea, O5: la ventana queda «ilustrativa»). El z del
  tramo de evaluación sale de ``out_of_sample_zscore`` con α, β, μ y σ_eq ya estimados; el motor
  recibe ``backtest_input(…, segment=VALIDATION)`` ajustada con
  ``dataclasses.replace(inp, segment=None, close_at_end=True)`` (H15, H34). Un ``LabError`` al
  calcular el spread o al simular deja la ventana ``SIMULACION_NO_POSIBLE`` con PnL 0 y su
  estimación sin cambios.
- Agregado (H16, H30): cada ventana empieza sin posición y con el capital inicial C₀; el diario
  agregado concatena los tramos (los no operados aportan V días planos) con las columnas
  ``ventana``, ``dependiente`` e ``independiente``; capital aditivo C₀ + Σ PnL neto; métricas con
  ``aggregate_metrics`` (rendimiento diario = PnL neto / C₀).

Precisiones de la implementación:
- ``dependiente``/``independiente`` son los símbolos de ANÁLISIS de la dirección de la ventana
  (``HedgeFit.dependent``/``independent``; las piernas ejecutables siguen en ``pierna_y`` y
  ``pierna_x`` de las operaciones). Sin dirección (ventana ⛔ antes de Engle–Granger y dirección
  automática) quedan vacíos, igual que ``precio_y``/``precio_x`` de sus días planos.
- Ventana: las series de análisis y los ejecutables se recortan EXACTAMENTE a las fechas de su
  estimación; los precios del tramo de evaluación salen de las series limpias (``clean_series``),
  nunca se rellenan.
- Diario agregado: ``trade_id`` global = desplazamiento + id local, y el texto «operación N» de
  los eventos se renumera con el id global. ``realized_cum`` se desplaza con lo realizado en las
  ventanas anteriores. ``apalancamiento`` y las exposiciones son las de cada ventana. Columnas
  extra: ``drawdown`` (en moneda, ≤ 0) y ``drawdown_capital`` (fracción de C₀).
- Las ventanas sin operar llevan en el primer día de su tramo el evento «Tramo de evaluación k
  sin operar: …» (texto, sin tipo de evento nuevo).
- Avisos de cada tramo: solo los del motor (con ``segment=None`` no hay aviso de formación) y, con
  el z móvil, ``ROLLING_Z_TRAMO_NOTE``. Las causas de la ventana van en sus campos propios.
- Notas del avance (``WalkForwardRun.notes``): rango, potencia con E = 504 (B.5), reutilización de
  la selección, observaciones sin usar, z móvil, familia del ranking no aplicada en las ventanas,
  datos sintéticos y las notas de procedencia (``provenance_notes``, sin la nota de familia).
- ``progreso``: «Ventana k de K: estimación AAAA-MM-DD…AAAA-MM-DD.» antes de cada ventana.
"""

from __future__ import annotations

import dataclasses
import math
import re
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field
from datetime import date

import numpy as np
import pandas as pd
from pydantic import BaseModel, Field

from mrlab.analysis.pair_pipeline import (
    STATUS_LABELS,
    STRATEGY_BLOCKING_CODES,
    SYNTHETIC_WARNING,
    AnalysisConfig,
    Cause,
    PairAnalysis,
    PairStatus,
    analyze_pair,
    pair_final_index,
)
from mrlab.analysis.runner import SERIES_ROLES, backtest_input, load_ref, provenance_notes
from mrlab.backtest.engine import DAILY_COLUMNS, BacktestResult, Event, Trade, run_backtest
from mrlab.backtest.metrics import (
    COST_TYPE_KEYS,
    INSUFFICIENT_SAMPLE_WARNING,
    MIN_TRADES_WARNING,
    Metrics,
    sharpe_ratio,
)
from mrlab.backtest.split import CutDates, SampleSplit, check_frozen_split, compute_split
from mrlab.data.calendar import calendar_type, periods_per_year
from mrlab.data.service import DataService
from mrlab.data.validation import clean_series, format_int
from mrlab.domain.errors import ConfigError, LabError
from mrlab.domain.models import CalendarType, DataOrigin, PriceSeries, Segment
from mrlab.model.ou import rolling_zscore, zscore
from mrlab.model.spread import compute_spread
from mrlab.reporting.run_config import PairSpec, RunConfig, SeriesRef, config_hash, git_version
from mrlab.stats.cointegration import Direction
from mrlab.strategy.state_machine import ExitReason, PositionState
from mrlab.studies import StudyStore, pair_key

#: Observaciones de cada ventana de estimación (fijo en la v1, §8.3; decisión H13).
WF_ESTIMATION_OBS = 504
#: Observaciones de cada tramo de evaluación (fijo en la v1); el paso entre ventanas es el mismo.
WF_EVALUATION_OBS = 126
#: Paso entre ventanas consecutivas (= V: tramos de evaluación contiguos y sin solapes).
WF_STEP = WF_EVALUATION_OBS

#: Valor de ``kind`` del resultado del trabajo (decisión H12).
WALKFORWARD_KIND = "avance_por_ventanas"

WINDOW_COLUMN = "ventana"
DEPENDENT_COLUMN = "dependiente"
INDEPENDENT_COLUMN = "independiente"
#: Columnas que el avance añade al diario y a las operaciones de cada tramo (H16).
WINDOW_DAILY_COLUMNS = (WINDOW_COLUMN, DEPENDENT_COLUMN, INDEPENDENT_COLUMN)
#: Columnas extra del diario agregado (solo JSON): drawdown en moneda y en fracción de C₀.
AGGREGATE_EXTRA_COLUMNS = ("drawdown", "drawdown_capital")

NOT_TRADED_SIMULATION = "SIMULACION_NO_POSIBLE"

RANGE_NOTE = (
    "Las ventanas recorren solo formación y validación; el periodo de prueba sigue reservado."
)
RANGE_NOTE_NO_TEST = (
    "La división de esta configuración no reserva periodo de prueba (fracción de prueba 0): las "
    "ventanas recorren todos los datos cargados."
)
POWER_NOTE = (
    "Cada ventana estima con {e} observaciones, frente a {n_train} de la formación completa: la "
    "prueba de Engle–Granger (y la regla de validez del OU, 0 < b < 1 y la ADF rechaza, que usa "
    "esa misma prueba) tiene menos potencia. Más ventanas de un par cointegrado de verdad "
    "saldrán «sin operar», y esto no prueba que la relación se haya roto."
)
#: Variante de la nota de potencia cuando la formación completa no tiene más observaciones que
#: la ventana (revisión de la fase 4, ronda 2, H68): entonces la ventana no pierde potencia
#: frente a ella, pero 504 observaciones siguen sin garantizar que se detecte la relación.
POWER_NOTE_NOT_SMALLER = (
    "Cada ventana estima con {e} observaciones, {cmp} las {n_train} de la formación completa: "
    "frente a ella no pierde potencia. Aun así, con {e} observaciones la prueba de "
    "Engle–Granger (y la regla de validez del OU, 0 < b < 1 y la ADF rechaza, que usa esa misma "
    "prueba) puede no detectar una relación real: una ventana «sin operar» no prueba que la "
    "relación se haya roto."
)


def power_note(n_train: int, e: int = WF_ESTIMATION_OBS) -> str:
    """Nota obligatoria de potencia (B.5): «menos potencia» solo si la formación completa tiene
    más observaciones que la ventana de estimación; si no, ``POWER_NOTE_NOT_SMALLER``."""
    if n_train > e:
        return POWER_NOTE.format(e=format_int(e), n_train=format_int(n_train))
    return POWER_NOTE_NOT_SMALLER.format(
        e=format_int(e),
        n_train=format_int(n_train),
        cmp="tantas como" if n_train == e else "más que",
    )


SELECTION_REUSE_NOTE = (
    "Si elegiste este par (o sus umbrales) mirando estos mismos datos, el avance no lo corrige: "
    "evalúa la re-estimación de α, β y el OU con reglas fijas, no el proceso completo de "
    "selección."
)
UNUSED_NOTE = (
    "Las {r} observaciones más antiguas del rango ({start} a {end}) no se usan: las ventanas se "
    "anclan al final del rango para cubrir las fechas más recientes."
)
#: La misma nota con una sola observación sin usar.
UNUSED_NOTE_ONE = (
    "La observación más antigua del rango ({start}) no se usa: las ventanas se anclan al final "
    "del rango para cubrir las fechas más recientes."
)
#: Aviso del z móvil en los tramos (sin «formación»: el tramo no es la formación, H34).
ROLLING_Z_TRAMO_NOTE = (
    "Este tramo usa el z MÓVIL (media y desviación de las {window} observaciones anteriores, con "
    "α y β fijos de la ventana): es solo una comparación pedagógica. El z de referencia usa μ y "
    "σ_eq fijos de cada ventana de estimación."
)
FAMILY_WINDOWS_NOTE = (
    "La configuración trae la familia de un ranking de {n_pairs} pares, pero cada ventana del "
    "avance decide su estado con la familia propia del par (m = 2): son otras muestras, con otros "
    "p-values."
)
AGGREGATE_SHARPE_CONVENTION = (
    "rf = 0; anualizado con {ppy} ({basis}); rendimientos diarios = PnL neto / capital inicial "
    "fijo, sin capitalizar, incluidos los días sin posición"
)

#: Ayuda de una línea de cada métrica del agregado (H30).
AGGREGATE_METRIC_HELP: dict[str, str] = {
    "initial_capital": "Capital inicial con que empieza cada ventana (C₀).",
    "final_equity": "C₀ + suma del PnL neto de todas las ventanas (curva aditiva, sin reinvertir).",
    "net_pnl": "Suma del PnL neto de todas las ventanas.",
    "gross_pnl": "Suma del PnL bruto (antes de costes) de todas las ventanas.",
    "total_costs": "Suma de comisiones, slippage, préstamo de cortos y financiación.",
    "costs_by_type": "Costes desglosados: comisión, slippage, préstamo de cortos y financiación.",
    "costs_pct_of_gross": "Costes / PnL bruto; no aplica si el PnL bruto es ≤ 0.",
    "total_return": "Suma del PnL neto / C₀ (sin capitalizar).",
    "annualized_return": (
        "Media del rendimiento diario (PnL neto / C₀) × periodos por año: aritmético, sin "
        "capitalizar."
    ),
    "volatility": "Desviación típica del rendimiento diario (PnL neto / C₀) × √periodos por año.",
    "sharpe": "Media / desviación del rendimiento diario (PnL neto / C₀) × √periodos por año.",
    "sharpe_convention": "Convención del Sharpe del agregado: capital inicial fijo, sin capitalizar.",
    "periods_per_year": "Observaciones por año para anualizar: 252 (acciones, ETF, mixtos) o 365.",
    "max_drawdown_amount": "Mayor caída de la curva aditiva desde un máximo previo, en moneda.",
    "max_drawdown_capital": "Esa misma caída como fracción de C₀.",
    "max_drawdown_duration": "Observaciones desde el máximo previo hasta recuperarlo (o el final).",
    "max_drawdown_start": "Fecha del máximo previo a la peor caída.",
    "max_drawdown_end": "Fecha en que se recuperó el máximo, o el último día si no se recuperó.",
    "max_drawdown_recovered": "Indica si la curva aditiva volvió a su máximo previo.",
    "n_observations": "Días de todos los tramos de evaluación (incluidos los no operados).",
    "n_trades": "Operaciones cerradas en todos los tramos.",
    "n_open_at_end": "Operaciones abiertas al final de un tramo (siempre 0: el tramo cierra todo).",
    "win_rate": "Fracción de operaciones cerradas con PnL neto positivo.",
    "avg_win": "PnL neto medio de las operaciones cerradas con resultado positivo.",
    "avg_loss": "PnL neto medio de las operaciones cerradas con resultado negativo (valor negativo).",
    "profit_factor": "Suma de ganancias / suma de pérdidas; no definido si no hubo pérdidas.",
    "avg_holding_bars": "Duración media de las operaciones cerradas, en observaciones.",
    "turnover": "Nocional total operado / C₀.",
    "turnover_annual": "Rotación expresada por año.",
    "avg_gross_exposure": "Exposición bruta media diaria / C₀, incluidos los días sin posición.",
    "max_leverage_used": "Mayor apalancamiento observado al cierre dentro de alguna ventana.",
    "realized_pnl": "PnL neto de las operaciones cerradas de todas las ventanas.",
    "unrealized_pnl": "PnL no realizado al final (0: cada tramo cierra su posición).",
    "warnings": "Avisos sobre la fiabilidad de las métricas (p. ej. pocas operaciones).",
}

_TRADE_REF = re.compile(r"\b([Oo]peración) (\d+)\b")

Report = Callable[[float, str], None]


# --------------------------------------------------------------------------- plan de ventanas


@dataclass(frozen=True)
class WindowSpan:
    """Posiciones [inicio, fin) de una ventana sobre el índice del rango."""

    k: int
    estimation: tuple[int, int]
    evaluation: tuple[int, int]


@dataclass(frozen=True)
class WindowPlan:
    n: int
    n_windows: int
    n_unused: int  # r: observaciones más antiguas sin usar
    estimation_obs: int
    evaluation_obs: int
    step: int
    windows: tuple[WindowSpan, ...]


def window_plan(
    n: int,
    E: int = WF_ESTIMATION_OBS,  # noqa: N803 (nombres del diseño: E y V)
    V: int = WF_EVALUATION_OBS,  # noqa: N803
    *,
    period: str = "en formación + validación",
) -> WindowPlan:
    """Ventanas ancladas al final: n_ventanas = ⌊(n − E)/V⌋, r = (n − E) mod V; la ventana k estima con
    [r + (k−1)V, r + (k−1)V + E) y evalúa [r + (k−1)V + E, r + kV + E). n < E + V →
    ``ConfigError`` ``VENTANAS_INSUFICIENTES``."""
    if E < 1 or V < 1:
        raise ConfigError(
            "Las ventanas del avance deben tener al menos una observación.",
            code="VENTANAS_INSUFICIENTES",
            details={"estimacion": E, "evaluacion": V},
        )
    if n < E + V:
        raise ConfigError(
            f"No hay datos suficientes para el avance por ventanas: hay {format_int(n)} "
            f"observaciones {period}; el avance necesita al menos {format_int(E)} + "
            f"{format_int(V)} = {format_int(E + V)}.",
            code="VENTANAS_INSUFICIENTES",
            details={"n_obs": n, "estimacion": E, "evaluacion": V, "minimo": E + V},
        )
    k_total, r = divmod(n - E, V)
    windows = tuple(
        WindowSpan(
            k=k,
            estimation=(r + (k - 1) * V, r + (k - 1) * V + E),
            evaluation=(r + (k - 1) * V + E, r + k * V + E),
        )
        for k in range(1, k_total + 1)
    )
    return WindowPlan(
        n=n,
        n_windows=k_total,
        n_unused=r,
        estimation_obs=E,
        evaluation_obs=V,
        step=V,
        windows=windows,
    )


# --------------------------------------------------------------------------- configuración


def check_walkforward_config(config: RunConfig) -> None:
    """Errores que no dependen de los datos (400 síncronos en la API, B.1 y B.6)."""
    if config.include_test:
        raise ConfigError(
            "El avance por ventanas no ejecuta el periodo de prueba (include_test debe ser "
            "false). La prueba fuera de muestra se ejecuta una sola vez y con la configuración "
            "congelada, dentro de un estudio: crea uno con POST /api/studies y ejecútala con "
            "POST /api/studies/{id}/test.",
            code="PRUEBA_SOLO_EN_ESTUDIO",
            details={"include_test": True, "ruta_estudios": "/api/studies"},
        )
    if config.strategy.beta_recalibration is not None:
        raise ConfigError(
            "El avance por ventanas ya re-estima α y β en cada ventana; desactiva la "
            "recalibración de β para usarlo.",
            code="RECALIBRACION_NO_DISPONIBLE_EN_AVANCE",
            details={"campo": "strategy.beta_recalibration"},
        )
    analysis = config.analysis
    if analysis.min_train_obs > WF_ESTIMATION_OBS or analysis.stability_window > WF_ESTIMATION_OBS:
        raise ConfigError(
            f"Cada ventana del avance estima con {WF_ESTIMATION_OBS} observaciones: el mínimo de "
            f"formación ({analysis.min_train_obs}) y la ventana de estabilidad "
            f"({analysis.stability_window}) no pueden superarlo. Con estos valores todas las "
            "ventanas saldrían ⛔ o sin estabilidad.",
            code="CONFIGURACION_ANALISIS_INVALIDA",
            details={
                "campos": [
                    name
                    for name, value in (
                        ("analysis.min_train_obs", analysis.min_train_obs),
                        ("analysis.stability_window", analysis.stability_window),
                    )
                    if value > WF_ESTIMATION_OBS
                ],
                "min_train_obs": analysis.min_train_obs,
                "stability_window": analysis.stability_window,
                "observaciones_estimacion": WF_ESTIMATION_OBS,
            },
        )


# --------------------------------------------------------------------------- z fuera de muestra


def _legs(direction: Direction | None) -> tuple[str, str] | None:
    if direction is None:
        return None
    return ("a", "b") if direction == Direction.A_ON_B else ("b", "a")


def out_of_sample_zscore(
    aw: PairAnalysis,
    prices_eval: pd.DataFrame,
    *,
    zscore_mode: str = "fijo",
    rolling_window: int = 63,
) -> pd.Series:
    """z del tramo de evaluación con los parámetros YA estimados en la ventana (H14).

    ``prices_eval``: precios de ANÁLISIS del tramo (columnas "a", "b"). X_t = f(y_t) − α_w −
    β_w·f(x_t) con la dirección de la ventana; modo «fijo»: z_t = (X_t − μ_w)/σ_eq,w; modo
    «movil»: ``rolling_zscore`` sobre el spread de estimación seguido del de evaluación (α_w y
    β_w fijos; ventana hacia atrás) y solo la parte de la evaluación. Un precio ≤ 0 con spread
    logarítmico lanza ``AnalysisBlocked`` (``SPREAD_LOG_BLOQUEADO``)."""
    if aw.hedge is None or aw.ou is None or not aw.ou.valid or aw.spread is None:
        raise ConfigError(
            "El z del tramo de evaluación necesita una ventana con α, β y un OU válido.",
            code="MODELO_NO_VALIDO",
        )
    legs = _legs(aw.chosen_direction)
    assert legs is not None
    symbols = {"a": aw.symbol_a, "b": aw.symbol_b}
    dep, indep = legs
    spread = compute_spread(
        prices_eval[dep].rename(symbols[dep]), prices_eval[indep].rename(symbols[indep]), aw.hedge
    )
    if zscore_mode == "movil":
        joined = pd.concat([aw.spread.astype(float), spread.astype(float)])
        return rolling_zscore(joined, rolling_window).iloc[len(aw.spread) :]
    return zscore(spread, aw.ou)


# --------------------------------------------------------------------------- resultados


class WalkForwardRange(BaseModel):
    """Rango del avance: formación + validación (o todos los datos sin prueba)."""

    start: date = Field(description="Primera fecha del rango mostrado")
    end: date = Field(description="Última fecha del rango (final de la validación)")
    n_obs: int = Field(description="Observaciones comunes del par en el rango")
    n_unused_start: int = Field(description="Observaciones más antiguas sin usar (r)")
    unused_start: date | None = Field(None, description="Primera fecha sin usar (null si r = 0)")
    unused_end: date | None = Field(None, description="Última fecha sin usar (null si r = 0)")


class AggregateMetrics(BaseModel):
    """Métricas del agregado del avance (H30): capital inicial fijo, curva aditiva."""

    initial_capital: float = Field(description=AGGREGATE_METRIC_HELP["initial_capital"])
    final_equity: float = Field(description=AGGREGATE_METRIC_HELP["final_equity"])
    net_pnl: float = Field(description=AGGREGATE_METRIC_HELP["net_pnl"])
    gross_pnl: float = Field(description=AGGREGATE_METRIC_HELP["gross_pnl"])
    total_costs: float = Field(description=AGGREGATE_METRIC_HELP["total_costs"])
    costs_by_type: dict[str, float] = Field(description=AGGREGATE_METRIC_HELP["costs_by_type"])
    costs_pct_of_gross: float | None = Field(
        description=AGGREGATE_METRIC_HELP["costs_pct_of_gross"]
    )
    total_return: float = Field(description=AGGREGATE_METRIC_HELP["total_return"])
    annualized_return: float | None = Field(description=AGGREGATE_METRIC_HELP["annualized_return"])
    volatility: float | None = Field(description=AGGREGATE_METRIC_HELP["volatility"])
    sharpe: float | None = Field(description=AGGREGATE_METRIC_HELP["sharpe"])
    sharpe_convention: str = Field(description=AGGREGATE_METRIC_HELP["sharpe_convention"])
    periods_per_year: int = Field(description=AGGREGATE_METRIC_HELP["periods_per_year"])
    max_drawdown_amount: float = Field(description=AGGREGATE_METRIC_HELP["max_drawdown_amount"])
    max_drawdown_capital: float = Field(description=AGGREGATE_METRIC_HELP["max_drawdown_capital"])
    max_drawdown_duration: int = Field(description=AGGREGATE_METRIC_HELP["max_drawdown_duration"])
    max_drawdown_start: date | None = Field(
        None, description=AGGREGATE_METRIC_HELP["max_drawdown_start"]
    )
    max_drawdown_end: date | None = Field(
        None, description=AGGREGATE_METRIC_HELP["max_drawdown_end"]
    )
    max_drawdown_recovered: bool | None = Field(
        None, description=AGGREGATE_METRIC_HELP["max_drawdown_recovered"]
    )
    n_observations: int = Field(description=AGGREGATE_METRIC_HELP["n_observations"])
    n_trades: int = Field(description=AGGREGATE_METRIC_HELP["n_trades"])
    n_open_at_end: int = Field(description=AGGREGATE_METRIC_HELP["n_open_at_end"])
    win_rate: float | None = Field(description=AGGREGATE_METRIC_HELP["win_rate"])
    avg_win: float | None = Field(description=AGGREGATE_METRIC_HELP["avg_win"])
    avg_loss: float | None = Field(description=AGGREGATE_METRIC_HELP["avg_loss"])
    profit_factor: float | None = Field(description=AGGREGATE_METRIC_HELP["profit_factor"])
    avg_holding_bars: float | None = Field(description=AGGREGATE_METRIC_HELP["avg_holding_bars"])
    turnover: float = Field(description=AGGREGATE_METRIC_HELP["turnover"])
    turnover_annual: float | None = Field(description=AGGREGATE_METRIC_HELP["turnover_annual"])
    avg_gross_exposure: float = Field(description=AGGREGATE_METRIC_HELP["avg_gross_exposure"])
    max_leverage_used: float = Field(description=AGGREGATE_METRIC_HELP["max_leverage_used"])
    realized_pnl: float = Field(description=AGGREGATE_METRIC_HELP["realized_pnl"])
    unrealized_pnl: float = Field(description=AGGREGATE_METRIC_HELP["unrealized_pnl"])
    warnings: list[str] = Field(default_factory=list, description=AGGREGATE_METRIC_HELP["warnings"])


class WalkForwardTrade(Trade):
    """Operación del agregado: id global y la ventana y los símbolos de su dirección (H16)."""

    ventana: int = Field(description="Ventana k a la que pertenece la operación")
    dependiente: str | None = Field(None, description="Símbolo dependiente (y) de la ventana")
    independiente: str | None = Field(None, description="Símbolo independiente (x) de la ventana")
    local_trade_id: int = Field(description="Número de la operación dentro de su tramo")


@dataclass
class WalkForwardWindow:
    """Una ventana: estimación (decisión) y tramo de evaluación k (simulación)."""

    k: int
    estimation_start: date
    estimation_end: date
    evaluation_start: date
    evaluation_end: date
    n_estimation: int
    n_evaluation: int
    direction: Direction | None
    dependent: str | None
    independent: str | None
    status: PairStatus
    causes: list[Cause]
    discard_reasons: list[Cause]
    illustrative: bool
    illustrative_reasons: list[str]
    traded: bool
    not_traded_code: str | None
    not_traded_reason: str | None
    eg_p_raw: float | None
    alpha: float | None
    beta: float | None
    ou_valid: bool
    lam: float | None  # λ, μ, σ_eq y vida media: None si el OU no es válido (§17)
    mu: float | None
    sigma_eq: float | None
    half_life: float | None
    metrics: Metrics | None
    n_trades: int
    n_end_of_window_exits: int
    gross_pnl: float
    total_costs: float
    net_pnl: float
    insufficient_sample: bool
    daily: pd.DataFrame = field(repr=False)
    backtest: BacktestResult | None = field(default=None, repr=False)
    warnings: list[str] = field(default_factory=list)
    simulation_error: str | None = None
    analysis: PairAnalysis | None = field(default=None, repr=False)

    @property
    def status_label(self) -> str:
        return STATUS_LABELS[self.status]


@dataclass
class WalkForwardAggregate:
    daily: pd.DataFrame
    trades: list[WalkForwardTrade]
    events: list[Event]
    metrics: AggregateMetrics
    gross_pnl: float
    total_costs: float
    net_pnl: float
    n_windows_traded: int
    n_windows_not_traded: int


@dataclass
class WalkForwardRun:
    """Resultado del avance por ventanas (lo que la API convierte en ``WalkForwardResult``)."""

    config: RunConfig
    split: SampleSplit
    range: WalkForwardRange
    windows: list[WalkForwardWindow]
    aggregate: WalkForwardAggregate
    notes: list[str]
    is_synthetic: bool
    series: dict[str, PriceSeries]  # por rol, cortadas en el final del rango
    calendar: CalendarType
    periods_per_year: int
    symbol_a: str
    symbol_b: str
    estimation_obs: int = WF_ESTIMATION_OBS
    evaluation_obs: int = WF_EVALUATION_OBS
    step: int = WF_STEP
    kind: str = WALKFORWARD_KIND

    @property
    def data_origin(self) -> DataOrigin:
        return DataOrigin.SYNTHETIC if self.is_synthetic else DataOrigin.HISTORICAL


# --------------------------------------------------------------------------- métricas


def _drawdown(equity: np.ndarray) -> tuple[float, int, int | None, int | None, bool | None]:
    """(caída mínima en moneda ≤ 0, duración, índice del pico, índice de fin, recuperado)."""
    if equity.size == 0:
        return 0.0, 0, None, None, None
    peak = np.maximum.accumulate(equity)
    dd = equity - peak
    trough = int(np.argmin(dd))
    worst = float(dd[trough])
    if worst >= 0:
        return 0.0, 0, None, None, None
    start = int(np.flatnonzero(dd[: trough + 1] >= 0)[-1])
    after = np.flatnonzero(equity[trough + 1 :] >= peak[trough])
    recovered = after.size > 0
    end = trough + 1 + int(after[0]) if recovered else equity.size - 1
    return worst, end - start, start, end, recovered


def _basis(calendar: CalendarType | None) -> str:
    if calendar == CalendarType.CRYPTO_7D:
        return "solo cripto, calendario de 7 días"
    return "acciones, ETF y pares mixtos"


def aggregate_metrics(
    daily: pd.DataFrame,
    trades: Iterable[Trade],
    initial_capital: float,
    periods_per_year: int,
    *,
    calendar: CalendarType | None = None,
) -> AggregateMetrics:
    """Métricas del agregado (H30). r_t = PnL neto_t / C₀ para t = 1…n−1 (la fila 0 es el punto
    de partida, como en ``compute_metrics``); retorno total = Σ neto / C₀; anualizado aritmético
    = media(r)·ppy; volatilidad = desv(r)·√ppy; Sharpe = media/desv·√ppy (``sharpe_ratio``);
    drawdown sobre la curva aditiva C₀ + Σ neto, en moneda y en fracción de C₀."""
    trades = list(trades)
    c0 = float(initial_capital)
    n = len(daily)
    pnl = daily["pnl_net"].to_numpy(dtype=float) if n else np.empty(0)
    equity = c0 + np.cumsum(pnl)
    returns = pnl[1:] / c0 if n >= 2 else np.empty(0)
    elapsed = max(n - 1, 0)
    gross = float(daily["pnl_gross"].sum()) if n else 0.0
    net = float(pnl.sum())
    total_costs = float(daily["cost_total"].sum()) if n else 0.0
    costs_by_type = {
        key: float(daily[col].sum()) if n else 0.0 for col, key in COST_TYPE_KEYS.items()
    }
    dd, dd_duration, dd_start, dd_end, dd_recovered = _drawdown(equity)
    dates = daily["date"].to_numpy() if n else []

    closed = [t for t in trades if not t.open_at_end]
    pnls = [float(t.net_pnl) for t in closed]
    wins = [p for p in pnls if p > 0]
    losses = [p for p in pnls if p < 0]
    turnover = sum(float(t.notional_traded) for t in trades) / c0
    leverage = daily["leverage"].to_numpy(dtype=float) if n else np.empty(0)
    finite_lev = leverage[np.isfinite(leverage)]

    warnings: list[str] = []
    if len(closed) < MIN_TRADES_WARNING:
        warnings.append(INSUFFICIENT_SAMPLE_WARNING)
    if gross > 0 and total_costs > gross:
        warnings.append(
            f"Los costes ({_money(total_costs)}) superan el PnL bruto ({_money(gross)}): los "
            "costes se comen todo el resultado de la estrategia."
        )

    def _day(i: int | None) -> date | None:
        return pd.Timestamp(dates[i]).date() if i is not None else None

    return AggregateMetrics(
        initial_capital=c0,
        final_equity=float(equity[-1]) if n else c0,
        net_pnl=net,
        gross_pnl=gross,
        total_costs=total_costs,
        costs_by_type=costs_by_type,
        costs_pct_of_gross=total_costs / gross if gross > 0 else None,
        total_return=net / c0,
        annualized_return=float(np.mean(returns)) * periods_per_year if returns.size else None,
        volatility=(
            float(np.std(returns, ddof=1)) * math.sqrt(periods_per_year)
            if returns.size >= 2
            else None
        ),
        sharpe=sharpe_ratio(returns, periods_per_year),
        sharpe_convention=AGGREGATE_SHARPE_CONVENTION.format(
            ppy=periods_per_year, basis=_basis(calendar)
        ),
        periods_per_year=int(periods_per_year),
        max_drawdown_amount=dd,
        max_drawdown_capital=dd / c0,
        max_drawdown_duration=dd_duration,
        max_drawdown_start=_day(dd_start),
        max_drawdown_end=_day(dd_end),
        max_drawdown_recovered=dd_recovered,
        n_observations=n,
        n_trades=len(closed),
        n_open_at_end=len(trades) - len(closed),
        win_rate=len(wins) / len(closed) if closed else None,
        avg_win=float(np.mean(wins)) if wins else None,
        avg_loss=float(np.mean(losses)) if losses else None,
        profit_factor=sum(wins) / abs(sum(losses)) if losses else None,
        avg_holding_bars=float(np.mean([t.bars_held for t in closed])) if closed else None,
        turnover=turnover,
        turnover_annual=turnover * periods_per_year / elapsed if elapsed > 0 else None,
        avg_gross_exposure=float(daily["gross_exposure"].mean()) / c0 if n else 0.0,
        max_leverage_used=float(finite_lev.max()) if finite_lev.size else 0.0,
        realized_pnl=float(daily["realized_cum"].iloc[-1]) if n else 0.0,
        unrealized_pnl=float(daily["unrealized"].iloc[-1]) if n else 0.0,
        warnings=warnings,
    )


def _money(x: float) -> str:
    return f"{x:,.2f}".replace(",", "_").replace(".", ",").replace("_", ".")


# --------------------------------------------------------------------------- ventanas


@dataclass
class _Prices:
    """Precios limpios del rango (sin rellenar): de análisis y ejecutables, columnas a y b."""

    analysis: pd.DataFrame
    executable: pd.DataFrame


def _cut_until(series: PriceSeries, end: date) -> PriceSeries:
    data = series.data
    return series.with_data(data[data.index <= pd.Timestamp(end)])


def _only_dates(series: PriceSeries, dates: pd.DatetimeIndex) -> PriceSeries:
    data = series.data
    return series.with_data(data[data.index.isin(dates)])


def _clean_close(series: PriceSeries) -> pd.Series:
    clean, _ = clean_series(series)
    return clean.data["close"].astype(float)


def _range_prices(cut: dict[str, PriceSeries], index: pd.DatetimeIndex) -> _Prices:
    close = {role: _clean_close(s).reindex(index) for role, s in cut.items()}
    analysis = pd.DataFrame({"a": close["a"], "b": close["b"]}, index=index)
    executable = pd.DataFrame(
        {"a": close.get("exec_a", close["a"]), "b": close.get("exec_b", close["b"])}, index=index
    )
    return _Prices(analysis=analysis, executable=executable)


def _window_direction(aw: PairAnalysis, config: AnalysisConfig) -> Direction | None:
    if aw.chosen_direction is not None:
        return aw.chosen_direction
    return config.direction


def _symbols(aw: PairAnalysis, direction: Direction | None) -> tuple[str | None, str | None]:
    if aw.hedge is not None:
        return aw.hedge.dependent, aw.hedge.independent
    legs = _legs(direction)
    if legs is None:
        return None, None
    symbols = {"a": aw.symbol_a, "b": aw.symbol_b}
    return symbols[legs[0]], symbols[legs[1]]


def _not_traded(aw: PairAnalysis) -> tuple[str, str]:
    """(código, motivo) de una ventana sin permiso para operar."""
    if aw.status == PairStatus.INSUFFICIENT_DATA:
        causes = [c for c in aw.causes if c.status == PairStatus.INSUFFICIENT_DATA] or aw.causes
        if causes:
            return causes[0].code, " ".join(c.message for c in causes)
        return "DATOS_INSUFICIENTES", "Datos insuficientes en la ventana de estimación."
    blocking = [d for d in aw.discard_reasons if d.code in STRATEGY_BLOCKING_CODES]
    if blocking:
        return blocking[0].code, " ".join(d.message for d in blocking)
    message = aw.ou.message if aw.ou is not None and aw.ou.message else ""
    return "OU_NO_VALIDO", message or "El OU de la ventana no es válido: no se opera."


def _flat_daily(
    k: int,
    dates: pd.DatetimeIndex,
    exec_prices: pd.DataFrame,
    direction: Direction | None,
    capital: float,
    reason: str,
) -> pd.DataFrame:
    """V días planos de un tramo sin operar (PnL 0, capital C₀)."""
    n = len(dates)
    legs = _legs(direction)
    nan = np.full(n, np.nan)
    zeros = np.zeros(n)
    price_y = exec_prices[legs[0]].to_numpy(dtype=float) if legs else nan
    price_x = exec_prices[legs[1]].to_numpy(dtype=float) if legs else nan
    events = [""] * n
    if n:
        events[0] = f"Tramo de evaluación {k} sin operar: {reason}"
    columns = {
        "date": dates.to_numpy(),
        "z": nan,
        "state": [PositionState.FLAT.value] * n,
        "q_y": zeros,
        "q_x": zeros,
        "price_y": price_y,
        "price_x": price_x,
        "pnl_gross": zeros,
        "cost_commission": zeros,
        "cost_slippage": zeros,
        "cost_borrow": zeros,
        "cost_financing": zeros,
        "cost_total": zeros,
        "pnl_net": zeros,
        "equity": np.full(n, float(capital)),
        "gross_exposure": zeros,
        "net_exposure": zeros,
        "leverage": zeros,
        "realized_cum": zeros,
        "unrealized": zeros,
        "trade_id": pd.Series([None] * n, dtype=object),
        "event": events,
    }
    return pd.DataFrame(columns, columns=DAILY_COLUMNS)


def _with_window_columns(
    daily: pd.DataFrame, k: int, dependent: str | None, independent: str | None
) -> pd.DataFrame:
    out = daily.copy()
    out[WINDOW_COLUMN] = k
    out[DEPENDENT_COLUMN] = pd.Series([dependent] * len(out), index=out.index, dtype=object)
    out[INDEPENDENT_COLUMN] = pd.Series([independent] * len(out), index=out.index, dtype=object)
    return out


def _run_window(
    span_dates: tuple[pd.DatetimeIndex, pd.DatetimeIndex],
    k: int,
    cut: dict[str, PriceSeries],
    prices: _Prices,
    config: RunConfig,
    analysis_config: AnalysisConfig,
    legs: tuple[PriceSeries, PriceSeries],
    origin: DataOrigin,
) -> WalkForwardWindow:
    est_dates, eval_dates = span_dates
    est_end = est_dates[-1].date()
    window_series = {role: _only_dates(s, est_dates) for role, s in cut.items()}
    aw = analyze_pair(
        window_series["a"],
        window_series["b"],
        analysis_config,
        exec_a=window_series.get("exec_a"),
        exec_b=window_series.get("exec_b"),
        cut_dates=CutDates(train_end=est_end, validation_end=est_end),
        sample="ventana",
    )
    direction = _window_direction(aw, analysis_config)
    dependent, independent = _symbols(aw, direction)
    strategy = config.strategy
    capital = strategy.initial_capital
    exec_eval = prices.executable.loc[eval_dates]
    discards = list(aw.discard_reasons)
    bt: BacktestResult | None = None
    error: str | None = None
    code: str | None = None
    reason: str | None = None
    if aw.strategy_allowed:
        try:
            z = out_of_sample_zscore(
                aw,
                prices.analysis.loc[eval_dates],
                zscore_mode=strategy.zscore_mode,
                rolling_window=strategy.rolling_window,
            )
            inp = backtest_input(aw, z, exec_eval, legs, origin, segment=Segment.VALIDATION)
            inp = dataclasses.replace(inp, segment=None, close_at_end=True)
            bt = run_backtest(inp, strategy, config.costs)
        except LabError as exc:
            error = exc.message
            code = NOT_TRADED_SIMULATION
            reason = f"No se pudo simular el tramo de evaluación {k}: {exc.message}"
            discards.append(
                Cause(
                    code=NOT_TRADED_SIMULATION,
                    status=None,
                    message=(
                        f"{reason} El tramo queda sin operar (PnL 0); la estimación de la "
                        "ventana se conserva."
                    ),
                )
            )
    else:
        code, reason = _not_traded(aw)

    ou = aw.ou if aw.ou is not None and aw.ou.valid else None
    eg = aw.eg.get(aw.chosen_direction) if aw.chosen_direction is not None else None
    warnings: list[str] = []
    if bt is not None:
        daily = bt.daily
        if strategy.zscore_mode == "movil":
            warnings.append(ROLLING_Z_TRAMO_NOTE.format(window=strategy.rolling_window))
        warnings += bt.warnings
        bt.warnings = list(warnings)
        metrics = bt.metrics
        n_trades = len(bt.trades)
        n_end = sum(t.exit_reason == ExitReason.END_OF_WINDOW for t in bt.trades)
        gross, costs, net = metrics.gross_pnl, metrics.total_costs, metrics.net_pnl
    else:
        assert reason is not None
        daily = _flat_daily(k, eval_dates, exec_eval, direction, capital, reason)
        metrics = None
        n_trades = n_end = 0
        gross = costs = net = 0.0
    return WalkForwardWindow(
        k=k,
        estimation_start=est_dates[0].date(),
        estimation_end=est_end,
        evaluation_start=eval_dates[0].date(),
        evaluation_end=eval_dates[-1].date(),
        n_estimation=len(est_dates),
        n_evaluation=len(eval_dates),
        direction=direction,
        dependent=dependent,
        independent=independent,
        status=aw.status,
        causes=list(aw.causes),
        discard_reasons=discards,
        illustrative=aw.illustrative_only or error is not None,
        illustrative_reasons=list(aw.illustrative_reasons) + ([reason] if error else []),
        traded=bt is not None,
        not_traded_code=code,
        not_traded_reason=reason,
        eg_p_raw=eg.pvalue if eg is not None else None,
        alpha=aw.hedge.alpha if aw.hedge is not None else None,
        beta=aw.hedge.beta if aw.hedge is not None else None,
        ou_valid=ou is not None,
        lam=ou.lam if ou is not None else None,
        mu=ou.mu if ou is not None else None,
        sigma_eq=ou.sigma_eq if ou is not None else None,
        half_life=ou.half_life if ou is not None else None,
        metrics=metrics,
        n_trades=n_trades,
        n_end_of_window_exits=n_end,
        gross_pnl=gross,
        total_costs=costs,
        net_pnl=net,
        insufficient_sample=n_trades < MIN_TRADES_WARNING,
        daily=_with_window_columns(daily, k, dependent, independent),
        backtest=bt,
        warnings=warnings,
        simulation_error=error,
        analysis=aw,
    )


# --------------------------------------------------------------------------- agregado


def _renumber(text: str, offset: int) -> str:
    if not offset or not text:
        return text
    return _TRADE_REF.sub(lambda m: f"{m.group(1)} {int(m.group(2)) + offset}", text)


def _aggregate(
    windows: list[WalkForwardWindow],
    capital: float,
    ppy: int,
    calendar: CalendarType,
) -> WalkForwardAggregate:
    pieces: list[pd.DataFrame] = []
    trades: list[WalkForwardTrade] = []
    events: list[Event] = []
    trade_offset = 0
    realized_offset = 0.0
    for w in windows:
        piece = w.daily.copy()
        offset = trade_offset
        piece["trade_id"] = pd.Series(
            [None if t is None or pd.isna(t) else int(t) + offset for t in piece["trade_id"]],
            index=piece.index,
            dtype=object,
        )
        piece["event"] = [_renumber(str(e), offset) for e in piece["event"]]
        piece["realized_cum"] = piece["realized_cum"].astype(float) + realized_offset
        pieces.append(piece)
        if w.backtest is not None:
            for t in w.backtest.trades:
                trades.append(
                    WalkForwardTrade(
                        **{**t.model_dump(), "trade_id": t.trade_id + offset},
                        ventana=w.k,
                        dependiente=w.dependent,
                        independiente=w.independent,
                        local_trade_id=t.trade_id,
                    )
                )
            for e in w.backtest.events:
                events.append(
                    Event(
                        date=e.date,
                        kind=e.kind,
                        message=_renumber(e.message, offset),
                        details={**e.details, WINDOW_COLUMN: w.k},
                    )
                )
            trade_offset += len(w.backtest.trades)
        realized_offset += float(w.daily["realized_cum"].iloc[-1]) if len(w.daily) else 0.0
    daily = pd.concat(pieces, ignore_index=True)
    equity = capital + np.cumsum(daily["pnl_net"].to_numpy(dtype=float))
    daily["equity"] = equity
    drawdown = equity - np.maximum.accumulate(equity)
    daily["drawdown"] = drawdown
    daily["drawdown_capital"] = drawdown / capital
    metrics = aggregate_metrics(daily, trades, capital, ppy, calendar=calendar)
    traded = sum(w.traded for w in windows)
    return WalkForwardAggregate(
        daily=daily,
        trades=trades,
        events=events,
        metrics=metrics,
        gross_pnl=metrics.gross_pnl,
        total_costs=metrics.total_costs,
        net_pnl=metrics.net_pnl,
        n_windows_traded=traded,
        n_windows_not_traded=len(windows) - traded,
    )


# --------------------------------------------------------------------------- avance


def _seeds(config: RunConfig, loaded: dict[str, PriceSeries]) -> dict[str, int]:
    seeds = dict(config.seeds)
    for role in SERIES_ROLES:
        series = loaded.get(role)
        seed = getattr(series.meta, "seed", None) if series is not None else None
        if seed is not None:
            seeds[series.symbol] = int(seed)
    return dict(sorted(seeds.items()))


def _final_config(
    config: RunConfig,
    refs: dict[str, SeriesRef | None],
    loaded: dict[str, PriceSeries],
    split: SampleSplit,
    origin: DataOrigin,
) -> RunConfig:
    pair = PairSpec(
        **{
            role: ref.model_copy(update={"snapshot_id": loaded[role].meta.snapshot_id})
            if ref is not None
            else None
            for role, ref in refs.items()
        }
    )
    final = config.model_copy(
        update={
            "pair": pair,
            "frozen_split": split,
            "seeds": _seeds(config, loaded),
            "include_test": False,
            "data_origin": origin,
            "series": [loaded[r].meta for r in SERIES_ROLES if r in loaded],
            "code_version": git_version(),
            "config_hash": None,
        }
    )
    return final.model_copy(update={"config_hash": config_hash(final)})


def _range_end(split: SampleSplit, index: pd.DatetimeIndex) -> tuple[date, bool]:
    """(final del rango, ¿la división tiene prueba?), como ``studies.shown_range``."""
    if split.n_test > 0 and split.test_start is not None:
        return split.validation_end or split.train_end, True
    return index[-1].date(), False


def _notes(
    config: RunConfig,
    split: SampleSplit,
    rng: WalkForwardRange,
    has_test: bool,
    is_synthetic: bool,
) -> list[str]:
    notes = [
        RANGE_NOTE if has_test else RANGE_NOTE_NO_TEST,
        power_note(split.n_train),
        SELECTION_REUSE_NOTE,
    ]
    if rng.n_unused_start > 0:
        assert rng.unused_start is not None and rng.unused_end is not None
        notes.append(
            UNUSED_NOTE_ONE.format(start=rng.unused_start.isoformat())
            if rng.n_unused_start == 1
            else UNUSED_NOTE.format(
                r=format_int(rng.n_unused_start),
                start=rng.unused_start.isoformat(),
                end=rng.unused_end.isoformat(),
            )
        )
    if config.strategy.zscore_mode == "movil":
        notes.append(ROLLING_Z_TRAMO_NOTE.format(window=config.strategy.rolling_window))
    family = config.analysis.fdr_family
    if family is not None:
        notes.append(FAMILY_WINDOWS_NOTE.format(n_pairs=family.n_pairs))
    if is_synthetic:
        notes.append(SYNTHETIC_WARNING)
    no_family = config.model_copy(
        update={"analysis": config.analysis.model_copy(update={"fdr_family": None})}
    )
    notes += provenance_notes(no_family)
    return notes


def run_walkforward(
    config: RunConfig,
    data: DataService,
    studies: StudyStore | None,
    report: Report | None = None,
) -> WalkForwardRun:
    """Avance por ventanas de un par (ver el CONTRATO del módulo). E y V son fijos."""
    check_walkforward_config(config)
    refs: dict[str, SeriesRef | None] = {
        "a": config.pair.a,
        "b": config.pair.b,
        "exec_a": config.pair.exec_a,
        "exec_b": config.pair.exec_b,
    }
    loaded = {role: load_ref(ref, data, role) for role, ref in refs.items() if ref is not None}
    is_synthetic = any(s.is_synthetic for s in loaded.values())
    origin = DataOrigin.SYNTHETIC if is_synthetic else DataOrigin.HISTORICAL

    # 1. Fechas del par y división (sin analizar la muestra completa; H27).
    index = pair_final_index(loaded["a"], loaded["b"], loaded.get("exec_a"), loaded.get("exec_b"))
    if config.frozen_split is not None:
        check_frozen_split(config.frozen_split, index)
        split = config.frozen_split
    else:
        split = compute_split(index, config.analysis.split)
    end, has_test = _range_end(split, index)
    start = index[0].date()

    # 2. Guarda F25: el rango no puede ver la prueba pendiente de un estudio.
    if studies is not None:
        key = pair_key((ref.provider, ref.symbol) for ref in (config.pair.a, config.pair.b))
        reserved = studies.reserved_tests_of_pairs({key: (start, end)})
        if reserved:
            raise StudyStore.reserved_error(reserved[0][1], start, end)

    # 3. Cada serie se corta en el final del rango: ningún precio posterior llega al avance.
    cut = {role: _cut_until(s, end) for role, s in loaded.items()}
    range_index = pair_final_index(cut["a"], cut["b"], cut.get("exec_a"), cut.get("exec_b"))
    period = "en formación + validación" if has_test else "en el rango (todos los datos)"
    plan = window_plan(len(range_index), period=period)
    r = plan.n_unused
    rng = WalkForwardRange(
        start=range_index[0].date(),
        end=range_index[-1].date(),
        n_obs=len(range_index),
        n_unused_start=r,
        unused_start=range_index[0].date() if r else None,
        unused_end=range_index[r - 1].date() if r else None,
    )
    prices = _range_prices(cut, range_index)
    legs = (loaded.get("exec_a", loaded["a"]), loaded.get("exec_b", loaded["b"]))
    window_config = config.analysis.model_copy(update={"fdr_family": None})

    # 4. Ventanas: decisión con las E observaciones y simulación del tramo de evaluación.
    windows: list[WalkForwardWindow] = []
    for span in plan.windows:
        est_dates = range_index[span.estimation[0] : span.estimation[1]]
        eval_dates = range_index[span.evaluation[0] : span.evaluation[1]]
        if report is not None:
            report(
                (span.k - 1) / plan.n_windows,
                f"Ventana {span.k} de {plan.n_windows}: estimación "
                f"{est_dates[0].date().isoformat()}…{est_dates[-1].date().isoformat()}.",
            )
        windows.append(
            _run_window(
                (est_dates, eval_dates),
                span.k,
                cut,
                prices,
                config,
                window_config,
                legs,
                origin,
            )
        )

    # 5. Agregado y configuración final (reproducible: instantáneas fijadas y división).
    calendars = [w.analysis.calendar for w in windows if w.analysis and w.analysis.calendar]
    calendar = (
        calendars[0]
        if calendars
        else calendar_type([s.meta.asset.asset_class for s in loaded.values()])
    )
    ppy = periods_per_year(calendar)
    capital = config.strategy.initial_capital
    aggregate = _aggregate(windows, capital, ppy, calendar)
    final = _final_config(config, refs, loaded, split, origin)
    if report is not None:
        report(1.0, f"Avance por ventanas terminado: {plan.n_windows} ventanas.")
    return WalkForwardRun(
        config=final,
        split=split,
        range=rng,
        windows=windows,
        aggregate=aggregate,
        notes=_notes(final, split, rng, has_test, is_synthetic),
        is_synthetic=is_synthetic,
        series=cut,
        calendar=calendar,
        periods_per_year=ppy,
        symbol_a=loaded["a"].symbol,
        symbol_b=loaded["b"].symbol,
    )
