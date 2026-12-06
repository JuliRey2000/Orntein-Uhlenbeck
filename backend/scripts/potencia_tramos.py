"""Potencia del ADF por tramo frente a la regla 0 < b̂ < 1 de la recalibración de β (H32).

Regenera, con semilla fija, la tabla de la sección C.2 del diseño de la fase 4: la que citan
MATEMATICAS §10.x y la constante ``POTENCIA_TRAMOS`` de Aprende. Para cada caso (λ verdadero,
σ del OU) y cada ventana W se simulan ``replicas`` pares log con x paseo aleatorio e
y = x + u, con u un OU discreto (b = e^{−λ}); en cada réplica se estima la MCO de y sobre x en la
ventana y se ajusta el OU del residuo con el ``fit_ou`` del laboratorio
(``estimated_residual=True``, 12 rezagos máximos):

- «rechaza el ADF (O7, N = 2)»: fracción de réplicas válidas con la regla O7 completa
  (0 < b̂ < 1 y el ADF del residuo rechaza la raíz unitaria al 5 %);
- «0 < b̂ < 1»: fracción válida con la regla de los tramos (H32, ``require_unit_root_rejection
  = False``);
- «0 < b̂ < 1 y vida media en [1, 126]»: además, vida media del tramo dentro del rango operable.

Con λ = 0 (sin cointegración) la tabla muestra la otra cara: casi todos los tramos siguen
teniendo 0 < b̂ < 1, así que la validez del tramo no detecta una ruptura.

Es el mismo cálculo, en el mismo orden de números aleatorios, que el prototipo del diseño
(``rev2b/tramos.py``): con la semilla por defecto reproduce sus números.

Uso (desde la raíz del repositorio, con el paquete instalado):

    python backend/scripts/potencia_tramos.py                 # tabla en texto
    python backend/scripts/potencia_tramos.py --json          # la misma tabla en JSON
    python backend/scripts/potencia_tramos.py --replicas 100  # más rápido, menos preciso

No usa la red ni escribe archivos. Datos SIMULADOS: no son precios históricos.
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from dataclasses import asdict, dataclass

import numpy as np

from mrlab.model.ou import fit_ou

#: Semilla y réplicas de la tabla publicada (sección C.2 del diseño de la fase 4).
SEED = 20261206
REPLICAS = 300
#: (λ verdadero, σ del OU): como los grupos G1, G2 y G3 del universo SINT-UNI, y sin reversión.
CASES: tuple[tuple[float, float], ...] = (
    (0.05, 0.003),
    (0.10, 0.004),
    (0.25, 0.0015),
    (0.0, 0.003),
)
WINDOWS: tuple[int, ...] = (252, 504)
MAXLAG = 12
#: Deriva y volatilidad diarias del paseo aleatorio x.
X_DRIFT = 0.0002
X_VOL = 0.01
#: Rango operable de la vida media (``AnalysisConfig.half_life_min`` y ``half_life_max``).
HALF_LIFE_RANGE = (1.0, 126.0)


@dataclass(frozen=True)
class PowerRow:
    """Una fila de la tabla: fracciones sobre ``replicas`` réplicas."""

    lam: float
    half_life: float | None  # ln 2 / λ; None si λ = 0 (sin reversión)
    window: int
    replicas: int
    adf_o7: float  # válidas con O7 completo (N = 2)
    valid: float  # válidas con 0 < b̂ < 1 (H32)
    valid_half_life: float  # 0 < b̂ < 1 y vida media en [1, 126]


def power_table(replicas: int = REPLICAS, seed: int = SEED) -> list[PowerRow]:
    """Tabla de potencia por tramo (ver el módulo). Determinista para una semilla dada."""
    if replicas < 1:
        raise ValueError("El número de réplicas debe ser al menos 1.")
    rng = np.random.default_rng(seed)
    rows: list[PowerRow] = []
    low, high = HALF_LIFE_RANGE
    for lam, sigma in CASES:
        for window in WINDOWS:
            o7 = valid = valid_hl = 0
            for _ in range(replicas):
                x = np.cumsum(rng.normal(X_DRIFT, X_VOL, window))
                b = np.exp(-lam)
                u = np.zeros(window)
                for t in range(1, window):
                    u[t] = b * u[t - 1] + rng.normal(0, sigma)
                y = x + u
                exog = np.column_stack([np.ones(window), x])
                coef = np.linalg.lstsq(exog, y, rcond=None)[0]
                resid = y - exog @ coef
                strict = fit_ou(resid, estimated_residual=True, maxlag=MAXLAG)
                loose = fit_ou(
                    resid,
                    estimated_residual=True,
                    maxlag=MAXLAG,
                    require_unit_root_rejection=False,
                )
                o7 += strict.valid
                valid += loose.valid
                if loose.valid and loose.half_life is not None and low <= loose.half_life <= high:
                    valid_hl += 1
            rows.append(
                PowerRow(
                    lam=lam,
                    half_life=math.log(2.0) / lam if lam > 0 else None,
                    window=window,
                    replicas=replicas,
                    adf_o7=o7 / replicas,
                    valid=valid / replicas,
                    valid_half_life=valid_hl / replicas,
                )
            )
    return rows


def _num(x: float, decimals: int = 2) -> str:
    return f"{x:.{decimals}f}".replace(".", ",")


def format_table(rows: list[PowerRow]) -> str:
    """La tabla en texto, con coma decimal."""
    header = (
        "λ verdadero | vida media | ventana | rechaza el ADF (O7, N = 2) | 0 < b̂ < 1 | "
        "0 < b̂ < 1 y vida media en [1, 126]"
    )
    lines = [header, "-" * len(header)]
    for r in rows:
        half_life = "sin reversión" if r.half_life is None else f"{_num(r.half_life, 1)} d"
        lines.append(
            f"{_num(r.lam)} | {half_life} | {r.window} | {_num(r.adf_o7)} | {_num(r.valid)} | "
            f"{_num(r.valid_half_life)}"
        )
    replicas = rows[0].replicas if rows else 0
    lines.append(f"({replicas} réplicas por fila; datos SIMULADOS, no son precios históricos.)")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description=(
            "Regenera la tabla de potencia del ADF por tramo frente a la regla 0 < b̂ < 1 de la "
            "recalibración de β (datos simulados)."
        )
    )
    parser.add_argument(
        "--replicas", type=int, default=REPLICAS, help=f"réplicas por fila (por defecto {REPLICAS})"
    )
    parser.add_argument(
        "--semilla", type=int, default=SEED, help=f"semilla del generador (por defecto {SEED})"
    )
    parser.add_argument("--json", action="store_true", help="escribe la tabla en JSON")
    args = parser.parse_args(argv)
    if args.replicas < 1:
        parser.error("el número de réplicas debe ser al menos 1")
    rows = power_table(args.replicas, args.semilla)
    if args.json:
        payload = {"semilla": args.semilla, "filas": [asdict(r) for r in rows]}
        print(json.dumps(payload, ensure_ascii=False, indent=2))
    else:
        print(format_table(rows))
    return 0


if __name__ == "__main__":
    sys.exit(main())
