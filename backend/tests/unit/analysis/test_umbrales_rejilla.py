"""Rejilla de umbrales: validación, orden, desempate y cifras del sesgo de selección (sección D,
H20; funciones puras de ``mrlab.analysis.thresholds``)."""

from __future__ import annotations

import math

import pytest

from mrlab.analysis.pair_pipeline import AnalysisConfig
from mrlab.analysis.thresholds import (
    DEFAULT_ENTRY_VALUES,
    DEFAULT_EXIT_VALUES,
    HIGHEST_LABEL,
    INSUFFICIENT_LABEL,
    SELECTION_BIAS_NOTE,
    ThresholdGrid,
    ThresholdGridCell,
    ThresholdTuningTemplate,
    check_grid_config,
    expected_max_normal,
    grid_combinations,
    select_highest,
    sharpe_standard_error,
    tie_distance,
)
from mrlab.backtest.split import SampleSplit, SplitConfig
from mrlab.domain.errors import ConfigError
from mrlab.reporting.run_config import (
    PairSpec,
    RunConfig,
    SeriesRef,
    ThresholdCell,
    ThresholdTuningRecord,
)
from mrlab.strategy.params import StrategyParams

CURRENT = ThresholdCell(entry_z=2.0, exit_z=0.5, stop_z=3.5)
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


def _config(**updates) -> RunConfig:
    ref = {"provider": "test", "start": "2012-01-02", "end": "2017-12-29"}
    pair = PairSpec(a=SeriesRef(symbol="AAA", **ref), b=SeriesRef(symbol="BBB", **ref))
    return RunConfig(pair=pair, **updates)


def _cell(index: int, entry: float, exit_: float, stop: float, sharpe: float | None, n: int):
    return ThresholdGridCell(
        index=index,
        entry_z=entry,
        exit_z=exit_,
        stop_z=stop,
        n_trades=n,
        sharpe=sharpe,
        net_pnl=0.0,
        max_drawdown=0.0,
        total_costs=0.0,
        insufficient_sample=n < 10,
    )


# --------------------------------------------------------------------------- E[máx de K normales]


def test_maximo_esperado_de_20_normales():
    """E[máx de 20 normales] = 1,8675 ± 1e-4 (el número del aviso fijo de D.2)."""
    assert expected_max_normal(20) == pytest.approx(1.8675, abs=1e-4)


def test_maximo_esperado_casos_conocidos_y_monotonia():
    """K = 1 → 0; K = 2 → 1/√π; crece con K hasta 192 y es determinista."""
    assert expected_max_normal(1) == 0.0
    assert expected_max_normal(2) == pytest.approx(1 / math.sqrt(math.pi), abs=1e-10)
    values = [expected_max_normal(k) for k in range(1, 193)]
    assert all(b > a for a, b in zip(values, values[1:], strict=False))
    expected_max_normal.cache_clear()
    assert expected_max_normal(20) == values[19]
    assert 2.7 < expected_max_normal(192) < 2.8


@pytest.mark.parametrize("k", [0, -3, True, 2.5])
def test_maximo_esperado_rechaza_k_invalido(k):
    with pytest.raises(ValueError, match="K debe ser un entero"):
        expected_max_normal(k)


def test_error_estandar_del_sharpe_y_ejemplo_del_aviso():
    """1/√años con años = observaciones / periodos por año: 300 sesiones de validación ≈ 1,2
    años → 0,92, y 1,87 × 0,92 ≈ 1,7 como dice el aviso fijo."""
    se = sharpe_standard_error(300, 252)
    assert se == pytest.approx(1 / math.sqrt(300 / 252))
    assert round(se, 2) == 0.92
    assert round(expected_max_normal(20) * se, 1) == 1.7
    assert sharpe_standard_error(0, 252) is None
    assert "1,87 × 0,92 ≈ 1,7" in SELECTION_BIAS_NOTE


# --------------------------------------------------------------------------- rejilla


def test_rejilla_por_defecto_y_orden_entrada_salida_stop():
    """Por defecto 5 × 4 con el stop de la estrategia; el orden es entrada → salida → stop, cada
    lista en el orden enviado."""
    grid = ThresholdGrid()
    assert grid.entry_values == list(DEFAULT_ENTRY_VALUES) == [1.5, 1.75, 2.0, 2.25, 2.5]
    assert grid.exit_values == list(DEFAULT_EXIT_VALUES) == [0.0, 0.25, 0.5, 0.75]
    assert grid.stop_values is None
    combos = grid_combinations(grid, 3.5)
    assert len(combos) == 20 and {c.stop_z for c in combos} == {3.5}
    custom = ThresholdGrid(entry_values=[2.5, 1.5], exit_values=[0.5, 0], stop_values=[4, 3])
    got = [(c.index, c.entry_z, c.exit_z, c.stop_z) for c in grid_combinations(custom, 3.5)]
    assert got == [
        (0, 2.5, 0.5, 4.0),
        (1, 2.5, 0.5, 3.0),
        (2, 2.5, 0.0, 4.0),
        (3, 2.5, 0.0, 3.0),
        (4, 1.5, 0.5, 4.0),
        (5, 1.5, 0.5, 3.0),
        (6, 1.5, 0.0, 4.0),
        (7, 1.5, 0.0, 3.0),
    ]
    assert all(isinstance(v, float) for v in custom.stop_values or [])


@pytest.mark.parametrize(
    ("updates", "campo"),
    [
        ({"entry_values": [1.5, float("nan")]}, "entry_values"),
        ({"entry_values": [float("inf")]}, "entry_values"),
        ({"entry_values": [0.0, 2.0]}, "entry_values"),
        ({"entry_values": [-1.0]}, "entry_values"),
        ({"exit_values": [-0.25]}, "exit_values"),
        ({"stop_values": [0.0]}, "stop_values"),
        ({"stop_values": [float("-inf")]}, "stop_values"),
        ({"entry_values": [2.0, 2]}, "entry_values"),
        ({"exit_values": [0.5, 0.25, 0.5]}, "exit_values"),
        ({"stop_values": [3.0, 3.0]}, "stop_values"),
        ({"entry_values": [1.0 + i / 10 for i in range(9)]}, "entry_values"),
        ({"exit_values": [i / 10 for i in range(7)]}, "exit_values"),
        ({"stop_values": [3.0, 3.5, 4.0, 4.5, 5.0]}, "stop_values"),
        ({"entry_values": []}, "entry_values"),
        ({"stop_values": []}, "stop_values"),
        ({"entry_values": ["dos"]}, "entry_values"),
        ({"exit_values": [True]}, "exit_values"),
        ({"entry_values": 2.0}, "entry_values"),
    ],
)
def test_rejilla_invalida(updates, campo):
    """Valores no finitos, ≤ 0 (la salida < 0), duplicados, listas vacías o demasiado largas →
    REJILLA_INVALIDA con el campo y un mensaje en español."""
    with pytest.raises(ConfigError) as info:
        ThresholdGrid(**updates)
    assert info.value.code == "REJILLA_INVALIDA"
    assert info.value.details["campo"] == campo
    assert info.value.message.startswith("Rejilla de umbrales no válida: ")


def test_rejilla_maxima_de_192_combinaciones():
    """8 × 6 × 4 = 192 combinaciones es el máximo admitido."""
    grid = ThresholdGrid(
        entry_values=[1.0 + i / 4 for i in range(8)],
        exit_values=[i / 10 for i in range(6)],
        stop_values=[5.0, 6.0, 7.0, 8.0],
    )
    assert len(grid_combinations(grid, 3.5)) == 192


def test_campos_desconocidos_rechazados():
    with pytest.raises(ValueError):
        ThresholdGrid(rolling_window=[20, 40])


def test_rejilla_sin_combinaciones_coherentes():
    """Con el stop actual (3,5) y entradas ≥ 3,5 no hay salida < entrada < stop: no hay nada que
    evaluar (REJILLA_INVALIDA), antes de leer ningún dato."""
    grid = ThresholdGrid(entry_values=[3.5, 4.0], exit_values=[0.5])
    with pytest.raises(ConfigError) as info:
        check_grid_config(_config(), grid)
    assert info.value.code == "REJILLA_INVALIDA"
    assert "salida < entrada < stop" in info.value.message
    assert "3,5" in info.value.message


def test_include_test_antes_que_la_rejilla():
    """``include_test`` se rechaza primero (PRUEBA_SOLO_EN_ESTUDIO)."""
    grid = ThresholdGrid(entry_values=[3.5], exit_values=[0.5])
    with pytest.raises(ConfigError) as info:
        check_grid_config(_config(include_test=True), grid)
    assert info.value.code == "PRUEBA_SOLO_EN_ESTUDIO"
    assert "solo con la validación" in info.value.message


def test_division_sin_validacion():
    """Una división sin validación → CONFIGURACION_ANALISIS_INVALIDA (la rejilla solo mira la
    validación), también con una división congelada sin validación."""
    no_val = AnalysisConfig(split=SplitConfig(train=0.8, validation=0.0, test=0.2))
    with pytest.raises(ConfigError) as info:
        check_grid_config(_config(analysis=no_val), ThresholdGrid())
    assert info.value.code == "CONFIGURACION_ANALISIS_INVALIDA"
    # Sin «(§8.1)»: el alumno no tiene la especificación (cierre de la fase 4, H85).
    assert info.value.message == (
        "La rejilla de umbrales se calcula solo con la validación: elige una división con "
        "validación mayor que 0."
    )
    frozen = SampleSplit.model_validate(
        {
            "train_start": "2012-01-02",
            "train_end": "2016-01-01",
            "validation_start": None,
            "validation_end": None,
            "test_start": "2016-01-04",
            "test_end": "2017-12-29",
            "n_train": 1000,
            "n_validation": 0,
            "n_test": 500,
        }
    )
    with pytest.raises(ConfigError) as info:
        check_grid_config(_config(frozen_split=frozen), ThresholdGrid())
    assert info.value.code == "CONFIGURACION_ANALISIS_INVALIDA"


# --------------------------------------------------------------------------- mayor Sharpe


def test_mayor_sharpe_ignora_celdas_con_menos_de_10_operaciones():
    cells = [
        _cell(0, 1.5, 0.5, 3.5, 3.0, 9),  # mayor Sharpe, pero n < 10
        _cell(1, 2.0, 0.5, 3.5, 1.0, 10),
        _cell(2, 2.5, 0.5, 3.5, 2.0, 12),
        _cell(3, 2.5, 0.0, 3.5, None, 15),  # Sharpe no definido
    ]
    assert select_highest(cells, CURRENT) == 2
    assert select_highest(cells[:1], CURRENT) is None
    omitted = cells[2].model_copy(update={"omitted_code": "UMBRALES_INCONSISTENTES"})
    assert select_highest([cells[1], omitted], CURRENT) == 1


def test_desempate_por_distancia_y_por_orden_de_la_rejilla():
    """Mismo Sharpe: gana la menor |Δentrada| + |Δsalida| + |Δstop| respecto a los umbrales
    actuales; a igual distancia, la primera en el orden de la rejilla. Los Sharpe se comparan
    sin redondeo."""
    far = _cell(0, 1.5, 0.0, 3.5, 2.0, 20)  # d = 0,5 + 0,5 = 1
    near = _cell(1, 2.25, 0.5, 3.5, 2.0, 20)  # d = 0,25
    assert select_highest([far, near], CURRENT) == 1
    left = _cell(0, 1.75, 0.5, 3.5, 2.0, 20)  # d = 0,25
    right = _cell(1, 2.25, 0.5, 3.5, 2.0, 20)  # d = 0,25
    assert select_highest([left, right], CURRENT) == 0
    assert (
        select_highest(
            [right.model_copy(update={"index": 0}), left.model_copy(update={"index": 1})], CURRENT
        )
        == 0
    )
    # Una diferencia mínima de Sharpe decide antes que la distancia.
    slightly = _cell(0, 1.5, 0.0, 3.5, 2.0 + 1e-12, 20)
    assert select_highest([slightly, near.model_copy(update={"index": 1})], CURRENT) == 0
    # Distancias iguales sobre el papel no se separan por la coma flotante.
    a = _cell(0, 1.9, 0.5, 3.5, 2.0, 20)
    b = _cell(1, 2.1, 0.5, 3.5, 2.0, 20)
    assert tie_distance(a, CURRENT) == tie_distance(b, CURRENT)
    assert (
        select_highest(
            [b.model_copy(update={"index": 0}), a.model_copy(update={"index": 1})], CURRENT
        )
        == 0
    )


def test_distancia_con_el_stop_actual_es_cero_en_el_stop():
    """Con ``stop_values = None`` todas las celdas llevan el stop actual: el término del stop es 0."""
    cell = _cell(0, 2.5, 0.75, CURRENT.stop_z, 1.0, 10)
    assert tie_distance(cell, CURRENT) == 0.75


# --------------------------------------------------------------------------- registro


def test_plantilla_del_registro_de_procedencia():
    """La plantilla se completa con la celda elegida: ``applied = chosen`` y sin editar."""
    template = ThresholdTuningTemplate(
        k_evaluated=20,
        entry_values=[1.5, 2.0],
        exit_values=[0.0, 0.5],
        stop_values=None,
        previous=CURRENT,
        evaluated_config_hash="a" * 64,
        pair_key="yahoo:KO|yahoo:PEP",
        pair_label="KO/PEP",
    )
    chosen = ThresholdCell(entry_z=1.5, exit_z=0.0, stop_z=3.5)
    record = template.record(chosen)
    assert isinstance(record, ThresholdTuningRecord)
    assert record.chosen == record.applied == chosen
    assert record.previous == CURRENT and record.edited_after is False
    assert record.k_evaluated == 20 and record.stop_values is None
    # Se puede guardar en la configuración (procedencia, fuera del hash).
    cfg = _config(strategy=StrategyParams(entry_z=1.5, exit_z=0.0), threshold_tuning=record)
    assert cfg.threshold_tuning == record


def test_textos_sin_lenguaje_promocional():
    for text in (SELECTION_BIAS_NOTE, HIGHEST_LABEL, INSUFFICIENT_LABEL):
        low = text.lower()
        assert not any(word in low for word in PROMOTIONAL), text
    assert HIGHEST_LABEL == "mayor Sharpe de validación en la rejilla"
    assert INSUFFICIENT_LABEL == "n < 10"
