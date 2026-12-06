"""Cierre al final del tramo (fase 4, H15) y segmento opcional del motor (H34).

Con ``close_at_end``: no se deciden entradas en n−3 ni en n−2 (evento
«entrada_omitida_fin_de_ventana»); la posición abierta en n−2 sale con «fin_de_ventana»,
decidida en n−2 y ejecutada en n−1, por debajo de los stops y de «recalibracion» y por encima
del tiempo máximo y de la salida normal. Con ``segment = None`` (tramo de evaluación del avance
por ventanas) no hay aviso de formación y los avisos hablan de «tramo».
"""

from __future__ import annotations

import dataclasses

import numpy as np
import pytest
from backtest_helpers import NO_COSTS, SimPair, make_input

from mrlab.backtest.engine import (
    CAPITAL_EXHAUSTED_WARNING,
    CAPITAL_EXHAUSTED_WARNING_TRAMO,
    CLOSE_AT_END_MIN_OBS,
    run_backtest,
)
from mrlab.domain.errors import ConfigError
from mrlab.domain.models import AssetClass, DataOrigin, Segment
from mrlab.strategy.params import CostParams, StrategyParams
from mrlab.strategy.state_machine import (
    EXIT_REASON_LABELS,
    REARM_REASONS,
    STOP_REASONS,
    ExitReason,
    PositionState,
    Side,
    by_priority,
    select_exit,
)

P = StrategyParams()  # entrada 2, salida 0,5, stop 3,5; vida media 10 → tiempo máximo 30
ABS = 1e-7


def _close(z, *, segment: Segment | None = None, params: StrategyParams = P, **kw):
    """Backtest sin costes con ``close_at_end`` sobre un tramo (``segment = None``)."""
    inp = make_input(z, **kw)
    inp = dataclasses.replace(inp, segment=segment, close_at_end=True)
    return run_backtest(inp, params, NO_COSTS)


# ------------------------------------------------------------------ cierre forzado (obligatoria)
def test_cierre_al_final_obligatoria():
    """Obligatoria: sin operación abierta al final; la última salida es «fin_de_ventana», decidida
    en n−2 y ejecutada en la última barra (las entradas en n−3 y n−2, en la prueba siguiente)."""
    # Operación corta abierta (z = 2,4 en el cierre 2, entrada en 3) que sigue abierta en n−2
    # (z = 1,5: ni salida normal ni stop; tiempo máximo 30).
    z = [0.0, 0.0, 2.4, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5]
    py = [100.0, 101.0, 102.0, 103.0, 104.0, 103.0, 102.0, 101.0, 100.0, 99.0]
    px = [50.0, 50.5, 51.0, 51.5, 52.0, 51.5, 51.0, 50.5, 50.0, 49.5]
    n = len(z)
    res = _close(z, price_y=py, price_x=px)
    dates = res.daily["date"].dt.date
    (trade,) = res.trades
    assert not trade.open_at_end
    assert trade.exit_reason == ExitReason.END_OF_WINDOW
    assert trade.active_exit_conditions == [ExitReason.END_OF_WINDOW]
    assert trade.exit_signal_date == dates[n - 2]
    assert trade.exit_date == dates[n - 1]
    assert (trade.price_y_exit, trade.price_x_exit) == (py[-1], px[-1])
    assert res.daily.loc[n - 2, "state"] == PositionState.CLOSING
    assert res.daily.loc[n - 1, "state"] == PositionState.FLAT
    assert res.daily["q_y"].iloc[-1] == 0.0 and res.daily["q_x"].iloc[-1] == 0.0
    assert res.daily["unrealized"].iloc[-1] == 0.0
    assert res.daily["realized_cum"].iloc[-1] == pytest.approx(
        res.daily["equity"].iloc[-1] - P.initial_capital, abs=ABS
    )
    (fin,) = [e for e in res.events if e.kind == "fin_de_ventana"]
    assert fin.date == dates[n - 2]
    assert "Señal de salida: Fin de ventana" in res.daily.loc[n - 2, "event"]
    assert "Salida ejecutada: Fin de ventana" in res.daily.loc[n - 1, "event"]
    assert not any("quedó abierta" in w for w in res.warnings)

    # Sin el cierre, la misma operación queda abierta al final (regresión del comportamiento base).
    base = run_backtest(make_input(z, py, px), P, NO_COSTS)
    assert base.trades[0].open_at_end and base.trades[0].exit_reason is None


def test_sin_entradas_decididas_en_n_menos_3_ni_n_menos_2_obligatoria():
    """Obligatoria: una señal en n−3 y en n−2 no genera órdenes; el evento queda registrado."""
    z = [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 2.5, 2.5, 2.5]
    n = len(z)
    res = _close(z)
    dates = res.daily["date"].dt.date
    assert res.trades == []
    assert (res.daily["q_y"] == 0).all() and (res.daily["state"] == PositionState.FLAT).all()
    omitted = [e for e in res.events if e.kind == "entrada_omitida_fin_de_ventana"]
    # Un evento por episodio (como las demás señales bloqueadas), en la primera señal (n−3).
    assert [e.date for e in omitted] == [dates[n - 3]]
    assert omitted[0].details == {"lado": Side.SHORT.value, "z": 2.5}
    for i in (n - 3, n - 2):
        assert res.daily.loc[i, "event"] == "Entrada omitida: fin de ventana"
    assert res.daily.loc[n - 1, "event"] == ""  # en el último cierre no se decide nada
    # Sin el cierre, la señal de n−3 sí entra en n−2 y queda abierta.
    base = run_backtest(make_input(z), P, NO_COSTS)
    assert len(base.trades) == 1 and base.trades[0].entry_date == dates[n - 2]


def test_una_entrada_decidida_en_n_menos_4_si_se_ejecuta_y_sale_al_final():
    z = [0.0, 0.0, 0.0, 0.0, 2.5, 1.5, 1.5, 1.5]
    n = len(z)
    res = _close(z)
    dates = res.daily["date"].dt.date
    (trade,) = res.trades
    assert trade.entry_signal_date == dates[n - 4] and trade.entry_date == dates[n - 3]
    assert trade.exit_reason == ExitReason.END_OF_WINDOW and trade.exit_date == dates[n - 1]
    assert trade.bars_held == 2


def test_las_otras_señales_bloqueadas_conservan_su_evento():
    """Si la entrada ya estaba bloqueada por otra regla (aquí, sin ventas en corto), se registra
    esa causa y no la del fin de ventana."""
    z = [0.0, 0.0, 0.0, 0.0, 0.0, 2.5, 2.5, 2.5]
    res = _close(z, params=StrategyParams(allow_short=False))
    kinds = {e.kind for e in res.events}
    assert kinds == {"senal_no_ejecutable"}


# ------------------------------------------------------------------------------- prioridad
def test_un_stop_activo_en_n_menos_2_gana_a_fin_de_ventana():
    """Prioridad: stop z > fin de ventana; las dos condiciones quedan registradas."""
    z = [0.0, 2.4, 1.5, 1.5, 1.5, 3.6, 1.5]
    n = len(z)
    res = _close(z)
    (trade,) = res.trades
    assert trade.exit_signal_date == res.daily["date"].dt.date[n - 2]
    assert trade.exit_reason == ExitReason.STOP_Z
    assert trade.active_exit_conditions == [ExitReason.STOP_Z, ExitReason.END_OF_WINDOW]
    assert not trade.open_at_end
    (fin,) = [e for e in res.events if e.kind == "fin_de_ventana"]
    assert EXIT_REASON_LABELS[ExitReason.STOP_Z] in fin.message
    assert "mayor prioridad" in fin.message
    assert "condiciones activas: Stop por z, Fin de ventana" in res.daily.loc[n - 2, "event"]


def test_fin_de_ventana_gana_al_tiempo_maximo_y_a_la_salida_normal():
    # Tiempo máximo = 5 (fijado) y z ≤ salida en n−2: activas fin de ventana, tiempo y normal.
    params = StrategyParams(max_holding_override=5)
    z = [0.0, 2.4, 1.5, 1.5, 1.5, 1.5, 1.5, 0.2, 0.0]
    n = len(z)
    res = _close(z, params=params)
    (trade,) = res.trades
    assert trade.exit_signal_date == res.daily["date"].dt.date[n - 2]
    assert trade.exit_reason == ExitReason.END_OF_WINDOW
    assert trade.active_exit_conditions == [
        ExitReason.END_OF_WINDOW,
        ExitReason.MAX_TIME,
        ExitReason.NORMAL,
    ]
    (fin,) = [e for e in res.events if e.kind == "fin_de_ventana"]
    assert "mayor prioridad" not in fin.message


def test_capital_agotado_gana_a_fin_de_ventana():
    """La salida forzada (capital agotado) tiene la máxima prioridad."""
    z = [0.0, 2.4, 2.5, 2.5, 2.5, 2.5]
    py = [100.0, 100.0, 100.0, 100.0, 400.0, 400.0]  # A (corta) se dispara en n−2
    params = StrategyParams(stop_loss_pct=1.0, stop_z=50.0)
    res = _close(z, params=params, price_y=py, price_x=50.0)
    (trade,) = res.trades
    assert res.daily["equity"].iloc[-2] < 0
    assert trade.exit_reason == ExitReason.FORCED
    assert trade.active_exit_conditions == [
        ExitReason.FORCED,
        ExitReason.STOP_MONEY,
        ExitReason.END_OF_WINDOW,
    ]
    assert not trade.open_at_end


def test_by_priority_ordena_y_quita_repetidas():
    active = [
        ExitReason.NORMAL,
        ExitReason.END_OF_WINDOW,
        ExitReason.MAX_TIME,
        ExitReason.RECALIBRATION,
        ExitReason.STOP_Z,
        ExitReason.END_OF_WINDOW,
    ]
    assert by_priority(active) == [
        ExitReason.STOP_Z,
        ExitReason.RECALIBRATION,
        ExitReason.END_OF_WINDOW,
        ExitReason.MAX_TIME,
        ExitReason.NORMAL,
    ]
    assert select_exit(active) == ExitReason.STOP_Z
    assert select_exit([ExitReason.NORMAL, ExitReason.END_OF_WINDOW]) == ExitReason.END_OF_WINDOW


def test_fin_de_ventana_y_recalibracion_no_activan_enfriamiento_ni_rearme():
    for reason in (ExitReason.END_OF_WINDOW, ExitReason.RECALIBRATION):
        assert reason not in STOP_REASONS
        assert reason not in REARM_REASONS
    assert ExitReason.END_OF_WINDOW.value == "fin_de_ventana"
    assert ExitReason.RECALIBRATION.value == "recalibracion"


# ------------------------------------------------------------------------------- validación
def test_cierre_al_final_exige_al_menos_cuatro_observaciones():
    with pytest.raises(ConfigError) as info:
        _close([0.0] * (CLOSE_AT_END_MIN_OBS - 1))
    assert info.value.code == "ENTRADA_BACKTEST_INVALIDA"
    assert "al menos 4 observaciones" in info.value.message
    res = _close([0.0] * CLOSE_AT_END_MIN_OBS)
    assert res.trades == []


def test_cierre_en_serie_simulada_no_deja_operaciones_abiertas():
    pair = SimPair(n=400, seed=11, lam=0.1, sigma=0.015)
    inp = pair.input_for(close_at_end=True, segment=None)
    res = run_backtest(inp, P, CostParams())
    assert len(res.trades) >= 3
    assert not any(t.open_at_end for t in res.trades)
    assert res.daily["unrealized"].iloc[-1] == 0.0
    last_two = set(res.daily["date"].dt.date.iloc[-2:])
    # Ninguna entrada se decide en los tres últimos cierres.
    assert all(t.entry_signal_date < res.daily["date"].dt.date.iloc[-3] for t in res.trades)
    assert all(t.exit_date is not None for t in res.trades)
    assert all(t.entry_date not in last_two for t in res.trades)


# ------------------------------------------------------------------------- avisos (H34)
FORBIDDEN = ("Formación", "DENTRO DE MUESTRA")


def _rich_warnings_input(segment: Segment | None, *, close_at_end: bool):
    """Escenario con varios avisos: datos sintéticos, cripto en corto y capital agotado (la
    pierna A, corta y cripto, se multiplica por 4 con la posición abierta)."""
    z = [0.0, 2.4, 2.5, 2.5, 2.5, 2.5, 0.0, 0.0, -2.6, -2.6, 0.0, 0.0]
    py = [100.0, 100.0, 100.0, 100.0] + [400.0] * 8
    inp = make_input(z, py, 50.0, class_y=AssetClass.CRYPTO)
    return dataclasses.replace(
        inp, segment=segment, close_at_end=close_at_end, origin=DataOrigin.SYNTHETIC
    )


def test_tramo_sin_segmento_no_tiene_aviso_de_formacion_ni_habla_de_prueba():
    """H34: con ``segment = None`` y ``close_at_end``, los avisos no contienen «Formación»,
    «DENTRO DE MUESTRA» ni la palabra «prueba» (H17)."""
    params = StrategyParams(stop_loss_pct=1.0, stop_z=50.0)
    res = run_backtest(_rich_warnings_input(None, close_at_end=True), params, CostParams())
    assert res.segment is None
    assert len(res.warnings) == 3  # sintéticos, capital agotado y cripto en corto
    for w in res.warnings:
        for word in FORBIDDEN:
            assert word not in w
        assert "prueba" not in w.lower()
    assert CAPITAL_EXHAUSTED_WARNING_TRAMO in res.warnings
    assert CAPITAL_EXHAUSTED_WARNING not in res.warnings


def test_tramo_sin_segmento_dice_tramo_en_el_aviso_de_operacion_abierta():
    z = [0.0, 2.4, 1.5, 1.5, 1.5]
    inp = dataclasses.replace(make_input(z), segment=None)
    res = run_backtest(inp, P, NO_COSTS)
    (warning,) = [w for w in res.warnings if "quedó abierta" in w]
    assert "al final del tramo" in warning and "segmento" not in warning


def test_con_formacion_el_aviso_dentro_de_muestra_sigue_saliendo():
    """Regresión H34: con ``Segment.TRAIN`` el aviso de formación sigue saliendo."""
    params = StrategyParams(stop_loss_pct=1.0, stop_z=50.0)
    res = run_backtest(
        _rich_warnings_input(Segment.TRAIN, close_at_end=False), params, CostParams()
    )
    assert res.segment == Segment.TRAIN
    assert res.warnings[0].startswith("Formación: resultado DENTRO DE MUESTRA")
    assert CAPITAL_EXHAUSTED_WARNING in res.warnings
    for segment in (Segment.VALIDATION, Segment.TEST):
        other = run_backtest(
            _rich_warnings_input(segment, close_at_end=False), params, CostParams()
        )
        assert not any("DENTRO DE MUESTRA" in w for w in other.warnings)


def test_valores_por_defecto_no_cambian_nada():
    """Sin ``close_at_end`` ni ``recalibration`` (explícitos o por defecto), el resultado es el
    mismo y ``rebalancing`` es None."""
    pair = SimPair(n=500, seed=3, beta=0.9, lam=0.12, sigma=0.015)
    base = run_backtest(pair.input_for(), StrategyParams(gross_exposure_target=1.5), CostParams())
    explicit = run_backtest(
        pair.input_for(close_at_end=False, recalibration=None),
        StrategyParams(gross_exposure_target=1.5),
        CostParams(),
    )
    assert base.rebalancing is None and explicit.rebalancing is None
    assert base.daily.equals(explicit.daily)
    assert [t.model_dump() for t in base.trades] == [t.model_dump() for t in explicit.trades]
    assert [e.model_dump() for e in base.events] == [e.model_dump() for e in explicit.events]
    assert base.warnings == explicit.warnings
    assert np.isfinite(base.daily["equity"]).all()
