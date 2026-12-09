/**
 * Utilidades puras de la pestaña «6. Backtest y riesgo»: lectura de la serie diaria en
 * columnas, drawdown, acumulados, etiquetas en español y diferencias de configuración
 * entre el laboratorio y un estudio (para cambiar sus parámetros a sabiendas).
 */
import type {
  BacktestOut,
  BacktestSegmentOut,
  ColumnsOut,
  Metrics,
  RunConfig,
  Segment,
  StudyTestRun,
  StudyUpdate,
} from '@/api';
import { formatNumber } from '@/lib/format';
import { DEFECTOS_RECALIBRACION } from '@/store';
import type { AnalisisEfectivo, CostesEfectivos, EstrategiaEfectiva } from '@/store';

/** Número mínimo de operaciones para no avisar de «muestra insuficiente» (decisión A10). */
export const MIN_OPERACIONES = 10;

/** Texto del aviso de muestra insuficiente (si la API no lo trae, se usa este). */
export const TEXTO_MUESTRA_INSUFICIENTE =
  'Muestra insuficiente para conclusiones estadísticas (menos de 10 operaciones).';

/** Desplaza la vista hasta un elemento por su id (si el navegador lo permite). */
export function desplazarA(id: string): void {
  const el = document.getElementById(id);
  if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'start' });
}

// ------------------------------------------------------------------ serie diaria

/** Columna numérica de la serie diaria (null donde no hay número). */
export function columnaNumerica(
  daily: ColumnsOut | null | undefined,
  nombre: string,
): (number | null)[] {
  const col = daily?.columns[nombre];
  if (!col) return [];
  return col.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : null));
}

/** Columna de texto de la serie diaria ('' donde no hay texto). */
export function columnaTexto(daily: ColumnsOut | null | undefined, nombre: string): string[] {
  const col = daily?.columns[nombre];
  if (!col) return [];
  return col.map((v) => (typeof v === 'string' ? v : ''));
}

/** Drawdown en fracción (≤ 0): capital / máximo previo − 1. */
export function drawdown(capital: readonly (number | null)[]): (number | null)[] {
  let maximo = -Infinity;
  return capital.map((c) => {
    if (c === null) return null;
    if (c > maximo) maximo = c;
    return maximo > 0 ? c / maximo - 1 : null;
  });
}

/** Suma acumulada (los huecos cuentan como 0). */
export function acumulada(valores: readonly (number | null)[]): number[] {
  let s = 0;
  return valores.map((v) => {
    s += v ?? 0;
    return s;
  });
}

// ------------------------------------------------------------------ etiquetas

export const ETIQUETAS_EVENTO: Record<string, string> = {
  senal_no_ejecutable: 'Señal no ejecutable',
  reduccion_apalancamiento: 'Reducción de apalancamiento',
  tamano_reducido: 'Tamaño reducido',
  capital_agotado: 'Capital agotado',
  rearme_bloqueado: 'Entrada bloqueada por el rearme',
  senal_ignorada_enfriamiento: 'Señal ignorada (enfriamiento)',
  // Fase 4: cierre al final de la ventana (B.4) y recalibración móvil de β (sección C).
  fin_de_ventana: 'Cierre al final de la ventana',
  entrada_omitida_fin_de_ventana: 'Entrada omitida (fin de ventana cercano)',
  rebalanceo_beta: 'Rebalanceo por recalibración de β',
  rebalanceo_no_ejecutable: 'Rebalanceo de β no ejecutable',
  salida_recalibracion: 'Salida por recalibración de β',
  senal_ignorada_recalibracion: 'Señal ignorada (tramo de β no válido)',
};

/** Etiqueta en español de un tipo de evento del motor (o el propio código si es nuevo). */
export function etiquetaEvento(kind: string): string {
  return ETIQUETAS_EVENTO[kind] ?? kind.replaceAll('_', ' ');
}

export type ClaveCoste = 'comision' | 'slippage' | 'prestamo_cortos' | 'financiacion';

export const COSTES: readonly { clave: ClaveCoste; etiqueta: string }[] = [
  { clave: 'comision', etiqueta: 'Comisiones' },
  { clave: 'slippage', etiqueta: 'Bid-ask / slippage' },
  { clave: 'prestamo_cortos', etiqueta: 'Préstamo de cortos' },
  { clave: 'financiacion', etiqueta: 'Financiación del apalancamiento' },
];

/** Coste de un tipo (0 si la API no lo trae). */
export function coste(metricas: Pick<Metrics, 'costs_by_type'>, clave: ClaveCoste): number {
  const v = metricas.costs_by_type[clave];
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

export const ETIQUETAS_ORIGEN_PRUEBA: Record<string, string> = {
  prueba: 'Prueba pedida en este estudio',
  exportacion: 'Exportación con la prueba',
  run_config: 'Importada de un run_config.json',
  otro_estudio: 'Ejecutada en otro estudio del mismo par',
};

export function etiquetaOrigenPrueba(r: Pick<StudyTestRun, 'source'>): string {
  const s = r.source ?? 'prueba';
  return ETIQUETAS_ORIGEN_PRUEBA[s] ?? s;
}

// ------------------------------------------------------------------ métricas

/** True si la muestra es insuficiente (menos de 10 operaciones cerradas). */
export function muestraInsuficiente(m: Pick<Metrics, 'n_trades'>): boolean {
  return m.n_trades < MIN_OPERACIONES;
}

/** Aviso de muestra insuficiente: el de la API si viene; si no, el texto fijo. */
export function textoMuestraInsuficiente(m: Pick<Metrics, 'warnings'>): string {
  return (
    (m.warnings ?? []).find((w) => w.toLowerCase().includes('muestra insuficiente')) ??
    TEXTO_MUESTRA_INSUFICIENTE
  );
}

/** Moneda del par según la configuración fijada (la de la serie A), o null. */
export function monedaDeConfig(
  config: Pick<RunConfig, 'series'> | null | undefined,
): string | null {
  const series = config?.series ?? [];
  for (const s of series) {
    const moneda = s.asset.currency;
    if (moneda) return moneda;
  }
  return null;
}

/** Umbrales de la estrategia con los que se simuló un backtest. */
export function umbralesDe(b: Pick<BacktestOut, 'config'>): {
  entry_z: number;
  exit_z: number;
  stop_z: number;
  max_leverage: number;
} {
  const s = b.config.strategy;
  return {
    entry_z: s?.entry_z ?? 2,
    exit_z: s?.exit_z ?? 0.5,
    stop_z: s?.stop_z ?? 3.5,
    max_leverage: s?.max_leverage ?? 2,
  };
}

/**
 * Ventana de la recalibración de β con la que se simuló un backtest (la de la API, o la por defecto si
 * no vino), o null con β fijo.
 */
export function ventanaRecalibracionDe(b: Pick<BacktestOut, 'config'>): number | null {
  const recal = b.config.strategy?.beta_recalibration;
  if (recal === null || recal === undefined) return null;
  return recal.window ?? DEFECTOS_RECALIBRACION.window;
}

const ORDEN_SEGMENTOS: Segment[] = ['formacion', 'validacion', 'prueba'];

/** Segmentos de un backtest en orden cronológico (formación, validación, prueba). */
export function segmentosOrdenados(b: Pick<BacktestOut, 'segments'>): BacktestSegmentOut[] {
  const segs = b.segments ?? {};
  return ORDEN_SEGMENTOS.flatMap((k) => {
    const s = segs[k];
    return s ? [s] : [];
  });
}

// ------------------------------------------------------------------ estudios

export type SeccionParametros = 'strategy' | 'costs' | 'analysis';

export interface DiferenciaParametro {
  seccion: SeccionParametros;
  campo: string;
  /** Valor guardado en el estudio. */
  estudio: unknown;
  /** Valor que tienes ahora en el laboratorio. */
  actual: unknown;
}

export interface ConfigEfectiva {
  analysis: AnalisisEfectivo;
  strategy: EstrategiaEfectiva;
  costs: CostesEfectivos;
}

const NOMBRES_SECCION: Record<SeccionParametros, string> = {
  strategy: 'Estrategia',
  costs: 'Costes',
  analysis: 'Análisis',
};

export function nombreSeccion(s: SeccionParametros): string {
  return NOMBRES_SECCION[s];
}

function igual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/**
 * Parámetros que cambiarían si aplicaras al estudio la configuración actual del
 * laboratorio. La división (split) está congelada y no se compara.
 */
export function diferenciasConEstudio(
  estudio: Pick<RunConfig, 'analysis' | 'strategy' | 'costs'>,
  actual: ConfigEfectiva,
): DiferenciaParametro[] {
  const difs: DiferenciaParametro[] = [];
  const secciones: SeccionParametros[] = ['strategy', 'costs', 'analysis'];
  for (const seccion of secciones) {
    const guardado = (estudio[seccion] ?? {}) as Record<string, unknown>;
    const nuevo = actual[seccion] as unknown as Record<string, unknown>;
    for (const campo of Object.keys(nuevo)) {
      if (seccion === 'analysis' && campo === 'split') continue;
      if (!(campo in guardado)) continue;
      if (!igual(guardado[campo], nuevo[campo])) {
        difs.push({ seccion, campo, estudio: guardado[campo], actual: nuevo[campo] });
      }
    }
  }
  return difs;
}

/** Cuerpo de PUT /api/studies/{id}/config con solo los campos que cambian. */
export function cambiosParaEstudio(difs: readonly DiferenciaParametro[]): StudyUpdate {
  const r: Record<SeccionParametros, Record<string, unknown>> = {
    strategy: {},
    costs: {},
    analysis: {},
  };
  for (const d of difs) r[d.seccion][d.campo] = d.actual;
  const cuerpo: Record<string, unknown> = {};
  for (const s of Object.keys(r) as SeccionParametros[]) {
    if (Object.keys(r[s]).length > 0) cuerpo[s] = r[s];
  }
  return cuerpo;
}

/** Valor de un parámetro para mostrarlo (números con formato español). */
export function textoValor(v: unknown): string {
  if (v === null || v === undefined) return 'automático';
  if (typeof v === 'number') return formatNumber(v, { decimales: 6, minDecimales: 0 });
  if (typeof v === 'boolean') return v ? 'sí' : 'no';
  if (Array.isArray(v)) return v.map((x) => textoValor(x)).join(', ');
  if (typeof v === 'string') return v;
  return JSON.stringify(v);
}

/**
 * Valores de una sección del estudio que difieren de los valores por defecto, para
 * cargarlos en el laboratorio (sin la división, que pertenece al estudio).
 */
export function cambiosRespectoA<T extends object>(
  guardado: Partial<T> | null | undefined,
  defectos: T,
  excluir: readonly string[] = [],
): Partial<T> {
  const r: Partial<T> = {};
  const g = (guardado ?? {}) as Record<string, unknown>;
  for (const k of Object.keys(defectos) as (keyof T & string)[]) {
    if (excluir.includes(k)) continue;
    const v = g[k];
    // undefined devuelve la clave a su valor por defecto en el laboratorio.
    r[k] = (k in g && !igual(v, defectos[k]) ? v : undefined) as T[typeof k];
  }
  return r;
}
