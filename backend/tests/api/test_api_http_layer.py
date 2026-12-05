"""Capa HTTP de la API (revisión adversarial de la fase 2): origen de las peticiones que cambian
datos, preflight CORS en español, tamaño de los cuerpos JSON, charset y compresión."""

from __future__ import annotations

from api_support import pair_config

CSV_MINE = b"date,close\n2020-01-01,10\n2020-01-02,11\n2020-01-03,12\n"
CSV_EVIL = b"date,close\n2020-01-01,1\n2020-01-02,999\n"
FORM = {"symbol": "MIO", "currency": "USD", "asset_class": "accion", "price_type": "cierre"}


def _upload(client, content: bytes, headers: dict | None = None):
    return client.post(
        "/api/data/csv",
        files={"file": ("mio.csv", content, "text/csv")},
        data=FORM,
        headers=headers or {},
    )


def test_foreign_page_cannot_replace_a_csv(client) -> None:
    """Regresión: un POST multipart desde otra página (sin preflight) reemplazaba el CSV."""
    assert _upload(client, CSV_MINE).status_code == 200
    r = _upload(client, CSV_EVIL, {"Origin": "http://evil.example"})
    assert r.status_code == 403
    err = r.json()["error"]
    assert err["code"] == "ORIGEN_NO_PERMITIDO" and "MRLAB_CORS_ORIGINS" in err["message"]
    loaded = client.post(
        "/api/data/load",
        json={"provider": "csv", "symbols": ["MIO"], "start": "2020-01-01", "end": "2020-01-31"},
    ).json()
    assert loaded["series"][0]["n_obs"] == 3  # sigue siendo el archivo del usuario


def test_allowed_and_same_origin_requests_pass(client) -> None:
    assert _upload(client, CSV_MINE, {"Origin": "http://localhost:5173"}).status_code == 200
    assert _upload(client, CSV_MINE, {"Origin": "http://testserver"}).status_code == 200
    r = client.post(
        "/api/studies", json={"config": pair_config()}, headers={"Origin": "http://evil.example"}
    )
    assert r.status_code == 403
    # Las lecturas no cambian nada: no se bloquean (CORS decide si el navegador las deja leer).
    assert client.get("/api/health", headers={"Origin": "http://evil.example"}).status_code == 200


def test_rejected_preflight_is_spanish_json(client) -> None:
    """Regresión: el preflight rechazado respondía «Disallowed CORS origin» en texto plano."""
    r = client.options(
        "/api/data/load",
        headers={"Origin": "http://evil.com", "Access-Control-Request-Method": "POST"},
    )
    assert r.status_code == 400
    assert r.headers["content-type"].startswith("application/json")
    err = r.json()["error"]
    assert err["code"] == "ORIGEN_NO_PERMITIDO" and "preflight" in err["message"]
    r = client.options(
        "/api/data/load",
        headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "PATCH"},
    )
    assert r.status_code == 400 and r.json()["error"]["code"] == "PREFLIGHT_RECHAZADO"
    ok = client.options(
        "/api/data/load",
        headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "POST"},
    )
    assert ok.status_code == 200


def test_huge_json_body_is_413_in_spanish(client) -> None:
    """Regresión: los cuerpos JSON no tenían límite (un estudio de 40 MB con test_history)."""
    big = pair_config(test_history=["a" * 64] * 20_000)  # ≈ 1,4 MB
    r = client.post("/api/studies", json={"config": big})
    assert r.status_code == 413
    assert r.json()["error"]["code"] == "CUERPO_DEMASIADO_GRANDE"
    assert client.get("/api/studies").json() == []


def test_json_responses_declare_utf8(client) -> None:
    """Regresión: sin charset, Windows PowerShell 5.1 mostraba «cointegraciÃ³n»."""
    for r in (
        client.get("/api/health"),
        client.post("/api/pairs/analyze", json={}),  # 422
        client.get("/api/no-existe"),  # 404
    ):
        assert r.headers["content-type"] == "application/json; charset=utf-8", r.url
    spec = client.get("/openapi.json").json()
    content = spec["paths"]["/api/health"]["get"]["responses"]["200"]["content"]
    assert list(content) == ["application/json"]  # el esquema no cambia


def test_non_finite_values_are_null_not_500(client) -> None:
    """Regresión: con una clase de respuesta propia, un -inf (estadístico de Engle–Granger de un
    par perfectamente colineal) hacía fallar la serialización → 500. Debe salir ``null``."""
    import numpy as np
    import pandas as pd

    idx = pd.bdate_range("2015-01-01", periods=1200)
    walk = np.exp(np.cumsum(np.random.default_rng(1).normal(0, 0.01, len(idx)))) * 50
    for symbol, values in (("DOBLE", 2 * walk), ("BASE", walk)):
        text = "date,close\n" + "\n".join(
            f"{d.date()},{float(v)!r}" for d, v in zip(idx, values, strict=True)
        )
        r = client.post(
            "/api/data/csv",
            files={"file": (f"{symbol}.csv", text.encode(), "text/csv")},
            data={**FORM, "symbol": symbol},
        )
        assert r.status_code == 200, r.text
    leg = {"provider": "csv", "start": "2015-01-01", "end": "2019-12-31"}
    cfg = {"pair": {"a": {**leg, "symbol": "DOBLE"}, "b": {**leg, "symbol": "BASE"}}}
    r = client.post("/api/pairs/analyze", json=cfg)
    assert r.status_code == 200, r.text[:300]
    assert r.headers["content-type"] == "application/json; charset=utf-8"
    assert "Infinity" not in r.text and "NaN" not in r.text
    stats = [row["statistic"] for row in r.json()["analysis"]["eg"]]
    assert None in stats  # -inf → null
    assert client.post("/api/backtest", json=cfg).status_code == 200


def test_dns_rebinding_host_is_rejected(client) -> None:
    """Regresión: con «Host: evil.example:8771» y el mismo Origin, la petición pasaba como «mismo
    origen» (DNS rebinding) y podía subir CSV, crear o borrar estudios y leer las respuestas."""
    headers = {"Host": "evil.example:8771", "Origin": "http://evil.example:8771"}
    r = _upload(client, CSV_MINE, headers)
    assert r.status_code == 400
    err = r.json()["error"]
    assert err["code"] == "HOST_NO_PERMITIDO" and "MRLAB_ALLOWED_HOSTS" in err["message"]
    assert client.get("/api/studies", headers={"Host": "evil.example"}).status_code == 400
    for host in ("localhost:8000", "127.0.0.1:8000", "[::1]:8000", "LOCALHOST"):
        assert client.get("/api/health", headers={"Host": host}).status_code == 200, host


def test_allowed_hosts_star_disables_the_check(lab_settings, registry) -> None:
    from fastapi.testclient import TestClient

    from mrlab.api.main import create_app
    from mrlab.api.middleware import host_name

    assert host_name("[::1]:8000") == "::1" and host_name("Mi-PC.local:80") == "mi-pc.local"
    settings = lab_settings.model_copy(update={"allowed_hosts": "*"})
    with TestClient(create_app(settings, registry)) as c:
        assert c.get("/api/health", headers={"Host": "192.168.1.20:8000"}).status_code == 200
