/**
 * Peticiones a la API de la pestaña «2. Correlaciones» (resultados locales: la API de
 * correlaciones no forma parte del store).
 *
 * - `useConsulta(peticion, tarea)`: se ejecuta sola cada vez que cambia la petición
 *   (serializada como clave) y descarta los resultados de peticiones anteriores.
 * - `usePeticionManual()`: la lanza el usuario (p. ej. «Generar el ejemplo»).
 * Ambas cancelan la petición en curso al cambiar o al desmontar.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { aApiError, type ApiError } from '@/api';

interface Resultado<T> {
  clave: string;
  intento: number;
  datos: T | null;
  error: ApiError | null;
}

export interface EstadoConsulta<T> {
  /** Datos de la petición ACTUAL (null si no hay o aún no llegaron). */
  datos: T | null;
  /** Últimos datos recibidos, de esta petición o de una anterior (para atenuarlos al recargar). */
  anteriores: T | null;
  error: ApiError | null;
  cargando: boolean;
  reintentar: () => void;
}

export function useConsulta<P, T>(
  peticion: P | null,
  tarea: (peticion: P, signal: AbortSignal) => Promise<T>,
): EstadoConsulta<T> {
  const clave = peticion === null ? null : JSON.stringify(peticion);
  const [intento, setIntento] = useState(0);
  const [resultado, setResultado] = useState<Resultado<T> | null>(null);
  const refTarea = useRef(tarea);

  useEffect(() => {
    refTarea.current = tarea;
  });

  useEffect(() => {
    if (clave === null) return;
    const c = new AbortController();
    const p = JSON.parse(clave) as P;
    refTarea.current(p, c.signal).then(
      (datos) => {
        if (!c.signal.aborted) setResultado({ clave, intento, datos, error: null });
      },
      (e: unknown) => {
        const error = aApiError(e);
        if (!c.signal.aborted && !error.esCancelacion) {
          setResultado({ clave, intento, datos: null, error });
        }
      },
    );
    return () => c.abort();
  }, [clave, intento]);

  const vigente = resultado !== null && resultado.clave === clave ? resultado : null;
  const cargando = clave !== null && (vigente === null || vigente.intento !== intento);
  const reintentar = useCallback(() => setIntento((i) => i + 1), []);
  return {
    datos: vigente?.datos ?? null,
    anteriores: resultado?.datos ?? null,
    error: cargando ? null : (vigente?.error ?? null),
    cargando,
    reintentar,
  };
}

export interface EstadoPeticionManual<T> {
  datos: T | null;
  cargando: boolean;
  error: ApiError | null;
  ejecutar: (tarea: (signal: AbortSignal) => Promise<T>) => Promise<T | null>;
  cancelar: () => void;
}

export function usePeticionManual<T>(): EstadoPeticionManual<T> {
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

  return { datos, cargando, error, ejecutar, cancelar };
}
