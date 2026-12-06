"""run_config.json: JSON canónico, hash de la configuración, versión del código, guardar y cargar."""

from __future__ import annotations

import hashlib
import json
import re
import subprocess
from datetime import UTC, date, datetime
from pathlib import Path

import pytest

from mrlab.analysis.pair_pipeline import AnalysisConfig, FdrFamily
from mrlab.domain.errors import ConfigError
from mrlab.reporting import run_config as rc
from mrlab.reporting.run_config import (
    PairSpec,
    RunConfig,
    SelectionRecord,
    SeriesRef,
    ThresholdTuningRecord,
    canonical_json,
    config_hash,
    config_pair_key,
    git_version,
    load_run_config,
    pair_label,
    parse_run_config,
    run_config_bytes,
    save_run_config,
)
from mrlab.strategy.params import BetaRecalibration, StrategyParams, min_recalibration_window


def make_config(**updates) -> RunConfig:
    pair = PairSpec(
        a=SeriesRef(provider="csv", symbol="KO", start="2015-01-02", end="2020-12-31"),
        b=SeriesRef(provider="csv", symbol="PEP", start="2015-01-02", end="2020-12-31"),
    )
    return RunConfig(pair=pair, **updates)


# --------------------------------------------------------------------------- JSON canónico


def test_canonical_json_sorts_keys_and_is_compact():
    assert canonical_json({"b": 1, "a": [1, 2], "c": {"z": 0, "y": None}}) == (
        '{"a":[1,2],"b":1,"c":{"y":null,"z":0}}'
    )


def test_canonical_json_keeps_unicode_and_uses_repr_for_floats():
    text = canonical_json({"nombre": "Señal", "x": 0.1, "y": 1e-10, "z": 1 / 3})
    assert "Señal" in text
    assert '"x":0.1' in text and '"y":1e-10' in text and f'"z":{1 / 3!r}' in text


def test_canonical_json_serializes_dates_and_models():
    stamp = datetime(2026, 10, 10, 11, 30, tzinfo=UTC)
    text = canonical_json({"d": date(2020, 1, 31), "t": stamp})
    assert '"d":"2020-01-31"' in text and '"t":"2026-10-10T11:30:00+00:00"' in text
    model = SeriesRef(provider="csv", symbol="KO")
    assert canonical_json(model) == canonical_json(model.model_dump(mode="json"))


def test_canonical_json_rejects_nan():
    with pytest.raises(ConfigError) as info:
        canonical_json({"x": float("nan")})
    assert info.value.code == "RUN_CONFIG_NO_SERIALIZABLE"


# --------------------------------------------------------------------------- hash


def test_config_hash_is_sha256_hex_and_stable():
    h = config_hash(make_config())
    assert len(h) == 64 and int(h, 16) >= 0
    assert config_hash(make_config()) == h


def test_config_hash_ignores_hash_and_code_version():
    base = make_config()
    other = base.model_copy(update={"config_hash": "x" * 64, "code_version": "abc-dirty"})
    assert config_hash(other) == config_hash(base)


def test_config_hash_changes_with_any_parameter():
    base = config_hash(make_config())
    assert config_hash(make_config(strategy=StrategyParams(entry_z=2.5))) != base
    assert config_hash(make_config(analysis=AnalysisConfig(alpha_level=0.01))) != base
    assert config_hash(make_config(seeds={"sintetico": 7})) != base


# --------------------------------------------------------------------------- versión del código


def test_git_version_prefers_environment(monkeypatch):
    monkeypatch.setenv("GIT_COMMIT", "  abc123  ")
    assert git_version() == "abc123"


def test_git_version_marks_dirty_tree(monkeypatch):
    monkeypatch.delenv("GIT_COMMIT", raising=False)
    answers = {"rev-parse": "deadbeef", "status": " M archivo.py"}
    monkeypatch.setattr(rc, "_git", lambda *args: answers[args[0]])
    assert git_version() == "deadbeef-dirty"
    answers["status"] = ""
    assert git_version() == "deadbeef"


@pytest.mark.parametrize(
    "exc",
    [
        FileNotFoundError("git"),
        subprocess.CalledProcessError(128, "git"),
        subprocess.TimeoutExpired("git", 5),
    ],
)
def test_git_version_never_raises(monkeypatch, exc):
    monkeypatch.delenv("GIT_COMMIT", raising=False)

    def broken(*args, **kwargs):
        raise exc

    monkeypatch.setattr(subprocess, "run", broken)
    assert git_version() == "desconocido"


def test_git_version_in_this_repository(monkeypatch):
    monkeypatch.delenv("GIT_COMMIT", raising=False)
    version = git_version()
    assert version == "desconocido" or re.fullmatch(r"[0-9a-f]{40,64}(-dirty)?", version)


# --------------------------------------------------------------------------- guardar y cargar


def test_save_writes_readable_sorted_json_with_hash(tmp_path):
    cfg = make_config(code_version="abc")
    path = save_run_config(cfg, tmp_path / "sub" / "run_config.json")
    raw_bytes = path.read_bytes()
    assert raw_bytes.endswith(b"\n") and b"\r\n" not in raw_bytes
    text = raw_bytes.decode("utf-8")
    assert text.startswith('{\n  "analysis": {')  # indentado y con claves ordenadas
    data = json.loads(text)
    assert list(data) == sorted(data)
    assert data["config_hash"] == config_hash(cfg)
    assert data["code_version"] == "abc"


def test_save_and_load_roundtrip(tmp_path):
    cfg = make_config(seeds={"sintetico": 7})
    loaded = load_run_config(save_run_config(cfg, tmp_path / "run_config.json"))
    assert loaded == cfg.model_copy(update={"config_hash": config_hash(cfg)})


def test_load_rejects_edited_file(tmp_path):
    path = save_run_config(make_config(), tmp_path / "run_config.json")
    data = json.loads(path.read_text(encoding="utf-8"))
    data["costs"]["commission_bps"] = 0.0
    path.write_text(json.dumps(data), encoding="utf-8")
    with pytest.raises(ConfigError) as info:
        load_run_config(path)
    assert info.value.code == "RUN_CONFIG_HASH_DISTINTO"
    assert "se modificó" in info.value.message


def test_load_accepts_hand_written_config_without_hash(tmp_path):
    cfg = make_config()
    path = tmp_path / "run_config.json"
    path.write_text(cfg.model_dump_json(exclude={"config_hash"}), encoding="utf-8")
    loaded = load_run_config(path)
    assert loaded.config_hash == config_hash(cfg)


@pytest.mark.parametrize(
    ("content", "code"),
    [
        ("{no es json", "RUN_CONFIG_INVALIDO"),
        ("[1, 2]", "RUN_CONFIG_INVALIDO"),
        ('{"pair": 3}', "RUN_CONFIG_INVALIDO"),
        ('{"schema_version": 99}', "RUN_CONFIG_VERSION"),
    ],
)
def test_load_reports_invalid_files(tmp_path, content, code):
    path = tmp_path / "run_config.json"
    path.write_text(content, encoding="utf-8")
    with pytest.raises(ConfigError) as info:
        load_run_config(path)
    assert info.value.code == code


def test_load_missing_file(tmp_path):
    with pytest.raises(ConfigError) as info:
        load_run_config(tmp_path / "no_existe.json")
    assert info.value.code == "RUN_CONFIG_NO_ENCONTRADO"


# --------------------------------------------------------------------------- prueba y su historial


def _meta(symbol: str, retrieved_at: datetime | None):
    from mrlab.domain.models import AssetClass, AssetInfo, PriceType, SeriesMeta

    asset = AssetInfo(
        symbol=symbol, name=symbol, asset_class=AssetClass.EQUITY, currency="USD", provider="csv"
    )
    return SeriesMeta(
        asset=asset,
        price_type=PriceType.ADJUSTED_CLOSE,
        snapshot_id=f"csv_{symbol}_1d_abc",
        retrieved_at=retrieved_at,
    )


def test_include_test_is_part_of_the_hash():
    base = make_config()
    assert base.include_test is False
    assert config_hash(base.model_copy(update={"include_test": True})) != config_hash(base)


def test_config_hash_ignores_volatile_series_metadata_and_test_history():
    # Hallazgo: el hash dependía de ``series[].retrieved_at`` (hora de registro del CSV).
    early = make_config(series=[_meta("KO", datetime(2026, 10, 10, 18, 53, 28, tzinfo=UTC))])
    late = make_config(series=[_meta("KO", datetime(2026, 10, 11, 9, 0, 0, tzinfo=UTC))])
    assert config_hash(early) == config_hash(late) == config_hash(make_config())
    with_history = make_config(test_history=["a" * 64, "b" * 64])
    assert config_hash(with_history) == config_hash(make_config())


def test_include_test_and_history_survive_save_and_load(tmp_path):
    cfg = make_config(include_test=True, test_history=["c" * 64])
    loaded = load_run_config(save_run_config(cfg, tmp_path / "run_config.json"))
    assert loaded.include_test is True and loaded.test_history == ["c" * 64]
    assert loaded.config_hash == config_hash(cfg)


def test_new_files_use_the_current_schema_version(tmp_path):
    data = json.loads(save_run_config(make_config(), tmp_path / "rc.json").read_text("utf-8"))
    assert data["schema_version"] == rc.SCHEMA_VERSION == 2
    assert data["include_test"] is False and data["test_history"] == []


# --------------------------------------------------------------------------- archivos de la versión 1


def _legacy_v1_file(tmp_path, **updates):
    """run_config.json como lo escribía la versión 1: sin include_test ni test_history, y con
    un hash que incluía ``series`` (con su ``retrieved_at``)."""
    import hashlib

    cfg = make_config(series=[_meta("KO", datetime(2026, 10, 10, 18, 53, 28, tzinfo=UTC))])
    raw = cfg.model_dump(mode="json", exclude={"include_test", "test_history"})
    raw["schema_version"] = 1
    raw.update(updates)
    payload = {k: v for k, v in raw.items() if k not in {"config_hash", "code_version"}}
    raw["config_hash"] = hashlib.sha256(canonical_json(payload).encode("utf-8")).hexdigest()
    path = tmp_path / "run_config.json"
    path.write_text(json.dumps(raw, indent=2), encoding="utf-8")
    return path, raw


def test_version_1_files_are_verified_and_upgraded(tmp_path):
    path, _ = _legacy_v1_file(tmp_path)
    loaded = load_run_config(path)
    assert loaded.schema_version == rc.SCHEMA_VERSION
    assert loaded.include_test is False and loaded.test_history == []
    assert loaded.config_hash == config_hash(loaded)
    resaved = load_run_config(save_run_config(loaded, tmp_path / "otra" / "run_config.json"))
    assert resaved == loaded


def test_edited_version_1_file_is_still_rejected(tmp_path):
    path, raw = _legacy_v1_file(tmp_path)
    raw["strategy"]["entry_z"] = 1.5
    path.write_text(json.dumps(raw), encoding="utf-8")
    with pytest.raises(ConfigError) as info:
        load_run_config(path)
    assert info.value.code == "RUN_CONFIG_HASH_DISTINTO"


# --------------------------------------------------------------------------- mensajes en español


def _write(tmp_path, mutate) -> object:
    raw = make_config().model_dump(mode="json", exclude={"config_hash"})
    mutate(raw)
    path = tmp_path / "run_config.json"
    path.write_text(json.dumps(raw), encoding="utf-8")
    return path


@pytest.mark.parametrize(
    ("mutate", "field", "fragment", "received"),
    [
        (lambda r: r["strategy"].update(entry_z="dos"), "strategy.entry_z", "un número", "dos"),
        (
            lambda r: r["strategy"].update(cooldown_bars=-1),
            "strategy.cooldown_bars",
            "mayor o igual que 0",
            "-1",
        ),
        (
            lambda r: r["strategy"].update(zscore_mode="raro"),
            "strategy.zscore_mode",
            "uno de estos valores",
            "raro",
        ),
        (
            lambda r: r["strategy"].update(allow_short="quizá"),
            "strategy.allow_short",
            "true o false",
            "quizá",
        ),
        (lambda r: r["costs"].update(day_count=365.5), "costs.day_count", "entero", "365.5"),
        (lambda r: r["pair"]["a"].pop("symbol"), "pair.a.symbol", "falta", None),
        (lambda r: r.update(seeds={"X": "siete"}), "seeds.X", "entero", "siete"),
    ],
)
def test_invalid_fields_are_reported_in_spanish_with_path_and_value(
    tmp_path, mutate, field, fragment, received
):
    with pytest.raises(ConfigError) as info:
        load_run_config(_write(tmp_path, mutate))
    err = info.value
    assert err.code == "RUN_CONFIG_INVALIDO"
    assert f"«{field}»" in err.message and fragment in err.message
    if received is not None:
        assert f"recibido: {received}" in err.message
    english = ("Input should", "Field required", "valid number", "unable to parse")
    assert not any(text in err.message for text in english)
    (problem, *_) = err.details["errores"]
    assert problem["campo"] == field


def test_inconsistent_parameters_in_a_file_keep_their_code_and_name_the_file(tmp_path):
    path = _write(tmp_path, lambda r: r["costs"].update(day_count=0))
    with pytest.raises(ConfigError) as info:
        load_run_config(path)
    assert info.value.code == "COSTES_INVALIDOS"
    assert "run_config.json" in info.value.message and "costs.day_count" in info.value.message

    path = _write(tmp_path, lambda r: r["strategy"].update(entry_z=5.0))
    with pytest.raises(ConfigError) as info:
        load_run_config(path)
    assert info.value.code == "UMBRALES_INCONSISTENTES"
    assert "run_config.json" in info.value.message


# --------------------------------------------------------------------------- fase 4 (H10)

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures"
FRONTEND_TABS = Path(__file__).resolve().parents[4] / "frontend" / "src" / "tabs"
#: run_config.json v2 de la fase 3, copiados de los fixtures del frontend (con su hash).
PHASE3_RUN_CONFIGS = {
    "run_config_fase3_estudio.json": (
        "41ed5f9f440989d2c109de92394a967a127d9b17005203088ee7a6cff6a3ec63",
        "Backtest/fixtures/estudio.json",
    ),
    "run_config_fase3_analisis_cointegrado.json": (
        "04c1aa193e731d65c4547413fedf174d0c32ddc43eaa73b6bf71ddb3f0275317",
        "Cointegracion/fixtures/analisis-cointegrado.json",
    ),
}
NEW_KEYS = ("fdr_family", "beta_recalibration", "threshold_tuning", "selection_record")
HASH_A = "a" * 64
HASH_B = "b" * 64


def _cell(entry: float = 2.25, exit_: float = 0.25, stop: float = 3.5) -> dict:
    return {"entry_z": entry, "exit_z": exit_, "stop_z": stop}


def make_tuning(**updates) -> ThresholdTuningRecord:
    data = {
        "k_evaluated": 20,
        "entry_values": [1.5, 1.75, 2.0, 2.25, 2.5],
        "exit_values": [0.0, 0.25, 0.5, 0.75],
        "stop_values": None,
        "chosen": _cell(),
        "previous": _cell(2.0, 0.5, 3.5),
        "evaluated_config_hash": HASH_A,
        "pair_key": "yahoo:KO|yahoo:PEP",
        "pair_label": "KO/PEP",
        "applied": _cell(),
        "edited_after": False,
    }
    return ThresholdTuningRecord.model_validate({**data, **updates})


def make_family(n_pairs: int = 3, ranking_hash: str = HASH_B) -> FdrFamily:
    pvalues = tuple(round(0.001 + 0.05 * i, 6) for i in range(2 * n_pairs))
    return FdrFamily(ranking_hash=ranking_hash, pvalues=pvalues)


def _phase3_identity(cfg: RunConfig) -> str:
    """Hash con la definición de la fase 3 (todos los campos de entonces, sin los nuevos)."""
    old_excluded = {"config_hash", "code_version", "series", "test_history"}
    dump = cfg.model_dump(
        mode="json", exclude=old_excluded | {"threshold_tuning", "selection_record"}
    )
    del dump["analysis"]["fdr_family"], dump["strategy"]["beta_recalibration"]
    return hashlib.sha256(canonical_json(dump).encode("utf-8")).hexdigest()


@pytest.mark.parametrize("name", list(PHASE3_RUN_CONFIGS))
def test_run_config_de_la_fase_3_verifica_con_el_mismo_hash_y_los_mismos_bytes(name, tmp_path):
    """Un run_config.json v2 exportado en la fase 3 se carga sin migrar nada (H10): mismo hash,
    mismos bytes al volver a escribirlo y sin los campos nuevos."""
    expected, frontend = PHASE3_RUN_CONFIGS[name]
    content = (FIXTURES / name).read_bytes()
    cfg = parse_run_config(content, name)
    assert cfg.schema_version == rc.SCHEMA_VERSION == 2
    assert cfg.config_hash == expected == config_hash(cfg) == _phase3_identity(cfg)
    assert run_config_bytes(cfg) == content
    assert not any(f'"{key}"' in content.decode("utf-8") for key in NEW_KEYS)
    assert cfg.analysis.fdr_family is None and cfg.strategy.beta_recalibration is None
    assert cfg.threshold_tuning is None and cfg.selection_record is None
    # También desde el disco y al guardarlo de nuevo.
    path = tmp_path / name
    path.write_bytes(content)
    loaded = load_run_config(path)
    assert loaded.config_hash == expected
    assert save_run_config(loaded, tmp_path / "otra" / name).read_bytes() == content
    # El fixture es el mismo que el del frontend (si el frontend está en el repositorio).
    source = FRONTEND_TABS / frontend
    if source.is_file():
        raw = json.loads(source.read_text(encoding="utf-8"))
        raw = raw.get("config") or raw["study"]["config"]
        assert config_hash(RunConfig.model_validate(raw)) == expected


def test_campos_nuevos_nulos_no_cambian_hash_ni_bytes():
    """Con los campos de la fase 4 en None, la identidad es la de la fase 3."""
    base = make_config()
    explicit = make_config(
        analysis=AnalysisConfig(fdr_family=None),
        strategy=StrategyParams(beta_recalibration=None),
        threshold_tuning=None,
        selection_record=None,
    )
    assert config_hash(explicit) == config_hash(base) == _phase3_identity(base)
    text = rc.run_config_bytes(explicit).decode("utf-8")
    assert not any(f'"{key}"' in text for key in NEW_KEYS)
    assert rc.run_config_bytes(explicit) == rc.run_config_bytes(base)
    # El JSON de la API sí los lleva (con null): solo el hash y run_config.json los omiten.
    assert explicit.model_dump(mode="json")["strategy"]["beta_recalibration"] is None


def test_regla_h10_los_campos_omitidos_valen_none_por_defecto():
    """Los campos de HASH_OMIT_IF_NONE y los de procedencia no pueden cambiar su valor por
    defecto (None): si lo hicieran, cambiaría el hash de todas las configuraciones."""
    assert rc.HASH_OMIT_IF_NONE == {"analysis.fdr_family", "strategy.beta_recalibration"}
    models = {"analysis": AnalysisConfig, "strategy": StrategyParams}
    for path in rc.HASH_OMIT_IF_NONE:
        section, name = path.split(".")
        assert models[section].model_fields[name].default is None, path
    assert rc.PROVENANCE_FIELDS == {"threshold_tuning", "selection_record"}
    assert rc.PROVENANCE_FIELDS <= rc.HASH_EXCLUDED
    for name in rc.PROVENANCE_FIELDS:
        assert RunConfig.model_fields[name].default is None, name


@pytest.mark.parametrize(
    "updates",
    [
        {"strategy": StrategyParams(beta_recalibration=BetaRecalibration())},
        {"strategy": StrategyParams(beta_recalibration=BetaRecalibration(window=504, every=63))},
        {"analysis": AnalysisConfig(fdr_family=make_family())},
    ],
)
def test_beta_recalibration_o_fdr_family_no_nulos_cambian_el_hash(updates, tmp_path):
    base = make_config()
    cfg = make_config(**updates)
    assert config_hash(cfg) != config_hash(base)
    # Viajan en run_config.json y se recuperan con el mismo hash.
    path = save_run_config(cfg, tmp_path / "run_config.json")
    loaded = load_run_config(path)
    assert loaded.config_hash == config_hash(cfg)
    assert loaded.strategy == cfg.strategy and loaded.analysis == cfg.analysis


def test_valores_distintos_de_los_campos_nuevos_dan_hashes_distintos():
    hashes = {
        config_hash(make_config(strategy=StrategyParams(beta_recalibration=BetaRecalibration()))),
        config_hash(
            make_config(strategy=StrategyParams(beta_recalibration=BetaRecalibration(every=42)))
        ),
        config_hash(make_config(analysis=AnalysisConfig(fdr_family=make_family(3)))),
        config_hash(make_config(analysis=AnalysisConfig(fdr_family=make_family(4)))),
        config_hash(make_config(analysis=AnalysisConfig(fdr_family=make_family(3, HASH_A)))),
    }
    assert len(hashes) == 5


def test_threshold_tuning_y_selection_record_no_cambian_el_hash(tmp_path):
    """Son registros de procedencia (H28, H33): viajan en run_config.json, fuera del hash."""
    base = make_config()
    selection = SelectionRecord(ranking_hash=HASH_B, n_pairs=91, rank=3)
    cfg = make_config(threshold_tuning=make_tuning(), selection_record=selection)
    assert config_hash(cfg) == config_hash(base)
    path = save_run_config(cfg, tmp_path / "run_config.json")
    text = path.read_text(encoding="utf-8")
    assert '"threshold_tuning"' in text and '"pair_label": "KO/PEP"' in text
    assert '"selection_record"' in text and '"n_pairs": 91' in text
    loaded = load_run_config(path)
    assert loaded.config_hash == config_hash(base)
    assert loaded.threshold_tuning == cfg.threshold_tuning
    assert loaded.selection_record == selection
    # Otro registro (p. ej. editado a mano) no invalida el archivo: no es un parámetro.
    edited = json.loads(text)
    edited["threshold_tuning"]["edited_after"] = True
    edited["selection_record"]["rank"] = 1
    path.write_text(json.dumps(edited), encoding="utf-8")
    reloaded = load_run_config(path)
    assert reloaded.config_hash == config_hash(base)
    assert reloaded.threshold_tuning.edited_after is True


def test_identidad_del_par_del_registro():
    a = SeriesRef(provider="Yahoo", symbol="ko")
    b = SeriesRef(provider="yahoo", symbol="PEP ")
    assert pair_label(PairSpec(a=a, b=b)) == "ko/PEP"
    key = config_pair_key(PairSpec(a=a, b=b))
    assert key == "yahoo:KO|yahoo:PEP" == config_pair_key(PairSpec(a=b, b=a))


# ----- parámetros no válidos: códigos y mensajes en español (H25)


@pytest.mark.parametrize(
    ("data", "fragment"),
    [
        ({"window": 30}, "entre 60 y 2.520; recibido: 30"),
        ({"window": 3000}, "recibido: 3.000"),
        ({"every": 0}, "entre 1 y la ventana (252); recibido: 0"),
        ({"window": 100, "every": 150}, "entre 1 y la ventana (100); recibido: 150"),
    ],
)
def test_recalibracion_fuera_de_rango_da_su_codigo(data, fragment):
    with pytest.raises(ConfigError) as info:
        StrategyParams(beta_recalibration=data)
    err = info.value
    assert err.code == "CONFIGURACION_ESTRATEGIA_INVALIDA"
    assert err.message.startswith("Recalibración de β no válida:")
    assert fragment in err.message
    assert err.details["campo"] == "strategy.beta_recalibration"


def test_recalibracion_con_z_movil_da_su_codigo():
    with pytest.raises(ConfigError) as info:
        StrategyParams(zscore_mode="movil", beta_recalibration=BetaRecalibration())
    assert info.value.code == "RECALIBRACION_CON_Z_MOVIL"
    assert "z móvil" in info.value.message
    # Cada opción por separado es válida.
    StrategyParams(zscore_mode="movil")
    StrategyParams(beta_recalibration=BetaRecalibration())


def test_ventana_de_recalibracion_minima_segun_los_rezagos():
    assert min_recalibration_window(12) == 60
    assert min_recalibration_window(30) == 95  # 2·(30 + 2) + 31
    strategy = StrategyParams(beta_recalibration=BetaRecalibration(window=80, every=21))
    make_config(strategy=strategy)  # con 12 rezagos basta con 60
    with pytest.raises(ConfigError) as info:
        make_config(strategy=strategy, analysis=AnalysisConfig(maxlag=30, stability_window=252))
    err = info.value
    assert err.code == "CONFIGURACION_ESTRATEGIA_INVALIDA"
    assert "al menos 95 con 30 rezagos máximos" in err.message
    assert err.details["minimo"] == 95


@pytest.mark.parametrize(
    ("data", "fragment"),
    [
        ({"ranking_hash": "x" * 10}, "64 caracteres hexadecimales"),
        ({"ranking_hash": "A" * 64}, "64 caracteres hexadecimales"),
        ({"pvalues": (0.01, 0.02)}, "entre 4 y 870 (se recibieron 2)"),
        ({"pvalues": (0.01, 0.02, 0.03)}, "número par"),
        ({"pvalues": (0.5,) * 872}, "(se recibieron 872)"),
        ({"pvalues": (0.01, 0.02, 1.5, -0.1)}, "posiciones fuera de rango: 2, 3"),
        ({"pvalues": (0.01, float("nan"), 0.3, 0.4)}, "entre 0 y 1"),
    ],
)
def test_familia_fdr_no_valida_da_su_codigo(data, fragment):
    valid = {"ranking_hash": HASH_B, "pvalues": (0.01, 0.02, 0.3, 0.4)}
    FdrFamily(**valid)
    with pytest.raises(ConfigError) as info:
        AnalysisConfig(fdr_family={**valid, **data})
    err = info.value
    assert err.code == "CONFIGURACION_ANALISIS_INVALIDA"
    assert err.message.startswith("Configuración del análisis no válida:")
    assert fragment in err.message


def test_familia_fdr_cuenta_los_pares():
    assert make_family(5).n_pairs == 5
    FdrFamily(ranking_hash=HASH_B, pvalues=(0.5,) * 870)  # 435 pares: el máximo


@pytest.mark.parametrize(
    ("mutate", "code", "fragment"),
    [
        (
            lambda r: r["strategy"].update(beta_recalibration={"window": 10, "every": 5}),
            "CONFIGURACION_ESTRATEGIA_INVALIDA",
            "strategy.beta_recalibration.window",
        ),
        (
            lambda r: r["strategy"].update(
                zscore_mode="movil", beta_recalibration={"window": 252, "every": 21}
            ),
            "RECALIBRACION_CON_Z_MOVIL",
            "z móvil",
        ),
        (
            lambda r: r["analysis"].update(fdr_family={"ranking_hash": "abc", "pvalues": [0.1]}),
            "CONFIGURACION_ANALISIS_INVALIDA",
            "analysis.fdr_family",
        ),
    ],
)
def test_parametros_nuevos_no_validos_en_un_archivo_conservan_su_codigo(
    tmp_path, mutate, code, fragment
):
    with pytest.raises(ConfigError) as info:
        load_run_config(_write(tmp_path, mutate))
    assert info.value.code == code
    assert "run_config.json" in info.value.message and fragment in info.value.message


@pytest.mark.parametrize(
    ("mutate", "field", "fragment"),
    [
        (
            lambda r: r.update(
                threshold_tuning={**make_tuning().model_dump(mode="json"), "pair_key": ""}
            ),
            "threshold_tuning.pair_key",
            "demasiado corto",
        ),
        (
            lambda r: r.update(
                threshold_tuning={
                    **make_tuning().model_dump(mode="json"),
                    "evaluated_config_hash": "no-es-un-hash",
                }
            ),
            "threshold_tuning.evaluated_config_hash",
            "hash SHA-256 de 64 caracteres",
        ),
        (
            lambda r: r.update(
                threshold_tuning={**make_tuning().model_dump(mode="json"), "k_evaluated": 500}
            ),
            "threshold_tuning.k_evaluated",
            "como máximo 192",
        ),
        (
            lambda r: r.update(selection_record={"ranking_hash": HASH_B, "n_pairs": 3, "rank": 5}),
            "selection_record",
            "no puede ser mayor que el número de pares evaluados (3)",
        ),
    ],
)
def test_registros_de_procedencia_no_validos_en_espanol(tmp_path, mutate, field, fragment):
    with pytest.raises(ConfigError) as info:
        load_run_config(_write(tmp_path, mutate))
    err = info.value
    assert err.code == "RUN_CONFIG_INVALIDO"
    assert f"«{field}»" in err.message and fragment in err.message
    assert not any(text in err.message for text in ("Input should", "Value error"))
