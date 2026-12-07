/**
 * Ranking que se ve ahora en «3. Cointegración» (el id de su trabajo), para marcarlo en la
 * lista de rankings de «8. Exportación» (H60). El resultado del ranking vive en el estado local
 * de su sección (G50); aquí solo se comparte su identificador, fuera del store del laboratorio:
 * no forma parte de la configuración ni de un run_config.json.
 */
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

interface EstadoRankingVisto {
  /** Id del trabajo del ranking que muestra la pestaña 3 (null si no muestra ninguno). */
  id: string | null;
}

export const rankingVistoStore = createStore<EstadoRankingVisto>()(() => ({ id: null }));

/** Fija (o borra, con null) el ranking que se ve en la pestaña 3. */
export function fijarRankingVisto(id: string | null): void {
  if (rankingVistoStore.getState().id !== id) rankingVistoStore.setState({ id });
}

/** Id del trabajo del ranking que se ve en la pestaña 3, o null. */
export function useRankingVisto(): string | null {
  return useStore(rankingVistoStore, (s) => s.id);
}
