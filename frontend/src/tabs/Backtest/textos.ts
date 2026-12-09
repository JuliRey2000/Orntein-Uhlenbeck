/**
 * Textos de la pestaña «6. Backtest y riesgo» para la fase 4 (F.4): el avance por ventanas
 * (walk-forward, `AYUDAS_AVANCE`) y la comparación de β fijo frente a recalibrado
 * (`AYUDAS_COMPARACION_BETA`). Cada concepto sigue intuición → fórmula → ejemplo numérico.
 *
 * Los textos obligatorios (B.5 y C.5) repiten palabra por palabra los del backend
 * (`analysis/walkforward.py` y `RECALIBRATION_EXPLANATION`/`RECALIBRATION_POWER_NOTE`): el
 * alumno los lee antes de lanzar el cálculo, y la respuesta del servidor los vuelve a traer.
 * Las pestañas no se importan entre sí (G42), así que los de la recalibración se duplican aquí
 * (los mismos que `Estrategia/textos.ts`).
 *
 * Vocabulario del avance: «ventana de estimación» y «tramo de evaluación»; el tramo NUNCA se
 * llama «prueba» (la prueba fuera de muestra es otra cosa y sigue reservada para un estudio).
 */
import { formatEntero } from '@/lib/format';

// ------------------------------------------------------------------ avance por ventanas

/** Título de la sección (F.4): los dos términos en la primera mención. */
export const TITULO_AVANCE = 'Avance por ventanas (walk-forward)';

/** Observaciones de cada ventana de estimación (E, fijo en la v1: B.1). */
export const OBS_ESTIMACION = 504;
/** Observaciones de cada tramo de evaluación (V, fijo en la v1: B.1). */
export const OBS_EVALUACION = 126;
/** Paso entre ventanas (= V: tramos contiguos y sin solapes). */
export const PASO_AVANCE = 126;
/** Mínimo de observaciones de formación + validación: E + V. */
export const MINIMO_AVANCE = OBS_ESTIMACION + OBS_EVALUACION;

/** Número de ventanas y observaciones sin usar de un avance con n observaciones (B.1). */
export interface CuentaVentanas {
  /** n_ventanas = ⌊(n − E)/V⌋. */
  ventanas: number;
  /** r = (n − E) mod V: las observaciones más antiguas, que no se usan. */
  sinUsar: number;
}

/**
 * Ventanas ancladas al final: n_ventanas = ⌊(n − E)/V⌋ y r = (n − E) mod V. Devuelve null si
 * n < E + V (el servidor terminaría el trabajo con VENTANAS_INSUFICIENTES).
 */
export function contarVentanas(
  n: number,
  e: number = OBS_ESTIMACION,
  v: number = OBS_EVALUACION,
): CuentaVentanas | null {
  if (!Number.isFinite(n) || n < e + v) return null;
  const resto = Math.floor(n) - e;
  return { ventanas: Math.floor(resto / v), sinUsar: resto % v };
}

/** Nota obligatoria del rango (B.5), la misma que `RANGE_NOTE` del backend. */
export const NOTA_RANGO_AVANCE =
  'Las ventanas recorren solo formación y validación; el periodo de prueba sigue reservado.';

/** Nota del rango cuando la división no reserva prueba, la misma que `RANGE_NOTE_NO_TEST`. */
export const NOTA_RANGO_AVANCE_SIN_PRUEBA =
  'La división de esta configuración no reserva periodo de prueba (fracción de prueba 0): las ventanas recorren todos los datos cargados.';

/** Nota obligatoria sobre la selección (B.5), la misma que `SELECTION_REUSE_NOTE`. */
export const NOTA_SELECCION_AVANCE =
  'Si elegiste este par (o sus umbrales) mirando estos mismos datos, el avance no lo corrige: evalúa la re-estimación de α, β y el OU con reglas fijas, no el proceso completo de selección.';

/**
 * Texto obligatorio de potencia (B.5), el mismo que `power_note` del backend, con las
 * observaciones de la formación completa del par (si se conocen por el último análisis). Solo
 * dice «menos potencia» si la formación tiene más observaciones que la ventana (H68).
 */
export function textoPotenciaAvance(nFormacion: number | null | undefined): string {
  const conocida = typeof nFormacion === 'number' && Number.isFinite(nFormacion);
  if (conocida && nFormacion <= OBS_ESTIMACION) {
    const e = formatEntero(OBS_ESTIMACION);
    const comparacion = nFormacion === OBS_ESTIMACION ? 'tantas como' : 'más que';
    return (
      `Cada ventana estima con ${e} observaciones, ${comparacion} las ` +
      `${formatEntero(nFormacion)} de la formación completa: frente a ella no pierde potencia. ` +
      `Aun así, con ${e} observaciones la prueba de Engle–Granger (y la regla de validez del OU, ` +
      '0 < b < 1 y la ADF rechaza, que usa esa misma prueba) puede no detectar una relación ' +
      'real: una ventana «sin operar» no prueba que la relación se haya roto.'
    );
  }
  const frente = conocida
    ? `${formatEntero(nFormacion)} de la formación completa`
    : 'las de la formación completa';
  return (
    `Cada ventana estima con ${formatEntero(OBS_ESTIMACION)} observaciones, frente a ${frente}: ` +
    'la prueba de Engle–Granger (y la regla de validez del OU, 0 < b < 1 y la ADF rechaza, que ' +
    'usa esa misma prueba) tiene menos potencia. Más ventanas de un par cointegrado de verdad ' +
    'saldrán «sin operar», y esto no prueba que la relación se haya roto.'
  );
}

/**
 * Nota de selección de la API (`SELECTION_NOTE`, H28): la validación del par ya se usó para
 * elegirlo en un ranking. Se muestra antes de calcular si el par tiene `selection_record`.
 */
export function textoSeleccionRanking(nPares: number): string {
  return (
    `La validación de este par ya se usó para elegirlo en un ranking de ${formatEntero(nPares)} ` +
    'pares (puntaje con Sharpe de validación): es optimista. Solo la prueba de un estudio es una ' +
    'medida honesta.'
  );
}

/** Comienzo fijo de esa nota en las respuestas del servidor (para no repetirla). */
export const PREFIJO_NOTA_SELECCION = 'La validación de este par ya se usó para elegirlo';

/** Ayudas del avance por ventanas (F.4, `AYUDAS_AVANCE`). */
export const AYUDAS_AVANCE = {
  descripcion:
    'Repite la decisión del par varias veces a lo largo del tiempo: estima con una ventana de 504 observaciones, simula los 126 días siguientes con esos parámetros fijos y avanza 126 días. Solo dentro de formación y validación.',
  intuicion:
    'El backtest normal estima una sola vez, con la formación, y simula la validación con esos parámetros. El avance por ventanas (walk-forward) repite ese proceso: en cada ventana vuelve a elegir la dirección y a estimar α, β y el OU con las 504 observaciones anteriores (unos dos años de bolsa) y simula el medio año siguiente sin re-estimar nada. Así se ve qué habría dado la regla «re-estimar cada seis meses» en distintos periodos, y cuánto cambian los parámetros de una ventana a otra.',
  formulaVentanas: String.raw`n_{\text{ventanas}} = \left\lfloor \frac{n - E}{V} \right\rfloor,\qquad r = (n - E) \bmod V,\qquad E = 504,\ V = 126`,
  etiquetaFormulaVentanas:
    'El número de ventanas, n_ventanas, es la parte entera de n menos E, dividido entre V; las r observaciones que sobran, las más antiguas, no se usan',
  formulaVentanaK: String.raw`\text{estimación}_k = [\,r + (k-1)V,\ r + (k-1)V + E\,),\qquad \text{evaluación}_k = [\,r + (k-1)V + E,\ r + kV + E\,)`,
  etiquetaFormulaVentanaK:
    'La ventana de estimación k empieza r más k menos uno por V observaciones después del inicio y dura E; su tramo de evaluación son las V observaciones siguientes',
  ejemploVentanas:
    'Ejemplos: con n = 1.200 observaciones de formación + validación, (1.200 − 504)/126 = 696/126 ≈ 5,52, así que hay 5 ventanas y r = 696 − 5·126 = 66 observaciones sin usar; con n = 2.320, 14 ventanas y r = 52; con n = 629 no hay ninguna: hacen falta al menos 504 + 126 = 630.',
  fijos:
    'E = 504, V = 126 y el paso de 126 son fijos: no se pueden editar. Si se pudieran cambiar, se podrían probar tamaños de ventana sobre los mismos datos hasta encontrar uno favorable, sin dejar rastro: sería otra forma de optimizar con la validación.',
  estimacion:
    'Ventana de estimación: las 504 observaciones con las que se decide. Se elige de nuevo la dirección (salvo que el análisis la fije), se estiman α y β por MCO, se calcula el spread y se ajusta el OU con la misma regla que el análisis del par (m = 2: las dos direcciones de este par).',
  evaluacion:
    'Tramo de evaluación: las 126 observaciones siguientes, simuladas con los parámetros ya estimados. Ningún dato del tramo interviene en la decisión de su ventana.',
  sinOperar:
    'Si el OU de la ventana no es válido (o hay una causa que bloquea la estrategia), la ventana no opera: su tramo aporta días con PnL 0 y se muestra la causa. Sin OU válido no hay vida media ni bandas.',
  ilustrativa:
    'Un estado ⚠️ no impide operar (como en el análisis del par), pero la ventana se marca como ilustrativa, con sus causas.',
  direccion:
    'La dirección se elige de nuevo en cada ventana, así que el dependiente (y) y el independiente (x) pueden intercambiarse de una ventana a otra. Las columnas «Dependiente (y)» e «Independiente (x)» lo dicen en cada fila; las cantidades q_y y q_x se refieren a los activos de su ventana.',
  finDeVentana:
    'Cada tramo cierra la posición abierta en su último cierre (motivo «fin de ventana») y no deja resultados no realizados. En sus últimas observaciones no se abren posiciones nuevas, para no pagar una ida y vuelta de un solo día.',
  capital:
    'Cada tramo empieza sin posición y con el capital inicial (el stop monetario usa ese capital). La curva agregada suma el PnL neto de los tramos, sin reinvertir: capital_t = C₀ + Σ PnL neto hasta t.',
  formulaAgregado: String.raw`r_t = \frac{\text{PnL neto}_t}{C_0},\qquad \text{rend. anualizado} = \bar r \cdot 252,\qquad \text{Sharpe} = \frac{\bar r}{s_r}\,\sqrt{252}`,
  etiquetaFormulaAgregado:
    'El rendimiento diario del agregado es el PnL neto del día entre el capital inicial; el rendimiento anualizado es la media por 252, sin capitalizar; el Sharpe es la media entre la desviación típica, por la raíz de 252',
  ejemploAgregado:
    'Ejemplo: con C₀ = 10.000, un día con PnL neto de +25 da r_t = 25/10.000 = 0,25 %. Si los tramos suman +724 de PnL neto, el capital final agregado es 10.724 y el rendimiento total, 7,24 %. Dentro de cada ventana, en cambio, las métricas se calculan como en el backtest normal.',
  noEsLaPrueba:
    'No es la prueba fuera de muestra: las ventanas recorren solo formación y validación, que ya usaste para analizar el par y elegir la estrategia. La prueba sigue reservada para un estudio, donde se ejecuta una sola vez.',
  sinUsar:
    'Las ventanas se anclan al final del rango (el último día de la validación) para cubrir las fechas más recientes; las observaciones más antiguas que no completan un tramo no se usan, y el resultado lo dice.',
  recalibracion:
    'El avance ya re-estima α y β en cada ventana, así que no se combina con la recalibración de β de «5. Estrategia» (la API rechaza la combinación: RECALIBRACION_NO_DISPONIBLE_EN_AVANCE). Desactívala para usar el avance; la comparación de β fijo frente a recalibrado está en su propia sección.',
  analisisIncompatible:
    'Cada ventana del avance estima con 504 observaciones: el mínimo de formación y la ventana de estabilidad del análisis no pueden superarlo (la API rechazaría la configuración: CONFIGURACION_ANALISIS_INVALIDA). Cámbialos en «3. Cointegración».',
  exportar:
    'La descarga vuelve a calcular el avance en el servidor (alrededor de un segundo por cada diez ventanas) y genera un ZIP con LEEME.txt, ventanas.csv, diario.csv, operaciones.csv y avance_config.json.',
} as const;

/**
 * Explicación de cada error del avance (B.6) junto al mensaje de la API: qué significa y qué
 * puede hacer el alumno. Los tres primeros son errores del trabajo; el resto, 400 síncronos.
 */
export const EXPLICACION_ERRORES_AVANCE: Readonly<Record<string, string>> = {
  VENTANAS_INSUFICIENTES:
    'El avance necesita al menos 504 + 126 = 630 observaciones de formación + validación. Carga un periodo más largo en «1. Universo y datos» o reduce la fracción de prueba del análisis: la prueba nunca entra en el avance.',
  PERIODO_DE_PRUEBA_RESERVADO:
    'Un estudio pendiente reservó como prueba fechas que este avance recorrería. Ejecuta antes la prueba de ese estudio (o bórralo) y vuelve a lanzar el avance.',
  DIVISION_INCOHERENTE:
    'La división congelada de la configuración (por ejemplo, la que trae un par abierto desde el ranking) no coincide con las fechas de los datos cargados del par. Vuelve a cargar la configuración o deja que el laboratorio calcule la división con los parámetros del análisis.',
  RECALIBRACION_NO_DISPONIBLE_EN_AVANCE: AYUDAS_AVANCE.recalibracion,
  CONFIGURACION_ANALISIS_INVALIDA: AYUDAS_AVANCE.analisisIncompatible,
  PRUEBA_SOLO_EN_ESTUDIO:
    'La prueba fuera de muestra solo se ejecuta dentro de un estudio; el avance nunca la incluye.',
};

// ------------------------------------------------------- β fijo frente a recalibrado

/**
 * Texto obligatorio «no es un único OU» (C.5), el mismo que `RECALIBRATION_EXPLANATION` del
 * backend, con la frecuencia de recalibración.
 */
export function textoNoEsUnUnicoOU(every: number): string {
  return (
    `Con β recalibrado, el spread se redefine cada ${formatEntero(every)} días: ` +
    'X_t = f(y_t) − α_k − β_k·f(x_t). Cada tramo tiene su propio OU (μ_k, σ_eq,k, λ_k), así que ' +
    'la serie completa no es un único proceso OU de parámetros constantes: la vida media, las ' +
    'bandas y σ_eq de la pestaña 4 se refieren al spread con β fijo de formación. Recalibrar ' +
    'adapta β a lo que pase, también a una relación que se está rompiendo, y cada ajuste paga ' +
    'costes de rebalanceo.'
  );
}

/**
 * Ventana más larga (en observaciones) para la que la nota de potencia dice «Con tan pocas»: la de la
 * medición publicada (`SHORT_WINDOW_MAX` del backend). Con más, el ADF gana potencia (decisión H83).
 */
export const VENTANA_CORTA_MAX = 252;

/**
 * Texto obligatorio de potencia de la ventana de cada recalibración (C.5), el mismo que
 * `recalibration_power_note` del backend: con más de 252 observaciones no dice «Con tan pocas» (H83).
 */
export function textoPotenciaTramos(window: number): string {
  if (window > VENTANA_CORTA_MAX) {
    return (
      `Potencia. Cada β de la recalibración se estima con las ${formatEntero(window)} observaciones ` +
      'anteriores a su tramo de recalibración. Con más de 252, la prueba ADF gana potencia: con un OU ' +
      'verdadero de vida media de 14 días, rechaza la raíz unitaria en un tercio de las ventanas de 252 ' +
      'y en el 82 % de las de 504. Aun así, la regla no cambia con la ventana: un tramo de recalibración ' +
      'solo exige 0 < b̂ < 1 y el ADF de su ventana se muestra sin decidir. La otra cara: un tramo de ' +
      'recalibración válido no prueba que la relación siga viva. Con una relación rota, casi todos los ' +
      'tramos de recalibración siguen teniendo 0 < b̂ < 1. La evidencia de cointegración del par es la ' +
      'de la formación; la recalibración no la renueva.'
    );
  }
  return (
    `Potencia. Cada β de la recalibración se estima con las ${formatEntero(window)} observaciones ` +
    'anteriores a su tramo de recalibración. Con tan pocas, la prueba ADF tiene poca potencia: con ' +
    'un OU verdadero de vida media de 14 días, rechaza la raíz unitaria solo en un tercio de las ' +
    'ventanas de 252. Por eso un tramo de recalibración solo exige 0 < b̂ < 1 y el ADF de su ' +
    'ventana se muestra sin decidir. La otra cara: un tramo de recalibración válido no prueba que ' +
    'la relación siga viva. Con una relación rota, casi todos los tramos de recalibración siguen ' +
    'teniendo 0 < b̂ < 1. La evidencia de cointegración del par es la de la formación; la ' +
    'recalibración no la renueva.'
  );
}

/**
 * Paréntesis del ADF informativo en el resumen de los tramos, como `segments_summary` del backend:
 * «baja potencia» solo con 252 observaciones o menos (H83). Sin ventana conocida, solo «informativo».
 */
export function etiquetaAdfTramos(ventana: number | null | undefined): string {
  if (ventana === null || ventana === undefined) return 'informativo';
  return ventana > VENTANA_CORTA_MAX
    ? `informativo, con ${formatEntero(ventana)} observaciones`
    : `informativo, baja potencia con ${formatEntero(ventana)} observaciones`;
}

/** Ayudas de la comparación de β fijo frente a recalibrado (C.4). */
export const AYUDAS_COMPARACION_BETA = {
  descripcion:
    'Dos backtests de la validación del par actual con la misma estrategia y los mismos costes: uno con el β fijo de la formación y otro con β recalibrado. Muestra qué cambia (rebalanceos, costes y resultado); no elige un modo.',
  intuicion:
    'Con β fijo, el spread de la validación usa el β de la formación. Si la relación entre los precios cambia poco a poco, ese β se queda viejo y el spread se desplaza aunque no haya nada que corregir. Recalibrar vuelve a estimar α, β y el OU cada cierto tiempo con los datos más recientes (sin mirar el futuro) y, con una posición abierta, ajusta la pierna x al β nuevo.',
  formulaRebalanceo: String.raw`q_x^{*} = -\beta_k\, q_y\, \frac{P_y}{P_x},\qquad \text{coste del ajuste} = (c + s)\,\lvert \Delta q_x \rvert\, P_x`,
  etiquetaFormulaRebalanceo:
    'Con spread logarítmico, la cantidad objetivo de la pierna x es menos beta del tramo por la cantidad de y por el precio de y entre el de x; el ajuste paga comisión más slippage sobre el nocional de la diferencia',
  ejemploRebalanceo:
    'Ejemplo: con q_y = 100 acciones, P_y = 50 y P_x = 40, pasar de β = 1,00 a β = 1,04 cambia q_x* de −125 a −130 acciones: Δq_x = −5, un nocional de 5·40 = 200. Con comisión de 5 pb y slippage de 5 pb, el ajuste cuesta 200 · 0,0010 = 0,20.',
  rebalanceos:
    'Cada rebalanceo ajusta la pierna x al β nuevo con una posición abierta y paga comisión y slippage. Esos costes ya están dentro de los costes totales y del PnL neto del modo recalibrado; aquí se muestran aparte.',
  lectura:
    'Cómo leerla: «Diferencia» es recalibrado − fijo. Una diferencia, positiva o negativa, en una sola validación no dice qué modo conviene: con pocas operaciones puede ser azar, y la validación ya se usó para elegir la estrategia. La única medida honesta es la prueba de un estudio, una sola vez.',
  parametros:
    'Se usan la ventana y la frecuencia de «5. Estrategia» si la recalibración está activada; si no, los valores por defecto (ventana 252, cada 21). La estrategia no cambia: son dos backtests aparte.',
  soloValidacion:
    'Solo la validación: la formación usa siempre el β fijo (sería igual en los dos modos) y la prueba se reserva para un estudio.',
  graficoBeta:
    'β vigente cada día con la recalibración (escalones: cambia el día siguiente a cada recalibración) y, en línea discontinua, el β fijo de la formación. Un solo eje.',
  graficoCapital:
    'Capital neto de la validación en los dos modos, con el mismo capital inicial y después de todos los costes.',
  tramos:
    'Cada fila es una recalibración k (k = 0: estimada con el último día de la formación). Un tramo es válido si 0 < b̂ < 1; el ADF del tramo se informa sin decidir. μ_k, σ_eq,k, λ_k y la vida media solo se muestran en los tramos válidos.',
  zMovil:
    'No disponible con el z móvil: con β recalibrado, z se calcula por tramos con μ_k y σ_eq,k de cada tramo (la API rechaza la combinación: RECALIBRACION_CON_Z_MOVIL). Vuelve al z fijo en «5. Estrategia» para comparar.',
} as const;
