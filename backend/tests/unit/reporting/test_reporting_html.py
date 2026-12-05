"""Informe HTML autocontenido: determinista, sin internet, con las marcas y avisos obligatorios."""

from __future__ import annotations

import json
import re
from datetime import date

import pytest

from mrlab import DISCLAIMER
from mrlab.analysis.pair_pipeline import STATUS_LABELS
from mrlab.analysis.runner import run_pair
from mrlab.backtest.metrics import MIN_TRADES_WARNING
from mrlab.data.cache import SnapshotCache
from mrlab.data.providers.synthetic import SyntheticProvider
from mrlab.data.registry import ProviderRegistry
from mrlab.data.service import DataService
from mrlab.domain.models import Segment
from mrlab.reporting.export import FILE_ORDER, REPORT_FILE, export_files, export_zip_bytes
from mrlab.reporting.html_report import (
    CHART_IDS,
    CONTENT_SECURITY_POLICY,
    PLOTLY_LOCALE_ES,
    _script_json,
    fmt_int,
    fmt_number,
    fmt_p,
    fmt_pct,
    plotly_js,
    plotly_js_version,
    report_bytes,
    report_html,
)
from mrlab.reporting.run_config import PairSpec, RunConfig, SeriesRef

URL = re.compile(r"https?://", re.IGNORECASE)


def _config(prefix: str, end: str = "2023-12-31") -> RunConfig:
    def ref(leg: str) -> SeriesRef:
        return SeriesRef(
            provider="synthetic", symbol=f"{prefix}-{leg}", start="2018-01-01", end=end
        )

    return RunConfig(pair=PairSpec(a=ref("A"), b=ref("B")))


@pytest.fixture(scope="module")
def data(tmp_path_factory) -> DataService:
    cache = SnapshotCache(tmp_path_factory.mktemp("cache_informe"))
    return DataService(ProviderRegistry({"synthetic": SyntheticProvider()}), cache)


@pytest.fixture(scope="module")
def results(data):
    """Resultados de ejemplo (versión de código fija para que el informe no dependa de git)."""
    with pytest.MonkeyPatch.context() as mp:
        mp.setenv("GIT_COMMIT", "prueba-informe")
        return {
            "cointegrado": run_pair(_config("SINT-COI"), data),
            "con_prueba": run_pair(_config("SINT-COI"), data, include_test=True),
            "independiente": run_pair(_config("SINT-IND"), data),
        }


@pytest.fixture(scope="module")
def html(results) -> dict[str, str]:
    return {name: report_html(result) for name, result in results.items()}


def without_plotly(text: str) -> str:
    """El informe sin el código de plotly.js (que se embebe tal cual desde el paquete)."""
    js = plotly_js()
    assert text.count(js) == 1
    return text.replace(js, "")


def chart_data(text: str) -> dict:
    match = re.search(
        r'<script type="application/json" id="datos-graficos">(.*?)</script>', text, re.S
    )
    assert match is not None
    return json.loads(match.group(1))


# --------------------------------------------------------------------------- determinismo


def test_same_result_gives_the_same_bytes(results, data) -> None:
    first = report_bytes(results["cointegrado"])
    assert first == report_bytes(results["cointegrado"])
    # Otra ejecución completa con la misma configuración y la misma caché: mismos bytes.
    with pytest.MonkeyPatch.context() as mp:
        mp.setenv("GIT_COMMIT", "prueba-informe")
        again = run_pair(_config("SINT-COI"), data)
    assert report_bytes(again) == first


def test_no_timestamps_and_fixed_chart_ids(html) -> None:
    text = html["cointegrado"]
    assert not re.search(r"\d{2}:\d{2}:\d{2}", without_plotly(text))
    ids = re.findall(r'<div id="(grafico-[a-z]+)" class="lienzo"', text)
    assert ids and set(ids) <= set(CHART_IDS)
    assert sorted(chart_data(text)["figuras"]) == sorted(ids)


# --------------------------------------------------------------------------- sin internet


def test_works_offline_no_external_urls_outside_plotly(html) -> None:
    """Ninguna URL fuera del plotly.js embebido; nada se carga desde fuera (CSP)."""
    for text in html.values():
        rest = without_plotly(text)
        assert not URL.search(rest), URL.search(rest)
        assert not re.search(r"<(script|link|img|iframe)[^>]+(src|href)=", rest)
        assert "@import" not in rest and "url(" not in rest
        assert (
            f'<meta http-equiv="Content-Security-Policy" content="{CONTENT_SECURITY_POLICY}">'
            in (rest)
        )
    assert "default-src 'none'" in CONTENT_SECURITY_POLICY
    assert "connect-src 'none'" in CONTENT_SECURITY_POLICY


#: Hosts que aparecen como texto dentro de plotly.js (inspeccionados; decisión G1): espacios
#: de nombres SVG, mapas, Chart Studio y licencias. El informe no los usa (gráficos
#: cartesianos, ``showSendToCloud: false``) y la CSP bloquea cualquier petición. Si una versión
#: nueva de plotly añade otro, hay que revisarlo antes de ampliar esta lista.
PLOTLY_JS_HOSTS = {
    "basemaps.cartocdn.com",
    "cdn.jsdelivr.net",
    "cdn.plot.ly",
    "cloud.plotly.com",
    "feross.org",
    "fonts.openmaptiles.org",
    "geoserveis.icgc.cat",
    "get.webgl.org",
    "getify.mit-license.org",
    "github.com",
    "maplibre.org",
    "plotly.com",
    "server.arcgisonline.com",
    "syntheti.cc",
    "tile.openstreetmap.org",
    "tilemaps.icgc.cat",
    "tiles.basemaps.cartocdn.com",
    "wiki.openstreetmap.org",
    "www.esri.com",
    "www.openstreetmap.org",
    "www.w3.org",
}


def test_urls_inside_plotly_js_are_the_inspected_ones() -> None:
    hosts = set(re.findall(r"https?://([A-Za-z0-9.\-]+)", plotly_js()))
    assert hosts <= PLOTLY_JS_HOSTS, sorted(hosts - PLOTLY_JS_HOSTS)


def test_plotly_is_embedded_and_cannot_close_the_script_early() -> None:
    js = plotly_js()
    assert len(js) > 1_000_000
    assert "</script" not in js.lower() and "<!--" not in js
    assert re.fullmatch(r"\d+\.\d+\.\d+", plotly_js_version())


@pytest.mark.parametrize(
    "key",
    [
        "Download plot as a PNG",
        "Preparing image - this may take a few seconds",
        "Image download succeeded",
        "Sorry, there was a problem downloading your image!",
        "Zoom in",
        "Reset axes",
        "Double-click to zoom back out",
    ],
)
def test_plotly_locale_translates_the_toolbar_of_the_embedded_version(key: str) -> None:
    """Hallazgo UX de la fase 3: el diccionario tenía las claves de una versión anterior
    («Download plot as a png»), así que la cámara y sus avisos salían en inglés."""
    assert f'"{key}"' in plotly_js(), f"plotly.js ya no usa «{key}»"
    assert key in PLOTLY_LOCALE_ES["dictionary"]


def test_chart_json_is_safe_inside_a_script_tag() -> None:
    text = _script_json({"nombre": "</script><b>&", "sep": "a b", "x": float("nan")})
    assert "<" not in text and ">" not in text and "&" not in text and " " not in text
    assert json.loads(text) == {"nombre": "</script><b>&", "sep": "a b", "x": None}


# --------------------------------------------------------------------------- contenido


def test_disclaimer_and_spanish_page(html) -> None:
    for text in html.values():
        assert text.startswith('<!DOCTYPE html>\n<html lang="es">')
        assert text.count(DISCLAIMER) >= 2  # arriba y en el pie
        # μ nunca se presenta como «valor justo»: solo aparece en la nota que lo niega.
        assert text.lower().count("valor justo") == text.count("no un valor justo")


def test_synthetic_mark_in_title_band_charts_and_file_name(results, html) -> None:
    text = html["cointegrado"]
    assert re.search(r"<title>SINTÉTICO — ", text)
    assert '<div class="banda-sintetico"' in text and "NO son precios históricos" in text
    assert '<span class="sello-sintetico">SINTÉTICO</span>' in text
    assert '<body class="sintetico">' in text
    for figure in chart_data(text)["figuras"].values():
        assert figure["layout"]["title"]["text"].startswith("SINTÉTICO — ")
        assert any(a.get("text") == "SINTÉTICO" for a in figure["layout"]["annotations"])
    files = export_files(results["cointegrado"])
    assert f"SINTETICO_{REPORT_FILE}" in files
    assert files[f"SINTETICO_{REPORT_FILE}"] == report_bytes(results["cointegrado"])


def test_valid_ou_shows_parameters_bands_and_z(results, html) -> None:
    result, text = results["cointegrado"], html["cointegrado"]
    assert result.analysis.ou is not None and result.analysis.ou.valid
    assert STATUS_LABELS[result.analysis.status] in text
    assert 'id="parametros-ou"' in text and "Vida media" in text
    figures = chart_data(text)["figuras"]
    names = [t.get("name", "") for t in figures["grafico-spread"]["data"]]
    assert "μ (referencia estadística del modelo)" in names
    assert any(n.startswith("Banda μ ± 2") for n in names)
    assert "grafico-z" in figures and "grafico-capital" in figures


def test_half_life_is_explained_as_the_expected_deviation(html) -> None:
    """Hallazgo de la fase 3: el informe decía «tiempo típico», la lectura que MATEMATICAS.md y
    la pestaña 7 piden no hacer. Es la desviación ESPERADA la que se reduce a la mitad."""
    report = html["cointegrado"]
    assert "tiempo típico" not in report
    assert "desviación ESPERADA (en promedio) respecto de μ se reduce a la mitad" in report


def test_invalid_ou_hides_half_life_lambda_and_bands(results, html) -> None:
    result, text = results["independiente"], html["independiente"]
    assert result.analysis.ou is not None and not result.analysis.ou.valid
    assert "ou-no-valido" in text and "No se muestran λ, μ, σ, σ_eq, la vida media" in text
    assert 'id="parametros-ou"' not in text
    figures = chart_data(text)["figuras"]
    assert "grafico-z" not in figures and "grafico-capital" not in figures
    names = [t.get("name", "") for t in figures["grafico-spread"]["data"]]
    assert names == ["Spread"]
    rest = without_plotly(text)
    assert "Banda μ" not in rest
    for label in ("<th>Vida media</th>", "<th>λ (", "<th>σ_eq (", "<th>σ (", "<th>μ ("):
        assert label not in rest, label
    assert "¿Por qué se descartó este par?" in text


def test_insufficient_data_report_explains_why(data) -> None:
    """Con muy pocas observaciones el análisis se detiene: el informe lo explica y no inventa
    resultados (ni pruebas, ni OU, ni estrategia)."""
    with pytest.MonkeyPatch.context() as mp:
        mp.setenv("GIT_COMMIT", "prueba-informe")
        result = run_pair(_config("SINT-COI", end="2018-06-30"), data)
    text = report_html(result)
    assert result.analysis.split is None and not result.backtests
    assert f'id="estado-par">{STATUS_LABELS[result.analysis.status]}</p>' in text
    assert "No se ajustó el OU: el análisis se detuvo antes" in text
    assert sorted(chart_data(text)["figuras"]) == ["grafico-precios"]
    assert "logarítmico (log)" in text  # valor del run_config.json con su nombre en español


def test_insufficient_sample_warning_per_segment(results, html) -> None:
    result, text = results["cointegrado"], html["cointegrado"]
    few = [
        segment
        for segment, bt in result.backtests.items()
        if bt.metrics.n_trades < MIN_TRADES_WARNING
    ]
    assert few  # con la configuración por defecto, formación y validación tienen < 10
    assert text.count('class="caja alerta muestra-insuficiente"') == len(few)
    assert "Muestra insuficiente para conclusiones estadísticas" in text


def test_sharpe_convention_next_to_the_number_and_metric_help(html) -> None:
    text = html["cointegrado"]
    row = re.search(r"<tr><td>Sharpe</td>(.*?)</tr>", text, re.S)
    assert row is not None
    assert row.group(1).count('<span class="convencion">(') == 2  # formación y validación
    assert "rf = 0" in row.group(1)
    assert "Qué mide" in text


def test_charts_stop_at_validation_unless_the_test_is_included(results, html) -> None:
    """F5: fuera de un estudio, ningún gráfico con fechas llega al periodo de prueba."""
    split = results["cointegrado"].analysis.split
    assert split is not None and split.test_start is not None
    for name, shows_test in (("cointegrado", False), ("con_prueba", True)):
        figures = chart_data(html[name])["figuras"]
        last = max(
            date.fromisoformat(x[:10])
            for figure in figures.values()
            if figure["layout"]["xaxis"].get("type") == "date"
            for trace in figure["data"]
            for x in trace.get("x") or []
        )
        assert (last >= split.test_start) is shows_test, name
    assert "Prueba contaminada" in html["con_prueba"]
    assert "Los gráficos con fechas terminan el" in html["cointegrado"]
    assert "Los gráficos con fechas terminan el" not in html["con_prueba"]
    assert Segment.TEST in results["con_prueba"].backtests


def test_configuration_identity_is_reported(results, html) -> None:
    result, text = results["cointegrado"], html["cointegrado"]
    assert result.config.config_hash and result.config.config_hash in text
    assert "prueba-informe" in text  # versión del código
    assert 'id="identidad-configuracion"' in text


def test_spanish_number_format_with_forced_grouping(html) -> None:
    assert fmt_number(10000, 0) == "10.000"
    assert fmt_int(4214) == "4.214"
    assert fmt_number(0.05) == "0,05"
    assert fmt_number(-1234.5, 1) == "-1.234,5"
    assert fmt_number(-0.0001, 2) == "0,00"
    assert fmt_number(None) == fmt_number(float("nan")) == "—"
    assert fmt_pct(0.1234) == "12,34 %"
    assert fmt_p(0.00001) == "< 0,0001"
    text = html["cointegrado"]
    assert "10.000,00" in text  # capital inicial
    for figure in chart_data(text)["figuras"].values():
        assert figure["layout"]["separators"] == ",."


def test_zip_contains_the_report_in_its_place(results) -> None:
    files = export_files(results["cointegrado"])
    assert list(files) == [f"SINTETICO_{name}" for name in FILE_ORDER]
    readme = files["SINTETICO_LEEME.txt"].decode("utf-8")
    assert f"SINTETICO_{REPORT_FILE}" in readme and "sin internet" in readme
    assert export_zip_bytes(results["cointegrado"]) == export_zip_bytes(results["cointegrado"])
