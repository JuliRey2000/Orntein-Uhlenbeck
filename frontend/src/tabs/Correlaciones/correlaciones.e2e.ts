/**
 * Pestaña «2. Correlaciones» en el navegador: estado vacío, par cointegrado e
 * independiente (valores iguales a los de la API), ventana configurable, filtro opcional
 * y el ejemplo pedagógico SINTÉTICO lado a lado, a 1280 y 768 px.
 */
import path from 'node:path';

import { expect, test, type Page, type Response } from '@playwright/test';

import { abrirPestana, prepararDemo, vigilarPagina } from '../../../e2e/utilidades';

const CAPTURAS = process.env.E2E_CAPTURAS;

async function capturar(page: Page, nombre: string) {
  if (CAPTURAS) await page.screenshot({ path: path.join(CAPTURAS, nombre), fullPage: true });
}

/** Número con dos decimales y coma, como lo muestra la interfaz (sin «-0,00»). */
function dosDecimales(x: number): string {
  const t = x.toFixed(2).replace('.', ',');
  return t === '-0,00' ? '0,00' : t;
}

/** Entero con punto de miles también en 4 cifras (1.499), como @/lib/format. */
function entero(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/**
 * Las fórmulas de «Tres preguntas distintas» caben enteras en su tarjeta. Revisión UX de la
 * fase 3: con el panel de descarte al lado (tras analizar), a 1280 px se leía «X_t esta…».
 */
async function formulasEnteras(page: Page) {
  for (const c of ['correlacion', 'cointegracion', 'aptitud_ou']) {
    const tarjeta = page.getByTestId(`concepto-${c}`);
    await expect(tarjeta).toBeVisible();
    const { visible, total } = await tarjeta
      .getByTestId('formula')
      .evaluate((el) => ({ visible: el.clientWidth, total: el.scrollWidth }));
    expect(total, `fórmula de ${c} recortada`).toBeLessThanOrEqual(visible + 1);
  }
}

const esCorrelaciones = (r: Response) =>
  r.url().endsWith('/api/correlations') && r.request().method() === 'POST';

test('sin par: tres conceptos, estado vacío y filtro desactivado', async ({ page, baseURL }) => {
  const v = vigilarPagina(page, baseURL!);
  await abrirPestana(page, 'correlaciones');
  await formulasEnteras(page);
  const vacio = page.getByTestId('estado-vacio');
  await expect(vacio).toContainText('Primero elige un par en Universo y datos');
  const filtro = page.getByTestId('filtro-correlacion');
  await expect(filtro.getByRole('checkbox')).not.toBeChecked();
  await expect(filtro.getByLabel('Correlación mínima', { exact: true })).toBeDisabled();
  await capturar(page, 'correlaciones-vacio-1280.png');
  await vacio.getByRole('button', { name: 'Ir a 1. Universo y datos' }).click();
  await expect(page).toHaveURL(/#universo$/);
  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});

test('par cointegrado: matrices con n, ventana configurable y ejemplo lado a lado', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(90_000);
  const v = vigilarPagina(page, baseURL!);
  await abrirPestana(page, 'correlaciones');
  const primera = page.waitForResponse(esCorrelaciones);
  await prepararDemo(page, 'cointegrado', 7, false);
  const respuesta = await primera;
  const cuerpo = respuesta.request().postDataJSON() as { window: number; pair: number[] };
  expect(cuerpo.window).toBe(63);
  expect(cuerpo.pair).toEqual([0, 1]);
  const datos = (await respuesta.json()) as { pearson: number[][]; nobs: number[][] };
  const rho = datos.pearson[0]![1]!;
  const n = datos.nobs[0]![1]!;

  const resultados = page.getByTestId('resultados-correlacion');
  await expect(resultados).toBeVisible();
  await expect(page.getByTestId('panel-lateral')).toBeVisible();
  await formulasEnteras(page);
  await expect(page.getByTestId('mapas-calor').getByTestId('grafico')).toHaveCount(2);
  const tabla = page.getByRole('table', { name: /Correlación de cada par de series/ });
  await expect(tabla).toContainText(dosDecimales(rho));
  await expect(tabla).toContainText(entero(n));
  await expect(resultados).toContainText('Correlación móvil de 63 sesiones');

  // Ventana de 126 sesiones: se vuelve a pedir con la nueva ventana.
  const segunda = page.waitForResponse(esCorrelaciones);
  const ventana = page.getByLabel('Ventana de la correlación móvil', { exact: true });
  await ventana.fill('126');
  await ventana.press('Enter');
  expect(((await segunda).request().postDataJSON() as { window: number }).window).toBe(126);
  await expect(resultados).toContainText('Correlación móvil de 126 sesiones');
  await page.waitForTimeout(500);
  await capturar(page, 'correlaciones-cointegrado-1280.png');

  // Ejemplo pedagógico: dos pares SINTÉTICOS, sin cambiar el par actual.
  await page.getByRole('button', { name: 'Generar el ejemplo' }).click();
  const ejemplo = page.getByTestId('ejemplo-pedagogico');
  await expect(ejemplo).toBeVisible();
  await expect(ejemplo.getByTestId('ejemplo-correlado_no_cointegrado')).toContainText(
    'Muy correlacionados, pero NO cointegrados',
  );
  await expect(ejemplo.getByTestId('ejemplo-cointegrado_baja_correlacion')).toContainText(
    'Cointegrados, con correlación baja',
  );
  await expect(ejemplo.getByTestId('ejemplo-correlado_no_cointegrado')).not.toContainText(
    'Vida media',
  );

  // Filtro opcional: activarlo cambia la configuración (y borra el análisis).
  const filtro = page.getByTestId('filtro-correlacion');
  await filtro.getByRole('checkbox').check();
  await expect(filtro.getByLabel('Correlación mínima', { exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Restablecer el filtro' })).toBeVisible();
  await page.getByRole('button', { name: 'Restablecer el filtro' }).click();
  await expect(filtro.getByRole('checkbox')).not.toBeChecked();

  await page.setViewportSize({ width: 768, height: 900 });
  await expect(resultados).toBeVisible();
  // Plotly se redimensiona con un ResizeObserver: se espera a que termine.
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(768);
  await page.waitForTimeout(500);
  await capturar(page, 'correlaciones-cointegrado-768.png');
  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});

test('par independiente: la interfaz muestra la correlación que calcula la API', async ({
  page,
  baseURL,
}) => {
  const v = vigilarPagina(page, baseURL!);
  await abrirPestana(page, 'correlaciones');
  const primera = page.waitForResponse(esCorrelaciones);
  await prepararDemo(page, 'independientes', 7, false);
  const datos = (await (await primera).json()) as { pearson: number[][]; synthetic: boolean };
  expect(datos.synthetic).toBe(true);
  const rho = datos.pearson[0]![1]!;
  expect(Math.abs(rho)).toBeLessThan(0.3);
  const tabla = page.getByRole('table', { name: /Correlación de cada par de series/ });
  await expect(tabla).toContainText(dosDecimales(rho));
  await expect(page.getByTestId('grafico').first()).toHaveAttribute('data-sintetico', 'true');
  await page.waitForTimeout(500);
  await capturar(page, 'correlaciones-independientes-1280.png');
  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});

test('ejemplo pedagógico: no dibuja la prueba, tampoco la de un estudio pendiente (G107)', async ({
  page,
  baseURL,
}) => {
  // Revisión de la fase 3 (ronda 2): el ejemplo pedía /api/correlations sin división y
  // mostraba hasta el final de los datos aunque un estudio del par (70/20/10) tuviera la
  // prueba sin ejecutar. Semilla propia (31) para no tocar los pares de las demás pruebas.
  // (Con un estudio cuya prueba empieza antes del final de la validación por defecto, el
  // análisis del ejemplo responde 400 PERIODO_DE_PRUEBA_RESERVADO: ver la prueba de G119.)
  test.setTimeout(90_000);
  const v = vigilarPagina(page, baseURL!);
  await abrirPestana(page, 'correlaciones');
  type Meta = { asset: { provider: string; symbol: string }; snapshot_id: string };
  const generado = await page.request.post('/api/data/synthetic', {
    data: { scenario: 'correlado_no_cointegrado', seed: 31 },
  });
  expect(generado.ok()).toBe(true);
  const { a, b } = (await generado.json()) as { a: Meta; b: Meta };
  const ref = (m: Meta) => ({
    provider: m.asset.provider,
    symbol: m.asset.symbol,
    snapshot_id: m.snapshot_id,
  });
  const creado = await page.request.post('/api/studies', {
    data: {
      config: {
        pair: { a: ref(a), b: ref(b) },
        analysis: { split: { train: 0.7, validation: 0.2, test: 0.1 } },
      },
      name: 'Reserva e2e',
    },
  });
  expect(creado.status()).toBe(201);
  const estudio = (await creado.json()) as {
    study: { id: string; config: { frozen_split: { test_start: string } } };
  };
  const inicioPrueba = estudio.study.config.frozen_split.test_start;
  try {
    const semilla = page.getByLabel('Semilla', { exact: true });
    await semilla.fill('31');
    await semilla.press('Enter');
    const respuestas: Response[] = [];
    page.on('response', (r) => {
      if (esCorrelaciones(r)) respuestas.push(r);
    });
    await page.getByRole('button', { name: 'Generar el ejemplo' }).click();
    const columna = page.getByTestId('ejemplo-correlado_no_cointegrado');
    await expect(columna.locator('.js-plotly-plot')).toHaveCount(2);
    await expect.poll(() => respuestas.length).toBe(2);
    const fines: Record<string, string> = {};
    for (const r of respuestas) {
      const cuerpo = r.request().postDataJSON() as { split: unknown; series: { symbol: string }[] };
      expect(cuerpo.split).toEqual({ train: 0.6, validation: 0.2, test: 0.2 });
      const datos = (await r.json()) as {
        shown_end: string | null;
        reserved_note: string | null;
        normalized: { dates: string[] };
      };
      expect(datos.shown_end).not.toBeNull();
      expect(datos.normalized.dates.at(-1)).toBe(datos.shown_end);
      fines[cuerpo.series[0]!.symbol] = datos.shown_end!;
      expect(datos.reserved_note).toContain('está reservado');
      if (cuerpo.series[0]!.symbol === a.asset.symbol) {
        expect(datos.shown_end! < inicioPrueba).toBe(true);
      }
    }
    await expect(columna.getByTestId('nota-prueba-reservada-ejemplo')).toContainText(
      `estos datos terminan al final de la validación (${fines[a.asset.symbol]})`,
    );
    await expect(columna).toContainText('se sombrea como reservado, sin datos');
    // Lo que Plotly tiene dibujado en la columna no pasa del corte.
    const fechas = await columna.evaluate((el) =>
      Array.from(
        el.querySelectorAll<HTMLElement & { data?: { x?: unknown[]; customdata?: unknown[] }[] }>(
          '.js-plotly-plot',
        ),
      )
        .flatMap((g) => g.data ?? [])
        .flatMap((t) => [...(t.x ?? []), ...(t.customdata ?? [])])
        .filter((x): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}/.test(x)),
    );
    expect(fechas.length).toBeGreaterThan(0);
    expect(fechas.filter((f) => f > fines[a.asset.symbol]!)).toEqual([]);
    await capturar(page, 'correlaciones-ejemplo-reservado-1280.png');
  } finally {
    await page.request.delete(`/api/studies/${estudio.study.id}`);
  }
  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});

test('ejemplo pedagógico: con la prueba de un estudio antes de la validación, la columna se recorta y explica (G119)', async ({
  page,
  baseURL,
}) => {
  // Revisión de la fase 3 (ronda 4): con un estudio 50/20/30 pendiente sobre uno de los pares,
  // el análisis de ese par responde 400 PERIODO_DE_PRUEBA_RESERVADO y el ejemplo fallaba
  // entero, también la columna del otro par. Semilla propia (33).
  test.setTimeout(90_000);
  const v = vigilarPagina(page, baseURL!);
  await abrirPestana(page, 'correlaciones');
  type Meta = { asset: { provider: string; symbol: string }; snapshot_id: string };
  const generado = await page.request.post('/api/data/synthetic', {
    data: { scenario: 'cointegrado_baja_correlacion', seed: 33 },
  });
  expect(generado.ok()).toBe(true);
  const { a, b } = (await generado.json()) as { a: Meta; b: Meta };
  const ref = (m: Meta) => ({
    provider: m.asset.provider,
    symbol: m.asset.symbol,
    snapshot_id: m.snapshot_id,
  });
  const creado = await page.request.post('/api/studies', {
    data: {
      config: {
        pair: { a: ref(a), b: ref(b) },
        analysis: { split: { train: 0.5, validation: 0.2, test: 0.3 } },
      },
      name: 'Reserva 50/20/30 e2e',
    },
  });
  expect(creado.status()).toBe(201);
  const estudio = (await creado.json()) as {
    study: { id: string; config: { frozen_split: { test_start: string } } };
  };
  const inicioPrueba = estudio.study.config.frozen_split.test_start;
  try {
    const semilla = page.getByLabel('Semilla', { exact: true });
    await semilla.fill('33');
    await semilla.press('Enter');
    await page.getByRole('button', { name: 'Generar el ejemplo' }).click();
    // La columna del otro par, completa.
    const otra = page.getByTestId('ejemplo-correlado_no_cointegrado');
    await expect(otra.locator('.js-plotly-plot')).toHaveCount(2);
    await expect(otra).toContainText('p ajustado (Engle–Granger)');
    // La del estudio: correlación, gráficos recortados y por qué no hay análisis.
    const columna = page.getByTestId('ejemplo-cointegrado_baja_correlacion');
    await expect(columna.locator('.js-plotly-plot')).toHaveCount(2);
    await expect(columna.getByTestId('ejemplo-analisis-reservado')).toContainText(
      `El estudio «Reserva 50/20/30 e2e» (${a.asset.symbol} y ${b.asset.symbol}) aún no ejecutó su prueba, que empieza el ${inicioPrueba}.`,
    );
    await expect(columna).not.toContainText('p ajustado (Engle–Granger)');
    await expect(columna).toContainText(
      `Desde el ${inicioPrueba} se sombrea como prueba reservada`,
    );
    await expect(page.getByText('No se pudo preparar el ejemplo')).toHaveCount(0);
    const dibujado = await columna.evaluate((el) =>
      Array.from(
        el.querySelectorAll<
          HTMLElement & {
            data?: { x?: unknown[] }[];
            layout?: { annotations?: { hovertext?: string; x?: unknown }[] };
          }
        >('.js-plotly-plot'),
      ).map((g) => ({
        fechas: (g.data ?? [])
          .flatMap((t) => t.x ?? [])
          .filter((x): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}/.test(x)),
        // En una columna estrecha el texto se abrevia («Prueba»); el completo queda en hovertext.
        prueba: (g.layout?.annotations ?? []).find((n) => n.hovertext === 'Prueba (reservada)')?.x,
      })),
    );
    const fechas = dibujado.flatMap((d) => d.fechas);
    expect(fechas.length).toBeGreaterThan(0);
    expect(fechas.filter((f) => f >= inicioPrueba)).toEqual([]);
    expect(String(dibujado[0]?.prueba)).toBe(inicioPrueba);
    await capturar(page, 'correlaciones-ejemplo-estudio-50-1280.png');
  } finally {
    await page.request.delete(`/api/studies/${estudio.study.id}`);
  }
  // El 400 del análisis del par reservado es esperado (la consola lo registra).
  expect(v.errores.filter((e) => !/status of 400/.test(e))).toEqual([]);
  expect(v.externas).toEqual([]);
});

test('explorador: si corta la prueba pendiente de un estudio de una serie añadida, lo dice (G115)', async ({
  page,
  baseURL,
}) => {
  // Revisión de la fase 3 (ronda 3): con las series de un par con un estudio pendiente
  // añadidas a la matriz, todo terminaba antes de su prueba (bien), pero se sombreaba
  // «Validación» sin datos, «Prueba (reservada)» con las fechas de la división del análisis,
  // y n y la ρ se rotulaban «de formación y validación». Semilla propia (4315).
  test.setTimeout(90_000);
  const v = vigilarPagina(page, baseURL!);
  await abrirPestana(page, 'correlaciones');
  type Meta = { asset: { provider: string; symbol: string }; snapshot_id: string };
  const generado = await page.request.post('/api/data/synthetic', {
    data: { scenario: 'cointegrado', seed: 4315 },
  });
  expect(generado.ok()).toBe(true);
  const { a, b } = (await generado.json()) as { a: Meta; b: Meta };
  const ref = (m: Meta) => ({
    provider: m.asset.provider,
    symbol: m.asset.symbol,
    snapshot_id: m.snapshot_id,
  });
  const creado = await page.request.post('/api/studies', {
    data: {
      config: {
        pair: { a: ref(a), b: ref(b) },
        analysis: { split: { train: 0.5, validation: 0.2, test: 0.3 } },
      },
      name: 'Reserva G115',
    },
  });
  expect(creado.status()).toBe(201);
  const estudio = (await creado.json()) as {
    study: { id: string; config: { frozen_split: { test_start: string; test_end: string } } };
  };
  const { test_start: inicio, test_end: fin } = estudio.study.config.frozen_split;
  try {
    await prepararDemo(page, 'independientes', 4315, false);
    const resultados = page.getByTestId('resultados-correlacion');
    await expect(resultados).toBeVisible();
    await page.getByRole('button', { name: 'Ver las series de la caché' }).click();
    const lista = page.getByTestId('series-extra');
    await lista.locator('li', { hasText: a.asset.symbol }).getByRole('checkbox').check();
    // La respuesta con las cuatro series (la de tres puede llegar después de marcar B).
    const ultima = page.waitForResponse(
      (r) =>
        esCorrelaciones(r) &&
        (r.request().postDataJSON() as { series: unknown[] }).series.length === 4,
    );
    await lista.locator('li', { hasText: b.asset.symbol }).getByRole('checkbox').check();
    const datos = (await (await ultima).json()) as {
      shown_end: string;
      split: { validation_end: string };
      reserved_study: { name: string; pair: string[]; test_start: string } | null;
    };
    expect(datos.reserved_study).toMatchObject({
      name: 'Reserva G115',
      pair: [a.asset.symbol, b.asset.symbol],
      test_start: inicio,
    });
    expect(datos.shown_end < inicio && inicio <= datos.split.validation_end).toBe(true);
    const corte = datos.shown_end;
    const panel = page.getByTestId('panel-correlaciones');
    await expect(panel).toContainText(
      `días comunes hasta el ${corte} (el estudio «Reserva G115» (${a.asset.symbol} y ${b.asset.symbol}) reserva su prueba desde el ${inicio})`,
    );
    await expect(resultados).toContainText(
      `La línea discontinua es la correlación hasta el ${corte}`,
    );
    await expect(panel).not.toContainText('formación y validación');
    // Lo dibujado: nada después del corte, la validación sombreada solo hasta él y la prueba
    // reservada desde la del estudio.
    const leer = () =>
      resultados.evaluate((el) =>
        Array.from(
          el.querySelectorAll<
            HTMLElement & {
              data?: { x?: unknown[] }[];
              layout?: {
                shapes?: { type?: string; x0?: string; x1?: string }[];
                annotations?: { hovertext?: string; x?: string }[];
              };
            }
          >('.js-plotly-plot'),
        ).map((g) => ({
          fechas: (g.data ?? [])
            .flatMap((t) => t.x ?? [])
            .filter((x): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}/.test(x)),
          rect: (g.layout?.shapes ?? []).filter((s) => s.type === 'rect').map((s) => [s.x0, s.x1]),
          // `hovertext` lleva el texto completo también si el gráfico estrecho lo abrevia.
          prueba: (g.layout?.annotations ?? []).find((a) => a.hovertext === 'Prueba (reservada)')
            ?.x,
        })),
      );
    await expect
      .poll(async () => (await leer()).filter((g) => g.prueba === inicio).length)
      .toBeGreaterThanOrEqual(3);
    const graficos = await leer();
    const conFechas = graficos.filter((g) => g.fechas.length > 0);
    expect(conFechas.length).toBeGreaterThanOrEqual(3);
    for (const g of conFechas) {
      expect(g.fechas.filter((f) => f > corte)).toEqual([]);
      expect(g.prueba).toBe(inicio);
      expect(g.rect.at(-1)).toEqual([inicio, fin]);
      for (const [x0, x1] of g.rect.slice(0, -1)) expect(x1! <= corte && x0! <= corte).toBe(true);
    }
    await page.waitForTimeout(500);
    await capturar(page, 'correlaciones-corte-estudio-1280.png');
  } finally {
    await page.request.delete(`/api/studies/${estudio.study.id}`);
  }
  expect(v.errores).toEqual([]);
  expect(v.externas).toEqual([]);
});
