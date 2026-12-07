/**
 * Estado global del laboratorio. Uso en componentes:
 *
 *   import { useLab, useOperacion, selectAnalisisPar } from '@/store';
 *   const analisis = useLab(selectAnalisisPar);
 *   const analizar = useLab((s) => s.analizar);
 *   const { cargando, error } = useOperacion('analizar');
 *
 * Fuera de React (manejadores, pruebas): `labStore.getState().analizar()`.
 */
import { useMemo } from 'react';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';

import { analisisEfectivo, costesEfectivos, estrategiaEfectiva } from './defectos';
import { labStore } from './laboratorio';
import type { EstadoOperacion, LabState, Operacion } from './tipos';

export {
  AVISO_DIVISION_QUITADA,
  AVISO_FAMILIA_QUITADA,
  construirRunConfig,
  crearLabStore,
  estadoInicial,
  INTERVALO_SALUD_MS,
  labStore,
  type EstadoRunConfig,
  type LabStore,
} from './laboratorio';
export { fijarRankingVisto, rankingVistoStore, useRankingVisto } from './rankingVisto';
export * from './defectos';
export * from './selectores';
export type * from './tipos';
export { useShallow };

/** Lee del store global con un selector (vuelve a renderizar solo si cambia el valor). */
export function useLab<T>(selector: (s: LabState) => T): T {
  return useStore(labStore, selector);
}

/** Estado de carga y error de una operación. */
export function useOperacion(op: Operacion): EstadoOperacion {
  return useStore(labStore, (s) => s.operaciones[op]);
}

/**
 * Configuración EFECTIVA (valores por defecto + cambios del usuario) para mostrar en
 * formularios: `const { analysis, strategy, costs } = useConfigEfectiva();`
 */
export function useConfigEfectiva() {
  const config = useStore(labStore, (s) => s.config);
  return useMemo(
    () => ({
      analysis: analisisEfectivo(config.analysis),
      strategy: estrategiaEfectiva(config.strategy),
      costs: costesEfectivos(config.costs),
    }),
    [config],
  );
}
