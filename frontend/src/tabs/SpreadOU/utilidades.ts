/**
 * Utilidades puras de la pestaña «4. Spread y modelo OU». Todo sale de la respuesta de
 * /api/pairs/analyze: aquí solo se recortan series para los gráficos (nunca el periodo
 * de prueba, F5), se buscan valores por fecha y se construyen los sombreados.
 */
import type { Annotation, Shape } from 'plotly.js-dist-min';

import type { PairAnalysisOut, SampleSplit, SeriesOut } from '@/api';
import { esNumero, formatNumber, formatSignificativo } from '@/lib/format';
import { COLORES, etiquetaPeriodo, sombrearPeriodo } from '@/lib/plotly';

/** Valor con unas 4 cifras significativas (alias local de `formatSignificativo`). */
export const formatValor = formatSignificativo;

/** Estadístico con 3 decimales: «-6,611». */
export function formatEstadistico(x: number | null | undefined): string {
  return formatNumber(x, 3);
}

/**
 * Última fecha que se puede dibujar: `chart_end` de la API (fin de la validación fuera de
 * un estudio, F5) o, si falta, el fin de la validación o de la formación.
 */
export function finGraficos(a: PairAnalysisOut): string | null {
  return a.chart_end ?? a.split?.validation_end ?? a.split?.train_end ?? null;
}

export interface SerieRecortada {
  fechas: string[];
  valores: (number | null)[];
}

/**
 * Serie hasta `hasta` (inclusive). Defensa adicional de F5: aunque la API ya corta las
 * series al final de la validación, nunca se dibuja nada posterior. Sin `hasta`, la serie
 * tal cual. No rellena ni interpola fechas.
 */
export function recortarSerie(
  serie: SeriesOut | null | undefined,
  hasta: string | null,
): SerieRecortada {
  if (!serie) return { fechas: [], valores: [] };
  const fechas: string[] = [];
  const valores: (number | null)[] = [];
  serie.dates.forEach((d, i) => {
    if (hasta !== null && d > hasta) return;
    fechas.push(d);
    const v = serie.values[i];
    valores.push(esNumero(v) ? v : null);
  });
  return { fechas, valores };
}

/** Valor de una serie en una fecha exacta (null si no está). */
export function valorEnFecha(
  serie: SeriesOut | null | undefined,
  fecha: string | null | undefined,
): number | null {
  if (!serie || !fecha) return null;
  const i = serie.dates.indexOf(fecha);
  if (i < 0) return null;
  const v = serie.values[i];
  return esNumero(v) ? v : null;
}

/**
 * Sombreados de los segmentos de la muestra: formación, validación y prueba como
 * RESERVADA (sin datos; solo se ve dentro de un estudio).
 */
export function segmentosMuestra(split: SampleSplit | null | undefined): {
  shapes: Partial<Shape>[];
  annotations: Partial<Annotation>[];
} {
  if (!split) return { shapes: [], annotations: [] };
  const shapes: Partial<Shape>[] = [
    sombrearPeriodo(split.train_start, split.train_end, COLORES.formacion),
  ];
  const annotations: Partial<Annotation>[] = [etiquetaPeriodo(split.train_start, 'Formación')];
  if (split.validation_start && split.validation_end) {
    shapes.push(sombrearPeriodo(split.validation_start, split.validation_end, COLORES.validacion));
    annotations.push(etiquetaPeriodo(split.validation_start, 'Validación'));
  }
  if (split.test_start && split.test_end) {
    shapes.push(sombrearPeriodo(split.test_start, split.test_end, COLORES.prueba));
    annotations.push(etiquetaPeriodo(split.test_start, 'Prueba (reservada)'));
  }
  return { shapes, annotations };
}

/** Segmento al que pertenece una fecha (para las tablas de datos). */
export function segmentoDeFecha(
  split: SampleSplit | null | undefined,
  fecha: string,
): 'Formación' | 'Validación' | 'Prueba' | '—' {
  if (!split) return '—';
  if (fecha >= split.train_start && fecha <= split.train_end) return 'Formación';
  if (split.validation_start && split.validation_end) {
    if (fecha >= split.validation_start && fecha <= split.validation_end) return 'Validación';
  }
  if (split.test_start && fecha >= split.test_start) return 'Prueba';
  return '—';
}

/** Vida media fuera del rango operable (sección 6.1): demasiado lenta o demasiado rápida. */
export function vidaMediaFueraDeRango(
  vidaMedia: number,
  minimo: number,
  maximo: number,
): 'larga' | 'corta' | null {
  if (vidaMedia > maximo) return 'larga';
  if (vidaMedia < minimo) return 'corta';
  return null;
}

/** Quita avisos repetidos (misma cadena) y los que ya se mostraron en otro lugar. */
export function avisosSinRepetir(
  avisos: readonly (string | null | undefined)[],
  yaMostrados: readonly (string | null | undefined)[] = [],
): string[] {
  const vistos = new Set(yaMostrados.filter((a): a is string => !!a));
  const r: string[] = [];
  for (const a of avisos) {
    if (!a || vistos.has(a)) continue;
    vistos.add(a);
    r.push(a);
  }
  return r;
}

/** Texto «≈ 2,22 %» para un valor en log-puntos (0,01 ≈ 1 %); '' si el spread es en precios. */
export function aproxPorcentaje(x: number | null | undefined, esLog: boolean): string {
  if (!esLog || !esNumero(x)) return '';
  return `≈ ${formatNumber(x * 100, { decimales: 2, minDecimales: 0 })} %`;
}
