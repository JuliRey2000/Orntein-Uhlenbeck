"""Guarda de H24: con β fijo, el ZIP de un par no cambia de bytes respecto a la fase 3.

Las referencias (``tests/fixtures/zip_fase3_sha256.json`` y
``tests/fixtures/series_sinteticas_fase3_sha256.json``) se generaron con el código de la fase 3
(commit ``f2a48b9``) antes de tocar el código de la fase 4; ``tests/referencias_fase3.py`` explica
cómo regenerarlas (solo si un cambio de bytes es intencionado y está documentado, decisión I4).
Esta prueba se ejecuta en todos los paquetes de la fase 4.
"""

from __future__ import annotations

import json

import pytest
from referencias_fase3 import (
    REPORT_SUFFIX,
    SERIES_FIXTURE,
    ZIP_CASES,
    ZIP_FIXTURE,
    ZIP_KEY,
    normalized_report,
    scenario_series,
    series_reference,
    series_text,
    sha256,
    zip_case_files,
    zip_results,
)

from mrlab.reporting.html_report import plotly_js_version


@pytest.fixture(scope="module")
def zip_reference() -> dict:
    return json.loads(ZIP_FIXTURE.read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def series_fixture() -> dict:
    return json.loads(SERIES_FIXTURE.read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def current_cases(tmp_path_factory) -> dict[str, dict[str, bytes]]:
    return zip_case_files(zip_results(tmp_path_factory.mktemp("referencia") / "cache"))


def test_la_referencia_se_genero_en_la_fase_3(zip_reference, series_fixture):
    """Las referencias se generaron sobre el último commit de la fase 3, sin cambios locales."""
    assert zip_reference["generado_sobre"] == "f2a48b9"
    assert series_fixture["generado_sobre"] == "f2a48b9"
    assert set(zip_reference["casos"]) == set(ZIP_CASES)


@pytest.mark.parametrize("case", list(ZIP_CASES))
def test_zip_de_beta_fijo_identico_a_la_fase_3(case, zip_reference, current_cases):
    """Cada archivo del ZIP del par sintético con β fijo tiene los SHA-256 de la fase 3."""
    expected = zip_reference["casos"][case]
    files = current_cases[case]
    assert list(files) == list(expected["archivos"]), "cambió la lista de archivos del ZIP"
    same_plotly = plotly_js_version() == zip_reference["plotly_js"]
    report = next(name for name in files if name.endswith(REPORT_SUFFIX))
    differing = []
    for name, content in files.items():
        if not same_plotly and name in (report, ZIP_KEY):
            continue  # el informe incrusta plotly.js: se compara sin él (abajo)
        if sha256(content) != expected["archivos"][name]:
            differing.append(name)
    assert differing == [], f"archivos con bytes distintos de la fase 3: {differing}"
    assert sha256(normalized_report(files[report])) == expected["informe_sin_plotly"]


def test_series_sinteticas_identicas_a_la_fase_3(series_fixture):
    """Los escenarios sintéticos de la fase 3 (presets y pares del usuario) no cambian."""
    assert series_reference()["escenarios"] == series_fixture["escenarios"]


def test_la_comparacion_de_series_detecta_un_cambio(series_fixture):
    """Autoverificación: un cierre distinto en un solo día cambia el SHA-256 de la serie."""
    series = scenario_series()["SINT-COI"]["A"]
    data = series.data.copy()
    data.iloc[100, 0] *= 1.0 + 1e-12
    changed = series.with_data(data)
    expected = series_fixture["escenarios"]["SINT-COI"]["series"]["SINT-COI-A"]["datos"]
    assert sha256(series_text(series)) == expected
    assert sha256(series_text(changed)) != expected
