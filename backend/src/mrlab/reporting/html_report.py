"""Informe HTML autocontenido de un análisis de par (sección 15; decisiones I3, I4 e I6).

CONTRATO ``report_html(result: RunResult) -> str``:
- Un único archivo HTML en español que funciona SIN internet: plotly.js se embebe desde el
  paquete Python ``plotly`` (nunca un CDN), el CSS va en línea y no hay fuentes ni imágenes
  externas. Una política de seguridad de contenido (``<meta http-equiv="Content-Security-Policy">``)
  impide además que el navegador pida nada fuera del archivo.
- Contenido: aviso educativo (texto exacto, arriba y abajo); marca SINTÉTICO destacada (título,
  banda fija y cada gráfico) si hay datos sintéticos; fichas de las series (2.2); resumen de la
  validación; estado del par con sus causas y «¿Por qué se descartó?»; ADF/KPSS; Engle–Granger en
  ambas direcciones con el p ajustado (BH); estabilidad por ventanas; α y β con su
  interpretación; OU (λ, μ, σ, σ_eq, vida media, con unidades) SOLO si es válido —si no, el aviso
  de no estacionario, sin vida media ni bandas—; gráficos (precios base 100, spread con μ y
  bandas ±1/±2 σ_eq si el OU es válido, z con umbrales y entradas/salidas, curva de capital neta,
  drawdown e histograma de resultados por operación); métricas con su ayuda de una línea y la
  convención de Sharpe junto al número; aviso «muestra insuficiente» con < 10 operaciones;
  segmentos (formación, validación y la prueba solo si el resultado la incluye, con la marca de
  contaminación del registro); configuración (hash, versión del código, fechas de descarga).
- Números con formato español y agrupación FORZADA (decisión I6): 10.000 · 4.214 · 0,05. En los
  gráficos, ``layout.separators = ",."``, ``separatethousands`` y formatos d3 con «,».
- Bytes DETERMINISTAS (decisión I4): ids de los gráficos fijos, sin marcas de tiempo, JSON con
  claves ordenadas y floats con ``format(x, ".12g")``. Misma entrada → mismo HTML.

Precisiones de la implementación:
- Los gráficos con fechas terminan al final de la validación salvo que el resultado incluya la
  prueba (decisión F5): el periodo de prueba no se muestra fuera de un estudio.
- β recalibrado (fase 4, decisiones H18, H24 y H32; sección C.6): solo si algún backtest tiene
  ``rebalancing``, el informe añade la sección «Recalibración de β» (textos obligatorios de C.5:
  el spread recalibrado no es un único OU y la potencia del ADF por tramo; resumen de tramos
  válidos y del ADF informativo; tabla de tramos de cada segmento, con μ, σ_eq, λ y la vida
  media solo en los tramos válidos; rebalanceos con sus costes), el z por tramos en el gráfico
  de z, la salida «Recalibración de β» en las reglas y la fila de la recalibración en los
  parámetros de la estrategia. Con β fijo el HTML es el de la fase 3 (mismos bytes, H24).
- Todo texto que viene de los datos (símbolos, nombres, notas) se escapa; el JSON de los
  gráficos va en un ``<script type="application/json">`` con «<», «>» y «&» escapados.
- plotly.js contiene cadenas con URL (espacios de nombres SVG, mapas, enlaces de licencia) que el
  informe nunca usa: los gráficos son cartesianos y la CSP bloquea cualquier petición. Fuera de
  plotly.js el informe no contiene ninguna URL ``http://`` ni ``https://``.
"""

from __future__ import annotations

import html
import json
import math
import re
from collections.abc import Iterable, Sequence
from datetime import UTC, date, datetime
from enum import Enum
from functools import lru_cache
from importlib import resources
from typing import Any

import numpy as np
import pandas as pd

from mrlab import DISCLAIMER
from mrlab.analysis.pair_pipeline import (
    STATUS_LABELS,
    STRATEGY_BLOCKING_CODES,
    PairAnalysis,
    PairStatus,
)
from mrlab.analysis.runner import ROLLING_Z_WARNING, RunResult
from mrlab.backtest.engine import EXECUTION_CONVENTION, BacktestResult, RecalibrationSegment
from mrlab.backtest.metrics import (
    COST_TYPE_KEYS,
    INSUFFICIENT_SAMPLE_WARNING,
    METRIC_HELP,
    MIN_TRADES_WARNING,
)
from mrlab.data.calendar import time_unit_label
from mrlab.data.validation import Severity
from mrlab.domain.models import PRICE_TYPE_LABELS, CalendarType, DataOrigin, Segment
from mrlab.model.ou import (
    BANDS_VS_INTERVALS_NOTE,
    MU_REFERENCE_NOTE,
    NOT_OU_MESSAGE,
    PARAMETER_UNCERTAINTY_NOTE,
    OUFit,
)
from mrlab.reporting import export as _export
from mrlab.reporting.run_config import run_config_bytes
from mrlab.stats.cointegration import DIRECTION_ORDER, Direction
from mrlab.stats.integration import INTEGRATION_LABELS, UnitRootTest, format_pvalue
from mrlab.stats.multitest import FDR_EXPLANATION, FDR_METHOD_LABELS
from mrlab.strategy.state_machine import ExitReason, Side

REPORT_FILE = _export.REPORT_FILE

#: Ids fijos de los gráficos (determinismo, decisión I4).
CHART_IDS = (
    "grafico-precios",
    "grafico-estabilidad",
    "grafico-spread",
    "grafico-z",
    "grafico-capital",
    "grafico-drawdown",
    "grafico-histograma",
)

#: Política de seguridad del informe: nada sale del archivo (sin red, sin formularios).
CONTENT_SECURITY_POLICY = (
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; "
    "img-src data: blob:; font-src data:; connect-src 'none'; base-uri 'none'; "
    "form-action 'none'"
)

SEGMENT_ORDER = (Segment.TRAIN, Segment.VALIDATION, Segment.TEST)
SEGMENT_LABELS = {
    Segment.TRAIN: "Formación",
    Segment.VALIDATION: "Validación",
    Segment.TEST: "Prueba",
}
SEGMENT_COLORS = {
    Segment.TRAIN: "#64748b",
    Segment.VALIDATION: "#2563eb",
    Segment.TEST: "#9333ea",
}
SEGMENT_SHADES = {
    Segment.TRAIN: "rgba(100, 116, 139, 0.10)",
    Segment.VALIDATION: "rgba(37, 99, 235, 0.08)",
    Segment.TEST: "rgba(147, 51, 234, 0.10)",
}
COLOR_A = "#1d4ed8"
COLOR_B = "#c2410c"

CALENDAR_LABELS = {
    CalendarType.EXCHANGE: "Bolsa: intersección de días de negociación",
    CalendarType.CRYPTO_7D: "Cripto: calendario de 7 días",
    CalendarType.MIXED: "Mixto (cripto + bolsa): solo días de negociación de la bolsa",
}
PROVIDER_LABELS = {
    "yahoo": "Yahoo Finance (fuente gratuita no oficial, adecuada para uso educativo)",
    "csv": "Archivo CSV cargado por el usuario",
    "synthetic": "Generador SINTÉTICO del laboratorio",
}
SEVERITY_LABELS = {
    Severity.INFO: "Información",
    Severity.WARNING: "Advertencia",
    Severity.ERROR: "Error",
}
SIDE_LABELS = {Side.LONG: "Largo spread", Side.SHORT: "Corto spread"}
EXIT_LABELS = {
    ExitReason.STOP_MONEY: "Stop monetario",
    ExitReason.STOP_Z: "Stop en z",
    ExitReason.MAX_TIME: "Tiempo máximo",
    ExitReason.NORMAL: "Salida normal",
    ExitReason.FORCED: "Salida forzada",
    # Fase 4: solo aparecen con β recalibrado o con el cierre al final de un tramo.
    ExitReason.RECALIBRATION: "Recalibración de β",
    ExitReason.END_OF_WINDOW: "Fin de ventana",
}
DIRECTION_TEXT = {
    Direction.A_ON_B: "A sobre B",
    Direction.B_ON_A: "B sobre A",
}
COST_LABELS = {
    "comision": "Comisión",
    "slippage": "Bid-ask / slippage",
    "prestamo_cortos": "Préstamo de cortos",
    "financiacion": "Financiación del apalancamiento",
}

#: (campo de ``Metrics``, etiqueta, formato).
METRIC_ROWS: tuple[tuple[str, str, str], ...] = (
    ("initial_capital", "Capital inicial", "dinero"),
    ("final_equity", "Capital final", "dinero"),
    ("gross_pnl", "PnL bruto", "dinero"),
    ("total_costs", "Costes totales", "dinero"),
    ("net_pnl", "PnL neto", "dinero"),
    ("realized_pnl", "PnL realizado", "dinero"),
    ("unrealized_pnl", "PnL no realizado", "dinero"),
    ("costs_pct_of_gross", "Costes / PnL bruto", "porcentaje"),
    ("total_return", "Retorno neto total", "porcentaje"),
    ("annualized_return", "Retorno neto anualizado", "porcentaje"),
    ("max_drawdown", "Máximo drawdown", "porcentaje"),
    ("max_drawdown_duration", "Duración del máximo drawdown", "observaciones"),
    ("sharpe", "Sharpe", "sharpe"),
    ("n_observations", "Observaciones simuladas", "entero"),
    ("n_trades", "Operaciones cerradas", "entero"),
    ("n_open_at_end", "Operaciones abiertas al final", "entero"),
    ("win_rate", "Aciertos", "porcentaje"),
    ("avg_win", "Ganancia media", "dinero"),
    ("avg_loss", "Pérdida media", "dinero"),
    ("profit_factor", "Factor de beneficio", "factor"),
    ("avg_holding_bars", "Duración media de las operaciones", "observaciones"),
    ("turnover", "Rotación", "veces"),
    ("turnover_annual", "Rotación anual", "veces"),
    ("avg_gross_exposure", "Exposición bruta media", "veces"),
    ("max_leverage_used", "Apalancamiento máximo", "veces"),
)

STRATEGY_LABELS = {
    "entry_z": "Entrada (|z| mayor que)",
    "exit_z": "Salida normal (|z| menor o igual que)",
    "stop_z": "Stop-loss en z (|z| mayor que)",
    "stop_loss_pct": "Stop-loss monetario (fracción del capital del par)",
    "max_holding_mult": "Tiempo máximo (múltiplo de la vida media)",
    "max_holding_min": "Tiempo máximo mínimo (observaciones)",
    "max_holding_override": "Tiempo máximo fijo (observaciones)",
    "cooldown_bars": "Enfriamiento tras un stop (observaciones)",
    "rearm": "Rearme: exigir que z vuelva dentro de ±entrada",
    "initial_capital": "Capital inicial",
    "gross_exposure_target": "Exposición bruta objetivo (× capital)",
    "max_leverage": "Apalancamiento máximo (× capital)",
    "allow_short": "Ventas en corto permitidas",
    "integer_units": "Cantidades enteras",
    "zscore_mode": "z del backtest",
    "rolling_window": "Ventana del z móvil (observaciones)",
}
COSTS_LABELS = {
    "commission_bps": "Comisión por pierna (pb del nocional)",
    "slippage_bps_equity": "Bid-ask / slippage por pierna, acciones y ETF (pb)",
    "slippage_bps_crypto": "Bid-ask / slippage por pierna, cripto (pb)",
    "borrow_rate_annual": "Préstamo de cortos (fracción anual)",
    "financing_rate_annual": "Financiación del exceso sobre 1× (fracción anual)",
    "day_count": "Base de días de los devengos",
}
ANALYSIS_LABELS = {
    "spread_type": "Tipo de spread",
    "alpha_level": "Nivel α de las pruebas",
    "fdr_q": "q de la corrección por pruebas múltiples",
    "fdr_method": "Método de corrección",
    "maxlag": "Rezagos máximos (AIC)",
    "direction": "Dirección de Engle–Granger",
    "split": "División formación / validación / prueba",
    "min_train_obs": "Mínimo de observaciones en formación",
    "stability_window": "Ventana de estabilidad (observaciones)",
    "stability_step": "Paso entre ventanas (observaciones)",
    "max_fail_frac": "Fracción máxima de ventanas fallidas",
    "half_life_max": "Vida media máxima operable",
    "half_life_min": "Vida media mínima operable",
    "correlation_filter": "Filtro de correlación",
    "correlation_min": "Correlación mínima del filtro",
    "forecast_horizons": "Horizontes de pronóstico",
    "forecast_level": "Nivel de los intervalos de pronóstico",
}

#: Traducción de la barra de herramientas y de los formatos de fecha de plotly.js. Las claves deben
#: ser EXACTAMENTE las de la versión de plotly.js incrustada (una prueba lo comprueba); se
#: conservan también las de versiones anteriores.
PLOTLY_LOCALE_ES: dict[str, Any] = {
    "dictionary": {
        "Autoscale": "Autoescalar",
        "Box Select": "Selección rectangular",
        "Click to enter Colorscale title": "Clic para escribir el título de la escala",
        "Click to enter Plot title": "Clic para escribir el título del gráfico",
        "Click to enter X axis title": "Clic para escribir el título del eje X",
        "Click to enter Y axis title": "Clic para escribir el título del eje Y",
        "Compare data on hover": "Comparar los datos al pasar el cursor",
        "Double-click on legend to isolate one trace": "Doble clic en la leyenda para aislar una serie",
        "Double-click to zoom back out": "Doble clic para volver a la vista completa",
        "Download plot": "Descargar el gráfico",
        "Download plot as a PNG": "Descargar el gráfico como PNG",
        "Download plot as a png": "Descargar el gráfico como PNG",
        "Image download succeeded": "Imagen descargada",
        "Preparing image - this may take a few seconds": (
            "Preparando la imagen; puede tardar unos segundos"
        ),
        "Sorry, there was a problem downloading your image!": (
            "No se pudo descargar la imagen del gráfico."
        ),
        "Lasso Select": "Selección libre",
        "Pan": "Desplazar",
        "Produced with Plotly.js": "Hecho con Plotly.js",
        "Reset": "Restablecer",
        "Reset axes": "Restablecer los ejes",
        "Reset view": "Restablecer la vista",
        "Reset views": "Restablecer las vistas",
        "Show closest data on hover": "Mostrar el dato más cercano al pasar el cursor",
        "Snapshot succeeded": "Imagen guardada",
        "Sorry, there was a problem downloading your snapshot!": (
            "No se pudo descargar la imagen del gráfico."
        ),
        "Taking snapshot - this may take a few seconds": (
            "Guardando la imagen; puede tardar unos segundos"
        ),
        "Toggle Spike Lines": "Mostrar u ocultar las guías",
        "Toggle show closest data on hover": "Alternar el dato más cercano al pasar el cursor",
        "Zoom": "Zoom",
        "Zoom in": "Acercar",
        "Zoom out": "Alejar",
        "trace": "serie",
    },
    "format": {
        "days": ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"],
        "shortDays": ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"],
        "months": [
            "enero",
            "febrero",
            "marzo",
            "abril",
            "mayo",
            "junio",
            "julio",
            "agosto",
            "septiembre",
            "octubre",
            "noviembre",
            "diciembre",
        ],
        "shortMonths": [
            "ene",
            "feb",
            "mar",
            "abr",
            "may",
            "jun",
            "jul",
            "ago",
            "sep",
            "oct",
            "nov",
            "dic",
        ],
        "date": "%Y-%m-%d",
        "decimal": ",",
        "thousands": ".",
        "year": "%Y",
        "month": "%b %Y",
        "dayMonth": "%-d %b",
        "dayMonthYear": "%-d %b %Y",
    },
}

NO_VALUE = "—"


# --------------------------------------------------------------------------- formato


def _esc(value: Any) -> str:
    return html.escape("" if value is None else str(value), quote=True)


def _finite(x: Any) -> float | None:
    if x is None or isinstance(x, bool):
        return None
    try:
        value = float(x)
    except (TypeError, ValueError):
        return None
    return value if math.isfinite(value) else None


def fmt_number(x: Any, decimals: int = 2) -> str:
    """Número con coma decimal y punto de miles SIEMPRE (también con 4 cifras): 4214 → «4.214»,
    10000.5 → «10.000,50» (con ``decimals=2``), 0.05 → «0,05». -0 se escribe 0."""
    value = _finite(x)
    if value is None:
        return NO_VALUE
    text = f"{value:,.{decimals}f}"
    if float(text.replace(",", "")) == 0:
        text = text.lstrip("-")
    return text.replace(",", "\x00").replace(".", ",").replace("\x00", ".")


def fmt_int(x: Any) -> str:
    value = _finite(x)
    return NO_VALUE if value is None else fmt_number(round(value), 0)


def fmt_sig(x: Any, digits: int = 4) -> str:
    """Número con ``digits`` cifras significativas (al menos), en formato español."""
    value = _finite(x)
    if value is None:
        return NO_VALUE
    if value == 0:
        return "0"
    magnitude = math.floor(math.log10(abs(value)))
    if magnitude < -8:
        mantissa, exponent = f"{value:.{digits - 1}e}".split("e")
        return f"{mantissa.replace('.', ',')} × 10^{int(exponent)}"
    return fmt_number(value, max(0, digits - 1 - magnitude))


def fmt_pct(fraction: Any, decimals: int = 2) -> str:
    value = _finite(fraction)
    return NO_VALUE if value is None else f"{fmt_number(100 * value, decimals)} %"


def fmt_p(p: Any) -> str:
    value = _finite(p)
    if value is None:
        return NO_VALUE
    return "< 0,0001" if value < 1e-4 else fmt_number(value, 4)


def fmt_plain(x: Any) -> str:
    """Valor de configuración tal cual (sin redondear), en formato español."""
    value = _finite(x)
    if value is None:
        return NO_VALUE
    if value == int(value) and abs(value) < 1e15:
        return fmt_int(value)
    text = format(value, ".10g")
    if "e" in text:
        return fmt_sig(value, 6)
    whole, _, frac = text.partition(".")
    sign = "-" if whole.startswith("-") else ""
    return f"{sign}{fmt_int(abs(int(whole)))},{frac}"


def fmt_date(value: Any) -> str:
    if value is None:
        return NO_VALUE
    if isinstance(value, pd.Timestamp):
        return value.date().isoformat()
    if isinstance(value, datetime):
        return value.date().isoformat()
    if isinstance(value, date):
        return value.isoformat()
    return str(value)


def fmt_datetime(value: datetime | None) -> str:
    if value is None:
        return "no aplica (datos generados o sin fecha de descarga)"
    if value.tzinfo is not None:
        value = value.astimezone(UTC)
    return f"{value:%Y-%m-%d %H:%M} UTC"


def _plural(time_unit: str) -> str:
    return "días" + time_unit[3:] if time_unit.startswith("día") else time_unit


def _bool(value: bool | None) -> str:
    return NO_VALUE if value is None else ("sí" if value else "no")


# --------------------------------------------------------------------------- JSON de gráficos


def _clean(value: Any) -> Any:
    """Valor JSON determinista: floats con 12 cifras significativas, NaN/±inf → null."""
    if value is None or isinstance(value, bool | str):
        return value
    if isinstance(value, int | np.integer):
        return int(value)
    if isinstance(value, float | np.floating):
        x = float(value)
        if not math.isfinite(x):
            return None
        x = float(format(x, ".12g"))
        return 0.0 if x == 0 else x
    if isinstance(value, pd.Timestamp | datetime | date):
        return fmt_date(value)
    if isinstance(value, Enum):
        return _clean(value.value)
    if isinstance(value, dict):
        return {str(k): _clean(v) for k, v in value.items()}
    if isinstance(value, list | tuple | np.ndarray | pd.Series | pd.Index):
        return [_clean(v) for v in list(value)]
    return str(value)


def _script_json(value: Any) -> str:
    """JSON (claves ordenadas) seguro dentro de ``<script>``: sin «<», «>», «&» literales."""
    text = json.dumps(_clean(value), ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return (
        text.replace("<", "\\u003c")
        .replace(">", "\\u003e")
        .replace("&", "\\u0026")
        .replace("\u2028", "\\u2028")
        .replace("\u2029", "\\u2029")
    )


@lru_cache(maxsize=1)
def plotly_js() -> str:
    """plotly.js minificado del paquete Python ``plotly`` (sin red; la versión la fija el lock)."""
    return (resources.files("plotly") / "package_data" / "plotly.min.js").read_text("utf-8")


@lru_cache(maxsize=1)
def plotly_js_version() -> str:
    match = re.search(r"plotly\.js v(\d+\.\d+\.\d+)", plotly_js()[:400])
    return match.group(1) if match else "desconocida"


# --------------------------------------------------------------------------- utilidades


def _chart_end(analysis: PairAnalysis, show_test_period: bool) -> date | None:
    """Última fecha de los gráficos: fin de la validación si la prueba no se muestra (F5)."""
    split = analysis.split
    if show_test_period or split is None or split.n_test == 0 or split.test_start is None:
        return None
    return split.validation_end or split.train_end


def _trim(obj: pd.Series | pd.DataFrame | None, end: date | None):
    if obj is None or end is None:
        return obj
    return obj.loc[: pd.Timestamp(end)]


def _dates(index: Iterable[Any]) -> list[str]:
    return [pd.Timestamp(t).date().isoformat() for t in index]


def _backtests(result: RunResult) -> list[tuple[Segment, BacktestResult]]:
    return [(s, result.backtests[s]) for s in SEGMENT_ORDER if s in result.backtests]


def _currency(result: RunResult) -> str:
    series = result.series.get("exec_a") or result.series.get("a")
    currency = series.meta.asset.currency if series is not None else None
    return currency or ""


def _money(x: Any, currency: str) -> str:
    text = fmt_number(x, 2)
    return f"{text} {currency}".strip() if text != NO_VALUE else text


def _ou_valid(ou: OUFit | None) -> bool:
    if ou is None or not ou.valid:
        return False
    params = (ou.lam, ou.mu, ou.sigma, ou.sigma_eq, ou.half_life)
    return all(_finite(p) is not None for p in params)


def _table(header: Sequence[str], rows: Iterable[Sequence[str]], *, cls: str = "") -> str:
    """Tabla HTML; las celdas ya vienen escapadas (o son marcado propio)."""
    head = "".join(f"<th>{h}</th>" for h in header)
    body = "".join("<tr>" + "".join(f"<td>{c}</td>" for c in row) + "</tr>" for row in rows)
    klass = f' class="{cls}"' if cls else ""
    table = f"<table{klass}><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table>"
    # Las tablas anchas se desplazan dentro de su caja en lugar de ensanchar la página.
    return f'<div class="desplazable">{table}</div>'


def _kv_table(rows: Iterable[tuple[str, str]], *, table_id: str = "") -> str:
    """Tabla de dos columnas (etiqueta, valor); las etiquetas se escapan, los valores no."""
    ident = f' id="{table_id}"' if table_id else ""
    body = "".join(f"<tr><th>{_esc(k)}</th><td>{v}</td></tr>" for k, v in rows)
    return (
        f'<div class="desplazable"><table class="ficha"{ident}><tbody>{body}</tbody></table></div>'
    )


def _list(items: Iterable[str], *, cls: str = "") -> str:
    klass = f' class="{cls}"' if cls else ""
    inner = "".join(f"<li>{_esc(i)}</li>" for i in items)
    return f"<ul{klass}>{inner}</ul>" if inner else ""


def _box(text: str, kind: str = "nota", *, raw: bool = False) -> str:
    return f'<div class="caja {kind}">{text if raw else _esc(text)}</div>'


def _section(ident: str, title: str, body: str) -> str:
    return f'<section id="{ident}"><h2>{_esc(title)}</h2>{body}</section>'


# --------------------------------------------------------------------------- gráficos


def _layout(
    title: str, synthetic: bool, *, y_title: str = "", x_date: bool = True, height: int = 380
) -> dict[str, Any]:
    layout: dict[str, Any] = {
        "title": {"text": f"SINTÉTICO — {title}" if synthetic else title, "x": 0.01},
        "separators": ",.",
        "height": height,
        "margin": {"l": 70, "r": 20, "t": 56, "b": 48},
        "font": {"family": "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif", "size": 12},
        "hovermode": "x unified" if x_date else "closest",
        "legend": {"orientation": "h", "x": 0, "y": -0.16},
        "paper_bgcolor": "#fff7ed" if synthetic else "#ffffff",
        "plot_bgcolor": "#fffbeb" if synthetic else "#ffffff",
        "xaxis": {
            "showgrid": True,
            "gridcolor": "#e5e7eb",
            "separatethousands": True,
            "exponentformat": "none",
            "automargin": True,
        },
        "yaxis": {
            "title": {"text": y_title},
            "showgrid": True,
            "gridcolor": "#e5e7eb",
            "separatethousands": True,
            # Números completos (10.500), no abreviaturas SI como «10.5k».
            "exponentformat": "none",
            "zeroline": False,
            "automargin": True,
        },
    }
    if x_date:
        layout["xaxis"].update({"type": "date", "hoverformat": "%Y-%m-%d"})
    if synthetic:
        layout["annotations"] = [
            {
                "text": "SINTÉTICO",
                "xref": "paper",
                "yref": "paper",
                "x": 0.5,
                "y": 0.5,
                "showarrow": False,
                "textangle": -18,
                "font": {"size": 64, "color": "rgba(124, 45, 18, 0.13)"},
            }
        ]
    return layout


def _segment_shapes(result: RunResult, end: date | None) -> tuple[list[dict], list[dict]]:
    """Rectángulos de fondo y etiquetas de cada segmento visible en los gráficos con fechas."""
    split = result.analysis.split
    if split is None:
        return [], []
    shapes: list[dict] = []
    labels: list[dict] = []
    for segment in SEGMENT_ORDER:
        start, stop = split.bounds(segment)
        if start is None or stop is None:
            continue
        if end is not None and start > end:
            continue
        stop = min(stop, end) if end is not None else stop
        shapes.append(
            {
                "type": "rect",
                "xref": "x",
                "yref": "paper",
                "x0": start,
                "x1": stop,
                "y0": 0,
                "y1": 1,
                "fillcolor": SEGMENT_SHADES[segment],
                "line": {"width": 0},
                "layer": "below",
            }
        )
        labels.append(
            {
                "text": SEGMENT_LABELS[segment],
                "xref": "x",
                "yref": "paper",
                "x": start,
                "xanchor": "left",
                "y": 1,
                "yanchor": "bottom",
                "showarrow": False,
                "font": {"size": 11, "color": SEGMENT_COLORS[segment]},
            }
        )
    return shapes, labels


def _with_segments(layout: dict[str, Any], result: RunResult, end: date | None) -> dict[str, Any]:
    shapes, labels = _segment_shapes(result, end)
    layout["shapes"] = shapes
    layout["annotations"] = [*layout.get("annotations", []), *labels]
    return layout


def _hline(x0: str, x1: str, y: float, name: str, color: str, dash: str, group: str, show: bool):
    return {
        "type": "scatter",
        "mode": "lines",
        "x": [x0, x1],
        "y": [y, y],
        "name": name,
        "legendgroup": group,
        "showlegend": show,
        "line": {"color": color, "dash": dash, "width": 1.4},
        "hovertemplate": f"{name}: %{{y:,.4f}}<extra></extra>",
    }


def _prices_figure(result: RunResult, end: date | None) -> dict[str, Any] | None:
    an = result.analysis
    if an.aligned is None or an.aligned.prices.empty:
        return None
    frame = _trim(an.aligned.prices, end)
    if frame is None or frame.empty:
        return None
    dates = _dates(frame.index)
    traces = []
    for column, symbol, color in (("a", an.symbol_a, COLOR_A), ("b", an.symbol_b, COLOR_B)):
        values = frame[column].to_numpy(dtype=float)
        base = 100.0 * values / values[0] if values[0] else values
        traces.append(
            {
                "type": "scatter",
                "mode": "lines",
                "name": _esc(symbol),
                "x": dates,
                "y": base,
                "line": {"color": color, "width": 1.5},
                "hovertemplate": f"{_esc(symbol)}: %{{y:,.2f}}<extra></extra>",
            }
        )
    layout = _layout(
        "Precios normalizados (base 100 en la primera fecha común)",
        result.is_synthetic,
        y_title="Base 100",
    )
    return {"data": traces, "layout": _with_segments(layout, result, end)}


def _stability_figure(result: RunResult) -> dict[str, Any] | None:
    st = result.analysis.stability
    if st is None or not st.windows:
        return None
    windows = [w for w in st.windows if w.evaluable and w.pvalue is not None]
    if not windows:
        return None
    ends = [w.end for w in windows]
    traces = [
        {
            "type": "scatter",
            "mode": "lines+markers",
            "name": "p-value de Engle–Granger por ventana",
            "x": ends,
            "y": [w.pvalue for w in windows],
            "line": {"color": "#2563eb"},
            "hovertemplate": "p-value: %{y:,.4f}<extra></extra>",
        },
        _hline(ends[0], ends[-1], st.alpha_level, "Umbral α", "#dc2626", "dash", "alfa", True),
        {
            "type": "scatter",
            "mode": "lines+markers",
            "name": "β por ventana",
            "x": ends,
            "y": [w.beta for w in windows],
            "yaxis": "y2",
            "line": {"color": "#16a34a"},
            "hovertemplate": "β: %{y:,.4f}<extra></extra>",
        },
    ]
    layout = _layout(
        "Estabilidad dentro de la formación (fecha final de cada ventana)",
        result.is_synthetic,
        y_title="p-value",
        height=340,
    )
    layout["yaxis2"] = {
        "title": {"text": "β"},
        "overlaying": "y",
        "side": "right",
        "separatethousands": True,
        "showgrid": False,
    }
    layout["margin"]["r"] = 60
    return {"data": traces, "layout": layout}


def _spread_figure(result: RunResult, end: date | None) -> dict[str, Any] | None:
    an = result.analysis
    spread = _trim(an.spread, end)
    if spread is None or spread.empty:
        return None
    dates = _dates(spread.index)
    units = an.hedge.units if an.hedge is not None else ""
    traces: list[dict[str, Any]] = [
        {
            "type": "scatter",
            "mode": "lines",
            "name": "Spread",
            "x": dates,
            "y": spread.to_numpy(dtype=float),
            "line": {"color": "#111827", "width": 1.2},
            "hovertemplate": "Spread: %{y:,.4f}<extra></extra>",
        }
    ]
    title = "Spread con α y β fijos de formación"
    ou = an.ou
    if _ou_valid(ou):
        assert ou is not None and ou.mu is not None and ou.sigma_eq is not None
        mu, sd = ou.mu, ou.sigma_eq
        x0, x1 = dates[0], dates[-1]
        traces += [
            _hline(
                x0, x1, mu, "μ (referencia estadística del modelo)", "#0f766e", "solid", "mu", True
            ),
            _hline(x0, x1, mu + sd, "Banda μ ± 1·σ_eq", "#16a34a", "dash", "b1", True),
            _hline(x0, x1, mu - sd, "Banda μ ± 1·σ_eq", "#16a34a", "dash", "b1", False),
            _hline(x0, x1, mu + 2 * sd, "Banda μ ± 2·σ_eq", "#dc2626", "dot", "b2", True),
            _hline(x0, x1, mu - 2 * sd, "Banda μ ± 2·σ_eq", "#dc2626", "dot", "b2", False),
        ]
        title += ", μ y bandas estacionarias"
    layout = _layout(title, result.is_synthetic, y_title=units)
    return {"data": traces, "layout": _with_segments(layout, result, end)}


def _trade_markers(result: RunResult, end: date | None) -> list[dict[str, Any]]:
    entries_x, entries_y, entries_text, entries_symbol = [], [], [], []
    exits_x, exits_y, exits_text = [], [], []
    for segment, bt in _backtests(result):
        for t in bt.trades:
            if end is None or t.entry_signal_date <= end:
                entries_x.append(t.entry_signal_date)
                entries_y.append(t.entry_z)
                entries_symbol.append("triangle-up" if t.side == Side.LONG else "triangle-down")
                entries_text.append(
                    f"{SEGMENT_LABELS[segment]}, operación {t.trade_id}: entrada "
                    f"({SIDE_LABELS[t.side].lower()}), se ejecuta el {t.entry_date.isoformat()}"
                )
            if t.exit_signal_date is not None and t.exit_z is not None:
                if end is None or t.exit_signal_date <= end:
                    reason = EXIT_LABELS.get(t.exit_reason, "") if t.exit_reason else ""
                    executed = t.exit_date.isoformat() if t.exit_date else NO_VALUE
                    exits_x.append(t.exit_signal_date)
                    exits_y.append(t.exit_z)
                    exits_text.append(
                        f"{SEGMENT_LABELS[segment]}, operación {t.trade_id}: salida "
                        f"({reason.lower()}), se ejecuta el {executed}"
                    )
    markers = []
    if entries_x:
        markers.append(
            {
                "type": "scatter",
                "mode": "markers",
                "name": "Señal de entrada (▲ largo, ▼ corto)",
                "x": entries_x,
                "y": entries_y,
                "text": entries_text,
                "marker": {"symbol": entries_symbol, "size": 10, "color": "#b91c1c"},
                "hovertemplate": "%{text}<br>z = %{y:,.2f}<extra></extra>",
            }
        )
    if exits_x:
        markers.append(
            {
                "type": "scatter",
                "mode": "markers",
                "name": "Señal de salida",
                "x": exits_x,
                "y": exits_y,
                "text": exits_text,
                "marker": {"symbol": "x", "size": 9, "color": "#065f46"},
                "hovertemplate": "%{text}<br>z = %{y:,.2f}<extra></extra>",
            }
        )
    return markers


def _z_figure(result: RunResult, end: date | None) -> dict[str, Any] | None:
    an = result.analysis
    if not _ou_valid(an.ou):
        return None
    z = _trim(an.zscore, end)
    if z is None or z.empty:
        return None
    dates = _dates(z.index)
    params = result.config.strategy
    traces: list[dict[str, Any]] = [
        {
            "type": "scatter",
            "mode": "lines",
            "name": "z (μ y σ_eq fijos de formación)",
            "x": dates,
            "y": z.to_numpy(dtype=float),
            "line": {"color": "#111827", "width": 1.1},
            "hovertemplate": "z: %{y:,.2f}<extra></extra>",
        }
    ]
    if params.zscore_mode == "movil":
        for segment, bt in _backtests(result):
            traces.append(
                {
                    "type": "scatter",
                    "mode": "lines",
                    "name": "z móvil usado por el backtest",
                    "legendgroup": "zmovil",
                    "showlegend": segment == _backtests(result)[0][0],
                    "x": _dates(bt.daily["date"]),
                    "y": bt.daily["z"].to_numpy(dtype=float),
                    "line": {"color": "#a16207", "width": 1},
                    "hovertemplate": "z móvil: %{y:,.2f}<extra></extra>",
                }
            )
    recalibrated = _export.recalibrated_backtests(result)
    for segment, bt in recalibrated:  # solo con β recalibrado (validación y prueba)
        traces.append(
            {
                "type": "scatter",
                "mode": "lines",
                "name": "z por tramos usado por el backtest (β recalibrado)",
                "legendgroup": "ztramos",
                "showlegend": segment == recalibrated[0][0],
                "x": _dates(bt.daily["date"]),
                "y": bt.daily["z"].to_numpy(dtype=float),
                "line": {"color": "#0f766e", "width": 1, "dash": "dot"},
                "hovertemplate": "z por tramos: %{y:,.2f}<extra></extra>",
            }
        )
    x0, x1 = dates[0], dates[-1]
    for value, name, color, dash, group in (
        (params.entry_z, "Entrada", "#dc2626", "dash", "entrada"),
        (params.exit_z, "Salida", "#16a34a", "dot", "salida"),
        (params.stop_z, "Stop en z", "#7f1d1d", "dashdot", "stop"),
    ):
        label = f"{name} ±{fmt_plain(value)}"
        traces.append(_hline(x0, x1, value, label, color, dash, group, True))
        traces.append(_hline(x0, x1, -value, label, color, dash, group, False))
    traces += _trade_markers(result, end)
    layout = _layout(
        "z-score con umbrales y señales de entrada y salida", result.is_synthetic, y_title="z"
    )
    return {"data": traces, "layout": _with_segments(layout, result, end)}


def _equity_figure(result: RunResult, currency: str) -> dict[str, Any] | None:
    backtests = _backtests(result)
    if not backtests:
        return None
    traces = []
    for segment, bt in backtests:
        traces.append(
            {
                "type": "scatter",
                "mode": "lines",
                "name": SEGMENT_LABELS[segment],
                "x": _dates(bt.daily["date"]),
                "y": bt.daily["equity"].to_numpy(dtype=float),
                "line": {"color": SEGMENT_COLORS[segment], "width": 1.5},
                "hovertemplate": (
                    f"{SEGMENT_LABELS[segment]}: %{{y:,.2f}} {_esc(currency)}<extra></extra>"
                ),
            }
        )
    layout = _layout(
        "Curva de capital neta (cada segmento empieza con el capital inicial)",
        result.is_synthetic,
        y_title=f"Capital ({currency})" if currency else "Capital",
    )
    return {"data": traces, "layout": layout}


def _drawdown_figure(result: RunResult) -> dict[str, Any] | None:
    backtests = _backtests(result)
    if not backtests:
        return None
    traces = []
    for segment, bt in backtests:
        equity = bt.daily["equity"].astype(float)
        peak = equity.cummax()
        drawdown = (equity / peak - 1.0).where(peak > 0)
        traces.append(
            {
                "type": "scatter",
                "mode": "lines",
                "name": SEGMENT_LABELS[segment],
                "x": _dates(bt.daily["date"]),
                "y": drawdown.to_numpy(dtype=float),
                "fill": "tozeroy",
                "line": {"color": SEGMENT_COLORS[segment], "width": 1},
                "hovertemplate": f"{SEGMENT_LABELS[segment]}: %{{y:,.2%}}<extra></extra>",
            }
        )
    layout = _layout(
        "Drawdown: caída del capital desde su máximo previo", result.is_synthetic, height=300
    )
    layout["yaxis"]["tickformat"] = ",.1%"
    return {"data": traces, "layout": layout}


def _histogram_figure(result: RunResult, currency: str) -> dict[str, Any] | None:
    traces = []
    for segment, bt in _backtests(result):
        closed = [t.net_pnl for t in bt.trades if not t.open_at_end]
        if not closed:
            continue
        traces.append(
            {
                "type": "histogram",
                "name": SEGMENT_LABELS[segment],
                "x": closed,
                # Mismos intervalos para todos los segmentos (comparables al superponerse).
                "bingroup": "pnl",
                "opacity": 0.65,
                "marker": {"color": SEGMENT_COLORS[segment]},
                "hovertemplate": (
                    f"{SEGMENT_LABELS[segment]}: %{{y}} operaciones entre %{{x}}<extra></extra>"
                ),
            }
        )
    if not traces:
        return None
    layout = _layout(
        "Resultado neto por operación cerrada",
        result.is_synthetic,
        y_title="Operaciones",
        x_date=False,
        height=320,
    )
    layout["barmode"] = "overlay"
    layout["xaxis"]["title"] = {"text": f"PnL neto ({currency})" if currency else "PnL neto"}
    layout["xaxis"]["zeroline"] = True
    return {"data": traces, "layout": layout}


def _chart_div(chart_id: str, figures: dict[str, Any], caption: str = "") -> str:
    if chart_id not in figures:
        return ""
    cap = f"<figcaption>{_esc(caption)}</figcaption>" if caption else ""
    return f'<figure class="grafico"><div id="{chart_id}" class="lienzo"></div>{cap}</figure>'


# --------------------------------------------------------------------------- secciones


def _header(result: RunResult) -> str:
    an = result.analysis
    synthetic = result.is_synthetic
    badge = '<span class="sello-sintetico">SINTÉTICO</span> ' if synthetic else ""
    kind = (
        "Datos SINTÉTICOS generados por el laboratorio: no son precios históricos."
        if synthetic
        else "Datos históricos (ver la fuente de cada serie)."
    )
    return (
        "<header>"
        f"<p class='marca'>Laboratorio de Reversión a la Media</p>"
        f"<h1>{badge}Informe del par {_esc(an.symbol_a)} / {_esc(an.symbol_b)}</h1>"
        f"<p class='subtitulo'>{_esc(kind)} Tipo de datos: <strong>"
        f"{_esc(result.data_origin.value)}</strong>.</p>"
        f'<div class="caja aviso" role="note"><strong>Aviso:</strong> {_esc(DISCLAIMER)}</div>'
        "</header>"
    )


def _status_class(status: PairStatus) -> str:
    if status == PairStatus.EVIDENCE:
        return "estado-ok"
    if status == PairStatus.INSUFFICIENT_DATA:
        return "estado-bloqueado"
    return "estado-alerta"


def _summary_section(result: RunResult) -> str:
    an = result.analysis
    parts = [
        f'<p class="estado {_status_class(an.status)}" id="estado-par">'
        f"{_esc(STATUS_LABELS[an.status])}</p>"
    ]
    if an.causes:
        title = "Causa del estado" if len(an.causes) == 1 else "Causas del estado"
        parts.append(f"<h3>{title}</h3>")
        parts.append(_list(c.message for c in an.causes))
    parts.append(
        _box(
            "El estado describe la evidencia estadística en la ventana de formación evaluada. "
            "Incluso con evidencia, nada garantiza que la relación se mantenga fuera de la "
            "muestra: el valor del análisis está en ver cuándo NO aplica y por qué."
        )
    )
    parts.append('<h3 id="por-que-se-descarto">¿Por qué se descartó este par?</h3>')
    if an.discard_reasons:
        parts.append(_list((c.message for c in an.discard_reasons), cls="descartes"))
    else:
        parts.append(
            "<p>Ninguna razón de descarte adicional en esta configuración. Revisa igualmente "
            "las causas del estado, la estabilidad por ventanas y el tamaño de la muestra.</p>"
        )
    if an.illustrative_banner:
        parts.append(_box(an.illustrative_banner, "ilustrativo"))
    if not an.strategy_allowed:
        parts.append(_box(_blocked_reason(an), "bloqueo"))
    return _section("resumen", "Resumen del par", "".join(parts))


def _blocked_reason(an: PairAnalysis) -> str:
    if an.status == PairStatus.INSUFFICIENT_DATA:
        reasons = [c.message for c in an.causes]
    else:
        reasons = [d.message for d in an.discard_reasons if d.code in STRATEGY_BLOCKING_CODES]
    return " ".join(
        ["La simulación de la estrategia está bloqueada para este par.", *reasons]
    ).strip()


def _series_section(result: RunResult, figures: dict[str, Any], end: date | None) -> str:
    an = result.analysis
    cards = []
    exec_of = {"a": an.exec_symbol_a, "b": an.exec_symbol_b}
    for role, label in (("a", "Serie A"), ("b", "Serie B")):
        series = result.series.get(role)
        if series is None:
            continue
        m, asset = series.meta, series.meta.asset
        exec_series = result.series.get(f"exec_{role}")
        if exec_series is not None:
            executable = (
                f"{_esc(exec_series.symbol)} — {_esc(exec_series.meta.asset.name)} (proxy "
                "elegido explícitamente)"
            )
        elif exec_of[role]:
            executable = _esc(exec_of[role])
        elif not asset.executable:
            proxy = f" (sugerido: {asset.suggested_proxy})" if asset.suggested_proxy else ""
            executable = _esc(f"Ninguno: hace falta elegir un proxy ejecutable{proxy}")
        else:
            executable = f"{_esc(asset.symbol)} (la propia serie)"
        coverage = (
            f"{fmt_date(m.coverage_start)} a {fmt_date(m.coverage_end)}, "
            f"{fmt_int(m.n_obs)} observaciones"
        )
        rows = [
            ("Nombre económico", _esc(asset.name)),
            ("Símbolo de la serie analizada", f"<code>{_esc(asset.symbol)}</code>"),
            ("Instrumento ejecutable para simular", executable),
            ("Moneda", _esc(asset.currency or "desconocida")),
            ("Tipo de precio", _esc(PRICE_TYPE_LABELS[m.price_type])),
            ("Proveedor", _esc(PROVIDER_LABELS.get(asset.provider, asset.provider))),
            ("Cobertura", _esc(coverage)),
            ("Fecha de descarga o lectura", _esc(fmt_datetime(m.retrieved_at))),
            ("Clase de activo", _esc(asset.asset_class.value)),
            (
                "Tipo de datos",
                '<strong class="sintetico-texto">SINTÉTICO</strong>'
                if asset.origin == DataOrigin.SYNTHETIC
                else "HISTÓRICO",
            ),
            ("Instantánea de la caché", f"<code>{_esc(m.snapshot_id or 'sin instantánea')}</code>"),
        ]
        if m.seed is not None:
            rows.append(("Semilla", _esc(m.seed)))
        if m.source_note:
            rows.append(("Nota de la fuente", _esc(m.source_note)))
        cards.append(
            f'<div class="tarjeta"><h3>{_esc(label)}: {_esc(asset.symbol)}</h3>'
            f"{_kv_table(rows)}</div>"
        )
    for role in ("exec_a", "exec_b"):
        series = result.series.get(role)
        if series is None:
            continue
        m, asset = series.meta, series.meta.asset
        rows = [
            ("Nombre económico", _esc(asset.name)),
            ("Moneda", _esc(asset.currency or "desconocida")),
            ("Tipo de precio", _esc(PRICE_TYPE_LABELS[m.price_type])),
            ("Proveedor", _esc(PROVIDER_LABELS.get(asset.provider, asset.provider))),
            (
                "Cobertura",
                _esc(
                    f"{fmt_date(m.coverage_start)} a {fmt_date(m.coverage_end)}, "
                    f"{fmt_int(m.n_obs)} observaciones"
                ),
            ),
            ("Fecha de descarga o lectura", _esc(fmt_datetime(m.retrieved_at))),
            ("Instantánea de la caché", f"<code>{_esc(m.snapshot_id or 'sin instantánea')}</code>"),
        ]
        which = "A" if role == "exec_a" else "B"
        cards.append(
            f'<div class="tarjeta"><h3>Instrumento ejecutable de {which}: '
            f"{_esc(asset.symbol)}</h3>{_kv_table(rows)}</div>"
        )
    body = f'<div class="tarjetas">{"".join(cards)}</div>'
    body += _chart_div(
        "grafico-precios",
        figures,
        "Cada serie dividida por su primer precio común y multiplicada por 100. Las bandas de "
        "color marcan los segmentos de la muestra.",
    )
    return _section("series", "Series analizadas", body)


def _validation_section(result: RunResult) -> str:
    rep = result.analysis.validation
    rows = [
        ("Resumen", _esc(rep.status_message or NO_VALUE)),
        (
            "Calendario",
            _esc(CALENDAR_LABELS.get(rep.calendar, NO_VALUE) if rep.calendar else NO_VALUE),
        ),
        ("Observaciones comunes", _esc(fmt_int(rep.n_aligned))),
        ("Observaciones de formación (estimadas)", _esc(fmt_int(rep.n_train_estimate))),
        ("Mínimo exigido en formación", _esc(fmt_int(rep.min_train_obs))),
        ("Fechas solo en A (excluidas)", _esc(fmt_int(rep.only_in_a))),
        ("Fechas solo en B (excluidas)", _esc(fmt_int(rep.only_in_b))),
        ("Análisis bloqueado por los datos", _esc(_bool(rep.blocked))),
    ]
    body = _kv_table(rows, table_id="resumen-validacion")
    body += (
        "<p>Las fechas sin negociación nunca se rellenan: el análisis usa solo la intersección "
        "de fechas con precio en ambas series.</p>"
    )
    issues = list(rep.issues)
    if issues:
        body += "<h3>Incidencias</h3>"
        body += _table(
            ["Gravedad", "Serie", "Detalle"],
            (
                [
                    _esc(SEVERITY_LABELS.get(i.severity, str(i.severity))),
                    _esc(i.symbol or "par"),
                    _esc(i.message),
                ]
                for i in issues
            ),
        )
    else:
        body += "<p>Sin incidencias en los datos.</p>"
    return _section("validacion", "Validación de los datos", body)


def _segments_section(result: RunResult) -> str:
    body = _list(line.lstrip("- ") for line in _export.segment_lines(result))
    contamination = _export.contamination_lines(result)
    body += _box(contamination[0], "nota prueba")
    body += f'<p class="pequeno">{_esc(contamination[1].strip())}</p>'
    body += (
        "<p>Formación: selección, α, β y OU. Validación: ajuste de umbrales. Prueba: se evalúa "
        "una sola vez, con la configuración congelada y solo dentro de un estudio; si después se "
        "cambian umbrales, queda marcada como «prueba contaminada».</p>"
    )
    return _section("segmentos", "Segmentos de la muestra", body)


def _unit_root_row(symbol: str, test: UnitRootTest) -> list[str]:
    serie = "Log-precios" if test.series == "niveles" else "Primeras diferencias"
    if test.test == "ADF":
        h0 = "raíz unitaria (no estacionaria)"
        verdict = "rechaza: parece estacionaria" if test.rejects_null else "no rechaza"
    else:
        h0 = "estacionaria"
        verdict = "rechaza: no parece estacionaria" if test.rejects_null else "no rechaza"
    crit = ", ".join(f"{k}: {fmt_number(v, 3)}" for k, v in test.critical_values.items())
    return [
        _esc(symbol),
        _esc(test.test),
        _esc(serie),
        _esc(h0),
        _esc(fmt_number(test.statistic, 4)),
        _esc(format_pvalue(test)),
        _esc(fmt_int(test.lags)),
        _esc(crit),
        _esc(verdict),
    ]


def _integration_section(result: RunResult) -> str:
    an = result.analysis
    if not an.integration:
        return _section(
            "integracion",
            "Integración de cada serie (ADF y KPSS)",
            "<p>No se calculó: el análisis se detuvo antes (ver el estado y sus causas).</p>",
        )
    body = (
        "<p><strong>Intuición:</strong> buscamos series que deambulan sin volver a un nivel fijo "
        "(I(1)) pero cuyos cambios diarios sí son estables. <strong>Pruebas:</strong> ADF "
        "(hipótesis nula: raíz unitaria) y KPSS (hipótesis nula: estacionariedad), con constante, "
        "rezagos por AIC, sobre log-precios y primeras diferencias de la formación.</p>"
    )
    rows = []
    for symbol, res in an.integration.items():
        for test in (res.level_adf, res.level_kpss, res.diff_adf, res.diff_kpss):
            rows.append(_unit_root_row(symbol, test))
    body += _table(
        [
            "Serie",
            "Prueba",
            "Sobre",
            "Hipótesis nula",
            "Estadístico",
            "p-value",
            "Rezagos",
            "Valores críticos",
            "Resultado",
        ],
        rows,
    )
    body += "<ul>"
    for symbol, res in an.integration.items():
        body += (
            f"<li><strong>{_esc(symbol)}: {_esc(INTEGRATION_LABELS[res.classification])}.</strong>"
            f" {_esc(res.explanation)}</li>"
        )
    body += "</ul>"
    return _section("integracion", "Integración de cada serie (ADF y KPSS)", body)


def _cointegration_section(result: RunResult, figures: dict[str, Any]) -> str:
    an = result.analysis
    if not an.eg:
        return _section(
            "cointegracion",
            "Cointegración (Engle–Granger)",
            "<p>No se calculó: el análisis se detuvo antes (ver el estado y sus causas).</p>",
        )
    body = (
        "<p><strong>Intuición:</strong> dos precios están cointegrados si una combinación de ellos "
        "(el spread) vuelve a su nivel aunque cada precio por separado deambule. "
        "<strong>Fórmula:</strong> se estima por MCO y = α + β·x + residuo en la formación y se "
        "prueba si el residuo tiene raíz unitaria (statsmodels <code>coint</code>, con constante, "
        "rezagos por AIC y p-values de MacKinnon para residuos estimados; nunca el p-value de un "
        "ADF ordinario). Se prueban las dos direcciones.</p>"
    )
    rows = []
    for direction in DIRECTION_ORDER:
        eg = an.eg.get(direction)
        if eg is None:
            continue
        crit = ", ".join(f"{k}: {fmt_number(v, 3)}" for k, v in eg.critical_values.items())
        chosen = direction == an.chosen_direction
        rows.append(
            [
                _esc(f"{eg.dependent} sobre {eg.independent}")
                + (" <strong>(elegida)</strong>" if chosen else ""),
                _esc(fmt_number(eg.statistic, 4)),
                _esc(fmt_p(eg.pvalue)),
                _esc(fmt_p(an.eg_p_adjusted.get(direction))),
                _esc(crit),
                _esc(fmt_int(eg.nobs)),
                _esc(fmt_int(eg.lags)),
                _esc(fmt_number(eg.beta_ols, 4)),
            ]
        )
    body += _table(
        [
            "Dirección (dependiente sobre independiente)",
            "Estadístico",
            "p-value",
            "p-value ajustado (FDR)",
            "Valores críticos",
            "Observaciones",
            "Rezagos",
            "β (MCO)",
        ],
        rows,
        cls="tabla-eg",
    )
    for eg in an.eg.values():
        if eg.warning:
            body += _box(eg.warning, "alerta")
    dec = an.eg_decision
    if dec is not None:
        method = FDR_METHOD_LABELS.get(dec.fdr_method, dec.fdr_method)
        how = (
            "automática (la de menor p-value)"
            if dec.direction_was_auto
            else "fijada por el usuario"
        )
        body += _kv_table(
            [
                ("Dirección elegida", _esc(f"{DIRECTION_TEXT[dec.direction]} ({how})")),
                ("Nivel α", _esc(fmt_plain(dec.alpha_level))),
                ("Corrección por pruebas múltiples", _esc(f"{method}, {dec.family_size} pruebas")),
                ("Decisión", _esc(dec.message)),
            ],
            table_id="decision-eg",
        )
    body += _box(
        "Por qué se ajusta el p-value: "
        + FDR_EXPLANATION
        + " Aquí la familia son las direcciones probadas; el p-value original y el ajustado se "
        "muestran lado a lado."
    )
    st = an.stability
    if st is not None:
        body += "<h3>Estabilidad entre ventanas</h3>"
        frac = fmt_pct(st.frac_fail, 0) if st.frac_fail is not None else NO_VALUE
        body += _kv_table(
            [
                (
                    "Ventana / paso",
                    _esc(f"{fmt_int(st.window)} / {fmt_int(st.step)} observaciones"),
                ),
                ("Ventanas", _esc(fmt_int(len(st.windows)))),
                ("Ventanas con p-value por encima de α", _esc(frac)),
                ("Máximo tolerado", _esc(fmt_pct(st.max_fail_frac, 0))),
                ("β cambia de signo entre ventanas", _esc(_bool(st.beta_sign_change))),
                ("Resultado inestable", _esc(_bool(st.unstable))),
            ],
            table_id="estabilidad-eg",
        )
        if st.reasons:
            body += _list(st.reasons)
        body += _chart_div(
            "grafico-estabilidad",
            figures,
            "p-values sin ajustar por ventana (dentro de la formación) y β estimado en cada una.",
        )
    return _section("cointegracion", "Cointegración (Engle–Granger)", body)


def _spread_section(result: RunResult, figures: dict[str, Any]) -> str:
    an = result.analysis
    hedge = an.hedge
    if hedge is None:
        return _section(
            "spread",
            "Spread: α y β",
            "<p>No se construyó el spread: el análisis se detuvo antes (ver el estado y sus "
            "causas).</p>",
        )
    kind = "logarítmico" if hedge.spread_type.value == "log" else "en precios"
    formula = (
        f"X_t = log({hedge.dependent}) − α − β · log({hedge.independent})"
        if hedge.spread_type.value == "log"
        else f"X_t = {hedge.dependent} − α − β · {hedge.independent}"
    )
    body = (
        "<p><strong>Intuición:</strong> el spread es la parte de un precio que el otro no "
        "explica; si los precios están cointegrados, debería oscilar alrededor de un nivel. "
        f"<strong>Fórmula:</strong> <code>{_esc(formula)}</code>, con α y β estimados por MCO "
        "SOLO con la formación y fijos en validación y prueba.</p>"
    )
    body += _kv_table(
        [
            ("Tipo de spread", _esc(kind)),
            ("Variable dependiente", _esc(hedge.dependent)),
            ("Variable independiente", _esc(hedge.independent)),
            ("α", _esc(f"{fmt_sig(hedge.alpha, 6)} (error estándar {fmt_sig(hedge.alpha_se, 3)})")),
            ("β", _esc(f"{fmt_sig(hedge.beta, 6)} (error estándar {fmt_sig(hedge.beta_se, 3)})")),
            ("R²", _esc(fmt_number(hedge.r_squared, 4))),
            ("Método", _esc(hedge.method)),
            (
                "Periodo de estimación",
                _esc(
                    f"{fmt_date(hedge.estimation_start)} a {fmt_date(hedge.estimation_end)} "
                    f"({fmt_int(hedge.nobs)} observaciones)"
                ),
            ),
            ("Unidades del spread", _esc(hedge.units)),
            ("Interpretación", _esc(hedge.interpretation)),
        ],
        table_id="hedge-ratio",
    )
    for warning in hedge.warnings:
        body += _box(warning)
    if hedge.beta < 0:
        body += _box(
            "β es negativo: las dos piernas van en la misma dirección (ambas largas o ambas "
            "cortas). El dimensionamiento y el PnL lo tienen en cuenta.",
            "alerta",
        )
    caption = (
        "Spread con μ (referencia estadística del modelo) y bandas estacionarias ±1 y ±2 σ_eq."
        if _ou_valid(an.ou)
        else "Spread sin bandas: el ajuste OU no es válido, así que no hay μ ni σ_eq que mostrar."
    )
    body += _chart_div("grafico-spread", figures, caption)
    return _section("spread", "Spread: α y β", body)


def _ou_section(result: RunResult) -> str:
    an = result.analysis
    ou = an.ou
    title = "Modelo Ornstein–Uhlenbeck (OU)"
    if ou is None:
        return _section(
            "ou",
            title,
            "<p>No se ajustó el OU: el análisis se detuvo antes (ver el estado y sus causas).</p>",
        )
    calendar = an.calendar or CalendarType.EXCHANGE
    time_unit = ou.time_unit or time_unit_label(calendar)
    units = an.hedge.units if an.hedge is not None else "unidades del spread"
    body = (
        "<p><strong>Intuición:</strong> un spread con reversión a la media se comporta como un "
        "muelle: cuanto más se aleja de su referencia μ, más fuerte es el tirón de vuelta. λ mide "
        "la fuerza del tirón y la vida media es el tiempo en que la desviación ESPERADA (en "
        "promedio) respecto de μ se reduce a la mitad; cada trayectoria concreta puede tardar más "
        "o menos, porque el ruido la empuja. <strong>Fórmula:</strong> <code>dX_t = λ(μ − X_t) dt + σ dW_t</code>; con "
        "Δt = 1 se estima el AR(1) exacto <code>X_{t+1} = a + b·X_t + ε</code> y, si 0 &lt; b "
        "&lt; 1, <code>λ = −ln(b)</code>, <code>μ = a/(1 − b)</code>, "
        "<code>σ_eq = σ/√(2λ)</code> y <code>vida media = ln 2/λ</code>.</p>"
    )
    if not _ou_valid(ou):
        body += _box(
            f"{NOT_OU_MESSAGE}. No se muestran λ, μ, σ, σ_eq, la vida media ni las bandas, y la "
            "estrategia queda bloqueada.",
            "bloqueo ou-no-valido",
        )
        body += f"<p>{_esc(ou.message)}</p>"
        rows = [
            ("Coeficiente b del AR(1)", _esc(fmt_sig(ou.b, 5))),
            ("Transiciones usadas", _esc(fmt_int(ou.nobs))),
        ]
        if ou.df_stat is not None:
            rows.append(
                (
                    "Prueba ADF sobre el spread",
                    _esc(
                        f"estadístico {fmt_number(ou.df_stat, 4)}, p-value {fmt_p(ou.df_pvalue)}"
                        f", rezagos {fmt_int(ou.df_lags)}"
                    ),
                )
            )
        body += _kv_table(rows, table_id="ajuste-ou-no-valido")
        return _section("ou", title, body)

    assert ou.lam is not None and ou.half_life is not None and ou.b is not None
    plural = _plural(time_unit)
    rows = [
        ("λ (velocidad de reversión)", _esc(f"{fmt_sig(ou.lam, 4)} por {time_unit}")),
        (
            "μ (referencia estadística del modelo)",
            _esc(f"{fmt_sig(ou.mu, 4)} {units} (error estándar {fmt_sig(ou.mu_se, 3)})"),
        ),
        (
            "σ (volatilidad instantánea)",
            _esc(f"{fmt_sig(ou.sigma, 4)} {units} por raíz de {time_unit}"),
        ),
        ("σ_eq (desviación estacionaria)", _esc(f"{fmt_sig(ou.sigma_eq, 4)} {units}")),
        ("Vida media", _esc(f"{fmt_number(ou.half_life, 1)} {plural}")),
        ("Coeficiente b del AR(1)", _esc(fmt_sig(ou.b, 5))),
        ("Transiciones usadas", _esc(fmt_int(ou.nobs))),
    ]
    if ou.df_stat is not None:
        rows.append(
            (
                "Prueba ADF sobre el spread",
                _esc(
                    f"estadístico {fmt_number(ou.df_stat, 4)}, p-value {fmt_p(ou.df_pvalue)}, "
                    f"rezagos {fmt_int(ou.df_lags)}"
                ),
            )
        )
    body += _kv_table(rows, table_id="parametros-ou")
    body += (
        "<p><strong>Ejemplo numérico:</strong> con b = "
        f"{_esc(fmt_sig(ou.b, 5))}, λ = −ln(b) = {_esc(fmt_sig(ou.lam, 4))} y la vida media es "
        f"0,6931 / {_esc(fmt_sig(ou.lam, 4))} ≈ {_esc(fmt_number(ou.half_life, 1))} "
        f"{_esc(plural)}. Si hoy el spread estuviera 2·σ_eq por encima de μ, al cabo de una vida "
        "media se esperaría, en promedio, a 1·σ_eq (la mitad de la desviación); esto describe "
        "la muestra de formación, no promete nada fuera de ella.</p>"
    )
    body += f"<p>{_esc(ou.message)}</p>"
    for warning in ou.warnings:
        body += _box(warning, "alerta")
    body += _box(MU_REFERENCE_NOTE)
    body += _box(BANDS_VS_INTERVALS_NOTE + " " + PARAMETER_UNCERTAINTY_NOTE)
    if an.forecasts:
        body += "<h3>Pronóstico condicional desde el último dato de formación</h3>"
        body += _table(
            ["Horizonte", "Media esperada", "Desviación", "Intervalo"],
            (
                [
                    _esc(f"{fmt_int(fc.horizon)} {plural if fc.horizon != 1 else time_unit}"),
                    _esc(fmt_sig(fc.mean, 4)),
                    _esc(fmt_sig(fc.std, 4)),
                    _esc(
                        f"{fmt_pct(fc.level, 0)}: {fmt_sig(fc.lower, 4)} a {fmt_sig(fc.upper, 4)}"
                    ),
                ]
                for fc in an.forecasts
            ),
        )
    res = an.residuals
    if res is not None:
        body += "<h3>Diagnóstico de los residuos del AR(1)</h3>"
        body += _table(
            ["Rezago de Ljung–Box", "Estadístico", "p-value"],
            (
                [_esc(fmt_int(lb.lag)), _esc(fmt_number(lb.statistic, 3)), _esc(fmt_p(lb.pvalue))]
                for lb in res.ljung_box
            ),
        )
        body += f"<p>{_esc(res.message)}</p>"
    ous = an.ou_stability
    if ous is not None:
        body += "<h3>Estabilidad de λ, μ y σ por ventanas</h3>"
        body += f"<p>{_esc(ous.message)}</p>"
    return _section("ou", title, body)


def _metric_value(metrics: Any, field: str, kind: str, currency: str) -> str:
    value = getattr(metrics, field)
    if kind == "dinero":
        return _esc(_money(value, currency))
    if kind == "porcentaje":
        if value is None and field == "costs_pct_of_gross":
            return "no aplica (PnL bruto ≤ 0)"
        return _esc(fmt_pct(value))
    if kind == "entero":
        return _esc(fmt_int(value))
    if kind == "observaciones":
        if value is None:
            return NO_VALUE
        number = fmt_int(value) if isinstance(value, int) else fmt_number(value, 1)
        return _esc(f"{number} obs.")
    if kind == "factor":
        return "no definido (sin pérdidas)" if value is None else _esc(fmt_number(value, 2))
    if kind == "veces":
        return _esc(f"{fmt_number(value, 2)}×" if value is not None else NO_VALUE)
    if kind == "sharpe":
        number = "no definido" if value is None else fmt_number(value, 2)
        return f'{_esc(number)} <span class="convencion">({_esc(metrics.sharpe_convention)})</span>'
    return _esc(value)


def _metrics_table(backtests: list[tuple[Segment, BacktestResult]], currency: str) -> str:
    header = ["Métrica", *[_esc(SEGMENT_LABELS[s]) for s, _ in backtests], "Qué mide"]
    rows = []
    for field, label, kind in METRIC_ROWS:
        rows.append(
            [
                _esc(label),
                *[_metric_value(bt.metrics, field, kind, currency) for _, bt in backtests],
                f'<span class="ayuda">{_esc(METRIC_HELP.get(field, ""))}</span>',
            ]
        )
    for key in COST_TYPE_KEYS.values():
        label = COST_LABELS.get(key, key)
        rows.append(
            [
                _esc(f"Coste: {label.lower()}"),
                *[_esc(_money(bt.metrics.costs_by_type.get(key), currency)) for _, bt in backtests],
                f'<span class="ayuda">{_esc(METRIC_HELP["costs_by_type"])}</span>',
            ]
        )
    return _table(header, rows, cls="tabla-metricas")


def _trades_table(bt: BacktestResult, currency: str) -> str:
    if not bt.trades:
        return "<p>Sin operaciones en este segmento.</p>"
    rows = []
    for t in bt.trades:
        reason = EXIT_LABELS.get(t.exit_reason, NO_VALUE) if t.exit_reason else NO_VALUE
        rows.append(
            [
                _esc(fmt_int(t.trade_id)),
                _esc(SIDE_LABELS[t.side]),
                _esc(f"{fmt_date(t.entry_signal_date)} → {fmt_date(t.entry_date)}"),
                _esc(fmt_number(t.entry_z, 2)),
                _esc(
                    f"{fmt_date(t.exit_signal_date)} → {fmt_date(t.exit_date)}"
                    if t.exit_date
                    else "abierta al final"
                ),
                _esc(fmt_number(t.exit_z, 2)),
                _esc(reason),
                _esc(fmt_int(t.bars_held)),
                _esc(_money(t.gross_pnl, currency)),
                _esc(_money(t.total_costs, currency)),
                _esc(_money(t.net_pnl, currency)),
            ]
        )
    return _table(
        [
            "N.º",
            "Lado",
            "Entrada (señal → ejecución)",
            "z entrada",
            "Salida (señal → ejecución)",
            "z salida",
            "Motivo de salida",
            "Días",
            "PnL bruto",
            "Costes",
            "PnL neto",
        ],
        rows,
        cls="tabla-operaciones",
    )


def _strategy_section(result: RunResult, figures: dict[str, Any], currency: str) -> str:
    an = result.analysis
    params = result.config.strategy
    body = (
        "<p><strong>Reglas:</strong> si z &gt; +entrada se vende el spread (corto en la pierna "
        "dependiente, largo β en la otra); si z &lt; −entrada se compra. Se sale cuando |z| vuelve "
        "a la salida, por stop (en z o monetario) o por tiempo máximo, con esta prioridad: stop "
        "monetario &gt; stop en z &gt; tiempo máximo &gt; salida normal. "
        f"Umbrales: entrada ±{_esc(fmt_plain(params.entry_z))}, salida "
        f"±{_esc(fmt_plain(params.exit_z))}, stop ±{_esc(fmt_plain(params.stop_z))}.</p>"
    )
    body += _box(EXECUTION_CONVENTION)
    if params.zscore_mode == "movil":
        body += _box(ROLLING_Z_WARNING, "alerta")
    recalibrated = _export.is_recalibrated(result)
    if recalibrated:
        body += _box(
            "Con β recalibrado (validación y prueba) hay además la salida «Recalibración de β»: "
            "si un tramo no es válido (0 < b̂ < 1 no se cumple) se cierra la posición y no se "
            "abren otras mientras dure; su prioridad está por debajo de los stops y por encima "
            "del tiempo máximo y de la salida normal. Ver la sección «Recalibración de β»."
        )
    if not an.strategy_allowed:
        body += _box(_blocked_reason(an), "bloqueo")
        return _section("estrategia", "Estrategia y backtest", body)
    if an.illustrative_banner:
        body += _box(an.illustrative_banner, "ilustrativo")
    z_caption = (
        "z = (X − μ)/σ_eq con μ y σ_eq fijos de formación. Las marcas están en la fecha de la "
        "señal; la orden se ejecuta al cierre de la observación siguiente."
    )
    if recalibrated:
        z_caption += (
            " En los segmentos con β recalibrado, el backtest usa el z por tramos (línea de "
            "puntos), con los parámetros de cada tramo: las marcas se refieren a ese z."
        )
    body += _chart_div("grafico-z", figures, z_caption)
    backtests = _backtests(result)
    for segment, message in result.segment_errors.items():
        body += _box(f"{SEGMENT_LABELS[segment]}: no se pudo simular. {message}", "alerta")
    if not backtests:
        body += "<p>No hay segmentos simulados.</p>"
        return _section("estrategia", "Estrategia y backtest", body)
    for segment, bt in backtests:
        if bt.metrics.n_trades < MIN_TRADES_WARNING:
            body += _box(
                f"{SEGMENT_LABELS[segment]}: {INSUFFICIENT_SAMPLE_WARNING} "
                f"Operaciones cerradas: {fmt_int(bt.metrics.n_trades)}.",
                "alerta muestra-insuficiente",
            )
    if Segment.TRAIN in result.backtests:
        body += _box(
            "Formación: dentro de muestra (los parámetros se estimaron con estos mismos datos); "
            "su resultado es solo ilustrativo."
        )
    body += _chart_div(
        "grafico-capital",
        figures,
        "Capital neto de costes al cierre de cada día; los segmentos se simulan por separado.",
    )
    body += _chart_div("grafico-drawdown", figures)
    body += _chart_div(
        "grafico-histograma",
        figures,
        "Distribución del PnL neto de las operaciones cerradas (las abiertas al final no se "
        "incluyen).",
    )
    body += "<h3>Métricas por segmento</h3>"
    body += _metrics_table(backtests, currency)
    body += (
        '<p class="pequeno">Las fracciones se muestran en porcentaje. El Sharpe usa los '
        "rendimientos diarios netos con tasa libre de riesgo 0; su convención va junto al "
        "número.</p>"
    )
    first = backtests[0][1]
    legs_text = (
        f"Piernas: y = {first.leg_y.symbol} (dependiente), x = {first.leg_x.symbol}; "
        f"β = {fmt_sig(first.beta, 6)}. El PnL monetario se calcula con las cantidades y los "
        "precios de cada pierna, nunca como la diferencia del spread logarítmico."
    )
    if recalibrated:
        legs_text += (
            " Ese β es el fijo de formación; en los segmentos recalibrados, β cambia por tramos "
            "y cada cambio con una posición abierta ajusta la pierna x."
        )
    body += _box(legs_text)
    for segment, bt in backtests:
        body += (
            f"<details><summary>Operaciones de {_esc(SEGMENT_LABELS[segment].lower())} "
            f"({fmt_int(len(bt.trades))})</summary>{_trades_table(bt, currency)}</details>"
        )
    return _section("estrategia", "Estrategia y backtest", body)


def _segment_rows(segments: Sequence[RecalibrationSegment], plural: str) -> list[list[str]]:
    """Filas de la tabla de tramos: μ, σ_eq, λ y la vida media SOLO si el tramo es válido."""
    rows = []
    for t in segments:
        valid = t.valid
        if valid and t.half_life is not None:
            half_life = f"{fmt_number(t.half_life, 1)} {plural}"
            if t.half_life_out_of_range:
                half_life += " (vida media del tramo fuera de rango)"
        else:
            half_life = NO_VALUE
        rows.append(
            [
                _esc(fmt_int(t.k)),
                _esc(f"{fmt_date(t.estimation_start)} a {fmt_date(t.estimation_end)}"),
                _esc(fmt_date(t.applies_from)),
                _esc(fmt_sig(t.alpha, 4)),
                _esc(fmt_sig(t.beta, 4)),
                _esc("sí" if valid else f"no: {t.reason}" if t.reason else "no"),
                _esc(fmt_sig(t.b_hat, 4)),
                _esc(fmt_p(t.adf_pvalue)),
                _esc(_bool(t.adf_rejects)),
                _esc(fmt_sig(t.mu, 4) if valid else NO_VALUE),
                _esc(fmt_sig(t.sigma_eq, 4) if valid else NO_VALUE),
                _esc(fmt_sig(t.lam, 4) if valid else NO_VALUE),
                _esc(half_life),
            ]
        )
    return rows


def _rebalance_rows(bt: BacktestResult, currency: str) -> list[list[str]]:
    rows = []
    for event in bt.events:
        if event.kind != "rebalanceo_beta":
            continue
        d = event.details
        rows.append(
            [
                _esc(fmt_int(d.get("trade_id"))),
                _esc(fmt_int(d.get("tramo"))),
                _esc(fmt_date(event.date)),
                _esc(f"{fmt_sig(d.get('beta_anterior'), 4)} → {fmt_sig(d.get('beta_nuevo'), 4)}"),
                _esc(fmt_number(d.get("delta_q_x"), 4)),
                _esc(_money(d.get("comision"), currency)),
                _esc(_money(d.get("slippage"), currency)),
            ]
        )
    return rows


def _recalibration_section(result: RunResult, currency: str) -> str:
    """Sección «Recalibración de β» (solo con β recalibrado; vacía con β fijo)."""
    recalibrated = _export.recalibrated_backtests(result)
    if not recalibrated:
        return ""
    params = _export.recalibration_params(result)
    explanation, power = _export.recalibration_texts(result)
    calendar = result.analysis.calendar or CalendarType.EXCHANGE
    plural = _plural(time_unit_label(calendar))
    body = ""
    if params is not None:
        body += (
            f"<p>Cada {_esc(fmt_int(params.every))} observaciones se vuelven a estimar α, β y el "
            f"OU del spread con las {_esc(fmt_int(params.window))} observaciones anteriores (solo "
            "datos ya conocidos: cada tramo se aplica desde el día siguiente a su estimación). "
            "La formación usa siempre el β fijo de formación; la validación y la prueba, β por "
            "tramos.</p>"
        )
    body += _box(explanation, "alerta")
    body += _box(power, "alerta")
    summary_rows = []
    for segment, bt in recalibrated:
        summary = bt.rebalancing
        assert summary is not None
        summary_rows.append(
            [
                _esc(SEGMENT_LABELS[segment]),
                _esc(_export.recalibration_segment_summary(bt, params)),
                _esc(fmt_int(summary.n_rebalances)),
                _esc(_money(summary.rebalance_commission, currency)),
                _esc(_money(summary.rebalance_slippage, currency)),
                _esc(_money(summary.rebalance_costs, currency)),
            ]
        )
    body += _table(
        [
            "Segmento",
            "Tramos",
            "Rebalanceos",
            "Comisión de los rebalanceos",
            "Slippage de los rebalanceos",
            "Coste de los rebalanceos",
        ],
        summary_rows,
        cls="tabla-recalibracion",
    )
    body += (
        '<p class="pequeno">Los costes de los rebalanceos ya están incluidos en los costes de '
        "las operaciones y en las métricas; aquí solo se desglosan.</p>"
    )
    for segment, bt in recalibrated:
        assert bt.rebalancing is not None
        label = SEGMENT_LABELS[segment].lower()
        body += (
            f"<details><summary>Tramos de {_esc(label)} "
            f"({fmt_int(len(bt.rebalancing.segments))})</summary>"
            + _table(
                [
                    "k",
                    "Ventana de estimación",
                    "Se aplica desde",
                    "α",
                    "β",
                    "Válido (0 &lt; b̂ &lt; 1)",
                    "b̂",
                    "p del ADF (informativo)",
                    "ADF rechaza",
                    "μ",
                    "σ_eq",
                    "λ",
                    "Vida media",
                ],
                _segment_rows(bt.rebalancing.segments, plural),
                cls="tabla-tramos",
            )
            + "</details>"
        )
        rebalances = _rebalance_rows(bt, currency)
        body += (
            f"<details><summary>Rebalanceos de {_esc(label)} ({fmt_int(len(rebalances))})"
            "</summary>"
            + (
                _table(
                    [
                        "Operación",
                        "Tramo",
                        "Fecha de ejecución",
                        "β anterior → nuevo",
                        "Δ cantidad x",
                        "Comisión",
                        "Slippage",
                    ],
                    rebalances,
                    cls="tabla-rebalanceos",
                )
                if rebalances
                else "<p>Sin rebalanceos en este segmento.</p>"
            )
            + "</details>"
        )
    return _section("recalibracion", "Recalibración de β", body)


def _warnings_section(result: RunResult) -> str:
    an = result.analysis
    warnings = [*an.warnings, *result.notes]  # notas de procedencia (H28, H33)
    for _, bt in _backtests(result):
        warnings += bt.warnings + bt.metrics.warnings
    warnings = list(dict.fromkeys(w for w in warnings if w))
    if not warnings:
        return ""
    return _section("avisos", "Avisos", _list(warnings))


def _param_value(value: Any) -> str:
    if value is None:
        return NO_VALUE
    if isinstance(value, bool):
        return _bool(value)
    if isinstance(value, Enum):
        return str(value.value)
    if isinstance(value, int | float):
        return fmt_plain(value)
    if isinstance(value, list | tuple):
        return ", ".join(_param_value(v) for v in value)
    if hasattr(value, "train") and hasattr(value, "validation") and hasattr(value, "test"):
        return " / ".join(fmt_pct(getattr(value, k), 0) for k in ("train", "validation", "test"))
    return str(value)


def _params_rows(model: Any, labels: dict[str, str]) -> list[tuple[str, str]]:
    rows = []
    for name in labels:
        value = getattr(model, name, None)
        if name == "direction" and value is None:
            text = "automática (la de menor p-value)"
        elif name == "fdr_method":
            text = FDR_METHOD_LABELS.get(str(value), str(value))
        elif name == "max_holding_override" and value is None:
            text = "no (se usa la vida media)"
        elif name == "spread_type" and value is not None:
            # Valor del run_config.json entre paréntesis, con su nombre en español.
            raw = _param_value(value)
            text = f"{'logarítmico' if raw == 'log' else 'en precios'} ({raw})"
        else:
            text = _param_value(value)
        rows.append((labels[name], _esc(text)))
    return rows


def _config_section(result: RunResult) -> str:
    cfg = result.config
    split = cfg.frozen_split
    body = _kv_table(
        [
            ("Hash de la configuración", f"<code>{_esc(cfg.config_hash)}</code>"),
            ("Versión del código", f"<code>{_esc(cfg.code_version or 'desconocida')}</code>"),
            ("Tipo de datos", _esc(result.data_origin.value)),
            ("Prueba incluida en esta ejecución", _esc(_bool(result.test_included))),
            ("Versión del esquema de run_config.json", _esc(cfg.schema_version)),
            (
                "Semillas",
                _esc(", ".join(f"{k}: {v}" for k, v in sorted(cfg.seeds.items())) or NO_VALUE),
            ),
            (
                "Fechas de corte congeladas",
                _esc(
                    f"formación {fmt_date(split.train_start)} a {fmt_date(split.train_end)}; "
                    f"validación {fmt_date(split.validation_start)} a "
                    f"{fmt_date(split.validation_end)}; prueba {fmt_date(split.test_start)} a "
                    f"{fmt_date(split.test_end)}"
                )
                if split is not None
                else NO_VALUE,
            ),
        ],
        table_id="identidad-configuracion",
    )
    series_rows = []
    for meta in cfg.series:
        series_rows.append(
            [
                _esc(meta.asset.symbol),
                _esc(PROVIDER_LABELS.get(meta.asset.provider, meta.asset.provider)),
                f"<code>{_esc(meta.snapshot_id or NO_VALUE)}</code>",
                _esc(fmt_datetime(meta.retrieved_at)),
            ]
        )
    if series_rows:
        body += "<h3>Datos usados</h3>"
        body += _table(
            ["Serie", "Proveedor", "Instantánea", "Fecha de descarga o lectura"], series_rows
        )
    body += "<h3>Parámetros del análisis</h3>" + _kv_table(
        _params_rows(cfg.analysis, ANALYSIS_LABELS)
    )
    strategy_rows = _params_rows(cfg.strategy, STRATEGY_LABELS)
    recal = cfg.strategy.beta_recalibration
    if recal is not None:  # con β fijo, la tabla de la fase 3 (H24)
        strategy_rows.append(
            (
                "Recalibración de β (validación y prueba)",
                _esc(
                    f"ventanas de {fmt_int(recal.window)} observaciones, cada "
                    f"{fmt_int(recal.every)}"
                ),
            )
        )
    body += "<h3>Parámetros de la estrategia</h3>" + _kv_table(strategy_rows)
    body += "<h3>Costes</h3>" + _kv_table(_params_rows(cfg.costs, COSTS_LABELS))
    body += _box(_export.price_note(result))
    body += (
        "<details><summary>run_config.json completo (cárgalo para reproducir este análisis con "
        "la misma caché)</summary>"
        f"<pre>{_esc(run_config_bytes(cfg).decode('utf-8'))}</pre></details>"
    )
    return _section("configuracion", "Configuración y reproducibilidad", body)


def _nav(sections: list[tuple[str, str]]) -> str:
    links = "".join(f'<li><a href="#{ident}">{_esc(title)}</a></li>' for ident, title in sections)
    return f'<nav aria-label="Índice del informe"><ol>{links}</ol></nav>'


def _figures(result: RunResult, end: date | None, currency: str) -> dict[str, Any]:
    builders = {
        "grafico-precios": lambda: _prices_figure(result, end),
        "grafico-estabilidad": lambda: _stability_figure(result),
        "grafico-spread": lambda: _spread_figure(result, end),
        "grafico-z": lambda: _z_figure(result, end),
        "grafico-capital": lambda: _equity_figure(result, currency),
        "grafico-drawdown": lambda: _drawdown_figure(result),
        "grafico-histograma": lambda: _histogram_figure(result, currency),
    }
    figures = {}
    for chart_id in CHART_IDS:
        figure = builders[chart_id]()
        if figure is not None:
            figures[chart_id] = figure
    return figures


def _plotly_config(result: RunResult) -> dict[str, Any]:
    base = _export.export_basename(result)
    return {
        "displaylogo": False,
        "showSendToCloud": False,
        "responsive": True,
        "typesetMath": False,
        "locale": "es",
        "locales": {"es": PLOTLY_LOCALE_ES},
        "modeBarButtonsToRemove": ["select2d", "lasso2d"],
        "toImageButtonOptions": {"filename": base},
    }


#: Script que dibuja los gráficos a partir del bloque JSON (sin datos ni texto variable).
_INIT_SCRIPT = """
(function () {
  var bloque = document.getElementById("datos-graficos");
  var aviso = document.getElementById("aviso-graficos");
  if (!bloque || typeof Plotly === "undefined") {
    if (aviso) { aviso.hidden = false; }
    return;
  }
  var datos = JSON.parse(bloque.textContent);
  Object.keys(datos.figuras).forEach(function (id) {
    var figura = datos.figuras[id];
    var lienzo = document.getElementById(id);
    if (lienzo) { Plotly.newPlot(lienzo, figura.data, figura.layout, datos.config); }
  });
})();
"""

_CSS = """
:root { --texto: #111827; --suave: #4b5563; --borde: #d1d5db; --fondo: #f9fafb;
  --ok: #166534; --alerta: #92400e; --bloqueo: #991b1b; --sint: #7c2d12; }
* { box-sizing: border-box; }
body { margin: 0; color: var(--texto); background: #ffffff; line-height: 1.5;
  font: 15px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; }
.contenido { max-width: 1120px; margin: 0 auto; padding: 16px 20px 40px; }
header h1 { margin: 4px 0 6px; font-size: 1.7rem; line-height: 1.25; }
.marca { margin: 0; color: var(--suave); font-size: 0.9rem; text-transform: uppercase;
  letter-spacing: 0.04em; }
.subtitulo { margin: 0 0 12px; color: var(--suave); }
h2 { margin: 36px 0 10px; padding-bottom: 4px; border-bottom: 2px solid var(--borde);
  font-size: 1.3rem; }
h3 { margin: 22px 0 8px; font-size: 1.05rem; }
nav ol { columns: 2; margin: 8px 0 0; padding-left: 22px; font-size: 0.95rem; }
nav a { color: #1d4ed8; }
code, pre { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.88em; }
pre { white-space: pre-wrap; word-break: break-word; background: var(--fondo);
  border: 1px solid var(--borde); padding: 10px; max-height: 480px; overflow: auto; }
table { border-collapse: collapse; width: 100%; margin: 8px 0 12px; font-size: 0.9rem; }
th, td { border: 1px solid var(--borde); padding: 5px 8px; text-align: left; vertical-align: top; }
thead th { background: #f3f4f6; }
table.ficha th { width: 34%; background: var(--fondo); font-weight: 600; }
.tabla-metricas td:not(:first-child):not(:last-child) { text-align: right; white-space: nowrap; }
.tabla-operaciones td { white-space: nowrap; }
.ayuda, .convencion, .pequeno { color: var(--suave); font-size: 0.85rem; }
.convencion { display: block; white-space: normal; text-align: right; }
.desplazable { max-width: 100%; overflow-x: auto; }
code { overflow-wrap: anywhere; }
.tarjetas { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 14px; }
.tarjeta { border: 1px solid var(--borde); border-radius: 8px; padding: 4px 12px 8px; }
.caja { border-left: 5px solid #9ca3af; background: var(--fondo); padding: 8px 12px;
  margin: 10px 0; }
.caja.aviso { border-left-color: #1d4ed8; background: #eff6ff; font-size: 1rem; }
.caja.alerta { border-left-color: #d97706; background: #fffbeb; }
.caja.bloqueo { border-left-color: var(--bloqueo); background: #fef2f2; }
.caja.ilustrativo { border-left-color: var(--bloqueo); background: #fee2e2; font-weight: 600; }
.caja.prueba { border-left-color: #7c3aed; background: #f5f3ff; }
.estado { display: inline-block; font-size: 1.15rem; font-weight: 700; padding: 6px 12px;
  border-radius: 6px; margin: 4px 0; }
.estado-ok { background: #dcfce7; color: var(--ok); }
.estado-alerta { background: #fef3c7; color: var(--alerta); }
.estado-bloqueado { background: #fee2e2; color: var(--bloqueo); }
ul.descartes li { margin-bottom: 4px; }
figure.grafico { margin: 14px 0; border: 1px solid var(--borde); border-radius: 8px;
  padding: 6px; page-break-inside: avoid; }
figure.grafico figcaption { color: var(--suave); font-size: 0.85rem; padding: 2px 6px; }
.lienzo { width: 100%; min-height: 300px; }
details { margin: 8px 0; }
summary { cursor: pointer; font-weight: 600; }
footer { margin-top: 40px; padding-top: 12px; border-top: 2px solid var(--borde);
  color: var(--suave); font-size: 0.88rem; }
.banda-sintetico { position: sticky; top: 0; z-index: 10; padding: 8px 16px; text-align: center;
  font-weight: 800; letter-spacing: 0.03em; color: #ffffff;
  background: repeating-linear-gradient(135deg, #7c2d12 0 18px, #9a3412 18px 36px); }
.sello-sintetico { display: inline-block; padding: 2px 10px; border-radius: 4px; color: #ffffff;
  background: var(--sint); font-size: 0.8em; vertical-align: middle; letter-spacing: 0.05em; }
body.sintetico { background: #fffaf5; }
body.sintetico .contenido { border-left: 6px dashed #fdba74; border-right: 6px dashed #fdba74; }
.sintetico-texto { color: var(--sint); }
@media print {
  .banda-sintetico { position: static; }
  nav { display: none; }
  details { display: block; }
}
@media (max-width: 640px) { nav ol { columns: 1; } .contenido { padding: 12px; } }
"""


def report_html(result: RunResult) -> str:
    """Informe HTML autocontenido y determinista de ``result`` (ver el contrato del módulo)."""
    an = result.analysis
    synthetic = result.is_synthetic
    end = _chart_end(an, result.test_included)
    currency = _currency(result)
    figures = _figures(result, end, currency)

    sections = [
        ("resumen", "Resumen del par", _summary_section(result)),
        ("series", "Series analizadas", _series_section(result, figures, end)),
        ("validacion", "Validación de los datos", _validation_section(result)),
        ("segmentos", "Segmentos de la muestra", _segments_section(result)),
        ("integracion", "Integración (ADF y KPSS)", _integration_section(result)),
        ("cointegracion", "Cointegración (Engle–Granger)", _cointegration_section(result, figures)),
        ("spread", "Spread: α y β", _spread_section(result, figures)),
        ("ou", "Modelo Ornstein–Uhlenbeck", _ou_section(result)),
        ("estrategia", "Estrategia y backtest", _strategy_section(result, figures, currency)),
        ("recalibracion", "Recalibración de β", _recalibration_section(result, currency)),
        ("avisos", "Avisos", _warnings_section(result)),
        ("configuracion", "Configuración y reproducibilidad", _config_section(result)),
    ]
    sections = [s for s in sections if s[2]]

    if end is not None and an.split is not None:
        chart_note = _box(
            f"Los gráficos con fechas terminan el {end.isoformat()}, al final de la validación: "
            f"el periodo de prueba ({fmt_date(an.split.test_start)} a "
            f"{fmt_date(an.split.test_end)}) solo se muestra al ejecutar la prueba dentro de un "
            "estudio.",
            "nota",
        )
    else:
        chart_note = ""

    title = f"Informe del par {an.symbol_a} / {an.symbol_b} — Laboratorio de Reversión a la Media"
    if synthetic:
        title = f"SINTÉTICO — {title}"
    band = (
        '<div class="banda-sintetico" role="note">SINTÉTICO — Datos generados por el laboratorio: '
        "NO son precios históricos</div>"
        if synthetic
        else ""
    )
    payload = {"config": _plotly_config(result), "figuras": figures}
    footer = (
        "<footer>"
        f'<div class="caja aviso" role="note"><strong>Aviso:</strong> {_esc(DISCLAIMER)}</div>'
        "<p>Informe generado por el Laboratorio de Reversión a la Media a partir de la "
        "configuración con hash "
        f"<code>{_esc(result.config.config_hash)}</code>. Archivo autocontenido: funciona sin "
        f"internet (gráficos con plotly.js {_esc(plotly_js_version())}, licencia MIT, incluido "
        "en este archivo). Sin marcas de tiempo: la misma configuración con los mismos datos "
        "produce exactamente el mismo archivo.</p>"
        "</footer>"
    )
    parts = [
        "<!DOCTYPE html>",
        '<html lang="es">',
        "<head>",
        '<meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
        f'<meta http-equiv="Content-Security-Policy" content="{CONTENT_SECURITY_POLICY}">',
        f"<title>{_esc(title)}</title>",
        f"<style>{_CSS}</style>",
        "</head>",
        f'<body class="{"sintetico" if synthetic else "historico"}">',
        band,
        '<div class="contenido">',
        _header(result),
        _nav([(ident, label) for ident, label, _ in sections]),
        '<p id="aviso-graficos" class="caja alerta" hidden>No se pudieron dibujar los gráficos: '
        "el navegador tiene JavaScript desactivado o bloqueado. Las tablas siguen siendo "
        "válidas.</p>",
        "<noscript><p class='caja alerta'>Los gráficos necesitan JavaScript; las tablas siguen "
        "siendo válidas.</p></noscript>",
        chart_note,
        "<main>",
        *[body for _, _, body in sections],
        "</main>",
        footer,
        "</div>",
        f'<script type="application/json" id="datos-graficos">{_script_json(payload)}</script>',
        f"<script>{plotly_js()}</script>",
        f"<script>{_INIT_SCRIPT}</script>",
        "</body>",
        "</html>",
    ]
    return "\n".join(p for p in parts if p) + "\n"


def report_bytes(result: RunResult) -> bytes:
    return report_html(result).encode("utf-8")
