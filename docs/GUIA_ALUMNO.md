# Guía del alumno: el laboratorio en 20 minutos

> **Herramienta educativa. No constituye asesoría de inversión. Resultados
> históricos y simulados no garantizan resultados futuros.**

Esta guía recorre las 9 pestañas del laboratorio en unos 20 minutos. Primero con un
par **SINTÉTICO** (≈ 10 minutos, funciona sin internet), cuya respuesta conocemos de
antemano porque lo genera el propio laboratorio; después con **KO/PEP** (Coca-Cola y
PepsiCo, ≈ 5 minutos), con precios históricos de Yahoo Finance; y por último con un
**universo SINTÉTICO** de 14 series (≈ 5 minutos, sin internet), para ver qué cambia
cuando se busca un par entre muchos: el ranking, el avance por ventanas, la rejilla de
umbrales y la recalibración de β.

En cada paso encontrarás tres cosas:

- **Haz**: qué pulsar.
- **Mira**: en qué fijarte y cómo leerlo.
- **No concluyas**: lo que esa pantalla **no** demuestra. Es la parte más importante:
  el laboratorio está pensado para enseñar cuándo la estrategia **no** aplica.

Los números de los ejemplos corresponden al par SINTÉTICO y al universo SINTÉTICO de
demostración, los dos con la semilla 7, y a los valores por defecto. Si cambias algún
parámetro, tus números serán otros.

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

## Parte 3. Un universo SINTÉTICO: ranking, avance y umbrales (≈ 5 minutos)

Hasta aquí has analizado un par que ya habías elegido. En la práctica se busca un par
entre muchos, y buscar tiene un precio: cuantos más intentos, más «descubrimientos»
aparecen por azar, y lo que se usó para elegir deja de servir para medir. Esta parte
enseña ese precio. Todo es **SINTÉTICO** y funciona **sin internet**: puedes hacerla
justo después de la Parte 1.

El universo de demostración tiene 14 series (`SINT-UNI-01` a `SINT-UNI-14`, 1.500
observaciones desde 2018-01-01). El generador construyó 8 de sus 91 pares cointegrados;
el resto no lo está. Esa verdad se mira **después** del ranking, no antes.

### 3.1 El ranking del universo (1,5 minutos)

**Haz:** en «3. Cointegración y ranking», baja hasta **Ranking del universo**. Pulsa
**Universo SINTÉTICO de demostración (14 series)** y después **Calcular el ranking**.
Tarda unos segundos (la pantalla da una estimación antes de empezar). Si recargas la
página mientras calcula, al volver la sección sigue ese mismo ranking, con su progreso y
**Cancelar**: el servidor calcula uno a la vez.

**Mira:**

- **La familia.** «Benjamini–Hochberg, m = 2 × 91 = 182 pruebas»: las dos direcciones
  de los 91 pares se corrigen juntas. Con un solo par, m = 2; aquí, el mismo p-value
  tiene que ser mucho más pequeño para contar. Rechazan 14 pruebas (7 pares).
- **La tabla.** Solo entran los pares ✅ con OU válido, ordenados por un puntaje de seis
  componentes (cointegración, estabilidad, vida media, calidad del OU, costes y
  validación) con pesos visibles, **nunca por el PnL**:

  | Puesto | Par | Puntaje | Sharpe (validación) | Operaciones (validación) |
  |---|---|---|---|---|
  | 1 | SINT-UNI-02 / SINT-UNI-06 | 0,885 | 1,97 | 6 |
  | 2 | SINT-UNI-06 / SINT-UNI-08 | 0,834 | 0,59 | 1 |
  | 3 | SINT-UNI-02 / SINT-UNI-08 | 0,790 | 0,96 | 4 |
  | 4 | SINT-UNI-03 / SINT-UNI-04 | 0,783 | 1,53 | 4 |
  | 5 | SINT-UNI-05 / SINT-UNI-09 | 0,677 | 0,00 | 7 |

  Ninguna fila llega a 10 operaciones en la validación: todas son «muestra
  insuficiente».
- **El puntaje, desglosado.** Marca «Mostrar el desglose del puntaje en la tabla
  (s₁…s₆)». Ejemplo, fila 1: s = (1; 1; 1; 0,885; 0,787; 0,492) con los pesos por
  defecto (0,25; 0,20; 0,15; 0,15; 0,10; 0,15) da 0,25 + 0,20 + 0,15 + 0,133 + 0,079 +
  0,074 ≈ 0,885.
- **La fila 5.** SINT-UNI-05 / SINT-UNI-09 tiene el p-value más pequeño de la tabla y
  aun así va la última: su vida media es de unos 3 días y en la validación
  los costes (175,74) superan el PnL bruto (175,73), así que su resultado es **solo
  ilustrativo**. Evidencia estadística fuerte no significa que quede algo después de
  los costes.
- **Los descartes.** Los otros 86 pares van a «descartados» con sus causas: 84 con
  «⚠️ Evidencia insuficiente» y 2 con «⚠️ Resultado inestable entre ventanas»
  (SINT-UNI-03 / SINT-UNI-07 y SINT-UNI-04 / SINT-UNI-07, que fallan en el 82 % y en
  el 64 % de las ventanas, por encima del límite del 40 %).
- **La columna «Prueba (solo estudio)».** Dice «Sin estudio» en todas las filas. Esa
  columna solo lee el estado de los estudios (si la prueba de ese par está reservada o
  ya se ejecutó); el ranking nunca ejecuta la prueba ni la usa para ordenar. Si creas un
  estudio desde una fila, la columna pasa a «pendiente (reservada)» y el botón, a
  «Estudio creado».
- **Si cambias el universo.** Desmarca una serie después de calcular: el resultado sigue
  en pantalla con el aviso «Resultado de otro universo», porque la familia (m) y los
  puestos dependen de todas las series. Vuelve a marcarla y el aviso desaparece.
- **Ahora sí, la verdad.** Abre **Comparar con la verdad del generador (SINTÉTICO)**:
  de los 8 pares cointegrados por construcción, 5 salen ✅, y no hay ningún ✅ que no
  esté cointegrado. Faltan los dos inestables y SINT-UNI-10 / SINT-UNI-12, un par
  cointegrado con reversión lenta: su p ajustado es 0,69 y la prueba no lo detecta.

**No concluyas:**

- Que el puesto 1 es «el par para operar». El orden **no es una recomendación**: ordena
  evidencia estadística y calidad del modelo con unos pesos que puedes cambiar, y con
  otros pesos el orden cambia.
- Que Benjamini–Hochberg impide que haya ✅ falsos. Ningún método lo impide. BH
  controla la proporción **esperada** de falsos descubrimientos (la FDR: un promedio
  sobre muchos rankings), no la proporción de falsos de una tabla concreta, que puede
  ser mayor; y esa garantía exige pruebas independientes o con dependencia positiva.
  Con pares que comparten series (SINT-UNI-02, 06 y 08 aparecen en tres pares) ni
  siquiera la FDR está asegurada. Aquí no hay ninguno, pero en otro universo puede
  haberlos: el ranking solo clasifica ✅ los pares que además superan la estabilidad
  por ventanas y las comprobaciones de I(1), y Benjamini–Yekutieli es la opción
  conservadora.
- Que un par sin ✅ no está relacionado: con poca potencia (reversión lenta, ventanas
  cortas) la prueba no detecta relaciones que existen.

### 3.2 Elegir un par del ranking (1 minuto)

**Haz:** en la fila 1 (SINT-UNI-02 / SINT-UNI-06), pulsa **Analizar este par**. Si ya
tenías un par cargado (por ejemplo, el de la Parte 1), el laboratorio pide confirmación
porque lo va a sustituir: lee el diálogo y confirma con **Analizar SINT-UNI-02 /
SINT-UNI-06**.

**Mira:**

- Lo que se lleva el par (el diálogo lo enumera): la división común del universo
  (formación hasta 2021-06-11, validación de 2021-06-14 a 2022-08-05), la familia del
  universo (m = 182: su estado es el mismo que en el ranking) y el **registro de
  selección** (puesto 1 de 91 pares).
- Tras analizarlo, la pestaña 3 lo recuerda: «Este par se eligió en un ranking de 91
  pares (puesto 1): su validación ya se usó para elegirlo, así que es optimista. Solo la
  prueba de un estudio es una medida honesta.» El backtest y el avance por ventanas de
  este par lo dicen con otras palabras («La validación de este par ya se usó para
  elegirlo en un ranking de 91 pares (puntaje con Sharpe de validación): es
  optimista…»), y la rejilla añade que el sesgo se acumula: «Además, esta validación ya
  se usó para elegir el par en un ranking de 91 pares: la rejilla vuelve a usarla, y el
  sesgo se acumula.»
- Su vida media es de 6,0 días y su Sharpe de validación, 1,97 con 6 operaciones:
  muestra insuficiente.

**No concluyas:** que ese 1,97 dice lo que el par haría con datos nuevos. El par está
arriba, en parte, **porque** su validación salió bien: elegir entre 91 favorece a los
que tuvieron suerte en ese tramo. Lo único que no intervino en la elección es el
periodo de prueba, y solo se abre dentro de un estudio («Crear estudio» en la fila).

### 3.3 Avance por ventanas (1 minuto)

**Haz:** en «6. Backtest y riesgo», sección **Avance por ventanas (walk-forward)**,
pulsa **Calcular el avance por ventanas**.

**Mira:**

- **Cómo avanza.** Cada **ventana de estimación** (504 observaciones) elige la
  dirección, α, β y el OU; el **tramo de evaluación** siguiente (126 observaciones) se
  simula con esos valores fijos; después se avanza 126 y se repite. Solo recorre la
  formación y la validación: 1.200 observaciones, 5 ventanas. Las ventanas se anclan
  al final, así que las 66 primeras observaciones (2018-01-01 a 2018-04-02) quedan sin
  usar. Ventana 1: estimación de 2018-04-03 a 2020-03-06 y evaluación de 2020-03-09 a
  2020-08-31.
- **Las ventanas:**

  | Ventana | Dirección | β | Vida media (días) | Operaciones | PnL neto |
  |---|---|---|---|---|---|
  | 1 | A sobre B | 0,47 | 4,77 | 5 | −82,29 |
  | 2 | B sobre A | 2,03 | 6,51 | 1 | 10,13 |
  | 3 | A sobre B | 0,48 | 6,43 | 2 | 286,30 |
  | 4 | B sobre A | 1,82 | 7,30 | 3 | 290,42 |
  | 5 | B sobre A | 2,04 | 6,41 | 3 | 224,72 |

  La dirección cambia de una ventana a otra: cada ventana elige la de menor p-value, y
  aquí las dos son muy pequeñas. β ≈ 0,47 en una dirección y ≈ 2 en la otra describen
  casi la misma relación (1 / 0,48 ≈ 2,1).
- **La ventana 5** sale «⚠️ Supuestos dudosos»: en su ventana de estimación (2020-03-09
  a 2022-02-10, que ya entra en la validación) SINT-UNI-02 parece estacionaria, no I(1).
  Opera, pero su resultado es **ilustrativo**, y su PnL (224,72) entra en el agregado.
  Las causas de cada ventana hablan de «la ventana de estimación», no de la formación.
- **El agregado**, con capital fijo: 14 operaciones, PnL neto 729,28 y Sharpe 1,18.
- **Las notas:** con 504 observaciones en lugar de las 900 de la formación, la prueba
  tiene menos potencia, y cada ventana usa la familia propia del par (m = 2), no la del
  universo.

**No concluyas:**

- Que el avance es una medida fuera de muestra limpia. Sus tramos de evaluación caen en
  la formación y en la validación, y esa validación ya se usó para elegir el par en el
  ranking: el aviso «Par elegido en un ranking» lo recuerda.
- Que los tramos de evaluación son la prueba. No lo son: el periodo de prueba sigue
  reservado y el avance no lo toca.

### 3.4 Rejilla de umbrales en la validación (1 minuto)

**Haz:** en «5. Estrategia», sección **Ajuste de umbrales con la validación**, pulsa
**Calcular la rejilla en la validación**. La rejilla por defecto combina 5 entradas y 4
salidas con el stop en 3,5: K = 20 celdas.

**Mira:**

- **El mapa.** 17 de las 20 celdas tienen menos de 10 operaciones (trama y «n < 10»).
- **Dos celdas.** La actual (entrada 2, salida 0,5, stop 3,5) da un Sharpe de 1,97 con
  6 operaciones, pero con menos de 10 no puede ser la del **mayor Sharpe de validación
  en la rejilla**. Esa es la celda (1,5; 0,25; 3,5): Sharpe 1,70 con 11 operaciones.
- **El sesgo de selección.** La validación tiene 300 sesiones, unos 1,19 años, así que
  el error estándar del Sharpe ronda 1/√1,19 ≈ 0,92. El mayor de 20 valores normales
  sale, en promedio, 1,87 errores estándar por encima de la media aunque ninguna celda
  tenga ventaja real: 1,87 × 0,92 ≈ 1,7. El 1,70 de la rejilla no se distingue de lo
  que daría el azar.
- **Usar estos umbrales…** Ábrelo solo para leer el diálogo: registraría su procedencia
  y cualquier backtest de este par con ellos mostraría el aviso de validación optimista,
  también si después los editas a mano; en otro par, el aviso diría que se eligieron con
  la validación de SINT-UNI-02 / SINT-UNI-06 y que no son los de partida. Pulsa
  **Cancelar**.

**No concluyas:** que (1,5; 0,25; 3,5) son «los umbrales buenos». Elegirlos con la
validación vuelve optimista esa misma validación, y este par ya se había elegido por
su validación en el ranking: los dos sesgos se suman. Solo la prueba de un estudio, que
la rejilla nunca usa, puede medirlos sin ese sesgo.

**Si activas la recalibración de β**, la rejilla vuelve a estimar β en cada tramo de la
validación. Como la respuesta se espera sin barra de progreso, admite como mucho 1.000
recalibraciones: si pides más (por ejemplo, «Recalibrar cada» 1 con una validación de
1.512 sesiones), la sección lo avisa antes de calcular, con cuántas serían, y ofrece el
botón **Recalibrar cada 2 observaciones** (el valor mínimo que cabe). Si el servidor la
rechaza igualmente (por ejemplo, porque cambiaste la división después de analizar), el
mensaje da la misma propuesta.

### 3.5 β fijo frente a recalibrado (30 segundos)

**Haz:** en «6. Backtest y riesgo», sección **β fijo frente a recalibrado**, pulsa
**Comparar β fijo y recalibrado (validación)**. No hace falta activar nada en «5.
Estrategia»: sin recalibración activada, la comparación usa los valores por defecto
(ventana de 252 observaciones, cada 21).

**Mira:**

- Dos backtests de la misma validación. Con β fijo de la formación: Sharpe 1,97 con 6
  operaciones. Recalibrado: 15 tramos con β entre 0,36 y 0,46, 3 rebalanceos que
  cuestan 0,40 en total, y Sharpe 2,56 con 8 operaciones.
- El aviso «β recalibrado: lo que hay que saber»: el spread recalibrado **no es un único
  OU** (cada tramo tiene su β y su OU) y la ventana de 252 observaciones de cada
  recalibración tiene poca potencia para la prueba de raíz unitaria (con una ventana de
  más de 252 la nota cambia: el ADF gana potencia, pero la regla del tramo es la misma).

**No concluyas:** que recalibrar β es preferible para este par. Con 6 y 8 operaciones, las
dos cifras están por debajo de 10 y no permiten conclusiones estadísticas; además, la
comparación vuelve a usar la validación con la que se eligió el par. La formación
conserva el β fijo en los dos modos.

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
8. **El orden de un ranking no es una recomendación.** Ordena evidencia y calidad del
   modelo con pesos visibles, y la validación del par elegido queda optimista.
9. **El mayor de K intentos sale alto por azar.** Con K = 20, unos 1,87 errores
   estándar por encima de la media sin ninguna ventaja real.
10. **La columna «Prueba (solo estudio)» solo lee el estado de los estudios.** Ni el
    ranking, ni el avance, ni la rejilla ejecutan el periodo de prueba.
11. **Los tramos de evaluación del avance no son la prueba.** Recorren la formación y
    la validación.

Para profundizar: [`MATEMATICAS.md`](MATEMATICAS.md) (todas las fórmulas con
ejemplos), la pestaña «9. Aprende» y las decisiones de diseño en
[`DECISIONS.md`](DECISIONS.md).

---

> **Herramienta educativa. No constituye asesoría de inversión. Resultados
> históricos y simulados no garantizan resultados futuros.**
