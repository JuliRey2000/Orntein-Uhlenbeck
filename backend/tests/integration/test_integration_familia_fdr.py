"""Familia FDR de un universo en el análisis de un par (fase 4, decisiones H1, H2, H9 y H11).

``apply_evidence_family`` re-decide solo la evidencia de un par ya analizado con la familia del
universo; ``analyze_pair`` lee ``AnalysisConfig.fdr_family``; ``run_pair`` da el estado del
universo o ``FAMILIA_FDR_NO_COINCIDE``; la caché de integración y la estabilidad OU aplazada no
cambian ningún resultado.
"""

from __future__ import annotations

import itertools

import numpy as np
import pytest
from conftest import cointegrated_log_prices, make_series
from integration_helpers import StubData, stub_config

from mrlab.analysis import pair_pipeline
from mrlab.analysis.pair_pipeline import (
    AnalysisConfig,
    Cause,
    FdrFamily,
    IntegrationCache,
    PairStatus,
    add_discard_reasons,
    analyze_pair,
    apply_evidence_family,
    complete_ou_stability,
)
from mrlab.analysis.runner import FAMILY_NOTE, run_pair
from mrlab.data.providers.synthetic import generate_universe
from mrlab.domain.errors import ConfigError, DataError
from mrlab.stats.cointegration import DIRECTION_ORDER
from mrlab.stats.multitest import adjust_pvalues, family_order

#: Velocidad de reversión de los 20 pares: de casi un paseo aleatorio a un OU claro, para que
#: haya p-values en la zona en que la familia del universo cambia la decisión.
LAMBDAS = np.geomspace(0.02, 0.09, 20)
#: Pares sin ninguna señal (p = 1 en las dos direcciones) que completan la familia: m = 140.
N_SIN_SENAL = 50
RANKING_HASH = "ab" * 32

#: Campos que la familia puede cambiar y que deben coincidir con ``analyze_pair(family_pvalues)``.
CAMPOS = (
    "status",
    "causes",
    "discard_reasons",
    "illustrative_reasons",
    "illustrative_only",
    "illustrative_banner",
    "strategy_allowed",
    "warnings",
    "eg_decision",
    "eg_p_adjusted",
    "chosen_direction",
    "direction_was_auto",
)


def par_sintetico(i: int):
    log_a, log_b = cointegrated_log_prices(n=1000, seed=100 + i, lam=float(LAMBDAS[i]), sigma=0.01)
    return (
        make_series(np.exp(log_a), symbol=f"F{i:02d}A"),
        make_series(np.exp(log_b), symbol=f"F{i:02d}B"),
    )


def p_propios(an) -> tuple[float, float]:
    return tuple(an.eg[d].pvalue for d in DIRECTION_ORDER)


@pytest.fixture(scope="module")
def universo():
    """20 pares sintéticos analizados con su familia propia (m = 2) y la familia del universo."""
    pares = [par_sintetico(i) for i in range(len(LAMBDAS))]
    analisis = [analyze_pair(a, b) for a, b in pares]
    familia = [p_propios(an) for an in analisis] + [(1.0, 1.0)] * N_SIN_SENAL
    return pares, analisis, familia


def mismos_campos(nuevo, referencia) -> None:
    for campo in CAMPOS:
        assert getattr(nuevo, campo) == getattr(referencia, campo), campo


# --------------------------------------------------------------------------- obligatoria


def test_apply_evidence_family_igual_campo_a_campo_que_analyze_pair_con_la_familia(universo):
    """Obligatoria (FDR): en 20 pares sintéticos, ``apply_evidence_family`` coincide campo a
    campo con ``analyze_pair(family_pvalues=…)`` (estado, causas, descartes, ilustrativo,
    permiso para operar, avisos y ``eg_decision``), con al menos 3 cambios de estado respecto
    a m = 2. La dirección y el OU no cambian, y el p ajustado es el de BH sobre toda la familia."""
    pares, analisis, familia = universo
    _, ajustados = adjust_pvalues(family_order(familia))
    cambios = 0
    for i, ((a, b), an) in enumerate(zip(pares, analisis, strict=True)):
        fam = family_order(familia, i)
        nuevo = apply_evidence_family(an, fam)
        referencia = analyze_pair(a, b, family_pvalues=fam)
        mismos_campos(nuevo, referencia)
        assert nuevo.eg_decision.family_size == 2 * (len(LAMBDAS) + N_SIN_SENAL)
        for k, d in enumerate(DIRECTION_ORDER):
            assert nuevo.eg_p_adjusted[d] == ajustados[2 * i + k]
        # La dirección y el OU no dependen de la familia.
        assert nuevo.chosen_direction == an.chosen_direction == referencia.chosen_direction
        assert nuevo.ou == an.ou == referencia.ou
        assert nuevo.hedge == referencia.hedge and nuevo.stability == referencia.stability
        assert nuevo.spread is an.spread and nuevo.spread.equals(referencia.spread)
        assert nuevo.zscore is an.zscore
        assert (nuevo.zscore is None) == (referencia.zscore is None)
        assert nuevo.zscore is None or nuevo.zscore.equals(referencia.zscore)
        assert nuevo.ou_stability == referencia.ou_stability
        cambios += nuevo.status != an.status
    assert cambios >= 3


# --------------------------------------------------------------------------- detalles


def test_apply_evidence_family_no_modifica_el_analisis_recibido(universo):
    pares, analisis, familia = universo
    i = next(k for k, an in enumerate(analisis) if an.strategy_allowed)
    an = analisis[i]
    antes = {campo: getattr(an, campo) for campo in CAMPOS}
    nuevo = apply_evidence_family(an, family_order(familia, i))
    assert nuevo is not an
    for campo, valor in antes.items():
        assert getattr(an, campo) == valor, campo
    assert an.eg_decision.family_size == 2


def test_con_la_familia_propia_se_reproduce_el_estado_con_m_2(universo):
    """Con la familia de 2 p-values (el propio par) el estado y las causas son los de m = 2."""
    pares, analisis, _ = universo
    for (a, b), an in list(zip(pares, analisis, strict=True))[:6]:
        propia = list(p_propios(an))
        nuevo = apply_evidence_family(an, propia)
        mismos_campos(nuevo, analyze_pair(a, b, family_pvalues=propia))
        assert (nuevo.status, nuevo.causes, nuevo.discard_reasons) == (
            an.status,
            an.causes,
            an.discard_reasons,
        )
        assert nuevo.eg_p_adjusted == an.eg_p_adjusted and nuevo.warnings == an.warnings


def test_las_razones_tardias_se_conservan(universo):
    """Las razones de ``add_discard_reasons`` (p. ej. del runner) sobreviven a la re-decisión."""
    pares, analisis, familia = universo
    i = next(k for k, an in enumerate(analisis) if an.strategy_allowed)
    (a, b), fam = pares[i], family_order(familia, i)
    tardia = Cause(code="COSTES_SUPERAN_BRUTO", status=None, message="Costes de prueba.")
    an = analyze_pair(a, b)
    add_discard_reasons(an, [tardia])
    nuevo = apply_evidence_family(an, fam)
    referencia = analyze_pair(a, b, family_pvalues=fam)
    add_discard_reasons(referencia, [tardia])
    mismos_campos(nuevo, referencia)
    assert tardia in nuevo.discard_reasons and "Costes de prueba." in nuevo.illustrative_banner


def test_un_par_bloqueado_con_engle_granger_sigue_bloqueado(universo, monkeypatch):
    """Un ⛔ ``CALCULO_NO_POSIBLE`` posterior a Engle–Granger entra en la familia (H1): solo
    cambia su ``eg_decision``; el estado sigue siendo ⛔ (precedencia E6)."""
    pares, _, familia = universo

    def falla(*args, **kwargs):
        raise DataError("Serie de formación degenerada (forzado en la prueba).")

    monkeypatch.setattr(pair_pipeline, "fit_ou", falla)
    (a, b), fam = pares[5], family_order(familia, 5)
    an = analyze_pair(a, b)
    assert an.status == PairStatus.INSUFFICIENT_DATA and an.eg_decision is not None
    assert "CALCULO_NO_POSIBLE" in [c.code for c in an.causes]
    nuevo = apply_evidence_family(an, fam)
    mismos_campos(nuevo, analyze_pair(a, b, family_pvalues=fam))
    assert nuevo.status == PairStatus.INSUFFICIENT_DATA
    assert nuevo.eg_decision.family_size == len(fam)


def test_familia_que_no_corresponde_al_par(universo):
    pares, analisis, familia = universo
    an = analisis[3]
    otra = family_order(familia, 4)  # empieza por los p-values de OTRO par
    with pytest.raises(ConfigError) as err:
        apply_evidence_family(an, otra)
    assert err.value.code == "FAMILIA_FDR_NO_COINCIDE"
    assert "family_pvalues" in err.value.message
    with pytest.raises(ConfigError) as err:
        analyze_pair(*pares[3], family_pvalues=otra)
    assert err.value.code == "FAMILIA_FDR_NO_COINCIDE"


def test_un_par_sin_engle_granger_no_puede_entrar_en_la_familia():
    log_a, log_b = cointegrated_log_prices(n=400, seed=1)
    a = make_series(np.exp(log_a), symbol="AAA")
    b = make_series(np.exp(log_b), symbol="BBB")
    an = analyze_pair(a, b)  # 240 observaciones en formación < 500: ⛔ antes de las pruebas
    assert an.status == PairStatus.INSUFFICIENT_DATA and an.eg_decision is None
    with pytest.raises(ConfigError) as err:
        apply_evidence_family(an, [0.01, 0.02, 1.0, 1.0])
    assert err.value.code == "FAMILIA_FDR_NO_COINCIDE"
    assert "AAA/BBB" in err.value.message and "⛔" in err.value.message


# --------------------------------------------------------------------------- fdr_family


def config_con_familia(fam: list[float]) -> AnalysisConfig:
    return AnalysisConfig(fdr_family=FdrFamily(ranking_hash=RANKING_HASH, pvalues=tuple(fam)))


def test_analyze_pair_lee_la_familia_de_la_configuracion(universo):
    pares, analisis, familia = universo
    i = next(k for k, an in enumerate(analisis) if an.strategy_allowed)
    fam = family_order(familia, i)
    desde_config = analyze_pair(*pares[i], config_con_familia(fam))
    mismos_campos(desde_config, analyze_pair(*pares[i], family_pvalues=fam))
    # family_pvalues explícito manda sobre la configuración.
    propio = list(p_propios(analisis[i]))
    mismos_campos(
        analyze_pair(*pares[i], config_con_familia(fam), family_pvalues=propio),
        analyze_pair(*pares[i], family_pvalues=propio),
    )


def test_run_pair_con_fdr_family_da_el_estado_del_universo(universo):
    pares, analisis, familia = universo
    i = next(
        k
        for k, an in enumerate(analisis)
        if apply_evidence_family(an, family_order(familia, k)).status != an.status
    )
    (a, b), fam = pares[i], family_order(familia, i)
    esperado = apply_evidence_family(analisis[i], fam)
    config = stub_config((a.symbol, b.symbol), analysis=config_con_familia(fam))
    result = run_pair(config, StubData([a, b]))
    assert result.analysis.status == esperado.status != analisis[i].status
    assert result.analysis.eg_decision == esperado.eg_decision
    assert result.analysis.eg_decision.family_size == len(fam)
    assert result.notes == [FAMILY_NOTE.format(n_pairs=len(fam) // 2, m=len(fam))]


def test_run_pair_con_p_propios_distintos_da_familia_fdr_no_coincide(universo):
    pares, analisis, familia = universo
    i = next(k for k, an in enumerate(analisis) if p_propios(an)[0] != p_propios(an)[1])
    (a, b) = pares[i]
    fam = family_order(familia, i)
    cambiada = [fam[1], fam[0], *fam[2:]]  # piernas en otro orden
    config = stub_config((a.symbol, b.symbol), analysis=config_con_familia(cambiada))
    with pytest.raises(ConfigError) as err:
        run_pair(config, StubData([a, b]))
    assert err.value.code == "FAMILIA_FDR_NO_COINCIDE"
    assert "analysis.fdr_family" in err.value.message and "fdr_family = null" in err.value.message
    assert err.value.details["campo"] == "analysis.fdr_family"


# --------------------------------------------------------------------------- caché y aplazado


def test_la_cache_de_integracion_da_resultados_identicos():
    """Cuatro series del universo sintético (6 pares): con caché, cada serie se prueba una vez
    y todo el análisis es idéntico al calculado sin caché."""
    series = generate_universe(7)[:4]
    cache = IntegrationCache()
    for a, b in itertools.combinations(series, 2):
        con = analyze_pair(a, b, integration_cache=cache)
        sin = analyze_pair(a, b)
        assert con.integration == sin.integration
        mismos_campos(con, sin)
        assert con.ou == sin.ou and con.ou_stability == sin.ou_stability
    assert (cache.misses, cache.hits, len(cache)) == (4, 8, 4)


def test_la_cache_no_reutiliza_una_formacion_distinta():
    """El mismo símbolo con otras fechas de formación es otra entrada de la caché."""
    a, b, c = generate_universe(7)[:3]
    recortada = c.with_data(c.data.iloc[5:])
    cache = IntegrationCache()
    analyze_pair(a, c, integration_cache=cache)
    analyze_pair(b, recortada, integration_cache=cache)
    assert cache.hits == 0 and cache.misses == 4


def test_estabilidad_ou_aplazada_da_el_mismo_resultado(universo):
    pares, analisis, _ = universo
    i = next(k for k, an in enumerate(analisis) if an.ou is not None and an.ou.valid)
    aplazado = analyze_pair(*pares[i], defer_ou_stability=True)
    assert aplazado.ou_stability is None
    mismos_campos(aplazado, analisis[i])
    calculada = complete_ou_stability(aplazado)
    assert calculada is aplazado.ou_stability
    assert calculada == analisis[i].ou_stability
    assert complete_ou_stability(aplazado) is calculada  # ya no está aplazada
    # Sin OU válido no hay nada que calcular.
    j = next(k for k, an in enumerate(analisis) if an.ou is None or not an.ou.valid)
    assert complete_ou_stability(analyze_pair(*pares[j], defer_ou_stability=True)) is None
