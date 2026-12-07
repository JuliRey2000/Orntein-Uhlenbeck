"""/docs es parte del entregable: el esquema OpenAPI está completo y en español.

- Cada endpoint tiene resumen y descripción propios (no los que FastAPI deriva del nombre de la
  función), etiquetas en español y sus errores documentados con el formato ``ErrorResponse``.
- Ningún texto de FastAPI en inglés («Successful Response», «Validation Error»…), ningún esquema
  ``HTTPValidationError`` y ningún nombre automático ``Body_…``.
- Cada modelo y cada campo tienen descripción; los valores de enumeraciones y ejemplos no son
  palabras inglesas dirigidas al usuario.
- ``backend/openapi.json`` (versionado, para generar los tipos TypeScript) está al día.
"""

from __future__ import annotations

import importlib.util
import json
import re
from pathlib import Path
from typing import Any

import pytest
from fastapi.routing import APIRoute

from mrlab.api.main import API_PREFIX, TAGS, create_app, openapi_text
from mrlab.config import BACKEND_ROOT

OPENAPI_FILE = BACKEND_ROOT / "openapi.json"
EXPORT_SCRIPT = BACKEND_ROOT / "scripts" / "export_openapi.py"

#: Textos por defecto de FastAPI/Starlette (en inglés) que no deben aparecer en /docs.
FASTAPI_DEFAULTS = ("Successful Response", "Validation Error", "Unprocessable", "Not Found")

#: Palabras funcionales inglesas: su presencia en un texto delata una descripción en inglés.
ENGLISH_WORDS = frozenset(
    {
        "the", "and", "with", "for", "from", "is", "are", "this", "that", "these", "returns",
        "response", "successful", "request", "required", "should", "must", "not", "invalid",
        "found", "get", "create", "update", "delete", "upload", "search", "field", "input",
        "output", "default", "of", "to", "on", "an", "if", "when", "will", "be", "has", "have",
        "which", "list", "load", "run",
    }
)  # fmt: skip

#: Valores de enumeraciones o ejemplos que serían texto en inglés para el usuario.
ENGLISH_VALUES = frozenset(
    {
        "long", "short", "train", "training", "test", "testing", "validation", "index", "future",
        "futures", "equity", "stock", "crypto", "adjusted", "close", "synthetic", "historical",
        "pending", "running", "completed", "done", "failed", "cancelled", "canceled", "warning",
        "levels", "differences", "fixed", "rolling", "exact", "less", "greater", "than", "valid",
        "invalid", "insufficient", "unstable", "evidence", "doubtful", "forced", "success",
        "other", "file", "online", "price", "currency",
        # fase 4: ranking, avance por ventanas, recalibración de β y rejilla de umbrales
        "walk", "forward", "window", "windows", "grid", "threshold", "thresholds",
        "score", "weights", "rebalance", "rebalancing", "tuning", "universe", "pair", "pairs",
        "family", "excluded", "discarded", "classified", "evaluated", "trade", "trades", "end",
        "segment", "estimation", "evaluation", "recalibration", "comparison", "job",
    }
)  # fmt: skip

HTTP_METHODS = {"get", "post", "put", "delete", "patch"}


@pytest.fixture(scope="module")
def spec() -> dict[str, Any]:
    from mrlab.api.main import app

    return app.openapi()


def _operations(spec: dict[str, Any]):
    for path, item in spec["paths"].items():
        for method, op in item.items():
            if method in HTTP_METHODS:
                yield path, method, op


def _english_words(text: str) -> list[str]:
    """Palabras inglesas de un texto, sin contar identificadores ni valores citados.

    Se ignoran los fragmentos «…» y `…`, las palabras con «_», «.», «-», «/» o llaves (nombres
    de archivo, campos, rutas, «p-value») y las siglas en mayúsculas (GET, ZIP)."""
    text = re.sub(r"«[^»]*»|`[^`]*`", " ", text)
    found = []
    for raw in text.split():
        if re.search(r"[_./{}\-]", raw):
            continue
        word = re.sub(r"[^A-Za-zÁÉÍÓÚáéíóúñÑüÜ]", "", raw)
        if not word or word.isupper():
            continue
        if word.lower() in ENGLISH_WORDS:
            found.append(word)
    return found


def _texts(node: Any, path: str = ""):
    """(ruta, texto) de cada summary/description del esquema."""
    if isinstance(node, dict):
        for key, value in node.items():
            here = f"{path}/{key}"
            if key in ("summary", "description") and isinstance(value, str):
                yield here, value
            yield from _texts(value, here)
    elif isinstance(node, list):
        for value in node:
            yield from _texts(value, path)


# --------------------------------------------------------------------------- endpoints


def _api_routes(routes) -> list[APIRoute]:
    """Rutas de la API, también las de routers incluidos (FastAPI 0.14x los incluye de forma
    diferida: ``app.routes`` contiene el router incluido, no sus rutas)."""
    found: list[APIRoute] = []
    for route in routes:
        if isinstance(route, APIRoute):
            found.append(route)
        sub = getattr(route, "original_router", None)
        if sub is not None:
            found += _api_routes(sub.routes)
    return found


def test_every_route_has_its_own_spanish_summary_and_description(spec):
    routes = _api_routes(create_app().routes)
    n_operations = sum(1 for _ in _operations(spec))
    assert sum(len(r.methods) for r in routes) == n_operations
    for route in routes:
        where = f"{sorted(route.methods)} {route.path}"
        # summary explícito: FastAPI, si falta, lo deriva del nombre (inglés) de la función.
        assert route.summary, f"{where}: falta summary"
        assert route.description and route.description.strip(), f"{where}: falta description"
        assert route.response_description != "Successful Response", where
        assert not _english_words(route.summary), f"{where}: {route.summary}"


def test_paths_and_tags_of_every_operation(spec):
    tag_names = {t["name"] for t in TAGS}
    for path, method, op in _operations(spec):
        where = f"{method.upper()} {path}"
        assert path.startswith(API_PREFIX + "/"), where
        assert op["tags"] and set(op["tags"]) <= tag_names, where
        assert op["summary"].strip() and op["description"].strip(), where


def test_tags_are_spanish_and_described(spec):
    names = [t["name"] for t in spec["tags"]]
    assert names == [t["name"] for t in TAGS]
    for tag in spec["tags"]:
        assert tag["description"].strip()
        assert not _english_words(tag["description"]), tag
    used = {tag for _, _, op in _operations(spec) for tag in op["tags"]}
    assert used == set(names)


def test_errors_are_documented_with_the_error_model(spec):
    for path, method, op in _operations(spec):
        where = f"{method.upper()} {path}"
        responses = op["responses"]
        assert "500" in responses, where
        has_input = bool(op.get("parameters")) or "requestBody" in op
        if has_input:
            # Con parámetros, el 422 propio (en español), nunca el HTTPValidationError de FastAPI.
            assert "422" in responses, where
        for code, response in responses.items():
            assert response["description"] not in FASTAPI_DEFAULTS, f"{where} {code}"
            if int(code) >= 400:
                schema = response["content"]["application/json"]["schema"]
                assert schema == {"$ref": "#/components/schemas/ErrorResponse"}, f"{where} {code}"
            else:
                assert code in ("200", "201", "202", "204"), f"{where} {code}"


def test_no_fastapi_english_defaults_anywhere(spec):
    text = json.dumps(spec, ensure_ascii=False)
    for default in FASTAPI_DEFAULTS:
        assert default not in text, default
    schemas = spec["components"]["schemas"]
    assert "HTTPValidationError" not in schemas
    assert "ValidationError" not in schemas
    assert not [name for name in schemas if name.startswith("Body_")]
    assert not [name for name in schemas if name.startswith("mrlab__")]  # nombres duplicados


def test_all_summaries_and_descriptions_are_spanish(spec):
    offenders = [(path, words) for path, text in _texts(spec) if (words := _english_words(text))]
    assert offenders == []


# --------------------------------------------------------------------------- modelos


def test_every_schema_and_field_is_described(spec):
    missing = []
    for name, schema in spec["components"]["schemas"].items():
        if not (schema.get("description") or "").strip():
            missing.append(name)
        for prop, info in (schema.get("properties") or {}).items():
            if not (info.get("description") or "").strip():
                missing.append(f"{name}.{prop}")
    assert missing == []


def _values(node: Any, inside_example: bool = False):
    """Valores de enum/const (y los textos de los ejemplos) de todo el esquema."""
    if isinstance(node, dict):
        for key, value in node.items():
            if key == "enum":
                yield from (v for v in value if isinstance(v, str))
            elif key == "const" and isinstance(value, str):
                yield value
            elif key in ("example", "examples"):
                yield from _values(value, inside_example=True)
            else:
                yield from _values(value, inside_example)
    elif isinstance(node, list):
        for value in node:
            yield from _values(value, inside_example)
    elif inside_example and isinstance(node, str):
        yield node


def test_enum_and_example_values_are_not_english(spec):
    values = set(_values(spec))
    assert {"evidencia", "prueba", "SINTETICO", "largo_spread"} <= values
    offenders = sorted(
        v for v in values if any(t.lower() in ENGLISH_VALUES for t in re.split(r"[_\-\s]+", v))
    )
    assert offenders == []


def test_spanish_checks_detect_english():
    """Autoverificación de las heurísticas: un texto en inglés sí se detecta."""
    assert _english_words("Returns the list of jobs") == ["Returns", "the", "list", "of"]
    assert _english_words("Ejecuta el run_config.json con GET /api/jobs y el p-value") == []
    assert any(t in ENGLISH_VALUES for t in "long_spread".split("_"))


# --------------------------------------------------------------------------- archivo versionado


def _load_export_script():
    module_spec = importlib.util.spec_from_file_location("export_openapi", EXPORT_SCRIPT)
    assert module_spec is not None and module_spec.loader is not None
    module = importlib.util.module_from_spec(module_spec)
    module_spec.loader.exec_module(module)
    return module


def test_versioned_openapi_file_is_up_to_date():
    assert OPENAPI_FILE.is_file(), "falta backend/openapi.json: ejecuta `make openapi`"
    current = OPENAPI_FILE.read_text(encoding="utf-8")
    assert current == openapi_text(), (
        "backend/openapi.json no está al día con el código de la API: ejecuta `make openapi` "
        "(python backend/scripts/export_openapi.py) y versiona el resultado."
    )
    assert json.loads(current)["info"]["title"].startswith("Laboratorio de Reversión a la Media")


def test_openapi_text_is_stable_and_independent_of_settings(tmp_path, lab_settings, registry):
    other = create_app(lab_settings, registry)
    assert openapi_text(other) == openapi_text()
    assert openapi_text() == openapi_text()
    assert not lab_settings.data_dir.exists()


def test_export_script_writes_and_checks(tmp_path: Path, capsys):
    script = _load_export_script()
    out = tmp_path / "openapi.json"
    assert script.main(["--check", "--output", str(out)]) == 1  # no existe
    assert "no está al día" in capsys.readouterr().err
    assert script.main(["--output", str(out)]) == 0
    assert out.read_bytes() == openapi_text().encode("utf-8")
    assert b"\r\n" not in out.read_bytes()
    assert script.main(["--check", "--output", str(out)]) == 0
    out.write_text("{}\n", encoding="utf-8")
    assert script.main(["--check", "--output", str(out)]) == 1


# --------------------------------------------------------------------------- fase 4 (WP8e)
#
# Contrato de las rutas nuevas de la fase 4: descritas en español, con 422 y 500, sus 400 y sus
# «errores del trabajo» documentados (F45) y los códigos de la decisión H25 en cada ruta por la
# que pueden salir.

#: Rutas nuevas de la fase 4 (método, ruta).
PHASE4_ROUTES = (
    ("post", "/api/universe/rank"),
    ("post", "/api/universe/rank/replay"),
    ("get", "/api/universe/synthetic"),
    ("post", "/api/universe/rank/{job_id}/export"),
    ("post", "/api/walkforward"),
    ("post", "/api/walkforward/export"),
    ("post", "/api/backtest/thresholds"),
)
RANK = ("post", "/api/universe/rank")
REPLAY = ("post", "/api/universe/rank/replay")
SYNTHETIC = ("get", "/api/universe/synthetic")
RANK_EXPORT = ("post", "/api/universe/rank/{job_id}/export")
WALKFORWARD = ("post", "/api/walkforward")
WALKFORWARD_EXPORT = ("post", "/api/walkforward/export")
THRESHOLDS = ("post", "/api/backtest/thresholds")

#: Rutas que ejecutan un par con un RunConfigIn (o un run_config.json) recibido.
PAIR_RUN_ROUTES = (
    ("post", "/api/pairs/analyze"),
    ("post", "/api/backtest"),
    ("post", "/api/backtest/compare"),
    ("post", "/api/export"),
    ("post", "/api/report"),
    ("post", "/api/studies"),
    ("post", "/api/studies/{study_id}/test"),
    ("get", "/api/studies/{study_id}/export"),
    ("get", "/api/studies/{study_id}/report"),
    ("post", "/api/runs/replay"),
    ("post", "/api/runs/replay/json"),
    THRESHOLDS,
)
#: Rutas que validan unos StrategyParams recibidos (recalibración de β incluida).
STRATEGY_ROUTES = (
    *PAIR_RUN_ROUTES,
    ("put", "/api/studies/{study_id}/config"),
    RANK,
    REPLAY,
    WALKFORWARD,
    WALKFORWARD_EXPORT,
)

JOB_PART = "trabajo"
#: Dónde se documenta cada código de la decisión H25: (método, ruta, respuesta) con respuesta =
#: código HTTP cuya descripción lo nombra, o «trabajo» si es un error del trabajo que crea la
#: ruta (párrafo «Errores del trabajo» de su descripción).
H25_WHERE: dict[str, tuple[tuple[str, str, str], ...]] = {
    "CONFIGURACION_ESTRATEGIA_INVALIDA": tuple((*r, "400") for r in STRATEGY_ROUTES),
    "RECALIBRACION_CON_Z_MOVIL": tuple((*r, "400") for r in STRATEGY_ROUTES),
    "REJILLA_INVALIDA": ((*THRESHOLDS, "400"),),
    "PESOS_INVALIDOS": ((*RANK, "400"), (*REPLAY, "400"), (*RANK_EXPORT, "400")),
    "UNIVERSO_DUPLICADO": ((*RANK, "400"), (*REPLAY, "400")),
    "UNIVERSO_INSUFICIENTE": (
        (*RANK, "400"),
        (*RANK, JOB_PART),
        (*REPLAY, "400"),
        (*REPLAY, JOB_PART),
    ),
    "UNIVERSO_SIN_HISTORIAL_COMUN": ((*RANK, JOB_PART), (*REPLAY, JOB_PART)),
    "RANKING_EN_CURSO": ((*RANK, "400"), (*REPLAY, "400")),
    "TRABAJO_DE_OTRO_TIPO": ((*RANK_EXPORT, "400"),),
    "TRABAJO_NO_TERMINADO": ((*RANK_EXPORT, "409"),),
    "TRABAJO_SIN_RESULTADO": ((*RANK_EXPORT, "409"),),
    "RANKING_CONFIG_HASH_DISTINTO": ((*REPLAY, "400"),),
    "RANKING_CONFIG_VERSION_DESCONOCIDA": ((*REPLAY, "400"),),
    "RECALIBRACION_NO_DISPONIBLE_EN_AVANCE": ((*WALKFORWARD, "400"), (*WALKFORWARD_EXPORT, "400")),
    "VENTANAS_INSUFICIENTES": ((*WALKFORWARD, JOB_PART), (*WALKFORWARD_EXPORT, "400")),
    "FAMILIA_FDR_NO_COINCIDE": tuple((*r, "400") for r in PAIR_RUN_ROUTES),
}
#: Los 16 códigos nuevos de la decisión H25.
H25_CODES = tuple(H25_WHERE)

SRC_ROOT = BACKEND_ROOT / "src" / "mrlab"
#: Archivos que solo DOCUMENTAN códigos (sus constantes no cuentan como «existe en el código»).
DOC_ONLY_SOURCES = ("api/schemas.py", "api/openapi_docs.py", "api/routers/")


def _operation(spec: dict[str, Any], method: str, path: str) -> dict[str, Any]:
    assert path in spec["paths"], f"falta la ruta {path}"
    assert method in spec["paths"][path], f"falta {method.upper()} {path}"
    return spec["paths"][path][method]


def _job_errors_paragraph(description: str) -> str:
    """Párrafo «Errores del trabajo (…): …» de la descripción de una ruta que crea un trabajo."""
    start = description.find("Errores del trabajo")
    assert start >= 0, "la descripción no tiene el párrafo «Errores del trabajo» (F45)"
    depth = 0
    for i in range(start, len(description)):
        char = description[i]
        depth += {"(": 1, ")": -1}.get(char, 0)
        if char == "." and depth == 0:  # el punto final, fuera de los paréntesis
            return description[start : i + 1]
    return description[start:]


def _documented_text(op: dict[str, Any], part: str) -> str:
    if part == JOB_PART:
        return _job_errors_paragraph(op["description"])
    assert part in op["responses"], f"falta la respuesta {part}"
    return op["responses"][part]["description"]


def test_las_rutas_nuevas_de_la_fase_4_estan_todas_en_el_contrato(spec):
    found = {
        (method, path)
        for path, method, _ in _operations(spec)
        if path.startswith(("/api/universe", "/api/walkforward")) or path == THRESHOLDS[1]
    }
    assert found == set(PHASE4_ROUTES)


@pytest.mark.parametrize(("method", "path"), PHASE4_ROUTES)
def test_las_rutas_nuevas_estan_en_espanol_con_422_y_500(spec, method, path):
    op = _operation(spec, method, path)
    where = f"{method.upper()} {path}"
    for key in ("summary", "description"):
        assert op[key].strip() and not _english_words(op[key]), (where, key)
    assert op["tags"] and not any(_english_words(tag) for tag in op["tags"]), where
    for code, response in op["responses"].items():
        text = response["description"]
        assert text.strip() and not _english_words(text), (where, code)
        assert text not in FASTAPI_DEFAULTS, (where, code)
    assert "500" in op["responses"], where
    if (method, path) == SYNTHETIC:
        # Sin parámetros ni cuerpo no hay nada que validar: un 422 no puede ocurrir.
        assert not op.get("parameters") and "requestBody" not in op
    else:
        assert "422" in op["responses"], where
        assert "400" in op["responses"], where


@pytest.mark.parametrize("code", H25_CODES)
def test_cada_codigo_de_h25_esta_documentado_donde_puede_salir(spec, code):
    for method, path, part in H25_WHERE[code]:
        text = _documented_text(_operation(spec, method, path), part)
        assert code in text, f"{code} no está documentado en {method.upper()} {path} ({part})"


def _code_constants() -> dict[str, list[str]]:
    """Textos constantes (no docstrings) del código del laboratorio → archivos donde aparecen,
    sin contar los archivos que solo documentan."""
    import ast

    found: dict[str, list[str]] = {}
    for file in sorted(SRC_ROOT.rglob("*.py")):
        rel = file.relative_to(SRC_ROOT).as_posix()
        if rel.startswith(DOC_ONLY_SOURCES):
            continue
        tree = ast.parse(file.read_text(encoding="utf-8"))
        docstrings = {
            id(node.body[0].value)
            for node in ast.walk(tree)
            if isinstance(node, ast.Module | ast.ClassDef | ast.FunctionDef | ast.AsyncFunctionDef)
            and node.body
            and isinstance(node.body[0], ast.Expr)
            and isinstance(node.body[0].value, ast.Constant)
        }
        for node in ast.walk(tree):
            if (
                isinstance(node, ast.Constant)
                and isinstance(node.value, str)
                and id(node) not in docstrings
            ):
                found.setdefault(node.value, []).append(rel)
    return found


def test_cada_codigo_de_h25_existe_en_el_codigo_y_su_estado_http_es_el_documentado():
    from mrlab.api.errors import CONFLICT_CODES, NOT_FOUND_CODES

    constants = _code_constants()
    for code in H25_CODES:
        assert code in constants, f"{code} no se lanza en ningún sitio del código"
        statuses = {part for _, _, part in H25_WHERE[code] if part != JOB_PART}
        for status in statuses:
            if status == "409":
                assert code in CONFLICT_CODES, code
            elif status == "400":
                assert code not in CONFLICT_CODES | NOT_FOUND_CODES, code


def test_los_errores_del_trabajo_de_cada_ruta_estan_documentados(spec):
    from mrlab.api.routers.backtest import COMPARE_JOB_CODES
    from mrlab.api.routers.universe import RANK_JOB_CODES, REPLAY_JOB_CODES
    from mrlab.api.routers.walkforward import WALKFORWARD_JOB_CODES
    from mrlab.api.schemas import job_errors

    expected = {
        ("post", "/api/backtest/compare"): COMPARE_JOB_CODES,
        RANK: RANK_JOB_CODES,
        REPLAY: REPLAY_JOB_CODES,
        WALKFORWARD: WALKFORWARD_JOB_CODES,
    }
    for (method, path), codes in expected.items():
        description = _operation(spec, method, path)["description"]
        assert job_errors(codes) in description, path
        paragraph = _job_errors_paragraph(description)
        for code in codes:
            assert code in paragraph, (path, code)
    # Los datos que en el trabajo son errores del trabajo, en la exportación síncrona son 400.
    for code in ("PERIODO_DE_PRUEBA_RESERVADO", "VENTANAS_INSUFICIENTES", "DIVISION_INCOHERENTE"):
        assert code in WALKFORWARD_JOB_CODES
        assert code in _operation(spec, *WALKFORWARD_EXPORT)["responses"]["400"]["description"]
    # GET /api/jobs/{job_id} remite a esas rutas y nombra los errores comunes a todo trabajo.
    job = _operation(spec, "get", "/api/jobs/{job_id}")
    for method, path in expected:
        assert f"{method.upper()} {path}" in job["description"], path
    for code in ("CARPETA_DATOS_SIN_PERMISOS", "ERROR_INTERNO"):
        assert code in job["description"], code
    assert "TRABAJO_NO_ENCONTRADO" in job["responses"]["404"]["description"]


def test_la_exportacion_del_ranking_documenta_la_tabla_de_a7(spec):
    op = _operation(spec, *RANK_EXPORT)
    responses = op["responses"]
    assert "TRABAJO_NO_ENCONTRADO" in responses["404"]["description"]
    assert "TRABAJO_DE_OTRO_TIPO" in responses["400"]["description"]
    for code in ("TRABAJO_NO_TERMINADO", "TRABAJO_SIN_RESULTADO"):
        assert code in responses["409"]["description"], code
    for code in (
        "TRABAJO_NO_ENCONTRADO",
        "TRABAJO_DE_OTRO_TIPO",
        "TRABAJO_NO_TERMINADO",
        "TRABAJO_SIN_RESULTADO",
    ):
        assert code in op["description"], code  # F45: también en la descripción de la ruta


def _refs(node: Any) -> set[str]:
    found: set[str] = set()
    if isinstance(node, dict):
        for key, value in node.items():
            if key == "$ref" and isinstance(value, str):
                found.add(value.rsplit("/", 1)[-1])
            else:
                found |= _refs(value)
    elif isinstance(node, list):
        for value in node:
            found |= _refs(value)
    return found


def _reachable_schemas(spec: dict[str, Any], roots: set[str]) -> set[str]:
    schemas = spec["components"]["schemas"]
    seen: set[str] = set()
    pending = list(roots)
    while pending:
        name = pending.pop()
        if name in seen:
            continue
        seen.add(name)
        pending += sorted(_refs(schemas[name]) - seen)
    return seen


def _enum_nodes(node: Any, where: str, description: str):
    """(ubicación, valores, descripción más cercana) de cada enum/const de un esquema."""
    if isinstance(node, dict):
        own = node.get("description")
        description = own.strip() if isinstance(own, str) and own.strip() else description
        values = list(node.get("enum") or [])
        if isinstance(node.get("const"), str):
            values.append(node["const"])
        if values:
            yield where, values, description
        for key, value in node.items():
            if key in ("enum", "const", "description", "examples", "example"):
                continue
            if key == "properties":  # nombre del campo → su esquema (sin heredar descripción)
                for prop, sub in value.items():
                    yield from _enum_nodes(sub, f"{where}.{prop}", "")
                continue
            yield from _enum_nodes(value, f"{where}/{key}", description)
    elif isinstance(node, list):
        for value in node:
            yield from _enum_nodes(value, where, description)


def test_los_enums_de_las_rutas_nuevas_estan_en_espanol_y_descritos(spec):
    roots: set[str] = {"RankingResult", "WalkForwardResult", "ThresholdGridResult"}
    for method, path in PHASE4_ROUTES:
        roots |= _refs(_operation(spec, method, path))
    schemas = spec["components"]["schemas"]
    reachable = _reachable_schemas(spec, roots)
    assert {"UniverseRankRequest", "WalkForwardRequest", "ThresholdGridRequest"} <= reachable
    problems = []
    n_enums = 0
    for name in sorted(reachable):
        schema = schemas[name]
        for prop, info in (schema.get("properties") or {}).items():
            for where, _values, description in _enum_nodes(info, f"{name}.{prop}", ""):
                n_enums += 1
                if not description or _english_words(description):
                    problems.append((where, "sin descripción en español", description))
        if "enum" in schema:
            n_enums += 1
            description = (schema.get("description") or "").strip()
            if not description or _english_words(description):
                problems.append((name, "sin descripción en español", description))
        for where, values, _ in _enum_nodes(schema, name, ""):
            english = [
                v
                for v in values
                if isinstance(v, str)
                and any(t.lower() in ENGLISH_VALUES for t in re.split(r"[_\-\s]+", v))
            ]
            if english:
                problems.append((where, "valores en inglés", english))
    assert n_enums >= 10
    assert problems == []


def _schema_refs(spec: dict[str, Any], node: Any, seen: set[str]) -> set[str]:
    """Nombres de los esquemas a los que llega ``node`` siguiendo sus ``$ref`` (transitivo)."""
    if isinstance(node, dict):
        ref = node.get("$ref")
        if isinstance(ref, str) and ref.startswith("#/components/schemas/"):
            name = ref.rsplit("/", 1)[-1]
            if name not in seen:
                seen.add(name)
                _schema_refs(spec, spec["components"]["schemas"][name], seen)
        for value in node.values():
            _schema_refs(spec, value, seen)
    elif isinstance(node, list):
        for value in node:
            _schema_refs(spec, value, seen)
    return seen


def test_division_invalida_documentada_en_cada_ruta_con_division(spec):
    """Revisión de la fase 4: toda ruta cuyo cuerpo admite ``analysis.split`` (llega a
    ``SplitConfigIn``) puede responder 400 ``DIVISION_INVALIDA`` (proporciones que no suman 1),
    también la reproducción del ranking, que lo comprueba antes que el hash, y las
    correlaciones. Su 400 lo documenta."""
    routes = []
    for path, operations in spec["paths"].items():
        for method, op in operations.items():
            if "SplitConfigIn" in _schema_refs(spec, op.get("requestBody", {}), set()):
                routes.append((method, path))
    assert len(routes) >= 13, routes
    assert ("post", "/api/universe/rank/replay") in routes
    missing = [
        f"{method.upper()} {path}"
        for method, path in routes
        if "DIVISION_INVALIDA" not in spec["paths"][path][method]["responses"]["400"]["description"]
    ]
    assert missing == []
