/**
 * Ranking del universo en el navegador (fase 4, WP10d), solo con clics en la interfaz:
 *
 *   3. Cointegración → «Universo SINTÉTICO de demostración (14 series)» → calcular el ranking
 *   (trabajo en segundo plano) → familia del universo con m = 2 × 91 = 182 → pares ✅ y un
 *   descarte visible con su causa → ZIP SINTETICO_ranking_<hash8>.zip → «Analizar este par»:
 *   el par se analiza con la MISMA m y el aviso de selección → 8. Exportación: el ranking se
 *   descarga también desde allí.
 *
 * Sin red (G80): toda petición va a la API local; ninguna pide la prueba (include_test). A 1280
 * px y a 768 px sin desplazamiento horizontal.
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
  visibleEnSuTabla,
} from './fase4';
import { abrirPestana, AVISO, vigilarPagina } from './utilidades';

test('universo SINTÉTICO de 14 series: ranking, descarte con su causa y «Analizar este par»', async ({
  page,
  baseURL,
}, testInfo) => {
  test.setTimeout(360_000);
  const v = vigilarPagina(page, baseURL!);
  const conPrueba = vigilarIncludeTest(page);
  await abrirPestana(page, 'cointegracion');
  const seccion = page.locator('#coint-ranking');
  await expect(seccion.getByRole('heading', { name: 'Ranking del universo' })).toBeVisible();

  // 1. Universo: las 14 series SINTÉTICAS de demostración.
  await seccion.getByTestId('anadir-universo-sintetico').click();
  await expect(seccion.getByTestId('contador-universo')).toContainText('14');

  // 2. Calcular (con la confirmación de duración si la pide).
  await seccion.getByTestId('calcular-ranking').click();
  const confirmar = page.getByTestId('confirmar-ranking-largo');
  const progreso = seccion.getByTestId('progreso-ranking');
  const resultado = seccion.getByTestId('resultado-ranking');
  await expect(confirmar.or(progreso).or(resultado).first()).toBeVisible();
  if (await confirmar.isVisible()) {
    await confirmar.getByRole('button', { name: 'Calcular igualmente' }).click();
  }
  await expect(resultado).toBeVisible({ timeout: 300_000 });

  // 3. Resultado: 91 pares evaluados, familia del universo m = 182, solo pares ✅ en la tabla.
  await expect(resultado.getByRole('heading', { level: 4 })).toContainText('de 91 evaluados');
  const mFamilia = resultado.getByTestId('m-familia');
  await expect(mFamilia).toHaveText('2 × 91 = 182');
  await expect(resultado.getByTestId('aviso-orden-ranking')).toBeVisible();
  const filas = resultado.getByTestId('tabla-ranking').getByTestId('fila-ranking');
  // SINT-UNI con semilla 7: 5 pares ✅, los 5 cointegrados por construcción (MATEMATICAS §5.6).
  await expect(filas).toHaveCount(5);

  // Un descarte visible con su causa.
  const descartes = resultado.getByTestId('tabla-descartes');
  const descarte = descartes.getByTestId('fila-descarte').first();
  await expect(descarte).toBeVisible();
  const causas = descarte.getByTestId('causas-descarte').getByRole('listitem');
  expect(await causas.count()).toBeGreaterThan(0);
  await expect(causas.first()).not.toBeEmpty();
  await expect(descarte.getByRole('button', { name: /^Analizar este par: / })).toBeVisible();

  // Sin lenguaje promocional y con el aviso educativo.
  expect(await resultado.innerText()).not.toMatch(PROHIBIDO);
  await expect(page.getByTestId('aviso-educativo')).toContainText(AVISO);

  // ZIP del ranking: prefijo SINTETICO_ y el hash del ranking en el nombre.
  const zip = await descargar(page, () => resultado.getByTestId('descargar-ranking').click());
  const nombreZip = zip.suggestedFilename();
  expect(nombreZip).toMatch(/^SINTETICO_ranking_[0-9a-f]{8}\.zip$/);
  const ruta = testInfo.outputPath('ranking.zip');
  await zip.saveAs(ruta);
  expect((await readFile(ruta)).subarray(0, 2).toString()).toBe('PK');
  await expect(resultado.getByTestId('descarga-ranking')).toContainText(nombreZip);
  const hash8 = /_([0-9a-f]{8})\.zip$/.exec(nombreZip)![1]!;

  // A 1280 px la tabla cabe entera, con «Prueba (solo estudio)» y las acciones (H59); con el
  // desglose s₁…s₆ se desplaza, pero la columna de acciones queda fija a la derecha.
  const tablaRanking = resultado.getByTestId('tabla-ranking');
  expect(await tablasQueNoCaben(tablaRanking)).toEqual([]);
  await visibleEnSuTabla(tablaRanking.getByRole('columnheader', { name: /Prueba/ }));
  await visibleEnSuTabla(filas.first().getByRole('button', { name: /^Analizar este par: / }));
  await capturar(page, 'ranking-e2e-1280.png');
  const casillaDesglose = resultado.getByRole('checkbox', { name: /desglose del puntaje/ });
  await casillaDesglose.check();
  await visibleEnSuTabla(filas.first().getByRole('button', { name: /^Analizar este par: / }));
  await visibleEnSuTabla(filas.first().getByRole('button', { name: /^Crear estudio: / }));
  await casillaDesglose.uncheck();

  // 4. «Analizar este par» con el primero del ranking: misma m y aviso de selección.
  const primera = filas.first();
  const par = (await primera.getByTestId('par-ranking').innerText()).trim();
  await primera.getByRole('button', { name: /^Analizar este par: / }).click();
  await expect(resultado.getByTestId('fila-abierta')).toContainText('m = 182');
  const familia = page.getByTestId('familia-ranking');
  await expect(familia).toBeVisible({ timeout: 60_000 });
  await expect(familia).toContainText('Familia del ranking: m = 182');
  await expect(familia).toContainText(`(ranking ${hash8}…)`);
  const seleccion = page.getByTestId('registro-seleccion');
  await expect(seleccion).toContainText('Este par se eligió en un ranking de 91 pares (puesto 1)');
  await expect(seleccion).toContainText('su validación ya se usó para elegirlo');
  // El estado del par es el del ranking (✅ con la misma corrección).
  await expect(page.getByTestId('estado-analisis')).toContainText('Evidencia de cointegración');
  await expect(page.getByTestId('cabecera-par')).toContainText(par.split('/')[0]!.trim());

  // 5. 8. Exportación: el ranking terminado se descarga también desde allí.
  await page.getByRole('tab', { name: /^8\. Exportación/ }).click();
  const rankings = page.getByTestId('rankings-exportables');
  const fila = rankings.getByTestId('ranking-exportable').first();
  await expect(fila).toContainText('Ranking de 14 series');
  await expect(fila.getByTestId('etiqueta-sintetico')).toBeVisible();
  // Su hash, m y clasificados lo distinguen de otros rankings del mismo universo, y está marcado
  // como el que se ve en la pestaña 3 (H60).
  await expect(fila.getByTestId('detalle-ranking')).toHaveText(
    `ranking ${hash8} · 5 pares clasificados de 91 · m = 182`,
  );
  await expect(fila.getByTestId('ranking-visto')).toBeVisible();
  const zip8 = await descargar(page, () =>
    fila.getByRole('button', { name: /^Descargar el ZIP del ranking: / }).click(),
  );
  expect(zip8.suggestedFilename()).toMatch(/^SINTETICO_ranking_[0-9a-f]{8}\.zip$/);
  await expect(rankings.getByTestId('zip-ranking-descargado')).toContainText('SINTETICO_ranking_');

  // 6. A 768 px: nada desborda (las tablas anchas se desplazan dentro de su contenedor).
  await anchoDeVentana(page, 768);
  await expect(rankings).toBeVisible();
  await page.getByRole('tab', { name: /^3\. Cointegración/ }).click();
  await expect(resultado).toBeVisible();
  await sinDesbordar(page, 768);
  await expect(
    resultado.getByTestId('tabla-ranking').getByRole('button', { name: /^Analizar este par: / }),
  ).toHaveCount(5);
  await capturar(page, 'ranking-e2e-768.png');

  expect(conPrueba).toEqual([]);
  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});
