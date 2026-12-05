import { formatNumber } from '@/lib/format';

/** Número con decimales FIJOS en formato español (los ejemplos se muestran como en el documento). */
export const fijo = (x: number, decimales: number): string => formatNumber(x, decimales);

/** Número con hasta `decimales` decimales, sin ceros finales. */
export const hasta = (x: number, decimales = 4): string =>
  formatNumber(x, { decimales, minDecimales: 0 });
