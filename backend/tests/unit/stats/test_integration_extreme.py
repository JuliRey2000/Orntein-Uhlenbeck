"""Pruebas de raíz unitaria con magnitudes extremas: error en español, nunca un 500."""

from __future__ import annotations

import numpy as np
import pytest

from mrlab.domain.errors import DataError
from mrlab.stats.integration import integration_tests, kpss_test


@pytest.mark.parametrize("scale", [1e300, 1e-300])
def test_extreme_magnitudes_raise_spanish_data_error(scale) -> None:
    """Regresión: precios de orden 1e300 o 1e-300 con spread en precio hacían que KPSS de
    statsmodels lanzara ValueError('cannot convert float NaN to integer') → 500."""
    rng = np.random.default_rng(1)
    x = np.exp(np.cumsum(rng.normal(0, 0.01, 900))) * 50 * scale
    with pytest.raises(DataError) as err:
        integration_tests(x, "AA")
    assert err.value.code == "CALCULO_NUMERICO_NO_POSIBLE"
    assert "demasiado grandes o demasiado pequeños" in err.value.message


def test_normal_magnitudes_still_work() -> None:
    rng = np.random.default_rng(1)
    result = kpss_test(np.cumsum(rng.normal(0, 1, 500)))
    assert np.isfinite(result.statistic)
