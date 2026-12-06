"""Paso 8 del ranking (columna «Prueba» y segunda reserva, H7 y F25), configuración de fila
(H9, H36), pesos aplicados (A.7), lectura de ``ranking_config.json`` (H29) y el fixture del
frontend (fase 4, WP4b).

Usa el universo pequeño de ``ranking_support`` (KO/PEP y XOM/CVX cointegrados, AAPL y MSFT
paseos aleatorios) y estudios creados en ``tmp_path``."""

from __future__ import annotations

import importlib.util
import json
import sys
from pathlib import Path

import pytest
from ranking_support import (
    START,
    MemoryData,
    no_report,
    small_universe,
    universe_request,
)

from mrlab.analysis import ranking
from mrlab.analysis.ranking import (
    RANKING_SCHEMA_VERSION,
    RESERVED_AFTER_ONE,
    RESERVED_DURING_NOTE,
    TEST_COLUMN_CONTAMINATED,
    TEST_COLUMN_EXECUTED,
    TEST_COLUMN_NO_COMMON_TEST,
    TEST_COLUMN_NO_STORE,
    TEST_COLUMN_NONE,
    TEST_COLUMN_PENDING,
    RankingRequest,
    RankingResult,
    ScoreWeights,
    canonical_pair_order,
    combined_score,
    load_ranking_config,
    pair_test_column,
    rank_universe,
    ranking_config_bytes,
    ranking_hash,
    reweight,
    row_family,
    row_run_config,
    verify_ranking_config,
)
from mrlab.domain.errors import ConfigError
from mrlab.domain.models import DataOrigin
from mrlab.reporting.run_config import PairSpec, RunConfig, SeriesRef
from mrlab.stats.cointegration import DIRECTION_ORDER
from mrlab.strategy.params import StrategyParams
from mrlab.studies import StudyStore, _StoredStudy

SYMBOLS = ["KO", "PEP", "XOM", "CVX", "AAPL", "MSFT"]
VERSION = "prueba-wp4b"
SCRIPT = Path(__file__).resolve().parents[3] / "scripts" / "gen_fixture_ranking.py"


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


def _rows(result: RankingResult) -> dict:
    out = {r.pair_key: r for r in result.rows}
    out.update({d.pair_key: d for d in result.discarded})
    return out


def _ref(symbol: str, end: str) -> SeriesRef:
    return SeriesRef(provider="test", symbol=symbol, start=START, end=end)


def _study(store: StudyStore, data, a: str, b: str, end: str, name: str):
    return store.create(RunConfig(pair=PairSpec(a=_ref(a, end), b=_ref(b, end))), data, name=name)


# --------------------------------------------------------------------------- columna «Prueba»


def test_columna_prueba_cuatro_estados(universe, base, tmp_path):
    """H7: con estudios en ``tmp_path``, cada par lleva el estado de su prueba (sin estudio,
    pendiente, ejecutada limpia o contaminada; también la de un estudio eliminado), sin métricas.
    Un estudio cuya prueba se solapa con el rango del ranking deja el par «no evaluado»."""
    data = MemoryData(universe)
    index = universe["KO"].data.index
    last = index[-1].date().isoformat()
    store = StudyStore(tmp_path / "studies")
    pending = _study(store, data, "KO", "PEP", last, "Pendiente")
    executed = _study(store, data, "XOM", "CVX", last, "Limpia")
    store.run_test(executed.id, data)
    contaminated = _study(store, data, "KO", "XOM", last, "Contaminada")
    store.run_test(contaminated.id, data)
    store.update_config(contaminated.id, strategy=StrategyParams(entry_z=2.5))
    deleted = _study(store, data, "MSFT", "PEP", last, "Borrada")
    store.run_test(deleted.id, data)
    store.delete(deleted.id)
    reserved = _study(store, data, "KO", "MSFT", index[900].date().isoformat(), "Reservada")

    result = _rank(universe_request(SYMBOLS), data, studies=store)
    rows = _rows(result)
    test_start, test_end = result.split.test_start, result.split.universe_end
    assert result.split.n_test > 0

    column = rows["test:KO|test:PEP"].test_column
    assert column.state == "pendiente" and column.study_id == pending.id
    assert column.note == TEST_COLUMN_PENDING.format(study="«Pendiente»")
    assert column.study_name == "Pendiente"
    assert column.test_end == test_end and column.test_start <= test_end
    assert column.test_start >= test_start

    column = rows["test:CVX|test:XOM"].test_column
    assert column.state == "ejecutada" and column.study_id == executed.id
    assert column.note == TEST_COLUMN_EXECUTED.format(study="«Limpia»")

    column = rows["test:KO|test:XOM"].test_column
    assert column.state == "contaminada" and column.study_id == contaminated.id
    reason = store.get(contaminated.id).contamination_reason
    assert reason is not None and reason.startswith("Se modificaron parámetros")
    expected = "s" + reason[1:].rstrip(".")
    assert column.note == TEST_COLUMN_CONTAMINATED.format(study="«Contaminada»", reason=expected)
    assert "entry_z" in column.note

    column = rows["test:MSFT|test:PEP"].test_column
    assert column.state == "ejecutada" and column.study_id == deleted.id
    assert column.note == TEST_COLUMN_EXECUTED.format(study="«Borrada» (eliminado)")

    studied = {"test:KO|test:PEP", "test:CVX|test:XOM", "test:KO|test:XOM", "test:MSFT|test:PEP"}
    for key, row in rows.items():
        assert set(ranking.TestColumn.model_fields) == set(row.test_column.model_dump())
        if key not in studied:
            assert row.test_column == ranking.TestColumn(state="sin_estudio", note=TEST_COLUMN_NONE)

    assert "test:KO|test:MSFT" not in rows
    assert [(n.pair_key, n.code, n.study_id, n.note) for n in result.not_evaluated] == [
        ("test:KO|test:MSFT", "PERIODO_DE_PRUEBA_RESERVADO", reserved.id, None)
    ]
    # La columna no interviene en el orden: el mismo orden que sin estudios entre los
    # clasificados comunes (KO/MSFT no se evaluó y cambia m, no el orden relativo).
    keys = [r.pair_key for r in base.rows if r.pair_key in rows]
    assert [r.pair_key for r in result.rows if r.pair_key in keys] == keys


def test_columna_prueba_precedencia_y_sin_prueba_comun(universe, tmp_path):
    """Si un par tiene varios estudios, el estado más grave: contaminada > ejecutada > pendiente.
    Sin prueba común (``test_range`` None) o sin solape, «sin estudio»."""
    data = MemoryData(universe)
    last = universe["KO"].data.index[-1].date().isoformat()
    store = StudyStore(tmp_path / "studies")
    pending = _StoredStudy(_study(store, data, "KO", "PEP", last, "P"), False)
    executed_study = _study(store, data, "XOM", "CVX", last, "E")
    executed = _StoredStudy(store.run_test(executed_study.id, data)[0], False)
    dirty_study = _study(store, data, "KO", "XOM", last, "C")
    store.run_test(dirty_study.id, data)
    dirty = _StoredStudy(
        store.update_config(dirty_study.id, strategy=StrategyParams(entry_z=2.5)), False
    )
    split = pending.study.config.frozen_split
    test_range = (split.test_start, split.test_end)

    assert pair_test_column([pending], test_range).state == "pendiente"
    assert pair_test_column([pending, executed], test_range).state == "ejecutada"
    assert pair_test_column([executed, pending, dirty], test_range).state == "contaminada"
    assert pair_test_column([], test_range) == ranking.TestColumn(
        state="sin_estudio", note=TEST_COLUMN_NONE
    )
    assert pair_test_column([pending, executed], None) == ranking.TestColumn(
        state="sin_estudio", note=TEST_COLUMN_NO_COMMON_TEST
    )
    before = (split.train_start, split.train_end)
    assert pair_test_column([pending, executed, dirty], before).state == "sin_estudio"
    # Un estudio pendiente eliminado ya no reserva nada.
    assert pair_test_column([pending._replace(deleted=True)], test_range).state == "sin_estudio"


def test_sin_registro_de_estudios(base):
    """Sin registro de estudios (``studies`` None), todas las filas dicen que la prueba sigue sin
    usar en este ranking."""
    for row in [*base.rows, *base.discarded]:
        assert row.test_column == ranking.TestColumn(state="sin_estudio", note=TEST_COLUMN_NO_STORE)


# --------------------------------------------------------------------------- segunda reserva


def test_reserva_durante_el_calculo(universe, base, tmp_path):
    """F25: un estudio creado desde el callback ``report`` a mitad de la pasada 1 (paso 3), cuya
    prueba se solapa con el rango del ranking, deja ese par en «no evaluado» con la nota
    «reservado durante el cálculo» y en ``family.reserved_after`` (sigue contando en m), sin su
    fila ni su validación en el resultado. Los demás clasificados se numeran de nuevo."""
    data = MemoryData(universe)
    store = StudyStore(tmp_path / "studies")
    end = universe["KO"].data.index[900].date().isoformat()
    created = []
    messages = []

    def report(progress: float, message: str) -> None:
        messages.append(message)
        if message.startswith("Paso 1 de 3: par 8 de") and not created:
            created.append(_study(store, data, "KO", "PEP", end, "Durante el cálculo"))

    result = _rank(universe_request(SYMBOLS), data, studies=store, report=report)
    assert created, "el callback no llegó a la mitad de la pasada 1"
    study = created[0]
    key = "test:KO|test:PEP"
    before = _rows(base)[key]
    assert before in base.rows and before.validation is not None

    assert key not in _rows(result)
    entry = next(n for n in result.not_evaluated if n.pair_key == key)
    assert entry.code == "PERIODO_DE_PRUEBA_RESERVADO" and entry.study_id == study.id
    assert entry.note == RESERVED_DURING_NOTE
    assert "«Durante el cálculo»" in entry.message
    assert [(r.pair_key, r.study_id) for r in result.family.reserved_after] == [(key, study.id)]
    assert result.family.summary == f"{base.family.summary} {RESERVED_AFTER_ONE}"
    # La familia no se recalcula: m y los p ajustados de los demás pares no cambian.
    assert result.family.m == base.family.m
    assert result.family_tests == base.family_tests
    assert key not in {e.pair_key for e in result.family.excluded}
    # Sin su validación: ningún número de su simulación queda en el resultado.
    text = json.dumps(result.model_dump(mode="json"))
    assert repr(before.validation.sharpe) not in text
    assert repr(before.validation.net_pnl) not in text
    # Los demás clasificados, en el mismo orden y numerados de 1 en adelante.
    remaining = [r for r in base.rows if r.pair_key != key]
    assert [r.pair_key for r in result.rows] == [r.pair_key for r in remaining]
    assert [r.rank for r in result.rows] == list(range(1, len(remaining) + 1))
    for row in result.rows:
        record = row.config_parts.selection_record
        assert record is not None and record.rank == row.rank
        assert record.n_pairs == base.n_pairs
    assert [d.pair_key for d in result.discarded] == [d.pair_key for d in base.discarded]


def test_orden_canonico_de_los_pares(base):
    """Orden canónico de los pares (el de ``no_evaluados``): series por (proveedor, símbolo)."""
    order = canonical_pair_order(base.config)
    assert len(order) == base.n_pairs == 15
    assert list(order)[:3] == ["test:AAPL|test:CVX", "test:AAPL|test:KO", "test:AAPL|test:MSFT"]
    assert sorted(order.values()) == list(range(15))


# --------------------------------------------------------------------------- configuración de fila


def test_row_family_y_row_run_config(base):
    """H9: la familia de una fila son los p sin ajustar de ``family_tests`` con su par delante;
    el ``RunConfig`` de la fila no lleva la prueba, ni versión, ni hash, ni semillas."""
    row = base.rows[0]
    family = row_family(base, row)
    assert family is not None and family.ranking_hash == base.config.ranking_hash
    assert len(family.pvalues) == base.family.m
    own = {t.direction: t.p_raw for t in base.family_tests if t.pair_key == row.pair_key}
    assert family.pvalues[:2] == (own[DIRECTION_ORDER[0]], own[DIRECTION_ORDER[1]])
    assert sorted(family.pvalues) == sorted(t.p_raw for t in base.family_tests)

    config = row_run_config(base, row, with_family=True)
    assert config.analysis.fdr_family == family
    assert config.pair == row.config_parts.pair
    assert config.frozen_split == row.config_parts.frozen_split
    assert config.selection_record == row.config_parts.selection_record
    assert config.strategy == base.config.strategy and config.costs == base.config.costs
    assert config.include_test is False and config.data_origin == DataOrigin.HISTORICAL
    assert config.code_version is None and config.config_hash is None
    assert config.threshold_tuning is None
    assert [m.symbol for m in config.series] == [
        row.config_parts.pair.a.symbol,
        row.config_parts.pair.b.symbol,
    ]
    plain = row_run_config(base, row, with_family=False)
    assert plain.analysis.fdr_family is None
    assert plain.model_dump(exclude={"analysis"}) == config.model_dump(exclude={"analysis"})


def test_sin_familia_con_un_solo_par(universe):
    """Con un universo de dos series (un par), m = 2 es su familia propia: ``fdr_family`` no se
    añade (``FdrFamily`` exige al menos dos pares)."""
    result = _rank(universe_request(["KO", "PEP"]), MemoryData(universe))
    row = [*result.rows, *result.discarded][0]
    assert row.in_family and result.family.n_pairs == 1
    assert row_family(result, row) is None
    assert row_run_config(result, row, with_family=True).analysis.fdr_family is None


# --------------------------------------------------------------------------- pesos aplicados


def test_reponderar_sin_recalcular(base):
    """A.7: otros pesos reordenan con los mismos componentes; ``config.weights`` y el hash pasan a
    ser los aplicados (y los ``selection_record``); ``weights`` sigue siendo el del cálculo."""
    assert reweight(base, ScoreWeights(**base.weights.as_dict())) is base
    weights = ScoreWeights(
        cointegracion=0.05,
        estabilidad=0.05,
        vida_media=0.05,
        calidad_ou=0.05,
        costes=0.05,
        validacion=0.75,
    )
    out = reweight(base, weights)
    assert out.weights == base.weights and out.config.weights == weights
    assert out.config.ranking_hash == ranking_hash(out.config) != base.config.ranking_hash
    assert sorted(r.pair_key for r in out.rows) == sorted(r.pair_key for r in base.rows)
    for row in out.rows:
        assert row.score == combined_score(row.components, weights)
        record = row.config_parts.selection_record
        assert record.ranking_hash == out.config.ranking_hash and record.rank == row.rank
    assert [r.rank for r in out.rows] == list(range(1, len(out.rows) + 1))
    scores = [r.score for r in out.rows]
    assert scores == sorted(scores, reverse=True)
    assert out.discarded == base.discarded and out.family == base.family
    # El resultado original no cambia.
    assert base.rows[0].config_parts.selection_record.ranking_hash == base.config.ranking_hash


# --------------------------------------------------------------------------- ranking_config.json


def test_ranking_config_ida_y_vuelta(base):
    content = ranking_config_bytes(base.config)
    assert content.endswith(b"}\n") and b"\r" not in content
    raw = json.loads(content)
    assert list(raw) == sorted(raw)
    assert "threshold_tuning" not in raw
    assert raw["ranking_hash"] == base.config.ranking_hash
    assert raw["code_version"] == VERSION
    assert load_ranking_config(content) == base.config
    assert load_ranking_config(content.decode("utf-8")) == base.config
    assert load_ranking_config(b"\xef\xbb\xbf" + content) == base.config
    assert load_ranking_config(raw) == base.config
    assert verify_ranking_config(base.config) is base.config
    # code_version y series_meta no están en la identidad.
    raw["code_version"] = "otra"
    raw["series_meta"] = []
    assert load_ranking_config(raw).ranking_hash == base.config.ranking_hash


def _config_error(content) -> ConfigError:
    with pytest.raises(ConfigError) as info:
        load_ranking_config(content)
    return info.value


def test_ranking_config_hash_distinto(base):
    """H29: un número cambiado (o el hash quitado) → ``RANKING_CONFIG_HASH_DISTINTO``."""
    raw = json.loads(ranking_config_bytes(base.config))
    raw["costs"]["commission_bps"] = raw["costs"]["commission_bps"] + 1
    error = _config_error(raw)
    assert error.code == "RANKING_CONFIG_HASH_DISTINTO"
    assert error.message.startswith("El archivo se modificó después de exportarlo")
    assert error.details["guardado"] == base.config.ranking_hash
    assert error.details["calculado"] != base.config.ranking_hash
    raw = json.loads(ranking_config_bytes(base.config))
    del raw["ranking_hash"]
    assert _config_error(raw).code == "RANKING_CONFIG_HASH_DISTINTO"
    raw = json.loads(ranking_config_bytes(base.config))
    raw["series"] = list(reversed(raw["series"]))  # el orden de las series no cuenta
    assert load_ranking_config(raw).ranking_hash == base.config.ranking_hash


@pytest.mark.parametrize("version", [2, 0, "1", True, None])
def test_ranking_config_version_desconocida(base, version):
    """``schema_version`` distinto de 1 → ``RANKING_CONFIG_VERSION_DESCONOCIDA``, antes de mirar
    el resto (un esquema futuro puede tener otra forma)."""
    error = _config_error({"schema_version": version, "otro": "formato"})
    assert error.code == "RANKING_CONFIG_VERSION_DESCONOCIDA"
    assert error.details == {"schema_version": version, "soportada": RANKING_SCHEMA_VERSION}


@pytest.mark.parametrize(
    "content",
    [b"{no es json", b"\xff\xfe", b"[1, 2]"],
    ids=["json_roto", "no_utf8", "no_objeto"],
)
def test_ranking_config_invalido(content):
    assert _config_error(content).code == "RANKING_CONFIG_INVALIDO"


def test_ranking_config_campos_desconocidos_o_mal_tipados(base):
    raw = json.loads(ranking_config_bytes(base.config))
    raw["extra"] = 1
    error = _config_error(raw)
    assert error.code == "RANKING_CONFIG_INVALIDO" and error.details["campos"] == ["extra"]
    raw = json.loads(ranking_config_bytes(base.config))
    raw["cut_dates"]["train_end"] = "no es una fecha"
    error = _config_error(raw)
    assert error.code == "RANKING_CONFIG_INVALIDO" and error.details["errores"]


# --------------------------------------------------------------------------- fixture del frontend


def _script():
    spec = importlib.util.spec_from_file_location("gen_fixture_ranking", SCRIPT)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules.setdefault(spec.name, module)
    spec.loader.exec_module(sys.modules[spec.name])
    return sys.modules[spec.name]


def test_fixture_ranking_al_dia(capsys):
    """El fixture ``ranking.json`` del frontend coincide con el que genera el script (falla si
    alguien cambia ``row_run_config`` sin regenerarlo) y tiene los cuatro tipos de fila."""
    script = _script()
    content = script.build_fixture()
    stored = json.loads(script.DEFAULT_OUTPUT.read_text(encoding="utf-8"))
    assert stored == json.loads(script.fixture_text(content))
    assert script.main(["--check"]) == 0
    assert "está al día" in capsys.readouterr().out
    kinds = [e["tipo"] for e in stored["esperados"]]
    assert kinds == [
        "clasificada",
        "clasificada",
        "descartada_en_familia",
        "descartada_fuera_de_familia",
    ]
    result = RankingResult.model_validate(stored["resultado"])
    assert result.synthetic and "SINTÉTICOS" in stored["descripcion"]
    for entry in stored["esperados"]:
        config = RunConfig.model_validate(entry["run_config"])
        assert config.data_origin == DataOrigin.SYNTHETIC
        outside = entry["tipo"] == "descartada_fuera_de_familia"
        assert (config.analysis.fdr_family is None) == outside
        assert (config.selection_record is not None) == (entry["tipo"] == "clasificada")
