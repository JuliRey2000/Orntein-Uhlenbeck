/**
 * Errores de la API convertidos a una sola clase, con el mensaje en español.
 *
 * La API responde siempre `{"error": {"code", "message", "details"}}` (mensaje en
 * español, que se muestra tal cual). Este módulo convierte esa forma, los fallos
 * de red y las respuestas inesperadas (p. ej. el proxy sin backend) en `ApiError`.
 */

/** Un campo no válido de un 422 `PETICION_INVALIDA` (`details.campos`). */
export interface CampoInvalido {
  /** Ruta del campo, p. ej. «pair.a.start» o «strategy.entry_z». */
  campo: string;
  /** Motivo en español. */
  motivo: string;
  /** Valor recibido (puede faltar o ser null). */
  recibido?: unknown;
}

/** Códigos propios del cliente (los demás vienen de la API). */
export const CODIGOS_CLIENTE = {
  /** No hubo respuesta: servidor apagado, sin red o proxy sin destino. */
  SIN_CONEXION: 'API_NO_DISPONIBLE',
  /** La respuesta no tiene el formato de error de la API. */
  RESPUESTA_INESPERADA: 'RESPUESTA_INESPERADA',
  /**
   * Un servidor intermedio cortó la espera (504). Mismo código que el 504 JSON de nginx
   * (`API_TIEMPO_AGOTADO`, H54): la API puede estar en marcha y el cálculo seguir.
   */
  TIEMPO_AGOTADO: 'API_TIEMPO_AGOTADO',
  /** El usuario (o la interfaz) canceló la operación. */
  CANCELADO: 'OPERACION_CANCELADA',
  /** El trabajo en segundo plano terminó cancelado. */
  TRABAJO_CANCELADO: 'TRABAJO_CANCELADO',
  /** La interfaz intentó ejecutar la prueba fuera de un estudio. */
  PRUEBA_SOLO_EN_ESTUDIO: 'PRUEBA_SOLO_EN_ESTUDIO',
  /** Faltan datos en el estado de la interfaz para hacer la petición. */
  FALTAN_DATOS: 'FALTAN_DATOS',
} as const;

export const MENSAJE_SIN_CONEXION =
  'No se pudo conectar con la API del laboratorio. Comprueba que el servidor está en marcha ' +
  '(por ejemplo, con «make dev» o «docker compose up») y vuelve a intentarlo.';

export const MENSAJE_CANCELADO = 'La operación se canceló.';

/** 504 sin el formato de la API (proxy de desarrollo u otro servidor intermedio). */
export const MENSAJE_TIEMPO_AGOTADO =
  'La API del laboratorio no respondió a tiempo: el servidor intermedio cortó la espera ' +
  '(código 504). La API puede estar en marcha y el cálculo seguir en el servidor: espera un ' +
  'poco antes de repetirlo, o pide menos trabajo (menos observaciones, una rejilla más pequeña ' +
  'o una recalibración de β menos frecuente).';

interface OpcionesApiError {
  status?: number;
  details?: Record<string, unknown>;
  cause?: unknown;
}

export class ApiError extends Error {
  /** Código estable (p. ej. «PETICION_INVALIDA», «ERROR_RED», «API_NO_DISPONIBLE»). */
  readonly code: string;
  /** Código HTTP; 0 si no hubo respuesta (red) o si el error es del propio cliente. */
  readonly status: number;
  /** Detalles de la API (p. ej. `campos`, `symbol`); {} si no hay. */
  readonly details: Record<string, unknown>;

  constructor(code: string, message: string, opciones: OpcionesApiError = {}) {
    super(message, opciones.cause === undefined ? undefined : { cause: opciones.cause });
    this.name = 'ApiError';
    this.code = code;
    this.status = opciones.status ?? 0;
    this.details = opciones.details ?? {};
  }

  /** Campos no válidos de un 422 (`details.campos`), ya validados; [] si no hay. */
  get campos(): CampoInvalido[] {
    const crudos = this.details['campos'];
    if (!Array.isArray(crudos)) return [];
    const campos: CampoInvalido[] = [];
    for (const c of crudos as unknown[]) {
      if (c !== null && typeof c === 'object') {
        const o = c as Record<string, unknown>;
        if (typeof o['campo'] === 'string' && typeof o['motivo'] === 'string') {
          campos.push({ campo: o['campo'], motivo: o['motivo'], recibido: o['recibido'] });
        }
      }
    }
    return campos;
  }

  /** True si no hubo respuesta del servidor. */
  get esDeConexion(): boolean {
    return this.code === CODIGOS_CLIENTE.SIN_CONEXION;
  }

  /** True si la operación se canceló (no es un fallo que deba alarmar). */
  get esCancelacion(): boolean {
    return (
      this.code === CODIGOS_CLIENTE.CANCELADO || this.code === CODIGOS_CLIENTE.TRABAJO_CANCELADO
    );
  }

  /** Error de red (fetch lanzó una excepción). */
  static sinConexion(causa?: unknown): ApiError {
    return new ApiError(CODIGOS_CLIENTE.SIN_CONEXION, MENSAJE_SIN_CONEXION, { cause: causa });
  }

  /** Operación cancelada con un AbortSignal. */
  static cancelada(causa?: unknown): ApiError {
    return new ApiError(CODIGOS_CLIENTE.CANCELADO, MENSAJE_CANCELADO, { cause: causa });
  }

  /**
   * Convierte una respuesta HTTP no exitosa en ApiError.
   * @param status código HTTP
   * @param cuerpo cuerpo ya leído (objeto JSON, texto o undefined)
   */
  static desdeRespuesta(status: number, cuerpo: unknown): ApiError {
    const error = extraerErrorApi(cuerpo);
    if (error) {
      return new ApiError(error.code, error.message, { status, details: error.details });
    }
    // 504 sin cuerpo JSON: un servidor intermedio cortó la espera. La API no está apagada (eso
    // da 500/502/503): está tardando, así que «no se pudo conectar» confundiría (H54).
    if (status === 504) {
      return new ApiError(CODIGOS_CLIENTE.TIEMPO_AGOTADO, MENSAJE_TIEMPO_AGOTADO, { status });
    }
    // Sin el formato de la API: típico del proxy de desarrollo (o de nginx) cuando la API
    // está apagada (500/502/503 sin cuerpo JSON).
    if (status === 0 || status === 500 || status === 502 || status === 503) {
      return new ApiError(
        CODIGOS_CLIENTE.SIN_CONEXION,
        `${MENSAJE_SIN_CONEXION} (El servidor intermedio respondió con el código ${status}.)`,
        { status },
      );
    }
    return new ApiError(
      CODIGOS_CLIENTE.RESPUESTA_INESPERADA,
      `La API respondió con el código ${status} y un formato inesperado. ` +
        'Si el problema continúa, revisa el registro del servidor.',
      { status },
    );
  }
}

/** Busca `{error: {code, message, details}}` en un cuerpo cualquiera. */
export function extraerErrorApi(
  cuerpo: unknown,
): { code: string; message: string; details: Record<string, unknown> } | null {
  if (cuerpo === null || typeof cuerpo !== 'object') return null;
  const error = (cuerpo as Record<string, unknown>)['error'];
  if (error === null || typeof error !== 'object') return null;
  const e = error as Record<string, unknown>;
  if (typeof e['code'] !== 'string' || typeof e['message'] !== 'string') return null;
  const details =
    e['details'] !== null && typeof e['details'] === 'object'
      ? (e['details'] as Record<string, unknown>)
      : {};
  return { code: e['code'], message: e['message'], details };
}

/**
 * ApiError a partir de un cuerpo de error ya separado de su respuesta: el objeto
 * `{code, message, details}` que viene, por ejemplo, en cada elemento fallido de
 * /api/backtest/compare o en el resultado de un trabajo.
 */
export function apiErrorDesdeCuerpo(
  cuerpo: { code: string; message: string; details?: Record<string, unknown> | null },
  status = 0,
): ApiError {
  return new ApiError(cuerpo.code, cuerpo.message, { status, details: cuerpo.details ?? {} });
}

/** True si el valor es una cancelación (AbortError del navegador o ApiError cancelada). */
export function esCancelacion(e: unknown): boolean {
  if (e instanceof ApiError) return e.esCancelacion;
  return e instanceof DOMException && e.name === 'AbortError';
}

/**
 * Normaliza cualquier valor lanzado a ApiError (para mostrarlo con `MensajeError`).
 * Un Error genérico conserva su mensaje; cualquier otra cosa recibe un texto genérico.
 */
export function aApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  if (esCancelacion(e)) return ApiError.cancelada(e);
  if (e instanceof Error) {
    return new ApiError('ERROR_INTERFAZ', `Error inesperado en la interfaz: ${e.message}`, {
      cause: e,
    });
  }
  return new ApiError('ERROR_INTERFAZ', 'Error inesperado en la interfaz.', { cause: e });
}
