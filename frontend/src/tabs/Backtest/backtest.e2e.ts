/**
 * Pestaña «6. Backtest y riesgo» en el navegador: estado vacío; par cointegrado (backtest
 * de formación y validación, métricas con ayuda, gráficos y operaciones; nunca la prueba);
 * par independiente (estrategia bloqueada); comparación entre pares como trabajo; y el
 * estudio: crear, ejecutar la prueba una vez con confirmación, cambiar parámetros después
 * (marca de contaminación) y el error PERIODO_DE_PRUEBA_RESERVADO. A 1280 y 768 px.
 */
import path from 'node:path';

import { expect, test, type Page, type Request } from '@playwright/test';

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

/** Registra los cuerpos enviados a la API para comprobar que nunca se pide la prueba. */
function vigilarIncludeTest(page: Page): string[] {
  const conPrueba: string[] = [];
  page.on('request', (r: Request) => {
    if (r.method() !== 'POST' || !r.url().includes('/api/')) return;
    if (r.url().includes('/test')) return; // la prueba de un estudio: única vía permitida
    const cuerpo = r.postData() ?? '';
    if (/"include_test"\s*:\s*true/.test(cuerpo)) conPrueba.push(r.url());
  });
  return conPrueba;
}

test('sin par: estado vacío que lleva a Universo', async ({ page, baseURL }) => {
  const v = vigilarPagina(page, baseURL!);
  await abrirPestana(page, 'backtest');
  await expect(page.getByTestId('estado-vacio')).toContainText(
    'Primero elige un par en Universo y datos',
  );
  await expect(page.getByTestId('boton-comparar')).toBeDisabled();
  await capturar(page, 'backtest-vacio-1280.png');
  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});

test('par cointegrado: formación y validación, métricas, gráficos y operaciones', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const v = vigilarPagina(page, baseURL!);
  const conPrueba = vigilarIncludeTest(page);
  await abrirPestana(page, 'backtest');
  await prepararDemo(page, 'cointegrado', 7, false);
  await page.getByTestId('boton-backtest').click();
  await expect(page.getByTestId('resultado-backtest')).toBeVisible();
  const vista = page.getByTestId('bt-validacion-vista');
  await expect(vista).toBeVisible();
  await expect(page.getByRole('radio', { name: /Validación/ })).toBeChecked();
  await expect(page.getByRole('radio', { name: /Prueba/ })).toHaveCount(0);
  await expect(vista.getByTestId('bt-validacion-sharpe')).toContainText('rf = 0');
  await expect(vista.getByTestId('bt-validacion-desglose')).toContainText('Préstamo de cortos');
  await expect(vista.locator('[data-testid="grafico"]')).toHaveCount(7);
  await expect(vista.locator('.js-plotly-plot')).toHaveCount(7);
  await expect(
    page.getByText('Avisos del análisis que afectan a la lectura del backtest'),
  ).toBeVisible();

  // Las fechas dibujadas no pasan del final de la validación.
  const max = await page.evaluate(() => {
    let m = '';
    for (const el of Array.from(document.querySelectorAll('#panel-backtest .js-plotly-plot'))) {
      for (const t of (el as unknown as { data?: { x?: unknown[] }[] }).data ?? []) {
        for (const x of t.x ?? []) if (typeof x === 'string' && x > m) m = x;
      }
    }
    return m;
  });
  const finValidacion = await page.evaluate(
    () =>
      (
        window.__lab!.store.getState() as {
          backtest: { segments: { validacion: { end: string } } };
        }
      ).backtest.segments.validacion.end,
  );
  expect(max <= finValidacion).toBe(true);

  // Cambiar a formación con el teclado.
  await page.getByRole('radio', { name: /Validación/ }).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('radio', { name: /Formación/ })).toBeChecked();
  await expect(page.getByTestId('bt-formacion-vista')).toContainText('dentro de muestra');
  await page.getByRole('radio', { name: /Validación/ }).check();

  const texto = (await page.locator('main').textContent()) ?? '';
  expect(texto).not.toMatch(PROHIBIDO);
  await page.evaluate(() => window.scrollTo(0, 0));
  await capturar(page, 'backtest-cointegrado-1280.png');
  await page.setViewportSize({ width: 768, height: 1000 });
  await esperarAncho(page, 768);
  await capturar(page, 'backtest-cointegrado-768.png');

  expect(conPrueba).toEqual([]);
  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});

test('par independiente: estrategia bloqueada con su motivo', async ({ page, baseURL }) => {
  test.setTimeout(90_000);
  const v = vigilarPagina(page, baseURL!);
  await abrirPestana(page, 'backtest');
  await prepararDemo(page, 'independientes', 7, true);
  await expect(page.getByTestId('backtest-bloqueado')).toContainText('OU');
  await expect(page.getByRole('radio')).toHaveCount(0);
  const texto = (await page.locator('main').textContent()) ?? '';
  expect(texto).not.toMatch(PROHIBIDO);
  await capturar(page, 'backtest-bloqueado-1280.png');
  await page.setViewportSize({ width: 768, height: 1000 });
  await esperarAncho(page, 768);
  await capturar(page, 'backtest-bloqueado-768.png');
  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});

test('comparación entre pares: trabajo con progreso y filas en el orden de la lista', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const v = vigilarPagina(page, baseURL!);
  const conPrueba = vigilarIncludeTest(page);
  await abrirPestana(page, 'backtest');
  await prepararDemo(page, 'cointegrado', 7, false);
  await page.getByTestId('anadir-par-actual').click();
  await page.getByRole('combobox', { name: 'Escenario SINTÉTICO' }).selectOption('independientes');
  await page.getByTestId('anadir-sintetico').click();
  await expect(page.getByTestId('lista-comparacion').getByRole('listitem')).toHaveCount(2);
  const capital = page.getByRole('textbox', { name: 'Capital inicial del par 2' });
  await capital.fill('5000');
  await capital.press('Enter');
  await page.getByTestId('boton-comparar').click();
  const resultado = page.getByTestId('resultado-comparacion');
  await expect(resultado).toBeVisible();
  const filas = resultado.getByRole('table').locator('tbody tr');
  await expect(filas).toHaveCount(2);
  await expect(filas.nth(0)).toContainText('SINT-U99E3B79F-A');
  await expect(filas.nth(1)).toContainText('5.000,00 USD');
  await expect(filas.nth(1)).toContainText('estrategia bloqueada');
  await page.locator('#bt-comparar').scrollIntoViewIfNeeded();
  await capturar(page, 'backtest-comparacion-1280.png');
  expect(conPrueba).toEqual([]);
  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});

test('estudio: prueba una sola vez, contaminación y periodo reservado', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const v = vigilarPagina(page, baseURL!);
  const conPrueba = vigilarIncludeTest(page);
  // Semilla nueva en cada ejecución: un estudio por par y sin pruebas vistas de antes.
  const semilla = 1000 + (Date.now() % 50_000);
  await abrirPestana(page, 'backtest');
  await prepararDemo(page, 'cointegrado', semilla, false);

  await page.getByRole('textbox', { name: /Nombre del estudio/ }).fill('Estudio e2e');
  await page.getByTestId('boton-crear-estudio').click();
  const activo = page.getByTestId('estudio-activo');
  await expect(activo).toBeVisible();
  await expect(activo.getByTestId('estado-prueba')).toContainText('aún no se ha ejecutado');

  // Mientras la prueba está reservada, ver ese periodo fuera del estudio da un error explicado.
  await page.evaluate(() =>
    (
      window.__lab!.store.getState() as unknown as {
        setAnalisis: (c: object) => void;
      }
    ).setAnalisis({ split: { train: 0.6, validation: 0.3, test: 0.1 } }),
  );
  await page.getByTestId('boton-backtest').click();
  const explicacion = page.locator('#bt-ejecutar').getByTestId('explicacion-reservado');
  await expect(explicacion).toContainText('Estudio e2e');
  await expect(page.locator('#bt-ejecutar').getByTestId('mensaje-error')).toHaveAttribute(
    'data-codigo',
    'PERIODO_DE_PRUEBA_RESERVADO',
  );
  await page.evaluate(() =>
    (
      window.__lab!.store.getState() as unknown as {
        restablecerConfig: (s: string) => void;
      }
    ).restablecerConfig('analysis'),
  );

  // Diálogo de la prueba: Escape cancela; después se confirma.
  await activo.getByTestId('boton-prueba').click();
  const dialogo = page.getByTestId('dialogo-prueba');
  await expect(dialogo).toBeVisible();
  await expect(dialogo).toContainText('una sola vez');
  await expect(dialogo.getByRole('button', { name: 'Cancelar' })).toBeFocused();
  await capturar(page, 'backtest-dialogo-prueba-1280.png');
  await page.keyboard.press('Escape');
  await expect(dialogo).toHaveCount(0);
  await activo.getByTestId('boton-prueba').click();
  await page.getByRole('button', { name: 'Sí, ejecutar la prueba una vez' }).click();
  const resultado = page.getByTestId('resultado-prueba');
  await expect(resultado).toBeVisible();
  await expect(resultado).toContainText('Prueba no contaminada');
  await expect(resultado.getByTestId('prueba-vista')).toBeVisible();

  // Cambiar un parámetro en «5. Estrategia» y aplicarlo al estudio: queda contaminado.
  await page.getByRole('tab', { name: /5\. Estrategia/ }).click();
  const entrada = page.getByRole('textbox', { name: 'Entrada', exact: true });
  await entrada.fill('2,5');
  await entrada.press('Enter');
  await page.getByRole('tab', { name: /6\. Backtest y riesgo/ }).click();
  await page.getByTestId('boton-aplicar-cambios').click();
  const cambios = page.getByTestId('dialogo-cambios');
  await expect(cambios).toContainText('La prueba quedará contaminada para siempre');
  await cambios.getByRole('button', { name: 'Sí, cambiar y contaminar la prueba' }).click();
  await expect(page.getByTestId('marca-contaminada')).toContainText('PRUEBA CONTAMINADA');
  await expect(resultado.getByTestId('resultado-contaminado')).toContainText('PRUEBA CONTAMINADA');
  await expect(resultado).not.toContainText('Prueba no contaminada');
  await page.getByTestId('marca-contaminada').scrollIntoViewIfNeeded();
  await capturar(page, 'backtest-estudio-contaminado-1280.png');
  await page.setViewportSize({ width: 768, height: 1000 });
  await esperarAncho(page, 768);
  await capturar(page, 'backtest-estudio-contaminado-768.png');

  const texto = (await page.locator('main').textContent()) ?? '';
  expect(texto).not.toMatch(PROHIBIDO);
  expect(conPrueba).toEqual([]);
  // El 400 del periodo reservado aparece en la consola como recurso fallido (esperado).
  expect(v.errores.filter((e) => !/status of 400/.test(e))).toEqual([]);
  expect(v.externas).toEqual([]);
});
