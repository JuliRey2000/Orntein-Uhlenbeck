/**
 * Cliente HTTP tipado (openapi-fetch) sobre los tipos generados de la API.
 *
 * Las rutas del esquema ya incluyen el prefijo `/api` (p. ej. `/api/health`), así
 * que en el navegador la base es el mismo origen: Vite (desarrollo) o nginx
 * (producción) reenvían `/api` a la API sin cambiar la cabecera Host.
 *
 * No uses este cliente directamente en las pestañas: usa `api` (endpoints.ts),
 * que convierte los errores en `ApiError` y nunca deja pasar `include_test`.
 */
import createClient, { type Client } from 'openapi-fetch';

import { ApiError } from './errores';
import type { paths } from './schema';

/** Prefijo de todas las rutas de la API. */
export const API_BASE = '/api';

export type ClienteApi = Client<paths>;

export interface OpcionesCliente {
  /** Origen de la API ('' = mismo origen; en pruebas, p. ej. 'http://prueba'). */
  baseUrl?: string;
  /** fetch alternativo (pruebas). Por defecto, el fetch global en el momento de la llamada. */
  fetch?: (peticion: Request) => Promise<Response>;
}

export function crearCliente(opciones: OpcionesCliente = {}): ClienteApi {
  return createClient<paths>({
    baseUrl: opciones.baseUrl ?? '',
    // Se resuelve en cada llamada para que las pruebas puedan sustituir globalThis.fetch.
    fetch: opciones.fetch ?? ((peticion: Request) => globalThis.fetch(peticion)),
  });
}

/** Forma común de las respuestas de openapi-fetch. */
export interface RespuestaCliente<T> {
  data?: T;
  error?: unknown;
  response: Response;
}

/**
 * Espera una llamada del cliente y devuelve sus datos, o lanza `ApiError`:
 * - respuesta no exitosa → el error de la API (mensaje en español) o uno genérico;
 * - fetch rechazado → «No se pudo conectar con la API del laboratorio…»;
 * - AbortSignal → cancelación (`esCancelacion`).
 */
export async function desenvolver<T>(llamada: Promise<RespuestaCliente<T>>): Promise<T> {
  let resultado: RespuestaCliente<T>;
  try {
    resultado = await llamada;
  } catch (e) {
    throw convertirExcepcion(e);
  }
  const { data, error, response } = resultado;
  if (!response.ok) {
    throw ApiError.desdeRespuesta(response.status, error);
  }
  return data as T;
}

function convertirExcepcion(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  if (e instanceof DOMException && e.name === 'AbortError') return ApiError.cancelada(e);
  if (e instanceof SyntaxError) {
    return new ApiError(
      'RESPUESTA_INESPERADA',
      'La API respondió con un contenido que no se pudo leer. Si el problema continúa, revisa el registro del servidor.',
      { cause: e },
    );
  }
  return ApiError.sinConexion(e);
}
