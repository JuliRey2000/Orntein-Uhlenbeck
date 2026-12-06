"""Parámetros de estrategia y costes (secciones 7.1 y 9). Valores por defecto de la especificación.

Precisiones de la implementación:
- ``CostParams`` valida rangos razonables con mensajes en español (ConfigError
  ``COSTES_INVALIDOS``, con la ruta del campo, p. ej. ``costs.day_count``, y el
  valor recibido): pb de comisión y slippage en [0, 1.000] (hasta 10 % por
  pierna); tasas anuales de préstamo y financiación en [0, 1] (fracción anual:
  0,03 = 3 %); ``day_count`` en (0, 366] (convenciones habituales: 365 y 360).
  Un ``run_config.json`` editado a mano no puede así producir una división por
  cero ni convertir costes en ingresos. Los ``Field`` llevan las mismas cotas
  (esquema y defensa adicional).
- Recalibración móvil de β (fase 4, decisiones H18, H25 y H10): ``StrategyParams.beta_recalibration``
  (``BetaRecalibration {window = 252, every = 21}`` o ``None``, que es el valor por defecto y el
  β fijo de formación de la fase 3). Rangos: ``window`` entre ``MIN_RECALIBRATION_WINDOW`` (60) y
  ``MAX_RECALIBRATION_WINDOW`` (2.520) observaciones y ``every`` entre 1 y ``window``; fuera de
  rango, ConfigError ``CONFIGURACION_ESTRATEGIA_INVALIDA`` con el campo y el valor recibido. El
  mínimo que depende de los rezagos del análisis (``min_recalibration_window(maxlag)``) lo
  comprueba ``RunConfig``, que tiene los dos. Con ``zscore_mode = "movil"``: ConfigError
  ``RECALIBRACION_CON_Z_MOVIL`` (el z por tramos ya define la escala). Con ``None`` el campo no
  entra en el hash ni en ``run_config.json`` (H10), así que las configuraciones de la fase 3 no
  cambian. Aquí solo están el tipo y la validación: la recalibración la aplica el backtest.
"""

from __future__ import annotations

import math
from typing import Any, Literal, NamedTuple

from pydantic import BaseModel, Field, model_validator

from mrlab.domain.errors import ConfigError

#: Cotas de la ventana de la recalibración de β, en observaciones (sección C.1 del diseño).
MIN_RECALIBRATION_WINDOW = 60
MAX_RECALIBRATION_WINDOW = 2_520


def min_recalibration_window(maxlag: int) -> int:
    """Ventana mínima de la recalibración con ``maxlag`` rezagos: max(60, 2·(rezagos + 2) + 31).

    La MCO de cada tramo estima α y β, y el ADF del residuo usa hasta ``maxlag`` rezagos."""
    return max(MIN_RECALIBRATION_WINDOW, 2 * (maxlag + 2) + 31)


class BetaRecalibration(BaseModel):
    """Recalibración móvil de β en el backtest de validación y prueba (la formación usa siempre
    el β fijo). Cada ``every`` observaciones se vuelven a estimar α, β y el OU del spread con las
    ``window`` observaciones anteriores (sin información futura)."""

    window: int = Field(
        252,
        ge=MIN_RECALIBRATION_WINDOW,
        le=MAX_RECALIBRATION_WINDOW,
        description=(
            "Observaciones de cada estimación (MCO de α y β y ajuste del OU del tramo); por "
            "defecto 252, un año de negociación"
        ),
    )
    every: int = Field(
        21,
        ge=1,
        le=MAX_RECALIBRATION_WINDOW,
        description=(
            "Cada cuántas observaciones se recalibra β (por defecto 21, un mes de negociación); "
            "como máximo la ventana"
        ),
    )

    @model_validator(mode="before")
    @classmethod
    def _check_ranges(cls, data: Any) -> Any:
        """Rangos con mensaje en español (antes de las cotas de ``Field``, que darían inglés)."""
        if not isinstance(data, dict):
            return data
        problems: list[str] = []
        details: dict[str, Any] = {}
        window = data.get("window", 252)
        every = data.get("every", 21)
        window_ok = _is_int(window)
        if window_ok and not MIN_RECALIBRATION_WINDOW <= window <= MAX_RECALIBRATION_WINDOW:
            problems.append(
                "«strategy.beta_recalibration.window» (observaciones de cada estimación) debe "
                f"estar entre {MIN_RECALIBRATION_WINDOW} y {_int(MAX_RECALIBRATION_WINDOW)}; "
                f"recibido: {_int(window)}"
            )
            details["window"] = window
            window_ok = False
        if _is_int(every):
            high = window if window_ok else MAX_RECALIBRATION_WINDOW
            if not 1 <= every <= high:
                where = "la ventana" if window_ok else _int(MAX_RECALIBRATION_WINDOW)
                problems.append(
                    "«strategy.beta_recalibration.every» (cada cuántas observaciones se "
                    f"recalibra β) debe estar entre 1 y {where} ({_int(high)}); recibido: "
                    f"{_int(every)}"
                )
                details["every"] = every
        if problems:
            raise ConfigError(
                "Recalibración de β no válida: " + "; ".join(problems) + ".",
                code="CONFIGURACION_ESTRATEGIA_INVALIDA",
                details={"campo": "strategy.beta_recalibration", **details},
            )
        return data


def _is_int(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _int(value: int) -> str:
    """Entero para un mensaje: separador de miles con punto (2.520)."""
    return f"{value:,}".replace(",", ".")


class StrategyParams(BaseModel):
    entry_z: float = Field(2.0, gt=0, description="Entrada cuando |z| supera este umbral")
    exit_z: float = Field(0.5, ge=0, description="Salida normal al volver a este nivel")
    stop_z: float = Field(3.5, gt=0, description="Stop-loss en z")
    stop_loss_pct: float = Field(
        0.05, gt=0, le=1, description="Stop monetario: fracción del capital asignado al par"
    )
    max_holding_mult: float = Field(3.0, gt=0, description="Tiempo máximo = mult × vida media")
    max_holding_min: int = Field(5, ge=1, description="Mínimo del tiempo máximo, en observaciones")
    max_holding_override: int | None = Field(
        None, ge=1, description="Fija el tiempo máximo (ignora la vida media)"
    )
    cooldown_bars: int = Field(5, ge=0, description="Enfriamiento tras un stop, en observaciones")
    rearm: bool = Field(
        True, description="Tras stop o tiempo máximo, exigir que z vuelva dentro de ±entrada"
    )
    initial_capital: float = Field(10_000.0, gt=0)
    gross_exposure_target: float = Field(
        1.0, gt=0, description="Exposición bruta objetivo / capital"
    )
    max_leverage: float = Field(2.0, gt=0, description="Exposición bruta máxima / capital")
    allow_short: bool = True
    integer_units: bool = Field(False, description="Redondear cantidades a enteros (hacia cero)")
    zscore_mode: Literal["fijo", "movil"] = "fijo"
    rolling_window: int = Field(63, ge=5)
    #: Valor por defecto None, fijo (decisión H10): con None no entra en el hash ni en el JSON.
    beta_recalibration: BetaRecalibration | None = Field(
        None,
        description=(
            "Recalibración móvil de β en validación y prueba (ventana y frecuencia, en "
            "observaciones). Null = β fijo de formación (por defecto). Incompatible con el z "
            "móvil"
        ),
    )

    @model_validator(mode="after")
    def _check_thresholds(self) -> StrategyParams:
        if not (self.exit_z < self.entry_z < self.stop_z):
            raise ConfigError(
                "Los umbrales deben cumplir salida < entrada < stop "
                f"(ahora: salida={self.exit_z}, entrada={self.entry_z}, stop={self.stop_z}).",
                code="UMBRALES_INCONSISTENTES",
            )
        return self

    @model_validator(mode="after")
    def _check_recalibration(self) -> StrategyParams:
        if self.beta_recalibration is not None and self.zscore_mode == "movil":
            raise ConfigError(
                "La recalibración de β no se puede combinar con el z móvil: con β recalibrado, "
                "cada tramo tiene su propio OU y el z por tramos ya define la escala. Usa el z "
                "fijo («zscore_mode» = «fijo») o desactiva la recalibración.",
                code="RECALIBRACION_CON_Z_MOVIL",
                details={"campo": "strategy.beta_recalibration", "zscore_mode": "movil"},
            )
        return self

    def max_holding_bars(self, half_life: float | None) -> int:
        """3 × vida media redondeado, mínimo 5 (o el valor fijado por el usuario)."""
        if self.max_holding_override is not None:
            return self.max_holding_override
        if half_life is None:
            return self.max_holding_min
        return max(self.max_holding_min, int(round(self.max_holding_mult * half_life)))


MAX_COST_BPS = 1_000.0  # 10 % del nocional por pierna
MAX_ANNUAL_RATE = 1.0  # 100 % anual
MAX_DAY_COUNT = 366


class _Range(NamedTuple):
    low: float
    low_included: bool
    high: float
    label: str
    unit: str


_BPS = "puntos básicos"
_COST_RANGES: dict[str, _Range] = {
    "commission_bps": _Range(0.0, True, MAX_COST_BPS, "comisión por pierna", _BPS),
    "slippage_bps_equity": _Range(0.0, True, MAX_COST_BPS, "slippage en acciones y ETF", _BPS),
    "slippage_bps_crypto": _Range(0.0, True, MAX_COST_BPS, "slippage en cripto", _BPS),
    "borrow_rate_annual": _Range(
        0.0, True, MAX_ANNUAL_RATE, "tasa anual de préstamo de cortos", "fracción: 0,03 = 3 %"
    ),
    "financing_rate_annual": _Range(
        0.0, True, MAX_ANNUAL_RATE, "tasa anual de financiación", "fracción: 0,05 = 5 %"
    ),
    "day_count": _Range(0.0, False, MAX_DAY_COUNT, "base de días para devengos", "días"),
}


def _num(x: float) -> str:
    """Número para un mensaje: coma decimal, sin ceros sobrantes."""
    if not math.isfinite(x):
        return str(x)
    return format(x, ".10g").replace(".", ",")


class CostParams(BaseModel):
    # Las cotas de ``Field`` repiten las de ``_COST_RANGES`` (esquema y defensa adicional).
    commission_bps: float = Field(
        5.0, ge=0, le=MAX_COST_BPS, description="Comisión por pierna, pb del nocional operado"
    )
    slippage_bps_equity: float = Field(
        5.0, ge=0, le=MAX_COST_BPS, description="Slippage por pierna, pb (acciones y ETF)"
    )
    slippage_bps_crypto: float = Field(
        10.0, ge=0, le=MAX_COST_BPS, description="Slippage por pierna, pb (cripto)"
    )
    borrow_rate_annual: float = Field(
        0.03, ge=0, le=MAX_ANNUAL_RATE, description="Préstamo de cortos, anual sobre el corto"
    )
    financing_rate_annual: float = Field(
        0.05, ge=0, le=MAX_ANNUAL_RATE, description="Financiación del exceso sobre 1×, anual"
    )
    day_count: int = Field(
        365, gt=0, le=MAX_DAY_COUNT, description="Base de días naturales para devengos (C2: 365)"
    )

    @model_validator(mode="before")
    @classmethod
    def _check_ranges(cls, data: Any) -> Any:
        """Rangos con mensaje en español (antes de las cotas de ``Field``, que darían inglés)."""
        if not isinstance(data, dict):
            return data
        for name, (low, low_included, high, label, unit) in _COST_RANGES.items():
            value = data.get(name)
            if isinstance(value, bool) or not isinstance(value, int | float):
                continue  # ausente o de otro tipo: lo valida pydantic
            x = float(value)
            above_low = x >= low if low_included else x > low
            if math.isfinite(x) and above_low and x <= high:
                continue
            bound = "mayor o igual que" if low_included else "mayor que"
            message = (
                f"Costes: «costs.{name}» ({label}) debe ser {bound} {_num(low)} y como máximo "
                f"{_num(high)} ({unit}); recibido: {_num(x)}."
            )
            if name.endswith("_rate_annual") and 1 < x <= 100:
                message += f" Si quisiste escribir {_num(x)} %, usa {_num(x / 100)}."
            if name == "day_count":
                message += " Las convenciones habituales son 365 y 360."
            raise ConfigError(
                message,
                code="COSTES_INVALIDOS",
                details={"campo": f"costs.{name}", "valor": x, "minimo": low, "maximo": high},
            )
        return data
