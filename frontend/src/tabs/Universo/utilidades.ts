/**
 * Utilidades puras de la pestaña «1. Universo y datos»: fechas por defecto, escenarios
 * SINTÉTICOS, errores de red, comprobaciones del informe de validación (sección 2.3) y
 * campos del formulario CSV. Sin React: se prueban en utilidades.test.ts.
 */
import { ApiError, aApiError } from '@/api';
import type {
  AssetClass,
  PriceType,
  SeriesMetaOut,
  SpreadType,
  SyntheticScenario,
  ValidationOut,
} from '@/api/schema';
import { ETIQUETAS_CALENDARIO, ETIQUETAS_CLASE_ACTIVO, ETIQUETAS_TIPO_PRECIO } from '@/lib/estados';
import { formatEntero, formatNumber, formatObservaciones } from '@/lib/format';

// ---------------------------------------------------------------- fechas

/** Inicio por defecto del rango a descargar (AAAA-MM-DD). */
export const INICIO_POR_DEFECTO = '2015-01-01';

/** Hoy en UTC (AAAA-MM-DD): fin por defecto del rango a descargar. */
export function hoyIso(ahora: Date = new Date()): string {
  return ahora.toISOString().slice(0, 10);
}

const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Error en español del rango de fechas, o null si es válido. */
export function errorRango(inicio: string, fin: string): string | null {
  if (!RE_FECHA.test(inicio) || !RE_FECHA.test(fin)) {
    return 'Indica la fecha de inicio y la de fin (AAAA-MM-DD).';
  }
  if (inicio >= fin) return 'La fecha de inicio debe ser anterior a la de fin.';
  return null;
}

// ------------------------------------------------------------ escenarios

export interface InfoEscenario {
  titulo: string;
  /** Qué genera, en una o dos frases (intuición). */
  descripcion: string;
  /** Qué conviene observar (sin prometer ningún resultado). */
  observar: string;
}

/**
 * Escenarios del generador SINTÉTICO (POST /api/data/synthetic). El formulario ofrece los de
 * ORDEN_ESCENARIOS; «cambio_beta» (fase 4) se usa con el ejemplo SINT-RUP.
 */
export const ESCENARIOS: Record<SyntheticScenario, InfoEscenario> = {
  cointegrado: {
    titulo: 'Par cointegrado',
    descripcion:
      'log A = α + β·log B + X, donde B es un paseo aleatorio y X un proceso OU con reversión conocida (λ = 0,1 por día).',
    observar:
      'Sirve para recorrer el flujo completo. Aun así, compruébalo: con otra semilla las pruebas pueden no detectar la relación.',
  },
  cointegrado_baja_correlacion: {
    titulo: 'Cointegrado con baja correlación',
    descripcion:
      'La misma relación de largo plazo, pero con un spread OU rápido y ruidoso: los rendimientos diarios apenas se parecen.',
    observar:
      'Muestra que la correlación de los rendimientos puede ser baja aunque los precios estén cointegrados.',
  },
  correlado_no_cointegrado: {
    titulo: 'Correlacionado pero no cointegrado',
    descripcion:
      'Dos paseos aleatorios con incrementos muy correlacionados (ρ = 0,9) y sin relación de largo plazo: el spread no vuelve.',
    observar:
      'Muestra que una correlación alta no es evidencia de cointegración: los precios se separan sin volver.',
  },
  independientes: {
    titulo: 'Paseos aleatorios independientes',
    descripcion: 'Dos series sin ninguna relación entre sí.',
    observar:
      'Útil para ver cómo se descarta un par y para recordar que, con muchas pruebas, algunas salen «significativas» por azar.',
  },
  cambio_beta: {
    titulo: 'Par con cambio de β',
    descripcion:
      'Como el par cointegrado, pero en el 75 % de la muestra β pasa de 1 a 1,4 (α se ajusta para que el precio de A no salte).',
    observar:
      'Con β fijo el spread deriva tras el cambio: sirve para comparar el β fijo con la recalibración de β y para el avance por ventanas.',
  },
};

export const ORDEN_ESCENARIOS: SyntheticScenario[] = [
  'cointegrado',
  'cointegrado_baja_correlacion',
  'correlado_no_cointegrado',
  'independientes',
];

// ----------------------------------------------------------------- errores

/** Códigos de la API que indican que el proveedor en línea no responde (sin internet). */
export const CODIGOS_SIN_RED: ReadonlySet<string> = new Set(['ERROR_RED', 'LIMITE_PETICIONES']);

/** True si el error viene de que el proveedor en línea no responde (no de la propia API). */
export function esErrorDeRed(error: unknown): boolean {
  if (error === null || error === undefined) return false;
  const e = aApiError(error);
  return !e.esCancelacion && CODIGOS_SIN_RED.has(e.code);
}

/** True si el error es un archivo demasiado grande (413). */
export function esArchivoGrande(error: unknown): boolean {
  if (error === null || error === undefined) return false;
  const e = error instanceof ApiError ? error : aApiError(error);
  return e.code === 'ARCHIVO_DEMASIADO_GRANDE' || e.status === 413;
}

/** Tamaño legible de un archivo: «850 bytes», «12,5 KB», «1,25 MB». */
export function formatTamano(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${formatEntero(bytes)} bytes`;
  if (bytes < 1024 * 1024) return `${formatNumber(bytes / 1024, { decimales: 1 })} KB`;
  return `${formatNumber(bytes / (1024 * 1024), { decimales: 2 })} MB`;
}

/** Lista corta de fechas: «2020-01-02, 2020-01-03 y 4 más». */
export function listaFechas(fechas: readonly string[], maximo = 5): string {
  if (fechas.length === 0) return '';
  const visibles = fechas.slice(0, maximo).join(', ');
  const resto = fechas.length - maximo;
  return resto > 0 ? `${visibles} y ${formatEntero(resto)} más` : visibles;
}

// ----------------------------------------------------------- validación

export type TonoComprobacion = 'ok' | 'info' | 'aviso' | 'bloqueo';

export const ICONOS_COMPROBACION: Record<TonoComprobacion, string> = {
  ok: '✅',
  info: 'ℹ️',
  aviso: '⚠️',
  bloqueo: '⛔',
};

export const TEXTOS_TONO: Record<TonoComprobacion, string> = {
  ok: 'Correcto',
  info: 'Información',
  aviso: 'Advertencia',
  bloqueo: 'Bloquea el análisis',
};

export interface Comprobacion {
  clave: string;
  titulo: string;
  /** Qué se comprueba y por qué (ayuda de una línea). */
  ayuda: string;
  tono: TonoComprobacion;
  resultado: string;
}

function suma(v: ValidationOut, f: (s: ValidationOut['series'][number]) => number): number {
  return v.series.reduce((t, s) => t + f(s), 0);
}

function tieneIncidencia(v: ValidationOut, codigos: string[]): boolean {
  return (v.issues ?? []).some((i) => codigos.includes(i.code));
}

/** Resultado global del informe: bloqueado, utilizable con incidencias o apto. */
export function resultadoValidacion(v: ValidationOut): 'bloqueado' | 'incidencias' | 'apto' {
  if (v.blocked) return 'bloqueado';
  const incidencias = v.issues ?? [];
  if (incidencias.some((i) => i.severity === 'error' || i.severity === 'advertencia')) {
    return 'incidencias';
  }
  return 'apto';
}

/**
 * Las comprobaciones de la sección 2.3 (y el calendario de la 2.4) a partir del informe de
 * la API. Los mensajes detallados de cada incidencia vienen de la API y se muestran aparte.
 */
export function comprobacionesValidacion(
  v: ValidationOut,
  spreadType: SpreadType = 'log',
): Comprobacion[] {
  const r: Comprobacion[] = [];
  const minimo = v.min_train_obs ?? 500;

  // 1. Orden temporal y duplicados.
  const desordenadas = v.series.filter((s) => s.unsorted).map((s) => s.symbol);
  const duplicados = suma(v, (s) => s.duplicates_removed ?? 0);
  const partesOrden: string[] = [];
  if (desordenadas.length) {
    partesOrden.push(`Fechas fuera de orden en ${desordenadas.join(' y ')}: se ordenaron.`);
  }
  if (duplicados > 0) {
    partesOrden.push(
      `${formatEntero(duplicados)} ${duplicados === 1 ? 'fecha duplicada eliminada' : 'fechas duplicadas eliminadas'} (se conserva la última aparición).`,
    );
  }
  r.push({
    clave: 'orden',
    titulo: 'Orden temporal y fechas duplicadas',
    ayuda:
      'Las fechas deben ir en orden y sin repetirse; si una fecha aparece dos veces se conserva la última.',
    tono: partesOrden.length ? 'aviso' : 'ok',
    resultado: partesOrden.length ? partesOrden.join(' ') : 'En orden y sin duplicados.',
  });

  // 2. Valores faltantes y fechas de una sola serie (nunca se rellenan).
  const faltantes = suma(v, (s) => s.missing_values ?? 0);
  const soloA = v.only_in_a ?? 0;
  const soloB = v.only_in_b ?? 0;
  const partesFaltantes: string[] = [];
  if (faltantes > 0) {
    partesFaltantes.push(
      `${formatEntero(faltantes)} ${faltantes === 1 ? 'precio faltante' : 'precios faltantes'}: se eliminan, nunca se rellenan.`,
    );
  }
  if (soloA + soloB > 0) {
    partesFaltantes.push(
      `Fechas presentes en una sola serie (A: ${formatEntero(soloA)}, B: ${formatEntero(soloB)}): quedan fuera por la intersección de fechas, sin rellenarlas.`,
    );
  }
  r.push({
    clave: 'faltantes',
    titulo: 'Valores faltantes (sin rellenar)',
    ayuda:
      'Un día sin precio no se inventa (nada de forward-fill): se excluye y se informa cuántos hay.',
    tono: faltantes > 0 ? 'aviso' : soloA + soloB > 0 ? 'info' : 'ok',
    resultado: partesFaltantes.length
      ? partesFaltantes.join(' ')
      : 'Sin faltantes y con las mismas fechas en las dos series.',
  });

  // 3. Precios estrictamente positivos (logaritmos).
  const noPositivos = suma(v, (s) => s.non_positive ?? 0);
  r.push({
    clave: 'positivos',
    titulo: 'Precios estrictamente positivos',
    ayuda: 'El spread logarítmico usa ln(precio): exige que todos los precios sean mayores que 0.',
    tono:
      noPositivos === 0 && v.log_spread_allowed !== false
        ? 'ok'
        : spreadType === 'log'
          ? 'bloqueo'
          : 'aviso',
    resultado:
      noPositivos === 0 && v.log_spread_allowed !== false
        ? 'Todos los precios son mayores que 0.'
        : `${formatEntero(noPositivos)} ${noPositivos === 1 ? 'precio menor o igual' : 'precios menores o iguales'} a 0: el spread logarítmico queda bloqueado.`,
  });

  // 4. Historial mínimo en formación.
  const formacion = v.n_train_estimate ?? 0;
  const suficiente = !v.insufficient_data && formacion >= minimo;
  r.push({
    clave: 'minimo',
    titulo: `Historial común mínimo (${formatEntero(minimo)} observaciones en formación)`,
    ayuda:
      'Las pruebas de cointegración necesitan historia: con menos observaciones en formación el par queda en «⛔ Datos insuficientes».',
    tono: suficiente ? 'ok' : 'bloqueo',
    resultado: `${formatObservaciones(formacion)} estimadas en formación de ${formatObservaciones(v.n_aligned ?? 0)} comunes${suficiente ? '.' : `: por debajo del mínimo de ${formatEntero(minimo)}.`}`,
  });

  // 5. Moneda.
  const monedas = (v.series_meta ?? []).map((m) => m.asset.currency ?? null);
  const desconocida = monedas.some((m) => m === null) || tieneIncidencia(v, ['MONEDA_DESCONOCIDA']);
  const proxyDistinta = tieneIncidencia(v, ['MONEDA_PROXY_DISTINTA']);
  let resultadoMoneda: string;
  let tonoMoneda: TonoComprobacion = 'ok';
  if (v.currency_mismatch) {
    tonoMoneda = 'bloqueo';
    resultadoMoneda = `Monedas distintas (${monedas.map((m) => m ?? 'desconocida').join(' y ')}): el análisis queda bloqueado; la conversión de moneda no está en esta versión.`;
  } else if (desconocida) {
    tonoMoneda = 'bloqueo';
    resultadoMoneda = 'Hay una moneda desconocida: el análisis queda bloqueado hasta conocerla.';
  } else if (proxyDistinta) {
    tonoMoneda = 'bloqueo';
    resultadoMoneda = 'Un instrumento ejecutable cotiza en otra moneda: se bloquea.';
  } else {
    const unica = monedas.find((m) => m !== null);
    resultadoMoneda = unica ? `Las dos series cotizan en ${unica}.` : 'Misma moneda.';
  }
  r.push({
    clave: 'moneda',
    titulo: 'Misma moneda',
    ayuda:
      'Comparar precios en monedas distintas mezclaría el tipo de cambio con la relación: en la v1 se bloquea.',
    tono: tonoMoneda,
    resultado: resultadoMoneda,
  });

  // 6. Saltos sospechosos (> 50 % en un día).
  const saltos = v.series.flatMap((s) => (s.suspicious_jumps ?? []).map((f) => `${s.symbol} ${f}`));
  r.push({
    clave: 'saltos',
    titulo: 'Saltos sospechosos (más del 50 % en un día)',
    ayuda:
      'Una subida de más del 50 % (o una caída de más del 33 %) en un día suele ser un split o dividendo mal ajustado.',
    tono: saltos.length ? 'aviso' : 'ok',
    resultado: saltos.length
      ? `${formatEntero(saltos.length)} ${saltos.length === 1 ? 'salto' : 'saltos'} (posible error de ajuste): ${listaFechas(saltos, 4)}.`
      : 'Sin saltos diarios sospechosos.',
  });

  // 7. Calendario efectivo (sección 2.4).
  const desfase = tieneIncidencia(v, ['DESFASE_CIERRE_CRIPTO']);
  const huecos = suma(v, (s) => (s.crypto_gaps ?? []).length);
  const partesCal: string[] = [
    v.calendar ? `${ETIQUETAS_CALENDARIO[v.calendar]}.` : 'Calendario no determinado.',
  ];
  if (desfase) {
    partesCal.push(
      'Desfase de cierre: en Yahoo el cierre diario de cripto es a medianoche UTC y la bolsa de EE. UU. cierra a las 16:00 de Nueva York.',
    );
  }
  if (huecos > 0) {
    partesCal.push(
      `${formatEntero(huecos)} ${huecos === 1 ? 'fecha falta' : 'fechas faltan'} en una serie cripto (no se rellenan).`,
    );
  }
  r.push({
    clave: 'calendario',
    titulo: 'Calendario efectivo',
    ayuda:
      'Siempre se usa la intersección de fechas: nunca se rellenan fines de semana ni festivos.',
    tono: desfase || huecos > 0 ? 'aviso' : 'info',
    resultado: partesCal.join(' '),
  });

  return r;
}

// ------------------------------------------------------------------- CSV

export type ClaseActivo = AssetClass;
export type TipoPrecio = PriceType;

export const OPCIONES_CLASE: { valor: AssetClass; etiqueta: string }[] = (
  ['accion', 'etf', 'indice', 'futuro', 'cripto', 'divisa', 'otro'] as AssetClass[]
).map((valor) => ({ valor, etiqueta: ETIQUETAS_CLASE_ACTIVO[valor] }));

export const OPCIONES_TIPO_PRECIO: { valor: PriceType; etiqueta: string }[] = (
  ['cierre_ajustado', 'cierre', 'sintetico'] as PriceType[]
).map((valor) => ({ valor, etiqueta: ETIQUETAS_TIPO_PRECIO[valor] }));

export interface FormularioCsv {
  symbol: string;
  name: string;
  currency: string;
  asset_class: AssetClass | '';
  price_type: PriceType | '';
  origin: 'HISTORICO' | 'SINTETICO' | '';
}

export const FORMULARIO_CSV_VACIO: FormularioCsv = {
  symbol: '',
  name: '',
  currency: '',
  asset_class: '',
  price_type: '',
  origin: '',
};

/** Errores en español del formulario CSV (vacío si se puede enviar). */
export function erroresCsv(
  f: FormularioCsv,
  archivo: File | null,
): Partial<Record<keyof FormularioCsv | 'archivo', string>> {
  const e: Partial<Record<keyof FormularioCsv | 'archivo', string>> = {};
  if (!archivo) e.archivo = 'Elige un archivo CSV.';
  if (!f.symbol.trim()) e.symbol = 'Escribe el símbolo de la serie (p. ej. KO).';
  if (!/^[A-Za-z]{3}$/.test(f.currency.trim())) {
    e.currency = 'Escribe el código ISO de 3 letras de la moneda (USD, EUR, MXN…).';
  }
  if (!f.asset_class) e.asset_class = 'Elige la clase de activo.';
  if (!f.price_type) e.price_type = 'Elige el tipo de precio.';
  return e;
}

// ------------------------------------------------------------------ fichas

/** True si la serie no se puede comprar ni vender directamente (índice o futuro). */
export function esNoEjecutable(meta: SeriesMetaOut | null | undefined): boolean {
  if (!meta) return false;
  const clase = meta.asset.asset_class;
  return meta.asset.executable === false || clase === 'indice' || clase === 'futuro';
}
