/**
 * Datos de prueba (solo para las pruebas de Vitest de esta pestaña): respuestas con la
 * forma de POST /api/correlations y /api/pairs/analyze.
 */
import type { AnalysisOut, CorrelationOut, SeriesMetaOut } from '@/api/schema';

export function metaPrueba(symbol: string, sintetico = false): SeriesMetaOut {
  return {
    asset: {
      symbol,
      name: symbol,
      asset_class: sintetico ? 'otro' : 'accion',
      currency: 'USD',
      provider: sintetico ? 'synthetic' : 'yahoo',
      ...(sintetico ? { origin: 'SINTETICO' as const } : {}),
    },
    price_type: sintetico ? 'sintetico' : 'cierre_ajustado',
    snapshot_id: `snap-${symbol}`,
    n_obs: 6,
    coverage_start: '2020-01-01',
    coverage_end: '2020-01-08',
    requested_start: '2020-01-01',
    requested_end: '2020-01-08',
  };
}

/**
 * Correlaciones de `simbolos` con ρ(A, B) = `rho`; las demás celdas fuera de la
 * diagonal valen 0,1 (y n = 5).
 */
export function correlacionPrueba(
  simbolos: string[],
  rho = 0.7,
  opciones: { sintetico?: boolean; par?: [number, number] } = {},
): CorrelationOut {
  const par = opciones.par ?? [0, 1];
  const matriz = (desplazamiento: number) =>
    simbolos.map((_, i) =>
      simbolos.map((__, j) => {
        if (i === j) return 1;
        if ((i === 0 && j === 1) || (i === 1 && j === 0)) return rho - desplazamiento;
        return 0.1;
      }),
    );
  const fechas = ['2020-01-02', '2020-01-03', '2020-01-06', '2020-01-07', '2020-01-08'];
  const [pi, pj] = par;
  return {
    synthetic: opciones.sintetico ?? false,
    data_origin: opciones.sintetico ? 'SINTETICO' : 'HISTORICO',
    symbols: simbolos,
    pearson: matriz(0),
    spearman: matriz(0.02),
    nobs: simbolos.map((_, i) => simbolos.map((__, j) => (i === j ? 6 : 5))),
    pair: par,
    pair_symbols: [simbolos[pi] ?? '', simbolos[pj] ?? ''],
    window: 3,
    normalized: {
      dates: ['2020-01-01', ...fechas],
      series: Object.fromEntries(
        simbolos.map((s, k) => [s, [100, 101 + k, 102, null, 103, 104 - k]]),
      ),
    },
    rolling: { dates: fechas, values: [null, null, 0.4, 0.6, 0.8] },
    returns: {
      symbol_a: simbolos[pi] ?? '',
      symbol_b: simbolos[pj] ?? '',
      dates: fechas,
      a: [0.01, -0.02, null, 0.005, 0.001],
      b: [0.012, -0.015, 0.003, null, 0.002],
    },
    concepts: {
      correlacion: 'Correlación: texto de la API.',
      cointegracion: 'Cointegración: texto de la API.',
      aptitud_ou: 'Aptitud para OU: texto de la API.',
    },
    note: 'La correlación es un filtro exploratorio opcional.',
    warnings: [],
    series_meta: simbolos.map((s) => metaPrueba(s, opciones.sintetico)),
  };
}

/** Análisis mínimo del par: con evidencia y OU válido, o sin evidencia y OU no válido. */
export function analisisPrueba(conEvidencia: boolean): AnalysisOut {
  const ou = conEvidencia
    ? {
        status: 'valido',
        valid: true,
        time_unit: 'día de negociación',
        lam: 0.5289,
        mu: 0,
        sigma: 0.03,
        sigma_eq: 0.03,
        half_life: 1.31,
        message: 'El spread revierte.',
      }
    : {
        status: 'no_estacionario',
        valid: false,
        time_unit: 'día de negociación',
        message: 'El spread no muestra reversión estacionaria.',
      };
  return {
    synthetic: true,
    config: {},
    analysis: {
      status: conEvidencia ? 'evidencia' : 'evidencia_insuficiente',
      causes: [],
      discard_reasons: [],
      strategy_allowed: true,
      illustrative_only: !conEvidencia,
      time_unit: 'día de negociación',
      eg_decision: {
        direction: 'a_sobre_b',
        direction_was_auto: true,
        p_raw: { a_sobre_b: conEvidencia ? 0.0001 : 0.3, b_sobre_a: 0.4 },
        p_adjusted: { a_sobre_b: conEvidencia ? 0.0002 : 0.4612, b_sobre_a: 0.5 },
        evidence: conEvidencia,
        message: '',
      },
      ou,
      correlation_train: conEvidencia ? 0.32 : 0.89,
    },
  } as unknown as AnalysisOut;
}
