# Convenciones del frontend

Guía para mantener y ampliar las pestañas del Laboratorio de Reversión a la Media.
Léela entera antes de empezar: junto con tu parte de `docs/ESPECIFICACION.md`, es todo
lo que necesitas. La fase 3 está terminada: la base (proyecto, dependencias, estado
global, cliente de la API, componentes, formato y gráficos), las 9 pestañas, el flujo
completo de extremo a extremo sin internet y la imagen Docker (nginx) están hechos y
probados. **No cambies la base por tu cuenta**: si te falta algo, pídelo (sección 14).

Índice:

1. [Reglas de la especificación que la interfaz debe cumplir](#1-reglas-de-la-especificación-que-la-interfaz-debe-cumplir)
2. [Qué puede tocar cada agente](#2-qué-puede-tocar-cada-agente)
3. [Arrancar, probar y verificar](#3-arrancar-probar-y-verificar)
4. [Cómo es una pestaña](#4-cómo-es-una-pestaña)
5. [Estado global (store)](#5-estado-global-store)
6. [API: cliente, errores, trabajos y descargas](#6-api-cliente-errores-trabajos-y-descargas)
7. [Formato de números y fechas](#7-formato-de-números-y-fechas)
8. [Gráficos](#8-gráficos)
9. [Componentes compartidos](#9-componentes-compartidos)
10. [Textos, estilo y colores](#10-textos-estilo-y-colores)
11. [Accesibilidad](#11-accesibilidad)
12. [Pruebas](#12-pruebas)
13. [Lo que NO se hace](#13-lo-que-no-se-hace)
14. [Si necesitas cambiar algo compartido](#14-si-necesitas-cambiar-algo-compartido)

---

## 1. Reglas de la especificación que la interfaz debe cumplir

Son obligatorias en todas las pestañas. Revísalas antes de dar tu pestaña por terminada.

| Regla                                                                                              | Cómo se cumple aquí                                                                                                                                                                         |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Toda la interfaz en **español neutro** (textos, ayudas, errores, nombres de archivo visibles).     | Los mensajes de error de la API ya vienen en español: muéstralos tal cual con `MensajeError`.                                                                                               |
| **Intuición primero, fórmula después, ejemplo numérico** cuando ayude.                             | `Seccion descripcion=…` (intuición) → `Formula` (KaTeX) → un ejemplo con `formatNumber`.                                                                                                    |
| Aviso educativo en **todas** las pestañas, texto exacto.                                           | Lo pone la App (`AvisoEducativo`) encima de las pestañas. **No lo repitas** dentro de tu pestaña.                                                                                           |
| Nunca sugerir que un par «funciona» sin evidencia; el valor está en mostrar cuándo **no** aplica.  | Sin «funciona», «rentable», «oportunidad», «ganador», «recomendado». Muestra siempre el estado y las razones de descarte.                                                                   |
| **Exactamente 5 estados** del par, con su texto exacto.                                            | Usa `EstadoPar` y `ESTADOS_PAR` (`@/lib/estados`). Nunca inventes otro estado ni otro texto.                                                                                                |
| Datos **SINTÉTICOS**: etiqueta permanente y estilo distinto; nunca presentarlos como históricos.   | La App pone la banda y el estilo cuando el par es sintético. Tú: `EtiquetaSintetico` junto a resultados, tablas y exportaciones de datos sintéticos; `Grafico` añade la marca de agua solo. |
| No rellenar días sin negociación ni interpolar.                                                    | Dibuja las fechas que da la API, tal cual (`trazaLinea` usa `connectgaps: false`). No generes fechas.                                                                                       |
| No usar información futura; no optimizar con el periodo de prueba.                                 | La interfaz **nunca** envía `include_test: true` (el cliente lo impide, ver 6.3). La prueba solo se ve en un **estudio** (`ejecutarPruebaEstudio`), con confirmación previa.                |
| Si el OU **no es válido**: no mostrar vida media, λ, μ, σ_eq ni bandas.                            | Comprueba siempre con `esOUValido(ou)` / `selectOUValido` antes de mostrarlos (ver 6.5).                                                                                                    |
| μ es la «**referencia estadística del modelo**», nunca «valor justo».                              | Úsalo así en textos, leyendas y anotaciones.                                                                                                                                                |
| No sustituir en silencio un índice por un proxy ejecutable.                                        | El proxy lo elige el usuario explícitamente (`cargarSerie('execA', …)`); muestra el sugerido como sugerencia (`FichaSerie` ya lo hace).                                                     |
| Sin lenguaje promocional.                                                                          | Tono sobrio y descriptivo.                                                                                                                                                                  |
| No exponer claves al navegador.                                                                    | La interfaz no maneja claves: todo pasa por la API (`/api`).                                                                                                                                |
| Números con **agrupación forzada** (10.000 · 4.214 · 0,05); fechas **ISO** (AAAA-MM-DD) en tablas. | Usa siempre `@/lib/format` (sección 7). Nunca `toFixed`, `toLocaleString` ni `Intl` a mano.                                                                                                 |
| Plotly con `separators: ',.'`.                                                                     | `Grafico` y `layoutBase` ya lo ponen (sección 8).                                                                                                                                           |
| Funciona **sin internet**: nada de CDN, Google Fonts ni recursos externos.                         | Todo está empaquetado (Plotly, KaTeX y sus fuentes, Tailwind). No añadas `<link>`, `<script>` ni `fetch` a otros orígenes.                                                                  |
| Cada métrica con un tooltip de una línea (sección 10 de la especificación).                        | `Dato ayuda=…` o `InfoTooltip`, con el texto de `glosario.metric_help` (`selectAyudaMetrica`).                                                                                              |
| Con menos de 10 operaciones: «muestra insuficiente para conclusiones estadísticas».                | Muestra el aviso que da la API (`warnings`) o ese texto exacto.                                                                                                                             |

---

## 2. Qué puede tocar cada agente

```
frontend/
├── CONVENCIONES.md          ← este documento (compartido, no se toca)
├── package.json, package-lock.json, vite.config.ts, tsconfig*.json,
│   eslint.config.js, .prettierrc.json, playwright.config.ts, index.html
│                            ← compartidos: NO se tocan (no instales dependencias)
├── Dockerfile, .dockerignore, nginx/   ← imagen de producción (nginx en :8080; ver 3.5)
├── e2e/
│   ├── flujo-completo.e2e.ts ← flujo de las 9 pestañas sin internet (criterio de la fase 3)
│   ├── humo.e2e.ts          ← prueba de humo de la base (compartida)
│   └── utilidades.ts        ← utilidades de Playwright (compartidas)
├── scripts/
│   ├── tipos-api.mjs        ← genera src/api/schema.d.ts (compartido)
│   ├── dev.mjs              ← `make dev`: API con recarga + Vite a la vez
│   ├── e2e.mjs              ← `make e2e`: compila, arranca API + vista previa y Playwright
│   └── procesos.mjs         ← arrancar, esperar y parar procesos (Linux, macOS, Windows)
└── src/
    ├── main.tsx, App.tsx, App.test.tsx, index.css   ← compartidos
    ├── app/                 ← estructura: cabecera, pestañas, panel lateral (compartido)
    ├── api/                 ← cliente tipado, errores, trabajos, descargas (compartido)
    ├── store/               ← estado global Zustand (compartido)
    ├── lib/                 ← formato, estados, Plotly, pestañas (compartido)
    ├── components/          ← componentes comunes (compartido)
    ├── dev/herramientas.ts  ← window.__lab, solo en desarrollo (compartido)
    ├── test/setup.ts        ← configuración de Vitest (compartido)
    └── tabs/
        ├── Universo/        ← 1. Universo y datos
        ├── Correlaciones/   ← 2. Correlaciones
        ├── Cointegracion/   ← 3. Cointegración y ranking
        ├── SpreadOU/        ← 4. Spread y modelo OU
        ├── Estrategia/      ← 5. Estrategia
        ├── Backtest/        ← 6. Backtest y riesgo
        ├── Simulacion/      ← 7. Simulación sintética
        ├── Exportacion/     ← 8. Exportación
        └── Aprende/         ← 9. Aprende
```

- Cada agente escribe **solo** dentro de las carpetas `src/tabs/<Carpeta>/` de las
  pestañas que tiene asignadas. Dentro de ellas, organiza como quieras: subcomponentes,
  hooks, utilidades, pruebas (`*.test.tsx`) y pruebas de navegador (`*.e2e.ts`).
- `src/tabs/<Carpeta>/index.tsx` debe seguir existiendo y **exportar por defecto** el
  componente de la pestaña (la App lo carga con `React.lazy`).
- No importes nada de la carpeta de **otra** pestaña. Lo que dos pestañas necesitan en
  común se comparte a través del store o se pide como componente compartido (sección 14).
- No instales dependencias: todas las necesarias ya están (React 19, Zustand 5,
  plotly.js-dist-min, KaTeX, openapi-fetch, Testing Library, Playwright).
- No hagas `git commit`, `push`, `stash`, `checkout` ni `reset`.

---

## 3. Arrancar, probar y verificar

### 3.1 Comandos (desde `frontend/`)

| Comando                                   | Qué hace                                                                                                                              |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev -- --port <P>`               | Servidor de desarrollo de Vite en `http://localhost:<P>` con proxy `/api` → `MRLAB_API_TARGET` (por defecto `http://127.0.0.1:8000`). |
| `npm run typecheck`                       | TypeScript estricto (`tsc --noEmit`) de la app y de los archivos de configuración y e2e.                                              |
| `npm run lint`                            | ESLint (typescript-eslint con tipos, reglas de hooks de React) con 0 avisos.                                                          |
| `npm test`                                | Vitest (`src/**/*.test.{ts,tsx}`), entorno jsdom.                                                                                     |
| `npm run build`                           | typecheck + compilación de producción en `dist/`.                                                                                     |
| `npm run format` / `npm run format:check` | Prettier (comillas simples, 100 columnas).                                                                                            |
| `npm run check:types`                     | Comprueba que `src/api/schema.d.ts` coincide con `../backend/openapi.json`.                                                           |
| `npm run gen:types`                       | Regenera `src/api/schema.d.ts` (**no** lo ejecutes tú: es compartido; ver 14).                                                        |
| `npx playwright test <ruta>`              | Pruebas de navegador contra un servidor ya arrancado (ver 3.4).                                                                       |
| `node scripts/e2e.mjs [--todas]`          | `make e2e` / `make e2e-todo`: arranca API + `vite preview` (y Vite con `--todas`) con una carpeta de datos temporal (ver 3.4).        |
| `node scripts/dev.mjs`                    | `make dev`: API (`uvicorn --reload`) + Vite a la vez en primer plano; Ctrl+C para ambos (también en PowerShell).                      |

Antes de entregar, en verde: `npm run typecheck`, `npm run lint`, `npm test`,
`npm run build` y `npx prettier --check src/tabs/<Carpeta>`.

### 3.2 Servidores con tus propios puertos y datos

Varios agentes trabajan a la vez: usa **tus** puertos y **tu** carpeta de datos.

```bash
# API (en segundo plano), con su propia carpeta de datos:
cd backend && MRLAB_DATA_DIR=<tu carpeta> MRLAB_CORS_ORIGINS=http://localhost:<P_VITE> \
  python -m uvicorn mrlab.api.main:app --host 127.0.0.1 --port <P_API>

# Vite (en segundo plano), apuntando a esa API:
cd frontend && MRLAB_API_TARGET=http://127.0.0.1:<P_API> npm run dev -- --port <P_VITE> --strictPort

# Espera a que respondan con un bucle (no con un sleep fijo):
until curl -sf http://localhost:<P_VITE>/api/health >/dev/null; do sleep 0.5; done
```

- Abre siempre la app en `http://localhost:<P_VITE>`: el proxy reenvía `/api` sin
  cambiar la cabecera Host, y la API acepta la petición como de mismo origen.
- Sin internet solo funcionan los datos **SINTÉTICOS** y los CSV: úsalos en las pruebas.
  Nunca dependas de Yahoo en una prueba.
- Mata tus servidores al terminar.

### 3.3 Preparar el estado sin pasar por la pestaña Universo: `window.__lab`

Solo con `npm run dev` existe `window.__lab` (en producción no):

```js
await window.__lab.demo(); // par SINTÉTICO cointegrado (semilla 7) + análisis + backtest
await window.__lab.demo('correlado_no_cointegrado', 7); // un par que se descarta
await window.__lab.demo('cointegrado', 11, { backtest: false });
window.__lab.estado().analisis; // leer el store
await window.__lab.store.getState().setEstrategia({ entry_z: 2.5 });
await window.__lab.api.salud(); // llamar a la API
```

`demo(escenario, semilla, { backtest })` devuelve `{ estado, estrategiaPermitida, backtest }`
y lanza un `Error` («CODIGO: mensaje») si algo falla. Escenarios: `cointegrado`,
`cointegrado_baja_correlacion`, `correlado_no_cointegrado`, `independientes`.

**No añadas botones de prueba a la interfaz**: usa `window.__lab`.

### 3.4 Pruebas de navegador (Playwright)

```bash
E2E_BASE_URL=http://localhost:<P_VITE> E2E_SALIDA=<tu carpeta temporal>/pw \
E2E_CAPTURAS=<tu carpeta temporal>/capturas npx playwright test src/tabs/<Carpeta>
```

Pon tus pruebas en `src/tabs/<Carpeta>/<nombre>.e2e.ts` y usa `e2e/utilidades.ts`:

```ts
import { expect, test } from '@playwright/test';

import { abrirPestana, prepararDemo, vigilarPagina } from '../../../e2e/utilidades';

test('la pestaña muestra el spread de un par sintético', async ({ page, baseURL }) => {
  const v = vigilarPagina(page, baseURL!); // errores de consola y peticiones externas
  await abrirPestana(page, 'spread-ou');
  const r = await prepararDemo(page, 'cointegrado', 7);
  expect(r.estado).toBe('evidencia');
  await expect(page.getByRole('tabpanel')).toContainText('Spread');
  // Capturas a 1280 px (por defecto) y a 768 px, con deviceScaleFactor 1:
  if (process.env.E2E_CAPTURAS)
    await page.screenshot({ path: `${process.env.E2E_CAPTURAS}/spread-1280.png`, fullPage: true });
  await page.setViewportSize({ width: 768, height: 1000 });
  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});
```

La configuración (`playwright.config.ts`) no arranca servidores, usa Chromium a
1280×800 con `deviceScaleFactor: 1`, `locale: 'es-ES'` y zona horaria UTC. Las
pruebas `*.e2e.ts` no las ejecuta `npm test`.

**Flujo completo** (`e2e/flujo-completo.e2e.ts`, criterio de terminado de la fase 3): lo
ejecuta `make e2e` (o `node scripts/e2e.mjs`), que compila la interfaz, arranca la API con
una carpeta de datos temporal y nueva y `vite preview` (la compilación de producción: **sin**
`window.__lab`), y bloquea en el navegador cualquier host que no sea local. Recorre las 9
pestañas **haciendo clic como un alumno** con un par SINTÉTICO cointegrado (aviso educativo
y etiqueta SINTÉTICO en cada pestaña, ZIP e informe HTML descargados, ninguna petición
con `include_test: true`, ningún error de consola) y después un par «independientes»
(«¿Por qué se descartó este par?» sin vida media ni bandas). `make e2e-todo` ejecuta además
todas las pruebas de navegador de las pestañas contra Vite (desarrollo). El mismo flujo
sirve contra la imagen Docker: `E2E_BASE_URL=http://localhost:8080 npx playwright test
e2e/flujo-completo.e2e.ts`. `vite preview` envía la misma Content-Security-Policy que nginx
(`CSP_APLICACION` en `vite.config.ts`, G104): el flujo completo la ejerce, informe en `blob:`
incluido. `scripts/e2e.mjs` arranca Vite con `--bypass-lock` (G100), así que funciona aunque
tengas `make dev` o `npm run preview` abiertos en otros puertos; los errores de Vite se
muestran siempre. `make dev` avisa y sale si el puerto de la API ya responde (otra API, p.
ej. la de Docker) y termina en cuanto la API o Vite se paran.

### 3.5 Producción: Docker y nginx

`frontend/Dockerfile` compila con `node:22.23.5-bookworm-slim` (`npm ci` + `npm run build`)
y sirve `dist/` con `nginxinc/nginx-unprivileged:1.29.8-alpine` (usuario 101, puerto
**8080**, `HEALTHCHECK` a `/healthz`). `nginx/default.conf.template` se completa al
arrancar con `envsubst` (solo variables `MRLAB_*`):

- `/api/`, `/docs`, `/redoc`, `/openapi.json` y `/static/swagger-ui/` → la API
  (`MRLAB_API_UPSTREAM`, por defecto `http://backend:8000`), con la cabecera **Host sin
  cambios** (`$http_host`, con el puerto): la API valida el nombre (`MRLAB_ALLOWED_HOSTS`) y
  acepta la petición como de mismo origen, igual que el proxy de Vite en desarrollo.
- `/assets/` (nombres con hash): `Cache-Control: public, max-age=31536000, immutable`.
  `index.html` y cualquier otra ruta: `no-cache` (con vuelta a `index.html`).
- Límite de cuerpo = `MRLAB_MAX_UPLOAD_MB` + 1 MB (`nginx/05-mrlab.envsh`): quien rechaza un
  CSV demasiado grande es la API, con su mensaje. Los errores del propio nginx (API apagada,
  respuesta que tarda más de 300 s, cuerpo enorme) salen como JSON de la API en español
  (`API_NO_DISPONIBLE` con 502/503, `API_TIEMPO_AGOTADO` con 504 por `proxy_read_timeout`,
  decisión H54, y `ARCHIVO_DEMASIADO_GRANDE`), que el cliente ya sabe mostrar.
- El nombre de la API se resuelve en **cada petición** (`proxy_pass $mrlab_api` con
  `resolver ${MRLAB_NGINX_RESOLVER}`, el DNS del contenedor: 127.0.0.11 en docker compose;
  G105): recrear solo el backend o arrancar el frontend con el backend parado ya no deja
  nginx con una IP vieja ni en bucle de reinicios. Ese DNS no lee `/etc/hosts`: si el nombre
  está ahí (`extra_hosts`, `--add-host`, `localhost`), `05-mrlab.envsh` lo sustituye al
  arrancar por su IP (G111).
- Cabeceras de seguridad comunes en `nginx/seguridad.conf`. La **Content-Security-Policy**
  de la aplicación va solo en `location /` (G104): orígenes restringidos a este servidor
  (`default-src`/`connect-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`…) con
  `'unsafe-inline'` en scripts y estilos, porque el informe HTML se abre desde un `blob:`,
  hereda la política y lleva scripts en línea (además de su propia CSP). `/api` y `/docs`
  llevan la suya desde la API. Si la cambias, cambia también `CSP_APLICACION` en
  `vite.config.ts` (una prueba del backend comprueba que coinciden).

---

## 4. Cómo es una pestaña

### 4.1 Plantilla mínima

```tsx
// src/tabs/SpreadOU/index.tsx
import { EstadoVacio, MensajeError, Seccion, Tarjeta } from '@/components';
import { selectAnalisisPar, useLab, useOperacion } from '@/store';

export default function SpreadOU() {
  const analisis = useLab(selectAnalisisPar);
  const analizar = useLab((s) => s.analizar);
  const { cargando, error } = useOperacion('analizar');

  if (!analisis) {
    return (
      <EstadoVacio titulo="Todavía no hay un análisis del par" pestana="universo">
        Elige o genera un par y analízalo para ver aquí su spread.
      </EstadoVacio>
    );
  }
  return (
    <>
      <MensajeError error={error} onReintentar={() => void analizar()} />
      <Seccion titulo="El spread" descripcion="Intuición primero…">
        <Tarjeta titulo="Parámetros del OU">…</Tarjeta>
      </Seccion>
    </>
  );
}
```

### 4.2 Lo que ya hace la App (no lo repitas)

- **Título de la pestaña**: la App pone un `<h2>` con «4. Spread y modelo OU» encima de
  tu componente. Tu pestaña empieza directamente con su contenido. Jerarquía de títulos:
  `Seccion` usa `<h3>`, `Tarjeta` usa `<h4>`, `FichaSerie` usa `<h4>`.
- **Aviso educativo**, **cabecera** (par, estado, SINTÉTICO, estado de la API),
  **banda SINTÉTICO** y estilo rayado violeta del área de trabajo.
- **Panel lateral «¿Por qué se descartó este par?»** (`PanelDescarte`) cuando hay un
  análisis, plegable. Puedes reutilizar `PanelDescarte` dentro de tu pestaña (p. ej. para
  una fila de una comparación), pero no dupliques el del lateral.
- **Carga inicial**: `iniciar()` (salud, glosario, proveedores, ejemplos y proxies).
- **Montaje**: tu pestaña se monta la primera vez que se abre y **queda montada (oculta)**
  al cambiar de pestaña: conserva su estado local y sus trabajos en curso. Si dibujas
  algo que dependa del tamaño, `Grafico` ya se redimensiona al volver a mostrarse. Su
  contenido está memorizado (G97): cambiar de pestaña **no** la vuelve a renderizar; se
  actualiza cuando cambia lo que lee del store. No leas el hash ni nada fuera del store
  esperando que el cambio de pestaña te re-renderice.
- **Límite de errores** (G102, G110, G114, G120): si tu pestaña lanza una excepción al
  renderizar, la App muestra «Algo falló al mostrar «…»» con «Volver a intentarlo» en su
  lugar; la cabecera, el aviso educativo y las demás pestañas siguen funcionando. La
  cabecera y el panel lateral tienen su propio límite, cuyo «Volver a intentarlo» borra el
  análisis y el backtest (`descartarAnalisis`), y el de toda la App (último recurso) vacía
  el estado del laboratorio al reintentar. El mensaje describe el fallo en español («Qué
  falló: …»); el mensaje del navegador, en inglés, queda plegado como detalle técnico. Tras
  reintentar, si el foco se perdió, pasa a `#contenido`. No es una forma de manejar errores esperados: los de la API van
  con `MensajeError`, y el store ya rechaza una respuesta con una forma inesperada
  (`RESPUESTA_INESPERADA`, ver 6.4).
- **Navegación**: hash en la URL (`#universo`, `#correlaciones`, `#cointegracion`,
  `#spread-ou`, `#estrategia`, `#backtest`, `#simulacion`, `#exportacion`, `#aprende`),
  teclado (← → Inicio Fin) y recarga. Para llevar al usuario a otra pestaña:
  `irAPestana('universo')` (`@/lib/pestanas`) o `EstadoVacio pestana="universo"`.

### 4.3 Diseño

- Sobrio, modo claro, legible a **1280 px** y a **768 px** (sin desplazamiento
  horizontal de la página; las tablas anchas se desplazan dentro de su caja).
- Usa rejillas de Tailwind que se apilan: `grid gap-4 lg:grid-cols-2`, `ListaDatos`.
- Espaciado entre bloques: la App ya separa los hijos del panel con `space-y-6`.

---

## 5. Estado global (store)

Un único store de Zustand (`@/store`) con el par, sus series, la configuración en
edición, el último análisis y backtest, y los estudios. Cada pestaña lee de aquí y
dispara acciones; **no guardes copias** de estos datos en estado local.

### 5.1 Leer

```tsx
import { useLab, useOperacion, useConfigEfectiva, useShallow, selectOUValido } from '@/store';

const analisis = useLab((s) => s.analisis); // un valor
const ou = useLab(selectOUValido); // un selector ya hecho
const { a, b } = useLab(useShallow((s) => ({ a: s.series.a, b: s.series.b }))); // varios
const { cargando, error } = useOperacion('backtest'); // carga y error de una operación
const { analysis, strategy, costs } = useConfigEfectiva(); // valores efectivos (defecto + cambios)
```

- Un selector que devuelve un **objeto nuevo** necesita `useShallow` (si no, bucle de
  renderizado). Los selectores de `@/store` devuelven valores existentes o primitivos.
- Fuera de React (manejadores, pruebas): `labStore.getState().analizar()`.

### 5.2 Estado (`EstadoLab`)

| Campo                                                     | Contenido                                                                                                                                                                                                          |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `salud`, `glosario`, `proveedores`, `ejemplos`, `proxies` | Respuestas de `/health`, `/glossary`, `/providers`, `/examples`, `/proxies` (los carga la App).                                                                                                                    |
| `par`                                                     | `{ a, b, execA, execB }`: `SeriesRefIn` o null. Tras cargar, cada referencia queda **fijada a su `snapshot_id`** y su rango.                                                                                       |
| `series`                                                  | `{ a, b, execA, execB }`: `SeriesMetaOut` (ficha de la sección 2.2) o null.                                                                                                                                        |
| `avisosCarga`, `erroresCarga`                             | Avisos en español y símbolos que fallaron en las cargas de las series que siguen en el par (G118): cada carga los liga a sus huecos y se van al sustituirlos.                                                      |
| `sintetico`                                               | Último par SINTÉTICO generado (`SyntheticOut`: escenario, parámetros, nota).                                                                                                                                       |
| `validacion`                                              | Último `ValidationOut` del par.                                                                                                                                                                                    |
| `config`                                                  | `{ analysis, strategy, costs }`: **solo los cambios** del usuario (parciales). La API completa los valores por defecto.                                                                                            |
| `analisis`                                                | Último `AnalysisOut` (con `analisis.analysis`: `PairAnalysisOut`, y `analisis.config`: la configuración **FIJADA**).                                                                                               |
| `analisisDesactualizado`                                  | true si la estrategia o los costes cambiaron después del análisis.                                                                                                                                                 |
| `configFijada`                                            | `RunConfig` fijado (instantáneas, fechas de corte, semillas, hash) que corresponde a los parámetros actuales: el del último análisis o backtest vigente; null si cambió algo. Es lo que se exporta y se reproduce. |
| `backtest`                                                | Último `BacktestOut` (formación y validación; nunca la prueba).                                                                                                                                                    |
| `estudios`, `estudioActivo`, `pruebaEstudio`              | Lista de estudios, estudio abierto (`StudyOut`) y resultado de su prueba (`StudyTestOut`).                                                                                                                         |
| `operaciones`                                             | `Record<Operacion, { cargando, error }>`; `Operacion` = `salud`, `glosario`, `catalogos`, `cargar`, `sintetico`, `csv`, `validar`, `analizar`, `backtest`, `estudios`, `estudio`, `prueba`.                        |
| `ui.panelDescarteAbierto`                                 | Panel lateral desplegado o plegado.                                                                                                                                                                                |

### 5.3 Acciones

Todas las acciones asíncronas devuelven el resultado o `null` si fallaron o se
cancelaron. El error (ya en español, `ApiError`) queda en `operaciones[op].error`: muéstralo
con `<MensajeError error={error} />`. Una acción cancela la anterior de la misma operación.

| Acción                                                            | Qué hace                                                                                                                                                                                         |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `iniciar()`                                                       | Salud, glosario y catálogos (lo hace la App).                                                                                                                                                    |
| `cargarPar({ provider, symbolA, symbolB, start, end, refresh? })` | `POST /api/data/load` de A y B; fija el par (op. `cargar`).                                                                                                                                      |
| `cargarSerie(clave, { provider, symbol, start, end, refresh? })`  | Carga una serie en `a`, `b`, `execA` o `execB` (p. ej. el proxy ejecutable elegido). Comparte la operación `cargar` con `cargarPar`.                                                             |
| `generarSintetico(SyntheticRequest)`                              | `POST /api/data/synthetic`; fija el par SINTÉTICO (op. `sintetico`).                                                                                                                             |
| `subirCsv(clave, CamposCsv)`                                      | `POST /api/data/csv` y coloca la serie en `clave` (op. `csv`).                                                                                                                                   |
| `usarSerie(clave, meta)` / `quitarSerie(clave)`                   | Usa unos metadatos ya conocidos (p. ej. de la caché) o vacía una posición. Cambiar A o B por otro activo, o quitarla, quita su ejecutable y lo avisa (G117).                                     |
| `intercambiarPiernas()` / `limpiarPar()`                          | Intercambia A↔B (con sus ejecutables) / vacía el par.                                                                                                                                            |
| `validar()`                                                       | `POST /api/data/validate` del par actual (op. `validar`).                                                                                                                                        |
| `setAnalisis(cambios)`                                            | Cambia parámetros del análisis. Una clave con `undefined` vuelve al valor por defecto.                                                                                                           |
| `setEstrategia(cambios)` / `setCostes(cambios)`                   | Igual para la estrategia y los costes.                                                                                                                                                           |
| `restablecerConfig(seccion?)`                                     | Vuelve a los valores por defecto (`'analysis'`, `'strategy'`, `'costs'` o todo).                                                                                                                 |
| `aplicarRunConfig(config)`                                        | Carga un `run_config.json` (par, parámetros y metadatos de series). Nunca arrastra `include_test`.                                                                                               |
| `runConfigActual()`                                               | `RunConfigIn` para la API con el estado actual (`include_test: false` siempre). Lanza `ApiError` `FALTAN_DATOS` si falta una pierna.                                                             |
| `analizar()`                                                      | `POST /api/pairs/analyze` (op. `analizar`).                                                                                                                                                      |
| `ejecutarBacktest()`                                              | `POST /api/backtest` (op. `backtest`).                                                                                                                                                           |
| `cargarEstudios()` / `abrirEstudio(id)` / `cerrarEstudio()`       | Lista y abre estudios (op. `estudios` / `estudio`).                                                                                                                                              |
| `crearEstudio(nombre?)`                                           | `POST /api/studies` con la configuración actual: congela instantáneas y división (op. `estudio`).                                                                                                |
| `actualizarEstudio(StudyUpdate)`                                  | `PUT /api/studies/{id}/config` del estudio abierto (puede contaminar la prueba: avísalo).                                                                                                        |
| `ejecutarPruebaEstudio()`                                         | `POST /api/studies/{id}/test`: **única vía para ver el periodo de prueba**. Pide confirmación al usuario ANTES (la prueba se mira una vez; volver a ajustar después la contamina). Op. `prueba`. |
| `eliminarEstudio(id)`                                             | `DELETE /api/studies/{id}` (op. `estudios`).                                                                                                                                                     |
| `limpiarError(op)`                                                | Borra el error de una operación (p. ej. al cerrar el mensaje).                                                                                                                                   |
| `cancelarOperacion(op)`                                           | Cancela la petición en curso de una operación (p. ej. «Cancelar la carga» de Yahoo); no deja error ni cambia el par.                                                                             |
| `alternarPanelDescarte(abierto?)`                                 | Pliega o despliega el panel lateral.                                                                                                                                                             |
| `reiniciar()`                                                     | Vuelve al estado inicial (conserva salud, glosario y catálogos).                                                                                                                                 |

### 5.4 Invalidación (resultados que dejan de valer)

| Cambio                                                                                      | Se borra                                                                   | Además                                                                                                                                                                                            |
| ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| El par (cargar, generar, CSV, usar/quitar serie, intercambiar, limpiar, aplicar run_config) | validación, análisis, `configFijada`, backtest, estudio activo y su prueba | Se cancelan las peticiones en curso de esas operaciones.                                                                                                                                          |
| `setAnalisis` / `restablecerConfig('analysis')`                                             | validación, análisis, `configFijada`, backtest                             | Se cancelan validar, analizar y backtest.                                                                                                                                                         |
| `setEstrategia` / `setCostes`                                                               | backtest, `configFijada`                                                   | El análisis se conserva con `analisisDesactualizado = true` (el estado y la estadística siguen valiendo; las razones que dependen de la simulación, como `COSTES_SUPERAN_BRUTO`, pueden cambiar). |

Una respuesta que llega después de un cambio que la invalida **se descarta**: nunca
verás un resultado de otro par u otra configuración.

- **Cargas del par** (`cargar`, `sintetico`, `csv`; G98 y G109): cada carga sustituye unos
  huecos del par («Cargar solo A» y «Subir un CSV» para B, solo el suyo; cargar dos series
  o generar un par SINTÉTICO, el par entero). Empezar una carga, o cualquier otro cambio
  del par, cancela solo las cargas en curso de los **mismos** huecos, y cada cancelación se
  avisa en `avisosCarga` con la elección que la sustituyó y las series que no se cargaron
  («Se canceló la carga de KO y PEP, que seguía en curso, porque empezó la subida del CSV
  para B. La serie A no se cargó…»; G112).
- **Ejecutable de cada serie** (G117): el ejecutable (proxy) de A o de B pertenece a la serie
  para la que se eligió. Cargar, subir o elegir otra serie A (otro proveedor o símbolo), o
  quitarla, quita `execA` y lo avisa («Se quitó el ejecutable ETFPROXY elegido para IDXA:
  elige uno para OTRAACCION si lo necesitas.»); al empezar esa carga se cancelan también las
  cargas de `execA` en curso. Volver a cargar el mismo activo lo conserva. Si una serie
  ejecutable tiene ejecutable, «Par actual» avisa del riesgo de base igual que con un
  índice.
- **Avisos de cada carga** (G118): `avisosCarga` y `erroresCarga` se guardan por hueco. Un
  cambio que sustituye unos huecos quita solo los avisos de esos huecos; los de las series
  que siguen en el par se conservan aunque otra carga termine después. Intercambiar A y B
  los mueve con su serie; cargar un par entero, generar uno SINTÉTICO, vaciar el par o
  aplicar un `run_config` los reinicia.
- **Forma de las respuestas** (G110): antes de guardar una respuesta, el store comprueba lo
  mínimo que leen el store, la cabecera y el panel lateral (`store/forma.ts`: p. ej. un
  análisis con `config.pair`, uno de los cinco estados y, si vienen, `discard_reasons` e
  `illustrative_reasons` como listas; G114). Si falta, la operación termina con
  `RESPUESTA_INESPERADA` (mensaje en español en `operaciones[op].error`) y no cambia nada.
- **Estado de la API** (G99): si una petición falla por falta de conexión
  (`API_NO_DISPONIBLE`), `operaciones.salud` pasa a error («API no disponible» en la
  cabecera); la siguiente petición que va bien vuelve a comprobar `/api/health`, y la App
  lo comprueba cada `INTERVALO_SALUD_MS` (15 s) mientras dura el error. Al recuperarla se
  repiten las cargas de fondo que fallaron por la conexión (glosario, catálogos, estudios).
  No hace falta que tu pestaña lo gestione.

### 5.5 Selectores (`@/store`)

| Selector                    | Devuelve                                                                                      |
| --------------------------- | --------------------------------------------------------------------------------------------- |
| `selectEsSintetico`         | true si alguna serie o resultado del par es SINTÉTICO.                                        |
| `selectParCompleto`         | true si hay series A y B.                                                                     |
| `selectAnalisisPar`         | `PairAnalysisOut` del último análisis, o null.                                                |
| `selectEstadoPar`           | `PairStatus` del último análisis, o null.                                                     |
| `selectOUValido`            | `OUValidOut` si el OU es válido; null si no (sin él no hay vida media, λ, μ, σ_eq ni bandas). |
| `selectEtiquetaPar`         | «KO / PEP», «^GSPC (opera SPY) / GLD»; '' sin par.                                            |
| `selectMoneda`              | Moneda del par (la de la serie A), o null.                                                    |
| `selectOperacion(op)`       | `{ cargando, error }` (igual que `useOperacion(op)`).                                         |
| `selectAlgoCargando`        | true si alguna operación está en curso.                                                       |
| `selectAyudaMetrica(clave)` | Ayuda de una línea de una métrica (`glosario.metric_help[clave]`), p. ej. `'sharpe'`.         |

### 5.6 Valores por defecto

`DEFECTOS_ANALISIS`, `DEFECTOS_ESTRATEGIA`, `DEFECTOS_COSTES` (`@/store`) son los mismos
que los de la API (una prueba los contrasta con `openapi.json`). Úsalos solo para
**mostrar** el valor efectivo (`useConfigEfectiva()`); al cambiar un valor, llama a
`setEstrategia({ entry_z: 2.5 })` con solo ese campo.

---

## 6. API: cliente, errores, trabajos y descargas

### 6.1 Llamar a la API

Casi siempre basta con las **acciones del store**. Para lo que no está en el store
(correlaciones, simulación OU, comparación, caché, metadatos, exportación…), usa `api`:

```ts
import { api, type CorrelationOut } from '@/api';

const r: CorrelationOut = await api.correlaciones(cuerpo, { signal });
```

Todas las funciones devuelven los datos o **lanzan `ApiError`** (mensaje en español) y
aceptan `{ signal }` para cancelar. Funciones de `api`:

| Función                                                                                                                                           | Endpoint                                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `salud()`, `proveedores()`, `ejemplos()`, `proxies()`, `glosario()`                                                                               | `GET /api/health`, `/providers`, `/examples`, `/proxies`, `/glossary` |
| `buscarActivos(q, provider?)`                                                                                                                     | `GET /api/assets/search`                                              |
| `metadatosActivo(symbol, provider?)`                                                                                                              | `GET /api/assets/metadata` (incluye el proxy SUGERIDO)                |
| `cargarDatos(LoadRequest)`                                                                                                                        | `POST /api/data/load`                                                 |
| `generarSintetico(SyntheticRequest)`                                                                                                              | `POST /api/data/synthetic`                                            |
| `cache({ provider?, symbol? })`                                                                                                                   | `GET /api/data/cache` (instantáneas guardadas)                        |
| `serie(snapshotId, { start?, end? })`                                                                                                             | `GET /api/data/series?snapshot_id=…` (precios sin rellenar fechas)    |
| `validar(ValidateRequest)`                                                                                                                        | `POST /api/data/validate`                                             |
| `subirCsv(CamposCsv)`                                                                                                                             | `POST /api/data/csv` (multipart)                                      |
| `correlaciones(CorrelationRequest)`                                                                                                               | `POST /api/correlations`                                              |
| `analizar(RunConfigIn)`                                                                                                                           | `POST /api/pairs/analyze`                                             |
| `simularOU(SimulateRequest)`                                                                                                                      | `POST /api/ou/simulate`                                               |
| `backtest(RunConfigIn)`                                                                                                                           | `POST /api/backtest`                                                  |
| `compararBacktests(RunConfigIn[])`                                                                                                                | `POST /api/backtest/compare` → `JobAccepted` (ver 6.4)                |
| `trabajos()`, `trabajo(id)`, `cancelarTrabajo(id)`                                                                                                | `GET /api/jobs`, `GET` y `DELETE /api/jobs/{id}`                      |
| `estudios()`, `crearEstudio(config, nombre)`, `estudio(id)`, `actualizarEstudio(id, cambios)`, `ejecutarPruebaEstudio(id)`, `eliminarEstudio(id)` | `/api/studies…`                                                       |
| `exportar(config, excelEs)` → `Descarga`                                                                                                          | `POST /api/export` (ZIP)                                              |
| `exportarEstudio(id, excelEs)` → `Descarga`                                                                                                       | `GET /api/studies/{id}/export` (ZIP)                                  |
| `informe(config)` → `Descarga`                                                                                                                    | `POST /api/report` (informe HTML autocontenido)                       |
| `informeEstudio(id)` → `Descarga`                                                                                                                 | `GET /api/studies/{id}/report`                                        |
| `reproducir(archivo, excelEs)` → `Descarga`                                                                                                       | `POST /api/runs/replay` (el mismo ZIP byte a byte)                    |
| `reproducirJson(archivo)`                                                                                                                         | `POST /api/runs/replay/json`                                          |

Los nombres exactos de rutas y campos están en `src/api/schema.d.ts` (generado de
`backend/openapi.json`) y en `http://localhost:<P_API>/docs`.

### 6.2 Tipos

Cada esquema de la API se importa por su nombre:

```ts
import type { PairAnalysisOut, BacktestOut, RunConfigIn, OUValidOut } from '@/api';
```

Los campos con valor por defecto en la API son **opcionales** en los tipos de entrada
(`RunConfigIn` mínimo: `{ pair: { a, b } }`) y pueden venir `undefined` en los de salida:
compruébalo (`?? valor`). TypeScript está en modo estricto con `noUncheckedIndexedAccess`:
`lista[0]` es `T | undefined`.

### 6.3 La prueba fuera de muestra

`analizar`, `backtest`, `compararBacktests`, `crearEstudio`, `exportar` e `informe`
**rechazan** `include_test: true` con `ApiError` `PRUEBA_SOLO_EN_ESTUDIO` sin llamar a la
API. El periodo de prueba solo se ve con `ejecutarPruebaEstudio` (store) dentro de un
estudio, después de una confirmación explícita del usuario. Si muestras la división de la
muestra, la parte de prueba se ve como **reservada** hasta entonces.

### 6.4 Errores

```ts
import { ApiError, aApiError, apiErrorDesdeCuerpo, esCancelacion } from '@/api';
```

`apiErrorDesdeCuerpo({ code, message, details? }, status?)` convierte un error que llega
dentro de una respuesta correcta (p. ej. un elemento fallido de una comparación) en
`ApiError`, para mostrarlo con `MensajeError`.

`ApiError` tiene `code` (p. ej. `PETICION_INVALIDA`, `API_NO_DISPONIBLE`), `message` (en
español, para mostrar tal cual), `status` (0 si no hubo respuesta), `details` y:

- `campos`: lista `{ campo, motivo, recibido }` de un 422 `PETICION_INVALIDA`.
- `esDeConexion`: la API no respondió («No se pudo conectar con la API del laboratorio…»).
  Un 504 no cuenta como falta de conexión: con o sin cuerpo JSON es `API_TIEMPO_AGOTADO`
  (la API tarda y el cálculo puede seguir en el servidor; H54 y H64).
- `esCancelacion`: se canceló (no es un error: no lo muestres).

`RESPUESTA_INESPERADA`: la API respondió con un contenido que no se pudo leer, o con una
respuesta correcta cuya forma la interfaz no reconoce (otra versión de la API, un proxy);
en ese caso el store no aplica nada (G110).

`MensajeError` ya hace todo esto: `<MensajeError error={e} onReintentar={…} />` (acepta
cualquier valor lanzado y no muestra nada para null o una cancelación).

### 6.5 Trabajos en segundo plano (comparación de pares)

```tsx
import { api, resultadoComparacion, useTrabajo } from '@/api';
import { BarraProgreso, Boton, MensajeError } from '@/components';

const comparacion = useTrabajo();
<Boton
  variante="primario"
  cargando={comparacion.enCurso}
  onClick={() => void comparacion.iniciar((signal) => api.compararBacktests(configs, { signal }))}
>
  Comparar
</Boton>;
{
  comparacion.enCurso && (
    <BarraProgreso valor={comparacion.progreso} texto={comparacion.trabajo?.message} />
  );
}
{
  comparacion.enCurso && <Boton onClick={comparacion.cancelar}>Cancelar</Boton>;
}
<MensajeError error={comparacion.error} />;
const resultado = comparacion.trabajo && resultadoComparacion(comparacion.trabajo); // CompareResult | null
```

`useTrabajo()` devuelve `{ fase, trabajo, error, progreso (0..1), enCurso, iniciar, seguir, cancelar, reiniciar }`.
`seguir(id)` sondea un trabajo que ya existe sin crearlo (p. ej. el ranking en curso tras
recargar la página o el de `details.job_id` de un 400 `RANKING_EN_CURSO`; H57).
Cancelar (o desmontar) también cancela el trabajo en la API. Sin React: `esperarTrabajo(api, id, { signal, alProgresar })`.

### 6.6 OU válido, series y referencias

```ts
import { esOUValido, ouValido, esMetaSintetica, refDesdeMeta } from '@/api';

const ou = analisis.ou;
if (esOUValido(ou)) {
  // aquí, y solo aquí: ou.half_life, λ, μ, σ_eq, bandas
} else {
  // explica por qué no es válido (ou.status: 'b_no_positivo' | 'datos_insuficientes' |
  // 'no_estacionario', ou.message, ou.warnings) y NO muestres esos valores
}
```

### 6.7 Descargas

```ts
import { api, guardarDescarga } from '@/api';

const d = await api.exportar(labStore.getState().runConfigActual(), excelEs);
guardarDescarga(d); // usa el nombre de Content-Disposition (con prefijo SINTETICO_ si aplica)
```

`guardarTexto(texto, nombre, tipo?)` guarda un texto (p. ej. un `run_config.json`).

---

## 7. Formato de números y fechas

**Siempre** con `@/lib/format` (agrupación forzada: también 4 cifras). Todas devuelven
«—» para `null`, `undefined`, `NaN` e `±Infinity`.

| Función                                                     | Ejemplo                                                                                                                                                                           |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `formatNumber(x)`                                           | `10000` → «10.000» · `4214` → «4.214» · `0.05` → «0,05» (hasta 2 decimales sin ceros finales)                                                                                     |
| `formatNumber(x, 2)`                                        | `1234.5` → «1.234,50» (decimales fijos)                                                                                                                                           |
| `formatNumber(x, { decimales: 4, minDecimales: 0 })`        | `0.1` → «0,1» · `0.123456` → «0,1235»                                                                                                                                             |
| `formatNumber(x, { signo: true })`                          | `12.3` → «+12,3» (nunca «-0»)                                                                                                                                                     |
| `formatEntero(x)`                                           | `4214.6` → «4.215»                                                                                                                                                                |
| `formatDecimal(x, d = 2)`                                   | `0.12345` → «0,12»                                                                                                                                                                |
| `formatPorcentaje(frac, d = 1, { signo })`                  | `0.123` → «12,3 %» (recibe una **fracción**)                                                                                                                                      |
| `formatPValue(p, cota?)`                                    | `0.0004` → «< 0,001» · `0.0312` → «0,0312» · cota `'mayor_que'` → «> 0,1000»                                                                                                      |
| `formatPb(x)`                                               | `5` → «5 pb» · `2.5` → «2,5 pb»                                                                                                                                                   |
| `formatMoneda(x, moneda = 'USD', { decimales = 2, signo })` | `10000` → «10.000,00 USD»                                                                                                                                                         |
| `formatMultiplicador(x)`                                    | `1.5` → «1,50×»                                                                                                                                                                   |
| `formatZ(z)`                                                | `2.049` → «+2,05»                                                                                                                                                                 |
| `formatFecha(iso)`                                          | «2010-01-04» (una fecha con hora pasa a su día en UTC)                                                                                                                            |
| `formatFechaHora(iso)`                                      | «2026-10-10 11:30 UTC»                                                                                                                                                            |
| `formatRangoFechas(a, b)`                                   | «2010-01-04 a 2026-10-09»                                                                                                                                                         |
| `formatCobertura(meta)`                                     | «2010-01-04 a 2026-10-09, 4.214 observaciones»                                                                                                                                    |
| `formatObservaciones(n)`                                    | «1 observación» · «4.214 observaciones»                                                                                                                                           |
| `formatConteo(n, singular, plural)`                         | «1 par» · «91 pares»: el recuento con la palabra que concuerda (H76; en el backend, `format_count`)                                                                               |
| `formatDias(n, { unidad, decimales = 1 })`                  | `7.1157` → «7,1 días de negociación» · `1` → «1 día de negociación»                                                                                                               |
| `formatSignificativo(x, cifras = 4)`                        | `1.00349` → «1,0035» · `0.0974131` → «0,09741» · `12345.6789` → «12.345,6789» (parámetros estimados)                                                                              |
| `parseNumero(texto)`                                        | «0,05» y «0.05» → 0.05 · «10.000» → 10000 · «1.500» → 1500 · «0.005» → 0.005 · «10,000» (ambiguo: ¿10 o 10.000?) → null · inválido → null                                         |
| `esNumeroAmbiguo(texto)`                                    | `true` para «10,000» o «1,500» (coma seguida de exactamente tres cifras)                                                                                                          |
| `lecturasAmbiguas(texto)`                                   | Sus dos lecturas y cómo escribirlas sin ambigüedad: «2,125» → 2125 («2.125») o 2,125 («2,1250»). `CampoNumero` solo pide aclararlo si las dos caben en el campo (G94, G108, G113) |

- La vida media y las duraciones van en **días de negociación** (o en «días» con cripto
  7 días: usa la unidad que dé la API, p. ej. `formatDias(v, { unidad: 'día' })`).
- Fechas en tablas: siempre ISO con `formatFecha`.
- Para introducir números usa `CampoNumero` (acepta coma o punto decimal).

---

## 8. Gráficos

### 8.1 `Grafico`

```tsx
import { Grafico } from '@/components';
import { COLORES, lineaHorizontal, franjaHorizontal, sombrearPeriodo, etiquetaLinea, trazaLinea } from '@/lib/plotly';

<Grafico
  titulo="Spread y bandas del OU"
  descripcion="Spread diario con μ (referencia estadística del modelo) y las bandas μ ± 1·σ_eq y μ ± 2·σ_eq."
  datos={[trazaLinea({ x: fechas, y: spread, nombre: 'Spread', color: COLORES.spread })]}
  layout={{
    shapes: [
      franjaHorizontal(mu - 2 * s, mu + 2 * s, COLORES.banda2),
      lineaHorizontal(mu, { color: COLORES.referencia, trazo: 'dash' }),
    ],
    annotations: [etiquetaLinea(mu, 'μ (referencia estadística del modelo)')],
  }}
  alto={360}
  tituloY="Spread (log)"
  tabla={<TablaDatos … />}
/>
```

| Prop                 | Tipo                       | Notas                                                                                                   |
| -------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------- |
| `datos`              | `Data[]`                   | Trazas de Plotly. Vacío → muestra `vacio`.                                                              |
| `descripcion`        | `string`                   | **Obligatoria**: qué muestra el gráfico y su conclusión, para lectores de pantalla.                     |
| `titulo`             | `ReactNode`                | Título visible encima (no uses el título de Plotly).                                                    |
| `layout`             | `Partial<Layout>`          | Se fusiona sobre `layoutBase` (`annotations` y `shapes` se **suman**).                                  |
| `config`             | `Partial<Config>`          | Se fusiona sobre `configBase`.                                                                          |
| `alto`               | `number`                   | Alto en px (por defecto 360). El ancho se adapta al contenedor.                                         |
| `ejeFechas`          | `boolean`                  | Por defecto true (eje X de fechas, hover unificado con fecha ISO). false para histogramas o dispersión. |
| `tituloX`, `tituloY` | `string`                   | Títulos de ejes.                                                                                        |
| `sintetico`          | `boolean`                  | Marca de agua SINTÉTICO. Por defecto, la del par actual.                                                |
| `tabla`              | `ReactNode`                | Tabla equivalente en un desplegable «Ver los datos en una tabla».                                       |
| `vacio`              | `string`                   | Texto si no hay datos.                                                                                  |
| `onClic`             | `(PlotMouseEvent) => void` | Clic en un punto (p. ej. elegir un par en el mapa de calor).                                            |

Ya incluido: `separators: ',.'`, ejes numéricos con agrupación forzada (10.000 y 4.214,
sin «10k»), marcas de fecha ISO (2020-01-02 · 2020-01 · 2020), locale «es» propio, sin
logo ni enlaces, Plotly cargado bajo demanda (empaquetado; sin internet), redimensionado
con el contenedor y limpieza al desmontar. Cada redibujado lleva un `datarevision` nuevo
(sobre una copia del layout), así que un cambio solo de `layout` (rango, formas) también
recalcula los ejes automáticos.

### 8.2 Ayudas de `@/lib/plotly`

| Ayuda                                                               | Uso                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `trazaLinea({ x, y, nombre, color?, ancho?, trazo?, formatoY? })`   | Línea de 2 px sin marcadores ni relleno de huecos; `formatoY` en d3-format (por defecto `',.4~f'`).                                                                                                                                                                                                                                                                      |
| `lineaHorizontal(y, { color?, trazo?, ancho? })`                    | Línea de referencia a lo ancho (μ, umbrales de z, cero).                                                                                                                                                                                                                                                                                                                 |
| `franjaHorizontal(y0, y1, color)`                                   | Banda horizontal (μ ± k·σ_eq).                                                                                                                                                                                                                                                                                                                                           |
| `sombrearPeriodo(x0, x1, color)`                                    | Sombrea un periodo (formación, validación, prueba) con `COLORES.formacion`, `.validacion`, `.prueba`.                                                                                                                                                                                                                                                                    |
| `etiquetaPeriodo(x, texto)` / `etiquetaLinea(y, texto, color?)`     | Anotaciones de texto.                                                                                                                                                                                                                                                                                                                                                    |
| `layoutBase(o)` / `configBase(extra)` / `fusionarLayout(...capas)`  | Lo que usa `Grafico` (por si necesitas componerlo a mano).                                                                                                                                                                                                                                                                                                               |
| `marcaAguaSintetico()`                                              | Anotación SINTÉTICO (ya la pone `Grafico`).                                                                                                                                                                                                                                                                                                                              |
| `configSintetica(Plotly, config)`                                   | Con datos sintéticos, la cámara descarga `SINTETICO_grafico_laboratorio.png` con el rótulo opaco «Datos SINTÉTICOS» (ya lo hace `Grafico`, G95). Usa siempre el mismo botón: dos llamadas dan configuraciones iguales y Plotly no rehace el gráfico.                                                                                                                     |
| `segmentosMuestra(split, desde?, corte?)`                           | Sombreado y etiquetas de formación, validación y prueba (RESERVADA), con el rango del eje X fijado de la primera fecha al final de la prueba (G95). Con `corte` (la prueba pendiente de un estudio que empieza antes; G115), formación y validación llegan solo al último dato y la prueba empieza en la del estudio. Úsalo en vez de componer `sombrearPeriodo` a mano. |
| `ajustarEtiquetasPeriodo(layout, ancho)` / `ANCHO_ETIQUETAS_CORTAS` | Lo aplica `Grafico` con su ancho medido: por debajo de 640 px abrevia las etiquetas de los segmentos («Form.», «Valid.», «Prueba»; el texto completo queda al pasar el cursor) (G95) y, con el eje X fijado, abrevia u oculta la que no cabe en su segmento; las ocultas se nombran bajo el gráfico («Franja sin rótulo por falta de espacio») (G116).                   |
| `LEYENDA_ABAJO`                                                     | Leyenda horizontal bajo el gráfico (`yref: 'container'`), para gráficos con muchas trazas o anotaciones arriba.                                                                                                                                                                                                                                                          |
| `COLORES_SERIES`                                                    | Paleta categórica validada para daltonismo, **orden fijo**: azul, naranja, aguamarina, amarillo, magenta, verde, violeta, rojo.                                                                                                                                                                                                                                          |
| `COLORES`                                                           | `serieA`, `serieB`, `spread`, `capital`, `referencia` (μ), `banda1`, `banda2`, `umbralEntrada`, `umbralSalida`, `umbralStop`, `perdida`, `ganancia`, `formacion`, `validacion`, `prueba`, `sintetico`, `texto`, `rejilla`.                                                                                                                                               |

Para valores en el hover usa `hovertemplate` con d3-format (`%{y:,.2f}`): con
`separators: ',.'` sale «1.234,50».

### 8.3 Reglas de los gráficos

- **Un solo eje Y.** Nunca dos escalas en el mismo gráfico: dos medidas distintas van en
  dos gráficos (o normalizadas a una base común, p. ej. precios normalizados a 100).
- El color sigue a la **entidad** (A siempre `serieA`, B siempre `serieB`), nunca al ranking.
- Con dos o más series, leyenda (ya está arriba a la izquierda). Con una, el título basta.
- Los colores de estado (evidencia, advertencia, bloqueo) no se usan para series.
- Sin bandas, μ ni vida media si el OU no es válido (sección 1).
- La prueba se sombrea como **reservada** y no se dibujan sus datos fuera de un estudio.
- No rellenes huecos ni interpoles: dibuja las fechas tal como llegan.
- Rótulos y valores escritos dentro del gráfico: que se lean a 390 px. Con muchas categorías
  rotula una de cada n (y dilo en la descripción); los valores de barras van con
  `textfont.size` fijo y `uniformtext: { minsize: 10, mode: 'hide' }`, para que Plotly los
  oculte en lugar de encogerlos (H62).

---

## 9. Componentes compartidos

Importa desde `@/components`. Todos aceptan `className`.

| Componente            | Props principales                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Para qué                                                                                                                                                                                                                                                                                                                                                                                    |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Seccion`             | `titulo`, `descripcion?` (intuición), `ayuda?`, `acciones?`, `id?`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Bloque con `<h3>` dentro de la pestaña.                                                                                                                                                                                                                                                                                                                                                     |
| `Tarjeta`             | `titulo?`, `ayuda?`, `acciones?`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Caja blanca con borde y `<h4>`.                                                                                                                                                                                                                                                                                                                                                             |
| `Dato` / `ListaDatos` | `etiqueta`, `valor` (YA formateado), `unidad?`, `ayuda?`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Métricas y parámetros en rejilla (`<dl>`).                                                                                                                                                                                                                                                                                                                                                  |
| `TablaDatos<T>`       | `titulo` (caption, obligatorio), `columnas: { clave, titulo, valor(fila, i), numerica?, ayuda?, className?, ajustarTitulo? }[]`, `filas`, `claveFila(fila, i)`, `maxFilas?`, `vacio?`, `densa?`, `resaltarFila?`, `ocultarTitulo?`                                                                                                                                                                                                                                                                                                                                                                                                        | Tablas accesibles; columnas `numerica` a la derecha con cifras tabulares; botón «Mostrar todas».                                                                                                                                                                                                                                                                                            |
| `Grafico`             | ver 8.1                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Gráficos Plotly.                                                                                                                                                                                                                                                                                                                                                                            |
| `Formula`             | `tex`, `bloque?`, `etiqueta?`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | LaTeX con KaTeX (empaquetado). `bloque` = en su propia línea. Un error de LaTeX no rompe la página.                                                                                                                                                                                                                                                                                         |
| `InfoTooltip`         | `texto`, `etiqueta?` — se abre al pasar el ratón, con el foco del teclado o al tocar; un clic o un toque lo deja fijo hasta otro toque, Escape o un toque fuera (G96)                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `EstadoPar`           | `estado`, `causas?`, `compacto?`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Uno de los 5 estados con icono y texto exactos («Sin analizar» si null); con `causas`, la lista de la API.                                                                                                                                                                                                                                                                                  |
| `PanelDescarte`       | `datos` (`PairAnalysisOut`, `BacktestOut` o `CompareItem`), `desactualizado?`, `titulo?`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Estado, todas las razones de descarte, cuáles bloquean la simulación y si es solo ilustrativa.                                                                                                                                                                                                                                                                                              |
| `BannerIlustrativo`   | `banner?`, `motivos?`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Aviso «El par no superó los filtros: resultado solo ilustrativo.» con los motivos de la API. Obligatorio junto a un backtest con `illustrative_only`.                                                                                                                                                                                                                                       |
| `Aviso`               | `tono` (`info`, `advertencia`, `error`, `exito`, `sintetico`), `titulo?`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Caja de aviso con icono.                                                                                                                                                                                                                                                                                                                                                                    |
| `ListaAvisos`         | `avisos` (strings de la API), `tono?`, `titulo?`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Lista de `warnings`/`notices`; nada si está vacía.                                                                                                                                                                                                                                                                                                                                          |
| `EtiquetaSintetico`   | `tamano?` (`sm`, `md`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Etiqueta «SINTÉTICO» (junto a resultados y tablas de datos sintéticos).                                                                                                                                                                                                                                                                                                                     |
| `BandaSintetico`      | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Banda a todo lo ancho (la pone la App).                                                                                                                                                                                                                                                                                                                                                     |
| `FichaSerie`          | `meta: SeriesMetaOut`, `titulo?`, `ejecutable?`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Ficha de la sección 2.2: nombre, símbolo, ejecutable o proxy sugerido, moneda, tipo de precio, proveedor, cobertura, rango pedido, fecha de descarga (o «No aplica (SINTÉTICO, semilla N)»), origen, fuente, notas e instantánea.                                                                                                                                                           |
| `MensajeError`        | `error` (cualquier valor), `titulo?`, `onReintentar?`, `onCerrar?`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Error en español con campos del 422, código y HTTP. Nada si es null o cancelación.                                                                                                                                                                                                                                                                                                          |
| `Cargando`            | `texto?`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Indicador de carga accesible.                                                                                                                                                                                                                                                                                                                                                               |
| `BarraProgreso`       | `valor` (0..1), `texto?`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Progreso de un trabajo.                                                                                                                                                                                                                                                                                                                                                                     |
| `EstadoVacio`         | `titulo`, `children?`, `pestana?`, `textoAccion?`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Explica qué falta y lleva a la pestaña donde se resuelve.                                                                                                                                                                                                                                                                                                                                   |
| `Boton`               | `variante?` (`primario`, `secundario`, `peligro`, `sutil`), `cargando?`, `tamano?` (`sm`, `md`) + props de `<button>`. Mientras carga usa `aria-disabled` (no `disabled`): ignora los clics pero conserva el foco del teclado (G101)                                                                                                                                                                                                                                                                                                                                                                                                      |
| `CampoNumero`         | `etiqueta`, `valor`, `onCambio(n \| null)`, `min?`, `max?`, `entero?`, `decimales?`, `unidad?`, `ayuda?`, `permitirVacio?`, `deshabilitado?`, `placeholder?`                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Número en formato español; llama a `onCambio` solo al **confirmar** (salir del campo o Enter) y si es válido; errores en español. Entrar y salir sin escribir no cambia nada; «10,000» o «2,125» se usan si solo una lectura cabe en `min`/`max`/`entero`, y si caben las dos pide aclararlo (G108); «25,000» con la lectura de miles fuera de rango es un error de rango, nunca 25 (G113). |
| `CampoTexto`          | `etiqueta`, `valor`, `onCambio`, `ayuda?`, `error?`, `placeholder?`, `maxLength?`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Texto con etiqueta.                                                                                                                                                                                                                                                                                                                                                                         |
| `CampoFecha`          | `etiqueta`, `valor` (AAAA-MM-DD o ''), `onCambio`, `min?`, `max?`, `ayuda?`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Fecha ISO con el selector nativo.                                                                                                                                                                                                                                                                                                                                                           |
| `Selector<T>`         | `etiqueta`, `valor`, `opciones: { valor, etiqueta, deshabilitada? }[]`, `onCambio`, `ayuda?`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Lista desplegable.                                                                                                                                                                                                                                                                                                                                                                          |
| `Casilla`             | `etiqueta`, `marcada`, `onCambio`, `ayuda?`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Casilla de verificación.                                                                                                                                                                                                                                                                                                                                                                    |
| `DialogoConfirmacion` | `titulo`, `children` (consecuencias), `textoConfirmar`, `textoCancelar?`, `peligro?`, `cargando?`, `onConfirmar`, `onCancelar`, `testId?`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Confirmación modal con `<dialog>` nativo (foco atrapado; Escape cancela). Móntalo solo mientras está abierto.                                                                                                                                                                                                                                                                               | Al cerrarse devuelve el foco al control que lo abrió (G101) |
| `IndiceSecciones`     | `entradas: { id, texto }[]`, `etiqueta?`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Índice de botones que llevan a las secciones (`Seccion id=…`) de una pestaña larga (respeta «reducir movimiento»).                                                                                                                                                                                                                                                                          |
| `SelectorArchivo`     | `etiqueta`, `archivo`, `onElegir(archivo \| null)`, `accept?`, `detalle?`, `deshabilitado?`, `invalido?`, `testId?` — selector de archivos en español (sin el «Choose File» del navegador); el único de la interfaz (G93)                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `LimiteError`         | `nombre`, `ambito?` (`pestana`, `zona`, `raiz`), `alReintentar?`, `textoReintento?`, `className?`, `idFoco?`, `children` — si un componente falla al dibujarse, muestra «Algo falló al mostrar…» con «Volver a intentarlo» en vez de dejar la página en blanco. Una zona sin `alReintentar` solo ofrece «Recargar la página» (G114). Describe el fallo en español y pliega el mensaje del navegador; tras reintentar, si el foco se perdió, lo pasa a `idFoco` (`contenido`; G120) o, si vuelve a fallar, al primer botón del nuevo mensaje (G122). La App ya envuelve cada pestaña, la cabecera, el panel lateral y la raíz (G102, G110) |

Otros recursos compartidos:

- `@/lib/estados`: `AVISO_EDUCATIVO`, `ESTADOS_PAR` (`icono`, `texto`, `etiqueta`, `tono`,
  `explicacion`), `ORDEN_ESTADOS`, `CODIGOS_QUE_BLOQUEAN_ESTRATEGIA`, `tituloCausa(code)`, y
  etiquetas en español de los enums: `ETIQUETAS_CLASE_ACTIVO`, `ETIQUETAS_TIPO_PRECIO`,
  `ETIQUETAS_ORIGEN`, `ETIQUETAS_CALENDARIO`, `ETIQUETAS_SEGMENTO`, `ETIQUETAS_LADO`,
  `ETIQUETAS_MOTIVO_SALIDA`, `ETIQUETAS_DIRECCION`, `ETIQUETAS_TIPO_SPREAD`,
  `ETIQUETAS_SEVERIDAD`, `etiquetaProveedor(nombre)`.
- `@/lib/pestanas`: `PESTANAS`, `PestanaId`, `irAPestana(id)`, `nombrePestana(id)`.
- `@/lib/cx`: `cx(...clases)` para unir clases condicionales.
- `@/lib/desplazar`: `desplazarASeccion(id)` (lo usa `IndiceSecciones`).

---

## 10. Textos, estilo y colores

- **Español neutro**, frases cortas, sin jerga innecesaria. Explica cada concepto para
  alguien que sabe operar pero no domina econometría: intuición → fórmula → ejemplo.
- Los textos con números concretos (razones, avisos, causas) **vienen de la API**:
  muéstralos tal cual. Aquí solo pones títulos, explicaciones y ayudas.
- Ayudas de métricas: `glosario.metric_help` (API) con `selectAyudaMetrica('sharpe')`.
  Conceptos: `glosario.concepts` (`correlacion`, `cointegracion`, `aptitud_ou`),
  `glosario.correlation_note` (la correlación nunca prueba la cointegración),
  `glosario.fdr_explanation`, `glosario.execution_convention`, `glosario.dividends_note`,
  `glosario.synthetic_note`.
- Estilos con **Tailwind** y los tokens semánticos de `src/index.css` (nunca colores sueltos):

| Uso                          | Clases                                                                 |
| ---------------------------- | ---------------------------------------------------------------------- |
| Texto / texto secundario     | `text-tinta` / `text-tinta-suave`                                      |
| Fondo de página / superficie | `bg-fondo` / `bg-superficie`                                           |
| Bordes                       | `border-borde` / `border-borde-suave`                                  |
| Acción principal             | `bg-acento`, `text-acento`, `bg-acento-suave`                          |
| Evidencia (✅)               | `text-evidencia`, `bg-evidencia-fondo`, `border-evidencia-borde`       |
| Advertencia (⚠️)             | `text-advertencia`, `bg-advertencia-fondo`, `border-advertencia-borde` |
| Bloqueo / error (⛔)         | `text-bloqueo`, `bg-bloqueo-fondo`, `border-bloqueo-borde`             |
| Información                  | `text-info`, `bg-info-fondo`, `border-info-borde`                      |
| SINTÉTICO (violeta)          | `text-sintetico`, `bg-sintetico-fondo`, `border-sintetico-borde`       |

- El color **nunca va solo**: estados con icono y texto, series con leyenda o etiqueta.
- Números en tablas y datos con `tabular-nums` (ya aplicado en `td`, `th` y `Dato`).
- Sin modo oscuro (fuera del alcance de la fase 3).

---

## 11. Accesibilidad

- Todo se puede usar con el teclado; foco visible (ya global). No quites `outline`.
- Cada control con etiqueta visible (`CampoNumero`, `Selector`… ya la ponen).
- Imágenes y gráficos con texto alternativo (`Grafico descripcion` es obligatoria).
- Tablas con `caption` (`TablaDatos titulo`).
- Texto sobre fondos de color (mapas de calor): 4,5:1 como mínimo contra el fondo
  **efectivo**, con la trama incluida; si ni blanco ni tinta llegan, el valor va sobre una
  pastilla sólida (`colorSharpe` en `Estrategia/rejilla.ts`, H61).
- Tablas anchas: deben caber a 1280 px sin esconder la información importante a la derecha.
  Usa `ajustarTitulo` en las columnas con títulos largos, junta datos relacionados en una
  celda o divide la tabla en dos; las acciones de fila pueden ir fijas a la derecha (H59).
- Mensajes de estado con `role="status"` (`Cargando`) y errores con `role="alert"` (`MensajeError`).
- Diálogos de confirmación (p. ej. ejecutar la prueba, sustituir el par actual, cargar
  un `run_config.json`): usa `DialogoConfirmacion` (un `<dialog>` nativo con
  `showModal()`), nunca `window.confirm`; el texto explica las consecuencias en español.

---

## 12. Pruebas

### 12.1 Vitest (unitarias y de componentes)

- Archivos `src/tabs/<Carpeta>/**/*.test.tsx`, entorno jsdom, globals (`describe`, `it`,
  `expect`, `vi`) y matchers de jest-dom (`toBeInTheDocument`…). Plotly no funciona en
  jsdom: simula `cargarPlotly` como en `src/components/Grafico.test.tsx`.
- Para el estado, crea un store propio con una API falsa (ver `src/store/laboratorio.test.ts`):

```ts
import { crearLabStore } from '@/store';
import type { ApiLab } from '@/api';

const api = { analizar: vi.fn(() => Promise.resolve(analisisDePrueba)) };
const store = crearLabStore(api as unknown as ApiLab);
await store.getState().analizar();
```

- Si tu componente usa el store global (`useLab`), prepara el estado con
  `labStore.setState({...})` y vuelve a `labStore.getState().reiniciar()` en `beforeEach`.
- `src/test/setup.ts` añade a jsdom lo que no trae: `HTMLDialogElement.showModal/close`
  y `Element.scrollIntoView` (solo en entorno jsdom).
- Cuidado: `beforeEach(() => mock.mockClear())` **devuelve** el mock y Vitest lo llama al
  limpiar; escribe `beforeEach(() => { mock.mockClear(); })`.
- Una API con fetch falso, en entorno node: ver `src/api/api.test.ts`
  (`// @vitest-environment node` y `crearApi(crearCliente({ baseUrl: 'http://prueba', fetch }))`).
- Fixtures generados por el backend (no se editan a mano; una prueba del backend falla si no
  están al día): el del ranking (`src/tabs/Cointegracion/fixtures/ranking.json`) se regenera
  con `python backend/scripts/gen_fixture_ranking.py` y los de la rejilla de umbrales
  (`src/tabs/Estrategia/fixtures/rejilla-*.json`, respuestas reales de
  `POST /api/backtest/thresholds` con pares SINTÉTICOS) con
  `python backend/scripts/gen_fixture_rejilla.py`, ambos desde la raíz del repositorio. Con
  `--check` solo comprueban.

### 12.2 Playwright (navegador)

Ver 3.4. Comprueba al menos: tu pestaña sin errores de consola ni peticiones externas
(`vigilarPagina`), el estado vacío, el caso con un par sintético (`prepararDemo`), un par
que se descarta (`'correlado_no_cointegrado'`) y la vista a 768 px. Si cambias un texto,
un rol o un `data-testid` que usa `e2e/flujo-completo.e2e.ts`, actualízalo y ejecuta
`make e2e` (y `make e2e-todo` antes de entregar).

---

## 13. Lo que NO se hace

- Tocar archivos fuera de tu(s) carpeta(s) `src/tabs/<Carpeta>/` o instalar dependencias.
- Repetir el aviso educativo, el título de la pestaña o el panel lateral de descarte.
- Llamar a `fetch` directamente o a otro origen; usar CDN, fuentes o imágenes externas.
- Usar trazas de mapas (`scattergeo`, `choropleth`, `scattermap`, `densitymap`…): Plotly
  pide sus teselas y topologías a servidores externos. Basta con trazas cartesianas
  (`scatter`, `bar`, `heatmap`, `histogram`, `box`); evita también `scattergl` (WebGL), que
  falla en navegadores sin aceleración y en las pruebas.
- Enviar `include_test: true` o mostrar datos del periodo de prueba fuera de un estudio.
- Mostrar vida media, λ, μ, σ_eq o bandas sin `esOUValido`.
- Decir «valor justo», «funciona», «rentable», «oportunidad» o similares.
- Formatear números o fechas a mano (`toFixed`, `toLocaleString`, `Intl`, `Date.toString`).
- Gráficos con dos ejes Y, colores por ranking, o colores de estado para series.
- Rellenar huecos, interpolar o inventar fechas.
- Guardar resultados de la API en estado local de la pestaña cuando ya están en el store.
- `localStorage`/`sessionStorage` para resultados (el estado no se persiste; la
  reproducibilidad va por `run_config.json` y los estudios del servidor).
- Botones de prueba o de depuración en la interfaz (usa `window.__lab`).
- `window.confirm`, `window.alert` o `window.prompt` (usa `DialogoConfirmacion`).
- `console.log` (ESLint lo impide; `console.warn`/`console.error` solo para errores reales).
- Identificadores de modelos de IA en archivos.

---

## 14. Si necesitas cambiar algo compartido

No lo cambies tú. Termina tu pestaña con lo que hay y, en tu entrega, describe la
petición en «shared_requests» con el detalle exacto: archivo, qué añadir o cambiar
(firma y comportamiento) y por qué. Si la API cambia (`backend/openapi.json`), pide que
se regeneren los tipos (`npm run gen:types`); mientras tanto, no edites
`src/api/schema.d.ts`.
