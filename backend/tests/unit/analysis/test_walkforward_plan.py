"""Plan de ventanas, configuración y métricas del agregado del avance por ventanas (sección B)."""

from __future__ import annotations

import inspect
import math

import numpy as np
import pandas as pd
import pytest

from mrlab.analysis.pair_pipeline import AnalysisConfig
from mrlab.analysis.walkforward import (
    WF_ESTIMATION_OBS,
    WF_EVALUATION_OBS,
    WF_STEP,
    aggregate_metrics,
    check_walkforward_config,
    run_walkforward,
    window_plan,
)
from mrlab.backtest.metrics import INSUFFICIENT_SAMPLE_WARNING
from mrlab.domain.errors import ConfigError
from mrlab.reporting.run_config import PairSpec, RunConfig, SeriesRef
from mrlab.strategy.params import BetaRecalibration, StrategyParams


def _config(**updates) -> RunConfig:
    pair = PairSpec(
        a=SeriesRef(provider="test", symbol="AAA", start="2010-01-01", end="2020-12-31"),
        b=SeriesRef(provider="test", symbol="BBB", start="2010-01-01", end="2020-12-31"),
    )
    return RunConfig(pair=pair, **updates)


# --------------------------------------------------------------------------- ventanas exactas


def test_constantes_del_avance_son_fijas():
    """E = 504, V = 126 y el paso es V (§8.3, decisión H13)."""
    assert (WF_ESTIMATION_OBS, WF_EVALUATION_OBS, WF_STEP) == (504, 126, 126)


@pytest.mark.parametrize(
    ("n", "ventanas", "sin_usar"), [(1200, 5, 66), (2320, 14, 52), (630, 1, 0)]
)
def test_numero_de_ventanas_y_observaciones_sin_usar(n, ventanas, sin_usar):
    """n = 1.200 → 5 ventanas y r = 66; n = 2.320 → 14 y r = 52; n = 630 → 1."""
    plan = window_plan(n)
    assert plan.n_windows == ventanas
    assert plan.n_unused == sin_usar
    assert len(plan.windows) == ventanas


def test_629_observaciones_no_alcanzan_para_una_ventana():
    """n = 629 < 504 + 126 → VENTANAS_INSUFICIENTES con el texto del diseño."""
    with pytest.raises(ConfigError) as info:
        window_plan(629)
    assert info.value.code == "VENTANAS_INSUFICIENTES"
    assert (
        "hay 629 observaciones en formación + validación; el avance necesita al menos "
        "504 + 126 = 630" in info.value.message
    )


@pytest.mark.parametrize("n", [630, 631, 755, 756, 1200, 2320, 3001])
def test_ventanas_ancladas_al_final_sin_solapes(n):
    """Cada estimación tiene 504 fechas y cada evaluación 126; paso 126, tramos contiguos sin
    solapes, la estimación termina justo antes de su evaluación y la última evaluación termina
    en el final del rango."""
    plan = window_plan(n)
    r = plan.n_unused
    assert r == (n - 504) % 126
    for i, w in enumerate(plan.windows):
        e0, e1 = w.estimation
        v0, v1 = w.evaluation
        assert w.k == i + 1
        assert e1 - e0 == 504
        assert v1 - v0 == 126
        assert e1 == v0  # la evaluación empieza justo después de la estimación
        assert e0 == r + i * 126
        if i > 0:
            previous = plan.windows[i - 1]
            assert v0 == previous.evaluation[1]  # contiguos, sin solapes ni huecos
            assert e0 - previous.estimation[0] == 126  # paso
    assert plan.windows[0].estimation[0] == r
    assert plan.windows[-1].evaluation[1] == n


def test_el_avance_no_admite_tamanos_de_ventana():
    """E y V no se reciben: ni ``run_walkforward`` ni la configuración tienen parámetros para
    ellos (la petición de la API con ``extra="forbid"`` es de WP8c)."""
    params = list(inspect.signature(run_walkforward).parameters)
    assert params == ["config", "data", "studies", "report"]
    fields = set(RunConfig.model_fields) | set(AnalysisConfig.model_fields)
    assert not {"E", "V", "estimation_obs", "evaluation_obs", "step"} & fields


# --------------------------------------------------------------------------- configuración


@pytest.mark.parametrize("field", ["min_train_obs", "stability_window"])
def test_parametros_mayores_que_504_se_rechazan(field):
    """``min_train_obs`` o ``stability_window`` = 505 → CONFIGURACION_ANALISIS_INVALIDA."""
    cfg = _config(analysis=AnalysisConfig(**{field: 505}))
    with pytest.raises(ConfigError) as info:
        check_walkforward_config(cfg)
    assert info.value.code == "CONFIGURACION_ANALISIS_INVALIDA"
    analysis = cfg.analysis
    assert info.value.message == (
        "Cada ventana del avance estima con 504 observaciones: el mínimo de formación "
        f"({analysis.min_train_obs}) y la ventana de estabilidad ({analysis.stability_window}) no "
        "pueden superarlo. Con estos valores todas las ventanas saldrían ⛔ o sin estabilidad."
    )
    assert info.value.details[f"{field}"] == 505


@pytest.mark.parametrize(
    "analysis",
    [AnalysisConfig(), AnalysisConfig(min_train_obs=504, stability_window=504)],
)
def test_parametros_hasta_504_se_aceptan(analysis):
    """Con 504 y con los valores por defecto (500 y 252) no hay error."""
    check_walkforward_config(_config(analysis=analysis))


def test_recalibracion_no_disponible_en_el_avance():
    """La recalibración de β nunca se ignora en silencio."""
    cfg = _config(strategy=StrategyParams(beta_recalibration=BetaRecalibration()))
    with pytest.raises(ConfigError) as info:
        check_walkforward_config(cfg)
    assert info.value.code == "RECALIBRACION_NO_DISPONIBLE_EN_AVANCE"
    assert info.value.message == (
        "El avance por ventanas ya re-estima α y β en cada ventana; desactiva la recalibración "
        "de β para usarlo."
    )


def test_la_prueba_solo_se_ejecuta_en_un_estudio():
    """``include_test`` → PRUEBA_SOLO_EN_ESTUDIO."""
    with pytest.raises(ConfigError) as info:
        check_walkforward_config(_config(include_test=True))
    assert info.value.code == "PRUEBA_SOLO_EN_ESTUDIO"


# --------------------------------------------------------------------------- métricas (H30)


def _daily(pnl: list[float], capital: float) -> pd.DataFrame:
    n = len(pnl)
    pnl_arr = np.asarray(pnl, dtype=float)
    return pd.DataFrame(
        {
            "date": pd.bdate_range("2020-01-01", periods=n).to_numpy(),
            "pnl_gross": pnl_arr + 1.0,
            "cost_commission": np.full(n, 0.5),
            "cost_slippage": np.full(n, 0.5),
            "cost_borrow": np.zeros(n),
            "cost_financing": np.zeros(n),
            "cost_total": np.ones(n),
            "pnl_net": pnl_arr,
            "equity": capital + np.cumsum(pnl_arr),
            "gross_exposure": np.zeros(n),
            "leverage": np.zeros(n),
            "realized_cum": np.cumsum(pnl_arr),
            "unrealized": np.zeros(n),
        }
    )


def test_metricas_del_agregado_sobre_capital_inicial_fijo():
    """Sharpe = media(pnl/C₀)/desv(pnl/C₀)·√ppy, retorno total = Σ neto / C₀, anualizado
    aritmético y drawdown en moneda sobre la curva aditiva."""
    capital = 10_000.0
    pnl = [0.0, 120.0, -300.0, 50.0, 0.0, 400.0, -80.0, -90.0, 10.0]
    m = aggregate_metrics(_daily(pnl, capital), [], capital, 252)
    r = np.asarray(pnl[1:]) / capital  # la fila 0 es el punto de partida
    assert m.sharpe == pytest.approx(r.mean() / r.std(ddof=1) * math.sqrt(252), rel=1e-12)
    assert m.total_return == pytest.approx(sum(pnl) / capital, rel=1e-12)
    assert m.annualized_return == pytest.approx(r.mean() * 252, rel=1e-12)
    assert m.volatility == pytest.approx(r.std(ddof=1) * math.sqrt(252), rel=1e-12)
    assert m.final_equity == pytest.approx(capital + sum(pnl))
    assert m.max_drawdown_amount == pytest.approx(-300.0)
    assert m.max_drawdown_capital == pytest.approx(-0.03)
    assert m.gross_pnl - m.total_costs == pytest.approx(m.net_pnl)
    assert m.costs_by_type == {
        "comision": 4.5,
        "slippage": 4.5,
        "prestamo_cortos": 0.0,
        "financiacion": 0.0,
    }
    assert "capital inicial fijo, sin capitalizar" in m.sharpe_convention
    assert INSUFFICIENT_SAMPLE_WARNING in m.warnings


def test_metricas_del_agregado_sin_variacion():
    """Sin rendimientos distintos de cero el Sharpe no está definido y no hay drawdown."""
    m = aggregate_metrics(_daily([0.0] * 5, 1000.0), [], 1000.0, 365)
    assert m.sharpe is None
    assert m.max_drawdown_amount == 0.0
    assert m.max_drawdown_start is None
    assert m.total_return == 0.0
