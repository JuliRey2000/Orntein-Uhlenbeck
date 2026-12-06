"""Verificación de la API de la fase 4: coherencia entre los paquetes WP8a–WP8e.

Pruebas de punta a punta, por HTTP, de las garantías que el diseño reparte entre varias rutas:

- Ninguna ruta nueva ejecuta la prueba fuera de un estudio: ``include_test = true`` → 400
  PRUEBA_SOLO_EN_ESTUDIO, sin crear trabajos ni descargar series (§8.1, F2).
- Los precios posteriores al fin de la validación no cambian el ranking, el avance por ventanas
  ni la rejilla de umbrales (H7, H13, H27, D.1): la misma petición contra un proveedor con los
  precios de la prueba alterados da el mismo resultado (salvo instantáneas y hashes, que
  identifican los datos). Con un salto del 80 % dentro de la prueba, el ranking y el avance
  siguen igual porque ni siquiera la validación de datos mira la prueba (H27).
- Una fila del ranking se abre en las rutas de un par (análisis, backtest, rejilla, avance y
  estudio) con su mismo estado, su misma validación y los avisos de procedencia (H9, H28, H36).
- Todo resultado nuevo lleva el aviso educativo y la marca ``synthetic``, y ningún texto de las
  respuestas, de los ZIP ni del contrato OpenAPI de las rutas nuevas usa el vocabulario
  prohibido (F.4, §17).
"""

from __future__ import annotations

import io
import json
import re
import zipfile
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import date
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
import pytest
from api_support import FakeYahoo, pair_config
from fastapi.testclient import TestClient

from mrlab import DISCLAIMER
from mrlab.analysis import ranking as core_ranking
from mrlab.analysis.runner import SELECTION_NOTE
from mrlab.analysis.thresholds import GRID_SELECTION_NOTE
from mrlab.api.main import create_app
from mrlab.config import BACKEND_ROOT, Settings
from mrlab.data.providers.csv_provider import CSVProvider
from mrlab.data.providers.synthetic import SyntheticProvider
from mrlab.data.registry import ProviderRegistry

TIMEOUT = 120.0
UNIVERSE = ("KO", "PEP", "XOM", "CVX")
RANK = "/api/universe/rank"
WALKFORWARD = "/api/walkforward"
THRESHOLDS = "/api/backtest/thresholds"
#: Vocabulario prohibido en los textos del laboratorio (F.4 y §17).
BANNED = re.compile(
    r"rentable|ganador|garantizad|óptim|optim[oa]|oportunidad|mejores|recomendad|valor justo",
    re.IGNORECASE,
)
#: Una negación explícita («nunca «óptima»») no es lenguaje promocional.
NEGATED = re.compile(r"nunca «[^»]*»", re.IGNORECASE)
#: Campos que identifican los DATOS (instantáneas y hashes), no el resultado del cálculo.
DATA_IDENTITY_KEYS = frozenset(
    {"snapshot_id", "ranking_hash", "config_hash", "evaluated_config_hash", "series_meta"}
)


def universe_body(*symbols: str, **extra: Any) -> dict[str, Any]:
    ref = {"provider": "yahoo", "start": "2016-01-04", "end": "2021-12-31"}
    return {"series": [{"ref": {**ref, "symbol": s}} for s in symbols or UNIVERSE], **extra}


@contextmanager
def lab_client(base: Path, yahoo: FakeYahoo) -> Iterator[TestClient]:
    """App con sus propias carpetas (caché incluida) y el proveedor «yahoo» dado."""
    data_dir = base / "data"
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
            "yahoo": yahoo,
            "csv": CSVProvider(settings.uploads_dir),
            "synthetic": SyntheticProvider(),
        },
    )
    with TestClient(create_app(settings, registry), raise_server_exceptions=False) as client:
        yield client


def finished_job(client: TestClient, response) -> dict[str, Any]:
    assert response.status_code == 202, response.text
    job_id = response.json()["job_id"]
    client.app.state.lab.jobs.wait(job_id, timeout=TIMEOUT)
    job = client.get(f"/api/jobs/{job_id}").json()
    assert job["status"] == "completado", job
    return job


def run_new_routes(client: TestClient) -> dict[str, dict[str, Any]]:
    """Ranking del universo, avance por ventanas y rejilla de KO/PEP (sus respuestas JSON)."""
    rank = finished_job(client, client.post(RANK, json=universe_body()))
    walk = finished_job(client, client.post(WALKFORWARD, json={"config": pair_config()}))
    grid = client.post(THRESHOLDS, json={"config": pair_config()})
    assert grid.status_code == 200, grid.text
    return {"ranking": rank["result"], "avance": walk["result"], "rejilla": grid.json()}


def without_data_identity(node: Any) -> Any:
    """El JSON sin los campos que identifican los datos (instantáneas y hashes)."""
    if isinstance(node, dict):
        return {k: without_data_identity(v) for k, v in node.items() if k not in DATA_IDENTITY_KEYS}
    if isinstance(node, list):
        return [without_data_identity(v) for v in node]
    return node


class TestPricesYahoo(FakeYahoo):
    """Proveedor falso con los precios de TODAS las series alterados después de ``after``
    (el fin de la validación): «deriva» (±30 % en la prueba, con ruido diario, sin saltos
    de más del 50 %) o «salto» (+80 % de un día para otro a mitad de la prueba)."""

    __test__ = False  # no es una clase de pruebas de pytest

    def __init__(self, after: date, kind: str) -> None:
        super().__init__()
        rng = np.random.default_rng(99)
        for i, (symbol, (cls, currency, name, prices)) in enumerate(sorted(self._data.items())):
            mask = prices.index > pd.Timestamp(after)
            n = int(mask.sum())
            if n == 0:
                continue
            if kind == "deriva":
                sign = 1.0 if i % 2 == 0 else -1.0
                factor = np.exp(sign * np.linspace(0.0, 0.3, n) + rng.normal(0.0, 0.02, n))
            else:
                factor = np.where(np.arange(n) >= n // 2, 1.8, 1.0)
            changed = prices.copy()
            changed[mask] = prices[mask].to_numpy() * factor
            self._data[symbol] = (cls, currency, name, changed)


@pytest.fixture(scope="module")
def baseline(tmp_path_factory) -> dict[str, dict[str, Any]]:
    with lab_client(tmp_path_factory.mktemp("base"), FakeYahoo()) as client:
        return run_new_routes(client)


def strings(node: Any, path: str = "") -> Iterator[tuple[str, str]]:
    if isinstance(node, dict):
        for key, value in node.items():
            yield from strings(value, f"{path}.{key}")
    elif isinstance(node, list):
        for i, value in enumerate(node):
            yield from strings(value, f"{path}[{i}]")
    elif isinstance(node, str):
        yield path, node


def banned_words(label: str, node: Any) -> list[tuple[str, str, str]]:
    found = []
    for path, text in strings(node):
        for match in BANNED.finditer(NEGATED.sub("", text)):
            found.append((label, path, match.group(0)))
    return found


def zip_texts(content: bytes) -> dict[str, str]:
    with zipfile.ZipFile(io.BytesIO(content)) as zf:
        return {i.filename: zf.read(i).decode("utf-8-sig") for i in zf.infolist()}


# --------------------------------------------------------------------------- la prueba, solo en un estudio


@pytest.mark.parametrize(
    ("path", "payload"),
    [
        (RANK, universe_body(include_test=True)),
        (WALKFORWARD, {"config": pair_config(include_test=True)}),
        ("/api/walkforward/export", {"config": pair_config(include_test=True)}),
        (THRESHOLDS, {"config": pair_config(include_test=True)}),
    ],
    ids=["ranking", "avance", "exportacion_avance", "rejilla"],
)
def test_ninguna_ruta_nueva_ejecuta_la_prueba_fuera_de_un_estudio(
    client, fake_yahoo, path, payload
):
    r = client.post(path, json=payload)
    assert r.status_code == 400, r.text
    error = r.json()["error"]
    assert error["code"] == "PRUEBA_SOLO_EN_ESTUDIO"
    assert "estudio" in error["message"]
    assert client.get("/api/jobs").json() == []
    assert fake_yahoo.calls == []


def test_la_reproduccion_del_ranking_no_admite_include_test(client, fake_yahoo):
    """ranking_config.json no tiene include_test: la reproducción lo rechaza como campo
    desconocido (422) sin crear el trabajo."""
    r = client.post("/api/universe/rank/replay", json={"schema_version": 1, "include_test": True})
    assert r.status_code == 422, r.text
    assert client.get("/api/jobs").json() == []
    assert fake_yahoo.calls == []


# --------------------------------------------------------------------------- sin precios de la prueba


@pytest.mark.parametrize("kind", ["deriva", "salto"])
def test_los_precios_de_la_prueba_no_cambian_las_rutas_nuevas(baseline, tmp_path, kind):
    """La misma petición con los precios de la prueba alterados (después del fin de la
    validación común, el mismo para el universo y para el par) da el mismo ranking, el mismo
    avance y, con la deriva, la misma rejilla. Con el salto del 80 %, la rejilla (que usa
    run_pair y valida toda la muestra como en la fase 3, A.4) puede cambiar el estado del par;
    el ranking y el avance no, porque cortan las series antes de validar los datos (H27)."""
    validation_end = baseline["ranking"]["split"]["validation_end"]
    assert baseline["avance"]["split"]["validation_end"] == validation_end
    assert baseline["rejilla"]["validation_end"] == validation_end
    assert baseline["avance"]["range"]["end"] == validation_end
    yahoo = TestPricesYahoo(date.fromisoformat(validation_end), kind)
    with lab_client(tmp_path, yahoo) as client:
        changed = run_new_routes(client)

    # Los datos SÍ son otros: las instantáneas (hash del contenido) cambian.
    base_ref = baseline["avance"]["config"]["pair"]["a"]["snapshot_id"]
    assert changed["avance"]["config"]["pair"]["a"]["snapshot_id"] != base_ref

    base_rank = without_data_identity(baseline["ranking"])
    new_rank = without_data_identity(changed["ranking"])
    for key in base_rank:
        assert new_rank[key] == base_rank[key], key
    assert base_rank["rows"], "KO/PEP debe quedar clasificado en el universo de 4 series"

    base_walk = without_data_identity(baseline["avance"])
    new_walk = without_data_identity(changed["avance"])
    for key in ("windows", "aggregate", "range", "split", "notes"):
        assert new_walk[key] == base_walk[key], key

    if kind == "deriva":
        base_grid = without_data_identity(baseline["rejilla"])
        new_grid = without_data_identity(changed["rejilla"])
        for key in ("cells", "highest_index", "k_evaluated", "status", "sharpe_se", "notes"):
            assert new_grid[key] == base_grid[key], key


# --------------------------------------------------------------------------- una fila en las rutas del par


def test_una_fila_del_ranking_se_abre_en_las_rutas_del_par(client):
    """«Analizar este par» y «Crear estudio» con la configuración de una fila (H9, H28, H36):
    el análisis da el mismo estado y el mismo p ajustado del universo; el backtest, la misma
    validación que puntuó el ranking; la rejilla suma el aviso de selección al de K; el avance
    recorre la misma formación + validación; el estudio congela la misma división común."""
    job = finished_job(client, client.post(RANK, json=universe_body()))
    result = core_ranking.RankingResult.model_validate(job["result"])
    assert result.rows, "KO/PEP debe quedar clasificado en el universo de 4 series"
    row = result.rows[0]
    cfg = core_ranking.row_run_config(result, row, with_family=True).model_dump(mode="json")
    assert cfg["include_test"] is False
    assert cfg["selection_record"]["n_pairs"] == result.n_pairs
    selection = SELECTION_NOTE.format(n_pairs=result.n_pairs)

    r = client.post("/api/pairs/analyze", json=cfg)
    assert r.status_code == 200, r.text
    analyzed = r.json()
    assert analyzed["analysis"]["status"] == row.status
    assert analyzed["analysis"]["chosen_direction"] == row.direction
    p_adj = analyzed["analysis"]["eg_p_adjusted"][row.direction]
    assert p_adj == pytest.approx(row.p_adj_universe, rel=1e-12)
    assert selection in analyzed["notes"]

    r = client.post("/api/backtest", json=cfg)
    assert r.status_code == 200, r.text
    validation = r.json()["segments"]["validacion"]["metrics"]
    assert row.validation is not None
    assert validation["n_trades"] == row.validation.n_trades
    assert validation["net_pnl"] == pytest.approx(row.validation.net_pnl, rel=1e-12)
    assert "prueba" not in r.json()["segments"]

    r = client.post(THRESHOLDS, json={"config": cfg})
    assert r.status_code == 200, r.text
    assert GRID_SELECTION_NOTE.format(n_pairs=result.n_pairs) in r.json()["notes"]
    assert r.json()["validation_end"] == row.config_parts.frozen_split.validation_end.isoformat()

    walk = finished_job(client, client.post(WALKFORWARD, json={"config": cfg}))["result"]
    split = row.config_parts.frozen_split
    assert walk["range"]["end"] == split.validation_end.isoformat()
    assert walk["split"] == json.loads(split.model_dump_json())

    r = client.post("/api/studies", json={"config": cfg})
    assert r.status_code == 201, r.text
    study_config = r.json()["study"]["config"]
    assert study_config["frozen_split"] == json.loads(split.model_dump_json())
    assert study_config["selection_record"] == cfg["selection_record"]

    # Una fila descartada DENTRO de la familia se abre con la familia y sin selection_record:
    # el mismo estado que en el ranking.
    inside = [d for d in result.discarded if d.in_family]
    assert inside, "XOM/CVX y los pares cruzados están en la familia"
    discarded_cfg = core_ranking.row_run_config(result, inside[0], with_family=True)
    assert discarded_cfg.selection_record is None
    r = client.post("/api/pairs/analyze", json=discarded_cfg.model_dump(mode="json"))
    assert r.status_code == 200, r.text
    assert r.json()["analysis"]["status"] == inside[0].status
    assert selection not in r.json()["notes"]


# --------------------------------------------------------------------------- aviso, synthetic y vocabulario


def test_resultados_nuevos_con_aviso_synthetic_y_sin_lenguaje_promocional(client):
    found: list[tuple[str, str, str]] = []

    synthetic = client.get("/api/universe/synthetic").json()
    assert synthetic["disclaimer"] == DISCLAIMER and synthetic["synthetic"] is True
    found += banned_words("universo sintético", synthetic)
    found += banned_words("glosario", client.get("/api/glossary").json())

    rank = finished_job(client, client.post(RANK, json=universe_body()))
    result = rank["result"]
    assert result["disclaimer"] == DISCLAIMER
    assert result["synthetic"] is False and rank["synthetic"] is False
    for row in result["rows"] + result["discarded"]:
        assert row["synthetic"] is False
    found += banned_words("ranking", rank)
    export = client.post(f"/api/universe/rank/{rank['id']}/export", json={})
    assert export.status_code == 200, export.text
    texts = zip_texts(export.content)
    assert DISCLAIMER in texts["LEEME.txt"]
    found += banned_words("ZIP del ranking", texts)

    for a, b, provider, is_synthetic in (
        ("KO", "PEP", "yahoo", False),
        ("XOM", "CVX", "yahoo", False),
        ("SINT-COI-A", "SINT-COI-B", "synthetic", True),
    ):
        cfg = pair_config(a, b, provider=provider)
        walk = finished_job(client, client.post(WALKFORWARD, json={"config": cfg}))
        assert walk["synthetic"] is is_synthetic
        assert walk["result"]["disclaimer"] == DISCLAIMER
        assert walk["result"]["synthetic"] is is_synthetic
        found += banned_words(f"avance {a}/{b}", walk)
        export = client.post("/api/walkforward/export", json={"config": cfg})
        assert export.status_code == 200, export.text
        texts = zip_texts(export.content)
        readme = next(text for name, text in texts.items() if name.endswith("LEEME.txt"))
        assert DISCLAIMER in readme
        assert ("SINTÉTICO" in readme) is is_synthetic
        found += banned_words(f"ZIP del avance {a}/{b}", texts)

        grid = client.post(THRESHOLDS, json={"config": cfg})
        assert grid.status_code == 200, grid.text
        assert grid.json()["disclaimer"] == DISCLAIMER
        assert grid.json()["synthetic"] is is_synthetic
        found += banned_words(f"rejilla {a}/{b}", grid.json())

    assert found == []


def test_el_contrato_de_las_rutas_nuevas_no_usa_lenguaje_promocional(client):
    """Descripciones de las rutas nuevas y de todos los esquemas que alcanzan (OpenAPI)."""
    spec = client.get("/openapi.json").json()
    paths = {
        path: item
        for path, item in spec["paths"].items()
        if path.startswith(("/api/universe", "/api/walkforward")) or path == THRESHOLDS
    }
    assert set(paths) == {
        "/api/universe/rank",
        "/api/universe/rank/replay",
        "/api/universe/rank/{job_id}/export",
        "/api/universe/synthetic",
        "/api/walkforward",
        "/api/walkforward/export",
        THRESHOLDS,
    }
    pending = {"RankingResult", "WalkForwardResult", "ThresholdGridResult"}
    pending |= {ref.rsplit("/", 1)[-1] for _, ref in strings(paths) if ref.startswith("#/")}
    schemas = spec["components"]["schemas"]
    seen: set[str] = set()
    while pending:
        name = pending.pop()
        if name in seen or name not in schemas:
            continue
        seen.add(name)
        pending |= {
            ref.rsplit("/", 1)[-1]
            for _, ref in strings(schemas[name])
            if ref.startswith("#/components/schemas/")
        }
    assert {"AggregateMetrics", "WalkForwardWindowOut", "RankingRow"} <= seen
    found = banned_words("rutas", paths)
    for name in sorted(seen):
        found += banned_words(name, schemas[name])
    assert found == []
