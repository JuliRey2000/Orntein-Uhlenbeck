/**
 * Herramientas de desarrollo: SOLO se instalan con `npm run dev` (import.meta.env.DEV).
 * Sirven para preparar el estado de una pestaña sin pasar por la pestaña Universo,
 * desde la consola del navegador o desde Playwright:
 *
 *   await window.__lab.demo();                         // par SINTÉTICO cointegrado + análisis + backtest
 *   await window.__lab.demo('correlado_no_cointegrado'); // un par que se descarta
 *   await window.__lab.universo(6);                       // 6 series del universo SINTÉTICO
 *   await window.__lab.universo(14, { rankear: true });   // … y su ranking (trabajo terminado)
 *   window.__lab.store.getState().analisis;              // leer el estado
 *   await window.__lab.api.salud();                       // llamar a la API
 *
 * No añadas botones de prueba a la interfaz: usa esto.
 */
import { api, esperarTrabajo, resultadoRanking } from '@/api';
import type {
  JobOut,
  RankingResult,
  SyntheticScenario,
  SyntheticUniverseOut,
  UniverseRankRequest,
  UniverseSeriesIn,
} from '@/api/schema';
import { labStore, type LabState } from '@/store';

export interface ResumenDemo {
  estado: string | null;
  estrategiaPermitida: boolean | null;
  backtest: boolean;
}

/** Universo SINTÉTICO preparado para los e2e (sin red: todo sale de la caché SINTÉTICA). */
export interface UniversoDemo {
  /** GET /api/universe/synthetic completo (con la verdad del generador). */
  universo: SyntheticUniverseOut;
  /** Las n primeras series, listas para `UniverseRankRequest.series` (sin ejecutables). */
  series: UniverseSeriesIn[];
  /** Con `rankear`: el trabajo del ranking ya terminado y su resultado. */
  trabajo: JobOut | null;
  ranking: RankingResult | null;
}

export interface OpcionesUniverso {
  /** Lanza POST /api/universe/rank con esas series y espera a que termine. */
  rankear?: boolean;
  /** Resto de la petición del ranking (análisis, estrategia, costes, pesos…). */
  peticion?: Omit<UniverseRankRequest, 'series'>;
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
  /**
   * Prepara el universo SINTÉTICO de demostración (SINT-UNI, semilla 7): sus `n` primeras
   * series (por defecto todas, 14; como mínimo 2) y, con `rankear`, su ranking. La petición
   * nunca lleva include_test. Lanza un Error con el mensaje en español si algo falla.
   */
  universo: (n?: number, opciones?: OpcionesUniverso) => Promise<UniversoDemo>;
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
    universo: async (n, opciones = {}) => {
      try {
        const universo = await api.universoSintetico();
        const total = universo.series.length;
        const cuantas = Math.min(total, Math.max(2, Math.floor(n ?? total)));
        const series: UniverseSeriesIn[] = universo.series
          .slice(0, cuantas)
          .map((ref) => ({ ref: { ...ref }, exec: null }));
        if (!opciones.rankear) return { universo, series, trabajo: null, ranking: null };
        const aceptado = await api.rankingUniverso({ ...(opciones.peticion ?? {}), series });
        const trabajo = await esperarTrabajo(api, aceptado.job_id);
        return { universo, series, trabajo, ranking: resultadoRanking(trabajo) };
      } catch (e) {
        const error = e as { code?: string; message?: string };
        throw new Error(
          error.code ? `${error.code}: ${error.message ?? ''}` : String(error.message ?? e),
          { cause: e },
        );
      }
    },
  };
}
