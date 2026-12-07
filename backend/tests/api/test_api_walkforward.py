"""API del avance por ventanas (fase 4, WP8c): POST /walkforward (trabajo) y su exportación.

Sección B.6 y decisiones H13–H17, H30 y H34. Contrato de errores único (H13): 400 síncrono, sin
crear el trabajo ni cargar datos, para lo que no depende de los datos; error tipado del trabajo
(o 400 en la exportación, que es síncrona) para lo que sí. E y V son fijos: 422 si se envían (la
prueba obligatoria que WP5 no podía escribir). Datos: el proveedor falso «yahoo» (1.500
observaciones, 60/20/20 → rango de 1.200 → 5 ventanas con r = 66): KO/PEP cointegrado y XOM/CVX
sin cointegración (ninguna ventana opera y la dirección cambia entre ventanas).
"""

from __future__ import annotations

import io
import json
import re
import threading
import zipfile
from typing import Any

import pytest
from api_support import pair_config
from fastapi.testclient import TestClient
from pydantic import TypeAdapter, ValidationError

import mrlab.api.routers.walkforward as wf_router
from mrlab import DISCLAIMER
from mrlab.analysis.pair_pipeline import SYNTHETIC_WARNING
from mrlab.analysis.walkforward import (
    POWER_NOTE,
    RANGE_NOTE,
    SELECTION_REUSE_NOTE,
    WALKFORWARD_KIND,
    run_walkforward,
)
from mrlab.api.dto import (
    WalkForwardAggregateOut,
    WalkForwardRequest,
    WalkForwardResult,
    WalkForwardWindowOut,
    core_config,
    json_safe,
    walkforward_result,
)
from mrlab.api.jobs import JobManager
from mrlab.api.openapi_models import EducationalOut
from mrlab.api.routers.jobs import TYPED_RESULT_KINDS, JobResult
from mrlab.backtest.engine import DAILY_COLUMNS, Trade
from mrlab.reporting.walkforward_export import CONFIG_FILE, CONFIG_KEY, DAILY_FILE, FILE_ORDER

TIMEOUT = 60.0
WALKFORWARD = "/api/walkforward"
EXPORT = "/api/walkforward/export"
ROUTES = (WALKFORWARD, EXPORT)
WINDOW_COLUMNS = ("ventana", "dependiente", "independiente")
# «prueba» como nombre de un periodo (H17); «pruebas múltiples» (la corrección estadística) no.
TEST_WORD = re.compile(r"\bprueba\b", re.IGNORECASE)


def body(a: str = "KO", b: str = "PEP", **extra: Any) -> dict[str, Any]:
    return {"config": pair_config(a, b, **extra)}


def error_of(r, status: int, code: str) -> dict[str, Any]:
    assert r.status_code == status, r.text
    err = r.json()["error"]
    assert err["code"] == code, err
    return err


def zip_files(content: bytes) -> dict[str, bytes]:
    with zipfile.ZipFile(io.BytesIO(content)) as zf:
        return {info.filename: zf.read(info) for info in zf.infolist()}


def keys_anywhere(node: Any) -> set[str]:
    """Todas las claves de un JSON anidado."""
    if isinstance(node, dict):
        return set(node) | {k for v in node.values() for k in keys_anywhere(v)}
    if isinstance(node, list):
        return {k for v in node for k in keys_anywhere(v)}
    return set()


@pytest.fixture
def jobs(app) -> JobManager:
    return app.state.lab.jobs


def finished(client: TestClient, jobs: JobManager, job_id: str) -> dict[str, Any]:
    jobs.wait(job_id, timeout=TIMEOUT)
    r = client.get(f"/api/jobs/{job_id}")
    assert r.status_code == 200, r.text
    return r.json()


def submitted(client: TestClient, payload: dict[str, Any]) -> str:
    r = client.post(WALKFORWARD, json=payload)
    assert r.status_code == 202, r.text
    return r.json()["job_id"]


def completed(client: TestClient, jobs: JobManager, payload: dict[str, Any]) -> dict[str, Any]:
    job = finished(client, jobs, submitted(client, payload))
    assert job["status"] == "completado", job
    return job


def assert_nothing_started(jobs: JobManager, fake_yahoo) -> None:
    """Un 400 síncrono no crea el trabajo ni carga ninguna serie."""
    assert jobs.list() == []
    assert fake_yahoo.calls == []


# --------------------------------------------------------------------------- contrato de los DTO


def test_contrato_de_los_dto():
    assert issubclass(WalkForwardResult, EducationalOut)
    union = JobResult.__metadata__[0]
    assert union.discriminator == "kind"
    assert WalkForwardResult in JobResult.__origin__.__args__
    assert WALKFORWARD_KIND in TYPED_RESULT_KINDS
    assert WalkForwardResult.model_fields["kind"].default == "avance_por_ventanas"
    # La petición no admite campos desconocidos (E y V entre ellos).
    assert WalkForwardRequest.model_json_schema()["additionalProperties"] is False
    # El tramo de evaluación no es un segmento de la división (H34): el DTO no expone segment.
    for model in (WalkForwardResult, WalkForwardWindowOut, WalkForwardAggregateOut):
        assert "segment" not in model.model_fields
    # H17: la ventana y el agregado nunca llaman «prueba» a los tramos.
    for model in (WalkForwardWindowOut, WalkForwardAggregateOut):
        schema = model.model_json_schema(mode="serialization")
        texts = [schema.get("description", "")]
        texts += [p.get("description", "") for p in schema["properties"].values()]
        assert not [t for t in texts if TEST_WORD.search(t)], model


def test_una_ventana_sin_ou_valido_no_admite_sus_parametros():
    """Prohibición de la sección 17, también como invariante del DTO."""
    base = {
        "k": 1,
        "estimation_label": "Ventana de estimación 1",
        "evaluation_label": "Tramo de evaluación 1",
        "estimation_start": "2016-04-05",
        "estimation_end": "2018-03-27",
        "evaluation_start": "2018-03-28",
        "evaluation_end": "2018-09-19",
        "n_estimation": 504,
        "n_evaluation": 126,
        "status": "evidencia_insuficiente",
        "status_label": "Evidencia insuficiente",
        "illustrative": False,
        "traded": False,
        "not_traded_code": "OU_NO_VALIDO",
        "not_traded_reason": "El OU no es válido.",
        "ou_valid": False,
        "n_trades": 0,
        "n_end_of_window_exits": 0,
        "gross_pnl": 0.0,
        "total_costs": 0.0,
        "net_pnl": 0.0,
        "insufficient_sample": True,
    }
    assert WalkForwardWindowOut.model_validate(base).half_life is None
    with pytest.raises(ValidationError):
        WalkForwardWindowOut.model_validate({**base, "half_life": 12.0})


# --------------------------------------------------------------------------- POST /walkforward


def test_202_y_resultado_tipado(client, jobs, app):
    r = client.post(WALKFORWARD, json=body())
    assert r.status_code == 202, r.text
    accepted = r.json()
    assert accepted["status"] == "pendiente"
    assert accepted["status_url"] == f"/api/jobs/{accepted['job_id']}"
    assert "Avance por ventanas de KO / PEP" in accepted["message"]
    job = finished(client, jobs, accepted["job_id"])
    assert job["status"] == "completado", job
    assert job["kind"] == "avance_por_ventanas"
    assert job["title"] == "Avance por ventanas: KO / PEP"
    assert job["synthetic"] is False
    result = job["result"]
    assert isinstance(TypeAdapter(JobResult).validate_python(result), WalkForwardResult)

    # Cabecera: tamaños fijos, rango (formación + validación), configuración fijada.
    assert result["kind"] == "avance_por_ventanas"
    assert result["disclaimer"] == DISCLAIMER
    assert result["synthetic"] is False and result["data_origin"] == "HISTORICO"
    assert (result["estimation_obs"], result["evaluation_obs"], result["step"]) == (504, 126, 126)
    rng = result["range"]
    assert (rng["n_obs"], rng["n_unused_start"]) == (1200, 66)
    assert rng["end"] == result["split"]["validation_end"]
    config = result["config"]
    assert config["include_test"] is False
    assert config["frozen_split"] == result["split"]
    assert len(config["config_hash"]) == 64
    assert all(config["pair"][leg]["snapshot_id"] for leg in ("a", "b"))
    assert result["time_unit"] == "día de negociación" and result["periods_per_year"] == 252
    assert {RANGE_NOTE, SELECTION_REUSE_NOTE, POWER_NOTE.format(e=504, n_train="900")} <= set(
        result["notes"]
    )

    # Ventanas: vocabulario H17, sin «segment», símbolos de la dirección de cada ventana.
    windows = result["windows"]
    assert [w["k"] for w in windows] == [1, 2, 3, 4, 5]
    for w in windows:
        assert w["estimation_label"] == f"Ventana de estimación {w['k']}"
        assert w["evaluation_label"] == f"Tramo de evaluación {w['k']}"
        assert (w["n_estimation"], w["n_evaluation"]) == (504, 126)
        assert w["dependent"] and w["independent"]
        assert {w["dependent"], w["independent"]} == {"KO", "PEP"}
        assert not [t for t in w["warnings"] if TEST_WORD.search(t)]
        if w["traded"]:
            assert w["ou_valid"] and w["half_life"] is not None and w["not_traded_reason"] is None
    assert any(w["traded"] for w in windows)
    assert "segment" not in keys_anywhere(result)

    # Agregado: compatible con Pick<BacktestSegmentOut, 'daily' | 'trades'> y con las columnas
    # ventana, dependiente e independiente (H16).
    agg = result["aggregate"]
    columns = agg["daily"]["columns"]
    assert list(columns)[: len(DAILY_COLUMNS)] == DAILY_COLUMNS
    assert set(WINDOW_COLUMNS) <= set(columns)
    assert len(columns["date"]) == 5 * 126
    by_k = {w["k"]: w for w in windows}
    for k, dep, indep in zip(
        columns["ventana"], columns["dependiente"], columns["independiente"], strict=True
    ):
        assert (dep, indep) == (by_k[k]["dependent"], by_k[k]["independent"])
    assert agg["trades"]
    for trade in agg["trades"]:
        assert set(Trade.model_fields) <= set(trade)
        assert trade["dependiente"] == by_k[trade["ventana"]]["dependent"]
        assert trade["open_at_end"] is False
    assert agg["net_pnl"] == pytest.approx(sum(w["net_pnl"] for w in windows))
    assert agg["metrics"]["final_equity"] == pytest.approx(
        result["initial_capital"] + agg["net_pnl"]
    )
    assert agg["n_windows_traded"] + agg["n_windows_not_traded"] == 5

    # El DTO es exactamente el WalkForwardRun del núcleo con la misma configuración.
    state = app.state.lab
    run = run_walkforward(core_config(WalkForwardRequest(**body()).config), state.data, None)
    assert result == json_safe(walkforward_result(run).model_dump(mode="json"))


def test_ventana_sin_operar_lleva_su_causa_y_la_direccion_puede_cambiar(client, jobs):
    """XOM/CVX: ninguna ventana tiene un OU válido → «sin operar» con su causa, sin λ, μ, σ_eq
    ni vida media (§17), PnL 0; la dirección elegida cambia entre ventanas y las columnas
    dependiente/independiente del diario lo reflejan."""
    result = completed(client, jobs, body("XOM", "CVX"))["result"]
    windows = result["windows"]
    for w in windows:
        assert w["traded"] is False
        assert w["not_traded_code"] and w["not_traded_reason"]
        assert w["discard_reasons"]
        assert w["ou_valid"] is False
        assert (w["lam"], w["mu"], w["sigma_eq"], w["half_life"]) == (None, None, None, None)
        assert w["metrics"] is None and w["net_pnl"] == 0.0
    agg = result["aggregate"]
    assert (agg["n_windows_traded"], agg["n_windows_not_traded"]) == (0, 5)
    assert agg["trades"] == [] and agg["net_pnl"] == 0.0
    columns = agg["daily"]["columns"]
    assert set(columns["pnl_net"]) == {0.0}
    first_days = [e for e in columns["event"] if e.startswith("Tramo de evaluación")]
    assert len(first_days) == 5 and "sin operar" in first_days[0]

    assert len({w["direction"] for w in windows}) == 2  # la dirección cambia
    assert {w["dependent"] for w in windows} == {"XOM", "CVX"}
    for i, k in enumerate(columns["ventana"]):
        w = windows[k - 1]
        assert (columns["dependiente"][i], columns["independiente"][i]) == (
            w["dependent"],
            w["independent"],
        )


def test_progreso_por_ventana_y_cancelacion(client, jobs, monkeypatch):
    """El trabajo publica el progreso del núcleo («Ventana k de K: …») y se cancela en el
    siguiente punto de control."""
    reached, release = threading.Event(), threading.Event()

    def gated(config, data, studies, report):
        report(0.4, "Ventana 3 de 5: estimación 2018-03-28…2020-03-17.")
        reached.set()
        assert release.wait(TIMEOUT)
        report(0.6, "Ventana 4 de 5: …")  # lanza JobCancelled si se pidió cancelar
        raise AssertionError("no debería llegar aquí")

    monkeypatch.setattr(wf_router, "run_walkforward", gated)
    job_id = submitted(client, body())
    assert reached.wait(TIMEOUT)
    job = client.get(f"/api/jobs/{job_id}").json()
    assert job["status"] == "en_curso" and job["progress"] == pytest.approx(0.4)
    assert job["message"] == "Ventana 3 de 5: estimación 2018-03-28…2020-03-17."
    assert client.delete(f"/api/jobs/{job_id}").status_code == 200
    release.set()
    job = finished(client, jobs, job_id)
    assert job["status"] == "cancelado" and job["result"] is None


# --------------------------------------------------------------------------- 400 síncronos


@pytest.mark.parametrize("route", ROUTES)
def test_include_test_400_sin_crear_trabajo(client, jobs, fake_yahoo, route):
    err = error_of(client.post(route, json=body(include_test=True)), 400, "PRUEBA_SOLO_EN_ESTUDIO")
    assert "dentro de un estudio" in err["message"]
    assert_nothing_started(jobs, fake_yahoo)


@pytest.mark.parametrize("route", ROUTES)
def test_recalibracion_400_sin_crear_trabajo(client, jobs, fake_yahoo, route):
    payload = body(strategy={"beta_recalibration": {"window": 252, "every": 21}})
    err = error_of(client.post(route, json=payload), 400, "RECALIBRACION_NO_DISPONIBLE_EN_AVANCE")
    assert err["message"] == (
        "El avance por ventanas ya re-estima α y β en cada ventana; desactiva la recalibración "
        "de β para usarlo."
    )
    assert_nothing_started(jobs, fake_yahoo)


@pytest.mark.parametrize("route", ROUTES)
@pytest.mark.parametrize(
    ("field", "texto"),
    [
        ("min_train_obs", "el mínimo de formación (505) y la ventana de estabilidad (252)"),
        ("stability_window", "el mínimo de formación (500) y la ventana de estabilidad (505)"),
    ],
)
def test_analisis_incompatible_con_504_400_sin_crear_trabajo(
    client, jobs, fake_yahoo, route, field, texto
):
    """B.1: min_train_obs o stability_window > 504 → 400 CONFIGURACION_ANALISIS_INVALIDA antes de
    crear el trabajo (y en la exportación, antes de calcular)."""
    payload = body(analysis={field: 505})
    err = error_of(client.post(route, json=payload), 400, "CONFIGURACION_ANALISIS_INVALIDA")
    assert err["message"] == (
        f"Cada ventana del avance estima con 504 observaciones: {texto} no pueden superarlo. Con "
        "estos valores todas las ventanas saldrían ⛔ o sin estabilidad."
    )
    assert err["details"]["campos"] == [f"analysis.{field}"]
    assert_nothing_started(jobs, fake_yahoo)


def test_504_es_el_limite_admitido(client, jobs):
    job = completed(client, jobs, body(analysis={"min_train_obs": 504, "stability_window": 504}))
    assert len(job["result"]["windows"]) == 5


@pytest.mark.parametrize("route", ROUTES)
@pytest.mark.parametrize(
    "payload",
    [
        {**body(), "estimation_obs": 300},
        {**body(), "V": 63},
        {"config": {**pair_config(), "evaluation_obs": 60}},
        {"config": {**pair_config(), "analysis": {"step": 21}}},
        {"config": {**pair_config(), "strategy": {"E": 252}}},
    ],
    ids=["E_arriba", "V_arriba", "V_en_config", "paso_en_analysis", "E_en_strategy"],
)
def test_e_o_v_en_el_cuerpo_422(client, jobs, fake_yahoo, route, payload):
    """E y V son fijos en la v1 (B.1, H13): la petición no los admite (422) y no se crea nada."""
    err = error_of(client.post(route, json=payload), 422, "PETICION_INVALIDA")
    assert "504 observaciones de estimación y 126 de evaluación" in err["message"]
    assert "H13" in err["message"]
    # El motivo ya termina en punto: el mensaje no acaba en «..».
    assert err["message"].endswith("(decisión H13).")
    assert_nothing_started(jobs, fake_yahoo)


@pytest.mark.parametrize("route", ROUTES)
def test_campo_desconocido_422(client, jobs, fake_yahoo, route):
    err = error_of(client.post(route, json={**body(), "ventanas": 3}), 422, "PETICION_INVALIDA")
    assert err["details"]["campos"][0]["campo"] == "ventanas"
    assert_nothing_started(jobs, fake_yahoo)


# --------------------------------------------------------------------------- errores del trabajo


def test_reserva_f25_es_error_del_trabajo_y_la_exportacion_la_repite(client, jobs):
    """Un estudio del par con la prueba pendiente dentro de formación + validación de esta
    configuración → error tipado del trabajo PERIODO_DE_PRUEBA_RESERVADO; la exportación, que es
    síncrona, responde 400 con el mismo código."""
    split = {"train": 0.5, "validation": 0.1, "test": 0.4}
    r = client.post("/api/studies", json={"config": body(analysis={"split": split})["config"]})
    assert r.status_code == 201, r.text
    study_id = r.json()["study"]["id"]

    job = finished(client, jobs, submitted(client, body()))
    assert job["status"] == "error" and job["result"] is None
    assert job["error"]["code"] == "PERIODO_DE_PRUEBA_RESERVADO"
    assert job["error"]["details"]["study_id"] == study_id
    assert job["message"] == job["error"]["message"]

    err = error_of(client.post(EXPORT, json=body()), 400, "PERIODO_DE_PRUEBA_RESERVADO")
    assert err["details"]["study_id"] == study_id


def test_ventanas_insuficientes_es_error_del_trabajo(client, jobs):
    """Pocas observaciones → VENTANAS_INSUFICIENTES con el texto de B.1 (error del trabajo, porque
    depende de los datos); la exportación responde 400."""
    short = body()
    for leg in ("a", "b"):
        short["config"]["pair"][leg]["end"] = "2018-06-29"
    job = finished(client, jobs, submitted(client, short))
    assert job["status"] == "error", job
    err = job["error"]
    assert err["code"] == "VENTANAS_INSUFICIENTES"
    n = err["details"]["n_obs"]
    assert n < 630
    assert err["message"] == (
        f"No hay datos suficientes para el avance por ventanas: hay {n} observaciones en "
        "formación + validación; el avance necesita al menos 504 + 126 = 630."
    )
    error_of(client.post(EXPORT, json=short), 400, "VENTANAS_INSUFICIENTES")


def test_division_incoherente_es_error_del_trabajo_y_la_config_fijada_reproduce(client, jobs):
    """La configuración fijada del resultado reproduce el avance; con una ``frozen_split`` que no
    corresponde a las fechas del par, DIVISION_INCOHERENTE (error del trabajo)."""
    first = completed(client, jobs, body())["result"]
    again = completed(client, jobs, {"config": first["config"]})["result"]
    assert again["windows"] == first["windows"]
    assert again["aggregate"] == first["aggregate"]
    assert again["config"]["config_hash"] == first["config"]["config_hash"]

    bad = json.loads(json.dumps(first["config"]))
    bad["frozen_split"]["n_train"] += 1
    job = finished(client, jobs, submitted(client, {"config": bad}))
    assert job["status"] == "error" and job["error"]["code"] == "DIVISION_INCOHERENTE"
    error_of(client.post(EXPORT, json={"config": bad}), 400, "DIVISION_INCOHERENTE")


# --------------------------------------------------------------------------- exportación


def test_exportacion_zip_determinista(client, jobs):
    job = completed(client, jobs, body())
    r1 = client.post(EXPORT, json=body())
    r2 = client.post(EXPORT, json=body())
    assert r1.status_code == 200, r1.text
    assert r1.headers["content-type"] == "application/zip"
    assert r1.headers["content-disposition"] == 'attachment; filename="avance_KO_PEP.zip"'
    assert r1.content == r2.content
    files = zip_files(r1.content)
    assert list(files) == list(FILE_ORDER)
    config = json.loads(files[CONFIG_FILE])
    assert config["config_hash"] == job["result"]["config"]["config_hash"]
    assert config[CONFIG_KEY]["observaciones_estimacion"] == 504
    assert config[CONFIG_KEY]["observaciones_evaluacion"] == 126
    header = files[DAILY_FILE].decode("utf-8").splitlines()[0].split(",")
    assert set(WINDOW_COLUMNS) <= set(header)

    excel = client.post(EXPORT, json={**body(), "excel_es": True})
    assert excel.status_code == 200, excel.text
    daily = zip_files(excel.content)[DAILY_FILE].decode("utf-8-sig")
    assert ";" in daily.splitlines()[0]


def test_datos_sinteticos_en_el_resultado_y_en_la_exportacion(client, jobs):
    result = completed(client, jobs, body("SINT-COI-A", "SINT-COI-B", provider="synthetic"))
    assert result["synthetic"] is True
    out = result["result"]
    assert out["synthetic"] is True and out["data_origin"] == "SINTETICO"
    assert SYNTHETIC_WARNING in out["notes"]
    r = client.post(EXPORT, json=body("SINT-COI-A", "SINT-COI-B", provider="synthetic"))
    assert r.status_code == 200, r.text
    assert r.headers["content-disposition"] == (
        'attachment; filename="SINTETICO_avance_SINT-COI-A_SINT-COI-B.zip"'
    )
    assert all(name.startswith("SINTETICO_") for name in zip_files(r.content))


# --------------------------------------------------------------------------- OpenAPI (F45)


def test_openapi_documenta_los_400_y_los_errores_del_trabajo(app):
    spec = app.openapi()
    post = spec["paths"][WALKFORWARD]["post"]
    assert "202" in post["responses"] and "422" in post["responses"]
    bad = post["responses"]["400"]["description"]
    for code in (
        "PRUEBA_SOLO_EN_ESTUDIO",
        "RECALIBRACION_NO_DISPONIBLE_EN_AVANCE",
        "CONFIGURACION_ANALISIS_INVALIDA",
        "UMBRALES_INCONSISTENTES",
    ):
        assert code in bad
    assert "Errores del trabajo" in post["description"]
    for code in (
        "PERIODO_DE_PRUEBA_RESERVADO",
        "VENTANAS_INSUFICIENTES",
        "DIVISION_INCOHERENTE",
        "SIMBOLO_SIN_DATOS",
        "ERROR_INTERNO",
    ):
        assert code in post["description"]
    assert "422" in post["description"]

    export = spec["paths"][EXPORT]["post"]
    assert "application/zip" in export["responses"]["200"]["content"]
    bad = export["responses"]["400"]["description"]
    for code in (
        "PRUEBA_SOLO_EN_ESTUDIO",
        "RECALIBRACION_NO_DISPONIBLE_EN_AVANCE",
        "CONFIGURACION_ANALISIS_INVALIDA",
        "PERIODO_DE_PRUEBA_RESERVADO",
        "VENTANAS_INSUFICIENTES",
        "DIVISION_INCOHERENTE",
    ):
        assert code in bad
    for status in ("404", "422", "429", "500", "502", "503"):
        assert status in export["responses"]

    schemas = spec["components"]["schemas"]
    assert schemas["WalkForwardRequest"]["additionalProperties"] is False
    assert schemas["WalkForwardExportRequest"]["additionalProperties"] is False
    job_out = json.dumps(schemas["JobOut"])
    assert '"avance_por_ventanas": "#/components/schemas/WalkForwardResult"' in job_out
    assert "segment" not in schemas["WalkForwardWindowOut"]["properties"]


# --------------------------------------------------------------------------- reenvío (H70)


@pytest.mark.parametrize("route", ROUTES)
def test_avance_config_exportado_se_reenvia_tal_cual(client, jobs, route):
    """El ``SINTETICO_avance_config.json`` del ZIP se envía como ``config`` sin tocarlo: su clave
    informativa ``avance_por_ventanas`` (504/126/126) se admite y no cambia el hash (H70)."""
    payload = body("SINT-COI-A", "SINT-COI-B", provider="synthetic")
    first = completed(client, jobs, payload)["result"]
    exported = zip_files(client.post(EXPORT, json=payload).content)
    sent = json.loads(exported[f"SINTETICO_{CONFIG_FILE}"])
    assert sent[CONFIG_KEY]["paso"] == 126
    if route == WALKFORWARD:
        again = completed(client, jobs, {"config": sent})["result"]
        assert again["config"]["config_hash"] == first["config"]["config_hash"]
        assert again["windows"] == first["windows"]
    else:
        r = client.post(EXPORT, json={"config": sent})
        assert r.status_code == 200, r.text
        assert (
            zip_files(r.content)[f"SINTETICO_{CONFIG_FILE}"] == exported[f"SINTETICO_{CONFIG_FILE}"]
        )


@pytest.mark.parametrize("route", ROUTES)
@pytest.mark.parametrize(
    ("change", "field"),
    [
        ({"observaciones_estimacion": 300}, "observaciones_estimacion"),
        ({"paso": 63}, "paso"),
        ({"observaciones_evaluacion": True}, "observaciones_evaluacion"),
    ],
)
def test_avance_config_con_otra_ventana_422(client, jobs, fake_yahoo, route, change, field):
    """Si se edita un tamaño de la clave informativa, 422 con el mensaje de H13 y su ruta: nunca
    se calcula en silencio con 504/126 creyendo que se usó otra ventana."""
    config = pair_config()
    config[CONFIG_KEY] = {
        "observaciones_estimacion": 504,
        "observaciones_evaluacion": 126,
        "paso": 126,
        "nota": "Informativo",
        **change,
    }
    err = error_of(client.post(route, json={"config": config}), 422, "PETICION_INVALIDA")
    assert f"«config.{CONFIG_KEY}.{field}» no se admite" in err["message"]
    assert err["message"].endswith("(decisión H13).")
    assert_nothing_started(jobs, fake_yahoo)


@pytest.mark.parametrize("route", ROUTES)
def test_avance_config_con_otra_clave_dentro_422(client, jobs, fake_yahoo, route):
    config = pair_config()
    config[CONFIG_KEY] = {"observaciones_estimacion": 504, "ventanas": 3}
    err = error_of(client.post(route, json={"config": config}), 422, "PETICION_INVALIDA")
    assert err["details"]["campos"][0]["campo"] == f"config.{CONFIG_KEY}"
    assert_nothing_started(jobs, fake_yahoo)
