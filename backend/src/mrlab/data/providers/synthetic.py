"""Proveedor SINTÉTICO: pares generados con semilla fija. Siempre etiquetados.

CONTRATO:
- ``generate_pair(params)`` → (serie A, serie B), días hábiles lunes–viernes
  (``pd.bdate_range``, sin festivos) desde ``params.start``, ``n_obs`` puntos.
  RNG: ``np.random.default_rng(params.seed)``. Precios = exp(log-precio).
  Escenarios:
  * COINTEGRATED: log B = log(b_start_price) + paseo aleatorio (drift b_drift,
    vol b_vol); X = OU exacto (``mrlab.model.ou.simulate_ou_exact``) con
    (ou_lambda, ou_mu, ou_sigma, x0 o μ); log A = α + β·log B + X.
  * COINTEGRATED_LOW_CORRELATION: igual pero con un OU rápido cuyo cambio
    diario domina al de B (valores por defecto del escenario: b_vol=0.01,
    ou_sigma=0.03, λ=0.5) → rendimientos poco correlacionados (≈ 0,35) pero
    cointegrados, y ambas series compatibles con I(1).
  * CORRELATED_NOT_COINTEGRATED: dos paseos aleatorios con incrementos
    correlacionados ``rho`` → alta correlación, sin cointegración.
  * INDEPENDENT: dos paseos aleatorios independientes (se ignora ``rho``).
  * BETA_SHIFT (fase 4, H21): como COINTEGRATED (mismas extracciones del RNG: con
    los mismos parámetros, hasta el cambio coincide con él), pero desde la sesión
    s = ⌊shift_fraction·n⌋ (índice desde 0) β pasa a ``beta_after`` y α a
    α′ = α + (β − β′)·log B_{s−1}, para que el precio de A no salte. Por defecto
    β 1 → 1,4 en el 75 % de la muestra (dentro de la validación de 60/20/20) con
    λ = 0,1 y σ = 0,004. ``beta_after`` y ``shift_fraction`` solo valen en este
    escenario y se omiten del volcado (y del hash del símbolo) cuando son nulos:
    los parámetros y los símbolos de la fase 3 no cambian.
  Los valores por defecto específicos de cada escenario solo se aplican a los
  campos que el usuario no fijó explícitamente (usar ``model_fields_set``).
  Parámetros fuera de rango → ConfigError en español.
- Metadatos: origin=SINTETICO, price_type=SYNTHETIC, currency "USD",
  asset_class=EQUITY (calendario y costes de acciones), provider "synthetic",
  nombre que empiece por "SINTÉTICO — ", ``retrieved_at=None``,
  ``source_note`` con escenario, parámetros y semilla, y ``SeriesMeta.seed`` con
  la semilla (para registrarla en ``run_config.json``).
- Símbolos deterministas: presets fijos ("SINT-COI-A"/"SINT-COI-B",
  "SINT-CNC-A"/"SINT-CNC-B" correlado no cointegrado, "SINT-CBC-A"/"SINT-CBC-B"
  cointegrado baja correlación, "SINT-IND-A"/"SINT-IND-B" independientes; todos
  con semilla 7) y pares de usuario "SINT-U<hash8>-A/B" donde hash8 son los 8
  primeros hex del sha256 del JSON canónico de los parámetros EFECTIVOS (con los
  valores por defecto del escenario ya aplicados). Fase 4: "SINT-RUP-A/B" (cambio
  de β, semilla 7) en ``PHASE4_PRESET_SYMBOLS``, aparte de ``PRESET_SYMBOLS`` para
  que las referencias SHA-256 de la fase 3 sigan cubriendo exactamente lo mismo.
- Universo SINT-UNI (fase 4, H21): 14 series "SINT-UNI-01" … "SINT-UNI-14" con
  semilla 7, 1.500 sesiones desde 2018-01-01. log-precio = ln 50 + carga·tendencia
  del grupo + OU idiosincrático exacto (``simulate_ou_exact``), con los grupos de
  ``UNIVERSE_GROUPS`` (G1, G2, G3, LENTO, CNC e IND). El número de cada serie sale
  de una permutación fija con la semilla, así que ni el símbolo, ni el nombre
  («SINTÉTICO — universo de demostración, serie 07») ni la nota revelan el grupo.
  ``generate_universe(seed)`` genera el universo una vez por semilla (caché en
  memoria) y ``synthetic_universe_truth(seed)`` devuelve la verdad del generador:
  grupos, cargas y los 8 pares cointegrados de 91 con λ, α y β reales (función
  pura, sin estado).
- ``SyntheticProvider.register(params)`` → (símbolo A, símbolo B) en un
  registro en memoria (los presets siempre existen). ``get_history`` genera la
  serie completa y recorta [start, end] inclusive (la serie no depende del
  rango pedido). Símbolo desconocido o rango sin datos →
  ProviderError(code="SIMBOLO_SIN_DATOS"). Los símbolos no distinguen mayúsculas.
- ``search``: subcadena sobre presets, universo y registrados (consulta vacía → todos).
"""

from __future__ import annotations

import hashlib
import json
import math
import re
from dataclasses import dataclass
from datetime import date
from enum import StrEnum
from functools import lru_cache
from typing import Literal

import numpy as np
import pandas as pd
from pydantic import BaseModel, ConfigDict, Field, model_validator

from mrlab.data.calendar import to_date_index
from mrlab.data.providers.base import check_interval
from mrlab.domain.errors import ConfigError, ProviderError
from mrlab.domain.models import (
    AssetClass,
    AssetInfo,
    DataOrigin,
    PriceSeries,
    PriceType,
    SeriesMeta,
    coverage_of,
)
from mrlab.model.ou import simulate_ou_exact

SYNTHETIC_NAME_PREFIX = "SINTÉTICO — "
SYNTHETIC_NOTE = "Datos SINTÉTICOS generados por el laboratorio: no son precios históricos."
PRESET_SEED = 7
MAX_OBS = 20_000


class SyntheticScenario(StrEnum):
    COINTEGRATED = "cointegrado"
    COINTEGRATED_LOW_CORRELATION = "cointegrado_baja_correlacion"
    CORRELATED_NOT_COINTEGRATED = "correlado_no_cointegrado"
    INDEPENDENT = "independientes"
    BETA_SHIFT = "cambio_beta"


def _is_none(value: object) -> bool:
    return value is None


class SyntheticPairParams(BaseModel):
    scenario: SyntheticScenario = SyntheticScenario.COINTEGRATED
    n_obs: int = 1500
    start: date = date(2018, 1, 1)
    seed: int = 7
    alpha: float = 0.0
    beta: float = 1.0
    ou_lambda: float = 0.1
    ou_mu: float = 0.0
    ou_sigma: float = 0.01
    x0: float | None = None
    b_drift: float = 0.0002
    b_vol: float = 0.01
    a_drift: float = 0.0002  # solo escenarios no cointegrados
    a_vol: float = 0.01  # solo escenarios no cointegrados
    rho: float = 0.9
    b_start_price: float = 100.0
    a_start_price: float = 100.0  # solo escenarios no cointegrados
    # Solo escenario «cambio de β» (fase 4). Nulos en los demás: se omiten del volcado, así que
    # los parámetros y los símbolos «SINT-U…» de la fase 3 no cambian.
    beta_after: float | None = Field(None, exclude_if=_is_none)  # β′ desde el cambio
    shift_fraction: float | None = Field(None, exclude_if=_is_none)  # cambio en ⌊f·n⌋


PRESET_SYMBOLS: dict[str, tuple[SyntheticScenario, str]] = {
    "SINT-COI": (SyntheticScenario.COINTEGRATED, "Par cointegrado"),
    "SINT-CBC": (
        SyntheticScenario.COINTEGRATED_LOW_CORRELATION,
        "Cointegrado con baja correlación",
    ),
    "SINT-CNC": (
        SyntheticScenario.CORRELATED_NOT_COINTEGRATED,
        "Correlacionado pero no cointegrado",
    ),
    "SINT-IND": (SyntheticScenario.INDEPENDENT, "Paseos aleatorios independientes"),
}

#: Presets de pares de la fase 4. Van aparte de ``PRESET_SYMBOLS`` (los de la fase 3), que
#: recorren las referencias SHA-256 de ``tests/referencias_fase3.py``.
PHASE4_PRESET_SYMBOLS: dict[str, tuple[SyntheticScenario, str]] = {
    "SINT-RUP": (SyntheticScenario.BETA_SHIFT, "Par con cambio de β"),
}

#: Todos los presets de pares (fase 3 y fase 4), en este orden.
ALL_PRESET_SYMBOLS: dict[str, tuple[SyntheticScenario, str]] = {
    **PRESET_SYMBOLS,
    **PHASE4_PRESET_SYMBOLS,
}

SCENARIO_LABELS: dict[SyntheticScenario, str] = {
    scenario: label for scenario, label in ALL_PRESET_SYMBOLS.values()
}

#: Valores por defecto propios de cada escenario. Los de «cointegrado con baja
#: correlación» se eligieron para que, con la semilla del preset, ambas series sean
#: «compatibles con I(1)» (ADF + KPSS, decisión E2), haya cointegración clara y la
#: correlación de los log-rendimientos en formación quede por debajo de 0,5:
#: corr(r_A, r_B) = b_vol / sqrt(b_vol² + 2·σ_eq²·(1 − e^{−λ})) ≈ 0,35, con
#: σ_eq = σ/sqrt(2λ) = 3 % y vida media ln 2/λ ≈ 1,4 días. Con un OU lento y muy
#: grande frente al paseo de B (λ = 0,1, σ = 0,015, b_vol = 0,004) la serie A
#: parecía estacionaria en niveles y el par salía «⚠️ Supuestos dudosos».
SCENARIO_DEFAULTS: dict[SyntheticScenario, dict[str, float]] = {
    SyntheticScenario.COINTEGRATED_LOW_CORRELATION: {
        "b_vol": 0.01,
        "ou_sigma": 0.03,
        "ou_lambda": 0.5,
    },
    # Cambio de β (H21): de β = 1 a 1,4 en el 75 % de la muestra, que con 60/20/20 cae dentro
    # de la validación (sesión 1.126 de 1.500), con el OU del grupo G2 del universo SINT-UNI
    # (λ = 0,1; σ = 0,004): pequeño frente a la volatilidad de B (0,01), así que una ventana de
    # 252 sesiones posterior al cambio estima β′ con un error de pocas centésimas (medido con la
    # semilla 7: como mucho 0,043; con el σ = 0,01 del par cointegrado llegaba a 0,108).
    SyntheticScenario.BETA_SHIFT: {
        "ou_lambda": 0.1,
        "ou_sigma": 0.004,
        "beta_after": 1.4,
        "shift_fraction": 0.75,
    },
}

_COINTEGRATED = (SyntheticScenario.COINTEGRATED, SyntheticScenario.COINTEGRATED_LOW_CORRELATION)
#: Escenarios con relación log A = α + β·log B + X (X un OU exacto).
_OU_SCENARIOS = (*_COINTEGRATED, SyntheticScenario.BETA_SHIFT)
_SHIFT_FIELDS = ("beta_after", "shift_fraction")


def effective_params(params: SyntheticPairParams) -> SyntheticPairParams:
    """Aplica los valores por defecto del escenario a los campos que el usuario no fijó."""
    defaults = SCENARIO_DEFAULTS.get(params.scenario, {})
    update = {k: v for k, v in defaults.items() if k not in params.model_fields_set}
    return params.model_copy(update=update) if update else params


def params_hash(params: SyntheticPairParams) -> str:
    """sha256 del JSON canónico de los parámetros efectivos."""
    payload = json.dumps(
        effective_params(params).model_dump(mode="json"), sort_keys=True, separators=(",", ":")
    )
    return hashlib.sha256(payload.encode()).hexdigest()


def preset_params(prefix: str) -> SyntheticPairParams:
    scenario, _ = ALL_PRESET_SYMBOLS[prefix]
    return SyntheticPairParams(scenario=scenario, seed=PRESET_SEED)


def shift_index(params: SyntheticPairParams) -> int:
    """Primera sesión (índice desde 0) con β′ en el escenario «cambio de β»: ⌊f·n⌋."""
    p = effective_params(params)
    if p.scenario != SyntheticScenario.BETA_SHIFT or p.shift_fraction is None:
        raise ConfigError(
            "Solo el escenario «cambio de β» tiene una sesión de cambio.",
            code="PARAMETROS_SINTETICOS_INVALIDOS",
            details={"escenario": p.scenario.value},
        )
    return math.floor(p.shift_fraction * p.n_obs)


def user_prefix(params: SyntheticPairParams) -> str:
    return f"SINT-U{params_hash(params)[:8].upper()}"


def _check(p: SyntheticPairParams) -> None:
    problems: list[str] = []
    if not 2 <= p.n_obs <= MAX_OBS:
        problems.append(f"el número de observaciones debe estar entre 2 y {MAX_OBS}")
    if p.b_vol < 0 or p.a_vol < 0:
        problems.append("las volatilidades no pueden ser negativas")
    if p.b_start_price <= 0 or p.a_start_price <= 0:
        problems.append("los precios iniciales deben ser positivos")
    if p.scenario == SyntheticScenario.CORRELATED_NOT_COINTEGRATED and not -1 <= p.rho <= 1:
        problems.append("la correlación ρ debe estar entre −1 y 1")
    if p.scenario in _OU_SCENARIOS and (p.ou_lambda <= 0 or p.ou_sigma <= 0):
        problems.append("λ y σ del OU deben ser positivos")
    values = [v for v in p.model_dump().values() if isinstance(v, float)]
    if not all(math.isfinite(v) for v in values):
        problems.append("todos los parámetros deben ser números finitos")
    if p.scenario == SyntheticScenario.BETA_SHIFT:
        fraction = p.shift_fraction
        if fraction is None or p.beta_after is None:
            problems.append("el escenario «cambio de β» necesita β′ y la fracción del cambio")
        elif not (math.isfinite(fraction) and 0 < fraction < 1):
            problems.append("la fracción de la muestra en la que cambia β debe estar entre 0 y 1")
        elif not 1 <= math.floor(fraction * p.n_obs) <= p.n_obs - 1:
            problems.append("el cambio de β debe caer entre la segunda y la última sesión")
    elif any(getattr(p, name) is not None for name in _SHIFT_FIELDS):
        problems.append("β′ y la fracción del cambio solo se usan en el escenario «cambio de β»")
    if problems:
        raise ConfigError(
            "Parámetros del generador sintético no válidos: " + "; ".join(problems) + ".",
            code="PARAMETROS_SINTETICOS_INVALIDOS",
            details={"params": p.model_dump(mode="json")},
        )


def _random_walk(start_price: float, drift: float, vol: float, shocks: np.ndarray) -> np.ndarray:
    """Log-precio: arranca exactamente en log(start_price); ``shocks`` tiene n − 1 normales."""
    steps = drift + vol * shocks
    return math.log(start_price) + np.concatenate([[0.0], np.cumsum(steps)])


def _log_prices(p: SyntheticPairParams) -> tuple[np.ndarray, np.ndarray]:
    rng = np.random.default_rng(p.seed)
    n = p.n_obs
    if p.scenario in _OU_SCENARIOS:
        log_b = _random_walk(p.b_start_price, p.b_drift, p.b_vol, rng.standard_normal(n - 1))
        ou_seed = int(rng.integers(0, 2**63 - 1))
        x0 = p.ou_mu if p.x0 is None else p.x0
        x = simulate_ou_exact(p.ou_lambda, p.ou_mu, p.ou_sigma, x0, n_steps=n - 1, seed=ou_seed)[0]
        log_a = p.alpha + p.beta * log_b + x
        if p.scenario == SyntheticScenario.BETA_SHIFT:
            # Desde s rige α′ + β′·log B con α′ = α + (β − β′)·log B_{s−1}: sin salto de precio.
            s = shift_index(p)
            beta_after = p.beta if p.beta_after is None else p.beta_after
            log_a[s:] += (beta_after - p.beta) * (log_b[s:] - log_b[s - 1])
        return log_a, log_b
    rho = p.rho if p.scenario == SyntheticScenario.CORRELATED_NOT_COINTEGRATED else 0.0
    z_b = rng.standard_normal(n - 1)
    z_other = rng.standard_normal(n - 1)
    z_a = rho * z_b + math.sqrt(1.0 - rho * rho) * z_other
    log_b = _random_walk(p.b_start_price, p.b_drift, p.b_vol, z_b)
    log_a = _random_walk(p.a_start_price, p.a_drift, p.a_vol, z_a)
    return log_a, log_b


def _num(x: float) -> str:
    """Número en formato español para la nota de la fuente: «0,1», «1.500», «0,0002».

    Solo es presentación: la nota no forma parte de la identidad ni del hash de la instantánea
    (``mrlab.data.cache._identity_of``) ni de run_config.json.
    """
    if x == 0:
        return "0"
    text = format(x, ".10g")
    if "e" in text:
        mantissa, exponent = format(x, ".6g").split("e")
        return f"{mantissa.replace('.', ',')} × 10^{int(exponent)}"
    whole, _, frac = text.partition(".")
    sign = "-" if whole.startswith("-") else ""
    grouped = f"{abs(int(whole)):,}".replace(",", ".")
    return f"{sign}{grouped},{frac}" if frac else f"{sign}{grouped}"


def _num4(x: float) -> str:
    """Valor derivado con 4 decimales y coma decimal (p. ej. α′ = «-1,8462»)."""
    return f"{x:.4f}".replace(".", ",")


@dataclass(frozen=True)
class _BetaShift:
    """Cambio de β ya generado: sesión (índice desde 0), sus fechas, β′ y α′ resultante."""

    index: int
    when: date
    previous: date
    fraction: float
    beta_after: float
    alpha_after: float


def _beta_shift(p: SyntheticPairParams, log_b: np.ndarray, dates: pd.DatetimeIndex) -> _BetaShift:
    s = shift_index(p)
    beta_after = float(p.beta if p.beta_after is None else p.beta_after)
    return _BetaShift(
        index=s,
        when=dates[s].date(),
        previous=dates[s - 1].date(),
        fraction=float(p.shift_fraction or 0.0),
        beta_after=beta_after,
        alpha_after=float(p.alpha + (p.beta - beta_after) * log_b[s - 1]),
    )


def _source_note(p: SyntheticPairParams, shift: _BetaShift | None = None) -> str:
    """Nota legible con TODOS los parámetros efectivos (decisión G106), p. ej.
    «… proceso OU exacto (λ = 0,1; μ = 0; σ = 0,01; X₀ = 0) …»."""
    label = SCENARIO_LABELS[p.scenario]
    head = (
        f"SINTÉTICO — escenario «{label}», semilla {p.seed}; {_num(p.n_obs)} sesiones desde el "
        f"{p.start.isoformat()}."
    )
    if shift is not None:  # solo el escenario «cambio de β»
        x0 = p.ou_mu if p.x0 is None else p.x0
        model = (
            f"log A = α + β · log B + X, con α = {_num(p.alpha)} y β = {_num(p.beta)} hasta el "
            f"{shift.previous.isoformat()}. Desde la sesión {_num(shift.index + 1)} "
            f"({shift.when.isoformat()}, el {_num(round(100.0 * shift.fraction, 6))} % de la "
            f"muestra) β pasa a β′ = {_num(shift.beta_after)} y α a α′ = α + (β − β′) · log B "
            "del día "
            f"anterior = {_num4(shift.alpha_after)}, para que el precio de A no salte. X es un "
            f"proceso OU exacto (λ = {_num(p.ou_lambda)}; μ = {_num(p.ou_mu)}; "
            f"σ = {_num(p.ou_sigma)}; X₀ = {_num(x0)}). log B es un paseo aleatorio (precio "
            f"inicial {_num(p.b_start_price)}; deriva {_num(p.b_drift)}; volatilidad "
            f"{_num(p.b_vol)})."
        )
    elif p.scenario in _COINTEGRATED:
        x0 = p.ou_mu if p.x0 is None else p.x0
        model = (
            f"log A = α + β · log B + X, con α = {_num(p.alpha)}; β = {_num(p.beta)} y X un "
            f"proceso OU exacto (λ = {_num(p.ou_lambda)}; μ = {_num(p.ou_mu)}; "
            f"σ = {_num(p.ou_sigma)}; X₀ = {_num(x0)}). log B es un paseo aleatorio (precio "
            f"inicial {_num(p.b_start_price)}; deriva {_num(p.b_drift)}; volatilidad "
            f"{_num(p.b_vol)})."
        )
    else:
        rho = p.rho if p.scenario == SyntheticScenario.CORRELATED_NOT_COINTEGRATED else 0.0
        model = (
            f"Dos paseos aleatorios en log-precio con incrementos de correlación ρ = {_num(rho)} "
            f"(A: precio inicial {_num(p.a_start_price)}; deriva {_num(p.a_drift)}; volatilidad "
            f"{_num(p.a_vol)}. B: precio inicial {_num(p.b_start_price)}; deriva "
            f"{_num(p.b_drift)}; volatilidad {_num(p.b_vol)})."
        )
    return f"{head} {model}"


def _asset(symbol: str, leg: str, label: str) -> AssetInfo:
    return AssetInfo(
        symbol=symbol,
        name=f"{SYNTHETIC_NAME_PREFIX}{label}, serie {leg}",
        asset_class=AssetClass.EQUITY,
        currency="USD",
        provider="synthetic",
        origin=DataOrigin.SYNTHETIC,
        executable=True,
        notes=(SYNTHETIC_NOTE,),
    )


def _label(prefix: str, params: SyntheticPairParams) -> str:
    if prefix in ALL_PRESET_SYMBOLS:
        return ALL_PRESET_SYMBOLS[prefix][1]
    return f"{SCENARIO_LABELS[params.scenario]} (usuario {prefix.removeprefix('SINT-U')})"


def generate_pair(
    params: SyntheticPairParams, symbol_prefix: str | None = None
) -> tuple[PriceSeries, PriceSeries]:
    p = effective_params(params)
    _check(p)
    prefix = symbol_prefix or user_prefix(p)
    log_a, log_b = _log_prices(p)
    index = to_date_index(pd.bdate_range(start=p.start, periods=p.n_obs))
    shift = _beta_shift(p, log_b, index) if p.scenario == SyntheticScenario.BETA_SHIFT else None
    note = _source_note(p, shift)
    label = _label(prefix, p)

    def build(leg: str, log_price: np.ndarray) -> PriceSeries:
        data = pd.DataFrame({"close": np.exp(log_price)}, index=index)
        cov_start, cov_end, n_obs = coverage_of(data)
        meta = SeriesMeta(
            asset=_asset(f"{prefix}-{leg}", leg, label),
            price_type=PriceType.SYNTHETIC,
            retrieved_at=None,
            coverage_start=cov_start,
            coverage_end=cov_end,
            n_obs=n_obs,
            source_note=note,
            seed=p.seed,
        )
        return PriceSeries(meta=meta, data=data)

    return build("A", log_a), build("B", log_b)


# --------------------------------------------------------------------------- cambio de β (SINT-RUP)

#: Preset del par con cambio de β (H21): recalibración de β y avance por ventanas.
BETA_SHIFT_PRESET = "SINT-RUP"


class BetaShiftTruth(BaseModel):
    """Verdad del generador de un par «cambio de β»: log A = α + β·log B + X antes del cambio
    y α′ + β′·log B + X desde la sesión del cambio (X, el mismo OU en todo el periodo)."""

    model_config = ConfigDict(frozen=True)

    symbol_a: str
    symbol_b: str
    seed: int
    beta_before: float
    beta_after: float
    alpha_before: float
    alpha_after: float  # α + (β − β′)·log B del día anterior al cambio (sin salto de precio)
    shift_fraction: float
    shift_index: int  # primera sesión con β′ (índice desde 0 en la serie completa)
    shift_date: date
    ou_lambda: float
    half_life: float  # ln 2 / λ, en sesiones
    ou_sigma: float


def beta_shift_truth(
    params: SyntheticPairParams | None = None, symbol_prefix: str | None = None
) -> BetaShiftTruth:
    """β, α y fecha reales del cambio. Sin argumentos, los del preset SINT-RUP (semilla 7)."""
    if params is None:
        params, symbol_prefix = preset_params(BETA_SHIFT_PRESET), BETA_SHIFT_PRESET
    p = effective_params(params)
    _check(p)
    if p.scenario != SyntheticScenario.BETA_SHIFT:
        shift_index(p)  # ConfigError en español: solo «cambio de β» tiene cambio
    prefix = symbol_prefix or user_prefix(p)
    _, log_b = _log_prices(p)
    dates = to_date_index(pd.bdate_range(start=p.start, periods=p.n_obs))
    shift = _beta_shift(p, log_b, dates)
    return BetaShiftTruth(
        symbol_a=f"{prefix}-A",
        symbol_b=f"{prefix}-B",
        seed=p.seed,
        beta_before=p.beta,
        beta_after=shift.beta_after,
        alpha_before=p.alpha,
        alpha_after=shift.alpha_after,
        shift_fraction=shift.fraction,
        shift_index=shift.index,
        shift_date=shift.when,
        ou_lambda=p.ou_lambda,
        half_life=math.log(2.0) / p.ou_lambda,
        ou_sigma=p.ou_sigma,
    )


# --------------------------------------------------------------------------- universo SINT-UNI

UNIVERSE_PREFIX = "SINT-UNI"
UNIVERSE_N_OBS = 1500
UNIVERSE_START = date(2018, 1, 1)
UNIVERSE_START_PRICE = 50.0
#: Deriva y volatilidad diarias de las tendencias de grupo y de los paseos (CNC e IND).
UNIVERSE_DRIFT = 0.0002
UNIVERSE_VOL = 0.01
#: Correlación de los rendimientos del grupo CNC (correlacionados sin cointegración).
UNIVERSE_RHO = 0.9
UNIVERSE_LABEL = "universo de demostración"
_MAX_SEED = 2**63 - 1

GroupKind = Literal["cointegrado", "correlado", "independiente"]


class UniverseGroupSpec(BaseModel):
    """Grupo del universo SINT-UNI (tabla de la sección E del diseño de la fase 4)."""

    model_config = ConfigDict(frozen=True)

    key: str
    kind: GroupKind
    n_series: int
    ou_lambda: float | None = None  # solo grupos cointegrados
    ou_sigma: float | None = None
    loadings: tuple[float, ...] | None = None  # carga de cada serie sobre la tendencia común
    lesson: str  # qué enseña (se muestra con la verdad, después del ranking)

    @model_validator(mode="after")
    def _complete(self) -> UniverseGroupSpec:
        """Un grupo cointegrado lleva λ, σ y una carga por serie; los demás, ninguno."""
        params = (self.ou_lambda, self.ou_sigma, self.loadings)
        if self.kind == "cointegrado":
            ok = all(v is not None for v in params) and len(self.loadings or ()) == self.n_series
        else:
            ok = all(v is None for v in params)
        if not ok:
            raise ValueError(f"grupo {self.key} del universo sintético mal definido")
        return self


#: Los seis grupos, en el orden de generación (H21). La σ del OU es pequeña frente a la
#: volatilidad de la tendencia (0,01) para evitar la distorsión de tamaño de la trampa T2.
UNIVERSE_GROUPS: tuple[UniverseGroupSpec, ...] = (
    UniverseGroupSpec(
        key="G1",
        kind="cointegrado",
        n_series=3,
        ou_lambda=0.05,
        ou_sigma=0.003,
        loadings=(1.0, 0.8, 1.2),
        lesson=(
            "Cointegrados de verdad (vida media de 13,9 sesiones) que pueden salir «inestables» "
            "o sin evidencia suficiente: con ventanas de 252 sesiones la prueba tiene poca "
            "potencia."
        ),
    ),
    UniverseGroupSpec(
        key="G2",
        kind="cointegrado",
        n_series=3,
        ou_lambda=0.10,
        ou_sigma=0.004,
        loadings=(1.0, 1.5, 0.7),
        lesson=(
            "Cointegrados de verdad con vida media de 6,9 sesiones: los pares con evidencia y "
            "OU válido que se esperan en la tabla principal."
        ),
    ),
    UniverseGroupSpec(
        key="G3",
        kind="cointegrado",
        n_series=2,
        ou_lambda=0.25,
        ou_sigma=0.0015,
        loadings=(1.0, 1.1),
        lesson=(
            "Cointegrados de verdad con vida media de 2,8 sesiones (menos de 5) y σ_eq pequeño: "
            "el puntaje los penaliza por la vida media y por los costes."
        ),
    ),
    UniverseGroupSpec(
        key="LENTO",
        kind="cointegrado",
        n_series=2,
        ou_lambda=0.004,
        ou_sigma=0.002,
        loadings=(1.0, 0.9),
        lesson=(
            "Cointegrados de verdad con una vida media de unas 173 sesiones: con 900 "
            "observaciones de formación no suele haber evidencia suficiente."
        ),
    ),
    UniverseGroupSpec(
        key="CNC",
        kind="correlado",
        n_series=2,
        lesson=(
            "Rendimientos con correlación 0,9 y sin cointegración: una correlación alta no es "
            "evidencia de una relación de largo plazo."
        ),
    ),
    UniverseGroupSpec(
        key="IND",
        kind="independiente",
        n_series=2,
        lesson=(
            "Paseos aleatorios independientes: un par con evidencia entre ellos sería un falso "
            "descubrimiento."
        ),
    ),
)

UNIVERSE_SIZE = sum(group.n_series for group in UNIVERSE_GROUPS)


def universe_symbol(number: int) -> str:
    """Símbolo de la serie ``number`` (1…14): «SINT-UNI-07»."""
    return f"{UNIVERSE_PREFIX}-{number:02d}"


def universe_name(number: int) -> str:
    """Nombre neutro: «SINTÉTICO — universo de demostración, serie 07» (no revela el grupo)."""
    return f"{SYNTHETIC_NAME_PREFIX}{UNIVERSE_LABEL}, serie {number:02d}"


UNIVERSE_SYMBOLS: tuple[str, ...] = tuple(universe_symbol(k) for k in range(1, UNIVERSE_SIZE + 1))

_UNIVERSE_SYMBOL = re.compile(rf"{UNIVERSE_PREFIX}-(\d{{2}})")


def universe_number(symbol: str) -> int | None:
    """Número (1…14) de un símbolo «SINT-UNI-NN» (sin distinguir mayúsculas), o None."""
    match = _UNIVERSE_SYMBOL.fullmatch((symbol or "").strip().upper())
    if match is None:
        return None
    number = int(match.group(1))
    return number if 1 <= number <= UNIVERSE_SIZE else None


@dataclass(frozen=True)
class _UniverseDraw:
    """Universo generado con una semilla. Las tuplas van por número de serie (posición 0 =
    «SINT-UNI-01»); los arreglos son de solo lectura."""

    seed: int
    dates: pd.DatetimeIndex
    groups: tuple[str, ...]
    loadings: tuple[float | None, ...]
    log_prices: tuple[np.ndarray, ...]
    ou: tuple[np.ndarray | None, ...]  # OU idiosincrático (grupos cointegrados)
    trends: dict[str, np.ndarray]  # tendencia común de cada grupo cointegrado (arranca en 0)


def _check_seed(seed: int) -> None:
    if isinstance(seed, bool) or not isinstance(seed, int) or not 0 <= seed <= _MAX_SEED:
        raise ConfigError(
            "La semilla del universo sintético debe ser un número entero entre 0 y 2^63 − 1.",
            code="PARAMETROS_SINTETICOS_INVALIDOS",
            details={"semilla": repr(seed)},
        )


def _readonly(values: np.ndarray) -> np.ndarray:
    values.setflags(write=False)
    return values


@lru_cache(maxsize=32)
def _universe_draw(seed: int) -> _UniverseDraw:
    """Genera el universo una sola vez por semilla.

    Orden de las extracciones de ``default_rng(seed)``: por grupo, en el orden de
    ``UNIVERSE_GROUPS``, la tendencia (n − 1 normales) y la semilla del OU de cada serie
    (cointegrados); las normales comunes y propias de CNC; las de cada paseo de IND; y al final
    la permutación que asigna los números (hueco de generación k → número perm[k] + 1).
    """
    rng = np.random.default_rng(seed)
    n = UNIVERSE_N_OBS
    base = math.log(UNIVERSE_START_PRICE)
    slots: list[tuple[str, float | None, np.ndarray, np.ndarray | None]] = []
    trends: dict[str, np.ndarray] = {}
    for group in UNIVERSE_GROUPS:
        if group.kind == "cointegrado":  # λ, σ y cargas comprobados en UniverseGroupSpec
            lam, sigma = float(group.ou_lambda or 0.0), float(group.ou_sigma or 0.0)
            trend = _random_walk(1.0, UNIVERSE_DRIFT, UNIVERSE_VOL, rng.standard_normal(n - 1))
            trends[group.key] = _readonly(trend)
            for loading in group.loadings or ():
                ou_seed = int(rng.integers(0, _MAX_SEED))
                x = simulate_ou_exact(lam, 0.0, sigma, 0.0, n_steps=n - 1, seed=ou_seed)[0]
                slots.append((group.key, loading, base + loading * trend + x, _readonly(x)))
        elif group.kind == "correlado":
            common = rng.standard_normal(n - 1)
            for k in range(group.n_series):
                shocks = common
                if k > 0:
                    own = rng.standard_normal(n - 1)
                    shocks = UNIVERSE_RHO * common + math.sqrt(1.0 - UNIVERSE_RHO**2) * own
                walk = _random_walk(UNIVERSE_START_PRICE, UNIVERSE_DRIFT, UNIVERSE_VOL, shocks)
                slots.append((group.key, None, walk, None))
        else:
            for _ in range(group.n_series):
                shocks = rng.standard_normal(n - 1)
                walk = _random_walk(UNIVERSE_START_PRICE, UNIVERSE_DRIFT, UNIVERSE_VOL, shocks)
                slots.append((group.key, None, walk, None))
    numbers = [int(k) for k in rng.permutation(len(slots))]
    by_number = [slots[numbers.index(position)] for position in range(len(slots))]
    return _UniverseDraw(
        seed=seed,
        dates=to_date_index(pd.bdate_range(start=UNIVERSE_START, periods=n)),
        groups=tuple(g for g, _, _, _ in by_number),
        loadings=tuple(c for _, c, _, _ in by_number),
        log_prices=tuple(_readonly(lp) for _, _, lp, _ in by_number),
        ou=tuple(x for _, _, _, x in by_number),
        trends=trends,
    )


def _universe_asset(number: int) -> AssetInfo:
    return AssetInfo(
        symbol=universe_symbol(number),
        name=universe_name(number),
        asset_class=AssetClass.EQUITY,
        currency="USD",
        provider="synthetic",
        origin=DataOrigin.SYNTHETIC,
        executable=True,
        notes=(SYNTHETIC_NOTE,),
    )


def _universe_note(seed: int, number: int) -> str:
    """Nota de la fuente. Es igual para las 14 series salvo el número: no revela el grupo."""
    return (
        f"SINTÉTICO — {UNIVERSE_LABEL} de {UNIVERSE_SIZE} series, semilla {seed}; "
        f"{_num(UNIVERSE_N_OBS)} sesiones desde el {UNIVERSE_START.isoformat()}. Serie "
        f"{number:02d} de {UNIVERSE_SIZE}. Cada log-precio es ln {_num(UNIVERSE_START_PRICE)} + "
        "carga · tendencia + X: las series de un mismo grupo comparten una tendencia (paseo "
        f"aleatorio con deriva {_num(UNIVERSE_DRIFT)} y volatilidad {_num(UNIVERSE_VOL)}) y "
        "cada una tiene su propio proceso OU exacto X; hay además dos paseos con rendimientos "
        f"correlacionados (ρ = {_num(UNIVERSE_RHO)}) y dos paseos independientes. El número de "
        "la serie no revela su grupo: la verdad del generador (qué pares están cointegrados, "
        "con λ y β reales) se consulta aparte, después del ranking."
    )


def _universe_series(draw: _UniverseDraw, number: int) -> PriceSeries:
    data = pd.DataFrame({"close": np.exp(draw.log_prices[number - 1])}, index=draw.dates)
    cov_start, cov_end, n_obs = coverage_of(data)
    meta = SeriesMeta(
        asset=_universe_asset(number),
        price_type=PriceType.SYNTHETIC,
        retrieved_at=None,
        coverage_start=cov_start,
        coverage_end=cov_end,
        n_obs=n_obs,
        source_note=_universe_note(draw.seed, number),
        seed=draw.seed,
    )
    return PriceSeries(meta=meta, data=data)


def generate_universe(seed: int = PRESET_SEED) -> list[PriceSeries]:
    """Las 14 series del universo, de «SINT-UNI-01» a «SINT-UNI-14».

    Con la semilla 7 son las que sirve el proveedor (y la caché, con su ``snapshot_id``). Con
    otra semilla (Monte Carlo de la FDP) llevan los mismos símbolos y su semilla en
    ``SeriesMeta.seed`` y la nota, pero el proveedor no las sirve.
    """
    _check_seed(seed)
    draw = _universe_draw(seed)
    return [_universe_series(draw, k) for k in range(1, UNIVERSE_SIZE + 1)]


class UniverseSeriesTruth(BaseModel):
    """Verdad del generador sobre una serie del universo."""

    model_config = ConfigDict(frozen=True)

    symbol: str
    number: int
    name: str
    group: str
    kind: GroupKind
    loading: float | None  # carga sobre la tendencia del grupo (solo grupos cointegrados)


class UniverseGroupTruth(BaseModel):
    """Verdad del generador sobre un grupo: sus series (por número) y sus parámetros."""

    model_config = ConfigDict(frozen=True)

    key: str
    kind: GroupKind
    symbols: tuple[str, ...]
    loadings: tuple[float, ...] | None  # alineadas con ``symbols``
    ou_lambda: float | None
    half_life: float | None  # ln 2 / λ, en sesiones
    ou_sigma: float | None
    lesson: str


class UniverseTruePair(BaseModel):
    """Par cointegrado por construcción (mismo grupo cointegrado). A es la serie de número menor.

    log A = α + β·log B + S, con S = X_A − β·X_B: un OU exacto con la λ del grupo y
    σ_eq = σ/√(2λ)·√(1 + β²). Igual en la otra dirección con β = c_B/c_A.
    """

    model_config = ConfigDict(frozen=True)

    symbol_a: str
    symbol_b: str
    group: str
    ou_lambda: float
    half_life: float
    beta_a_on_b: float  # c_A / c_B
    alpha_a_on_b: float  # ln 50 · (1 − β)
    sigma_eq_a_on_b: float
    beta_b_on_a: float
    alpha_b_on_a: float
    sigma_eq_b_on_a: float


class SyntheticUniverseTruth(BaseModel):
    """Verdad del generador del universo SINT-UNI (H21): se muestra solo tras el ranking."""

    model_config = ConfigDict(frozen=True)

    seed: int
    prefix: str
    start: date
    end: date
    n_obs: int
    n_series: int
    n_pairs: int
    series: tuple[UniverseSeriesTruth, ...]  # por número
    groups: tuple[UniverseGroupTruth, ...]  # en el orden de ``UNIVERSE_GROUPS``
    true_pairs: tuple[UniverseTruePair, ...]  # ordenados por (A, B)
    note: str

    def true_pair(self, symbol_a: str, symbol_b: str) -> UniverseTruePair | None:
        """El par verdadero formado por las dos series (en cualquier orden), o None."""
        wanted = {symbol_a.strip().upper(), symbol_b.strip().upper()}
        for pair in self.true_pairs:
            if {pair.symbol_a, pair.symbol_b} == wanted:
                return pair
        return None


def _true_pair(
    spec: UniverseGroupSpec, a: UniverseSeriesTruth, b: UniverseSeriesTruth
) -> UniverseTruePair:
    """Par de un grupo cointegrado (λ, σ y cargas comprobados en ``UniverseGroupSpec``)."""
    lam, sigma = float(spec.ou_lambda or 0.0), float(spec.ou_sigma or 0.0)
    sigma_eq = sigma / math.sqrt(2.0 * lam)
    base = math.log(UNIVERSE_START_PRICE)
    load_a, load_b = float(a.loading or 0.0), float(b.loading or 0.0)
    beta_ab, beta_ba = load_a / load_b, load_b / load_a
    return UniverseTruePair(
        symbol_a=a.symbol,
        symbol_b=b.symbol,
        group=spec.key,
        ou_lambda=lam,
        half_life=math.log(2.0) / lam,
        beta_a_on_b=beta_ab,
        alpha_a_on_b=base * (1.0 - beta_ab),
        sigma_eq_a_on_b=sigma_eq * math.sqrt(1.0 + beta_ab**2),
        beta_b_on_a=beta_ba,
        alpha_b_on_a=base * (1.0 - beta_ba),
        sigma_eq_b_on_a=sigma_eq * math.sqrt(1.0 + beta_ba**2),
    )


def synthetic_universe_truth(seed: int = PRESET_SEED) -> SyntheticUniverseTruth:
    """Verdad del generador (función pura): grupos, cargas y pares cointegrados con λ y β reales.

    La usa ``GET /api/universe/synthetic``; la interfaz la muestra solo después del ranking.
    """
    _check_seed(seed)
    draw = _universe_draw(seed)
    specs = {spec.key: spec for spec in UNIVERSE_GROUPS}
    series = tuple(
        UniverseSeriesTruth(
            symbol=universe_symbol(k),
            number=k,
            name=universe_name(k),
            group=draw.groups[k - 1],
            kind=specs[draw.groups[k - 1]].kind,
            loading=draw.loadings[k - 1],
        )
        for k in range(1, UNIVERSE_SIZE + 1)
    )
    groups: list[UniverseGroupTruth] = []
    pairs: list[UniverseTruePair] = []
    for spec in UNIVERSE_GROUPS:
        members = [s for s in series if s.group == spec.key]
        cointegrated = spec.kind == "cointegrado"
        groups.append(
            UniverseGroupTruth(
                key=spec.key,
                kind=spec.kind,
                symbols=tuple(s.symbol for s in members),
                loadings=tuple(float(s.loading or 0.0) for s in members) if cointegrated else None,
                ou_lambda=spec.ou_lambda,
                half_life=math.log(2.0) / spec.ou_lambda if spec.ou_lambda else None,
                ou_sigma=spec.ou_sigma,
                lesson=spec.lesson,
            )
        )
        if cointegrated:
            for i, a in enumerate(members):
                for b in members[i + 1 :]:
                    pairs.append(_true_pair(spec, a, b))
    pairs.sort(key=lambda pair: (pair.symbol_a, pair.symbol_b))
    n_pairs = UNIVERSE_SIZE * (UNIVERSE_SIZE - 1) // 2
    note = (
        f"Verdad del generador del universo SINTÉTICO (semilla {seed}): {len(pairs)} de los "
        f"{n_pairs} pares están cointegrados por construcción (las series de un mismo grupo G1, "
        f"G2, G3 o LENTO) y los otros {n_pairs - len(pairs)} no lo están. Un par verdadero puede "
        "quedarse sin evidencia (poca potencia o vida media larga), y un par falso con evidencia "
        "es un falso descubrimiento: la corrección por pruebas múltiples busca limitar su "
        "proporción esperada (FDR), no los elimina, y con pares que comparten series BH por sí "
        "sola no lo garantiza. Los datos son SINTÉTICOS: no son precios históricos."
    )
    return SyntheticUniverseTruth(
        seed=seed,
        prefix=UNIVERSE_PREFIX,
        start=draw.dates[0].date(),
        end=draw.dates[-1].date(),
        n_obs=len(draw.dates),
        n_series=UNIVERSE_SIZE,
        n_pairs=n_pairs,
        series=series,
        groups=tuple(groups),
        true_pairs=tuple(pairs),
        note=note,
    )


def _split_symbol(symbol: str) -> tuple[str, str]:
    sym = (symbol or "").strip().upper()
    if sym.endswith(("-A", "-B")):
        return sym[:-2], sym[-1]
    return sym, ""


class SyntheticProvider:
    name = "synthetic"
    description = "Datos SINTÉTICOS generados con semilla fija (no son históricos)."

    def __init__(self) -> None:
        self._registry: dict[str, SyntheticPairParams] = {}

    def register(self, params: SyntheticPairParams) -> tuple[str, str]:
        p = effective_params(params)
        _check(p)
        prefix = user_prefix(p)
        self._registry[prefix] = p
        return f"{prefix}-A", f"{prefix}-B"

    def search(self, query: str) -> list[AssetInfo]:
        """Presets de pares, universo SINT-UNI y pares registrados, en ese orden."""
        q = query.strip().lower()
        presets = {prefix: preset_params(prefix) for prefix in ALL_PRESET_SYMBOLS}
        candidates = [
            _asset(f"{prefix}-{leg}", leg, _label(prefix, params))
            for prefix, params in presets.items()
            for leg in ("A", "B")
        ]
        candidates += [_universe_asset(k) for k in range(1, UNIVERSE_SIZE + 1)]
        candidates += [
            _asset(f"{prefix}-{leg}", leg, _label(prefix, params))
            for prefix, params in self._registry.items()
            for leg in ("A", "B")
        ]
        return [
            asset
            for asset in candidates
            if not q or q in asset.symbol.lower() or q in asset.name.lower()
        ]

    def get_history(self, symbol: str, start: date, end: date, interval: str = "1d") -> PriceSeries:
        check_interval(interval)
        series = self._full_series(symbol)
        idx = series.data.index
        data = series.data[(idx >= pd.Timestamp(start)) & (idx <= pd.Timestamp(end))]
        if data.empty:
            raise ProviderError(
                f"La serie sintética «{series.symbol}» no tiene datos entre {start.isoformat()} y "
                f"{end.isoformat()}: cubre de {series.meta.coverage_start} a "
                f"{series.meta.coverage_end}.",
                code="SIMBOLO_SIN_DATOS",
                details={"symbol": series.symbol},
            )
        cov_start, cov_end, n_obs = coverage_of(data)
        return series.with_data(data).with_meta(
            requested_start=start,
            requested_end=end,
            coverage_start=cov_start,
            coverage_end=cov_end,
            n_obs=n_obs,
        )

    def get_metadata(self, symbol: str) -> AssetInfo:
        number = universe_number(symbol)
        if number is not None:
            return _universe_asset(number)
        prefix, leg = self._resolve(symbol)
        return _asset(f"{prefix}-{leg}", leg, _label(prefix, self._pairs()[prefix]))

    # ------------------------------------------------------------------ internos

    def _pairs(self) -> dict[str, SyntheticPairParams]:
        presets = {prefix: preset_params(prefix) for prefix in ALL_PRESET_SYMBOLS}
        return {**presets, **self._registry}

    def _full_series(self, symbol: str) -> PriceSeries:
        """Serie completa (sin recortar): una del universo (semilla 7) o una pierna de un par."""
        number = universe_number(symbol)
        if number is not None:
            return _universe_series(_universe_draw(PRESET_SEED), number)
        prefix, leg = self._resolve(symbol)
        series_a, series_b = generate_pair(self._pairs()[prefix], symbol_prefix=prefix)
        return series_a if leg == "A" else series_b

    def _resolve(self, symbol: str) -> tuple[str, str]:
        prefix, leg = _split_symbol(symbol)
        if not leg or prefix not in self._pairs():
            available = ", ".join(f"{p}-A/B" for p in self._pairs())
            raise ProviderError(
                f"No existe la serie sintética «{symbol}». Disponibles: {available}; y las "
                f"{UNIVERSE_SIZE} series del universo de demostración, de {UNIVERSE_SYMBOLS[0]} a "
                f"{UNIVERSE_SYMBOLS[-1]}. Los pares generados con parámetros propios hay que "
                "registrarlos de nuevo tras reiniciar.",
                code="SIMBOLO_SIN_DATOS",
                details={"symbol": symbol},
            )
        return prefix, leg
