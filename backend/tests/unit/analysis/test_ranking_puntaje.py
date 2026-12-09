"""Puntaje R1 del ranking (decisión H5): componentes puros, pesos, orden y validación de la
petición (A.1)."""

from __future__ import annotations

import math

import pytest
from ranking_support import universe_request

from mrlab.analysis.pair_pipeline import AnalysisConfig, FdrFamily
from mrlab.analysis.ranking import (
    COMPONENT_KEYS,
    DEFAULT_WEIGHTS,
    MAX_UNIVERSE_SERIES,
    ScoreComponent,
    ScoreWeights,
    UniverseCutDates,
    UniverseRankConfig,
    UniverseSeries,
    combined_score,
    cost_in_spread_units,
    min_universe_dates,
    ranking_hash,
    score_calidad_ou,
    score_cointegracion,
    score_costes,
    score_estabilidad,
    score_validacion,
    score_vida_media,
)
from mrlab.backtest.split import SplitConfig
from mrlab.domain.errors import ConfigError
from mrlab.domain.models import DataOrigin, SpreadType
from mrlab.reporting.run_config import SeriesRef
from mrlab.stats.cointegration import Direction
from mrlab.strategy.params import BetaRecalibration, CostParams, StrategyParams

# --------------------------------------------------------------------------- componentes


@pytest.mark.parametrize(
    ("p", "expected"),
    [(0.0, 1.0), (0.05, 0.5), (0.025, 0.75), (0.10, 0.0), (0.5, 0.0), (1.0, 0.0)],
)
def test_cointegracion_lineal_en_el_p_ajustado(p: float, expected: float) -> None:
    comp = score_cointegracion(p, m=176)
    assert comp.value == pytest.approx(expected, abs=1e-12)
    assert comp.inputs["p_ajustado"] == p and comp.inputs["m"] == 176
    assert "m = 176" in comp.note


def test_estabilidad_casos_limite() -> None:
    assert score_estabilidad(0.25, False).value == pytest.approx(0.75)
    assert score_estabilidad(0.0, False).value == 1.0
    assert score_estabilidad(1.0, False).value == 0.0
    cambio = score_estabilidad(0.0, True)
    assert cambio.value == 0.0 and "signo" in cambio.note
    sin_ventanas = score_estabilidad(None, False)
    assert sin_ventanas.value == 0.0 and "sin ventanas evaluables" in sin_ventanas.note


def test_estabilidad_porcentaje_con_un_decimal() -> None:
    """B7 (revisión de la fase 4, ronda 2): «27,27272727 %» → «27,3 %»."""
    assert score_estabilidad(3 / 11, False).note == (
        "27,3 % de ventanas fallidas: 1 − 0,273 = 0,727."
    )
    assert score_estabilidad(0.25, False).note.startswith("25 % de ventanas fallidas")
    assert score_estabilidad(0.0, False).note.startswith("0 % de ventanas fallidas")


@pytest.mark.parametrize(
    ("h", "expected"),
    [
        (5.0, 1.0),
        (20.0, 1.0),
        (63.0, 1.0),
        (3.0, 0.5),
        (1.0, 0.0),
        (0.5, 0.0),
        (94.5, 0.5),
        (126.0, 0.0),
        (200.0, 0.0),
    ],
)
def test_vida_media_tramos(h: float, expected: float) -> None:
    comp = score_vida_media(h, "día de negociación")
    assert comp.value == pytest.approx(expected, abs=1e-12)
    assert "día de negociación" in comp.note


def test_vida_media_sin_ou_valido() -> None:
    for h in (None, math.nan, math.inf):
        comp = score_vida_media(h, None)
        assert comp.value == 0.0 and "OU no válido" in comp.note


def test_calidad_ou_dos_mitades() -> None:
    assert score_calidad_ou(0.05, 0.0).value == pytest.approx(1.0)
    assert score_calidad_ou(0.9, 0.0).value == pytest.approx(1.0)
    assert score_calidad_ou(0.025, 0.5).value == pytest.approx(0.5)
    assert score_calidad_ou(0.0, 2.0).value == 0.0
    sin_cv = score_calidad_ou(0.05, None)
    assert sin_cv.value == pytest.approx(0.5)
    assert "menos de 2 ventanas" in sin_cv.note
    sin_lb = score_calidad_ou(None, 0.2)
    assert sin_lb.value == pytest.approx(0.4) and "Ljung–Box" in sin_lb.note
    propia = score_calidad_ou(0.05, None, cv_note="CV de λ no calculable")
    assert "CV de λ no calculable" in propia.note


def test_coste_en_unidades_del_spread_logaritmico() -> None:
    # β = 1, c = s = 5 pb: 2·[(0,0005 + 0,0005) + 1·(0,0005 + 0,0005)] = 0,004.
    c = cost_in_spread_units(
        beta=1.0,
        spread_type=SpreadType.LOG,
        commission_bps=5,
        slippage_y_bps=5,
        slippage_x_bps=5,
    )
    assert c == pytest.approx(0.004, abs=1e-15)
    # El signo de β no importa (se compra o se vende |β| unidades).
    assert cost_in_spread_units(
        beta=-1.0, spread_type=SpreadType.LOG, commission_bps=5, slippage_y_bps=5, slippage_x_bps=5
    ) == pytest.approx(c)
    # Slippage de cripto en la pierna x (10 pb): 2·[0,001 + 0,5·0,0015] = 0,0035.
    cripto = cost_in_spread_units(
        beta=0.5,
        spread_type=SpreadType.LOG,
        commission_bps=5,
        slippage_y_bps=5,
        slippage_x_bps=10,
    )
    assert cripto == pytest.approx(0.0035, abs=1e-15)


def test_coste_en_unidades_del_spread_en_precios() -> None:
    # P_y = 100, P_x = 50, β = 2: 2·[0,001·100 + 2·0,001·50] = 0,4.
    c = cost_in_spread_units(
        beta=2.0,
        spread_type=SpreadType.PRICE,
        commission_bps=5,
        slippage_y_bps=5,
        slippage_x_bps=5,
        price_y=100.0,
        price_x=50.0,
    )
    assert c == pytest.approx(0.4, abs=1e-12)
    with pytest.raises(ValueError):
        cost_in_spread_units(
            beta=2.0, spread_type=SpreadType.PRICE, commission_bps=5, slippage_y_bps=5,
            slippage_x_bps=5,
        )  # fmt: skip


@pytest.mark.parametrize(
    ("sigma_eq", "ratio", "score"), [(0.03, 0.0889, 0.91), (0.005, 0.533, 0.47)]
)
def test_costes_ejemplos_del_diseno(sigma_eq: float, ratio: float, score: float) -> None:
    """Ejemplos de H5: β = 1, c = s = 5 pb, Δz = 1,5 → s = 0,91 con σ_eq = 3 % y 0,47 con
    σ_eq = 0,5 %."""
    cost = cost_in_spread_units(
        beta=1.0, spread_type=SpreadType.LOG, commission_bps=5, slippage_y_bps=5, slippage_x_bps=5
    )
    comp, got = score_costes(cost, entry_z=2.0, exit_z=0.5, sigma_eq=sigma_eq)
    assert got == pytest.approx(ratio, abs=5e-4)
    assert comp.value == pytest.approx(score, abs=5e-3)
    assert "Sin préstamo ni financiación" in comp.note


def test_costes_sin_sigma_valido() -> None:
    for sigma in (None, 0.0, -1.0, math.nan):
        comp, ratio = score_costes(0.004, entry_z=2.0, exit_z=0.5, sigma_eq=sigma)
        assert comp.value == 0.0 and ratio is None
    comp, _ = score_costes(10.0, entry_z=2.0, exit_z=0.5, sigma_eq=0.01)
    assert comp.value == 0.0  # coste mayor que la banda: recortado a 0


def test_validacion_sharpe_y_operaciones() -> None:
    assert score_validacion(1.0, 12).value == pytest.approx(0.5)
    assert score_validacion(1.0, 9).value == pytest.approx(0.25)
    assert "× ½ con 9 operaciones" in score_validacion(1.0, 9).note
    assert score_validacion(3.0, 30).value == 1.0
    assert score_validacion(-1.0, 30).value == 0.0


def test_validacion_sin_sharpe_y_simulacion_imposible() -> None:
    sin_ops = score_validacion(None, 0)
    assert sin_ops.value == 0.0 and "sin operaciones en validación" in sin_ops.note
    plana = score_validacion(None, 3)
    assert plana.value == 0.0 and "sin variación del capital en validación" in plana.note
    fallo = score_validacion(None, None, failure="El motor no pudo simular.")
    assert fallo.value == 0.0
    assert fallo.note == "la validación no se pudo simular: El motor no pudo simular."
    assert "sin operaciones" not in fallo.note


# --------------------------------------------------------------------------- pesos y puntaje


def test_pesos_por_defecto() -> None:
    w = ScoreWeights()
    assert w.as_dict() == DEFAULT_WEIGHTS
    assert list(w.as_dict()) == list(COMPONENT_KEYS)
    assert sum(w.as_dict().values()) == pytest.approx(1.0, abs=1e-12)


@pytest.mark.parametrize(
    "pesos",
    [
        {"cointegracion": 0.30},  # suman 1,05
        {"cointegracion": 0.35, "estabilidad": -0.10},
        {"cointegracion": math.nan},
        {"validacion": math.inf},
        {
            "cointegracion": 1,
            "estabilidad": 1,
            "vida_media": 1,
            "calidad_ou": 1,
            "costes": 1,
            "validacion": 1,
        },  # suman 6: no se normalizan
    ],
)
def test_pesos_invalidos(pesos: dict[str, float]) -> None:
    with pytest.raises(ConfigError) as err:
        ScoreWeights(**pesos)
    assert err.value.code == "PESOS_INVALIDOS"
    assert "Pesos del puntaje no válidos" in err.value.message


def test_pesos_dentro_de_la_tolerancia() -> None:
    w = ScoreWeights(cointegracion=0.25 + 5e-10)
    assert w.cointegracion == 0.25 + 5e-10  # no se normalizan


def test_puntaje_es_la_suma_ponderada() -> None:
    values = dict(zip(COMPONENT_KEYS, (0.9, 0.5, 1.0, 0.7, 0.3, 0.2), strict=True))
    comps = {k: ScoreComponent(value=v, inputs={}, note="") for k, v in values.items()}
    expected = sum(DEFAULT_WEIGHTS[k] * values[k] for k in COMPONENT_KEYS)
    assert combined_score(comps, ScoreWeights()) == pytest.approx(expected, abs=1e-15)
    solo = ScoreWeights(
        cointegracion=1, estabilidad=0, vida_media=0, calidad_ou=0, costes=0, validacion=0
    )
    assert combined_score(comps, solo) == 0.9


# --------------------------------------------------------------------------- petición


SYMBOLS = ["KO", "PEP", "XOM"]


def _codigo(**kwargs) -> tuple[str, str]:
    with pytest.raises(ConfigError) as err:
        universe_request(**kwargs)
    return err.value.code, err.value.message


def test_peticion_de_2_a_30_series() -> None:
    assert _codigo(symbols=["KO"])[0] == "UNIVERSO_INSUFICIENTE"
    symbols = [f"S{i:02d}" for i in range(MAX_UNIVERSE_SERIES + 1)]
    assert _codigo(symbols=symbols)[0] == "UNIVERSO_DEMASIADO_GRANDE"
    assert len(universe_request([f"S{i:02d}" for i in range(MAX_UNIVERSE_SERIES)]).series) == 30


def test_peticion_con_series_repetidas() -> None:
    code, message = _codigo(symbols=["KO", "PEP", "ko"])
    assert code == "UNIVERSO_DUPLICADO" and "«KO»" in message


def test_peticion_con_familia_fijada() -> None:
    family = FdrFamily(ranking_hash="a" * 64, pvalues=(0.01, 0.02, 0.5, 0.6))
    code, message = _codigo(symbols=SYMBOLS, analysis=AnalysisConfig(fdr_family=family))
    assert code == "CONFIGURACION_ANALISIS_INVALIDA" and "fdr_family" in message


def test_peticion_con_direccion_fijada() -> None:
    code, message = _codigo(symbols=SYMBOLS, analysis=AnalysisConfig(direction=Direction.A_ON_B))
    assert code == "CONFIGURACION_ANALISIS_INVALIDA"
    assert message == (
        "En el ranking la dirección se elige en cada par por el menor p sin ajustar; deja la "
        "dirección en automática."
    )


def test_peticion_sin_validacion() -> None:
    split = SplitConfig(train=0.8, validation=0.0, test=0.2)
    code, message = _codigo(symbols=SYMBOLS, analysis=AnalysisConfig(split=split))
    assert code == "CONFIGURACION_ANALISIS_INVALIDA"
    # Sin «(R1)»: el alumno no tiene la especificación (cierre de la fase 4, H80 y H85).
    assert message == (
        "El ranking puntúa la validación: elige una división con validación mayor que 0."
    )


def test_peticion_con_recalibracion() -> None:
    ok = universe_request(
        SYMBOLS, strategy=StrategyParams(beta_recalibration=BetaRecalibration(window=252))
    )
    assert ok.strategy.beta_recalibration is not None
    code, message = _codigo(
        symbols=SYMBOLS,
        analysis=AnalysisConfig(maxlag=20),
        strategy=StrategyParams(beta_recalibration=BetaRecalibration(window=60)),
    )
    assert code == "CONFIGURACION_ESTRATEGIA_INVALIDA" and "al menos 75" in message


def test_minimo_de_fechas_comunes() -> None:
    assert min_universe_dates(500, 0.6) == 834
    assert min_universe_dates(500, 0.7) == 715


# --------------------------------------------------------------------------- hash


def _config(symbols: list[str], **updates) -> UniverseRankConfig:
    series = [
        UniverseSeries(
            ref=SeriesRef(provider="test", symbol=s, snapshot_id=f"snap-{s}", start="2016-01-04")
        )
        for s in symbols
    ]
    from datetime import date

    cut = UniverseCutDates(
        universe_start=date(2016, 1, 4),
        train_end=date(2018, 4, 20),
        validation_end=date(2019, 1, 25),
        universe_end=date(2019, 11, 1),
    )
    base = {
        "series": series,
        "analysis": AnalysisConfig(),
        "strategy": StrategyParams(),
        "costs": CostParams(),
        "weights": ScoreWeights(),
        "cut_dates": cut,
        "data_origin": DataOrigin.HISTORICAL,
    }
    return UniverseRankConfig(**{**base, **updates})


def test_hash_del_ranking_fuera_de_la_identidad() -> None:
    base = ranking_hash(_config(SYMBOLS))
    assert len(base) == 64
    assert ranking_hash(_config(SYMBOLS, code_version="otra", ranking_hash="f" * 64)) == base
    other_weights = ScoreWeights(cointegracion=0.30, validacion=0.10)
    assert ranking_hash(_config(SYMBOLS, weights=other_weights)) != base
    assert ranking_hash(_config(SYMBOLS, costs=CostParams(commission_bps=1))) != base
    assert ranking_hash(_config(["KO", "PEP"])) != base
    assert ranking_hash(_config(list(reversed(SYMBOLS)))) == base  # el orden no importa
