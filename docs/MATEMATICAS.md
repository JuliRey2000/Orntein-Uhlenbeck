# Matemáticas del laboratorio

> **Herramienta educativa. No constituye asesoría de inversión. Resultados
> históricos y simulados no garantizan resultados futuros.**

Este documento reúne todas las fórmulas que usa el Laboratorio de Reversión a la
Media. Está escrito para quien sabe operar pero no domina la econometría. Cada
tema sigue el mismo orden:

1. **Intuición:** qué problema resuelve y por qué importa.
2. **Fórmula:** cómo se calcula exactamente en el laboratorio.
3. **Ejemplo numérico**, cuando ayuda.
4. **En el código:** el módulo de `backend/src/mrlab/` que lo implementa.

Las decisiones citadas entre paréntesis (E2, O2, S1, …) están explicadas en
[`DECISIONS.md`](DECISIONS.md). Los requisitos originales están en
[`ESPECIFICACION.md`](ESPECIFICACION.md).

## Contenido

0. [Notación y unidades](#0-notación-y-unidades)
1. [Rendimientos logarítmicos](#1-rendimientos-logarítmicos)
2. [Correlación, cointegración y aptitud para OU](#2-correlación-cointegración-y-aptitud-para-ou)
3. [Series I(0) e I(1): pruebas ADF y KPSS](#3-series-i0-e-i1-pruebas-adf-y-kpss)
4. [Cointegración: prueba de Engle–Granger](#4-cointegración-prueba-de-englegranger)
5. [Pruebas múltiples: Benjamini–Hochberg](#5-pruebas-múltiples-benjaminihochberg)
   - [5.6 Familia del universo](#56-familia-del-universo)
6. [Estabilidad entre ventanas y estado del par](#6-estabilidad-entre-ventanas-y-estado-del-par)
7. [El spread y el hedge ratio](#7-el-spread-y-el-hedge-ratio)
8. [El proceso de Ornstein–Uhlenbeck](#8-el-proceso-de-ornsteinuhlenbeck)
9. [Bandas, intervalos e incertidumbre de parámetros](#9-bandas-intervalos-e-incertidumbre-de-parámetros)
10. [z-score fijo y z-score móvil](#10-z-score-fijo-y-z-score-móvil)
    - [10.1 Spread recalibrado: por qué no es un único OU](#101-spread-recalibrado-por-qué-no-es-un-único-ou)
    - [10.2 Potencia de la ventana de 252 observaciones de cada recalibración](#102-potencia-de-la-ventana-de-252-observaciones-de-cada-recalibración)
11. [Reglas de la estrategia](#11-reglas-de-la-estrategia)
12. [Dimensionamiento de las piernas](#12-dimensionamiento-de-las-piernas)
13. [División de la muestra y convención de ejecución](#13-división-de-la-muestra-y-convención-de-ejecución)
    - [13.3 Aritmética, potencia y métricas del agregado del avance por ventanas](#133-aritmética-potencia-y-métricas-del-agregado-del-avance-por-ventanas)
14. [PnL: ganancias y pérdidas en dinero](#14-pnl-ganancias-y-pérdidas-en-dinero)
15. [Costes](#15-costes)
    - [15.4 Coste ida y vuelta en unidades del spread](#154-coste-ida-y-vuelta-en-unidades-del-spread)
16. [Métricas](#16-métricas)
    - [16.4 Sesgo de selección de una rejilla y de un ranking: E[máx de K normales]](#164-sesgo-de-selección-de-una-rejilla-y-de-un-ranking-emáx-de-k-normales)
17. [Mapa de fórmulas y código](#17-mapa-de-fórmulas-y-código)
18. [Referencias](#18-referencias)

---

## 0. Notación y unidades

| Símbolo | Significado | Unidades |
|---|---|---|
| `P_A,t`, `P_B,t` | Precio de cierre (ajustado) de A y de B en la observación `t` | moneda (p. ej. USD) |
| `ln` | Logaritmo natural (base e). En este documento `log` también significa `ln` | — |
| `r_t` | Rendimiento logarítmico | log-puntos por observación |
| `X_t` | Spread | log-puntos (spread log) o moneda (spread en precios) |
| `α`, `β` | Constante y hedge ratio del spread | según el tipo de spread |
| `λ` (≡ `θ`) | Velocidad de reversión del OU | 1/día de negociación |
| `μ` | Referencia estadística del modelo | unidades del spread |
| `σ` | Intensidad del ruido del OU | unidades del spread / √día de negociación |
| `σ_eq` | Desviación estándar estacionaria del spread | unidades del spread |
| `Δt` | Tiempo entre observaciones. En la v1, `Δt = 1` | día de negociación |
| `z_t` | z-score del spread | adimensional (cuántas `σ_eq`) |
| `q_A,t`, `q_B,t` | Cantidades con signo (+ largo, − corto) | unidades del activo (acciones, monedas) |
| `N` | Nocional de la pierna A | moneda |
| `G` | Exposición bruta objetivo | moneda |
| `C_t` | Costes de la observación `t` | moneda |

Convenciones:

- **Coma decimal y punto de miles**, como en la interfaz: `0,05`, `10.000 USD`.
- **Un log-punto** es una diferencia de logaritmos. Para movimientos pequeños,
  `0,01` log-puntos ≈ 1 % (decisión O4).
- **Un día de negociación** es una observación (decisión O4). Para pares de dos
  criptomonedas, el calendario es de 7 días y la unidad se llama «día de
  negociación (calendario de 7 días)». El calendario se decide con **todos** los
  instrumentos usados, también los ejecutables: un par de dos criptomonedas que se
  opera con un proxy de bolsa solo tiene días hábiles, así que es mixto (252
  periodos y «día de negociación»; decisión D17).
- **pb** = punto básico = 0,01 % = 1/10.000.

---

## 1. Rendimientos logarítmicos

### Intuición

Para saber si dos activos se mueven juntos día a día se comparan sus
**rendimientos**, no sus precios. Los precios tienen tendencia, y dos series con
tendencia parecen «relacionadas» aunque no tengan nada que ver (sección 7.4). El
rendimiento logarítmico tiene dos ventajas prácticas: se **suma en el tiempo** y
es **simétrico** (subir y volver a bajar al mismo precio suma cero).

### Fórmula

```text
r_t = ln(P_t / P_{t−1}) = ln P_t − ln P_{t−1}

Rendimiento simple:  R_t = P_t / P_{t−1} − 1
Relación:            r_t = ln(1 + R_t) ≈ R_t   (si R_t es pequeño)
Suma en el tiempo:   r_{t+1} + r_{t+2} + … + r_{t+k} = ln(P_{t+k} / P_t)
```

### Ejemplo

Un precio pasa de 100 a 110 y vuelve a 100.

| Tramo | Simple | Logarítmico |
|---|---|---|
| 100 → 110 | +10,00 % | +0,0953 |
| 110 → 100 | −9,09 % | −0,0953 |
| Suma | +0,91 % (engañoso: el precio no cambió) | 0 (correcto) |

**Cuidado:** los rendimientos logarítmicos se suman en el **tiempo**, pero **no
entre activos**. El rendimiento de una cartera es el promedio ponderado de los
rendimientos **simples**, no de los logarítmicos. Por eso el PnL en dinero nunca
se calcula a partir del spread logarítmico (sección 14).

### Política de fechas

- Los rendimientos de cada par se calculan sobre la **intersección** de fechas de
  sus precios (decisión E9). En un par cripto + bolsa, el rendimiento cripto de
  viernes a lunes incluye el fin de semana, igual que el de la acción.
- Una fecha sin precio no es una observación: se descarta y el rendimiento
  siguiente abarca el hueco. **Nunca** se rellena con el precio anterior.
- Los precios deben ser estrictamente positivos (el logaritmo de un número ≤ 0 no
  existe).

**En el código:** `mrlab.stats.correlation.log_returns`.

---

## 2. Correlación, cointegración y aptitud para OU

Son tres preguntas distintas. El laboratorio las muestra por separado porque
confundirlas es el error más común en pairs trading.

| Concepto | Pregunta | Se mide sobre | Herramienta |
|---|---|---|---|
| **Correlación** | ¿Se mueven juntos día a día? | Rendimientos | Pearson, Spearman |
| **Cointegración** | ¿Existe una combinación de sus log-precios que vuelve a un nivel estable? | Niveles (log-precios) | Engle–Granger (sección 4) |
| **Aptitud para OU** | ¿Ese spread revierte a una velocidad medible y útil para operar? | Spread | AR(1)/OU, vida media, diagnóstico (sección 8) |

### 2.1 Correlación de Pearson, de Spearman y móvil

```text
Pearson:   ρ = Σ (r_A,t − r̄_A)·(r_B,t − r̄_B) / sqrt( Σ (r_A,t − r̄_A)² · Σ (r_B,t − r̄_B)² )
Spearman:  la misma fórmula aplicada a los RANGOS (posiciones ordenadas) de los rendimientos
```

- **Pearson** mide relación lineal. Unos pocos días extremos pueden dominarla.
- **Spearman** mide relación monótona (si uno sube, el otro tiende a subir) y es
  menos sensible a los días extremos.
- Cada celda de la matriz muestra también `n`, el número de rendimientos
  comunes usados.
- **Correlación móvil:** Pearson de los últimos 63 rendimientos (por defecto),
  hasta `t` inclusive. Vale NaN mientras la ventana no está completa.
- La correlación es un **filtro exploratorio opcional** (desactivado por
  defecto). **Nunca** es una prueba de cointegración.

### 2.2 Muy correlacionados y no cointegrados (y al revés)

**Caso 1: correlación alta, sin cointegración** (escenario sintético
`SINT-CNC`). Dos paseos aleatorios cuyos movimientos diarios tienen correlación
`ρ = 0,9`, cada uno con volatilidad diaria del 1 %. La correlación de sus
rendimientos es ≈ 0,9. Pero observa el spread `ln A − ln B`:

```text
Var(cambio diario del spread) = 0,01² + 0,01² − 2·0,9·0,01·0,01 = 0,00002
Desviación diaria             = sqrt(0,00002) ≈ 0,45 %
```

Ese spread **también es un paseo aleatorio**: no tiene un nivel al que volver y
su dispersión crece con la raíz del tiempo.

| Días transcurridos | Desviación típica acumulada del spread |
|---|---|
| 1 | 0,45 % |
| 250 | 7,1 % |
| 1.000 | 14,1 % |

La correlación mide si los **cambios diarios** van en la misma dirección. No dice
nada sobre si las **diferencias acumuladas** se corrigen. Dos activos pueden
moverse juntos el 90 % de los días y aun así separarse sin límite.

**Caso 2: cointegración con correlación baja** (escenario `SINT-CBC`).
`ln A = α + β·ln B + X`, con B paseo aleatorio de volatilidad diaria 1 % y `X`
un OU con `λ = 0,5`, `σ = 0,03`, `β = 1`. El rendimiento de A es
`r_A = β·r_B + ΔX`, y el cambio diario del OU es grande comparado con `r_B`:

```text
σ_eq²            = σ²/(2λ) = 0,03²/1 = 0,0009        (σ_eq = 3 %)
Var(ΔX)          = 2·σ_eq²·(1 − e^{−λ}) = 2·0,0009·(1 − e^{−0,5}) ≈ 0,000708
Desviación de ΔX ≈ 2,66 % diario
corr(r_A, r_B)   = 0,01 / sqrt(0,01² + 0,000708) ≈ 0,35
```

Correlación de solo 0,35, y sin embargo el spread **siempre vuelve**: es un OU con
vida media `ln 2 / 0,5 ≈ 1,39` días y `σ_eq = 3 %`.

Con la semilla del preset (7) el laboratorio lo detecta así: A y B compatibles
con I(1) (ADF en niveles p ≈ 0,41 y 0,38; KPSS en niveles p < 0,01), Engle–Granger
con p ≈ 5·10⁻²⁷ (ajustado ≈ 8·10⁻²⁷), correlación de los rendimientos en
formación 0,33, estado ✅ y un OU válido con `λ̂ ≈ 0,53` (vida media estimada
1,31 días, `σ̂_eq ≈ 2,9 %`). Con otras semillas el resultado varía: en las
semillas 1 a 30, 22 dan ✅ y todas tienen correlación menor que 0,5 (media 0,35,
máximo 0,42). Casi todas las demás fallan porque el paseo aleatorio puro B sale
«ambiguo» con ADF + KPSS (le pasa a ≈ 10 % de los paseos aleatorios con la regla
E2 al 5 %), algo que ningún parámetro del OU corrige.

¿Por qué un OU tan rápido? Con un OU lento y poco ruidoso en B (versión anterior:
volatilidad de B 0,4 %, `λ = 0,1`, `σ = 0,015`), el OU dominaba también los
niveles de A, que parecía estacionaria: el par salía «⚠️ Supuestos dudosos» en la
mayoría de las semillas. Un OU rápido domina el cambio **diario** (correlación
baja) sin dominar el nivel acumulado de A (que sigue siendo I(1)). La vida media
resultante, cercana a 1 día, está en el límite inferior de lo operable con datos
diarios: el ejemplo enseña que correlación y cointegración son cosas distintas,
no un par para operar.

### 2.3 Aptitud para OU

Que un par esté cointegrado dice que el spread es estacionario, pero no dice
**a qué velocidad** revierte. Un spread con vida media de 300 días está
cointegrado y no sirve para operar en un horizonte de semanas. Un spread con vida
media menor que un día no se puede operar con datos diarios. La aptitud para OU se
evalúa con:

- ajuste OU válido: `0 < b < 1` **y** la prueba de Dickey–Fuller aumentada (ADF)
  rechaza la raíz unitaria (sección 8.5, decisión O7);
- vida media dentro de un rango útil (avisos si supera 126 días o si es menor que 1);
- residuos sin autocorrelación (Ljung–Box, sección 8.7);
- estabilidad de `λ` entre ventanas (sección 8.7: se estima en cada ventana con
  `0 < b < 1`; la prueba de raíz unitaria por ventana es un dato aparte);
- costes pequeños frente a `σ_eq` (sección 15).

**En el código:** `mrlab.stats.correlation` (correlaciones),
`mrlab.data.providers.synthetic` (escenarios pedagógicos).

---

## 3. Series I(0) e I(1): pruebas ADF y KPSS

### 3.1 Intuición

- **I(0), estacionaria:** fluctúa alrededor de un nivel fijo con una dispersión
  estable. Los choques se desvanecen con el tiempo. Ejemplos: los rendimientos
  diarios; el spread de un par cointegrado.
- **I(1), integrada de orden 1:** no tiene un nivel al que volver. Los choques son
  permanentes y la dispersión crece con el tiempo, pero sus **primeras
  diferencias** sí son I(0). Ejemplo típico: los log-precios, que se parecen a un
  paseo aleatorio.
- **Cointegración:** dos series I(1) tales que una combinación lineal de ellas es
  I(0). Por eso primero se verifica que **cada serie** sea I(1): Engle–Granger
  supone series I(1), y si una ya fuera estacionaria, el resultado de la prueba
  sería engañoso.

La conexión con el modelo AR(1) aclara todo lo que sigue:

```text
x_t = c + b·x_{t−1} + e_t
b = 1   → paseo aleatorio (raíz unitaria, I(1))
|b| < 1 → estacionaria (I(0))
Restando x_{t−1} de ambos lados:  Δx_t = c + γ·x_{t−1} + e_t,   con γ = b − 1
```

Preguntar «¿hay raíz unitaria?» equivale a preguntar «¿`γ = 0`?».

### 3.2 Prueba ADF (Dickey–Fuller aumentada)

```text
Δx_t = c + γ·x_{t−1} + Σ_{j=1..p} φ_j·Δx_{t−j} + e_t

H0: γ = 0  (raíz unitaria: NO estacionaria)
H1: γ < 0  (estacionaria)
Estadístico: τ = γ̂ / EE(γ̂)
```

- Los términos `Δx_{t−j}` absorben la autocorrelación de corto plazo. El número de
  rezagos `p` se elige por AIC, con un máximo de 12. La regresión lleva constante.
- Bajo H0, `τ` **no** sigue una t de Student. Sus valores críticos son los de
  Dickey–Fuller, calculados por MacKinnon: con constante, el valor crítico al 5 %
  es ≈ −2,86 (una t unilateral sería −1,65).
- Se rechaza H0 si `p ≤ α` (por defecto `α = 0,05`).

### 3.3 Prueba KPSS

```text
x_t = c + r_t + u_t,    r_t = r_{t−1} + v_t   (paseo aleatorio con varianza σ_v²)

H0: σ_v² = 0  (estacionaria alrededor de c)
H1: σ_v² > 0  (tiene raíz unitaria)
Estadístico: η = (1/n²)·Σ_t S_t² / σ̂²_LP,   con S_t = Σ_{s≤t} (x_s − x̄)
```

- **Intuición:** si la serie es estacionaria, la suma acumulada de sus desvíos
  respecto de la media se mantiene pequeña. Si deambula, esas sumas crecen mucho.
- `σ̂²_LP` es la varianza de largo plazo (Newey–West, con rezagos automáticos de
  Hobijn et al.). La regresión lleva constante.
- La tabla de KPSS solo permite interpolar el p-value entre 0,01 y 0,10 (decisión
  E1). Fuera de ese rango se informa «p < 0,01» (rechaza si `α ≥ 0,01`) o
  «p > 0,10» (nunca rechaza).

### 3.4 Hipótesis nulas opuestas e interpretación combinada (decisión E2)

**«No rechazar» no es lo mismo que «aceptar».** Con pocos datos, ADF suele no
rechazar la raíz unitaria aunque la serie sea estacionaria: tiene poca potencia.
KPSS parte de la hipótesis contraria. Si las dos pruebas apuntan a la misma
conclusión, la conclusión es más sólida que la de una sola.

Se aplican a cada serie **en niveles** (log-precios, o precios si el spread es en
precios) y **en primeras diferencias**, solo con la muestra de formación.

| Niveles: ADF | Niveles: KPSS | Diferencias: ADF | Diferencias: KPSS | Clasificación |
|---|---|---|---|---|
| No rechaza | Rechaza | Rechaza | No rechaza | **Compatible con I(1)** |
| Rechaza | No rechaza | (cualquiera) | (cualquiera) | **Posiblemente estacionaria** |
| Cualquier otra combinación | | | | **Resultado ambiguo** |

- **Compatible con I(1):** en niveles las dos pruebas dicen «no estacionaria» y en
  diferencias las dos dicen «estacionaria». Es lo que se espera de un precio.
- **Ambiguo:** por ejemplo, las dos rechazan en niveles (es habitual con cambios
  estructurales o muestras muy largas), o ninguna rechaza (pocos datos).
- Si alguna de las dos series **no** es «compatible con I(1)», el par queda en
  **⚠️ Supuestos dudosos**.

Ejemplo ilustrativo (valores inventados para una acción típica): en niveles,
ADF p = 0,41 (no rechaza) y KPSS p < 0,01 (rechaza); en diferencias, ADF
p < 0,0001 (rechaza) y KPSS p > 0,10 (no rechaza). Clasificación: compatible
con I(1).

**En el código:** `mrlab.stats.integration` (`adf_test`, `kpss_test`,
`integration_tests`).

---

## 4. Cointegración: prueba de Engle–Granger

### 4.1 Los dos pasos

```text
Paso 1 (MCO):   y_t = α + β·x_t + u_t   →   residuos û_t = y_t − α̂ − β̂·x_t

Paso 2 (ADF sobre los residuos, sin constante):
                Δû_t = γ·û_{t−1} + Σ_{j=1..p} φ_j·Δû_{t−j} + e_t

H0: γ = 0  (NO hay cointegración: el residuo tiene raíz unitaria)
H1: γ < 0  (cointegración: el residuo es estacionario)
```

El residuo `û_t` es, precisamente, el spread candidato. La regresión del paso 1
lleva constante (`trend = "c"`); el ADF del paso 2 no la lleva porque los
residuos de MCO ya tienen media cero. Los rezagos se eligen por AIC, con máximo 12.

### 4.2 Por qué p-values de MacKinnon para residuos estimados

**Intuición.** MCO elige `α` y `β` para que los residuos sean lo más pequeños
posible. Con eso, los residuos **parecen** más estacionarios de lo que son,
incluso entre dos paseos aleatorios independientes. Aplicarles un ADF ordinario es
jugar con un mazo marcado: la prueba rechaza H0 con demasiada frecuencia y
«descubre» cointegración donde no la hay. Las tablas de MacKinnon para residuos
estimados (con N = 2 variables) corrigen ese sesgo con valores críticos más
negativos.

| Valores críticos asintóticos (con constante) | 1 % | 5 % | 10 % |
|---|---|---|---|
| ADF ordinario | −3,43 | −2,86 | −2,57 |
| Engle–Granger, 2 variables | −3,90 | −3,34 | −3,04 |

(El laboratorio muestra los valores críticos para el `n` real de tu muestra.)

**Ejemplo.** El estadístico sobre los residuos vale `τ = −3,00`.

| Tabla usada | p-value | Conclusión al 5 % |
|---|---|---|
| ADF ordinario (incorrecto) | ≈ 0,035 | «Hay cointegración» |
| Engle–Granger / MacKinnon (correcto) | ≈ 0,110 | Evidencia insuficiente |

El mismo número lleva a conclusiones opuestas. Por eso el laboratorio toma el
p-value **exclusivamente** de `statsmodels.tsa.stattools.coint`, y una prueba
automática verifica que no coincide con el de un ADF ordinario sobre los residuos.

**Caso especial.** Si las dos series son prácticamente idénticas salvo escala
(R² ≈ 1), `coint` devuelve un estadístico −∞ y p = 0. Ese p = 0 **no** es evidencia
fiable: el spread es solo ruido de redondeo. El laboratorio no ajusta el OU y
descarta el par con `SERIES_COLINEALES`, que bloquea la simulación (decisión O8).
Si es literalmente el mismo activo (mismo proveedor y símbolo), el estado es ⛔
con la causa `MISMO_ACTIVO` (decisión D8). En una ventana de estabilidad, un
estadístico −∞ cuenta como ventana no evaluable (sección 6.2).

### 4.3 Asimetría: las dos direcciones

Regresar A sobre B no es lo mismo que regresar B sobre A. Las pendientes no son
recíprocas:

```text
β̂_{A sobre B} · β̂_{B sobre A} = R²     (solo si R² = 1 se cumple β̂_{B sobre A} = 1/β̂_{A sobre B})
```

Los residuos son distintos, y por tanto también el estadístico y el p-value. El
laboratorio calcula **ambas direcciones** (decisión E3):

- por defecto usa la de **menor p-value** y lo indica en la interfaz;
- el usuario puede fijar la dirección;
- la dirección elegida define cuál es **A** (la variable dependiente) en el spread.

Elegir el menor de dos p-values es en sí una pequeña selección: si se hacen dos
intentos, es más fácil que uno salga «significativo» por azar. Por eso, incluso
con un solo par, se aplica Benjamini–Hochberg sobre las dos direcciones (sección
5.4).

**En el código:** `mrlab.stats.cointegration` (`engle_granger`,
`engle_granger_both`, `choose_direction`, `eg_decision`).

---

## 5. Pruebas múltiples: Benjamini–Hochberg

### 5.1 El problema

Con un umbral del 5 %, cada prueba sobre un par **no** cointegrado tiene un 5 % de
probabilidad de dar un falso positivo. Con 100 pares independientes sin relación
alguna esperarías unos 5 «descubrimientos» falsos. Con 30 activos hay 435 pares y
870 direcciones: unos 43 falsos positivos esperados aunque ningún par estuviera
cointegrado.

Benjamini–Hochberg (BH) controla la **tasa de falsos descubrimientos** (FDR): la
proporción esperada de falsos positivos entre los pares que declaras
significativos.

```text
FDR = E[ V / max(R, 1) ]     V = falsos descubrimientos,  R = descubrimientos totales
```

Bonferroni controla algo más exigente (la probabilidad de **algún** falso
positivo) y pierde mucha potencia. BH es un punto intermedio razonable para
explorar un universo.

### 5.2 Procedimiento y p-value ajustado

```text
1. Ordenar los m p-values:      p_(1) ≤ p_(2) ≤ … ≤ p_(m)
2. Buscar el mayor k tal que:   p_(k) ≤ q·k/m
3. Rechazar H_(1), …, H_(k)

p-value ajustado:   p̃_(i) = min_{k ≥ i} min(1, m·p_(k)/k)
Regla equivalente:  se rechaza H_(i) si p̃_(i) ≤ q
```

- El `min` sobre `k ≥ i` garantiza que los p ajustados conserven el orden de los
  originales.
- Los p ajustados **no dependen de `q`**: `q` solo decide qué se rechaza.
- En el laboratorio hay **evidencia** si el p ajustado de la dirección elegida es
  ≤ el nivel de significancia (0,05 por defecto). Siempre se muestran el p
  original y el ajustado lado a lado.

### 5.3 Ejemplo con m = 10 (5 pares × 2 direcciones), q = 0,05

| k | p_(k) | Umbral q·k/m | m·p_(k)/k | p ajustado | ¿Rechaza? |
|---|---|---|---|---|---|
| 1 | 0,001 | 0,005 | 0,0100 | 0,0100 | Sí |
| 2 | 0,004 | 0,010 | 0,0200 | 0,0200 | Sí |
| 3 | 0,012 | 0,015 | 0,0400 | 0,0400 | Sí |
| 4 | 0,030 | 0,020 | 0,0750 | 0,0750 | No |
| 5 | 0,045 | 0,025 | 0,0900 | 0,0900 | No |
| 6 | 0,090 | 0,030 | 0,1500 | 0,1500 | No |
| 7 | 0,200 | 0,035 | 0,2857 | 0,2857 | No |
| 8 | 0,350 | 0,040 | 0,4375 | 0,4375 | No |
| 9 | 0,600 | 0,045 | 0,6667 | 0,6667 | No |
| 10 | 0,850 | 0,050 | 0,8500 | 0,8500 | No |

| Criterio | Descubrimientos |
|---|---|
| Sin corrección (p ≤ 0,05) | 5 |
| Benjamini–Hochberg (p ajustado ≤ 0,05) | 3 |
| Bonferroni (p ≤ 0,05/10 = 0,005) | 2 |

### 5.4 Un solo par: m = 2 (decisión E4)

Al analizar un solo par, la familia son sus dos direcciones.

| p (A sobre B) | p (B sobre A) | Cálculo | p ajustados | Decisión con la dirección de menor p |
|---|---|---|---|---|
| 0,030 | 0,400 | 2·0,030/1 = 0,060 ; 2·0,400/2 = 0,400 | 0,060 ; 0,400 | Evidencia insuficiente (0,060 > 0,05) |
| 0,030 | 0,045 | 0,060 ; 0,045 → el mínimo hacia la derecha deja 0,045 | 0,045 ; 0,045 | Evidencia (0,045 ≤ 0,05) |
| 0,020 | 0,600 | 0,040 ; 0,600 | 0,040 ; 0,600 | Evidencia (0,040 ≤ 0,05) |

El primer caso es pedagógico: un p original de 0,030 «parece significativo», pero
después de reconocer que se hicieron dos intentos ya no supera el umbral.

En un universo, la familia son **todos los pares × 2 direcciones** evaluados.

### 5.5 Benjamini–Yekutieli (opción)

BH supone pruebas independientes o con dependencia positiva (las dos direcciones
de un mismo par lo están). Benjamini–Yekutieli es válido con **cualquier**
dependencia, a cambio de ser más conservador:

```text
c(m) = Σ_{k=1..m} 1/k            (c(2) = 1,5 ;  c(870) ≈ 7,35)
p̃_(i) = min_{k ≥ i} min(1, c(m)·m·p_(k)/k)
```

**En el código:** `mrlab.stats.multitest` (`benjamini_hochberg`,
`benjamini_yekutieli`, `adjust_pvalues`). Una prueba automática verifica que el
resultado coincide con `statsmodels.stats.multitest.multipletests`.

### 5.6 Familia del universo

**Intuición.** Un par elegido dentro de un universo no se probó solo: se probó
junto a todos los demás. Si el ranking evaluó 91 pares, la familia de BH tiene
m = 2 × 91 = 182 pruebas, y el p ajustado de ese par sale de esa familia, no de
m = 2. Un p que con m = 2 parece contundente puede dejar de serlo cuando se
reconoce que se buscó entre muchos pares.

**Fórmula** (decisiones H1 y H9):

```text
Familia:       m = 2·N     N = pares con Engle–Granger calculado en las dos direcciones,
                               estadístico finito y p finito en [0, 1]
Orden:         series por (proveedor, símbolo); pares (i, j) con i < j;
               de cada par, [p(A sobre B), p(B sobre A)]
p ajustado:    el de 5.2 (BH) o el de 5.5 (BY) con esa m
Estado:        evidencia si el p ajustado de la dirección elegida ≤ 0,05
               (y el resto del diagnóstico de la sección 6.3)
```

- Quedan fuera de la familia, y se listan con su motivo: los pares ⛔ sin
  Engle–Granger, los colineales (estadístico −∞), los p no calculables, los pares
  cuyo cálculo falló, los pares con la prueba reservada por un estudio y los de
  una serie que no se pudo cargar. Los ⛔ con Engle–Granger calculado sí entran:
  la hipótesis se probó.
- Al abrir un par desde el ranking, `AnalysisConfig.fdr_family` lleva los p de la
  familia (el par propio en las posiciones 0 y 1). La pestaña 3 muestra entonces
  el mismo estado que la tabla del ranking, con el p original y el p ajustado del
  universo lado a lado; el p con m = 2 va en «Detalle».

**Ejemplo con BH** (calculado con `adjust_pvalues`):

| Familia | p (A sobre B) | p (B sobre A) | p ajustados (BH) | Decisión |
|---|---|---|---|---|
| El par solo (m = 2) | 0,001 | 0,02 | 0,002 ; 0,02 | Evidencia |
| El par junto a otras 130 pruebas con p = 1 (m = 132) | 0,001 | 0,02 | 0,132 ; 1 | Evidencia insuficiente |

Con p = 1 en las otras 130 pruebas («130 pruebas sin ninguna señal») el resultado
no depende del azar:

```text
p̃_(1) = min(132·0,001/1 ; 132·0,02/2 ; 132·1/j …) = min(0,132 ; 1,32 ; 1 …) = 0,132
```

El par es el mismo; lo que cambia es lo que se sabe de cómo se encontró. Con BY,
la misma familia de 132 pruebas da 0,7212 (c(132) = 5,4638).

**Ejemplo con BY: m = 176 (88 pares).** `c(176) = Σ_{k=1..176} 1/k = 5,7505`. Un
par con p = (0,0001; 0,0003) junto a otras 174 pruebas con p = 1:

| Método | Primer p ajustado | Segundo p ajustado | Umbral del menor p (rechaza si p ≤) |
|---|---|---|---|
| BH | 176·0,0001/1 = 0,0176 | 176·0,0003/2 = 0,0264 | 0,05/176 = 0,000284 |
| BY | 0,0176·5,7505 = 0,1012 | 0,0264·5,7505 = 0,1518 | 0,05/(176·5,7505) = 0,0000494 |

Con BH el par tiene evidencia; con BY, no. Otros valores de referencia:
c(182) = 5,7840 (el universo sintético `SINT-UNI`, 91 pares) y c(870) = 7,3463
(30 series, 435 pares).

**Qué garantiza la familia y qué no (decisión H39).** BH controla la FDR si las
pruebas son independientes o tienen dependencia positiva. En un universo, los
pares que comparten una serie dependen unos de otros de otra forma: si una serie
no parece I(1), o si dos grupos tienen tendencias que en la muestra parecen
cointegradas, los falsos rechazos llegan en bloque. Medido con `rank_universe` en
20 semillas del universo sintético (100–119):

| Qué se cuenta | FDP media |
|---|---|
| Rechazos brutos de BH (p ajustado ≤ 0,05 en la dirección elegida) | 0,098 |
| Rechazos brutos de BY | 0,041 |
| Pares ✅ con BH (familia + estabilidad + comprobaciones de I(1)) | 0 en las 20 semillas |
| Pares ✅ con BY | 0 en las 20 semillas |

La peor semilla (119) da 43 rechazos de BH, 36 de ellos falsos (40 y 33 con BY).
Los 36 salen «supuestos dudosos»: alguna serie no parece I(1), y entonces los p de
Engle–Granger de todos sus pares dejan de ser fiables a la vez; eso no lo corrige
ningún ajuste por pruebas múltiples, tampoco BY. Ningún falso rechazo llega a ✅:
quedan «inestable» o «supuestos dudosos» por la estabilidad (sección 6) y las
comprobaciones de I(1) (sección 3).

Lo que se midió es eso, y nada más: en 20 semillas del universo **sintético**, la
FDP media de los pares ✅ (una estimación de su FDR, la proporción *esperada* de
falsos) quedó por debajo de q + 0,03, que es lo que comprueba una prueba automática
de la suite lenta. Es una medición con un generador concreto, no una garantía para
otros universos (con datos reales la dependencia puede ser otra) ni para un ranking
concreto: la FDP es la proporción de falsos de **una** tabla, una variable
aleatoria, y la de una tabla puede ser mayor que su media. **BH por sí solo no
controla la FDR en un universo** con pares que comparten series, y ningún método
controla la FDP de una tabla concreta. BY es la opción conservadora cuando
sospechas una dependencia fuerte (muchas series del mismo sector, un índice y sus
componentes), a costa de potencia.

Con la semilla 7 (el preset `SINT-UNI`): m = 182, 14 pruebas y 7 pares con p
ajustado ≤ 0,05, y 5 pares ✅, todos verdaderos. Con BY, los mismos 5 ✅.

**En el código:** `mrlab.analysis.ranking` (`rank_universe`: familia, exclusiones
y estado), `mrlab.stats.multitest` (`family_order`, `adjust_pvalues`) y
`mrlab.analysis.pair_pipeline` (`FdrFamily`, `apply_evidence_family`).

---

## 6. Estabilidad entre ventanas y estado del par

### 6.1 Intuición

Una relación que aparece en toda la muestra de formación puede deberse a un solo
periodo. Para comprobarlo se repite Engle–Granger en ventanas de 252
observaciones (≈ 1 año) que avanzan de 63 en 63 (≈ 1 trimestre), siempre con la
**dirección fija** elegida antes.

### 6.2 Reglas

```text
Número de ventanas = floor((n − 252)/63) + 1      (si n ≥ 252; si no, no se evalúa)
Una ventana FALLA si su p-value > α                (p SIN ajustar: es un diagnóstico, decisión E5)
                 o si no se puede evaluar           (decisión E10)
frac_fail = ventanas fallidas / TODAS las ventanas  (las no evaluables cuentan arriba y abajo)
Resultado INESTABLE si:  frac_fail > 40 %   o   β cambia de signo
```

**Ejemplo.** Con 1.500 observaciones de formación hay
`floor(1.248/63) + 1 = 20` ventanas. El resultado es inestable si fallan 9 o más
(9/20 = 45 % > 40 %), o si en alguna ventana `β` es positivo y en otra negativo
(la relación se invirtió). Con el mínimo de 500 observaciones hay solo 4 ventanas.

**Ventanas no evaluables (decisión E10).** Si en una ventana Engle–Granger no se
puede calcular (por ejemplo, una serie que no cambia de precio durante toda la
ventana) o da un estadístico −∞ (series colineales en esa ventana), la ventana
cuenta como **fallida**, con su motivo y sus fechas. No se convierte en un error
de todo el par: es un diagnóstico. El cambio de signo de `β` se evalúa solo con
las ventanas que tienen `β`.

**Poca potencia.** Con 252 observaciones, Engle–Granger detecta mal incluso
relaciones reales. Es esperable que muchos pares reales salgan «inestables»: eso
es información sobre lo frágil de la evidencia, no un error del laboratorio.

### 6.3 Del resultado de las pruebas al estado del par

Hay exactamente cinco estados. Si se activan varias causas, el estado principal
sigue esta precedencia (decisión E6), y **siempre** se listan todas las causas:

```text
⛔ Datos insuficientes  >  ⚠️ Supuestos dudosos  >  ⚠️ Evidencia insuficiente
                        >  ⚠️ Resultado inestable entre ventanas  >  ✅ Evidencia de cointegración en la ventana evaluada
```

✅ significa «hay evidencia en la ventana evaluada», nunca «cointegración
garantizada». El estado ⛔ cubre tanto la falta de datos (menos de 500
observaciones en formación) como los bloqueos por datos no aptos (monedas
distintas o desconocidas, precios ≤ 0 con spread logarítmico, el mismo activo en
las dos piernas).

El estado describe la **evidencia estadística**. Aparte, el panel «¿Por qué se
descartó este par?» lista las razones de aptitud para operar (OU no válido, vida
media fuera de [1, 126], series colineales, proxy ejecutable requerido, las dos
piernas operadas con el mismo instrumento, precios ejecutables ≤ 0, costes que
superan el PnL bruto…). Cualquier razón de ese panel,
o un estado distinto de ✅, hace que el backtest sea **solo ilustrativo**, con un
aviso que cita los motivos (decisión O5a).

**En el código:** `mrlab.stats.cointegration.rolling_eg_stability`,
`mrlab.stats.windows.rolling_windows`, `mrlab.analysis.pair_pipeline`.

---

## 7. El spread y el hedge ratio

### 7.1 Dos definiciones del spread

```text
Logarítmico (por defecto):  X_t = ln P_A,t − α − β·ln P_B,t      [log-puntos]
En precios:                 X_t = P_A,t − α − β·P_B,t            [moneda]
```

- `A` es la variable dependiente de la dirección elegida en Engle–Granger.
- `α` y `β` se estiman por MCO **solo con la muestra de formación** y quedan
  **fijos** en validación y prueba.
- **¿Por qué logarítmico por defecto?** Es invariante a la escala: un spread de
  1 USD significa cosas muy distintas si la acción vale 20 o 200, mientras que
  un 1 % es un 1 % en ambos casos. Además, `β` se interpreta como elasticidad.
  Exige precios estrictamente positivos (si no, el análisis se bloquea).
- **Spread en precios:** `β` se interpreta en unidades. Su volatilidad crece con
  el nivel de los precios, por lo que es más útil cuando ambos activos tienen
  precios parecidos y estables.

Estimación por MCO (con `y = f(P_A)`, `x = f(P_B)`, donde `f` es `ln` o la
identidad):

```text
β̂ = Cov(y, x) / Var(x)
α̂ = ȳ − β̂·x̄
Primera ecuación normal de MCO:  Σ_t û_t = 0   →   el spread tiene media EXACTAMENTE 0 en formación
```

### 7.2 El hedge ratio β: elasticidad frente a unidades

| Spread | Significado de β | Qué relaciona |
|---|---|---|
| Logarítmico | Elasticidad: un 1 % en B se asocia con un β % en A | **Nocionales:** por cada 1 USD en A, β USD en B |
| En precios | β unidades de B por cada unidad de A | **Cantidades:** por cada acción de A, β acciones de B |

**Error frecuente:** usar el `β` del spread logarítmico como si fueran unidades.
Con A a 50 USD, B a 200 USD y `β_log = 1`:

| | Pierna A | Pierna B | Resultado |
|---|---|---|---|
| Correcto (nocionales iguales) | 100 acciones = 5.000 USD | 25 acciones = 5.000 USD | Cobertura equilibrada |
| Incorrecto («β unidades») | 100 acciones = 5.000 USD | 100 acciones = 20.000 USD | La posición la domina B |

### 7.3 Consistencia α–μ: no restar dos veces el mismo nivel

Como `α` ya está dentro del spread, el residuo de formación tiene media cero. El
`μ` del OU se estima sobre **ese** residuo y se usa **tal cual** en el z-score.

`μ̂` sale ≈ 0, pero no exactamente 0, porque el AR(1) usa pares consecutivos
`(X_t, X_{t+1})`. Con `n` pares, `x̄₀` la media de `X_0..X_{n−1}` y `x̄₁` la de
`X_1..X_n`:

```text
μ̂ = â/(1 − b̂) = (x̄₁ − b̂·x̄₀)/(1 − b̂) = x̄₀ + (X_n − X_0) / (n·(1 − b̂))
```

Ambos términos son pequeños: `x̄₀ ≈ 0` porque el residuo tiene media cero, y el
segundo término decrece con `n`.

**El error que se evita:** restar el nivel dos veces. Por ejemplo, calcular
`z = (X_t − α̂)/σ_eq` con un `X_t` que ya tenía `α̂` restado, o estimar `μ` sobre
`ln A − β·ln B` (cuya media es ≈ `α̂`) y restarlo de un spread que ya excluía
`α̂`. Con `α̂ = 0,30` y `σ_eq = 0,05`:

```text
z_erróneo = z_correcto − 0,30/0,05 = z_correcto − 6
```

Cuando el spread está justo en su referencia (z correcto = 0), la pantalla
mostraría z = −6: una señal permanente de «comprar el spread» que además dispara el
stop de inmediato. Hay una prueba automática que verifica que `μ̂` estimado sobre
el residuo de formación es ≈ 0.

Una alternativa equivalente y válida: definir `X' = ln A − β·ln B` sin `α`. En ese
caso `μ̂' ≈ α̂` y el z-score es el mismo. El nivel va en el spread **o** en `μ`,
nunca en los dos.

### 7.4 Aviso sobre la inferencia MCO con series I(1) (decisión E7)

El aviso vale para cualquier par de series I(1), **estén o no cointegradas** (se muestra
en todos los análisis, también cuando Engle–Granger no encuentra evidencia):

- **Regresión espuria** (Granger y Newbold, 1974): si regresas un paseo aleatorio
  sobre otro **independiente**, es frecuente obtener un R² alto y un `β`
  «significativo» (|t| > 2). Por eso un R² alto **no prueba nada**.
- **Superconsistencia:** si las series sí están cointegradas, `β̂` converge al
  valor verdadero más rápido de lo habitual (su error se reduce como `1/n` en
  lugar de `1/√n`), pero su distribución no es normal y los errores estándar
  usuales de MCO no la describen bien (los residuos están autocorrelacionados y
  el regresor no es exógeno).

El laboratorio muestra el error estándar de `β` y el R² solo como referencia
descriptiva, con este aviso. La evidencia de cointegración la da Engle–Granger.
Estimadores como DOLS o FM-OLS quedan como extensión.

**En el código:** `mrlab.model.spread` (`transform`, `fit_hedge_ratio`,
`compute_spread`).

---

## 8. El proceso de Ornstein–Uhlenbeck

### 8.1 La ecuación y la intuición de cada parámetro

```text
dX_t = λ·(μ − X_t)·dt + σ·dW_t        (λ ≡ θ en otras notaciones)
```

**Intuición: una banda elástica.** Cuanto más se aleja el spread de `μ`, más
fuerte es el tirón que lo devuelve (el término `λ·(μ − X_t)`). Al mismo tiempo, un
ruido aleatorio (`σ·dW_t`) lo empuja en cualquier dirección. El spread vive en el
equilibrio entre esas dos fuerzas.

| Parámetro | Qué representa | Unidades |
|---|---|---|
| `λ` | Velocidad de reversión. Cada día, la desviación **esperada** respecto de `μ` se multiplica por `e^{−λ}` (para `λ` pequeño, se reduce ≈ `λ·100 %`) | 1/día de negociación |
| `μ` | **Referencia estadística del modelo:** el nivel alrededor del cual fluctuó el spread en formación. **No** es un «valor justo» ni un objetivo de precio | unidades del spread |
| `σ` | Intensidad del ruido | unidades del spread / √día |
| `σ_eq = σ/√(2λ)` | Tamaño típico de las desviaciones a largo plazo | unidades del spread |
| Vida media `= ln 2/λ` | Tiempo en que la desviación **esperada** se reduce a la mitad | días de negociación |

**De dónde sale `σ_eq`.** El ruido añade varianza a ritmo `σ²` por unidad de
tiempo, y el tirón la elimina a ritmo `2λ·Var`. En equilibrio, ambas se igualan:

```text
dVar/dt = σ² − 2λ·Var = 0    →    Var = σ²/(2λ)    →    σ_eq = σ/√(2λ)
```

Más ruido ensancha el rango del spread; una reversión más rápida lo estrecha.

### 8.2 La transición exacta (derivación)

Se multiplica `X_t` por el factor integrante `e^{λt}`. Por la regla de Itô (aquí no
aparece término extra porque `e^{λt}` es determinista y lineal en `X`):

```text
d(e^{λt}·X_t) = e^{λt}·(λ·X_t·dt + dX_t) = e^{λt}·(λ·μ·dt + σ·dW_t)
```

Integrando entre `t` y `t + Δt` y dividiendo por `e^{λ(t+Δt)}`:

```text
X_{t+Δt} = μ + (X_t − μ)·e^{−λΔt} + σ·∫_t^{t+Δt} e^{−λ(t+Δt−s)} dW_s
```

La integral estocástica es normal con media 0 y, por la isometría de Itô,
varianza `σ²·∫_0^{Δt} e^{−2λu} du = σ²·(1 − e^{−2λΔt})/(2λ)`. Entonces:

```text
X_{t+Δt} = μ + (X_t − μ)·e^{−λΔt} + ε_t,     ε_t ~ N(0, σ_eq²·(1 − e^{−2λΔt}))
```

Esto es exactamente un **AR(1)**:

```text
X_{t+Δt} = a + b·X_t + ε_t,     ε_t ~ N(0, s²)
b  = e^{−λΔt}
a  = μ·(1 − b)
s² = σ_eq²·(1 − b²) = σ²·(1 − b²)/(2λ)
```

**Exacta, no aproximada.** No hay error de discretización para ningún `Δt`. El
laboratorio la usa tanto para estimar como para simular. La aproximación de Euler
(`b ≈ 1 − λΔt`) se degrada cuando la reversión es rápida:

| `λΔt` | Euler `1 − λΔt` | Exacta `e^{−λΔt}` |
|---|---|---|
| 0,05 | 0,9500 | 0,9512 |
| 0,50 | 0,5000 | 0,6065 |

### 8.3 El estimador AR(1)

Se estima el AR(1) por MCO con constante sobre los pares consecutivos
`(X_t, X_{t+1})` del spread de formación, y luego se invierten las relaciones de
la sección 8.2 (decisión O1):

```text
b̂  = Σ (X_t − x̄₀)·(X_{t+1} − x̄₁) / Σ (X_t − x̄₀)²
â  = x̄₁ − b̂·x̄₀
s² = Σ ε̂_t² / (n − 2)                 (n = número de pares; ε̂_t = X_{t+1} − â − b̂·X_t)

Si 0 < b̂ < 1:
  λ̂     = −ln(b̂) / Δt
  μ̂     = â / (1 − b̂)
  σ̂     = sqrt( 2·λ̂·s² / (1 − b̂²) )
  σ̂_eq  = σ̂ / sqrt(2·λ̂) = s / sqrt(1 − b̂²)
  vida media = ln 2 / λ̂
```

Cada fórmula sale de despejar la sección 8.2: `b = e^{−λΔt}` da `λ`;
`a = μ(1 − b)` da `μ`; `s² = σ²(1 − b²)/(2λ)` da `σ`. Con `Δt` constante, MCO
sobre el AR(1) coincide con la máxima verosimilitud condicional. Solo se usan
pares con ambos valores disponibles (un hueco nunca crea una transición
ficticia) y se exigen al menos 30 observaciones.

**Ejemplo.** Un spread logarítmico da `â = 0,0004`, `b̂ = 0,95`, `s = 0,0195`:

| Parámetro | Cálculo | Resultado |
|---|---|---|
| `λ̂` | `−ln 0,95` | 0,0513 por día |
| `μ̂` | `0,0004 / 0,05` | 0,008 log-puntos |
| `σ̂` | `sqrt(2·0,0513·0,0195² / (1 − 0,9025))` | 0,0200 log-puntos/√día |
| `σ̂_eq` | `0,0195 / sqrt(0,0975)` | 0,0624 log-puntos (≈ 6,2 %) |
| Vida media | `0,693 / 0,0513` | 13,5 días de negociación |

### 8.4 Media y varianza condicionales

Con `Δt = h` en la sección 8.2:

```text
E[X_{t+h} | X_t]   = μ + (X_t − μ)·e^{−λh}
Var[X_{t+h} | X_t] = σ_eq²·(1 − e^{−2λh})

Cuando h → ∞:  E → μ,  Var → σ_eq²    (distribución estacionaria N(μ, σ_eq²))
```

**Vida media.** Es el `h` en que la desviación esperada cae a la mitad:
`(X_t − μ)·e^{−λh} = ½·(X_t − μ)`, de donde `h = ln 2/λ`.

**Ejemplo.** `λ = 0,05` por día, `σ = 0,02`, `μ = 0`, entonces
`σ_eq = 0,02/√0,1 = 0,0632`, y vida media = 13,9 días. Partimos de
`X_t = 2·σ_eq = 0,1265` (z = 2):

| h (días) | Media condicional | z esperado | Desviación condicional | Intervalo 95 % |
|---|---|---|---|---|
| 1 | 0,1203 | 1,90 | 0,0195 | [0,0821 ; 0,1586] |
| 5 | 0,0985 | 1,56 | 0,0397 | [0,0208 ; 0,1763] |
| 14 | 0,0628 | 0,99 | 0,0549 | [−0,0448 ; 0,1704] |
| 20 | 0,0465 | 0,74 | 0,0588 | [−0,0687 ; 0,1618] |
| 60 | 0,0063 | 0,10 | 0,0632 | [−0,1175 ; 0,1301] |

Lectura: la reversión es una **tendencia**, no una promesa. A 20 días, la media
esperada sigue siendo positiva, pero el intervalo ya incluye valores negativos
(el spread pudo cruzar `μ`) y valores más altos que el de partida.

**Tiempo esperado de una operación.** El camino medio va de `z_e` a `z_s` en
`h = ln(z_e/z_s)/λ`. De 2,0 a 0,5: `ln 4/λ` = 2 vidas medias (27,7 días con
`λ = 0,05`). El tiempo máximo por defecto, 3 vidas medias (sección 11), deja
margen sobre ese valor medio.

### 8.5 Cuándo el ajuste OU es válido (decisión O7)

En un OU, `b = e^{−λΔt}` con `λ > 0`, así que **siempre** `0 < b < 1`.

- **`b̂ ≥ 1`:** implicaría `λ = −ln b ≤ 0`, es decir, ningún tirón hacia `μ`
  (`b = 1`, paseo aleatorio) o un empuje que aleja (`b > 1`). La vida media sería
  infinita o negativa y `1 − b² ≤ 0` hace imposible calcular `σ`. Estado: «no
  estacionario».
- **`b̂ ≤ 0`:** `ln b` no existe (`b < 0`) o es −∞ (`b = 0`). Un `b` negativo
  significa que el spread tiende a cambiar de signo de una observación a la
  siguiente (oscila), algo que un OU observado a intervalos regulares no puede
  producir.

En ambos casos el laboratorio muestra «el spread no muestra reversión
estacionaria compatible con un OU» y **no** calcula `λ`, `μ`, `σ`, vida media,
bandas ni z-score. Sin z no hay estrategia (decisión O5).

**`0 < b̂ < 1` no basta: el sesgo de Dickey–Fuller.** Cuando el verdadero `b` es
1 (paseo aleatorio), MCO lo subestima: `b̂` queda por debajo de 1 casi siempre.
Si la validez fuera solo `0 < b̂ < 1`, un paseo aleatorio saldría como «OU
válido» con una vida media finita y engañosa (por ejemplo, `b̂ = 0,99` da una vida
media de 69 días). Por eso el laboratorio exige además que la prueba de
Dickey–Fuller **aumentada** (ADF, sección 3.2) **rechace** la raíz unitaria:

```text
Δx_t = [c] + γ·x_{t−1} + Σ_{j=1..p} φ_j·Δx_{t−j} + e_t     (p elegido por AIC, máximo 12)
τ = γ̂ / EE(γ̂)

Válido  ⇔  0 < b̂ < 1   y   p-value(τ) ≤ α            (equivale a τ ≤ c_α)
```

`α` es el nivel de evidencia del análisis (`alpha_level`, 0,05 por defecto). La
constante `[c]` solo se incluye para una serie observada (ver la tabla de valores
críticos más abajo). El reparto de tareas es claro: el AR(1) de la sección 8.3 **estima** `a`, `b`, `λ`,
`μ` y `σ`; el ADF **decide** si hay evidencia de que el spread revierta.

**¿Por qué con rezagos?** Si los cambios del spread tienen memoria, la prueba sin
rezagos (`τ = (b̂ − 1)/EE(b̂)` del AR(1)) se equivoca. El caso típico es el ruido
de microestructura: un cierre con un pequeño error de medición. Si
`x_t = paseo_t + ruido_t`, los cambios `Δx_t` tienen autocorrelación negativa (con
la misma volatilidad en el paseo y en el ruido, `ρ₁ = −1/3`): el ruido de hoy se
deshace mañana, y eso parece reversión. Los términos `Δx_{t−j}` del ADF absorben
esa memoria de corto plazo.

**Ejemplo** (paseo aleatorio con volatilidad diaria del 1 % más un ruido de
medición del 1 %, 900 observaciones, semilla 11; lo reproduce el código del
laboratorio):

| Prueba | Estadístico | Rezagos | p-value | Conclusión al 5 % |
|---|---|---|---|---|
| Dickey–Fuller sin rezagos (regla anterior) | −3,93 | 0 | 0,0018 | «OU válido», vida media 20,0 días |
| ADF con rezagos por AIC (regla actual) | −2,31 | 2 | 0,170 | No se distingue de un paseo aleatorio |

La autocorrelación de los cambios es −0,34: el AR(1) ve un `b̂ = 0,966` que no
significa nada, porque la serie no tiene ningún nivel al que volver.

**¿Qué valores críticos?** Dependen de cómo se obtuvo la serie, por la misma
razón de la sección 4.2:

| Serie a la que se aplica la prueba | Regresión ADF | p-values de MacKinnon | `c` al 5 % |
|---|---|---|---|
| Serie observada (p. ej. una simulación) | con constante | Dickey–Fuller, N = 1 | −2,86 |
| Spread del par: **residuo** de la regresión de formación (α y β estimados con los mismos datos) | sin constante (el residuo de MCO ya tiene media cero) | Engle–Granger, N = 2 | −3,34 |

MCO elige `α` y `β` para que el residuo sea lo más pequeño posible, así que el
spread de un par parece más estacionario de lo que es: con la tabla N = 1 la
prueba lo aceptaría demasiadas veces. Para el spread del par, la prueba del
laboratorio es **exactamente el paso interno de Engle–Granger** (`coint` aplica
ese mismo ADF sin constante al residuo y usa esa misma tabla). Por eso:

```text
OU válido sobre el spread de formación  ⇔  0 < b̂ < 1  y  p de Engle–Granger SIN AJUSTAR (dirección elegida) ≤ α
```

Se decide con el p-value. El valor crítico que se muestra es el que corresponde
exactamente a ese p-value (se obtiene invirtiendo la fórmula de MacKinnon), así
que «estadístico ≤ valor crítico» y «p-value ≤ α» nunca se contradicen. La tabla
con corrección de muestra finita da casi lo mismo (con 899 transiciones, −3,343
frente a −3,336 al 5 % con N = 2), pero haría discrepar al OU de Engle–Granger
justo en esa franja.

**Ejemplo** (la demo con el par sintético SINT-COI): Engle–Granger de A sobre B da
un estadístico −6,611 con 0 rezagos; el ADF del spread da −6,61 con 0 rezagos,
frente a un valor crítico de −3,34 al 5 % y un p-value < 0,0001. Es el mismo
número porque es el mismo cálculo.

**Relación con el estado del par.** Engle–Granger decide el estado con el p-value
**ajustado** por Benjamini–Hochberg (sección 5.4), que nunca es menor que el p sin
ajustar. Por tanto, un par ✅ siempre supera la prueba de raíz unitaria del OU.
Lo contrario no es cierto: si `p sin ajustar ≤ α < p ajustado`, el OU es válido
pero el estado es ⚠️ Evidencia insuficiente, y el backtest se muestra solo como
ilustración (decisión O5).

**Comprobación por simulación** (2.000 repeticiones de 900 observaciones, como una
formación de 1.500 con la división 60/20/20; porcentaje de casos que salen «OU
válido»; lo ideal es ≈ 5 %):

| Caso | `0 < b̂ < 1` (regla original) | Tabla | Sin rezagos (regla anterior) | ADF (regla actual) |
|---|---|---|---|---|
| Paseo aleatorio observado | 96,2 % | N = 1 | 4,8 % | 5,3 % |
| Residuo de MCO entre dos paseos independientes | 99,1 % | N = 1 (incorrecta) | 13,3 % | 14,3 % |
| Residuo de MCO entre dos paseos independientes | 99,1 % | N = 2 | 4,8 % | 5,4 % |
| Paseo aleatorio + ruido de medición del 0,5 % | 98,8 % | N = 1 | 11,9 % | 5,2 % |
| Paseo aleatorio + ruido de medición del 1 % | 100,0 % | N = 1 | 38,0 % | 5,7 % |

Con la regla original, casi todos los paseos aleatorios pasaban como OU válidos.
Con la tabla correcta y los rezagos, la tasa de falsos «OU válidos» queda cerca
del 5 % nominal, también con ruido de microestructura. En el análisis completo de
200 pares de paseos aleatorios independientes de 1.500 observaciones, con la regla
original los 200 daban un OU «válido»; con la regla actual, 21 (10,5 %) y ninguno
✅. Supera el 5 % porque el laboratorio elige la dirección de Engle–Granger con
menor p-value, y eso favorece el spread que más parece estacionario. En los 200
casos la validez del OU coincidió con Engle–Granger sin ajustar.

**Si la prueba no rechaza** (`near_unit_root`: `0 < b̂ < 1` pero `b̂` no se
distingue de 1): el estado del ajuste es «no estacionario», se muestran `b̂`, el
estadístico, sus rezagos, su p-value y el valor crítico, y no se calculan `λ`,
`μ`, `σ`, vida media ni bandas. El par recibe la razón de descarte
`OU_NO_ESTACIONARIO`, que bloquea la estrategia. Si la prueba no se puede calcular
(por ejemplo, con faltantes se usa el tramo continuo más largo, y tiene menos de
30 observaciones), el ajuste es «datos insuficientes».

**Ruido de redondeo.** Si las dos piernas son idénticas o proporcionales, el
spread es casi nulo y solo contiene ruido numérico. El laboratorio compara la
desviación del spread con la escala de las series (la desviación de `ln A` en
formación): si es menor que `10⁻¹⁰` veces esa escala, el ajuste es «datos
insuficientes» (decisión O8).

**Avisos de vida media:** más de 126 días (medio año de negociación) es
demasiado lenta para operar con este horizonte. Menos de 1 día no es operable ni
fiable con datos diarios. Por ejemplo, `b̂ = 0,4` da `λ̂ = 0,92` y una vida media
de 0,76 días.

### 8.6 Error estándar de μ̂ (decisiones O1 y O2)

**Intuición.** En un spread que revierte despacio, dos observaciones seguidas son
casi la misma información. Para estimar el nivel medio, 5.000 días de un spread
lento valen mucho menos que 5.000 datos independientes.

Las autocorrelaciones de un AR(1) estacionario son `b^k`, y la varianza de la
media muestral es:

```text
Var(x̄) ≈ (σ_eq²/n)·(1 + 2·Σ_{k≥1} b^k) = (σ_eq²/n)·(1 + b)/(1 − b)

EE(μ̂)       = σ_eq · sqrt( (1 + b) / ((1 − b)·n) )
n_efectivo   = n·(1 − b)/(1 + b)
```

**Ejemplo (prueba de recuperación).** `λ = 0,05`, `b = e^{−0,05} = 0,9512`,
`n = 5.000`:

```text
n_efectivo = 5.000 · 0,0488 / 1,9512 ≈ 125
EE(μ̂)     = σ_eq / sqrt(125) ≈ 0,089·σ_eq
```

5.000 observaciones equivalen a unas 125 independientes para estimar `μ`. Por
eso la prueba exige `|μ̂ − μ| ≤ 3·EE(μ̂)` en lugar de un error relativo (con
`μ = 0`, el error relativo ni siquiera está definido). Con la semilla 42 el error
queda en torno a `0,13·σ_eq` (≈ 1,4 EE): un resultado normal. Exigir
`|μ̂| < 0,10·σ_eq` (≈ 1,12 EE) fallaría en alrededor de una de cada cuatro
semillas sin que el estimador tenga error alguno.

**La misma lógica para `λ`.** `EE(b̂) ≈ sqrt((1 − b²)/n)` y
`EE(λ̂) ≈ EE(b̂)/b`. Con `λ = 0,05`:

| n | Error relativo típico de `λ̂` | Vida media con ± 2 EE |
|---|---|---|
| 5.000 | ≈ 9 % | 11,7 a 17,0 días |
| 1.000 | ≈ 20 % | 9,8 a 23,5 días |
| 252 | ≈ 41 % | 7,6 a 75,8 días |

`λ` es el parámetro más difícil de estimar. Esto explica por qué varía tanto entre
ventanas de 252 observaciones y por qué las bandas que ignoran la incertidumbre de
parámetros son demasiado estrechas (sección 9).

### 8.7 Diagnóstico: residuos y estabilidad

Si el AR(1) captura la dinámica del spread, sus residuos
`ε̂_t = X_{t+1} − â − b̂·X_t` deben parecer ruido sin memoria.

```text
ACF:        ρ̂_k para k = 1..20,  banda aproximada ± 1,96/√n
Ljung–Box:  Q(m) = n·(n + 2)·Σ_{k=1..m} ρ̂_k² / (n − k)  ~  χ² con m − 1 grados de libertad
```

- Se resta 1 grado de libertad porque se estimó un coeficiente AR.
- Se calcula con `m = 10` y `m = 20`. Si `p(20) < 0,05` se detecta
  autocorrelación: el AR(1)/OU no captura toda la dinámica, y las bandas, los
  intervalos y la vida media pueden ser poco fiables.
- No detectar autocorrelación es compatible con el modelo, pero no prueba que sea
  correcto.

**Estabilidad del OU (decisión E8).** Se ajusta el AR(1) en las mismas ventanas
de la sección 6 (252 observaciones, paso 63) sobre el spread de formación con `α`
y `β` **fijos** (el spread que realmente se opera). En cada ventana con
`0 < b̂ < 1` se calculan `λ`, `μ`, `σ` y la vida media, **sin exigir** que la
prueba de raíz unitaria rechace:

```text
CV(λ) = desviación estándar(λ_ventanas) / media(λ_ventanas)     (ddof = 1, ventanas con 0 < b̂ < 1)
```

Cuanto mayor es el CV, menos estable es la velocidad de reversión. Con pocas
observaciones por ventana es esperable cierta variación (ver la tabla de la
sección 8.6).

La prueba ADF de cada ventana se informa **aparte** (rechaza o no, estadístico,
rezagos y p-value), con los valores críticos de una serie observada (N = 1): la
ventana es un tramo de un spread cuyos `α` y `β` se estimaron con toda la
formación, no en la ventana, así que la corrección N = 2 no corresponde.

¿Por qué no filtrar las ventanas con la prueba? Porque con 252 observaciones tiene
poca potencia: en un OU verdadero muchas ventanas no rechazan, y las que sí lo
hacen son las de `λ` más alto. Quedarse solo con ellas haría que la vida media
pareciera más corta y el CV más pequeño de lo que son. Simulación (pares
cointegrados de 1.500 observaciones; ventanas de 252 sobre los 900 datos de
formación; 100 pares por fila, 400 en la de paseos):

| Spread | Ventanas con parámetros | Mediana de la vida media en las ventanas | La prueba ADF rechaza en |
|---|---|---|---|
| OU con `λ = 0,05` (vida media 13,9 días) | 100 % | 10,8 días | 48 % de las ventanas |
| OU con `λ = 0,1` (vida media 6,9 días) | 100 % | 6,1 días | 93 % de las ventanas |
| Paseos aleatorios independientes (no hay OU) | — | — | 7,2 % de las ventanas |

Lectura: con un OU lento, la mitad de las ventanas «no rechaza» aunque el spread
revierta, así que no rechazar en una ventana no prueba que la dinámica haya
cambiado. La vida media de las ventanas sale algo más corta que la verdadera
porque el AR(1) sobrestima `λ` en muestras cortas. Si se exigiera el rechazo con
los valores críticos N = 2 (regla anterior), con `λ = 0,05` solo el 17 % de las
ventanas tenía parámetros, la mediana bajaba a 6,6 días y 48 de los 100 pares se
quedaban sin CV(λ). Con paseos
independientes la prueba rechaza algo más del 5 % nominal porque `α` y `β` se
estimaron con toda la formación y por la selección de rezagos en muestras cortas.
La validez del OU la decide siempre el ajuste de toda la formación (sección 8.5).

**En el código:** `mrlab.model.ou` (`fit_ou`, `adf_unit_root_test`,
`conditional_mean`, `conditional_variance`, `forecast`, `simulate_ou_exact`,
`simulate_paths_summary`), `mrlab.model.diagnostics` (`residual_diagnostics`,
`rolling_ou_stability`).

---

## 9. Bandas, intervalos e incertidumbre de parámetros

Son tres cosas distintas que se suelen confundir:

| Objeto | Fórmula | Responde a |
|---|---|---|
| **Bandas estacionarias** | `μ ± k·σ_eq` (k = 1, 2) | ¿Dónde suele moverse el spread a largo plazo? |
| **Intervalo predictivo condicional** | `E[X_{t+h} \| X_t] ± 1,96·sqrt(Var[X_{t+h} \| X_t])` | Partiendo del valor de hoy, ¿dónde podría estar dentro de `h` días? |
| **Incertidumbre de parámetros** | No incluida en la v1 | ¿Cuánto me equivoco al estimar `λ`, `μ` y `σ`? |

- Los intervalos condicionales (al 95 %, normales, decisión O3) son **más
  estrechos** a horizontes cortos y se acercan a la banda estacionaria cuando `h`
  crece. Con `λ = 0,05`, la desviación condicional es el 31 % de `σ_eq` a 1 día,
  el 63 % a 5 días y el 93 % a 20 días.
- Bandas e intervalos usan `λ̂`, `μ̂` y `σ̂` **como si fueran exactos**. Como no
  lo son (sección 8.6), ambos son más estrechos de lo que deberían. La interfaz lo
  avisa. El bootstrap por bloques queda como extensión.
- Los umbrales de z ± 2 de la estrategia equivalen a las bandas estacionarias
  `μ ± 2·σ_eq`.

Pronósticos que muestra el laboratorio: `h = 1, 5 y 20` días, desde el último dato
de formación.

**En el código:** `mrlab.model.ou.forecast`.

---

## 10. z-score fijo y z-score móvil

**z fijo (el que usa la estrategia):**

```text
z_t = (X_t − μ̂) / σ̂_eq        con μ̂ y σ̂_eq FIJOS, estimados en formación
```

Dice cuántas desviaciones estacionarias separan al spread de su referencia
estadística. Como los parámetros son de formación, en validación y prueba no usa
información futura ni necesita periodo de calentamiento.

**z móvil (solo comparación pedagógica):**

```text
z_t^móvil = (X_t − m_t) / s_t
m_t, s_t = media y desviación estándar (ddof = 1) de las últimas w observaciones, hasta t inclusive
```

Con `w = 63` por defecto. No usa información futura, pero tiene tres problemas:

1. **Persigue al spread.** Si la relación se rompe y el spread salta a un nivel
   nuevo, la media móvil lo alcanza en `w` observaciones y el z vuelve a 0. Parece
   una reversión que en los precios nunca ocurrió. El z fijo, en cambio, se queda
   en valores extremos y deja ver el problema.
2. Su escala `s_t` no es la `σ_eq` del modelo: los umbrales pierden su
   interpretación en términos del OU.
3. Añade un parámetro más (`w`) que ajustar, con más riesgo de sobreajuste.

**En el código:** `mrlab.model.ou.zscore`, `mrlab.model.ou.rolling_zscore`.

### 10.1 Spread recalibrado: por qué no es un único OU

**Intuición.** Con β fijo, el spread de validación y prueba sigue la misma fórmula
que en formación, y z mide distancias en unidades de un único OU. Si β se
recalibra cada 21 días, cada tramo tiene su propio spread y su propio OU. La
serie que resulta de pegar los tramos no tiene una vida media, unas bandas ni una
σ_eq únicas: cada tramo trae las suyas.

**Fórmula** (decisión H18; f = ln con spread logarítmico, identidad con spread en
precios):

```text
Malla:        t_k = último día de formación + k·c       (c = «cada», 21 por defecto; campo every)
Estimación:   MCO de f(y) sobre f(x) en [t_k − w + 1, t_k]  → α_k, β_k   (w = ventana, 252; campo window)
              OU del residuo de esa misma regresión                → b̂_k, μ_k, σ_eq,k, λ_k
Validez:      0 < b̂_k < 1 y datos suficientes                     (sección 10.2)
Uso, para t_k < t ≤ t_{k+1}:
              X_t = f(y_t) − α_k − β_k·f(x_t)
              z_t = (X_t − μ_k) / σ_eq,k
```

- Los parámetros del tramo k solo usan datos ≤ t_k y se aplican desde t_k + 1: no
  hay información futura.
- z salta en los cambios de tramo aunque los precios no se muevan, porque cambian
  α_k, β_k, μ_k y σ_eq,k. El gráfico marca esos saltos.
- La vida media, las bandas y σ_eq de la pestaña 4 son las del spread con β fijo
  de formación; no describen el spread recalibrado. La formación (ilustrativa)
  usa siempre el β fijo.
- Con una posición abierta, al cierre del primer día de un tramo nuevo (t_k + 1)
  se decide el ajuste, que se ejecuta al cierre siguiente, como toda orden del
  motor (rebalanceo): se mantiene `q_y` y la pierna x va a `q_x* = −β_k·q_y·P_y/P_x`
  con spread logarítmico y `q_x* = −β_k·q_y` con spread en precios, con los
  precios del cierre de la ejecución. Ese primer día, z ya se mide con β_k pero la
  cobertura sigue siendo la de β_{k−1}: un día de retraso, sin información futura.
  Por eso la fecha de `rebalanceos.csv` es la sesión siguiente a «aplica desde» de
  `recalibraciones.csv`. Cada ajuste paga comisión y slippage sobre `|Δq_x|·P_x`
  (sección 15.1).

El laboratorio lo muestra con este texto:

> «Con β recalibrado, el spread se redefine cada 21 días: X_t = f(y_t) − α_k −
> β_k·f(x_t). Cada tramo tiene su propio OU (μ_k, σ_eq,k, λ_k), así que la serie
> completa no es un único proceso OU de parámetros constantes: la vida media, las
> bandas y σ_eq de la pestaña 4 se refieren al spread con β fijo de formación.
> Recalibrar adapta β a lo que pase, también a una relación que se está rompiendo,
> y cada ajuste paga costes de rebalanceo.»

**Ejemplo: `SINT-RUP` (datos SINTÉTICOS), solo con la validación.** El β
verdadero pasa de 1,0 a 1,4 el 2022-04-25, dentro de la validación de 60/20/20
(del 2021-06-14 al 2022-08-05: 75 de sus 300 sesiones son posteriores al cambio),
con λ = 0,1 y σ = 0,004, así que σ_eq = σ/√(2λ) = 0,004/√0,2 ≈ 0,0089.

- **β fijo** (1,0014, estimado en formación): tras el cambio, el spread acumula
  0,4·Δln x. Un movimiento de x del 10 % añade 0,4·ln 1,1 = 0,0381, unas 4,26 σ_eq
  (por encima del stop de 3,5); uno del 5 % añade 0,0195, unas 2,18 σ_eq. En la
  validación, el |z| máximo es 3,68 (el 2022-07-19) y una de sus 5 operaciones
  termina por el stop en z.
- **β recalibrado** (ventana 252, cada 21): la validación tiene 15 tramos, todos
  válidos, con β_k entre 0,95 y 1,07, σ_eq,k entre 0,0080 y 0,0099 y vida media
  entre 5,4 y 7,6 días: 15 OU distintos, no uno. β_k solo empieza a subir en el
  último tramo (1,07 desde el 2022-07-29), porque su ventana tiene 69 de sus 252
  observaciones después del cambio: una ventana de 252 tarda meses en llenarse de
  datos posteriores. El |z| máximo es 3,61 y también una de sus 5 operaciones
  termina por el stop en z.

En esta validación, β fijo y β recalibrado casi no se distinguen: el cambio llega
demasiado tarde para que la ventana lo absorba. La prueba no sirve para
desempatar. Se evalúa una sola vez, en un estudio, con el modo elegido antes de
verla: ejecutar la prueba del mismo par y periodo con β fijo y después con β
recalibrado marca el segundo estudio como «prueba contaminada» (sección 8.1 de la
especificación). Es un cambio de β limpio en datos simulados. Con datos reales,
recalibrar también se adapta a una relación que se está rompiendo, y un tramo
válido no prueba que la relación siga viva (sección 10.2).

**En el código:** `mrlab.model.recalibration` (`recalibration_path`,
`RECALIBRATION_EXPLANATION`), `mrlab.analysis.runner` (z por tramos de la
validación y la prueba) y `mrlab.backtest.engine` (rebalanceo y salida
`recalibracion`).

### 10.2 Potencia de la ventana de 252 observaciones de cada recalibración

**Intuición.** Un OU verdadero con vida media de 14 días, observado durante 252
días, no siempre parece estacionario: la prueba ADF necesita muestras largas para
distinguir una reversión lenta de un paseo aleatorio. Si cada tramo tuviera que
pasar la regla O7 completa (sección 8.5), un par cointegrado de verdad perdería
muchos tramos por falta de potencia, y el alumno lo leería como una ruptura.

**Regla** (decisión H32, la misma que la estabilidad del OU, E8):

```text
Tramo válido  ⇔  datos suficientes  y  0 < b̂_k < 1
ADF del residuo del tramo (N = 2):        se calcula y se informa (cuántos tramos rechazan); NO decide
Vida media del tramo fuera de [1, 126]:   se marca; NO invalida
Permiso para operar:                      el de la formación (O7 completo)
Tramo no válido:                          cierra la posición y no deja entrar (motivo «Recalibración de β»)
```

**Medición.** `cd backend && python scripts/potencia_tramos.py` (semilla 20261206,
300 réplicas por fila, datos SIMULADOS): x es un paseo aleatorio con deriva 0,0002
y volatilidad 0,01; y = x + u, con u un OU discreto de b = e^{−λ}. En cada réplica
se estima la MCO de y sobre x en la ventana y se ajusta el OU del residuo con
`fit_ou` (residuo estimado, 12 rezagos como máximo).

| λ verdadero | Vida media | Ventana | O7 completo (el ADF rechaza, N = 2) | 0 < b̂ < 1 | 0 < b̂ < 1 y vida media en [1, 126] |
|---|---|---|---|---|---|
| 0,05 | 13,9 d | 252 | 0,33 | 1,00 | 1,00 |
| 0,05 | 13,9 d | 504 | 0,82 | 1,00 | 1,00 |
| 0,10 | 6,9 d | 252 | 0,84 | 1,00 | 1,00 |
| 0,10 | 6,9 d | 504 | 0,99 | 1,00 | 1,00 |
| 0,25 | 2,8 d | 252 | 0,99 | 1,00 | 1,00 |
| 0,25 | 2,8 d | 504 | 1,00 | 1,00 | 1,00 |
| 0 | sin reversión | 252 | 0,07 | 0,99 | 0,95 |
| 0 | sin reversión | 504 | 0,04 | 0,99 | 0,90 |

Cómo leerla:

- **O7 completo filtra por potencia.** Con λ = 0,05 y 252 observaciones, solo el
  33 % de los tramos de un OU verdadero lo pasaría (un tercio); con 504, el 82 %.
  Con λ = 0,10, el 84 % y el 99 %.
- **0 < b̂ < 1 no inventa rupturas:** el 100 % de los tramos de un OU verdadero es
  válido en todas las filas.
- **Pero tampoco las detecta.** Sin reversión (λ = 0, una relación rota), el 99 %
  de los tramos sigue teniendo 0 < b̂ < 1 (es el sesgo de Dickey–Fuller de la
  sección 8.5); exigir además la vida media en [1, 126] solo lo baja al 95 % y al
  90 %.

Por eso un tramo de recalibración solo exige 0 < b̂ < 1, el ADF de su ventana se
muestra sin decidir y **un tramo de recalibración válido no prueba que la relación
siga viva**. La evidencia de
cointegración del par es la de la formación; la recalibración no la renueva. El
laboratorio lo dice así:

> «Potencia. Cada β de la recalibración se estima con las 252 observaciones
> anteriores a su tramo de recalibración. Con tan pocas, la prueba ADF tiene poca
> potencia: con un OU verdadero de vida media de 14 días, rechaza la raíz unitaria
> solo en un tercio de las ventanas de 252. Por eso un tramo de recalibración solo
> exige 0 < b̂ < 1 y el ADF de su ventana se muestra sin decidir. La otra cara: un
> tramo de recalibración válido no prueba que la relación siga viva. Con una
> relación rota, casi todos los tramos de recalibración siguen teniendo
> 0 < b̂ < 1. La evidencia de cointegración del par es la de la formación; la
> recalibración no la renueva.»

Ese texto es el de una ventana de 252 observaciones o menos. Con una ventana más
larga el ADF gana potencia (con λ = 0,05, rechaza en el 82 % de las ventanas de
504), así que la nota ya no dice «con tan pocas»: dice «Con más de 252, la prueba
ADF gana potencia: … rechaza la raíz unitaria en un tercio de las ventanas de 252 y
en el 82 % de las de 504. Aun así, la regla no cambia con la ventana…», y sigue con
la misma «otra cara». Del mismo modo, el resumen de los tramos solo llama «baja
potencia» al ADF informativo con 252 observaciones o menos («informativo, con 504
observaciones» con una ventana de 504).

**En el código:** `mrlab.model.recalibration` (`recalibration_power_note`, que elige
entre `RECALIBRATION_POWER_NOTE` y `RECALIBRATION_POWER_NOTE_LONG_WINDOW`, y
`segments_summary`) y `backend/scripts/potencia_tramos.py` (la misma tabla; con
`--json`, en JSON).

---

## 11. Reglas de la estrategia

### 11.1 Parámetros por defecto

| Parámetro | Valor por defecto |
|---|---|
| Entrada (z) | ± 2,0 |
| Salida (z) | ± 0,5 |
| Stop-loss (z) | ± 3,5 |
| Stop-loss monetario | 5 % del capital inicial asignado al par |
| Tiempo máximo | 3 × vida media, redondeado, mínimo 5 observaciones |
| Enfriamiento tras stop | 5 observaciones |
| Capital inicial | 10.000 USD |
| Exposición bruta objetivo | 100 % del capital |
| Apalancamiento máximo | 2× |
| Ventas en corto | Permitidas (configurable) |

Requisito: `salida < entrada < stop`. La estrategia solo existe si el OU es
válido (decisiones O5 y O7) y no hay ninguna razón que bloquee la simulación
(series colineales, índice o futuro sin instrumento ejecutable, precios
ejecutables ≤ 0). Si el par no está en ✅ o tiene alguna razón de descarte, el
backtest se permite con un aviso permanente de «resultado solo ilustrativo» que
cita los motivos (decisión O5a).

### 11.2 Entradas

```text
z_t > +entrada  →  VENDER el spread   (corto A; largo B si β > 0)
z_t < −entrada  →  COMPRAR el spread  (largo A; corto B si β > 0)
```

No hay entradas con posición abierta, en estado CERRANDO, durante el
ENFRIAMIENTO ni en un lado bloqueado por el rearme.

### 11.3 Salidas y su prioridad

| Condición | Corto del spread | Largo del spread |
|---|---|---|
| Salida normal (decisión S1) | `z ≤ +salida` | `z ≥ −salida` |
| Stop por z | `z ≥ +stop` | `z ≤ −stop` |
| Stop monetario (decisión S6) | PnL neto acumulado de la operación ≤ −5 % × capital inicial | igual |
| Tiempo máximo | observaciones desde la ejecución de la entrada ≥ máximo | igual |

- **Salidas direccionales (S1).** Leer «|z| ≤ salida» literalmente dejaría
  abierta una posición corta si z salta de +1 a −1, es decir, si el spread revirtió
  **más allá** de `μ` a tu favor.
- **Prioridad si coinciden varias:** stop monetario > stop por z > tiempo máximo >
  salida normal. Se registran **todas** las condiciones activas y la aplicada.
- **Stop monetario:** con 10.000 USD de capital, se activa cuando la operación
  pierde 500 USD netos (costes incluidos). Se evalúa al cierre `t` y se ejecuta en
  `t+1`, así que la pérdida real puede superar el 5 % si hay un salto de precio.
- **Tiempo máximo:** con vida media de 13,9 días, `3 × 13,9 = 41,6` → 42
  observaciones.

### 11.4 Enfriamiento y rearme

- **Enfriamiento (S3), solo tras un stop:** si la salida se ejecuta en la
  observación `e`, las señales de entrada de los cierres `e..e+4` se ignoran. La
  primera entrada posible se decide en `e+5` y se ejecuta en `e+6`: hay 5
  observaciones completas sin posición.
- **Rearme (S2), tras un stop o el tiempo máximo:** no se vuelve a entrar **por
  ese lado** hasta que z regrese dentro de ± entrada en algún cierre posterior. El
  lado contrario no se bloquea. Sin esta regla, un stop en z = 3,6 seguido de
  z = 3,0 al terminar el enfriamiento repetiría la misma operación perdedora.

Estados de la máquina: `SIN_POSICION`, `LARGO_SPREAD`, `CORTO_SPREAD`,
`CERRANDO`, `ENFRIAMIENTO`.

**En el código:** `mrlab.strategy.params`, `mrlab.strategy.state_machine`.

---

## 12. Dimensionamiento de las piernas

### 12.1 Spread logarítmico: β relaciona nocionales

```text
G = exposición_bruta_objetivo × capital      (acotada por apalancamiento_máximo × capital)
N = G / (1 + |β|)                             (nocional de la pierna A)

Comprar el spread:   q_A = +N / P_A ;   q_B = −β·N / P_B
Vender el spread:    q_A = −N / P_A ;   q_B = +β·N / P_B

Exposición bruta = |q_A·P_A| + |q_B·P_B| = N·(1 + |β|) = G
```

**Por qué nocionales.** Para movimientos pequeños,
`ΔX = Δln P_A − β·Δln P_B ≈ r_A − β·r_B`. Una posición con `N` USD en A y
`−β·N` USD en B gana aproximadamente `N·r_A − β·N·r_B = N·ΔX`: es proporcional al
cambio del spread. Esta aproximación solo explica el diseño; el PnL real se
calcula siempre con las cantidades (sección 14).

**Ejemplo.** Capital 10.000 USD, `G = 10.000`, `β = 0,8`, `P_A = 60`,
`P_B = 170`, comprar el spread:

| | Cálculo | Resultado |
|---|---|---|
| `N` | `10.000 / 1,8` | 5.555,56 USD |
| `q_A` | `+5.555,56 / 60` | +92,59 acciones (+5.555,56 USD) |
| `q_B` | `−0,8 · 5.555,56 / 170` | −26,14 acciones (−4.444,44 USD) |
| Exposición bruta | `5.555,56 + 4.444,44` | 10.000 USD |
| Exposición neta | `5.555,56 − 4.444,44` | 1.111,11 USD |

### 12.2 Spread en precios: β relaciona unidades

```text
q_A = ± G / (P_A + |β|·P_B) ;    q_B = ∓ β·q_A
```

Con cantidades fijas y `q_B = −β·q_A`, el PnL bruto es exactamente
`q_A·ΔX = q_A·ΔP_A − β·q_A·ΔP_B`.

**Ejemplo.** `β = 0,35`, `P_A = 60`, `P_B = 170`, comprar el spread:
`q_A = 10.000 / (60 + 0,35·170) = 83,68` acciones; `q_B = −0,35·83,68 = −29,29`
acciones. Exposición bruta: `83,68·60 + 29,29·170 ≈ 10.000` USD.

### 12.3 β negativo y operación sin cortos

- Con `β < 0`, `q_B = −β·(…)` tiene **el mismo signo** que `q_A`: comprar el
  spread es comprar A y comprar B; venderlo es vender ambos. Significa que, en la
  relación estimada, los dos activos se mueven en sentidos opuestos.
- **Sin ventas en corto (decisión S9):** con `β > 0` ninguna señal es ejecutable
  (siempre hay una pierna corta); con `β < 0`, comprar el spread (dos largos) sí lo
  es y venderlo no. Las señales no ejecutables se registran como «señal no
  ejecutable». No se opera una sola pierna: eso no es una estrategia de pares. En
  cripto spot, el corto real requiere derivados, fuera de la v1.

### 12.4 Capital, apalancamiento y redondeo

- **Decisión S5:** el nocional objetivo se calcula con el capital del cierre de la
  señal (`t`); las cantidades se obtienen con el precio de ejecución (cierre
  `t+1`), como una orden al cierre por nocional.
- **Decisión S7:** el límite de 2× se verifica en la entrada (si se supera, se
  reduce y se registra). Si durante la operación la exposición bruta supera
  2 × capital, se reduce proporcionalmente en la observación siguiente, con
  costes.
- Opción de unidades enteras: ambas cantidades se redondean **hacia cero** (nunca
  superan los límites). Si una pierna queda en 0, no se opera.

**En el código:** `mrlab.strategy.sizing`.

---

## 13. División de la muestra y convención de ejecución

### 13.1 División cronológica 60/20/20

| Segmento | Para qué se usa |
|---|---|
| Formación (60 %) | Selección del par, `α`, `β`, parámetros OU. Su backtest es solo ilustrativo (dentro de muestra) |
| Validación (20 %) | Ajustar umbrales de la estrategia |
| Prueba (20 %) | Se ejecuta **una vez** con la configuración congelada |

- `n_formación = floor(0,6·n)`, `n_validación = floor(0,2·n)`, prueba = resto.
  Las fechas de corte se congelan en el `RunConfig` (decisión S8).
- Para tener las 500 observaciones mínimas en formación se necesitan al menos
  834 observaciones comunes (`floor(0,6 · 834) = 500`).
- Cada segmento se simula por separado, empezando sin posición y con el capital
  inicial. Una posición abierta al final queda como no realizada.
- Si se cambian los umbrales después de ver la prueba, el resultado queda marcado
  como «prueba contaminada» de forma permanente (decisión S10). El historial de
  configuraciones con que se ejecutó la prueba viaja dentro de `run_config.json`
  (`test_history`, decisión S10a), y los estudios de la API lo guardan además en
  un registro persistente (`data/studies/`, decisiones S10 y F2).

### 13.2 Convención de ejecución t → t+1

```text
Cierre de t:    se calcula z_t con información hasta t y se DECIDE la orden
Cierre de t+1:  se EJECUTA la orden al precio de cierre de t+1
```

| Día | Qué ocurre |
|---|---|
| Lunes (t) | Cierre: z = 2,15 > 2 → se decide vender el spread. El nocional se fija con el capital del lunes |
| Martes (t+1) | Se ejecuta al cierre del martes; las cantidades se calculan con los precios del martes |
| Miércoles | El PnL de la posición empieza a acumularse (precio del miércoles − precio del martes) |

**Por qué.** Para calcular `z_t` necesitas el cierre de `t`, y cuando lo conoces
la subasta de cierre ya terminó. Operar al mismo cierre usaría información que en
la práctica no tenías. El precio de esta prudencia es que se pierde (o se gana)
el movimiento entre `t` y `t+1`. Una prueba automática verifica que modificar los
precios posteriores a `t` no cambia señales, posiciones ni PnL hasta `t`.

**En el código:** `mrlab.backtest.split`, `mrlab.backtest.engine`.

### 13.3 Aritmética, potencia y métricas del agregado del avance por ventanas

**Intuición.** Una sola división formación/validación da un solo resultado de
validación. El avance por ventanas (walk-forward) repite la estimación hacia
delante: estima con una **ventana de estimación** de 504 observaciones, opera el
**tramo de evaluación** de 126 observaciones que la sigue, avanza 126 y vuelve a
estimar. Cada tramo de evaluación queda fuera de la muestra de su ventana de
estimación. No es la prueba: las ventanas recorren solo formación y validación, y
el periodo de prueba sigue reservado (decisiones H13, H17 y H27).

**Aritmética de las ventanas:**

```text
E = 504 (estimación),  V = 126 (evaluación),  paso = V        (fijos en la v1)
n          = observaciones del rango: formación + validación
             (todos los datos si la fracción de prueba es 0)
n_ventanas = floor((n − E) / V)
r          = (n − E) mod V        las r observaciones más antiguas no se usan (se informa)
Ventana k (k = 1…n_ventanas), posiciones dentro del rango:
  estimación   [r + (k−1)·V,      r + (k−1)·V + E)
  evaluación   [r + (k−1)·V + E,  r + k·V + E)
Mínimo:        n ≥ E + V = 630
```

Las ventanas están ancladas al final: el último tramo de evaluación termina en la
última observación del rango, porque las fechas recientes importan más.

| n (rango) | n_ventanas | r | Observaciones evaluadas |
|---|---|---|---|
| 629 | — | — | error `VENTANAS_INSUFICIENTES` |
| 630 | 1 | 0 | 126 |
| 1.200 (1.500 observaciones con 60/20/20) | 5 | 66 | 630 |
| 1.500 (1.500 observaciones sin prueba) | 7 | 114 | 882 |
| 2.320 | 14 | 52 | 1.764 |

Con n = 1.200, la ventana 1 estima con las posiciones [66, 570) y evalúa
[570, 696); la ventana 5 estima con [570, 1.074) y evalúa [1.074, 1.200). Con 629
observaciones el trabajo termina con «No hay datos suficientes para el avance por
ventanas: hay 629 observaciones en formación + validación; el avance necesita al
menos 504 + 126 = 630.».

Cada ventana decide con sus 504 observaciones (Engle–Granger con m = 2 y la
dirección elegida de nuevo, α, β, el OU con O7 y la estabilidad), y su tramo de
evaluación usa esos α, β, μ y σ_eq ya estimados. Cada ventana empieza sin
posición y con el capital inicial. Una posición abierta al final del tramo se
cierra: no se deciden entradas en las 3 últimas observaciones y la salida
`fin_de_ventana` se decide en la penúltima y se ejecuta en la última (sección
13.2).

**Potencia con 504 observaciones.** Con menos observaciones, la prueba de
Engle–Granger y la regla de validez del OU (0 < b < 1 y la ADF rechaza, sección
8.5, decisión O7), que usa esa misma prueba, tienen menos potencia. Fracción de
réplicas que cumplen esa regla completa para un OU verdadero con
λ = 0,05 (vida media 13,9 días), con el cálculo de la sección 10.2 (semilla
20261206, 300 réplicas, datos SIMULADOS):

| Observaciones | Pasa O7 completo |
|---|---|
| 252 | 0,33 |
| 504 (una ventana del avance) | 0,82 |
| 900 (la formación de 1.500 observaciones con 60/20/20) | 1,00 |

Un par cointegrado de verdad con esa vida media pasa O7 en la formación completa,
pero alrededor de una ventana de cada cinco del avance sale «sin operar». La fila
de 900 se obtiene con el mismo script ampliando las ventanas:

```text
cd backend && python -c "import sys; sys.path.insert(0, 'scripts'); import potencia_tramos as pt; pt.CASES = ((0.05, 0.003),); pt.WINDOWS = (252, 504, 900); print(*pt.power_table(), sep='\n')"
```

El laboratorio lo explica con este texto (con el tamaño real de la formación de
la configuración):

> «Cada ventana estima con 504 observaciones, frente a 900 de la formación
> completa: la prueba de Engle–Granger (y la regla de validez del OU, 0 < b < 1 y
> la ADF rechaza, que usa esa misma prueba) tiene menos potencia. Más ventanas de
> un par cointegrado de verdad saldrán «sin operar», y esto no prueba que la
> relación se haya roto.»

Si la formación completa tiene 504 observaciones o menos (por ejemplo, 630
observaciones con una división 80/20/0), la ventana no tiene menos datos que ella y
el texto no habla de «menos potencia» (decisión H68): dice que la ventana estima con
tantas o más observaciones que la formación, y que aun así una ventana «sin operar»
no prueba que la relación se haya roto.

**Métricas del agregado** (decisión H30). Cada ventana opera con el capital
inicial C₀ fijo: lo ganado en una ventana no se reinvierte en la siguiente. Por
eso la curva agregada es aditiva y los rendimientos se miden sobre C₀, no sobre la
curva. Si la curva está en 9.000 y el día gana 90, `pct_change` diría 1 %, pero la
ventana arriesgaba 10.000: el rendimiento es 0,9 %.

```text
Curva agregada         E_t = C₀ + Σ_{s ≤ t} PnL neto_s
Rendimiento diario     r_t = PnL neto_t / C₀       (t = 1…n−1; la fila 0 es el punto de partida;
                                                     incluye los días sin posición)
Retorno total          R = Σ PnL neto / C₀
Retorno anualizado     = media(r)·P                (aritmético, sin capitalizar)
Volatilidad            = desv(r)·sqrt(P)           (ddof = 1)
Sharpe                 = media(r) / desv(r)·sqrt(P)    (rf = 0)
Drawdown               = E_t − max_{s ≤ t} E_s      (en moneda y en fracción de C₀)
```

Dentro de cada ventana el capital sí evoluciona desde C₀, así que las métricas
por ventana son las de la sección 16.1. La convención aparece junto al número:
«rf = 0; anualizado con 252 (acciones, ETF y pares mixtos); rendimientos diarios =
PnL neto / capital inicial fijo, sin capitalizar, incluidos los días sin
posición».

**Ejemplo** (C₀ = 10.000; PnL neto diario 0, 20, −35, 30, −15 y 10; P = 252):

| Concepto | Cálculo | Valor |
|---|---|---|
| Rendimientos | 20/10.000 ; −35/10.000 ; … | 0,002 ; −0,0035 ; 0,003 ; −0,0015 ; 0,001 |
| Curva | 10.000 + Σ PnL | 10.000 ; 10.020 ; 9.985 ; 10.015 ; 10.000 ; 10.010 |
| Retorno total | 10/10.000 | 0,1 % |
| Retorno anualizado | 0,0002·252 | 5,04 % |
| Volatilidad | 0,0026599·sqrt(252) | 4,22 % |
| Sharpe | 0,0002/0,0026599·sqrt(252) | 1,19 |
| Drawdown máximo | 9.985 − 10.020 | −35 (−0,35 % de C₀) |

Con 5 rendimientos el Sharpe no significa nada (sección 16.3): el ejemplo solo
muestra la aritmética. Con menos de 10 operaciones en una ventana o en el total
aparece el aviso de muestra insuficiente.

**En el código:** `mrlab.analysis.walkforward` (`window_plan`,
`out_of_sample_zscore`, `aggregate_metrics`, `run_walkforward`) y
`mrlab.backtest.engine` (`close_at_end` y la salida `fin_de_ventana`).

---

## 14. PnL: ganancias y pérdidas en dinero

### 14.1 La fórmula

```text
ΔΠ_t = q_A,t−1·(P_A,t − P_A,t−1) + q_B,t−1·(P_B,t − P_B,t−1) − C_t
Capital_t = Capital_{t−1} + ΔΠ_t
```

- Se marcan a mercado las cantidades que había **al cierre anterior**. Lo que se
  ejecuta en el cierre `t` empieza a ganar o perder desde `t+1`.
- `C_t` incluye los costes de transacción ejecutados en `t` y los de
  mantenimiento del intervalo `(t−1, t]` (sección 15).
- `α` no interviene en el PnL: solo desplaza el nivel del spread.

### 14.2 Por qué NUNCA es la diferencia del spread logarítmico

1. **Unidades:** `ΔX` está en log-puntos, no en dinero.
2. **Aproximación de primer orden:** `N·ΔX` solo describe el PnL de movimientos
   pequeños con nocionales constantes. Con cantidades fijas, los nocionales
   cambian a medida que se mueven los precios.
3. **Los rendimientos logarítmicos no se suman entre activos** (sección 1).

**Ejemplo.** `β = 1`, `N = 5.000`: `q_A = +100` acciones de A a 50 USD y
`q_B = −50` acciones de B a 100 USD.

| Movimiento | PnL real (con cantidades) | `N·ΔX` (incorrecto) | Error |
|---|---|---|---|
| A: 50 → 55 (+10 %); B: 100 → 108 (+8 %) | `100·5 − 50·8` = **+100,00 USD** | `5.000·(ln 1,10 − ln 1,08)` = 91,75 USD | 8 % |
| A: 50 → 65 (+30 %); B: 100 → 105 (+5 %) | `100·15 − 50·5` = **+1.250,00 USD** | `5.000·(ln 1,30 − ln 1,05)` = 1.067,87 USD | 15 % |

Además, `N·ΔX` ignora los costes, el redondeo y las reducciones por
apalancamiento. Por eso el motor calcula siempre `q·ΔP`.

### 14.3 Dividendos

Los precios de Yahoo están **ajustados por splits y dividendos**
(`auto_adjust=True`): el dividendo ya aparece como rendimiento del precio
ajustado. Sumarlo aparte lo contaría dos veces.

### 14.4 Identidades contables (se verifican con pruebas)

```text
Σ PnL bruto − Σ costes = Σ PnL neto
Capital final = capital inicial + Σ PnL neto
Realizado + no realizado = PnL total
```

- **Realizado:** PnL neto de las operaciones cerradas.
- **No realizado:** PnL bruto marcado a mercado de la operación abierta menos los
  costes que ya generó. Todos los costes se atribuyen a una operación (decisión
  C3).

**En el código:** `mrlab.backtest.engine`.

---

## 15. Costes

### 15.1 Fórmulas

```text
Comisión (por pierna)      = |Δq|·P_ejecución · 5 / 10.000
Slippage (por pierna)      = |Δq|·P_ejecución · s / 10.000      (s = 5 pb acciones y ETF; 10 pb cripto)
Préstamo de cortos         = 3 %·|nocional corto_{t−1}|·d_t / 365
Financiación               = 5 %·max(0, exposición bruta_{t−1} − capital_{t−1})·d_t / 365
C_t                        = suma de los anteriores
d_t                        = días NATURALES entre la fecha anterior y la actual
```

- Comisión y slippage se cobran sobre el nocional operado de **cada pierna** y en
  **cada ajuste** de cantidades (entrada, salida, reducción por apalancamiento).
  El slippage se contabiliza como coste, sin alterar el precio de ejecución
  (decisión C1).
- Préstamo y financiación se devengan por **días naturales / 365**: el lunes
  devenga el fin de semana (decisión C2). Los montos se miden al cierre anterior.
- El efectivo no se remunera (coherente con la tasa libre de riesgo 0 del
  Sharpe).

### 15.2 Ejemplos

| Concepto | Cálculo | Monto |
|---|---|---|
| Entrada con `G = 10.000` (acciones) | `10.000·(5 + 5)/10.000` | 10,00 USD |
| Ida y vuelta (entrada + salida) | ≈ 2 × 10 | ≈ 20 USD (≈ 0,2 % del capital) |
| Préstamo de un corto de 4.444,44 USD durante 10 días naturales | `0,03·4.444,44·10/365` | 3,65 USD |
| Préstamo de viernes a lunes (3 días naturales) | `0,03·4.444,44·3/365` | 1,10 USD |
| Financiación con exposición 15.000 y capital 10.000, un día | `0,05·5.000/365` | 0,68 USD |

### 15.3 Costes frente al tamaño del movimiento

Como orden de magnitud (no es como se calcula el PnL), una operación de z = 2 a
z = 0,5 captura cerca de `N·(z_entrada − z_salida)·σ_eq`:

| `σ_eq` del spread | Movimiento bruto aproximado (N = 5.555,56) | Frente a ≈ 20 USD de costes |
|---|---|---|
| 3 % | `5.555,56·1,5·0,03` ≈ 250 USD | Los costes son ≈ 8 % |
| 0,5 % | `5.555,56·1,5·0,005` ≈ 42 USD | Los costes se comen ≈ la mitad |

Un spread con `σ_eq` muy pequeña puede revertir de forma impecable y aun así no
cubrir los costes.

**En el código:** `mrlab.backtest.costs`, `mrlab.strategy.params.CostParams`.

### 15.4 Coste ida y vuelta en unidades del spread

**Intuición.** El componente de costes del puntaje del ranking (R1, decisión H5)
compara lo que cuesta una operación completa con lo que captura una operación
típica, las dos cosas en unidades del spread. Una operación de z_entrada a
z_salida captura cerca de `(z_entrada − z_salida)·σ_eq` de spread (sección 15.3);
el coste de ida y vuelta, expresado en las mismas unidades, dice qué parte se
lleva.

**Fórmula:**

```text
c = comisión; s_y, s_x = slippage de cada pierna        (fracciones: pb / 10.000)

Spread logarítmico (por unidad de nocional de y):
  C_X = 2·[(c + s_y) + |β|·(c + s_x)]
Spread en precios (por unidad de y; P_y, P_x = últimos precios de formación):
  C_X = 2·[(c + s_y)·P_y + |β|·(c + s_x)·P_x]

cociente  = C_X / ((z_entrada − z_salida)·σ_eq)
s_costes  = clip(1 − cociente, 0, 1)
```

- El 2 cuenta la entrada y la salida; cada pierna paga comisión y slippage en las
  dos.
- Sin préstamo ni financiación: dependen de la duración, que no se conoce al
  puntuar.
- Con spread en precios, `P_y` y `P_x` son los cierres de las series de análisis
  el último día de formación, para que C_X esté en las mismas unidades que σ_eq.
  El slippage es el de la clase de activo de la pierna que de verdad se opera (el
  ejecutable, si lo hay).
- Sin σ_eq válida, s_costes = 0 (sin información no hay premio).

**Ejemplos** (comisión 5 pb, z_entrada = 2, z_salida = 0,5):

| Caso | C_X | (z_e − z_s)·σ_eq | Cociente | s_costes |
|---|---|---|---|---|
| Log, β = 1, acciones (s = 5 pb), σ_eq = 3 % | 2·(0,001 + 0,001) = 0,004 | 1,5·0,03 = 0,045 | 0,089 | 0,91 |
| Log, β = 1, acciones, σ_eq = 0,5 % | 0,004 | 1,5·0,005 = 0,0075 | 0,533 | 0,47 |
| Log, β = 1, cripto (s = 10 pb) | 2·(0,0015 + 0,0015) = 0,006 | — | — | — |
| Log, β = 1,5, acciones | 2·(0,001 + 1,5·0,001) = 0,005 | — | — | — |
| Precios, β = 1,2, P_y = 50, P_x = 40, σ_eq = 1,0 | 2·(0,001·50 + 1,2·0,001·40) = 0,196 | 1,5 | 0,131 | 0,87 |

Las dos primeras filas son los casos de la sección 15.3: con σ_eq = 3 % los costes
se llevan alrededor de un 9 % del movimiento; con 0,5 %, más de la mitad.

**En el código:** `mrlab.analysis.ranking` (`cost_in_spread_units`,
`score_costes`).

---

## 16. Métricas

### 16.1 Fórmulas

```text
r_t = Capital_t / Capital_{t−1} − 1               (rendimiento diario neto; incluye días sin posición)

Retorno total        R = Capital_final / Capital_inicial − 1
Retorno anualizado     = (1 + R)^(P / n_r) − 1     (n_r = número de rendimientos)
Drawdown_t             = Capital_t / max_{s ≤ t} Capital_s − 1
Máximo drawdown        = min_t Drawdown_t          (fracción ≤ 0)
Sharpe                 = media(r) / desv(r) · sqrt(P)      (desv con ddof = 1; rf = 0)
% de aciertos          = operaciones cerradas con PnL neto > 0 / operaciones cerradas
Factor de beneficio    = Σ ganancias / |Σ pérdidas|        (operaciones cerradas)
Rotación               = Σ nocional operado / capital inicial;   anualizada = rotación · P / n_r
Costes / PnL bruto     = costes totales / PnL bruto
```

- `P` = **252** para acciones, ETF y pares mixtos; **365** solo para pares de dos
  criptomonedas. La convención aparece junto al número («rf = 0; anualizado con
  252»). No se puede cambiar `P` a voluntad: debe coincidir con el número de
  observaciones por año del calendario usado.
- **Duración del drawdown:** observaciones desde el pico hasta la recuperación (o
  hasta el final, si no se recupera).
- **Casos no definidos (decisión C4):** Sharpe si la desviación es 0 o hay menos
  de 2 rendimientos; factor de beneficio si no hay pérdidas («no definido»);
  costes como % del bruto si el PnL bruto ≤ 0 («no aplica»).
- Las operaciones abiertas al final del segmento se cuentan aparte.
- También se informan: ganancia media, pérdida media, duración media de las
  operaciones, exposición bruta media / capital y apalancamiento máximo usado.
- **Avisos:** con menos de 10 operaciones, «muestra insuficiente para conclusiones
  estadísticas». Si los costes superan un PnL bruto positivo, se avisa de que los
  costes se comen el resultado.

### 16.2 Ejemplos

- **Sharpe:** media diaria 0,04 %, desviación diaria 0,8 % →
  `0,0004/0,008·sqrt(252) = 0,05·15,87 ≈ 0,79`.
- **Retorno anualizado:** `R = 10 %` en 504 rendimientos (≈ 2 años) →
  `1,10^(252/504) − 1 = 4,88 %` anual.
- **Drawdown:** el capital sube de 10.000 a 10.800 (pico) y baja a 9.900 →
  `9.900/10.800 − 1 = −8,33 %`.
- **Operaciones:** ganancias de 600, 400 y 300; pérdidas de −200 y −450 →
  aciertos 60 %, ganancia media 433,33, pérdida media −325, factor de beneficio
  `1.300/650 = 2,0`. Con solo 5 operaciones aparece el aviso de muestra
  insuficiente.
- **Rotación:** cada ida y vuelta con `G = 10.000` opera ≈ 20.000 USD de nocional,
  es decir, una rotación de 2,0 por operación.

### 16.3 Para tener en cuenta

Un Sharpe es una **estimación**, con error. Con rendimientos aproximadamente
independientes, el error estándar del Sharpe anualizado es del orden de
`1/sqrt(años)` (Lo, 2002). En una validación de 2 años, un Sharpe de 0,79 tiene un
error estándar de ≈ 0,7: no se distingue de cero. Por eso el laboratorio
insiste en el tamaño de la muestra y nunca ordena pares por su PnL. El puntaje del
ranking de un universo (R1) usa el Sharpe de validación como uno de sus seis
componentes (peso 0,15) y avisa de que la validación de un par elegido así queda
optimista (sección 16.4).

**En el código:** `mrlab.backtest.metrics`.

### 16.4 Sesgo de selección de una rejilla y de un ranking: E[máx de K normales]

**Intuición.** Si pruebas K combinaciones de umbrales y te quedas con la de mayor
Sharpe de validación, ese máximo sale alto aunque ninguna combinación tenga
ventaja real: entre muchos intentos, el azar produce alguno bueno. Lo mismo pasa
al ordenar N pares por su Sharpe de validación (ahí los K intentos son los N
pares). El valor esperado de ese máximo por puro azar da una referencia de cuánto
puede deberse a la suerte.

**Fórmula** (decisión H20):

```text
Error estándar del Sharpe anualizado (sección 16.3):
  SE = 1 / sqrt(años) = 1 / sqrt(n / P)      (n = observaciones de la validación; P = 252 o 365)

Si los K Sharpe fueran independientes, sin señal (media 0) y con desviación SE:
  E[máx] = SE · E[máx de K normales estándar]
  E[máx de K normales estándar] = ∫ x · K·φ(x)·Φ(x)^(K−1) dx
```

φ y Φ son la densidad y la función de distribución de la normal estándar. La
integral se calcula numéricamente.

| K | E[máx de K normales] |
|---|---|
| 1 | 0 |
| 2 | 0,5642 |
| 5 | 1,1630 |
| 10 | 1,5388 |
| 20 (rejilla por defecto, 5 × 4) | 1,8675 |
| 25 | 1,9653 |
| 91 (pares de 14 series) | 2,4737 |
| 192 (rejilla máxima, 8 × 6 × 4) | 2,7325 |
| 435 (pares de 30 series) | 2,9941 |

**Ejemplos:**

- **Rejilla por defecto.** Validación de 300 observaciones con P = 252: 1,19 años,
  SE = 1/sqrt(300/252) = 0,9165. Con K = 20: E[máx] = 1,8675 × 0,9165 ≈ 1,71. Un
  «mayor Sharpe de validación en la rejilla» de 1,7 es lo que daría el azar en
  promedio. El laboratorio lo dice así: «Elegir el mayor de K resultados
  sobreajusta a la validación. Con K = 20 combinaciones y un error estándar del
  Sharpe de 0,92 (1,2 años de validación), el máximo esperado por azar, si las
  combinaciones fueran independientes, es ≈ 1,87 × 0,92 ≈ 1,7. Las celdas vecinas
  están muy correlacionadas, así que es una cota superior orientativa. La única
  medida honesta es la prueba de un estudio.»
- **Validación más larga.** 504 observaciones: SE = 0,7071 y, con K = 20,
  E[máx] = 1,8675 × 0,7071 ≈ 1,32.
- **Cripto.** 300 observaciones con P = 365: 0,82 años y SE = 1,1030.
- **Ranking.** 91 pares con una validación de 300 observaciones:
  2,4737 × 0,9165 ≈ 2,27, si los Sharpe de los pares fueran independientes.

Para tener en cuenta:

- Es una cota superior orientativa. Las celdas vecinas de una rejilla dan
  resultados muy parecidos y los pares que comparten una serie también se
  parecen: el número efectivo de intentos es menor que K.
- La convención del error estándar es la de las métricas: n son las
  observaciones de la validación y P las del calendario (252, o 365 en pares de
  dos criptomonedas), los mismos valores que anualizan el Sharpe.
- **El sesgo se acumula.** Si un par se eligió en un ranking y después se
  ajustaron sus umbrales con la rejilla, su validación se usó dos veces para
  elegir (decisión H28). Solo la prueba de un estudio, que se ejecuta una vez, no
  está contaminada por ninguna de las dos selecciones.

**En el código:** `mrlab.analysis.thresholds` (`expected_max_normal`,
`sharpe_standard_error`, `SELECTION_BIAS_NOTE`).

---

## 17. Mapa de fórmulas y código

| Tema | Sección | Módulo |
|---|---|---|
| Rendimientos y correlaciones | 1, 2 | `mrlab/stats/correlation.py` |
| ADF, KPSS e interpretación combinada | 3 | `mrlab/stats/integration.py` |
| Engle–Granger, dirección y decisión | 4, 5.4 | `mrlab/stats/cointegration.py` |
| Benjamini–Hochberg / Yekutieli | 5 | `mrlab/stats/multitest.py` |
| Ventanas de estabilidad | 6, 8.7 | `mrlab/stats/windows.py`, `mrlab/stats/cointegration.py`, `mrlab/model/diagnostics.py` |
| Spread, α, β | 7 | `mrlab/model/spread.py` |
| OU: estimación, pronóstico, simulación, z | 8, 9, 10 | `mrlab/model/ou.py` |
| ACF, Ljung–Box | 8.7 | `mrlab/model/diagnostics.py` |
| Parámetros, estados, dimensionamiento | 11, 12 | `mrlab/strategy/` |
| División, motor, costes, métricas | 13–16 | `mrlab/backtest/` |
| Estado del par y causas | 6.3 | `mrlab/analysis/pair_pipeline.py` |
| Escenarios sintéticos y universo `SINT-UNI` | 2.2, 5.6, 10.1 | `mrlab/data/providers/synthetic.py` |
| Familia del universo, ranking y puntaje R1 | 5.6, 15.4 | `mrlab/analysis/ranking.py` |
| Recalibración de β y potencia de los tramos | 10.1, 10.2 | `mrlab/model/recalibration.py`, `backend/scripts/potencia_tramos.py` |
| Avance por ventanas | 13.3 | `mrlab/analysis/walkforward.py` |
| Rejilla de umbrales y sesgo de selección | 16.4 | `mrlab/analysis/thresholds.py` |

---

## 18. Referencias

- Benjamini, Y. y Hochberg, Y. (1995). Controlling the false discovery rate: a
  practical and powerful approach to multiple testing. *Journal of the Royal
  Statistical Society, Series B*, 57(1), 289–300.
- Benjamini, Y. y Yekutieli, D. (2001). The control of the false discovery rate in
  multiple testing under dependency. *The Annals of Statistics*, 29(4),
  1165–1188.
- Dickey, D. A. y Fuller, W. A. (1979). Distribution of the estimators for
  autoregressive time series with a unit root. *Journal of the American
  Statistical Association*, 74(366), 427–431.
- Engle, R. F. y Granger, C. W. J. (1987). Co-integration and error correction:
  representation, estimation, and testing. *Econometrica*, 55(2), 251–276.
- Granger, C. W. J. y Newbold, P. (1974). Spurious regressions in econometrics.
  *Journal of Econometrics*, 2(2), 111–120.
- Hobijn, B., Franses, P. H. y Ooms, M. (2004). Generalizations of the KPSS-test
  for stationarity. *Statistica Neerlandica*, 58(4), 483–502.
- Kwiatkowski, D., Phillips, P. C. B., Schmidt, P. y Shin, Y. (1992). Testing the
  null hypothesis of stationarity against the alternative of a unit root.
  *Journal of Econometrics*, 54(1–3), 159–178.
- Ljung, G. M. y Box, G. E. P. (1978). On a measure of lack of fit in time series
  models. *Biometrika*, 65(2), 297–303.
- Lo, A. W. (2002). The statistics of Sharpe ratios. *Financial Analysts
  Journal*, 58(4), 36–52.
- MacKinnon, J. G. (1994). Approximate asymptotic distribution functions for
  unit-root and cointegration tests. *Journal of Business & Economic
  Statistics*, 12(2), 167–176.
- MacKinnon, J. G. (2010). Critical values for cointegration tests. Queen's
  Economics Department Working Paper No. 1227.
- Said, S. E. y Dickey, D. A. (1984). Testing for unit roots in
  autoregressive-moving average models of unknown order. *Biometrika*, 71(3),
  599–607.
- Stock, J. H. (1987). Asymptotic properties of least squares estimators of
  cointegrating vectors. *Econometrica*, 55(5), 1035–1056.
- Uhlenbeck, G. E. y Ornstein, L. S. (1930). On the theory of the Brownian
  motion. *Physical Review*, 36(5), 823–841.
