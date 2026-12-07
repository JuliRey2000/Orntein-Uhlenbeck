/**
 * Gráficos del avance por ventanas (walk-forward, B.3): curva de capital agregada (aditiva,
 * sin reinvertir), drawdown en % del capital inicial y PnL neto de cada tramo de evaluación.
 *
 * Los tramos de evaluación alternan dos sombras neutras y se rotulan «T1…Tk» (F.5: nada se
 * transmite solo por color; el texto al pasar el cursor nombra el tramo y si operó). Un solo
 * eje Y por gráfico. Con más de 8 tramos se rotula uno de cada n y, con más de 12, las barras no
 * escriben su valor: con 34 tramos, los rótulos se montaban unos sobre otros y Plotly encogía el valor de
 * cada barra a 5–7 px.
 */
import type { Annotation, Data, Shape } from 'plotly.js-dist-min';

import type { WalkForwardResult, WalkForwardWindowOut } from '@/api';
import { formatEntero, formatMoneda, formatRangoFechas } from '@/lib/format';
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

/**
 * Rótulos «Tk» como mucho en la franja superior de la curva y del drawdown: a 390 px el área
 * del gráfico mide unos 220 px y cada rótulo («T31») necesita unos 24 px con su separación.
 * Con más tramos se rotula uno de cada n (las sombras siguen alternando en todos).
 */
export const MAX_ROTULOS_TRAMO = 8;

/**
 * Con más tramos que estos, las barras del PnL no escriben su valor (no cabría a 10 px o más):
 * queda al pasar el cursor y en la tabla de ventanas.
 */
export const MAX_TRAMOS_CON_VALOR = 12;

/** Cada cuántos tramos se rotula uno: 1 hasta 8 tramos; con 34, uno de cada 5 (T1, T6…). */
export function pasoRotulos(n: number): number {
  return Math.max(1, Math.ceil(n / MAX_ROTULOS_TRAMO));
}

/** Frase que avisa de que no todos los tramos llevan rótulo (vacía si lo llevan todos). */
export function textoRotulosTramo(n: number): string {
  const paso = pasoRotulos(n);
  if (paso === 1) return '';
  const ejemplos = [0, 1, 2].map((i) => rotuloTramo(1 + i * paso)).join(', ');
  return `Con ${formatEntero(n)} tramos se rotula uno de cada ${formatEntero(paso)} (${ejemplos}…); las sombras siguen alternando en cada tramo.`;
}

/** Descripción del gráfico de barras del PnL por tramo. */
export function descripcionPnlTramos(n: number): string {
  return n <= MAX_TRAMOS_CON_VALOR
    ? 'Resultado neto de cada tramo (T1…Tk), con su valor escrito sobre la barra cuando cabe (si no, al pasar el cursor y en la tabla de ventanas). Un tramo sin operar aporta 0.'
    : `Resultado neto de cada tramo (T1…Tk). Con ${formatEntero(n)} tramos el valor no cabe sobre cada barra: está al pasar el cursor y en la tabla de ventanas. Un tramo sin operar aporta 0.`;
}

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

/** Sombreado alterno de los tramos de evaluación y sus rótulos «Tk» (uno de cada `pasoRotulos`). */
export function capasTramos(ventanas: readonly VentanaGrafico[]): {
  shapes: Partial<Shape>[];
  annotations: Partial<Annotation>[];
} {
  const shapes: Partial<Shape>[] = [];
  const annotations: Partial<Annotation>[] = [];
  const paso = pasoRotulos(ventanas.length);
  ventanas.forEach((w, i) => {
    shapes.push(
      sombrearPeriodo(w.evaluation_start, w.evaluation_end, SOMBRAS_TRAMO[i % 2] ?? 'transparent'),
    );
    if (i % paso !== 0) return;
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

/**
 * Barras del PnL neto de cada tramo de evaluación, con el valor escrito en cada barra (sin la
 * moneda, que va en el título del eje) a 11 px; Plotly lo oculta si no cabe a 10 px como
 * mínimo (`uniformtext`) en lugar de encogerlo. Con más de `MAX_TRAMOS_CON_VALOR` tramos no se escribe.
 */
export function figuraPnlTramos(
  ventanas: readonly (VentanaGrafico & Pick<WalkForwardWindowOut, 'net_pnl'>)[],
): Figura {
  const conValor = ventanas.length <= MAX_TRAMOS_CON_VALOR;
  const texto = ventanas.map((w) =>
    w.traded ? formatMoneda(w.net_pnl, null, { signo: true }) : 'sin operar',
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
              ...(conValor
                ? {
                    text: texto,
                    textposition: 'outside' as const,
                    textfont: { size: 11 },
                    cliponaxis: false,
                  }
                : {}),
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
      uniformtext: { minsize: 10, mode: 'hide' },
      shapes: [lineaHorizontal(0, { color: COLORES.referencia, trazo: 'solid', ancho: 1 })],
    },
  };
}
