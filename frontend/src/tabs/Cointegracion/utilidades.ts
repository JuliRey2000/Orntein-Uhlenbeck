/**
 * Utilidades puras de la pestaña «3. Cointegración y ranking»: formato de estadísticos,
 * filas de las tablas de ADF/KPSS y Engle–Granger, y resumen de la estabilidad por
 * ventanas. Todo sale de la respuesta de la API; aquí no se recalcula ninguna prueba.
 */
import type {
  Direction,
  EGResult,
  EGStability,
  EGWindow,
  IntegrationResult,
  PairAnalysisOut,
  UnitRootTest,
} from '@/api';
import { esNumero, formatNumber, formatSignificativo, SIN_DATO } from '@/lib/format';

/** Niveles de los valores críticos que se muestran (sección 4.2: 1 %, 5 % y 10 %). */
export const NIVELES_CRITICOS = ['1%', '5%', '10%'] as const;
export type NivelCritico = (typeof NIVELES_CRITICOS)[number];

/** Texto de un nivel crítico con espacio antes de «%»: «1 %». */
export function etiquetaNivel(nivel: NivelCritico): string {
  return nivel.replace('%', ' %');
}

/** Valor con unas 4 cifras significativas (alias local de `formatSignificativo`). */
export const formatValor = formatSignificativo;

/** Estadístico de una prueba con 3 decimales: «-6,611». */
export function formatEstadistico(x: number | null | undefined): string {
  return formatNumber(x, 3);
}

/** Valor crítico de una prueba a un nivel (las claves de la API son «1%», «5%», «10%»). */
export function valorCritico(
  criticos: Record<string, number> | null | undefined,
  nivel: NivelCritico,
): number | null {
  const v = criticos?.[nivel];
  return esNumero(v) ? v : null;
}

/** Etiqueta del término determinista: «c» → «Constante». */
export function etiquetaTendencia(t: string | null | undefined): string {
  if (!t) return SIN_DATO;
  const mapa: Record<string, string> = {
    c: 'Constante',
    n: 'Sin constante',
    ct: 'Constante y tendencia',
    ctt: 'Constante y tendencia cuadrática',
  };
  return mapa[t] ?? t;
}

/** «dependiente sobre independiente», p. ej. «KO sobre PEP». */
export function textoDireccion(eg: Pick<EGResult, 'dependent' | 'independent'>): string {
  return `${eg.dependent} sobre ${eg.independent}`;
}

/** Nombre legible de una dirección con los símbolos del par. */
export function nombreDireccion(direccion: Direction, simboloA: string, simboloB: string): string {
  return direccion === 'a_sobre_b'
    ? `${simboloA} sobre ${simboloB}`
    : `${simboloB} sobre ${simboloA}`;
}

// ------------------------------------------------------------- ADF y KPSS

export type ClasificacionIntegracion = IntegrationResult['classification'];

/** Etiquetas de la interpretación combinada (decisión E2), por si el glosario no llegó. */
export const ETIQUETAS_INTEGRACION: Record<ClasificacionIntegracion, string> = {
  compatible_I1: 'Compatible con I(1)',
  posiblemente_estacionaria: 'Posiblemente estacionaria',
  ambiguo: 'Resultado ambiguo',
};

export interface FilaPrueba {
  clave: string;
  prueba: UnitRootTest['test'];
  serie: UnitRootTest['series'];
  /** Hipótesis nula, en palabras. */
  nula: string;
  resultado: UnitRootTest;
  /** Qué sugiere el resultado (rechazar o no la nula). */
  lectura: string;
}

/** Las cuatro pruebas de una serie, en el orden de la tabla de la decisión E2. */
export function filasIntegracion(r: IntegrationResult): FilaPrueba[] {
  const fila = (clave: string, resultado: UnitRootTest): FilaPrueba => {
    const adf = resultado.test === 'ADF';
    const rechaza = resultado.rejects_null;
    return {
      clave,
      prueba: resultado.test,
      serie: resultado.series,
      nula: adf ? 'Raíz unitaria (no estacionaria)' : 'Estacionaria',
      resultado,
      lectura: adf
        ? rechaza
          ? 'Rechaza: apunta a estacionaria'
          : 'No rechaza: compatible con raíz unitaria'
        : rechaza
          ? 'Rechaza: apunta a no estacionaria'
          : 'No rechaza: compatible con estacionaria',
    };
  };
  return [
    fila('niveles-adf', r.level_adf),
    fila('niveles-kpss', r.level_kpss),
    fila('diferencias-adf', r.diff_adf),
    fila('diferencias-kpss', r.diff_kpss),
  ];
}

/**
 * Series de la integración en el orden del par (A y luego B), aunque la API devuelva un
 * objeto por símbolo.
 */
export function integracionesOrdenadas(a: PairAnalysisOut): IntegrationResult[] {
  const mapa = a.integration ?? {};
  const orden = [a.symbol_a, a.symbol_b];
  const resto = Object.keys(mapa).filter((s) => !orden.includes(s));
  return [...orden, ...resto]
    .map((s) => mapa[s])
    .filter((r): r is IntegrationResult => r !== undefined);
}

// ------------------------------------------------------------ Engle–Granger

/** Resultado de Engle–Granger de una dirección, si la API lo dio. */
export function egDeDireccion(
  a: PairAnalysisOut,
  direccion: Direction | null | undefined,
): EGResult | null {
  if (!direccion) return null;
  return (a.eg ?? []).find((e) => e.direction === direccion) ?? null;
}

/** Las dos direcciones en orden fijo (A sobre B, B sobre A). */
export function egOrdenadas(a: PairAnalysisOut): EGResult[] {
  const orden: Direction[] = ['a_sobre_b', 'b_sobre_a'];
  return [...(a.eg ?? [])].sort((x, y) => orden.indexOf(x.direction) - orden.indexOf(y.direction));
}

export interface FilaPValores {
  direccion: Direction;
  nombre: string;
  pOriginal: number | null;
  pAjustado: number | null;
  elegida: boolean;
  /** p ajustado ≤ α (regla de la decisión A8). */
  rechaza: boolean | null;
}

/** p-values original y ajustado por dirección (lado a lado), con la dirección elegida. */
export function filasPValores(a: PairAnalysisOut): FilaPValores[] {
  const d = a.eg_decision;
  if (!d) return [];
  const alfa = d.alpha_level ?? 0.05;
  const direcciones: Direction[] = ['a_sobre_b', 'b_sobre_a'];
  return direcciones
    .filter((dir) => d.p_raw[dir] !== undefined || d.p_adjusted[dir] !== undefined)
    .map((dir) => {
      const pOriginal = d.p_raw[dir] ?? null;
      const pAjustado = d.p_adjusted[dir] ?? a.eg_p_adjusted?.[dir] ?? null;
      return {
        direccion: dir,
        nombre: nombreDireccion(dir, a.symbol_a, a.symbol_b),
        pOriginal: esNumero(pOriginal) ? pOriginal : null,
        pAjustado: esNumero(pAjustado) ? pAjustado : null,
        elegida: dir === d.direction,
        rechaza: esNumero(pAjustado) ? pAjustado <= alfa : null,
      };
    });
}

/** Nombre del método de corrección: «bh» → «Benjamini–Hochberg». */
export function nombreMetodoFdr(metodo: string | null | undefined): string {
  if (metodo === 'by') return 'Benjamini–Yekutieli';
  if (metodo === 'bh' || !metodo) return 'Benjamini–Hochberg';
  return metodo;
}

// ------------------------------------------------------------- estabilidad

export interface ResumenEstabilidad {
  total: number;
  evaluables: number;
  noEvaluables: number;
  /** Ventanas que NO rechazan (p > α) más las no evaluables (decisión E10). */
  fallidas: number;
  /** Fracción de ventanas fallidas (la de la API; si falta, fallidas / total). */
  fraccionFallidas: number | null;
  conBeta: number;
}

export function resumenEstabilidad(e: EGStability): ResumenEstabilidad {
  const total = e.windows.length;
  const noEvaluables = e.windows.filter((w) => w.evaluable === false).length;
  const fallidas = e.windows.filter((w) => !w.passed).length;
  return {
    total,
    evaluables: total - noEvaluables,
    noEvaluables,
    fallidas,
    fraccionFallidas: esNumero(e.frac_fail) ? e.frac_fail : total > 0 ? fallidas / total : null,
    conBeta: e.windows.filter((w) => esNumero(w.beta)).length,
  };
}

/** Puntos del gráfico de p-value por ventana: solo las ventanas evaluables con p. */
export function puntosPValor(ventanas: readonly EGWindow[]): {
  rechazan: EGWindow[];
  noRechazan: EGWindow[];
} {
  const conP = ventanas.filter((w) => w.evaluable !== false && esNumero(w.pvalue));
  return {
    rechazan: conP.filter((w) => w.passed),
    noRechazan: conP.filter((w) => !w.passed),
  };
}

// ------------------------------------------------------------- parámetros

/** Mínimo de la ventana de estabilidad con `maxlag` rezagos (decisión E12): 2·(rezagos + 1) + 30. */
export function minimoVentana(maxlag: number): number {
  return 2 * (maxlag + 1) + 30;
}

/** Mínimo de observaciones en formación con `maxlag` rezagos (decisión E12). */
export function minimoFormacion(maxlag: number): number {
  return Math.max(30, 2 * (maxlag + 2) + 1);
}
