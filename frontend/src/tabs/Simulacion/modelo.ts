/**
 * Lógica pura de la pestaña «7. Simulación sintética»: parámetros, peticiones a la API
 * y transformaciones de la respuesta para dibujarla. Sin React: se prueba con Vitest.
 *
 * La simulación la hace siempre la API con la transición EXACTA del OU (no Euler). Aquí
 * solo se calculan expresiones cerradas de la teoría (b = e^{−λ}, σ_eq, vida media) para
 * explicar los parámetros antes de simular.
 */
import type { SimulateRequest, SimulationOut, SyntheticRequest } from '@/api';

/** Parámetros que el usuario controla en la pestaña. */
export interface ParametrosSimulacion {
  /** λ: velocidad de reversión (1/día de negociación), > 0. */
  lam: number;
  /** μ: nivel de referencia del proceso (referencia estadística del modelo). */
  mu: number;
  /** σ: intensidad del ruido (unidades del spread por √día), > 0. */
  sigma: number;
  /** X₀: valor inicial (distinto de μ). */
  x0: number;
  /** Horizonte en días de negociación (1 a 2.520). */
  horizonte: number;
  /** Trayectorias simuladas (1 a 500): todas entran en las estadísticas. */
  trayectorias: number;
  /** Trayectorias que se dibujan (0 a 100, como máximo `trayectorias`). */
  dibujadas: number;
  /** Semilla (entero ≥ 0): misma semilla, mismas trayectorias. */
  semilla: number;
}

/** Límites de la API (`SimulateRequest`). */
export const LIMITES = {
  horizonteMax: 2520,
  trayectoriasMax: 500,
  dibujadasMax: 100,
} as const;

/** Valores iniciales: los del ejemplo de la API (vida media ≈ 13,9 días, z inicial ≈ 1,6). */
export const PARAMETROS_INICIALES: ParametrosSimulacion = {
  lam: 0.05,
  mu: 0,
  sigma: 0.02,
  x0: 0.1,
  horizonte: 252,
  trayectorias: 200,
  dibujadas: 50,
  semilla: 42,
};

/** Ejemplos de parámetros para comparar (no son datos: solo valores de λ, σ y X₀). */
export interface EjemploParametros {
  id: string;
  etiqueta: string;
  /** Qué enseña el ejemplo. */
  leccion: string;
  cambios: Partial<ParametrosSimulacion>;
}

export const EJEMPLOS: readonly EjemploParametros[] = [
  {
    id: 'base',
    etiqueta: 'Reversión moderada (λ = 0,05; vida media ≈ 13,9 días)',
    leccion:
      'La desviación esperada se reduce a la mitad en unas dos semanas de negociación: dentro del rango que el laboratorio considera operable con datos diarios.',
    cambios: { lam: 0.05, mu: 0, sigma: 0.02, x0: 0.1, horizonte: 252 },
  },
  {
    id: 'lenta',
    etiqueta: 'Reversión lenta (λ = 0,004; vida media ≈ 173 días)',
    leccion:
      'Revierte, pero tan despacio que muchas trayectorias no cruzan μ en un año: el laboratorio descartaría un spread así por vida media mayor que 126 días.',
    cambios: { lam: 0.004, mu: 0, sigma: 0.006, x0: 0.1, horizonte: 504 },
  },
  {
    id: 'rapida',
    etiqueta: 'Reversión muy rápida (λ = 1; vida media ≈ 0,7 días)',
    leccion:
      'La desviación desaparece en menos de un día: con cierres diarios no da tiempo a operar (la orden se ejecuta en t+1), y el laboratorio lo descarta por vida media menor que 1 día.',
    cambios: { lam: 1, mu: 0, sigma: 0.05, x0: 0.1, horizonte: 20 },
  },
] as const;

/** Problemas de validación en español (vacío si los parámetros son válidos). */
export function validarParametros(p: ParametrosSimulacion): string[] {
  const errores: string[] = [];
  if (!(p.lam > 0) || !Number.isFinite(p.lam)) errores.push('λ debe ser un número mayor que 0.');
  if (!(p.sigma > 0) || !Number.isFinite(p.sigma))
    errores.push('σ debe ser un número mayor que 0.');
  if (!Number.isFinite(p.mu)) errores.push('μ debe ser un número.');
  if (!Number.isFinite(p.x0)) errores.push('X₀ debe ser un número.');
  else if (p.x0 === p.mu)
    errores.push(
      'X₀ debe ser distinto de μ: el tiempo hasta cruzar μ y la vida media empírica se miden desde una desviación inicial distinta de cero.',
    );
  if (!Number.isInteger(p.horizonte) || p.horizonte < 1 || p.horizonte > LIMITES.horizonteMax)
    errores.push('El horizonte debe ser un entero entre 1 y 2.520 días de negociación.');
  if (
    !Number.isInteger(p.trayectorias) ||
    p.trayectorias < 1 ||
    p.trayectorias > LIMITES.trayectoriasMax
  )
    errores.push('Las trayectorias deben ser un entero entre 1 y 500.');
  if (!Number.isInteger(p.dibujadas) || p.dibujadas < 0 || p.dibujadas > LIMITES.dibujadasMax)
    errores.push('Las trayectorias dibujadas deben ser un entero entre 0 y 100.');
  if (!Number.isInteger(p.semilla) || p.semilla < 0)
    errores.push('La semilla debe ser un entero mayor o igual que 0.');
  return errores;
}

/** Cuerpo de `POST /api/ou/simulate` (las dibujadas nunca superan las simuladas). */
export function peticionSimulacion(p: ParametrosSimulacion): SimulateRequest {
  return {
    lam: p.lam,
    mu: p.mu,
    sigma: p.sigma,
    x0: p.x0,
    horizon: p.horizonte,
    n_paths: p.trayectorias,
    seed: p.semilla,
    paths_returned: Math.min(p.dibujadas, p.trayectorias),
  };
}

/**
 * Cuerpo de `POST /api/data/synthetic` para un par COINTEGRADO cuyo spread es un OU con
 * estos λ, μ, σ y X₀ (log A = α + β·log B + X). El resto (observaciones, fecha inicial,
 * α, β y la serie B) toma los valores por defecto del generador.
 */
export function peticionParSintetico(p: ParametrosSimulacion): SyntheticRequest {
  return {
    scenario: 'cointegrado',
    seed: p.semilla,
    ou_lambda: p.lam,
    ou_mu: p.mu,
    ou_sigma: p.sigma,
    x0: p.x0,
  };
}

/** Magnitudes teóricas del OU con Δt = 1 día de negociación (MATEMATICAS §8). */
export interface TeoriaOU {
  /** Coeficiente AR(1) diario b = e^{−λ}. */
  b: number;
  /** σ_eq = σ/√(2λ). */
  sigmaEq: number;
  /** Vida media ln 2/λ, en días de negociación. */
  vidaMedia: number;
  /** z inicial (X₀ − μ)/σ_eq. */
  zInicial: number;
}

export function teoriaOU(p: Pick<ParametrosSimulacion, 'lam' | 'sigma' | 'mu' | 'x0'>): TeoriaOU {
  const sigmaEq = p.sigma / Math.sqrt(2 * p.lam);
  return {
    b: Math.exp(-p.lam),
    sigmaEq,
    vidaMedia: Math.LN2 / p.lam,
    zInicial: (p.x0 - p.mu) / sigmaEq,
  };
}

export type VeredictoVidaMedia = 'demasiado_rapida' | 'en_rango' | 'demasiado_lenta';

/**
 * Compara la vida media con el rango operable del análisis (por defecto [1, 126] días,
 * sección 6.1): fuera de él, el panel de descarte lo marcaría.
 */
export function veredictoVidaMedia(vida: number, min: number, max: number): VeredictoVidaMedia {
  if (vida < min) return 'demasiado_rapida';
  if (vida > max) return 'demasiado_lenta';
  return 'en_rango';
}

/** Un punto (t, valor) con valor numérico; descarta nulos y no finitos. */
function finito(x: number | null | undefined): x is number {
  return typeof x === 'number' && Number.isFinite(x);
}

/**
 * Fracción de la desviación inicial que queda en cada instante: (m_t − μ)/(X₀ − μ),
 * para la media empírica de las trayectorias y para la teórica (e^{−λt}). Vale 1 en
 * t = 0 y 0,5 en la vida media.
 */
export function fraccionRestante(sim: SimulationOut): {
  t: number[];
  empirica: (number | null)[];
  teorica: (number | null)[];
} {
  const d = sim.x0 - sim.mu;
  const t: number[] = [];
  const empirica: (number | null)[] = [];
  const teorica: (number | null)[] = [];
  sim.time_grid.forEach((ti, i) => {
    if (!finito(ti)) return;
    t.push(ti);
    const e = sim.mean_empirical[i];
    const th = sim.mean_theoretical[i];
    empirica.push(finito(e) && d !== 0 ? (e - sim.mu) / d : null);
    teorica.push(finito(th) && d !== 0 ? (th - sim.mu) / d : null);
  });
  return { t, empirica, teorica };
}

/** Barras del histograma del tiempo de cruce: centro, ancho y recuento de cada intervalo. */
export interface BarraHistograma {
  desde: number;
  hasta: number;
  centro: number;
  ancho: number;
  cuenta: number;
}

export function barrasHistograma(hist: SimulationOut['crossing_hist']): BarraHistograma[] {
  const barras: BarraHistograma[] = [];
  hist.counts.forEach((cuenta, i) => {
    const desde = hist.bins[i];
    const hasta = hist.bins[i + 1];
    if (!finito(desde) || !finito(hasta)) return;
    barras.push({ desde, hasta, centro: (desde + hasta) / 2, ancho: hasta - desde, cuenta });
  });
  return barras;
}

/**
 * Índices de una malla para una tabla legible: como mucho `max` filas repartidas, siempre
 * con la primera y la última.
 */
export function indicesMuestra(n: number, max: number): number[] {
  if (n <= 0) return [];
  if (n <= max) return Array.from({ length: n }, (_, i) => i);
  const paso = (n - 1) / (max - 1);
  const r = new Set<number>();
  for (let k = 0; k < max; k++) r.add(Math.round(k * paso));
  return [...r].sort((a, b) => a - b);
}

/** Cuántas trayectorias cruzaron μ dentro del horizonte. */
export function cruzaron(sim: SimulationOut): number {
  return sim.n_paths - sim.n_not_crossed;
}

/** Ejemplo cuyos valores coinciden con los parámetros actuales, si lo hay. */
export function ejemploActivo(p: ParametrosSimulacion): EjemploParametros | undefined {
  return EJEMPLOS.find((e) =>
    (Object.keys(e.cambios) as (keyof ParametrosSimulacion)[]).every((k) => p[k] === e.cambios[k]),
  );
}
