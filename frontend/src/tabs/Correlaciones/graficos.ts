/**
 * Construcción (pura) de las trazas y tablas de la pestaña «2. Correlaciones» a partir
 * de la respuesta de POST /api/correlations. Sin React: se prueba en graficos.test.ts.
 */
import type { Data } from 'plotly.js-dist-min';

import type { CorrelationOut, SeriesMetaOut, SeriesQueryIn, SeriesRefIn } from '@/api/schema';
import { formatEntero, formatNumber, formatRangoFechas } from '@/lib/format';
import { COLORES, COLORES_SERIES, type CorteReservado } from '@/lib/plotly';

/** Máximo de series en el explorador: una por color de la paleta categórica (orden fijo). */
export const MAX_SERIES = COLORES_SERIES.length;

/** Ventana por defecto de la correlación móvil (sección 3). */
export const VENTANA_POR_DEFECTO = 63;

/**
 * Color de la serie en la posición `i` (A = 0, B = 1, las demás en el orden fijo de la
 * paleta). El color sigue a la serie, nunca a su valor.
 */
export function colorSerie(i: number): string {
  if (i === 0) return COLORES.serieA;
  if (i === 1) return COLORES.serieB;
  return COLORES_SERIES[i % COLORES_SERIES.length] ?? COLORES.referencia;
}

/**
 * Escala divergente para correlaciones de −1 a +1: rojo (negativa) ↔ gris neutro (0) ↔
 * azul (positiva). Simétrica y sin color en el punto medio.
 */
export const ESCALA_CORRELACION: [number, string][] = [
  [0, '#a32627'],
  [0.25, '#e98b8b'],
  [0.5, '#efefef'],
  [0.75, '#84b9f3'],
  [1, '#1757ac'],
];

/** Consulta de una serie para la API a partir de una referencia del par o de la caché. */
export function consultaSerie(ref: SeriesRefIn): SeriesQueryIn {
  return {
    provider: ref.provider,
    symbol: ref.symbol,
    snapshot_id: ref.snapshot_id ?? null,
    start: ref.start ?? null,
    end: ref.end ?? null,
  };
}

/** Consulta de una serie a partir de sus metadatos (fijada a su instantánea). */
export function consultaDesdeMeta(meta: SeriesMetaOut): SeriesQueryIn {
  return {
    provider: meta.asset.provider,
    symbol: meta.asset.symbol,
    snapshot_id: meta.snapshot_id ?? null,
    start: meta.requested_start ?? meta.coverage_start ?? null,
    end: meta.requested_end ?? meta.coverage_end ?? null,
  };
}

export type Metodo = 'pearson' | 'spearman';

export const NOMBRES_METODO: Record<Metodo, string> = {
  pearson: 'Pearson',
  spearman: 'Spearman',
};

/** Texto de una celda: «0,70» y debajo «n = 1.499». */
export function textoCelda(valor: number | null | undefined, n: number | null | undefined): string {
  return `${formatNumber(valor, 2)}<br>n = ${formatEntero(n ?? 0)}`;
}

/** Mapa de calor de una matriz de correlaciones, con el valor y n en cada celda. */
export function trazaMapaCalor(r: CorrelationOut, metodo: Metodo): Data[] {
  const matriz = metodo === 'pearson' ? r.pearson : r.spearman;
  const texto = matriz.map((fila, i) => fila.map((v, j) => textoCelda(v, r.nobs[i]?.[j])));
  return [
    {
      type: 'heatmap',
      z: matriz,
      x: r.symbols,
      y: r.symbols,
      zmin: -1,
      zmax: 1,
      zmid: 0,
      colorscale: ESCALA_CORRELACION,
      text: texto as unknown as string[],
      texttemplate: '%{text}',
      textfont: { size: 12 },
      hovertemplate: `%{y} · %{x}<br>${NOMBRES_METODO[metodo]}: %{z:.2f}<extra></extra>`,
      xgap: 2,
      ygap: 2,
      colorbar: { title: { text: 'ρ' }, thickness: 12, tickformat: '.1f' },
    },
  ];
}

export interface FilaPar {
  clave: string;
  i: number;
  j: number;
  a: string;
  b: string;
  pearson: number | null;
  spearman: number | null;
  n: number;
}

/** Cada par distinto de series (i < j) con sus dos correlaciones y su n. */
export function filasPares(r: CorrelationOut): FilaPar[] {
  const filas: FilaPar[] = [];
  for (let i = 0; i < r.symbols.length; i += 1) {
    for (let j = i + 1; j < r.symbols.length; j += 1) {
      filas.push({
        clave: `${i}-${j}`,
        i,
        j,
        a: r.symbols[i] ?? '',
        b: r.symbols[j] ?? '',
        pearson: r.pearson[i]?.[j] ?? null,
        spearman: r.spearman[i]?.[j] ?? null,
        n: r.nobs[i]?.[j] ?? 0,
      });
    }
  }
  return filas;
}

/** Precios normalizados a base 100 (fechas comunes), una línea por serie. */
export function trazasNormalizados(r: CorrelationOut, ancho = 2): Data[] {
  return r.symbols.map((s, i) => ({
    type: 'scatter',
    mode: 'lines',
    x: r.normalized.dates,
    y: r.normalized.series[s] ?? [],
    name: s,
    line: { color: colorSerie(i), width: ancho },
    hovertemplate: `%{y:,.2f}<extra>${s}</extra>`,
    connectgaps: false,
  }));
}

/** Índice de una etiqueta en `symbols` (para conservar su color). */
function indice(r: CorrelationOut, simbolo: string, porDefecto: number): number {
  const i = r.symbols.indexOf(simbolo);
  return i >= 0 ? i : porDefecto;
}

/** Log-rendimientos diarios del par elegido, en porcentaje. */
export function trazasRendimientos(r: CorrelationOut): Data[] {
  const { returns } = r;
  const enPorcentaje = (v: (number | null)[]) => v.map((x) => (x === null ? null : x * 100));
  return [
    {
      type: 'scatter',
      mode: 'lines',
      x: returns.dates,
      y: enPorcentaje(returns.a),
      name: returns.symbol_a,
      line: { color: colorSerie(indice(r, returns.symbol_a, 0)), width: 1 },
      hovertemplate: `%{y:,.2f} %<extra>${returns.symbol_a}</extra>`,
      connectgaps: false,
    },
    {
      type: 'scatter',
      mode: 'lines',
      x: returns.dates,
      y: enPorcentaje(returns.b),
      name: returns.symbol_b,
      line: { color: colorSerie(indice(r, returns.symbol_b, 1)), width: 1 },
      opacity: 0.85,
      hovertemplate: `%{y:,.2f} %<extra>${returns.symbol_b}</extra>`,
      connectgaps: false,
    },
  ];
}

/** Dispersión de los rendimientos del par: cada punto es un día. */
export function trazaDispersion(r: CorrelationOut, tamano = 5): Data[] {
  const { returns } = r;
  const x: number[] = [];
  const y: number[] = [];
  const fechas: string[] = [];
  returns.dates.forEach((f, k) => {
    const a = returns.a[k];
    const b = returns.b[k];
    if (a !== null && a !== undefined && b !== null && b !== undefined) {
      x.push(a * 100);
      y.push(b * 100);
      fechas.push(f);
    }
  });
  return [
    {
      type: 'scatter',
      mode: 'markers',
      x,
      y,
      customdata: fechas,
      name: 'Días',
      marker: {
        color: COLORES.referencia,
        size: tamano,
        opacity: 0.35,
        line: { width: 0 },
      },
      hovertemplate: `%{customdata}<br>${returns.symbol_a}: %{x:,.2f} %<br>${returns.symbol_b}: %{y:,.2f} %<extra></extra>`,
      showlegend: false,
    },
  ];
}

/** Correlación de Pearson del par elegido (todas las fechas comunes de la respuesta). */
export function pearsonDelPar(r: CorrelationOut): number | null {
  const [i, j] = r.pair;
  if (i === undefined || j === undefined) return null;
  return r.pearson[i]?.[j] ?? null;
}

/** Spearman del par elegido. */
export function spearmanDelPar(r: CorrelationOut): number | null {
  const [i, j] = r.pair;
  if (i === undefined || j === undefined) return null;
  return r.spearman[i]?.[j] ?? null;
}

/** n del par elegido. */
export function nDelPar(r: CorrelationOut): number {
  const [i, j] = r.pair;
  if (i === undefined || j === undefined) return 0;
  return r.nobs[i]?.[j] ?? 0;
}

/** Valores no nulos de la correlación móvil: mínimo y máximo (para describir el gráfico). */
export function rangoMovil(valores: (number | null)[]): { min: number; max: number } | null {
  const v = valores.filter((x): x is number => x !== null && Number.isFinite(x));
  if (v.length === 0) return null;
  return { min: Math.min(...v), max: Math.max(...v) };
}

/**
 * Respuesta sin nada posterior a `hasta` (inclusive): precios base 100, correlación móvil y
 * rendimientos. Defensa adicional de G91: la API ya corta todo al final de la validación (o
 * antes de la prueba reservada de un estudio), y aquí nunca se dibuja nada posterior aunque
 * cambie la API. Sin `hasta`, la respuesta tal cual. No rellena ni interpola fechas.
 */
export function recortarCorrelacion(r: CorrelationOut, hasta: string | null): CorrelationOut {
  if (hasta === null) return r;
  const hastaIndice = (fechas: string[]) => {
    let n = 0;
    while (n < fechas.length && (fechas[n] ?? '') <= hasta) n += 1;
    return n;
  };
  const nn = hastaIndice(r.normalized.dates);
  const nm = hastaIndice(r.rolling.dates);
  const nr = hastaIndice(r.returns.dates);
  if (
    nn === r.normalized.dates.length &&
    nm === r.rolling.dates.length &&
    nr === r.returns.dates.length
  )
    return r;
  return {
    ...r,
    normalized: {
      dates: r.normalized.dates.slice(0, nn),
      series: Object.fromEntries(
        Object.entries(r.normalized.series).map(([k, v]) => [k, v.slice(0, nn)]),
      ),
    },
    rolling: {
      ...r.rolling,
      dates: r.rolling.dates.slice(0, nm),
      values: r.rolling.values.slice(0, nm),
    },
    returns: {
      ...r.returns,
      dates: r.returns.dates.slice(0, nr),
      a: r.returns.a.slice(0, nr),
      b: r.returns.b.slice(0, nr),
    },
  };
}

/**
 * Corte que impone la prueba pendiente de un estudio (`reserved_study`; decisión G115), para
 * `segmentosMuestra`. null si el corte es el de la división o no hay corte.
 */
export function corteReservado(r: CorrelationOut): CorteReservado | null {
  const estudio = r.reserved_study;
  if (!estudio || !r.shown_end) return null;
  return { ultimo: r.shown_end, inicio: estudio.test_start, fin: estudio.test_end };
}

/**
 * Cómo se nombra el periodo que se muestra (G91, G107 y G115): el rótulo corto de la línea de
 * la ρ de referencia y la frase de las descripciones. Si el corte lo impone un estudio, lo
 * mostrado no es «formación y validación» (termina antes): se dice hasta cuándo llega.
 */
export function periodoMostrado(r: CorrelationOut): { rotulo: string; frase: string } {
  if (!r.shown_end) return { rotulo: 'toda la muestra', frase: 'de toda la muestra' };
  if (r.reserved_study) {
    return { rotulo: `hasta el ${r.shown_end}`, frase: `hasta el ${r.shown_end}` };
  }
  return {
    rotulo: 'formación y validación',
    frase: `de formación y validación (hasta el ${r.shown_end})`,
  };
}

/** El estudio que reserva la prueba: «el estudio «X» (KO y PEP)». */
export function nombreEstudioReservado(r: CorrelationOut): string | null {
  const e = r.reserved_study;
  if (!e) return null;
  const [a = 'A', b = 'B'] = e.pair;
  return `el estudio «${e.name}» (${a} y ${b})`;
}

/**
 * Frase que describe el sombreado de la prueba reservada en un gráfico de fechas («» si no
 * hay prueba que sombrear).
 */
export function textoSombreadoReservado(r: CorrelationOut): string {
  const estudio = nombreEstudioReservado(r);
  if (estudio && r.reserved_study) {
    return ` Desde el ${r.reserved_study.test_start} se sombrea como prueba reservada, sin datos: ${estudio} aún no ejecutó su prueba (${formatRangoFechas(r.reserved_study.test_start, r.reserved_study.test_end)}).`;
  }
  if (r.split?.test_start) {
    return ` El periodo de prueba (${formatRangoFechas(r.split.test_start, r.split.test_end)}) se sombrea como reservado, sin datos.`;
  }
  return '';
}

/** La fecha anterior de dos (la más restrictiva); null si ninguna. */
export function fechaMasTemprana(...fechas: (string | null | undefined)[]): string | null {
  const v = fechas.filter((f): f is string => !!f).sort();
  return v[0] ?? null;
}
