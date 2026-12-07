"""Configuración de fila, exportación y reproducción del ranking de un universo (fase 4, WP4b;
decisiones H7, H8, H9, H28, H29 y H36; secciones A.5 y A.7 del diseño).

- ``reproduce_fila_con_familia`` (obligatoria): en el universo SINTÉTICO de demostración (semilla
  7; seis series y una serie colineal añadida, ``SINT-UNI-02X`` = 2 × ``SINT-UNI-02``, que fuerza
  un par fuera de la familia), ``run_pair(row_run_config(…))`` reproduce cada fila del ranking.
- Exportación ZIP en el universo pequeño de ``ranking_support``: nunca lee la prueba (byte a
  byte), solo cambia el nombre y ``ranking_config.json`` con otra instantánea, es invariante al
  orden de las series y se reproduce byte a byte desde ``ranking_config.json`` (H29)."""

from __future__ import annotations

import csv
import io
import json
import re
import zipfile
from dataclasses import replace
from datetime import date

import numpy as np
import pandas as pd
import pytest
from conftest import make_series
from ranking_support import START, MemoryData, no_report, small_universe, universe_request

from mrlab.analysis.pair_pipeline import PairStatus
from mrlab.analysis.ranking import (
    COMPONENT_KEYS,
    COMPONENT_LABELS,
    RANKING_ORDER_NOTE,
    REPLAY_OTHER_VERSION_NOTE,
    RESERVED_DURING_NOTE,
    DiscardedRow,
    RankingRequest,
    RankingResult,
    RankingRow,
    ScoreWeights,
    UniverseSeries,
    load_ranking_config,
    rank_universe,
    replay_universe,
    reweight,
    row_run_config,
)
from mrlab.analysis.runner import FAMILY_NOTE, SELECTION_NOTE, run_pair
from mrlab.data.providers.synthetic import generate_universe
from mrlab.domain.errors import ConfigError, DataError
from mrlab.domain.models import DataOrigin, Segment
from mrlab.reporting.export import ZIP_DATE_TIME
from mrlab.reporting.ranking_export import (
    CONFIG_FILE,
    DISCARDED_FILE,
    FAMILY_FILE,
    FILE_ORDER,
    NOT_EVALUATED_FILE,
    RANKING_FILE,
    README_FILE,
    REWEIGHTED_NOTE,
    ranking_export_files,
    ranking_zip_bytes,
    ranking_zip_name,
)
from mrlab.reporting.run_config import SeriesRef, ThresholdTuningRecord
from mrlab.strategy.params import StrategyParams
from mrlab.studies import StudyStore

SYMBOLS = ["KO", "PEP", "XOM", "CVX", "AAPL", "MSFT"]
VERSION = "prueba-wp4b"
#: Causas que solo añade la simulación (``run_pair`` simula a los descartados con permiso para
#: operar; el ranking nunca simula a un descartado).
LATE_CODES = {"COSTES_SUPERAN_BRUTO", "SIMULACION_NO_POSIBLE"}
#: Subconjunto del universo SINTÉTICO de demostración (semilla 7) y la serie colineal añadida.
SINT_SYMBOLS = (
    "SINT-UNI-01",
    "SINT-UNI-02",
    "SINT-UNI-03",
    "SINT-UNI-04",
    "SINT-UNI-06",
    "SINT-UNI-07",
)
COLLINEAR = "SINT-UNI-02X"
BOM = "\ufeff"


@pytest.fixture(autouse=True)
def _version(monkeypatch):
    monkeypatch.setenv("GIT_COMMIT", VERSION)


def _rank(req: RankingRequest, data, studies=None, report=no_report) -> RankingResult:
    with pytest.MonkeyPatch.context() as mp:
        mp.setenv("GIT_COMMIT", VERSION)
        return rank_universe(req, data, studies, report)


def _evaluated(result: RankingResult) -> list[RankingRow | DiscardedRow]:
    return [*result.rows, *result.discarded]


def _zip_entries(content: bytes) -> dict[str, bytes]:
    with zipfile.ZipFile(io.BytesIO(content)) as zf:
        return {info.filename: zf.read(info) for info in zf.infolist()}


# --------------------------------------------------------------------------- universo sintético


def _sint_series() -> dict:
    series = {s.symbol: s for s in generate_universe(7) if s.symbol in SINT_SYMBOLS}
    source = series["SINT-UNI-02"]
    data = source.data.copy()
    data["close"] = data["close"] * 2.0
    asset = source.meta.asset.model_copy(update={"symbol": COLLINEAR})
    series[COLLINEAR] = replace(
        source, data=data, meta=source.meta.model_copy(update={"asset": asset})
    )
    return series


@pytest.fixture(scope="module")
def sint():
    """(resultado, datos) del universo SINTÉTICO con un par colineal."""
    series = _sint_series()
    data = MemoryData(series)
    req = RankingRequest(
        series=[
            UniverseSeries(
                ref=SeriesRef(provider="synthetic", symbol=s, start="2018-01-01", end="2023-12-31")
            )
            for s in series
        ]
    )
    return _rank(req, data), data


def _p_adjusted(analysis) -> float | None:
    if analysis.eg_decision is None or analysis.chosen_direction is None:
        return None
    return analysis.eg_decision.p_adjusted.get(analysis.chosen_direction)


def _codes(causes, *, drop: set[str] = frozenset()) -> list[str]:
    return [c.code for c in causes if c.code not in drop]


def test_obligatoria_reproduce_fila_con_familia(sint):
    """Obligatoria (H9, H28, decisión 7 de la revisión): cada fila clasificada y cada descartada
    dentro de la familia se reproduce con ``run_pair(row_run_config(…, with_family=True))``:
    estado, p ajustado del universo, causas, ``discard_reasons`` y (en las clasificadas) las
    métricas de validación. Las descartadas fuera de la familia (el par colineal) se abren sin
    ``fdr_family`` ni ``selection_record`` y ``run_pair`` da su estado con m = 2. El aviso de
    selección solo sale en las clasificadas; las descartadas dentro de la familia llevan solo la
    nota de la familia.

    En las descartadas se comparan las ``discard_reasons`` sin las causas que solo añade una
    simulación (``COSTES_SUPERAN_BRUTO``, ``SIMULACION_NO_POSIBLE``): ``run_pair`` simula a un par
    con permiso para operar aunque esté descartado, y el ranking no simula a los descartados."""
    result, data = sint
    classified = result.rows
    inside = [d for d in result.discarded if d.in_family]
    outside = [d for d in result.discarded if not d.in_family]
    assert classified and inside and outside, "el universo debe dar los tres tipos de fila"
    assert any(d.status != PairStatus.EVIDENCE for d in inside)
    collinear = {d.pair_key: d for d in outside}
    assert "synthetic:SINT-UNI-02|synthetic:SINT-UNI-02X" in collinear
    k = result.family.n_pairs
    family_note = FAMILY_NOTE.format(n_pairs=k, m=2 * k)
    selection_note = SELECTION_NOTE.format(n_pairs=result.n_pairs)

    for row in classified:
        config = row_run_config(result, row, with_family=True)
        assert config.analysis.fdr_family is not None
        assert config.selection_record is not None
        assert config.selection_record == row.config_parts.selection_record
        assert config.data_origin == DataOrigin.SYNTHETIC
        run = run_pair(config, data)
        an = run.analysis
        assert an.status == row.status == PairStatus.EVIDENCE, row.pair_key
        assert an.chosen_direction == row.direction
        assert _p_adjusted(an) == pytest.approx(row.p_adj_universe, rel=1e-12)
        assert _codes(an.discard_reasons) == _codes(row.discard_reasons)
        metrics = run.backtests[Segment.VALIDATION].metrics
        assert row.validation is not None
        assert metrics.n_trades == row.validation.n_trades
        assert metrics.sharpe == pytest.approx(row.validation.sharpe, rel=1e-12)
        assert metrics.net_pnl == pytest.approx(row.validation.net_pnl, rel=1e-12, abs=1e-12)
        assert run.notes == [selection_note]
        assert run.is_synthetic

    for row in inside:
        config = row_run_config(result, row, with_family=True)
        assert config.analysis.fdr_family is not None and config.selection_record is None
        run = run_pair(config, data)
        an = run.analysis
        assert an.status == row.status, row.pair_key
        assert _p_adjusted(an) == pytest.approx(row.p_adj_universe, rel=1e-12)
        assert [c.model_dump() for c in an.causes] == [c.model_dump() for c in row.causes]
        assert _codes(an.discard_reasons, drop=LATE_CODES) == _codes(row.discard_reasons)
        assert run.notes == [family_note]

    for row in outside:
        assert row.p_adj_universe is None
        config = row_run_config(result, row, with_family=True)
        assert config.analysis.fdr_family is None and config.selection_record is None
        run = run_pair(config, data)
        an = run.analysis
        assert an.status == row.status, row.pair_key
        assert [c.model_dump() for c in an.causes] == [c.model_dump() for c in row.causes]
        assert _codes(an.discard_reasons, drop=LATE_CODES) == _codes(row.discard_reasons)
        assert _p_adjusted(an) == (
            pytest.approx(row.p_adj_pair, rel=1e-12) if row.p_adj_pair is not None else None
        )
        assert run.notes == []

    # Sin la familia (m = 2), el p ajustado es el «del par aislado» de la fila.
    for row in (classified[0], inside[0]):
        run = run_pair(row_run_config(result, row, with_family=False), data)
        assert _p_adjusted(run.analysis) == pytest.approx(row.p_adj_pair, rel=1e-12)


def test_la_familia_cambia_el_estado_frente_a_m_2():
    """Con la familia del universo pequeño, algún par descartado dentro de ella tendría otro
    estado con m = 2: por eso la configuración de la fila lleva ``fdr_family`` y, con ella,
    ``run_pair`` da el estado del ranking."""
    universe = small_universe()
    data = MemoryData(universe)
    result = _rank(universe_request(SYMBOLS), data)
    flipped = []
    for row in result.discarded:
        alone = run_pair(row_run_config(result, row, with_family=False), data).analysis
        if alone.status != row.status:
            flipped.append(row)
            with_family = run_pair(row_run_config(result, row, with_family=True), data).analysis
            assert with_family.status == row.status
    assert flipped, "se esperaba al menos un par cuyo estado depende de la familia"


# --------------------------------------------------------------------------- exportación


@pytest.fixture(scope="module")
def universe():
    return small_universe()


@pytest.fixture(scope="module")
def base(universe) -> RankingResult:
    return _rank(universe_request(SYMBOLS), MemoryData(universe))


@pytest.fixture(scope="module")
def base_zip(base) -> bytes:
    return ranking_zip_bytes(base)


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
    v[10] = -5.0
    v[11] = 0.0
    v[40:] *= 1.8
    return v


def test_zip_determinista_seis_archivos_en_orden(base, base_zip):
    """Seis archivos en orden fijo, fecha 1980-01-01, permisos 0644 y sistema Unix; dos
    exportaciones dan los mismos bytes. Sin prefijo SINTETICO_ con datos de prueba."""
    assert ranking_zip_bytes(base) == base_zip
    with zipfile.ZipFile(io.BytesIO(base_zip)) as zf:
        infos = zf.infolist()
    assert [i.filename for i in infos] == list(FILE_ORDER)
    assert list(FILE_ORDER) == [
        README_FILE,
        RANKING_FILE,
        DISCARDED_FILE,
        FAMILY_FILE,
        NOT_EVALUATED_FILE,
        CONFIG_FILE,
    ]
    for info in infos:
        assert info.date_time == ZIP_DATE_TIME
        assert info.external_attr == 0o644 << 16
        assert info.create_system == 3
        assert info.compress_type == zipfile.ZIP_DEFLATED
    assert ranking_zip_name(base) == f"ranking_{base.config.ranking_hash[:8]}.zip"
    files = _zip_entries(base_zip)
    assert files == ranking_export_files(base)
    ranking_lines = files[RANKING_FILE].decode("utf-8").splitlines()
    assert ranking_lines[0].startswith("tipo_datos,puesto,par,")
    assert len(ranking_lines) == 1 + len(base.rows)
    assert all(line.startswith("HISTORICO,") for line in ranking_lines[1:])
    assert len(files[FAMILY_FILE].decode("utf-8").splitlines()) == 1 + base.family.m
    assert len(files[DISCARDED_FILE].decode("utf-8").splitlines()) == 1 + len(base.discarded)
    readme = files[README_FILE].decode("utf-8")
    assert "SINTÉTICO" not in readme and "Tipo de datos: HISTORICO" in readme
    assert base.family.summary in readme and RANKING_ORDER_NOTE in readme
    assert base.config.ranking_hash not in readme
    assert not any(m.snapshot_id in readme for m in base.config.series_meta if m.snapshot_id)


@pytest.mark.parametrize(
    "change",
    [lambda v: v * 1.3, _jump_and_non_positive],
    ids=["por_1_3", "salto_y_precios_no_positivos"],
)
def test_obligatoria_zip_identico_con_otros_precios_de_prueba(universe, base, base_zip, change):
    """Obligatoria (nunca la prueba): mismas instantáneas y precios distintos SOLO en la prueba →
    el mismo ZIP byte a byte."""
    changed = _with_test_changes(universe, base.config.cut_dates.validation_end, change)
    result = _rank(universe_request(SYMBOLS), MemoryData(changed))
    assert ranking_zip_bytes(result) == base_zip


def test_zip_con_instantanea_nueva_solo_cambia_nombre_y_config(universe, base, base_zip):
    """Con una instantánea nueva (otros identificadores, mismos precios hasta la validación) solo
    cambian el nombre del ZIP y ``ranking_config.json``."""
    changed = _with_test_changes(universe, base.config.cut_dates.validation_end, lambda v: v * 1.3)
    result = _rank(universe_request(SYMBOLS), MemoryData(changed, version="v2"))
    assert ranking_zip_name(result) != ranking_zip_name(base)
    old, new = _zip_entries(base_zip), _zip_entries(ranking_zip_bytes(result))
    assert list(new) == list(old)
    assert [name for name in old if old[name] != new[name]] == [CONFIG_FILE]
    text = re.sub(r"(mem-[a-z0-9]+)-v2", r"\1-v1", new[CONFIG_FILE].decode("utf-8"))
    text = text.replace(result.config.ranking_hash, base.config.ranking_hash)
    assert text == old[CONFIG_FILE].decode("utf-8")


def test_permutar_las_series_no_cambia_el_zip(universe, base_zip):
    result = _rank(universe_request(list(reversed(SYMBOLS))), MemoryData(universe))
    assert ranking_zip_bytes(result) == base_zip


# --------------------------------------------------------------------------- reproducción (H29)


def test_obligatoria_reproduccion_ida_y_vuelta_byte_a_byte(universe, base, base_zip):
    """Obligatoria (H29): exportar → ``replay_universe(ranking_config.json)`` → exportar da el
    mismo ZIP byte a byte (mismas instantáneas y versión del código), sin nota de versión."""
    content = _zip_entries(base_zip)[CONFIG_FILE]
    replayed = replay_universe(content, MemoryData(universe), None, no_report)
    assert ranking_zip_bytes(replayed) == base_zip
    assert replayed.notes == base.notes
    # También desde el objeto ya leído.
    config = load_ranking_config(content)
    assert ranking_zip_bytes(replay_universe(config, MemoryData(universe), None, no_report)) == (
        base_zip
    )


def test_reproduccion_con_otra_version_del_codigo_lo_dice(universe, base, base_zip, monkeypatch):
    """H29: ``code_version`` no está en el hash; si la versión actual es otra, el resultado es
    el mismo y lleva una nota que nombra las dos versiones."""
    content = _zip_entries(base_zip)[CONFIG_FILE]
    monkeypatch.setenv("GIT_COMMIT", "otra-version")
    replayed = replay_universe(content, MemoryData(universe), None, no_report)
    note = REPLAY_OTHER_VERSION_NOTE.format(old=VERSION, new="otra-version")
    assert replayed.notes[-1] == note
    assert replayed.config.ranking_hash == base.config.ranking_hash
    assert replayed.config.code_version == "otra-version"
    assert [r.model_dump() for r in replayed.rows] == [r.model_dump() for r in base.rows]


def _entry_z_changed(raw: dict) -> None:
    raw["strategy"]["entry_z"] += 0.1


def _schema_version_2(raw: dict) -> None:
    raw["schema_version"] = 2


@pytest.mark.parametrize(
    ("edit", "code"),
    [
        (_entry_z_changed, "RANKING_CONFIG_HASH_DISTINTO"),
        (_schema_version_2, "RANKING_CONFIG_VERSION_DESCONOCIDA"),
    ],
    ids=["numero_cambiado", "schema_version_2"],
)
def test_reproduccion_rechaza_un_archivo_cambiado(universe, base_zip, edit, code):
    """H29: un número cambiado → ``RANKING_CONFIG_HASH_DISTINTO``; ``schema_version = 2`` →
    ``RANKING_CONFIG_VERSION_DESCONOCIDA``. No se carga ninguna serie."""
    raw = json.loads(_zip_entries(base_zip)[CONFIG_FILE])
    edit(raw)
    edited = json.dumps(raw, indent=2, sort_keys=True, ensure_ascii=False) + "\n"
    data = MemoryData(universe)
    with pytest.raises(ConfigError) as info:
        replay_universe(edited.encode("utf-8"), data, None, no_report)
    assert info.value.code == code
    assert data.loads == []


def test_reproduccion_con_fechas_de_corte_incoherentes(universe, base_zip):
    """Las fechas de corte del archivo están congeladas: si las series fijadas ya no dan el mismo
    universo (aquí KO empieza 10 sesiones después), ``DIVISION_INCOHERENTE``."""
    content = _zip_entries(base_zip)[CONFIG_FILE]
    shorter = dict(universe)
    ko = universe["KO"]
    shorter["KO"] = ko.with_data(ko.data.iloc[10:])
    with pytest.raises(ConfigError) as info:
        replay_universe(content, MemoryData(shorter), None, no_report)
    assert info.value.code == "DIVISION_INCOHERENTE"
    assert "el universo empieza el" in info.value.message


def test_reproduccion_con_una_serie_que_no_carga_se_detiene(universe, base_zip):
    """H53: en la reproducción, una serie fijada que no se carga detiene el cálculo (el
    ranking normal la manda a ``series_not_loaded`` y sigue): sin ella el universo, la familia
    (m) y el hash serían otros. El error lleva el código del fallo y la lista de series."""
    content = _zip_entries(base_zip)[CONFIG_FILE]
    data = MemoryData(universe, fail={"XOM"})
    with pytest.raises(DataError) as info:
        replay_universe(content, data, None, no_report)
    assert info.value.code == "SIN_DATOS"
    assert "La reproducción del ranking se detuvo: 1 de las" in info.value.message
    assert "«XOM»" in info.value.message
    assert [s["symbol"] for s in info.value.details["series_no_cargadas"]] == ["XOM"]
    # El ranking normal con los mismos datos sigue sin esa serie (H37).
    config = load_ranking_config(content)
    result = _rank(universe_request(SYMBOLS), data)
    assert [s.symbol for s in result.series_not_loaded] == ["XOM"]
    assert config.ranking_hash != result.config.ranking_hash


# --------------------------------------------------------------------------- pesos aplicados


def test_pesos_aplicados_igual_que_recalcular_con_ellos(universe, base, base_zip):
    """Exportar con otros pesos reordena sin recalcular (``reweight``): ``ranking.csv``,
    ``descartes.csv`` y ``ranking_config.json`` son los mismos que con un ranking calculado con
    esos pesos; el nombre del ZIP lleva el hash de los pesos aplicados y el LEEME avisa."""
    weights = ScoreWeights(
        cointegracion=0.05,
        estabilidad=0.05,
        vida_media=0.05,
        calidad_ou=0.05,
        costes=0.05,
        validacion=0.75,
    )
    exported = _zip_entries(ranking_zip_bytes(base, weights))
    recalculated = _rank(universe_request(SYMBOLS, weights=weights), MemoryData(universe))
    again = _zip_entries(ranking_zip_bytes(recalculated))
    for name in (RANKING_FILE, DISCARDED_FILE, FAMILY_FILE, NOT_EVALUATED_FILE, CONFIG_FILE):
        assert exported[name] == again[name], name
    assert ranking_zip_name(base, weights) == ranking_zip_name(recalculated)
    assert ranking_zip_name(base, weights) != ranking_zip_name(base)
    readme = exported[README_FILE].decode("utf-8")
    assert REWEIGHTED_NOTE in readme and "Pesos aplicados en este archivo:" in readme
    assert REWEIGHTED_NOTE not in again[README_FILE].decode("utf-8")
    assert [r.pair_key for r in reweight(base, weights).rows] == [
        r.pair_key for r in recalculated.rows
    ]
    # Con los pesos del cálculo, el mismo ZIP.
    assert ranking_zip_bytes(base, base.weights) == base_zip
    # El ranking_config.json de los pesos aplicados se verifica y se reproduce.
    replayed = replay_universe(exported[CONFIG_FILE], MemoryData(universe), None, no_report)
    assert ranking_zip_bytes(replayed) == ranking_zip_bytes(recalculated)


# --------------------------------------------------------------------------- determinismo


def test_sintetico_prefijo_y_leeme(sint):
    """Con alguna serie SINTÉTICA: prefijo SINTETICO_ en el ZIP y en todos sus archivos, LEEME
    con «SINTÉTICO» y ``tipo_datos`` SINTETICO en cada fila."""
    result, _ = sint
    content = ranking_zip_bytes(result)
    assert ranking_zip_name(result) == f"SINTETICO_ranking_{result.config.ranking_hash[:8]}.zip"
    files = _zip_entries(content)
    assert list(files) == [f"SINTETICO_{name}" for name in FILE_ORDER]
    readme = files[f"SINTETICO_{README_FILE}"].decode("utf-8")
    assert "SINTÉTICO" in readme and "NO son precios históricos" in readme
    assert "Tipo de datos: SINTETICO" in readme
    for name in (RANKING_FILE, DISCARDED_FILE, FAMILY_FILE):
        lines = files[f"SINTETICO_{name}"].decode("utf-8").splitlines()
        assert len(lines) > 1
        assert all(line.startswith("SINTETICO,") for line in lines[1:])
    config = load_ranking_config(files[f"SINTETICO_{CONFIG_FILE}"])
    assert config.data_origin == DataOrigin.SYNTHETIC


def test_leeme_numeros_con_coma_y_alfa_como_nivel_de_decision(base_zip):
    """B10/A10: el LEEME es texto para leer: α y los pesos con coma decimal (0,05; 0,25), y el
    nivel que decide es α (que hace de q); no presenta fdr_q como un «q de la FDR» aparte."""
    readme = _zip_entries(base_zip)[README_FILE].decode("utf-8")
    assert "Nivel de decisión: α = 0,05." in readme
    assert "p ajustado del universo es ≤ 0,05" in readme
    assert "α hace de q de la FDR" in readme
    assert "(informativo)" not in readme
    assert "q de la FDR:" not in readme
    pesos = [
        line
        for line in readme.splitlines()
        if any(line.startswith(f"  - {COMPONENT_LABELS[k]} ({k}): ") for k in COMPONENT_KEYS)
    ]
    assert len(pesos) == 6
    assert all(re.search(r": \d+(,\d+)?$", line) for line in pesos), pesos
    assert not re.search(r"\b0\.\d", readme), "decimal con punto en el LEEME"
    # A8: el LEEME no remite a una sección «§» que el alumno no tiene.
    assert not re.search(r"\(§\d+\)", readme)
    assert "la prueba deja de ser una medida honesta" in readme


def test_csv_neutralizado_y_formato_excel(universe):
    """Un símbolo que empieza por «=» se neutraliza con «'» en los CSV (G103); con
    ``excel_es`` los CSV llevan BOM, «;» y coma decimal."""
    ko = universe["KO"]
    series = {
        "=KO": make_series(ko.data["close"].to_numpy(), symbol="=KO", start=START, provider="test"),
        "PEP": universe["PEP"],
        "AAPL": universe["AAPL"],
    }
    result = _rank(universe_request(["=KO", "PEP", "AAPL"]), MemoryData(series))
    files = ranking_export_files(result)
    seen = 0
    for name in (RANKING_FILE, DISCARDED_FILE, FAMILY_FILE):
        cells = [c for row in csv.reader(io.StringIO(files[name].decode("utf-8"))) for c in row]
        assert not any(c.startswith("=") for c in cells), name
        seen += sum(c in {"'=KO", "'=KO/PEP", "'=KO/AAPL"} for c in cells)
    assert seen > 0
    excel = ranking_export_files(result, excel_es=True)
    for name in (RANKING_FILE, DISCARDED_FILE, FAMILY_FILE, NOT_EVALUATED_FILE):
        text = excel[name].decode("utf-8")
        assert text.startswith(BOM) and text.splitlines()[0].count(";") > 1
    family = excel[FAMILY_FILE].decode("utf-8")
    assert re.search(r";0,\d", family) is not None
    assert "separador «;», coma decimal" in excel[README_FILE].decode("utf-8")
    assert excel[CONFIG_FILE] == files[CONFIG_FILE]


def test_leeme_con_umbrales_de_la_rejilla_nombra_el_par(universe):
    """Con ``threshold_tuning``, el LEEME lleva el aviso de los umbrales elegidos con la
    validación de un par, y lo nombra."""
    cell = {"entry_z": 2.25, "exit_z": 0.25, "stop_z": 3.5}
    tuning = ThresholdTuningRecord.model_validate(
        {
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
    )
    strategy = StrategyParams(entry_z=2.25, exit_z=0.25)
    req = universe_request(
        ["KO", "PEP", "AAPL", "MSFT"], strategy=strategy, threshold_tuning=tuning
    )
    result = _rank(req, MemoryData(universe))
    files = ranking_export_files(result)
    readme = files[README_FILE].decode("utf-8")
    note = next(n for n in result.notes if n.startswith("Umbrales de la rejilla"))
    assert f"- {note}" in readme
    assert "KO/PEP" in note
    config = load_ranking_config(files[CONFIG_FILE])
    assert config.threshold_tuning == tuning
    for row in [*result.rows, *result.discarded]:
        assert row_run_config(result, row, with_family=True).threshold_tuning == tuning


def test_no_evaluados_en_el_zip(universe, tmp_path):
    """Un par reservado (antes o durante el cálculo) y un par con una serie que no se carga van a
    ``no_evaluados.csv`` con su código, su estudio y su nota."""
    data = MemoryData(universe, fail={"MSFT"})
    end = universe["KO"].data.index[900].date().isoformat()

    def ref(symbol):
        return SeriesRef(provider="test", symbol=symbol, start=START, end=end)

    from mrlab.reporting.run_config import PairSpec, RunConfig

    store = StudyStore(tmp_path / "studies")
    created: list[str] = []

    def report(progress: float, message: str) -> None:
        if message.startswith("Paso 1 de 3: par 2 de") and not created:
            study = store.create(
                RunConfig(pair=PairSpec(a=ref("AAPL"), b=ref("PEP"))), data, name="Durante"
            )
            created.append(study.id)

    before = store.create(RunConfig(pair=PairSpec(a=ref("KO"), b=ref("PEP"))), data, name="Antes")
    result = _rank(universe_request(["KO", "PEP", "AAPL", "MSFT"]), data, store, report)
    assert created
    lines = ranking_export_files(result)[NOT_EVALUATED_FILE].decode("utf-8").splitlines()
    assert lines[0] == "tipo_datos,par,serie_a,serie_b,codigo,motivo,estudio,nota"
    body = lines[1:]
    assert len(body) == 2 + 3
    assert body[0].startswith("HISTORICO,AAPL/PEP,AAPL,PEP,PERIODO_DE_PRUEBA_RESERVADO,")
    assert body[0].endswith(f",{created[0]},{RESERVED_DURING_NOTE}")
    assert body[1].startswith("HISTORICO,KO/PEP,KO,PEP,PERIODO_DE_PRUEBA_RESERVADO,")
    assert body[1].endswith(f",{before.id},")
    assert all(",SERIE_NO_CARGADA," in line for line in body[2:])
    assert all("MSFT" in line for line in body[2:])
