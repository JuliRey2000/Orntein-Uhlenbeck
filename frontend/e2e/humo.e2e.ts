/**
 * Prueba de humo de la base del frontend: las 9 pestañas, el aviso educativo en todas,
 * la navegación por teclado y por hash, el proxy de /api y que no hay peticiones
 * externas ni errores de consola. Necesita la API y Vite en marcha (ver CONVENCIONES.md).
 */
import { expect, test } from '@playwright/test';

import { abrirPestana, AVISO, prepararDemo, vigilarPagina } from './utilidades';

const PESTANAS = [
  ['universo', '1. Universo y datos'],
  ['correlaciones', '2. Correlaciones'],
  ['cointegracion', '3. Cointegración y ranking'],
  ['spread-ou', '4. Spread y modelo OU'],
  ['estrategia', '5. Estrategia'],
  ['backtest', '6. Backtest y riesgo'],
  ['simulacion', '7. Simulación sintética'],
  ['exportacion', '8. Exportación'],
  ['aprende', '9. Aprende'],
] as const;

const CAPTURAS = process.env.E2E_CAPTURAS;

test('las 9 pestañas muestran el aviso educativo y se navegan con ratón y teclado', async ({
  page,
  baseURL,
}) => {
  const v = vigilarPagina(page, baseURL!);
  const salud = page.waitForResponse((r) => r.url().endsWith('/api/health') && r.ok());
  await page.goto('/');
  // La app llama a /api/health a través del proxy de Vite (mismo origen).
  const respuesta = await salud;
  expect(new URL(respuesta.url()).origin).toBe(new URL(baseURL!).origin);
  await expect(page.getByTestId('salud-api')).toHaveText('API conectada');

  const tabs = page.getByRole('tab');
  await expect(tabs).toHaveCount(9);
  for (const [i, [id, nombre]] of PESTANAS.entries()) {
    await expect(tabs.nth(i)).toHaveText(nombre);
    await tabs.nth(i).click();
    await expect(page).toHaveURL(new RegExp(`#${id}$`));
    await expect(tabs.nth(i)).toHaveAttribute('aria-selected', 'true');
    const panel = page.getByRole('tabpanel');
    await expect(panel).toHaveCount(1);
    await expect(panel.getByRole('heading', { level: 2, name: nombre })).toBeVisible();
    const aviso = page.getByTestId('aviso-educativo');
    await expect(aviso).toBeVisible();
    await expect(aviso).toContainText(AVISO);
  }

  // Teclado: ← → Inicio Fin sobre la barra de pestañas.
  await abrirPestana(page, 'universo');
  await page.getByRole('tab', { selected: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(/#correlaciones$/);
  await expect(page.getByRole('tab', { name: '2. Correlaciones' })).toBeFocused();
  await page.keyboard.press('End');
  await expect(page).toHaveURL(/#aprende$/);
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(/#universo$/);
  await page.keyboard.press('ArrowLeft');
  await expect(page).toHaveURL(/#aprende$/);
  await page.keyboard.press('Home');
  await expect(page).toHaveURL(/#universo$/);

  // Recargar con un hash abre esa pestaña.
  await page.goto('/#spread-ou');
  await expect(page.getByRole('tab', { selected: true })).toHaveText('4. Spread y modelo OU');

  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});

test('un par SINTÉTICO activa la etiqueta, el estilo propio y el panel de descarte', async ({
  page,
  baseURL,
}) => {
  const v = vigilarPagina(page, baseURL!);
  await page.goto('/#spread-ou');
  const resumen = await prepararDemo(page, 'cointegrado', 7);
  expect(resumen.estado).not.toBeNull();

  await expect(page.locator('[data-sintetico="true"]').first()).toBeVisible();
  await expect(page.getByTestId('banda-sintetico')).toBeVisible();
  await expect(page.getByTestId('cabecera-par').getByTestId('etiqueta-sintetico')).toBeVisible();
  await expect(page.getByTestId('cabecera-par').getByTestId('estado-par')).not.toHaveText(
    'Sin analizar',
  );
  await expect(page.getByTestId('panel-descarte')).toBeVisible();
  if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/sintetico-1280.png`, fullPage: true });

  // Plegar y desplegar el panel lateral.
  await page.getByRole('button', { name: 'Ocultar el panel' }).click();
  await expect(page.getByTestId('panel-descarte')).toBeHidden();
  await page.getByRole('button', { name: /mostrar/ }).click();
  await expect(page.getByTestId('panel-descarte')).toBeVisible();

  // 768 px: todo sigue visible y sin desplazamiento horizontal de la página.
  await page.setViewportSize({ width: 768, height: 1000 });
  await expect(page.getByTestId('aviso-educativo')).toBeVisible();
  // Los gráficos se adaptan al nuevo ancho un instante después (ResizeObserver): se espera.
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(768);
  if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/sintetico-768.png`, fullPage: true });

  // Un escenario sin evidencia: el estado lo dice y el panel da razones.
  const descartado = await prepararDemo(page, 'correlado_no_cointegrado', 7, false);
  expect(descartado.estado).not.toBe('evidencia_suficiente');
  await expect(page.getByTestId('panel-descarte').getByRole('listitem').first()).toBeVisible();

  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});

test('sin par: capturas de la base a 1280 y 768 px', async ({ page, baseURL }) => {
  const v = vigilarPagina(page, baseURL!);
  await page.goto('/#universo');
  await expect(page.getByTestId('par-vacio')).toBeVisible();
  if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/base-1280.png`, fullPage: true });
  await page.setViewportSize({ width: 768, height: 900 });
  if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/base-768.png`, fullPage: true });
  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});
