/**
 * Sondeo de trabajos en segundo plano (`/api/jobs/{id}`, decisión I2).
 *
 * Uso típico (comparación de pares):
 *
 *   const aceptado = await api.compararBacktests(configs, { signal });
 *   const trabajo = await esperarTrabajo(api, aceptado.job_id, {
 *     signal,
 *     alProgresar: (t) => setProgreso(t.progress),
 *   });
 *   const resultado = resultadoComparacion(trabajo); // CompareResult
 *
 * Al abortar el `signal`, se pide la cancelación del trabajo en la API (DELETE) y
 * la promesa se rechaza con una ApiError de cancelación (`esCancelacion(e)`).
 *
 * El resultado de un trabajo es una unión discriminada por su campo `kind` (H12):
 * «comparacion» → CompareResult, «ranking» → RankingResult y «avance_por_ventanas» →
 * WalkForwardResult. `resultadoComparacion`, `resultadoRanking` y `resultadoAvance` miran
 * SOLO `kind` (nunca la presencia de un campo como `items`).
 */
import type { ApiLab } from './endpoints';
import { ApiError, CODIGOS_CLIENTE } from './errores';
import type { CompareResult, JobOut, RankingResult, WalkForwardResult } from './schema';

/** Resultado de cualquier trabajo terminado (unión discriminada por `kind`). */
export type ResultadoTrabajo = NonNullable<JobOut['result']>;

/** Tipos de trabajo de la API (`JobOut.kind` y `result.kind`). */
export type TipoTrabajo = ResultadoTrabajo['kind'];

/** Literales de `kind` de cada tipo de trabajo. */
export const TIPOS_TRABAJO = {
  comparacion: 'comparacion',
  ranking: 'ranking',
  avance: 'avance_por_ventanas',
} as const satisfies Record<string, TipoTrabajo>;

/** Nombre en español de cada tipo de trabajo (mensajes de progreso, RANKING_EN_CURSO…). */
export const ETIQUETAS_TIPO_TRABAJO: Record<TipoTrabajo, string> = {
  comparacion: 'Comparación de pares',
  ranking: 'Ranking del universo',
  avance_por_ventanas: 'Avance por ventanas (walk-forward)',
};

/** Resultado de cada tipo de trabajo. */
export interface ResultadoPorTipo {
  comparacion: CompareResult;
  ranking: RankingResult;
  avance_por_ventanas: WalkForwardResult;
}

export type EstadoTrabajo = JobOut['status'];

export interface OpcionesSondeo {
  signal?: AbortSignal;
  /** Milisegundos entre consultas (por defecto 500). */
  intervaloMs?: number;
  /** Se llama con cada estado recibido (progreso 0..1 y mensaje en español). */
  alProgresar?: (trabajo: JobOut) => void;
}

/** Etiquetas en español de los estados de un trabajo. */
export const ETIQUETAS_ESTADO_TRABAJO: Record<NonNullable<EstadoTrabajo>, string> = {
  pendiente: 'Pendiente',
  en_curso: 'En curso',
  completado: 'Completado',
  error: 'Terminó con error',
  cancelado: 'Cancelado',
};

function esperar(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(ApiError.cancelada());
      return;
    }
    const id = setTimeout(() => {
      signal?.removeEventListener('abort', alAbortar);
      resolve();
    }, ms);
    function alAbortar() {
      clearTimeout(id);
      reject(ApiError.cancelada());
    }
    signal?.addEventListener('abort', alAbortar, { once: true });
  });
}

/**
 * Consulta el trabajo hasta que termina. Resuelve con el JobOut completado;
 * rechaza con ApiError si terminó con error (el error en español de la API), si
 * se canceló o si se abortó el `signal` (en ese caso también lo cancela en la API).
 */
export async function esperarTrabajo(
  api: Pick<ApiLab, 'trabajo' | 'cancelarTrabajo'>,
  id: string,
  opciones: OpcionesSondeo = {},
): Promise<JobOut> {
  const { signal, intervaloMs = 500, alProgresar } = opciones;
  try {
    for (;;) {
      const trabajo = await api.trabajo(id, { signal });
      alProgresar?.(trabajo);
      switch (trabajo.status) {
        case 'completado':
          return trabajo;
        case 'error':
          throw trabajo.error
            ? new ApiError(trabajo.error.code, trabajo.error.message, {
                details: trabajo.error.details ?? {},
              })
            : new ApiError('TRABAJO_CON_ERROR', 'El trabajo terminó con un error sin detalles.');
        case 'cancelado':
          throw new ApiError(CODIGOS_CLIENTE.TRABAJO_CANCELADO, 'El trabajo se canceló.');
        default:
          await esperar(intervaloMs, signal);
      }
    }
  } catch (e) {
    if (e instanceof ApiError && e.code === CODIGOS_CLIENTE.CANCELADO) {
      // Cancelación pedida por la interfaz: se avisa a la API (sin esperar ni fallar por un 409).
      api.cancelarTrabajo(id).catch(() => undefined);
    }
    throw e;
  }
}

/**
 * Resultado de un trabajo si es del tipo `tipo` (lo decide SOLO `result.kind`, H12), o null
 * si aún no tiene resultado (pendiente, en curso, cancelado o con error) o es de otro tipo.
 */
export function resultadoDeTipo<T extends TipoTrabajo>(
  trabajo: Pick<JobOut, 'result'> | null | undefined,
  tipo: T,
): ResultadoPorTipo[T] | null {
  const r: unknown = trabajo?.result;
  if (r === null || typeof r !== 'object' || Array.isArray(r)) return null;
  return (r as { kind?: unknown }).kind === tipo ? (r as ResultadoPorTipo[T]) : null;
}

/** Resultado tipado de un trabajo de comparación (kind = «comparacion»), o null. */
export function resultadoComparacion(
  trabajo: Pick<JobOut, 'result'> | null | undefined,
): CompareResult | null {
  return resultadoDeTipo(trabajo, TIPOS_TRABAJO.comparacion);
}

/** Resultado tipado de un ranking del universo (kind = «ranking»), o null. */
export function resultadoRanking(
  trabajo: Pick<JobOut, 'result'> | null | undefined,
): RankingResult | null {
  return resultadoDeTipo(trabajo, TIPOS_TRABAJO.ranking);
}

/** Resultado tipado de un avance por ventanas (kind = «avance_por_ventanas»), o null. */
export function resultadoAvance(
  trabajo: Pick<JobOut, 'result'> | null | undefined,
): WalkForwardResult | null {
  return resultadoDeTipo(trabajo, TIPOS_TRABAJO.avance);
}
