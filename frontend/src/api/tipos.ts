/**
 * Tipos y utilidades derivados del contrato de la API.
 * Los tipos de cada esquema se importan con su nombre: `import type { PairAnalysisOut } from '@/api'`.
 */
import type {
  DataOrigin,
  OUInvalidOut,
  OUValidOut,
  PairAnalysisOut,
  SeriesMetaOut,
  SeriesQueryIn,
  SeriesRefIn,
} from './schema';

/** Ajuste OU de un análisis: válido (con λ, μ, σ, σ_eq, vida media) o no válido (sin ellos). */
export type OUOut = OUValidOut | OUInvalidOut;

/**
 * True solo si el OU es válido (0 < b < 1 y la prueba ADF rechaza la raíz unitaria, O7).
 * Sección 17: sin esta comprobación NO se muestran vida media, λ, μ, σ_eq ni bandas.
 */
export function esOUValido(ou: OUOut | null | undefined): ou is OUValidOut {
  return ou != null && ou.valid === true && ou.status === 'valido';
}

/** OU del análisis si es válido; null en cualquier otro caso. */
export function ouValido(analisis: PairAnalysisOut | null | undefined): OUValidOut | null {
  const ou = analisis?.ou;
  return esOUValido(ou) ? ou : null;
}

/** Las cuatro series de un par: A, B y sus instrumentos ejecutables (proxies) opcionales. */
export type ClaveSerie = 'a' | 'b' | 'execA' | 'execB';

/** True si los metadatos corresponden a datos SINTÉTICOS. */
export function esMetaSintetica(meta: SeriesMetaOut | null | undefined): boolean {
  if (!meta) return false;
  const origen: DataOrigin | undefined = meta.asset.origin;
  return (
    origen === 'SINTETICO' || meta.asset.provider === 'synthetic' || meta.price_type === 'sintetico'
  );
}

/**
 * Referencia fijada a una instantánea a partir de sus metadatos (para el RunConfig).
 * Conserva el rango pedido (requested_start/end) o, si falta, la cobertura.
 */
export function refDesdeMeta(meta: SeriesMetaOut): SeriesRefIn {
  const ref: SeriesRefIn = { provider: meta.asset.provider, symbol: meta.asset.symbol };
  if (meta.snapshot_id) ref.snapshot_id = meta.snapshot_id;
  const start = meta.requested_start ?? meta.coverage_start;
  const end = meta.requested_end ?? meta.coverage_end;
  if (start) ref.start = start;
  if (end) ref.end = end;
  return ref;
}

/**
 * Consulta de una serie para la API (`SeriesQueryIn`, todos los campos presentes) a partir de
 * una referencia del par, de la caché o del universo. Compartida (G82).
 */
export function consultaSerie(ref: SeriesRefIn): SeriesQueryIn {
  return {
    provider: ref.provider,
    symbol: ref.symbol,
    snapshot_id: ref.snapshot_id ?? null,
    start: ref.start ?? null,
    end: ref.end ?? null,
  };
}

/** Consulta de una serie a partir de sus metadatos (fijada a su instantánea). Compartida (G82). */
export function consultaDesdeMeta(meta: SeriesMetaOut): SeriesQueryIn {
  return {
    provider: meta.asset.provider,
    symbol: meta.asset.symbol,
    snapshot_id: meta.snapshot_id ?? null,
    start: meta.requested_start ?? meta.coverage_start ?? null,
    end: meta.requested_end ?? meta.coverage_end ?? null,
  };
}
