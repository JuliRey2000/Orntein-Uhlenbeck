"""Referencias SHA-256 de la fase 3 (decisión H24; paquete WP0 de la fase 4).

Las pruebas de la fase 4 comprueban que lo que ya existía no cambia de bytes:

- ``fixtures/zip_fase3_sha256.json``: SHA-256 de cada archivo del ZIP de exportación de un par
  SINTÉTICO con β fijo (``SINT-COI``, con y sin la prueba, y en formato Excel en español), con la
  versión del código fijada (``GIT_COMMIT``) como en las pruebas de I4. El informe HTML no lleva
  fecha de generación; la de los datos sintéticos (``retrieved_at``) es nula.
- ``fixtures/series_sinteticas_fase3_sha256.json``: SHA-256 de las series de los escenarios
  sintéticos de la fase 3 (los cuatro presets y pares con parámetros del usuario), para que el
  universo sintético de la fase 4 (WP7) demuestre que no los cambia.

Las referencias se generaron con el código de la fase 3 (commit ``f2a48b9``), ANTES de tocar
ningún archivo de código de la fase 4. Solo se regeneran si un cambio de bytes es intencionado
y está documentado (decisión I4):

    cd backend && python tests/referencias_fase3.py

El campo ``generado_sobre`` de cada archivo guarda el commit con el que se generó.
"""

from __future__ import annotations

import hashlib
import io
import json
import os
import subprocess
import sys
import tempfile
import zipfile
from contextlib import contextmanager
from datetime import date
from pathlib import Path
from typing import Any

from mrlab.analysis.runner import RunResult, run_pair
from mrlab.data.cache import SnapshotCache
from mrlab.data.providers.synthetic import (
    PRESET_SYMBOLS,
    SyntheticPairParams,
    SyntheticProvider,
    SyntheticScenario,
    generate_pair,
    preset_params,
    user_prefix,
)
from mrlab.data.registry import ProviderRegistry
from mrlab.data.service import DataService
from mrlab.domain.models import PriceSeries
from mrlab.reporting.export import export_files, export_zip_bytes
from mrlab.reporting.html_report import plotly_js, plotly_js_version
from mrlab.reporting.run_config import PairSpec, RunConfig, SeriesRef

FIXTURES_DIR = Path(__file__).resolve().parent / "fixtures"
ZIP_FIXTURE = FIXTURES_DIR / "zip_fase3_sha256.json"
SERIES_FIXTURE = FIXTURES_DIR / "series_sinteticas_fase3_sha256.json"

#: Versión del código fijada en el ZIP de referencia (``run_config.json``, LEEME e informe).
CODE_VERSION = "referencia-fase3"
#: Par y rango del ZIP de referencia: todo el par preset cointegrado (fechas fijas: un fin futuro
#: dependería del día en que se ejecuta la prueba).
ZIP_PAIR = ("SINT-COI-A", "SINT-COI-B")
ZIP_START, ZIP_END = "2018-01-01", "2023-09-29"
#: Casos del ZIP: (incluir la prueba, formato Excel en español).
ZIP_CASES: dict[str, tuple[bool, bool]] = {
    "con_prueba": (True, False),
    "con_prueba_excel_es": (True, True),
    "sin_prueba": (False, False),
}
REPORT_SUFFIX = "informe.html"
ZIP_KEY = "(zip completo)"

#: Escenarios del generador en la fase 3. La fase 4 añade «cambio de β» (WP7), que no tiene
#: referencia de la fase 3: la lista es explícita para que la referencia no crezca con él.
FASE3_SCENARIOS: tuple[SyntheticScenario, ...] = (
    SyntheticScenario.COINTEGRATED,
    SyntheticScenario.COINTEGRATED_LOW_CORRELATION,
    SyntheticScenario.CORRELATED_NOT_COINTEGRATED,
    SyntheticScenario.INDEPENDENT,
)

#: Pares sintéticos con parámetros del usuario (POST /api/data/synthetic) de la fase 3: uno por
#: escenario con los valores por defecto y otros con parámetros cambiados.
USER_PARAMS: tuple[SyntheticPairParams, ...] = (
    *(SyntheticPairParams(scenario=s) for s in FASE3_SCENARIOS),
    SyntheticPairParams(scenario=SyntheticScenario.COINTEGRATED, seed=11),
    SyntheticPairParams(
        scenario=SyntheticScenario.COINTEGRATED,
        seed=3,
        n_obs=800,
        start=date(2015, 6, 1),
        alpha=0.1,
        beta=1.3,
        ou_lambda=0.05,
        ou_sigma=0.02,
        x0=0.05,
    ),
    SyntheticPairParams(
        scenario=SyntheticScenario.CORRELATED_NOT_COINTEGRATED, seed=21, rho=0.6, a_vol=0.02
    ),
)


def sha256(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()


def git_head() -> str:
    """Commit actual (``-dirty`` si hay cambios sin confirmar en archivos versionados)."""
    root = Path(__file__).resolve().parent
    try:
        head = subprocess.run(
            ["git", "rev-parse", "--short", "HEAD"], cwd=root, capture_output=True, text=True
        ).stdout.strip()
        dirty = subprocess.run(
            ["git", "status", "--porcelain", "--untracked-files=no"],
            cwd=root,
            capture_output=True,
            text=True,
        ).stdout.strip()
    except OSError:
        return "desconocido"
    return f"{head}-dirty" if dirty else (head or "desconocido")


@contextmanager
def fixed_code_version():
    """Fija ``code_version`` (variable ``GIT_COMMIT``) durante la ejecución."""
    before = os.environ.get("GIT_COMMIT")
    os.environ["GIT_COMMIT"] = CODE_VERSION
    try:
        yield
    finally:
        if before is None:
            os.environ.pop("GIT_COMMIT", None)
        else:
            os.environ["GIT_COMMIT"] = before


# --------------------------------------------------------------------------- ZIP


def zip_config() -> RunConfig:
    def ref(symbol: str) -> SeriesRef:
        return SeriesRef(provider="synthetic", symbol=symbol, start=ZIP_START, end=ZIP_END)

    return RunConfig(pair=PairSpec(a=ref(ZIP_PAIR[0]), b=ref(ZIP_PAIR[1])))


def zip_results(cache_dir: Path) -> dict[bool, RunResult]:
    """Resultados del par de referencia sin y con la prueba (β fijo, parámetros por defecto)."""
    data = DataService(
        ProviderRegistry({"synthetic": SyntheticProvider()}),
        SnapshotCache(cache_dir),
        today=lambda: date(2026, 1, 2),
    )
    with fixed_code_version():
        return {
            include_test: run_pair(zip_config(), data, include_test=include_test)
            for include_test in (False, True)
        }


def normalized_report(content: bytes) -> bytes:
    """Informe sin plotly.js incrustado (para comparar si cambia la versión de plotly)."""
    text = content.decode("utf-8")
    text = text.replace(plotly_js(), "<plotly.js>").replace(plotly_js_version(), "<versión>")
    return text.encode("utf-8")


def zip_case_files(results: dict[bool, RunResult]) -> dict[str, dict[str, bytes]]:
    """Archivos de cada caso, más el ZIP completo (clave ``ZIP_KEY``)."""
    cases: dict[str, dict[str, bytes]] = {}
    for case, (include_test, excel_es) in ZIP_CASES.items():
        result = results[include_test]
        files = dict(export_files(result, excel_es=excel_es))
        data = export_zip_bytes(result, excel_es=excel_es)
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            assert [i.filename for i in zf.infolist()] == list(files)
        files[ZIP_KEY] = data
        cases[case] = files
    return cases


def zip_reference(cache_dir: Path) -> dict[str, Any]:
    cases = zip_case_files(zip_results(cache_dir))
    out: dict[str, Any] = {
        "descripcion": (
            "SHA-256 de cada archivo del ZIP de exportación del par sintético SINT-COI con β "
            "fijo y parámetros por defecto, generado con el código de la fase 3. Con β fijo, "
            "los bytes no deben cambiar en la fase 4 (decisión H24)."
        ),
        "generado_sobre": git_head(),
        "code_version": CODE_VERSION,
        "par": list(ZIP_PAIR),
        "rango": [ZIP_START, ZIP_END],
        "plotly_js": plotly_js_version(),
        "casos": {},
    }
    for case, files in cases.items():
        include_test, excel_es = ZIP_CASES[case]
        report = next(name for name in files if name.endswith(REPORT_SUFFIX))
        out["casos"][case] = {
            "incluye_prueba": include_test,
            "excel_es": excel_es,
            "archivos": {name: sha256(content) for name, content in files.items()},
            "informe_sin_plotly": sha256(normalized_report(files[report])),
        }
    return out


# --------------------------------------------------------------------------- series sintéticas


def series_text(series: PriceSeries) -> bytes:
    """Fechas y cierres exactos (``float.hex``) de una serie, una línea por sesión."""
    lines = ["fecha,cierre"]
    for when, close in zip(series.data.index, series.data["close"], strict=True):
        lines.append(f"{when.date().isoformat()},{float(close).hex()}")
    return ("\n".join(lines) + "\n").encode("utf-8")


def _series_entry(series: PriceSeries) -> dict[str, Any]:
    return {
        "datos": sha256(series_text(series)),
        "n_obs": len(series.data),
        "desde": series.data.index[0].date().isoformat(),
        "hasta": series.data.index[-1].date().isoformat(),
        "nota": sha256(series.meta.source_note.encode("utf-8")),
        "semilla": series.meta.seed,
    }


def scenario_series() -> dict[str, dict[str, PriceSeries]]:
    """Series de cada escenario: presets (por prefijo) y pares del usuario (prefijo derivado de
    los parámetros, como en la API)."""
    out: dict[str, dict[str, PriceSeries]] = {}
    for prefix in PRESET_SYMBOLS:
        a, b = generate_pair(preset_params(prefix), symbol_prefix=prefix)
        out[prefix] = {"A": a, "B": b}
    for params in USER_PARAMS:
        prefix = user_prefix(params)
        a, b = generate_pair(params, symbol_prefix=prefix)
        out[prefix] = {"A": a, "B": b}
    return out


def series_reference() -> dict[str, Any]:
    params_by_prefix = {user_prefix(p): p for p in USER_PARAMS}
    out: dict[str, Any] = {
        "descripcion": (
            "SHA-256 de las series (fechas y cierres exactos en float.hex) y de la nota de la "
            "fuente de los escenarios sintéticos de la fase 3: los presets y pares con "
            "parámetros del usuario. La fase 4 no debe cambiarlos."
        ),
        "generado_sobre": git_head(),
        "escenarios": {},
    }
    for prefix, legs in scenario_series().items():
        params = params_by_prefix.get(prefix)
        out["escenarios"][prefix] = {
            "preset": prefix in PRESET_SYMBOLS,
            "parametros": None if params is None else params.model_dump(mode="json"),
            "series": {f"{prefix}-{leg}": _series_entry(s) for leg, s in legs.items()},
        }
    return out


# --------------------------------------------------------------------------- escritura


def write_json(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(payload, indent=2, ensure_ascii=False, sort_keys=False) + "\n"
    path.write_text(text, encoding="utf-8", newline="\n")


def main() -> int:
    with tempfile.TemporaryDirectory() as tmp:
        write_json(ZIP_FIXTURE, zip_reference(Path(tmp) / "cache"))
    write_json(SERIES_FIXTURE, series_reference())
    print(f"Escritos {ZIP_FIXTURE.name} y {SERIES_FIXTURE.name} (sobre {git_head()}).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
