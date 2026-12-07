"""Exportación determinista (sección 15): misma configuración + mismos datos = mismos bytes.

CONTRATO:
- CSV estándar: separador ",", punto decimal, UTF-8 sin BOM, fin de línea LF,
  floats con ``format(x, ".12g")``, NaN/None → celda vacía. Opción
  ``excel_es=True``: separador ";" y coma decimal (para Excel en español).
- Encabezados en español. TODA fila lleva la columna ``tipo_datos``
  (HISTORICO | SINTETICO). Los archivos de datos sintéticos llevan prefijo
  ``SINTETICO_``.
- Archivos: ``operaciones.csv`` (una fila por operación y segmento),
  ``diario.csv`` (serie diaria de posiciones, PnL y capital por segmento),
  ``pruebas_estadisticas.csv`` (ADF/KPSS por serie, EG por dirección con p
  original y ajustado, estabilidad por ventana, OU), ``informe.html`` (informe
  autocontenido con gráficos, ``mrlab.reporting.html_report``; funciona sin
  internet), ``run_config.json``, ``LEEME.txt`` (convención de ejecución, aviso
  educativo, dividendos incluidos en el precio ajustado, si hay prueba
  contaminada).
- Sin marcas de tiempo de generación dentro de los archivos.
- ``export_zip_bytes``: ZIP con entradas en orden fijo y ``ZipInfo.date_time``
  fijo (1980, 1, 1, 0, 0, 0), compresión DEFLATED.

Precisiones de la implementación:
- ``tipo_datos`` es la PRIMERA columna de cada CSV. Con datos sintéticos TODOS
  los archivos exportados (también ``run_config.json`` y ``LEEME.txt``) llevan
  el prefijo ``SINTETICO_``, y el nombre base sugerido también.
- ``pruebas_estadisticas.csv`` está en formato largo (``seccion, elemento,
  campo, valor``) porque mezcla pruebas con columnas distintas; incluye también
  el estado y sus causas, los descartes y las métricas de cada segmento.
- Fracciones (retornos, drawdown, % aciertos, costes / bruto) como fracción
  (0,25 = 25 %); booleanos «sí»/«no»; fechas ISO; -0 se escribe 0.
- ``excel_es=True`` añade además el BOM de UTF-8 a los CSV: sin él, Excel en
  Windows no reconoce las tildes. ``LEEME.txt`` describe el formato usado.
- Una celda de TEXTO que empieza por ``=``, ``+``, ``-``, ``@``, tabulador o retorno
  de carro (p. ej. el símbolo de un CSV subido) lleva delante un apóstrofo para que
  Excel o LibreOffice no la evalúen como fórmula (G103); los números no cambian.
- El ZIP fija también el sistema de origen y los permisos de cada entrada, para
  que los bytes no dependan del sistema operativo.
- «Prueba contaminada» dice solo lo que se verificó (``RunResult.test_contaminated``):
  «SÍ», «no (según el historial registrado en run_config.json…)» o «no aplica:
  la prueba no se ejecutó», con una nota sobre el alcance del historial (el
  registro persistente son los estudios de la API, ``mrlab.studies``). ``pruebas_estadisticas.csv``
  lo repite en la sección ``prueba`` (solicitada, ejecutada, contaminada,
  configuraciones_en_historial). Si el resultado viene de un estudio
  (``RunResult.test_contamination_note``), la marca y su motivo salen del registro
  persistente del estudio (línea «Prueba contaminada: SÍ/no — …» y fila
  ``registro_estudio``).
- Un segmento que no se pudo simular (``RunResult.segment_errors``) figura en
  SEGMENTOS con su causa.

Fase 4, recalibración de β (decisiones H18, H24 y H32; sección C.6). Solo si algún backtest
tiene ``rebalancing`` (β recalibrado en validación o prueba):
- dos archivos más, después de ``pruebas_estadisticas.csv``: ``recalibraciones.csv`` (tabla de
  tramos de cada segmento recalibrado: fechas de estimación, desde cuándo se aplica, α, β,
  validez y motivo, b̂, ADF informativo y, solo si el tramo es válido, μ, σ_eq, λ y la vida
  media) y ``rebalanceos.csv`` (un rebalanceo de β por fila: operación, tramo, fecha de
  ejecución, β anterior y nuevo, Δ de las cantidades, comisión y slippage);
- las filas ``rebalanceos_numero`` y ``rebalanceos_costes`` en la sección ``metricas`` de
  ``pruebas_estadisticas.csv`` de cada segmento recalibrado;
- en el LEEME, la sección «RECALIBRACIÓN DE β» con los textos obligatorios de C.5 (no es un único
  OU; potencia del ADF por tramo) y el resumen de tramos y rebalanceos por segmento, y las
  líneas de los dos archivos nuevos.
Con β fijo nada de esto se escribe y los bytes del ZIP son los de la fase 3 (H24).
``diario.csv`` no gana columnas en ningún modo (las columnas diarias ``beta``, ``tramo`` y
``z_tramo`` van solo en el JSON de la API).
"""

from __future__ import annotations

import csv
import io
import math
import re
import zipfile
from collections.abc import Iterable, Sequence
from datetime import date, datetime
from enum import Enum
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from mrlab import DISCLAIMER
from mrlab.analysis.pair_pipeline import STATUS_LABELS, PairAnalysis
from mrlab.analysis.runner import RunResult
from mrlab.backtest.costs import DIVIDENDS_NOTE
from mrlab.backtest.engine import EXECUTION_CONVENTION, BacktestResult
from mrlab.data.cache import safe_symbol
from mrlab.domain.models import PRICE_TYPE_LABELS, PriceType, Segment
from mrlab.model.recalibration import (
    RECALIBRATION_EXPLANATION,
    RECALIBRATION_POWER_NOTE,
    segments_summary,
)
from mrlab.reporting.run_config import run_config_bytes
from mrlab.stats.integration import UnitRootTest
from mrlab.strategy.params import BetaRecalibration

SYNTHETIC_PREFIX = "SINTETICO_"
DATA_TYPE_COLUMN = "tipo_datos"
ZIP_DATE_TIME = (1980, 1, 1, 0, 0, 0)
UTF8_BOM = "\ufeff"

TRADES_FILE = "operaciones.csv"
DAILY_FILE = "diario.csv"
STATS_FILE = "pruebas_estadisticas.csv"
CONFIG_FILE = "run_config.json"
README_FILE = "LEEME.txt"
#: Mismo nombre que ``mrlab.reporting.html_report.REPORT_FILE`` (ese módulo importa este).
REPORT_FILE = "informe.html"
FILE_ORDER = (TRADES_FILE, DAILY_FILE, STATS_FILE, REPORT_FILE, CONFIG_FILE, README_FILE)
#: Archivos del modo con β recalibrado (sección C.6); van después de ``STATS_FILE``.
RECALIBRATION_FILE = "recalibraciones.csv"
REBALANCE_FILE = "rebalanceos.csv"
RECALIBRATION_FILES = (RECALIBRATION_FILE, REBALANCE_FILE)

SEGMENT_ORDER = (Segment.TRAIN, Segment.VALIDATION, Segment.TEST)
SEGMENT_LABELS = {
    Segment.TRAIN: "Formación",
    Segment.VALIDATION: "Validación",
    Segment.TEST: "Prueba",
}

TRADE_COLUMNS = [
    DATA_TYPE_COLUMN,
    "segmento",
    "operacion",
    "lado",
    "pierna_y",
    "pierna_x",
    "fecha_senal_entrada",
    "fecha_entrada",
    "z_entrada",
    "fecha_senal_salida",
    "fecha_salida",
    "z_salida",
    "motivo_salida",
    "condiciones_activas",
    "observaciones_mantenida",
    "cantidad_y",
    "cantidad_x",
    "precio_y_entrada",
    "precio_x_entrada",
    "precio_y_salida",
    "precio_x_salida",
    "pnl_bruto",
    "comision",
    "slippage",
    "prestamo_cortos",
    "financiacion",
    "costes_totales",
    "pnl_neto",
    "retorno_sobre_capital",
    "nocional_operado",
    "abierta_al_final",
]

#: Columna de ``BacktestResult.daily`` → encabezado exportado (mismo orden).
DAILY_HEADERS = {
    "date": "fecha",
    "z": "z",
    "state": "estado",
    "q_y": "cantidad_y",
    "q_x": "cantidad_x",
    "price_y": "precio_y",
    "price_x": "precio_x",
    "pnl_gross": "pnl_bruto",
    "cost_commission": "coste_comision",
    "cost_slippage": "coste_slippage",
    "cost_borrow": "coste_prestamo_cortos",
    "cost_financing": "coste_financiacion",
    "cost_total": "coste_total",
    "pnl_net": "pnl_neto",
    "equity": "capital",
    "gross_exposure": "exposicion_bruta",
    "net_exposure": "exposicion_neta",
    "leverage": "apalancamiento",
    "realized_cum": "realizado_acumulado",
    "unrealized": "no_realizado",
    "trade_id": "operacion",
    "event": "evento",
}

STATS_COLUMNS = [DATA_TYPE_COLUMN, "seccion", "elemento", "campo", "valor"]

#: Tabla de tramos de la recalibración de β (``recalibraciones.csv``).
RECALIBRATION_COLUMNS = [
    DATA_TYPE_COLUMN,
    "segmento",
    "tramo",
    "inicio_estimacion",
    "fin_estimacion",
    "aplica_desde",
    "alfa",
    "beta",
    "valido",
    "motivo",
    "b_ar1",
    "p_valor_adf",
    "adf_rechaza",
    "mu",
    "sigma_eq",
    "lambda",
    "vida_media",
    "vida_media_fuera_de_rango",
]
#: Un rebalanceo de β por fila (``rebalanceos.csv``), de los eventos «rebalanceo_beta».
REBALANCE_COLUMNS = [
    DATA_TYPE_COLUMN,
    "segmento",
    "operacion",
    "tramo",
    "fecha",
    "beta_anterior",
    "beta_nuevo",
    "delta_cantidad_x",
    "delta_cantidad_y",
    "comision",
    "slippage",
    "costes",
    "factor_apalancamiento",
]

#: «Prueba contaminada: …» según ``RunResult.test_contaminated`` (True / False / None).
TEST_CONTAMINATED_TEXT = {
    True: (
        "SÍ — según el historial registrado en run_config.json, la prueba ya se había ejecutado "
        "con otra configuración (p. ej. umbrales cambiados después de verla): sus resultados ya no "
        "son una evaluación fuera de muestra."
    ),
    False: (
        "no (según el historial registrado en run_config.json, la prueba solo se ha ejecutado "
        "con esta configuración)."
    ),
    None: "no aplica: la prueba no se ejecutó.",
}
TEST_HISTORY_NOTE = (
    "  Alcance: el historial de ejecuciones de la prueba viaja dentro de run_config.json. Si se "
    "borra o se edita a mano, o si una ejecución nueva parte de una configuración sin ese "
    "historial (p. ej. un run_config.json copiado antes de ejecutar la prueba, o una exportación "
    "en otra carpeta), esta marca no puede detectarlo. Para un registro persistente, ejecuta la "
    "prueba dentro de un estudio del laboratorio (API: POST /api/studies), que guarda cada "
    "ejecución de la prueba y cada cambio de configuración en data/studies/."
)
#: Valor de ``contaminada`` en ``pruebas_estadisticas.csv``.
_CONTAMINATED_CELL = {True: "sí", False: "no", None: "no aplica"}
#: Marca del LEEME cuando la decide el registro persistente de un estudio.
_STUDY_CONTAMINATED_WORD = {True: "SÍ", False: "no", None: "no aplica"}
STUDY_REGISTRY_NOTE = (
    "  Alcance: esta marca la decide el registro persistente del estudio en el laboratorio "
    "(carpeta data/studies/), que conserva cada ejecución de la prueba y cada cambio de "
    "configuración y sobrevive a reinicios. El historial de run_config.json incluye además las "
    "configuraciones a las que se cambió después de ver la prueba, para que la marca se conserve "
    "al reproducir este archivo fuera del estudio."
)

#: Nombres en español de los campos de los modelos exportados en ``pruebas_estadisticas.csv``.
FIELD_NAMES_ES = {
    # Hedge ratio
    "spread_type": "tipo_spread",
    "dependent": "dependiente",
    "independent": "independiente",
    "alpha": "alfa",
    "alpha_se": "ee_alfa",
    "beta_se": "ee_beta",
    "r_squared": "r2",
    "method": "metodo",
    "estimation_start": "inicio_estimacion",
    "estimation_end": "fin_estimacion",
    "units": "unidades",
    "interpretation": "interpretacion",
    "warnings": "avisos",
    # OU, pronósticos y ventanas
    "status": "estado",
    "valid": "valido",
    "a_se": "ee_a",
    "b_se": "ee_b",
    "lam": "lambda",
    "half_life": "vida_media",
    "mu_se": "ee_mu",
    "time_unit": "unidad_tiempo",
    "message": "mensaje",
    "df_stat": "estadistico_dickey_fuller",
    "df_crit": "valor_critico_dickey_fuller",
    "df_alpha": "nivel_dickey_fuller",
    "df_pvalue": "p_valor_dickey_fuller",
    "df_lags": "rezagos_dickey_fuller",
    "df_estimated_residual": "valores_criticos_residuo_estimado",
    "near_unit_root": "cerca_de_raiz_unitaria",
    "unit_root_rejected": "rechaza_raiz_unitaria",
    "mean": "media",
    "std": "desv",
    "lower": "inferior",
    "upper": "superior",
    "level": "nivel",
    # Métricas
    "initial_capital": "capital_inicial",
    "final_equity": "capital_final",
    "net_pnl": "pnl_neto",
    "gross_pnl": "pnl_bruto",
    "total_return": "retorno_total",
    "annualized_return": "retorno_anualizado",
    "max_drawdown": "maximo_drawdown",
    "max_drawdown_duration": "duracion_maximo_drawdown",
    "max_drawdown_start": "inicio_maximo_drawdown",
    "max_drawdown_end": "fin_maximo_drawdown",
    "max_drawdown_recovered": "maximo_drawdown_recuperado",
    "sharpe_convention": "convencion_sharpe",
    "periods_per_year": "periodos_por_anio",
    "n_observations": "observaciones",
    "n_trades": "operaciones_cerradas",
    "n_open_at_end": "operaciones_abiertas_al_final",
    "win_rate": "fraccion_aciertos",
    "avg_win": "ganancia_media",
    "avg_loss": "perdida_media",
    "profit_factor": "factor_beneficio",
    "avg_holding_bars": "duracion_media_observaciones",
    "turnover": "rotacion",
    "turnover_annual": "rotacion_anual",
    "avg_gross_exposure": "exposicion_bruta_media",
    "max_leverage_used": "apalancamiento_maximo",
    "total_costs": "costes_totales",
    "costs_pct_of_gross": "costes_sobre_pnl_bruto",
    "realized_pnl": "pnl_realizado",
    "unrealized_pnl": "pnl_no_realizado",
}


# --------------------------------------------------------------------------- formato


# Inyección de fórmulas (OWASP «CSV Injection», decisión G103): una celda de texto que empieza
# por estos caracteres se evalúa como fórmula al abrir el CSV en Excel o LibreOffice (p. ej.
# un símbolo de CSV subido «=HYPERLINK("http://…","x")»). Se antepone un apóstrofo. Los
# números (también los negativos, escritos por ``_cell``) no se tocan.
_FORMULA_START = ("=", "+", "-", "@", "\t", "\r")
_PLAIN_NUMBER = re.compile(r"[-+]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:[eE][-+]?\d+)?")


def _text(value: str) -> str:
    """Texto de usuario neutralizado para hojas de cálculo (sin cambiar los números)."""
    if value.startswith(_FORMULA_START) and not _PLAIN_NUMBER.fullmatch(value):
        return "'" + value
    return value


def _cell(value: Any, excel_es: bool) -> str:
    """Texto de una celda: determinista y sin depender de la configuración regional."""
    if value is None:
        return ""
    if isinstance(value, bool | np.bool_):
        return "sí" if value else "no"
    if isinstance(value, int | np.integer):
        return str(int(value))
    if isinstance(value, float | np.floating):
        x = float(value)
        if not math.isfinite(x):
            return ""
        text = format(0.0 if x == 0 else x, ".12g")
        return text.replace(".", ",") if excel_es else text
    if isinstance(value, pd.Timestamp | datetime):
        ts = pd.Timestamp(value)
        return ts.date().isoformat() if ts == ts.normalize() else ts.isoformat()
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, Enum):
        return str(value.value)
    if isinstance(value, list | tuple):
        return " | ".join(_cell(v, excel_es) for v in value)
    return _text(str(value))


def _csv(header: Sequence[str], rows: Iterable[Sequence[Any]], excel_es: bool) -> str:
    buf = io.StringIO()
    writer = csv.writer(buf, delimiter=";" if excel_es else ",", lineterminator="\n")
    writer.writerow(header)
    for row in rows:
        writer.writerow([_cell(v, excel_es) for v in row])
    text = buf.getvalue()
    return UTF8_BOM + text if excel_es else text


def data_type(result: RunResult) -> str:
    """HISTORICO o SINTETICO (valor de la columna ``tipo_datos``)."""
    return result.data_origin.value


def export_basename(result: RunResult) -> str:
    """Nombre base sugerido (carpeta o ZIP): ``[SINTETICO_]<A>_<B>``."""
    prefix = SYNTHETIC_PREFIX if result.is_synthetic else ""
    return (
        f"{prefix}{safe_symbol(result.analysis.symbol_a)}_{safe_symbol(result.analysis.symbol_b)}"
    )


def file_name(result: RunResult, base: str) -> str:
    return f"{SYNTHETIC_PREFIX}{base}" if result.is_synthetic else base


def _backtests(result: RunResult) -> list[tuple[Segment, BacktestResult]]:
    return [(s, result.backtests[s]) for s in SEGMENT_ORDER if s in result.backtests]


def recalibrated_backtests(result: RunResult) -> list[tuple[Segment, BacktestResult]]:
    """Segmentos simulados con β recalibrado (``rebalancing`` no nulo), en orden."""
    return [(s, bt) for s, bt in _backtests(result) if bt.rebalancing is not None]


def is_recalibrated(result: RunResult) -> bool:
    """¿Algún backtest usa β recalibrado? Solo entonces se escriben los archivos y secciones
    de la recalibración (con β fijo, los bytes de la fase 3, H24)."""
    return bool(recalibrated_backtests(result))


def file_order(result: RunResult) -> tuple[str, ...]:
    """Archivos del ZIP en orden: ``FILE_ORDER`` y, con β recalibrado, ``RECALIBRATION_FILES``
    después de ``STATS_FILE``."""
    if not is_recalibrated(result):
        return FILE_ORDER
    cut = FILE_ORDER.index(STATS_FILE) + 1
    return FILE_ORDER[:cut] + RECALIBRATION_FILES + FILE_ORDER[cut:]


def recalibration_params(result: RunResult) -> BetaRecalibration | None:
    """Parámetros de la recalibración de la configuración (None con β fijo)."""
    return result.config.strategy.beta_recalibration


# --------------------------------------------------------------------------- CSV


def trades_csv(result: RunResult, excel_es: bool = False) -> str:
    kind = data_type(result)
    rows = []
    for segment, bt in _backtests(result):
        for t in bt.trades:
            rows.append(
                [
                    kind,
                    segment,
                    t.trade_id,
                    t.side,
                    bt.leg_y.symbol,
                    bt.leg_x.symbol,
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
    return _csv(TRADE_COLUMNS, rows, excel_es)


def daily_csv(result: RunResult, excel_es: bool = False) -> str:
    kind = data_type(result)
    columns = list(DAILY_HEADERS)
    header = [DATA_TYPE_COLUMN, "segmento", *DAILY_HEADERS.values()]

    def rows() -> Iterable[list[Any]]:
        for segment, bt in _backtests(result):
            for values in bt.daily[columns].itertuples(index=False, name=None):
                yield [kind, segment, *values]

    return _csv(header, rows(), excel_es)


def recalibrations_csv(result: RunResult, excel_es: bool = False) -> str:
    """Tabla de tramos de cada segmento recalibrado (sección C.2). μ, σ_eq, λ y la vida media
    solo si el tramo es válido (§17)."""
    kind = data_type(result)
    rows = []
    for segment, bt in recalibrated_backtests(result):
        assert bt.rebalancing is not None
        for t in bt.rebalancing.segments:
            rows.append(
                [
                    kind,
                    segment,
                    t.k,
                    t.estimation_start,
                    t.estimation_end,
                    t.applies_from,
                    t.alpha,
                    t.beta,
                    t.valid,
                    t.reason,
                    t.b_hat,
                    t.adf_pvalue,
                    t.adf_rejects,
                    t.mu if t.valid else None,
                    t.sigma_eq if t.valid else None,
                    t.lam if t.valid else None,
                    t.half_life if t.valid else None,
                    t.half_life_out_of_range if t.valid else None,
                ]
            )
    return _csv(RECALIBRATION_COLUMNS, rows, excel_es)


def rebalances_csv(result: RunResult, excel_es: bool = False) -> str:
    """Un rebalanceo de β por fila (eventos «rebalanceo_beta» de cada segmento recalibrado)."""
    kind = data_type(result)
    rows = []
    for segment, bt in recalibrated_backtests(result):
        for event in bt.events:
            if event.kind != "rebalanceo_beta":
                continue
            d = event.details
            commission, slippage = d.get("comision"), d.get("slippage")
            rows.append(
                [
                    kind,
                    segment,
                    d.get("trade_id"),
                    d.get("tramo"),
                    event.date,
                    d.get("beta_anterior"),
                    d.get("beta_nuevo"),
                    d.get("delta_q_x"),
                    d.get("delta_q_y"),
                    commission,
                    slippage,
                    None if commission is None or slippage is None else commission + slippage,
                    d.get("factor_apalancamiento"),
                ]
            )
    return _csv(REBALANCE_COLUMNS, rows, excel_es)


def _unit_root_rows(prefix: str, test: UnitRootTest) -> list[tuple[str, Any]]:
    rows: list[tuple[str, Any]] = [
        (f"{prefix}_estadistico", test.statistic),
        (f"{prefix}_p_valor", test.pvalue),
        (f"{prefix}_cota_p_valor", test.pvalue_bound),
        (f"{prefix}_rezagos", test.lags),
        (f"{prefix}_nobs", test.nobs),
        (f"{prefix}_rechaza_h0", test.rejects_null),
    ]
    rows += [(f"{prefix}_valor_critico_{k}", v) for k, v in test.critical_values.items()]
    return rows


def _model_rows(model: Any, exclude: Iterable[str] = ()) -> list[tuple[str, Any]]:
    skip = set(exclude)
    return [(FIELD_NAMES_ES.get(k, k), v) for k, v in model.model_dump().items() if k not in skip]


def _stats_rows(result: RunResult) -> list[tuple[str, str, str, Any]]:
    an: PairAnalysis = result.analysis
    rows: list[tuple[str, str, str, Any]] = []

    def add(section: str, element: str, pairs: Iterable[tuple[str, Any]]) -> None:
        rows.extend((section, element, k, v) for k, v in pairs)

    rep = an.validation
    add(
        "validacion",
        "par",
        [
            ("resumen", rep.status_message),
            ("calendario", rep.calendar),
            ("observaciones_comunes", rep.n_aligned),
            ("observaciones_formacion_estimadas", rep.n_train_estimate),
            ("minimo_formacion", rep.min_train_obs),
            ("solo_en_a", rep.only_in_a),
            ("solo_en_b", rep.only_in_b),
            ("bloqueado", rep.blocked),
        ],
    )
    for issue in rep.issues:
        add("validacion", issue.symbol or "par", [(issue.code, issue.message)])

    add(
        "estado",
        "par",
        [
            ("estado", an.status),
            ("etiqueta", STATUS_LABELS[an.status]),
            ("estrategia_permitida", an.strategy_allowed),
            ("solo_ilustrativo", an.illustrative_only),
        ],
    )
    add("estado", "causa", [(c.code, c.message) for c in an.causes])
    add("descarte", "razon", [(c.code, c.message) for c in an.discard_reasons])
    add(
        "prueba",
        "par",
        [
            ("solicitada", result.test_included),
            ("ejecutada", Segment.TEST in result.backtests),
            ("contaminada", _CONTAMINATED_CELL[_contaminated(result)]),
            ("configuraciones_en_historial", len(result.config.test_history)),
            *(
                [("registro_estudio", result.test_contamination_note)]
                if result.test_contamination_note
                else []
            ),
        ],
    )

    for symbol, res in an.integration.items():
        pairs: list[tuple[str, Any]] = [("clasificacion", res.classification)]
        for test in (res.level_adf, res.level_kpss, res.diff_adf, res.diff_kpss):
            pairs += _unit_root_rows(f"{test.test.lower()}_{test.series}", test)
        pairs.append(("explicacion", res.explanation))
        add("integracion", symbol, pairs)

    for direction, eg in an.eg.items():
        pairs = [
            ("direccion", direction),
            ("dependiente", eg.dependent),
            ("independiente", eg.independent),
            ("estadistico", eg.statistic),
            ("p_valor", eg.pvalue),
            ("p_valor_ajustado", an.eg_p_adjusted.get(direction)),
            *[(f"valor_critico_{k}", v) for k, v in eg.critical_values.items()],
            ("nobs", eg.nobs),
            ("tendencia", eg.trend),
            ("rezagos", eg.lags),
            ("rezagos_maximos", eg.maxlag),
            ("criterio_rezagos", eg.autolag),
            ("alfa_mco", eg.alpha_ols),
            ("beta_mco", eg.beta_ols),
            ("elegida", direction == an.chosen_direction),
            ("metodo", eg.method),
            ("aviso", eg.warning),
        ]
        add("engle_granger", f"{eg.dependent} sobre {eg.independent}", pairs)
    if an.eg_decision is not None:
        dec = an.eg_decision
        add(
            "engle_granger",
            "decision",
            [
                ("direccion", dec.direction),
                ("direccion_automatica", dec.direction_was_auto),
                ("metodo_fdr", dec.fdr_method),
                ("pruebas_en_familia", dec.family_size),
                ("nivel", dec.alpha_level),
                ("evidencia", dec.evidence),
                ("mensaje", dec.message),
            ],
        )

    if an.stability is not None:
        st = an.stability
        add(
            "estabilidad_eg",
            "resumen",
            [
                ("direccion", st.direction),
                ("ventana", st.window),
                ("paso", st.step),
                ("nivel", st.alpha_level),
                ("fraccion_maxima_fallida", st.max_fail_frac),
                ("fraccion_fallida", st.frac_fail),
                ("cambio_signo_beta", st.beta_sign_change),
                ("inestable", st.unstable),
                *[(f"razon_{i}", r) for i, r in enumerate(st.reasons, start=1)],
            ],
        )
        for i, w in enumerate(st.windows, start=1):
            add(
                "estabilidad_eg",
                f"ventana {i} ({w.start.isoformat()} a {w.end.isoformat()})",
                [
                    ("nobs", w.nobs),
                    ("estadistico", w.statistic),
                    ("p_valor", w.pvalue),
                    ("alfa", w.alpha),
                    ("beta", w.beta),
                    ("pasa", w.passed),
                    ("evaluable", w.evaluable),
                    ("motivo", w.reason),
                ],
            )

    if an.hedge is not None:
        add("hedge_ratio", "mco", _model_rows(an.hedge))

    if an.ou is not None:
        add("ou", "formacion", _model_rows(an.ou))
    for fc in an.forecasts:
        add("pronostico_ou", f"h={fc.horizon}", _model_rows(fc, exclude=("horizon",)))
    if an.residuals is not None:
        res_diag = an.residuals
        pairs = [
            ("rezagos_acf", res_diag.nlags),
            ("banda_confianza_acf", res_diag.conf_band),
            ("media_residuos", res_diag.residual_mean),
            ("desv_residuos", res_diag.residual_std),
            ("autocorrelacion_detectada", res_diag.autocorrelation_detected),
            ("mensaje", res_diag.message),
        ]
        pairs += [(f"acf_{k}", v) for k, v in enumerate(res_diag.acf, start=1)]
        for lb in res_diag.ljung_box:
            pairs += [
                (f"ljung_box_{lb.lag}_estadistico", lb.statistic),
                (f"ljung_box_{lb.lag}_p_valor", lb.pvalue),
            ]
        add("residuos_ar1", "formacion", pairs)
    if an.ou_stability is not None:
        ous = an.ou_stability
        add(
            "estabilidad_ou",
            "resumen",
            [
                ("ventana", ous.window),
                ("paso", ous.step),
                ("ventanas_sin_parametros", ous.n_invalid),
                ("cv_lambda", ous.cv_lambda),
                ("nivel_dickey_fuller", ous.unit_root_alpha),
                ("ventanas_con_prueba_dickey_fuller", ous.n_unit_root_tested),
                ("ventanas_que_rechazan_raiz_unitaria", ous.n_unit_root_rejected),
                ("mensaje", ous.message),
            ],
        )
        for i, w in enumerate(ous.windows, start=1):
            add(
                "estabilidad_ou",
                f"ventana {i} ({w.start.isoformat()} a {w.end.isoformat()})",
                _model_rows(w, exclude=("start", "end")),
            )
    add("correlacion", "formacion", [("pearson_rend_log", an.correlation_train)])

    for segment, bt in _backtests(result):
        pairs = _model_rows(bt.metrics, exclude=("costs_by_type", "warnings"))
        pairs += [(f"costes_{k}", v) for k, v in bt.metrics.costs_by_type.items()]
        pairs += [("tiempo_maximo_observaciones", bt.max_holding_bars)]
        if bt.rebalancing is not None:  # solo con β recalibrado (sección C.6)
            pairs += [
                ("rebalanceos_numero", bt.rebalancing.n_rebalances),
                ("rebalanceos_costes", bt.rebalancing.rebalance_costs),
            ]
        pairs += [(f"aviso_{i}", w) for i, w in enumerate(bt.metrics.warnings, start=1)]
        add("metricas", segment.value, pairs)
    return rows


def stats_csv(result: RunResult, excel_es: bool = False) -> str:
    kind = data_type(result)
    return _csv(STATS_COLUMNS, ([kind, *row] for row in _stats_rows(result)), excel_es)


# --------------------------------------------------------------------------- LEEME


def _series_lines(result: RunResult) -> list[str]:
    lines: list[str] = []
    roles = {
        "a": "Serie A",
        "b": "Serie B",
        "exec_a": "Ejecutable de A",
        "exec_b": "Ejecutable de B",
    }
    for role, label in roles.items():
        series = result.series.get(role)
        if series is None:
            continue
        m, asset = series.meta, series.meta.asset
        retrieved = (
            m.retrieved_at.isoformat()
            if m.retrieved_at
            else "no aplica (datos generados o sin fecha)"
        )
        lines += [
            f"- {label}: {asset.symbol} — {asset.name}",
            f"    Proveedor: {asset.provider}; moneda: {asset.currency or 'desconocida'}; "
            f"clase de activo: {asset.asset_class.value}; tipo de datos: {asset.origin.value}",
            f"    Tipo de precio: {PRICE_TYPE_LABELS[m.price_type]}",
            f"    Cobertura usada: {m.coverage_start} a {m.coverage_end} ({m.n_obs} observaciones)",
            f"    Instantánea de la caché: {m.snapshot_id or 'sin instantánea'}",
            f"    Fecha de descarga o lectura (UTC): {retrieved}",
        ]
    return lines


def segment_lines(result: RunResult) -> list[str]:
    split = result.analysis.split
    if split is None:
        return ["- No se dividió la muestra: el análisis se detuvo antes (ver estado y causas)."]
    counts = {
        Segment.TRAIN: split.n_train,
        Segment.VALIDATION: split.n_validation,
        Segment.TEST: split.n_test,
    }
    recalibrated = is_recalibrated(result)
    lines = []
    for segment in SEGMENT_ORDER:
        start, end = split.bounds(segment)
        span = f"{start} a {end} ({counts[segment]} observaciones)" if start else "vacío"
        if segment in result.backtests:
            note = "backtest incluido"
        elif segment in result.segment_errors:
            reason = result.segment_errors[segment].rstrip(". ")
            note = f"sin backtest; no se pudo simular: {_lower_first(reason)}"
        elif not result.analysis.strategy_allowed:
            note = "sin backtest (estrategia bloqueada)"
        elif segment == Segment.TEST and not result.test_included:
            note = "backtest NO ejecutado en esta exportación (la prueba se ejecuta una sola vez)"
        else:
            note = "sin backtest (segmento vacío)"
        if segment == Segment.TRAIN and segment in result.backtests:
            note += "; dentro de muestra, solo ilustrativo"
        if recalibrated and segment in result.backtests:
            # Solo con β recalibrado (con β fijo, el texto de la fase 3).
            bt = result.backtests[segment]
            note += "; β recalibrado por tramos" if bt.rebalancing else "; β fijo de formación"
        lines.append(f"- {SEGMENT_LABELS[segment]}: {span} — {note}.")
    return lines


def _param_text(value: int | None) -> str:
    return "—" if value is None else f"{value:,}".replace(",", ".")


def recalibration_texts(result: RunResult) -> tuple[str, str]:
    """Textos obligatorios de la sección C.5 con la ventana y la frecuencia de la configuración:
    (el spread recalibrado no es un único OU, potencia del ADF por tramo)."""
    params = recalibration_params(result)
    every = _param_text(params.every if params else None)
    window = _param_text(params.window if params else None)
    return (
        RECALIBRATION_EXPLANATION.format(every=every),
        RECALIBRATION_POWER_NOTE.format(window=window),
    )


def recalibration_segment_summary(bt: BacktestResult, params: BetaRecalibration | None) -> str:
    """«tramos válidos: K_v de K; tramos en los que el ADF rechaza (…): K_r de K»."""
    assert bt.rebalancing is not None
    return segments_summary(bt.rebalancing.segments, params.window if params else None)


def recalibration_lines(result: RunResult) -> list[str]:
    """Sección «RECALIBRACIÓN DE β» del LEEME (vacía con β fijo)."""
    recalibrated = recalibrated_backtests(result)
    if not recalibrated:
        return []
    params = recalibration_params(result)
    explanation, power = recalibration_texts(result)
    lines = [
        "RECALIBRACIÓN DE β",
        f"- Ventana de estimación: {_param_text(params.window if params else None)} "
        f"observaciones; se recalibra cada {_param_text(params.every if params else None)} "
        "observaciones. La formación usa siempre el β fijo de formación; la validación y la "
        "prueba, β por tramos (cada tramo se estima solo con datos anteriores a su aplicación).",
        f"- {explanation}",
        f"- {power}",
    ]
    for segment, bt in recalibrated:
        summary = bt.rebalancing
        assert summary is not None
        lines.append(
            f"- {SEGMENT_LABELS[segment]}: {recalibration_segment_summary(bt, params)}. "
            f"Rebalanceos de β: {summary.n_rebalances} (comisión "
            f"{_cell(summary.rebalance_commission, False)}, slippage "
            f"{_cell(summary.rebalance_slippage, False)}, total "
            f"{_cell(summary.rebalance_costs, False)}; ya incluidos en los costes de las "
            "operaciones)."
        )
    lines.append("")
    return lines


def _contaminated(result: RunResult) -> bool | None:
    flag = result.test_contaminated
    return None if flag is None else bool(flag)


def contamination_lines(result: RunResult) -> list[str]:
    """«Prueba contaminada: …» y su alcance. Con ``test_contamination_note`` (registro
    persistente de un estudio) la marca y su motivo salen de ese registro."""
    flag = _contaminated(result)
    note = result.test_contamination_note
    if not note:
        return [f"Prueba contaminada: {TEST_CONTAMINATED_TEXT[flag]}", TEST_HISTORY_NOTE]
    return [f"Prueba contaminada: {_STUDY_CONTAMINATED_WORD[flag]} — {note}", STUDY_REGISTRY_NOTE]


def _lower_first(text: str) -> str:
    return text[:1].lower() + text[1:]


def price_note(result: RunResult) -> str:
    types = {s.meta.price_type for s in result.series.values()}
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


def readme_txt(result: RunResult, excel_es: bool = False) -> str:
    an = result.analysis
    cfg = result.config
    synthetic = result.is_synthetic
    names = {base: file_name(result, base) for base in file_order(result)}
    lines: list[str] = [
        "LABORATORIO DE REVERSIÓN A LA MEDIA — EXPORTACIÓN DE UN ANÁLISIS DE PAR",
        "=" * 72,
        "",
    ]
    if synthetic:
        lines += [
            "*** DATOS SINTÉTICOS: generados por el laboratorio. NO son precios históricos. ***",
            "",
        ]
    lines += [
        f"AVISO: {DISCLAIMER}",
        "",
        f"Par analizado: {an.symbol_a} / {an.symbol_b}",
        f"Tipo de datos: {data_type(result)}",
        f"Estado del par: {STATUS_LABELS[an.status]}",
    ]
    if an.causes:
        lines.append("Causas del estado:")
        lines += [f"  - {c.message}" for c in an.causes]
    if an.discard_reasons:
        lines.append("¿Por qué se descartaría este par?")
        lines += [f"  - {c.message}" for c in an.discard_reasons]
    lines += [
        f"Hash de la configuración: {cfg.config_hash}",
        f"Versión del código: {cfg.code_version}",
        "",
        "SERIES",
        *_series_lines(result),
        "",
        "SEGMENTOS (fechas de corte congeladas en run_config.json)",
        *segment_lines(result),
        *contamination_lines(result),
        "",
    ]
    bt = next(iter(result.backtests.values()), None)
    if bt is not None:
        lines += [
            "PIERNAS DEL BACKTEST",
            f"- y (variable dependiente del spread): {bt.leg_y.symbol}",
            f"- x: {bt.leg_x.symbol}",
            f"- β = {_cell(bt.beta, False)}; spread {bt.spread_type.value}. Las columnas "
            "cantidad_y/cantidad_x y precio_y/precio_x del diario se refieren a estas piernas.",
            *(
                [
                    "- Ese β es el fijo de formación. En los segmentos recalibrados, β cambia por "
                    f"tramos ({names[RECALIBRATION_FILE]}) y cada cambio con una posición abierta "
                    f"ajusta la pierna x ({names[REBALANCE_FILE]})."
                ]
                if is_recalibrated(result)
                else []
            ),
            "",
        ]
    lines += recalibration_lines(result)
    lines += [
        "CONVENCIÓN DE EJECUCIÓN",
        EXECUTION_CONVENTION,
        "",
        "PRECIOS Y DIVIDENDOS",
        price_note(result),
        "",
        "ARCHIVOS",
        f"- {names[TRADES_FILE]}: una fila por operación y segmento (entradas, salidas, motivo, "
        "costes y PnL).",
        f"- {names[DAILY_FILE]}: serie diaria por segmento: z, estado, cantidades, precios, PnL "
        "bruto, costes por tipo, PnL neto, capital, exposición y apalancamiento.",
        f"- {names[STATS_FILE]}: pruebas estadísticas en formato largo (sección, elemento, campo, "
        "valor): validación, estado y causas, ADF/KPSS, Engle–Granger con p original y "
        "ajustado, estabilidad por ventanas, hedge ratio, OU, pronósticos y métricas.",
        *(
            [
                f"- {names[RECALIBRATION_FILE]}: tramos de la recalibración de β de cada segmento "
                "recalibrado: ventana de estimación, desde cuándo se aplica, α, β, validez "
                "(0 < b̂ < 1) y su motivo, ADF informativo y, solo en los tramos válidos, μ, "
                "σ_eq, λ y la vida media.",
                f"- {names[REBALANCE_FILE]}: un rebalanceo de β por fila: operación, tramo, fecha "
                "de ejecución, β anterior y nuevo, cambio de las cantidades, comisión y "
                "slippage. El ajuste se decide al cierre del primer día del tramo («aplica "
                "desde») y se ejecuta al cierre siguiente, así que su fecha es la sesión "
                "siguiente.",
            ]
            if is_recalibrated(result)
            else []
        ),
        f"- {names[REPORT_FILE]}: informe autocontenido para abrir en el navegador (funciona sin "
        "internet): estado del par y por qué se descartaría, fichas de las series, pruebas, OU, "
        "gráficos interactivos, métricas con su explicación y configuración.",
        f"- {names[CONFIG_FILE]}: configuración completa con su hash. Cargarlo reproduce el "
        "análisis con las mismas instantáneas de la caché local (sin volver a descargar).",
        f"- {names[README_FILE]}: este archivo.",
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
        "- Retornos, drawdown, % de aciertos y costes / PnL bruto se expresan como fracción "
        "(0.25 = 25 %).",
        "- Sin marcas de tiempo de generación: la misma configuración con los mismos datos "
        "produce exactamente los mismos archivos.",
    ]
    warnings = [*an.warnings, *result.notes]  # notas de procedencia (H28, H33)
    for _, b in _backtests(result):
        warnings += b.warnings + b.metrics.warnings
    warnings = list(dict.fromkeys(warnings))
    if warnings:
        lines += ["", "AVISOS", *[f"- {w}" for w in warnings]]
    lines += ["", f"AVISO: {DISCLAIMER}", ""]
    return "\n".join(lines)


# --------------------------------------------------------------------------- archivos


def export_files(result: RunResult, excel_es: bool = False) -> dict[str, bytes]:
    """{nombre_archivo: contenido} en orden fijo."""
    # Importación diferida: el informe HTML reutiliza los textos de este módulo (segmentos,
    # marca de la prueba, nota de precios) y lo importa.
    from mrlab.reporting.html_report import report_bytes

    contents = {
        TRADES_FILE: trades_csv(result, excel_es).encode("utf-8"),
        DAILY_FILE: daily_csv(result, excel_es).encode("utf-8"),
        STATS_FILE: stats_csv(result, excel_es).encode("utf-8"),
        REPORT_FILE: report_bytes(result),
        CONFIG_FILE: run_config_bytes(result.config),
        README_FILE: readme_txt(result, excel_es).encode("utf-8"),
    }
    order = file_order(result)
    if RECALIBRATION_FILE in order:  # solo con β recalibrado (sección C.6)
        contents[RECALIBRATION_FILE] = recalibrations_csv(result, excel_es).encode("utf-8")
        contents[REBALANCE_FILE] = rebalances_csv(result, excel_es).encode("utf-8")
    return {file_name(result, base): contents[base] for base in order}


def export_run(result: RunResult, out_dir: Path | str, excel_es: bool = False) -> list[Path]:
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    paths = []
    for name, content in export_files(result, excel_es).items():
        path = out / name
        path.write_bytes(content)
        paths.append(path)
    return paths


def export_zip_bytes(result: RunResult, excel_es: bool = False) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        for name, content in export_files(result, excel_es).items():
            info = zipfile.ZipInfo(name, date_time=ZIP_DATE_TIME)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.create_system = 3  # Unix, en cualquier sistema
            info.external_attr = 0o644 << 16
            zf.writestr(info, content)
    return buf.getvalue()
