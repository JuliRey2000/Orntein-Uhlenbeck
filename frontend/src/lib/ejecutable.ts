/**
 * ¿Se puede comprar y vender directamente una serie? (decisión D1 de la fase 2).
 *
 * Intuición: un índice (^GSPC) o un futuro continuo (ES=F) se pueden ANALIZAR, pero no se
 * operan tal cual: para simular la estrategia hace falta un instrumento ejecutable (proxy),
 * p. ej. SPY para ^GSPC. Nunca se sustituye en silencio: el alumno elige el proxy.
 *
 * Regla (la misma que `_is_non_executable` del backend, `analysis/pair_pipeline.py`): no es
 * ejecutable si su clase es «indice» o «futuro», o si los metadatos dicen
 * `executable = false`. La clase manda aunque los metadatos digan `executable = true`.
 * Ejemplo: ^GSPC (índice) → no ejecutable; SPY (ETF) → ejecutable; KO (acción) → ejecutable.
 */
import type { AssetClass } from '@/api/schema';

/** Clases de activo que nunca se operan directamente (`NON_EXECUTABLE_CLASSES` del backend). */
export const CLASES_NO_EJECUTABLES: ReadonlySet<AssetClass> = new Set<AssetClass>([
  'indice',
  'futuro',
]);

/** Lo mínimo que hace falta saber del activo: su clase y la marca `executable`. */
export interface ActivoEjecutable {
  /** Clase del activo (`AssetClass`); se acepta cualquier texto por si llega una clase nueva. */
  asset_class: string;
  executable?: boolean | null;
}

/**
 * True si la serie NO se puede comprar ni vender directamente (índice, futuro o marcada
 * `executable = false`). Acepta los metadatos de una serie (`SeriesMetaOut`, con `asset`) o
 * el activo directamente; con null o undefined devuelve false (no hay serie que bloquear).
 */
export function esNoEjecutable(
  serie: { asset: ActivoEjecutable } | ActivoEjecutable | null | undefined,
): boolean {
  if (!serie) return false;
  const activo = 'asset' in serie ? serie.asset : serie;
  return activo.executable === false || CLASES_NO_EJECUTABLES.has(activo.asset_class as AssetClass);
}
