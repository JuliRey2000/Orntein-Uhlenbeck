"""/docs funciona sin internet: Swagger UI se sirve desde archivos del paquete, sin CDN.

- La página /docs no referencia ningún host externo y su CSP solo permite el propio servidor.
- Los archivos copiados coinciden (SHA-256) con la versión fijada en
  ``backend/scripts/vendor_swagger_ui.py`` y se declaran como datos del paquete (también en una
  instalación no editable y en la imagen Docker, que usa ``pip install --no-deps .``).
- /redoc redirige a /docs (ReDoc necesitaría su bundle y fuentes externas: decisión G5).
"""

from __future__ import annotations

import hashlib
import importlib.util
import re
import tomllib

from fastapi.testclient import TestClient

from mrlab.api import docs_ui
from mrlab.config import BACKEND_ROOT

VENDOR_SCRIPT = BACKEND_ROOT / "scripts" / "vendor_swagger_ui.py"
URL = re.compile(r"https?://", re.IGNORECASE)


def _vendor():
    spec = importlib.util.spec_from_file_location("vendor_swagger_ui", VENDOR_SCRIPT)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_docs_page_has_no_external_host(client) -> None:
    r = client.get("/docs")
    assert r.status_code == 200
    assert r.headers["content-type"] == "text/html; charset=utf-8"
    text = r.text
    assert '<html lang="es">' in text and "swagger" in text.lower()
    assert not URL.search(text), URL.search(text)
    assert not re.search(r'(src|href)="//', text)
    assert 'src="/static/swagger-ui/swagger-ui-bundle.js"' in text
    assert 'href="/static/swagger-ui/swagger-ui.css"' in text
    assert 'url: "/openapi.json"' in text and "validatorUrl: null" in text
    csp = r.headers["content-security-policy"]
    assert "default-src 'none'" in csp and "connect-src 'self'" in csp
    assert not URL.search(csp)


def test_static_files_are_served_and_match_the_pinned_version(client) -> None:
    vendor = _vendor()
    assert vendor.VERSION == docs_ui.SWAGGER_UI_VERSION
    assert vendor.DEST == docs_ui.SWAGGER_UI_DIR
    assert vendor.check(docs_ui.SWAGGER_UI_DIR) == []
    types = {".js": "text/javascript", ".css": "text/css", ".png": "image/png"}
    for name, digest in vendor.FILES.items():
        r = client.get(f"/static/swagger-ui/{name}")
        assert r.status_code == 200, name
        assert hashlib.sha256(r.content).hexdigest() == digest, name
        for suffix, media in types.items():
            if name.endswith(suffix):
                assert r.headers["content-type"].startswith(media), name
    assert client.get("/static/swagger-ui/no-existe.js").status_code == 404


def test_stylesheet_loads_nothing_external() -> None:
    css = (docs_ui.SWAGGER_UI_DIR / "swagger-ui.css").read_text(encoding="utf-8")
    assert "@import" not in css
    assert not re.search(r"url\(\s*['\"]?(https?:)?//", css)


def test_vendor_check_detects_a_modified_file(tmp_path) -> None:
    vendor = _vendor()
    for name in vendor.FILES:
        (tmp_path / name).write_bytes((docs_ui.SWAGGER_UI_DIR / name).read_bytes())
    assert vendor.check(tmp_path) == []
    (tmp_path / "swagger-ui.css").write_text("/* cambiado */", encoding="utf-8")
    (tmp_path / "extra.js").write_text("", encoding="utf-8")
    problems = vendor.check(tmp_path)
    assert any("swagger-ui.css" in p for p in problems)
    assert any("extra.js" in p for p in problems)
    assert vendor.main(["--check", "--dest", str(tmp_path)]) == 1


def test_files_are_declared_as_package_data() -> None:
    data = tomllib.loads((BACKEND_ROOT / "pyproject.toml").read_text(encoding="utf-8"))
    package_data = data["tool"]["setuptools"]["package-data"]
    assert "static/swagger-ui/*" in package_data["mrlab.api"]
    deps = data["project"]["dependencies"]
    assert any(dep.startswith("plotly") for dep in deps)  # el informe HTML embebe plotly.js


def test_redoc_redirects_to_docs(client) -> None:
    r = client.get("/redoc", follow_redirects=False)
    assert r.status_code == 307 and r.headers["location"] == "/docs"


def test_docs_respect_root_path(app) -> None:
    with TestClient(app, base_url="http://127.0.0.1", root_path="/laboratorio") as http:
        text = http.get("/docs").text
    assert 'src="/laboratorio/static/swagger-ui/swagger-ui-bundle.js"' in text
    assert 'url: "/laboratorio/openapi.json"' in text


def test_docs_routes_are_not_in_the_schema(client) -> None:
    paths = client.get("/openapi.json").json()["paths"]
    assert not any(p.startswith(("/docs", "/redoc", "/static")) for p in paths)
