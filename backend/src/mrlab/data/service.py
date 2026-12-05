"""Servicio de datos: proveedor + caché agresiva.

CONTRATO:
- ``load(provider, symbol, start, end, interval="1d", refresh=False)``:
  si existe una instantánea cuyo rango pedido (requested_start/end) cubre
  [start, end] y no se pide ``refresh``, se usa (sin red; la más reciente si hay
  varias). Si no, se descarga el rango pedido, se guarda con ``cache.put``
  (requested_start/end fijados) y se usa. La serie devuelta se recorta a
  [start, end] inclusive, conserva el ``snapshot_id`` de la instantánea completa
  y actualiza coverage/n_obs; ``requested_start/end`` pasan a ser los de ESTA
  petición, de modo que (snapshot_id, requested_start, requested_end) basta para
  reproducirla con ``load_snapshot``.
- ``load_snapshot(snapshot_id, start=None, end=None)``: solo caché (para
  reproducir un run_config); nunca descarga.
- Los proveedores sintéticos también pasan por la caché (son deterministas:
  mismo contenido → mismo id).
- Un proveedor con ``always_reload = True`` (el CSV: el usuario puede volver a
  subir un archivo corregido con el mismo símbolo) se relee siempre; la lectura
  es local y barata, y la caché igualmente guarda cada versión como instantánea
  propia (otro contenido → otro id) para poder reproducirla.
- El recorte conserva el orden y los duplicados crudos (los reporta la
  validación). Un recorte vacío → DataError(code="SIN_DATOS_EN_RANGO").
- Fin futuro (decisión F32): una descarga con ``retrieved_at`` de un proveedor en
  línea (no los CSV, que se releen siempre) guarda como ``requested_end`` el mínimo entre el fin pedido y la fecha
  de la descarga. Una instantánea pedida «hasta 2030» no cubre datos que aún no
  existían al descargarla: una carga posterior que pase de esa fecha vuelve a
  descargar en lugar de servir datos viejos en silencio.
"""

from __future__ import annotations

from collections.abc import Callable
from datetime import UTC, date, datetime, timedelta

import numpy as np
import pandas as pd

from mrlab.data.cache import SnapshotCache
from mrlab.data.providers.base import check_interval
from mrlab.data.registry import ProviderRegistry
from mrlab.domain.errors import DataError, ProviderError
from mrlab.domain.models import PriceSeries, SeriesMeta, coverage_of


def _check_range(start: date | None, end: date | None) -> None:
    if start is not None and end is not None and start > end:
        raise DataError(
            f"Rango de fechas inválido: el inicio ({start.isoformat()}) es posterior al fin "
            f"({end.isoformat()}).",
            code="RANGO_FECHAS_INVALIDO",
            details={"start": start.isoformat(), "end": end.isoformat()},
        )


def _covers(meta: SeriesMeta, start: date, end: date) -> bool:
    return (
        meta.requested_start is not None
        and meta.requested_end is not None
        and meta.requested_start <= start
        and meta.requested_end >= end
    )


def covered_end(end: date, meta: SeriesMeta) -> date:
    """Último día que una descarga puede cubrir: el anterior al de la descarga, salvo que los
    datos ya traigan la barra de ese día (descargar antes del cierre no la incluye y una carga
    posterior con ese mismo fin debe volver a descargar)."""
    retrieved = meta.retrieved_at
    if retrieved is None:  # sintéticos: deterministas, sin fecha de descarga
        return end
    day = retrieved.astimezone(UTC).date() if retrieved.tzinfo else retrieved.date()
    before = day - timedelta(days=1)
    last = max(before, meta.coverage_end) if meta.coverage_end is not None else before
    return min(end, last)


def trim_series(series: PriceSeries, start: date | None, end: date | None) -> PriceSeries:
    """Recorta a [start, end] inclusive sin reordenar ni rellenar; actualiza la cobertura."""
    if start is None and end is None:
        return series
    idx = series.data.index
    mask = np.ones(len(idx), dtype=bool)
    if start is not None:
        mask &= idx >= pd.Timestamp(start)
    if end is not None:
        mask &= idx <= pd.Timestamp(end)
    data = series.data[mask]
    if data.empty:
        span = f"{start.isoformat() if start else '…'} a {end.isoformat() if end else '…'}"
        raise DataError(
            f"La serie «{series.symbol}» no tiene observaciones entre {span}. "
            f"Los datos disponibles cubren de {series.meta.coverage_start} a "
            f"{series.meta.coverage_end}. Revisa el rango de fechas.",
            code="SIN_DATOS_EN_RANGO",
            details={"symbol": series.symbol, "snapshot_id": series.meta.snapshot_id},
        )
    cov_start, cov_end, n_obs = coverage_of(data)
    changes: dict = {"coverage_start": cov_start, "coverage_end": cov_end, "n_obs": n_obs}
    if start is not None:
        changes["requested_start"] = start
    if end is not None:
        changes["requested_end"] = end
    return series.with_data(data).with_meta(**changes)


def _utc_today() -> date:
    return datetime.now(UTC).date()


class DataService:
    def __init__(
        self,
        registry: ProviderRegistry,
        cache: SnapshotCache,
        today: Callable[[], date] = _utc_today,
    ):
        self.registry = registry
        self.cache = cache
        #: Fecha de hoy (inyectable en pruebas): un fin futuro se busca en la caché como «hoy».
        self.today = today

    def load(
        self,
        provider: str,
        symbol: str,
        start: date,
        end: date,
        interval: str = "1d",
        refresh: bool = False,
    ) -> PriceSeries:
        _check_range(start, end)
        check_interval(interval)
        source = self.registry.get(provider)
        reload = refresh or getattr(source, "always_reload", False)
        cached = None if reload else self.find_covering(provider, symbol, start, end, interval)
        if cached is not None:
            full = self.cache.get(cached.snapshot_id)
        else:
            downloaded = source.get_history(symbol, start, end, interval)
            # Los archivos locales (CSV: siempre se releen) no tienen «día de descarga»: su
            # retrieved_at es la fecha del archivo y no debe cambiar la instantánea.
            local = getattr(source, "always_reload", False)
            downloaded = downloaded.with_meta(
                requested_start=start,
                requested_end=end if local else covered_end(end, downloaded.meta),
                interval=interval,
            )
            full = self.cache.put(downloaded)
        return trim_series(full, start, end)

    def load_snapshot(
        self, snapshot_id: str, start: date | None = None, end: date | None = None
    ) -> PriceSeries:
        _check_range(start, end)
        return trim_series(self.cache.get(snapshot_id), start, end)

    def find_covering(
        self, provider: str, symbol: str, start: date, end: date, interval: str = "1d"
    ) -> SeriesMeta | None:
        """Instantánea más reciente cuyo rango pedido cubre [start, end], o None.

        Un ``end`` futuro se busca como «hoy»: lo cubre una descarga hecha hoy, pero no una de un
        día anterior (los días nuevos podrían existir ya)."""
        end = min(end, self.today())
        return next(
            (
                m
                for m in self.cache.list(provider, symbol)
                if m.interval == interval and m.snapshot_id and _covers(m, start, end)
            ),
            None,
        )


#: Errores del proveedor que afectan a todas sus descargas, no a un símbolo concreto.
NETWORK_ERROR_CODES = frozenset({"ERROR_RED", "LIMITE_PETICIONES"})


class FailFastDataService(DataService):
    """``DataService`` para una petición o un trabajo con varias series (decisión F33).

    Tras un error de red o de límite de peticiones de un proveedor, las demás DESCARGAS de ese
    proveedor fallan de inmediato con el mismo error, sin repetir los reintentos con espera de
    cada símbolo (sin conexión, 30 símbolos tardaban unos 9 minutos) ni insistir ante un límite de
    peticiones. La caché se sigue usando: lo que ya está guardado se carga igual."""

    def __init__(self, base: DataService):
        super().__init__(base.registry, base.cache, today=base.today)
        self.failures: dict[str, ProviderError] = {}

    def load(
        self,
        provider: str,
        symbol: str,
        start: date,
        end: date,
        interval: str = "1d",
        refresh: bool = False,
    ) -> PriceSeries:
        failure = self.failures.get(provider)
        if failure is not None:
            source = self.registry.get(provider)
            reload = refresh or getattr(source, "always_reload", False)
            if reload or self.find_covering(provider, symbol, start, end, interval) is None:
                raise ProviderError(
                    f"No se intentó descargar «{symbol}»: el proveedor «{provider}» ya falló en "
                    f"esta misma operación. {failure.message}",
                    code=failure.code,
                    details={**failure.details, "symbol": symbol, "no_intentado": True},
                )
        try:
            return super().load(provider, symbol, start, end, interval, refresh)
        except ProviderError as exc:
            if exc.code in NETWORK_ERROR_CODES:
                self.failures[provider] = exc
            raise
