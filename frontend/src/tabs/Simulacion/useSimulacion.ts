import { useCallback, useEffect, useRef, useState } from 'react';

import { aApiError, api, type SimulationOut } from '@/api';

import { peticionSimulacion, type ParametrosSimulacion } from './modelo';

export interface EstadoSimulacion {
  /** Última simulación correcta (se conserva mientras se calcula otra). */
  resultado: SimulationOut | null;
  cargando: boolean;
  /** Error de la última simulación (null si fue bien o se canceló). */
  error: unknown;
  /** Lanza una simulación; cancela la anterior si seguía en curso. */
  simular: (p: ParametrosSimulacion) => Promise<void>;
}

/**
 * Estado local de la simulación OU (no pertenece al par: nunca toca el store). Cancela la
 * petición anterior al lanzar otra y la que esté en curso al desmontar.
 */
export function useSimulacion(simularOU: typeof api.simularOU = api.simularOU): EstadoSimulacion {
  const [resultado, setResultado] = useState<SimulationOut | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const actual = useRef<AbortController | null>(null);

  const simular = useCallback(
    async (p: ParametrosSimulacion) => {
      actual.current?.abort();
      const control = new AbortController();
      actual.current = control;
      setCargando(true);
      setError(null);
      try {
        const r = await simularOU(peticionSimulacion(p), { signal: control.signal });
        if (actual.current === control) setResultado(r);
      } catch (e) {
        if (actual.current === control && !aApiError(e).esCancelacion) setError(e);
      } finally {
        if (actual.current === control) {
          actual.current = null;
          setCargando(false);
        }
      }
    },
    [simularOU],
  );

  useEffect(() => () => actual.current?.abort(), []);

  return { resultado, cargando, error, simular };
}
