"""Ranking de un universo de extremo a extremo (fase 4, WP4a; sección A del diseño, decisiones
H1–H6, H27, H28 y H35).

Las pruebas «Obligatoria» son las de la sección H: la familia BH/BY es la de statsmodels, el
orden nunca depende del PnL, el periodo de prueba nunca interviene y la regresión de SINT-UNI
con la semilla 7."""

from __future__ import annotations

import json
import re
from datetime import date

import numpy as np
import pandas as pd
import pytest
from conftest import cointegrated_log_prices, make_series
from ranking_support import (
    START,
    MemoryData,
    Recorder,
    no_report,
    series_from_log,
    small_universe,
    universe_request,
)
from statsmodels.stats.multitest import multipletests

from mrlab.analysis import pair_pipeline, ranking
from mrlab.analysis.pair_pipeline import AnalysisConfig, PairStatus
from mrlab.analysis.ranking import (
    COMPONENT_KEYS,
    RankingRequest,
    RankingResult,
    ScoreWeights,
    UniverseSeries,
    combined_score,
    rank_universe,
)
from mrlab.analysis.runner import run_pair
from mrlab.api.jobs import JobManager
from mrlab.data.cache import SnapshotCache
from mrlab.data.providers.synthetic import (
    UNIVERSE_SYMBOLS,
    SyntheticProvider,
    generate_universe,
    synthetic_universe_truth,
)
from mrlab.data.registry import ProviderRegistry
from mrlab.data.service import DataService
from mrlab.domain.errors import DataError
from mrlab.domain.models import AssetClass, Segment
from mrlab.reporting.run_config import PairSpec, RunConfig, SeriesRef, ThresholdTuningRecord
from mrlab.stats.cointegration import DIRECTION_ORDER
from mrlab.studies import StudyStore

SYMBOLS = ["KO", "PEP", "XOM", "CVX", "AAPL", "MSFT"]
FOUR = ["KO", "PEP", "AAPL", "MSFT"]
VERSION = "prueba-wp4a"


@pytest.fixture(autouse=True)
def _version(monkeypatch):
    monkeypatch.setenv("GIT_COMMIT", VERSION)


def _rank(req: RankingRequest, data, studies=None, report=no_report) -> RankingResult:
    with pytest.MonkeyPatch.context() as mp:
        mp.setenv("GIT_COMMIT", VERSION)
        return rank_universe(req, data, studies, report)


@pytest.fixture(scope="module")
def universe():
    return small_universe()


@pytest.fixture(scope="module")
def base(universe) -> RankingResult:
    return _rank(universe_request(SYMBOLS), MemoryData(universe))


def evaluated(result: RankingResult):
    """Filas clasificadas y descartadas, por identidad del par."""
    out = {r.pair_key: r for r in result.rows}
    out.update({d.pair_key: d for d in result.discarded})
    return out


def wrap_analyze(monkeypatch, hook):
    """Sustituye ``ranking.analyze_pair`` por ``hook(real, a, b, *args, **kwargs)``."""
    real = ranking.analyze_pair

    def wrapper(a, b, *args, **kwargs):
        return hook(real, a, b, *args, **kwargs)

    monkeypatch.setattr(ranking, "analyze_pair", wrapper)


def wrap_backtest(monkeypatch, hook):
    """Sustituye ``ranking.run_backtest`` por ``hook(real, inp, params, costs)``."""
    real = ranking.run_backtest

    def wrapper(inp, params, costs):
        return hook(real, inp, params, costs)

    monkeypatch.setattr(ranking, "run_backtest", wrapper)


def legs_of(inp) -> frozenset[str]:
    return frozenset({inp.leg_y.symbol, inp.leg_x.symbol})


# --------------------------------------------------------------------------- familia (H1)


def _check_family(result: RankingResult, sm_method: str) -> None:
    tests = result.family_tests
    flat = [t.p_raw for t in tests]
    assert result.family.m == len(flat) == 2 * result.family.n_pairs
    expected = multipletests(flat, alpha=0.05, method=sm_method)[1]
    np.testing.assert_allclose([t.p_adjusted for t in tests], expected, rtol=0, atol=1e-15)
    # Orden canónico: pares (i, j) con las series ordenadas y las dos direcciones seguidas.
    pairs = [(t.a, t.b) for t in tests[::2]]
    assert pairs == sorted(pairs) and all(a < b for a, b in pairs)
    assert [t.pair_key for t in tests[1::2]] == [t.pair_key for t in tests[::2]]
    assert [t.direction for t in tests] == list(DIRECTION_ORDER) * result.family.n_pairs
    by_key = {(t.pair_key, t.direction): t for t in tests}
    alpha = result.family.alpha_level
    for row in evaluated(result).values():
        if not row.in_family:
            assert row.p_adj_universe is None
            continue
        t = by_key[(row.pair_key, row.direction)]
        assert row.p_adj_universe == pytest.approx(t.p_adjusted, abs=1e-15)
        if row.status == PairStatus.INSUFFICIENT_DATA:
            continue  # ⛔: la precedencia del estado no cambia con la familia
        codes = [c.code for c in getattr(row, "causes", [])]
        if t.p_adjusted <= alpha:
            assert "EVIDENCIA_INSUFICIENTE" not in codes
        else:
            assert row.status != PairStatus.EVIDENCE
            assert "EVIDENCIA_COINTEGRACION" not in codes
    assert result.family.n_rejected == sum(t.p_adjusted <= alpha for t in tests)


def test_obligatoria_fdr_bh_igual_a_statsmodels(base):
    """Obligatoria: p ajustados de la familia del universo = ``multipletests(…, "fdr_bh")``
    sobre la familia plana en orden canónico, y el estado de cada par es coherente con
    p_aj[dirección] ≤ alpha_level."""
    assert base.family.method == "bh" and base.family.n_pairs == 15 and base.family.m == 30
    _check_family(base, "fdr_bh")
    assert base.rows, "el universo pequeño debe clasificar pares"


def test_obligatoria_fdr_by_igual_a_statsmodels(universe):
    req = universe_request(SYMBOLS, analysis=AnalysisConfig(fdr_method="by"))
    result = _rank(req, MemoryData(universe))
    assert result.family.method == "by" and "Benjamini–Yekutieli" in result.family.summary
    _check_family(result, "fdr_by")


@pytest.fixture(scope="module")
def excluded_result(universe):
    """Universo con exclusiones de todos los tipos: EURX (otra moneda: ⛔ sin Engle–Granger),
    KO2 = 2·KO (colineal con KO), AAPL/MSFT con un p NaN inyectado y CVX/XOM ⛔
    ``CALCULO_NO_POSIBLE`` después de Engle–Granger."""
    ko = universe["KO"]
    extra = {
        "EURX": make_series(
            ko.data["close"].to_numpy() * 1.1, symbol="EURX", currency="EUR", start=START
        ),
        "KO2": make_series(ko.data["close"].to_numpy() * 2, symbol="KO2", start=START),
    }
    data = MemoryData({**universe, **extra})

    def fails(*args, **kwargs):
        raise DataError("Serie de formación degenerada (forzado en la prueba).")

    def hook(real, a, b, *args, **kwargs):
        pair = {a.symbol, b.symbol}
        if pair == {"CVX", "XOM"}:
            with pytest.MonkeyPatch.context() as mp:
                mp.setattr(pair_pipeline, "fit_ou", fails)
                return real(a, b, *args, **kwargs)
        an = real(a, b, *args, **kwargs)
        if pair == {"AAPL", "MSFT"}:
            d = DIRECTION_ORDER[1]
            an.eg = {**an.eg, d: an.eg[d].model_copy(update={"pvalue": float("nan")})}
        return an

    with pytest.MonkeyPatch.context() as mp:
        wrap_analyze(mp, hook)
        return _rank(universe_request([*SYMBOLS, "EURX", "KO2"]), data)


def test_exclusiones_de_la_familia(excluded_result):
    result = excluded_result
    rows = evaluated(result)
    excluded = {e.pair_key: e for e in result.family.excluded}
    codes = [e.code for e in result.family.excluded]
    assert codes.count("SIN_ENGLE_GRANGER") == 7
    assert codes.count("SERIES_COLINEALES") == 1 and codes.count("P_NO_CALCULABLE") == 1
    assert len(codes) == 9
    # m = 2 × pares de la familia; los excluidos no cuentan.
    assert result.family.n_pairs == 28 - 9 and result.family.m == 2 * 19
    assert "Fuera de la familia: 9 de los 28 pares (" in result.family.summary
    assert "7 ⛔ sin Engle–Granger" in result.family.summary
    assert "1 colineal" in result.family.summary
    _check_family(result, "fdr_bh")
    eurx = [r for k, r in rows.items() if "EURX" in k]
    assert len(eurx) == 7
    assert all(r.status == PairStatus.INSUFFICIENT_DATA and not r.in_family for r in eurx)
    assert all(r.p_adj_universe is None and r.family_exclusion is not None for r in eurx)
    colineal = excluded["test:KO|test:KO2"]
    assert colineal.code == "SERIES_COLINEALES"
    nan_pair = excluded["test:AAPL|test:MSFT"]
    assert nan_pair.code == "P_NO_CALCULABLE"
    assert nan_pair.message == (
        "Engle–Granger no dio un p válido para este par; no entra en la corrección."
    )
    assert rows["test:AAPL|test:MSFT"].family_exclusion.code == "P_NO_CALCULABLE"
    # ⛔ con Engle–Granger: entra en la familia y sigue ⛔.
    bloqueado = rows["test:CVX|test:XOM"]
    assert bloqueado.in_family and bloqueado.p_adj_universe is not None
    assert bloqueado.status == PairStatus.INSUFFICIENT_DATA
    assert "CALCULO_NO_POSIBLE" in [c.code for c in bloqueado.causes]
    assert "test:CVX|test:XOM" not in excluded


def test_el_filtro_de_correlacion_no_cambia_la_familia(universe, base):
    """G30: el filtro de correlación descarta pares, pero no cambia m ni los p ajustados."""
    cfg = AnalysisConfig(correlation_filter=True, correlation_min=0.99)
    result = _rank(universe_request(SYMBOLS, analysis=cfg), MemoryData(universe))
    assert result.family.m == base.family.m
    assert [t.model_dump() for t in result.family_tests] == [
        t.model_dump() for t in base.family_tests
    ]


# --------------------------------------------------------------------------- robustez (H35)


def _raise_for(pairs: list[set[str]], exc: BaseException):
    def hook(real, a, b, *args, **kwargs):
        if {a.symbol, b.symbol} in pairs:
            raise exc
        return real(a, b, *args, **kwargs)

    return hook


def test_h35_fallo_numerico_deja_el_par_fuera(universe, base, monkeypatch, caplog):
    wrap_analyze(monkeypatch, _raise_for([{"AAPL", "CVX"}], np.linalg.LinAlgError("singular")))
    with caplog.at_level("ERROR", logger="mrlab.ranking"):
        result = _rank(universe_request(SYMBOLS), MemoryData(universe))
    rows = evaluated(result)
    failed = rows["test:AAPL|test:CVX"]
    assert failed.status == PairStatus.INSUFFICIENT_DATA and not failed.in_family
    assert [c.code for c in failed.causes] == ["CALCULO_NO_POSIBLE"]
    assert "el cálculo numérico falló en este par (detalle en el registro del servidor)" in (
        failed.causes[0].message
    )
    assert failed.family_exclusion.code == "CALCULO_NO_POSIBLE"
    assert "singular" not in failed.causes[0].message  # el detalle solo va al registro
    assert any("AAPL/CVX" in r.getMessage() for r in caplog.records)
    assert result.family.m == base.family.m - 2
    # El resto conserva su análisis con m = 2.
    for key, row in evaluated(base).items():
        if key == "test:AAPL|test:CVX":
            continue
        assert rows[key].p_raw == row.p_raw and rows[key].p_adj_pair == row.p_adj_pair
    # 1 de 15 pares (< 10 %): sin aviso de ranking incompleto.
    assert not any("ranking está incompleto" in n for n in result.notes)


def test_h35_error_del_laboratorio_conserva_su_mensaje(universe, monkeypatch):
    exc = DataError("Serie degenerada en la prueba.", code="SERIE_DEGENERADA")
    wrap_analyze(monkeypatch, _raise_for([{"KO", "PEP"}], exc))
    result = _rank(universe_request(FOUR), MemoryData(universe))
    failed = evaluated(result)["test:KO|test:PEP"]
    assert failed.causes[0].code == "CALCULO_NO_POSIBLE"
    assert "Serie degenerada en la prueba." in failed.causes[0].message
    assert "test:KO|test:PEP" not in [r.pair_key for r in result.rows]


def test_h35_aviso_de_ranking_incompleto(universe, monkeypatch):
    pairs = [{"AAPL", "CVX"}, {"MSFT", "XOM"}]
    wrap_analyze(monkeypatch, _raise_for(pairs, ZeroDivisionError("división por cero")))
    result = _rank(universe_request(SYMBOLS), MemoryData(universe))
    assert "2 pares no se pudieron calcular: el ranking está incompleto." in result.notes
    assert result.family.m == 26


def test_h35_en_un_trabajo(universe, monkeypatch):
    """Un fallo numérico deja el trabajo completado; un TypeError (error de programación)
    termina en ERROR_INTERNO."""
    data = MemoryData(universe)
    req = universe_request(FOUR)
    manager = JobManager(max_workers=1)
    try:
        wrap_analyze(monkeypatch, _raise_for([{"KO", "PEP"}], OverflowError("desbordamiento")))
        job = manager.submit("ranking", lambda report: rank_universe(req, data, None, report))
        done = manager.wait(job.id, timeout=120)
        assert done.status == "completado" and done.result["kind"] == "ranking"
        json.dumps(done.result, allow_nan=False)
        wrap_analyze(monkeypatch, _raise_for([{"KO", "PEP"}], TypeError("argumento inesperado")))
        job = manager.submit("ranking", lambda report: rank_universe(req, data, None, report))
        done = manager.wait(job.id, timeout=120)
        assert done.status == "error" and done.error["code"] == "ERROR_INTERNO"
    finally:
        manager.shutdown()


@pytest.mark.parametrize(
    ("exc", "text"),
    [
        (DataError("El motor no pudo simular (forzado).", code="X"), "(forzado)"),
        (ValueError("fallo numérico"), "El cálculo numérico falló en este par"),
    ],
)
def test_h35_validacion_no_simulable(universe, base, monkeypatch, exc, text):
    target = base.rows[0]

    def hook(real, inp, params, costs):
        if legs_of(inp) == {target.a, target.b}:
            raise exc
        return real(inp, params, costs)

    wrap_backtest(monkeypatch, hook)
    result = _rank(universe_request(SYMBOLS), MemoryData(universe))
    row = next(r for r in result.rows if r.pair_key == target.pair_key)  # sigue clasificado
    assert row.validation is None and row.illustrative_only
    assert "SIMULACION_NO_POSIBLE" in [c.code for c in row.discard_reasons]
    note = row.components["validacion"].note
    assert note.startswith("la validación no se pudo simular: ") and text in note
    assert "sin operaciones en validación" not in note
    assert row.components["validacion"].value == 0.0


def test_h35_estabilidad_del_ou_no_calculable(universe, monkeypatch):
    """Si la estabilidad del OU aplazada falla, el par sigue clasificado y esa mitad de
    s_calidad_ou vale 0 con su nota."""

    def fails(analysis):
        raise np.linalg.LinAlgError("matriz singular")

    monkeypatch.setattr(ranking, "complete_ou_stability", fails)
    result = _rank(universe_request(FOUR), MemoryData(universe))
    assert result.rows
    for row in result.rows:
        comp = row.components["calidad_ou"]
        assert comp.inputs["cv_lambda"] is None
        assert "CV de λ no calculable" in comp.note


def test_cancelacion_desde_el_callback(universe):
    class Cancelado(Exception):
        pass

    def report(progress, message):
        if message.startswith("Paso 1 de 3: par 2"):
            raise Cancelado()

    with pytest.raises(Cancelado):
        rank_universe(universe_request(FOUR), MemoryData(universe), None, report)


# --------------------------------------------------------------------------- nunca el PnL


def test_obligatoria_orden_por_puntaje(base):
    """Obligatoria: el orden es exactamente puntaje ↓, p ajustado del universo ↑ y (A, B)."""
    assert [r.rank for r in base.rows] == list(range(1, len(base.rows) + 1))
    keys = [(-r.score, r.p_adj_universe, r.a, r.b) for r in base.rows]
    assert keys == sorted(keys)
    for r in base.rows:
        assert r.score == combined_score(r.components, base.weights)
        assert list(r.components) == list(COMPONENT_KEYS)


def test_obligatoria_nunca_ordenado_por_pnl(universe, base, monkeypatch):
    """Obligatoria: con el mismo Sharpe y el mismo número de operaciones, otro PnL neto, otros
    costes y otro drawdown no cambian ni el orden ni los puntajes."""
    target = base.rows[-1]

    def hook(real, inp, params, costs):
        bt = real(inp, params, costs)
        if legs_of(inp) == {target.a, target.b}:
            m = bt.metrics
            bt.metrics = m.model_copy(
                update={
                    "net_pnl": m.net_pnl * 10 + 50_000,
                    "gross_pnl": m.gross_pnl * 10 + 50_000,
                    "total_costs": m.total_costs * 3,
                    "max_drawdown": m.max_drawdown * 0.1,
                    "final_equity": m.final_equity + 50_000,
                }
            )
        return bt

    wrap_backtest(monkeypatch, hook)
    result = _rank(universe_request(SYMBOLS), MemoryData(universe))
    assert [(r.pair_key, r.rank, r.score) for r in result.rows] == [
        (r.pair_key, r.rank, r.score) for r in base.rows
    ]
    changed = next(r for r in result.rows if r.pair_key == target.pair_key)
    assert changed.validation.net_pnl != target.validation.net_pnl


def test_obligatoria_solo_el_sharpe_cambia_el_puntaje(universe, base, monkeypatch):
    """Cambiar solo el Sharpe de validación de un par cambia su puntaje exactamente en
    w_validación·Δs_validación, y el puesto se recalcula con ese puntaje."""
    target = base.rows[-1]
    new_sharpe = 6.0  # s_validación = 1 (× ½ con menos de 10 operaciones)

    def hook(real, inp, params, costs):
        bt = real(inp, params, costs)
        if legs_of(inp) == {target.a, target.b}:
            bt.metrics = bt.metrics.model_copy(update={"sharpe": new_sharpe})
        return bt

    wrap_backtest(monkeypatch, hook)
    result = _rank(universe_request(SYMBOLS), MemoryData(universe))
    changed = next(r for r in result.rows if r.pair_key == target.pair_key)
    delta = changed.components["validacion"].value - target.components["validacion"].value
    assert delta > 0
    assert changed.score == pytest.approx(target.score + base.weights.validacion * delta, abs=1e-12)
    for key in COMPONENT_KEYS:
        if key != "validacion":
            assert changed.components[key] == target.components[key]
    others = {r.pair_key: r.score for r in base.rows if r.pair_key != target.pair_key}
    for r in result.rows:
        if r.pair_key != target.pair_key:
            assert r.score == others[r.pair_key]
    expected = sorted(result.rows, key=lambda r: (-r.score, r.p_adj_universe, r.a, r.b))
    assert [r.pair_key for r in result.rows] == [r.pair_key for r in expected]


def test_obligatoria_sin_peso_de_validacion_el_orden_no_depende_de_ella(universe, monkeypatch):
    weights = ScoreWeights(
        cointegracion=0.40, estabilidad=0.20, vida_media=0.15, calidad_ou=0.15, costes=0.10,
        validacion=0.0,
    )  # fmt: skip
    req = universe_request(SYMBOLS, weights=weights)
    reference = _rank(req, MemoryData(universe))
    rng = np.random.default_rng(5)

    def hook(real, inp, params, costs):
        bt = real(inp, params, costs)
        bt.metrics = bt.metrics.model_copy(
            update={"sharpe": float(rng.normal(0, 3)), "net_pnl": float(rng.normal(0, 1e4))}
        )
        return bt

    wrap_backtest(monkeypatch, hook)
    shuffled = _rank(req, MemoryData(universe))
    assert [(r.pair_key, r.score) for r in shuffled.rows] == [
        (r.pair_key, r.score) for r in reference.rows
    ]


# --------------------------------------------------------------------------- nunca la prueba


def test_obligatoria_nunca_usa_la_prueba_espias(universe, base, monkeypatch):
    """Obligatoria: ningún precio posterior al final de la validación llega a ``analyze_pair``
    y solo se simula la VALIDACIÓN."""
    cut = base.config.cut_dates
    seen_dates: list[pd.Timestamp] = []
    segments: list[Segment | None] = []

    def analyze_hook(real, a, b, *args, **kwargs):
        for s in (a, b, kwargs.get("exec_a"), kwargs.get("exec_b")):
            if s is not None:
                seen_dates.append(s.data.index.max())
        return real(a, b, *args, **kwargs)

    def backtest_hook(real, inp, params, costs):
        segments.append(inp.segment)
        assert inp.prices.index.min() >= pd.Timestamp(base.split.validation_start)
        assert inp.prices.index.max() <= pd.Timestamp(cut.validation_end)
        return real(inp, params, costs)

    wrap_analyze(monkeypatch, analyze_hook)
    wrap_backtest(monkeypatch, backtest_hook)
    result = _rank(universe_request(SYMBOLS), MemoryData(universe))
    assert seen_dates and max(seen_dates) <= pd.Timestamp(cut.validation_end)
    assert segments and set(segments) == {Segment.VALIDATION}
    assert len(segments) == len(result.rows)


def _with_test_changes(universe, cut_date: date, change) -> dict:
    out = dict(universe)
    s = universe["KO"]
    data = s.data.copy()
    late = data.index > pd.Timestamp(cut_date)
    data.loc[late, "close"] = change(data.loc[late, "close"].to_numpy())
    out["KO"] = s.with_data(data)
    return out


def _jump_and_non_positive(values: np.ndarray) -> np.ndarray:
    v = values.copy()
    v[10] = -5.0  # precio ≤ 0 (spread logarítmico imposible)
    v[11] = 0.0
    v[40:] *= 1.8  # salto de más del 50 %
    return v


@pytest.mark.parametrize(
    "change",
    [lambda v: v * 1.3, _jump_and_non_positive],
    ids=["por_1_3", "salto_y_precios_no_positivos"],
)
def test_obligatoria_precios_de_la_prueba_no_cambian_el_resultado(universe, base, change):
    """Obligatoria: con las mismas instantáneas y otros precios SOLO en la prueba (×1,3, o un
    salto > 50 % y precios ≤ 0), el resultado es idéntico."""
    cut = base.config.cut_dates.validation_end
    changed = _with_test_changes(universe, cut, change)
    result = _rank(universe_request(SYMBOLS), MemoryData(changed))
    assert result.model_dump(mode="json") == base.model_dump(mode="json")


def test_obligatoria_otra_instantanea_solo_cambia_identificadores(universe, base):
    cut = base.config.cut_dates.validation_end
    changed = _with_test_changes(universe, cut, lambda v: v * 1.3)
    result = _rank(universe_request(SYMBOLS), MemoryData(changed, version="v2"))
    assert result.config.ranking_hash != base.config.ranking_hash
    text = json.dumps(result.model_dump(mode="json"), sort_keys=True)
    text = re.sub(r"(mem-[a-z0-9]+)-v2", r"\1-v1", text)
    text = text.replace(result.config.ranking_hash, base.config.ranking_hash)
    assert text == json.dumps(base.model_dump(mode="json"), sort_keys=True)


# --------------------------------------------------------------------------- división común


def test_division_comun_y_run_config_de_cada_fila(universe, base):
    """Cada fila lleva la división COMPLETA común: ``run_pair`` la acepta (sin
    DIVISION_INCOHERENTE) y su formación y validación son las del ranking."""
    data = MemoryData(universe)
    cut = base.config.cut_dates
    for row in [*base.rows, *base.discarded]:
        fs = row.config_parts.frozen_split
        assert (fs.train_end, fs.validation_end) == (cut.train_end, cut.validation_end)
        assert fs.test_end == cut.universe_end and fs.n_test == base.split.n_test
        assert row.config_parts.pair.a.start == cut.universe_start.isoformat()
        assert row.config_parts.pair.a.end == cut.universe_end.isoformat()
        assert row.config_parts.pair.a.snapshot_id.startswith("mem-")
    for row in base.rows:
        config = RunConfig(
            pair=row.config_parts.pair,
            analysis=base.config.analysis,
            strategy=base.config.strategy,
            costs=base.config.costs,
            frozen_split=row.config_parts.frozen_split,
            selection_record=row.config_parts.selection_record,
        )
        result = run_pair(config, data, include_test=False)
        split = result.analysis.split
        fs = row.config_parts.frozen_split
        assert (split.train_start, split.train_end, split.n_train) == (
            fs.train_start,
            fs.train_end,
            fs.n_train,
        )
        assert (split.validation_end, split.n_validation) == (fs.validation_end, fs.n_validation)
        assert result.analysis.status == PairStatus.EVIDENCE


def test_registro_de_seleccion_solo_en_clasificadas(base):
    assert base.rows
    for row in base.rows:
        record = row.config_parts.selection_record
        assert record is not None and record.ranking_hash == base.config.ranking_hash
        assert record.rank == row.rank and record.n_pairs == 15
    assert all(d.config_parts.selection_record is None for d in base.discarded)


def test_un_ejecutable_que_empieza_tarde_acorta_el_universo(universe):
    ko = universe["KO"]
    late = ko.data.iloc[50:].copy()
    late["close"] *= 0.5
    kox = make_series(late["close"].to_numpy(), symbol="KOX", dates=late.index)
    data = MemoryData({**universe, "KOX": kox})
    req = universe_request(FOUR, execs={"KO": "KOX"})
    result = _rank(req, data)
    start = late.index[0].date()
    assert result.config.cut_dates.universe_start == start
    assert result.split.n_universe == 950
    ko_series = next(s for s in result.config.series if s.ref.symbol == "KO")
    assert ko_series.exec is not None and ko_series.exec.snapshot_id == "mem-kox-v1"
    for row in [*result.rows, *result.discarded]:
        assert row.config_parts.pair.a.start == start.isoformat()  # también sin KO (G121)
        assert row.config_parts.frozen_split.test_start == result.split.test_start
    ko_pep = evaluated(result)["test:KO|test:PEP"]
    assert ko_pep.config_parts.pair.exec_a.symbol == "KOX"


def test_historial_comun_insuficiente_nombra_el_ejecutable(universe):
    ko = universe["KO"]
    late = ko.data.iloc[400:]
    kox = make_series(late["close"].to_numpy(), symbol="KOX", dates=late.index)
    data = MemoryData({**universe, "KOX": kox})
    with pytest.raises(DataError) as err:
        _rank(universe_request(FOUR, execs={"KO": "KOX"}), data)
    assert err.value.code == "UNIVERSO_SIN_HISTORIAL_COMUN"
    assert "«KOX (ejecutable de KO)»" in err.value.message
    assert err.value.details["inicio_mas_tardio"] == late.index[0].date().isoformat()


def test_cripto_y_acciones_con_las_mismas_fechas_de_corte(universe):
    """Dos criptos (todos los días) y dos acciones (días hábiles): el par cripto–cripto tiene
    más observaciones en cada segmento, con las mismas fechas de corte."""
    n_days = 1400
    log_a, log_b = cointegrated_log_prices(n_days, seed=21, lam=0.1)
    btc = series_from_log(log_a, "BTC", asset_class=AssetClass.CRYPTO, freq="D")
    eth = series_from_log(log_b, "ETH", asset_class=AssetClass.CRYPTO, freq="D")
    data = MemoryData({**universe, "BTC": btc, "ETH": eth})
    result = _rank(universe_request(["BTC", "ETH", "KO", "PEP"]), data)
    rows = evaluated(result)
    crypto = rows["test:BTC|test:ETH"].config_parts.frozen_split
    stock = rows["test:KO|test:PEP"].config_parts.frozen_split
    mixed = rows["test:BTC|test:KO"].config_parts.frozen_split
    assert (crypto.train_end, crypto.validation_end) == (stock.train_end, stock.validation_end)
    assert crypto.n_train > stock.n_train and crypto.n_validation > stock.n_validation
    assert crypto.n_test > stock.n_test
    assert mixed.n_train == stock.n_train == result.split.n_train


# --------------------------------------------------------------------------- estudios y notas


def test_par_con_la_prueba_reservada_no_se_evalua(universe, tmp_path):
    data = MemoryData(universe)
    index = universe["KO"].data.index
    end = index[900].date().isoformat()

    def ref(symbol):
        return SeriesRef(provider="test", symbol=symbol, start=START, end=end)

    store = StudyStore(tmp_path / "studies")
    study = store.create(
        RunConfig(pair=PairSpec(a=ref("KO"), b=ref("PEP"))), data, name="Estudio KO/PEP"
    )
    result = _rank(universe_request(FOUR), data, studies=store)
    assert [n.pair_key for n in result.not_evaluated] == ["test:KO|test:PEP"]
    reserved = result.not_evaluated[0]
    assert reserved.code == "PERIODO_DE_PRUEBA_RESERVADO" and reserved.study_id == study.id
    assert "«Estudio KO/PEP»" in reserved.message
    assert "test:KO|test:PEP" not in evaluated(result)
    excluded = {e.pair_key: e.code for e in result.family.excluded}
    assert excluded == {"test:KO|test:PEP": "PERIODO_DE_PRUEBA_RESERVADO"}
    assert result.family.m == 2 * 5
    assert "1 no evaluado (prueba reservada)" in result.family.summary


def _tuning(**updates) -> ThresholdTuningRecord:
    cell = {"entry_z": 2.25, "exit_z": 0.25, "stop_z": 3.5}
    data = {
        "k_evaluated": 20,
        "entry_values": [1.5, 1.75, 2.0, 2.25, 2.5],
        "exit_values": [0.0, 0.25, 0.5, 0.75],
        "chosen": cell,
        "previous": {"entry_z": 2.0, "exit_z": 0.5, "stop_z": 3.5},
        "evaluated_config_hash": "c" * 64,
        "pair_key": "test:KO|test:PEP",
        "pair_label": "KO/PEP",
        "applied": cell,
    }
    return ThresholdTuningRecord.model_validate({**data, **updates})


def test_umbrales_de_la_rejilla_nombran_el_par_y_no_cambian_el_hash(universe):
    from mrlab.strategy.params import StrategyParams

    strategy = StrategyParams(entry_z=2.25, exit_z=0.25)
    data = MemoryData(universe)
    plain = _rank(universe_request(FOUR, strategy=strategy), data)
    tuned = _rank(universe_request(FOUR, strategy=strategy, threshold_tuning=_tuning()), data)
    assert tuned.config.ranking_hash == plain.config.ranking_hash
    assert tuned.config.threshold_tuning == _tuning()
    note = next(n for n in tuned.notes if n.startswith("Umbrales de la rejilla"))
    assert "se eligieron con la validación de KO/PEP (K = 20)." in note
    assert "editaron" not in note
    assert not any(n.startswith("Umbrales de la rejilla") for n in plain.notes)
    edited = _rank(
        universe_request(FOUR, strategy=strategy, threshold_tuning=_tuning(edited_after=True)),
        data,
    )
    assert any("(K = 20), y después se editaron a mano." in n for n in edited.notes)


def test_permutar_las_series_no_cambia_nada(universe, base):
    reversed_req = universe_request(list(reversed(SYMBOLS)))
    result = _rank(reversed_req, MemoryData(universe))
    assert result.model_dump(mode="json") == base.model_dump(mode="json")


def test_series_que_no_se_cargan(universe):
    result = _rank(universe_request(SYMBOLS), MemoryData(universe, fail={"AAPL"}))
    assert [(s.symbol, s.error.code) for s in result.series_not_loaded] == [("AAPL", "SIN_DATOS")]
    unloaded = [e for e in result.family.excluded if e.code == "SERIE_NO_CARGADA"]
    assert len(unloaded) == 5 and all("«AAPL»" in e.message for e in unloaded)
    assert result.n_pairs == 15 and len(evaluated(result)) == 10
    assert [s.ref.symbol for s in result.config.series] == ["CVX", "KO", "MSFT", "PEP", "XOM"]
    with pytest.raises(DataError) as err:
        _rank(
            universe_request(SYMBOLS),
            MemoryData(universe, fail={"AAPL", "CVX", "KO", "MSFT", "PEP"}),
        )
    assert err.value.code == "UNIVERSO_INSUFICIENTE"


def test_progreso_y_notas(universe):
    rec = Recorder()
    result = _rank(universe_request(FOUR), MemoryData(universe), report=rec)
    messages = [m for _, m in rec.calls]
    progress = [p for p, _ in rec.calls]
    assert progress == sorted(progress) and progress[-1] == 1.0
    assert messages[0] == "Cargando la serie 1 de 4 (AAPL)."
    assert "Paso 1 de 3: par 1 de 6 (AAPL/KO)." in messages
    assert any(m.startswith("Paso 1 de 3: par 2 de 6 (AAPL/MSFT) · ≈ ") for m in messages)
    assert "Paso 3 de 3: puntaje y orden." in messages
    assert result.notes[0] == (
        "Ordenado por evidencia estadística y calidad del modelo con pesos visibles, nunca por "
        "PnL retrospectivo. El periodo de prueba no interviene."
    )
    assert any("el ranking nunca ajusta umbrales por par" in n for n in result.notes)
    assert any(n.startswith("El ranking no mira el periodo de prueba común") for n in result.notes)
    text = json.dumps(result.model_dump(mode="json"), allow_nan=False, ensure_ascii=False)
    for word in ("ganador", "rentable", "óptimo", "recomendado", "oportunidad", "mejores"):
        assert word not in text.lower()


def test_universo_sin_prueba(universe):
    from mrlab.backtest.split import SplitConfig

    split = SplitConfig(train=0.7, validation=0.3, test=0.0)
    result = _rank(
        universe_request(FOUR, analysis=AnalysisConfig(split=split)), MemoryData(universe)
    )
    assert result.split.n_test == 0 and result.split.test_start is None
    assert any("no queda ninguna prueba fuera de muestra común" in n for n in result.notes)


# --------------------------------------------------------------------------- SINT-UNI


@pytest.fixture(scope="module")
def sint_uni(tmp_path_factory) -> RankingResult:
    service = DataService(
        ProviderRegistry({"synthetic": SyntheticProvider()}),
        SnapshotCache(tmp_path_factory.mktemp("sint_uni") / "cache"),
        today=lambda: date(2026, 1, 2),
    )
    req = RankingRequest(
        series=[
            UniverseSeries(
                ref=SeriesRef(provider="synthetic", symbol=s, start="2018-01-01", end="2023-12-31")
            )
            for s in UNIVERSE_SYMBOLS
        ]
    )
    return _rank(req, service)


def test_obligatoria_regresion_sint_uni_semilla_7(sint_uni):
    """Obligatoria: con la semilla 7, 5 pares ✅ verdaderos y 0 falsos (valores medidos con
    ``rank_universe``: los mismos que con analyze_pair + BH sobre los 91 pares, WP7)."""
    truth = synthetic_universe_truth(7)
    evidence = [r for r in evaluated(sint_uni).values() if r.status == PairStatus.EVIDENCE]
    true_ev = [r for r in evidence if truth.true_pair(r.a, r.b) is not None]
    false_ev = [r for r in evidence if truth.true_pair(r.a, r.b) is None]
    assert len(false_ev) == 0
    assert len(true_ev) == 5 >= 3
    assert [(r.a, r.b) for r in sint_uni.rows] == [
        ("SINT-UNI-02", "SINT-UNI-06"),
        ("SINT-UNI-06", "SINT-UNI-08"),
        ("SINT-UNI-02", "SINT-UNI-08"),
        ("SINT-UNI-03", "SINT-UNI-04"),
        ("SINT-UNI-05", "SINT-UNI-09"),
    ]
    assert sint_uni.family.m == 182 and sint_uni.family.n_pairs == 91
    assert sint_uni.family.n_rejected == 14 and sint_uni.family.n_pairs_rejected == 7
    assert sint_uni.synthetic and sint_uni.config.data_origin.value == "SINTETICO"
    assert any(n.startswith("Datos SINTÉTICOS") for n in sint_uni.notes)
    _check_family(sint_uni, "fdr_bh")


@pytest.mark.slow
def test_monte_carlo_fdp_del_universo_sintetico():
    """FDP media de los pares ✅ (los que el ranking puede clasificar) en 20 semillas del
    universo SINTÉTICO: ≤ q + 0,03.

    Medido (semillas 100–119): FDP de los ✅ = 0 en las 20 semillas. La FDP de los rechazos
    brutos de BH (p ajustado ≤ α, sin mirar el resto del diagnóstico) es mayor, ≈ 0,098 de
    media: los falsos rechazos llegan en bloque (dos grupos con tendencias que parecen
    cointegradas en la muestra, o una serie que no parece I(1)) y la dependencia entre pares
    que comparten serie no cumple las condiciones de BH. Todos ellos quedan «inestable» o
    «supuestos dudosos», nunca ✅: esta prueba lo comprueba."""
    fdps: list[float] = []
    for seed in range(100, 120):
        series = {s.symbol: s for s in generate_universe(seed)}
        refs = [
            UniverseSeries(
                ref=SeriesRef(provider="synthetic", symbol=s, start=START, end="2030-12-31")
            )
            for s in UNIVERSE_SYMBOLS
        ]
        result = _rank(RankingRequest(series=refs), MemoryData(series))
        truth = synthetic_universe_truth(seed)
        alpha = result.family.alpha_level
        rows = evaluated(result).values()
        evidence = [r for r in rows if r.status == PairStatus.EVIDENCE]
        false = sum(truth.true_pair(r.a, r.b) is None for r in evidence)
        fdps.append(false / max(len(evidence), 1))
        for r in rows:  # los falsos rechazos de BH nunca llegan a ✅
            rejected = r.in_family and r.p_adj_universe is not None and r.p_adj_universe <= alpha
            if rejected and truth.true_pair(r.a, r.b) is None:
                assert r.status != PairStatus.EVIDENCE
        assert all(truth.true_pair(r.a, r.b) is not None for r in result.rows)
    assert float(np.mean(fdps)) <= 0.05 + 0.03
