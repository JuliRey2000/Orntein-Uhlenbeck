"""Genera los fixtures de la rejilla de umbrales de la pestaña 5 (``Estrategia/fixtures``).

Son respuestas REALES de ``POST /api/backtest/thresholds`` (la API completa en memoria, con
``TestClient``), que usan las pruebas de ``AjusteUmbrales.test.tsx``:

- ``rejilla-cointegrado.json``: SINT-COI, rejilla 4 × 3 × 2 (entradas 1; 1,25; 1,5; 2 · salidas
  0; 0,25; 0,5 · stops 3; 3,5): K = 24, mayor Sharpe con desempate por distancia.
- ``rejilla-por-defecto.json``: SINT-COI con la rejilla por defecto 5 × 4 (K = 20).
- ``rejilla-seleccion.json``: la de cointegrado con ``selection_record`` (par elegido en un
  ranking).
- ``rejilla-familia.json``: la de cointegrado con solo ``fdr_family`` (sin ``selection_record``).
- ``rejilla-independientes.json``: SINT-IND, estrategia bloqueada (sin celdas).

Datos: pares SINTÉTICOS predefinidos del proveedor ``synthetic`` (semilla fija), sin red; no son
precios históricos. La carpeta de datos es temporal y la versión del código se fija en
``VERSION``: los archivos son deterministas. Si cambian las notas, los textos o los campos de la
respuesta de la rejilla, hay que regenerarlos.

Uso (desde la raíz del repositorio, con el paquete instalado):

    python backend/scripts/gen_fixture_rejilla.py            # escribe los cinco fixtures
    python backend/scripts/gen_fixture_rejilla.py --check    # solo comprueba (código 1 si difieren)

Después de escribirlos, si encuentra ``frontend/node_modules/.bin/prettier``, les da el formato del
frontend (la comprobación compara el contenido JSON, no los bytes).
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_DIR = ROOT / "frontend" / "src" / "tabs" / "Estrategia" / "fixtures"
PRETTIER = ROOT / "frontend" / "node_modules" / ".bin" / "prettier"
#: Versión del código fijada en los fixtures (``config.code_version``).
VERSION = "fixture-rejilla"
GRID = {"entry_values": [1, 1.25, 1.5, 2], "exit_values": [0, 0.25, 0.5], "stop_values": [3, 3.5]}
#: Hash de un ranking ficticio para ``selection_record`` y ``fdr_family``.
RANKING_HASH = "ab12" + "0" * 60


@contextmanager
def _pinned_version() -> Iterator[None]:
    previous = os.environ.get("GIT_COMMIT")
    os.environ["GIT_COMMIT"] = VERSION
    try:
        yield
    finally:
        if previous is None:
            os.environ.pop("GIT_COMMIT", None)
        else:
            os.environ["GIT_COMMIT"] = previous


def _pair(code: str) -> dict[str, Any]:
    def ref(leg: str) -> dict[str, str]:
        return {
            "provider": "synthetic",
            "symbol": f"SINT-{code}-{leg}",
            "start": "2018-01-01",
            "end": "2023-09-29",
        }

    return {"a": ref("A"), "b": ref("B")}


def build_fixtures() -> dict[str, dict[str, Any]]:
    """Contenido de los cinco fixtures, por nombre de archivo (determinista)."""
    from fastapi.testclient import TestClient

    from mrlab.api.main import create_app
    from mrlab.config import BACKEND_ROOT, Settings
    from mrlab.data.providers.csv_provider import CSVProvider
    from mrlab.data.providers.synthetic import SyntheticProvider
    from mrlab.data.registry import ProviderRegistry

    with tempfile.TemporaryDirectory(prefix="mrlab-rejilla-") as tmp, _pinned_version():
        data_dir = Path(tmp) / "data"
        settings = Settings(
            data_dir=data_dir,
            cache_dir=data_dir / "cache",
            studies_dir=data_dir / "studies",
            uploads_dir=data_dir / "uploads",
            providers_file=BACKEND_ROOT / "providers.toml",
            job_workers=1,
        )
        registry = ProviderRegistry.from_toml(
            settings.providers_file,
            overrides={"csv": CSVProvider(settings.uploads_dir), "synthetic": SyntheticProvider()},
        )
        with TestClient(create_app(settings, registry), base_url="http://localhost") as client:
            analysis = client.post("/api/pairs/analyze", json={"pair": _pair("COI")})
            if analysis.status_code != 200:
                raise SystemExit(f"El análisis de SINT-COI falló: {analysis.text}")
            raw = analysis.json()["analysis"]["eg_decision"]["p_raw"]
            family = [raw["a_sobre_b"], raw["b_sobre_a"], 0.5, 0.9, 0.04, 0.7]
            bodies: dict[str, dict[str, Any]] = {
                "rejilla-cointegrado.json": {"config": {"pair": _pair("COI")}, **GRID},
                "rejilla-por-defecto.json": {"config": {"pair": _pair("COI")}},
                "rejilla-seleccion.json": {
                    "config": {
                        "pair": _pair("COI"),
                        "selection_record": {
                            "ranking_hash": RANKING_HASH,
                            "n_pairs": 91,
                            "rank": 2,
                        },
                    },
                    **GRID,
                },
                "rejilla-familia.json": {
                    "config": {
                        "pair": _pair("COI"),
                        "analysis": {
                            "fdr_family": {"ranking_hash": RANKING_HASH, "pvalues": family}
                        },
                    },
                    **GRID,
                },
                "rejilla-independientes.json": {"config": {"pair": _pair("IND")}},
            }
            fixtures: dict[str, dict[str, Any]] = {}
            for name, body in bodies.items():
                response = client.post("/api/backtest/thresholds", json=body)
                if response.status_code != 200:
                    raise SystemExit(f"{name}: la rejilla respondió {response.status_code}.")
                fixtures[name] = response.json()
    return fixtures


def fixture_text(content: dict[str, Any]) -> str:
    return json.dumps(content, ensure_ascii=False, indent=2, allow_nan=False) + "\n"


def _prettier(paths: list[Path]) -> None:
    if not PRETTIER.is_file():
        print(
            "Aviso: no se encontró prettier en frontend/node_modules; los fixtures quedan con el "
            "formato de Python (ejecuta «npx prettier --write» en el frontend).",
            file=sys.stderr,
        )
        return
    try:
        subprocess.run(
            [str(PRETTIER), "--write", *map(str, paths)],
            cwd=ROOT / "frontend",
            check=True,
            capture_output=True,
            timeout=120,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        print(f"Aviso: prettier no pudo dar formato a los fixtures ({exc}).", file=sys.stderr)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Genera los fixtures de la rejilla de umbrales para las pruebas del frontend."
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=DEFAULT_DIR,
        help=f"carpeta de salida (por defecto {DEFAULT_DIR})",
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="no escribe nada: termina con código 1 si algún fixture no está al día",
    )
    args = parser.parse_args(argv)
    fixtures = build_fixtures()
    output_dir: Path = args.output_dir
    if args.check:
        stale = []
        for name, content in fixtures.items():
            path = output_dir / name
            current = json.loads(path.read_text(encoding="utf-8")) if path.is_file() else None
            if current != json.loads(fixture_text(content)):
                stale.append(name)
        if stale:
            print(
                f"No están al día: {', '.join(stale)}. Regenéralos con "
                "`python backend/scripts/gen_fixture_rejilla.py`.",
                file=sys.stderr,
            )
            return 1
        print(f"Los fixtures de la rejilla en {output_dir} están al día.")
        return 0
    output_dir.mkdir(parents=True, exist_ok=True)
    written = []
    for name, content in fixtures.items():
        path = output_dir / name
        path.write_text(fixture_text(content), encoding="utf-8", newline="\n")
        written.append(path)
    _prettier(written)
    print(f"Fixtures de la rejilla escritos en {output_dir}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
