"""API con el universo SINT-UNI y el escenario «cambio de β» (fase 4, WP7, decisión H21).

Solo rutas existentes: carga por la caché, búsqueda, ejemplos y generador SINTÉTICO. La ruta de
la verdad del generador (``GET /api/universe/synthetic``) es de WP8b.
"""

from __future__ import annotations

from mrlab.data.providers.synthetic import UNIVERSE_SYMBOLS

FULL = {"start": "2018-01-01", "end": "2023-09-29"}


def test_carga_del_universo_sintetico_por_la_cache(client):
    r = client.post(
        "/api/data/load", json={"symbols": list(UNIVERSE_SYMBOLS), "provider": "synthetic", **FULL}
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["synthetic"] is True
    series = body["series"]
    assert [m["asset"]["symbol"] for m in series] == list(UNIVERSE_SYMBOLS)
    for k, meta in enumerate(series, start=1):
        assert meta["asset"]["origin"] == "SINTETICO" and meta["price_type"] == "sintetico"
        assert meta["asset"]["name"] == f"SINTÉTICO — universo de demostración, serie {k:02d}"
        assert meta["snapshot_id"] and meta["n_obs"] == 1500 and meta["seed"] == 7
    again = client.post(
        "/api/data/load", json={"symbols": [UNIVERSE_SYMBOLS[6]], "provider": "synthetic", **FULL}
    ).json()
    assert again["series"][0]["snapshot_id"] == series[6]["snapshot_id"]


def test_busqueda_y_ejemplo_sint_rup(client):
    r = client.get("/api/assets/search", params={"q": "universo", "provider": "synthetic"})
    assert r.status_code == 200
    assert [a["symbol"] for a in r.json()] == list(UNIVERSE_SYMBOLS)
    examples = {e["key"]: e for e in client.get("/api/examples").json()}
    rup = examples["sint_rup"]
    assert (rup["symbol_a"], rup["symbol_b"], rup["synthetic"]) == (
        "SINT-RUP-A",
        "SINT-RUP-B",
        True,
    )
    r = client.post(
        "/api/data/load",
        json={"symbols": ["SINT-RUP-A", "SINT-RUP-B"], "provider": "synthetic", **FULL},
    )
    assert r.status_code == 200, r.text
    assert all(m["asset"]["origin"] == "SINTETICO" for m in r.json()["series"])


def test_generador_con_el_escenario_cambio_de_beta(client):
    r = client.post("/api/data/synthetic", json={"scenario": "cambio_beta", "seed": 3})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["synthetic"] is True and body["scenario"] == "cambio_beta"
    assert body["scenario_label"] == "Par con cambio de β"
    params = body["params"]
    assert (params["beta"], params["beta_after"], params["shift_fraction"]) == (1.0, 1.4, 0.75)
    assert (params["ou_lambda"], params["ou_sigma"]) == (0.1, 0.004)
    assert body["a"]["snapshot_id"] and body["a"]["asset"]["symbol"].startswith("SINT-U")
    assert "β pasa a β′ = 1,4" in body["a"]["source_note"]
    # Los demás escenarios no llevan los campos del cambio de β (los parámetros de la fase 3).
    other = client.post("/api/data/synthetic", json={"scenario": "cointegrado", "seed": 3}).json()
    assert "beta_after" not in other["params"] and "shift_fraction" not in other["params"]
