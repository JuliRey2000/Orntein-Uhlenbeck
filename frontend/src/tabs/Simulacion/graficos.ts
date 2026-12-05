/**
 * Trazas y capas de Plotly de la simulación OU. Un solo eje Y por gráfico; el eje X es
 * el tiempo en días de negociación (no fechas: la simulación no tiene calendario).
 */
import type { Annotation, Data, Layout, Shape } from 'plotly.js-dist-min';

import type { SimulationOut } from '@/api';
import {
  COLORES,
  COLORES_SERIES,
  etiquetaLinea,
  franjaHorizontal,
  lineaHorizontal,
} from '@/lib/plotly';

import { barrasHistograma, fraccionRestante } from './modelo';

/** Colores de la simulación (siguen a la entidad: media empírica azul, teórica naranja). */
export const COLORES_SIM = {
  trayectoria: 'rgba(37, 125, 224, 0.22)',
  mediaEmpirica: COLORES_SERIES[0],
  mediaTeorica: COLORES_SERIES[1],
  bandaCondicional: COLORES_SERIES[1],
  histograma: COLORES_SERIES[2],
} as const;

const FORMATO = ',.4~f';

/** Línea vertical de referencia en una x del eje (vida media, mediana del cruce). */
export function lineaVertical(
  x: number,
  color: string,
  trazo: 'solid' | 'dash' | 'dot' = 'dash',
): Partial<Shape> {
  return {
    type: 'line',
    xref: 'x',
    x0: x,
    x1: x,
    yref: 'paper',
    y0: 0,
    y1: 1,
    line: { color, dash: trazo, width: 1.5 },
    layer: 'above',
  };
}

/** Etiqueta en lo alto de una línea vertical. */
export function etiquetaVertical(
  x: number,
  texto: string,
  color: string,
  fila = 0,
): Partial<Annotation> {
  return {
    x,
    xref: 'x',
    y: 1 - fila * 0.09,
    yref: 'paper',
    yanchor: 'top',
    xanchor: 'left',
    text: texto,
    showarrow: false,
    font: { size: 11, color },
    bgcolor: 'rgba(255,255,255,0.8)',
  };
}

/** Trayectorias (finas y translúcidas), media empírica, media teórica y bandas condicionales. */
export function trazasTrayectorias(sim: SimulationOut): Data[] {
  const t = sim.time_grid;
  const trazas: Data[] = sim.paths.map((camino, i) => ({
    type: 'scatter',
    mode: 'lines',
    x: t,
    y: camino,
    name: 'Trayectorias simuladas',
    legendgroup: 'trayectorias',
    showlegend: i === 0,
    line: { color: COLORES_SIM.trayectoria, width: 1 },
    hoverinfo: 'skip',
    connectgaps: false,
  }));
  trazas.push(
    {
      type: 'scatter',
      mode: 'lines',
      x: t,
      y: sim.band_upper_theoretical,
      name: 'Banda condicional (± 2 desv.)',
      legendgroup: 'banda',
      line: { color: COLORES_SIM.bandaCondicional, width: 1.5, dash: 'dot' },
      hovertemplate: `t = %{x}<br>%{y:${FORMATO}}<extra>Banda superior</extra>`,
      connectgaps: false,
    },
    {
      type: 'scatter',
      mode: 'lines',
      x: t,
      y: sim.band_lower_theoretical,
      name: 'Banda condicional inferior',
      legendgroup: 'banda',
      showlegend: false,
      line: { color: COLORES_SIM.bandaCondicional, width: 1.5, dash: 'dot' },
      hovertemplate: `t = %{x}<br>%{y:${FORMATO}}<extra>Banda inferior</extra>`,
      connectgaps: false,
    },
    {
      type: 'scatter',
      mode: 'lines',
      x: t,
      y: sim.mean_theoretical,
      name: 'Media teórica μ + (X₀ − μ)·e^(−λt)',
      line: { color: COLORES_SIM.mediaTeorica, width: 2.5, dash: 'dash' },
      hovertemplate: `t = %{x}<br>%{y:${FORMATO}}<extra>Media teórica</extra>`,
      connectgaps: false,
    },
    {
      type: 'scatter',
      mode: 'lines',
      x: t,
      y: sim.mean_empirical,
      name: `Media de las ${sim.n_paths} trayectorias`,
      line: { color: COLORES_SIM.mediaEmpirica, width: 2.5 },
      hovertemplate: `t = %{x}<br>%{y:${FORMATO}}<extra>Media empírica</extra>`,
      connectgaps: false,
    },
  );
  return trazas;
}

/** μ (referencia estadística del modelo) y la banda estacionaria μ ± 2·σ_eq. */
export function capasTrayectorias(sim: SimulationOut): Partial<Layout> {
  const shapes: Partial<Shape>[] = [lineaHorizontal(sim.mu, { color: COLORES.referencia })];
  const annotations: Partial<Annotation>[] = [
    etiquetaLinea(sim.mu, 'μ (referencia estadística del modelo)'),
  ];
  const inf = sim.stationary_lower[0];
  const sup = sim.stationary_upper[0];
  if (typeof inf === 'number' && typeof sup === 'number') {
    shapes.unshift(franjaHorizontal(inf, sup, COLORES.banda2));
    annotations.push(
      etiquetaLinea(sup, 'μ + 2·σ_eq (banda estacionaria)', COLORES.textoSecundario),
    );
  }
  return { shapes, annotations, hovermode: 'closest' };
}

/** Histograma del tiempo hasta cruzar μ (barras con los intervalos de la API). */
export function trazasHistograma(sim: SimulationOut): Data[] {
  const barras = barrasHistograma(sim.crossing_hist);
  if (barras.length === 0) return [];
  return [
    {
      type: 'bar',
      x: barras.map((b) => b.centro),
      y: barras.map((b) => b.cuenta),
      width: barras.map((b) => b.ancho * 0.95),
      customdata: barras.map((b) => [b.desde, b.hasta]),
      name: 'Trayectorias',
      marker: { color: COLORES_SIM.histograma },
      hovertemplate:
        'Entre %{customdata[0]:,.1f} y %{customdata[1]:,.1f} días<br>%{y:,d} trayectorias<extra></extra>',
    },
  ];
}

/** Vida media teórica y mediana del tiempo de cruce sobre el histograma. */
export function capasHistograma(sim: SimulationOut): Partial<Layout> {
  const shapes: Partial<Shape>[] = [];
  const annotations: Partial<Annotation>[] = [];
  if (sim.half_life_theoretical != null) {
    shapes.push(lineaVertical(sim.half_life_theoretical, COLORES.referencia));
    annotations.push(
      etiquetaVertical(sim.half_life_theoretical, 'Vida media teórica', COLORES.referencia),
    );
  }
  if (sim.crossing_time_median != null) {
    shapes.push(lineaVertical(sim.crossing_time_median, COLORES.umbralEntrada, 'dot'));
    annotations.push(
      etiquetaVertical(sim.crossing_time_median, 'Mediana del cruce', COLORES.umbralEntrada, 1),
    );
  }
  return { shapes, annotations, bargap: 0, hovermode: 'closest' };
}

function aPorcentaje(v: (number | null)[]): (number | null)[] {
  return v.map((x) => (x === null ? null : x * 100));
}

/** Porcentaje de la desviación inicial que queda: empírica frente a e^{−λt}. */
export function trazasVidaMedia(sim: SimulationOut): Data[] {
  const f = fraccionRestante(sim);
  return [
    {
      type: 'scatter',
      mode: 'lines',
      x: f.t,
      y: aPorcentaje(f.teorica),
      name: 'Teórica e^(−λt)',
      line: { color: COLORES_SIM.mediaTeorica, width: 2.5, dash: 'dash' },
      hovertemplate: '%{y:,.1f} %<extra>Teórica</extra>',
      connectgaps: false,
    },
    {
      type: 'scatter',
      mode: 'lines',
      x: f.t,
      y: aPorcentaje(f.empirica),
      name: 'Empírica (media de las trayectorias)',
      line: { color: COLORES_SIM.mediaEmpirica, width: 2.5 },
      hovertemplate: '%{y:,.1f} %<extra>Empírica</extra>',
      connectgaps: false,
    },
  ];
}

/** Línea del 50 % y las dos vidas medias (teórica y empírica). */
export function capasVidaMedia(sim: SimulationOut): Partial<Layout> {
  const shapes: Partial<Shape>[] = [
    lineaHorizontal(50, { color: COLORES.textoSecundario, trazo: 'dot' }),
  ];
  const annotations: Partial<Annotation>[] = [
    etiquetaLinea(50, '50 %: la mitad de la desviación inicial', COLORES.textoSecundario),
  ];
  if (sim.half_life_theoretical != null && sim.half_life_theoretical <= sim.horizon) {
    shapes.push(lineaVertical(sim.half_life_theoretical, COLORES_SIM.mediaTeorica));
    annotations.push(
      etiquetaVertical(sim.half_life_theoretical, 'Teórica', COLORES_SIM.mediaTeorica),
    );
  }
  if (sim.half_life_empirical != null) {
    shapes.push(lineaVertical(sim.half_life_empirical, COLORES_SIM.mediaEmpirica, 'dot'));
    annotations.push(
      etiquetaVertical(sim.half_life_empirical, 'Empírica', COLORES_SIM.mediaEmpirica, 1),
    );
  }
  return {
    shapes,
    annotations,
    hovermode: 'x unified',
    yaxis: { ticksuffix: ' %' },
  };
}
