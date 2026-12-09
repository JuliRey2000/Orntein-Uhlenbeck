/**
 * Textos fijos de la pestaña «5. Estrategia» de la fase 4: la recalibración de β (sección C.5
 * del diseño, decisiones H18 y H32) y el ajuste de umbrales solo con la validación (sección D,
 * decisiones H20, H28 y H33). Siguen el orden intuición → fórmula → ejemplo numérico.
 *
 * Los textos con números de un resultado concreto (notas, causas, cifras de la rejilla) vienen
 * de la API y se muestran tal cual. Los ejemplos de aquí son los de docs/MATEMATICAS.md
 * (§10.1, §10.2 y §16.4), que el backend comprueba en sus pruebas.
 */
import { formatEntero } from '@/lib/format';

// ---------------------------------------------------------------- recalibración de β

/**
 * Texto obligatorio «no es un único OU» (C.5), el mismo que `RECALIBRATION_EXPLANATION` del
 * backend, con la frecuencia elegida.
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
 * Texto obligatorio de potencia de la ventana de cada recalibración (C.5, análogo a B.5), el mismo que
 * `recalibration_power_note` del backend con la ventana elegida: con más de 252 observaciones no dice
 * «Con tan pocas» (H83).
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

/** Tarjeta «β fijo o recalibrado» (F.1): ayudas, intuición, fórmula y ejemplos. */
export const AYUDAS_BETA = {
  tarjeta:
    'Por defecto, el backtest usa el β estimado en la formación (fijo). Recalibrarlo es una regla de ejecución opcional de la validación y la prueba; el análisis de las pestañas 3 y 4 no cambia.',
  activar:
    'Cada «Recalibrar cada» observaciones se vuelven a estimar α, β y el OU del spread con las últimas «Ventana» observaciones (solo datos ya conocidos). Se aplica a la validación y a la prueba de un estudio; la formación usa siempre el β fijo.',
  window:
    'Observaciones de cada estimación (MCO de α y β y OU del tramo). Por defecto 252 (un año de negociación): una ventana más larga hace β más estable, pero tarda más en seguir un cambio real.',
  every:
    'Cada cuántas observaciones se recalibra β (por defecto 21, un mes de negociación). Como mucho, la ventana. Cada recalibración con una posición abierta ajusta la pierna x y paga costes.',
  intuicion:
    'Con β fijo, el spread de la validación y de la prueba usa el β de la formación. Si la relación entre los precios cambia poco a poco, ese β se queda viejo y el spread se desplaza aunque no haya ninguna desviación que corregir. Recalibrar vuelve a estimar β cada cierto tiempo con los datos más recientes, sin mirar el futuro.',
  formulaEstimacion: String.raw`\text{MCO en } [t_k - w + 1,\ t_k] \;\Rightarrow\; \alpha_k,\ \beta_k,\ \mu_k,\ \sigma_{eq,k}`,
  formulaSpread: String.raw`t_k < t \le t_{k+1}:\quad X_t = f(y_t) - \alpha_k - \beta_k f(x_t),\qquad z_t = \frac{X_t - \mu_k}{\sigma_{eq,k}}`,
  etiquetaFormula:
    'En cada recalibración k se estiman α, β y el OU con las w observaciones hasta t_k; del día siguiente hasta la próxima recalibración, el spread y su z usan esos parámetros',
  validez:
    'Un tramo es válido si su OU tiene 0 < b̂ < 1 (como en la estabilidad del OU). El ADF del tramo se calcula y se informa, pero no decide. Un tramo no válido cierra la posición (salida «recalibración de β») y no deja entrar mientras dure.',
  rebalanceo:
    'Con una posición abierta, al cierre del primer día de un tramo nuevo se decide el ajuste al β nuevo, que se ejecuta al cierre siguiente, como toda orden del backtest: se mantiene la pierna dependiente (y) y se ajusta la independiente (x) a q_x* = −β_k·q_y·P_y/P_x (spread logarítmico; −β_k·q_y con spread en precios). Ese primer día, z ya usa β_k pero la cobertura sigue siendo la del tramo anterior. Cada ajuste paga comisión y slippage sobre |Δq_x|·P_x, y el backtest lo muestra aparte («rebalanceos»).',
  requisito:
    'Solo se aplica si el par tiene permiso para operar con el análisis de formación (OU válido y ninguna causa que bloquee la estrategia). La evidencia de cointegración y la validez del OU del par siguen siendo las de la formación.',
  noEnAvance:
    'No está disponible en el avance por ventanas (walk-forward): cada ventana ya vuelve a estimar todo con sus 504 observaciones.',
  ejemplo:
    'Ejemplo con datos SINTÉTICOS (SINT-RUP, docs/MATEMATICAS.md §10.1), solo con la validación: el β verdadero pasa de 1,0 a 1,4 el 2022-04-25, cuando faltan 75 de las 300 sesiones de la validación, con σ_eq ≈ 0,0089. Con β fijo (1,0014), un movimiento del 10 % en x añade 0,4·ln 1,1 ≈ 0,0381 al spread, unas 4,26 σ_eq (más que el stop de 3,5): en la validación, el |z| máximo llega a 3,68 y una de sus 5 operaciones termina por el stop en z. Con β recalibrado (ventana 252, cada 21), la validación tiene 15 tramos válidos con β_k entre 0,95 y 1,07 y σ_eq,k entre 0,0080 y 0,0099 (15 OU distintos, no uno). β_k apenas empieza a subir en el último tramo, porque la ventana de 252 tarda meses en llenarse de datos posteriores al cambio: el |z| máximo es 3,61 y también una operación termina por el stop en z. Aquí la validación casi no distingue los dos modos, y la prueba no sirve para desempatar: se evalúa una sola vez, en un estudio, con el modo elegido antes de verla. Ejecutar la prueba del mismo par y periodo con β fijo y después con β recalibrado marca el segundo estudio como «prueba contaminada».',
  tablaPotencia:
    'Medido con 300 réplicas simuladas (docs/MATEMATICAS.md §10.2): con un OU verdadero de vida media 13,9 días y ventanas de 252, el ADF del tramo rechaza en el 33 % de los tramos, pero el 100 % cumple 0 < b̂ < 1. Sin reversión (relación rota), el 99 % de los tramos sigue cumpliendo 0 < b̂ < 1.',
  zMovil:
    'No disponible con el z móvil: con β recalibrado, z se calcula por tramos con μ_k y σ_eq,k de cada tramo, que ya definen su escala (la API rechaza la combinación: RECALIBRACION_CON_Z_MOVIL). Para activarla, vuelve al z fijo.',
  zMovilBloqueado:
    'El z móvil no está disponible mientras β se recalibra: el z por tramos ya define la escala. Desactiva antes la recalibración.',
  conflicto:
    'La configuración combina el z móvil con β recalibrado, y la API la rechazaría (RECALIBRACION_CON_Z_MOVIL). Desactiva la recalibración o vuelve al z fijo.',
} as const;

// ---------------------------------------------------------------- rejilla de umbrales

/** Nombre de la celda del mayor valor (D.2): nunca «óptima». Coincide con la API. */
export const ETIQUETA_MAYOR = 'mayor Sharpe de validación en la rejilla';

/** Marca de las celdas con menos de 10 operaciones (muestra insuficiente). Coincide con la API. */
export const ETIQUETA_INSUFICIENTE = 'n < 10';

/**
 * Comienzo fijo de la nota del servidor que suma la selección por un ranking al aviso de K
 * (`GRID_SELECTION_NOTE`, H28). Solo se busca si la configuración evaluada trae
 * `selection_record`.
 */
export const PREFIJO_NOTA_SELECCION_RANKING =
  'Además, esta validación ya se usó para elegir el par en un ranking';

/** La misma nota, por si el servidor no la enviara con ese texto (mismas palabras que la API). */
export function textoSeleccionRanking(nPares: number): string {
  return (
    `${PREFIJO_NOTA_SELECCION_RANKING} de ${formatEntero(nPares)} pares: la rejilla vuelve a ` +
    'usarla, y el sesgo se acumula.'
  );
}

/** Sección «Ajuste de umbrales con la validación» (F.4, `AYUDAS_REJILLA`). */
export const AYUDAS_REJILLA = {
  descripcion:
    'Prueba varias combinaciones de entrada, salida y stop SOLO en la validación y muestra su Sharpe. Nunca cambia la estrategia sola: usar unos umbrales es una decisión tuya, con confirmación, y queda registrada.',
  intuicion:
    'Si pruebas K combinaciones de umbrales y te quedas con la de mayor Sharpe de validación, ese máximo sale alto aunque ninguna combinación tenga ventaja real: entre muchos intentos, el azar produce alguno bueno. Por eso la validación de unos umbrales elegidos así es optimista, y la única medida honesta es la prueba de un estudio, que se ejecuta una vez.',
  formulaSe: String.raw`SE \approx \frac{1}{\sqrt{\text{años de validación}}}`,
  formulaMax: String.raw`E[\max] = SE \cdot E[\text{máx de } K \text{ normales}],\quad E[\text{máx de } K \text{ normales}] = \int x\,K\,\varphi(x)\,\Phi(x)^{K-1}\,dx`,
  etiquetaFormula:
    'El error estándar del Sharpe anualizado es aproximadamente uno entre la raíz de los años de validación; el máximo esperado por azar de K Sharpe independientes sin señal es ese error por el máximo esperado de K normales estándar',
  ejemplo:
    'Ejemplo (docs/MATEMATICAS.md §16.4): una validación de 300 sesiones son 1,19 años, así que SE = 1/√1,19 ≈ 0,92. Con la rejilla por defecto, K = 5 × 4 = 20 y E[máx de 20 normales] = 1,8675: un Sharpe de validación de ≈ 1,7 es lo que daría el azar en promedio. Es una cota superior orientativa, porque las celdas vecinas se parecen mucho.',
  soloValidacion:
    'Cada celda simula solo la validación, con α, β, μ y σ_eq de la formación (el z no cambia entre celdas). La prueba nunca se simula aquí.',
  valores:
    'Valores separados por punto y coma, con coma decimal: «1,5; 1,75; 2». Entrada: de 1 a 8 valores > 0. Salida: de 1 a 6 valores ≥ 0. Stop: de 1 a 4 valores > 0, o vacío para usar el stop actual. Las combinaciones que no cumplen salida < entrada < stop se omiten y no cuentan en K.',
  entrada: 'Valores de |z| para abrir una posición (de 1 a 8, mayores que 0, sin repetir).',
  salida: 'Valores de |z| para la salida normal (de 1 a 6, mayores o iguales que 0, sin repetir).',
  stop: 'Valores del stop en z (de 1 a 4, mayores que 0, sin repetir). Vacío = el stop actual de la estrategia.',
  mapa: 'Cada celda es una combinación: su color y su número son el Sharpe neto de la validación (rojo negativo, azul positivo, gris cerca de 0). Las celdas con trama tienen menos de 10 operaciones («n < 10»): muestra insuficiente.',
  mayor:
    'La celda con el mayor Sharpe de validación entre las que tienen al menos 10 operaciones cerradas. Si empatan, la más cercana a los umbrales actuales (|Δentrada| + |Δsalida| + |Δstop|) y, después, la primera en el orden de la rejilla. Lo decide el servidor. No es un umbral «correcto».',
  procedencia:
    'Unos umbrales elegidos con la rejilla dejan registrada su procedencia: el par en el que se ajustaron, K y la celda. Viaja con la configuración, el run_config.json, los estudios y el ranking, y el servidor añade un aviso: en el par donde se ajustaron, que su validación es optimista; en otro par, que los umbrales se eligieron con la validación de aquel y no son los de partida.',
  restaurar:
    'Devuelve entrada, salida y stop a los valores por defecto (2; 0,5; 3,5) y borra la procedencia de la rejilla. El resto de la estrategia no cambia.',
  nuncaSola:
    'La rejilla nunca cambia la estrategia por sí sola. «Usar estos umbrales» pide confirmación, cambia entrada, salida y stop y registra la procedencia.',
} as const;

/** Textos del diálogo de confirmación de «Usar estos umbrales» (D.3). */
export const TEXTOS_DIALOGO = {
  titulo: '¿Usar estos umbrales en la estrategia?',
  confirmar: 'Usar estos umbrales',
  registro:
    'Se registrará su procedencia: los umbrales se eligieron con la validación de este par. Cualquier backtest de este par con ellos mostrará el aviso de validación optimista, también si después los editas a mano; en otro par, el aviso dirá que se eligieron con la validación de este y que no son los de partida.',
  sustituye: 'Sustituye la procedencia anterior',
  insuficiente:
    'Esta celda tiene menos de 10 operaciones cerradas en la validación: muestra insuficiente para conclusiones estadísticas.',
  backtest:
    'El backtest anterior se borra: vuelve a ejecutarlo en «6. Backtest y riesgo» con los umbrales nuevos.',
  contaminacion:
    'La prueba de este estudio ya se ejecutó: cambiar los umbrales la contamina de forma permanente (también en sus exportaciones). Sus resultados dejarían de ser una evaluación fuera de muestra.',
  soloProcedencia:
    'El estudio ya tiene estos mismos umbrales: solo se actualiza su procedencia, que por sí sola no contamina la prueba.',
  yaContaminado: 'La prueba de este estudio ya está contaminada (marca permanente).',
} as const;
