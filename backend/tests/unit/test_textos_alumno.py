"""Textos para el alumno de la fase 4 (revisión adversarial de la fase 4).

- Las notas que muestra la interfaz no usan identificadores del código («fin_de_ventana»,
  «threshold_tuning», «O7», «every»): dicen lo mismo con palabras.
- El glosario describe el rebalanceo como lo hace el motor: se mantiene la pierna dependiente
  (y) y se ajusta la independiente (x), y el ajuste se ejecuta al cierre siguiente.
- MATEMATICAS §10.1 dice en qué cierre se ejecuta el rebalanceo.
- GUIA_ALUMNO 3.2 cita las notas de selección con el texto que de verdad muestra cada pestaña.
"""

from __future__ import annotations

import json
import re

import pytest

from mrlab.analysis.ranking import FamilyBlock
from mrlab.analysis.runner import SELECTION_NOTE
from mrlab.analysis.thresholds import GRID_SELECTION_NOTE
from mrlab.analysis.walkforward import POWER_NOTE, power_note
from mrlab.api.dto import THRESHOLD_GRID_NOTE, WALKFORWARD_NOTE
from mrlab.api.routers.meta import PHASE4_TERMS as GLOSSARY_TERMS
from mrlab.api.routers.meta import glossary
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
        power_note(450),
    ],
    ids=["avance", "rejilla", "potencia", "potencia-formacion-corta"],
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


# --------------------------------------------------------------------------------------------
# Revisión de la fase 4, ronda 2 (H65): lo que garantiza y lo que no la corrección BH.


def test_guia_3_1_no_atribuye_a_bh_la_ausencia_de_falsos():
    """Antes: «BH por sí solo no lo asegura cuando los pares comparten series», que sugiere que
    sin series compartidas BH sí impide los ✅ falsos. BH controla la proporción ESPERADA de
    falsos (FDR), nunca la de una tabla concreta."""
    guide = _flat((REPO_ROOT / "docs" / "GUIA_ALUMNO.md").read_text(encoding="utf-8"))
    part = guide.split("### 3.1 ", 1)[1].split("### 3.2 ", 1)[0]
    assert "Aquí no hay ninguno, pero BH por sí solo no lo asegura" not in part
    assert "Ningún método lo impide" in part
    assert "proporción **esperada** de falsos descubrimientos" in part
    assert "no la proporción de falsos de una tabla concreta" in part


def test_readme_habla_de_la_proporcion_esperada():
    readme = _flat((REPO_ROOT / "README.md").read_text(encoding="utf-8"))
    assert "no asegura la proporción de falsos descubrimientos" not in readme
    assert "no asegura la proporción esperada de falsos descubrimientos (FDR)" in readme
    assert "nunca la de un ranking concreto" in readme


def test_matematicas_5_6_no_presenta_la_medicion_como_garantia():
    """La FDP es la proporción de falsos de UN ranking (una variable aleatoria); lo medido es su
    media en 20 semillas de un generador sintético, una estimación de la FDR."""
    text = _flat((REPO_ROOT / "docs" / "MATEMATICAS.md").read_text(encoding="utf-8"))
    part = text.split("### 5.6", 1)[1].split("## 6.", 1)[0]
    assert "Lo que afirma el laboratorio es eso" not in part
    assert "la FDP de los pares ✅ se mantiene ≤ q + 0,03" not in part
    assert "una estimación de su FDR" in part
    assert "no una garantía para otros universos" in part


def test_el_p_ajustado_del_universo_puede_ser_menor_que_el_aislado():
    """El glosario decía que el p ajustado en el universo «es mayor» que el del par solo. Con BH
    (step-up) no siempre: con muchas señales fuertes en la familia puede salir menor."""
    from mrlab.stats.multitest import adjust_pvalues

    own = [0.02, 0.03]
    _, alone = adjust_pvalues(own, "bh")
    _, family = adjust_pvalues([*own, *([0.001] * 10)], "bh")
    assert family[0] < alone[0]  # 12·0,02/11 = 0,0218 < 0,03
    text = GLOSSARY_TERMS["familia_fdr_universo"].definition
    assert "es mayor que el de ese mismo par probado solo" not in text
    assert "suele ser mayor" in text and "puede salir incluso algo menor" in text


def test_el_glosario_nombra_la_salida_por_su_etiqueta():
    """La tabla de operaciones muestra «Recalibración de β» (lib/estados.ts), no el código."""
    text = GLOSSARY_TERMS["beta_recalibrado"].definition
    assert "«recalibracion»" not in text
    assert "motivo de salida «Recalibración de β»" in text


# --------------------------------------------------------------------------------------------
# Cierre de la fase 4 (H85): el alumno no tiene la especificación ni la letra K.

#: Remisiones a la especificación interna: el alumno no la tiene.
SPEC_REFERENCE = re.compile(r"§|[Ss]ecci[oó]n \d|especificaci[oó]n|\(R\d+\)")


def test_el_glosario_no_remite_a_la_especificacion():
    """«walk_forward» y «tramo_evaluacion» citaban «la especificación (sección 8.3)»."""
    text = json.dumps(glossary().model_dump(), ensure_ascii=False)
    assert not SPEC_REFERENCE.search(text), SPEC_REFERENCE.search(text)
    assert "el que usa la bibliografía" in GLOSSARY_TERMS["walk_forward"].definition


def test_la_familia_fdr_cuenta_pares_con_n():
    """El contrato OpenAPI decía «Pares en la familia (K)»; la interfaz y MATEMATICAS usan N
    pares y m = 2N pruebas; K es solo el número de combinaciones de la rejilla (H79)."""
    fields = FamilyBlock.model_fields
    assert fields["n_pairs"].description == "Pares en la familia (N; m = 2N)"
    assert "m = 2N" in fields["m"].description
    for field in fields.values():
        assert "(K)" not in (field.description or "") and "2K" not in (field.description or "")
