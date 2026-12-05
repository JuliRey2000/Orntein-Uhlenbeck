/**
 * Lógica pura de la pestaña «8. Exportación»: qué contiene cada archivo exportado,
 * nombres con el prefijo SINTETICO_, resumen de una configuración fijada y tamaños.
 * Sin React: se prueba con Vitest.
 */
import type { BacktestOut, BacktestSegmentOut, RunConfig, SampleSplit } from '@/api';
import { formatEntero, formatNumber } from '@/lib/format';

/** Prefijo de TODOS los archivos exportados con datos sintéticos (decisiones D5 y A4). */
export const PREFIJO_SINTETICO = 'SINTETICO_';

export interface DescripcionArchivo {
  /** Nombre base dentro del ZIP (sin el prefijo SINTETICO_). */
  base: string;
  /** Qué contiene, en una frase. */
  contenido: string;
  /** Detalles útiles para abrirlo o interpretarlo. */
  detalle: string;
}

/** Archivos del ZIP, en el orden en que la API los escribe (sección 15, decisiones A4, G2). */
export const ARCHIVOS_EXPORTACION: readonly DescripcionArchivo[] = [
  {
    base: 'operaciones.csv',
    contenido:
      'Una fila por operación y segmento: entradas, salidas, motivo de salida, costes y PnL.',
    detalle:
      'Solo formación y validación (la prueba únicamente desde su estudio). La primera columna, tipo_datos, dice si los datos son HISTORICO o SINTETICO.',
  },
  {
    base: 'diario.csv',
    contenido:
      'Serie diaria por segmento: z, estado de la estrategia, cantidades, precios, PnL bruto, costes por tipo, PnL neto, capital, exposición y apalancamiento.',
    detalle:
      'Sin días inventados: solo las fechas con precio en ambas piernas. Las columnas de cantidades y precios se refieren a las piernas y (dependiente) y x que indica el LEEME.',
  },
  {
    base: 'pruebas_estadisticas.csv',
    contenido:
      'Pruebas en formato largo (sección, elemento, campo, valor): validación de datos, estado y causas, ADF/KPSS, Engle–Granger con p-value original y ajustado, estabilidad, α y β, OU, pronósticos y métricas.',
    detalle:
      'Incluye la sección «prueba»: si se pidió, si se ejecutó y si está contaminada. Fracciones como fracción (0,25 = 25 %).',
  },
  {
    base: 'informe.html',
    contenido:
      'Informe autocontenido para abrir en el navegador: estado del par y por qué se descartaría, fichas de las series, pruebas, OU (solo si es válido), gráficos interactivos, métricas y configuración.',
    detalle:
      'Se abre sin conexión a internet: lleva plotly.js incrustado y no carga nada externo. Es el mismo archivo que da el botón «Generar el informe HTML».',
  },
  {
    base: 'run_config.json',
    contenido:
      'Configuración completa: series con su instantánea (snapshot_id), fechas de corte congeladas, parámetros, semillas, versión del código y hash.',
    detalle:
      'Cargarlo en «Reproducir» repite el análisis con las mismas instantáneas de la caché local, sin volver a descargar. Si se edita a mano, el hash no coincide y se rechaza.',
  },
  {
    base: 'LEEME.txt',
    contenido:
      'Resumen en texto: aviso educativo, par, tipo de datos, estado y causas, series, segmentos, convención de ejecución, dividendos y formato de los archivos.',
    detalle:
      'Dice si la prueba está contaminada y por qué (según el registro del estudio, si lo hay).',
  },
] as const;

/** Nombre con el prefijo SINTETICO_ si los datos son sintéticos. */
export function nombreArchivo(base: string, sintetico: boolean): string {
  return sintetico ? `${PREFIJO_SINTETICO}${base}` : base;
}

/** True si la configuración fijada usa datos SINTÉTICOS. */
export function configSintetica(config: RunConfig): boolean {
  const { pair } = config;
  return (
    config.data_origin === 'SINTETICO' ||
    [pair.a, pair.b, pair.exec_a, pair.exec_b].some((r) => r?.provider === 'synthetic')
  );
}

/** Instantánea de cada serie de la configuración (para mostrarla antes de exportar). */
export interface FilaInstantanea {
  rol: string;
  simbolo: string;
  proveedor: string;
  instantanea: string;
  inicio: string | null;
  fin: string | null;
}

export function instantaneas(config: RunConfig): FilaInstantanea[] {
  const roles = [
    ['Serie A', config.pair.a],
    ['Serie B', config.pair.b],
    ['Ejecutable de A', config.pair.exec_a],
    ['Ejecutable de B', config.pair.exec_b],
  ] as const;
  return roles.flatMap(([rol, ref]) =>
    ref
      ? [
          {
            rol,
            simbolo: ref.symbol,
            proveedor: ref.provider,
            instantanea: ref.snapshot_id ?? 'sin instantánea',
            inicio: ref.start ?? null,
            fin: ref.end ?? null,
          },
        ]
      : [],
  );
}

/** Primeros caracteres de un hash para mostrar (el completo va en el title). */
export function hashCorto(hash: string | null | undefined, n = 12): string {
  if (!hash) return '—';
  return hash.length > n ? `${hash.slice(0, n)}…` : hash;
}

/** Nombre del run_config.json que se guarda desde el navegador. */
export function nombreRunConfig(config: RunConfig): string {
  return nombreArchivo('run_config.json', configSintetica(config));
}

/** Texto del run_config.json (JSON legible; el hash lo verifica la API al reproducir). */
export function textoRunConfig(config: RunConfig): string {
  return `${JSON.stringify(config, null, 2)}\n`;
}

/** Orden fijo de los segmentos (formación, validación, prueba). */
const ORDEN_SEGMENTOS = ['formacion', 'validacion', 'prueba'] as const;

/** Segmentos de un backtest en orden cronológico. */
export function segmentosOrdenados(bt: BacktestOut): BacktestSegmentOut[] {
  const segs = bt.segments ?? {};
  return ORDEN_SEGMENTOS.flatMap((k) => {
    const s = segs[k];
    return s ? [s] : [];
  });
}

/** Moneda de la serie A según los metadatos de la configuración (o null). */
export function monedaConfig(config: RunConfig): string | null {
  const series = config.series ?? [];
  const a = series.find((s) => s.asset.symbol === config.pair.a.symbol) ?? series[0];
  return a?.asset.currency ?? null;
}

/** Tamaño de un archivo: 532 B · 48 kB · 1,6 MB (base 1.024, como el explorador de archivos). */
export function formatTamano(bytes: number): string {
  if (bytes < 1024) return `${formatEntero(bytes)} B`;
  if (bytes < 1024 * 1024) return `${formatNumber(bytes / 1024, 0)} kB`;
  return `${formatNumber(bytes / (1024 * 1024), 1)} MB`;
}

/** Errores de reproducción frecuentes y qué hacer (los mensajes concretos vienen de la API). */
export const ERRORES_REPRODUCCION: readonly { codigo: string; explicacion: string }[] = [
  {
    codigo: 'SNAPSHOT_NO_ENCONTRADO',
    explicacion:
      'Falta en la caché local una de las instantáneas del archivo. Copia la carpeta de datos del equipo donde se exportó, o vuelve a cargar el par y analízalo (eso crea una configuración nueva, no una reproducción).',
  },
  {
    codigo: 'RUN_CONFIG_SIN_INSTANTANEAS',
    explicacion:
      'Alguna serie no está fijada a una instantánea (snapshot_id): reproducirla exigiría descargar de nuevo, y el laboratorio nunca lo hace en silencio.',
  },
  {
    codigo: 'RUN_CONFIG_HASH_DISTINTO',
    explicacion:
      'El archivo se modificó después de exportarlo: su contenido ya no coincide con su hash. Usa el archivo original.',
  },
  {
    codigo: 'PRUEBA_SOLO_EN_ESTUDIO',
    explicacion:
      'El archivo incluye el periodo de prueba, pero ningún estudio de este servidor registró esa ejecución. La prueba no se evalúa fuera de un estudio.',
  },
  {
    codigo: 'PERIODO_DE_PRUEBA_RESERVADO',
    explicacion:
      'Un estudio del mismo par reservó ese periodo de prueba y todavía no lo ejecutó: reproducir aquí lo dejaría ver antes de tiempo.',
  },
] as const;

/** Tramo de la división cronológica congelada (para mostrarla antes de exportar). */
export interface TramoDivision {
  clave: 'formacion' | 'validacion' | 'prueba';
  etiqueta: string;
  inicio: string | null;
  fin: string | null;
  n: number;
  /** La exportación del análisis incluye formación y validación, nunca la prueba. */
  seExporta: boolean;
}

export function tramosDivision(split: SampleSplit): TramoDivision[] {
  return [
    {
      clave: 'formacion',
      etiqueta: 'Formación',
      inicio: split.train_start,
      fin: split.train_end,
      n: split.n_train,
      seExporta: true,
    },
    {
      clave: 'validacion',
      etiqueta: 'Validación',
      inicio: split.validation_start,
      fin: split.validation_end,
      n: split.n_validation,
      seExporta: true,
    },
    {
      clave: 'prueba',
      etiqueta: 'Prueba',
      inicio: split.test_start,
      fin: split.test_end,
      n: split.n_test,
      seExporta: false,
    },
  ];
}
