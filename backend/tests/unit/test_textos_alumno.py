"""Textos para el alumno de la fase 4 (revisión adversarial de la fase 4).

- Las notas que muestra la interfaz no usan identificadores del código («fin_de_ventana»,
  «threshold_tuning», «O7», «every»): dicen lo mismo con palabras.
- El glosario describe el rebalanceo como lo hace el motor: se mantiene la pierna dependiente
  (y) y se ajusta la independiente (x), y el ajuste se ejecuta al cierre siguiente.
- MATEMATICAS §10.1 dice en qué cierre se ejecuta el rebalanceo.
- GUIA_ALUMNO 3.2 cita las notas de selección con el texto que de verdad muestra cada pestaña.
"""

from __future__ import annotations

import re

import pytest

from mrlab.analysis.runner import SELECTION_NOTE
from mrlab.analysis.thresholds import GRID_SELECTION_NOTE
from mrlab.analysis.walkforward import POWER_NOTE
from mrlab.api.dto import THRESHOLD_GRID_NOTE, WALKFORWARD_NOTE
from mrlab.api.routers.meta import PHASE4_TERMS as GLOSSARY_TERMS
from mrlab.config import REPO_ROOT

#: Identificadores del código que no deben llegar a un texto para el alumno.
INTERNAL = re.compile(r"fin_de_ventana|threshold_tuning|\bO7\b|\bevery\b|pierna [AB]\b")


def _flat(text: str) -> str:
    """Texto de un Markdown sin saltos de línea ni sangría (para buscar citas)."""
    return re.sub(r"\s+", " ", text)


@pytest.mark.parametrize(
    "note",
    [
        WALKFORWARD_NOTE,
        THRESHOLD_GRID_NOTE,
        POWER_NOTE.format(e=504, n_train=720),
    ],
    ids=["avance", "rejilla", "potencia"],
)
def test_las_notas_no_usan_codigos_internos(note):
    assert not INTERNAL.search(note), note


def test_las_notas_dicen_lo_mismo_con_palabras():
    assert "(motivo «fin de ventana»)" in WALKFORWARD_NOTE
    assert "registrada como procedencia de los umbrales" in THRESHOLD_GRID_NOTE
    assert "la regla de validez del OU, 0 < b < 1 y la ADF rechaza" in POWER_NOTE


def test_las_definiciones_del_glosario_no_usan_codigos_internos():
    for key, entry in GLOSSARY_TERMS.items():
        assert not INTERNAL.search(entry.definition), key


def test_el_rebalanceo_del_glosario_es_el_del_motor():
    """El motor mantiene q_y y lleva x a q_x* = −β_k·q_y·P_y/P_x, al cierre siguiente al
    primer día del tramo (backtest/engine.py); antes el glosario decía «pierna A» y «pierna B»,
    que es lo contrario cuando la dirección elegida es B sobre A."""
    text = GLOSSARY_TERMS["rebalanceo"].definition
    assert "pierna dependiente (y" in text and "independiente (x)" in text
    assert "q_x* = −β_k·q_y·P_y/P_x" in text
    assert "se decide al cierre del primer día del tramo nuevo y se ejecuta al cierre " in text


def test_matematicas_dice_cuando_se_ejecuta_el_rebalanceo():
    text = _flat((REPO_ROOT / "docs" / "MATEMATICAS.md").read_text(encoding="utf-8"))
    assert "El primer día de un tramo nuevo con una posición abierta se mantiene" not in text
    assert (
        "al cierre del primer día de un tramo nuevo (t_k + 1) se decide el ajuste, que se "
        "ejecuta al cierre siguiente, como toda orden del motor"
    ) in text


def test_guia_3_2_cita_las_notas_de_seleccion_como_se_muestran():
    guide = _flat((REPO_ROOT / "docs" / "GUIA_ALUMNO.md").read_text(encoding="utf-8"))
    part = guide.split("### 3.2 ", 1)[1].split("### 3.3 ", 1)[0]
    # Pestaña 3 (PruebasMultiples.tsx), backtest y avance (SELECTION_NOTE) y rejilla.
    assert (
        "«Este par se eligió en un ranking de 91 pares (puesto 1): su validación ya se usó para "
        "elegirlo, así que es optimista. Solo la prueba de un estudio es una medida honesta.»"
    ) in part
    assert SELECTION_NOTE.format(n_pairs=91).split(": es optimista")[0] in part
    assert GRID_SELECTION_NOTE.format(n_pairs=91) in part


def test_matematicas_cita_la_nota_de_potencia_como_se_muestra():
    """MATEMATICAS §13 cita la nota de potencia del avance con el texto que da la API (con 900
    observaciones de formación); antes citaba la versión con «O7»."""
    text = _flat((REPO_ROOT / "docs" / "MATEMATICAS.md").read_text(encoding="utf-8"))
    quoted = _flat(POWER_NOTE.format(e=504, n_train=900)).replace("> ", "")
    assert f"«{quoted}»" in text.replace("> ", "")
