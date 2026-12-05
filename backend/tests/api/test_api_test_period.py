"""El periodo de prueba solo se evalúa dentro de un estudio (revisión adversarial de la fase 2).

Cubre las vías por las que se podía ver o ejecutar la prueba fuera de un estudio, o «lavar» su
marca: reproducción con un ``test_history`` forjado (F26), divisiones manipuladas y periodos de
prueba reservados (F25), divisiones incoherentes (DIVISION_INCOHERENTE) y estudios
pre-registrados (F24). También la reproducción byte a byte del ZIP de un estudio y la exportación
de un estudio contaminado cuya configuración bloquea la estrategia (F27).
"""

from __future__ import annotations

import copy
import io
import json
import zipfile

from api_support import pair_config

from mrlab.reporting.run_config import RunConfig, config_hash


def _members(content: bytes) -> dict[str, bytes]:
    with zipfile.ZipFile(io.BytesIO(content)) as zf:
        return {name: zf.read(name) for name in zf.namelist()}


def _replay(client, data: bytes, path: str = "/api/runs/replay"):
    return client.post(path, files={"file": ("run_config.json", data, "application/json")})


def _study(client, **extra) -> dict:
    r = client.post("/api/studies", json={"config": pair_config(**extra)})
    assert r.status_code == 201, r.text
    return r.json()["study"]


def _code(response) -> str:
    return response.json()["error"]["code"]


# --------------------------------------------------------------------------- reproducción


def test_forged_test_history_cannot_run_the_test_outside_a_study(client, lab_settings) -> None:
    """Hallazgo: con include_test y su propio hash en test_history, /runs/replay ejecutaba la
    prueba con umbrales nunca probados. Ahora exige el registro persistente de estudios."""
    cfg = client.post("/api/pairs/analyze", json=pair_config()).json()["config"]
    cfg.update(include_test=True, config_hash=None)
    cfg["strategy"]["entry_z"] = 1.5
    cfg["test_history"] = [config_hash(RunConfig.model_validate(cfg))]
    for path in ("/api/runs/replay", "/api/runs/replay/json"):
        r = _replay(client, json.dumps(cfg).encode(), path)
        assert r.status_code == 400, r.text
        assert _code(r) == "PRUEBA_SOLO_EN_ESTUDIO"
        assert "ningún estudio" in r.json()["error"]["message"]
    assert client.get("/api/studies").json() == []


def test_study_export_replays_to_the_identical_zip(client) -> None:
    """Hallazgo: reproducir el run_config.json de un estudio daba otro LEEME, otras pruebas
    estadísticas y otro nombre. Ahora es el mismo ZIP, byte a byte."""
    study_id = _study(client)["id"]
    assert client.post(f"/api/studies/{study_id}/test").status_code == 200
    exported = client.get(f"/api/studies/{study_id}/export")
    data = _members(exported.content)["run_config.json"]
    replayed = _replay(client, data)
    assert replayed.status_code == 200, replayed.text
    assert replayed.content == exported.content
    assert replayed.headers["content-disposition"] == exported.headers["content-disposition"]
    assert f"_estudio_{study_id[:8]}.zip" in replayed.headers["content-disposition"]


def test_trimmed_test_history_cannot_launder_a_contaminated_study(client) -> None:
    """Hallazgo: recortar test_history al reproducir el run_config.json de un estudio
    contaminado producía «Prueba contaminada: no»."""
    study_id = _study(client)["id"]
    client.post(f"/api/studies/{study_id}/test")
    client.put(f"/api/studies/{study_id}/config", json={"strategy": {"entry_z": 2.5}})
    exported = client.get(f"/api/studies/{study_id}/export").content
    cfg = json.loads(_members(exported)["run_config.json"])
    cfg["test_history"] = [cfg["config_hash"]]  # «lavado»: solo la propia configuración
    data = json.dumps(cfg).encode()
    body = _replay(client, data, "/api/runs/replay/json").json()
    assert body["test_contaminated"] is True
    assert body["backtest"]["test_contaminated"] is True
    assert "registro persistente" in body["test_contamination_note"]
    readme = _members(_replay(client, data).content)["LEEME.txt"].decode("utf-8")
    assert "Prueba contaminada: SÍ" in readme


# --------------------------------------------------------------------------- periodo reservado


def test_manipulated_split_cannot_show_an_unseen_test_period(client, app) -> None:
    """Hallazgo: con frozen_split o analysis.split manipulados, /backtest, /pairs/analyze,
    /export y /backtest/compare mostraban el periodo de prueba de un estudio como validación."""
    study = _study(client)
    fs = study["config"]["frozen_split"]
    leak = copy.deepcopy(study["config"])
    leak["config_hash"] = None
    leak["frozen_split"] = {
        **fs,
        "validation_start": fs["test_start"],
        "validation_end": fs["test_end"],
        "n_validation": fs["n_test"],
        "test_start": None,
        "test_end": None,
        "n_test": 0,
    }
    r = client.post("/api/backtest", json=leak)
    assert r.status_code == 400 and _code(r) == "PERIODO_DE_PRUEBA_RESERVADO"
    assert study["name"] in r.json()["error"]["message"]
    assert r.json()["error"]["details"]["test_start"] == fs["test_start"]

    wide = pair_config(analysis={"split": {"train": 0.6, "validation": 0.4, "test": 0.0}})
    for path, body in (
        ("/api/backtest", wide),
        ("/api/pairs/analyze", wide),
        ("/api/export", {"config": wide}),
    ):
        r = client.post(path, json=body)
        assert r.status_code == 400 and _code(r) == "PERIODO_DE_PRUEBA_RESERVADO", path
    r = client.post("/api/backtest/compare", json={"configs": [wide, pair_config("SPY", "IVV")]})
    job = app.state.lab.jobs.wait(r.json()["job_id"], timeout=120)
    first, second = job.result["items"]
    assert first["error"]["code"] == "PERIODO_DE_PRUEBA_RESERVADO"
    assert second["error"] is None and second["validation_metrics"] is not None
    # Nada quedó registrado y el mismo rango del estudio sigue disponible.
    assert client.get(f"/api/studies/{study['id']}").json()["test_viewed"] is False
    assert client.post("/api/backtest", json=pair_config()).status_code == 200

    # Una vez ejecutada la prueba en el estudio, el periodo deja de estar reservado (y un
    # estudio nuevo con otros umbrales queda contaminado por F3).
    assert client.post(f"/api/studies/{study['id']}/test").status_code == 200
    assert client.post("/api/backtest", json=wide).status_code == 200


def test_a_new_study_cannot_cover_an_unseen_test_period(client) -> None:
    _study(client)
    r = client.post(
        "/api/studies",
        json={
            "config": pair_config(
                analysis={"split": {"train": 0.6, "validation": 0.4, "test": 0.0}}
            )
        },
    )
    assert r.status_code == 400 and _code(r) == "PERIODO_DE_PRUEBA_RESERVADO"


def test_a_new_study_cannot_put_its_test_inside_another_study_shown_range(client) -> None:
    """Regresión: un estudio creado después, con su prueba dentro de la formación/validación de
    otro, se aceptaba y bloqueaba la prueba, la exportación y el /backtest del anterior."""
    wide = _study(client)
    short = pair_config()
    for leg in ("a", "b"):
        short["pair"][leg]["end"] = "2019-12-31"
    r = client.post("/api/studies", json={"config": short})
    assert r.status_code == 400 and _code(r) == "PRUEBA_YA_MOSTRADA"
    assert wide["name"] in r.json()["error"]["message"]
    assert len(client.get("/api/studies").json()) == 1
    assert client.post("/api/backtest", json=wide["config"]).status_code == 200
    assert client.get(f"/api/studies/{wide['id']}/export").status_code == 200
    assert client.post(f"/api/studies/{wide['id']}/test").status_code == 200
    # También después de eliminar el estudio: sus fechas ya se mostraron.
    assert client.delete(f"/api/studies/{wide['id']}").status_code == 204
    r = client.post("/api/studies", json={"config": short})
    assert r.status_code == 400 and _code(r) == "PRUEBA_YA_MOSTRADA"


def test_incoherent_frozen_split_is_rejected(client) -> None:
    """Hallazgo: un estudio certificaba como prueba limpia un periodo de prueba igual a la
    formación, y /backtest presentaba como validación la propia formación."""
    cfg = client.post("/api/pairs/analyze", json=pair_config()).json()["config"]
    fs = cfg["frozen_split"]
    as_train = copy.deepcopy(cfg)
    as_train["config_hash"] = None
    as_train["frozen_split"] = {
        **fs,
        "test_start": fs["train_start"],
        "test_end": fs["train_end"],
        "n_test": fs["n_train"],
    }
    r = client.post("/api/studies", json={"config": as_train})
    assert r.status_code == 400 and _code(r) == "DIVISION_INCOHERENTE"
    assert "frozen_split = null" in r.json()["error"]["message"]

    val_is_train = copy.deepcopy(cfg)
    val_is_train["config_hash"] = None
    val_is_train["frozen_split"] = {
        **fs,
        "validation_start": fs["train_start"],
        "validation_end": fs["train_end"],
        "n_validation": fs["n_train"],
    }
    r = client.post("/api/backtest", json=val_is_train)
    assert r.status_code == 400 and _code(r) == "DIVISION_INCOHERENTE"

    wrong_count = copy.deepcopy(cfg)
    wrong_count["config_hash"] = None
    wrong_count["frozen_split"] = {**fs, "n_test": 0}  # gráficos completos con n_test = 0
    r = client.post("/api/pairs/analyze", json=wrong_count)
    assert r.status_code == 400 and _code(r) == "DIVISION_INCOHERENTE"
    assert client.get("/api/studies").json() == []


# --------------------------------------------------------------------------- estudios


def test_pre_registered_studies_cannot_all_evaluate_the_test(client) -> None:
    """Hallazgo: N estudios del mismo par creados antes de ver la prueba quedaban todos «no
    contaminados». La prueba de un par y periodo se evalúa una vez: solo el primero lo está."""
    ids = [_study(client, strategy={"entry_z": z})["id"] for z in (1.5, 2.0, 2.5)]
    results = [client.post(f"/api/studies/{i}/test").json() for i in ids]
    assert [r["contaminated"] for r in results] == [False, True, True]
    assert "se evalúa una sola vez" in results[1]["contamination_text"]
    # El primero sigue limpio aunque los demás vieran la prueba después.
    again = client.post(f"/api/studies/{ids[0]}/test").json()
    assert again["contaminated"] is False


def test_contaminated_study_with_blocked_strategy_still_exports(client) -> None:
    """Hallazgo: tras ver la prueba, un cambio que bloquea la estrategia impedía exportar el
    estudio (422 con un mensaje que contradecía el registro)."""
    study_id = _study(client)["id"]
    client.post(f"/api/studies/{study_id}/test")
    r = client.put(f"/api/studies/{study_id}/config", json={"analysis": {"min_train_obs": 1000}})
    assert r.json()["contaminated"] is True
    exported = client.get(f"/api/studies/{study_id}/export")
    assert exported.status_code == 200, exported.text
    readme = _members(exported.content)["LEEME.txt"].decode("utf-8")
    assert "la estrategia está bloqueada" in readme and "contaminado" in readme
    r = client.post(f"/api/studies/{study_id}/test")
    assert r.status_code == 422 and _code(r) == "PRUEBA_NO_SIMULABLE"
    message = r.json()["error"]["message"]
    assert "ya se ejecutó" in message and "no registra ninguna" not in message
