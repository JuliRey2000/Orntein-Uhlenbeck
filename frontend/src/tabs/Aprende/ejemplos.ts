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
