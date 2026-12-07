"""Recalibración de β de extremo a extremo (fase 4: sección C, decisiones H18, H24 y H32).

Cadena completa: ``analyze_pair`` → ``analysis_recalibration`` (tramos sin información futura)
→ ``segment_input(…, recalibration=…)`` → motor → ``run_pair`` → exportación (ZIP, LEEME e
informe HTML). Con β fijo los bytes del ZIP son los de la fase 3 (lo comprueba
``test_export_referencia_fase3.py``); aquí, que el modo recalibrado añade sus archivos y textos.
"""

from __future__ import annotations

import csv
import dataclasses
import io
import math
import re

import numpy as np
import pandas as pd
import pytest
from conftest import cointegrated_log_prices
from integration_helpers import StubData, series_pair, stub_config, synthetic_preset

from mrlab.analysis.pair_pipeline import AnalysisConfig, analyze_pair
from mrlab.analysis.runner import (
    TRAIN_FIXED_BETA_NOTE,
    analysis_recalibration,
    run_pair,
    segment_input,
)
from mrlab.backtest.engine import RECALIBRATION_DAILY_COLUMNS, BacktestResult, run_backtest
from mrlab.config import REPO_ROOT
from mrlab.data.providers.synthetic import (
    beta_shift_truth,
    generate_universe,
    synthetic_universe_truth,
)
from mrlab.domain.errors import ConfigError
from mrlab.domain.models import DataOrigin, Segment
from mrlab.model.recalibration import RECALIBRATION_EXPLANATION, RECALIBRATION_POWER_NOTE
from mrlab.reporting.export import (
    DAILY_FILE,
    FILE_ORDER,
    REBALANCE_FILE,
    RECALIBRATION_FILE,
    STATS_FILE,
    TRADES_FILE,
    export_files,
    readme_txt,
)
from mrlab.reporting.html_report import report_html
from mrlab.reporting.run_config import RunConfig
from mrlab.stats.cointegration import Direction
from mrlab.strategy.params import BetaRecalibration, CostParams, StrategyParams
from mrlab.strategy.state_machine import ExitReason

DEFAULT = BetaRecalibration()  # ventanas de 252, cada 21
RECALIBRATED = (Segment.VALIDATION, Segment.TEST)


@pytest.fixture(autouse=True)
def fixed_code_version(monkeypatch):
    monkeypatch.setenv("GIT_COMMIT", "prueba-wp3")


def _run(series, *, recal: BetaRecalibration | None = DEFAULT, include_test=True, **strategy):
    symbols = (series[0].symbol, series[1].symbol)
    params = StrategyParams(beta_recalibration=recal, **strategy)
    config = stub_config(symbols, strategy=params)
    return run_pair(config, StubData(list(series)), include_test=include_test)


@pytest.fixture(scope="module")
def rup():
    return synthetic_preset("SINT-RUP")


@pytest.fixture(scope="module")
def rup_result(rup):
    with pytest.MonkeyPatch.context() as mp:
        mp.setenv("GIT_COMMIT", "prueba-wp3")
        return _run(rup)


@pytest.fixture(scope="module")
def universe():
    return {s.symbol: s for s in generate_universe(7)}


def _true_pairs(group: str) -> list[tuple[str, str]]:
    truth = synthetic_universe_truth(7)
    return [(p.symbol_a, p.symbol_b) for p in truth.true_pairs if p.group == group]


def _segments(bt: BacktestResult):
    assert bt.rebalancing is not None
    return bt.rebalancing.segments


# --------------------------------------------------------------------------- sin información futura


def _shifted(series, after: pd.Timestamp, seed: int):
    """La misma serie con los cierres posteriores a ``after`` cambiados (en torno a +5 %)."""
    data = series.data.copy()
    late = data.index > after
    rng = np.random.default_rng(seed)
    data.loc[late, "close"] *= np.exp(rng.normal(0.0, 0.03, int(late.sum())) + 0.05)
    return dataclasses.replace(series, data=data)


def test_sin_informacion_futura_de_extremo_a_extremo():
    """Obligatoria (sin información futura): cambiar los precios posteriores a t_k no cambia
    α_k, β_k, μ_k ni σ_eq,k, ni el z, las señales, las posiciones o el PnL hasta t_k."""
    log_a, log_b = cointegrated_log_prices(n=1000, seed=4, lam=0.15, sigma=0.012)
    a, b = series_pair(log_a, log_b)
    params = BetaRecalibration(window=120, every=15)
    strategy = StrategyParams(entry_z=1.5, beta_recalibration=params)

    def simulate(a, b):
        an = analyze_pair(a, b, AnalysisConfig())
        assert an.strategy_allowed
        path = analysis_recalibration(an, params, end=an.split.test_end)
        inp = segment_input(
            an, an.zscore, Segment.VALIDATION, (a, b), DataOrigin.HISTORICAL, recalibration=path
        )
        return an, path, run_backtest(inp, strategy, CostParams())

    an, path, bt = simulate(a, b)
    k = 6
    t_k = an.aligned.prices.index.get_loc(pd.Timestamp(an.split.train_end)) + k * params.every
    when = an.aligned.prices.index[t_k]
    assert an.split.validation_start <= when.date() < an.split.validation_end
    an2, path2, bt2 = simulate(_shifted(a, when, 1), _shifted(b, when, 2))

    assert an2.hedge == an.hedge and an2.ou == an.ou  # la formación no cambia
    assert path2.segments[: k + 1] == path.segments[: k + 1]
    assert path2.segments[k + 1] != path.segments[k + 1]  # control: después sí cambia
    pd.testing.assert_frame_equal(path2.frame.loc[:when], path.frame.loc[:when])
    upto = bt.daily["date"] <= when
    assert (bt.daily.loc[upto, "q_y"] != 0).any(), "debe haber posiciones antes de t_k"
    pd.testing.assert_frame_equal(bt2.daily.loc[upto], bt.daily.loc[upto])
    assert list(bt2.daily.columns)[-3:] == list(RECALIBRATION_DAILY_COLUMNS)


def test_sin_la_prueba_sus_precios_no_se_leen(rup, rup_result):
    """Sin la prueba, los tramos terminan al final de la validación y la validación es la misma
    que con la prueba (la malla no depende de hasta dónde se calcule)."""
    an = analyze_pair(*rup, AnalysisConfig())
    path = analysis_recalibration(an, DEFAULT)
    assert path.frame.index[-1].date() == an.split.validation_end
    without = _run(rup, include_test=False)
    assert Segment.TEST not in without.backtests
    pd.testing.assert_frame_equal(
        without.backtests[Segment.VALIDATION].daily, rup_result.backtests[Segment.VALIDATION].daily
    )


# --------------------------------------------------------------------------- identidad y formación


def test_identidad_con_beta_fijo():
    """Con window = observaciones de formación y every ≥ la longitud de la validación, el tramo
    0 reproduce α, β, μ y σ_eq de la formación y el diario y las operaciones son los mismos
    bytes que con β fijo."""
    series = synthetic_preset("SINT-COI")
    an = analyze_pair(*series, AnalysisConfig())
    params = BetaRecalibration(window=an.split.n_train, every=an.split.n_validation)
    path = analysis_recalibration(an, params)
    first = path.segments[0]
    assert len(path.segments) == 1
    assert (first.alpha, first.beta) == (an.hedge.alpha, an.hedge.beta)
    assert (first.mu, first.sigma_eq) == (an.ou.mu, an.ou.sigma_eq)

    fixed = _run(series, recal=None, include_test=False)
    recal = _run(series, recal=params, include_test=False)
    assert recal.backtests[Segment.VALIDATION].rebalancing.n_rebalances == 0
    fixed_files, recal_files = export_files(fixed), export_files(recal)
    for base in (DAILY_FILE, TRADES_FILE):
        name = f"SINTETICO_{base}"
        assert recal_files[name] == fixed_files[name]
    assert (
        recal.backtests[Segment.VALIDATION].metrics == fixed.backtests[Segment.VALIDATION].metrics
    )


def test_formacion_con_beta_fijo_y_nota(rup_result):
    """La formación (ilustrativa) usa siempre el β fijo, con una nota; validación y prueba usan
    β por tramos, con su resumen y las columnas diarias extra."""
    train = rup_result.backtests[Segment.TRAIN]
    assert train.rebalancing is None
    assert TRAIN_FIXED_BETA_NOTE.format(window=252, every=21) in train.warnings
    assert not set(RECALIBRATION_DAILY_COLUMNS) & set(train.daily.columns)
    for segment in RECALIBRATED:
        bt = rup_result.backtests[segment]
        assert bt.rebalancing is not None
        assert set(RECALIBRATION_DAILY_COLUMNS) <= set(bt.daily.columns)
        note = next(w for w in bt.warnings if "con β recalibrado" in w)
        assert "tramos válidos:" in note and "Rebalanceos de β:" in note


# --------------------------------------------------------------------------- costes de rebalanceo


def _rows(content: bytes) -> list[dict[str, str]]:
    return list(csv.DictReader(io.StringIO(content.decode("utf-8"))))


def test_costes_de_rebalanceo(rup_result):
    """Obligatoria: ``rebalancing.rebalance_costs`` = suma de los costes de los eventos
    «rebalanceo_beta» = la parte de los costes de transacción que no viene de entradas ni de
    salidas; ``rebalanceos.csv`` tiene una fila por evento y suma lo mismo."""
    files = export_files(rup_result)
    csv_rows = _rows(files[f"SINTETICO_{REBALANCE_FILE}"])
    total_events = 0
    for segment in RECALIBRATED:
        bt = rup_result.backtests[segment]
        summary = bt.rebalancing
        events = [e for e in bt.events if e.kind == "rebalanceo_beta"]
        assert not [e for e in bt.events if e.kind == "reduccion_apalancamiento"]
        total_events += len(events)
        assert summary.n_rebalances == len(events)
        event_costs = sum(e.details["comision"] + e.details["slippage"] for e in events)
        assert summary.rebalance_costs == pytest.approx(event_costs, rel=1e-12, abs=1e-12)
        assert summary.rebalance_commission == pytest.approx(
            sum(e.details["comision"] for e in events), rel=1e-12, abs=1e-12
        )
        # Costes de transacción de los días en que no se ejecuta ninguna entrada ni salida.
        executions = {t.entry_date for t in bt.trades} | {
            t.exit_date for t in bt.trades if t.exit_date is not None
        }
        daily = bt.daily
        other = ~daily["date"].dt.date.isin(executions)
        trading = daily["cost_commission"] + daily["cost_slippage"]
        assert float(trading[other].sum()) == pytest.approx(event_costs, rel=1e-9, abs=1e-9)
        assert sum(r.costs for r in summary.by_trade) == pytest.approx(event_costs, abs=1e-12)
        mine = [r for r in csv_rows if r["segmento"] == segment.value]
        assert len(mine) == len(events)
        assert sum(float(r["costes"]) for r in mine) == pytest.approx(
            summary.rebalance_costs, rel=1e-9, abs=1e-12
        )
        assert [int(r["operacion"]) for r in mine] == [e.details["trade_id"] for e in events]
        stats = files[f"SINTETICO_{STATS_FILE}"].decode("utf-8")
        assert f"metricas,{segment.value},rebalanceos_numero,{len(events)}" in stats
        assert f"metricas,{segment.value},rebalanceos_costes," in stats
    assert total_events > 0, "el escenario debe tener rebalanceos"
    assert "metricas,formacion,rebalanceos" not in files[f"SINTETICO_{STATS_FILE}"].decode()


# --------------------------------------------------------------------------- validez de los tramos


def test_sint_rup_beta_por_tramo_recupera_el_cambio(rup):
    """Con SINT-RUP, β por tramo pasa de 1,0 a 1,4: error < 0,1 en los tramos estimados del todo
    antes o del todo después del cambio."""
    truth = beta_shift_truth()
    an = analyze_pair(*rup, AnalysisConfig())
    assert an.chosen_direction == Direction.A_ON_B  # A es la dependiente del generador
    path = analysis_recalibration(an, DEFAULT, end=an.split.test_end)
    after = [s for s in path.segments if s.estimation_start >= truth.shift_date]
    before = [s for s in path.segments if s.estimation_end < truth.shift_date]
    assert len(after) >= 3 and len(before) >= 3
    assert all(abs(s.beta - truth.beta_after) < 0.1 for s in after)
    assert all(abs(s.beta - truth.beta_before) < 0.1 for s in before)


def _matematicas_10_1_ejemplo() -> str:
    """Texto del ejemplo SINT-RUP de MATEMATICAS §10.1, sin saltos de línea."""
    text = (REPO_ROOT / "docs" / "MATEMATICAS.md").read_text(encoding="utf-8")
    part = text.split("**Ejemplo: `SINT-RUP`", 1)[1].split("**En el código:**", 1)[0]
    return re.sub(r"\s+", " ", part)


def test_el_ejemplo_sint_rup_de_matematicas_usa_solo_la_validacion(rup):
    """Revisión de la fase 4 (§8.1 y §17): el ejemplo SINT-RUP compara β fijo y recalibrado SOLO
    con la validación. Antes citaba la prueba (7,96 y «7 de sus 10 operaciones»), que solo se
    obtiene ejecutando la prueba del mismo par en dos estudios: el segundo queda contaminado.
    Las cifras del texto (también las de la pestaña 5 y de Aprende) salen de aquí, sin la prueba."""
    text = _matematicas_10_1_ejemplo()
    assert "7,96" not in text and "29 tramos" not in text and "en la prueba" not in text.lower()
    assert "«prueba contaminada»" in text

    def validation(recal):
        result = _run(rup, recal=recal, include_test=False)
        assert Segment.TEST not in result.backtests  # sin mirar la prueba
        return result.backtests[Segment.VALIDATION]

    fixed, recal = validation(None), validation(DEFAULT)
    for bt in (fixed, recal):
        assert len(bt.trades) == 5
        assert sum(t.exit_reason == ExitReason.STOP_Z for t in bt.trades) == 1
    assert f"{fixed.daily['z'].abs().max():.2f}" == "3.68"
    assert f"{recal.daily['z'].abs().max():.2f}" == "3.61"
    segments = _segments(recal)
    assert len(segments) == 15 and all(s.valid for s in segments)
    betas = [s.beta for s in segments]
    sigmas = [s.sigma_eq for s in segments]
    half_lives = [s.half_life for s in segments]
    assert (f"{min(betas):.2f}", f"{max(betas):.2f}") == ("0.95", "1.07")
    assert (f"{min(sigmas):.4f}", f"{max(sigmas):.4f}") == ("0.0080", "0.0099")
    assert (f"{min(half_lives):.1f}", f"{max(half_lives):.1f}") == ("5.4", "7.6")
    last = segments[-1]
    assert last.applies_from.isoformat() == "2022-07-29" and f"{last.beta:.2f}" == "1.07"
    shift = pd.Timestamp(beta_shift_truth().shift_date)
    index = rup[0].data.index
    window = index[
        (index >= pd.Timestamp(last.estimation_start))
        & (index <= pd.Timestamp(last.estimation_end))
    ]
    assert len(window) == 252 and int((window >= shift).sum()) == 69
    for quoted in (
        "el |z| máximo es 3,68",
        "una de sus 5 operaciones termina por el stop en z",
        "la validación tiene 15 tramos, todos válidos, con β_k entre 0,95 y 1,07, σ_eq,k entre "
        "0,0080 y 0,0099 y vida media entre 5,4 y 7,6 días",
        "(1,07 desde el 2022-07-29), porque su ventana tiene 69 de sus 252 observaciones",
        "El |z| máximo es 3,61",
    ):
        assert quoted in text, quoted


def _fractions(a, b) -> tuple[float, float, list]:
    an = analyze_pair(a, b, AnalysisConfig())
    assert an.strategy_allowed
    path = analysis_recalibration(an, DEFAULT, end=an.split.test_end)
    n = len(path.segments)
    return path.n_valid / n, path.n_adf_rejects / n, list(path.segments)


@pytest.mark.parametrize("group", ["G1", "G2"])
def test_fraccion_de_tramos_validos_en_el_universo_sintetico(group, universe):
    """Obligatoria (H32): en los pares verdaderos de G1 (λ = 0,05) y G2 (λ = 0,10) de SINT-UNI,
    al menos el 95 % de los tramos de validación + prueba son válidos con 252/21, y el ADF se
    informa en cada tramo. En G1 el ADF rechaza en muchos menos tramos: la validez no depende
    de él (las dos fracciones se calculan por separado)."""
    pairs = _true_pairs(group)
    assert pairs
    for sym_a, sym_b in pairs:
        valid, rejects, segments = _fractions(universe[sym_a], universe[sym_b])
        assert valid >= 0.95, (sym_a, sym_b, valid)
        assert all(s.adf_pvalue is not None and s.adf_rejects is not None for s in segments)
        assert rejects == sum(bool(s.adf_rejects) for s in segments) / len(segments)
        if group == "G1":
            assert rejects < valid
            assert any(s.valid and not s.adf_rejects for s in segments)


def test_fraccion_de_tramos_validos_en_sint_rup(rup):
    """Obligatoria (H32): con SINT-RUP (cambio de β en la validación) también ≥ 95 % válidos."""
    valid, _, segments = _fractions(*rup)
    assert valid >= 0.95
    assert all(s.adf_rejects is not None for s in segments)


def test_paseos_independientes_tambien_dan_tramos_validos():
    """SINT-IND (sin cointegración): ≥ 90 % de tramos con 0 < b̂ < 1. La validez de un tramo no
    detecta una ruptura (texto obligatorio de C.5); la evidencia es la de la formación."""
    an = analyze_pair(*synthetic_preset("SINT-IND"), AnalysisConfig())
    assert not an.strategy_allowed  # sin permiso para operar: run_pair no recalibra
    path = analysis_recalibration(an, DEFAULT, end=an.split.test_end)  # solo para documentarlo
    assert path.n_valid / len(path.segments) >= 0.9
    assert "un tramo de recalibración válido no prueba que la relación siga viva" in (
        RECALIBRATION_POWER_NOTE
    )


def test_sin_permiso_para_operar_no_hay_backtests():
    result = _run(synthetic_preset("SINT-IND"))
    assert not result.analysis.strategy_allowed and result.backtests == {}


def test_adf_que_no_rechaza_no_provoca_la_salida_recalibracion(universe):
    """Un tramo con 0 < b̂ < 1 cuyo ADF no rechaza NO cierra la posición ni bloquea entradas."""
    sym_a, sym_b = ("SINT-UNI-03", "SINT-UNI-04")
    assert (sym_a, sym_b) in _true_pairs("G1")
    result = _run((universe[sym_a], universe[sym_b]))
    n_trades = 0
    for segment in RECALIBRATED:
        bt = result.backtests[segment]
        assert any(s.valid and not s.adf_rejects for s in _segments(bt))
        assert all(s.valid for s in _segments(bt))
        kinds = {e.kind for e in bt.events}
        assert not kinds & {"salida_recalibracion", "senal_ignorada_recalibracion"}
        assert all(t.exit_reason != ExitReason.RECALIBRATION for t in bt.trades)
        n_trades += len(bt.trades)
    assert n_trades > 0


def _broken_pair(n: int = 1000, start: int = 650, stop: int = 760):
    """Cointegrado (λ = 0,15) salvo un tramo con residuo explosivo (b > 1) en [start, stop)."""
    rng = np.random.default_rng(23)
    log_b = np.log(80.0) + np.cumsum(rng.normal(0.0, 0.01, n))
    u = np.zeros(n)
    for t in range(1, n):
        coef = 1.05 if start <= t < stop else math.exp(-0.15)
        u[t] = coef * u[t - 1] + rng.normal(0.0, 0.004)
    return series_pair(0.1 + log_b + u, log_b)


def test_tramo_con_b_mayor_o_igual_a_uno_cierra_y_bloquea():
    """Un tramo con b̂ ≥ 1 (residuo explosivo en su ventana) cierra la posición abierta con la
    salida «recalibracion» y el detalle «sin reversión estimable…», y no deja entrar mientras
    dura. El z antes del tramo se fija a mano para tener una posición abierta al empezar."""
    a, b = _broken_pair()
    an = analyze_pair(a, b, AnalysisConfig())
    assert an.strategy_allowed
    params = BetaRecalibration(window=60, every=20)
    path = analysis_recalibration(an, params)
    inp = segment_input(
        an, an.zscore, Segment.VALIDATION, (a, b), DataOrigin.HISTORICAL, recalibration=path
    )
    rows = inp.recalibration.frame
    bad = next(s for s in inp.recalibration.segments if not s.valid)
    assert bad.b_hat >= 1 and bad.reason.startswith("sin reversión estimable")
    assert path.segments[bad.k - 1].valid
    dates = rows.index
    in_bad = rows["tramo"] == bad.k
    r0 = int(np.argmax(in_bad.to_numpy()))
    z = inp.z.copy()
    z.iloc[:r0] = 0.0
    z.iloc[r0 - 4] = -2.5  # señal larga; se ejecuta en r0 − 3
    z.iloc[r0 - 3 : r0] = -1.0  # sigue abierta (ni salida ni stop)
    assert z[in_bad].isna().all()  # el z de un tramo no válido es NaN (O5)
    bt = run_backtest(dataclasses.replace(inp, z=z), StrategyParams(), CostParams())

    trade = bt.trades[0]
    assert trade.entry_signal_date == dates[r0 - 4].date()
    assert trade.exit_reason == ExitReason.RECALIBRATION
    assert (trade.exit_signal_date, trade.exit_date) == (dates[r0].date(), dates[r0 + 1].date())
    exit_event = next(e for e in bt.events if e.kind == "salida_recalibracion")
    assert exit_event.details["motivo"].startswith(
        f"sin reversión estimable en la recalibración {bad.k} (b̂ = "
    )
    bad_dates = {d.date() for d in dates[in_bad.to_numpy()]}
    assert not [t for t in bt.trades if t.entry_signal_date in bad_dates]


# --------------------------------------------------------------------------- exportación


def test_zip_con_recalibracion_anade_archivos_y_textos(rup_result):
    """Con β recalibrado, el ZIP añade recalibraciones.csv y rebalanceos.csv después de
    pruebas_estadisticas.csv, y el LEEME y el informe HTML llevan los textos de C.5."""
    files = export_files(rup_result)
    expected = list(FILE_ORDER)
    cut = expected.index(STATS_FILE) + 1
    expected[cut:cut] = [RECALIBRATION_FILE, REBALANCE_FILE]
    assert list(files) == [f"SINTETICO_{name}" for name in expected]

    tramos = _rows(files[f"SINTETICO_{RECALIBRATION_FILE}"])
    for segment in RECALIBRATED:
        mine = [r for r in tramos if r["segmento"] == segment.value]
        assert len(mine) == len(_segments(rup_result.backtests[segment]))
    assert all(r["tipo_datos"] == "SINTETICO" for r in tramos)

    explanation = RECALIBRATION_EXPLANATION.format(every=21)
    power = RECALIBRATION_POWER_NOTE.format(window=252)
    readme = readme_txt(rup_result)
    assert "RECALIBRACIÓN DE β" in readme
    assert explanation in readme and power in readme
    assert "Validación: tramos válidos:" in readme and "Prueba: tramos válidos:" in readme
    html = report_html(rup_result)
    assert '<section id="recalibracion">' in html
    assert "no es un único proceso OU de parámetros constantes" in html
    assert "un tramo de recalibración válido no prueba que la relación siga viva" in html
    assert "z por tramos usado por el backtest" in html


def test_zip_con_beta_fijo_sin_archivos_ni_textos_de_recalibracion(rup):
    result = _run(rup, recal=None, include_test=False)
    files = export_files(result)
    assert list(files) == [f"SINTETICO_{name}" for name in FILE_ORDER]
    readme = readme_txt(result)
    assert "RECALIBRACIÓN" not in readme and "recalibr" not in readme.lower()
    html = report_html(result)
    assert 'id="recalibracion"' not in html and "rebalanceo" not in html


def test_recalibracion_en_excel_es(rup_result):
    files = export_files(rup_result, excel_es=True)
    content = files[f"SINTETICO_{RECALIBRATION_FILE}"].decode("utf-8")
    assert content.startswith("﻿tipo_datos;segmento;tramo;")


# --------------------------------------------------------------------------- z móvil


def test_recalibracion_con_z_movil():
    """RECALIBRACION_CON_Z_MOVIL: en los parámetros, en un run_config.json y, como defensa, en
    ``run_pair`` aunque se saltara la validación de los parámetros."""
    with pytest.raises(ConfigError) as exc:
        StrategyParams(zscore_mode="movil", beta_recalibration=BetaRecalibration())
    assert exc.value.code == "RECALIBRACION_CON_Z_MOVIL"
    payload = stub_config().model_dump(mode="json")
    payload["strategy"] |= {"zscore_mode": "movil", "beta_recalibration": {"window": 252}}
    with pytest.raises(ConfigError) as exc:
        RunConfig.model_validate(payload)
    assert exc.value.code == "RECALIBRACION_CON_Z_MOVIL"

    a, b = series_pair(*cointegrated_log_prices(n=1000, seed=2))
    bypass = StrategyParams.model_construct(
        **(StrategyParams().model_dump() | {"zscore_mode": "movil"}),
    )
    bypass = bypass.model_copy(update={"beta_recalibration": BetaRecalibration()})
    config = stub_config(("AAA", "BBB")).model_copy(update={"strategy": bypass})
    with pytest.raises(ConfigError) as exc:
        run_pair(config, StubData([a, b]))
    assert exc.value.code == "RECALIBRACION_CON_Z_MOVIL"
