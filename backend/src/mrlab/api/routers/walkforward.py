"""Avance por ventanas de un par (walk-forward 504/126/126; fase 4, WP8c; sección B.6 y decisiones
H13–H17, H30 y H34).

CONTRATO:
- POST /walkforward  WalkForwardRequest {config: RunConfigIn} → 202 JobAccepted: trabajo de tipo
  «avance_por_ventanas» (``run_walkforward``) con progreso por ventana («Ventana 3 de 5:
  estimación AAAA-MM-DD…AAAA-MM-DD.»). Resultado: ``WalkForwardResult`` en GET
  /api/jobs/{job_id} → result, discriminado por ``kind = «avance_por_ventanas»``.
- POST /walkforward/export  WalkForwardExportRequest {config, excel_es} → ZIP determinista
  (``walkforward_zip_bytes``: LEEME.txt, ventanas.csv, diario.csv, operaciones.csv y
  avance_config.json; prefijo SINTETICO_ si procede). Se recalcula de forma síncrona con la misma
  petición (unos 0,1 s por ventana).

Contrato de errores (único, H13):
- 400 síncrono, ANTES de crear el trabajo o de cargar una serie, para lo que no depende de los
  datos (``WalkForwardRequest.core_config`` → ``check_walkforward_config``):
  PRUEBA_SOLO_EN_ESTUDIO, RECALIBRACION_NO_DISPONIBLE_EN_AVANCE y CONFIGURACION_ANALISIS_INVALIDA
  (mínimo de formación o ventana de estabilidad > 504), además de la configuración inválida
  (umbrales, recalibración mal formada, familia mal formada). 422 si la petición no valida,
  también si trae los tamaños de ventana (E y V son fijos).
- Error tipado del trabajo (estado «error», ``error.code``) para lo que necesita los datos:
  PERIODO_DE_PRUEBA_RESERVADO (guarda F25), VENTANAS_INSUFICIENTES, DIVISION_INCOHERENTE y los
  errores al cargar las series. La exportación, síncrona, los devuelve como respuesta HTTP (400
  los tres primeros; los de datos con su código HTTP de siempre).

Ninguna ruta ejecuta ni muestra el periodo de prueba: las series se cortan al final de la
validación antes de calcular nada.
"""

from __future__ import annotations

from collections.abc import Callable

from fastapi import APIRouter, Depends, Response

from mrlab.analysis.walkforward import (
    WALKFORWARD_KIND,
    WF_ESTIMATION_OBS,
    WF_EVALUATION_OBS,
    run_walkforward,
)
from mrlab.api.dto import (
    WalkForwardExportRequest,
    WalkForwardRequest,
    WalkForwardResult,
    walkforward_result,
)
from mrlab.api.jobs import ProgressCallback
from mrlab.api.routers.analysis import ANALYSIS_RESPONSES
from mrlab.api.routers.backtest import JobAccepted
from mrlab.api.routers.exports import ZIP_MEDIA_TYPE, content_disposition
from mrlab.api.schemas import (
    ANALYSIS_CODES,
    ERROR_RESPONSES,
    SPLIT_CODES,
    STRATEGY_CODES,
    bad_request,
    codes_text,
    job_errors,
)
from mrlab.api.state import AppState, get_state
from mrlab.data.service import DataService
from mrlab.reporting.run_config import RunConfig
from mrlab.reporting.walkforward_export import (
    FILE_ORDER,
    walkforward_basename,
    walkforward_zip_bytes,
)
from mrlab.studies import StudyStore

router = APIRouter(tags=["avance por ventanas"])

ACCEPTED = "Trabajo creado."
E, V = WF_ESTIMATION_OBS, WF_EVALUATION_OBS

# --------------------------------------------------------------------------- códigos (F45)

#: 400 síncronos: no dependen de los datos y se comprueban antes de crear el trabajo (B.1, B.6).
WALKFORWARD_CODES: dict[str, str] = {
    "PRUEBA_SOLO_EN_ESTUDIO": (
        "include_test = true: el avance recorre solo formación y validación; la prueba se "
        "ejecuta una vez, dentro de un estudio"
    ),
    "RECALIBRACION_NO_DISPONIBLE_EN_AVANCE": (
        "strategy.beta_recalibration no es null: el avance ya re-estima α y β en cada ventana"
    ),
    "CONFIGURACION_ANALISIS_INVALIDA": (
        f"analysis.min_train_obs o analysis.stability_window mayores que {E}: cada ventana "
        f"estima con {E} observaciones y todas saldrían ⛔ o sin estabilidad; o "
        + ANALYSIS_CODES["CONFIGURACION_ANALISIS_INVALIDA"]
    ),
}
#: Errores que dependen de los datos: error del trabajo en POST /walkforward y 400 en la
#: exportación (síncrona).
WALKFORWARD_DATA_CODES: dict[str, str] = {
    "PERIODO_DE_PRUEBA_RESERVADO": (
        "un estudio del mismo par, con la prueba aún sin ejecutar, reserva fechas de formación "
        "+ validación de esta configuración: decisión F25"
    ),
    "VENTANAS_INSUFICIENTES": (
        f"el rango tiene menos de {E} + {V} = {E + V} observaciones comunes; el mensaje dice "
        "cuántas hay"
    ),
    "DIVISION_INCOHERENTE": "config.frozen_split no coincide con las fechas del par: F39",
}
#: Errores al cargar las series (con su código HTTP en la exportación).
LOAD_CODES: dict[str, str] = {
    "SIMBOLO_SIN_DATOS": "el proveedor no tiene datos del símbolo",
    "SIN_DATOS_EN_RANGO": "no hay datos en el rango pedido",
    "SNAPSHOT_NO_ENCONTRADO": "la instantánea fijada no está en la caché",
    "PROVEEDOR_DESCONOCIDO": "el proveedor no existe o no está habilitado",
    "DATOS_INSUFICIENTES": "las fechas comunes no alcanzan para la división",
    "ERROR_RED": "sin conexión con el proveedor",
    "LIMITE_PETICIONES": "el proveedor limitó las peticiones",
}
#: Errores del trabajo de avance (estado «error»; F45).
WALKFORWARD_JOB_CODES: dict[str, str] = {
    **WALKFORWARD_DATA_CODES,
    **LOAD_CODES,
    "ERROR_INTERNO": "error inesperado del servidor, sin trazas",
}

FIXED_WINDOWS_NOTE = (
    f"Las ventanas son fijas ({E} observaciones de estimación y {V} de evaluación, paso {V}): "
    "un cuerpo con estimation_obs, evaluation_obs, step, E o V en cualquier nivel (la raíz, "
    "config o un objeto anidado como config.costs) responde 422."
)

WALKFORWARD_RESPONSES = {
    **{k: v for k, v in ERROR_RESPONSES.items() if k in (422, 500)},
    400: bad_request(
        ("Códigos propios del avance", WALKFORWARD_CODES),
        ("Códigos de la estrategia", STRATEGY_CODES),
        ("Códigos de la división", SPLIT_CODES),
        note=(
            "Se comprueban antes de crear el trabajo y sin cargar ninguna serie. Los errores que "
            "dependen de los datos terminan el trabajo (ver la descripción de la ruta)."
        ),
    ),
}
EXPORT_ZIP_DESCRIPTION = (
    "Archivo ZIP determinista con "
    + ", ".join(FILE_ORDER[:-1])
    + f" y {FILE_ORDER[-1]} (nombre avance_<A>_<B>.zip, o SINTETICO_avance_<A>_<B>.zip con "
    "datos SINTÉTICOS; también los archivos llevan el prefijo)."
)
EXPORT_RESPONSES = {
    200: {
        "content": {ZIP_MEDIA_TYPE: {"schema": {"type": "string", "format": "binary"}}},
        "description": EXPORT_ZIP_DESCRIPTION,
    },
    **{k: v for k, v in ANALYSIS_RESPONSES.items() if k != 400},
    400: bad_request(
        ("Códigos propios del avance", WALKFORWARD_CODES),
        ("Códigos que dependen de los datos (aquí síncronos)", WALKFORWARD_DATA_CODES),
        ("Códigos de la estrategia", STRATEGY_CODES),
        ("Códigos de la división", SPLIT_CODES),
        note=(
            "Los errores al cargar las series responden con su código HTTP habitual: "
            "SIMBOLO_SIN_DATOS y SNAPSHOT_NO_ENCONTRADO 404, SIN_DATOS_EN_RANGO y "
            "DATOS_INSUFICIENTES 422, PROVEEDOR_DESCONOCIDO 400, LIMITE_PETICIONES 429, ERROR_RED "
            "503 y otros fallos del proveedor 502."
        ),
    ),
}


# --------------------------------------------------------------------------- trabajo


def _label(config: RunConfig) -> str:
    pair = config.pair
    a = pair.a.symbol + (f" (opera {pair.exec_a.symbol})" if pair.exec_a else "")
    b = pair.b.symbol + (f" (opera {pair.exec_b.symbol})" if pair.exec_b else "")
    return f"{a} / {b}"


def walkforward_job(
    config: RunConfig, data: DataService, studies: StudyStore
) -> Callable[[ProgressCallback], WalkForwardResult]:
    """Función del trabajo: ``run_walkforward`` (con la guarda F25 de ``studies``) y su DTO.
    ``report`` recibe el progreso por ventana del núcleo; lanza si se pidió cancelar."""

    def run(report: ProgressCallback) -> WalkForwardResult:
        return walkforward_result(run_walkforward(config, data, studies, report))

    return run


# --------------------------------------------------------------------------- rutas


@router.post(
    "/walkforward",
    response_model=JobAccepted,
    status_code=202,
    summary="Avance por ventanas de un par (en segundo plano)",
    description=(
        "Crea un trabajo de tipo «avance_por_ventanas» que recorre la formación y la validación "
        "de la configuración (todos los datos si la fracción de prueba es 0) con ventanas fijas "
        f"ancladas al final: cada ventana de estimación de {E} observaciones vuelve a elegir la "
        "dirección y re-estima α, β y el OU, y el tramo de evaluación siguiente, de "
        f"{V} observaciones, se simula con esos parámetros, sin posición inicial, con el capital "
        "inicial y cerrando la posición su último día. La prueba fuera de muestra nunca se usa: "
        "solo se ejecuta en un estudio. Consulta el progreso (ventana a ventana) y el resultado "
        "(WalkForwardResult) en GET /api/jobs/{job_id}; cancélalo con DELETE /api/jobs/{job_id}. "
        + FIXED_WINDOWS_NOTE
        + " "
        + job_errors(WALKFORWARD_JOB_CODES)
        + " Una ventana que no opera no es un error: lleva su causa (not_traded_code)."
    ),
    response_description=ACCEPTED,
    responses=WALKFORWARD_RESPONSES,
)
def walkforward(req: WalkForwardRequest, state: AppState = Depends(get_state)) -> JobAccepted:
    config = req.core_config()  # 400 en español antes de crear el trabajo (B.1, B.6)
    label = _label(config)
    job = state.jobs.submit(
        WALKFORWARD_KIND,
        walkforward_job(config, state.data, state.studies),
        title=f"Avance por ventanas: {label}",
    )
    return JobAccepted(
        job_id=job.id,
        status=job.status,
        status_url=f"/api/jobs/{job.id}",
        message=(
            f"Avance por ventanas de {label} en curso. Consulta el progreso en /api/jobs/{job.id}."
        ),
    )


@router.post(
    "/walkforward/export",
    summary="Exportar un avance por ventanas (ZIP)",
    description=(
        "Recalcula el avance por ventanas con la misma petición que POST /api/walkforward (más "
        "el formato de los CSV) y devuelve un ZIP determinista: "
        + ", ".join(FILE_ORDER[:-1])
        + f" y {FILE_ORDER[-1]} (la configuración base con su hash y, como dato informativo, "
        f"los tamaños fijos {E}/{V}). Fecha, permisos y orden fijos: la misma configuración con "
        "los mismos datos da los mismos bytes. Repite las comprobaciones previas y la guarda del "
        "periodo de prueba reservado (F25); como es síncrona, los errores que en el trabajo "
        "serían del trabajo responden aquí 400: "
        + codes_text(WALKFORWARD_DATA_CODES)
        + ". "
        + FIXED_WINDOWS_NOTE
    ),
    response_class=Response,
    response_description=EXPORT_ZIP_DESCRIPTION,
    responses=EXPORT_RESPONSES,
)
def export_walkforward(
    req: WalkForwardExportRequest, state: AppState = Depends(get_state)
) -> Response:
    config = req.core_config()  # mismas comprobaciones previas que POST /walkforward
    run = run_walkforward(config, state.data, state.studies)
    return Response(
        content=walkforward_zip_bytes(run, req.excel_es),
        media_type=ZIP_MEDIA_TYPE,
        headers={
            "Content-Disposition": content_disposition(
                "attachment", f"{walkforward_basename(run)}.zip"
            )
        },
    )
