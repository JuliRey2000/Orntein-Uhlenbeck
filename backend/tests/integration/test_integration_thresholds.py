"""Rejilla de umbrales solo con la validación, de extremo a extremo (sección D, H20, H28, H33; WP6).

Datos: un par cointegrado con reversión rápida (λ = 0,25, 1.500 observaciones, división 60/20/20
→ 300 sesiones de validación), servido con ``StubData``. Con la rejilla por defecto hay celdas con
más y con menos de 10 operaciones en la validación.
"""

from __future__ import annotations

import numpy as np
import pandas as pd
import pytest
from conftest import cointegrated_log_prices
from integration_helpers import StubData, series_pair, stub_config, synthetic_preset

import mrlab.analysis.runner as runner_module
import mrlab.analysis.thresholds as thresholds_module
from mrlab.analysis.pair_pipeline import STRATEGY_BLOCKING_CODES, AnalysisConfig, PairStatus
from mrlab.analysis.runner import SELECTION_NOTE, analysis_recalibration, run_pair, segment_input
from mrlab.analysis.thresholds import (
    BLOCKED_NOTE,
    GRID_SELECTION_NOTE,
    INCONSISTENT_CODE,
    INCONSISTENT_REASON,
    MAX_GRID_RECALIBRATIONS,
    NO_HIGHEST_NOTE,
    SELECTION_BIAS_NOTE,
    ThresholdGrid,
    ThresholdGridRun,
    expected_max_normal,
    run_threshold_grid,
    select_highest,
    sharpe_standard_error,
)
from mrlab.backtest.engine import run_backtest
from mrlab.backtest.split import SplitConfig
from mrlab.data.cache import SnapshotCache
from mrlab.data.providers.synthetic import SyntheticProvider
from mrlab.data.registry import ProviderRegistry
from mrlab.data.service import DataService
from mrlab.domain.errors import ConfigError
from mrlab.domain.models import PriceSeries, Segment
from mrlab.model.recalibration import recalibration_count
from mrlab.reporting.run_config import (
    RunConfig,
    SelectionRecord,
    SeriesRef,
    ThresholdCell,
    config_hash,
)
from mrlab.strategy.params import BetaRecalibration, StrategyParams
from mrlab.studies import StudyStore

PROMOTIONAL = (
    "estrategia ganadora",
    "par rentable",
    "óptimo",
    "óptima",
    "mejores",
    "recomendado",
    "oportunidad",
    "rentable",
)
RECALIBRATED = StrategyParams(beta_recalibration=BetaRecalibration())


def _pair(seed: int = 0) -> tuple[PriceSeries, PriceSeries]:
    return series_pair(*cointegrated_log_prices(n=1500, seed=seed, lam=0.25, sigma=0.01))


def _grid(
    a: PriceSeries,
    b: PriceSeries,
    grid: ThresholdGrid | None = None,
    studies: StudyStore | None = None,
    **updates,
) -> ThresholdGridRun:
    return run_threshold_grid(stub_config(**updates), grid, StubData([a, b]), studies)


def _with_close(series: PriceSeries, close: pd.Series) -> PriceSeries:
    data = series.data.copy()
    data["close"] = close.to_numpy(dtype=float)
    return series.with_data(data)


def _scaled_after(series: PriceSeries, start, seed: int) -> PriceSeries:
    """Precios positivos distintos (±5 % aleatorio) en las fechas ≥ ``start``."""
    rng = np.random.default_rng(seed)
    close = series.data["close"].copy()
    mask = series.data.index >= pd.Timestamp(start)
    close[mask] = close[mask] * np.exp(rng.normal(0.0, 0.05, int(mask.sum())))
    return _with_close(series, close)


def _cells_view(run: ThresholdGridRun) -> list[dict]:
    return [c.model_dump() for c in run.cells]


@pytest.fixture(scope="module")
def pair() -> tuple[PriceSeries, PriceSeries]:
    return _pair()


@pytest.fixture(scope="module")
def base(pair) -> ThresholdGridRun:
    return _grid(*pair)


@pytest.fixture(scope="module")
def recalibrated(pair) -> ThresholdGridRun:
    return _grid(*pair, strategy=RECALIBRATED)


# --------------------------------------------------------------------------- nunca la prueba


@pytest.mark.parametrize("strategy", [StrategyParams(), RECALIBRATED], ids=["fijo", "recalibrado"])
def test_espia_solo_simula_la_validacion(pair, monkeypatch, strategy):
    """Obligatoria (nunca la prueba): la rejilla solo llama al motor con el segmento de
    VALIDACIÓN y con fechas ≤ el final de la validación; el ``run_pair`` previo simula formación
    y validación, nunca la prueba."""
    grid_calls: list = []
    pair_calls: list = []
    real = run_backtest

    def grid_spy(inp, params, costs):
        grid_calls.append((inp.segment, inp.prices.index.min(), inp.prices.index.max(), inp))
        return real(inp, params, costs)

    def pair_spy(inp, params, costs):
        pair_calls.append(inp.segment)
        return real(inp, params, costs)

    built: list[Segment] = []
    real_input = segment_input

    def input_spy(analysis, z, segment, legs, origin, *, recalibration=None):
        built.append(segment)
        return real_input(analysis, z, segment, legs, origin, recalibration=recalibration)

    monkeypatch.setattr(thresholds_module, "run_backtest", grid_spy)
    monkeypatch.setattr(thresholds_module, "segment_input", input_spy)
    monkeypatch.setattr(runner_module, "run_backtest", pair_spy)
    run = _grid(*pair, strategy=strategy)
    split = run.analysis.split
    assert len(grid_calls) == run.k_evaluated == 20
    assert {segment for segment, *_ in grid_calls} == {Segment.VALIDATION}
    assert built == [Segment.VALIDATION]
    for _, start, end, inp in grid_calls:
        assert start.date() == split.validation_start
        assert end.date() == split.validation_end
        assert inp.z.index.max().date() == split.validation_end
        if strategy.beta_recalibration is not None:
            assert inp.recalibration is not None
            assert inp.recalibration.frame.index.max().date() <= split.validation_end
            last = inp.recalibration.segments[-1].estimation_end
            assert last <= split.validation_end
    assert Segment.TEST not in pair_calls and set(pair_calls) == {Segment.TRAIN, Segment.VALIDATION}
    assert run.config.include_test is False


@pytest.mark.parametrize("strategy", [StrategyParams(), RECALIBRATED], ids=["fijo", "recalibrado"])
def test_cambiar_los_precios_de_la_prueba_no_cambia_ninguna_celda(pair, strategy):
    """Obligatoria (nunca la prueba): con otros precios en el periodo de prueba (positivos), las
    celdas, K, el mayor Sharpe, las cifras y el registro son idénticos."""
    run = _grid(*pair, strategy=strategy)
    test_start = run.analysis.split.test_start
    a, b = pair
    other = _grid(
        _scaled_after(a, test_start, 1), _scaled_after(b, test_start, 2), strategy=strategy
    )
    assert other.analysis.split == run.analysis.split
    assert _cells_view(other) == _cells_view(run)
    assert (other.k_evaluated, other.highest_index, other.current_index) == (
        run.k_evaluated,
        run.highest_index,
        run.current_index,
    )
    assert (other.sharpe_se, other.expected_max_null) == (run.sharpe_se, run.expected_max_null)
    assert other.tuning_record == run.tuning_record


def test_include_test_rechazado_sin_leer_datos():
    """Obligatoria (nunca la prueba): ``include_test`` → PRUEBA_SOLO_EN_ESTUDIO antes de cargar
    ninguna serie."""
    with pytest.raises(ConfigError) as info:
        run_threshold_grid(stub_config(include_test=True), None, StubData([]), None)
    assert info.value.code == "PRUEBA_SOLO_EN_ESTUDIO"
    assert info.value.details["include_test"] is True


def test_guarda_f25_prueba_reservada(pair, tmp_path):
    """Obligatoria (nunca la prueba): un estudio del mismo par con la prueba pendiente en las
    fechas que mostraría la rejilla → PERIODO_DE_PRUEBA_RESERVADO; con la misma división (prueba
    posterior a la validación) la rejilla se calcula."""
    data = StubData(list(pair))
    store = StudyStore(tmp_path / "estudios")
    other = SplitConfig(train=0.5, validation=0.1, test=0.4)
    study = store.create(stub_config(analysis=AnalysisConfig(split=other)), data, "reserva")
    with pytest.raises(ConfigError) as info:
        run_threshold_grid(stub_config(), None, data, store)
    assert info.value.code == "PERIODO_DE_PRUEBA_RESERVADO"
    assert info.value.details["study_id"] == study.id

    store2 = StudyStore(tmp_path / "otros")
    store2.create(stub_config(), data, "misma division")
    run = run_threshold_grid(stub_config(), None, data, store2)
    assert run.k_evaluated == 20
    assert run.validation_end < run.analysis.split.test_start


# --------------------------------------------------------------------------- contrato


def test_resultado_por_defecto(base, pair):
    """Rejilla 5 × 4 con el stop actual: K = 20, la celda actual, el error estándar, el máximo
    esperado por azar y el registro de procedencia del par evaluado."""
    assert base.strategy_allowed and base.blocking_causes == []
    assert base.k_total == base.k_evaluated == 20 and len(base.cells) == 20
    assert [c.index for c in base.cells] == list(range(20))
    assert base.current == ThresholdCell(entry_z=2.0, exit_z=0.5, stop_z=3.5)
    assert base.current_index == 10 and base.cells[10].is_current
    assert sum(c.is_current for c in base.cells) == 1
    assert base.validation_obs == 300 and base.periods_per_year == 252
    assert base.sharpe_se == sharpe_standard_error(300, 252)
    assert base.expected_max_k == expected_max_normal(20)
    assert base.expected_max_null == pytest.approx(expected_max_normal(20) * base.sharpe_se)
    record = base.tuning_record
    assert record is not None and record.k_evaluated == 20
    assert record.entry_values == [1.5, 1.75, 2.0, 2.25, 2.5]
    assert record.exit_values == [0.0, 0.25, 0.5, 0.75] and record.stop_values is None
    assert record.previous == base.current
    assert record.evaluated_config_hash == base.config.config_hash == config_hash(base.config)
    assert (record.pair_key, record.pair_label) == ("test:AAA|test:BBB", "AAA/BBB")
    for cell in base.cells:
        assert cell.evaluated and cell.insufficient_sample == (cell.n_trades < 10)
    # La rejilla nunca aplica nada: la estrategia evaluada es la recibida.
    assert base.config.strategy == StrategyParams()
    assert base.config.threshold_tuning is None


def test_notas_del_sesgo_de_seleccion(base):
    """El aviso fijo de D.2 va primero y le siguen las cifras de esta rejilla; sin lenguaje
    promocional."""
    assert base.notes[0] == SELECTION_BIAS_NOTE
    assert base.notes[1] == (
        "En esta rejilla: K = 20 combinaciones evaluadas y un error estándar del Sharpe de 0,92 "
        "(1,2 años de validación); el máximo esperado por azar, si las combinaciones fueran "
        "independientes, es ≈ 1,87 × 0,92 ≈ 1,7."
    )
    assert not any("ranking" in n for n in base.notes)
    for note in base.notes:
        assert not any(word in note.lower() for word in PROMOTIONAL), note


def test_cada_celda_es_el_backtest_de_validacion_con_esos_umbrales(base, pair):
    """Cada celda coincide con ``run_backtest`` de la validación con esos umbrales, y unas
    cuantas con un ``run_pair`` completo con la estrategia cambiada."""
    result = run_pair(stub_config(), StubData(list(pair)))
    an = result.analysis
    legs = (result.series["a"], result.series["b"])
    inp = segment_input(an, an.zscore, Segment.VALIDATION, legs, result.data_origin)
    for cell in base.cells:
        strategy = StrategyParams(entry_z=cell.entry_z, exit_z=cell.exit_z, stop_z=cell.stop_z)
        m = run_backtest(inp, strategy, result.config.costs).metrics
        assert (cell.n_trades, cell.sharpe, cell.net_pnl, cell.max_drawdown, cell.total_costs) == (
            m.n_trades,
            m.sharpe,
            m.net_pnl,
            m.max_drawdown,
            m.total_costs,
        )
    # La celda de los umbrales actuales es la validación del run_pair.
    current = base.cells[base.current_index]
    m = result.backtests[Segment.VALIDATION].metrics
    assert (current.n_trades, current.sharpe, current.net_pnl) == (m.n_trades, m.sharpe, m.net_pnl)
    for index in (0, 7, 19):
        cell = base.cells[index]
        strategy = StrategyParams(entry_z=cell.entry_z, exit_z=cell.exit_z, stop_z=cell.stop_z)
        full = run_pair(stub_config(strategy=strategy), StubData(list(pair)))
        m = full.backtests[Segment.VALIDATION].metrics
        assert (cell.n_trades, cell.sharpe, cell.net_pnl, cell.total_costs) == (
            m.n_trades,
            m.sharpe,
            m.net_pnl,
            m.total_costs,
        )


def test_con_recalibracion_cada_celda_es_la_validacion_recalibrada(recalibrated, pair):
    """La rejilla respeta la recalibración de β: cada celda es la validación recalibrada con esos
    umbrales (como la simula ``run_pair``)."""
    assert recalibrated.k_evaluated == 20
    result = run_pair(stub_config(strategy=RECALIBRATED), StubData(list(pair)))
    an = result.analysis
    path = analysis_recalibration(an, RECALIBRATED.beta_recalibration)
    legs = (result.series["a"], result.series["b"])
    inp = segment_input(
        an, an.zscore, Segment.VALIDATION, legs, result.data_origin, recalibration=path
    )
    for cell in recalibrated.cells:
        strategy = RECALIBRATED.model_copy(
            update={"entry_z": cell.entry_z, "exit_z": cell.exit_z, "stop_z": cell.stop_z}
        )
        m = run_backtest(inp, strategy, result.config.costs).metrics
        assert (cell.n_trades, cell.sharpe, cell.net_pnl) == (m.n_trades, m.sharpe, m.net_pnl)
    current = recalibrated.cells[recalibrated.current_index]
    m = result.backtests[Segment.VALIDATION].metrics
    assert (current.n_trades, current.sharpe, current.net_pnl) == (m.n_trades, m.sharpe, m.net_pnl)
    # El β por tramos cambia la validación respecto al β fijo.
    assert recalibrated.config.config_hash != config_hash(stub_config())


# --------------------------------------------------------------------------- coste (H54)


def _count_paths(monkeypatch) -> list[int]:
    """Espía de ``recalibration_path``: anota el número de tramos de cada cálculo."""
    calls: list[int] = []
    real = runner_module.recalibration_path

    def spy(*args, **kwargs):
        path = real(*args, **kwargs)
        calls.append(len(path.segments))
        return path

    monkeypatch.setattr(runner_module, "recalibration_path", spy)
    return calls


def test_los_tramos_de_la_recalibracion_se_calculan_una_sola_vez(pair, monkeypatch):
    """Revisión de la fase 4: la rejilla volvía a estimar todos los tramos de la validación
    después de ``run_pair`` (el doble del ajuste más caro). Ahora se reutilizan, y su número es
    el que anticipa la cota de H54."""
    calls = _count_paths(monkeypatch)
    run = _grid(*pair, strategy=RECALIBRATED)
    assert run.k_evaluated == 20
    assert len(calls) == 1
    assert run.analysis.split is not None
    n_validation = run.analysis.split.n_validation
    assert calls[0] == recalibration_count(n_validation, RECALIBRATED.beta_recalibration.every)


def _every(every: int) -> StrategyParams:
    return StrategyParams(beta_recalibration=BetaRecalibration(window=252, every=every))


def test_demasiadas_recalibraciones_se_rechazan_antes_de_estimarlas(pair, monkeypatch):
    """H54: con más de ``MAX_GRID_RECALIBRATIONS`` tramos en la validación, 400 en español con
    el número de tramos y el «every» mínimo, sin estimar ninguno."""
    monkeypatch.setattr(thresholds_module, "MAX_GRID_RECALIBRATIONS", 100)
    calls = _count_paths(monkeypatch)
    with pytest.raises(ConfigError) as info:
        _grid(*pair, strategy=_every(1))
    err = info.value
    assert err.code == "CONFIGURACION_ESTRATEGIA_INVALIDA"
    n_validation = err.details["n_validacion"]
    assert n_validation == 300
    assert err.details == {
        "campo": "strategy.beta_recalibration.every",
        "recalibraciones": 300,
        "maximo": 100,
        "n_validacion": 300,
        "every_minimo": 3,
    }
    assert "volvería a estimar β 300 veces en la validación" in err.message
    assert "como mucho 100 recalibraciones" in err.message
    assert "Recalibra cada 3 observaciones o más" in err.message
    assert "antes de simular las 20 celdas" in err.message
    assert calls == []
    # Con el «every» mínimo que propone el mensaje, cabe justo.
    run = _grid(*pair, strategy=_every(3))
    assert run.k_evaluated == 20 and calls == [100]


def test_con_la_division_fijada_la_cota_se_comprueba_sin_leer_datos(base):
    """Con ``frozen_split`` (la configuración fijada que reenvía la interfaz) el número de tramos
    se conoce antes de cargar las series: la cota real (1.000) se aplica sin leer datos."""
    assert MAX_GRID_RECALIBRATIONS == 1_000
    frozen = base.config.frozen_split.model_copy(update={"n_validation": 1_512})
    config = stub_config(strategy=_every(1), frozen_split=frozen)
    with pytest.raises(ConfigError) as info:
        run_threshold_grid(config, None, StubData([]), None)
    assert info.value.code == "CONFIGURACION_ESTRATEGIA_INVALIDA"
    assert info.value.details["recalibraciones"] == 1_512
    assert info.value.details["every_minimo"] == 2
    assert "1.512 veces" in info.value.message and "1.000 recalibraciones" in info.value.message
    # Sin recalibración (o con «every» = 2) no hay cota que comprobar antes de los datos.
    config = stub_config(strategy=_every(2), frozen_split=frozen)
    with pytest.raises(Exception) as other:
        run_threshold_grid(config, None, StubData([]), None)
    assert getattr(other.value, "code", None) != "CONFIGURACION_ESTRATEGIA_INVALIDA"


def test_k_igual_a_uno_concuerda_en_numero(pair):
    """B8 (revisión de la fase 4, ronda 2): «K = 1 combinaciones evaluadas» y «K cuenta solo las
    1 evaluadas» → singular."""
    grid = ThresholdGrid(entry_values=[1.5], exit_values=[0.5, 1.75], stop_values=[3.0])
    run = _grid(*pair, grid)
    assert (run.k_total, run.k_evaluated) == (2, 1)
    assert run.notes[1].startswith("En esta rejilla: K = 1 combinación evaluada y un error")
    omitted = next(n for n in run.notes if "umbrales incoherentes" in n)
    assert omitted.startswith("1 de las 2 combinaciones se omitió por umbrales incoherentes")
    assert omitted.endswith("K cuenta solo la evaluada.")
    assert not any("1 combinaciones" in n or "las 1 " in n for n in run.notes)


def test_combinaciones_incoherentes_se_omiten_y_k_cuenta_solo_las_evaluadas(pair):
    """Una combinación que no cumple salida < entrada < stop se omite con su motivo
    (UMBRALES_INCONSISTENTES), sin métricas, y K cuenta solo las evaluadas."""
    grid = ThresholdGrid(entry_values=[1.5, 2.0], exit_values=[0.5, 1.75], stop_values=[3.0])
    run = _grid(*pair, grid)
    assert run.k_total == 4 and run.k_evaluated == 3
    omitted = [c for c in run.cells if not c.evaluated]
    assert [(c.index, c.entry_z, c.exit_z) for c in omitted] == [(1, 1.5, 1.75)]
    cell = omitted[0]
    assert cell.omitted_code == INCONSISTENT_CODE and cell.omitted_reason == INCONSISTENT_REASON
    assert (cell.n_trades, cell.sharpe, cell.net_pnl, cell.insufficient_sample) == (
        None,
        None,
        None,
        None,
    )
    assert run.tuning_record.k_evaluated == 3
    assert run.expected_max_k == expected_max_normal(3)
    assert any("1 de las 4 combinaciones se omitió" in n for n in run.notes)
    assert run.notes[1].startswith("En esta rejilla: K = 3 combinaciones evaluadas")
    assert run.current_index is None  # el stop actual (3,5) no está en la rejilla
    with pytest.raises(ConfigError) as info:
        run.record_for(1)
    assert info.value.code == "REJILLA_INVALIDA"
    record = run.record_for(0)
    assert record.applied == ThresholdCell(entry_z=1.5, exit_z=0.5, stop_z=3.0)


def test_rejilla_invalida_antes_de_leer_datos():
    """REJILLA_INVALIDA (sin ninguna combinación coherente) no carga ninguna serie."""
    grid = ThresholdGrid(entry_values=[4.0], exit_values=[0.5])
    with pytest.raises(ConfigError) as info:
        run_threshold_grid(stub_config(), grid, StubData([]), None)
    assert info.value.code == "REJILLA_INVALIDA"


def test_estrategia_bloqueada_devuelve_las_causas_sin_celdas():
    """Estrategia bloqueada (SINT-IND: OU no válido) → ``strategy_allowed = False``, las causas
    con su código y texto y ``cells = []``; no es un error."""
    a, b = synthetic_preset("SINT-IND")
    run = run_threshold_grid(stub_config((a.symbol, b.symbol)), None, StubData([a, b]), None)
    assert run.strategy_allowed is False
    assert run.cells == [] and run.k_evaluated == 0
    assert run.highest_index is None and run.current_index is None
    assert run.tuning_record is None and run.sharpe_se is None
    assert run.blocking_causes
    for cause in run.blocking_causes:
        assert cause.code in STRATEGY_BLOCKING_CODES and cause.message
    assert run.notes[0] == BLOCKED_NOTE
    assert run.is_synthetic


# --------------------------------------------------------------------------- mayor Sharpe


def test_mayor_sharpe_ignora_las_celdas_con_menos_de_10_operaciones():
    """En este par, la celda con el Sharpe de validación más alto tiene 9 operaciones: no se
    señala; se señala el mayor entre las de ≥ 10."""
    run = _grid(*_pair(seed=2))
    top = max(run.cells, key=lambda c: c.sharpe)
    assert top.n_trades < 10 and top.insufficient_sample
    highest = run.cells[run.highest_index]
    assert highest.n_trades >= 10 and highest.sharpe < top.sharpe
    eligible = [c for c in run.cells if c.n_trades >= 10]
    assert highest.sharpe == max(c.sharpe for c in eligible)
    assert run.highest_index == select_highest(run.cells, run.current)


def test_sin_celdas_de_10_operaciones_no_hay_mayor_sharpe(pair):
    """Si ninguna celda llega a 10 operaciones, ``highest_index`` es None y se explica."""
    grid = ThresholdGrid(entry_values=[2.5], exit_values=[0.0, 0.5])
    run = _grid(*pair, grid)
    assert run.k_evaluated == 2 and all(c.n_trades < 10 for c in run.cells)
    assert run.highest_index is None
    assert NO_HIGHEST_NOTE in run.notes


@pytest.mark.parametrize(
    ("stops", "expected"),
    [([4.0, 3.0], 0), ([3.0, 4.0], 0), ([4.0, 3.25], 1), ([3.25, 4.0], 0)],
)
def test_desempate_entre_stops_que_no_se_alcanzan(pair, stops, expected):
    """En la validación |z| no llega a 3: los stops 3, 3,25 y 4 dan el mismo backtest y el mismo
    Sharpe. Gana el más cercano al stop actual (3,5) y, a igual distancia, el primero de la
    rejilla."""
    grid = ThresholdGrid(entry_values=[1.5], exit_values=[0.5], stop_values=stops)
    run = _grid(*pair, grid)
    first, second = run.cells
    assert first.n_trades >= 10 and first.sharpe == second.sharpe
    assert run.highest_index == expected


# --------------------------------------------------------------------------- procedencia (H28)


def test_con_selection_record_las_notas_suman_el_aviso_del_ranking(pair):
    """Con ``selection_record`` la rejilla suma el aviso de selección por el ranking al de K
    (sin repetir el aviso general); sin el registro no aparece."""
    record = SelectionRecord(ranking_hash="a" * 64, n_pairs=91, rank=3)
    run = _grid(*pair, selection_record=record)
    assert run.notes[0] == SELECTION_BIAS_NOTE
    assert GRID_SELECTION_NOTE.format(n_pairs=91) in run.notes
    assert (
        "Además, esta validación ya se usó para elegir el par en un ranking de 91 pares: la "
        "rejilla vuelve a usarla, y el sesgo se acumula." in run.notes
    )
    assert SELECTION_NOTE.format(n_pairs=91) not in run.notes
    # La procedencia no cambia el hash ni las celdas.
    plain = _grid(*pair)
    assert run.config.config_hash == plain.config.config_hash
    assert _cells_view(run) == _cells_view(plain)
    assert not any("ranking" in n for n in plain.notes)


def test_umbrales_de_una_rejilla_anterior_llevan_su_nota(base, pair):
    """Si los umbrales actuales salen de una rejilla (``threshold_tuning``), la nota del servidor
    (H33) acompaña a la nueva rejilla."""
    record = base.record_for(base.highest_index)
    applied = record.applied
    strategy = StrategyParams(entry_z=applied.entry_z, exit_z=applied.exit_z, stop_z=applied.stop_z)
    run = _grid(*pair, strategy=strategy, threshold_tuning=record)
    assert any(n.startswith("Validación optimista: estos umbrales se eligieron") for n in run.notes)
    assert run.current_index == base.highest_index


# --------------------------------------------------------------------------- estudios (S10)


def _study_config() -> RunConfig:
    ref = {"provider": "synthetic", "start": "2018-01-01", "end": "2023-12-31"}
    return RunConfig(
        pair={
            "a": SeriesRef(symbol="SINT-COI-A", **ref),
            "b": SeriesRef(symbol="SINT-COI-B", **ref),
        }
    )


def test_cambiar_los_umbrales_de_un_estudio_tras_la_prueba_lo_contamina(tmp_path):
    """Regresión (S10, ``update_config``): la rejilla sobre la configuración de un estudio no
    toca su prueba; aplicar una celda antes de la prueba es legítimo, y aplicar otra después de
    ejecutarla contamina la prueba de forma permanente."""
    registry = ProviderRegistry({"synthetic": SyntheticProvider()})
    data = DataService(registry, SnapshotCache(tmp_path / "cache"))
    store = StudyStore(tmp_path / "estudios")
    study = store.create(_study_config(), data, "rejilla")

    run = run_threshold_grid(study.config, None, data, store)
    assert run.strategy_allowed and run.k_evaluated == 20
    assert run.config.config_hash == study.config.config_hash
    first = run.record_for(1)
    before = store.update_config(
        study.id,
        strategy=study.config.strategy.model_copy(
            update={"entry_z": first.applied.entry_z, "exit_z": first.applied.exit_z}
        ),
        threshold_tuning=first,
    )
    assert not before.contaminated
    assert before.config.threshold_tuning == first

    store.run_test(study.id, data)
    second = run.record_for(18)
    after = store.update_config(
        study.id,
        strategy=before.config.strategy.model_copy(
            update={"entry_z": second.applied.entry_z, "exit_z": second.applied.exit_z}
        ),
        threshold_tuning=second,
    )
    assert after.contaminated
    assert "después de ver la prueba" in (after.contamination_reason or "")
    assert after.changes[-1].kind == "parametros"
    _, result = store.run_test(study.id, data)
    assert result.test_contaminated is True
    # Después de ejecutar la prueba, la rejilla sobre el estudio sigue sin simularla.
    again = run_threshold_grid(store.get(study.id).config, None, data, store)
    assert again.analysis.split == run.analysis.split
    assert all(c.evaluated for c in again.cells)


def test_estado_y_banner_del_par(base):
    """El resultado lleva el estado del par y su banner «solo ilustrativo» (si lo hay)."""
    assert base.status == PairStatus.EVIDENCE
    assert base.status_label and base.illustrative_only is False
    assert base.illustrative_banner is None
