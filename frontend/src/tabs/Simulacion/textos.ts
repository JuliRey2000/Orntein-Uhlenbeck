/**
 * Textos fijos de la pestaña «7. Simulación sintética» (ayudas de una línea).
 */

/** Ayudas de una línea de cada parámetro y magnitud teórica. */
export const AYUDAS_PARAMETROS = {
  lam: 'Velocidad de reversión, en 1/día de negociación: cada día la desviación esperada respecto de μ se multiplica por e^(−λ). Vida media = ln 2/λ.',
  mu: 'Referencia estadística del modelo: el nivel alrededor del cual fluctúa el proceso. No es un objetivo de precio ni un nivel al que el mercado deba volver.',
  sigma:
    'Intensidad del ruido, en unidades del spread por raíz de día. Con más σ las trayectorias se dispersan más.',
  x0: 'Valor inicial del proceso. Debe ser distinto de μ: se mide cuánto tarda en volver.',
  horizonte: 'Días de negociación simulados, de 1 a 2.520 (unos 10 años de 252 días).',
  trayectorias:
    'Trayectorias simuladas, de 1 a 500. Todas entran en las medias, las bandas, el histograma y la vida media empírica.',
  dibujadas:
    'Trayectorias que se dibujan, de 0 a 100. No cambia ninguna estadística: solo aligera el gráfico.',
  semilla:
    'Entero ≥ 0. Misma semilla y mismos parámetros: mismas trayectorias. Cámbiala para ver otra realización del azar.',
  b: 'Coeficiente del AR(1) diario equivalente: X_{t+1} = μ + (X_t − μ)·b + ruido. Siempre entre 0 y 1 en un OU.',
  sigmaEq:
    'Desviación estándar estacionaria σ/√(2λ): tamaño típico de las desviaciones respecto de μ a largo plazo.',
  vidaMedia:
    'Tiempo en que la desviación ESPERADA respecto de μ se reduce a la mitad: ln 2/λ, en días de negociación.',
  zInicial:
    'Cuántas σ_eq separan a X₀ de μ: (X₀ − μ)/σ_eq. La estrategia entra por defecto con |z| > 2.',
} as const;

export const TEXTO_VEREDICTO = {
  demasiado_rapida:
    'Menor que el mínimo del análisis: con cierres diarios no se puede operar (la orden se ejecuta en t+1) y el panel de descarte lo marcaría.',
  en_rango: 'Dentro del rango que el análisis considera operable con datos diarios.',
  demasiado_lenta:
    'Mayor que el máximo del análisis: revierte demasiado despacio para este horizonte y el panel de descarte lo marcaría.',
} as const;

/** Ayudas de una línea de los resultados de la simulación. */
export const AYUDAS_RESULTADOS = {
  sigmaEq:
    'Desviación estándar estacionaria σ/√(2λ): hacia dónde se abren las bandas a largo plazo.',
  vidaTeorica:
    'ln 2/λ: tiempo en que la desviación ESPERADA respecto de μ se reduce a la mitad. No es el tiempo típico hasta cruzar μ.',
  vidaEmpirica:
    'Primer día en que la media de TODAS las trayectorias cae a la mitad de (X₀ − μ), con interpolación lineal. Se acerca a la teórica cuantas más trayectorias se simulan.',
  medianaCruce:
    'Mediana del primer día en que cada trayectoria cruza μ (detectado solo en los días simulados, por eso está sesgada hacia arriba). No definida si la mitad o más no cruzó.',
  cruzaron:
    'Trayectorias que cruzaron μ al menos una vez dentro del horizonte; las demás no entran en el histograma.',
  parametros: 'Parámetros con los que la API simuló (transición exacta del OU, no Euler).',
  semilla:
    'Con la misma semilla y los mismos parámetros se obtienen exactamente las mismas trayectorias.',
} as const;
