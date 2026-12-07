/**
 * Lógica pura de la pestaña «8. Exportación»: qué contiene cada archivo exportado,
 * nombres con el prefijo SINTETICO_, resumen de una configuración fijada y tamaños.
 * Sin React: se prueba con Vitest.
 */
import type { BacktestOut, BacktestSegmentOut, JobSummaryOut, RunConfig, SampleSplit } from '@/api';
import { configSintetica, nombreArchivo } from '@/lib/archivos';
import { formatEntero, formatNumber } from '@/lib/format';

/** Prefijo SINTETICO_, nombres y marca SINTÉTICA: promovidos a la base (G82). */
export { configSintetica, nombreArchivo, PREFIJO_SINTETICO } from '@/lib/archivos';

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

// ------------------------------------------------------------------------------- fase 4

/** Resultado de la fase 4 que produce el archivo. */
export type OrigenFase4 = 'ranking' | 'avance' | 'recalibracion' | 'rejilla';

export interface DescripcionArchivoFase4 extends DescripcionArchivo {
  origen: OrigenFase4;
}

/** Nombre de cada resultado de la fase 4 y la pestaña donde se calcula. */
export const ETIQUETAS_ORIGEN_FASE4: Readonly<Record<OrigenFase4, string>> = {
  ranking: 'Ranking del universo (3. Cointegración)',
  avance: 'Avance por ventanas (6. Backtest y riesgo)',
  recalibracion: 'ZIP del par con β recalibrado (5. Estrategia)',
  rejilla: 'Rejilla de umbrales (5. Estrategia)',
};

/**
 * Archivos de los resultados de la fase 4 (secciones A.7, B.6 y C.6), en el orden en que la API
 * los escribe. Arreglo APARTE de `ARCHIVOS_EXPORTACION`: el ZIP de un par sigue teniendo los
 * mismos seis archivos (con β fijo, los mismos bytes que en la fase 3).
 */
export const ARCHIVOS_FASE4: readonly DescripcionArchivoFase4[] = [
  {
    origen: 'ranking',
    base: 'LEEME.txt',
    contenido:
      'Qué es el ranking, el aviso educativo, la familia del universo y su m, los pesos usados y si los datos son históricos o SINTÉTICOS.',
    detalle:
      'Recuerda que el orden nunca es por PnL y que el ranking no usa la prueba. Si los pesos aplicados no son los del cálculo, lo dice.',
  },
  {
    origen: 'ranking',
    base: 'ranking.csv',
    contenido:
      'Una fila por par clasificado: puesto, par, estado, componentes s₁…s₆ y pesos w₁…w₆, puntaje, p original y ajustado (del universo y del par), vida media, β, σ_eq, Sharpe y operaciones de validación.',
    detalle:
      'El Sharpe de validación es solo ilustrativo: elegir el mayor entre muchos pares sobreajusta a la validación. La columna de la prueba solo dice el estado del registro de estudios, nunca métricas.',
  },
  {
    origen: 'ranking',
    base: 'descartes.csv',
    contenido:
      'Pares descartados: estado, causas (código y texto), si el OU es válido (ou_valido), p-value, fracción de ventanas de estabilidad fallidas y cambio de signo de β.',
    detalle:
      'Sin vida media: un par descartado no se opera, así que su vida media no se publica, aunque su OU sea válido (columna ou_valido). Se descarta por evidencia insuficiente, inestabilidad u otra causa, no solo por el OU.',
  },
  {
    origen: 'ranking',
    base: 'familia_fdr.csv',
    contenido:
      'Las m = 2N pruebas de la familia del universo (N pares, dos direcciones por par) en orden canónico: par, dirección, p original, p ajustado y si se rechaza.',
    detalle:
      'Es la familia con la que se ajustan los p-values (Benjamini–Hochberg, o Benjamini–Yekutieli si se eligió).',
  },
  {
    origen: 'ranking',
    base: 'no_evaluados.csv',
    contenido:
      'Pares que no se evaluaron y por qué: la prueba reservada por un estudio (PERIODO_DE_PRUEBA_RESERVADO) o una serie sin cargar.',
    detalle: 'No entran en la familia: no se probaron.',
  },
  {
    origen: 'ranking',
    base: 'ranking_config.json',
    contenido:
      'Configuración del ranking: series ordenadas y fijadas a su instantánea, división común, parámetros y pesos, con su hash (ranking_hash) y la versión del código.',
    detalle:
      'El servidor guarda los últimos rankings en memoria. Si uno ya no está, el ZIP no se puede pedir: el ranking se vuelve a calcular enviando este archivo a POST /api/universe/rank/replay, con las mismas instantáneas de la caché local.',
  },
  {
    origen: 'avance',
    base: 'LEEME.txt',
    contenido:
      'Qué es el avance por ventanas, el aviso educativo, el par, E = 504 y V = 126 (fijos), el número de ventanas y el resumen del agregado, redondeado como en la pestaña 6 (coma decimal; retornos y drawdown en %).',
    detalle:
      'Recuerda que las ventanas recorren solo formación y validación: el periodo de prueba sigue reservado para un estudio.',
  },
  {
    origen: 'avance',
    base: 'ventanas.csv',
    contenido:
      'Una fila por ventana: fechas de la ventana de estimación y del tramo de evaluación, dirección (dependiente e independiente), estado y causas, si opera y por qué, α, β, OU y PnL.',
    detalle:
      'λ, μ, σ_eq y la vida media de una ventana solo se escriben si su OU es válido; una ventana sin operar dice por qué.',
  },
  {
    origen: 'avance',
    base: 'diario.csv',
    contenido:
      'Serie diaria agregada de los tramos de evaluación, con las columnas de diario.csv más ventana, dependiente e independiente.',
    detalle:
      'Cada tramo opera con el capital inicial fijo: los rendimientos del agregado se miden sobre ese capital, sin capitalizar.',
  },
  {
    origen: 'avance',
    base: 'operaciones.csv',
    contenido:
      'Operaciones de todos los tramos de evaluación, con la ventana, el dependiente y el independiente; numeración global.',
    detalle: 'Una posición abierta al final de un tramo se cierra con el motivo «fin de ventana».',
  },
  {
    origen: 'avance',
    base: 'avance_config.json',
    contenido:
      'La configuración base (run_config.json con su config_hash) más E = 504 y V = 126 como dato informativo.',
    detalle:
      'Se puede cargar en «Reproducir» como un run_config.json (la clave del avance se ignora y el hash se verifica igual) o enviarse tal cual como «config» a POST /api/walkforward.',
  },
  {
    origen: 'recalibracion',
    base: 'recalibraciones.csv',
    contenido:
      'Solo con β recalibrado: un tramo por fila y segmento (fechas de estimación, desde cuándo se aplica, α_k, β_k, validez y motivo, b̂, el ADF del tramo y, solo si el tramo es válido, μ, σ_eq, λ y la vida media).',
    detalle:
      'El ADF del tramo se informa pero no decide (poca potencia con 252 observaciones). Cada tramo tiene su propio OU: la serie completa no es un único proceso OU. Con β fijo este archivo no existe y el ZIP del par no cambia.',
  },
  {
    origen: 'recalibracion',
    base: 'rebalanceos.csv',
    contenido:
      'Solo con β recalibrado: un rebalanceo por fila (segmento, operación, tramo, fecha, β anterior y nuevo, Δ de las cantidades, comisión, slippage y costes).',
    detalle:
      'Los costes de rebalanceo se cuentan aparte, para comparar β fijo y recalibrado sin mezclarlos con los de entrada y salida.',
  },
  {
    origen: 'rejilla',
    base: 'run_config.json',
    contenido:
      'La rejilla no tiene ZIP propio: si se usaron unos umbrales de la rejilla, run_config.json (y la configuración de un estudio o de un ranking) lleva su procedencia en la clave threshold_tuning (par, K, celda elegida y si se editaron a mano).',
    detalle:
      'Es un registro, no un parámetro: no forma parte del hash. «Restaurar los umbrales por defecto» en 5. Estrategia la borra.',
  },
] as const;

/** Trabajos de ranking terminados, del más reciente al más antiguo (los que se pueden exportar). */
export function rankingsExportables(trabajos: readonly JobSummaryOut[]): JobSummaryOut[] {
  const fin = (t: JobSummaryOut) => t.finished_at ?? t.created_at;
  return trabajos
    .filter((t) => t.kind === 'ranking' && t.status === 'completado')
    .sort((a, b) => (fin(a) < fin(b) ? 1 : fin(a) > fin(b) ? -1 : 0));
}

/** Observaciones de la ventana de estimación (E) y del tramo de evaluación (V), fijas (H13). */
export const ESTIMACION_AVANCE = 504;
export const EVALUACION_AVANCE = 126;

/**
 * Por qué no se puede exportar el avance por ventanas de una configuración (lista vacía si se
 * puede): las mismas comprobaciones previas que hace la API (B.1, B.6).
 */
export function motivosSinAvance(config: RunConfig): string[] {
  const motivos: string[] = [];
  if (config.strategy?.beta_recalibration != null) {
    motivos.push(
      'La estrategia usa β recalibrado: el avance ya re-estima α y β en cada ventana (RECALIBRACION_NO_DISPONIBLE_EN_AVANCE). Vuelve a β fijo en 5. Estrategia y analiza de nuevo.',
    );
  }
  const minimo = config.analysis?.min_train_obs ?? 0;
  const estabilidad = config.analysis?.stability_window ?? 0;
  if (minimo > ESTIMACION_AVANCE || estabilidad > ESTIMACION_AVANCE) {
    motivos.push(
      `El mínimo de formación (${formatEntero(minimo)}) o la ventana de estabilidad (${formatEntero(estabilidad)}) superan las ${formatEntero(ESTIMACION_AVANCE)} observaciones de cada ventana de estimación (CONFIGURACION_ANALISIS_INVALIDA).`,
    );
  }
  const split = config.frozen_split;
  if (split) {
    const n = split.n_train + split.n_validation;
    if (n < ESTIMACION_AVANCE + EVALUACION_AVANCE) {
      motivos.push(
        `Formación + validación tienen ${formatEntero(n)} observaciones, menos de las ${formatEntero(ESTIMACION_AVANCE + EVALUACION_AVANCE)} necesarias (VENTANAS_INSUFICIENTES).`,
      );
    }
  }
  return motivos;
}
