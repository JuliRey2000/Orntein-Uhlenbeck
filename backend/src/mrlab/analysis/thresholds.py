"""Ajuste de umbrales solo con la validación (sección D del diseño de la fase 4; §8.1, H20, H28, H33).

CONTRATO ``run_threshold_grid(config, grid, data, studies)``:
1. ``config.include_test`` → ConfigError ``PRUEBA_SOLO_EN_ESTUDIO`` (antes de leer ningún dato).
2. La rejilla se valida antes de leer los datos (``ThresholdGrid`` y ``grid_combinations``):
   valores finitos, entrada > 0, salida ≥ 0, stop > 0, sin duplicados, de 1 a 8 entradas, de 1 a
   6 salidas y de 1 a 4 stops (o ``None`` = el stop de la estrategia), K ≤ 192 y al menos una
   combinación con salida < entrada < stop; si no, ConfigError ``REJILLA_INVALIDA``. Una
   división sin validación → ``CONFIGURACION_ANALISIS_INVALIDA`` (la rejilla solo mira la
   validación).
3. ``run_pair(config, data, include_test=False)``: el análisis y los backtests de formación y
   validación de la fase 3, sin la prueba.
4. Guarda F25 (``studies.guard_reserved_test``): un estudio del mismo par cuya prueba pendiente
   cae en las fechas mostradas → ``PERIODO_DE_PRUEBA_RESERVADO``.
5. Estrategia bloqueada (``strategy_allowed = False``): resultado con ``strategy_allowed = False``,
   ``blocking_causes`` (código y texto, como ``POST /backtest``) y ``cells = []``. No es un error.
   Sus notas: ``BLOCKED_NOTE`` y las notas de procedencia generales del par.
6. Cada combinación, en el orden de la rejilla (entrada → salida → stop, cada lista en el orden
   enviado): si no cumple salida < entrada < stop se omite con ``UMBRALES_INCONSISTENTES``; si la
   cumple, se simula SOLO la VALIDACIÓN (``segment_input(VALIDATION)``, con la recalibración de β
   si está activa) con ``run_backtest`` y esos umbrales. El z (y los tramos de la recalibración)
   no dependen de los umbrales: se calculan una vez y se reutilizan.
7. **Nunca se construye ni se simula la prueba**: la entrada del motor es la de la validación y
   los tramos de la recalibración terminan en el final de la validación.

Resultado (``ThresholdGridRun``):
- ``cells`` en el orden de la rejilla, con ``omitted_code``/``omitted_reason`` en las omitidas;
- ``k_evaluated`` (K: solo las combinaciones simuladas), ``current_index`` (la celda de los
  umbrales actuales, si está en la rejilla) y ``highest_index``: el mayor Sharpe de validación
  entre las celdas con ≥ 10 operaciones cerradas; desempate determinista por la menor distancia
  ``|Δentrada| + |Δsalida| + |Δstop|`` a los umbrales actuales y después por el orden de la
  rejilla; los Sharpe se comparan tal cual (sin redondeo); ``None`` si ninguna celda llega a 10;
- ``sharpe_se = 1/√(años de validación)`` (MATEMATICAS §16.4; años = observaciones de la
  validación / periodos por año) y ``expected_max_null = expected_max_normal(K)·sharpe_se``;
- ``tuning_record``: el registro de procedencia (H20, H33) sin la celda elegida, que la aplica
  el usuario (``ThresholdTuningTemplate.record(celda)`` da el ``ThresholdTuningRecord``);
- ``notes``: el aviso fijo de selección múltiple (D.2), las cifras de esta rejilla y, con
  ``selection_record``, el aviso de selección por el ranking sumado al de K (H28), más las demás
  notas de procedencia del servidor (familia del ranking, umbrales de una rejilla anterior).

La rejilla nunca se aplica sola: no cambia la configuración recibida.

Precisiones de la implementación:
- La celda del mayor valor se llama «mayor Sharpe de validación en la rejilla»
  (``HIGHEST_LABEL``), nunca «óptima»; las celdas con menos de 10 operaciones, «n < 10».
- La distancia del desempate se redondea a 9 decimales para que dos distancias iguales sobre el
  papel (p. ej. |1,9 − 2| y |2,1 − 2|) no se separen por el error de coma flotante.
- Como ``POST /backtest``, el ``run_pair`` previo valida los datos de la muestra completa (fase 3,
  A.4): unos precios de la prueba inutilizables (≤ 0) bloquean el par igual que en la pestaña 3.
  Con precios válidos, cambiarlos no cambia ninguna celda: α, β, μ y σ_eq salen de la formación y
  el z de la validación solo usa precios de la validación.
- Un ``LabError`` al preparar la validación o al simular una celda (p. ej. un tramo de la
  recalibración imposible) deja esa celda omitida con ``SIMULACION_NO_POSIBLE`` y su mensaje; no
  cuenta en K.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from datetime import date
from functools import lru_cache
from typing import Any

import numpy as np
from pydantic import BaseModel, ConfigDict, Field, model_validator
from scipy import integrate, stats

from mrlab.analysis.pair_pipeline import (
    STRATEGY_BLOCKING_CODES,
    Cause,
    PairAnalysis,
    PairStatus,
)
from mrlab.analysis.runner import (
    SELECTION_NOTE,
    RunResult,
    analysis_recalibration,
    run_pair,
    segment_input,
)
from mrlab.backtest.engine import BacktestInput, run_backtest
from mrlab.backtest.metrics import MIN_TRADES_WARNING
from mrlab.data.calendar import periods_per_year
from mrlab.data.service import DataService
from mrlab.data.validation import format_count, format_int
from mrlab.domain.errors import ConfigError, LabError
from mrlab.domain.models import DataOrigin, Segment
from mrlab.model.ou import rolling_zscore
from mrlab.model.recalibration import recalibration_count
from mrlab.reporting.run_config import (
    MAX_GRID_CELLS,
    MAX_GRID_ENTRY_VALUES,
    MAX_GRID_EXIT_VALUES,
    MAX_GRID_STOP_VALUES,
    RunConfig,
    ThresholdCell,
    ThresholdTuningRecord,
    config_pair_key,
    pair_label,
)
from mrlab.strategy.params import StrategyParams
from mrlab.studies import StudyStore

#: Rejilla por defecto (H20): 5 × 4 con el stop de la estrategia (K = 20).
DEFAULT_ENTRY_VALUES: tuple[float, ...] = (1.5, 1.75, 2.0, 2.25, 2.5)
DEFAULT_EXIT_VALUES: tuple[float, ...] = (0.0, 0.25, 0.5, 0.75)
#: Operaciones cerradas mínimas para que una celda pueda ser el mayor Sharpe de la rejilla.
MIN_TRADES_FOR_HIGHEST = MIN_TRADES_WARNING
#: Decimales de la distancia del desempate (evita empates rotos por la coma flotante).
DISTANCE_DECIMALS = 9

#: Como mucho tantas recalibraciones de β (tramos) en la validación de una rejilla (decisión
#: H54). La rejilla es síncrona: cada recalibración ajusta MCO, OU y ADF con ``window``
#: observaciones, y con «every» = 1 y la ventana máxima una validación de 12.000 observaciones
#: pasaba de los 300 s del proxy. Con 1.000 tramos, el peor caso medido son unos 17 s de
#: ajustes más las celdas.
MAX_GRID_RECALIBRATIONS = 1_000
#: Coste aproximado de una recalibración (MCO, OU y ADF con autolag), en ms, con la ventana
#: ``w``: 3 + 0,0055·w (medido en la revisión de la fase 4: ~3,5 ms con 60, ~4,5 con 252 y
#: ~17 con 2.520). Solo sirve para dar una idea del tiempo en el mensaje.
RECALIBRATION_MS_BASE = 3.0
RECALIBRATION_MS_PER_OBS = 0.0055
GRID_RECALIBRATION_MESSAGE = (
    "La rejilla con recalibración de β volvería a estimar β {n} veces en la validación "
    "({n_obs} observaciones, una vez cada {every}); como es una petición síncrona, admite como "
    "mucho {limit} recalibraciones. Cada una ajusta MCO, OU y ADF con {window} observaciones: "
    "solo esos ajustes tardarían unos {seconds} s, antes de simular las {k} celdas. Recalibra "
    "cada {min_every} observaciones o más («Recalibrar cada» en la pestaña 5) o acorta la "
    "validación. El backtest del par sí admite esta recalibración."
)

GRID_ERROR_CODE = "REJILLA_INVALIDA"
INCONSISTENT_CODE = "UMBRALES_INCONSISTENTES"
SIMULATION_CODE = "SIMULACION_NO_POSIBLE"

#: Nombre de la celda del mayor valor: nunca «óptima» (D.2).
HIGHEST_LABEL = "mayor Sharpe de validación en la rejilla"
#: Marca de las celdas con menos de 10 operaciones (muestra insuficiente).
INSUFFICIENT_LABEL = "n < 10"
#: Motivo de una combinación que no cumple salida < entrada < stop.
INCONSISTENT_REASON = "umbrales incoherentes"

#: Aviso de selección múltiple (D.2, texto fijo).
SELECTION_BIAS_NOTE = (
    "Elegir el mayor de K resultados sobreajusta a la validación. Con K = 20 combinaciones y un "
    "error estándar del Sharpe de 0,92 (1,2 años de validación), el máximo esperado por azar, si "
    "las combinaciones fueran independientes, es ≈ 1,87 × 0,92 ≈ 1,7. Las celdas vecinas están "
    "muy correlacionadas, así que es una cota superior orientativa. La única medida honesta es la "
    "prueba de un estudio."
)
#: Las mismas cifras con los valores de ESTA rejilla.
GRID_FIGURES_NOTE = (
    "En esta rejilla: K = {k} y un error estándar del Sharpe de {se} "
    "({years} años de validación); el máximo esperado por azar, si las combinaciones fueran "
    "independientes, es ≈ {emax} × {se} ≈ {null}."
)
#: Selección por un ranking sumada al aviso de K (H28, D.4).
GRID_SELECTION_NOTE = (
    "Además, esta validación ya se usó para elegir el par en un ranking de {n_pairs} pares: la "
    "rejilla vuelve a usarla, y el sesgo se acumula."
)
OMITTED_NOTE = (
    "{omitted} por umbrales incoherentes (hace falta salida < entrada < stop): K cuenta solo "
    "{evaluated}."
)
SIMULATION_FAILED_NOTE = "{failed} en la validación y no cuentan en K."
NO_HIGHEST_NOTE = (
    "Ninguna celda llega a 10 operaciones cerradas en la validación: no se señala el mayor Sharpe "
    "de validación de la rejilla (con menos de 10 operaciones la muestra es insuficiente)."
)
BLOCKED_NOTE = "La rejilla no se calcula: la estrategia está bloqueada para este par."
NEVER_APPLIED_NOTE = (
    "La rejilla nunca cambia la estrategia: aplicar unos umbrales es una decisión tuya y queda "
    "registrada como procedencia (la validación de este par pasa a ser optimista)."
)


# --------------------------------------------------------------------------- rejilla


def _grid_error(message: str, **details: Any) -> ConfigError:
    return ConfigError(
        f"Rejilla de umbrales no válida: {message}", code=GRID_ERROR_CODE, details=details
    )


def _int(n: int) -> str:
    """Entero para un texto: separador de miles con punto (1.512)."""
    return f"{n:,}".replace(",", ".")


def _num(x: float, digits: int = 2) -> str:
    """Número para un texto: coma decimal y sin ceros sobrantes (2,25; 0,5; 3)."""
    text = f"{x:.{digits}f}".rstrip("0").rstrip(".")
    return text.replace(".", ",") if text not in ("-0", "") else "0"


_LISTS: dict[str, tuple[str, int, float, bool]] = {
    # campo → (descripción, máximo de valores, cota inferior, cota incluida)
    "entry_values": ("valores de entrada", MAX_GRID_ENTRY_VALUES, 0.0, False),
    "exit_values": ("valores de salida", MAX_GRID_EXIT_VALUES, 0.0, True),
    "stop_values": ("valores del stop", MAX_GRID_STOP_VALUES, 0.0, False),
}


def _check_list(name: str, raw: Any) -> list[float]:
    label, maximum, low, included = _LISTS[name]
    if not isinstance(raw, list | tuple):
        raise _grid_error(f"«{name}» ({label}) debe ser una lista de números.", campo=name)
    if not 1 <= len(raw) <= maximum:
        raise _grid_error(
            f"«{name}» ({label}) debe tener entre 1 y {maximum} valores; recibidos: {len(raw)}.",
            campo=name,
            n_valores=len(raw),
            maximo=maximum,
        )
    values: list[float] = []
    for item in raw:
        if isinstance(item, bool) or not isinstance(item, int | float):
            raise _grid_error(
                f"«{name}» ({label}) solo admite números; recibido: «{item}».",
                campo=name,
                valor=str(item),
            )
        x = float(item)
        if not math.isfinite(x):
            raise _grid_error(
                f"«{name}» ({label}) solo admite valores finitos; recibido: {x}.",
                campo=name,
                valor=str(x),
            )
        if (x < low) if included else (x <= low):
            bound = "mayores o iguales que 0" if included else "mayores que 0"
            raise _grid_error(
                f"los {label} deben ser {bound}; recibido: {_num(x, 6)}.", campo=name, valor=x
            )
        if x in values:
            raise _grid_error(
                f"«{name}» ({label}) repite el valor {_num(x, 6)}: cada valor debe aparecer una "
                "sola vez.",
                campo=name,
                valor=x,
            )
        values.append(x)
    return values


class ThresholdGrid(BaseModel):
    """Valores de la rejilla de umbrales (en z). Cada lista se recorre en el orden enviado."""

    model_config = ConfigDict(extra="forbid")

    entry_values: list[float] = Field(
        default_factory=lambda: list(DEFAULT_ENTRY_VALUES),
        description=(
            f"Valores de entrada |z| (de 1 a {MAX_GRID_ENTRY_VALUES}, finitos, mayores que 0 y "
            "sin duplicados); por defecto 1,5; 1,75; 2; 2,25; 2,5"
        ),
    )
    exit_values: list[float] = Field(
        default_factory=lambda: list(DEFAULT_EXIT_VALUES),
        description=(
            f"Valores de salida |z| (de 1 a {MAX_GRID_EXIT_VALUES}, finitos, mayores o iguales "
            "que 0 y sin duplicados); por defecto 0; 0,25; 0,5; 0,75"
        ),
    )
    stop_values: list[float] | None = Field(
        None,
        description=(
            f"Valores del stop en z (de 1 a {MAX_GRID_STOP_VALUES}, finitos, mayores que 0 y sin "
            "duplicados); null = el stop actual de la estrategia"
        ),
    )

    @model_validator(mode="before")
    @classmethod
    def _check_values(cls, data: Any) -> Any:
        """Validación con mensajes en español (antes de pydantic, que respondería en inglés)."""
        if not isinstance(data, dict):
            return data
        checked = dict(data)
        for name in ("entry_values", "exit_values", "stop_values"):
            if name not in checked or (name == "stop_values" and checked[name] is None):
                continue
            checked[name] = _check_list(name, checked[name])
        n_stop = len(checked["stop_values"]) if checked.get("stop_values") else 1
        n_entry = len(checked.get("entry_values", DEFAULT_ENTRY_VALUES))
        n_exit = len(checked.get("exit_values", DEFAULT_EXIT_VALUES))
        total = n_entry * n_exit * n_stop
        if total > MAX_GRID_CELLS:  # defensa: las cotas de cada lista ya lo impiden
            raise _grid_error(
                f"como mucho {MAX_GRID_CELLS} combinaciones; recibidas: {total}.",
                combinaciones=total,
                maximo=MAX_GRID_CELLS,
            )
        return checked


@dataclass(frozen=True)
class GridCombination:
    """Una combinación de la rejilla, en su posición (``index``) del orden de la rejilla."""

    index: int
    entry_z: float
    exit_z: float
    stop_z: float

    @property
    def consistent(self) -> bool:
        return self.exit_z < self.entry_z < self.stop_z

    @property
    def cell(self) -> ThresholdCell:
        return ThresholdCell(entry_z=self.entry_z, exit_z=self.exit_z, stop_z=self.stop_z)


def grid_combinations(grid: ThresholdGrid, current_stop: float) -> list[GridCombination]:
    """Combinaciones en el orden de la rejilla: entrada → salida → stop (cada lista en el orden
    enviado); con ``stop_values = None`` el stop es ``current_stop`` (el de la estrategia)."""
    stops = grid.stop_values if grid.stop_values is not None else [current_stop]
    combos: list[GridCombination] = []
    for entry in grid.entry_values:
        for exit_ in grid.exit_values:
            for stop in stops:
                combos.append(GridCombination(len(combos), float(entry), float(exit_), float(stop)))
    return combos


def check_grid_config(config: RunConfig, grid: ThresholdGrid) -> list[GridCombination]:
    """Comprobaciones que no dependen de los datos, en este orden: la prueba
    (``PRUEBA_SOLO_EN_ESTUDIO``), una división sin validación (``CONFIGURACION_ANALISIS_INVALIDA``)
    y una rejilla sin ninguna combinación coherente (``REJILLA_INVALIDA``). Devuelve las
    combinaciones en el orden de la rejilla."""
    if config.include_test:
        raise ConfigError(
            "La rejilla de umbrales no ejecuta el periodo de prueba (include_test debe ser "
            "false): los umbrales se ajustan solo con la validación. La prueba fuera de muestra "
            "se ejecuta una sola vez y con la configuración congelada, dentro de un estudio: crea "
            "uno con POST /api/studies y ejecútala con POST /api/studies/{id}/test.",
            code="PRUEBA_SOLO_EN_ESTUDIO",
            details={"include_test": True, "ruta_estudios": "/api/studies"},
        )
    frozen = config.frozen_split
    no_validation = (
        frozen.n_validation == 0 if frozen is not None else config.analysis.split.validation <= 0
    )
    if no_validation:
        raise ConfigError(
            "La rejilla de umbrales se calcula solo con la validación (§8.1): elige una división "
            "con validación mayor que 0.",
            code="CONFIGURACION_ANALISIS_INVALIDA",
            details={"campo": "analysis.split.validation"},
        )
    combos = grid_combinations(grid, config.strategy.stop_z)
    if frozen is not None:  # con la división fijada, el coste se conoce antes de leer datos
        check_grid_recalibrations(config.strategy, frozen.n_validation, len(combos))
    if not any(c.consistent for c in combos):
        raise _grid_error(
            "ninguna combinación cumple salida < entrada < stop"
            + (
                f" (el stop es el de la estrategia: {_num(config.strategy.stop_z, 6)})"
                if grid.stop_values is None
                else ""
            )
            + ", así que no hay nada que evaluar.",
            combinaciones=len(combos),
        )
    return combos


def check_grid_recalibrations(strategy: StrategyParams, n_validation: int, k: int) -> None:
    """Cota del coste de la rejilla con recalibración de β (decisión H54): como mucho
    ``MAX_GRID_RECALIBRATIONS`` tramos en la validación; si no, ConfigError
    ``CONFIGURACION_ESTRATEGIA_INVALIDA`` con el número de tramos, la cota, el «every» mínimo
    que cabe y una estimación del tiempo."""
    recal = strategy.beta_recalibration
    if recal is None:
        return
    n = recalibration_count(n_validation, recal.every)
    if n <= MAX_GRID_RECALIBRATIONS:
        return
    min_every = recalibration_min_every(n_validation)
    ms = RECALIBRATION_MS_BASE + RECALIBRATION_MS_PER_OBS * recal.window
    raise ConfigError(
        GRID_RECALIBRATION_MESSAGE.format(
            n=_int(n),
            n_obs=_int(n_validation),
            every=_int(recal.every),
            limit=_int(MAX_GRID_RECALIBRATIONS),
            window=_int(recal.window),
            seconds=_int(max(1, round(n * ms / 1000))),
            k=_int(k),
            min_every=_int(min_every),
        ),
        code="CONFIGURACION_ESTRATEGIA_INVALIDA",
        details={
            "campo": "strategy.beta_recalibration.every",
            "recalibraciones": n,
            "maximo": MAX_GRID_RECALIBRATIONS,
            "n_validacion": n_validation,
            "every_minimo": min_every,
        },
    )


def recalibration_min_every(n_validation: int) -> int:
    """Menor «every» con el que la validación cabe en ``MAX_GRID_RECALIBRATIONS`` tramos."""
    return max(1, -(-n_validation // MAX_GRID_RECALIBRATIONS))


# --------------------------------------------------------------------------- estadística


@lru_cache(maxsize=MAX_GRID_CELLS + 1)
def expected_max_normal(k: int) -> float:
    """E[máx de K normales estándar independientes] = ∫ x·K·φ(x)·Φ(x)^(K−1) dx (integración
    numérica determinista con scipy). K = 1 → 0; K = 20 → 1,8675."""
    if isinstance(k, bool) or not isinstance(k, int | np.integer) or k < 1:
        raise ValueError(f"K debe ser un entero mayor o igual que 1; recibido: {k!r}.")
    k = int(k)
    if k == 1:
        return 0.0

    def integrand(x: float) -> float:
        return x * k * stats.norm.pdf(x) * stats.norm.cdf(x) ** (k - 1)

    value, _ = integrate.quad(integrand, -np.inf, np.inf, epsabs=1e-13, epsrel=1e-13, limit=200)
    return float(value)


def sharpe_standard_error(n_observations: int, periods_per_year: int) -> float | None:
    """Error estándar aproximado del Sharpe anualizado: 1/√años (MATEMATICAS §16.4), con
    años = observaciones / periodos por año. None sin observaciones."""
    if n_observations <= 0 or periods_per_year <= 0:
        return None
    return 1.0 / math.sqrt(n_observations / periods_per_year)


# --------------------------------------------------------------------------- resultado


class ThresholdGridCell(BaseModel):
    """Una combinación de la rejilla con sus métricas de VALIDACIÓN (o el motivo de la omisión)."""

    index: int = Field(description="Posición en el orden de la rejilla (desde 0)")
    entry_z: float = Field(description="Umbral de entrada |z|")
    exit_z: float = Field(description="Umbral de salida |z|")
    stop_z: float = Field(description="Stop en z")
    is_current: bool = Field(
        False, description="True si son los umbrales actuales de la estrategia"
    )
    omitted_code: str | None = Field(
        None, description="Código de la omisión (UMBRALES_INCONSISTENTES o SIMULACION_NO_POSIBLE)"
    )
    omitted_reason: str | None = Field(None, description="Por qué no se evaluó, en español")
    n_trades: int | None = Field(None, description="Operaciones cerradas en la validación")
    sharpe: float | None = Field(None, description="Sharpe neto anualizado de la validación")
    net_pnl: float | None = Field(None, description="PnL neto de la validación")
    max_drawdown: float | None = Field(None, description="Drawdown máximo de la validación")
    total_costs: float | None = Field(None, description="Costes totales de la validación")
    insufficient_sample: bool | None = Field(
        None, description="True con menos de 10 operaciones cerradas («n < 10»)"
    )

    @property
    def evaluated(self) -> bool:
        return self.omitted_code is None

    @property
    def thresholds(self) -> ThresholdCell:
        return ThresholdCell(entry_z=self.entry_z, exit_z=self.exit_z, stop_z=self.stop_z)


class ThresholdTuningTemplate(BaseModel):
    """Registro de procedencia de la rejilla sin la celda elegida (H20, H33): al aplicar una celda
    se completa con ``record(celda)``, que da el ``ThresholdTuningRecord`` de ``RunConfig``."""

    k_evaluated: int = Field(description="K: combinaciones evaluadas")
    entry_values: list[float] = Field(description="Valores de entrada de la rejilla")
    exit_values: list[float] = Field(description="Valores de salida de la rejilla")
    stop_values: list[float] | None = Field(
        None, description="Valores del stop; null = el stop de la estrategia"
    )
    previous: ThresholdCell = Field(description="Umbrales de la estrategia evaluada")
    evaluated_config_hash: str = Field(description="Hash de la configuración evaluada")
    pair_key: str = Field(description="Identidad del par (proveedor:símbolo de A y B)")
    pair_label: str = Field(description="Nombre del par, p. ej. «KO/PEP»")

    def record(self, chosen: ThresholdCell) -> ThresholdTuningRecord:
        """Registro para unos umbrales aplicados tal cual (``applied = chosen``)."""
        return ThresholdTuningRecord(
            **self.model_dump(), chosen=chosen, applied=chosen, edited_after=False
        )


@dataclass
class ThresholdGridRun:
    """Resultado de ``run_threshold_grid`` (la API lo convierte en ``ThresholdGridResult``)."""

    config: RunConfig  # configuración evaluada, fijada (instantáneas, división, hash), sin prueba
    grid: ThresholdGrid
    strategy_allowed: bool
    blocking_causes: list[Cause]
    cells: list[ThresholdGridCell]
    k_total: int  # combinaciones de la rejilla (evaluadas u omitidas)
    k_evaluated: int  # K: solo las simuladas
    current: ThresholdCell
    current_index: int | None
    highest_index: int | None
    sharpe_se: float | None
    expected_max_k: float | None  # E[máx de K normales]
    expected_max_null: float | None  # expected_max_k · sharpe_se
    validation_obs: int | None
    validation_years: float | None
    periods_per_year: int | None
    validation_start: date | None
    validation_end: date | None
    tuning_record: ThresholdTuningTemplate | None
    notes: list[str]
    status: PairStatus
    status_label: str
    illustrative_only: bool
    illustrative_banner: str | None
    is_synthetic: bool
    validation_error: str | None = None
    analysis: PairAnalysis | None = field(default=None, repr=False)

    @property
    def data_origin(self) -> DataOrigin:
        return DataOrigin.SYNTHETIC if self.is_synthetic else DataOrigin.HISTORICAL

    def record_for(self, index: int) -> ThresholdTuningRecord:
        """Registro de procedencia al aplicar la celda ``index`` (debe estar evaluada)."""
        if self.tuning_record is None or not 0 <= index < len(self.cells):
            raise ConfigError(
                f"La celda {index} no existe en esta rejilla.",
                code=GRID_ERROR_CODE,
                details={"indice": index},
            )
        cell = self.cells[index]
        if not cell.evaluated:
            raise ConfigError(
                f"La celda {index} no se evaluó ({cell.omitted_reason}): no se puede aplicar.",
                code=GRID_ERROR_CODE,
                details={"indice": index, "motivo": cell.omitted_code},
            )
        return self.tuning_record.record(cell.thresholds)


def blocking_causes(analysis: PairAnalysis) -> list[Cause]:
    """Causas por las que no se simula la estrategia (las de ``blocked_reason`` de la API):
    con datos insuficientes, las causas del estado; si no, las razones de descarte que bloquean."""
    if analysis.strategy_allowed:
        return []
    if analysis.status == PairStatus.INSUFFICIENT_DATA:
        return list(analysis.causes)
    found = [d for d in analysis.discard_reasons if d.code in STRATEGY_BLOCKING_CODES]
    return found or list(analysis.causes)


def tie_distance(cell: ThresholdGridCell, current: ThresholdCell) -> float:
    """|Δentrada| + |Δsalida| + |Δstop| respecto a los umbrales actuales (redondeada)."""
    d = (
        abs(cell.entry_z - current.entry_z)
        + abs(cell.exit_z - current.exit_z)
        + abs(cell.stop_z - current.stop_z)
    )
    return round(d, DISTANCE_DECIMALS)


def select_highest(cells: list[ThresholdGridCell], current: ThresholdCell) -> int | None:
    """Índice del mayor Sharpe de validación entre las celdas evaluadas con ≥ 10 operaciones
    cerradas y Sharpe definido. Desempate: menor distancia a los umbrales actuales y, a igual
    distancia, el primero en el orden de la rejilla. None si ninguna celda cumple."""
    eligible = [
        c
        for c in cells
        if c.evaluated
        and c.n_trades is not None
        and c.n_trades >= MIN_TRADES_FOR_HIGHEST
        and c.sharpe is not None
        and math.isfinite(c.sharpe)
    ]
    if not eligible:
        return None
    best = min(eligible, key=lambda c: (-c.sharpe, tie_distance(c, current), c.index))
    return best.index


def _omitted(
    combo: GridCombination, code: str, reason: str, current: ThresholdCell
) -> ThresholdGridCell:
    return ThresholdGridCell(
        index=combo.index,
        entry_z=combo.entry_z,
        exit_z=combo.exit_z,
        stop_z=combo.stop_z,
        is_current=_is_current(combo, current),
        omitted_code=code,
        omitted_reason=reason,
    )


def _is_current(combo: GridCombination, current: ThresholdCell) -> bool:
    return (combo.entry_z, combo.exit_z, combo.stop_z) == (
        current.entry_z,
        current.exit_z,
        current.stop_z,
    )


def _cell_strategy(strategy: StrategyParams, combo: GridCombination) -> StrategyParams:
    # Copia sin volver a validar: la coherencia de los umbrales ya se comprobó.
    return strategy.model_copy(
        update={"entry_z": combo.entry_z, "exit_z": combo.exit_z, "stop_z": combo.stop_z}
    )


def _validation_input(result: RunResult) -> BacktestInput | None:
    """Entrada del motor de la VALIDACIÓN, como la construye ``run_pair`` (mismo z y, con la
    recalibración, los mismos tramos, que terminan en el final de la validación).

    Los tramos se reutilizan de ``run_pair`` (``result.recalibration``, calculados con
    ``include_test=False``, que terminan en el final de la validación): recalcularlos duplicaba
    el ajuste más caro de la rejilla (revisión de la fase 4). Solo se calculan aquí si
    ``run_pair`` no llegó a hacerlo."""
    analysis = result.analysis
    strategy = result.config.strategy
    assert analysis.spread is not None and analysis.zscore is not None
    rolling = strategy.zscore_mode == "movil"
    z = rolling_zscore(analysis.spread, strategy.rolling_window) if rolling else analysis.zscore
    series = result.series
    legs = (series.get("exec_a", series["a"]), series.get("exec_b", series["b"]))
    recal = strategy.beta_recalibration
    path = None
    if recal is not None:
        path = result.recalibration
        if path is None:
            path = analysis_recalibration(analysis, recal)
    return segment_input(
        analysis, z, Segment.VALIDATION, legs, result.data_origin, recalibration=path
    )


def _template(
    result: RunResult, grid: ThresholdGrid, k: int, current: ThresholdCell
) -> ThresholdTuningTemplate:
    config = result.config
    assert config.config_hash is not None
    return ThresholdTuningTemplate(
        k_evaluated=k,
        entry_values=list(grid.entry_values),
        exit_values=list(grid.exit_values),
        stop_values=list(grid.stop_values) if grid.stop_values is not None else None,
        previous=current,
        evaluated_config_hash=config.config_hash,
        pair_key=config_pair_key(config.pair),
        pair_label=pair_label(config.pair),
    )


def _provenance(result: RunResult) -> list[str]:
    """Notas de procedencia del servidor: con ``selection_record``, el aviso de la rejilla
    (sumado al de K) en lugar del aviso de selección general; las demás, tal cual."""
    config = result.config
    notes: list[str] = []
    record = config.selection_record
    general = None
    if record is not None:
        notes.append(GRID_SELECTION_NOTE.format(n_pairs=record.n_pairs))
        general = SELECTION_NOTE.format(n_pairs=record.n_pairs)
    notes.extend(n for n in result.notes if n != general)
    return notes


def run_threshold_grid(
    config: RunConfig,
    grid: ThresholdGrid | None,
    data: DataService,
    studies: StudyStore | None,
) -> ThresholdGridRun:
    """Rejilla de umbrales sobre la VALIDACIÓN de un par (ver el contrato del módulo).

    ``grid = None`` usa la rejilla por defecto (5 × 4 con el stop de la estrategia).
    ``studies = None`` omite la guarda F25 (solo para usos internos y pruebas; la API siempre
    pasa el registro de estudios)."""
    grid = grid if grid is not None else ThresholdGrid()
    combos = check_grid_config(config, grid)

    def check_recalibrations(analysis: PairAnalysis, n: int) -> None:
        assert analysis.split is not None
        check_grid_recalibrations(config.strategy, analysis.split.n_validation, len(combos))

    result = run_pair(config, data, include_test=False, check_recalibrations=check_recalibrations)
    if studies is not None:
        studies.guard_reserved_test(result)  # decisión F25

    final = result.config
    analysis = result.analysis
    strategy = final.strategy
    current = ThresholdCell(
        entry_z=strategy.entry_z, exit_z=strategy.exit_z, stop_z=strategy.stop_z
    )
    split = analysis.split
    base: dict[str, Any] = {
        "config": final,
        "grid": grid,
        "k_total": len(combos),
        "current": current,
        "status": analysis.status,
        "status_label": analysis.status_label,
        "illustrative_only": analysis.illustrative_only,
        "illustrative_banner": analysis.illustrative_banner,
        "is_synthetic": result.is_synthetic,
        "validation_start": split.validation_start if split is not None else None,
        "validation_end": split.validation_end if split is not None else None,
        "analysis": analysis,
    }

    if not analysis.strategy_allowed:
        return ThresholdGridRun(
            **base,
            strategy_allowed=False,
            blocking_causes=blocking_causes(analysis),
            cells=[],
            k_evaluated=0,
            current_index=None,
            highest_index=None,
            sharpe_se=None,
            expected_max_k=None,
            expected_max_null=None,
            validation_obs=None,
            validation_years=None,
            periods_per_year=None,
            tuning_record=None,
            # Sin rejilla: las notas de procedencia generales, tal cual (H28).
            notes=[BLOCKED_NOTE, *result.notes],
        )

    assert split is not None
    if split.n_validation == 0:
        raise ConfigError(
            "La rejilla de umbrales se calcula solo con la validación (§8.1), y con estos datos "
            "la validación queda vacía: aumenta la fracción de validación o el rango de fechas.",
            code="CONFIGURACION_ANALISIS_INVALIDA",
            details={"campo": "analysis.split.validation", "n_validacion": 0},
        )

    validation_error: str | None = None
    inp: BacktestInput | None = None
    try:
        inp = _validation_input(result)
    except LabError as exc:
        validation_error = exc.message

    cells: list[ThresholdGridCell] = []
    n_failed = 0
    for combo in combos:
        if not combo.consistent:
            cells.append(_omitted(combo, INCONSISTENT_CODE, INCONSISTENT_REASON, current))
            continue
        if inp is None:
            reason = validation_error or "la validación no tiene fechas."
            cells.append(_omitted(combo, SIMULATION_CODE, reason, current))
            n_failed += 1
            continue
        try:
            bt = run_backtest(inp, _cell_strategy(strategy, combo), final.costs)
        except LabError as exc:
            cells.append(_omitted(combo, SIMULATION_CODE, exc.message, current))
            n_failed += 1
            continue
        m = bt.metrics
        cells.append(
            ThresholdGridCell(
                index=combo.index,
                entry_z=combo.entry_z,
                exit_z=combo.exit_z,
                stop_z=combo.stop_z,
                is_current=_is_current(combo, current),
                n_trades=m.n_trades,
                sharpe=m.sharpe,
                net_pnl=m.net_pnl,
                max_drawdown=m.max_drawdown,
                total_costs=m.total_costs,
                insufficient_sample=m.n_trades < MIN_TRADES_FOR_HIGHEST,
            )
        )

    k = sum(1 for c in cells if c.evaluated)
    n_inconsistent = sum(1 for c in cells if c.omitted_code == INCONSISTENT_CODE)
    n_obs = len(inp.prices) if inp is not None else split.n_validation
    assert analysis.calendar is not None
    ppy = periods_per_year(analysis.calendar)
    se = sharpe_standard_error(n_obs, ppy)
    emax = expected_max_normal(k) if k >= 1 else None
    null = emax * se if emax is not None and se is not None else None
    years = n_obs / ppy if ppy > 0 else None
    highest = select_highest(cells, current)
    current_index = next((c.index for c in cells if c.is_current), None)

    notes = [SELECTION_BIAS_NOTE]
    if k >= 1 and se is not None and emax is not None and null is not None and years is not None:
        notes.append(
            GRID_FIGURES_NOTE.format(
                k=format_count(k, "combinación evaluada", "combinaciones evaluadas"),
                se=_num(se),
                years=_num(years, 1),
                emax=_num(emax),
                null=_num(null, 1),
            )
        )
    notes.extend(_provenance(result))
    if n_inconsistent:
        notes.append(
            OMITTED_NOTE.format(
                omitted=(
                    f"{format_int(n_inconsistent)} de las {format_int(len(combos))} "
                    + (
                        "combinaciones se omitió"
                        if n_inconsistent == 1
                        else "combinaciones se omitieron"
                    )
                ),
                evaluated="la evaluada" if k == 1 else f"las {format_int(k)} evaluadas",
            )
        )
    if n_failed:
        notes.append(
            SIMULATION_FAILED_NOTE.format(
                failed=(
                    "1 combinación no se pudo simular"
                    if n_failed == 1
                    else f"{format_int(n_failed)} combinaciones no se pudieron simular"
                )
            )
        )
    if k >= 1 and highest is None:
        notes.append(NO_HIGHEST_NOTE)
    notes.append(NEVER_APPLIED_NOTE)

    return ThresholdGridRun(
        **base,
        strategy_allowed=True,
        blocking_causes=[],
        cells=cells,
        k_evaluated=k,
        current_index=current_index,
        highest_index=highest,
        sharpe_se=se,
        expected_max_k=emax,
        expected_max_null=null,
        validation_obs=n_obs,
        validation_years=years,
        periods_per_year=ppy,
        tuning_record=_template(result, grid, k, current) if k >= 1 else None,
        notes=notes,
        validation_error=validation_error,
    )
