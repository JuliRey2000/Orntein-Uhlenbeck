"""``backend/scripts/potencia_tramos.py``: la tabla de potencia por tramo de la recalibración de β
(sección C.2 del diseño de la fase 4, decisión H32). Datos SIMULADOS."""

from __future__ import annotations

import importlib.util
import json
import sys
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[3] / "scripts" / "potencia_tramos.py"

#: Tabla de la sección C.2: (λ, ventana) → (rechaza el ADF con O7, 0 < b̂ < 1).
TABLA_C2 = {
    (0.05, 252): (0.33, 1.00),
    (0.05, 504): (0.82, 1.00),
    (0.10, 252): (0.84, 1.00),
    (0.10, 504): (0.99, 1.00),
    (0.25, 252): (0.99, 1.00),
    (0.0, 252): (0.07, 0.99),
    (0.0, 504): (0.04, 0.99),
}


def _script():
    spec = importlib.util.spec_from_file_location("potencia_tramos", SCRIPT)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules.setdefault(spec.name, module)  # lo necesita @dataclass
    spec.loader.exec_module(sys.modules[spec.name])
    return sys.modules[spec.name]


def test_pocas_replicas_formato_y_cli(capsys):
    """Rápida: la tabla tiene una fila por caso y ventana, fracciones en [0, 1], es determinista
    con la semilla y el CLI escribe texto o JSON."""
    script = _script()
    rows = script.power_table(replicas=3)
    assert [(r.lam, r.window) for r in rows] == [
        (lam, w) for lam, _ in script.CASES for w in script.WINDOWS
    ]
    for r in rows:
        assert 0 <= r.adf_o7 <= r.valid <= 1 and r.valid_half_life <= r.valid
        assert r.replicas == 3
    assert rows == script.power_table(replicas=3)
    assert [r.half_life is None for r in rows] == [r.lam == 0 for r in rows]

    assert script.main(["--replicas", "2"]) == 0
    text = capsys.readouterr().out
    assert text.startswith("λ verdadero | vida media | ventana")
    assert "sin reversión" in text and "datos SIMULADOS" in text
    assert script.main(["--replicas", "2", "--json"]) == 0
    payload = json.loads(capsys.readouterr().out)
    assert payload["semilla"] == script.SEED and len(payload["filas"]) == len(rows)
    with pytest.raises(ValueError):
        script.power_table(replicas=0)


@pytest.mark.slow
def test_reproduce_la_tabla_de_la_seccion_c2():
    """Con la semilla y las 300 réplicas por defecto, el script reproduce la tabla de C.2 con un
    margen de ±0,02 en cada fracción."""
    script = _script()
    rows = {(r.lam, r.window): r for r in script.power_table()}
    for key, (adf_o7, valid) in TABLA_C2.items():
        row = rows[key]
        assert row.replicas == script.REPLICAS == 300
        assert row.adf_o7 == pytest.approx(adf_o7, abs=0.02), key
        assert row.valid == pytest.approx(valid, abs=0.02), key
