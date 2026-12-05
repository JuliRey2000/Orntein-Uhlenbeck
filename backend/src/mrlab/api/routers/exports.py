"""Exportación reproducible y reproducción desde run_config.json (sección 15).

CONTRATO:
- POST /export  ExportRequest {config: RunConfig, excel_es: bool=False} → application/zip
  (export_zip_bytes) con Content-Disposition: attachment; filename="<base>.zip" (prefijo
  SINTETICO_ si hay datos sintéticos). include_test=True → 400 (la prueba se exporta desde el
  estudio). Misma configuración + misma caché → mismos bytes.
- POST /runs/replay  multipart file=run_config.json (+ excel_es) → ZIP reproducido EXACTAMENTE
  (solo caché, nunca descarga: si falta una instantánea → 404 SNAPSHOT_NO_ENCONTRADO en
  español). Un run_config con include_test=True solo se reproduce si el registro persistente de
  estudios tiene esa ejecución de la prueba (es una reproducción, no una nueva evaluación); la
  marca de contaminación y su nota salen de ese registro, no del archivo.
- POST /runs/replay/json  mismo, pero devuelve AnalysisOut + BacktestOut en JSON (para la UI).
- POST /report  ReportRequest {config: RunConfig} → text/html (el mismo informe.html del ZIP,
  ``mrlab.reporting.html_report``) con Content-Disposition: inline; filename="informe.html"
  (prefijo SINTETICO_ si hay datos sintéticos). Mismas reglas que /export: include_test=True →
  400 PRUEBA_SOLO_EN_ESTUDIO y periodo de prueba reservado → 400 (F25).
- Helpers públicos ``zip_response(result, excel_es) -> Response`` y
  ``report_response(result) -> Response`` reutilizables por studies.py.

Precisiones de la implementación:
- Reproducir exige que TODAS las series del run_config.json estén fijadas a una instantánea
  (``snapshot_id``): sin ella habría que descargar, y reproducir nunca descarga en silencio
  (400 RUN_CONFIG_SIN_INSTANTANEAS).
- Un run_config.json con ``include_test = true`` solo se reproduce si algún estudio de este
  servidor (también eliminado) registra una ejecución REAL de la prueba con ese mismo hash
  (``StudyStore.replay_test``; decisión F26). El ``test_history`` del archivo no sirve como
  prueba: está fuera del hash y lo escribe el usuario. Si no hay registro → 400
  PRUEBA_SOLO_EN_ESTUDIO. Con registro, la reproducción usa el historial, la marca y la nota del
  estudio, y el ZIP se llama como el del estudio (``<base>_estudio_<id>.zip``): es el mismo ZIP
  que GET /studies/{id}/export con la misma configuración.
- Sin la prueba, la reproducción respeta el periodo de prueba reservado de los estudios del mismo
  par cuya prueba aún no se ejecutó (400 PERIODO_DE_PRUEBA_RESERVADO; decisión F25).
- El archivo se lee con un límite de tamaño (``max_upload_mb``) y se verifica como
  ``load_run_config`` (``parse_run_config``): un archivo editado después de exportarlo se rechaza
  (RUN_CONFIG_HASH_DISTINTO).
- El informe se sirve «inline» (el navegador lo abre; «Guardar como» propone el nombre del ZIP)
  con la misma política de seguridad de contenido que lleva dentro (CSP: nada externo, sin
  conexiones) y ``X-Content-Type-Options: nosniff``. Son los mismos bytes que el informe.html del
  ZIP de esa configuración.
"""

from __future__ import annotations

from urllib.parse import quote

from fastapi import APIRouter, Depends, File, Form, UploadFile
from pydantic import BaseModel, ConfigDict, Field
from starlette.responses import Response

from mrlab.analysis.runner import RunResult, run_pair
from mrlab.api.dto import AnalysisOut, BacktestOut, RunConfigIn, analysis_out, backtest_out
from mrlab.api.routers.analysis import RUN_RESPONSES, run_without_test
from mrlab.api.routers.data import UploadLimitRoute, max_upload_bytes, read_limited
from mrlab.api.schemas import ErrorResponse
from mrlab.api.state import AppState, get_state
from mrlab.domain.errors import ConfigError
from mrlab.reporting.export import REPORT_FILE, export_basename, export_zip_bytes, file_name
from mrlab.reporting.html_report import CONTENT_SECURITY_POLICY, report_bytes
from mrlab.reporting.run_config import RunConfig, parse_run_config

router = APIRouter(tags=["exportación"])
#: Rutas con archivo: el tamaño del cuerpo se limita antes de recibirlo entero (ver data.py).
_upload_router = APIRouter(route_class=UploadLimitRoute)

ZIP_MEDIA_TYPE = "application/zip"
ZIP_DESCRIPTION = (
    "Archivo ZIP con operaciones.csv, diario.csv, pruebas_estadisticas.csv, informe.html, "
    "run_config.json y LEEME.txt (prefijo SINTETICO_ en todos si los datos son sintéticos)."
)
HTML_MEDIA_TYPE = "text/html"
REPORT_DESCRIPTION = (
    "Informe HTML autocontenido en español: el mismo informe.html que va dentro del ZIP (prefijo "
    "SINTETICO_ si los datos son sintéticos). Funciona sin internet: lleva plotly.js incrustado "
    "y no carga nada externo."
)
ZIP_RESPONSES = {
    200: {
        "content": {ZIP_MEDIA_TYPE: {"schema": {"type": "string", "format": "binary"}}},
        "description": ZIP_DESCRIPTION,
    },
    **{k: v for k, v in RUN_RESPONSES.items() if k != 200},
}
REPORT_RESPONSES = {
    200: {
        "content": {HTML_MEDIA_TYPE: {"schema": {"type": "string"}}},
        "description": REPORT_DESCRIPTION,
    },
    **{k: v for k, v in RUN_RESPONSES.items() if k != 200},
}
#: Reproducir: solo caché (sin errores del proveedor) y un archivo con tamaño máximo.
REPLAY_RESPONSES = {
    **{k: v for k, v in ZIP_RESPONSES.items() if k not in (429, 502, 503)},
    413: {"model": ErrorResponse, "description": "El archivo supera el tamaño máximo"},
}


def content_disposition(kind: str, name: str) -> str:
    """Cabecera Content-Disposition con nombre ASCII y, si hace falta, ``filename*`` UTF-8."""
    ascii_name = name.encode("ascii", "replace").decode("ascii").replace("?", "_").replace('"', "")
    disposition = f'{kind}; filename="{ascii_name}"'
    if ascii_name != name:
        disposition += f"; filename*=UTF-8''{quote(name)}"
    return disposition


def zip_response(result: RunResult, excel_es: bool = False, suffix: str = "") -> Response:
    """ZIP determinista de la exportación como descarga (``<base><suffix>.zip``)."""
    name = f"{export_basename(result)}{suffix}.zip"
    return Response(
        content=export_zip_bytes(result, excel_es),
        media_type=ZIP_MEDIA_TYPE,
        headers={"Content-Disposition": content_disposition("attachment", name)},
    )


def report_response(result: RunResult) -> Response:
    """Informe HTML determinista (los mismos bytes que el informe.html del ZIP)."""
    return Response(
        content=report_bytes(result),
        media_type=HTML_MEDIA_TYPE,
        headers={
            "Content-Disposition": content_disposition("inline", file_name(result, REPORT_FILE)),
            "Content-Security-Policy": CONTENT_SECURITY_POLICY,
            "X-Content-Type-Options": "nosniff",
        },
    )


# --------------------------------------------------------------------------- exportar


class ExportRequest(BaseModel):
    """Configuración a exportar y formato de los CSV."""

    model_config = ConfigDict(extra="forbid")

    config: RunConfigIn = Field(description="Configuración (include_test debe ser false).")
    excel_es: bool = Field(
        False,
        description=(
            "CSV para Excel en español: separador «;», coma decimal y UTF-8 con BOM. Por defecto, "
            "separador «,» y punto decimal."
        ),
    )


@router.post(
    "/export",
    summary="Exportar un análisis (ZIP)",
    description=(
        "Ejecuta el análisis y el backtest de formación y validación con la configuración dada y "
        "devuelve un ZIP reproducible: operaciones, serie diaria, pruebas estadísticas, informe "
        "HTML autocontenido (el de /api/report), run_config.json (con su hash y las instantáneas "
        "de datos usadas) y LEEME.txt. La misma "
        "configuración con la misma caché produce exactamente los mismos bytes. Cada fila indica "
        "si los datos son históricos o SINTÉTICOS. La prueba no se exporta desde aquí "
        "(include_test = true → 400): se exporta desde su estudio."
    ),
    response_class=Response,
    response_description=ZIP_DESCRIPTION,
    responses=ZIP_RESPONSES,
)
def export(req: ExportRequest, state: AppState = Depends(get_state)) -> Response:
    result = run_without_test(req.config, "La exportación", state)
    return zip_response(result, req.excel_es)


# --------------------------------------------------------------------------- informe HTML


class ReportRequest(BaseModel):
    """Configuración del informe."""

    model_config = ConfigDict(extra="forbid")

    config: RunConfigIn = Field(description="Configuración (include_test debe ser false).")


@router.post(
    "/report",
    summary="Informe HTML de un análisis",
    description=(
        "Ejecuta el análisis y el backtest de formación y validación con la configuración dada y "
        "devuelve el informe HTML autocontenido en español: estado del par y por qué se "
        "descartaría, fichas de las series, validación, pruebas ADF/KPSS y Engle–Granger, α y β, "
        "modelo OU (solo si es válido), gráficos interactivos, métricas con su explicación y "
        "configuración (hash, versión del código, instantáneas). Es exactamente el informe.html "
        "del ZIP de /api/export con la misma configuración (mismos bytes) y funciona sin "
        "internet. Las mismas reglas que la exportación: la prueba no se muestra desde aquí "
        "(include_test = true → 400 PRUEBA_SOLO_EN_ESTUDIO); el informe con la prueba se obtiene "
        "desde su estudio (GET /api/studies/{id}/report)."
    ),
    response_class=Response,
    response_description=REPORT_DESCRIPTION,
    responses=REPORT_RESPONSES,
)
def report(req: ReportRequest, state: AppState = Depends(get_state)) -> Response:
    result = run_without_test(req.config, "El informe", state)
    return report_response(result)


# --------------------------------------------------------------------------- reproducir


def _unpinned(config: RunConfig) -> list[str]:
    refs = {
        "a": config.pair.a,
        "b": config.pair.b,
        "exec_a": config.pair.exec_a,
        "exec_b": config.pair.exec_b,
    }
    return [
        f"{ref.symbol} ({role})"
        for role, ref in refs.items()
        if ref is not None and not ref.snapshot_id
    ]


def _replay(file: UploadFile, state: AppState) -> tuple[RunResult, str]:
    """(resultado, sufijo del nombre del ZIP)."""
    settings = state.settings
    content = read_limited(file.file, max_upload_bytes(settings), settings)
    config = parse_run_config(content, file.filename or "run_config.json")
    missing = _unpinned(config)
    if missing:
        raise ConfigError(
            "El run_config.json no fija la instantánea de datos (snapshot_id) de: "
            f"{', '.join(missing)}. Reproducir exige exactamente los mismos precios y el "
            "laboratorio nunca vuelve a descargar en silencio. Usa el run_config.json que exportó "
            "el laboratorio, o analiza el par con /api/pairs/analyze para obtener una "
            "configuración fijada.",
            code="RUN_CONFIG_SIN_INSTANTANEAS",
            details={"series": missing},
        )
    if config.include_test:
        study, result = state.studies.replay_test(config, state.data)
        return result, f"_estudio_{study.id[:8]}"
    result = run_pair(config, state.data)
    state.studies.guard_reserved_test(result)
    return result, ""


REPLAY_FILE = File(
    ...,
    description="run_config.json exportado por el laboratorio (con o sin prefijo SINTETICO_).",
)
REPLAY_EXCEL = Form(
    False, description="CSV para Excel en español (separador «;», coma decimal, BOM)."
)


@_upload_router.post(
    "/runs/replay",
    summary="Reproducir un run_config.json (ZIP)",
    description=(
        "Reproduce exactamente un análisis exportado a partir de su run_config.json, usando SOLO "
        "las instantáneas de la caché local (nunca descarga): con la misma caché, el ZIP es "
        "idéntico byte a byte al original. Si falta una instantánea responde 404 "
        "(SNAPSHOT_NO_ENCONTRADO). Un archivo modificado después de exportarlo se rechaza. Un "
        "run_config.json que incluye la prueba solo se reproduce si un estudio de este servidor "
        "registra esa ejecución de la prueba (si no → 400 PRUEBA_SOLO_EN_ESTUDIO): no es una "
        "evaluación nueva, y la marca de prueba contaminada y su motivo salen del registro del "
        "estudio, no del archivo. En ese caso el ZIP es el mismo que exporta el estudio."
    ),
    response_class=Response,
    response_description=ZIP_DESCRIPTION,
    responses=REPLAY_RESPONSES,
)
def replay(
    file: UploadFile = REPLAY_FILE,
    excel_es: bool = REPLAY_EXCEL,
    state: AppState = Depends(get_state),
) -> Response:
    result, suffix = _replay(file, state)
    return zip_response(result, excel_es, suffix=suffix)


class ReplayOut(BaseModel):
    """Reproducción de un run_config.json en JSON (para la interfaz)."""

    analysis: AnalysisOut = Field(description="Análisis del par reproducido.")
    backtest: BacktestOut = Field(description="Backtest reproducido (con la prueba si la incluía).")
    test_included: bool = Field(description="True si el run_config.json incluía la prueba.")
    test_contaminated: bool | None = Field(
        None,
        description=(
            "Prueba contaminada según el registro persistente del estudio (null si no incluye la "
            "prueba)."
        ),
    )
    test_contamination_note: str | None = Field(
        None, description="Origen y motivo de la marca, según el registro del estudio."
    )


@_upload_router.post(
    "/runs/replay/json",
    response_model=ReplayOut,
    summary="Reproducir un run_config.json (JSON)",
    description=(
        "Igual que /runs/replay, pero devuelve el análisis y el backtest en JSON para mostrarlos "
        "en la interfaz. Solo usa la caché local (nunca descarga)."
    ),
    response_description="Respuesta correcta.",
    responses={k: v for k, v in REPLAY_RESPONSES.items() if k != 200},
)
def replay_json(
    file: UploadFile = REPLAY_FILE,
    state: AppState = Depends(get_state),
) -> ReplayOut:
    result, _ = _replay(file, state)
    return ReplayOut(
        analysis=analysis_out(result),
        backtest=backtest_out(result),
        test_included=result.test_included,
        test_contaminated=result.test_contaminated,
        test_contamination_note=result.test_contamination_note,
    )


router.include_router(_upload_router)
