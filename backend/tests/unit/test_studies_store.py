"""StudyStore: configuración congelada y registro persistente de la prueba (decisión S10 y su versión persistente de la fase 2)."""

from __future__ import annotations

import json
import os
import threading
from datetime import UTC, date, datetime
from pathlib import Path

import pytest

from mrlab.analysis.pair_pipeline import AnalysisConfig
from mrlab.analysis.runner import run_pair
from mrlab.backtest.split import SplitConfig
from mrlab.data.cache import SnapshotCache
from mrlab.data.providers.synthetic import SyntheticPairParams, SyntheticProvider
from mrlab.data.registry import ProviderRegistry
from mrlab.data.service import DataService
from mrlab.domain.errors import AnalysisBlocked, ConfigError, DataError
from mrlab.domain.models import Segment
from mrlab.reporting.export import export_files
from mrlab.reporting.run_config import (
    RunConfig,
    SelectionRecord,
    SeriesRef,
    ThresholdTuningRecord,
    config_hash,
)
from mrlab.strategy.params import CostParams, StrategyParams
from mrlab.studies import (
    Study,
    StudyStore,
    contamination_note,
    contamination_text,
    hash_with_test,
)

START, END = "2018-01-01", "2023-12-31"


def _config(prefix: str = "SINT-COI", **extra) -> RunConfig:
    ref = {"provider": "synthetic", "start": START, "end": END}
    return RunConfig(
        pair={
            "a": SeriesRef(symbol=f"{prefix}-A", **ref),
            "b": SeriesRef(symbol=f"{prefix}-B", **ref),
        },
        **extra,
    )


@pytest.fixture
def data(tmp_path: Path) -> DataService:
    registry = ProviderRegistry({"synthetic": SyntheticProvider()})
    return DataService(registry, SnapshotCache(tmp_path / "cache"))


@pytest.fixture
def store(tmp_path: Path) -> StudyStore:
    return StudyStore(tmp_path / "studies")


@pytest.fixture
def study(store: StudyStore, data: DataService) -> Study:
    return store.create(_config(), data, name="Par sintético")


# --------------------------------------------------------------------------- crear


def test_create_pins_snapshots_and_split(store: StudyStore, study: Study) -> None:
    cfg = study.config
    assert cfg.pair.a.snapshot_id and cfg.pair.b.snapshot_id
    assert cfg.frozen_split is not None and cfg.frozen_split.n_test > 0
    assert cfg.include_test is False and cfg.test_history == []
    assert cfg.config_hash == config_hash(cfg)
    assert study.test_runs == [] and study.changes == []
    assert not study.test_viewed and not study.contaminated
    assert len(study.id) == 32
    assert (store.directory / f"{study.id}.json").is_file()
    assert store.get(study.id) == study


def test_create_rejects_include_test(store: StudyStore, data: DataService) -> None:
    with pytest.raises(ConfigError) as err:
        store.create(_config(include_test=True), data)
    assert err.value.code == "PRUEBA_SOLO_EN_ESTUDIO"
    assert "una sola vez" in err.value.message
    assert store.list() == []


def test_default_name_uses_symbols(store: StudyStore, data: DataService) -> None:
    created = store.create(_config(), data)
    assert created.name == "SINT-COI-A / SINT-COI-B"


def test_create_imports_existing_test_history(store: StudyStore, data: DataService) -> None:
    """Un run_config.json que ya registra la prueba no se «lava» al crear un estudio."""
    base = store.create(_config(), data)
    seen_same = hash_with_test(base.config)
    same = store.create(_config(test_history=[seen_same]), data)
    assert same.test_viewed and not same.contaminated
    assert [r.source for r in same.test_runs] == ["run_config"]

    other = store.create(_config(test_history=["f" * 64]), data)
    assert other.test_viewed and other.contaminated
    assert "run_config.json" in (other.contamination_reason or "")


# --------------------------------------------------------------------------- cambios


def test_update_before_test_is_not_contamination(
    store: StudyStore, study: Study, data: DataService
) -> None:
    updated = store.update_config(study.id, strategy=StrategyParams(entry_z=2.5))
    assert not updated.contaminated and updated.contamination_reason is None
    assert updated.config.strategy.entry_z == 2.5
    assert updated.config.pair == study.config.pair  # los datos no cambian
    assert updated.config.frozen_split == study.config.frozen_split
    (change,) = updated.changes
    assert change.fields == ["strategy.entry_z"]
    assert change.after_test is False
    assert change.hash_before == study.config.config_hash
    assert change.hash_after == updated.config.config_hash != change.hash_before
    # Ejecutar la prueba después de cambiar ANTES de verla no está contaminado.
    _, result = store.run_test(study.id, data)
    assert result.test_contaminated is False


def test_update_without_differences_is_not_recorded(store: StudyStore, study: Study) -> None:
    same = store.update_config(study.id, strategy=study.config.strategy, costs=CostParams())
    assert same.changes == []


def test_update_cannot_change_frozen_split(store: StudyStore, study: Study) -> None:
    other = AnalysisConfig(split=SplitConfig(train=0.5, validation=0.25, test=0.25))
    with pytest.raises(ConfigError) as err:
        store.update_config(study.id, analysis=other)
    assert err.value.code == "DIVISION_CONGELADA"


def test_run_test_records_the_run(store: StudyStore, study: Study, data: DataService) -> None:
    updated, result = store.run_test(study.id, data)
    assert Segment.TEST in result.backtests
    assert result.test_included is True and result.test_contaminated is False
    (run,) = updated.test_runs
    assert run.source == "prueba"
    assert run.config_hash == result.config.config_hash == hash_with_test(study.config)
    assert updated.test_viewed and not updated.contaminated
    assert "1 vez" in (result.test_contamination_note or "")
    assert store.get(study.id).test_runs == updated.test_runs
    # Repetirla con la MISMA configuración no contamina.
    again, result2 = store.run_test(study.id, data)
    assert len(again.test_runs) == 2 and not again.contaminated
    assert result2.test_contaminated is False


def test_update_after_test_contaminates_permanently(
    store: StudyStore, study: Study, data: DataService
) -> None:
    store.run_test(study.id, data)
    changed = store.update_config(study.id, strategy=StrategyParams(entry_z=2.5))
    assert changed.contaminated
    reason = changed.contamination_reason or ""
    assert "strategy.entry_z" in reason and "después de ver la prueba" in reason
    assert changed.changes[-1].after_test is True
    # Volver a la configuración original NO quita la marca.
    reverted = store.update_config(study.id, strategy=StrategyParams())
    assert reverted.config.config_hash == study.config.config_hash
    assert reverted.contaminated and reverted.contamination_reason == reason
    _, result = store.run_test(study.id, data)
    assert result.test_contaminated is True
    assert "después de ver la prueba" in (result.test_contamination_note or "")
    # El historial exportado conserva la marca fuera del estudio.
    replay = run_pair(result.config, data)
    assert replay.test_contaminated is True
    assert "Prueba contaminada" in contamination_text(store.get(study.id))


def test_changing_analysis_after_test_also_counts(
    store: StudyStore, study: Study, data: DataService
) -> None:
    store.run_test(study.id, data)
    changed = store.update_config(study.id, analysis=AnalysisConfig(alpha_level=0.10))
    assert changed.contaminated
    assert "analysis.alpha_level" in (changed.contamination_reason or "")


def test_run_test_with_another_hash_contaminates(
    store: StudyStore, study: Study, data: DataService
) -> None:
    """Si la configuración cambia por fuera de ``update_config`` (p. ej. el archivo se edita),
    la segunda ejecución con otro hash marca la prueba como contaminada."""
    store.run_test(study.id, data)
    edited = store.get(study.id)
    new_cfg = edited.config.model_copy(update={"strategy": StrategyParams(exit_z=0.25)})
    edited.config = new_cfg.model_copy(update={"config_hash": config_hash(new_cfg)})
    store._write(edited)
    contaminated, result = store.run_test(study.id, data)
    assert contaminated.contaminated
    assert "se volvió a ejecutar" in (contaminated.contamination_reason or "")
    assert result.test_contaminated is True
    assert len({r.config_hash for r in contaminated.test_runs}) == 2


def test_result_requires_test_first(store: StudyStore, study: Study, data: DataService) -> None:
    with pytest.raises(ConfigError) as err:
        store.result(study.id, data, include_test=True)
    assert err.value.code == "PRUEBA_NO_EJECUTADA"
    assert "ejecuta primero la prueba" in err.value.message
    without = store.result(study.id, data)
    assert Segment.TEST not in without.backtests
    assert without.test_contaminated is None
    assert "aún no se ha ejecutado" in (without.test_contamination_note or "")


def test_result_is_deterministic_and_reflects_contamination(
    store: StudyStore, study: Study, data: DataService
) -> None:
    store.run_test(study.id, data)
    first = store.result(study.id, data, include_test=True)
    second = store.result(study.id, data, include_test=True)
    assert export_files(first) == export_files(second)
    assert first.test_contaminated is False
    assert len(store.get(study.id).test_runs) == 1  # mostrar no registra una ejecución nueva
    store.update_config(study.id, costs=CostParams(commission_bps=10.0))
    after = store.result(study.id, data, include_test=True)
    assert after.test_contaminated is True
    runs = store.get(study.id).test_runs
    assert [r.source for r in runs] == ["prueba", "exportacion"]  # configuración nueva: se registra
    readme = next(v for k, v in export_files(after).items() if k.endswith("LEEME.txt"))
    text = readme.decode("utf-8")
    assert "Prueba contaminada: SÍ — según el registro persistente del estudio" in text
    assert "costs.commission_bps" in text


def test_run_test_on_blocked_pair_records_nothing(store: StudyStore, data: DataService) -> None:
    blocked = store.create(_config("SINT-IND"), data)
    with pytest.raises(AnalysisBlocked) as err:
        store.run_test(blocked.id, data)
    assert err.value.code == "PRUEBA_NO_SIMULABLE"
    assert "bloqueada" in err.value.message
    assert store.get(blocked.id).test_runs == []


def test_run_test_without_test_period(store: StudyStore, data: DataService) -> None:
    no_test = AnalysisConfig(split=SplitConfig(train=0.7, validation=0.3, test=0.0))
    created = store.create(_config(analysis=no_test), data)
    with pytest.raises(ConfigError) as err:
        store.run_test(created.id, data)
    assert err.value.code == "SIN_PERIODO_PRUEBA"


# --------------------------------------------------------------------------- persistencia


def test_state_survives_restart(tmp_path: Path, data: DataService) -> None:
    first = StudyStore(tmp_path / "studies")
    created = first.create(_config(), data)
    first.run_test(created.id, data)
    first.update_config(created.id, strategy=StrategyParams(entry_z=2.25))

    restarted = StudyStore(tmp_path / "studies")  # nuevo proceso / reinicio
    loaded = restarted.get(created.id)
    assert loaded.contaminated and loaded.test_viewed
    assert loaded.config.strategy.entry_z == 2.25
    assert loaded.config.config_hash == config_hash(loaded.config)
    _, result = restarted.run_test(created.id, data)
    assert result.test_contaminated is True


def test_list_and_delete(store: StudyStore, data: DataService) -> None:
    a = store.create(_config(), data, name="primero")
    b = store.create(_config(), data, name="segundo")
    (store.directory / "notas.json").write_text("{}", encoding="utf-8")  # se ignora
    assert [s.id for s in store.list()] == [b.id, a.id]  # más recientes primero
    store.delete(a.id)
    assert [s.id for s in store.list()] == [b.id]
    with pytest.raises(DataError) as err:
        store.get(a.id)
    assert err.value.code == "ESTUDIO_NO_ENCONTRADO"
    with pytest.raises(DataError):
        store.delete(a.id)


@pytest.mark.parametrize(
    "bad_id",
    ["../x", "..", "", "abc", "A" * 32, "0" * 31 + "/", "../" + "0" * 29, "0" * 33, None],
)
def test_dangerous_ids_are_not_found(store: StudyStore, bad_id) -> None:
    for action in (store.get, store.delete):
        with pytest.raises(DataError) as err:
            action(bad_id)
        assert err.value.code == "ESTUDIO_NO_ENCONTRADO"
    with pytest.raises(DataError):
        store.update_config(bad_id, strategy=StrategyParams())


def test_corrupt_file_is_reported_in_spanish(store: StudyStore, study: Study) -> None:
    (store.directory / f"{study.id}.json").write_text("{no es json", encoding="utf-8")
    with pytest.raises(DataError) as err:
        store.get(study.id)
    assert err.value.code == "ESTUDIO_CORRUPTO"
    assert "dañado" in err.value.message
    assert store.list() == []  # se omite en el listado


def test_atomic_write_keeps_previous_file(
    store: StudyStore, study: Study, monkeypatch: pytest.MonkeyPatch
) -> None:
    path = store.directory / f"{study.id}.json"
    before = path.read_bytes()

    def boom(src, dst):
        raise OSError("disco lleno (simulado)")

    monkeypatch.setattr(os, "replace", boom)
    with pytest.raises(OSError):
        store.update_config(study.id, strategy=StrategyParams(entry_z=2.5))
    assert path.read_bytes() == before
    assert sorted(p.name for p in store.directory.iterdir()) == [path.name]  # sin temporales
    json.loads(before)


def test_concurrent_updates_keep_every_change(store: StudyStore, study: Study) -> None:
    def change(z: float) -> None:
        store.update_config(study.id, strategy=StrategyParams(entry_z=z))

    threads = [threading.Thread(target=change, args=(2.0 + i / 10,)) for i in range(1, 7)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert len(store.get(study.id).changes) == 6


def test_contamination_note_texts(store: StudyStore, study: Study, data: DataService) -> None:
    assert "aún no se ha ejecutado" in contamination_note(study, included=False)
    viewed, _ = store.run_test(study.id, data)
    assert "no se cambió después de verla" in contamination_note(viewed)
    assert "no incluye la prueba" in contamination_note(viewed, included=False)
    assert contamination_text(viewed).startswith("Prueba no contaminada")


# --------------------------------------------------------------------------- otros estudios


def test_new_study_after_seeing_test_elsewhere_is_contaminated(
    store: StudyStore, study: Study, data: DataService
) -> None:
    """Ver la prueba en un estudio y crear otro del mismo par con otros umbrales no «lava» la
    marca: el estudio nuevo nace con la prueba vista y contaminado."""
    store.run_test(study.id, data)
    tuned = store.create(_config(strategy=StrategyParams(entry_z=2.5)), data, name="ajustado")
    assert tuned.test_viewed and tuned.contaminated
    (run,) = tuned.test_runs
    assert run.source == "otro_estudio" and run.study_id == study.id
    reason = tuned.contamination_reason or ""
    assert "ya se había visto en el estudio «Par sintético»" in reason
    _, result = store.run_test(tuned.id, data)
    assert result.test_contaminated is True
    # El estudio original no se contamina por lo que se hizo después en otro estudio.
    _, original = store.run_test(study.id, data)
    assert original.test_contaminated is False
    assert not store.get(study.id).contaminated


def test_new_study_with_same_config_is_not_contaminated(
    store: StudyStore, study: Study, data: DataService
) -> None:
    store.run_test(study.id, data)
    twin = store.create(_config(), data, name="gemelo")
    assert twin.test_viewed and not twin.contaminated  # misma configuración: mismo hash
    _, result = store.run_test(twin.id, data)
    assert result.test_contaminated is False
    assert "1 en otro estudio del mismo par" in contamination_text(store.get(twin.id))
    # Cambiar parámetros después contamina (la prueba ya se vio, aunque fuera en otro estudio).
    changed = store.update_config(twin.id, strategy=StrategyParams(entry_z=2.25))
    assert changed.contaminated


def test_reversed_pair_counts_as_same_pair(
    store: StudyStore, study: Study, data: DataService
) -> None:
    store.run_test(study.id, data)
    ref = {"provider": "synthetic", "start": START, "end": END}
    reversed_cfg = RunConfig(
        pair={
            "a": SeriesRef(symbol="sint-coi-b", **ref),
            "b": SeriesRef(symbol="SINT-COI-A", **ref),
        }
    )
    created = store.create(reversed_cfg, data)
    assert created.test_viewed and created.contaminated


def test_pre_registered_studies_evaluate_the_test_only_once(
    store: StudyStore, data: DataService
) -> None:
    """La prueba de un par y periodo se evalúa una sola vez (decisión F24): un estudio creado
    ANTES de que otro viera la prueba, con otra configuración, queda contaminado al ejecutarla
    después; el primero que la evaluó conserva una evaluación válida."""
    first = store.create(_config(), data, name="primero")
    second = store.create(_config(strategy=StrategyParams(entry_z=2.5)), data, name="segundo")
    store.run_test(first.id, data)
    _, result = store.run_test(second.id, data)
    assert result.test_contaminated is True
    reason = store.get(second.id).contamination_reason or ""
    assert "«primero»" in reason and "se evalúa una sola vez" in reason
    assert [r.source for r in store.get(second.id).test_runs] == ["otro_estudio", "prueba"]
    # La ejecución posterior del segundo no contamina al primero.
    _, again = store.run_test(first.id, data)
    assert again.test_contaminated is False and not store.get(first.id).contaminated
    third = store.create(_config(strategy=StrategyParams(entry_z=2.25)), data, name="tercero")
    assert third.contaminated  # creado después de ver la prueba en los otros dos


def test_other_pair_or_other_test_period_is_independent(
    store: StudyStore, data: DataService
) -> None:
    early = {"provider": "synthetic", "start": START, "end": "2021-06-30"}
    late = {"provider": "synthetic", "start": "2021-07-01", "end": END}

    def cfg(ref: dict, prefix: str = "SINT-COI", **extra) -> RunConfig:
        return RunConfig(
            pair={
                "a": SeriesRef(symbol=f"{prefix}-A", **ref),
                "b": SeriesRef(symbol=f"{prefix}-B", **ref),
            },
            **extra,
        )

    seen = store.create(cfg(early), data)
    store.run_test(seen.id, data)
    other_period = store.create(cfg(late, strategy=StrategyParams(entry_z=2.5)), data)
    assert not other_period.test_viewed and not other_period.contaminated
    other_pair = store.create(cfg(early, "SINT-CBC", strategy=StrategyParams(entry_z=2.5)), data)
    assert not other_pair.test_viewed and not other_pair.contaminated


def test_deleting_a_viewed_study_keeps_its_test_record(
    store: StudyStore, study: Study, data: DataService
) -> None:
    store.run_test(study.id, data)
    store.delete(study.id)
    assert store.list() == []
    with pytest.raises(DataError):
        store.get(study.id)
    assert (store.directory / "eliminados" / f"{study.id}.json").is_file()
    recreated = store.create(_config(strategy=StrategyParams(entry_z=2.5)), data)
    assert recreated.contaminated
    assert "(eliminado)" in (recreated.contamination_reason or "")
    # Un estudio sin prueba vista se borra del todo.
    unseen = store.create(_config(), data)
    store.delete(unseen.id)
    assert not (store.directory / "eliminados" / f"{unseen.id}.json").exists()
    assert not (store.directory / f"{unseen.id}.json").exists()


# --------------------------------------------------------------------------- fase 4 (H10, H28)

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"
#: Estudio guardado con el código de la fase 3, con una ejecución de la prueba registrada.
PHASE3_STUDY = FIXTURES / "estudio_fase3_con_prueba.json"


def _tuning(**updates) -> ThresholdTuningRecord:
    cell = {"entry_z": 2.25, "exit_z": 0.25, "stop_z": 3.5}
    data = {
        "k_evaluated": 20,
        "entry_values": [1.5, 1.75, 2.0, 2.25, 2.5],
        "exit_values": [0.0, 0.25, 0.5, 0.75],
        "chosen": cell,
        "previous": {"entry_z": 2.0, "exit_z": 0.5, "stop_z": 3.5},
        "evaluated_config_hash": "c" * 64,
        "pair_key": "synthetic:SINT-COI-A|synthetic:SINT-COI-B",
        "pair_label": "SINT-COI-A/SINT-COI-B",
        "applied": cell,
    }
    return ThresholdTuningRecord.model_validate({**data, **updates})


@pytest.fixture
def phase3_study(store: StudyStore, data: DataService) -> Study:
    """El estudio de la fase 3 en un registro nuevo, con sus instantáneas en la caché."""
    raw = PHASE3_STUDY.read_text(encoding="utf-8")
    saved = Study.model_validate_json(raw)
    store.directory.mkdir(parents=True, exist_ok=True)
    (store.directory / f"{saved.id}.json").write_text(raw, encoding="utf-8")
    # Sus series son el par sintético del usuario con semilla 11 (mismas instantáneas).
    data.registry.get("synthetic").register(SyntheticPairParams(seed=11))
    for ref in (saved.config.pair.a, saved.config.pair.b):
        assert ref.start is not None and ref.end is not None
        loaded = data.load(
            "synthetic", ref.symbol, date.fromisoformat(ref.start), date.fromisoformat(ref.end)
        )
        assert loaded.meta.snapshot_id == ref.snapshot_id
    return store.get(saved.id)


def test_estudio_guardado_de_la_fase_3_no_se_marca_contaminado(
    store: StudyStore, phase3_study: Study, data: DataService
) -> None:
    """Los hashes registrados en la fase 3 siguen coincidiendo (H10): ni el registro ni una
    nueva ejecución de la prueba lo marcan como contaminado."""
    study = phase3_study
    (run,) = study.test_runs
    assert not study.contaminated and study.changes == []
    assert study.config.config_hash == config_hash(study.config)
    assert run.config_hash == hash_with_test(study.config)
    store._mark_other_config(study, hash_with_test(study.config), datetime.now(UTC))
    assert not study.contaminated and study.contamination_reason is None
    # La reproducción encuentra la ejecución registrada con su hash de la fase 3.
    with_test = study.config.model_copy(update={"include_test": True, "config_hash": None})
    found = store.tested_study_for(with_test)
    assert found is not None and found.id == study.id
    again, result = store.run_test(study.id, data)
    assert not again.contaminated and result.test_contaminated is False
    assert result.config.config_hash == run.config_hash
    assert {r.config_hash for r in again.test_runs} == {run.config_hash}


def test_procedencia_de_umbrales_sola_no_contamina_la_prueba(
    store: StudyStore, study: Study, data: DataService
) -> None:
    """`update_config` con solo `threshold_tuning` después de ver la prueba: sustituye el
    registro y lo anota en el historial, pero no es un cambio de parámetros (D.3, H28)."""
    store.run_test(study.id, data)
    record = _tuning()
    updated = store.update_config(study.id, threshold_tuning=record)
    assert not updated.contaminated and updated.contamination_reason is None
    assert updated.config.threshold_tuning == record
    assert updated.config.config_hash == study.config.config_hash
    (change,) = updated.changes
    assert change.kind == "procedencia" and change.fields == ["threshold_tuning"]
    assert change.note == "procedencia de los umbrales actualizada"
    assert change.hash_before == change.hash_after == study.config.config_hash
    assert change.after_test is True and change.test_hash_after is None
    assert updated.history_hashes() == [hash_with_test(study.config)]
    assert store.get(study.id) == updated
    # La prueba sigue limpia y el registro viaja con la configuración.
    again, result = store.run_test(study.id, data)
    assert not again.contaminated and result.test_contaminated is False
    assert result.config.threshold_tuning == record
    # El mismo registro otra vez no se anota; uno distinto lo sustituye; None lo borra.
    assert len(store.update_config(study.id, threshold_tuning=record).changes) == 1
    edited = store.update_config(study.id, threshold_tuning=_tuning(edited_after=True))
    assert edited.config.threshold_tuning.edited_after is True and len(edited.changes) == 2
    cleared = store.update_config(study.id, threshold_tuning=None)
    assert cleared.config.threshold_tuning is None and len(cleared.changes) == 3
    assert not cleared.contaminated
    # Volver a ponerlo es otra anotación de procedencia: sigue sin contaminar.
    restored = store.update_config(study.id, threshold_tuning=record)
    assert restored.config.threshold_tuning == record and not restored.contaminated
    assert [c.kind for c in restored.changes] == ["procedencia"] * 4


def test_umbrales_nuevos_con_su_procedencia_tras_la_prueba_contaminan(
    store: StudyStore, study: Study, data: DataService
) -> None:
    """Regresión S10: los umbrales que acompañan al registro cuentan como siempre."""
    store.run_test(study.id, data)
    record = _tuning()
    changed = store.update_config(
        study.id,
        strategy=StrategyParams(entry_z=2.25, exit_z=0.25),
        threshold_tuning=record,
    )
    assert changed.contaminated
    reason = changed.contamination_reason or ""
    assert "strategy.entry_z" in reason and "después de ver la prueba" in reason
    assert "threshold_tuning" not in reason
    (change,) = changed.changes
    assert change.kind == "parametros"
    assert change.fields == ["strategy.entry_z", "strategy.exit_z", "threshold_tuning"]
    assert change.hash_before != change.hash_after and change.test_hash_after is not None
    assert changed.config.threshold_tuning == record
    _, result = store.run_test(study.id, data)
    assert result.test_contaminated is True


def test_umbrales_de_la_rejilla_antes_de_la_prueba_no_contaminan(
    store: StudyStore, study: Study, data: DataService
) -> None:
    changed = store.update_config(
        study.id, strategy=StrategyParams(entry_z=2.25, exit_z=0.25), threshold_tuning=_tuning()
    )
    assert not changed.contaminated
    assert changed.changes[-1].after_test is False
    # Conservar el registro al cambiar otros parámetros (sin el argumento).
    other = store.update_config(study.id, costs=CostParams(commission_bps=1.0))
    assert other.config.threshold_tuning == _tuning()
    assert other.changes[-1].fields == ["costs.commission_bps"]
    assert other.changes[-1].kind == "parametros" and other.changes[-1].note is None
    _, result = store.run_test(study.id, data)
    assert result.test_contaminated is False


def test_alta_con_procedencia_la_guarda_sin_cambiar_el_hash(
    store: StudyStore, data: DataService
) -> None:
    """`POST /studies` recibe un RunConfig con `threshold_tuning` y `selection_record`: se
    guardan con la configuración congelada y no cambian su identidad."""
    plain = store.create(_config(), data)
    selection = SelectionRecord(ranking_hash="d" * 64, n_pairs=6, rank=2)
    tracked = store.create(_config(threshold_tuning=_tuning(), selection_record=selection), data)
    assert tracked.config.threshold_tuning == _tuning()
    assert tracked.config.selection_record == selection
    assert tracked.config.config_hash == plain.config.config_hash
    assert store.get(tracked.id).config == tracked.config
