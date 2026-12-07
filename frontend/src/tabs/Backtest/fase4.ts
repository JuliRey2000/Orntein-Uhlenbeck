/**
 * Utilidades puras de la fase 4 en la pestaña 6: el avance por ventanas (dirección por
 * ventana, vida media solo con el OU válido, causa de «sin operar»), la línea de β de un
 * segmento (fijo o recalibrado) y la comparación de β fijo frente a recalibrado (C.4).
 */
import type {
  BacktestOut,
  BacktestSegmentOut,
  BetaRecalibration,
  Metrics,
  RebalanceSummary,
  RecalibrationSegment,
  RunConfigIn,
  WalkForwardWindowOut,
} from '@/api';
import { tituloCausa } from '@/lib/estados';
import {
  formatDecimal,
  formatDias,
  formatEntero,
  formatMoneda,
  formatNumber,
  formatPorcentaje,
} from '@/lib/format';
import type { ParElegido } from '@/store';

import { AYUDAS_COMPARACION_BETA } from './textos';

/**
 * Identidad completa del par elegido (A, B, sus ejecutables y sus instantáneas): un resultado
 * calculado con otro par (u otros datos del mismo símbolo) no se muestra como si fuera de este.
 */
export function claveParCompleta(par: ParElegido): string {
  return (['a', 'b', 'execA', 'execB'] as const)
    .map((k) => {
      const r = par[k];
      return r ? `${r.provider}:${r.symbol}:${r.snapshot_id ?? ''}` : '-';
    })
    .join('|');
}

// ------------------------------------------------------------------ avance por ventanas

/** True si el dependiente de la ventana es distinto del de la ventana anterior. */
export function cambiaDireccion(ventanas: readonly WalkForwardWindowOut[], i: number): boolean {
  if (i === 0) return false;
  const anterior = ventanas[i - 1];
  const actual = ventanas[i];
  return !!anterior?.dependent && !!actual?.dependent && anterior.dependent !== actual.dependent;
}

/** Vida media de la ventana: solo con el OU válido; si no, la razón (§17). */
export function textoVidaMedia(w: WalkForwardWindowOut, unidad?: string): string {
  if (!w.ou_valid || w.half_life === null || w.half_life === undefined) {
    return '— (OU no válido)';
  }
  return formatDias(w.half_life, unidad ? { unidad } : {});
}

/** «Sí» o «Sin operar: <causa>». */
export function textoOpero(w: WalkForwardWindowOut): string {
  if (w.traded) return 'Sí';
  return w.not_traded_code ? `Sin operar: ${tituloCausa(w.not_traded_code)}` : 'Sin operar';
}

// ------------------------------------------------------- β fijo frente a recalibrado

/**
 * Coeficiente con 4 decimales FIJOS (α, β, b̂, σ_eq, λ, μ): en una columna, todos con los mismos
 * decimales. Antes se quitaban los ceros finales y la tabla de tramos mezclaba «1,07» con
 * «0,9512».
 */
export const coef = (x: number | null | undefined) => formatNumber(x, 4);

/**
 * β del segmento en su línea de resumen (C.5): con β recalibrado, «por tramos» con su rango;
 * con β fijo, el de la formación «(fijo de formación)». Vacío si no hay β.
 */
export function textoBetaSegmento(seg: Pick<BacktestSegmentOut, 'beta' | 'rebalancing'>): string {
  const r = seg.rebalancing;
  if (r) {
    const betas = r.segments.flatMap((t) =>
      t.valid && typeof t.beta === 'number' && Number.isFinite(t.beta) ? [t.beta] : [],
    );
    const validos = r.segments.filter((t) => t.valid).length;
    const rango =
      betas.length > 0
        ? `β entre ${coef(Math.min(...betas))} y ${coef(Math.max(...betas))}`
        : 'sin tramos válidos';
    const fijo =
      seg.beta !== null && seg.beta !== undefined
        ? `; β fijo de formación = ${coef(seg.beta)}`
        : '';
    return ` · β recalibrado por tramos (${formatEntero(validos)} de ${formatEntero(r.segments.length)} tramos válidos, ${rango}${fijo})`;
  }
  if (seg.beta === null || seg.beta === undefined) return '';
  return ` · β = ${coef(seg.beta)} (fijo de formación)`;
}

/** Resultado de la comparación: los dos backtests y los parámetros con que se pidió. */
export interface ResultadoComparacionBeta {
  fijo: BacktestOut;
  recalibrado: BacktestOut;
  parametros: Required<BetaRecalibration>;
}

/** Configuración con la recalibración quitada (null) o puesta (los parámetros dados). */
export function configConBeta(
  base: RunConfigIn,
  recalibracion: Required<BetaRecalibration> | null,
): RunConfigIn {
  return {
    ...base,
    include_test: false,
    strategy: {
      ...(base.strategy ?? {}),
      beta_recalibration: recalibracion ? { ...recalibracion } : null,
    },
  };
}

/**
 * Resumen de los tramos: válidos, con ADF que rechaza (informativo) y con b̂ estimado (sin
 * ninguno, todos tuvieron datos insuficientes y no hay potencia del ADF de la que hablar).
 */
export function resumenTramos(segmentos: readonly RecalibrationSegment[]): {
  total: number;
  validos: number;
  adfRechaza: number;
  conEstimacion: number;
} {
  return {
    total: segmentos.length,
    validos: segmentos.filter((s) => s.valid).length,
    adfRechaza: segmentos.filter((s) => s.adf_rejects === true).length,
    conEstimacion: segmentos.filter((s) => s.b_hat !== null && s.b_hat !== undefined).length,
  };
}

export interface FilaComparacion {
  clave: string;
  metrica: string;
  ayuda?: string;
  fijo: string;
  recalibrado: string;
  diferencia: string;
}

function diferenciaNumero(
  a: number | null | undefined,
  b: number | null | undefined,
  formato: (x: number) => string,
): string {
  if (typeof a !== 'number' || typeof b !== 'number') return '—';
  return formato(b - a);
}

/** Filas de la tabla lado a lado (C.4). */
export function filasComparacion(
  fijo: Metrics | null,
  recal: Metrics | null,
  rebalanceo: RebalanceSummary | null,
  moneda: string | null,
): FilaComparacion[] {
  const dinero = (x: number | null | undefined, signo = false) =>
    formatMoneda(x, moneda, { signo });
  const nReb = rebalanceo?.n_rebalances ?? 0;
  const costeReb = rebalanceo?.rebalance_costs ?? 0;
  return [
    {
      clave: 'sharpe',
      metrica: 'Sharpe (validación)',
      fijo: formatDecimal(fijo?.sharpe, 2),
      recalibrado: formatDecimal(recal?.sharpe, 2),
      diferencia: diferenciaNumero(fijo?.sharpe, recal?.sharpe, (d) =>
        formatNumber(d, { decimales: 2, signo: true }),
      ),
    },
    {
      clave: 'neto',
      metrica: 'PnL neto',
      fijo: dinero(fijo?.net_pnl, true),
      recalibrado: dinero(recal?.net_pnl, true),
      diferencia: diferenciaNumero(fijo?.net_pnl, recal?.net_pnl, (d) => dinero(d, true)),
    },
    {
      clave: 'dd',
      metrica: 'Drawdown máximo',
      fijo: formatPorcentaje(fijo?.max_drawdown, 2),
      recalibrado: formatPorcentaje(recal?.max_drawdown, 2),
      diferencia: diferenciaNumero(
        fijo?.max_drawdown,
        recal?.max_drawdown,
        (d) => `${formatNumber(d * 100, { decimales: 2, signo: true })} pp`,
      ),
    },
    {
      clave: 'operaciones',
      metrica: 'Operaciones cerradas',
      fijo: formatEntero(fijo?.n_trades),
      recalibrado: formatEntero(recal?.n_trades),
      diferencia: diferenciaNumero(fijo?.n_trades, recal?.n_trades, (d) =>
        formatNumber(d, { decimales: 0, signo: true }),
      ),
    },
    {
      clave: 'rebalanceos',
      metrica: 'Rebalanceos de β',
      ayuda: AYUDAS_COMPARACION_BETA.rebalanceos,
      fijo: '0 (β fijo)',
      recalibrado: formatEntero(nReb),
      diferencia: formatNumber(nReb, { decimales: 0, signo: true }),
    },
    {
      clave: 'coste-rebalanceos',
      metrica: 'Coste de los rebalanceos (comisión + slippage)',
      ayuda: AYUDAS_COMPARACION_BETA.rebalanceos,
      fijo: dinero(0),
      recalibrado: dinero(costeReb),
      diferencia: dinero(costeReb, true),
    },
    {
      clave: 'costes',
      metrica: 'Costes totales (incluidos los rebalanceos)',
      fijo: dinero(fijo?.total_costs),
      recalibrado: dinero(recal?.total_costs),
      diferencia: diferenciaNumero(fijo?.total_costs, recal?.total_costs, (d) => dinero(d, true)),
    },
    {
      clave: 'rendimiento',
      metrica: 'Rendimiento total',
      fijo: formatPorcentaje(fijo?.total_return, 2, { signo: true }),
      recalibrado: formatPorcentaje(recal?.total_return, 2, { signo: true }),
      diferencia: diferenciaNumero(
        fijo?.total_return,
        recal?.total_return,
        (d) => `${formatNumber(d * 100, { decimales: 2, signo: true })} pp`,
      ),
    },
  ];
}
