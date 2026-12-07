/**
 * Textos fijos de la interfaz: estados del par (sección 4.5, exactamente cinco),
 * títulos de las causas y razones de descarte, y etiquetas de los enums de la API.
 *
 * Los mensajes largos (con números concretos) vienen de la API en español: aquí
 * solo hay títulos cortos para listas y etiquetas.
 */
import type {
  AssetClass,
  CalendarType,
  DataOrigin,
  Direction,
  ExitReason,
  PairStatus,
  PriceType,
  Segment,
  Severity,
  Side,
  SpreadType,
} from '@/api/schema';

/** Aviso obligatorio en todas las pestañas (sección 0), texto exacto. */
export const AVISO_EDUCATIVO =
  'Herramienta educativa. No constituye asesoría de inversión. Resultados históricos y simulados no garantizan resultados futuros.';

export type TonoEstado = 'evidencia' | 'advertencia' | 'bloqueo';

export interface InfoEstado {
  icono: '✅' | '⚠️' | '⛔';
  /** Texto exacto de la especificación, sin icono. */
  texto: string;
  /** Icono + texto (igual que `status_label` de la API). */
  etiqueta: string;
  tono: TonoEstado;
  /** Qué significa, en una frase (para ayudas). */
  explicacion: string;
}

/** Los cinco estados posibles de un par, con su texto EXACTO. */
export const ESTADOS_PAR: Record<PairStatus, InfoEstado> = {
  evidencia: {
    icono: '✅',
    texto: 'Evidencia de cointegración en la ventana evaluada',
    etiqueta: '✅ Evidencia de cointegración en la ventana evaluada',
    tono: 'evidencia',
    explicacion:
      'La prueba de Engle–Granger (con el p-value ajustado por pruebas múltiples) rechaza la ausencia de cointegración en la formación. No garantiza que la relación se mantenga fuera de esa ventana.',
  },
  evidencia_insuficiente: {
    icono: '⚠️',
    texto: 'Evidencia insuficiente',
    etiqueta: '⚠️ Evidencia insuficiente',
    tono: 'advertencia',
    explicacion:
      'Con estos datos no se puede distinguir el spread de un paseo aleatorio: no hay evidencia suficiente de cointegración.',
  },
  supuestos_dudosos: {
    icono: '⚠️',
    texto: 'Supuestos dudosos',
    etiqueta: '⚠️ Supuestos dudosos',
    tono: 'advertencia',
    explicacion:
      'Alguna serie no parece integrada de orden 1 (I(1)) o la prueba no es fiable con estos datos: el resultado de cointegración no se puede interpretar con confianza.',
  },
  inestable: {
    icono: '⚠️',
    texto: 'Resultado inestable entre ventanas',
    etiqueta: '⚠️ Resultado inestable entre ventanas',
    tono: 'advertencia',
    explicacion:
      'La relación no se sostiene en las sub-ventanas de la formación (demasiadas ventanas sin evidencia o β cambia de signo).',
  },
  datos_insuficientes: {
    icono: '⛔',
    texto: 'Datos insuficientes',
    etiqueta: '⛔ Datos insuficientes',
    tono: 'bloqueo',
    explicacion:
      'Los datos no permiten el análisis (pocas observaciones en formación, monedas distintas, precios no positivos u otro bloqueo de la validación).',
  },
};

/** Orden de los estados para leyendas y filtros. */
export const ORDEN_ESTADOS: PairStatus[] = [
  'evidencia',
  'evidencia_insuficiente',
  'supuestos_dudosos',
  'inestable',
  'datos_insuficientes',
];

/**
 * Razones de descarte que BLOQUEAN la simulación de la estrategia (A1, A2a):
 * `STRATEGY_BLOCKING_CODES` del backend.
 */
export const CODIGOS_QUE_BLOQUEAN_ESTRATEGIA: ReadonlySet<string> = new Set([
  'OU_NO_ESTACIONARIO',
  'OU_B_NO_POSITIVO',
  'OU_DATOS_INSUFICIENTES',
  'SERIES_COLINEALES',
  'PROXY_REQUERIDO',
  'PROXY_NO_EJECUTABLE',
  'PRECIO_EJECUTABLE_NO_POSITIVO',
  'EJECUTABLES_IDENTICOS',
]);

/** Título corto de cada código de causa o razón de descarte (el detalle lo da la API). */
export const TITULOS_CAUSA: Record<string, string> = {
  EVIDENCIA_COINTEGRACION: 'Evidencia de cointegración en la formación',
  EVIDENCIA_INSUFICIENTE: 'Sin evidencia suficiente de cointegración',
  EG_NO_FIABLE: 'La prueba de Engle–Granger no es fiable con estos datos',
  VENTANAS_FALLIDAS: 'Demasiadas ventanas sin evidencia',
  BETA_CAMBIA_SIGNO: 'β cambia de signo entre ventanas',
  DATOS_INSUFICIENTES: 'Pocas observaciones en la formación',
  MONEDA_DISTINTA: 'Monedas distintas',
  MONEDA_DESCONOCIDA: 'Moneda desconocida',
  MONEDA_PROXY_DISTINTA: 'El proxy cotiza en otra moneda',
  PRECIO_NO_POSITIVO: 'Precios menores o iguales a cero',
  MISMO_ACTIVO: 'Las dos piernas son el mismo activo',
  CALCULO_NO_POSIBLE: 'No se pudo completar el cálculo',
  ANALISIS_BLOQUEADO: 'Análisis bloqueado por la validación de datos',
  RANGO_FECHAS_FALTANTE: 'Falta el rango de fechas',
  FECHA_INVALIDA: 'Fecha no válida',
  CONFIGURACION_ANALISIS_INVALIDA: 'Configuración del análisis no válida',
  RUN_CONFIG_INCONSISTENTE: 'Configuración inconsistente',
  OU_NO_ESTACIONARIO: 'El spread no se comporta como un OU (sin reversión demostrable)',
  OU_B_NO_POSITIVO: 'El spread no se comporta como un OU (b ≤ 0)',
  OU_DATOS_INSUFICIENTES: 'Datos insuficientes para ajustar el OU',
  VIDA_MEDIA_LARGA: 'Vida media demasiado larga para operar',
  VIDA_MEDIA_CORTA: 'Vida media demasiado corta para datos diarios',
  FILTRO_CORRELACION: 'No supera el filtro exploratorio de correlación',
  COSTES_SUPERAN_BRUTO: 'Los costes superan el PnL bruto en validación',
  SIMULACION_NO_POSIBLE: 'Un segmento no se pudo simular',
  SERIES_COLINEALES: 'Series colineales (el spread es casi constante)',
  PROXY_REQUERIDO: 'Falta elegir un instrumento ejecutable (proxy)',
  PROXY_NO_EJECUTABLE: 'El proxy elegido tampoco es ejecutable',
  PRECIO_EJECUTABLE_NO_POSITIVO: 'Precios ≤ 0 en el instrumento ejecutable',
  EJECUTABLES_IDENTICOS: 'Las dos piernas se operarían con el mismo instrumento',
  DESFASE_CIERRE_CRIPTO: 'Desfase de horario de cierre entre cripto y bolsa',
  SERIE_NO_I1: 'Una serie no parece I(1)',
  // Incidencias de la validación de datos (sección 2.3) que pueden bloquear el análisis.
  PRECIOS_NO_POSITIVOS: 'Precios menores o iguales a cero',
  SPREAD_LOG_BLOQUEADO: 'Spread logarítmico bloqueado (precios ≤ 0)',
  FECHAS_NO_COMUNES: 'Fechas presentes en una sola serie (se excluyen)',
  DUPLICADOS: 'Fechas duplicadas',
  FALTANTES: 'Precios faltantes',
  DESORDEN_TEMPORAL: 'Fechas fuera de orden',
  SALTO_SOSPECHOSO: 'Salto sospechoso (posible error de ajuste)',
  HUECO_CRIPTO: 'Fechas que faltan en una serie cripto',
  DIVISION_INVALIDA: 'División de la muestra no válida',

  // ---- Fase 4 (decisión H25): configuración, ranking, avance por ventanas y rejilla.
  CONFIGURACION_INVALIDA: 'Configuración no válida',
  CONFIGURACION_ESTRATEGIA_INVALIDA: 'Configuración de la estrategia no válida',
  UMBRALES_INCONSISTENTES: 'Umbrales incoherentes (deben cumplir salida < entrada < stop)',
  RECALIBRACION_CON_Z_MOVIL: 'La recalibración de β no admite el z móvil',
  RECALIBRACION_NO_DISPONIBLE_EN_AVANCE:
    'La recalibración de β no está disponible en el avance por ventanas',
  FAMILIA_FDR_NO_COINCIDE: 'La familia del ranking no corresponde a este par',
  REJILLA_INVALIDA: 'Rejilla de umbrales no válida',
  PESOS_INVALIDOS: 'Pesos del puntaje no válidos (deben sumar 1)',
  UNIVERSO_DUPLICADO: 'Una serie aparece dos veces en el universo',
  UNIVERSO_INSUFICIENTE: 'El universo necesita al menos 2 series',
  UNIVERSO_DEMASIADO_GRANDE: 'El universo supera el máximo de 30 series',
  UNIVERSO_SIN_HISTORIAL_COMUN: 'Las series del universo no tienen bastantes fechas comunes',
  RANKING_EN_CURSO: 'Ya hay un ranking en curso',
  RANKING_CONFIG_INVALIDO: 'ranking_config.json no válido',
  RANKING_CONFIG_HASH_DISTINTO: 'ranking_config.json modificado (su hash no coincide)',
  RANKING_CONFIG_VERSION_DESCONOCIDA: 'Versión de ranking_config.json desconocida',
  TRABAJO_NO_ENCONTRADO: 'Trabajo no encontrado (puede haber caducado)',
  TRABAJO_DE_OTRO_TIPO: 'El trabajo es de otro tipo',
  TRABAJO_NO_TERMINADO: 'El trabajo todavía no ha terminado',
  TRABAJO_SIN_RESULTADO: 'El trabajo no tiene resultado (cancelado o con error)',
  VENTANAS_INSUFICIENTES: 'Pocas observaciones para el avance por ventanas (mínimo 504 + 126)',
  DIVISION_INCOHERENTE: 'La división no coincide con las fechas del par',
  DIVISION_CONGELADA: 'La división del estudio está congelada',
  // Motivos para quedar fuera de la familia del ranking (no son errores; H25, H35).
  P_NO_CALCULABLE: 'Engle–Granger no dio un p-value válido',
  SIN_ENGLE_GRANGER: 'Sin prueba de Engle–Granger (par ⛔)',
  SERIE_NO_CARGADA: 'Una serie no se pudo cargar',
  ENTRADA_BACKTEST_INVALIDA: 'Datos de entrada del backtest no válidos',
  // Motivos de que la estrategia no opere (pestaña 5, rejilla y ventanas).
  EG_NO_RECHAZA: 'Engle–Granger no rechaza la ausencia de cointegración',
  OU_NO_VALIDO: 'El ajuste OU no es válido (sin vida media ni bandas)',
  // Periodo de prueba (sección 8.1): solo un estudio lo ejecuta, una vez.
  PERIODO_DE_PRUEBA_RESERVADO: 'Periodo de prueba reservado por un estudio',
  PRUEBA_SOLO_EN_ESTUDIO: 'La prueba solo se ejecuta desde un estudio',
  PRUEBA_YA_MOSTRADA: 'La prueba cae en fechas que otro estudio ya mostró',
  // Datos y proveedores.
  SIMBOLO_SIN_DATOS: 'El proveedor no tiene datos de ese símbolo',
  SIN_DATOS_EN_RANGO: 'No hay datos en el rango pedido',
  SNAPSHOT_NO_ENCONTRADO: 'Instantánea no encontrada en la caché',
  PROVEEDOR_DESCONOCIDO: 'Proveedor desconocido o no habilitado',
  ERROR_RED: 'Sin conexión con el proveedor de datos',
  LIMITE_PETICIONES: 'El proveedor limitó las peticiones',
  // Servidor.
  API_TIEMPO_AGOTADO: 'La API tardó demasiado en responder',
  CARPETA_DATOS_SIN_PERMISOS: 'El servidor no puede escribir en su carpeta de datos',
  CUERPO_DEMASIADO_GRANDE: 'La petición es demasiado grande (más de 1 MB)',
  ORIGEN_NO_PERMITIDO: 'Origen de la petición no permitido',
  ERROR_INTERNO: 'Error interno del servidor',
};

/** Título de una causa: el de la tabla o, si el código es nuevo, el código legible. */
export function tituloCausa(codigo: string): string {
  return (
    TITULOS_CAUSA[codigo] ??
    codigo
      .toLowerCase()
      .replace(/_/g, ' ')
      .replace(/^./, (c) => c.toUpperCase())
  );
}

export const ETIQUETAS_CLASE_ACTIVO: Record<AssetClass, string> = {
  accion: 'Acción',
  etf: 'ETF',
  indice: 'Índice (no ejecutable)',
  futuro: 'Futuro (no ejecutable)',
  cripto: 'Criptomoneda',
  divisa: 'Divisa',
  otro: 'Otro',
};

export const ETIQUETAS_TIPO_PRECIO: Record<PriceType, string> = {
  cierre_ajustado: 'Cierre ajustado (splits y dividendos)',
  cierre: 'Cierre sin ajustar',
  sintetico: 'SINTÉTICO (generado)',
};

export const ETIQUETAS_ORIGEN: Record<DataOrigin, string> = {
  HISTORICO: 'Histórico',
  SINTETICO: 'SINTÉTICO',
};

export const ETIQUETAS_CALENDARIO: Record<CalendarType, string> = {
  bolsa: 'Bolsa (días de negociación, intersección de fechas)',
  cripto_7d: 'Cripto (7 días a la semana)',
  mixto: 'Mixto cripto + bolsa (solo días de bolsa)',
};

export const ETIQUETAS_SEGMENTO: Record<Segment, string> = {
  formacion: 'Formación',
  validacion: 'Validación',
  prueba: 'Prueba',
};

export const ETIQUETAS_LADO: Record<Side, string> = {
  largo_spread: 'Largo spread (largo A, corto β·B)',
  corto_spread: 'Corto spread (corto A, largo β·B)',
};

export const ETIQUETAS_MOTIVO_SALIDA: Record<ExitReason, string> = {
  stop_monetario: 'Stop monetario',
  stop_z: 'Stop en z',
  tiempo_maximo: 'Tiempo máximo',
  salida_normal: 'Salida normal (|z| ≤ salida)',
  salida_forzada: 'Salida forzada (capital agotado o reducción imposible)',
  recalibracion: 'Recalibración de β',
  fin_de_ventana: 'Fin de ventana',
};

export const ETIQUETAS_DIRECCION: Record<Direction, string> = {
  a_sobre_b: 'A sobre B (A dependiente)',
  b_sobre_a: 'B sobre A (B dependiente)',
};

export const ETIQUETAS_TIPO_SPREAD: Record<SpreadType, string> = {
  log: 'Logarítmico',
  precio: 'En precios',
};

export const ETIQUETAS_SEVERIDAD: Record<Severity, string> = {
  info: 'Información',
  advertencia: 'Advertencia',
  error: 'Error',
};

/** Etiquetas de los proveedores conocidos (si /api/providers aún no se cargó). */
export const ETIQUETAS_PROVEEDOR: Record<string, string> = {
  yahoo: 'Yahoo Finance',
  csv: 'Archivo CSV',
  synthetic: 'Generador SINTÉTICO',
};

export function etiquetaProveedor(nombre: string): string {
  return ETIQUETAS_PROVEEDOR[nombre] ?? nombre;
}
