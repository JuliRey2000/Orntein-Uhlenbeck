/**
 * Puntaje compuesto del ranking (decisión R1, diseño A.3 y A.7) y configuración de una fila
 * (A.4, A.5, H9): funciones puras, sin React.
 *
 * Intuición: cada componente sᵢ resume en una escala de 0 a 1 una cualidad del par (evidencia,
 * estabilidad, vida media, calidad del OU, costes y validación); el puntaje los suma con pesos
 * visibles que el alumno puede cambiar. Cambiar los pesos SOLO reordena: los componentes no se
 * recalculan y nada mira el PnL de la prueba.
 *
 * Fórmula: puntaje = Σ wᵢ·sᵢ, con wᵢ ≥ 0 y Σ wᵢ = 1 (sin normalizar en silencio: si la suma se
 * aleja de 1 más de 1e-9, es un error).
 *
 * Ejemplo (fila 1 del fixture): s = (1,000; 1,000; 1,000; 0,885; 0,787; 0,492) con los pesos por
 * defecto (0,25; 0,20; 0,15; 0,15; 0,10; 0,15) → 0,25 + 0,20 + 0,15 + 0,133 + 0,079 + 0,074 ≈ 0,885.
 *
 * Orden total (el mismo que `row_order_key` del backend): puntaje descendente, después p ajustado
 * del universo ascendente (sin p, al final), después los símbolos A y B en mayúsculas y por
 * último la clave del par. Nunca el PnL ni la prueba.
 */
import type {
  DiscardedRow,
  FdrFamily,
  RankingResult,
  RankingRow,
  RunConfig,
  ScoreWeights,
  SeriesMeta,
  SeriesRef,
} from '@/api/schema';

/** Claves de los componentes, en el orden en que se suman (`COMPONENT_KEYS` del backend). */
export const CLAVES_COMPONENTES = [
  'cointegracion',
  'estabilidad',
  'vida_media',
  'calidad_ou',
  'costes',
  'validacion',
] as const;

export type ClaveComponente = (typeof CLAVES_COMPONENTES)[number];

/** Pesos completos (los seis). */
export type Pesos = Record<ClaveComponente, number>;

/** Pesos por defecto (decisión R1). */
export const PESOS_POR_DEFECTO: Readonly<Pesos> = Object.freeze({
  cointegracion: 0.25,
  estabilidad: 0.2,
  vida_media: 0.15,
  calidad_ou: 0.15,
  costes: 0.1,
  validacion: 0.15,
});

/** Tolerancia de la suma de los pesos (`WEIGHTS_SUM_TOL` del backend). */
export const TOLERANCIA_PESOS = 1e-9;

/** Versión del esquema de `RunConfig` que vuelca el backend (`RunConfig.schema_version`). */
export const VERSION_ESQUEMA_RUN_CONFIG = 2;

/** Nombre legible de cada componente (para los mensajes de error). */
const NOMBRES: Record<ClaveComponente, string> = {
  cointegracion: 'cointegración',
  estabilidad: 'estabilidad',
  vida_media: 'vida media',
  calidad_ou: 'calidad del OU',
  costes: 'costes',
  validacion: 'validación',
};

/** Error de unos pesos no válidos (negativos, no finitos o que no suman 1). */
export class ErrorPesos extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'ErrorPesos';
  }
}

/** Pesos completos a partir de los de la API (los que falten toman su valor por defecto). */
export function pesosCompletos(w: ScoreWeights | null | undefined): Pesos {
  const r = { ...PESOS_POR_DEFECTO };
  for (const k of CLAVES_COMPONENTES) {
    const v = w?.[k];
    if (typeof v === 'number') r[k] = v;
  }
  return r;
}

/** Σ wᵢ, sumada en el orden de los componentes (como el backend). */
export function sumaPesos(p: Pesos): number {
  let total = 0;
  for (const k of CLAVES_COMPONENTES) total += p[k];
  return total;
}

/** Número con 10 cifras significativas y coma decimal (como `format(x, '.10g')` del backend). */
function diezCifras(x: number): string {
  return String(Number(x.toPrecision(10))).replace('.', ',');
}

/**
 * Problemas de unos pesos, en español (lista vacía si son válidos): no finitos, negativos o
 * una suma distinta de 1. Ejemplo: (0,25; 0,20; 0,15; 0,15; 0,05; 0,15) → «los pesos suman
 * 0,95; deben sumar 1 (no se normalizan automáticamente)».
 */
export function problemasPesos(p: Pesos): string[] {
  const problemas: string[] = [];
  for (const k of CLAVES_COMPONENTES) {
    const v = p[k];
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      problemas.push(`el peso de ${NOMBRES[k]} no es un número`);
    } else if (v < 0) {
      problemas.push(`el peso de ${NOMBRES[k]} es negativo (${diezCifras(v)})`);
    }
  }
  if (problemas.length > 0) return problemas;
  const total = sumaPesos(p);
  if (Math.abs(total - 1) > TOLERANCIA_PESOS) {
    problemas.push(
      `los pesos suman ${diezCifras(total)}; deben sumar 1 (no se normalizan automáticamente)`,
    );
  }
  return problemas;
}

/** Mensaje de error de unos pesos (null si son válidos). */
export function validarPesos(p: Pesos): string | null {
  const problemas = problemasPesos(p);
  if (problemas.length === 0) return null;
  const texto = problemas.join('; ');
  return `${texto.charAt(0).toUpperCase()}${texto.slice(1)}.`;
}

/** True si los dos juegos de pesos son idénticos. */
export function pesosIguales(x: Pesos, y: Pesos): boolean {
  return CLAVES_COMPONENTES.every((k) => x[k] === y[k]);
}

/**
 * Puntaje = Σ wᵢ·sᵢ de una fila con unos pesos (sumado en el orden de los componentes, igual
 * que `combined_score` del backend). Lanza `ErrorPesos` si los pesos no son válidos y un Error
 * si a la fila le falta un componente.
 */
export function puntajeConPesos(fila: Pick<RankingRow, 'components'>, pesos: Pesos): number {
  const error = validarPesos(pesos);
  if (error) throw new ErrorPesos(error);
  let total = 0;
  for (const k of CLAVES_COMPONENTES) {
    const c = fila.components[k];
    if (!c) throw new Error(`A la fila le falta el componente «${k}» del puntaje.`);
    total += pesos[k] * c.value;
  }
  return total;
}

/** Compara dos textos por puntos de código (como `<` en Python), no por idioma. */
function compararTexto(x: string, y: string): number {
  const a = Array.from(x);
  const b = Array.from(y);
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const ca = a[i]!.codePointAt(0)!;
    const cb = b[i]!.codePointAt(0)!;
    if (ca !== cb) return ca < cb ? -1 : 1;
  }
  return a.length === b.length ? 0 : a.length < b.length ? -1 : 1;
}

/** Fila con el puntaje y el puesto de unos pesos (los del cálculo o los aplicados). */
export interface FilaPuntuada {
  fila: RankingRow;
  puntaje: number;
  /** Puesto con esos pesos (1 = puntaje más alto). */
  puesto: number;
}

/**
 * Comparación del orden total del ranking (`row_order_key`): puntaje descendente, p ajustado
 * del universo ascendente (null al final), A y B en mayúsculas y la clave del par.
 */
export function compararOrdenRanking(
  x: { puntaje: number; fila: RankingRow },
  y: { puntaje: number; fila: RankingRow },
): number {
  if (x.puntaje !== y.puntaje) return x.puntaje > y.puntaje ? -1 : 1;
  const px = x.fila.p_adj_universe ?? Infinity;
  const py = y.fila.p_adj_universe ?? Infinity;
  if (px !== py) return px < py ? -1 : 1;
  return (
    compararTexto(x.fila.a.toUpperCase(), y.fila.a.toUpperCase()) ||
    compararTexto(x.fila.b.toUpperCase(), y.fila.b.toUpperCase()) ||
    compararTexto(x.fila.pair_key, y.fila.pair_key)
  );
}

/**
 * Las filas con el puntaje de `pesos` y su puesto, en el orden total del ranking (estable).
 * Con los pesos del cálculo reproduce el orden y los puestos del servidor. Lanza `ErrorPesos`
 * si los pesos no son válidos.
 */
export function ordenarFilas(filas: readonly RankingRow[], pesos: Pesos): FilaPuntuada[] {
  return filas
    .map((fila) => ({ fila, puntaje: puntajeConPesos(fila, pesos), puesto: 0 }))
    .sort(compararOrdenRanking)
    .map((f, i) => ({ ...f, puesto: i + 1 }));
}

/**
 * Columnas por las que el alumno puede reordenar la tabla (solo la vista: el puesto sigue
 * siendo el del puntaje). Nunca el PnL, el Sharpe, las operaciones ni la prueba.
 */
export const ORDENES_PERMITIDOS = ['puntaje', 'p_ajustado', 'par'] as const;
export type OrdenTabla = (typeof ORDENES_PERMITIDOS)[number];

/** Sentido de cada orden al elegirlo (el puntaje, de mayor a menor; el p y el par, al revés). */
export const SENTIDO_INICIAL: Record<OrdenTabla, 'ascendente' | 'descendente'> = {
  puntaje: 'descendente',
  p_ajustado: 'ascendente',
  par: 'ascendente',
};

/**
 * Reordena la vista de la tabla por una columna permitida. `puntaje` descendente es el orden
 * del ranking (el de `ordenarFilas`); los empates siempre se deshacen con el orden del ranking.
 */
export function ordenarVista(
  filas: readonly FilaPuntuada[],
  orden: OrdenTabla,
  sentido: 'ascendente' | 'descendente',
): FilaPuntuada[] {
  const signo = sentido === 'ascendente' ? 1 : -1;
  const clave = (f: FilaPuntuada): number | string =>
    orden === 'puntaje'
      ? -f.puesto
      : orden === 'p_ajustado'
        ? (f.fila.p_adj_universe ?? Infinity)
        : `${f.fila.a.toUpperCase()} / ${f.fila.b.toUpperCase()}`;
  return [...filas].sort((x, y) => {
    const kx = clave(x);
    const ky = clave(y);
    const c =
      typeof kx === 'number' && typeof ky === 'number'
        ? kx === ky
          ? 0
          : kx < ky
            ? -1
            : 1
        : compararTexto(String(kx), String(ky));
    return c !== 0 ? signo * c : x.puesto - y.puesto;
  });
}

// ------------------------------------------------------------ configuración de una fila

type FilaRanking = RankingRow | DiscardedRow;

/** True si la fila está en la familia del universo (las clasificadas siempre lo están). */
export function enFamilia(fila: FilaRanking): boolean {
  return fila.in_family ?? true;
}

/**
 * Familia del universo para `analysis.fdr_family` de una fila (H9, `row_family` del backend):
 * los p sin ajustar de `family_tests`, con los dos del propio par delante (A sobre B, B sobre
 * A) y el resto en el orden canónico. null si la fila está fuera de la familia, si la familia
 * tiene menos de 2 pares (con uno solo, m = 2 es su familia propia) o si falta el hash.
 */
export function familiaDeFila(resultado: RankingResult, fila: FilaRanking): FdrFamily | null {
  if (!enFamilia(fila)) return null;
  const pares = new Map<string, { a_sobre_b?: number; b_sobre_a?: number }>();
  for (const t of resultado.family_tests) {
    const par = pares.get(t.pair_key) ?? {};
    par[t.direction] = t.p_raw;
    pares.set(t.pair_key, par);
  }
  const claves = [...pares.keys()];
  const hash = resultado.config.ranking_hash;
  if (!pares.has(fila.pair_key) || claves.length < 2 || !hash) return null;
  const valores = (k: string): number[] => {
    const p = pares.get(k)!;
    if (p.a_sobre_b === undefined || p.b_sobre_a === undefined) {
      throw new Error(`La familia del ranking no tiene las dos direcciones del par ${k}.`);
    }
    return [p.a_sobre_b, p.b_sobre_a];
  };
  const pvalues = [
    ...valores(fila.pair_key),
    ...claves.filter((k) => k !== fila.pair_key).flatMap(valores),
  ];
  return { ranking_hash: hash, pvalues };
}

/** Metadatos de una serie del ranking (`_meta_for` del backend): proveedor, símbolo e instantánea. */
function metaDe(resultado: RankingResult, ref: SeriesRef): SeriesMeta | null {
  const proveedor = ref.provider.trim().toLowerCase();
  const simbolo = ref.symbol.trim().toUpperCase();
  const instantanea = ref.snapshot_id ?? null;
  return (
    (resultado.config.series_meta ?? []).find(
      (m) =>
        m.asset.provider.trim().toLowerCase() === proveedor &&
        m.asset.symbol.trim().toUpperCase() === simbolo &&
        (m.snapshot_id ?? null) === instantanea,
    ) ?? null
  );
}

/**
 * `RunConfig` completo de una fila (A.4, A.5, H9; la misma regla que `row_run_config(...,
 * with_family=True)` del backend, atada por el fixture `fixtures/ranking.json`): «Analizar este
 * par» y «Crear estudio».
 *
 * - Partes de la fila (`config_parts`): el par con sus instantáneas y el rango del universo, la
 *   división común completa (`frozen_split`) y `selection_record` (solo en las clasificadas).
 * - Lo común del ranking: análisis, estrategia, costes, `threshold_tuning` y los metadatos de
 *   las series.
 * - `analysis.fdr_family` solo si la fila está dentro de la familia (`familiaDeFila`).
 * - `data_origin` es el de la fila e `include_test` es siempre false.
 */
export function configDeFila(resultado: RankingResult, fila: FilaRanking): RunConfig {
  const partes = fila.config_parts;
  const cfg = resultado.config;
  const refs = [partes.pair.a, partes.pair.b, partes.pair.exec_a, partes.pair.exec_b];
  const series = refs
    .filter((r): r is SeriesRef => r !== null && r !== undefined)
    .map((r) => metaDe(resultado, r))
    .filter((m): m is SeriesMeta => m !== null);
  return {
    schema_version: VERSION_ESQUEMA_RUN_CONFIG,
    pair: {
      ...partes.pair,
      exec_a: partes.pair.exec_a ?? null,
      exec_b: partes.pair.exec_b ?? null,
    },
    analysis: { ...cfg.analysis, fdr_family: familiaDeFila(resultado, fila) },
    strategy: cfg.strategy,
    costs: cfg.costs,
    frozen_split: partes.frozen_split,
    seeds: {},
    include_test: false,
    data_origin: fila.synthetic ? 'SINTETICO' : 'HISTORICO',
    series,
    test_history: [],
    code_version: null,
    config_hash: null,
    threshold_tuning: cfg.threshold_tuning ?? null,
    selection_record: partes.selection_record ?? null,
  };
}
