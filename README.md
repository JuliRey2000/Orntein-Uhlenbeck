# Laboratorio de Reversión a la Media

> **Herramienta educativa. No constituye asesoría de inversión. Resultados
> históricos y simulados no garantizan resultados futuros.**

Laboratorio para investigar y simular **pairs trading** con dos herramientas
estadísticas: la **cointegración** (¿existe una combinación de dos precios que
vuelve a un nivel estable?) y el proceso de **Ornstein–Uhlenbeck** (¿a qué
velocidad vuelve?). Está pensado para los alumnos de una mentoría de trading: sabes
operar, pero no necesitas dominar la econometría.

Su valor pedagógico está en mostrar **cuándo la estrategia no aplica y por qué**.
El laboratorio nunca afirma que un par «funciona» sin evidencia, y explica cada
descarte con causas concretas.

## Contenido

- [Qué es y qué no es](#qué-es-y-qué-no-es)
- [Inicio rápido](#inicio-rápido)
- [Estado actual](#estado-actual)
- [Requisitos](#requisitos)
- [Instalación sin Docker](#instalación-sin-docker)
- [Interfaz web (fase 3)](#interfaz-web-fase-3)
- [Fase 4: ranking, avance por ventanas, recalibración y umbrales](#fase-4-ranking-avance-por-ventanas-recalibración-y-umbrales)
- [Pruebas](#pruebas)
- [Demo](#demo)
- [API (fase 2)](#api-fase-2)
- [Docker](#docker)
- [Fuentes de datos](#fuentes-de-datos)
- [Limitaciones de la v1](#limitaciones-de-la-v1)
- [Estructura del repositorio](#estructura-del-repositorio)
- [Documentación](#documentación)

## Qué es y qué no es

**Es:**

- Un laboratorio para aprender, con datos históricos o sintéticos, a distinguir
  **correlación**, **cointegración** y **aptitud para un modelo OU**.
- Un flujo completo y auditable: validación de datos → pruebas ADF/KPSS →
  Engle–Granger en ambas direcciones con p-values de MacKinnon → corrección por
  pruebas múltiples (Benjamini–Hochberg) → estabilidad por ventanas → spread →
  ajuste OU → estrategia → backtest sin información futura, con costes →
  métricas.
- Reproducible: la misma configuración con los mismos datos en caché produce
  exactamente los mismos resultados.

**No es:**

- Asesoría de inversión ni un servicio de señales.
- Un sistema de trading: no se conecta a ningún broker ni envía órdenes reales.
- Un buscador de «pares que funcionan». Un estado ✅ significa «hay evidencia de
  cointegración en la ventana evaluada», no una garantía de nada.

Los datos sintéticos se etiquetan **SINTÉTICO** en todas partes (símbolos
`SINT-*`, nombres «SINTÉTICO — …», columna `tipo_datos` y prefijo
`SINTETICO_` en los CSV de ejemplo y en las exportaciones) y nunca se presentan
como históricos: aunque copies solo un CSV sintético y lo declares como histórico,
el laboratorio lo sigue tratando como SINTÉTICO y te lo avisa.

## Inicio rápido

**Con Docker** (no necesitas instalar Python ni Node.js):

```bash
docker compose up --build        # o: make docker-up
```

Abre <http://localhost:8080>. La interfaz habla con la API a través de nginx; la
documentación de la API queda en <http://localhost:8080/docs>. Para parar:
`docker compose down`.

**Sin Docker** (Python 3.12+ y Node.js 22.12+; ver [Instalación](#instalación-sin-docker)):

```bash
make install                     # una vez, con el entorno virtual activado
make dev                         # API + interfaz; Ctrl+C para las dos
```

Abre <http://localhost:5173>. En Windows sin `make`, `node frontend/scripts/dev.mjs`
hace lo mismo desde PowerShell (o usa dos terminales: ver
[Interfaz web](#interfaz-web-fase-3)).

Para empezar, sigue [`docs/GUIA_ALUMNO.md`](docs/GUIA_ALUMNO.md): un recorrido de unos 20
minutos por las 9 pestañas con un par SINTÉTICO y, en su parte 3, con un universo
SINTÉTICO de 14 series; las partes 1 y 3 funcionan **sin internet**.

## Estado actual

El proyecto avanza por fases. **Las fases 1 a 4 están terminadas**: el núcleo de
cálculo en Python (paquete `mrlab`, en `backend/src/mrlab`) con una demo por línea
de comandos; la **API FastAPI** sobre ese núcleo, con su documentación interactiva
en `/docs`, la caché de datos, los estudios (registro persistente de la prueba
fuera de muestra) y los errores en español; la **interfaz web** de 9 pestañas,
con el informe HTML autocontenido, la guía del alumno y las imágenes Docker de la
API y de la interfaz; y el **ranking de un universo** de pares con corrección por
pruebas múltiples, el **avance por ventanas** (walk-forward), la **recalibración de
β** por tramos y la **rejilla de umbrales** en la validación.

| Fase | Contenido | Estado |
|---|---|---|
| 1 | Núcleo Python: proveedores de datos, validación, cointegración, spread, OU, backtest de un par, métricas, exportación CSV/JSON, demo | **Terminada** (dos rondas de revisión) |
| 2 | API FastAPI, caché, estudios, trabajos en segundo plano, errores en español, Docker del backend | **Terminada** |
| 3 | Interfaz web (9 pestañas), informe HTML, servicio frontend en Docker, `docs/GUIA_ALUMNO.md` | **Terminada** |
| 4 | Ranking de un universo con FDR, avance por ventanas (walk-forward), recalibración de β, rejilla de umbrales en la validación | **Terminada** |
| 5 | Cartera multi-par | Pendiente |

**Estado de la fase 1.** El núcleo y la demo están completos y cubiertos por
pruebas automáticas que no necesitan internet. Dos rondas de revisión adversarial
encontraron defectos reales y ya están corregidos, cada uno con su prueba de
regresión. Algunos ejemplos:

- un paseo aleatorio podía pasar como OU válido. Ahora la validez exige que la
  prueba de Dickey–Fuller aumentada rechace la raíz unitaria, y sobre el spread de
  formación esa prueba es exactamente el paso interno de Engle–Granger;
- un índice sin proxy se simulaba como si fuera operable, y la otra pierna podía
  usarse como su «proxy» (se operaba un activo contra sí mismo);
- la exportación afirmaba «prueba contaminada: no» sin verificarlo, y una nueva
  ejecución de la demo borraba el historial de la prueba.

Las decisiones que tomaron esas correcciones están en
[`docs/DECISIONS.md`](docs/DECISIONS.md) (entre otras, O7, E8, O5a, S10a, S10b,
A2, A2a, A7 y D10–D17).

**Estado de la fase 2.** La API expone todo el núcleo: carga de datos (Yahoo,
CSV y sintéticos) con caché, validación, correlaciones, análisis del par,
simulación OU, backtest de formación y validación, comparación de pares en segundo
plano, estudios, exportación ZIP y reproducción desde `run_config.json`. Sus
pruebas de integración usan un proveedor falso, sin red. Las decisiones de esta
fase están en [`docs/DECISIONS.md`](docs/DECISIONS.md) (sección «API (fase 2)»).

**Estado de la fase 3.** La interfaz web (React + TypeScript + Vite, en
`frontend/`) cubre las 9 pestañas de la especificación: Universo y datos,
Correlaciones, Cointegración y ranking, Spread y modelo OU, Estrategia, Backtest y
riesgo, Simulación sintética, Exportación y Aprende. El criterio de terminado de la
fase («flujo completo; modo sintético sin internet») se comprueba con una prueba de
navegador (`make e2e`) que bloquea cualquier host que no sea local y recorre las 9
pestañas con clics: genera un par SINTÉTICO, lo analiza, define la estrategia, hace
el backtest de formación y validación, simula el OU, descarga el ZIP y el informe
HTML y abre «Aprende»; después repite con un par «independientes» y comprueba que se
explica por qué se descarta, sin vida media ni bandas. La misma prueba pasa contra la
interfaz servida por nginx en Docker. Las decisiones de esta fase están en
[`docs/DECISIONS.md`](docs/DECISIONS.md) (G1–G7 del informe y la documentación de la
API; G8 en adelante, de la interfaz y la integración).

**Estado de la fase 4.** El criterio de terminado de la fase («pruebas de FDR y
walk-forward») se cumple con pruebas automáticas sin internet: entre otras, una de
Monte Carlo con 20 semillas del universo SINTÉTICO (ningún par ✅ falso en ninguna)
y las del avance por ventanas (sin información futura, ventanas ancladas al final,
agregado con capital fijo). Se añadieron las de la recalibración de β y de la rejilla
de umbrales, y el contrato de las rutas nuevas está en `backend/openapi.json`. Lo
nuevo se resume en [Fase 4](#fase-4-ranking-avance-por-ventanas-recalibración-y-umbrales);
las decisiones están en [`docs/DECISIONS.md`](docs/DECISIONS.md) (sección «Fase 4»,
H1–H64, y «Revisión de la fase 4, ronda 2», H65–H80) y las fórmulas, en [`docs/MATEMATICAS.md`](docs/MATEMATICAS.md).

## Requisitos

- **Python 3.12 o superior** (verificado con Python 3.12 en Docker y con 3.13).
  Las versiones fijadas de las dependencias (`backend/requirements*.lock`,
  decisión F23) exigen 3.12: con Python 3.11 la instalación falla. Comprueba tu
  versión antes de crear el entorno virtual con `python3 --version` (Linux y
  macOS) o `py -3 --version` (Windows); `make install` también la comprueba.
- `pip` (viene con Python).
- **Git** (opcional, pero recomendado): el laboratorio registra el hash del
  commit en cada `run_config.json`. Sin git se registra «desconocido».
- **make** (opcional): suele venir instalado en Linux; en macOS llega con las
  herramientas de línea de comandos de Xcode (`xcode-select --install`). En
  Windows requiere Git Bash o WSL; si no lo tienes, usa los comandos equivalentes
  de PowerShell que aparecen en cada sección.
- **Node.js 22.12 o superior** con `npm` (solo para la interfaz web sin Docker):
  <https://nodejs.org> (versión LTS). Comprueba con `node --version`.
- **Internet** solo para descargar datos de Yahoo Finance y, la primera vez, las
  dependencias (`pip`, `npm ci`). Las pruebas, la demo por defecto, la interfaz y la
  API con datos sintéticos o CSV funcionan sin conexión.
- **Docker** con Docker Compose (opcional): para levantar la API y la interfaz sin
  instalar Python ni Node.js (ver [Docker](#docker)).
- **Chromium para Playwright** (opcional, solo para `make e2e`): se instala una vez
  con `cd frontend && npx playwright install chromium`.

## Instalación sin Docker

Desde la carpeta raíz del repositorio, crea un entorno virtual e instala el
paquete en modo editable con la API y las dependencias de desarrollo.

**Linux / macOS:**

```bash
git clone <URL-del-repositorio>
cd Orntein-Uhlenbeck
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -r backend/requirements-dev.lock
pip install -e backend --no-deps
```

**Windows (PowerShell):**

```powershell
git clone <URL-del-repositorio>
cd Orntein-Uhlenbeck
py -3 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r backend/requirements-dev.lock
pip install -e backend --no-deps
```

Si PowerShell no permite ejecutar `Activate.ps1`, habilítalo solo para esa
ventana con `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass` y vuelve
a activarlo.

Después, la interfaz web (en Linux, macOS y PowerShell), con las versiones exactas de
`frontend/package-lock.json`:

```bash
cd frontend
npm ci
cd ..
```

Con `make` disponible y el entorno virtual activado, `make install` hace las dos
instalaciones (backend y frontend). Las versiones de todas las dependencias están fijadas en
`backend/requirements.lock` (backend y API) y `backend/requirements-dev.lock` (además,
pruebas y lint): otra versión de numpy, pandas o statsmodels puede cambiar resultados
numéricos y los bytes de la exportación, así que fijarlas es parte de la reproducibilidad.

**Actualizar dependencias** (solo cuando se quiera, a propósito): en un entorno virtual
nuevo, `pip install -e "backend[api]"` y `pip freeze --exclude-editable` →
`backend/requirements.lock`; después `pip install -e "backend[api,dev]"` y las líneas
nuevas → `backend/requirements-dev.lock` (conserva el marcador de plataforma de
`uvloop`, que no existe en Windows). Luego `make test` y `make openapi`, y confirma los
cambios juntos.

### Comandos de make

| Comando | Qué hace | Equivalente sin make |
|---|---|---|
| `make install` | Instala las versiones fijadas del backend (y el paquete en modo editable) y del frontend | `pip install -r backend/requirements-dev.lock`, `pip install -e backend --no-deps` y `cd frontend` + `npm ci` |
| `make dev` | API con recarga automática (`http://127.0.0.1:8000`) e interfaz (`http://localhost:5173`) a la vez; Ctrl+C para las dos | `node frontend/scripts/dev.mjs` (o dos terminales, ver [Interfaz web](#interfaz-web-fase-3)) |
| `make api-dev` | Solo la API, con recarga automática | `python -m uvicorn mrlab.api.main:app --reload --reload-dir backend/src --host 127.0.0.1 --port 8000` |
| `make api` | Solo la API, sin recarga (un solo proceso) | `python -m uvicorn mrlab.api.main:app --host 127.0.0.1 --port 8000 --workers 1` |
| `make test` | Pruebas del backend (pytest) y del frontend (vitest y TypeScript) | `cd backend` + `python -m pytest`; `cd frontend` + `npm run typecheck` y `npm test` |
| `make test-fast` | Lo mismo sin las pruebas del backend marcadas como lentas | `python -m pytest -m "not slow"` dentro de `backend` |
| `make lint` | Estilo: ruff (reglas y formato), ESLint y Prettier | `python -m ruff check backend examples`, `python -m ruff format --check backend examples`; en `frontend`, `npm run lint` y `npm run format:check` |
| `make format` | Aplica el formato de ruff y de Prettier | `python -m ruff format backend examples`; en `frontend`, `npm run format` |
| `make build` | Compila la interfaz en `frontend/dist/` | `cd frontend` + `npm run build` |
| `make e2e` | Flujo completo en el navegador **sin internet** (ver [Pruebas](#pruebas)) | `node frontend/scripts/e2e.mjs` |
| `make e2e-todo` | `make e2e` y además las pruebas de navegador de cada pestaña | `node frontend/scripts/e2e.mjs --todas` |
| `make demo` | Ejecuta la demo con el par sintético (sin internet) | `python examples/demo_ko_pep.py` |
| `make fetch-example` | Descarga KO y PEP de Yahoo Finance a `examples/data/real/` | `python examples/fetch_ko_pep.py` |
| `make openapi` | Exporta el esquema OpenAPI a `backend/openapi.json` y regenera los tipos TypeScript | `python backend/scripts/export_openapi.py`; en `frontend`, `npm run gen:types` |
| `make openapi-check` | Comprueba que el esquema y los tipos TypeScript están al día | `python backend/scripts/export_openapi.py --check`; en `frontend`, `npm run check:types` |
| `make docker-config` | Valida `docker-compose.yml` (sin el daemon de Docker) | `docker compose config --quiet` |
| `make docker-up` | Construye y levanta la API y la interfaz en Docker (<http://localhost:8080>) | `docker compose up --build` |
| `make docker-down` | Detiene los contenedores | `docker compose down` |

## Interfaz web (fase 3)

La interfaz está en español, funciona **sin internet** (Plotly, KaTeX y sus fuentes
van empaquetados: ningún CDN ni fuente externa) y habla solo con la API del
laboratorio. Tiene 9 pestañas, en el orden en que se recorre un análisis:

1. **Universo y datos**: elegir un par (ejemplos, Yahoo Finance, CSV propios o un par
   SINTÉTICO), su ficha y la validación de los datos.
2. **Correlaciones**: matriz de correlaciones de rendimientos (solo con formación y
   validación: la prueba queda reservada) y por qué una correlación alta no implica
   cointegración.
3. **Cointegración y ranking**: ADF/KPSS, Engle–Granger en ambas direcciones,
   Benjamini–Hochberg, estabilidad por ventanas, estado del par y «¿Por qué se
   descartó este par?»; desde la fase 4, también el **ranking de un universo** de
   hasta 30 series.
4. **Spread y modelo OU**: hedge ratio, spread, z-score, λ, vida media y bandas (solo si
   el OU es válido) y su diagnóstico.
5. **Estrategia**: umbrales de entrada, salida y stop, dimensionamiento y costes; desde
   la fase 4, la **recalibración de β** y la **rejilla de umbrales en la validación**.
6. **Backtest y riesgo**: formación y validación (la prueba solo dentro de un estudio),
   métricas, drawdown, operaciones y comparación de pares; desde la fase 4, **β fijo
   frente a recalibrado** y el **avance por ventanas** (walk-forward).
7. **Simulación sintética**: trayectorias de un OU con parámetros elegidos o
   estimados.
8. **Exportación**: ZIP reproducible, informe HTML autocontenido, `run_config.json` y
   reproducción. Los ZIP del ranking y del avance se descargan desde sus pestañas y
   también desde aquí, donde cada ranking terminado se identifica por su hash, sus pares
   clasificados y m, y se marca el que se ve en la pestaña 3.
9. **Aprende**: los conceptos con intuición, fórmula y ejemplo numérico.

### Arrancar la interfaz sin Docker

Con el entorno virtual activado y las dependencias instaladas (`make install`):

```bash
make dev
```

o, en cualquier sistema (también PowerShell), `node frontend/scripts/dev.mjs`. Las dos
formas arrancan la API (con recarga automática, en `http://127.0.0.1:8000`) y la
interfaz (Vite, en <http://localhost:5173>) **en primer plano**: Ctrl+C para las dos;
si una se detiene (por ejemplo, porque el puerto está ocupado), se para también la
otra, y el motivo queda en la terminal. Si ya hay una API escuchando en el puerto (otra
sesión de `make dev`, un `uvicorn` olvidado), se detiene en el acto y lo dice. Opciones: `make dev PORT=8001 WEB_PORT=5174` o
`node frontend/scripts/dev.mjs --port 8001 --web-port 5174 --python .venv/bin/python`.

**Alternativa con dos terminales** (útil en Windows/PowerShell si prefieres ver cada
proceso por separado), las dos desde la raíz del repositorio y con el entorno
virtual activado en la primera:

```powershell
# Terminal 1: la API
python -m uvicorn mrlab.api.main:app --reload --reload-dir backend/src --host 127.0.0.1 --port 8000

# Terminal 2: la interfaz
cd frontend
npm run dev
```

Abre <http://localhost:5173>. Vite reenvía `/api` y `/docs` a `http://127.0.0.1:8000`
(otra dirección con la variable `MRLAB_API_TARGET`) sin cambiar la cabecera Host, así
que la API acepta las peticiones de la interfaz como de su mismo origen.

### Lo que verás siempre

- El aviso «Herramienta educativa. No constituye asesoría de inversión. Resultados
  históricos y simulados no garantizan resultados futuros.» encima de todas las
  pestañas.
- Con datos SINTÉTICOS, una banda y un estilo violeta permanentes, la marca de agua
  en cada gráfico y el prefijo `SINTETICO_` en las descargas.
- El estado del par con uno de sus cinco textos exactos, y el panel «¿Por qué se
  descartó este par?» con todas las causas.
- Números con separador de miles y coma decimal (10.000 · 4.214 · 0,05) y fechas
  ISO (AAAA-MM-DD) en las tablas.

## Fase 4: ranking, avance por ventanas, recalibración y umbrales

La fase 4 pasa de un par a un universo de pares sin cambiar la regla de fondo: el
periodo de prueba solo se ejecuta dentro de un estudio, una vez, y nada de lo nuevo lo
usa para elegir.

- **Ranking de un universo** (pestaña 3). De 2 a 30 series (hasta 435 pares), con una
  división común de formación, validación y prueba. Engle–Granger en las dos
  direcciones de cada par y **una sola corrección por pruebas múltiples para todo el
  universo** (m = 2 × pares): Benjamini–Hochberg por defecto o Benjamini–Yekutieli, la
  opción conservadora. Benjamini–Hochberg controla la proporción **esperada** de falsos
  descubrimientos (FDR) con pruebas independientes o con dependencia positiva, nunca la
  de un ranking concreto, y con pares que comparten series ni siquiera la esperada está
  asegurada: el ranking solo clasifica ✅ los pares que además superan la estabilidad
  por ventanas y las comprobaciones de I(1). Los ✅ con OU válido se ordenan por un puntaje de seis componentes con pesos
  visibles (cointegración, estabilidad, vida media, calidad del OU, costes y
  validación), **nunca por el PnL**; el resto va a «descartados» con sus causas. El
  orden no es una recomendación, y la columna «Prueba (solo estudio)» solo lee el
  estado de los estudios, nunca ejecuta la prueba. Se calcula en segundo plano (un
  ranking a la vez), se exporta en un ZIP de 6 archivos y se reproduce desde su
  `ranking_config.json`.
- **Elegir un par del ranking.** «Analizar este par» lo abre con la familia del
  universo y un **registro de selección**: su validación ya se usó para elegirlo, así
  que es optimista, y el análisis, el backtest, el avance y la rejilla de ese par lo
  avisan.
- **Avance por ventanas (walk-forward)** (pestaña 6). Una **ventana de estimación** de
  504 observaciones elige la dirección del par, α, β y el OU; el **tramo de evaluación**
  siguiente, de 126, se simula con esos valores fijos; se avanza 126 y se repite. Solo recorre
  formación y validación (el periodo de prueba no interviene), con tamaños fijos en la
  v1 y un agregado con capital fijo.
- **Recalibración de β** (pestaña 5, y la comparación en la 6). Opcional: β se vuelve
  a estimar cada 21 observaciones con las 252 anteriores (valores por defecto) en la
  validación y en la prueba; la formación conserva el β fijo. El spread recalibrado
  no es un único OU, cada tramo tiene poca potencia y cada rebalanceo cuesta. «β fijo
  frente a recalibrado» compara los dos modos en la validación.
- **Rejilla de umbrales en la validación** (pestaña 5). Prueba K combinaciones de
  entrada, salida y stop (20 por defecto) solo en la validación. El mayor Sharpe de K
  sale alto aunque ninguna combinación tenga ventaja: con K = 20, el máximo de 20
  normales ronda 1,87 errores estándar. «Usar estos umbrales…» registra su
  procedencia, y la interfaz avisa de que la validación con ellos es optimista.
- **Aprende** suma cuatro temas: familia del universo y ranking, avance por ventanas,
  recalibración de β por tramos y rejilla de umbrales y sesgo de selección.

### Probarlo sin internet con el universo SINTÉTICO

El universo **SINTÉTICO** de demostración (`SINT-UNI-01` a `SINT-UNI-14`, semilla 7)
viene incluido: 14 series, 91 pares y 8 pares cointegrados por construcción. Como se
conoce la respuesta, sirve para ver qué encuentra el ranking y qué no. **No son datos
históricos.**

En la interfaz (`make dev` o Docker), sigue la parte 3 de
[`docs/GUIA_ALUMNO.md`](docs/GUIA_ALUMNO.md). En resumen: en «3. Cointegración y
ranking», «Universo SINTÉTICO de demostración (14 series)» → «Calcular el ranking»
(unos 13 segundos en el equipo donde se verificó) → «Comparar con la verdad del
generador (SINTÉTICO)»; después, «Analizar este par» en una fila, el avance por
ventanas en la pestaña 6 y la rejilla en la 5.

Con la API (`API=http://127.0.0.1:8000/api`, como en
[Ejemplos con curl](#ejemplos-con-curl-linux-y-macos), y el mismo `par.json`):

```bash
# El universo SINTÉTICO: sus 14 referencias, listas para el ranking
curl -s "$API/universe/synthetic" | python -c \
  'import json,sys; u=json.load(sys.stdin); print(json.dumps({"series": [{"ref": r} for r in u["series"]]}))' \
  > universo.json

# Ranking en segundo plano: responde 202 con un job_id
curl -X POST "$API/universe/rank" -H "Content-Type: application/json" -d @universo.json
# Repite hasta que "status" sea "completado"; el resultado va en "result"
curl "$API/jobs/<job_id>"
# ZIP del ranking (SINTETICO_ranking_<hash>.zip)
curl -X POST "$API/universe/rank/<job_id>/export" -H "Content-Type: application/json" -d '{}' -OJ

# Avance por ventanas del par (en segundo plano) y su ZIP
curl -X POST "$API/walkforward" -H "Content-Type: application/json" -d "{\"config\": $(cat par.json)}"
curl -X POST "$API/walkforward/export" -H "Content-Type: application/json" \
  -d "{\"config\": $(cat par.json)}" -OJ

# Rejilla de umbrales en la validación (la de por defecto: K = 20)
curl -X POST "$API/backtest/thresholds" -H "Content-Type: application/json" \
  -d "{\"config\": $(cat par.json)}"
```

Ninguna de estas peticiones lleva `include_test`: el periodo de prueba solo se ejecuta
dentro de un estudio (si lo pides fuera, la API responde 400 `PRUEBA_SOLO_EN_ESTUDIO`).
Las rutas, los campos y los códigos de error nuevos están en
[`docs/ARQUITECTURA.md`](docs/ARQUITECTURA.md) (sección 3).

## Pruebas

```bash
make test        # backend (pytest) + frontend (vitest y TypeScript)
make lint        # ruff, ESLint y Prettier
make e2e         # flujo completo en el navegador, sin internet
```

Sin `make` (Linux, macOS o PowerShell):

```bash
cd backend
python -m pytest
cd ../frontend
npm run typecheck
npm test
node scripts/e2e.mjs
```

**Interfaz web.** `npm test` ejecuta las pruebas unitarias y de componentes (Vitest
con Testing Library) y `npm run typecheck` comprueba los tipos con TypeScript
estricto. `make e2e` (`node frontend/scripts/e2e.mjs`) es la prueba del criterio de la
fase 3: compila la interfaz, arranca la API con una carpeta de datos temporal (se borra
al terminar) y `vite preview`, y ejecuta `frontend/e2e/flujo-completo.e2e.ts` en
Chromium, con todos los hosts que no son locales bloqueados. Falla si la página intenta
llegar a internet, si hay errores en la consola o si alguna petición pide el periodo de
prueba fuera de un estudio. `make e2e-todo` añade las pruebas de navegador de cada
pestaña (`frontend/src/tabs/**/*.e2e.ts`), la de humo (`frontend/e2e/humo.e2e.ts`) y
las de la fase 4 (H51), a 1280 y a 768 px: `frontend/e2e/ranking.e2e.ts` (ranking del
universo SINTÉTICO en la pestaña 3, con su familia m = 182, su ZIP y «Analizar este
par»), `frontend/e2e/avance.e2e.ts` (avance por ventanas en la pestaña 6 y su ZIP) y
`frontend/e2e/rejilla.e2e.ts` (rejilla de umbrales en la validación, pestaña 5); sus utilidades comunes están en
`frontend/e2e/fase4.ts`. Puertos (si están ocupados): `E2E_API_PORT` (8765), `E2E_WEB_PORT` (4173) y
`E2E_DEV_PORT` (5179); funciona aunque haya otra sesión de Vite abierta en el proyecto
(`--bypass-lock`). Necesita Chromium para Playwright una vez:
`cd frontend && npx playwright install chromium`.

**Backend.**

- Las pruebas son deterministas (semillas fijas) y **no necesitan internet**: las
  del proveedor de Yahoo usan respuestas simuladas, y las de la API (carpeta
  `backend/tests/api/`) un proveedor falso con `fastapi.testclient`.
- La suite completa del backend (más de 1.900 pruebas) tardó unos 13 minutos, con las
  pruebas lentas, en el equipo donde se verificó la fase 4. Buena parte del tiempo
  corresponde a las pruebas de la demo, que la ejecutan de punta a punta varias veces
  (también la reproducción byte a byte), a las del ranking y del avance por ventanas,
  que repiten el análisis de muchos pares y ventanas, y a las de Monte Carlo de la
  cointegración y del OU: cada ajuste OU incluye una prueba de Dickey–Fuller
  aumentada con selección de rezagos.
- Cinco pruebas están marcadas como lentas (`slow`): el tamaño de la prueba de raíz
  unitaria en las ventanas de estabilidad con 400 pares de paseos aleatorios
  (≈ 45 s), la robustez del escenario SINT-CBC con 30 semillas (≈ 15 s), el
  arranque real de la API con uvicorn (≈ 2 s) y, desde la fase 4, la proporción de
  falsos descubrimientos del ranking en 20 semillas del universo SINTÉTICO y la tabla
  de potencia de la ventana de 252 observaciones de cada recalibración
  (`docs/MATEMATICAS.md`, sección 10.2,
  que reproduce `backend/scripts/potencia_tramos.py`). `make test-fast` (o
  `python -m pytest -m "not slow"` dentro de `backend`) las excluye.
- Una prueba comprueba que `backend/openapi.json` está al día: si cambias la API,
  regenéralo con `make openapi`.

## Demo

La demo `examples/demo_ko_pep.py` reproduce un análisis completo de un par: valida
los datos, ejecuta las pruebas estadísticas, construye el spread, ajusta el OU,
asigna el estado del par con sus causas, simula el backtest y muestra las
métricas.

### Par sintético (por defecto, sin internet)

```bash
make demo
# o, sin make:
python examples/demo_ko_pep.py
```

Sin argumentos, la demo usa el par **SINTÉTICO** de `examples/data/` (generado
con semilla fija y etiquetado como tal). No necesita conexión a internet. La
exportación de resultados se guarda en `examples/output/`, una carpeta que git
ignora (cámbiala con `--output-dir`; la caché de instantáneas, con `--cache-dir`).
Incluye `SINTETICO_informe.html`, el informe autocontenido que se abre con el
navegador sin internet.

Al final, la demo imprime la orden **«Para reproducir»**: vuelve a ejecutar el
`run_config.json` exportado usando solo la caché local y produce los mismos
archivos byte a byte. La orden usa el intérprete de Python con el que ejecutaste
la demo y rutas absolutas (el script, el `run_config.json` y, si no son los
predeterminados, `--cache-dir` y `--output-dir`), más `--excel-es` si lo usaste,
así que funciona desde cualquier carpeta. En Windows se cita con comillas dobles
(en PowerShell, antepón `& `). Tal cual, reescribe la misma carpeta; para comparar,
añade al final `--output-dir <otra carpeta>`. Por ejemplo:

```bash
/ruta/a/.venv/bin/python /ruta/al/repo/examples/demo_ko_pep.py \
    --reproducir /ruta/al/repo/examples/output/<par>/run_config.json
```

### La muestra de prueba

La muestra de prueba (el último 20 %) **no** se ejecuta salvo que lo pidas con
`--incluir-prueba`, y debe ejecutarse una sola vez con la configuración congelada.
Si el `run_config.json` ya incluía la prueba, `--reproducir` la vuelve a ejecutar
sin necesidad de la opción. Si cambias los umbrales a mano y vuelves a ejecutar la
prueba, el informe y la exportación la marcan como **contaminada** («Prueba
contaminada: SÍ»).

En la fase 1, el historial que permite detectarlo viaja dentro del propio
`run_config.json`. La demo lo protege así:

- Antes de exportar, conserva el historial del `run_config.json` que ya haya en la
  carpeta de destino si es del mismo par (también con `--reproducir`). Volver a
  ejecutar la demo normalmente, sin la prueba, ya no lo borra.
- Si ese archivo no se puede leer, o es de otro par y tiene historial, la demo se
  detiene sin sobrescribirlo (`DEMO_HISTORIAL_ILEGIBLE`,
  `DEMO_CARPETA_DE_OTRO_PAR`): usa otra `--output-dir` o, si de verdad quieres
  descartar ese historial, `--reiniciar-historial`.

**Limitación de la demo:** la marca no puede detectar una ejecución anterior de
la prueba si borras o editas el historial a mano, si exportas en otra carpeta
(`--output-dir`) o si partes de un `run_config.json` copiado antes de ejecutar la
prueba y exportas fuera de la carpeta original. Los **estudios de la API** lo
resuelven con un registro persistente (ver [Estudios y prueba
contaminada](#estudios-y-prueba-contaminada)).

Si el par no superó los filtros (estado distinto de ✅ o alguna razón de
descarte), el backtest se muestra con el aviso **«resultado solo ilustrativo»** y
sus motivos.

### Tus propios CSV

```bash
python examples/demo_ko_pep.py --csv-a ruta/serie_A.csv --csv-b ruta/serie_B.csv
```

Formato del CSV:

- Columnas `date` y `close` (opcionales: `open`, `high`, `low`, `volume`). También
  se aceptan los encabezados en español `fecha`, `cierre`, `apertura`, `maximo`,
  `minimo` y `volumen`.
- Fechas en formato ISO `AAAA-MM-DD`.
- Separador `,`, `;` o tabulador. Con `;` se acepta coma decimal, como en los CSV
  que exporta Excel en español.
- Debes declarar la **moneda**, la **clase de activo** y el **tipo de precio** de
  cada serie: sin ellos no se puede verificar que ambas estén en la misma moneda ni
  elegir la anualización (252 o 365). Consulta las opciones con
  `python examples/demo_ko_pep.py --help`.
- Si junto al CSV existe `<nombre>.meta.json` (lo crea `make fetch-example`), sus
  metadatos se usan tal cual. Si los metadatos no son válidos, la demo explica en
  español qué campo falla y cómo corregirlo.
- Las dos series deben estar en la **misma moneda** y compartir al menos **834
  fechas** (el 60 % de formación debe tener 500 observaciones o más).
- Una columna opcional `tipo_datos` (HISTORICO o SINTETICO) o un nombre de archivo
  que empieza por `SINTETICO_` marcan los datos como sintéticos.

### Índices y futuros: instrumento ejecutable

Un índice (p. ej. `^GSPC`) o un futuro continuo no se puede comprar ni vender
directamente. Si una serie es un índice, la demo muestra el análisis estadístico
completo, pero **no simula la estrategia** (`PROXY_REQUERIDO`) hasta que indiques
el CSV del instrumento que se opera en su lugar (por ejemplo, un ETF):

```bash
python examples/demo_ko_pep.py --csv-a SPX.csv --csv-b NDX.csv \
    --currency USD --asset-class indice --price-type cierre \
    --exec-a SPY.csv --exec-b QQQ.csv --asset-class-exec-a etf --asset-class-exec-b etf
```

El instrumento ejecutable hereda la moneda y el tipo de precio generales, pero su
clase de activo se declara aparte (`--asset-class-exec-a`/`-b`) o con su
`.meta.json`. La señal sale del índice y el PnL del instrumento ejecutable: la
demo avisa del riesgo de base.

### Opciones de los scripts de `examples/`

Los tres scripts muestran su ayuda y sus errores en español (`-h` o `--help`; un
error de argumentos termina con código 2 y sin trazas de Python).

**`demo_ko_pep.py`** (`python examples/demo_ko_pep.py --help` da la lista completa):

| Opción | Para qué sirve |
|---|---|
| `--csv-a`, `--csv-b` | CSV de las series A y B (sin ellas, el par sintético de `examples/data/`) |
| `--currency`, `--asset-class`, `--price-type` | Metadatos de todas las series, si no hay `.meta.json`; `--currency-a`, `--asset-class-b`, etc. para una sola serie |
| `--symbol-a`, `--symbol-b` | Símbolo de cada serie (por defecto, el nombre del archivo) |
| `--exec-a`, `--exec-b` | CSV del instrumento ejecutable (proxy) de un índice o futuro; su clase con `--asset-class-exec-a`/`-b` (o su `.meta.json`) |
| `--start`, `--end` | Recorta las fechas (AAAA-MM-DD) |
| `--incluir-prueba` | Ejecuta también la muestra de prueba (una sola vez, con la configuración congelada) |
| `--reproducir RUN_CONFIG` | Reproduce un `run_config.json` exportado usando solo la caché (no admite `--csv-*`, `--exec-*`, `--start` ni `--end`) |
| `--reiniciar-historial` | Descarta a conciencia el historial de la prueba que haya en la carpeta de destino |
| `--output-dir CARPETA` | Carpeta de exportación (por defecto, `examples/output`) |
| `--cache-dir CARPETA` | Caché de instantáneas (por defecto, `data/cache`) |
| `--excel-es` | CSV para Excel en español (`;`, coma decimal y BOM) |

**`fetch_ko_pep.py`** (`make fetch-example`, requiere internet):

| Opción | Para qué sirve |
|---|---|
| `--symbols SÍMBOLO …` | Símbolos de Yahoo Finance que se descargan (por defecto, `KO PEP`) |
| `--start AAAA-MM-DD`, `--end AAAA-MM-DD` | Rango de fechas (por defecto, desde 2010-01-01 hasta hoy); `--end` no puede ser anterior a `--start` |
| `--output-dir CARPETA` | Dónde se guardan los CSV y sus `.meta.json` (por defecto, `examples/data/real/`) |

**`generar_csv_sinteticos.py`** regenera el par sintético de `examples/data/`
(byte a byte). Admite un argumento opcional, la carpeta de destino:
`python examples/generar_csv_sinteticos.py [carpeta]`. Una carpeta que empieza por
«-» se rechaza para no confundirla con una opción (escríbela como `./-nombre`).

### Datos reales de KO y PEP

```bash
make fetch-example
python examples/demo_ko_pep.py --csv-a examples/data/real/KO.csv --csv-b examples/data/real/PEP.csv
```

`make fetch-example` descarga Coca-Cola (KO) y PepsiCo (PEP) de Yahoo Finance a
`examples/data/real/` **en tu máquina** (requiere internet). Esos datos no se
incluyen en el repositorio porque los términos de uso de Yahoo desaconsejan
redistribuirlos. KO/PEP es un ejemplo clásico de manual: el laboratorio **no
asume** que esté cointegrado, y el resultado puede ser cualquiera de los cinco
estados.

## API (fase 2)

La API expone todo el laboratorio por HTTP, con JSON en español. Es la base de la
interfaz web, y también se puede usar directamente desde la documentación
interactiva, desde `curl` o desde PowerShell.

### Arrancar la API

Con el entorno virtual activado e instalado como en
[Instalación sin Docker](#instalación-sin-docker) (`make install`):

```bash
make api-dev
# o, sin make (Linux, macOS o PowerShell):
python -m uvicorn mrlab.api.main:app --reload --reload-dir backend/src --host 127.0.0.1 --port 8000
```

`make dev` arranca esta misma API y, a la vez, la interfaz web (ver
[Interfaz web](#interfaz-web-fase-3)).

- **Documentación interactiva:** <http://127.0.0.1:8000/docs> (Swagger UI). Cada
  ruta, parámetro y campo está descrito en español, con sus errores posibles.
  **Funciona sin internet:** Swagger UI se sirve desde archivos del propio paquete
  (`backend/src/mrlab/api/static/swagger-ui/`, versión fija de `swagger-ui-dist`
  verificada con SHA-256 por `python backend/scripts/vendor_swagger_ui.py`), sin
  CDN ni fuentes externas. `/redoc` redirige a `/docs` (decisión G5). El esquema
  también está en `/openapi.json` y en el archivo versionado `backend/openapi.json`
  (se regenera con `make openapi`).
- **Estado:** <http://127.0.0.1:8000/api/health> devuelve la versión y el hash
  del código.
- Usa **un solo proceso** de uvicorn (no `--workers 2` ni más): la caché y los
  estudios viven en disco y sus bloqueos son por proceso (decisión F1).
- Importar la aplicación no crea carpetas ni usa la red: `data/cache/`,
  `data/studies/` y `data/uploads/` se crean en el primer uso.

### Convenciones

- Todas las rutas empiezan por `/api`. Fechas en formato `AAAA-MM-DD`. Las series
  temporales van en columnas (`dates` + `values`) y un valor faltante o no finito
  se envía como `null` (nunca `NaN`).
- Toda respuesta con resultados lleva `disclaimer` (el aviso educativo) y
  `synthetic` (`true` si interviene algún dato SINTÉTICO).
- Los errores tienen siempre la misma forma, con un mensaje en español que dice qué
  hacer:

  ```json
  {"error": {"code": "PRUEBA_SOLO_EN_ESTUDIO", "message": "El backtest no ejecuta el periodo de prueba…", "details": {}}}
  ```

  Códigos HTTP: 400 configuración no válida, 403 petición que cambia datos enviada
  desde una página no autorizada (`ORIGEN_NO_PERMITIDO`), 404 recurso inexistente,
  409 trabajo ya terminado, 413 archivo o cuerpo demasiado grande, 422 datos no
  válidos o análisis bloqueado, 429 límite de peticiones del proveedor (con
  `Retry-After`), 502 fallo del proveedor, 503 sin conexión con el proveedor o
  carpeta de datos sin permisos de escritura (`CARPETA_DATOS_SIN_PERMISOS`).
- Las respuestas JSON declaran `charset=utf-8` (las tildes se ven bien también en
  Windows PowerShell 5.1) y se comprimen si el cliente lo acepta. Un cuerpo JSON
  admite como máximo 1 MB.
- Las peticiones que cambian datos (POST, PUT, DELETE) desde un navegador solo se
  aceptan si la página es la propia API o uno de los orígenes de
  `MRLAB_CORS_ORIGINS`; desde `curl`, Python o PowerShell (sin cabecera `Origin`) no
  hay restricción.
- La API solo responde a los nombres de `MRLAB_ALLOWED_HOSTS` (por defecto
  `localhost`, `127.0.0.1` y `::1`; 400 `HOST_NO_PERMITIDO` con cualquier otro). Si la
  publicas en tu red local, añade la IP o el nombre del equipo.
- Las peticiones de análisis, backtest y exportación llevan la configuración
  completa (`RunConfig`, la misma de `run_config.json`). La respuesta devuelve la
  configuración **fijada** (instantáneas de datos y fechas de corte) para
  reproducir el resultado.
- El periodo de **prueba** nunca se ejecuta fuera de un estudio:
  `include_test: true` en `/api/pairs/analyze`, `/api/backtest` o `/api/export`
  responde 400 `PRUEBA_SOLO_EN_ESTUDIO`. Mientras un estudio no haya ejecutado su
  prueba, ningún análisis, backtest o exportación del mismo par (fuera de ese
  estudio) puede mostrar fechas de su periodo de prueba: responde 400
  `PERIODO_DE_PRUEBA_RESERVADO` y explica cómo seguir. Tampoco se puede crear un
  estudio cuya prueba caiga en fechas que otro estudio del par ya mostró como
  formación o validación (400 `PRUEBA_YA_MOSTRADA`). Una división congelada
  (`frozen_split`) manipulada o incoherente con los datos responde 400
  `DIVISION_INCOHERENTE`.

### Rutas principales

| Ruta | Para qué sirve |
|---|---|
| `GET /api/health`, `/api/providers`, `/api/examples`, `/api/proxies`, `/api/glossary` | Estado, proveedores (con sus avisos), pares de ejemplo, proxies sugeridos y textos de ayuda |
| `GET /api/assets/search?q=`, `/api/assets/{proveedor}/{símbolo}` | Buscar activos y ver sus metadatos (índices: proxy **sugerido**, nunca sustituido) |
| `POST /api/data/load`, `/api/data/csv`, `/api/data/synthetic` | Cargar series de un proveedor (con caché), subir un CSV o generar un par SINTÉTICO |
| `GET /api/data/cache`, `/api/data/series`; `POST /api/data/validate` | Instantáneas de la caché, precios de una instantánea e informe de validación |
| `POST /api/correlations`, `/api/pairs/analyze` | Correlaciones de rendimientos (formación y validación; la prueba queda reservada); análisis completo del par (estado, causas, OU) |
| `POST /api/ou/simulate` | Simulación SINTÉTICA de un proceso OU (transición exacta) |
| `POST /api/backtest`, `/api/backtest/compare` | Backtest de formación y validación; comparación de pares en segundo plano |
| `POST /api/backtest/thresholds` | Rejilla de umbrales evaluada solo en la validación (fase 4) |
| `POST /api/universe/rank`, `/api/universe/rank/replay`; `GET /api/universe/synthetic` | Ranking de un universo en segundo plano, su reproducción desde `ranking_config.json` y el universo SINTÉTICO de demostración (fase 4) |
| `POST /api/universe/rank/{job_id}/export` | ZIP de un ranking terminado (6 archivos) |
| `POST /api/walkforward`, `/api/walkforward/export` | Avance por ventanas en segundo plano y su ZIP (fase 4) |
| `GET /api/jobs`, `/api/jobs/{id}`; `DELETE /api/jobs/{id}` | Progreso, resultado y cancelación de los trabajos en segundo plano |
| `POST /api/studies`, `/api/studies/{id}/test`; `PUT /api/studies/{id}/config` … | Estudios: congelar la configuración (también la procedencia de los umbrales) y ejecutar la prueba una sola vez |
| `POST /api/export`, `/api/runs/replay`, `/api/runs/replay/json` | Exportación ZIP reproducible (CSV, informe HTML, `run_config.json` y LEEME) y reproducción exacta desde `run_config.json` |
| `POST /api/report`; `GET /api/studies/{id}/report` | Informe HTML autocontenido (el `informe.html` del ZIP): se abre en el navegador y funciona sin internet |

### Ejemplos con curl (Linux y macOS)

El par **SINTÉTICO** `SINT-COI-A`/`SINT-COI-B` viene incluido y no necesita
internet. Guarda primero la configuración del par en `par.json`:

```json
{
  "pair": {
    "a": {"provider": "synthetic", "symbol": "SINT-COI-A", "start": "2018-01-01", "end": "2023-12-31"},
    "b": {"provider": "synthetic", "symbol": "SINT-COI-B", "start": "2018-01-01", "end": "2023-12-31"}
  }
}
```

```bash
API=http://127.0.0.1:8000/api

curl "$API/health"

# Cargar las series (quedan en la caché con su snapshot_id)
curl -X POST "$API/data/load" -H "Content-Type: application/json" \
  -d '{"provider": "synthetic", "symbols": ["SINT-COI-A", "SINT-COI-B"], "start": "2018-01-01", "end": "2023-12-31"}'

# Analizar el par y simular formación y validación
curl -X POST "$API/pairs/analyze" -H "Content-Type: application/json" -d @par.json
curl -X POST "$API/backtest" -H "Content-Type: application/json" -d @par.json

# Simulación SINTÉTICA de un OU
curl -X POST "$API/ou/simulate" -H "Content-Type: application/json" \
  -d '{"lam": 0.05, "mu": 0, "sigma": 0.02, "x0": 0.1, "horizon": 252, "n_paths": 200, "seed": 42}'

# Subir un CSV propio (declarando moneda, clase de activo y tipo de precio)
curl -X POST "$API/data/csv" -F "file=@KO.csv" -F "symbol=KO" -F "currency=USD" \
  -F "asset_class=accion" -F "price_type=cierre_ajustado"

# Exportar el análisis (ZIP reproducible; el nombre lo da el servidor)
curl -X POST "$API/export" -H "Content-Type: application/json" \
  -d "{\"config\": $(cat par.json)}" -OJ

# Solo el informe HTML (SINTETICO_informe.html); ábrelo con el navegador
curl -X POST "$API/report" -H "Content-Type: application/json" \
  -d "{\"config\": $(cat par.json)}" -OJ
```

El ZIP contiene `operaciones.csv`, `diario.csv`, `pruebas_estadisticas.csv`,
`informe.html`, `run_config.json` y `LEEME.txt` (con el prefijo `SINTETICO_` si los
datos son sintéticos). El **informe HTML** es un único archivo en español que se
abre con cualquier navegador **sin internet** (lleva plotly.js incrustado y una
política de contenido que impide cargar nada externo): estado del par y por qué se
descartaría, fichas de las series, validación, pruebas ADF/KPSS y Engle–Granger, α
y β, modelo OU (solo si es válido: si no, el aviso y ni vida media ni bandas),
gráficos interactivos, métricas con su explicación y la configuración (hash,
versión del código e instantáneas). Es determinista: la misma configuración con la
misma caché produce los mismos bytes, también al reproducir. Fuera de un estudio,
sus gráficos terminan al final de la validación (decisión F5).

Con datos de Yahoo Finance (requiere internet), usa `"provider": "yahoo"` y
símbolos como `KO` y `PEP`.

### Ejemplos con PowerShell (Windows)

```powershell
$api = "http://127.0.0.1:8000/api"
Invoke-RestMethod "$api/health"

$par = @{
  pair = @{
    a = @{ provider = "synthetic"; symbol = "SINT-COI-A"; start = "2018-01-01"; end = "2023-12-31" }
    b = @{ provider = "synthetic"; symbol = "SINT-COI-B"; start = "2018-01-01"; end = "2023-12-31" }
  }
}
$cuerpo = $par | ConvertTo-Json -Depth 10

$analisis = Invoke-RestMethod -Method Post -Uri "$api/pairs/analyze" -ContentType "application/json" -Body $cuerpo
$analisis.analysis.status_label

$backtest = Invoke-RestMethod -Method Post -Uri "$api/backtest" -ContentType "application/json" -Body $cuerpo
$backtest.segments.validacion.metrics
```

Si un texto que envías lleva tildes o «ñ», pásalo como bytes UTF-8:
`-Body ([System.Text.Encoding]::UTF8.GetBytes($cuerpo))`. En PowerShell 7,
`Invoke-RestMethod -Form @{ file = Get-Item .\KO.csv; symbol = "KO"; … }` sube un
CSV a `/api/data/csv`.

### Estudios y prueba contaminada

La muestra de **prueba** (el último 20 %) se evalúa una sola vez, con la
configuración congelada, y **solo dentro de un estudio**. El estudio se guarda en
`data/studies/` y sobrevive a los reinicios:

1. `POST /api/studies` con `{"config": <par.json>, "name": "…"}` congela la
   configuración: fija las instantáneas de datos y las fechas de corte. Devuelve el
   `id` del estudio.
2. `POST /api/studies/{id}/test` ejecuta la prueba y la registra (hash de la
   configuración y fecha). La respuesta trae el backtest con formación, validación
   y prueba, y `contaminated: false`.
3. Si después cambias cualquier parámetro con `PUT /api/studies/{id}/config`
   (por ejemplo `{"strategy": {"entry_z": 2.5}}`), el estudio queda marcado como
   **prueba contaminada** de forma permanente, con el motivo y la fecha, aunque
   vuelvas a los valores originales. La respuesta lo avisa en `warning`.
4. `GET /api/studies/{id}/export` descarga el ZIP del estudio; el `LEEME.txt` dice
   «Prueba contaminada: SÍ — según el registro persistente del estudio…» y por qué.
   `GET /api/studies/{id}/report` devuelve su informe HTML (el mismo `informe.html`
   del ZIP), con la prueba y sus gráficos solo si ya se ejecutó en el estudio.

```bash
curl -X POST "$API/studies" -H "Content-Type: application/json" \
  -d "{\"config\": $(cat par.json), \"name\": \"Practica SINT-COI\"}"
# → {"study": {"id": "4b12da1e…", …}, "test_viewed": false, "contaminated": false, …}
ID=<id del estudio>
curl -X POST "$API/studies/$ID/test"                      # contaminated: false
curl -X PUT "$API/studies/$ID/config" -H "Content-Type: application/json" \
  -d '{"strategy": {"entry_z": 2.5}}'                     # contaminated: true, con warning
curl "$API/studies/$ID/export" -OJ                        # ZIP con la marca en el LEEME
curl "$API/studies/$ID/report" -o informe_estudio.html     # informe HTML del estudio
```

La marca no se «lava» creando otro estudio del mismo par con umbrales ajustados,
ni borrando el estudio y volviéndolo a crear: un estudio nuevo importa las
ejecuciones de la prueba de otros estudios del mismo par cuyo periodo de prueba
se solapa (también de los eliminados, cuyo registro se conserva en
`data/studies/eliminados/`) y nace contaminado si alguna usó otra configuración.
La prueba de un par y periodo se evalúa **una sola vez**: si creas varios estudios
del mismo par con umbrales distintos antes de ver la prueba, solo el primero que la
ejecuta queda limpio; los demás quedan contaminados al ejecutarla.

Reproducir con `/api/runs/replay` un `run_config.json` que incluye la prueba solo
funciona si un estudio de este servidor registra esa ejecución: la marca y su motivo
salen del registro del estudio (no del archivo, que se puede editar), y el ZIP es el
mismo que descarga `GET /api/studies/{id}/export`. Si después de ver la prueba un
cambio bloquea la estrategia, la exportación del estudio sigue funcionando, sin el
segmento de prueba y con la marca en el LEEME.

### Trabajos en segundo plano

`POST /api/backtest/compare` con `{"configs": [<par 1>, <par 2>, …]}` (de 2 a 10
pares) responde 202 con un `job_id`. El progreso y el resultado se consultan en
`GET /api/jobs/{job_id}`; `DELETE /api/jobs/{job_id}` lo cancela. Cada par se
simula con su propio capital, las filas conservan el orden de la petición (nunca se
ordenan por PnL) y el error de un par no detiene a los demás.

Desde la fase 4 hay dos tipos más: el **ranking** (`POST /api/universe/rank`) y el
**avance por ventanas** (`POST /api/walkforward`). El resultado de `GET /api/jobs/{id}`
lleva un campo `kind` (`comparacion`, `ranking` o `avance_por_ventanas`) que dice cuál
es. Solo se calcula **un ranking a la vez**: pedir otro mientras uno está pendiente o en
curso responde 400 `RANKING_EN_CURSO`. Los trabajos viven en memoria (se pierden al
reiniciar la API) y se conservan como mucho los 10 últimos resultados de ranking; el
ZIP de un ranking se pide mientras su resultado sigue ahí
(`POST /api/universe/rank/{job_id}/export`).

## Docker

`docker-compose.yml` levanta dos servicios: `backend` (la API: Python 3.12, usuario
sin privilegios, `backend/Dockerfile`) y `frontend` (la interfaz compilada y servida
por nginx sin privilegios en el puerto 8080, `frontend/Dockerfile`). La interfaz
arranca cuando la API está sana.

```bash
make docker-up
# o, sin make:
docker compose up --build
```

- **Interfaz en <http://localhost:8080>.** nginx reenvía `/api`, `/docs` y
  `/openapi.json` a la API (la documentación también está en
  <http://localhost:8080/docs>), conserva la cabecera Host para que la API acepte las
  peticiones de la interfaz como de su mismo origen, guarda en caché del navegador los
  archivos con hash y nunca `index.html`, y si la API no responde devuelve un error
  JSON en español que la interfaz muestra.
- API en <http://localhost:8000/api/health> y documentación en
  <http://localhost:8000/docs>. Por defecto los dos puertos solo escuchan en este
  equipo (`127.0.0.1`), porque la API no tiene autenticación. Para abrir la interfaz a
  la red local: `MRLAB_FRONTEND_BIND=0.0.0.0` en `.env` y añade la IP o el nombre del
  equipo a `MRLAB_ALLOWED_HOSTS` (por ejemplo `localhost,127.0.0.1,::1,192.168.1.20`);
  `MRLAB_BIND=0.0.0.0` hace lo mismo con el puerto 8000 de la API.
- La carpeta `./data` del repositorio se monta en `/app/data`: la caché, los
  estudios y los CSV subidos persisten entre reinicios. En Linux, el usuario del
  contenedor tiene uid 1000; si `./data` es de otro usuario, pon en `.env`
  `MRLAB_UID` y `MRLAB_GID` con los valores de `id -u` e `id -g` (se admiten ids que
  ya existen en la imagen, como 100 o 20; no se admite 0) y reconstruye. En macOS y
  Windows con Docker Desktop normalmente no hace falta. Si el contenedor no puede
  escribir en `./data`, `/api/health` responde `"status": "degradado"` con el motivo
  y Docker lo marca como no saludable (*unhealthy*). Si `./data` no existe al
  arrancar, Docker la crea como root: créala tú antes.
- La configuración opcional va en `.env` (copia `.env.example`): por ejemplo
  `MRLAB_JOB_WORKERS` o `MRLAB_MAX_UPLOAD_MB`. Las carpetas de datos del contenedor
  son fijas.
- `make docker-up` pasa el hash de git a la imagen (`GIT_COMMIT`, con `-dirty` si
  hay cambios sin confirmar), que se registra en cada `run_config.json`. Con
  `docker compose` directamente, pásalo en el mismo comando, sin exportarlo en la
  terminal (si no, `make demo` o `make dev` en esa terminal registrarían ese hash en
  lugar del real): `GIT_COMMIT=$(git rev-parse HEAD) docker compose up --build`; en
  PowerShell, `$env:GIT_COMMIT = git rev-parse HEAD; try { docker compose up --build }
  finally { Remove-Item Env:GIT_COMMIT }` (el `finally` borra la variable también al
  parar con Ctrl+C; sin él, la orden siguiente no llegaría a ejecutarse). Sin él se
  registra «desconocido».
- `MRLAB_MAX_UPLOAD_MB` se aplica a los dos servicios: nginx admite 1 MB más, así
  que un CSV demasiado grande lo rechaza la API con su mensaje y el límite exacto.
  `MRLAB_API_UPSTREAM` (por defecto `http://backend:8000`) cambia la dirección de la
  API que usa nginx. Un nombre del DNS (como el servicio `backend`) se resuelve en cada
  petición; uno que solo está en `/etc/hosts` del contenedor (`extra_hosts`,
  `--add-host` o `localhost` con `--network host`) se sustituye por su IP al arrancar,
  porque el DNS de nginx no lee ese archivo (lo dice el registro del contenedor).
- `make docker-config` valida `docker-compose.yml` sin necesidad del daemon.

## Fuentes de datos

### Yahoo Finance (proveedor por defecto)

- **Fuente gratuita y no oficial** (vía la librería `yfinance`), adecuada para uso
  educativo. Puede fallar, limitar las peticiones o cambiar sin aviso. El
  laboratorio reintenta con espera exponencial (1, 2, 4 y 8 segundos) y muestra
  errores claros en español.
- **Precios ajustados por splits y dividendos.** El dividendo ya está dentro del
  rendimiento del precio ajustado, así que el PnL **no** suma dividendos aparte
  (eso los contaría dos veces).
- **Caché inmutable.** Yahoo reajusta todo el histórico con cada dividendo o
  split. Por eso cada descarga se guarda como una instantánea Parquet que no se
  modifica (en `data/cache/`). Reproducir un análisis usa exactamente esas
  instantáneas y nunca vuelve a descargar en silencio.
- **Índices y futuros no son ejecutables.** Si eliges un índice (p. ej. `^GSPC`) o
  un futuro (`GC=F`), el laboratorio sugiere un instrumento ejecutable (`SPY`,
  `GLD`) y te pide confirmarlo; nunca lo sustituye en silencio. Sin instrumento
  ejecutable, el análisis se muestra pero la estrategia no se simula. El ejecutable
  pertenece a la serie para la que lo elegiste: si cambias esa serie por otro activo, se
  quita y la interfaz lo avisa. Ten en
  cuenta el riesgo de base: `^GSPC` no incluye dividendos y `SPY` ajustado sí
  (≈ 1,5 % anual de diferencia).

### CSV propios

Archivos con el formato descrito en [Tus propios CSV](#tus-propios-csv), con la
moneda, la clase de activo y el tipo de precio declarados por ti.

### Datos sintéticos

Pares generados con semilla fija para practicar: cointegrado, cointegrado con baja
correlación, correlacionado pero no cointegrado, y paseos aleatorios
independientes. Sirven para ver, con la respuesta conocida, que una correlación
alta no implica cointegración (y al revés). Desde la fase 4 hay además un **universo
SINTÉTICO** de 14 series (`SINT-UNI-01` a `SINT-UNI-14`, semilla 7, 91 pares de los
que 8 están cointegrados por construcción), que `GET /api/universe/synthetic` describe
con su verdad (grupos y pares cointegrados), y un par con un cambio de β a mitad de
muestra (`SINT-RUP-A`/`SINT-RUP-B`) para ver qué hace la recalibración. Siempre llevan la etiqueta
**SINTÉTICO**.

### Añadir otro proveedor

Implementa la interfaz `DataProvider` (`backend/src/mrlab/data/providers/base.py`)
y regístralo en `backend/providers.toml`. Las claves de API se leen de variables de
entorno en el backend y nunca llegan al navegador. La configuración opcional usa
variables con prefijo `MRLAB_` (ver `backend/src/mrlab/config.py`).

## Limitaciones de la v1

- **Solo datos diarios.** Las ejecuciones son al precio de cierre (señal con el
  cierre de `t`, ejecución al cierre de `t+1`); no hay simulación intradía.
- **Misma moneda.** Si los dos activos cotizan en monedas distintas (o la moneda es
  desconocida), el análisis se bloquea. La conversión de moneda queda como
  extensión.
- **Precios positivos** para el spread logarítmico (el que se usa por defecto) y
  siempre para los instrumentos que se operan: con un precio ejecutable ≤ 0 (como
  el petróleo WTI en abril de 2020) el análisis se muestra, pero la estrategia no
  se simula.
- **Mínimo de 500 observaciones** comunes en la muestra de formación.
- **α y β fijos por defecto:** se estiman en formación. Desde la fase 4, β puede
  recalibrarse por tramos (opcional) en la validación y en la prueba; la formación
  conserva el β fijo y el spread recalibrado no es un único OU (cada tramo tiene el
  suyo y poca potencia: ver `docs/MATEMATICAS.md`, sección 10). No es compatible con
  el z-score móvil ni con el avance por ventanas.
- **Solo Engle–Granger** para dos activos; Johansen queda como extensión. El error
  estándar y el R² de MCO del hedge ratio se muestran solo como referencia: con
  series I(1), estén o no cointegradas, no sirven para inferencia convencional.
- **Bandas e intervalos sin incertidumbre de parámetros:** tratan λ, μ y σ como
  exactos, así que son más estrechos de lo que deberían. El bootstrap por bloques
  queda como extensión.
- **OU de parámetros constantes:** no modela cambios de régimen. El ajuste OU solo
  es válido si `0 < b < 1` **y** la prueba de Dickey–Fuller aumentada (rezagos por
  AIC) rechaza la raíz unitaria: un `b` algo menor que 1 aparece incluso en un
  paseo aleatorio (ver `docs/MATEMATICAS.md`, sección 8.5). Sobre el spread de un
  par, esa prueba coincide con Engle–Granger sin ajustar. En las ventanas de
  estabilidad, `λ` y la vida media se estiman aunque la prueba no rechace (con 252
  observaciones tiene poca potencia) y el resultado de la prueba se informa
  aparte.
- **Pares cripto + bolsa:** se usan solo los días de negociación de la bolsa (nunca
  se rellenan fines de semana). Lo mismo si un par de cripto se opera con un
  instrumento de bolsa: el calendario es mixto y se anualiza con 252. En Yahoo, el cierre diario de cripto es a
  medianoche UTC y el de la bolsa de EE. UU. a las 16:00 de Nueva York: los dos
  «cierres» no son simultáneos.
- **Cortos en cripto:** vender en corto cripto spot requiere derivados (por
  ejemplo, perpetuos con funding), fuera del alcance de la v1. Sin ventas en corto,
  las señales que necesitan una pierna corta se registran como «señal no
  ejecutable».
- **Costes simplificados:** comisión y slippage fijos en puntos básicos, préstamo
  de cortos y financiación a tasas fijas (todo configurable). No se modelan impacto
  de mercado, ejecuciones parciales, disponibilidad de títulos para préstamo ni
  impuestos. El efectivo no se remunera.
- **Sin calendario de festivos:** los huecos se reportan, pero no se infieren días
  de negociación faltantes.
- **Poca potencia por ventana:** con 252 observaciones, Engle–Granger detecta mal
  incluso relaciones reales, así que muchos pares reales saldrán «inestables».
- **Sin cartera:** el ranking ordena pares de un universo, pero cada par se simula
  por separado; la cartera multi-par llega en la fase 5.
- **Ranking:** de 2 a 30 series, un ranking a la vez y como mucho 10 resultados
  conservados en memoria (unos 20 MB con 30 series; se pierden al reiniciar la API).
  Se calcula par a par: con 30 series y 1.500 fechas, unos 66 segundos en el equipo
  donde se midió. Benjamini–Hochberg por sí solo no asegura la proporción esperada de
  falsos descubrimientos (FDR) con pares que comparten series, y ningún método controla
  la proporción de falsos de un ranking concreto; Benjamini–Yekutieli es la opción
  conservadora.
- **Avance por ventanas:** tamaños fijos en la v1 (504 de estimación, 126 de
  evaluación, paso 126), solo sobre formación y validación; necesita al menos 630
  observaciones en ellas. Su ZIP se recalcula al pedirlo.
- **Interfaz:** solo en español y en modo claro; probada de forma automática en
  Chromium a 1280 y 768 px de ancho. El estado de la sesión no se guarda en el
  navegador: al recargar, lo que se conserva es la caché de datos y los estudios del
  servidor (y lo que exportes en `run_config.json`).

## Estructura del repositorio

```text
.
├── README.md
├── Makefile                       # install, dev, test, lint, build, e2e, demo, openapi, docker-up…
├── docker-compose.yml             # servicios backend (:8000) y frontend (nginx, :8080)
├── .env.example                   # configuración opcional (MRLAB_*)
├── backend/
│   ├── pyproject.toml             # dependencias, ruff, pytest
│   ├── providers.toml             # registro de proveedores de datos
│   ├── Dockerfile                 # imagen de la API (Python 3.12, usuario sin privilegios)
│   ├── openapi.json               # esquema OpenAPI versionado (tipos TypeScript de la fase 3)
│   ├── scripts/export_openapi.py  # lo regenera (make openapi)
│   ├── scripts/vendor_swagger_ui.py  # copia Swagger UI (versión fija, SHA-256) para /docs sin internet
│   ├── scripts/potencia_tramos.py # tabla de potencia de un tramo de 252 obs. (MATEMATICAS, 10.2)
│   ├── scripts/gen_fixture_ranking.py  # fixture del ranking del frontend (Cointegracion/fixtures)
│   ├── scripts/gen_fixture_rejilla.py  # fixtures de la rejilla del frontend (Estrategia/fixtures)
│   ├── src/mrlab/
│   │   ├── domain/                # modelos compartidos y errores (mensajes en español)
│   │   ├── data/                  # proveedores (Yahoo, CSV, sintético y universo SINT-UNI), caché, validación, calendarios, proxies
│   │   ├── stats/                 # correlaciones, ADF/KPSS, Engle–Granger, Benjamini–Hochberg/Yekutieli, ventanas
│   │   ├── model/                 # spread (MCO), OU (estimación, pronóstico, simulación), diagnóstico, recalibración de β
│   │   ├── strategy/              # parámetros, máquina de estados, dimensionamiento
│   │   ├── backtest/              # división de la muestra, motor, costes, métricas
│   │   ├── analysis/              # análisis de un par (estado y causas), ejecución desde run_config; ranking, avance por ventanas y rejilla de umbrales
│   │   ├── reporting/             # run_config.json reproducible, exportación CSV/JSON, informe HTML, ZIP del ranking y del avance
│   │   ├── studies.py             # estudios: registro persistente de la prueba (data/studies/)
│   │   └── api/                   # API FastAPI: routers, errores en español, trabajos, OpenAPI, /docs local
│   └── tests/                     # pruebas unitarias, de integración y de la API (pytest)
├── frontend/                      # interfaz web React + TypeScript + Vite (fase 3)
│   ├── src/                       # app/, api/, store/, lib/, components/, tabs/ (las 9 pestañas)
│   ├── e2e/                       # Playwright: flujo completo sin internet (make e2e)
│   ├── scripts/                   # dev.mjs (make dev), e2e.mjs (make e2e), tipos-api.mjs
│   ├── nginx/                     # configuración de nginx de la imagen
│   ├── Dockerfile                 # compilación con Node 22 → nginx sin privilegios en :8080
│   └── CONVENCIONES.md            # cómo se escribe una pestaña (estado, API, formato, gráficos)
├── data/                          # cache/, studies/, uploads/: archivos locales, ignorados por git
├── docs/                          # especificación, arquitectura, decisiones, matemáticas, guía del alumno
└── examples/
    ├── demo_ko_pep.py             # demo reproducible
    ├── _cli.py                    # argparse en español, común a los tres scripts
    ├── fetch_ko_pep.py            # descarga KO y PEP de Yahoo (make fetch-example)
    ├── generar_csv_sinteticos.py  # regenera examples/data/ (byte a byte)
    └── data/                      # CSV SINTÉTICOS (real/ se crea con make fetch-example)
```

## Documentación

- [`docs/MATEMATICAS.md`](docs/MATEMATICAS.md): todas las fórmulas, con intuición,
  derivación breve y ejemplos numéricos.
- [`docs/DECISIONS.md`](docs/DECISIONS.md): decisiones de diseño, con alternativas
  y justificación.
- [`docs/ARQUITECTURA.md`](docs/ARQUITECTURA.md): módulos, flujo de análisis,
  contratos de la API y estructura de la interfaz.
- `/docs` de la API en ejecución (y `backend/openapi.json`): cada ruta, parámetro
  y campo, en español.
- [`docs/ESPECIFICACION.md`](docs/ESPECIFICACION.md): requisitos originales.
- [`docs/GUIA_ALUMNO.md`](docs/GUIA_ALUMNO.md): recorrido guiado de unos 20 minutos
  por las 9 pestañas (par SINTÉTICO sin internet, después KO/PEP y, en la parte 3, el
  ranking del universo SINTÉTICO, el avance por ventanas y la rejilla de umbrales),
  con qué mirar y qué **no** concluir.
- [`frontend/CONVENCIONES.md`](frontend/CONVENCIONES.md): convenciones de la interfaz
  (estado, cliente de la API, formato, gráficos, componentes y pruebas).

---

> **Herramienta educativa. No constituye asesoría de inversión. Resultados
> históricos y simulados no garantizan resultados futuros.**
