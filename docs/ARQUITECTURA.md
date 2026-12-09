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
│   │   ├── data/                   # proveedores, registro, caché, servicio, validación, calendario, proxies, presets (con el universo SINT-UNI)
│   │   ├── stats/                  # ADF/KPSS, Engle–Granger + estabilidad, BH/BY (familia del par o del universo), correlaciones, ventanas
│   │   ├── model/                  # spread (MCO), OU (estimación, pronóstico, simulación exacta), diagnóstico,
│   │   │                           # recalibration.py: β por tramos en validación y prueba (fase 4)
│   │   ├── strategy/               # parámetros, máquina de estados, dimensionamiento
│   │   ├── backtest/               # división de la muestra (y fechas de corte), motor, costes, métricas
│   │   ├── analysis/               # un par: pair_pipeline.py (estado + causas), runner.py (desde RunConfig);
│   │   │                           # fase 4: ranking.py (universo), walkforward.py (avance), thresholds.py (rejilla)
│   │   ├── reporting/              # run_config (hash, git), exportación CSV/JSON/ZIP, informe HTML (html_report.py);
│   │   │                           # fase 4: ranking_export.py y walkforward_export.py (ZIP del ranking y del avance)
│   │   ├── studies.py              # estudios: registro persistente de la prueba (fase 2)
│   │   └── api/                    # FastAPI (fase 2): routers, DTO, errores, trabajos, OpenAPI, /docs sin internet (docs_ui.py, static/swagger-ui/);
│   │                               # fase 4: routers/universe.py y routers/walkforward.py, rejilla en routers/backtest.py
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

### Flujos de la fase 4

Los cuatro reutilizan el análisis de un par (`analyze_pair`) y el motor de backtest; ninguno
mira precios del periodo de prueba (decisión H27).

**Ranking de un universo** (`analysis/ranking.py`, trabajo `ranking`; decisiones H1–H11 y
H35–H39):

```
cargar las series y sus ejecutables (2..30) → división común 60/20/20 sobre la intersección
de fechas (fechas de corte) → cortar cada serie al final de la validación común
→ pasada 1: analyze_pair de cada par (m = 2) → familia BH/BY con los N pares que tienen
Engle–Granger en las dos direcciones (m = 2N) → pasada 2: apply_evidence_family (solo vuelve
a decidir la evidencia) → clasificados (✅ y estrategia permitida) → validación simulada con
los mismos umbrales para todos → puntaje R1 = Σ wᵢ·sᵢ (nunca PnL) → columna «Prueba»
(solo lee el registro de estudios)
```

**Avance por ventanas (walk-forward)** (`analysis/walkforward.py`, trabajo
`avance_por_ventanas`; H13–H17, H30, H34):

```
rango = formación + validación del par (guarda F25) → ventanas ancladas al final:
E = 504 de estimación, V = 126 de evaluación, paso 126 → en cada ventana, analyze_pair solo
con sus 504 observaciones (dirección, α, β, OU; m = 2) → z del tramo con esos parámetros
fijos → motor con cierre al final del tramo → agregado aditivo (capital inicial fijo)
```

**Rejilla de umbrales** (`analysis/thresholds.py`, síncrona; H20, H33): `run_pair` (formación
y validación) y, para cada combinación de entrada, salida y stop, el motor sobre la
validación; devuelve K, el error estándar del Sharpe y E[máx de K normales] (MATEMATICAS
§16.4). Nunca aplica nada: la celda elegida la aplica el cliente y queda registrada en
`threshold_tuning`.

**Recalibración de β** (`model/recalibration.py`; H18, H19, H32): con
`strategy.beta_recalibration = {window, every}`, β se re-estima cada `every` observaciones con
las `window` anteriores (datos ≤ t_k, aplicado desde t_k + 1), solo en validación y prueba; la
formación conserva el β fijo. Cada tramo tiene su propio z y su validez (0 < b̂ < 1); el
rebalanceo ajusta la pierna x con costes registrados aparte (`rebalancing`).

## 3. Contratos de la API (fases 2 y 4)

Prefijo `/api`. Las peticiones de análisis llevan el `RunConfig` completo (sin
estado y deterministas) y la respuesta devuelve la configuración **fijada**
(instantáneas y fechas de corte); el único estado de la API es el **estudio**
(registro persistente de la prueba, en `data/studies/`) y la lista de trabajos en
segundo plano (en memoria). El contrato completo, con cada campo descrito en
español, está en `/docs` y en `backend/openapi.json` (versionado; `make openapi`
lo regenera y una prueba comprueba que está al día). Las rutas de la fase 4 tienen sus
etiquetas en `/docs`: «ranking», «avance por ventanas» y, para la rejilla, «backtest».

| Método | Ruta | Entrada → salida |
|---|---|---|
| GET | `/health` | → `HealthOut` {status, version, code_version (hash git), disclaimer} |
| GET | `/providers` | → `ProviderOut[]` {name, label, description, kind, is_default, synthetic, notices} (sin claves) |
| GET | `/examples` | → `ExampleOut[]` (pares precargados; ninguno se asume cointegrado) |
| GET | `/proxies` | → `ProxySuggestionOut[]` (índice/futuro → proxy sugerido) |
| GET | `/glossary` | → `GlossaryOut` (textos para tooltips; fase 4: `terms` {id: {term, definition, related}} con 14 conceptos, «avance por ventanas» y «walk-forward» enlazados) |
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
| POST | `/backtest/compare` | `{configs: RunConfig[] (2..10)}` → 202 `JobAccepted`; resultado `CompareResult` (`kind = "comparacion"`) en `/jobs/{id}` |
| POST | `/backtest/thresholds` | `{config: RunConfig, entry_values? (1..8), exit_values? (1..6), stop_values? (1..4 o null)}` → `ThresholdGridResult` (síncrona; solo la validación; por defecto 5 × 4 con el stop actual, como mucho 192 celdas; con la estrategia bloqueada, 200 con `strategy_allowed = false` y sin celdas; nunca aplica nada) |
| POST | `/universe/rank` | `UniverseRankRequest` {series: `UniverseSeriesIn[]` (2..30, cada una `{ref, exec}`), analysis?, strategy?, costs?, weights?, threshold_tuning?} → 202 `JobAccepted`, trabajo `ranking`; resultado `RankingResult` en `/jobs/{id}` |
| POST | `/universe/rank/replay` | contenido exacto de `ranking_config.json` (`UniverseRankConfigIn`) → 202 `JobAccepted`, trabajo `ranking` (comprueba versión, hash e instantáneas antes de crearlo; usa las fechas de corte congeladas) |
| GET | `/universe/synthetic` | → `SyntheticUniverseOut` (14 series SINTÉTICAS `SINT-UNI-01…14`, semilla 7, listas para `/universe/rank`, y la verdad del generador: 8 de 91 pares cointegrados por construcción) |
| POST | `/universe/rank/{job_id}/export` | `{weights?, excel_es?}` (`{}` vale) → ZIP determinista de 6 archivos (`LEEME.txt`, `ranking.csv`, `descartes.csv`, `familia_fdr.csv`, `no_evaluados.csv`, `ranking_config.json`); `ranking_<hash8>.zip` o `SINTETICO_ranking_<hash8>.zip` |
| POST | `/walkforward` | `{config: RunConfig}` → 202 `JobAccepted`, trabajo `avance_por_ventanas`; resultado `WalkForwardResult` en `/jobs/{id}` (E = 504, V = 126 y paso 126 fijos; el `avance_config.json` exportado vale tal cual como `config`: su clave `avance_por_ventanas` solo se admite con 504/126/126 y no se lee, H70; lo mismo en toda ruta que recibe un `RunConfig`, H84) |
| POST | `/walkforward/export` | `{config: RunConfig, excel_es?}` → ZIP de 5 archivos (`LEEME.txt`, `ventanas.csv`, `diario.csv`, `operaciones.csv`, `avance_config.json`); recalcula el avance de forma síncrona; `avance_<A>_<B>.zip` (con prefijo `SINTETICO_` si aplica) |
| GET / DELETE | `/jobs`, `/jobs/{id}` | → `JobSummaryOut[]` (con `detail`, el resumen del resultado; H60), `JobOut` (progreso, resultado o error; `result` discriminado por `kind`, ver §3.1); DELETE cancela (409 si ya terminó) |
| POST | `/studies` | `{config: RunConfig, name}` → 201 `StudyOut` (congela instantáneas y división) |
| GET | `/studies`, `/studies/{id}` | → `StudySummaryOut[]`, `StudyOut` {study, test_viewed, contaminated, contamination_reason, contamination_text} |
| PUT | `/studies/{id}/config` | `{strategy?, costs?, analysis?, threshold_tuning?}` (cambios parciales) → `StudyOut` (+ `warning` si contamina); `threshold_tuning`: omitido se conserva, `null` lo borra, un registro lo sustituye (§3.2) |
| POST | `/studies/{id}/test` | → `StudyTestOut` {study, backtest con «prueba», contaminated, contamination_text} |
| GET | `/studies/{id}/export?excel_es=` | → ZIP del estudio (con la marca de contaminación del registro) |
| GET | `/studies/{id}/report` | → `text/html`: el `informe.html` del ZIP del estudio (con la prueba solo si ya se ejecutó en él) |
| DELETE | `/studies/{id}` | → 204 (el registro de una prueba vista pasa a `data/studies/eliminados/`) |
| POST | `/export` | `{config: RunConfig, excel_es}` → ZIP: operaciones, diario, pruebas, `informe.html`, `run_config.json`, LEEME (prefijo `SINTETICO_` si aplica) |
| POST | `/report` | `{config: RunConfig}` → `text/html` (`Content-Disposition: inline`, mismo nombre y bytes que el `informe.html` del ZIP; mismas reglas que `/export`: `include_test` → 400, periodo reservado → 400) |
| POST | `/runs/replay`, `/runs/replay/json` | multipart `run_config.json` → mismo ZIP byte a byte / `ReplayOut` (solo caché) |
| POST | `/portfolio` | fase 5 (pendiente) |

Errores: `{"error": {"code": "...", "message": "<español>", "details": {...}}}`
(`api/errors.py`). Validación de la petición → 422 `PETICION_INVALIDA` con
`details.campos = [{campo, motivo, recibido}]` (nunca el texto de pydantic en
inglés). 404 recurso inexistente; 409 trabajo ya terminado (al cancelarlo) o, en la
fase 4, trabajo sin resultado que exportar (§3.3); 413 archivo demasiado grande; 429 límite del proveedor (con `Retry-After`); 502 fallo del proveedor; 503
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

### 3.1 Trabajos en segundo plano (fase 4)

`api/jobs.py` (`JobManager`): 2 trabajadores (`MRLAB_JOB_WORKERS`) y como mucho 200 trabajos
terminados en memoria. Hay tres tipos (`kind`): `comparacion`, `ranking` y
`avance_por_ventanas`.

- **Un ranking a la vez** (H11, H36). `submit(kind, fn, *, title, exclusive_kind="ranking")`
  comprueba que no haya otro ranking pendiente o en curso y lo encola bajo el mismo lock: dos
  POST simultáneos dan un 202 y un 400 `RANKING_EN_CURSO`, también por
  `/universe/rank/replay`, con `details` {job_id, kind, status, progress, status_url} del que
  está en marcha. Así uno de los dos trabajadores queda libre para comparaciones y avances, que
  no son exclusivos.
- **Retención de 10 rankings.** Se guardan como mucho los 10 resultados de ranking más
  recientes con estado «completado»; los cancelados o con error no ocupan plaza, y las
  comparaciones y los avances no cuentan. Al terminar el undécimo se descarta el más antiguo:
  su `GET /jobs/{id}` y su exportación responden 404 `TRABAJO_NO_ENCONTRADO`, cuyo mensaje
  propone recalcularlo enviando `ranking_config.json` a `/universe/rank/replay`. Los trabajos
  viven en memoria: reiniciar la API los borra todos.
- **Retención de 10 avances** (H56, revisión de la fase 4). Igual con los resultados del
  avance por ventanas, que antes no tenían límite propio: cada uno ocupa de 2,5 a 6,9 MB de
  JSON (7.560 a 20.000 observaciones; ≈ 20 MB de memoria del proceso con 20.000), y podían
  acumularse hasta los 200 trabajos. El 404 de uno descartado propone relanzarlo con
  `POST /walkforward` y la misma configuración fijada (mismo resultado) o descargar su ZIP con
  `POST /walkforward/export`. El gestor recuerda el tipo de los últimos 1.000 trabajos
  descartados para que ese mensaje llegue también a `GET /jobs/{id}`.
- **Resultado discriminado por `kind`** (H12). `JobOut.result` es `CompareResult`
  (`kind = "comparacion"`), `RankingResult` (`"ranking"`) o `WalkForwardResult`
  (`"avance_por_ventanas"`), y `null` mientras el trabajo no termina. En OpenAPI es un `oneOf`
  con discriminador, así que el tipo TypeScript es la unión de los tres. El servidor lo
  valida: un resultado que no cumple su modelo, o cuyo `kind` no es el del trabajo, es un
  error de programación (500). En el cliente, `resultadoComparacion`, `resultadoRanking` y
  `resultadoAvance` (`api/trabajos.ts`) eligen por `result.kind`.
- **Errores del trabajo.** Un trabajo que termina con estado «error» lleva el código en
  `JobOut.error.code`. Cada ruta que crea trabajos documenta los suyos en su descripción
  (§3.3) y cualquiera puede terminar también con `CARPETA_DATOS_SIN_PERMISOS` o
  `ERROR_INTERNO` (documentados una vez, en `GET /jobs/{id}`).
- **Exportar el resultado de un trabajo** (`finished_result(job_id, kind)`, usado por
  `/universe/rank/{job_id}/export`): 404 `TRABAJO_NO_ENCONTRADO`, 400
  `TRABAJO_DE_OTRO_TIPO`, 409 `TRABAJO_NO_TERMINADO` (el mensaje da el progreso) y 409
  `TRABAJO_SIN_RESULTADO` (cancelado o con error; `details.error_code`).
- **Progreso y cancelación.** El ranking informa par a par y el avance ventana a ventana
  (`progress` y `message`); `DELETE /jobs/{id}` los detiene en el siguiente punto de control
  y no deja resultado parcial.
- **Resumen del resultado** (H60, revisión de la fase 4). `submit(..., describe=f)` guarda
  en `Job.detail` el texto que da `f(resultado)` al terminar, y `GET /jobs` lo devuelve en
  `JobSummaryOut.detail` (y `GET /jobs/{id}` en `JobOut.detail`; null si no hay o si `f`
  falla: el resumen nunca hace fallar el trabajo). El ranking (cálculo y reproducción) usa `ranking_detail`
  (`routers/universe.py`): «ranking 1a2b3c4d · 5 pares clasificados de 91 · m = 182», que
  distingue dos rankings del mismo universo en la pestaña 8 sin pedir sus resultados.

### 3.2 Campos nuevos en contratos existentes (fase 4)

- `RunConfig`: `analysis.fdr_family` {ranking_hash, pvalues} (familia del ranking en el
  análisis de un par, H9), `strategy.beta_recalibration` {window, every} (H18) y dos
  registros de procedencia fuera del hash: `threshold_tuning` (H33) y `selection_record`
  {ranking_hash, n_pairs, rank} (H28). Cuando son nulos no aparecen en `run_config.json` ni
  en el hash (H10): las configuraciones de la fase 3 siguen verificando sin migrar nada.
- `AnalysisOut.notes`, `BacktestOut.notes` y `CompareItem.notes`: notas del servidor (par
  elegido en un ranking, familia del universo, procedencia de los umbrales), en el orden de
  H38.
- `BacktestSegmentOut.rebalancing`: `RebalanceSummary` {n_rebalances, rebalance_commission,
  rebalance_slippage, rebalance_costs, by_trade, segments} con β recalibrado; `null` con β
  fijo.
- `CompareResult.kind = "comparacion"` y `GlossaryOut.terms` (obligatorio).
- **`StudyUpdate.threshold_tuning`** (`PUT /studies/{id}/config`), con tres casos: campo
  **omitido** → el registro se conserva; **`null`** → se borra; **un
  `ThresholdTuningRecord`** → lo sustituye. Un cambio que solo toca la procedencia no es un
  cambio de parámetros: no contamina la prueba, no da `warning` y queda en el historial como
  «procedencia de los umbrales actualizada» (`kind = "procedencia"`). Si en el mismo cambio
  se modifican los umbrales (u otro parámetro) después de ejecutar la prueba, el estudio queda
  contaminado como siempre (`kind = "parametros"`, con `warning`). Antes de guardar se valida
  el `RunConfig` completo: una regla que cruza secciones (por ejemplo, la ventana mínima de
  la recalibración, que depende de `analysis.maxlag`) responde 400 y el estudio no cambia.
- **`PUT /studies/{id}/config`** (H55, revisión de la fase 4): la mezcla de los campos
  enviados con la configuración guardada ocurre dentro del lock del estudio
  (`StudyStore.apply_config_update`), así que dos cambios simultáneos de la misma sección se
  aplican uno detrás de otro. Un cambio del análisis que conserva `analysis.fdr_family` repite
  el análisis de formación con los datos fijados del estudio antes de guardar (la misma
  comprobación que `POST /studies`): `FAMILIA_FDR_NO_COINCIDE` y el estudio no cambia.
- **Campos desconocidos en cualquier nivel** (H52, revisión de la fase 4): todas las entradas
  de la API (`RunConfigIn` y sus submodelos, también `fdr_family`, `beta_recalibration`,
  `frozen_split`, `threshold_tuning` y `selection_record`, las peticiones del ranking, del
  avance y de la rejilla, y los parches de `PUT /studies/{id}/config`) responden 422
  «campo no permitido» con la ruta completa (p. ej. `config.costs.slipage_bps_equity`). Solo
  los metadatos informativos (`series`, `series_meta`) y `seeds` admiten claves que no
  conocen. Los `run_config.json` de `/runs/replay` y los estudios guardados se leen con los
  modelos del núcleo, como antes.

### 3.3 Códigos de error de la fase 4

Ninguna ruta nueva ejecuta la prueba. `include_test = true` dentro de `config` responde 400
`PRUEBA_SOLO_EN_ESTUDIO` sin crear trabajo; `/universe/rank`, que no lleva `RunConfig`, no
tiene ese campo, pero también responde 400 con `include_test = true` (con `false` lo ignora).
En `/universe/rank/replay` y `/walkforward`, un `include_test` fuera de `config` es un campo
desconocido (422). Lo que no depende de los datos se comprueba antes de crear el trabajo (400
síncrono); lo que depende de ellos termina el trabajo con su código en `JobOut.error.code`.
Todos los mensajes van en español y dicen qué hacer.

**Códigos nuevos** (los 16 de H25, más `RANKING_CONFIG_INVALIDO`,
`UNIVERSO_DEMASIADO_GRANDE` y el uso nuevo de `DIVISION_INVALIDA`):

| Código | HTTP | Rutas | Qué significa |
|---|---|---|---|
| `CONFIGURACION_ESTRATEGIA_INVALIDA` | 400 | toda ruta que recibe una estrategia (análisis, backtest, comparación, rejilla, ranking y su reproducción, avance y su exportación, estudios, exportación, informe, reproducción) | `strategy.beta_recalibration` fuera de rango: ventana de 60 a 2.520 observaciones y al menos max(60, 2·(maxlag + 2) + 31); frecuencia de 1 a la ventana |
| `RECALIBRACION_CON_Z_MOVIL` | 400 | las mismas | recalibración de β con `zscore_mode = "movil"`: con β recalibrado cada tramo tiene su propio z |
| `RECALIBRACION_NO_DISPONIBLE_EN_AVANCE` | 400 | `/walkforward`, `/walkforward/export` | el avance ya re-estima α y β en cada ventana |
| `REJILLA_INVALIDA` | 400 | `/backtest/thresholds` | de 1 a 8 entradas, de 1 a 6 salidas y de 1 a 4 stops; finitos, entrada y stop > 0, salida ≥ 0, sin duplicados, como mucho 192 combinaciones y al menos una con salida < entrada < stop (`details.campo` nombra la lista); se comprueba antes de leer datos |
| `PESOS_INVALIDOS` | 400 | `/universe/rank`, `/universe/rank/replay`, `/universe/rank/{job_id}/export` | algún peso negativo o no finito, o pesos que no suman 1 ± 1e-9 (nunca se normalizan) |
| `UNIVERSO_DUPLICADO` | 400 | `/universe/rank`, `/universe/rank/replay` | una serie repetida (mismo proveedor y símbolo) |
| `UNIVERSO_INSUFICIENTE` | 400 y error del trabajo | `/universe/rank`, `/universe/rank/replay` | 400: menos de 2 series en la petición; error del trabajo: se cargaron menos de 2 (los errores de carga van en `details`) |
| `UNIVERSO_DEMASIADO_GRANDE` | — (núcleo) | — | más de 30 series en `rank_universe`. Por la API no llega a producirse: una lista de más de 30 series no valida antes (422 `PETICION_INVALIDA`) |
| `UNIVERSO_SIN_HISTORIAL_COMUN` | error del trabajo | `/universe/rank`, `/universe/rank/replay` | las fechas comunes de todas las series y sus ejecutables no llegan al mínimo de formación (834 con los valores por defecto); nombra la serie cuya retirada alarga la historia común (`details.serie_que_acorta`, la que ofrece quitar la pestaña 3) o, si todas tienen las mismas fechas, la formación mínima que bastaría (`details.formacion_minima`); con solo dos series no ofrece quitar ninguna, pero dice cuál acorta la historia y cuántas fechas tiene la otra (H82) |
| `RANKING_EN_CURSO` | 400 | `/universe/rank`, `/universe/rank/replay` | ya hay un ranking pendiente o en curso (§3.1) |
| `RANKING_CONFIG_VERSION_DESCONOCIDA` | 400 | `/universe/rank/replay` | `schema_version` distinto de 1; se comprueba primero |
| `RANKING_CONFIG_HASH_DISTINTO` | 400 | `/universe/rank/replay` | `ranking_hash` ausente o distinto del recalculado: el archivo se modificó después de exportarlo |
| `RANKING_CONFIG_INVALIDO` | 400 | `/universe/rank/replay` | alguna serie o ejecutable sin `snapshot_id` (reproducir exige las instantáneas fijadas). En el núcleo, también un archivo que no es JSON UTF-8 válido, no es un objeto o tiene claves o tipos erróneos |
| `TRABAJO_DE_OTRO_TIPO` | 400 | `/universe/rank/{job_id}/export` | el trabajo existe pero no es un ranking |
| `TRABAJO_NO_TERMINADO` | 409 | `/universe/rank/{job_id}/export` | el ranking aún está pendiente o en curso (el mensaje da el progreso) |
| `TRABAJO_SIN_RESULTADO` | 409 | `/universe/rank/{job_id}/export` | el ranking se canceló o terminó con error (`details.error_code`) |
| `VENTANAS_INSUFICIENTES` | error del trabajo en `/walkforward`; 400 en `/walkforward/export` | `/walkforward`, `/walkforward/export` | el rango tiene menos de 504 + 126 = 630 observaciones comunes; el mensaje dice cuántas hay |
| `FAMILIA_FDR_NO_COINCIDE` | 400 | rutas que analizan un `RunConfig`: análisis, backtest, comparación, rejilla, estudios (crear, cambiar la configuración, ejecutar la prueba, exportar, informe), exportación, informe y reproducción | los p-values de las posiciones 0 y 1 de `analysis.fdr_family` no son los del par: la familia es de otro par o de otros datos. `PUT /studies/{id}/config` lo comprueba antes de guardar un cambio del análisis que conserva la familia (H55) |
| `DIVISION_INVALIDA` | 400 | toda ruta con `analysis.split` (o `split`): correlaciones, análisis, backtest, comparación, rejilla, estudios (crear y cambiar la configuración), exportación, informe, reproducción de una ejecución y de un ranking (antes de comprobar el hash), ranking y avance | proporciones de formación, validación y prueba que no suman 1 (desde la fase 1; las descripciones de OpenAPI lo listan desde la revisión de la fase 4, en «Códigos de la división»). En la fase 4, también unas fechas de corte con el final de la validación anterior al de la formación: es una guarda del núcleo (`CutDates`), y en `/universe/rank/replay` esas fechas dan antes `DIVISION_INCOHERENTE` |
| `SNAPSHOT_NO_ENCONTRADO` (u otro error de carga) | error del trabajo | `/universe/rank/replay` | una serie fijada en `ranking_config.json` no se puede cargar: la reproducción se detiene (H53) en lugar de seguir con un universo menor, y `details` lista las que faltan (`series_no_cargadas`), `pedidas` y `cargadas` |
| `CONFIGURACION_ESTRATEGIA_INVALIDA` (cota de la rejilla) | 400 | `/backtest/thresholds` | con recalibración de β, más de 1.000 recalibraciones en la validación (⌈n_validación / every⌉); `details.every_minimo` da el «every» que cabe (H54). Con `frozen_split` se comprueba sin leer datos |

**Códigos que ya existían, con usos nuevos:**

| Código | Uso nuevo |
|---|---|
| `CONFIGURACION_ANALISIS_INVALIDA` | 400 en el ranking (`analysis.direction` fijada, `analysis.fdr_family` no nula o `split.validation = 0`) y error de su trabajo si la validación común queda vacía; 400 en el avance si `min_train_obs` o `stability_window` superan 504; 400 en la rejilla si la división no tiene validación (o si con esos datos queda vacía); 400 en cualquier `RunConfig` con `fdr_family` mal formada (hash de 64 hexadecimales y un número par de p-values en [0, 1], entre 4 y 870) |
| `PERIODO_DE_PRUEBA_RESERVADO` | **error del trabajo** en `/walkforward`; **400 directo** en `/walkforward/export` y `/backtest/thresholds`. En el ranking no es un error: el par reservado queda «no evaluado» |
| `DIVISION_INCOHERENTE` | **error del trabajo** en `/walkforward` y `/universe/rank/replay`; **400 directo** en `/walkforward/export` y `/backtest/thresholds` |
| `PRUEBA_SOLO_EN_ESTUDIO` | 400 en todas las rutas nuevas con `include_test = true` (ver arriba) |
| `TRABAJO_NO_ENCONTRADO` | 404 también al exportar un ranking descartado por la retención (el mensaje propone `/universe/rank/replay`) |
| `PETICION_INVALIDA` | 422 con más de 30 series en el universo y con `estimation_obs`, `evaluation_obs`, `step`, `E` o `V` en el cuerpo del avance (en cualquier nivel: la raíz, `config` o un objeto anidado como `config.costs`, H52), con un mensaje que explica que los tamaños son fijos (H13) |
| Errores de carga (`SIMBOLO_SIN_DATOS`, `SIN_DATOS_EN_RANGO`, `SNAPSHOT_NO_ENCONTRADO`, `PROVEEDOR_DESCONOCIDO`, `DATOS_INSUFICIENTES`, `ERROR_RED`, `LIMITE_PETICIONES`) | errores del trabajo en `/walkforward`; en `/walkforward/export` y `/backtest/thresholds` conservan su HTTP habitual (404, 422, 400, 429, 503 o 502). En el ranking, una serie que no carga no es un error: va a `series_not_loaded` y sus pares salen de la familia con `SERIE_NO_CARGADA` (H37) |

**Motivos, no errores.** Exclusiones de la familia del ranking (`family.excluded`):
`SIN_ENGLE_GRANGER`, `SERIES_COLINEALES`, `P_NO_CALCULABLE`, `CALCULO_NO_POSIBLE`,
`PERIODO_DE_PRUEBA_RESERVADO` y `SERIE_NO_CARGADA`. Un par del ranking cuyo cálculo falla
queda ⛔ con `CALCULO_NO_POSIBLE` (o `SIMULACION_NO_POSIBLE` en la validación) sin detener el
trabajo (H35). Una ventana del avance que no opera lleva su causa en `not_traded_code`, y una
celda omitida de la rejilla, en `omitted_code` (`UMBRALES_INCONSISTENTES` o
`SIMULACION_NO_POSIBLE`; no cuenta en K).

### 3.4 Limitaciones conocidas de la API de la fase 4

- **Memoria de los rankings retenidos.** Una fila del resultado ocupa unos 4 KB de JSON sin
  comprimir (menos de 2 KB comprimida; las respuestas viajan con gzip): pesan sobre todo los
  textos educativos de las causas y del desglose del puntaje. Con 30 series (435 pares) un
  resultado ronda los 2 MB y los 10 retenidos, unos 20 MB, frente a los 8 MB que estimaba el
  diseño. Está aceptado (decisión H42).
- **`/walkforward/export` recalcula el avance de forma síncrona** (no reutiliza el trabajo):
  tarda lo mismo que el trabajo, unos 0,1 s por ventana con los datos en caché, más la carga
  de los datos si la caché está vacía. `/universe/rank/{job_id}/export`, en cambio, solo lee
  el resultado retenido.
- **Rejilla de umbrales síncrona** (H54). Medido con 192 combinaciones: unos 3 s con β fijo y
  1.512 observaciones de validación, unos 15 s con 12.000 y, con la recalibración de β en su
  cota (1.000 recalibraciones de la validación, ventana 2.520), unos 34 s. Los tramos de la
  recalibración se estiman una sola vez (`run_pair` los deja en `RunResult.recalibration`).
  Detrás de nginx (`proxy_read_timeout 300s`), una respuesta que tarda más llega como 504
  `API_TIEMPO_AGOTADO` (el cálculo puede seguir en el servidor), no como «API no disponible».
  `POST /backtest` con recalibración no tiene cota (estima los tramos una sola vez): con
  «every» = 1, la ventana máxima (2.520) y 8.000 observaciones de validación y prueba (20.000
  en total), se midieron unos 127 s (≈ 16 ms por recalibración), por debajo del límite del
  proxy.
- **Ranking secuencial.** Un solo hilo dentro del trabajo, ≈ 1,1·10⁻⁴ s × n por par (n =
  observaciones del par): 66 s con n = 1.500 y 435 pares, medido al diseñar la fase 4; el
  universo SINTÉTICO (91 pares) tarda unos 12–14 s. El cliente estima la duración y pide
  confirmación por encima de 120 s (H11).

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

**Fase 4.** Las piezas nuevas viven en las pestañas que ya existían (H22) y sus resultados,
en el estado local de cada sección (`useTrabajo`, G50), no en el store:

- **3. Cointegración y ranking**, sección «Ranking del universo» (`tabs/Cointegracion/`):
  `Ranking.tsx` (cálculo, progreso, cancelación, reproducción desde `ranking_config.json` y
  exportación), `ElegirUniverso.tsx` y `universo.ts` (series de la caché, el par actual o el
  universo SINTÉTICO; proxy ejecutable por serie, nunca marcado de antemano; contador
  «m como máximo»), `CabeceraFamilia.tsx` (familia del universo y aviso de que el orden nunca
  usa el PnL ni la prueba), `TablaRanking.tsx`, `TablaDescartes.tsx`, `EditorPesos.tsx` (pesos
  en borrador; cambiarlos solo reordena) y `puntaje.ts` (`configDeFila`, el `RunConfig` de una
  fila, probado contra el fixture del servidor). «Analizar este par» abre la fila con la
  división común, la familia del universo si el par está en ella y `selection_record` si es
  una fila clasificada. Al abrirse, la vista sigue el ranking que ya esté en curso en la API
  (recarga, otra pestaña o un 400 `RANKING_EN_CURSO`; `useTrabajo.seguir`, H57); la columna
  «Prueba» se pone al día con la lista de estudios (`columnaPrueba.ts`, H58), y si cambian
  las series marcadas avisa de que el resultado es de otro universo (`cambioDeUniverso`,
  H63). El id del ranking que muestra va a `store/rankingVisto.ts` (solo el id; el resultado
  sigue en el estado local) para que la pestaña 8 lo marque (H60).
- **5. Estrategia** (`tabs/Estrategia/`): la tarjeta «β fijo o recalibrado» en
  `FormularioParametros.tsx` y `parametros.ts`, y la sección de la rejilla de umbrales
  (`AjusteUmbrales.tsx`, `MapaRejilla.tsx`, `rejilla.ts`): solo propone; aplicar una celda
  pide confirmación, registra `threshold_tuning` y, en un estudio con la prueba ya ejecutada,
  avisa de que la contaminará. Con β recalibrado avisa antes de enviar si la rejilla pasaría
  de 1.000 recalibraciones y propone el «Recalibrar cada» mínimo (H64).
- **6. Backtest y riesgo** (`tabs/Backtest/`): «Avance por ventanas (walk-forward)»
  (`AvanceVentanas.tsx`, `TablaVentanas.tsx`, `graficosVentanas.ts`, `fase4.ts`), con E y V
  fijos, sin vida media ni bandas en las ventanas con el OU no válido, y «β fijo frente a
  recalibrado» (`ComparacionBeta.tsx`: dos `POST /backtest` de la validación, H19).
- **Compartido:** `api/endpoints.ts` (`rankingUniverso`, `reproducirRanking`,
  `universoSintetico`, `exportarRanking`, `avanceVentanas`, `exportarAvance`,
  `rejillaUmbrales`, `actualizarUmbralesEstudio`; ninguna admite `include_test`),
  `api/trabajos.ts` (resultados por `kind`), el store (`fdr_family` y `selection_record` en
  el estado del par, `threshold_tuning` junto a la estrategia y `restaurarUmbrales()`, H33),
  `lib/duracion.ts` (`estimarDuracionRanking`, confirmación por encima de 120 s),
  `lib/ejecutable.ts` (`esNoEjecutable`, las mismas reglas que el backend), los componentes
  `ErrorReservado` y `ParEnLineas`, y `window.__lab.universo(n)` en `dev/herramientas.ts`
  para las pruebas de navegador.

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
