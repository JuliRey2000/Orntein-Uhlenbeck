/**
 * Entradas del desglose del puntaje con su nombre en español (decisión H75): las claves de
 * `components[*].inputs` son identificadores estables de la API y del CSV; aquí solo se
 * traducen y se formatean como en el resto de la vista. Función pura, sin React.
 */
import { formatNumber, formatPorcentaje, formatPValue, SIN_DATO } from '@/lib/format';

import { ETIQUETAS_ENTRADAS_PUNTAJE } from './textos';

/** Entradas que son p-values: nunca «0» (H75), «< 0,001» como en el resto de la vista. */
const ENTRADAS_P = new Set(['p_ajustado', 'ljung_box_p']);
/** Entradas que son fracciones y se leen como porcentaje. */
const ENTRADAS_FRACCION = new Set(['frac_fail']);

/** Una entrada del desglose con su nombre en español (las claves de la API son identificadores). */
export function textoEntrada(clave: string, v: number | boolean | string | null): string {
  const nombre = ETIQUETAS_ENTRADAS_PUNTAJE[clave] ?? clave.replace(/_/g, ' ');
  let valor: string;
  if (v === null) valor = SIN_DATO;
  else if (typeof v === 'boolean') valor = v ? 'sí' : 'no';
  else if (typeof v === 'number')
    valor = ENTRADAS_P.has(clave)
      ? formatPValue(v)
      : ENTRADAS_FRACCION.has(clave)
        ? formatPorcentaje(v, 1)
        : formatNumber(v, { decimales: 6, minDecimales: 0 });
  else valor = v;
  return `${nombre} = ${valor}`;
}
