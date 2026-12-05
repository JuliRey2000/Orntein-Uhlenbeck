/**
 * Pestaña «4. Spread y modelo OU» en el navegador: estado vacío, par cointegrado (OU
 * válido: λ, vida media, bandas, z, pronóstico, residuos y estabilidad con los valores de
 * la API) y par independiente (OU no válido: aviso y nada de λ, vida media ni bandas), a
 * 1280 y 768 px. Nunca se dibuja el periodo de prueba.
 */
import path from 'node:path';

import { expect, test, type Page, type Response } from '@playwright/test';

import { abrirPestana, prepararDemo, vigilarPagina } from '../../../e2e/utilidades';

const CAPTURAS = process.env.E2E_CAPTURAS;

async function capturar(page: Page, nombre: string) {
  // Antes de la captura, todos los gráficos dibujados (Plotly se carga aparte).
  await expect(page.getByText('Dibujando el gráfico…')).toHaveCount(0);
  if (CAPTURAS) await page.screenshot({ path: path.join(CAPTURAS, nombre), fullPage: true });
}

/** Espera a que la página (y los gráficos, que se redimensionan solos) quepa en `ancho`. */
async function esperarAncho(page: Page, ancho: number) {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(ancho);
}

const esAnalisis = (r: Response) =>
  r.url().endsWith('/api/pairs/analyze') && r.request().method() === 'POST';

interface RespuestaAnalisis {
  analysis: {
    status: string;
    chart_end: string | null;
    split: { train_end: string; test_start: string | null } | null;
    hedge: { beta: number } | null;
    ou: { valid?: boolean; status: string; b?: number | null; half_life?: number } | null;
    forecasts: { horizon: number }[];
  };
}

/** Número con 1 decimal y coma, como formatDias. */
function unDecimal(x: number): string {
  return x.toFixed(1).replace('.', ',');
}

/** Fechas que Plotly recibió en el eje X de los gráficos de fechas de la pestaña. */
async function maximaFechaDibujada(page: Page): Promise<string> {
  return page.evaluate(() => {
    let max = '';
    const graficos = Array.from(
      document.querySelectorAll<HTMLElement>('#panel-spread-ou .js-plotly-plot'),
    );
    for (const el of graficos) {
      const datos = (el as unknown as { data?: { x?: unknown[] }[] }).data ?? [];
      for (const t of datos) {
        for (const v of t.x ?? []) {
          if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) && v > max) max = v;
        }
      }
    }
    return max;
  });
}

test('sin par: estado vacío que lleva a Universo', async ({ page, baseURL }) => {
  const v = vigilarPagina(page, baseURL!);
  await abrirPestana(page, 'spread-ou');
  const vacio = page.getByTestId('estado-vacio');
  await expect(vacio).toContainText('Primero elige un par en Universo y datos');
  await capturar(page, 'spread-ou-vacio-1280.png');
  await vacio.getByRole('button', { name: 'Ir a 1. Universo y datos' }).click();
  await expect(page).toHaveURL(/#universo$/);
  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});

test('OU válido: parámetros con unidades, bandas, z, pronóstico, residuos y estabilidad', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const v = vigilarPagina(page, baseURL!);
  await abrirPestana(page, 'spread-ou');
  const primera = page.waitForResponse(esAnalisis);
  await prepararDemo(page, 'cointegrado', 7, false);
  const datos = (await (await primera).json()) as RespuestaAnalisis;
  const a = datos.analysis;
  expect(a.ou?.valid).toBe(true);

  await expect(page.getByTestId('estado-par-ou')).toContainText('Evidencia de cointegración');
  await expect(page.getByTestId('valor-beta')).toBeVisible();
  await expect(page.getByTestId('valor-lambda')).toBeVisible();
  await expect(page.getByText('1/día de negociación')).toBeVisible();
  await expect(page.getByTestId('valor-vida-media')).toHaveText(
    `${unDecimal(a.ou!.half_life!)} días de negociación`,
  );
  await expect(page.getByTestId('ou-no-valido')).toHaveCount(0);
  await expect(page.getByTestId('ultimo-z')).toHaveText(/^[+-]\d+,\d{2}$/);
  await expect(page.getByTestId('origen-pronostico')).toContainText(a.split!.train_end);
  await expect(
    page
      .getByRole('table', { name: /Pronóstico condicional e intervalo predictivo/ })
      .locator('tbody tr'),
  ).toHaveCount(a.forecasts.length);
  await expect(page.getByTestId('mensaje-residuos')).toContainText('Ljung–Box');
  await expect(page.getByTestId('cv-lambda')).toBeVisible();
  await expect(page.getByTestId('nota-bandas')).toBeVisible();
  // Spread, z, pronóstico, ACF y λ, μ, σ por ventana.
  await expect(page.locator('#panel-spread-ou [data-testid="grafico"]')).toHaveCount(7);
  await expect(page.locator('#panel-spread-ou .js-plotly-plot')).toHaveCount(7);

  // F5: nada posterior al final de la validación.
  const max = await maximaFechaDibujada(page);
  expect(max).not.toBe('');
  expect(max <= (a.chart_end ?? '')).toBe(true);
  if (a.split?.test_start) expect(max < a.split.test_start).toBe(true);
  await expect(page.getByTestId('nota-grafico')).toContainText(a.chart_end ?? '');

  // La tabla equivalente del spread se abre con el teclado.
  const resumen = page
    .locator('#ou-spread')
    .getByText('Ver los datos en una tabla', { exact: false });
  await resumen.focus();
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('table', { name: 'Spread por fecha (formación y validación)' }),
  ).toBeVisible();

  // El índice lleva a la comparación de bandas e intervalos.
  await page
    .getByRole('navigation', { name: 'Secciones de esta pestaña' })
    .getByRole('button', { name: '9. Bandas e intervalos' })
    .click();
  await expect(page.locator('#ou-bandas-intervalos')).toBeInViewport();
  await page.evaluate(() => window.scrollTo(0, 0));
  await capturar(page, 'spread-ou-valido-1280.png');

  const texto = (await page.locator('main').textContent()) ?? '';
  expect(texto).not.toMatch(/estrategia ganadora|par rentable|cointegración garantizada/i);
  expect(texto).not.toMatch(/valor justo de/i);

  await page.setViewportSize({ width: 768, height: 1000 });
  await esperarAncho(page, 768);
  await expect(page.getByTestId('valor-lambda')).toBeVisible();
  await capturar(page, 'spread-ou-valido-768.png');
  const ancho = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(ancho).toBeLessThanOrEqual(768);

  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});

test('OU no válido: aviso claro y nada de λ, vida media ni bandas', async ({ page, baseURL }) => {
  test.setTimeout(90_000);
  const v = vigilarPagina(page, baseURL!);
  await abrirPestana(page, 'spread-ou');
  const primera = page.waitForResponse(esAnalisis);
  await prepararDemo(page, 'independientes', 7, false);
  const datos = (await (await primera).json()) as RespuestaAnalisis;
  expect(datos.analysis.ou?.valid).toBe(false);

  await expect(page.getByTestId('ou-no-valido')).toBeVisible();
  await expect(
    page.getByText('El spread no muestra reversión estacionaria compatible con un OU').first(),
  ).toBeVisible();
  await expect(page.getByTestId('spread-sin-bandas')).toBeVisible();
  for (const id of [
    'valor-lambda',
    'valor-vida-media',
    'valor-sigma-eq',
    'ultimo-z',
    'cv-lambda',
  ]) {
    await expect(page.getByTestId(id)).toHaveCount(0);
  }
  for (const id of [
    'ou-parametros',
    'ou-zscore',
    'ou-pronostico',
    'ou-residuos',
    'ou-estabilidad',
  ]) {
    await expect(page.locator(`#${id}`)).toHaveCount(0);
  }
  // Solo el gráfico del spread, sin líneas ni bandas de μ.
  await expect(page.locator('#panel-spread-ou .js-plotly-plot')).toHaveCount(1);
  const anotaciones = await page.evaluate(() => {
    const el = document.querySelector('#ou-spread .js-plotly-plot') as unknown as {
      layout?: { annotations?: { text?: string }[]; shapes?: { fillcolor?: string }[] };
    } | null;
    return (el?.layout?.annotations ?? []).map((x) => x.text ?? '');
  });
  expect(anotaciones.some((t) => t.includes('μ') || t.includes('σ_eq'))).toBe(false);
  const max = await maximaFechaDibujada(page);
  expect(max <= (datos.analysis.chart_end ?? '')).toBe(true);
  await capturar(page, 'spread-ou-no-valido-1280.png');

  await page.setViewportSize({ width: 768, height: 1000 });
  await esperarAncho(page, 768);
  await capturar(page, 'spread-ou-no-valido-768.png');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(768);
  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});
