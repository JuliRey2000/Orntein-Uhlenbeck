/**
 * Comparación entre los parámetros con que se GENERÓ un par sintético y los que el
 * análisis ESTIMA a partir de sus precios (solo si el OU estimado es válido).
 */
import { esOUValido, type OUOut } from '@/api';

/** Lee un número de los parámetros efectivos del generador (`SyntheticOut.params`). */
export function numeroDe(params: Record<string, unknown>, clave: string): number | null {
  const v = params[clave];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** Escenarios del generador cuyo spread es un OU (en los demás, λ, μ y σ no se usan). */
const ESCENARIOS_CON_OU: readonly string[] = ['cointegrado', 'cointegrado_baja_correlacion'];

/** True si el escenario sintético genera el spread con un OU (λ, μ, σ y X₀ tienen sentido). */
export function escenarioConOU(escenario: unknown): boolean {
  return typeof escenario === 'string' && ESCENARIOS_CON_OU.includes(escenario);
}

export interface FilaComparacion {
  clave: string;
  etiqueta: string;
  generador: number | null;
  estimado: number | null;
  /** True si el valor es una duración en días de negociación. */
  dias?: boolean;
}

/**
 * Filas «generador frente a estimado». Vacío si el OU estimado no es válido (sin él no se
 * muestran λ, μ, σ, σ_eq ni vida media, sección 17) o si el escenario de `params.scenario`
 * no genera un spread OU (sus λ, μ y σ por defecto no intervienen en los precios).
 */
export function comparacionGeneradorEstimado(
  params: Record<string, unknown>,
  ou: OUOut | null | undefined,
): FilaComparacion[] {
  if (!esOUValido(ou)) return [];
  if ('scenario' in params && !escenarioConOU(params['scenario'])) return [];
  const lam = numeroDe(params, 'ou_lambda');
  const sigma = numeroDe(params, 'ou_sigma');
  const sigmaEq = lam !== null && sigma !== null && lam > 0 ? sigma / Math.sqrt(2 * lam) : null;
  const vida = lam !== null && lam > 0 ? Math.LN2 / lam : null;
  return [
    { clave: 'lam', etiqueta: 'λ (1/día)', generador: lam, estimado: ou.lam },
    { clave: 'vida', etiqueta: 'Vida media', generador: vida, estimado: ou.half_life, dias: true },
    { clave: 'sigma', etiqueta: 'σ (por √día)', generador: sigma, estimado: ou.sigma },
    { clave: 'sigma_eq', etiqueta: 'σ_eq', generador: sigmaEq, estimado: ou.sigma_eq },
    {
      clave: 'mu',
      etiqueta: 'μ (referencia estadística del modelo)',
      generador: numeroDe(params, 'ou_mu'),
      estimado: ou.mu,
    },
  ];
}
