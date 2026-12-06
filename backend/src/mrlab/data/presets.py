"""Pares y universos de ejemplo precargados. NO se asume que ninguno esté cointegrado."""

from __future__ import annotations

from pydantic import BaseModel

from mrlab.data.providers.synthetic import (
    BETA_SHIFT_PRESET,
    PRESET_SEED,
    UNIVERSE_N_OBS,
    UNIVERSE_SIZE,
    UNIVERSE_SYMBOLS,
)


class PresetPair(BaseModel):
    key: str
    provider: str
    symbol_a: str
    symbol_b: str
    title: str
    description: str
    synthetic: bool = False


PRESET_PAIRS: list[PresetPair] = [
    PresetPair(
        key="ko_pep",
        provider="yahoo",
        symbol_a="KO",
        symbol_b="PEP",
        title="Coca-Cola / PepsiCo",
        description="Dos empresas del mismo sector. Ejemplo clásico de manual: compruébalo, no lo asumas.",
    ),
    PresetPair(
        key="spy_gld",
        provider="yahoo",
        symbol_a="SPY",
        symbol_b="GLD",
        title="S&P 500 (SPY) / Oro (GLD)",
        description="Activos de naturaleza económica distinta. Útil para ver un par que probablemente se descarta.",
    ),
    PresetPair(
        key="qqq_btc",
        provider="yahoo",
        symbol_a="QQQ",
        symbol_b="BTC-USD",
        title="Nasdaq 100 (QQQ) / Bitcoin",
        description="Par mixto bolsa + cripto: calendario de bolsa y desfase entre horas de cierre.",
    ),
    PresetPair(
        key="xom_cvx",
        provider="yahoo",
        symbol_a="XOM",
        symbol_b="CVX",
        title="ExxonMobil / Chevron",
        description="Petroleras integradas de EE. UU. Otro candidato habitual que hay que verificar.",
    ),
    PresetPair(
        key="sint_coi",
        provider="synthetic",
        symbol_a="SINT-COI-A",
        symbol_b="SINT-COI-B",
        title="SINTÉTICO — par cointegrado",
        description="Par generado con un spread OU conocido. Sirve para practicar el flujo completo.",
        synthetic=True,
    ),
    PresetPair(
        key="sint_rup",
        provider="synthetic",
        symbol_a=f"{BETA_SHIFT_PRESET}-A",
        symbol_b=f"{BETA_SHIFT_PRESET}-B",
        title="SINTÉTICO — par con cambio de β",
        description=(
            "Par generado cuyo β pasa de 1 a 1,4 en el 75 % de la muestra, dentro de la "
            "validación. Sirve para comparar el β fijo (el spread deriva tras el cambio) con la "
            "recalibración de β y para el avance por ventanas."
        ),
        synthetic=True,
    ),
]


class PresetUniverse(BaseModel):
    """Universo de ejemplo para el ranking: una lista de series de un mismo proveedor."""

    key: str
    provider: str
    symbols: list[str]
    title: str
    description: str
    synthetic: bool = False


_N_OBS_TEXT = f"{UNIVERSE_N_OBS:_}".replace("_", ".")  # «1.500»

#: Universo SINTÉTICO de demostración (H21): funciona sin internet. Ni los símbolos ni los nombres
#: revelan qué pares están cointegrados; la verdad del generador se consulta después del ranking
#: (``mrlab.data.providers.synthetic.synthetic_universe_truth``).
SYNTHETIC_UNIVERSE = PresetUniverse(
    key="sint_uni",
    provider="synthetic",
    symbols=list(UNIVERSE_SYMBOLS),
    title=f"SINTÉTICO — universo de demostración ({UNIVERSE_SIZE} series)",
    description=(
        f"{UNIVERSE_SIZE} series generadas con la semilla {PRESET_SEED} y {_N_OBS_TEXT} sesiones: "
        "unas comparten una tendencia y están cointegradas por construcción, otras solo tienen "
        "rendimientos correlacionados y otras son independientes. Sirve para practicar el "
        "ranking y la corrección por pruebas múltiples sin conexión; qué pares son verdaderos se "
        "consulta después del ranking."
    ),
    synthetic=True,
)

PRESET_UNIVERSES: list[PresetUniverse] = [SYNTHETIC_UNIVERSE]
