/**
 * Herramientas de desarrollo: SOLO se instalan con `npm run dev` (import.meta.env.DEV).
 * Sirven para preparar el estado de una pestaña sin pasar por la pestaña Universo,
 * desde la consola del navegador o desde Playwright:
 *
 *   await window.__lab.demo();                         // par SINTÉTICO cointegrado + análisis + backtest
 *   await window.__lab.demo('correlado_no_cointegrado'); // un par que se descarta
 *   window.__lab.store.getState().analisis;              // leer el estado
 *   await window.__lab.api.salud();                       // llamar a la API
 *
 * No añadas botones de prueba a la interfaz: usa esto.
 */
import { api } from '@/api';
import type { SyntheticScenario } from '@/api/schema';
import { labStore, type LabState } from '@/store';

export interface ResumenDemo {
  estado: string | null;
  estrategiaPermitida: boolean | null;
  backtest: boolean;
}

export interface HerramientasLab {
  store: typeof labStore;
  api: typeof api;
  /** Estado actual del store (atajo de store.getState()). */
  estado: () => LabState;
  /**
   * Genera un par SINTÉTICO (semilla fija), lo analiza y, si `backtest` (por defecto),
   * ejecuta el backtest. Lanza un Error con el mensaje en español si algo falla.
   */
  demo: (
    escenario?: SyntheticScenario,
    semilla?: number,
    opciones?: { backtest?: boolean },
  ) => Promise<ResumenDemo>;
}

declare global {
  interface Window {
    __lab?: HerramientasLab;
  }
}

function fallo(op: 'sintetico' | 'analizar'): Error {
  const e = labStore.getState().operaciones[op].error;
  return new Error(e ? `${e.code}: ${e.message}` : `La operación «${op}» no devolvió resultado.`);
}

export function instalarHerramientas(): void {
  window.__lab = {
    store: labStore,
    api,
    estado: () => labStore.getState(),
    demo: async (escenario = 'cointegrado', semilla = 7, opciones = {}) => {
      const s = labStore.getState();
      const par = await s.generarSintetico({ scenario: escenario, seed: semilla });
      if (!par) throw fallo('sintetico');
      const analisis = await labStore.getState().analizar();
      if (!analisis) throw fallo('analizar');
      let backtest = false;
      if (opciones.backtest ?? true) {
        backtest = (await labStore.getState().ejecutarBacktest()) !== null;
      }
      return {
        estado: analisis.analysis.status,
        estrategiaPermitida: analisis.analysis.strategy_allowed,
        backtest,
      };
    },
  };
}
