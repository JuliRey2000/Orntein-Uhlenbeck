"""Recalibración móvil de β por tramos (fase 4: sección C.2, H18 y H32).

``recalibration_path`` estima cada tramo k solo con datos ≤ t_k y lo aplica desde t_k + 1. La
validez de un tramo es 0 < b̂ < 1 (como E8); el ADF del tramo se informa y no decide. Aquí se
prueba el cálculo de los tramos con series construidas a mano; la cadena completa (análisis,
motor y exportación) está en ``integration/test_integration_recalibration.py``.
"""

from __future__ import annotations

import math

import numpy as np
import pandas as pd
import pytest
from conftest import cointegrated_log_prices

from mrlab.analysis.pair_pipeline import AnalysisConfig
from mrlab.domain.errors import ConfigError, DataError
from mrlab.model.recalibration import (
    PATH_COLUMNS,
    RECALIBRATION_EXPLANATION,
    RECALIBRATION_POWER_NOTE,
    SHORT_WINDOW_MAX,
    recalibration_path,
    recalibration_power_note,
    segments_summary,
)

CFG = AnalysisConfig()
N, ANCHOR, WINDOW, EVERY = 900, 539, 252, 21


def _log_series(
    n: int = N, seed: int = 3, lam: float = 0.1, alpha: float = 0.2
) -> tuple[pd.Series, pd.Series]:
    log_y, log_x = cointegrated_log_prices(n=n, seed=seed, lam=lam, alpha=alpha, beta=1.3)
    index = pd.bdate_range("2016-01-04", periods=n, name="date")
    return pd.Series(log_y, index=index), pd.Series(log_x, index=index)


def _path(f_y: pd.Series, f_x: pd.Series, **kw):
    args = {"anchor_idx": ANCHOR, "window": WINDOW, "every": EVERY, "cfg": CFG}
    return recalibration_path(f_y, f_x, **(args | kw))


def test_malla_anclada_en_la_formacion_y_aplicada_desde_el_dia_siguiente():
    """t_k = anchor + k·every; el tramo k se estima con [t_k − window + 1, t_k] y se aplica en
    (t_k, t_{k+1}]: el residuo de cada día queda fuera de la muestra de su estimación."""
    f_y, f_x = _log_series()
    path = _path(f_y, f_x)
    index = f_y.index
    last = N - 1
    expected_k = math.ceil((last - ANCHOR) / EVERY)
    assert [s.k for s in path.segments] == list(range(expected_k))
    assert list(path.frame.columns) == list(PATH_COLUMNS)
    assert path.frame.index.equals(index[ANCHOR + 1 :])
    for seg in path.segments:
        t_k = ANCHOR + seg.k * EVERY
        assert seg.estimation_end == index[t_k].date()
        assert seg.estimation_start == index[t_k - WINDOW + 1].date()
        assert seg.applies_from == index[t_k + 1].date()
        rows = path.frame.loc[index[t_k + 1] : index[min(t_k + EVERY, last)]]
        assert set(rows["tramo"]) == {seg.k}
        assert (rows["beta"] == seg.beta).all() and (rows["alpha"] == seg.alpha).all()


def test_z_por_tramos_con_los_parametros_de_cada_tramo():
    """z_t = (f(y_t) − α_k − β_k·f(x_t) − μ_k)/σ_eq,k con el tramo vigente en t."""
    f_y, f_x = _log_series()
    path = _path(f_y, f_x)
    frame = path.frame
    spread = f_y.loc[frame.index] - frame["alpha"] - frame["beta"] * f_x.loc[frame.index]
    expected = (spread - frame["mu"]) / frame["sigma_eq"]
    np.testing.assert_allclose(frame["z"], expected, rtol=0, atol=1e-12)
    assert path.zscore(frame.index).equals(frame["z"].rename("zscore_tramos"))


def test_sin_informacion_futura_en_los_tramos():
    """Obligatoria (sin información futura): cambiar los precios posteriores a t_k no cambia α_k,
    β_k, μ_k ni σ_eq,k (ni los tramos anteriores) ni el z hasta t_k."""
    f_y, f_x = _log_series()
    base = _path(f_y, f_x)
    k = 7
    t_k = ANCHOR + k * EVERY
    rng = np.random.default_rng(99)
    noise = rng.normal(0.0, 0.05, N - t_k - 1)
    g_y, g_x = f_y.copy(), f_x.copy()
    g_y.iloc[t_k + 1 :] += noise + 0.3
    g_x.iloc[t_k + 1 :] -= np.cumsum(noise)
    other = _path(g_y, g_x)
    assert other.segments[: k + 1] == base.segments[: k + 1]
    assert other.segments[k + 1] != base.segments[k + 1]  # control: el cambio sí llega después
    upto = f_y.index[t_k]
    pd.testing.assert_frame_equal(other.frame.loc[:upto], base.frame.loc[:upto])


def test_end_idx_no_lee_las_filas_posteriores():
    """Con ``end_idx`` las filas posteriores ni se leen: precios NaN después no cambian nada."""
    f_y, f_x = _log_series()
    end = 720
    g_y, g_x = f_y.copy(), f_x.copy()
    g_y.iloc[end + 1 :] = np.nan
    g_x.iloc[end + 1 :] = np.inf
    cut = _path(g_y, g_x, end_idx=end)
    full = _path(f_y, f_x)
    assert cut.frame.index[-1] == f_y.index[end]
    assert cut.segments == full.segments[: len(cut.segments)]
    pd.testing.assert_frame_equal(cut.frame, full.frame.loc[: f_y.index[end]])


def test_consistencia_alfa_mu_en_cada_tramo():
    """α–μ (§5): μ_k se estima sobre el residuo de la MISMA regresión (media 0), así que μ_k ≈ 0
    (frente a α_k, decenas de σ_eq) y se usa tal cual en z (el nivel no se resta dos veces)."""
    f_y, f_x = _log_series(alpha=2.0)
    path = _path(f_y, f_x)
    assert all(s.valid for s in path.segments)
    for seg in path.segments:
        t_k = ANCHOR + seg.k * EVERY
        window = slice(t_k - WINDOW + 1, t_k + 1)
        resid = f_y.iloc[window] - seg.alpha - seg.beta * f_x.iloc[window]
        assert abs(resid.mean()) < 1e-10
        assert seg.alpha == pytest.approx(2.0, abs=0.5)  # sin restar α, el nivel sería ≈ 2
        assert abs(seg.mu) < 0.2 * seg.sigma_eq


def test_validez_del_tramo_es_cero_menor_b_menor_uno_y_el_adf_solo_se_informa():
    """H32: con un OU lento (λ = 0,05) y ventanas de 252, todos los tramos tienen 0 < b̂ < 1
    aunque el ADF rechace en pocos; ``adf_rejects`` se informa en cada tramo y el recuento
    «K_r de K» es la suma de ``adf_rejects``."""
    f_y, f_x = _log_series(n=1400, seed=5, lam=0.05)
    path = _path(f_y, f_x)
    segments = path.segments
    assert path.n_valid == len(segments)
    assert all(s.adf_pvalue is not None and s.adf_rejects is not None for s in segments)
    assert path.n_adf_rejects == sum(bool(s.adf_rejects) for s in segments)
    assert any(s.valid and not s.adf_rejects for s in segments)
    for s in segments:
        assert s.adf_rejects == (s.adf_pvalue <= CFG.alpha_level)
        assert 0 < s.b_hat < 1 and s.half_life == pytest.approx(math.log(2) / s.lam)
    summary = segments_summary(segments, WINDOW)
    assert summary == (
        f"tramos válidos: {len(segments)} de {len(segments)}; tramos en los que el ADF rechaza "
        f"(informativo, baja potencia con 252 observaciones): {path.n_adf_rejects} de "
        f"{len(segments)}"
    )
    assert path.summary() == summary


def _explosive_pair(n: int = 400, start: int = 300, rate: float = 1.06) -> tuple[pd.Series, ...]:
    """Residuo OU hasta ``start`` y explosivo (b > 1) después: los tramos estimados del todo en
    la parte explosiva tienen b̂ ≥ 1."""
    rng = np.random.default_rng(11)
    f_x = np.log(50.0) + np.cumsum(rng.normal(0.0, 0.01, n))
    u = np.zeros(n)
    for t in range(1, n):
        coef = math.exp(-0.2) if t < start else rate
        u[t] = coef * u[t - 1] + rng.normal(0.0, 0.004)
    index = pd.bdate_range("2019-01-01", periods=n, name="date")
    return pd.Series(f_x + u, index=index), pd.Series(f_x, index=index)


def test_tramo_con_b_mayor_o_igual_a_uno_no_es_valido_y_no_muestra_parametros_ou():
    """Un tramo con b̂ ≥ 1 no es válido: motivo «sin reversión estimable…», z NaN en sus días y
    sin μ, σ_eq, λ ni vida media (§17); α y β de la MCO se conservan."""
    f_y, f_x = _explosive_pair()
    path = recalibration_path(f_y, f_x, anchor_idx=239, window=60, every=20, cfg=CFG)
    bad = [s for s in path.segments if not s.valid]
    assert bad, "el escenario debe tener tramos con b̂ ≥ 1"
    for seg in bad:
        assert seg.b_hat >= 1
        assert seg.reason.startswith("sin reversión estimable: b̂ = ")
        assert (seg.mu, seg.sigma_eq, seg.lam, seg.half_life) == (None, None, None, None)
        assert seg.alpha is not None and seg.beta is not None
        rows = path.frame[path.frame["tramo"] == seg.k]
        assert rows["z"].isna().all() and not rows["valid"].any()
        assert rows["half_life"].isna().all()
    assert all(s.valid for s in path.segments if s.estimation_end.isoformat() < "2020-02-01")
    rec = path.input_for(path.frame.index)
    assert list(rec.frame.columns) == ["beta", "half_life", "valid", "tramo", "b_hat"]
    assert rec.segments == path.segments


def test_ventana_mas_larga_que_la_historia_da_tramos_con_datos_insuficientes():
    f_y, f_x = _log_series()
    path = _path(f_y, f_x, window=600)
    first = path.segments[0]
    assert not first.valid and first.reason.startswith("datos insuficientes: la ventana de 600")
    assert first.alpha is None and first.beta is None
    assert path.frame.loc[path.frame["tramo"] == 0, "z"].isna().all()
    later = [s for s in path.segments if ANCHOR + s.k * EVERY >= 599]
    assert later and all(s.valid for s in later)


def test_resumen_sin_ningun_tramo_con_datos_no_habla_de_la_potencia_del_adf():
    """B4 (revisión de la fase 4, ronda 2): con una ventana mayor que toda la historia ningún
    tramo estima b̂ ni el ADF; el resumen no dice «baja potencia con 2.520 observaciones»."""
    f_y, f_x = _log_series()
    path = _path(f_y, f_x, window=2520)
    assert path.segments and all(s.b_hat is None and not s.valid for s in path.segments)
    summary = segments_summary(path.segments, 2520)
    n = len(path.segments)
    assert summary == (
        f"tramos válidos: 0 de {n}; ningún tramo tuvo datos suficientes para estimar b̂ ni el "
        "ADF (motivo de cada uno en la tabla de tramos)"
    )
    assert "potencia" not in summary
    # Con algún tramo estimado se mantiene el ADF informativo; con 600 observaciones (más de
    # 252) ya no se le llama «baja potencia» (cierre de la fase 4, H83).
    assert "(informativo, con 600 observaciones)" in segments_summary(
        _path(f_y, f_x, window=600).segments, 600
    )


def test_serie_constante_en_la_ventana():
    f_y, f_x = _log_series()
    f_x = f_x.copy()
    f_x.iloc[ANCHOR - WINDOW + 1 : ANCHOR + 1] = 4.0
    seg = _path(f_y, f_x).segments[0]
    assert not seg.valid and "constante" in seg.reason


def test_input_y_z_solo_para_fechas_recalibradas():
    f_y, f_x = _log_series()
    path = _path(f_y, f_x)
    with pytest.raises(ConfigError) as exc:
        path.zscore(f_y.index[ANCHOR - 5 : ANCHOR + 5])
    assert exc.value.code == "ENTRADA_BACKTEST_INVALIDA"
    assert "no cubre todas las fechas" in exc.value.message
    sub = f_y.index[ANCHOR + 30 : ANCHOR + 80]
    rec = path.input_for(sub)
    assert rec.frame.index.equals(sub)
    assert {s.k for s in rec.segments} == set(path.frame.loc[sub, "tramo"])


@pytest.mark.parametrize(
    ("kw", "fragment"),
    [
        ({"window": 2}, "la ventana"),
        ({"every": 0}, "la frecuencia"),
        ({"anchor_idx": N}, "último día de formación"),
        ({"end_idx": ANCHOR - 1}, "último día que se recalibra"),
    ],
)
def test_argumentos_no_validos(kw, fragment):
    f_y, f_x = _log_series()
    with pytest.raises(ConfigError) as exc:
        _path(f_y, f_x, **kw)
    assert exc.value.code == "CONFIGURACION_ESTRATEGIA_INVALIDA"
    assert fragment in exc.value.message


def test_series_no_alineadas():
    f_y, f_x = _log_series()
    with pytest.raises(DataError):
        _path(f_y, f_x.iloc[1:])


def test_textos_obligatorios_de_la_seccion_c5():
    """Los textos de C.5: el spread recalibrado no es un único OU y la potencia del ADF."""
    text = RECALIBRATION_EXPLANATION.format(every=21)
    assert "se redefine cada 21 días" in text
    assert "no es un único proceso OU de parámetros constantes" in text
    assert "cada ajuste paga costes de rebalanceo" in text
    power = RECALIBRATION_POWER_NOTE.format(window=252)
    assert "Cada β de la recalibración se estima con las 252 observaciones anteriores" in power
    assert "un tramo de recalibración válido no prueba que la relación siga viva" in power
    assert "la recalibración no la renueva" in power


def test_la_nota_de_potencia_se_adapta_a_la_ventana():
    """Cierre de la fase 4 (H83): la nota decía «Con tan pocas, la prueba ADF tiene poca
    potencia» y citaba la medición con 252 para cualquier ventana, también con 2.520."""
    assert SHORT_WINDOW_MAX == 252
    # Hasta 252, el texto de siempre (el que cita MATEMATICAS §10.2).
    assert recalibration_power_note(252) == RECALIBRATION_POWER_NOTE.format(window=252)
    assert recalibration_power_note(126) == RECALIBRATION_POWER_NOTE.format(window=126)
    assert recalibration_power_note(None) == RECALIBRATION_POWER_NOTE.format(window="—")
    for window, shown in ((253, "253"), (504, "504"), (2520, "2.520")):
        note = recalibration_power_note(window)
        assert f"con las {shown} observaciones anteriores" in note
        assert "tan pocas" not in note and "poca potencia" not in note
        assert "Con más de 252, la prueba ADF gana potencia" in note
        # La regla del tramo y la otra cara se mantienen.
        assert "solo exige 0 < b̂ < 1" in note
        assert "un tramo de recalibración válido no prueba que la relación siga viva" in note


def test_resumen_de_tramos_solo_dice_baja_potencia_hasta_252():
    """H83: «informativo, baja potencia con 2.520 observaciones» era falso con ventanas largas."""
    f_y, f_x = _log_series()
    segments = _path(f_y, f_x).segments  # ventana de 252
    short = segments_summary(segments, 252)
    assert "(informativo, baja potencia con 252 observaciones)" in short
    long = segments_summary(segments, 1008)
    assert "(informativo, con 1.008 observaciones)" in long and "potencia" not in long
    assert long.split(";")[0] == short.split(";")[0]
