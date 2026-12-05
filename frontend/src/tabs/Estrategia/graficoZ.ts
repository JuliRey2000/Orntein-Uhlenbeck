/**
 * Capas del gráfico «z-score con los umbrales» de la pestaña Estrategia: líneas de
 * entrada, salida y stop, y sombreado de formación, validación y prueba (reservada).
 */
import type { Annotation, Shape } from 'plotly.js-dist-min';

import type { SampleSplit } from '@/api';
import { formatNumber } from '@/lib/format';
import {
  COLORES,
  etiquetaLinea,
  etiquetaPeriodo,
  lineaHorizontal,
  sombrearPeriodo,
} from '@/lib/plotly';

export interface Umbrales {
  entry_z: number;
  exit_z: number;
  stop_z: number;
}

const z = (x: number) => formatNumber(x, { decimales: 2, minDecimales: 0 });

/** Líneas de los umbrales (simétricas) con sus etiquetas. */
export function capasUmbrales(u: Umbrales): {
  shapes: Partial<Shape>[];
  annotations: Partial<Annotation>[];
} {
  return {
    shapes: [
      lineaHorizontal(0, { color: COLORES.referencia, trazo: 'solid', ancho: 1 }),
      lineaHorizontal(u.entry_z, { color: COLORES.umbralEntrada, trazo: 'dash' }),
      lineaHorizontal(-u.entry_z, { color: COLORES.umbralEntrada, trazo: 'dash' }),
      lineaHorizontal(u.exit_z, { color: COLORES.umbralSalida, trazo: 'dot' }),
      lineaHorizontal(-u.exit_z, { color: COLORES.umbralSalida, trazo: 'dot' }),
      lineaHorizontal(u.stop_z, { color: COLORES.umbralStop, trazo: 'solid' }),
      lineaHorizontal(-u.stop_z, { color: COLORES.umbralStop, trazo: 'solid' }),
    ],
    annotations: [
      etiquetaLinea(u.entry_z, `Vender el spread: z > +${z(u.entry_z)}`, COLORES.umbralEntrada),
      etiquetaLinea(-u.entry_z, `Comprar el spread: z < −${z(u.entry_z)}`, COLORES.umbralEntrada),
      etiquetaLinea(u.exit_z, `Salida ±${z(u.exit_z)}`, COLORES.umbralSalida),
      etiquetaLinea(u.stop_z, `Stop +${z(u.stop_z)}`, COLORES.umbralStop),
      etiquetaLinea(-u.stop_z, `Stop −${z(u.stop_z)}`, COLORES.umbralStop),
    ],
  };
}

/**
 * Sombreado de los segmentos. La prueba se sombrea como RESERVADA: sus datos no se
 * dibujan fuera de un estudio (la serie del análisis termina al final de la validación).
 */
export function capasSegmentos(split: SampleSplit | null | undefined): {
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

/** Cuántos cierres de la serie cumplen cada condición de entrada (solo descriptivo). */
export function contarCruces(
  valores: readonly (number | null)[],
  entrada: number,
): { porEncima: number; porDebajo: number; total: number } {
  let porEncima = 0;
  let porDebajo = 0;
  let total = 0;
  for (const v of valores) {
    if (v === null || !Number.isFinite(v)) continue;
    total += 1;
    if (v > entrada) porEncima += 1;
    else if (v < -entrada) porDebajo += 1;
  }
  return { porEncima, porDebajo, total };
}

/**
 * Rango fijo del eje Y: cubre la serie y los dos stops, con un margen. Con un rango fijo,
 * cambiar un umbral solo mueve sus líneas (Plotly.react recalcula mal el rango automático
 * cuando cambian las formas y no los datos).
 */
export function rangoZ(valores: readonly (number | null)[], u: Umbrales): [number, number] {
  let min = -u.stop_z;
  let max = u.stop_z;
  for (const v of valores) {
    if (v === null || !Number.isFinite(v)) continue;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const margen = (max - min) * 0.05;
  return [min - margen, max + margen];
}
