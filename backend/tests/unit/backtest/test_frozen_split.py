"""Verificación de la división congelada (``check_frozen_split``): orden y conteos coherentes."""

from __future__ import annotations

import pandas as pd
import pytest

from mrlab.backtest.split import check_frozen_split, compute_split
from mrlab.domain.errors import ConfigError

INDEX = pd.bdate_range("2020-01-01", periods=100)


def test_computed_split_is_coherent() -> None:
    check_frozen_split(compute_split(INDEX), INDEX)


def test_split_without_test_period_is_coherent() -> None:
    from mrlab.backtest.split import SplitConfig

    split = compute_split(INDEX, SplitConfig(train=0.8, validation=0.2, test=0.0))
    check_frozen_split(split, INDEX)


@pytest.mark.parametrize(
    "changes",
    [
        # La prueba es la propia formación.
        lambda s: {"test_start": s.train_start, "test_end": s.train_end, "n_test": s.n_train},
        # La validación se solapa con la formación.
        lambda s: {"validation_start": s.train_end},
        # n_test = 0 con fechas de prueba (los gráficos mostrarían todo).
        lambda s: {"n_test": 0},
        # Una sola de las dos fechas.
        lambda s: {"test_end": None},
        # Conteo que no coincide con los datos.
        lambda s: {"n_train": s.n_train + 5},
    ],
)
def test_incoherent_split_is_rejected_in_spanish(changes) -> None:
    split = compute_split(INDEX)
    bad = split.model_copy(update=changes(split))
    with pytest.raises(ConfigError) as err:
        check_frozen_split(bad, INDEX)
    assert err.value.code == "DIVISION_INCOHERENTE"
    assert "frozen_split = null" in err.value.message
