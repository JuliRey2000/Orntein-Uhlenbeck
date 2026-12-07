/**
 * Hook para lanzar un trabajo en segundo plano y seguir su progreso.
 *
 *   const comparacion = useTrabajo();
 *   <Boton onClick={() => comparacion.iniciar((signal) => api.compararBacktests(configs, { signal }))}>
 *   {comparacion.enCurso && <BarraProgreso valor={comparacion.progreso} texto={comparacion.trabajo?.message} />}
 *   <Boton onClick={comparacion.cancelar}>Cancelar</Boton>
 *   const resultado = comparacion.trabajo && resultadoComparacion(comparacion.trabajo);
 *
 * Se cancela solo al desmontar el componente (también en la API). `seguir(id)` engancha la
 * interfaz a un trabajo que ya existe en la API (lanzado antes de recargar o desde otra pestaña).
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { api as apiPorDefecto, type ApiLab } from './endpoints';
import { aApiError, type ApiError } from './errores';
import type { JobAccepted, JobOut } from './schema';
import { esperarTrabajo } from './trabajos';

export type FaseTrabajo = 'inactivo' | 'en_curso' | 'completado' | 'error' | 'cancelado';

export interface EstadoTrabajoUI {
  fase: FaseTrabajo;
  /** Último estado recibido del trabajo (progreso, mensaje, resultado). */
  trabajo: JobOut | null;
  /** Error en español (null si no hubo). Las cancelaciones no son errores. */
  error: ApiError | null;
}

const INICIAL: EstadoTrabajoUI = { fase: 'inactivo', trabajo: null, error: null };

export function useTrabajo(apiLab: Pick<ApiLab, 'trabajo' | 'cancelarTrabajo'> = apiPorDefecto) {
  const [estado, setEstado] = useState<EstadoTrabajoUI>(INICIAL);
  const controlador = useRef<AbortController | null>(null);

  useEffect(() => () => controlador.current?.abort(), []);

  /** Sigue el trabajo cuyo id devuelve `obtenerId` (creándolo o no) hasta que termina. */
  const seguirDesde = useCallback(
    async (
      obtenerId: (signal: AbortSignal) => Promise<string>,
      intervaloMs: number,
    ): Promise<JobOut | null> => {
      controlador.current?.abort();
      const c = new AbortController();
      controlador.current = c;
      setEstado({ fase: 'en_curso', trabajo: null, error: null });
      try {
        const id = await obtenerId(c.signal);
        const final = await esperarTrabajo(apiLab, id, {
          signal: c.signal,
          intervaloMs,
          alProgresar: (t) => {
            if (!c.signal.aborted) setEstado((e) => ({ ...e, trabajo: t }));
          },
        });
        if (!c.signal.aborted) setEstado({ fase: 'completado', trabajo: final, error: null });
        return final;
      } catch (e) {
        const error = aApiError(e);
        if (controlador.current === c) {
          setEstado((anterior) =>
            error.esCancelacion
              ? { ...anterior, fase: 'cancelado', error: null }
              : { ...anterior, fase: 'error', error },
          );
        }
        return null;
      }
    },
    [apiLab],
  );

  /** Crea un trabajo con `crear` y lo sigue. */
  const iniciar = useCallback(
    (
      crear: (signal: AbortSignal) => Promise<JobAccepted>,
      intervaloMs = 500,
    ): Promise<JobOut | null> =>
      seguirDesde(async (signal) => (await crear(signal)).job_id, intervaloMs),
    [seguirDesde],
  );

  /**
   * Sigue un trabajo que ya existe en la API (por ejemplo, uno lanzado antes de recargar la
   * página o desde otra pestaña del navegador): mismo progreso y misma cancelación (DELETE).
   */
  const seguir = useCallback(
    (id: string, intervaloMs = 500): Promise<JobOut | null> =>
      seguirDesde(() => Promise.resolve(id), intervaloMs),
    [seguirDesde],
  );

  const cancelar = useCallback(() => {
    controlador.current?.abort();
  }, []);

  const reiniciar = useCallback(() => {
    controlador.current?.abort();
    controlador.current = null;
    setEstado(INICIAL);
  }, []);

  return {
    ...estado,
    /** Progreso de 0 a 1. */
    progreso: estado.trabajo?.progress ?? 0,
    enCurso: estado.fase === 'en_curso',
    iniciar,
    seguir,
    cancelar,
    reiniciar,
  };
}
