/**
 * Hook para lanzar un trabajo en segundo plano y seguir su progreso.
 *
 *   const comparacion = useTrabajo();
 *   <Boton onClick={() => comparacion.iniciar((signal) => api.compararBacktests(configs, { signal }))}>
 *   {comparacion.enCurso && <BarraProgreso valor={comparacion.progreso} texto={comparacion.trabajo?.message} />}
 *   <Boton onClick={comparacion.cancelar}>Cancelar</Boton>
 *   const resultado = comparacion.trabajo && resultadoComparacion(comparacion.trabajo);
 *
 * Se cancela solo al desmontar el componente (también en la API).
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

  const iniciar = useCallback(
    async (
      crear: (signal: AbortSignal) => Promise<JobAccepted>,
      intervaloMs = 500,
    ): Promise<JobOut | null> => {
      controlador.current?.abort();
      const c = new AbortController();
      controlador.current = c;
      setEstado({ fase: 'en_curso', trabajo: null, error: null });
      try {
        const aceptado = await crear(c.signal);
        const final = await esperarTrabajo(apiLab, aceptado.job_id, {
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
    cancelar,
    reiniciar,
  };
}
