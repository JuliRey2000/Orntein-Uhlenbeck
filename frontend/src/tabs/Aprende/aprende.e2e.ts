/**
 * Pestaña «9. Aprende» en el navegador: índice accesible (sin tocar el hash), fórmulas
 * KaTeX, calculadoras BH y OU, glosario de la API y enlaces a otras pestañas, a 1280 y 768 px.
 */
import path from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { abrirPestana, vigilarPagina } from '../../../e2e/utilidades';

const CAPTURAS = process.env.E2E_CAPTURAS;

async function capturar(page: Page, nombre: string) {
  if (CAPTURAS) await page.screenshot({ path: path.join(CAPTURAS, nombre), fullPage: true });
}

async function sinDesbordeHorizontal(page: Page) {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(page.viewportSize()!.width);
}

test('índice, fórmulas, calculadoras y glosario', async ({ page, baseURL }) => {
  const v = vigilarPagina(page, baseURL!);
  await abrirPestana(page, 'aprende');

  // Índice: 16 temas; el botón lleva el foco al tema sin cambiar la pestaña ni el hash.
  const indice = page.getByTestId('indice-aprende');
  await expect(indice.getByRole('button')).toHaveCount(16);
  await indice.getByRole('button', { name: /^6\. El proceso de Ornstein/ }).click();
  const ou = page.getByTestId('aprende-ou');
  await expect(ou).toBeFocused();
  await expect(ou).toBeInViewport();
  await expect(page).toHaveURL(/#aprende$/);
  await expect(page.getByRole('tab', { selected: true })).toHaveAttribute('href', '#aprende');

  // Teclado: Tab desde el índice recorre sus botones y Intro activa uno.
  await indice.getByRole('button').first().focus();
  await page.keyboard.press('Tab');
  await expect(indice.getByRole('button').nth(1)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('aprende-raices')).toBeFocused();

  // Fórmulas renderizadas con KaTeX (sin recursos externos).
  expect(await page.locator('.katex').count()).toBeGreaterThan(40);
  await expect(ou).toContainText('referencia estadística del modelo');

  // Engle–Granger: los cinco estados.
  await expect(page.getByTestId('cinco-estados').getByTestId('estado-par')).toHaveCount(5);

  // Calculadora BH: un solo par con p = 0,030 y 0,400 → nada se rechaza tras ajustar.
  const bh = page.getByTestId('calculadora-bh');
  await bh.getByRole('button', { name: 'Un solo par: 0,030 y 0,400' }).click();
  await expect(bh.getByRole('status')).toContainText('m = 2');
  await expect(bh.getByRole('status')).toContainText(/con Benjamini–Hochberg,\s*0/);
  await bh.getByRole('textbox', { name: /p-values/ }).fill('0,01; 0,02; hola');
  await expect(bh.getByRole('alert')).toContainText('Se ignora 1 valor que no es un p-value');

  // Calculadora OU: λ muy pequeño → vida media fuera del rango operable.
  const calcOU = page.getByTestId('calculadora-ou');
  await expect(calcOU).not.toContainText('Vida media fuera del rango operable');
  const lam = calcOU.getByRole('textbox', { name: /λ \(por día\)/ });
  await lam.fill('0,004');
  await lam.press('Enter');
  await expect(calcOU).toContainText('Vida media fuera del rango operable');

  // Glosario de la API.
  const glosario = page.getByTestId('glosario');
  await expect(glosario).toContainText('Los cinco estados de un par');
  await expect(glosario).toContainText('Convención de ejecución');
  await expect(glosario.getByTestId('etiqueta-sintetico')).toBeVisible();
  await expect(page.getByTestId('aprende-metricas').getByRole('table').last()).toContainText(
    'Sharpe',
  );

  await capturar(page, 'aprende-e2e-1280.png');

  // «Cuándo NO aplica» lleva a la pestaña donde se ve cada caso.
  await page
    .getByTestId('casos-no-aplica')
    .getByRole('button', { name: /Dónde se ve: .*Cointegración/ })
    .first()
    .click();
  await expect(page).toHaveURL(/#cointegracion$/);

  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});

test('a 768 px: sin scroll horizontal y fórmulas anchas desplazables', async ({
  page,
  baseURL,
}) => {
  const v = vigilarPagina(page, baseURL!);
  await page.setViewportSize({ width: 768, height: 900 });
  await abrirPestana(page, 'aprende');
  await expect(page.getByTestId('glosario')).toBeVisible();
  await sinDesbordeHorizontal(page);
  // Los bloques de fórmulas se pueden enfocar para desplazarlos con el teclado.
  const grupo = page.getByRole('group', { name: 'Fórmulas' }).first();
  await grupo.focus();
  await expect(grupo).toBeFocused();
  await capturar(page, 'aprende-768.png');
  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});
