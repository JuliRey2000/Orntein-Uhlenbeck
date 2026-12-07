"""Archivos de despliegue: Dockerfile del backend (fase 2) y del frontend (fase 3),
docker-compose.yml, .env.example y Makefile.

Aquí no hay Docker: se comprueba su contenido de forma estática para que no se desalineen de la
configuración (``mrlab.config.Settings``) ni de lo que exige la especificación (usuario sin
privilegios, GIT_COMMIT, HEALTHCHECK a /api/health, volumen ./data, un solo proceso, nginx que
conserva la cabecera Host…).
"""

from __future__ import annotations

import os
import re
import shutil
import subprocess

import pytest

from mrlab.config import BACKEND_ROOT, REPO_ROOT, Settings

DOCKERFILE = BACKEND_ROOT / "Dockerfile"
DOCKERIGNORE = BACKEND_ROOT / ".dockerignore"
COMPOSE = REPO_ROOT / "docker-compose.yml"
ENV_EXAMPLE = REPO_ROOT / ".env.example"
MAKEFILE = REPO_ROOT / "Makefile"
FRONTEND_ROOT = REPO_ROOT / "frontend"
FRONT_DOCKERFILE = FRONTEND_ROOT / "Dockerfile"
FRONT_DOCKERIGNORE = FRONTEND_ROOT / ".dockerignore"
NGINX_TEMPLATE = FRONTEND_ROOT / "nginx" / "default.conf.template"
NGINX_ENVSH = FRONTEND_ROOT / "nginx" / "05-mrlab.envsh"
# Variables que solo usa docker-compose.yml (no son de Settings).
COMPOSE_ONLY_VARS = {
    "MRLAB_BIND",
    "MRLAB_PORT",
    "MRLAB_UID",
    "MRLAB_GID",
    "MRLAB_FRONTEND_BIND",
    "MRLAB_API_UPSTREAM",
}

SETTINGS_VARS = {f"MRLAB_{name.upper()}" for name in Settings.model_fields}
DATA_VARS = {
    "MRLAB_DATA_DIR": "/app/data",
    "MRLAB_CACHE_DIR": "/app/data/cache",
    "MRLAB_STUDIES_DIR": "/app/data/studies",
    "MRLAB_UPLOADS_DIR": "/app/data/uploads",
    "MRLAB_PROVIDERS_FILE": "/app/providers.toml",
}


def _instructions(text: str) -> list[tuple[str, str]]:
    """(INSTRUCCIÓN, argumentos) del Dockerfile, uniendo las líneas continuadas con «\\»."""
    joined = re.sub(r"\\\n", " ", text)
    out = []
    for line in joined.splitlines():
        line = line.strip()
        if line and not line.startswith("#"):
            word, _, rest = line.partition(" ")
            out.append((word.upper(), rest.strip()))
    return out


def _env_assignments(text: str) -> dict[str, str]:
    env: dict[str, str] = {}
    for word, rest in _instructions(text):
        if word == "ENV":
            for key, value in re.findall(r"(\w+)=(\S*)", rest):
                env[key] = value
    return env


def test_dockerfile_base_user_and_command():
    text = DOCKERFILE.read_text(encoding="utf-8")
    steps = _instructions(text)
    assert steps[0] == ("FROM", "python:3.12-slim")
    words = [w for w, _ in steps]
    assert any(w == "ARG" and r.startswith("GIT_COMMIT") for w, r in steps)
    assert _env_assignments(text)["GIT_COMMIT"] == "${GIT_COMMIT}"
    # Dependencias con versiones fijadas y el paquete sin volver a resolverlas (reproducibilidad).
    assert any(w == "COPY" and r.startswith("requirements.lock") for w, r in steps)
    assert any(w == "RUN" and "pip install -r requirements.lock" in r for w, r in steps)
    assert any(w == "RUN" and "pip install --no-deps ." in r for w, r in steps)
    # Usuario sin privilegios, fijado después de instalar y antes de arrancar.
    user = [r for w, r in steps if w == "USER"]
    assert user and user[-1] not in ("root", "0")
    assert words.index("USER") > max(i for i, (w, r) in enumerate(steps) if "pip install" in r)
    health = [r for w, r in steps if w == "HEALTHCHECK"]
    assert health and "/api/health" in health[0]
    assert "get('status') == 'ok'" in health[0]  # «degradado» = no saludable (F35)
    # uid/gid configurables aunque ya existan en la imagen base; nunca root (F36).
    users = next(r for w, r in steps if w == "RUN" and "useradd" in r)
    assert "getent group" in users and "--non-unique" in users
    assert '"${MRLAB_UID}" = "0"' in users and "exit 1" in users
    assert any(w == "EXPOSE" and r == "8000" for w, r in steps)
    cmd = [r for w, r in steps if w == "CMD"][-1]
    assert '"uvicorn", "mrlab.api.main:app"' in cmd
    assert '"--host", "0.0.0.0"' in cmd and '"--port", "8000"' in cmd
    assert '"--workers", "1"' in cmd  # un solo proceso (decisión F1)


def test_dockerfile_env_matches_settings_and_copies_existing_files():
    text = DOCKERFILE.read_text(encoding="utf-8")
    env = _env_assignments(text)
    mrlab_vars = {k for k in env if k.startswith("MRLAB_")}
    assert mrlab_vars <= SETTINGS_VARS
    for key, value in DATA_VARS.items():
        assert env[key] == value, key
    ignored = {
        line.strip().rstrip("/")
        for line in DOCKERIGNORE.read_text(encoding="utf-8").splitlines()
        if line.strip() and not line.startswith("#")
    }
    for word, rest in _instructions(text):
        if word == "COPY":
            source = rest.split()[0]
            assert (BACKEND_ROOT / source).exists(), source
            assert source not in ignored, source


def _ignored(path) -> set[str]:
    return {
        line.strip().rstrip("/")
        for line in path.read_text(encoding="utf-8").splitlines()
        if line.strip() and not line.startswith("#")
    }


def test_compose_backend_service():
    yaml = pytest.importorskip("yaml")
    compose = yaml.safe_load(COMPOSE.read_text(encoding="utf-8"))
    services = compose["services"]
    assert set(services) == {"backend", "frontend"}
    backend = services["backend"]
    assert backend["build"]["context"] == "./backend"
    assert "GIT_COMMIT" in backend["build"]["args"]
    assert "./data:/app/data" in backend["volumes"]
    assert any(str(p).endswith(":8000") for p in backend["ports"])
    assert backend["env_file"] == [{"path": ".env", "required": False}]
    env = backend["environment"]
    assert set(env) <= SETTINGS_VARS
    for key, value in DATA_VARS.items():
        assert env[key] == value, key
    assert {"MRLAB_JOB_WORKERS", "MRLAB_MAX_UPLOAD_MB", "MRLAB_CORS_ORIGINS"} <= set(env)
    assert "--workers" in backend["command"] and "1" in backend["command"]


def test_compose_frontend_service():
    """Fase 3: nginx en :8080, solo en este equipo por defecto, después de que la API esté sana."""
    yaml = pytest.importorskip("yaml")
    compose = yaml.safe_load(COMPOSE.read_text(encoding="utf-8"))
    frontend = compose["services"]["frontend"]
    assert frontend["build"]["context"] == "./frontend"
    assert frontend["ports"] == ["${MRLAB_FRONTEND_BIND:-127.0.0.1}:8080:8080"]
    assert frontend["depends_on"] == {"backend": {"condition": "service_healthy"}}
    env = frontend["environment"]
    assert env["MRLAB_API_UPSTREAM"] == "${MRLAB_API_UPSTREAM:-http://backend:8000}"
    # El mismo límite de subida que la API (nginx calcula el suyo a partir de él).
    assert (
        env["MRLAB_MAX_UPLOAD_MB"]
        == compose["services"]["backend"]["environment"]["MRLAB_MAX_UPLOAD_MB"]
    )
    # La interfaz servida por nginx es uno de los orígenes autorizados por defecto.
    cors = compose["services"]["backend"]["environment"]["MRLAB_CORS_ORIGINS"]
    assert "http://localhost:8080" in cors


def test_frontend_dockerfile_multistage_unprivileged_nginx():
    text = FRONT_DOCKERFILE.read_text(encoding="utf-8")
    steps = _instructions(text)
    froms = [r for w, r in steps if w == "FROM"]
    assert len(froms) == 2
    # Versiones exactas de las imágenes base (reproducibilidad), nada de «latest».
    assert re.fullmatch(r"node:\d+\.\d+\.\d+-bookworm-slim AS compilacion", froms[0])
    assert re.fullmatch(r"nginxinc/nginx-unprivileged:\d+\.\d+\.\d+-alpine", froms[1])
    assert any(w == "RUN" and r == "npm ci" for w, r in steps)
    assert any(w == "RUN" and r == "npm run build" for w, r in steps)
    assert any(
        w == "COPY" and r == "--from=compilacion /app/dist /usr/share/nginx/html" for w, r in steps
    )
    user = [r for w, r in steps if w == "USER"]
    assert user and user[-1] not in ("root", "0")
    assert any(w == "EXPOSE" and r == "8080" for w, r in steps)
    health = [r for w, r in steps if w == "HEALTHCHECK"]
    assert health and "http://127.0.0.1:8080/healthz" in health[0]
    env = _env_assignments(text)
    assert env["MRLAB_API_UPSTREAM"] == "http://backend:8000"
    assert env["NGINX_ENVSUBST_FILTER"] == "^MRLAB_"  # no tocar $http_host, $uri…
    ignored = _ignored(FRONT_DOCKERIGNORE)
    assert {"node_modules", "dist"} <= ignored
    for word, rest in steps:
        if word == "COPY" and not rest.startswith("--from"):
            sources = [s for s in rest.split()[:-1] if not s.startswith("--")]
            for source in sources:
                if source != ".":
                    assert (FRONTEND_ROOT / source).exists(), source
                    assert source not in ignored, source


def test_nginx_template_proxy_cache_and_limits():
    text = NGINX_TEMPLATE.read_text(encoding="utf-8")
    # La cabecera Host llega tal cual (con el puerto): la API la valida (MRLAB_ALLOWED_HOSTS) y
    # trata Origin = http://<Host> como mismo origen. Con $host se perdería el puerto.
    assert "proxy_set_header Host $http_host;" in text
    assert "proxy_set_header Host $host;" not in text
    # La API se resuelve en cada petición (G105): proxy_pass con variable y resolver. Con el
    # nombre fijo, recrear el backend (otra IP) dejaba nginx enviando a la IP vieja (503) y,
    # con el backend parado, nginx no arrancaba («host not found in upstream»).
    assert "proxy_pass ${MRLAB_API_UPSTREAM}" not in text
    assert text.count("proxy_pass $mrlab_api;") == 3
    assert re.search(r"^\s*proxy_pass\s+(?!\$mrlab_api;)", text, flags=re.M) is None
    assert 'set $mrlab_api "${MRLAB_API_UPSTREAM}";' in text
    assert re.search(r"^\s*resolver \$\{MRLAB_NGINX_RESOLVER\} valid=\d+s ipv6=off;", text, re.M)
    assert "location /api/ {" in text
    assert "client_max_body_size ${MRLAB_NGINX_MAX_BODY};" in text
    # Caché larga solo para los archivos con hash; index.html siempre se revalida.
    assets = text.split("location /assets/ {", 1)[1].split("}", 1)[0]
    assert "max-age=31536000, immutable" in assets
    root = text.split("location / {", 1)[1].split("}", 1)[0]
    assert '"no-cache"' in root and "/index.html" in root
    assert "location = /healthz" in text
    # Errores del propio nginx con el formato de la API y en español.
    assert '"code":"API_NO_DISPONIBLE"' in text and '"code":"ARCHIVO_DEMASIADO_GRANDE"' in text
    # Revisión de la fase 4 (H54): el 504 (la API no respondió a tiempo) no es «API no
    # disponible»: tiene su propio código y dice cuánto esperó nginx.
    api = text.split("location /api/ {", 1)[1].split("}", 1)[0]
    timeout = re.search(r"proxy_read_timeout (\d+)s;", api)
    assert timeout is not None
    assert "error_page 502 503 = @api_no_disponible;" in api
    assert "error_page 504 = @api_tiempo_agotado;" in api
    late = text.split("location @api_tiempo_agotado {", 1)[1].split("}\n", 1)[0]
    assert "return 504 " in late and '"code":"API_TIEMPO_AGOTADO"' in late
    assert f"no respondió en {timeout.group(1)} s" in late
    assert f'"limite_s":{timeout.group(1)}' in late
    # Sin recursos externos: nada de CDN ni fuentes remotas.
    assert "https://" not in text
    envsh = NGINX_ENVSH.read_text(encoding="utf-8")
    assert "MRLAB_NGINX_MAX_BODY" in envsh and "MRLAB_MAX_UPLOAD_MB" in envsh
    assert "http://backend:8000" in envsh


@pytest.mark.skipif(shutil.which("sh") is None, reason="sin intérprete sh")
@pytest.mark.parametrize(
    ("resolv", "env", "expected"),
    [
        ("nameserver 127.0.0.11\noptions ndots:0\n", None, "127.0.0.11"),
        ("# comentario\nnameserver 10.0.0.2\nnameserver 10.0.0.3\n", None, "10.0.0.2"),
        ("nameserver fd00::1\n", None, "[fd00::1]"),
        ("", None, "127.0.0.11"),
        ("nameserver 10.0.0.2\n", "192.168.1.1", "192.168.1.1"),
    ],
)
def test_nginx_resolver_comes_from_the_container_dns(tmp_path, resolv, env, expected):
    """05-mrlab.envsh elige el DNS del contenedor para el `resolver` de nginx (G105)."""
    conf = tmp_path / "resolv.conf"
    conf.write_text(resolv, encoding="utf-8")
    environ = {
        "PATH": os.environ.get("PATH", ""),
        "MRLAB_RESOLV_CONF": str(conf),
        "MRLAB_HOSTS_FILE": str(tmp_path / "sin-hosts"),
    }
    if env:
        environ["MRLAB_NGINX_RESOLVER"] = env
    out = subprocess.run(
        ["sh", "-c", f'. "{NGINX_ENVSH}" && printf %s "$MRLAB_NGINX_RESOLVER"'],
        env=environ,
        capture_output=True,
        text=True,
        check=True,
    )
    assert out.stdout == expected


HOSTS = (
    "127.0.0.1\tlocalhost\n"
    "::1\tlocalhost ip6-localhost\n"
    "# 10.9.9.9 apialias (comentado)\n"
    "172.17.0.5\tapialias otro-nombre # extra_hosts\n"
    "fd00::7\tsolo-ipv6\n"
)


@pytest.mark.skipif(shutil.which("sh") is None, reason="sin intérprete sh")
@pytest.mark.parametrize(
    ("upstream", "expected"),
    [
        # Revisión de la fase 3 (ronda 2): el `resolver` de nginx no lee /etc/hosts, así que un
        # nombre de extra_hosts (o «localhost» con --network host) daba 503 «could not be
        # resolved» desde G105. Se sustituye por su IP (G111).
        ("http://apialias:8000", "http://172.17.0.5:8000"),
        ("http://APIALIAS:8000/", "http://172.17.0.5:8000"),
        ("https://otro-nombre", "https://172.17.0.5"),
        ("http://localhost:8000", "http://127.0.0.1:8000"),
        ("http://solo-ipv6:9000", "http://[fd00::7]:9000"),
        # Solo en el DNS (el servicio de compose): se sigue resolviendo en cada petición.
        ("http://backend:8000", "http://backend:8000"),
        ("http://10.0.0.1:8000", "http://10.0.0.1:8000"),
        ("http://[::1]:8000", "http://[::1]:8000"),
    ],
)
def test_nginx_upstream_names_from_etc_hosts_become_ips(tmp_path, upstream, expected):
    hosts = tmp_path / "hosts"
    hosts.write_text(HOSTS, encoding="utf-8")
    environ = {
        "PATH": os.environ.get("PATH", ""),
        "MRLAB_RESOLV_CONF": str(tmp_path / "resolv.conf"),
        "MRLAB_HOSTS_FILE": str(hosts),
        "MRLAB_API_UPSTREAM": upstream,
    }
    out = subprocess.run(
        ["sh", "-c", f'. "{NGINX_ENVSH}" && printf %s "$MRLAB_API_UPSTREAM"'],
        env=environ,
        capture_output=True,
        text=True,
        check=True,
    )
    assert out.stdout == expected
    assert ("está en" in out.stderr) is (expected != upstream.rstrip("/"))


def _vite_csp() -> str:
    text = (FRONTEND_ROOT / "vite.config.ts").read_text(encoding="utf-8")
    block = text.split("export const CSP_APLICACION = [", 1)[1].split("].join('; ')", 1)[0]
    return "; ".join(re.findall(r'"([^"]+)"', block))


def test_app_content_security_policy():
    """CSP de la interfaz (G104): solo este origen; la misma en nginx y en `vite preview`
    (con la que make e2e recorre el flujo completo, informe en blob: incluido)."""
    text = NGINX_TEMPLATE.read_text(encoding="utf-8")
    root = text.split("location / {", 1)[1].split("}", 1)[0]
    match = re.search(r'add_header Content-Security-Policy "([^"]+)" always;', root)
    assert match, "location / debe enviar la CSP de la aplicación"
    csp = match.group(1)
    assert csp == _vite_csp()
    directives = dict(d.strip().split(" ", 1) for d in csp.split(";"))
    assert directives["default-src"] == "'self'"
    assert directives["connect-src"] == "'self'"
    assert directives["object-src"] == "'none'" and directives["base-uri"] == "'none'"
    assert directives["frame-ancestors"] == "'none'"
    assert "http" not in csp and "*" not in csp  # ningún origen externo
    # Solo para la aplicación: /api y /docs llevan la suya desde la API.
    assert text.count("Content-Security-Policy") == 1
    seguridad = (FRONTEND_ROOT / "nginx" / "seguridad.conf").read_text(encoding="utf-8")
    directives_lines = [ln for ln in seguridad.splitlines() if not ln.lstrip().startswith("#")]
    assert not any("Content-Security-Policy" in ln for ln in directives_lines)
    vite = (FRONTEND_ROOT / "vite.config.ts").read_text(encoding="utf-8")
    assert "headers: { 'Content-Security-Policy': CSP_APLICACION }" in vite


def test_env_example_lists_only_real_settings():
    text = ENV_EXAMPLE.read_text(encoding="utf-8")
    mentioned = set(re.findall(r"^#?\s*(MRLAB_\w+)=", text, flags=re.M))
    assert {"MRLAB_JOB_WORKERS", "MRLAB_MAX_UPLOAD_MB"} <= mentioned
    # Las de Settings más las que solo usa docker-compose.yml.
    assert mentioned <= SETTINGS_VARS | COMPOSE_ONLY_VARS
    assert {"MRLAB_FRONTEND_BIND", "MRLAB_API_UPSTREAM"} <= mentioned


def _recipe(text: str, target: str) -> str:
    found = re.search(rf"^{re.escape(target)}:.*?(?=^\S|\Z)", text, flags=re.M | re.S)
    assert found is not None, target
    return found.group(0)


def test_makefile_targets():
    text = MAKEFILE.read_text(encoding="utf-8")
    targets = set(re.findall(r"^([\w-]+):", text, flags=re.M))
    assert {
        "install",
        "dev",
        "api",
        "api-dev",
        "test",
        "lint",
        "build",
        "e2e",
        "openapi",
        "openapi-check",
        "docker-up",
        "docker-config",
        "docker-build",
        "demo",
    } <= targets
    # make dev arranca la API (con recarga) y Vite a la vez con scripts/dev.mjs.
    dev = _recipe(text, "dev")
    assert "frontend/scripts/dev.mjs" in dev
    assert "--host $(HOST) --port $(PORT)" in dev
    dev_script = (FRONTEND_ROOT / "scripts" / "dev.mjs").read_text(encoding="utf-8")
    assert "'--reload'" in dev_script and "'--reload-dir'" in dev_script
    api_dev = _recipe(text, "api-dev")
    assert "--reload" in api_dev and "--host $(HOST) --port $(PORT)" in api_dev
    # Instalación con versiones fijadas en los dos lados.
    install = _recipe(text, "install-backend") + _recipe(text, "install-frontend")
    assert "requirements-dev.lock" in install and "$(NPM) ci" in install
    # Pruebas, lint y contrato: backend y frontend.
    test_frontend = _recipe(text, "test-frontend")
    assert "typecheck" in test_frontend and "test" in test_frontend
    lint = _recipe(text, "lint")
    assert "ruff check" in lint and "ruff format --check" in lint
    assert "run lint" in lint and "format:check" in lint
    assert "gen:types" in _recipe(text, "openapi")
    assert "check:types" in _recipe(text, "openapi-check")
    assert "frontend/scripts/e2e.mjs" in _recipe(text, "e2e")
    assert re.search(r"^HOST \?= 127\.0\.0\.1$", text, flags=re.M)
    assert re.search(r"^PORT \?= 8000$", text, flags=re.M)
    # El hash que make docker-up pasa a la imagen lleva «-dirty» con cambios sin confirmar.
    assert re.search(r"^GIT_COMMIT \?=.*git diff --quiet HEAD.*-dirty", text, flags=re.M)


def test_readme_powershell_never_leaves_git_commit_exported():
    """Regresión: «…; docker compose up --build; Remove-Item Env:GIT_COMMIT» deja GIT_COMMIT
    definido al parar con Ctrl+C (PowerShell corta la línea entera) y los run_config.json
    siguientes registrarían un hash viejo."""
    text = " ".join((REPO_ROOT / "README.md").read_text(encoding="utf-8").split())
    assert "docker compose up --build; Remove-Item Env:GIT_COMMIT" not in text
    for match in re.finditer(r"\$env:GIT_COMMIT = [^`]*", text):
        command = match.group(0)
        assert "try {" in command
        assert "finally { Remove-Item Env:GIT_COMMIT }" in command


def test_docs_match_the_pinned_installation():
    """Regresión (F23): el README decía «instalación con backend[api,dev]» al arrancar la API y
    F21 describía `pip install ".[api]"`, distinto de lo que hacen make install y la imagen."""
    readme = (MAKEFILE.parent / "README.md").read_text(encoding="utf-8")
    api_section = readme.split("### Arrancar la API", 1)[1].split("```", 1)[0]
    assert "backend[api,dev]" not in api_section and "make install" in api_section
    assert "exporta antes" not in readme
    decisions = (MAKEFILE.parent / "docs" / "DECISIONS.md").read_text(encoding="utf-8")
    f21 = decisions.split("### F21", 1)[1].split("### F22", 1)[0]
    assert 'pip install ".[api]"' not in f21 and "--no-deps" in f21
    env = (MAKEFILE.parent / ".env.example").read_text(encoding="utf-8")
    assert "NO tiene efecto" in env.split("GIT_COMMIT=", 1)[0].rsplit("\n\n", 1)[-1]


def test_lock_files_pin_every_dependency_and_the_numeric_stack():
    """Los resultados numéricos y los bytes exportados dependen de estas versiones."""
    lock = (DOCKERFILE.parent / "requirements.lock").read_text(encoding="utf-8")
    dev = (DOCKERFILE.parent / "requirements-dev.lock").read_text(encoding="utf-8")
    pins = {}
    for line in lock.splitlines():
        line = line.split(";")[0].strip()
        if line and not line.startswith("#"):
            name, sep, version = line.partition("==")
            assert sep and version, f"dependencia sin versión fija: {line!r}"
            pins[name.lower()] = version
    for name in (
        "numpy",
        "pandas",
        "scipy",
        "statsmodels",
        "pyarrow",
        "pydantic",
        "fastapi",
        "yfinance",
    ):
        assert name in pins, f"falta fijar {name}"
    assert "-r requirements.lock" in dev
    assert all(
        "==" in line
        for line in dev.splitlines()
        if line.strip() and not line.startswith(("#", "-r"))
    )
    # uvloop no existe en Windows: su línea debe llevar el marcador de plataforma.
    uvloop = [line for line in lock.splitlines() if line.lower().startswith("uvloop==")]
    assert not uvloop or 'sys_platform != "win32"' in uvloop[0]
