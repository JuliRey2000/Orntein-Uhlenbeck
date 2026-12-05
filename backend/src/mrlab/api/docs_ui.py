"""Documentación interactiva sin internet: Swagger UI servido desde el propio paquete.

CONTRATO:
- ``install_docs(app)`` añade a ``app`` (creada con ``docs_url=None`` y ``redoc_url=None``):
  - GET /docs → página en español (``lang="es"``) que carga Swagger UI desde
    ``/static/swagger-ui/`` y el esquema desde ``/openapi.json`` (respetando ``root_path``). No
    referencia ningún host externo: ni CDN, ni fuentes, ni el validador en línea de Swagger.
  - /static/swagger-ui/* → archivos de ``swagger-ui-dist`` (versión ``SWAGGER_UI_VERSION``)
    copiados y verificados con SHA-256 por ``backend/scripts/vendor_swagger_ui.py``; se
    distribuyen como datos del paquete (``pyproject.toml``), también en la imagen Docker.
  - GET /redoc → redirección 307 a /docs (ReDoc necesita su propio bundle y fuentes externas;
    decisión G5).
- La página /docs se sirve con una política de seguridad de contenido que solo permite recursos
  del propio servidor (``DOCS_CONTENT_SECURITY_POLICY``): aunque un esquema o un archivo
  intentara cargar algo externo, el navegador lo bloquearía.
"""

from __future__ import annotations

from html import escape
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

#: Versión de ``swagger-ui-dist`` copiada (igual que ``VERSION`` del script de copia).
SWAGGER_UI_VERSION = "5.35.1"
SWAGGER_UI_DIR = Path(__file__).resolve().parent / "static" / "swagger-ui"
STATIC_PATH = "/static/swagger-ui"
DOCS_PATH = "/docs"
REDOC_PATH = "/redoc"

#: Solo recursos del propio servidor (el script en línea es el que arranca Swagger UI).
DOCS_CONTENT_SECURITY_POLICY = (
    "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data:; font-src 'self' data:; connect-src 'self'; base-uri 'none'; "
    "form-action 'self'; frame-ancestors 'self'"
)

_TEMPLATE = """<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Documentación interactiva — {title}</title>
<link rel="icon" type="image/png" href="{static}/favicon-32x32.png">
<link rel="stylesheet" href="{static}/swagger-ui.css">
<style>
body {{ margin: 0; background: #ffffff; }}
.aviso-docs {{ margin: 0; padding: 8px 16px; font: 14px/1.4 system-ui, sans-serif;
  color: #1f2937; background: #eff6ff; border-bottom: 1px solid #bfdbfe; }}
</style>
</head>
<body>
<p class="aviso-docs">Documentación interactiva de la API (Swagger UI {version}, servido por el
propio laboratorio: funciona sin internet). El esquema completo está en
<a href="{openapi}">openapi.json</a>.</p>
<noscript><p class="aviso-docs">Activa JavaScript para usar la documentación interactiva, o
descarga el esquema en <a href="{openapi}">openapi.json</a>.</p></noscript>
<div id="swagger-ui"></div>
<script src="{static}/swagger-ui-bundle.js"></script>
<script>
window.ui = SwaggerUIBundle({{
  url: "{openapi}",
  dom_id: "#swagger-ui",
  layout: "BaseLayout",
  deepLinking: true,
  showExtensions: true,
  showCommonExtensions: true,
  validatorUrl: null,
  presets: [SwaggerUIBundle.presets.apis, SwaggerUIBundle.SwaggerUIStandalonePreset]
}});
</script>
</body>
</html>
"""


def docs_html(title: str, root_path: str = "", openapi_url: str = "/openapi.json") -> str:
    """Página /docs (sin ninguna URL externa)."""
    root = root_path.rstrip("/")
    return _TEMPLATE.format(
        title=escape(title),
        version=SWAGGER_UI_VERSION,
        static=escape(root + STATIC_PATH, quote=True),
        openapi=escape(root + openapi_url, quote=True),
    )


def install_docs(app: FastAPI) -> None:
    """Monta los archivos de Swagger UI y las rutas /docs y /redoc (ver el contrato).

    Como las rutas de documentación propias de FastAPI, son rutas de Starlette (no de la API):
    no aparecen en el esquema ni entre las operaciones documentadas."""
    app.mount(STATIC_PATH, StaticFiles(directory=SWAGGER_UI_DIR), name="swagger-ui")
    openapi_url = app.openapi_url or "/openapi.json"

    async def swagger_ui(request: Request) -> HTMLResponse:
        html = docs_html(app.title, request.scope.get("root_path", ""), openapi_url)
        return HTMLResponse(
            html,
            headers={
                "Content-Security-Policy": DOCS_CONTENT_SECURITY_POLICY,
                "X-Content-Type-Options": "nosniff",
            },
        )

    async def redoc(request: Request) -> RedirectResponse:
        root = request.scope.get("root_path", "").rstrip("/")
        return RedirectResponse(root + DOCS_PATH, status_code=307)

    app.add_route(DOCS_PATH, swagger_ui, include_in_schema=False)
    app.add_route(REDOC_PATH, redoc, include_in_schema=False)
