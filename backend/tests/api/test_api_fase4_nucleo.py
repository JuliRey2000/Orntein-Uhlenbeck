"""Rutas existentes con los campos nuevos del núcleo de la fase 4 (verificación).

Las rutas de la fase 3 aceptan ya ``strategy.beta_recalibration`` y ``analysis.fdr_family``
(WP0) y el núcleo las aplica (WP2, WP3). Estas pruebas comprueban que ninguna ruta existente
falla con ellas (sin 500 ni JSON inválido) y que los errores nuevos llegan como 400 en español.
Las rutas propias de la fase 4 (ranking, avance, rejilla) son de los paquetes de la API."""

from __future__ import annotations

import io
import json
import zipfile
from typing import Any

from api_support import pair_config

SYMBOLS = ("KO", "PEP")
RECALIBRATION = {"beta_recalibration": {"window": 252, "every": 21}}


def strict_json(response) -> Any:
    def reject(token: str) -> Any:
        raise AssertionError(f"La respuesta contiene {token}, que no es JSON válido")

    return json.loads(response.text, parse_constant=reject)


def _own_pvalues(client) -> list[float]:
    r = client.post("/api/pairs/analyze", json=pair_config(*SYMBOLS))
    assert r.status_code == 200, r.text
    tests = strict_json(r)["analysis"]["eg"]
    assert [t["direction"] for t in tests] == ["a_sobre_b", "b_sobre_a"]
    return [tests[0]["pvalue"], tests[1]["pvalue"]]


def test_backtest_con_recalibracion_responde_json_valido(client):
    """``POST /backtest`` con la recalibración: 200, JSON estricto y las columnas diarias del
    β por tramos en validación (no en formación)."""
    r = client.post("/api/backtest", json=pair_config(*SYMBOLS, strategy=RECALIBRATION))
    assert r.status_code == 200, r.text
    body = strict_json(r)
    assert body["strategy_allowed"], "KO/PEP del proveedor falso debe permitir operar"
    segments = body["segments"]
    validation = segments["validacion"]["daily"]["columns"]
    assert {"beta", "tramo", "z_tramo"} <= set(validation)
    assert "beta" not in segments["formacion"]["daily"]["columns"]


def test_recalibracion_con_z_movil_es_un_400_en_espanol(client):
    strategy = {**RECALIBRATION, "zscore_mode": "movil"}
    r = client.post("/api/backtest", json=pair_config(*SYMBOLS, strategy=strategy))
    assert r.status_code == 400, r.text
    error = r.json()["error"]
    assert error["code"] == "RECALIBRACION_CON_Z_MOVIL"
    assert "móvil" in error["message"]


def test_exportacion_e_informe_con_recalibracion(client):
    """``POST /export`` y ``POST /report`` con la recalibración: el ZIP añade los dos archivos
    del modo recalibrado y el informe se genera."""
    cfg = pair_config(*SYMBOLS, strategy=RECALIBRATION)
    r = client.post("/api/export", json={"config": cfg})
    assert r.status_code == 200, r.text
    with zipfile.ZipFile(io.BytesIO(r.content)) as zf:
        names = zf.namelist()
    assert any(n.endswith("recalibraciones.csv") for n in names)
    assert any(n.endswith("rebalanceos.csv") for n in names)
    r = client.post("/api/report", json={"config": cfg})
    assert r.status_code == 200, r.text


def test_familia_fdr_en_el_analisis_y_familia_que_no_coincide(client):
    """``analysis.fdr_family`` con los p propios del par: 200; con otros p propios:
    400 ``FAMILIA_FDR_NO_COINCIDE``."""
    own = _own_pvalues(client)
    family = {"ranking_hash": "ab" * 32, "pvalues": [*own, 1.0, 1.0, 0.5, 0.9]}
    r = client.post(
        "/api/pairs/analyze", json=pair_config(*SYMBOLS, analysis={"fdr_family": family})
    )
    assert r.status_code == 200, r.text
    strict_json(r)
    wrong = {**family, "pvalues": [0.5, 0.5, 1.0, 1.0, 0.5, 0.9]}
    r = client.post(
        "/api/pairs/analyze", json=pair_config(*SYMBOLS, analysis={"fdr_family": wrong})
    )
    assert r.status_code == 400, r.text
    assert r.json()["error"]["code"] == "FAMILIA_FDR_NO_COINCIDE"
