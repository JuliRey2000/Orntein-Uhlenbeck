/**
 * Textos fijos de la pestaña «3. Cointegración y ranking»: ayudas de una línea para cada
 * métrica y parámetro (InfoTooltip), los componentes y pesos del puntaje del ranking (decisión
 * R1) y las ayudas del ranking del universo (`AYUDAS_RANKING`, diseño F.4).
 * Los mensajes con números concretos vienen de la API y se muestran tal cual.
 */
import type { TestColumn } from '@/api/schema';

import type { ClaveComponente } from './puntaje';

export const AYUDAS = {
  // Integración (ADF y KPSS)
  clasificacion:
    'Interpretación combinada de ADF y KPSS (decisión E2): «compatible con I(1)» solo si las cuatro pruebas apuntan a lo mismo.',
  estadistico: 'Valor de la prueba calculado con la muestra de formación.',
  pvalor:
    'Probabilidad de ver un resultado tan extremo si la hipótesis nula fuera cierta. Se rechaza la nula si p ≤ α.',
  pvalorKpss:
    'KPSS solo interpola el p-value entre 0,01 y 0,10: fuera de ese rango se muestra «< 0,01» o «> 0,10» (decisión E1).',
  criticos:
    'Umbrales del estadístico al 1 %, 5 % y 10 %. En ADF y Engle–Granger se rechaza si el estadístico es MENOR (más negativo) que el valor crítico; son los que corresponden exactamente al p-value de MacKinnon (los mismos que usa el OU en «4. Spread y modelo OU»), así que la comparación nunca contradice al p-value.',
  criticosKpss:
    'En KPSS se rechaza la estacionariedad si el estadístico es MAYOR que el valor crítico.',
  rezagos:
    'Rezagos de las diferencias incluidos en la regresión para absorber la autocorrelación de corto plazo (ADF: elegidos por AIC, máximo configurable).',
  observaciones: 'Número de observaciones usadas en la prueba (solo la formación).',
  nula: 'Hipótesis de partida de la prueba. ADF y KPSS tienen hipótesis nulas opuestas.',
  rechaza: 'Si la prueba rechaza su hipótesis nula al nivel α elegido.',
  // Engle–Granger
  egEstadistico:
    'Estadístico ADF sobre los residuos de la regresión de cointegración. Cuanto más negativo, más evidencia de que el spread vuelve.',
  egPvalor:
    'p-value de MacKinnon para residuos ESTIMADOS (statsmodels.coint), nunca el de un ADF ordinario sobre los residuos.',
  egCriticos:
    'Valores críticos de Engle–Granger para dos variables (más negativos que los de un ADF ordinario).',
  egRezagos: 'Rezagos elegidos por AIC / rezagos máximos considerados.',
  egTendencia: 'Términos deterministas de la regresión de cointegración: «c» = constante.',
  egNivel:
    'Nivel de significancia α: la evidencia exige que el p-value AJUSTADO de la dirección elegida sea ≤ α.',
  egVentana: 'Las pruebas usan solo la muestra de formación (sin validación ni prueba).',
  egAlfaBeta: 'α y β de la regresión de cointegración por MCO en esa dirección (solo formación).',
  egElegida:
    'Dirección usada para el spread: por defecto, la de menor p-value; puedes fijarla en los parámetros.',
  // Pruebas múltiples
  pOriginal: 'p-value de Engle–Granger de cada dirección, sin corregir.',
  pAjustado:
    'p-value corregido por pruebas múltiples sobre la familia de pruebas (en un solo par, sus dos direcciones). No depende de q.',
  familia: 'Número de pruebas corregidas juntas (m). En el análisis de un solo par, m = 2.',
  metodoFdr:
    'Benjamini–Hochberg controla la proporción esperada de falsos descubrimientos (FDR); Benjamini–Yekutieli es válido con cualquier dependencia, pero más conservador.',
  // Estabilidad
  ventanas: 'Número de ventanas de la formación en las que se repitió Engle–Granger.',
  fallidas:
    'Ventanas cuyo p-value (sin ajustar) supera α, más las que no se pudieron evaluar (decisión E10).',
  maxFallidas:
    'Si la fracción de ventanas fallidas supera este máximo, el par queda «⚠️ Resultado inestable entre ventanas».',
  cambioSigno:
    'Si β es positivo en unas ventanas y negativo en otras, la relación se invirtió dentro de la formación: también es inestable.',
  direccionEvaluada: 'La estabilidad se evalúa siempre con la dirección elegida, fija.',
} as const;

/** Ayudas de los parámetros editables (con su valor por defecto). */
export const AYUDAS_PARAMETROS = {
  spread_type:
    'Logarítmico (por defecto): β ≈ elasticidad e invariante a la escala; exige precios > 0. En precios: β = unidades de B por unidad de A.',
  alpha_level:
    'Nivel α de las pruebas (por defecto 0,05). La evidencia usa el p-value ajustado de la dirección elegida.',
  direction:
    'Automática (por defecto): la de menor p-value, indicada en el resultado. Fijarla define qué serie es la dependiente del spread: en «X sobre Y», X.',
  fdr_method:
    'Corrección por pruebas múltiples: Benjamini–Hochberg (por defecto) o Benjamini–Yekutieli (más conservador).',
  maxlag:
    'Rezagos máximos de ADF y Engle–Granger, elegidos por AIC (por defecto 12). Limita el tamaño mínimo de las ventanas.',
  min_train_obs:
    'Mínimo de observaciones comunes en formación (por defecto 500). Por debajo, el par queda «⛔ Datos insuficientes».',
  stability_window:
    'Tamaño de cada ventana de estabilidad, en observaciones (por defecto 252 ≈ 1 año).',
  stability_step:
    'Paso entre el inicio de dos ventanas consecutivas (por defecto 63 ≈ 1 trimestre).',
  max_fail_frac:
    'Porcentaje máximo de ventanas sin evidencia antes de declarar el resultado inestable (por defecto 40 %).',
  split:
    'Fracciones cronológicas de formación, validación y prueba (por defecto 60/20/20). Deben sumar 100 %.',
} as const;

/**
 * Componentes del puntaje compuesto del ranking (decisión R1), con sus pesos por defecto. La
 * clave es la de la API (`RankingRow.components`, `ScoreWeights`).
 */
export const COMPONENTES_PUNTAJE: readonly {
  clave: ClaveComponente;
  /** Símbolo corto (s₁…s₆) para las columnas del desglose. */
  simbolo: string;
  componente: string;
  peso: number;
  puntaje: string;
}[] = [
  {
    clave: 'cointegracion',
    simbolo: 's₁',
    componente: 'Evidencia de cointegración (p ajustado)',
    peso: 0.25,
    puntaje: 'clip(1 − p ajustado / 0,10)',
  },
  {
    clave: 'estabilidad',
    simbolo: 's₂',
    componente: 'Estabilidad entre ventanas',
    peso: 0.2,
    puntaje: '1 − fracción de ventanas fallidas (0 si β cambia de signo)',
  },
  {
    clave: 'vida_media',
    simbolo: 's₃',
    componente: 'Vida media',
    peso: 0.15,
    puntaje: '1 entre 5 y 63 días; baja linealmente hasta 0 en 1 y en 126 días',
  },
  {
    clave: 'calidad_ou',
    simbolo: 's₄',
    componente: 'Calidad del OU (Ljung–Box y estabilidad de λ)',
    peso: 0.15,
    puntaje: '½·min(1, p Ljung–Box / 0,05) + ½·(1 − min(1, CV de λ))',
  },
  {
    clave: 'costes',
    simbolo: 's₅',
    componente: 'Costes frente a σ_eq',
    peso: 0.1,
    puntaje: 'clip(1 − coste de ida y vuelta / ((z de entrada − z de salida)·σ_eq))',
  },
  {
    clave: 'validacion',
    simbolo: 's₆',
    componente: 'Resultado en validación (nunca en prueba)',
    peso: 0.15,
    puntaje: 'clip(Sharpe de validación / 2); ×½ con menos de 10 operaciones',
  },
];

/**
 * Ayudas del ranking del universo (diseño A.4, A.6 y F.4). Cada concepto nuevo va con su
 * intuición, su fórmula y un ejemplo numérico. Ninguna dice que el orden sea una
 * recomendación ni que Benjamini–Hochberg garantice nada sobre una tabla concreta.
 */
export const AYUDAS_RANKING = {
  universo:
    'Intuición: comparar muchos pares a la vez multiplica los «descubrimientos» por azar. Fórmula: S series dan P = S·(S − 1)/2 pares y 2P pruebas de Engle–Granger (una por dirección). Ejemplo: 30 series → 435 pares y 870 pruebas; al 5 % saldrían unas 43 por puro azar aunque ningún par estuviera cointegrado.',
  mComoMaximo:
    'm se fija después del cálculo: los pares bloqueados antes de Engle–Granger y los colineales no entran en la familia. Fórmula: m ≤ 2 × P, con P = N·(N − 1)/2 pares de N series. Ejemplo: 14 series → 91 pares → m ≤ 182.',
  familia:
    'Intuición: el p ajustado depende de cuántas hipótesis se probaron y de cuántas otras señales fuertes hay; con un par se corrigen 2 pruebas, en el ranking 2N (N pares en la familia). Fórmula (BH): p̃₍ᵢ₎ = min_{j ≥ i} min(1, m·p₍ⱼ₎/j). Ejemplo: con p = (0,001; 0,02) solo (m = 2) los ajustados son (0,002; 0,02) → ✅; el mismo par junto a otras 130 pruebas sin ninguna señal (p = 1, m = 132) da p̃₍₁₎ = 132·0,001/1 = 0,132 → ⚠️.',
  pAislado:
    'p ajustado del par aislado (m = 2): el que daría esta pestaña analizando solo el par, con su familia propia de dos direcciones. Ejemplo: p = (0,001; 0,02) da 0,002 solo, pero 0,132 entre otras 130 pruebas sin señal (m = 132). Con muchas otras señales fuertes en el universo puede salir incluso algo menor que el aislado: depende de toda la familia.',
  pOriginal:
    'p-value de Engle–Granger de la dirección elegida, sin corregir. Se muestra junto al ajustado del universo para ver cuánto pesa la corrección.',
  bh: 'Benjamini–Hochberg controla la tasa esperada de falsos descubrimientos (FDR) bajo independencia o dependencia positiva, no la proporción de falsos en una tabla concreta; los pares que comparten series no garantizan esa condición. Por eso el ranking solo clasifica (✅) pares que además pasan la estabilidad y las comprobaciones I(1); Benjamini–Yekutieli es la opción conservadora (válida con cualquier dependencia).',
  puntaje:
    'Intuición: resume en un número de 0 a 1 la evidencia y la calidad del modelo de cada par, con pesos visibles; sirve para ordenar qué estudiar, no dice qué operar. Fórmula: puntaje = Σ wᵢ·sᵢ, con sᵢ en [0, 1] y Σ wᵢ = 1. Ejemplo: s = (1; 1; 1; 0,885; 0,787; 0,492) con los pesos por defecto → 0,25 + 0,20 + 0,15 + 0,133 + 0,079 + 0,074 ≈ 0,885.',
  pesos:
    'Intuición: los pesos dicen cuánto cuenta cada componente; cambiarlos solo reordena la tabla (no recalcula ni mira la prueba). Fórmula: wᵢ ≥ 0 y Σ wᵢ = 1 (con una tolerancia de 10⁻⁹), sin normalizar en silencio. Ejemplo: subir los costes de 0,10 a 0,15 sin bajar otro peso da «los pesos suman 1,05; deben sumar 1».',
  desglose:
    'Los seis componentes s₁…s₆ del puntaje, cada uno en [0, 1]. La contribución de cada uno es wᵢ·sᵢ; su suma es el puntaje.',
  descartes:
    'Pares que no son ✅ o cuyo OU no es válido: no ocupan ningún puesto. Cada uno lleva sus causas (las mismas del panel «¿Por qué se descartó este par?»). Van en el orden canónico de los pares (series por proveedor y símbolo), no por resultado.',
  fueraDeFamilia:
    'Un par sin Engle–Granger en las dos direcciones (⛔ antes de la prueba, colineal o sin p calculable) no entra en la familia: no tiene p del universo y su estado es el de su familia propia (m = 2).',
  columnaPrueba:
    'Solo dice si la prueba de este par se usó en un estudio (sin estudio, pendiente, ejecutada o contaminada), nunca su resultado: no se ordena ni entra en el puntaje. Elegir pares mirando la prueba es optimizar sobre la prueba: la prueba deja de ser una medida honesta de lo que pasaría con datos nuevos.',
  validacion:
    'Sharpe anualizado y número de operaciones de la simulación en VALIDACIÓN, con los mismos umbrales y costes para todos los pares. Entra en el puntaje (s₆), así que la validación de un par elegido con el ranking es optimista. Con menos de 10 operaciones, la muestra es insuficiente.',
  vidaMedia:
    'ln 2 / λ del OU ajustado en la formación. Solo se muestra si el OU es válido: 0 < b̂ < 1 y la prueba ADF rechaza la raíz unitaria (O7).',
  soloIlustrativo:
    'La simulación de este par es solo ilustrativa (p. ej. muestra insuficiente o un aviso que no la bloquea): mira sus motivos en el detalle.',
  noEvaluados:
    'Pares que no se evaluaron (por ejemplo, porque su prueba está reservada en un estudio pendiente): no tienen fila ni p ajustado.',
  seriesNoCargadas:
    'Series que no se pudieron cargar: sus pares no se evaluaron. El ranking sigue con las demás si quedan al menos 2.',
  proxy:
    'Un índice o un futuro continuo se pueden analizar, pero no se compran ni se venden tal cual. Elige un instrumento ejecutable (proxy) o deja «sin proxy»: entonces sus pares se analizan, pero salen descartados con PROXY_REQUERIDO (no se simulan). Nunca se elige un proxy por ti.',
  analizarFila:
    'Abre el par en esta pestaña con la configuración del ranking: la división común, la familia del universo (si el par está en ella) y, si es una fila clasificada, el registro de que se eligió con su validación.',
} as const;

/** Rótulo de cada estado de la columna «Prueba (solo estudio)» (A.6). Nunca una métrica. */
export const ESTADOS_PRUEBA: Record<TestColumn['state'], string> = {
  sin_estudio: 'Sin estudio',
  pendiente: 'Pendiente (reservada)',
  ejecutada: 'Ejecutada',
  contaminada: 'Ejecutada (contaminada)',
};

/** Aviso permanente sobre el orden del ranking (F.3). */
export const AVISO_ORDEN_RANKING =
  'Ordenado por evidencia estadística y calidad del modelo con pesos visibles, nunca por PnL retrospectivo. El periodo de prueba no interviene.';

/**
 * Nombres en español de las entradas de cada componente del puntaje (`components[*].inputs`;
 * las claves de la API son identificadores estables y algunas están en inglés).
 */
export const ETIQUETAS_ENTRADAS_PUNTAJE: Readonly<Record<string, string>> = {
  p_ajustado: 'p ajustado',
  referencia: 'referencia',
  m: 'm',
  frac_fail: 'ventanas fallidas',
  beta_sign_change: 'β cambia de signo',
  vida_media: 'vida media',
  unidad: 'unidad',
  ljung_box_p: 'p de Ljung–Box',
  cv_lambda: 'CV de λ',
  coste_ida_vuelta: 'coste de ida y vuelta',
  beta: 'β',
  tipo_spread: 'tipo de spread',
  comision_pb: 'comisión (pb)',
  slippage_y_pb: 'slippage de y (pb)',
  slippage_x_pb: 'slippage de x (pb)',
  precio_y: 'precio de y',
  precio_x: 'precio de x',
  z_entrada: 'z de entrada',
  z_salida: 'z de salida',
  sigma_eq: 'σ_eq',
  sharpe: 'Sharpe',
  operaciones: 'operaciones',
  minimo_operaciones: 'mínimo de operaciones',
  tramos_validos: 'tramos de β válidos',
  tramos: 'tramos de β',
};
