/**
 * Ayudas para gráficos Plotly en español: layout base (separadores «,.»), colores
 * accesibles, configuración sin logo ni enlaces externos, locale «es» propio (sin
 * descargar nada) y marca de agua SINTÉTICO.
 *
 * El componente `Grafico` ya aplica todo esto; usa estas funciones para construir
 * trazas, líneas de referencia y sombreados con el mismo estilo en todas las pestañas.
 */
import type * as PlotlyModulo from 'plotly.js-dist-min';
import type {
  Annotation,
  Config,
  Data,
  Layout,
  LayoutAxis,
  Legend,
  Shape,
} from 'plotly.js-dist-min';

/** API de Plotly (Plotly.react, Plotly.purge, Plotly.Plots.resize…). */
export type PlotlyApi = (typeof PlotlyModulo)['default'];

let cargaPlotly: Promise<PlotlyApi> | null = null;

/**
 * Carga Plotly una sola vez y bajo demanda (va en su propio fragmento del paquete: la
 * aplicación arranca sin esperar los ~4,5 MB de Plotly). Funciona sin internet. Normalmente
 * no hace falta: usa el componente `Grafico`.
 */
export function cargarPlotly(): Promise<PlotlyApi> {
  cargaPlotly ??= import('plotly.js-dist-min')
    .then((m) => m.default)
    .catch((e: unknown) => {
      cargaPlotly = null; // permite reintentar
      throw e;
    });
  return cargaPlotly;
}

/**
 * Paleta categórica validada para daltonismo (orden FIJO: la serie 1 siempre es la
 * misma entidad; no reordenes por ranking). Para dispersión o muchas series, no
 * pases de las tres primeras.
 */
export const COLORES_SERIES = [
  '#257de0', // 1 azul — serie A / spread / capital
  '#f47230', // 2 naranja — serie B
  '#00b894', // 3 aguamarina
  '#f2a600', // 4 amarillo
  '#ee7fac', // 5 magenta
  '#008a17', // 6 verde
  '#6a4ce2', // 7 violeta
  '#ec4647', // 8 rojo
] as const;

/** Colores con función fija (texto, ejes, referencias, segmentos de la muestra). */
export const COLORES = {
  serieA: COLORES_SERIES[0],
  serieB: COLORES_SERIES[1],
  spread: COLORES_SERIES[0],
  capital: COLORES_SERIES[0],
  texto: '#1f2937',
  textoSecundario: '#4b5563',
  rejilla: '#e5e7eb',
  eje: '#9ca3af',
  superficie: '#ffffff',
  /** Línea de μ (referencia estadística del modelo, nunca «valor justo»). */
  referencia: '#374151',
  /** Bandas μ ± 1·σ_eq y μ ± 2·σ_eq (relleno). */
  banda1: 'rgba(37, 125, 224, 0.16)',
  banda2: 'rgba(37, 125, 224, 0.07)',
  /** Umbrales de la estrategia en z (entrada, salida, stop). */
  umbralEntrada: '#b45309',
  umbralSalida: '#4b5563',
  umbralStop: '#b91c1c',
  /** Caída (drawdown) y pérdidas. */
  perdida: '#dc3c3d',
  ganancia: '#0a8a1f',
  /** Sombreado de los segmentos de la muestra. */
  formacion: 'rgba(107, 114, 128, 0.10)',
  validacion: 'rgba(37, 125, 224, 0.08)',
  prueba: 'rgba(244, 114, 48, 0.10)',
  /** Marca de agua de los datos SINTÉTICOS. */
  sintetico: 'rgba(106, 76, 226, 0.13)',
} as const;

/** Familia tipográfica del sistema (sin fuentes externas). */
export const FUENTE =
  'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

/** Locale «es» para Plotly (fechas y textos de la barra de herramientas). */
export const LOCALE_ES = {
  dictionary: {
    Autoscale: 'Autoescalar',
    'Box Select': 'Seleccionar con caja',
    'Compare data on hover': 'Comparar datos al pasar el cursor',
    'Double-click on legend to isolate one trace': 'Doble clic en la leyenda para aislar una serie',
    'Double-click to zoom back out': 'Doble clic para volver a la vista completa',
    'Download plot': 'Descargar gráfico',
    'Download plot as a png': 'Descargar gráfico como PNG',
    'Lasso Select': 'Selección de lazo',
    Pan: 'Desplazar',
    'Produced with Plotly.js': 'Creado con Plotly.js',
    Reset: 'Restablecer',
    'Reset axes': 'Restablecer ejes',
    'Reset view': 'Restablecer vista',
    'Show closest data on hover': 'Mostrar el dato más cercano',
    'Snapshot succeeded': 'Imagen guardada',
    'Sorry, there was a problem downloading your snapshot!':
      'No se pudo descargar la imagen del gráfico.',
    'Taking snapshot - this may take a few seconds':
      'Generando la imagen; puede tardar unos segundos',
    'Toggle Spike Lines': 'Mostrar u ocultar líneas guía',
    Zoom: 'Zoom',
    'Zoom in': 'Acercar',
    'Zoom out': 'Alejar',
    trace: 'serie',
  },
  format: {
    days: ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'],
    shortDays: ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'],
    months: [
      'enero',
      'febrero',
      'marzo',
      'abril',
      'mayo',
      'junio',
      'julio',
      'agosto',
      'septiembre',
      'octubre',
      'noviembre',
      'diciembre',
    ],
    shortMonths: [
      'ene',
      'feb',
      'mar',
      'abr',
      'may',
      'jun',
      'jul',
      'ago',
      'sep',
      'oct',
      'nov',
      'dic',
    ],
    date: '%Y-%m-%d',
    decimal: ',',
    thousands: '.',
  },
};

/**
 * Configuración base: sin logo, sin enlaces ni envío a servicios externos, locale «es»,
 * responsiva. La barra de herramientas aparece al pasar el cursor.
 */
export function configBase(extra: Partial<Config> = {}): Partial<Config> {
  return {
    responsive: true,
    displaylogo: false,
    showSendToCloud: false,
    showTips: false,
    locale: 'es',
    locales: { es: LOCALE_ES },
    modeBarButtonsToRemove: ['select2d', 'lasso2d', 'toggleSpikelines'],
    toImageButtonOptions: { format: 'png', filename: 'grafico_laboratorio', scale: 2 },
    ...extra,
  };
}

/** Anotación de marca de agua «SINTÉTICO» (centrada, tenue, no interactiva). */
export function marcaAguaSintetico(): Partial<Annotation> {
  return {
    text: 'SINTÉTICO',
    xref: 'paper',
    yref: 'paper',
    x: 0.5,
    y: 0.5,
    showarrow: false,
    textangle: -18,
    font: { size: 56, color: COLORES.sintetico, family: FUENTE },
    captureevents: false,
  };
}

export interface OpcionesLayout {
  /** Título del gráfico (opcional: suele bastar el título de la tarjeta). */
  titulo?: string;
  /** Eje X de fechas (por defecto true): formato AAAA-MM-DD al pasar el cursor. */
  ejeFechas?: boolean;
  tituloX?: string;
  tituloY?: string;
  /** Añade la marca de agua SINTÉTICO. `Grafico` la pone sola si el par es sintético. */
  sintetico?: boolean;
}

/** Layout base en español (separadores «,.»), con rejilla discreta y leyenda arriba. */
/**
 * Marcas de los ejes numéricos con agrupación forzada (10.000 y también 4.214) y sin
 * sufijos «k»/«M» (Plotly, por defecto, escribiría «10k» y no agruparía 4 cifras).
 */
const NUMEROS_ES = { separatethousands: true, exponentformat: 'none' } as const;

const DIA_MS = 86_400_000;

/**
 * Marcas del eje de fechas en formato ISO según el zoom: «2020-01-02» (días o semanas),
 * «2020-01» (meses) y «2020» (años). Nunca horas: los datos son diarios.
 */
function marcasFecha(): NonNullable<LayoutAxis['tickformatstops']> {
  return [
    { dtickrange: [null, 28 * DIA_MS], value: '%Y-%m-%d' },
    { dtickrange: [28 * DIA_MS, 365 * DIA_MS], value: '%Y-%m' },
    { dtickrange: [365 * DIA_MS, null], value: '%Y' },
  ];
}

/**
 * Leyenda horizontal DEBAJO de las fechas del eje X, anclada al borde inferior de la figura
 * (yref 'container'): Plotly amplía el margen inferior lo que haga falta, también si la
 * leyenda se parte en varias líneas. Con y negativo en coordenadas del papel, la leyenda
 * tapaba las fechas al partirse y, tras cambiar el ancho de la ventana, quedaba encima del
 * eje. Úsala con `layout={{ showlegend: true, legend: LEYENDA_ABAJO }}`.
 */
export const LEYENDA_ABAJO: Partial<Legend> = {
  orientation: 'h',
  x: 0,
  xanchor: 'left',
  yref: 'container',
  y: 0,
  yanchor: 'bottom',
};

export function layoutBase(o: OpcionesLayout = {}): Partial<Layout> {
  const ejeFechas = o.ejeFechas ?? true;
  return {
    separators: ',.',
    autosize: true,
    font: { family: FUENTE, size: 12, color: COLORES.texto },
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: COLORES.superficie,
    margin: { l: 56, r: 16, t: o.titulo ? 44 : 28, b: 40, pad: 0 },
    ...(o.titulo ? { title: { text: o.titulo, x: 0, xanchor: 'left', font: { size: 14 } } } : {}),
    hovermode: ejeFechas ? 'x unified' : 'closest',
    hoverlabel: {
      bgcolor: '#ffffff',
      bordercolor: '#d1d5db',
      font: { family: FUENTE, size: 12, color: COLORES.texto },
    },
    legend: { orientation: 'h', x: 0, xanchor: 'left', y: 1.02, yanchor: 'bottom' },
    xaxis: {
      automargin: true,
      gridcolor: COLORES.rejilla,
      linecolor: COLORES.eje,
      zerolinecolor: COLORES.eje,
      ...(ejeFechas
        ? { type: 'date', hoverformat: '%Y-%m-%d', tickformatstops: marcasFecha() }
        : NUMEROS_ES),
      ...(o.tituloX ? { title: { text: o.tituloX } } : {}),
    },
    yaxis: {
      automargin: true,
      gridcolor: COLORES.rejilla,
      linecolor: COLORES.eje,
      zerolinecolor: COLORES.eje,
      ...NUMEROS_ES,
      ...(o.tituloY ? { title: { text: o.tituloY } } : {}),
    },
    annotations: o.sintetico ? [marcaAguaSintetico()] : [],
    shapes: [],
  };
}

function esObjetoPlano(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/**
 * Combina layouts: los objetos (xaxis, yaxis, legend, margin, font…) se fusionan a un
 * nivel; `annotations` y `shapes` se CONCATENAN; el resto se reemplaza.
 */
export function fusionarLayout(...capas: (Partial<Layout> | undefined)[]): Partial<Layout> {
  const r: Record<string, unknown> = {};
  for (const capa of capas) {
    if (!capa) continue;
    for (const [k, v] of Object.entries(capa)) {
      const previo = r[k];
      if ((k === 'annotations' || k === 'shapes') && Array.isArray(v)) {
        r[k] = [...(Array.isArray(previo) ? (previo as unknown[]) : []), ...(v as unknown[])];
      } else if (esObjetoPlano(v) && esObjetoPlano(previo)) {
        r[k] = { ...previo, ...v };
      } else {
        r[k] = v;
      }
    }
  }
  return r as Partial<Layout>;
}

/** Línea horizontal de referencia (μ, umbrales de z, cero) a lo ancho del gráfico. */
export function lineaHorizontal(
  y: number,
  opciones: { color?: string; trazo?: 'solid' | 'dash' | 'dot' | 'dashdot'; ancho?: number } = {},
): Partial<Shape> {
  return {
    type: 'line',
    xref: 'paper',
    x0: 0,
    x1: 1,
    yref: 'y',
    y0: y,
    y1: y,
    line: {
      color: opciones.color ?? COLORES.referencia,
      dash: opciones.trazo ?? 'dash',
      width: opciones.ancho ?? 1.5,
    },
    layer: 'above',
  };
}

/** Franja horizontal entre dos valores (p. ej. μ ± 2·σ_eq). */
export function franjaHorizontal(y0: number, y1: number, color: string): Partial<Shape> {
  return {
    type: 'rect',
    xref: 'paper',
    x0: 0,
    x1: 1,
    yref: 'y',
    y0,
    y1,
    fillcolor: color,
    line: { width: 0 },
    layer: 'below',
  };
}

/** Sombreado vertical de un periodo (formación, validación…) entre dos fechas. */
export function sombrearPeriodo(x0: string, x1: string, color: string): Partial<Shape> {
  return {
    type: 'rect',
    xref: 'x',
    x0,
    x1,
    yref: 'paper',
    y0: 0,
    y1: 1,
    fillcolor: color,
    line: { width: 0 },
    layer: 'below',
  };
}

/** Etiqueta de texto en el borde superior de un periodo sombreado. */
export function etiquetaPeriodo(x: string, texto: string): Partial<Annotation> {
  return {
    x,
    xref: 'x',
    y: 1,
    yref: 'paper',
    yanchor: 'bottom',
    xanchor: 'left',
    text: texto,
    showarrow: false,
    font: { size: 11, color: COLORES.textoSecundario },
  };
}

/** Etiqueta de texto pegada al extremo derecho de una línea horizontal. */
export function etiquetaLinea(
  y: number,
  texto: string,
  color: string = COLORES.referencia,
): Partial<Annotation> {
  return {
    x: 1,
    xref: 'paper',
    xanchor: 'right',
    y,
    yref: 'y',
    yanchor: 'bottom',
    text: texto,
    showarrow: false,
    font: { size: 11, color },
    bgcolor: 'rgba(255,255,255,0.7)',
  };
}

/** Traza de línea con el estilo común (2 px, sin marcadores). */
export function trazaLinea(o: {
  x: (string | number)[];
  y: (number | null)[];
  nombre: string;
  color?: string;
  ancho?: number;
  trazo?: 'solid' | 'dash' | 'dot' | 'dashdot';
  /** Formato del valor al pasar el cursor (d3-format), p. ej. ',.2f' o '.2%'. */
  formatoY?: string;
}): Data {
  return {
    type: 'scatter',
    mode: 'lines',
    x: o.x,
    y: o.y,
    name: o.nombre,
    line: { color: o.color ?? COLORES.serieA, width: o.ancho ?? 2, dash: o.trazo ?? 'solid' },
    hovertemplate: `%{y:${o.formatoY ?? ',.4~f'}}<extra>${o.nombre}</extra>`,
    connectgaps: false,
  };
}
