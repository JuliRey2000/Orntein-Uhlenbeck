"""Análisis: correlaciones y análisis completo de un par (cointegración, spread, OU).

CONTRATO:
- POST /correlations  CorrelationRequest {series: list[SeriesRef] (2..30), window: int=63,
  pair: [i, j] | None (índices del par para la correlación móvil, los rendimientos y la
  dispersión; por defecto el primero con el segundo)} → CorrelationOut {symbols,
  pearson: list[list[float|None]], spearman, nobs: list[list[int]], normalized: {dates,
  series: {symbol: values}} (base 100 en la intersección), rolling: SeriesOut, returns:
  {dates, a, b} (log-rendimientos del par sobre fechas comunes), concepts (textos de los tres
  conceptos), note (la correlación es un filtro exploratorio, nunca prueba de cointegración),
  synthetic, disclaimer, split, shown_end, reserved_note, reserved_study}. Con ``split``
  (proporciones de la división del análisis), todas las series se cortan al final de la
  validación de la división de las fechas comunes de A y B (las dos primeras series; G91). Con o sin ``split``, se
  cortan antes de la prueba aún no ejecutada de un estudio de cualquier par de las series pedidas
  (decisión G107): el periodo de prueba queda reservado también aquí. Si ese corte lo impone un
  estudio, ``reserved_study`` dice cuál, de qué par y cuándo empieza su prueba (decisión G115).
- POST /pairs/analyze  RunConfig (include_test debe ser False; si es True → 400 en español que
  remite a /api/studies) → AnalysisOut {config: RunConfig (fijado: snapshot_id y split),
  analysis: PairAnalysisOut, synthetic, disclaimer}.
  PairAnalysisOut serializa PairAnalysis (ver ``mrlab.api.dto``): bands y zscore son None si el
  OU NO es válido, y el OU no válido no tiene λ, μ, σ, σ_eq ni vida media (sección 17).

Precisiones de la implementación:
- /pairs/analyze usa ``run_pair`` (sin la prueba), igual que /backtest: así el panel «¿Por qué se
  descartó?» incluye también las razones que solo se conocen al simular la validación (costes que
  superan el PnL bruto, segmento no simulable; decisión O5a) y el análisis nunca contradice al
  backtest de la misma configuración.
- Las series para gráficos terminan al final de la validación: el periodo de prueba solo se
  muestra al ejecutar la prueba dentro de un estudio (``chart_note`` lo explica).
- /correlations carga cada serie como /data/validate (caché o proveedor; con ``snapshot_id`` solo
  caché). Nunca rellena fechas: cada par usa la intersección de sus fechas.
- /correlations con ``split`` (lo que envía la interfaz) calcula la división sobre las fechas
  alineadas de A y B como /pairs/analyze (sin piernas ejecutables) y corta todo al final de la
  validación (decisión G91). Con o sin ``split``, si un estudio de cualquier par de las series
  pedidas (en cualquier orden) reserva una prueba aún no ejecutada que se solapa con las fechas
  comunes de ese par, corta todo justo antes de ella, y si esa prueba empieza antes que las
  fechas comunes del par responde 400 PERIODO_DE_PRUEBA_RESERVADO, como el análisis (decisión
  G107). Sin ``split`` y sin estudios pendientes no se recorta nada (F25: son datos públicos).
"""

from __future__ import annotations

from datetime import date
from typing import Any

import numpy as np
import pandas as pd
from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field, model_validator

from mrlab.analysis.runner import RunResult, run_pair
from mrlab.api.dto import AnalysisOut, RunConfigIn, SplitConfigIn, analysis_out, core_config
from mrlab.api.errors import RequestValueError
from mrlab.api.openapi_models import EducationalOut, SeriesMetaOut
from mrlab.api.routers.data import SeriesQueryIn, load_ref
from mrlab.api.schemas import (
    ERROR_RESPONSES,
    RUN_400,
    SPLIT_CODES,
    ErrorResponse,
    SeriesOut,
    bad_request,
    clean_float,
    series_out,
)
from mrlab.api.state import AppState, get_state
from mrlab.backtest.split import SampleSplit, compute_split
from mrlab.data.calendar import CLOSE_TIME_MISMATCH_WARNING
from mrlab.data.validation import align_pair, clean_series
from mrlab.domain.errors import ConfigError, DataError
from mrlab.domain.models import AssetClass, DataOrigin, PriceSeries
from mrlab.reporting.run_config import RunConfig
from mrlab.stats.correlation import (
    CONCEPTS,
    correlation_matrix,
    normalized_prices,
    rolling_correlation,
)
from mrlab.studies import pair_key

router = APIRouter(tags=["análisis"])

OK = "Respuesta correcta."
MAX_CORRELATION_SERIES = 30
MAX_ROLLING_WINDOW = 2520

CORRELATION_NOTE = (
    "La correlación es un filtro exploratorio opcional, nunca una prueba de cointegración: dos "
    "activos pueden estar muy correlacionados y no estar cointegrados (y al revés). La "
    "cointegración se evalúa con Engle–Granger en /api/pairs/analyze."
)

ANALYSIS_RESPONSES: dict[int | str, dict[str, Any]] = {
    **ERROR_RESPONSES,
    429: {"model": ErrorResponse, "description": "El proveedor limitó las peticiones"},
    503: {"model": ErrorResponse, "description": "Sin conexión con el proveedor de datos"},
}
#: Operaciones que ejecutan un par: su 400 documenta los códigos del periodo de prueba.
RUN_RESPONSES: dict[int | str, dict[str, Any]] = {**ANALYSIS_RESPONSES, 400: RUN_400}
#: Correlaciones: su ``split`` (para recortar al periodo de prueba reservado) también se valida.
CORRELATION_RESPONSES: dict[int | str, dict[str, Any]] = {
    **ANALYSIS_RESPONSES,
    400: bad_request(("Códigos de la división", SPLIT_CODES)),
}


def study_only_error(where: str) -> ConfigError:
    """Error 400 cuando se pide la prueba fuera de un estudio (sección 8.1)."""
    return ConfigError(
        f"{where} no ejecuta el periodo de prueba (include_test debe ser false). La prueba fuera "
        "de muestra se ejecuta una sola vez y con la configuración congelada, dentro de un "
        "estudio: crea uno con POST /api/studies y ejecútala con POST /api/studies/{id}/test.",
        code="PRUEBA_SOLO_EN_ESTUDIO",
        details={"include_test": True, "ruta_estudios": "/api/studies"},
    )


def run_without_test(cfg: RunConfigIn, where: str, state: AppState) -> RunResult:
    """``run_pair`` sin la prueba; ``include_test=True`` → 400 PRUEBA_SOLO_EN_ESTUDIO.

    El resultado nunca muestra el periodo de prueba de un estudio del mismo par cuya prueba aún
    no se ejecutó (400 PERIODO_DE_PRUEBA_RESERVADO; decisión F25)."""
    if cfg.include_test:
        raise study_only_error(where)
    config: RunConfig = core_config(cfg)
    result = run_pair(config, state.data, include_test=False)
    state.studies.guard_reserved_test(result)
    return result


# --------------------------------------------------------------------------- correlaciones


class CorrelationRequest(BaseModel):
    """Series a comparar y ventana de la correlación móvil."""

    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "examples": [
                {
                    "series": [
                        {
                            "provider": "yahoo",
                            "symbol": "KO",
                            "start": "2016-01-04",
                            "end": "2021-12-31",
                        },
                        {
                            "provider": "yahoo",
                            "symbol": "PEP",
                            "start": "2016-01-04",
                            "end": "2021-12-31",
                        },
                    ],
                    "window": 63,
                }
            ]
        },
    )

    series: list[SeriesQueryIn] = Field(
        min_length=2,
        max_length=MAX_CORRELATION_SERIES,
        description=f"Series a comparar (de 2 a {MAX_CORRELATION_SERIES}).",
    )
    window: int = Field(
        63,
        ge=2,
        le=MAX_ROLLING_WINDOW,
        description="Ventana de la correlación móvil, en observaciones comunes (por defecto 63).",
    )
    pair: list[int] | None = Field(
        None,
        min_length=2,
        max_length=2,
        description=(
            "Índices (desde 0) de las dos series para la correlación móvil, los rendimientos y la "
            "dispersión. Por defecto [0, 1]."
        ),
    )

    split: SplitConfigIn | None = Field(
        None,
        description=(
            "Proporciones de la división del análisis (formación, validación y prueba). Si se "
            "dan, la división se calcula sobre las fechas comunes de las dos primeras series (A y "
            "B) y de sus ejecutables, si se dan (``exec_a`` y ``exec_b``), como en "
            "/api/pairs/analyze, y todas las series se cortan al final de la validación: el "
            "periodo de prueba queda reservado. La interfaz siempre lo envía. Con o sin él, la "
            "prueba aún no ejecutada de un estudio de cualquier par de las series pedidas nunca "
            "se muestra: todo termina antes de ella."
        ),
    )
    exec_a: SeriesQueryIn | None = Field(
        None,
        description=(
            "Instrumento ejecutable (proxy) de la primera serie (A), el mismo que en "
            "/api/pairs/analyze. No entra en la matriz: solo sirve para que la división y el "
            "periodo de prueba reservado coincidan con los del análisis, que solo usa las fechas "
            "en que también cotiza el ejecutable (G121)."
        ),
    )
    exec_b: SeriesQueryIn | None = Field(
        None, description="Instrumento ejecutable (proxy) de la segunda serie (B); ver exec_a."
    )

    @model_validator(mode="after")
    def _check_pair(self) -> CorrelationRequest:
        if self.pair is not None:
            i, j = self.pair
            n = len(self.series)
            if not (0 <= i < n and 0 <= j < n):
                raise RequestValueError(
                    f"los índices del par deben estar entre 0 y {n - 1} (se recibió [{i}, {j}])"
                )
            if i == j:
                raise RequestValueError("el par debe tener dos series distintas")
        return self


class NormalizedOut(BaseModel):
    """Precios normalizados (base 100) sobre las fechas comunes."""

    dates: list[str] = Field(description="Fechas comunes a todas las series (intersección).")
    series: dict[str, list[float | None]] = Field(
        description="Precios en base 100 desde la primera fecha común, por serie."
    )


class ReturnsOut(BaseModel):
    """Log-rendimientos del par elegido (para el gráfico de dispersión)."""

    symbol_a: str = Field(description="Primera serie del par elegido.")
    symbol_b: str = Field(description="Segunda serie del par elegido.")
    dates: list[str] = Field(description="Fechas de los rendimientos (fechas comunes del par).")
    a: list[float | None] = Field(description="Log-rendimientos de la primera serie.")
    b: list[float | None] = Field(description="Log-rendimientos de la segunda serie.")


class ReservedStudyOut(BaseModel):
    """Estudio cuya prueba aún no ejecutada impone el corte de /correlations (G107 y G115)."""

    id: str = Field(description="Identificador del estudio.")
    name: str = Field(description="Nombre del estudio.")
    pair: list[str] = Field(
        description="Etiquetas de las dos series del par del estudio (como en ``symbols``)."
    )
    test_start: date = Field(description="Primer día de su periodo de prueba reservado.")
    test_end: date = Field(description="Último día de su periodo de prueba reservado.")


class CorrelationOut(EducationalOut):
    """Explorador de relaciones (sección 3): correlación de log-rendimientos."""

    data_origin: DataOrigin = Field(description="HISTORICO o SINTETICO (si alguna serie lo es).")
    symbols: list[str] = Field(description="Etiqueta de cada serie (filas y columnas).")
    pearson: list[list[float | None]] = Field(
        description="Matriz de Pearson de log-rendimientos (cada par sobre sus fechas comunes)."
    )
    spearman: list[list[float | None]] = Field(description="Matriz de Spearman.")
    nobs: list[list[int]] = Field(description="Rendimientos usados en cada celda.")
    pair: list[int] = Field(description="Índices del par elegido.")
    pair_symbols: list[str] = Field(description="Etiquetas del par elegido.")
    window: int = Field(description="Ventana de la correlación móvil.")
    normalized: NormalizedOut = Field(description="Precios normalizados (base 100).")
    rolling: SeriesOut = Field(
        description="Correlación móvil (Pearson, solo hacia atrás; null hasta completar la ventana)."
    )
    returns: ReturnsOut = Field(description="Log-rendimientos del par (para la dispersión).")
    concepts: dict[str, str] = Field(
        description="Correlación, cointegración y aptitud para OU: tres conceptos distintos."
    )
    note: str = Field(description="La correlación no es una prueba de cointegración.")
    warnings: list[str] = Field(default_factory=list, description="Avisos (calendarios, etc.).")
    series_meta: list[SeriesMetaOut] = Field(
        description="Metadatos de cada serie, con snapshot_id."
    )
    split: SampleSplit | None = Field(
        None,
        description=(
            "División de las fechas comunes de A y B con las proporciones pedidas (solo si se "
            "envió ``split``): formación, validación y prueba reservada."
        ),
    )
    shown_end: date | None = Field(
        None,
        description=(
            "Última fecha incluida en todos los cálculos y gráficos (fin de la validación con "
            "``split``, o antes si un estudio de un par de las series reserva su prueba, también "
            "sin ``split``). None: no se recortó nada."
        ),
    )
    reserved_note: str | None = Field(
        None, description="Explicación en español del recorte del periodo de prueba reservado."
    )
    reserved_study: ReservedStudyOut | None = Field(
        None,
        description=(
            "Estudio cuya prueba aún no ejecutada impone el corte: ``shown_end`` es la última "
            "fecha antes de ella, que empieza antes que la prueba de ``split`` (decisión G115). "
            "None si el corte es el de ``split`` o si no se corta nada. Con él, lo que va de "
            "``test_start`` en adelante es la prueba reservada y lo mostrado no es toda la "
            "formación y validación de ``split``."
        ),
    )


def _labels(series: list[PriceSeries]) -> list[str]:
    """Símbolo de cada serie; si se repite, con el proveedor y, si aún se repite, con su número."""
    symbols = [s.symbol for s in series]
    labels = [
        f"{s.symbol} ({s.meta.provider})" if symbols.count(s.symbol) > 1 else s.symbol
        for s in series
    ]
    return [lab if labels.count(lab) == 1 else f"{lab} #{i + 1}" for i, lab in enumerate(labels)]


def _matrix(frame: Any, labels: list[str], as_int: bool = False) -> list[list[Any]]:
    if as_int:
        return [[int(frame.loc[r, c]) for c in labels] for r in labels]
    return [[clean_float(frame.loc[r, c]) for c in labels] for r in labels]


@router.post(
    "/correlations",
    response_model=CorrelationOut,
    summary="Correlaciones de rendimientos",
    description=(
        "Matriz de correlación de log-rendimientos (Pearson y Spearman) con el número de "
        "observaciones de cada celda, precios normalizados (base 100), correlación móvil y "
        "rendimientos del par elegido. Cada par de series usa la intersección de sus fechas "
        "(nunca se rellenan fechas). Es un filtro exploratorio: nunca una prueba de "
        "cointegración."
    ),
    response_description=OK,
    responses=CORRELATION_RESPONSES,
)
def correlations(req: CorrelationRequest, state: AppState = Depends(get_state)) -> CorrelationOut:
    loaded = [load_ref(state.data, ref, f"#{i + 1}") for i, ref in enumerate(req.series)]
    labels = _labels(loaded)
    closes = {lab: s.data["close"].rename(lab) for lab, s in zip(labels, loaded, strict=True)}
    split, shown_end, reserved_note, reserved_study = _reserved_cut(req, loaded, labels, state)
    if shown_end is not None:
        limit = pd.Timestamp(shown_end)
        closes = {lab: c[c.index <= limit] for lab, c in closes.items()}
    matrix = correlation_matrix(closes)
    i, j = req.pair or [0, 1]
    la, lb = labels[i], labels[j]
    # Log-rendimientos del par sobre SUS fechas comunes (la base 100 no cambia los rendimientos).
    # Si el par elegido no tiene fechas comunes → 422 (DataError en español).
    pair_norm = normalized_prices({la: closes[la], lb: closes[lb]})
    rolling = rolling_correlation(closes[la], closes[lb], req.window)
    returns = np.log(pair_norm).diff().iloc[1:]
    ra, rb = returns[la], returns[lb]
    warnings = []
    try:
        norm = normalized_prices(closes)
    except DataError:
        # La matriz es por pares: que una serie no comparta fechas con TODAS no impide el resto.
        norm = pd.DataFrame({lab: pd.Series(dtype=float) for lab in labels})
        warnings.append(
            "Las series no tienen ninguna fecha común a TODAS, así que no se muestran los precios "
            "en base 100. La matriz usa las fechas comunes de cada par (las celdas sin fechas "
            "comunes quedan vacías) y la correlación móvil y los rendimientos usan las del par "
            "elegido."
        )
    classes = {s.meta.asset.asset_class for s in loaded}
    if AssetClass.CRYPTO in classes and classes != {AssetClass.CRYPTO}:
        warnings.append(CLOSE_TIME_MISMATCH_WARNING)
    synthetic = any(s.is_synthetic for s in loaded)
    return CorrelationOut(
        synthetic=synthetic,
        data_origin=DataOrigin.SYNTHETIC if synthetic else DataOrigin.HISTORICAL,
        symbols=labels,
        pearson=_matrix(matrix.pearson, labels),
        spearman=_matrix(matrix.spearman, labels),
        nobs=_matrix(matrix.nobs, labels, as_int=True),
        pair=[i, j],
        pair_symbols=[la, lb],
        window=req.window,
        normalized=NormalizedOut(
            dates=[t.date().isoformat() for t in norm.index],
            series={lab: [clean_float(v) for v in norm[lab].to_numpy()] for lab in labels},
        ),
        rolling=series_out(rolling),  # type: ignore[arg-type]
        returns=ReturnsOut(
            symbol_a=la,
            symbol_b=lb,
            dates=[t.date().isoformat() for t in ra.index],
            a=[clean_float(v) for v in ra.to_numpy()],
            b=[clean_float(v) for v in rb.to_numpy()],
        ),
        concepts=dict(CONCEPTS),
        note=CORRELATION_NOTE,
        warnings=warnings,
        series_meta=[s.meta for s in loaded],  # type: ignore[misc]
        split=split,
        shown_end=shown_end,
        reserved_note=reserved_note,
        reserved_study=reserved_study,
    )


def _reserved_cut(
    req: CorrelationRequest, loaded: list[PriceSeries], labels: list[str], state: AppState
) -> tuple[SampleSplit | None, date | None, str | None, ReservedStudyOut | None]:
    """División de las fechas comunes de A y B y última fecha que se puede mostrar.

    Mismo criterio que /pairs/analyze (F5 y F25): con ``split``, la división de las fechas
    comunes de A, B y sus ejecutables (G121) y nada posterior al final de la validación (G91); con o sin ``split``, nada del periodo de prueba aún no ejecutado de un
    estudio de CUALQUIER par de las series pedidas (G107). Devuelve la división, la fecha de
    corte (None si no se corta nada), la nota que lo explica y, si el corte lo impone un
    estudio, cuál (G115)."""
    split: SampleSplit | None = None
    end: date | None = None
    note: str | None = None
    reserved_study: ReservedStudyOut | None = None
    index = align_pair(loaded[0], loaded[1]).prices.index
    if req.split is not None:
        # Como el análisis (pair_pipeline._executable_prices): solo las fechas en que también
        # cotizan los ejecutables, limpios igual que allí (G121).
        for role, ref in (("ejecutable de A", req.exec_a), ("ejecutable de B", req.exec_b)):
            if ref is not None:
                clean, _ = clean_series(load_ref(state.data, ref, role))
                index = index.intersection(clean.data.index)
    if req.split is not None and len(index) > 0:
        try:
            split = compute_split(index, req.split)
        except ConfigError:
            split = None  # sin formación posible: no hay prueba que reservar
        if split is not None and split.n_test > 0 and split.test_start is not None:
            end = split.validation_end or split.train_end
            note = (
                f"El periodo de prueba ({split.test_start.isoformat()} a "
                f"{(split.test_end or index[-1].date()).isoformat()}) está reservado: estos "
                f"datos terminan al final de la validación ({end.isoformat()}), como el resto "
                "del análisis. La prueba solo se ve una vez, dentro de un estudio."
            )
    # Fechas comunes de cada par de series (hasta el corte de la división) y estudios de ese
    # par con la prueba pendiente que se solapa con ellas.
    commons: dict[frozenset[tuple[str, str]], pd.DatetimeIndex] = {}
    pair_labels: dict[frozenset[tuple[str, str]], list[str]] = {}
    for i in range(len(loaded)):
        for j in range(i + 1, len(loaded)):
            key = pair_key((ref.provider, ref.symbol) for ref in (req.series[i], req.series[j]))
            common = loaded[i].data.index.intersection(loaded[j].data.index)
            if end is not None:
                common = common[common <= pd.Timestamp(end)]
            if len(key) < 2 or len(common) == 0:
                continue  # la misma serie dos veces, o sin fechas comunes que mostrar
            commons[key] = commons[key].union(common) if key in commons else common
            pair_labels.setdefault(key, [labels[i], labels[j]])
    ranges = {key: (c[0].date(), c[-1].date()) for key, c in commons.items()}
    reserved = state.studies.reserved_tests_of_pairs(ranges)
    if reserved:
        key, study = reserved[0]  # la prueba pendiente que empieza antes: el corte más temprano
        frozen = study.config.frozen_split
        assert frozen is not None and frozen.test_start is not None
        before = commons[key][commons[key] < pd.Timestamp(frozen.test_start)]
        if len(before) == 0:
            raise state.studies.reserved_error(study, *ranges[key])
        end = before[-1].date()
        test_end = frozen.test_end or ranges[key][1]
        la, lb = pair_labels[key]
        note = (
            f"El estudio «{study.name}» ({la} y {lb}) reserva su periodo de prueba "
            f"({frozen.test_start.isoformat()} a {test_end.isoformat()}) y aún no lo ha "
            f"ejecutado: estos datos terminan el {end.isoformat()}. Fuera del estudio no se "
            "puede ver ese periodo."
        )
        reserved_study = ReservedStudyOut(
            id=study.id,
            name=study.name,
            pair=[la, lb],
            test_start=frozen.test_start,
            test_end=test_end,
        )
    if end is None or all(len(s.data.index) == 0 or s.data.index[-1].date() <= end for s in loaded):
        return split, None, note, None
    return split, end, note, reserved_study


# --------------------------------------------------------------------------- análisis del par


@router.post(
    "/pairs/analyze",
    response_model=AnalysisOut,
    summary="Analizar un par",
    description=(
        "Análisis completo de un par con la configuración dada: validación de datos, ADF/KPSS, "
        "Engle–Granger en ambas direcciones con corrección por pruebas múltiples, estabilidad "
        "por ventanas, hedge ratio por MCO (solo formación), spread y ajuste OU, con el estado "
        "del par (uno de cinco) y el panel «¿Por qué se descartó?». Con un OU no válido la "
        "respuesta no incluye λ, vida media, bandas ni z. La configuración devuelta queda fijada "
        "(instantáneas y fechas de corte) para reproducir el análisis. No ejecuta el periodo de "
        "prueba: include_test = true responde 400 (la prueba solo se ejecuta en un estudio)."
    ),
    response_description=OK,
    responses=RUN_RESPONSES,
)
def analyze(cfg: RunConfigIn, state: AppState = Depends(get_state)) -> AnalysisOut:
    return analysis_out(run_without_test(cfg, "El análisis de un par", state))
