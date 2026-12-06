"""División por fechas de corte comunes e índice final del par (fase 4, decisiones H3, H26, H27).

``analyze_pair(cut_dates=…)`` construye la división sobre el índice alineado final del par;
``pair_final_index`` da ese índice (solo fechas) con el mismo código de alineación, para la
división completa de la configuración de una fila del ranking o el rango del avance.
"""

from __future__ import annotations

import itertools

import numpy as np
import pandas as pd
import pytest
from conftest import cointegrated_log_prices, make_series
from integration_helpers import StubData, as_non_executable, stub_config

from mrlab.analysis.pair_pipeline import (
    IntegrationCache,
    PairStatus,
    analyze_pair,
    pair_final_index,
)
from mrlab.analysis.runner import run_pair
from mrlab.backtest.split import (
    CutDates,
    check_frozen_split,
    compute_split,
    split_from_cut_dates,
)
from mrlab.data.providers.synthetic import generate_universe
from mrlab.domain.errors import ConfigError
from mrlab.domain.models import AssetClass


def par(n: int = 1500, seed: int = 3, start: str = "2015-01-01", **kwargs):
    log_a, log_b = cointegrated_log_prices(n=n, seed=seed, lam=0.08, sigma=0.01)
    a = make_series(np.exp(log_a), symbol="AAA", start=start, **kwargs)
    b = make_series(np.exp(log_b), symbol="BBB", start=start)
    return a, b


def cortar(series, end) -> object:
    """La serie cortada en ``end`` (incluido): así llegan las series al análisis (H27)."""
    return series.with_data(series.data.loc[: pd.Timestamp(end)])


def indice_del_analisis(a, b, exec_a=None, exec_b=None) -> pd.DatetimeIndex:
    an = analyze_pair(a, b, exec_a=exec_a, exec_b=exec_b, defer_ou_stability=True)
    assert an.status != PairStatus.INSUFFICIENT_DATA or an.split is not None
    return an.aligned.prices.index


# --------------------------------------------------------------------------- pair_final_index


def test_indice_final_igual_al_del_analisis_en_los_91_pares_del_universo_sintetico():
    universo = generate_universe(7)
    cache = IntegrationCache()
    for a, b in itertools.combinations(universo, 2):
        an = analyze_pair(a, b, integration_cache=cache, defer_ou_stability=True)
        assert pair_final_index(a, b).equals(an.aligned.prices.index), (a.symbol, b.symbol)


def test_indice_final_con_un_ejecutable_que_empieza_mas_tarde():
    a, b = par()
    indice = as_non_executable(a, suggested_proxy="ETF")
    etf = make_series(
        a.data["close"].to_numpy()[120:] * 0.1, symbol="ETF", dates=a.data.index[120:]
    )
    final = pair_final_index(indice, b, etf, None)
    assert final.equals(indice_del_analisis(indice, b, exec_a=etf))
    assert len(final) == len(a.data) - 120 and final[0] == a.data.index[120]


def test_indice_final_con_cripto_y_accion_calendario_mixto():
    """Cripto (7 días) frente a una acción (días hábiles): solo las fechas comunes."""
    n = 2000
    rng = np.random.default_rng(5)
    cripto = make_series(
        100 * np.exp(np.cumsum(rng.normal(0, 0.02, n))),
        symbol="BTC",
        asset_class=AssetClass.CRYPTO,
        freq="D",
        start="2018-01-01",
    )
    accion = make_series(
        50 * np.exp(np.cumsum(rng.normal(0, 0.01, 1428))), symbol="QQQ", start="2018-01-01"
    )
    final = pair_final_index(cripto, accion)
    assert final.equals(indice_del_analisis(cripto, accion))
    assert len(final) == len(accion.data.index.intersection(cripto.data.index))
    # Con un ejecutable de bolsa para la cripto, el calendario efectivo también es el común.
    proxy = make_series(
        cripto.data["close"].to_numpy()[::2] / 10, symbol="BITO", dates=cripto.data.index[::2]
    )
    final_proxy = pair_final_index(cripto, accion, proxy, None)
    assert final_proxy.equals(indice_del_analisis(cripto, accion, exec_a=proxy))
    assert len(final_proxy) < len(final)


def test_indice_final_con_fechas_faltantes_duplicados_y_huecos_en_una_pierna():
    a, b = par()
    close_a = a.data["close"].to_numpy().copy()
    close_a[[10, 400, 900]] = np.nan  # faltantes: se eliminan, nunca se rellenan
    con_faltantes = make_series(close_a, symbol="AAA", dates=a.data.index)
    keep = np.ones(len(b.data), dtype=bool)
    keep[200:260] = False  # B no cotiza 60 días
    b_corta = make_series(b.data["close"].to_numpy()[keep], symbol="BBB", dates=b.data.index[keep])
    dup_dates = list(b_corta.data.index) + [b_corta.data.index[500]]
    dup_close = list(b_corta.data["close"].to_numpy() * 2) + [123.0]
    exec_b = make_series(dup_close, symbol="EXB", dates=dup_dates)  # una fecha duplicada
    final = pair_final_index(con_faltantes, b_corta, None, exec_b)
    assert final.equals(indice_del_analisis(con_faltantes, b_corta, exec_b=exec_b))
    assert len(final) == len(a.data) - 3 - 60 and final.is_unique


def test_indice_final_de_un_par_bloqueado_por_moneda_sigue_dando_las_fechas():
    """Solo fechas: aunque el análisis quede ⛔ (monedas distintas), el índice existe."""
    a, b = par()
    b_eur = make_series(b.data["close"].to_numpy(), symbol="BBB", dates=b.data.index)
    b_eur = b_eur.with_meta(asset=b_eur.meta.asset.model_copy(update={"currency": "EUR"}))
    assert analyze_pair(a, b_eur).status == PairStatus.INSUFFICIENT_DATA
    assert pair_final_index(a, b_eur).equals(a.data.index)


# --------------------------------------------------------------------------- cut_dates


def test_division_por_fechas_de_corte_pasa_check_frozen_split():
    a, b = par()
    cut = CutDates.from_split(compute_split(pair_final_index(a, b)))
    an = analyze_pair(a, b, cut_dates=cut)
    assert an.status != PairStatus.INSUFFICIENT_DATA
    check_frozen_split(an.split, an.aligned.prices.index)
    assert an.split == split_from_cut_dates(an.aligned.prices.index, cut)
    assert an.split == compute_split(an.aligned.prices.index)  # mismos cortes que 60/20/20


def test_series_cortadas_en_validation_end_sin_prueba_y_misma_formacion_y_validacion():
    """H27: con las series cortadas en ``validation_end`` la prueba queda vacía, y la formación
    y la validación coinciden con las de la división completa calculada con
    ``pair_final_index`` sobre las series sin cortar (comprobación interna de A.2)."""
    a, b = par()
    etf = make_series(b.data["close"].to_numpy()[30:] * 3, symbol="ETF", dates=b.data.index[30:])
    cut = CutDates.from_split(compute_split(pair_final_index(a, b, None, etf)))
    an = analyze_pair(
        cortar(a, cut.validation_end),
        cortar(b, cut.validation_end),
        exec_b=cortar(etf, cut.validation_end),
        cut_dates=cut,
    )
    assert an.split.n_test == 0 and an.split.test_start is None and an.split.test_end is None
    assert an.aligned.prices.index[-1].date() <= cut.validation_end
    completa = split_from_cut_dates(pair_final_index(a, b, None, etf), cut)
    assert completa.n_test > 0
    for campo in ("train_start", "train_end", "validation_start", "validation_end"):
        assert getattr(an.split, campo) == getattr(completa, campo)
    assert (an.split.n_train, an.split.n_validation) == (completa.n_train, completa.n_validation)


def test_cut_dates_y_frozen_split_a_la_vez_es_division_incoherente():
    a, b = par()
    split = compute_split(pair_final_index(a, b))
    with pytest.raises(ConfigError) as err:
        analyze_pair(a, b, frozen_split=split, cut_dates=CutDates.from_split(split))
    assert err.value.code == "DIVISION_INCOHERENTE"
    assert "frozen_split" in err.value.message and "cut_dates" in err.value.message


def test_ventana_de_504_con_fechas_de_corte_no_da_datos_insuficientes():
    """H26: una ventana de 504 observaciones con formación = 504 no da ⛔ (con la fracción de
    formación por defecto daría floor(504·0,6) = 302 < 500)."""
    a, b = par(n=504)
    last = a.data.index[-1].date()
    assert analyze_pair(a, b).status == PairStatus.INSUFFICIENT_DATA
    an = analyze_pair(a, b, cut_dates=CutDates(train_end=last, validation_end=last))
    assert an.status != PairStatus.INSUFFICIENT_DATA
    assert (an.split.n_train, an.split.n_validation, an.split.n_test) == (504, 0, 0)
    assert an.validation.n_train_estimate == 504 and not an.validation.blocked
    assert an.eg_decision is not None


def test_ejecutable_sin_fechas_en_la_formacion_comun_da_datos_insuficientes():
    a, b = par()
    cut = CutDates.from_split(compute_split(pair_final_index(a, b)))
    tarde = a.data.index > pd.Timestamp(cut.train_end)
    etf = make_series(a.data["close"].to_numpy()[tarde], symbol="ETF", dates=a.data.index[tarde])
    an = analyze_pair(as_non_executable(a, "ETF"), b, exec_a=etf, cut_dates=cut)
    assert an.status == PairStatus.INSUFFICIENT_DATA
    (cause,) = an.causes
    assert cause.code == "DATOS_INSUFICIENTES"
    assert cut.train_end.isoformat() in cause.message and "500" in cause.message
    assert an.validation.blocked


def test_run_pair_acepta_la_division_completa_de_las_fechas_de_corte():
    """La ``frozen_split`` completa (con prueba) de ``pair_final_index`` + ``split_from_cut_dates``
    verifica en ``run_pair`` sin ``DIVISION_INCOHERENTE`` y conserva las fechas de corte."""
    a, b = par()
    exec_b = make_series(b.data["close"].to_numpy()[50:] * 2, symbol="EXB", dates=b.data.index[50:])
    cut = CutDates(train_end=a.data.index[899].date(), validation_end=a.data.index[1199].date())
    split = split_from_cut_dates(pair_final_index(a, b, None, exec_b), cut)
    config = stub_config(("AAA", "BBB"), exec_b="EXB", frozen_split=split)
    result = run_pair(config, StubData([a, b, exec_b]))
    assert result.analysis.split == split == result.config.frozen_split
    assert split.train_end == cut.train_end and split.validation_end == cut.validation_end
