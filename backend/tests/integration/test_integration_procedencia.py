"""Notas de procedencia del servidor en ``run_pair`` (fase 4, decisiones H28 y H33) y entrada
pública del motor (``backtest_input``, ``segment_input``) sin cambio de bytes.

- Con ``selection_record``: el aviso de selección por el ranking (la validación es optimista).
- Con ``fdr_family`` sin ``selection_record``: solo la nota de familia, sin hablar de la
  validación.
- Con ``threshold_tuning``: «de este par», «de KO/PEP …, no con la de este par» y «editaron a
  mano».
- Sin ninguno: nada, y el diario y las operaciones de la fase 3 no cambian de bytes.
"""

from __future__ import annotations

import hashlib
import json

import numpy as np
import pytest
from conftest import cointegrated_log_prices
from integration_helpers import StubData, series_pair, stub_config
from referencias_fase3 import ZIP_FIXTURE, zip_config, zip_results

from mrlab.analysis.pair_pipeline import AnalysisConfig, FdrFamily, PairStatus, analyze_pair
from mrlab.analysis.runner import (
    FAMILY_NOT_APPLIED_NOTE,
    FAMILY_NOTE,
    SELECTION_NOTE,
    backtest_input,
    provenance_notes,
    run_pair,
    segment_input,
)
from mrlab.backtest.engine import run_backtest
from mrlab.backtest.split import segment_slice
from mrlab.domain.models import DataOrigin, Segment
from mrlab.reporting.export import (
    DAILY_FILE,
    README_FILE,
    REPORT_FILE,
    TRADES_FILE,
    daily_csv,
    export_files,
    trades_csv,
)
from mrlab.reporting.run_config import SelectionRecord, ThresholdCell, ThresholdTuningRecord
from mrlab.stats.cointegration import DIRECTION_ORDER
from mrlab.strategy.params import StrategyParams

PAIR_KEY = "test:AAA|test:BBB"
RANKING_HASH = "ef" * 32
SELECTION = SelectionRecord(ranking_hash=RANKING_HASH, n_pairs=91, rank=3)


@pytest.fixture(autouse=True)
def fixed_code_version(monkeypatch):
    monkeypatch.setenv("GIT_COMMIT", "prueba-procedencia")


@pytest.fixture(scope="module")
def datos():
    a, b = series_pair(*cointegrated_log_prices(n=1200, seed=21, lam=0.1, sigma=0.012))
    return StubData([a, b])


@pytest.fixture(scope="module")
def base(datos):
    """El mismo par sin registros de procedencia (fase 3)."""
    result = run_pair(stub_config(), datos)
    assert result.analysis.strategy_allowed and result.backtests
    return result


def familia(result, extra: int = 4) -> FdrFamily:
    own = [result.analysis.eg[d].pvalue for d in DIRECTION_ORDER]
    return FdrFamily(ranking_hash=RANKING_HASH, pvalues=(*own, *([1.0] * (2 * extra))))


def registro(
    pair_key: str = PAIR_KEY,
    pair_label: str = "AAA/BBB",
    *,
    applied: tuple[float, float, float] = (2.0, 0.5, 3.5),
    edited_after: bool = False,
) -> ThresholdTuningRecord:
    cell = ThresholdCell(entry_z=applied[0], exit_z=applied[1], stop_z=applied[2])
    return ThresholdTuningRecord(
        k_evaluated=20,
        entry_values=[1.5, 1.75, 2.0, 2.25, 2.5],
        exit_values=[0.0, 0.25, 0.5, 0.75],
        stop_values=None,
        chosen=cell,
        previous=ThresholdCell(entry_z=2.0, exit_z=0.5, stop_z=3.5),
        evaluated_config_hash="cd" * 32,
        pair_key=pair_key,
        pair_label=pair_label,
        applied=cell,
        edited_after=edited_after,
    )


def texto(result) -> dict[str, str]:
    files = export_files(result)
    return {
        "leeme": files[README_FILE].decode("utf-8"),
        "informe": files[REPORT_FILE].decode("utf-8"),
    }


def sin_notas(warnings: list[str], notes: list[str]) -> list[str]:
    return [w for w in warnings if w not in notes]


# --------------------------------------------------------------------------- H28


def test_con_selection_record_el_aviso_de_seleccion_viaja_con_el_par(datos, base):
    result = run_pair(stub_config(selection_record=SELECTION), datos)
    aviso = SELECTION_NOTE.format(n_pairs=91)
    assert result.notes == [aviso]
    assert "validación" in aviso and "ranking de 91 pares" in aviso and "optimista" in aviso
    for segment, bt in result.backtests.items():
        assert aviso in bt.warnings
        assert sin_notas(bt.warnings, result.notes) == base.backtests[segment].warnings
    salida = texto(result)
    assert aviso in salida["leeme"] and "ranking de 91 pares" in salida["informe"]
    # Es procedencia: no cambia el hash, el análisis, el diario ni las operaciones.
    assert result.config.config_hash == base.config.config_hash
    assert result.analysis.status == base.analysis.status
    assert daily_csv(result) == daily_csv(base) and trades_csv(result) == trades_csv(base)


def test_con_solo_fdr_family_solo_la_nota_de_familia_sin_hablar_de_la_validacion(datos, base):
    fam = familia(base)
    result = run_pair(stub_config(analysis=AnalysisConfig(fdr_family=fam)), datos)
    assert result.notes == [FAMILY_NOTE.format(n_pairs=5, m=10)]
    assert "ranking de 5 pares" in result.notes[0] and "m = 10" in result.notes[0]
    assert not any("validación" in note for note in result.notes)
    assert result.analysis.eg_decision.family_size == 10
    for bt in result.backtests.values():
        assert result.notes[0] in bt.warnings
    assert result.notes[0] in texto(result)["leeme"]


def test_con_familia_y_seleccion_solo_el_aviso_de_seleccion(datos, base):
    config = stub_config(
        analysis=AnalysisConfig(fdr_family=familia(base)), selection_record=SELECTION
    )
    result = run_pair(config, datos)
    assert result.notes == [SELECTION_NOTE.format(n_pairs=91)]


def test_sin_registros_de_procedencia_no_hay_notas(base):
    assert base.notes == []
    assert provenance_notes(base.config, base.analysis) == []
    assert "ranking" not in texto(base)["leeme"]


def test_familia_de_un_par_bloqueado_antes_de_engle_granger_no_se_aplica():
    """Un par ⛔ antes de las pruebas no puede usar la familia: la nota lo dice (y el LEEME,
    aunque no haya backtests)."""
    a, b = series_pair(*cointegrated_log_prices(n=600, seed=2))  # 360 en formación < 500
    fam = FdrFamily(ranking_hash=RANKING_HASH, pvalues=(0.01, 0.02, 1.0, 1.0))
    result = run_pair(stub_config(analysis=AnalysisConfig(fdr_family=fam)), StubData([a, b]))
    assert result.analysis.status == PairStatus.INSUFFICIENT_DATA and not result.backtests
    assert result.notes == [FAMILY_NOT_APPLIED_NOTE.format(n_pairs=2, m=4)]
    assert "validación" not in result.notes[0]
    assert result.notes[0] in texto(result)["leeme"]


# --------------------------------------------------------------------------- H33


def test_umbrales_ajustados_con_la_validacion_de_este_par(datos):
    result = run_pair(stub_config(threshold_tuning=registro()), datos)
    (nota,) = result.notes
    assert "de este par" in nota and "K = 20" in nota and "Validación optimista" in nota
    assert "editaron a mano" not in nota
    for bt in result.backtests.values():
        assert nota in bt.warnings
    # El orden de las piernas no importa: la clave del par es la misma.
    invertido = run_pair(stub_config(("BBB", "AAA"), threshold_tuning=registro()), datos)
    assert invertido.notes == [nota]


def test_umbrales_ajustados_con_la_validacion_de_otro_par(datos):
    result = run_pair(stub_config(threshold_tuning=registro("yahoo:KO|yahoo:PEP", "KO/PEP")), datos)
    (nota,) = result.notes
    assert "de KO/PEP (K = 20), no con la de este par" in nota
    assert "compáralos con los valores por defecto" in nota
    assert "editaron a mano" not in nota and "Validación optimista" not in nota


@pytest.mark.parametrize("pair_key", [PAIR_KEY, "yahoo:KO|yahoo:PEP"])
def test_umbrales_editados_a_mano_despues_de_la_rejilla(datos, pair_key):
    editado = run_pair(
        stub_config(threshold_tuning=registro(pair_key, "KO/PEP", edited_after=True)), datos
    )
    assert "y después se editaron a mano" in editado.notes[0]
    # Regla conservadora: si los umbrales ya no son los aplicados, también se dice.
    distinto = run_pair(
        stub_config(
            threshold_tuning=registro(pair_key, "KO/PEP"),
            strategy=StrategyParams(entry_z=2.25),
        ),
        datos,
    )
    assert "y después se editaron a mano" in distinto.notes[0]


def test_seleccion_y_umbrales_suman_las_dos_notas(datos):
    result = run_pair(stub_config(selection_record=SELECTION, threshold_tuning=registro()), datos)
    assert len(result.notes) == 2
    assert result.notes[0] == SELECTION_NOTE.format(n_pairs=91)
    assert "de este par" in result.notes[1]


# --------------------------------------------------------------------------- entrada del motor


def test_segment_input_publico_reproduce_los_backtests_de_run_pair(base):
    """``segment_input`` (y ``backtest_input`` con los precios del tramo) dan la entrada con la
    que ``run_pair`` simuló cada segmento: mismo diario, operaciones y métricas."""
    an = base.analysis
    legs = (base.series["a"], base.series["b"])
    for segment in (Segment.TRAIN, Segment.VALIDATION):
        inp = segment_input(an, an.zscore, segment, legs, DataOrigin.HISTORICAL)
        manual = backtest_input(
            an,
            an.zscore,
            segment_slice(an.exec_prices, an.split, segment),
            legs,
            DataOrigin.HISTORICAL,
            segment=segment,
        )
        assert inp.prices.equals(manual.prices) and inp.z.equals(manual.z)
        assert (inp.beta, inp.half_life, inp.segment) == (manual.beta, manual.half_life, segment)
        assert not inp.close_at_end and inp.recalibration is None
        bt = run_backtest(inp, base.config.strategy, base.config.costs)
        reference = base.backtests[segment]
        assert bt.daily.equals(reference.daily)
        assert bt.trades == reference.trades and bt.metrics == reference.metrics
    assert segment_input(an, an.zscore, Segment.TEST, legs, DataOrigin.HISTORICAL) is not None


def test_segmento_vacio_no_tiene_entrada():
    a, b = series_pair(*cointegrated_log_prices(n=1200, seed=21, lam=0.1, sigma=0.012))
    from mrlab.backtest.split import SplitConfig

    an = analyze_pair(a, b, AnalysisConfig(split=SplitConfig(train=0.8, validation=0.2, test=0.0)))
    assert segment_input(an, an.zscore, Segment.TEST, (a, b), DataOrigin.HISTORICAL) is None


def _sha(content: str) -> str:
    return hashlib.sha256(content.encode("utf-8")).hexdigest()


def test_diario_y_operaciones_con_los_mismos_bytes_que_en_la_fase_3(tmp_path, monkeypatch):
    """Regresión de ``segment_input``: el diario y las operaciones del par de referencia tienen
    los SHA-256 de la fase 3, también con registros de procedencia (solo cambian los avisos)."""
    reference = json.loads(ZIP_FIXTURE.read_text(encoding="utf-8"))["casos"]["con_prueba"]
    expected = {
        name: digest
        for name, digest in reference["archivos"].items()
        if name.endswith((DAILY_FILE, TRADES_FILE))
    }
    result = zip_results(tmp_path / "cache")[True]
    files = export_files(result)
    assert {name: _sha(files[name].decode("utf-8")) for name in expected} == expected

    import referencias_fase3

    con_registros = zip_config().model_copy(
        update={
            "selection_record": SELECTION,
            "threshold_tuning": registro("synthetic:SINT-COI-A|synthetic:SINT-COI-B", "X/Y"),
        }
    )
    monkeypatch.setattr(referencias_fase3, "zip_config", lambda: con_registros)
    con = zip_results(tmp_path / "cache2")[True]
    assert len(con.notes) == 2 and con.config.config_hash == result.config.config_hash
    files = export_files(con)
    assert {name: _sha(files[name].decode("utf-8")) for name in expected} == expected
    assert np.isfinite(con.backtests[Segment.TEST].metrics.net_pnl)
