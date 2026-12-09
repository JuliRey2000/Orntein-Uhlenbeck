"""Ranking de un universo de series (fase 4, sección A del diseño; decisiones H1–H11, H27, H28 y
H35; R1 y §12 de la especificación).

CONTRATO ``rank_universe(req, data, studies, report, *, cut_dates=None) -> RankingResult``:
 0. Carga (progreso 0–5 %): cada serie de ``req.series`` y su instrumento ejecutable se cargan una
    sola vez (``load_ref``: la instantánea si la referencia trae ``snapshot_id``; si no, el
    proveedor en [start, end]) y se fija su ``snapshot_id``. Una serie que falla (ella o su
    ejecutable) no tumba el trabajo: va a ``series_not_loaded`` con su error en español. Si
    quedan menos de 2 → DataError ``UNIVERSO_INSUFICIENTE``.
 1. División común (H3) y corte (H27): ``universe_index`` = intersección de las FECHAS de todas
    las series de análisis y de todos sus ejecutables, limpiadas con ``clean_series`` (nunca se
    rellena). Las fechas de corte son las de ``compute_split(universe_index, analysis.split)``.
    Si ``floor(n·train) < min_train_obs`` → DataError ``UNIVERSO_SIN_HISTORIAL_COMUN`` con la
    causa real (H66): la serie del universo cuya retirada alarga de verdad la intersección, o,
    si todas cubren las mismas fechas, la fracción de formación mínima. Para el
    análisis, cada serie y cada ejecutable se recorta a [inicio del universo, final de la
    validación]: ningún precio posterior llega a ``analyze_pair`` (ni a la validación de datos ni
    a los descartes). Las fechas posteriores solo se usan para la división completa de la fila
    (``pair_final_index``, solo fechas).
 2. Reserva del periodo de prueba (H7, F25): una sola lectura de los estudios con
    ``reserved_tests_of_pairs``. Un par con un estudio pendiente cuya prueba se solapa con
    [inicio del universo, final de la validación] queda «no evaluado»
    (``PERIODO_DE_PRUEBA_RESERVADO``): no se analiza y no entra en la familia.
 3. Pasada 1 (5–85 %): pares en orden canónico (series ordenadas por (proveedor, símbolo), pares
    (i, j) con i < j, orientados (A, B) en ese orden), ``analyze_pair`` con m = 2, las fechas de
    corte comunes, la caché de integración y la estabilidad del OU aplazada. Robustez por par
    (H35): un ``LabError`` o una excepción numérica (``NUMERIC_EXCEPTIONS``) deja el par
    ⛔ ``CALCULO_NO_POSIBLE`` sin ``PairAnalysis`` (fuera de la familia); cualquier otra
    excepción es un error de programación y se propaga (el trabajo termina en ERROR_INTERNO).
 4. Familia (H1, H2): entran los pares con Engle–Granger en las dos direcciones, estadístico
    finito y p finito en [0, 1]; los ⛔ con Engle–Granger calculado TAMBIÉN entran. Quedan fuera,
    con su motivo en ``family.excluded``: ⛔ sin Engle–Granger (``SIN_ENGLE_GRANGER``), colineales
    (``SERIES_COLINEALES``), p no calculable (``P_NO_CALCULABLE``), fallo de cálculo
    (``CALCULO_NO_POSIBLE``), prueba reservada (``PERIODO_DE_PRUEBA_RESERVADO``) y series no
    cargadas (``SERIE_NO_CARGADA``). ``adjust_pvalues`` sobre la familia plana en orden canónico
    y ``apply_evidence_family`` en cada par de la familia; los demás conservan su estado con
    m = 2.
 5. Clasificación (H4): clasificado = dentro de la familia, estado ✅ y ``strategy_allowed``; el
    resto de los evaluados (⛔ incluidos) son descartados, con todas sus causas.
 6. Pasada 2 (85–98 %): solo la VALIDACIÓN de los clasificados (``segment_input`` con la
    recalibración de β si está activa y ``run_backtest``). Nunca se simula la formación ni la
    prueba. Descartes tardíos ``SIMULACION_NO_POSIBLE`` y ``COSTES_SUPERAN_BRUTO`` como en
    ``run_pair``; un fallo numérico de esta pasada también da ``SIMULACION_NO_POSIBLE``.
 7. Puntaje R1 (H5) con desglose (``ScoreComponent``: valor, entradas y nota) y orden total:
    puntaje descendente, p ajustado del universo ascendente y (A, B). Nunca interviene el PnL.
 8. ``finalize(result, studies)`` (H7, F25): UNA lectura de los estudios de los pares evaluados
    (también los eliminados). Segunda reserva: un par cuya prueba pendiente en un estudio se
    solapa ahora con [inicio del universo, final de la validación] (el estudio se creó durante
    el cálculo) sale de las filas y pasa a «no evaluado» con la nota «reservado durante el
    cálculo»; no se muestra su validación. La familia NO se recalcula: si el par estaba en ella,
    cuenta en m, va en ``family.reserved_after`` y la cabecera (``family.summary``) lo dice. Los
    clasificados restantes se numeran de nuevo (también ``selection_record.rank``). Después, la
    columna «Prueba» de cada fila con esa misma lectura (``test_column``).
 9. ``RankingResult`` (``kind = "ranking"``).

Cancelación: ``report(progreso, mensaje)`` se llama antes de cada serie y de cada par; el gestor
de trabajos lanza su excepción de cancelación desde ``report`` y nada aquí la captura.

Configuración reproducible (H8): ``UniverseRankConfig`` con las series ordenadas y fijadas a su
instantánea, la división común, los pesos y el origen de los datos. ``ranking_hash`` = SHA-256 del
JSON canónico de la identidad (sin ``code_version``, ``series_meta``, ``threshold_tuning`` ni el
propio hash; los campos de ``HASH_OMIT_IF_NONE`` nulos se omiten, como en H10). El orden de las
series en la petición no cambia el hash.

Fase 4, WP4b (A.5–A.7; decisiones H7, H8, H9, H29 y H36):
- Columna «Prueba» (H7, ``test_column``): solo el registro de estudios del par (también los
  eliminados) cuya prueba se solapa con la prueba común del universo; nunca métricas ni la
  ejecución de la prueba. Si hay varios estudios, manda el más grave: «contaminada» (ejecutada
  y contaminada) > «ejecutada» (limpia) > «pendiente» > «sin_estudio»; dentro de cada estado,
  el de la prueba más temprana. «Ejecutada» = la prueba ya se vio (``Study.test_viewed``).
- ``row_run_config(result, row, *, with_family)``: el ``RunConfig`` completo de una fila a partir
  de sus ``config_parts`` y de la configuración del ranking (análisis, estrategia, costes, los
  metadatos de sus series en ``series_meta`` y ``threshold_tuning``, que sigue a los umbrales,
  H33). ``data_origin`` es el de la fila (SINTETICO si alguna de sus series lo es, como lo fija
  ``run_pair``). Con ``with_family`` y una fila dentro de la familia lleva
  ``analysis.fdr_family`` (``row_family``: los p de ``family_tests`` con el par propio delante);
  nunca a una fila fuera de la familia, ni si la familia tiene menos de 2 pares (m = 2 es su
  familia propia). ``selection_record`` sale de ``config_parts`` (solo las clasificadas). Sin
  ``code_version``, ``config_hash`` ni semillas: los rellena ``run_pair``. ``configDeFila`` del
  cliente aplica la misma regla (fixture ``frontend/src/tabs/Cointegracion/fixtures/ranking.json``,
  generado por ``backend/scripts/gen_fixture_ranking.py``).
- ``reweight(result, weights)``: el mismo resultado ordenado con otros pesos (sin recalcular
  nada): puntajes, orden y puestos nuevos; ``config.weights`` y ``ranking_hash`` pasan a ser los
  de los pesos aplicados (``selection_record`` también) y ``weights`` sigue siendo el del cálculo.
- ``ranking_config_bytes(config)``: ``ranking_config.json`` (JSON indentado, claves ordenadas,
  LF; los campos de ``HASH_OMIT_IF_NONE`` y ``threshold_tuning`` nulos no se escriben).
  ``load_ranking_config(contenido)`` lo lee y ``verify_ranking_config(config)`` lo verifica, en
  este orden: ``schema_version`` distinto de 1 → ConfigError
  ``RANKING_CONFIG_VERSION_DESCONOCIDA``; ``ranking_hash`` ausente o distinto del recalculado →
  ``RANKING_CONFIG_HASH_DISTINTO``. Un archivo que no es JSON o no tiene la forma de
  ``UniverseRankConfig`` → ``RANKING_CONFIG_INVALIDO``.
- ``replay_universe(config, data, studies, report)`` (H29): verifica el archivo y vuelve a
  calcular el ranking con sus series fijadas, sus pesos, su ``threshold_tuning`` y sus fechas de
  corte CONGELADAS (``rank_universe(cut_dates=…)``; si no coinciden con las series →
  ``DIVISION_INCOHERENTE``). ``code_version`` y ``series_meta`` no intervienen; si
  ``code_version`` es distinto de la versión actual, el resultado lleva una nota. A diferencia
  de ``rank_universe``, una serie fijada que no se carga detiene la reproducción (decisión H53):
  DataError con el código del primer fallo (en la práctica ``SNAPSHOT_NO_ENCONTRADO``) y la lista
  de las series que faltan, en lugar de clasificar otro universo con otra familia (otro m) y
  otro hash.
"""

from __future__ import annotations

import hashlib
import json
import logging
import math
import time
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date
from typing import Any, Literal, NoReturn

import numpy as np
import pandas as pd
from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

from mrlab import DISCLAIMER
from mrlab.analysis.pair_pipeline import (
    STATUS_LABELS,
    AnalysisConfig,
    Cause,
    FdrFamily,
    IntegrationCache,
    PairAnalysis,
    PairStatus,
    add_discard_reasons,
    analyze_pair,
    apply_evidence_family,
    complete_ou_stability,
    pair_final_index,
)
from mrlab.analysis.runner import (
    _costs_cause,
    _segment_failure,
    analysis_recalibration,
    load_ref,
    segment_input,
)
from mrlab.backtest.costs import BPS, slippage_bps
from mrlab.backtest.engine import BacktestResult, run_backtest
from mrlab.backtest.split import (
    CutDates,
    SampleSplit,
    SplitConfig,
    compute_split,
    split_from_cut_dates,
)
from mrlab.data.service import DataService, FailFastDataService, trim_series
from mrlab.data.validation import clean_series, format_count
from mrlab.domain.errors import ConfigError, DataError, LabError
from mrlab.domain.models import DataOrigin, PriceSeries, Segment, SeriesMeta, SpreadType
from mrlab.domain.numbers import format_pct
from mrlab.model.ou import rolling_zscore
from mrlab.reporting.run_config import (
    HASH_OMIT_IF_NONE,
    MAX_RANKING_PAIRS,
    PairSpec,
    RunConfig,
    SelectionRecord,
    SeriesRef,
    ThresholdTuningRecord,
    _describe,
    _validation_problems,
    canonical_json,
    config_pair_key,
    git_version,
)
from mrlab.stats.cointegration import DIRECTION_ORDER, Direction
from mrlab.stats.multitest import FDR_METHOD_LABELS, adjust_pvalues, family_order
from mrlab.strategy.params import CostParams, StrategyParams, min_recalibration_window
from mrlab.studies import (
    Study,
    StudyStore,
    _pending_tests,
    _shown_by_older,
    _StoredStudy,
    pair_key,
)

logger = logging.getLogger("mrlab.ranking")

AB, BA = DIRECTION_ORDER

#: Tipo de trabajo del ranking (``JobManager.submit(kind=…)`` y ``RankingResult.kind``).
RANKING_KIND = "ranking"
#: Versión del esquema de ``ranking_config.json`` (``UniverseRankConfig``).
RANKING_SCHEMA_VERSION = 1
#: Series de un universo: de 2 a 30 (30 series = 435 pares, como ``MAX_CORRELATION_SERIES``).
MIN_UNIVERSE_SERIES = 2
MAX_UNIVERSE_SERIES = 30
#: Componentes del puntaje R1, en el orden en que se suman y se muestran.
COMPONENT_KEYS = (
    "cointegracion",
    "estabilidad",
    "vida_media",
    "calidad_ou",
    "costes",
    "validacion",
)
COMPONENT_LABELS = {
    "cointegracion": "Cointegración",
    "estabilidad": "Estabilidad",
    "vida_media": "Vida media",
    "calidad_ou": "Calidad del OU",
    "costes": "Costes",
    "validacion": "Validación",
}
#: Pesos por defecto de R1.
DEFAULT_WEIGHTS = {
    "cointegracion": 0.25,
    "estabilidad": 0.20,
    "vida_media": 0.15,
    "calidad_ou": 0.15,
    "costes": 0.10,
    "validacion": 0.15,
}
#: Tolerancia de la suma de los pesos (H5): sin normalizar en silencio.
WEIGHTS_SUM_TOL = 1e-9
#: Escala del p ajustado en s_cointegración: clip(1 − p_aj / 0,10).
P_ADJ_SCALE = 0.10
#: Vida media ideal [5, 63] y extremos 1 y 126 (en la unidad del par).
HALF_LIFE_MIN = 1.0
HALF_LIFE_IDEAL_LOW = 5.0
HALF_LIFE_IDEAL_HIGH = 63.0
HALF_LIFE_MAX = 126.0
#: Referencia del p de Ljung–Box en la calidad del OU.
LJUNG_BOX_REF = 0.05
#: Sharpe de validación que da s = 1, y operaciones mínimas para no reducirlo a la mitad.
SHARPE_REF = 2.0
MIN_VALIDATION_TRADES = 10
#: Validación común corta: menos sesiones que esta → nota «espera pocas operaciones por par».
SHORT_VALIDATION_SESSIONS = 126
#: Excepciones numéricas que dejan un par ⛔ en lugar de tumbar el trabajo (H35).
NUMERIC_EXCEPTIONS: tuple[type[BaseException], ...] = (
    np.linalg.LinAlgError,
    ValueError,
    FloatingPointError,
    ZeroDivisionError,
    OverflowError,
)
#: Fracción de pares con el cálculo fallido a partir de la cual la cabecera avisa (H35).
FAILED_PAIRS_ALERT_FRACTION = 0.10
#: Campos de ``UniverseRankConfig`` que no forman parte de la identidad (``ranking_hash``).
RANKING_HASH_EXCLUDED = frozenset(
    {"code_version", "series_meta", "threshold_tuning", "ranking_hash"}
)

#: Progreso de cada paso del trabajo.
_LOAD_END = 0.05
_PASS1_END = 0.85
_PASS2_END = 0.98

# --------------------------------------------------------------------------- textos

RANKING_ORDER_NOTE = (
    "Ordenado por evidencia estadística y calidad del modelo con pesos visibles, nunca por PnL "
    "retrospectivo. El periodo de prueba no interviene."
)
UNIFORM_THRESHOLDS_NOTE = (
    "La validación de todos los pares se simula con los mismos umbrales (entrada {entry}, salida "
    "{exit}, stop {stop}) y los mismos costes: el ranking nunca ajusta umbrales por par."
)
SELECTION_BIAS_NOTE = (
    "El puntaje usa el Sharpe de validación: la validación de un par elegido con este ranking es "
    "optimista. Solo la prueba de un estudio es una medida honesta."
)
TEST_PERIOD_NOTE = (
    "El ranking no mira el periodo de prueba común ({test_start} a {test_end}): cada serie se "
    "corta al final de la validación ({validation_end}) antes de analizar. La prueba de un par "
    "solo se ejecuta dentro de un estudio."
)
NO_TEST_PERIOD_NOTE = (
    "La división no tiene periodo de prueba: el ranking usa todos los datos hasta el "
    "{validation_end} y no queda ninguna prueba fuera de muestra común."
)
SHORT_VALIDATION_NOTE = "Validación de {n} sesiones: espera pocas operaciones por par."
INCOMPLETE_NOTE = "{n} pares no se pudieron calcular: el ranking está incompleto."
INCOMPLETE_NOTE_ONE = "1 par no se pudo calcular: el ranking está incompleto."
SYNTHETIC_UNIVERSE_NOTE = (
    "Datos SINTÉTICOS: alguna serie del universo fue generada por el laboratorio con parámetros "
    "conocidos; no son precios históricos."
)
#: Umbrales de la rejilla de un par (H6, H33): siempre nombra el par en el que se ajustaron.
RANKING_TUNING_NOTE = (
    "Umbrales de la rejilla: los umbrales de la estrategia (iguales para todos los pares) se "
    "eligieron con la validación de {pair} (K = {k}){edited}. En este ranking la validación de "
    "ese par es optimista; para los demás pares la validación no se usó en el ajuste, pero los "
    "umbrales no son los de partida."
)
RANKING_TUNING_EDITED = ", y después se editaron a mano"
#: Nota de la pasada 1 y 2 cuando el cálculo numérico falla (H35).
NUMERIC_FAILURE_TEXT = "el cálculo numérico falló en este par (detalle en el registro del servidor)"
#: Nota de s_validación cuando la simulación no fue posible (H35).
VALIDATION_NOT_SIMULATED = "la validación no se pudo simular: {message}"
VALIDATION_NO_TRADES = "sin operaciones en validación"
#: s₆ con β recalibrado y ningún tramo válido en la validación (H67): no pudo operar.
VALIDATION_NO_VALID_SEGMENTS = (
    "ningún tramo de la recalibración de β fue válido en validación ({valid} de {total}): el par "
    "no pudo operar"
)
#: Nota del ranking con β recalibrado (H67).
RECALIBRATION_RANKING_NOTE = (
    "La validación de cada par usa β recalibrado por tramos (ventana de {window} observaciones, "
    "cada {every}): el Sharpe de validación y su componente s₆ son los de esa simulación. Los "
    "demás componentes, la vida media y las bandas son los de la formación, con β fijo."
)
RECALIBRATION_NO_VALID_NOTE = (
    "En {count} ningún tramo de la recalibración fue válido en la validación (datos insuficientes "
    "o sin reversión; por ejemplo, una ventana de {window} observaciones que empieza antes del "
    "primer dato): no pudieron operar, y su s₆ vale 0 por eso, no porque los umbrales no se "
    "alcanzaran."
)
VALIDATION_FLAT = "sin variación del capital en validación"
STABILITY_NO_WINDOWS = "sin ventanas evaluables"

#: Motivos de exclusión de la familia (H1, H35) y su etiqueta breve (singular, plural).
EXCLUSION_LABELS: dict[str, tuple[str, str]] = {
    "SIN_ENGLE_GRANGER": ("⛔ sin Engle–Granger", "⛔ sin Engle–Granger"),
    "SERIES_COLINEALES": ("colineal", "colineales"),
    "P_NO_CALCULABLE": ("con p no calculable", "con p no calculable"),
    "CALCULO_NO_POSIBLE": ("con un fallo de cálculo", "con un fallo de cálculo"),
    "PERIODO_DE_PRUEBA_RESERVADO": (
        "no evaluado (prueba reservada)",
        "no evaluados (prueba reservada)",
    ),
    "SERIE_NO_CARGADA": ("con una serie no cargada", "con una serie no cargada"),
}
P_NOT_COMPUTABLE_MESSAGE = (
    "Engle–Granger no dio un p válido para este par; no entra en la corrección."
)
COLLINEAR_FAMILY_MESSAGE = (
    "Engle–Granger da un estadístico −∞ (series colineales): un p = 0 por colinealidad no es una "
    "prueba, así que el par no entra en la corrección (no desplaza a las demás pruebas)."
)

#: Segunda reserva (paso 8, H7): nota del par y frase de la cabecera de la familia.
RESERVED_DURING_NOTE = "reservado durante el cálculo"
RESERVED_AFTER_ONE = "m incluye 1 par que se reservó durante el cálculo; su fila no se muestra."
RESERVED_AFTER_MANY = (
    "m incluye {n} pares que se reservaron durante el cálculo; sus filas no se muestran."
)
#: Columna «Prueba» (H7): solo el registro de estudios, sin métricas.
TEST_COLUMN_WARNING = (
    "Elegir pares mirando la prueba es optimizar sobre la prueba: la prueba deja de ser una "
    "medida honesta de lo que pasaría con datos nuevos."
)
TEST_COLUMN_NONE = "sin estudio: la prueba sigue sin usar (se ejecuta en un estudio)"
TEST_COLUMN_NO_STORE = "sin registro de estudios: la prueba sigue sin usar en este ranking"
TEST_COLUMN_NO_COMMON_TEST = (
    "sin prueba común: la división del ranking no deja periodo de prueba fuera de muestra"
)
TEST_COLUMN_PENDING = "pendiente en el estudio {study} (reservada)"
TEST_COLUMN_PENDING_SHOWN = (
    "pendiente en el estudio {study} (no reservada: el estudio {older} ya mostró ese periodo como "
    "formación o validación)"
)
TEST_COLUMN_EXECUTED = "ejecutada en el estudio {study} (limpia)"
TEST_COLUMN_CONTAMINATED = "ejecutada en el estudio {study} (contaminada: {reason})"
TEST_COLUMN_DEFAULT_REASON = "la configuración cambió después de ver la prueba"
#: Reproducción (H29) con otra versión del código.
REPLAY_OTHER_VERSION_NOTE = (
    "Ranking calculado de nuevo con otra versión del código (el archivo se exportó con la "
    "versión {old}; esta es la {new}): si el cálculo cambió entre versiones, el resultado puede "
    "no coincidir con el original."
)
#: Nombre con que los mensajes citan el archivo de configuración del ranking.
RANKING_CONFIG_NAME = "ranking_config.json"
#: Reproducción (H29, H53) en la que alguna serie fijada no se carga: se detiene.
REPLAY_INCOMPLETE_MESSAGE = (
    "La reproducción del ranking se detuvo: {missing} de las {total} series fijadas en "
    f"{RANKING_CONFIG_NAME} no se pudieron cargar ({{listed}}). Sin ellas el universo, la familia "
    "de la corrección por pruebas múltiples (m = 2 × pares) y el hash del ranking serían otros, "
    "así que el resultado no reproduciría el ranking original. Copia en la caché las "
    "instantáneas que faltan (por ejemplo, la carpeta de datos de quien exportó el ZIP) o calcula "
    "un ranking nuevo con esas series."
)


# --------------------------------------------------------------------------- formato


def _num(x: float, decimals: int = 2) -> str:
    """Número con coma decimal y punto de miles (convención de la interfaz)."""
    return f"{x:,.{decimals}f}".replace(",", "_").replace(".", ",").replace("_", ".")


def _p(p: float) -> str:
    return "< 0,0001" if p < 1e-4 else _num(p, 4)


def _pct(fraction: float) -> str:
    """Porcentaje de una proporción CALCULADA, con coma decimal: un decimal como mucho
    (0,6 → «60 %», 0,2727… → «27,3 %», H75) y, por debajo del 1 %, dos cifras significativas
    para que un valor distinto de 0 no salga «0 %» (0,0004 → «0,04 %», H81). Los valores que
    elige el alumno (α, fracciones de la división) se escriben exactos con ``format_pct``."""
    value = 100 * fraction
    digits = 1 - math.floor(math.log10(abs(value))) if 0 < abs(value) < 1 else 1
    text = f"{value:.{digits}f}".rstrip("0").rstrip(".")
    return ("0" if text in ("", "-0") else text).replace(".", ",") + " %"


def min_train_fraction(min_train_obs: int, n: int) -> float | None:
    """Menor fracción de formación, redondeada hacia arriba a 0,1 %, con la que ``n`` fechas
    dejan ``min_train_obs`` en formación (con 500 y 1.500: 0,334). None si ni con una fracción
    < 1 alcanzan (la validación necesita al menos una fecha)."""
    if n <= 0:
        return None
    fraction = math.ceil(1000 * min_train_obs / n) / 1000
    while math.floor(n * fraction) < min_train_obs:
        fraction = round(fraction + 0.001, 3)
    return fraction if fraction < 1 and n - math.floor(n * fraction) >= 1 else None


def _int(n: int) -> str:
    return f"{n:,}".replace(",", ".")


def _plural(n: int, singular: str, plural: str) -> str:
    """«1 par», «2 pares»: el número (con punto de miles) y la palabra que concuerda."""
    return format_count(n, singular, plural)


def _finite(x: float | None) -> float | None:
    """El valor si es finito; None si falta o es NaN/±∞ (JSON no admite NaN)."""
    if x is None:
        return None
    x = float(x)
    return x if math.isfinite(x) else None


def _remaining(seconds: float) -> str:
    s = max(0, int(round(seconds)))
    if s < 60:
        return f"≈ {s} s restantes"
    minutes, s = divmod(s, 60)
    return f"≈ {minutes} min {s} s restantes" if s else f"≈ {minutes} min restantes"


def _series_id(ref: SeriesRef) -> tuple[str, str]:
    """Identidad de una serie: (proveedor en minúsculas, símbolo en mayúsculas)."""
    return ref.provider.strip().lower(), ref.symbol.strip().upper()


# --------------------------------------------------------------------------- petición


class ScoreWeights(BaseModel):
    """Pesos del puntaje R1 (H5): seis pesos ≥ 0 que suman 1 (± 1e-9). No se normalizan."""

    model_config = ConfigDict(extra="forbid")

    cointegracion: float = Field(0.25, description="Peso de s_cointegración (p ajustado)")
    estabilidad: float = Field(0.20, description="Peso de s_estabilidad (ventanas de 252)")
    vida_media: float = Field(0.15, description="Peso de s_vida_media (ideal entre 5 y 63)")
    calidad_ou: float = Field(0.15, description="Peso de s_calidad_ou (Ljung–Box y CV de λ)")
    costes: float = Field(0.10, description="Peso de s_costes (coste ida y vuelta frente a σ_eq)")
    validacion: float = Field(0.15, description="Peso de s_validación (Sharpe de validación)")

    @model_validator(mode="before")
    @classmethod
    def _check(cls, data: Any) -> Any:
        """Pesos finitos, ≥ 0 y que suman 1; si no, ConfigError ``PESOS_INVALIDOS``."""
        if not isinstance(data, dict):
            return data
        values: dict[str, float] = {}
        problems: list[str] = []
        for key in COMPONENT_KEYS:
            raw = data.get(key, DEFAULT_WEIGHTS[key])
            if isinstance(raw, bool) or not isinstance(raw, int | float):
                continue  # de otro tipo: lo valida pydantic
            x = float(raw)
            if not math.isfinite(x):
                problems.append(f"el peso «{key}» no es un número finito")
            elif x < 0:
                problems.append(f"el peso «{key}» es negativo ({_num(x, 4)})")
            values[key] = x
        if not problems and len(values) == len(COMPONENT_KEYS):
            total = sum(values[k] for k in COMPONENT_KEYS)
            if abs(total - 1.0) > WEIGHTS_SUM_TOL:
                problems.append(
                    f"los pesos suman {format(total, '.10g').replace('.', ',')}; deben sumar 1 "
                    "(no se normalizan automáticamente)"
                )
        if problems:
            raise ConfigError(
                "Pesos del puntaje no válidos: " + "; ".join(problems) + ".",
                code="PESOS_INVALIDOS",
                details={"problemas": problems, "pesos": {k: data.get(k) for k in COMPONENT_KEYS}},
            )
        return data

    def as_dict(self) -> dict[str, float]:
        """Pesos en el orden de ``COMPONENT_KEYS``."""
        return {k: float(getattr(self, k)) for k in COMPONENT_KEYS}


class UniverseSeries(BaseModel):
    """Serie del universo y, si no es ejecutable (índice o futuro), su proxy ejecutable."""

    model_config = ConfigDict(extra="forbid")

    ref: SeriesRef = Field(description="Serie de análisis (proveedor, símbolo, instantánea, rango)")
    exec: SeriesRef | None = Field(
        None, description="Instrumento ejecutable de ESA serie (proxy); null = la propia serie"
    )


def _sorted_series(series: Iterable[UniverseSeries]) -> list[UniverseSeries]:
    """Orden canónico del universo: por (proveedor, símbolo), sin distinguir mayúsculas."""
    return sorted(series, key=lambda s: _series_id(s.ref))


def validate_ranking_request(
    series: Sequence[UniverseSeries], analysis: AnalysisConfig, strategy: StrategyParams
) -> None:
    """Comprobaciones previas al trabajo (A.1; H25). ConfigError en español:
    ``UNIVERSO_INSUFICIENTE`` / ``UNIVERSO_DEMASIADO_GRANDE`` (de 2 a 30 series),
    ``UNIVERSO_DUPLICADO``, ``CONFIGURACION_ANALISIS_INVALIDA`` (familia fijada, dirección fijada
    o división sin validación) y ``CONFIGURACION_ESTRATEGIA_INVALIDA`` (ventana de la
    recalibración por debajo del mínimo de los rezagos)."""
    n = len(series)
    if n < MIN_UNIVERSE_SERIES or n > MAX_UNIVERSE_SERIES:
        raise ConfigError(
            f"El ranking necesita entre {MIN_UNIVERSE_SERIES} y {MAX_UNIVERSE_SERIES} series "
            f"(se recibieron {n}).",
            code="UNIVERSO_INSUFICIENTE"
            if n < MIN_UNIVERSE_SERIES
            else "UNIVERSO_DEMASIADO_GRANDE",
            details={"n_series": n, "minimo": MIN_UNIVERSE_SERIES, "maximo": MAX_UNIVERSE_SERIES},
        )
    seen: dict[tuple[str, str], int] = {}
    for s in series:
        key = _series_id(s.ref)
        seen[key] = seen.get(key, 0) + 1
    repeated = sorted(key for key, count in seen.items() if count > 1)
    if repeated:
        listed = ", ".join(f"«{sym}» ({prov}) {seen[(prov, sym)]} veces" for prov, sym in repeated)
        raise ConfigError(
            f"El universo repite series: {listed}. Cada serie debe aparecer una sola vez.",
            code="UNIVERSO_DUPLICADO",
            details={"repetidas": [{"provider": p, "symbol": s} for p, s in repeated]},
        )
    if analysis.fdr_family is not None:
        raise ConfigError(
            "Configuración del análisis no válida: la familia de la corrección por pruebas "
            "múltiples la crea el ranking con todos sus pares; deja «analysis.fdr_family» vacío "
            "(null).",
            code="CONFIGURACION_ANALISIS_INVALIDA",
            details={"campo": "analysis.fdr_family"},
        )
    if analysis.direction is not None:
        raise ConfigError(
            "En el ranking la dirección se elige en cada par por el menor p sin ajustar; deja la "
            "dirección en automática.",
            code="CONFIGURACION_ANALISIS_INVALIDA",
            details={"campo": "analysis.direction", "valor": analysis.direction.value},
        )
    if analysis.split.validation <= 0:
        raise ConfigError(
            "El ranking puntúa la validación: elige una división con validación mayor que 0.",
            code="CONFIGURACION_ANALISIS_INVALIDA",
            details={"campo": "analysis.split.validation", "valor": analysis.split.validation},
        )
    recal = strategy.beta_recalibration
    if recal is not None:
        minimum = min_recalibration_window(analysis.maxlag)
        if recal.window < minimum:
            raise ConfigError(
                "Recalibración de β no válida: «strategy.beta_recalibration.window» "
                f"(observaciones de cada estimación) debe ser al menos {minimum} con "
                f"{analysis.maxlag} rezagos máximos: max(60, 2·(rezagos + 2) + 31); "
                f"recibido: {recal.window}.",
                code="CONFIGURACION_ESTRATEGIA_INVALIDA",
                details={
                    "campo": "strategy.beta_recalibration.window",
                    "window": recal.window,
                    "minimo": minimum,
                    "maxlag": analysis.maxlag,
                },
            )


class RankingRequest(BaseModel):
    """Petición del ranking en el núcleo (A.1): la API la construye con su ``UniverseRankRequest``.

    Los umbrales y costes son los MISMOS para todos los pares (H6). ``threshold_tuning`` declara
    la procedencia de los umbrales si salen de la rejilla de un par: se guarda fuera de
    ``ranking_hash`` y el resultado lo avisa."""

    model_config = ConfigDict(extra="forbid")

    series: list[UniverseSeries] = Field(description="Series del universo (de 2 a 30)")
    analysis: AnalysisConfig = Field(
        default_factory=AnalysisConfig, description="Configuración del análisis de cada par"
    )
    strategy: StrategyParams = Field(
        default_factory=StrategyParams, description="Umbrales iguales para todos los pares"
    )
    costs: CostParams = Field(default_factory=CostParams, description="Costes de la validación")
    weights: ScoreWeights = Field(default_factory=ScoreWeights, description="Pesos del puntaje R1")
    threshold_tuning: ThresholdTuningRecord | None = Field(
        None, description="Procedencia de los umbrales si salen de la rejilla de un par"
    )

    @model_validator(mode="after")
    def _check(self) -> RankingRequest:
        validate_ranking_request(self.series, self.analysis, self.strategy)
        return self


# --------------------------------------------------------------------------- configuración


class UniverseCutDates(BaseModel):
    """División común del universo (H3): rango del universo y fechas de corte."""

    universe_start: date = Field(description="Primera fecha común del universo")
    train_end: date = Field(description="Última fecha de la formación común")
    validation_end: date = Field(description="Última fecha de la validación común")
    universe_end: date = Field(description="Última fecha común del universo (fin de la prueba)")

    def cut(self) -> CutDates:
        return CutDates(train_end=self.train_end, validation_end=self.validation_end)


class UniverseRankConfig(BaseModel):
    """Configuración reproducible del ranking (H8): contenido de ``ranking_config.json``."""

    schema_version: int = Field(RANKING_SCHEMA_VERSION, description="Versión del esquema (1)")
    series: list[UniverseSeries] = Field(
        description="Series del universo fijadas a su instantánea, en orden (proveedor, símbolo)"
    )
    analysis: AnalysisConfig = Field(description="Configuración del análisis de cada par")
    strategy: StrategyParams = Field(description="Umbrales y parámetros iguales para todos")
    costs: CostParams = Field(description="Costes de la validación")
    weights: ScoreWeights = Field(description="Pesos del puntaje")
    cut_dates: UniverseCutDates = Field(description="División común del universo")
    data_origin: DataOrigin = Field(description="HISTORICO o SINTETICO (si alguna serie lo es)")
    code_version: str | None = Field(None, description="Versión del código (fuera del hash)")
    series_meta: list[SeriesMeta] = Field(
        default_factory=list, description="Metadatos de las series usadas (fuera del hash)"
    )
    threshold_tuning: ThresholdTuningRecord | None = Field(
        None, description="Procedencia de los umbrales (fuera del hash)"
    )
    ranking_hash: str | None = Field(None, description="SHA-256 de la identidad del ranking")


def ranking_identity(config: UniverseRankConfig) -> dict[str, Any]:
    """Contenido que identifica el ranking: sin ``RANKING_HASH_EXCLUDED`` y sin los campos de
    ``HASH_OMIT_IF_NONE`` que son None (la misma regla que ``RunConfig``, H10). Las series van
    en orden (proveedor, símbolo): el orden de la petición no cambia el hash."""
    dump = config.model_dump(mode="json", exclude=set(RANKING_HASH_EXCLUDED))
    dump["series"] = sorted(
        dump["series"],
        key=lambda s: (s["ref"]["provider"].strip().lower(), s["ref"]["symbol"].strip().upper()),
    )
    for path in HASH_OMIT_IF_NONE:
        section, name = path.split(".")
        part = dump.get(section)
        if isinstance(part, dict) and name in part and part[name] is None:
            dump[section] = {k: v for k, v in part.items() if k != name}
    return dump


def ranking_hash(config: UniverseRankConfig) -> str:
    """SHA-256 hexadecimal del JSON canónico de ``ranking_identity`` (H8)."""
    return hashlib.sha256(canonical_json(ranking_identity(config)).encode("utf-8")).hexdigest()


def ranking_config_bytes(config: UniverseRankConfig) -> bytes:
    """Contenido de ``ranking_config.json``: JSON indentado, claves ordenadas, UTF-8 y LF, con
    ``ranking_hash`` y ``code_version``. Como en ``run_config.json`` (H10), los campos de
    ``HASH_OMIT_IF_NONE`` y ``threshold_tuning`` nulos no se escriben (al leerlo valen None)."""
    payload = config.model_dump(mode="json")
    for path in HASH_OMIT_IF_NONE:
        section, name = path.split(".")
        part = payload.get(section)
        if isinstance(part, dict) and name in part and part[name] is None:
            payload[section] = {k: v for k, v in part.items() if k != name}
    if payload.get("threshold_tuning") is None:
        payload.pop("threshold_tuning", None)
    text = json.dumps(
        payload,
        sort_keys=True,
        separators=(",", ": "),
        ensure_ascii=False,
        allow_nan=False,
        indent=2,
    )
    return (text + "\n").encode("utf-8")


def _invalid_ranking_config(problem: str, details: dict[str, Any]) -> ConfigError:
    return ConfigError(
        f"El archivo {RANKING_CONFIG_NAME} no es válido: {problem}. Vuelve a exportar el ranking "
        "desde el laboratorio.",
        code="RANKING_CONFIG_INVALIDO",
        details={"path": RANKING_CONFIG_NAME, **details},
    )


def _check_schema_version(version: Any) -> None:
    if isinstance(version, bool) or version != RANKING_SCHEMA_VERSION:
        raise ConfigError(
            f"El archivo {RANKING_CONFIG_NAME} usa la versión de esquema {version!r}, que esta "
            f"versión del laboratorio no conoce (solo entiende la versión "
            f"{RANKING_SCHEMA_VERSION}). Vuelve a exportar el ranking con esta versión del "
            "laboratorio o calcúlalo de nuevo con POST /api/universe/rank.",
            code="RANKING_CONFIG_VERSION_DESCONOCIDA",
            details={"schema_version": version, "soportada": RANKING_SCHEMA_VERSION},
        )


def verify_ranking_config(config: UniverseRankConfig) -> UniverseRankConfig:
    """Comprobaciones 1 y 2 de la reproducción (H29), en este orden: ``schema_version`` igual a 1
    (si no, ``RANKING_CONFIG_VERSION_DESCONOCIDA``) y ``ranking_hash`` igual al recalculado sobre
    la identidad (si no, o si falta, ``RANKING_CONFIG_HASH_DISTINTO``). Devuelve la misma
    configuración."""
    _check_schema_version(config.schema_version)
    expected = ranking_hash(config)
    if config.ranking_hash != expected:
        stored = config.ranking_hash
        raise ConfigError(
            "El archivo se modificó después de exportarlo: el hash no coincide. Vuelve a exportar "
            "el ranking o usa POST /api/universe/rank.",
            code="RANKING_CONFIG_HASH_DISTINTO",
            details={"path": RANKING_CONFIG_NAME, "guardado": stored, "calculado": expected},
        )
    return config


def load_ranking_config(content: bytes | str | Mapping[str, Any]) -> UniverseRankConfig:
    """Lee ``ranking_config.json`` (bytes, texto o el objeto ya decodificado) y lo verifica con
    ``verify_ranking_config``. La versión del esquema se comprueba ANTES de interpretar el resto
    (un esquema futuro puede tener otra forma)."""
    if isinstance(content, Mapping):
        raw: Any = dict(content)
    else:
        try:
            text = content.decode("utf-8-sig") if isinstance(content, bytes) else content
            raw = json.loads(text.removeprefix("\ufeff"))
        except UnicodeDecodeError:
            raise _invalid_ranking_config(
                "no está codificado en UTF-8", {"motivo": "codificacion"}
            ) from None
        except json.JSONDecodeError as exc:
            raise _invalid_ranking_config(
                f"no es un JSON válido (línea {exc.lineno}, columna {exc.colno})",
                {"linea": exc.lineno, "columna": exc.colno},
            ) from None
    if not isinstance(raw, dict):
        raise _invalid_ranking_config("no contiene un objeto JSON", {})
    _check_schema_version(raw.get("schema_version", RANKING_SCHEMA_VERSION))
    unknown = sorted(set(raw) - set(UniverseRankConfig.model_fields))
    if unknown:
        raise _invalid_ranking_config(
            "tiene campos que no son de un ranking_config.json ("
            + ", ".join(f"«{k}»" for k in unknown)
            + ")",
            {"campos": unknown},
        )
    try:
        config = UniverseRankConfig.model_validate(raw)
    except ValidationError as exc:
        problems = _validation_problems(exc)
        listed = "; ".join(_describe(p) for p in problems[:5])
        raise _invalid_ranking_config(listed, {"errores": problems}) from None
    return verify_ranking_config(config)


# --------------------------------------------------------------------------- resultado


class ErrorInfo(BaseModel):
    """Error en español con código estable (como el de la API)."""

    code: str = Field(description="Código estable del error")
    message: str = Field(description="Mensaje en español")
    details: dict[str, Any] = Field(default_factory=dict, description="Datos adicionales")


class SeriesNotLoaded(BaseModel):
    """Serie del universo que no se pudo cargar (ella o su instrumento ejecutable)."""

    provider: str = Field(description="Proveedor de la serie")
    symbol: str = Field(description="Símbolo de la serie")
    exec_symbol: str | None = Field(
        None, description="Símbolo del ejecutable si el que falló fue el ejecutable"
    )
    error: ErrorInfo = Field(description="Error de la carga, en español")


class ScoreComponent(BaseModel):
    """Componente sᵢ ∈ [0, 1] del puntaje con sus entradas y una nota (H5)."""

    value: float = Field(description="Valor del componente, entre 0 y 1")
    inputs: dict[str, float | int | bool | str | None] = Field(
        description="Entradas de la fórmula (para recalcular con otros pesos)"
    )
    note: str = Field(description="Cómo se calculó, en español")


class ValidationSummary(BaseModel):
    """Resumen de la validación simulada de un par clasificado (nunca la prueba)."""

    sharpe: float | None = Field(description="Sharpe de validación (null sin variación)")
    n_trades: int = Field(description="Operaciones cerradas en validación")
    net_pnl: float = Field(description="PnL neto de validación (informativo; no ordena)")
    total_costs: float = Field(description="Costes totales de validación")
    insufficient_sample: bool = Field(description="True si hay menos de 10 operaciones")
    recalibration_valid: int | None = Field(
        None,
        description=(
            "Con β recalibrado: tramos de la recalibración válidos en la validación (H67); null "
            "con β fijo"
        ),
    )
    recalibration_segments: int | None = Field(
        None,
        description="Con β recalibrado: tramos de la recalibración en la validación; null con β fijo",
    )


TestColumnState = Literal["sin_estudio", "pendiente", "ejecutada", "contaminada"]


class TestColumn(BaseModel):
    """Columna «Prueba» (H7): solo el registro de estudios, sin métricas (la rellena WP4b)."""

    __test__ = False  # no es una clase de pruebas de pytest

    state: TestColumnState = Field(description="Estado de la prueba del par en los estudios")
    study_id: str | None = Field(None, description="Estudio del par, si lo hay")
    study_name: str | None = Field(None, description="Nombre del estudio")
    test_start: date | None = Field(None, description="Inicio de la prueba del estudio")
    test_end: date | None = Field(None, description="Fin de la prueba del estudio")
    note: str = Field(description="Explicación en español")


class RowConfigParts(BaseModel):
    """Lo que cambia de un par a otro en su ``RunConfig`` (H36): el resto sale de la
    configuración del ranking (``row_run_config``)."""

    pair: PairSpec = Field(
        description="Series del par con instantánea y el rango del universo (y sus ejecutables)"
    )
    frozen_split: SampleSplit = Field(
        description="División común COMPLETA del par (con la prueba común)"
    )
    selection_record: SelectionRecord | None = Field(
        None, description="Procedencia de la selección (solo en las filas clasificadas)"
    )


class FamilyExclusion(BaseModel):
    """Par que quedó fuera de la familia de la corrección, con su motivo."""

    a: str = Field(description="Símbolo de la serie A")
    b: str = Field(description="Símbolo de la serie B")
    pair_key: str = Field(description="Identidad del par («proveedor:SÍMBOLO|…»)")
    code: str = Field(description="Motivo (código estable)")
    message: str = Field(description="Motivo en español")


class ReservedAfter(BaseModel):
    """Par reservado durante el cálculo (paso 8, WP4b): cuenta en m, pero no se muestra."""

    a: str = Field(description="Símbolo de la serie A")
    b: str = Field(description="Símbolo de la serie B")
    pair_key: str = Field(description="Identidad del par")
    study_id: str = Field(description="Estudio que reservó la prueba")


class FamilyTest(BaseModel):
    """Una de las 2N pruebas de la familia (N pares), en orden canónico."""

    a: str = Field(description="Símbolo de la serie A")
    b: str = Field(description="Símbolo de la serie B")
    pair_key: str = Field(description="Identidad del par")
    direction: Direction = Field(description="Dirección de la prueba")
    dependent: str = Field(description="Serie dependiente de la regresión")
    independent: str = Field(description="Serie independiente de la regresión")
    p_raw: float = Field(description="p-value original (Engle–Granger, MacKinnon)")
    p_adjusted: float = Field(description="p-value ajustado con toda la familia (m = 2N, N pares)")
    rejected: bool = Field(description="True si el p ajustado es ≤ alpha_level")


class FamilyBlock(BaseModel):
    """Cabecera de la familia de la corrección del universo (A.4)."""

    method: str = Field(description="bh (Benjamini–Hochberg) o by (Benjamini–Yekutieli)")
    method_label: str = Field(description="Nombre del método")
    q: float = Field(
        description=(
            "fdr_q de la configuración: no cambia ningún p ajustado ni decide nada (A8). Decide "
            "alpha_level, que hace de q: p ajustado ≤ α equivale a la corrección con q = α"
        )
    )
    alpha_level: float = Field(description="Umbral del p ajustado que decide la evidencia")
    m: int = Field(description="Número de pruebas de la familia: m = 2N (dos por par)")
    n_pairs: int = Field(description="Pares en la familia (N; m = 2N)")
    n_rejected: int = Field(description="Pruebas con p ajustado ≤ alpha_level")
    n_pairs_rejected: int = Field(
        description="Pares con p ajustado ≤ alpha_level en la dirección elegida"
    )
    excluded: list[FamilyExclusion] = Field(description="Pares fuera de la familia y su motivo")
    reserved_after: list[ReservedAfter] = Field(
        default_factory=list, description="Pares reservados durante el cálculo (en m, sin fila)"
    )
    summary: str = Field(description="Resumen en español para la cabecera")


class NotEvaluatedPair(BaseModel):
    """Par no evaluado: su periodo está reservado por la prueba pendiente de un estudio."""

    a: str = Field(description="Símbolo de la serie A")
    b: str = Field(description="Símbolo de la serie B")
    pair_key: str = Field(description="Identidad del par")
    code: str = Field(description="Motivo (PERIODO_DE_PRUEBA_RESERVADO)")
    message: str = Field(description="Motivo, estudio, fechas y cómo seguir")
    study_id: str | None = Field(None, description="Estudio que reserva la prueba")
    note: str | None = Field(
        None, description="Nota adicional (p. ej. reservado durante el cálculo)"
    )


class RankingRow(BaseModel):
    """Par clasificado (✅ con la familia del universo y con permiso para operar)."""

    rank: int = Field(description="Puesto (1 = mayor puntaje)")
    a: str = Field(description="Símbolo de la serie A")
    b: str = Field(description="Símbolo de la serie B")
    pair_key: str = Field(description="Identidad del par")
    dependent: str = Field(description="Serie dependiente (dirección elegida)")
    independent: str = Field(description="Serie independiente")
    direction: Direction = Field(description="Dirección elegida (menor p sin ajustar)")
    status: PairStatus = Field(description="Estado del par (siempre ✅ en esta tabla)")
    status_label: str = Field(description="Estado en español")
    in_family: bool = Field(True, description="Siempre True: la fila está en la familia")
    score: float = Field(description="Puntaje compuesto Σ wᵢ·sᵢ")
    components: dict[str, ScoreComponent] = Field(description="Componentes s₁…s₆ con su desglose")
    p_raw: float | None = Field(description="p original de la dirección elegida")
    p_adj_universe: float | None = Field(description="p ajustado con la familia del universo")
    p_adj_pair: float | None = Field(description="p ajustado del par aislado (m = 2)")
    beta: float | None = Field(description="β de formación (hedge ratio)")
    half_life: float | None = Field(description="Vida media del OU (en la unidad del par)")
    time_unit: str | None = Field(description="Unidad de la vida media")
    sigma_eq: float | None = Field(description="σ de equilibrio del OU (unidades del spread)")
    cost_ratio: float | None = Field(
        description="Coste ida y vuelta / ((z_entrada − z_salida)·σ_eq)"
    )
    validation: ValidationSummary | None = Field(
        description="Validación simulada (null si no se pudo simular)"
    )
    validation_error: str | None = Field(None, description="Por qué no se pudo simular")
    illustrative_only: bool = Field(description="True si el resultado es solo ilustrativo")
    illustrative_reasons: list[str] = Field(description="Motivos del «solo ilustrativo»")
    discard_reasons: list[Cause] = Field(description="Razones del panel de descarte")
    test_column: TestColumn | None = Field(None, description="Columna «Prueba» (solo estudios)")
    synthetic: bool = Field(description="True si el par usa datos SINTÉTICOS")
    config_parts: RowConfigParts = Field(description="Partes propias del RunConfig de la fila")


class DiscardedRow(BaseModel):
    """Par evaluado que no se clasificó (⛔ incluidos), con todas sus causas (H4)."""

    a: str = Field(description="Símbolo de la serie A")
    b: str = Field(description="Símbolo de la serie B")
    pair_key: str = Field(description="Identidad del par")
    status: PairStatus = Field(description="Estado del par")
    status_label: str = Field(description="Estado en español")
    causes: list[Cause] = Field(description="Causas del estado")
    discard_reasons: list[Cause] = Field(description="Razones del panel de descarte")
    strategy_allowed: bool = Field(description="True si el OU es válido y nada bloquea")
    ou_valid: bool = Field(description="True si el OU de formación es válido")
    direction: Direction | None = Field(None, description="Dirección elegida (si hubo EG)")
    p_raw: float | None = Field(description="p original de la dirección elegida")
    p_adj_universe: float | None = Field(description="p ajustado del universo (null fuera)")
    p_adj_pair: float | None = Field(description="p ajustado del par aislado (m = 2)")
    in_family: bool = Field(description="True si el par está en la familia de la corrección")
    family_exclusion: FamilyExclusion | None = Field(
        None, description="Motivo por el que quedó fuera de la familia"
    )
    frac_fail: float | None = Field(description="Fracción de ventanas fallidas")
    beta_sign_change: bool | None = Field(description="True si β cambia de signo")
    test_column: TestColumn | None = Field(None, description="Columna «Prueba» (solo estudios)")
    synthetic: bool = Field(description="True si el par usa datos SINTÉTICOS")
    config_parts: RowConfigParts = Field(description="Partes propias del RunConfig de la fila")


class UniverseSplit(BaseModel):
    """División común del universo con sus tamaños."""

    universe_start: date = Field(description="Primera fecha común")
    universe_end: date = Field(description="Última fecha común")
    n_universe: int = Field(description="Fechas comunes del universo")
    train_end: date = Field(description="Fin de la formación común")
    validation_start: date | None = Field(description="Inicio de la validación común")
    validation_end: date = Field(description="Fin de la validación común")
    test_start: date | None = Field(description="Inicio de la prueba común (null si no hay)")
    n_train: int = Field(description="Fechas comunes de formación")
    n_validation: int = Field(description="Fechas comunes de validación")
    n_test: int = Field(description="Fechas comunes de prueba (no se usan)")


class RankingResult(BaseModel):
    """Resultado del trabajo de ranking (A.5)."""

    kind: Literal["ranking"] = Field(RANKING_KIND, description="Tipo de resultado")
    disclaimer: str = Field(DISCLAIMER, description="Aviso educativo obligatorio")
    synthetic: bool = Field(False, description="True si alguna serie es SINTÉTICA")
    config: UniverseRankConfig = Field(description="Configuración reproducible con su hash")
    weights: ScoreWeights = Field(description="Pesos del cálculo")
    split: UniverseSplit = Field(description="División común del universo")
    n_pairs: int = Field(description="Pares del universo pedido (n·(n−1)/2)")
    family: FamilyBlock = Field(description="Familia de la corrección por pruebas múltiples")
    family_tests: list[FamilyTest] = Field(description="Pruebas de la familia en orden canónico")
    rows: list[RankingRow] = Field(description="Pares clasificados, ordenados por puntaje")
    discarded: list[DiscardedRow] = Field(description="Pares descartados en orden canónico")
    not_evaluated: list[NotEvaluatedPair] = Field(description="Pares no evaluados")
    series_not_loaded: list[SeriesNotLoaded] = Field(description="Series que no se cargaron")
    notes: list[str] = Field(description="Notas de la cabecera, en español")


# --------------------------------------------------------------------------- componentes


def clip01(x: float) -> float:
    """Recorta a [0, 1]."""
    return min(1.0, max(0.0, x))


def score_cointegracion(p_adjusted: float, *, m: int | None = None) -> ScoreComponent:
    """s₁ = clip(1 − p_aj/0,10), con el p ajustado del UNIVERSO de la dirección elegida."""
    value = clip01(1.0 - p_adjusted / P_ADJ_SCALE)
    family = f" (m = {_int(m)})" if m is not None else ""
    return ScoreComponent(
        value=value,
        inputs={"p_ajustado": p_adjusted, "referencia": P_ADJ_SCALE, "m": m},
        note=(
            f"p ajustado del universo {_p(p_adjusted)}{family}: clip(1 − p/0,10) = "
            f"{_num(value, 3)}."
        ),
    )


def score_estabilidad(frac_fail: float | None, beta_sign_change: bool) -> ScoreComponent:
    """s₂ = 1 − fracción de ventanas fallidas; 0 si β cambia de signo o sin ventanas."""
    inputs: dict[str, Any] = {"frac_fail": frac_fail, "beta_sign_change": beta_sign_change}
    if beta_sign_change:
        return ScoreComponent(
            value=0.0, inputs=inputs, note="β cambia de signo entre ventanas: s = 0."
        )
    if frac_fail is None:
        return ScoreComponent(
            value=0.0,
            inputs=inputs,
            note=f"{STABILITY_NO_WINDOWS} (formación más corta que la ventana): s = 0.",
        )
    value = clip01(1.0 - frac_fail)
    return ScoreComponent(
        value=value,
        inputs=inputs,
        note=f"{_pct(frac_fail)} de ventanas fallidas: 1 − {_num(frac_fail, 3)} = {_num(value, 3)}.",
    )


def score_vida_media(half_life: float | None, time_unit: str | None) -> ScoreComponent:
    """s₃: 1 en [5, 63]; (h − 1)/4 en [1, 5]; (126 − h)/63 en [63, 126]; 0 fuera (unidad del
    par: días de negociación o calendario de 7 días en cripto)."""
    inputs: dict[str, Any] = {"vida_media": half_life, "unidad": time_unit}
    if half_life is None or not math.isfinite(half_life):
        return ScoreComponent(
            value=0.0, inputs=inputs, note="Sin vida media (OU no válido): s = 0."
        )
    h = float(half_life)
    if HALF_LIFE_IDEAL_LOW <= h <= HALF_LIFE_IDEAL_HIGH:
        value, rule = 1.0, "dentro de [5, 63]"
    elif HALF_LIFE_MIN <= h < HALF_LIFE_IDEAL_LOW:
        value, rule = (h - HALF_LIFE_MIN) / (HALF_LIFE_IDEAL_LOW - HALF_LIFE_MIN), "(h − 1)/4"
    elif HALF_LIFE_IDEAL_HIGH < h <= HALF_LIFE_MAX:
        value = (HALF_LIFE_MAX - h) / (HALF_LIFE_MAX - HALF_LIFE_IDEAL_HIGH)
        rule = "(126 − h)/63"
    else:
        value, rule = 0.0, "fuera de [1, 126]"
    unit = f" ({time_unit})" if time_unit else ""
    return ScoreComponent(
        value=clip01(value),
        inputs=inputs,
        note=f"Vida media {_num(h, 1)}{unit}: {rule} → {_num(clip01(value), 3)}.",
    )


def score_calidad_ou(
    ljung_box_pvalue: float | None, cv_lambda: float | None, *, cv_note: str | None = None
) -> ScoreComponent:
    """s₄ = ½·min(1, p_LB/0,05) + ½·(1 − min(1, CV λ)). Sin Ljung–Box o sin CV de λ (menos de
    2 ventanas estimables), esa mitad vale 0 con nota."""
    lb = _finite(ljung_box_pvalue)
    cv = _finite(cv_lambda)
    notes: list[str] = []
    if lb is None:
        lb_half = 0.0
        notes.append("sin p de Ljung–Box: esa mitad vale 0")
    else:
        lb_half = 0.5 * min(1.0, max(0.0, lb) / LJUNG_BOX_REF)
        notes.append(f"Ljung–Box (rezago 20) p = {_p(lb)} → {_num(lb_half, 3)}")
    if cv is None:
        cv_half = 0.0
        notes.append(
            cv_note or "CV de λ no disponible (menos de 2 ventanas estimables): esa mitad vale 0"
        )
    else:
        cv_half = 0.5 * (1.0 - min(1.0, max(0.0, cv)))
        notes.append(f"CV de λ = {_num(cv, 3)} → {_num(cv_half, 3)}")
    value = clip01(lb_half + cv_half)
    return ScoreComponent(
        value=value,
        inputs={"ljung_box_p": lb, "cv_lambda": cv},
        note="; ".join(notes) + f". Total {_num(value, 3)}.",
    )


def cost_in_spread_units(
    *,
    beta: float,
    spread_type: SpreadType,
    commission_bps: float,
    slippage_y_bps: float,
    slippage_x_bps: float,
    price_y: float | None = None,
    price_x: float | None = None,
) -> float:
    """Coste de ida y vuelta de una operación en unidades del spread (C_X, H5).

    Cada pierna se compra y se vende una vez, con comisión c y slippage s (fracciones: pb/10⁴):
    - spread logarítmico (por unidad de nocional de A): 2·[(c + s_y) + |β|·(c + s_x)];
    - spread en precios (por unidad de A, con los últimos precios de formación P_y, P_x):
      2·[(c + s_y)·P_y + |β|·(c + s_x)·P_x].
    Sin préstamo ni financiación (dependen de la duración)."""
    c = commission_bps / BPS
    s_y = slippage_y_bps / BPS
    s_x = slippage_x_bps / BPS
    b = abs(float(beta))
    if SpreadType(spread_type) == SpreadType.LOG:
        return 2.0 * ((c + s_y) + b * (c + s_x))
    if price_y is None or price_x is None:
        raise ValueError("El spread en precios necesita los últimos precios de formación.")
    return 2.0 * ((c + s_y) * abs(price_y) + b * (c + s_x) * abs(price_x))


def score_costes(
    cost: float, *, entry_z: float, exit_z: float, sigma_eq: float | None
) -> tuple[ScoreComponent, float | None]:
    """s₅ = clip(1 − C_X/((z_e − z_s)·σ_eq)). Devuelve el componente y el cociente."""
    band = entry_z - exit_z
    inputs: dict[str, Any] = {
        "coste_ida_vuelta": cost,
        "z_entrada": entry_z,
        "z_salida": exit_z,
        "sigma_eq": sigma_eq,
    }
    if sigma_eq is None or not math.isfinite(sigma_eq) or sigma_eq <= 0 or band <= 0:
        return (
            ScoreComponent(value=0.0, inputs=inputs, note="Sin σ_eq válido: s = 0."),
            None,
        )
    ratio = cost / (band * sigma_eq)
    value = clip01(1.0 - ratio)
    return (
        ScoreComponent(
            value=value,
            inputs=inputs,
            note=(
                f"Coste ida y vuelta {_num(cost, 6)} frente a (z_entrada − z_salida)·σ_eq = "
                f"{_num(band, 2)} × {_num(sigma_eq, 6)}: cociente {_num(ratio, 3)} → "
                f"{_num(value, 3)}. Sin préstamo ni financiación (dependen de la duración)."
            ),
        ),
        ratio,
    )


def score_validacion(
    sharpe: float | None,
    n_trades: int | None,
    *,
    failure: str | None = None,
    recalibration: tuple[int, int] | None = None,
) -> ScoreComponent:
    """s₆ = clip(Sharpe_val/2), ×½ con menos de 10 operaciones. Sharpe None con la simulación
    hecha: 0 («sin operaciones en validación» o «sin variación del capital»; con β recalibrado
    y ningún tramo válido, H67, «ningún tramo de la recalibración de β fue válido…»).
    Simulación imposible (``failure``): 0 con «la validación no se pudo simular: …» (H35).
    ``recalibration`` = (tramos válidos, tramos) de la validación con β recalibrado."""
    inputs: dict[str, Any] = {
        "sharpe": _finite(sharpe),
        "operaciones": n_trades,
        "minimo_operaciones": MIN_VALIDATION_TRADES,
    }
    if recalibration is not None:
        inputs["tramos_validos"] = recalibration[0]
        inputs["tramos"] = recalibration[1]
    if failure is not None:
        return ScoreComponent(
            value=0.0, inputs=inputs, note=VALIDATION_NOT_SIMULATED.format(message=failure)
        )
    trades = int(n_trades or 0)
    s = _finite(sharpe)
    if s is None:
        if recalibration is not None and recalibration[0] == 0:
            note = VALIDATION_NO_VALID_SEGMENTS.format(
                valid=_int(recalibration[0]), total=_int(recalibration[1])
            )
        else:
            note = VALIDATION_NO_TRADES if trades == 0 else VALIDATION_FLAT
        return ScoreComponent(value=0.0, inputs=inputs, note=f"{note}: s = 0.")
    value = clip01(s / SHARPE_REF)
    text = f"Sharpe de validación {_num(s, 2)}: clip(Sharpe/2) = {_num(value, 3)}"
    if trades < MIN_VALIDATION_TRADES:
        value *= 0.5
        text += f"; × ½ con {trades} operaciones (menos de {MIN_VALIDATION_TRADES})"
    return ScoreComponent(value=value, inputs=inputs, note=f"{text} → {_num(value, 3)}.")


def combined_score(components: dict[str, ScoreComponent], weights: ScoreWeights) -> float:
    """Puntaje = Σ wᵢ·sᵢ, sumado en el orden de ``COMPONENT_KEYS``."""
    w = weights.as_dict()
    total = 0.0
    for key in COMPONENT_KEYS:
        total += w[key] * components[key].value
    return total


def row_order_key(row: RankingRow) -> tuple:
    """Orden total (H5): puntaje descendente, p ajustado del universo ascendente y (A, B) por
    símbolo (la identidad con el proveedor deshace el último empate). Nunca el PnL ni la
    prueba."""
    p = row.p_adj_universe if row.p_adj_universe is not None else math.inf
    return (-row.score, p, row.a.upper(), row.b.upper(), row.pair_key)


# --------------------------------------------------------------------------- familia


def family_exclusion_reason(analysis: PairAnalysis) -> tuple[str, str] | None:
    """Motivo por el que un par analizado queda fuera de la familia (H1), o None si entra.

    Entra si tiene Engle–Granger en las dos direcciones con estadístico finito y p finito en
    [0, 1] (también si su estado es ⛔ por un fallo posterior a Engle–Granger)."""
    if analysis.eg_decision is None or set(analysis.eg) != set(DIRECTION_ORDER):
        codes = ", ".join(dict.fromkeys(c.code for c in analysis.causes)) or "sin causa"
        return (
            "SIN_ENGLE_GRANGER",
            f"El par quedó ⛔ antes de Engle–Granger ({codes}): no hay p-values que corregir, "
            "así que no entra en la familia.",
        )
    results = [analysis.eg[d] for d in DIRECTION_ORDER]
    if any(math.isinf(r.statistic) and r.statistic < 0 for r in results):
        return "SERIES_COLINEALES", COLLINEAR_FAMILY_MESSAGE
    for r in results:
        stat, p = float(r.statistic), float(r.pvalue)
        if not math.isfinite(stat) or not math.isfinite(p) or not 0.0 <= p <= 1.0:
            return "P_NO_CALCULABLE", P_NOT_COMPUTABLE_MESSAGE
    return None


@dataclass
class FamilyComputation:
    """Resultado puro de la familia: miembros en orden canónico, p planos y ajustados."""

    members: list[int]  # posiciones (en la lista recibida) de los pares de la familia
    pvalues: list[tuple[float, float]]  # p sin ajustar de cada miembro (A/B, B/A)
    flat: list[float]
    rejected: np.ndarray
    adjusted: np.ndarray
    redecided: dict[int, PairAnalysis]  # posición → análisis con la familia del universo
    excluded: dict[int, tuple[str, str]]  # posición → (código, mensaje)


def build_family(
    analyses: Sequence[PairAnalysis | None],
    cfg: AnalysisConfig,
    *,
    failures: dict[int, tuple[str, str]] | None = None,
) -> FamilyComputation:
    """Familia BH/BY del universo (H1, H2), pura salvo ``apply_evidence_family``.

    ``analyses``: análisis con m = 2 en orden canónico (None si el cálculo falló; su motivo va en
    ``failures``, por defecto ``CALCULO_NO_POSIBLE``). Devuelve los miembros, la familia plana
    ``[p₁(A/B), p₁(B/A), …]``, el ajuste de ``adjust_pvalues`` y cada miembro re-decidido con
    ``apply_evidence_family`` (la dirección no cambia)."""
    failures = failures or {}
    members: list[int] = []
    pvalues: list[tuple[float, float]] = []
    excluded: dict[int, tuple[str, str]] = {}
    for i, an in enumerate(analyses):
        if an is None:
            excluded[i] = failures.get(
                i,
                (
                    "CALCULO_NO_POSIBLE",
                    f"No se pudo completar el análisis: {NUMERIC_FAILURE_TEXT}.",
                ),
            )
            continue
        reason = family_exclusion_reason(an)
        if reason is not None:
            excluded[i] = reason
            continue
        members.append(i)
        pvalues.append((float(an.eg[AB].pvalue), float(an.eg[BA].pvalue)))
    flat = family_order(pvalues)
    assert all(math.isfinite(p) and 0.0 <= p <= 1.0 for p in flat)
    rejected, adjusted = adjust_pvalues(flat, method=cfg.fdr_method, q=cfg.fdr_q)
    redecided: dict[int, PairAnalysis] = {}
    for k, i in enumerate(members):
        an = analyses[i]
        assert an is not None
        new = apply_evidence_family(an, family_order(pvalues, own=k))
        # BH es monótono y la dirección se elige con el p sin ajustar (H2).
        assert new.chosen_direction == an.chosen_direction
        redecided[i] = new
    return FamilyComputation(
        members=members,
        pvalues=pvalues,
        flat=flat,
        rejected=np.asarray(rejected, dtype=bool),
        adjusted=np.asarray(adjusted, dtype=float),
        redecided=redecided,
        excluded=excluded,
    )


def classify(analysis: PairAnalysis, *, in_family: bool) -> Literal["clasificado", "descartado"]:
    """Clasificado (H4) = dentro de la familia, estado ✅ (p ajustado del universo ≤ α) y
    permiso para operar (OU válido y nada de ``STRATEGY_BLOCKING_CODES``)."""
    if in_family and analysis.status == PairStatus.EVIDENCE and analysis.strategy_allowed:
        return "clasificado"
    return "descartado"


# --------------------------------------------------------------------------- división común


def min_universe_dates(min_train_obs: int, train_fraction: float) -> int:
    """Menor n con floor(n·train) ≥ ``min_train_obs`` (con 500 y 0,6: 834)."""
    n = math.ceil(min_train_obs / train_fraction)
    while math.floor(n * train_fraction) < min_train_obs:
        n += 1
    return n


@dataclass(frozen=True)
class UniverseCut:
    """División común del universo (paso 1)."""

    index: pd.DatetimeIndex
    cut_dates: UniverseCutDates
    split: SampleSplit  # división de ``index``


def _incoherent(problems: list[str]) -> ConfigError:
    return ConfigError(
        "Las fechas de corte del ranking no coinciden con los datos fijados: "
        + "; ".join(problems)
        + ". Vuelve a calcular el ranking con POST /api/universe/rank.",
        code="DIVISION_INCOHERENTE",
        details={"problemas": problems},
    )


def universe_cut_dates(
    dated: Sequence[tuple[str, pd.DatetimeIndex]],
    split_cfg: SplitConfig,
    min_train_obs: int,
    *,
    frozen: UniverseCutDates | None = None,
    owners: Sequence[str] | None = None,
) -> UniverseCut:
    """Paso 1 (H3): intersección de las fechas de todas las series de análisis y de todos sus
    ejecutables (``dated`` = [(nombre, índice limpio)]) y fechas de corte comunes. ``owners``
    dice a qué serie del universo pertenece cada entrada de ``dated`` (un ejecutable, a la de
    su serie); por defecto, cada entrada es su propia serie.

    Sin ``frozen``: ``compute_split`` sobre la intersección; si la formación común no llega a
    ``min_train_obs`` → DataError ``UNIVERSO_SIN_HISTORIAL_COMUN`` con la causa real (H66: la
    serie cuya retirada alarga de verdad la intersección, o la fracción de formación); si la
    validación común queda vacía → ConfigError ``CONFIGURACION_ANALISIS_INVALIDA``. Con
    ``frozen`` (reproducción, H29) las fechas se usan congeladas tras comprobar que coinciden con
    la intersección (si no, ``DIVISION_INCOHERENTE``)."""
    if not dated:
        raise DataError(
            "El universo no tiene series cargadas.", code="UNIVERSO_INSUFICIENTE", details={}
        )
    index = pd.DatetimeIndex(dated[0][1])
    for _, idx in dated[1:]:
        index = index.intersection(pd.DatetimeIndex(idx))
    index = index.sort_values()
    n = len(index)
    if frozen is not None:
        return _frozen_cut(index, frozen, min_train_obs)
    n_train = math.floor(n * split_cfg.train)
    if n_train < min_train_obs:
        raise _short_history_error(dated, index, split_cfg, min_train_obs, owners)
    split = compute_split(index, split_cfg)
    if split.n_validation == 0 or split.validation_end is None:
        raise ConfigError(
            "El ranking puntúa la validación: con "
            f"{_int(n)} fechas comunes y una fracción de validación de "
            f"{format_pct(split_cfg.validation)}, la validación común queda vacía. Aumenta la "
            "fracción de validación.",
            code="CONFIGURACION_ANALISIS_INVALIDA",
            details={"campo": "analysis.split.validation", "n_comunes": n},
        )
    cut = UniverseCutDates(
        universe_start=index[0].date(),
        train_end=split.train_end,
        validation_end=split.validation_end,
        universe_end=index[-1].date(),
    )
    return UniverseCut(index=index, cut_dates=cut, split=split)


def _short_history_error(
    dated: Sequence[tuple[str, pd.DatetimeIndex]],
    index: pd.DatetimeIndex,
    split_cfg: SplitConfig,
    min_train_obs: int,
    owners: Sequence[str] | None,
) -> DataError:
    """``UNIVERSO_SIN_HISTORIAL_COMUN`` con la causa real (revisión de la fase 4, H66 y H82).

    Solo nombra una serie para quitarla (``serie_que_acorta``) si su historia acorta de verdad la
    intersección: la que, quitada sola, más fechas comunes añade. Si todas las series cubren las
    mismas fechas, quitar una no sirve y el mensaje lo dice; si una fracción de formación mayor
    basta con las fechas comunes, la propone (``formacion_minima``). Con solo dos series no se
    puede quitar ninguna (el universo necesita al menos 2): el mensaje nombra la que más la
    acorta y cuántas fechas tiene la otra, para sustituirla (H82)."""
    n = len(index)
    n_train = math.floor(n * split_cfg.train)
    needed = min_universe_dates(min_train_obs, split_cfg.train)
    latest = max(
        ((name, idx[0]) for name, idx in dated if len(idx)),
        key=lambda item: item[1],
        default=None,
    )
    shortest = min(dated, key=lambda item: len(item[1]))
    # La serie del universo (con su ejecutable) cuya retirada más alarga la intersección.
    # Empate: la primera en el orden.
    owner_of = list(owners) if owners is not None else [name for name, _ in dated]
    candidates = list(dict.fromkeys(owner_of))
    best: tuple[str, int] | None = None
    if len(candidates) >= 2:
        for candidate in candidates:
            kept = [
                idx for (_, idx), owner in zip(dated, owner_of, strict=True) if owner != candidate
            ]
            rest = pd.DatetimeIndex(kept[0])
            for other in kept[1:]:
                rest = rest.intersection(pd.DatetimeIndex(other))
            if len(rest) > n and (best is None or len(rest) > best[1]):
                best = (candidate, len(rest))
    # Solo se ofrece quitarla si quedan al menos 2 series (el mínimo del universo).
    removable = best if best is not None and len(candidates) > 2 else None
    same_dates = all(len(idx) == n for _, idx in dated)
    fraction = min_train_fraction(min_train_obs, n)

    def with_exec(owner: str) -> str:
        extra = [
            name
            for (name, _), series_owner in zip(dated, owner_of, strict=True)
            if series_owner == owner and name != owner
        ]
        return "".join(f" (con «{name}»)" for name in extra)

    sentences = [
        f"El universo no tiene historial común suficiente: la intersección de las fechas de "
        f"todas las series y de sus instrumentos ejecutables tiene {_int(n)} fechas, con "
        f"{_int(n_train)} en formación ({format_pct(split_cfg.train)}); se necesitan al menos "
        f"{_int(needed)} fechas comunes para llegar a {_int(min_train_obs)} en formación."
    ]
    if same_dates:
        sentences.append(
            f"Todas las series tienen las mismas {_int(n)} fechas: quitar una serie no alarga la "
            "historia común."
        )
    elif removable is not None:
        enough = math.floor(removable[1] * split_cfg.train) >= min_train_obs
        sentences.append(
            f"La serie que más la acorta es «{removable[0]}»{with_exec(removable[0])}: sin ella "
            f"habría {_int(removable[1])} fechas comunes"
            + (
                ", suficientes. Quita esa serie del universo o elige series con más historia en "
                "común."
                if enough
                else ", aún no suficientes. Elige series con más historia en común."
            )
        )
    elif len(candidates) == 2:
        # Quitar una dejaría una sola serie: se dice cuál la acorta y cuántas fechas tiene la
        # otra, sin afirmar que quitarla no alargue la historia (antes: «varias la acortan»).
        sentence = (
            "El universo tiene solo dos series y necesita al menos dos, así que no se puede "
            "quitar ninguna."
        )
        if best is not None:
            other = next(c for c in candidates if c != best[0])
            enough = math.floor(best[1] * split_cfg.train) >= min_train_obs
            sentence += (
                f" La que más la acorta es «{best[0]}»{with_exec(best[0])}: «{other}»"
                f"{with_exec(other)} tiene {_int(best[1])} fechas"
                + (
                    f", suficientes. Sustituye «{best[0]}» por una serie con más historia en "
                    f"común con «{other}»."
                    if enough
                    else ", tampoco suficientes. Elige series con más historia en común."
                )
            )
        else:
            sentence += " Elige series con más historia en común."
        sentences.append(sentence)
    elif latest is not None:
        sentences.append(
            f"Quitar una sola serie no alarga la historia común: varias la acortan a la vez (la "
            f"que empieza más tarde es «{latest[0]}», el {latest[1].date().isoformat()}). Elige "
            "series con más historia en común."
        )
    if fraction is not None and fraction > split_cfg.train:
        sentences.append(
            f"Con estas {_int(n)} fechas basta una formación de al menos "
            f"{format_pct(fraction)} (ahora {format_pct(split_cfg.train)}): súbela en la división."
        )
    elif same_dates:
        sentences.append("Elige series con más historia.")
    return DataError(
        " ".join(sentences),
        code="UNIVERSO_SIN_HISTORIAL_COMUN",
        details={
            "n_comunes": n,
            "n_formacion": n_train,
            "minimo_formacion": min_train_obs,
            "minimo_fechas": needed,
            "serie_mas_tardia": latest[0] if latest else None,
            "inicio_mas_tardio": latest[1].date().isoformat() if latest else None,
            "serie_mas_corta": shortest[0],
            "n_mas_corta": len(shortest[1]),
            "todas_las_mismas_fechas": same_dates,
            "serie_que_acorta": removable[0] if removable else None,
            "n_comunes_sin_ella": removable[1] if removable else None,
            "formacion_minima": fraction,
        },
    )


def _frozen_cut(
    index: pd.DatetimeIndex, frozen: UniverseCutDates, min_train_obs: int
) -> UniverseCut:
    problems: list[str] = []
    if len(index) == 0:
        raise _incoherent(["las series fijadas no tienen fechas comunes"])
    first, last = index[0].date(), index[-1].date()
    if first != frozen.universe_start:
        problems.append(
            f"el universo empieza el {first.isoformat()} y el archivo dice "
            f"{frozen.universe_start.isoformat()}"
        )
    if last != frozen.universe_end:
        problems.append(
            f"el universo termina el {last.isoformat()} y el archivo dice "
            f"{frozen.universe_end.isoformat()}"
        )
    for name, value in (("train_end", frozen.train_end), ("validation_end", frozen.validation_end)):
        if pd.Timestamp(value) not in index:
            problems.append(f"{name} ({value.isoformat()}) no es una fecha común del universo")
    if frozen.validation_end <= frozen.train_end:
        problems.append("la validación común está vacía")
    if problems:
        raise _incoherent(problems)
    split = split_from_cut_dates(index, frozen.cut())
    if split.n_train < min_train_obs:
        raise _incoherent(
            [
                f"la formación común tiene {_int(split.n_train)} fechas y se necesitan "
                f"{_int(min_train_obs)}"
            ]
        )
    return UniverseCut(index=index, cut_dates=frozen, split=split)


# --------------------------------------------------------------------------- trabajo


ProgressCallback = Callable[[float, str], None]


@dataclass
class _Loaded:
    """Serie del universo cargada: referencias fijadas y vistas recortadas."""

    spec: UniverseSeries  # con snapshot_id fijado
    ref_series: PriceSeries
    exec_series: PriceSeries | None
    ref_index: pd.DatetimeIndex
    exec_index: pd.DatetimeIndex | None
    analysis_ref: PriceSeries | None = None  # recortadas a [inicio, final de la validación]
    analysis_exec: PriceSeries | None = None
    full_ref: PriceSeries | None = None  # recortadas a [inicio, final del universo]
    full_exec: PriceSeries | None = None

    @property
    def symbol(self) -> str:
        return self.spec.ref.symbol.strip()

    @property
    def traded(self) -> PriceSeries:
        """Serie que se opera (el ejecutable si lo hay), recortada al final de la validación."""
        series = self.analysis_exec or self.analysis_ref
        assert series is not None
        return series

    @property
    def synthetic(self) -> bool:
        return self.ref_series.is_synthetic or bool(
            self.exec_series is not None and self.exec_series.is_synthetic
        )


@dataclass
class _Pair:
    """Trabajo de un par (en orden canónico)."""

    a: _Loaded
    b: _Loaded
    key: frozenset[tuple[str, str]]
    pair_key: str
    analysis: PairAnalysis | None = None
    failure: Cause | None = None
    final: PairAnalysis | None = None
    in_family: bool = False
    exclusion: FamilyExclusion | None = None
    validation: BacktestResult | None = None
    validation_error: str | None = None
    ou_stability_note: str | None = None
    parts_pair: PairSpec | None = None
    frozen_split: SampleSplit | None = None

    @property
    def label(self) -> str:
        return f"{self.a.symbol}/{self.b.symbol}"

    @property
    def synthetic(self) -> bool:
        return self.a.synthetic or self.b.synthetic


def _error_info(exc: LabError) -> ErrorInfo:
    return ErrorInfo(code=exc.code, message=exc.message, details=dict(exc.details))


def _pinned(ref: SeriesRef, series: PriceSeries) -> SeriesRef:
    return ref.model_copy(update={"snapshot_id": series.meta.snapshot_id})


def _clean_index(series: PriceSeries) -> pd.DatetimeIndex:
    clean, _ = clean_series(series)
    return pd.DatetimeIndex(clean.data.index)


def _load_universe(
    specs: list[UniverseSeries],
    data: Any,
    report: ProgressCallback,
) -> tuple[list[_Loaded], list[SeriesNotLoaded]]:
    """Paso 0: cada serie y su ejecutable, una sola vez (también si se repiten como proxy)."""
    cache: dict[str, PriceSeries | LabError] = {}

    def load(ref: SeriesRef, role: str) -> PriceSeries:
        key = ref.model_dump_json()
        if key not in cache:
            try:
                cache[key] = load_ref(ref, data, role)
            except LabError as exc:
                cache[key] = exc
        value = cache[key]
        if isinstance(value, LabError):
            raise value
        return value

    loaded: list[_Loaded] = []
    failed: list[SeriesNotLoaded] = []
    n = len(specs)
    for k, spec in enumerate(specs):
        symbol = spec.ref.symbol.strip()
        report(_LOAD_END * k / n, f"Cargando la serie {k + 1} de {n} ({symbol}).")
        exec_symbol: str | None = None
        try:
            ref_series = load(spec.ref, f"serie «{symbol}»")
            ref_index = _clean_index(ref_series)
            exec_series = exec_index = None
            if spec.exec is not None:
                exec_symbol = spec.exec.symbol.strip()
                exec_series = load(spec.exec, f"ejecutable de «{symbol}»")
                exec_index = _clean_index(exec_series)
        except LabError as exc:
            failed.append(
                SeriesNotLoaded(
                    provider=spec.ref.provider,
                    symbol=symbol,
                    exec_symbol=exec_symbol,
                    error=_error_info(exc),
                )
            )
            continue
        pinned = UniverseSeries(
            ref=_pinned(spec.ref, ref_series),
            exec=_pinned(spec.exec, exec_series) if spec.exec and exec_series else None,
        )
        loaded.append(
            _Loaded(
                spec=pinned,
                ref_series=ref_series,
                exec_series=exec_series,
                ref_index=ref_index,
                exec_index=exec_index,
            )
        )
    return loaded, failed


def _dated(loaded: list[_Loaded]) -> list[tuple[str, pd.DatetimeIndex]]:
    out: list[tuple[str, pd.DatetimeIndex]] = []
    for item in loaded:
        out.append((item.symbol, item.ref_index))
        if item.exec_index is not None and item.spec.exec is not None:
            name = f"{item.spec.exec.symbol.strip()} (ejecutable de {item.symbol})"
            out.append((name, item.exec_index))
    return out


def _dated_owners(loaded: list[_Loaded]) -> list[str]:
    """Serie del universo de cada entrada de ``_dated`` (un ejecutable va con la suya)."""
    out: list[str] = []
    for item in loaded:
        out.append(item.symbol)
        if item.exec_index is not None and item.spec.exec is not None:
            out.append(item.symbol)
    return out


def _series_meta(loaded: list[_Loaded]) -> list[SeriesMeta]:
    metas: list[SeriesMeta] = []
    seen: set[tuple[str, str, str | None]] = set()
    for item in loaded:
        for series in (item.ref_series, item.exec_series):
            if series is None:
                continue
            ident = (series.meta.provider, series.symbol, series.meta.snapshot_id)
            if ident in seen:
                continue
            seen.add(ident)
            metas.append(series.meta)
    return metas


def _universe_ref(ref: SeriesRef, cut: UniverseCutDates) -> SeriesRef:
    """Referencia de la fila: instantánea fijada y el rango del universo (A.2, paso 1)."""
    return SeriesRef(
        provider=ref.provider,
        symbol=ref.symbol,
        snapshot_id=ref.snapshot_id,
        start=cut.universe_start.isoformat(),
        end=cut.universe_end.isoformat(),
    )


def _pair_spec(pair: _Pair, cut: UniverseCutDates) -> PairSpec:
    a, b = pair.a.spec, pair.b.spec
    return PairSpec(
        a=_universe_ref(a.ref, cut),
        b=_universe_ref(b.ref, cut),
        exec_a=_universe_ref(a.exec, cut) if a.exec is not None else None,
        exec_b=_universe_ref(b.exec, cut) if b.exec is not None else None,
    )


def _tuning_note(record: ThresholdTuningRecord, strategy: StrategyParams) -> str:
    current = (strategy.entry_z, strategy.exit_z, strategy.stop_z)
    applied = (record.applied.entry_z, record.applied.exit_z, record.applied.stop_z)
    edited = record.edited_after or current != applied
    return RANKING_TUNING_NOTE.format(
        pair=record.pair_label,
        k=record.k_evaluated,
        edited=RANKING_TUNING_EDITED if edited else "",
    )


def _calculation_failure(message: str) -> Cause:
    return Cause(
        code="CALCULO_NO_POSIBLE",
        status=PairStatus.INSUFFICIENT_DATA,
        message=f"No se pudo completar el análisis con estos datos: {message}",
    )


def _analyze(pair: _Pair, analysis_cfg: AnalysisConfig, cut: CutDates, cache: IntegrationCache):
    """Pasada 1 de un par con la robustez de H35."""
    assert pair.a.analysis_ref is not None and pair.b.analysis_ref is not None
    try:
        pair.analysis = analyze_pair(
            pair.a.analysis_ref,
            pair.b.analysis_ref,
            analysis_cfg,
            exec_a=pair.a.analysis_exec,
            exec_b=pair.b.analysis_exec,
            cut_dates=cut,
            integration_cache=cache,
            defer_ou_stability=True,
        )
    except LabError as exc:
        pair.failure = _calculation_failure(exc.message)
    except NUMERIC_EXCEPTIONS as exc:
        if isinstance(exc, ValidationError):
            raise  # un modelo mal construido es un error de programación, no numérico
        logger.exception(
            "Ranking: el cálculo numérico falló en el par %s (análisis: %s)",
            pair.label,
            analysis_cfg.model_dump_json(),
        )
        pair.failure = _calculation_failure(NUMERIC_FAILURE_TEXT + ".")


def _simulate_validation(pair: _Pair, req: RankingRequest) -> None:
    """Pasada 2 de un clasificado: solo la validación (nunca la formación ni la prueba)."""
    an = pair.final
    assert an is not None
    try:
        complete_ou_stability(an)
    except (LabError, *NUMERIC_EXCEPTIONS) as exc:
        if isinstance(exc, ValidationError):
            raise
        logger.exception("Ranking: la estabilidad del OU falló en el par %s", pair.label)
        pair.ou_stability_note = (
            "CV de λ no calculable (la estabilidad del OU por ventanas falló): esa mitad vale 0"
        )
    strategy, costs = req.strategy, req.costs
    late: list[Cause] = []
    try:
        assert an.spread is not None and an.zscore is not None
        z = (
            rolling_zscore(an.spread, strategy.rolling_window)
            if strategy.zscore_mode == "movil"
            else an.zscore
        )
        recal = strategy.beta_recalibration
        path = analysis_recalibration(an, recal) if recal is not None else None
        origin = DataOrigin.SYNTHETIC if pair.synthetic else DataOrigin.HISTORICAL
        legs = (pair.a.traded, pair.b.traded)
        inp = segment_input(an, z, Segment.VALIDATION, legs, origin, recalibration=path)
        if inp is None:
            raise DataError(
                "El par no tiene fechas en la validación común.", code="SIN_DATOS_EN_RANGO"
            )
        pair.validation = run_backtest(inp, strategy, costs)
    except LabError as exc:
        late.append(_segment_failure(Segment.VALIDATION, exc))
        pair.validation_error = exc.message
    except NUMERIC_EXCEPTIONS as exc:
        if isinstance(exc, ValidationError):
            raise
        logger.exception(
            "Ranking: el cálculo numérico de la validación falló en el par %s", pair.label
        )
        message = NUMERIC_FAILURE_TEXT[0].upper() + NUMERIC_FAILURE_TEXT[1:] + "."
        late.append(
            _segment_failure(Segment.VALIDATION, DataError(message, code="CALCULO_NUMERICO"))
        )
        pair.validation_error = message
    if pair.validation is not None:
        cause = _costs_cause(pair.validation)
        if cause is not None:
            late.append(cause)
    if late:
        add_discard_reasons(an, late)


def _components(
    pair: _Pair, req: RankingRequest, m: int
) -> tuple[dict[str, ScoreComponent], float | None]:
    an = pair.final
    assert an is not None and an.eg_decision is not None and an.ou is not None
    assert an.hedge is not None and an.chosen_direction is not None
    direction = an.chosen_direction
    comps: dict[str, ScoreComponent] = {}
    comps["cointegracion"] = score_cointegracion(an.eg_decision.p_adjusted[direction], m=m)
    stab = an.stability
    comps["estabilidad"] = score_estabilidad(
        stab.frac_fail if stab is not None else None,
        bool(stab.beta_sign_change) if stab is not None else False,
    )
    comps["vida_media"] = score_vida_media(an.ou.half_life, an.ou.time_unit)
    lb = an.residuals.ljung_box[-1].pvalue if an.residuals and an.residuals.ljung_box else None
    cv = an.ou_stability.cv_lambda if an.ou_stability is not None else None
    comps["calidad_ou"] = score_calidad_ou(lb, cv, cv_note=pair.ou_stability_note)
    # Costes: piernas realmente operadas (el ejecutable si lo hay) y la dirección elegida.
    y_is_a = direction == Direction.A_ON_B
    traded = {"a": pair.a.traded, "b": pair.b.traded}
    y_leg, x_leg = ("a", "b") if y_is_a else ("b", "a")
    costs = req.costs
    slip_y = slippage_bps(traded[y_leg].meta.asset.asset_class, costs)
    slip_x = slippage_bps(traded[x_leg].meta.asset.asset_class, costs)
    price_y = price_x = None
    if an.hedge.spread_type == SpreadType.PRICE:
        assert an.aligned is not None and an.split is not None
        last = an.aligned.prices.loc[pd.Timestamp(an.split.train_end)]
        price_y, price_x = float(last[y_leg]), float(last[x_leg])
    cost = cost_in_spread_units(
        beta=an.hedge.beta,
        spread_type=an.hedge.spread_type,
        commission_bps=costs.commission_bps,
        slippage_y_bps=slip_y,
        slippage_x_bps=slip_x,
        price_y=price_y,
        price_x=price_x,
    )
    comp, ratio = score_costes(
        cost, entry_z=req.strategy.entry_z, exit_z=req.strategy.exit_z, sigma_eq=an.ou.sigma_eq
    )
    comp.inputs.update(
        {
            "beta": float(an.hedge.beta),
            "tipo_spread": an.hedge.spread_type.value,
            "comision_pb": costs.commission_bps,
            "slippage_y_pb": slip_y,
            "slippage_x_pb": slip_x,
            "precio_y": price_y,
            "precio_x": price_x,
        }
    )
    comps["costes"] = comp
    bt = pair.validation
    if bt is None:
        comps["validacion"] = score_validacion(
            None, None, failure=pair.validation_error or "sin backtest de validación"
        )
    else:
        comps["validacion"] = score_validacion(
            bt.metrics.sharpe, bt.metrics.n_trades, recalibration=_recalibration_counts(bt)
        )
    return comps, ratio


def _recalibration_counts(bt: BacktestResult) -> tuple[int, int] | None:
    """(tramos válidos, tramos) de la recalibración de β de una validación; None con β fijo."""
    summary = bt.rebalancing
    if summary is None:
        return None
    return sum(1 for s in summary.segments if s.valid), len(summary.segments)


def _validation_summary(bt: BacktestResult) -> ValidationSummary:
    metrics = bt.metrics
    counts = _recalibration_counts(bt)
    return ValidationSummary(
        sharpe=_finite(metrics.sharpe),
        n_trades=int(metrics.n_trades),
        net_pnl=float(metrics.net_pnl),
        total_costs=float(metrics.total_costs),
        insufficient_sample=metrics.n_trades < MIN_VALIDATION_TRADES,
        recalibration_valid=counts[0] if counts is not None else None,
        recalibration_segments=counts[1] if counts is not None else None,
    )


def _p_values(an: PairAnalysis | None) -> tuple[float | None, float | None]:
    """(p original, p ajustado con la familia del análisis) de la dirección elegida."""
    if an is None or an.eg_decision is None or an.chosen_direction is None:
        return None, None
    d = an.chosen_direction
    raw = an.eg[d].pvalue if d in an.eg else an.eg_decision.p_raw.get(d)
    return _finite(raw), _finite(an.eg_decision.p_adjusted.get(d))


def _family_summary(
    cfg: AnalysisConfig,
    k: int,
    n_pairs: int,
    excluded: list[FamilyExclusion],
    n_rejected: int,
    n_pairs_rejected: int,
) -> str:
    method = FDR_METHOD_LABELS.get(cfg.fdr_method, cfg.fdr_method)
    head = (
        f"{method}, m = 2 × {_int(k)} = {_plural(2 * k, 'prueba', 'pruebas')} "
        f"({_plural(k, 'par', 'pares')} con Engle–Granger en las dos direcciones)."
    )
    if excluded:
        counts: dict[str, int] = {}
        for e in excluded:
            counts[e.code] = counts.get(e.code, 0) + 1
        detail = ", ".join(
            f"{count} {EXCLUSION_LABELS.get(code, (code, code))[0 if count == 1 else 1]}"
            for code, count in counts.items()
        )
        if n_pairs == 1:
            out = f" Fuera de la familia: el único par ({detail})."
        else:
            out = (
                f" Fuera de la familia: {_int(len(excluded))} de los {_int(n_pairs)} pares "
                f"({detail})."
            )
    elif n_pairs == 1:
        out = " Fuera de la familia: ninguno."
    else:
        out = f" Fuera de la familia: ninguno de los {_int(n_pairs)} pares."
    tail = (
        f" Rechazos con p ajustado ≤ {format_pct(cfg.alpha_level)}: "
        f"{_plural(n_rejected, 'prueba', 'pruebas')} "
        f"({_plural(n_pairs_rejected, 'par', 'pares')})."
    )
    return head + out + tail


PairKey = frozenset[tuple[str, str]]


def _row_key(row: RankingRow | DiscardedRow) -> PairKey:
    """Identidad del par de una fila (la de los estudios: proveedor y símbolo, sin orden)."""
    pair = row.config_parts.pair
    return pair_key([(pair.a.provider, pair.a.symbol), (pair.b.provider, pair.b.symbol)])


def _read_pair_studies(
    studies: StudyStore, keys: set[PairKey]
) -> dict[PairKey, list[_StoredStudy]]:
    """UNA lectura de los estudios (también los eliminados) de los pares ``keys`` (paso 8)."""
    if not keys:
        return {}
    with studies._files_lock:
        return studies._studies_by_pair(keys)


def _study_label(stored: _StoredStudy) -> str:
    deleted = " (eliminado)" if stored.deleted else ""
    return f"«{stored.study.name}»{deleted}"


def _test_dates(study: Study) -> tuple[date, date] | None:
    split = study.config.frozen_split
    if split is None or split.test_start is None or split.test_end is None:
        return None
    return split.test_start, split.test_end


def _lower_first(text: str) -> str:
    return text[:1].lower() + text[1:]


def pair_test_column(
    same_pair: Sequence[_StoredStudy], test_range: tuple[date, date] | None
) -> TestColumn:
    """Columna «Prueba» de un par (H7) a partir de sus estudios (también los eliminados).

    Cuentan los estudios cuya prueba se solapa con la prueba común del universo
    (``test_range``; None si la división no tiene prueba). Estado más grave primero:
    contaminada > ejecutada (limpia) > pendiente > sin estudio; dentro de un estado, la prueba
    más temprana. Nunca lleva métricas."""
    if test_range is None:
        return TestColumn(state="sin_estudio", note=TEST_COLUMN_NO_COMMON_TEST)
    start, end = test_range
    relevant: list[tuple[date, date, _StoredStudy]] = []
    for stored in same_pair:
        dates = _test_dates(stored.study)
        if dates is not None and dates[0] <= end and start <= dates[1]:
            relevant.append((*dates, stored))
    relevant.sort(key=lambda item: (item[0], item[2].study.created_at, item[2].study.id))
    contaminated = [r for r in relevant if r[2].study.test_viewed and r[2].study.contaminated]
    executed = [r for r in relevant if r[2].study.test_viewed and not r[2].study.contaminated]
    pending = [r for r in relevant if not r[2].study.test_viewed and not r[2].deleted]
    if contaminated:
        state: TestColumnState = "contaminada"
        test_start, test_end, chosen = contaminated[0]
        reason = chosen.study.contamination_reason or TEST_COLUMN_DEFAULT_REASON
        note = TEST_COLUMN_CONTAMINATED.format(
            study=_study_label(chosen), reason=_lower_first(reason.strip().rstrip("."))
        )
    elif executed:
        state = "ejecutada"
        test_start, test_end, chosen = executed[0]
        note = TEST_COLUMN_EXECUTED.format(study=_study_label(chosen))
    elif pending:
        state = "pendiente"
        test_start, test_end, chosen = pending[0]
        older = _shown_by_older(chosen, list(same_pair))
        note = (
            TEST_COLUMN_PENDING_SHOWN.format(study=_study_label(chosen), older=_study_label(older))
            if older is not None
            else TEST_COLUMN_PENDING.format(study=_study_label(chosen))
        )
    else:
        return TestColumn(state="sin_estudio", note=TEST_COLUMN_NONE)
    return TestColumn(
        state=state,
        study_id=chosen.study.id,
        study_name=chosen.study.name,
        test_start=test_start,
        test_end=test_end,
        note=note,
    )


def canonical_pair_order(config: UniverseRankConfig) -> dict[str, int]:
    """Posición de cada par (por su ``pair_key``) en el orden canónico del universo: series
    ordenadas por (proveedor, símbolo) y pares (i, j) con i < j."""
    series = _sorted_series(config.series)
    order: dict[str, int] = {}
    for i in range(len(series)):
        for j in range(i + 1, len(series)):
            key = config_pair_key(PairSpec(a=series[i].ref, b=series[j].ref))
            order.setdefault(key, len(order))
    return order


def finalize(result: RankingResult, studies: StudyStore | None) -> RankingResult:
    """Paso 8 (H7): segunda reserva F25 y columna «Prueba», con UNA lectura de los estudios.

    Un par cuya prueba pendiente se solapa ahora con [inicio del universo, final de la
    validación] (estudio creado durante el cálculo) pasa a «no evaluado» con la nota
    «reservado durante el cálculo» y sin su fila (ni su validación). La familia no se recalcula:
    si estaba en ella, cuenta en m, va en ``family.reserved_after`` y ``family.summary`` lo dice.
    Los clasificados restantes se numeran de nuevo. Devuelve un resultado nuevo."""
    cut = result.config.cut_dates
    ranking_range = (cut.universe_start, cut.validation_end)
    split = result.split
    test_range = (
        (split.test_start, split.universe_end)
        if split.n_test > 0 and split.test_start is not None
        else None
    )
    evaluated: list[RankingRow | DiscardedRow] = [*result.rows, *result.discarded]
    by_pair: dict[PairKey, list[_StoredStudy]] = (
        _read_pair_studies(studies, {_row_key(r) for r in evaluated}) if studies is not None else {}
    )

    # Segunda reserva (F25).
    reserved: dict[str, Study] = {}
    for row in evaluated:
        pending = _pending_tests(by_pair.get(_row_key(row), []), *ranking_range, None)
        if pending:
            reserved[row.pair_key] = pending[0]
    rows = [r.model_copy(deep=True) for r in result.rows if r.pair_key not in reserved]
    discarded = [d.model_copy(deep=True) for d in result.discarded if d.pair_key not in reserved]
    for position, row in enumerate(rows, start=1):
        row.rank = position
        record = row.config_parts.selection_record
        if record is not None and record.rank != position:
            row.config_parts.selection_record = record.model_copy(update={"rank": position})
    not_evaluated = [n.model_copy() for n in result.not_evaluated]
    family = result.family.model_copy(deep=True)
    reserved_after: list[ReservedAfter] = []
    for row in evaluated:
        study = reserved.get(row.pair_key)
        if study is None:
            continue
        error = StudyStore.reserved_error(study, *ranking_range)
        not_evaluated.append(
            NotEvaluatedPair(
                a=row.a,
                b=row.b,
                pair_key=row.pair_key,
                code=error.code,
                message=error.message,
                study_id=study.id,
                note=RESERVED_DURING_NOTE,
            )
        )
        if row.in_family:
            reserved_after.append(
                ReservedAfter(a=row.a, b=row.b, pair_key=row.pair_key, study_id=study.id)
            )
    if reserved:
        order = canonical_pair_order(result.config)
        not_evaluated.sort(key=lambda n: (order.get(n.pair_key, len(order)), n.pair_key))
    if reserved_after:
        family.reserved_after = [*family.reserved_after, *reserved_after]
        n = len(family.reserved_after)
        extra = RESERVED_AFTER_ONE if n == 1 else RESERVED_AFTER_MANY.format(n=_int(n))
        family.summary = f"{family.summary} {extra}"

    # Columna «Prueba» (H7), con la misma lectura.
    for row in [*rows, *discarded]:
        if studies is None:
            row.test_column = (
                TestColumn(state="sin_estudio", note=TEST_COLUMN_NO_STORE)
                if test_range is not None
                else TestColumn(state="sin_estudio", note=TEST_COLUMN_NO_COMMON_TEST)
            )
        else:
            row.test_column = pair_test_column(by_pair.get(_row_key(row), []), test_range)
    return result.model_copy(
        update={
            "rows": rows,
            "discarded": discarded,
            "not_evaluated": not_evaluated,
            "family": family,
        }
    )


# --------------------------------------------------------------------------- configuración de fila


def row_family(result: RankingResult, row: RankingRow | DiscardedRow) -> FdrFamily | None:
    """Familia del universo para ``analysis.fdr_family`` de una fila (H9): los p sin ajustar de
    ``family_tests`` en orden canónico con el par propio delante. None si la fila está fuera de
    la familia o si la familia tiene menos de 2 pares (con un solo par, m = 2 es su familia
    propia y ``FdrFamily`` exige al menos 4 p-values)."""
    if not row.in_family:
        return None
    pairs: dict[str, dict[Direction, float]] = {}
    for test in result.family_tests:
        pairs.setdefault(test.pair_key, {})[test.direction] = test.p_raw
    keys = list(pairs)
    if row.pair_key not in pairs or len(keys) < 2:
        return None
    values = [(pairs[k][AB], pairs[k][BA]) for k in keys]
    assert result.config.ranking_hash is not None
    return FdrFamily(
        ranking_hash=result.config.ranking_hash,
        pvalues=tuple(family_order(values, own=keys.index(row.pair_key))),
    )


def _meta_for(result: RankingResult, ref: SeriesRef) -> SeriesMeta | None:
    provider, symbol = _series_id(ref)
    for meta in result.config.series_meta:
        if (
            meta.provider.strip().lower() == provider
            and meta.symbol.strip().upper() == symbol
            and meta.snapshot_id == ref.snapshot_id
        ):
            return meta
    return None


def row_run_config(
    result: RankingResult, row: RankingRow | DiscardedRow, *, with_family: bool
) -> RunConfig:
    """``RunConfig`` completo de una fila (A.5, H9, H36): «Analizar este par» y «Crear estudio».

    Partes de la fila (``config_parts``: par con instantáneas y el rango del universo, división
    común completa y ``selection_record``) más lo común del ranking: análisis, estrategia,
    costes, ``threshold_tuning`` y los metadatos de las series. ``data_origin`` es el de la fila.
    Con ``with_family`` y la fila dentro de la familia, ``analysis.fdr_family`` (``row_family``);
    nunca fuera de la familia. Misma regla que ``configDeFila`` en el cliente."""
    parts = row.config_parts
    cfg = result.config
    family = row_family(result, row) if with_family else None
    analysis = cfg.analysis.model_copy(update={"fdr_family": family})
    refs = [parts.pair.a, parts.pair.b, parts.pair.exec_a, parts.pair.exec_b]
    metas = [m for m in (_meta_for(result, r) for r in refs if r is not None) if m is not None]
    return RunConfig(
        pair=parts.pair,
        analysis=analysis,
        strategy=cfg.strategy,
        costs=cfg.costs,
        frozen_split=parts.frozen_split,
        include_test=False,
        data_origin=DataOrigin.SYNTHETIC if row.synthetic else DataOrigin.HISTORICAL,
        series=metas,
        threshold_tuning=cfg.threshold_tuning,
        selection_record=parts.selection_record,
    )


def reweight(result: RankingResult, weights: ScoreWeights) -> RankingResult:
    """El mismo ranking con otros pesos, sin recalcular nada (A.7): puntaje = Σ wᵢ·sᵢ con los
    componentes de cada fila, el orden total de ``row_order_key`` y puestos nuevos.
    ``config.weights`` y ``ranking_hash`` pasan a ser los de los pesos aplicados (y los
    ``selection_record`` de las filas, con su puesto nuevo); ``weights`` sigue siendo el del
    cálculo. Con los mismos pesos devuelve el resultado tal cual."""
    if weights.as_dict() == result.config.weights.as_dict():
        return result
    config = result.config.model_copy(update={"weights": weights, "ranking_hash": None})
    config = config.model_copy(update={"ranking_hash": ranking_hash(config)})
    assert config.ranking_hash is not None
    rows = [r.model_copy(deep=True) for r in result.rows]
    for row in rows:
        row.score = combined_score(row.components, weights)
    rows.sort(key=row_order_key)
    for position, row in enumerate(rows, start=1):
        row.rank = position
        record = row.config_parts.selection_record
        if record is not None:
            row.config_parts.selection_record = record.model_copy(
                update={"ranking_hash": config.ranking_hash, "rank": position}
            )
    return result.model_copy(update={"rows": rows, "config": config})


# --------------------------------------------------------------------------- reproducción (H29)


def replay_request(config: UniverseRankConfig) -> RankingRequest:
    """Petición equivalente a un ``ranking_config.json`` ya verificado: sus series fijadas, su
    configuración, sus pesos y la procedencia de sus umbrales."""
    return RankingRequest(
        series=list(config.series),
        analysis=config.analysis,
        strategy=config.strategy,
        costs=config.costs,
        weights=config.weights,
        threshold_tuning=config.threshold_tuning,
    )


def _replay_incomplete(not_loaded: list[SeriesNotLoaded], n_requested: int) -> NoReturn:
    """Una reproducción con series fijadas que no se cargan no es la del archivo (H53):
    DataError con el código del primer fallo y la lista de las series que faltan."""
    shown = [
        f"«{f.symbol}»"
        + (f" (ejecutable «{f.exec_symbol}»)" if f.exec_symbol else "")
        + f": {f.error.message.rstrip('.')}"
        for f in not_loaded[:5]
    ]
    if len(not_loaded) > 5:
        shown.append(f"y {len(not_loaded) - 5} más")
    raise DataError(
        REPLAY_INCOMPLETE_MESSAGE.format(
            missing=len(not_loaded), total=n_requested, listed="; ".join(shown)
        ),
        code=not_loaded[0].error.code,
        details={
            "pedidas": n_requested,
            "cargadas": n_requested - len(not_loaded),
            "series_no_cargadas": [
                {
                    "provider": f.provider,
                    "symbol": f.symbol,
                    "exec_symbol": f.exec_symbol,
                    "code": f.error.code,
                    "message": f.error.message,
                }
                for f in not_loaded
            ],
        },
    )


def replay_universe(
    config_in: UniverseRankConfig | bytes | str | Mapping[str, Any],
    data: DataService | Any,
    studies: StudyStore | None,
    report: ProgressCallback,
) -> RankingResult:
    """Reproduce un ranking desde su ``ranking_config.json`` (H29).

    Verifica la versión del esquema y el hash (``verify_ranking_config``) y llama a
    ``rank_universe`` con las fechas de corte CONGELADAS del archivo (``DIVISION_INCOHERENTE``
    si no coinciden con las series fijadas). ``code_version`` y ``series_meta`` no intervienen;
    si ``code_version`` es distinto de la versión actual, el resultado lleva
    ``REPLAY_OTHER_VERSION_NOTE``."""
    config = (
        verify_ranking_config(config_in)
        if isinstance(config_in, UniverseRankConfig)
        else load_ranking_config(config_in)
    )
    result = rank_universe(
        replay_request(config),
        data,
        studies,
        report,
        cut_dates=config.cut_dates,
        require_all_series=True,
    )
    current = result.config.code_version
    if config.code_version is not None and config.code_version != current:
        note = REPLAY_OTHER_VERSION_NOTE.format(old=config.code_version, new=current)
        result = result.model_copy(update={"notes": [*result.notes, note]})
    return result


def rank_universe(
    req: RankingRequest,
    data: DataService | Any,
    studies: StudyStore | None,
    report: ProgressCallback,
    *,
    cut_dates: UniverseCutDates | None = None,
    require_all_series: bool = False,
) -> RankingResult:
    """Ranking de un universo (ver el CONTRATO del módulo). ``cut_dates``: división común
    congelada (reproducción de un ``ranking_config.json``, H29). ``require_all_series``
    (reproducción, H53): una serie que no se carga detiene el trabajo en lugar de ir a
    ``series_not_loaded``."""
    source = (
        FailFastDataService(data)
        if isinstance(data, DataService) and not isinstance(data, FailFastDataService)
        else data
    )
    specs = _sorted_series(req.series)
    n_requested = len(specs)
    n_pairs_total = n_requested * (n_requested - 1) // 2

    # Paso 0. Carga.
    loaded, not_loaded = _load_universe(specs, source, report)
    if require_all_series and not_loaded:
        _replay_incomplete(not_loaded, n_requested)
    if len(loaded) < MIN_UNIVERSE_SERIES:
        raise DataError(
            f"Solo se pudieron cargar {len(loaded)} de las {n_requested} series del universo: el "
            f"ranking necesita al menos {MIN_UNIVERSE_SERIES}. Revisa los errores de carga.",
            code="UNIVERSO_INSUFICIENTE",
            details={
                "cargadas": len(loaded),
                "pedidas": n_requested,
                "errores": [
                    {"symbol": f.symbol, "code": f.error.code, "message": f.error.message}
                    for f in not_loaded
                ],
            },
        )

    # Paso 1. División común y corte en el final de la validación (H3, H27).
    analysis_cfg = req.analysis
    universe = universe_cut_dates(
        _dated(loaded),
        analysis_cfg.split,
        analysis_cfg.min_train_obs,
        frozen=cut_dates,
        owners=_dated_owners(loaded),
    )
    cut_info = universe.cut_dates
    cut = cut_info.cut()
    for item in loaded:
        item.analysis_ref = trim_series(
            item.ref_series, cut_info.universe_start, cut.validation_end
        )
        item.full_ref = trim_series(item.ref_series, cut_info.universe_start, cut_info.universe_end)
        if item.exec_series is not None:
            item.analysis_exec = trim_series(
                item.exec_series, cut_info.universe_start, cut.validation_end
            )
            item.full_exec = trim_series(
                item.exec_series, cut_info.universe_start, cut_info.universe_end
            )

    synthetic = any(item.synthetic for item in loaded)
    config = UniverseRankConfig(
        series=[item.spec for item in loaded],
        analysis=analysis_cfg,
        strategy=req.strategy,
        costs=req.costs,
        weights=req.weights,
        cut_dates=cut_info,
        data_origin=DataOrigin.SYNTHETIC if synthetic else DataOrigin.HISTORICAL,
        code_version=git_version(),
        series_meta=_series_meta(loaded),
        threshold_tuning=req.threshold_tuning,
    )
    config = config.model_copy(update={"ranking_hash": ranking_hash(config)})
    assert config.ranking_hash is not None

    # Pares en orden canónico (las series ya están ordenadas).
    pairs: list[_Pair] = []
    for i in range(len(loaded)):
        for j in range(i + 1, len(loaded)):
            a, b = loaded[i], loaded[j]
            spec = PairSpec(a=a.spec.ref, b=b.spec.ref)
            pairs.append(
                _Pair(
                    a=a,
                    b=b,
                    key=pair_key([_series_id(a.spec.ref), _series_id(b.spec.ref)]),
                    pair_key=config_pair_key(spec),
                )
            )

    # Pares con una serie no cargada: fuera de la familia (no evaluados).
    unloaded_exclusions: list[FamilyExclusion] = []
    loaded_ids = {_series_id(item.spec.ref) for item in loaded}
    for i in range(n_requested):
        for j in range(i + 1, n_requested):
            ra, rb = specs[i].ref, specs[j].ref
            if _series_id(ra) in loaded_ids and _series_id(rb) in loaded_ids:
                continue
            missing = [r.symbol.strip() for r in (ra, rb) if _series_id(r) not in loaded_ids]
            unloaded_exclusions.append(
                FamilyExclusion(
                    a=ra.symbol.strip(),
                    b=rb.symbol.strip(),
                    pair_key=config_pair_key(PairSpec(a=ra, b=rb)),
                    code="SERIE_NO_CARGADA",
                    message=(
                        "No se pudo cargar "
                        + " ni ".join(f"«{s}»" for s in missing)
                        + ": el par no se evaluó."
                    ),
                )
            )

    # Paso 2. Reserva del periodo de prueba (H7, F25), una sola lectura de los estudios.
    ranking_range = (cut_info.universe_start, cut.validation_end)
    reserved: dict[frozenset[tuple[str, str]], Any] = {}
    if studies is not None and pairs:
        for key, study in studies.reserved_tests_of_pairs({p.key: ranking_range for p in pairs}):
            reserved.setdefault(key, study)
    not_evaluated: list[NotEvaluatedPair] = []
    reserved_exclusions: list[FamilyExclusion] = []
    to_analyze: list[_Pair] = []
    for pair in pairs:
        study = reserved.get(pair.key)
        if study is None:
            to_analyze.append(pair)
            continue
        error = StudyStore.reserved_error(study, *ranking_range)
        not_evaluated.append(
            NotEvaluatedPair(
                a=pair.a.symbol,
                b=pair.b.symbol,
                pair_key=pair.pair_key,
                code=error.code,
                message=error.message,
                study_id=study.id,
            )
        )
        reserved_exclusions.append(
            FamilyExclusion(
                a=pair.a.symbol,
                b=pair.b.symbol,
                pair_key=pair.pair_key,
                code=error.code,
                message=error.message,
            )
        )

    # Paso 3. Pasada 1: análisis con m = 2 (H2, H11, H35).
    cache = IntegrationCache()
    n_analyze = len(to_analyze)
    started = time.monotonic()
    for k, pair in enumerate(to_analyze):
        message = f"Paso 1 de 3: par {k + 1} de {n_analyze} ({pair.label})."
        if k:
            elapsed = time.monotonic() - started
            message = message[:-1] + f" · {_remaining(elapsed / k * (n_analyze - k))}."
        report(_LOAD_END + (_PASS1_END - _LOAD_END) * k / max(n_analyze, 1), message)
        _analyze(pair, analysis_cfg, cut, cache)
        # División completa de la fila (con la prueba común): solo fechas (H3, H27).
        if pair.a.full_ref is not None and pair.b.full_ref is not None:
            index = pair_final_index(
                pair.a.full_ref, pair.b.full_ref, pair.a.full_exec, pair.b.full_exec
            )
            pair.frozen_split = split_from_cut_dates(index, cut)
            an = pair.analysis
            if an is not None and an.split is not None:
                fs, s = pair.frozen_split, an.split
                assert (fs.train_start, fs.train_end, fs.n_train) == (
                    s.train_start,
                    s.train_end,
                    s.n_train,
                )
                assert (fs.validation_start, fs.validation_end, fs.n_validation) == (
                    s.validation_start,
                    s.validation_end,
                    s.n_validation,
                )
        pair.parts_pair = _pair_spec(pair, cut_info)

    # Paso 4. Familia y BH (H1, H2).
    family = build_family(
        [p.analysis for p in to_analyze],
        analysis_cfg,
        failures={
            i: (p.failure.code, p.failure.message)
            for i, p in enumerate(to_analyze)
            if p.failure is not None
        },
    )
    pair_exclusions: list[FamilyExclusion] = []
    for i, pair in enumerate(to_analyze):
        if i in family.redecided:
            pair.in_family = True
            pair.final = family.redecided[i]
        else:
            code, message = family.excluded[i]
            pair.exclusion = FamilyExclusion(
                a=pair.a.symbol,
                b=pair.b.symbol,
                pair_key=pair.pair_key,
                code=code,
                message=message,
            )
            pair_exclusions.append(pair.exclusion)
            pair.final = pair.analysis  # conserva su estado con m = 2
    m = len(family.flat)
    family_tests: list[FamilyTest] = []
    for k, i in enumerate(family.members):
        pair = to_analyze[i]
        an = pair.analysis
        assert an is not None
        for t, d in enumerate(DIRECTION_ORDER):
            pos = 2 * k + t
            family_tests.append(
                FamilyTest(
                    a=pair.a.symbol,
                    b=pair.b.symbol,
                    pair_key=pair.pair_key,
                    direction=d,
                    dependent=an.eg[d].dependent,
                    independent=an.eg[d].independent,
                    p_raw=family.flat[pos],
                    p_adjusted=float(family.adjusted[pos]),
                    rejected=bool(family.adjusted[pos] <= analysis_cfg.alpha_level),
                )
            )

    # Paso 5. Clasificación (H4).
    classified = [
        p
        for p in to_analyze
        if p.final is not None and classify(p.final, in_family=p.in_family) == "clasificado"
    ]

    # Paso 6. Pasada 2: validación de los clasificados.
    n_classified = len(classified)
    for k, pair in enumerate(classified):
        report(
            _PASS1_END + (_PASS2_END - _PASS1_END) * k / max(n_classified, 1),
            f"Paso 2 de 3: validación del par {k + 1} de {n_classified} ({pair.label}).",
        )
        _simulate_validation(pair, req)

    # Paso 7. Puntaje R1 y orden (H5).
    report(_PASS2_END, "Paso 3 de 3: puntaje y orden.")
    rows: list[RankingRow] = []
    for pair in classified:
        an = pair.final
        assert an is not None and an.ou is not None and an.hedge is not None
        assert an.chosen_direction is not None and pair.frozen_split is not None
        assert pair.parts_pair is not None
        comps, ratio = _components(pair, req, m)
        p_raw, p_univ = _p_values(an)
        _, p_pair = _p_values(pair.analysis)
        eg = an.eg[an.chosen_direction]
        bt = pair.validation
        rows.append(
            RankingRow(
                rank=1,  # provisional: se numera tras ordenar
                a=pair.a.symbol,
                b=pair.b.symbol,
                pair_key=pair.pair_key,
                dependent=eg.dependent,
                independent=eg.independent,
                direction=an.chosen_direction,
                status=an.status,
                status_label=STATUS_LABELS[an.status],
                in_family=True,
                score=combined_score(comps, req.weights),
                components=comps,
                p_raw=p_raw,
                p_adj_universe=p_univ,
                p_adj_pair=p_pair,
                beta=_finite(an.hedge.beta),
                half_life=_finite(an.ou.half_life),
                time_unit=an.ou.time_unit,
                sigma_eq=_finite(an.ou.sigma_eq),
                cost_ratio=_finite(ratio),
                validation=_validation_summary(bt) if bt is not None else None,
                validation_error=pair.validation_error,
                illustrative_only=an.illustrative_only,
                illustrative_reasons=list(an.illustrative_reasons),
                discard_reasons=list(an.discard_reasons),
                synthetic=pair.synthetic,
                config_parts=RowConfigParts(pair=pair.parts_pair, frozen_split=pair.frozen_split),
            )
        )
    rows.sort(key=row_order_key)
    classified_keys = {p.pair_key for p in classified}
    discarded_pairs = [p for p in to_analyze if p.pair_key not in classified_keys]
    n_evaluated = len(rows) + len(discarded_pairs)
    for position, row in enumerate(rows, start=1):
        row.rank = position
        row.config_parts.selection_record = SelectionRecord(
            ranking_hash=config.ranking_hash,
            n_pairs=min(n_evaluated, MAX_RANKING_PAIRS),
            rank=position,
        )

    discarded: list[DiscardedRow] = []
    for pair in discarded_pairs:
        an = pair.final
        assert pair.frozen_split is not None and pair.parts_pair is not None
        if an is None:
            failure = pair.failure
            assert failure is not None
            status = PairStatus.INSUFFICIENT_DATA
            causes = [failure]
            discard_reasons = [failure]
            strategy_allowed = ou_valid = False
            direction = None
            p_raw = p_univ = p_pair = None
            frac_fail = beta_sign_change = None
        else:
            status = an.status
            causes = list(an.causes)
            discard_reasons = list(an.discard_reasons)
            strategy_allowed = an.strategy_allowed
            ou_valid = bool(an.ou is not None and an.ou.valid)
            direction = an.chosen_direction
            p_raw, p_univ = _p_values(an)
            _, p_pair = _p_values(pair.analysis)
            if not pair.in_family:
                p_univ = None
            frac_fail = an.stability.frac_fail if an.stability is not None else None
            beta_sign_change = an.stability.beta_sign_change if an.stability is not None else None
        discarded.append(
            DiscardedRow(
                a=pair.a.symbol,
                b=pair.b.symbol,
                pair_key=pair.pair_key,
                status=status,
                status_label=STATUS_LABELS[status],
                causes=causes,
                discard_reasons=discard_reasons,
                strategy_allowed=strategy_allowed,
                ou_valid=ou_valid,
                direction=direction,
                p_raw=p_raw,
                p_adj_universe=p_univ,
                p_adj_pair=p_pair,
                in_family=pair.in_family,
                family_exclusion=pair.exclusion,
                frac_fail=_finite(frac_fail),
                beta_sign_change=beta_sign_change,
                synthetic=pair.synthetic,
                config_parts=RowConfigParts(pair=pair.parts_pair, frozen_split=pair.frozen_split),
            )
        )

    # Paso 9. Resultado.
    excluded = [*pair_exclusions, *reserved_exclusions, *unloaded_exclusions]
    n_rejected = sum(t.rejected for t in family_tests)
    n_pairs_rejected = 0
    for i in family.members:
        an = to_analyze[i].final
        assert an is not None and an.eg_decision is not None and an.chosen_direction is not None
        n_pairs_rejected += (
            an.eg_decision.p_adjusted[an.chosen_direction] <= analysis_cfg.alpha_level
        )
    family_block = FamilyBlock(
        method=analysis_cfg.fdr_method,
        method_label=FDR_METHOD_LABELS.get(analysis_cfg.fdr_method, analysis_cfg.fdr_method),
        q=analysis_cfg.fdr_q,
        alpha_level=analysis_cfg.alpha_level,
        m=m,
        n_pairs=len(family.members),
        n_rejected=int(n_rejected),
        n_pairs_rejected=int(n_pairs_rejected),
        excluded=excluded,
        summary=_family_summary(
            analysis_cfg,
            len(family.members),
            n_pairs_total,
            excluded,
            int(n_rejected),
            int(n_pairs_rejected),
        ),
    )
    split = universe.split
    universe_split = UniverseSplit(
        universe_start=cut_info.universe_start,
        universe_end=cut_info.universe_end,
        n_universe=len(universe.index),
        train_end=split.train_end,
        validation_start=split.validation_start,
        validation_end=cut.validation_end,
        test_start=split.test_start,
        n_train=split.n_train,
        n_validation=split.n_validation,
        n_test=split.n_test,
    )
    notes = _notes(req, universe_split, to_analyze, synthetic)
    result = RankingResult(
        synthetic=synthetic,
        config=config,
        weights=req.weights,
        split=universe_split,
        n_pairs=n_pairs_total,
        family=family_block,
        family_tests=family_tests,
        rows=rows,
        discarded=discarded,
        not_evaluated=not_evaluated,
        series_not_loaded=not_loaded,
        notes=notes,
    )
    result = finalize(result, studies)
    report(
        1.0,
        f"Ranking terminado: {len(result.rows)} pares clasificados, {len(result.discarded)} "
        f"descartados y {len(result.not_evaluated)} no evaluados.",
    )
    return result


def _notes(
    req: RankingRequest, split: UniverseSplit, analyzed: list[_Pair], synthetic: bool
) -> list[str]:
    strategy = req.strategy
    notes = [
        RANKING_ORDER_NOTE,
        UNIFORM_THRESHOLDS_NOTE.format(
            entry=_num(strategy.entry_z, 2),
            exit=_num(strategy.exit_z, 2),
            stop=_num(strategy.stop_z, 2),
        ),
        SELECTION_BIAS_NOTE,
    ]
    if split.n_test > 0 and split.test_start is not None:
        notes.append(
            TEST_PERIOD_NOTE.format(
                test_start=split.test_start.isoformat(),
                test_end=split.universe_end.isoformat(),
                validation_end=split.validation_end.isoformat(),
            )
        )
    else:
        notes.append(NO_TEST_PERIOD_NOTE.format(validation_end=split.validation_end.isoformat()))
    if split.n_validation < SHORT_VALIDATION_SESSIONS:
        notes.append(SHORT_VALIDATION_NOTE.format(n=_int(split.n_validation)))
    failed = sum(p.failure is not None for p in analyzed)
    if analyzed and failed / len(analyzed) > FAILED_PAIRS_ALERT_FRACTION:
        notes.append(INCOMPLETE_NOTE_ONE if failed == 1 else INCOMPLETE_NOTE.format(n=_int(failed)))
    recal = strategy.beta_recalibration
    if recal is not None:
        notes.append(
            RECALIBRATION_RANKING_NOTE.format(window=_int(recal.window), every=_int(recal.every))
        )
        simulated = [p.validation for p in analyzed if p.validation is not None]
        counts = [_recalibration_counts(bt) for bt in simulated]
        none_valid = sum(1 for c in counts if c is not None and c[1] > 0 and c[0] == 0)
        if none_valid:
            of = _plural(len(simulated), "par simulado", "pares simulados")
            notes.append(
                RECALIBRATION_NO_VALID_NOTE.format(
                    count=f"{_int(none_valid)} de {of}", window=_int(recal.window)
                )
            )
    if req.threshold_tuning is not None:
        notes.append(_tuning_note(req.threshold_tuning, strategy))
    if synthetic:
        notes.append(SYNTHETIC_UNIVERSE_NOTE)
    return notes
