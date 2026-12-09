"""Campos desconocidos en las entradas de la API (decisión H52, revisión de la fase 4).

Una clave mal escrita dentro de ``config.costs``, ``config.strategy``, ``analysis`` o de cualquier
objeto anidado de una petición no se descarta en silencio: responde 422 «campo no permitido» con
su ruta, sin crear ningún trabajo ni cargar datos. Antes, «fdr_metod»: «by» calculaba con BH y
«slipage_bps_equity»: 50 con 5 pb, con el mismo hash que la petición por defecto. Solo los
metadatos informativos (``series``, ``series_meta``) y ``seeds`` admiten claves que no conocen.
Toda configuración que el laboratorio devuelve se puede reenviar tal cual (ida y vuelta).
"""

from __future__ import annotations

import io
import json
import zipfile
from typing import Any

import pytest
from api_support import pair_config

from mrlab.api.jobs import JobManager
from mrlab.reporting.walkforward_export import CONFIG_FILE, CONFIG_KEY

TIMEOUT = 60.0
WALKFORWARD = "/api/walkforward"
WALKFORWARD_EXPORT = "/api/walkforward/export"
THRESHOLDS = "/api/backtest/thresholds"
COMPARE = "/api/backtest/compare"
RANK = "/api/universe/rank"
UNIVERSE = ("KO", "PEP", "XOM", "CVX")


@pytest.fixture
def jobs(app) -> JobManager:
    return app.state.lab.jobs


def rank_body(**extra: Any) -> dict[str, Any]:
    ref = {"provider": "yahoo", "start": "2016-01-04", "end": "2021-12-31"}
    return {"series": [{"ref": {**ref, "symbol": s}} for s in UNIVERSE], **extra}


def unknown_field(r, path: str) -> None:
    """422 PETICION_INVALIDA que nombra el campo con su ruta completa."""
    assert r.status_code == 422, r.text
    err = r.json()["error"]
    assert err["code"] == "PETICION_INVALIDA", err
    fields = {item["campo"]: item["motivo"] for item in err["details"]["campos"]}
    assert fields.get(path) == "campo no permitido", err
    assert f"{path}: campo no permitido" in err["message"]


def assert_nothing_started(jobs: JobManager, fake_yahoo) -> None:
    assert jobs.list() == []
    assert fake_yahoo.calls == []


# --------------------------------------------------------------------------- rutas de la fase 4


@pytest.mark.parametrize("route", [WALKFORWARD, WALKFORWARD_EXPORT])
@pytest.mark.parametrize(
    ("extra", "path"),
    [
        ({"costs": {"slipage_bps_equity": 50}}, "config.costs.slipage_bps_equity"),
        ({"strategy": {"entry": 1.5, "exit": 0.0}}, "config.strategy.entry"),
        ({"analysis": {"fdr_metod": "by"}}, "config.analysis.fdr_metod"),
        ({"analysis": {"split": {"trian": 0.6}}}, "config.analysis.split.trian"),
        ({"costz": {}}, "config.costz"),
    ],
    ids=["costes", "estrategia", "analisis", "division", "seccion"],
)
def test_avance_rechaza_campos_anidados_desconocidos(client, jobs, fake_yahoo, route, extra, path):
    r = client.post(route, json={"config": pair_config(**extra)})
    unknown_field(r, path)
    assert_nothing_started(jobs, fake_yahoo)


@pytest.mark.parametrize(
    "config",
    [
        pair_config(costs={"E": 300}),
        pair_config(analysis={"split": {"step": 63}}),
        {"pair": {**pair_config()["pair"], "a": {**pair_config()["pair"]["a"], "step": 1}}},
    ],
    ids=["E_en_costs", "paso_en_split", "paso_en_la_serie"],
)
def test_avance_e_y_v_se_rechazan_en_cualquier_nivel(client, jobs, fake_yahoo, config):
    """El contrato de H13 («E, V, step… → 422, también dentro de config») vale a cualquier
    profundidad, con el mensaje que explica por qué son fijos."""
    r = client.post(WALKFORWARD, json={"config": config})
    assert r.status_code == 422, r.text
    message = r.json()["error"]["message"]
    assert "504 observaciones de estimación y 126 de evaluación" in message
    assert "H13" in message
    assert_nothing_started(jobs, fake_yahoo)


def test_rejilla_rechaza_campos_anidados_desconocidos(client, fake_yahoo):
    r = client.post(THRESHOLDS, json={"config": pair_config(costs={"comission_bps": 40})})
    unknown_field(r, "config.costs.comission_bps")
    r = client.post(
        THRESHOLDS,
        json={"config": pair_config(strategy={"beta_recalibration": {"windw": 120}})},
    )
    unknown_field(r, "config.strategy.beta_recalibration.windw")
    assert fake_yahoo.calls == []


@pytest.mark.parametrize(
    ("extra", "path"),
    [
        ({"analysis": {"fdr_metod": "by"}}, "analysis.fdr_metod"),
        ({"strategy": {"entry_Z": 1.5}}, "strategy.entry_Z"),
        ({"costs": {"slipage_bps_equity": 50}}, "costs.slipage_bps_equity"),
    ],
    ids=["metodo_fdr", "umbral", "costes"],
)
def test_ranking_rechaza_campos_anidados_desconocidos(client, jobs, fake_yahoo, extra, path):
    unknown_field(client.post(RANK, json=rank_body(**extra)), path)
    assert_nothing_started(jobs, fake_yahoo)


def test_ranking_rechaza_campos_desconocidos_en_la_serie(client, jobs, fake_yahoo):
    body = rank_body()
    body["series"][0]["ref"]["snapshotid"] = "x"
    unknown_field(client.post(RANK, json=body), "series.0.ref.snapshotid")
    assert_nothing_started(jobs, fake_yahoo)


def test_el_metodo_bien_escrito_sigue_funcionando(client, jobs):
    """Control: con la clave correcta el trabajo se crea y usa BY."""
    r = client.post(RANK, json=rank_body(analysis={"fdr_method": "by"}))
    assert r.status_code == 202, r.text
    job_id = r.json()["job_id"]
    jobs.wait(job_id, timeout=TIMEOUT)
    job = client.get(f"/api/jobs/{job_id}").json()
    assert job["status"] == "completado", job
    assert job["result"]["config"]["analysis"]["fdr_method"] == "by"


# --------------------------------------------------------------------------- fases 2 y 3


def test_backtest_y_analisis_rechazan_campos_anidados_desconocidos(client, fake_yahoo):
    r = client.post("/api/backtest", json=pair_config(costs={"slipage_bps_equity": 50}))
    unknown_field(r, "costs.slipage_bps_equity")
    r = client.post("/api/pairs/analyze", json=pair_config(analysis={"alpha": 0.1}))
    unknown_field(r, "analysis.alpha")
    assert fake_yahoo.calls == []


def test_estudios_rechazan_campos_anidados_desconocidos(client):
    r = client.post("/api/studies", json={"config": pair_config(strategy={"stop": 4.0})})
    unknown_field(r, "config.strategy.stop")
    r = client.post("/api/studies", json={"config": pair_config()})
    assert r.status_code == 201, r.text
    study_id = r.json()["study"]["id"]
    put = f"/api/studies/{study_id}/config"
    r = client.put(put, json={"strategy": {"beta_recalibration": {"window": 252, "evry": 5}}})
    unknown_field(r, "strategy.beta_recalibration.evry")
    record = {
        "k_evaluated": 1,
        "entry_values": [2.0],
        "exit_values": [0.5],
        "chosen": {"entry_z": 2.0, "exit_z": 0.5, "stop_z": 3.5, "stopz": 4},
        "previous": {"entry_z": 2.0, "exit_z": 0.5, "stop_z": 3.5},
        "evaluated_config_hash": "a" * 64,
        "pair_key": "yahoo:KO|yahoo:PEP",
        "pair_label": "KO/PEP",
        "applied": {"entry_z": 2.0, "exit_z": 0.5, "stop_z": 3.5},
    }
    r = client.put(put, json={"threshold_tuning": record})
    unknown_field(r, "threshold_tuning.chosen.stopz")
    # Nada de lo anterior llegó al estudio.
    assert client.get(f"/api/studies/{study_id}").json()["study"]["changes"] == []


def test_la_configuracion_devuelta_se_reenvia_tal_cual(client):
    """Ida y vuelta: la configuración fijada que devuelve el laboratorio (con instantáneas,
    división congelada, semillas y metadatos de las series) no tiene campos desconocidos."""
    r = client.post("/api/pairs/analyze", json=pair_config())
    assert r.status_code == 200, r.text
    fixed = r.json()["config"]
    assert fixed["frozen_split"] is not None and fixed["series"]
    r = client.post("/api/backtest", json=fixed)
    assert r.status_code == 200, r.text
    assert r.json()["config"]["config_hash"] == fixed["config_hash"]
    r = client.post(THRESHOLDS, json={"config": fixed})
    assert r.status_code == 200, r.text


def test_los_metadatos_de_las_series_admiten_claves_nuevas(client):
    """``series`` (metadatos informativos, fuera del hash) no es un parámetro: una clave que
    el laboratorio aún no conoce no impide reenviar la configuración."""
    fixed = client.post("/api/pairs/analyze", json=pair_config()).json()["config"]
    fixed["series"][0]["nota_futura"] = "texto"
    r = client.post("/api/backtest", json=fixed)
    assert r.status_code == 200, r.text


# ------------------------------------------------- avance_config.json en cualquier ruta (H84)


def _avance_config(client) -> dict[str, Any]:
    """El ``SINTETICO_avance_config.json`` del ZIP del avance, tal cual: el run_config.json base
    más la clave informativa ``avance_por_ventanas`` (504/126/126 y su nota)."""
    r = client.post(
        WALKFORWARD_EXPORT,
        json={"config": pair_config("SINT-COI-A", "SINT-COI-B", provider="synthetic")},
    )
    assert r.status_code == 200, r.text
    with zipfile.ZipFile(io.BytesIO(r.content)) as zf:
        config = json.loads(zf.read(f"SINTETICO_{CONFIG_FILE}"))
    assert set(config[CONFIG_KEY]) == {
        "observaciones_estimacion",
        "observaciones_evaluacion",
        "paso",
        "nota",
    }
    return config


def test_avance_config_se_reenvia_tal_cual_a_cualquier_ruta(client, jobs):
    """Cierre de la fase 4 (H84): en 7a25e7d el avance_config.json exportado se podía enviar tal
    cual a /pairs/analyze, /backtest y /backtest/thresholds (200); H52 lo convirtió en 422
    «avance_por_ventanas: campo no permitido», aunque su LEEME lo describe «como
    run_config.json». La clave informativa con los tamaños fijos se descarta en todas las rutas
    que reciben una configuración, sin cambiar el hash."""
    config = _avance_config(client)
    base = {k: v for k, v in config.items() if k != CONFIG_KEY}
    expected = config["config_hash"]

    r = client.post("/api/pairs/analyze", json=config)
    assert r.status_code == 200, r.text
    assert r.json()["config"]["config_hash"] == expected
    assert CONFIG_KEY not in r.json()["config"]
    r = client.post("/api/backtest", json=config)
    assert r.status_code == 200, r.text
    assert r.json()["config"]["config_hash"] == expected
    # Mismo resultado que con el run_config.json base.
    assert r.json()["segments"] == client.post("/api/backtest", json=base).json()["segments"]
    r = client.post(THRESHOLDS, json={"config": config})
    assert r.status_code == 200, r.text
    r = client.post(COMPARE, json={"configs": [config, base]})
    assert r.status_code == 202, r.text
    jobs.wait(r.json()["job_id"], timeout=TIMEOUT)
    r = client.post("/api/studies", json={"config": config})
    assert r.status_code == 201, r.text
    assert r.json()["study"]["config"]["config_hash"] == expected


@pytest.mark.parametrize(
    "route", ["/api/pairs/analyze", "/api/backtest", THRESHOLDS, "/api/studies"]
)
def test_avance_config_editado_no_pasa_en_silencio(client, route):
    """Sin reabrir la puerta de H52: con otro tamaño, 422 con el mensaje de H13 (nunca se
    calcula creyendo que se usó otra ventana); con otra clave dentro, «campo no permitido»."""
    config = _avance_config(client)
    bare = route in ("/api/pairs/analyze", "/api/backtest")  # el cuerpo ES la configuración
    prefix = "" if bare else "config."

    def send(cfg: dict[str, Any]):
        return client.post(route, json=cfg if bare else {"config": cfg})

    edited = {**config, CONFIG_KEY: {**config[CONFIG_KEY], "paso": 63}}
    r = send(edited)
    assert r.status_code == 422, r.text
    message = r.json()["error"]["message"]
    assert f"«{CONFIG_KEY}.paso» no se admite" in message
    assert message.endswith("(decisión H13).")
    inner = {**config, CONFIG_KEY: {**config[CONFIG_KEY], "ventanas": 3}}
    unknown_field(send(inner), f"{prefix}{CONFIG_KEY}")
    # Una clave mal escrita junto a la informativa sigue dando «campo no permitido».
    typo = {**config, "costs": {**config["costs"], "slipage_bps_equity": 50}}
    unknown_field(send(typo), f"{prefix}costs.slipage_bps_equity")
