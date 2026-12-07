/**
 * Utilidades de las pruebas de navegador de la fase 4 (ranking del universo, avance por
 * ventanas y rejilla de umbrales). Sin red (G80): la API y la interfaz son locales y
 * `vigilarPagina` anota cualquier petición a otro origen.
 */
import path from 'node:path';

import { expect, type Download, type Locator, type Page, type Request } from '@playwright/test';

const CAPTURAS = process.env.E2E_CAPTURAS;

/** Lenguaje promocional prohibido (§17). */
export const PROHIBIDO =
  /estrategia ganadora|par rentable|cointegración garantizada|\bfunciona\b|\brentable\b|oportunidad|valor justo de|mejor par/i;

/**
 * Anota las peticiones a la API que piden el periodo de prueba (`include_test: true`). Fuera
 * de un estudio no puede haber ninguna; la ruta de la prueba de un estudio es la única vía.
 */
export function vigilarIncludeTest(page: Page): string[] {
  const conPrueba: string[] = [];
  page.on('request', (r: Request) => {
    if (!r.url().includes('/api/')) return;
    if (/\/api\/studies\/[^/]+\/test/.test(r.url())) return;
    const cuerpo = r.postData() ?? '';
    if (/"include_test"\s*:\s*true/.test(cuerpo)) conPrueba.push(`${r.method()} ${r.url()}`);
  });
  return conPrueba;
}

/** Espera a que la página no tenga desplazamiento horizontal con este ancho. */
export async function sinDesbordar(page: Page, ancho: number): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(ancho);
}

/** Cambia el ancho de la ventana (alto fijo de 900 px) y comprueba que nada desborda. */
export async function anchoDeVentana(page: Page, ancho: number): Promise<void> {
  await page.setViewportSize({ width: ancho, height: 900 });
  await sinDesbordar(page, ancho);
}

/**
 * Tablas dentro de `zona` más anchas que su contenedor desplazable: a la derecha quedan
 * columnas ocultas hasta desplazar (H59). Devuelve «título: ancho en contenedor» de cada una.
 */
export async function tablasQueNoCaben(zona: Locator): Promise<string[]> {
  return zona
    .locator('table')
    .evaluateAll((tablas) =>
      tablas
        .filter((t) => t.scrollWidth > (t.parentElement?.clientWidth ?? 0) + 1)
        .map(
          (t) =>
            `${t.querySelector('caption')?.textContent?.trim() ?? 'tabla'}: ${t.scrollWidth} px en ${t.parentElement?.clientWidth ?? 0} px`,
        ),
    );
}

/**
 * Comprueba que el elemento se ve entero dentro del contenedor desplazable de su tabla (por
 * ejemplo, la columna de acciones fija a la derecha aunque la tabla se desplace; H59).
 */
export async function visibleEnSuTabla(elemento: Locator): Promise<void> {
  const fuera = await elemento.evaluate((el) => {
    const contenedor = el.closest('table')?.parentElement;
    if (!contenedor) return 'sin tabla';
    const c = contenedor.getBoundingClientRect();
    const e = el.getBoundingClientRect();
    return e.left >= c.left - 1 && e.right <= c.right + 1
      ? null
      : `${Math.round(e.left)}–${Math.round(e.right)} px fuera de ${Math.round(c.left)}–${Math.round(c.right)} px`;
  });
  expect(fuera).toBeNull();
}

/** Pulsa un botón y devuelve la descarga que provoca. */
export async function descargar(page: Page, pulsar: () => Promise<void>): Promise<Download> {
  const [descarga] = await Promise.all([page.waitForEvent('download'), pulsar()]);
  return descarga;
}

/** Captura de página completa si se definió E2E_CAPTURAS. */
export async function capturar(page: Page, nombre: string): Promise<void> {
  await expect(page.getByText('Dibujando el gráfico…')).toHaveCount(0);
  if (CAPTURAS) await page.screenshot({ path: path.join(CAPTURAS, nombre), fullPage: true });
}
