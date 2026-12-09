"""Avance por ventanas (walk-forward 504/126/126) de extremo a extremo (sección B, WP5).

Datos: un par cointegrado cuya dirección cambia a mitad de la muestra (A dependiente al
principio, B dependiente al final), servido con ``StubData``; 1.500 observaciones con la división
60/20/20 → rango de 1.200 (formación + validación) → 5 ventanas con r = 66.
"""

from __future__ import annotations

import io
import json
import math
import re
import zipfile
from datetime import date

import numpy as np
import pandas as pd
import pytest
from api_support import FakeYahoo
from conftest import cointegrated_log_prices, make_series
from integration_helpers import StubData, series_pair, stub_config, synthetic_preset

import mrlab.analysis.walkforward as wf
from mrlab.analysis.pair_pipeline import (
    AnalysisConfig,
    PairStatus,
    analyze_pair,
    pair_final_index,
)
from mrlab.analysis.runner import run_pair
from mrlab.analysis.walkforward import (
    POWER_NOTE,
    RANGE_NOTE,
    RANGE_NOTE_NO_TEST,
    SELECTION_REUSE_NOTE,
    WalkForwardRun,
    out_of_sample_zscore,
    power_note,
    run_walkforward,
)
from mrlab.backtest.split import SplitConfig
from mrlab.data.validation import clean_series
from mrlab.domain.errors import ConfigError
from mrlab.domain.models import PriceSeries, SpreadType
from mrlab.model.ou import fit_ou, rolling_zscore, zscore
from mrlab.model.spread import compute_spread, fit_hedge_ratio
from mrlab.reporting.export import DAILY_HEADERS
from mrlab.reporting.run_config import config_hash, parse_run_config
from mrlab.reporting.walkforward_export import (
    walkforward_basename,
    walkforward_export_files,
    walkforward_zip_bytes,
)
from mrlab.stats.cointegration import Direction
from mrlab.strategy.params import BetaRecalibration, StrategyParams
from mrlab.strategy.state_machine import ExitReason
from mrlab.studies import StudyStore

CAPITAL = 10_000.0
PROMOTIONAL = (
    "estrategia ganadora",
    "par rentable",
    "óptimo",
    "mejores",
    "recomendado",
    "oportunidad",
    "rentable",
)


def switching_log_prices(
    n: int = 1500, switch: int = 700, seed: int = 2, lam: float = 0.1, sigma: float = 0.015
) -> tuple[np.ndarray, np.ndarray]:
    """log A − log B estacionario en toda la muestra, pero el paseo aleatorio lo lleva B antes de
    ``switch`` (A dependiente) y A después (B dependiente): la dirección de Engle–Granger cambia."""
    rng = np.random.default_rng(seed)
    decay = np.exp(-lam)
    sd = sigma / np.sqrt(2 * lam) * np.sqrt(1 - decay**2)
    x = np.zeros(n)
    for t in range(1, n):
        x[t] = x[t - 1] * decay + sd * rng.standard_normal()
    steps = rng.normal(0.0, 0.01, n)
    log_a, log_b = np.zeros(n), np.zeros(n)
    log_b[0] = np.log(100.0)
    log_a[0] = log_b[0] + x[0]
    for t in range(1, n):
        if t < switch:
            log_b[t] = log_b[t - 1] + steps[t]
            log_a[t] = log_b[t] + x[t]
        else:
            log_a[t] = log_a[t - 1] + steps[t]
            log_b[t] = log_a[t] + x[t]
    return log_a, log_b


def _pair(n: int = 1500) -> tuple[PriceSeries, PriceSeries]:
    return series_pair(*switching_log_prices(n))


def _run(a: PriceSeries, b: PriceSeries, **updates) -> WalkForwardRun:
    return run_walkforward(stub_config(**updates), StubData([a, b]), None)


def _with_close(series: PriceSeries, close: pd.Series) -> PriceSeries:
    data = series.data.copy()
    data["close"] = close.to_numpy(dtype=float)
    return series.with_data(data)


def _scaled(series: PriceSeries, mask: np.ndarray, seed: int = 99) -> PriceSeries:
    """Precios positivos y finitos distintos en las fechas de ``mask``."""
    rng = np.random.default_rng(seed)
    close = series.data["close"].copy()
    close[mask] = close[mask] * np.exp(rng.normal(0.0, 0.05, int(mask.sum())))
    return _with_close(series, close)


def _dates_mask(series: PriceSeries, start: date | None = None, end: date | None = None):
    idx = series.data.index
    mask = np.ones(len(idx), dtype=bool)
    if start is not None:
        mask &= idx >= pd.Timestamp(start)
    if end is not None:
        mask &= idx <= pd.Timestamp(end)
    return mask


def _estimation_view(w) -> tuple:
    return (
        w.estimation_start,
        w.estimation_end,
        w.direction,
        w.dependent,
        w.status,
        w.eg_p_raw,
        w.alpha,
        w.beta,
        w.ou_valid,
        w.lam,
        w.mu,
        w.sigma_eq,
        w.half_life,
        [c.code for c in w.causes],
    )


def _window_view(w) -> tuple:
    trades = [t.model_dump() for t in w.backtest.trades] if w.backtest is not None else []
    return (
        _estimation_view(w),
        w.traded,
        w.not_traded_code,
        w.n_trades,
        w.gross_pnl,
        w.total_costs,
        w.net_pnl,
        trades,
    )


def _same_daily(left: pd.DataFrame, right: pd.DataFrame) -> None:
    pd.testing.assert_frame_equal(
        left.reset_index(drop=True), right.reset_index(drop=True), check_exact=True
    )


@pytest.fixture(scope="module")
def pair() -> tuple[PriceSeries, PriceSeries]:
    return _pair()


@pytest.fixture(scope="module")
def base(pair) -> WalkForwardRun:
    return _run(*pair)


# --------------------------------------------------------------------------- periodo y ventanas


def test_rango_y_ventanas_exactas(base, pair):
    """1.500 observaciones (60/20/20) → rango de 1.200 que termina en el final de la validación,
    5 ventanas con r = 66, 504 fechas de estimación y 126 de evaluación, tramos contiguos."""
    index = pair_final_index(*pair)
    split = base.split
    assert split.n_train == 900 and split.n_validation == 300
    assert base.range.start == index[0].date()
    assert base.range.end == split.validation_end
    assert base.range.n_obs == 1200
    assert base.range.n_unused_start == 66
    assert base.range.unused_end == index[65].date()
    assert len(base.windows) == 5
    shown = index[index <= pd.Timestamp(split.validation_end)]
    for i, w in enumerate(base.windows):
        start = 66 + i * 126
        assert w.estimation_start == shown[start].date()
        assert w.estimation_end == shown[start + 503].date()
        assert w.evaluation_start == shown[start + 504].date()
        assert w.evaluation_end == shown[start + 629].date()
        assert (w.n_estimation, w.n_evaluation) == (504, 126)
        assert len(w.daily) == 126
    assert base.windows[-1].evaluation_end == base.range.end
    daily = base.aggregate.daily
    assert len(daily) == 5 * 126
    assert pd.DatetimeIndex(daily["date"]).is_unique
    assert pd.DatetimeIndex(daily["date"]).equals(shown[66 + 504 :])


def test_14_ventanas_con_r_52():
    """2.900 observaciones → 2.320 en formación + validación → 14 ventanas, r = 52."""
    a, b = series_pair(*cointegrated_log_prices(2900, seed=5, lam=0.08, sigma=0.02))
    run = _run(a, b)
    assert run.range.n_obs == 2320
    assert run.range.n_unused_start == 52
    assert len(run.windows) == 14
    assert run.windows[-1].evaluation_end == run.split.validation_end


@pytest.mark.parametrize(("n", "ventanas"), [(789, 1), (787, None)])
def test_630_observaciones_dan_una_ventana_y_629_es_error(n, ventanas):
    """Con la división 60/20/20: 789 → 630 en el rango (1 ventana); 787 → 629 →
    VENTANAS_INSUFICIENTES, error del trabajo con el texto del diseño."""
    a, b = series_pair(*cointegrated_log_prices(n, seed=1))
    if ventanas is not None:
        run = _run(a, b)
        assert run.range.n_obs == 630
        assert len(run.windows) == ventanas
        assert run.range.n_unused_start == 0
        return
    with pytest.raises(ConfigError) as info:
        _run(a, b)
    assert info.value.code == "VENTANAS_INSUFICIENTES"
    assert "hay 629 observaciones en formación + validación" in info.value.message
    assert "504 + 126 = 630" in info.value.message


def test_division_sin_prueba_recorre_todos_los_datos():
    """Fracción de prueba 0: el rango son todos los datos (F5) y la nota lo dice."""
    a, b = series_pair(*cointegrated_log_prices(630, seed=1))
    run = _run(a, b, analysis=AnalysisConfig(split=SplitConfig(train=0.6, validation=0.4, test=0)))
    assert run.range.n_obs == 630 and len(run.windows) == 1
    assert run.range.end == a.data.index[-1].date()
    assert RANGE_NOTE_NO_TEST in run.notes and RANGE_NOTE not in run.notes
    a, b = series_pair(*cointegrated_log_prices(629, seed=1))
    with pytest.raises(ConfigError) as info:
        _run(a, b, analysis=AnalysisConfig(split=SplitConfig(train=0.6, validation=0.4, test=0)))
    assert info.value.code == "VENTANAS_INSUFICIENTES"


def test_una_sola_observacion_sin_usar_va_en_singular():
    """B8 (revisión de la fase 4, ronda 2): «Las 1 observaciones más antiguas del rango
    (2018-01-01 a 2018-01-01)» → «La observación más antigua del rango (…) no se usa»."""
    a, b = series_pair(*cointegrated_log_prices(631, seed=1))
    run = _run(a, b, analysis=AnalysisConfig(split=SplitConfig(train=0.6, validation=0.4, test=0)))
    assert run.range.n_unused_start == 1
    first = a.data.index[0].date().isoformat()
    assert (
        f"La observación más antigua del rango ({first}) no se usa: las ventanas se anclan al "
        "final del rango para cubrir las fechas más recientes."
    ) in run.notes
    assert not any("Las 1 observaciones" in n for n in run.notes)


@pytest.mark.parametrize(
    ("split", "n_train", "comparacion"),
    [
        (SplitConfig(train=0.8, validation=0.2, test=0), 504, "tantas como las 504"),
        (SplitConfig(train=0.6, validation=0.4, test=0), 378, "más que las 378"),
    ],
)
def test_nota_de_potencia_sin_menos_potencia_si_la_formacion_no_es_mayor(
    split, n_train, comparacion
):
    """Revisión de la fase 4, ronda 2 (H68): con una formación de 504 observaciones o menos la
    nota decía «frente a 504 de la formación completa: … tiene menos potencia», que es falso."""
    a, b = series_pair(*cointegrated_log_prices(630, seed=1))
    run = _run(a, b, analysis=AnalysisConfig(split=split))
    assert run.split.n_train == n_train
    note = next(n for n in run.notes if n.startswith("Cada ventana estima con 504"))
    assert "menos potencia" not in note
    assert comparacion in note and "frente a ella no pierde potencia" in note
    assert note == power_note(n_train)


def test_nota_de_potencia_con_formacion_mayor():
    assert power_note(900) == POWER_NOTE.format(e="504", n_train="900")
    assert power_note(1500) == POWER_NOTE.format(e="504", n_train="1.500")
    assert "menos potencia" in power_note(505)


def test_progreso_por_ventana(pair):
    """«Ventana k de K: estimación AAAA-MM-DD…AAAA-MM-DD.» antes de cada ventana."""
    messages: list[tuple[float, str]] = []
    run = run_walkforward(
        stub_config(), StubData(list(pair)), None, lambda p, m: messages.append((p, m))
    )
    w3 = run.windows[2]
    assert messages[2] == (
        pytest.approx(0.4),
        f"Ventana 3 de 5: estimación {w3.estimation_start}…{w3.estimation_end}.",
    )
    assert messages[-1][0] == 1.0
    assert len(messages) == 6


# --------------------------------------------------------------------------- sin información futura


def test_espia_cada_analisis_recibe_solo_su_estimacion(pair, monkeypatch):
    """``analyze_pair`` recibe exactamente las 504 fechas de una estimación (análisis y
    ejecutables), formación = estimación, sin validación ni prueba y con m = 2."""
    calls = []
    original = wf.analyze_pair

    def spy(a, b, config=None, **kwargs):
        calls.append((a.data.index, b.data.index, config, kwargs))
        return original(a, b, config, **kwargs)

    monkeypatch.setattr(wf, "analyze_pair", spy)
    run = _run(*pair)
    assert len(calls) == len(run.windows) == 5
    for (idx_a, idx_b, config, kwargs), w in zip(calls, run.windows, strict=True):
        assert len(idx_a) == len(idx_b) == 504
        assert idx_a.equals(idx_b)
        assert idx_a[0].date() == w.estimation_start
        assert idx_a[-1].date() == w.estimation_end
        assert idx_a[-1] < pd.Timestamp(w.evaluation_start)
        cut = kwargs["cut_dates"]
        assert cut.train_end == cut.validation_end == w.estimation_end
        assert config.fdr_family is None
        assert kwargs.get("family_pvalues") is None
        assert idx_a[-1].date() <= run.split.validation_end


def test_cambiar_precios_posteriores_a_t_no_cambia_nada_hasta_t(base, pair):
    """Obligatoria: con precios positivos y finitos, modificar los posteriores a t no cambia las
    ventanas cuya evaluación termina antes de t ni el diario, las operaciones y el PnL hasta t."""
    a, b = pair
    t = (pd.Timestamp(base.windows[2].evaluation_start) + pd.offsets.BDay(60)).date()
    after = _dates_mask(a) & (a.data.index > pd.Timestamp(t))
    changed = _run(_scaled(a, after, 1), _scaled(b, after, 2))
    assert changed.split == base.split and changed.range == base.range
    finished = [w for w in base.windows if w.evaluation_end < t]
    assert len(finished) == 2
    for w in finished:
        assert _window_view(changed.windows[w.k - 1]) == _window_view(w)
    # La ventana en curso: su estimación es anterior a t.
    assert _estimation_view(changed.windows[2]) == _estimation_view(base.windows[2])
    until = pd.Timestamp(t)
    left = base.aggregate.daily
    right = changed.aggregate.daily
    _same_daily(left[left["date"] <= until], right[right["date"] <= until])
    closed = [x.model_dump() for x in base.aggregate.trades if x.exit_date <= t]
    assert closed == [x.model_dump() for x in changed.aggregate.trades if x.exit_date <= t]
    assert closed  # hay operaciones cerradas antes de t
    # Y el resultado posterior sí cambia (la prueba no es trivial).
    assert not left["pnl_net"].equals(right["pnl_net"])


def test_cambiar_la_ventana_k_mas_1_no_cambia_la_ventana_k(base, pair):
    """Cambiar los precios del tramo de evaluación 3 no cambia las ventanas 1 y 2."""
    a, b = pair
    w3 = base.windows[2]
    mask = _dates_mask(a, w3.evaluation_start, w3.evaluation_end)
    changed = _run(_scaled(a, mask, 3), b)
    for k in (1, 2):
        assert _window_view(changed.windows[k - 1]) == _window_view(base.windows[k - 1])
        _same_daily(changed.windows[k - 1].daily, base.windows[k - 1].daily)
    assert _window_view(changed.windows[2]) != _window_view(w3)


def test_cambiar_la_evaluacion_k_no_cambia_su_estimacion(base, pair):
    """Cambiar los precios del tramo de evaluación 2 no cambia la estimación de la ventana 2
    (α, β, OU, validez y si opera)."""
    a, b = pair
    w2 = base.windows[1]
    mask = _dates_mask(a, w2.evaluation_start, w2.evaluation_end)
    changed = _run(_scaled(a, mask, 4), _scaled(b, mask, 5))
    assert _estimation_view(changed.windows[1]) == _estimation_view(w2)
    assert changed.windows[1].traded == w2.traded is True
    assert not changed.windows[1].daily["pnl_net"].equals(w2.daily["pnl_net"])


def test_precio_no_positivo_en_la_evaluacion(base, pair):
    """Un precio ≤ 0 dentro del tramo de evaluación 2: la ventana 2 queda SIMULACION_NO_POSIBLE
    con PnL 0 y la misma estimación; la ventana 1 no cambia."""
    a, b = pair
    w2 = base.windows[1]
    assert w2.traded and w2.n_trades > 0
    close = a.data["close"].copy()
    bad = pd.Timestamp(w2.evaluation_start) + pd.offsets.BDay(40)
    close[bad] = -1.0
    run = _run(_with_close(a, close), b)
    assert run.range == base.range
    broken = run.windows[1]
    assert broken.traded is False
    assert broken.not_traded_code == "SIMULACION_NO_POSIBLE"
    assert "precios estrictamente positivos" in broken.not_traded_reason
    assert any(c.code == "SIMULACION_NO_POSIBLE" for c in broken.discard_reasons)
    assert broken.simulation_error is not None
    assert (broken.gross_pnl, broken.total_costs, broken.net_pnl) == (0.0, 0.0, 0.0)
    assert (broken.daily["pnl_net"] == 0).all() and (broken.daily["equity"] == CAPITAL).all()
    assert _estimation_view(broken) == _estimation_view(w2)
    assert _window_view(run.windows[0]) == _window_view(base.windows[0])
    # La ventana siguiente estima con ese precio: queda ⛔ por sus propios datos pasados.
    assert run.windows[2].status == PairStatus.INSUFFICIENT_DATA
    assert run.windows[2].traded is False


# --------------------------------------------------------------------------- guarda F25 y rango


def test_ningun_precio_de_la_prueba_llega_al_avance(base, pair):
    """Cambiar los precios de la prueba (incluso a ≤ 0) no cambia nada: las series se cortan en
    el final de la validación antes de analizar (H27)."""
    a, b = pair
    test = _dates_mask(a, start=base.split.test_start)
    close = a.data["close"].copy()
    close[test] = -5.0
    run = _run(_with_close(a, close), _scaled(b, test, 6))
    assert run.split == base.split
    for left, right in zip(run.windows, base.windows, strict=True):
        assert _window_view(left) == _window_view(right)
    _same_daily(run.aggregate.daily, base.aggregate.daily)
    for series in run.series.values():
        assert series.data.index.max().date() <= base.split.validation_end


def test_estudio_con_prueba_pendiente_bloquea_el_avance(pair, tmp_path):
    """Guarda F25: un estudio pendiente que reserva fechas del rango → PERIODO_DE_PRUEBA_RESERVADO
    (error del trabajo); sin solape, el avance se ejecuta."""
    data = StubData(list(pair))
    store = StudyStore(tmp_path / "estudios")
    other = SplitConfig(train=0.5, validation=0.1, test=0.4)
    study = store.create(stub_config(analysis=AnalysisConfig(split=other)), data, "reserva")
    with pytest.raises(ConfigError) as info:
        run_walkforward(stub_config(), data, store)
    assert info.value.code == "PERIODO_DE_PRUEBA_RESERVADO"
    assert info.value.details["study_id"] == study.id
    # Un estudio cuya prueba empieza después del rango no lo bloquea.
    store2 = StudyStore(tmp_path / "otros")
    store2.create(stub_config(), data, "misma division")
    run = run_walkforward(stub_config(), data, store2)
    assert run.range.end < run.split.test_start


def test_division_congelada_incoherente(base, pair):
    """Una ``frozen_split`` que no corresponde a las fechas del par → DIVISION_INCOHERENTE."""
    bad = base.split.model_copy(update={"n_train": base.split.n_train + 1})
    with pytest.raises(ConfigError) as info:
        _run(*pair, frozen_split=bad)
    assert info.value.code == "DIVISION_INCOHERENTE"
    same = _run(*pair, frozen_split=base.split)
    assert [_window_view(w) for w in same.windows] == [_window_view(w) for w in base.windows]


def test_recalibracion_rechazada_antes_de_cargar_datos():
    """Recalibración → RECALIBRACION_NO_DISPONIBLE_EN_AVANCE sin leer ninguna serie."""
    cfg = stub_config(strategy=StrategyParams(beta_recalibration=BetaRecalibration()))
    with pytest.raises(ConfigError) as info:
        run_walkforward(cfg, StubData([]), None)
    assert info.value.code == "RECALIBRACION_NO_DISPONIBLE_EN_AVANCE"


# --------------------------------------------------------------------------- cierre y contabilidad


def test_cierre_al_final_de_cada_tramo(base):
    """Obligatoria: ninguna operación cruza el final de un tramo; la abierta en el penúltimo día
    sale con «fin_de_ventana» el último; ``open_at_end`` siempre falso."""
    n_end = 0
    for w in base.windows:
        assert w.backtest is not None and w.backtest.segment is None
        dates = pd.DatetimeIndex(w.daily["date"])
        penultimate, last = dates[-2].date(), dates[-1].date()
        for t in w.backtest.trades:
            assert t.open_at_end is False
            assert w.evaluation_start <= t.entry_date
            assert t.exit_date is not None and t.exit_date <= w.evaluation_end
            if t.exit_signal_date == penultimate:
                assert ExitReason.END_OF_WINDOW in t.active_exit_conditions
                assert t.exit_date == last
            if t.exit_reason == ExitReason.END_OF_WINDOW:
                n_end += 1
                assert (t.exit_signal_date, t.exit_date) == (penultimate, last)
        assert w.daily["q_y"].iloc[-1] == 0 and w.daily["q_x"].iloc[-1] == 0
        assert w.daily["unrealized"].iloc[-1] == 0
        assert w.n_end_of_window_exits == sum(
            t.exit_reason == ExitReason.END_OF_WINDOW for t in w.backtest.trades
        )
    assert n_end >= 1  # el caso se ejercita
    assert all(not t.open_at_end for t in base.aggregate.trades)
    assert base.aggregate.metrics.n_open_at_end == 0


def test_identidades_contables(base):
    """Obligatoria: bruto − costes = neto por ventana y en el agregado; capital final agregado =
    inicial + Σ neto; realizado + no realizado = total; Σ PnL de las ventanas = PnL agregado."""
    agg = base.aggregate
    for w in base.windows:
        assert w.gross_pnl - w.total_costs == pytest.approx(w.net_pnl, abs=1e-8)
        assert w.daily["pnl_net"].sum() == pytest.approx(w.net_pnl, abs=1e-8)
        assert w.metrics.final_equity == pytest.approx(CAPITAL + w.net_pnl, abs=1e-8)
    assert agg.gross_pnl - agg.total_costs == pytest.approx(agg.net_pnl, abs=1e-8)
    assert agg.net_pnl == pytest.approx(sum(w.net_pnl for w in base.windows), abs=1e-8)
    assert agg.gross_pnl == pytest.approx(sum(w.gross_pnl for w in base.windows), abs=1e-8)
    assert agg.total_costs == pytest.approx(sum(w.total_costs for w in base.windows), abs=1e-8)
    m = agg.metrics
    assert m.final_equity == pytest.approx(CAPITAL + sum(w.net_pnl for w in base.windows))
    daily = agg.daily
    assert daily["equity"].iloc[-1] == pytest.approx(m.final_equity)
    total = daily["equity"] - CAPITAL
    np.testing.assert_allclose(daily["realized_cum"] + daily["unrealized"], total, atol=1e-8)
    assert m.realized_pnl == pytest.approx(m.net_pnl) and m.unrealized_pnl == 0
    assert (daily["drawdown"] <= 0).all()
    assert m.n_trades == sum(w.n_trades for w in base.windows) == len(agg.trades)
    assert [t.trade_id for t in agg.trades] == list(range(1, len(agg.trades) + 1))


def test_metricas_del_agregado_a_mano(base):
    """H30: Sharpe = media(pnl/C₀)/desv(pnl/C₀)·√ppy y retorno total = Σ neto / C₀."""
    pnl = base.aggregate.daily["pnl_net"].to_numpy(dtype=float)
    r = pnl[1:] / CAPITAL
    m = base.aggregate.metrics
    assert m.periods_per_year == 252
    assert m.sharpe == pytest.approx(r.mean() / r.std(ddof=1) * math.sqrt(252), rel=1e-12)
    assert m.total_return == pytest.approx(pnl.sum() / CAPITAL, rel=1e-12)
    assert m.annualized_return == pytest.approx(r.mean() * 252, rel=1e-12)
    equity = CAPITAL + np.cumsum(pnl)
    worst = float(np.min(equity - np.maximum.accumulate(equity)))
    assert m.max_drawdown_amount == pytest.approx(worst)
    assert m.max_drawdown_capital == pytest.approx(worst / CAPITAL)


def test_ids_globales_y_eventos_renumerados(base):
    """``trade_id`` global = desplazamiento + id local; los textos «operación N» del diario y de
    los eventos usan el id global."""
    offset = 0
    daily = base.aggregate.daily
    for w in base.windows:
        local = w.backtest.trades
        mine = [t for t in base.aggregate.trades if t.ventana == w.k]
        assert [t.trade_id for t in mine] == [offset + t.trade_id for t in local]
        assert [t.local_trade_id for t in mine] == [t.trade_id for t in local]
        rows = daily[daily["ventana"] == w.k]
        ids = {int(x) for x in rows["trade_id"] if x is not None}
        assert ids == {t.trade_id for t in mine}
        for text in rows["event"]:
            for number in re.findall(r"[Oo]peración (\d+)", text):
                assert int(number) in ids
        offset += len(local)
    assert all("ventana" in e.details for e in base.aggregate.events)


# --------------------------------------------------------------------------- re-estimación


def test_reestimacion_coincide_con_el_ajuste_de_la_estimacion(base):
    """α, β y el OU de cada ventana coinciden con ``fit_hedge_ratio`` y
    ``fit_ou(estimated_residual=True)`` sobre su tramo de estimación."""
    series = base.series
    index = pair_final_index(series["a"], series["b"])
    close = {k: clean_series(series[k])[0].data["close"].astype(float) for k in ("a", "b")}
    cfg = base.config.analysis
    for w in base.windows:
        dates = index[
            (index >= pd.Timestamp(w.estimation_start)) & (index <= pd.Timestamp(w.estimation_end))
        ]
        assert len(dates) == 504
        prices = pd.DataFrame({k: close[k].reindex(dates) for k in ("a", "b")})
        dep, indep = ("a", "b") if w.direction == Direction.A_ON_B else ("b", "a")
        symbols = {"a": base.symbol_a, "b": base.symbol_b}
        assert (w.dependent, w.independent) == (symbols[dep], symbols[indep])
        hedge = fit_hedge_ratio(
            prices[dep], prices[indep], SpreadType.LOG, symbols[dep], symbols[indep]
        )
        assert (w.alpha, w.beta) == (pytest.approx(hedge.alpha), pytest.approx(hedge.beta))
        spread = compute_spread(prices[dep], prices[indep], hedge)
        ou = fit_ou(
            spread,
            time_unit="día de negociación",
            half_life_max=cfg.half_life_max,
            half_life_min=cfg.half_life_min,
            unit_root_alpha=cfg.alpha_level,
            estimated_residual=True,
            maxlag=cfg.maxlag,
            scale=float(np.std(np.log(prices[dep].to_numpy()))),
        )
        assert ou.valid == w.ou_valid
        if ou.valid:
            assert w.lam == pytest.approx(ou.lam)
            assert w.mu == pytest.approx(ou.mu)
            assert w.sigma_eq == pytest.approx(ou.sigma_eq)
            assert w.half_life == pytest.approx(ou.half_life)


def test_z_fuera_de_muestra_fijo_y_movil(base):
    """z del tramo con α, β, μ y σ_eq de la ventana; el móvil mira solo hacia atrás sobre el
    spread de estimación seguido del de evaluación."""
    w = base.windows[0]
    an = w.analysis
    series = base.series
    dates = pd.DatetimeIndex(w.daily["date"])
    close = {k: clean_series(series[k])[0].data["close"].astype(float) for k in ("a", "b")}
    prices = pd.DataFrame({k: close[k].reindex(dates) for k in ("a", "b")})
    dep, indep = ("a", "b") if an.chosen_direction == Direction.A_ON_B else ("b", "a")
    spread = compute_spread(prices[dep], prices[indep], an.hedge)
    fixed = out_of_sample_zscore(an, prices)
    np.testing.assert_allclose(fixed.to_numpy(), zscore(spread, an.ou).to_numpy())
    np.testing.assert_allclose(fixed.to_numpy(), w.daily["z"].to_numpy())
    moving = out_of_sample_zscore(an, prices, zscore_mode="movil", rolling_window=63)
    expected = rolling_zscore(pd.concat([an.spread, spread]), 63).iloc[504:]
    assert moving.index.equals(dates)
    np.testing.assert_allclose(moving.to_numpy(), expected.to_numpy())
    assert np.isfinite(moving.to_numpy()).all()


def test_ou_invalido_no_opera(tmp_path):
    """XOM/CVX (paseos independientes): ventanas «sin operar», PnL 0, motivos registrados y sin
    λ, μ, σ_eq ni vida media (§17)."""
    fy = FakeYahoo()
    series = [fy.get_history(s, date(2016, 1, 4), date(2021, 12, 31)) for s in ("XOM", "CVX")]
    run = run_walkforward(stub_config(("XOM", "CVX"), provider="yahoo"), StubData(series), None)
    assert len(run.windows) == 5
    not_traded = [w for w in run.windows if not w.traded]
    assert not_traded
    for w in not_traded:
        assert w.net_pnl == w.gross_pnl == w.total_costs == 0.0
        assert w.discard_reasons and w.not_traded_reason
        assert w.not_traded_code is not None
        assert (w.daily["pnl_net"] == 0).all() and (w.daily["equity"] == CAPITAL).all()
        assert w.daily["event"].iloc[0].startswith(f"Tramo de evaluación {w.k} sin operar: ")
        assert w.metrics is None and w.n_trades == 0
    for w in run.windows:
        if not w.ou_valid:
            assert (w.lam, w.mu, w.sigma_eq, w.half_life) == (None, None, None, None)
    assert run.aggregate.n_windows_not_traded == len(not_traded)


def test_sint_ind_no_opera():
    """El par sintético independiente (SINT-IND) no opera en ninguna ventana."""
    a, b = synthetic_preset("SINT-IND")
    run = run_walkforward(stub_config((a.symbol, b.symbol)), StubData([a, b]), None)
    assert run.is_synthetic
    assert not any(w.traded for w in run.windows)
    assert run.aggregate.net_pnl == 0.0
    assert all(w.discard_reasons for w in run.windows)


# --------------------------------------------------------------------------- dirección y CSV


def test_dependiente_e_independiente_reflejan_el_cambio_de_direccion(base):
    """El diario y las operaciones llevan ``dependiente`` e ``independiente``, y reflejan que la
    dirección cambia entre ventanas."""
    deps = [w.dependent for w in base.windows]
    assert set(deps) == {"AAA", "BBB"}
    files = walkforward_export_files(base)
    daily = pd.read_csv(io.BytesIO(files["diario.csv"]))
    trades = pd.read_csv(io.BytesIO(files["operaciones.csv"]))
    for frame in (daily, trades):
        assert list(frame.columns[:4]) == ["tipo_datos", "ventana", "dependiente", "independiente"]
        by_window = frame.groupby("ventana")[["dependiente", "independiente"]].first()
        for w in base.windows:
            if w.k in by_window.index:
                assert tuple(by_window.loc[w.k]) == (w.dependent, w.independent)
        assert set(frame["dependiente"]) == {"AAA", "BBB"}
    assert len(trades) == len(base.aggregate.trades)
    assert trades["operacion"].tolist() == [t.trade_id for t in base.aggregate.trades]


# --------------------------------------------------------------------------- avisos y notas


@pytest.mark.parametrize("variant", ["base", "movil", "sintetico"])
def test_avisos_de_los_tramos_sin_formacion_ni_prueba(base, pair, variant):
    """H34: los avisos de cada tramo no contienen «Formación», «DENTRO DE MUESTRA» ni «prueba»."""
    if variant == "base":
        run = base
    elif variant == "movil":
        run = _run(*pair, strategy=StrategyParams(zscore_mode="movil"))
        assert all(w.warnings for w in run.windows if w.traded)
    else:
        a, b = synthetic_preset("SINT-COI")
        run = run_walkforward(stub_config((a.symbol, b.symbol)), StubData([a, b]), None)
        assert any(w.warnings for w in run.windows)
    for w in run.windows:
        texts = list(w.warnings) + (w.backtest.warnings if w.backtest is not None else [])
        for text in texts:
            assert "Formación" not in text
            assert "DENTRO DE MUESTRA" not in text
            assert "prueba" not in text.lower()


def test_causas_de_las_ventanas_nombran_la_ventana_de_estimacion(base):
    """Revisión de la fase 4, ronda 2 (H69): las causas de cada ventana decían «en formación» y
    «en la ventana evaluada (formación)» aunque la ventana estime con datos de la validación."""
    texts = [c.message for w in base.windows for c in [*w.causes, *w.discard_reasons]]
    assert texts
    assert any("cointegración en la ventana de estimación" in t for t in texts)
    for text in texts:
        assert "en formación" not in text and "(formación)" not in text


def test_serie_no_i1_en_una_ventana_nombra_la_ventana():
    """Una serie estacionaria en la ventana: la causa dice «en la ventana de estimación»; el
    análisis de un par sigue diciendo «en formación» (textos de la fase 3 intactos)."""
    rng = np.random.default_rng(3)
    n = 1000
    dates = pd.bdate_range("2018-01-01", periods=n)
    walk = 100 * np.exp(np.cumsum(rng.normal(0, 0.01, n)))
    flat = 100 * np.exp(rng.normal(0, 0.01, n))
    a = make_series(flat, symbol="EST", dates=dates)
    b = make_series(walk, symbol="RW", dates=dates)
    window = analyze_pair(a, b, AnalysisConfig(), sample="ventana")
    pair = analyze_pair(a, b, AnalysisConfig())
    cause = next(c for c in window.causes if c.code == "SERIE_NO_I1")
    assert "en la ventana de estimación (no es compatible con I(1))" in cause.message
    cause = next(c for c in pair.causes if c.code == "SERIE_NO_I1")
    assert "en formación (no es compatible con I(1))" in cause.message


def test_notas_obligatorias(base):
    """Rango, potencia con 504 observaciones (B.5), reutilización de la selección y
    observaciones sin usar; sin lenguaje promocional."""
    notes = base.notes
    assert RANGE_NOTE in notes
    assert POWER_NOTE.format(e=504, n_train="900") in notes
    assert SELECTION_REUSE_NOTE in notes
    assert any(n.startswith("Las 66 observaciones más antiguas") for n in notes)
    readme = walkforward_export_files(base)["LEEME.txt"].decode("utf-8").lower()
    for text in [*map(str.lower, notes), readme]:
        for word in PROMOTIONAL:
            assert word not in text


def test_configuracion_final_reproducible(base, pair):
    """La configuración devuelta fija las instantáneas y la división, sin la prueba, y su hash
    corresponde a su contenido."""
    cfg = base.config
    assert cfg.include_test is False
    assert cfg.frozen_split == base.split
    assert cfg.pair.a.snapshot_id == "stub-AAA" and cfg.pair.b.snapshot_id == "stub-BBB"
    assert cfg.config_hash == config_hash(cfg)
    # La misma división que daría ``run_pair`` con la configuración base.
    assert run_pair(stub_config(), StubData(list(pair))).config.frozen_split == base.split


# --------------------------------------------------------------------------- exportación


def test_zip_determinista_byte_a_byte(pair, base, monkeypatch):
    """Dos ejecuciones independientes producen exactamente los mismos bytes; cinco archivos en
    orden y ``avance_config.json`` se carga como run_config.json con su hash."""
    monkeypatch.setenv("GIT_COMMIT", "0123456789abcdef0123456789abcdef01234567")
    first = walkforward_zip_bytes(_run(*pair))
    second = walkforward_zip_bytes(_run(*pair))
    assert first == second
    names = zipfile.ZipFile(io.BytesIO(first)).namelist()
    assert names == [
        "LEEME.txt",
        "ventanas.csv",
        "diario.csv",
        "operaciones.csv",
        "avance_config.json",
    ]
    excel = walkforward_zip_bytes(base, excel_es=True)
    assert excel == walkforward_zip_bytes(base, excel_es=True)
    files = walkforward_export_files(base)
    raw = json.loads(files["avance_config.json"])
    assert raw["avance_por_ventanas"]["observaciones_estimacion"] == 504
    assert raw["avance_por_ventanas"]["observaciones_evaluacion"] == 126
    assert raw["avance_por_ventanas"]["paso"] == 126
    loaded = parse_run_config(files["avance_config.json"], "avance_config.json")
    assert loaded.config_hash == base.config.config_hash
    windows = pd.read_csv(io.BytesIO(files["ventanas.csv"]))
    assert len(windows) == 5
    assert windows["observaciones_estimacion"].eq(504).all()
    daily = pd.read_csv(io.BytesIO(files["diario.csv"]))
    assert len(daily) == 630
    assert list(daily.columns[4:]) == list(DAILY_HEADERS.values())


def test_leeme_agrupa_los_miles_del_rango_y_las_ventanas(base):
    """Cierre de la fase 4 (H81; precisa H78): el LEEME del avance escribía «1200 observaciones
    comunes del par», sin el separador de miles que usan la interfaz y el resto del LEEME."""
    readme = walkforward_export_files(base)["LEEME.txt"].decode("utf-8")
    assert "1.200 observaciones comunes del par." in readme
    part = readme.split("RANGO DEL AVANCE\n", 1)[1].split("\n\nRESULTADO DEL AGREGADO", 1)[0]
    without_dates = re.sub(r"\d{4}-\d{2}-\d{2}", "", part)
    assert not re.search(r"\d{4,}", without_dates), without_dates


def test_leeme_da_el_agregado_con_el_formato_de_la_interfaz(base):
    """A11: la sección RESULTADO DEL AGREGADO del LEEME usa el formato de la pestaña 6 (coma
    decimal, 2 decimales en moneda y Sharpe, porcentajes en retornos y drawdown), no floats con
    12 cifras y punto decimal; los valores completos siguen en los CSV."""
    readme = walkforward_export_files(base)["LEEME.txt"].decode("utf-8")
    section = readme.split("RESULTADO DEL AGREGADO\n", 1)[1].split("\n\n", 1)[0]
    m = base.aggregate.metrics

    def es(x: float, d: int = 2) -> str:
        return f"{x:,.{d}f}".replace(",", "_").replace(".", ",").replace("_", ".")

    def signed(x: float) -> str:
        return f"+{es(x)}" if x > 0 else es(x)

    assert f"- PnL neto: {signed(m.net_pnl)}" in section
    assert f"- Costes totales: {es(m.total_costs)}" in section
    assert (
        f"- Retorno total (Σ neto / capital inicial): {signed(m.total_return * 100)} %" in section
    )
    assert f"- Sharpe: {es(m.sharpe)}" in section
    assert f"(% del capital inicial): {es(m.max_drawdown_capital * 100)} %" in section
    assert f"- Operaciones cerradas: {m.n_trades}" in section
    assert "Redondeado como en la pestaña 6" in section
    # Ningún número con punto decimal (el punto solo separa miles: grupos de 3 cifras) ni con
    # más de 2 decimales en la sección.
    assert not re.search(r"\d\.(\d{1,2}(?!\d)|\d{4,})", section), section
    assert not re.search(r",\d{3,}", section), section


def test_exportacion_sintetica_lleva_prefijo():
    """Con datos sintéticos todos los archivos y el nombre base llevan SINTETICO_; los OU
    inválidos dejan vacías λ, μ, σ_eq y la vida media."""
    a, b = synthetic_preset("SINT-IND")
    run = run_walkforward(stub_config((a.symbol, b.symbol)), StubData([a, b]), None)
    files = walkforward_export_files(run)
    assert all(name.startswith("SINTETICO_") for name in files)
    assert walkforward_basename(run).startswith("SINTETICO_avance_")
    windows = pd.read_csv(io.BytesIO(files["SINTETICO_ventanas.csv"]))
    assert (windows["tipo_datos"] == "SINTETICO").all()
    invalid = windows[windows["ou_valido"] == "no"]
    assert not invalid.empty
    assert invalid[["lambda", "mu", "sigma_eq", "vida_media"]].isna().all().all()
    readme = files["SINTETICO_LEEME.txt"].decode("utf-8")
    assert "DATOS SINTÉTICOS" in readme
