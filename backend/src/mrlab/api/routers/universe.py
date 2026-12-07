"""Ranking de un universo de series (fase 4, WP8b; decisiones H3–H11, H21, H29 y H36).

CONTRATO:
- POST /universe/rank  UniverseRankRequest → 202 JobAccepted: trabajo de tipo «ranking»
  (``rank_universe``) con progreso por par. Las comprobaciones previas (de 2 a 30 series, sin
  duplicados, dirección automática, sin familia fijada, validación > 0, pesos válidos) se hacen
  ANTES de crear el trabajo: 400 en español. Un ranking a la vez: ``JobManager.submit(…,
  exclusive_kind="ranking")`` comprueba y encola bajo el mismo lock (400 RANKING_EN_CURSO).
- POST /universe/rank/replay  UniverseRankConfigIn (la forma exacta de ranking_config.json) →
  202 JobAccepted: verifica la versión del esquema y el hash, exige las instantáneas fijadas y
  reproduce el ranking con la división congelada (``replay_universe``). Misma regla de un
  ranking a la vez.
- GET /universe/synthetic → SyntheticUniverseOut: las 14 series del universo SINTÉTICO de
  demostración y la verdad de su generador (la interfaz la muestra solo después del ranking).
- POST /universe/rank/{job_id}/export  UniverseRankExportRequest → ZIP determinista de 6
  archivos (``ranking_zip_bytes``), con los errores de la tabla de A.7 (404, 400, 409, 409).

El trabajo devuelve el ``RankingResult`` del núcleo; la API lo sirve como el ``RankingResult`` de
``api/dto.py`` (con el aviso educativo) en GET /api/jobs/{job_id} → result, discriminado por
``kind = «ranking»``. Ninguna ruta usa el periodo de prueba: el ranking corta las series en
el fin de la validación común y la prueba solo se ejecuta en un estudio.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from fastapi import APIRouter, Depends, Response

from mrlab.analysis.ranking import (
    RANKING_CONFIG_NAME,
    RANKING_KIND,
    RankingRequest,
    RankingResult,
    UniverseRankConfig,
    rank_universe,
    replay_request,
    replay_universe,
    verify_ranking_config,
)
from mrlab.api.dto import (
    MAX_UNIVERSE_SERIES,
    SyntheticUniverseOut,
    UniverseRankConfigIn,
    UniverseRankExportRequest,
    UniverseRankRequest,
    synthetic_universe_out,
)
from mrlab.api.dto import RankingResult as RankingResultOut
from mrlab.api.jobs import ProgressCallback
from mrlab.api.routers.backtest import JobAccepted
from mrlab.api.routers.exports import ZIP_MEDIA_TYPE, content_disposition
from mrlab.api.routers.jobs import JOB_ID
from mrlab.api.schemas import (
    ERROR_RESPONSES,
    JOB_RESULT_CODES,
    SPLIT_CODES,
    STRATEGY_CODES,
    bad_request,
    codes_text,
    error_response,
    job_errors,
)
from mrlab.api.state import AppState, get_state
from mrlab.data.service import DataService
from mrlab.data.validation import format_int
from mrlab.domain.errors import ConfigError
from mrlab.reporting.ranking_export import FILE_ORDER, ranking_zip_bytes, ranking_zip_name
from mrlab.reporting.run_config import SeriesRef
from mrlab.studies import StudyStore

router = APIRouter(tags=["ranking"])

OK = "Respuesta correcta."
ACCEPTED = "Trabajo creado."
#: Símbolos que se nombran en el título del trabajo.
TITLE_SYMBOLS = 6

# --------------------------------------------------------------------------- códigos (F45)

#: 400 de POST /universe/rank, comprobados antes de crear el trabajo (A.1, H25, H36).
RANK_CODES: dict[str, str] = {
    "UNIVERSO_INSUFICIENTE": "menos de 2 series",
    "UNIVERSO_DUPLICADO": "una serie repetida: mismo proveedor y símbolo",
    "CONFIGURACION_ANALISIS_INVALIDA": (
        "analysis.direction fijada, cuando en el ranking la dirección es automática; "
        "analysis.fdr_family no nula, porque la familia la crea el ranking; o "
        "analysis.split.validation = 0, porque el ranking puntúa la validación"
    ),
    "PESOS_INVALIDOS": "algún peso negativo o no finito, o pesos que no suman 1 ± 1e-9",
    "RANKING_EN_CURSO": "ya hay un ranking pendiente o en curso: se calcula un ranking a la vez",
    "PRUEBA_SOLO_EN_ESTUDIO": "include_test = true: el ranking nunca usa el periodo de prueba",
}
#: 400 propios de POST /universe/rank/replay, en el orden en que se comprueban (H29).
REPLAY_CODES: dict[str, str] = {
    "RANKING_CONFIG_VERSION_DESCONOCIDA": "schema_version distinto de 1; se comprueba primero",
    "RANKING_CONFIG_HASH_DISTINTO": (
        "ranking_hash no coincide con el recalculado: el archivo se modificó después de exportarlo"
    ),
    "RANKING_CONFIG_INVALIDO": (
        "alguna serie o ejecutable sin snapshot_id: la reproducción exige las instantáneas fijadas"
    ),
    **{k: v for k, v in RANK_CODES.items() if k != "PRUEBA_SOLO_EN_ESTUDIO"},
}
#: Errores del trabajo de ranking (estado «error»).
RANK_JOB_CODES: dict[str, str] = {
    "UNIVERSO_INSUFICIENTE": "se cargaron menos de 2 series; los errores de carga van en details",
    "UNIVERSO_SIN_HISTORIAL_COMUN": (
        "las fechas comunes de todas las series y sus ejecutables no llegan al mínimo de "
        "formación; nombra la serie cuya retirada alarga la historia común "
        "(details.serie_que_acorta) o, si todas tienen las mismas fechas, la formación mínima "
        "que bastaría (details.formacion_minima)"
    ),
    "CONFIGURACION_ANALISIS_INVALIDA": "la validación común queda vacía",
    "ERROR_INTERNO": "error inesperado del servidor, sin trazas",
}
REPLAY_JOB_CODES: dict[str, str] = {
    "SNAPSHOT_NO_ENCONTRADO": (
        "alguna instantánea fijada no está en la caché (o la serie no se carga por otro motivo, "
        "con el código de ese fallo): la reproducción se detiene y nombra las series que faltan, "
        "en lugar de clasificar un universo menor con otra familia y otro hash (decisión H53)"
    ),
    "DIVISION_INCOHERENTE": (
        "las fechas de corte congeladas no coinciden con las series fijadas; con instantáneas "
        "fijadas solo ocurre con archivos manipulados"
    ),
    **{k: v for k, v in RANK_JOB_CODES.items() if k != "CONFIGURACION_ANALISIS_INVALIDA"},
}
#: 400 de la exportación (tabla de A.7).
EXPORT_400_CODES: dict[str, str] = {
    "TRABAJO_DE_OTRO_TIPO": "el trabajo existe pero no es un ranking",
    "PESOS_INVALIDOS": "los pesos del cuerpo no son válidos, como en POST /universe/rank",
}

ROW_ERRORS_NOTE = (
    "Un par que no se puede calcular no detiene el trabajo: queda en «discarded» con su causa "
    "(CALCULO_NO_POSIBLE). Una serie que no se carga va a «series_not_loaded»."
)

RANK_RESPONSES = {
    **{k: v for k, v in ERROR_RESPONSES.items() if k in (422, 500)},
    400: bad_request(
        ("Códigos propios del ranking", RANK_CODES),
        ("Códigos de la estrategia", STRATEGY_CODES),
        ("Códigos de la división", SPLIT_CODES),
        note=(
            f"Con más de {MAX_UNIVERSE_SERIES} series la petición no valida (422, lista "
            "demasiado larga)."
        ),
    ),
}
REPLAY_RESPONSES = {
    **{k: v for k, v in ERROR_RESPONSES.items() if k in (422, 500)},
    400: bad_request(
        ("Códigos propios de la reproducción", REPLAY_CODES),
        ("Códigos de la estrategia", STRATEGY_CODES),
        ("Códigos de la división", SPLIT_CODES),
    ),
}
EXPORT_ZIP_DESCRIPTION = (
    "Archivo ZIP determinista con "
    + ", ".join(FILE_ORDER[:-1])
    + f" y {FILE_ORDER[-1]} (nombre ranking_<hash8>.zip, o SINTETICO_ranking_<hash8>.zip si "
    "alguna serie es SINTÉTICA)."
)
EXPORT_RESPONSES = {
    200: {
        "content": {ZIP_MEDIA_TYPE: {"schema": {"type": "string", "format": "binary"}}},
        "description": EXPORT_ZIP_DESCRIPTION,
    },
    400: bad_request(("Códigos propios", EXPORT_400_CODES)),
    404: error_response(
        f"TRABAJO_NO_ENCONTRADO: {JOB_RESULT_CODES['TRABAJO_NO_ENCONTRADO'].removeprefix('404: ')}"
        f" (vuelve a calcularlo enviando {RANKING_CONFIG_NAME} a POST /api/universe/rank/replay)."
    ),
    409: error_response(
        "El trabajo no tiene resultado que exportar. Códigos: "
        + codes_text(
            {
                code: when.removeprefix("409: ")
                for code, when in JOB_RESULT_CODES.items()
                if when.startswith("409")
            }
        )
        + "."
    ),
    **{k: v for k, v in ERROR_RESPONSES.items() if k in (422, 500)},
}


# --------------------------------------------------------------------------- trabajos


def _title(series: list[SeriesRef]) -> str:
    symbols = [ref.symbol.strip() for ref in series]
    shown = ", ".join(symbols[:TITLE_SYMBOLS]) + (", …" if len(symbols) > TITLE_SYMBOLS else "")
    return f"Ranking de {len(symbols)} series: {shown}"


def ranking_detail(result: dict[str, Any]) -> str | None:
    """Resumen de un ranking terminado para GET /api/jobs: «ranking 1a2b3c4d · 5 pares
    clasificados de 91 · m = 182». Dos rankings del mismo universo con otra configuración se
    distinguen por su hash; la pestaña 8 lo muestra junto al título."""
    ranking_hash = str((result.get("config") or {}).get("ranking_hash") or "")[:8]
    if not ranking_hash:
        return None
    n_rows = len(result.get("rows") or [])
    n_pairs = int(result.get("n_pairs") or 0)
    m = (result.get("family") or {}).get("m")
    rows = "par clasificado" if n_rows == 1 else "pares clasificados"
    text = f"ranking {ranking_hash} · {format_int(n_rows)} {rows} de {format_int(n_pairs)}"
    return f"{text} · m = {format_int(int(m))}" if m is not None else text


def _accepted(job_id: str, n_series: int, what: str) -> JobAccepted:
    n_pairs = n_series * (n_series - 1) // 2
    return JobAccepted(
        job_id=job_id,
        status="pendiente",
        status_url=f"/api/jobs/{job_id}",
        message=(
            f"{what} de {n_series} series ({n_pairs} pares) en curso. Consulta el progreso en "
            f"/api/jobs/{job_id}."
        ),
    )


def ranking_job(
    req: RankingRequest, data: DataService, studies: StudyStore
) -> Callable[[ProgressCallback], RankingResult]:
    """Función del trabajo: ``rank_universe`` con el progreso por par del núcleo."""

    def run(report: ProgressCallback) -> RankingResult:
        return rank_universe(req, data, studies, report)

    return run


def replay_job(
    config: UniverseRankConfig, data: DataService, studies: StudyStore
) -> Callable[[ProgressCallback], RankingResult]:
    """Función del trabajo de reproducción: ``replay_universe`` (división congelada)."""

    def run(report: ProgressCallback) -> RankingResult:
        return replay_universe(config, data, studies, report)

    return run


def _require_pinned(config: UniverseRankConfig) -> None:
    """La reproducción usa exactamente los datos del cálculo: cada serie y cada ejecutable con su
    instantánea fijada. Si no, 400 RANKING_CONFIG_INVALIDO (un archivo exportado siempre la
    tiene)."""
    missing = [
        ref.symbol
        for s in config.series
        for ref in (s.ref, s.exec)
        if ref is not None and not (ref.snapshot_id or "").strip()
    ]
    if missing:
        listed = ", ".join(f"«{symbol}»" for symbol in missing)
        raise ConfigError(
            f"El archivo {RANKING_CONFIG_NAME} no es válido: {listed} no tiene instantánea "
            "fijada (snapshot_id), así que no se reproducirían los mismos datos. Vuelve a "
            "exportar el ranking desde el laboratorio o calcúlalo con POST /api/universe/rank.",
            code="RANKING_CONFIG_INVALIDO",
            details={"path": RANKING_CONFIG_NAME, "sin_instantanea": missing},
        )


# --------------------------------------------------------------------------- rutas


@router.post(
    "/universe/rank",
    response_model=JobAccepted,
    status_code=202,
    summary="Ranking de un universo (en segundo plano)",
    description=(
        "Crea un trabajo de tipo «ranking» que analiza todos los pares del universo (de 2 a "
        f"{MAX_UNIVERSE_SERIES} series) con la misma configuración, corrige los p-values con la "
        "familia de TODOS los pares y direcciones (m = 2 × pares en la familia) y ordena los "
        "pares con evidencia por un puntaje compuesto con pesos visibles: evidencia estadística "
        "y calidad del modelo, nunca PnL retrospectivo. Usa solo formación y validación: las "
        "series se cortan en el fin de la validación común y el periodo de prueba solo se "
        "ejecuta en un estudio. Consulta el progreso (par por par) y el resultado "
        "(RankingResult) en GET /api/jobs/{job_id}; cancélalo con DELETE /api/jobs/{job_id}. "
        "Se calcula un ranking a la vez. " + job_errors(RANK_JOB_CODES) + " " + ROW_ERRORS_NOTE
    ),
    response_description=ACCEPTED,
    responses=RANK_RESPONSES,
)
def rank(req: UniverseRankRequest, state: AppState = Depends(get_state)) -> JobAccepted:
    request = req.to_core()  # comprobaciones previas: 400 en español, sin crear el trabajo
    job = state.jobs.submit(
        RANKING_KIND,
        ranking_job(request, state.data, state.studies),
        title=_title([s.ref for s in request.series]),
        exclusive_kind=RANKING_KIND,
        describe=ranking_detail,
    )
    return _accepted(job.id, len(request.series), "Ranking")


@router.post(
    "/universe/rank/replay",
    response_model=JobAccepted,
    status_code=202,
    summary="Reproducir un ranking desde ranking_config.json",
    description=(
        f"Reproduce un ranking a partir del {RANKING_CONFIG_NAME} de su ZIP, enviado tal cual "
        "como cuerpo JSON. Antes de crear el trabajo comprueba, en este orden, la versión del "
        "esquema, el hash (ranking_hash) y que todas las series tengan su instantánea fijada. "
        "El trabajo usa las mismas instantáneas y la división común CONGELADA del archivo "
        "(cut_dates), sin recalcularla; code_version y series_meta son informativos. Con la "
        "misma caché y la misma versión del código, el ZIP del ranking reproducido es idéntico "
        "byte a byte. Se calcula un ranking a la vez. " + job_errors(REPLAY_JOB_CODES)
    ),
    response_description=ACCEPTED,
    responses=REPLAY_RESPONSES,
)
def replay(cfg: UniverseRankConfigIn, state: AppState = Depends(get_state)) -> JobAccepted:
    config = verify_ranking_config(cfg.to_core())
    _require_pinned(config)
    request = replay_request(config)  # mismas comprobaciones previas que /universe/rank
    job = state.jobs.submit(
        RANKING_KIND,
        replay_job(config, state.data, state.studies),
        title="Reproducción: " + _title([s.ref for s in request.series]),
        exclusive_kind=RANKING_KIND,
        describe=ranking_detail,
    )
    return _accepted(job.id, len(request.series), "Reproducción del ranking")


@router.get(
    "/universe/synthetic",
    response_model=SyntheticUniverseOut,
    summary="Universo SINTÉTICO de demostración y su verdad",
    description=(
        "Universo de demostración con datos SINTÉTICOS (no son precios históricos de ningún "
        "activo): sus 14 series del proveedor «synthetic», listas para POST /api/universe/rank "
        "sin conexión, y la verdad del generador: qué pares están cointegrados por construcción "
        "(8 de 91), con su λ, su vida media y su β reales, y qué enseña cada grupo. Sirve para "
        "comparar DESPUÉS del ranking los descubrimientos verdaderos y falsos: la interfaz la "
        "muestra solo tras calcularlo."
    ),
    response_description=OK,
    responses={500: ERROR_RESPONSES[500]},
)
def synthetic_universe() -> SyntheticUniverseOut:
    return synthetic_universe_out()


@router.post(
    "/universe/rank/{job_id}/export",
    summary="Exportar un ranking (ZIP)",
    description=(
        "ZIP determinista del resultado de un trabajo de ranking terminado: "
        + ", ".join(FILE_ORDER[:-1])
        + f" y {FILE_ORDER[-1]} (con su hash, para reproducirlo con POST "
        "/api/universe/rank/replay). Fecha fija, permisos y orden fijos: el mismo resultado da "
        "los mismos bytes. Con otros pesos, el ZIP reordena las filas sin recalcular nada y lo "
        "dice en el LEEME. Cada fila indica si los datos son históricos o SINTÉTICOS. Errores "
        "(tabla de A.7): " + codes_text(JOB_RESULT_CODES) + "; y PESOS_INVALIDOS (400)."
    ),
    response_class=Response,
    response_description=EXPORT_ZIP_DESCRIPTION,
    responses=EXPORT_RESPONSES,
)
def export_ranking(
    req: UniverseRankExportRequest,
    job_id: str = JOB_ID,
    state: AppState = Depends(get_state),
) -> Response:
    result = RankingResultOut.model_validate(state.jobs.finished_result(job_id, RANKING_KIND))
    weights = req.weights
    return Response(
        content=ranking_zip_bytes(result, weights, req.excel_es),
        media_type=ZIP_MEDIA_TYPE,
        headers={
            "Content-Disposition": content_disposition(
                "attachment", ranking_zip_name(result, weights)
            )
        },
    )
