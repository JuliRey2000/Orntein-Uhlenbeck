/**
 * Avance por ventanas (walk-forward) en el navegador (fase 4, WP10d): un par SINTÉTICO
 * cointegrado (1.500 observaciones con 60/20/20, así que formación + validación = 1.200 → 5
 * ventanas), lanzado en «6. Backtest y riesgo» como trabajo en segundo plano: tabla de ventanas
 * con dependiente e independiente, ninguna etiqueta de tramo dice «prueba», ZIP del avance
 * (pestaña 6 y pestaña 8) y nada desborda a 768 px.
 *
 * Usa window.__lab (solo con `npm run dev`). Sin red (G80) y sin include_test.
 */
import { readFile } from 'node:fs/promises';

import { expect, test } from '@playwright/test';

import {
  anchoDeVentana,
  capturar,
  descargar,
  PROHIBIDO,
  sinDesbordar,
  tablasQueNoCaben,
  vigilarIncludeTest,
} from './fase4';
import { abrirPestana, prepararDemo, vigilarPagina } from './utilidades';

test('avance por ventanas de un par SINTÉTICO: ventanas, tramos sin «prueba» y ZIP', async ({
  page,
  baseURL,
}, testInfo) => {
  test.setTimeout(240_000);
  const v = vigilarPagina(page, baseURL!);
  const conPrueba = vigilarIncludeTest(page);
  await abrirPestana(page, 'backtest');
  const demo = await prepararDemo(page, 'cointegrado', 7, false);
  expect(demo.estado).toBe('evidencia');

  const seccion = page.locator('#bt-avance-ventanas');
  await expect(
    seccion.getByRole('heading', { name: 'Avance por ventanas (walk-forward)' }),
  ).toBeVisible();
  // E y V son fijos: se muestran sin campos editables.
  const fijos = seccion.getByTestId('avance-tamanos-fijos');
  await expect(fijos).toContainText('504');
  await expect(fijos).toContainText('126');
  await expect(fijos.getByRole('textbox')).toHaveCount(0);
  await expect(fijos.getByRole('spinbutton')).toHaveCount(0);
  await expect(seccion.getByTestId('avance-prevision')).toContainText('5 ventanas');

  // Lanzar el trabajo y esperar el resultado.
  await seccion.getByTestId('lanzar-avance').click();
  const resultado = seccion.getByTestId('resultado-avance');
  await expect(resultado).toBeVisible({ timeout: 180_000 });
  await expect(resultado.getByTestId('resumen-avance')).toContainText('5 ventanas');
  await expect(resultado.getByTestId('etiqueta-sintetico').first()).toBeVisible();

  // Tabla de ventanas: dependiente e independiente en cada una; vocabulario fijo.
  const tabla = resultado.getByTestId('tabla-ventanas');
  for (let k = 1; k <= 5; k++) {
    await expect(tabla.getByTestId(`dependiente-${k}`)).not.toBeEmpty();
    await expect(tabla.getByTestId(`independiente-${k}`)).not.toBeEmpty();
    await expect(tabla.getByTestId(`etiqueta-tramo-${k}`)).not.toContainText(/prueba/i);
    await expect(tabla.getByTestId(`etiqueta-estimacion-${k}`)).not.toContainText(/prueba/i);
  }
  await expect(tabla.getByTestId('etiqueta-tramo-6')).toHaveCount(0);
  const textoTabla = await tabla.innerText();
  expect(textoTabla).toContain('Ventana de estimación');
  expect(textoTabla).toContain('Tramo de evaluación');
  expect(textoTabla).not.toMatch(/tramos? de prueba|ventanas? de prueba/i);
  expect(await resultado.innerText()).not.toMatch(PROHIBIDO);

  // ZIP del avance desde la pestaña 6 (lo recalcula el servidor).
  const zip = await descargar(page, () => resultado.getByTestId('exportar-avance').click());
  expect(zip.suggestedFilename()).toMatch(/^SINTETICO_avance_.+\.zip$/);
  const ruta = testInfo.outputPath('avance.zip');
  await zip.saveAs(ruta);
  expect((await readFile(ruta)).subarray(0, 2).toString()).toBe('PK');
  await expect(resultado.getByTestId('descarga-avance')).toContainText('SINTETICO_avance_');

  // A 1280 px las tablas del avance caben enteras: el resultado de cada tramo (¿Operó?, PnL
  // neto, Sharpe…) y el de cada operación se ven sin desplazar (H59).
  expect(await tablasQueNoCaben(resultado)).toEqual([]);
  await expect(tabla.getByTestId('opero-5')).toBeVisible();
  await capturar(page, 'avance-e2e-1280.png');

  // A 768 px: la tabla de ventanas se desplaza dentro de su contenedor.
  await anchoDeVentana(page, 768);
  await expect(tabla).toBeVisible();
  await capturar(page, 'avance-e2e-768.png');

  // 8. Exportación: el ZIP del avance de la configuración fijada.
  await page.getByRole('tab', { name: /^8\. Exportación/ }).click();
  const avance8 = page.getByTestId('avance-exportable');
  await expect(avance8).toContainText('No es la prueba');
  const zip8 = await descargar(page, () =>
    avance8.getByRole('button', { name: 'Descargar el ZIP del avance por ventanas' }).click(),
  );
  expect(zip8.suggestedFilename()).toMatch(/^SINTETICO_avance_.+\.zip$/);
  await expect(avance8.getByTestId('zip-avance-descargado')).toContainText('SINTETICO_avance_');
  await sinDesbordar(page, 768);

  expect(conPrueba).toEqual([]);
  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});
