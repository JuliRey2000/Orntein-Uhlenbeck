"""Genera el fixture del frontend ``frontend/src/tabs/Cointegracion/fixtures/ranking.json``.

Un resultado de ranking REDUCIDO (decisión H36, sección A.5 del diseño de la fase 4): dos filas
clasificadas, una descartada dentro de la familia y una descartada fuera de ella (un par
colineal), con todas las pruebas de la familia y la configuración del ranking. Para cada una de
esas filas, el ``RunConfig`` que construye ``row_run_config(resultado, fila, with_family=True)``
en el backend: la prueba de ``configDeFila`` (``Cointegracion/puntaje.ts``) comprueba que el
cliente reconstruye exactamente lo mismo. Si cambia ``row_run_config``, hay que regenerarlo (lo
comprueba ``tests/unit/analysis/test_ranking_prueba.py``).

Datos: cuatro series del universo SINTÉTICO de demostración (``SINT-UNI``, semilla 7: tres del
grupo G2 y una independiente) y una quinta, ``SINT-UNI-02X`` = 2 × ``SINT-UNI-02``, colineal con
ella. Todas son SINTÉTICAS: no son precios históricos. Se sirven desde memoria con instantáneas
fijas (``fixture_<símbolo>``), sin red ni caché, y la versión del código se fija en
``VERSION``: el archivo es determinista.

Uso (desde la raíz del repositorio, con el paquete instalado):

    python backend/scripts/gen_fixture_ranking.py            # escribe el fixture
    python backend/scripts/gen_fixture_ranking.py --check    # solo comprueba (código 1 si difiere)

Después de escribirlo, si encuentra ``frontend/node_modules/.bin/prettier``, le da el formato del
frontend (la comprobación compara el contenido JSON, no los bytes).
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import replace
from datetime import date
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_OUTPUT = ROOT / "frontend" / "src" / "tabs" / "Cointegracion" / "fixtures" / "ranking.json"
PRETTIER = ROOT / "frontend" / "node_modules" / ".bin" / "prettier"
#: Versión del código fijada en el fixture (``code_version``).
VERSION = "fixture-ranking"
#: Series del universo SINT-UNI usadas (G2 completo y una independiente) y la colineal.
SYMBOLS = ("SINT-UNI-01", "SINT-UNI-02", "SINT-UNI-06", "SINT-UNI-08")
COLLINEAR_SOURCE = "SINT-UNI-02"
COLLINEAR = "SINT-UNI-02X"
PROVIDER = "synthetic"
DESCRIPTION = (
    "Resultado REDUCIDO de un ranking (2 clasificadas, 1 descartada dentro de la familia y 1 "
    "fuera de ella) con todas las pruebas de la familia, y el RunConfig que row_run_config "
    "(backend) construye para cada fila con la familia: configDeFila debe reproducirlo. Datos "
    "SINTÉTICOS (universo de demostración, semilla 7, más 2 × SINT-UNI-02, colineal). Generado "
    "por backend/scripts/gen_fixture_ranking.py; no editar a mano."
)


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


class _MemoryData:
    """Fuente de datos en memoria con instantáneas fijas (como ``DataService``)."""

    def __init__(self, series: dict[str, Any]):
        from mrlab.data.service import trim_series

        self._trim = trim_series
        self.by_symbol: dict[str, Any] = {}
        self.by_snapshot: dict[str, Any] = {}
        for symbol, s in series.items():
            snapshot = f"fixture_{symbol}"
            pinned = s.with_meta(snapshot_id=snapshot)
            self.by_symbol[symbol.upper()] = pinned
            self.by_snapshot[snapshot] = pinned

    def load(self, provider: str, symbol: str, start: date, end: date):
        return self._trim(self.by_symbol[symbol.upper()], start, end)

    def load_snapshot(self, snapshot_id: str, start, end):
        return self._trim(self.by_snapshot[snapshot_id], start, end)


def _universe() -> dict[str, Any]:
    from mrlab.data.providers.synthetic import generate_universe

    series = {s.symbol: s for s in generate_universe(7) if s.symbol in SYMBOLS}
    source = series[COLLINEAR_SOURCE]
    data = source.data.copy()
    data["close"] = data["close"] * 2.0
    asset = source.meta.asset.model_copy(
        update={
            "symbol": COLLINEAR,
            "name": "SINTÉTICO — 2 × serie 02 del universo de demostración (colineal con ella)",
        }
    )
    meta = source.meta.model_copy(
        update={
            "asset": asset,
            "source_note": (
                "SINTÉTICO — dos veces la serie SINT-UNI-02 del universo de demostración "
                "(semilla 7): colineal con ella, para el fixture del ranking."
            ),
        }
    )
    series[COLLINEAR] = replace(source, data=data, meta=meta)
    return series


def build_fixture() -> dict[str, Any]:
    """Contenido del fixture (determinista)."""
    from mrlab.analysis.ranking import (
        RankingRequest,
        UniverseSeries,
        rank_universe,
        row_run_config,
    )
    from mrlab.reporting.run_config import SeriesRef

    data = _MemoryData(_universe())
    request = RankingRequest(
        series=[
            UniverseSeries(
                ref=SeriesRef(
                    provider=PROVIDER, symbol=symbol, start="2018-01-01", end="2023-12-31"
                )
            )
            for symbol in (*SYMBOLS, COLLINEAR)
        ]
    )
    with _pinned_version():
        result = rank_universe(request, data, None, lambda progress, message: None)
    classified = result.rows[:2]
    inside = [d for d in result.discarded if d.in_family][:1]
    outside = [d for d in result.discarded if not d.in_family][:1]
    if len(classified) < 2 or not inside or not outside:
        raise SystemExit(
            "El universo del fixture ya no da 2 clasificadas, 1 descartada dentro de la familia "
            "y 1 fuera: revisa las series elegidas."
        )
    reduced = result.model_copy(
        update={"rows": classified, "discarded": [*inside, *outside], "not_evaluated": []}
    )
    expected = []
    for kind, row in (
        ("clasificada", classified[0]),
        ("clasificada", classified[1]),
        ("descartada_en_familia", inside[0]),
        ("descartada_fuera_de_familia", outside[0]),
    ):
        config = row_run_config(reduced, row, with_family=True)
        expected.append(
            {
                "pair_key": row.pair_key,
                "tipo": kind,
                "con_familia": True,
                "run_config": config.model_dump(mode="json"),
            }
        )
    return {
        "descripcion": DESCRIPTION,
        "resultado": reduced.model_dump(mode="json"),
        "esperados": expected,
    }


def fixture_text(content: dict[str, Any]) -> str:
    return json.dumps(content, ensure_ascii=False, indent=2, allow_nan=False) + "\n"


def _prettier(path: Path) -> None:
    if not PRETTIER.is_file():
        print(
            "Aviso: no se encontró prettier en frontend/node_modules; el fixture queda con el "
            "formato de Python (ejecuta «npx prettier --write» en el frontend).",
            file=sys.stderr,
        )
        return
    try:
        subprocess.run(
            [str(PRETTIER), "--write", str(path)],
            cwd=ROOT / "frontend",
            check=True,
            capture_output=True,
            timeout=120,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        print(f"Aviso: prettier no pudo dar formato al fixture ({exc}).", file=sys.stderr)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Genera el fixture del ranking para las pruebas del frontend (configDeFila)."
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=DEFAULT_OUTPUT,
        help=f"archivo de salida (por defecto {DEFAULT_OUTPUT})",
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="no escribe nada: termina con código 1 si el fixture no está al día",
    )
    args = parser.parse_args(argv)
    content = build_fixture()
    output: Path = args.output
    if args.check:
        current = json.loads(output.read_text(encoding="utf-8")) if output.is_file() else None
        if current != json.loads(fixture_text(content)):
            print(
                f"{output} no está al día con row_run_config. Regenéralo con "
                "`python backend/scripts/gen_fixture_ranking.py`.",
                file=sys.stderr,
            )
            return 1
        print(f"{output} está al día.")
        return 0
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(fixture_text(content), encoding="utf-8", newline="\n")
    _prettier(output)
    print(f"Fixture del ranking escrito en {output}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
