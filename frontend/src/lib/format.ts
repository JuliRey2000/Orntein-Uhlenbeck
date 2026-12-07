/**
 * Formato de números, fechas y unidades en español (decisión I6).
 *
 * - Separador de miles «.» SIEMPRE (también con 4 cifras: 4.214) y decimal «,».
 *   `Intl.NumberFormat('es-ES')` no agrupa los números de 4 cifras (4214), así que
 *   se formatea con las reglas de 'en-US' (que siempre agrupa) y se intercambian
 *   los separadores: el resultado no depende del motor ni de su versión de ICU.
 * - Fechas ISO (AAAA-MM-DD) en tablas.
 * - null, undefined, NaN e ±Infinity se muestran como «—».
 */

/** Texto para un valor ausente o no finito. */
export const SIN_DATO = '—';

/** True si `x` es un número finito. */
export function esNumero(x: unknown): x is number {
  return typeof x === 'number' && Number.isFinite(x);
}

const formateadores = new Map<string, Intl.NumberFormat>();

function formateador(min: number, max: number): Intl.NumberFormat {
  const clave = `${min}:${max}`;
  let f = formateadores.get(clave);
  if (!f) {
    f = new Intl.NumberFormat('en-US', {
      minimumFractionDigits: min,
      maximumFractionDigits: max,
      useGrouping: true,
    });
    formateadores.set(clave, f);
  }
  return f;
}

function aEspanol(texto: string): string {
  return texto.replace(/[.,]/g, (c) => (c === ',' ? '.' : ','));
}

export interface OpcionesNumero {
  /**
   * Decimales. Con un número, decimales FIJOS (0,50). Sin indicar: hasta 2 decimales,
   * sin ceros finales (0,5 · 10.000 · 4.214 · 0,05).
   */
  decimales?: number;
  /** Mínimo de decimales cuando se quieren recortar ceros finales (p. ej. 0 con decimales 4). */
  minDecimales?: number;
  /** Antepone «+» a los positivos (útil para PnL y variaciones). */
  signo?: boolean;
}

/**
 * Número con formato español y agrupación forzada.
 *
 *   formatNumber(10000)        → "10.000"
 *   formatNumber(4214)         → "4.214"
 *   formatNumber(0.05)         → "0,05"
 *   formatNumber(1234.5, 2)    → "1.234,50"
 *   formatNumber(-0.004, 2)    → "0,00"  (sin «-0»)
 *   formatNumber(12.3, { signo: true }) → "+12,3"
 */
export function formatNumber(
  x: number | null | undefined,
  opciones: OpcionesNumero | number = {},
): string {
  if (!esNumero(x)) return SIN_DATO;
  const o: OpcionesNumero = typeof opciones === 'number' ? { decimales: opciones } : opciones;
  const max = Math.max(0, Math.min(20, o.decimales ?? 2));
  const min = Math.max(0, Math.min(max, o.minDecimales ?? (o.decimales === undefined ? 0 : max)));
  let texto = aEspanol(formateador(min, max).format(x));
  // Un negativo que redondea a cero no lleva signo («-0,00» → «0,00»).
  if (/^-0(,0+)?$/.test(texto)) texto = texto.slice(1);
  if (o.signo && x > 0 && !/^0(,0+)?$/.test(texto)) texto = `+${texto}`;
  return texto;
}

/** Entero con agrupación: 4214 → "4.214". */
export function formatEntero(x: number | null | undefined): string {
  return formatNumber(x, 0);
}

/**
 * Recuento con la palabra que concuerda: formatConteo(1, 'par', 'pares') → "1 par";
 * formatConteo(1500, 'observación', 'observaciones') → "1.500 observaciones".
 */
export function formatConteo(n: number, singular: string, plural: string): string {
  return `${formatEntero(n)} ${n === 1 ? singular : plural}`;
}

/**
 * Valor con unas `cifras` cifras significativas, sin ceros finales: 1,0035 · 0,09741 ·
 * 0,00005233 · 12.345,6789. Para coeficientes y parámetros de escalas muy distintas
 * (λ, μ, σ, β, p-values…). Con |x| ≥ 1 se muestran `cifras` decimales como máximo.
 */
export function formatSignificativo(x: number | null | undefined, cifras = 4): string {
  if (!esNumero(x)) return SIN_DATO;
  const abs = Math.abs(x);
  if (abs === 0) return '0';
  const decimales =
    abs >= 1 ? cifras : Math.min(12, Math.max(cifras, Math.ceil(-Math.log10(abs)) + cifras - 1));
  return formatNumber(x, { decimales, minDecimales: 0 });
}

/** Decimales fijos: formatDecimal(0.5, 3) → "0,500". */
export function formatDecimal(x: number | null | undefined, decimales = 2): string {
  return formatNumber(x, decimales);
}

/**
 * Fracción como porcentaje con espacio antes de «%» (norma del español):
 * formatPorcentaje(0.123) → "12,3 %"; formatPorcentaje(-0.05, 2) → "-5,00 %".
 */
export function formatPorcentaje(
  fraccion: number | null | undefined,
  decimales = 1,
  opciones: { signo?: boolean } = {},
): string {
  if (!esNumero(fraccion)) return SIN_DATO;
  return `${formatNumber(fraccion * 100, { decimales, signo: opciones.signo })} %`;
}

/**
 * p-value: «< 0,001» si es menor que 0,001; si no, 4 decimales (como el backend).
 * Con `cota` (KPSS fuera de tabla) se antepone «<» o «>».
 */
export function formatPValue(
  p: number | null | undefined,
  cota: 'exacto' | 'menor_que' | 'mayor_que' = 'exacto',
): string {
  if (!esNumero(p)) return SIN_DATO;
  if (cota === 'menor_que') return `< ${formatNumber(p, 4)}`;
  if (cota === 'mayor_que') return `> ${formatNumber(p, 4)}`;
  if (p < 0.001) return '< 0,001';
  return formatNumber(p, 4);
}

/** Puntos básicos: formatPb(5) → "5 pb"; formatPb(2.5) → "2,5 pb". */
export function formatPb(bps: number | null | undefined): string {
  if (!esNumero(bps)) return SIN_DATO;
  return `${formatNumber(bps, { decimales: 2, minDecimales: 0 })} pb`;
}

/**
 * Importe con el código de moneda detrás: formatMoneda(10000) → "10.000,00 USD".
 * Con `moneda` null se omite el código. `signo` antepone «+» (PnL).
 */
export function formatMoneda(
  x: number | null | undefined,
  moneda: string | null = 'USD',
  opciones: { decimales?: number; signo?: boolean } = {},
): string {
  if (!esNumero(x)) return SIN_DATO;
  const n = formatNumber(x, { decimales: opciones.decimales ?? 2, signo: opciones.signo });
  return moneda ? `${n} ${moneda}` : n;
}

/** Multiplicador de apalancamiento o exposición: formatMultiplicador(1.5) → "1,50×". */
export function formatMultiplicador(x: number | null | undefined, decimales = 2): string {
  if (!esNumero(x)) return SIN_DATO;
  return `${formatNumber(x, decimales)}×`;
}

/** z-score con 2 decimales y signo explícito en positivos: "+2,05", "-1,30". */
export function formatZ(z: number | null | undefined): string {
  return formatNumber(z, { decimales: 2, signo: true });
}

const RE_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Fecha ISO AAAA-MM-DD. Acepta una fecha («2020-01-02») o una fecha y hora ISO
 * (se toma el día en UTC). Valor vacío o inválido → «—».
 */
export function formatFecha(iso: string | null | undefined): string {
  if (!iso) return SIN_DATO;
  if (RE_FECHA.test(iso)) return iso;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return SIN_DATO;
  return d.toISOString().slice(0, 10);
}

/** Fecha y hora en UTC: "2026-10-10 11:30 UTC" (la API guarda las horas en UTC). */
export function formatFechaHora(iso: string | null | undefined): string {
  if (!iso) return SIN_DATO;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return SIN_DATO;
  const t = d.toISOString();
  return `${t.slice(0, 10)} ${t.slice(11, 16)} UTC`;
}

/** Rango de fechas: "2010-01-04 a 2026-10-09". */
export function formatRangoFechas(
  inicio: string | null | undefined,
  fin: string | null | undefined,
): string {
  if (!inicio && !fin) return SIN_DATO;
  return `${formatFecha(inicio)} a ${formatFecha(fin)}`;
}

/** "4.214 observaciones" · "1 observación". */
export function formatObservaciones(n: number | null | undefined): string {
  if (!esNumero(n)) return SIN_DATO;
  return `${formatEntero(n)} ${n === 1 ? 'observación' : 'observaciones'}`;
}

/** Cobertura de una serie (sección 2.2): "2010-01-04 a 2026-10-09, 4.214 observaciones". */
export function formatCobertura(meta: {
  coverage_start?: string | null;
  coverage_end?: string | null;
  n_obs?: number;
}): string {
  if (!meta.coverage_start && !meta.coverage_end) return SIN_DATO;
  return `${formatRangoFechas(meta.coverage_start, meta.coverage_end)}, ${formatObservaciones(meta.n_obs ?? 0)}`;
}

/**
 * Plural de una unidad de tiempo de la API: «día de negociación» → «días de negociación»,
 * «día» → «días». Otras unidades: se añade «s» a la primera palabra si no la tiene.
 */
export function pluralizarUnidad(unidad: string, n: number): string {
  if (n === 1 || n === -1) return unidad;
  const [primera = '', ...resto] = unidad.split(' ');
  const plural = primera.endsWith('s') ? primera : `${primera}s`;
  return [plural, ...resto].join(' ');
}

/**
 * Duración en días (de negociación por defecto): formatDias(7.1157) → "7,1 días de negociación";
 * formatDias(1) → "1 día de negociación"; formatDias(3, { unidad: 'día' }) → "3 días".
 */
export function formatDias(
  n: number | null | undefined,
  opciones: { unidad?: string; decimales?: number } = {},
): string {
  if (!esNumero(n)) return SIN_DATO;
  const unidad = opciones.unidad ?? 'día de negociación';
  const decimales = opciones.decimales ?? 1;
  const texto = formatNumber(n, { decimales, minDecimales: 0 });
  const redondeado = Number(texto.replace(/\./g, '').replace(',', '.'));
  return `${texto} ${pluralizarUnidad(unidad, redondeado)}`;
}

/** Texto normalizado para leer un número: sin espacios y con el guion ASCII como signo. */
function normalizarNumero(texto: string): string {
  return texto
    .trim()
    .replace(/[\s\u00a0\u202f]/g, '')
    .replace(/[\u2212\u2013]/g, '-');
}

/**
 * true si el texto es un número con UNA coma seguida de exactamente tres cifras y una parte
 * entera de 1 a 3 cifras que no empieza por 0 («10,000», «1,500», «-2,500»): en español es un
 * decimal (10,000 = 10), pero en México, Centroamérica y en inglés es un separador de miles
 * (10,000 = 10.000). `parseNumero` no lo adivina: lo rechaza y `CampoNumero` pide aclararlo
 * (decisión G94).
 */
export function esNumeroAmbiguo(texto: string | null | undefined): boolean {
  if (texto == null) return false;
  return /^[-+]?[1-9]\d{0,2},\d{3}$/.test(normalizarNumero(texto));
}

/** Las dos lecturas de un número ambiguo y cómo escribir cada una sin ambigüedad. */
export interface LecturasAmbiguas {
  /** Con la coma como separador de miles: «2,125» → 2125. */
  miles: number;
  /** Con la coma decimal: «2,125» → 2.125. */
  decimal: number;
  /** La lectura de miles escrita sin ambigüedad: «2.125». */
  textoMiles: string;
  /** La lectura decimal escrita sin ambigüedad: «2,1250» · «10,0» · «1,5». */
  textoDecimal: string;
}

/**
 * Las dos lecturas de un texto ambiguo (`esNumeroAmbiguo`), o null si no lo es. Las formas
 * sugeridas nunca son ambiguas: los miles con punto («10.000») y el decimal con otro número
 * de cifras («10,0», «1,5», «2,1250»). `CampoNumero` solo pide aclararlo si las dos lecturas
 * caben en el campo (decisión G108).
 */
export function lecturasAmbiguas(texto: string | null | undefined): LecturasAmbiguas | null {
  if (texto == null || !esNumeroAmbiguo(texto)) return null;
  const s = normalizarNumero(texto);
  const signo = s.startsWith('-') ? '-' : '';
  const [entera = '', fraccion = ''] = s.replace(/^[-+]/, '').split(',');
  const sinCeros = fraccion.replace(/0+$/, '');
  const decimales = sinCeros === '' ? '0' : sinCeros.length < 3 ? sinCeros : `${sinCeros}0`;
  return {
    miles: Number(`${signo}${entera}${fraccion}`),
    decimal: Number(`${signo}${entera}.${fraccion}`),
    textoMiles: `${signo}${entera}.${fraccion}`,
    textoDecimal: `${signo}${entera},${decimales}`,
  };
}

/**
 * Lee un número escrito por el usuario. Acepta coma o punto decimal y puntos de miles:
 * "0,05" → 0.05 · "0.05" → 0.05 · "0.005" → 0.005 · "10.000" → 10000 · "1.500" → 1500 (como en
 * español: para 1,5 escribe «1,5») · "10.000,5" → 10000.5 · "1e-3" → 0.001.
 * Devuelve null si el texto está vacío, no es un número finito o es AMBIGUO («10,000»: ¿diez
 * o diez mil?; ver `esNumeroAmbiguo`), para no tomar en silencio un valor mil veces menor.
 */
export function parseNumero(texto: string | null | undefined): number | null {
  if (texto == null) return null;
  let s = normalizarNumero(texto);
  if (s === '' || esNumeroAmbiguo(s)) return null;
  const tieneComa = s.includes(',');
  const tienePunto = s.includes('.');
  if (tieneComa && tienePunto) {
    // El último separador es el decimal.
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (tieneComa) {
    if ((s.match(/,/g) ?? []).length > 1) return null;
    s = s.replace(',', '.');
  } else if (tienePunto && /^[-+]?[1-9]\d{0,2}(\.\d{3})+$/.test(s)) {
    // Solo puntos con grupos de 3 cifras: separador de miles (10.000 · 1.500). «0.005» no
    // es un número con miles (empieza por 0): es decimal.
    s = s.replace(/\./g, '');
  }
  if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Enumeración en español: «A», «A y B», «A, B y C» (comas y una sola «y»). */
export function enumerar(partes: readonly string[]): string {
  if (partes.length <= 1) return partes.join('');
  return `${partes.slice(0, -1).join(', ')} y ${partes.at(-1)}`;
}
