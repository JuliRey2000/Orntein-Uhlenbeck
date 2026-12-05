/**
 * Pestaña «1. Universo y datos» en el navegador: estado vacío, generador SINTÉTICO
 * (cointegrado e independientes), CSV con pocas observaciones (bloqueo por datos
 * insuficientes) y vista a 768 px. Sin errores de consola ni peticiones externas.
 */
import path from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { abrirPestana, prepararDemo, vigilarPagina } from '../../../e2e/utilidades';

const CAPTURAS = process.env.E2E_CAPTURAS;

async function capturar(page: Page, nombre: string) {
  if (CAPTURAS) await page.screenshot({ path: path.join(CAPTURAS, nombre), fullPage: true });
}

/** CSV diario de días laborables (solo para la prueba): `n` filas con precios positivos. */
function csvPrueba(n: number, base: number): string {
  const filas = ['date,close'];
  const d = new Date(Date.UTC(2021, 0, 4));
  let i = 0;
  while (i < n) {
    const dia = d.getUTCDay();
    if (dia !== 0 && dia !== 6) {
      filas.push(`${d.toISOString().slice(0, 10)},${(base + Math.sin(i / 5)).toFixed(4)}`);
      i += 1;
    }
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return `${filas.join('\n')}\n`;
}

test('sin par: fuentes de datos, ejemplos sin presentarlos como cointegrados y estado vacío', async ({
  page,
  baseURL,
}) => {
  const v = vigilarPagina(page, baseURL!);
  await abrirPestana(page, 'universo');
  await expect(page.getByTestId('lista-proveedores')).toContainText('Yahoo');
  await expect(page.getByTestId('par-vacio')).toBeVisible();
  await expect(page.getByTestId('panel-ejemplos')).toContainText(
    'Ningún ejemplo se da por cointegrado',
  );
  // Las vistas internas se recorren con el teclado (botones, no pestañas).
  const csv = page.getByRole('button', { name: 'Subir un CSV' });
  await csv.focus();
  await page.keyboard.press('Enter');
  await expect(csv).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('panel-csv')).toBeVisible();
  await capturar(page, 'universo-vacio-1280.png');
  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});

test('par SINTÉTICO cointegrado: ficha de cada serie, qué se analiza y validación apta', async ({
  page,
  baseURL,
}) => {
  const v = vigilarPagina(page, baseURL!);
  await abrirPestana(page, 'universo');
  await page.getByRole('button', { name: /^Generar/ }).click();
  await page.getByRole('button', { name: 'Generar par SINTÉTICO' }).click();
  await expect(page.getByTestId('pierna-a')).toContainText('SINT-');
  await expect(page.getByTestId('pierna-b')).toContainText('SINT-');
  await expect(page.getByTestId('analiza-opera')).toBeVisible();
  const informe = page.getByTestId('informe-validacion');
  await expect(informe).toBeVisible();
  await expect(informe.locator('[data-comprobacion="minimo"]')).toHaveAttribute('data-tono', 'ok');
  await expect(informe.locator('[data-comprobacion="moneda"]')).toHaveAttribute('data-tono', 'ok');
  await expect(page.getByRole('heading', { name: /Informe de validación/ })).toContainText(
    'SINTÉTICO',
  );
  await capturar(page, 'universo-cointegrado-1280.png');

  await page.setViewportSize({ width: 768, height: 900 });
  await expect(page.getByTestId('informe-validacion')).toBeVisible();
  // Plotly se redimensiona con un ResizeObserver: se espera a que termine.
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(768);
  await capturar(page, 'universo-cointegrado-768.png');
  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});

test('par SINTÉTICO independiente (preparado): validación y paso a correlaciones', async ({
  page,
  baseURL,
}) => {
  const v = vigilarPagina(page, baseURL!);
  await abrirPestana(page, 'universo');
  const demo = await prepararDemo(page, 'independientes', 7, false);
  expect(demo.estado).not.toBe('evidencia');
  await expect(page.getByTestId('informe-validacion')).toBeVisible();
  await expect(page.getByTestId('resumen-validacion')).not.toBeEmpty();
  await page.getByRole('button', { name: 'Ir a 2. Correlaciones' }).click();
  await expect(page).toHaveURL(/#correlaciones$/);
  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});

test('CSV con pocas observaciones: se registra y la validación bloquea el análisis', async ({
  page,
  baseURL,
}) => {
  const v = vigilarPagina(page, baseURL!);
  await abrirPestana(page, 'universo');
  await page.getByRole('button', { name: 'Subir un CSV' }).click();
  const panel = page.getByTestId('panel-csv');

  for (const [pierna, simbolo, base] of [
    ['a', 'PRUEBA-A', 50],
    ['b', 'PRUEBA-B', 80],
  ] as const) {
    await panel.locator('input[type="file"]').setInputFiles({
      name: `${simbolo.toLowerCase()}.csv`,
      mimeType: 'text/csv',
      buffer: Buffer.from(csvPrueba(120, base)),
    });
    await panel.getByLabel('Usar como', { exact: true }).selectOption(pierna);
    await panel.getByLabel('Símbolo *', { exact: true }).fill(simbolo);
    await panel.getByLabel('Moneda *', { exact: true }).fill('usd');
    await panel.getByLabel('Clase de activo *', { exact: true }).selectOption('accion');
    await panel.getByLabel('Tipo de precio *', { exact: true }).selectOption('cierre');
    await panel.getByRole('button', { name: 'Subir y usar' }).click();
    await expect(page.getByTestId(`pierna-${pierna}`)).toContainText(simbolo);
  }

  const informe = page.getByTestId('informe-validacion');
  await expect(informe).toBeVisible();
  await expect(informe.locator('[data-comprobacion="minimo"]')).toHaveAttribute(
    'data-tono',
    'bloqueo',
  );
  await expect(informe).toContainText('Datos insuficientes');
  await capturar(page, 'universo-csv-bloqueado-1280.png');
  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});
