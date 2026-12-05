/**
 * Pestaña «8. Exportación» en el navegador: estado vacío, ZIP, informe HTML, run_config.json,
 * estudios y reproducción (también con un archivo editado), a 1280 y 768 px.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { abrirPestana, prepararDemo, vigilarPagina } from '../../../e2e/utilidades';

const CAPTURAS = process.env.E2E_CAPTURAS;

/** Archivo para `setInputFiles` leído a memoria (con su nombre original). */
async function archivoJson(ruta: string) {
  return { name: path.basename(ruta), mimeType: 'application/json', buffer: await readFile(ruta) };
}

async function capturar(page: Page, nombre: string) {
  if (CAPTURAS) await page.screenshot({ path: path.join(CAPTURAS, nombre), fullPage: true });
}

test('sin par: explica qué falta y lleva a Universo', async ({ page, baseURL }) => {
  const v = vigilarPagina(page, baseURL!);
  await abrirPestana(page, 'exportacion');
  const vacio = page.getByTestId('estado-vacio').first();
  await expect(vacio).toContainText('Primero elige un par en 1. Universo y datos');
  // Las demás secciones siguen disponibles (contenido de los archivos y reproducción).
  await expect(page.getByTestId('contenido-archivos')).toContainText('operaciones.csv');
  await expect(page.getByTestId('reproducir')).toContainText('Ningún archivo elegido');
  await expect(page.getByRole('button', { name: 'Reproducir y ver el resumen' })).toBeDisabled();
  await capturar(page, 'exportacion-vacio-1280.png');
  await vacio.getByRole('button', { name: 'Ir a 1. Universo y datos' }).click();
  await expect(page).toHaveURL(/#universo$/);
  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});

test('par cointegrado: ZIP, informe, run_config.json, estudio y reproducción', async ({
  page,
  context,
  baseURL,
}, testInfo) => {
  test.setTimeout(120_000);
  const v = vigilarPagina(page, baseURL!);
  await abrirPestana(page, 'exportacion');
  const demo = await prepararDemo(page, 'cointegrado');
  expect(demo.estado).toBe('evidencia');

  const exportar = page.getByTestId('exportar-analisis');
  await expect(exportar).toContainText('Configuración que se exporta');
  await expect(exportar).toContainText('SINTÉTICO');
  await expect(exportar.getByTestId('estado-par')).toHaveAttribute('data-estado', 'evidencia');
  await expect(exportar).toContainText('No: reservado, solo desde un estudio');
  await expect(page.getByTestId('contenido-archivos')).toContainText('SINTETICO_operaciones.csv');

  // ZIP con CSV para Excel en español.
  await exportar.getByRole('checkbox', { name: 'CSV para Excel en español' }).check();
  const [zip] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Descargar el ZIP del análisis' }).click(),
  ]);
  expect(zip.suggestedFilename()).toMatch(/^SINTETICO_.+\.zip$/);
  const rutaZip = testInfo.outputPath('analisis.zip');
  await zip.saveAs(rutaZip);
  expect((await readFile(rutaZip)).subarray(0, 2).toString()).toBe('PK');
  await expect(page.getByTestId('zip-descargado')).toContainText('SINTETICO_');

  // Informe HTML: se abre en una pestaña nueva, autocontenido y marcado como SINTÉTICO.
  await exportar.getByRole('button', { name: 'Generar el informe HTML', exact: true }).click();
  const listo = exportar.getByTestId('informe-listo');
  await expect(listo).toContainText('SINTETICO_informe.html');
  const [informe] = await Promise.all([
    context.waitForEvent('page'),
    listo.getByRole('link', { name: 'Abrir el informe en una pestaña nueva' }).click(),
  ]);
  await informe.waitForLoadState('domcontentloaded');
  await expect(informe.locator('body')).toContainText('SINTÉTICO');
  await informe.close();

  // run_config.json guardado desde el navegador → reproducir con la caché.
  const [rc] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Guardar solo el run_config.json' }).click(),
  ]);
  expect(rc.suggestedFilename()).toBe('SINTETICO_run_config.json');
  const rutaRc = testInfo.outputPath('SINTETICO_run_config.json');
  await rc.saveAs(rutaRc);
  const config = JSON.parse(await readFile(rutaRc, 'utf-8')) as Record<string, unknown>;
  expect(config.include_test).toBe(false);
  expect(typeof config.config_hash).toBe('string');

  const reproducir = page.getByTestId('reproducir');
  // Se sube desde memoria: Playwright no adjunta rutas con tildes (la carpeta de la prueba).
  await reproducir.getByTestId('entrada-run-config').setInputFiles(await archivoJson(rutaRc));
  await expect(reproducir).toContainText('SINTETICO_run_config.json');
  await reproducir.getByRole('button', { name: 'Reproducir y ver el resumen' }).click();
  const resumen = page.getByTestId('resumen-reproduccion');
  await expect(resumen).toContainText('Reproducido con las instantáneas de la caché local');
  await expect(resumen.getByTestId('estado-par')).toHaveAttribute('data-estado', 'evidencia');
  await expect(resumen).toContainText('No incluida');
  await expect(resumen.getByRole('table')).toContainText('Formación');
  await expect(resumen.getByRole('table')).toContainText('Validación');
  await expect(resumen.getByRole('table')).not.toContainText('Prueba');

  const [zipRep] = await Promise.all([
    page.waitForEvent('download'),
    reproducir.getByRole('button', { name: 'Reproducir y descargar el ZIP' }).click(),
  ]);
  expect(zipRep.suggestedFilename()).toMatch(/^SINTETICO_.+\.zip$/);
  await expect(page.getByTestId('zip-reproducido')).toBeVisible();

  // Estudio: ZIP e informe desde la lista.
  const nombre = `E2E exportación ${Date.now()}`;
  await page.evaluate(async (n) => {
    const estado = window.__lab!.store.getState() as {
      crearEstudio: (nombre: string) => Promise<unknown>;
    };
    await estado.crearEstudio(n);
  }, nombre);
  await page.getByRole('button', { name: 'Actualizar la lista' }).click();
  const estudios = page.getByTestId('estudios-exportables');
  await expect(estudios).toContainText(nombre);
  const [zipEstudio] = await Promise.all([
    page.waitForEvent('download'),
    estudios.getByRole('button', { name: `Descargar el ZIP del estudio ${nombre}` }).click(),
  ]);
  expect(zipEstudio.suggestedFilename()).toMatch(/\.zip$/);
  await estudios
    .getByRole('button', { name: `Generar el informe HTML del estudio ${nombre}` })
    .click();
  await expect(estudios.getByTestId('informe-listo')).toContainText(nombre);

  await capturar(page, 'exportacion-cointegrado-1280.png');
  await page.setViewportSize({ width: 768, height: 900 });
  const ancho = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(ancho).toBeLessThanOrEqual(768);
  await capturar(page, 'exportacion-cointegrado-768.png');

  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});

test('archivo no válido: la reproducción lo rechaza en español', async ({ page, baseURL }) => {
  const v = vigilarPagina(page, baseURL!);
  await abrirPestana(page, 'exportacion');
  const reproducir = page.getByTestId('reproducir');
  await reproducir.getByTestId('entrada-run-config').setInputFiles({
    name: 'run_config.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"esto": "no es un run_config"'),
  });
  await reproducir.getByRole('button', { name: 'Reproducir y ver el resumen' }).click();
  const alerta = reproducir.getByRole('alert');
  await expect(alerta).toContainText('No se pudo reproducir el archivo');
  await expect(alerta).toContainText('RUN_CONFIG_INVALIDO');
  await expect(page.getByTestId('resumen-reproduccion')).toHaveCount(0);
  // Las respuestas 4xx esperadas no cuentan como errores de la página.
  expect(v.errores.filter((e) => !/status of 4\d\d/.test(e))).toEqual([]);
  expect(v.externas).toEqual([]);
});

test('par descartado (correlado, no cointegrado): exporta con su estado, lo reproduce y rechaza un archivo editado', async ({
  page,
  baseURL,
}, testInfo) => {
  test.setTimeout(90_000);
  const v = vigilarPagina(page, baseURL!);
  await abrirPestana(page, 'exportacion');
  const demo = await prepararDemo(page, 'correlado_no_cointegrado');
  expect(demo.estado).not.toBe('evidencia');

  const exportar = page.getByTestId('exportar-analisis');
  await expect(exportar.getByTestId('estado-par')).not.toHaveAttribute('data-estado', 'evidencia');
  const [rc] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Guardar solo el run_config.json' }).click(),
  ]);
  const rutaRc = testInfo.outputPath('descartado_run_config.json');
  await rc.saveAs(rutaRc);
  const reproducir = page.getByTestId('reproducir');
  await reproducir.getByTestId('entrada-run-config').setInputFiles(await archivoJson(rutaRc));
  await reproducir.getByRole('button', { name: 'Reproducir y ver el resumen' }).click();
  const resumen = page.getByTestId('resumen-reproduccion');
  await expect(resumen).toContainText('Reproducido con las instantáneas de la caché local');
  await expect(resumen.getByTestId('estado-par')).toHaveAttribute('data-estado', demo.estado ?? '');
  if (!demo.estrategiaPermitida) {
    await expect(resumen).toContainText('resultado solo ilustrativo');
  }
  await capturar(page, 'exportacion-descartado-1280.png');

  // El mismo archivo con un umbral editado a mano: el hash ya no coincide y se rechaza.
  const editado = JSON.parse(await readFile(rutaRc, 'utf-8')) as {
    strategy: Record<string, unknown>;
  };
  editado.strategy.entry_z = 1.5;
  await reproducir.getByTestId('entrada-run-config').setInputFiles({
    name: 'run_config.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(editado)),
  });
  await reproducir.getByRole('button', { name: 'Reproducir y ver el resumen' }).click();
  await expect(reproducir.getByRole('alert')).toContainText('RUN_CONFIG_HASH_DISTINTO');
  await expect(page.getByTestId('resumen-reproduccion')).toHaveCount(0);
  // Solo la respuesta 400 esperada del archivo editado.
  expect(v.errores.filter((e) => !/status of 400/.test(e))).toEqual([]);
  expect(v.externas).toEqual([]);
});
