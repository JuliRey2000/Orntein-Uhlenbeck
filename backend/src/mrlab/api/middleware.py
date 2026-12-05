"""Middleware de la API: origen de las peticiones que cambian datos, CORS en español y tamaño
máximo de los cuerpos JSON (revisión adversarial de la fase 2; decisiones F29 y F30).

- ``OriginGuardMiddleware``: CORS solo decide si el navegador deja LEER la respuesta; no impide
  que una página de otro origen ENVÍE una petición «simple» (p. ej. un formulario multipart a
  /api/data/csv, sin preflight). Las peticiones que cambian datos (POST, PUT, PATCH, DELETE) con
  una cabecera ``Origin`` que no es la propia API ni uno de ``MRLAB_CORS_ORIGINS`` → 403
  ``ORIGEN_NO_PERMITIDO``. Sin cabecera ``Origin`` (curl, Python, la línea de comandos) se aceptan:
  la API no tiene autenticación y por defecto solo escucha en el propio equipo (F21).
- ``SpanishCORSMiddleware``: el preflight rechazado responde en el formato de error de la API
  (F15), no con el texto plano en inglés de Starlette.
- ``BodyLimitMiddleware``: los cuerpos de las rutas JSON se limitan a ``MAX_JSON_BODY_BYTES``
  (413 ``CUERPO_DEMASIADO_GRANDE``). Las rutas de subida de archivos tienen su propio límite
  (``UploadLimitRoute``, F12).
- ``TrustedHostGuard``: la cabecera ``Host`` debe ser uno de ``MRLAB_ALLOWED_HOSTS`` (400
  ``HOST_NO_PERMITIDO``). Sin ella, una página ajena cuyo dominio resuelve a 127.0.0.1 (DNS
  rebinding) sería «mismo origen» para el navegador y podría leer y cambiar datos (F43).
- ``JSONCharsetMiddleware``: añade ``; charset=utf-8`` a las respuestas ``application/json``
  (F31) sin cambiar la clase de respuesta de FastAPI, cuya serialización con pydantic escribe
  NaN/±inf como ``null`` (una clase propia la desactiva y un valor no finito daba 500).
"""

from __future__ import annotations

from collections.abc import Iterable

from starlette.datastructures import Headers
from starlette.middleware.cors import CORSMiddleware
from starlette.responses import Response
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from mrlab.api.errors import UTF8JSONResponse, error_payload

#: Métodos que pueden cambiar datos del servidor.
UNSAFE_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})
#: Tamaño máximo del cuerpo de una petición JSON (una configuración ocupa pocos kilobytes).
MAX_JSON_BODY_BYTES = 1024 * 1024
#: Rutas con archivo: su cuerpo lo limita ``UploadLimitRoute`` con MRLAB_MAX_UPLOAD_MB.
UPLOAD_PATHS = frozenset({"/api/data/csv", "/api/runs/replay", "/api/runs/replay/json"})


class OriginGuardMiddleware:
    """403 a las peticiones que cambian datos enviadas desde una página de otro origen."""

    def __init__(self, app: ASGIApp, allowed_origins: Iterable[str]) -> None:
        self.app = app
        self.allowed = {o.strip().rstrip("/") for o in allowed_origins if o.strip()}

    def _allowed(self, origin: str, scope: Scope, headers: Headers) -> bool:
        origin = origin.strip().rstrip("/")
        if "*" in self.allowed or origin in self.allowed:
            return True
        host = headers.get("host")
        return host is not None and origin == f"{scope.get('scheme', 'http')}://{host}"

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope["method"] in UNSAFE_METHODS:
            headers = Headers(scope=scope)
            origin = headers.get("origin")
            if origin is not None and not self._allowed(origin, scope, headers):
                shown = origin if len(origin) <= 100 else origin[:99] + "…"
                response = UTF8JSONResponse(
                    error_payload(
                        "ORIGEN_NO_PERMITIDO",
                        f"Petición rechazada: la página «{shown}» no está autorizada para "
                        "modificar datos de este laboratorio (cargar archivos, crear estudios, "
                        "ejecutar análisis…). Si es tu propia interfaz, añade su dirección a "
                        "MRLAB_CORS_ORIGINS (separadas por comas) y reinicia la API.",
                        {"origen": shown},
                    ),
                    status_code=403,
                )
                await response(scope, receive, send)
                return
        await self.app(scope, receive, send)


class SpanishCORSMiddleware(CORSMiddleware):
    """``CORSMiddleware`` cuyo preflight rechazado sigue el formato de error de la API."""

    def preflight_response(self, request_headers: Headers) -> Response:
        response = super().preflight_response(request_headers)
        if response.status_code != 400:
            return response
        text = bytes(response.body).decode("latin-1")
        problems = []
        if "origin" in text:
            problems.append(
                "el origen de la página no está permitido (lista MRLAB_CORS_ORIGINS del servidor)"
            )
        if "method" in text:
            problems.append("el método HTTP no está permitido (se admiten GET, POST, PUT y DELETE)")
        if "headers" in text:
            problems.append("alguna de las cabeceras pedidas no está permitida")
        if "private-network" in text:
            problems.append("el acceso a la red privada no está permitido")
        code = "ORIGEN_NO_PERMITIDO" if "origin" in text else "PREFLIGHT_RECHAZADO"
        headers = {
            k: v
            for k, v in response.headers.items()
            if k.lower() not in ("content-type", "content-length")
        }
        return UTF8JSONResponse(
            error_payload(
                code,
                "El navegador pidió permiso (preflight CORS) y la API lo rechazó: "
                + "; ".join(problems or ["petición no permitida"])
                + ".",
            ),
            status_code=400,
            headers=headers,
        )


class BodyLimitMiddleware:
    """413 en español si el cuerpo de una ruta JSON supera ``max_bytes`` (sin leerlo entero)."""

    def __init__(self, app: ASGIApp, max_bytes: int = MAX_JSON_BODY_BYTES) -> None:
        self.app = app
        self.max_bytes = max_bytes

    def _too_large(self) -> UTF8JSONResponse:
        mb = f"{self.max_bytes / (1024 * 1024):g}".replace(".", ",")
        return UTF8JSONResponse(
            error_payload(
                "CUERPO_DEMASIADO_GRANDE",
                f"El cuerpo de la petición supera el tamaño máximo ({mb} MB). Una configuración "
                "del laboratorio ocupa pocos kilobytes: revisa que no estés enviando datos de "
                "más (p. ej. un historial de la prueba o una lista de series enormes).",
                {"max_bytes": self.max_bytes},
            ),
            status_code=413,
        )

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if (
            scope["type"] != "http"
            or scope["method"] not in UNSAFE_METHODS
            or scope.get("path") in UPLOAD_PATHS
        ):
            await self.app(scope, receive, send)
            return
        length = Headers(scope=scope).get("content-length", "")
        if length.isdigit() and int(length) > self.max_bytes:
            await self._too_large()(scope, receive, send)
            return
        chunks: list[bytes] = []
        total = 0
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            chunk = message.get("body", b"")
            total += len(chunk)
            if total > self.max_bytes:
                await self._too_large()(scope, receive, send)
                return
            chunks.append(chunk)
            if not message.get("more_body", False):
                break
        body = b"".join(chunks)
        delivered = False

        async def replay() -> Message:
            nonlocal delivered
            if not delivered:
                delivered = True
                return {"type": "http.request", "body": body, "more_body": False}
            return await receive()

        await self.app(scope, replay, send)


class JSONCharsetMiddleware:
    """``Content-Type: application/json`` → ``application/json; charset=utf-8`` (decisión F31)."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        async def send_with_charset(message: Message) -> None:
            if message["type"] == "http.response.start":
                message["headers"] = [
                    (k, b"application/json; charset=utf-8")
                    if k.lower() == b"content-type" and v == b"application/json"
                    else (k, v)
                    for k, v in message.get("headers", [])
                ]
            await send(message)

        await self.app(scope, receive, send_with_charset)


def host_name(host: str) -> str:
    """Nombre de la cabecera ``Host`` sin puerto ni corchetes, en minúsculas."""
    host = host.strip().lower()
    if host.startswith("["):
        return host[1:].split("]", 1)[0]
    return host.rsplit(":", 1)[0] if host.count(":") == 1 else host


class TrustedHostGuard:
    """400 en español si la cabecera ``Host`` no es uno de los nombres permitidos (F43)."""

    def __init__(self, app: ASGIApp, allowed_hosts: Iterable[str]) -> None:
        self.app = app
        self.allowed = {host_name(h) for h in allowed_hosts if h.strip()}

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or "*" in self.allowed:
            await self.app(scope, receive, send)
            return
        host = Headers(scope=scope).get("host", "")
        if host_name(host) in self.allowed:
            await self.app(scope, receive, send)
            return
        shown = host if len(host) <= 100 else host[:99] + "…"
        response = UTF8JSONResponse(
            error_payload(
                "HOST_NO_PERMITIDO",
                f"Petición rechazada: la API no responde al nombre «{shown}». Si llegas a ella "
                "con otro nombre o dirección (p. ej. la IP del equipo en tu red local), añádelo "
                "a MRLAB_ALLOWED_HOSTS (separados por comas) y reinicia la API.",
                {"host": shown},
            ),
            status_code=400,
        )
        await response(scope, receive, send)
