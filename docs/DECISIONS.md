# Registro de decisiones

Cada decisión no especificada en el documento de requisitos se registra aquí con
la decisión, las alternativas consideradas, la justificación y la fecha.
Las decisiones marcadas con **(confirmada)** fueron revisadas explícitamente con
el responsable del proyecto.

---

## Datos

### D1 — Índices y futuros: proxy ejecutable elegido explícitamente (confirmada)
- **Decisión:** los índices (`^…`) y futuros (`…=F`) se marcan como no ejecutables.
  La app sugiere un proxy y ofrece dos modos: (a) **analizar y ejecutar con el
  proxy** (preseleccionado) o (b) analizar el índice y ejecutar con el proxy,
  avisando del riesgo de base (p. ej. `^GSPC` no incluye dividendos y `SPY`
  ajustado sí: ~1,5 % anual de deriva). Nunca se sustituye en silencio. Sin un
  proxy elegido, el análisis estadístico se muestra completo, pero la simulación
  queda bloqueada (`PROXY_REQUERIDO`; ver A2).
- **Alternativas:** usar siempre el índice; sustituir automáticamente por el proxy.
- **Justificación:** analizar y operar la misma serie evita que la señal y el PnL
  provengan de instrumentos distintos; el modo (b) se conserva porque la
  especificación lo describe y es pedagógico mostrar el riesgo de base.
- **Fecha:** 2026-10-10

### D2 — Metadatos de Yahoo desde `history_metadata`
- **Decisión:** moneda, tipo de instrumento, nombre, bolsa y zona horaria se leen
  de `history_metadata` de `yfinance`, no de `.info`.
- **Alternativas:** `Ticker.info`; tabla manual de metadatos.
- **Justificación:** `.info` es lento y sufre más bloqueos; `history_metadata`
  llega con la propia descarga de precios.
- **Fecha:** 2026-10-10

### D3 — Reintentos con espera exponencial ante Yahoo
- **Decisión:** 4 intentos con esperas de 1, 2, 4 y 8 s más un pequeño componente
  determinista; mensajes de error en español por tipo (sin datos, límite de
  peticiones, red, respuesta inesperada).
- **Alternativas:** sin reintentos; reintentos infinitos.
- **Justificación:** Yahoo es una API no oficial que limita peticiones; acotar los
  intentos evita bloquear la interfaz indefinidamente.
- **Fecha:** 2026-10-10

### D4 — CSV: formato tolerante pero metadatos obligatorios
- **Decisión:** se detecta el separador (`,` `;` tabulador); con `;` se acepta
  coma decimal; fechas ISO; alias de columnas en español. El usuario **debe**
  declarar moneda, clase de activo y tipo de precio al cargar el archivo.
- **Alternativas:** exigir un único formato; inferir la moneda.
- **Justificación:** los alumnos exportan CSV desde Excel en configuración
  regional española; sin moneda ni clase de activo no se puede validar la moneda
  ni elegir entre 252 y 365 periodos.
- **Fecha:** 2026-10-10

### D5 — Datos sintéticos: etiquetado permanente
- **Decisión:** calendario lunes–viernes sin festivos, símbolos `SINT-*`, nombre
  que empieza por «SINTÉTICO —», `origin = SINTETICO`, prefijo `SINTETICO_` en
  los archivos y columna `tipo_datos` en cada fila exportada. Se tratan como
  acciones a efectos de calendario y costes.
  Un CSV cargado por el usuario también se marca como SINTÉTICO si cualquier
  indicio lo dice (D10).
- **Alternativas:** marca solo en la interfaz.
- **Justificación:** prohibición explícita de presentar datos sintéticos como
  históricos; la marca viaja con los datos y no depende de la interfaz.
- **Fecha:** 2026-10-10

### D6 — Calendario: siempre intersección, sin relleno
- **Decisión:** la alineación es siempre la intersección de fechas. El tipo de
  calendario (bolsa, cripto 7 días, mixto) determina Δt, la anualización y la
  detección de huecos. No se usa un calendario de festivos.
- **Alternativas:** `pandas_market_calendars` para detectar festivos faltantes.
- **Justificación:** cumple la política de la sección 2.4 sin dependencias
  adicionales; los faltantes se reportan como NaN del proveedor y fechas presentes
  en una serie y ausentes en la otra.
- **Fecha:** 2026-10-10

### D7 — Instantáneas inmutables direccionadas por contenido
- **Decisión:** cada descarga es una instantánea Parquet inmutable con id
  `proveedor_símbolo_intervalo_hash12`. Nunca se mezclan descargas. Reproducir un
  `run_config.json` usa exactamente esas instantáneas; si falta alguna se informa
  el error y no se vuelve a descargar en silencio. El contenido se verifica al
  leer (D12).
- **Alternativas:** caché incremental que añade días nuevos a un archivo.
- **Justificación:** Yahoo reajusta todo el histórico con cada dividendo o split;
  añadir días a una descarga antigua mezclaría factores de ajuste distintos.
- **Fecha:** 2026-10-10

### D8 — Bloqueos por datos no aptos usan el estado ⛔
- **Decisión:** monedas distintas, moneda desconocida (también la del proxy
  ejecutable: `MONEDA_DESCONOCIDA`, nunca «None» en el mensaje), precios ≤ 0 con
  spread logarítmico y el mismo activo en las dos piernas (`MISMO_ACTIVO`: mismo
  proveedor y mismo símbolo, sin distinguir mayúsculas ni espacios) producen el
  estado «⛔ Datos insuficientes», con la causa concreta explicada. El mismo
  símbolo de proveedores distintos no es ⛔, pero queda bloqueado por
  colinealidad (O8). Si lo que coincide son los instrumentos que se OPERAN (tras
  los proxies ejecutables), el estado no cambia y la simulación queda bloqueada
  con `EJECUTABLES_IDENTICOS` (A2a).
- **Alternativas:** crear un sexto estado «Datos no aptos»; para el mismo activo,
  solo un aviso.
- **Justificación:** la especificación exige exactamente cinco estados; ⛔ es el
  único que bloquea, y la causa detalla el motivo. Elegir dos veces el mismo
  activo es un error plausible de un alumno y ninguna prueba tiene sentido.
- **Fecha:** 2026-10-10

### D9 — Datos de ejemplo: CSV sintéticos en el repositorio (confirmada)
- **Decisión:** `examples/data/` solo contiene CSV **sintéticos**. `demo_ko_pep.py`
  acepta `--csv-a/--csv-b`; `make fetch-example` descarga KO/PEP de Yahoo a CSV en
  la máquina del usuario. Sin argumentos, la demo usa el par sintético. El
  generador (`examples/generar_csv_sinteticos.py`) escribe la columna
  `tipo_datos = SINTETICO` en cada fila y la semilla (`seed`) en el `.meta.json`;
  una prueba comprueba que los archivos versionados coinciden byte a byte con lo
  que genera.
- **Alternativas:** versionar CSV reales de Yahoo.
- **Justificación:** los términos de uso de Yahoo desaconsejan redistribuir sus
  datos, y la demo debe funcionar sin internet.
- **Fecha:** 2026-10-10

### D10 — CSV: cualquier indicio de datos sintéticos los marca como SINTÉTICOS
- **Decisión:** una serie CSV es SINTÉTICA si lo dicen los metadatos (`origin` o
  `price_type`), si declaran una semilla (`seed`), si alguna fila de la columna
  opcional `tipo_datos` dice SINTETICO (sin distinguir mayúsculas ni tildes; las
  celdas vacías no informan) o si el nombre del archivo empieza por `SINTETICO_`
  (al registrarlo con su nombre original o al leer un archivo guardado con ese
  prefijo). Al forzarlo se añade una nota explicativa (`AssetInfo.notes`) y el
  `.meta.json` se guarda con los metadatos efectivos; la demo lo avisa. Una
  columna HISTORICO nunca rebaja datos declarados sintéticos (se anota). Filas
  HISTORICO y SINTETICO mezcladas (`CSV_TIPO_DATOS_MEZCLADO`) o valores
  desconocidos (`CSV_TIPO_DATOS_DESCONOCIDO`) son un error. El nombre nunca prueba
  que los datos sean históricos.
- **Alternativas:** rechazar con error cuando los metadatos contradicen la columna
  o el nombre; ignorar el nombre del archivo; tratar las celdas vacías como mezcla.
- **Justificación:** la sección 17 y D5 prohíben presentar datos sintéticos como
  históricos y piden que la marca viaje con los datos. Antes, copiar solo el CSV
  de ejemplo y declararlo como cierre ajustado lo exportaba como HISTORICO.
  Forzar en la dirección segura, con una nota, no interrumpe al alumno y nunca
  etiqueta mal; la mezcla sí se rechaza porque una serie no puede ser real y
  generada a la vez.
- **Fecha:** 2026-10-10

### D11 — Metadatos CSV con errores en español
- **Decisión:** `parse_metadata(dict | str | bytes)` y `build_metadata(**campos)`
  convierten cualquier fallo (JSON inválido, con línea y columna; bytes que no son
  UTF-8; campo que falta; valor fuera de la lista; tipo incorrecto) en
  `DataError CSV_METADATOS_INVALIDOS`. El mensaje nombra el campo, el valor
  recibido y los valores válidos, y añade una ayuda con los campos obligatorios.
  La moneda se valida solo como formato ISO de 3 letras. Clase de activo, tipo de
  precio y origen se aceptan sin distinguir mayúsculas ni tildes («Acción»). Un
  `.meta.json` dañado no impide usar los demás archivos, pero se nombra en el
  error `SIMBOLO_SIN_DATOS`. La demo y el script de descarga usan estas funciones.
- **Alternativas:** pasar el mensaje de pydantic tal cual; validar la moneda
  contra la lista ISO 4217 completa.
- **Justificación:** la sección 0 exige errores claros en español que digan qué
  hacer (antes la demo terminaba con un traceback de pydantic en inglés). Para
  comprobar que dos monedas son iguales basta el código, y una lista ISO habría que
  mantenerla.
- **Fecha:** 2026-10-10

### D12 — Instantáneas verificadas al leer (complementa D7 y A9)
- **Decisión:** `SnapshotCache` recalcula el id de cada instantánea al leerla,
  con el mismo cálculo que al guardarla, sobre los datos leídos y la identidad tal
  como quedó guardada en el JSON del Parquet (no sobre el modelo revalidado). Si no
  coincide con el id pedido o con el de sus metadatos → `SNAPSHOT_CORRUPTO`, con
  instrucciones para regenerarla; nunca se usa en silencio. Guardar de nuevo una
  instantánea alterada o ilegible la reescribe: volver a cargar el CSV original o
  regenerar los datos sintéticos la repara. `DataService.load` no vuelve a
  descargar automáticamente: informa el error y hay que pedir la actualización.
  `SeriesMeta.seed` no entra en la identidad, así que los ids existentes no
  cambian, y un campo nuevo con valor por defecto tampoco invalida instantáneas
  antiguas.
- **Alternativas:** verificar solo al guardar; un archivo de sumas de control
  aparte; recalcular sobre el modelo revalidado (rompería la caché al añadir
  campos); volver a descargar en silencio.
- **Justificación:** D7 exige que reproducir use exactamente esas instantáneas.
  Con un id direccionado por contenido, verificarlo al leer es la única garantía
  real (antes una instantánea alterada se usaba en silencio, incluso recargando el
  CSV original).
- **Fecha:** 2026-10-10

### D13 — Parámetros del escenario SINT-CBC (cointegrado con baja correlación)
- **Decisión:** volatilidad diaria de B 0,01, OU con `σ = 0,03` y `λ = 0,5`; la
  deriva de B sigue en 0,0002 y la semilla del preset en 7. Teoría:
  `σ_eq = σ/√(2λ) = 3 %`; `Var(ΔX) = 2·σ_eq²·(1 − e^{−λ}) ≈ 0,000708` (≈ 2,66 %
  diario); `corr(r_A, r_B) = 0,01/√(0,01² + 0,000708) ≈ 0,35`; vida media
  `ln 2/0,5 ≈ 1,39` días. Con la semilla 7: A y B compatibles con I(1),
  Engle–Granger p ≈ 5·10⁻²⁷, correlación en formación 0,33, estado ✅,
  `λ̂ ≈ 0,53` (vida media estimada 1,31 días). Robustez: 22 de 30 semillas ✅
  (antes 10 de 30) y 75 de 90 en las semillas 1–90, todas con correlación < 0,5
  (media 0,35, máximo 0,43). Casi todas las fallas vienen de que el paseo
  aleatorio B sale «ambiguo» con ADF + KPSS (≈ 10 % de los paseos aleatorios con
  la regla E2 al 5 %), lo que ningún parámetro del OU corrige.
- **Alternativas:** los valores anteriores (volatilidad de B 0,004, `σ = 0,015`,
  `λ = 0,1`: la serie A parecía estacionaria y el preset daba «⚠️ Supuestos
  dudosos»; 10 de 30); `λ = 1` (26 de 30, pero vida media < 1 día, fuera del rango
  operable); deriva 0,0006–0,001 (sin mejora en 90 semillas y la semilla 7 falla
  desde 0,0008); `σ = 0,025` (correlación máxima 0,49, sin margen).
- **Justificación:** el ejemplo pedagógico debe mostrar de verdad «cointegrado con
  baja correlación» con ✅ y sin supuestos dudosos. Un OU rápido domina el cambio
  diario (correlación baja) sin que la serie A parezca estacionaria en niveles.
  Cifras verificadas con el código (MATEMATICAS §2.2).
- **Fecha:** 2026-10-10

### D14 — Umbral de salto sospechoso simétrico en logaritmos
- **Decisión:** `SALTO_SOSPECHOSO` si `|ln(P_t/P_{t−1})| > ln 1,5`, es decir, una
  subida de más del 50 % o una caída de más del 33,3 % en un día. El mensaje sigue
  hablando de un posible error de ajuste por split o dividendo y menciona que un
  split 2:1 sin ajustar aparece como una caída del 50 %.
- **Alternativas:** `|R simple| > 50 %` (anterior: asimétrico; no marcaba el split
  2:1 sin ajustar, el error de ajuste más común); marcar `R > 0,5` o `R ≤ −0,45`.
- **Justificación:** un split k:1 sin ajustar y su contrasplit tienen el mismo
  `|ln|` (`ln k`): el umbral en logaritmos los trata igual.
- **Fecha:** 2026-10-10

### D15 — Resumen de validación con errores no bloqueantes
- **Decisión:** el resumen dice «Datos aptos para el análisis…» solo si ninguna
  incidencia tiene severidad error. Si el par no está bloqueado pero hay errores
  (p. ej. precios ≤ 0 con spread en precios), dice «Datos utilizables con
  incidencias: <cada error con símbolo y número de fechas>; además hay N
  advertencia(s)…» y pide revisarlas antes de confiar en el análisis. Las
  incidencias de los instrumentos ejecutables se añaden al informe y el resumen
  las menciona (A2).
- **Alternativas:** mantener «Datos aptos» y contar los errores como advertencias;
  bloquear siempre que haya errores.
- **Justificación:** el resumen no puede contradecir una incidencia marcada como
  error. Bloquear el spread en precios con precios ≤ 0 iría más allá de la sección
  2.3; lo que no se puede simular lo bloquea el análisis (S12).
- **Fecha:** 2026-10-10

### D15a — Resumen de validación con las fechas realmente usadas (complementa D15 y A2)
- **Decisión:** con instrumentos ejecutables (o con un `frozen_split` cuyos
  conteos difieran), el informe de validación se recalcula con las fechas
  realmente usadas: `n_aligned` = observaciones tras la intersección con los
  ejecutables, `n_train_estimate` = formación efectiva, y `status_message` con
  `validation.usable_status` (antes `_usable_status`) sobre TODAS las incidencias.
  Las incidencias de un ejecutable llevan `details["instrumento_ejecutable"] =
  True`; su error se resume como «… en el instrumento ejecutable «X» (n fecha(s)),
  que bloquean la simulación» y se añade «Incluye N incidencia(s) de los
  instrumentos ejecutables». El informe queda bloqueado («Análisis bloqueado: …»,
  `blocked = True`, con su incidencia) si la formación queda por debajo del
  mínimo tras la intersección (`DATOS_INSUFICIENTES`) o si la moneda del proxy es
  distinta o desconocida (`MONEDA_PROXY_DISTINTA`, `MONEDA_DESCONOCIDA`). Si nada
  cambia respecto de `validate_pair`, el informe se conserva idéntico.
- **Alternativas:** conservar el resumen de `validate_pair` y añadir una frase
  sobre los ejecutables (versión anterior).
- **Justificación:** con un proxy que empezaba más tarde, el resumen decía
  «1.500 observaciones comunes, 900 en formación» cuando el análisis usaba 900 y
  540; con un precio del proxy ≤ 0 (error que bloquea la simulación) decía «Datos
  aptos». Ambas cosas contradicen D15 y la sección 2.3.
- **Fecha:** 2026-10-10

### D16 — Logger de yfinance (complementa A9)
- **Decisión:** al importar `yfinance`, el logger «yfinance» sube a ERROR (solo
  se sube: si alguien lo fijó más alto se respeta), salvo que esté activo el modo
  de depuración de yfinance (`yf.config.debug.logging`).
- **Alternativas:** redirigir el logger a un archivo; nivel CRITICAL; no tocarlo.
- **Justificación:** con `hide_exceptions = False` los fallos ya llegan como
  excepciones que el laboratorio traduce; los avisos en inglés (p. ej. «Cookie
  fetch from fc.yahoo.com failed») solo duplicaban información antes del mensaje
  en español. El modo de depuración sigue disponible para diagnosticar.
- **Fecha:** 2026-10-10

### D17 — Calendario efectivo: todos los instrumentos usados (complementa D6 y A2)
- **Decisión:** el tipo de calendario se determina con las clases de TODAS las
  series usadas: las analizadas y las ejecutables. Cripto analizado con un
  ejecutable de bolsa da calendario mixto: 252 periodos, unidad «día de
  negociación», incidencia `DESFASE_CIERRE_CRIPTO` y aviso «Calendario efectivo
  mixto». `PairAnalysis.calendar` y el calendario del informe de validación
  reflejan ese calendario efectivo.
- **Alternativas:** usar solo las series analizadas.
- **Justificación:** tras alinear con un proxy de bolsa, los datos solo tienen días
  hábiles; anualizar con 365 inflaba el Sharpe ≈ 20 % y rotulaba mal la unidad del
  OU.
- **Fecha:** 2026-10-10

## Estadística

### E1 — Límites del p-value de KPSS
- **Decisión:** KPSS de statsmodels solo interpola entre 0,01 y 0,10; fuera de ese
  rango se muestra «< 0,01» o «> 0,10».
- **Alternativas:** mostrar el valor truncado como si fuera exacto.
- **Justificación:** no presentar precisión inexistente.
- **Fecha:** 2026-10-10

### E2 — Interpretación combinada ADF + KPSS
- **Decisión:** «compatible con I(1)» si en niveles ADF no rechaza y KPSS rechaza,
  y en diferencias ADF rechaza y KPSS no rechaza; «posiblemente estacionaria» si
  en niveles ADF rechaza y KPSS no rechaza; en otro caso «ambiguo». Una serie
  ambigua o posiblemente estacionaria marca el par como «⚠️ Supuestos dudosos».
- **Alternativas:** usar solo ADF.
- **Justificación:** ADF y KPSS tienen hipótesis nulas opuestas; exigir que
  coincidan reduce conclusiones frágiles.
- **Fecha:** 2026-10-10

### E3 — Engle–Granger: dirección y rezagos
- **Decisión:** `statsmodels.tsa.stattools.coint(trend="c", maxlag=12,
  autolag="aic")` en ambas direcciones; por defecto la de menor p-value, indicada
  en la interfaz; el usuario puede fijarla. La dirección elegida define cuál es
  «A» (variable dependiente) en el spread.
- **Alternativas:** una sola dirección; Johansen.
- **Justificación:** EG es asimétrico; Johansen queda como extensión.
- **Fecha:** 2026-10-10

### E4 — Familia para Benjamini–Hochberg
- **Decisión:** BH (q = 0,05) sobre todos los pares × 2 direcciones evaluados; en
  el análisis de un solo par, m = 2. El estado ✅ usa el p-value **ajustado** de la
  dirección elegida. Benjamini–Yekutieli disponible como opción.
- **Alternativas:** Bonferroni; corregir solo por número de pares.
- **Justificación:** BH controla la FDR con más potencia que Bonferroni. Supone
  dependencia positiva entre pruebas (las dos direcciones de un par lo están);
  BY es válido bajo dependencia arbitraria.
- **Fecha:** 2026-10-10
- **Complementada por:** H1, H9 y H39 (fase 4): la familia de un universo son los pares
  con Engle–Granger calculado × 2 direcciones, en orden canónico; un par abierto desde el
  ranking conserva esa familia (`fdr_family`); en un universo, BH por sí solo no mantiene
  la FDP de los rechazos ≤ q (pares que comparten serie): la garantía es para los pares ✅,
  junto con la estabilidad y las comprobaciones de I(1). H28 añade el aviso de selección.

### E5 — Estabilidad: p-values por ventana sin ajustar
- **Decisión:** ventanas de 252 con paso 63 dentro de formación, dirección fija;
  los p-values por ventana no se ajustan. Una ventana no evaluable cuenta como
  fallida (E10).
- **Alternativas:** aplicar BH también por ventana.
- **Justificación:** son un diagnóstico de estabilidad, no un descubrimiento. Con
  252 observaciones EG tiene poca potencia: muchos pares reales saldrán
  «inestables», y se explica en la interfaz.
- **Fecha:** 2026-10-10

### E6 — Precedencia del estado principal
- **Decisión:** ⛔ Datos insuficientes > ⚠️ Supuestos dudosos > ⚠️ Evidencia
  insuficiente > ⚠️ Resultado inestable > ✅. Siempre se listan todas las causas.
- **Alternativas:** mostrar varios estados simultáneos.
- **Justificación:** un estado principal claro para el alumno, sin ocultar causas.
- **Fecha:** 2026-10-10

### E7 — Aviso sobre la inferencia MCO del hedge ratio
- **Decisión:** se muestran el error estándar de β y el R² de MCO con un aviso: con
  series cointegradas la inferencia MCO convencional no es válida
  (superconsistencia) y un R² alto no prueba nada.
- **Alternativas:** ocultarlos; corregirlos con DOLS/FM-OLS.
- **Justificación:** la especificación pide mostrarlos; el aviso evita
  interpretaciones erróneas. DOLS queda como extensión.
- **Fecha:** 2026-10-10

### E8 — Estabilidad del OU sobre el spread operado
- **Decisión:** la estabilidad de λ, μ y σ por ventanas se mide sobre el spread de
  formación con α y β **fijos** (el que se opera), no re-estimando α y β por ventana.
- **Alternativas:** re-estimar el hedge ratio en cada ventana.
- **Justificación:** interesa la estabilidad de la dinámica del spread que
  realmente se opera.
- **Actualización (2026-10-10), parámetros y prueba de raíz unitaria por
  ventana:** λ, μ, σ, la vida media y CV(λ) se calculan en toda ventana con
  `0 < b̂ < 1` (`fit_ou(..., require_unit_root_rejection=False)`;
  `OUWindow.valid` pasó a llamarse `OUWindow.estimable` y se añade `b`). La
  prueba ADF de cada ventana se informa APARTE y no filtra los parámetros:
  `unit_root_rejected`, `df_stat`, `df_pvalue`, `df_lags`, más el resumen
  `n_unit_root_tested`, `n_unit_root_rejected` y `unit_root_alpha`. Usa los
  valores críticos de una serie observada (N = 1), porque α y β se estimaron con
  toda la formación y no se re-estiman en la ventana. `OUStability.n_invalid`
  cuenta las ventanas sin parámetros. El mensaje da la mediana de la vida media,
  cuántas ventanas rechazan, la baja potencia con 252 observaciones y aclara que
  no rechazar en una ventana no prueba inestabilidad: la validez del OU la decide
  el ajuste de toda la formación (O7).
  - *Alternativas:* aplicar en cada ventana la regla completa de O7 con N = 2
    (versión anterior); aplicarla con N = 1.
  - *Justificación:* con N = 2 en tramos de un residuo con α y β fijos, la prueba
    solo rechazaba el 1,6 % de las ventanas de paseos independientes (5 %
    nominal). Con OU verdaderos (λ = 0,05), el 83 % de las ventanas quedaba «no
    válido», el 48 % de los pares no tenía CV(λ) y, como solo pasaban las
    ventanas con λ alto, la mediana de la vida media salía 6,6 días frente a
    13,9 verdaderos. Exigir el rechazo con N = 1 seguiría seleccionando por λ.
    Medido con la regla actual (MATEMATICAS §8.7): con 400 pares de paseos
    independientes, el ADF de la ventana rechaza en el 7,2 % de las 4.400
    ventanas (algo más del 5 % porque α y β se estimaron con toda la formación y
    por la selección de rezagos en muestras cortas). Con 100 pares OU verdaderos
    (λ = 0,05, 1.500 observaciones), el 100 % de las ventanas tiene parámetros,
    hay CV(λ) en los 100 pares, la mediana de la vida media es 10,8 días frente a
    13,9 verdaderos (sesgo del AR(1) con 252 observaciones) y el ADF rechaza solo
    en el 48 % de las ventanas: por eso no puede usarse como filtro.
- **Complementada por:** H32 (fase 4): los tramos de la recalibración de β usan la misma
  regla (0 < b̂ < 1; el ADF del tramo, con N = 2, se informa y no decide).

### E9 — Correlaciones por par sobre fechas comunes
- **Decisión:** los log-rendimientos de cada par se calculan sobre la intersección
  de fechas de sus precios; el número de observaciones se muestra por celda. Las
  fechas duplicadas siguen la política de la validación (E11).
- **Alternativas:** calcular rendimientos sobre el calendario propio de cada serie
  y luego alinear.
- **Justificación:** en un par cripto + bolsa, el rendimiento cripto de viernes a
  lunes debe incluir el fin de semana para ser comparable con el de la bolsa.
- **Fecha:** 2026-10-10

### E10 — Ventanas de estabilidad no evaluables (complementa E5)
- **Decisión:** una ventana donde Engle–Granger no se puede calcular (p. ej. una
  serie constante en la ventana) o es colineal (estadístico −∞) queda con
  `evaluable = False`, `passed = False` y su motivo: cuenta como fallida y la
  primera razón de inestabilidad nombra sus fechas (hasta 3, más «y N más»). El
  cambio de signo de β usa solo las ventanas con β. La exportación incluye
  `evaluable` y `motivo` por ventana.
- **Alternativas:** excluir la ventana del denominador; propagar el error (antes:
  todo el par pasaba a ⛔ `CALCULO_NO_POSIBLE` con un mensaje engañoso).
- **Justificación:** la estabilidad es un diagnóstico; una ventana no evaluable no
  invalida el Engle–Granger de toda la formación, y un p = 0 por colinealidad no
  es evidencia.
- **Fecha:** 2026-10-10

### E11 — Fechas duplicadas en las correlaciones (complementa E9)
- **Decisión:** `mrlab.stats.correlation` aplica la misma política que la
  validación (orden estable, conservar la última aparición de cada fecha y luego
  descartar NaN). Una entrada sin índice de fechas da `DataError` y una ventana
  móvil menor que 2 da `ConfigError VENTANA_INVALIDA`; nunca un `ValueError`
  crudo de pandas.
- **Alternativas:** lanzar `DataError` ante duplicados.
- **Justificación:** la caché conserva los duplicados crudos a propósito y la
  pestaña de correlaciones debe funcionar con la misma política que el resto del
  análisis.
- **Fecha:** 2026-10-10

### E12 — Coherencia de `AnalysisConfig`
- **Decisión:** `AnalysisConfig` lanza `ConfigError CONFIGURACION_ANALISIS_INVALIDA`
  en español (al construirse y al cargar un `run_config.json`) si:
  `stability_window < 2·(maxlag + 1) + 30` (56 con `maxlag = 12`; `2·(maxlag + 1)`
  es el mínimo técnico de `coint` y 30 el margen para que la prueba y el OU por
  ventana tengan sentido); `stability_step < 1`; `maxlag < 0`;
  `min_train_obs < max(30, 2·(maxlag + 2) + 1)`; `max_fail_frac` fuera de [0, 1];
  `half_life_min < 0` o `≥ half_life_max`; `correlation_min` fuera de [−1, 1];
  horizontes de pronóstico vacíos o < 1; `forecast_level` fuera de (0, 1);
  `fdr_method` distinto de `bh`/`by`. `alpha_level` y `fdr_q` conservan sus
  restricciones.
- **Alternativas:** dejar que fallen los cálculos (antes daba ⛔ «Datos
  insuficientes» o excepciones crudas).
- **Justificación:** un error de configuración no debe presentarse como falta de
  datos.
- **Fecha:** 2026-10-10

## Modelo OU

### O1 — Estimador y error estándar de μ
- **Decisión:** AR(1) por MCO sobre el spread de formación, `s² = SRC/(n−2)`.
  Error estándar asintótico de μ̂: `σ_eq·√((1+b)/((1−b)·n))`.
- **Alternativas:** máxima verosimilitud exacta.
- **Justificación:** con Δt constante, MCO sobre el AR(1) coincide con la MV
  condicional y es transparente para el alumno.
- **Fecha:** 2026-10-10

### O2 — Criterio de la prueba de recuperación de μ (confirmada)
- **Decisión:** con μ = 0 el «error relativo < 10 %» no está definido. Se exige
  `|μ̂ − μ| ≤ 3·EE(μ̂)`. λ (< 15 %) y σ (< 10 %) mantienen el error relativo.
  Se añade una prueba de cobertura con varias semillas.
- **Alternativas:** `|μ̂| < 0,10·σ_eq`.
- **Justificación:** con 5.000 observaciones y vida media ≈ 14 días,
  EE(μ̂) ≈ 0,089·σ_eq. Con semilla 42, |μ̂| = 0,13·σ_eq (1,4 EE). Exigir 0,10·σ_eq
  fallaría en ~27 % de las semillas sin que el estimador tenga error alguno.
- **Fecha:** 2026-10-10

### O3 — Intervalos y diagnóstico
- **Decisión:** intervalos condicionales al 95 % (normal), sin incertidumbre de
  parámetros (aviso visible). Ljung–Box a 10 y 20 rezagos; el puntaje usa 20.
- **Alternativas:** intervalos al 68 %; bootstrap por bloques desde la v1.
- **Justificación:** el 95 % es la convención habitual; el bootstrap queda como
  extensión.
- **Fecha:** 2026-10-10

### O4 — Unidades
- **Decisión:** Δt = 1 observación. «día de negociación» para bolsa y mixtos;
  «día de negociación (calendario de 7 días)» para pares solo cripto. El spread
  logarítmico se expresa en log-puntos (0,01 ≈ 1 %).
- **Alternativas:** años como unidad de tiempo.
- **Justificación:** la vida media en días es directamente interpretable por un
  operador.
- **Fecha:** 2026-10-10

### O5 — Estrategia bloqueada si el OU no es válido; ilustrativa si el par no es ✅ (confirmada)
- **Decisión:** sin un OU válido no hay σ_eq ni z: la estrategia queda
  bloqueada. Si el OU es válido pero el par no es ✅, el backtest se permite con un
  banner rojo permanente «El par no superó los filtros: resultado solo
  ilustrativo».
- **Actualización (2026-10-10):** «OU válido» significa `0 < b < 1` **y** que la
  prueba de Dickey–Fuller aumentada (ADF, rezagos por AIC) rechace la raíz
  unitaria (O7); sobre el spread de formación equivale a que Engle–Granger SIN
  AJUSTAR de la dirección elegida rechace al nivel α. El banner
  también se muestra si el par es ✅ pero tiene alguna razón de descarte, y cita
  los motivos (O5a).
- **Alternativas:** bloquear siempre que el par no sea ✅.
- **Justificación:** ver fallar la estrategia en un par sin evidencia es
  pedagógicamente valioso, siempre que no pueda confundirse con evidencia.
- **Fecha:** 2026-10-10

### O5a — Resultado «solo ilustrativo» con sus motivos (complementa O5 y A1)
- **Decisión:** `illustrative_only` = estado distinto de ✅ **o** cualquier razón
  del panel «¿Por qué se descartó?» (vida media fuera de [1, 126], filtro de
  correlación, costes que superan el PnL bruto, un segmento que no se pudo
  simular, etc.). El banner «El par no superó los filtros: resultado solo
  ilustrativo.» se completa con los motivos (`PairAnalysis.illustrative_reasons`
  e `illustrative_banner`) y encabeza los avisos de cada backtest; el LEEME lo
  muestra una sola vez. Las razones que solo se conocen al simular
  (`COSTES_SUPERAN_BRUTO` en validación, `SIMULACION_NO_POSIBLE`) las añade el
  runner con `add_discard_reasons`, que mantiene esta regla y actualiza el banner
  de cada backtest ya simulado.
- **Alternativas:** depender solo del estado; documentar que la vida media no
  afecta al banner; dejar fuera del banner las razones que añade el runner.
- **Justificación:** un par ✅ con vida media < 1 día se presentaba sin banner
  mientras el panel de descartes decía «no operable», y un par con costes que
  superan el PnL bruto se exportaba con `solo_ilustrativo = no` aunque el panel lo
  descartaba. Eso contradice la sección 0: el resultado del backtest no puede
  contradecir el panel de descartes.
- **Fecha:** 2026-10-10

### O6 — Simulación: cruce de μ y vida media empírica
- **Decisión:** se exige X₀ ≠ μ; el cruce se detecta en tiempo discreto (sesgo
  hacia arriba, explicado); la vida media empírica es el primer h en que la media
  de las trayectorias cae a la mitad de (X₀ − μ), con interpolación lineal.
- **Alternativas:** puente browniano para detectar cruces entre observaciones.
- **Justificación:** simple y explicable; la diferencia entre mediana del tiempo
  de cruce y vida media es en sí una lección.
- **Fecha:** 2026-10-10

### O7 — Validez del OU: 0 < b < 1 y la prueba ADF rechaza la raíz unitaria
- **Decisión:** un ajuste OU solo es VÁLIDO si `0 < b̂ < 1` **y** una prueba de
  Dickey–Fuller AUMENTADA (ADF) rechaza la raíz unitaria al nivel α (0,05 por
  defecto; en el análisis del par, α = `alpha_level`): se rechaza si el p-value
  es ≤ α. El AR(1) por MCO (O1) solo estima a, b, λ, μ, σ, σ_eq y la vida media;
  la decisión la toma el ADF, con los rezagos de las diferencias elegidos por AIC
  hasta `maxlag` (`AnalysisConfig.maxlag` en el análisis, el mismo de
  Engle–Granger, E3; 12 por defecto en `fit_ou`).
  - Serie observada (`estimated_residual=False`, valor por defecto de `fit_ou`):
    `adfuller(x, regression="c", autolag="AIC")`, p-value de MacKinnon con N = 1.
  - Residuo de la regresión de cointegración estimada con los mismos datos
    (`estimated_residual=True`: el spread de formación del análisis del par):
    `adfuller(resid, regression="n", autolag="aic")` y p-value de MacKinnon N = 2
    con constante, que es exactamente el paso interno de `statsmodels.coint`. Por
    eso, en formación, OU válido ⟺ `0 < b̂ < 1` y p-value de Engle–Granger SIN
    AJUSTAR de la dirección elegida ≤ α (mismo estadístico, mismos rezagos y mismo
    p-value; una prueba lo verifica). Engle–Granger decide el estado con el p-value
    AJUSTADO (A8), que es mayor o igual: un par ✅ siempre rechaza aquí, y un par
    con p sin ajustar ≤ α < p ajustado tiene un OU válido pero queda ⚠️ (backtest
    solo ilustrativo, O5).
  - `df_crit` es el valor crítico que corresponde exactamente a ese p-value
    (inversión de `mackinnonp`), así que «estadístico ≤ valor crítico» y «p-value
    ≤ α» nunca se contradicen. La tabla de muestra finita (`mackinnoncrit`) difiere
    en menos de 0,01 con n ≥ 252 (al 5 % con 899 transiciones: −2,865 frente a
    −2,862 con N = 1; −3,343 frente a −3,336 con N = 2), pero haría discrepar la
    validez del OU y Engle–Granger en esa franja.
  - Si no se rechaza: estado `NON_STATIONARY`, `valid = False`,
    `near_unit_root = True` (significa «0 < b̂ < 1 pero b̂ no se distingue de 1»),
    sin λ, μ, σ, σ_eq, vida media, EE(μ̂) ni bandas. Se conservan a, b y la prueba
    (`df_stat`, `df_crit`, `df_pvalue`, `df_lags`, `df_alpha`,
    `df_estimated_residual`), y el mensaje en español la describe con sus rezagos.
    La razón de descarte es `OU_NO_ESTACIONARIO`, que bloquea la estrategia
    (sustituye a la antigua `RAIZ_UNITARIA_CERCANA`, que solo avisaba).
  - Si la prueba no se puede calcular, el ajuste es `INSUFFICIENT` (A9).
  - `fit_ou(require_unit_root_rejection=False)` calcula e informa la prueba igual,
    pero la validez solo exige `0 < b̂ < 1`. Lo usan las ventanas de estabilidad
    (E8), donde la prueba de cada ventana es un dato aparte con N = 1.
  - Sustituye la parte de A9 que decía que `near_unit_root` es solo un aviso y
    precisa O5.
- **Alternativas:** mantener solo `0 < b < 1` con un aviso (regla original);
  Dickey–Fuller SIN rezagos sobre el AR(1), con la tabla de muestra finita
  (primera versión de esta decisión); Phillips–Perron; usar siempre N = 1.
- **Justificación:** simulación con 900 observaciones (una formación de 1.500 con
  la división 60/20/20) y 2.000 repeticiones (MATEMATICAS §8.5):
  - Con la regla original, un paseo aleatorio observado tiene `0 < b̂ < 1` en el
    96,2 % de los casos (sesgo de Dickey–Fuller); la prueba lo acepta en el 5,3 %.
  - El residuo de MCO entre dos paseos independientes tiene `0 < b̂ < 1` en el
    99,1 %; la tabla N = 1 lo acepta en el 14,3 % y la N = 2 en el 5,4 % (≈
    nominal).
  - Sin rezagos, la prueba rechazaba de más cuando los incrementos tienen
    autocorrelación, como con ruido de microestructura: un paseo aleatorio más un
    ruido de medición iid de 0,5 % o 1 % salía «OU válido» en el 11,9 % y el
    38,0 % de los casos. Con el ADF, en el 5,2 % y el 5,7 %.
  - En el análisis completo de 200 pares de paseos independientes de 1.500
    observaciones: con la regla original los 200 daban un OU válido; con la
    primera versión de O7, 17; con la actual, 21 (10,5 %, ninguno ✅). Supera el
    5 % porque se elige la dirección de Engle–Granger con menor p-value, y en los
    200 casos la validez coincide con Engle–Granger sin ajustar.
  - Que el OU y Engle–Granger usen el mismo cálculo evita que el alumno vea dos
    veredictos distintos sobre la misma serie. La sección 0/17 prohíbe sugerir
    reversión sin evidencia, y la prueba obligatoria de la sección 14 («random
    walk → no estacionario») ya no depende de una semilla elegida.
- **Fecha:** 2026-10-10

### O8 — Series colineales y escala absoluta del spread
- **Decisión:** si la dirección elegida de Engle–Granger tiene estadístico −∞
  (series idénticas salvo escala), no se ajusta el OU (`OUFit` con estado
  «datos insuficientes» y la explicación de colinealidad) y el par se descarta con
  `SERIES_COLINEALES`, que bloquea la simulación. Además, `fit_ou` acepta `scale`
  (en el análisis, la desviación de f(y) en formación) y devuelve «datos
  insuficientes» si `std(spread) < 10⁻¹⁰·scale` (ruido de redondeo).
- **Alternativas:** solo la comprobación relativa existente (s² frente a la
  varianza de X); bloquear en la validación de datos.
- **Justificación:** el OU salía válido con σ_eq ≈ 10⁻¹⁶ y el backtest operaba
  ruido de redondeo. Nota: dos ETF casi idénticos (R² ≥ 1 − 1,5·10⁻⁶ en formación)
  también quedan bloqueados, con la explicación.
- **Fecha:** 2026-10-10

## Estrategia y backtest

### S1 — Salidas direccionales
- **Decisión:** un corto de spread sale cuando z ≤ +salida; un largo cuando
  z ≥ −salida. Los stops por z también son direccionales (corto: z ≥ +stop;
  largo: z ≤ −stop).
- **Alternativas:** leer «|z| ≤ salida» literalmente.
- **Justificación:** la lectura literal dejaría abierta una posición si z salta de
  +1 a −1, es decir, si el spread revirtió más allá de μ a favor.
- **Fecha:** 2026-10-10

### S2 — Regla de rearme (confirmada)
- **Decisión:** tras una salida por stop (z o monetario) o por tiempo máximo, no se
  reentra por ese lado hasta que z vuelva dentro de ±entrada en algún cierre
  posterior. Configurable; activa por defecto.
- **Alternativas:** sin rearme.
- **Justificación:** sin ella, un stop en z = 3,6 reentra al terminar el
  enfriamiento si z sigue en 3,0, repitiendo la misma operación perdedora.
- **Fecha:** 2026-10-10

### S3 — Enfriamiento
- **Decisión:** solo tras stop (z o monetario). Si la salida se ejecuta en la
  observación e, las señales de entrada de los cierres e..e+4 se ignoran (con 5
  observaciones de enfriamiento); la primera entrada posible se decide en e+5 y
  se ejecuta en e+6, de modo que hay 5 observaciones completas sin posición.
- **Alternativas:** enfriamiento también tras tiempo máximo.
- **Justificación:** la especificación lo define «tras stop»; el rearme cubre el
  tiempo máximo.
- **Fecha:** 2026-10-10

### S4 — Sin reversa en la misma observación; entrada pendiente
- **Decisión:** el estado CERRANDO bloquea entradas. Una entrada decidida y aún no
  ejecutada se representa como SIN_POSICION con orden pendiente (no se crea un
  sexto estado).
- **Alternativas:** permitir salir y entrar en el lado contrario en la misma barra.
- **Justificación:** simplicidad y fidelidad a los cinco estados especificados.
- **Fecha:** 2026-10-10

### S5 — Nocional decidido en t, cantidades al precio de t+1
- **Decisión:** el nocional objetivo se calcula con el capital del cierre de la
  señal (t); las cantidades se obtienen con el precio de ejecución (cierre t+1),
  como una orden al cierre por nocional.
- **Alternativas:** cantidades con el precio de t.
- **Justificación:** mantiene la exposición objetivo exacta en la ejecución sin
  usar información posterior a la decisión.
- **Fecha:** 2026-10-10

### S6 — Stop monetario
- **Decisión:** se evalúa al cierre t con el PnL neto acumulado de la operación
  (incluidos costes) frente al 5 % del capital inicial del par, y se ejecuta en
  t+1. La pérdida real puede superar el 5 % (gaps); la interfaz lo avisa.
- **Alternativas:** ejecutar el stop al mismo cierre t.
- **Justificación:** coherencia con la convención de ejecución t+1 (sección 8.2).
- **Fecha:** 2026-10-10

### S7 — Apalancamiento y redondeo
- **Decisión:** el límite de 2× se verifica en la entrada (si el objetivo lo
  supera, se reduce y se registra). Si durante la operación se supera, se reduce
  proporcionalmente en la observación siguiente, con costes, y se registra. El
  redondeo a enteros es siempre hacia cero; si una pierna queda en 0 no se opera.
- **Alternativas:** liquidar la posición completa al superar el límite.
- **Justificación:** intervención mínima y trazable.
- **Fecha:** 2026-10-10

### S8 — Segmentos independientes y fechas de corte congeladas
- **Decisión:** formación (ilustrativa, dentro de muestra), validación y prueba
  se simulan por separado, cada una empezando sin posición con el capital
  inicial y usando los parámetros de formación. Una posición abierta al final
  queda como no realizada y marcada. Las fechas de corte 60/20/20 se congelan en
  el `RunConfig`.
- **Alternativas:** una simulación continua con informes por tramo.
- **Justificación:** la prueba debe ejecutarse una vez y de forma aislada; z solo
  depende de los parámetros fijos, por lo que no hace falta calentamiento.
- **Fecha:** 2026-10-10

### S9 — Señales sin ventas en corto
- **Decisión:** con cortos desactivados y β > 0 ninguna señal es ejecutable; con
  β < 0, «comprar el spread» (dos largos) sí lo es. Las no ejecutables se
  registran y se muestran como «señal no ejecutable».
- **Alternativas:** ejecutar solo la pierna larga.
- **Justificación:** una sola pierna no es una estrategia de pares.
- **Fecha:** 2026-10-10

### S10 — Prueba contaminada
- **Decisión:** el estado del estudio se guarda en `data/studies/`. Ejecutar la
  prueba registra el hash de la configuración; cualquier cambio posterior y nueva
  ejecución marca «prueba contaminada» de forma permanente, también en las
  exportaciones.
- **Alternativas:** solo un aviso en la sesión del navegador.
- **Justificación:** la marca debe sobrevivir a recargas y viajar con los resultados.
- **Fecha:** 2026-10-10
- **Nota:** el registro persistente en `data/studies/` se implementó en la fase 2
  (F2 y F3); la versión mínima de la fase 1, que sigue viajando en
  `run_config.json`, es S10a.

### S10a — Prueba contaminada en la fase 1 (complementa S10)
- **Decisión:** `RunConfig.test_history` guarda los `config_hash` con los que se
  ha simulado la prueba (fuera del hash). Al simularla con hash h: contaminada =
  el historial contiene algún hash distinto de h. La marca es permanente: volver a
  la configuración original no la quita mientras el historial la conserve. h se
  añade si no estaba. Si la prueba no se simula: `test_contaminated = None` («no
  aplica») y el historial se conserva. El LEEME, `pruebas_estadisticas.csv`
  (sección `prueba`) y la demo dicen «SÍ», «no (según el historial registrado en
  run_config.json…)» o «no aplica», con una nota de alcance; en la demo, el título
  del bloque de prueba pasa a «Prueba (CONTAMINADA…)».
- **Alternativas:** no afirmar nada («no verificado») hasta la fase 2; la regla
  literal «h no está en el historial» (permitiría volver a la configuración
  original sin marca).
- **Justificación:** la exportación decía «Prueba contaminada: no.» sin
  verificarlo, aunque la prueba se hubiera re-ejecutado con otros umbrales. El
  historial viaja con la configuración y detecta el caso real reproducido con la
  demo (editar los umbrales del `run_config.json` y volver a ejecutar). Se declara
  su límite: si se borra el historial a mano, no se detecta.
- **Actualización (2026-10-10), límite de la fase 1:** tampoco se detecta si una
  ejecución nueva parte de una configuración sin ese historial: exportar en otra
  carpeta (`--output-dir`) o partir de un `run_config.json` copiado antes de
  ejecutar la prueba y exportar fuera de la carpeta original. La nota de alcance
  (`TEST_HISTORY_NOTE`, también en el `LEEME.txt` exportado) y el README lo dicen;
  la demo conserva el historial de la carpeta de destino (S10b). La solución
  completa es el registro persistente de estudios de la fase 2 (S10).
- **Fecha:** 2026-10-10

### S10b — Historial de la prueba en la demo (complementa S10a y A7)
- **Decisión:** antes de exportar, la demo fusiona el `test_history` del
  `run_config.json` (con o sin prefijo `SINTETICO_`) que ya haya en la carpeta de
  destino cuando es del mismo par (mismo proveedor y símbolo de A y B; los
  proxies ejecutables y las fechas no cuentan, para no perder historial). Lo hace
  en ejecuciones nuevas y también con `--reproducir`. El archivo existente se lee
  de forma tolerante, sin verificar el hash, porque `test_history` está fuera de
  él. Si la fusión añade hashes, `run_pair` se vuelve a llamar con el historial
  fusionado, para que `export_basename` siga siendo la única fuente del nombre de
  la carpeta y la marca se calcule con el historial completo. Un
  `run_config.json` ilegible da `DEMO_HISTORIAL_ILEGIBLE`; uno de otro par con
  historial, `DEMO_CARPETA_DE_OTRO_PAR` (código de salida 2, sin sobrescribir).
  Uno de otro par sin historial se reemplaza con aviso. La opción
  `--reiniciar-historial` descarta a conciencia el historial de la carpeta de
  destino y lo avisa.
- **Alternativas:** un registro mínimo por carpeta de salida
  (`historial_prueba.json`); solo avisar y no sobrescribir un historial no vacío;
  esperar al registro de la fase 2.
- **Justificación:** una ejecución normal de la demo creaba un `RunConfig` con el
  historial vacío y sobrescribía el `run_config.json` de la misma carpeta (la
  carpeta por defecto es la misma para el mismo par). Así, tras ver la prueba,
  bastaba volver a ejecutar la demo y editar los umbrales para que la prueba
  saliera «no contaminada». Leer el historial que ya está en la carpeta de destino
  cierra ese camino sin introducir un archivo nuevo.
- **Fecha:** 2026-10-10

### S11 — Avisos del motor: corto de cripto spot y capital agotado
- **Decisión:** (1) si alguna operación deja corta una pierna de clase cripto, el
  backtest avisa que el corto de cripto spot requiere derivados (perpetuos con
  funding), fuera de la v1, y que el préstamo cobrado es una aproximación; se
  nombran los símbolos y el aviso llega al LEEME. (2) El aviso «El capital del par
  se agotó durante el segmento» se da si cualquier cierre del diario tiene capital
  ≤ 0, y en el último cierre se registra también el evento `capital_agotado` (sin
  orden).
- **Alternativas:** (1) bloquear los cortos de cripto; (2) avisar solo cuando
  exista el evento.
- **Justificación:** secciones 2.2 y 7.4; antes se simulaban cortos de cripto sin
  ningún aviso, y el capital podía terminar negativo sin aviso si se agotaba en el
  último cierre.
- **Fecha:** 2026-10-10

### S12 — Precios ejecutables no positivos
- **Decisión:** si algún precio EJECUTABLE (la propia serie con spread en precios,
  o el proxy) es ≤ 0 en formación, validación o prueba, el par recibe la razón de
  descarte `PRECIO_EJECUTABLE_NO_POSITIVO`, con el instrumento, el tramo y la
  primera fecha: la simulación queda bloqueada y el análisis se muestra. Con
  proxy, esas fechas ya no se excluyen del análisis.
- **Alternativas:** capturar el error del motor por segmento (se mantiene como
  defensa adicional, A10); excluir esas fechas.
- **Justificación:** el dimensionamiento (cantidad = nocional / precio) y la
  valoración necesitan precios positivos; antes `run_pair` abortaba y se perdía
  todo el análisis (caso WTI de abril de 2020).
- **Fecha:** 2026-10-10

## Costes y métricas

### C1 — Comisión y slippage como coste en pb
- **Decisión:** se cobran sobre el nocional operado, por pierna; el slippage
  depende de la clase de activo de cada pierna. No se altera el precio de
  ejecución.
- **Alternativas:** desplazar el precio de ejecución.
- **Justificación:** contabilidad más transparente: el coste aparece separado del
  PnL bruto.
- **Fecha:** 2026-10-10

### C2 — Devengo por días naturales; efectivo sin remunerar
- **Decisión:** préstamo de cortos y financiación se devengan por días naturales
  / 365 (el lunes devenga el fin de semana). Monto financiado = max(0, exposición
  bruta − capital). El efectivo no se remunera.
- **Alternativas:** devengo por observación / 252.
- **Justificación:** así se cobran en la práctica; coherente con la tasa libre de
  riesgo 0 del Sharpe.
- **Fecha:** 2026-10-10

### C3 — Realizado y no realizado
- **Decisión:** realizado = PnL neto de operaciones cerradas; no realizado = PnL
  bruto marcado a mercado de la operación abierta menos los costes ya incurridos
  por ella. Todos los costes se atribuyen a una operación.
- **Alternativas:** costes de mantenimiento como partida aparte.
- **Justificación:** garantiza realizado + no realizado = PnL total.
- **Fecha:** 2026-10-10

### C4 — Convenciones de métricas
- **Decisión:** Sharpe con rendimientos diarios del capital incluyendo días sin
  posición, rf = 0, 252 o 365 (solo cripto). Factor de beneficio sin pérdidas: «no
  definido». Costes como % del PnL bruto: «no aplica» si el bruto ≤ 0.
- **Alternativas:** Sharpe solo sobre días con posición.
- **Justificación:** refleja el rendimiento del capital asignado al par.
- **Fecha:** 2026-10-10

### C5 — Rangos razonables de costes
- **Decisión:** `CostParams` exige comisión y slippage en [0, 1.000] pb (hasta
  10 % por pierna), tasas anuales de préstamo y financiación en [0, 1] (fracción
  anual) y `day_count` en (0, 366]. Fuera de rango → `ConfigError COSTES_INVALIDOS`
  en español, con el campo, el rango y el valor recibido; si una tasa parece un
  porcentaje (1 < x ≤ 100), sugiere dividir por 100.
- **Alternativas:** solo `day_count > 0`; `day_count ∈ {360, 365}`.
- **Justificación:** un `run_config.json` editado a mano llegaba a una división por
  cero (`day_count = 0`) o convertía préstamo y financiación en ingresos
  (`day_count < 0`); escribir 3 en lugar de 0,03 es un error habitual.
- **Fecha:** 2026-10-10

## Ranking y cartera (fases 4 y 5)

### R1 — Puntaje compuesto
- **Decisión:** puntaje = Σ wᵢ·sᵢ con sᵢ ∈ [0, 1], fórmulas visibles:
  cointegración `clip(1 − p_aj/0,10)`; estabilidad `1 − fracción de ventanas
  fallidas` (0 si β cambia de signo); vida media 1 en [5, 63] días, lineal hasta 0
  en 1 y 126; calidad OU `½·min(1, p_LB/0,05) + ½·(1 − min(1, CV de λ))`, con
  el CV de λ de las ventanas con `0 < b̂ < 1` (E8; la prueba ADF por ventana no lo
  filtra); costes
  `clip(1 − coste ida y vuelta / ((z_entrada − z_salida)·σ_eq))`; validación
  `clip(Sharpe_validación/2)` (×½ si hay menos de 10 operaciones). Pesos por
  defecto 0,25 / 0,20 / 0,15 / 0,15 / 0,10 / 0,15. Los pares no ✅ o con OU
  inválido van a una tabla de descartados con sus causas. La prueba va en una
  columna aparte y no entra en el puntaje.
- **Alternativas:** ordenar por p-value; ordenar por PnL.
- **Justificación:** la especificación prohíbe ordenar por PnL retrospectivo.
  Calcular el CV de λ solo con las ventanas que rechazan la raíz unitaria lo
  sesgaría (solo quedan las de λ alto; ver E8).
- **Fecha:** 2026-10-10
- **Complementada por:** H1, H4, H5, H6, H7, H9 y H28 (fase 4): familia BH del universo;
  clasificados, descartados y no evaluados; fórmulas completas (coste en unidades del
  spread, datos que faltan, desempate y pesos); umbrales uniformes; columna «Prueba» sin
  métricas; familia del ranking en el par abierto; aviso de selección.

### R2 — Walk-forward
- **Decisión:** la posición se cierra al final de cada ventana de prueba; si en una
  ventana el OU es inválido, no se opera en ella y se registra. Cada ventana de
  formación del walk-forward re-estima α y β, así que su OU sigue la regla
  completa de O7 (residuo estimado, N = 2: equivale a Engle–Granger sin ajustar en
  esa ventana). Con 504 observaciones la prueba tiene menos potencia que con toda
  la formación, y la interfaz lo explicará (a diferencia de las ventanas de
  estabilidad de E8, aquí sí se decide si se opera).
- **Alternativas:** arrastrar la posición entre ventanas.
- **Justificación:** ventanas independientes y auditables.
- **Fecha:** 2026-10-10
- **Complementada por:** H13, H14, H15, H16, H17 y H30 (fase 4): rango (solo formación y
  validación), ventanas de 504/126 ancladas al final, re-estimación completa por ventana,
  salida `fin_de_ventana`, agregado aditivo y sus métricas. Terminología (H17): la
  «ventana de prueba» de esta entrada es el «tramo de evaluación» y la «ventana de
  formación», la «ventana de estimación».

### P1 — Cartera: el consolidado es la suma de pares
- **Decisión:** los pares se simulan juntos bajo límites comunes; el PnL
  consolidado es exactamente la suma de los PnL por par. La compensación de
  posiciones compartidas se informa como exposición neta y «ahorro potencial»,
  pero no se aplica al PnL en la v1.
- **Alternativas:** compensar posiciones y cobrar costes sobre el neto.
- **Justificación:** el criterio de terminado exige que la curva consolidada
  cuadre con la suma de pares.
- **Fecha:** 2026-10-10

## Ingeniería

### I1 — Paquete y dependencias
- **Decisión:** paquete Python `mrlab` (en `backend/src`). Verificado con
  Python 3.13, pandas 3.0 y statsmodels 0.15; la imagen Docker usa Python 3.12.
- **Alternativas:** fijar pandas 2.2.
- **Justificación:** statsmodels 0.15 funciona con pandas 3.
- **Fecha:** 2026-10-10

### I2 — Trabajos largos en proceso
- **Decisión:** gestor de trabajos dentro del proceso y consulta periódica de
  `/api/jobs/{id}`; sin Redis ni Celery.
- **Alternativas:** Celery + Redis.
- **Justificación:** uso local, máximo 30 activos; menos piezas que instalar.
- **Fecha:** 2026-10-10

### I3 — Informe HTML generado en el backend
- **Decisión:** el backend genera el informe con Plotly y embebe plotly.js
  (~4,5 MB) para que sea autocontenido y funcione sin internet.
- **Alternativas:** generarlo en el navegador; cargar plotly.js desde un CDN.
- **Justificación:** reproducible, comprobable con pruebas y compartible offline.
- **Fecha:** 2026-10-10

### I4 — Exportación determinista
- **Decisión:** floats con `format(x, ".12g")`, claves JSON ordenadas, LF, ZIP con
  fechas fijas, sin marcas de tiempo de generación. Opción «CSV para Excel en
  español» (`;` y coma decimal).
- **Alternativas:** marcas de tiempo de exportación en cada archivo.
- **Justificación:** requisito de reproducibilidad byte a byte.
- **Fecha:** 2026-10-10

### I5 — Identidad de la configuración
- **Decisión:** `config_hash` = sha256 del JSON canónico del `RunConfig` sin
  `config_hash`, `code_version`, `series` ni `test_history` (I5a). La versión del
  código (hash de git, `-dirty` si hay cambios; variable `GIT_COMMIT` en Docker)
  se registra aparte.
- **Alternativas:** incluir la versión del código en el hash.
- **Justificación:** la misma configuración debe identificarse igual aunque cambie
  el código; la versión se audita por separado.
- **Fecha:** 2026-10-10

### I5a — Qué identifica la configuración (modifica I5)
- **Decisión:** `config_hash` excluye `config_hash`, `code_version`, `series` y
  `test_history` (`HASH_EXCLUDED`). `series` se excluye entero porque solo
  describe los datos (fecha de lectura, cobertura, notas) y las referencias
  fijadas por `snapshot_id` en `pair` ya identifican el contenido; `test_history`
  es un registro de ejecuciones, no un parámetro. `include_test` y `seeds` sí
  forman parte del hash (A3a, A3b). Versión de esquema 2: los archivos de la
  versión 1 se verifican con la definición de entonces (el JSON tal como se
  guardó, sin `config_hash` ni `code_version`) y se devuelven actualizados a la
  versión 2 con su hash nuevo; si no coinciden, se rechazan como cualquier
  archivo editado.
- **Alternativas:** excluir solo `retrieved_at`; no subir la versión (los
  archivos antiguos se rechazarían diciendo que «se modificaron»); aceptar los v1
  sin verificar.
- **Justificación:** los mismos CSV registrados en momentos distintos daban otro
  hash, y eso habría disparado en falso la marca de prueba contaminada (S10a).
  Subir la versión evita un mensaje engañoso con los archivos ya exportados.
- **Fecha:** 2026-10-10

### I6 — Windows, idioma, puertos
- **Decisión:** `make` requiere Git Bash o WSL en Windows, por lo que el README da
  los comandos equivalentes en PowerShell. Español neutro latinoamericano;
  números `10.000,5` y fechas ISO en tablas. Backend en `:8000`, frontend (nginx)
  en `:8080`.
- **Alternativas:** script de tareas en Python.
- **Justificación:** Docker funciona igual en los tres sistemas; los comandos
  directos son transparentes.
- **Fecha:** 2026-10-10

### I7 — Settings como valores por defecto de los proveedores
- **Decisión:** `ProviderRegistry.from_toml` pasa a cada clase de proveedor que
  define `defaults_from_settings(settings)` esas opciones como valores por
  defecto; las claves de `providers.toml` mandan. `YahooProvider` toma
  `yahoo_max_retries` y `yahoo_backoff_base_seconds` de `mrlab.config.get_settings()`
  (variables `MRLAB_YAHOO_MAX_RETRIES` y `MRLAB_YAHOO_BACKOFF_BASE_SECONDS`) y
  valida esas opciones (entero ≥ 0; números ≥ 0 finitos) con `ConfigError` en
  español.
- **Alternativas:** leer Settings dentro de `YahooProvider`; un caso especial por
  nombre de proveedor en el registro.
- **Justificación:** mantiene el proveedor inyectable en pruebas y extensible a
  otros proveedores (p. ej. una clave de API); el TOML sigue siendo la
  configuración explícita. Antes `max_retries = -1` terminaba en un
  `AssertionError`.
- **Fecha:** 2026-10-10

### I8 — Metadatos del paquete dentro de `backend/`
- **Decisión:** `backend/tests/unit/test_packaging.py` lee `backend/pyproject.toml`
  con `tomllib` y comprueba que `project.readme`, `license`, `license-files` y
  todas las rutas de `[tool.setuptools]` (`where`, `package-dir`, `data-files`,
  `dynamic.*.file`…) quedan dentro de `backend/`: sin rutas absolutas ni «..».
  Incluye una autoverificación con la configuración que rompió la instalación
  (`readme = "../README.md"`).
- **Alternativas:** un paso de CI con `pip install --dry-run -e ./backend` en un
  clon limpio.
- **Justificación:** es la regresión del fallo de `pip install -e "backend[dev]"`
  en un clon nuevo (corregido en el commit ac0c276): sin prueba, la ruta podía
  volver sin que la suite lo detectara. La prueba no necesita red ni un clon.
- **Fecha:** 2026-10-10

## Integración de la fase 1

### A1 — Causas del estado y razones de descarte
- **Decisión:** `causes` contiene TODAS las causas activas del estado principal,
  ordenadas por la precedencia E6; si no hay ninguna, el estado es ✅ y lleva una
  única causa con el p-value ajustado de Engle–Granger. La validez del OU no es
  un estado: un OU no válido (O7: b fuera de (0, 1) o b que no se distingue de 1
  según la prueba ADF, `OU_NO_ESTACIONARIO`) aparece en «¿Por qué se descartó?»
  sin cambiar el estado. Lo mismo para la vida media fuera de [1, 126], el filtro
  de correlación, «costes superan el PnL bruto» en validación y un segmento que no
  se pudo simular (A10). Bloquean la simulación, sin cambiar el estado, las
  razones de `STRATEGY_BLOCKING_CODES`: OU no válido (`OU_NO_ESTACIONARIO`,
  `OU_B_NO_POSITIVO`, `OU_DATOS_INSUFICIENTES`), `SERIES_COLINEALES`,
  `PROXY_REQUERIDO`, `PROXY_NO_EJECUTABLE`, `PRECIO_EJECUTABLE_NO_POSITIVO` y
  `EJECUTABLES_IDENTICOS` (A2a).
  `strategy_allowed` = no ⛔, OU válido y ninguna de esas razones. Cualquier razón
  de descarte hace el resultado solo ilustrativo (O5a). Un error de datos durante
  los cálculos (p. ej. una serie constante en formación) da ⛔ con la causa
  `CALCULO_NO_POSIBLE`; una ventana de estabilidad no evaluable no (E10).
- **Alternativas:** convertir el OU no válido (o las razones que bloquean la
  simulación) en estados; mostrar solo la causa que decide el estado.
- **Justificación:** la especificación fija exactamente cinco estados y pide
  listar todas las causas; separar estado (evidencia estadística) y descartes
  (aptitud para operar) es más claro para el alumno.
- **Fecha:** 2026-10-10

### A2 — Proxy ejecutable: requerido, alineado por intersección y validado (actualizada)
- **Decisión:** con `exec_a`/`exec_b`, el análisis y el backtest usan solo las
  fechas en que cotizan también los instrumentos ejecutables (nunca se rellena) y
  se avisa cuántas fechas se excluyeron y del riesgo de base. El proxy debe estar
  en la misma moneda que la serie analizada (si no, ⛔; si su moneda es
  desconocida, ⛔ `MONEDA_DESCONOCIDA`). Además (2026-10-10):
  (a) una pierna no ejecutable (índice o futuro) sin proxy recibe la razón de
  descarte `PROXY_REQUERIDO`, que sugiere el proxy sin sustituirlo y bloquea la
  simulación; el análisis estadístico se muestra completo. Si el instrumento
  elegido como ejecutable tampoco es ejecutable: `PROXY_NO_EJECUTABLE`. «No
  ejecutable» significa `not AssetInfo.executable` **o** clase de activo en
  `NON_EXECUTABLE_CLASSES` (índice, futuro), tanto para la serie analizada como
  para el proxy: es una defensa además del validador de `AssetInfo`, que
  `model_copy` no ejecuta. `PROXY_REQUERIDO` nunca sugiere un proxy que coincida
  con la serie o el ejecutable de la otra pierna: lo dice y pide otro instrumento
  (A2a).
  (b) Las incidencias de la limpieza del proxy (duplicados, faltantes, saltos,
  huecos, precios ≤ 0) se añaden al informe de validación con su símbolo y la
  etiqueta «Instrumento ejecutable», y el resumen se recalcula con las fechas
  realmente usadas (D15a).
  (c) Las fechas con precio del proxy ≤ 0 ya no se excluyen: bloquean la
  simulación (S12).
  (d) El calendario se decide con todos los instrumentos (D17).
- **Alternativas:** operar el índice sobre su propia serie con un aviso (versión
  anterior de esta decisión); reindexar el proxy y rellenar huecos; excluir las
  fechas con precio ≤ 0; decidir «no ejecutable» solo con `AssetInfo.executable`
  (un índice construido sin el validador se simulaba sin proxy).
- **Justificación:** D1 confirmada exige ejecutar con un proxy elegido
  explícitamente: un índice no se puede comprar ni vender, así que simularlo como
  si se pudiera presentaba un PnL imposible. Las incidencias del proxy alimentan el
  PnL y deben verse. Coherente con D6 (nunca rellenar).
- **Fecha:** 2026-10-10

### A2a — Ejecutables idénticos (complementa A1 y A2)
- **Decisión:** nueva razón de descarte `EJECUTABLES_IDENTICOS`, incluida en
  `STRATEGY_BLOCKING_CODES`. Se activa si, tras resolver `exec_a`/`exec_b`, las dos
  piernas se operarían con el mismo instrumento (mismo proveedor y símbolo, sin
  distinguir mayúsculas ni espacios) o con precios proporcionales en las fechas
  usadas (desviación estándar de `ln(Pa/Pb)` < `10⁻¹⁰·máx(desv. ln Pa, desv. ln Pb)`,
  la misma tolerancia que O8). Solo se evalúa si hay algún ejecutable: sin
  ejecutables ya lo cubren `MISMO_ACTIVO` (D8) y `SERIES_COLINEALES` (O8). El
  estado del par no cambia y el análisis estadístico se muestra. Además,
  `PROXY_REQUERIDO` nunca sugiere como proxy el símbolo de la serie o del
  ejecutable de la otra pierna, y el error `DEMO_SIMBOLO_REPETIDO` de la demo ya
  no invita solo a renombrar: explica que el mismo instrumento no puede usarse en
  las dos piernas.
- **Alternativas:** comparar solo las series de análisis (versión anterior); un
  estado ⛔ (el análisis índice frente a ETF es legítimo: lo que no tiene sentido
  es la simulación).
- **Justificación:** `^GSPC`/`SPY` con `exec_a = SPY` salía ✅ con la estrategia
  permitida y operaba SPY contra sí mismo (el PnL eran solo costes), y el propio
  mensaje de `PROXY_REQUERIDO` sugería `SPY`. En la demo, una copia del mismo CSV
  con otro nombre pasaba sin aviso. Es la misma clase de error que O8, en la capa
  ejecutable.
- **Fecha:** 2026-10-10

### A3 — `run_config.json` autosuficiente
- **Decisión:** `run_pair` devuelve el RunConfig completado: cada referencia
  queda fijada a la instantánea usada (`snapshot_id`, conservando las fechas
  pedidas), `frozen_split`, `series`, `data_origin` según los datos (SINTETICO si
  alguna serie lo es, aunque la configuración dijera otra cosa), `include_test`
  (A3a), `seeds` (A3b), `test_history` (S10a), `code_version` y `config_hash`. Sin `snapshot_id` la referencia debe traer `start` y `end`. Una
  instantánea cuyo proveedor o símbolo no coincide con la referencia se rechaza.
  Un `run_config.json` escrito a mano sin `config_hash` se acepta y se le calcula;
  uno con hash que no coincide se rechaza.
- **Alternativas:** guardar solo la configuración de entrada y resolver los
  datos en cada ejecución.
- **Justificación:** guardar, cargar y volver a ejecutar debe dar los mismos
  bytes sin tocar el proveedor (D7, sección 15).
- **Fecha:** 2026-10-10

### A3a — `include_test` en el RunConfig
- **Decisión:** `RunConfig.include_test` forma parte del hash. En
  `run_pair(config, data, include_test=None)` el argumento solo puede ACTIVAR la
  prueba; con None o False manda la configuración. El valor efectivo queda en el
  RunConfig devuelto.
- **Alternativas:** que un False explícito desactive la prueba aunque la
  configuración la incluya; guardar `include_test` fuera del hash.
- **Justificación:** reproducir un `run_config.json` que incluía la prueba debe dar
  los mismos bytes aunque se omita `--incluir-prueba` (la orden «Para reproducir»
  de la demo no la lleva). Ejecutar o no la prueba cambia el resultado, así que
  debe cambiar la identidad.
- **Fecha:** 2026-10-10

### A3b — Semillas en `run_config.json`
- **Decisión:** `run_pair` rellena `RunConfig.seeds` con las semillas de la
  configuración más `{símbolo: SeriesMeta.seed}` de cada serie generada (el valor
  de la serie prevalece en la misma clave; claves ordenadas); forma parte del
  hash. El proveedor sintético y el CSV (campo `seed` del `.meta.json`) rellenan
  `SeriesMeta.seed`.
- **Alternativas:** reemplazar en lugar de fusionar; dejar la semilla solo en la
  nota de la fuente.
- **Justificación:** la sección 15 pide registrar las semillas (antes `seeds`
  estaba siempre vacío). Fusionar conserva semillas de otros usos (p. ej.
  bootstrap o simulación en fases futuras).
- **Fecha:** 2026-10-10

### A3c — Errores de formato de `run_config.json` en español
- **Decisión:** `load_run_config` traduce los tipos de error de pydantic más
  comunes a texto propio: «<ruta.del.campo>» <problema> (recibido: <valor>),
  hasta 5 y «y N problema(s) más». `details["errores"]` lleva lo mismo
  estructurado. Los errores de coherencia de los validadores
  (`UMBRALES_INCONSISTENTES`, `COSTES_INVALIDOS`, `CONFIGURACION_ANALISIS_INVALIDA`)
  conservan su código y nombran el archivo.
- **Alternativas:** mostrar solo la ruta del campo, sin el problema.
- **Justificación:** el usuario no debe ver textos de pydantic en inglés; la ruta
  y el valor bastan para corregir el archivo.
- **Fecha:** 2026-10-10

### A4 — Formato de la exportación
- **Decisión:** `tipo_datos` es la primera columna de cada CSV. Con datos
  sintéticos TODOS los archivos (también `run_config.json` y `LEEME.txt`) y la
  carpeta sugerida llevan el prefijo `SINTETICO_`. `pruebas_estadisticas.csv` va
  en formato largo (`seccion, elemento, campo, valor`) e incluye estado, causas,
  descartes y métricas por segmento. Booleanos «sí»/«no»; fracciones como
  fracción; `-0` se escribe `0`. La opción «CSV para Excel en español» añade el
  BOM de UTF-8. El ZIP fija fecha, sistema de origen y permisos de cada entrada.
  Todos los campos llevan nombre en español, también los nuevos del OU
  (`valor_critico_dickey_fuller`, `p_valor_dickey_fuller`,
  `rezagos_dickey_fuller`, `nivel_dickey_fuller`,
  `valores_criticos_residuo_estimado`); las ventanas de estabilidad de
  Engle–Granger incluyen `evaluable` y `motivo` (E10); las del OU, `estimable`,
  `b` y la prueba ADF de la ventana (`rechaza_raiz_unitaria`,
  `estadistico_dickey_fuller`, `p_valor_dickey_fuller`, `rezagos_dickey_fuller`),
  y su resumen `ventanas_sin_parametros`, `cv_lambda`, `nivel_dickey_fuller`,
  `ventanas_con_prueba_dickey_fuller` y `ventanas_que_rechazan_raiz_unitaria`
  (E8). La sección `prueba` dice si la prueba se pidió, si se ejecutó y si está
  contaminada (S10a).
- **Alternativas:** prefijo solo en los CSV; una columna por prueba.
- **Justificación:** la marca de datos sintéticos debe viajar con cualquier
  archivo suelto (D5); sin BOM, Excel en Windows no muestra bien las tildes; un
  formato largo admite pruebas con columnas distintas.
- **Fecha:** 2026-10-10

### A5 — Versión del código «-dirty»
- **Decisión:** `-dirty` solo si hay archivos versionados modificados
  (`git status --porcelain --untracked-files=no`), como `git describe --dirty`.
- **Alternativas:** contar también los archivos sin versionar.
- **Justificación:** las salidas y la caché locales no deben cambiar la versión
  registrada.
- **Fecha:** 2026-10-10

### A6 — z móvil en el backtest
- **Decisión:** con `zscore_mode="movil"` el runner calcula el z móvil sobre el
  spread completo (ventana hacia atrás que incluye t) y cada backtest lleva el
  aviso de que es solo una comparación pedagógica. `PairAnalysis.zscore` es
  siempre el z con μ y σ_eq fijos de formación.
- **Alternativas:** recalcular el z móvil dentro de cada segmento (perdería las
  primeras observaciones de validación y prueba).
- **Justificación:** usa solo información pasada y no desperdicia datos.
- **Fecha:** 2026-10-10

### A7 — Demo reproducible (actualizada)
- **Decisión:** `examples/demo_ko_pep.py` lee los metadatos de `<archivo>.meta.json`
  si existe (lo crean `make fetch-example` y el generador sintético); si no, exige
  `--currency`, `--asset-class` y `--price-type` (D4). Usa la caché `data/cache`
  (o `--cache-dir`), ejecuta la prueba solo con `--incluir-prueba` y admite
  `--reproducir <run_config.json>` (solo caché, nunca descarga). Además
  (2026-10-10):
  - `--exec-a`/`--exec-b`: CSV del instrumento ejecutable de cada pierna (índices
    y futuros), con su `.meta.json` o con `--asset-class-exec-a`, etc. Los
    ejecutables heredan la moneda y el tipo de precio generales, pero su clase de
    activo debe declararse aparte (suele diferir: índice frente a ETF). Sin proxy,
    la demo muestra el análisis y explica el bloqueo `PROXY_REQUERIDO`.
  - Metadatos con `parse_metadata`/`build_metadata`; registra cada CSV con su
    nombre original (D10) y avisa si los datos se tratan como SINTÉTICOS (por la
    columna `tipo_datos` o por el prefijo `SINTETICO_`, detectado con
    `origin_from_filename`).
  - Errores siempre en español y sin trazas de Python (código de salida 2),
    también los de argparse (traducidos) y los de archivos.
  - `--reproducir` respeta `include_test` del `run_config.json` y no admite
    `--csv-*`, `--exec-*`, `--start` ni `--end`.
  - Orden «Para reproducir»: usa el intérprete actual (`sys.executable`) y rutas
    absolutas: el script, `--reproducir`, `--cache-dir` (si se dio o si no es el
    predeterminado de Settings) y `--output-dir` (si no es `examples/output`), más
    `--excel-es` si se usó. Cita con `subprocess.list2cmdline` en Windows
    (`os.name == "nt"`), con una pista para PowerShell («& » delante), y con
    `shlex.quote` en POSIX. Funciona desde cualquier carpeta; tal cual reescribe la
    misma carpeta con los mismos bytes, y para comparar se añade al final
    `--output-dir <otra carpeta>` (comprobado por pruebas, también con la prueba
    incluida, con proxy y ejecutando la orden desde otra carpeta).
  - Historial de la prueba: conserva el de la carpeta de destino y admite
    `--reiniciar-historial` (S10b).
  - argparse en español en los tres scripts de `examples/`: módulo común
    `examples/_cli.py` (`SpanishArgumentParser` con `-h` en español, «uso:»,
    «opciones:», «argumentos posicionales:» y la traducción de los errores,
    incluida «ignored explicit argument» → «esta opción no admite un valor; se
    recibió …» antes del reemplazo genérico; más `iso_date` y `quote_command`). Los
    scripts añaden `examples/` a `sys.path` para funcionar también con `python -P`.
    `generar_csv_sinteticos.py` acepta un argumento posicional opcional «carpeta»,
    `-h/--help` no escribe nada y rechaza destinos que empiezan por «-» (sugiere
    `./-nombre`). `fetch_ko_pep.py` rechaza `--end` anterior a `--start` antes de
    cualquier descarga.
  - Muestra la marca «Prueba contaminada» con el texto de la exportación (S10a), el
    banner «solo ilustrativo» con sus motivos una sola vez (O5a) y, en el OU, la
    prueba de Dickey–Fuller aumentada con sus rezagos, su p-value y su valor
    crítico (O7).
- **Alternativas:** caché temporal en cada ejecución; heredar también la clase de
  activo en los ejecutables; imprimir la orden de reproducción sin las opciones de
  caché y formato, o con `python` y rutas relativas a la raíz del repositorio
  (versión anterior); leer `sys.argv` a mano en el generador.
- **Justificación:** con una caché persistente el `run_config.json` exportado se
  puede reproducir más tarde; la orden impresa debe reproducir exactamente lo
  mismo (antes, con `--excel-es` o una caché propia, no lo hacía; ejecutada desde
  otra carpeta o en `cmd.exe` con una ruta con espacios, fallaba). El generador
  tomaba `--help` como carpeta de destino y escribía archivos en ella, y la
  descarga mostraba su ayuda y sus errores en inglés.
- **Fecha:** 2026-10-10

### A8 — Umbral de evidencia y q de la FDR
- **Decisión:** la evidencia se decide con el p-value AJUSTADO de la dirección
  elegida frente a `alpha_level` (rechazo si p ≤ α). Los p-values ajustados de
  BH/BY no dependen de `fdr_q`; por defecto ambos valen 0,05.
- **Alternativas:** decidir con el conjunto rechazado por BH a nivel q.
- **Justificación:** el usuario ve un único umbral, el mismo que en la interfaz.
- **Fecha:** 2026-10-10

### A9 — Decisiones de implementación de los módulos del núcleo
- **Decisión:** se registran aquí las tomadas al implementar cada módulo:
  - Yahoo: `yfinance` configurado para LANZAR sus errores
    (`hide_exceptions = False`); si no, un fallo de red llega como tabla vacía y
    se confundiría con «símbolo sin datos». `max_retries` son reintentos tras el
    primer intento: con 4, hasta 5 llamadas y esperas de 1, 2, 4 y 8 s (D3). Los
    avisos de logging de yfinance se silencian (D16); los valores por defecto
    salen de Settings (I7).
  - Caché: el hash de la instantánea combina el contenido con la identidad de la
    serie (activo, moneda, tipo de precio, intervalo y rango pedido); la fecha de
    descarga no entra en el hash. El id se verifica al leer (D12).
  - CSV: se relee en cada carga (el usuario puede subir un archivo corregido con
    el mismo símbolo; cada versión queda como instantánea propia); si no es UTF-8
    válido se interpreta como Windows-1252 (Excel en español). La columna
    opcional `tipo_datos` y el prefijo `SINTETICO_` del nombre marcan los datos
    como sintéticos (D10).
  - OU: `near_unit_root` (b̂ entre 0 y 1 pero indistinguible de 1 según la
    prueba ADF) hace el ajuste NO válido (O7; antes era solo un aviso). Spread
    constante, determinista o nulo frente a la escala de las series →
    `INSUFFICIENT` (O8). Con NaN en el spread, el AR(1) solo usa pares
    consecutivos finitos y la prueba ADF se aplica al tramo continuo sin NaN más
    largo (nunca une tramos). Si ese tramo tiene menos de 30 puntos, si la
    regresión ADF es de rango incompleto (p. ej. ruido de redondeo de ~10⁻¹⁶) o si
    el estadístico no es finito, la prueba no es calculable y el ajuste es
    `INSUFFICIENT`. En series cortas, `maxlag` se reduce al máximo que admite
    `adfuller`. Ljung–Box con `model_df=1`. Simulación con horizonte máximo de
    2.520 pasos.
  - Backtest: salida forzada (`ExitReason.FORCED`, máxima prioridad, sin
    enfriamiento ni rearme) si el capital se agota con posición abierta o si una
    reducción de apalancamiento con unidades enteras dejaría una pierna en 0. La
    reducción por apalancamiento solo se dispara si el límite se supera en más
    de un 1 %.
- **Alternativas:** documentarlas solo en los docstrings.
- **Justificación:** son decisiones no especificadas que afectan resultados o
  mensajes; deben quedar auditables en un único lugar.
- **Fecha:** 2026-10-10

### A10 — Un segmento que no se puede simular no tumba el análisis
- **Decisión:** si el motor rechaza un segmento con un `LabError`, `run_pair` no
  simula ese segmento. La causa va a `discard_reasons` (`SIMULACION_NO_POSIBLE`),
  a `RunResult.segment_errors` y a la sección SEGMENTOS del LEEME; los demás
  segmentos y el análisis se conservan, y el resultado pasa a ser solo
  ilustrativo (O5a). Los errores que no son `LabError` (defectos de programación)
  se propagan.
- **Alternativas:** abortar toda la ejecución.
- **Justificación:** defensa en profundidad del hallazgo «spread en precios con
  precio ≤ 0» (el análisis además bloquea la estrategia con precios ejecutables
  ≤ 0, S12); perder la validación y la exportación por un segmento es
  desproporcionado.
- **Fecha:** 2026-10-10

### A11 — Integración de las correcciones de la revisión
- **Decisión:** las correcciones de la revisión adversarial de la fase 1 se
  integraron con estas reglas de convivencia: (1) las razones de descarte que el
  runner conoce al simular se registran con `add_discard_reasons` para que
  `illustrative_only`, el banner y la exportación no se contradigan (O5a); (2) la
  exportación traduce todos los campos nuevos (A4); (3) los ejemplos usan las
  funciones nuevas del núcleo (`parse_metadata`, `build_metadata`,
  `origin_from_filename`, `register(..., filename=...)`) y el generador escribe
  `tipo_datos` y `seed` (D9, D10).
- **Alternativas:** dejar cada corrección aislada en su módulo.
- **Justificación:** varias correcciones cambiaban contratos compartidos (OU,
  descartes, RunConfig); sin integrarlas, la exportación decía
  `solo_ilustrativo = no` con razones de descarte y exportaba campos en inglés.
- **Fecha:** 2026-10-10

### A12 — Integración de la segunda ronda de correcciones
- **Decisión:** al integrar la segunda ronda (O7 con ADF aumentado, E8, A2a, D15a,
  S10b, A7) se aplicaron las mismas reglas de convivencia que en A11: la
  exportación traduce todos los campos nuevos (A4), la demo muestra la prueba ADF
  con sus rezagos y su p-value, y las pruebas de otros módulos que dependían de la
  regla anterior se actualizaron con escenarios que siguen probando lo mismo (p.
  ej. «par sin evidencia con OU válido» pasa a usar una relación con ruptura cuyo
  Engle–Granger sin ajustar rechaza: con O7, un OU válido sobre el spread de
  formación exige ese rechazo).
- **Alternativas:** mantener la prueba del runner con su escenario anterior
  (p sin ajustar 0,067: ahora su OU no es válido y la prueba ya no comprobaba lo
  que dice).
- **Justificación:** las correcciones cambiaban contratos compartidos (`OUFit`,
  `OUWindow`, `OUStability`, `STRATEGY_BLOCKING_CODES`, el informe de validación).
- **Fecha:** 2026-10-10

## API (fase 2)

### F1 — Un solo proceso de uvicorn
- **Decisión:** la API se sirve con un único proceso de uvicorn (`--workers 1` en
  `make api`, en el `CMD` de la imagen y en `docker-compose.yml`). La concurrencia
  viene de los hilos de FastAPI (endpoints síncronos) y del gestor de trabajos
  (`MRLAB_JOB_WORKERS` hilos, I2).
- **Alternativas:** varios procesos (`--workers N`) con locks de archivo
  (`fcntl`/`msvcrt`) o una base de datos para la caché y los estudios.
- **Justificación:** la caché de instantáneas (`index.json`) y los estudios se
  escriben en disco con locks **por proceso** (`threading.RLock`) y escritura
  atómica; con varios procesos, dos escrituras simultáneas del índice o de un
  estudio podrían perder una actualización, y los trabajos en memoria no se verían
  entre procesos. Es una herramienta local y educativa: un proceso basta, funciona
  igual en Windows, macOS y Linux y no añade dependencias.
- **Fecha:** 2026-10-10

### F2 — Estudios: registro persistente de la prueba (implementa S10)
- **Decisión:** `mrlab.studies.StudyStore` guarda cada estudio en
  `data/studies/<id>.json` (id = uuid4 hexadecimal; otro formato → 404
  `ESTUDIO_NO_ENCONTRADO`, sin tocar rutas arbitrarias), con escritura atómica y un
  lock por estudio. Crear un estudio ejecuta el análisis sin la prueba y congela la
  configuración fijada (instantáneas y fechas de corte); `POST /studies/{id}/test`
  es la ÚNICA vía de la API para ejecutar la prueba y registra cada ejecución (hash
  con la prueba incluida, fecha y origen). Cualquier cambio de parámetros después de
  verla marca el estudio como contaminado de forma permanente, con el motivo; la
  marca llega al LEEME y a `pruebas_estadisticas.csv` de la exportación del estudio.
  Un estudio creado desde un `run_config.json` con `test_history` importa esas
  ejecuciones (nace contaminado si alguna es de otra configuración). Si la
  estrategia está bloqueada o no hay periodo de prueba, la ejecución no se registra
  (`PRUEBA_NO_SIMULABLE`, `SIN_PERIODO_PRUEBA`).
- **Alternativas:** solo el historial dentro de `run_config.json` (S10a); estado en
  el navegador; una base de datos.
- **Justificación:** S10 exige que la marca sobreviva a recargas y reinicios y viaje
  con los resultados; un archivo JSON por estudio es auditable y no añade
  dependencias. Cierra las limitaciones declaradas en S10a y S10b.
- **Fecha:** 2026-10-10

### F3 — Contaminación entre estudios del mismo par
- **Decisión:** un estudio importa como `otro_estudio` las ejecuciones de la prueba
  de otros estudios (también eliminados) del mismo par (series A y B en cualquier
  orden, por proveedor y símbolo, sin distinguir mayúsculas) cuyo periodo de prueba
  se solapa con el suyo y que ocurrieron antes de fijar su configuración actual. Si
  alguna usó otra configuración, queda contaminado. Borrar un estudio con
  ejecuciones propias de la prueba lo quita de la lista pero conserva su registro en
  `data/studies/eliminados/`.
- **Alternativas:** registro solo por estudio (permitía «lavar» la marca creando
  otro estudio con umbrales ajustados, o borrando y recreando el estudio);
  identidad por `snapshot_id` (se evade descargando de nuevo); bloquear la creación
  de un segundo estudio del mismo par.
- **Justificación:** S10 exige una marca permanente. Límite declarado: los mismos
  precios subidos como CSV con otro símbolo no se detectan.
- **Fecha:** 2026-10-10
- **Modificada por:** F24 (el corte temporal es la primera ejecución propia de la prueba).

### F4 — `/pairs/analyze` ejecuta el análisis con los backtests de formación y validación
- **Decisión:** `/pairs/analyze` usa `run_pair` sin la prueba (el mismo cálculo que
  `/backtest`), en lugar de una función de análisis sin backtests.
- **Alternativas:** `analyze_config` sin simular.
- **Justificación:** las razones de descarte que solo aparecen al simular
  (`COSTES_SUPERAN_BRUTO`, `SIMULACION_NO_POSIBLE`) deben estar en el panel
  «¿Por qué se descartó?» y en el aviso «solo ilustrativo» (O5a), y así el análisis
  nunca contradice al backtest de la misma configuración. Cuesta unos 0,3 s.
- **Fecha:** 2026-10-10

### F5 — Gráficos del análisis sin el periodo de prueba
- **Decisión:** las series para gráficos de `PairAnalysisOut` (precios, spread, z)
  terminan al final de la validación salvo cuando la ejecución incluye la prueba de
  un estudio; `chart_note` lo explica. Las estimaciones no cambian (solo usan la
  formación).
- **Alternativas:** enviar toda la muestra.
- **Justificación:** no mirar el periodo de prueba antes de congelar la
  configuración (8.1 y sección 17).
- **Fecha:** 2026-10-10

### F6 — Reproducción desde `run_config.json` solo con la caché
- **Decisión:** `/runs/replay` (ZIP idéntico byte a byte) y `/runs/replay/json`
  exigen que todas las series tengan `snapshot_id` (si no, 400
  `RUN_CONFIG_SIN_INSTANTANEAS`), verifican el hash como `load_run_config` (núcleo:
  `parse_run_config`, compatible) y, si `include_test = true`, que el propio
  `config_hash` figure en `test_history` (si no, 400 `PRUEBA_SOLO_EN_ESTUDIO`). Una
  instantánea ausente da 404 `SNAPSHOT_NO_ENCONTRADO`; nunca se descarga.
- **Alternativas:** reproducir cualquier `run_config.json`, descargando lo que falte.
- **Justificación:** reproducir nunca descarga en silencio (D7), y un archivo
  escrito a mano con otros umbrales no puede ejecutar una prueba nueva fuera de un
  estudio: reproducir es volver a ver la misma prueba, no evaluarla de nuevo.
- **Fecha:** 2026-10-10
- **Modificada por:** F26 (la verificación usa el registro persistente, no `test_history`).

### F7 — Cambios parciales de un estudio
- **Decisión:** `PUT /studies/{id}/config` cambia solo los campos enviados de cada
  sección (`strategy`, `costs`, `analysis`) y valida la sección completa
  resultante (errores 422 con la ruta del campo, p. ej. `strategy.entry_z`). Los
  datos del par y las instantáneas no cambian; cambiar `analysis.split` da 400
  `DIVISION_CONGELADA`. Un cambio sin diferencias no se registra.
- **Alternativas:** reemplazar la sección entera (los campos omitidos volverían a su
  valor por defecto).
- **Justificación:** evita reinicios accidentales de umbrales, que contaminarían la
  prueba sin que el usuario lo quisiera.
- **Fecha:** 2026-10-10

### F8 — Comparación de pares en segundo plano
- **Decisión:** `/backtest/compare` (2 a 10 pares) valida todas las configuraciones
  antes de crear el trabajo (`include_test` → 400 con el índice) y responde 202 con
  el `job_id`. Dentro del trabajo, el error de un par queda en su fila y los demás
  continúan; un par bloqueado (p. ej. monedas distintas, ⛔) no es un error, su
  fila dice por qué no se simuló. Las filas conservan el orden de la petición
  (nunca se ordenan por PnL) y sus métricas son de validación.
- **Alternativas:** respuesta síncrona; abortar todo el trabajo con el primer error;
  ordenar por resultado.
- **Justificación:** varios pares pueden tardar (I2), un fallo de un proveedor no
  debe ocultar los demás resultados, y ordenar por PnL retrospectivo invita a
  elegir el par que mejor salió por azar (sección 12).
- **Fecha:** 2026-10-10

### F9 — Exportación de un estudio
- **Decisión:** `GET /studies/{id}/export` incluye el segmento de prueba solo si la
  prueba se ejecutó en ESE estudio (origen `prueba` o `exportacion`), no si solo se
  vio en otro estudio del mismo par. El archivo se llama
  `<base>_estudio_<8 primeros caracteres del id>.zip`. Si la configuración cambió
  después de ver la prueba, exportar vuelve a ejecutar la prueba con la
  configuración nueva y la registra con origen `exportacion` (el estudio ya está
  contaminado y el LEEME lo dice).
- **Alternativas:** exportar siempre la última configuración probada; no incluir la
  prueba en la exportación.
- **Justificación:** la exportación debe reflejar la configuración actual del
  estudio y no ocultar ninguna evaluación de la prueba: cada vez que se calcula,
  queda registrada.
- **Fecha:** 2026-10-10

### F10 — Entradas documentadas como subclases del núcleo
- **Decisión:** las entradas de la API (`RunConfigIn`, `SeriesRefIn`, `PairSpecIn`,
  `AnalysisConfigIn`, `SplitConfigIn`, `StrategyParamsIn`, `CostParamsIn`) son
  subclases de los modelos del núcleo que solo añaden descripciones en español; se
  convierten al `RunConfig` del núcleo (`core_config`) antes de usarlas. Las
  referencias de `/data/validate` y `/correlations` (con fechas obligatorias sin
  `snapshot_id`) son otro modelo, `SeriesQueryIn`.
- **Alternativas:** añadir las descripciones directamente en `run_config.py` y
  `pair_pipeline.py`.
- **Justificación:** no tocar los modelos del núcleo (librería pura de la fase 1);
  el hash de la configuración no cambia. `SeriesQueryIn` evita dos esquemas
  OpenAPI con el mismo nombre (`mrlab__…__SeriesRefIn`), que darían tipos
  TypeScript ilegibles.
- **Fecha:** 2026-10-10

### F11 — Modelos de respuesta que aceptan los objetos del núcleo
- **Decisión:** los modelos `*Out` de `api/openapi_models.py` usan
  `from_attributes=True`: un campo declarado como `SeriesMetaOut` acepta
  directamente un `SeriesMeta` del núcleo.
- **Alternativas:** convertir a mano con `model_validate(obj.model_dump())` en cada
  endpoint.
- **Justificación:** pydantic v2 no acepta una instancia de la clase madre en un
  campo de una subclase; eso provocaba 500 en `/data/load` y `/data/synthetic`.
- **Fecha:** 2026-10-10

### F12 — Límite de tamaño de los archivos subidos en tres capas
- **Decisión:** `/data/csv`, `/runs/replay` y `/runs/replay/json` usan
  `UploadLimitRoute`: (1) la cabecera Content-Length frente al límite más 64 KiB
  para los campos del formulario, antes de leer el cuerpo; (2) sin Content-Length
  (transferencia por bloques), se cuentan los bytes a medida que llegan; (3) el
  archivo se lee en bloques de 64 KiB con el límite exacto
  (`MRLAB_MAX_UPLOAD_MB`). Al superarlo: 413 `ARCHIVO_DEMASIADO_GRANDE` en español.
- **Alternativas:** confiar solo en Content-Length; dejar que Starlette vuelque el
  archivo a disco y comprobarlo después.
- **Justificación:** no recibir ni guardar archivos enormes sin límite; con
  transferencia por bloques, Starlette recibiría el archivo completo.
- **Fecha:** 2026-10-10

### F13 — Metadatos de un activo por ruta y por consulta
- **Decisión:** `GET /assets/{provider}/{symbol}` (forma de ARQUITECTURA §3, con el
  símbolo codificado: `%5EGSPC`) y `GET /assets/metadata?provider=&symbol=`, con la
  misma lógica.
- **Alternativas:** solo una de las dos.
- **Justificación:** la forma con ruta es la documentada; la de consulta evita
  codificar símbolos con `^` o `=` (`^GSPC`, `GC=F`).
- **Fecha:** 2026-10-10

### F14 — Avisos al cargar datos
- **Decisión:** `/data/load` carga SIEMPRE el símbolo pedido y su respuesta trae
  `notices`: si es un índice o futuro, explica que no es ejecutable y SUGIERE el
  proxy (sin aplicarlo); también avisa de datos SINTÉTICOS y de cripto spot.
- **Alternativas:** dejar ese aviso solo a `/assets/metadata`.
- **Justificación:** sección 17 (nunca sustituir un índice en silencio) y la
  pantalla de carga muestra el aviso sin otra petición.
- **Fecha:** 2026-10-10

### F15 — Errores de validación en español
- **Decisión:** todo error de validación de la petición sale como 422
  `PETICION_INVALIDA` con `details.campos = [{campo, motivo, recibido}]` (máximo 8
  en el mensaje, luego «y N problema(s) más»). Los límites se escriben con el
  formato del laboratorio («2.520», «0,5»); cuerpo ausente → «falta el cuerpo de la
  petición…»; cuerpo sin `Content-Type: application/json` → se indica la cabecera;
  `recibido` nunca repite el cuerpo crudo, objetos ni `None`; un 400 por cuerpo
  ilegible explica que no se pudo leer. Los errores HTTP de Starlette (404, 405,
  413…) también salen en español con el mismo formato, y cualquier excepción no
  prevista da 500 `ERROR_INTERNO` sin traza.
- **Alternativas:** los mensajes de pydantic/FastAPI en inglés; textos genéricos.
- **Justificación:** sección 0 (errores claros que digan qué hacer) e I6 (formato
  numérico).
- **Fecha:** 2026-10-10

### F16 — Rutas locales del servidor fuera de las respuestas
- **Decisión:** las rutas absolutas de las carpetas del servidor (caché, estudios,
  subidas, datos y la carpeta del laboratorio) se sustituyen por una etiqueta
  («[caché del servidor]»…) en todo error que llega al cliente: el manejador de
  `LabError`, los errores por símbolo de `/data/load` y los resultados y errores de
  los trabajos (`redact_paths`). Los mensajes del núcleo no cambian (en la línea de
  comandos la ruta es útil).
- **Alternativas:** quitar las rutas de los mensajes del núcleo; dejarlas.
- **Justificación:** no son claves, pero revelan la estructura del servidor; el
  usuario de la API no las necesita para corregir el problema.
- **Fecha:** 2026-10-10

### F17 — Simulación OU: estadísticas con todas las trayectorias, recorte de las devueltas
- **Decisión:** `/ou/simulate` calcula medias, bandas, histograma del tiempo de
  cruce y vida media empírica con las `n_paths` trayectorias (máx. 500, horizonte
  máx. 2.520), pero devuelve solo `paths_returned` (por defecto 50) para dibujar,
  con `n_paths_returned` y una nota. El histograma usa intervalos alineados a días
  (como máximo 40). λ y σ > 0 y valores finitos (si no, 422); X₀ = μ → 400
  `X0_IGUAL_A_MU`.
- **Alternativas:** devolver siempre todas las trayectorias (500 × 2.521 números,
  varios MB); calcular las estadísticas solo con las devueltas.
- **Justificación:** la respuesta se mantiene ligera para la interfaz sin cambiar
  ninguna estadística.
- **Fecha:** 2026-10-10

### F18 — Documentación de `/docs` completa y en español
- **Decisión:** cada endpoint declara `summary`, `description` y
  `response_description` en español y solo los errores que puede devolver, todos
  con el modelo `ErrorResponse`; todo endpoint con parámetros declara su 422 propio
  (así FastAPI no añade su «Validation Error» ni el esquema `HTTPValidationError`).
  Los modelos del núcleo que aparecen en las respuestas (`Metrics`, `Trade`,
  `EGResult`…) reciben sus descripciones al generar el esquema
  (`api/openapi_docs.py`: copia las de su versión `…In`/`…Out` y añade las de
  `CORE_FIELDS`, `METRIC_HELP` y las enumeraciones), y los formularios multipart
  pasan a llamarse `CSVUploadForm`, `ReplayForm` y `ReplayJsonForm` (en lugar de
  `Body_<operación>`). Una prueba recorre el esquema: resumen propio en cada ruta,
  descripción en cada modelo y cada campo, ningún texto por defecto de FastAPI y
  ningún valor de enumeración o ejemplo en inglés.
- **Alternativas:** añadir `Field(description=…)` en los modelos del núcleo; dejar
  los esquemas del núcleo sin descripciones.
- **Justificación:** `/docs` es parte del entregable de la fase 2, y el núcleo
  (librería pura de la fase 1) no cambia. Swagger UI y ReDoc cargan sus estilos de
  un CDN (FastAPI no los incluye): sin internet el esquema sigue disponible en
  `/openapi.json` y en `backend/openapi.json`.
- **Fecha:** 2026-10-10

### F19 — Esquema OpenAPI versionado
- **Decisión:** `backend/scripts/export_openapi.py` (o `make openapi`) escribe
  `backend/openapi.json` (UTF-8 sin escapar, sangría de 2, LF); `--check` termina
  con código 1 si no está al día. Una prueba compara el archivo versionado con el
  esquema generado y comprueba que no depende de la configuración local.
- **Alternativas:** generar los tipos TypeScript contra la API en ejecución.
- **Justificación:** la fase 3 genera los tipos con `openapi-typescript` desde un
  archivo estable y revisable en cada cambio, sin arrancar el backend.
- **Fecha:** 2026-10-10

### F20 — Arranque sin efectos y proveedores con la configuración de la app
- **Decisión:** importar `mrlab.api.main` construye la aplicación sin usar la red ni
  crear carpetas: la caché, los estudios y las subidas se crean en el primer uso
  (una prueba lo verifica en un proceso aparte, con la red bloqueada).
  `build_state` construye el registro de proveedores con la configuración de la
  app (`ProviderRegistry.from_toml(..., settings=settings)`), y `CSVProvider`
  define `defaults_from_settings` (carpeta de subidas), como ya hacía
  `YahooProvider` (I7).
- **Alternativas:** crear las carpetas al arrancar; que los proveedores lean
  siempre la configuración del entorno.
- **Justificación:** importar la app (pruebas, exportación del esquema, `uvicorn`
  con `--reload`) no debe dejar carpetas en el directorio de trabajo; y con
  `create_app(settings)` los CSV se guardaban en la carpeta del entorno, no en la de
  esa configuración.
- **Fecha:** 2026-10-10

### F21 — Imagen Docker del backend
- **Decisión:** `backend/Dockerfile` sobre `python:3.12-slim` (I1) instala
  `requirements.lock` y luego el paquete con `pip install --no-deps .` (no editable;
  ver F23) y fija por variables de entorno
  las rutas del contenedor (`MRLAB_DATA_DIR=/app/data`, caché, estudios, subidas y
  `MRLAB_PROVIDERS_FILE=/app/providers.toml`, porque instalado fuera del repositorio
  `BACKEND_ROOT` apunta a `site-packages`). Usuario sin privilegios con uid/gid
  configurables (`MRLAB_UID`/`MRLAB_GID`, por defecto 1000) para poder escribir en
  el volumen `./data → /app/data`; `GIT_COMMIT` como `ARG`/`ENV` (`make docker-up`
  lo calcula); `HEALTHCHECK` a `/api/health` con Python (la imagen slim no trae
  curl; sin proxy). `docker-compose.yml` publica el puerto en `127.0.0.1` por
  defecto (`MRLAB_BIND`), lee `.env` si existe y deja comentado el servicio
  `frontend` de la fase 3.
- **Alternativas:** instalación editable con el repositorio montado; ejecutar como
  root; publicar el puerto en todas las interfaces.
- **Justificación:** imagen reproducible y mínima; la API no tiene autenticación,
  así que por defecto solo es accesible desde el propio equipo.
- **Fecha:** 2026-10-10

### F22 — Cancelación de trabajos sin carrera
- **Decisión:** `JobManager.cancel` comprueba el estado del trabajo DENTRO del lock
  antes de cancelarlo o marcar `cancel_requested`.
- **Alternativas:** comprobarlo antes de tomar el lock (versión anterior).
- **Justificación:** si el trabajo terminaba entre la comprobación y el lock, se
  marcaba `cancel_requested` sobre un trabajo ya completado y el DELETE respondía
  200 en lugar de 409 `TRABAJO_YA_TERMINADO`.
- **Fecha:** 2026-10-10

### F23 — Versiones de las dependencias fijadas
- **Decisión:** todas las dependencias del backend se instalan desde
  `backend/requirements.lock` (backend y API) y `backend/requirements-dev.lock`
  (además, pruebas y lint), generados con `pip freeze` en un entorno limpio. `make install`
  y la imagen Docker instalan primero esos archivos y luego el paquete con `--no-deps`.
  `uvloop` lleva un marcador de plataforma porque no existe en Windows.
  `pyproject.toml` conserva rangos mínimos para quien use el paquete como librería.
- **Alternativas:** solo rangos en `pyproject.toml`; pip-tools o uv con hashes.
- **Justificación:** al reconstruir el entorno, una versión nueva de FastAPI cambió el
  esquema OpenAPI versionado, y la prueba que lo vigila falló sin ningún cambio en el
  código. Lo mismo puede pasar con numpy, pandas o statsmodels en los resultados numéricos y
  en los bytes de la exportación, que la sección 15 exige idénticos. `pip freeze` no añade
  herramientas nuevas; pip-tools o uv pueden adoptarse después sin cambiar el formato.
- **Fecha:** 2026-12-05

## Revisión adversarial de la fase 2

### F24 — La prueba de un par y periodo se evalúa una sola vez (modifica F3)
- **Decisión:** al ejecutar la prueba en un estudio se importan las ejecuciones de la
  prueba de otros estudios del mismo par con periodo de prueba solapado ocurridas
  ANTES de la primera ejecución propia de ese estudio (o de ahora, si aún no la
  tiene), aunque su configuración se hubiera fijado antes. Si alguna usó otra
  configuración, el estudio queda contaminado, con el motivo «la prueba de un par y
  periodo se evalúa una sola vez». Las ejecuciones ajenas posteriores a la primera
  propia no lo afectan: su evaluación fue la primera.
- **Alternativas:** el corte de F3 (ejecuciones anteriores a fijar la configuración):
  permitía pre-registrar N estudios con umbrales distintos, ver la prueba N veces y
  quedarse con el mejor, todos «no contaminados»; prohibir un segundo estudio del
  mismo par.
- **Justificación:** 8.1 («prueba una vez con configuración congelada») y sección 17
  (no optimizar umbrales sobre la prueba): elegir entre N configuraciones evaluadas
  en el mismo periodo de prueba es optimizar sobre la prueba aunque cada una se
  fijara antes.
- **Fecha:** 2026-12-05

### F25 — Periodo de prueba reservado mientras el estudio no ejecuta su prueba
- **Decisión:** ninguna ejecución SIN la prueba (`/pairs/analyze`, `/backtest`,
  `/export`, filas de `/backtest/compare`, `/runs/replay` sin prueba, y la formación
  y la validación de otro estudio) puede mostrar o simular fechas del periodo de
  prueba de un estudio del mismo par (mismo criterio que F3) cuya prueba aún no se
  ejecutó: 400 `PERIODO_DE_PRUEBA_RESERVADO`, con el estudio, sus fechas y cómo
  seguir (rango que termine antes, ejecutar la prueba o eliminar el estudio). El rango
  «mostrado» va desde la primera fecha alineada hasta el final de la validación (o
  hasta el final de los datos si la división no tiene prueba). Tras ejecutar la
  prueba, el periodo deja de estar reservado: los estudios nuevos con otros umbrales
  quedan contaminados por F3/F24.
- **Alternativas:** registrar esas ejecuciones como «vistas» de la prueba del estudio
  (contaminaría estudios sin avisar antes); exigir que `frozen_split` coincida con la
  división calculada (no impide ver la prueba eligiendo fechas y fracciones); no
  hacer nada (con `frozen_split` o `analysis.split` manipulados se veía la prueba como
  «validación» tantas veces como se quisiera y el estudio seguía limpio).
- **Justificación:** S10 y 8.1. Límites declarados: lo que se vio antes de crear el
  estudio (o tras eliminar un estudio sin prueba, que se borra del todo) no se puede
  detectar; los precios crudos (`/data/series`, `/correlations`) no se restringen,
  porque son datos públicos: la regla protege el análisis y la simulación.
- **Fecha:** 2026-12-05

### F26 — Reproducir la prueba exige el registro persistente (modifica F6)
- **Decisión:** `/runs/replay` y `/runs/replay/json` con `include_test = true` solo
  reproducen si algún estudio (también eliminado) del mismo par registra una
  ejecución REAL de la prueba (origen `prueba` o `exportacion`) con ese mismo hash
  (`StudyStore.replay_test`). El `test_history` del archivo se sustituye por el
  historial del estudio, y la marca y su nota salen del registro; nada nuevo se
  registra. El ZIP se llama como el del estudio y es idéntico al de
  `GET /studies/{id}/export` con la misma configuración.
- **Alternativas:** confiar en el `test_history` del archivo (F6): está fuera del hash
  y lo escribe el usuario, así que bastaba con añadir el hash propio para ejecutar una
  prueba nueva fuera de un estudio, o recortarlo para «lavar» una marca; firmar el
  archivo (añade claves y no cubre los archivos ya exportados).
- **Justificación:** S10/F2 (el registro persistente es la autoridad) y sección 14
  (misma configuración + misma caché = mismo ZIP).
- **Fecha:** 2026-12-05

### F27 — Exportar un estudio cuya configuración actual bloquea la estrategia
- **Decisión:** si la prueba ya se ejecutó en el estudio pero la configuración actual
  bloquea la estrategia (p. ej. `min_train_obs` mayor tras ver la prueba), la
  exportación se genera sin el segmento de prueba y la nota del LEEME dice por qué y
  conserva la marca del registro. `POST /studies/{id}/test` en ese caso responde 422
  `PRUEBA_NO_SIMULABLE` con un mensaje que reconoce las ejecuciones registradas.
- **Alternativas:** responder 422 en la exportación (la marca dejaba de «viajar en las
  exportaciones», S10); exportar la última configuración probada (ocultaría la actual).
- **Justificación:** S10 y F9; el mensaje anterior («el estudio no registra ninguna
  ejecución… amplía el rango de fechas») contradecía el registro.
- **Fecha:** 2026-12-05

### F28 — Python 3.12 como versión mínima (modifica la sección «Backend» de la especificación)
- **Decisión:** `requires-python = ">=3.12"`, ruff con `target-version = "py312"`, el
  README pide 3.12 o superior y `make install` lo comprueba con un mensaje en español.
- **Alternativas:** locks distintos por versión de Python (rompe F23: los resultados
  numéricos dependerían de la versión); fijar numpy/scipy compatibles con 3.11.
- **Justificación:** las versiones fijadas (numpy 2.5.5, scipy 1.18.1) exigen 3.12; con
  3.11 la instalación documentada fallaba. La imagen Docker ya usaba 3.12 (I1).
- **Fecha:** 2026-12-05

### F29 — Origen de las peticiones que cambian datos y preflight en español
- **Decisión:** `OriginGuardMiddleware` responde 403 `ORIGEN_NO_PERMITIDO` a las
  peticiones POST, PUT, PATCH o DELETE con cabecera `Origin` que no es la propia API
  ni uno de `MRLAB_CORS_ORIGINS`. Sin `Origin` (curl, Python, PowerShell) se aceptan.
  El preflight CORS rechazado responde con el formato de error de la API (400
  `ORIGEN_NO_PERMITIDO` o `PREFLIGHT_RECHAZADO`).
- **Alternativas:** una cabecera propia obligatoria (rompe `curl` y los formularios de
  `/docs`); autenticación (fuera del alcance: herramienta local, F21).
- **Justificación:** CORS solo impide LEER la respuesta; un formulario multipart de
  otra página llegaba a `/data/csv` sin preflight y reemplazaba un CSV del usuario.
  Publicar en 127.0.0.1 no protege de eso. F15 exige errores en español.
- **Fecha:** 2026-12-05

### F30 — Límites de las entradas JSON
- **Decisión:** `BodyLimitMiddleware` limita a 1 MB el cuerpo de toda ruta que no sea
  de subida de archivos (413 `CUERPO_DEMASIADO_GRANDE`). Las entradas `…In` limitan
  `test_history` (1.000 hashes de 64 caracteres), `series` (4), `seeds` (20),
  proveedor, símbolo y `snapshot_id`; rechazan NaN e infinitos
  (`allow_inf_nan=False`, también en los cambios de un estudio); y `SeriesRefIn`
  valida `start`/`end` (AAAA-MM-DD real, orden, obligatorias sin `snapshot_id`) con 422
  `PETICION_INVALIDA` y el campo exacto, declarándolas `format: date` en el esquema.
  Los modelos del núcleo y el hash no cambian.
- **Alternativas:** validar en el núcleo (cambiaría su comportamiento en la línea de
  comandos); dejar que el runner falle con 400 sin campo.
- **Justificación:** un `POST /studies` de 13,6 MB dejaba un estudio de 40 MB que se
  copiaba a cada estudio nuevo del mismo par; `1e999` pasaba `gt=0` y fallaba al
  calcular el hash con texto en inglés; F15 pide 422 con el campo.
- **Fecha:** 2026-12-05

### F31 — JSON con `charset=utf-8`
- **Decisión:** todas las respuestas JSON llevan `Content-Type: application/json;
  charset=utf-8`: los errores con `UTF8JSONResponse` y el resto con
  `JSONCharsetMiddleware`, que solo reescribe la cabecera. El `media_type` sigue siendo
  `application/json`, así que el esquema OpenAPI no cambia. No se usa
  `default_response_class`: con una clase propia FastAPI deja de serializar con
  pydantic (que escribe NaN/±inf como `null`) y un `-inf` (estadístico de
  Engle–Granger de un par colineal) daba 500 (regresión detectada en la verificación
  final; prueba `test_non_finite_values_are_null_not_500`).
- **Alternativas:** solo documentar el problema de Windows PowerShell 5.1.
- **Justificación:** sin `charset`, PowerShell 5.1 decodifica como ISO-8859-1 y los
  mensajes en español salen con tildes rotas.
- **Fecha:** 2026-12-05

### F32 — Fin futuro y cobertura de la caché
- **Decisión:** una descarga de un proveedor en línea guarda como `requested_end` el
  mínimo entre el fin pedido y el día de la descarga (`retrieved_at`), y la búsqueda en
  caché trata un fin futuro como «hoy». Los CSV (que se releen siempre) no se recortan:
  su `retrieved_at` es la fecha del archivo y no debe cambiar la instantánea.
  `/data/load` avisa cuando el fin es posterior a hoy. El día de la descarga solo
  cuenta como cubierto si los datos ya traen su barra: si no (descarga antes del
  cierre), la instantánea cubre hasta el día anterior y una carga posterior con ese fin
  vuelve a descargar.
- **Alternativas:** rechazar con 422 un fin futuro (muchos alumnos piden «hasta 2030»
  para decir «hasta hoy»); recortar solo en la API.
- **Justificación:** una instantánea pedida hasta 2030 «cubría» para siempre fechas
  que no existían al descargarla y servía datos viejos sin aviso.
- **Fecha:** 2026-12-05

### F33 — Fallo rápido sin conexión en operaciones con varias series
- **Decisión:** `/data/load` y el trabajo de `/backtest/compare` usan
  `FailFastDataService`: tras un `ERROR_RED` o `LIMITE_PETICIONES` de un proveedor,
  las demás descargas de ese proveedor en la misma operación fallan de inmediato con
  el mismo error (`no_intentado: true`); lo que está en caché se carga igual.
- **Alternativas:** cortar todo al primer error (perdería lo que está en caché);
  reducir los reintentos (empeora los cortes transitorios).
- **Justificación:** sin red, 30 símbolos tardaban unos 9 minutos (18,6 s por símbolo)
  y ante un límite de peticiones se seguía insistiendo.
- **Fecha:** 2026-12-05

### F34 — Tamaño de la respuesta de `/ou/simulate` (complementa F17)
- **Decisión:** `paths_returned` admite como máximo 100 trayectorias (las estadísticas
  siguen usando hasta 500) y la API comprime con gzip las respuestas de más de 1 KB si
  el cliente lo acepta.
- **Alternativas:** submuestrear la malla temporal o redondear los valores (cambiaría
  las trayectorias devueltas respecto del núcleo).
- **Justificación:** con 500 trayectorias y el horizonte máximo la respuesta pesaba
  26,6 MB sin comprimir, contra el objetivo de F17.
- **Fecha:** 2026-12-05

### F35 — Carpetas de datos sin permisos
- **Decisión:** `/api/health` comprueba, sin crear nada (F20), que la caché, los
  estudios y las subidas se pueden escribir; si no, `status = "degradado"` con
  `problems` en español, y el `HEALTHCHECK` de la imagen exige `status == "ok"`. Un
  `PermissionError` (o `EROFS`) al escribir responde 503
  `CARPETA_DATOS_SIN_PERMISOS` (también en los trabajos), con la carpeta etiquetada
  (F16) y qué hacer con `MRLAB_UID`/`MRLAB_GID`.
- **Alternativas:** 500 genérico (antes); comprobar al arrancar (F20 lo impide).
- **Justificación:** con `./data` de otro usuario, el contenedor quedaba «healthy» y
  toda escritura daba 500 sin pista de la causa.
- **Fecha:** 2026-12-05

### F36 — Usuario de la imagen con ids ya existentes (complementa F21)
- **Decisión:** el Dockerfile reutiliza el grupo si `MRLAB_GID` ya existe en la imagen
  base, crea el usuario con `--non-unique`, cambia el dueño de `/app/data` por uid:gid
  y rechaza `0` con un mensaje en español.
- **Alternativas:** documentar qué ids no se pueden usar.
- **Justificación:** gid 100 («users»), 20 («staff» en macOS) o 0 rompían la
  construcción con un error en inglés.
- **Fecha:** 2026-12-05

### F37 — Configuración: carpetas derivadas, nivel de registro y validación
- **Decisión:** si solo se define `MRLAB_DATA_DIR`, la caché, los estudios y las
  subidas son sus subcarpetas; `MRLAB_LOG_LEVEL` fija el nivel de `mrlab.*` (con un
  manejador de consola si no hay otro); `job_workers` ∈ [1, 32], `max_upload_mb` > 0 y
  `log_level` ∈ {DEBUG, INFO, WARNING, ERROR, CRITICAL}; un valor no válido da
  `ConfigError` `CONFIGURACION_INVALIDA` con el nombre de la variable.
- **Alternativas:** retirar las variables sin efecto.
- **Justificación:** dos variables de `.env.example` no tenían efecto y
  `MRLAB_JOB_WORKERS=0` impedía arrancar con una traza en inglés.
- **Fecha:** 2026-12-05

### F38 — Detener el servidor con trabajos en curso
- **Decisión:** `JobManager.shutdown()` marca `cancel_requested` en los trabajos en curso
  (se detienen en su siguiente punto de control) y lo registra, en lugar de esperar a
  que terminen.
- **Alternativas:** esperar (antes; 29 s observados); abandonar los hilos.
- **Justificación:** Ctrl+C, la recarga de `make dev` y `docker stop` quedaban
  bloqueados sin explicación.
- **Fecha:** 2026-12-05

### F39 — División congelada verificada (`DIVISION_INCOHERENTE`)
- **Decisión:** `analyze_pair` verifica un `frozen_split` recibido (`check_frozen_split`):
  orden cronológico formación < validación < prueba sin solapamientos, segmentos
  vacíos con fechas nulas y `n_*` iguales a las fechas alineadas de cada tramo. Si no,
  400 `DIVISION_INCOHERENTE`. Una división coherente distinta de la calculada se
  acepta (equivale a elegir fechas y fracciones; F25 protege el periodo de prueba).
- **Alternativas:** recalcular siempre la división (rompe la reproducción cuando se
  añaden datos después del corte); exigir igualdad con `compute_split`.
- **Justificación:** se aceptaba una «prueba» igual a la formación (el estudio la
  certificaba como limpia) y `n_test = 0` con fechas de prueba mostraba los gráficos
  completos.
- **Fecha:** 2026-12-05

### F40 — Resubir un CSV sin dejar el símbolo sin archivo
- **Decisión:** `CSVProvider.register` publica la versión nueva sobre la ruta anterior
  (`os.replace`) y solo después borra los archivos viejos con otra ruta; una lectura
  que encuentra el archivo cambiado vuelve a buscarlo una vez (409 `CSV_EN_CAMBIO` si
  sigue sin poder).
- **Alternativas:** tomar el lock de subidas también al leer (serializa todas las
  lecturas de CSV).
- **Justificación:** borrar antes de escribir producía 500 `FileNotFoundError` o un
  404 «Disponibles: ninguno» con lecturas simultáneas.
- **Fecha:** 2026-12-05

### F41 — Resultado tipado de los trabajos y marca SINTÉTICO en estudios y trabajos
- **Decisión:** `JobOut.result` se declara `CompareResult | objeto` (unión evaluada en
  orden) y `error` como `ErrorBody`, así que `CompareResult` y `CompareItem` están en
  el esquema; `Job` y `JobSummary` llevan `synthetic`. `StudyOut` y `StudyTestOut`
  heredan `disclaimer` y `synthetic` y llevan `data_origin`, también el listado de
  estudios.
- **Alternativas:** un endpoint propio para el resultado de la comparación; unión
  discriminada por `kind` (hoy solo hay un tipo de trabajo).
- **Justificación:** F19 (la fase 3 genera sus tipos del esquema) y D5/secciones 2.1 y
  17 (los datos SINTÉTICOS se etiquetan en toda la interfaz).
- **Fecha:** 2026-12-05
- **Modificada por:** H12 (fase 4): con tres tipos de trabajo, `JobOut.result` pasa a ser
  la unión discriminada por `kind` que esta entrada dejaba para más adelante.

### F42 — Otras correcciones de la revisión adversarial
- **Decisión:** `BacktestOut.analysis_warnings` y `CompareItem.warnings` llevan los
  avisos del análisis (riesgo de base con proxy, D1 y A2); `/correlations` devuelve la
  matriz por pares aunque no haya fechas comunes a TODAS las series (base 100 vacía
  con aviso; 422 solo si el par elegido no tiene fechas comunes); ADF y KPSS
  convierten los fallos numéricos de magnitudes extremas en `DataError`
  `CALCULO_NUMERICO_NO_POSIBLE` (el análisis responde 200 con la causa); el inicio de
  un par SINTÉTICO va de 1900-01-01 a 2100-12-31; `run_config.json` se lee con o sin
  BOM y sus errores de lectura, los de `csv` y los valores no finitos se explican en
  español sin copiar el texto de Python (`details.motivo`, `details.campos`,
  `error_tipo`); el Makefile calcula `GIT_COMMIT` con `-dirty`, y `.env.example` aclara
  que `GIT_COMMIT` solo lo usa `docker compose` (la precedencia de A5 se mantiene).
- **Alternativas:** limitar el rango de precios de los CSV (excluiría criptos y
  monedas legítimas); dar preferencia a git sobre `GIT_COMMIT` (rompe la
  reproducibilidad de las pruebas y de la demo, que fijan la versión con la variable).
- **Justificación:** contrato de la API (4xx en español en lugar de 500; F15) y
  secciones 14, 15 y 17.
- **Fecha:** 2026-12-05

### F43 — Nombres de host permitidos (DNS rebinding; complementa F29)
- **Decisión:** `TrustedHostGuard` (el middleware más externo) responde 400
  `HOST_NO_PERMITIDO` en español si la cabecera `Host` no es uno de
  `MRLAB_ALLOWED_HOSTS` (por defecto `localhost,127.0.0.1,::1`; `*` desactiva la
  comprobación). Quien publique la API en la red local añade la IP o el nombre del
  equipo. Las pruebas añaden `testserver`, el nombre que usa el cliente de pruebas.
- **Alternativas:** comprobar solo el `Origin` de las peticiones que cambian datos (con
  DNS rebinding `Origin` y `Host` son los del atacante y coinciden); autenticación
  (fuera del alcance, F21).
- **Justificación:** una página cuyo dominio resuelve a 127.0.0.1 es «mismo origen»
  para el navegador: pasaba `OriginGuardMiddleware` y podía subir CSV, crear o borrar
  estudios y leer las respuestas.
- **Fecha:** 2026-12-05

### F44 — La prueba de un estudio nuevo no puede estar ya mostrada (complementa F25)
- **Decisión:** al crear un estudio, si su periodo de prueba se solapa con la
  formación o la validación de otro estudio del mismo par (también eliminado), 400
  `PRUEBA_YA_MOSTRADA` con el estudio y las fechas. Un estudio antiguo que ya estuviera
  en esa situación no reserva su periodo de prueba (F25): no bloquea la prueba, la
  exportación ni el `/backtest` del estudio anterior.
- **Alternativas:** crear el estudio contaminado desde el inicio (la contaminación
  describe ejecuciones de la prueba, no fechas ya vistas); no hacer nada (un estudio
  creado después bloqueaba al anterior hasta ejecutar su propia prueba).
- **Justificación:** esas fechas ya se mostraron al crear y analizar el otro estudio:
  la prueba no sería fuera de muestra (8.1) y reservarla no protegía nada.
- **Fecha:** 2026-12-05

### F45 — Contrato de errores completo en `/docs` y texto técnico fuera de la respuesta
- **Decisión:** las operaciones que ejecutan un par (`/pairs/analyze`, `/backtest`,
  `/backtest/compare`, `/export`, crear, probar y exportar un estudio) describen en su
  400 los códigos `PERIODO_DE_PRUEBA_RESERVADO`, `PRUEBA_YA_MOSTRADA`,
  `DIVISION_INCOHERENTE` y `PRUEBA_SOLO_EN_ESTUDIO`; toda operación que cambia datos
  documenta el 403 `ORIGEN_NO_PERMITIDO`, y las de cuerpo JSON el 413
  `CUERPO_DEMASIADO_GRANDE` (`openapi_docs._add_http_layer_errors`). Los errores de
  Yahoo Finance ya no copian el texto de la excepción (curl, yfinance: en inglés) en
  `details`: queda `error_tipo` y el texto va al registro del servidor con nivel DEBUG.
- **Alternativas:** documentar solo en el README (la fase 3 genera tipos y textos desde
  `openapi.json`).
- **Justificación:** F15 (errores en español) y F19 (contrato completo para la fase 3).
- **Fecha:** 2026-12-05

## Fase 3: informe HTML y documentación sin internet

### G1 — Informe HTML con figuras JSON propias y plotly.js del paquete (precisa I3)
- **Decisión:** `reporting/html_report.py` arma cada gráfico como un diccionario JSON
  propio (no usa `plotly.graph_objects` ni `plotly.io.to_html`), los serializa juntos en
  un `<script type="application/json" id="datos-graficos">` (claves ordenadas, floats con
  `.12g`, NaN → null, «<», «>», «&», U+2028 y U+2029 escapados) y embebe una sola vez el
  `plotly.min.js` del paquete Python `plotly` (leído con `importlib.resources`; plotly.js
  4.1.1 con `plotly==7.2.0`). CSS en línea, sin fuentes ni imágenes externas, ids de
  gráficos fijos (`grafico-precios`, `grafico-spread`…) y una CSP en `<meta>`
  (`default-src 'none'`, `connect-src 'none'`, solo scripts y estilos en línea, imágenes
  `data:`/`blob:`). plotly.js contiene cadenas con URL que el informe nunca usa: espacios
  de nombres SVG (w3.org), teselas y estilos de mapas (cartocdn, openstreetmap, arcgis,
  icgc, openmaptiles, maplibre, jsdelivr), `cdn.plot.ly` (topojson), `cloud.plotly.com`
  («editar en Chart Studio», desactivado con `showSendToCloud: false`) y enlaces de
  licencias; los gráficos son cartesianos y la CSP bloquea cualquier petición. Fuera de
  plotly.js el informe no contiene ninguna URL (lo comprueba una prueba).
- **Alternativas:** `fig.to_html(include_plotlyjs=True)` (ids aleatorios en cada llamada,
  JSON y floats con el formato de cada versión de plotly, validación lenta de cada
  figura); plotly.js desde un CDN (no funciona sin internet); generar el informe en el
  navegador (no reproducible ni comprobable con pruebas).
- **Justificación:** bytes deterministas (I4) y funcionamiento sin red (criterio de la
  fase 3), con control total del escape de los textos que vienen de los datos.
- **Fecha:** 2026-12-05

### G2 — El informe va dentro de la exportación
- **Decisión:** `informe.html` (con prefijo `SINTETICO_` si hay datos sintéticos) es un
  archivo más de `export_files`/`export_zip_bytes`, entre `pruebas_estadisticas.csv` y
  `run_config.json`, y el `LEEME.txt` lo describe. Llega así a `/api/export`,
  `/api/studies/{id}/export`, `/api/runs/replay` y a la demo (`export_run`). Los ZIP
  siguen siendo idénticos byte a byte (la reproducción del ZIP de un estudio da el mismo
  ZIP). El ZIP crece unos 1,5 MB (plotly.js comprimido).
- **Alternativas:** informe solo por una ruta aparte; nombre con los símbolos del par.
- **Justificación:** el ZIP queda autoexplicativo y se abre sin instalar nada; el nombre
  fijo sigue la convención del resto de archivos (el par ya da nombre al ZIP y a la
  carpeta).
- **Fecha:** 2026-12-05

### G3 — Rutas del informe: `POST /api/report` y `GET /api/studies/{id}/report`
- **Decisión:** `POST /api/report {config}` devuelve el mismo `informe.html` que el ZIP de
  `/api/export` (mismos bytes) como `text/html; charset=utf-8` con
  `Content-Disposition: inline; filename="[SINTETICO_]informe.html"`, la misma CSP como
  cabecera y `X-Content-Type-Options: nosniff`. Aplica las reglas de `/export`:
  `include_test` → 400 `PRUEBA_SOLO_EN_ESTUDIO` y periodo de prueba reservado → 400
  (F25). `GET /api/studies/{id}/report` devuelve el informe del ZIP del estudio: con la
  prueba solo si ya se ejecutó en él (si hay que volver a calcularla con una
  configuración nueva, queda registrada como «exportacion», igual que al exportar).
- **Alternativas:** `attachment` (fuerza la descarga); devolver el HTML dentro de un JSON;
  un nombre propio para el informe del estudio.
- **Justificación:** `inline` permite abrirlo en una pestaña y «Guardar como» propone el
  nombre que tiene dentro del ZIP; reutilizar el mismo código garantiza el mismo
  contenido por cualquier vía.
- **Fecha:** 2026-12-05

### G4 — Swagger UI servido desde el paquete (modifica F18)
- **Decisión:** `/docs` es una página propia en español (`api/docs_ui.py`) que carga
  Swagger UI desde `/static/swagger-ui/`: archivos de `swagger-ui-dist` 5.35.1 (bundle de
  JavaScript, hoja de estilos, icono, `LICENSE`, `NOTICE` y las licencias de las
  librerías del bundle) copiados por `backend/scripts/vendor_swagger_ui.py`, que fija la
  versión y verifica el SHA-256 del paquete publicado y de cada archivo (`--check`
  verifica sin red; `--tarball` usa un .tgz local). Se declaran como datos del paquete
  (`[tool.setuptools.package-data]`), así que están también en una instalación no
  editable y en la imagen Docker (`pip install --no-deps .`). La página usa
  `validatorUrl: null` (sin el validador en línea) y se sirve con una CSP que solo
  permite el propio servidor.
- **Alternativas:** el CDN que usa FastAPI por defecto (no funciona sin internet); un
  paquete de PyPI con Swagger UI (otra versión y otra dependencia que fijar); servirlo
  desde el frontend (la API debe documentarse sola); copiar los archivos a mano sin
  verificarlos.
- **Justificación:** criterio de la fase 3 («sin internet»); copia reproducible y
  auditable (unos 1,9 MB).
- **Fecha:** 2026-12-05

### G5 — `/redoc` redirige a `/docs`
- **Decisión:** la aplicación se crea con `redoc_url=None` y `/redoc` responde 307 a
  `/docs`.
- **Alternativas:** copiar también `redoc.standalone.js` (otro bundle de ~1 MB que
  mantener y que por defecto pide fuentes de Google); responder 404.
- **Justificación:** una sola documentación interactiva basta y la redirección no rompe
  los enlaces antiguos.
- **Fecha:** 2026-12-05

### G6 — `plotly` pasa a ser dependencia principal
- **Decisión:** `plotly>=5.20` sale del extra `api` y pasa a `[project.dependencies]`;
  `requirements.lock` ya fija `plotly==7.2.0`.
- **Alternativas:** importarlo de forma opcional y omitir el informe si falta.
- **Justificación:** `mrlab.reporting.export` (núcleo, sin la API) genera el informe, y
  una exportación que cambia según el entorno rompería I4.
- **Fecha:** 2026-12-05

### G7 — Contenido y formato del informe
- **Decisión:** números con formato español y agrupación forzada (10.000 · 4.214 ·
  0,05) y fechas ISO; en los gráficos, `separators = ",."`, `separatethousands` y
  `exponentformat = "none"` (10.500, nunca «10.5k»). Los gráficos con fechas terminan al
  final de la validación salvo que el resultado incluya la prueba (F5), y una nota lo
  explica. Con OU no válido no se muestran λ, μ, σ, σ_eq ni la vida media, ni bandas, ni
  el z-score, ni la curva de capital (la estrategia está bloqueada): solo el aviso, b y la
  ADF. Cada segmento con menos de 10 operaciones lleva el aviso «muestra insuficiente»;
  la convención de Sharpe va junto a cada número; μ se describe siempre como
  «referencia estadística del modelo». Con datos sintéticos, «SINTÉTICO» aparece en el
  título, en una banda fija, en cada gráfico (título y marca de agua) y en el nombre del
  archivo. Las tablas anchas se desplazan dentro de su caja (la página no se ensancha).
- **Alternativas:** abreviaturas SI de plotly; mostrar toda la muestra en los gráficos.
- **Justificación:** reglas de presentación del proyecto (sección 17 de la
  especificación, I6) y lectura en pantallas pequeñas.
- **Fecha:** 2026-12-05

## Fase 3: base de la interfaz web

Decisiones de la interfaz React + TypeScript (`frontend/`): la base (proyecto, estado,
cliente, componentes, formato y gráficos) y, en las secciones siguientes, cada grupo de
pestañas. Las que la integración cambió lo indican en el título.

### G8 — Componente Grafico propio sobre plotly.js-dist-min
- **Decisión:** Grafico.tsx llama directamente a Plotly.react, purge y ResizeObserver.
  Plotly se carga con un import dinámico cacheado (cargarPlotly), y Grafico aplica
  siempre el locale es, separators ',.', displaylogo:false y el layout base. Ver también
  G84 (`datarevision` en cada redibujado).
- **Alternativas:** react-plotly.js; importar plotly de forma estática en el bundle
  principal.
- **Justificación:** react-plotly.js necesita plotly.js completo como peer y no controla
  el locale ni los separadores. El import dinámico saca los 6,4 MB de Plotly del bundle
  inicial (265 kB) y sigue funcionando sin internet porque va empaquetado.
- **Fecha:** 2026-12-05

### G9 — TypeScript 5.9.3 y Tailwind v4 con tokens en @theme
- **Decisión:** TS 5.9.3 estricto con noUncheckedIndexedAccess. Tailwind 4.3.5 con el
  plugin de Vite. Colores, superficies y estados se definen como tokens en src/index.css
  (@theme) y la paleta de las series está en lib/plotly (COLORES).
- **Alternativas:** TS 6.x; Tailwind 3 con tailwind.config.js; CSS modules.
- **Justificación:** typescript-eslint 8 admite oficialmente TS 5.9. Con los tokens, las
  4 pestañas comparten aspecto sin tocar archivos comunes.
- **Fecha:** 2026-12-05

### G10 — Generación de tipos con openapi-typescript (defaultNonNullable:false, rootTypes)
- **Decisión:** scripts/tipos-api.mjs genera src/api/schema.d.ts desde
  ../backend/openapi.json. defaultNonNullable:false deja opcionales los campos con valor
  por defecto en las peticiones, y rootTypes exporta alias (Schemas). check:types falla
  si el archivo está desfasado.
- **Alternativas:** Tipos escritos a mano; orval o openapi-generator; generar en cada
  build.
- **Justificación:** Los tipos siguen exactamente al backend y check:types detecta el
  desfase en CI. El script no necesita el backend en marcha y en Docker funciona sin
  ../backend.
- **Fecha:** 2026-12-05

### G11 — Formato numérico es-ES con agrupación forzada
- **Decisión:** lib/format formatea con Intl en-US e intercambia los separadores para
  obtener 1.234,56 incluso con 4 cifras. Las fechas en tablas van en ISO (AAAA-MM-DD).
  parseNumero acepta coma o punto: «1.500» se lee como 1500, «0.005» y «1,5» como
  decimales.
- **Alternativas:** Intl es-ES directo (no agrupa 4 cifras: «1234»);
  useGrouping:'always' (soporte desigual).
- **Justificación:** La especificación exige agrupación forzada. El intercambio da el
  mismo resultado en Node, jsdom y Chromium.
- **Fecha:** 2026-12-05

### G12 — Store sin persistencia, con invalidación por generación
- **Decisión:** Zustand con createStore y useStore, sin persist. Cambiar el par
  incrementa genPar y descarta análisis, OU, estrategia y backtest. Cambiar la
  estrategia incrementa genEstrategia y descarta el backtest. Una respuesta que llega
  con una generación antigua o abortada se ignora.
- **Alternativas:** persist en localStorage; React Query; un estado local por pestaña.
- **Justificación:** Evita mostrar resultados de otra configuración (nada de información
  mezclada) y la reproducibilidad va por run_config.json y los estudios del servidor.
- **Fecha:** 2026-12-05

### G13 — window.__lab solo en desarrollo
- **Decisión:** main.tsx importa src/dev/herramientas.ts solo si import.meta.env.DEV.
  Expone store, api, estado() y demo(escenario, semilla, {backtest}) para preparar
  escenarios en Playwright.
- **Alternativas:** Botones de prueba en la interfaz; preparar los escenarios haciendo
  clic en las pruebas.
- **Justificación:** La tarea prohíbe botones de prueba. Las pruebas e2e de cada pestaña
  pueden preparar un par SINTÉTICO de forma determinista, y en el build de producción
  __lab no aparece.
- **Fecha:** 2026-12-05

### G14 — Pestañas en el hash, montadas una vez y luego ocultas
- **Decisión:** La pestaña activa es #<id> (universo…aprende) y se lee con
  useSyncExternalStore sobre hashchange. Cada panel se monta la primera vez que se
  visita y después queda con el atributo hidden. Cada pestaña es un React.lazy en su
  propio chunk. La App pone el h2 con el nombre de la pestaña y dentro se usan Seccion
  (h3) y Tarjeta (h4).
- **Alternativas:** react-router; desmontar al cambiar de pestaña; que cada pestaña
  pinte su propio título.
- **Justificación:** No hace falta otra dependencia, se puede enlazar y usar el botón
  atrás, y se conserva el estado de los formularios y los gráficos. La jerarquía de
  encabezados es coherente para los lectores de pantalla.
- **Fecha:** 2026-12-05

### G15 — Defectos fijados en código y contrastados con openapi.json
- **Decisión:** store/defectos.ts fija los valores por defecto de la configuración.
  defectos.test.ts los compara con los default de openapi.json (y con pair_pipeline.py),
  que lee con import.meta.glob; si los archivos no existen, se usa un objeto vacío y la
  comparación se omite.
- **Alternativas:** Leer los defectos del backend en tiempo de ejecución; duplicarlos
  sin prueba.
- **Justificación:** La interfaz arranca sin esperar al backend y, si el backend cambia
  un defecto, la prueba falla en lugar de divergir en silencio.
- **Fecha:** 2026-12-05

### G16 — Ejes de Plotly con números y fechas en formato español
- **Decisión:** Locale es propio registrado en Plotly. NUMEROS_ES aplica
  separatethousands:true y exponentformat:'none', así que no aparecen sufijos como
  «10k». marcasFecha() usa tickformatstops ISO (%Y-%m-%d, %Y-%m, %Y) según el zoom.
- **Alternativas:** El locale es de plotly-locales; el formato por defecto de Plotly.
- **Justificación:** Agrupación forzada y fechas ISO como pide la especificación, sin
  cargar archivos de locale externos.
- **Fecha:** 2026-12-05

### G17 — Paleta de las series validada
- **Decisión:** Paleta categórica en orden fijo (sin ciclos) y colores de estado
  reservados con icono y texto. La validé con el validador de CVD y contraste; se usa un
  solo eje Y.
- **Alternativas:** La paleta por defecto de Plotly.
- **Justificación:** Legible con daltonismo, y el estado nunca se transmite solo con el
  color.
- **Fecha:** 2026-12-05

### G18 — optimizeDeps.include en vite.config.ts
- **Decisión:** Vite preempaqueta plotly.js-dist-min, katex, openapi-fetch, zustand y
  zustand/react/shallow al arrancar.
- **Alternativas:** Dejar que Vite los descubra la primera vez que se usan.
- **Justificación:** Al descubrir Plotly en mitad de una sesión, Vite recargaba la
  página, lo que rompía las pruebas e2e y el estado.
- **Fecha:** 2026-12-05

### G19 — CampoNumero confirma al salir del campo o con Enter
- **Decisión:** El valor se valida con parseNumero y se confirma con blur o Enter;
  Escape cancela. Los errores aparecen en español junto al campo y la configuración solo
  se actualiza con un valor válido.
- **Alternativas:** Confirmar en cada pulsación; input type=number.
- **Justificación:** type=number no acepta la coma decimal de forma uniforme, y
  confirmar en cada tecla invalidaría resultados en cada pulsación.
- **Fecha:** 2026-12-05

### G20 — Endpoints de informe añadidos al cliente
- **Decisión:** api.informe(config) (POST /api/report, que rechaza include_test) y
  api.informeEstudio(id) (GET /api/studies/{id}/report). Ambos devuelven una Descarga
  HTML con el nombre de Content-Disposition.
- **Alternativas:** Dejar que la pestaña Exportación llame directamente.
- **Justificación:** El backend los añadió durante esta fase y las pestañas no pueden
  tocar src/api.
- **Fecha:** 2026-12-05

### G21 — typecheck con proyectos explícitos
- **Decisión:** typecheck ejecuta tsc -p tsconfig.app.json y tsc -p tsconfig.node.json
  con --noEmit, y build hace typecheck antes de vite build. Los archivos *.e2e.ts se
  comprueban con el proyecto node.
- **Alternativas:** tsc -b con referencias.
- **Justificación:** Evita generar .tsbuildinfo y mezclar tipos DOM y Node. Las pruebas
  e2e dentro de src/tabs también quedan comprobadas.
- **Fecha:** 2026-12-05

## Fase 3: pestañas 1 y 2: Universo y datos, Correlaciones

### G22 — Vistas internas de Universo como grupo de botones
- **Decisión:** Las cinco fuentes de datos (ejemplos, buscar y cargar, CSV, SINTÉTICO,
  caché) se eligen con botones role=group, aria-pressed y aria-controls, no con
  role=tab/tabpanel.
- **Alternativas:** Pestañas ARIA anidadas (tablist interno); acordeones; todo apilado
  en una página larga.
- **Justificación:** La app y sus pruebas (App.test y humo.e2e) cuentan exactamente 9
  role=tab y 1 tabpanel. Unas pestañas anidadas romperían ese contrato y confundirían a
  los lectores de pantalla. Los botones con aria-pressed se usan con el teclado igual
  que cualquier botón.
- **Fecha:** 2026-12-05

### G23 — Validación automática una vez por clave del par
- **Decisión:** InformeValidacion llama a validar() solo cuando cambia la clave JSON de
  (a, b, execA, execB, spread_type, min_train_obs, split.train), guardada en un ref. Hay
  además un botón «Volver a validar».
- **Alternativas:** Validar solo a petición; validar en cada render con dependencias del
  store; mover la validación al store tras cada carga.
- **Justificación:** Se cumple «antes de cualquier análisis» sin bucles ni peticiones
  repetidas, y sin modificar el store compartido.
- **Fecha:** 2026-12-05

### G24 — Rango de descarga por defecto
- **Decisión:** De 2015-01-01 a hoy (UTC), compartido entre los ejemplos y la carga por
  proveedor, y editable.
- **Alternativas:** Sin fechas (todo el historial del proveedor); 10 años móviles;
  fechas distintas por ejemplo.
- **Justificación:** Da más de 500 observaciones en formación para casi cualquier par
  líquido, sin descargas enormes, y queda fijado en la instantánea para la
  reproducibilidad.
- **Fecha:** 2026-12-05

### G25 — Proxy: modo (a) preseleccionado y nunca aplicado solo
- **Decisión:** Para un índice o futuro se muestra el proxy sugerido
  (asset.suggested_proxy o el catálogo de /api/proxies) con dos modos. (a) «analizar y
  operar el proxy» está preseleccionado; (b) «analizar el índice y operar el proxy»
  lleva el aviso de riesgo de base. Nada se carga hasta que el usuario pulsa el botón.
- **Alternativas:** Aplicar el proxy automáticamente; preseleccionar el modo (b); no
  sugerir nada.
- **Justificación:** La especificación exige no sustituir nunca en silencio. El modo (a)
  evita el riesgo de base por defecto y deja siempre visible qué se analiza y qué se
  opera.
- **Fecha:** 2026-12-05

### G26 — Series extra en la matriz de correlaciones
- **Decisión:** Además de A y B, el usuario puede añadir series que ya están en la caché
  local, a demanda y hasta 8 en total. Se excluyen los activos de A y B y se usa una
  instantánea por activo.
- **Alternativas:** Solo A y B; buscar y descargar series nuevas desde la pestaña 2; sin
  límite.
- **Justificación:** No descarga nada (funciona sin red) y 8 coincide con la paleta
  categórica validada (COLORES_SERIES), así que cada serie conserva siempre su color.
- **Fecha:** 2026-12-05

### G27 — Paleta del mapa de calor
- **Decisión:** Escala divergente simétrica rojo (#a32627) – gris neutro (#efefef) –
  azul (#1757ac), con zmin −1, zmax 1 y zmid 0. Cada celda muestra el valor y n, con
  color de texto automático.
- **Alternativas:** Escala secuencial de 0 a 1; la escala por defecto de Plotly (RdBu o
  Viridis); arcoíris.
- **Justificación:** La correlación tiene polaridad: el punto medio neutro sin color
  evita sugerir relación donde no la hay, y la escala no usa colores de estado
  reservados.
- **Fecha:** 2026-12-05

### G28 — Rendimientos en porcentaje
- **Decisión:** Los log-rendimientos se dibujan multiplicados por 100 (en %) en la serie
  temporal y en la dispersión. Las correlaciones son las de la API, sin escalar.
- **Alternativas:** Mostrar los log-rendimientos en tanto por uno.
- **Justificación:** Se lee mejor «1,2 %» que «0,012», y la escala no cambia la
  correlación.
- **Fecha:** 2026-12-05

### G29 — Ejemplo pedagógico sin tocar el store
- **Decisión:** El ejemplo lado a lado llama a api.generarSintetico, api.correlaciones y
  api.analizar (include_test false, configuración por defecto) con estado local. Solo
  cambia el par actual si el usuario pulsa «Usar este par SINTÉTICO como par actual».
- **Alternativas:** Cargar los ejemplos como par actual; reutilizar la acción analizar
  del store.
- **Justificación:** Así no se pierde el par ni el análisis del usuario, y el resultado
  es reproducible con la semilla. La vida media y λ solo se muestran con esOUValido.
- **Fecha:** 2026-12-05

### G30 — Filtro de correlación editable desde la pestaña 2
- **Decisión:** La pestaña 2 edita correlation_filter y correlation_min mediante
  setAnalisis. El botón «Restablecer el filtro» los deja en undefined (vuelven los
  valores por defecto) y se avisa de que cambiarlo borra el análisis.
- **Alternativas:** Editarlo solo en la pestaña de cointegración; un estado local sin
  efecto en el análisis.
- **Justificación:** La sección 3 de la especificación lo presenta como un filtro
  exploratorio opcional junto a las correlaciones. Usar la configuración del store
  mantiene una única fuente de verdad, y el filtro solo añade la razón
  FILTRO_CORRELACION, sin cambiar el estado del par.
- **Fecha:** 2026-12-05

### G31 — Origen local de los errores de carga
- **Decisión:** Como `cargar` es una sola operación del store, la pestaña guarda
  localmente quién la inició (ejemplos, proveedor o proxy) y muestra el error solo en
  ese panel.
- **Alternativas:** Mostrar el error de carga en todos los paneles; añadir operaciones
  nuevas al store.
- **Justificación:** Evita mensajes duplicados o fuera de contexto sin modificar el
  store compartido.
- **Fecha:** 2026-12-05

### G32 — Datos anteriores atenuados al recalcular
- **Decisión:** useConsulta expone `anteriores`. Al cambiar la ventana o el par en
  estudio, los gráficos anteriores se muestran atenuados (opacity 50 %, aria-busy)
  mientras llega la respuesta, pero solo si son de las mismas series.
- **Alternativas:** Vaciar los gráficos en cada recálculo; mantener los datos de otro
  par.
- **Justificación:** La interfaz no parpadea y nunca muestra datos de un par distinto
  del pedido.
- **Fecha:** 2026-12-05

## Fase 3: pestañas 3 y 4: Cointegración y ranking, Spread y modelo OU

### G33 — z-score: solo el fijo de formación (sin z móvil)
- **Decisión:** La pestaña 4 muestra únicamente z = (X − μ)/σ_eq con μ y σ_eq fijos de
  formación. Una nota explica que una z móvil cambiaría de escala con el tiempo y que la
  API del análisis no la calcula.
- **Alternativas:** Calcular una z móvil en el navegador a partir del spread; pedir un
  campo nuevo a la API.
- **Justificación:** La tarea pedía la z móvil solo si la API la entrega, y no la
  entrega. Calcularla en el navegador mostraría datos que no salen de la API, y la
  estrategia usa la z fija (O2).
- **Fecha:** 2026-12-05

### G34 — Periodo de prueba sombreado como «reservado» sin datos
- **Decisión:** Los gráficos de fechas del spread y de z sombrean formación, validación
  y «Prueba (reservada)». La serie se corta en `chart_end` (si falta, en el fin de la
  validación) con `recortarSerie`, como defensa adicional de F5.
- **Alternativas:** Ocultar por completo el tramo de prueba en el eje; confiar solo en
  el corte que ya hace la API.
- **Justificación:** Así se ve que existe una prueba que no se toca fuera de un estudio
  (CONVENCIONES 8.3), y el doble corte garantiza que no se dibuja información de prueba
  aunque cambie la API.
- **Fecha:** 2026-12-05

### G35 — Edición de la división 60/20/20 con borrador y botón «Aplicar la división»
- **Decisión:** Los tres porcentajes se editan en un borrador local con barra
  proporcional. Solo se guardan en el store con «Aplicar la división» cuando suman 100 %
  y la formación es válida. Hay «Descartar cambios» y un aviso si la prueba queda en 0
  %.
- **Alternativas:** Guardar cada campo al momento; normalizar automáticamente para que
  sumen 1.
- **Justificación:** La API exige que las fracciones sumen 1 (E12). Guardar campo a
  campo dejaría configuraciones inválidas y borraría el análisis en cada pulsación, y
  normalizar en silencio cambiaría lo que escribió el alumno.
- **Fecha:** 2026-12-05

### G36 — Configuración fijada mostrada de forma estructurada
- **Decisión:** La configuración devuelta por la API (hash, versión del código, series
  con su instantánea, fechas de corte, parámetros y semillas) se muestra en tablas y
  datos con formato español, dentro de un desplegable. El hash queda siempre visible.
- **Alternativas:** Volcar el JSON crudo.
- **Justificación:** El JSON crudo usa punto decimal y no es legible para un alumno; el
  hash visible basta para la reproducibilidad.
- **Fecha:** 2026-12-05

### G37 — Orden y visibilidad de las secciones de la pestaña 4
- **Decisión:** Siempre se muestran: estado del par, 1 α y β, 2 validez del OU y 3
  spread. Las secciones 4 a 9 (parámetros y vida media, z, pronóstico, residuos,
  estabilidad, bandas frente a intervalos) solo se muestran si `esOUValido(ou)`. Al
  final van los avisos generales de la API, sin repetidos.
- **Alternativas:** Mostrar todas las secciones con mensajes de «no disponible».
- **Justificación:** La sección 17 prohíbe mostrar vida media, λ o bandas con un OU no
  válido. Así la numeración visible es continua y no quedan huecos que sugieran valores.
- **Fecha:** 2026-12-05

### G38 — Origen del pronóstico
- **Decisión:** El pronóstico se presenta partiendo del spread en `split.train_end`
  (último dato de la formación), que es lo que usa el backend (`forecast(ou,
  spread_train.iloc[-1], …)`). Los horizontes se muestran en días de negociación, sin
  fechas de calendario.
- **Alternativas:** Asignar fechas de calendario a h = 1, 5 y 20.
- **Justificación:** Inventar fechas futuras exigiría suponer el calendario de
  negociación.
- **Fecha:** 2026-12-05

### G39 — Ayudas y utilidades locales duplicadas en las dos pestañas (modificada por G82)
- **Decisión:** Cada pestaña tiene sus propios `textos.ts` (ayudas de una línea),
  `formatValor` (unas 4 cifras significativas) e `Indice` (botones que desplazan con
  scrollIntoView, no enlaces con «#»). En la integración, `formatValor` pasó a ser un
  alias de `formatSignificativo` y los `Indice` se sustituyeron por el componente
  compartido `IndiceSecciones` (G82); los `textos.ts` siguen en cada pestaña (G90).
- **Alternativas:** Importar de otra pestaña; añadir a componentes o librerías
  compartidas.
- **Justificación:** La tarea prohíbe tocar archivos compartidos e importar entre
  pestañas. Los enlaces con «#» romperían la navegación, porque el hash identifica la
  pestaña activa. Se piden como cambio compartido en `shared_requests`.
- **Fecha:** 2026-12-05

### G40 — Colores del gráfico de p-value por ventana
- **Decisión:** «Rechaza» se dibuja con círculo en el color del spread y «No rechaza»
  con una x gris oscura (`COLORES.referencia`). El umbral α va en línea discontinua y
  etiquetada.
- **Alternativas:** Usar el naranja de la serie B para «No rechaza».
- **Justificación:** El color sigue a la entidad (naranja = serie B), y los estados no
  deben usar colores de serie; la forma del marcador codifica el resultado.
- **Fecha:** 2026-12-05

### G41 — Fixtures de prueba recortados de respuestas reales
- **Decisión:** Los fixtures JSON son respuestas reales de /api/pairs/analyze (pares
  SINTÉTICOS, semilla 7: cointegrado, independientes y datos insuficientes), recortadas:
  precios nulos y spread y z con 1 de cada 30 puntos más `train_end` y el último.
- **Alternativas:** Fixtures escritos a mano; respuestas completas.
- **Justificación:** Mantiene la forma y los valores reales del contrato sin inflar el
  repositorio, y conserva `train_end`, el punto de partida del pronóstico.
- **Fecha:** 2026-12-05

## Fase 3: pestañas 5 y 6: Estrategia, Backtest y riesgo

### G42 — Carpetas de pestaña autosuficientes (Indice duplicado) (modificada por G81 y G82)
- **Decisión:** Cada pestaña tiene su propio Indice.tsx (copia del de SpreadOU) y sus
  componentes locales (DialogoConfirmacion, ParEnLineas, ErrorReservado). En la
  integración, `Indice` y `DialogoConfirmacion` pasaron a `src/components` (G81, G82);
  `ParEnLineas` y `ErrorReservado` siguen en la pestaña.
- **Alternativas:** Importar componentes de otras pestañas o moverlos a components/.
- **Justificación:** La tarea prohíbe tocar archivos fuera de mis carpetas e importar de
  otras pestañas las acopla. La promoción a components/ queda como petición compartida.
- **Fecha:** 2026-12-05

### G43 — Validación de parámetros en el cliente
- **Decisión:** Antes de guardar en el store se comprueban las cotas de cada campo y
  salida < entrada < stop. Un valor inválido no se aplica y se explica con role=alert.
  Un valor igual al defecto se guarda como undefined, para que solo viajen los cambios.
- **Alternativas:** Enviar al backend y mostrar su 422; validar solo al ejecutar.
- **Justificación:** Funciona sin conexión, explica el error junto al campo y evita
  backtests inválidos o enviar valores por defecto como cambios.
- **Fecha:** 2026-12-05

### G44 — Escala de porcentajes en pantalla
- **Decisión:** Los campos de tasas y fracciones se muestran en % (5 en lugar de 0,05) y
  se convierten con aPantalla/aApi.
- **Alternativas:** Mostrar fracciones crudas como en la API.
- **Justificación:** Es más legible para el alumno y el formato es coherente con
  formatPorcentaje; la conversión está probada en calculos.test.ts.
- **Fecha:** 2026-12-05

### G45 — Ejemplo de dimensionamiento
- **Decisión:** El ejemplo usa el capital inicial y el último cierre mostrado (fin de
  validación), sin la prueba, con N = G/(1+|β|). Incluye el spread en precios, β<0, la
  ausencia de cortos y el tope de apalancamiento.
- **Alternativas:** Un ejemplo con números inventados.
- **Justificación:** Enseña con el par real sin revelar el periodo de prueba; se indica
  que es una ilustración, no una orden.
- **Fecha:** 2026-12-05

### G46 — Ejemplo de costes
- **Decisión:** Los costes se ilustran con un nocional hipotético de 1.000 y 30 días.
- **Alternativas:** No dar ejemplo numérico.
- **Justificación:** Hace concretos los pb y las tasas anuales sin depender de un
  backtest.
- **Fecha:** 2026-12-05

### G47 — Gráfico de z en Estrategia
- **Decisión:** Sombrea la prueba como «Prueba (reservada)», sin datos, y cuenta los
  cruces de entrada en formación.
- **Alternativas:** Ocultar el tramo de prueba.
- **Justificación:** Deja visible que existe un tramo reservado sin mostrar sus valores.
- **Fecha:** 2026-12-05

### G48 — Rango Y explícito en los gráficos de z
- **Decisión:** En GraficoUmbrales y figuraZ se fija yaxis.range (serie ±stop con un 5 %
  de margen) y autorange:false. Con G84 el componente compartido ya recalcula los ejes;
  el rango explícito se mantiene porque fija a propósito ±stop.
- **Alternativas:** Arreglar el componente compartido Grafico (newPlot o datarevision).
- **Justificación:** Plotly.react, con cambios solo de layout y los mismos datos,
  recalculaba el autorange a [-1,4] y dibujaba mal los umbrales. El arreglo local
  garantiza que los umbrales se vean siempre.
- **Fecha:** 2026-12-05

### G49 — Leyendas abajo con yref 'container' (modificada por G82)
- **Decisión:** Las leyendas horizontales de los gráficos del backtest se anclan con
  yref:'container', y:0 y yanchor:'bottom'. Desde la integración es la constante
  compartida `LEYENDA_ABAJO` de `@/lib/plotly`.
- **Alternativas:** Usar y negativo en coordenadas del papel (la opción anterior);
  leyendas en HTML; leyenda arriba.
- **Justificación:** Con y en el papel, la leyenda tapaba las fechas al partirse en
  varias líneas y, tras un cambio de ancho de ventana, Plotly la dejaba encima del eje.
  Lo medí: 768 directo y 1280→768 dan ahora la misma posición.
- **Fecha:** 2026-12-05

### G50 — Comparación con estado local
- **Decisión:** La lista de pares a comparar vive en la pestaña y no en el store. Las
  filas salen del par actual, de un SINTÉTICO generado o de la caché. Cada par lleva su
  propio capital y todos usan la estrategia y los costes efectivos actuales. Los
  resultados se muestran en el orden de la lista.
- **Alternativas:** Añadir el estado de la comparación al store compartido; ordenar por
  métrica.
- **Justificación:** No hace falta tocar el store. Ordenar por PnL invitaría a escoger
  el «mejor» par por azar, y no hay cartera común (fase posterior).
- **Fecha:** 2026-12-05

### G51 — Cambio de parámetros de un estudio
- **Decisión:** Se aplica como la diferencia entre la configuración efectiva del
  laboratorio y la del estudio, enviando valores explícitos (incluido null en
  max_holding_override). Hay un botón «Cargar los parámetros del estudio en 5.
  Estrategia» y la confirmación avisa de la contaminación si la prueba ya se vio.
- **Alternativas:** Un formulario de edición dentro del estudio.
- **Justificación:** Hay un único lugar para editar parámetros. StudyUpdate fusiona los
  campos enviados (exclude_unset), así que los valores deben ser explícitos.
- **Fecha:** 2026-12-05

### G52 — Diálogo de confirmación nativo
- **Decisión:** Se usa <dialog> con showModal (o el atributo open si no existe), foco
  inicial en Cancelar, Escape para cancelar y m-auto. Desde la integración es el
  componente compartido `DialogoConfirmacion` (G81).
- **Alternativas:** Un modal propio con portal y trampa de foco manual.
- **Justificación:** Es accesible sin dependencias. m-auto hace falta porque las reglas
  base de Tailwind quitan el centrado del navegador.
- **Fecha:** 2026-12-05

### G53 — Repetir la prueba
- **Decisión:** Se permite «Volver a ejecutar la prueba» con una segunda confirmación
  que explica que queda registrada. Con la configuración congelada sin cambios no
  contamina.
- **Alternativas:** Bloquear cualquier segunda ejecución.
- **Justificación:** El backend lo permite y lo registra. La contaminación la producen
  los cambios de configuración después de verla, no repetir la misma ejecución.
- **Fecha:** 2026-12-05

### G54 — El resultado de la prueba sigue el estado actual del estudio
- **Decisión:** ResultadoPrueba muestra «PRUEBA CONTAMINADA» si la ejecución estaba
  contaminada O el estudio lo está ahora, y explica que el resultado se obtuvo antes del
  cambio.
- **Alternativas:** Mostrar solo el estado devuelto en el momento de la ejecución.
- **Justificación:** Sin esto, la pantalla decía «Prueba no contaminada» junto a un
  estudio contaminado: era contradictorio y engañoso.
- **Fecha:** 2026-12-05

### G55 — Presentación del backtest
- **Decisión:** El segmento detallado por defecto es Validación. Los marcadores de
  entrada van en la fecha de señal y las salidas se colorean por motivo. El drawdown se
  calcula en el cliente a partir del capital. El histograma usa solo operaciones
  cerradas, con marcas enteras si hay ≤10. El resultado de la prueba muestra el resumen
  de los 3 segmentos y el detalle de la prueba. El panel de descarte va plegado porque
  el panel lateral ya lo muestra.
- **Alternativas:** Formación por defecto; marcadores en la fecha de ejecución; incluir
  la operación abierta en el histograma; panel de descarte desplegado.
- **Justificación:** La validación es la lectura fuera de muestra relevante y la señal
  es el instante de la decisión. Una operación abierta no tiene PnL final. Se evita la
  duplicación visual.
- **Fecha:** 2026-12-05

### G56 — Semilla aleatoria en el e2e de estudios
- **Decisión:** El e2e del estudio usa la semilla 1000 + (Date.now() % 50000) y espera a
  que los gráficos se redimensionen antes de capturar.
- **Alternativas:** Una semilla fija con limpieza de estudios.
- **Justificación:** Cada ejecución crea un par nuevo sin pruebas vistas
  (PRUEBA_YA_MOSTRADA no interfiere) y no hace falta borrar datos de otros. La espera
  evita capturas a medio redimensionar.
- **Fecha:** 2026-12-05

## Fase 3: pestañas 7, 8 y 9: Simulación sintética, Exportación, Aprende

### G57 — Simulación: primera simulación automática al abrir la pestaña
- **Decisión:** Al montar la pestaña se lanza una simulación con PARAMETROS_INICIALES
  (λ=0,05, μ=0, σ=0,02, X₀=0,1, 252 días, 200 trayectorias, 50 dibujadas, semilla 42).
  Son los valores del ejemplo de la API (vida media ≈ 13,9 días, z inicial ≈ 1,58).
- **Alternativas:** Pestaña vacía hasta que se pulse «Simular»; o parámetros aleatorios.
- **Justificación:** Ver trayectorias sin hacer nada transmite la idea central de
  inmediato. La simulación es barata y SINTÉTICA, y con la semilla fija el resultado es
  reproducible.
- **Fecha:** 2026-12-05

### G58 — Simulación: ejemplos lento y rápido, y veredicto de vida media frente a la configuración efectiva
- **Decisión:** Un selector con tres ejemplos: base (λ=0,05), lenta (λ=0,004, vida ≈ 173
  días) y rápida (λ=1, vida ≈ 0,7 días). La vida media teórica se compara con
  analysis.half_life_min/max de la configuración efectiva (por defecto 1 a 126 días),
  con el mismo texto que el panel de descarte.
- **Alternativas:** Sin ejemplos; comparar con un rango fijo escrito en la pestaña.
- **Justificación:** Así se ve que «revierte» no basta (demasiado lento o demasiado
  rápido para operar con cierres diarios) y el veredicto coincide con lo que el análisis
  haría con la configuración del usuario.
- **Fecha:** 2026-12-05

### G59 — Simulación: control de trayectorias dibujadas separado de las simuladas
- **Decisión:** Un campo «Trayectorias dibujadas» (0 a 100) que se envía como
  paths_returned = min(dibujadas, simuladas). Las estadísticas usan siempre todas las
  simuladas.
- **Alternativas:** Dibujar todas; o un número fijo.
- **Justificación:** Dibujar 500 trayectorias satura el gráfico y el navegador, pero las
  medias, las bandas y el histograma ganan precisión con más trayectorias.
- **Fecha:** 2026-12-05

### G60 — Simulación: par sintético con la misma semilla y los mismos λ, μ, σ y X₀; comparación solo con OU válido y escenario con OU
- **Decisión:** «Generar un par sintético cointegrado» envía scenario=cointegrado con
  seed, ou_lambda, ou_mu, ou_sigma y x0 de la simulación; lo demás queda con los valores
  por defecto del generador. La tabla «generador frente a estimado» solo aparece si
  esOUValido(ou) y si el escenario del par es cointegrado o
  cointegrado_baja_correlacion. En otros escenarios, como un par de demo
  «independientes», se explica que no hay parámetros OU del generador.
- **Alternativas:** Comparar siempre; mostrar los params tal cual llegan.
- **Justificación:** Sin OU válido no se pueden mostrar λ, μ, σ_eq ni la vida media.
  Además el generador devuelve λ=0,1 y σ=0,01 por defecto incluso en escenarios que no
  los usan, y presentarlos como «generados» sería falso.
- **Fecha:** 2026-12-05

### G61 — Confirmación antes de sustituir el par actual (modificada por G81)
- **Decisión:** window.confirm, con el par actual nombrado, antes de generar un par
  sintético desde Simulación y antes de «Cargar esta configuración como par actual» tras
  una reproducción. En la integración, `window.confirm` se sustituyó por
  `DialogoConfirmacion` (G81).
- **Alternativas:** Sustituir sin preguntar; un diálogo modal propio.
- **Justificación:** Sustituir el par descarta su análisis y su backtest. confirm es
  nativo, accesible por teclado y no añade un componente compartido.
- **Fecha:** 2026-12-05

### G62 — Simulación: eje en porcentaje para la vida media teórica frente a empírica
- **Decisión:** El gráfico de vida media muestra la «desviación inicial restante», (m_t
  − μ)/(X₀ − μ), en %, con una línea en el 50 % y marcas en la vida media teórica y la
  empírica.
- **Alternativas:** Dibujar la media en unidades del proceso.
- **Justificación:** La vida media es, por definición, cuándo la desviación esperada
  llega al 50 %. En porcentaje se lee directamente y no depende de X₀.
- **Fecha:** 2026-12-05

### G63 — Exportación: el informe se abre con enlaces a un blob URL, no con window.open
- **Decisión:** Tras «Generar el informe HTML» se muestran dos enlaces: «Abrir el
  informe en una pestaña nueva» (target _blank, rel noopener noreferrer) y «Guardar el
  informe (.html)». El blob URL se revoca al reemplazarlo o al desmontar.
- **Alternativas:** window.open tras la petición asíncrona; descarga directa.
- **Justificación:** window.open después de un await lo bloquea el bloqueador de
  ventanas emergentes. Un enlace pulsado por el usuario no se bloquea y es accesible por
  teclado.
- **Fecha:** 2026-12-05

### G64 — Exportación: run_config.json guardado desde el navegador
- **Decisión:** «Guardar solo el run_config.json» serializa en el navegador la
  configuración fijada (JSON.stringify con 2 espacios), con nombre
  SINTETICO_run_config.json si los datos son sintéticos.
- **Alternativas:** Descargar el ZIP completo y extraerlo; un endpoint nuevo.
- **Justificación:** La configuración ya está en el store con su config_hash, así que es
  instantáneo y no hace falta tocar el backend. El archivo es el mismo que va dentro del
  ZIP.
- **Fecha:** 2026-12-05

### G65 — Exportación: selector de archivo oculto con botón en español
- **Decisión:** El input type=file queda oculto (sr-only, tabIndex −1) y lo abre el
  botón «Elegir archivo…». Una línea de estado indica «Ningún archivo elegido» o el
  nombre y el tamaño del archivo elegido.
- **Alternativas:** El input nativo visible.
- **Justificación:** El input nativo muestra textos del navegador en inglés («Choose
  File») y la interfaz debe estar en español neutro.
- **Fecha:** 2026-12-05

### G66 — Exportación: división congelada como tabla, con la prueba reservada
- **Decisión:** La tabla «División cronológica congelada» muestra formación, validación
  y prueba con fechas y observaciones, y una columna «¿Se exporta?» donde la prueba
  figura como «No: reservado, solo desde un estudio».
- **Alternativas:** Ocultar por completo el periodo de prueba.
- **Justificación:** Las fechas de corte forman parte de la configuración congelada
  (están en run_config) y no revelan datos de prueba. Mostrarlas deja claro qué queda
  reservado.
- **Fecha:** 2026-12-05

### G67 — Exportación: el estado vacío de estudios lleva a 6. Backtest y riesgo; reproducir carga el par y analiza
- **Decisión:** Sin estudios, EstadoVacio lleva a la pestaña backtest, donde se crean.
  Tras reproducir, «Cargar esta configuración como par actual» aplica la configuración
  (aplicarRunConfig) y ejecuta analizar().
- **Alternativas:** Crear estudios desde Exportación; solo mostrar el resumen.
- **Justificación:** Los estudios nacen del backtest. Tras reproducir, lo natural es
  seguir explorando ese mismo par en las demás pestañas.
- **Fecha:** 2026-12-05

### G68 — Aprende: índice con botones, no con enlaces de hash
- **Decisión:** El índice usa botones que hacen scrollIntoView (sin animación si
  prefers-reduced-motion) y mueven el foco al tema (tabIndex −1, preventScroll), más un
  botón «Volver al índice».
- **Alternativas:** Enlaces <a href="#aprende-ou">.
- **Justificación:** El hash de la URL selecciona la pestaña: un enlace #aprende-ou
  sacaría al usuario de Aprende.
- **Fecha:** 2026-12-05

### G69 — Aprende: números de los ejemplos calculados y probados contra MATEMATICAS.md
- **Decisión:** Los ejemplos numéricos se calculan en Aprende/ejemplos.ts (BH, Euler
  frente a la exacta, AR(1)→OU, tabla condicional, costes, PnL frente a N·ΔX, Sharpe,
  drawdown, ventanas, etc.) y ejemplos.test.ts los compara con los valores del
  documento.
- **Alternativas:** Escribir los números a mano en el texto.
- **Justificación:** Así se evitan errores de transcripción, y si cambia una fórmula la
  prueba falla.
- **Fecha:** 2026-12-05

### G70 — Aprende: detalle del ejemplo sin mayúsculas y estimadores con KaTeX
- **Decisión:** Solo la etiqueta «EJEMPLO NUMÉRICO» va en mayúsculas; el detalle (λ =
  0,05, σ = 0,02…) conserva sus minúsculas. Los estimadores (λ̂, μ̂, b̂…) del texto se
  escriben con KaTeX en línea, o con palabras dentro de cadenas simples.
- **Alternativas:** text-transform uppercase en todo el rótulo; caracteres combinados
  (U+0302).
- **Justificación:** En mayúsculas σ se lee como Σ (sumatorio) y b como B, cambiando el
  significado. Los gorros combinados se desplazaban con la fuente de la interfaz.
- **Fecha:** 2026-12-05

## Fase 3: integración y despliegue

Decisiones del cierre de la fase 3: Docker y nginx de la interfaz, `make dev` y
`make e2e`, el flujo completo sin internet y los cambios compartidos que pidieron las
pestañas.

### G71 — nginx conserva la cabecera Host (`$http_host`, no `$host`)
- **Decisión:** nginx reenvía `/api/`, `/docs`, `/redoc`, `/openapi.json` y
  `/static/swagger-ui/` a la API con `proxy_set_header Host $http_host`, es decir, el
  Host que envió el navegador, con su puerto.
- **Alternativas:** `proxy_set_header Host $host` (lo que pedía la solicitud de la
  base); fijar Host al nombre del servicio; añadir `http://127.0.0.1:8080` a
  `MRLAB_CORS_ORIGINS`.
- **Justificación:** `$host` quita el puerto: con la interfaz en
  `http://127.0.0.1:8080`, la API veía `Origin: http://127.0.0.1:8080` frente a `Host:
  127.0.0.1` y rechazaba los POST con 403 `ORIGEN_NO_PERMITIDO` (F29). Con `$http_host`
  la API trata la interfaz como de su mismo origen con cualquier nombre o IP,
  exactamente como el proxy de Vite (`changeOrigin: false`), y la comprobación de
  nombres de F43 sigue aplicándose (un Host ajeno da 400 `HOST_NO_PERMITIDO`,
  verificado). Para abrir la interfaz en la red local basta con añadir el nombre a
  `MRLAB_ALLOWED_HOSTS`.
- **Fecha:** 2026-12-05

### G72 — Imagen del frontend: Node para compilar y nginx sin privilegios para servir
- **Decisión:** `frontend/Dockerfile` en dos etapas con versiones exactas:
  `node:22.23.5-bookworm-slim` (`npm ci` con `package-lock.json` y `npm run build`, que
  incluye el typecheck) y `nginxinc/nginx-unprivileged:1.29.8-alpine` (usuario 101,
  puerto 8080) con solo `dist/`, la plantilla de nginx y sus cabeceras. `check:types` no
  se ejecuta dentro de la imagen (necesita `../backend`, fuera del contexto); lo hace
  `make openapi-check`.
- **Alternativas:** Servir `vite preview` con Node en producción; nginx oficial con
  usuario root y puerto 80; etiquetas flotantes (`node:22`, `nginx:alpine`).
- **Justificación:** La imagen final no lleva Node ni las dependencias de desarrollo, no
  se ejecuta como root (puertos > 1024) y es reproducible: las mismas etiquetas exactas
  y el mismo `package-lock.json` dan el mismo resultado. Verificado: ambas imágenes
  construyen y quedan *healthy*.
- **Fecha:** 2026-12-05

### G73 — Plantilla de nginx con `envsubst` limitado a `MRLAB_*` y variables validadas al arrancar
- **Decisión:** `nginx/default.conf.template` se completa al arrancar el contenedor con
  el `envsubst` de la imagen y `NGINX_ENVSUBST_FILTER=^MRLAB_`. `nginx/05-mrlab.envsh`
  (que el entrypoint carga antes) pone `MRLAB_API_UPSTREAM` por defecto a
  `http://backend:8000`, le quita la barra final, exige `http://` o `https://` sin ruta
  (si no, el contenedor se detiene con un mensaje en español) y calcula
  `MRLAB_NGINX_MAX_BODY`.
- **Alternativas:** Configuración fija con `backend:8000`; sustituir todas las variables
  (rompería `$http_host`, `$uri`…); un script de arranque propio en lugar del entrypoint
  de la imagen.
- **Justificación:** La dirección de la API se puede cambiar sin reconstruir (por
  ejemplo, `http://127.0.0.1:8000` con red del anfitrión) y un valor erróneo falla al
  arrancar con una explicación, en lugar de dar 502 en cada petición.
- **Fecha:** 2026-12-05

### G74 — Límite de cuerpo en nginx = `MRLAB_MAX_UPLOAD_MB` + 1 MB y errores propios de nginx en el formato de la API
- **Decisión:** `client_max_body_size` es el límite de subida de la API redondeado hacia
  arriba más 1 MB. Los errores que genera el propio nginx salen como JSON de la API en
  español: 503 `API_NO_DISPONIBLE` si la API no responde (502, 503 o 504) y 413
  `ARCHIVO_DEMASIADO_GRANDE` si el cuerpo supera su límite. Las respuestas de error de
  la API pasan sin cambios.
- **Alternativas:** El mismo límite exacto en nginx y en la API; las páginas HTML de
  error de nginx.
- **Justificación:** Con un margen de 1 MB, quien rechaza un CSV algo mayor que el
  límite es la API, con su mensaje y el límite exacto (F12); nginx solo corta los
  cuerpos claramente enormes. El cliente ya sabe mostrar `{"error": {code, message,
  details}}`, así que la interfaz explica la situación en español en lugar de mostrar
  «Bad Gateway». Verificado con 12 MB (nginx), 10,5 MB (API) y la API detenida.
- **Fecha:** 2026-12-05

### G75 — Caché del navegador: un año para `/assets/`, `no-cache` para `index.html`
- **Decisión:** Los archivos de `/assets/` (nombres con hash de Vite) llevan
  `Cache-Control: public, max-age=31536000, immutable`; `index.html` y cualquier otra
  ruta, `no-cache`, con vuelta a `index.html` para rutas desconocidas. Compresión gzip
  para texto, JS, CSS, JSON y SVG.
- **Alternativas:** Sin cabeceras de caché; caché corta para todo.
- **Justificación:** Un despliegue nuevo se ve al recargar (index.html siempre se
  revalida y apunta a los nuevos hashes) y el fragmento de Plotly (6,5 MB) no se vuelve
  a descargar mientras no cambie.
- **Fecha:** 2026-12-05

### G76 — Sin CSP en la aplicación; cabeceras de seguridad comunes
- **Decisión:** nginx añade `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
  `Referrer-Policy: no-referrer`, `Permissions-Policy` (cámara, micrófono, ubicación y
  pago desactivados) y `Cross-Origin-Opener-Policy: same-origin` a todas las respuestas
  (`nginx/seguridad.conf`, incluido también en cada `location` que define sus propias
  cabeceras). La aplicación no lleva `Content-Security-Policy`.
- **Alternativas:** Una CSP estricta (`script-src 'self'`) en la aplicación.
- **Justificación:** El informe HTML se abre en otra pestaña desde un `blob:` creado por
  la aplicación y heredaría su CSP, que bloquearía los scripts en línea del informe (sus
  gráficos). El informe ya lleva su propia CSP (`default-src 'none'`, `connect-src
  'none'`, G7); la aplicación no carga nada de otros orígenes (lo comprueba el flujo
  e2e).
- **Fecha:** 2026-12-05

### G77 — `/healthz` de nginx, arranque tras la API sana y puerto solo en este equipo
- **Decisión:** El `HEALTHCHECK` de la imagen comprueba `/healthz`, que responde nginx
  sin consultar la API. En `docker-compose.yml` el servicio `frontend` depende de
  `backend` con `condition: service_healthy` y se publica en
  `${MRLAB_FRONTEND_BIND:-127.0.0.1}:8080`.
- **Alternativas:** Comprobar la salud a través de `/api/health`; publicar en `0.0.0.0`
  por defecto.
- **Justificación:** Si la salud de nginx dependiera de la API, una caída de la API
  marcaría también la interfaz como no saludable y el diagnóstico sería confuso; el
  orden de arranque ya lo garantiza `depends_on`. La API no tiene autenticación, así que
  por defecto ningún puerto se abre a la red local (como `MRLAB_BIND` en la fase 2).
- **Fecha:** 2026-12-05

### G78 — `make dev` arranca la API y Vite juntos con un script de Node (modifica la receta `dev` de la fase 2)
- **Decisión:** `make dev` ejecuta `node frontend/scripts/dev.mjs`, que arranca uvicorn
  con recarga (`--reload --reload-dir src`, un solo proceso: F1) y Vite con
  `MRLAB_API_TARGET`, en primer plano, con la salida de ambos prefijada. Ctrl+C para los
  dos; si uno termina (p. ej. puerto ocupado), se para el otro. En Linux y macOS cada
  hijo va en su grupo de procesos (se detiene con sus descendientes); en Windows, con
  `taskkill /T`. `make api-dev` arranca solo la API con recarga y `make api` sin
  recarga.
- **Alternativas:** `make -j2` con dos objetivos; `trap` de bash; la dependencia
  `concurrently`; documentar solo dos terminales.
- **Justificación:** Funciona igual en Linux, macOS y PowerShell (solo necesita Node,
  que ya hace falta para la interfaz), no añade dependencias y no deja procesos
  huérfanos. El README documenta además la alternativa con dos terminales.
- **Fecha:** 2026-12-05

### G79 — `make e2e`: compilación de producción, datos temporales y procesos asíncronos
- **Decisión:** `node frontend/scripts/e2e.mjs` compila la interfaz, arranca la API con
  una carpeta de datos temporal nueva (se borra al terminar; `E2E_DATA_DIR` para usar
  otra) y sin registro de accesos, sirve `dist/` con `vite preview` y ejecuta el flujo
  completo; `--todas` arranca además Vite y ejecuta todas las pruebas de navegador.
  Puertos configurables (`E2E_API_PORT`, `E2E_WEB_PORT`, `E2E_DEV_PORT`). Playwright se
  ejecuta con `spawn` asíncrono.
- **Alternativas:** `webServer` de Playwright en `playwright.config.ts`; reutilizar
  `data/` del repositorio; `spawnSync` para Playwright.
- **Justificación:** La configuración de Playwright no arranca servidores a propósito
  (cada agente usa los suyos). Una carpeta nueva evita depender de estudios o cachés
  anteriores. Con `spawnSync`, Node dejaba de leer la salida de la API mientras duraba
  Playwright: al llenarse el búfer, uvicorn se bloqueaba al escribir su registro y la
  API dejaba de responder a mitad de las pruebas (se observó al ejecutar todas las
  pruebas: 19 fallos por tiempo de espera, todos con «Conectando con la API…»).
- **Fecha:** 2026-12-05

### G80 — Flujo completo por clics contra la compilación de producción, con hosts externos bloqueados
- **Decisión:** `frontend/e2e/flujo-completo.e2e.ts` recorre las 9 pestañas como un
  alumno, sin `window.__lab` (que no existe en producción): genera un par SINTÉTICO
  cointegrado, analiza, revisa estrategia, ejecuta el backtest, simula, descarga el ZIP
  y el informe (y lo abre en otra pestaña), abre Aprende y vuelve a Universo. Después
  repite con «independientes». El contexto del navegador aborta toda petición a un host
  que no sea local y la registra; también registra errores de consola y de página (de
  todas las pestañas) y cualquier petición con `include_test: true`. Las tres listas
  deben quedar vacías.
- **Alternativas:** Preparar el estado con `window.__lab`; comprobar solo que no hay
  peticiones externas sin bloquearlas; ejecutarlo contra Vite en desarrollo.
- **Justificación:** Es el criterio de terminado de la fase 3 («flujo completo; modo
  sintético sin internet») comprobado sobre lo que se despliega. Bloquear (y no solo
  observar) demuestra que nada depende de la red. La misma prueba pasa contra nginx en
  Docker (`E2E_BASE_URL=http://localhost:8080`).
- **Fecha:** 2026-12-05

### G81 — Confirmaciones con `DialogoConfirmacion`, nunca `window.confirm` (modifica G52 y G61)
- **Decisión:** El diálogo `<dialog>` de la pestaña Backtest pasa a
  `src/components/DialogoConfirmacion.tsx` y lo usan también «Generar el par sintético»
  en Simulación (si ya hay un par) y «Cargar la configuración» tras una reproducción en
  Exportación, en lugar de `window.confirm`.
- **Alternativas:** Mantener `window.confirm` en esas dos acciones.
- **Justificación:** Los botones de `window.confirm` los pone el navegador en su idioma
  (p. ej. «OK/Cancel») y no se pueden explicar las consecuencias con formato; además,
  las pruebas tienen que aceptar diálogos nativos. Un único componente accesible da el
  mismo aspecto en toda la interfaz.
- **Fecha:** 2026-12-05

### G82 — Utilidades repetidas en varias pestañas promovidas a la base (modifica G39, G42 y G49)
- **Decisión:** Se añaden a la base y las pestañas las usan: `IndiceSecciones` (con
  `desplazarASeccion` en `@/lib/desplazar`) en lugar de las cuatro copias de
  `Indice.tsx`; `formatSignificativo(x, cifras = 4)` en `@/lib/format` (los
  `formatValor` locales quedan como alias); `LEYENDA_ABAJO` en `@/lib/plotly`;
  `apiErrorDesdeCuerpo` en `@/api` (sustituye el `aError` local de Comparación).
  `textos.ts`, `ParEnLineas` y `ErrorReservado` siguen en sus pestañas.
- **Alternativas:** Mantener las copias por pestaña.
- **Justificación:** Las copias existían solo porque cada agente no podía tocar la base.
  Con una sola implementación, un arreglo (p. ej. respetar «reducir movimiento») llega a
  todas las pestañas.
- **Fecha:** 2026-12-05

### G83 — `cancelarOperacion` en el store y «Cancelar la carga»
- **Decisión:** El store expone `cancelarOperacion(op)`, que aborta la petición en curso
  de una operación sin dejar error ni cambiar el par. Universo muestra «Cancelar la
  carga» mientras se descarga un par de ejemplo o desde el proveedor.
- **Alternativas:** Esperar a que la descarga termine o falle.
- **Justificación:** Una descarga de Yahoo sin red puede tardar unos 18 s en dar
  `ERROR_RED` (reintentos con espera exponencial); el alumno debe poder pararla y seguir
  con datos SINTÉTICOS o un CSV.
- **Fecha:** 2026-12-05

### G84 — `Grafico` renueva `datarevision` en cada redibujado
- **Decisión:** Antes de `Plotly.react`, `Grafico` copia el layout (`structuredClone`) y
  le pone un `datarevision` creciente.
- **Alternativas:** Arreglos locales en cada gráfico (rango Y explícito, G48);
  `Plotly.newPlot` en cada cambio.
- **Justificación:** Con los mismos datos y solo cambios de layout (umbrales, formas),
  `Plotly.react` no recalculaba los ejes automáticos y el eje Y quedaba en [-1, 4]. Con
  `datarevision` nuevo se recalculan siempre; copiar el layout evita modificar el objeto
  de quien llama. G48 se mantiene porque fija a propósito el rango ±stop.
- **Fecha:** 2026-12-05

### G85 — `InfoTooltip` se recoloca dentro de la ventana; cabecera con la salud de la API a la derecha
- **Decisión:** El globo de ayuda mide su posición al abrirse y se desplaza
  horizontalmente para quedar dentro de la ventana con 8 px de margen. En la cabecera,
  el par ocupa el espacio flexible y «API conectada» queda a la derecha en pantallas
  anchas.
- **Alternativas:** Un posicionamiento con una librería (Floating UI); dejar el globo
  centrado sobre el botón.
- **Justificación:** Cerca del borde derecho (p. ej. el campo «Salida» de Estrategia) el
  globo se salía de la pantalla. No hace falta una dependencia para un desplazamiento en
  un eje.
- **Fecha:** 2026-12-05

### G86 — Documentación de la API accesible desde la interfaz
- **Decisión:** El proxy de Vite (desarrollo y vista previa) y nginx reenvían también
  `/docs`, `/redoc`, `/openapi.json` y `/static/swagger-ui/`, y el pie de la interfaz
  enlaza «Documentación de la API» (`/docs`, en otra pestaña).
- **Alternativas:** Enlazar directamente al puerto de la API (8000).
- **Justificación:** El enlace funciona igual con `make dev`, con `make e2e` y con
  Docker, sin depender del puerto publicado de la API, y Swagger UI sigue sin necesitar
  internet (G4).
- **Fecha:** 2026-12-05

### G87 — Polyfills de jsdom en la configuración de Vitest
- **Decisión:** `src/test/setup.ts` añade `HTMLDialogElement.prototype.showModal/close`
  y `Element.prototype.scrollIntoView` cuando faltan (solo en entorno jsdom; las pruebas
  en entorno node no tienen `Element`).
- **Alternativas:** Que cada componente esquive la ausencia de esas funciones.
- **Justificación:** Las pruebas ejercitan el mismo camino que el navegador y los
  componentes no llevan código solo para jsdom.
- **Fecha:** 2026-12-05

### G88 — `CampoFecha` sigue con el selector nativo de fecha
- **Decisión:** `CampoFecha` conserva `<input type="date">`: el valor que se guarda y se
  envía es siempre ISO (AAAA-MM-DD).
- **Alternativas:** Un campo de texto con validación AAAA-MM-DD; mostrar el valor ISO
  junto al selector.
- **Justificación:** El selector nativo es accesible y evita validar fechas a mano. Su
  presentación depende del idioma del navegador (en un navegador en español,
  dd/mm/aaaa), pero las tablas y las exportaciones muestran siempre fechas ISO, que es
  lo que pide la especificación.
- **Fecha:** 2026-12-05

### G89 — Guion ASCII en los números negativos
- **Decisión:** `@/lib/format` sigue escribiendo los negativos con el guion ASCII «-»
  (p. ej. «-0,0013»).
- **Alternativas:** El signo menos tipográfico «−» (U+2212).
- **Justificación:** Es el mismo carácter que usan los CSV exportados, las etiquetas de
  los ejes de Plotly y lo que acepta `parseNumero` al escribir; mezclar los dos haría
  que un número copiado de la pantalla no se pudiera pegar en un campo. El «−» se
  reserva para las fórmulas.
- **Fecha:** 2026-12-05

### G90 — Ayudas de cointegración y OU en la interfaz, no en el glosario del backend (por ahora)
- **Decisión:** Las ayudas de una línea de las métricas de cointegración y OU
  (estadístico ADF/KPSS, p de MacKinnon, p ajustado, `frac_fail`, λ, vida media, σ_eq,
  Ljung–Box…) siguen en `src/tabs/Cointegracion/textos.ts` y
  `src/tabs/SpreadOU/textos.ts`. No se añaden claves a `metric_help` de `GET
  /api/glossary` en esta fase.
- **Alternativas:** Añadir esas claves al glosario del backend y leerlas con
  `selectAyudaMetrica`.
- **Justificación:** Cambiar el glosario cambia el contrato (`openapi.json`, tipos) y el
  informe HTML al final de la fase; los textos ya están revisados y probados en la
  interfaz. Queda como mejora para la fase 4, cuando el ranking necesite las mismas
  ayudas.
- **Fecha:** 2026-12-05

### G91 — Correlaciones: la pestaña 2 no muestra el periodo de prueba
- **Decisión:** `POST /api/correlations` acepta `split` (las fracciones del análisis).
  Con él, la API calcula la división sobre las fechas comunes de A y B (como el
  análisis) y corta todas las series al final de la validación; si un estudio del mismo
  par reserva una prueba que empieza antes, corta justo antes de ella. Responde `split`,
  `shown_end` y `reserved_note`. La pestaña 2 envía siempre las fracciones vigentes,
  sombrea formación, validación y la prueba reservada (sin datos) y, como defensa, no
  dibuja nada después del final de la validación del análisis vigente. Sin `split`, la
  respuesta es la de siempre (F25).
- **Alternativas:** Solo recortar en el cliente (el periodo de prueba viajaría igual por
  la red y quedaría en las herramientas del navegador); quitar las series de precios de
  la pestaña 2.
- **Justificación:** Ver los precios del periodo de prueba antes de abrir un estudio es
  justo la fuga que la división quiere impedir (F5, F44, G34). Con una pierna de
  ejecución distinta las fechas del análisis pueden diferir algo; el recorte del cliente
  con el final de la validación del análisis cubre ese caso.
- **Fecha:** 2026-12-05

### G92 — Valores críticos de ADF y Engle–Granger por inversión del p-value de MacKinnon
- **Decisión:** Los valores críticos al 1, 5 y 10 % que se muestran son los que dan
  EXACTAMENTE ese p-value con `mackinnonp` (N = 1 para ADF, N = 2 para Engle–Granger;
  `brentq` sobre el estadístico), no la tabla de muestra finita de `mackinnoncrit`.
- **Alternativas:** Seguir mostrando la tabla de `coint`/`adfuller` (de muestra finita).
- **Justificación:** El p-value que decide es el asintótico de `mackinnonp`; con la otra
  tabla podía ocurrir que el estadístico superase el valor crítico del 5 % y el p-value
  fuera menor que 0,05 (o al revés). Ahora «estadístico ≤ crítico ⟺ p ≤ α» siempre. La
  diferencia con la tabla de muestra finita es pequeña (< 0,05 en las pruebas).
- **Fecha:** 2026-12-05

### G93 — `SelectorArchivo` compartido (complementa G65)
- **Decisión:** «Subir un CSV» y «Reproducir un run_config.json» usan el mismo componente
  `SelectorArchivo` (entrada nativa oculta, botón «Elegir archivo…», estado «Ningún
  archivo elegido» / «Elegido: nombre (tamaño)»).
- **Alternativas:** Mantener la entrada nativa en una de las dos pestañas.
- **Justificación:** El texto de la entrada nativa depende del idioma del navegador
  («Choose File»); con un solo componente no vuelve a aparecer en inglés en ningún sitio.
- **Fecha:** 2026-12-05

### G94 — Números ambiguos: «10,000» se rechaza con una explicación
- **Decisión:** `parseNumero` devuelve null para un número con una sola coma seguida de
  exactamente tres cifras y una parte entera de 1 a 3 cifras («10,000», «1,500»), y
  `CampoNumero` explica cómo escribirlo sin ambigüedad (miles con punto, decimales con
  coma). «10.000», «10000», «10,5» y «0,050» siguen aceptándose.
- **Alternativas:** Seguir leyendo la coma como decimal (×1000 de error en silencio en
  México y Centroamérica); adivinar por el idioma del navegador.
- **Justificación:** Un capital de 10 USD en lugar de 10.000 USD ejecuta un backtest sin
  sentido sin ningún aviso; pedir una aclaración cuesta un segundo.
- **Fecha:** 2026-12-05

### G95 — Gráficos: eje X fijo, etiquetas cortas en móvil, PNG SINTETICO_ y locale completo
- **Decisión:** `segmentosMuestra` fija `xaxis.range` del inicio de los datos al final de
  la prueba y `Grafico` abrevia las etiquetas de los segmentos («Form.», «Valid.»,
  «Prueba») por debajo de 640 px (texto completo al pasar el cursor). En un gráfico
  SINTÉTICO, la cámara de la barra se sustituye por un botón que descarga
  `SINTETICO_grafico_laboratorio.png` con el rótulo «Datos SINTÉTICOS» en la imagen. Ese
  botón es uno solo por instancia de Plotly: con un botón nuevo en cada redibujado,
  `Plotly.react` veía la configuración cambiada, rehacía el gráfico entero (newPlot) cada
  vez y la prueba de un estudio llegó a colgar la página. El locale «es» de Plotly
  (interfaz e informe) incluye las claves de la versión instalada.
- **Alternativas:** Dejar el autorango (las etiquetas estiraban el eje años) y la
  descarga estándar (PNG sin marca). Memorizar la configuración en cada `Grafico` (no
  cubre a quien pasa `config` como objeto nuevo en cada render).
- **Justificación:** Un PNG de datos sintéticos no debe poder confundirse con datos
  históricos (§17); el resto son problemas de lectura detectados en la revisión.
- **Fecha:** 2026-12-05

### G96 — `InfoTooltip`: pulsar fija la ayuda
- **Decisión:** Un clic o un toque fija la ayuda abierta y el siguiente la cierra; el
  cursor la abre al pasar y la cierra al salir si no está fijada; con el teclado, Intro o
  Espacio alternan; Escape, perder el foco o pulsar fuera la cierran. El área táctil es
  de 24 × 24 px sin cambiar el aspecto.
- **Alternativas:** Alternar en cada clic (antes): en pantallas táctiles el toque emitía
  foco (abrir) y clic (cerrar) a la vez y la ayuda nunca se veía.
- **Justificación:** Las ayudas son la explicación de cada dato para el alumno; tienen que
  funcionar en el móvil.
- **Fecha:** 2026-12-05

### G97 — El contenido de cada pestaña está memorizado
- **Decisión:** `App` renderiza cada pestaña montada dentro de `ContenidoPestana`
  (`memo`, solo con su `id`): cambiar de pestaña cambia el `hidden` de dos paneles y no
  vuelve a renderizar las pestañas montadas.
- **Alternativas:** Desmontar las pestañas ocultas (perderían su estado, G14);
  `<Activity>` de React 19.
- **Justificación:** Con el flujo completo, cada cambio de pestaña re-renderizaba unos
  27.000 nodos (≈ 1 s con la CPU ×4). Las pestañas se actualizan igual cuando cambia lo
  que leen del store.
- **Fecha:** 2026-12-05

### G98 — Las cargas de un par nuevo son una sola familia
- **Decisión:** `cargar`, `sintetico` y `csv` se cancelan entre sí al empezar una de
  ellas, y cualquier otro cambio del par (usar, quitar, intercambiar, limpiar, aplicar un
  run_config) cancela la que esté en curso. Una respuesta que llega después se descarta.
- **Alternativas:** Comprobar una generación del par (también cambia al editar el
  análisis, y descartaría cargas legítimas).
- **Justificación:** Una carga lenta (Yahoo con reintentos) sustituía en silencio el par
  que el alumno había generado y analizado después, y borraba su análisis.
- **Fecha:** 2026-12-05

### G99 — Estado de la API vivo
- **Decisión:** Si cualquier petición falla por falta de conexión, la cabecera pasa a
  «API no disponible»; si después cualquier petición va bien, se vuelve a comprobar
  `/api/health`. Mientras dura el error, la App lo comprueba cada 15 s. Al recuperar la
  conexión se repiten las cargas de fondo que fallaron por ella (glosario, catálogos,
  estudios). Al volver a comprobar, la cabecera conserva el error hasta tener respuesta.
- **Alternativas:** Comprobar solo al cargar la página (antes); sondear siempre.
- **Justificación:** La cabecera decía «API conectada» con la API caída, y «API no
  disponible» con la API ya funcionando: mensajes contradictorios en una herramienta
  cuyo objetivo es que el alumno confíe en lo que ve.
- **Fecha:** 2026-12-05

### G100 — `make e2e` convive con otro Vite del proyecto
- **Decisión:** `scripts/e2e.mjs` arranca `vite` y `vite preview` con `--bypass-lock` y
  muestra siempre la salida de error de los procesos silenciados. `esperarUrl` da por
  terminado un proceso parado por una señal (`signalCode`), `make dev` sale en cuanto
  uno de sus dos procesos termina y avisa si el puerto de la API ya lo ocupa otra API.
- **Alternativas:** Documentar que hay que cerrar `make dev` antes de las pruebas.
- **Justificación:** Vite 8 se negaba a arrancar un segundo proceso del proyecto aunque se
  cambiaran los puertos, y el motivo quedaba oculto; `make dev` se quedaba 60 s
  esperando a un proceso ya muerto con un mensaje que no apuntaba a la causa.
- **Fecha:** 2026-12-05

### G101 — El foco del teclado no se pierde
- **Decisión:** `Boton` con `cargando` no usa el atributo `disabled` sino
  `aria-disabled` e ignora los clics (también el envío con Intro) hasta terminar.
  `DialogoConfirmacion` devuelve el foco al elemento que lo tenía al abrirse.
- **Alternativas:** Mover el foco al resultado de cada acción.
- **Justificación:** Un botón deshabilitado pierde el foco (vuelve a `<body>`) y el
  diálogo se desmontaba antes de cerrarse: quien usa el teclado o un lector de pantalla
  perdía su posición tras cada acción del flujo principal (WCAG 2.4.3).
- **Fecha:** 2026-12-05

### G102 — Límite de errores por pestaña
- **Decisión:** Cada pestaña va dentro de `LimiteError` (Error Boundary): un error al
  renderizarla muestra «Algo falló al mostrar «…»» con «Volver a intentarlo» y
  «Recargar la página»; la cabecera, el aviso educativo y las demás pestañas siguen
  funcionando. `main.tsx` envuelve la App en otro límite que muestra el aviso educativo.
- **Alternativas:** Validar la forma de cada respuesta en el cliente (queda como mejora).
- **Justificación:** Una respuesta 200 con una forma inesperada dejaba la página en
  blanco, sin el aviso obligatorio.
- **Fecha:** 2026-12-05

### G103 — Los CSV exportados neutralizan las fórmulas
- **Decisión:** Una celda de TEXTO que empieza por `=`, `+`, `-`, `@`, tabulador o
  retorno de carro lleva delante un apóstrofo (OWASP «CSV Injection»). Los números,
  también los negativos, no cambian.
- **Alternativas:** Restringir los símbolos de los CSV subidos a un patrón seguro.
- **Justificación:** Un símbolo subido como `=HYPERLINK(…)` se evaluaba al abrir el ZIP en
  Excel o LibreOffice. Los ZIP de símbolos normales no cambian (mismos bytes).
- **Fecha:** 2026-12-05

### G104 — Content-Security-Policy de la aplicación
- **Decisión:** nginx envía en `location /` (solo la interfaz) la política
  `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self'
  'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self';
  worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self';
  frame-ancestors 'none'`. `vite preview` envía la misma (`CSP_APLICACION` en
  vite.config.ts), así `make e2e` recorre el flujo completo con ella; una prueba
  comprueba que las dos coinciden.
- **Alternativas:** Sin CSP (antes); una CSP sin `'unsafe-inline'` sirviendo el informe
  desde la API en lugar de un `blob:`.
- **Justificación:** El informe abierto como `blob:` hereda la política y lleva scripts en
  línea; restringir los orígenes ya impide cargar o enviar nada fuera de este servidor.
- **Fecha:** 2026-12-05

### G105 — nginx resuelve la API en cada petición
- **Decisión:** `proxy_pass $mrlab_api` (variable) con `resolver` apuntando al DNS del
  contenedor (`MRLAB_NGINX_RESOLVER`, por defecto el primer `nameserver` de
  `/etc/resolv.conf`: 127.0.0.11 en la red de docker compose), válido 10 s.
- **Alternativas:** Un bloque `upstream` con `resolve` (nginx ≥ 1.27.3);
  `depends_on` con `restart: true`.
- **Justificación:** Con el nombre fijo, nginx guardaba la IP del backend al arrancar:
  recrear solo el backend daba 503 con los dos servicios sanos, y arrancar con el
  backend parado dejaba nginx en bucle de reinicios. Funciona con cualquier versión.
- **Fecha:** 2026-12-05

### G106 — Nota de la fuente SINTÉTICA legible
- **Decisión:** `source_note` de las series sintéticas se escribe en español legible con
  todos los parámetros efectivos («semilla 7; 1.500 sesiones desde el 2018-01-01 …
  proceso OU exacto (λ = 0,1; μ = 0; σ = 0,01; X₀ = 0) …»), sin el JSON del final.
- **Alternativas:** Formatear solo al mostrarla.
- **Justificación:** La nota no forma parte de la identidad ni del hash de la instantánea
  (`mrlab.data.cache._identity_of`) ni de `run_config.json`: cambiar su redacción no
  cambia ningún id ni la reproducción. Las instantáneas ya guardadas conservan la nota
  con la que se crearon. Los CSV de ejemplo (`examples/data/`) se regeneraron con
  `examples/generar_csv_sinteticos.py`: sus precios no cambian, solo la nota del
  `.meta.json`. Esa nota sí viaja en `notes` del activo al **subir** el CSV, así que el
  CSV de ejemplo subido de nuevo recibe otro `snapshot_id` (nunca sustituye en silencio
  a uno anterior: las instantáneas guardadas siguen reproduciéndose igual).
- **Fecha:** 2026-12-05

### G107 — La reserva de los estudios se aplica siempre en `/api/correlations` (modifica G91)
- **Decisión:** `POST /api/correlations` corta todas las series justo antes de la prueba aún
  no ejecutada de un estudio de **cualquier** par de las series pedidas (en cualquier
  orden), con o sin `split`, y responde `shown_end` y `reserved_note`; si esa prueba empieza
  antes que las fechas comunes del par, responde 400 `PERIODO_DE_PRUEBA_RESERVADO`, como el
  análisis. `split` sigue siendo opcional y solo añade el corte al final de la validación.
  `StudyStore.reserved_tests_of_pairs` lee los estudios una sola vez para todos los pares.
  El ejemplo pedagógico de la pestaña 2 envía la división por defecto (la misma que usa su
  análisis), recorta a `shown_end` (y al `chart_end` de su análisis) y sombrea la prueba
  reservada, como el explorador (si la prueba del estudio empieza antes del final de esa
  validación, el análisis del ejemplo responde 400 y la columna lo explica: G119); la
  leyenda de sus precios va debajo del gráfico. La línea
  de referencia de la correlación móvil se rotula «formación y validación: ρ» cuando hay
  recorte (antes decía «toda la muestra»).
- **Alternativas:** Hacer `split` obligatorio (rompe a quien llama a la API sin él y no
  protege las series añadidas); recortar solo en el cliente; mirar solo el par A/B.
- **Justificación:** Revisión de la fase 3 (ronda 2): el ejemplo pedía la API sin `split` y
  dibujaba hasta el final de los datos aunque el par tuviera un estudio con la prueba sin
  ejecutar. La reserva protege el periodo de prueba (F25), no depende de lo que pida el
  cliente; y las series añadidas al explorador también forman pares (matriz, correlación
  móvil y rendimientos del par elegido).
- **Fecha:** 2026-12-05

### G108 — `CampoNumero`: «2,125» solo es ambiguo si las dos lecturas caben (modifica G94)
- **Decisión:** `CampoNumero` no comprueba nada si el texto confirmado es el que el propio
  campo mostraba (entrar y salir no cambia el valor, aunque se vea redondeado). Un texto
  como «10,000» o «2,125» solo se rechaza si sus dos lecturas (coma de miles y coma
  decimal, `lecturasAmbiguas`) caben en el campo (entero, mínimo y máximo); si solo cabe
  una, se usa esa; si no cabe ninguna, se muestra el error de rango. El mensaje propone
  dos formas inequívocas («Escribe «2.125» si son miles o «2,1250» si es un decimal»;
  «10.000» o «10,0»), nunca el mismo texto ambiguo. `parseNumero` sigue devolviendo null
  para un texto ambiguo (sin contexto no se puede decidir).
- **Alternativas:** Aceptar siempre la coma decimal (vuelve el error ×1000 de G94); no
  mostrar nunca tres decimales.
- **Justificación:** Revisión de la fase 3 (ronda 2): el campo mostraba «2,125», al entrar y
  salir lo rechazaba como ambiguo y «2,125» escrito a mano no se podía introducir; la
  sugerencia proponía el mismo texto. Con el contexto del campo, en un umbral de 0 a 10
  «2,125» solo puede ser 2,125 y en una ventana entera «1,500» solo puede ser 1.500.
- **Fecha:** 2026-12-05

### G109 — Las cargas solo se cancelan si sustituyen el mismo hueco del par (modifica G98)
- **Decisión:** Cada carga del store declara los huecos que sustituye: «Cargar solo A/B» y
  «Subir un CSV» para A, B o un ejecutable, solo ese hueco; cargar dos series y generar un
  par SINTÉTICO, el par entero. Empezar una carga, o cualquier otro cambio del par (usar o
  quitar una serie: su hueco; intercambiar, vaciar, aplicar un run_config: todo), cancela
  solo las cargas en curso de los mismos huecos. Cada cancelación se añade a «Avisos de la
  última carga» («Se canceló la carga de KO para A, que seguía en curso: …») y el aviso se
  conserva al aplicar la carga que la provocó.
- **Alternativas:** Cancelar siempre toda la familia (G98: perdía en silencio «Cargar solo
  A» al subir un CSV para B); permitir cargas paralelas de una misma operación (otro
  controlador por hueco: cambia el estado de carga que leen las pestañas).
- **Justificación:** Revisión de la fase 3 (ronda 2): con la carga de A en curso, subir un
  CSV para B la abortaba sin mensaje y la cabecera quedaba «Par: ¿? / BETA». La regla de
  G98 (una carga lenta no sustituye en silencio lo que el alumno eligió después) se
  mantiene para el mismo hueco.
- **Fecha:** 2026-12-05

### G110 — Forma de las respuestas en el store y límites de errores de la cabecera y el panel lateral (complementa G102)
- **Decisión:** El store comprueba la forma mínima de cada respuesta que guarda
  (`store/forma.ts`: análisis con `config.pair` y uno de los cinco estados, backtest,
  par SINTÉTICO, cargas, CSV, estudios, prueba, salud) antes de aplicarla; si no la tiene,
  la operación termina con `RESPUESTA_INESPERADA` y un mensaje en español, y no cambia
  nada. La cabecera y el panel lateral tienen su propio `LimiteError` (`ambito="zona"`): el
  aviso educativo y las pestañas siguen debajo. El límite de toda la App
  (`ambito="raiz"`) tiene su propio texto (sin «ir a otra pestaña») y su «Volver a
  intentarlo» vacía antes el estado del laboratorio (`reiniciar`), avisándolo en el texto.
- **Alternativas:** Validar cada respuesta entera con un esquema (Zod u otra dependencia, no
  instalada; duplicaría `schema.d.ts`); solo límites, sin comprobar la forma.
- **Justificación:** Revisión de la fase 3 (ronda 2): con `/api/pairs/analyze` respondiendo
  200 «{}», la cabecera fallaba fuera de los límites de las pestañas, saltaba el límite raíz
  con cero pestañas y un texto falso («puedes ir a otra pestaña»), y reintentar volvía a
  fallar porque el dato seguía en el store. El resto de cada respuesta lo protege el
  límite de su pestaña.
- **Fecha:** 2026-12-05

### G111 — nginx: un upstream que está en /etc/hosts se usa por su IP (complementa G105)
- **Decisión:** `05-mrlab.envsh` busca el nombre de `MRLAB_API_UPSTREAM` en `/etc/hosts`
  (`MRLAB_HOSTS_FILE` en las pruebas); si está, lo sustituye por su IP (la primera IPv4; si
  no hay, la primera IPv6 entre corchetes) y lo escribe en el registro del contenedor. Los
  nombres que solo están en el DNS (el servicio `backend` de compose) siguen con
  `resolver` y `proxy_pass` con variable (G105); las IP literales no cambian.
- **Alternativas:** Volver a `proxy_pass` con el nombre fijo (pierde G105); solo
  documentarlo.
- **Justificación:** Revisión de la fase 3 (ronda 2): el `resolver` de nginx solo pregunta
  al DNS y no lee `/etc/hosts`, así que un nombre de `extra_hosts`/`--add-host` (o
  `localhost` con `--network host`), que funcionaba antes de G105, daba 503 «could not be
  resolved». Las entradas de `/etc/hosts` son fijas: resolverlas una vez al arrancar es lo
  que hace el sistema.
- **Fecha:** 2026-12-05

### G112 — El aviso de una carga cancelada nombra la elección nueva y lo que no se cargó (complementa G109)
- **Decisión:** El aviso de «Avisos de la última carga» dice qué elección canceló la carga
  y por qué, en vez de repetir los huecos de la carga cancelada: «Se canceló la carga de KO
  y PEP, que seguía en curso, porque empezó la subida del CSV para B. La serie A no se
  cargó: vuelve a elegirla si la necesitas.» Cada carga declara, además de los huecos que
  sustituye, las series que trae (`trae`: A y B en «Cargar A y B» y en el SINTÉTICO); las
  que no sustituye la elección nueva se nombran como «no se cargó». Los motivos son
  «empezó …» (otra carga), «elegiste X para A», «quitaste la serie B», «intercambiaste A y
  B», «vaciaste el par» y «cargaste una configuración guardada como par actual». Las
  enumeraciones usan comas y una sola «y» (`enumerar` de `@/lib/format`).
- **Alternativas:** Nombrar solo la intersección de huecos («sustituye B»; no dice que A
  quedó sin cargar); no cancelar la carga del par entero y aplicar solo A (cambia G109: una
  carga lenta sustituiría después, en silencio, los ejecutables que el alumno eligió).
- **Justificación:** Revisión de la fase 3 (ronda 3): con «Cargar A y B» en curso, subir un
  CSV para B avisaba «una elección posterior sustituye A y B y el ejecutable de A y el
  ejecutable de B», aunque solo sustituía B y A quedaba vacía («¿?» en la cabecera).
- **Fecha:** 2026-12-05

### G113 — `CampoNumero`: «25,000» por encima del máximo no es 25 (modifica G108)
- **Decisión:** Si un texto como «25,000» tiene una lectura de miles que no cabe en el
  campo y una lectura decimal que sí cabe pero no tiene decimales (tres ceros tras la coma:
  25), `CampoNumero` no toma 25: muestra el error de rango de la lectura de miles y cómo
  escribir la otra («"25,000" se lee como 25.000 (la coma separa los miles). Debe estar
  entre 2 y 20.000. Si quieres 25, escribe «25».»). La lectura decimal se sigue usando
  cuando tiene decimales de verdad («2,125» en un umbral de 0 a 10) y la de miles cuando es
  la única que cabe («1,500» en una ventana entera); si caben las dos, se pide aclararlo
  (G94 y G108).
- **Alternativas:** Leer siempre «x,000» como miles en los campos enteros (sin preguntar
  cuando caben las dos, contra G94); volver a rechazar como ambiguo todo «d,ddd» (G94: no se
  podía escribir «2,125»).
- **Justificación:** Revisión de la fase 3 (ronda 3): en Observaciones (2 a 20.000),
  Trayectorias, Horizonte, Ventana de la correlación móvil, Base de días o Rezagos
  máximos, «25,000» o «1,000» se tomaban en silencio como 25 o 1 (la petición salía con
  `window: 3`): el error ×1000 que G94 quería evitar. Nadie escribe 25 como «25,000» en un
  campo de conteo, y quien lo hace ve cómo escribirlo.
- **Fecha:** 2026-12-05

### G114 — Límites de la cabecera y del panel lateral: texto sin posición y reintento que borra el análisis (complementa G110)
- **Decisión:** El texto de un límite de zona dice «El aviso educativo y las pestañas
  siguen funcionando» (sin «debajo»: el panel lateral va al lado en escritorio y encima en
  un móvil). Una zona solo ofrece «Volver a intentarlo» si tiene `alReintentar`, y su
  texto dice qué hace (`textoReintento`); sin él, solo «Recargar la página», porque volver a
  dibujar con los mismos datos fallaría igual. La cabecera y el panel lateral reintentan
  con `descartarAnalisis` (nueva acción del store: borra el análisis, el backtest y la
  configuración fijada; conserva el par, los parámetros y los estudios). Además,
  `store/forma.ts` comprueba que `analysis.discard_reasons` e
  `analysis.illustrative_reasons` (si vienen) sean listas, y `problems` de la salud.
- **Alternativas:** Quitar siempre el botón de las zonas (el alumno no tendría cómo
  recuperar el panel sin recargar y perder el par); reiniciar todo el laboratorio como el
  límite raíz (pierde el par y los parámetros).
- **Justificación:** Revisión de la fase 3 (ronda 3): con un análisis cuyo
  `discard_reasons` no era una lista, el panel lateral decía «Las pestañas siguen
  funcionando debajo» (estaban al lado) y su «Volver a intentarlo» repetía el mismo error.
- **Fecha:** 2026-12-05

### G115 — Pestaña 2: el corte de un estudio pendiente se sombrea y se rotula como tal (complementa G91 y G107)
- **Decisión:** `POST /api/correlations` devuelve `reserved_study` (id, nombre, par del
  estudio con las etiquetas de `symbols`, inicio y fin de su prueba) cuando el corte lo
  impone la prueba pendiente de un estudio, y `reserved_note` nombra ese par. La interfaz
  (explorador y ejemplo pedagógico) pasa ese corte a `segmentosMuestra(split, desde,
  corte)`: la formación y la validación se sombrean solo hasta el último dato mostrado y la
  prueba reservada empieza en la del estudio (o en la de la división, si es antes) y llega
  hasta la última de las dos. n, la ρ de referencia y las descripciones dicen «hasta el
  AAAA-MM-DD» y nombran el estudio, en vez de «formación y validación».
- **Alternativas:** Cortar el sombreado y el eje X en `shown_end` (la prueba reservada
  dejaría de verse sombreada, contra 8.3 de CONVENCIONES y F25); deducirlo en el cliente
  comparando `shown_end` con la división (no sabría qué estudio ni desde cuándo).
- **Justificación:** Revisión de la fase 3 (ronda 3): con un estudio 50/20/30 pendiente
  (del par o, desde G107, de una serie añadida), los datos terminaban bien antes de su
  prueba, pero se sombreaba «Validación» un tramo sin datos, «Prueba (reservada)» empezaba
  en la fecha de la división del análisis, la nota y la descripción daban dos periodos de
  prueba distintos y n y la ρ se rotulaban «de formación y validación».
- **Fecha:** 2026-12-05

### G116 — Etiquetas de los segmentos que no caben en su franja (complementa G95 y G115)
- **Decisión:** `Grafico` mide su ancho y aplica `formasEtiquetasPeriodo`/
  `ajustarEtiquetasPeriodo` (`@/lib/plotly`): por debajo de 640 px abrevia las etiquetas de
  los segmentos (G95) y, si el eje X tiene el rango fijado en fechas (`segmentosMuestra`),
  cada etiqueta debe caber entre el inicio de su segmento y el de la siguiente (estimación
  de 6,5 px por carácter de 11 px más 6 px de separación). Si no cabe, se abrevia; si ni
  abreviada cabe, se oculta. La última (la prueba reservada) siempre se dibuja. Las ocultas
  se nombran debajo del gráfico con su color: «Franja sin rótulo por falta de espacio: ▮
  Validación». El gráfico solo se vuelve a dibujar cuando cambia la forma de alguna
  etiqueta, no en cada píxel de ancho.
- **Alternativas:** Desplazar en vertical las etiquetas que se pisan (el margen superior es
  de 28 px, 8 o 24 en el ejemplo pedagógico, y la segunda fila se cortaba o tapaba la barra
  de Plotly); medir las etiquetas ya dibujadas y volver a dibujar (dos dibujos por cambio y
  sin forma de probarlo en jsdom); omitir siempre la etiqueta de validación con un corte
  (sobra en escritorio, donde cabe).
- **Justificación:** Revisión de la fase 3 (ronda 4): con el corte de G115 y la división por
  defecto, la validación sombreada dura unos 7 meses; a 390 px «Valid.» era más ancha que su
  franja y se leía «ValidPrueba» en los precios base 100, la correlación móvil y los
  rendimientos de la pestaña 2.
- **Fecha:** 2026-12-05

### G117 — El ejecutable de una serie pertenece a esa serie (complementa D1, A2 y G109)
- **Decisión:** Cargar, subir o elegir otra serie A (otro proveedor o símbolo) quita el
  ejecutable de A (`execA`) y lo avisa en «Avisos de la carga de las series»: «Se quitó el
  ejecutable ETFPROXY elegido para IDXA: elige uno para OTRAACCION si lo necesitas.» Quitar
  la serie A lo quita también («Se quitó también el ejecutable SPY elegido para KO.»). Igual
  con B y `execB`. Volver a cargar el mismo activo (otras fechas) lo conserva, y un
  ejecutable elegido cuando A estaba vacía se conserva al cargar A. Al empezar una carga de
  A se cancelan las cargas de `execA` en curso (eran para la A anterior) con el aviso de
  G112; una carga de `execA` que empieza después no cancela la de A. Además, si una serie
  ejecutable tiene ejecutable, «Par actual» muestra el aviso de riesgo de base («se analiza
  una serie y se opera otra»), como con un índice.
- **Alternativas:** Conservar el ejecutable y pedir confirmación (un paso más en cada
  cambio de serie, y la carga de la nueva A ya es una elección explícita); que cada carga de
  A sustituya los huecos A y `execA` también a efectos de G109 (elegir el ejecutable mientras
  carga la nueva A cancelaba esa carga).
- **Justificación:** Revisión de la fase 3 (ronda 4): tras operar el índice IDXA con
  ETFPROXY, subir otra serie A dejaba ETFPROXY como ejecutable de la nueva A; el análisis
  y el backtest operaban un instrumento elegido para otra serie y desaparecía el aviso de
  riesgo de base (§17: no sustituir un instrumento en silencio).
- **Fecha:** 2026-12-05

### G118 — Los avisos de cada carga se ligan a los huecos que trajo (complementa G109 y G112)
- **Decisión:** El store guarda los avisos y errores de cada carga con los huecos del par
  cuyas series trajo (`registrarCarga`): un cambio que sustituye unos huecos quita solo los
  avisos de esos huecos y conserva los de las series que siguen en el par, aunque otra
  carga termine después. En «Cargar A y B», cada error va con la serie que no se cargó (se
  va al cargarla). Intercambiar A y B mueve los avisos con su serie; cargar un par entero,
  generar uno SINTÉTICO, vaciar el par, aplicar un `run_config` o reiniciar los reinician.
  El título pasa de «Avisos de la última carga» a «Avisos de la carga de las series».
- **Alternativas:** Añadir en vez de reemplazar cuando la carga es de un solo hueco (los
  avisos de la serie sustituida se quedaban para siempre); volver a impedir dos cargas a la
  vez (G98, cambiado por G109).
- **Justificación:** Revisión de la fase 3 (ronda 4): con «Cargar solo A» y la subida de un
  CSV para B a la vez, la que terminaba después sustituía la lista entera y se perdían los
  avisos de B (p. ej. «Los datos se tratan como SINTÉTICOS aunque el formulario declaraba
  datos históricos»), que solo se ven ahí.
- **Fecha:** 2026-12-05

### G119 — Ejemplo pedagógico: cada par por separado y la prueba reservada explicada (complementa G29, G107 y G115)
- **Decisión:** El ejemplo de la pestaña 2 prepara los dos escenarios por separado
  (`Promise.allSettled`): si falla uno, el otro se muestra; si fallan los dos, un solo
  mensaje con «Reintentar». En cada par, la correlación y el análisis también fallan por
  separado. Si el análisis responde 400 `PERIODO_DE_PRUEBA_RESERVADO` (un estudio pendiente
  cuya prueba empieza antes del final de la validación por defecto), la columna muestra la
  correlación y los gráficos recortados con la prueba del estudio sombreada (G115) y, en
  vez de cointegración y OU, un aviso propio: qué estudio, desde cuándo, que el análisis
  usaría ese periodo, y que se pruebe con otra semilla o se ejecute la prueba del estudio en
  «6. Backtest y riesgo». No muestra el mensaje de la API (habla de rangos y de
  `POST /api/studies/…/test`, que el ejemplo no ofrece).
- **Alternativas:** Pedir el análisis con un rango que termine antes de la prueba del
  estudio (otra división que la del explorador y la del análisis del par, contra G107);
  ocultar la columna (no se vería por qué).
- **Justificación:** Revisión de la fase 3 (ronda 4): con un estudio 50/20/30 pendiente
  sobre uno de los pares, `/api/correlations` cortaba bien pero el análisis respondía 400 y,
  con `Promise.all`, el ejemplo fallaba entero (también la columna sin estudio); el recorte
  que describían G107, G115 y la guía nunca se veía.
- **Fecha:** 2026-12-05

### G120 — Límites de errores: detalle en español y foco tras reintentar (complementa G102, G110 y G114)
- **Decisión:** `LimiteError` describe el fallo en español según su tipo («Qué falló: un
  dato no tenía la forma que la interfaz esperaba (por ejemplo, faltaba un campo).» para un
  `TypeError`; un `ApiError` ya trae su mensaje en español) y deja el mensaje original del
  navegador, en inglés, dentro de un `<details>` plegado («Mensaje técnico del navegador
  (en inglés), para informar del fallo», con `lang="en"`). Tras «Volver a intentarlo», si el
  foco se perdió (el botón desaparece con el mensaje y el panel lateral sin análisis no
  dibuja nada), pasa a `idFoco` (por defecto `#contenido`, el área de trabajo, la misma
  que usa «Saltar al contenido»).
- **Alternativas:** Dejar el mensaje solo en la consola (quien informa del fallo no lo
  encuentra); anunciar el reintento con `role="status"` sin mover el foco (el foco seguía en
  `<body>`); mover el foco al botón «Analizar el par» (está en otra pestaña).
- **Justificación:** Revisión de la fase 3 (ronda 4): el aviso en español terminaba con
  «Detalle: Cannot read properties of undefined (reading 'texto')» (CONVENCIONES §1), y con
  el teclado, tras reintentar en el panel lateral, el foco caía en `<body>` (WCAG 2.4.3, lo
  que G101 quería evitar).
- **Fecha:** 2026-12-05

### G121 — La pestaña 2 divide las mismas fechas que el análisis, también con ejecutables (complementa G91, G107 y G115)
- **Decisión:** `POST /api/correlations` acepta `exec_a` y `exec_b` (los ejecutables del par,
  los mismos que en `/api/pairs/analyze`). No entran en la matriz: con `split`, la división se
  calcula sobre las fechas comunes de A, B y esos ejecutables, limpios igual que en el
  análisis (`clean_series`), y todo se corta al final de esa validación. El explorador de la
  pestaña 2 los envía siempre que el par los tenga.
- **Alternativas:** Que la interfaz recortara a `chart_end` del análisis (las cifras de la
  API, ρ, n y la matriz, seguirían incluyendo la prueba); enviar la fecha de corte desde el
  cliente (dos fuentes de verdad para la misma división); incluir los ejecutables en la matriz
  (no se pidieron).
- **Justificación:** Revisión de la fase 3 (ronda 4): con un ejecutable (proxy) de menos
  historia que A y B, `/pairs/analyze` dividía las fechas comunes de A, B y el ejecutable,
  pero `/correlations` solo las de A y B. Los 240 días de la prueba del análisis entraban en
  ρ, n y la matriz de la pestaña 2, y la nota y el sombreado daban otra prueba distinta de la
  de las pestañas 3 a 6 (fuga del periodo de prueba, §17).
- **Fecha:** 2026-12-06

### G122 — Cierre de la revisión de la fase 3: avisos por serie, cargas de ejecutable, etiquetas medidas y foco (complementa G116, G117, G118 y G120)
- **Decisión:**
  1. «Cargar A y B» reparte sus avisos como sus errores: el que nombra «A» (y no «B») va con
     el hueco A, el que nombra «B» con el B, y solo los demás (p. ej. la fecha de fin
     posterior a hoy) con los dos. Al sustituir A desaparece el aviso de la A anterior.
  2. Cargar o subir una nueva A (o B) que cambia de activo cancela, con aviso, la carga en
     curso de su ejecutable (`cambiarPar` recibe los huecos de `sustituirSerie`, como
     `usarSerie` y `quitarSerie`). El resultado ya no depende de qué carga termina antes.
  3. Las etiquetas de las franjas se miden con su fuente (canvas `measureText`, la misma
     familia que dibuja Plotly). Solo sin canvas (jsdom) se estiman por lo alto (6,5 px por
     carácter).
  4. Si «Volver a intentarlo» vuelve a fallar, el foco pasa al primer botón del nuevo
     mensaje; si sale bien, sigue G120.
- **Alternativas:** Que la API devolviera los avisos por serie (cambio de contrato para un
  caso que el texto de los avisos ya resuelve: siempre nombran la serie entre «»); calibrar
  la estimación a ~5 px por carácter (falla con letras anchas como «M» o «W»); dejar el foco
  en `<body>` tras un fallo repetido.
- **Justificación:** Revisión de la fase 3 (ronda 4): tras sustituir A seguía el aviso
  «SINT-…-A es una serie SINTÉTICA»; el ejecutable elegido con la A anterior en pantalla se
  quedaba en la nueva A según el orden de las respuestas; a 360 px, con la división por
  defecto, «Valid.» (28,5 px reales) se ocultaba en una franja de 43 px; y con un fallo que se
  repite el teclado perdía su posición (WCAG 2.4.3).
- **Fecha:** 2026-12-06

## Fase 4: ranking, avance por ventanas, recalibración y umbrales

Decisiones H1–H36 del diseño de la fase 4, las que se tomaron al implementar el núcleo del
backend (H37–H39), las de la API (H40–H43; las concreciones de la API van además dentro de
H12, H13, H20, H21, H23, H24, H25, H28, H29, H33 y H36) y las de la interfaz (H44–H51). Cada apartado «Concreción al implementar» fija lo que el diseño dejaba
abierto: límites, nombres visibles, textos y reglas de validación del código. Terminología
(H17): el avance por ventanas (walk-forward) tiene «ventanas de estimación» y «tramos de
evaluación»; «prueba» es solo el periodo reservado de la división (y, como siempre, una
prueba estadística como ADF o Engle–Granger).

### H1 — Familia BH del ranking (complementa E4 y A8)
- **Decisión:** en la familia del ranking entra cada par con Engle–Granger calculado y, en las
  dos direcciones, estadístico finito y p finito en [0, 1]: 2 pruebas por par, en orden
  canónico (series ordenadas por `(proveedor, símbolo)`, pares `(i, j)` con i < j y
  `[p(A sobre B), p(B sobre A)]`). Los ⛔ con Engle–Granger calculado entran (la hipótesis se
  probó) y siguen ⛔ por la precedencia E6. Quedan fuera, listados en `family.excluded` con su
  motivo: los ⛔ sin Engle–Granger, los colineales (estadístico −∞), los p no calculables
  (`P_NO_CALCULABLE`), los pares cuyo cálculo lanzó una excepción numérica
  (`CALCULO_NO_POSIBLE`, H35), los pares con la prueba reservada y los pares con una serie no
  cargada. En el ranking la dirección es siempre automática (`analysis.direction = None`). BH
  por defecto y BY con `fdr_method = "by"`; el p ajustado sale de `adjust_pvalues` (probado
  contra `multipletests`). El estado usa el p ajustado de la dirección elegida frente a
  `alpha_level` (A8). El filtro de correlación no saca pares (G30) y los «supuestos dudosos»
  siguen dentro (su Engle–Granger se calculó).
- **Alternativas:** incluir los colineales con p = 0; excluir los «supuestos dudosos»; corregir
  solo por pares.
- **Justificación:** un p = 0 por colinealidad no es una prueba (E10, O8) y regalaría un puesto
  a todos los colineales; las demás hipótesis sí se probaron, y sacarlas bajaría m a
  posteriori. Lo que la familia garantiza cuando los pares comparten serie está en H39.
- **Concreción al implementar:**
  - Códigos de exclusión visibles: `SIN_ENGLE_GRANGER` (el mensaje lista los códigos de causa
    del par), `SERIES_COLINEALES`, `P_NO_CALCULABLE`, `CALCULO_NO_POSIBLE`,
    `PERIODO_DE_PRUEBA_RESERVADO` y `SERIE_NO_CARGADA`. Un par con la prueba reservada sale a
    la vez en `family.excluded` (para que la cabecera lo cuente) y en `not_evaluated`.
  - `FamilyBlock.n_rejected` cuenta PRUEBAS con p ajustado ≤ `alpha_level` y
    `n_pairs_rejected` cuenta PARES cuya dirección elegida lo cumple. La cabecera termina con
    «Rechazos con p ajustado ≤ 5 %: 14 pruebas (7 pares).».
- **Fecha:** 2026-12-06

### H2 — Dos pasadas sin repetir el análisis
- **Decisión:** la pasada 1 analiza cada par con `analyze_pair` (m = 2). Con la familia ya
  formada, `apply_evidence_family(analysis, family_pvalues)`, pública, solo vuelve a decidir la
  evidencia con las listas que guarda `PairAnalysis` (`_status_causes`, `_discards`,
  `_warnings_base`); el resultado coincide campo a campo con
  `analyze_pair(family_pvalues=…)`. La dirección (elegida con el p sin ajustar; BH es
  monótono) y el OU (O7 usa el p sin ajustar) no cambian. Después se simula la validación
  solo de los clasificados.
- **Alternativas:** dos análisis completos (el doble de tiempo); una pasada «solo
  Engle–Granger» replicada (frágil: `ConfigError` si los p no coinciden bit a bit).
- **Justificación:** medido al diseñar la fase 4: 58 ms para volver a decidir la evidencia de todos los
  pares frente a unos 70 s para repetir el análisis.
- **Concreción al implementar:**
  - `apply_evidence_family` devuelve un objeto nuevo (no modifica la entrada), conserva
    `analysis.config` (no reescribe `config.fdr_family`) y vuelve a aplicar los descartes
    tardíos añadidos con `add_discard_reasons`.
  - Nombres internos: `family_order(pairs, own=None)` en `stats/multitest.py` (la lista
    canónica, o con el par `own` delante) y `backtest_input(analysis, z, exec_prices, legs,
    origin, *, segment)` en `analysis/runner.py`, que recibe las piernas operadas porque
    `LegSpec` necesita su símbolo y su clase de activo.
- **Fecha:** 2026-12-06

### H3 — División común del universo
- **Decisión:** las fechas de corte del universo son las de la división (60/20/20 por defecto)
  sobre la intersección de las fechas de todas las series de análisis y de sus ejecutables,
  limpiadas sin rellenar (G121). `analyze_pair(cut_dates=…)` construye la división de cada par
  sobre su índice alineado final (`split_from_cut_dates`) y la verifica con
  `check_frozen_split`. La `frozen_split` completa de la configuración de cada fila (con la
  prueba común) sale de `pair_final_index`, que comparte con `analyze_pair` el código de la
  alineación con ejecutables (`_align_with_exec`). Si la intersección no llega a
  `ceil(min_train_obs/fracción de formación)` fechas (834 con los valores por defecto):
  `UNIVERSO_SIN_HISTORIAL_COMUN`, que nombra la serie (de análisis o ejecutable) que empieza
  más tarde y la que tiene menos fechas.
- **Alternativas:** una división por par; construir la división fuera de `analyze_pair`
  duplicando la alineación.
- **Justificación:** periodos comparables entre filas, una sola prueba común reservada para
  todo el universo y la base de la cartera (P1). El índice final de un par solo existe dentro
  de `analyze_pair`.
- **Concreción al implementar:**
  - `CutDates(train_end, validation_end)`: con `validation_end < train_end`, `ConfigError
    DIVISION_INVALIDA`. `CutDates.from_split` usa `validation_end = train_end` cuando la
    división no tiene validación. `cut_dates` y `frozen_split` a la vez:
    `DIVISION_INCOHERENTE`.
  - Con `cut_dates`, si la intersección con los ejecutables no deja ninguna fecha ≤
    `train_end`, el par queda ⛔ `DATOS_INSUFICIENTES` con un mensaje que cita `train_end` y
    el mínimo.
- **Fecha:** 2026-12-06

### H4 — Clasificados, descartados y no evaluados (precisa R1)
- **Decisión:** un par está clasificado si su estado final es ✅ con la familia del universo y
  tiene `strategy_allowed` (OU válido según O7 y ningún código de `STRATEGY_BLOCKING_CODES`).
  Las razones no bloqueantes (vida media fuera de [1, 126], filtro de correlación,
  `COSTES_SUPERAN_BRUTO` tras la validación) lo mantienen en la tabla con la marca «solo
  ilustrativo» y sus motivos (O5a). Los demás pares evaluados, ⛔ incluidos, van a
  descartados con su estado y todas sus causas (E6). Los pares con la prueba reservada son
  «no evaluados».
- **Alternativas:** mandar a descartados cualquier par con alguna razón de descarte.
- **Justificación:** coherente con O5a y A1: el panel del par y la tabla del ranking no se
  contradicen.
- **Fecha:** 2026-12-06

### H5 — Fórmulas de R1 completadas
- **Decisión:**
  - Coste ida y vuelta en unidades del spread, sin préstamo ni financiación (dependen de la
    duración): spread logarítmico `C_X = 2·[(c + s_y) + |β|·(c + s_x)]`; spread en precios
    `C_X = 2·[(c + s_y)·P_y + |β|·(c + s_x)·P_x]`, con los últimos precios de formación
    (MATEMATICAS §15.4).
  - La vida media se puntúa en la unidad del par (`ou.time_unit`).
  - Un dato que falta da 0 en su parte, con una nota: `frac_fail = None` («sin ventanas
    evaluables»), `cv_lambda = None` (la mitad de s_calidad_ou) y Sharpe `None` («sin
    operaciones en validación» o «sin variación del capital en validación»).
  - Orden total: puntaje descendente, después p ajustado del universo ascendente y después
    los símbolos.
  - Pesos ≥ 0, finitos y que suman 1 ± 1e-9 (si no, `PESOS_INVALIDOS`); por defecto los de R1.
  - La API devuelve cada sᵢ con sus entradas y su nota: el cliente puede recalcular el
    puntaje con otros pesos sin relanzar el cálculo.
- **Alternativas:** normalizar los pesos en silencio; excluir del ranking los pares con datos
  que faltan.
- **Justificación:** sin información no hay premio. El orden debe ser total para exportar
  byte a byte.
- **Concreción al implementar:**
  - Con spread en precios, `P_y` y `P_x` son los últimos precios de formación (`train_end`)
    de las series de ANÁLISIS, para que el coste esté en las mismas unidades que σ_eq. El
    slippage se elige por la clase de activo de la pierna que de verdad se opera (el
    ejecutable, si lo hay). Con spread logarítmico no se usan precios.
  - Desempate final: tras el puntaje y el p ajustado, `(símbolo A, símbolo B)` en mayúsculas
    y después `pair_key` (`proveedor:SÍMBOLO|…`), para que el orden sea total aunque dos
    series de proveedores distintos compartan símbolo.
  - `ValidationSummary` lleva además `net_pnl` y `total_costs` solo como información: nunca
    entran en el puntaje ni en el orden.
- **Fecha:** 2026-12-06

### H6 — Validación del ranking con umbrales uniformes
- **Decisión:** s_validación usa los mismos `StrategyParams` para todos los pares (por defecto,
  los de §7.1 de la especificación), que se registran en `UniverseRankConfig`. El ranking
  nunca ejecuta una rejilla y un ajuste por par nunca vuelve a entrar en él. Si los umbrales
  salen de una rejilla, `UniverseRankRequest.threshold_tuning` lo declara: se guarda en
  `UniverseRankConfig` fuera de `ranking_hash` y el servidor genera la nota de la cabecera y
  del LEEME con el par del registro: «Umbrales de la rejilla: los umbrales de la estrategia
  (iguales para todos los pares) se eligieron con la validación de KO/PEP (K = 20). En este
  ranking la validación de ese par es optimista; para los demás pares la validación no se usó
  en el ajuste, pero los umbrales no son los de partida.» (con «, y después se editaron a
  mano» si procede, H33).
- **Alternativas:** partir la validación en dos (unas 150 observaciones por mitad y muy pocas
  operaciones); quitar el componente de validación; un aviso solo en el cliente.
- **Justificación:** §8.1 frente a R1: separa el ajuste del puntaje sin cambiar R1, y el aviso
  queda en el ZIP.
- **Fecha:** 2026-12-06

### H7 — Columna «Prueba» del ranking (precisa R1; conforme con F2, F24, F25 y F44)
- **Decisión:** la columna solo lee el registro de estudios del mismo par (también los
  eliminados) cuya prueba se solapa con la prueba común del universo: «sin estudio»,
  «pendiente», «ejecutada (limpia)» o «ejecutada (contaminada: motivo)». No muestra métricas,
  no se puede ordenar, no entra en el puntaje y lleva el aviso «Elegir pares mirando la prueba
  es optimizar sobre la prueba (§17).». El ranking nunca ejecuta la prueba. Un par con un
  estudio pendiente cuya prueba se solapa con el rango del ranking queda «no evaluado»
  (`PERIODO_DE_PRUEBA_RESERVADO`) y no se analiza. La reserva se aplica antes del cálculo y
  otra vez al terminar, porque un ranking tarda minutos.
- **Alternativas:** ejecutar la prueba en el ranking (viola F2 y F44); quitar la columna;
  mostrar métricas reproducidas con `replay_test`.
- **Justificación:** mostrar la prueba junto a una tabla ordenada invita a elegir mirándola
  (§17). Las métricas ya están en el estudio (pestaña 6).
- **Concreción al implementar:**
  - Con varios estudios del par: contaminada > ejecutada (limpia) > pendiente > sin estudio;
    dentro de un mismo estado gana la prueba más antigua. Solo cuentan los estudios cuya
    prueba se solapa con la prueba común del universo. Una prueba pendiente que un estudio más
    antiguo ya mostró como formación o validación (F44) se rotula «pendiente en el estudio X
    (no reservada: el estudio Y ya mostró ese periodo como formación o validación)».
  - «Ejecutada» significa `Study.test_viewed`. Los estudios eliminados (que se conservan en
    `eliminados/`) siguen contando como ejecutada o contaminada y su etiqueta añade
    « (eliminado)»; un estudio eliminado con la prueba pendiente ya no cuenta.
  - Sin registro de estudios (`studies = None`, solo en pruebas y uso interno), todas las
    filas dicen «sin registro de estudios: la prueba sigue sin usar en este ranking». Si la
    división no deja prueba común: «sin prueba común: la división del ranking no deja periodo
    de prueba fuera de muestra».
  - Segunda reserva: `family.reserved_after` solo lista los pares que estaban en la familia
    (la familia no se recalcula, y la cabecera dice «m incluye 1 par que se reservó durante el
    cálculo; su fila no se muestra.»). Un par reservado que ya estaba fuera de la familia
    conserva su exclusión original en `family.excluded` y pasa también a `not_evaluated`, que
    se reordena en el orden canónico de los pares.
  - Tras la segunda reserva, las filas clasificadas que quedan se renumeran y se actualiza
    `selection_record.rank`; `selection_record.n_pairs` y `ranking_hash` no cambian, porque
    la familia tampoco.
  - Mantenimiento: `finalize` hace una sola lectura de los estudios con nombres privados de
    `studies.py` (`_StoredStudy`, `_files_lock`, `_studies_by_pair`, `_pending_tests`,
    `_shown_by_older`), solo para leer. Un cambio de `studies.py` debe conservarlos u ofrecer
    un equivalente público de solo lectura.
- **Fecha:** 2026-12-06

### H8 — Configuración del ranking con hash propio
- **Decisión:** `UniverseRankConfig` (`schema_version = 1`) guarda las series ordenadas por
  `(proveedor, símbolo)` y fijadas a su instantánea, cada una con su ejecutable; `analysis`,
  `strategy`, `costs`, `weights`, las fechas de corte comunes (`universe_start`, `train_end`,
  `validation_end`, `universe_end`) y `data_origin`. `ranking_hash` es el SHA-256 del JSON
  canónico de esa identidad, sin `code_version`, `series_meta` ni `threshold_tuning`.
  Exportación ZIP determinista de 6 archivos (I4). Se reproduce con
  `POST /universe/rank/replay` (H29).
- **Alternativas:** meter el universo en `RunConfig`.
- **Justificación:** el ranking no es un par. El hash no depende del orden de las series en la
  petición.
- **Concreción al implementar:**
  - `ranking_identity` ordena las series aunque se llame directamente, así que el hash es
    invariante al orden en cualquier llamada; los campos de `HASH_OMIT_IF_NONE` nulos se
    omiten (H10).
  - `ranking_config.json`: sangría 2, claves ordenadas, `ensure_ascii=False` y salto de línea
    final; los campos nulos de `HASH_OMIT_IF_NONE` y `threshold_tuning` nulo se omiten, como
    en `run_config.json`.
  - Orden de los archivos del ZIP: `LEEME.txt`, `ranking.csv`, `descartes.csv`,
    `familia_fdr.csv`, `no_evaluados.csv` y `ranking_config.json` (columnas en las constantes
    `*_COLUMNS` de `reporting/ranking_export.py`).
  - El LEEME y los CSV no llevan el hash del ranking ni los identificadores de las
    instantáneas: solo `ranking_config.json`. Así, una instantánea nueva con los mismos
    precios de formación y validación solo cambia el nombre del ZIP y `ranking_config.json`.
  - `descartes.csv` no tiene columna de vida media (§17: el OU de un descarte puede no ser
    válido); `ranking.csv` sí, porque todas sus filas tienen un OU válido.
  - `no_evaluados.csv` lista primero los pares reservados (también los reservados durante el
    cálculo, con su nota) y después los excluidos por `SERIE_NO_CARGADA`.
  - Exportar con otros pesos: `result.weights` sigue siendo el juego de pesos del cálculo,
    mientras `config.weights` y `ranking_hash` pasan a ser los aplicados; el nombre del ZIP
    usa el hash de los pesos aplicados y el LEEME muestra los dos juegos con la nota «pesos
    aplicados distintos de los del cálculo: el orden y los puntajes de este archivo usan los
    pesos aplicados (los componentes s₁…s₆ son los del cálculo; no se recalculó nada).».
- **Fecha:** 2026-12-06

### H9 — Familia del ranking en el análisis de un par (complementa E4)
- **Decisión:** `AnalysisConfig.fdr_family = {ranking_hash, pvalues}`, con el par propio en
  las posiciones 0 y 1 y como mucho 870 valores. `analyze_pair` la usa si no recibe
  `family_pvalues`. Si los p propios no coinciden con los del par: 400
  `FAMILIA_FDR_NO_COINCIDE`. Solo se adjunta a las filas dentro de la familia (`in_family`);
  las excluidas (colineal, ⛔ sin Engle–Granger, `P_NO_CALCULABLE`, excepción numérica) se
  abren con m = 2, que es el estado con que salieron del ranking. La tabla muestra el p
  original y el p ajustado del universo lado a lado (§4.3) y el p con m = 2 va en «Detalle».
  El store la quita, con aviso, al cambiar el análisis o el par. Entra en el hash solo si no
  es nula (H10).
- **Alternativas:** solo un banner (dos estados del mismo par en pantalla); `fdr_family` con
  el hash del ranking pero sin los p (no se podría reproducir sin el ranking).
- **Justificación:** el estado de la pestaña 3 y el del estudio coinciden con el del ranking:
  un par elegido en un universo debe corregirse por ese universo.
- **Concreción al implementar:**
  - `FdrFamily` se valida a sí misma (`CONFIGURACION_ANALISIS_INVALIDA`): `ranking_hash` de 64
    caracteres hexadecimales en minúscula; `pvalues`, una tupla de longitud par entre 4 y 870
    (`MIN_FAMILY_PVALUES`, `MAX_FAMILY_PVALUES`) con valores en [0, 1]. Expone
    `n_pairs = len(pvalues)/2`.
  - Los p propios se comparan con `np.allclose(rtol=1e-9, atol=1e-12)` en las posiciones 0 y 1
    (`[A sobre B, B sobre A]`), antes de `eg_decision`.
  - `FAMILIA_FDR_NO_COINCIDE` también se lanza para el parámetro `family_pvalues` (el mensaje
    nombra `family_pvalues` en lugar de `analysis.fdr_family`) y en `apply_evidence_family`
    sobre un par sin Engle–Granger (⛔ antes de las pruebas). `details = {campo, recibido,
    esperado}`.
  - `row_family` no adjunta familia cuando la familia tiene menos de 2 pares: `FdrFamily`
    necesita al menos 4 p, y con un solo par m = 2 ya es su propia familia.
- **Fecha:** 2026-12-06

### H10 — Campos nuevos fuera del hash cuando son nulos (complementa I5a)
- **Decisión:** `HASH_OMIT_IF_NONE = {analysis.fdr_family, strategy.beta_recalibration}`: se
  omiten del hash y de `run_config.json` cuando son `None`. `threshold_tuning` y
  `selection_record` (procedencia, `PROVENANCE_FIELDS`) van en `HASH_EXCLUDED` y también se
  omiten de `run_config.json` si son nulos. `SCHEMA_VERSION` sigue en 2. Regla: los campos de
  esa lista no pueden cambiar su valor por defecto.
- **Alternativas:** esquema v3 con migración de estudios y archivos (I5a); poner todo en
  peticiones aparte.
- **Justificación:** los `run_config.json`, los estudios y los fixtures de la fase 3 siguen
  verificando sin migrar nada (prueba).
- **Concreción al implementar:**
  - Solo el hash y `run_config.json` omiten los campos nulos. Las respuestas JSON de la API
    (volcados de pydantic) y los archivos de estudios guardados los llevan como `null`
    explícito.
  - Además de los dos fixtures previstos, la prueba usa `run_config_fase3_estudio.json` y
    `run_config_fase3_analisis_cointegrado.json` (las configuraciones de los fixtures del
    frontend escritas con `run_config_bytes` de la fase 3) y `estudio_fase3_con_prueba.json`
    (el estudio del frontend con una ejecución de la prueba y su `hash_with_test` de la fase
    3), y comprueba que siguen dando el mismo hash que los fixtures del frontend.
- **Fecha:** 2026-12-06

### H11 — Ranking secuencial, estimado y de uno en uno
- **Decisión:** el ranking corre en un solo hilo dentro del trabajo, con una caché de
  integración por activo (solo acierta con la misma formación exacta) y, opcionalmente, la
  estabilidad del OU diferida a los clasificados. Sin pool de procesos en la v1. Coste
  medido al diseñar la fase 4 ≈ 1,1·10⁻⁴ s × n por par (n = observaciones del par): 66 s con
  n = 1.500, 108 s con 2.520 y 190 s con 4.000 para 435 pares. El cliente estima la duración
  antes de lanzar y, por encima de 120 s, pide confirmación con la duración y sugiere acortar
  el rango o reducir series. Un ranking a la vez (`RANKING_EN_CURSO`, comprobado y encolado
  bajo el lock del `JobManager`, H36), de modo que uno de los 2 trabajadores queda libre.
  Como mucho 10 resultados de ranking en memoria (≈ 0,8 MB cada uno).
- **Alternativas:** `ProcessPoolExecutor(4)` (divide el tiempo entre ≈ 3,5); hilos (más
  lentos: el GIL y BLAS compiten); recortar el rango automáticamente.
- **Justificación:** el pool es frágil en Windows, en Docker y con la cancelación, y el caso
  extremo (30 series, más de 2.800 sesiones) es raro en el uso educativo. Es el primer
  cambio pendiente si los universos de la guía superan 120 s.
- **Concreción al implementar:**
  - La clave de la caché de integración es un resumen del contenido (SHA-256 de las fechas y
    los valores, más el símbolo, el tipo de spread, α, `maxlag`, el tipo de dato y la
    longitud) en lugar del `snapshot_id`: equivale para series fijadas y también sirve para
    series sin instantánea. Interfaz: `IntegrationCache.integration(series, symbol, *,
    spread_type, alpha, maxlag)`, con los contadores `hits` y `misses`.
  - La estabilidad del OU diferida se completa con `complete_ou_stability(analysis)`, que
    modifica y devuelve el mismo análisis.
- **Fecha:** 2026-12-06
- **Modificada por:** H42 (memoria medida de los resultados retenidos: ≈ 2 MB cada uno con
  30 series, no 0,8 MB).

### H12 — `JobOut.result` discriminado por `kind` (modifica F41)
- **Decisión:** `JobOut.result` es una unión discriminada `CompareResult | RankingResult |
  WalkForwardResult` por el campo `kind` (`"comparacion"`, `"ranking"`,
  `"avance_por_ventanas"`); `CompareResult` gana `kind`.
- **Alternativas:** seguir con la unión evaluada en orden (medido: un resultado con `items` se
  convertía en `CompareResult` y perdía campos).
- **Justificación:** F41 ya lo preveía para cuando hubiera más tipos de trabajo.
- **Concreción al implementar:**
  - Validación estricta para los tipos con modelo (`TYPED_RESULT_KINDS`: `comparacion`,
    `ranking` y `avance_por_ventanas`): el resultado tiene que validar como su modelo y llevar
    el mismo `kind`; si no, la ruta responde 500 (error de programación, registrado). Los
    tipos sin modelo (trabajos internos o de pruebas) conservan un `dict` libre oculto en
    OpenAPI con `SkipJsonSchema`, así que el tipo TypeScript publicado es exactamente
    `CompareResult | RankingResult | WalkForwardResult | null`.
  - El `RankingResult` de la API es una subclase `RankingResult(EducationalOut,
    CoreRankingResult)` en `api/dto.py`: hereda el aviso educativo sin tocar el modelo del
    núcleo, conserva el nombre de esquema «RankingResult» (sin duplicados `mrlab__` en
    OpenAPI) y lo acepta `ranking_zip_bytes`. Alternativas descartadas: cambiar el modelo del
    núcleo o un modelo `Out` paralelo que habría que mantener a mano.
  - `CompareItem` gana `notes` (las `RunResult.notes` de cada fila): un par elegido en un
    ranking lleva su nota de procedencia también en la comparación de pares.
- **Fecha:** 2026-12-06

### H13 — Periodo y forma del avance por ventanas
- **Decisión:** el avance recorre solo el rango mostrado (formación + validación, o todos los
  datos si la división no tiene prueba), calculado con `pair_final_index` y la división (la
  misma que daría `run_pair`) sin analizar la muestra completa, con la guarda F25; las series
  se cortan al final del rango. Ventanas ancladas al final: `n_ventanas = floor((n − E)/V)`;
  las `r = (n − E) mod V` observaciones más antiguas no se usan y se informa de ello. E = 504
  (estimación) y V = 126 (evaluación) son fijos en la v1, con paso = V y sin solapes
  (MATEMATICAS §13.3). Errores: 400 síncrono para lo que no depende de los datos
  (`PRUEBA_SOLO_EN_ESTUDIO`, `RECALIBRACION_NO_DISPONIBLE_EN_AVANCE`,
  `CONFIGURACION_ANALISIS_INVALIDA` si `min_train_obs` o `stability_window` superan 504);
  error tipado del trabajo para lo que sí depende (`PERIODO_DE_PRUEBA_RESERVADO`,
  `VENTANAS_INSUFICIENTES`, `DIVISION_INCOHERENTE` y los errores de datos). No hay avance
  dentro de la prueba de un estudio.
- **Alternativas:** recorrer todos los datos (ve la prueba); anclar al inicio (pierde lo más
  reciente); una ventana final más corta; E y V editables (permitiría probar tamaños de
  ventana sobre los mismos datos hasta encontrar uno favorable, sin dejar rastro).
- **Justificación:** §8.1, F2, F25 y T4. Las últimas fechas importan más. Las ventanas tienen
  el tamaño fijo de §8.3.
- **Concreción al implementar:**
  - `VENTANAS_INSUFICIENTES` y los demás errores de `run_walkforward` son `ConfigError`: 400 si
    se lanzan de forma síncrona y código del error del trabajo si se lanzan dentro de él.
    Mensaje: «No hay datos suficientes para el avance por ventanas: hay 629 observaciones en
    formación + validación; el avance necesita al menos 504 + 126 = 630.».
  - Sin periodo de prueba (fracción 0), la nota del rango es «La división de esta
    configuración no reserva periodo de prueba (fracción de prueba 0): las ventanas recorren
    todos los datos cargados.», y el mensaje de `VENTANAS_INSUFICIENTES` dice «en el rango
    (todos los datos)».
  - La configuración final del resultado lleva las instantáneas fijadas, `frozen_split` = la
    división calculada (la misma que `run_pair`, probado), `include_test = false`, las
    semillas y los metadatos de las series cargadas, `code_version` y `config_hash`.
  - En la API, `estimation_obs`, `evaluation_obs`, `step`, `E` y `V` se rechazan con 422
    `PETICION_INVALIDA` y un mensaje que explica por qué («… usa siempre 504 … 126 …
    (decisión H13)»), en el primer nivel y también dentro de `config`, `config.analysis` y
    `config.strategy`. Alternativa: confiar solo en `extra="forbid"`, que no llega a los
    submodelos (ignoran los campos que no conocen) y da un mensaje genérico. Así ninguna ruta
    ignora en silencio un tamaño pedido.
  - Los errores de carga de las series (`SIMBOLO_SIN_DATOS`, `SIN_DATOS_EN_RANGO`,
    `SNAPSHOT_NO_ENCONTRADO`, `PROVEEDOR_DESCONOCIDO`, `DATOS_INSUFICIENTES`, `ERROR_RED`,
    `LIMITE_PETICIONES`) y `ERROR_INTERNO` se documentan como errores del trabajo de
    `POST /walkforward`. En `POST /walkforward/export`, que recalcula de forma síncrona,
    conservan sus códigos HTTP habituales (404/422/400/429/503/502, `lab_error_status`), y
    los tres códigos propios del avance que dependen de los datos
    (`PERIODO_DE_PRUEBA_RESERVADO`, `VENTANAS_INSUFICIENTES`, `DIVISION_INCOHERENTE`) son 400
    directos.
- **Fecha:** 2026-12-06

### H14 — Re-estimación por ventana
- **Decisión:** cada ventana se decide con `analyze_pair` completo (m = 2) solo sobre sus
  E = 504 observaciones de estimación (`cut_dates` con formación = esas 504 fechas, sin
  validación ni prueba): integración, Engle–Granger en las dos direcciones con la dirección
  elegida de nuevo por el menor p (E3) salvo que esté fijada, α y β por MCO, el spread, el OU
  con la regla completa de O7 (residuo estimado, N = 2) y la estabilidad dentro de la
  ventana, solo como dato. El z del tramo de evaluación usa α, β, μ y σ_eq ya estimados
  (`out_of_sample_zscore`; con el z móvil, una ventana hacia atrás sobre estimación +
  evaluación con α y β fijos). La ventana opera si tiene `strategy_allowed` (O5): un estado
  ⚠️ no bloquea y se muestra; con el OU inválido o un código bloqueante, la ventana se
  registra «sin operar» con PnL 0. Un fallo de datos en la evaluación (un precio ≤ 0) deja la
  ventana `SIMULACION_NO_POSIBLE` sin cambiar su estimación. Con `frozen_split` o
  `cut_dates`, el mínimo de formación cuenta las fechas hasta `train_end` (H26). La
  recalibración no está disponible en el avance.
- **Alternativas:** dirección fija desde la formación global (mira el futuro); exigir ✅ en
  cada ventana.
- **Justificación:** R2 y O7. Sin información futura por construcción: los parámetros de la
  ventana k solo usan fechas anteriores a su tramo de evaluación.
- **Concreción al implementar:**
  - Las series de cada ventana (de análisis y ejecutables) se cortan exactamente a sus 504
    fechas de estimación (por pertenencia, `isin`), no a un rango de fechas. Los precios de
    la evaluación salen de `clean_series` y nunca se rellenan.
  - Motivo de no operar (`not_traded_code`, `not_traded_reason`): una ventana ⛔ toma el
    código y los mensajes de sus causas de datos insuficientes; si no, los de los descartes
    bloqueantes (`STRATEGY_BLOCKING_CODES`); en último caso, `OU_NO_VALIDO`. Un fallo de la
    simulación da `SIMULACION_NO_POSIBLE` con «No se pudo simular el tramo de evaluación k:
    …»; esa causa se añade a `discard_reasons` de la ventana y la marca ilustrativa, sin
    modificar su `PairAnalysis`.
  - El texto de potencia del avance (MATEMATICAS §13.3) usa el tamaño real de la formación de la configuración: «Cada
    ventana estima con 504 observaciones, frente a {n_train} de la formación completa: …»
    (900 con 1.500 observaciones y 60/20/20). El resto del texto es literal.
- **Fecha:** 2026-12-06

### H15 — Cierre al final de la ventana en el motor
- **Decisión:** `BacktestInput.close_at_end` (por defecto `False`: ningún llamador existente
  cambia). Con él, no se deciden entradas en i ≥ n − 3 (evento
  `entrada_omitida_fin_de_ventana`), y una posición abierta sale con `fin_de_ventana`,
  decidida en n − 2 y ejecutada en n − 1 (S5) con costes C1. Prioridad: `FORCED > STOP_MONEY >
  STOP_Z > RECALIBRATION > END_OF_WINDOW > MAX_TIME > NORMAL`; fuera de `STOP_REASONS` y de
  `REARM_REASONS` (sin enfriamiento ni rearme).
- **Alternativas:** reutilizar `FORCED`; bloquear las entradas solo en n − 2.
- **Justificación:** R2. Evita operaciones de una barra que solo pagan la ida y la vuelta.
  `FORCED` significa «capital agotado».
- **Concreción al implementar:**
  - El bloqueo de la entrada omitida se comprueba el último (tras el enfriamiento, el capital,
    el rearme, el tramo inválido y la falta de cortos), así que el evento nombra la causa que
    de verdad bloqueó la entrada. Se registra una vez por episodio, como las demás señales
    bloqueadas. En n − 1 no se decide nada y no hay evento.
  - Los eventos `fin_de_ventana` y `salida_recalibracion` se registran siempre que su
    condición está activa, aunque se aplique una salida de mayor prioridad; el mensaje nombra
    entonces la salida aplicada. Todas las condiciones activas van también a
    `Trade.active_exit_conditions` (§7.5).
  - Con `close_at_end` y menos de 4 observaciones (`CLOSE_AT_END_MIN_OBS`): `ConfigError
    ENTRADA_BACKTEST_INVALIDA` (H25).
- **Fecha:** 2026-12-06

### H16 — Capital y agregado del avance
- **Decisión:** cada ventana empieza sin posición y con el capital inicial (el stop monetario
  usa ese capital). La curva agregada es aditiva: capital inicial + Σ PnL neto, sin
  capitalizar (en paralelo con P1). Métricas del agregado (H30) y por ventana
  (`compute_metrics`). `trade_id` global, con las columnas `ventana`, `dependiente` e
  `independiente` en el diario y en las operaciones: la dirección se elige de nuevo en cada
  ventana, así que `cantidad_y` y `precio_y` pueden referirse a activos distintos en
  ventanas distintas. Las ventanas sin operar aportan días planos con PnL 0.
- **Alternativas:** capital encadenado entre ventanas.
- **Justificación:** S8, R2 («ventanas independientes y auditables») y P1: las identidades
  contables se comprueban de forma trivial.
- **Concreción al implementar:**
  - `dependiente` e `independiente` son los símbolos de ANÁLISIS de la dirección de la
    ventana (`HedgeFit.dependent/independent`); las piernas operadas siguen en `pierna_y` y
    `pierna_x`. Una ventana ⛔ sin Engle–Granger y con dirección automática deja vacíos esos
    símbolos y `precio_y`/`precio_x` de sus días planos: nunca se inventa una dirección.
  - El diario agregado conserva el apalancamiento y las exposiciones de cada ventana;
    `realized_cum` se desplaza con lo realizado en las ventanas anteriores. Las columnas
    `drawdown` (moneda) y `drawdown_capital` (fracción de C₀) solo van en el JSON, no en
    `diario.csv`.
  - `trade_id` global = desplazamiento + id local (`local_trade_id` se conserva). Los textos
    «operación N» del diario y de los eventos se renumeran, y los detalles de los eventos
    ganan `ventana`. No hay tipos de evento nuevos: una ventana sin operar solo añade
    «Tramo de evaluación k sin operar: {motivo}» en el diario de su primer día.
- **Fecha:** 2026-12-06

### H17 — Terminología
- **Decisión:** «ventana de estimación» y «tramo de evaluación k»; nunca «prueba» para un
  tramo, porque la prueba es solo el periodo reservado de la división (20 % por defecto). La
  sección de la pestaña 6 se titula «Avance por ventanas (walk-forward)» y la primera mención
  de cada texto usa los dos términos. El glosario explica que §8.3 de la especificación los
  llama «prueba».
- **Alternativas:** usar «prueba» como §8.3.
- **Justificación:** evita confundir un tramo con la prueba de un solo uso.
- **Fecha:** 2026-12-06

### H18 — Recalibración de β
- **Decisión:** `StrategyParams.beta_recalibration = {window = 252, every = 21}` (por defecto
  `None`: β fijo). Se aplica en la validación y en la prueba; la formación, ilustrativa, usa
  siempre el β fijo. Solo se aplica si el par tiene permiso para operar con el análisis de
  formación (`strategy_allowed`: OU válido con O7 completo, N = 2). En cada recalibración t_k
  (malla `t_k = último día de formación + k·every`, que sigue por la validación y la prueba) se
  estiman α_k y β_k por MCO con las `window` observaciones ≤ t_k, con la dirección de la
  formación, y el OU del residuo del tramo; los parámetros se aplican desde t_k + 1. Validez del
  tramo según H32 y z por tramos `z_t = (f(y_t) − α_k − β_k·f(x_t) − μ_k)/σ_eq,k`. Un tramo no
  válido cierra la posición y no deja entrar. El rebalanceo mantiene q_y y ajusta q_x al
  objetivo del β nuevo, con los costes C1 de cada ajuste atribuidos a la operación y
  desglosados aparte (`BacktestResult.rebalancing`). Salida `recalibracion`. Incompatible con
  el z móvil (`RECALIBRACION_CON_Z_MOVIL`) y no disponible en el avance. Texto obligatorio «no
  es un único OU» (MATEMATICAS §10.1).
- **Alternativas:** ponerla en `AnalysisConfig`; solo dentro del avance; redimensionar las dos
  piernas; mantener el β anterior si el OU del tramo no es válido; usar el z móvil (G33).
- **Justificación:** es una regla de ejecución y no cambia el análisis de las pestañas 3 y 4.
  Ajustar solo la pierna x rota menos. O5: sin OU no hay estrategia. Sin información futura
  por construcción.
- **Concreción al implementar:**
  - Validación en dos niveles, ambos con `CONFIGURACION_ESTRATEGIA_INVALIDA`: `window` en
    [60, 2.520] y `every` en [1, `window`] en `StrategyParams`; el mínimo que depende de
    `maxlag`, `max(60, 2·(maxlag + 2) + 31)`, en un validador de `RunConfig`, porque
    `StrategyParams` no conoce `maxlag`. `run_pair` repite la comprobación de
    `RECALIBRACION_CON_Z_MOVIL` como defensa.
  - Los tramos se calculan solo hasta el final del último segmento simulado (`validation_end`,
    o el final de la prueba si se simula). La malla no depende de ese final: la validación da
    lo mismo con prueba o sin ella, y los precios de la prueba no se leen si no se ejecuta.
  - Tramo no válido: si la MCO da α y β finitos, se conservan en la tabla y en la columna
    `beta`; μ, σ_eq, λ, la vida media y z quedan nulos (NaN). Motivos en español: «sin
    reversión estimable: b̂ = … ≥ 1 …», «b̂ ≤ 0», «datos insuficientes: la ventana de N
    observaciones empezaría antes del primer dato…», «precios faltantes», «una de las series
    es constante…» y «la MCO … no da un α y un β finitos». Una ventana más larga que la
    historia disponible deja el tramo no válido (datos insuficientes) en lugar de lanzar un
    error.
  - Contrato con el motor: `RecalibrationInput` (inmutable) lleva la tabla diaria (`beta`,
    `half_life`, `valid`, `tramo` y, opcional, `b_hat`) y la tabla de tramos (`segments`), que
    el motor copia a `RebalanceSummary` sin usarla para decidir. Sin `b_hat` (o con NaN) el
    texto dice «b̂ no estimable». Una violación del contrato da `ENTRADA_BACKTEST_INVALIDA`.
  - Se rebalancea cuando hay posición y el tramo de la fila i difiere del tramo que cubre la
    posición (el de la señal de entrada, actualizado tras cada ajuste); también cubre una
    entrada ejecutada el primer día de un tramo nuevo, que se ajusta al cierre siguiente. Todo
    ajuste ejecutado cuenta como rebalanceo, también con Δq_x = 0.
  - Tope de apalancamiento del ajuste: el objetivo se escala si la exposición bruta supera
    `max_leverage` × el capital del cierre de la decisión (comparación estricta, sin la
    tolerancia del 1 %). Los costes del Δ de la pierna y van en la comisión y el slippage del
    evento, que lleva además `delta_q_y` y `factor_apalancamiento`.
  - Con `integer_units`, el redondeo a 0 se detecta al ejecutar el ajuste (depende de los
    precios de i + 1): el ajuste se omite (evento `rebalanceo_no_ejecutable`) y la salida
    `recalibracion` se decide en ese cierre y se ejecuta en el siguiente. β_k = 0 y un cambio
    de signo sin cortos se detectan al decidir el ajuste.
  - `RECALIBRATION`, como `END_OF_WINDOW`, no activa enfriamiento ni rearme.
  - En un tramo no válido el motor bloquea las entradas aunque z sea finito (evento
    `senal_ignorada_recalibracion`), como salvaguarda; el contrato sigue esperando z = NaN.
  - Columna diaria `z_tramo`: z en la primera fila de cada tramo nuevo y NaN en el resto, para
    marcar los saltos en el gráfico.
  - `RebalanceSummary.by_trade` lista todas las operaciones, también las que no se
    rebalancearon, con comisión, slippage, `entry_tramo` y `max_holding_bars` (el tiempo
    máximo se fija por operación con la vida media del tramo de entrada; `Trade` no gana
    campos). `BacktestResult.max_holding_bars` sigue siendo el de la vida media de formación.
  - Notas: la formación lleva `TRAIN_FIXED_BETA_NOTE` («Formación con el β fijo de formación:
    la recalibración de β (ventanas de 252 observaciones, cada 21) se aplica solo en la
    validación y la prueba.»); la validación y la prueba recalibradas llevan
    `RECALIBRATION_NOTE` con el resumen de tramos y el número y el coste de los rebalanceos
    (orden en H38).
- **Fecha:** 2026-12-06

### H19 — Comparación de β fijo y recalibrado
- **Decisión:** el cliente hace dos `POST /backtest` (con `beta_recalibration = null` y con los
  parámetros) y muestra solo la validación, lado a lado: Sharpe, PnL neto, drawdown máximo,
  operaciones, número de rebalanceos y su coste (separados del resto), β por tramo en
  escalones con el β fijo como referencia y las dos curvas de capital.
- **Alternativas:** un endpoint propio.
- **Justificación:** no hace falta un contrato nuevo.
- **Fecha:** 2026-12-06

### H20 — Ajuste de umbrales solo con la validación
- **Decisión:** `POST /backtest/thresholds`, síncrono y solo sobre la validación. Rejilla
  editable: por defecto 5 × 4 con el stop actual (entrada 1,5; 1,75; 2; 2,25; 2,5 y salida 0;
  0,25; 0,5; 0,75), como mucho 8 × 6 × 4 = 192 combinaciones. Criterio: Sharpe neto de
  validación entre las celdas con al menos 10 operaciones cerradas; desempate hacia la celda
  actual (menor distancia `|Δentrada| + |Δsalida| + |Δstop|`) y después el orden de la
  rejilla. Tabla en el orden de la rejilla (entrada → salida → stop). Aviso fijo con el error
  estándar del Sharpe y el máximo esperado por azar (MATEMATICAS §16.4). La celda se llama
  «mayor Sharpe de validación en la rejilla» y las de menos de 10 operaciones, «n < 10». Nunca
  se aplica sola y nunca se simula la prueba. Al aplicarla, el registro `threshold_tuning`
  queda en la configuración (H33).
- **Alternativas:** un trabajo en segundo plano; el puntaje R1 como objetivo; aplicar el
  máximo automáticamente.
- **Justificación:** §8.1 y §17. Unos 1,5 s en el peor caso con β fijo, medido al diseñar la
  fase 4. La revisión de la fase 4 midió más (unos 3 s con 1.512 observaciones de validación
  y 192 combinaciones, unos 15 s con 12.000) y, con la recalibración de β, minutos: la
  rejilla sigue síncrona con una cota y un 504 propio (H54).
- **Concreción al implementar:**
  - Una rejilla sin ninguna combinación con salida < entrada < stop se rechaza con
    `REJILLA_INVALIDA` antes de leer datos (no se evaluaría nada y el registro necesita K ≥ 1).
    Los valores se dan en z y se guardan en el orden enviado; 2 y 2,0 cuentan como duplicados.
    Con `stop_values = None` se usa el stop de la estrategia.
  - Una división sin validación (`analysis.split.validation ≤ 0` o una `frozen_split` con
    `n_validation = 0`) da `CONFIGURACION_ANALISIS_INVALIDA` antes de leer datos, el mismo
    código que el ranking; si son los datos los que dejan la validación vacía, el mismo error
    llega después de `run_pair`.
  - `sharpe_se = 1/√(n_validación/ppy)` con la longitud de la validación de la entrada del
    motor y `periods_per_year(analysis.calendar)`, los mismos valores que anualizan el Sharpe:
    300 observaciones con 252 por año dan 0,92 y 1,2 años, como el texto fijo del aviso (MATEMATICAS §16.4).
  - Celdas elegibles: `n_trades ≥ 10` (operaciones cerradas, el mismo recuento que el aviso de
    muestra insuficiente) y Sharpe finito. La distancia del desempate se redondea a 9
    decimales (|1,9 − 2| y |2,1 − 2| empatan); los Sharpe se comparan sin redondear.
  - Cada celda lleva `index`, `is_current`, `omitted_code` y `omitted_reason`. Un `LabError` al
    construir la entrada de la validación o al simular una celda la deja omitida con
    `SIMULACION_NO_POSIBLE` y su mensaje: no cuenta en K y no hace fallar la rejilla.
  - `tuning_record` es una plantilla (`ThresholdTuningTemplate`) con todos los campos del
    registro salvo `chosen`, `applied` y `edited_after`: el alumno elige la celda y el cliente
    completa el registro. Es nula con K = 0 o con la estrategia bloqueada.
  - `blocking_causes` sigue la regla de `api.dto.blocked_reason`: las causas de estado de datos
    insuficientes; si no, los descartes de `STRATEGY_BLOCKING_CODES`; en último caso, las
    causas de estado. Con la estrategia bloqueada: 200 con `strategy_allowed = false`, sin
    celdas y la nota «La rejilla no se calcula: la estrategia está bloqueada para este par.».
  - Notas después del texto fijo, en el orden de H38.
  - En la API, los valores de la rejilla se validan en un validador `mode="before"` de
    `ThresholdGridRequest` que llama a `ThresholdGrid.model_validate` solo con las claves de
    la rejilla: una lista mal formada da 400 `REJILLA_INVALIDA` al leer el cuerpo, antes de
    validar `config` y antes de la comprobación de `include_test`. Alternativa: heredar de
    `ThresholdGrid`, que dejaría `config` como último campo en `/docs` y en los tipos
    TypeScript. Así se reutiliza el validador del núcleo sin copiarlo.
  - `ThresholdGridResult` añade campos que el diseño no listaba: `k_total`, `grid`,
    `current`, el estado y los avisos ilustrativos, `symbols`, la longitud, los años y las
    fechas de la validación, `periods_per_year`, `validation_error`, `expected_max_k`,
    `highest_label`, `insufficient_label`, `min_trades`, `selection_bias_note`, `note` y
    `metric_help` (las 5 métricas de cada celda). Así el cliente rotula el mapa, marca
    «n < 10», muestra el diálogo con los textos del servidor y las cifras K·SE sin
    recalcularlas.
  - E[máx de K normales] se publica como `expected_max_k`, el nombre del núcleo, junto a
    `expected_max_null` = `expected_max_k` · `sharpe_se`: un solo nombre en el núcleo y en
    la API.
  - El 400 de `/backtest/thresholds` lista todos los códigos del periodo de prueba, como el de
    `/backtest` (también `PRUEBA_YA_MOSTRADA`, cuyo texto dice que solo se da al crear un
    estudio). `CONFIGURACION_ANALISIS_INVALIDA` aparece una vez, con su sentido ampliado (sin
    validación o validación vacía, y `fdr_family`), y la nota aclara que
    `UMBRALES_INCONSISTENTES` como error se refiere a `config.strategy`; en la rejilla es una
    celda omitida.
- **Fecha:** 2026-12-06

### H21 — Universo sintético
- **Decisión:** preset `SINT-UNI` de 14 series (`SINT-UNI-01` … `SINT-UNI-14`) con semilla 7,
  1.500 sesiones hábiles desde 2018-01-01, en seis grupos: G1 (3 series cointegradas,
  λ = 0,05), G2 (3, λ = 0,10), G3 (2, λ = 0,25), LENTO (2, λ = 0,004), CNC (2 paseos
  correlacionados sin cointegración) e IND (2 paseos independientes); 8 de los 91 pares son
  verdaderos. La verdad del generador se sirve en `GET /api/universe/synthetic`, visible solo
  tras el ranking. Escenario `SINT-RUP-A/B` (cambio de β). Prueba Monte Carlo de la FDP en la suite
  lenta.
- **Alternativas:** 12 series sin G3; nombres que revelan el grupo.
- **Justificación:** enseña potencia, vida media, costes y FDR. Medido con la semilla 7
  (`rank_universe`, prueba de regresión): m = 182 (91 pares, ninguno excluido), 14 pruebas y
  7 pares con p ajustado ≤ 5 %, y **5 pares ✅, todos verdaderos, y 0 falsos**: G2 da sus 3
  pares, G3 su par y G1 1 par ✅ (03/04) y 2 «inestable» (03/07 y 04/07, rechazados por BH
  pero con estabilidad baja: E5); el par LENTO (10/12) sale con evidencia insuficiente
  (p ajustado 0,6886). Filas en orden: 02/06, 06/08, 02/08, 03/04 y 05/09. El prototipo con que
  se diseñó la fase 4 daba 4 ✅; la diferencia viene del generador definitivo. El ranking tarda unos 12 s.
  Lo que garantiza la familia está en H39.
- **Concreción al implementar:**
  - La permutación de los números se sortea la última con el generador principal, después de
    todos los grupos (el hueco k en orden de grupos recibe el número perm[k] + 1). Con la
    semilla 7: 1 IND, 2 G2, 3 G1, 4 G1, 5 G3, 6 G2, 7 G1, 8 G2, 9 G3, 10 LENTO, 11 IND,
    12 LENTO, 13 CNC y 14 CNC.
  - Las notas de origen son neutras: todas dicen lo mismo salvo «Serie NN de 14». Los grupos
    solo aparecen en `synthetic_universe_truth`, que da cada par verdadero en las dos
    direcciones y un texto de lección por grupo.
  - CNC e IND son paseos con deriva 0,0002 y volatilidad 0,01, como las tendencias de los
    grupos; CNC usa ρ = 0,9 entre sus dos paseos.
  - `generate_universe(seed)` acepta cualquier semilla (de 0 a 2⁶³ − 1) con los mismos
    símbolos; el proveedor solo sirve la semilla 7, así que la caché no puede devolver dos
    universos con el mismo símbolo.
  - `PHASE4_PRESET_SYMBOLS` va aparte de `PRESET_SYMBOLS` para no tocar las listas ni las
    referencias de la fase 3 (`ALL_PRESET_SYMBOLS` une las dos). La búsqueda devuelve primero
    los presets, después las 14 series del universo y después los pares del usuario.
  - `SINT-RUP`: β pasa de 1,0 a 1,4 en s = floor(0,75·1.500) = 1.125 (sesión 1.126,
    2022-04-25, dentro de la validación de 60/20/20), con λ = 0,1 y σ = 0,004 (el ruido de
    G2). Con σ = 0,01 el mayor error de β tras el cambio era 0,108, por encima del límite de
    0,1 de la prueba de la recalibración; con 0,004 es 0,043 con la semilla 7, 19 de las
    semillas 1 a 20 quedan por debajo de 0,1 y todas tienen `strategy_allowed`. α es
    continuo: para t ≥ s, α′ = α + (β − β′)·ln B_{s−1}, así que el precio no salta en el
    cambio. Con la misma semilla, `SINT-RUP-B` es idéntica a `SINT-COI-B`.
  - El escenario `cambio_beta` se ofrece en `POST /api/data/synthetic` solo con sus valores
    por defecto (sin campos `beta_after` ni `shift_fraction`).
  - La referencia de series sintéticas cubre los 4 presets y 7 juegos de parámetros (el
    defecto de cada escenario, la semilla 11 y dos pares con parámetros no por defecto); cada
    serie se resume con sus fechas y los cierres en `float.hex`, y la nota de origen aparte.
  - Interno: la ayuda de pruebas `tests/ranking_support.py` está en la raíz de `tests/` para
    importarla desde `unit/` e `integration/`.
  - `GET /api/universe/synthetic` no tiene parámetros y usa siempre la semilla 7
    (`PRESET_SEED`). Sus referencias llevan el proveedor `synthetic` y el rango completo
    (2018-01-01 a 2023-09-29), así que sirven tal cual como `ref` de `UniverseSeriesIn`.
    Solo documenta el 500: una ruta sin entrada no tiene nada que validar (regla de
    `test_errors_are_documented_with_the_error_model`, 422 solo con entrada).
  - Medido por la API (`TestClient`, sin red): el ranking del universo tarda entre 11,5 y 14 s;
    el ZIP exportado se llama `SINTETICO_ranking_<hash8>.zip`.
- **Fecha:** 2026-12-06

### H22 — Ubicación en la interfaz y estado local
- **Decisión:** el ranking va en la pestaña 3; la recalibración y la rejilla, en la 5; el
  avance y la comparación de β, en la 6; la tabla de archivos, en la 8; cuatro temas nuevos,
  en la 9. Los resultados viven en estado local (G50) y los pesos tienen borrador (G35).
- **Alternativas:** un store global.
- **Justificación:** G14 y G97.
- **Fecha:** 2026-12-06

### H23 — Ayudas
- **Decisión:** G90 se mantiene para las ayudas de métricas. Conceptos nuevos en
  `/api/glossary`: «avance por ventanas», «tramo de evaluación», «fin de ventana», «β
  recalibrado», «rebalanceo», «puntaje compuesto», «familia FDR del universo» y «sesgo de
  selección de la rejilla».
- **Alternativas:** mover todas las ayudas a `metric_help`.
- **Justificación:** es el menor cambio de contrato.
- **Concreción al implementar:**
  - Los conceptos de la fase 4 van en un campo nuevo y obligatorio, `GlossaryOut.terms:
    dict[id, GlossaryTermOut {term, definition, related}]`, con 14 conceptos. Alternativas:
    añadirlos a `concepts` (`dict[str, str]`) o una ruta aparte. `concepts` está documentado
    y se muestra como «tres conceptos distintos», con etiquetas fijas en
    `Aprende/Glosario.tsx` y `Fundamentos.tsx`, así que 14 entradas más aparecerían como
    identificadores sin rotular; y el vínculo obligatorio entre «avance por ventanas» y
    «walk-forward» necesita un campo `related` estructurado. Sin valor por defecto, para que
    el tipo del cliente no sea opcional.
  - El glosario no usa el identificador «R1»: la entrada se llama «Puntaje compuesto», el
    vocabulario de la interfaz. Un identificador de decisión no le dice nada a un alumno.
  - Los números de los textos salen de constantes del núcleo (tamaños del avance, valores
    por defecto de la recalibración, límites y tamaño por defecto de la rejilla, mínimo de
    operaciones, rótulo de la celda, `expected_max_normal(20)`, límites del universo), no de
    literales: el glosario no puede desviarse del motor.
  - «Familia FDR del universo» dice que la corrección «busca limitar» la FDR de la familia,
    que los pares que comparten una serie no son independientes y que Benjamini–Yekutieli es
    más conservador con dependencia fuerte; nunca que BH controle la FDP del universo (H39).
- **Fecha:** 2026-12-06

### H24 — Exportaciones nuevas y ZIP de β fijo intacto
- **Decisión:** ZIP del ranking (6 archivos, H8), ZIP del avance (5), CSV de la rejilla
  (cliente, con `nombreArchivo`) y `recalibraciones.csv` + `rebalanceos.csv` solo en el modo
  recalibrado. El resumen de rebalanceos va en `BacktestResult.rebalancing` (nulo con β fijo);
  `Metrics` y `Trade` no ganan campos. Con β fijo, los bytes del ZIP no cambian (prueba con el
  SHA-256 de referencia de cada archivo, generado antes de la fase 4).
- **Alternativas:** añadir `n_rebalances` y `rebalance_costs` a `Metrics` y `Trade` (cambia
  `estadisticas.csv` de todos los ZIP, porque se vuelca `Metrics` entero); aceptar el cambio
  de bytes según I4.
- **Justificación:** I4 y los ZIP de la fase 3: un alumno puede comparar exportaciones
  anteriores.
- **Concreción al implementar:**
  - Referencia: tres casos (con prueba, con prueba en Excel-es y sin prueba) de `SINT-COI`
    2018-01-01..2023-09-29, con `GIT_COMMIT = 'referencia-fase3'` y la fecha del servicio de
    datos fijada. El fixture guarda también la versión de plotly.js y un hash de
    `informe.html` sin el bundle de plotly; si plotly cambia, la prueba omite la comparación
    del informe y del ZIP completo y sigue comprobando el resto. `generado_sobre = 'f2a48b9'`.
  - `diario.csv` nunca lleva las columnas `beta`, `tramo` ni `z_tramo`, tampoco en el modo
    recalibrado: viven en `BacktestResult.daily` (JSON de la API) y el detalle por tramo, en
    `recalibraciones.csv` y `rebalanceos.csv`.
  - En el ZIP, `recalibraciones.csv` y `rebalanceos.csv` van justo después de
    `pruebas_estadisticas.csv`. `rebalanceos.csv` incluye además `delta_cantidad_y`, `costes` y
    `factor_apalancamiento`. Un tramo cuyas fechas caen en la validación y en la prueba
    aparece en las tablas de los dos segmentos.
  - `estadisticas.csv` añade `rebalanceos_numero` y `rebalanceos_costes` después de
    `tiempo_maximo_observaciones`, solo en los backtests con rebalanceo.
  - Informe HTML: la traza «z por tramos usado por el backtest (β recalibrado)», la fila de
    configuración «Recalibración de β (validación y prueba)», la sección «Recalibración de β» y
    los textos ampliados de piernas y z solo aparecen en el modo recalibrado. El LEEME gana la
    sección «RECALIBRACIÓN DE β» después de PIERNAS (parámetros, los dos textos obligatorios de MATEMATICAS §10.1 y §10.2 y un
    resumen por tramo con los costes de rebalanceo «ya incluidos en los costes de las
    operaciones»), una línea más en PIERNAS y las líneas de los dos archivos nuevos en
    ARCHIVOS, también solo en ese modo.
  - `avance_config.json` = `run_config.json` de la configuración final más la clave
    `"avance_por_ventanas"` `{observaciones_estimacion, observaciones_evaluacion, paso, nota}`,
    con claves ordenadas, sangría 2, `ensure_ascii=False` y salto de línea final.
    `parse_run_config` ignora la clave extra y el hash verifica (probado).
  - El cuerpo de `POST /universe/rank/{job_id}/export` es obligatorio,
    `UniverseRankExportRequest {weights?, excel_es?}` (`{}` es válido): un cuerpo tipado para
    openapi-typescript, con el mismo `excel_es` que las demás exportaciones. Alternativas: un
    cuerpo opcional o parámetros de consulta.
  - El avance se exporta con su propia petición, `WalkForwardExportRequest {config,
    excel_es}`, que hereda de `WalkForwardRequest` (el mismo `extra="forbid"`, el 422 de E/V
    y las comprobaciones previas). Es un recálculo determinista y sin estado. Alternativas:
    reutilizar `WalkForwardRequest` sin elegir el formato del CSV, o exportar desde un trabajo
    terminado por su `job_id`.
- **Fecha:** 2026-12-06

### H25 — Validación y códigos nuevos (complementa E12 y F45)
- **Decisión:** `BetaRecalibration` → `CONFIGURACION_ESTRATEGIA_INVALIDA` (código nuevo);
  `fdr_family` y `direction` en el ranking → `CONFIGURACION_ANALISIS_INVALIDA` (valores en
  [0, 1], longitud par entre 4 y 870, hash de 64 hexadecimales). Rejilla → `REJILLA_INVALIDA`;
  pesos → `PESOS_INVALIDOS`; universo → `UNIVERSO_DUPLICADO`, `UNIVERSO_INSUFICIENTE`,
  `UNIVERSO_SIN_HISTORIAL_COMUN`; además `RANKING_EN_CURSO`, `TRABAJO_DE_OTRO_TIPO`,
  `TRABAJO_NO_TERMINADO`, `TRABAJO_SIN_RESULTADO`, `RANKING_CONFIG_HASH_DISTINTO`,
  `RANKING_CONFIG_VERSION_DESCONOCIDA`, `RECALIBRACION_CON_Z_MOVIL`,
  `RECALIBRACION_NO_DISPONIBLE_EN_AVANCE`, `VENTANAS_INSUFICIENTES` y
  `FAMILIA_FDR_NO_COINCIDE`. Motivos (no errores): `P_NO_CALCULABLE` y `CALCULO_NO_POSIBLE`,
  también como motivos de exclusión de la familia (H35). `CONFIGURACION_ANALISIS_INVALIDA`
  cubre además la división sin validación en el ranking y en la rejilla, y `min_train_obs` o
  `stability_window` > 504 en el avance. Cada código se registra en la descripción del 400 de
  su ruta, en la lista de errores del trabajo cuando procede, en los textos del cliente y en la
  tabla de errores de ARQUITECTURA. Todo en español.
- **Alternativas:** dejar que fallen los cálculos.
- **Justificación:** E12.
- **Concreción al implementar:**
  - Códigos nuevos además de los anteriores: `UNIVERSO_DEMASIADO_GRANDE` (más de 30 series;
    menos de 2 sigue siendo `UNIVERSO_INSUFICIENTE`), `DIVISION_INVALIDA` (H3),
    `RANKING_CONFIG_INVALIDO` (H29) y los motivos de exclusión `SIN_ENGLE_GRANGER` y
    `SERIE_NO_CARGADA` (H1, H37).
  - `close_at_end` con menos de 4 observaciones y cualquier violación del contrato de la tabla
    de recalibración usan el código existente `ENTRADA_BACKTEST_INVALIDA`.
  - Los registros de procedencia (`ThresholdTuningRecord`, `SelectionRecord`) no tienen código
    propio: un registro no válido da errores de pydantic con mensaje en español
    (`RUN_CONFIG_INVALIDO` en archivos, 422 en la API). Los modelos usan
    `allow_inf_nan=False`. `_PROBLEMS_ES` de `run_config.py` gana `string_pattern_mismatch` →
    «no tiene el formato esperado».
  - Universo: 31 series o más dan 422 (`max_length` de la lista en `UniverseRankRequest`);
    1 serie, 400 `UNIVERSO_INSUFICIENTE` del núcleo, con su mensaje en español.
    `UNIVERSO_DEMASIADO_GRANDE` queda en el núcleo y por la API no llega a producirse.
    Alternativa: `min_length=2`, que daría 422 también abajo.
  - `include_test` no es un campo de `UniverseRankRequest`: un validador previo convierte
    `include_test = true` en 400 `PRUEBA_SOLO_EN_ESTUDIO` y descarta `include_test = false`.
    Alternativas: un campo declarado como en `RunConfigIn`, o el 422 de `extra="forbid"`.
    El diseño dice que el campo no existe y la regla común exige ese 400.
  - Para la prueba de H25, «el código existe» significa una constante de texto igual al
    código, fuera de los docstrings, en `backend/src/mrlab`, sin contar los archivos que solo
    documentan (`api/schemas.py`, `api/openapi_docs.py`, `api/routers/`). Un `grep` simple
    contaría también la documentación.
- **Fecha:** 2026-12-06

### H26 — Mínimo de formación con una división congelada o por fechas de corte
- **Decisión:** `validate_pair` gana `train_end: date | None`. Con `frozen_split` o
  `cut_dates`, `analyze_pair` le pasa la fecha final de la formación y `validate_pair` cuenta
  las fechas alineadas ≤ `train_end` en lugar de `floor(n·fracción de formación)`. La
  comprobación posterior de `analyze_pair` (`len(train) < min_train_obs`, sobre el índice con
  ejecutables) no cambia.
- **Alternativas:** fracciones artificiales (0,8/0/0,2).
- **Justificación:** evita falsos ⛔ en ventanas y universos. En los estudios existentes el
  valor coincide (división coherente).
- **Concreción al implementar:**
  - Mensaje: «Datos insuficientes: hay N observaciones comunes y la muestra de formación
    (hasta el AAAA-MM-DD) tiene X; se necesitan al menos M en formación. Amplía el rango de
    fechas o elige activos con más historia en común.», con `fin_formacion` y `n_formacion` en
    los detalles.
  - Cambio para los llamadores con `frozen_split`: una división congelada con 420
    observaciones de formación (menos que `min_train_obs = 500`) se bloquea ahora en
    `validate_pair`, antes de construir la división, así que `an.split` es `None` y el mensaje
    cita la fecha final de la formación; antes llegaba a la comprobación posterior con la
    división ya construida. El estado (⛔ por datos insuficientes) no cambia.
- **Fecha:** 2026-12-06

### H27 — El ranking y el avance no ven precios de la prueba (complementa F5, F25 y §8.1)
- **Decisión:** antes de analizar, cada serie (de análisis y ejecutable) se corta en el final
  de la validación común (ranking) o en el final del rango mostrado (avance). En el avance,
  además, cada ventana se decide solo con sus 504 observaciones. Solo se usan **fechas**
  posteriores (para la división común y la configuración de la fila). La pestaña 3 sigue
  validando la muestra completa (fase 3) y lo explica si el estado cambia.
- **Alternativas:** analizar la muestra completa como `run_pair` (la clasificación dependería
  de precios ≤ 0, saltos o faltantes de la prueba).
- **Justificación:** §8.1 y §17: la selección no puede usar la prueba, tampoco a través de la
  validación de datos.
- **Concreción al implementar:** la rejilla de umbrales (H20) es una operación de un solo par,
  como `POST /backtest`: usa `run_pair` con su comportamiento de la fase 3 (valida la muestra
  completa, sin simular la prueba) y sus celdas solo simulan la validación.
- **Fecha:** 2026-12-06

### H28 — Aviso de selección por el ranking
- **Decisión:** `RunConfig.selection_record = {ranking_hash, n_pairs, rank}` (procedencia, en
  `HASH_EXCLUDED`, omitido si es nulo) en la configuración de cada fila clasificada. Con
  `selection_record`, y solo con él, el servidor añade a `RunResult.notes`, a los avisos de los
  backtests, al LEEME y al informe HTML: «La validación de este par ya se usó para elegirlo en
  un ranking de N pares (puntaje con Sharpe de validación): es optimista. Solo la prueba de un
  estudio es una medida honesta.». La rejilla lo suma a su aviso de K. Con `fdr_family` sin
  `selection_record` (par descartado dentro de la familia) solo se añade la nota de familia
  «Este par se evaluó en un ranking de N pares: su estado usa la familia del universo
  (m = M).», que no habla de la validación. `StudyUpdate` gana `threshold_tuning` (sustituye el
  registro; por sí solo no cuenta como cambio de parámetros).
- **Alternativas:** el aviso solo en el cliente; no avisar (el ranking ya avisa).
- **Justificación:** R1 usa la validación para elegir y §8.1 reserva la selección a la
  formación: el sesgo existe y debe viajar con el par.
- **Concreción al implementar:**
  - `SelectionRecord`: `n_pairs` y `rank` entre 1 y 435, y `rank ≤ n_pairs` (error en
    español). `n_pairs` es el número de pares evaluados (clasificados + descartados, como
    mucho 435); no cuentan los no evaluados ni los de una serie no cargada.
  - Precedencia: `selection_record` sustituye a la nota de familia (solo se muestra la de
    selección); la nota de umbrales (H33) va siempre después.
  - Nota nueva `FAMILY_NOT_APPLIED_NOTE` para un par con `fdr_family` que queda ⛔ antes de
    Engle–Granger: «Este par se evaluó en un ranking de N pares, pero con estos datos quedó
    bloqueado antes de Engle–Granger: la familia del universo (m = M) no se aplicó.».
    También aparece en el LEEME sin backtests.
  - En la rejilla, la nota de selección es «Además, esta validación ya se usó para elegir el
    par en un ranking de N pares: la rejilla vuelve a usarla, y el sesgo se acumula.».
  - Historial de estudios: `StudyChange` gana `kind` (`'parametros'` por defecto o
    `'procedencia'`) y `note`. Un cambio con solo `threshold_tuning` añade una entrada
    `kind = 'procedencia'`, `fields = ['threshold_tuning']`, nota «procedencia de los umbrales
    actualizada», con el mismo hash antes y después y sin hash de prueba. Un cambio con
    parámetros nuevos y `threshold_tuning` añade una sola entrada `'parametros'` cuyos campos
    incluyen `'threshold_tuning'`, y el motivo de contaminación solo nombra los parámetros.
    Reenviar un registro idéntico no hace nada; `update_config` usa un centinela (`KEEP`) para
    que `None` signifique «borrar el registro».
  - La nota de selección viaja también en `CompareItem.notes` (H12) y en las notas del
    avance por ventanas (H38).
- **Fecha:** 2026-12-06

### H29 — Reproducción del ranking
- **Decisión:** `POST /universe/rank/replay` con el contenido exacto de `ranking_config.json`
  (`UniverseRankConfigIn`, `extra="forbid"`). Verifica `schema_version` y `ranking_hash`
  (`RANKING_CONFIG_HASH_DISTINTO`); usa las fechas de corte congeladas tras comprobar su
  coherencia con los datos (`DIVISION_INCOHERENTE`); ignora `code_version` y `series_meta`
  (con una nota si la versión difiere). Prueba de ida y vuelta byte a byte.
- **Alternativas:** que `UniverseRankRequest` acepte esos campos como opcionales (mezcla
  petición y registro).
- **Justificación:** el mismo patrón que `run_config.json` (I5), con un contrato claro.
- **Concreción al implementar:**
  - Orden de la verificación: primero la versión, sobre el objeto sin validar; un
    `ranking_hash` ausente cuenta como `RANKING_CONFIG_HASH_DISTINTO`.
  - Código nuevo `RANKING_CONFIG_INVALIDO` para un `ranking_config.json` que no es UTF-8 o
    JSON válido, no es un objeto, tiene claves de primer nivel desconocidas o campos con tipos
    erróneos.
  - `rank_universe` recibe `cut_dates` (`UniverseCutDates`) para reproducir; las verifica
    contra los datos con `universe_cut_dates(frozen=…)`. Con `studies = None` (solo pruebas y
    uso interno) no se comprueba la reserva.
  - La reproducción exige `snapshot_id` en cada serie y en cada ejecutable: si falta,
    400 `RANKING_CONFIG_INVALIDO`, después de comprobar el hash y antes de crear el trabajo.
    Alternativa: aceptarlos y descargar datos nuevos. H29 promete una reproducción exacta, y
    un `ranking_config.json` exportado por el laboratorio siempre lleva sus instantáneas.
  - `UniverseRankConfigIn` comprueba `schema_version` en un validador previo con
    `ranking._check_schema_version`, antes de que pydantic lea el resto: un esquema futuro
    puede tener otra forma.
- **Fecha:** 2026-12-06

### H30 — Métricas del agregado del avance
- **Decisión:** rendimiento diario = PnL neto del día / capital inicial; retorno total =
  Σ PnL neto / capital inicial; retorno anualizado aritmético; Sharpe = media/desviación·√ppy
  sobre esos rendimientos; drawdown sobre la curva aditiva. Función `aggregate_metrics`; por
  ventana, `compute_metrics` (MATEMATICAS §13.3).
- **Alternativas:** `compute_metrics` sobre la curva aditiva (rendimientos pnl/equity_{t−1} y
  capitalización: mal definidos con capital fijo).
- **Justificación:** coherente con H16.
- **Concreción al implementar:**
  - Los rendimientos son r_t = pnl_neto_t/C₀ para las filas 1..n−1: la fila 0 es el punto de
    partida, como en `compute_metrics`. Retorno anualizado = media(r)·ppy; volatilidad =
    desv(r, ddof = 1)·√ppy. Convención visible: «rf = 0; anualizado con 252 (…);
    rendimientos diarios = PnL neto / capital inicial fijo, sin capitalizar, incluidos los
    días sin posición».
  - `insufficient_sample = n_trades < 10` en cada ventana, también en las que no operan. El
    agregado añade el aviso de muestra insuficiente a sus métricas si suma menos de 10
    operaciones.
- **Fecha:** 2026-12-06

### H31 — Proxy ejecutable en el universo (§2.2)
- **Decisión:** `ElegirUniverso` detecta las series no ejecutables (el mismo criterio que
  `_is_non_executable`), ofrece el proxy sugerido sin marcarlo y avisa antes de lanzar de
  cuántas series quedan sin proxy y de que sus pares se descartarán con `PROXY_REQUERIDO`.
- **Alternativas:** sustituir el índice por su proxy en silencio; prohibir los índices en el
  universo.
- **Justificación:** §2.2: pedir y sugerir el proxy, nunca sustituirlo en silencio; el
  descarte no sorprende al alumno.
- **Fecha:** 2026-12-06

### H32 — Validez de un tramo de la recalibración (complementa E8, O7 y O5; precisa H18)
- **Decisión:** un tramo es válido si 0 < b̂_k < 1 con datos suficientes (`fit_ou(…,
  estimated_residual=True, require_unit_root_rejection=False)`), la misma regla que la
  estabilidad del OU (E8). El ADF del tramo (N = 2) se informa (`adf_pvalue`, `adf_rejects` y
  el recuento «K_r de K») y no decide. El permiso para operar sigue siendo el de la formación
  (O7 completo). Un tramo no válido cierra la posición y bloquea las entradas (salida
  `recalibracion`). Ventana por defecto: 252. Texto obligatorio de potencia con la tabla
  medida en MATEMATICAS §10.2.
- **Alternativas:** (1) O7 completo en cada tramo (la versión anterior de esta decisión); (2) una ventana por
  defecto de 504; (3) mantener el tramo anterior mientras el nuevo no sea válido, con aviso.
- **Justificación:** medido con `backend/scripts/potencia_tramos.py` (300 réplicas por fila,
  semilla fija, y = x + u con u un OU): con O7 en cada tramo y una ventana de 252, un OU
  verdadero con λ = 0,05 solo tiene un 33 % de tramos válidos (84 % con λ = 0,10), mientras que
  la regla 0 < b̂ < 1 da un 100 %. El alumno vería «rupturas» que son falta de potencia, lo que
  E8 ya rechazó para las ventanas de 252. (2) sube al 82 % y al 99 %, pero sigue filtrando por
  potencia y duplica el retraso ante un cambio real de β. (3) deja operar con un β que la
  propia recalibración considera superado y complica el motor. La regla elegida dice la
  verdad en los dos sentidos: no inventa rupturas y no promete detectarlas (con λ = 0, el 99 %
  de los tramos tiene 0 < b̂ < 1). Un tramo válido no prueba que la relación siga viva.
- **Concreción al implementar:**
  - `half_life_out_of_range` de cada tramo usa `half_life_min` y `half_life_max` del
    `AnalysisConfig` ([1, 126] por defecto): se informa y no invalida el tramo.
    `adf_rejects` = p del ADF ≤ `alpha_level` del análisis (0,05 por defecto); sin p
    calculable queda nulo y no cuenta como rechazo en «K_r de K».
  - Los campos y los motivos de un tramo no válido están en H18.
- **Fecha:** 2026-12-06

### H33 — Ciclo de vida de `threshold_tuning` (precisa H6)
- **Decisión:** el registro guarda el par en el que se ajustó (`pair_key`, `pair_label`), los
  umbrales aplicados (`applied`) y `edited_after`. En el cliente vive junto a la estrategia:
  sobrevive al cambio de par; editar los umbrales a mano lo conserva con
  `edited_after = true`; solo lo borran «Restaurar los umbrales por defecto», una nueva
  aplicación de la rejilla (que lo sustituye) o `aplicarRunConfig`. El servidor redacta el
  aviso con ese par: mismo par «Validación optimista: estos umbrales se eligieron con la
  validación de este par (K = 20).»; otro par «Estos umbrales se eligieron con la validación
  de KO/PEP (K = 20), no con la de este par. Para este par la validación no se usó en el
  ajuste, pero los umbrales no son los de partida: compáralos con los valores por defecto.»;
  editado, con « y después se editaron a mano». El ranking lo recibe siempre que la
  estrategia actual lo tenga.
- **Alternativas:** borrarlo al cambiar de par; borrarlo al editar los umbrales.
- **Justificación:** en el store la estrategia sobrevive al cambio de par: borrar el registro
  perdería la procedencia de unos umbrales que siguen ahí, y el ranking lanzado después no
  avisaría. Editar a mano tras ver la rejilla sigue estando informado por ella.
- **Concreción al implementar:**
  - Campos y límites de `ThresholdTuningRecord`: `k_evaluated` (1..192), `entry_values`
    (1..8 valores), `exit_values` (1..6), `stop_values` (1..4, o `None` = el stop de la
    estrategia), `chosen` y `previous` como celdas (valores, no índices),
    `evaluated_config_hash` (64 hexadecimales en minúscula), `pair_key` (≤ 200 caracteres),
    `pair_label` (≤ 100), `applied` y `edited_after` (`false` por defecto).
  - Formato de `pair_key`: `'proveedor:SÍMBOLO|proveedor:SÍMBOLO'`, con las piernas ordenadas
    (el orden de A y B no importa), el proveedor en minúscula y el símbolo en mayúscula, como
    `studies.pair_key`. `config_pair_key(pair)` y `pair_label(pair)` viven en `run_config.py`
    para que el servidor construya y compare la clave en un solo sitio.
  - «Editado» se detecta de forma conservadora: el sufijo aparece si `edited_after` es
    verdadero O si los umbrales actuales `(entry_z, exit_z, stop_z)` difieren de `applied`.
    «Mismo par» significa `record.pair_key == config_pair_key(config.pair)`.
  - `StudyUpdate.threshold_tuning` distingue «no enviado» (se conserva) de «`null`
    explícito» (se borra) con `model_fields_set`; la API no tiene otro centinela. Un registro
    lo sustituye.
  - El aviso de contaminación de `PUT /studies/{id}/config` solo aparece si la actualización
    añadió una entrada al historial con `after_test` y `kind == "parametros"`. Una
    actualización posterior que solo cambia la procedencia no muestra aviso (el estudio
    sigue contaminado).
  - `StudyStore.update_config` valida la `RunConfig` completa (`RunConfig.model_validate`)
    antes de escribir: las reglas que cruzan secciones, como el mínimo de la ventana de
    recalibración que depende de `analysis.maxlag`, dan 400 y el estudio guardado no cambia.
    El 400 de esa ruta tiene su propia descripción (`DIVISION_CONGELADA`, los códigos de la
    estrategia y `CONFIGURACION_ANALISIS_INVALIDA`); `FAMILIA_FDR_NO_COINCIDE` se cita como
    error que aparece al ejecutar o exportar el estudio.
- **Fecha:** 2026-12-06

### H34 — Segmento de un tramo del avance en el motor
- **Decisión:** `BacktestInput.segment` y `BacktestResult.segment` pasan a ser `Segment | None`;
  `None` = tramo de evaluación del avance. Sin aviso de formación y con «tramo» en el aviso de
  operación abierta. Los llamadores actuales siguen pasando un `Segment` (sin cambios en el
  JSON ni en el ZIP).
- **Alternativas:** `Segment.TRAIN` (aviso «DENTRO DE MUESTRA» falso); `Segment.VALIDATION`
  (confunde el tramo con la validación); un valor nuevo del enum (cambia el openapi y los enums
  del cliente).
- **Justificación:** el tramo no es ninguno de los tres segmentos de la división (H17).
- **Concreción al implementar:**
  - Con `segment = None`, el aviso de capital agotado es una constante aparte,
    `CAPITAL_EXHAUSTED_WARNING_TRAMO` («…durante el tramo.»); `CAPITAL_EXHAUSTED_WARNING` no
    cambia.
  - Los avisos de un tramo son solo los del motor más, con el z móvil,
    `ROLLING_Z_TRAMO_NOTE` (evita «formación» y «prueba»). El banner ilustrativo y las causas
    no se copian ahí (sus mensajes contienen «prueba de Engle–Granger»): van en sus campos.
- **Fecha:** 2026-12-06

### H35 — Robustez del ranking por par (complementa F41 e I2)
- **Decisión:** en las dos pasadas, un `LabError` o una excepción numérica (`LinAlgError`,
  `ValueError`, `FloatingPointError`, `ZeroDivisionError`, `OverflowError`) deja el par ⛔
  `CALCULO_NO_POSIBLE` (o `SIMULACION_NO_POSIBLE` en la pasada 2), con registro en el log; un
  par sin `PairAnalysis` queda fuera de la familia con su motivo. Las demás excepciones
  (errores de programación) tumban el trabajo con `ERROR_INTERNO`. La cabecera da el recuento
  si pasa del 10 %. La validación no simulada tiene su propia nota en `s_validacion`.
- **Alternativas:** capturar todo (`Exception`); no capturar nada.
- **Justificación:** un fallo numérico de un par no debe tirar un trabajo de 3 minutos, pero un
  error del código no debe esconderse como un estado estadístico.
- **Concreción al implementar:**
  - Un fallo numérico en la pasada 2 da `SIMULACION_NO_POSIBLE` con «El cálculo numérico falló
    en este par (detalle en el registro del servidor).» y `logger.exception`; internamente se
    envuelve en un `DataError` con código `CALCULO_NUMERICO`, pero el código visible de la
    causa sigue siendo `SIMULACION_NO_POSIBLE`.
  - `pydantic.ValidationError` hereda de `ValueError`, pero no se trata como numérica: se
    propaga como error de programación (`ERROR_INTERNO`).
  - Si `complete_ou_stability` falla (`LabError` o numérica), el par sigue clasificado:
    `cv_lambda = None` y esa mitad de s_calidad_ou vale 0, con la nota «CV de λ no calculable
    (la estabilidad del OU por ventanas falló)…».
  - La nota de ranking incompleto cuenta los pares cuya pasada 1 falló sobre los pares
    analizados de verdad (sin reservados ni series no cargadas) y aparece por encima del 10 %:
    «N pares no se pudieron calcular: el ranking está incompleto.» (o la forma en singular).
- **Fecha:** 2026-12-06

### H36 — Contrato de los trabajos del ranking (complementa F22, F41 y F45)
- **Decisión:** `JobManager.submit(kind, fn, *, title, exclusive_kind=None)`: con
  `exclusive_kind` comprueba que no haya otro trabajo de ese tipo pendiente o en curso y
  encola dentro de `self._lock`; si lo hay, `RANKING_EN_CURSO`. Lo usan `POST /universe/rank`
  y `/replay`. La exportación de un trabajo distingue `TRABAJO_NO_ENCONTRADO` (404),
  `TRABAJO_DE_OTRO_TIPO` (400), `TRABAJO_NO_TERMINADO` y `TRABAJO_SIN_RESULTADO` (409, en
  `CONFLICT_CODES`). Cada fila del ranking lleva solo `config_parts`; el `RunConfig` se
  reconstruye con `row_run_config` (servidor) o `configDeFila` (cliente). Como mucho 10
  resultados de ranking retenidos.
- **Alternativas:** comprobar en la ruta (carrera entre dos POST); un 400 genérico para la
  exportación; el `RunConfig` completo en cada fila (≈ 2 MB por resultado).
- **Justificación:** sin carreras; errores tipados en español (F45); memoria acotada.
- **Concreción al implementar:**
  - `row_run_config` fija `data_origin` por fila (`SINTETICO` si la fila es sintética), no el
    valor del universo, como hace `run_pair`. Lleva `threshold_tuning` de la configuración del
    ranking; `code_version`, `config_hash` y las semillas quedan vacíos porque los rellena
    `run_pair`.
  - Fixture `ranking.json` compartido con el cliente: `{descripcion, resultado, esperados}`
    (el resultado reducido a 2 filas clasificadas, 1 descartada dentro de la familia y 1
    fuera; `esperados` con `pair_key`, `tipo`, `con_familia` y `run_config`), con
    `SINT-UNI-01`, `02`, `06` y `08` (semilla 7) y la colineal `SINT-UNI-02X` (2 ×
    `SINT-UNI-02`), servidas desde memoria con instantáneas fijas `fixture_<símbolo>` y
    `code_version = 'fixture-ranking'`. Se compara como JSON (semántica), porque prettier lo
    reformatea.
  - La retención (H11) cuenta solo los trabajos de ese tipo con estado «completado»: los
    rankings cancelados o con error y las comparaciones no ocupan plaza. El límite global
    `max_jobs` (200) sigue aplicándose a todos los trabajos terminados.
  - `submit(exclusive_kind=X)` con un X sin entrada en `EXCLUSIVE_ERRORS` lanza
    `ValueError`: cada tipo exclusivo tiene su código y su mensaje en español.
    `RANKING_EN_CURSO` lleva `details {job_id, kind, status, progress, status_url}`, y su
    mensaje añade «Su cancelación ya se pidió…» si ya se había pedido cancelarlo.
  - Mensajes de `finished_result`: «El ranking aún se está calculando (45 %): espera a que
    termine para exportarlo», o «…aún está en espera de empezar a calcularse…» si está
    pendiente; «El ranking terminó con estado «cancelado» (código X) y no tiene resultado que
    exportar»; y `TRABAJO_NO_ENCONTRADO` de un ranking añade «Vuelve a calcular el ranking
    enviando ranking_config.json a POST /api/universe/rank/replay».
- **Fecha:** 2026-12-06

### H37 — Series del universo que no cargan
- **Decisión:** si una serie del universo (o su ejecutable) no se puede cargar, la serie entera
  va a `series_not_loaded`, con `exec_symbol` relleno cuando el fallo es del ejecutable, y sus
  pares salen de la familia con `SERIE_NO_CARGADA` y aparecen en `no_evaluados.csv`.
  `UniverseRankConfig.series` solo guarda las series cargadas (fijadas a su instantánea); las
  que fallaron no entran en el hash. Si cargan menos de 2: `DataError UNIVERSO_INSUFICIENTE`.
- **Alternativas:** fallar todo el ranking por una serie; analizar la serie sin su ejecutable.
- **Justificación:** un fallo de un proveedor no debe tirar un trabajo largo, pero tampoco
  puede cambiar en silencio la serie operada (§2.2). Fuera del hash, un replay con las mismas
  series cargadas da el mismo hash.
- **Fecha:** 2026-12-06

### H38 — Orden de las notas que genera el servidor
- **Decisión:** las notas tienen un orden fijo, para que los textos de la interfaz, el LEEME y
  las pruebas coincidan:
  - Cabecera del ranking: (1) aviso permanente del orden y de que no hay PnL de cartera,
    (2) umbrales uniformes con sus valores, (3) validación optimista por selección, (4) la
    prueba común no se mira, o no hay prueba común, (5) validación corta (< 126 sesiones),
    (6) ranking incompleto (H35), (7) procedencia de los umbrales de la rejilla con el par del
    registro (H6, H33), (8) datos SINTÉTICOS.
  - Avance por ventanas: (1) rango, (2) potencia con 504 observaciones (MATEMATICAS §13.3), (3) reutilización de la selección,
    (4) observaciones sin usar (si r > 0), (5) z móvil, (6) familia del ranking ignorada
    («…cada ventana del avance decide su estado con la familia propia del par (m = 2)…»)
    cuando la configuración trae `fdr_family`, (7) datos SINTÉTICOS, (8) notas de procedencia
    (selección y umbrales, sin la nota de familia).
  - Rejilla: el texto fijo del sesgo de selección (MATEMATICAS §16.4); las cifras de esta rejilla (K, error estándar, años,
    E[máx], E[máx]·error estándar, con coma decimal); la procedencia (con `selection_record`,
    la nota de la rejilla en lugar de la de `run_pair`; las notas de familia y de umbrales
    tal cual); las combinaciones omitidas; las que no se pudieron simular; «ninguna celda llega
    a 10 operaciones» si procede; y «La rejilla nunca cambia la estrategia…». Con la estrategia
    bloqueada: la nota de bloqueo y las notas de procedencia.
  - `bt.warnings` de un backtest: banner ilustrativo, aviso del z móvil, notas de procedencia
    (selección o familia, después umbrales), nota de recalibración (validación y prueba) y,
    al final, los avisos del propio motor.
- **Alternativas:** dejar el orden a cada llamador.
- **Justificación:** I4 (exportación determinista) y textos comparables entre pestañas.
- **Fecha:** 2026-12-06

### H39 — Lo que garantiza la familia BH del ranking (complementa E4, H1 y H21)
- **Decisión:** la afirmación que se documenta y se prueba es sobre los pares ✅, no sobre los
  rechazos brutos de BH. La prueba Monte Carlo (suite lenta, semillas 100–119 de `SINT-UNI`)
  exige que la FDP media de los ✅ sea ≤ q + 0,03 y que ningún falso rechazo de BH llegue a ✅.
  Medido: la FDP de los ✅ es 0 en las 20 semillas; la FDP media de los rechazos brutos (p
  ajustado ≤ 5 % en la dirección elegida) es 0,098, por encima de q + 0,03. BY
  (`fdr_method = "by"`) es la opción conservadora cuando la dependencia es fuerte. La
  documentación no dice que BH por sí solo mantenga la FDP ≤ q en un universo.
- **Alternativas:** afirmar el control de BH sobre los rechazos brutos; usar BY por defecto.
- **Justificación:** los pares que comparten serie son dependientes y no cumplen las
  condiciones de BH (independencia o dependencia positiva): los falsos rechazos llegan en
  bloque (dos grupos con tendencias que parecen cointegradas en la muestra, o una serie que no
  parece I(1); semilla 119: 36 falsos de 43 rechazos). Todos quedan «inestable» o «supuestos
  dudosos» por la estabilidad y las comprobaciones de I(1), nunca ✅. BY controla la FDR con
  cualquier dependencia, a costa de potencia: con m = 176 multiplica los p de BH por
  c(176) = 5,7505 (MATEMATICAS §5.6). Medido con BY en las mismas semillas: FDP media de los
  rechazos brutos 0,041 (semilla 119: 33 falsos de 40 rechazos) y FDP de los ✅ 0; con la
  semilla 7 da los mismos 5 ✅. BY reduce el problema pero no lo elimina: en la semilla 119
  los 36 falsos rechazos de BH salen «supuestos dudosos», porque alguna serie no parece I(1)
  y entonces los p de Engle–Granger de todos sus pares dejan de ser fiables a la vez; eso no
  lo corrige ningún ajuste por pruebas múltiples. BH sigue por defecto (E4) porque las demás
  comprobaciones filtran los rechazos en bloque.
- **Fecha:** 2026-12-06

### H40 — Contrato OpenAPI de las rutas de la fase 4 (complementa F45 y H25)
- **Decisión:** dos etiquetas nuevas en OpenAPI: «ranking» (`/universe/rank`, `/replay`,
  `/synthetic` y `/{job_id}/export`) y «avance por ventanas» (`/walkforward` y
  `/walkforward/export`), esta delante de «estudios»; `/backtest/thresholds` va en
  «backtest». Cada ruta lista en la descripción de su 400 los códigos que puede dar (H25) y,
  si crea un trabajo, un párrafo «Errores del trabajo»; `POST /backtest/compare` gana el suyo.
  Los errores comunes a todos los trabajos (`CARPETA_DATOS_SIN_PERMISOS`, `ERROR_INTERNO`)
  se documentan una sola vez, en `GET /api/jobs/{job_id}`, que remite a cada ruta que crea
  trabajos. El 422 solo se documenta en las rutas con entrada. El vocabulario promocional se
  comprueba con una prueba que recorre las respuestas HTTP, los LEEME de los ZIP y todos los
  esquemas de OpenAPI que alcanzan las 7 rutas nuevas; se admiten las negaciones de la forma
  «nunca «…»».
- **Alternativas:** las rutas bajo una etiqueta «universo» o «backtest»; repetir
  `CARPETA_DATOS_SIN_PERMISOS` en cada ruta; revisar el vocabulario a mano.
- **Justificación:** en `/docs` se navega por el mismo nombre que el tipo de trabajo; F45 dice
  que `GET /jobs/{id}` documenta los errores de los trabajos, y una sola mención evita
  duplicados que se desincronizan; una prueba no se olvida en el siguiente cambio de texto.
- **Fecha:** 2026-12-06

### H41 — Resultado del avance por ventanas en la API
- **Decisión:** `WalkForwardWindowOut` añade a lo que pedía el diseño `eg_p_adjusted` (el de
  la dirección elegida), `spread_units`, `estimation_label` y `evaluation_label` (H17), los
  avisos ilustrativos y `warnings`; `WalkForwardResult` añade `note`, `metric_help`,
  `execution_convention`, `time_unit`, `periods_per_year`, `initial_capital` y `split`. La
  serie diaria no se repite dentro de cada ventana: vive solo en `aggregate.daily`, con las
  columnas `ventana`, `dependiente` e `independiente`. La regla de §17 es también un validador
  del DTO: si `ou_valid` es falso y `lam`, `mu`, `sigma_eq` o `half_life` no son nulos, el
  modelo lanza `ValueError` y la ruta de trabajos lo trata como error de programación (500).
- **Alternativas:** un DTO mínimo sin esos campos; una tabla diaria por ventana; confiar solo
  en `walkforward_window_out` para anular los parámetros del OU.
- **Justificación:** el cliente pinta las ventanas y el agregado con el mismo vocabulario y
  las mismas explicaciones que el backtest, sin recalcular nada; el JSON es más pequeño
  (unos 184 KB con KO/PEP) y el agregado tiene la forma de `Pick<BacktestSegmentOut, 'daily' |
  'trades'>`; y la regla «sin OU válido no hay vida media ni bandas» queda defendida en dos
  sitios.
- **Fecha:** 2026-12-06

### H42 — Memoria de los rankings retenidos (modifica H11)
- **Decisión:** se acepta la memoria medida de los 10 resultados de ranking retenidos. Una fila
  ocupa unos 4 KB de JSON sin comprimir (medido con el universo SINTÉTICO: 4,1 KB de media,
  1,5 KB comprimida), sobre todo por los textos educativos de las causas y del desglose del
  puntaje. Con 30 series (435 pares) un resultado ronda los 2 MB y los 10 retenidos, unos
  20 MB, frente a los ≈ 0,8 MB por resultado y 8 MB en total que estimaba H11. No se recorta
  nada.
- **Alternativas:** retener menos resultados; quitar de las filas los textos y reconstruirlos
  en el cliente; comprimir los resultados en memoria; guardarlos en disco.
- **Justificación:** 20 MB es poco para un servidor local de uso educativo. Los textos vienen
  del servidor para que la interfaz, el LEEME y el informe digan lo mismo (H38), y las
  respuestas viajan comprimidas con gzip (el resultado del universo SINTÉTICO pasa de 449 KB
  a 21 KB). Reiniciar la API libera todo; un resultado que ya no está se recupera con
  `POST /universe/rank/replay` y su `ranking_config.json`. Guardar en disco cambiaría el
  contrato de los trabajos, que viven en memoria (F1 e I2).
- **Fecha:** 2026-12-06

### H43 — Vocabulario neutro de las métricas por operación
- **Decisión:** la interfaz llama «% con resultado positivo» a `win_rate` (antes «%
  ganadoras», cambiado en la pestaña 6 al añadir el avance por ventanas). Las ayudas de
  `avg_win` y `avg_loss`, también las del agregado del avance, dicen «operaciones cerradas con
  resultado positivo/negativo», nunca «ganadoras/perdedoras». El informe HTML conserva su
  rótulo «Aciertos».
- **Alternativas:** mantener «% ganadoras»; cambiar también el rótulo del informe HTML.
- **Justificación:** §17 prohíbe el lenguaje promocional, y «ganadora» sugiere una promesa
  sobre la estrategia; el término neutro describe lo mismo (PnL neto > 0 de una operación
  cerrada). El rótulo del informe no cambia porque con β fijo los bytes del ZIP deben seguir
  siendo los de la fase 3 (H24).
- **Fecha:** 2026-12-06

### H44 — Duración prevista del ranking (precisa H11 y A.8)
- **Decisión:** `estimarDuracionRanking(P, n̄)` (`lib/duracion.ts`) da
  T = P × 1,1·10⁻⁴ s × n̄ + 2 s de arranque (carga de las series, división común y DTO). La
  pestaña 3 pide confirmación (diálogo con la duración y las sugerencias de acortar el rango o
  quitar series) solo si T, arranque incluido, supera estrictamente 120 s; nunca recorta nada
  sola. n̄ sale de los metadatos de la caché, sin cargar series:
  n̄ = mínᵢ [n_obsᵢ × días comunes / días de cobertura de i] (`nObsComun`); el universo
  SINTÉTICO usa sus 1.500 observaciones. Ejemplos: 435 pares con n̄ = 1.500 → 72 s de cálculo
  (74 s con el arranque, sin confirmación); con n̄ = 4.000 → 191 s (193 s, con confirmación);
  las 14 series SINTÉTICAS (91 pares) → unos 17 s. No descuenta la caché de integración ni la
  estabilidad diferida. Durante el cálculo, el tiempo restante se estima con la velocidad real
  del trabajo (`estimarRestante`).
- **Alternativas:** la fórmula del diseño sin arranque; cargar las series para contar las
  fechas comunes exactas; recortar el rango automáticamente.
- **Justificación:** se estima antes de lanzar y sin peticiones; conservadora, para no prometer
  de menos (H11). Los ≈ 72 s y ≈ 191 s del diseño se siguen comprobando sin el arranque
  (`segundosCalculo`).
- **Fecha:** 2026-12-06

### H45 — Procedencia del ranking en el store (precisa H9, H28 y F.2)
- **Decisión:** `aplicarRunConfig` toma de la configuración de una fila, juntos,
  `analysis.fdr_family`, `selection_record` y `frozen_split` (la división común del ranking,
  `divisionCongelada` en el store). `construirRunConfig` solo los envía si no son nulos (sin
  claves vacías) y nunca con `include_test`. Reglas:
  - `setAnalisis` sin la familia la quita con el aviso «El análisis cambió: el par vuelve a
    m = 2 (familia propia).», que la pestaña 3 muestra en «Pruebas múltiples»; el botón
    «Volver a m = 2 (familia propia)» hace lo mismo a propósito, y otra familia la sustituye
    sin aviso. `selection_record` se conserva (D.4).
  - Cambiar `analysis.split` quita además la división congelada, con un aviso añadido.
  - Cambiar a otro par (otros activos A o B; `clavePar` con el criterio del servidor,
    `proveedor:SÍMBOLO` ordenados) borra los tres campos y el aviso. Intercambiar A y B borra
    la familia y la división, pero conserva `selection_record`: es el mismo par.
- **Alternativas:** aplicar solo la familia; borrar `selection_record` con cualquier cambio de
  piernas; conservar la familia al intercambiar A y B.
- **Justificación:** los tres campos describen el mismo cálculo del ranking y solo reproducen su
  estado juntos: con la familia sin la división común, los p propios no coinciden y el servidor
  responde `FAMILIA_FDR_NO_COINCIDE`. La familia lleva en las posiciones 0 y 1 los p de «A
  sobre B» y «B sobre A», que dejan de corresponder al intercambiar las piernas; el registro de
  selección describe el par, no el orden de sus piernas.
- **Fecha:** 2026-12-06

### H46 — Tabla del ranking: orden de la vista y columnas (precisa F.3 y H7)
- **Decisión:** el puesto es siempre el del puntaje con los pesos aplicados. La vista solo se
  puede reordenar por puntaje, p ajustado del universo o par (`ORDENES_PERMITIDOS`, con
  `aria-sort`); los empates se deshacen con el puesto. Sharpe y operaciones de validación,
  «Solo ilustrativo», «Prueba (solo estudio)», vida media y p original no tienen botón de
  orden. La columna «Prueba» muestra el estado del estudio y su nombre; la nota del servidor va
  en el `title`, nunca una métrica. Con menos de 10 operaciones (o `insufficient_sample`), la
  celda dice «muestra insuficiente». Unos pesos distintos de los del cálculo reordenan con
  `puntajeConPesos` y marcan la tabla; el ZIP de la pestaña 3 se pide con los pesos aplicados
  (`weights`) y el de la pestaña 8, con los del cálculo.
- **Alternativas:** ninguna columna ordenable; todas ordenables; ordenar por el Sharpe de
  validación.
- **Justificación:** p ajustado y par sirven para encontrar un par en la tabla sin convertir el
  ranking en una búsqueda por resultado (H7, §17). El Sharpe de validación ya pesa en s₆;
  ordenar por él sería elegir por la validación.
- **Fecha:** 2026-12-06

### H47 — «Elige el universo»: candidatas y proxies (precisa H31 y F.3)
- **Decisión:** las candidatas son el par actual, el universo SINTÉTICO de demostración y la
  caché local; la misma serie con dos instantáneas no se puede marcar dos veces. Una serie no
  ejecutable empieza sin proxy, salvo que el alumno ya eligiera su ejecutable en el par actual
  (se conserva); el proxy sugerido se ofrece sin marcar. Mezclar series SINTÉTICAS y reales lo
  avisa; la cabecera del resultado y cada fila de la tabla del ranking llevan la etiqueta
  SINTÉTICO. El estado y las funciones del universo viven en `Cointegracion/universo.ts`
  (hook `useUniverso`), no en el componente, por la regla de ESLint
  `react-refresh/only-export-components`.
- **Alternativas:** marcar el proxy sugerido; ignorar el ejecutable elegido en el par actual;
  admitir dos instantáneas de la misma serie.
- **Justificación:** §2.2 (nunca sustituir en silencio, pero tampoco olvidar lo que el alumno
  ya eligió) y §17 (lo SINTÉTICO siempre rotulado). Dos instantáneas de la misma serie darían
  un par colineal.
- **Fecha:** 2026-12-06

### H48 — Rejilla de umbrales en la pestaña 5 (precisa H20, H33 y D.3)
- **Decisión:** la sección «5. Ajuste de umbrales (validación)» va tras «z-score y umbrales»
  (las siguientes pasan a 6 y 7). El mapa es una tabla por stop (filas = entradas, columnas =
  salidas), con escala divergente centrada en 0, el valor escrito en cada celda y trama en las
  celdas «n < 10»; la lista completa de celdas va en una tabla dentro de un `<details>`. Los
  valores se escriben como listas con punto y coma y coma decimal, con las reglas de la API
  (cantidad, signo, repetidos) y sin números ambiguos. Si la configuración cambia después de
  calcular (salvo los tres umbrales y su procedencia), la rejilla ya no se puede usar.
  «Usar estos umbrales» siempre abre un diálogo; si hay un estudio abierto del mismo par, se
  puede aplicar también a él (`PUT /studies/{id}/config` con `threshold_tuning`) y, si su
  prueba ya se ejecutó, el diálogo avisa de la contaminación; un estudio de otro par no se
  ofrece. Los textos de C.5 (SINT-RUP y la potencia de un tramo) se repiten en
  `Estrategia/textos.ts` con las mismas cifras que `POTENCIA_TRAMOS` de Aprende, porque una
  pestaña no importa de la carpeta de otra.
- **Alternativas:** un mapa de calor de Plotly sin valores; aplicar la celda señalada sin
  diálogo; cambiar los umbrales de cualquier estudio abierto.
- **Justificación:** el color nunca va solo (F.5); la rejilla nunca se aplica sola (§8.1 y §17);
  un estudio con la prueba ya vista no cambia en silencio (F2 y F24).
- **Fecha:** 2026-12-06

### H49 — Avance por ventanas y comparación de β en la pestaña 6 (precisa H13, H19 y C.4)
- **Decisión:** índice de la pestaña: «3. β fijo frente a recalibrado», «4. Comparar pares»,
  «5. Avance por ventanas (walk-forward)» y «6. Estudio y prueba fuera de muestra».
  - El avance usa la configuración actual, muestra E = 504, V = 126 y el paso de 126 como datos
    fijos con su porqué, prevé las ventanas con la división del último análisis y no se lanza
    (lo explica) con β recalibrado ni con un mínimo de formación o una ventana de estabilidad
    mayores que 504. Su ZIP lo recalcula el servidor con la misma configuración
    (`POST /walkforward/export`), y la interfaz lo avisa.
  - La comparación de β hace dos `POST /backtest` (β fijo y recalibrado, con la ventana y la
    frecuencia de «5. Estrategia» o 252 y 21) y compara solo la validación: rebalanceos y su
    coste aparte, la diferencia «recalibrado − fijo» sin elegir un modo y β por tramo en
    escalones frente al β fijo. No está disponible con el z móvil.
  - Las funciones puras de las dos secciones van en `Backtest/fase4.ts`.
- **Alternativas:** E y V editables; comparar también la prueba; un endpoint de comparación.
- **Justificación:** editar E y V sería otra forma de optimizar con la validación (H13). La
  prueba solo se mira dentro de un estudio, una vez; la formación usa siempre el β fijo y sería
  igual en los dos modos. Dos backtests no necesitan contrato nuevo (H19).
- **Fecha:** 2026-12-06

### H50 — Pestaña 8 y Aprende de la fase 4 (precisa F.1, F.6 y H24)
- **Decisión:**
  - `ARCHIVOS_FASE4` es un arreglo aparte de los seis archivos del ZIP de un par, en el orden
    en que la API escribe cada ZIP.
  - La sección «Resultados de ranking, avance y rejilla» de la pestaña 8 lista los trabajos de
    tipo «ranking» terminados que el servidor aún guarda (`GET /api/jobs`, del más reciente al
    más antiguo), cada uno con su ZIP. La lista se vuelve a pedir cada vez que la pestaña pasa
    a estar activa, porque las pestañas siguen montadas. Si un ranking ya no está en memoria,
    explica cómo reproducirlo con su `ranking_config.json`.
  - El ZIP del avance de la pestaña 8 es el de la configuración FIJADA del último análisis (no
    el de un trabajo de avance concreto), o el motivo por el que no se puede (β recalibrado,
    parámetros del análisis mayores que 504, menos de 630 observaciones). La rejilla no tiene
    ZIP: su procedencia viaja en `run_config.json`.
  - Aprende gana los temas 11 a 14 (familia del universo y ranking, avance por ventanas,
    recalibración de β, rejilla y sesgo de selección), entre «Métricas» y «Cuándo NO aplica»
    (16 temas en total), y una tarjeta del glosario con los conceptos de la fase 4 que da
    `glossary.terms`, con enlaces construidos desde `related`. Sus cifras salen de
    `ejemplos.ts`, probado contra MATEMATICAS (G69).
- **Alternativas:** añadir los archivos nuevos al arreglo de los seis; leer la lista de
  rankings una sola vez; exportar el avance de un trabajo concreto; temas nuevos al final.
- **Justificación:** el test de los seis archivos del ZIP de un par sigue igual (H24). Un
  ranking calculado después de la primera visita aparece sin pulsar «Recargar». La
  configuración fijada es la que ya exporta la pestaña 8 para el par. Los temas nuevos usan
  conceptos de «Métricas» y preparan «Cuándo NO aplica».
- **Fecha:** 2026-12-06

### H51 — Pruebas de navegador de la fase 4 (precisa WP10d y G80)
- **Decisión:** tres pruebas nuevas en `frontend/e2e/` (`ranking.e2e.ts`, `avance.e2e.ts` y
  `rejilla.e2e.ts`), con utilidades comunes en `e2e/fase4.ts`: vocabulario prohibido,
  vigilancia de `include_test` (solo se admite en `/studies/{id}/test`) y comprobación de que
  nada desborda a 768 px. Se ejecutan sin red a 1280 y a 768 px con `make e2e-todo` (el avance
  y la rejilla preparan el par con `window.__lab`, que solo existe en desarrollo). La prueba
  del ranking espera 5 pares ✅ del universo SINTÉTICO, todos cointegrados por construcción
  (MATEMATICAS §5.6), y no los 4 del diseño, que eran de un generador anterior.
- **Alternativas:** una prueba única para toda la fase; comprobar solo el escritorio.
- **Justificación:** cada flujo falla por separado y con su mensaje; 768 px es el ancho mínimo
  de F.5. La cifra la fija el generador definitivo (H21), no el diseño.
- **Fecha:** 2026-12-06

### H52 — Campos desconocidos rechazados en cualquier nivel (revisión de la fase 4; precisa H13)
- **Decisión:** todas las entradas de la API (`RunConfigIn` y sus submodelos, también
  `fdr_family`, `beta_recalibration`, `frozen_split`, `threshold_tuning` y `selection_record`;
  las peticiones del ranking, del avance y de la rejilla, y los parches de
  `PUT /studies/{id}/config`) usan `extra="forbid"` en todos los niveles: una clave que no
  conocen responde 422 `PETICION_INVALIDA` «campo no permitido» con la ruta completa (por
  ejemplo, `config.costs.slipage_bps_equity`), sin crear trabajos ni cargar datos. Solo los
  metadatos informativos (`series`, `series_meta`) y `seeds` admiten claves nuevas. `E`, `V`,
  `step`, `estimation_obs` y `evaluation_obs` del avance responden con el mensaje de H13 en
  cualquier nivel, no solo en la raíz, `config`, `config.analysis` y `config.strategy`. Los
  `run_config.json` de `/runs/replay` y los estudios guardados se siguen leyendo con los
  modelos del núcleo.
- **Alternativas:** seguir ignorando las claves anidadas (el comportamiento de pydantic por
  defecto); avisar en `notes` sin rechazar; rechazar solo en las rutas de la fase 4.
- **Justificación:** antes, `"analysis": {"fdr_metod": "by"}` calculaba con BH y
  `"costs": {"slipage_bps_equity": 50}` con 5 pb, con el mismo hash que la petición por
  defecto: el alumno creía haber cambiado un parámetro que no cambió. Rechazar no rompe ningún
  uso legítimo: ningún campo se ha eliminado nunca de los modelos (historia de git), las 59
  configuraciones de los fixtures de las fases 3 y 4 validan, toda configuración que devuelve
  el laboratorio se puede reenviar tal cual (probado) y el frontend no envía claves
  desconocidas (comprobación de tipos y pruebas de navegador). Pruebas:
  `tests/api/test_api_campos_desconocidos.py`.
- **Fecha:** 2026-12-06

### H53 — La reproducción de un ranking se detiene si falta una serie fijada (revisión de la fase 4; precisa H29)
- **Decisión:** `POST /universe/rank/replay` carga TODAS las series fijadas en
  `ranking_config.json`. Si alguna no se carga (en la práctica, una instantánea que no está en
  la caché), el trabajo termina en «error» con el código de ese fallo
  (`SNAPSHOT_NO_ENCONTRADO`), un mensaje que nombra las series que faltan y explica cómo
  recuperarlas, y `details` con `pedidas`, `cargadas` y `series_no_cargadas`. Un ranking
  nuevo (`POST /universe/rank`) sigue tolerando series que no cargan (`series_not_loaded`).
- **Alternativas:** completar la reproducción con las series disponibles y una nota; avisar
  solo en la interfaz.
- **Justificación:** con una instantánea de menos, la reproducción terminaba «completado» con
  otro universo, otra familia de la corrección por pruebas múltiples (m de 182 a 156 en el caso
  medido) y otro hash: no reproducía el ranking del archivo y no lo decía. Una reproducción
  que no puede ser fiel debe fallar con su motivo.
- **Fecha:** 2026-12-06

### H54 — Coste acotado de la rejilla con recalibración de β y 504 propio (revisión de la fase 4; precisa H20)
- **Decisión:**
  - La rejilla sigue siendo síncrona. Los tramos de la recalibración de β se estiman una sola
    vez por petición (`run_pair` los deja en `RunResult.recalibration` y la validación de la
    rejilla los reutiliza); antes se estimaban dos veces.
  - Con recalibración, la rejilla admite como mucho 1.000 recalibraciones en la validación
    (⌈n_validación / every⌉). Si hay más, responde 400 `CONFIGURACION_ESTRATEGIA_INVALIDA`
    antes de estimar ningún tramo (con `frozen_split`, sin leer datos), con el tiempo
    estimado y el «every» mínimo que cabe (`details.every_minimo`). `POST /backtest` no tiene
    esa cota: estima los tramos una sola vez.
  - nginx traduce el 504 por `proxy_read_timeout` (300 s) a un JSON propio,
    `API_TIEMPO_AGOTADO` («La API del laboratorio no respondió en 300 s…»,
    `details.limite_s = 300`), en lugar del 503 `API_NO_DISPONIBLE` que culpaba a una API
    caída.
- **Alternativas:** convertir la rejilla con recalibración en un trabajo con progreso y
  cancelación (como el avance); exigir un «every» mínimo fijo (por ejemplo, 5); prohibir la
  recalibración en la rejilla.
- **Justificación:** la revisión midió, con 192 combinaciones, 16 s (7.560 observaciones,
  ventana 60, «every» 1), 53 s (ventana 2.520), 162 s (validación del 60 %) y 559 s (20.000
  observaciones, validación del 80 %); pasados 300 s nginx cortaba con un 503 engañoso y el
  cálculo seguía en el servidor. Cada recalibración cuesta unos 3 + 0,0055·w ms (w =
  ventana): unos 17 ms con 2.520, y la rejilla la pagaba dos veces. Con la reutilización, el
  caso de 53 s baja a 28 s y el de 16 s a 10 s; con la cota, el peor caso admitido (12.000
  observaciones de validación, ventana 2.520, «every» 12) tarda unos 34 s y el peor con β
  fijo, unos 15 s. Una cota en recalibraciones, y no un «every» mínimo, admite «every» = 1
  con validaciones cortas, que es el uso educativo habitual. Convertirla en trabajo cambiaría
  el contrato y la interfaz de la pestaña 5 para un caso que la cota ya resuelve. El backtest
  del par con «every» = 1, ventana 2.520 y 8.000 observaciones de validación y prueba tarda
  unos 127 s, por debajo del límite del proxy.
- **Fecha:** 2026-12-06

### H55 — `PUT /studies/{id}/config` comprueba la familia y aplica los cambios bajo el lock (revisión de la fase 4)
- **Decisión:** `StudyStore.apply_config_update` mezcla los campos enviados con la
  configuración guardada DENTRO del lock del estudio, y el aviso de contaminación se calcula
  con el cambio que realmente se registró. Si cambia `analysis` y la configuración nueva
  conserva `analysis.fdr_family`, antes de guardar repite el análisis de formación con los
  datos fijados del estudio (la misma comprobación que `POST /studies`): si la familia ya no
  coincide, 400 `FAMILIA_FDR_NO_COINCIDE` y el estudio no cambia (ni se marca como
  contaminado). Para cambiar el análisis de un estudio con familia hay que enviar también
  `analysis.fdr_family = null`. Un cambio solo de la estrategia o de los costes no vuelve a
  analizar.
- **Alternativas:** quitar la familia automáticamente con una nota; comprobarla solo al
  ejecutar o exportar (lo que hacía hasta ahora, documentado en ARQUITECTURA §3.3); un lock
  global en el router.
- **Justificación:** el PUT aceptaba con 200 un cambio (p. ej. `spread_type` = «precio») que
  dejaba el estudio inservible: después la prueba, el informe y la exportación respondían 400,
  y si la prueba ya se había visto el estudio quedaba contaminado para siempre por un cambio
  inutilizable. También aceptaba una familia inventada que `POST /studies` rechaza. Con la
  mezcla fuera del lock, dos PUT simultáneos sobre campos distintos de la misma sección
  perdían uno de los dos (4 de 30 intentos en la revisión) aunque ambos respondían 200.
  Quitar la familia en silencio cambiaría la corrección por pruebas múltiples sin que el
  alumno lo pidiera. Pruebas: `tests/api/test_api_estudios_config.py`.
- **Fecha:** 2026-12-06

### H56 — Retención de 10 resultados del avance por ventanas (revisión de la fase 4; precisa H42)
- **Decisión:** el gestor de trabajos guarda como mucho los 10 resultados más recientes del
  avance por ventanas («completado»), como los del ranking (`MAX_WALKFORWARD_RESULTS`). Al
  descartar uno, su `GET /jobs/{id}` responde 404 `TRABAJO_NO_ENCONTRADO` con un mensaje que
  propone relanzarlo con `POST /walkforward` y la misma configuración fijada (el resultado es
  el mismo) o descargar su ZIP con `POST /walkforward/export`. El gestor recuerda el tipo de
  los últimos 1.000 trabajos descartados para dar esa pista.
- **Alternativas:** dejar el límite general de 200 trabajos; guardar solo el resumen de cada
  ventana; un límite por memoria.
- **Justificación:** cada resultado lleva el diario y las operaciones de todas las ventanas:
  de 2,5 MB (7.560 observaciones) a 6,9 MB de JSON (20.000), unos 20 MB de memoria del
  proceso en el segundo caso. Doscientos avances largos serían del orden de 4 GB. Con 10, el
  peor caso ronda los 200 MB, y el avance es determinista con la configuración fijada, así que
  recalcularlo da lo mismo.
- **Fecha:** 2026-12-06

### H57 — La pestaña 3 sigue un ranking que no lanzó ella (revisión de la fase 4; precisa H11 y H36)
- **Decisión:** al abrirse, «Ranking de pares» consulta `GET /api/jobs` y, si hay un trabajo
  `ranking` pendiente o en curso, lo sigue como si lo hubiera lanzado (progreso, «Cancelar» y
  resultado) con una nota que explica de dónde viene (se recargó la página o se lanzó desde
  otra pestaña del navegador). Si al calcular o reproducir un ranking la API responde 400
  `RANKING_EN_CURSO`, la vista sigue el trabajo de `details.job_id` en lugar de mostrar solo
  el error. `useTrabajo` gana `seguir(id)`, que sondea un trabajo existente sin crearlo.
- **Alternativas:** guardar el id del trabajo en `localStorage`; dejar el error
  `RANKING_EN_CURSO` y pedir al alumno que espere; cancelar en el servidor el ranking anterior
  al lanzar otro.
- **Justificación:** el ranking vive en el estado local de la vista (H22). Tras recargar, el
  trabajo seguía ocupando el servidor (un ranking a la vez, H36) sin progreso ni «Cancelar»
  visibles, y cualquier ranking nuevo acababa en `RANKING_EN_CURSO` hasta que terminaba. La
  API ya dice qué ranking está en marcha; guardar el id en el navegador no cubre otra pestaña
  y cancelar el anterior tiraría trabajo que alguien sí espera. Pruebas: `Ranking.test.tsx`
  (H57) y `useTrabajo.test.ts` (`seguir`).
- **Fecha:** 2026-12-06

### H58 — Columna «Prueba» vigente y estudios creados desde el ranking (revisión de la fase 4; precisa H7 y H46)
- **Decisión:** la columna «Prueba (solo estudio)» combina el `test_column` del servidor con
  la lista de estudios del store (`columnaPruebaVigente`, `Cointegracion/columnaPrueba.ts`):
  el estudio que nombra el servidor toma su estado actual (pendiente, ejecutada o
  contaminada) y un estudio creado desde la misma fila cuenta como «pendiente (reservada)»
  hasta que la lista diga otra cosa; gana el estado más grave y la nota dice que se actualizó.
  Después de crearlo, el botón de la fila dice «Estudio creado» y queda desactivado; si el par
  ya tenía un estudio, el diálogo lo avisa antes de crear otro. El nombre por defecto lleva la
  fecha y la hora UTC («Ranking 1a2b3c4d · KO / PEP · 2026-12-06 14:05 UTC»). La columna
  nunca lleva métricas de la prueba.
- **Alternativas:** recalcular el ranking tras crear un estudio; pedir de nuevo la columna al
  servidor; quitar la columna después de crear un estudio.
- **Justificación:** el servidor calcula la columna al terminar el ranking; después, la fila
  seguía diciendo «Sin estudio» aunque el alumno acababa de crear uno (o ejecutar su prueba en
  la pestaña 6), y el botón dejaba crear duplicados en silencio con el mismo nombre (dos
  rankings del mismo universo tienen el mismo hash). La lista de estudios ya se recarga en
  esos dos momentos, así que no hace falta otra petición. Pruebas: `columnaPrueba.test.ts` y
  `Ranking.test.tsx` (H58).
- **Fecha:** 2026-12-06

### H59 — Las tablas de la fase 4 caben a 1280 px y la tarjeta de β a 390 px (revisión de la fase 4; precisa H46 y H49)
- **Decisión:**
  - `TablaDatos` acepta `ajustarTitulo`: los títulos de columna pueden partirse en varias
    líneas (alineados abajo) en lugar de ir en una sola.
  - Tabla del ranking: «Detalle» pasa a la columna «Acciones», que queda fija a la derecha
    (`sticky`) aunque la tabla se desplace (con el desglose s₁…s₆ o a 768 px).
  - Pestaña 6: la tabla por ventana se divide en dos («Ventanas del avance: estimación,
    dirección y estado» y «Resultado de cada tramo de evaluación»), y en la de operaciones el
    número dentro del tramo va bajo la ventana («n.º 2») y la entrada y la salida comparten
    celda («→ salida»).
  - Tarjeta «β fijo o recalibrado»: los hijos de su rejilla llevan `min-w-0`.
- **Alternativas:** desplazamiento horizontal con la primera columna fija; ocultar columnas
  según el ancho; reducir el tamaño de letra.
- **Justificación:** a 1280 px la tabla del ranking medía unos 1.750 px y escondía
  «Prueba (solo estudio)» y las acciones; la de ventanas, 1.870 px (15 columnas), y la de
  operaciones, 934 px en 860. A 390 px la tarjeta de β medía 493 px y desbordaba la página.
  Medido después: ranking 1.230 de 1.230 px, ventanas 860 y 860 de 860, operaciones 860 de
  860. Ocultar columnas escondería el estado del tramo o la prueba reservada, que son la
  información importante. Pruebas: `e2e/ranking.e2e.ts`, `e2e/avance.e2e.ts`
  (`tablasQueNoCaben`, `visibleEnSuTabla`) y `e2e/rejilla.e2e.ts` (390 px).
- **Fecha:** 2026-12-06

### H60 — Rankings distinguibles en «8. Exportación» (revisión de la fase 4; precisa H24 y H50)
- **Decisión:** `GET /api/jobs` (y `GET /api/jobs/{id}`) añade a cada trabajo `detail`
  (texto o null), un resumen del resultado que calcula el gestor al terminar
  (`JobManager.submit(..., describe=...)`; si el resumen falla, queda null y el trabajo no se
  ve afectado). Las comparaciones y los avances no lo dan (null), así que, con β fijo, el
  trabajo de la comparación solo gana un campo vacío más. Para el ranking (cálculo y
  reproducción): «ranking 1a2b3c4d · 5 pares clasificados de 91 · m = 182». La pestaña 8 lo
  muestra junto al título (o «trabajo <8 primeros caracteres del id>» si no lo hay), también
  en la etiqueta accesible de la descarga, y marca «el que ves en «3. Cointegración»» en el
  ranking que muestra la pestaña 3 (`store/rankingVisto.ts`, que la vista del ranking fija y
  borra al desmontarse).
- **Alternativas:** pedir `GET /jobs/{id}` de cada ranking para leer su hash; poner el hash
  en el título del trabajo al crearlo (aún no se conoce); guardar el resultado del ranking en
  el store global.
- **Justificación:** dos rankings del mismo universo con otra configuración aparecían en la
  lista con el mismo título y la misma hora aproximada, sin forma de saber cuál se descargaba.
  Pedir cada resultado completo costaría varios MB por ranking; el hash solo se conoce al
  terminar. El resultado del ranking sigue en el estado local de la vista (H22): al store va
  solo el id. Pruebas: `test_api_universe.py` (`test_el_listado_de_trabajos_distingue_rankings_por_su_hash`
  y `test_el_resumen_nunca_hace_fallar_el_trabajo`), `Exportacion.test.tsx` y
  `Ranking.test.tsx` (H60).
- **Fecha:** 2026-12-06

### H61 — Contraste del mapa de la rejilla con la trama de muestra insuficiente (revisión de la fase 4; precisa H48)
- **Decisión:** `colorSharpe(sharpe, escala, trama)` calcula el contraste del texto contra el
  fondo efectivo de la celda: su color y, si la celda lleva la trama de muestra insuficiente,
  también la raya (tinta al 22 %, `TRAMA_ALFA`, compartida con `MapaRejilla` por
  `TRAMA_CSS`). Elige entre blanco y tinta el que más contraste da; si ninguno llega a 4,5:1
  (con 0,05 de margen por el redondeo a 8 bits), el valor se escribe sobre una pastilla
  sólida (fondo blanco, texto en tinta) y la leyenda lo explica: «recuadro blanco = el valor
  se escribe sobre fondo sólido para leerse; el color de la celda es el de alrededor».
- **Alternativas:** aclarar la escala de colores; quitar la trama y marcar la muestra
  insuficiente solo con el símbolo; un contorno de texto.
- **Justificación:** en la rejilla por defecto del par SINTÉTICO, 12 de 20 celdas quedaban
  por debajo de WCAG AA (4,5:1; el valor no es texto grande): la celda de los umbrales
  actuales tenía 3,86:1 sobre el color liso y 2,92:1 sobre la raya. En los azules intermedios
  ni el blanco ni la tinta llegan a 4,5:1, así que elegir mejor el color del texto no basta.
  Aclarar la escala reduce la diferencia entre Sharpe cercanos, y la trama es la señal visual
  de «no te fíes de esta celda». Medido en el navegador después: 20 celdas, 11 con pastilla,
  contraste mínimo 4,62:1. Prueba: `rejilla.test.ts` recorre toda la escala, con y sin
  trama, con un cálculo WCAG independiente.
- **Fecha:** 2026-12-06

### H62 — Rótulos y valores de los gráficos del avance (revisión de la fase 4; precisa H49)
- **Decisión:** en la curva de capital y el drawdown por tramos se rotula uno de cada
  ⌈n / 8⌉ tramos (34 tramos → T1, T6, …, T31; las sombras siguen alternando en cada uno) y la
  descripción del gráfico lo dice. En las barras del PnL por tramo el valor se escribe solo con
  12 tramos o menos, sin la moneda (está en el eje), a 11 px, fuera de la barra y con
  `uniformtext` {minsize 10, mode «hide»}: Plotly oculta un valor que no cabe en lugar de
  encogerlo. Los coeficientes de los tramos (α, β, σ_eq) se escriben con 4 decimales fijos
  (`coef`, `Backtest/fase4.ts`), también en la tabla por ventana.
- **Alternativas:** rotar los rótulos; un deslizador de rango; escribir siempre todos los
  valores.
- **Justificación:** con 34 tramos los rótulos T1…T34 se pisaban en una tira ilegible, y
  Plotly encogía los valores de las barras para que cupieran (factor 0,59 a 1280 px y 0,43 a
  390 px: unos 5–7 px). Con 4 decimales mínimos y ceros finales quitados, la tabla
  mezclaba «0,007» con «0,0123», y dos β parecidos no se comparaban a simple vista. Pruebas:
  `graficosVentanas.test.ts` y `ComparacionBeta.test.tsx`.
- **Fecha:** 2026-12-06

### H63 — Aviso de ranking de otro universo (revisión de la fase 4; precisa H45 y H47)
- **Decisión:** si el alumno cambia las series marcadas después de calcular un ranking, la
  vista lo avisa sobre el resultado («Resultado de otro universo»: «Este resultado se
  calculó con otro universo (…)», con las series añadidas y quitadas, y pide volver a
  calcularlo). Se comparan proveedor, símbolo y ejecutable
  de `config.series` y `series_not_loaded` con las marcadas (`cambioDeUniverso`,
  `Cointegracion/universo.ts`); las instantáneas no cuentan. El resultado no se borra.
- **Alternativas:** borrar el resultado al cambiar el universo; desactivar el universo
  mientras haya un resultado.
- **Justificación:** el resultado seguía en pantalla con el universo nuevo marcado y no había
  forma de saber que no le correspondía. Borrarlo perdería un cálculo de minutos por un clic
  de más; volver a marcar las mismas series quita el aviso. Pruebas: `universo.test.ts` y
  `Ranking.test.tsx`.
- **Fecha:** 2026-12-06

### H64 — Cota de la rejilla avisada antes de enviar y 504 sin cuerpo (revisión de la fase 4; precisa H54)
- **Decisión:**
  - Con β recalibrado, «Ajustar umbrales» calcula las recalibraciones que haría la rejilla
    (⌈n_validación / every⌉) con la validación de la división congelada o del último análisis
    del par. Si pasan de 1.000, avisa antes de enviar y ofrece el botón «Recalibrar cada N
    observaciones» (N = ⌈n_validación / 1.000⌉), que cambia «Recalibrar cada» en «β fijo o
    recalibrado» si cabe en la ventana. Si el servidor responde 400
    `CONFIGURACION_ESTRATEGIA_INVALIDA` con `details.every_minimo`, ofrece el mismo botón con
    ese valor. La cota la aplica siempre el servidor.
  - El cliente trata un 504 sin cuerpo JSON (un servidor intermedio que no es el nginx del
    laboratorio, como el proxy de desarrollo) como `API_TIEMPO_AGOTADO`, el código del 504
    propio de nginx (H54), con un mensaje que dice que el cálculo puede seguir en el servidor
    y cómo pedir menos trabajo.
- **Alternativas:** dejar que el alumno lea el error del servidor y cambie el valor a mano;
  usar la validación de la configuración fijada (`configFijada`).
- **Justificación:** el 400 llegaba después de pulsar y el alumno tenía que buscar en otra
  tarjeta qué cambiar. `configFijada` se borra con cualquier cambio de la estrategia
  (también al activar la recalibración), así que el aviso no aparecería nunca en el uso real;
  el análisis se conserva (solo queda «desactualizado») y se borra si cambia la división.
  Un 504 sin cuerpo se mostraba como API_NO_DISPONIBLE (no se pudo conectar), aunque la API
  seguía calculando. Pruebas: `rejilla.test.ts`, `AjusteUmbrales.test.tsx` y `api.test.ts`.
- **Fecha:** 2026-12-06

## Revisión de la fase 4, ronda 2

### H65 — Lo que BH controla, dicho igual en todos los textos (revisión de la fase 4, ronda 2; precisa H39)
- **Decisión:** GUIA 3.1, README, MATEMATICAS §5.6 y el glosario (`familia_fdr_universo`)
  dicen lo mismo: Benjamini–Hochberg controla la proporción **esperada** de falsos
  descubrimientos (FDR) bajo independencia o dependencia positiva, nunca la proporción de una
  tabla concreta (FDP); con series compartidas en un universo, ni siquiera la esperada está
  garantizada. La medición en 20 semillas sintéticas de §5.6 se presenta como una estimación
  de la FDR en esos datos, no como garantía. El p ajustado del universo «suele ser mayor» que
  el del par aislado, pero puede salir algo menor (pasó en 23 de 91 pares de la demo).
- **Alternativas:** dejar «sin ✅ falsos salvo series compartidas»; quitar la medición de
  §5.6.
- **Justificación:** la GUIA atribuía a BH la ausencia de falsos en la tabla, §5.6 convertía
  una media de 20 semillas en una promesa y el glosario afirmaba una desigualdad que los datos
  de la propia demo desmienten (la familia con otras señales fuertes puede bajar el umbral de
  un par). §17 prohíbe decir que BH controla por sí solo la FDP. Pruebas:
  `tests/unit/test_textos_alumno.py` (GUIA 3.1, README, §5.6 y glosario).
- **Fecha:** 2026-12-07

### H66 — Historial común insuficiente: solo se culpa a la serie que lo acorta de verdad (revisión de la fase 4, ronda 2; precisa H26)
- **Decisión:** cuando la formación común del universo queda por debajo de `min_train_obs`,
  `UNIVERSO_SIN_HISTORIAL_COMUN` nombra en `details.serie_que_acorta` solo una serie (con su
  ejecutable) cuya retirada alarga de verdad la intersección. Si todas cubren las mismas
  fechas, lo dice y propone la fracción de formación mínima que llegaría
  (`details.formacion_minima`, p. ej. 33,4 %). La pestaña 3 ofrece «Quitar <serie> del
  universo» solo si llega `serie_que_acorta`.
- **Alternativas:** seguir nombrando la serie más corta aunque quitarla no cambie nada; no
  nombrar ninguna.
- **Justificación:** con una división cuya formación quedaba justo por debajo del mínimo, el
  mensaje culpaba a una serie cualquiera y el botón «Quitar» no arreglaba el problema: el
  límite venía de la fracción de formación, no de una serie. Pruebas:
  `test_ranking_familia.py` (dos casos) y `Ranking.test.tsx` («historial común corto…»).
- **Fecha:** 2026-12-07

### H67 — Ranking con β recalibrado: se dice en notas, CSV y cada fila (revisión de la fase 4, ronda 2; precisa H18 y H32)
- **Decisión:** si la estrategia del ranking lleva `beta_recalibration`, `result.notes` añade
  la nota «La validación de cada par usa β recalibrado por tramos (ventana de W
  observaciones, cada E)…» (pestaña 3 y LEEME). `ValidationSummary` añade
  `recalibration_valid` y `recalibration_segments` (null con β fijo), que `ranking.csv` lleva
  en `tramos_validos_validacion` y `tramos_validacion`, y la tabla muestra «tramos de β
  válidos: k de N». Un par sin ningún tramo válido tiene s₆ con el motivo «ningún tramo de la
  recalibración de β fue válido…» en lugar de «sin operaciones», y una nota global lista
  cuántos pares están así. No hay 400: la ventana se mide en observaciones de cada par.
- **Alternativas:** rechazar la recalibración en el ranking; rechazar una ventana mayor que
  los datos.
- **Justificación:** con β recalibrado nada decía que la validación lo usaba, y con una
  ventana mayor que los datos todos los pares salían con 0 operaciones sin explicación. El
  backtest de un par tampoco rechaza esa ventana (H32): rechazarla solo aquí haría distintos
  los dos caminos. Pruebas: `test_integration_fase4_coherencia.py` (dos casos) y
  `Ranking.test.tsx` (H67).
- **Fecha:** 2026-12-07

### H68 — Nota de potencia del avance según la formación (revisión de la fase 4, ronda 2; precisa B.5)
- **Decisión:** la nota obligatoria de potencia del avance (`walkforward.power_note`) solo
  dice «menos potencia» si la formación completa tiene más de 504 observaciones. Si tiene
  504 o menos usa `POWER_NOTE_NOT_SMALLER`: «tantas como / más que las N de la formación
  completa: frente a ella no pierde potencia. Aun así, con 504 observaciones… una ventana
  «sin operar» no prueba que la relación se haya roto». La pestaña 6 (`textoPotenciaAvance`)
  y MATEMATICAS §13 dicen lo mismo.
- **Alternativas:** quitar la comparación con la formación; dejar el texto fijo.
- **Justificación:** con 504 frente a 504 (o 450) el texto afirmaba algo falso. La parte que
  sí vale siempre (504 observaciones pueden no bastar para detectar la relación) se
  conserva. Pruebas: `test_integration_walkforward.py` (504 y 378 frente a 900) y
  `fase4.test.ts`.
- **Fecha:** 2026-12-07

### H69 — Las causas de una ventana del avance nombran la ventana de estimación (revisión de la fase 4, ronda 2; precisa H14)
- **Decisión:** `analyze_pair` recibe `sample` («formacion» por defecto, «ventana» desde el
  avance). Con «ventana», las causas `SERIE_NO_I1`, la evidencia y el filtro de correlación
  dicen «en la ventana de estimación» en lugar de «en formación». Los textos del análisis de un
  par no cambian. GUIA 3.3 explica que una ventana puede salir ⚠️ Supuestos dudosos, es
  ilustrativa y su PnL entra en el agregado.
- **Alternativas:** un texto neutro («en la muestra de estimación») para los dos casos.
- **Justificación:** las ventanas estiman a veces sobre la validación, y «en formación» era
  falso. Un texto neutro empeoraría el análisis de un par, que sí estima en la formación.
  Pruebas: `test_integration_walkforward.py` (dos casos).
- **Fecha:** 2026-12-07

### H70 — `avance_config.json` se reenvía tal cual a POST /walkforward (revisión de la fase 4, ronda 2; precisa H13 y H52)
- **Decisión:** `WalkForwardRequest` descarta `config.avance_por_ventanas` antes de validar
  cuando trae exactamente los tamaños fijos (504, 126, 126, más su `nota`). Con otro tamaño
  responde el 422 de H13 con la ruta `config.avance_por_ventanas.<campo>`; un booleano cuenta
  como distinto. Con otra clave dentro o con otra forma, la validación normal da «campo no
  permitido» (H52). La clave no se lee: los tamaños siguen siendo los fijos.
- **Alternativas:** exigir que el alumno borre la clave a mano; aceptarla con cualquier
  contenido.
- **Justificación:** el archivo que exporta el laboratorio daba 422 al reenviarlo, aunque
  describe exactamente lo que el servidor haría. Aceptar cualquier contenido haría creer que
  se pueden pedir otros tamaños. Pruebas: `test_api_walkforward.py` (tres casos, en las dos
  rutas).
- **Fecha:** 2026-12-07

### H71 — «Tramo» siempre calificado: de recalibración (β) o de evaluación (avance) (revisión de la fase 4, ronda 2; precisa H17 y H32)
- **Decisión:** en los textos para el alumno, «tramo» lleva siempre su calificativo: «tramo de
  recalibración» (β recalibrado) o «tramo de evaluación» (avance por ventanas). La nota de
  potencia de β (`RECALIBRATION_POWER_NOTE` y sus copias en las pestañas 5 y 6 y en Aprende)
  dice «Cada β de la recalibración se estima con las 252 observaciones anteriores a su tramo
  de recalibración…»; el título de Aprende es «Potencia de la ventana de 252 observaciones de
  cada recalibración» (también MATEMATICAS §10.2). El glosario distingue `beta_recalibrado` y
  `tramo_evaluacion`, y nombra la salida por su etiqueta («Recalibración de β»), no por su
  código.
- **Alternativas:** renombrar uno de los dos conceptos («bloque», «periodo»).
- **Justificación:** la pestaña 6 muestra los dos conceptos a la vez y «Potencia de un tramo
  de 252 observaciones» mezclaba la ventana de estimación (252) con el tramo (21). Renombrar
  rompería el vocabulario de la especificación y de los CSV. Pruebas: `Aprende.test.tsx`,
  `fase4.test.ts`, `ComparacionBeta.test.tsx`, `FormularioParametros.test.tsx`,
  `test_model_recalibration.py`, `test_integration_recalibration.py` y
  `test_textos_alumno.py`.
- **Fecha:** 2026-12-07

### H72 — Instantánea faltante: el consejo depende del proveedor (revisión de la fase 4, ronda 2; precisa H53)
- **Decisión:** `SnapshotCache._not_found` lee el proveedor del prefijo del id
  (`<proveedor>_<símbolo>_<intervalo>_<hash12>`). Yahoo conserva su consejo. Para una serie
  sintética: «no se descarga, el laboratorio la genera con su semilla… con la misma semilla y
  los mismos parámetros se generan los mismos precios». Para un CSV: «vuelve a cargar el
  mismo archivo». Para otro proveedor, un texto genérico sin nombrar a Yahoo.
- **Alternativas:** guardar el proveedor aparte; un texto único para todos.
- **Justificación:** la reproducción de un ranking SINTÉTICO sin su instantánea aconsejaba
  descargar de Yahoo, lo que no tiene sentido. El prefijo ya está en el id y es estable.
  Comprobado: `synthetic_SINT-UNI-02_1d_4f43b6e36b00` se regenera idéntico. Pruebas:
  `test_snapshot_cache.py` (cuatro proveedores) y `test_api_universe.py`.
- **Fecha:** 2026-12-07

### H73 — Tramo de recalibración sin datos: se dice su motivo, no «sin reversión» (revisión de la fase 4, ronda 2; precisa H32)
- **Decisión:** el motor recibe el motivo de cada tramo no válido
  (`RecalibrationInput.segments`, solo texto). Si un tramo no tiene b̂, el evento diario y el
  detalle de la salida «Recalibración de β» dan ese motivo (p. ej. «datos insuficientes: la
  ventana de 2.520 observaciones…») o «b̂ no estimable», nunca «sin reversión estimable».
  `segments_summary` usa `SEGMENTS_SUMMARY_NO_DATA` («ningún tramo tuvo datos suficientes
  para estimar b̂ ni el ADF…») si ningún tramo estimó b̂, sin la frase sobre la potencia del
  ADF. La tarjeta «β fijo frente a recalibrado» (`resumenTramos.conEstimacion`) dice lo mismo.
- **Alternativas:** dejar el texto genérico; rechazar una ventana mayor que los datos (ver
  H67).
- **Justificación:** con una ventana de 2.520 observaciones, los textos atribuían a la falta
  de reversión, o a la baja potencia con 2.520 observaciones, un tramo que ni siquiera tenía
  datos. El motivo ya existía en el tramo. Pruebas: `test_backtest_recalibracion.py`,
  `test_model_recalibration.py`, `ComparacionBeta.test.tsx` y `fase4.test.ts` (B4).
- **Fecha:** 2026-12-07

### H74 — Mapa de la rejilla: «sin op.» para la celda evaluada sin operaciones (revisión de la fase 4, ronda 2; precisa H48 y H61)
- **Decisión:** una celda evaluada sin Sharpe muestra «sin op.» si no operó o «sin Sharpe» en
  otro caso; «—» queda solo para las combinaciones omitidas. La leyenda añade «sin op. =
  evaluada, pero sin operaciones en la validación (sin Sharpe)» y, si ninguna celda tiene
  Sharpe, no dibuja la escala ±0,50 y lo dice (`leyenda-sin-sharpe`). El nombre accesible de
  la celda dice «sin Sharpe de validación: no operó».
- **Alternativas:** pintar la celda en gris sin texto.
- **Justificación:** «—» significaba dos cosas en el mismo mapa: el alumno no distinguía una
  combinación incoherente (no evaluada, no cuenta en K) de una evaluada que no operó (sí
  cuenta). Pruebas: `AjusteUmbrales.test.tsx` y `rejilla.test.ts` (B6).
- **Fecha:** 2026-12-07

### H75 — Desglose del puntaje en español, con p y porcentajes como en la vista (revisión de la fase 4, ronda 2; precisa H46)
- **Decisión:** `TablaRanking.textoEntrada` traduce cada clave de `components[*].inputs` con
  `ETIQUETAS_ENTRADAS_PUNTAJE` (p. ej. `frac_fail` → «ventanas fallidas», en %;
  `beta_sign_change` → «β cambia de signo»; `ljung_box_p` → «p de Ljung–Box»), escribe los
  p-values con `formatPValue` («< 0,001», nunca «0») y el resto con 6 decimales. El backend
  escribe los porcentajes de las notas con un decimal como mucho (`_pct`: «27,3 %»). Las
  claves de la API no cambian.
- **Alternativas:** traducir las claves en la API.
- **Justificación:** el desglose mostraba «frac fail», «beta sign change», «27,27272727 %» y
  «p ajustado = 0» para p = 8·10⁻⁸. Las claves son identificadores estables del contrato y del
  CSV: la traducción es de la vista. Pruebas: `test_ranking_puntaje.py` y `Ranking.test.tsx`
  («desglose del puntaje (B7, A9)»).
- **Fecha:** 2026-12-07

### H76 — Concordancia de número en los recuentos (revisión de la fase 4, ronda 2)
- **Decisión:** los recuentos que se escriben en un texto usan `format_count(n, singular,
  plural)` (`data/validation.py`) y `formatConteo` (`lib/format.ts`). Afecta al resumen de la
  familia («1 prueba (1 par)», «Fuera de la familia: el único par…», «ninguno»), a la nota de
  la observación sin usar del avance («La observación más antigua del rango (…) no se usa»), a
  la rejilla («K = 1 combinación evaluada», «1 de las 2 combinaciones se omitió…»), al
  encabezado del ranking, al resumen del avance («1 operó») y a la comparación con la verdad
  del generador («construyó 1 par cointegrado; de él, 1 sale ✅»).
- **Alternativas:** escribir «par(es)».
- **Justificación:** con recuentos de 1 salían frases como «1 pruebas», «de los 1 pares» o
  «Las 1 observaciones», que confunden en un texto educativo. Pruebas:
  `test_ranking_familia.py`, `test_integration_walkforward.py`,
  `test_integration_thresholds.py`, `format.test.ts`, `rejilla.test.ts`,
  `AvanceVentanas.test.tsx` y `Ranking.test.tsx` (B8).
- **Fecha:** 2026-12-07

### H77 — β prácticamente nulo en la causa de estabilidad (revisión de la fase 4, ronda 2; precisa E8)
- **Decisión:** `stats/cointegration._fmt_beta` escribe β con 3 decimales y, si redondea a 0
  sin serlo, con 2 cifras significativas en notación científica («-1,3 × 10⁻¹¹»). Si β
  cambia de signo entre ventanas pero |β| < 0,0005 en todas, la causa dice «…pero es
  prácticamente 0 en todas: su signo no es estable y los activos casi no se mueven juntos en
  la muestra de formación».
- **Alternativas:** escribir siempre 3 decimales; no marcar el cambio de signo de un β nulo.
- **Justificación:** «β cambió de signo (mínimo -0,000, máximo 0,000)» no se entiende: el
  cambio de signo es real pero irrelevante, y lo que importa es que no hay relación lineal.
  Reproducido con una serie casi constante. Pruebas: `test_stats_stability.py` (dos casos).
- **Fecha:** 2026-12-07

### H78 — α es el nivel que decide; los textos para leer usan el formato español (revisión de la fase 4, ronda 2; precisa A8 y H24)
- **Decisión:** el nivel de la familia se llama α en toda la interfaz y es el que decide: un
  par tiene evidencia si su p ajustado ≤ α, lo que equivale a aplicar la corrección con
  q = α. El LEEME del ranking dice «Nivel de decisión: α = 0,05… α hace de q de la FDR (el
  campo fdr_q de la configuración no cambia ningún p ajustado)», sin «(informativo)». La
  calculadora BH de Aprende se titula «Nivel q (= α)». Los textos para leer (los LEEME)
  escriben los números como la interfaz: pesos y α con coma decimal; el agregado del avance
  con 2 decimales en moneda y Sharpe, porcentajes en retornos, volatilidad y drawdown, y la
  moneda de la serie. Los CSV conservan el formato de máquina (punto decimal, 12 cifras).
- **Alternativas:** quitar `fdr_q` de la configuración (cambiaría el contrato y los hashes);
  escribir los LEEME con el formato de los CSV.
- **Justificación:** el alumno veía α en la pestaña 3 y q en Aprende y en el LEEME, que además
  lo llamaba «informativo» y decisor en la misma línea; en un mismo archivo el punto
  significaba miles en una línea y decimales en otra; el agregado del avance obligaba a
  traducir cada número para compararlo con la pestaña 6. Los valores completos se recalculan
  desde `diario.csv`. Pruebas: `test_integration_ranking_export.py`,
  `test_integration_walkforward.py` y `Aprende.test.tsx` (A10).
- **Fecha:** 2026-12-07

### H79 — Una letra por concepto: K, N y n_ventanas (revisión de la fase 4, ronda 2; precisa H13 y H20)
- **Decisión:** K es solo el número de combinaciones de la rejilla (y, en general, de
  intentos en E[máx de K normales]). Los pares de la familia del universo son N (m = 2N): en
  Aprende, la ayuda del p ajustado, las cabeceras «p ajustado (universo, m = 2N = …)», el
  LEEME del ranking, `archivos.ts`, la descripción OpenAPI y MATEMATICAS §5 y §16.4. El
  número de ventanas del avance es n_ventanas, también en la fórmula visible de la pestaña 6.
- **Alternativas:** subíndices (K_pares, K_ventanas).
- **Justificación:** en la misma página de la pestaña 6 aparecían «K = 20» (celdas de la
  rejilla) y «K = ⌊(n − E)/V⌋» (ventanas). Aprende y MATEMATICAS ya usaban n_ventanas. Pruebas:
  `fase4.test.ts` (A13) y `Ranking.test.tsx`.
- **Fecha:** 2026-12-07

### H80 — Textos que no contradicen los datos ni remiten a documentos ajenos (revisión de la fase 4, ronda 2)
- **Decisión:**
  - El diálogo «Usar estos umbrales» y su ayuda distinguen los dos casos: en el mismo par,
    la validación queda optimista; en otro par, los umbrales se eligieron con la validación
    de aquel y no son los de partida (como `TUNING_OTHER_PAIR_NOTE` y GUIA 3.4).
  - La tabla vacía del ranking no afirma «ningún par es ✅ con OU válido»: dice qué
    condiciones faltan y, si todos los descartes son solo por falta de proxy, remite a
    «Operar con».
  - El aviso de estudio previo nombra el estudio una sola vez y dice su estado (pendiente,
    ejecutada o contaminada).
  - `descartes.csv` se describe sin decir que un descartado tenga el OU no válido: no se
    publica su vida media porque no se opera (la columna `ou_valido` lo dice).
  - Ningún texto para el alumno remite a «§17» ni a «sección N». Se nombra el tema de
    Aprende y MATEMATICAS §N, y «optimizar sobre la prueba» se explica en una línea («la
    prueba deja de ser una medida honesta…»).
- **Alternativas:** dejar las referencias a la especificación; un texto único para el
  diálogo.
- **Justificación:** cada uno de estos textos contradecía lo que el alumno veía en la misma
  pantalla o en el ZIP (4 descartes con `ou_valido = sí`; todos ✅ y solo falta el proxy), o
  remitía a un documento que no tiene. Pruebas: `AjusteUmbrales.test.tsx`, `Ranking.test.tsx`,
  `archivos.test.ts`, `Aprende.test.tsx` y `test_integration_ranking_export.py`.
- **Fecha:** 2026-12-07

## Cierre de la fase 4

### H81 — Números en los textos: exacto lo que elige el alumno, nunca «0 %» lo calculado (cierre de la fase 4; precisa H75 y H78)
- **Decisión:**
  - `mrlab.domain.numbers` escribe sin redondear los valores que elige el alumno.
    `format_pct` sirve para las fracciones de la división, α como porcentaje y el máximo
    tolerado de ventanas fallidas. `format_level` escribe α con coma decimal, al menos dos
    decimales y los que haga falta (0,05; 0,10; 0,0125; 0,0001). Lo usan `ranking.py`,
    `data/validation.py`, `stats/cointegration.py`, `stats/integration.py` y
    `pair_pipeline.py`.
  - Las proporciones calculadas del ranking (`_pct`, p. ej. la fracción de ventanas
    fallidas) siguen con un decimal como mucho (H75). Por debajo del 1 % llevan dos cifras
    significativas: 0,0004 → «0,04 %», nunca «0 %».
  - El LEEME del avance por ventanas escribe los enteros con punto de miles, como la
    interfaz: «1.200 observaciones comunes del par».
- **Alternativas:** más decimales fijos; notación científica; no tocar los textos con los
  valores por defecto.
- **Justificación:**
  - Con α = 0,0001, el mínimo de la interfaz, el resumen de la familia decía «Rechazos con
    p ajustado ≤ 0 %» y la decisión «el nivel 0,00».
  - Con α = 0,0125 decía «(0,0120) no supera el nivel 0,01», un umbral distinto del que
    decide. Una validación de 0,0004 salía «fracción de validación de 0 %».
  - Con los valores por defecto (0,05; 60/20/20; 40 %) los textos no cambian, así que los
    ZIP de referencia de la fase 3 tampoco cambian (H24). El LEEME de un par no se toca.
  - Pruebas: `test_domain_numbers.py`; `test_ranking_familia.py` (`_pct`, α y validación);
    `test_stats_cointegration.py` (nivel exacto); `test_integration_walkforward.py` (miles
    del LEEME).
- **Fecha:** 2026-12-09

### H82 — Historial común corto con dos series: cuál lo acorta y cuántas fechas tiene la otra (cierre de la fase 4; precisa H66)
- **Decisión:** si el universo tiene dos series, `UNIVERSO_SIN_HISTORIAL_COMUN` dice que no
  se puede quitar ninguna, porque el universo necesita al menos dos. Nombra la que más acorta
  la historia común (con su ejecutable) y dice cuántas fechas tiene la otra:
  - si bastan: «…«AAA» tiene 1.200 fechas, suficientes. Sustituye «TARDE» por una serie con
    más historia en común con «AAA».»;
  - si no bastan: «…, tampoco suficientes. Elige series con más historia en común.»

  `details.serie_que_acorta` sigue siendo null, así que la pestaña 3 no ofrece «Quitar».
- **Alternativas:** ofrecer quitarla aunque el universo se quede con una serie; mantener el
  mensaje genérico.
- **Justificación:** el mensaje decía «Quitar una sola serie no alarga la historia común:
  varias la acortan a la vez». Era falso: quitar la serie tardía sí alargaba la historia, pero
  el universo no puede quedarse con una sola serie. Con más de dos series, esa frase solo
  aparece cuando ninguna retirada alarga la historia, y entonces es cierta. Pruebas:
  `test_ranking_familia.py` (`test_historial_comun_con_dos_series_dice_la_verdad_con_las_cifras`,
  también con ejecutable y sin fechas suficientes).
- **Fecha:** 2026-12-09

### H83 — Potencia de la recalibración según la ventana (cierre de la fase 4; precisa H32 y H73)
- **Decisión:**
  - `recalibration_power_note(window)` devuelve el texto de C.5 de siempre con una ventana de
    hasta `SHORT_WINDOW_MAX = 252` observaciones. Con más, devuelve
    `RECALIBRATION_POWER_NOTE_LONG_WINDOW`, que no dice «Con tan pocas»: «Con más de 252,
    la prueba ADF gana potencia: … en un tercio de las ventanas de 252 y en el 82 % de las
    de 504. Aun así, la regla no cambia con la ventana…». Mantiene la misma «otra cara».
  - `segments_summary` dice «(informativo, baja potencia con N observaciones)» solo si
    N ≤ 252, y «(informativo, con N observaciones)» si N es mayor.
  - La interfaz hace lo mismo: `textoPotenciaTramos` en sus dos copias y
    `etiquetaAdfTramos` en la comparación y en la tarjeta «Rebalanceos de β» de cada
    segmento. Esa tarjeta ahora recibe la ventana del backtest
    (`ventanaRecalibracionDe`).
  - Si ningún tramo tuvo datos para estimar b̂, la tarjeta dice «ningún tramo tuvo datos
    suficientes para estimar b̂ ni el ADF (el motivo de cada uno está en los eventos del
    motor)» en lugar de «informativo, baja potencia: 0 de 15», como ya hacía la comparación
    (H73).
  - Aprende lo explica con la fila de 504 de su tabla, MATEMATICAS §10.2 cita las dos
    variantes y GUIA 3.5 habla de la ventana de cada recalibración.
- **Alternativas:** dar la potencia medida para cada ventana (exige simular cada una al
  responder); no nombrar la potencia.
- **Justificación:**
  - Con una ventana de 2.520 la nota decía «Con tan pocas, la prueba ADF tiene poca
    potencia» y la tarjeta, «baja potencia». Ninguna de las dos cosas es cierta:
    `scripts/potencia_tramos.py` (λ = 0,05) da 0,33 con 252, 0,82 con 504 y 1 con 1.008.
  - Solo se afirma la baja potencia en el punto medido. La regla del tramo (0 < b̂ < 1) es
    la misma con cualquier ventana, igual que el 99 % de tramos válidos con una relación
    rota.
  - El texto con 252 no cambia, así que los ZIP de referencia tampoco (H24).
  - Pruebas: `test_model_recalibration.py` (dos casos); `fase4.test.ts`, que compara el
    texto con el del servidor y las dos copias; `VistaSegmento.test.tsx` (dos casos);
    `ComparacionBeta.test.tsx`; `Aprende.test.tsx`.
- **Fecha:** 2026-12-09

### H84 — `avance_config.json` vale tal cual en toda ruta que recibe una configuración (cierre de la fase 4; precisa H52 y H70)
- **Decisión:**
  - `RunConfigIn` quita la clave informativa `avance_por_ventanas` antes de validar, con
    las mismas reglas que H70 en POST /walkforward. Se acepta solo si trae exactamente
    504, 126 y 126 (y su `nota`); no se lee.
  - Esto vale en todas las rutas que reciben una configuración: `/pairs/analyze`,
    `/backtest`, `/backtest/compare`, `/backtest/thresholds`, `/studies`, las exportaciones
    y `/walkforward`.
  - Un tamaño distinto (o un booleano) responde el 422 de H13 con la ruta
    `avance_por_ventanas.<campo>`. Una clave desconocida dentro de `avance_por_ventanas`, o
    una clave mal escrita al lado, responde «campo no permitido» (H52).
- **Alternativas:**
  - Volver a ignorar las claves desconocidas solo en la raíz. Reabre la puerta a los
    campos mal escritos.
  - Pedir al alumno que borre la clave a mano.
  - Aceptar `avance_por_ventanas` con cualquier contenido. Haría creer que se pueden pedir
    otros tamaños.
- **Justificación:**
  - Antes de H52 (7a25e7d), el `avance_config.json` que exporta el laboratorio se aceptaba
    tal cual en `/pairs/analyze`, `/backtest` y `/backtest/thresholds` (200). Después daba
    422, así que la afirmación de H52 «toda configuración que devuelve el laboratorio se
    puede reenviar tal cual» no se cumplía para este archivo.
  - Con esta regla vuelve a aceptarse, con el mismo hash y los mismos tramos que el
    `run_config.json` base, sin aceptar nada que pueda ser un error de escritura.
  - Pruebas: `test_api_campos_desconocidos.py`. Un caso cubre las cinco rutas; otro,
    parametrizado en cuatro rutas, cubre paso 63, una clave interna y una errata al lado.
- **Fecha:** 2026-12-09

### H85 — Ninguna remisión a la especificación y una letra por concepto, también en el contrato y en las lecturas (cierre de la fase 4; precisa H79 y H80)
- **Decisión:**
  - El glosario (`walk_forward`, `tramo_evaluacion`) ya no cita «la especificación
    (sección 8.3)». Tampoco la citan los errores de la rejilla sin validación («(§8.1)») ni
    los del ranking sin validación («(R1)»).
  - Las lecturas para lector de pantalla de las fórmulas dicen «m es dos veces N» (Aprende,
    familia del universo) y «El número de ventanas, n_ventanas, …» (pestaña 6).
  - El contrato OpenAPI de `FamilyBlock` dice «Pares en la familia (N; m = 2N)» y «m = 2N
    (dos por par)».
- **Alternativas:** dejar las remisiones (el alumno no tiene la especificación); usar
  subíndices.
- **Justificación:** son los restos de H79 y H80 que quedaban en textos que el alumno lee o
  escucha: el glosario de la API, dos mensajes de error, dos `aria-label` y la descripción
  del contrato. Pruebas:
  - `test_textos_alumno.py`: el glosario entero sin «§», «sección N», «especificación» ni
    «(R…)», y `FamilyBlock` con N.
  - `test_umbrales_rejilla.py` y `test_ranking_puntaje.py`: los mensajes exactos.
  - `fase4.test.ts` y `Aprende.test.tsx`: las lecturas.
- **Fecha:** 2026-12-09
