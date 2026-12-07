"""API de la rejilla de umbrales (fase 4, WP8d): POST /backtest/thresholds, síncrono y solo con la
validación (sección D.1 y decisiones H20, H28 y H33).

Contrato: 200 con las celdas en el orden de la rejilla, K y la celda del mayor Sharpe de
validación; con la estrategia bloqueada, 200 con ``strategy_allowed = false``, las causas y sin
celdas (el mismo contrato que POST /backtest). La rejilla nunca aplica nada: la configuración
devuelta es la evaluada y ``tuning_record`` es solo la plantilla del registro de procedencia.
Errores en español: REJILLA_INVALIDA, PRUEBA_SOLO_EN_ESTUDIO, CONFIGURACION_ANALISIS_INVALIDA y
UMBRALES_INCONSISTENTES antes de cargar ninguna serie; PERIODO_DE_PRUEBA_RESERVADO con los datos.

Datos: el proveedor falso «yahoo» (1.500 observaciones, 60/20/20 → 300 de validación): KO/PEP
cointegrado (la estrategia opera) y XOM/CVX sin cointegración (estrategia bloqueada).
"""

from __future__ import annotations

import json
import math
from typing import Any

import pytest
from api_support import pair_config

from mrlab import DISCLAIMER
from mrlab.analysis.runner import TUNING_SAME_PAIR_NOTE
from mrlab.analysis.thresholds import (
    BLOCKED_NOTE,
    GRID_SELECTION_NOTE,
    HIGHEST_LABEL,
    INCONSISTENT_CODE,
    NEVER_APPLIED_NOTE,
    SELECTION_BIAS_NOTE,
    ThresholdGrid,
    expected_max_normal,
    run_threshold_grid,
    select_highest,
)
from mrlab.api.dto import (
    ThresholdGridRequest,
    ThresholdGridResult,
    core_config,
    threshold_grid_result,
)
from mrlab.api.openapi_models import EducationalOut
from mrlab.reporting.run_config import ThresholdCell, ThresholdTuningRecord

THRESHOLDS = "/api/backtest/thresholds"
PROMOTIONAL = ("óptim", "ganador", "rentable", "recomendad", "mejores", "oportunidad")


def body(a: str = "KO", b: str = "PEP", **grid: Any) -> dict[str, Any]:
    return {"config": pair_config(a, b), **grid}


def error_of(r, status: int, code: str) -> dict[str, Any]:
    assert r.status_code == status, r.text
    err = r.json()["error"]
    assert err["code"] == code, err
    return err


def strict_json(response) -> Any:
    def reject(token: str) -> Any:
        raise AssertionError(f"La respuesta contiene {token}, que no es JSON válido")

    return json.loads(response.text, parse_constant=reject)


@pytest.fixture
def ko_pep(client) -> dict[str, Any]:
    """Rejilla por defecto (5 × 4 con el stop actual) sobre KO/PEP."""
    r = client.post(THRESHOLDS, json=body())
    assert r.status_code == 200, r.text
    return strict_json(r)


# --------------------------------------------------------------------------- contrato 200


def test_contrato_de_los_dto():
    assert issubclass(ThresholdGridResult, EducationalOut)
    fields = set(ThresholdGridResult.model_fields)
    for name in (
        "cells",
        "k_evaluated",
        "highest_index",
        "current_index",
        "strategy_allowed",
        "blocking_causes",
        "sharpe_se",
        "expected_max_k",
        "expected_max_null",
        "tuning_record",
        "notes",
        "synthetic",
        "disclaimer",
    ):
        assert name in fields, name
    assert list(ThresholdGridRequest.model_fields) == [
        "config",
        "entry_values",
        "exit_values",
        "stop_values",
    ]


def test_rejilla_por_defecto_sobre_la_validacion(ko_pep):
    out = ko_pep
    assert out["disclaimer"] == DISCLAIMER
    assert out["synthetic"] is False and out["data_origin"] == "HISTORICO"
    assert out["symbol_a"] == "KO" and out["symbol_b"] == "PEP"
    assert out["strategy_allowed"] is True and out["blocking_causes"] == []
    assert out["grid"] == {
        "entry_values": [1.5, 1.75, 2.0, 2.25, 2.5],
        "exit_values": [0.0, 0.25, 0.5, 0.75],
        "stop_values": None,
    }
    cells = out["cells"]
    assert len(cells) == out["k_total"] == 20
    # Orden de la rejilla: entrada → salida → stop (el stop actual, 3,5).
    order = [(c["entry_z"], c["exit_z"], c["stop_z"]) for c in cells]
    assert order == [(e, x, 3.5) for e in (1.5, 1.75, 2.0, 2.25, 2.5) for x in (0, 0.25, 0.5, 0.75)]
    assert [c["index"] for c in cells] == list(range(20))
    # Todas cumplen salida < entrada < stop: K = 20.
    assert out["k_evaluated"] == 20 and all(c["omitted_code"] is None for c in cells)
    for c in cells:
        assert c["n_trades"] is not None and c["insufficient_sample"] == (c["n_trades"] < 10)
    # Celda actual (2; 0,5; 3,5) y mayor Sharpe de validación con ≥ 10 operaciones.
    assert out["current"] == {"entry_z": 2.0, "exit_z": 0.5, "stop_z": 3.5}
    assert out["current_index"] == 10 and cells[10]["is_current"] is True
    assert out["highest_label"] == HIGHEST_LABEL and out["min_trades"] == 10
    assert out["insufficient_label"] == "n < 10"
    highest = out["highest_index"]
    assert highest is not None and cells[highest]["n_trades"] >= 10
    eligible = [c["sharpe"] for c in cells if c["n_trades"] >= 10 and c["sharpe"] is not None]
    assert cells[highest]["sharpe"] == max(eligible)
    # Error estándar y máximo esperado por azar con K = 20 (D.2).
    years = out["validation_obs"] / out["periods_per_year"]
    assert out["validation_obs"] == 300 and out["periods_per_year"] == 252
    assert out["validation_years"] == pytest.approx(years)
    assert out["sharpe_se"] == pytest.approx(1 / math.sqrt(years))
    assert out["expected_max_k"] == pytest.approx(expected_max_normal(20))
    assert out["expected_max_k"] == pytest.approx(1.8675, abs=1e-4)
    assert out["expected_max_null"] == pytest.approx(out["expected_max_k"] * out["sharpe_se"])
    # Avisos: selección múltiple primero y «nunca se aplica» al final.
    assert out["notes"][0] == SELECTION_BIAS_NOTE == out["selection_bias_note"]
    assert "K = 20 combinaciones evaluadas" in out["notes"][1]
    assert out["notes"][-1] == NEVER_APPLIED_NOTE
    assert set(out["metric_help"]) == {
        "n_trades",
        "sharpe",
        "net_pnl",
        "max_drawdown",
        "total_costs",
    }


def test_la_rejilla_nunca_aplica_nada_y_no_mira_la_prueba(client, ko_pep):
    out = ko_pep
    cfg = out["config"]
    # La configuración devuelta es la evaluada, sin cambios: mismos umbrales y sin registro.
    assert cfg["include_test"] is False and cfg["threshold_tuning"] is None
    assert {k: cfg["strategy"][k] for k in ("entry_z", "exit_z", "stop_z")} == out["current"]
    # Solo la validación: la última fecha es el final de la validación congelada.
    split = cfg["frozen_split"]
    assert out["validation_start"] == split["validation_start"]
    assert out["validation_end"] == split["validation_end"] < split["test_start"]
    # La misma configuración en /backtest da las mismas métricas de validación en la celda actual.
    bt = client.post("/api/backtest", json=cfg).json()
    validation = bt["segments"]["validacion"]["metrics"]
    current = out["cells"][out["current_index"]]
    assert current["n_trades"] == validation["n_trades"]
    assert current["sharpe"] == pytest.approx(validation["sharpe"])
    assert current["net_pnl"] == pytest.approx(validation["net_pnl"])


def test_plantilla_del_registro_y_aplicacion_por_el_cliente(client, ko_pep):
    """El resultado solo propone: ``tuning_record`` es la plantilla del registro. El cliente,
    al confirmar una celda, completa chosen = applied = celda y lo envía con los umbrales; el
    servidor redacta entonces el aviso «validación optimista» (H33)."""
    out = ko_pep
    template = out["tuning_record"]
    cfg = out["config"]
    assert template["k_evaluated"] == 20
    assert template["evaluated_config_hash"] == cfg["config_hash"]
    assert template["pair_key"] == "yahoo:KO|yahoo:PEP" and template["pair_label"] == "KO/PEP"
    assert template["previous"] == out["current"]
    assert template["entry_values"] == out["grid"]["entry_values"]
    assert template["stop_values"] is None
    assert not {"chosen", "applied", "edited_after"} & set(template)

    chosen = out["cells"][out["highest_index"]]
    cell = {k: chosen[k] for k in ("entry_z", "exit_z", "stop_z")}
    record = {**template, "chosen": cell, "applied": cell, "edited_after": False}
    ThresholdTuningRecord.model_validate(record)  # el registro es válido tal cual
    applied = {**cfg, "strategy": {**cfg["strategy"], **cell}, "threshold_tuning": record}
    applied["config_hash"] = None
    r = client.post("/api/backtest", json=applied)
    assert r.status_code == 200, r.text
    note = TUNING_SAME_PAIR_NOTE.format(k=20, edited="")
    assert note in r.json()["notes"]


def test_el_resultado_coincide_con_el_nucleo(app, client, ko_pep):
    cfg = core_config(ThresholdGridRequest.model_validate(body()).config)
    lab = app.state.lab
    run = run_threshold_grid(cfg, ThresholdGrid(), lab.data, lab.studies)
    expected = json.loads(threshold_grid_result(run).model_dump_json())
    assert expected == ko_pep
    assert ko_pep["highest_index"] == select_highest(run.cells, run.current)


def test_combinaciones_incoherentes_se_omiten_y_no_cuentan_en_k(client):
    r = client.post(
        THRESHOLDS,
        json=body(entry_values=[1.0, 2.0], exit_values=[0.5, 1.5], stop_values=[1.8, 3.0]),
    )
    assert r.status_code == 200, r.text
    out = strict_json(r)
    omitted = [c for c in out["cells"] if c["omitted_code"] is not None]
    assert out["k_total"] == 8 and out["k_evaluated"] == 8 - len(omitted)
    assert all(c["omitted_code"] == INCONSISTENT_CODE for c in omitted)
    assert all(c["omitted_reason"] == "umbrales incoherentes" for c in omitted)
    assert all(c["n_trades"] is None and c["sharpe"] is None for c in omitted)
    for c in out["cells"]:
        coherent = c["exit_z"] < c["entry_z"] < c["stop_z"]
        assert (c["omitted_code"] is None) == coherent
    assert out["tuning_record"]["k_evaluated"] == out["k_evaluated"]
    assert out["tuning_record"]["stop_values"] == [1.8, 3.0]
    assert any("se omitieron por umbrales incoherentes" in n for n in out["notes"])
    # Los umbrales actuales (2; 0,5; 3,5) no están en esta rejilla.
    assert out["current_index"] is None


def test_con_seleccion_del_ranking_el_aviso_se_suma_al_de_k(client):
    cfg = pair_config(selection_record={"ranking_hash": "a" * 64, "n_pairs": 91, "rank": 2})
    r = client.post(THRESHOLDS, json={"config": cfg, "entry_values": [2.0], "exit_values": [0.5]})
    assert r.status_code == 200, r.text
    notes = r.json()["notes"]
    assert notes[0] == SELECTION_BIAS_NOTE
    assert GRID_SELECTION_NOTE.format(n_pairs=91) in notes


# --------------------------------------------------------------------------- estrategia bloqueada


def test_estrategia_bloqueada_responde_200_sin_mapa_y_con_causas(client):
    """Contrato de D.1: con la estrategia bloqueada (XOM/CVX, sin cointegración) la respuesta es
    200 con strategy_allowed = false, las causas con código y texto y cells vacía, igual que
    POST /backtest; nunca se propone una celda ni un registro."""
    r = client.post(THRESHOLDS, json=body("XOM", "CVX"))
    assert r.status_code == 200, r.text
    out = strict_json(r)
    assert out["disclaimer"] == DISCLAIMER and out["synthetic"] is False
    assert out["strategy_allowed"] is False
    assert out["cells"] == [] and out["k_evaluated"] == 0
    assert out["highest_index"] is None and out["current_index"] is None
    assert out["tuning_record"] is None
    assert out["sharpe_se"] is None and out["expected_max_null"] is None
    assert out["notes"][0] == BLOCKED_NOTE
    causes = out["blocking_causes"]
    assert causes and all(c["code"] and c["message"] for c in causes)
    # Las mismas causas que explica blocked_reason en POST /backtest.
    bt = client.post("/api/backtest", json=pair_config("XOM", "CVX")).json()
    assert bt["strategy_allowed"] is False and bt["segments"] == {}
    for cause in causes:
        assert cause["message"] in bt["blocked_reason"]
    assert out["status"] == bt["status"] and out["config"]["include_test"] is False


# --------------------------------------------------------------------------- errores (400 y 422)


@pytest.mark.parametrize(
    ("grid", "campo"),
    [
        ({"entry_values": [2.0, 2.0]}, "entry_values"),  # duplicado
        ({"entry_values": [2, 2.0]}, "entry_values"),  # 2 y 2,0 son el mismo valor
        ({"entry_values": [-1.0]}, "entry_values"),  # entrada ≤ 0
        ({"entry_values": [0]}, "entry_values"),
        ({"exit_values": [-0.25]}, "exit_values"),  # salida < 0
        ({"stop_values": [0.0]}, "stop_values"),  # stop ≤ 0
        ({"entry_values": []}, "entry_values"),  # vacía
        ({"entry_values": [1 + i / 10 for i in range(9)]}, "entry_values"),  # 9 > 8
        ({"exit_values": [i / 10 for i in range(7)]}, "exit_values"),  # 7 > 6
        ({"stop_values": [3.0, 3.5, 4.0, 4.5, 5.0]}, "stop_values"),  # 5 > 4
        ({"entry_values": ["dos"]}, "entry_values"),  # no es un número
        ({"entry_values": [True]}, "entry_values"),  # booleano
        ({"entry_values": 2.0}, "entry_values"),  # no es una lista
        ({"entry_values": None}, "entry_values"),
    ],
)
def test_rejilla_invalida_en_espanol_sin_cargar_datos(client, fake_yahoo, grid, campo):
    err = error_of(client.post(THRESHOLDS, json=body(**grid)), 400, "REJILLA_INVALIDA")
    assert err["message"].startswith("Rejilla de umbrales no válida:")
    assert err["details"]["campo"] == campo
    assert fake_yahoo.calls == []


def test_valores_infinitos_son_rejilla_invalida(client, fake_yahoo):
    payload = json.dumps(body()).replace(
        '"config"', '"entry_values": [1e999], "config"', 1
    )  # JSON admite 1e999, que Python lee como infinito
    r = client.post(THRESHOLDS, content=payload, headers={"content-type": "application/json"})
    err = error_of(r, 400, "REJILLA_INVALIDA")
    assert "finitos" in err["message"]
    assert fake_yahoo.calls == []


def test_ninguna_combinacion_coherente_es_rejilla_invalida(client, fake_yahoo):
    # Con el stop actual (3,5): ninguna salida es menor que la entrada.
    err = error_of(
        client.post(THRESHOLDS, json=body(entry_values=[1.0], exit_values=[1.0, 1.5])),
        400,
        "REJILLA_INVALIDA",
    )
    assert "salida < entrada < stop" in err["message"] and "3,5" in err["message"]
    assert fake_yahoo.calls == []


def test_include_test_es_400_prueba_solo_en_estudio(client, fake_yahoo):
    r = client.post(THRESHOLDS, json={"config": pair_config(include_test=True)})
    err = error_of(r, 400, "PRUEBA_SOLO_EN_ESTUDIO")
    assert "una sola vez" in err["message"] and "validación" in err["message"]
    assert fake_yahoo.calls == []


def test_division_sin_validacion_es_400(client, fake_yahoo):
    cfg = pair_config(analysis={"split": {"train": 0.8, "validation": 0.0, "test": 0.2}})
    err = error_of(
        client.post(THRESHOLDS, json={"config": cfg}), 400, "CONFIGURACION_ANALISIS_INVALIDA"
    )
    assert "validación" in err["message"]
    assert fake_yahoo.calls == []


def test_umbrales_actuales_inconsistentes_son_400(client, fake_yahoo):
    cfg = pair_config(strategy={"entry_z": 2.0, "exit_z": 2.5, "stop_z": 3.5})
    error_of(client.post(THRESHOLDS, json={"config": cfg}), 400, "UMBRALES_INCONSISTENTES")
    assert fake_yahoo.calls == []


def test_reserva_f25_periodo_de_prueba_reservado(client):
    """Un estudio del mismo par con la prueba pendiente dentro de formación + validación de esta
    configuración → 400 PERIODO_DE_PRUEBA_RESERVADO (decisión F25)."""
    split = {"train": 0.5, "validation": 0.1, "test": 0.4}
    r = client.post("/api/studies", json={"config": pair_config(analysis={"split": split})})
    assert r.status_code == 201, r.text
    study_id = r.json()["study"]["id"]
    err = error_of(client.post(THRESHOLDS, json=body()), 400, "PERIODO_DE_PRUEBA_RESERVADO")
    assert err["details"]["study_id"] == study_id


def test_demasiadas_recalibraciones_son_400_sin_cargar_datos(client, fake_yahoo, ko_pep):
    """Revisión de la fase 4 (H54): con «every» = 1 y una validación de 1.512 observaciones la
    rejilla síncrona tardaba minutos (el proxy cortaba a los 300 s con un 503 engañoso). Con la
    configuración fijada (frozen_split) se rechaza antes de leer datos, en español y con el
    «every» mínimo que cabe."""
    cfg = ko_pep["config"]
    cfg["frozen_split"]["n_validation"] = 1_512
    cfg["strategy"]["beta_recalibration"] = {"window": 2_520, "every": 1}
    calls = len(fake_yahoo.calls)
    err = error_of(
        client.post(THRESHOLDS, json={"config": cfg}), 400, "CONFIGURACION_ESTRATEGIA_INVALIDA"
    )
    assert "volvería a estimar β 1.512 veces" in err["message"]
    assert "como mucho 1.000 recalibraciones" in err["message"]
    assert "Recalibra cada 2 observaciones o más" in err["message"]
    # El alumno ve la etiqueta de la interfaz; el nombre del campo va solo en details.
    assert "«Recalibrar cada»" in err["message"] and "every" not in err["message"]
    assert err["details"]["every_minimo"] == 2 and err["details"]["maximo"] == 1_000
    assert len(fake_yahoo.calls) == calls


def test_campos_desconocidos_son_422(client, fake_yahoo):
    err = error_of(
        client.post(THRESHOLDS, json={**body(), "apply": True}), 422, "PETICION_INVALIDA"
    )
    assert err["details"]["campos"][0]["campo"] == "apply"
    error_of(client.post(THRESHOLDS, json={"entry_values": [2.0]}), 422, "PETICION_INVALIDA")
    assert fake_yahoo.calls == []


# --------------------------------------------------------------------------- documentación


def test_openapi_documenta_la_ruta_y_sus_400(client):
    spec = client.get("/openapi.json").json()
    op = spec["paths"][THRESHOLDS]["post"]
    assert op["tags"] == ["backtest"]
    assert op["summary"] == "Rejilla de umbrales (solo validación)"
    assert "nunca" in op["description"].lower() and "strategy_allowed = false" in op["description"]
    bad = op["responses"]["400"]["description"]
    for code in (
        "PRUEBA_SOLO_EN_ESTUDIO",
        "REJILLA_INVALIDA",
        "CONFIGURACION_ANALISIS_INVALIDA",
        "PERIODO_DE_PRUEBA_RESERVADO",
        "UMBRALES_INCONSISTENTES",
        "DIVISION_INCOHERENTE",
        "CONFIGURACION_ESTRATEGIA_INVALIDA",
        "RECALIBRACION_CON_Z_MOVIL",
        "FAMILIA_FDR_NO_COINCIDE",
    ):
        assert code in bad, code
    assert bad.count("CONFIGURACION_ANALISIS_INVALIDA") == 1
    assert bad.count("CONFIGURACION_ESTRATEGIA_INVALIDA") == 1
    assert "1.000 recalibraciones" in bad and "1.000 recalibraciones" in op["description"]
    assert "fdr_family" in bad
    for status in ("422", "500"):
        assert status in op["responses"]
    schemas = spec["components"]["schemas"]
    assert "ThresholdGridRequest" in schemas and "ThresholdGridResult" in schemas
    assert schemas["ThresholdGridRequest"]["additionalProperties"] is False


def test_sin_lenguaje_promocional(ko_pep, client):
    blocked = client.post(THRESHOLDS, json=body("XOM", "CVX")).json()
    for out in (ko_pep, blocked):
        texts = " ".join(
            [*out["notes"], out["note"], out["highest_label"], out["selection_bias_note"]]
        ).lower()
        for word in PROMOTIONAL:
            assert word not in texts, word


def test_la_plantilla_valida_como_registro_del_nucleo(ko_pep):
    template = ko_pep["tuning_record"]
    cell = ThresholdCell(entry_z=2.25, exit_z=0.25, stop_z=3.5).model_dump()
    record = ThresholdTuningRecord.model_validate({**template, "chosen": cell, "applied": cell})
    assert record.edited_after is False and record.k_evaluated == ko_pep["k_evaluated"]


def test_fixtures_de_la_rejilla_al_dia(capsys):
    """Los fixtures de la pestaña 5 (``Estrategia/fixtures/rejilla-*.json``) son respuestas reales
    de la API: si cambian las notas o los campos de la rejilla sin regenerarlos con
    ``backend/scripts/gen_fixture_rejilla.py``, esta prueba falla (antes se editaban a mano)."""
    import importlib.util
    import sys
    from pathlib import Path

    path = Path(__file__).resolve().parents[2] / "scripts" / "gen_fixture_rejilla.py"
    spec = importlib.util.spec_from_file_location("gen_fixture_rejilla", path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules.setdefault(spec.name, module)
    spec.loader.exec_module(sys.modules[spec.name])
    script = sys.modules[spec.name]
    assert script.main(["--check"]) == 0
    assert "están al día" in capsys.readouterr().out
    for name in ("rejilla-cointegrado.json", "rejilla-independientes.json"):
        stored = json.loads((script.DEFAULT_DIR / name).read_text(encoding="utf-8"))
        assert stored["synthetic"] is True
        assert stored["disclaimer"] == DISCLAIMER
