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
  ModeBarButton,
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
  /**
   * Salidas de la fase 4 (marcas «x» del gráfico de z): recalibración de β (fucsia oscuro) y
   * cierre al final de la ventana (cian oscuro). Contraste ≥ 4,5:1 sobre blanco y distintos de
   * las líneas de umbral; el texto al pasar el ratón nombra siempre el motivo.
   */
  recalibracion: '#a21caf',
  finDeVentana: '#0e7490',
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

/**
 * Locale «es» para Plotly (fechas y textos de la barra de herramientas y de sus avisos). Las
 * claves deben ser EXACTAMENTE las de la versión instalada de plotly.js (una prueba lo
 * comprueba contra `plotly.min.js`); se conservan también las de versiones anteriores (G95).
 */
export const LOCALE_ES = {
  dictionary: {
    Autoscale: 'Autoescalar',
    'Box Select': 'Seleccionar con caja',
    'Compare data on hover': 'Comparar datos al pasar el cursor',
    'Double-click on legend to isolate one trace': 'Doble clic en la leyenda para aislar una serie',
    'Double-click to zoom back out': 'Doble clic para volver a la vista completa',
    'Download plot': 'Descargar gráfico',
    'Download plot as a PNG': 'Descargar gráfico como PNG',
    'Download plot as a png': 'Descargar gráfico como PNG',
    'Image download succeeded': 'Imagen descargada',
    'Preparing image - this may take a few seconds':
      'Preparando la imagen; puede tardar unos segundos',
    'Sorry, there was a problem downloading your image!':
      'No se pudo descargar la imagen del gráfico.',
    'Toggle show closest data on hover': 'Mostrar u ocultar el dato más cercano',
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
    toImageButtonOptions: { format: 'png', filename: NOMBRE_PNG, scale: 2 },
    ...extra,
  };
}

/** Nombre (sin extensión) del PNG que descarga la cámara de la barra de herramientas. */
export const NOMBRE_PNG = 'grafico_laboratorio';
/** Nombre del PNG de un gráfico SINTÉTICO: el mismo prefijo que el ZIP y el informe. */
export const NOMBRE_PNG_SINTETICO = `SINTETICO_${NOMBRE_PNG}`;

/**
 * Rótulo opaco que solo lleva la imagen PNG de un gráfico SINTÉTICO: la marca de agua es tenue
 * a propósito (para leer los datos en pantalla) y, fuera de la aplicación, la imagen podría
 * pasar por histórica (secciones 2.1 y 15).
 */
export function rotuloExportacionSintetica(): Partial<Annotation> {
  return {
    text: '<b>Datos SINTÉTICOS</b>: no describen ningún mercado real',
    xref: 'paper',
    yref: 'paper',
    x: 0,
    y: 0,
    xanchor: 'left',
    yanchor: 'bottom',
    showarrow: false,
    bgcolor: 'rgba(255,255,255,0.9)',
    bordercolor: '#5b3fd1',
    borderwidth: 1,
    borderpad: 4,
    font: { size: 13, color: '#4c2fb8', family: FUENTE },
  };
}

/**
 * Botón de descarga del PNG SINTÉTICO, UNO por instancia de Plotly. Plotly.react compara la
 * configuración nueva con la anterior elemento a elemento: un botón nuevo (otra función
 * `click`) en cada redibujado la hacía «distinta» y Plotly rehacía el gráfico entero
 * (newPlot) cada vez. Con los gráficos estrechos de la prueba de un estudio, esos newPlot
 * encadenados dejaban la página colgada. Compartido, la configuración es igual y Plotly solo
 * actualiza lo que cambió.
 */
const BOTONES_PNG_SINTETICO = new WeakMap<PlotlyApi, ModeBarButton>();

function botonPngSintetico(Plotly: PlotlyApi): ModeBarButton | null {
  // Plotly simulado en las pruebas (sin iconos): basta con el nombre del archivo.
  const camara = (Plotly.Icons as Partial<PlotlyApi['Icons']> | undefined)?.camera;
  if (!camara) return null;
  let boton = BOTONES_PNG_SINTETICO.get(Plotly);
  if (!boton) {
    boton = {
      name: 'descargar-png-sintetico',
      title: 'Descargar gráfico como PNG (marcado como SINTÉTICO)',
      icon: camara,
      click: (gd) => {
        const figura = gd as unknown as { data: Data[]; layout: Partial<Layout> };
        const layout = fusionarLayout(figura.layout, {
          annotations: [rotuloExportacionSintetica()],
        });
        void Plotly.downloadImage(
          { data: figura.data, layout },
          {
            format: 'png',
            filename: NOMBRE_PNG_SINTETICO,
            width: gd.clientWidth || 900,
            height: gd.clientHeight || 400,
            scale: 2,
          },
        ).catch((e: unknown) => console.error('No se pudo descargar la imagen del gráfico', e));
      },
    };
    BOTONES_PNG_SINTETICO.set(Plotly, boton);
  }
  return boton;
}

/**
 * Configuración de un gráfico SINTÉTICO: la cámara de la barra de herramientas se sustituye
 * por un botón que descarga `SINTETICO_grafico_laboratorio.png` con el rótulo opaco
 * «Datos SINTÉTICOS» (sin cambiar el gráfico de la pantalla) (G95). Dos llamadas con la
 * misma `base` dan configuraciones iguales para Plotly (el mismo botón).
 */
export function configSintetica(Plotly: PlotlyApi, base: Partial<Config>): Partial<Config> {
  const conNombre: Partial<Config> = {
    ...base,
    toImageButtonOptions: { ...base.toImageButtonOptions, filename: NOMBRE_PNG_SINTETICO },
  };
  const boton = botonPngSintetico(Plotly);
  if (!boton) return conNombre;
  return {
    ...conNombre,
    modeBarButtonsToRemove: [...(base.modeBarButtonsToRemove ?? []), 'toImage'],
    modeBarButtonsToAdd: [...(base.modeBarButtonsToAdd ?? []), boton],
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

/** `name` que marca las etiquetas de los segmentos (para abreviarlas en pantallas estrechas). */
export const NOMBRE_ETIQUETA_PERIODO = 'etiqueta-periodo';

/** Ancho del gráfico (px) por debajo del cual `Grafico` abrevia las etiquetas de los segmentos. */
export const ANCHO_ETIQUETAS_CORTAS = 640;

/** Versión corta de las etiquetas de los segmentos (el texto completo queda al pasar el cursor). */
const ETIQUETAS_PERIODO_CORTAS: Record<string, string> = {
  Formación: 'Form.',
  Validación: 'Valid.',
  'Prueba (reservada)': 'Prueba',
};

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
    hovertext: texto,
    name: NOMBRE_ETIQUETA_PERIODO,
    showarrow: false,
    font: { size: 11, color: COLORES.textoSecundario },
  };
}

/**
 * Ancho (px) de un carácter de las etiquetas de los segmentos (11 px) cuando no se puede medir
 * el texto, por lo alto: mejor abreviar u ocultar una etiqueta que cabía justo que dejar dos
 * pisándose.
 */
const PX_POR_CARACTER_ETIQUETA = 6.5;
/** Separación mínima (px) entre una etiqueta y la siguiente, con el relleno de Plotly. */
const SEPARACION_ETIQUETAS = 6;
/** Tamaño (px) de la fuente de las etiquetas de los segmentos (`etiquetaPeriodo`). */
const TAMANO_ETIQUETA_PERIODO = 11;

/** Cómo se dibuja una etiqueta de segmento: completa, abreviada («Valid.») u oculta. */
export type FormaEtiqueta = 'completa' | 'corta' | 'oculta';

function textoCorto(texto: string): string {
  return ETIQUETAS_PERIODO_CORTAS[texto] ?? texto;
}

/** Mide el ancho (px) de un texto de las etiquetas de los segmentos; null si no se puede. */
export type MedirTexto = (texto: string) => number | null;

let contextoMedida: CanvasRenderingContext2D | null | undefined;

/**
 * Ancho real del texto con la fuente de las etiquetas (canvas `measureText`, la misma familia
 * que dibuja Plotly). Null sin canvas (jsdom): entonces se estima por lo alto (G122).
 */
const medirConCanvas: MedirTexto = (texto) => {
  if (contextoMedida === undefined) {
    try {
      contextoMedida =
        typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
    } catch {
      contextoMedida = null;
    }
    if (contextoMedida) contextoMedida.font = `${TAMANO_ETIQUETA_PERIODO}px ${FUENTE}`;
  }
  const ancho = contextoMedida?.measureText(texto).width;
  return typeof ancho === 'number' && Number.isFinite(ancho) && ancho > 0 ? ancho : null;
};

function anchoEtiqueta(texto: string, medir: MedirTexto): number {
  return (medir(texto) ?? texto.length * PX_POR_CARACTER_ETIQUETA) + SEPARACION_ETIQUETAS;
}

/** Milisegundos de una fecha «AAAA-MM-DD…» del eje X; null si no lo es. */
function msFecha(v: unknown): number | null {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(v)) return null;
  const ms = Date.parse(v.slice(0, 10));
  return Number.isNaN(ms) ? null : ms;
}

/** Etiquetas de los segmentos (`etiquetaPeriodo`) de un layout, con su texto completo. */
function etiquetasDePeriodo(layout: Partial<Layout>): { a: Partial<Annotation>; texto: string }[] {
  return (layout.annotations ?? []).flatMap((a) =>
    a.name === NOMBRE_ETIQUETA_PERIODO && typeof a.text === 'string' ? [{ a, texto: a.text }] : [],
  );
}

/**
 * Forma de cada etiqueta de los segmentos (en el orden de `layout.annotations`) en un gráfico
 * de `ancho` px. Por debajo de `ANCHO_ETIQUETAS_CORTAS` se abrevian todas (G95). Además, con
 * el rango del eje X fijado en fechas (`segmentosMuestra`), cada etiqueta debe caber entre el
 * inicio de su segmento y el de la siguiente: si no cabe se abrevia y, si ni así cabe, se
 * oculta (G116). El texto se mide con su fuente (`medir`); solo sin canvas se estima por lo
 * alto (G122). La última (la prueba reservada) siempre se dibuja. Sin ancho (aún no medido)
 * o sin rango explícito, solo se aplica la regla del ancho.
 */
export function formasEtiquetasPeriodo(
  layout: Partial<Layout>,
  ancho: number,
  medir: MedirTexto = medirConCanvas,
): FormaEtiqueta[] {
  const etiquetas = etiquetasDePeriodo(layout);
  const formas: FormaEtiqueta[] = etiquetas.map(() =>
    ancho > 0 && ancho < ANCHO_ETIQUETAS_CORTAS ? 'corta' : 'completa',
  );
  const rango = layout.xaxis?.range;
  const r0 = msFecha(rango?.[0]);
  const r1 = msFecha(rango?.[1]);
  const area = ancho - (layout.margin?.l ?? 0) - (layout.margin?.r ?? 0);
  if (r0 === null || r1 === null || r1 <= r0 || !(area > 0)) return formas;
  const orden = etiquetas
    .map(({ a }, k) => ({ k, ms: msFecha(a.x) }))
    .filter((e): e is { k: number; ms: number } => e.ms !== null)
    .sort((p, q) => p.ms - q.ms);
  for (let n = 0; n < orden.length - 1; n++) {
    const actual = orden[n];
    const siguiente = orden[n + 1];
    if (!actual || !siguiente) continue;
    const disponible = ((siguiente.ms - actual.ms) / (r1 - r0)) * area;
    const texto = etiquetas[actual.k]?.texto ?? '';
    const forma = formas[actual.k];
    if (forma === 'completa' && anchoEtiqueta(texto, medir) <= disponible) continue;
    formas[actual.k] = anchoEtiqueta(textoCorto(texto), medir) <= disponible ? 'corta' : 'oculta';
  }
  return formas;
}

/**
 * Aplica las formas de `formasEtiquetasPeriodo` (en su mismo orden): abrevia el texto (el
 * completo sigue al pasar el cursor, `hovertext`) u oculta la etiqueta.
 */
export function aplicarFormasEtiquetas(
  layout: Partial<Layout>,
  formas: readonly FormaEtiqueta[],
): Partial<Layout> {
  if (!formas.some((f) => f !== 'completa')) return layout;
  let k = 0;
  return {
    ...layout,
    annotations: (layout.annotations ?? []).map((a) => {
      if (a.name !== NOMBRE_ETIQUETA_PERIODO || typeof a.text !== 'string') return a;
      const forma = formas[k++] ?? 'completa';
      if (forma === 'corta') return { ...a, text: textoCorto(a.text) };
      if (forma === 'oculta') return { ...a, visible: false };
      return a;
    }),
  };
}

/**
 * Etiquetas de los segmentos ajustadas a un gráfico de `ancho` px: abreviadas («Form.»,
 * «Valid.», «Prueba») en un gráfico estrecho, donde las completas se montaban unas sobre otras
 * (G95), y ocultas si ni abreviadas caben en su segmento, como la validación corta que deja el
 * corte de un estudio en un móvil (G116). `Grafico` nombra debajo las que oculta.
 */
export function ajustarEtiquetasPeriodo(layout: Partial<Layout>, ancho: number): Partial<Layout> {
  return aplicarFormasEtiquetas(layout, formasEtiquetasPeriodo(layout, ancho));
}

/**
 * Segmentos cuya etiqueta quedó oculta (`visible: false`) en un layout ya ajustado, con el
 * color de su sombreado (el rectángulo que empieza donde la etiqueta), para nombrarlos fuera
 * del gráfico.
 */
export function etiquetasOcultas(layout: Partial<Layout>): { texto: string; color?: string }[] {
  return (layout.annotations ?? []).flatMap((a) => {
    if (a.name !== NOMBRE_ETIQUETA_PERIODO || a.visible !== false) return [];
    const texto = typeof a.hovertext === 'string' ? a.hovertext : String(a.text ?? '');
    const franja = (layout.shapes ?? []).find(
      (s) => s.type === 'rect' && s.xref === 'x' && String(s.x0) === String(a.x),
    );
    const color = typeof franja?.fillcolor === 'string' ? franja.fillcolor : undefined;
    return [{ texto, color }];
  });
}

/** Fechas mínimas de una división de la muestra (`SampleSplit` de la API). */
export interface DivisionMuestra {
  train_start: string;
  train_end: string;
  validation_start?: string | null;
  validation_end?: string | null;
  test_start?: string | null;
  test_end?: string | null;
}

/**
 * Corte que impone la prueba aún no ejecutada de un estudio cuando empieza antes que la
 * prueba de la división (`reserved_study` de POST /api/correlations; decisión G115): los
 * datos terminan en `ultimo` y lo que va de `inicio` a `fin` es la prueba reservada.
 */
export interface CorteReservado {
  ultimo: string;
  inicio: string;
  fin: string;
}

/**
 * Sombreado de los segmentos de la muestra: formación, validación y la prueba como
 * RESERVADA (sin datos fuera de un estudio), con su etiqueta, y el rango del eje X fijado de
 * la primera fecha (`desde`, o el inicio de la formación) al final de la prueba.
 *
 * Con un `corte` (G115), la formación y la validación se sombrean solo hasta su último dato y
 * la prueba reservada empieza donde empieza la del estudio (o la de la división, si es antes)
 * y llega hasta la última de las dos: nunca se sombrea como validación un tramo sin datos.
 *
 * El rango es explícito porque el autorango de Plotly incluye el ancho de las etiquetas: en un
 * gráfico estrecho, «Prueba (reservada)» estiraba el eje años más allá del último dato.
 */
export function segmentosMuestra(
  split: DivisionMuestra | null | undefined,
  desde?: string | null,
  corte?: CorteReservado | null,
): { shapes: Partial<Shape>[]; annotations: Partial<Annotation>[]; xaxis?: Partial<LayoutAxis> } {
  if (!split && !corte) return { shapes: [], annotations: [] };
  const shapes: Partial<Shape>[] = [];
  const annotations: Partial<Annotation>[] = [];
  /** Sombrea [x0, x1] recortado al último dato mostrado (si hay corte). */
  const mostrado = (x0: string, x1: string, color: string, texto: string) => {
    const fin = corte && corte.ultimo < x1 ? corte.ultimo : x1;
    if (fin < x0) return;
    shapes.push(sombrearPeriodo(x0, fin, color));
    annotations.push(etiquetaPeriodo(x0, texto));
  };
  if (split) {
    mostrado(split.train_start, split.train_end, COLORES.formacion, 'Formación');
    if (split.validation_start && split.validation_end) {
      mostrado(split.validation_start, split.validation_end, COLORES.validacion, 'Validación');
    }
  }
  const fechas = (...v: (string | null | undefined)[]) => v.filter((f): f is string => !!f).sort();
  const inicioPrueba = fechas(corte?.inicio, split?.test_start)[0];
  const finPrueba = fechas(corte?.fin, split?.test_end).at(-1);
  if (inicioPrueba && finPrueba) {
    shapes.push(sombrearPeriodo(inicioPrueba, finPrueba, COLORES.prueba));
    annotations.push(etiquetaPeriodo(inicioPrueba, 'Prueba (reservada)'));
  }
  const primera = split?.train_start ?? desde ?? inicioPrueba;
  const inicio = desde && primera && desde < primera ? desde : primera;
  const fin = finPrueba ?? split?.validation_end ?? split?.train_end;
  if (!inicio || !fin) return { shapes, annotations };
  return { shapes, annotations, xaxis: { range: [inicio, fin], autorange: false } };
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

/**
 * Escala divergente (G27) para valores con un centro natural (correlaciones de −1 a +1,
 * diferencias de Sharpe alrededor de 0…): rojo (negativo) ↔ gris neutro (centro) ↔ azul
 * (positivo). Simétrica y sin color en el punto medio; usar siempre con `zmid` en el centro.
 */
export const ESCALA_DIVERGENTE: [number, string][] = [
  [0, '#a32627'],
  [0.25, '#e98b8b'],
  [0.5, '#efefef'],
  [0.75, '#84b9f3'],
  [1, '#1757ac'],
];

/** Opciones de `trazaMapaCalorBase`. */
export interface OpcionesMapaCalor {
  /** Matriz de valores: z[fila][columna]; null deja la celda vacía (nunca se rellena). */
  z: (number | null)[][];
  /** Rótulos de las columnas. */
  x: (string | number)[];
  /** Rótulos de las filas. */
  y: (string | number)[];
  /** Texto de cada celda (p. ej. «0,70<br>n = 1.499»); se omite si no se da. */
  texto?: string[][];
  zmin?: number;
  zmax?: number;
  /** Centro de la escala; por defecto (zmin + zmax)/2 si ambos existen. */
  zmid?: number;
  /** Escala de color; por defecto la divergente de G27. */
  escala?: [number, string][];
  /** Plantilla del valor al pasar el cursor (Plotly), con `<extra></extra>` si se quiere. */
  hovertemplate: string;
  /** Título de la barra de color (p. ej. «ρ»). */
  tituloBarra?: string;
  /** Formato d3 de las marcas de la barra de color; por defecto '.1f'. */
  formatoBarra?: string;
}

/**
 * Mapa de calor con el estilo común (huecos de 2 px entre celdas, texto de 12 px, barra de
 * color estrecha y escala divergente por defecto). Compartido por Correlaciones, el ranking
 * del universo y la rejilla de umbrales (G82).
 */
export function trazaMapaCalorBase(o: OpcionesMapaCalor): Data {
  const zmid =
    o.zmid ?? (o.zmin !== undefined && o.zmax !== undefined ? (o.zmin + o.zmax) / 2 : undefined);
  const traza: Record<string, unknown> = {
    type: 'heatmap',
    z: o.z,
    x: o.x,
    y: o.y,
    ...(o.zmin !== undefined ? { zmin: o.zmin } : {}),
    ...(o.zmax !== undefined ? { zmax: o.zmax } : {}),
    ...(zmid !== undefined ? { zmid } : {}),
    colorscale: o.escala ?? ESCALA_DIVERGENTE,
    ...(o.texto ? { text: o.texto, texttemplate: '%{text}', textfont: { size: 12 } } : {}),
    hovertemplate: o.hovertemplate,
    xgap: 2,
    ygap: 2,
    colorbar: {
      ...(o.tituloBarra ? { title: { text: o.tituloBarra } } : {}),
      thickness: 12,
      tickformat: o.formatoBarra ?? '.1f',
    },
  };
  return traza;
}
