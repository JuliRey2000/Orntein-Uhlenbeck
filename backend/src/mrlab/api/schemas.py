"""DTO compartidos de la API y utilidades de serialización (contrato estable).

Convenciones de la API:
- JSON con claves en inglés (código) y textos para el usuario en español.
- Fechas ISO ``AAAA-MM-DD``. NaN/±inf → ``null`` (JSON no admite NaN).
- Series temporales en formato columnar: ``{"dates": [...], "values": [...]}``.
- Toda respuesta de análisis, backtest o simulación lleva ``disclaimer`` (aviso
  educativo) y ``synthetic`` (True si interviene algún dato SINTÉTICO).
"""

from __future__ import annotations

import math
from collections.abc import Iterable, Mapping
from typing import Any

import numpy as np
import pandas as pd
from pydantic import BaseModel, Field

from mrlab import DISCLAIMER


class ErrorBody(BaseModel):
    """Error de la API: código estable, mensaje en español y detalles."""

    code: str = Field(description="Código estable del error (para programas)")
    message: str = Field(description="Mensaje en español para el usuario")
    details: dict[str, Any] = Field(
        default_factory=dict,
        description="Datos adicionales del error (p. ej. «campos» con cada dato no válido).",
    )


class ErrorResponse(BaseModel):
    """Formato único de los errores de la API."""

    error: ErrorBody = Field(description="Error con código estable y mensaje en español.")


#: Respuestas de error documentadas en OpenAPI para todos los endpoints.
ERROR_RESPONSES: dict[int | str, dict[str, Any]] = {
    400: {"model": ErrorResponse, "description": "Configuración o petición inválida"},
    404: {"model": ErrorResponse, "description": "Recurso no encontrado"},
    422: {"model": ErrorResponse, "description": "Datos no válidos o análisis bloqueado"},
    500: {"model": ErrorResponse, "description": "Error interno inesperado"},
    502: {"model": ErrorResponse, "description": "Fallo del proveedor de datos externo"},
}

# --------------------------------------------------------------------------- códigos de error
#
# Cada ruta documenta en la descripción de su 400 (y, si crea un trabajo, en su descripción) los
# códigos propios que puede devolver, en español (decisiones F45 y H25). Los catálogos de abajo
# son ``código → cuándo ocurre``; ``bad_request`` y ``job_errors`` los convierten en texto.

#: Códigos del periodo de prueba (sección 8.1; decisiones F25 y F39).
TEST_PERIOD_CODES: dict[str, str] = {
    "PERIODO_DE_PRUEBA_RESERVADO": (
        "las fechas que se mostrarían incluyen la prueba, aún no ejecutada, de un estudio del "
        "mismo par: decisión F25"
    ),
    "PRUEBA_YA_MOSTRADA": (
        "al crear un estudio: su prueba cae en fechas que otro estudio del par ya mostró como "
        "formación o validación"
    ),
    "DIVISION_INCOHERENTE": "frozen_split no coincide con los datos: F39",
    "PRUEBA_SOLO_EN_ESTUDIO": "include_test fuera de un estudio",
}

#: Códigos de la estrategia: umbrales y recalibración de β (decisiones H18 y H25).
STRATEGY_CODES: dict[str, str] = {
    "UMBRALES_INCONSISTENTES": "los umbrales no cumplen salida < entrada < stop",
    "CONFIGURACION_ESTRATEGIA_INVALIDA": (
        "strategy.beta_recalibration fuera de rango: la ventana entre 60 y 2.520 observaciones "
        "y al menos max(60, 2·(maxlag + 2) + 31), y la frecuencia entre 1 y la ventana"
    ),
    "RECALIBRACION_CON_Z_MOVIL": (
        "strategy.beta_recalibration con zscore_mode = «movil»: con β recalibrado cada tramo "
        "tiene su propio z"
    ),
}

#: Códigos de la división (desde la fase 1; documentados en los 400 desde la revisión de la
#: fase 4): toda ruta que recibe ``analysis.split``.
SPLIT_CODES: dict[str, str] = {
    "DIVISION_INVALIDA": (
        "analysis.split con proporciones de formación, validación y prueba que no suman 1"
    ),
}

#: Códigos del análisis: familia del ranking en el análisis de un par (decisiones H9 y H25).
ANALYSIS_CODES: dict[str, str] = {
    "CONFIGURACION_ANALISIS_INVALIDA": (
        "analysis.fdr_family mal formada: ranking_hash de 64 caracteres hexadecimales y un número "
        "par de p-values en [0, 1], entre 4 y 870, con los del par en las posiciones 0 y 1"
    ),
    "FAMILIA_FDR_NO_COINCIDE": (
        "los p-values de las posiciones 0 y 1 de analysis.fdr_family no coinciden con los que da "
        "el análisis del par: la familia es de otro par o de otros datos"
    ),
}

#: Códigos al consultar o exportar el resultado de un trabajo (decisión H36, tabla de A.7).
JOB_RESULT_CODES: dict[str, str] = {
    "TRABAJO_NO_ENCONTRADO": "404: el trabajo no existe o se descartó por antigüedad",
    "TRABAJO_DE_OTRO_TIPO": "400: el trabajo existe pero es de otro tipo",
    "TRABAJO_NO_TERMINADO": "409: el trabajo aún está pendiente o en curso",
    "TRABAJO_SIN_RESULTADO": "409: el trabajo se canceló o terminó con error",
}

BAD_REQUEST_INTRO = "Configuración o petición inválida."


def codes_text(codes: Mapping[str, str]) -> str:
    """«A (cuándo), B (cuándo) y C (cuándo)»."""
    items = [f"{code} ({when})" for code, when in codes.items()]
    if len(items) <= 1:
        return "".join(items)
    return ", ".join(items[:-1]) + " y " + items[-1]


def error_response(description: str) -> dict[str, Any]:
    """Respuesta de error documentada con el formato único ``ErrorResponse``."""
    return {"model": ErrorResponse, "description": description}


def bad_request(*groups: tuple[str, Mapping[str, str]], note: str = "") -> dict[str, Any]:
    """400 documentado con los códigos propios de la ruta (F45, H25), por grupos.

    ``bad_request(("Códigos del periodo de prueba", TEST_PERIOD_CODES), note="…")`` →
    «Configuración o petición inválida. Códigos del periodo de prueba: A (…) y B (…). …»."""
    parts = [BAD_REQUEST_INTRO]
    parts += [f"{title}: {codes_text(codes)}." for title, codes in groups if codes]
    if note:
        parts.append(note)
    return error_response(" ".join(parts))


def job_errors(codes: Mapping[str, str]) -> str:
    """Frase para la descripción de una ruta que crea un trabajo: los errores que puede dejar
    el trabajo (estado «error», en GET /api/jobs/{job_id} → error.code; F45, H25)."""
    return (
        "Errores del trabajo (estado «error»; su código está en GET /api/jobs/{job_id} → "
        f"error.code): {codes_text(codes)}."
    )


#: 400 de las operaciones que ejecutan un par (análisis, backtest, comparación, exportación,
#: estudios). Incluye los códigos de la fase 4 que ya pueden llegar por RunConfigIn.
RUN_400: dict[str, Any] = bad_request(
    ("Códigos propios del periodo de prueba", TEST_PERIOD_CODES),
    ("Códigos de la estrategia", STRATEGY_CODES),
    ("Códigos del análisis", ANALYSIS_CODES),
    ("Códigos de la división", SPLIT_CODES),
    note=(
        "En /backtest/compare, los errores que dependen de los datos (PERIODO_DE_PRUEBA_RESERVADO, "
        "DIVISION_INCOHERENTE y FAMILIA_FDR_NO_COINCIDE) llegan en el campo error de cada fila; "
        "los demás rechazan la petición entera."
    ),
)

#: 400 de PUT /studies/{id}/config: cambios de la estrategia y del análisis. La familia del
#: ranking se comprueba con los datos fijados del estudio, como al crearlo (decisión H55).
STUDY_CONFIG_400: dict[str, Any] = bad_request(
    (
        "Códigos propios",
        {
            "DIVISION_CONGELADA": "se intentó cambiar analysis.split: la división está congelada",
            **STRATEGY_CODES,
            **ANALYSIS_CODES,
            **SPLIT_CODES,
        },
    ),
    note=(
        "Un cambio del análisis que conserva analysis.fdr_family repite el análisis de "
        "formación con los datos fijados del estudio antes de guardar, la misma comprobación "
        "que al crearlo: si la familia ya no es la de este par con estos datos (o no lo fue "
        "nunca), responde FAMILIA_FDR_NO_COINCIDE y el estudio no cambia. Para analizar el par "
        "con su familia propia, envía analysis.fdr_family = null."
    ),
)


class Educational(BaseModel):
    """Campos comunes a toda respuesta con resultados."""

    disclaimer: str = DISCLAIMER
    synthetic: bool = Field(False, description="True si algún dato usado es SINTÉTICO")


class SeriesOut(BaseModel):
    """Serie temporal en formato columnar."""

    dates: list[str] = Field(description="Fechas (AAAA-MM-DD).")
    values: list[float | None] = Field(description="Valores (null si no hay dato o no es finito).")


class ColumnsOut(BaseModel):
    """Tabla columnar: ``columns[nombre] = lista``; todas las listas miden lo mismo."""

    columns: dict[str, list[Any]] = Field(
        description="Columnas de la tabla: nombre → lista de valores (fechas AAAA-MM-DD; null si no hay dato)."
    )


def clean_float(x: Any) -> float | None:
    """float JSON-seguro: NaN/±inf/None → None."""
    if x is None:
        return None
    try:
        f = float(x)
    except (TypeError, ValueError):
        return None
    return f if math.isfinite(f) else None


def _iso(ts: Any) -> str:
    return pd.Timestamp(ts).date().isoformat()


def series_out(s: pd.Series | None) -> SeriesOut | None:
    if s is None:
        return None
    return SeriesOut(
        dates=[_iso(t) for t in s.index], values=[clean_float(v) for v in s.to_numpy()]
    )


def _clean_cell(v: Any) -> Any:
    if v is None:
        return None
    if isinstance(v, (pd.Timestamp, np.datetime64)):
        return _iso(v)
    if hasattr(v, "isoformat") and not isinstance(v, str):
        return v.isoformat()
    if isinstance(v, (bool, np.bool_)):
        return bool(v)
    if isinstance(v, (int, np.integer)):
        return int(v)
    if isinstance(v, (float, np.floating)):
        return clean_float(v)
    if isinstance(v, (str,)):
        return v
    try:
        if pd.isna(v):
            return None
    except (TypeError, ValueError):
        pass
    return str(v)


def frame_columns(df: pd.DataFrame | None, index_name: str = "date") -> ColumnsOut | None:
    """DataFrame → tabla columnar. Si el índice es de fechas, se incluye como ``index_name``."""
    if df is None:
        return None
    cols: dict[str, list[Any]] = {}
    if isinstance(df.index, pd.DatetimeIndex) and index_name not in df.columns:
        cols[index_name] = [_iso(t) for t in df.index]
    for name in df.columns:
        cols[str(name)] = [_clean_cell(v) for v in df[name].tolist()]
    return ColumnsOut(columns=cols)


def any_synthetic(flags: Iterable[bool]) -> bool:
    return any(bool(f) for f in flags)
