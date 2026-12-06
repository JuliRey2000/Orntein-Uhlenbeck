"""Mínimo de formación con una fecha final de formación (fase 4, decisión H26)."""

from __future__ import annotations

from datetime import date

import numpy as np
import pandas as pd
from conftest import make_series

from mrlab.data.validation import Severity, validate_pair


def walk(n: int, seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    return 100.0 * np.exp(np.cumsum(rng.normal(0.0, 0.01, n)))


def pair(n: int):
    return make_series(walk(n, 1), symbol="A"), make_series(walk(n, 2), symbol="B")


def test_con_train_end_se_cuentan_las_fechas_alineadas_hasta_esa_fecha():
    """Una ventana de 504 fechas cortada en su última fecha tiene 504 en formación (no 302)."""
    a, b = pair(504)
    last = a.data.index[-1].date()
    sin_corte, _ = validate_pair(a, b)
    assert sin_corte.blocked and sin_corte.n_train_estimate == 302
    report, aligned = validate_pair(a, b, train_end=last)
    assert not report.blocked and not report.insufficient_data
    assert report.n_train_estimate == 504
    assert aligned is not None and len(aligned.prices) == 504


def test_con_train_end_el_valor_coincide_con_la_regla_de_la_fraccion_si_es_coherente():
    """Con la fecha final de una división 60/20/20 de los mismos datos, el número es el mismo."""
    a, b = pair(1000)
    train_end = a.data.index[599].date()  # floor(1000·0,6) = 600 fechas en formación
    con_fecha, _ = validate_pair(a, b, train_end=train_end)
    sin_fecha, _ = validate_pair(a, b)
    assert con_fecha.n_train_estimate == sin_fecha.n_train_estimate == 600
    assert con_fecha.status_message == sin_fecha.status_message


def test_formacion_insuficiente_hasta_train_end_explica_los_numeros_en_espanol():
    a, b = pair(1000)
    train_end = a.data.index[419].date()
    report, aligned = validate_pair(a, b, train_end=train_end)
    assert report.blocked and report.insufficient_data and aligned is not None
    (issue,) = [i for i in report.issues if i.code == "DATOS_INSUFICIENTES"]
    assert issue.severity == Severity.ERROR
    for text in ("1.000", "420", "500", train_end.isoformat(), "formación"):
        assert text in issue.message
    assert issue.details["fin_formacion"] == train_end.isoformat()
    assert issue.details["n_formacion"] == 420
    assert "420" in report.status_message


def test_train_end_cuenta_solo_fechas_comunes():
    """Las fechas presentes en una sola serie no cuentan para la formación."""
    a, b = pair(700)
    keep = np.ones(700, dtype=bool)
    keep[100:200] = False  # B no cotiza 100 días
    b_short = make_series(b.data["close"].to_numpy()[keep], symbol="B", dates=b.data.index[keep])
    train_end = date.fromisoformat(str(a.data.index[599].date()))
    report, _ = validate_pair(a, b_short, train_end=train_end)
    expected = int((pd.DatetimeIndex(b_short.data.index) <= pd.Timestamp(train_end)).sum())
    assert report.n_train_estimate == expected == 500
    assert not report.blocked
