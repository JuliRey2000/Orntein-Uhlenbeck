"""Números elegidos por el alumno escritos tal cual (cierre de la fase 4, H81).

Un nivel α, una fracción de la división o el máximo tolerado de ventanas fallidas son valores
que el alumno eligió: se escriben exactos, con coma decimal, y no redondeados a un número fijo
de decimales. Antes α = 0,0001 salía «0,00» (o «0 %») y α = 0,0125, «0,01» (o «1 %»).
"""

from __future__ import annotations

import pytest

from mrlab.domain.numbers import format_level, format_pct, plain_number


@pytest.mark.parametrize(
    ("fraction", "expected"),
    [
        (0.05, "5 %"),
        (0.6, "60 %"),
        (0.4, "40 %"),
        (0.0125, "1,25 %"),
        (0.0001, "0,01 %"),
        (0.0004, "0,04 %"),
        (1 / 3, "33,33333333 %"),
        (1.0, "100 %"),
        (0.0, "0 %"),
    ],
)
def test_format_pct_no_redondea_lo_elegido(fraction, expected):
    assert format_pct(fraction) == expected


@pytest.mark.parametrize(
    ("level", "expected"),
    [
        (0.05, "0,05"),
        (0.1, "0,10"),
        (0.01, "0,01"),
        (0.0125, "0,0125"),
        (0.0001, "0,0001"),
        (0.5, "0,50"),
    ],
)
def test_format_level_usa_al_menos_dos_decimales_y_nunca_redondea(level, expected):
    assert format_level(level) == expected


def test_plain_number_sin_notacion_cientifica():
    assert plain_number(1e-4) == "0.0001"
    assert plain_number(0.1 + 0.2) == "0.3"
    assert plain_number(60.0) == "60"
