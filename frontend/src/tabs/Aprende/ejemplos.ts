/**
 * Cálculos de los ejemplos numéricos de «9. Aprende» (los mismos de docs/MATEMATICAS.md).
 * Se calculan aquí, en vez de escribirlos a mano, para que texto y números no se separen;
 * las pruebas (ejemplos.test.ts) verifican cada valor contra el documento.
 */

export const LN2 = Math.LN2;

// ------------------------------------------------------------------ 1. rendimientos

/** Rendimientos logarítmicos ln(P_t / P_{t−1}). */
export function rendimientosLog(precios: readonly number[]): number[] {
  return precios.slice(1).map((p, i) => Math.log(p / (precios[i] ?? p)));
}

/** Rendimientos simples P_t / P_{t−1} − 1. */
export function rendimientosSimples(precios: readonly number[]): number[] {
  return precios.slice(1).map((p, i) => p / (precios[i] ?? p) - 1);
}

// ------------------------------------------------ 2. correlación sin cointegración

/** Desviación diaria del spread ln A − ln B de dos paseos con volatilidades v y correlación ρ. */
export function desviacionDiariaSpread(vol: number, rho: number): number {
  return Math.sqrt(vol * vol + vol * vol - 2 * rho * vol * vol);
}

/** Desviación acumulada tras t días de un paseo aleatorio con desviación diaria d. */
export function desviacionAcumulada(d: number, dias: number): number {
  return d * Math.sqrt(dias);
}

/**
 * Correlación de rendimientos en el escenario «cointegrado con correlación baja»:
 * r_A = β·r_B + ΔX, con B paseo de volatilidad v y X un OU (λ, σ).
 */
export function correlacionCointegradoBaja(volB: number, lam: number, sigma: number, beta = 1) {
  const varEq = (sigma * sigma) / (2 * lam);
  const varDeltaX = 2 * varEq * (1 - Math.exp(-lam));
  const corr = (beta * volB) / Math.sqrt(beta * beta * volB * volB + varDeltaX);
  return {
    sigmaEq: Math.sqrt(varEq),
    desvDeltaX: Math.sqrt(varDeltaX),
    corr,
    vidaMedia: LN2 / lam,
  };
}

// -------------------------------------------------------- 5. Benjamini–Hochberg

export interface FilaBH {
  /** Posición en el orden ascendente (1..m). */
  k: number;
  /** Índice en la lista original. */
  original: number;
  p: number;
  /** Umbral q·k/m. */
  umbral: number;
  /** m·p_(k)/k (antes del mínimo hacia la derecha). */
  escalado: number;
  /** p ajustado: min_{j ≥ k} min(1, m·p_(j)/j). */
  ajustado: number;
  rechaza: boolean;
}

/** Procedimiento de Benjamini–Hochberg con p-values ajustados (filas en orden ascendente). */
export function benjaminiHochberg(pvalues: readonly number[], q = 0.05): FilaBH[] {
  const m = pvalues.length;
  const orden = pvalues.map((p, i) => ({ p, i })).sort((x, y) => x.p - y.p || x.i - y.i);
  const filas = orden.map(({ p, i }, idx) => {
    const k = idx + 1;
    return {
      k,
      original: i,
      p,
      umbral: (q * k) / m,
      escalado: (m * p) / k,
      ajustado: 1,
      rechaza: false,
    };
  });
  let minimo = 1;
  for (let idx = filas.length - 1; idx >= 0; idx -= 1) {
    const f = filas[idx]!;
    minimo = Math.min(minimo, Math.min(1, f.escalado));
    f.ajustado = minimo;
  }
  for (const f of filas) f.rechaza = f.ajustado <= q;
  return filas;
}

/** Descubrimientos sin corrección, con BH y con Bonferroni. */
export function comparacionCorrecciones(pvalues: readonly number[], q = 0.05) {
  const m = pvalues.length;
  return {
    sinCorreccion: pvalues.filter((p) => p <= q).length,
    bh: benjaminiHochberg(pvalues, q).filter((f) => f.rechaza).length,
    bonferroni: pvalues.filter((p) => p <= q / m).length,
    umbralBonferroni: q / m,
  };
}

/** Ejemplo de la sección 5.3 (5 pares × 2 direcciones). */
export const P_EJEMPLO_BH = [0.001, 0.004, 0.012, 0.03, 0.045, 0.09, 0.2, 0.35, 0.6, 0.85] as const;

/** Falsos positivos esperados con m pruebas sin relación y umbral q. */
export function falsosPositivosEsperados(m: number, q = 0.05): number {
  return m * q;
}

/** Pares y direcciones de un universo de n activos. */
export function paresUniverso(n: number) {
  const pares = (n * (n - 1)) / 2;
  return { pares, direcciones: 2 * pares };
}

/**
 * Lee una lista de p-values escrita por el usuario (separados por espacios, punto y coma o
 * saltos de línea; coma o punto decimal). Devuelve los válidos (0 ≤ p ≤ 1) y los rechazados.
 */
export function leerPValues(texto: string): { valores: number[]; invalidos: string[] } {
  const partes = texto
    .split(/[\s;]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  const valores: number[] = [];
  const invalidos: string[] = [];
  for (const t of partes) {
    const n = Number(t.replace(',', '.'));
    if (/^[0-9]*[.,]?[0-9]+(e-?[0-9]+)?$/i.test(t) && Number.isFinite(n) && n >= 0 && n <= 1) {
      valores.push(n);
    } else {
      invalidos.push(t);
    }
  }
  return { valores, invalidos };
}

// -------------------------------------------------------------- 6. estabilidad

/** Número de ventanas de Engle–Granger: floor((n − largo)/paso) + 1 (0 si n < largo). */
export function numeroVentanas(n: number, largo = 252, paso = 63): number {
  return n < largo ? 0 : Math.floor((n - largo) / paso) + 1;
}

/** Ventanas fallidas a partir de las cuales el resultado es inestable (> 40 %). */
export function fallidasParaInestable(ventanas: number, fraccion = 0.4): number {
  return Math.floor(ventanas * fraccion) + 1;
}

// ------------------------------------------------------------------ 7. spread

/** z erróneo al restar dos veces el nivel α. */
export function zRestandoDosVeces(zCorrecto: number, alfa: number, sigmaEq: number): number {
  return zCorrecto - alfa / sigmaEq;
}

/** Cantidades correctas (nocionales iguales con β_log) frente a «β unidades». */
export function coberturaBetaLog(pA: number, pB: number, beta: number, accionesA: number) {
  const nocionalA = accionesA * pA;
  const accionesB = (beta * nocionalA) / pB;
  return {
    nocionalA,
    correcto: { accionesB, nocionalB: accionesB * pB },
    incorrecto: { accionesB: beta * accionesA, nocionalB: beta * accionesA * pB },
  };
}

// ---------------------------------------------------------------------- 8. OU

export interface ParametrosOU {
  lam: number;
  mu: number;
  sigma: number;
}

/** σ_eq = σ/√(2λ). */
export function sigmaEq(lam: number, sigma: number): number {
  return sigma / Math.sqrt(2 * lam);
}

/** Vida media ln 2/λ. */
export function vidaMedia(lam: number): number {
  return LN2 / lam;
}

/** Coeficiente AR(1) exacto frente a la aproximación de Euler para un λΔt dado. */
export function eulerFrenteExacta(lamDt: number) {
  return { euler: 1 - lamDt, exacta: Math.exp(-lamDt) };
}

/** Del AR(1) estimado (â, b̂, s) a los parámetros del OU (sección 8.3). null si b̂ ∉ (0, 1). */
export function ouDesdeAR1(a: number, b: number, s: number, dt = 1) {
  if (!(b > 0 && b < 1)) return null;
  const lam = -Math.log(b) / dt;
  const sigma = Math.sqrt((2 * lam * s * s) / (1 - b * b));
  return {
    lam,
    mu: a / (1 - b),
    sigma,
    sigmaEq: s / Math.sqrt(1 - b * b),
    vidaMedia: LN2 / lam,
  };
}

export interface FilaCondicional {
  h: number;
  media: number;
  z: number;
  desv: number;
  inferior: number;
  superior: number;
}

/** Media, z esperado, desviación e intervalo del 95 % condicionales a X₀ (sección 8.4). */
export function tablaCondicional(
  p: ParametrosOU,
  x0: number,
  horizontes: readonly number[],
): FilaCondicional[] {
  const se = sigmaEq(p.lam, p.sigma);
  return horizontes.map((h) => {
    const media = p.mu + (x0 - p.mu) * Math.exp(-p.lam * h);
    const desv = se * Math.sqrt(1 - Math.exp(-2 * p.lam * h));
    return {
      h,
      media,
      z: (media - p.mu) / se,
      desv,
      inferior: media - 1.96 * desv,
      superior: media + 1.96 * desv,
    };
  });
}

/** Tiempo del camino medio de z_e a z_s: ln(z_e/z_s)/λ. */
export function tiempoCaminoMedio(zEntrada: number, zSalida: number, lam: number): number {
  return Math.log(zEntrada / zSalida) / lam;
}

/** Tiempo máximo por defecto: múltiplo × vida media, redondeado, con mínimo. */
export function tiempoMaximo(vida: number, multiplo = 3, minimo = 5): number {
  return Math.max(minimo, Math.round(multiplo * vida));
}

/** n efectivo y EE(μ̂)/σ_eq de un AR(1) con coeficiente b y n observaciones (sección 8.6). */
export function nEfectivo(b: number, n: number) {
  const ne = (n * (1 - b)) / (1 + b);
  return { nEfectivo: ne, eeRelativo: 1 / Math.sqrt(ne) };
}

// ------------------------------------------------------- 12. dimensionamiento

/** Piernas de un spread logarítmico: N = G/(1+|β|), q_A = ±N/P_A, q_B = ∓β·N/P_B. */
export function dimensionarLog(G: number, beta: number, pA: number, pB: number, comprar = true) {
  const N = G / (1 + Math.abs(beta));
  const signo = comprar ? 1 : -1;
  const qA = (signo * N) / pA;
  const qB = (-signo * beta * N) / pB;
  return {
    N,
    qA,
    qB,
    nocionalA: qA * pA,
    nocionalB: qB * pB,
    bruta: Math.abs(qA * pA) + Math.abs(qB * pB),
    neta: qA * pA + qB * pB,
  };
}

// ------------------------------------------------------ 13. división y ejecución

/** División cronológica 60/20/20 con floor (sección 13.1). */
export function division(n: number, fFormacion = 0.6, fValidacion = 0.2) {
  const formacion = Math.floor(fFormacion * n);
  const validacion = Math.floor(fValidacion * n);
  return { formacion, validacion, prueba: n - formacion - validacion };
}

/** Observaciones comunes necesarias para tener `minimo` en formación. */
export function minimoComunes(minimo = 500, fFormacion = 0.6): number {
  let n = Math.ceil(minimo / fFormacion);
  while (Math.floor(fFormacion * n) < minimo) n += 1;
  while (n > 1 && Math.floor(fFormacion * (n - 1)) >= minimo) n -= 1;
  return n;
}

// ------------------------------------------------------------------ 14. PnL

/** PnL real con cantidades frente a la aproximación N·ΔX (sección 14.2). */
export function pnlFrenteSpread(
  qA: number,
  qB: number,
  a: readonly [number, number],
  b: readonly [number, number],
  N: number,
  beta = 1,
) {
  const real = qA * (a[1] - a[0]) + qB * (b[1] - b[0]);
  const aproximado = N * (Math.log(a[1] / a[0]) - beta * Math.log(b[1] / b[0]));
  return { real, aproximado, errorRelativo: Math.abs(real - aproximado) / Math.abs(real) };
}

// --------------------------------------------------------------- 15. costes

/** Comisión + slippage de operar un nocional (en pb). */
export function costeTransaccion(nocional: number, comisionPb = 5, slippagePb = 5): number {
  return (nocional * (comisionPb + slippagePb)) / 10_000;
}

/** Coste de mantenimiento: tasa anual × base × días naturales / 365. */
export function costeDiasNaturales(base: number, tasaAnual: number, dias: number): number {
  return (tasaAnual * base * dias) / 365;
}

/** Movimiento bruto aproximado de una operación de z_e a z_s: N·(z_e − z_s)·σ_eq. */
export function movimientoBruto(N: number, sigmaEqSpread: number, zEntrada = 2, zSalida = 0.5) {
  return N * (zEntrada - zSalida) * sigmaEqSpread;
}

// ------------------------------------------------------------------ 16. métricas

/** Sharpe anualizado con rf = 0: media/desv·√P. */
export function sharpe(mediaDiaria: number, desvDiaria: number, periodos = 252): number {
  return (mediaDiaria / desvDiaria) * Math.sqrt(periodos);
}

/** Retorno anualizado (1 + R)^(P/n) − 1. */
export function retornoAnualizado(R: number, nRendimientos: number, periodos = 252): number {
  return (1 + R) ** (periodos / nRendimientos) - 1;
}

/** Drawdown desde un pico: valle/pico − 1. */
export function drawdown(pico: number, valle: number): number {
  return valle / pico - 1;
}

/** Estadísticas de operaciones cerradas (sección 16.2). */
export function estadisticasOperaciones(pnls: readonly number[]) {
  const ganancias = pnls.filter((x) => x > 0);
  const perdidas = pnls.filter((x) => x < 0);
  const suma = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0);
  return {
    n: pnls.length,
    aciertos: pnls.length ? ganancias.length / pnls.length : null,
    gananciaMedia: ganancias.length ? suma(ganancias) / ganancias.length : null,
    perdidaMedia: perdidas.length ? suma(perdidas) / perdidas.length : null,
    factorBeneficio: perdidas.length ? suma(ganancias) / Math.abs(suma(perdidas)) : null,
  };
}

/** Error estándar aproximado de un Sharpe anualizado: 1/√años (Lo, 2002). */
export function errorEstandarSharpe(anios: number): number {
  return 1 / Math.sqrt(anios);
}

// ======================================================================= FASE 4
// Ranking de un universo, avance por ventanas, recalibración de β y rejilla de umbrales
// (MATEMATICAS §5.6, §10.1–10.2, §13.3, §15.4 y §16.4).

// ------------------------------------------------------ 5.5 y 5.6 familia del universo

/** c(m) = Σ_{k=1..m} 1/k, el factor de Benjamini–Yekutieli (sección 5.5). */
export function armonico(m: number): number {
  let c = 0;
  for (let k = 1; k <= m; k += 1) c += 1 / k;
  return c;
}

/**
 * p ajustados de Benjamini–Yekutieli en el orden ORIGINAL de la lista:
 * p̃_(i) = min_{k ≥ i} min(1, c(m)·m·p_(k)/k) (sección 5.5).
 */
export function benjaminiYekutieli(pvalues: readonly number[]): number[] {
  const m = pvalues.length;
  const c = armonico(m);
  const orden = pvalues.map((p, i) => ({ p, i })).sort((x, y) => x.p - y.p || x.i - y.i);
  const ajustados = new Array<number>(m).fill(1);
  let minimo = 1;
  for (let idx = m - 1; idx >= 0; idx -= 1) {
    const { p, i } = orden[idx]!;
    minimo = Math.min(minimo, Math.min(1, (c * m * p) / (idx + 1)));
    ajustados[i] = minimo;
  }
  return ajustados;
}

/** p ajustados de BH en el orden ORIGINAL de la lista. */
export function ajustadosBH(pvalues: readonly number[]): number[] {
  const ajustados = new Array<number>(pvalues.length).fill(1);
  for (const f of benjaminiHochberg(pvalues)) ajustados[f.original] = f.ajustado;
  return ajustados;
}

/** Las dos direcciones de un par: [p(A sobre B), p(B sobre A)]. */
export type PDireccionesPar = readonly [number, number];

/**
 * El mismo par corregido solo (m = 2) y dentro de una familia con otras `nNulas` pruebas de
 * p = 1, «pruebas sin ninguna señal» (sección 5.6): con p = 1 el resultado no depende del azar.
 */
export function familiaUniverso(par: PDireccionesPar, nNulas: number, alfa = 0.05) {
  const familia = [par[0], par[1], ...new Array<number>(nNulas).fill(1)];
  const m = familia.length;
  const soloBH = ajustadosBH(par);
  const familiaBH = ajustadosBH(familia);
  const familiaBY = benjaminiYekutieli(familia);
  // La dirección elegida es la de menor p original.
  const elegida = par[0] <= par[1] ? 0 : 1;
  return {
    m,
    soloPar: { ajustados: [soloBH[0]!, soloBH[1]!] as const, evidencia: soloBH[elegida]! <= alfa },
    enFamilia: {
      ajustados: [familiaBH[0]!, familiaBH[1]!] as const,
      evidencia: familiaBH[elegida]! <= alfa,
    },
    enFamiliaBY: {
      ajustados: [familiaBY[0]!, familiaBY[1]!] as const,
      c: armonico(m),
      evidencia: familiaBY[elegida]! <= alfa,
    },
  };
}

/** Ejemplo de la sección 5.6: p = (0,001; 0,02) solo y junto a 130 pruebas con p = 1. */
export const P_EJEMPLO_FAMILIA: PDireccionesPar = [0.001, 0.02];
export const NULAS_EJEMPLO_FAMILIA = 130;

/** Ejemplo con BY de la sección 5.6: p = (0,0001; 0,0003) junto a 174 pruebas con p = 1. */
export const P_EJEMPLO_BY: PDireccionesPar = [0.0001, 0.0003];
export const NULAS_EJEMPLO_BY = 174;

/** Umbral del menor p con m pruebas: α/m con BH y α/(m·c(m)) con BY (sección 5.6). */
export function umbralMenorP(m: number, alfa = 0.05) {
  return { bh: alfa / m, by: alfa / (m * armonico(m)) };
}

/**
 * Universo SINTÉTICO SINT-UNI con semilla 7 (sección 5.6 y DECISIONS): 14 series, 91 pares,
 * m = 182, 14 pruebas y 7 pares con p ajustado ≤ 0,05, y 5 pares ✅, todos verdaderos
 * (también con BY). Datos SIMULADOS: no son precios históricos.
 */
export const UNIVERSO_SINTETICO_SEMILLA_7 = {
  series: 14,
  pares: 91,
  m: 182,
  pruebasRechazadas: 14,
  paresConPAjustadoBajo: 7,
  clasificados: 5,
  verdaderos: 5,
  falsos: 0,
} as const;

// ---------------------------------------------------------------- puntaje R1 (H5)

/** Componentes del puntaje del ranking, en el orden en que se suman. */
export const COMPONENTES_R1 = [
  'cointegracion',
  'estabilidad',
  'vida_media',
  'calidad_ou',
  'costes',
  'validacion',
] as const;

export type ComponenteR1 = (typeof COMPONENTES_R1)[number];

/** Pesos por defecto del puntaje compuesto (decisión R1); suman 1. */
export const PESOS_R1: Readonly<Record<ComponenteR1, number>> = Object.freeze({
  cointegracion: 0.25,
  estabilidad: 0.2,
  vida_media: 0.15,
  calidad_ou: 0.15,
  costes: 0.1,
  validacion: 0.15,
});

/** Puntaje = Σ wᵢ·sᵢ (cambiar los pesos solo reordena; nunca entra el PnL ni la prueba). */
export function puntajeR1(
  s: Readonly<Record<ComponenteR1, number>>,
  w: Readonly<Record<ComponenteR1, number>> = PESOS_R1,
): number {
  return COMPONENTES_R1.reduce((suma, k) => suma + w[k] * s[k], 0);
}

/** Ejemplo del ranking (primera fila del ranking SINTÉTICO de prueba): puntaje ≈ 0,885. */
export const S_EJEMPLO_R1: Readonly<Record<ComponenteR1, number>> = Object.freeze({
  cointegracion: 1,
  estabilidad: 1,
  vida_media: 1,
  calidad_ou: 0.885,
  costes: 0.787,
  validacion: 0.492,
});

/** s_vida_media: 1 en [5, 63]; (h−1)/4 en [1, 5]; (126−h)/63 en [63, 126]; 0 fuera. */
export function componenteVidaMedia(h: number): number {
  if (!(h >= 1 && h <= 126)) return 0;
  if (h < 5) return (h - 1) / 4;
  if (h <= 63) return 1;
  return (126 - h) / 63;
}

/** s_cointegracion = clip(1 − p_aj/0,10, 0, 1) con el p ajustado del UNIVERSO. */
export function componenteCointegracion(pAjustado: number): number {
  return Math.min(1, Math.max(0, 1 - pAjustado / 0.1));
}

// ------------------------------------------ 15.4 coste ida y vuelta en unidades del spread

export interface CosteIdaVuelta {
  /** Comisión por orden, en pb. */
  comisionPb: number;
  /** Slippage de la pierna y (dependiente), en pb. */
  slippageYPb: number;
  /** Slippage de la pierna x, en pb. */
  slippageXPb: number;
  beta: number;
  spread: 'log' | 'precio';
  /** Últimos precios de formación (solo con spread en precios). */
  pY?: number;
  pX?: number;
}

/**
 * C_X: coste de una operación completa (entrada y salida de las dos piernas) en unidades del
 * spread (sección 15.4). Log: 2·[(c + s_y) + |β|·(c + s_x)]; precios: 2·[(c + s_y)·P_y +
 * |β|·(c + s_x)·P_x]. Sin préstamo ni financiación (dependen de la duración).
 */
export function costeIdaVuelta(p: CosteIdaVuelta): number {
  const c = p.comisionPb / 10_000;
  const sy = p.slippageYPb / 10_000;
  const sx = p.slippageXPb / 10_000;
  const b = Math.abs(p.beta);
  if (p.spread === 'log') return 2 * (c + sy + b * (c + sx));
  return 2 * ((c + sy) * (p.pY ?? 1) + b * (c + sx) * (p.pX ?? 1));
}

/** s_costes = clip(1 − C_X/((z_e − z_s)·σ_eq), 0, 1); sin σ_eq válida, 0. */
export function puntajeCostes(
  cx: number,
  sigmaEqSpread: number | null,
  zEntrada = 2,
  zSalida = 0.5,
) {
  if (sigmaEqSpread === null || !(sigmaEqSpread > 0)) {
    return { recorrido: null, cociente: null, s: 0 };
  }
  const recorrido = (zEntrada - zSalida) * sigmaEqSpread;
  const cociente = cx / recorrido;
  return { recorrido, cociente, s: Math.min(1, Math.max(0, 1 - cociente)) };
}

// ------------------------------------------------- 13.3 aritmética del avance por ventanas

/** Tamaños fijos del avance por ventanas (decisiones H13 y H14): E = 504, V = 126, paso = V. */
export const ESTIMACION_AVANCE = 504;
export const EVALUACION_AVANCE = 126;

export interface VentanaAvance {
  k: number;
  /** Posiciones [inicio, fin) de la ventana de estimación dentro del rango. */
  estimacion: readonly [number, number];
  /** Posiciones [inicio, fin) del tramo de evaluación. */
  evaluacion: readonly [number, number];
}

/**
 * Ventanas del avance anclado al final (sección 13.3): n_ventanas = floor((n − E)/V) y las
 * r = (n − E) mod V observaciones más antiguas no se usan. null si n < E + V.
 */
export function ventanasAvance(n: number, E = ESTIMACION_AVANCE, V = EVALUACION_AVANCE) {
  if (n < E + V) return null;
  const nVentanas = Math.floor((n - E) / V);
  const r = (n - E) % V;
  const ventanas: VentanaAvance[] = [];
  for (let k = 1; k <= nVentanas; k += 1) {
    const inicio = r + (k - 1) * V;
    ventanas.push({ k, estimacion: [inicio, inicio + E], evaluacion: [inicio + E, r + k * V + E] });
  }
  return { nVentanas, r, evaluadas: nVentanas * V, ventanas };
}

/** Filas de la tabla de la sección 13.3. */
export const N_EJEMPLO_AVANCE = [629, 630, 1200, 1500, 2320] as const;

/**
 * Fracción de réplicas que pasan O7 completo con un OU verdadero de λ = 0,05 (vida media
 * 13,9 días) según las observaciones de la ventana (sección 13.3, semilla 20261206, 300
 * réplicas, datos SIMULADOS). 504 es una ventana del avance; 900, la formación de 1.500
 * observaciones con 60/20/20.
 */
export const POTENCIA_VENTANAS_AVANCE: readonly { obs: number; o7: number }[] = [
  { obs: 252, o7: 0.33 },
  { obs: 504, o7: 0.82 },
  { obs: 900, o7: 1.0 },
];

/**
 * Métricas del agregado del avance (sección 13.3, decisión H30): cada ventana opera con el
 * capital inicial C₀ fijo, así que la curva es aditiva y los rendimientos se miden sobre C₀.
 * `pnl[0]` es el punto de partida (no cuenta como rendimiento).
 */
export function metricasAgregado(capitalInicial: number, pnl: readonly number[], periodos = 252) {
  const curva: number[] = [];
  let acumulado = capitalInicial;
  for (const x of pnl) {
    acumulado += x;
    curva.push(acumulado);
  }
  const r = pnl.slice(1).map((x) => x / capitalInicial);
  const media = r.reduce((s, x) => s + x, 0) / r.length;
  const desv = Math.sqrt(r.reduce((s, x) => s + (x - media) ** 2, 0) / (r.length - 1));
  let maximo = -Infinity;
  let peor = 0;
  for (const e of curva) {
    maximo = Math.max(maximo, e);
    peor = Math.min(peor, e - maximo);
  }
  const total = pnl.reduce((s, x) => s + x, 0);
  return {
    rendimientos: r,
    curva,
    retornoTotal: total / capitalInicial,
    retornoAnualizado: media * periodos,
    volatilidad: desv * Math.sqrt(periodos),
    sharpe: (media / desv) * Math.sqrt(periodos),
    media,
    desviacion: desv,
    drawdownMaximo: peor,
    drawdownMaximoRelativo: peor / capitalInicial,
  };
}

/** Ejemplo de la sección 13.3: C₀ = 10.000 y PnL neto diario 0, 20, −35, 30, −15 y 10. */
export const PNL_EJEMPLO_AGREGADO = [0, 20, -35, 30, -15, 10] as const;

// ----------------------------------------------- 10.1 y 10.2 recalibración de β

/**
 * Lo que añade al spread con β fijo un cambio de β de ΔΒ cuando x se mueve un `movimiento`
 * (fracción): ΔΒ·ln(1 + movimiento), y en desviaciones estacionarias (sección 10.1).
 */
export function derivaBetaFijo(deltaBeta: number, movimiento: number, sigmaEqSpread: number) {
  const anadido = deltaBeta * Math.log(1 + movimiento);
  return { anadido, sigmas: anadido / sigmaEqSpread };
}

/** Pierna x tras un rebalanceo: q_x* = −β_k·q_y·P_y/P_x (log) o −β_k·q_y (precios). */
export function rebalanceoPiernaX(
  beta: number,
  qY: number,
  spread: 'log' | 'precio',
  pY = 1,
  pX = 1,
): number {
  return spread === 'log' ? (-beta * qY * pY) / pX : -beta * qY;
}

export interface FilaPotenciaTramo {
  /** λ verdadero del OU (0: sin reversión, una relación rota). */
  lam: number;
  /** ln 2/λ en días (null sin reversión). */
  vidaMedia: number | null;
  /** Observaciones de la ventana del tramo. */
  ventana: number;
  /** Fracción válida con O7 completo (el ADF del residuo rechaza, N = 2). */
  o7: number;
  /** Fracción válida con la regla de los tramos: 0 < b̂ < 1 (H32). */
  valida: number;
  /** 0 < b̂ < 1 y vida media en [1, 126]. */
  validaVidaMedia: number;
}

/**
 * Potencia de un tramo de la recalibración (MATEMATICAS §10.2; tabla de la sección C.2 del
 * diseño de la fase 4). La genera `backend/scripts/potencia_tramos.py` (semilla 20261206, 300
 * réplicas por fila, datos SIMULADOS): x paseo aleatorio con deriva 0,0002 y volatilidad 0,01;
 * y = x + u, con u un OU discreto. Son constantes: no se recalculan en el navegador.
 */
export const POTENCIA_TRAMOS: readonly FilaPotenciaTramo[] = [
  { lam: 0.05, vidaMedia: LN2 / 0.05, ventana: 252, o7: 0.33, valida: 1, validaVidaMedia: 1 },
  { lam: 0.05, vidaMedia: LN2 / 0.05, ventana: 504, o7: 0.82, valida: 1, validaVidaMedia: 1 },
  { lam: 0.1, vidaMedia: LN2 / 0.1, ventana: 252, o7: 0.84, valida: 1, validaVidaMedia: 1 },
  { lam: 0.1, vidaMedia: LN2 / 0.1, ventana: 504, o7: 0.99, valida: 1, validaVidaMedia: 1 },
  { lam: 0.25, vidaMedia: LN2 / 0.25, ventana: 252, o7: 0.99, valida: 1, validaVidaMedia: 1 },
  { lam: 0.25, vidaMedia: LN2 / 0.25, ventana: 504, o7: 1, valida: 1, validaVidaMedia: 1 },
  { lam: 0, vidaMedia: null, ventana: 252, o7: 0.07, valida: 0.99, validaVidaMedia: 0.95 },
  { lam: 0, vidaMedia: null, ventana: 504, o7: 0.04, valida: 0.99, validaVidaMedia: 0.9 },
];

/** Parámetros por defecto de la recalibración: ventana 252 y cada 21 sesiones. */
export const VENTANA_RECALIBRACION = 252;
export const FRECUENCIA_RECALIBRACION = 21;

// ------------------------------------------------ 16.4 sesgo de selección: E[máx de K]

/** Densidad de la normal estándar. */
function densidadNormal(x: number): number {
  return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
}

const LIMITE_MALLA = 12;
const PASO_MALLA = 0.001;
let mallaNormal: { x: Float64Array; densidad: Float64Array; acumulada: Float64Array } | null = null;

/** Malla de [−12, 12] con φ y Φ (Φ por Simpson en cada intervalo: error despreciable). */
function malla() {
  if (mallaNormal) return mallaNormal;
  const n = Math.round((2 * LIMITE_MALLA) / PASO_MALLA);
  const x = new Float64Array(n + 1);
  const densidad = new Float64Array(n + 1);
  const acumulada = new Float64Array(n + 1);
  for (let i = 0; i <= n; i += 1) {
    x[i] = -LIMITE_MALLA + i * PASO_MALLA;
    densidad[i] = densidadNormal(x[i]!);
    if (i > 0) {
      const medio = densidadNormal(x[i]! - PASO_MALLA / 2);
      acumulada[i] =
        acumulada[i - 1]! + (PASO_MALLA / 6) * (densidad[i - 1]! + 4 * medio + densidad[i]!);
    }
  }
  mallaNormal = { x, densidad, acumulada };
  return mallaNormal;
}

/**
 * E[máx de K normales estándar] = ∫ x·K·φ(x)·Φ(x)^(K−1) dx (sección 16.4), por integración
 * numérica (Simpson compuesto en [−12, 12] con paso 0,001). K = 20 → 1,8675.
 */
export function maximoEsperadoNormales(K: number): number {
  if (!(K >= 1)) return Number.NaN;
  // Con un solo intento no hay selección: la media de una normal estándar es 0 exacto.
  if (K === 1) return 0;
  const { x, densidad, acumulada } = malla();
  const n = x.length - 1;
  let suma = 0;
  for (let i = 0; i <= n; i += 1) {
    const f = x[i]! * K * densidad[i]! * Math.min(1, acumulada[i]!) ** (K - 1);
    const peso = i === 0 || i === n ? 1 : i % 2 === 1 ? 4 : 2;
    suma += peso * f;
  }
  return (PASO_MALLA / 3) * suma;
}

/** K de la tabla de la sección 16.4. */
export const K_EJEMPLO_MAXIMO = [1, 2, 5, 10, 20, 25, 91, 192, 435] as const;

/**
 * Error estándar del Sharpe anualizado de una validación de n observaciones con P por año:
 * SE = 1/√(n/P) (secciones 16.3 y 16.4).
 */
export function errorEstandarSharpeValidacion(n: number, periodos = 252): number {
  return 1 / Math.sqrt(n / periodos);
}

/** Máximo esperado por azar de K Sharpe sin señal: E[máx de K normales] × SE. */
export function maximoPorAzar(K: number, nValidacion: number, periodos = 252) {
  const se = errorEstandarSharpeValidacion(nValidacion, periodos);
  const emax = maximoEsperadoNormales(K);
  return { se, emax, maximo: emax * se, anios: nValidacion / periodos };
}

/** Valores por defecto de la rejilla de umbrales (5 entradas × 4 salidas, stop actual). */
export const ENTRADAS_REJILLA = [1.5, 1.75, 2, 2.25, 2.5] as const;
export const SALIDAS_REJILLA = [0, 0.25, 0.5, 0.75] as const;
/** Tamaño máximo de la rejilla: 8 entradas × 6 salidas × 4 stops. */
export const MAXIMO_REJILLA = { entradas: 8, salidas: 6, stops: 4 } as const;

/** Combinaciones de la rejilla y cuántas cumplen salida < entrada < stop (las que cuentan en K). */
export function combinacionesRejilla(
  entradas: readonly number[],
  salidas: readonly number[],
  stops: readonly number[],
) {
  let coherentes = 0;
  for (const e of entradas)
    for (const s of salidas) for (const st of stops) if (s < e && e < st) coherentes += 1;
  return { total: entradas.length * salidas.length * stops.length, coherentes };
}
