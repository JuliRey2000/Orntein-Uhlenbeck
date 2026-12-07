"""Contrato común de la API en la fase 4 (WP8a).

- Con β fijo, las respuestas de las rutas existentes son las de la fase 3 (las referencias del
  frontend) más campos nuevos vacíos: ``notes = []`` y ``rebalancing = null``. Los únicos campos
  nuevos con valor son ``CompareResult.kind`` («comparacion», decisión H12). El trabajo de la
  comparación lleva además ``detail = null`` (resumen del resultado, solo lo dan los rankings;
  H60).
- Con β recalibrado, cada segmento de backtest fuera de formación expone ``rebalancing``
  (tabla de tramos, rebalanceos por operación y su coste).
- Las notas de procedencia (``RunResult.notes``) llegan al análisis, al backtest y a cada fila
  de la comparación.
- Los 400 de las rutas que reciben RunConfigIn, StrategyParams o AnalysisPatch documentan los
  códigos nuevos y los devuelven; un cambio rechazado no estropea el estudio guardado.
- ``ExitReason`` describe la prioridad real del motor (``EXIT_PRIORITY``).
- Ninguna ruta actual recibe un backtest con ``segment = None`` (solo el avance por ventanas,
  que tiene su propio DTO)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from api_support import pair_config

from mrlab.analysis.runner import FAMILY_NOTE, SELECTION_NOTE, run_pair
from mrlab.api.dto import RunConfigIn, core_config
from mrlab.api.schemas import STRATEGY_CODES
from mrlab.config import BACKEND_ROOT
from mrlab.domain.models import Segment
from mrlab.strategy.state_machine import EXIT_PRIORITY, ExitReason

FIXTURES = BACKEND_ROOT.parent / "frontend" / "src" / "tabs"
SYMBOLS = ("KO", "PEP")
RECALIBRATION = {"beta_recalibration": {"window": 252, "every": 21}}
NEW_CODES = (
    "CONFIGURACION_ESTRATEGIA_INVALIDA",
    "RECALIBRACION_CON_Z_MOVIL",
    "FAMILIA_FDR_NO_COINCIDE",
    "CONFIGURACION_ANALISIS_INVALIDA",
)
TIMEOUT = 120


def strict_json(response) -> Any:
    def reject(token: str) -> Any:
        raise AssertionError(f"La respuesta contiene {token}, que no es JSON válido")

    return json.loads(response.text, parse_constant=reject)


def fixture(path: str) -> Any:
    return json.loads(Path(FIXTURES / path).read_text(encoding="utf-8"))


#: Mapas libres (sus claves son datos, no campos): no se comparan.
FREE_MAPS = frozenset({"seeds", "integration"})
#: Campos del RunConfig añadidos en WP0 (null sin la fase 4); las referencias son anteriores.
WP0_CONFIG_FIELDS = frozenset(
    {"analysis.fdr_family", "selection_record", "strategy.beta_recalibration", "threshold_tuning"}
)


def new_fields(actual: Any, reference: Any, path: str = "") -> dict[str, Any]:
    """Campos de ``actual`` que no están en la referencia (``ruta → valor``). Falla si a
    ``actual`` le falta alguno de la referencia. Las listas se comparan por su primer elemento."""
    out: dict[str, Any] = {}
    if path.rsplit(".", 1)[-1] in FREE_MAPS:
        return out
    if isinstance(actual, dict) and isinstance(reference, dict):
        missing = sorted(set(reference) - set(actual))
        assert not missing, f"{path or '.'}: faltan los campos {missing}"
        for key, value in actual.items():
            where = f"{path}.{key}" if path else key
            if key in reference:
                out.update(new_fields(value, reference[key], where))
            else:
                out[where] = value
    elif isinstance(actual, list) and isinstance(reference, list) and actual and reference:
        out.update(new_fields(actual[0], reference[0], f"{path}[0]"))
    return out


def assert_only_empty_additions(added: dict[str, Any], expected: dict[str, Any]) -> None:
    """Fuera de la configuración, los campos nuevos son exactamente ``expected``; dentro, solo
    los de WP0 y con valor null."""
    in_config = {k: v for k, v in added.items() if k.startswith("config.") or ".config." in k}
    assert {k: v for k, v in added.items() if k not in in_config} == expected
    for key, value in in_config.items():
        assert value is None, key
        assert key.split("config.", 1)[1] in WP0_CONFIG_FIELDS, key


def run_compare(client, app, configs: list[dict]) -> dict:
    r = client.post("/api/backtest/compare", json={"configs": configs})
    assert r.status_code == 202, r.text
    job_id = r.json()["job_id"]
    job = app.state.lab.jobs.wait(job_id, timeout=TIMEOUT)
    assert job.status == "completado", job.error
    r = client.get(f"/api/jobs/{job_id}")
    assert r.status_code == 200, r.text
    return strict_json(r)


def create_study(client, **kwargs) -> str:
    r = client.post("/api/studies", json={"config": pair_config(*SYMBOLS, **kwargs)})
    assert r.status_code == 201, r.text
    return r.json()["study"]["id"]


def bad_window() -> dict:
    """Ventana de la recalibración por debajo del mínimo con 20 rezagos (75): la rechaza el
    RunConfig completo, no StrategyParams (que solo exige 60)."""
    return {
        "analysis": {"maxlag": 20},
        "strategy": {"beta_recalibration": {"window": 60, "every": 21}},
    }


BAD_FAMILY = {"analysis": {"fdr_family": {"ranking_hash": "x", "pvalues": [2.0]}}}
SELECTION = {"selection_record": {"ranking_hash": "cd" * 32, "n_pairs": 6, "rank": 2}}


# --------------------------------------------------------------------------- β fijo


def test_beta_fijo_el_analisis_solo_anade_notas_vacias(client):
    r = client.post("/api/pairs/analyze", json=pair_config(*SYMBOLS))
    assert r.status_code == 200, r.text
    added = new_fields(strict_json(r), fixture("Cointegracion/fixtures/analisis-cointegrado.json"))
    assert_only_empty_additions(added, {"notes": []})


def test_beta_fijo_el_backtest_solo_anade_notas_y_rebalanceos_vacios(client):
    r = client.post("/api/backtest", json=pair_config(*SYMBOLS))
    assert r.status_code == 200, r.text
    body = strict_json(r)
    added = new_fields(body, fixture("Backtest/fixtures/backtest-cointegrado.json"))
    expected = {
        "notes": [],
        "segments.formacion.rebalancing": None,
        "segments.validacion.rebalancing": None,
    }
    assert_only_empty_additions(added, expected)
    for seg in body["segments"].values():
        assert not {"beta", "tramo", "z_tramo"} & set(seg["daily"]["columns"])


def test_beta_fijo_la_comparacion_solo_anade_kind_y_notas_vacias(client, app):
    job = run_compare(client, app, [pair_config(*SYMBOLS), pair_config("XOM", "CVX")])
    added = new_fields(job, fixture("Backtest/fixtures/comparacion.json"))
    # ``detail`` (H60, revisión de la fase 4): resumen del resultado para los listados; la
    # comparación no da ninguno, así que llega vacío.
    expected = {"result.kind": "comparacion", "result.items[0].notes": [], "detail": None}
    assert_only_empty_additions(added, expected)
    assert [item["notes"] for item in job["result"]["items"]] == [[], []]


def test_beta_fijo_la_prueba_del_estudio_solo_anade_campos_vacios(client):
    study_id = create_study(client)
    r = client.post(f"/api/studies/{study_id}/test")
    assert r.status_code == 200, r.text
    body = strict_json(r)
    reference = fixture("Backtest/fixtures/prueba-estudio.json")
    added = new_fields(body, reference)
    expected = {
        "backtest.notes": [],
        "backtest.segments.formacion.rebalancing": None,
        "backtest.segments.validacion.rebalancing": None,
        "backtest.segments.prueba.rebalancing": None,
    }
    assert_only_empty_additions(added, expected)


# --------------------------------------------------------------------------- β recalibrado


def check_rebalancing(segment: dict) -> None:
    rebalancing = segment["rebalancing"]
    assert rebalancing is not None, segment["segment"]
    assert rebalancing["segments"], "falta la tabla de tramos"
    ks = [s["k"] for s in rebalancing["segments"]]
    assert ks == list(range(ks[0], ks[0] + len(ks)))
    by_trade = rebalancing["by_trade"]
    assert [t["trade_id"] for t in by_trade] == [t["trade_id"] for t in segment["trades"]]
    assert rebalancing["n_rebalances"] == sum(t["n_rebalances"] for t in by_trade)
    assert rebalancing["rebalance_costs"] == pytest.approx(
        rebalancing["rebalance_commission"] + rebalancing["rebalance_slippage"]
    )
    assert rebalancing["rebalance_costs"] == pytest.approx(sum(t["costs"] for t in by_trade))
    for trade, rebalances in zip(segment["trades"], by_trade, strict=True):
        assert rebalances["costs"] == pytest.approx(
            rebalances["commission"] + rebalances["slippage"]
        )
        # Solo desglosa: los costes de los rebalanceos ya están en los de la operación.
        assert trade["commission"] >= rebalances["commission"] - 1e-9
        assert trade["slippage"] >= rebalances["slippage"] - 1e-9
    assert {"beta", "tramo", "z_tramo"} <= set(segment["daily"]["columns"])


def test_backtest_recalibrado_expone_los_rebalanceos_fuera_de_formacion(client):
    r = client.post("/api/backtest", json=pair_config(*SYMBOLS, strategy=RECALIBRATION))
    assert r.status_code == 200, r.text
    segments = strict_json(r)["segments"]
    # Formación conserva el β fijo de la fase 3 (ilustrativo): sin rebalanceos.
    assert segments["formacion"]["rebalancing"] is None
    check_rebalancing(segments["validacion"])
    assert segments["validacion"]["trades"], "KO/PEP del proveedor falso debe operar"
    assert segments["validacion"]["rebalancing"]["n_rebalances"] > 0, "debe rebalancear"


def test_prueba_recalibrada_del_estudio_expone_los_rebalanceos(client):
    study_id = create_study(client, strategy=RECALIBRATION)
    r = client.post(f"/api/studies/{study_id}/test")
    assert r.status_code == 200, r.text
    segments = strict_json(r)["backtest"]["segments"]
    assert segments["formacion"]["rebalancing"] is None
    check_rebalancing(segments["validacion"])
    check_rebalancing(segments["prueba"])


# --------------------------------------------------------------------------- notas


def test_las_notas_de_procedencia_llegan_a_analisis_backtest_y_comparacion(client, app):
    cfg = pair_config(*SYMBOLS, **SELECTION)
    note = SELECTION_NOTE.format(n_pairs=6)
    r = client.post("/api/pairs/analyze", json=cfg)
    assert r.status_code == 200, r.text
    assert strict_json(r)["notes"] == [note]
    r = client.post("/api/backtest", json=cfg)
    assert r.status_code == 200, r.text
    assert strict_json(r)["notes"] == [note]
    job = run_compare(client, app, [cfg, pair_config(*SYMBOLS)])
    assert [item["notes"] for item in job["result"]["items"]] == [[note], []]


def test_la_nota_de_familia_llega_al_analisis(client):
    r = client.post("/api/pairs/analyze", json=pair_config(*SYMBOLS))
    own = [t["pvalue"] for t in strict_json(r)["analysis"]["eg"]]
    family = {"ranking_hash": "ab" * 32, "pvalues": [*own, 1.0, 1.0, 0.5, 0.9]}
    cfg = pair_config(*SYMBOLS, analysis={"fdr_family": family})
    r = client.post("/api/pairs/analyze", json=cfg)
    assert r.status_code == 200, r.text
    assert strict_json(r)["notes"] == [FAMILY_NOTE.format(n_pairs=3, m=6)]


# --------------------------------------------------------------------------- documentación


def test_exit_reason_describe_la_prioridad_real_del_motor(client):
    assert EXIT_PRIORITY == (
        ExitReason.FORCED,
        ExitReason.STOP_MONEY,
        ExitReason.STOP_Z,
        ExitReason.RECALIBRATION,
        ExitReason.END_OF_WINDOW,
        ExitReason.MAX_TIME,
        ExitReason.NORMAL,
    )
    schema = client.get("/openapi.json").json()["components"]["schemas"]["ExitReason"]
    description = schema["description"]
    order = (
        "salida forzada > stop monetario > stop z > recalibración > fin de ventana > "
        "tiempo máximo > salida normal"
    )
    assert order in description
    assert {"recalibracion", "fin_de_ventana"} <= set(schema["enum"])
    assert "«recalibracion»" in description and "«fin_de_ventana»" in description


RUN_ROUTES = [
    ("post", "/api/pairs/analyze"),
    ("post", "/api/backtest"),
    ("post", "/api/backtest/compare"),
    ("post", "/api/export"),
    ("post", "/api/report"),
    ("post", "/api/studies"),
    ("post", "/api/studies/{study_id}/test"),
    ("get", "/api/studies/{study_id}/export"),
    ("get", "/api/studies/{study_id}/report"),
]


@pytest.mark.parametrize(("method", "path"), RUN_ROUTES)
def test_los_400_de_las_rutas_de_ejecucion_documentan_los_codigos_nuevos(client, method, path):
    spec = client.get("/openapi.json").json()
    text = spec["paths"][path][method]["responses"]["400"]["description"]
    for code in NEW_CODES:
        assert code in text, (path, code)
    assert "fdr_family" in text  # CONFIGURACION_ANALISIS_INVALIDA: con la familia del ranking


def test_el_400_del_cambio_de_parametros_documenta_los_codigos_nuevos(client):
    spec = client.get("/openapi.json").json()
    text = spec["paths"]["/api/studies/{study_id}/config"]["put"]["responses"]["400"]
    text = text["description"]
    for code in (*STRATEGY_CODES, "CONFIGURACION_ANALISIS_INVALIDA", "DIVISION_CONGELADA"):
        assert code in text, code


# --------------------------------------------------------------------------- comportamiento


def _send(client, path: str, cfg: dict):
    if path == "/api/pairs/analyze" or path == "/api/backtest":
        return client.post(path, json=cfg)
    if path == "/api/backtest/compare":
        return client.post(path, json={"configs": [pair_config(*SYMBOLS), cfg]})
    return client.post(path, json={"config": cfg})


@pytest.mark.parametrize(
    "path",
    [
        "/api/pairs/analyze",
        "/api/backtest",
        "/api/backtest/compare",
        "/api/export",
        "/api/report",
        "/api/studies",
    ],
)
@pytest.mark.parametrize(
    ("extra", "code"),
    [
        (bad_window(), "CONFIGURACION_ESTRATEGIA_INVALIDA"),
        (BAD_FAMILY, "CONFIGURACION_ANALISIS_INVALIDA"),
        (
            {"strategy": {**RECALIBRATION, "zscore_mode": "movil"}},
            "RECALIBRACION_CON_Z_MOVIL",
        ),
    ],
    ids=["ventana", "familia", "z_movil"],
)
def test_los_codigos_nuevos_llegan_como_400_en_espanol(client, path, extra, code):
    r = _send(client, path, pair_config(*SYMBOLS, **extra))
    assert r.status_code == 400, r.text
    error = r.json()["error"]
    assert error["code"] == code
    assert error["message"] and "Value error" not in error["message"]
    if path == "/api/studies":
        assert client.get("/api/studies").json() == []


@pytest.mark.parametrize(
    ("patch", "code"),
    [
        (
            {"strategy": {"beta_recalibration": {"window": 60, "every": 21}}},
            "CONFIGURACION_ESTRATEGIA_INVALIDA",
        ),
        ({"strategy": {**RECALIBRATION, "zscore_mode": "movil"}}, "RECALIBRACION_CON_Z_MOVIL"),
        (BAD_FAMILY, "CONFIGURACION_ANALISIS_INVALIDA"),
    ],
    ids=["ventana", "z_movil", "familia"],
)
def test_un_cambio_rechazado_no_estropea_el_estudio(client, patch, code):
    """PUT /studies/{id}/config: 400 con el código nuevo y el estudio guardado sigue intacto
    (antes, la regla entre secciones de la ventana mínima se comprobaba después de escribir y el
    estudio quedaba ESTUDIO_CORRUPTO)."""
    study_id = create_study(client, analysis={"maxlag": 20})
    before = client.get(f"/api/studies/{study_id}").json()
    r = client.put(f"/api/studies/{study_id}/config", json=patch)
    assert r.status_code == 400, r.text
    assert r.json()["error"]["code"] == code
    r = client.get(f"/api/studies/{study_id}")
    assert r.status_code == 200, r.text
    assert r.json() == before
    r = client.post(f"/api/studies/{study_id}/test")
    assert r.status_code == 200, r.text


def test_la_regla_entre_secciones_tambien_vale_al_cambiar_el_analisis(client):
    """Ventana 60 con los rezagos por defecto es válida; subir después los rezagos a 20 la
    deja por debajo del mínimo (75): 400 y el estudio no cambia."""
    study_id = create_study(client, strategy={"beta_recalibration": {"window": 60, "every": 21}})
    before = client.get(f"/api/studies/{study_id}").json()
    r = client.put(f"/api/studies/{study_id}/config", json={"analysis": {"maxlag": 20}})
    assert r.status_code == 400, r.text
    assert r.json()["error"]["code"] == "CONFIGURACION_ESTRATEGIA_INVALIDA"
    assert client.get(f"/api/studies/{study_id}").json() == before


# --------------------------------------------------------------------------- segmentos


@pytest.mark.parametrize("strategy", [{}, RECALIBRATION], ids=["beta_fijo", "recalibrado"])
def test_los_backtests_de_run_pair_siempre_llevan_su_segmento(app, strategy):
    """``backtest_segment_out`` usa ``SEGMENT_LABELS[bt.segment]``: los backtests que llegan a
    las rutas (los de ``run_pair``, con y sin prueba) llevan siempre el segmento de su clave."""
    cfg = core_config(RunConfigIn.model_validate(pair_config(*SYMBOLS, strategy=strategy)))
    result = run_pair(cfg, app.state.lab.data, include_test=True)
    assert set(result.backtests) == {Segment.TRAIN, Segment.VALIDATION, Segment.TEST}
    for segment, bt in result.backtests.items():
        assert bt.segment is segment
