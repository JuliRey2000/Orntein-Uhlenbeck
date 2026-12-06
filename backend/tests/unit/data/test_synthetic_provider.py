"""Proveedor SINTÉTICO: determinismo, etiquetas y propiedades estadísticas por escenario."""

from __future__ import annotations

import hashlib
import json
import re
from datetime import date

import numpy as np
import pandas as pd
import pytest
from statsmodels.tsa.stattools import coint

from mrlab.data.providers.synthetic import (
    ALL_PRESET_SYMBOLS,
    PRESET_SYMBOLS,
    UNIVERSE_SIZE,
    SyntheticPairParams,
    SyntheticProvider,
    SyntheticScenario,
    effective_params,
    generate_pair,
    preset_params,
)
from mrlab.domain.errors import ConfigError, ProviderError
from mrlab.domain.models import AssetClass, DataOrigin, PriceType


def log_prices(params: SyntheticPairParams) -> tuple[np.ndarray, np.ndarray]:
    a, b = generate_pair(params)
    return np.log(a.close.to_numpy()), np.log(b.close.to_numpy())


def eg_pvalue(y: np.ndarray, x: np.ndarray) -> float:
    return float(coint(y, x, trend="c", maxlag=12, autolag="aic")[1])


def return_corr(la: np.ndarray, lb: np.ndarray) -> float:
    return float(np.corrcoef(np.diff(la), np.diff(lb))[0, 1])


def test_same_seed_same_data_different_seed_different_data():
    p = SyntheticPairParams(seed=11)
    a1, b1 = generate_pair(p)
    a2, b2 = generate_pair(SyntheticPairParams(seed=11))
    pd.testing.assert_frame_equal(a1.data, a2.data)
    pd.testing.assert_frame_equal(b1.data, b2.data)
    a3, _ = generate_pair(SyntheticPairParams(seed=12))
    assert not np.allclose(a1.close.to_numpy(), a3.close.to_numpy())


@pytest.mark.parametrize("scenario", list(SyntheticScenario))
def test_series_are_always_labelled_synthetic(scenario):
    a, b = generate_pair(SyntheticPairParams(scenario=scenario, n_obs=300))
    for s in (a, b):
        assert s.is_synthetic and s.meta.asset.origin == DataOrigin.SYNTHETIC
        assert s.meta.price_type == PriceType.SYNTHETIC
        assert s.meta.asset.name.startswith("SINTÉTICO — ")
        assert s.meta.source_note.startswith("SINTÉTICO")
        assert "semilla 7" in s.meta.source_note
        assert any("SINTÉTICOS" in n for n in s.meta.asset.notes)
        assert s.meta.retrieved_at is None
        assert s.meta.asset.currency == "USD" and s.meta.asset.asset_class == AssetClass.EQUITY
        assert s.meta.provider == "synthetic"
        idx = s.data.index
        assert len(idx) == 300 and (idx.day_of_week < 5).all() and idx.is_unique
        assert idx.name == "date" and (s.close > 0).all()


def test_source_note_is_readable_spanish_with_every_parameter():
    """Conocido de la fase 3: la nota terminaba con el JSON de los parámetros y números con
    punto («λ=0.1»). Ahora es legible (G106) y sigue llevando todos los parámetros efectivos."""
    a, _ = generate_pair(SyntheticPairParams(ou_sigma=0.02, n_obs=1500, x0=0.05))
    note = a.meta.source_note
    assert "λ = 0,1; μ = 0; σ = 0,02; X₀ = 0,05" in note
    assert "semilla 7; 1.500 sesiones desde el 2018-01-01" in note
    assert "α = 0; β = 1" in note and "deriva 0,0002; volatilidad 0,01" in note
    assert "{" not in note and "0.1" not in note
    _, b = generate_pair(
        SyntheticPairParams(scenario=SyntheticScenario.CORRELATED_NOT_COINTEGRATED, rho=0.85)
    )
    assert "ρ = 0,85" in b.meta.source_note
    assert "A: precio inicial 100; deriva 0,0002; volatilidad 0,01" in b.meta.source_note


def test_source_note_is_not_part_of_the_snapshot_identity():
    """La nota es solo presentación: cambiar su redacción no cambia el id ni el hash de la
    instantánea (caché, run_config.json y reproducción quedan igual)."""
    from mrlab.data.cache import make_snapshot_id, snapshot_hash

    a, _ = generate_pair(SyntheticPairParams())
    other = a.meta.model_copy(update={"source_note": "otra redacción"})
    assert make_snapshot_id(a.meta, a.data) == make_snapshot_id(other, a.data)
    assert snapshot_hash(a.meta, a.data) == snapshot_hash(other, a.data)


def test_cointegrated_identity_and_ou_spread():
    p = SyntheticPairParams(alpha=0.3, beta=1.5, x0=0.05, ou_mu=0.0)
    la, lb = log_prices(p)
    x = la - 0.3 - 1.5 * lb
    assert x[0] == pytest.approx(0.05)
    assert lb[0] == pytest.approx(np.log(100.0))
    # AR(1) del spread ≈ e^{−λ}: es un OU (transición exacta), no un paseo aleatorio
    b_hat = np.polyfit(x[:-1], x[1:], 1)[0]
    assert abs(b_hat - np.exp(-0.1)) < 0.04


def test_cointegrated_scenario_is_detected():
    la, lb = log_prices(SyntheticPairParams(scenario=SyntheticScenario.COINTEGRATED, n_obs=1500))
    assert eg_pvalue(la, lb) < 0.01


def test_correlated_not_cointegrated_scenario():
    la, lb = log_prices(
        SyntheticPairParams(scenario=SyntheticScenario.CORRELATED_NOT_COINTEGRATED, n_obs=1500)
    )
    assert return_corr(la, lb) > 0.8
    assert eg_pvalue(la, lb) > 0.05
    assert eg_pvalue(lb, la) > 0.05


def test_cointegrated_low_correlation_scenario():
    la, lb = log_prices(
        SyntheticPairParams(scenario=SyntheticScenario.COINTEGRATED_LOW_CORRELATION, n_obs=1500)
    )
    assert return_corr(la, lb) < 0.5
    assert eg_pvalue(la, lb) < 0.05


def test_independent_scenario_has_low_correlation():
    la, lb = log_prices(SyntheticPairParams(scenario=SyntheticScenario.INDEPENDENT, n_obs=1500))
    assert abs(return_corr(la, lb)) < 0.2


def test_scenario_defaults_only_fill_unset_fields():
    implicit = effective_params(
        SyntheticPairParams(scenario=SyntheticScenario.COINTEGRATED_LOW_CORRELATION)
    )
    assert (implicit.b_vol, implicit.ou_sigma, implicit.ou_lambda) == (0.01, 0.03, 0.5)
    explicit = effective_params(
        SyntheticPairParams(scenario=SyntheticScenario.COINTEGRATED_LOW_CORRELATION, b_vol=0.004)
    )
    assert explicit.b_vol == 0.004 and explicit.ou_sigma == 0.03
    assert effective_params(SyntheticPairParams()).ou_sigma == 0.01


@pytest.mark.parametrize(
    "params",
    [
        SyntheticPairParams(n_obs=1),
        SyntheticPairParams(ou_lambda=0.0),
        SyntheticPairParams(ou_sigma=-0.01),
        SyntheticPairParams(b_start_price=0.0),
        SyntheticPairParams(scenario=SyntheticScenario.CORRELATED_NOT_COINTEGRATED, rho=1.5),
        SyntheticPairParams(b_vol=float("nan")),
    ],
)
def test_invalid_parameters_are_rejected_in_spanish(params):
    with pytest.raises(ConfigError) as exc_info:
        generate_pair(params)
    assert exc_info.value.code == "PARAMETROS_SINTETICOS_INVALIDOS"
    assert "no válidos" in exc_info.value.message


# --------------------------------------------------------------------------- proveedor


def test_trimming_by_range_does_not_change_values():
    provider = SyntheticProvider()
    full = provider.get_history("SINT-COI-A", date(2000, 1, 1), date(2100, 1, 1))
    part = provider.get_history("SINT-COI-A", date(2019, 3, 1), date(2019, 6, 28))
    assert full.meta.n_obs == 1500
    assert part.data.index.min() >= pd.Timestamp("2019-03-01")
    assert part.data.index.max() <= pd.Timestamp("2019-06-28")
    pd.testing.assert_frame_equal(part.data, full.data.loc[part.data.index])
    assert part.meta.requested_start == date(2019, 3, 1)
    assert part.meta.coverage_start == part.data.index.min().date()
    assert part.meta.n_obs == len(part.data)


@pytest.mark.parametrize("prefix", list(PRESET_SYMBOLS))
def test_preset_symbols_are_fixed_with_seed_7(prefix):
    provider = SyntheticProvider()
    expected_a, expected_b = generate_pair(preset_params(prefix), symbol_prefix=prefix)
    a = provider.get_history(f"{prefix}-A", date(2000, 1, 1), date(2100, 1, 1))
    b = provider.get_history(f"{prefix.lower()}-b", date(2000, 1, 1), date(2100, 1, 1))
    assert preset_params(prefix).seed == 7
    assert a.symbol == f"{prefix}-A" and b.symbol == f"{prefix}-B"
    pd.testing.assert_frame_equal(a.data, expected_a.data)
    pd.testing.assert_frame_equal(b.data, expected_b.data)
    assert provider.get_metadata(f"{prefix}-A").name.startswith("SINTÉTICO — ")


def test_user_symbols_are_deterministic():
    params = SyntheticPairParams(
        scenario=SyntheticScenario.CORRELATED_NOT_COINTEGRATED, seed=3, rho=0.7
    )
    sym_a, sym_b = SyntheticProvider().register(params)
    again = SyntheticProvider().register(
        SyntheticPairParams(scenario="correlado_no_cointegrado", seed=3, rho=0.7)
    )
    assert (sym_a, sym_b) == again
    assert re.fullmatch(r"SINT-U[0-9A-F]{8}-A", sym_a) and sym_b == sym_a[:-1] + "B"
    canonical = json.dumps(
        effective_params(params).model_dump(mode="json"), sort_keys=True, separators=(",", ":")
    )
    assert sym_a[6:14] == hashlib.sha256(canonical.encode()).hexdigest()[:8].upper()
    other, _ = SyntheticProvider().register(SyntheticPairParams(seed=4))
    assert other != sym_a


def test_registered_pair_matches_generate_pair():
    provider = SyntheticProvider()
    params = SyntheticPairParams(seed=21, n_obs=400)
    sym_a, _ = provider.register(params)
    expected, _ = generate_pair(params)
    got = provider.get_history(sym_a, date(2000, 1, 1), date(2100, 1, 1))
    assert expected.symbol == sym_a
    pd.testing.assert_frame_equal(got.data, expected.data)
    assert "usuario" in got.meta.asset.name


def test_unknown_symbol_or_empty_range():
    provider = SyntheticProvider()
    for symbol in ("SINT-XYZ-A", "SINT-COI", "KO"):
        with pytest.raises(ProviderError) as exc_info:
            provider.get_history(symbol, date(2018, 1, 1), date(2020, 1, 1))
        assert exc_info.value.code == "SIMBOLO_SIN_DATOS"
        assert "SINT-COI-A/B" in exc_info.value.message
    with pytest.raises(ProviderError) as exc_info:
        provider.get_history("SINT-COI-A", date(1990, 1, 1), date(1990, 12, 31))
    assert exc_info.value.code == "SIMBOLO_SIN_DATOS"


def test_search_over_presets_and_registered():
    provider = SyntheticProvider()
    # Fase 4: también el par SINT-RUP y las 14 series del universo SINT-UNI.
    assert len(provider.search("")) == 2 * len(ALL_PRESET_SYMBOLS) + UNIVERSE_SIZE
    assert [a.symbol for a in provider.search("sint-coi")] == ["SINT-COI-A", "SINT-COI-B"]
    assert {a.symbol for a in provider.search("baja correlación")} == {"SINT-CBC-A", "SINT-CBC-B"}
    sym_a, _ = provider.register(SyntheticPairParams(seed=99))
    assert [a.symbol for a in provider.search(sym_a[:10].lower())] == [sym_a, sym_a[:-1] + "B"]


def test_seed_is_recorded_in_series_metadata():
    """Hallazgo de la revisión: la semilla solo aparecía como texto libre."""
    a, b = generate_pair(SyntheticPairParams(seed=11, n_obs=50))
    assert a.meta.seed == 11 and b.meta.seed == 11
    preset = SyntheticProvider().get_history("SINT-CBC-A", date(2000, 1, 1), date(2100, 1, 1))
    assert preset.meta.seed == 7


# --------------------------------------------------------------------------- preset SINT-CBC
# Hallazgo de la revisión: el preset «cointegrado con baja correlación» daba
# ⚠️ Supuestos dudosos (serie A «ambigua»), contra lo que explica MATEMATICAS §2.2.


def _cbc_analysis(seed: int):
    from mrlab.analysis.pair_pipeline import analyze_pair

    params = SyntheticPairParams(scenario=SyntheticScenario.COINTEGRATED_LOW_CORRELATION, seed=seed)
    return analyze_pair(*generate_pair(params, symbol_prefix="SINT-CBC"))


def test_preset_cbc_is_cointegrated_with_low_correlation():
    from mrlab.analysis.pair_pipeline import PairStatus
    from mrlab.stats.integration import integration_tests

    provider = SyntheticProvider()
    a = provider.get_history("SINT-CBC-A", date(2000, 1, 1), date(2100, 1, 1))
    b = provider.get_history("SINT-CBC-B", date(2000, 1, 1), date(2100, 1, 1))
    n_train = int(np.floor(len(a.data) * 0.6))  # muestra de formación por defecto (60 %)
    la = np.log(a.close.to_numpy()[:n_train])
    lb = np.log(b.close.to_numpy()[:n_train])

    assert integration_tests(la, "SINT-CBC-A").classification == "compatible_I1"
    assert integration_tests(lb, "SINT-CBC-B").classification == "compatible_I1"
    assert min(eg_pvalue(la, lb), eg_pvalue(lb, la)) < 0.01
    assert return_corr(la, lb) < 0.5

    from mrlab.analysis.pair_pipeline import analyze_pair

    an = analyze_pair(a, b)
    assert an.status == PairStatus.EVIDENCE, [c.message for c in an.causes]
    assert an.correlation_train is not None and an.correlation_train < 0.5
    assert an.ou is not None and an.ou.valid and 1.0 <= an.ou.half_life <= 126.0


@pytest.mark.slow
def test_cbc_scenario_defaults_work_for_most_seeds():
    """Con los valores por defecto antiguos solo 10 de 30 semillas daban ✅; ahora 22.

    Las que fallan lo hacen sobre todo porque el paseo aleatorio B sale «ambiguo» en
    ADF + KPSS (le pasa a ~10 % de los paseos puros con la regla E2 al 5 %).
    """
    from mrlab.analysis.pair_pipeline import PairStatus

    results = [_cbc_analysis(seed) for seed in range(1, 31)]
    ok = sum(an.status == PairStatus.EVIDENCE for an in results)
    assert ok >= 20, f"solo {ok}/30 semillas con ✅"
    assert all(an.correlation_train < 0.5 for an in results)
