/**
 * Duración prevista de un ranking del universo, ANTES de lanzarlo (diseño A.8, decisión H11).
 *
 * Intuición: el ranking analiza cada par por separado, uno tras otro, y el coste de analizar
 * un par crece de forma aproximadamente lineal con su número de observaciones n (Engle–Granger,
 * integración y ventanas de estabilidad sobre la formación; spread y z sobre toda la muestra).
 *
 * Fórmula (medida con 1.500, 2.520 y 4.000 observaciones, error ≤ 10 %, conservadora):
 *   t_par(n) ≈ 1,1·10⁻⁴ s × n        T ≈ P × t_par(n̄) + 2 s
 * con P = S·(S − 1)/2 pares de S series y n̄ las fechas comunes del universo.
 *
 * Ejemplo: 30 series → 435 pares; con n̄ = 1.500, t_par ≈ 0,165 s y T ≈ 435 × 0,165 + 2 ≈ 74 s
 * (sin el arranque, ≈ 72 s). Con n̄ = 4.000, t_par ≈ 0,44 s y T ≈ 193 s: más de 120 s, así que
 * la interfaz pide confirmación con la duración antes de lanzarlo (nunca recorta nada sola).
 *
 * La estimación no descuenta la caché de integración ni la estabilidad diferida, para no
 * prometer de menos.
 */
import { formatNumber } from './format';

/** Segundos de cálculo por observación y par (A.8). */
export const SEGUNDOS_POR_OBSERVACION = 1.1e-4;
/** Arranque fijo del trabajo (carga de las series, división común, exportación del DTO). */
export const SEGUNDOS_FIJOS_RANKING = 2;
/** Por encima de esta duración, la interfaz pide confirmación antes de lanzar (H11). */
export const UMBRAL_CONFIRMACION_S = 120;
/** Observaciones de cada serie del universo SINTÉTICO de demostración (H21). */
export const N_OBS_UNIVERSO_SINTETICO = 1500;

export interface EstimacionRanking {
  /** P: número de pares. */
  pares: number;
  /** n̄: observaciones comunes usadas en la estimación. */
  nObs: number;
  /** t_par(n̄) ≈ 1,1·10⁻⁴ s × n̄. */
  segundosPorPar: number;
  /** P × t_par(n̄), sin el arranque. */
  segundosCalculo: number;
  /** T = P × t_par(n̄) + 2 s. */
  segundos: number;
  /** True si T supera UMBRAL_CONFIRMACION_S: hay que confirmar antes de lanzar. */
  pideConfirmacion: boolean;
  /** «≈ 0,17 s por par × 435 pares + 2 s ≈ 1 min 14 s». */
  texto: string;
}

/** Número de pares de S series: S·(S − 1)/2 (30 series → 435; 14 → 91). */
export function numeroPares(series: number): number {
  const s = Math.max(0, Math.floor(series));
  return s < 2 ? 0 : (s * (s - 1)) / 2;
}

/**
 * Duración en texto, redondeada al segundo: 14 → «14 s»; 74 → «1 min 14 s»; 120 → «2 min»;
 * 3.725 → «1 h 2 min 5 s».
 */
export function formatDuracion(segundos: number): string {
  if (!Number.isFinite(segundos) || segundos < 0) return '—';
  const total = Math.round(segundos);
  if (total < 60) return `${total} s`;
  const h = Math.floor(total / 3600);
  const min = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const partes = [h > 0 ? `${h} h` : '', min > 0 ? `${min} min` : '', s > 0 ? `${s} s` : ''];
  return partes.filter(Boolean).join(' ');
}

/**
 * Estimación de la duración de un ranking de `pares` pares con `nObs` observaciones comunes.
 * Para un universo de S series, `pares = numeroPares(S)`.
 */
export function estimarDuracionRanking(pares: number, nObs: number): EstimacionRanking {
  const p = Math.max(0, Math.floor(pares));
  const n = Math.max(0, nObs);
  const segundosPorPar = SEGUNDOS_POR_OBSERVACION * n;
  const segundosCalculo = p * segundosPorPar;
  const segundos = segundosCalculo + SEGUNDOS_FIJOS_RANKING;
  const porPar = formatNumber(segundosPorPar, { decimales: 2, minDecimales: 2 });
  const texto =
    `≈ ${porPar} s por par × ${formatNumber(p, 0)} ${p === 1 ? 'par' : 'pares'} + ` +
    `${SEGUNDOS_FIJOS_RANKING} s ≈ ${formatDuracion(segundos)}`;
  return {
    pares: p,
    nObs: n,
    segundosPorPar,
    segundosCalculo,
    segundos,
    pideConfirmacion: segundos > UMBRAL_CONFIRMACION_S,
    texto,
  };
}

/** Lo que hace falta de los metadatos de una serie (`SeriesMetaOut` de GET /data/cache). */
export interface CoberturaSerie {
  coverage_start: string;
  coverage_end: string;
  n_obs: number;
}

const MS_DIA = 86_400_000;

function dia(iso: string): number {
  return Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / MS_DIA;
}

/**
 * n̄: observaciones comunes aproximadas de un universo (series de análisis y sus
 * ejecutables), sin descargar nada (A.8):
 *   n̄ ≈ minᵢ [n_obsᵢ × (días del rango común / días de la cobertura de i)]
 * con el rango común = [máx. de los inicios, mín. de los finales]. Es una cota razonable: la
 * intersección real de fechas puede ser algo menor si las series tienen huecos distintos.
 * Ejemplo: A con 1.500 obs. en 2018–2023 y B con 750 obs. en 2021–2023 → el rango común es
 * 2021–2023 (≈ la mitad de A), así que n̄ ≈ mín(1.500 × ½, 750 × 1) = 750.
 * Devuelve 0 si las coberturas no se solapan y null si no hay series.
 */
export function nObsComun(series: readonly CoberturaSerie[]): number | null {
  if (series.length === 0) return null;
  const inicio = Math.max(...series.map((s) => dia(s.coverage_start)));
  const fin = Math.min(...series.map((s) => dia(s.coverage_end)));
  if (!Number.isFinite(inicio) || !Number.isFinite(fin)) return null;
  if (fin < inicio) return 0;
  const comun = fin - inicio + 1;
  const estimaciones = series.map((s) => {
    const cobertura = dia(s.coverage_end) - dia(s.coverage_start) + 1;
    return cobertura > 0 ? s.n_obs * Math.min(1, comun / cobertura) : 0;
  });
  return Math.floor(Math.min(...estimaciones));
}

/**
 * Tiempo restante estimado con la velocidad REAL del trabajo en curso: transcurrido ×
 * (1 − fracción) / fracción. null si aún no hay progreso. Ejemplo: 25 % en 30 s → 90 s.
 */
export function estimarRestante(fraccion: number, segundosTranscurridos: number): number | null {
  if (!(fraccion > 0) || !Number.isFinite(segundosTranscurridos)) return null;
  if (fraccion >= 1) return 0;
  return (segundosTranscurridos * (1 - fraccion)) / fraccion;
}
