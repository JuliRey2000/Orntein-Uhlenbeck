/**
 * Pestaña «2. Correlaciones» en el navegador: estado vacío, par cointegrado e
 * independiente (valores iguales a los de la API), ventana configurable, filtro opcional
 * y el ejemplo pedagógico SINTÉTICO lado a lado, a 1280 y 768 px.
 */
import path from 'node:path';

import { expect, test, type Page, type Response } from '@playwright/test';

import { abrirPestana, prepararDemo, vigilarPagina } from '../../../e2e/utilidades';

const CAPTURAS = process.env.E2E_CAPTURAS;

async function capturar(page: Page, nombre: string) {
  if (CAPTURAS) await page.screenshot({ path: path.join(CAPTURAS, nombre), fullPage: true });
}

/** Número con dos decimales y coma, como lo muestra la interfaz (sin «-0,00»). */
function dosDecimales(x: number): string {
  const t = x.toFixed(2).replace('.', ',');
  return t === '-0,00' ? '0,00' : t;
}

/** Entero con punto de miles también en 4 cifras (1.499), como @/lib/format. */
function entero(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/**
 * Las fórmulas de «Tres preguntas distintas» caben enteras en su tarjeta. Revisión UX de la
 * fase 3: con el panel de descarte al lado (tras analizar), a 1280 px se leía «X_t esta…».
 */
async function formulasEnteras(page: Page) {
  for (const c of ['correlacion', 'cointegracion', 'aptitud_ou']) {
    const tarjeta = page.getByTestId(`concepto-${c}`);
    await expect(tarjeta).toBeVisible();
    const { visible, total } = await tarjeta
      .getByTestId('formula')
      .evaluate((el) => ({ visible: el.clientWidth, total: el.scrollWidth }));
    expect(total, `fórmula de ${c} recortada`).toBeLessThanOrEqual(visible + 1);
  }
}

const esCorrelaciones = (r: Response) =>
  r.url().endsWith('/api/correlations') && r.request().method() === 'POST';

test('sin par: tres conceptos, estado vacío y filtro desactivado', async ({ page, baseURL }) => {
  const v = vigilarPagina(page, baseURL!);
  await abrirPestana(page, 'correlaciones');
  await formulasEnteras(page);
  const vacio = page.getByTestId('estado-vacio');
  await expect(vacio).toContainText('Primero elige un par en Universo y datos');
  const filtro = page.getByTestId('filtro-correlacion');
  await expect(filtro.getByRole('checkbox')).not.toBeChecked();
  await expect(filtro.getByLabel('Correlación mínima', { exact: true })).toBeDisabled();
  await capturar(page, 'correlaciones-vacio-1280.png');
  await vacio.getByRole('button', { name: 'Ir a 1. Universo y datos' }).click();
  await expect(page).toHaveURL(/#universo$/);
  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});

test('par cointegrado: matrices con n, ventana configurable y ejemplo lado a lado', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(90_000);
  const v = vigilarPagina(page, baseURL!);
  await abrirPestana(page, 'correlaciones');
  const primera = page.waitForResponse(esCorrelaciones);
  await prepararDemo(page, 'cointegrado', 7, false);
  const respuesta = await primera;
  const cuerpo = respuesta.request().postDataJSON() as { window: number; pair: number[] };
  expect(cuerpo.window).toBe(63);
  expect(cuerpo.pair).toEqual([0, 1]);
  const datos = (await respuesta.json()) as { pearson: number[][]; nobs: number[][] };
  const rho = datos.pearson[0]![1]!;
  const n = datos.nobs[0]![1]!;

  const resultados = page.getByTestId('resultados-correlacion');
  await expect(resultados).toBeVisible();
  await expect(page.getByTestId('panel-lateral')).toBeVisible();
  await formulasEnteras(page);
  await expect(page.getByTestId('mapas-calor').getByTestId('grafico')).toHaveCount(2);
  const tabla = page.getByRole('table', { name: /Correlación de cada par de series/ });
  await expect(tabla).toContainText(dosDecimales(rho));
  await expect(tabla).toContainText(entero(n));
  await expect(resultados).toContainText('Correlación móvil de 63 sesiones');

  // Ventana de 126 sesiones: se vuelve a pedir con la nueva ventana.
  const segunda = page.waitForResponse(esCorrelaciones);
  const ventana = page.getByLabel('Ventana de la correlación móvil', { exact: true });
  await ventana.fill('126');
  await ventana.press('Enter');
  expect(((await segunda).request().postDataJSON() as { window: number }).window).toBe(126);
  await expect(resultados).toContainText('Correlación móvil de 126 sesiones');
  await page.waitForTimeout(500);
  await capturar(page, 'correlaciones-cointegrado-1280.png');

  // Ejemplo pedagógico: dos pares SINTÉTICOS, sin cambiar el par actual.
  await page.getByRole('button', { name: 'Generar el ejemplo' }).click();
  const ejemplo = page.getByTestId('ejemplo-pedagogico');
  await expect(ejemplo).toBeVisible();
  await expect(ejemplo.getByTestId('ejemplo-correlado_no_cointegrado')).toContainText(
    'Muy correlacionados, pero NO cointegrados',
  );
  await expect(ejemplo.getByTestId('ejemplo-cointegrado_baja_correlacion')).toContainText(
    'Cointegrados, con correlación baja',
  );
  await expect(ejemplo.getByTestId('ejemplo-correlado_no_cointegrado')).not.toContainText(
    'Vida media',
  );

  // Filtro opcional: activarlo cambia la configuración (y borra el análisis).
  const filtro = page.getByTestId('filtro-correlacion');
  await filtro.getByRole('checkbox').check();
  await expect(filtro.getByLabel('Correlación mínima', { exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Restablecer el filtro' })).toBeVisible();
  await page.getByRole('button', { name: 'Restablecer el filtro' }).click();
  await expect(filtro.getByRole('checkbox')).not.toBeChecked();

  await page.setViewportSize({ width: 768, height: 900 });
  await expect(resultados).toBeVisible();
  // Plotly se redimensiona con un ResizeObserver: se espera a que termine.
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(768);
  await page.waitForTimeout(500);
  await capturar(page, 'correlaciones-cointegrado-768.png');
  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});

test('par independiente: la interfaz muestra la correlación que calcula la API', async ({
  page,
  baseURL,
}) => {
  const v = vigilarPagina(page, baseURL!);
  await abrirPestana(page, 'correlaciones');
  const primera = page.waitForResponse(esCorrelaciones);
  await prepararDemo(page, 'independientes', 7, false);
  const datos = (await (await primera).json()) as { pearson: number[][]; synthetic: boolean };
  expect(datos.synthetic).toBe(true);
  const rho = datos.pearson[0]![1]!;
  expect(Math.abs(rho)).toBeLessThan(0.3);
  const tabla = page.getByRole('table', { name: /Correlación de cada par de series/ });
  await expect(tabla).toContainText(dosDecimales(rho));
  await expect(page.getByTestId('grafico').first()).toHaveAttribute('data-sintetico', 'true');
  await page.waitForTimeout(500);
  await capturar(page, 'correlaciones-independientes-1280.png');
  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});
