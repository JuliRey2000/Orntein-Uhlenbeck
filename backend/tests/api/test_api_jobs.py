"""API de trabajos en segundo plano: listado, detalle, progreso, cancelación y errores.

Fase 4 (WP8a, decisiones H11, H12 y H36): ``JobOut.result`` es una unión discriminada por
``kind``; un ranking a la vez (``submit(…, exclusive_kind="ranking")`` comprueba y encola bajo
el mismo lock); ``finished_result`` distingue los cuatro errores de la exportación de un trabajo;
como mucho 10 resultados de ranking en memoria."""

from __future__ import annotations

import json
import threading
from collections.abc import Iterator
from typing import Any

import pytest
from pydantic import BaseModel, TypeAdapter
from ranking_support import MemoryData, no_report, small_universe, universe_request

import mrlab.api.jobs as jobs_module
from mrlab.analysis.ranking import RankingResult, rank_universe
from mrlab.api.errors import CONFLICT_CODES, lab_error_status
from mrlab.api.jobs import (
    INTERNAL_ERROR_MESSAGE,
    MAX_RANKING_RESULTS,
    MAX_WALKFORWARD_RESULTS,
    JobManager,
)
from mrlab.api.routers.backtest import CompareResult
from mrlab.api.routers.jobs import CANCEL_REQUESTED_MESSAGE, JobResult
from mrlab.config import BACKEND_ROOT
from mrlab.domain.errors import ConfigError, DataError, LabError

TIMEOUT = 10.0
#: Resultado de ranking reducido (2 clasificados y 2 descartados) generado por el backend (WP4b).
RANKING_FIXTURE = (
    BACKEND_ROOT.parent
    / "frontend"
    / "src"
    / "tabs"
    / "Cointegracion"
    / "fixtures"
    / "ranking.json"
)


@pytest.fixture
def jobs(app) -> JobManager:
    return app.state.lab.jobs


@pytest.fixture
def gate() -> Iterator[threading.Event]:
    """Evento que libera los trabajos bloqueados (siempre se libera al terminar la prueba)."""
    event = threading.Event()
    yield event
    event.set()


def blocking_job(started: threading.Event, release: threading.Event, progress: float = 0.3):
    def fn(report):
        report(progress, "Analizando 3 de 10 pares")
        started.set()
        assert release.wait(TIMEOUT)
        report(0.9, "Casi listo")  # punto de control: aquí se detiene si se pidió cancelar
        return {"ok": True}

    return fn


def test_list_is_empty_at_start(client):
    r = client.get("/api/jobs")
    assert r.status_code == 200
    assert r.json() == []


def test_completed_job_with_json_safe_result(client, jobs):
    def fn(report):
        report(0.5, "Mitad")
        return {"x": 1.5, "nan": float("nan"), "lista": [float("inf"), 2], "texto": "ñ"}

    job = jobs.submit("prueba", fn, title="Trabajo de prueba")
    jobs.wait(job.id, timeout=TIMEOUT)
    r = client.get(f"/api/jobs/{job.id}")
    assert r.status_code == 200
    assert "NaN" not in r.text and "Infinity" not in r.text
    body = r.json()
    assert body["id"] == job.id
    assert body["kind"] == "prueba"
    assert body["title"] == "Trabajo de prueba"
    assert body["status"] == "completado"
    assert body["progress"] == 1.0
    assert body["message"] == "Trabajo completado."
    assert body["result"] == {"x": 1.5, "nan": None, "lista": [None, 2], "texto": "ñ"}
    assert body["error"] is None
    assert body["started_at"] and body["finished_at"]


def test_pydantic_result_is_serialized(client, jobs):
    class Out(BaseModel):
        valor: float
        nombre: str

    job = jobs.submit("prueba", lambda report: Out(valor=2.5, nombre="par"))
    jobs.wait(job.id, timeout=TIMEOUT)
    assert client.get(f"/api/jobs/{job.id}").json()["result"] == {"valor": 2.5, "nombre": "par"}


def test_list_has_summaries_most_recent_first(client, jobs):
    first = jobs.submit("a", lambda report: 1)
    jobs.wait(first.id, timeout=TIMEOUT)
    second = jobs.submit("b", lambda report: 2)
    jobs.wait(second.id, timeout=TIMEOUT)
    r = client.get("/api/jobs")
    assert r.status_code == 200
    listed = r.json()
    assert [j["id"] for j in listed] == [second.id, first.id]
    for j in listed:
        assert "result" not in j
        assert j["status"] == "completado"


def test_progress_is_visible_while_running(client, jobs, gate):
    started = threading.Event()
    job = jobs.submit("prueba", blocking_job(started, gate), title="Cálculo largo")
    assert started.wait(TIMEOUT)
    body = client.get(f"/api/jobs/{job.id}").json()
    assert body["status"] == "en_curso"
    assert body["progress"] == pytest.approx(0.3)
    assert body["message"] == "Analizando 3 de 10 pares"
    assert body["result"] is None
    gate.set()
    jobs.wait(job.id, timeout=TIMEOUT)
    assert client.get(f"/api/jobs/{job.id}").json()["status"] == "completado"


def test_unknown_job_is_404_in_spanish(client):
    r = client.get("/api/jobs/no-existe")
    assert r.status_code == 404
    err = r.json()["error"]
    assert err["code"] == "TRABAJO_NO_ENCONTRADO"
    assert "No existe el trabajo" in err["message"]
    r = client.delete("/api/jobs/no-existe")
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "TRABAJO_NO_ENCONTRADO"


def test_job_id_too_long_is_422(client):
    r = client.get("/api/jobs/" + "a" * 65)
    assert r.status_code == 422
    assert r.json()["error"]["details"]["campos"][0]["campo"] == "job_id"


def test_cancel_running_job(client, jobs, gate):
    started = threading.Event()
    job = jobs.submit("ranking", blocking_job(started, gate))
    assert started.wait(TIMEOUT)
    r = client.delete(f"/api/jobs/{job.id}")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "en_curso"
    assert body["cancel_requested"] is True
    assert body["message"] == CANCEL_REQUESTED_MESSAGE
    gate.set()
    jobs.wait(job.id, timeout=TIMEOUT)
    done = client.get(f"/api/jobs/{job.id}").json()
    assert done["status"] == "cancelado"
    assert done["message"] == "Trabajo cancelado."
    assert done["result"] is None
    # Ya terminó (cancelado): cancelarlo de nuevo es un conflicto.
    again = client.delete(f"/api/jobs/{job.id}")
    assert again.status_code == 409
    assert again.json()["error"]["code"] == "TRABAJO_YA_TERMINADO"


def test_cancel_pending_job(client, jobs, gate, lab_settings):
    started = [threading.Event() for _ in range(lab_settings.job_workers)]
    busy = [jobs.submit("ocupado", blocking_job(s, gate)) for s in started]
    for s in started:
        assert s.wait(TIMEOUT)
    pending = jobs.submit("en_espera", lambda report: "no debería ejecutarse")
    assert client.get(f"/api/jobs/{pending.id}").json()["status"] == "pendiente"
    r = client.delete(f"/api/jobs/{pending.id}")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "cancelado"
    assert body["finished_at"]
    gate.set()
    for job in busy:
        jobs.wait(job.id, timeout=TIMEOUT)
    assert client.get(f"/api/jobs/{pending.id}").json()["result"] is None


def test_cancel_finished_job_is_409_in_spanish(client, jobs):
    job = jobs.submit("prueba", lambda report: {"ok": True})
    jobs.wait(job.id, timeout=TIMEOUT)
    r = client.delete(f"/api/jobs/{job.id}")
    assert r.status_code == 409
    err = r.json()["error"]
    assert err["code"] == "TRABAJO_YA_TERMINADO"
    assert "ya terminó" in err["message"]
    assert err["details"] == {"job_id": job.id, "status": "completado"}
    assert client.get(f"/api/jobs/{job.id}").json()["status"] == "completado"


def test_lab_error_in_job_is_reported_in_spanish(client, jobs):
    def fn(report):
        raise DataError("Faltan datos para el par «KO/PEP».", code="DATOS_INSUFICIENTES")

    job = jobs.submit("prueba", fn)
    jobs.wait(job.id, timeout=TIMEOUT)
    body = client.get(f"/api/jobs/{job.id}").json()
    assert body["status"] == "error"
    assert body["error"]["code"] == "DATOS_INSUFICIENTES"
    assert body["error"]["message"] == "Faltan datos para el par «KO/PEP»."
    listed = client.get("/api/jobs").json()[0]
    assert listed["error"]["code"] == "DATOS_INSUFICIENTES"


def test_unexpected_error_in_job_hides_internals(client, jobs):
    def fn(report):
        raise RuntimeError("detalle interno /ruta/secreta.py línea 42")

    job = jobs.submit("prueba", fn)
    jobs.wait(job.id, timeout=TIMEOUT)
    r = client.get(f"/api/jobs/{job.id}")
    body = r.json()
    assert body["status"] == "error"
    assert body["error"] == {
        "code": "ERROR_INTERNO",
        "message": INTERNAL_ERROR_MESSAGE,
        "details": {},
    }
    assert "secreta" not in r.text
    assert "Traceback" not in r.text


def test_cancel_rechecks_status_under_the_lock(client, jobs, monkeypatch):
    """Carrera: el trabajo termina entre la consulta inicial y el lock de ``cancel``.

    Se simula devolviendo desde ``get`` una copia «en_curso» ya desactualizada: ``cancel`` debe
    volver a mirar el estado dentro del lock y responder 409, sin marcar cancel_requested."""
    job = jobs.submit("prueba", lambda report: {"ok": True})
    jobs.wait(job.id, timeout=TIMEOUT)
    stale = jobs.get(job.id).model_copy(update={"status": "en_curso"})
    monkeypatch.setattr(jobs, "get", lambda job_id: stale)
    r = client.delete(f"/api/jobs/{job.id}")
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "TRABAJO_YA_TERMINADO"
    monkeypatch.undo()
    done = jobs.get(job.id)
    assert done.status == "completado"
    assert done.cancel_requested is False


def test_comparison_result_is_described_in_the_schema(client) -> None:
    """Regresión: JobOut.result no tenía tipo y CompareResult/CompareItem no estaban en el esquema
    (la fase 3 genera sus tipos desde backend/openapi.json).

    Fase 4 (H12): el resultado es una unión DISCRIMINADA por ``kind`` (CompareResult,
    RankingResult y WalkForwardResult), sin el diccionario libre de antes en el esquema."""
    schemas = client.get("/openapi.json").json()["components"]["schemas"]
    assert {
        "CompareResult",
        "CompareItem",
        "RankingResult",
        "WalkForwardResult",
        "ErrorBody",
    } <= set(schemas)
    result = schemas["JobOut"]["properties"]["result"]
    union, null = result["anyOf"]
    assert null == {"type": "null"}
    assert union["discriminator"] == {
        "propertyName": "kind",
        "mapping": {
            "comparacion": "#/components/schemas/CompareResult",
            "ranking": "#/components/schemas/RankingResult",
            "avance_por_ventanas": "#/components/schemas/WalkForwardResult",
        },
    }
    assert [option["$ref"] for option in union["oneOf"]] == [
        "#/components/schemas/CompareResult",
        "#/components/schemas/RankingResult",
        "#/components/schemas/WalkForwardResult",
    ]
    assert "CompareResult" in result["description"]
    assert "RankingResult" in result["description"]
    assert "WalkForwardResult" in result["description"]
    assert schemas["CompareResult"]["properties"]["kind"]["const"] == "comparacion"
    assert schemas["RankingResult"]["properties"]["kind"]["const"] == "ranking"
    assert schemas["WalkForwardResult"]["properties"]["kind"]["const"] == "avance_por_ventanas"
    error = schemas["JobOut"]["properties"]["error"]
    assert {"$ref": "#/components/schemas/ErrorBody"} in error["anyOf"]
    assert "synthetic" in schemas["JobSummaryOut"]["properties"]


def test_shutdown_stops_running_jobs_at_the_next_checkpoint() -> None:
    """Regresión: Ctrl+C con comparaciones en curso esperaba a que terminaran (29 s)."""
    import time

    manager = JobManager(max_workers=1)
    started = threading.Event()

    def long_job(report):
        started.set()
        for i in range(200):  # unos 20 s si nadie lo detiene
            report(i / 200, f"Par {i + 1} de 200")
            time.sleep(0.1)
        return {"ok": True}

    job = manager.submit("prueba", long_job)
    pending = manager.submit("prueba", long_job)
    assert started.wait(TIMEOUT)
    t0 = time.monotonic()
    manager.shutdown()
    assert time.monotonic() - t0 < 2.0
    assert manager.get(job.id).status == "cancelado"
    assert manager.get(pending.id).status == "cancelado"


# --------------------------------------------------------------------------- unión por kind (H12)


def _ranking_fixture() -> dict[str, Any]:
    return json.loads(RANKING_FIXTURE.read_text(encoding="utf-8"))["resultado"]


def test_un_resultado_de_ranking_con_items_no_se_convierte_en_compare_result(client, jobs):
    """Regresión H12: con la unión evaluada en orden, un resultado de ranking que tuviera una
    clave ``items`` se convertía en ``CompareResult`` y perdía sus campos (filas, familia…)."""
    ranking = {**_ranking_fixture(), "items": []}
    # La unión decide por kind, nunca por las claves que coinciden.
    model = TypeAdapter(JobResult).validate_python(ranking)
    assert isinstance(model, RankingResult)
    assert not isinstance(model, CompareResult)

    job = jobs.submit("ranking", lambda report: ranking, title="Ranking")
    jobs.wait(job.id, timeout=TIMEOUT)
    r = client.get(f"/api/jobs/{job.id}")
    assert r.status_code == 200, r.text
    result = r.json()["result"]
    assert result["kind"] == "ranking"
    expected = RankingResult.model_validate(ranking).model_dump(mode="json")
    assert result == expected  # mismas filas, familia y notas; «items» no es de RankingResult
    assert result["rows"] == _ranking_fixture()["rows"]
    assert "note" not in result and "metric_help" not in result  # campos de CompareResult


def test_un_resultado_de_comparacion_lleva_kind_comparacion(client, jobs):
    """Los trabajos de comparación siguen igual salvo el campo ``kind`` (H12)."""
    job = jobs.submit("comparacion", lambda report: CompareResult(items=[]), title="Comparación")
    jobs.wait(job.id, timeout=TIMEOUT)
    result = client.get(f"/api/jobs/{job.id}").json()["result"]
    assert result["kind"] == "comparacion"
    assert result["items"] == []
    assert set(result) == {"kind", "items", "metric_help", "note", "disclaimer", "synthetic"}


def test_un_ranking_real_viaja_sin_cambios_por_el_trabajo(client, jobs):
    """Un ``RankingResult`` real (4 series, 6 pares) sale por GET /api/jobs/{id} idéntico al que
    devolvió el trabajo: la unión lo valida como RankingResult y no pierde ni añade campos."""
    data = MemoryData(small_universe(n=900))
    request = universe_request(["KO", "PEP", "XOM", "AAPL"])
    expected: dict[str, Any] = {}

    def fn(report):
        result = rank_universe(request, data, None, no_report)
        expected.update(json.loads(json.dumps(result.model_dump(mode="json"))))
        return result

    job = jobs.submit("ranking", fn, title="Ranking de 4 series")
    jobs.wait(job.id, timeout=60.0)
    r = client.get(f"/api/jobs/{job.id}")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "completado", body["error"]
    assert body["result"] == expected
    assert body["result"]["rows"], "el universo pequeño tiene pares clasificados"
    assert body["synthetic"] is False


def test_el_resultado_de_un_tipo_con_modelo_tiene_que_validar(client, jobs):
    """Un trabajo «ranking» cuyo resultado no es un RankingResult es un error de programación:
    500 en español, sin trazas (nunca un diccionario libre bajo un tipo conocido)."""
    job = jobs.submit("ranking", lambda report: {"kind": "ranking", "items": []})
    jobs.wait(job.id, timeout=TIMEOUT)
    r = client.get(f"/api/jobs/{job.id}")
    assert r.status_code == 500
    assert r.json()["error"]["code"] == "ERROR_INTERNO"
    # Un resultado de comparación bajo un trabajo de ranking tampoco vale.
    job = jobs.submit("ranking", lambda report: CompareResult(items=[]))
    jobs.wait(job.id, timeout=TIMEOUT)
    assert client.get(f"/api/jobs/{job.id}").status_code == 500


# --------------------------------------------------------------------------- un ranking a la vez


def _waiting(release: threading.Event, started: threading.Event | None = None):
    def fn(report):
        if started is not None:
            started.set()
        assert release.wait(TIMEOUT)
        return {"ok": True}

    return fn


def _race(manager: JobManager, release: threading.Event) -> list[Any]:
    """Dos hilos que llaman a ``submit(…, exclusive_kind="ranking")`` justo a la vez (una
    barrera antes de la llamada); devuelve el trabajo o el error de cada uno."""
    barrier = threading.Barrier(2)
    outcomes: list[Any] = []
    lock = threading.Lock()

    def attempt() -> None:
        barrier.wait(TIMEOUT)
        try:
            outcome: Any = manager.submit(
                "ranking", _waiting(release), title="Ranking", exclusive_kind="ranking"
            )
        except LabError as exc:
            outcome = exc
        with lock:
            outcomes.append(outcome)

    threads = [threading.Thread(target=attempt) for _ in range(2)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(TIMEOUT)
    return outcomes


def test_exclusive_kind_sin_carrera_entre_dos_hilos():
    """H36: dos hilos llaman a la vez a ``submit(…, exclusive_kind="ranking")`` (una barrera
    justo antes de la llamada): exactamente uno recibe el trabajo y el otro RANKING_EN_CURSO.
    Se repite 50 veces."""
    manager = JobManager(max_workers=2)
    try:
        for _ in range(50):
            release = threading.Event()
            outcomes = _race(manager, release)
            jobs_ok = [o for o in outcomes if not isinstance(o, LabError)]
            errors = [o for o in outcomes if isinstance(o, LabError)]
            assert len(jobs_ok) == 1 and len(errors) == 1, outcomes
            error = errors[0]
            assert isinstance(error, ConfigError)
            assert error.code == "RANKING_EN_CURSO"
            assert lab_error_status(error) == 400
            assert error.details["job_id"] == jobs_ok[0].id
            release.set()
            assert manager.wait(jobs_ok[0].id, timeout=TIMEOUT).status == "completado"
    finally:
        manager.shutdown()


def test_exclusive_kind_con_el_primero_terminado_entra_otro_y_otros_tipos_no_bloquean():
    manager = JobManager(max_workers=2)
    release = threading.Event()
    try:
        started = threading.Event()
        first = manager.submit(
            "ranking", _waiting(release, started), title="Ranking 1", exclusive_kind="ranking"
        )
        assert started.wait(TIMEOUT)
        with pytest.raises(ConfigError) as exc:
            manager.submit("ranking", _waiting(release), exclusive_kind="ranking")
        assert exc.value.code == "RANKING_EN_CURSO"
        assert exc.value.message == (
            "Ya se está calculando un ranking: espera a que termine o cancélalo."
        )
        assert exc.value.details["status"] == "en_curso"
        assert exc.value.details["status_url"] == f"/api/jobs/{first.id}"
        # Un trabajo de otro tipo no se bloquea (ni el ranking lo bloquea a él).
        other = manager.submit("comparacion", lambda report: {"ok": True})
        assert manager.wait(other.id, timeout=TIMEOUT).status == "completado"
        # Sin exclusive_kind no se comprueba nada (solo las rutas del ranking lo piden).
        free = manager.submit("ranking", lambda report: {"ok": True})
        release.set()
        assert manager.wait(first.id, timeout=TIMEOUT).status == "completado"
        assert manager.wait(free.id, timeout=TIMEOUT).status == "completado"
        third = manager.submit(
            "ranking", lambda report: {"ok": True}, title="Ranking 3", exclusive_kind="ranking"
        )
        assert manager.wait(third.id, timeout=TIMEOUT).status == "completado"
    finally:
        release.set()
        manager.shutdown()


def test_exclusive_kind_cuenta_los_pendientes_y_no_los_cancelados():
    """Un ranking en cola (pendiente) también bloquea; uno cancelado o terminado con error, no."""
    manager = JobManager(max_workers=1)
    release = threading.Event()
    try:
        started = threading.Event()
        busy = manager.submit("comparacion", _waiting(release, started))
        assert started.wait(TIMEOUT)
        queued = manager.submit("ranking", _waiting(release), exclusive_kind="ranking")
        assert manager.get(queued.id).status == "pendiente"
        with pytest.raises(ConfigError) as exc:
            manager.submit("ranking", _waiting(release), exclusive_kind="ranking")
        assert exc.value.code == "RANKING_EN_CURSO"
        assert exc.value.details["status"] == "pendiente"
        assert manager.cancel(queued.id).status == "cancelado"
        after_cancel = manager.submit("ranking", _waiting(release), exclusive_kind="ranking")
        release.set()
        for job in (busy, after_cancel):
            assert manager.wait(job.id, timeout=TIMEOUT).status == "completado"

        def broken(report):
            raise DataError("Sin datos para el universo.", code="UNIVERSO_INSUFICIENTE")

        failed = manager.submit("ranking", broken, exclusive_kind="ranking")
        assert manager.wait(failed.id, timeout=TIMEOUT).status == "error"
        ok = manager.submit("ranking", lambda report: {"ok": True}, exclusive_kind="ranking")
        assert manager.wait(ok.id, timeout=TIMEOUT).status == "completado"
    finally:
        release.set()
        manager.shutdown()


def test_exclusive_kind_avisa_si_ya_se_pidio_cancelar():
    manager = JobManager(max_workers=1)
    release = threading.Event()
    try:
        started = threading.Event()
        running = manager.submit("ranking", _waiting(release, started), exclusive_kind="ranking")
        assert started.wait(TIMEOUT)
        assert manager.cancel(running.id).cancel_requested
        with pytest.raises(ConfigError) as exc:
            manager.submit("ranking", _waiting(release), exclusive_kind="ranking")
        assert exc.value.code == "RANKING_EN_CURSO"
        assert "Su cancelación ya se pidió" in exc.value.message
    finally:
        release.set()
        manager.shutdown()


def test_exclusive_kind_sin_error_registrado_es_un_error_de_programacion():
    manager = JobManager(max_workers=1)
    try:
        with pytest.raises(ValueError, match="EXCLUSIVE_ERRORS"):
            manager.submit("comparacion", lambda report: 1, exclusive_kind="comparacion")
        assert manager.list() == []
    finally:
        manager.shutdown()


# --------------------------------------------------------------------------- finished_result


def test_finished_result_distingue_los_cuatro_errores_de_la_exportacion():
    """Tabla de A.7 (H36): 404 TRABAJO_NO_ENCONTRADO, 400 TRABAJO_DE_OTRO_TIPO, 409
    TRABAJO_NO_TERMINADO y 409 TRABAJO_SIN_RESULTADO, en español."""
    manager = JobManager(max_workers=2)
    release = threading.Event()
    try:
        # 1. No existe (o se descartó por antigüedad): 404 con el camino de /replay.
        with pytest.raises(DataError) as exc:
            manager.finished_result("no-existe", "ranking")
        assert exc.value.code == "TRABAJO_NO_ENCONTRADO"
        assert lab_error_status(exc.value) == 404
        assert "No existe el trabajo «no-existe»" in exc.value.message
        assert "ranking_config.json a POST /api/universe/rank/replay" in exc.value.message

        # 2. Existe pero es de otro tipo: 400.
        compare = manager.submit("comparacion", lambda report: CompareResult(items=[]))
        manager.wait(compare.id, timeout=TIMEOUT)
        with pytest.raises(ConfigError) as exc:
            manager.finished_result(compare.id, "ranking")
        assert exc.value.code == "TRABAJO_DE_OTRO_TIPO"
        assert lab_error_status(exc.value) == 400
        assert exc.value.message == (
            f"El trabajo {compare.id} es de tipo «comparacion»: solo se pueden exportar como "
            "ranking los trabajos de tipo «ranking»."
        )
        assert exc.value.details["kind_esperado"] == "ranking"

        # 3. Pendiente o en curso: 409 con el progreso.
        started = threading.Event()

        def running(report):
            report(0.45, "Paso 1 de 3: par 2 de 6")
            started.set()
            assert release.wait(TIMEOUT)
            report(0.9, "Paso 3 de 3")  # punto de control: aquí se detiene si se canceló
            return {"ok": True}

        job = manager.submit("ranking", running)
        assert started.wait(TIMEOUT)
        with pytest.raises(ConfigError) as exc:
            manager.finished_result(job.id, "ranking")
        assert exc.value.code == "TRABAJO_NO_TERMINADO"
        assert lab_error_status(exc.value) == 409
        assert exc.value.message == (
            "El ranking aún se está calculando (45 %): espera a que termine para exportarlo."
        )

        # 4. Cancelado o con error: 409 con el estado (y el código del error).
        assert manager.cancel(job.id).cancel_requested
        release.set()
        assert manager.wait(job.id, timeout=TIMEOUT).status == "cancelado"
        with pytest.raises(ConfigError) as exc:
            manager.finished_result(job.id, "ranking")
        assert exc.value.code == "TRABAJO_SIN_RESULTADO"
        assert lab_error_status(exc.value) == 409
        assert exc.value.message == (
            "El ranking terminó con estado «cancelado» y no tiene resultado que exportar."
        )

        def broken(report):
            raise DataError("Menos de 2 series cargadas.", code="UNIVERSO_INSUFICIENTE")

        failed = manager.submit("ranking", broken)
        manager.wait(failed.id, timeout=TIMEOUT)
        with pytest.raises(ConfigError) as exc:
            manager.finished_result(failed.id, "ranking")
        assert exc.value.code == "TRABAJO_SIN_RESULTADO"
        assert "«error» (código UNIVERSO_INSUFICIENTE)" in exc.value.message
        assert exc.value.details["error_code"] == "UNIVERSO_INSUFICIENTE"

        # Terminado y del tipo pedido: el resultado tal cual (JSON).
        done = manager.submit("ranking", lambda report: {"filas": [1, 2]})
        manager.wait(done.id, timeout=TIMEOUT)
        assert manager.finished_result(done.id, "ranking") == {"filas": [1, 2]}
    finally:
        release.set()
        manager.shutdown()


def test_finished_result_de_un_ranking_en_cola_dice_que_espera():
    manager = JobManager(max_workers=1)
    release = threading.Event()
    try:
        started = threading.Event()
        busy = manager.submit("comparacion", _waiting(release, started))
        assert started.wait(TIMEOUT)
        queued = manager.submit("avance_por_ventanas", _waiting(release))
        with pytest.raises(ConfigError) as exc:
            manager.finished_result(queued.id, "avance_por_ventanas")
        assert exc.value.code == "TRABAJO_NO_TERMINADO"
        assert exc.value.message == (
            "El avance por ventanas aún está en espera de empezar a calcularse: espera a que "
            "termine para exportarlo."
        )
        release.set()
        manager.wait(busy.id, timeout=TIMEOUT)
        manager.wait(queued.id, timeout=TIMEOUT)
    finally:
        release.set()
        manager.shutdown()


def test_codigos_de_conflicto_de_los_trabajos():
    assert {"TRABAJO_NO_TERMINADO", "TRABAJO_SIN_RESULTADO"} <= CONFLICT_CODES
    for code in ("TRABAJO_NO_TERMINADO", "TRABAJO_SIN_RESULTADO"):
        assert lab_error_status(ConfigError("x", code=code)) == 409
    assert lab_error_status(ConfigError("x", code="TRABAJO_DE_OTRO_TIPO")) == 400
    assert lab_error_status(ConfigError("x", code="RANKING_EN_CURSO")) == 400


def test_errores_de_finished_result_por_http(client, jobs):
    """Con el manejador de errores de la API: los mismos códigos y estados HTTP en el formato
    {"error": {code, message, details}} (la ruta de exportación del ranking es de WP8b)."""
    from fastapi import APIRouter

    router = APIRouter()

    @router.get("/api/_prueba/resultado/{job_id}")
    def exportar(job_id: str) -> Any:
        return jobs.finished_result(job_id, "ranking")

    client.app.include_router(router)
    compare = jobs.submit("comparacion", lambda report: CompareResult(items=[]))
    jobs.wait(compare.id, timeout=TIMEOUT)
    r = client.get("/api/_prueba/resultado/no-existe")
    assert (r.status_code, r.json()["error"]["code"]) == (404, "TRABAJO_NO_ENCONTRADO")
    r = client.get(f"/api/_prueba/resultado/{compare.id}")
    assert (r.status_code, r.json()["error"]["code"]) == (400, "TRABAJO_DE_OTRO_TIPO")
    assert r.json()["error"]["details"]["kind"] == "comparacion"


# --------------------------------------------------------------------------- retención (H11)


def test_retencion_de_como_mucho_10_resultados_de_ranking():
    """Con 11 rankings terminados quedan los 10 más recientes; el más antiguo da 404
    TRABAJO_NO_ENCONTRADO (también al exportarlo). Los trabajos de comparación no cuentan."""
    assert MAX_RANKING_RESULTS == 10
    manager = JobManager(max_workers=2)
    try:
        rankings = []
        compares = []
        for i in range(11):
            job = manager.submit("ranking", lambda report, i=i: {"n": i}, title=f"Ranking {i}")
            manager.wait(job.id, timeout=TIMEOUT)
            rankings.append(job.id)
            other = manager.submit("comparacion", lambda report: CompareResult(items=[]))
            manager.wait(other.id, timeout=TIMEOUT)
            compares.append(other.id)
        with pytest.raises(DataError) as exc:
            manager.get(rankings[0])
        assert exc.value.code == "TRABAJO_NO_ENCONTRADO"
        with pytest.raises(DataError) as exc:
            manager.finished_result(rankings[0], "ranking")
        assert exc.value.code == "TRABAJO_NO_ENCONTRADO"
        assert "/api/universe/rank/replay" in exc.value.message
        for i, job_id in enumerate(rankings[1:], start=1):
            assert manager.finished_result(job_id, "ranking") == {"n": i}
        for job_id in compares:  # 11 comparaciones: ninguna se descarta
            assert manager.get(job_id).status == "completado"
        listed = manager.list()
        assert sum(j.kind == "ranking" for j in listed) == 10
        assert sum(j.kind == "comparacion" for j in listed) == 11
    finally:
        manager.shutdown()


def test_retencion_solo_cuenta_los_rankings_con_resultado():
    """Un ranking con error o cancelado no guarda resultado: no cuenta en el límite de 10 (y
    se descarta con la retención general de 200 trabajos)."""
    manager = JobManager(max_workers=1, max_results_by_kind={"ranking": 2})
    try:

        def broken(report):
            raise DataError("Sin datos.", code="UNIVERSO_INSUFICIENTE")

        failed = manager.submit("ranking", broken)
        manager.wait(failed.id, timeout=TIMEOUT)
        done = []
        for i in range(3):
            job = manager.submit("ranking", lambda report, i=i: {"n": i})
            manager.wait(job.id, timeout=TIMEOUT)
            done.append(job.id)
        assert manager.get(failed.id).status == "error"
        with pytest.raises(DataError):
            manager.get(done[0])
        assert [manager.get(j).status for j in done[1:]] == ["completado", "completado"]
    finally:
        manager.shutdown()


def test_la_api_usa_el_limite_de_resultados_de_ranking(app):
    assert app.state.lab.jobs.max_results_by_kind == {
        "ranking": MAX_RANKING_RESULTS,
        "avance_por_ventanas": MAX_WALKFORWARD_RESULTS,
    }


def test_retencion_de_como_mucho_10_resultados_del_avance():
    """Revisión de la fase 4 (H56): los resultados del avance (de 2,5 a 6,9 MB de JSON cada
    uno) no tenían límite propio y se acumulaban hasta 200 trabajos. Ahora quedan los 10 más
    recientes; el 404 del descartado dice cómo recuperarlo, también en GET /api/jobs/{id}."""
    assert MAX_WALKFORWARD_RESULTS == 10
    manager = JobManager(max_workers=2)
    try:
        ids = []
        for i in range(11):
            job = manager.submit("avance_por_ventanas", lambda report, i=i: {"n": i})
            manager.wait(job.id, timeout=TIMEOUT)
            ids.append(job.id)
        with pytest.raises(DataError) as exc:
            manager.get(ids[0])
        assert exc.value.code == "TRABAJO_NO_ENCONTRADO"
        assert "POST /api/walkforward" in exc.value.message
        assert "misma configuración fijada" in exc.value.message
        assert [manager.get(j).result for j in ids[1:]] == [{"n": i} for i in range(1, 11)]
        assert sum(j.kind == "avance_por_ventanas" for j in manager.list()) == 10
        # Un id que nunca existió sigue con el mensaje genérico.
        with pytest.raises(DataError) as exc:
            manager.get("0" * 32)
        assert "walkforward" not in exc.value.message
    finally:
        manager.shutdown()


def test_el_registro_de_descartados_esta_acotado(monkeypatch):
    monkeypatch.setattr(jobs_module, "MAX_DROPPED_REMEMBERED", 3)
    manager = JobManager(max_workers=1, max_results_by_kind={"avance_por_ventanas": 1})
    try:
        ids = []
        for i in range(6):
            job = manager.submit("avance_por_ventanas", lambda report, i=i: {"n": i})
            manager.wait(job.id, timeout=TIMEOUT)
            ids.append(job.id)
        assert list(manager._dropped) == ids[2:5]
    finally:
        manager.shutdown()


def test_la_api_devuelve_404_con_la_pista_del_avance(client, app):
    jobs = app.state.lab.jobs
    jobs.max_results_by_kind["avance_por_ventanas"] = 1
    first = jobs.submit("avance_por_ventanas", lambda report: {"n": 1})
    jobs.wait(first.id, timeout=TIMEOUT)
    second = jobs.submit("avance_por_ventanas", lambda report: {"n": 2})
    jobs.wait(second.id, timeout=TIMEOUT)
    r = client.get(f"/api/jobs/{first.id}")
    assert r.status_code == 404, r.text
    err = r.json()["error"]
    assert err["code"] == "TRABAJO_NO_ENCONTRADO"
    assert "POST /api/walkforward/export" in err["message"]
