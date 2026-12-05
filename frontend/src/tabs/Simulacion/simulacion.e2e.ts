/**
 * Pestaña «7. Simulación sintética» en el navegador: simulación inicial, ejemplos, par
 * sintético cointegrado (OU válido) y par descartado (sin OU), a 1280 y 768 px.
 */
import path from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { abrirPestana, prepararDemo, vigilarPagina } from '../../../e2e/utilidades';

const CAPTURAS = process.env.E2E_CAPTURAS;

async function capturar(page: Page, nombre: string) {
  if (CAPTURAS) await page.screenshot({ path: path.join(CAPTURAS, nombre), fullPage: true });
}

/** Sin scroll horizontal (los gráficos se redimensionan tras el cambio de ventana). */
async function sinDesbordeHorizontal(page: Page) {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(page.viewportSize()!.width);
}

test('simula al abrir, compara ejemplos y avisa de los parámetros cambiados', async ({
  page,
  baseURL,
}) => {
  const v = vigilarPagina(page, baseURL!);
  await abrirPestana(page, 'simulacion');
  const marco = page.getByTestId('marco-sintetico');
  await expect(marco.getByText('SINTÉTICO').first()).toBeVisible();

  const resultados = page.getByTestId('resultados-simulacion');
  await expect(resultados).toContainText('Trayectorias simuladas, media y bandas');
  await expect(resultados).toContainText('13,9');
  await expect(resultados.locator('.js-plotly-plot').first()).toBeVisible();
  await expect(page.getByText('Dentro del rango que el análisis considera operable')).toBeVisible();
  await capturar(page, 'simulacion-inicial-1280.png');

  // Ejemplo de reversión lenta: veredicto fuera de rango y resultados desactualizados.
  await page.getByLabel('Ejemplos para comparar', { exact: true }).selectOption('lenta');
  await expect(page.getByText(/Mayor que el máximo del análisis/)).toBeVisible();
  await expect(page.getByText(/Los parámetros cambiaron desde la última simulación/)).toBeVisible();
  await page.getByRole('button', { name: 'Simular', exact: true }).click();
  await expect(page.getByText(/Los parámetros cambiaron desde la última simulación/)).toHaveCount(
    0,
  );
  await expect(resultados).toContainText(/173(,\d)? días/);

  // Validación: X₀ = μ no se puede simular.
  const x0 = page.getByRole('textbox', { name: /X₀/ });
  await x0.fill('0');
  await x0.press('Enter');
  await expect(page.getByText(/X₀ debe ser distinto de μ/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Simular', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Restablecer valores iniciales' }).click();
  await expect(page.getByRole('button', { name: 'Simular', exact: true })).toBeEnabled();

  // Teclado: «Simular» se activa con Intro y vuelve a sincronizar los resultados.
  await expect(page.getByText(/Los parámetros cambiaron desde la última simulación/)).toBeVisible();
  await page.getByRole('button', { name: 'Simular', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText(/Los parámetros cambiaron desde la última simulación/)).toHaveCount(
    0,
  );
  await expect(resultados).toContainText('13,9');

  await page.setViewportSize({ width: 768, height: 900 });
  await expect(resultados).toBeVisible();
  await sinDesbordeHorizontal(page);
  await capturar(page, 'simulacion-768.png');

  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});

test('par sintético cointegrado: el análisis recupera el OU (válido) y se compara', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const v = vigilarPagina(page, baseURL!);
  await abrirPestana(page, 'simulacion');
  await expect(page.getByTestId('resultados-simulacion')).toBeVisible();

  await page
    .getByRole('button', { name: 'Generar un par sintético cointegrado con estos parámetros' })
    .click();
  const par = page.getByTestId('par-generado');
  await expect(par).toContainText('SINTÉTICO');
  await expect(par).toContainText('Spread generado');
  await par.getByRole('button', { name: 'Analizar el par ahora' }).click();

  const comparacion = page.getByTestId('comparacion-generador');
  await expect(comparacion.getByTestId('estado-par')).toBeVisible();
  // El estado lo decide el análisis (con esta semilla puede salir «supuestos dudosos»), pero
  // el OU estimado es válido y por eso se muestra la comparación.
  const ou = await page.evaluate(() => {
    const s = window.__lab!.store.getState() as {
      analisis: { analysis: { status: string; ou: { valid?: boolean; status: string } } };
    };
    return { estado: s.analisis.analysis.status, valido: s.analisis.analysis.ou.valid === true };
  });
  expect(ou.valido).toBe(true);
  await expect(comparacion.getByTestId('estado-par')).toHaveAttribute('data-estado', ou.estado);
  const tabla = comparacion.getByRole('table');
  await expect(tabla).toContainText('λ (1/día)');
  await expect(tabla).toContainText('μ (referencia estadística del modelo)');
  await expect(tabla).toContainText('Vida media');
  await capturar(page, 'simulacion-par-cointegrado-1280.png');

  // La cabecera de la app muestra el par actual como SINTÉTICO.
  await comparacion.getByRole('button', { name: 'Ver el spread en 4. Spread y modelo OU' }).click();
  await expect(page).toHaveURL(/#spread-ou$/);

  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});

test('par descartado (independientes): sin OU válido no hay λ, μ, σ_eq ni vida media', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const v = vigilarPagina(page, baseURL!);
  await abrirPestana(page, 'simulacion');
  const demo = await prepararDemo(page, 'independientes', 7, false);
  expect(demo.estado).not.toBe('evidencia');

  const par = page.getByTestId('par-generado');
  await expect(par.getByTestId('sin-spread-ou')).toBeVisible();
  await expect(par).not.toContainText('Spread generado');
  const comparacion = page.getByTestId('comparacion-generador');
  await expect(comparacion.getByTestId('estado-par')).toHaveAttribute('data-estado', demo.estado!);
  await expect(comparacion).toContainText('El OU estimado no es válido');
  await expect(comparacion.getByRole('table')).toHaveCount(0);
  await expect(comparacion).not.toContainText('λ (1/día)');

  await page.setViewportSize({ width: 768, height: 900 });
  await sinDesbordeHorizontal(page);
  await capturar(page, 'simulacion-descartado-768.png');

  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});
