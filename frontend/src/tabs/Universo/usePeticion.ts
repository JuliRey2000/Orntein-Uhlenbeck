/**
 * Petición a la API lanzada por el usuario (buscar activos, ver metadatos, leer la caché)
 * con su estado de carga y error, cancelable. Una petición nueva cancela la anterior y
 * desmontar el componente cancela la que esté en curso.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { aApiError, type ApiError } from '@/api';

export interface EstadoPeticion<T> {
  datos: T | null;
  cargando: boolean;
  error: ApiError | null;
  /** Lanza la tarea (cancela la anterior). Devuelve el resultado o null si falla o se cancela. */
  ejecutar: (tarea: (signal: AbortSignal) => Promise<T>) => Promise<T | null>;
  cancelar: () => void;
  /** Vuelve al estado inicial (sin datos ni error). */
  reiniciar: () => void;
}

export function usePeticion<T>(): EstadoPeticion<T> {
  const [datos, setDatos] = useState<T | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const controlador = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      controlador.current?.abort();
    },
    [],
  );

  const ejecutar = useCallback(async (tarea: (signal: AbortSignal) => Promise<T>) => {
    controlador.current?.abort();
    const c = new AbortController();
    controlador.current = c;
    setCargando(true);
    setError(null);
    try {
      const r = await tarea(c.signal);
      if (c.signal.aborted) return null;
      setDatos(r);
      return r;
    } catch (e) {
      const err = aApiError(e);
      if (!c.signal.aborted && !err.esCancelacion) setError(err);
      return null;
    } finally {
      if (controlador.current === c) {
        controlador.current = null;
        setCargando(false);
      }
    }
  }, []);

  const cancelar = useCallback(() => {
    controlador.current?.abort();
    controlador.current = null;
    setCargando(false);
  }, []);

  const reiniciar = useCallback(() => {
    controlador.current?.abort();
    controlador.current = null;
    setCargando(false);
    setError(null);
    setDatos(null);
  }, []);

  return { datos, cargando, error, ejecutar, cancelar, reiniciar };
}
