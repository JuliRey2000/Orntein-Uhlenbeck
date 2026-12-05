/**
 * Datos de prueba (solo para las pruebas de Vitest de esta pestaña): respuestas con la
 * forma de POST /api/ou/simulate y /api/data/synthetic, y OU válido e inválido.
 */
import type { OUOut, SeriesMetaOut, SimulationOut, SyntheticOut } from '@/api';

/** Simulación pequeña (λ = 0,05, μ = 0, σ = 0,02, X₀ = 0,1; 4 días, 3 trayectorias). */
export function simulacionPrueba(cambios: Partial<SimulationOut> = {}): SimulationOut {
  const media = [0.1, 0.0951, 0.0905, 0.0861, 0.0819];
  return {
    synthetic: true,
    label: 'SINTÉTICO',
    lam: 0.05,
    mu: 0,
    sigma: 0.02,
    x0: 0.1,
    horizon: 4,
    n_paths: 3,
    seed: 42,
    time_unit: 'día de negociación',
    sigma_eq: 0.0632,
    half_life_theoretical: 13.86,
    half_life_empirical: null,
    time_grid: [0, 1, 2, 3, 4],
    paths: [
      [0.1, 0.09, 0.07, 0.04, -0.01],
      [0.1, 0.11, 0.1, 0.09, 0.08],
    ],
    n_paths_returned: 2,
    paths_note: 'Se muestran 2 de 3 trayectorias; las medias y las bandas usan las 3.',
    mean_empirical: [0.1, 0.1, 0.09, null, 0.05],
    mean_theoretical: media,
    band_lower_theoretical: media.map((m) => m - 0.05),
    band_upper_theoretical: media.map((m) => m + 0.05),
    stationary_lower: media.map(() => -0.1264),
    stationary_upper: media.map(() => 0.1264),
    crossing_times: [4, null, null],
    crossing_time_median: null,
    crossing_hist: { bins: [3, 4, 5], counts: [0, 1] },
    n_not_crossed: 2,
    notes: ['La reversión es una tendencia de la media, no de cada trayectoria.'],
    ...cambios,
  };
}

export function metaSintetica(symbol: string): SeriesMetaOut {
  return {
    asset: {
      symbol,
      name: symbol,
      asset_class: 'otro',
      currency: 'USD',
      provider: 'synthetic',
      origin: 'SINTETICO',
    },
    price_type: 'sintetico',
    snapshot_id: `snap-${symbol}`,
    n_obs: 1500,
    coverage_start: '2015-01-02',
    coverage_end: '2020-10-02',
    requested_start: '2015-01-02',
    requested_end: '2020-10-02',
  };
}

export function sinteticoPrueba(): SyntheticOut {
  return {
    synthetic: true,
    label: 'SINTÉTICO',
    scenario: 'cointegrado',
    scenario_label: 'Cointegrado (spread OU)',
    a: metaSintetica('SINT-COINT-A'),
    b: metaSintetica('SINT-COINT-B'),
    params: {
      ou_lambda: 0.05,
      ou_mu: 0,
      ou_sigma: 0.02,
      x0: 0.1,
      alpha: 0.5,
      beta: 1.2,
      seed: 42,
    },
    note: 'Datos SINTÉTICOS generados con semilla 42.',
  };
}

const BASE_OU = {
  nobs: 899,
  dt: 1,
  time_unit: 'día de negociación',
  message: '',
  df_alpha: 0.05,
  df_estimated_residual: true,
  near_unit_root: false,
};

export function ouValidoPrueba(): OUOut {
  return {
    ...BASE_OU,
    status: 'valido',
    valid: true,
    message: 'OU válido.',
    lam: 0.0478,
    mu: 0.0003,
    sigma: 0.0201,
    sigma_eq: 0.065,
    half_life: 14.5,
    units: {} as never,
  };
}

export function ouInvalidoPrueba(): OUOut {
  return {
    ...BASE_OU,
    status: 'no_estacionario',
    valid: false,
    message: 'El spread no parece estacionario: no se estima el OU.',
  };
}
