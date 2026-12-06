"""Utilidades compartidas por las pruebas del ranking de un universo (fase 4, WP4a).

``MemoryData`` sirve series ya construidas como lo haría ``DataService`` (con instantáneas
fijadas) y registra las cargas; ``small_universe`` construye un universo pequeño con pares
cointegrados por construcción y paseos aleatorios independientes."""

from __future__ import annotations

from datetime import date

import numpy as np
import pandas as pd
from conftest import cointegrated_log_prices, make_series

from mrlab.analysis.ranking import RankingRequest, UniverseSeries
from mrlab.data.service import trim_series
from mrlab.domain.errors import DataError
from mrlab.domain.models import AssetClass, PriceSeries
from mrlab.reporting.run_config import SeriesRef

PROVIDER = "test"
START = "2016-01-04"


class MemoryData:
    """Sustituto de ``DataService`` con instantáneas en memoria.

    ``series``: símbolo → serie. ``version`` entra en el ``snapshot_id`` (dos ``MemoryData``
    con la misma versión dan los mismos identificadores aunque sus precios difieran, como una
    instantánea fijada con otro contenido). ``fail``: símbolos cuya carga falla."""

    def __init__(
        self,
        series: dict[str, PriceSeries],
        *,
        version: str = "v1",
        fail: set[str] | None = None,
    ):
        self.version = version
        self.fail = set(fail or ())
        self.by_snapshot: dict[str, PriceSeries] = {}
        self.by_symbol: dict[str, PriceSeries] = {}
        for symbol, s in series.items():
            sid = f"mem-{symbol.lower()}-{version}"
            pinned = s.with_meta(snapshot_id=sid)
            self.by_symbol[symbol.upper()] = pinned
            self.by_snapshot[sid] = pinned
        self.loads: list[tuple[str, str]] = []

    def _get(self, symbol: str) -> PriceSeries:
        if symbol.upper() in self.fail:
            raise DataError(
                f"No hay datos de «{symbol}» en el proveedor de prueba.", code="SIN_DATOS"
            )
        return self.by_symbol[symbol.upper()]

    def load(self, provider: str, symbol: str, start: date, end: date) -> PriceSeries:
        self.loads.append(("load", symbol))
        return trim_series(self._get(symbol), start, end)

    def load_snapshot(self, snapshot_id: str, start, end) -> PriceSeries:
        self.loads.append(("snapshot", snapshot_id))
        series = self.by_snapshot[snapshot_id]
        if series.symbol.upper() in self.fail:
            raise DataError("Instantánea no disponible.", code="SIN_DATOS")
        return trim_series(series, start, end)


def ref(symbol: str, provider: str = PROVIDER) -> SeriesRef:
    return SeriesRef(provider=provider, symbol=symbol, start="1990-01-01", end="2030-12-31")


def universe_request(
    symbols: list[str], *, execs: dict[str, str] | None = None, **updates
) -> RankingRequest:
    """Petición con las series indicadas (y sus ejecutables, si se dan)."""
    execs = execs or {}
    series = [
        UniverseSeries(ref=ref(s), exec=ref(execs[s]) if s in execs else None) for s in symbols
    ]
    return RankingRequest(series=series, **updates)


def series_from_log(
    log_prices: np.ndarray,
    symbol: str,
    *,
    dates: pd.DatetimeIndex | None = None,
    asset_class: AssetClass = AssetClass.EQUITY,
    freq: str = "B",
) -> PriceSeries:
    return make_series(
        np.exp(log_prices),
        symbol=symbol,
        dates=dates,
        start=START,
        asset_class=asset_class,
        provider=PROVIDER,
        freq=freq,
    )


def small_universe(n: int = 1000, seed: int = 11) -> dict[str, PriceSeries]:
    """Seis series: dos pares cointegrados (KO/PEP con β = 1 y XOM/CVX con β = 0,7; λ = 0,1) y dos
    paseos aleatorios independientes (AAPL y MSFT)."""
    rng = np.random.default_rng(seed + 1000)
    out: dict[str, PriceSeries] = {}
    log_a, log_b = cointegrated_log_prices(n, seed=seed, beta=1.0, lam=0.1, sigma=0.01)
    out["KO"] = series_from_log(log_a, "KO")
    out["PEP"] = series_from_log(log_b, "PEP")
    log_c, log_d = cointegrated_log_prices(n, seed=seed + 5, beta=0.7, lam=0.1, sigma=0.01)
    out["XOM"] = series_from_log(log_c, "XOM")
    out["CVX"] = series_from_log(log_d, "CVX")
    for symbol in ("AAPL", "MSFT"):
        walk = np.log(50.0) + np.cumsum(rng.normal(0.0, 0.012, n))
        out[symbol] = series_from_log(walk, symbol)
    return out


def no_report(progress: float, message: str) -> None:
    """Callback de progreso que no hace nada."""


class Recorder:
    """Callback de progreso que guarda (progreso, mensaje)."""

    def __init__(self) -> None:
        self.calls: list[tuple[float, str]] = []

    def __call__(self, progress: float, message: str) -> None:
        self.calls.append((progress, message))
