"""Motor de backtest de un par, sin información futura (secciones 7, 8 y 9).

CONVENCIÓN DE EJECUCIÓN (8.2): la señal se calcula con el cierre del día t
usando solo información hasta t; se ejecuta al cierre del día t+1 (siguiente
observación disponible).

PnL (sección 9), nunca como diferencia del spread:
    ΔΠ_t = q_y,t−1·ΔP_y,t + q_x,t−1·ΔP_x,t − C_t

CONTRATO — bucle por observación i = 0..n−1 del segmento:
 1. Marcar a mercado con las cantidades del cierre anterior:
    pnl_gross_i = q_y·(P_y,i − P_y,i−1) + q_x·(P_x,i − P_x,i−1)  (0 en i = 0).
 2. Costes de mantenimiento del intervalo (i−1, i] con días naturales entre
    fechas, sobre nocional corto y exposición bruta/capital del cierre i−1
    (``costs.carry_costs``).
 3. Ejecutar al cierre i la orden decidida en i−1 (si la hay): entrada, salida
    o reducción por apalancamiento. Cantidades con el precio de ejecución P_i
    (orden al cierre por nocional); el nocional objetivo se decidió con el
    capital del cierre i−1. Costes de transacción por pierna sobre |Δq|·P_i.
    Entrada → estado LARGO/CORTO. Salida → SIN_POSICION, o ENFRIAMIENTO si la
    razón es un stop (bloquea entradas evaluadas en los cierres i..i+cooldown−1;
    la primera entrada posible se evalúa en el cierre i+cooldown y se ejecuta en
    i+cooldown+1). Si la razón activa el rearme, se bloquea ese lado.
 4. equity_i = equity_i−1 + pnl_gross_i − costes_i.
 5. Decidir en el cierre i (solo con z_i y datos ≤ i) la orden para i+1:
    - con posición: condiciones de salida (``state_machine.active_exit_conditions``,
      stop monetario con el PnL neto acumulado de la operación hasta i, tiempo
      máximo con barras desde la ejecución de la entrada). Si hay salida →
      estado CERRANDO y orden de salida pendiente; registrar todas las
      condiciones activas y la aplicada. Si no hay salida y
      exposición_bruta_i / equity_i > max_leverage → orden de reducción
      proporcional hasta max_leverage (evento registrado, con costes al ejecutarse).
    - sin posición (y no CERRANDO, no ENFRIAMIENTO, lado no bloqueado por rearme):
      ``entry_signal``. Si el lado requiere corto y not allow_short → evento
      "señal no ejecutable" (se registra, no se ejecuta). Si no, orden de entrada.
    - en el último cierre del segmento no se crean órdenes.
    - el rearme se libera en el cierre en que z vuelve a la banda de ese lado.
    - capital ≤ 0 con posición → salida forzada (evento "capital agotado"); en
      el último cierre se registra el evento, sin orden.
 6. Fin del segmento: la posición abierta queda NO realizada y la operación se
    marca ``open_at_end=True`` (no se fuerza el cierre).

Precisiones de la implementación:
- La reducción por apalancamiento se decide en i con un factor
  f = max_leverage·equity_i / exposición_i aplicado a AMBAS cantidades (redondeo
  hacia cero si ``integer_units``); se ejecuta en i+1 con costes. Solo se dispara
  si el apalancamiento supera el máximo en más de ``LEVERAGE_TOLERANCE`` (evita
  reducciones minúsculas causadas por los costes de la propia entrada). Si con
  unidades enteras una pierna quedaría en 0, se cierra la posición
  (``ExitReason.FORCED``).
- Una entrada que al ejecutarse no se puede dimensionar (p. ej. una pierna queda
  en 0 unidades enteras al precio de t+1) se registra como "senal_no_ejecutable".
- Las señales bloqueadas (enfriamiento, rearme, sin cortos, capital agotado) se
  anotan en la columna ``event`` de cada cierre; en ``events`` se registra un
  evento por episodio (cuando empieza o cambia el motivo o el lado).
- ``trade_id`` de cada fila es la operación a la que se atribuyen el PnL y los
  costes de esa fila (la mantenida en (i−1, i] o la que entra en i).
- ``Trade.q_y``/``q_x`` son las cantidades de ENTRADA (una reducción posterior
  queda en los eventos y en ``daily``). ``Trade.bars_held`` = observaciones desde
  la ejecución de la entrada hasta la de la salida (o hasta el último cierre).
- Avisos del resultado (``BacktestResult.warnings``): «capital agotado» si
  ALGÚN cierre de ``daily`` tiene capital ≤ 0 (también el último, donde ya no
  se crean órdenes), y ``CRYPTO_SHORT_WARNING`` si alguna operación deja corta
  una pierna de clase cripto (el corto de cripto spot requiere derivados, fuera
  de la v1; el préstamo cobrado es una aproximación).

Contabilidad obligatoria (se prueba): Σ pnl_gross − Σ costes = Σ pnl_net;
capital_final = capital_inicial + Σ pnl_net; realizado + no realizado = total.
Realizado = suma del PnL neto de operaciones cerradas; no realizado = PnL neto
acumulado (bruto − costes ya incurridos) de la operación abierta.

FASE 4 (decisiones H15, H18, H32 y H34). Con los valores por defecto nada cambia:
- ``BacktestInput.segment = None`` es un tramo de evaluación del avance por ventanas
  (H34): sin el aviso de formación y con «tramo» en lugar de «segmento» en los avisos.
- ``BacktestInput.close_at_end`` (H15): no se deciden entradas en i ≥ n−3 (si había
  señal, evento «entrada_omitida_fin_de_ventana»); en i = n−2, con posición abierta,
  la condición ``END_OF_WINDOW`` («fin_de_ventana») se suma a las activas y
  ``select_exit`` decide por prioridad; la orden se ejecuta en n−1 con costes. Así
  ninguna operación queda abierta al final. Exige n ≥ 4.
- ``BacktestInput.recalibration`` (β recalibrado por tramos, H18 y H32): tabla alineada
  con los precios (``beta``, ``half_life``, ``valid``, ``tramo``); la fila t tiene los
  parámetros que definen z_t y el motor solo lee filas ≤ i.
  * Entrada: ``size_position`` y ``requires_short`` usan el β de la fila de la señal;
    el tiempo máximo se fija por operación con la vida media del tramo de la señal.
  * Con posición abierta y un tramo distinto del que cubre la posición (primer día de
    un tramo nuevo, decisión en i y ejecución en i+1): tramo válido y ninguna salida
    activa → orden «ajuste»: se mantiene q_y y la pierna x va al objetivo
    q_x* = −β_k·q_y·P_y/P_x (log) o −β_k·q_y (precios) con los precios de i+1; Δq_x
    paga comisión y slippage (C1), atribuidos a la operación (C3), y entra en
    ``notional_traded``. Si el objetivo supera ``max_leverage`` × el capital de la
    decisión, se escalan las dos piernas en la misma orden. Evento «rebalanceo_beta».
  * Tramo no válido → condición ``RECALIBRATION`` («recalibracion») con el detalle «sin
    reversión estimable en la recalibración k (b̂ = …)» (evento «salida_recalibracion»);
    sin entradas mientras el tramo no sea válido. También es ``RECALIBRATION`` un ajuste
    no ejecutable: β cambia de signo y exigiría un corto sin ventas en corto, β_k = 0, o
    con unidades enteras alguna pierna queda en 0 al ejecutarse (evento
    «rebalanceo_no_ejecutable» en i+1 y salida decidida en ese mismo cierre).
  * Una salida activa tiene prioridad sobre el ajuste (un solo hueco ``pending``).
  * ``BacktestResult.rebalancing`` (``RebalanceSummary``) resume los rebalanceos; es
    ``None`` con β fijo. ``Metrics`` y ``Trade`` no ganan campos: los costes de los
    ajustes ya están en ``Trade.commission``/``slippage`` y en las columnas de costes.
  * Columnas diarias extra, solo con recalibración y después de las de
    ``DAILY_COLUMNS``: ``beta`` (β vigente), ``tramo`` (k) y ``z_tramo`` (z en el primer
    día de cada tramo nuevo, donde z salta por el cambio de parámetros; NaN en los demás).
- Eventos nuevos: «entrada_omitida_fin_de_ventana», «fin_de_ventana» (decisión en n−2),
  «rebalanceo_beta» (al ejecutarse, con ``trade_id``, ``tramo``, ``beta_anterior``,
  ``beta_nuevo``, ``delta_q_x``, ``delta_q_y``, ``comision``, ``slippage`` y, si se escaló
  por apalancamiento, ``factor_apalancamiento``), «rebalanceo_no_ejecutable»,
  «salida_recalibracion» (decisión, con el detalle) y «senal_ignorada_recalibracion».

Columnas de ``daily`` (en este orden): date, z, state, q_y, q_x, price_y,
price_x, pnl_gross, cost_commission, cost_slippage, cost_borrow,
cost_financing, cost_total, pnl_net, equity, gross_exposure, net_exposure,
leverage, realized_cum, unrealized, trade_id (o None), event (texto o "").
``leverage`` es NaN si hay exposición y el capital es ≤ 0.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from datetime import date
from typing import Literal

import numpy as np
import pandas as pd
from pydantic import BaseModel, Field

from mrlab.backtest.costs import carry_costs, transaction_costs
from mrlab.backtest.metrics import Metrics, compute_metrics
from mrlab.data.calendar import periods_per_year
from mrlab.domain.errors import ConfigError, DataError
from mrlab.domain.models import AssetClass, CalendarType, DataOrigin, Segment, SpreadType
from mrlab.strategy.params import CostParams, StrategyParams
from mrlab.strategy.sizing import PAIRS_NEED_BOTH_LEGS, requires_short, short_legs, size_position
from mrlab.strategy.state_machine import (
    EXIT_REASON_LABELS,
    REARM_REASONS,
    SIDE_LABELS,
    STATE_FOR_SIDE,
    STOP_REASONS,
    ExitReason,
    PositionState,
    Side,
    active_exit_conditions,
    by_priority,
    entry_signal,
    rearm_cleared,
    select_exit,
)

EXECUTION_CONVENTION = (
    "La señal se calcula con el cierre del día t usando solo información disponible hasta t, "
    "y se ejecuta al cierre del día t+1 (siguiente observación disponible). Con datos diarios no se "
    "afirma ninguna ejecución intradía."
)

#: Margen relativo sobre max_leverage antes de ordenar una reducción.
LEVERAGE_TOLERANCE = 0.01

#: Aviso cuando la simulación vende en corto una pierna cripto ({symbols}: símbolos afectados).
CRYPTO_SHORT_WARNING = (
    "Se simuló la venta en corto de cripto spot ({symbols}). En la práctica, ponerse corto en "
    "cripto spot requiere derivados (perpetuos con funding), que están fuera del alcance de la "
    "v1; el coste de préstamo de cortos aplicado es solo una aproximación."
)

CAPITAL_EXHAUSTED_WARNING = "El capital del par se agotó durante el segmento."
#: Lo mismo en un tramo de evaluación del avance por ventanas (``segment = None``, H34).
CAPITAL_EXHAUSTED_WARNING_TRAMO = "El capital del par se agotó durante el tramo."

#: Observaciones mínimas con ``close_at_end``: entradas decididas como muy tarde en n−4,
#: salida decidida en n−2 y ejecutada en n−1 (H15).
CLOSE_AT_END_MIN_OBS = 4

#: Columnas obligatorias de ``RecalibrationInput.frame`` (sección C.3). ``b_hat`` es opcional.
RECALIBRATION_COLUMNS = ("beta", "half_life", "valid", "tramo")

#: Columnas diarias extra con β recalibrado (después de ``DAILY_COLUMNS``; no van en
#: ``diario.csv`` con β fijo).
RECALIBRATION_DAILY_COLUMNS = ("beta", "tramo", "z_tramo")

DAILY_COLUMNS = [
    "date",
    "z",
    "state",
    "q_y",
    "q_x",
    "price_y",
    "price_x",
    "pnl_gross",
    "cost_commission",
    "cost_slippage",
    "cost_borrow",
    "cost_financing",
    "cost_total",
    "pnl_net",
    "equity",
    "gross_exposure",
    "net_exposure",
    "leverage",
    "realized_cum",
    "unrealized",
    "trade_id",
    "event",
]


@dataclass(frozen=True)
class LegSpec:
    symbol: str
    asset_class: AssetClass


class RecalibrationSegment(BaseModel):
    """Una fila de la tabla de tramos de la recalibración de β (sección C.2, H32).

    La construye quien calcula la recalibración (``model/recalibration.py``); el motor no la
    usa para decidir, solo la copia a ``RebalanceSummary.segments``. μ, σ_eq, λ y la vida
    media solo se rellenan si el tramo es válido (§17)."""

    k: int = Field(description="Número del tramo (0 = estimado en el último día de formación)")
    estimation_start: date = Field(description="Primera fecha de la ventana de estimación")
    estimation_end: date = Field(description="Última fecha de la ventana de estimación (t_k)")
    applies_from: date | None = Field(
        None, description="Primera fecha en que se aplica (t_k + 1); null si no llega a aplicarse"
    )
    alpha: float | None = Field(None, description="α del tramo (MCO en la ventana)")
    beta: float | None = Field(None, description="β del tramo (MCO en la ventana)")
    valid: bool = Field(description="Tramo válido: 0 < b̂ < 1 con datos suficientes (H32)")
    reason: str | None = Field(None, description="Motivo si el tramo no es válido")
    b_hat: float | None = Field(None, description="b̂ del AR(1) del residuo del tramo")
    adf_pvalue: float | None = Field(
        None, description="p del ADF del residuo del tramo (N = 2); se informa, no decide"
    )
    adf_rejects: bool | None = Field(
        None, description="True si el ADF del tramo rechaza la raíz unitaria (informativo)"
    )
    mu: float | None = Field(None, description="μ del OU del tramo (solo si es válido)")
    sigma_eq: float | None = Field(None, description="σ_eq del OU del tramo (solo si es válido)")
    lam: float | None = Field(None, description="λ del OU del tramo (solo si es válido)")
    half_life: float | None = Field(
        None, description="Vida media del tramo (solo si es válido), en la unidad del par"
    )
    half_life_out_of_range: bool = Field(
        False, description="Vida media del tramo fuera de [1, 126]: se marca y no bloquea"
    )


@dataclass(frozen=True)
class RecalibrationInput:
    """β recalibrado por tramos (sección C.3, H18 y H32).

    ``frame`` tiene el mismo índice que ``BacktestInput.prices`` y las columnas
    ``RECALIBRATION_COLUMNS``:
    - ``beta``: β del tramo vigente en la fila t (el que define z_t); finito si ``valid``;
    - ``half_life``: vida media del tramo (NaN si no hay): fija el tiempo máximo de las
      operaciones que entran con una señal de ese tramo;
    - ``valid``: validez del tramo (0 < b̂ < 1, H32);
    - ``tramo``: número k del tramo (entero, no decreciente);
    - ``b_hat`` (opcional): b̂ del tramo, para el detalle de la salida «recalibracion».
    La fila t contiene los parámetros que definen z_t y el motor solo lee filas ≤ i.
    ``segments`` (tabla de C.2) no interviene en la simulación: se copia al resumen."""

    frame: pd.DataFrame
    segments: tuple[RecalibrationSegment, ...] = ()


@dataclass(frozen=True)
class BacktestInput:
    """Entrada del motor. ``prices`` (columnas "y", "x") son precios EJECUTABLES;
    ``z`` está indexado igual y se calculó solo con información ≤ t.
    ``y`` es la pierna dependiente (A) del spread elegido.

    ``segment = None``: tramo de evaluación del avance por ventanas (H34). ``close_at_end``
    cierra al final la posición abierta (H15) y ``recalibration`` activa el β por tramos
    (H18); por defecto, ninguno de los dos."""

    prices: pd.DataFrame
    z: pd.Series
    beta: float
    spread_type: SpreadType
    half_life: float | None
    leg_y: LegSpec
    leg_x: LegSpec
    calendar: CalendarType
    segment: Segment | None
    origin: DataOrigin = DataOrigin.HISTORICAL
    close_at_end: bool = False
    recalibration: RecalibrationInput | None = None


class Trade(BaseModel):
    trade_id: int
    side: Side
    entry_signal_date: date
    entry_date: date
    entry_z: float  # z en el cierre de la señal de entrada
    exit_signal_date: date | None = None
    exit_date: date | None = None
    exit_z: float | None = None
    exit_reason: ExitReason | None = None
    active_exit_conditions: list[ExitReason] = []
    bars_held: int = 0
    q_y: float
    q_x: float
    price_y_entry: float
    price_x_entry: float
    price_y_exit: float | None = None
    price_x_exit: float | None = None
    gross_pnl: float = 0.0
    commission: float = 0.0
    slippage: float = 0.0
    borrow: float = 0.0
    financing: float = 0.0
    total_costs: float = 0.0
    net_pnl: float = 0.0
    return_on_capital: float = 0.0  # net_pnl / capital inicial del par
    notional_traded: float = 0.0
    open_at_end: bool = False


class Event(BaseModel):
    date: date
    kind: str  # p. ej. "senal_no_ejecutable", "reduccion_apalancamiento", "tamano_reducido", "capital_agotado", "rearme_bloqueado"
    message: str
    details: dict = {}


class TradeRebalance(BaseModel):
    """Rebalanceos de una operación con β recalibrado (incluidas las que no tuvieron)."""

    trade_id: int = Field(description="Operación")
    n_rebalances: int = Field(description="Rebalanceos de β ejecutados durante la operación")
    commission: float = Field(description="Comisión de esos rebalanceos")
    slippage: float = Field(description="Slippage de esos rebalanceos")
    costs: float = Field(description="Comisión + slippage de esos rebalanceos")
    entry_tramo: int = Field(description="Tramo de la señal de entrada")
    max_holding_bars: int = Field(
        description="Tiempo máximo de la operación, con la vida media del tramo de entrada"
    )


class RebalanceSummary(BaseModel):
    """Resumen de los rebalanceos con β recalibrado (sección C.3, H24). Solo desglosa: sus
    costes ya están dentro de ``Trade.commission``/``slippage`` y de los costes diarios."""

    n_rebalances: int = Field(description="Rebalanceos de β ejecutados")
    rebalance_commission: float = Field(description="Comisión pagada en los rebalanceos")
    rebalance_slippage: float = Field(description="Slippage pagado en los rebalanceos")
    rebalance_costs: float = Field(description="Comisión + slippage de los rebalanceos")
    by_trade: list[TradeRebalance] = Field(description="Desglose por operación")
    segments: list[RecalibrationSegment] = Field(description="Tabla de tramos (sección C.2)")


@dataclass
class BacktestResult:
    segment: Segment | None  # None: tramo de evaluación del avance por ventanas (H34)
    daily: pd.DataFrame
    trades: list[Trade]
    events: list[Event]
    metrics: Metrics
    params: StrategyParams
    costs: CostParams
    max_holding_bars: int
    leg_y: LegSpec
    leg_x: LegSpec
    beta: float
    spread_type: SpreadType
    calendar: CalendarType
    origin: DataOrigin
    execution_convention: str = EXECUTION_CONVENTION
    warnings: list[str] = field(default_factory=list)
    #: Resumen de los rebalanceos con β recalibrado; None con β fijo (H24).
    rebalancing: RebalanceSummary | None = None


def _fmt(x: float, decimals: int = 2) -> str:
    return f"{x:,.{decimals}f}".replace(",", "_").replace(".", ",").replace("_", ".")


@dataclass
class _Order:
    kind: Literal["entrada", "salida", "reduccion", "ajuste"]
    signal_idx: int
    side: Side | None = None  # entrada
    reason: ExitReason | None = None  # salida
    q_y: float = 0.0  # reducción: cantidades objetivo
    q_x: float = 0.0
    tramo: int | None = None  # ajuste: tramo nuevo
    beta: float = math.nan  # ajuste: β del tramo nuevo


@dataclass(frozen=True)
class _RecalRows:
    """Columnas de ``RecalibrationInput.frame`` como listas (el motor lee la fila i o anteriores)."""

    beta: list[float]
    half_life: list[float | None]
    valid: list[bool]
    tramo: list[int]
    b_hat: list[float | None]


def _validate_input(
    inp: BacktestInput,
) -> tuple[pd.DatetimeIndex, list[float], list[float], list[float]]:
    prices = inp.prices
    if not {"y", "x"} <= set(prices.columns):
        raise ConfigError(
            "La entrada del backtest debe tener las columnas de precios ejecutables «y» y «x».",
            code="ENTRADA_BACKTEST_INVALIDA",
        )
    if len(prices) == 0:
        raise DataError(
            "El segmento no tiene observaciones: no hay nada que simular.", code="SEGMENTO_VACIO"
        )
    if inp.close_at_end and len(prices) < CLOSE_AT_END_MIN_OBS:
        raise ConfigError(
            f"El cierre al final del tramo necesita al menos {CLOSE_AT_END_MIN_OBS} observaciones "
            "(la última entrada se decide en n−4 y la salida se decide en n−2 y se ejecuta en "
            f"n−1); hay {len(prices)}.",
            code="ENTRADA_BACKTEST_INVALIDA",
        )
    if not isinstance(prices.index, pd.DatetimeIndex):
        raise ConfigError(
            "Los precios del backtest deben estar indexados por fecha.",
            code="ENTRADA_BACKTEST_INVALIDA",
        )
    if not prices.index.is_monotonic_increasing or prices.index.has_duplicates:
        raise DataError(
            "Las fechas del segmento deben estar en orden creciente y sin duplicados.",
            code="FECHAS_INVALIDAS",
        )
    if not inp.z.index.equals(prices.index):
        raise ConfigError(
            "La serie z debe tener exactamente las mismas fechas que los precios del segmento.",
            code="ENTRADA_BACKTEST_INVALIDA",
        )
    if not math.isfinite(inp.beta):
        raise ConfigError(
            "El hedge ratio β no es un número finito.", code="ENTRADA_BACKTEST_INVALIDA"
        )
    py = prices["y"].to_numpy(dtype=float)
    px = prices["x"].to_numpy(dtype=float)
    bad = ~(np.isfinite(py) & np.isfinite(px) & (py > 0) & (px > 0))
    if bad.any():
        first = prices.index[int(np.argmax(bad))].date().isoformat()
        raise DataError(
            "Hay precios faltantes o no positivos en el segmento (primera fecha afectada: "
            f"{first}). El motor no rellena precios: revisa la validación de datos.",
            code="PRECIOS_INVALIDOS",
        )
    return prices.index, py.tolist(), px.tolist(), inp.z.to_numpy(dtype=float).tolist()


def _recalibration_error(message: str) -> ConfigError:
    return ConfigError(
        f"La tabla de la recalibración de β del backtest no es válida: {message}",
        code="ENTRADA_BACKTEST_INVALIDA",
    )


def _validate_recalibration(inp: BacktestInput) -> _RecalRows | None:
    """Comprueba el contrato de ``RecalibrationInput.frame`` y lo pasa a listas."""
    rec = inp.recalibration
    if rec is None:
        return None
    frame = rec.frame
    if not isinstance(frame, pd.DataFrame):
        raise _recalibration_error("debe ser una tabla (DataFrame).")
    missing = [c for c in RECALIBRATION_COLUMNS if c not in frame.columns]
    if missing:
        raise _recalibration_error(
            "faltan las columnas " + ", ".join(f"«{c}»" for c in missing) + "."
        )
    if not frame.index.equals(inp.prices.index):
        raise _recalibration_error(
            "debe tener exactamente las mismas fechas que los precios del segmento."
        )
    try:
        beta = frame["beta"].to_numpy(dtype=float)
        half_life = frame["half_life"].to_numpy(dtype=float)
        tramo = frame["tramo"].to_numpy(dtype=float)
        b_hat = (
            frame["b_hat"].to_numpy(dtype=float)
            if "b_hat" in frame.columns
            else np.full(len(frame), np.nan)
        )
    except (TypeError, ValueError) as exc:
        raise _recalibration_error(
            "«beta», «half_life», «tramo» y «b_hat» deben ser numéricas."
        ) from exc
    valid_col = frame["valid"]
    if valid_col.dtype != bool and not valid_col.isin([True, False]).all():
        raise _recalibration_error("«valid» debe ser verdadero o falso en cada fecha.")
    valid = valid_col.astype(bool).to_numpy()
    if not (np.isfinite(tramo).all() and (tramo == np.round(tramo)).all()):
        raise _recalibration_error("«tramo» debe ser un número entero en cada fecha.")
    if (np.diff(tramo) < 0).any():
        raise _recalibration_error("«tramo» no puede disminuir con el tiempo.")
    bad = valid & ~np.isfinite(beta)
    if bad.any():
        first = inp.prices.index[int(np.argmax(bad))].date().isoformat()
        raise _recalibration_error(
            f"un tramo válido necesita un β finito (primera fecha afectada: {first})."
        )
    return _RecalRows(
        beta=beta.tolist(),
        half_life=[float(h) if math.isfinite(h) else None for h in half_life],
        valid=[bool(v) for v in valid],
        tramo=[int(t) for t in tramo],
        b_hat=[float(b) if math.isfinite(b) else None for b in b_hat],
    )


class _Simulator:
    """Estado mutable de una simulación. Cada paso usa solo datos hasta el cierre actual."""

    def __init__(self, inp: BacktestInput, params: StrategyParams, costs: CostParams):
        self.inp = inp
        self.p = params
        self.c = costs
        self.index, self.py, self.px, self.z = _validate_input(inp)
        self.recal = _validate_recalibration(inp)
        # Motivo de cada tramo no válido (tabla C.2): solo para los textos cuando b̂ no se pudo
        # estimar (datos insuficientes); no interviene en ninguna decisión.
        self.recal_reasons = {
            s.k: s.reason
            for s in (inp.recalibration.segments if inp.recalibration is not None else ())
            if not s.valid and s.reason
        }
        self.n = len(self.py)
        self.max_bars = params.max_holding_bars(inp.half_life)
        self.capital0 = params.initial_capital
        # Palabra de los textos: un tramo del avance no es un segmento de la división (H34).
        self.unit = "segmento" if inp.segment is not None else "tramo"

        self.equity = params.initial_capital
        self.q_y = 0.0
        self.q_x = 0.0
        self.state = PositionState.FLAT
        self.pending: _Order | None = None
        self.trade: Trade | None = None
        self.entry_idx = -1
        self.realized = 0.0
        self.cooldown_until = -1  # primer cierre en que se puede volver a evaluar una entrada
        self.rearm_blocked: set[Side] = set()
        self.last_blocked: tuple[str, Side] | None = None
        # Operación abierta: tiempo máximo y tramo/β con que está cubierta la pierna x.
        self.trade_max_bars = self.max_bars
        self.hedge_tramo: int | None = None
        self.hedge_beta = inp.beta
        self.recal_failure: str | None = None  # ajuste no ejecutable → salida «recalibracion»
        self.rebalances: dict[int, TradeRebalance] = {}  # por trade_id (solo con recalibración)

        self.trades: list[Trade] = []
        self.events: list[Event] = []
        self.rows: dict[str, list] = {col: [] for col in DAILY_COLUMNS if col != "date"}

    # ------------------------------------------------------------------ bucle
    def run(self) -> tuple[pd.DataFrame, list[Trade], list[Event]]:
        for i in range(self.n):
            self._step(i)
        if self.trade is not None:
            self.trade.open_at_end = True
        columns = {col: self.rows[col] for col in DAILY_COLUMNS if col != "date"}
        columns["trade_id"] = pd.Series(self.rows["trade_id"], dtype=object)
        daily = pd.DataFrame({"date": self.index.to_numpy(), **columns}, columns=DAILY_COLUMNS)
        if self.recal is not None:
            tramo = self.recal.tramo
            daily["beta"] = self.recal.beta
            daily["tramo"] = tramo
            daily["z_tramo"] = [
                self.z[i] if i > 0 and tramo[i] != tramo[i - 1] else math.nan for i in range(self.n)
            ]
        return daily, self.trades, self.events

    def rebalance_summary(self) -> RebalanceSummary | None:
        """Resumen de los rebalanceos (None con β fijo)."""
        if self.recal is None:
            return None
        by_trade = [self.rebalances[t.trade_id] for t in self.trades]
        commission = sum(r.commission for r in by_trade)
        slippage = sum(r.slippage for r in by_trade)
        return RebalanceSummary(
            n_rebalances=sum(r.n_rebalances for r in by_trade),
            rebalance_commission=commission,
            rebalance_slippage=slippage,
            rebalance_costs=commission + slippage,
            by_trade=by_trade,
            segments=list(self.inp.recalibration.segments) if self.inp.recalibration else [],
        )

    def _step(self, i: int) -> None:
        notes: list[str] = []
        equity_prev = self.equity
        held = self.trade  # operación mantenida durante (i−1, i]
        gross = borrow = financing = 0.0
        if held is not None:
            py0, px0 = self.py[i - 1], self.px[i - 1]
            gross = self.q_y * (self.py[i] - py0) + self.q_x * (self.px[i] - px0)
            short_notional = sum(abs(q * p) for q, p in ((self.q_y, py0), (self.q_x, px0)) if q < 0)
            gross_prev = abs(self.q_y * py0) + abs(self.q_x * px0)
            days = (self.index[i] - self.index[i - 1]).days
            borrow, financing = carry_costs(short_notional, gross_prev, equity_prev, days, self.c)
            self._charge(held, gross=gross, borrow=borrow, financing=financing)

        commission = slippage = 0.0
        if self.pending is not None:
            commission, slippage = self._execute(i, equity_prev, notes)

        cost_total = commission + slippage + borrow + financing
        pnl_net = gross - cost_total
        self.equity = equity_prev + pnl_net
        if self.trade is not None:
            self.trade.bars_held = i - self.entry_idx

        price_y, price_x = self.py[i], self.px[i]
        gross_exposure = abs(self.q_y * price_y) + abs(self.q_x * price_x)
        net_exposure = self.q_y * price_y + self.q_x * price_x
        if gross_exposure == 0:
            leverage = 0.0
        elif self.equity > 0:
            leverage = gross_exposure / self.equity
        else:
            leverage = math.nan
        unrealized = self.trade.net_pnl if self.trade is not None else 0.0
        row_trade = held if held is not None else self.trade

        self._decide(i, gross_exposure, leverage, notes)

        row = self.rows
        row["z"].append(self.z[i])
        row["state"].append(self.state.value)
        row["q_y"].append(self.q_y)
        row["q_x"].append(self.q_x)
        row["price_y"].append(price_y)
        row["price_x"].append(price_x)
        row["pnl_gross"].append(gross)
        row["cost_commission"].append(commission)
        row["cost_slippage"].append(slippage)
        row["cost_borrow"].append(borrow)
        row["cost_financing"].append(financing)
        row["cost_total"].append(cost_total)
        row["pnl_net"].append(pnl_net)
        row["equity"].append(self.equity)
        row["gross_exposure"].append(gross_exposure)
        row["net_exposure"].append(net_exposure)
        row["leverage"].append(leverage)
        row["realized_cum"].append(self.realized)
        row["unrealized"].append(unrealized)
        row["trade_id"].append(row_trade.trade_id if row_trade is not None else None)
        row["event"].append(" | ".join(notes))

    # ------------------------------------------------------------- ejecución
    def _execute(self, i: int, equity_prev: float, notes: list[str]) -> tuple[float, float]:
        order, self.pending = self.pending, None
        assert order is not None
        if order.kind == "entrada":
            return self._execute_entry(i, order, equity_prev, notes)
        if order.kind == "salida":
            return self._execute_exit(i, order, notes)
        if order.kind == "ajuste":
            return self._execute_rebalance(i, order, equity_prev, notes)
        return self._execute_reduction(i, order, notes)

    def _execute_entry(
        self, i: int, order: _Order, equity_prev: float, notes: list[str]
    ) -> tuple[float, float]:
        side = order.side
        assert side is not None
        label = SIDE_LABELS[side]
        # Nocional decidido con el capital del cierre de la señal; cantidades al precio de ejecución.
        # Con β recalibrado, el β vigente en la señal (fila signal_idx).
        beta = self._beta_at(order.signal_idx)
        sizing = size_position(
            side, beta, self.inp.spread_type, self.py[i], self.px[i], equity_prev, self.p
        )
        if not sizing.executable:
            self._event(
                i,
                "senal_no_ejecutable",
                f"La entrada en {label} decidida el {self._date(order.signal_idx).isoformat()} no se "
                f"ejecutó: {' '.join(sizing.reasons)}",
                {"lado": side.value, "z_senal": self.z[order.signal_idx]},
            )
            notes.append(f"Entrada no ejecutada ({label})")
            return 0.0, 0.0

        trade = Trade(
            trade_id=len(self.trades) + 1,
            side=side,
            entry_signal_date=self._date(order.signal_idx),
            entry_date=self._date(i),
            entry_z=self.z[order.signal_idx],
            q_y=sizing.q_y,
            q_x=sizing.q_x,
            price_y_entry=self.py[i],
            price_x_entry=self.px[i],
        )
        self.trades.append(trade)
        self.trade = trade
        self.entry_idx = i
        self.state = STATE_FOR_SIDE[side]
        self.hedge_beta = beta
        self.recal_failure = None
        if self.recal is not None:
            # Tiempo máximo con la vida media del tramo de la señal de entrada.
            self.trade_max_bars = self.p.max_holding_bars(self.recal.half_life[order.signal_idx])
            self.hedge_tramo = self.recal.tramo[order.signal_idx]
            self.rebalances[trade.trade_id] = TradeRebalance(
                trade_id=trade.trade_id,
                n_rebalances=0,
                commission=0.0,
                slippage=0.0,
                costs=0.0,
                entry_tramo=self.hedge_tramo,
                max_holding_bars=self.trade_max_bars,
            )
        costs = self._trade_legs(i, sizing.q_y, sizing.q_x, trade)
        self.q_y, self.q_x = sizing.q_y, sizing.q_x
        if sizing.reduced:
            self._event(
                i,
                "tamano_reducido",
                f"Operación {trade.trade_id}: " + " ".join(sizing.reasons),
                {"objetivo": sizing.target_gross, "exposicion_bruta": sizing.gross_exposure},
            )
        notes.append(f"Entrada ejecutada: {label} (operación {trade.trade_id})")
        return costs

    def _execute_exit(self, i: int, order: _Order, notes: list[str]) -> tuple[float, float]:
        trade = self.trade
        reason = order.reason
        assert trade is not None and reason is not None
        costs = self._trade_legs(i, self.q_y, self.q_x, trade)
        trade.exit_date = self._date(i)
        trade.price_y_exit = self.py[i]
        trade.price_x_exit = self.px[i]
        trade.bars_held = i - self.entry_idx
        self.q_y = self.q_x = 0.0
        self.realized += trade.net_pnl
        self.trade = None
        self.hedge_tramo = None
        self.recal_failure = None
        if reason in STOP_REASONS and self.p.cooldown_bars > 0:
            self.state = PositionState.COOLDOWN
            self.cooldown_until = i + self.p.cooldown_bars
        else:
            self.state = PositionState.FLAT
        if self.p.rearm and reason in REARM_REASONS:
            self.rearm_blocked.add(trade.side)
        notes.append(f"Salida ejecutada: {EXIT_REASON_LABELS[reason]} (operación {trade.trade_id})")
        return costs

    def _execute_reduction(self, i: int, order: _Order, notes: list[str]) -> tuple[float, float]:
        trade = self.trade
        assert trade is not None
        costs = self._trade_legs(i, self.q_y - order.q_y, self.q_x - order.q_x, trade)
        self.q_y, self.q_x = order.q_y, order.q_x
        notes.append(f"Reducción por apalancamiento ejecutada (operación {trade.trade_id})")
        return costs

    def _execute_rebalance(
        self, i: int, order: _Order, equity_prev: float, notes: list[str]
    ) -> tuple[float, float]:
        """Ajuste de la pierna x al β del tramo nuevo (C.3): se mantiene q_y, con costes C1."""
        trade = self.trade
        assert trade is not None and order.tramo is not None
        p = self.p
        k, beta_k = order.tramo, order.beta
        price_y, price_x = self.py[i], self.px[i]
        if self.inp.spread_type == SpreadType.LOG:
            target_x = -beta_k * self.q_y * price_y / price_x
        else:
            target_x = -beta_k * self.q_y
        new_q_y, new_q_x = self.q_y, target_x
        gross = abs(new_q_y * price_y) + abs(new_q_x * price_x)
        cap = p.max_leverage * equity_prev
        factor = 1.0
        if gross > cap:
            # El objetivo supera el apalancamiento máximo: las dos piernas en la misma orden.
            factor = cap / gross if cap > 0 else 0.0
            new_q_y, new_q_x = new_q_y * factor, new_q_x * factor
        if p.integer_units:
            new_q_y, new_q_x = float(math.trunc(new_q_y)), float(math.trunc(new_q_x))
        if new_q_y == 0 or new_q_x == 0:
            why = (
                "al redondear a unidades enteras (hacia cero) una de las piernas queda en 0 "
                "unidades"
            )
            self.recal_failure = f"el ajuste a la recalibración {k} no es ejecutable: {why}"
            self._event(
                i,
                "rebalanceo_no_ejecutable",
                f"Operación {trade.trade_id}: el ajuste de la pierna x a la recalibración {k} "
                f"(β {_fmt(self.hedge_beta, 4)} → {_fmt(beta_k, 4)}) no se ejecutó: {why}. Se "
                "cierra la posición al cierre siguiente.",
                {"trade_id": trade.trade_id, "tramo": k, "beta_nuevo": beta_k},
            )
            notes.append(f"Rebalanceo de β no ejecutable (operación {trade.trade_id})")
            return 0.0, 0.0
        dq_y, dq_x = new_q_y - self.q_y, new_q_x - self.q_x
        commission, slippage = self._trade_legs(i, dq_y, dq_x, trade)
        beta_prev = self.hedge_beta
        self.q_y, self.q_x = new_q_y, new_q_x
        self.hedge_tramo, self.hedge_beta = k, beta_k
        record = self.rebalances[trade.trade_id]
        record.n_rebalances += 1
        record.commission += commission
        record.slippage += slippage
        record.costs = record.commission + record.slippage
        details = {
            "trade_id": trade.trade_id,
            "tramo": k,
            "beta_anterior": beta_prev,
            "beta_nuevo": beta_k,
            "delta_q_x": dq_x,
            "delta_q_y": dq_y,
            "comision": commission,
            "slippage": slippage,
        }
        message = (
            f"Operación {trade.trade_id}: recalibración {k}, β {_fmt(beta_prev, 4)} → "
            f"{_fmt(beta_k, 4)}. La pierna x pasa de {_fmt(self.q_x - dq_x, 4)} a "
            f"{_fmt(self.q_x, 4)} unidades (comisión {_fmt(commission)}, slippage "
            f"{_fmt(slippage)})."
        )
        if factor < 1.0:
            details["factor_apalancamiento"] = factor
            message += (
                f" El objetivo superaba el apalancamiento máximo ({_fmt(p.max_leverage)}×): "
                f"las dos piernas se reducen un {_fmt((1 - factor) * 100, 1)} % en la misma orden."
            )
        self._event(i, "rebalanceo_beta", message, details)
        notes.append(f"Rebalanceo de β ejecutado: recalibración {k} (operación {trade.trade_id})")
        return commission, slippage

    def _trade_legs(self, i: int, dq_y: float, dq_x: float, trade: Trade) -> tuple[float, float]:
        """Costes de transacción de operar |Δq| en cada pierna al cierre i (atribuidos a ``trade``)."""
        notional_y = abs(dq_y) * self.py[i]
        notional_x = abs(dq_x) * self.px[i]
        com_y, slip_y = transaction_costs(notional_y, self.inp.leg_y.asset_class, self.c)
        com_x, slip_x = transaction_costs(notional_x, self.inp.leg_x.asset_class, self.c)
        trade.notional_traded += notional_y + notional_x
        self._charge(trade, commission=com_y + com_x, slippage=slip_y + slip_x)
        return com_y + com_x, slip_y + slip_x

    def _charge(
        self,
        trade: Trade,
        *,
        gross: float = 0.0,
        commission: float = 0.0,
        slippage: float = 0.0,
        borrow: float = 0.0,
        financing: float = 0.0,
    ) -> None:
        trade.gross_pnl += gross
        trade.commission += commission
        trade.slippage += slippage
        trade.borrow += borrow
        trade.financing += financing
        trade.total_costs = trade.commission + trade.slippage + trade.borrow + trade.financing
        trade.net_pnl = trade.gross_pnl - trade.total_costs
        trade.return_on_capital = trade.net_pnl / self.capital0

    # -------------------------------------------------------------- decisión
    def _decide(self, i: int, gross_exposure: float, leverage: float, notes: list[str]) -> None:
        z = self.z[i]
        for side in sorted(self.rearm_blocked):
            if rearm_cleared(side, z, self.p):
                self.rearm_blocked.discard(side)
                notes.append(f"Rearme liberado: {SIDE_LABELS[side]}")
        if self.state == PositionState.COOLDOWN and i >= self.cooldown_until:
            self.state = PositionState.FLAT
        if self.recal is not None and i > 0 and self.recal.tramo[i] != self.recal.tramo[i - 1]:
            notes.append(self._new_tramo_note(i))
        if i == self.n - 1:
            # En el último cierre no se crean órdenes, pero un capital agotado se registra.
            if self.trade is not None and self.equity <= 0:
                self._event(
                    i,
                    "capital_agotado",
                    f"Operación {self.trade.trade_id}: el capital del par llegó a "
                    f"{_fmt(self.equity)} en el último cierre del {self.unit} con la posición "
                    "abierta; ya no queda un cierre siguiente para ejecutar la salida forzada.",
                    {"capital": self.equity},
                )
            return
        if self.trade is not None:
            self.last_blocked = None
            self._decide_with_position(i, z, gross_exposure, leverage, notes)
        else:
            self._decide_entry(i, z, notes)

    def _decide_with_position(
        self, i: int, z: float, gross_exposure: float, leverage: float, notes: list[str]
    ) -> None:
        trade = self.trade
        assert trade is not None
        p = self.p
        active = active_exit_conditions(
            trade.side, z, trade.net_pnl, i - self.entry_idx, self.trade_max_bars, p
        )
        if self.equity <= 0:
            active = [ExitReason.FORCED, *active]
            self._event(
                i,
                "capital_agotado",
                f"Operación {trade.trade_id}: el capital del par llegó a {_fmt(self.equity)} con la posición "
                "abierta; se fuerza la salida al cierre siguiente y no se abrirán nuevas posiciones.",
                {"capital": self.equity},
            )
        recal_detail: str | None = None
        rebalance: _Order | None = None
        if self.recal is not None:
            recal_detail, rebalance = self._recalibration_check(i, trade)
            if recal_detail is not None:
                active.append(ExitReason.RECALIBRATION)
        if self.inp.close_at_end and i == self.n - 2:
            active.append(ExitReason.END_OF_WINDOW)
        active = by_priority(active)
        if not active and rebalance is not None:
            # Tramo nuevo válido y ninguna salida activa: ajuste de la pierna x (un solo hueco).
            self.pending = rebalance
            notes.append(
                f"Ajuste de la pierna x a la recalibración {rebalance.tramo} pendiente (β de la "
                f"posición: {_fmt(self.hedge_beta, 4)})"
            )
            return
        if not active and leverage > p.max_leverage * (1 + LEVERAGE_TOLERANCE):
            factor = p.max_leverage * self.equity / gross_exposure
            new_q_y, new_q_x = self.q_y * factor, self.q_x * factor
            if p.integer_units:
                new_q_y, new_q_x = float(math.trunc(new_q_y)), float(math.trunc(new_q_x))
            details = {"apalancamiento": leverage, "maximo": p.max_leverage, "factor": factor}
            if new_q_y == 0 or new_q_x == 0:
                active = [ExitReason.FORCED]
                self._event(
                    i,
                    "reduccion_apalancamiento",
                    f"Operación {trade.trade_id}: el apalancamiento ({_fmt(leverage)}×) supera el máximo "
                    f"({_fmt(p.max_leverage)}×) y reducirlo dejaría una pierna en 0 unidades enteras; "
                    "se cierra la posición al cierre siguiente.",
                    details,
                )
            else:
                self.pending = _Order("reduccion", i, q_y=new_q_y, q_x=new_q_x)
                self._event(
                    i,
                    "reduccion_apalancamiento",
                    f"Operación {trade.trade_id}: el apalancamiento ({_fmt(leverage)}×) supera el máximo "
                    f"({_fmt(p.max_leverage)}×); ambas piernas se reducen un {_fmt((1 - factor) * 100, 1)} % "
                    "al cierre siguiente, con costes.",
                    details,
                )
                notes.append(
                    f"Apalancamiento {_fmt(leverage)}× > {_fmt(p.max_leverage)}×: reducción pendiente"
                )
                return

        reason = select_exit(active)
        if reason is None:
            return
        self.pending = _Order("salida", i, reason=reason)
        self.state = PositionState.CLOSING
        trade.exit_signal_date = self._date(i)
        trade.exit_z = z
        trade.active_exit_conditions = list(active)
        trade.exit_reason = reason
        note = f"Señal de salida: {EXIT_REASON_LABELS[reason]}"
        if len(active) > 1:
            note += f" (condiciones activas: {', '.join(EXIT_REASON_LABELS[r] for r in active)})"
        notes.append(note)
        if recal_detail is not None:
            k = self.recal.tramo[i] if self.recal is not None else None
            self._event(
                i,
                "salida_recalibracion",
                f"Operación {trade.trade_id}: {recal_detail}; se cierra la posición al cierre "
                f"siguiente{self._priority_text(reason, ExitReason.RECALIBRATION)}.",
                {"trade_id": trade.trade_id, "tramo": k, "motivo": recal_detail},
            )
        if ExitReason.END_OF_WINDOW in active:
            self._event(
                i,
                "fin_de_ventana",
                f"Operación {trade.trade_id}: fin de la ventana; la posición se cierra en el último "
                f"cierre del {self.unit}, sin dejar resultados no realizados"
                f"{self._priority_text(reason, ExitReason.END_OF_WINDOW)}.",
                {"trade_id": trade.trade_id},
            )

    @staticmethod
    def _priority_text(applied: ExitReason, own: ExitReason) -> str:
        """Coletilla cuando la salida aplicada es otra condición de mayor prioridad."""
        if applied == own:
            return ""
        return f" (se aplica «{EXIT_REASON_LABELS[applied]}», de mayor prioridad)"

    def _decide_entry(self, i: int, z: float, notes: list[str]) -> None:
        side = entry_signal(z, self.p)
        if side is None:
            self.last_blocked = None
            return
        blocked = self._entry_block(i, side, z)
        if blocked is not None:
            kind, message, note = blocked
            notes.append(note)
            if self.last_blocked != (kind, side):
                self._event(i, kind, message, {"lado": side.value, "z": z})
            self.last_blocked = (kind, side)
            return
        self.last_blocked = None
        self.pending = _Order("entrada", i, side=side)
        notes.append(
            f"Señal de entrada: {SIDE_LABELS[side]} (z = {_fmt(z)}); se ejecuta al cierre siguiente"
        )

    def _recalibration_check(self, i: int, trade: Trade) -> tuple[str | None, _Order | None]:
        """Con posición abierta y β recalibrado: (detalle de la salida «recalibracion» o None,
        orden de ajuste o None). Solo lee la fila i."""
        rec = self.recal
        assert rec is not None
        k = rec.tramo[i]
        if not rec.valid[i]:
            return self._no_reversion_detail(i), None
        if self.recal_failure is not None:
            return self.recal_failure, None
        if k == self.hedge_tramo:
            return None, None
        beta_k = rec.beta[i]
        if beta_k == 0:
            return (
                f"con el β de la recalibración {k} (β = 0) la pierna x quedaría en 0 unidades",
                None,
            )
        if not self.p.allow_short and requires_short(trade.side, beta_k):
            return (
                f"el β de la recalibración {k} ({_fmt(beta_k, 4)}) cambia el signo de la "
                f"cobertura y exigiría vender en corto {self.inp.leg_x.symbol}, con las ventas en "
                "corto desactivadas",
                None,
            )
        return None, _Order("ajuste", i, tramo=k, beta=beta_k)

    def _b_hat_text(self, i: int) -> str:
        assert self.recal is not None
        b_hat = self.recal.b_hat[i]
        return f"b̂ = {_fmt(b_hat, 4)}" if b_hat is not None else "b̂ no estimable"

    def _missing_b_hat_reason(self, i: int) -> str:
        """Por qué no hay b̂ en el tramo de la fila i: su motivo de la tabla C.2 (p. ej. «datos
        insuficientes: …») o, sin tabla, «b̂ no estimable». Nunca «sin reversión»: sin b̂ no se
        sabe si el spread revierte."""
        assert self.recal is not None
        return self.recal_reasons.get(self.recal.tramo[i]) or "b̂ no estimable"

    def _no_reversion_detail(self, i: int) -> str:
        """Detalle de la salida «recalibracion» por un tramo no válido (C.3): sin reversión si
        b̂ se estimó; si no, el motivo del tramo (datos insuficientes)."""
        assert self.recal is not None
        k = self.recal.tramo[i]
        if self.recal.b_hat[i] is None:
            return f"la recalibración {k} no es válida ({self._missing_b_hat_reason(i)})"
        return f"sin reversión estimable en la recalibración {k} ({self._b_hat_text(i)})"

    def _new_tramo_note(self, i: int) -> str:
        rec = self.recal
        assert rec is not None
        if rec.valid[i]:
            return f"Recalibración {rec.tramo[i]}: β = {_fmt(rec.beta[i], 4)}"
        why = (
            f"sin reversión estimable ({self._b_hat_text(i)})"
            if rec.b_hat[i] is not None
            else self._missing_b_hat_reason(i)
        )
        return f"Recalibración {rec.tramo[i]} no válida: {why}; sin entradas en este tramo"

    def _beta_at(self, i: int) -> float:
        """β vigente en la fila i: el del tramo con recalibración, el fijo sin ella."""
        if self.recal is None:
            return self.inp.beta
        return self.recal.beta[i]

    def _entry_block(self, i: int, side: Side, z: float) -> tuple[str, str, str] | None:
        """(tipo de evento, mensaje, nota corta) si la señal de entrada no puede generar orden."""
        label = SIDE_LABELS[side]
        p = self.p
        if self.state == PositionState.COOLDOWN:
            remaining = self.cooldown_until - i
            return (
                "senal_ignorada_enfriamiento",
                f"Señal de {label} (z = {_fmt(z)}) ignorada: enfriamiento tras un stop. Las señales "
                f"de entrada se ignoran durante {remaining} cierre(s) más, incluido este.",
                "Señal ignorada: enfriamiento",
            )
        if self.equity <= 0:
            return (
                "capital_agotado",
                f"Señal de {label} ignorada: el capital del par es {_fmt(self.equity)}; no se abren "
                "nuevas posiciones.",
                "Señal ignorada: capital agotado",
            )
        if side in self.rearm_blocked:
            return (
                "rearme_bloqueado",
                f"Señal de {label} (z = {_fmt(z)}) ignorada por la regla de rearme: tras una salida por "
                f"stop o por tiempo máximo de este lado, z debe volver dentro de ±{_fmt(p.entry_z)} antes "
                "de entrar otra vez por el mismo lado.",
                "Señal bloqueada por rearme",
            )
        if self.recal is not None and not self.recal.valid[i]:
            return (
                "senal_ignorada_recalibracion",
                f"Señal de {label} (z = {_fmt(z)}) ignorada: {self._no_reversion_detail(i)}; no se "
                "abren posiciones mientras el tramo no sea válido.",
                "Señal ignorada: tramo de la recalibración no válido",
            )
        beta = self._beta_at(i)
        if not p.allow_short and requires_short(side, beta):
            short_y, short_x = short_legs(side, beta)
            legs = [
                leg.symbol
                for leg, short in ((self.inp.leg_y, short_y), (self.inp.leg_x, short_x))
                if short
            ]
            return (
                "senal_no_ejecutable",
                f"Señal de {label} (z = {_fmt(z)}) no ejecutable: habría que vender en corto "
                f"{' y '.join(legs)} y las ventas en corto están desactivadas. {PAIRS_NEED_BOTH_LEGS}",
                "Señal no ejecutable (sin ventas en corto)",
            )
        if self.inp.close_at_end and i >= self.n - 3:
            return (
                "entrada_omitida_fin_de_ventana",
                f"Señal de {label} (z = {_fmt(z)}) omitida: quedan menos de tres cierres hasta el "
                f"final del {self.unit}; la operación duraría como mucho una barra y solo pagaría "
                "los costes de ida y vuelta.",
                "Entrada omitida: fin de ventana",
            )
        return None

    # ------------------------------------------------------------- utilidades
    def _date(self, i: int) -> date:
        return self.index[i].date()

    def _event(self, i: int, kind: str, message: str, details: dict) -> None:
        self.events.append(Event(date=self._date(i), kind=kind, message=message, details=details))


def _crypto_short_symbols(inp: BacktestInput, trades: list[Trade]) -> list[str]:
    """Piernas cripto que alguna operación dejó en corto (cantidad de entrada < 0)."""
    symbols: list[str] = []
    for leg, short in (
        (inp.leg_y, any(t.q_y < 0 for t in trades)),
        (inp.leg_x, any(t.q_x < 0 for t in trades)),
    ):
        if short and leg.asset_class == AssetClass.CRYPTO and leg.symbol not in symbols:
            symbols.append(leg.symbol)
    return symbols


def _result_warnings(
    inp: BacktestInput,
    params: StrategyParams,
    trades: list[Trade],
    events: list[Event],
    daily: pd.DataFrame,
) -> list[str]:
    warnings: list[str] = []
    if inp.segment == Segment.TRAIN:
        warnings.append(
            "Formación: resultado DENTRO DE MUESTRA (α, β y el OU se estimaron con estos mismos datos). "
            "Es solo ilustrativo y tiende a verse mejor de lo que sería fuera de muestra."
        )
    if inp.origin == DataOrigin.SYNTHETIC:
        warnings.append("Datos SINTÉTICOS: no son precios históricos.")
    unit = "segmento" if inp.segment is not None else "tramo"
    limit = params.stop_loss_pct * params.initial_capital
    for t in trades:
        if t.exit_reason == ExitReason.STOP_MONEY and t.net_pnl < -limit:
            warnings.append(
                f"Operación {t.trade_id}: el stop monetario se activó, pero la pérdida final "
                f"({_fmt(-t.net_pnl)}) superó el límite ({_fmt(limit)}) porque la salida se ejecuta al "
                "cierre siguiente; con saltos de precio la pérdida real puede ser mayor que el límite."
            )
        if t.open_at_end:
            warnings.append(
                f"La operación {t.trade_id} quedó abierta al final del {unit}: su resultado figura "
                "como no realizado (no se fuerza el cierre)."
            )
    n_not_exec = sum(e.kind == "senal_no_ejecutable" for e in events)
    if n_not_exec:
        warnings.append(f"Se registraron {n_not_exec} señales no ejecutables (ver eventos).")
    exhausted = bool((daily["equity"] <= 0).any()) if len(daily) else False
    if exhausted or any(e.kind == "capital_agotado" for e in events):
        warnings.append(
            CAPITAL_EXHAUSTED_WARNING
            if inp.segment is not None
            else CAPITAL_EXHAUSTED_WARNING_TRAMO
        )
    crypto_shorts = _crypto_short_symbols(inp, trades)
    if crypto_shorts:
        warnings.append(CRYPTO_SHORT_WARNING.format(symbols=", ".join(crypto_shorts)))
    return warnings


def run_backtest(inp: BacktestInput, params: StrategyParams, costs: CostParams) -> BacktestResult:
    sim = _Simulator(inp, params, costs)
    daily, trades, events = sim.run()
    metrics = compute_metrics(
        daily, trades, params.initial_capital, periods_per_year(inp.calendar), inp.calendar
    )
    return BacktestResult(
        segment=inp.segment,
        daily=daily,
        trades=trades,
        events=events,
        metrics=metrics,
        params=params,
        costs=costs,
        max_holding_bars=sim.max_bars,
        leg_y=inp.leg_y,
        leg_x=inp.leg_x,
        beta=inp.beta,
        spread_type=inp.spread_type,
        calendar=inp.calendar,
        origin=inp.origin,
        warnings=_result_warnings(inp, params, trades, events, daily),
        rebalancing=sim.rebalance_summary(),
    )
