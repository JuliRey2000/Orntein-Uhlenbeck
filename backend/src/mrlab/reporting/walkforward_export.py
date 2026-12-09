"""Exportación determinista del avance por ventanas (secciones B.6 y 15; decisiones H16 y H24).

CONTRATO ``walkforward_zip_bytes(run, excel_es=False)``:
- ZIP con cinco archivos en este orden: ``LEEME.txt``, ``ventanas.csv`` (una fila por ventana:
  fechas, dirección, estado, causas, opera o no y por qué, α, β, OU y PnL), ``diario.csv``
  (diario agregado: columnas de ``DAILY_HEADERS`` más ``ventana``, ``dependiente`` e
  ``independiente``), ``operaciones.csv`` (más ``ventana``, ``dependiente`` e ``independiente``;
  número de operación global) y ``avance_config.json`` (``run_config.json`` de la configuración
  base con su ``config_hash``, más E = 504 y V = 126 informativos).
- Mismo formato que la exportación de un par (``mrlab.reporting.export``): CSV con «,» y punto
  decimal (o «;», coma decimal y BOM con ``excel_es``), floats con 12 cifras, ``tipo_datos`` en
  la primera columna, prefijo ``SINTETICO_`` en todos los archivos con datos sintéticos, fechas y
  permisos fijos en el ZIP y sin marcas de tiempo de generación.

Precisiones de la implementación:
- ``avance_config.json`` lleva la clave ``avance_por_ventanas`` fuera del ``RunConfig``: al
  cargarlo como ``run_config.json`` esa clave se ignora y el hash se verifica igual, y toda ruta
  que recibe una configuración (POST /walkforward, /pairs/analyze, /backtest, /backtest/compare,
  /backtest/thresholds, /studies…) lo admite tal cual (la clave con 504/126/126, H70 y H84).
- Los enteros del LEEME (observaciones, ventanas) llevan punto de miles, como la interfaz
  («1.200 observaciones», cierre de la fase 4).
- λ, μ, σ_eq y la vida media de una ventana solo se escriben si su OU es válido (§17).
- Los ZIP de un par (``export.py``) no cambian.
"""

from __future__ import annotations

import io
import json
import zipfile
from typing import Any

from mrlab import DISCLAIMER
from mrlab.analysis.walkforward import (
    DEPENDENT_COLUMN,
    INDEPENDENT_COLUMN,
    WINDOW_COLUMN,
    WalkForwardRun,
)
from mrlab.backtest.costs import DIVIDENDS_NOTE
from mrlab.backtest.engine import EXECUTION_CONVENTION
from mrlab.data.cache import safe_symbol
from mrlab.data.validation import format_int
from mrlab.domain.models import PRICE_TYPE_LABELS, PriceType
from mrlab.reporting.export import (
    DAILY_HEADERS,
    DATA_TYPE_COLUMN,
    SYNTHETIC_PREFIX,
    TRADE_COLUMNS,
    ZIP_DATE_TIME,
    _csv,
)
from mrlab.reporting.run_config import run_config_bytes

README_FILE = "LEEME.txt"
WINDOWS_FILE = "ventanas.csv"
DAILY_FILE = "diario.csv"
TRADES_FILE = "operaciones.csv"
CONFIG_FILE = "avance_config.json"
#: Archivos del ZIP del avance, en orden.
FILE_ORDER = (README_FILE, WINDOWS_FILE, DAILY_FILE, TRADES_FILE, CONFIG_FILE)

#: Clave informativa que ``avance_config.json`` añade al ``run_config.json`` base.
CONFIG_KEY = "avance_por_ventanas"
CONFIG_NOTE = (
    "Informativo: el avance usa siempre 504 observaciones de estimación y 126 de evaluación "
    "(paso 126); estos valores no se leen al cargar el archivo. El resto es el run_config.json "
    "de la configuración base, con su config_hash."
)

WINDOW_COLUMNS = [
    DATA_TYPE_COLUMN,
    WINDOW_COLUMN,
    "estimacion_inicio",
    "estimacion_fin",
    "observaciones_estimacion",
    "evaluacion_inicio",
    "evaluacion_fin",
    "observaciones_evaluacion",
    "direccion",
    DEPENDENT_COLUMN,
    INDEPENDENT_COLUMN,
    "estado",
    "estado_etiqueta",
    "causas",
    "motivos_descarte",
    "ilustrativa",
    "opera",
    "codigo_sin_operar",
    "motivo_sin_operar",
    "p_valor_eg",
    "alfa",
    "beta",
    "ou_valido",
    "lambda",
    "mu",
    "sigma_eq",
    "vida_media",
    "operaciones",
    "salidas_fin_de_ventana",
    "pnl_bruto",
    "costes_totales",
    "pnl_neto",
    "retorno_total",
    "sharpe",
    "max_drawdown",
    "muestra_insuficiente",
]

#: ``operaciones.csv`` del avance: la columna ``segmento`` de un par se sustituye por la ventana
#: y los símbolos de su dirección.
WF_TRADE_COLUMNS = [
    DATA_TYPE_COLUMN,
    WINDOW_COLUMN,
    DEPENDENT_COLUMN,
    INDEPENDENT_COLUMN,
    *TRADE_COLUMNS[2:],
]
WF_DAILY_COLUMNS = [
    DATA_TYPE_COLUMN,
    WINDOW_COLUMN,
    DEPENDENT_COLUMN,
    INDEPENDENT_COLUMN,
    *DAILY_HEADERS.values(),
]

#: Métricas del agregado en el LEEME: campo → (etiqueta, formato). Formato de la interfaz
#: (pestaña 6), no el de máquina: moneda y Sharpe con 2 decimales, retornos y drawdown en %,
#: coma decimal y punto de miles (A11).
_README_METRICS: dict[str, tuple[str, str]] = {
    "net_pnl": ("PnL neto", "moneda_signo"),
    "gross_pnl": ("PnL bruto", "moneda_signo"),
    "total_costs": ("Costes totales", "moneda"),
    "total_return": ("Retorno total (Σ neto / capital inicial)", "pct_signo"),
    "annualized_return": ("Retorno anualizado aritmético", "pct_signo"),
    "volatility": ("Volatilidad anualizada", "pct"),
    "sharpe": ("Sharpe", "decimal"),
    "max_drawdown_amount": ("Máximo drawdown (moneda)", "moneda"),
    "max_drawdown_capital": ("Máximo drawdown (% del capital inicial)", "pct"),
    "n_trades": ("Operaciones cerradas", "entero"),
}
#: Nota del LEEME sobre el redondeo del agregado.
README_METRICS_ROUNDING = (
    "- Redondeado como en la pestaña 6 (2 decimales; retornos y drawdown en %). Los valores "
    "completos se recalculan desde {daily} (PnL y capital agregado de cada día)."
)


def _es_number(x: float, decimals: int, sign: bool = False) -> str:
    """Número del LEEME con coma decimal y punto de miles (729,28; 1.111,48), sin «-0,00»."""
    text = f"{x:,.{decimals}f}".replace(",", "_").replace(".", ",").replace("_", ".")
    if text.lstrip("-").strip("0,") == "":
        return text.lstrip("-")
    return f"+{text}" if sign and x > 0 else text


def _readme_metric(value: float | int | None, kind: str, currency: str | None) -> str:
    if value is None:
        return "no definido"
    if kind == "entero":
        return _es_number(value, 0)
    if kind.startswith("moneda"):
        money = _es_number(value, 2, sign=kind.endswith("_signo"))
        return f"{money} {currency}" if currency else money
    if kind.startswith("pct"):
        return f"{_es_number(value * 100, 2, sign=kind.endswith('_signo'))} %"
    return _es_number(value, 2)


def _currency(run: WalkForwardRun) -> str | None:
    """Moneda que muestra la interfaz: la de la serie A o, si no, la de B."""
    for role in ("a", "b"):
        series = run.series.get(role)
        if series is not None and series.meta.asset.currency:
            return series.meta.asset.currency
    return None


def data_type(run: WalkForwardRun) -> str:
    """HISTORICO o SINTETICO (valor de la columna ``tipo_datos``)."""
    return run.data_origin.value


def file_name(run: WalkForwardRun, base: str) -> str:
    return f"{SYNTHETIC_PREFIX}{base}" if run.is_synthetic else base


def walkforward_basename(run: WalkForwardRun) -> str:
    """Nombre base sugerido del ZIP: ``[SINTETICO_]avance_<A>_<B>``."""
    prefix = SYNTHETIC_PREFIX if run.is_synthetic else ""
    return f"{prefix}avance_{safe_symbol(run.symbol_a)}_{safe_symbol(run.symbol_b)}"


# --------------------------------------------------------------------------- CSV


def windows_csv(run: WalkForwardRun, excel_es: bool = False) -> str:
    kind = data_type(run)
    rows: list[list[Any]] = []
    for w in run.windows:
        m = w.metrics
        rows.append(
            [
                kind,
                w.k,
                w.estimation_start,
                w.estimation_end,
                w.n_estimation,
                w.evaluation_start,
                w.evaluation_end,
                w.n_evaluation,
                w.direction,
                w.dependent,
                w.independent,
                w.status,
                w.status_label,
                [c.message for c in w.causes],
                [c.message for c in w.discard_reasons],
                w.illustrative,
                w.traded,
                w.not_traded_code,
                w.not_traded_reason,
                w.eg_p_raw,
                w.alpha,
                w.beta,
                w.ou_valid,
                w.lam,
                w.mu,
                w.sigma_eq,
                w.half_life,
                w.n_trades,
                w.n_end_of_window_exits,
                w.gross_pnl,
                w.total_costs,
                w.net_pnl,
                m.total_return if m is not None else 0.0,
                m.sharpe if m is not None else None,
                m.max_drawdown if m is not None else 0.0,
                w.insufficient_sample,
            ]
        )
    return _csv(WINDOW_COLUMNS, rows, excel_es)


def daily_csv(run: WalkForwardRun, excel_es: bool = False) -> str:
    kind = data_type(run)
    columns = [WINDOW_COLUMN, DEPENDENT_COLUMN, INDEPENDENT_COLUMN, *DAILY_HEADERS]
    daily = run.aggregate.daily[columns]
    rows = ([kind, *values] for values in daily.itertuples(index=False, name=None))
    return _csv(WF_DAILY_COLUMNS, rows, excel_es)


def trades_csv(run: WalkForwardRun, excel_es: bool = False) -> str:
    kind = data_type(run)
    legs = {
        w.k: (w.backtest.leg_y.symbol, w.backtest.leg_x.symbol)
        for w in run.windows
        if w.backtest is not None
    }
    rows = []
    for t in run.aggregate.trades:
        leg_y, leg_x = legs[t.ventana]
        rows.append(
            [
                kind,
                t.ventana,
                t.dependiente,
                t.independiente,
                t.trade_id,
                t.side,
                leg_y,
                leg_x,
                t.entry_signal_date,
                t.entry_date,
                t.entry_z,
                t.exit_signal_date,
                t.exit_date,
                t.exit_z,
                t.exit_reason,
                "|".join(r.value for r in t.active_exit_conditions),
                t.bars_held,
                t.q_y,
                t.q_x,
                t.price_y_entry,
                t.price_x_entry,
                t.price_y_exit,
                t.price_x_exit,
                t.gross_pnl,
                t.commission,
                t.slippage,
                t.borrow,
                t.financing,
                t.total_costs,
                t.net_pnl,
                t.return_on_capital,
                t.notional_traded,
                t.open_at_end,
            ]
        )
    return _csv(WF_TRADE_COLUMNS, rows, excel_es)


def config_json_bytes(run: WalkForwardRun) -> bytes:
    """``run_config.json`` de la configuración base con la clave informativa del avance."""
    payload = json.loads(run_config_bytes(run.config))
    payload[CONFIG_KEY] = {
        "observaciones_estimacion": run.estimation_obs,
        "observaciones_evaluacion": run.evaluation_obs,
        "paso": run.step,
        "nota": CONFIG_NOTE,
    }
    text = json.dumps(payload, sort_keys=True, separators=(",", ": "), ensure_ascii=False, indent=2)
    return (text + "\n").encode("utf-8")


# --------------------------------------------------------------------------- LEEME


def _price_note(run: WalkForwardRun) -> str:
    types = {s.meta.price_type for s in run.series.values()}
    notes = []
    if PriceType.ADJUSTED_CLOSE in types:
        notes.append(DIVIDENDS_NOTE)
    if PriceType.CLOSE in types:
        notes.append(
            "Hay series con precio de cierre SIN ajustar: el PnL no incluye dividendos y un split "
            "aparecería como un salto de precio."
        )
    if PriceType.SYNTHETIC in types:
        notes.append("Precios SINTÉTICOS: no hay dividendos ni splits.")
    return " ".join(notes)


def _series_lines(run: WalkForwardRun) -> list[str]:
    labels = {
        "a": "Serie A",
        "b": "Serie B",
        "exec_a": "Ejecutable de A",
        "exec_b": "Ejecutable de B",
    }
    lines: list[str] = []
    for role, label in labels.items():
        series = run.series.get(role)
        if series is None:
            continue
        m, asset = series.meta, series.meta.asset
        lines += [
            f"- {label}: {asset.symbol} — {asset.name}",
            f"    Proveedor: {asset.provider}; moneda: {asset.currency or 'desconocida'}; "
            f"clase de activo: {asset.asset_class.value}; tipo de datos: {asset.origin.value}",
            f"    Tipo de precio: {PRICE_TYPE_LABELS[m.price_type]}",
            f"    Instantánea de la caché: {m.snapshot_id or 'sin instantánea'}",
        ]
    return lines


def _split_lines(run: WalkForwardRun) -> list[str]:
    s = run.split
    lines = [
        f"- Formación de la configuración: {s.train_start} a {s.train_end} "
        f"({format_int(s.n_train)} observaciones).",
    ]
    if s.n_validation:
        lines.append(
            f"- Validación de la configuración: {s.validation_start} a {s.validation_end} "
            f"({format_int(s.n_validation)} observaciones)."
        )
    if s.n_test:
        lines.append(
            f"- Prueba: {s.test_start} a {s.test_end} ({format_int(s.n_test)} observaciones). "
            "Reservada: el avance no lee ningún precio de ese periodo."
        )
    return lines


def readme_txt(run: WalkForwardRun, excel_es: bool = False) -> str:
    cfg = run.config
    agg = run.aggregate
    rng = run.range
    names = {base: file_name(run, base) for base in FILE_ORDER}
    lines: list[str] = [
        "LABORATORIO DE REVERSIÓN A LA MEDIA — EXPORTACIÓN DE UN AVANCE POR VENTANAS",
        "=" * 72,
        "",
    ]
    if run.is_synthetic:
        lines += [
            "*** DATOS SINTÉTICOS: generados por el laboratorio. NO son precios históricos. ***",
            "",
        ]
    lines += [
        f"AVISO: {DISCLAIMER}",
        "",
        f"Par: {run.symbol_a} / {run.symbol_b}",
        f"Tipo de datos: {data_type(run)}",
        f"Hash de la configuración: {cfg.config_hash}",
        f"Versión del código: {cfg.code_version}",
        "",
        "SERIES",
        *_series_lines(run),
        "",
        "RANGO DEL AVANCE",
        f"- {rng.start} a {rng.end}: {format_int(rng.n_obs)} observaciones comunes del par.",
        *_split_lines(run),
    ]
    if rng.n_unused_start:
        lines.append(
            f"- Observaciones sin usar al inicio: {format_int(rng.n_unused_start)} "
            f"({rng.unused_start} a {rng.unused_end}); las ventanas se anclan al final del rango."
        )
    lines += [
        "",
        "VENTANAS",
        f"- Ventana de estimación: {format_int(run.estimation_obs)} observaciones; tramo de "
        f"evaluación: {format_int(run.evaluation_obs)}; paso: {format_int(run.step)} (tramos "
        "contiguos y sin solapes). Son fijos en esta versión.",
        f"- Ventanas: {format_int(len(run.windows))}; operaron: "
        f"{format_int(agg.n_windows_traded)}; sin operar: {format_int(agg.n_windows_not_traded)}.",
        "- Cada ventana decide solo con sus observaciones de estimación: integración, "
        "Engle–Granger en las dos direcciones (la dirección se elige de nuevo por el menor p, "
        "salvo que la configuración la fije), α y β por MCO, el spread, el OU y la estabilidad. "
        "El z del tramo de evaluación usa esos parámetros ya estimados: ningún dato del tramo "
        "interviene en la decisión.",
        "- Una ventana opera si su OU es válido y no tiene motivos que bloqueen la simulación. "
        "Con un estado ⚠️ opera y queda marcada como ilustrativa (columna «ilustrativa»).",
        "- Cada tramo de evaluación empieza sin posición y con el capital inicial; la posición "
        "abierta se cierra el último día del tramo (motivo «fin_de_ventana»).",
        "",
        "CONTABILIDAD DEL AGREGADO",
        "- capital = capital inicial + suma del PnL neto de los días anteriores y del día "
        "(curva aditiva, sin reinvertir). Un tramo sin operar aporta días con PnL 0.",
        "- Rendimiento diario = PnL neto / capital inicial. Retorno total = Σ PnL neto / capital "
        "inicial; anualizado aritmético = media × periodos por año; Sharpe = media / desviación "
        "× √periodos por año.",
        "- operacion: número global de la operación (las de las ventanas anteriores más su número "
        "dentro del tramo); los eventos del diario usan ese mismo número.",
        "- cantidad_y/precio_y y cantidad_x/precio_x se refieren a las piernas de cada ventana: "
        "la dirección puede cambiar de una ventana a otra (columnas dependiente e "
        "independiente).",
        "- realizado_acumulado suma lo realizado en las ventanas anteriores; apalancamiento y "
        "exposiciones son los de cada tramo.",
        "",
        "RESULTADO DEL AGREGADO",
        *[
            f"- {label}: {_readme_metric(getattr(agg.metrics, key), kind, _currency(run))}"
            for key, (label, kind) in _README_METRICS.items()
        ],
        f"- Convención del Sharpe: {agg.metrics.sharpe_convention}.",
        README_METRICS_ROUNDING.format(daily=names[DAILY_FILE]),
        "",
        "CONVENCIÓN DE EJECUCIÓN",
        EXECUTION_CONVENTION,
        "",
        "PRECIOS Y DIVIDENDOS",
        _price_note(run),
        "",
        "ARCHIVOS",
        f"- {names[README_FILE]}: este archivo.",
        f"- {names[WINDOWS_FILE]}: una fila por ventana: fechas de estimación y del tramo de "
        "evaluación, dirección, estado y causas, motivos de descarte, si opera y por qué no, "
        "p-value de Engle–Granger, α, β, OU (λ, μ, σ_eq y vida media solo si es válido), "
        "operaciones y PnL.",
        f"- {names[DAILY_FILE]}: serie diaria de todos los tramos de evaluación: ventana, "
        "dependiente, independiente, z, estado, cantidades, precios, PnL bruto, costes por tipo, "
        "PnL neto, capital agregado, exposición y apalancamiento.",
        f"- {names[TRADES_FILE]}: una fila por operación con su ventana y su número global.",
        f"- {names[CONFIG_FILE]}: configuración base con su hash (como run_config.json) y, "
        f"en la clave «{CONFIG_KEY}», los tamaños fijos de las ventanas.",
        "",
        "FORMATO",
        (
            "- CSV para Excel en español: separador «;», coma decimal, UTF-8 con BOM, fin de "
            "línea LF."
            if excel_es
            else "- CSV: separador «,», punto decimal, UTF-8 sin BOM, fin de línea LF."
        ),
        "- Números con hasta 12 cifras significativas; una celda vacía significa «sin valor».",
        f"- Cada fila lleva la columna {DATA_TYPE_COLUMN} (HISTORICO o SINTETICO).",
        "- En los CSV, retornos, drawdown y % de aciertos se expresan como fracción "
        f"({'0,25' if excel_es else '0.25'} = 25 %).",
        "- Sin marcas de tiempo de generación: la misma configuración con los mismos datos "
        "produce exactamente los mismos archivos.",
    ]
    if run.notes:
        lines += ["", "NOTAS DEL AVANCE", *[f"- {n}" for n in run.notes]]
    warnings = list(agg.metrics.warnings)
    for w in run.windows:
        warnings += [f"Tramo de evaluación {w.k}: {text}" for text in w.warnings]
    warnings = list(dict.fromkeys(warnings))
    if warnings:
        lines += ["", "AVISOS", *[f"- {w}" for w in warnings]]
    lines += ["", f"AVISO: {DISCLAIMER}", ""]
    return "\n".join(lines)


# --------------------------------------------------------------------------- archivos


def walkforward_export_files(run: WalkForwardRun, excel_es: bool = False) -> dict[str, bytes]:
    """{nombre_archivo: contenido} en el orden de ``FILE_ORDER``."""
    contents = {
        README_FILE: readme_txt(run, excel_es).encode("utf-8"),
        WINDOWS_FILE: windows_csv(run, excel_es).encode("utf-8"),
        DAILY_FILE: daily_csv(run, excel_es).encode("utf-8"),
        TRADES_FILE: trades_csv(run, excel_es).encode("utf-8"),
        CONFIG_FILE: config_json_bytes(run),
    }
    return {file_name(run, base): contents[base] for base in FILE_ORDER}


def walkforward_zip_bytes(run: WalkForwardRun, excel_es: bool = False) -> bytes:
    """ZIP determinista: entradas en orden fijo, fecha (1980-01-01), sistema y permisos fijos."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        for name, content in walkforward_export_files(run, excel_es).items():
            info = zipfile.ZipInfo(name, date_time=ZIP_DATE_TIME)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.create_system = 3  # Unix, en cualquier sistema
            info.external_attr = 0o644 << 16
            zf.writestr(info, content)
    return buf.getvalue()
