/**
 * Selectores del estado global. Devuelven valores ya existentes o primitivos, así que
 * se pueden usar directamente con `useLab(selector)` sin bucles de renderizado.
 * Para combinar varios valores en un objeto, usa `useShallow` (ver CONVENCIONES.md).
 */
import { esMetaSintetica, ouValido } from '@/api/tipos';
import type { OUValidOut, PairAnalysisOut, PairStatus } from '@/api/schema';

import type { EstadoLab, EstadoOperacion, Operacion } from './tipos';

/** True si el par actual (o su análisis) usa datos SINTÉTICOS: activa la etiqueta y el estilo. */
export function selectEsSintetico(s: EstadoLab): boolean {
  const { series, par } = s;
  return (
    esMetaSintetica(series.a) ||
    esMetaSintetica(series.b) ||
    esMetaSintetica(series.execA) ||
    esMetaSintetica(series.execB) ||
    par.a?.provider === 'synthetic' ||
    par.b?.provider === 'synthetic' ||
    s.analisis?.synthetic === true ||
    s.backtest?.synthetic === true
  );
}

/** True si hay series A y B elegidas. */
export function selectParCompleto(s: EstadoLab): boolean {
  return s.par.a !== null && s.par.b !== null;
}

/** Análisis del par (PairAnalysisOut) o null. */
export function selectAnalisisPar(s: EstadoLab): PairAnalysisOut | null {
  return s.analisis?.analysis ?? null;
}

/** Estado del par según el último análisis, o null si no hay análisis. */
export function selectEstadoPar(s: EstadoLab): PairStatus | null {
  return s.analisis?.analysis.status ?? null;
}

/** OU válido del último análisis, o null (sección 17: sin él no hay vida media ni bandas). */
export function selectOUValido(s: EstadoLab): OUValidOut | null {
  return ouValido(s.analisis?.analysis);
}

/** Etiqueta del par: «KO / PEP», «^GSPC (opera SPY) / GLD»; '' si no hay par. */
export function selectEtiquetaPar(s: EstadoLab): string {
  const { a, b, execA, execB } = s.par;
  if (!a && !b) return '';
  const pierna = (ref: typeof a, exec: typeof a) =>
    ref ? (exec ? `${ref.symbol} (opera ${exec.symbol})` : ref.symbol) : '¿?';
  return `${pierna(a, execA)} / ${pierna(b, execB)}`;
}

/** Moneda del par (la de la serie A), o null si no se conoce. */
export function selectMoneda(s: EstadoLab): string | null {
  return s.series.a?.asset.currency ?? s.series.b?.asset.currency ?? null;
}

/** Estado de carga y error de una operación: `useLab(selectOperacion('analizar'))`. */
export function selectOperacion(op: Operacion): (s: EstadoLab) => EstadoOperacion {
  return (s) => s.operaciones[op];
}

/** True si alguna operación está en curso. */
export function selectAlgoCargando(s: EstadoLab): boolean {
  return Object.values(s.operaciones).some((o) => o.cargando);
}

/**
 * Ayuda de una línea de una métrica del backtest (`glosario.metric_help` de la API):
 * `useLab(selectAyudaMetrica('sharpe'))`. undefined si el glosario no se cargó.
 */
export function selectAyudaMetrica(clave: string): (s: EstadoLab) => string | undefined {
  return (s) => s.glosario?.metric_help?.[clave];
}
