"""API del universo (fase 4, WP8b): ranking en segundo plano, reproducción, exportación y
universo SINTÉTICO de demostración.

Decisiones H3–H11, H21, H29 y H36; tabla de errores de la exportación de A.7 (F45). Las pruebas
rápidas usan un universo de 4 series del proveedor falso «yahoo» (6 pares). El progreso y la
cancelación se prueban sin carreras: ``PairGate`` sustituye a ``analyze_pair`` y retiene cada par
hasta que la prueba lo deja seguir. Una sola ejecución del universo SINT-UNI completo (91 pares,
≈ 13 s, una vez por módulo) mide el tamaño del resultado y la regresión de la semilla 7 por la
API.
"""

from __future__ import annotations

import gzip
import io
import json
import threading
import time
import zipfile
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from api_support import FakeYahoo, pair_config
from fastapi.testclient import TestClient

import mrlab.analysis.ranking as ranking
from mrlab import DISCLAIMER
from mrlab.analysis.ranking import (
    RankingRequest,
    UniverseRankConfig,
    ranking_hash,
    verify_ranking_config,
)
from mrlab.api.dto import (
    MAX_UNIVERSE_SERIES,
    RankingResult,
    UniverseRankConfigIn,
    UniverseRankRequest,
)
from mrlab.api.jobs import JobManager
from mrlab.api.main import create_app
from mrlab.api.openapi_models import EducationalOut
from mrlab.api.routers.analysis import MAX_CORRELATION_SERIES
from mrlab.api.routers.jobs import JobResult
from mrlab.api.schemas import JOB_RESULT_CODES
from mrlab.config import BACKEND_ROOT, Settings
from mrlab.data.providers.csv_provider import CSVProvider
from mrlab.data.providers.synthetic import (
    UNIVERSE_SYMBOLS,
    SyntheticProvider,
    synthetic_universe_truth,
)
from mrlab.data.registry import ProviderRegistry
from mrlab.reporting.ranking_export import CONFIG_FILE, FILE_ORDER, RANKING_FILE, README_FILE
from mrlab.reporting.run_config import SeriesRef

TIMEOUT = 60.0
UNIVERSE = ("KO", "PEP", "XOM", "CVX")
RANK = "/api/universe/rank"
REPLAY = "/api/universe/rank/replay"
SYNTHETIC = "/api/universe/synthetic"


def export_url(job_id: str) -> str:
    return f"/api/universe/rank/{job_id}/export"


def series(*symbols: str, provider: str = "yahoo") -> list[dict[str, Any]]:
    ref = {"provider": provider, "start": "2016-01-04", "end": "2021-12-31"}
    return [{"ref": {**ref, "symbol": s}} for s in symbols]


def rank_body(*symbols: str, **extra: Any) -> dict[str, Any]:
    return {"series": series(*(symbols or UNIVERSE)), **extra}


def error_of(r, status: int, code: str) -> dict[str, Any]:
    assert r.status_code == status, r.text
    err = r.json()["error"]
    assert err["code"] == code, err
    return err


def zip_files(content: bytes) -> dict[str, bytes]:
    with zipfile.ZipFile(io.BytesIO(content)) as zf:
        return {info.filename: zf.read(info) for info in zf.infolist()}


@pytest.fixture
def jobs(app) -> JobManager:
    return app.state.lab.jobs


def finished(client: TestClient, jobs: JobManager, job_id: str) -> dict[str, Any]:
    jobs.wait(job_id, timeout=TIMEOUT)
    return client.get(f"/api/jobs/{job_id}").json()


def completed_ranking(client: TestClient, jobs: JobManager, **extra: Any) -> dict[str, Any]:
    r = client.post(RANK, json=rank_body(**extra))
    assert r.status_code == 202, r.text
    job = finished(client, jobs, r.json()["job_id"])
    assert job["status"] == "completado", job
    return job


class PairGate:
    """Sustituye a ``analyze_pair`` en el ranking: avisa al llegar a cada par (``wait_pair``) y
    lo retiene hasta ``step()`` (un par) u ``open()`` (todos). Así el progreso y la cancelación
    se prueban sin carreras."""

    def __init__(self, real) -> None:
        self.real = real
        self.reached = threading.Semaphore(0)
        self.permits = threading.Semaphore(0)
        self.opened = threading.Event()

    def __call__(self, *args, **kwargs):
        self.reached.release()
        deadline = time.monotonic() + TIMEOUT
        while not self.opened.is_set() and not self.permits.acquire(timeout=0.01):
            if time.monotonic() > deadline:
                raise RuntimeError("PairGate: el par no recibió permiso a tiempo")
        return self.real(*args, **kwargs)

    def wait_pair(self) -> None:
        assert self.reached.acquire(timeout=TIMEOUT), "el ranking no llegó al siguiente par"

    def step(self) -> None:
        self.permits.release()

    def open(self) -> None:
        self.opened.set()

    def close(self) -> None:
        self.opened.clear()
        self.reached = threading.Semaphore(0)


@pytest.fixture
def gate(client, monkeypatch) -> Iterator[PairGate]:
    """Pide ``client`` antes: al terminar, la puerta se abre ANTES de cerrar el servidor."""
    pair_gate = PairGate(ranking.analyze_pair)
    monkeypatch.setattr(ranking, "analyze_pair", pair_gate)
    yield pair_gate
    pair_gate.open()


# --------------------------------------------------------------------------- contrato de los DTO


def test_limites_y_modelos_del_universo():
    assert MAX_UNIVERSE_SERIES == ranking.MAX_UNIVERSE_SERIES == MAX_CORRELATION_SERIES == 30
    assert issubclass(RankingResult, EducationalOut)
    assert issubclass(RankingResult, ranking.RankingResult)
    schema = RankingResult.model_json_schema()
    assert schema["properties"]["disclaimer"]["description"] == "Aviso educativo obligatorio."
    # JobOut.result usa el RankingResult de la API (con el aviso educativo), no el del núcleo.
    union = JobResult.__metadata__[0]
    assert union.discriminator == "kind"
    assert RankingResult in JobResult.__origin__.__args__


def test_la_peticion_se_convierte_en_el_modelo_exacto_del_nucleo():
    req = UniverseRankRequest.model_validate(rank_body(include_test=False))
    core = req.to_core()
    assert type(core) is RankingRequest
    assert type(core.series[0].ref) is SeriesRef
    assert [s.ref.symbol for s in core.series] == list(UNIVERSE)
    assert core.weights.as_dict() == ranking.DEFAULT_WEIGHTS


# --------------------------------------------------------------------------- POST /universe/rank


def test_ranking_202_y_resultado_de_tipo_ranking(client, jobs):
    r = client.post(RANK, json=rank_body())
    assert r.status_code == 202, r.text
    accepted = r.json()
    job_id = accepted["job_id"]
    assert accepted["status"] == "pendiente"
    assert accepted["status_url"] == f"/api/jobs/{job_id}"
    assert "4 series (6 pares)" in accepted["message"]
    job = finished(client, jobs, job_id)
    assert job["kind"] == "ranking" and job["status"] == "completado", job
    assert job["title"] == "Ranking de 4 series: KO, PEP, XOM, CVX"
    result = job["result"]
    assert result["kind"] == "ranking"
    assert result["disclaimer"] == DISCLAIMER
    assert result["synthetic"] is False and job["synthetic"] is False
    assert result["n_pairs"] == 6
    assert len(result["rows"]) + len(result["discarded"]) + len(result["not_evaluated"]) == 6
    assert result["family"]["m"] == 2 * result["family"]["n_pairs"]
    assert len(result["config"]["ranking_hash"]) == 64
    # Nunca se ordena por PnL: el orden es el del puntaje (y los puestos, consecutivos).
    scores = [row["score"] for row in result["rows"]]
    assert scores == sorted(scores, reverse=True)
    assert [row["rank"] for row in result["rows"]] == list(range(1, len(scores) + 1))
    # El periodo de prueba no interviene: las series se cortan en el fin de la validación.
    assert result["config"]["cut_dates"]["validation_end"] < result["split"]["universe_end"]
    assert RankingResult.model_validate(result).kind == "ranking"


def test_el_listado_de_trabajos_distingue_rankings_por_su_hash(client, jobs):
    """GET /api/jobs lleva un resumen de cada ranking terminado (hash, clasificados, evaluados
    y m): antes, dos rankings del mismo universo se listaban con el mismo título en la pestaña
    8 y no se podía saber cuál era cuál."""
    other_weights = {
        "cointegracion": 0.5,
        "estabilidad": 0.1,
        "vida_media": 0.1,
        "calidad_ou": 0.1,
        "costes": 0.1,
        "validacion": 0.1,
    }
    ids = []
    for body in (rank_body(), rank_body(weights=other_weights)):
        r = client.post(RANK, json=body)
        assert r.status_code == 202, r.text
        ids.append(r.json()["job_id"])
        finished(client, jobs, ids[-1])
    listed = {j["id"]: j for j in client.get("/api/jobs").json()}
    details = []
    for job_id in ids:
        result = client.get(f"/api/jobs/{job_id}").json()["result"]
        n_rows = len(result["rows"])
        expected = (
            f"ranking {result['config']['ranking_hash'][:8]} · {n_rows} "
            f"{'par clasificado' if n_rows == 1 else 'pares clasificados'} de 6 · "
            f"m = {result['family']['m']}"
        )
        assert listed[job_id]["detail"] == expected
        assert client.get(f"/api/jobs/{job_id}").json()["detail"] == expected
        details.append(expected)
    assert listed[ids[0]]["title"] == listed[ids[1]]["title"]
    assert details[0] != details[1]


def test_el_resumen_nunca_hace_fallar_el_trabajo(jobs):
    def broken(result):
        raise KeyError("rows")

    job = jobs.submit("prueba", lambda report: {"valor": 1}, describe=broken)
    jobs.wait(job.id, timeout=TIMEOUT)
    done = jobs.get(job.id)
    assert done.status == "completado" and done.detail is None
    plain = jobs.submit("prueba", lambda report: {"valor": 1})
    jobs.wait(plain.id, timeout=TIMEOUT)
    assert jobs.get(plain.id).detail is None


def test_progreso_por_par_sin_carreras(client, jobs, gate):
    r = client.post(RANK, json=rank_body())
    assert r.status_code == 202, r.text
    job_id = r.json()["job_id"]
    for k in range(1, 7):
        gate.wait_pair()  # el trabajo está dentro del par k: su progreso ya se informó
        job = client.get(f"/api/jobs/{job_id}").json()
        assert job["status"] == "en_curso"
        assert job["message"].startswith(f"Paso 1 de 3: par {k} de 6 ("), job["message"]
        assert job["progress"] == pytest.approx(0.05 + 0.80 * (k - 1) / 6)
        gate.step()
    assert finished(client, jobs, job_id)["status"] == "completado"


def test_cancelacion_sin_carrera_y_errores_409_de_la_exportacion(client, jobs, gate):
    r = client.post(RANK, json=rank_body())
    job_id = r.json()["job_id"]
    gate.wait_pair()
    # En curso: la exportación responde 409 TRABAJO_NO_TERMINADO.
    err = error_of(client.post(export_url(job_id), json={}), 409, "TRABAJO_NO_TERMINADO")
    assert "aún se está calculando" in err["message"] and "%" in err["message"]
    cancel = client.delete(f"/api/jobs/{job_id}")
    assert cancel.status_code == 200
    assert cancel.json()["cancel_requested"] is True
    gate.open()
    job = finished(client, jobs, job_id)
    assert job["status"] == "cancelado"
    assert job["result"] is None  # nunca un resultado parcial
    err = error_of(client.post(export_url(job_id), json={}), 409, "TRABAJO_SIN_RESULTADO")
    assert "«cancelado»" in err["message"]
    # Cancelado, ya no bloquea: el siguiente ranking entra.
    again = client.post(RANK, json=rank_body())
    assert again.status_code == 202, again.text
    assert finished(client, jobs, again.json()["job_id"])["status"] == "completado"


def test_un_ranking_a_la_vez_tambien_por_replay(client, jobs, gate):
    gate.open()
    config = completed_ranking(client, jobs)["result"]["config"]
    gate.close()
    first = client.post(RANK, json=rank_body())
    assert first.status_code == 202, first.text
    running_id = first.json()["job_id"]
    gate.wait_pair()
    err = error_of(client.post(RANK, json=rank_body("KO", "PEP")), 400, "RANKING_EN_CURSO")
    assert err["message"] == "Ya se está calculando un ranking: espera a que termine o cancélalo."
    assert err["details"]["job_id"] == running_id
    err = error_of(client.post(REPLAY, json=config), 400, "RANKING_EN_CURSO")
    assert err["details"]["job_id"] == running_id
    # Otros tipos de trabajo no se bloquean.
    compare = client.post(
        "/api/backtest/compare", json={"configs": [pair_config(), pair_config("XOM", "CVX")]}
    )
    assert compare.status_code == 202, compare.text
    assert finished(client, jobs, compare.json()["job_id"])["status"] == "completado"
    gate.open()
    assert finished(client, jobs, running_id)["status"] == "completado"


def _two_simultaneous_posts(client: TestClient) -> list[Any]:
    """Dos POST /universe/rank desde dos hilos, con una barrera justo antes de la llamada."""
    barrier = threading.Barrier(2)
    responses: list[Any] = []
    lock = threading.Lock()

    def post() -> None:
        barrier.wait(TIMEOUT)
        response = client.post(RANK, json=rank_body())
        with lock:
            responses.append(response)

    threads = [threading.Thread(target=post) for _ in range(2)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(TIMEOUT)
    return responses


def test_dos_post_simultaneos_dan_un_202_y_un_400(client, jobs, gate):
    for _ in range(5):
        gate.close()
        responses = _two_simultaneous_posts(client)
        assert sorted(r.status_code for r in responses) == [202, 400]
        accepted = next(r for r in responses if r.status_code == 202).json()
        rejected = next(r for r in responses if r.status_code == 400).json()["error"]
        assert rejected["code"] == "RANKING_EN_CURSO"
        assert rejected["details"]["job_id"] == accepted["job_id"]
        client.delete(f"/api/jobs/{accepted['job_id']}")
        gate.open()
        assert finished(client, jobs, accepted["job_id"])["status"] in ("cancelado", "completado")
    rankings = [j for j in client.get("/api/jobs").json() if j["kind"] == "ranking"]
    assert len(rankings) == 5


@pytest.mark.parametrize(
    ("body", "status", "code"),
    [
        (rank_body("KO"), 400, "UNIVERSO_INSUFICIENTE"),
        (rank_body(*[f"S{i:02d}" for i in range(31)]), 422, "PETICION_INVALIDA"),
        (rank_body("KO", "ko"), 400, "UNIVERSO_DUPLICADO"),
        (rank_body(weights={"cointegracion": 0.5}), 400, "PESOS_INVALIDOS"),
        (
            rank_body(weights={"cointegracion": -0.25, "estabilidad": 0.70}),
            400,
            "PESOS_INVALIDOS",
        ),
        (rank_body(analysis={"direction": "a_sobre_b"}), 400, "CONFIGURACION_ANALISIS_INVALIDA"),
        (
            rank_body(analysis={"split": {"train": 0.8, "validation": 0.0, "test": 0.2}}),
            400,
            "CONFIGURACION_ANALISIS_INVALIDA",
        ),
        (rank_body(include_test=True), 400, "PRUEBA_SOLO_EN_ESTUDIO"),
        (rank_body(frozen_split=None), 422, "PETICION_INVALIDA"),
    ],
    ids=[
        "1_serie",
        "31_series",
        "duplicada",
        "pesos_no_suman_1",
        "peso_negativo",
        "direccion_fijada",
        "sin_validacion",
        "include_test",
        "campo_desconocido",
    ],
)
def test_errores_previos_sin_crear_trabajo(client, body, status, code):
    err = error_of(client.post(RANK, json=body), status, code)
    assert err["message"].strip()
    assert client.get("/api/jobs").json() == []


def test_mensajes_de_las_comprobaciones_previas(client):
    err = error_of(
        client.post(RANK, json=rank_body(analysis={"direction": "b_sobre_a"})),
        400,
        "CONFIGURACION_ANALISIS_INVALIDA",
    )
    assert "deja la dirección en automática" in err["message"]
    split = {"train": 0.8, "validation": 0.0, "test": 0.2}
    err = error_of(
        client.post(RANK, json=rank_body(analysis={"split": split})),
        400,
        "CONFIGURACION_ANALISIS_INVALIDA",
    )
    assert "El ranking puntúa la validación" in err["message"]
    err = error_of(client.post(RANK, json=rank_body("KO")), 400, "UNIVERSO_INSUFICIENTE")
    assert "entre 2 y 30 series" in err["message"]


# --------------------------------------------------------------------------- reproducción


def _config_without_snapshot(config: dict[str, Any]) -> dict[str, Any]:
    """La configuración con la primera serie sin instantánea y el hash RECALCULADO (para que el
    error sea el de la instantánea y no el del hash)."""
    changed = json.loads(json.dumps(config))
    changed["series"][0]["ref"]["snapshot_id"] = None
    changed["ranking_hash"] = None
    changed["ranking_hash"] = ranking_hash(UniverseRankConfig.model_validate(changed))
    return changed


def test_replay_comprueba_version_hash_e_instantaneas(client, jobs):
    config = completed_ranking(client, jobs)["result"]["config"]
    # La versión del esquema se comprueba antes que la forma del resto.
    err = error_of(
        client.post(REPLAY, json={"schema_version": 2, "otra_forma": True}),
        400,
        "RANKING_CONFIG_VERSION_DESCONOCIDA",
    )
    assert "versión de esquema 2" in err["message"]
    tampered = json.loads(json.dumps(config))
    tampered["strategy"]["entry_z"] = 2.5
    err = error_of(client.post(REPLAY, json=tampered), 400, "RANKING_CONFIG_HASH_DISTINTO")
    assert "el hash no coincide" in err["message"]
    err = error_of(
        client.post(REPLAY, json=_config_without_snapshot(config)), 400, "RANKING_CONFIG_INVALIDO"
    )
    assert err["details"]["sin_instantanea"] == [config["series"][0]["ref"]["symbol"]]
    error_of(client.post(REPLAY, json={**config, "extra": 1}), 422, "PETICION_INVALIDA")
    # Ningún trabajo nuevo: solo el ranking original.
    assert len(client.get("/api/jobs").json()) == 1


def test_la_configuracion_de_la_api_conserva_el_hash(client, jobs):
    config = completed_ranking(client, jobs)["result"]["config"]
    core = UniverseRankConfigIn.model_validate(config).to_core()
    assert type(core) is UniverseRankConfig
    assert verify_ranking_config(core).ranking_hash == config["ranking_hash"]


def test_ida_y_vuelta_zip_replay_zip_identico(client, jobs):
    job = completed_ranking(client, jobs)
    first = client.post(export_url(job["id"]), json={})
    assert first.status_code == 200, first.text
    files = zip_files(first.content)
    leeme = files[README_FILE].decode("utf-8")
    # El LEEME cita la ruta de reproducción, que existe con ese nombre exacto.
    assert "POST /api/universe/rank/replay" in leeme
    assert REPLAY in client.app.openapi()["paths"]
    replayed = client.post(REPLAY, json=json.loads(files[CONFIG_FILE]))
    assert replayed.status_code == 202, replayed.text
    assert "Reproducción del ranking de 4 series" in replayed.json()["message"]
    again = finished(client, jobs, replayed.json()["job_id"])
    assert again["status"] == "completado" and again["kind"] == "ranking", again
    second = client.post(export_url(again["id"]), json={})
    assert second.status_code == 200
    assert second.content == first.content
    assert second.headers["content-disposition"] == first.headers["content-disposition"]


def test_replay_con_una_instantanea_que_falta_se_detiene(client, jobs, lab_settings):
    """H53 (revisión de la fase 4): si una instantánea fijada en ranking_config.json no está en
    la caché, la reproducción NO clasifica un universo menor (otra familia, otro m, otro hash)
    como si fuera el original: el trabajo termina con error SNAPSHOT_NO_ENCONTRADO, que nombra
    la serie que falta y dice por qué se detiene."""
    job = completed_ranking(client, jobs)
    config = json.loads(zip_files(client.post(export_url(job["id"]), json={}).content)[CONFIG_FILE])
    missing = config["series"][-1]["ref"]
    removed = list(Path(lab_settings.cache_dir).glob(f"*/*/{missing['snapshot_id']}.parquet"))
    assert len(removed) == 1
    removed[0].unlink()
    r = client.post(REPLAY, json=config)
    assert r.status_code == 202, r.text
    failed = finished(client, jobs, r.json()["job_id"])
    assert failed["status"] == "error", failed
    assert failed.get("result") is None
    err = failed["error"]
    assert err["code"] == "SNAPSHOT_NO_ENCONTRADO", err
    assert "La reproducción del ranking se detuvo: 1 de las 4 series" in err["message"]
    assert f"«{missing['symbol']}»" in err["message"]
    assert "no reproduciría el ranking original" in err["message"]
    assert [s["symbol"] for s in err["details"]["series_no_cargadas"]] == [missing["symbol"]]
    assert (err["details"]["pedidas"], err["details"]["cargadas"]) == (4, 3)


def test_replay_sin_instantanea_sintetica_no_habla_de_yahoo(client, jobs, lab_settings):
    """Conocido de la fase 4: el error de una instantánea SINTÉTICA que falta explicaba que «Yahoo
    reajusta todo el histórico». Una serie sintética se regenera igual con su semilla: el
    mensaje lo dice y no nombra a Yahoo."""
    universe = client.get(SYNTHETIC).json()
    ref = {"provider": "synthetic", "start": universe["start"], "end": universe["end"]}
    body = {"series": [{"ref": {**ref, "symbol": s}} for s in UNIVERSE_SYMBOLS[:3]]}
    r = client.post(RANK, json=body)
    assert r.status_code == 202, r.text
    job = finished(client, jobs, r.json()["job_id"])
    assert job["status"] == "completado", job
    files = zip_files(client.post(export_url(job["id"]), json={}).content)
    config = json.loads(files[f"SINTETICO_{CONFIG_FILE}"])
    missing = config["series"][0]["ref"]
    for path in Path(lab_settings.cache_dir).glob(f"*/*/{missing['snapshot_id']}.parquet"):
        path.unlink()
    r = client.post(REPLAY, json=config)
    assert r.status_code == 202, r.text
    err = finished(client, jobs, r.json()["job_id"])["error"]
    assert err["code"] == "SNAPSHOT_NO_ENCONTRADO", err
    assert "Yahoo" not in err["message"]
    assert "serie SINTÉTICA" in err["message"]
    assert "con la misma semilla y los mismos parámetros" in err["message"]


# --------------------------------------------------------------------------- exportación


def test_exportacion_zip_determinista(client, jobs):
    job = completed_ranking(client, jobs)
    first = client.post(export_url(job["id"]), json={})
    assert first.status_code == 200, first.text
    assert first.headers["content-type"] == "application/zip"
    hash8 = job["result"]["config"]["ranking_hash"][:8]
    assert first.headers["content-disposition"] == f'attachment; filename="ranking_{hash8}.zip"'
    second = client.post(export_url(job["id"]), json={"weights": None, "excel_es": False})
    assert second.content == first.content
    with zipfile.ZipFile(io.BytesIO(first.content)) as zf:
        infos = zf.infolist()
    assert [i.filename for i in infos] == list(FILE_ORDER)
    assert {i.date_time for i in infos} == {(1980, 1, 1, 0, 0, 0)}
    assert {i.external_attr >> 16 for i in infos} == {0o644}
    files = zip_files(first.content)
    config = json.loads(files[CONFIG_FILE])
    assert config["ranking_hash"] == job["result"]["config"]["ranking_hash"]
    ranking_csv = files[RANKING_FILE].decode("utf-8")
    assert "tipo_datos" in ranking_csv.splitlines()[0]
    assert "SINTETICO" not in ranking_csv
    if job["result"]["rows"]:
        assert "HISTORICO" in ranking_csv


def test_exportacion_con_otros_pesos_y_formato_excel(client, jobs):
    job = completed_ranking(client, jobs)
    base = zip_files(client.post(export_url(job["id"]), json={}).content)
    weights = {
        "cointegracion": 0.5,
        "estabilidad": 0.1,
        "vida_media": 0.1,
        "calidad_ou": 0.1,
        "costes": 0.1,
        "validacion": 0.1,
    }
    other = client.post(export_url(job["id"]), json={"weights": weights})
    assert other.status_code == 200, other.text
    files = zip_files(other.content)
    config = json.loads(files[CONFIG_FILE])
    assert config["weights"] == weights
    assert config["ranking_hash"] != job["result"]["config"]["ranking_hash"]
    assert f"ranking_{config['ranking_hash'][:8]}.zip" in other.headers["content-disposition"]
    assert "pesos aplicados distintos de los del cálculo" in files[README_FILE].decode("utf-8")
    excel = zip_files(client.post(export_url(job["id"]), json={"excel_es": True}).content)
    assert excel[RANKING_FILE].startswith("﻿".encode())
    assert excel[RANKING_FILE] != base[RANKING_FILE]
    err = error_of(
        client.post(export_url(job["id"]), json={"weights": {**weights, "costes": 0.3}}),
        400,
        "PESOS_INVALIDOS",
    )
    assert "deben sumar 1" in err["message"]


def test_exportacion_trabajo_inexistente_404(client):
    err = error_of(client.post(export_url("no-existe"), json={}), 404, "TRABAJO_NO_ENCONTRADO")
    assert "POST /api/universe/rank/replay" in err["message"]


def test_exportacion_de_un_trabajo_de_comparacion_400(client, jobs):
    r = client.post(
        "/api/backtest/compare", json={"configs": [pair_config(), pair_config("XOM", "CVX")]}
    )
    job_id = r.json()["job_id"]
    err = error_of(client.post(export_url(job_id), json={}), 400, "TRABAJO_DE_OTRO_TIPO")
    assert "«comparacion»" in err["message"] and "«ranking»" in err["message"]
    finished(client, jobs, job_id)
    error_of(client.post(export_url(job_id), json={}), 400, "TRABAJO_DE_OTRO_TIPO")


def test_las_rutas_documentan_sus_errores(client):
    """F45: la exportación documenta los cuatro errores de A.7 en su descripción y en sus
    respuestas; el ranking y la reproducción, sus 400 propios y los errores del trabajo."""
    paths = client.app.openapi()["paths"]
    export = paths["/api/universe/rank/{job_id}/export"]["post"]
    for code in JOB_RESULT_CODES:
        assert code in export["description"], code
    assert "PESOS_INVALIDOS" in export["description"]
    responses = export["responses"]
    assert "TRABAJO_NO_ENCONTRADO" in responses["404"]["description"]
    assert "TRABAJO_DE_OTRO_TIPO" in responses["400"]["description"]
    assert "TRABAJO_NO_TERMINADO" in responses["409"]["description"]
    assert "TRABAJO_SIN_RESULTADO" in responses["409"]["description"]
    assert "application/zip" in responses["200"]["content"]
    rank = paths[RANK]["post"]
    for code in (
        "UNIVERSO_INSUFICIENTE",
        "UNIVERSO_DUPLICADO",
        "CONFIGURACION_ANALISIS_INVALIDA",
        "PESOS_INVALIDOS",
        "RANKING_EN_CURSO",
        "PRUEBA_SOLO_EN_ESTUDIO",
    ):
        assert code in rank["responses"]["400"]["description"], code
    assert "UNIVERSO_SIN_HISTORIAL_COMUN" in rank["description"]
    replay = paths[REPLAY]["post"]
    for code in (
        "RANKING_CONFIG_VERSION_DESCONOCIDA",
        "RANKING_CONFIG_HASH_DISTINTO",
        "RANKING_CONFIG_INVALIDO",
        "RANKING_EN_CURSO",
    ):
        assert code in replay["responses"]["400"]["description"], code
    assert "DIVISION_INCOHERENTE" in replay["description"]
    assert paths[RANK]["post"]["tags"] == ["ranking"]


# --------------------------------------------------------------------------- universo SINTÉTICO


def test_universo_sintetico_y_la_verdad_del_generador(client):
    r = client.get(SYNTHETIC)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["synthetic"] is True and body["data_origin"] == "SINTETICO"
    assert body["disclaimer"] == DISCLAIMER
    assert body["title"].startswith("SINTÉTICO —")
    assert "SINTÉTICOS" in body["notice"] and "no son precios históricos" in body["notice"]
    assert "SINTÉTICOS" in body["note"]
    # H39: BH por sí sola no garantiza la FDR (ni la FDP) en un universo con series compartidas.
    assert "controla" not in body["note"]
    assert "BH por sí sola no lo garantiza" in body["note"]
    assert (body["key"], body["seed"], body["n_obs"]) == ("sint_uni", 7, 1500)
    assert (body["n_series"], body["n_pairs"], body["n_true_pairs"]) == (14, 91, 8)
    assert [s["symbol"] for s in body["series"]] == list(UNIVERSE_SYMBOLS)
    assert {s["provider"] for s in body["series"]} == {"synthetic"}
    assert {(s["start"], s["end"]) for s in body["series"]} == {(body["start"], body["end"])}
    truth = synthetic_universe_truth(7)
    assert body["true_pairs"] == [json.loads(p.model_dump_json()) for p in truth.true_pairs]
    assert [s["group"] for s in body["series_truth"]] == [s.group for s in truth.series]
    assert {g["key"] for g in body["groups"]} == {"G1", "G2", "G3", "LENTO", "CNC", "IND"}


# --------------------------------------------------------------------------- 91 pares (SINT-UNI)


@pytest.fixture(scope="module")
def sint_uni(tmp_path_factory) -> Iterator[tuple[TestClient, dict[str, Any], Any]]:
    """Un ranking del universo SINT-UNI completo por la API (91 pares, una vez por módulo), con
    las series que da GET /universe/synthetic. Devuelve el cliente, el trabajo y la respuesta
    cruda de GET /api/jobs/{id} (para medir lo que viaja comprimido)."""
    data_dir: Path = tmp_path_factory.mktemp("universo") / "data"
    settings = Settings(
        data_dir=data_dir,
        cache_dir=data_dir / "cache",
        studies_dir=data_dir / "studies",
        uploads_dir=data_dir / "uploads",
        providers_file=BACKEND_ROOT / "providers.toml",
        cors_origins="http://localhost:5173",
        job_workers=2,
        max_upload_mb=1.0,
    )
    registry = ProviderRegistry.from_toml(
        settings.providers_file,
        overrides={
            "yahoo": FakeYahoo(),
            "csv": CSVProvider(settings.uploads_dir),
            "synthetic": SyntheticProvider(),
        },
    )
    with TestClient(create_app(settings, registry), raise_server_exceptions=False) as client:
        refs = client.get(SYNTHETIC).json()["series"]
        r = client.post(RANK, json={"series": [{"ref": ref} for ref in refs]})
        assert r.status_code == 202, r.text
        job_id = r.json()["job_id"]
        client.app.state.lab.jobs.wait(job_id, timeout=300)
        raw = client.get(f"/api/jobs/{job_id}", headers={"Accept-Encoding": "gzip"})
        yield client, raw.json(), raw


def _keys(node: Any) -> set[str]:
    if isinstance(node, dict):
        return set(node) | {k for v in node.values() for k in _keys(v)}
    if isinstance(node, list):
        return {k for v in node for k in _keys(v)}
    return set()


def _size(node: Any) -> int:
    return len(json.dumps(node, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))


def test_sint_uni_por_la_api_cinco_verdaderos_y_ningun_falso(sint_uni):
    client, job, _ = sint_uni
    assert job["status"] == "completado" and job["kind"] == "ranking", job.get("error")
    result = job["result"]
    assert result["synthetic"] is True and job["synthetic"] is True
    assert result["config"]["data_origin"] == "SINTETICO"
    assert result["n_pairs"] == 91 and result["family"]["m"] == 182
    truth = client.get(SYNTHETIC).json()
    true_pairs = {(p["symbol_a"], p["symbol_b"]) for p in truth["true_pairs"]}
    found = [tuple(sorted((row["a"], row["b"]))) for row in result["rows"]]
    assert len(found) == 5
    assert set(found) <= true_pairs  # 5 descubrimientos verdaderos y 0 falsos
    export = client.post(export_url(job["id"]), json={})
    assert export.status_code == 200
    assert 'filename="SINTETICO_ranking_' in export.headers["content-disposition"]
    files = zip_files(export.content)
    assert list(files) == [f"SINTETICO_{name}" for name in FILE_ORDER]
    assert "SINTETICO" in files[f"SINTETICO_{RANKING_FILE}"].decode("utf-8")
    assert "HISTORICO" not in files[f"SINTETICO_{RANKING_FILE}"].decode("utf-8")


def test_sint_uni_filas_sin_series_y_tamano(sint_uni):
    """A.5 y H36: las filas no llevan metadatos de las series (``config_parts`` solo tiene el par
    con sus instantáneas, la división común y ``selection_record``); el ``RunConfig`` completo se
    reconstruye con la configuración del ranking. Tamaño medido (desviación del objetivo de
    < 2 KB por fila sin comprimir): las filas pesan ≈ 3,4–4,3 KB por los textos en español de
    las causas, del panel de descarte y de las notas de los componentes; ``config_parts``
    ≈ 0,7 KB. Comprimido (GZipMiddleware), el resultado entero viaja en < 2 KB por fila."""
    _, job, raw = sint_uni
    result = job["result"]
    rows = result["rows"] + result["discarded"]
    assert len(rows) + len(result["not_evaluated"]) == 91
    ref_fields = set(SeriesRef.model_fields)
    for row in rows:
        assert "series" not in _keys(row), row["pair_key"]
        assert "series_meta" not in _keys(row)
        parts = row["config_parts"]
        assert set(parts) == {"pair", "frozen_split", "selection_record"}
        assert set(parts["pair"]) <= {"a", "b", "exec_a", "exec_b"}
        for ref in parts["pair"].values():
            if ref is not None:
                assert set(ref) <= ref_fields and ref["snapshot_id"]
        assert _size(parts) < 1024, row["pair_key"]
        assert _size(row) < 5 * 1024, row["pair_key"]
    # Los metadatos de las series van UNA sola vez, en la configuración del ranking.
    assert len(result["config"]["series_meta"]) == 14
    # Lo que viaja: la respuesta comprimida mide menos de 2 KB por fila.
    assert raw.headers["content-encoding"] == "gzip"
    assert raw.num_bytes_downloaded / len(rows) < 2048
    assert len(gzip.compress(json.dumps(result).encode())) / len(rows) < 2048
