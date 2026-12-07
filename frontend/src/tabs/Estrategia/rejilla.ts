/**
 * Rejilla de umbrales solo con la validación (sección D del diseño de la fase 4; decisiones
 * H20, H28 y H33): funciones puras para editar los valores de la rejilla, contar K, ordenar
 * las celdas en mapas por stop, colorear el Sharpe y separar los avisos del servidor.
 *
 * La celda del «mayor Sharpe de validación en la rejilla» (`highest_index`) la decide el
 * servidor. `mayorSharpeDeValidacion` reproduce su regla (la de `select_highest` del backend)
 * para que, si el cliente recalcula algo (p. ej. los empates que muestra), use exactamente la
 * misma: Sharpe más alto entre las celdas evaluadas con ≥ 10 operaciones cerradas; a igual
 * Sharpe (comparado tal cual, sin redondeo), la menor distancia |Δentrada| + |Δsalida| + |Δstop|
 * a los umbrales actuales, redondeada a 9 decimales; a igual distancia, la primera en el orden
 * de la rejilla.
 */
import type { RunConfigIn, ThresholdCell, ThresholdGridCell, ThresholdGridResult } from '@/api';
import {
  enumerar,
  formatConteo,
  formatEntero,
  formatNumber,
  lecturasAmbiguas,
  parseNumero,
} from '@/lib/format';
import { ESCALA_DIVERGENTE } from '@/lib/plotly';

import {
  ETIQUETA_INSUFICIENTE,
  ETIQUETA_MAYOR,
  PREFIJO_NOTA_SELECCION_RANKING,
  textoSeleccionRanking,
} from './textos';

/** Operaciones cerradas mínimas para que una celda pueda ser el mayor Sharpe (API: `min_trades`). */
export const MIN_OPERACIONES = 10;
/** Decimales de la distancia del desempate (API: `DISTANCE_DECIMALS`). */
export const DECIMALES_DISTANCIA = 9;
/** Límites de la rejilla (API: `ThresholdGridRequest`; K ≤ 8 × 6 × 4 = 192). */
export const MAX_ENTRADAS = 8;
export const MAX_SALIDAS = 6;
export const MAX_STOPS = 4;
export const MAX_COMBINACIONES = MAX_ENTRADAS * MAX_SALIDAS * MAX_STOPS;

const num = (x: number) => formatNumber(x, { decimales: 6, minDecimales: 0 });
const dos = (x: number) => formatNumber(x, 2);

// ------------------------------------------------------------------ valores de la rejilla

/** Valores de la rejilla tal como se envían (stop_values = null: el stop actual). */
export interface ValoresRejillaEdicion {
  entry_values: number[];
  exit_values: number[];
  stop_values: number[] | null;
}

/** Lista de valores → texto editable («1,5; 1,75; 2»). */
export function textoValores(valores: readonly number[] | null | undefined): string {
  return (valores ?? []).map(num).join('; ');
}

/**
 * Lee una lista de valores escrita por el usuario: separados por punto y coma (o saltos de
 * línea), con coma o punto decimal. Vacío → lista vacía. Un valor ilegible o ambiguo
 * («2,250»: ¿miles o decimales?) da un error en español.
 */
export function leerValores(texto: string): { valores: number[] } | { error: string } {
  const piezas = texto
    .split(/[;\n]/)
    .map((p) => p.trim())
    .filter((p) => p !== '');
  const valores: number[] = [];
  for (const pieza of piezas) {
    const ambigua = lecturasAmbiguas(pieza);
    if (ambigua) {
      return {
        error: `«${pieza}» es ambiguo: escribe «${ambigua.textoDecimal}» si es un decimal.`,
      };
    }
    const n = parseNumero(pieza);
    if (n === null) {
      return {
        error: `«${pieza}» no es un número. Usa coma decimal y separa los valores con punto y coma: «1,5; 2».`,
      };
    }
    valores.push(n);
  }
  return { valores };
}

interface ReglaLista {
  nombre: string;
  maximo: number;
  /** Cota inferior; `exclusiva` = el valor debe ser mayor (entrada y stop), si no ≥ (salida). */
  minimo: number;
  exclusiva: boolean;
}

const REGLAS: Record<'entry' | 'exit' | 'stop', ReglaLista> = {
  entry: { nombre: 'Entrada', maximo: MAX_ENTRADAS, minimo: 0, exclusiva: true },
  exit: { nombre: 'Salida', maximo: MAX_SALIDAS, minimo: 0, exclusiva: false },
  stop: { nombre: 'Stop', maximo: MAX_STOPS, minimo: 0, exclusiva: true },
};

/** Error de una lista según las reglas de la API (cantidad, finitos, cota y sin duplicados). */
function errorLista(valores: readonly number[], regla: ReglaLista): string | null {
  if (valores.length < 1 || valores.length > regla.maximo) {
    return `${regla.nombre}: escribe de 1 a ${regla.maximo} valores (hay ${valores.length}).`;
  }
  const fuera = valores.filter(
    (v) => !Number.isFinite(v) || (regla.exclusiva ? v <= regla.minimo : v < regla.minimo),
  );
  if (fuera.length > 0) {
    return `${regla.nombre}: todos los valores deben ser ${regla.exclusiva ? 'mayores que 0' : 'mayores o iguales que 0'} (no vale ${enumerar(fuera.map(num))}).`;
  }
  const repetidos = valores.filter((v, i) => valores.indexOf(v) !== i);
  if (repetidos.length > 0) {
    return `${regla.nombre}: hay valores repetidos (${enumerar([...new Set(repetidos)].map(num))}).`;
  }
  return null;
}

/** Una combinación de la rejilla en su orden (entrada → salida → stop). */
export interface CombinacionRejilla extends ThresholdCell {
  index: number;
  /** salida < entrada < stop (si no, la API la omite y no cuenta en K). */
  coherente: boolean;
}

/**
 * Combinaciones en el orden de la rejilla, como `grid_combinations` del backend: entrada →
 * salida → stop, cada lista en el orden escrito. `stop_values = null` usa el stop actual.
 */
export function combinacionesRejilla(
  v: ValoresRejillaEdicion,
  stopActual: number,
): CombinacionRejilla[] {
  const stops = v.stop_values ?? [stopActual];
  const r: CombinacionRejilla[] = [];
  for (const entry_z of v.entry_values) {
    for (const exit_z of v.exit_values) {
      for (const stop_z of stops) {
        r.push({
          index: r.length,
          entry_z,
          exit_z,
          stop_z,
          coherente: exit_z < entry_z && entry_z < stop_z,
        });
      }
    }
  }
  return r;
}

export interface ValidacionRejilla {
  /** Errores por lista y uno general (ninguna combinación coherente). Vacío si es válida. */
  errores: Partial<Record<'entry' | 'exit' | 'stop' | 'general', string>>;
  /** Combinaciones de la rejilla (evaluadas u omitidas). */
  kTotal: number;
  /** K: combinaciones que cumplen salida < entrada < stop (las que se simulan). */
  kCoherentes: number;
}

/**
 * Valida una rejilla con las reglas de la API antes de enviarla (REJILLA_INVALIDA): de 1 a 8
 * entradas > 0, de 1 a 6 salidas ≥ 0, de 1 a 4 stops > 0 (o el stop actual), finitos y sin
 * repetir, y al menos una combinación con salida < entrada < stop. Cuenta K.
 */
export function validarRejilla(v: ValoresRejillaEdicion, stopActual: number): ValidacionRejilla {
  const errores: ValidacionRejilla['errores'] = {};
  const e = errorLista(v.entry_values, REGLAS.entry);
  if (e) errores.entry = e;
  const x = errorLista(v.exit_values, REGLAS.exit);
  if (x) errores.exit = x;
  if (v.stop_values !== null) {
    const s = errorLista(v.stop_values, REGLAS.stop);
    if (s) errores.stop = s;
  }
  const combos = combinacionesRejilla(v, stopActual);
  const kCoherentes = combos.filter((c) => c.coherente).length;
  if (Object.keys(errores).length === 0 && kCoherentes === 0) {
    errores.general =
      'Ninguna combinación cumple salida < entrada < stop: no habría nada que simular. Añade entradas mayores que alguna salida y menores que algún stop.';
  }
  return { errores, kTotal: combos.length, kCoherentes };
}

// --------------------------------------------------------------------- desempate y K

/**
 * Distancia del desempate a los umbrales actuales: |Δentrada| + |Δsalida| + |Δstop|,
 * redondeada a 9 decimales como en el servidor (así |1,7 − 2| y |2,3 − 2| empatan aunque la
 * coma flotante dé 0,30000000000000004 y 0,2999999999999998).
 */
export function distanciaDesempate(celda: ThresholdCell, actual: ThresholdCell): number {
  const d =
    Math.abs(celda.entry_z - actual.entry_z) +
    Math.abs(celda.exit_z - actual.exit_z) +
    Math.abs(celda.stop_z - actual.stop_z);
  const f = 10 ** DECIMALES_DISTANCIA;
  return Math.round(d * f) / f;
}

/** True si la celda puede ser el mayor Sharpe: evaluada, ≥ 10 operaciones y Sharpe finito. */
export function celdaElegible(c: ThresholdGridCell, minOperaciones = MIN_OPERACIONES): boolean {
  return (
    (c.omitted_code ?? null) === null &&
    typeof c.n_trades === 'number' &&
    c.n_trades >= minOperaciones &&
    typeof c.sharpe === 'number' &&
    Number.isFinite(c.sharpe)
  );
}

/**
 * Índice de la celda del mayor Sharpe de validación, con la regla del servidor (ver el
 * comentario del módulo). null si ninguna celda llega a `minOperaciones`.
 */
export function mayorSharpeDeValidacion(
  celdas: readonly ThresholdGridCell[],
  actual: ThresholdCell,
  minOperaciones = MIN_OPERACIONES,
): number | null {
  let elegida: { c: ThresholdGridCell; d: number } | null = null;
  for (const c of celdas) {
    if (!celdaElegible(c, minOperaciones)) continue;
    const d = distanciaDesempate(c, actual);
    if (elegida === null) {
      elegida = { c, d };
      continue;
    }
    const s = c.sharpe as number;
    const sm = elegida.c.sharpe as number;
    if (s > sm || (s === sm && (d < elegida.d || (d === elegida.d && c.index < elegida.c.index)))) {
      elegida = { c, d };
    }
  }
  return elegida ? elegida.c.index : null;
}

/**
 * Celdas elegibles que empatan en Sharpe (exactamente) con la del mayor valor que eligió el
 * servidor, sin incluirla: el desempate las descartó por la distancia o por el orden.
 */
export function empatesDelMayor(r: ThresholdGridResult): ThresholdGridCell[] {
  const celdas = r.cells ?? [];
  const mayor = celdas.find((c) => c.index === r.highest_index);
  if (!mayor || typeof mayor.sharpe !== 'number') return [];
  return celdas.filter(
    (c) => c.index !== mayor.index && celdaElegible(c, r.min_trades) && c.sharpe === mayor.sharpe,
  );
}

// ------------------------------------------------------------------------ mapas

/** Un mapa de la rejilla para un valor del stop: filas = entradas, columnas = salidas. */
export interface MapaStop {
  stop: number;
  entradas: number[];
  salidas: number[];
  /** celdas[fila][columna]; null si la combinación no llegó en la respuesta. */
  celdas: (ThresholdGridCell | null)[][];
}

/** Las celdas de la respuesta organizadas en un mapa por cada valor del stop. */
export function mapasPorStop(r: ThresholdGridResult): MapaStop[] {
  const entradas = r.grid.entry_values ?? [];
  const salidas = r.grid.exit_values ?? [];
  const stops = r.grid.stop_values ?? [r.current.stop_z];
  const porValores = new Map<string, ThresholdGridCell>();
  for (const c of r.cells ?? []) porValores.set(`${c.entry_z}|${c.exit_z}|${c.stop_z}`, c);
  return stops.map((stop) => ({
    stop,
    entradas,
    salidas,
    celdas: entradas.map((e) => salidas.map((x) => porValores.get(`${e}|${x}|${stop}`) ?? null)),
  }));
}

/** Escala simétrica del color: el mayor |Sharpe| de las celdas evaluadas (al menos 0,5). */
export function escalaSharpe(celdas: readonly ThresholdGridCell[]): number {
  let m = 0;
  for (const c of celdas) {
    if (typeof c.sharpe === 'number' && Number.isFinite(c.sharpe))
      m = Math.max(m, Math.abs(c.sharpe));
  }
  return Math.max(m, 0.5);
}

function hexARgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => Number.parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

function rgbAHex(rgb: readonly number[]): string {
  return `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
}

/** Luminancia relativa (WCAG) de un color «#rrggbb». */
function luminancia(hex: string): number {
  const [r, g, b] = hexARgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contraste WCAG entre dos luminancias. */
function contraste(l1: number, l2: number): number {
  const [a, b] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (a + 0.05) / (b + 0.05);
}

/** Color de la tinta del laboratorio (`--color-tinta`). */
const TINTA = '#1f2937';
/** Fondo de la pastilla (`--color-superficie`). */
const SUPERFICIE = '#ffffff';

/** Contraste mínimo del texto de una celda (WCAG AA, texto normal). */
export const CONTRASTE_MINIMO = 4.5;

/** Opacidad de las rayas de la trama (muestra insuficiente): la tinta al 22 %. */
export const TRAMA_ALFA = 0.22;

/** Trama de las celdas con muestra insuficiente (no depende del color). */
export const TRAMA_CSS = `repeating-linear-gradient(135deg, rgba(${hexARgb(TINTA).join(', ')}, ${TRAMA_ALFA}) 0 2px, transparent 2px 7px)`;

/** Color que se ve donde cae una raya de la trama sobre el fondo de la celda. */
export function fondoConTrama(fondo: string): string {
  const a = hexARgb(fondo);
  const b = hexARgb(TINTA);
  return rgbAHex(a.map((v, k) => v * (1 - TRAMA_ALFA) + (b[k] ?? v) * TRAMA_ALFA));
}

/**
 * Contraste del texto (blanco o la tinta) con el fondo efectivo de la celda: su color y, con
 * trama, también las rayas (más oscuras), que el texto pisa. Devuelve el peor de los dos.
 */
export function contrasteTexto(fondo: string, textoClaro: boolean, trama: boolean): number {
  const texto = textoClaro ? 1 : luminancia(TINTA);
  const fondos = trama ? [fondo, fondoConTrama(fondo)] : [fondo];
  return Math.min(...fondos.map((f) => contraste(texto, luminancia(f))));
}

/** Contraste de la tinta sobre la pastilla. */
export const CONTRASTE_PASTILLA = contraste(luminancia(TINTA), luminancia(SUPERFICIE));

/** Color de una celda del mapa y cómo se escribe su texto. */
export interface ColorCelda {
  /** Color de fondo (escala divergente común). */
  fondo: string;
  /** Texto en blanco (si no, en la tinta). */
  textoClaro: boolean;
  /**
   * El texto va sobre una pastilla sólida (superficie y tinta): ni el blanco ni la tinta
   * llegan a 4,5:1 con este fondo (los tonos intermedios de la escala, y más con la trama).
   */
  pastilla: boolean;
}

/**
 * Color de fondo de una celda según su Sharpe, con la escala divergente común (G27) centrada
 * en 0 (rojo negativo, gris neutro, azul positivo), y cómo escribir su texto con contraste de
 * al menos 4,5:1 contra el fondo EFECTIVO (con la trama de la muestra insuficiente si la
 * lleva): en blanco o en la tinta, el que dé más contraste, o sobre una pastilla sólida si
 * ninguno llega. El color nunca va solo: la celda escribe además su valor.
 */
export function colorSharpe(sharpe: number, escala: number, trama = false): ColorCelda {
  const t = Math.min(1, Math.max(0, (sharpe / (escala || 1) + 1) / 2));
  let i = 1;
  while (i < ESCALA_DIVERGENTE.length - 1 && (ESCALA_DIVERGENTE[i]?.[0] ?? 1) < t) i += 1;
  const [t0, c0] = ESCALA_DIVERGENTE[i - 1] ?? [0, '#efefef'];
  const [t1, c1] = ESCALA_DIVERGENTE[i] ?? [1, '#efefef'];
  const f = t1 === t0 ? 0 : (t - t0) / (t1 - t0);
  const a = hexARgb(c0);
  const b = hexARgb(c1);
  const fondo = rgbAHex(a.map((v, k) => v + ((b[k] ?? v) - v) * f));
  const claro = contrasteTexto(fondo, true, trama);
  const oscuro = contrasteTexto(fondo, false, trama);
  // Margen de 0,05 por el redondeo a 8 bits de la mezcla con la trama (aquí y en el navegador).
  const pastilla = Math.max(claro, oscuro) < CONTRASTE_MINIMO + 0.05;
  return { fondo, textoClaro: !pastilla && claro > oscuro, pastilla };
}

// ------------------------------------------------- cota de la rejilla con β recalibrado

/**
 * Recalibraciones de β que admite como mucho la rejilla (petición síncrona): la API rechaza
 * más con CONFIGURACION_ESTRATEGIA_INVALIDA y `details.every_minimo` (decisión H54).
 */
export const MAX_RECALIBRACIONES_REJILLA = 1000;

/** Recalibraciones de β en una validación de `n` observaciones, una cada `every`: ⌈n / every⌉. */
export function recalibracionesRejilla(nValidacion: number, every: number): number {
  return nValidacion <= 0 || every <= 0 ? 0 : Math.ceil(nValidacion / every);
}

/** Menor «Recalibrar cada» con el que la validación cabe en la cota (como el servidor). */
export function everyMinimoRejilla(nValidacion: number): number {
  return Math.max(1, Math.ceil(nValidacion / MAX_RECALIBRACIONES_REJILLA));
}

/** Aviso, ANTES de enviar la rejilla, de que su recalibración de β pasa de la cota. */
export interface AvisoRecalibracionRejilla {
  recalibraciones: number;
  everyMinimo: number;
  /** True si el «every» mínimo cabe en la ventana actual (every ≤ ventana). */
  cabeEnVentana: boolean;
  texto: string;
}

/**
 * Null si no hay recalibración, si no se conoce la validación o si cabe en la cota. La
 * validación es la de la división congelada o la del último análisis del par (que se borra si
 * cambia la división); la cota la aplica siempre el servidor, y su respuesta manda.
 */
export function avisoRecalibracionRejilla(
  recal: { window: number; every: number } | null | undefined,
  nValidacion: number | null | undefined,
): AvisoRecalibracionRejilla | null {
  if (!recal || !nValidacion || nValidacion <= 0) return null;
  const n = recalibracionesRejilla(nValidacion, recal.every);
  if (n <= MAX_RECALIBRACIONES_REJILLA) return null;
  const everyMinimo = everyMinimoRejilla(nValidacion);
  const cabeEnVentana = everyMinimo <= recal.window;
  return {
    recalibraciones: n,
    everyMinimo,
    cabeEnVentana,
    texto: `Con β recalibrado cada ${formatEntero(recal.every)} ${recal.every === 1 ? 'observación' : 'observaciones'}, la rejilla volvería a estimar β unas ${formatEntero(n)} veces en la validación (${formatEntero(nValidacion)} observaciones), y como es un cálculo síncrono admite como mucho ${formatEntero(MAX_RECALIBRACIONES_REJILLA)}: el servidor la rechazará. Recalibra cada ${formatEntero(everyMinimo)} observaciones o más («Recalibrar cada», en «β fijo o recalibrado»)${cabeEnVentana ? '' : ' y alarga la ventana de estimación'}, o calcula la rejilla con β fijo. El backtest del par sí admite esta recalibración.`,
  };
}

/** `details.every_minimo` de un 400 CONFIGURACION_ESTRATEGIA_INVALIDA de la rejilla, o null. */
export function everyMinimoDelError(details: Readonly<Record<string, unknown>>): number | null {
  const v = details['every_minimo'];
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 ? v : null;
}

// ----------------------------------------------------------------------- textos y avisos

/** «entrada ±2, salida ±0,5, stop ±3,5». */
export function textoUmbrales(c: ThresholdCell): string {
  return `entrada ±${num(c.entry_z)}, salida ±${num(c.exit_z)}, stop ±${num(c.stop_z)}`;
}

/** Texto accesible de una celda: umbrales, Sharpe, operaciones y marcas. */
/** Texto de una celda evaluada sin Sharpe: «—» queda para las combinaciones omitidas. */
export const SIN_OPERACIONES = 'sin op.';

/** «sin op.» si la celda evaluada no operó; «sin Sharpe» si operó pero no hay Sharpe. */
export function textoSinSharpe(c: Pick<ThresholdGridCell, 'n_trades'>): string {
  return (c.n_trades ?? 0) === 0 ? SIN_OPERACIONES : 'sin Sharpe';
}

export function descripcionCelda(
  c: ThresholdGridCell,
  marcas: { mayor: boolean; actual: boolean },
): string {
  const conSharpe = typeof c.sharpe === 'number' && Number.isFinite(c.sharpe);
  const partes = [
    `Entrada ±${num(c.entry_z)}, salida ±${num(c.exit_z)}, stop ±${num(c.stop_z)}`,
    conSharpe
      ? `Sharpe de validación ${formatNumber(c.sharpe ?? null, 2)}`
      : (c.n_trades ?? 0) === 0
        ? 'sin Sharpe de validación: no operó'
        : 'sin Sharpe de validación',
    `${formatEntero(c.n_trades ?? 0)} operaciones cerradas`,
  ];
  if (c.insufficient_sample) partes.push(`muestra insuficiente (${ETIQUETA_INSUFICIENTE})`);
  if (marcas.mayor) partes.push(ETIQUETA_MAYOR);
  if (marcas.actual) partes.push('umbrales actuales');
  return partes.join('; ');
}

/** Cifras del aviso de selección de ESTA rejilla (K, error estándar, años y máximo por azar). */
export interface CifrasSeleccion {
  k: number;
  se: number;
  anos: number;
  emaxK: number;
  nulo: number;
}

export function cifrasSeleccion(r: ThresholdGridResult): CifrasSeleccion | null {
  const { k_evaluated: k, sharpe_se: se, validation_years: anos } = r;
  const emaxK = r.expected_max_k;
  const nulo = r.expected_max_null;
  if (k < 1 || se == null || anos == null || emaxK == null || nulo == null) return null;
  return { k, se, anos, emaxK, nulo };
}

/** Las cifras con las mismas palabras que la nota del servidor («En esta rejilla: …»). */
export function textoCifras(c: CifrasSeleccion): string {
  return (
    `En esta rejilla: K = ${formatConteo(c.k, 'combinación evaluada', 'combinaciones evaluadas')} y un error estándar del ` +
    `Sharpe de ${dos(c.se)} (${formatNumber(c.anos, 1)} años de validación); el máximo esperado ` +
    `por azar, si las combinaciones fueran independientes, es ≈ ${dos(c.emaxK)} × ${dos(c.se)} ≈ ` +
    `${formatNumber(c.nulo, 1)}.`
  );
}

/**
 * Aviso de selección por el ranking sumado al de K (H28): SOLO si la configuración evaluada
 * trae `selection_record` (el par se eligió en un ranking mirando su validación). Con solo
 * `fdr_family` no hay aviso de selección (su validación no se usó para elegirlo). Se usa la
 * nota del servidor; si no llegara, el mismo texto con el N del registro.
 */
export function notaSeleccionRanking(r: ThresholdGridResult): string | null {
  const registro = r.config.selection_record;
  if (!registro) return null;
  return (
    (r.notes ?? []).find((n) => n.startsWith(PREFIJO_NOTA_SELECCION_RANKING)) ??
    textoSeleccionRanking(registro.n_pairs)
  );
}

/** Avisos de la respuesta separados para mostrarlos juntos donde corresponde. */
export interface AvisosRejilla {
  /** Selección múltiple: el texto fijo de D.2 y las cifras de esta rejilla. */
  seleccion: string[];
  /** Selección por el ranking (H28), o null. Va junto al aviso de K. */
  ranking: string | null;
  /** El resto de las notas del servidor, en su orden. */
  otras: string[];
}

export function separarAvisos(r: ThresholdGridResult): AvisosRejilla {
  const notas = r.notes ?? [];
  const fijo = r.selection_bias_note ?? null;
  const cifras = cifrasSeleccion(r);
  const notaCifras = notas.find((n) => n.startsWith('En esta rejilla:'));
  const seleccion = [
    ...(fijo ? [fijo] : []),
    ...(notaCifras ? [notaCifras] : cifras ? [textoCifras(cifras)] : []),
  ];
  const ranking = notaSeleccionRanking(r);
  const usadas = new Set([...seleccion, ...(ranking ? [ranking] : [])]);
  return { seleccion, ranking, otras: notas.filter((n) => !usadas.has(n)) };
}

/**
 * Clave de la configuración con la que se calculó una rejilla, sin lo que la propia rejilla
 * cambia (entrada, salida y stop, y la procedencia `threshold_tuning`). Si cambia cualquier
 * otra cosa (par, datos, análisis, costes u otros parámetros de la estrategia), la rejilla ya
 * no corresponde a la configuración actual y no se puede usar.
 */
export function claveConfigRejilla(config: RunConfigIn): string {
  const { threshold_tuning: _registro, strategy, ...resto } = config;
  const { entry_z: _e, exit_z: _x, stop_z: _s, ...estrategia } = strategy ?? {};
  return JSON.stringify({ ...resto, strategy: estrategia });
}
