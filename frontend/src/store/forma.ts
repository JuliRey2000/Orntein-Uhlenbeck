/**
 * Comprobación mínima de la forma de las respuestas de la API antes de guardarlas en el
 * store (decisión G110). TypeScript no comprueba nada en tiempo de ejecución: una respuesta
 * 200 con otra forma (una API de otra versión, un proxy que responde `{}`) llegaba al store
 * y rompía la cabecera o el panel lateral, que se dibujan fuera del límite de errores de
 * cada pestaña. Aquí solo se comprueba lo que el store y esas zonas comunes leen: el resto
 * de cada respuesta lo protege el límite de errores de su pestaña (G102).
 *
 * Una respuesta que no pasa la comprobación es un error más de la operación
 * (`RESPUESTA_INESPERADA`, en español) y no cambia nada del estado.
 */
import { ApiError, CODIGOS_CLIENTE } from '@/api/errores';
import { ESTADOS_PAR } from '@/lib/estados';

/** Devuelve el problema encontrado (en español) o null si la forma es la esperada. */
export type Comprobacion = (r: unknown) => string | null;

function esObjeto(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Valor en la ruta «a.b.c», o undefined si algún tramo no es un objeto. */
function campo(r: unknown, ruta: string): unknown {
  let v: unknown = r;
  for (const k of ruta.split('.')) {
    if (!esObjeto(v)) return undefined;
    v = v[k];
  }
  return v;
}

const objeto =
  (ruta: string): Comprobacion =>
  (r) =>
    esObjeto(campo(r, ruta)) ? null : `falta «${ruta}»`;

/** Una lista; con `opcional`, también puede faltar (o ser null). */
const lista =
  (ruta: string, opcional = false): Comprobacion =>
  (r) => {
    const v = campo(r, ruta);
    if (opcional && (v === undefined || v === null)) return null;
    return Array.isArray(v) ? null : `«${ruta}» no es una lista`;
  };

const texto =
  (ruta: string): Comprobacion =>
  (r) =>
    typeof campo(r, ruta) === 'string' ? null : `falta «${ruta}»`;

/** Uno de los cinco estados del par; con `opcional`, también puede faltar. */
const estado =
  (ruta: string, opcional = false): Comprobacion =>
  (r) => {
    const v = campo(r, ruta);
    if (opcional && v === undefined) return null;
    return typeof v === 'string' && Object.keys(ESTADOS_PAR).includes(v)
      ? null
      : `«${ruta}» no es uno de los cinco estados del par`;
  };

/** Metadatos de una serie: lo que leen la cabecera y la banda SINTÉTICO. */
const meta = (ruta: string): Comprobacion =>
  todas(objeto(ruta), texto(`${ruta}.asset.symbol`), texto(`${ruta}.asset.provider`));

function todas(...comprobaciones: Comprobacion[]): Comprobacion {
  return (r) => {
    if (!esObjeto(r)) return 'la respuesta no es un objeto JSON';
    for (const c of comprobaciones) {
      const problema = c(r);
      if (problema) return problema;
    }
    return null;
  };
}

/** Comprobación de cada respuesta que guarda el store. */
export const FORMA = {
  salud: todas(texto('status'), lista('problems', true)),
  // Las listas que leen el panel lateral y el filtro de correlación (G114).
  analisis: todas(
    objeto('config'),
    objeto('config.pair'),
    objeto('analysis'),
    estado('analysis.status'),
    lista('analysis.discard_reasons', true),
    lista('analysis.illustrative_reasons', true),
  ),
  backtest: todas(objeto('config'), objeto('config.pair'), estado('status', true)),
  sintetico: todas(meta('a'), meta('b'), texto('note')),
  carga: todas(lista('series'), (r) => {
    const series = campo(r, 'series') as unknown[];
    const i = series.findIndex((m) => meta('serie')({ serie: m }) !== null);
    return i < 0 ? null : `«series.${i}» no son los metadatos de una serie`;
  }),
  csv: todas(meta('series')),
  estudio: todas(objeto('study'), texto('study.id')),
  prueba: todas(objeto('study'), objeto('study.study'), texto('study.study.id')),
  estudios: ((r) =>
    Array.isArray(r) ? null : 'la lista de estudios no es una lista') as Comprobacion,
};

/** Error de una respuesta con una forma inesperada (`accion`: «al análisis del par»). */
export function respuestaInesperada(accion: string, problema: string): ApiError {
  return new ApiError(
    CODIGOS_CLIENTE.RESPUESTA_INESPERADA,
    `La API respondió ${accion} con datos que la interfaz no reconoce (${problema}). No se aplicó nada: lo que tenías sigue igual. Si se repite, comprueba que la API y la interfaz son de la misma versión (la de la API aparece en el pie de la página).`,
  );
}

/** `tarea` con la comprobación de la forma de su respuesta. */
export function comprobada<T>(
  tarea: (signal: AbortSignal) => Promise<T>,
  forma: Comprobacion,
  accion: string,
): (signal: AbortSignal) => Promise<T> {
  return async (signal) => {
    const r = await tarea(signal);
    const problema = forma(r);
    if (problema) throw respuestaInesperada(accion, problema);
    return r;
  };
}
