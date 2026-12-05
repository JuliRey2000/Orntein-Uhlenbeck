/**
 * Ayudas de una línea (InfoTooltip) de la pestaña «4. Spread y modelo OU». Los mensajes con
 * números concretos vienen de la API y se muestran tal cual.
 */
export const AYUDAS = {
  // Hedge ratio
  alfa: 'Constante de la regresión por MCO en la formación. Ya está dentro del spread: no se vuelve a restar.',
  beta: 'Hedge ratio estimado por MCO solo con la formación; queda fijo en validación y prueba.',
  eeBeta:
    'Error estándar convencional de MCO: con series I(1), estén o no cointegradas, no es válido para la inferencia (solo referencia).',
  r2: 'Proporción de la variación de la serie dependiente que explica la regresión. Un R² alto no prueba nada.',
  metodo: 'Mínimos cuadrados ordinarios con la muestra de formación únicamente.',
  periodo: 'Fechas de la formación: las únicas que se usan para estimar α, β y el OU.',
  tipoSpread: 'Logarítmico: en log-puntos (0,01 ≈ 1 %). En precios: en unidades de moneda.',
  unidades: 'Unidades en las que se mide el spread y sus parámetros.',
  nobsHedge: 'Observaciones de la formación usadas en la regresión.',
  // AR(1) y validez
  a: 'Constante del AR(1) X(t+1) = a + b·X(t) + ε, estimado por MCO sobre el spread de formación.',
  b: 'Coeficiente del AR(1). En un OU siempre 0 < b < 1: b = e^(−λ).',
  s2: 'Varianza residual del AR(1).',
  dfStat: 'Estadístico de Dickey–Fuller aumentado sobre el spread de formación.',
  dfCrit: 'Valor crítico de MacKinnon al nivel de la prueba (coherente con el p-value).',
  dfP: 'p-value de MacKinnon. El OU es válido solo si p ≤ α y 0 < b < 1 (decisión O7).',
  dfLags: 'Rezagos de las diferencias elegidos por AIC.',
  transiciones: 'Pares consecutivos (X(t), X(t+1)) usados en el AR(1).',
  // OU
  lam: 'Velocidad de reversión: cada día la desviación esperada respecto de μ se multiplica por e^(−λ).',
  vidaMedia: 'Tiempo en que la desviación esperada respecto de μ se reduce a la mitad: ln 2 / λ.',
  mu: 'Referencia estadística del modelo: el nivel alrededor del cual fluctuó el spread en formación. Nunca un «valor justo».',
  eeMu: 'Error estándar asintótico de μ (decisión O1).',
  sigma: 'Intensidad del ruido del proceso (volatilidad instantánea).',
  sigmaEq: 'Tamaño típico de las desviaciones a largo plazo: σ_eq = σ / √(2λ).',
  // z-score
  z: 'Cuántas desviaciones estacionarias separan al spread de μ, con μ y σ_eq FIJOS de formación.',
  // Pronóstico
  horizonte: 'Días de negociación desde el último dato de la formación.',
  media: 'Media condicional E[X(t+h) | X(t)] = μ + (X(t) − μ)·e^(−λh).',
  desviacion: 'Desviación estándar condicional: σ_eq·√(1 − e^(−2λh)).',
  intervalo:
    'Intervalo predictivo condicional (normal). No incluye la incertidumbre de los parámetros.',
  // Residuos
  acf: 'Autocorrelación de los residuos del AR(1) en cada rezago: si el modelo captura la dinámica, debería estar dentro de la banda.',
  banda: 'Banda aproximada ±1,96/√n: valores fuera sugieren memoria que el AR(1) no captura.',
  ljungBox:
    'Prueba conjunta de autocorrelación hasta m rezagos. p < 0,05 indica autocorrelación en los residuos.',
  mediaResiduos: 'Media de los residuos del AR(1) (≈ 0 por construcción).',
  desvResiduos: 'Desviación estándar de los residuos del AR(1) (≈ s).',
  autocorrelacion: 'Si Ljung–Box con 20 rezagos detecta autocorrelación al 5 %.',
  // Estabilidad del OU
  cvLambda:
    'Coeficiente de variación de λ entre ventanas (desviación / media). Cuanto mayor, menos estable la velocidad de reversión.',
  ventanasOU: 'Ventanas de la formación (α y β fijos) en las que se ajustó el AR(1).',
  ventanasSinParametros: 'Ventanas donde b quedó fuera de (0, 1): no hay λ, μ ni σ en ellas.',
  adfVentanas:
    'Ventanas en las que la prueba ADF (N = 1) rechaza la raíz unitaria. Es informativa: con 252 observaciones tiene poca potencia.',
} as const;

/** Título del aviso cuando el OU no es válido (sección 17 de la especificación). */
export const TITULO_NO_ESTACIONARIO =
  'El spread no muestra reversión estacionaria compatible con un OU';
