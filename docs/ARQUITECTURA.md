# Arquitectura — Laboratorio de Reversión a la Media

> Herramienta educativa. No constituye asesoría de inversión. Resultados
> históricos y simulados no garantizan resultados futuros.

Plan aprobado el 2026-10-10. Las decisiones de detalle están en
[`DECISIONS.md`](DECISIONS.md).

## 1. Estructura de carpetas

```
.
├── backend/
│   ├── pyproject.toml              # dependencias, ruff, pytest
│   ├── providers.toml              # registro de proveedores de datos
│   ├── src/mrlab/
│   │   ├── config.py               # configuración desde .env
│   │   ├── domain/                 # modelos compartidos y errores (mensajes en español)
│   │   ├── data/                   # proveedores, registro, caché, servicio, validación, calendario, proxies, presets
│   │   ├── stats/                  # ADF/KPSS, Engle–Granger + estabilidad, BH, correlaciones, ventanas
│   │   ├── model/                  # spread (MCO), OU (estimación, pronóstico, simulación exacta), diagnóstico
│   │   ├── strategy/               # parámetros, máquina de estados, dimensionamiento
│   │   ├── backtest/               # división de la muestra, motor, costes, métricas
│   │   ├── analysis/               # orquestación de un par (estado + causas), ejecución desde RunConfig
│   │   ├── reporting/              # run_config (hash, git), exportación CSV/JSON/ZIP e informe HTML (html_report.py)
│   │   ├── studies.py              # estudios: registro persistente de la prueba (fase 2)
│   │   └── api/                    # FastAPI (fase 2): routers, DTO, errores, trabajos, OpenAPI, /docs sin internet (docs_ui.py, static/swagger-ui/)
│   ├── scripts/export_openapi.py   # backend/openapi.json (make openapi)
│   ├── scripts/vendor_swagger_ui.py  # Swagger UI con versión fija y SHA-256 para /docs sin internet
│   ├── Dockerfile
│   └── tests/{unit,integration,api}/
├── frontend/                       # React + TS + Vite (fase 3), ver §4
│   ├── src/{app,api,store,lib,components,tabs,dev,test}/
│   ├── e2e/                        # Playwright: flujo completo sin internet
│   ├── scripts/                    # dev.mjs (make dev), e2e.mjs (make e2e), tipos-api.mjs
│   ├── nginx/                      # plantilla de nginx, cabeceras, cálculo de variables
│   └── Dockerfile                  # node (compilación) → nginx sin privilegios en :8080
├── docker-compose.yml              # servicios backend (:8000) y frontend (:8080)
├── Makefile                        # install, dev, test, lint, build, e2e, openapi, docker-*
├── data/cache/  data/studies/  data/uploads/   # locales, ignorados por git
├── docs/                           # ARQUITECTURA, MATEMATICAS, DECISIONS, ESPECIFICACION, GUIA_ALUMNO
└── examples/                       # CSV SINTÉTICOS + demo_ko_pep.py + fetch_ko_pep.py
```

El núcleo (`mrlab` sin `api/`) es una librería pura y determinista: sin estado
global; solo los proveedores usan la red. La API y el frontend son capas finas.

## 2. Flujo de análisis de un par

```
cargar (caché/proveedor) → validar → alinear calendarios → dividir 60/20/20 (fechas congeladas)
→ ADF/KPSS por serie → Engle–Granger en ambas direcciones → BH → estabilidad por ventanas
→ MCO α, β (solo formación) → spread → AR(1) exacto → OU (o «no estacionario») → diagnóstico
→ estado + causas + «¿Por qué se descartó?» → estrategia → backtest → métricas → exportación
```

Un único `RunConfig` (pydantic) parametriza todo; se serializa como
`run_config.json` y su hash SHA-256 (JSON canónico) identifica la ejecución.

### Dependencias entre módulos

```
domain ← data ← stats ← model ← strategy ← backtest ← analysis ← reporting ← studies ← api
```

(cada capa solo importa de capas a su izquierda; `data.providers.synthetic` usa
`model.ou.simulate_ou_exact`).

## 3. Contratos de la API (fase 2)

Prefijo `/api`. Las peticiones de análisis llevan el `RunConfig` completo (sin
estado y deterministas) y la respuesta devuelve la configuración **fijada**
(instantáneas y fechas de corte); el único estado de la API es el **estudio**
(registro persistente de la prueba, en `data/studies/`) y la lista de trabajos en
segundo plano (en memoria). El contrato completo, con cada campo descrito en
español, está en `/docs` y en `backend/openapi.json` (versionado; `make openapi`
lo regenera y una prueba comprueba que está al día).

| Método | Ruta | Entrada → salida |
|---|---|---|
| GET | `/health` | → `HealthOut` {status, version, code_version (hash git), disclaimer} |
| GET | `/providers` | → `ProviderOut[]` {name, label, description, kind, is_default, synthetic, notices} (sin claves) |
| GET | `/examples` | → `ExampleOut[]` (pares precargados; ninguno se asume cointegrado) |
| GET | `/proxies` | → `ProxySuggestionOut[]` (índice/futuro → proxy sugerido) |
| GET | `/glossary` | → `GlossaryOut` (textos para tooltips) |
| GET | `/assets/search?q=&provider=` | → `AssetInfoOut[]` |
| GET | `/assets/metadata?provider=&symbol=` y `/assets/{provider}/{symbol}` | → `AssetMetadataOut` {asset, requires_proxy, proxy (sugerido), synthetic, note} |
| POST | `/data/load` | `{provider, symbols (1..30), start, end, refresh}` → `LoadResponse` {series: `SeriesMeta[]` con `snapshot_id`, errors por símbolo, cached, notices} |
| POST | `/data/csv` | multipart: archivo + symbol, currency, asset_class, price_type (origin, seed) → `CSVUploadOut` (413 si supera `MRLAB_MAX_UPLOAD_MB`) |
| POST | `/data/synthetic` | escenario + parámetros + semilla → `SyntheticOut` {a, b: `SeriesMeta`, label «SINTÉTICO», params} |
| GET | `/data/cache?provider=&symbol=` | → `SeriesMeta[]` de la caché (nunca descarga) |
| GET | `/data/series?snapshot_id=&start=&end=` | → `SeriesDataOut` {meta, close} (solo caché; nunca rellena fechas) |
| POST | `/data/validate` | `{a, b: SeriesQueryIn, spread_type, min_train_obs, train_fraction}` → `ValidationOut` (`ValidationReport` + series) |
| POST | `/correlations` | `{series (2..30), window, pair}` → `CorrelationOut` (Pearson/Spearman + n, base 100, correlación móvil, rendimientos), calculado solo con formación + validación: la prueba queda reservada (`split`, `shown_end`, `reserved_note`; decisión G91). Con `exec_a`/`exec_b` la división usa las mismas fechas que el análisis (A, B y sus ejecutables; G121). Con o sin `split`, nunca muestra la prueba de un estudio pendiente de **ningún** par de las series pedidas (G107); si ese corte lo impone un estudio, `reserved_study` dice cuál, de qué par y desde cuándo, y la interfaz sombrea la prueba desde ahí (G115) |
| POST | `/pairs/analyze` | `RunConfig` → `AnalysisOut` {config fijado, analysis: `PairAnalysisOut`} |
| POST | `/ou/simulate` | λ, μ, σ, X₀, horizonte (≤ 2.520), trayectorias (≤ 500), semilla, paths_returned → `SimulationOut` |
| POST | `/backtest` | `RunConfig` → `BacktestOut` (segmentos formación y validación; nunca la prueba) |
| POST | `/backtest/compare` | `{configs: RunConfig[] (2..10)}` → 202 `JobAccepted`; resultado `CompareResult` en `/jobs/{id}` |
| GET / DELETE | `/jobs`, `/jobs/{id}` | → `JobSummaryOut[]`, `JobOut` (progreso, resultado o error); DELETE cancela (409 si ya terminó) |
| POST | `/studies` | `{config: RunConfig, name}` → 201 `StudyOut` (congela instantáneas y división) |
| GET | `/studies`, `/studies/{id}` | → `StudySummaryOut[]`, `StudyOut` {study, test_viewed, contaminated, contamination_reason, contamination_text} |
| PUT | `/studies/{id}/config` | `{strategy?, costs?, analysis?}` (cambios parciales) → `StudyOut` (+ `warning` si contamina) |
| POST | `/studies/{id}/test` | → `StudyTestOut` {study, backtest con «prueba», contaminated, contamination_text} |
| GET | `/studies/{id}/export?excel_es=` | → ZIP del estudio (con la marca de contaminación del registro) |
| GET | `/studies/{id}/report` | → `text/html`: el `informe.html` del ZIP del estudio (con la prueba solo si ya se ejecutó en él) |
| DELETE | `/studies/{id}` | → 204 (el registro de una prueba vista pasa a `data/studies/eliminados/`) |
| POST | `/export` | `{config: RunConfig, excel_es}` → ZIP: operaciones, diario, pruebas, `informe.html`, `run_config.json`, LEEME (prefijo `SINTETICO_` si aplica) |
| POST | `/report` | `{config: RunConfig}` → `text/html` (`Content-Disposition: inline`, mismo nombre y bytes que el `informe.html` del ZIP; mismas reglas que `/export`: `include_test` → 400, periodo reservado → 400) |
| POST | `/runs/replay`, `/runs/replay/json` | multipart `run_config.json` → mismo ZIP byte a byte / `ReplayOut` (solo caché) |
| POST | `/universe/rank` → `job_id` | ranking con progreso (fase 4) |
| POST | `/walkforward`, `/portfolio` | fases 4 y 5 |

Errores: `{"error": {"code": "...", "message": "<español>", "details": {...}}}`
(`api/errors.py`). Validación de la petición → 422 `PETICION_INVALIDA` con
`details.campos = [{campo, motivo, recibido}]` (nunca el texto de pydantic en
inglés). 404 recurso inexistente; 409 trabajo ya terminado; 413 archivo demasiado
grande; 429 límite del proveedor (con `Retry-After`); 502 fallo del proveedor; 503
sin conexión. Las rutas locales del servidor (caché, estudios) nunca llegan al
cliente. Los tipos TypeScript se generan de `backend/openapi.json`
(`openapi-typescript`, fase 3).

Documentación sin internet (`api/docs_ui.py`): `/docs` es una página propia en
español que carga Swagger UI desde `/static/swagger-ui/` (archivos de
`swagger-ui-dist` con versión fija, copiados y verificados con SHA-256 por
`backend/scripts/vendor_swagger_ui.py` y declarados como datos del paquete, así que
también están en una instalación no editable y en la imagen Docker) y el esquema
desde `/openapi.json`; su CSP solo permite el propio servidor. `/redoc` redirige a
`/docs` (decisión G5). Estas rutas están fuera del prefijo `/api` y del esquema.

Despliegue: un solo proceso de uvicorn (decisión F1). `backend/Dockerfile` (Python
3.12, usuario sin privilegios, `HEALTHCHECK` a `/api/health`) y
`docker-compose.yml`: servicio `backend` (volumen `./data → /app/data`, puerto
8000) y servicio `frontend` (nginx en el puerto 8080, que espera a que la API esté
sana; ver §4).

## 4. Frontend (fase 3)

Interfaz de una sola página en `frontend/`: React 19 + TypeScript 5.9 estricto + Vite 8
+ Tailwind 4 (tokens semánticos en `@theme`), Zustand 5 para el estado, Plotly
(`plotly.js-dist-min` 4.3.1, empaquetado y cargado bajo demanda por el componente propio
`Grafico`), KaTeX para las fórmulas y `openapi-fetch` con tipos generados de
`backend/openapi.json` (`src/api/schema.d.ts`; `make openapi` los regenera y
`make openapi-check` comprueba que están al día). Todo va en el paquete: sin CDN, sin
fuentes ni imágenes externas. Las convenciones de detalle están en
[`frontend/CONVENCIONES.md`](../frontend/CONVENCIONES.md).

```
frontend/src/
├── App.tsx            # cabecera, aviso educativo, banda SINTÉTICO, pestañas, panel de descarte
├── app/               # cabecera (par, estado, SINTÉTICO, salud de la API), barra de pestañas (#hash)
├── api/               # cliente tipado, ApiError en español, trabajos, descargas, include_test bloqueado
├── store/             # un único store Zustand: par → análisis → estrategia → backtest → estudios
│                      # (forma.ts comprueba la forma de cada respuesta antes de guardarla)
├── lib/               # formato es-ES (10.000 · 4.214 · 0,05), estados del par, Plotly, pestañas
├── components/        # AvisoEducativo, EtiquetaSintetico, EstadoPar, PanelDescarte, FichaSerie,
│                      # Grafico, TablaDatos, Formula, InfoTooltip, DialogoConfirmacion, IndiceSecciones,
│                      # SelectorArchivo, LimiteError (un fallo de dibujo no deja la página en blanco)…
├── tabs/              # Universo · Correlaciones · Cointegracion · SpreadOU · Estrategia ·
│                      # Backtest · Simulacion · Exportacion · Aprende (una carpeta por pestaña)
└── dev/               # window.__lab (solo en desarrollo, para las pruebas de cada pestaña)
```

**Flujo entre pestañas.** El store guarda el par elegido (fijado a sus `snapshot_id`), la
configuración en edición (solo los cambios; la API completa los valores por defecto), el
último análisis, el `RunConfig` fijado, el backtest y el estudio abierto. Cambiar el par
borra todo lo que depende de él; cambiar el análisis borra análisis y backtest; cambiar
la estrategia o los costes borra el backtest y marca el análisis como desactualizado.
Cada operación tiene su `AbortController` y un número de generación: una respuesta que
llega después de un cambio que la invalida se descarta. La exportación usa siempre el
`RunConfig` fijado del último análisis o backtest vigente. Cargar un par (de la caché,
sintético o CSV) cancela las cargas pendientes de los mismos huecos del par y lo avisa con
la elección que la sustituyó y lo que no se cargó: «Cargar solo A» no cancela un CSV para
B, pero cargar las dos series sí (G98, G109, G112). Cambiar A o B por otro activo quita
el ejecutable elegido para la anterior y lo avisa (G117), y los avisos de cada carga quedan
ligados a sus huecos: se ven mientras sus series sigan en el par (G118). Antes de guardar una respuesta, el
store comprueba lo mínimo de su forma; si no la reconoce, la operación falla con
`RESPUESTA_INESPERADA` y no cambia nada (G110). Cada pestaña, la cabecera y el panel
lateral tienen su límite de errores: el de la cabecera y el del panel borran el análisis
y el backtest al reintentar, y el de toda la App vacía el laboratorio (G102, G110, G114);
describen el fallo en español y, tras reintentar, devuelven el foco a `#contenido` (G120) o, si vuelve a fallar, al nuevo «Volver a intentarlo» (G122). Si la API cae, la cabecera
lo muestra y la salud se vuelve a consultar cada 15 s hasta que responde; entonces se
repiten las cargas iniciales que fallaron (G99). Las pestañas ya visitadas siguen montadas
pero no se vuelven a dibujar al cambiar de pestaña (G97). El estado no se persiste en el
navegador: la reproducibilidad va por `run_config.json` y por los estudios del servidor.

**Reglas que impone la interfaz.** El aviso educativo exacto encima de todas las
pestañas; los cinco estados del par con su texto exacto; etiqueta y estilo SINTÉTICO
permanentes (banda, rayado violeta, marca de agua en los gráficos, prefijo `SINTETICO_` en
las descargas); sin vida media, λ, μ, σ_eq ni bandas si el OU no es válido; el cliente
rechaza `include_test: true` sin llamar a la API y la prueba solo se ve dentro de un
estudio, tras una confirmación; formato numérico con agrupación forzada y fechas ISO en
las tablas; Plotly con `separators: ',.'`.

**Desarrollo.** `make dev` (o `node frontend/scripts/dev.mjs`) arranca a la vez la API
con recarga y Vite en `http://localhost:5173`; el proxy de Vite reenvía `/api` y `/docs`
sin cambiar la cabecera Host, así que la API trata la petición como de mismo origen. Si
ya hay una API en el puerto, se detiene en el acto y pide otro (`make dev PORT=8001`); los
errores de los procesos hijos siempre se ven (G100).

**Producción.** `frontend/Dockerfile` compila con Node 22 y sirve `dist/` con nginx sin
privilegios en el puerto 8080. nginx reenvía `/api`, `/docs`, `/openapi.json` y
`/static/swagger-ui/` a la API (`MRLAB_API_UPSTREAM`, por defecto `http://backend:8000`)
conservando la cabecera Host (`$http_host`), guarda en caché un año los archivos con
hash de `/assets/` y nunca `index.html`, admite cuerpos de `MRLAB_MAX_UPLOAD_MB` + 1 MB
(el error de tamaño lo da la API) y responde con JSON en español si la API no está
disponible. El nombre del servicio de la API se resuelve en cada petición con el DNS del
contenedor (`resolver` + `proxy_pass` con variable), así que nginx arranca aunque la API
aún no exista y sigue sus reinicios (G105); un nombre que solo está en `/etc/hosts`
(`extra_hosts`, `localhost`) se sustituye al arrancar por su IP, porque ese DNS no lee el
archivo (G111). La aplicación lleva una CSP propia (solo el
propio origen; `blob:` para el informe y las imágenes), la misma en nginx y en
`vite preview` (G104). `docker compose up --build` deja la aplicación en
`http://localhost:8080`.

**Pruebas.** Vitest + Testing Library (unitarias y de componentes, jsdom), Playwright
por pestaña (contra Vite, con `window.__lab`) y el flujo completo
`e2e/flujo-completo.e2e.ts` (`make e2e`): compila, arranca la API con una carpeta de
datos temporal y `vite preview`, bloquea cualquier host que no sea local y recorre las 9
pestañas con clics, con un par SINTÉTICO cointegrado y con uno «independientes».

## 5. Caché y reproducibilidad

- Instantáneas Parquet inmutables, direccionadas por contenido:
  `data/cache/<proveedor>/<símbolo>/<snapshot_id>.parquet` + `index.json`.
- `run_config.json` referencia los `snapshot_id`; reproducir nunca re-descarga en
  silencio.
- Exportación byte a byte idéntica (ver decisión I4), incluido el informe HTML
  (`reporting/html_report.py`): ids de gráficos fijos, sin marcas de tiempo, JSON
  con claves ordenadas y floats con 12 cifras significativas; plotly.js sale del
  paquete `plotly` fijado en `requirements.lock`, así que otra versión de plotly
  cambia los bytes del informe (como numpy o pandas cambian los de los CSV).
  Reproducir el ZIP de un estudio con `/runs/replay` da el mismo ZIP, informe
  incluido.
- El informe es autocontenido y funciona sin internet: CSS en línea, plotly.js
  embebido (nunca un CDN), ninguna fuente o imagen externa y una CSP
  (`default-src 'none'`, `connect-src 'none'`) que impide cualquier petición. Fuera
  de un estudio sus gráficos terminan al final de la validación (decisión F5).
- Los CSV de la exportación neutralizan cualquier texto que una hoja de cálculo leería
  como fórmula (`=`, `+`, `-`, `@`, tabulador o retorno al principio) anteponiendo `'`;
  los números no cambian (G103).

## 6. Fases

| Fase | Contenido | Criterio de terminado |
|---|---|---|
| 1 | Núcleo, exportación CSV/JSON, `run_config`, `demo_ko_pep.py` | Pruebas de la sección 14; demo desde CSV |
| 2 | API, trabajos, errores en español | `/docs`; pruebas de integración |
| 3 | 9 pestañas, informe HTML | Flujo completo; modo sintético sin internet |
| 4 | Ranking FDR, walk-forward, recalibración de β, umbrales en validación | Pruebas de FDR y walk-forward |
| 5 | Cartera multi-par | Consolidado = suma de pares |
