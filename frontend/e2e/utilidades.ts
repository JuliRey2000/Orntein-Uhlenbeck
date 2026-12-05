/**
 * Utilidades comunes para las pruebas de navegador (Playwright) de todas las pestañas.
 *
 *   import { test, expect } from '@playwright/test';
 *   import { vigilarPagina, prepararDemo, abrirPestana } from '../../../e2e/utilidades';
 */
import { expect, type Page } from '@playwright/test';

export const AVISO =
  'Herramienta educativa. No constituye asesoría de inversión. Resultados históricos y simulados no garantizan resultados futuros.';

export interface Vigilancia {
  /** Errores de consola y excepciones no capturadas. */
  errores: string[];
  /** Peticiones a otro origen (CDN, fuentes, analítica…): deben quedar vacías. */
  externas: string[];
}

/**
 * Registra los errores de consola, las excepciones y las peticiones a otros orígenes.
 * Llama antes de `page.goto`. Al final: `expect(v.errores).toEqual([])` y
 * `expect(v.externas).toEqual([])`.
 */
export function vigilarPagina(page: Page, baseURL: string): Vigilancia {
  const origen = new URL(baseURL).origin;
  const v: Vigilancia = { errores: [], externas: [] };
  page.on('console', (m) => {
    if (m.type() === 'error') v.errores.push(m.text());
  });
  page.on('pageerror', (e) => v.errores.push(`Excepción: ${e.message}`));
  page.on('request', (r) => {
    const url = r.url();
    if (url.startsWith('data:') || url.startsWith('blob:')) return;
    if (new URL(url).origin !== origen) v.externas.push(url);
  });
  return v;
}

/** Abre la app en una pestaña (por hash) y espera a que esté lista. */
export async function abrirPestana(page: Page, id: string): Promise<void> {
  await page.goto(`/#${id}`);
  await expect(page.getByRole('tab', { selected: true })).toHaveAttribute('href', `#${id}`);
}

/**
 * Prepara un par SINTÉTICO con análisis (y backtest) usando las herramientas de
 * desarrollo (`window.__lab`, solo con `npm run dev`). Devuelve el resumen.
 */
export async function prepararDemo(
  page: Page,
  escenario:
    | 'cointegrado'
    | 'cointegrado_baja_correlacion'
    | 'correlado_no_cointegrado'
    | 'independientes' = 'cointegrado',
  semilla = 7,
  backtest = true,
): Promise<{ estado: string | null; estrategiaPermitida: boolean | null; backtest: boolean }> {
  await page.waitForFunction(() => window.__lab !== undefined);
  return page.evaluate(([e, s, b]) => window.__lab!.demo(e, s, { backtest: b }), [
    escenario,
    semilla,
    backtest,
  ] as const);
}

declare global {
  interface Window {
    __lab?: {
      demo: (
        escenario?: string,
        semilla?: number,
        opciones?: { backtest?: boolean },
      ) => Promise<{
        estado: string | null;
        estrategiaPermitida: boolean | null;
        backtest: boolean;
      }>;
      store: { getState: () => Record<string, unknown> };
    };
  }
}
