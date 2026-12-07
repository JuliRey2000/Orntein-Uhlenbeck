"""β recalibrado por tramos en el motor (fase 4, sección C.3, H18 y H32).

La tabla de la recalibración (``RecalibrationInput.frame``) se construye a mano: aquí solo se
prueba el motor (β vigente, rebalanceo de la pierna x con costes C1, salida «recalibracion»,
tiempo máximo por operación, resumen ``rebalancing`` y columnas diarias extra). El cálculo de
los tramos es de ``model/recalibration.py``.
"""

from __future__ import annotations

import dataclasses
import math
from collections.abc import Sequence
from datetime import date

import numpy as np
import pandas as pd
import pytest
from backtest_helpers import NO_COSTS, SimPair, make_input

from mrlab.backtest.engine import (
    DAILY_COLUMNS,
    RECALIBRATION_DAILY_COLUMNS,
    BacktestInput,
    BacktestResult,
    RebalanceSummary,
    RecalibrationInput,
    RecalibrationSegment,
    TradeRebalance,
    run_backtest,
)
from mrlab.domain.errors import ConfigError
from mrlab.domain.models import SpreadType
from mrlab.strategy.params import CostParams, StrategyParams
from mrlab.strategy.state_machine import ExitReason, Side

P = StrategyParams()  # entrada 2, salida 0,5, stop 3,5
ONLY_TRADING = CostParams(borrow_rate_annual=0.0, financing_rate_annual=0.0)  # 5 + 5 pb
BPS = 5.0 / 10_000.0
ABS = 1e-7
COST_COLUMNS = ["cost_commission", "cost_slippage", "cost_borrow", "cost_financing"]


def recal_input(
    index: pd.DatetimeIndex,
    beta: float | Sequence[float],
    tramo: Sequence[int],
    *,
    valid: bool | Sequence[bool] = True,
    half_life: float | Sequence[float] = 10.0,
    b_hat: float | Sequence[float] | None = None,
    segments: Sequence[RecalibrationSegment] = (),
) -> RecalibrationInput:
    n = len(index)

    def full(value, dtype):
        return np.broadcast_to(np.asarray(value, dtype=dtype), (n,)).copy()

    frame = pd.DataFrame(
        {
            "beta": full(beta, float),
            "half_life": full(half_life, float),
            "valid": full(valid, bool),
            "tramo": full(tramo, int),
        },
        index=index,
    )
    if b_hat is not None:
        frame["b_hat"] = full(b_hat, float)
    return RecalibrationInput(frame=frame, segments=tuple(segments))


def with_recal(inp: BacktestInput, beta, tramo, **kw) -> BacktestInput:
    return dataclasses.replace(inp, recalibration=recal_input(inp.prices.index, beta, tramo, **kw))


def events_of(res: BacktestResult, kind: str):
    return [e for e in res.events if e.kind == kind]


# --------------------------------------------------------------------- caso hecho a mano
Z_HELD = [0.0, 0.0, 2.4, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5]
PY = [100.0, 101.0, 102.0, 104.0, 103.0, 102.0, 105.0, 104.0, 103.0, 102.0]
PX = [50.0, 50.5, 51.0, 52.0, 51.5, 51.0, 53.0, 52.0, 51.5, 51.0]
TRAMO = [0] * 5 + [1] * 5  # el tramo 1 empieza en la fila 5 (decisión) → ajuste en la 6
BETA = [1.0] * 5 + [1.5] * 5


def test_rebalanceo_en_log_hecho_a_mano():
    """β 1 → 1,5 (log): se mantiene q_y; q_x* = −1,5·q_y·P_y/P_x con los precios de t+1 y el coste
    es (c + s_x)·|Δq_x|·P_x."""
    inp = with_recal(make_input(Z_HELD, PY, PX), BETA, TRAMO)
    res = run_backtest(inp, P, ONLY_TRADING)
    d, dates = res.daily, res.daily["date"].dt.date
    (trade,) = res.trades
    # Entrada: señal en 2 (β del tramo 0), ejecución en 3 con el nocional decidido en 2.
    q_y = -5_000.0 / PY[3]
    q_x = 5_000.0 / PX[3]
    assert (trade.q_y, trade.q_x) == pytest.approx((q_y, q_x))
    # Decisión en 5 (primer día del tramo 1), ejecución en 6 con los precios de 6.
    target_x = -1.5 * q_y * PY[6] / PX[6]
    delta_x = target_x - q_x
    assert d.loc[5, "q_x"] == pytest.approx(q_x)
    assert d.loc[6, "q_y"] == d.loc[5, "q_y"] == pytest.approx(q_y)  # q_y se mantiene
    assert d.loc[6, "q_x"] == pytest.approx(target_x)
    assert d.loc[6, "cost_commission"] == pytest.approx(BPS * abs(delta_x) * PX[6])
    assert d.loc[6, "cost_slippage"] == pytest.approx(BPS * abs(delta_x) * PX[6])
    # El PnL siguiente usa las cantidades nuevas.
    assert d.loc[7, "pnl_gross"] == pytest.approx(
        q_y * (PY[7] - PY[6]) + target_x * (PX[7] - PX[6])
    )

    (ev,) = events_of(res, "rebalanceo_beta")
    assert ev.date == dates[6]
    det = ev.details
    assert (det["trade_id"], det["tramo"]) == (1, 1)
    assert (det["beta_anterior"], det["beta_nuevo"]) == (1.0, 1.5)
    assert det["delta_q_x"] == pytest.approx(delta_x)
    assert det["delta_q_y"] == 0.0
    assert det["comision"] == pytest.approx(BPS * abs(delta_x) * PX[6])
    assert det["slippage"] == pytest.approx(BPS * abs(delta_x) * PX[6])
    assert "factor_apalancamiento" not in det
    assert "Ajuste de la pierna x a la recalibración 1 pendiente" in d.loc[5, "event"]
    assert "Recalibración 1: β = 1,5000" in d.loc[5, "event"]
    assert "Rebalanceo de β ejecutado" in d.loc[6, "event"]

    # Costes atribuidos a la operación (C3) y nocional operado.
    entry_notional = abs(q_y) * PY[3] + abs(q_x) * PX[3]
    assert trade.commission == pytest.approx(BPS * entry_notional + det["comision"])
    assert trade.notional_traded == pytest.approx(entry_notional + abs(delta_x) * PX[6])
    assert trade.q_x == pytest.approx(q_x)  # Trade guarda las cantidades de ENTRADA

    rb = res.rebalancing
    assert isinstance(rb, RebalanceSummary)
    assert rb.n_rebalances == 1
    assert rb.rebalance_commission == pytest.approx(det["comision"])
    assert rb.rebalance_slippage == pytest.approx(det["slippage"])
    assert rb.rebalance_costs == pytest.approx(det["comision"] + det["slippage"])
    assert rb.by_trade == [
        TradeRebalance(
            trade_id=1,
            n_rebalances=1,
            commission=det["comision"],
            slippage=det["slippage"],
            costs=det["comision"] + det["slippage"],
            entry_tramo=0,
            max_holding_bars=30,
        )
    ]
    assert rb.segments == []


def test_columnas_diarias_extra_solo_con_recalibracion():
    inp = make_input(Z_HELD, PY, PX)
    fixed = run_backtest(inp, P, ONLY_TRADING)
    assert list(fixed.daily.columns) == DAILY_COLUMNS
    assert fixed.rebalancing is None
    res = run_backtest(with_recal(inp, BETA, TRAMO), P, ONLY_TRADING)
    assert list(res.daily.columns) == DAILY_COLUMNS + list(RECALIBRATION_DAILY_COLUMNS)
    assert res.daily["beta"].tolist() == BETA
    assert res.daily["tramo"].tolist() == TRAMO
    # z_tramo marca el salto de z en el primer día de cada tramo nuevo (NaN en el resto).
    marked = res.daily["z_tramo"].notna()
    assert marked.tolist() == [i == 5 for i in range(len(Z_HELD))]
    assert res.daily.loc[5, "z_tramo"] == Z_HELD[5]


def test_rebalanceo_con_spread_en_precios():
    """En precios, q_x* = −β_k·q_y (unidades)."""
    inp = with_recal(make_input(Z_HELD, PY, PX, spread_type=SpreadType.PRICE), BETA, TRAMO)
    res = run_backtest(inp, P, ONLY_TRADING)
    d = res.daily
    q_y = d.loc[5, "q_y"]
    assert q_y == pytest.approx(-10_000.0 / (PY[3] + PX[3]))
    assert d.loc[6, "q_y"] == q_y
    assert d.loc[6, "q_x"] == pytest.approx(-1.5 * q_y)
    delta_x = -1.5 * q_y - d.loc[5, "q_x"]
    assert d.loc[6, "cost_commission"] == pytest.approx(BPS * abs(delta_x) * PX[6])


def test_rebalanceo_que_supera_el_apalancamiento_escala_las_dos_piernas():
    params = StrategyParams(max_leverage=1.2)
    beta = [1.0] * 5 + [3.0] * 5
    inp = with_recal(make_input(Z_HELD, PY, PX), beta, TRAMO)
    res = run_backtest(inp, params, ONLY_TRADING)
    d = res.daily
    q_y, q_x = d.loc[5, "q_y"], d.loc[5, "q_x"]
    target_x = -3.0 * q_y * PY[6] / PX[6]
    gross = abs(q_y) * PY[6] + abs(target_x) * PX[6]
    cap = 1.2 * d.loc[5, "equity"]
    factor = cap / gross
    assert factor < 1
    assert d.loc[6, "q_y"] == pytest.approx(q_y * factor)
    assert d.loc[6, "q_x"] == pytest.approx(target_x * factor)
    assert abs(d.loc[6, "q_y"]) * PY[6] + abs(d.loc[6, "q_x"]) * PX[6] == pytest.approx(cap)
    traded = abs(q_y * factor - q_y) * PY[6] + abs(target_x * factor - q_x) * PX[6]
    assert d.loc[6, "cost_commission"] == pytest.approx(BPS * traded)
    (ev,) = events_of(res, "rebalanceo_beta")
    assert ev.details["factor_apalancamiento"] == pytest.approx(factor)
    assert ev.details["delta_q_y"] == pytest.approx(q_y * factor - q_y)
    assert "apalancamiento máximo" in ev.message
    assert events_of(res, "reduccion_apalancamiento") == []  # un solo hueco: la misma orden


# ------------------------------------------------------------------ salida «recalibracion»
def test_tramo_no_valido_cierra_la_posicion_y_bloquea_entradas():
    nan = math.nan
    z = [0.0, 0.0, 2.4, 1.5, 1.5, nan, nan, nan, 2.6, 1.5, 1.5, 1.5]
    tramo = [0] * 5 + [1] * 3 + [2] * 4
    valid = [True] * 5 + [False] * 3 + [True] * 4
    inp = with_recal(make_input(z), 1.0, tramo, valid=valid, b_hat=[0.9] * 5 + [1.02] * 7)
    res = run_backtest(inp, P, NO_COSTS)
    dates = res.daily["date"].dt.date
    first, second = res.trades
    assert first.exit_reason == ExitReason.RECALIBRATION
    assert first.active_exit_conditions == [ExitReason.RECALIBRATION]
    assert (first.exit_signal_date, first.exit_date) == (dates[5], dates[6])
    (ev,) = events_of(res, "salida_recalibracion")
    assert ev.date == dates[5]
    assert "sin reversión estimable en la recalibración 1 (b̂ = 1,0200)" in ev.message
    assert ev.details["tramo"] == 1
    assert "Recalibración 1 no válida" in res.daily.loc[5, "event"]
    # Sin entradas mientras el tramo no es válido; en el tramo 2 (válido) se vuelve a entrar.
    assert second.entry_signal_date == dates[8] and second.entry_date == dates[9]
    assert events_of(res, "rebalanceo_beta") == []
    assert res.rebalancing is not None and res.rebalancing.n_rebalances == 0


def _segment(k: int, valid: bool, reason: str | None = None) -> RecalibrationSegment:
    return RecalibrationSegment(
        k=k,
        estimation_start=date(2020, 1, 1),
        estimation_end=date(2020, 1, 1),
        valid=valid,
        reason=reason,
    )


def test_tramo_sin_datos_suficientes_no_se_atribuye_a_la_falta_de_reversion():
    """B4 (revisión de la fase 4, ronda 2): un tramo no válido por datos insuficientes no tiene
    b̂. El evento y la salida dicen su motivo, no «sin reversión estimable (b̂ no estimable)»."""
    nan = math.nan
    reason = (
        "datos insuficientes: la ventana de 2.520 observaciones empezaría antes del primer dato "
        "del par (hasta 2020-01-01 solo hay 900)"
    )
    z = [0.0, 0.0, 2.4, 1.5, 1.5, nan, nan, nan, 2.6, 1.5, 1.5, 1.5]
    tramo = [0] * 5 + [1] * 3 + [2] * 4
    valid = [True] * 5 + [False] * 3 + [True] * 4
    inp = with_recal(
        make_input(z),
        1.0,
        tramo,
        valid=valid,
        b_hat=[0.9] * 5 + [nan] * 3 + [0.9] * 4,
        segments=[_segment(0, True), _segment(1, False, reason), _segment(2, True)],
    )
    res = run_backtest(inp, P, NO_COSTS)
    (ev,) = events_of(res, "salida_recalibracion")
    assert f"la recalibración 1 no es válida ({reason})" in ev.message
    assert "sin reversión" not in ev.message
    event = res.daily.loc[5, "event"]
    assert f"Recalibración 1 no válida: {reason}; sin entradas en este tramo" in event
    assert "sin reversión" not in event

    # Sin la tabla de tramos (el motor usado a mano), «b̂ no estimable», sin culpar a la reversión.
    bare = with_recal(
        make_input(z), 1.0, tramo, valid=valid, b_hat=[0.9] * 5 + [nan] * 3 + [0.9] * 4
    )
    res = run_backtest(bare, P, NO_COSTS)
    assert "Recalibración 1 no válida: b̂ no estimable;" in res.daily.loc[5, "event"]
    (ev,) = events_of(res, "salida_recalibracion")
    assert "la recalibración 1 no es válida (b̂ no estimable)" in ev.message


def test_senal_con_z_finito_en_un_tramo_no_valido_se_ignora():
    """Defensa: aunque z fuera finito en un tramo no válido, no se abre posición."""
    z = [0.0, 0.0, 2.6, 2.6, 2.6, 0.0, 2.6, 0.0]
    tramo = [0, 0, 1, 1, 1, 2, 2, 2]
    valid = [True, True, False, False, False, True, True, True]
    res = run_backtest(with_recal(make_input(z), 1.0, tramo, valid=valid), P, NO_COSTS)
    dates = res.daily["date"].dt.date
    (ignored,) = events_of(res, "senal_ignorada_recalibracion")
    assert ignored.date == dates[2]
    assert "b̂ no estimable" in ignored.message
    (trade,) = res.trades
    assert trade.entry_signal_date == dates[6]


def test_cambio_de_signo_sin_ventas_en_corto_provoca_la_salida():
    """β −0,5 → +0,8 con un largo spread (dos piernas largas) y sin cortos: el ajuste exigiría
    vender x en corto → salida «recalibracion»."""
    z = [0.0, 0.0, -2.4, -1.5, -1.5, -1.5, -1.5, -1.5]
    tramo = [0] * 5 + [1] * 3
    beta = [-0.5] * 5 + [0.8] * 3
    inp = with_recal(make_input(z, beta=-0.5), beta, tramo)
    res = run_backtest(inp, StrategyParams(allow_short=False), NO_COSTS)
    (trade,) = res.trades
    assert trade.side == Side.LONG and trade.q_y > 0 and trade.q_x > 0
    assert trade.exit_reason == ExitReason.RECALIBRATION
    (ev,) = events_of(res, "salida_recalibracion")
    assert "cambia el signo de la cobertura" in ev.message and "BBB" in ev.message
    assert events_of(res, "rebalanceo_beta") == []
    # Con ventas en corto, el ajuste sí se ejecuta y la pierna x pasa a corta.
    allowed = run_backtest(inp, P, NO_COSTS)
    assert len(events_of(allowed, "rebalanceo_beta")) == 1
    assert allowed.daily.loc[6, "q_x"] < 0
    assert allowed.trades[0].exit_reason is None and allowed.trades[0].open_at_end


def test_ajuste_con_unidades_enteras_que_deja_x_en_cero_provoca_la_salida():
    z = [0.0, 0.0, 2.4, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5]
    beta = [1.0] * 5 + [0.1] * 5
    inp = with_recal(make_input(z, 100.0, 1_000.0), beta, TRAMO)
    res = run_backtest(inp, StrategyParams(integer_units=True), NO_COSTS)
    d, dates = res.daily, res.daily["date"].dt.date
    (trade,) = res.trades
    assert (trade.q_y, trade.q_x) == (-50.0, 5.0)
    # q_x* = −0,1·(−50)·100/1.000 = 0,5 → 0 unidades enteras: el ajuste no se ejecuta en 6 …
    (failed,) = events_of(res, "rebalanceo_no_ejecutable")
    assert failed.date == dates[6]
    assert d.loc[6, "q_x"] == 5.0 and d.loc[6, "cost_commission"] == 0.0
    # … y la salida «recalibracion» se decide en ese mismo cierre y se ejecuta en el siguiente.
    assert trade.exit_reason == ExitReason.RECALIBRATION
    assert (trade.exit_signal_date, trade.exit_date) == (dates[6], dates[7])
    (ev,) = events_of(res, "salida_recalibracion")
    assert "no es ejecutable" in ev.message
    assert res.rebalancing is not None and res.rebalancing.n_rebalances == 0


def test_una_salida_activa_tiene_prioridad_sobre_el_ajuste():
    z = list(Z_HELD)
    z[5] = 0.3  # salida normal en el primer día del tramo nuevo
    res = run_backtest(with_recal(make_input(z, PY, PX), BETA, TRAMO), P, ONLY_TRADING)
    (trade,) = res.trades
    assert trade.exit_reason == ExitReason.NORMAL
    assert events_of(res, "rebalanceo_beta") == []
    assert res.rebalancing.n_rebalances == 0


def test_un_stop_gana_a_la_recalibracion_y_las_dos_quedan_registradas():
    """Stop monetario (A, corta, sube un 12 % el primer día de un tramo no válido) >
    recalibración."""
    nan = math.nan
    z = [0.0, 0.0, 2.4, 1.5, 1.5, nan, nan, nan]
    py = [100.0] * 5 + [112.0] * 3
    tramo = [0] * 5 + [1] * 3
    valid = [True] * 5 + [False] * 3
    res = run_backtest(with_recal(make_input(z, py), 1.0, tramo, valid=valid), P, NO_COSTS)
    (trade,) = res.trades
    assert trade.exit_reason == ExitReason.STOP_MONEY
    assert trade.active_exit_conditions == [ExitReason.STOP_MONEY, ExitReason.RECALIBRATION]
    (ev,) = events_of(res, "salida_recalibracion")
    assert "Stop monetario" in ev.message and "mayor prioridad" in ev.message


def test_recalibracion_gana_a_fin_de_ventana():
    z = [0.0, 0.0, 2.4, 1.5, 1.5, 1.5, math.nan, math.nan]
    tramo = [0] * 6 + [1] * 2
    valid = [True] * 6 + [False] * 2
    inp = with_recal(make_input(z), 1.0, tramo, valid=valid)
    res = run_backtest(dataclasses.replace(inp, close_at_end=True, segment=None), P, NO_COSTS)
    (trade,) = res.trades
    assert trade.exit_reason == ExitReason.RECALIBRATION
    assert trade.active_exit_conditions == [ExitReason.RECALIBRATION, ExitReason.END_OF_WINDOW]
    assert not trade.open_at_end


# ------------------------------------------------------------ entrada con el β de la señal
def test_entrada_dimensionada_con_el_beta_y_la_vida_media_del_tramo_de_la_senal():
    # Tramo 0: β 1, vida media 2 (tiempo máximo 6); tramo 1: β 1,5, vida media 20 (60).
    z = [0.0, 2.4] + [1.5] * 10 + [0.0, 0.0, 2.4] + [1.5] * 8
    n = len(z)
    tramo = [0] * 3 + [1] * (n - 3)
    beta = [1.0] * 3 + [1.5] * (n - 3)
    half_life = [2.0] * 3 + [20.0] * (n - 3)
    inp = with_recal(make_input(z), beta, tramo, half_life=half_life)
    res = run_backtest(inp, P, NO_COSTS)
    first, second = res.trades
    # Tiempo máximo 6 (tramo de la señal), aunque el tramo 1 tenga vida media 20: la salida se
    # decide con 6 barras mantenidas y se ejecuta en la siguiente.
    assert first.exit_reason == ExitReason.MAX_TIME and first.bars_held == 7
    assert len(events_of(res, "rebalanceo_beta")) == 1  # la primera operación sí se ajustó
    # Segunda entrada (señal en el tramo 1): β 1,5 → N = 10.000/2,5 = 4.000.
    assert second.q_y == pytest.approx(-4_000.0 / 100.0)
    assert second.q_x == pytest.approx(1.5 * 4_000.0 / 50.0)
    assert second.open_at_end
    assert [(r.entry_tramo, r.max_holding_bars) for r in res.rebalancing.by_trade] == [
        (0, 6),
        (1, 60),
    ]
    assert res.max_holding_bars == 30  # el del β fijo de formación (vida media 10)


def test_entrada_ejecutada_el_primer_dia_de_un_tramo_nuevo_usa_el_beta_de_la_senal():
    """Señal en el último cierre del tramo 0 (β 1) y ejecución en el primero del tramo 1 (β 1,5):
    se dimensiona con β 1 y, como la posición queda cubierta con el tramo 0, se ajusta en el
    cierre siguiente."""
    z = [0.0, 0.0, 0.0, 0.0, 2.4, 1.5, 1.5, 1.5, 1.5]
    tramo = [0] * 5 + [1] * 4
    beta = [1.0] * 5 + [1.5] * 4
    res = run_backtest(with_recal(make_input(z, PY[:9], PX[:9]), beta, tramo), P, ONLY_TRADING)
    dates = res.daily["date"].dt.date
    (trade,) = res.trades
    assert trade.entry_date == dates[5]
    assert trade.q_x == pytest.approx(5_000.0 / PX[5])  # β 1 de la señal, no 1,5
    (ev,) = events_of(res, "rebalanceo_beta")
    assert ev.date == dates[6]
    assert (ev.details["beta_anterior"], ev.details["beta_nuevo"]) == (1.0, 1.5)
    assert res.rebalancing.by_trade[0].entry_tramo == 0


def test_requires_short_usa_el_beta_de_la_fila_de_la_senal():
    """Sin cortos: un largo spread con β > 0 vende x (no ejecutable); con β < 0, sí."""
    z = [0.0, -2.4, -1.5, 0.0, 0.0, -2.4, -1.5, -1.5]
    tramo = [0] * 4 + [1] * 4
    beta = [0.8] * 4 + [-0.5] * 4
    params = StrategyParams(allow_short=False)
    res = run_backtest(with_recal(make_input(z), beta, tramo), params, NO_COSTS)
    dates = res.daily["date"].dt.date
    (blocked,) = events_of(res, "senal_no_ejecutable")
    assert blocked.date == dates[1]
    (trade,) = res.trades
    assert trade.entry_signal_date == dates[5] and trade.q_x > 0


def test_un_solo_tramo_igual_al_beta_fijo_da_el_mismo_resultado():
    """Identidad: un único tramo con el β y la vida media de formación reproduce el β fijo."""
    pair = SimPair(n=500, seed=13, beta=0.9, lam=0.1, sigma=0.015)
    base_inp = pair.input_for()
    params = StrategyParams(gross_exposure_target=1.5)
    fixed = run_backtest(base_inp, params, CostParams())
    inp = with_recal(base_inp, pair.beta, [0] * 500, half_life=pair.half_life)
    res = run_backtest(inp, params, CostParams())
    pd.testing.assert_frame_equal(res.daily[DAILY_COLUMNS], fixed.daily, check_exact=True)
    assert [t.model_dump() for t in res.trades] == [t.model_dump() for t in fixed.trades]
    assert [e.model_dump() for e in res.events] == [e.model_dump() for e in fixed.events]
    assert res.warnings == fixed.warnings
    assert res.metrics.model_dump_json() == fixed.metrics.model_dump_json()
    assert res.rebalancing.n_rebalances == 0
    assert len(res.rebalancing.by_trade) == len(res.trades)


def test_la_tabla_de_tramos_pasa_al_resumen():
    segments = [
        RecalibrationSegment(
            k=0,
            estimation_start=date(2023, 1, 2),
            estimation_end=date(2023, 12, 29),
            applies_from=date(2024, 1, 1),
            alpha=0.1,
            beta=1.0,
            valid=True,
            b_hat=0.93,
            adf_pvalue=0.2,
            adf_rejects=False,
            mu=0.0,
            sigma_eq=0.05,
            lam=0.07,
            half_life=9.9,
        ),
        RecalibrationSegment(
            k=1,
            estimation_start=date(2023, 1, 9),
            estimation_end=date(2024, 1, 5),
            applies_from=date(2024, 1, 8),
            alpha=0.2,
            beta=1.5,
            valid=False,
            reason="b̂ ≥ 1",
            b_hat=1.01,
        ),
    ]
    inp = with_recal(make_input(Z_HELD, PY, PX), BETA, TRAMO, segments=segments)
    res = run_backtest(inp, P, ONLY_TRADING)
    assert res.rebalancing.segments == segments


# ------------------------------------------------------------------------------ validación
@pytest.mark.parametrize(
    ("change", "fragment"),
    [
        (lambda f: f.drop(columns=["valid"]), "faltan las columnas «valid»"),
        (lambda f: f.iloc[1:], "mismas fechas"),
        (lambda f: f.assign(tramo=[0, 1, 0, 1, 1, 1, 1, 1, 1, 1]), "no puede disminuir"),
        (lambda f: f.assign(tramo=[0.5] * 10), "número entero"),
        (
            lambda f: f.assign(beta=[math.nan] + [1.0] * 9),
            "β finito (primera fecha afectada: 2024-01-01)",
        ),
        (lambda f: f.assign(valid=["si"] * 10), "«valid»"),
    ],
)
def test_tabla_de_recalibracion_invalida(change, fragment):
    inp = with_recal(make_input(Z_HELD, PY, PX), BETA, TRAMO)
    rec = RecalibrationInput(frame=change(inp.recalibration.frame))
    with pytest.raises(ConfigError) as info:
        run_backtest(dataclasses.replace(inp, recalibration=rec), P, NO_COSTS)
    assert info.value.code == "ENTRADA_BACKTEST_INVALIDA"
    assert fragment in info.value.message


def test_un_tramo_no_valido_puede_tener_beta_no_finito():
    z = [0.0, 0.0, 0.0, math.nan, math.nan]
    beta = [1.0, 1.0, 1.0, math.nan, math.nan]
    inp = with_recal(make_input(z), beta, [0, 0, 0, 1, 1], valid=[True] * 3 + [False] * 2)
    res = run_backtest(inp, P, NO_COSTS)
    assert res.trades == [] and res.rebalancing.n_rebalances == 0


# ---------------------------------------------------- contabilidad y sin información futura
def tramo_frame(index: pd.DatetimeIndex, *, every: int = 7, seed: int = 0) -> pd.DataFrame:
    """Tramos cada ``every`` cierres con β alrededor de 0,8; los tramos k ≡ 3 (mod 5) no son
    válidos (b̂ ≥ 1, sin vida media). Tramos cortos para que haya muchos ajustes y salidas
    «recalibracion» con pocas operaciones."""
    tramo = np.arange(len(index)) // every
    k = int(tramo.max()) + 1
    rng = np.random.default_rng(seed)
    betas = 0.8 + rng.normal(0.0, 0.08, k)
    valid_k = np.arange(k) % 5 != 3
    half_lives = np.where(valid_k, rng.uniform(3.0, 15.0, k), np.nan)
    b_hats = np.where(valid_k, 0.9, 1.01)
    return pd.DataFrame(
        {
            "beta": betas[tramo],
            "half_life": half_lives[tramo],
            "valid": valid_k[tramo],
            "tramo": tramo,
            "b_hat": b_hats[tramo],
        },
        index=index,
    )


def recal_scenario(pair: SimPair, prices: pd.DataFrame, frame: pd.DataFrame, **overrides):
    z = pair.z_of(prices).where(frame["valid"])  # z = NaN en los tramos no válidos (O5)
    return pair.input_for(prices, z=z, recalibration=RecalibrationInput(frame=frame), **overrides)


@pytest.fixture(scope="module")
def accounting_result() -> BacktestResult:
    pair = SimPair(n=900, seed=5, beta=0.8, lam=0.12, sigma=0.015)
    frame = tramo_frame(pair.index)
    inp = recal_scenario(pair, pair.prices, frame, close_at_end=True, segment=None)
    # Forzar una operación abierta en n−2: z vuelve a 0 y luego señal en n−5 (entrada en n−4).
    z = inp.z.copy()
    z.iloc[-14:-5] = 0.0
    z.iloc[-5:] = [2.6, 1.5, 1.5, 1.5, 1.5]
    frame.iloc[-14:, frame.columns.get_loc("valid")] = True
    frame.iloc[-14:, frame.columns.get_loc("half_life")] = 10.0
    inp = dataclasses.replace(inp, z=z, recalibration=RecalibrationInput(frame=frame))
    params = StrategyParams(gross_exposure_target=1.5)  # exposición > capital → financiación
    return run_backtest(inp, params, CostParams())


def test_escenario_de_contabilidad_completo(accounting_result):
    res = accounting_result
    reasons = {t.exit_reason for t in res.trades}
    assert len(res.trades) >= 10
    assert {ExitReason.END_OF_WINDOW, ExitReason.RECALIBRATION} <= reasons
    assert res.trades[-1].exit_reason == ExitReason.END_OF_WINDOW
    assert res.rebalancing.n_rebalances >= 5
    for col in COST_COLUMNS:
        assert res.daily[col].sum() > 0, col


def test_contabilidad_con_cierres_y_rebalanceos_obligatoria(accounting_result):
    """Obligatoria: bruto − costes = neto, capital final = inicial + Σ neto y realizado + no
    realizado = total, con cierre al final y con rebalanceos."""
    res = accounting_result
    d = res.daily
    init = res.params.initial_capital
    np.testing.assert_allclose(d[COST_COLUMNS].sum(axis=1), d["cost_total"], rtol=0, atol=ABS)
    np.testing.assert_allclose(d["pnl_gross"] - d["cost_total"], d["pnl_net"], rtol=0, atol=ABS)
    assert d["pnl_gross"].sum() - d["cost_total"].sum() == pytest.approx(
        d["pnl_net"].sum(), abs=ABS
    )
    assert d["equity"].iloc[-1] == pytest.approx(init + d["pnl_net"].sum(), abs=ABS)
    np.testing.assert_allclose(d["equity"], init + d["pnl_net"].cumsum(), rtol=0, atol=ABS)
    np.testing.assert_allclose(
        d["realized_cum"] + d["unrealized"], d["equity"] - init, rtol=0, atol=ABS
    )
    # Con el cierre al final no queda nada sin realizar.
    assert not any(t.open_at_end for t in res.trades)
    assert d["unrealized"].iloc[-1] == 0.0
    assert d["realized_cum"].iloc[-1] == pytest.approx(sum(t.net_pnl for t in res.trades), abs=ABS)
    # Cada operación cuadra con sus filas (costes de rebalanceo incluidos).
    by_trade = d.dropna(subset=["trade_id"]).groupby("trade_id")
    sums = by_trade[["pnl_gross", "pnl_net", *COST_COLUMNS]].sum()
    for t in res.trades:
        row = sums.loc[t.trade_id]
        assert t.gross_pnl == pytest.approx(row["pnl_gross"], abs=ABS)
        assert t.net_pnl == pytest.approx(row["pnl_net"], abs=ABS)
        assert t.commission == pytest.approx(row["cost_commission"], abs=ABS)
        assert t.slippage == pytest.approx(row["cost_slippage"], abs=ABS)
        assert t.gross_pnl - t.total_costs == pytest.approx(t.net_pnl, abs=ABS)
    unattributed = d[d["trade_id"].isna()]
    assert (unattributed[["pnl_gross", "cost_total"]] == 0).all().all()


def test_costes_de_rebalanceo_desglosados(accounting_result):
    """``rebalance_costs`` = Σ de los eventos «rebalanceo_beta» = filas de los ajustes, y esos
    costes están dentro de ``Trade.commission + Trade.slippage``."""
    res = accounting_result
    d = res.daily
    rb = res.rebalancing
    evs = events_of(res, "rebalanceo_beta")
    assert len(evs) == rb.n_rebalances
    assert rb.rebalance_commission == pytest.approx(
        sum(e.details["comision"] for e in evs), abs=ABS
    )
    assert rb.rebalance_slippage == pytest.approx(sum(e.details["slippage"] for e in evs), abs=ABS)
    assert rb.rebalance_costs == pytest.approx(
        rb.rebalance_commission + rb.rebalance_slippage, abs=ABS
    )
    # Cada fila tiene como mucho una orden ejecutada: se clasifican por su nota.
    kinds = {
        "entrada": "Entrada ejecutada",
        "salida": "Salida ejecutada",
        "ajuste": "Rebalanceo de β ejecutado",
        "reduccion": "Reducción por apalancamiento ejecutada",
    }
    trading = d["cost_commission"] + d["cost_slippage"]
    totals = {}
    for kind, text in kinds.items():
        rows = d["event"].str.contains(text, regex=False)
        totals[kind] = trading[rows].sum()
    assert sum(totals.values()) == pytest.approx(trading.sum(), abs=ABS)
    assert totals["ajuste"] == pytest.approx(rb.rebalance_costs, abs=ABS)
    # Por operación: el desglose está incluido en los costes de la operación.
    by_id = {r.trade_id: r for r in rb.by_trade}
    assert sorted(by_id) == [t.trade_id for t in res.trades]
    assert sum(r.costs for r in rb.by_trade) == pytest.approx(rb.rebalance_costs, abs=ABS)
    for t in res.trades:
        r = by_id[t.trade_id]
        trade_evs = [e for e in evs if e.details["trade_id"] == t.trade_id]
        assert r.n_rebalances == len(trade_evs)
        assert r.costs == pytest.approx(
            sum(e.details["comision"] + e.details["slippage"] for e in trade_evs), abs=ABS
        )
        assert r.costs <= t.commission + t.slippage + ABS
    assert sum(t.commission + t.slippage for t in res.trades) == pytest.approx(
        trading.sum(), abs=ABS
    )


# ------------------------------------------------------------ sin información futura (motor)
LOOKAHEAD_PAIR = SimPair(n=600, seed=21, lam=0.1, sigma=0.015)
LOOKAHEAD_FRAME = tramo_frame(LOOKAHEAD_PAIR.index, seed=3)
LOOKAHEAD_PARAMS = StrategyParams()
ENTRY_DECISION = ("trade_id", "side", "entry_signal_date", "entry_z", "entry_date")
ENTRY_EXECUTION = ("q_y", "q_x", "price_y_entry", "price_x_entry")
EXIT_DECISION = ("exit_signal_date", "exit_z", "exit_reason", "active_exit_conditions")


def run_lookahead(prices: pd.DataFrame, frame: pd.DataFrame, close_at_end: bool):
    inp = recal_scenario(LOOKAHEAD_PAIR, prices, frame, close_at_end=close_at_end)
    return run_backtest(inp, LOOKAHEAD_PARAMS, CostParams())


def perturb_after(prices: pd.DataFrame, frame: pd.DataFrame, t: int):
    """Cambia precios Y filas de la recalibración posteriores a t (β, vida media, validez,
    b̂ y numeración de los tramos)."""
    after = prices.index > prices.index[t]
    rng = np.random.default_rng(t)
    k = int(after.sum())
    p2 = prices.copy()
    p2.loc[after, "y"] *= np.exp(rng.normal(0.0, 0.05, k))
    p2.loc[after, "x"] *= np.exp(rng.normal(0.0, 0.05, k))
    f2 = frame.copy()
    f2.loc[after, "beta"] *= 1.3
    f2.loc[after, "half_life"] = 40.0
    f2.loc[after, "valid"] = ~f2.loc[after, "valid"].to_numpy()
    f2.loc[after, "b_hat"] = 0.5
    f2.loc[after, "tramo"] += 5  # sigue sin disminuir; el tramo cambia justo en t+1
    return p2, f2


def same(a, b) -> bool:
    """Igualdad exacta que trata NaN = NaN (z de salida en un tramo no válido)."""
    if isinstance(a, dict) and isinstance(b, dict):
        return a.keys() == b.keys() and all(same(a[k], b[k]) for k in a)
    if isinstance(a, list) and isinstance(b, list):
        return len(a) == len(b) and all(same(x, y) for x, y in zip(a, b, strict=True))
    if isinstance(a, float) and isinstance(b, float) and math.isnan(a) and math.isnan(b):
        return True
    return a == b


def assert_same_until(base: BacktestResult, other: BacktestResult, t: int) -> None:
    pd.testing.assert_frame_equal(
        base.daily.iloc[: t + 1], other.daily.iloc[: t + 1], check_exact=True
    )
    cutoff = base.daily["date"].iloc[t].date()

    def events(r):
        return [e.model_dump() for e in r.events if e.date <= cutoff]

    assert same(events(base), events(other))
    started_b = [tr for tr in base.trades if tr.entry_signal_date <= cutoff]
    started_o = [tr for tr in other.trades if tr.entry_signal_date <= cutoff]
    assert len(started_b) == len(started_o)
    for tb, to in zip(started_b, started_o, strict=True):
        b, o = tb.model_dump(), to.model_dump()
        for f in ENTRY_DECISION:
            assert same(b[f], o[f]), f
        if tb.entry_date <= cutoff:
            for f in ENTRY_EXECUTION:
                assert same(b[f], o[f]), f
        if tb.exit_signal_date is not None and tb.exit_signal_date <= cutoff:
            for f in EXIT_DECISION:
                assert same(b[f], o[f]), f
        if tb.exit_date is not None and tb.exit_date <= cutoff:
            assert same(b, o)


def _cut_points(base: BacktestResult) -> list[int]:
    pos = {d: i for i, d in enumerate(base.daily["date"].dt.date)}
    points = {0, 57, 250, len(base.daily) - 3, len(base.daily) - 2}
    for t in [t for t in base.trades if not t.open_at_end][:4]:
        points |= {pos[t.entry_signal_date], pos[t.entry_date], pos[t.exit_signal_date]}
    for e in events_of(base, "rebalanceo_beta")[:3]:
        points |= {pos[e.date] - 2, pos[e.date] - 1, pos[e.date]}  # antes de decidir el ajuste
    for e in events_of(base, "salida_recalibracion")[:2]:
        points |= {pos[e.date] - 1, pos[e.date]}
    tramo = base.daily["tramo"].to_numpy()
    changes = np.flatnonzero(np.diff(tramo)) + 1
    points |= {int(c) - 1 for c in changes[:4]}
    return sorted(p for p in points if 0 <= p < len(base.daily) - 1)


@pytest.mark.parametrize("close_at_end", [False, True])
def test_sin_informacion_futura_con_recalibracion_obligatoria(close_at_end):
    """Obligatoria (anti look-ahead del motor): alterar precios y filas de ``recalibration``
    posteriores a t no cambia señales, posiciones ni PnL hasta t."""
    base = run_lookahead(LOOKAHEAD_PAIR.prices, LOOKAHEAD_FRAME, close_at_end)
    assert base.rebalancing.n_rebalances >= 3
    assert events_of(base, "salida_recalibracion")
    points = _cut_points(base)
    assert len(points) >= 12
    for t in points:
        prices, frame = perturb_after(LOOKAHEAD_PAIR.prices, LOOKAHEAD_FRAME, t)
        other = run_lookahead(prices, frame, close_at_end)
        assert_same_until(base, other, t)
        # Control: la perturbación sí cambia el futuro (la prueba no es trivial).
        assert not base.daily.iloc[t + 1 :].equals(other.daily.iloc[t + 1 :])


def test_detecta_una_fuga_de_la_tabla_de_recalibracion():
    """Control negativo: si el motor leyera la fila t+1 de la tabla (tramo adelantado), la
    comparación de las columnas del motor lo detectaría."""
    base = run_lookahead(LOOKAHEAD_PAIR.prices, LOOKAHEAD_FRAME, False)
    pos = {d: i for i, d in enumerate(base.daily["date"].dt.date)}
    t = pos[events_of(base, "rebalanceo_beta")[0].date] - 2  # justo antes de decidir el ajuste
    leaky = LOOKAHEAD_FRAME.shift(-1).ffill()
    leaky["tramo"] = leaky["tramo"].astype(int)
    leaky["valid"] = leaky["valid"].astype(bool)
    _, other_frame = perturb_after(LOOKAHEAD_PAIR.prices, LOOKAHEAD_FRAME, t)
    leaky_other = other_frame.shift(-1).ffill()
    leaky_other["tramo"] = leaky_other["tramo"].astype(int)
    leaky_other["valid"] = leaky_other["valid"].astype(bool)
    r1 = run_lookahead(LOOKAHEAD_PAIR.prices, leaky, False)
    r2 = run_lookahead(LOOKAHEAD_PAIR.prices, leaky_other, False)
    with pytest.raises(AssertionError):
        pd.testing.assert_frame_equal(
            r1.daily[DAILY_COLUMNS].iloc[: t + 1],
            r2.daily[DAILY_COLUMNS].iloc[: t + 1],
            check_exact=True,
        )
