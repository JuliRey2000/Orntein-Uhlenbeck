"""Universo SINTÉTICO SINT-UNI y par SINT-RUP con cambio de β (fase 4, WP7, decisión H21).

- Los escenarios sintéticos de la fase 3 no cambian (referencias SHA-256 de WP0).
- SINT-UNI: 14 series con semilla 7, grupos G1/G2/G3/LENTO/CNC/IND, nombres neutros con una
  permutación fija por semilla y la verdad del generador (8 pares cointegrados de 91).
- SINT-RUP: β real de 1 a 1,4 en el 75 % de la muestra, dentro de la validación de 60/20/20.
- Todo pasa por la caché con su ``snapshot_id`` y lleva siempre la marca SINTÉTICO.
"""

from __future__ import annotations

import hashlib
import itertools
import json
import math
from datetime import date

import numpy as np
import pandas as pd
import pytest
from referencias_fase3 import SERIES_FIXTURE, USER_PARAMS, series_reference, series_text

from mrlab.backtest.split import compute_split
from mrlab.data.cache import SnapshotCache
from mrlab.data.presets import PRESET_PAIRS, PRESET_UNIVERSES, SYNTHETIC_UNIVERSE
from mrlab.data.providers import synthetic as synth
from mrlab.data.providers.synthetic import (
    BETA_SHIFT_PRESET,
    PRESET_SYMBOLS,
    SYNTHETIC_NOTE,
    UNIVERSE_GROUPS,
    UNIVERSE_SIZE,
    UNIVERSE_SYMBOLS,
    SyntheticPairParams,
    SyntheticProvider,
    SyntheticScenario,
    beta_shift_truth,
    effective_params,
    generate_pair,
    generate_universe,
    preset_params,
    shift_index,
    synthetic_universe_truth,
    universe_number,
    user_prefix,
)
from mrlab.data.registry import ProviderRegistry
from mrlab.data.service import DataService
from mrlab.domain.errors import ConfigError, ProviderError
from mrlab.domain.models import AssetClass, DataOrigin, PriceType

#: SHA-256 de las 14 series de SINT-UNI con la semilla 7 (símbolo + fechas y cierres exactos en
#: float.hex). Fija el generador: los números del ranking sintético (WP4a, MATEMATICAS, Aprende)
#: dependen de él. Solo se cambia si el cambio de bytes es intencionado y documentado (I4).
UNIVERSE_SHA256 = "82331a5b2ffdc5d5dd2c3e6c8a0f01a60ef7d5e9d50574654222b2d226646630"
#: SHA-256 de SINT-RUP-A con la semilla 7 (SINT-RUP-B es igual a SINT-COI-B: mismas extracciones).
RUP_A_SHA256 = "64e3c65a9d91db364dd51f5797ff01099939f4993427baaa0d7e8538298e8ed2"

#: Grupo de cada número de serie con la semilla 7 (permutación fija con la semilla).
GROUPS_SEED_7 = {
    1: "IND",
    2: "G2",
    3: "G1",
    4: "G1",
    5: "G3",
    6: "G2",
    7: "G1",
    8: "G2",
    9: "G3",
    10: "LENTO",
    11: "IND",
    12: "LENTO",
    13: "CNC",
    14: "CNC",
}

FAR_START, FAR_END = date(2000, 1, 1), date(2100, 1, 1)


def universe_sha256(seed: int = 7) -> str:
    digest = hashlib.sha256()
    for series in generate_universe(seed):
        digest.update(series.symbol.encode("utf-8") + b"\n" + series_text(series))
    return digest.hexdigest()


def log_close(series) -> np.ndarray:
    return np.log(series.close.to_numpy())


def ols_beta(y: np.ndarray, x: np.ndarray) -> float:
    design = np.column_stack([np.ones(len(x)), x])
    return float(np.linalg.lstsq(design, y, rcond=None)[0][1])


def rup_pair():
    return generate_pair(preset_params(BETA_SHIFT_PRESET), symbol_prefix=BETA_SHIFT_PRESET)


# --------------------------------------------------------------------------- fase 3 intacta


def test_los_escenarios_sinteticos_existentes_no_cambian():
    """Presets y pares del usuario de la fase 3: mismas series, notas y símbolos que la
    referencia de WP0 (``series_sinteticas_fase3_sha256.json``)."""
    fixture = json.loads(SERIES_FIXTURE.read_text(encoding="utf-8"))
    assert series_reference()["escenarios"] == fixture["escenarios"]
    # Los presets de la fase 3 son los mismos cuatro; SINT-RUP va aparte.
    assert list(PRESET_SYMBOLS) == ["SINT-COI", "SINT-CBC", "SINT-CNC", "SINT-IND"]
    assert BETA_SHIFT_PRESET not in PRESET_SYMBOLS


def test_los_campos_del_cambio_de_beta_no_entran_en_los_parametros_de_la_fase_3():
    """``beta_after`` y ``shift_fraction`` nulos no aparecen en el volcado: el hash del símbolo
    «SINT-U…» y los parámetros que devuelve la API no cambian."""
    dump = effective_params(SyntheticPairParams(seed=3)).model_dump(mode="json")
    assert "beta_after" not in dump and "shift_fraction" not in dump
    fixture = json.loads(SERIES_FIXTURE.read_text(encoding="utf-8"))
    user_prefixes = {k for k, entry in fixture["escenarios"].items() if not entry["preset"]}
    assert {user_prefix(params) for params in USER_PARAMS} == user_prefixes
    for params in USER_PARAMS:
        entry = fixture["escenarios"][user_prefix(params)]
        assert params.model_dump(mode="json") == entry["parametros"]


# --------------------------------------------------------------------------- universo SINT-UNI


def test_universo_determinista_con_la_semilla_7():
    synth._universe_draw.cache_clear()
    first = generate_universe()
    synth._universe_draw.cache_clear()
    second = generate_universe(7)
    assert [s.symbol for s in first] == list(UNIVERSE_SYMBOLS)
    for a, b in zip(first, second, strict=True):
        pd.testing.assert_frame_equal(a.data, b.data)
    assert universe_sha256(7) == UNIVERSE_SHA256
    other = generate_universe(11)
    assert not np.allclose(first[0].close.to_numpy(), other[0].close.to_numpy())


def test_universo_calendario_y_construccion():
    """1.500 sesiones hábiles desde 2018-01-01 (el calendario de los pares sintéticos) y
    log-precio = ln 50 + carga · tendencia del grupo + OU idiosincrático, exactamente."""
    universe = generate_universe()
    coi_a, _ = generate_pair(preset_params("SINT-COI"), symbol_prefix="SINT-COI")
    draw = synth._universe_draw(7)
    for k, series in enumerate(universe, start=1):
        assert len(series.data) == 1500
        assert series.data.index.equals(coi_a.data.index)
        assert series.data.index[0] == pd.Timestamp("2018-01-01")
        assert series.data.index[-1] == pd.Timestamp("2023-09-29")
        assert series.close.iloc[0] == pytest.approx(50.0)
        group, loading = draw.groups[k - 1], draw.loadings[k - 1]
        if loading is not None:
            expected = math.log(50.0) + loading * draw.trends[group] + draw.ou[k - 1]
            np.testing.assert_allclose(log_close(series), expected, rtol=0, atol=1e-12)


def test_universo_arreglos_de_solo_lectura_y_series_nuevas():
    """El universo se genera una vez por semilla, pero quien lo pide no puede alterarlo."""
    draw = synth._universe_draw(7)
    with pytest.raises(ValueError):
        draw.log_prices[0][0] = 0.0
    first = generate_universe()
    first[0].data.iloc[0, 0] = -1.0
    assert generate_universe()[0].close.iloc[0] == pytest.approx(50.0)


def test_universo_metadatos_siempre_sinteticos():
    provider = SyntheticProvider()
    for k, symbol in enumerate(UNIVERSE_SYMBOLS, start=1):
        series = provider.get_history(symbol, FAR_START, FAR_END)
        meta, asset = series.meta, series.meta.asset
        assert series.is_synthetic and asset.origin == DataOrigin.SYNTHETIC
        assert meta.price_type == PriceType.SYNTHETIC
        assert asset.name == f"SINTÉTICO — universo de demostración, serie {k:02d}"
        assert meta.source_note.startswith("SINTÉTICO — universo de demostración")
        assert "semilla 7" in meta.source_note and meta.seed == 7
        assert SYNTHETIC_NOTE in asset.notes
        assert meta.retrieved_at is None
        assert asset.currency == "USD" and asset.asset_class == AssetClass.EQUITY
        assert asset.executable and asset.provider == "synthetic"
        assert provider.get_metadata(symbol.lower()) == asset


def test_universo_nombres_y_notas_no_revelan_el_grupo():
    """Nombre «SINTÉTICO — universo de demostración, serie NN» y nota iguales para las 14
    series salvo el número: ni el símbolo, ni el nombre ni la nota dicen el grupo."""
    universe = generate_universe()
    names = {s.meta.asset.name.replace(f"{k:02d}", "NN") for k, s in enumerate(universe, 1)}
    notes = {
        s.meta.source_note.replace(f"Serie {k:02d} de", "Serie NN de")
        for k, s in enumerate(universe, 1)
    }
    assert names == {"SINTÉTICO — universo de demostración, serie NN"}
    assert len(notes) == 1
    for series in universe:
        text = f"{series.symbol} {series.meta.asset.name} {series.meta.source_note}"
        for group in UNIVERSE_GROUPS:
            assert f" {group.key} " not in f" {text} "
            assert group.key not in series.symbol


def test_universo_permutacion_fija_con_la_semilla():
    truth = synthetic_universe_truth()
    assert {s.number: s.group for s in truth.series} == GROUPS_SEED_7
    other = {s.number: s.group for s in synthetic_universe_truth(11).series}
    assert other != GROUPS_SEED_7
    for seed in (7, 11):
        counts = {}
        for s in synthetic_universe_truth(seed).series:
            counts[s.group] = counts.get(s.group, 0) + 1
        assert counts == {"G1": 3, "G2": 3, "G3": 2, "LENTO": 2, "CNC": 2, "IND": 2}


def test_universo_grupos_de_la_tabla_del_diseno():
    spec = {g.key: g for g in UNIVERSE_GROUPS}
    assert [g.key for g in UNIVERSE_GROUPS] == ["G1", "G2", "G3", "LENTO", "CNC", "IND"]
    assert (spec["G1"].ou_lambda, spec["G1"].ou_sigma, spec["G1"].loadings) == (
        0.05,
        0.003,
        (1.0, 0.8, 1.2),
    )
    assert (spec["G2"].ou_lambda, spec["G2"].ou_sigma, spec["G2"].loadings) == (
        0.10,
        0.004,
        (1.0, 1.5, 0.7),
    )
    assert (spec["G3"].ou_lambda, spec["G3"].ou_sigma, spec["G3"].loadings) == (
        0.25,
        0.0015,
        (1.0, 1.1),
    )
    assert (spec["LENTO"].ou_lambda, spec["LENTO"].ou_sigma, spec["LENTO"].loadings) == (
        0.004,
        0.002,
        (1.0, 0.9),
    )
    assert spec["CNC"].ou_lambda is None and spec["IND"].loadings is None
    assert UNIVERSE_SIZE == 14


def test_verdad_ocho_pares_verdaderos_de_91():
    truth = synthetic_universe_truth()
    assert (truth.n_series, truth.n_pairs, len(truth.true_pairs)) == (14, 91, 8)
    assert (truth.seed, truth.n_obs) == (7, 1500)
    assert (truth.start, truth.end) == (date(2018, 1, 1), date(2023, 9, 29))
    assert [g.key for g in truth.groups] == ["G1", "G2", "G3", "LENTO", "CNC", "IND"]
    by_group = {}
    for pair in truth.true_pairs:
        by_group[pair.group] = by_group.get(pair.group, 0) + 1
    assert by_group == {"G1": 3, "G2": 3, "G3": 1, "LENTO": 1}
    groups = {s.symbol: s.group for s in truth.series}
    loadings = {s.symbol: s.loading for s in truth.series}
    for a, b in itertools.combinations(UNIVERSE_SYMBOLS, 2):
        pair = truth.true_pair(b.lower(), a)  # en cualquier orden y sin distinguir mayúsculas
        same_cointegrated = groups[a] == groups[b] and groups[a] in ("G1", "G2", "G3", "LENTO")
        assert (pair is not None) == same_cointegrated
        if pair is None:
            continue
        assert (pair.symbol_a, pair.symbol_b) == (a, b)
        lam = {"G1": 0.05, "G2": 0.10, "G3": 0.25, "LENTO": 0.004}[pair.group]
        assert pair.ou_lambda == lam
        assert pair.half_life == pytest.approx(math.log(2) / lam)
        assert pair.beta_a_on_b == pytest.approx(loadings[a] / loadings[b])
        assert pair.beta_b_on_a == pytest.approx(1.0 / pair.beta_a_on_b)
        assert pair.alpha_a_on_b == pytest.approx(math.log(50.0) * (1.0 - pair.beta_a_on_b))
    assert "8 de los 91 pares" in truth.note and "SINTÉTICOS" in truth.note
    assert [p.symbol_a + p.symbol_b for p in truth.true_pairs] == sorted(
        p.symbol_a + p.symbol_b for p in truth.true_pairs
    )


def test_verdad_el_spread_de_cada_par_verdadero_es_un_ou_con_la_lambda_real():
    """Con α y β reales, el spread es X_A − β·X_B: un OU exacto con la λ del grupo."""
    truth = synthetic_universe_truth()
    series = {s.symbol: s for s in generate_universe()}
    draw = synth._universe_draw(7)
    for pair in truth.true_pairs:
        la, lb = log_close(series[pair.symbol_a]), log_close(series[pair.symbol_b])
        spread = la - pair.alpha_a_on_b - pair.beta_a_on_b * lb
        x_a = draw.ou[universe_number(pair.symbol_a) - 1]
        x_b = draw.ou[universe_number(pair.symbol_b) - 1]
        np.testing.assert_allclose(spread, x_a - pair.beta_a_on_b * x_b, rtol=0, atol=1e-10)
        if pair.group != "LENTO":  # con λ = 0,004 la AR(1) de 1.500 sesiones es poco precisa
            b_hat = np.polyfit(spread[:-1], spread[1:], 1)[0]
            assert abs(b_hat - math.exp(-pair.ou_lambda)) < 0.05
            assert float(np.std(spread)) == pytest.approx(pair.sigma_eq_a_on_b, rel=0.35)


def test_verdad_correlacionados_e_independientes():
    truth = synthetic_universe_truth()
    series = {s.symbol: s for s in generate_universe()}
    by_group = {g.key: g.symbols for g in truth.groups}
    cnc = [np.diff(log_close(series[s])) for s in by_group["CNC"]]
    ind = [np.diff(log_close(series[s])) for s in by_group["IND"]]
    assert np.corrcoef(*cnc)[0, 1] == pytest.approx(0.9, abs=0.03)
    assert abs(np.corrcoef(*ind)[0, 1]) < 0.1
    assert truth.true_pair(*by_group["CNC"]) is None
    assert truth.true_pair(*by_group["IND"]) is None


def test_verdad_es_una_funcion_pura():
    first = synthetic_universe_truth()
    synth._universe_draw.cache_clear()
    assert synthetic_universe_truth(7) == first
    assert synthetic_universe_truth(7).model_dump(mode="json") == first.model_dump(mode="json")


@pytest.mark.parametrize("seed", [-1, 2**63, 1.5, True])
def test_semilla_del_universo_invalida(seed):
    with pytest.raises(ConfigError) as exc_info:
        generate_universe(seed)
    assert exc_info.value.code == "PARAMETROS_SINTETICOS_INVALIDOS"
    assert "semilla" in exc_info.value.message


def test_pares_del_grupo_g2_con_evidencia_y_permiso_para_operar():
    """Los pares de G2 (λ = 0,10) son los de la tabla principal: ✅ con OU válido (O7), el
    requisito de la recalibración de WP3."""
    from mrlab.analysis.pair_pipeline import PairStatus, analyze_pair

    truth = synthetic_universe_truth()
    series = {s.symbol: s for s in generate_universe()}
    g2 = [p for p in truth.true_pairs if p.group == "G2"]
    assert len(g2) == 3
    for pair in g2:
        an = analyze_pair(series[pair.symbol_a], series[pair.symbol_b])
        assert an.status == PairStatus.EVIDENCE, [c.message for c in an.causes]
        assert an.strategy_allowed and an.ou is not None and an.ou.valid


# --------------------------------------------------------------------------- símbolos y proveedor


def test_simbolos_del_universo():
    assert UNIVERSE_SYMBOLS[0] == "SINT-UNI-01" and UNIVERSE_SYMBOLS[-1] == "SINT-UNI-14"
    assert universe_number("sint-uni-07") == 7 and universe_number(" SINT-UNI-14 ") == 14
    for bad in ("SINT-UNI-00", "SINT-UNI-15", "SINT-UNI-7", "SINT-UNI-A", "SINT-UNI", ""):
        assert universe_number(bad) is None
    provider = SyntheticProvider()
    for bad in ("SINT-UNI-15", "SINT-UNI-7"):
        with pytest.raises(ProviderError) as exc_info:
            provider.get_history(bad, date(2018, 1, 1), date(2020, 1, 1))
        assert exc_info.value.code == "SIMBOLO_SIN_DATOS"
        assert "SINT-UNI-01" in exc_info.value.message and "SINT-RUP-A/B" in exc_info.value.message


def test_busqueda_del_universo_y_de_sint_rup():
    provider = SyntheticProvider()
    assert [a.symbol for a in provider.search("universo")] == list(UNIVERSE_SYMBOLS)
    assert [a.symbol for a in provider.search("sint-rup")] == ["SINT-RUP-A", "SINT-RUP-B"]
    assert [a.symbol for a in provider.search("cambio de β")] == ["SINT-RUP-A", "SINT-RUP-B"]
    assert [a.symbol for a in provider.search("sint-uni-07")] == ["SINT-UNI-07"]


def test_recorte_por_rango_del_universo():
    provider = SyntheticProvider()
    full = provider.get_history("SINT-UNI-05", FAR_START, FAR_END)
    part = provider.get_history("SINT-UNI-05", date(2019, 3, 1), date(2019, 6, 28))
    assert full.meta.n_obs == 1500
    pd.testing.assert_frame_equal(part.data, full.data.loc[part.data.index])
    assert part.meta.requested_start == date(2019, 3, 1)
    assert part.meta.coverage_start == part.data.index.min().date()
    with pytest.raises(ProviderError) as exc_info:
        provider.get_history("SINT-UNI-05", date(1990, 1, 1), date(1990, 12, 31))
    assert exc_info.value.code == "SIMBOLO_SIN_DATOS"


def test_universo_y_sint_rup_pasan_por_la_cache_con_snapshot_id(tmp_path):
    """La segunda carga sale de la caché (sin llamar al generador) con el mismo snapshot_id, y la
    instantánea reproduce exactamente las series del generador."""

    class Counting(SyntheticProvider):
        def __init__(self) -> None:
            super().__init__()
            self.calls: list[str] = []

        def get_history(self, symbol, start, end, interval="1d"):
            self.calls.append(symbol)
            return super().get_history(symbol, start, end, interval)

    provider = Counting()
    service = DataService(
        ProviderRegistry({"synthetic": provider}),
        SnapshotCache(tmp_path / "cache"),
        today=lambda: date(2026, 1, 2),
    )
    start, end = date(2018, 1, 1), date(2023, 9, 29)
    expected = {s.symbol: s for s in generate_universe()}
    rup_a, rup_b = rup_pair()
    expected.update({rup_a.symbol: rup_a, rup_b.symbol: rup_b})
    first = {sym: service.load("synthetic", sym, start, end) for sym in expected}
    assert sorted(provider.calls) == sorted(expected)
    again = {sym: service.load("synthetic", sym, start, end) for sym in expected}
    assert len(provider.calls) == len(expected)  # nada se volvió a generar
    for sym, series in first.items():
        assert series.meta.snapshot_id and series.meta.snapshot_id.startswith("synthetic_")
        assert again[sym].meta.snapshot_id == series.meta.snapshot_id
        assert series.is_synthetic and series.meta.seed == 7
        pd.testing.assert_series_equal(series.close, expected[sym].close)
        replay = service.load_snapshot(series.meta.snapshot_id)
        pd.testing.assert_series_equal(replay.close, expected[sym].close)
        assert replay.meta.asset.name.startswith("SINTÉTICO — ")


# --------------------------------------------------------------------------- SINT-RUP


def test_sint_rup_beta_real_de_1_a_1_4_en_el_75_por_ciento():
    truth = beta_shift_truth()
    assert (truth.symbol_a, truth.symbol_b, truth.seed) == ("SINT-RUP-A", "SINT-RUP-B", 7)
    assert (truth.beta_before, truth.beta_after) == (1.0, 1.4)
    assert (truth.shift_fraction, truth.shift_index) == (0.75, 1125)
    assert (truth.ou_lambda, truth.ou_sigma) == (0.1, 0.004)
    a, b = rup_pair()
    la, lb = log_close(a), log_close(b)
    n = len(la)
    assert n == 1500 and a.data.index[truth.shift_index].date() == truth.shift_date
    # Dentro de la validación de 60/20/20 (y no en la prueba).
    split = compute_split(a.data.index)
    assert split.n_train <= truth.shift_index < split.n_train + split.n_validation
    # Con los α y β reales de cada tramo, el residuo es el MISMO OU en todo el periodo: el del
    # par cointegrado con los mismos parámetros (mismas extracciones del RNG) …
    s = truth.shift_index
    alpha = np.where(np.arange(n) < s, truth.alpha_before, truth.alpha_after)
    beta = np.where(np.arange(n) < s, truth.beta_before, truth.beta_after)
    residual = la - alpha - beta * lb
    same = SyntheticPairParams(scenario=SyntheticScenario.COINTEGRATED, ou_sigma=0.004)
    coi_a, coi_b = generate_pair(same)
    np.testing.assert_allclose(lb, log_close(coi_b), rtol=0, atol=0)
    np.testing.assert_allclose(residual, log_close(coi_a) - log_close(coi_b), atol=1e-12)
    np.testing.assert_array_equal(la[:s], log_close(coi_a)[:s])
    # … y α′ evita el salto de precio: el día del cambio A se mueve como antes (≈ β′·Δlog B).
    assert truth.alpha_after == pytest.approx((1.0 - 1.4) * lb[s - 1])  # α + (β − β′)·log B
    assert abs(la[s] - la[s - 1]) < 0.05
    # Las regresiones de cada lado recuperan los β reales.
    assert ols_beta(la[:s], lb[:s]) == pytest.approx(1.0, abs=0.05)
    assert ols_beta(la[s:], lb[s:]) == pytest.approx(1.4, abs=0.05)
    # Con el β fijo de antes del cambio, el spread deriva con log B tras el cambio.
    drift = (la - lb)[s:] - (la - lb)[s - 1]
    np.testing.assert_allclose(
        drift, 0.4 * (lb[s:] - lb[s - 1]) + residual[s:] - residual[s - 1], rtol=0, atol=1e-12
    )


def test_sint_rup_por_el_proveedor_y_como_ejemplo():
    provider = SyntheticProvider()
    a, b = rup_pair()
    got_a = provider.get_history("SINT-RUP-A", FAR_START, FAR_END)
    got_b = provider.get_history("sint-rup-b", FAR_START, FAR_END)
    pd.testing.assert_frame_equal(got_a.data, a.data)
    pd.testing.assert_frame_equal(got_b.data, b.data)
    assert hashlib.sha256(series_text(got_a)).hexdigest() == RUP_A_SHA256
    for series in (got_a, got_b):
        assert series.is_synthetic and series.meta.price_type == PriceType.SYNTHETIC
        assert series.meta.asset.name.startswith("SINTÉTICO — Par con cambio de β, serie ")
        assert series.meta.seed == 7 and "semilla 7" in series.meta.source_note
        assert "β pasa a β′ = 1,4" in series.meta.source_note
        assert "sesión 1.126 (2022-04-25, el 75 % de la muestra)" in series.meta.source_note
        assert "σ = 0,004" in series.meta.source_note
    example = {p.key: p for p in PRESET_PAIRS}["sint_rup"]
    assert (example.provider, example.symbol_a, example.symbol_b) == (
        "synthetic",
        "SINT-RUP-A",
        "SINT-RUP-B",
    )
    assert example.synthetic and example.title.startswith("SINTÉTICO — ")


def test_sint_rup_con_evidencia_y_permiso_para_operar_en_formacion():
    """El cambio cae en la validación: la formación es un par cointegrado normal (✅ y OU
    válido), así que la recalibración (WP3) se puede aplicar."""
    from mrlab.analysis.pair_pipeline import PairStatus, analyze_pair

    an = analyze_pair(*rup_pair())
    assert an.status == PairStatus.EVIDENCE, [c.message for c in an.causes]
    assert an.strategy_allowed


def test_preset_del_universo_sintetico():
    assert PRESET_UNIVERSES == [SYNTHETIC_UNIVERSE]
    assert SYNTHETIC_UNIVERSE.provider == "synthetic" and SYNTHETIC_UNIVERSE.synthetic
    assert SYNTHETIC_UNIVERSE.symbols == list(UNIVERSE_SYMBOLS)
    assert SYNTHETIC_UNIVERSE.title == "SINTÉTICO — universo de demostración (14 series)"
    text = (SYNTHETIC_UNIVERSE.title + " " + SYNTHETIC_UNIVERSE.description).lower()
    for banned in ("rentable", "ganadora", "óptimo", "mejores", "recomendado", "oportunidad"):
        assert banned not in text


# --------------------------------------------------------------------------- escenario «cambio de β»


def test_escenario_cambio_de_beta_con_parametros_del_usuario():
    params = SyntheticPairParams(scenario=SyntheticScenario.BETA_SHIFT, seed=3)
    effective = effective_params(params)
    assert (effective.beta_after, effective.shift_fraction) == (1.4, 0.75)
    assert (effective.ou_lambda, effective.ou_sigma) == (0.1, 0.004)
    assert shift_index(params) == 1125
    own = SyntheticPairParams(
        scenario="cambio_beta", seed=3, beta=0.8, beta_after=1.2, shift_fraction=0.5, n_obs=400
    )
    assert shift_index(own) == 200
    truth = beta_shift_truth(own)
    assert (truth.beta_before, truth.beta_after, truth.shift_index) == (0.8, 1.2, 200)
    sym_a, sym_b = SyntheticProvider().register(own)
    assert sym_a == truth.symbol_a and sym_b == truth.symbol_b
    assert user_prefix(own) != user_prefix(params)
    a, b = generate_pair(own)
    la, lb = log_close(a), log_close(b)
    assert ols_beta(la[200:], lb[200:]) == pytest.approx(1.2, abs=0.1)
    assert "usuario" in a.meta.asset.name and "cambio de β" in a.meta.asset.name


@pytest.mark.parametrize(
    "params",
    [
        SyntheticPairParams(scenario=SyntheticScenario.BETA_SHIFT, shift_fraction=1.0),
        SyntheticPairParams(scenario=SyntheticScenario.BETA_SHIFT, shift_fraction=0.0),
        SyntheticPairParams(scenario=SyntheticScenario.BETA_SHIFT, shift_fraction=float("nan")),
        SyntheticPairParams(scenario=SyntheticScenario.BETA_SHIFT, beta_after=float("inf")),
        SyntheticPairParams(scenario=SyntheticScenario.BETA_SHIFT, shift_fraction=0.1, n_obs=5),
        SyntheticPairParams(scenario=SyntheticScenario.COINTEGRATED, beta_after=1.4),
        SyntheticPairParams(scenario=SyntheticScenario.INDEPENDENT, shift_fraction=0.5),
    ],
)
def test_parametros_del_cambio_de_beta_invalidos(params):
    with pytest.raises(ConfigError) as exc_info:
        generate_pair(params)
    assert exc_info.value.code == "PARAMETROS_SINTETICOS_INVALIDOS"
    assert "no válidos" in exc_info.value.message


def test_solo_el_cambio_de_beta_tiene_sesion_de_cambio():
    with pytest.raises(ConfigError) as exc_info:
        shift_index(SyntheticPairParams())
    assert exc_info.value.code == "PARAMETROS_SINTETICOS_INVALIDOS"
    with pytest.raises(ConfigError):
        beta_shift_truth(SyntheticPairParams(scenario=SyntheticScenario.INDEPENDENT))
