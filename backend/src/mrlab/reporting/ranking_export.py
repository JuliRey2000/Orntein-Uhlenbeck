"""Exportación determinista del ranking de un universo (secciones A.7 y 15; decisiones H7, H8,
H24 y H29).

CONTRATO ``ranking_zip_bytes(result, weights=None, excel_es=False)``:
- ZIP con seis archivos en este orden: ``LEEME.txt`` (qué es, aviso, la familia y m, «nunca por
  PnL», sin la prueba, histórico o SINTÉTICO, pesos usados), ``ranking.csv`` (filas
  clasificadas: puesto, par, estado, s₁…s₆, w₁…w₆, puntaje, p original, p ajustado del universo y
  del par, vida media, β, σ_eq, Sharpe y operaciones de validación, «solo ilustrativo» y estado
  de la prueba), ``descartes.csv`` (par, estado, causas con código y texto, p, fracción de
  ventanas fallidas, cambio de signo), ``familia_fdr.csv`` (las 2N pruebas de la familia, con N
  pares, en orden canónico: par, dirección, p original y ajustado, rechazada),
  ``no_evaluados.csv`` (par, motivo y estudio) y ``ranking_config.json`` (``UniverseRankConfig`` con ``ranking_hash`` y
  ``code_version``; lo reproduce ``replay_universe``, H29).
- Mismo formato que la exportación de un par (``mrlab.reporting.export``, I4): CSV con «,» y
  punto decimal (o «;», coma decimal y BOM con ``excel_es``), números con ``format(.12g)``,
  ``tipo_datos`` en la primera columna, texto neutralizado contra fórmulas (G103), prefijo
  ``SINTETICO_`` en todos los archivos si alguna serie es sintética, y ZIP con fecha fija
  (1980-01-01), permisos 0644, sistema Unix y orden fijo, sin marcas de tiempo de generación.
- ``weights``: pesos aplicados. Si son distintos de los del cálculo, el ZIP reordena con
  ``reweight`` (sin recalcular nada), ``ranking_config.json`` guarda los pesos aplicados (y su
  hash cambia) y el LEEME lo dice («pesos aplicados distintos de los del cálculo»).
- Nombre: ``ranking_<hash8>.zip`` o ``SINTETICO_ranking_<hash8>.zip`` (``ranking_zip_name``),
  con el hash de la configuración exportada.

Precisiones de la implementación:
- Los CSV y el LEEME no llevan el hash del ranking ni los identificadores de las instantáneas
  (están en ``ranking_config.json``): con otra instantánea de los mismos precios solo cambian el
  nombre del ZIP y ``ranking_config.json``. Tampoco leen la prueba: con precios distintos solo en
  la prueba, el ZIP es idéntico byte a byte.
- La vida media solo se escribe con un OU válido (§17): ``ranking.csv`` (todas sus filas tienen
  permiso para operar, así que su OU es válido); ``descartes.csv`` no la lleva.
- ``no_evaluados.csv`` lleva los pares con la prueba reservada (``PERIODO_DE_PRUEBA_RESERVADO``,
  también los reservados durante el cálculo, con su nota) y, después, los pares con una serie no
  cargada (``SERIE_NO_CARGADA``).
- ``tipo_datos`` de una fila es el de su par (SINTETICO si alguna de sus series o de sus
  ejecutables lo es). La columna «Prueba» solo dice el estado del registro de estudios, nunca
  métricas (H7).
"""

from __future__ import annotations

import io
import zipfile
from typing import Any

from mrlab import DISCLAIMER
from mrlab.analysis.ranking import (
    COMPONENT_KEYS,
    COMPONENT_LABELS,
    RANKING_ORDER_NOTE,
    TEST_COLUMN_WARNING,
    RankingResult,
    ScoreWeights,
    TestColumn,
    ranking_config_bytes,
    reweight,
)
from mrlab.domain.models import DataOrigin
from mrlab.reporting.export import DATA_TYPE_COLUMN, SYNTHETIC_PREFIX, ZIP_DATE_TIME, _csv

README_FILE = "LEEME.txt"
RANKING_FILE = "ranking.csv"
DISCARDED_FILE = "descartes.csv"
FAMILY_FILE = "familia_fdr.csv"
NOT_EVALUATED_FILE = "no_evaluados.csv"
CONFIG_FILE = "ranking_config.json"
#: Archivos del ZIP del ranking, en orden.
FILE_ORDER = (
    README_FILE,
    RANKING_FILE,
    DISCARDED_FILE,
    FAMILY_FILE,
    NOT_EVALUATED_FILE,
    CONFIG_FILE,
)
#: Prefijo del nombre del ZIP (``ranking_<hash8>.zip``).
ZIP_PREFIX = "ranking_"
#: Aviso del LEEME cuando los pesos aplicados no son los del cálculo.
REWEIGHTED_NOTE = (
    "pesos aplicados distintos de los del cálculo: el orden y los puntajes de este archivo usan "
    "los pesos aplicados (los componentes s₁…s₆ son los del cálculo; no se recalculó nada)."
)

RANKING_COLUMNS = [
    DATA_TYPE_COLUMN,
    "puesto",
    "par",
    "serie_a",
    "serie_b",
    "direccion",
    "dependiente",
    "independiente",
    "estado",
    "estado_etiqueta",
    *[f"s_{k}" for k in COMPONENT_KEYS],
    *[f"w_{k}" for k in COMPONENT_KEYS],
    "puntaje",
    "p_original",
    "p_ajustado_universo",
    "p_ajustado_par",
    "vida_media",
    "unidad_vida_media",
    "beta",
    "sigma_eq",
    "coste_frente_a_banda",
    "sharpe_validacion",
    "operaciones_validacion",
    "muestra_insuficiente_validacion",
    "tramos_validos_validacion",
    "tramos_validacion",
    "validacion_no_simulada",
    "solo_ilustrativo",
    "motivos_ilustrativo",
    "motivos_descarte_codigos",
    "motivos_descarte",
    "estado_prueba",
    "estudio_prueba",
    "nota_prueba",
]
DISCARDED_COLUMNS = [
    DATA_TYPE_COLUMN,
    "par",
    "serie_a",
    "serie_b",
    "estado",
    "estado_etiqueta",
    "causas_codigos",
    "causas",
    "motivos_descarte_codigos",
    "motivos_descarte",
    "permiso_operar",
    "ou_valido",
    "direccion",
    "p_original",
    "p_ajustado_universo",
    "p_ajustado_par",
    "en_familia",
    "fuera_familia_codigo",
    "fuera_familia_motivo",
    "fraccion_ventanas_fallidas",
    "cambio_signo_beta",
    "estado_prueba",
    "estudio_prueba",
    "nota_prueba",
]
FAMILY_COLUMNS = [
    DATA_TYPE_COLUMN,
    "orden",
    "par",
    "serie_a",
    "serie_b",
    "direccion",
    "dependiente",
    "independiente",
    "p_original",
    "p_ajustado",
    "rechazada",
]
NOT_EVALUATED_COLUMNS = [
    DATA_TYPE_COLUMN,
    "par",
    "serie_a",
    "serie_b",
    "codigo",
    "motivo",
    "estudio",
    "nota",
]


# --------------------------------------------------------------------------- utilidades


def data_type(result: RankingResult) -> str:
    """HISTORICO o SINTETICO del ranking entero (SINTETICO si alguna serie lo es)."""
    return (DataOrigin.SYNTHETIC if result.synthetic else DataOrigin.HISTORICAL).value


def file_name(result: RankingResult, base: str) -> str:
    return f"{SYNTHETIC_PREFIX}{base}" if result.synthetic else base


def _applied(result: RankingResult, weights: ScoreWeights | None) -> RankingResult:
    return reweight(result, weights) if weights is not None else result


def ranking_basename(result: RankingResult, weights: ScoreWeights | None = None) -> str:
    """Nombre base del ZIP: ``[SINTETICO_]ranking_<hash8>`` con el hash de la configuración
    exportada (la de los pesos aplicados)."""
    exported = _applied(result, weights)
    digest = exported.config.ranking_hash or ""
    return file_name(result, f"{ZIP_PREFIX}{digest[:8]}")


def ranking_zip_name(result: RankingResult, weights: ScoreWeights | None = None) -> str:
    """Nombre del archivo ZIP: ``ranking_<hash8>.zip`` o ``SINTETICO_ranking_<hash8>.zip``."""
    return ranking_basename(result, weights) + ".zip"


def _series_origin(result: RankingResult) -> dict[str, bool]:
    """«proveedor:SÍMBOLO» → True si la serie (o su ejecutable) es sintética."""
    metas = {
        (m.provider.strip().lower(), m.symbol.strip().upper(), m.snapshot_id): m
        for m in result.config.series_meta
    }
    out: dict[str, bool] = {}
    for s in result.config.series:
        synthetic = False
        for ref in (s.ref, s.exec):
            if ref is None:
                continue
            ident = (ref.provider.strip().lower(), ref.symbol.strip().upper(), ref.snapshot_id)
            meta = metas.get(ident)
            synthetic = synthetic or (
                meta.is_synthetic if meta is not None else ident[0] == "synthetic"
            )
        out[f"{s.ref.provider.strip().lower()}:{s.ref.symbol.strip().upper()}"] = synthetic
    return out


def _pair_kind(origin: dict[str, bool], key: str) -> str:
    synthetic = False
    for leg in key.split("|"):
        provider = leg.split(":", 1)[0]
        synthetic = synthetic or origin.get(leg, provider == "synthetic")
    return (DataOrigin.SYNTHETIC if synthetic else DataOrigin.HISTORICAL).value


def _kind(synthetic: bool) -> str:
    return (DataOrigin.SYNTHETIC if synthetic else DataOrigin.HISTORICAL).value


def _test(column: TestColumn | None) -> list[Any]:
    if column is None:
        return [None, None, None]
    return [column.state, column.study_id, column.note]


# --------------------------------------------------------------------------- CSV


def ranking_csv(result: RankingResult, excel_es: bool = False) -> str:
    """Filas clasificadas en el orden del puntaje (con los pesos de ``result.config``)."""
    w = result.config.weights.as_dict()
    rows: list[list[Any]] = []
    for r in result.rows:
        v = r.validation
        rows.append(
            [
                _kind(r.synthetic),
                r.rank,
                f"{r.a}/{r.b}",
                r.a,
                r.b,
                r.direction,
                r.dependent,
                r.independent,
                r.status,
                r.status_label,
                *[r.components[k].value for k in COMPONENT_KEYS],
                *[w[k] for k in COMPONENT_KEYS],
                r.score,
                r.p_raw,
                r.p_adj_universe,
                r.p_adj_pair,
                r.half_life,
                r.time_unit,
                r.beta,
                r.sigma_eq,
                r.cost_ratio,
                v.sharpe if v is not None else None,
                v.n_trades if v is not None else None,
                v.insufficient_sample if v is not None else None,
                v.recalibration_valid if v is not None else None,
                v.recalibration_segments if v is not None else None,
                r.validation_error,
                r.illustrative_only,
                list(r.illustrative_reasons),
                [c.code for c in r.discard_reasons],
                [c.message for c in r.discard_reasons],
                *_test(r.test_column),
            ]
        )
    return _csv(RANKING_COLUMNS, rows, excel_es)


def discarded_csv(result: RankingResult, excel_es: bool = False) -> str:
    """Pares descartados en orden canónico, con todas sus causas."""
    rows: list[list[Any]] = []
    for d in result.discarded:
        exclusion = d.family_exclusion
        rows.append(
            [
                _kind(d.synthetic),
                f"{d.a}/{d.b}",
                d.a,
                d.b,
                d.status,
                d.status_label,
                [c.code for c in d.causes],
                [c.message for c in d.causes],
                [c.code for c in d.discard_reasons],
                [c.message for c in d.discard_reasons],
                d.strategy_allowed,
                d.ou_valid,
                d.direction,
                d.p_raw,
                d.p_adj_universe,
                d.p_adj_pair,
                d.in_family,
                exclusion.code if exclusion is not None else None,
                exclusion.message if exclusion is not None else None,
                d.frac_fail,
                d.beta_sign_change,
                *_test(d.test_column),
            ]
        )
    return _csv(DISCARDED_COLUMNS, rows, excel_es)


def family_csv(result: RankingResult, excel_es: bool = False) -> str:
    """Las 2N pruebas de la familia (N pares) en orden canónico (el de ``fdr_family``)."""
    origin = _series_origin(result)
    rows = [
        [
            _pair_kind(origin, t.pair_key),
            position,
            f"{t.a}/{t.b}",
            t.a,
            t.b,
            t.direction,
            t.dependent,
            t.independent,
            t.p_raw,
            t.p_adjusted,
            t.rejected,
        ]
        for position, t in enumerate(result.family_tests, start=1)
    ]
    return _csv(FAMILY_COLUMNS, rows, excel_es)


def not_evaluated_csv(result: RankingResult, excel_es: bool = False) -> str:
    """Pares no evaluados: prueba reservada por un estudio y, después, series no cargadas."""
    origin = _series_origin(result)
    rows: list[list[Any]] = [
        [
            _pair_kind(origin, n.pair_key),
            f"{n.a}/{n.b}",
            n.a,
            n.b,
            n.code,
            n.message,
            n.study_id,
            n.note,
        ]
        for n in result.not_evaluated
    ]
    for e in result.family.excluded:
        if e.code != "SERIE_NO_CARGADA":
            continue
        rows.append(
            [
                _pair_kind(origin, e.pair_key),
                f"{e.a}/{e.b}",
                e.a,
                e.b,
                e.code,
                e.message,
                None,
                None,
            ]
        )
    return _csv(NOT_EVALUATED_COLUMNS, rows, excel_es)


# --------------------------------------------------------------------------- LEEME


def _n(value: int) -> str:
    return f"{value:,}".replace(",", ".")


def _es(x: float) -> str:
    """Número del LEEME con coma decimal y sin ceros sobrantes (0,05; 0,25): el formato de
    máquina (punto decimal) queda solo en los CSV."""
    return format(x, ".12g").replace(".", ",")


def _weights_lines(weights: ScoreWeights) -> list[str]:
    w = weights.as_dict()
    return [f"  - {COMPONENT_LABELS[k]} ({k}): {_es(w[k])}" for k in COMPONENT_KEYS]


def _series_lines(result: RankingResult) -> list[str]:
    metas = {
        (m.provider.strip().lower(), m.symbol.strip().upper(), m.snapshot_id): m
        for m in result.config.series_meta
    }
    lines: list[str] = []
    for s in result.config.series:
        meta = metas.get(
            (s.ref.provider.strip().lower(), s.ref.symbol.strip().upper(), s.ref.snapshot_id)
        )
        name = f" — {meta.asset.name}" if meta is not None and meta.asset.name else ""
        origin = f"; tipo de datos: {meta.asset.origin.value}" if meta is not None else ""
        line = f"- {s.ref.symbol} ({s.ref.provider}){name}{origin}"
        if s.exec is not None:
            line += f"; se opera con {s.exec.symbol} ({s.exec.provider})"
        lines.append(line)
    for f in result.series_not_loaded:
        what = f" (su ejecutable {f.exec_symbol})" if f.exec_symbol else ""
        lines.append(
            f"- {f.symbol} ({f.provider}){what}: NO SE CARGÓ — {f.error.message} "
            f"[{f.error.code}]. Sus pares no se evaluaron."
        )
    return lines


def _split_lines(result: RankingResult) -> list[str]:
    s = result.split
    lines = [
        f"- Universo: {s.universe_start} a {s.universe_end}: {_n(s.n_universe)} fechas comunes "
        "(intersección de todas las series y de sus instrumentos ejecutables, sin rellenar días).",
        f"- Formación común: hasta el {s.train_end} ({_n(s.n_train)} fechas).",
        f"- Validación común: {s.validation_start} a {s.validation_end} "
        f"({_n(s.n_validation)} fechas).",
    ]
    if s.n_test > 0 and s.test_start is not None:
        lines.append(
            f"- Prueba común: {s.test_start} a {s.universe_end} ({_n(s.n_test)} fechas). El "
            "ranking no la mira: cada serie se cortó al final de la validación antes de analizar."
        )
    else:
        lines.append("- Sin periodo de prueba común: la división no lo reserva.")
    lines.append(
        "- Un par con calendario propio (por ejemplo, dos criptomonedas) tiene más observaciones "
        "entre las mismas fechas de corte."
    )
    return lines


def readme_txt(
    result: RankingResult, *, calc_weights: ScoreWeights | None = None, excel_es: bool = False
) -> str:
    """LEEME del ZIP. ``result`` ya ordenado con los pesos aplicados; ``calc_weights``: pesos del
    cálculo (por defecto ``result.weights``)."""
    calc = calc_weights or result.weights
    applied = result.config.weights
    names = {base: file_name(result, base) for base in FILE_ORDER}
    lines: list[str] = [
        "LABORATORIO DE REVERSIÓN A LA MEDIA — EXPORTACIÓN DE UN RANKING DE PARES",
        "=" * 72,
        "",
    ]
    if result.synthetic:
        lines += [
            "*** DATOS SINTÉTICOS: alguna serie fue generada por el laboratorio. NO son precios "
            "históricos. ***",
            "",
        ]
    lines += [
        f"AVISO: {DISCLAIMER}",
        "",
        "QUÉ ES",
        "Un ranking ordena los pares de un universo de series por evidencia estadística de "
        "cointegración y calidad del modelo OU, con pesos visibles. No es un consejo de inversión ni "
        "una predicción. Solo la prueba de un estudio es una medida honesta de un par.",
        "",
        f"Tipo de datos: {data_type(result)}",
        f"Identidad: el hash del ranking (ranking_hash), las instantáneas de cada serie y la "
        f"versión del código están en {names[CONFIG_FILE]}.",
        f"Pares del universo: {_n(result.n_pairs)}; clasificados: {_n(len(result.rows))}; "
        f"descartados: {_n(len(result.discarded))}; no evaluados: "
        f"{_n(len(result.not_evaluated))}.",
        "",
        "SERIES",
        *_series_lines(result),
        "",
        "DIVISIÓN COMÚN (fechas de corte congeladas en el archivo de configuración)",
        *_split_lines(result),
        "",
        "FAMILIA DE LA CORRECCIÓN POR PRUEBAS MÚLTIPLES",
        f"- {result.family.summary}",
        "- Cada par entra con sus dos direcciones (A sobre B y B sobre A): m = 2 × pares de la "
        "familia. El estado de cada par usa el p ajustado del universo; el p ajustado del par "
        "aislado (m = 2) es el que daría su análisis por separado.",
        f"- Nivel de decisión: α = {_es(result.family.alpha_level)}. Un par tiene evidencia de "
        f"cointegración si su p ajustado del universo es ≤ {_es(result.family.alpha_level)}. "
        "Comparar el p ajustado con α es aplicar la corrección con nivel q = α: α hace de q de "
        "la FDR (el campo fdr_q de la configuración no cambia ningún p ajustado).",
        "",
        "ORDEN Y PUNTAJE",
        f"- {RANKING_ORDER_NOTE}",
        "- Puntaje = Σ wᵢ·sᵢ, con seis componentes sᵢ entre 0 y 1 (s_cointegracion, "
        "s_estabilidad, s_vida_media, s_calidad_ou, s_costes, s_validacion). Desempate: p "
        "ajustado del universo y, después, los símbolos del par.",
        "- Clasificado = estado ✅ con la familia del universo y permiso para operar (OU válido y "
        "nada que bloquee la simulación). Los demás pares evaluados son descartes, con sus causas.",
        "- La validación de todos los pares se simula con los mismos umbrales y costes; nunca la "
        "formación ni la prueba.",
        "- Pesos del cálculo:",
        *_weights_lines(calc),
    ]
    if applied.as_dict() != calc.as_dict():
        lines += [
            f"- AVISO: {REWEIGHTED_NOTE}",
            "- Pesos aplicados en este archivo:",
            *_weights_lines(applied),
        ]
    lines += [
        "",
        "COLUMNA «PRUEBA»",
        "- Solo dice qué registran los estudios del par sobre el periodo de prueba común: sin "
        "estudio, pendiente (reservada), ejecutada (limpia) o contaminada. Nunca muestra métricas "
        "de la prueba ni la ejecuta, y no interviene en el puntaje ni en el orden.",
        f"- {TEST_COLUMN_WARNING}",
        "",
        "ARCHIVOS",
        f"- {names[README_FILE]}: este archivo.",
        f"- {names[RANKING_FILE]}: pares clasificados en el orden del puntaje: componentes "
        "s₁…s₆ y pesos w₁…w₆, puntaje, p original, p ajustado del universo y del par aislado, "
        "vida media (solo con OU válido), β, σ_eq, coste ida y vuelta frente a la banda, Sharpe y "
        "operaciones de validación, «solo ilustrativo» con sus motivos y estado de la prueba.",
        f"- {names[DISCARDED_FILE]}: pares descartados en orden canónico: estado, causas (código "
        "y texto), motivos de descarte, p, si está en la familia (y por qué no), fracción de "
        "ventanas fallidas y cambio de signo de β.",
        f"- {names[FAMILY_FILE]}: las m = 2N pruebas de la familia (N pares, dos por par) en orden canónico: "
        "dirección, p original, p ajustado y si se rechaza.",
        f"- {names[NOT_EVALUATED_FILE]}: pares no evaluados (prueba reservada por un estudio, "
        "también durante el cálculo, o una serie que no se cargó), con el motivo y el estudio.",
        f"- {names[CONFIG_FILE]}: configuración del ranking con su hash (ranking_hash) y la "
        "versión del código. Enviarlo a POST /api/universe/rank/replay vuelve a calcular el mismo "
        "ranking con las mismas instantáneas de la caché local.",
        "",
        "FORMATO",
        (
            "- CSV para Excel en español: separador «;», coma decimal, UTF-8 con BOM, fin de "
            "línea LF."
            if excel_es
            else "- CSV: separador «,», punto decimal, UTF-8 sin BOM, fin de línea LF."
        ),
        "- Números con hasta 12 cifras significativas; una celda vacía significa «sin valor».",
        f"- Cada fila lleva la columna {DATA_TYPE_COLUMN} (HISTORICO o SINTETICO) de su par.",
        "- Listas dentro de una celda separadas por « | ».",
        "- Sin marcas de tiempo de generación: el mismo ranking con los mismos datos produce "
        "exactamente los mismos archivos.",
    ]
    if result.notes:
        lines += ["", "NOTAS DEL RANKING", *[f"- {n}" for n in result.notes]]
    lines += ["", f"AVISO: {DISCLAIMER}", ""]
    return "\n".join(lines)


# --------------------------------------------------------------------------- archivos


def ranking_export_files(
    result: RankingResult, weights: ScoreWeights | None = None, excel_es: bool = False
) -> dict[str, bytes]:
    """{nombre_archivo: contenido} en el orden de ``FILE_ORDER``, con los pesos aplicados."""
    exported = _applied(result, weights)
    contents = {
        README_FILE: readme_txt(exported, calc_weights=result.weights, excel_es=excel_es).encode(
            "utf-8"
        ),
        RANKING_FILE: ranking_csv(exported, excel_es).encode("utf-8"),
        DISCARDED_FILE: discarded_csv(exported, excel_es).encode("utf-8"),
        FAMILY_FILE: family_csv(exported, excel_es).encode("utf-8"),
        NOT_EVALUATED_FILE: not_evaluated_csv(exported, excel_es).encode("utf-8"),
        CONFIG_FILE: ranking_config_bytes(exported.config),
    }
    return {file_name(result, base): contents[base] for base in FILE_ORDER}


def ranking_zip_bytes(
    result: RankingResult, weights: ScoreWeights | None = None, excel_es: bool = False
) -> bytes:
    """ZIP determinista: entradas en orden fijo, fecha (1980-01-01), sistema y permisos fijos."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        for name, content in ranking_export_files(result, weights, excel_es).items():
            info = zipfile.ZipInfo(name, date_time=ZIP_DATE_TIME)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.create_system = 3  # Unix, en cualquier sistema
            info.external_attr = 0o644 << 16
            zf.writestr(info, content)
    return buf.getvalue()
