"""División cronológica de la muestra (8.1): 60 % formación / 20 % validación / 20 % prueba.

Las fechas de corte se calculan una vez y se congelan en el RunConfig: si luego
se añaden datos, la formación no se mueve.
"""

from __future__ import annotations

import math
from datetime import date

import pandas as pd
from pydantic import BaseModel, Field, model_validator

from mrlab.domain.errors import ConfigError
from mrlab.domain.models import Segment


class SplitConfig(BaseModel):
    train: float = Field(0.6, gt=0, lt=1)
    validation: float = Field(0.2, ge=0, lt=1)
    test: float = Field(0.2, ge=0, lt=1)

    @model_validator(mode="after")
    def _sum_to_one(self) -> SplitConfig:
        if abs(self.train + self.validation + self.test - 1.0) > 1e-9:
            raise ConfigError(
                "Las proporciones de formación, validación y prueba deben sumar 1.",
                code="DIVISION_INVALIDA",
            )
        return self


class SampleSplit(BaseModel):
    train_start: date
    train_end: date
    validation_start: date | None
    validation_end: date | None
    test_start: date | None
    test_end: date | None
    n_train: int
    n_validation: int
    n_test: int

    def bounds(self, segment: Segment) -> tuple[date | None, date | None]:
        return {
            Segment.TRAIN: (self.train_start, self.train_end),
            Segment.VALIDATION: (self.validation_start, self.validation_end),
            Segment.TEST: (self.test_start, self.test_end),
        }[Segment(segment)]


def compute_split(index: pd.DatetimeIndex, cfg: SplitConfig | None = None) -> SampleSplit:
    """n_formación = floor(n·train), n_validación = floor(n·validation), prueba = resto."""
    cfg = cfg or SplitConfig()
    idx = pd.DatetimeIndex(index).sort_values()
    n = len(idx)
    n_train = int(math.floor(n * cfg.train))
    n_val = int(math.floor(n * cfg.validation)) if cfg.test > 0 else n - n_train
    n_test = n - n_train - n_val
    if n_train < 1:
        raise ConfigError(
            "No hay datos suficientes para la muestra de formación.", code="DATOS_INSUFICIENTES"
        )

    def _d(i: int) -> date:
        return idx[i].date()

    return SampleSplit(
        train_start=_d(0),
        train_end=_d(n_train - 1),
        validation_start=_d(n_train) if n_val > 0 else None,
        validation_end=_d(n_train + n_val - 1) if n_val > 0 else None,
        test_start=_d(n_train + n_val) if n_test > 0 else None,
        test_end=_d(n - 1) if n_test > 0 else None,
        n_train=n_train,
        n_validation=n_val,
        n_test=n_test,
    )


def check_frozen_split(split: SampleSplit, index: pd.DatetimeIndex) -> None:
    """Verifica que una división congelada sea coherente con las fechas alineadas del par.

    Exige el orden cronológico formación < validación < prueba sin solapamientos (un segmento
    vacío lleva sus dos fechas en null y 0 observaciones) y que cada ``n_*`` sea el número de
    fechas alineadas dentro de su segmento. Si no, ``ConfigError`` ``DIVISION_INCOHERENTE``: una
    división manipulada podría, por ejemplo, declarar como «prueba» la propia formación o mostrar
    el periodo de prueba como «validación» (secciones 8.1 y 17; decisión F39)."""
    problems: list[str] = []
    if split.train_start > split.train_end:
        problems.append("la formación termina antes de empezar")
    previous_end = split.train_end
    for name, start, end, n in (
        ("validación", split.validation_start, split.validation_end, split.n_validation),
        ("prueba", split.test_start, split.test_end, split.n_test),
    ):
        if (start is None) != (end is None):
            problems.append(f"la {name} tiene solo una de sus dos fechas")
            continue
        if start is None or end is None:
            if n != 0:
                problems.append(f"la {name} no tiene fechas pero declara {n} observaciones")
            continue
        if start > end:
            problems.append(f"la {name} termina antes de empezar")
        if start <= previous_end:
            problems.append(
                f"la {name} empieza el {start.isoformat()}, antes de que termine el segmento "
                f"anterior ({previous_end.isoformat()}): los segmentos deben ir en orden "
                "cronológico y sin solaparse"
            )
        previous_end = max(previous_end, end)
    if not problems:
        idx = pd.DatetimeIndex(index)
        for name, segment, declared in (
            ("formación", Segment.TRAIN, split.n_train),
            ("validación", Segment.VALIDATION, split.n_validation),
            ("prueba", Segment.TEST, split.n_test),
        ):
            start, end = split.bounds(segment)
            actual = (
                0
                if start is None or end is None
                else int(((idx >= pd.Timestamp(start)) & (idx <= pd.Timestamp(end))).sum())
            )
            if actual != declared:
                problems.append(
                    f"la {name} declara {declared} observaciones, pero los datos tienen {actual} "
                    "fechas comunes en ese tramo"
                )
        if split.n_train < 1:
            problems.append("la formación no tiene observaciones")
    if problems:
        raise ConfigError(
            "La división congelada (frozen_split) no es coherente con los datos: "
            + "; ".join(problems)
            + ". Envía frozen_split = null para que el laboratorio calcule la división con "
            "analysis.split, o usa la configuración tal como la devolvió el laboratorio.",
            code="DIVISION_INCOHERENTE",
            details={"problemas": problems},
        )


def segment_slice[T: (pd.Series, pd.DataFrame)](
    obj: T, split: SampleSplit, segment: Segment | str
) -> T:
    """Recorta una serie/DataFrame indexado por fecha al segmento (inclusive)."""
    start, end = split.bounds(Segment(segment))
    if start is None or end is None:
        return obj.iloc[0:0]
    return obj.loc[pd.Timestamp(start) : pd.Timestamp(end)]
