"""PUT /studies/{id}/config: familia del ranking y cambios simultáneos (revisión de la fase 4,
decisión H55).

- Un cambio del análisis que deja ``analysis.fdr_family`` se comprueba con los datos fijados
  del estudio, como al crearlo: si la familia ya no es la del par (o es inventada) responde
  400 FAMILIA_FDR_NO_COINCIDE y el estudio no cambia. Antes se guardaba, y después /report,
  /export y /test respondían 400 sin que el estudio se pudiera usar.
- Dos PUT simultáneos de la misma sección no se pisan: la mezcla con la configuración guardada
  ocurre dentro del lock del estudio.
"""

from __future__ import annotations

import json
import threading
import time
from typing import Any

from api_support import pair_config

import mrlab.api.routers.studies as studies_router

SYMBOLS = ("KO", "PEP")


def strict_json(response) -> Any:
    def reject(token: str) -> Any:
        raise AssertionError(f"La respuesta contiene {token}, que no es JSON válido")

    return json.loads(response.text, parse_constant=reject)


def _own_family(client) -> dict[str, Any]:
    r = client.post("/api/pairs/analyze", json=pair_config(*SYMBOLS))
    assert r.status_code == 200, r.text
    tests = strict_json(r)["analysis"]["eg"]
    own = [tests[0]["pvalue"], tests[1]["pvalue"]]
    return {"ranking_hash": "ab" * 32, "pvalues": [*own, 1.0, 1.0, 0.5, 0.9]}


def _create(client, **kwargs) -> dict[str, Any]:
    r = client.post("/api/studies", json={"config": pair_config(*SYMBOLS, **kwargs)})
    assert r.status_code == 201, r.text
    return strict_json(r)["study"]


def _unchanged(client, study: dict[str, Any]) -> None:
    now = client.get(f"/api/studies/{study['id']}").json()["study"]
    assert now["config"] == study["config"]
    assert now["changes"] == study["changes"]


def test_un_cambio_del_analisis_que_rompe_la_familia_es_400_y_no_cambia_nada(client):
    family = _own_family(client)
    study = _create(client, analysis={"fdr_family": family})
    put = f"/api/studies/{study['id']}/config"
    # Con spread en precios, los p-values de Engle–Granger del par ya no son los de la familia.
    r = client.put(put, json={"analysis": {"spread_type": "precio"}})
    assert r.status_code == 400, r.text
    err = r.json()["error"]
    assert err["code"] == "FAMILIA_FDR_NO_COINCIDE"
    assert "fdr_family = null" in err["message"]
    _unchanged(client, study)
    # El estudio sigue utilizable.
    assert client.get(f"/api/studies/{study['id']}/report").status_code == 200
    # Quitar la familia a la vez que se cambia el análisis sí se puede.
    r = client.put(put, json={"analysis": {"spread_type": "precio", "fdr_family": None}})
    assert r.status_code == 200, r.text
    assert r.json()["study"]["config"]["analysis"].get("fdr_family") is None
    assert client.get(f"/api/studies/{study['id']}/report").status_code == 200


def test_una_familia_inventada_se_rechaza_como_al_crear(client):
    """POST /studies la rechaza; PUT /studies/{id}/config también (antes la guardaba)."""
    family = _own_family(client)
    wrong = {**family, "pvalues": [0.5, 0.5, 1.0, 1.0, 0.5, 0.9]}
    r = client.post(
        "/api/studies", json={"config": pair_config(*SYMBOLS, analysis={"fdr_family": wrong})}
    )
    assert r.status_code == 400 and r.json()["error"]["code"] == "FAMILIA_FDR_NO_COINCIDE"
    study = _create(client)
    r = client.put(f"/api/studies/{study['id']}/config", json={"analysis": {"fdr_family": wrong}})
    assert r.status_code == 400, r.text
    assert r.json()["error"]["code"] == "FAMILIA_FDR_NO_COINCIDE"
    _unchanged(client, study)
    # La familia propia del par sí se acepta.
    r = client.put(f"/api/studies/{study['id']}/config", json={"analysis": {"fdr_family": family}})
    assert r.status_code == 200, r.text
    assert r.json()["study"]["config"]["analysis"]["fdr_family"]["pvalues"] == family["pvalues"]


def test_un_cambio_de_la_estrategia_no_vuelve_a_analizar(client, fake_yahoo):
    """Sin cambio del análisis no hace falta comprobar la familia (ni leer datos)."""
    study = _create(client, analysis={"fdr_family": _own_family(client)})
    calls = len(fake_yahoo.calls)
    r = client.put(f"/api/studies/{study['id']}/config", json={"strategy": {"entry_z": 2.25}})
    assert r.status_code == 200, r.text
    assert len(fake_yahoo.calls) == calls


def test_dos_cambios_simultaneos_de_la_misma_seccion_no_se_pisan(client, monkeypatch):
    """Antes la API leía el estudio y mezclaba la sección FUERA del lock: dos PUT simultáneos
    de strategy (uno con entry_z, otro con exit_z) partían de la misma configuración y la
    segunda escritura borraba el cambio de la primera. Una pausa dentro de la mezcla hace que
    las dos peticiones se solapen siempre."""
    study = _create(client)
    put = f"/api/studies/{study['id']}/config"
    real_merge = studies_router._merge

    def slow_merge(*args, **kwargs):
        time.sleep(0.2)
        return real_merge(*args, **kwargs)

    monkeypatch.setattr(studies_router, "_merge", slow_merge)
    responses: dict[str, Any] = {}

    def send(name: str, body: dict[str, Any]) -> None:
        responses[name] = client.put(put, json=body)

    threads = [
        threading.Thread(target=send, args=("entrada", {"strategy": {"entry_z": 2.25}})),
        threading.Thread(target=send, args=("salida", {"strategy": {"exit_z": 0.25}})),
    ]
    for t in threads:
        t.start()
        time.sleep(0.05)
    for t in threads:
        t.join(timeout=30)
    assert all(r.status_code == 200 for r in responses.values()), responses
    final = client.get(put.removesuffix("/config")).json()["study"]
    strategy = final["config"]["strategy"]
    assert (strategy["entry_z"], strategy["exit_z"]) == (2.25, 0.25)
    assert [c["fields"] for c in final["changes"]] == [
        ["strategy.entry_z"],
        ["strategy.exit_z"],
    ]
