/**
 * Pestaña «5. Estrategia» en el navegador: estado vacío, par cointegrado (OU válido:
 * reglas, z con umbrales, tiempo máximo con la vida media, ejemplo de tamaño, validación
 * de umbrales con el teclado) y par independiente (OU no válido: estrategia bloqueada, sin
 * z ni vida media), a 1280 y 768 px.
 */
import path from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { abrirPestana, prepararDemo, vigilarPagina } from '../../../e2e/utilidades';

const CAPTURAS = process.env.E2E_CAPTURAS;
const PROHIBIDO =
  /estrategia ganadora|par rentable|cointegración garantizada|\bfunciona\b|\brentable\b|oportunidad|valor justo de/i;

async function capturar(page: Page, nombre: string) {
  await expect(page.getByText('Dibujando el gráfico…')).toHaveCount(0);
  if (CAPTURAS) await page.screenshot({ path: path.join(CAPTURAS, nombre), fullPage: true });
}

async function esperarAncho(page: Page, ancho: number) {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(ancho);
  // Plotly se redimensiona de forma asíncrona tras el cambio de ventana: se espera a que
  // cada gráfico visible ocupe el ancho de su contenedor antes de capturar.
  await expect
    .poll(() =>
      page.evaluate(() =>
        Array.from(document.querySelectorAll<HTMLElement>('main .js-plotly-plot'))
          .filter((el) => el.offsetParent !== null)
          .every((el) => {
            const svg = el.querySelector('svg.main-svg');
            return svg !== null && Math.abs(svg.getBoundingClientRect().width - el.clientWidth) < 2;
          }),
      ),
    )
    .toBe(true);
  // Plotly puede volver a dibujar una vez más al recalcular márgenes (leyendas).
  await page.evaluate(
    () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
  );
}

test('sin par: estado vacío, reglas y parámetros visibles', async ({ page, baseURL }) => {
  const v = vigilarPagina(page, baseURL!);
  await abrirPestana(page, 'estrategia');
  await expect(page.getByTestId('estado-vacio').first()).toContainText(
    'Primero elige un par en Universo y datos',
  );
  await expect(page.getByTestId('prioridad-salidas')).toBeVisible();
  await expect(page.getByTestId('formulario-estrategia')).toBeVisible();
  await capturar(page, 'estrategia-vacio-1280.png');
  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});

test('OU válido: reglas, umbrales, tamaño y validación de parámetros', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const v = vigilarPagina(page, baseURL!);
  await abrirPestana(page, 'estrategia');
  const r = await prepararDemo(page, 'cointegrado', 7, false);
  expect(r.estrategiaPermitida).toBe(true);

  await expect(page.getByTestId('estrategia-bloqueada')).toHaveCount(0);
  await expect(page.getByTestId('cruces-formacion')).toContainText('En la formación');
  await expect(page.getByTestId('tiempo-maximo')).toContainText('días de negociación');
  await expect(page.getByTestId('ejemplo-dimensionamiento')).toContainText('10.000');
  await expect(page.locator('#panel-estrategia .js-plotly-plot')).toHaveCount(1);

  // Umbral de entrada inválido (≥ stop) con el teclado: se explica y no se aplica.
  const entrada = page.getByRole('textbox', { name: 'Entrada', exact: true });
  await entrada.fill('4');
  await entrada.press('Enter');
  await expect(
    page.getByRole('alert').filter({ hasText: 'salida < entrada < stop' }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () =>
        (window.__lab!.store.getState() as { config: { strategy: { entry_z?: number } } }).config
          .strategy.entry_z,
    ),
  ).toBeUndefined();
  await entrada.fill('2,5');
  await entrada.press('Tab');
  await expect(page.getByRole('alert').filter({ hasText: 'salida < entrada < stop' })).toHaveCount(
    0,
  );
  await expect(page.getByTestId('cruces-formacion')).toContainText('+2,5');

  const texto = (await page.locator('main').textContent()) ?? '';
  expect(texto).not.toMatch(PROHIBIDO);
  await page.evaluate(() => window.scrollTo(0, 0));
  await capturar(page, 'estrategia-valido-1280.png');

  await page.setViewportSize({ width: 768, height: 1000 });
  await esperarAncho(page, 768);
  await capturar(page, 'estrategia-valido-768.png');
  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});

test('OU no válido: estrategia bloqueada, sin z-score ni vida media', async ({ page, baseURL }) => {
  test.setTimeout(90_000);
  const v = vigilarPagina(page, baseURL!);
  await abrirPestana(page, 'estrategia');
  const r = await prepararDemo(page, 'independientes', 7, false);
  expect(r.estrategiaPermitida).toBe(false);

  await expect(page.getByTestId('estrategia-bloqueada')).toContainText(
    'Estrategia bloqueada para este par',
  );
  await expect(page.getByText('Sin OU válido no hay z-score')).toBeVisible();
  await expect(page.getByTestId('cruces-formacion')).toHaveCount(0);
  await expect(page.locator('#panel-estrategia .js-plotly-plot')).toHaveCount(0);
  await expect(page.getByTestId('tiempo-maximo')).toContainText('OU no válido');
  await expect(page.getByTestId('ejemplo-dimensionamiento')).toContainText(
    'La estrategia está bloqueada para este par',
  );
  const texto = (await page.locator('main').textContent()) ?? '';
  expect(texto).not.toMatch(PROHIBIDO);
  await capturar(page, 'estrategia-no-valido-1280.png');

  await page.setViewportSize({ width: 768, height: 1000 });
  await esperarAncho(page, 768);
  await capturar(page, 'estrategia-no-valido-768.png');
  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});
