"""Recalibración móvil de β por tramos, sin información futura (fase 4: sección C.2, H18 y H32).

    Malla:   t_k = anchor_idx + k·every   (k = 0, 1, …; anchor_idx = último día de formación)
    Tramo k: MCO  f(y) = α_k + β_k·f(x) + residuo  en [t_k − window + 1, t_k]  (datos ≤ t_k)
             OU   del residuo de esa misma regresión → μ_k, σ_eq,k, λ_k, vida media
    z_t = (f(y_t) − α_k − β_k·f(x_t) − μ_k)/σ_eq,k   para t ∈ (t_k, t_{k+1}]

CONTRATO ``recalibration_path(f_y, f_x, *, anchor_idx, window, every, cfg, time_unit,
end_idx=None) -> RecalibrationPath``:
- ``f_y``, ``f_x``: series YA transformadas (log o precio) de la pierna dependiente y de la
  independiente, con la dirección fija de la formación (E3) y el mismo ``DatetimeIndex``.
- Los parámetros del tramo k se estiman solo con datos ≤ t_k y se aplican desde t_k + 1: el
  residuo de cada día del tramo queda fuera de la muestra de su estimación. Las filas
  posteriores a ``end_idx`` ni se leen (por defecto, hasta el final de las series).
- Validez del tramo (H32): 0 < b̂_k < 1 con datos suficientes, con ``fit_ou(residuo_k,
  estimated_residual=True, maxlag, scale, require_unit_root_rejection=False)``: la misma regla
  que la estabilidad del OU (E8). El ADF del residuo del tramo (N = 2, porque α_k y β_k se
  estiman en la ventana) se calcula y se INFORMA (``adf_pvalue``, ``adf_rejects``), pero NO
  decide: con 252 observaciones solo rechaza en un tercio de las ventanas de un OU verdadero con
  λ = 0,05 (``scripts/potencia_tramos.py``). El permiso para operar sigue siendo el de la
  formación (O7 completo); los tramos no lo vuelven a decidir.
- Tramo no válido (b̂ ≤ 0, b̂ ≥ 1, spread constante o datos insuficientes): ``valid = False``,
  z = NaN en sus días (O5) y μ, σ_eq, λ y la vida media vacíos (§17: nunca vida media ni bandas
  de un OU no válido). α y β de la MCO se conservan si se pudieron estimar.
- La vida media de un tramo fuera de [``cfg.half_life_min``, ``cfg.half_life_max``] (por
  defecto [1, 126]) se marca (``half_life_out_of_range``) y no bloquea (como en O5a).
- Consistencia α–μ (§5): μ_k se estima sobre el residuo de la MISMA regresión (media ≈ 0) y se
  usa tal cual en z.
- Identidad con el β fijo: con ``window`` = observaciones de formación y ``every`` ≥ la
  longitud del segmento, el tramo 0 reproduce bit a bit α, β, μ y σ_eq de la formación (misma
  MCO de statsmodels, mismo ``fit_ou`` y las mismas operaciones para el spread y z).

``RecalibrationPath`` guarda la tabla diaria (columnas ``PATH_COLUMNS``, solo las filas
(anchor_idx, end_idx]) y la tabla de tramos (``RecalibrationSegment``); ``input_for(index)`` da
la entrada del motor (``RecalibrationInput``) y ``zscore(index)`` el z por tramos de un segmento.

Textos obligatorios de la sección C.5 (``RECALIBRATION_EXPLANATION`` y
``recalibration_power_note``, que adapta la nota de potencia a la ventana, H83) y del resumen de
tramos (``segments_summary``).
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from dataclasses import dataclass
from typing import TYPE_CHECKING

import numpy as np
import pandas as pd
from statsmodels.regression.linear_model import OLS

from mrlab.backtest.engine import RecalibrationInput, RecalibrationSegment
from mrlab.domain.errors import ConfigError, DataError
from mrlab.model.ou import TIME_UNIT_DEFAULT, OUStatus, fit_ou

if TYPE_CHECKING:  # solo para los tipos: el modelo no depende del pipeline en ejecución
    from mrlab.analysis.pair_pipeline import AnalysisConfig

#: Columnas de ``RecalibrationPath.frame`` (una fila por día recalibrado).
PATH_COLUMNS = ("alpha", "beta", "mu", "sigma_eq", "half_life", "valid", "tramo", "b_hat", "z")

#: Texto obligatorio (sección C.5): el spread recalibrado no es un único OU.
RECALIBRATION_EXPLANATION = (
    "Con β recalibrado, el spread se redefine cada {every} días: X_t = f(y_t) − α_k − "
    "β_k·f(x_t). Cada tramo tiene su propio OU (μ_k, σ_eq,k, λ_k), así que la serie completa no "
    "es un único proceso OU de parámetros constantes: la vida media, las bandas y σ_eq de la "
    "pestaña 4 se refieren al spread con β fijo de formación. Recalibrar adapta β a lo que pase, "
    "también a una relación que se está rompiendo, y cada ajuste paga costes de rebalanceo."
)
#: Ventana más larga para la que la nota de potencia dice «con tan pocas»: la de la medición
#: publicada (MATEMATICAS §10.2, ``scripts/potencia_tramos.py``). Con menos, el ADF aún tiene
#: menos potencia; con más, la gana (cierre de la fase 4, H83).
SHORT_WINDOW_MAX = 252
#: Texto obligatorio de potencia (sección C.5, análogo a B.5) con una ventana de 252
#: observaciones o menos. ``recalibration_power_note`` elige entre este y el de ventana larga.
RECALIBRATION_POWER_NOTE = (
    "Potencia. Cada β de la recalibración se estima con las {window} observaciones anteriores a "
    "su tramo de recalibración. Con tan pocas, la prueba ADF tiene poca potencia: con un OU "
    "verdadero de vida media de 14 días, rechaza la raíz unitaria solo en un tercio de las "
    "ventanas de 252. Por eso un tramo de recalibración solo exige 0 < b̂ < 1 y el ADF de su "
    "ventana se muestra sin decidir. La otra cara: un tramo de recalibración válido no prueba que "
    "la relación siga viva. Con una relación rota, casi todos los tramos de recalibración siguen "
    "teniendo 0 < b̂ < 1. La evidencia de cointegración del par es la de la formación; la "
    "recalibración no la renueva."
)
#: La misma nota con una ventana de más de 252 observaciones: el ADF gana potencia (no «tan
#: pocas»), pero la regla del tramo no cambia y su validez sigue sin probar que la relación siga
#: viva (cierre de la fase 4, H83).
RECALIBRATION_POWER_NOTE_LONG_WINDOW = (
    "Potencia. Cada β de la recalibración se estima con las {window} observaciones anteriores a "
    "su tramo de recalibración. Con más de 252, la prueba ADF gana potencia: con un OU verdadero "
    "de vida media de 14 días, rechaza la raíz unitaria en un tercio de las ventanas de 252 y en "
    "el 82 % de las de 504. Aun así, la regla no cambia con la ventana: un tramo de recalibración "
    "solo exige 0 < b̂ < 1 y el ADF de su ventana se muestra sin decidir. La otra cara: un tramo "
    "de recalibración válido no prueba que la relación siga viva. Con una relación rota, casi "
    "todos los tramos de recalibración siguen teniendo 0 < b̂ < 1. La evidencia de cointegración "
    "del par es la de la formación; la recalibración no la renueva."
)
#: Resumen de los tramos (sección C.2): la validez y, aparte, el ADF informativo («baja potencia»
#: solo con 252 observaciones o menos, H83).
SEGMENTS_SUMMARY = (
    "tramos válidos: {n_valid} de {n}; tramos en los que el ADF rechaza (informativo, baja "
    "potencia con {window} observaciones): {n_rejects} de {n}"
)
SEGMENTS_SUMMARY_LONG_WINDOW = (
    "tramos válidos: {n_valid} de {n}; tramos en los que el ADF rechaza (informativo, con "
    "{window} observaciones): {n_rejects} de {n}"
)
#: Resumen cuando ningún tramo llegó a estimar b̂ (todos con datos insuficientes): no hubo
#: ningún ADF con {window} observaciones del que hablar.
SEGMENTS_SUMMARY_NO_DATA = (
    "tramos válidos: {n_valid} de {n}; ningún tramo tuvo datos suficientes para estimar b̂ ni el "
    "ADF (motivo de cada uno en la tabla de tramos)"
)

#: Motivos de un tramo no válido (columna ``reason`` de la tabla de tramos).
REASON_B_AT_LEAST_ONE = (
    "sin reversión estimable: b̂ = {b} ≥ 1 en la ventana de estimación (las desviaciones no "
    "tienden a corregirse)"
)
REASON_B_NOT_POSITIVE = (
    "sin reversión estimable: b̂ = {b} ≤ 0 en la ventana de estimación (el spread oscila de una "
    "observación a la siguiente; no corresponde a un OU)"
)
REASON_SHORT_HISTORY = (
    "datos insuficientes: la ventana de {window} observaciones empezaría antes del primer dato "
    "del par (hasta {end} solo hay {available})"
)
REASON_MISSING = "datos insuficientes: la ventana de estimación tiene precios faltantes"
REASON_CONSTANT = (
    "datos insuficientes: una de las series es constante en la ventana; no se puede estimar β"
)
REASON_OLS = "datos insuficientes: la MCO de la ventana no da un α y un β finitos"


def _fmt(x: float, decimals: int = 4) -> str:
    """Número con coma decimal y punto de miles (convención de la interfaz)."""
    return f"{x:,.{decimals}f}".replace(",", "_").replace(".", ",").replace("_", ".")


def _int(n: int) -> str:
    return f"{n:,}".replace(",", ".")


def recalibration_power_note(window: int | None) -> str:
    """Nota obligatoria de potencia (C.5) para la ventana de la recalibración: «con tan pocas»
    solo hasta ``SHORT_WINDOW_MAX`` observaciones; con más, ``RECALIBRATION_POWER_NOTE_LONG_WINDOW``
    (H83). ``window`` None (desconocida) se escribe «—» con el texto de 252."""
    if window is not None and window > SHORT_WINDOW_MAX:
        return RECALIBRATION_POWER_NOTE_LONG_WINDOW.format(window=_int(window))
    return RECALIBRATION_POWER_NOTE.format(window="—" if window is None else _int(window))


def segments_summary(segments: Sequence[RecalibrationSegment], window: int | None) -> str:
    """«tramos válidos: K_v de K; tramos en los que el ADF rechaza (informativo, …): K_r de K».

    K_r cuenta los tramos con ``adf_rejects`` verdadero (un ADF no calculable no rechaza).
    ``window`` None (desconocida) se escribe «—». Si ningún tramo estimó b̂ (todos con datos
    insuficientes), ``SEGMENTS_SUMMARY_NO_DATA``: no se habla de la potencia de un ADF que no se
    calculó. «Baja potencia» solo con 252 observaciones o menos (H83)."""
    if segments and all(s.b_hat is None for s in segments):
        return SEGMENTS_SUMMARY_NO_DATA.format(n_valid=0, n=len(segments))
    long_window = window is not None and window > SHORT_WINDOW_MAX
    return (SEGMENTS_SUMMARY_LONG_WINDOW if long_window else SEGMENTS_SUMMARY).format(
        n_valid=sum(1 for s in segments if s.valid),
        n=len(segments),
        n_rejects=sum(1 for s in segments if s.adf_rejects),
        window="—" if window is None else _int(window),
    )


@dataclass(frozen=True)
class RecalibrationPath:
    """Resultado de ``recalibration_path``.

    - ``frame``: una fila por día recalibrado, (anchor_idx, end_idx], con ``PATH_COLUMNS``: los
      parámetros del tramo vigente (el que define z_t), su validez, su número k, b̂ y el z.
    - ``segments``: tabla de tramos en orden de k (todos los que se aplican a alguna fila).
    """

    frame: pd.DataFrame
    segments: tuple[RecalibrationSegment, ...]
    window: int
    every: int

    @property
    def n_valid(self) -> int:
        return sum(1 for s in self.segments if s.valid)

    @property
    def n_adf_rejects(self) -> int:
        return sum(1 for s in self.segments if s.adf_rejects)

    def summary(self) -> str:
        return segments_summary(self.segments, self.window)

    def _rows(self, index: pd.DatetimeIndex) -> pd.DataFrame:
        missing = index.difference(self.frame.index)
        if len(missing):
            raise ConfigError(
                "La recalibración de β no cubre todas las fechas del segmento (primera fecha "
                f"sin tramo: {missing[0].date().isoformat()}). Solo se recalibran los días "
                "posteriores a la formación y hasta el final calculado.",
                code="ENTRADA_BACKTEST_INVALIDA",
            )
        return self.frame.loc[index]

    def zscore(self, index: pd.DatetimeIndex) -> pd.Series:
        """z por tramos en las fechas ``index`` (NaN en los tramos no válidos)."""
        z = self._rows(index)["z"].astype(float)
        z.name = "zscore_tramos"
        return z

    def segments_for(self, index: pd.DatetimeIndex) -> tuple[RecalibrationSegment, ...]:
        """Tramos que se aplican a alguna de las fechas ``index``."""
        used = set(self._rows(index)["tramo"].astype(int))
        return tuple(s for s in self.segments if s.k in used)

    def input_for(self, index: pd.DatetimeIndex) -> RecalibrationInput:
        """Entrada del motor (``BacktestInput.recalibration``) para las fechas ``index``."""
        rows = self._rows(index)
        frame = pd.DataFrame(
            {
                "beta": rows["beta"].astype(float),
                "half_life": rows["half_life"].astype(float),
                "valid": rows["valid"].astype(bool),
                "tramo": rows["tramo"].astype(int),
                "b_hat": rows["b_hat"].astype(float),
            },
            index=index,
        )
        return RecalibrationInput(frame=frame, segments=self.segments_for(index))


def recalibration_count(n_rows: int, every: int) -> int:
    """Número de tramos (de recalibraciones) de ``recalibration_path`` cuando hay ``n_rows``
    filas después del ancla: t_k = anchor_idx + k·every < anchor_idx + n_rows, es decir,
    ⌈n_rows / every⌉ (0 sin filas)."""
    if n_rows <= 0:
        return 0
    return -(-n_rows // every)


def _check_arguments(
    f_y: pd.Series, f_x: pd.Series, anchor_idx: int, window: int, every: int, end_idx: int | None
) -> int:
    if not isinstance(f_y.index, pd.DatetimeIndex) or not f_y.index.equals(f_x.index):
        raise DataError(
            "Las dos series de la recalibración de β deben estar indexadas por fecha y alineadas "
            "en las mismas fechas."
        )
    if not f_y.index.is_monotonic_increasing or f_y.index.has_duplicates:
        raise DataError(
            "Las fechas de la recalibración de β deben estar en orden creciente y sin duplicados."
        )
    n = len(f_y)
    problems: list[str] = []
    if isinstance(window, bool) or not isinstance(window, int) or window < 3:
        problems.append(f"la ventana debe ser un entero de al menos 3 observaciones ({window})")
    if isinstance(every, bool) or not isinstance(every, int) or every < 1:
        problems.append(f"la frecuencia debe ser un entero de al menos 1 ({every})")
    if not 0 <= anchor_idx < n:
        problems.append(f"el último día de formación ({anchor_idx}) está fuera de las series")
    last = n - 1 if end_idx is None else end_idx
    if not anchor_idx <= last < n:
        problems.append(f"el último día que se recalibra ({last}) está fuera del rango válido")
    if problems:
        raise ConfigError(
            "Recalibración de β no válida: " + "; ".join(problems) + ".",
            code="CONFIGURACION_ESTRATEGIA_INVALIDA",
            details={"problemas": problems},
        )
    return last


def _invalid(
    k: int, start: pd.Timestamp, end: pd.Timestamp, applies: pd.Timestamp, reason: str, **kw
) -> RecalibrationSegment:
    return RecalibrationSegment(
        k=k,
        estimation_start=start.date(),
        estimation_end=end.date(),
        applies_from=applies.date(),
        valid=False,
        reason=reason,
        **kw,
    )


def _fit_segment(
    k: int,
    t_k: int,
    fy: np.ndarray,
    fx: np.ndarray,
    index: pd.DatetimeIndex,
    *,
    window: int,
    cfg: AnalysisConfig,
    time_unit: str,
) -> RecalibrationSegment:
    """Tramo k: MCO y OU con las ``window`` observaciones que terminan en t_k (datos ≤ t_k)."""
    start = t_k - window + 1
    end, applies = index[t_k], index[t_k + 1]
    if start < 0:
        reason = REASON_SHORT_HISTORY.format(
            window=_int(window), end=end.date().isoformat(), available=_int(t_k + 1)
        )
        return _invalid(k, index[0], end, applies, reason)
    first = index[start]
    y_w, x_w = fy[start : t_k + 1], fx[start : t_k + 1]
    if not (np.isfinite(y_w).all() and np.isfinite(x_w).all()):
        return _invalid(k, first, end, applies, REASON_MISSING)
    if x_w.max() == x_w.min() or y_w.max() == y_w.min():
        return _invalid(k, first, end, applies, REASON_CONSTANT)
    # La misma MCO que ``fit_hedge_ratio`` (statsmodels): con la ventana de formación da
    # exactamente α y β del β fijo.
    ols = OLS(y_w, np.column_stack([np.ones(window), x_w])).fit()
    alpha, beta = (float(v) for v in ols.params)
    if not (math.isfinite(alpha) and math.isfinite(beta)):
        return _invalid(k, first, end, applies, REASON_OLS)
    resid = y_w - alpha - beta * x_w  # mismo orden de operaciones que ``compute_spread``
    scale = float(np.std(y_w))
    fit = fit_ou(
        resid,
        time_unit=time_unit,
        half_life_max=cfg.half_life_max,
        half_life_min=cfg.half_life_min,
        unit_root_alpha=cfg.alpha_level,
        estimated_residual=True,  # α_k y β_k se estiman en la ventana: N = 2 (O7)
        maxlag=cfg.maxlag,
        scale=scale if math.isfinite(scale) and scale > 0 else None,
        require_unit_root_rejection=False,  # H32: el ADF se informa y no decide
    )
    adf = {
        "b_hat": fit.b,
        "adf_pvalue": fit.df_pvalue,
        "adf_rejects": None if fit.df_pvalue is None else bool(fit.df_pvalue <= fit.df_alpha),
    }
    common = {"alpha": alpha, "beta": beta, **adf}
    if not fit.valid:
        if fit.status == OUStatus.NON_STATIONARY and fit.b is not None:
            reason = REASON_B_AT_LEAST_ONE.format(b=_fmt(fit.b))
        elif fit.status == OUStatus.NON_POSITIVE_B and fit.b is not None:
            reason = REASON_B_NOT_POSITIVE.format(b=_fmt(fit.b))
        else:
            reason = f"datos insuficientes: {fit.message}"
        return _invalid(k, first, end, applies, reason, **common)
    assert fit.half_life is not None
    out_of_range = not (cfg.half_life_min <= fit.half_life <= cfg.half_life_max)
    return RecalibrationSegment(
        k=k,
        estimation_start=first.date(),
        estimation_end=end.date(),
        applies_from=applies.date(),
        valid=True,
        mu=fit.mu,
        sigma_eq=fit.sigma_eq,
        lam=fit.lam,
        half_life=fit.half_life,
        half_life_out_of_range=out_of_range,
        **common,
    )


def recalibration_path(
    f_y: pd.Series,
    f_x: pd.Series,
    *,
    anchor_idx: int,
    window: int,
    every: int,
    cfg: AnalysisConfig,
    time_unit: str = TIME_UNIT_DEFAULT,
    end_idx: int | None = None,
) -> RecalibrationPath:
    """Tramos de la recalibración de β y z por tramos de (anchor_idx, end_idx] (ver el módulo).

    ``cfg`` aporta ``maxlag``, ``alpha_level`` (nivel del ADF informativo) y la vida media mínima
    y máxima operables. ``end_idx`` (posición del último día que se recalibra, por defecto el
    último de las series): las filas posteriores no se leen."""
    last = _check_arguments(f_y, f_x, anchor_idx, window, every, end_idx)
    index = f_y.index
    fy = f_y.to_numpy(dtype=float)
    fx = f_x.to_numpy(dtype=float)
    rows = index[anchor_idx + 1 : last + 1]
    n_rows = len(rows)
    columns: dict[str, np.ndarray] = {
        name: np.full(n_rows, np.nan) for name in ("alpha", "beta", "mu", "sigma_eq", "z")
    }
    columns["half_life"] = np.full(n_rows, np.nan)
    columns["b_hat"] = np.full(n_rows, np.nan)
    valid = np.zeros(n_rows, dtype=bool)
    tramo = np.zeros(n_rows, dtype=int)
    segments: list[RecalibrationSegment] = []
    k = 0
    while (t_k := anchor_idx + k * every) < last:
        seg = _fit_segment(k, t_k, fy, fx, index, window=window, cfg=cfg, time_unit=time_unit)
        segments.append(seg)
        lo, hi = t_k + 1, min(t_k + every, last)  # filas (t_k, t_{k+1}] del tramo k
        rel = slice(lo - anchor_idx - 1, hi - anchor_idx)
        tramo[rel] = k
        for name in ("alpha", "beta", "b_hat"):
            value = getattr(seg, name)
            columns[name][rel] = np.nan if value is None else value
        if seg.valid:
            assert seg.alpha is not None and seg.beta is not None
            assert seg.mu is not None and seg.sigma_eq is not None
            valid[rel] = True
            columns["mu"][rel] = seg.mu
            columns["sigma_eq"][rel] = seg.sigma_eq
            columns["half_life"][rel] = seg.half_life
            # Mismo orden de operaciones que ``compute_spread`` y ``zscore`` con β fijo.
            spread = fy[lo : hi + 1] - seg.alpha - seg.beta * fx[lo : hi + 1]
            columns["z"][rel] = (spread - seg.mu) / seg.sigma_eq
        k += 1
    frame = pd.DataFrame(
        {
            "alpha": columns["alpha"],
            "beta": columns["beta"],
            "mu": columns["mu"],
            "sigma_eq": columns["sigma_eq"],
            "half_life": columns["half_life"],
            "valid": valid,
            "tramo": tramo,
            "b_hat": columns["b_hat"],
            "z": columns["z"],
        },
        index=rows,
        columns=list(PATH_COLUMNS),
    )
    return RecalibrationPath(frame=frame, segments=tuple(segments), window=window, every=every)
