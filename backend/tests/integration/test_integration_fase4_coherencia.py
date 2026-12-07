"""Coherencia entre los paquetes del núcleo de la fase 4 (verificación).

Cada paquete prueba su parte; aquí se prueba que encajan:

- el ranking con la recalibración de β (WP3 + WP4a) simula solo la validación, con tramos que
  terminan en el final de la validación, y cada fila clasificada se reproduce con ``run_pair``
  (también los rebalanceos); lo mismo con el z móvil;
- con menos de 126 sesiones de validación común, el ranking lo anota (crítica 2, punto 8);
- la configuración de una fila del ranking (WP4b) abre la rejilla de umbrales (WP6) y el avance
  por ventanas (WP5) sin ``DIVISION_INCOHERENTE``; la celda actual de la rejilla es la validación
  de la fila y el avance no pasa del final de la validación común.

Usa el universo pequeño de ``ranking_support`` (KO/PEP y XOM/CVX cointegrados, AAPL y MSFT
paseos aleatorios)."""

from __future__ import annotations

import pandas as pd
import pytest
from ranking_support import MemoryData, no_report, small_universe, universe_request

from mrlab.analysis import ranking
from mrlab.analysis.pair_pipeline import AnalysisConfig
from mrlab.analysis.ranking import (
    SHORT_VALIDATION_NOTE,
    RankingResult,
    rank_universe,
    row_run_config,
)
from mrlab.analysis.runner import run_pair
from mrlab.analysis.thresholds import GRID_SELECTION_NOTE, run_threshold_grid
from mrlab.analysis.walkforward import (
    FAMILY_WINDOWS_NOTE,
    SELECTION_REUSE_NOTE,
    run_walkforward,
)
from mrlab.backtest.split import SplitConfig
from mrlab.domain.models import Segment
from mrlab.strategy.params import BetaRecalibration, StrategyParams

SYMBOLS = ["KO", "PEP", "XOM", "CVX", "AAPL", "MSFT"]
VERSION = "verificacion-fase4"
RECALIBRATED = StrategyParams(beta_recalibration=BetaRecalibration())


@pytest.fixture(autouse=True)
def _version(monkeypatch):
    monkeypatch.setenv("GIT_COMMIT", VERSION)


def _rank(universe, strategy: StrategyParams | None = None) -> RankingResult:
    updates = {"strategy": strategy} if strategy is not None else {}
    with pytest.MonkeyPatch.context() as mp:
        mp.setenv("GIT_COMMIT", VERSION)
        return rank_universe(
            universe_request(SYMBOLS, **updates), MemoryData(universe), None, no_report
        )


@pytest.fixture(scope="module")
def universe():
    return small_universe()


@pytest.fixture(scope="module")
def fixed(universe) -> RankingResult:
    return _rank(universe)


@pytest.fixture(scope="module")
def recalibrated(universe) -> RankingResult:
    return _rank(universe, RECALIBRATED)


# --------------------------------------------------------------- ranking con recalibración de β


def test_ranking_con_recalibracion_solo_simula_la_validacion_recalibrada(universe, monkeypatch):
    """El ranking con ``beta_recalibration`` pasa la recalibración al motor (WP3) y solo simula
    la VALIDACIÓN: ni las filas de la tabla de tramos ni las ventanas de estimación pasan del
    final de la validación común."""
    calls = []
    real = ranking.run_backtest

    def spy(inp, params, costs):
        calls.append(inp)
        return real(inp, params, costs)

    monkeypatch.setattr(ranking, "run_backtest", spy)
    result = _rank(universe, RECALIBRATED)
    end = pd.Timestamp(result.config.cut_dates.validation_end)
    assert calls and len(calls) == len(result.rows)
    for inp in calls:
        assert inp.segment == Segment.VALIDATION
        assert inp.prices.index.max() <= end
        assert inp.recalibration is not None
        assert inp.recalibration.frame.index.max() <= end
        assert all(s.estimation_end <= end.date() for s in inp.recalibration.segments)
        assert inp.z.index.equals(inp.prices.index)


def test_ranking_con_recalibracion_reproduce_cada_fila_con_run_pair(universe, recalibrated):
    """Cada fila clasificada del ranking con recalibración se reproduce con
    ``run_pair(row_run_config(…))``: las mismas métricas de validación y los mismos rebalanceos
    (los tramos de ``run_pair`` sin prueba también terminan en el final de la validación)."""
    data = MemoryData(universe)
    assert recalibrated.rows, "el universo pequeño debe clasificar pares"
    for row in recalibrated.rows:
        config = row_run_config(recalibrated, row, with_family=True)
        assert config.strategy.beta_recalibration == RECALIBRATED.beta_recalibration
        run = run_pair(config, data)
        bt = run.backtests[Segment.VALIDATION]
        assert bt.rebalancing is not None
        assert Segment.TEST not in run.backtests
        assert row.validation is not None
        assert bt.metrics.n_trades == row.validation.n_trades
        assert bt.metrics.sharpe == pytest.approx(row.validation.sharpe, rel=1e-12)
        assert bt.metrics.net_pnl == pytest.approx(row.validation.net_pnl, rel=1e-12, abs=1e-12)
        assert bt.metrics.total_costs == pytest.approx(
            row.validation.total_costs, rel=1e-12, abs=1e-12
        )


def test_ranking_con_recalibracion_lo_dice_en_las_notas_y_en_cada_fila(fixed, recalibrated):
    """Revisión de la fase 4, ronda 2 (H67): antes solo ranking_config.json decía que la
    validación usó β recalibrado; las notas (pestaña 3 y LEEME) no lo mencionaban."""
    assert not any("β recalibrado" in n for n in fixed.notes)
    note = next(n for n in recalibrated.notes if "β recalibrado por tramos" in n)
    assert "ventana de 252 observaciones, cada 21" in note
    assert all(r.validation is not None for r in recalibrated.rows)
    for row in recalibrated.rows:
        v = row.validation
        assert v is not None and v.recalibration_segments and v.recalibration_segments > 0
        assert 0 <= (v.recalibration_valid or 0) <= v.recalibration_segments
        assert row.components["validacion"].inputs["tramos"] == v.recalibration_segments
    for row in fixed.rows:
        assert row.validation is not None and row.validation.recalibration_segments is None
        assert "tramos" not in row.components["validacion"].inputs


def test_ranking_con_ventana_mayor_que_los_datos_explica_las_cero_operaciones(universe):
    """Con una ventana de 2.520 sobre 1.000 observaciones ningún tramo es válido: antes cada
    fila decía «sin operaciones en validación: s = 0.», como si los umbrales no se hubieran
    alcanzado, y ninguna nota lo explicaba."""
    result = _rank(universe, StrategyParams(beta_recalibration=BetaRecalibration(window=2520)))
    assert result.rows
    for row in result.rows:
        v = row.validation
        assert v is not None and v.n_trades == 0 and v.recalibration_valid == 0
        note = row.components["validacion"].note
        assert note.startswith("ningún tramo de la recalibración de β fue válido en validación")
        assert "sin operaciones en validación" not in note
    n = len(result.rows)
    expected = f"En {n} de {n} {'par simulado' if n == 1 else 'pares simulados'} ningún tramo"
    assert any(n_.startswith(expected) for n_ in result.notes), result.notes


def test_ranking_con_z_movil_reproduce_cada_fila_con_run_pair(universe):
    """Con el z móvil (ventana hacia atrás), el z de la validación del ranking (series cortadas
    en el final de la validación) es el mismo que el de ``run_pair`` (muestra completa): cada fila
    clasificada se reproduce."""
    result = _rank(universe, StrategyParams(zscore_mode="movil"))
    data = MemoryData(universe)
    assert result.rows
    for row in result.rows:
        run = run_pair(row_run_config(result, row, with_family=True), data)
        metrics = run.backtests[Segment.VALIDATION].metrics
        assert row.validation is not None
        assert metrics.n_trades == row.validation.n_trades
        assert metrics.sharpe == pytest.approx(row.validation.sharpe, rel=1e-12)
        assert metrics.net_pnl == pytest.approx(row.validation.net_pnl, rel=1e-12, abs=1e-12)


def test_validacion_comun_corta_lleva_su_nota(universe):
    """Crítica 2, punto 8: con menos de 126 sesiones en la validación común, el ranking lo dice."""
    split = SplitConfig(train=0.8, validation=0.1, test=0.1)
    with pytest.MonkeyPatch.context() as mp:
        mp.setenv("GIT_COMMIT", VERSION)
        result = rank_universe(
            universe_request(SYMBOLS, analysis=AnalysisConfig(split=split)),
            MemoryData(universe),
            None,
            no_report,
        )
    assert result.split.n_validation == 100
    assert SHORT_VALIDATION_NOTE.format(n=100) in result.notes


def test_ranking_con_recalibracion_no_cambia_con_los_precios_de_la_prueba(universe, recalibrated):
    """Con la recalibración, otros precios SOLO en la prueba (mismas instantáneas) dan el mismo
    resultado: los tramos no leen la prueba."""
    end = pd.Timestamp(recalibrated.config.cut_dates.validation_end)
    changed = dict(universe)
    for symbol in ("KO", "XOM"):
        s = universe[symbol]
        data = s.data.copy()
        late = data.index > end
        data.loc[late, "close"] = data.loc[late, "close"] * 1.3
        changed[symbol] = s.with_data(data)
    other = _rank(changed, RECALIBRATED)
    assert other.model_dump(mode="json") == recalibrated.model_dump(mode="json")


def test_la_recalibracion_cambia_la_validacion_del_ranking(fixed, recalibrated):
    """Control: con la recalibración, la validación de algún par clasificado cambia respecto a
    β fijo (la opción llega de verdad al motor), y las partes que no dependen de la estrategia
    (familia y estados) son las mismas."""
    assert fixed.family.model_dump() == recalibrated.family.model_dump()
    assert [(r.pair_key, r.status) for r in fixed.rows] == [
        (r.pair_key, r.status) for r in recalibrated.rows
    ]
    by_key = {r.pair_key: r for r in fixed.rows}
    assert any(
        r.validation is not None
        and by_key[r.pair_key].validation is not None
        and r.validation.net_pnl != by_key[r.pair_key].validation.net_pnl
        for r in recalibrated.rows
    )
    assert fixed.config.ranking_hash != recalibrated.config.ranking_hash


# --------------------------------------------------------------- fila del ranking → rejilla


@pytest.mark.parametrize("which", ["fijo", "recalibrado"])
def test_la_rejilla_abierta_desde_una_fila_parte_de_su_validacion(
    universe, fixed, recalibrated, which
):
    """La rejilla de umbrales con la configuración de una fila clasificada: su celda actual es
    la validación de la fila (mismo z, mismos tramos), y las notas suman el aviso de selección
    del ranking (H28) al del sesgo de la rejilla."""
    result = fixed if which == "fijo" else recalibrated
    row = result.rows[0]
    config = row_run_config(result, row, with_family=True)
    grid = run_threshold_grid(config, None, MemoryData(universe), None)
    assert grid.strategy_allowed
    current = next(c for c in grid.cells if c.is_current)
    assert row.validation is not None
    assert current.n_trades == row.validation.n_trades
    assert current.sharpe == pytest.approx(row.validation.sharpe, rel=1e-12)
    assert current.net_pnl == pytest.approx(row.validation.net_pnl, rel=1e-12, abs=1e-12)
    assert GRID_SELECTION_NOTE.format(n_pairs=result.n_pairs) in grid.notes
    assert grid.validation_end == result.config.cut_dates.validation_end


# --------------------------------------------------------------- fila del ranking → avance


def test_el_avance_abierto_desde_una_fila_usa_la_division_comun(universe, fixed):
    """El avance por ventanas con la configuración de una fila (división común congelada, familia
    y registro de selección) se ejecuta sin ``DIVISION_INCOHERENTE``; su rango termina en el final
    de la validación común; cada ventana decide con m = 2 y las notas lo dicen."""
    row = fixed.rows[0]
    config = row_run_config(fixed, row, with_family=True)
    assert config.analysis.fdr_family is not None and config.selection_record is not None
    run = run_walkforward(config, MemoryData(universe), None)
    assert run.split == config.frozen_split
    assert run.range.end == fixed.config.cut_dates.validation_end
    assert run.windows
    for w in run.windows:
        assert w.analysis is not None and w.analysis.eg_decision is not None
        assert w.analysis.eg_decision.family_size == 2
    for series in run.series.values():
        assert series.data.index.max().date() <= fixed.config.cut_dates.validation_end
    assert SELECTION_REUSE_NOTE in run.notes
    assert FAMILY_WINDOWS_NOTE.format(n_pairs=fixed.family.n_pairs) in run.notes
