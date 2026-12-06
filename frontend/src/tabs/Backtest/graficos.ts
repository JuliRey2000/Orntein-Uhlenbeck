/**
 * Trazas y capas de los gráficos de un segmento del backtest (sección 11): curva de capital
 * neta, drawdown, z con entradas y salidas, PnL bruto/costes/neto acumulados, exposición,
 * apalancamiento e histograma del PnL por operación. Un solo eje Y por gráfico.
 */
import type { Annotation, Data, Layout, Shape } from 'plotly.js-dist-min';

import type { BacktestSegmentOut, ExitReason, Trade } from '@/api';
import { ETIQUETAS_MOTIVO_SALIDA } from '@/lib/estados';
import { formatNumber } from '@/lib/format';
import {
  COLORES,
  COLORES_SERIES,
  etiquetaLinea,
  LEYENDA_ABAJO,
  lineaHorizontal,
  trazaLinea,
} from '@/lib/plotly';

import { acumulada, columnaNumerica, columnaTexto, drawdown } from './utilidades';

export interface Figura {
  datos: Data[];
  layout: Partial<Layout>;
}

const z = (x: number) => formatNumber(x, { decimales: 2, minDecimales: 0 });

export function fechasDe(seg: Pick<BacktestSegmentOut, 'daily'>): string[] {
  return columnaTexto(seg.daily, 'date');
}

/** Curva de capital neta con la línea del capital inicial. */
export function figuraCapital(
  seg: Pick<BacktestSegmentOut, 'daily'>,
  capitalInicial: number,
): Figura {
  const x = fechasDe(seg);
  return {
    datos: [
      trazaLinea({
        x,
        y: columnaNumerica(seg.daily, 'equity'),
        nombre: 'Capital neto',
        color: COLORES.capital,
        formatoY: ',.2f',
      }),
    ],
    layout: {
      showlegend: false,
      shapes: [
        lineaHorizontal(capitalInicial, { color: COLORES.referencia, trazo: 'dot', ancho: 1 }),
      ],
      annotations: [etiquetaLinea(capitalInicial, 'Capital inicial')],
    },
  };
}

/** Drawdown en % (área roja bajo cero). */
export function figuraDrawdown(seg: Pick<BacktestSegmentOut, 'daily'>): Figura {
  const x = fechasDe(seg);
  const dd = drawdown(columnaNumerica(seg.daily, 'equity')).map((v) =>
    v === null ? null : v * 100,
  );
  return {
    datos: [
      {
        type: 'scatter',
        mode: 'lines',
        x,
        y: dd,
        name: 'Drawdown',
        fill: 'tozeroy',
        fillcolor: 'rgba(220, 60, 61, 0.18)',
        line: { color: COLORES.perdida, width: 1.5 },
        hovertemplate: '%{y:,.2f} %<extra>Drawdown</extra>',
      },
    ],
    layout: { showlegend: false, yaxis: { ticksuffix: ' %' } },
  };
}

/**
 * Color de la marca de salida según su motivo. Todos distintos entre sí y de las líneas de
 * umbral (la de salida es gris), con contraste suficiente sobre el fondo blanco.
 */
export const COLOR_MOTIVO: Record<ExitReason, string> = {
  stop_monetario: COLORES.umbralStop,
  stop_z: COLORES.perdida,
  tiempo_maximo: COLORES_SERIES[6],
  salida_normal: COLORES.ganancia,
  salida_forzada: COLORES.texto,
  recalibracion: COLORES.recalibracion,
  fin_de_ventana: COLORES.finDeVentana,
};

/** z del segmento con los umbrales y las señales de entrada y salida de cada operación. */
export function figuraZ(
  seg: Pick<BacktestSegmentOut, 'daily' | 'trades'>,
  u: { entry_z: number; exit_z: number; stop_z: number },
): Figura {
  const x = fechasDe(seg);
  const zs = columnaNumerica(seg.daily, 'z');
  const trades = seg.trades ?? [];
  const entradas = (lado: Trade['side']) => trades.filter((t) => t.side === lado);
  const marcadorEntrada = (
    lado: Trade['side'],
    nombre: string,
    simbolo: 'triangle-up' | 'triangle-down',
    color: string,
  ): Data => {
    const ts = entradas(lado);
    return {
      type: 'scatter',
      mode: 'markers',
      x: ts.map((t) => t.entry_signal_date),
      y: ts.map((t) => t.entry_z),
      name: nombre,
      marker: { symbol: simbolo, size: 11, color, line: { color: '#ffffff', width: 1 } },
      text: ts.map((t) => `Operación ${t.trade_id}: ejecutada el ${t.entry_date}`),
      hovertemplate: `%{text}<br>z = %{y:+.2f}<extra>${nombre}</extra>`,
    };
  };
  const salidas = trades.filter(
    (t) => t.exit_signal_date && t.exit_z !== null && t.exit_z !== undefined,
  );
  const datos: Data[] = [
    trazaLinea({
      x,
      y: zs,
      nombre: 'z-score',
      color: COLORES.spread,
      ancho: 1.5,
      formatoY: '+.2f',
    }),
    marcadorEntrada('largo_spread', 'Entrada: comprar el spread', 'triangle-up', COLORES.ganancia),
    marcadorEntrada('corto_spread', 'Entrada: vender el spread', 'triangle-down', COLORES.serieB),
    {
      type: 'scatter',
      mode: 'markers',
      x: salidas.map((t) => t.exit_signal_date ?? ''),
      y: salidas.map((t) => t.exit_z ?? null),
      name: 'Salida',
      marker: {
        symbol: 'x',
        size: 10,
        color: salidas.map((t) => (t.exit_reason ? COLOR_MOTIVO[t.exit_reason] : COLORES.texto)),
      },
      text: salidas.map(
        (t) =>
          `Operación ${t.trade_id}: ${t.exit_reason ? ETIQUETAS_MOTIVO_SALIDA[t.exit_reason] : 'salida'} (ejecutada el ${t.exit_date ?? '—'})`,
      ),
      hovertemplate: '%{text}<br>z = %{y:+.2f}<extra>Salida</extra>',
    },
  ];
  const shapes: Partial<Shape>[] = [
    lineaHorizontal(0, { color: COLORES.referencia, trazo: 'solid', ancho: 1 }),
    lineaHorizontal(u.entry_z, { color: COLORES.umbralEntrada, trazo: 'dash' }),
    lineaHorizontal(-u.entry_z, { color: COLORES.umbralEntrada, trazo: 'dash' }),
    lineaHorizontal(u.exit_z, { color: COLORES.umbralSalida, trazo: 'dot' }),
    lineaHorizontal(-u.exit_z, { color: COLORES.umbralSalida, trazo: 'dot' }),
    lineaHorizontal(u.stop_z, { color: COLORES.umbralStop, trazo: 'solid' }),
    lineaHorizontal(-u.stop_z, { color: COLORES.umbralStop, trazo: 'solid' }),
  ];
  const annotations: Partial<Annotation>[] = [
    etiquetaLinea(u.entry_z, `Entrada ±${z(u.entry_z)}`, COLORES.umbralEntrada),
    etiquetaLinea(u.stop_z, `Stop ±${z(u.stop_z)}`, COLORES.umbralStop),
  ];
  // Rango fijo que incluye la serie y los dos stops (los umbrales siempre visibles).
  let min = -u.stop_z;
  let max = u.stop_z;
  for (const v of zs) {
    if (v === null) continue;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const margen = (max - min) * 0.05;
  return {
    datos,
    layout: {
      shapes,
      annotations,
      yaxis: { range: [min - margen, max + margen], autorange: false },
      showlegend: true,
      legend: LEYENDA_ABAJO,
    },
  };
}

/** PnL bruto, costes y PnL neto acumulados (misma moneda: un solo eje). */
export function figuraPnl(seg: Pick<BacktestSegmentOut, 'daily'>): Figura {
  const x = fechasDe(seg);
  const bruto = acumulada(columnaNumerica(seg.daily, 'pnl_gross'));
  const costes = acumulada(columnaNumerica(seg.daily, 'cost_total')).map((c) => -c);
  const neto = acumulada(columnaNumerica(seg.daily, 'pnl_net'));
  return {
    datos: [
      trazaLinea({
        x,
        y: bruto,
        nombre: 'PnL bruto acumulado',
        color: COLORES_SERIES[2],
        formatoY: ',.2f',
      }),
      trazaLinea({
        x,
        y: costes,
        nombre: 'Costes acumulados (con signo −)',
        color: COLORES.perdida,
        trazo: 'dot',
        formatoY: ',.2f',
      }),
      trazaLinea({
        x,
        y: neto,
        nombre: 'PnL neto acumulado',
        color: COLORES.capital,
        formatoY: ',.2f',
      }),
    ],
    layout: {
      showlegend: true,
      legend: LEYENDA_ABAJO,
      shapes: [lineaHorizontal(0, { color: COLORES.referencia, trazo: 'solid', ancho: 1 })],
    },
  };
}

/** Exposición bruta y neta diarias (en moneda). */
export function figuraExposicion(seg: Pick<BacktestSegmentOut, 'daily'>): Figura {
  const x = fechasDe(seg);
  return {
    datos: [
      trazaLinea({
        x,
        y: columnaNumerica(seg.daily, 'gross_exposure'),
        nombre: 'Exposición bruta',
        color: COLORES.capital,
        formatoY: ',.2f',
      }),
      trazaLinea({
        x,
        y: columnaNumerica(seg.daily, 'net_exposure'),
        nombre: 'Exposición neta',
        color: COLORES.serieB,
        formatoY: ',.2f',
      }),
    ],
    layout: {
      showlegend: true,
      legend: LEYENDA_ABAJO,
      shapes: [lineaHorizontal(0, { color: COLORES.referencia, trazo: 'solid', ancho: 1 })],
    },
  };
}

/** Apalancamiento diario (bruta / capital) con el tope configurado. */
export function figuraApalancamiento(
  seg: Pick<BacktestSegmentOut, 'daily'>,
  maximo: number,
): Figura {
  const x = fechasDe(seg);
  return {
    datos: [
      trazaLinea({
        x,
        y: columnaNumerica(seg.daily, 'leverage'),
        nombre: 'Apalancamiento',
        color: COLORES_SERIES[6],
        formatoY: '.2f',
      }),
    ],
    layout: {
      showlegend: false,
      shapes: [lineaHorizontal(maximo, { color: COLORES.umbralStop, trazo: 'dash', ancho: 1 })],
      annotations: [etiquetaLinea(maximo, `Máximo ${z(maximo)}×`, COLORES.umbralStop)],
      yaxis: { rangemode: 'tozero', ticksuffix: '×' },
    },
  };
}

/** Histograma del PnL neto de las operaciones cerradas. */
export function figuraHistograma(seg: Pick<BacktestSegmentOut, 'trades'>): Figura {
  const cerradas = (seg.trades ?? []).filter((t) => !t.open_at_end);
  const pnl = cerradas.flatMap((t) => (typeof t.net_pnl === 'number' ? [t.net_pnl] : []));
  return {
    datos:
      pnl.length === 0
        ? []
        : [
            {
              type: 'histogram',
              x: pnl,
              name: 'Operaciones',
              marker: { color: COLORES.capital, line: { color: '#ffffff', width: 1 } },
              nbinsx: Math.min(20, Math.max(5, pnl.length)),
              hovertemplate: 'PnL neto %{x}<br>%{y} operaciones<extra></extra>',
            },
          ],
    layout: {
      showlegend: false,
      bargap: 0.05,
      // Recuentos enteros: con pocas operaciones, una marca por operación (sin 0,2; 0,4…).
      yaxis:
        pnl.length <= 10 ? { tick0: 0, dtick: 1, rangemode: 'tozero' } : { rangemode: 'tozero' },
      shapes: [
        {
          type: 'line',
          xref: 'x',
          x0: 0,
          x1: 0,
          yref: 'paper',
          y0: 0,
          y1: 1,
          line: { color: COLORES.referencia, width: 1, dash: 'dot' },
        },
      ],
    },
  };
}

/**
 * β vigente cada día con la recalibración (C.4): escalones (cambia el día siguiente a cada
 * recalibración, columna diaria `beta`) y una línea horizontal discontinua en el β fijo de la
 * formación. Un solo eje.
 */
export function figuraBetaTramos(
  seg: Pick<BacktestSegmentOut, 'daily'>,
  betaFijo: number | null | undefined,
): Figura {
  const x = fechasDe(seg);
  const beta = columnaNumerica(seg.daily, 'beta');
  const tramo = columnaNumerica(seg.daily, 'tramo');
  const datos: Data[] = [
    {
      type: 'scatter',
      mode: 'lines',
      x,
      y: beta,
      name: 'β recalibrado (por tramos)',
      line: { color: COLORES_SERIES[1], width: 2, shape: 'hv' },
      customdata: tramo.map((k) => (k === null ? '—' : String(k))),
      hovertemplate: 'β = %{y:.4f}<br>tramo %{customdata}<extra>β recalibrado</extra>',
      connectgaps: false,
    },
  ];
  const conFijo = typeof betaFijo === 'number' && Number.isFinite(betaFijo);
  return {
    datos,
    layout: {
      showlegend: false,
      shapes: conFijo
        ? [lineaHorizontal(betaFijo, { color: COLORES_SERIES[0], trazo: 'dash' })]
        : [],
      annotations: conFijo
        ? [
            etiquetaLinea(
              betaFijo,
              `β fijo de formación ${formatNumber(betaFijo, 4)}`,
              COLORES_SERIES[0],
            ),
          ]
        : [],
    },
  };
}

/**
 * Capital neto de la validación con β fijo y con β recalibrado (C.4): dos curvas de colores
 * `COLORES_SERIES[0]` y `[1]` y la línea del capital inicial.
 */
export function figuraCapitalComparada(
  fijo: Pick<BacktestSegmentOut, 'daily'>,
  recalibrado: Pick<BacktestSegmentOut, 'daily'>,
  capitalInicial: number,
): Figura {
  return {
    datos: [
      trazaLinea({
        x: fechasDe(fijo),
        y: columnaNumerica(fijo.daily, 'equity'),
        nombre: 'β fijo de formación',
        color: COLORES_SERIES[0],
        formatoY: ',.2f',
      }),
      trazaLinea({
        x: fechasDe(recalibrado),
        y: columnaNumerica(recalibrado.daily, 'equity'),
        nombre: 'β recalibrado',
        color: COLORES_SERIES[1],
        trazo: 'dash',
        formatoY: ',.2f',
      }),
    ],
    layout: {
      showlegend: true,
      legend: LEYENDA_ABAJO,
      shapes: [
        lineaHorizontal(capitalInicial, { color: COLORES.referencia, trazo: 'dot', ancho: 1 }),
      ],
      annotations: [etiquetaLinea(capitalInicial, 'Capital inicial')],
    },
  };
}
