"""Familia de la corrección del ranking (decisiones H1, H2 y H35), clasificación (H4) y división
común del universo (H3), con análisis simulados: la parte pura de ``build_family``."""

from __future__ import annotations

import math
from types import SimpleNamespace

import numpy as np
import pandas as pd
import pytest
from conftest import make_series
from ranking_support import small_universe
from statsmodels.stats.multitest import multipletests

from mrlab.analysis import ranking
from mrlab.analysis.pair_pipeline import AnalysisConfig, PairStatus, analyze_pair
from mrlab.analysis.ranking import (
    UniverseCutDates,
    build_family,
    classify,
    family_exclusion_reason,
    universe_cut_dates,
)
from mrlab.backtest.split import SplitConfig
from mrlab.domain.errors import ConfigError, DataError
from mrlab.stats.cointegration import DIRECTION_ORDER
from mrlab.stats.multitest import family_order

AB, BA = DIRECTION_ORDER


def fake_analysis(
    p_ab: float,
    p_ba: float,
    *,
    stat_ab: float = -4.0,
    stat_ba: float = -4.0,
    status: PairStatus = PairStatus.INSUFFICIENT_EVIDENCE,
    allowed: bool = True,
    eg: bool = True,
):
    """Análisis mínimo con los campos que lee la familia."""
    results = {
        AB: SimpleNamespace(statistic=stat_ab, pvalue=p_ab, dependent="A", independent="B"),
        BA: SimpleNamespace(statistic=stat_ba, pvalue=p_ba, dependent="B", independent="A"),
    }
    chosen = AB if p_ab <= p_ba else BA
    return SimpleNamespace(
        eg=results if eg else {},
        eg_decision=SimpleNamespace(direction=chosen) if eg else None,
        chosen_direction=chosen if eg else None,
        causes=[SimpleNamespace(code="DATOS_INSUFICIENTES")] if not eg else [],
        status=status,
        strategy_allowed=allowed,
    )


@pytest.fixture
def families(monkeypatch):
    """Sustituye ``apply_evidence_family`` y guarda la familia que recibe cada par."""
    received: list[list[float]] = []

    def fake_apply(an, family):
        received.append(list(family))
        return SimpleNamespace(chosen_direction=an.chosen_direction, family=list(family))

    monkeypatch.setattr(ranking, "apply_evidence_family", fake_apply)
    return received


# --------------------------------------------------------------------------- familia


@pytest.mark.parametrize(("method", "sm_method"), [("bh", "fdr_bh"), ("by", "fdr_by")])
def test_ajuste_igual_a_statsmodels_en_orden_canonico(families, method, sm_method):
    """Obligatoria (unidad): el ajuste de la familia plana es el de ``multipletests``."""
    rng = np.random.default_rng(3)
    p = rng.uniform(0, 1, size=(12, 2)) ** 3
    analyses = [fake_analysis(a, b) for a, b in p]
    cfg = AnalysisConfig(fdr_method=method)
    fam = build_family(analyses, cfg)
    flat = [float(x) for pair in p for x in pair]
    assert fam.flat == flat and len(fam.flat) == 2 * len(analyses)
    expected = multipletests(flat, alpha=cfg.fdr_q, method=sm_method)[1]
    np.testing.assert_allclose(fam.adjusted, expected, rtol=0, atol=1e-15)
    # Cada par recibe la familia completa con sus dos p-values delante (orden de H2).
    pvalues = [tuple(x) for x in p]
    assert families == [family_order(pvalues, own=k) for k in range(len(analyses))]


def test_ejemplo_de_matematicas_5_6(families):
    """(0,001; 0,02) solo: p ajustado 0,002 (m = 2). Con 130 p-values = 1: 0,132 (m = 132)."""
    alone = build_family([fake_analysis(0.001, 0.02)], AnalysisConfig())
    assert alone.adjusted[0] == pytest.approx(0.002, abs=1e-15)
    crowd = [fake_analysis(0.001, 0.02)] + [fake_analysis(1.0, 1.0) for _ in range(65)]
    fam = build_family(crowd, AnalysisConfig())
    assert len(fam.flat) == 132
    assert fam.adjusted[0] == pytest.approx(0.132, abs=1e-15)


def test_exclusiones_con_su_motivo(families):
    analyses = [
        fake_analysis(0.01, 0.02),  # 0: entra
        fake_analysis(0.0, 0.0, eg=False),  # 1: ⛔ sin Engle–Granger
        fake_analysis(0.0, 0.0, stat_ab=-math.inf, stat_ba=-math.inf),  # 2: colineal
        fake_analysis(math.nan, 0.5),  # 3: p no calculable
        fake_analysis(0.2, 1.5),  # 4: p fuera de [0, 1]
        fake_analysis(0.2, 0.3, stat_ba=math.nan),  # 5: estadístico no finito
        None,  # 6: el cálculo falló (H35)
        fake_analysis(
            0.03, 0.04, status=PairStatus.INSUFFICIENT_DATA, allowed=False
        ),  # 7: ⛔ con EG
    ]
    failures = {6: ("CALCULO_NO_POSIBLE", "No se pudo completar el análisis (forzado).")}
    fam = build_family(analyses, AnalysisConfig(), failures=failures)
    assert fam.members == [0, 7]
    assert len(fam.flat) == 4  # m = 2 × (pares de la familia)
    codes = {i: code for i, (code, _) in fam.excluded.items()}
    assert codes == {
        1: "SIN_ENGLE_GRANGER",
        2: "SERIES_COLINEALES",
        3: "P_NO_CALCULABLE",
        4: "P_NO_CALCULABLE",
        5: "P_NO_CALCULABLE",
        6: "CALCULO_NO_POSIBLE",
    }
    assert fam.excluded[3][1] == (
        "Engle–Granger no dio un p válido para este par; no entra en la corrección."
    )
    assert "DATOS_INSUFICIENTES" in fam.excluded[1][1]
    assert fam.excluded[6][1] == "No se pudo completar el análisis (forzado)."
    assert set(fam.redecided) == {0, 7}


def test_fallo_sin_motivo_explicito(families):
    fam = build_family([None, fake_analysis(0.01, 0.02)], AnalysisConfig())
    code, message = fam.excluded[0]
    assert code == "CALCULO_NO_POSIBLE"
    assert "el cálculo numérico falló en este par" in message


def test_familia_vacia(families):
    fam = build_family([None, fake_analysis(0.0, 0.0, eg=False)], AnalysisConfig())
    assert fam.members == [] and fam.flat == [] and len(fam.adjusted) == 0


def test_exclusiones_con_analisis_reales():
    u = small_universe()
    ko = u["KO"]
    eur = make_series(
        ko.data["close"].to_numpy() * 1.1, symbol="EURX", currency="EUR", start="2016-01-04"
    )
    doble = make_series(ko.data["close"].to_numpy() * 2, symbol="KO2", start="2016-01-04")
    assert family_exclusion_reason(analyze_pair(ko, u["PEP"])) is None
    code, message = family_exclusion_reason(analyze_pair(ko, eur))
    assert code == "SIN_ENGLE_GRANGER" and "MONEDA_DISTINTA" in message
    code, message = family_exclusion_reason(analyze_pair(ko, doble))
    assert code == "SERIES_COLINEALES" and "−∞" in message


# --------------------------------------------------------------------------- clasificación


def test_clasificacion():
    ok = fake_analysis(0.001, 0.5, status=PairStatus.EVIDENCE)
    assert classify(ok, in_family=True) == "clasificado"
    assert classify(ok, in_family=False) == "descartado"
    bloqueado = fake_analysis(0.001, 0.5, status=PairStatus.EVIDENCE, allowed=False)
    assert classify(bloqueado, in_family=True) == "descartado"
    for status in (
        PairStatus.INSUFFICIENT_EVIDENCE,
        PairStatus.DOUBTFUL_ASSUMPTIONS,
        PairStatus.UNSTABLE,
        PairStatus.INSUFFICIENT_DATA,
    ):
        assert classify(fake_analysis(0.001, 0.5, status=status), in_family=True) == "descartado"


# --------------------------------------------------------------------------- división común


def _idx(start: str, n: int) -> pd.DatetimeIndex:
    return pd.bdate_range(start, periods=n)


def test_division_comun_sobre_la_interseccion():
    dated = [("AAA", _idx("2016-01-04", 1200)), ("BBB", _idx("2016-03-01", 1100))]
    cut = universe_cut_dates(dated, SplitConfig(), 500)
    common = dated[0][1].intersection(dated[1][1])
    assert cut.index.equals(common)
    assert cut.cut_dates.universe_start == common[0].date()
    assert cut.cut_dates.universe_end == common[-1].date()
    n = len(common)
    assert cut.split.n_train == math.floor(0.6 * n)
    assert cut.cut_dates.train_end == common[cut.split.n_train - 1].date()


def test_historial_comun_insuficiente_nombra_la_serie_mas_tardia():
    dated = [
        ("AAA", _idx("2016-01-04", 1200)),
        ("TARDE", _idx("2019-01-01", 600)),
        ("XXX (ejecutable de BBB)", _idx("2016-01-04", 1300)),
    ]
    with pytest.raises(DataError) as err:
        universe_cut_dates(dated, SplitConfig(), 500)
    exc = err.value
    assert exc.code == "UNIVERSO_SIN_HISTORIAL_COMUN"
    assert "«TARDE»" in exc.message and "834" in exc.message
    assert exc.details["serie_mas_tardia"] == "TARDE"
    assert exc.details["serie_mas_corta"] == "TARDE"
    assert exc.details["minimo_fechas"] == 834


def test_historial_comun_insuficiente_por_la_fraccion_no_culpa_a_ninguna_serie():
    """Revisión de la fase 4, ronda 2 (H66): con las mismas 1.500 fechas en todas las series y
    una formación del 33,3 % (499 < 500), antes el mensaje culpaba a una serie cualquiera
    («Quita esa serie del universo») y la pestaña 3 ofrecía quitarla, sin arreglar nada."""
    dated = [(name, _idx("2018-01-01", 1500)) for name in ("COI-A", "COI-B", "CBC-A")]
    split = SplitConfig(train=0.333, validation=0.333, test=0.334)
    with pytest.raises(DataError) as err:
        universe_cut_dates(dated, split, 500)
    exc = err.value
    assert exc.code == "UNIVERSO_SIN_HISTORIAL_COMUN"
    assert "Quita esa serie" not in exc.message
    assert "Todas las series tienen las mismas 1.500 fechas" in exc.message
    assert "basta una formación de al menos 33,4 % (ahora 33,3 %)" in exc.message
    assert exc.details["serie_que_acorta"] is None
    assert exc.details["todas_las_mismas_fechas"] is True
    assert exc.details["formacion_minima"] == 0.334
    assert math.floor(1500 * 0.334) >= 500


def test_historial_comun_nombra_solo_una_serie_que_lo_acorta_de_verdad():
    late = _idx("2019-01-01", 600)
    # Una serie tardía: quitarla alarga la intersección hasta 1.200 fechas, suficientes.
    one = [("AAA", _idx("2016-01-04", 1200)), ("BBB", _idx("2016-01-04", 1200)), ("TARDE", late)]
    with pytest.raises(DataError) as err:
        universe_cut_dates(one, SplitConfig(), 500)
    assert err.value.details["serie_que_acorta"] == "TARDE"
    assert err.value.details["n_comunes_sin_ella"] == 1200
    assert "sin ella habría 1.200 fechas comunes, suficientes. Quita esa serie" in err.value.message
    # Dos series tardías con las mismas fechas: quitar una sola no sirve.
    two = [*one[:2], ("TARDE1", late), ("TARDE2", late)]
    with pytest.raises(DataError) as err:
        universe_cut_dates(two, SplitConfig(), 500)
    assert err.value.details["serie_que_acorta"] is None
    assert "Quita esa serie" not in err.value.message
    assert "Quitar una sola serie no alarga la historia común" in err.value.message
    # Con dos series no se ofrece quitar ninguna: el universo necesita al menos 2.
    with pytest.raises(DataError) as err:
        universe_cut_dates([one[0], one[2]], SplitConfig(), 500)
    assert err.value.details["serie_que_acorta"] is None
    # Un ejecutable cuenta con su serie: quitar «BBB» quita también su ejecutable tardío.
    with_exec = [*one[:2], ("XB (ejecutable de BBB)", late), ("CCC", _idx("2016-01-04", 1200))]
    with pytest.raises(DataError) as err:
        universe_cut_dates(with_exec, SplitConfig(), 500, owners=["AAA", "BBB", "BBB", "CCC"])
    assert err.value.details["serie_que_acorta"] == "BBB"
    assert "«BBB» (con «XB (ejecutable de BBB)»)" in err.value.message


def test_division_congelada():
    dated = [("AAA", _idx("2016-01-04", 1000)), ("BBB", _idx("2016-01-04", 1000))]
    cut = universe_cut_dates(dated, SplitConfig(), 500)
    again = universe_cut_dates(dated, SplitConfig(), 500, frozen=cut.cut_dates)
    assert again.split == cut.split
    moved = cut.cut_dates.model_copy(update={"universe_start": cut.cut_dates.train_end})
    with pytest.raises(ConfigError) as err:
        universe_cut_dates(dated, SplitConfig(), 500, frozen=moved)
    assert err.value.code == "DIVISION_INCOHERENTE"
    sabado = UniverseCutDates(
        universe_start=cut.cut_dates.universe_start,
        train_end=pd.Timestamp("2018-04-21").date(),
        validation_end=cut.cut_dates.validation_end,
        universe_end=cut.cut_dates.universe_end,
    )
    with pytest.raises(ConfigError) as err:
        universe_cut_dates(dated, SplitConfig(), 500, frozen=sabado)
    assert "train_end" in err.value.message


def test_division_sin_prueba():
    """Sin prueba (test = 0) la validación es todo lo que queda tras la formación."""
    dated = [("AAA", _idx("2016-01-04", 1000)), ("BBB", _idx("2016-01-04", 1000))]
    cut = universe_cut_dates(dated, SplitConfig(train=0.7, validation=0.3, test=0.0), 500)
    assert cut.split.n_test == 0 and cut.split.n_validation == 300
    assert cut.cut_dates.validation_end == cut.cut_dates.universe_end


def test_resumen_de_la_familia_concuerda_en_numero():
    """B8 (revisión de la fase 4, ronda 2): «1 de los 1 pares», «1 pruebas (1 pares)»."""
    cfg = AnalysisConfig()
    colineal = ranking.FamilyExclusion(
        a="A", b="B", pair_key="k", code="SERIES_COLINEALES", message="colineales"
    )
    solo_fuera = ranking._family_summary(cfg, 0, 1, [colineal], 0, 0)
    assert "Fuera de la familia: el único par (1 colineal)." in solo_fuera
    assert "de los 1 pares" not in solo_fuera
    assert "0 pruebas (0 pares)" in solo_fuera
    uno = ranking._family_summary(cfg, 1, 1, [], 1, 1)
    assert "m = 2 × 1 = 2 pruebas (1 par con Engle–Granger en las dos direcciones)." in uno
    assert "Fuera de la familia: ninguno." in uno
    assert uno.endswith("1 prueba (1 par).")
    varios = ranking._family_summary(cfg, 3, 3, [], 2, 1)
    assert "ninguno de los 3 pares" in varios and varios.endswith("2 pruebas (1 par).")


def test_historial_comun_con_dos_series_dice_la_verdad_con_las_cifras():
    """Cierre de la fase 4 (H82): con un universo de dos series (SINT-COI-A y TARDIA), el
    mensaje decía «Quitar una sola serie no alarga la historia común: varias la acortan a la
    vez», cuando solo la acorta TARDIA y sin ella la otra tiene 1.200 fechas. Ahora dice que no
    se puede quitar ninguna (mínimo 2), cuál la acorta y cuántas fechas tiene la otra."""
    dated = [("AAA", _idx("2016-01-04", 1200)), ("TARDE", _idx("2019-01-01", 600))]
    with pytest.raises(DataError) as err:
        universe_cut_dates(dated, SplitConfig(), 500)
    message = err.value.message
    assert "no alarga" not in message and "varias la acortan" not in message
    assert "El universo tiene solo dos series y necesita al menos dos" in message
    assert (
        "La que más la acorta es «TARDE»: «AAA» tiene 1.200 fechas, suficientes. Sustituye "
        "«TARDE» por una serie con más historia en común con «AAA»."
    ) in message
    assert err.value.details["serie_que_acorta"] is None  # no se ofrece «Quitar»
    # Si la otra tampoco llega, lo dice con su cifra.
    short = [("AAA", _idx("2016-01-04", 700)), ("TARDE", _idx("2016-06-01", 600))]
    with pytest.raises(DataError) as err:
        universe_cut_dates(short, SplitConfig(), 500)
    assert "«AAA» tiene 700 fechas, tampoco suficientes" in err.value.message
    # Con ejecutables: cada serie cuenta con el suyo.
    with_exec = [*dated, ("XA (ejecutable de AAA)", _idx("2016-01-04", 1100))]
    with pytest.raises(DataError) as err:
        universe_cut_dates(with_exec, SplitConfig(), 500, owners=["AAA", "TARDE", "AAA"])
    assert "«AAA» (con «XA (ejecutable de AAA)») tiene 1.100 fechas" in err.value.message


@pytest.mark.parametrize(
    ("fraction", "expected"),
    [(0.6, "60 %"), (3 / 11, "27,3 %"), (0.0004, "0,04 %"), (0.000123, "0,012 %"), (0, "0 %")],
)
def test_pct_no_redondea_a_cero(fraction, expected):
    """Cierre de la fase 4 (H81): con un decimal fijo, 0,0004 salía «0 %»."""
    assert ranking._pct(fraction) == expected


def test_resumen_de_la_familia_escribe_alfa_exacto():
    """H81: con α = 0,0001 (el mínimo de la interfaz) el resumen decía «Rechazos con p ajustado
    ≤ 0 %»; con α = 0,0125, «≤ 1,2 %», un umbral distinto del que decide."""
    for alpha, text in ((0.0001, "0,01 %"), (0.0125, "1,25 %"), (0.05, "5 %")):
        summary = ranking._family_summary(AnalysisConfig(alpha_level=alpha), 1, 1, [], 1, 1)
        assert f"Rechazos con p ajustado ≤ {text}: 1 prueba (1 par)." in summary


def test_validacion_comun_vacia_escribe_la_fraccion_exacta():
    """H81: con una validación de 0,0004 el mensaje decía «fracción de validación de 0 %»."""
    dated = [("AAA", _idx("2016-01-04", 1000)), ("BBB", _idx("2016-01-04", 1000))]
    split = SplitConfig(train=0.7, validation=0.0004, test=0.2996)
    with pytest.raises(ConfigError) as err:
        universe_cut_dates(dated, split, 500)
    assert "una fracción de validación de 0,04 %, la validación común queda vacía" in (
        err.value.message
    )
    assert "(R1)" not in err.value.message
