"""Orden de la familia de un universo (fase 4, decisiones H1 y H2): ``family_order``."""

from __future__ import annotations

import numpy as np
import pytest

from mrlab.stats.multitest import adjust_pvalues, family_order

PAIRS = [(0.001, 0.02), (0.4, 0.3), (0.02, 0.02), (1.0, 0.9)]


def test_lista_plana_en_orden_canonico():
    assert family_order(PAIRS) == [0.001, 0.02, 0.4, 0.3, 0.02, 0.02, 1.0, 0.9]
    assert family_order([]) == []


def test_el_par_propio_va_delante_y_el_resto_en_orden_canonico():
    assert family_order(PAIRS, 0) == family_order(PAIRS)
    assert family_order(PAIRS, 2) == [0.02, 0.02, 0.001, 0.02, 0.4, 0.3, 1.0, 0.9]
    assert family_order(PAIRS, 3) == [1.0, 0.9, 0.001, 0.02, 0.4, 0.3, 0.02, 0.02]


@pytest.mark.parametrize("method", ["bh", "by"])
def test_el_p_ajustado_de_cada_par_no_depende_del_orden(method):
    """El p ajustado de las dos direcciones del par i es el mismo, bit a bit, con la familia
    plana y con el par delante (también con empates): ``apply_evidence_family`` coincide con el
    ajuste de toda la familia."""
    rng = np.random.default_rng(3)
    pairs = [tuple(rng.choice([0.0004, 0.01, 0.02, 0.3, 1.0], size=2)) for _ in range(40)]
    _, flat_adjusted = adjust_pvalues(family_order(pairs), method=method)
    for i in range(len(pairs)):
        _, own_adjusted = adjust_pvalues(family_order(pairs, i), method=method)
        assert own_adjusted[0] == flat_adjusted[2 * i]
        assert own_adjusted[1] == flat_adjusted[2 * i + 1]


def test_pares_mal_formados_o_posicion_inexistente():
    with pytest.raises(ValueError, match="dos p-values"):
        family_order([(0.1, 0.2), (0.3,)])
    with pytest.raises(ValueError, match="no existe"):
        family_order(PAIRS, 4)
    with pytest.raises(ValueError, match="no existe"):
        family_order(PAIRS, -1)
