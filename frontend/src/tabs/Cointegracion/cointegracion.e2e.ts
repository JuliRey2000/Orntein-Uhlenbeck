/**
 * Pestaña «3. Cointegración y ranking» en el navegador: estado vacío, par cointegrado
 * (análisis, nuevo análisis sin la prueba, cambio de parámetros) y par independiente
 * (evidencia insuficiente e inestable), a 1280 y 768 px.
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
  config: { config_hash?: string; include_test?: boolean; analysis?: { spread_type?: string } };
  analysis: {
    symbol_a: string;
    symbol_b: string;
    status: string;
    eg_decision: { p_raw: Record<string, number>; p_adjusted: Record<string, number> } | null;
  };
}

/** p-value con 4 decimales y coma, como formatPValue (≥ 0,001). */
function p4(x: number): string {
  return x < 0.001 ? '< 0,001' : x.toFixed(4).replace('.', ',');
}

test('sin par: estado vacío y ranking del universo sin datos', async ({ page, baseURL }) => {
  const v = vigilarPagina(page, baseURL!);
  await abrirPestana(page, 'cointegracion');
  const vacio = page.getByTestId('estado-vacio');
  await expect(vacio).toContainText('Primero elige un par en Universo y datos');
  await expect(page.getByTestId('elegir-universo')).toBeVisible();
  await expect(page.getByTestId('boton-analizar')).toHaveCount(0);
  await capturar(page, 'cointegracion-vacio-1280.png');
  await vacio.getByRole('button', { name: 'Ir a 1. Universo y datos' }).click();
  await expect(page).toHaveURL(/#universo$/);
  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});

test('par cointegrado: pruebas, nuevo análisis sin la prueba y cambio de parámetros', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const v = vigilarPagina(page, baseURL!);
  await abrirPestana(page, 'cointegracion');
  const primera = page.waitForResponse(esAnalisis);
  await prepararDemo(page, 'cointegrado', 7, false);
  const respuesta = await primera;
  const cuerpo = respuesta.request().postDataJSON() as { include_test?: boolean };
  expect(cuerpo.include_test ?? false).toBe(false);
  const datos = (await respuesta.json()) as RespuestaAnalisis;
  const a = datos.analysis;

  await expect(page.getByTestId('estado-analisis')).toContainText(
    'Evidencia de cointegración en la ventana evaluada',
  );
  await expect(page.getByTestId('hash-configuracion')).toHaveText(datos.config.config_hash ?? '');
  await expect(page.getByTestId('clasificacion-integracion')).toHaveCount(2);
  await expect(page.getByTestId('direccion-elegida')).toHaveText(
    `${a.symbol_a} sobre ${a.symbol_b}`,
  );
  const pm = page.locator('#coint-pruebas-multiples');
  const pAj = a.eg_decision?.p_adjusted.a_sobre_b;
  expect(pAj).toBeDefined();
  await expect(pm).toContainText(p4(pAj!));
  await expect(page.getByTestId('ventanas-fallidas')).toContainText(/\d+ de \d+/);
  await expect(page.getByTestId('elegir-universo')).toBeVisible();
  // Gráficos: estadístico frente a valores críticos, p-value y β por ventana.
  await expect(page.locator('#coint-engle-granger [data-testid="grafico"]')).toHaveCount(1);
  await expect(page.locator('#coint-estabilidad [data-testid="grafico"]')).toHaveCount(2);
  await expect(page.locator('.js-plotly-plot').first()).toBeVisible();

  // El índice desplaza hasta la sección pedida.
  await page
    .getByRole('navigation', { name: 'Secciones de esta pestaña' })
    .getByRole('button', { name: '4. Estabilidad' })
    .click();
  await expect(page.locator('#coint-estabilidad')).toBeInViewport();
  await page.evaluate(() => window.scrollTo(0, 0));
  await capturar(page, 'cointegracion-cointegrado-1280.png');

  // La configuración fijada se despliega con el teclado.
  const resumen = page.getByText('Ver instantáneas, fechas de corte, parámetros y hash');
  await resumen.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('table', { name: 'Series fijadas a su instantánea' })).toBeVisible();

  // Volver a analizar: misma petición, nunca con la prueba.
  const segunda = page.waitForResponse(esAnalisis);
  await page.getByTestId('boton-analizar').click();
  const r2 = await segunda;
  expect((r2.request().postDataJSON() as { include_test?: boolean }).include_test ?? false).toBe(
    false,
  );

  // Cambiar el tipo de spread borra el análisis y el siguiente lo usa.
  await page.getByLabel('Tipo de spread', { exact: true }).selectOption('precio');
  await expect(page.getByTestId('estado-analisis')).toHaveCount(0);
  await expect(page.getByTestId('boton-analizar')).toHaveText('Analizar el par');
  const tercera = page.waitForResponse(esAnalisis);
  await page.getByTestId('boton-analizar').click();
  const r3 = await tercera;
  const pedido = r3.request().postDataJSON() as { analysis?: { spread_type?: string } };
  expect(pedido.analysis?.spread_type).toBe('precio');
  const fijada = (await r3.json()) as RespuestaAnalisis;
  expect(fijada.config.analysis?.spread_type).toBe('precio');
  await expect(page.getByTestId('estado-analisis')).toBeVisible();
  await expect(page.locator('#coint-integracion')).toContainText('Niveles (precios)');

  // Restablecer los valores por defecto.
  await page.getByRole('button', { name: 'Restablecer valores por defecto' }).click();
  await expect(page.getByLabel('Tipo de spread', { exact: true })).toHaveValue('log');

  await page.setViewportSize({ width: 768, height: 1000 });
  await esperarAncho(page, 768);
  await page.getByTestId('boton-analizar').click();
  await expect(page.getByTestId('estado-analisis')).toBeVisible();
  await capturar(page, 'cointegracion-cointegrado-768.png');
  const ancho = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(ancho).toBeLessThanOrEqual(768);

  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});

test('par independiente: evidencia insuficiente, p original frente a ajustado e inestable', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(90_000);
  const v = vigilarPagina(page, baseURL!);
  await abrirPestana(page, 'cointegracion');
  const primera = page.waitForResponse(esAnalisis);
  await prepararDemo(page, 'independientes', 7, false);
  const datos = (await (await primera).json()) as RespuestaAnalisis;
  const d = datos.analysis.eg_decision;
  expect(d).not.toBeNull();

  await expect(page.getByTestId('estado-analisis')).toContainText('Evidencia insuficiente');
  await expect(page.getByTestId('decision-fdr')).toHaveText('Evidencia insuficiente');
  const pm = page.locator('#coint-pruebas-multiples');
  await expect(pm).toContainText(p4(d!.p_raw.a_sobre_b!));
  await expect(pm).toContainText(p4(d!.p_adjusted.a_sobre_b!));
  await expect(page.getByTestId('resultado-estabilidad')).toContainText('Inestable');
  await expect(page.getByTestId('cambio-signo')).toContainText('Sí');
  const texto = (await page.locator('main').textContent()) ?? '';
  expect(texto).not.toMatch(/estrategia ganadora|par rentable|cointegración garantizada/i);
  await capturar(page, 'cointegracion-independientes-1280.png');
  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});
