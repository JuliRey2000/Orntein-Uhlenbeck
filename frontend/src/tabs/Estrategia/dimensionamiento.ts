/**
 * Cálculos de la pestaña «5. Estrategia» que solo sirven para EXPLICAR (el backtest lo
 * hace la API): dimensionamiento de las piernas (7.3, decisiones S5, S7 y S9), tiempo
 * máximo (7.1) y precios del último cierre mostrado. Replican `mrlab.strategy.sizing` y
 * `StrategyParams.max_holding_bars` para que el ejemplo numérico coincida con el motor.
 */
import type { HedgeFit, PairAnalysisOut, Side, SpreadType } from '@/api';

export interface EntradaDimensionamiento {
  lado: Side;
  /** β del spread (fijo de formación). */
  beta: number;
  tipoSpread: SpreadType;
  /** Precio de la pierna dependiente (y). */
  precioY: number;
  /** Precio de la pierna independiente (x). */
  precioX: number;
  /** Capital al cierre de la señal. */
  capital: number;
  /** Exposición bruta objetivo / capital (1 = 100 %). */
  exposicionObjetivo: number;
  apalancamientoMax: number;
  permitirCortos: boolean;
  unidadesEnteras: boolean;
}

export interface ResultadoDimensionamiento {
  ejecutable: boolean;
  /** Motivo en español si no es ejecutable o si se redujo el tamaño. */
  motivos: string[];
  /** Exposición bruta objetivo = objetivo × capital. */
  objetivo: number;
  /** Tope = apalancamiento máximo × capital. */
  tope: number;
  /** True si el objetivo superaba el tope y se redujo. */
  reducido: boolean;
  /** Exposición bruta usada (G = min(objetivo, tope)). */
  g: number;
  /** Nocional de la pierna y (solo spread logarítmico): N = G / (1 + |β|). */
  nocionalBase: number | null;
  qY: number;
  qX: number;
  nocionalY: number;
  nocionalX: number;
  exposicionBruta: number;
  exposicionNeta: number;
  apalancamiento: number;
  /** Piernas que quedarían cortas (y, x). */
  cortas: { y: boolean; x: boolean };
}

/** (¿y queda corta?, ¿x queda corta?) para un lado y β (sección 12.3 de MATEMATICAS.md). */
export function piernasCortas(lado: Side, beta: number): { y: boolean; x: boolean } {
  if (lado === 'corto_spread') return { y: true, x: beta < 0 };
  return { y: false, x: beta > 0 };
}

export const MOTIVO_SIN_CORTOS =
  'Señal no ejecutable: requiere vender en corto al menos una pierna y las ventas en corto están desactivadas. La estrategia de pares necesita ambas piernas a la vez; en cripto spot, el corto real requiere derivados (fuera del alcance de la v1).';

/** Dimensiona una entrada como el motor (`size_position`). */
export function dimensionar(e: EntradaDimensionamiento): ResultadoDimensionamiento {
  const cortas = piernasCortas(e.lado, e.beta);
  const base: ResultadoDimensionamiento = {
    ejecutable: false,
    motivos: [],
    objetivo: e.exposicionObjetivo * e.capital,
    tope: e.apalancamientoMax * e.capital,
    reducido: false,
    g: 0,
    nocionalBase: null,
    qY: 0,
    qX: 0,
    nocionalY: 0,
    nocionalX: 0,
    exposicionBruta: 0,
    exposicionNeta: 0,
    apalancamiento: 0,
    cortas,
  };
  if (!(Number.isFinite(e.capital) && e.capital > 0)) {
    return { ...base, motivos: ['El capital es cero o negativo: no se abren posiciones.'] };
  }
  if (![e.precioY, e.precioX].every((p) => Number.isFinite(p) && p > 0)) {
    return {
      ...base,
      motivos: ['Algún precio no es un número positivo: no se puede dimensionar.'],
    };
  }
  if (!Number.isFinite(e.beta)) {
    return { ...base, motivos: ['El hedge ratio β no es un número finito.'] };
  }
  if (!e.permitirCortos && (cortas.y || cortas.x)) {
    return { ...base, motivos: [MOTIVO_SIN_CORTOS] };
  }

  const reducido = base.objetivo > base.tope;
  const g = reducido ? base.tope : base.objetivo;
  const motivos = reducido
    ? [
        'La exposición bruta objetivo supera el apalancamiento máximo: se reduce al tope y queda registrado.',
      ]
    : [];
  const signo = e.lado === 'largo_spread' ? 1 : -1;
  let qY: number;
  let qX: number;
  let nocionalBase: number | null = null;
  if (e.tipoSpread === 'log') {
    nocionalBase = g / (1 + Math.abs(e.beta));
    qY = (signo * nocionalBase) / e.precioY;
    qX = (-signo * e.beta * nocionalBase) / e.precioX;
  } else {
    qY = (signo * g) / (e.precioY + Math.abs(e.beta) * e.precioX);
    qX = -e.beta * qY;
  }
  if (e.unidadesEnteras) {
    qY = Math.trunc(qY);
    qX = Math.trunc(qX);
  }
  qY = sinMenosCero(qY);
  qX = sinMenosCero(qX);
  if (qY === 0 || qX === 0) {
    const porque =
      e.beta === 0
        ? 'Con β = 0 la pierna B queda en 0 unidades'
        : 'Al redondear a unidades enteras (hacia cero) una de las piernas queda en 0 unidades';
    return {
      ...base,
      reducido,
      g,
      nocionalBase,
      motivos: [
        ...motivos,
        `${porque}: no se opera, porque una sola pierna no es una estrategia de pares.`,
      ],
    };
  }
  const nocionalY = qY * e.precioY;
  const nocionalX = qX * e.precioX;
  const bruta = Math.abs(nocionalY) + Math.abs(nocionalX);
  return {
    ...base,
    ejecutable: true,
    motivos,
    reducido,
    g,
    nocionalBase,
    qY,
    qX,
    nocionalY,
    nocionalX,
    exposicionBruta: bruta,
    exposicionNeta: nocionalY + nocionalX,
    apalancamiento: bruta / e.capital,
  };
}

function sinMenosCero(x: number): number {
  return Object.is(x, -0) ? 0 : x;
}

/** Redondeo «al par» (como `round` de Python, que usa el motor): 2,5 → 2; 3,5 → 4. */
export function redondearAlPar(x: number): number {
  const piso = Math.floor(x);
  const diferencia = x - piso;
  if (Math.abs(diferencia - 0.5) < 1e-9) return piso % 2 === 0 ? piso : piso + 1;
  return Math.round(x);
}

/**
 * Tiempo máximo en observaciones (`StrategyParams.max_holding_bars`): el valor fijo si
 * existe; si no, max(mínimo, redondeo(múltiplo × vida media)).
 */
export function tiempoMaximo(
  p: { max_holding_mult: number; max_holding_min: number; max_holding_override: number | null },
  vidaMedia: number | null,
): number {
  if (p.max_holding_override !== null) return p.max_holding_override;
  if (vidaMedia === null || !Number.isFinite(vidaMedia)) return p.max_holding_min;
  return Math.max(p.max_holding_min, redondearAlPar(p.max_holding_mult * vidaMedia));
}

export interface PreciosEjemplo {
  fecha: string;
  /** Símbolo e instrumento operado de la pierna dependiente (y). */
  simboloY: string;
  simboloX: string;
  precioY: number;
  precioX: number;
  /** True si son precios de los instrumentos ejecutables (proxies). */
  ejecutables: boolean;
}

/**
 * Precios del último cierre con dato en las dos piernas (los del análisis, que terminan
 * al final de la validación), orientados como el spread: y = dependiente, x = independiente.
 * Si hay proxies ejecutables, usa sus precios (son los que se operan).
 */
export function preciosUltimoCierre(
  analisis: Pick<
    PairAnalysisOut,
    'prices' | 'exec_prices' | 'symbol_a' | 'symbol_b' | 'exec_symbol_a' | 'exec_symbol_b'
  >,
  hedge: Pick<HedgeFit, 'dependent'>,
): PreciosEjemplo | null {
  const ejecutables = analisis.exec_prices != null;
  const precios = analisis.exec_prices ?? analisis.prices;
  if (!precios) return null;
  const yEsA = hedge.dependent === analisis.symbol_a;
  for (let i = precios.dates.length - 1; i >= 0; i--) {
    const a = precios.a[i];
    const b = precios.b[i];
    const fecha = precios.dates[i];
    if (a == null || b == null || fecha === undefined) continue;
    const simA = ejecutables ? (analisis.exec_symbol_a ?? precios.symbol_a) : analisis.symbol_a;
    const simB = ejecutables ? (analisis.exec_symbol_b ?? precios.symbol_b) : analisis.symbol_b;
    return {
      fecha,
      simboloY: yEsA ? simA : simB,
      simboloX: yEsA ? simB : simA,
      precioY: yEsA ? a : b,
      precioX: yEsA ? b : a,
      ejecutables,
    };
  }
  return null;
}
