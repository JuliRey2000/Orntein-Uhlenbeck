"""Fechas de corte comunes (fase 4, decisión H3): ``CutDates`` y ``split_from_cut_dates``."""

from __future__ import annotations

from datetime import date

import pandas as pd
import pytest

from mrlab.backtest.split import (
    CutDates,
    SplitConfig,
    check_frozen_split,
    compute_split,
    split_from_cut_dates,
)
from mrlab.domain.errors import ConfigError

INDEX = pd.bdate_range("2020-01-01", periods=100, name="date")


def test_la_division_por_fechas_de_corte_sigue_las_fechas_y_es_coherente():
    """Formación ≤ train_end, validación (train_end, validation_end], prueba > validation_end."""
    cut = CutDates(train_end=INDEX[59].date(), validation_end=INDEX[79].date())
    split = split_from_cut_dates(INDEX, cut)
    assert (split.n_train, split.n_validation, split.n_test) == (60, 20, 20)
    assert (split.train_start, split.train_end) == (INDEX[0].date(), INDEX[59].date())
    assert (split.validation_start, split.validation_end) == (INDEX[60].date(), INDEX[79].date())
    assert (split.test_start, split.test_end) == (INDEX[80].date(), INDEX[99].date())
    check_frozen_split(split, INDEX)
    # Con las fechas de corte de compute_split se reproduce la misma división.
    assert split_from_cut_dates(INDEX, CutDates.from_split(compute_split(INDEX))) == split


def test_las_fechas_de_corte_pueden_no_ser_fechas_del_indice():
    """Un corte en un día sin cotización (p. ej. sábado) toma las fechas anteriores o iguales."""
    saturday = date(2020, 3, 7)
    assert pd.Timestamp(saturday) not in INDEX
    split = split_from_cut_dates(
        INDEX, CutDates(train_end=saturday, validation_end=date(2020, 4, 4))
    )
    assert split.train_end == date(2020, 3, 6)
    assert split.validation_start == date(2020, 3, 9)
    assert split.validation_end == date(2020, 4, 3)
    check_frozen_split(split, INDEX)


def test_un_indice_con_mas_fechas_entre_los_mismos_cortes_tiene_mas_observaciones():
    """Calendario mixto: un par cripto–cripto (7 días) tiene más fechas con los mismos cortes."""
    daily = pd.date_range("2020-01-01", INDEX[-1], freq="D", name="date")
    cut = CutDates(train_end=INDEX[59].date(), validation_end=INDEX[79].date())
    bolsa, cripto = split_from_cut_dates(INDEX, cut), split_from_cut_dates(daily, cut)
    assert cripto.n_train > bolsa.n_train and cripto.n_validation > bolsa.n_validation
    assert cripto.train_end == bolsa.train_end and cripto.validation_end == bolsa.validation_end
    check_frozen_split(cripto, daily)


def test_series_cortadas_en_el_final_de_la_validacion_no_tienen_prueba():
    """Con el índice cortado en validation_end la prueba queda vacía: n_test = 0, fechas nulas."""
    cut = CutDates(train_end=INDEX[59].date(), validation_end=INDEX[79].date())
    split = split_from_cut_dates(INDEX[:80], cut)
    assert split.n_test == 0 and split.test_start is None and split.test_end is None
    assert split.n_validation == 20
    check_frozen_split(split, INDEX[:80])


def test_validacion_vacia_con_cortes_iguales():
    """train_end = validation_end: solo formación (así decide cada ventana del avance)."""
    last = INDEX[-1].date()
    split = split_from_cut_dates(INDEX, CutDates(train_end=last, validation_end=last))
    assert (split.n_train, split.n_validation, split.n_test) == (100, 0, 0)
    assert split.validation_start is None and split.validation_end is None
    check_frozen_split(split, INDEX)


def test_from_split_sin_validacion_usa_el_final_de_la_formacion():
    split = compute_split(INDEX, SplitConfig(train=0.8, validation=0.0, test=0.2))
    cut = CutDates.from_split(split)
    assert cut.train_end == cut.validation_end == split.train_end


def test_sin_fechas_de_formacion_es_un_error_en_espanol():
    cut = CutDates(train_end=date(2019, 12, 31), validation_end=date(2020, 2, 1))
    with pytest.raises(ConfigError) as err:
        split_from_cut_dates(INDEX, cut)
    assert err.value.code == "DATOS_INSUFICIENTES"
    assert "formación" in err.value.message and "2019-12-31" in err.value.message


def test_fechas_de_corte_invertidas_no_son_validas():
    with pytest.raises(ConfigError) as err:
        CutDates(train_end=date(2020, 5, 1), validation_end=date(2020, 4, 1))
    assert err.value.code == "DIVISION_INVALIDA"
    assert "anterior al final de la formación" in err.value.message
