/**
 * Valores por defecto de la configuración (los mismos que la API, sección 7.1 y 9).
 *
 * La interfaz guarda solo los cambios del usuario (`config` del store es PARCIAL) y la
 * API completa el resto. Estos valores sirven para MOSTRAR el valor efectivo en los
 * formularios. Una prueba (defectos.test.ts) comprueba que coinciden con
 * ../backend/openapi.json.
 */
import type {
  AnalysisConfigIn,
  BetaRecalibration,
  CostParamsIn,
  ScoreWeights,
  StrategyParamsIn,
  ThresholdCell,
  ThresholdGrid,
} from '@/api/schema';

/** Configuración efectiva de cada sección: valores por defecto + cambios del usuario. */
export type AnalisisEfectivo = Required<AnalysisConfigIn>;
export type EstrategiaEfectiva = Required<StrategyParamsIn>;
export type CostesEfectivos = Required<CostParamsIn>;

export const DEFECTOS_ANALISIS: AnalisisEfectivo = {
  spread_type: 'log',
  alpha_level: 0.05,
  fdr_q: 0.05,
  fdr_method: 'bh',
  maxlag: 12,
  direction: null,
  split: { train: 0.6, validation: 0.2, test: 0.2 },
  min_train_obs: 500,
  stability_window: 252,
  stability_step: 63,
  max_fail_frac: 0.4,
  half_life_max: 126,
  half_life_min: 1,
  correlation_filter: false,
  correlation_min: 0.5,
  forecast_horizons: [1, 5, 20],
  forecast_level: 0.95,
  fdr_family: null,
};

export const DEFECTOS_ESTRATEGIA: EstrategiaEfectiva = {
  entry_z: 2,
  exit_z: 0.5,
  stop_z: 3.5,
  stop_loss_pct: 0.05,
  max_holding_mult: 3,
  max_holding_min: 5,
  max_holding_override: null,
  cooldown_bars: 5,
  rearm: true,
  initial_capital: 10000,
  gross_exposure_target: 1,
  max_leverage: 2,
  allow_short: true,
  integer_units: false,
  zscore_mode: 'fijo',
  rolling_window: 63,
  beta_recalibration: null,
};

export const DEFECTOS_COSTES: CostesEfectivos = {
  commission_bps: 5,
  slippage_bps_equity: 5,
  slippage_bps_crypto: 10,
  borrow_rate_annual: 0.03,
  financing_rate_annual: 0.05,
  day_count: 365,
};

/** Análisis efectivo: valores por defecto + cambios (la división se combina campo a campo). */
export function analisisEfectivo(cambios: AnalysisConfigIn): AnalisisEfectivo {
  return {
    ...DEFECTOS_ANALISIS,
    ...cambios,
    split: { ...DEFECTOS_ANALISIS.split, ...(cambios.split ?? {}) },
  };
}

export function estrategiaEfectiva(cambios: StrategyParamsIn): EstrategiaEfectiva {
  return { ...DEFECTOS_ESTRATEGIA, ...cambios };
}

export function costesEfectivos(cambios: CostParamsIn): CostesEfectivos {
  return { ...DEFECTOS_COSTES, ...cambios };
}

/**
 * Pesos por defecto del puntaje R1 del ranking (decisión H5; suman 1). «Restaurar por
 * defecto» del editor de pesos vuelve a estos valores (G35).
 */
export const DEFECTOS_PESOS: Required<ScoreWeights> = {
  cointegracion: 0.25,
  estabilidad: 0.2,
  vida_media: 0.15,
  calidad_ou: 0.15,
  costes: 0.1,
  validacion: 0.15,
};

/**
 * Recalibración móvil de β al activarla (sección C): estimar β con las últimas 252
 * observaciones y volver a estimarlo cada 21. Desactivada (`beta_recalibration = null`) es
 * el valor por defecto de la estrategia.
 */
export const DEFECTOS_RECALIBRACION: Required<BetaRecalibration> = { window: 252, every: 21 };

/**
 * Rejilla de umbrales por defecto (decisión H20): 5 valores de entrada × 4 de salida con el
 * stop actual de la estrategia (`stop_values = null`), K = 20 combinaciones. Son valores
 * para MOSTRAR y editar: copia las listas antes de cambiarlas.
 */
export const DEFECTOS_REJILLA: Required<ThresholdGrid> = {
  entry_values: [1.5, 1.75, 2, 2.25, 2.5],
  exit_values: [0, 0.25, 0.5, 0.75],
  stop_values: null,
};

/** Los tres umbrales EFECTIVOS de una estrategia (los que faltan, con su valor por defecto). */
export function umbralesDe(estrategia: StrategyParamsIn): ThresholdCell {
  return {
    entry_z: estrategia.entry_z ?? DEFECTOS_ESTRATEGIA.entry_z,
    exit_z: estrategia.exit_z ?? DEFECTOS_ESTRATEGIA.exit_z,
    stop_z: estrategia.stop_z ?? DEFECTOS_ESTRATEGIA.stop_z,
  };
}

/** True si dos ternas de umbrales son iguales (entrada, salida y stop). */
export function mismosUmbrales(x: ThresholdCell, y: ThresholdCell): boolean {
  return x.entry_z === y.entry_z && x.exit_z === y.exit_z && x.stop_z === y.stop_z;
}
