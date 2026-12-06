# Guía del alumno: el laboratorio en 15 minutos

> **Herramienta educativa. No constituye asesoría de inversión. Resultados
> históricos y simulados no garantizan resultados futuros.**

Esta guía recorre las 9 pestañas del laboratorio en unos 15 minutos. Primero con un
par **SINTÉTICO** (≈ 10 minutos, funciona sin internet), cuya respuesta conocemos de
antemano porque lo genera el propio laboratorio; después con **KO/PEP** (Coca-Cola y
PepsiCo, ≈ 5 minutos), con precios históricos de Yahoo Finance.

En cada paso encontrarás tres cosas:

- **Haz**: qué pulsar.
- **Mira**: en qué fijarte y cómo leerlo.
- **No concluyas**: lo que esa pantalla **no** demuestra. Es la parte más importante:
  el laboratorio está pensado para enseñar cuándo la estrategia **no** aplica.

Los números de los ejemplos corresponden al par SINTÉTICO con la semilla 7 y a los
valores por defecto. Si cambias algún parámetro, tus números serán otros.

---

## Antes de empezar (1 minuto)

Arranca el laboratorio de una de estas dos formas (detalles en el
[README](../README.md#inicio-rápido)):

| Cómo | Comando | Abre |
|---|---|---|
| Con Docker | `docker compose up --build` | <http://localhost:8080> |
| Sin Docker | `make dev` (o `node frontend/scripts/dev.mjs`) | <http://localhost:5173> |

Comprueba tres cosas en la parte de arriba de la página:

1. El aviso educativo, siempre visible en todas las pestañas.
2. «API conectada» en la cabecera. Si pone otra cosa, la API no está en marcha.
3. Las 9 pestañas numeradas. Puedes moverte entre ellas con el ratón o con las
   flechas ← → del teclado; lo que hagas en una pestaña se conserva al pasar a otra.

---

## Parte 1. Un par SINTÉTICO, sin internet (≈ 10 minutos)

### 1. Universo y datos (1 minuto)

**Haz:** en «Universo y datos», elige la vista **Generar SINTÉTICO**. Deja el escenario
«cointegrado» y la semilla 7, y pulsa **Generar par SINTÉTICO**.

**Mira:**

- La banda violeta **SINTÉTICO** que aparece en toda la página y la etiqueta junto al
  par. Está ahí para que nunca confundas estos datos con precios históricos; las
  descargas también llevan el prefijo `SINTETICO_`.
- La ficha de cada serie (A y B): 1.500 observaciones desde 2018-01-01, sin fecha de
  descarga («No aplica»), con la semilla con la que se generaron.
- El informe de validación: huecos, duplicados, precios no positivos y saltos
  extremos. El laboratorio **no rellena** los días sin negociación; los informa.

**No concluyas:** que estas series «se parecen» a dos acciones reales. Son un
experimento de laboratorio: sabemos que su spread sigue un proceso de
Ornstein–Uhlenbeck porque así se generó (λ verdadera = 0,1 por día).

### 2. Correlaciones (1 minuto)

**Haz:** abre «2. Correlaciones».

**Mira:** los mapas de calor de Pearson y Spearman de los **rendimientos** (no de los
precios) y el número de observaciones con el que se calcula cada correlación. Se
calculan solo con la formación y la validación: el periodo de prueba aparece
sombreado y sin datos, porque está reservado (solo se abre desde un estudio). Si un
estudio que todavía no ejecutó su prueba la tiene antes (del par o de una serie que
añadas a la matriz), todo termina antes de ella: la nota de arriba dice qué estudio es y
los rótulos dicen «hasta el AAAA-MM-DD». El ejemplo pedagógico de la pestaña sigue la
misma regla; si ese estudio reserva fechas que el análisis del ejemplo necesitaría, esa
columna muestra solo la correlación (recortada y con la prueba sombreada) y explica por qué
no hay cointegración ni OU: prueba con otra semilla o ejecuta la prueba del estudio. En este par, la correlación de Pearson de los rendimientos es de unos 0,70; en las
ventanas móviles oscila alrededor de ese valor.

**No concluyas:** que una correlación alta implica que dos precios vuelven a una
relación estable. La correlación mide si los rendimientos se mueven juntos **día a
día**; la cointegración pregunta si una combinación de los **precios** vuelve a un
nivel. Son preguntas distintas: hay pares muy correlacionados que no están
cointegrados y pares cointegrados con correlación baja (el generador tiene un
escenario de cada uno para que lo compruebes).

### 3. Cointegración y ranking (2 minutos)

**Haz:** en «3. Cointegración y ranking», pulsa **Analizar el par**.

**Mira:**

- El **estado del par**. Siempre es uno de estos cinco:

  | Estado | Qué significa |
  |---|---|
  | ✅ Evidencia de cointegración en la ventana evaluada | La prueba rechaza «no hay cointegración» en la formación, tras corregir por pruebas múltiples. |
  | ⚠️ Evidencia insuficiente | La prueba no la rechaza: los datos no bastan para afirmar una relación estable. |
  | ⚠️ Supuestos dudosos | Hay indicios, pero algún supuesto del método no se cumple (p. ej., una serie que no parece integrada de orden 1). |
  | ⚠️ Resultado inestable entre ventanas | La relación aparece en unas ventanas de tiempo y desaparece en otras. |
  | ⛔ Datos insuficientes | No hay datos suficientes para hacer la prueba. |

  Con este par sale ✅. Fíjate en el texto: «en la ventana evaluada», no «para
  siempre».
- **La división de la muestra** 60/20/20, cronológica: formación (2018-01-01 a
  2021-06-11), validación (2021-06-14 a 2022-08-05) y prueba (2022-08-08 a
  2023-09-29), que aparece como **reservada**.
- **Engle–Granger en las dos direcciones** (A sobre B y B sobre A), con el p-value
  original y el **ajustado por Benjamini–Hochberg**: probar dos direcciones son dos
  pruebas, y sin corregir encontraríamos «evidencia» por azar más a menudo de lo que
  dice el 5 %.
- **La estabilidad por ventanas**: en 3 de las 11 ventanas de 252 días de la
  formación (27 %) la prueba no rechaza. El límite por defecto es un 40 % de las
  ventanas (una ventana que no se puede evaluar también cuenta como fallida); por
  encima, el estado sería «Resultado inestable entre ventanas».
- El panel lateral **«¿Por qué se descartó este par?»**: aquí no tiene causas de
  descarte. En la Parte 1b lo verás lleno.

**No concluyas:** que el par «funciona» ni que la relación seguirá en el futuro. Un ✅
dice que en esa ventana los datos son compatibles con una relación estable. Y el
periodo de prueba no se ha mirado: está reservado a propósito.

### 4. Spread y modelo OU (2 minutos)

**Haz:** abre «4. Spread y modelo OU».

**Mira:**

- **El spread** `X_t = ln A_t − α − β · ln B_t`, con α y β estimados solo en la
  formación (β = 1,0035; el verdadero es 1).
- **El ajuste OU.** Intuición: el spread se separa de su nivel y vuelve, y λ mide la
  velocidad de vuelta. Fórmula: la vida media es el tiempo que tarda en reducirse a
  la mitad una desviación, `t½ = ln 2 / λ`. Ejemplo: aquí λ = 0,09741 por día, así
  que `t½ = 0,6931 / 0,09741 ≈ 7,1` días de negociación. Con la λ verdadera (0,1)
  serían 6,9 días: la estimación se acerca, pero no es exacta.
- **μ**, la **referencia estadística del modelo** (el nivel al que el modelo dice que
  vuelve el spread), y **σ_eq**, la dispersión de equilibrio (0,02223).
- **El z-score** `z_t = (X_t − μ) / σ_eq`, con μ y σ_eq **fijos de la
  formación**: en validación no se recalculan con datos que aún no se conocían.
- El diagnóstico de residuos y la estabilidad de λ por ventanas.

**No concluyas:** que μ es un «valor justo» o un precio al que el spread «debe»
volver. Es un parámetro estimado de un modelo con supuestos (parámetros constantes,
sin cambios de régimen). Las bandas tratan λ, μ y σ como exactos, así que son más
estrechas de lo que deberían.

### 5. Estrategia (1 minuto)

**Haz:** abre «5. Estrategia». No cambies nada.

**Mira:** las reglas (entrar cuando |z| ≥ 2, salir cuando |z| ≤ 0,5, stop cuando
|z| ≥ 3,5), el tamaño de cada pierna y los costes (comisión de 5 pb, slippage de 5 pb,
préstamo de cortos y financiación). Ejemplo de la convención de ejecución: la señal se
calcula con el cierre del día t y se ejecuta al cierre de t+1; nunca se usa el precio
que provocó la señal.

**No concluyas:** que estos umbrales son «los buenos». Son valores por defecto para
aprender. Ajustarlos mirando el resultado de la prueba la contaminaría (ver el paso 6).

### 6. Backtest y riesgo (2 minutos)

**Haz:** en «6. Backtest y riesgo», pulsa **Ejecutar el backtest (formación y
validación)**.

**Mira:**

- La vista de **validación** primero (la de formación usa los mismos datos con los
  que se estimaron los parámetros: sus resultados son optimistas por construcción).
- Las métricas, cada una con su ayuda «?»: rendimiento, drawdown máximo, Sharpe
  (con rf = 0), número de operaciones, costes.
- En validación hay solo **2 operaciones**, y el laboratorio lo dice: «Muestra
  insuficiente para conclusiones estadísticas (menos de 10 operaciones)». Incluso con
  un par generado para revertir a la media, 300 días dan muy pocas operaciones.
- La sección **Estudio y prueba fuera de muestra**: la prueba solo se ejecuta dentro
  de un estudio, **una vez**, tras confirmarlo. Si después cambias la configuración y
  la repites, el estudio queda marcado como **PRUEBA CONTAMINADA**.

**No concluyas:** que un Sharpe o un rendimiento positivo en validación anticipa el
futuro. Con 2 operaciones no hay estadística posible; con datos SINTÉTICOS, además, el
resultado solo ilustra el mecanismo.

### 7. Simulación sintética (1 minuto)

**Haz:** abre «7. Simulación sintética». La simulación se hace sola al abrirla.

**Mira:** muchas trayectorias de un OU con los mismos parámetros, todas distintas.
En «Ejemplos para comparar», cambia de «Reversión moderada» (λ = 0,05; vida media
≈ 13,9 días) a «Reversión lenta» (λ = 0,004; ≈ 173 días): con λ pequeña, las
desviaciones tardan mucho en corregirse y en 252 días puede que ni se note la vuelta.

**No concluyas:** que el spread real seguirá alguna de esas trayectorias. Son
simulaciones SINTÉTICAS de un modelo; enseñan la variabilidad que el modelo admite, no
lo que va a pasar.

### 8. Exportación (1 minuto)

**Haz:** en «8. Exportación», pulsa **Descargar el ZIP del análisis** y después
**Generar el informe HTML**.

**Mira:** el ZIP (`SINTETICO_….zip`) trae los CSV, `run_config.json` (la configuración
exacta, con las instantáneas de datos y su hash), `LEEME.txt` y el informe HTML. El
informe se abre sin internet y lleva el aviso educativo y la etiqueta SINTÉTICO. Con el
`run_config.json`, «Reproducir un run_config.json» vuelve a dar los mismos resultados.

**No concluyas:** que un resultado reproducible es un resultado fiable. Reproducible
quiere decir que cualquiera obtiene los mismos números con los mismos datos; no dice
nada sobre si esos números se repetirán con datos nuevos.

### 9. Aprende (1 minuto)

**Haz:** abre «9. Aprende» y lee el tema 1 («Rendimientos, correlación,
cointegración y aptitud para OU») y el tema «Cuándo NO aplica».

**Mira:** cada concepto va de la intuición a la fórmula y a un ejemplo con números. Si
algo de los pasos anteriores no te quedó claro, aquí está explicado con calma.

### Parte 1b. El contraejemplo: un par que se descarta (1 minuto)

**Haz:** vuelve a «1. Universo y datos», genera un par SINTÉTICO con el escenario
«independientes» (dos paseos aleatorios sin relación) y analízalo en «3. Cointegración
y ranking».

**Mira:**

- El estado: **⚠️ Evidencia insuficiente**.
- El panel **«¿Por qué se descartó este par?»**, con todas las causas: la prueba no
  rechaza, demasiadas ventanas fallan y β cambia de signo entre ventanas. Cada causa
  dice si bloquea la simulación de la estrategia.
- En «4. Spread y modelo OU», el OU **no es válido** (no estacionario) y por eso **no
  se muestran** vida media, λ, μ, σ_eq ni bandas. Mostrarlos sería dar números a un
  modelo que los datos no respaldan.
- En «6. Backtest y riesgo», la estrategia queda bloqueada con su motivo.

**No concluyas:** que con más parámetros o más intentos «acabarás encontrando» la
relación. Probar muchas combinaciones hasta que una salga bien es exactamente el
error que la corrección por pruebas múltiples y la prueba reservada intentan evitar.

---

## Parte 2. KO/PEP, datos históricos (≈ 5 minutos)

Necesitas internet para descargar los precios de Yahoo Finance (fuente gratuita y no
oficial). Si no tienes conexión, descárgalos antes con `make fetch-example` y súbelos
con la vista «Subir un CSV» (los archivos quedan en `examples/data/real/`).

**Haz:**

1. En «1. Universo y datos», vista **Pares de ejemplo**, pulsa **Cargar este par** en
   «Coca-Cola / PepsiCo». Revisa la ficha de cada serie: precio **ajustado** por splits
   y dividendos, fecha de descarga e instantánea guardada en la caché (reproducir el
   análisis usará exactamente esos datos, sin volver a descargar).
2. En «3. Cointegración y ranking», pulsa **Analizar el par** y lee el estado y el
   panel «¿Por qué se descartó este par?».
3. En «4. Spread y modelo OU», mira si el OU es válido y, si lo es, la vida media.
4. En «6. Backtest y riesgo», ejecuta el backtest y mira la vista de validación.

**Mira:**

- Que la descripción del ejemplo dice «compruébalo, no lo asumas»: ningún ejemplo del
  laboratorio se da por cointegrado. El resultado depende del rango de fechas y puede cambiar si
  lo cambias.
- Con datos reales es habitual ver «⚠️ Resultado inestable entre ventanas» o
  «⚠️ Evidencia insuficiente»: con 252 observaciones por ventana, Engle–Granger tiene
  poca potencia y las relaciones reales cambian con el tiempo.
- El número de operaciones en validación y los costes frente al resultado bruto.
- La diferencia con el par SINTÉTICO: allí sabíamos que la relación existía; aquí no
  sabemos nada de antemano.

**No concluyas:**

- Que el par «funciona» o «no funciona» en general: el estado habla de la ventana
  evaluada y con estos parámetros.
- Que KO/PEP es un buen candidato porque son «empresas parecidas»: la intuición
  económica sirve para elegir qué probar, no para saltarse la prueba.
- Nada sobre operaciones reales: el laboratorio no modela impacto de mercado,
  disponibilidad de títulos para préstamo ni impuestos.

---

## Resumen: lo que nunca debes concluir

1. **Correlación no es cointegración.** Una correlación alta de rendimientos no dice
   que los precios vuelvan a una relación estable.
2. **✅ no es una garantía.** Es evidencia en la ventana evaluada, tras corregir por
   pruebas múltiples, nada más.
3. **μ no es un valor justo.** Es la referencia estadística del modelo.
4. **Sin OU válido no hay vida media ni bandas.** Si el laboratorio no las muestra, es
   porque los datos no las respaldan.
5. **Menos de 10 operaciones no permite conclusiones estadísticas.**
6. **La prueba se mira una sola vez.** Ajustar después de mirarla la contamina.
7. **SINTÉTICO no es histórico.** Sirve para aprender el método con la respuesta
   conocida.

Para profundizar: [`MATEMATICAS.md`](MATEMATICAS.md) (todas las fórmulas con
ejemplos), la pestaña «9. Aprende» y las decisiones de diseño en
[`DECISIONS.md`](DECISIONS.md).

---

> **Herramienta educativa. No constituye asesoría de inversión. Resultados
> históricos y simulados no garantizan resultados futuros.**
