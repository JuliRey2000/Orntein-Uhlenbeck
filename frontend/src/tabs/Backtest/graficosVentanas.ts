/**
 * Gráficos del avance por ventanas (walk-forward, B.3): curva de capital agregada (aditiva,
 * sin reinvertir), drawdown en % del capital inicial y PnL neto de cada tramo de evaluación.
 *
 * Los tramos de evaluación alternan dos sombras neutras y se rotulan «T1…Tk» (F.5: nada se
 * transmite solo por color; el texto al pasar el cursor nombra el tramo y si operó). Un solo
 * eje Y por gráfico.
 */
import type { Annotation, Data, Shape } from 'plotly.js-dist-min';

import type { WalkForwardResult, WalkForwardWindowOut } from '@/api';
import { formatMoneda, formatRangoFechas } from '@/lib/format';
import {
  COLORES,
  etiquetaLinea,
  etiquetaPeriodo,
  lineaHorizontal,
  sombrearPeriodo,
  trazaLinea,
} from '@/lib/plotly';

import type { Figura } from './graficos';
import { columnaNumerica, columnaTexto } from './utilidades';

/** Sombras neutras que alternan los tramos de evaluación (gris claro y gris medio). */
export const SOMBRAS_TRAMO = ['rgba(107, 114, 128, 0.07)', 'rgba(107, 114, 128, 0.2)'] as const;

/** Rótulo corto de un tramo de evaluación en los gráficos: «T1», «T2»… */
export function rotuloTramo(k: number): string {
  return `T${k}`;
}

type VentanaGrafico = Pick<
  WalkForwardWindowOut,
  'k' | 'evaluation_label' | 'evaluation_start' | 'evaluation_end' | 'traded'
>;

/** Descripción de un tramo al pasar el cursor (sin la palabra «prueba»). */
export function descripcionTramo(w: VentanaGrafico): string {
  return `${w.evaluation_label}: ${formatRangoFechas(w.evaluation_start, w.evaluation_end)}${
    w.traded ? '' : ' (sin operar)'
  }`;
}

/** Sombreado alterno y rótulos «Tk» de los tramos de evaluación. */
export function capasTramos(ventanas: readonly VentanaGrafico[]): {
  shapes: Partial<Shape>[];
  annotations: Partial<Annotation>[];
} {
  const shapes: Partial<Shape>[] = [];
  const annotations: Partial<Annotation>[] = [];
  ventanas.forEach((w, i) => {
    shapes.push(
      sombrearPeriodo(w.evaluation_start, w.evaluation_end, SOMBRAS_TRAMO[i % 2] ?? 'transparent'),
    );
    annotations.push({
      ...etiquetaPeriodo(w.evaluation_start, rotuloTramo(w.k)),
      hovertext: descripcionTramo(w),
    });
  });
  return { shapes, annotations };
}

type ResultadoGrafico = Pick<WalkForwardResult, 'windows' | 'initial_capital'> & {
  aggregate: Pick<WalkForwardResult['aggregate'], 'daily'>;
};

/** Curva de capital agregada: C₀ + Σ PnL neto de los tramos, con la línea de C₀. */
export function figuraCapitalAvance(r: ResultadoGrafico): Figura {
  const x = columnaTexto(r.aggregate.daily, 'date');
  const capas = capasTramos(r.windows);
  return {
    datos: [
      trazaLinea({
        x,
        y: columnaNumerica(r.aggregate.daily, 'equity'),
        nombre: 'Capital agregado',
        color: COLORES.capital,
        formatoY: ',.2f',
      }),
    ],
    layout: {
      showlegend: false,
      shapes: [
        ...capas.shapes,
        lineaHorizontal(r.initial_capital, { color: COLORES.referencia, trazo: 'dot', ancho: 1 }),
      ],
      annotations: [...capas.annotations, etiquetaLinea(r.initial_capital, 'Capital inicial')],
    },
  };
}

/**
 * Drawdown del agregado en % del capital inicial (columna `drawdown_capital` del servidor):
 * con la curva aditiva, la caída se mide sobre C₀, no sobre el máximo previo de la curva.
 */
export function figuraDrawdownAvance(r: ResultadoGrafico): Figura {
  const x = columnaTexto(r.aggregate.daily, 'date');
  const dd = columnaNumerica(r.aggregate.daily, 'drawdown_capital').map((v) =>
    v === null ? null : v * 100,
  );
  const capas = capasTramos(r.windows);
  const datos: Data[] = [
    {
      type: 'scatter',
      mode: 'lines',
      x,
      y: dd,
      name: 'Drawdown',
      fill: 'tozeroy',
      fillcolor: 'rgba(220, 60, 61, 0.18)',
      line: { color: COLORES.perdida, width: 1.5 },
      hovertemplate: '%{y:,.2f} % de C₀<extra>Drawdown</extra>',
    },
  ];
  return {
    datos,
    layout: {
      showlegend: false,
      yaxis: { ticksuffix: ' %' },
      shapes: capas.shapes,
      annotations: capas.annotations,
    },
  };
}

/** Barras del PnL neto de cada tramo de evaluación, con el valor escrito en cada barra. */
export function figuraPnlTramos(
  ventanas: readonly (VentanaGrafico & Pick<WalkForwardWindowOut, 'net_pnl'>)[],
  moneda: string | null,
): Figura {
  const texto = ventanas.map((w) =>
    w.traded ? formatMoneda(w.net_pnl, moneda, { signo: true }) : 'sin operar',
  );
  return {
    datos:
      ventanas.length === 0
        ? []
        : [
            {
              type: 'bar',
              x: ventanas.map((w) => rotuloTramo(w.k)),
              y: ventanas.map((w) => w.net_pnl),
              name: 'PnL neto del tramo',
              text: texto,
              textposition: 'outside',
              cliponaxis: false,
              marker: {
                color: ventanas.map((w) => (w.traded ? COLORES.capital : COLORES.eje)),
              },
              customdata: ventanas.map((w) => descripcionTramo(w)),
              hovertemplate: '%{customdata}<br>PnL neto %{y:,.2f}<extra></extra>',
            },
          ],
    layout: {
      showlegend: false,
      bargap: 0.35,
      shapes: [lineaHorizontal(0, { color: COLORES.referencia, trazo: 'solid', ancho: 1 })],
    },
  };
}
