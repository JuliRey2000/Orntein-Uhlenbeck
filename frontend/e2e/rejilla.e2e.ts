/**
 * Rejilla de umbrales en la validación (fase 4, WP10d), en «5. Estrategia»: K = 20 con la
 * rejilla por defecto, el aviso de selección múltiple (el mayor de K resultados sobreajusta a
 * la validación), usar una celda SOLO con confirmación (cancelar no cambia nada), la
 * procedencia registrada y «Restaurar los umbrales por defecto», que la borra. A 1280, 768 y
 * 390 px.
 *
 * Usa window.__lab (solo con `npm run dev`). Sin red (G80) y sin include_test.
 */
import { expect, test, type Page } from '@playwright/test';

import { anchoDeVentana, capturar, PROHIBIDO, sinDesbordar, vigilarIncludeTest } from './fase4';
import { abrirPestana, prepararDemo, vigilarPagina } from './utilidades';

interface Estrategia {
  entry_z?: number;
  exit_z?: number;
  stop_z?: number;
}

/**
 * Umbrales efectivos y procedencia en el store (herramientas de desarrollo). El store guarda
 * solo los parámetros cambiados: un umbral ausente vale el de por defecto (2; 0,5; 3,5).
 */
function leerStore(page: Page) {
  return page.evaluate(() => {
    const s = window.__lab!.store.getState() as {
      config: { strategy?: Estrategia };
      registroUmbrales: { k_evaluated: number; pair_label: string } | null;
    };
    const e = s.config.strategy ?? {};
    return {
      entry_z: e.entry_z ?? 2,
      exit_z: e.exit_z ?? 0.5,
      stop_z: e.stop_z ?? 3.5,
      registro: s.registroUmbrales,
    };
  });
}

test('rejilla: K = 20, aviso de selección, usar con confirmación y restaurar', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const v = vigilarPagina(page, baseURL!);
  const conPrueba = vigilarIncludeTest(page);
  await abrirPestana(page, 'estrategia');
  const demo = await prepararDemo(page, 'cointegrado', 7, false);
  expect(demo.estrategiaPermitida).toBe(true);

  const antes = await leerStore(page);
  expect(antes).toMatchObject({ entry_z: 2, exit_z: 0.5, stop_z: 3.5, registro: null });

  // K con la rejilla por defecto: 5 entradas × 4 salidas con el stop actual.
  const k = page.getByTestId('k-rejilla');
  await expect(k).toContainText('K = 20 combinaciones');
  await page.getByTestId('calcular-rejilla').click();
  const resultado = page.getByTestId('resultado-rejilla');
  await expect(resultado).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('anuncio-umbrales')).toContainText(
    'Rejilla calculada: K = 20 combinaciones evaluadas en la validación.',
  );
  // Aviso de K: el mayor de K resultados sobreajusta a la validación.
  const aviso = resultado.getByTestId('aviso-seleccion-multiple');
  await expect(aviso).toBeVisible();
  await expect(aviso).toContainText('K = 20');
  await expect(aviso).toContainText(/sobreajusta a la validación/);
  await expect(resultado.getByTestId('mapa-rejilla')).toBeVisible();
  expect(await resultado.innerText()).not.toMatch(PROHIBIDO);
  // Calcular la rejilla no aplica nada.
  expect(await leerStore(page)).toEqual(antes);

  // Elegir una celda distinta de los umbrales actuales: entrada 2,5 y salida 0.
  const celda = resultado.getByRole('button', { name: /^Entrada ±2,5, salida ±0, stop ±3,5;/ });
  await celda.click();
  await expect(celda).toHaveAttribute('aria-pressed', 'true');
  const panel = resultado.getByTestId('celda-seleccionada');
  await expect(panel).toContainText('entrada ±2,5, salida ±0, stop ±3,5');

  // Cancelar el diálogo: nada cambia.
  await panel.getByTestId('usar-umbrales').click();
  const dialogo = page.getByTestId('dialogo-usar-umbrales');
  await expect(dialogo).toBeVisible();
  await expect(dialogo.getByRole('heading')).toHaveText('¿Usar estos umbrales en la estrategia?');
  await expect(dialogo.getByTestId('dialogo-aviso-seleccion')).toContainText('K = 20');
  await dialogo.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dialogo).toHaveCount(0);
  expect(await leerStore(page)).toEqual(antes);

  // Confirmar: se aplican y queda la procedencia.
  await panel.getByTestId('usar-umbrales').click();
  await expect(dialogo).toBeVisible();
  await dialogo.getByRole('button', { name: 'Usar estos umbrales', exact: true }).click();
  await expect(dialogo).toHaveCount(0);
  const anuncio = page.getByTestId('anuncio-umbrales');
  await expect(anuncio).toContainText(
    'Umbrales aplicados a la estrategia: entrada ±2,5, salida ±0, stop ±3,5.',
  );
  await expect(anuncio).toContainText('K = 20');
  const aplicados = await leerStore(page);
  expect(aplicados).toMatchObject({ entry_z: 2.5, exit_z: 0, stop_z: 3.5 });
  expect(aplicados.registro?.k_evaluated).toBe(20);
  await expect(page.getByTestId('procedencia-umbrales')).toContainText('K = 20');

  await capturar(page, 'rejilla-e2e-1280.png');

  // A 768 px: el mapa se desplaza dentro de su contenedor; nada desborda.
  await anchoDeVentana(page, 768);
  await expect(resultado.getByTestId('mapa-rejilla')).toBeVisible();
  await capturar(page, 'rejilla-e2e-768.png');

  // Restaurar: umbrales por defecto y sin procedencia.
  await page.getByTestId('restaurar-umbrales').click();
  await expect(anuncio).toContainText(
    'Umbrales restaurados a los valores por defecto (entrada ±2, salida ±0,5, stop ±3,5). Se borró la procedencia de la rejilla.',
  );
  expect(await leerStore(page)).toEqual(antes);
  await sinDesbordar(page, 768);

  // A 390 px (teléfono): la tarjeta «β fijo o recalibrado», con sus fórmulas, tampoco desborda
  // (antes la página medía 493 px: la columna de la rejilla no bajaba del ancho de la fórmula).
  await anchoDeVentana(page, 390);
  await expect(page.getByTestId('tarjeta-beta-recalibrado')).toBeVisible();
  await capturar(page, 'rejilla-e2e-390.png');

  expect(conPrueba).toEqual([]);
  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});
