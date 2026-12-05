# Laboratorio de Reversión a la Media — tareas habituales.
# En Windows, make requiere Git Bash o WSL; el README da los comandos equivalentes en PowerShell
# (`make dev` equivale a `node frontend/scripts/dev.mjs`, que también funciona en PowerShell).

PYTHON ?= python
NODE ?= node
NPM ?= npm
HOST ?= 127.0.0.1
PORT ?= 8000
# Puerto de la interfaz en desarrollo (Vite) con `make dev`.
WEB_PORT ?= 5173
# Hash de git con «-dirty» si hay cambios sin confirmar en archivos versionados
# (la misma regla que git_version()).
GIT_COMMIT ?= $(shell h=$$(git rev-parse HEAD 2>/dev/null) && { git diff --quiet HEAD -- 2>/dev/null && echo "$$h" || echo "$$h-dirty"; })

.PHONY: help install install-backend install-frontend dev api api-dev \
	test test-fast test-backend test-frontend lint format build e2e e2e-todo \
	demo fetch-example openapi openapi-check vendor-swagger vendor-swagger-check \
	docker-config docker-build docker-up docker-down docker-logs

help:
	@echo "make install          Instala backend (versiones de requirements*.lock, con el venv activo) y frontend (npm ci)"
	@echo "make dev              API con recarga + interfaz Vite a la vez: http://localhost:$(WEB_PORT) (Ctrl+C para ambas)"
	@echo "make api              Solo la API, sin recarga, en http://$(HOST):$(PORT) (documentación en /docs)"
	@echo "make api-dev          Solo la API, con recarga automática"
	@echo "make test             Pruebas del backend (pytest) y del frontend (vitest + typecheck)"
	@echo "make test-fast        Pruebas del backend sin las lentas + las del frontend"
	@echo "make lint             ruff (reglas y formato) + eslint + prettier --check"
	@echo "make format           Aplica el formato de ruff y de prettier"
	@echo "make build            Compila la interfaz (frontend/dist)"
	@echo "make e2e              Flujo completo en el navegador SIN internet (API + vite preview + Playwright)"
	@echo "make e2e-todo         make e2e y además todas las pruebas de navegador de cada pestaña"
	@echo "make demo             Demo con el par SINTÉTICO de examples/data (sin internet)"
	@echo "make fetch-example    Descarga KO y PEP de Yahoo Finance a examples/data/real/"
	@echo "make openapi          Exporta backend/openapi.json y regenera los tipos TypeScript"
	@echo "make openapi-check    Comprueba que openapi.json y los tipos TypeScript están al día"
	@echo "make vendor-swagger   Vuelve a copiar Swagger UI (versión fija, SHA-256 verificado; necesita red)"
	@echo "make docker-config    Valida docker-compose.yml (no necesita el daemon de Docker)"
	@echo "make docker-build     Construye las imágenes backend y frontend"
	@echo "make docker-up        Construye y levanta todo: interfaz en http://localhost:8080"
	@echo "make docker-down      Detiene los contenedores"
	@echo "make docker-logs      Muestra los registros de los contenedores"

# --------------------------------------------------------------------------- instalación

install: install-backend install-frontend

install-backend:
	@$(PYTHON) -c "import sys; v = sys.version_info; sys.exit(0 if v >= (3, 12) else f'El laboratorio necesita Python 3.12 o superior (este es {v.major}.{v.minor}): las versiones fijadas de numpy y scipy no existen para versiones anteriores. Instala Python 3.12+ y vuelve a crear el entorno virtual.')"
	$(PYTHON) -m pip install -r backend/requirements-dev.lock
	$(PYTHON) -m pip install -e backend --no-deps

install-frontend:
	@$(NODE) -e "const [a, b] = process.versions.node.split('.').map(Number); if (a < 22 || (a === 22 && b < 12)) { console.error('La interfaz necesita Node.js 22.12 o superior (este es ' + process.versions.node + ').'); process.exit(1); }"
	cd frontend && $(NPM) ci

# ------------------------------------------------------------------------------ desarrollo

# API (uvicorn --reload, un solo proceso: decisión F1) e interfaz (Vite, proxy /api) a la vez,
# en primer plano; si una termina, se para la otra. Equivale a `node frontend/scripts/dev.mjs`.
dev:
	$(NODE) frontend/scripts/dev.mjs --python "$(PYTHON)" --host $(HOST) --port $(PORT) --web-port $(WEB_PORT)

# Un solo proceso de uvicorn: la caché y los estudios viven en disco con locks por proceso
# (decisión F1). --reload vigila solo el código del paquete.
api-dev:
	$(PYTHON) -m uvicorn mrlab.api.main:app --reload --reload-dir backend/src --host $(HOST) --port $(PORT)

api:
	$(PYTHON) -m uvicorn mrlab.api.main:app --host $(HOST) --port $(PORT) --workers 1

# --------------------------------------------------------------------------------- pruebas

test: test-backend test-frontend

test-fast:
	cd backend && $(PYTHON) -m pytest -m "not slow"
	$(MAKE) test-frontend

test-backend:
	cd backend && $(PYTHON) -m pytest

test-frontend:
	cd frontend && $(NPM) run typecheck && $(NPM) test

lint:
	$(PYTHON) -m ruff check backend examples
	$(PYTHON) -m ruff format --check backend examples
	cd frontend && $(NPM) run lint && $(NPM) run format:check

format:
	$(PYTHON) -m ruff format backend examples
	cd frontend && $(NPM) run format

build:
	cd frontend && $(NPM) run build

# Pruebas de navegador sin internet: compilan la interfaz, arrancan la API (carpeta de datos
# temporal) y `vite preview`, y bloquean cualquier host que no sea local. Necesitan Chromium
# para Playwright (`cd frontend && npx playwright install chromium` la primera vez).
e2e:
	$(NODE) frontend/scripts/e2e.mjs --python "$(PYTHON)"

e2e-todo:
	$(NODE) frontend/scripts/e2e.mjs --python "$(PYTHON)" --todas

demo:
	$(PYTHON) examples/demo_ko_pep.py

fetch-example:
	$(PYTHON) examples/fetch_ko_pep.py

# ---------------------------------------------------------------------------- contrato API

# El esquema OpenAPI y los tipos TypeScript que la interfaz genera a partir de él.
openapi:
	$(PYTHON) backend/scripts/export_openapi.py
	cd frontend && $(NPM) run gen:types

openapi-check:
	$(PYTHON) backend/scripts/export_openapi.py --check
	cd frontend && $(NPM) run check:types

vendor-swagger:
	$(PYTHON) backend/scripts/vendor_swagger_ui.py

vendor-swagger-check:
	$(PYTHON) backend/scripts/vendor_swagger_ui.py --check

# ---------------------------------------------------------------------------------- Docker

docker-config:
	docker compose config --quiet && echo "docker-compose.yml es válido."

docker-build:
	GIT_COMMIT=$(GIT_COMMIT) docker compose build

docker-up:
	GIT_COMMIT=$(GIT_COMMIT) docker compose up --build

docker-down:
	docker compose down

docker-logs:
	docker compose logs -f
