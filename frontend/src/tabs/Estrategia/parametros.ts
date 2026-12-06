/**
 * Parámetros de la estrategia (sección 7.1) y de los costes (sección 9) tal como se
 * muestran en el formulario: etiqueta, unidad, ayuda de una línea, escala de
 * presentación (fracción → %) y reglas de validación con mensajes en español.
 *
 * Las cotas repiten las de la API (`StrategyParamsIn`, `CostParamsIn` en openapi.json y
 * los validadores del núcleo: `salida < entrada < stop`, decisión C5 para los costes).
 * Validar aquí evita enviar una configuración que la API rechazaría y explica el motivo
 * junto al campo.
 */
import type { CostesEfectivos, EstrategiaEfectiva } from '@/store';
import { formatNumber } from '@/lib/format';

/** Parámetros numéricos de la estrategia que se editan con un campo. */
export type ClaveNumEstrategia =
  | 'entry_z'
  | 'exit_z'
  | 'stop_z'
  | 'stop_loss_pct'
  | 'max_holding_mult'
  | 'max_holding_min'
  | 'max_holding_override'
  | 'cooldown_bars'
  | 'initial_capital'
  | 'gross_exposure_target'
  | 'max_leverage'
  | 'rolling_window';

export type ClaveNumCostes = keyof CostesEfectivos;

export interface DefinicionCampo<K extends string> {
  clave: K;
  etiqueta: string;
  /** Unidad visible (en la escala mostrada). */
  unidad: string;
  /** Ayuda de una línea (tooltip). */
  ayuda: string;
  /** Valor mostrado = valor de la API × escala (100 para porcentajes). Por defecto 1. */
  escala?: number;
  /** Cota inferior en la escala mostrada. */
  min?: number;
  /** true: el valor debe ser estrictamente mayor que `min`. */
  minExclusivo?: boolean;
  /** Cota superior (inclusiva) en la escala mostrada. */
  max?: number;
  entero?: boolean;
  /** Acepta vacío (null = automático). */
  opcional?: boolean;
}

export const CAMPOS_UMBRALES: DefinicionCampo<ClaveNumEstrategia>[] = [
  {
    clave: 'entry_z',
    etiqueta: 'Entrada',
    unidad: '± z',
    ayuda:
      'Se abre una posición cuando z supera +entrada (vender el spread) o baja de −entrada (comprarlo).',
    min: 0,
    minExclusivo: true,
  },
  {
    clave: 'exit_z',
    etiqueta: 'Salida',
    unidad: '± z',
    ayuda:
      'Salida normal: un corto sale cuando z ≤ +salida y un largo cuando z ≥ −salida (salida direccional).',
    min: 0,
  },
  {
    clave: 'stop_z',
    etiqueta: 'Stop-loss en z',
    unidad: '± z',
    ayuda:
      'Si z se aleja todavía más y llega a ±stop, se cierra con pérdida: la relación puede haberse roto.',
    min: 0,
    minExclusivo: true,
  },
];

export const CAMPOS_SALIDAS: DefinicionCampo<ClaveNumEstrategia>[] = [
  {
    clave: 'stop_loss_pct',
    etiqueta: 'Stop monetario',
    unidad: '% del capital del par',
    ayuda:
      'Cierra la operación si su PnL neto acumulado (con costes) pierde este % del capital inicial del par.',
    escala: 100,
    min: 0,
    minExclusivo: true,
    max: 100,
  },
  {
    clave: 'max_holding_mult',
    etiqueta: 'Tiempo máximo',
    unidad: '× vida media',
    ayuda:
      'Cierra la operación si sigue abierta tras este múltiplo de la vida media del OU (redondeado).',
    min: 0,
    minExclusivo: true,
  },
  {
    clave: 'max_holding_min',
    etiqueta: 'Mínimo del tiempo máximo',
    unidad: 'observaciones',
    ayuda: 'El tiempo máximo nunca es menor que este número de observaciones.',
    min: 1,
    entero: true,
  },
  {
    clave: 'max_holding_override',
    etiqueta: 'Tiempo máximo fijo (opcional)',
    unidad: 'observaciones',
    ayuda:
      'Si escribes un valor, el tiempo máximo deja de depender de la vida media. Vacío = automático.',
    min: 1,
    entero: true,
    opcional: true,
  },
  {
    clave: 'cooldown_bars',
    etiqueta: 'Enfriamiento tras un stop',
    unidad: 'observaciones',
    ayuda:
      'Tras salir por un stop (z o monetario) se ignoran las señales de entrada durante estas observaciones.',
    min: 0,
    entero: true,
  },
];

export const CAMPOS_CAPITAL: DefinicionCampo<ClaveNumEstrategia>[] = [
  {
    clave: 'initial_capital',
    etiqueta: 'Capital inicial del par',
    unidad: 'moneda del par',
    ayuda: 'Capital asignado a este par al inicio de cada segmento, en la moneda de sus precios.',
    min: 0,
    minExclusivo: true,
  },
  {
    clave: 'gross_exposure_target',
    etiqueta: 'Exposición bruta objetivo',
    unidad: '% del capital',
    ayuda: 'Suma del valor absoluto de las dos piernas al entrar, como porcentaje del capital.',
    escala: 100,
    min: 0,
    minExclusivo: true,
  },
  {
    clave: 'max_leverage',
    etiqueta: 'Apalancamiento máximo',
    unidad: '× el capital',
    ayuda:
      'Tope de exposición bruta / capital. Si el objetivo lo supera, se reduce y queda registrado.',
    min: 0,
    minExclusivo: true,
  },
];

export const CAMPO_VENTANA_MOVIL: DefinicionCampo<ClaveNumEstrategia> = {
  clave: 'rolling_window',
  etiqueta: 'Ventana del z móvil',
  unidad: 'observaciones',
  ayuda: 'Observaciones hacia atrás (incluido el día t) para la media y la desviación del z móvil.',
  min: 5,
  entero: true,
};

// ------------------------------------------------------------ recalibración de β (fase 4)

/**
 * Cotas de la ventana de la recalibración de β (sección C.1; backend
 * `MIN_RECALIBRATION_WINDOW` y `MAX_RECALIBRATION_WINDOW` de strategy/params.py).
 */
export const MIN_VENTANA_RECALIBRACION = 60;
export const MAX_VENTANA_RECALIBRACION = 2520;

/**
 * Ventana mínima con `maxlag` rezagos del análisis: max(60, 2·(rezagos + 2) + 31), la misma
 * regla que `min_recalibration_window` del backend (la MCO de cada tramo estima α y β y el ADF
 * del residuo usa hasta `maxlag` rezagos). Con los 12 rezagos por defecto, 60.
 */
export function ventanaMinimaRecalibracion(maxlag: number): number {
  return Math.max(MIN_VENTANA_RECALIBRACION, 2 * (maxlag + 2) + 31);
}

/** Campos de `strategy.beta_recalibration`. */
export type ClaveRecalibracion = 'window' | 'every';

/**
 * Campos de la recalibración de β (`CAMPOS_BETA_RECALIBRADO`, F.1) con sus cotas, que
 * dependen de los rezagos del análisis (ventana mínima) y de la ventana elegida («cada» como
 * mucho la ventana).
 */
export function camposBetaRecalibrado(
  maxlag: number,
  ventana: number,
): DefinicionCampo<ClaveRecalibracion>[] {
  return [
    {
      clave: 'window',
      etiqueta: 'Ventana de estimación',
      unidad: 'observaciones',
      ayuda:
        'Observaciones de cada estimación de α, β y del OU del tramo (solo datos ya conocidos). Por defecto 252, un año de negociación.',
      min: ventanaMinimaRecalibracion(maxlag),
      max: MAX_VENTANA_RECALIBRACION,
      entero: true,
    },
    {
      clave: 'every',
      etiqueta: 'Recalibrar cada',
      unidad: 'observaciones',
      ayuda:
        'Cada cuántas observaciones se vuelve a estimar β. Por defecto 21, un mes de negociación; como mucho, la ventana.',
      min: 1,
      max: Math.min(Math.max(ventana, 1), MAX_VENTANA_RECALIBRACION),
      entero: true,
    },
  ];
}

/**
 * Valida una recalibración completa con las reglas de la API (`BetaRecalibration` y la
 * comprobación de `RunConfig` con los rezagos): ventana entera entre el mínimo de `maxlag` y
 * 2.520, y «cada» entero entre 1 y la ventana. Devuelve el error en español o null.
 */
export function errorRecalibracion(
  recal: { window: number; every: number },
  maxlag: number,
): string | null {
  const minimo = ventanaMinimaRecalibracion(maxlag);
  const { window, every } = recal;
  if (!Number.isInteger(window) || window < minimo || window > MAX_VENTANA_RECALIBRACION) {
    return (
      `La ventana de estimación debe ser un entero entre ${n(minimo)} y ` +
      `${n(MAX_VENTANA_RECALIBRACION)} observaciones con ${n(maxlag)} rezagos máximos ` +
      `(max(60, 2·(rezagos + 2) + 31)); quedaría en ${n(window)}.`
    );
  }
  if (!Number.isInteger(every) || every < 1 || every > window) {
    return (
      `«Recalibrar cada» debe ser un entero entre 1 y la ventana (${n(window)}); quedaría en ` +
      `${n(every)}.`
    );
  }
  return null;
}

export const CAMPOS_COSTES: DefinicionCampo<ClaveNumCostes>[] = [
  {
    clave: 'commission_bps',
    etiqueta: 'Comisión por pierna',
    unidad: 'pb del nocional operado',
    ayuda: 'Se cobra en cada pierna sobre el nocional operado (entrada, salida y ajustes).',
    min: 0,
    max: 1000,
  },
  {
    clave: 'slippage_bps_equity',
    etiqueta: 'Bid-ask / slippage en acciones y ETF',
    unidad: 'pb por pierna',
    ayuda:
      'Coste de cruzar el diferencial de compra-venta, por pierna, si la pierna es una acción o un ETF.',
    min: 0,
    max: 1000,
  },
  {
    clave: 'slippage_bps_crypto',
    etiqueta: 'Bid-ask / slippage en cripto',
    unidad: 'pb por pierna',
    ayuda: 'Igual que el anterior, para las piernas de criptomonedas.',
    min: 0,
    max: 1000,
  },
  {
    clave: 'borrow_rate_annual',
    etiqueta: 'Préstamo de cortos',
    unidad: '% anual sobre el nocional corto',
    ayuda: 'Coste de pedir prestados los títulos vendidos en corto; se devenga cada día natural.',
    escala: 100,
    min: 0,
    max: 100,
  },
  {
    clave: 'financing_rate_annual',
    etiqueta: 'Financiación del apalancamiento',
    unidad: '% anual sobre el exceso sobre 1×',
    ayuda:
      'Interés sobre la parte de la exposición bruta que supera el capital (lo que se pide prestado).',
    escala: 100,
    min: 0,
    max: 100,
  },
  {
    clave: 'day_count',
    etiqueta: 'Base de días para los devengos',
    unidad: 'días',
    ayuda: 'Préstamo y financiación se devengan por días naturales / esta base (por defecto 365).',
    min: 0,
    minExclusivo: true,
    max: 366,
    entero: true,
  },
];

const n = (x: number) => formatNumber(x, { decimales: 6, minDecimales: 0 });

/** Valor de la API → valor mostrado en el campo. */
export function aPantalla(valor: number | null | undefined, escala = 1): number | null {
  if (valor === null || valor === undefined) return null;
  return escala === 1 ? valor : redondearPresentacion(valor * escala);
}

/** Valor del campo → valor para la API. */
export function aApi(valor: number, escala = 1): number {
  return escala === 1 ? valor : redondearPresentacion(valor / escala);
}

/** Quita el ruido binario de multiplicar o dividir por 100 (0,07 × 100 = 7,000000000000001). */
function redondearPresentacion(x: number): number {
  return Number.parseFloat(x.toPrecision(12));
}

/**
 * Comprueba un valor (en la escala mostrada) contra las cotas de su campo. Devuelve el
 * error en español o null. `CampoNumero` ya comprueba las cotas inclusivas; aquí se
 * añaden las exclusivas (p. ej. entrada > 0) y el mensaje completo.
 */
export function errorCota<K extends string>(def: DefinicionCampo<K>, valor: number): string | null {
  if (def.entero && !Number.isInteger(valor)) return `${def.etiqueta}: debe ser un número entero.`;
  if (def.min !== undefined) {
    if (def.minExclusivo && valor <= def.min)
      return `${def.etiqueta}: debe ser mayor que ${n(def.min)}.`;
    if (!def.minExclusivo && valor < def.min)
      return `${def.etiqueta}: debe ser mayor o igual que ${n(def.min)}.`;
  }
  if (def.max !== undefined && valor > def.max)
    return `${def.etiqueta}: debe ser menor o igual que ${n(def.max)}.`;
  return null;
}

/**
 * Regla de los umbrales (validador del núcleo, código UMBRALES_INCONSISTENTES):
 * salida < entrada < stop. Devuelve el error en español o null.
 */
export function errorUmbrales(
  u: Pick<EstrategiaEfectiva, 'entry_z' | 'exit_z' | 'stop_z'>,
): string | null {
  if (u.exit_z < u.entry_z && u.entry_z < u.stop_z) return null;
  return (
    'Los umbrales deben cumplir salida < entrada < stop ' +
    `(quedarían: salida ${n(u.exit_z)}, entrada ${n(u.entry_z)}, stop ${n(u.stop_z)}). ` +
    'El cambio no se aplicó.'
  );
}

/**
 * Valida un cambio de un parámetro numérico de la estrategia con el resto de la
 * configuración efectiva. Devuelve el error o null si se puede aplicar.
 */
export function validarCambioEstrategia(
  efectiva: EstrategiaEfectiva,
  clave: ClaveNumEstrategia,
  valorApi: number | null,
): string | null {
  if (valorApi === null) return clave === 'max_holding_override' ? null : 'Escribe un valor.';
  if (clave === 'entry_z' || clave === 'exit_z' || clave === 'stop_z') {
    return errorUmbrales({ ...efectiva, [clave]: valorApi });
  }
  return null;
}

/** True si el valor efectivo es distinto del valor por defecto. */
export function modificado(valor: unknown, defecto: unknown): boolean {
  return JSON.stringify(valor ?? null) !== JSON.stringify(defecto ?? null);
}

/**
 * Cambio parcial tipado de una sola clave (para `setEstrategia` / `setCostes`).
 * `undefined` devuelve la clave a su valor por defecto.
 */
export function cambioParcial<T, K extends keyof T>(clave: K, valor: T[K] | undefined): Partial<T> {
  const r: Partial<T> = {};
  r[clave] = valor;
  return r;
}
