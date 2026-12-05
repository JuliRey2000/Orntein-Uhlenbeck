"""Informe HTML por la API: POST /api/report y GET /api/studies/{id}/report.

Mismas reglas que la exportación (la prueba solo dentro de un estudio, periodo reservado F25) y
los mismos bytes que el informe.html del ZIP.
"""

from __future__ import annotations

import io
import re
import zipfile

from api_support import pair_config

from mrlab import DISCLAIMER
from mrlab.reporting.html_report import CONTENT_SECURITY_POLICY, plotly_js


def members(content: bytes) -> dict[str, bytes]:
    with zipfile.ZipFile(io.BytesIO(content)) as zf:
        return {name: zf.read(name) for name in zf.namelist()}


def report(client, config: dict):
    return client.post("/api/report", json={"config": config})


def _code(response) -> str:
    return response.json()["error"]["code"]


def metric_columns(text: str) -> list[str]:
    """Columnas de segmento de la tabla de métricas del informe."""
    match = re.search(r'<table class="tabla-metricas"><thead><tr>(.*?)</tr>', text)
    assert match is not None
    return re.findall(r"<th>(.*?)</th>", match.group(1))[1:-1]


def test_report_is_html_inline_deterministic_and_equal_to_the_zip(client) -> None:
    first = report(client, pair_config())
    assert first.status_code == 200, first.text
    assert first.headers["content-type"] == "text/html; charset=utf-8"
    assert first.headers["content-disposition"] == 'inline; filename="informe.html"'
    assert first.headers["content-security-policy"] == CONTENT_SECURITY_POLICY
    assert first.headers["x-content-type-options"] == "nosniff"
    second = report(client, pair_config())
    assert first.content == second.content
    exported = client.post("/api/export", json={"config": pair_config()})
    assert members(exported.content)["informe.html"] == first.content
    text = first.text
    assert DISCLAIMER in text and "SINTÉTICO" not in text.replace(plotly_js(), "")
    assert '<body class="historico">' in text and "KO / PEP" in text


def test_report_rejects_include_test(client) -> None:
    r = report(client, pair_config(include_test=True))
    assert r.status_code == 400
    assert _code(r) == "PRUEBA_SOLO_EN_ESTUDIO"
    assert r.json()["error"]["message"].startswith("El informe no ejecuta el periodo de prueba")


def test_report_rejects_unknown_fields_and_bad_config(client) -> None:
    r = client.post("/api/report", json={"config": pair_config(), "excel_es": True})
    assert r.status_code == 422
    r = client.post("/api/report", json={"config": pair_config("NO_EXISTE", "PEP")})
    assert r.status_code >= 400 and "error" in r.json()


def test_synthetic_report_is_named_and_marked(client) -> None:
    cfg = pair_config("SINT-COI-A", "SINT-COI-B", provider="synthetic")
    for leg in ("a", "b"):
        cfg["pair"][leg].update(start="2018-01-01", end="2023-06-30")
    r = report(client, cfg)
    assert r.status_code == 200, r.text
    assert r.headers["content-disposition"] == 'inline; filename="SINTETICO_informe.html"'
    assert "<title>SINTÉTICO — " in r.text and 'class="banda-sintetico"' in r.text
    zipped = members(client.post("/api/export", json={"config": cfg}).content)
    assert zipped["SINTETICO_informe.html"] == r.content


def test_report_respects_a_reserved_test_period(client) -> None:
    """F25: el informe no puede mostrar la prueba aún no ejecutada de un estudio del par."""
    created = client.post("/api/studies", json={"config": pair_config()})
    assert created.status_code == 201, created.text
    wide = pair_config(analysis={"split": {"train": 0.6, "validation": 0.4, "test": 0.0}})
    r = report(client, wide)
    assert r.status_code == 400 and _code(r) == "PERIODO_DE_PRUEBA_RESERVADO"


def test_study_report_before_and_after_the_test(client) -> None:
    created = client.post("/api/studies", json={"config": pair_config(), "name": "Informe"})
    assert created.status_code == 201, created.text
    study_id = created.json()["study"]["id"]

    before = client.get(f"/api/studies/{study_id}/report")
    assert before.status_code == 200, before.text
    assert before.headers["content-disposition"] == 'inline; filename="informe.html"'
    assert "Los gráficos con fechas terminan el" in before.text
    assert metric_columns(before.text) == ["Formación", "Validación"]
    assert client.get(f"/api/studies/{study_id}").json()["test_viewed"] is False

    assert client.post(f"/api/studies/{study_id}/test").status_code == 200
    after = client.get(f"/api/studies/{study_id}/report")
    assert after.status_code == 200
    assert metric_columns(after.text) == ["Formación", "Validación", "Prueba"]
    assert "Prueba contaminada: no" in after.text
    assert after.content == client.get(f"/api/studies/{study_id}/report").content
    zipped = members(client.get(f"/api/studies/{study_id}/export").content)
    assert zipped["informe.html"] == after.content


def test_study_report_unknown_id(client) -> None:
    r = client.get(f"/api/studies/{'0' * 32}/report")
    assert r.status_code == 404 and _code(r) == "ESTUDIO_NO_ENCONTRADO"


def test_report_from_a_foreign_page_is_refused(client) -> None:
    r = client.post(
        "/api/report", json={"config": pair_config()}, headers={"Origin": "https://ajena.example"}
    )
    assert r.status_code == 403 and _code(r) == "ORIGEN_NO_PERMITIDO"


def test_report_routes_are_documented(client) -> None:
    spec = client.get("/openapi.json").json()
    post = spec["paths"]["/api/report"]["post"]
    assert "text/html" in post["responses"]["200"]["content"]
    assert {"400", "403", "413", "422"} <= set(post["responses"])
    get = spec["paths"]["/api/studies/{study_id}/report"]["get"]
    assert "text/html" in get["responses"]["200"]["content"]
    assert re.search(r"informe", spec["paths"]["/api/export"]["post"]["description"])
