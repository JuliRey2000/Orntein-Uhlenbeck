"""Estudios: congelar una configuración y ejecutar la prueba fuera de muestra (una vez).

CONTRATO, sobre mrlab.studies.StudyStore:
- POST /studies  StudyCreate {config: RunConfig, name: str = ""} → StudyOut (201).
- GET /studies → list[StudySummaryOut] {id, name, symbols, created_at, updated_at,
  test_viewed, contaminated}.
- GET /studies/{id} → StudyOut {study (Study), test_viewed, contaminated, contamination_reason,
  note (español sobre la regla de la prueba)}.
- PUT /studies/{id}/config  StudyUpdate {strategy?, costs?, analysis?, threshold_tuning?} →
  StudyOut. Si la prueba ya se vio y cambian parámetros, la respuesta incluye el aviso de
  contaminación.
- POST /studies/{id}/test → StudyTestOut {study: StudyOut, backtest: BacktestOut (con el
  segmento "prueba"), contaminated, contamination_text (texto veraz en español)}.
- GET /studies/{id}/export?excel_es=false → ZIP (ver exports.py) del estudio; incluye la prueba
  solo si ya se ejecutó (en este estudio); refleja la contaminación.
- GET /studies/{id}/report → text/html: el informe.html de ese mismo ZIP (con la prueba solo si
  ya se ejecutó en este estudio, y su marca de contaminación).
- DELETE /studies/{id} → 204.
Ids inválidos o inexistentes → 404 ESTUDIO_NO_ENCONTRADO en español.

Precisiones de la implementación:
- PUT /studies/{id}/config cambia SOLO los campos enviados de cada sección (los demás conservan
  su valor actual) y valida la sección completa resultante; los datos del par, las instantáneas
  y la división no cambian (cambiar «analysis.split» → 400 DIVISION_CONGELADA).
- Revisión de la fase 4 (decisión H55): la mezcla con la configuración guardada ocurre DENTRO
  del lock del estudio (``StudyStore.apply_config_update``), así que dos PUT simultáneos de la
  misma sección no se pisan; y un cambio del análisis que conserva ``analysis.fdr_family``
  repite el análisis de formación con los datos fijados antes de guardar (400
  FAMILIA_FDR_NO_COINCIDE y el estudio no cambia), la misma comprobación que POST /studies.
- StudyOut lleva ``contamination_text`` (texto veraz para la interfaz) y, en las respuestas a un
  cambio de PARÁMETROS hecho después de ver la prueba (última entrada del historial con
  ``after_test`` y ``kind = "parametros"``), ``warning`` con el aviso de contaminación.
- ``StudyUpdate.threshold_tuning`` (fase 4, sección D.3 y decisiones H28 y H33): procedencia de
  los umbrales. Si el campo NO se envía, el registro se conserva; con un registro, lo SUSTITUYE;
  con ``null`` explícito, se borra (``StudyStore.update_config`` con ``KEEP``, el registro o
  ``None``). Por sí solo no es un cambio de parámetros: no contamina la prueba, no muestra el
  aviso y queda en el historial como «procedencia de los umbrales actualizada»
  (``kind = "procedencia"``). Los umbrales que lo acompañen cuentan como siempre.
- La exportación del estudio se descarga como ``<base>_estudio_<8 primeros caracteres del
  id>.zip``.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Path, Query
from pydantic import BaseModel, ConfigDict, Field, ValidationError, create_model
from starlette.responses import Response

from mrlab.analysis.pair_pipeline import AnalysisConfig
from mrlab.api.dto import (
    ANALYSIS_FIELDS,
    STRATEGY_EXTRA_FIELDS,
    AnalysisConfigIn,
    BacktestOut,
    CostParamsIn,
    RunConfigIn,
    StrategyParamsIn,
    ThresholdTuningRecordIn,
    backtest_out,
    core_config,
    to_core,
)
from mrlab.api.errors import json_safe, validation_summary
from mrlab.api.openapi_models import EducationalOut
from mrlab.api.routers.analysis import RUN_RESPONSES
from mrlab.api.routers.exports import (
    REPORT_DESCRIPTION,
    REPORT_RESPONSES,
    ZIP_DESCRIPTION,
    ZIP_RESPONSES,
    report_response,
    zip_response,
)
from mrlab.api.schemas import ERROR_RESPONSES, RUN_400, STUDY_CONFIG_400
from mrlab.api.state import AppState, get_state
from mrlab.domain.models import DataOrigin
from mrlab.reporting.run_config import RunConfig, ThresholdTuningRecord
from mrlab.strategy.params import CostParams, StrategyParams
from mrlab.studies import KEEP, STUDY_RULE_NOTE, Study, contamination_text

router = APIRouter(tags=["estudios"])

OK = "Respuesta correcta."
STUDY_ID = Path(..., description="Identificador del estudio (32 caracteres hexadecimales).")
STUDY_RESPONSES = {k: v for k, v in ERROR_RESPONSES.items() if k in (400, 404, 422, 500)}
#: Ejecutar o exportar un estudio: su 400 documenta los códigos del periodo de prueba.
STUDY_RUN_RESPONSES = {**STUDY_RESPONSES, 400: RUN_400}


# --------------------------------------------------------------------------- modelos


class StudyCreate(BaseModel):
    """Configuración a congelar y nombre opcional del estudio."""

    model_config = ConfigDict(extra="forbid")

    config: RunConfigIn = Field(
        description=(
            "Configuración del par (include_test debe ser false: la prueba se ejecuta después, "
            "una sola vez, con POST /api/studies/{id}/test)."
        )
    )
    name: str = Field("", max_length=120, description="Nombre del estudio (por defecto «A / B»).")


class StudyDocOut(Study):
    """Estudio guardado: configuración congelada, ejecuciones de la prueba y cambios."""

    model_config = ConfigDict(
        json_schema_extra={
            "description": (
                "Estudio guardado en data/studies/ (sobrevive a reinicios): configuración "
                "congelada, cada ejecución de la prueba y cada cambio de configuración."
            )
        }
    )


class StudyOut(EducationalOut):
    """Estudio con el estado de su prueba."""

    data_origin: DataOrigin = Field(description="HISTORICO o SINTETICO (datos del estudio).")
    study: StudyDocOut = Field(description="Estudio completo.")
    test_viewed: bool = Field(description="True si la prueba ya se ejecutó (y se vio).")
    contaminated: bool = Field(description="True si la prueba está contaminada (permanente).")
    contamination_reason: str | None = Field(None, description="Motivo de la contaminación.")
    contamination_text: str = Field(description="Estado de la prueba explicado en español.")
    warning: str | None = Field(
        None, description="Aviso tras un cambio hecho después de ver la prueba."
    )
    note: str = Field(STUDY_RULE_NOTE, description="Regla de la prueba fuera de muestra.")


class StudySummaryOut(BaseModel):
    """Resumen de un estudio para listados."""

    id: str = Field(description="Identificador del estudio.")
    name: str = Field(description="Nombre del estudio.")
    symbols: list[str] = Field(description="Símbolos [A, B] del par.")
    created_at: datetime = Field(description="Creación (UTC).")
    updated_at: datetime = Field(description="Última modificación (UTC).")
    test_viewed: bool = Field(description="True si la prueba ya se ejecutó.")
    contaminated: bool = Field(description="True si la prueba está contaminada.")
    synthetic: bool = Field(description="True si el estudio usa datos SINTÉTICOS.")
    data_origin: DataOrigin = Field(description="HISTORICO o SINTETICO.")


class StudyTestOut(EducationalOut):
    """Resultado de ejecutar la prueba de un estudio."""

    data_origin: DataOrigin = Field(description="HISTORICO o SINTETICO (datos del estudio).")
    study: StudyOut = Field(description="Estudio actualizado (con la ejecución registrada).")
    backtest: BacktestOut = Field(
        description="Backtest con los segmentos de formación, validación y PRUEBA."
    )
    contaminated: bool = Field(description="True si la prueba está contaminada.")
    contamination_text: str = Field(description="Texto veraz sobre el estado de la prueba.")


def _partial(model: type[BaseModel], name: str, doc: str, extra: dict[str, str]) -> type[BaseModel]:
    """Versión de ``model`` con todos los campos opcionales (para cambios parciales)."""
    fields: dict[str, Any] = {}
    for field_name, info in model.model_fields.items():
        description = info.description or extra.get(field_name) or ""
        fields[field_name] = (info.annotation | None, Field(None, description=description))
    return create_model(  # type: ignore[call-overload,no-any-return]
        name, __doc__=doc, __config__=ConfigDict(extra="forbid"), **fields
    )


# Los parches parten de las entradas de la API (``*In``): un campo desconocido, también dentro de
# un objeto anidado (p. ej. «strategy.beta_recalibration.windw»), responde 422 (decisión H52).
StrategyPatch = _partial(
    StrategyParamsIn,
    "StrategyPatch",
    "Cambios de la estrategia: solo los campos enviados; los demás conservan su valor.",
    STRATEGY_EXTRA_FIELDS,
)
CostsPatch = _partial(
    CostParamsIn,
    "CostsPatch",
    "Cambios de los costes: solo los campos enviados; los demás conservan su valor.",
    {},
)
AnalysisPatch = _partial(
    AnalysisConfigIn,
    "AnalysisPatch",
    "Cambios del análisis: solo los campos enviados (la división «split» está congelada).",
    ANALYSIS_FIELDS,
)


#: Aviso tras un cambio de parámetros hecho después de ver la prueba.
CONTAMINATION_WARNING = (
    "Cambiaste parámetros después de ver la prueba: el estudio queda marcado como «prueba "
    "contaminada» de forma permanente. Sus resultados de prueba ya no son una evaluación fuera de "
    "muestra."
)
#: Campo de la procedencia de los umbrales en StudyUpdate (sustituye, borra o conserva).
THRESHOLD_TUNING_DESCRIPTION = (
    "Procedencia de los umbrales: el registro de la rejilla de validación (decisiones H28 y H33). "
    "Si se envía, SUSTITUYE el registro guardado; con null explícito se borra; si no se envía, se "
    "conserva. Por sí solo no es un cambio de parámetros: no forma parte del hash, no contamina "
    "la prueba y queda en el historial como «procedencia de los umbrales actualizada». Los "
    "umbrales que lo acompañen (strategy.entry_z, exit_z, stop_z) cuentan como siempre: después "
    "de ver la prueba, la contaminan."
)


class StudyUpdate(BaseModel):
    """Cambios de parámetros (los datos del par y la división no cambian) y, opcionalmente, la
    procedencia de los umbrales."""

    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={"examples": [{"strategy": {"entry_z": 2.5}}]},
    )

    # Modelos creados con create_model: los verificadores de tipos no los ven como clases.
    strategy: StrategyPatch | None = Field(  # type: ignore[valid-type]
        None, description="Cambios de la estrategia."
    )
    costs: CostsPatch | None = Field(  # type: ignore[valid-type]
        None, description="Cambios de los costes."
    )
    analysis: AnalysisPatch | None = Field(  # type: ignore[valid-type]
        None, description="Cambios del análisis."
    )
    threshold_tuning: ThresholdTuningRecordIn | None = Field(
        None, description=THRESHOLD_TUNING_DESCRIPTION
    )


# --------------------------------------------------------------------------- utilidades


def _origin(study: Study) -> DataOrigin:
    return study.config.data_origin or DataOrigin.HISTORICAL


def study_out(study: Study, warning: str | None = None) -> StudyOut:
    origin = _origin(study)
    return StudyOut(
        synthetic=origin == DataOrigin.SYNTHETIC,
        data_origin=origin,
        study=StudyDocOut.model_validate(study.model_dump()),
        test_viewed=study.test_viewed,
        contaminated=study.contaminated,
        contamination_reason=study.contamination_reason,
        contamination_text=contamination_text(study),
        warning=warning,
    )


def _merge(
    section: str,
    current: BaseModel,
    patch: BaseModel | None,
    cls: type[BaseModel],
    core: type[BaseModel],
) -> Any:
    """Sección actual + campos enviados, validada completa con la entrada de la API ``cls``
    (valores finitos; errores 422 en español) y convertida a la clase del núcleo ``core``."""
    if patch is None:
        return None
    changes = patch.model_dump(exclude_unset=True)
    if not changes:
        return None
    try:
        return to_core(cls.model_validate({**current.model_dump(), **changes}), core)
    except ValidationError as exc:
        errors = [{**e, "loc": (section, *e.get("loc", ()))} for e in exc.errors()]
        message, items = validation_summary(errors)
        raise HTTPException(
            status_code=422,
            detail={
                "code": "PETICION_INVALIDA",
                "message": message,
                "details": {"campos": json_safe(items)},
            },
        ) from None


# --------------------------------------------------------------------------- endpoints


@router.post(
    "/studies",
    response_model=StudyOut,
    status_code=201,
    summary="Crear un estudio",
    description=(
        "Congela la configuración de un par: fija las instantáneas de datos y las fechas de "
        "corte (formación/validación/prueba) y la guarda en data/studies/. Es la única vía para "
        "ejecutar la prueba fuera de muestra. La configuración se envía sin la prueba "
        "(include_test = false; si no → 400)."
    ),
    response_description="Estudio creado.",
    responses=RUN_RESPONSES,
)
def create_study(req: StudyCreate, state: AppState = Depends(get_state)) -> StudyOut:
    config: RunConfig = core_config(req.config)
    return study_out(state.studies.create(config, state.data, name=req.name))


@router.get(
    "/studies",
    response_model=list[StudySummaryOut],
    summary="Listar estudios",
    description="Estudios guardados, los más recientes primero.",
    response_description=OK,
    responses={500: ERROR_RESPONSES[500]},
)
def list_studies(state: AppState = Depends(get_state)) -> list[StudySummaryOut]:
    return [
        StudySummaryOut(
            id=s.id,
            name=s.name,
            symbols=list(s.symbols),
            created_at=s.created_at,
            updated_at=s.updated_at,
            test_viewed=s.test_viewed,
            contaminated=s.contaminated,
            synthetic=_origin(s) == DataOrigin.SYNTHETIC,
            data_origin=_origin(s),
        )
        for s in state.studies.list()
    ]


@router.get(
    "/studies/{study_id}",
    response_model=StudyOut,
    summary="Consultar un estudio",
    description=(
        "Configuración congelada, ejecuciones de la prueba, cambios registrados y estado de la "
        "prueba (contaminada o no, con su motivo)."
    ),
    response_description=OK,
    responses=STUDY_RESPONSES,
)
def get_study(study_id: str = STUDY_ID, state: AppState = Depends(get_state)) -> StudyOut:
    return study_out(state.studies.get(study_id))


@router.put(
    "/studies/{study_id}/config",
    response_model=StudyOut,
    summary="Cambiar parámetros de un estudio",
    description=(
        "Cambia parámetros de la estrategia, de los costes o del análisis (solo los campos "
        "enviados; los demás conservan su valor). Los datos del par, las instantáneas y la "
        "división no cambian. Cada cambio queda registrado. Si la prueba ya se ejecutó, cualquier "
        "cambio de parámetros marca el estudio como «prueba contaminada» de forma PERMANENTE "
        "(también en las exportaciones), aunque después se vuelva a la configuración original. "
        "threshold_tuning sustituye la procedencia de los umbrales (null la borra; si no se "
        "envía, se conserva): por sí sola no es un cambio de parámetros, no contamina la prueba "
        "y se anota en el historial como «procedencia de los umbrales actualizada». Un cambio "
        "del análisis que conserva analysis.fdr_family se comprueba con los datos fijados del "
        "estudio antes de guardarlo, como al crearlo (400 FAMILIA_FDR_NO_COINCIDE; el estudio no "
        "cambia). Dos cambios simultáneos se aplican uno detrás de otro, sin perder ninguno."
    ),
    response_description=OK,
    responses={**STUDY_RESPONSES, 400: STUDY_CONFIG_400},
)
def update_study(
    req: StudyUpdate, study_id: str = STUDY_ID, state: AppState = Depends(get_state)
) -> StudyOut:
    def sections(current: RunConfig) -> dict[str, Any]:
        # Se mezcla con la configuración guardada DENTRO del lock del estudio (H55): dos PUT
        # simultáneos de la misma sección ya no se pisan.
        return {
            "strategy": _merge(
                "strategy", current.strategy, req.strategy, StrategyParamsIn, StrategyParams
            ),
            "costs": _merge("costs", current.costs, req.costs, CostParamsIn, CostParams),
            "analysis": _merge(
                "analysis", current.analysis, req.analysis, AnalysisConfigIn, AnalysisConfig
            ),
        }

    # threshold_tuning: sin enviar → se conserva (KEEP); null explícito → se borra; un registro
    # → lo sustituye.
    sent = "threshold_tuning" in req.model_fields_set
    record = req.threshold_tuning
    study, change = state.studies.apply_config_update(
        study_id,
        sections,
        threshold_tuning=(
            (to_core(record, ThresholdTuningRecord) if record is not None else None)
            if sent
            else KEEP
        ),
        # Un cambio del análisis que conserva analysis.fdr_family se comprueba con los datos
        # fijados del estudio, como al crearlo (FAMILIA_FDR_NO_COINCIDE, H55).
        data=state.data,
    )
    # Solo un cambio de PARÁMETROS después de ver la prueba la contamina: actualizar solo la
    # procedencia de los umbrales (kind = «procedencia») no da el aviso.
    warning = None
    if change is not None and change.after_test and change.kind == "parametros":
        warning = CONTAMINATION_WARNING
    return study_out(study, warning)


@router.post(
    "/studies/{study_id}/test",
    response_model=StudyTestOut,
    summary="Ejecutar la prueba fuera de muestra",
    description=(
        "Ejecuta el segmento de PRUEBA con la configuración congelada del estudio y lo registra "
        "(hash y fecha). Devuelve el backtest con formación, validación y prueba, y el estado de "
        "la prueba: si la configuración cambió después de verla, o si se ejecuta con otra "
        "configuración, la prueba queda contaminada de forma permanente. Si la estrategia está "
        "bloqueada para el par (p. ej. OU no válido), responde 422 y no registra nada."
    ),
    response_description=OK,
    responses=STUDY_RUN_RESPONSES,
)
def run_study_test(study_id: str = STUDY_ID, state: AppState = Depends(get_state)) -> StudyTestOut:
    study, result = state.studies.run_test(study_id, state.data)
    out = study_out(study)
    return StudyTestOut(
        synthetic=out.synthetic or result.is_synthetic,
        data_origin=result.data_origin,
        study=out,
        backtest=backtest_out(result),
        contaminated=study.contaminated,
        contamination_text=out.contamination_text,
    )


@router.get(
    "/studies/{study_id}/export",
    summary="Exportar un estudio (ZIP)",
    description=(
        "ZIP reproducible del estudio (mismo formato que /api/export). Incluye el segmento de "
        "prueba solo si ya se ejecutó en este estudio, y el LEEME y pruebas_estadisticas.csv "
        "dicen si la prueba está contaminada y por qué, según el registro persistente del "
        "estudio."
    ),
    response_class=Response,
    response_description=ZIP_DESCRIPTION,
    responses={
        200: ZIP_RESPONSES[200],
        **STUDY_RUN_RESPONSES,
    },
)
def export_study(
    study_id: str = STUDY_ID,
    excel_es: bool = Query(
        False, description="CSV para Excel en español (separador «;», coma decimal, BOM)."
    ),
    state: AppState = Depends(get_state),
) -> Response:
    study = state.studies.get(study_id)
    result = state.studies.result(study_id, state.data, include_test=study.test_run_here)
    return zip_response(result, excel_es, suffix=f"_estudio_{study.id[:8]}")


@router.get(
    "/studies/{study_id}/report",
    summary="Informe HTML de un estudio",
    description=(
        "Informe HTML autocontenido del estudio: el mismo informe.html que va dentro de su ZIP "
        "(GET /api/studies/{id}/export), con los mismos bytes. Incluye el segmento de prueba y "
        "sus gráficos solo si la prueba ya se ejecutó en este estudio, y muestra si está "
        "contaminada y por qué, según el registro persistente del estudio. Funciona sin internet."
    ),
    response_class=Response,
    response_description=REPORT_DESCRIPTION,
    responses={
        200: REPORT_RESPONSES[200],
        **STUDY_RUN_RESPONSES,
    },
)
def report_study(study_id: str = STUDY_ID, state: AppState = Depends(get_state)) -> Response:
    study = state.studies.get(study_id)
    result = state.studies.result(study_id, state.data, include_test=study.test_run_here)
    return report_response(result)


@router.delete(
    "/studies/{study_id}",
    status_code=204,
    summary="Eliminar un estudio",
    description=(
        "Quita el estudio de la lista. Si su prueba ya se ejecutó, su registro se conserva en "
        "data/studies/eliminados/: un estudio nuevo del mismo par, con un periodo de prueba que "
        "se solape, sabrá que la prueba ya se vio y nacerá contaminado si usa otra "
        "configuración. Borrar y volver a crear un estudio no «lava» la marca."
    ),
    response_class=Response,
    response_description="Estudio eliminado (sin contenido).",
    responses=STUDY_RESPONSES,
)
def delete_study(study_id: str = STUDY_ID, state: AppState = Depends(get_state)) -> Response:
    state.studies.delete(study_id)
    return Response(status_code=204)
