/**
 * Flujo completo SIN INTERNET (criterio de terminado de la fase 3), solo con clics en la
 * interfaz (no usa window.__lab, así que funciona también con el paquete de producción de
 * `vite preview`, con nginx o con `npm run dev`):
 *
 *   Universo → generar un par SINTÉTICO cointegrado → validar → Correlaciones →
 *   Cointegración (estado con sus causas) → Spread y OU → Estrategia → Backtest →
 *   Simulación → Exportación (ZIP y informe HTML con prefijo SINTETICO_) → Aprende
 *
 * y un recorrido corto con un par «independientes» que se descarta: panel «¿Por qué se
 * descartó este par?» y ni vida media ni bandas.
 *
 * Toda petición a un host que no sea localhost/127.0.0.1 se BLOQUEA y se anota: al final la
 * lista debe estar vacía (sin CDN, fuentes ni analítica). Tampoco puede haber errores de
 * consola ni excepciones, y ninguna petición puede pedir el periodo de prueba
 * (`include_test: true`) fuera de un estudio.
 *
 * `make e2e` (scripts/e2e.mjs) arranca la API y `vite preview` y ejecuta este archivo.
 */
import { readFile } from 'node:fs/promises';

import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import { AVISO } from './utilidades';

const HOSTS_LOCALES = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const CAPTURAS = process.env.E2E_CAPTURAS;

interface Registro {
  /** Peticiones a otros hosts (bloqueadas). */
  externas: string[];
  /** Errores de consola y excepciones, de la página y de las ventanas que abra. */
  errores: string[];
  /** Peticiones a la API que pidieron la prueba (no debe haber ninguna). */
  conPrueba: string[];
}

/** Bloquea y anota todo lo que no sea local; vigila consola, excepciones y la prueba. */
async function aislar(context: BrowserContext): Promise<Registro> {
  const r: Registro = { externas: [], errores: [], conPrueba: [] };
  await context.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith('data:') || url.startsWith('blob:')) return route.continue();
    if (HOSTS_LOCALES.has(new URL(url).hostname)) return route.continue();
    r.externas.push(url);
    return route.abort('blockedbyclient');
  });
  const vigilar = (page: Page) => {
    page.on('console', (m) => {
      if (m.type() === 'error') r.errores.push(`${page.url()} · ${m.text()}`);
    });
    page.on('pageerror', (e) => r.errores.push(`${page.url()} · Excepción: ${e.message}`));
    page.on('request', (req) => {
      const cuerpo = req.postData();
      if (req.url().includes('/api/') && cuerpo && /"include_test"\s*:\s*true/.test(cuerpo)) {
        r.conPrueba.push(`${req.method()} ${req.url()}`);
      }
    });
  };
  context.pages().forEach(vigilar);
  context.on('page', vigilar);
  return r;
}

async function irA(page: Page, numero: number, titulo: string): Promise<void> {
  await page.getByRole('tab', { name: `${numero}. ${titulo}` }).click();
  const panel = page.getByRole('tabpanel');
  await expect(
    panel.getByRole('heading', { level: 2, name: `${numero}. ${titulo}` }),
  ).toBeVisible();
  // El aviso educativo, con su texto exacto, está visible en TODAS las pestañas.
  await expect(page.getByTestId('aviso-educativo')).toBeVisible();
  await expect(page.getByTestId('aviso-educativo')).toContainText(AVISO);
}

/** Con un par SINTÉTICO, la marca se ve en la cabecera y en la banda fija. */
async function marcaSintetico(page: Page): Promise<void> {
  await expect(page.getByTestId('cabecera-par').getByTestId('etiqueta-sintetico')).toBeVisible();
  await expect(page.getByTestId('banda-sintetico')).toBeVisible();
}

async function capturar(page: Page, nombre: string): Promise<void> {
  if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/${nombre}.png`, fullPage: true });
}

/** Universo → pestaña interna «Generar SINTÉTICO» → escenario y semilla → generar. */
async function generarPar(page: Page, escenario: string, semilla: number): Promise<void> {
  await page.goto('/#universo');
  await expect(page.getByTestId('salud-api')).toHaveText('API conectada');
  await expect(page.getByTestId('par-vacio')).toBeVisible();
  const panel = page.getByRole('tabpanel');
  await panel.getByRole('button', { name: /^Generar SINTÉTICO/ }).click();
  await panel.getByLabel('Escenario', { exact: true }).selectOption(escenario);
  const campoSemilla = panel.getByLabel('Semilla', { exact: true });
  await campoSemilla.fill(String(semilla));
  await campoSemilla.press('Enter');
  await panel.getByRole('button', { name: 'Generar par SINTÉTICO' }).click();
  await marcaSintetico(page);
  // El informe de validación se pide solo al tener el par (antes de cualquier análisis).
  await expect(panel.getByTestId('informe-validacion')).toBeVisible();
  await expect(panel.getByTestId('resumen-validacion')).not.toBeEmpty();
  await expect(page.getByTestId('cabecera-par').getByTestId('estado-par')).toHaveText(
    'Sin analizar',
  );
}

/** Cointegración → «Analizar el par» y espera el estado en la cabecera. */
async function analizar(page: Page): Promise<string> {
  await irA(page, 3, 'Cointegración y ranking');
  await page.getByRole('tabpanel').getByRole('button', { name: 'Analizar el par' }).click();
  const estado = page.getByTestId('cabecera-par').getByTestId('estado-par');
  await expect(estado).not.toHaveText('Sin analizar', { timeout: 60_000 });
  return (await estado.textContent()) ?? '';
}

/** Nombres de los archivos de un ZIP (directorio central; sin dependencias). */
function nombresZip(zip: Buffer): string[] {
  const nombres: string[] = [];
  for (let i = 0; i + 46 <= zip.length; i++) {
    if (zip.readUInt32LE(i) !== 0x02014b50) continue;
    const largo = zip.readUInt16LE(i + 28);
    nombres.push(zip.subarray(i + 46, i + 46 + largo).toString('utf8'));
    i += 45 + largo;
  }
  return nombres;
}

test('flujo completo sin internet con un par SINTÉTICO cointegrado', async ({ page, context }) => {
  test.setTimeout(240_000);
  const registro = await aislar(context);

  // 1. Universo y datos: generar el par y validarlo.
  await generarPar(page, 'cointegrado', 7);
  const panel = page.getByRole('tabpanel');
  await expect(panel.getByRole('heading', { name: /^Par actual/ })).toBeVisible();
  await expect(panel.getByRole('heading', { name: /^Serie A/ })).toBeVisible();
  await expect(panel.getByRole('heading', { name: /^Serie B/ })).toBeVisible();
  await capturar(page, 'flujo-1-universo');

  // 2. Correlaciones: mapas de calor de Pearson y Spearman con el par.
  await irA(page, 2, 'Correlaciones');
  await expect(panel.getByTestId('mapas-calor')).toBeVisible({ timeout: 30_000 });
  await expect(panel.getByTestId('mapas-calor').locator('.js-plotly-plot')).toHaveCount(2, {
    timeout: 30_000,
  });
  await marcaSintetico(page);

  // 3. Cointegración: estado del par con sus causas (nunca «el par funciona»).
  const estado = await analizar(page);
  expect(estado).toContain('Evidencia de cointegración en la ventana evaluada');
  await expect(panel.getByRole('heading', { name: /^Estado del par/ })).toBeVisible();
  await expect(panel.getByText('Evidencia de cointegración en la formación')).toBeVisible();
  await expect(panel.getByText(/Benjamini.Hochberg/).first()).toBeVisible();
  await expect(page.getByTestId('panel-descarte')).toContainText('¿Por qué se descartó este par?');
  await capturar(page, 'flujo-3-cointegracion');

  // 4. Spread y modelo OU: OU válido → λ, vida media y σ_eq, con gráficos.
  await irA(page, 4, 'Spread y modelo OU');
  await expect(panel.getByTestId('valor-lambda')).toBeVisible();
  await expect(panel.getByTestId('valor-vida-media')).toBeVisible();
  await expect(panel.getByTestId('valor-sigma-eq')).toBeVisible();
  await expect(panel.getByText(/referencia estadística/).first()).toBeVisible();
  await expect(panel.locator('.js-plotly-plot').first()).toBeVisible({ timeout: 30_000 });
  await marcaSintetico(page);

  // 5. Estrategia: reglas, parámetros y z con umbrales.
  await irA(page, 5, 'Estrategia');
  await expect(panel.getByRole('heading', { name: 'Reglas de entrada y salida' })).toBeVisible();
  await expect(panel.getByRole('heading', { name: 'Parámetros de la estrategia' })).toBeVisible();
  await expect(panel.locator('.js-plotly-plot').first()).toBeVisible({ timeout: 30_000 });

  // 6. Backtest y riesgo: formación y validación (nunca la prueba).
  await irA(page, 6, 'Backtest y riesgo');
  await panel
    .getByRole('button', { name: /Ejecutar el backtest \(formación y validación\)/ })
    .click();
  const resultado = panel.getByTestId('resultado-backtest');
  await expect(resultado).toBeVisible({ timeout: 60_000 });
  await expect(panel.getByTestId('bt-validacion-vista')).toBeVisible();
  await expect(panel.getByTestId('bt-validacion-sharpe')).toContainText('rf = 0');
  await expect(panel.getByTestId('bt-validacion-vista').locator('.js-plotly-plot')).not.toHaveCount(
    0,
    { timeout: 30_000 },
  );
  await capturar(page, 'flujo-6-backtest');

  // 7. Simulación sintética: trayectorias OU (SINTÉTICAS) sin tocar el par.
  await irA(page, 7, 'Simulación sintética');
  await expect(panel.getByTestId('resultados-simulacion')).toBeVisible({ timeout: 30_000 });
  await expect(panel.locator('.js-plotly-plot').first()).toBeVisible({ timeout: 30_000 });

  // 8. Exportación: ZIP con prefijo SINTETICO_ y el informe HTML.
  await irA(page, 8, 'Exportación');
  const descargaZip = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Descargar el ZIP del análisis' }).click();
  const zip = await descargaZip;
  expect(zip.suggestedFilename()).toMatch(/^SINTETICO_.+\.zip$/);
  const archivos = nombresZip(await readFile(await zip.path()));
  for (const esperado of ['SINTETICO_informe.html', 'run_config.json', 'LEEME.txt']) {
    expect(archivos.some((n) => n.endsWith(esperado))).toBe(true);
  }
  expect(archivos.every((n) => !/prueba_/.test(n) || n.includes('pruebas_estadisticas'))).toBe(
    true,
  );
  await expect(panel.getByTestId('zip-descargado')).toBeVisible();

  await panel.getByRole('button', { name: 'Generar el informe HTML' }).click();
  await expect(panel.getByTestId('informe-listo')).toBeVisible({ timeout: 60_000 });
  const descargaInforme = page.waitForEvent('download');
  await panel.getByRole('link', { name: 'Guardar el informe (.html)' }).click();
  const informe = await descargaInforme;
  expect(informe.suggestedFilename()).toBe('SINTETICO_informe.html');
  const html = await readFile(await informe.path(), 'utf8');
  expect(html).toContain(AVISO);
  expect(html).toContain('SINTÉTICO');

  // El informe se abre en otra pestaña y dibuja sus gráficos sin pedir nada de fuera.
  const ventana = context.waitForEvent('page');
  await panel.getByRole('link', { name: 'Abrir el informe en una pestaña nueva' }).click();
  const pestanaInforme = await ventana;
  await pestanaInforme.waitForLoadState('load');
  await expect(pestanaInforme.locator('.js-plotly-plot').first()).toBeVisible({ timeout: 30_000 });
  await expect(pestanaInforme.getByText(AVISO).first()).toBeVisible();
  await pestanaInforme.close();
  await capturar(page, 'flujo-8-exportacion');

  // 9. Aprende: intuición → fórmula → ejemplo.
  await irA(page, 9, 'Aprende');
  await expect(
    panel.getByRole('heading', { name: /Tema 1: Rendimientos, correlación, cointegración/ }),
  ).toBeVisible();
  await expect(panel.locator('.katex').first()).toBeVisible();

  // De vuelta en Universo, el par y su estado siguen ahí (el estado se comparte).
  await irA(page, 1, 'Universo y datos');
  await marcaSintetico(page);
  await expect(page.getByTestId('cabecera-par').getByTestId('estado-par')).toContainText(
    'Evidencia de cointegración',
  );

  expect(registro.externas).toEqual([]);
  expect(registro.conPrueba).toEqual([]);
  expect(registro.errores).toEqual([]);
});

test('par «independientes»: se explica por qué se descarta, sin vida media ni bandas', async ({
  page,
  context,
}) => {
  test.setTimeout(120_000);
  const registro = await aislar(context);

  await generarPar(page, 'independientes', 7);
  const estado = await analizar(page);
  expect(estado).not.toContain('Evidencia de cointegración');

  const descarte = page.getByTestId('panel-descarte');
  await expect(descarte).toBeVisible();
  await expect(descarte).toContainText('¿Por qué se descartó este par?');
  await expect(descarte.getByRole('listitem').first()).toBeVisible();
  await expect(descarte).toContainText('Bloquea la simulación');

  await irA(page, 4, 'Spread y modelo OU');
  const panel = page.getByRole('tabpanel');
  await expect(panel.getByTestId('ou-no-valido')).toBeVisible();
  await expect(
    panel.getByText('El spread no muestra reversión estacionaria compatible con un OU').first(),
  ).toBeVisible();
  await expect(panel.getByTestId('spread-sin-bandas')).toBeVisible();
  for (const id of ['valor-lambda', 'valor-vida-media', 'valor-sigma-eq', 'ultimo-z']) {
    await expect(page.getByTestId(id)).toHaveCount(0);
  }
  await expect(panel.getByText('Vida media', { exact: true })).toHaveCount(0);
  await capturar(page, 'descartado-4-spread');

  // La estrategia queda bloqueada y el backtest no simula operaciones.
  await irA(page, 6, 'Backtest y riesgo');
  await panel
    .getByRole('button', { name: /Ejecutar el backtest \(formación y validación\)/ })
    .click();
  await expect(panel.getByTestId('backtest-bloqueado')).toBeVisible({ timeout: 60_000 });
  await marcaSintetico(page);

  expect(registro.externas).toEqual([]);
  expect(registro.conPrueba).toEqual([]);
  expect(registro.errores).toEqual([]);
});
