/**
 * ARCHIVO GENERADO: no lo edites a mano.
 * Origen: backend/openapi.json (contrato de la API del laboratorio).
 * Regenerar: `npm run gen:types` · Comprobar: `npm run check:types`.
 */

export interface paths {
    "/api/health": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Estado del servicio
         * @description Comprueba que la API responde y que puede escribir en sus carpetas de datos (caché, estudios y archivos subidos), y devuelve la versión del laboratorio y del código. Si alguna carpeta no se puede escribir, «status» es «degradado» y «problems» explica qué hacer (la comprobación de Docker marca entonces el contenedor como no saludable).
         */
        get: operations["health_api_health_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/providers": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Proveedores de datos
         * @description Lista los proveedores habilitados con su descripción y avisos (p. ej. que Yahoo Finance es una fuente gratuita no oficial). Nunca incluye claves de API ni variables de entorno.
         */
        get: operations["providers_api_providers_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/examples": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Pares de ejemplo
         * @description Pares precargados para empezar (KO/PEP, SPY/GLD, QQQ/BTC-USD, XOM/CVX y un par SINTÉTICO). No se asume que ninguno esté cointegrado: hay que comprobarlo con el análisis.
         */
        get: operations["examples_api_examples_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/proxies": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Proxies ejecutables sugeridos
         * @description Índices y futuros no ejecutables con el instrumento sugerido para simular. La sugerencia nunca se aplica en silencio: el usuario debe elegir el proxy.
         */
        get: operations["proxies_api_proxies_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/glossary": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Glosario
         * @description Textos en español de conceptos, estados y métricas (para tooltips). «terms» reúne los conceptos del ranking, del avance por ventanas, de la recalibración de β y de la rejilla de umbrales, cada uno con su nombre, su definición y los ids de los conceptos relacionados.
         */
        get: operations["glossary_api_glossary_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/assets/search": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Buscar activos
         * @description Busca activos por símbolo o nombre en un proveedor. Los índices y futuros aparecen como no ejecutables, con un proxy SUGERIDO (nunca se sustituye en silencio).
         */
        get: operations["search_assets_api_assets_search_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/assets/metadata": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Metadatos de un activo
         * @description Metadatos de un símbolo (nombre, clase, moneda, si es ejecutable). Para índices y futuros indica que hace falta un proxy ejecutable y SUGIERE uno, sin sustituirlo. El símbolo va como parámetro de consulta porque puede contener «^» o «=» (p. ej. «^GSPC», «GC=F»).
         */
        get: operations["asset_metadata_api_assets_metadata_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/assets/{provider}/{symbol}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Metadatos de un activo (ruta)
         * @description Igual que /api/assets/metadata, con el proveedor y el símbolo en la ruta. Los caracteres especiales del símbolo van codificados (p. ej. «^GSPC» → «%5EGSPC», «GC=F» → «GC%3DF»). Nunca sustituye un índice por su proxy: solo lo sugiere.
         */
        get: operations["asset_metadata_path_api_assets__provider___symbol__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/data/load": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Cargar series de un proveedor
         * @description Carga uno o varios símbolos para un rango de fechas. Usa la caché local si una instantánea cubre el rango (sin red); si no, descarga y guarda una instantánea inmutable. Si algunos símbolos fallan, la respuesta trae las series cargadas y un error en español por cada símbolo fallido; si fallan todos, responde con el error del primero (404 símbolo sin datos, 429 límite de peticiones, 503 sin conexión).
         */
        post: operations["load_data_api_data_load_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/data/synthetic": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Generar un par SINTÉTICO
         * @description Genera un par de series SINTÉTICAS con semilla fija (cointegrado, cointegrado con baja correlación, correlacionado no cointegrado o independientes), lo registra y guarda ambas series en la caché con su snapshot_id (reproducible). Los datos llevan siempre la etiqueta SINTÉTICO y nunca modifican datos históricos.
         */
        post: operations["generate_synthetic_api_data_synthetic_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/data/cache": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Instantáneas en la caché
         * @description Lista las instantáneas guardadas en la caché local (más recientes primero), con filtro opcional por proveedor y símbolo. Nunca descarga.
         */
        get: operations["list_cache_api_data_cache_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/data/series": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Precios de una instantánea
         * @description Devuelve los precios de cierre de una instantánea de la caché (para gráficos), con recorte opcional por fechas. Solo usa la caché: nunca descarga ni rellena fechas. Si la instantánea no existe → 404 SNAPSHOT_NO_ENCONTRADO.
         */
        get: operations["series_data_api_data_series_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/data/validate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Validar los datos de un par
         * @description Informe de validación previo a cualquier análisis (sección 2.3): orden y duplicados, faltantes (nunca se rellenan), precios ≤ 0, historial común mínimo, monedas distintas, saltos sospechosos y calendario (siempre intersección de fechas). Un par bloqueado no es un error HTTP: el informe lo indica con «blocked» y sus causas.
         */
        post: operations["validate_data_api_data_validate_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/data/csv": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Cargar un archivo CSV
         * @description Sube un CSV con columnas date y close (opcional open, high, low, volume; se aceptan «fecha» y «cierre», separador coma, punto y coma o tabulador). Hay que declarar la moneda, la clase de activo y el tipo de precio. La serie se valida, se registra y queda en la caché con su snapshot_id. Si el archivo tiene la columna tipo_datos = SINTETICO o su nombre empieza por SINTETICO_, la serie se trata como SINTÉTICA aunque el formulario diga otra cosa, y la respuesta lo avisa. El tamaño máximo lo fija el servidor (413 si se supera).
         */
        post: operations["upload_csv_api_data_csv_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/correlations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Correlaciones de rendimientos
         * @description Matriz de correlación de log-rendimientos (Pearson y Spearman) con el número de observaciones de cada celda, precios normalizados (base 100), correlación móvil y rendimientos del par elegido. Cada par de series usa la intersección de sus fechas (nunca se rellenan fechas). Es un filtro exploratorio: nunca una prueba de cointegración.
         */
        post: operations["correlations_api_correlations_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/pairs/analyze": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Analizar un par
         * @description Análisis completo de un par con la configuración dada: validación de datos, ADF/KPSS, Engle–Granger en ambas direcciones con corrección por pruebas múltiples, estabilidad por ventanas, hedge ratio por MCO (solo formación), spread y ajuste OU, con el estado del par (uno de cinco) y el panel «¿Por qué se descartó?». Con un OU no válido la respuesta no incluye λ, vida media, bandas ni z. La configuración devuelta queda fijada (instantáneas y fechas de corte) para reproducir el análisis. No ejecuta el periodo de prueba: include_test = true responde 400 (la prueba solo se ejecuta en un estudio).
         */
        post: operations["analyze_api_pairs_analyze_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/ou/simulate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Simular un proceso OU (SINTÉTICO)
         * @description Simula trayectorias de un proceso Ornstein–Uhlenbeck con la transición EXACTA (no Euler): trayectorias, media y bandas teóricas, histograma del tiempo hasta cruzar μ y vida media teórica frente a empírica. Todo se calcula con las n_paths trayectorias; solo se devuelven paths_returned para dibujar. Es un modo educativo: los datos son SINTÉTICOS y nunca modifican datos históricos ni la caché.
         */
        post: operations["simulate_api_ou_simulate_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/backtest": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Backtest de formación y validación
         * @description Simula la estrategia en FORMACIÓN (dentro de muestra, solo ilustrativa) y en VALIDACIÓN, cada segmento por separado, con el capital inicial y los parámetros fijos de formación. La señal se calcula con el cierre de t y se ejecuta al cierre de t+1. Devuelve la serie diaria (posiciones, PnL bruto, costes por tipo, PnL neto, capital, exposición y apalancamiento), las operaciones, los eventos y las métricas con su ayuda. Si la estrategia está bloqueada (p. ej. OU no válido o índice sin proxy ejecutable), no hay segmentos y «blocked_reason» explica por qué. include_test = true responde 400: la prueba solo se ejecuta en un estudio.
         */
        post: operations["backtest_api_backtest_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/backtest/compare": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Comparar pares (en segundo plano)
         * @description Crea un trabajo en segundo plano que analiza y simula cada par con su propio capital (formación y validación; nunca la prueba). Consulta el progreso y el resultado en GET /api/jobs/{job_id}: el resultado conserva el orden de la petición y nunca se ordena por PnL. El error de un par (en español) no detiene a los demás: va en el campo error de su fila. Errores del trabajo (estado «error»; su código está en GET /api/jobs/{job_id} → error.code): ERROR_INTERNO (error inesperado del servidor, sin trazas).
         */
        post: operations["compare_api_backtest_compare_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/backtest/thresholds": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Rejilla de umbrales (solo validación)
         * @description Simula la estrategia en la VALIDACIÓN con cada combinación de umbrales de entrada, salida y stop (por defecto 5 × 4 con el stop actual; como mucho 192 combinaciones), con los parámetros estimados en formación. La prueba nunca se simula: include_test = true responde 400. Devuelve las celdas en el orden de la rejilla con sus métricas de validación, K (combinaciones evaluadas), la celda con el «mayor Sharpe de validación en la rejilla» entre las que tienen al menos 10 operaciones y el máximo esperado por azar con K combinaciones: elegir el mayor de K resultados sobreajusta a la validación. Nunca aplica nada: la configuración no cambia, y usar unos umbrales es una decisión del usuario que se registra como procedencia (threshold_tuning). Si la estrategia está bloqueada para el par (p. ej. OU no válido), responde 200 con strategy_allowed = false, las causas en blocking_causes y sin celdas. Un estudio del mismo par con la prueba pendiente en estas fechas responde 400 (PERIODO_DE_PRUEBA_RESERVADO). Es síncrona: con recalibración de β admite como mucho 1.000 recalibraciones en la validación (CONFIGURACION_ESTRATEGIA_INVALIDA si no, con el «every» mínimo).
         */
        post: operations["thresholds_api_backtest_thresholds_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/universe/rank": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Ranking de un universo (en segundo plano)
         * @description Crea un trabajo de tipo «ranking» que analiza todos los pares del universo (de 2 a 30 series) con la misma configuración, corrige los p-values con la familia de TODOS los pares y direcciones (m = 2 × pares en la familia) y ordena los pares con evidencia por un puntaje compuesto con pesos visibles: evidencia estadística y calidad del modelo, nunca PnL retrospectivo. Usa solo formación y validación: las series se cortan en el fin de la validación común y el periodo de prueba solo se ejecuta en un estudio. Consulta el progreso (par por par) y el resultado (RankingResult) en GET /api/jobs/{job_id}; cancélalo con DELETE /api/jobs/{job_id}. Se calcula un ranking a la vez. Errores del trabajo (estado «error»; su código está en GET /api/jobs/{job_id} → error.code): UNIVERSO_INSUFICIENTE (se cargaron menos de 2 series; los errores de carga van en details), UNIVERSO_SIN_HISTORIAL_COMUN (las fechas comunes de todas las series y sus ejecutables no llegan al mínimo de formación; nombra la serie cuya retirada alarga la historia común (details.serie_que_acorta) o, si todas tienen las mismas fechas, la formación mínima que bastaría (details.formacion_minima)), CONFIGURACION_ANALISIS_INVALIDA (la validación común queda vacía) y ERROR_INTERNO (error inesperado del servidor, sin trazas). Un par que no se puede calcular no detiene el trabajo: queda en «discarded» con su causa (CALCULO_NO_POSIBLE). Una serie que no se carga va a «series_not_loaded».
         */
        post: operations["rank_api_universe_rank_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/universe/rank/replay": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Reproducir un ranking desde ranking_config.json
         * @description Reproduce un ranking a partir del ranking_config.json de su ZIP, enviado tal cual como cuerpo JSON. Antes de crear el trabajo comprueba, en este orden, la versión del esquema, el hash (ranking_hash) y que todas las series tengan su instantánea fijada. El trabajo usa las mismas instantáneas y la división común CONGELADA del archivo (cut_dates), sin recalcularla; code_version y series_meta son informativos. Con la misma caché y la misma versión del código, el ZIP del ranking reproducido es idéntico byte a byte. Se calcula un ranking a la vez. Errores del trabajo (estado «error»; su código está en GET /api/jobs/{job_id} → error.code): SNAPSHOT_NO_ENCONTRADO (alguna instantánea fijada no está en la caché (o la serie no se carga por otro motivo, con el código de ese fallo): la reproducción se detiene y nombra las series que faltan, en lugar de clasificar un universo menor con otra familia y otro hash (decisión H53)), DIVISION_INCOHERENTE (las fechas de corte congeladas no coinciden con las series fijadas; con instantáneas fijadas solo ocurre con archivos manipulados), UNIVERSO_INSUFICIENTE (se cargaron menos de 2 series; los errores de carga van en details), UNIVERSO_SIN_HISTORIAL_COMUN (las fechas comunes de todas las series y sus ejecutables no llegan al mínimo de formación; nombra la serie cuya retirada alarga la historia común (details.serie_que_acorta) o, si todas tienen las mismas fechas, la formación mínima que bastaría (details.formacion_minima)) y ERROR_INTERNO (error inesperado del servidor, sin trazas).
         */
        post: operations["replay_api_universe_rank_replay_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/universe/synthetic": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Universo SINTÉTICO de demostración y su verdad
         * @description Universo de demostración con datos SINTÉTICOS (no son precios históricos de ningún activo): sus 14 series del proveedor «synthetic», listas para POST /api/universe/rank sin conexión, y la verdad del generador: qué pares están cointegrados por construcción (8 de 91), con su λ, su vida media y su β reales, y qué enseña cada grupo. Sirve para comparar DESPUÉS del ranking los descubrimientos verdaderos y falsos: la interfaz la muestra solo tras calcularlo.
         */
        get: operations["synthetic_universe_api_universe_synthetic_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/universe/rank/{job_id}/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Exportar un ranking (ZIP)
         * @description ZIP determinista del resultado de un trabajo de ranking terminado: LEEME.txt, ranking.csv, descartes.csv, familia_fdr.csv, no_evaluados.csv y ranking_config.json (con su hash, para reproducirlo con POST /api/universe/rank/replay). Fecha fija, permisos y orden fijos: el mismo resultado da los mismos bytes. Con otros pesos, el ZIP reordena las filas sin recalcular nada y lo dice en el LEEME. Cada fila indica si los datos son históricos o SINTÉTICOS. Errores (tabla de A.7): TRABAJO_NO_ENCONTRADO (404: el trabajo no existe o se descartó por antigüedad), TRABAJO_DE_OTRO_TIPO (400: el trabajo existe pero es de otro tipo), TRABAJO_NO_TERMINADO (409: el trabajo aún está pendiente o en curso) y TRABAJO_SIN_RESULTADO (409: el trabajo se canceló o terminó con error); y PESOS_INVALIDOS (400).
         */
        post: operations["export_ranking_api_universe_rank__job_id__export_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/walkforward": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Avance por ventanas de un par (en segundo plano)
         * @description Crea un trabajo de tipo «avance_por_ventanas» que recorre la formación y la validación de la configuración (todos los datos si la fracción de prueba es 0) con ventanas fijas ancladas al final: cada ventana de estimación de 504 observaciones vuelve a elegir la dirección y re-estima α, β y el OU, y el tramo de evaluación siguiente, de 126 observaciones, se simula con esos parámetros, sin posición inicial, con el capital inicial y cerrando la posición su último día. La prueba fuera de muestra nunca se usa: solo se ejecuta en un estudio. Consulta el progreso (ventana a ventana) y el resultado (WalkForwardResult) en GET /api/jobs/{job_id}; cancélalo con DELETE /api/jobs/{job_id}. Las ventanas son fijas (504 observaciones de estimación y 126 de evaluación, paso 126): un cuerpo con estimation_obs, evaluation_obs, step, E o V en cualquier nivel (la raíz, config o un objeto anidado como config.costs) responde 422. Errores del trabajo (estado «error»; su código está en GET /api/jobs/{job_id} → error.code): PERIODO_DE_PRUEBA_RESERVADO (un estudio del mismo par, con la prueba aún sin ejecutar, reserva fechas de formación + validación de esta configuración: decisión F25), VENTANAS_INSUFICIENTES (el rango tiene menos de 504 + 126 = 630 observaciones comunes; el mensaje dice cuántas hay), DIVISION_INCOHERENTE (config.frozen_split no coincide con las fechas del par: F39), SIMBOLO_SIN_DATOS (el proveedor no tiene datos del símbolo), SIN_DATOS_EN_RANGO (no hay datos en el rango pedido), SNAPSHOT_NO_ENCONTRADO (la instantánea fijada no está en la caché), PROVEEDOR_DESCONOCIDO (el proveedor no existe o no está habilitado), DATOS_INSUFICIENTES (las fechas comunes no alcanzan para la división), ERROR_RED (sin conexión con el proveedor), LIMITE_PETICIONES (el proveedor limitó las peticiones) y ERROR_INTERNO (error inesperado del servidor, sin trazas). Una ventana que no opera no es un error: lleva su causa (not_traded_code).
         */
        post: operations["walkforward_api_walkforward_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/walkforward/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Exportar un avance por ventanas (ZIP)
         * @description Recalcula el avance por ventanas con la misma petición que POST /api/walkforward (más el formato de los CSV) y devuelve un ZIP determinista: LEEME.txt, ventanas.csv, diario.csv, operaciones.csv y avance_config.json (la configuración base con su hash y, como dato informativo, los tamaños fijos 504/126). Fecha, permisos y orden fijos: la misma configuración con los mismos datos da los mismos bytes. Repite las comprobaciones previas y la guarda del periodo de prueba reservado (F25); como es síncrona, los errores que en el trabajo serían del trabajo responden aquí 400: PERIODO_DE_PRUEBA_RESERVADO (un estudio del mismo par, con la prueba aún sin ejecutar, reserva fechas de formación + validación de esta configuración: decisión F25), VENTANAS_INSUFICIENTES (el rango tiene menos de 504 + 126 = 630 observaciones comunes; el mensaje dice cuántas hay) y DIVISION_INCOHERENTE (config.frozen_split no coincide con las fechas del par: F39). Las ventanas son fijas (504 observaciones de estimación y 126 de evaluación, paso 126): un cuerpo con estimation_obs, evaluation_obs, step, E o V en cualquier nivel (la raíz, config o un objeto anidado como config.costs) responde 422.
         */
        post: operations["export_walkforward_api_walkforward_export_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/studies": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Listar estudios
         * @description Estudios guardados, los más recientes primero.
         */
        get: operations["list_studies_api_studies_get"];
        put?: never;
        /**
         * Crear un estudio
         * @description Congela la configuración de un par: fija las instantáneas de datos y las fechas de corte (formación/validación/prueba) y la guarda en data/studies/. Es la única vía para ejecutar la prueba fuera de muestra. La configuración se envía sin la prueba (include_test = false; si no → 400).
         */
        post: operations["create_study_api_studies_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/studies/{study_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Consultar un estudio
         * @description Configuración congelada, ejecuciones de la prueba, cambios registrados y estado de la prueba (contaminada o no, con su motivo).
         */
        get: operations["get_study_api_studies__study_id__get"];
        put?: never;
        post?: never;
        /**
         * Eliminar un estudio
         * @description Quita el estudio de la lista. Si su prueba ya se ejecutó, su registro se conserva en data/studies/eliminados/: un estudio nuevo del mismo par, con un periodo de prueba que se solape, sabrá que la prueba ya se vio y nacerá contaminado si usa otra configuración. Borrar y volver a crear un estudio no «lava» la marca.
         */
        delete: operations["delete_study_api_studies__study_id__delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/studies/{study_id}/config": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Cambiar parámetros de un estudio
         * @description Cambia parámetros de la estrategia, de los costes o del análisis (solo los campos enviados; los demás conservan su valor). Los datos del par, las instantáneas y la división no cambian. Cada cambio queda registrado. Si la prueba ya se ejecutó, cualquier cambio de parámetros marca el estudio como «prueba contaminada» de forma PERMANENTE (también en las exportaciones), aunque después se vuelva a la configuración original. threshold_tuning sustituye la procedencia de los umbrales (null la borra; si no se envía, se conserva): por sí sola no es un cambio de parámetros, no contamina la prueba y se anota en el historial como «procedencia de los umbrales actualizada». Un cambio del análisis que conserva analysis.fdr_family se comprueba con los datos fijados del estudio antes de guardarlo, como al crearlo (400 FAMILIA_FDR_NO_COINCIDE; el estudio no cambia). Dos cambios simultáneos se aplican uno detrás de otro, sin perder ninguno.
         */
        put: operations["update_study_api_studies__study_id__config_put"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/studies/{study_id}/test": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Ejecutar la prueba fuera de muestra
         * @description Ejecuta el segmento de PRUEBA con la configuración congelada del estudio y lo registra (hash y fecha). Devuelve el backtest con formación, validación y prueba, y el estado de la prueba: si la configuración cambió después de verla, o si se ejecuta con otra configuración, la prueba queda contaminada de forma permanente. Si la estrategia está bloqueada para el par (p. ej. OU no válido), responde 422 y no registra nada.
         */
        post: operations["run_study_test_api_studies__study_id__test_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/studies/{study_id}/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Exportar un estudio (ZIP)
         * @description ZIP reproducible del estudio (mismo formato que /api/export). Incluye el segmento de prueba solo si ya se ejecutó en este estudio, y el LEEME y pruebas_estadisticas.csv dicen si la prueba está contaminada y por qué, según el registro persistente del estudio.
         */
        get: operations["export_study_api_studies__study_id__export_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/studies/{study_id}/report": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Informe HTML de un estudio
         * @description Informe HTML autocontenido del estudio: el mismo informe.html que va dentro de su ZIP (GET /api/studies/{id}/export), con los mismos bytes. Incluye el segmento de prueba y sus gráficos solo si la prueba ya se ejecutó en este estudio, y muestra si está contaminada y por qué, según el registro persistente del estudio. Funciona sin internet.
         */
        get: operations["report_study_api_studies__study_id__report_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Exportar un análisis (ZIP)
         * @description Ejecuta el análisis y el backtest de formación y validación con la configuración dada y devuelve un ZIP reproducible: operaciones, serie diaria, pruebas estadísticas, informe HTML autocontenido (el de /api/report), run_config.json (con su hash y las instantáneas de datos usadas) y LEEME.txt. La misma configuración con la misma caché produce exactamente los mismos bytes. Cada fila indica si los datos son históricos o SINTÉTICOS. La prueba no se exporta desde aquí (include_test = true → 400): se exporta desde su estudio.
         */
        post: operations["export_api_export_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/report": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Informe HTML de un análisis
         * @description Ejecuta el análisis y el backtest de formación y validación con la configuración dada y devuelve el informe HTML autocontenido en español: estado del par y por qué se descartaría, fichas de las series, validación, pruebas ADF/KPSS y Engle–Granger, α y β, modelo OU (solo si es válido), gráficos interactivos, métricas con su explicación y configuración (hash, versión del código, instantáneas). Es exactamente el informe.html del ZIP de /api/export con la misma configuración (mismos bytes) y funciona sin internet. Las mismas reglas que la exportación: la prueba no se muestra desde aquí (include_test = true → 400 PRUEBA_SOLO_EN_ESTUDIO); el informe con la prueba se obtiene desde su estudio (GET /api/studies/{id}/report).
         */
        post: operations["report_api_report_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/runs/replay": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Reproducir un run_config.json (ZIP)
         * @description Reproduce exactamente un análisis exportado a partir de su run_config.json, usando SOLO las instantáneas de la caché local (nunca descarga): con la misma caché, el ZIP es idéntico byte a byte al original. Si falta una instantánea responde 404 (SNAPSHOT_NO_ENCONTRADO). Un archivo modificado después de exportarlo se rechaza. Un run_config.json que incluye la prueba solo se reproduce si un estudio de este servidor registra esa ejecución de la prueba (si no → 400 PRUEBA_SOLO_EN_ESTUDIO): no es una evaluación nueva, y la marca de prueba contaminada y su motivo salen del registro del estudio, no del archivo. En ese caso el ZIP es el mismo que exporta el estudio.
         */
        post: operations["replay_api_runs_replay_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/runs/replay/json": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Reproducir un run_config.json (JSON)
         * @description Igual que /runs/replay, pero devuelve el análisis y el backtest en JSON para mostrarlos en la interfaz. Solo usa la caché local (nunca descarga).
         */
        post: operations["replay_json_api_runs_replay_json_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/jobs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Listar trabajos
         * @description Trabajos en segundo plano, los más recientes primero (sin el resultado).
         */
        get: operations["list_jobs_api_jobs_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/jobs/{job_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Consultar un trabajo
         * @description Estado, progreso y, cuando termina, el resultado o el error (en español, sin trazas). Consulta periódicamente esta ruta para mostrar el progreso. Un trabajo con estado «error» lleva su código en error.code: los códigos posibles son los «errores del trabajo» que documenta la ruta que lo creó (POST /api/backtest/compare, POST /api/universe/rank, POST /api/universe/rank/replay y POST /api/walkforward). Cualquier trabajo puede terminar también con CARPETA_DATOS_SIN_PERMISOS (el servidor no puede escribir en su carpeta de datos) o ERROR_INTERNO (error inesperado, sin trazas).
         */
        get: operations["get_job_api_jobs__job_id__get"];
        put?: never;
        post?: never;
        /**
         * Cancelar un trabajo
         * @description Cancela un trabajo pendiente, o pide detener uno en curso (se detiene en el próximo punto de control y queda «cancelado»). Un trabajo que ya terminó no se puede cancelar (409).
         */
        delete: operations["cancel_job_api_jobs__job_id__delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        /**
         * AggregateMetrics
         * @description Métricas del agregado del avance (H30): capital inicial fijo, curva aditiva.
         */
        AggregateMetrics: {
            /**
             * Initial Capital
             * @description Capital inicial con que empieza cada ventana (C₀).
             */
            initial_capital: number;
            /**
             * Final Equity
             * @description C₀ + suma del PnL neto de todas las ventanas (curva aditiva, sin reinvertir).
             */
            final_equity: number;
            /**
             * Net Pnl
             * @description Suma del PnL neto de todas las ventanas.
             */
            net_pnl: number;
            /**
             * Gross Pnl
             * @description Suma del PnL bruto (antes de costes) de todas las ventanas.
             */
            gross_pnl: number;
            /**
             * Total Costs
             * @description Suma de comisiones, slippage, préstamo de cortos y financiación.
             */
            total_costs: number;
            /**
             * Costs By Type
             * @description Costes desglosados: comisión, slippage, préstamo de cortos y financiación.
             */
            costs_by_type: {
                [key: string]: number;
            };
            /**
             * Costs Pct Of Gross
             * @description Costes / PnL bruto; no aplica si el PnL bruto es ≤ 0.
             */
            costs_pct_of_gross: number | null;
            /**
             * Total Return
             * @description Suma del PnL neto / C₀ (sin capitalizar).
             */
            total_return: number;
            /**
             * Annualized Return
             * @description Media del rendimiento diario (PnL neto / C₀) × periodos por año: aritmético, sin capitalizar.
             */
            annualized_return: number | null;
            /**
             * Volatility
             * @description Desviación típica del rendimiento diario (PnL neto / C₀) × √periodos por año.
             */
            volatility: number | null;
            /**
             * Sharpe
             * @description Media / desviación del rendimiento diario (PnL neto / C₀) × √periodos por año.
             */
            sharpe: number | null;
            /**
             * Sharpe Convention
             * @description Convención del Sharpe del agregado: capital inicial fijo, sin capitalizar.
             */
            sharpe_convention: string;
            /**
             * Periods Per Year
             * @description Observaciones por año para anualizar: 252 (acciones, ETF, mixtos) o 365.
             */
            periods_per_year: number;
            /**
             * Max Drawdown Amount
             * @description Mayor caída de la curva aditiva desde un máximo previo, en moneda.
             */
            max_drawdown_amount: number;
            /**
             * Max Drawdown Capital
             * @description Esa misma caída como fracción de C₀.
             */
            max_drawdown_capital: number;
            /**
             * Max Drawdown Duration
             * @description Observaciones desde el máximo previo hasta recuperarlo (o el final).
             */
            max_drawdown_duration: number;
            /**
             * Max Drawdown Start
             * @description Fecha del máximo previo a la peor caída.
             */
            max_drawdown_start?: string | null;
            /**
             * Max Drawdown End
             * @description Fecha en que se recuperó el máximo, o el último día si no se recuperó.
             */
            max_drawdown_end?: string | null;
            /**
             * Max Drawdown Recovered
             * @description Indica si la curva aditiva volvió a su máximo previo.
             */
            max_drawdown_recovered?: boolean | null;
            /**
             * N Observations
             * @description Días de todos los tramos de evaluación (incluidos los no operados).
             */
            n_observations: number;
            /**
             * N Trades
             * @description Operaciones cerradas en todos los tramos.
             */
            n_trades: number;
            /**
             * N Open At End
             * @description Operaciones abiertas al final de un tramo (siempre 0: el tramo cierra todo).
             */
            n_open_at_end: number;
            /**
             * Win Rate
             * @description Fracción de operaciones cerradas con PnL neto positivo.
             */
            win_rate: number | null;
            /**
             * Avg Win
             * @description PnL neto medio de las operaciones cerradas con resultado positivo.
             */
            avg_win: number | null;
            /**
             * Avg Loss
             * @description PnL neto medio de las operaciones cerradas con resultado negativo (valor negativo).
             */
            avg_loss: number | null;
            /**
             * Profit Factor
             * @description Suma de ganancias / suma de pérdidas; no definido si no hubo pérdidas.
             */
            profit_factor: number | null;
            /**
             * Avg Holding Bars
             * @description Duración media de las operaciones cerradas, en observaciones.
             */
            avg_holding_bars: number | null;
            /**
             * Turnover
             * @description Nocional total operado / C₀.
             */
            turnover: number;
            /**
             * Turnover Annual
             * @description Rotación expresada por año.
             */
            turnover_annual: number | null;
            /**
             * Avg Gross Exposure
             * @description Exposición bruta media diaria / C₀, incluidos los días sin posición.
             */
            avg_gross_exposure: number;
            /**
             * Max Leverage Used
             * @description Mayor apalancamiento observado al cierre dentro de alguna ventana.
             */
            max_leverage_used: number;
            /**
             * Realized Pnl
             * @description PnL neto de las operaciones cerradas de todas las ventanas.
             */
            realized_pnl: number;
            /**
             * Unrealized Pnl
             * @description PnL no realizado al final (0: cada tramo cierra su posición).
             */
            unrealized_pnl: number;
            /**
             * Warnings
             * @description Avisos sobre la fiabilidad de las métricas (p. ej. pocas operaciones).
             */
            warnings?: string[];
        };
        /**
         * AnalysisConfig
         * @description Parámetros del análisis estadístico del par.
         */
        AnalysisConfig: {
            /**
             * @description Tipo de spread: «log» (por defecto; log-precios) o «precio».
             * @default log
             */
            spread_type?: components["schemas"]["SpreadType"];
            /**
             * Alpha Level
             * @description Nivel α de las pruebas (por defecto 0,05). La evidencia de cointegración usa el p-value AJUSTADO por pruebas múltiples de la dirección elegida.
             * @default 0.05
             */
            alpha_level?: number;
            /**
             * Fdr Q
             * @description q de la corrección por pruebas múltiples (por defecto 0,05).
             * @default 0.05
             */
            fdr_q?: number;
            /**
             * Fdr Method
             * @description Corrección: «bh» (Benjamini–Hochberg, por defecto) o «by» (Benjamini–Yekutieli).
             * @default bh
             */
            fdr_method?: string;
            /**
             * Maxlag
             * @description Rezagos máximos de ADF y Engle–Granger, elegidos por AIC (por defecto 12).
             * @default 12
             */
            maxlag?: number;
            /** @description Dirección de Engle–Granger: «a_sobre_b» (A dependiente) o «b_sobre_a». Null = automática (la de menor p-value, indicada en la respuesta). */
            direction?: components["schemas"]["Direction"] | null;
            /**
             * @description División cronológica formación/validación/prueba (60/20/20 por defecto).
             * @default {
             *       "train": 0.6,
             *       "validation": 0.2,
             *       "test": 0.2
             *     }
             */
            split?: components["schemas"]["SplitConfig"];
            /**
             * Min Train Obs
             * @description Mínimo de observaciones comunes en formación (por defecto 500).
             * @default 500
             */
            min_train_obs?: number;
            /**
             * Stability Window
             * @description Ventana de estabilidad, en observaciones (por defecto 252).
             * @default 252
             */
            stability_window?: number;
            /**
             * Stability Step
             * @description Paso entre ventanas de estabilidad (por defecto 63).
             * @default 63
             */
            stability_step?: number;
            /**
             * Max Fail Frac
             * @description Fracción máxima de ventanas que no rechazan antes de declarar «resultado inestable» (por defecto 0,40).
             * @default 0.4
             */
            max_fail_frac?: number;
            /**
             * Half Life Max
             * @description Vida media máxima operable, en días de negociación (por defecto 126).
             * @default 126
             */
            half_life_max?: number;
            /**
             * Half Life Min
             * @description Vida media mínima operable, en días de negociación (por defecto 1).
             * @default 1
             */
            half_life_min?: number;
            /**
             * Correlation Filter
             * @description Filtro exploratorio de correlación (por defecto desactivado). Nunca sustituye a la prueba de cointegración.
             * @default false
             */
            correlation_filter?: boolean;
            /**
             * Correlation Min
             * @description Correlación mínima del filtro, si está activado (por defecto 0,5).
             * @default 0.5
             */
            correlation_min?: number;
            /**
             * Forecast Horizons
             * @description Horizontes de pronóstico del OU, en observaciones (por defecto 1, 5, 20).
             * @default [
             *       1,
             *       5,
             *       20
             *     ]
             */
            forecast_horizons?: number[];
            /**
             * Forecast Level
             * @description Nivel de los intervalos de pronóstico (por defecto 0,95).
             * @default 0.95
             */
            forecast_level?: number;
            /** @description Familia de p-values del ranking del que se abrió el par: el estado usa la corrección sobre todo el universo (m = número de p-values). Null = familia propia del par (m = 2, por defecto) */
            fdr_family?: components["schemas"]["FdrFamily"] | null;
        };
        /**
         * AnalysisConfigIn
         * @description Parámetros del análisis estadístico del par.
         */
        AnalysisConfigIn: {
            /**
             * @description Tipo de spread: «log» (por defecto; log-precios) o «precio».
             * @default log
             */
            spread_type?: components["schemas"]["SpreadType"];
            /**
             * Alpha Level
             * @description Nivel α de las pruebas (por defecto 0,05). La evidencia de cointegración usa el p-value AJUSTADO por pruebas múltiples de la dirección elegida.
             * @default 0.05
             */
            alpha_level?: number;
            /**
             * Fdr Q
             * @description q de la corrección por pruebas múltiples (por defecto 0,05).
             * @default 0.05
             */
            fdr_q?: number;
            /**
             * Fdr Method
             * @description Corrección: «bh» (Benjamini–Hochberg, por defecto) o «by» (Benjamini–Yekutieli).
             * @default bh
             */
            fdr_method?: string;
            /**
             * Maxlag
             * @description Rezagos máximos de ADF y Engle–Granger, elegidos por AIC (por defecto 12).
             * @default 12
             */
            maxlag?: number;
            /** @description Dirección de Engle–Granger: «a_sobre_b» (A dependiente) o «b_sobre_a». Null = automática (la de menor p-value, indicada en la respuesta). */
            direction?: components["schemas"]["Direction"] | null;
            /**
             * @description División cronológica formación/validación/prueba (60/20/20 por defecto).
             * @default {
             *       "train": 0.6,
             *       "validation": 0.2,
             *       "test": 0.2
             *     }
             */
            split?: components["schemas"]["SplitConfigIn"];
            /**
             * Min Train Obs
             * @description Mínimo de observaciones comunes en formación (por defecto 500).
             * @default 500
             */
            min_train_obs?: number;
            /**
             * Stability Window
             * @description Ventana de estabilidad, en observaciones (por defecto 252).
             * @default 252
             */
            stability_window?: number;
            /**
             * Stability Step
             * @description Paso entre ventanas de estabilidad (por defecto 63).
             * @default 63
             */
            stability_step?: number;
            /**
             * Max Fail Frac
             * @description Fracción máxima de ventanas que no rechazan antes de declarar «resultado inestable» (por defecto 0,40).
             * @default 0.4
             */
            max_fail_frac?: number;
            /**
             * Half Life Max
             * @description Vida media máxima operable, en días de negociación (por defecto 126).
             * @default 126
             */
            half_life_max?: number;
            /**
             * Half Life Min
             * @description Vida media mínima operable, en días de negociación (por defecto 1).
             * @default 1
             */
            half_life_min?: number;
            /**
             * Correlation Filter
             * @description Filtro exploratorio de correlación (por defecto desactivado). Nunca sustituye a la prueba de cointegración.
             * @default false
             */
            correlation_filter?: boolean;
            /**
             * Correlation Min
             * @description Correlación mínima del filtro, si está activado (por defecto 0,5).
             * @default 0.5
             */
            correlation_min?: number;
            /**
             * Forecast Horizons
             * @description Horizontes de pronóstico del OU, en observaciones (por defecto 1, 5, 20).
             * @default [
             *       1,
             *       5,
             *       20
             *     ]
             */
            forecast_horizons?: number[];
            /**
             * Forecast Level
             * @description Nivel de los intervalos de pronóstico (por defecto 0,95).
             * @default 0.95
             */
            forecast_level?: number;
            /** @description Familia de p-values del ranking del que se abrió el par: el estado usa la corrección sobre todo el universo (m = número de p-values). Null = familia propia del par (m = 2, por defecto) */
            fdr_family?: components["schemas"]["FdrFamilyIn"] | null;
        };
        /**
         * AnalysisOut
         * @description Respuesta de /pairs/analyze.
         */
        AnalysisOut: {
            /**
             * Disclaimer
             * @description Aviso educativo obligatorio.
             * @default Herramienta educativa. No constituye asesoría de inversión. Resultados históricos y simulados no garantizan resultados futuros.
             */
            disclaimer?: string;
            /**
             * Synthetic
             * @description True si algún dato usado es SINTÉTICO.
             * @default false
             */
            synthetic?: boolean;
            /** @description HISTORICO o SINTETICO */
            data_origin: components["schemas"]["DataOrigin"];
            /** @description Configuración fijada (instantáneas, fechas de corte, semillas y hash): reenviarla reproduce exactamente el análisis */
            config: components["schemas"]["RunConfig"];
            /** @description Análisis completo del par */
            analysis: components["schemas"]["PairAnalysisOut"];
            /**
             * Notes
             * @description Avisos de procedencia que genera el servidor (decisiones H28 y H33): el par se eligió en un ranking (su validación ya se usó para elegirlo y es optimista), su estado usa la familia de la corrección del ranking, o los umbrales salen de la rejilla de validación. Lista vacía sin esos registros en la configuración. En el backtest también encabezan los avisos de cada segmento.
             */
            notes?: string[];
        };
        /**
         * AnalysisPatch
         * @description Cambios del análisis: solo los campos enviados (la división «split» está congelada).
         */
        AnalysisPatch: {
            /** @description Tipo de spread: «log» (por defecto; log-precios) o «precio». */
            spread_type?: components["schemas"]["SpreadType"] | null;
            /**
             * Alpha Level
             * @description Nivel α de las pruebas (por defecto 0,05). La evidencia de cointegración usa el p-value AJUSTADO por pruebas múltiples de la dirección elegida.
             */
            alpha_level?: number | null;
            /**
             * Fdr Q
             * @description q de la corrección por pruebas múltiples (por defecto 0,05).
             */
            fdr_q?: number | null;
            /**
             * Fdr Method
             * @description Corrección: «bh» (Benjamini–Hochberg, por defecto) o «by» (Benjamini–Yekutieli).
             */
            fdr_method?: string | null;
            /**
             * Maxlag
             * @description Rezagos máximos de ADF y Engle–Granger, elegidos por AIC (por defecto 12).
             */
            maxlag?: number | null;
            /** @description Dirección de Engle–Granger: «a_sobre_b» (A dependiente) o «b_sobre_a». Null = automática (la de menor p-value, indicada en la respuesta). */
            direction?: components["schemas"]["Direction"] | null;
            /** @description División cronológica formación/validación/prueba (60/20/20 por defecto). */
            split?: components["schemas"]["SplitConfigIn"] | null;
            /**
             * Min Train Obs
             * @description Mínimo de observaciones comunes en formación (por defecto 500).
             */
            min_train_obs?: number | null;
            /**
             * Stability Window
             * @description Ventana de estabilidad, en observaciones (por defecto 252).
             */
            stability_window?: number | null;
            /**
             * Stability Step
             * @description Paso entre ventanas de estabilidad (por defecto 63).
             */
            stability_step?: number | null;
            /**
             * Max Fail Frac
             * @description Fracción máxima de ventanas que no rechazan antes de declarar «resultado inestable» (por defecto 0,40).
             */
            max_fail_frac?: number | null;
            /**
             * Half Life Max
             * @description Vida media máxima operable, en días de negociación (por defecto 126).
             */
            half_life_max?: number | null;
            /**
             * Half Life Min
             * @description Vida media mínima operable, en días de negociación (por defecto 1).
             */
            half_life_min?: number | null;
            /**
             * Correlation Filter
             * @description Filtro exploratorio de correlación (por defecto desactivado). Nunca sustituye a la prueba de cointegración.
             */
            correlation_filter?: boolean | null;
            /**
             * Correlation Min
             * @description Correlación mínima del filtro, si está activado (por defecto 0,5).
             */
            correlation_min?: number | null;
            /**
             * Forecast Horizons
             * @description Horizontes de pronóstico del OU, en observaciones (por defecto 1, 5, 20).
             */
            forecast_horizons?: number[] | null;
            /**
             * Forecast Level
             * @description Nivel de los intervalos de pronóstico (por defecto 0,95).
             */
            forecast_level?: number | null;
            /** @description Familia de p-values del ranking del que se abrió el par: el estado usa la corrección sobre todo el universo (m = número de p-values). Null = familia propia del par (m = 2, por defecto) */
            fdr_family?: components["schemas"]["FdrFamilyIn"] | null;
        };
        /**
         * AssetClass
         * @description Clase de activo.
         * @enum {string}
         */
        AssetClass: "accion" | "etf" | "indice" | "futuro" | "cripto" | "divisa" | "otro";
        /**
         * AssetInfo
         * @description Identidad económica de un activo (sección 2.2).
         */
        AssetInfo: {
            /**
             * Symbol
             * @description Símbolo de la serie en el proveedor (p. ej. «^GSPC» en Yahoo).
             */
            symbol: string;
            /**
             * Name
             * @description Nombre económico (p. ej. «S&P 500»). Los datos SINTÉTICOS empiezan por «SINTÉTICO —».
             */
            name: string;
            /** @description Clase de activo: «accion», «etf», «indice», «futuro», «cripto», «divisa», «otro». */
            asset_class: components["schemas"]["AssetClass"];
            /**
             * Currency
             * @description Moneda (código ISO de 3 letras). Null si el proveedor no la informa: en ese caso el análisis queda bloqueado hasta conocerla.
             */
            currency: string | null;
            /**
             * Provider
             * @description Proveedor de datos (p. ej. «yahoo», «csv», «synthetic»).
             */
            provider: string;
            /**
             * Exchange
             * @description Bolsa o mercado, si el proveedor lo informa.
             */
            exchange?: string | null;
            /**
             * Timezone
             * @description Zona horaria del mercado, si el proveedor la informa.
             */
            timezone?: string | null;
            /**
             * @description Tipo de datos: «HISTORICO», «SINTETICO». Los datos SINTÉTICOS nunca se presentan como históricos.
             * @default HISTORICO
             */
            origin?: components["schemas"]["DataOrigin"];
            /**
             * Executable
             * @description False para índices y futuros: no se pueden comprar ni vender directamente y la simulación exige elegir un instrumento ejecutable (proxy).
             * @default true
             */
            executable?: boolean;
            /**
             * Suggested Proxy
             * @description Proxy ejecutable SUGERIDO para índices y futuros. Nunca se sustituye en silencio: el usuario debe confirmarlo.
             */
            suggested_proxy?: string | null;
            /**
             * Notes
             * @description Notas en español sobre el activo (proxy, cortos en cripto, datos sintéticos…).
             * @default []
             */
            notes?: string[];
        };
        /**
         * AssetInfoOut
         * @description Identidad económica de un activo (sección 2.2).
         */
        AssetInfoOut: {
            /**
             * Symbol
             * @description Símbolo de la serie en el proveedor (p. ej. «^GSPC» en Yahoo).
             */
            symbol: string;
            /**
             * Name
             * @description Nombre económico (p. ej. «S&P 500»). Los datos SINTÉTICOS empiezan por «SINTÉTICO —».
             */
            name: string;
            /** @description Clase de activo: «accion», «etf», «indice», «futuro», «cripto», «divisa», «otro». */
            asset_class: components["schemas"]["AssetClass"];
            /**
             * Currency
             * @description Moneda (código ISO de 3 letras). Null si el proveedor no la informa: en ese caso el análisis queda bloqueado hasta conocerla.
             */
            currency: string | null;
            /**
             * Provider
             * @description Proveedor de datos (p. ej. «yahoo», «csv», «synthetic»).
             */
            provider: string;
            /**
             * Exchange
             * @description Bolsa o mercado, si el proveedor lo informa.
             */
            exchange?: string | null;
            /**
             * Timezone
             * @description Zona horaria del mercado, si el proveedor la informa.
             */
            timezone?: string | null;
            /**
             * @description Tipo de datos: «HISTORICO», «SINTETICO». Los datos SINTÉTICOS nunca se presentan como históricos.
             * @default HISTORICO
             */
            origin?: components["schemas"]["DataOrigin"];
            /**
             * Executable
             * @description False para índices y futuros: no se pueden comprar ni vender directamente y la simulación exige elegir un instrumento ejecutable (proxy).
             * @default true
             */
            executable?: boolean;
            /**
             * Suggested Proxy
             * @description Proxy ejecutable SUGERIDO para índices y futuros. Nunca se sustituye en silencio: el usuario debe confirmarlo.
             */
            suggested_proxy?: string | null;
            /**
             * Notes
             * @description Notas en español sobre el activo (proxy, cortos en cripto, datos sintéticos…).
             * @default []
             */
            notes?: string[];
        };
        /**
         * AssetMetadataOut
         * @description Metadatos de un activo, con el proxy SUGERIDO si no es ejecutable.
         */
        AssetMetadataOut: {
            /** @description Metadatos del activo. */
            asset: components["schemas"]["AssetInfoOut"];
            /**
             * Requires Proxy
             * @description True si el activo no es ejecutable (índice o futuro): para simular hay que elegir explícitamente un instrumento ejecutable.
             */
            requires_proxy: boolean;
            /** @description Proxy SUGERIDO (solo si requires_proxy). Nunca se sustituye en silencio. */
            proxy?: components["schemas"]["ProxySuggestionOut"] | null;
            /**
             * Synthetic
             * @description True si la serie es SINTÉTICA.
             */
            synthetic: boolean;
            /**
             * Note
             * @description Explicación en español para mostrar junto al activo.
             */
            note: string;
        };
        /**
         * BacktestOut
         * @description Respuesta de /backtest (y del segmento de prueba de un estudio).
         */
        BacktestOut: {
            /**
             * Disclaimer
             * @description Aviso educativo obligatorio.
             * @default Herramienta educativa. No constituye asesoría de inversión. Resultados históricos y simulados no garantizan resultados futuros.
             */
            disclaimer?: string;
            /**
             * Synthetic
             * @description True si algún dato usado es SINTÉTICO.
             * @default false
             */
            synthetic?: boolean;
            /** @description HISTORICO o SINTETICO */
            data_origin: components["schemas"]["DataOrigin"];
            /** @description Configuración fijada (instantáneas y división) */
            config: components["schemas"]["RunConfig"];
            /**
             * Symbol A
             * @description Símbolo de la serie A analizada
             */
            symbol_a: string;
            /**
             * Symbol B
             * @description Símbolo de la serie B analizada
             */
            symbol_b: string;
            /**
             * Exec Symbol A
             * @description Instrumento ejecutable de A (proxy); null = se opera la propia serie
             */
            exec_symbol_a?: string | null;
            /**
             * Exec Symbol B
             * @description Instrumento ejecutable de B (proxy); null = se opera la propia serie
             */
            exec_symbol_b?: string | null;
            /** @description Estado del par */
            status: components["schemas"]["PairStatus"];
            /**
             * Status Label
             * @description Etiqueta del estado en español
             */
            status_label: string;
            /**
             * Strategy Allowed
             * @description True si se puede simular la estrategia
             */
            strategy_allowed: boolean;
            /**
             * Illustrative Only
             * @description True si el resultado es solo ilustrativo
             */
            illustrative_only: boolean;
            /**
             * Illustrative Banner
             * @description Banner «solo ilustrativo»
             */
            illustrative_banner?: string | null;
            /**
             * Illustrative Reasons
             * @description Motivos del banner «solo ilustrativo»
             */
            illustrative_reasons?: string[];
            /**
             * Discard Reasons
             * @description Panel «¿Por qué se descartó este par?»
             */
            discard_reasons?: components["schemas"]["Cause"][];
            /**
             * Segments
             * @description Backtest por segmento (formacion, validacion, prueba)
             */
            segments?: {
                [key: string]: components["schemas"]["BacktestSegmentOut"];
            };
            /**
             * Blocked Reason
             * @description Por qué no se simuló (si la estrategia está bloqueada)
             */
            blocked_reason?: string | null;
            /**
             * Execution Convention
             * @description Convención t → t+1
             * @default La señal se calcula con el cierre del día t usando solo información disponible hasta t, y se ejecuta al cierre del día t+1 (siguiente observación disponible). Con datos diarios no se afirma ninguna ejecución intradía.
             */
            execution_convention?: string;
            /**
             * In Sample Note
             * @description Nota sobre la formación
             * @default Formación: dentro de muestra (los parámetros se estimaron con estos mismos datos); el resultado es solo ilustrativo.
             */
            in_sample_note?: string;
            /**
             * Test Included
             * @description True si se simuló el segmento de prueba
             */
            test_included: boolean;
            /**
             * Test Contaminated
             * @description Prueba contaminada (null si la prueba no se simuló)
             */
            test_contaminated?: boolean | null;
            /**
             * Analysis Warnings
             * @description Avisos del análisis del par que afectan a la lectura del backtest (p. ej. riesgo de base al operar un proxy, fechas excluidas al alinear, datos SINTÉTICOS)
             */
            analysis_warnings?: string[];
            /**
             * Notes
             * @description Avisos de procedencia que genera el servidor (decisiones H28 y H33): el par se eligió en un ranking (su validación ya se usó para elegirlo y es optimista), su estado usa la familia de la corrección del ranking, o los umbrales salen de la rejilla de validación. Lista vacía sin esos registros en la configuración. En el backtest también encabezan los avisos de cada segmento.
             */
            notes?: string[];
        };
        /**
         * BacktestSegmentOut
         * @description Backtest de un segmento (formación, validación o prueba).
         */
        BacktestSegmentOut: {
            /** @description formacion, validacion o prueba */
            segment: components["schemas"]["Segment"];
            /**
             * Label
             * @description Nombre del segmento en español
             */
            label: string;
            /**
             * In Sample
             * @description True para formación (dentro de muestra, ilustrativo)
             */
            in_sample: boolean;
            /**
             * Start
             * @description Primera fecha simulada
             */
            start?: string | null;
            /**
             * End
             * @description Última fecha simulada
             */
            end?: string | null;
            /** @description Serie diaria en columnas: date, z, state, q_y, q_x, price_y, price_x, pnl_gross, cost_commission, cost_slippage, cost_borrow, cost_financing, cost_total, pnl_net, equity, gross_exposure, net_exposure, leverage, realized_cum, unrealized, trade_id, event; con β recalibrado, además beta, tramo, z_tramo (β vigente, tramo y z al empezar cada tramo) */
            daily?: components["schemas"]["ColumnsOut"] | null;
            /**
             * Trades
             * @description Operaciones
             */
            trades?: components["schemas"]["Trade"][];
            /**
             * Events
             * @description Eventos del motor
             */
            events?: components["schemas"]["Event"][];
            /** @description Métricas del segmento */
            metrics?: components["schemas"]["Metrics"] | null;
            /**
             * Metric Help
             * @description Ayuda de una línea por métrica
             */
            metric_help?: {
                [key: string]: string;
            };
            /**
             * Warnings
             * @description Avisos del backtest
             */
            warnings?: string[];
            /**
             * Max Holding Bars
             * @description Tiempo máximo, en observaciones
             */
            max_holding_bars?: number | null;
            /**
             * Legs
             * @description Piernas y (dependiente) y x
             */
            legs?: {
                [key: string]: components["schemas"]["LegOut"];
            } | null;
            /**
             * Beta
             * @description β del spread estimado en formación; con β recalibrado, el β vigente cada día está en la columna beta de daily y los tramos en rebalancing
             */
            beta?: number | null;
            /** @description log o precio */
            spread_type?: components["schemas"]["SpreadType"] | null;
            /** @description Calendario efectivo */
            calendar?: components["schemas"]["CalendarType"] | null;
            /**
             * Periods Per Year
             * @description Periodos por año (252 o 365)
             */
            periods_per_year?: number | null;
            /** @description Recalibración de β (decisiones H18, H24 y H32): número y coste de los rebalanceos de la pierna x, desglose por operación (by_trade) y tabla de tramos (segments: β, validez, ADF informativo y, si el tramo es válido, el OU del tramo). Sus costes ya están incluidos en los de las operaciones y en la serie diaria. Null con β fijo. */
            rebalancing?: components["schemas"]["RebalanceSummary"] | null;
            /**
             * Error
             * @description Por qué no se pudo simular el segmento
             */
            error?: string | null;
        };
        /**
         * BandsOut
         * @description Bandas estacionarias del OU: μ ± 1 y ± 2 σ_eq (solo con un OU válido).
         */
        BandsOut: {
            /**
             * Mu
             * @description μ: referencia estadística del modelo (nunca «valor justo»)
             */
            mu: number;
            /**
             * Sigma Eq
             * @description Desviación estacionaria σ_eq = σ/√(2λ)
             */
            sigma_eq: number;
            /**
             * Upper1
             * @description μ + 1·σ_eq
             */
            upper1: number;
            /**
             * Lower1
             * @description μ − 1·σ_eq
             */
            lower1: number;
            /**
             * Upper2
             * @description μ + 2·σ_eq
             */
            upper2: number;
            /**
             * Lower2
             * @description μ − 2·σ_eq
             */
            lower2: number;
            /**
             * Note
             * @description Bandas frente a intervalos predictivos
             * @default Las bandas μ ± k·σ_eq describen dónde se mueve el spread a largo plazo (distribución estacionaria). Los intervalos de pronóstico describen dónde podría estar dentro de h días partiendo del valor actual (distribución condicional): son más estrechos a horizontes cortos y se acercan a las bandas estacionarias cuando h crece.
             */
            note?: string;
        };
        /**
         * BetaRecalibration
         * @description Recalibración móvil de β en el backtest de validación y prueba (la formación usa siempre
         *     el β fijo). Cada ``every`` observaciones se vuelven a estimar α, β y el OU del spread con las
         *     ``window`` observaciones anteriores (sin información futura).
         */
        BetaRecalibration: {
            /**
             * Window
             * @description Observaciones de cada estimación (MCO de α y β y ajuste del OU del tramo); por defecto 252, un año de negociación
             * @default 252
             */
            window?: number;
            /**
             * Every
             * @description Cada cuántas observaciones se recalibra β (por defecto 21, un mes de negociación); como máximo la ventana
             * @default 21
             */
            every?: number;
        };
        /**
         * BetaRecalibrationIn
         * @description Recalibración móvil de β: ventana y frecuencia, en observaciones.
         */
        BetaRecalibrationIn: {
            /**
             * Window
             * @description Observaciones de cada estimación (MCO de α y β y ajuste del OU del tramo); por defecto 252, un año de negociación
             * @default 252
             */
            window?: number;
            /**
             * Every
             * @description Cada cuántas observaciones se recalibra β (por defecto 21, un mes de negociación); como máximo la ventana
             * @default 21
             */
            every?: number;
        };
        /**
         * CSVUploadForm
         * @description Formulario multipart: archivo CSV y metadatos de la serie.
         */
        CSVUploadForm: {
            /**
             * File
             * Format: binary
             * @description Archivo CSV (UTF-8 o Windows-1252; fechas AAAA-MM-DD).
             */
            file: string;
            /**
             * Symbol
             * @description Símbolo de la serie (p. ej. «KO»).
             */
            symbol: string;
            /**
             * Currency
             * @description Moneda: código ISO de 3 letras (p. ej. USD, EUR, MXN).
             */
            currency: string;
            /**
             * Asset Class
             * @description Clase de activo: accion, etf, indice, futuro, cripto, divisa, otro.
             */
            asset_class: string;
            /**
             * Price Type
             * @description Tipo de precio: cierre_ajustado, cierre, sintetico («cierre_ajustado» si incluye splits y dividendos).
             */
            price_type: string;
            /**
             * Name
             * @description Nombre (si se omite, el símbolo).
             * @default
             */
            name?: string;
            /**
             * Origin
             * @description Tipo de datos: HISTORICO, SINTETICO (opcional). El nombre del archivo o la columna tipo_datos pueden forzar SINTETICO; nunca al revés.
             */
            origin?: string | null;
            /**
             * Seed
             * @description Semilla del generador (opcional; implica datos SINTÉTICOS).
             */
            seed?: string | null;
        };
        /**
         * CSVUploadOut
         * @description Serie del CSV registrada y guardada en la caché.
         */
        CSVUploadOut: {
            /**
             * Disclaimer
             * @description Aviso educativo obligatorio.
             * @default Herramienta educativa. No constituye asesoría de inversión. Resultados históricos y simulados no garantizan resultados futuros.
             */
            disclaimer?: string;
            /**
             * Synthetic
             * @description True si algún dato usado es SINTÉTICO.
             * @default false
             */
            synthetic?: boolean;
            /** @description Serie registrada y guardada en la caché. */
            series: components["schemas"]["SeriesMetaOut"];
            /**
             * Synthetic Forced
             * @description True si el archivo se trata como SINTÉTICO aunque el formulario declaraba datos históricos (columna tipo_datos o nombre SINTETICO_…).
             * @default false
             */
            synthetic_forced?: boolean;
            /**
             * Notices
             * @description Avisos en español.
             */
            notices?: string[];
        };
        /**
         * CalendarType
         * @description Calendario del par: «bolsa», «cripto_7d» o «mixto» (siempre intersección de fechas).
         * @enum {string}
         */
        CalendarType: "bolsa" | "cripto_7d" | "mixto";
        /**
         * Cause
         * @description Causa del estado de un par o razón de descarte («¿Por qué se descartó?»).
         */
        Cause: {
            /**
             * Code
             * @description Código estable de la causa (p. ej. «EG_NO_RECHAZA», «OU_NO_VALIDO»).
             */
            code: string;
            /** @description Estado del par que provoca (null si solo es informativa o un descarte). */
            status: components["schemas"]["PairStatus"] | null;
            /**
             * Message
             * @description Explicación en español.
             */
            message: string;
        };
        /**
         * ColumnsOut
         * @description Tabla columnar: ``columns[nombre] = lista``; todas las listas miden lo mismo.
         */
        ColumnsOut: {
            /**
             * Columns
             * @description Columnas de la tabla: nombre → lista de valores (fechas AAAA-MM-DD; null si no hay dato).
             */
            columns: {
                [key: string]: unknown[];
            };
        };
        /**
         * CompareItem
         * @description Resultado de un par de la comparación (orden de la petición).
         */
        CompareItem: {
            /**
             * Index
             * @description Posición del par en la petición (desde 0).
             */
            index: number;
            /**
             * Label
             * @description Par, p. ej. «KO / PEP» (con el proxy ejecutable si lo hay).
             */
            label: string;
            /**
             * Symbol A
             * @description Símbolo de la serie A.
             */
            symbol_a: string;
            /**
             * Symbol B
             * @description Símbolo de la serie B.
             */
            symbol_b: string;
            /** @description Estado del par (null si hubo un error). */
            status?: components["schemas"]["PairStatus"] | null;
            /**
             * Status Label
             * @description Etiqueta del estado en español.
             */
            status_label?: string | null;
            /**
             * Strategy Allowed
             * @description True si se pudo simular la estrategia.
             * @default false
             */
            strategy_allowed?: boolean;
            /**
             * Illustrative Only
             * @description True si el resultado es solo ilustrativo.
             * @default true
             */
            illustrative_only?: boolean;
            /**
             * Illustrative Banner
             * @description Banner «solo ilustrativo».
             */
            illustrative_banner?: string | null;
            /**
             * Discard Reasons
             * @description Panel «¿Por qué se descartó este par?».
             */
            discard_reasons?: components["schemas"]["Cause"][];
            /**
             * Blocked Reason
             * @description Por qué no se simuló (si aplica).
             */
            blocked_reason?: string | null;
            /**
             * Warnings
             * @description Avisos del análisis del par (p. ej. riesgo de base al operar un proxy, datos SINTÉTICOS).
             */
            warnings?: string[];
            /**
             * Notes
             * @description Avisos de procedencia del servidor (decisiones H28 y H33): par elegido en un ranking (validación optimista), familia del ranking o umbrales de la rejilla. Vacía sin esos registros.
             */
            notes?: string[];
            /**
             * Initial Capital
             * @description Capital inicial de ESTE par.
             */
            initial_capital: number;
            /** @description Métricas del segmento de VALIDACIÓN (null si no se simuló). */
            validation_metrics?: components["schemas"]["Metrics"] | null;
            /**
             * Error del segmento de validación
             * @description Por qué no se pudo simular la validación (si aplica).
             */
            validation_error?: string | null;
            /**
             * Synthetic
             * @description True si el par usa datos SINTÉTICOS.
             * @default false
             */
            synthetic?: boolean;
            /** @description HISTORICO o SINTETICO. */
            data_origin?: components["schemas"]["DataOrigin"] | null;
            /** @description Configuración fijada (para reproducir este par con /backtest). */
            config?: components["schemas"]["RunConfig"] | null;
            /** @description Error en español si el par no se pudo analizar (los demás siguen). */
            error?: components["schemas"]["ErrorBody"] | null;
        };
        /**
         * CompareRequest
         * @description Pares a comparar, cada uno con su configuración completa (y su propio capital).
         */
        CompareRequest: {
            /**
             * Configs
             * @description Configuraciones a comparar (de 2 a 10). Cada par usa su propio capital inicial (strategy.initial_capital).
             */
            configs: components["schemas"]["RunConfigIn"][];
        };
        /**
         * CompareResult
         * @description Resultado del trabajo de comparación (en GET /api/jobs/{id} → result).
         */
        CompareResult: {
            /**
             * Disclaimer
             * @description Aviso educativo obligatorio.
             * @default Herramienta educativa. No constituye asesoría de inversión. Resultados históricos y simulados no garantizan resultados futuros.
             */
            disclaimer?: string;
            /**
             * Synthetic
             * @description True si algún dato usado es SINTÉTICO.
             * @default false
             */
            synthetic?: boolean;
            /**
             * @description Tipo de resultado: siempre «comparacion». Distingue este resultado de los demás en JobOut.result (decisión H12). (enum property replaced by openapi-typescript)
             * @enum {string}
             */
            kind: "comparacion";
            /**
             * Items
             * @description Un resultado por par, en el orden de entrada.
             */
            items: components["schemas"]["CompareItem"][];
            /**
             * Metric Help
             * @description Ayuda de una línea por métrica.
             */
            metric_help?: {
                [key: string]: string;
            };
            /**
             * Note
             * @description Cómo leer la comparación.
             * @default Cada par se simula por separado con su propio capital inicial. Las filas siguen el orden de la petición: nunca se ordenan por PnL, porque ordenar por resultado retrospectivo invita a elegir el par que mejor salió por azar. Las métricas son de VALIDACIÓN (fuera de la muestra de formación); la prueba solo se ejecuta dentro de un estudio.
             */
            note?: string;
        };
        /**
         * CorrelationOut
         * @description Explorador de relaciones (sección 3): correlación de log-rendimientos.
         */
        CorrelationOut: {
            /**
             * Disclaimer
             * @description Aviso educativo obligatorio.
             * @default Herramienta educativa. No constituye asesoría de inversión. Resultados históricos y simulados no garantizan resultados futuros.
             */
            disclaimer?: string;
            /**
             * Synthetic
             * @description True si algún dato usado es SINTÉTICO.
             * @default false
             */
            synthetic?: boolean;
            /** @description HISTORICO o SINTETICO (si alguna serie lo es). */
            data_origin: components["schemas"]["DataOrigin"];
            /**
             * Symbols
             * @description Etiqueta de cada serie (filas y columnas).
             */
            symbols: string[];
            /**
             * Pearson
             * @description Matriz de Pearson de log-rendimientos (cada par sobre sus fechas comunes).
             */
            pearson: (number | null)[][];
            /**
             * Spearman
             * @description Matriz de Spearman.
             */
            spearman: (number | null)[][];
            /**
             * Nobs
             * @description Rendimientos usados en cada celda.
             */
            nobs: number[][];
            /**
             * Pair
             * @description Índices del par elegido.
             */
            pair: number[];
            /**
             * Pair Symbols
             * @description Etiquetas del par elegido.
             */
            pair_symbols: string[];
            /**
             * Window
             * @description Ventana de la correlación móvil.
             */
            window: number;
            /** @description Precios normalizados (base 100). */
            normalized: components["schemas"]["NormalizedOut"];
            /** @description Correlación móvil (Pearson, solo hacia atrás; null hasta completar la ventana). */
            rolling: components["schemas"]["SeriesOut"];
            /** @description Log-rendimientos del par (para la dispersión). */
            returns: components["schemas"]["ReturnsOut"];
            /**
             * Concepts
             * @description Correlación, cointegración y aptitud para OU: tres conceptos distintos.
             */
            concepts: {
                [key: string]: string;
            };
            /**
             * Note
             * @description La correlación no es una prueba de cointegración.
             */
            note: string;
            /**
             * Warnings
             * @description Avisos (calendarios, etc.).
             */
            warnings?: string[];
            /**
             * Series Meta
             * @description Metadatos de cada serie, con snapshot_id.
             */
            series_meta: components["schemas"]["SeriesMetaOut"][];
            /** @description División de las fechas comunes de A y B con las proporciones pedidas (solo si se envió ``split``): formación, validación y prueba reservada. */
            split?: components["schemas"]["SampleSplit"] | null;
            /**
             * Shown End
             * @description Última fecha incluida en todos los cálculos y gráficos (fin de la validación con ``split``, o antes si un estudio de un par de las series reserva su prueba, también sin ``split``). None: no se recortó nada.
             */
            shown_end?: string | null;
            /**
             * Reserved Note
             * @description Explicación en español del recorte del periodo de prueba reservado.
             */
            reserved_note?: string | null;
            /** @description Estudio cuya prueba aún no ejecutada impone el corte: ``shown_end`` es la última fecha antes de ella, que empieza antes que la prueba de ``split`` (decisión G115). None si el corte es el de ``split`` o si no se corta nada. Con él, lo que va de ``test_start`` en adelante es la prueba reservada y lo mostrado no es toda la formación y validación de ``split``. */
            reserved_study?: components["schemas"]["ReservedStudyOut"] | null;
        };
        /**
         * CorrelationRequest
         * @description Series a comparar y ventana de la correlación móvil.
         * @example {
         *       "series": [
         *         {
         *           "end": "2021-12-31",
         *           "provider": "yahoo",
         *           "start": "2016-01-04",
         *           "symbol": "KO"
         *         },
         *         {
         *           "end": "2021-12-31",
         *           "provider": "yahoo",
         *           "start": "2016-01-04",
         *           "symbol": "PEP"
         *         }
         *       ],
         *       "window": 63
         *     }
         */
        CorrelationRequest: {
            /**
             * Series
             * @description Series a comparar (de 2 a 30).
             */
            series: components["schemas"]["SeriesQueryIn"][];
            /**
             * Window
             * @description Ventana de la correlación móvil, en observaciones comunes (por defecto 63).
             * @default 63
             */
            window?: number;
            /**
             * Pair
             * @description Índices (desde 0) de las dos series para la correlación móvil, los rendimientos y la dispersión. Por defecto [0, 1].
             */
            pair?: number[] | null;
            /** @description Proporciones de la división del análisis (formación, validación y prueba). Si se dan, la división se calcula sobre las fechas comunes de las dos primeras series (A y B) y de sus ejecutables, si se dan (``exec_a`` y ``exec_b``), como en /api/pairs/analyze, y todas las series se cortan al final de la validación: el periodo de prueba queda reservado. La interfaz siempre lo envía. Con o sin él, la prueba aún no ejecutada de un estudio de cualquier par de las series pedidas nunca se muestra: todo termina antes de ella. */
            split?: components["schemas"]["SplitConfigIn"] | null;
            /** @description Instrumento ejecutable (proxy) de la primera serie (A), el mismo que en /api/pairs/analyze. No entra en la matriz: solo sirve para que la división y el periodo de prueba reservado coincidan con los del análisis, que solo usa las fechas en que también cotiza el ejecutable (G121). */
            exec_a?: components["schemas"]["SeriesQueryIn"] | null;
            /** @description Instrumento ejecutable (proxy) de la segunda serie (B); ver exec_a. */
            exec_b?: components["schemas"]["SeriesQueryIn"] | null;
        };
        /**
         * CostParams
         * @description Costes (sección 9). Comisión y slippage en puntos básicos del nocional operado.
         */
        CostParams: {
            /**
             * Commission Bps
             * @description Comisión por pierna, pb del nocional operado
             * @default 5
             */
            commission_bps?: number;
            /**
             * Slippage Bps Equity
             * @description Slippage por pierna, pb (acciones y ETF)
             * @default 5
             */
            slippage_bps_equity?: number;
            /**
             * Slippage Bps Crypto
             * @description Slippage por pierna, pb (cripto)
             * @default 10
             */
            slippage_bps_crypto?: number;
            /**
             * Borrow Rate Annual
             * @description Préstamo de cortos, anual sobre el corto
             * @default 0.03
             */
            borrow_rate_annual?: number;
            /**
             * Financing Rate Annual
             * @description Financiación del exceso sobre 1×, anual
             * @default 0.05
             */
            financing_rate_annual?: number;
            /**
             * Day Count
             * @description Base de días naturales para devengos (C2: 365)
             * @default 365
             */
            day_count?: number;
        };
        /**
         * CostParamsIn
         * @description Costes (sección 9). Comisión y slippage en puntos básicos del nocional operado.
         */
        CostParamsIn: {
            /**
             * Commission Bps
             * @description Comisión por pierna, pb del nocional operado
             * @default 5
             */
            commission_bps?: number;
            /**
             * Slippage Bps Equity
             * @description Slippage por pierna, pb (acciones y ETF)
             * @default 5
             */
            slippage_bps_equity?: number;
            /**
             * Slippage Bps Crypto
             * @description Slippage por pierna, pb (cripto)
             * @default 10
             */
            slippage_bps_crypto?: number;
            /**
             * Borrow Rate Annual
             * @description Préstamo de cortos, anual sobre el corto
             * @default 0.03
             */
            borrow_rate_annual?: number;
            /**
             * Financing Rate Annual
             * @description Financiación del exceso sobre 1×, anual
             * @default 0.05
             */
            financing_rate_annual?: number;
            /**
             * Day Count
             * @description Base de días naturales para devengos (C2: 365)
             * @default 365
             */
            day_count?: number;
        };
        /**
         * CostsPatch
         * @description Cambios de los costes: solo los campos enviados; los demás conservan su valor.
         */
        CostsPatch: {
            /**
             * Commission Bps
             * @description Comisión por pierna, pb del nocional operado
             */
            commission_bps?: number | null;
            /**
             * Slippage Bps Equity
             * @description Slippage por pierna, pb (acciones y ETF)
             */
            slippage_bps_equity?: number | null;
            /**
             * Slippage Bps Crypto
             * @description Slippage por pierna, pb (cripto)
             */
            slippage_bps_crypto?: number | null;
            /**
             * Borrow Rate Annual
             * @description Préstamo de cortos, anual sobre el corto
             */
            borrow_rate_annual?: number | null;
            /**
             * Financing Rate Annual
             * @description Financiación del exceso sobre 1×, anual
             */
            financing_rate_annual?: number | null;
            /**
             * Day Count
             * @description Base de días naturales para devengos (C2: 365)
             */
            day_count?: number | null;
        };
        /**
         * DataOrigin
         * @description Tipo de datos: HISTORICO o SINTETICO (nunca se presentan como históricos).
         * @enum {string}
         */
        DataOrigin: "HISTORICO" | "SINTETICO";
        /**
         * Direction
         * @description Dirección de Engle–Granger: «a_sobre_b» (A dependiente) o «b_sobre_a».
         * @enum {string}
         */
        Direction: "a_sobre_b" | "b_sobre_a";
        /**
         * DiscardedRow
         * @description Par evaluado que no se clasificó (⛔ incluidos), con todas sus causas (H4).
         */
        DiscardedRow: {
            /**
             * A
             * @description Símbolo de la serie A
             */
            a: string;
            /**
             * B
             * @description Símbolo de la serie B
             */
            b: string;
            /**
             * Pair Key
             * @description Identidad del par
             */
            pair_key: string;
            /** @description Estado del par */
            status: components["schemas"]["PairStatus"];
            /**
             * Status Label
             * @description Estado en español
             */
            status_label: string;
            /**
             * Causes
             * @description Causas del estado
             */
            causes: components["schemas"]["Cause"][];
            /**
             * Discard Reasons
             * @description Razones del panel de descarte
             */
            discard_reasons: components["schemas"]["Cause"][];
            /**
             * Strategy Allowed
             * @description True si el OU es válido y nada bloquea
             */
            strategy_allowed: boolean;
            /**
             * Ou Valid
             * @description True si el OU de formación es válido
             */
            ou_valid: boolean;
            /** @description Dirección elegida (si hubo EG) */
            direction?: components["schemas"]["Direction"] | null;
            /**
             * P Raw
             * @description p original de la dirección elegida
             */
            p_raw: number | null;
            /**
             * P Adj Universe
             * @description p ajustado del universo (null fuera)
             */
            p_adj_universe: number | null;
            /**
             * P Adj Pair
             * @description p ajustado del par aislado (m = 2)
             */
            p_adj_pair: number | null;
            /**
             * In Family
             * @description True si el par está en la familia de la corrección
             */
            in_family: boolean;
            /** @description Motivo por el que quedó fuera de la familia */
            family_exclusion?: components["schemas"]["FamilyExclusion"] | null;
            /**
             * Frac Fail
             * @description Fracción de ventanas fallidas
             */
            frac_fail: number | null;
            /**
             * Beta Sign Change
             * @description True si β cambia de signo
             */
            beta_sign_change: boolean | null;
            /** @description Columna «Prueba» (solo estudios) */
            test_column?: components["schemas"]["TestColumn"] | null;
            /**
             * Synthetic
             * @description True si el par usa datos SINTÉTICOS
             */
            synthetic: boolean;
            /** @description Partes propias del RunConfig de la fila */
            config_parts: components["schemas"]["RowConfigParts"];
        };
        /**
         * EGDecision
         * @description Decisión de cointegración con el p-value ajustado por pruebas múltiples.
         */
        EGDecision: {
            /** @description Dirección elegida. */
            direction: components["schemas"]["Direction"];
            /**
             * Direction Was Auto
             * @description True si se eligió automáticamente (la de menor p-value).
             */
            direction_was_auto: boolean;
            /**
             * P Raw
             * @description p-value original por dirección.
             */
            p_raw: {
                [key: string]: number;
            };
            /**
             * P Adjusted
             * @description p-value ajustado por pruebas múltiples, por dirección.
             */
            p_adjusted: {
                [key: string]: number;
            };
            /**
             * Evidence
             * @description True si el p-value ajustado de la dirección elegida es menor que α.
             */
            evidence: boolean;
            /**
             * Message
             * @description Explicación en español.
             */
            message: string;
            /**
             * Alpha Level
             * @description Nivel α.
             * @default 0.05
             */
            alpha_level?: number;
            /**
             * Fdr Method
             * @description Corrección por pruebas múltiples («bh» o «by»).
             * @default bh
             */
            fdr_method?: string;
            /**
             * Family Size
             * @description Número de pruebas de la familia corregida.
             * @default 2
             */
            family_size?: number;
        };
        /**
         * EGResult
         * @description Prueba de Engle–Granger en una dirección.
         */
        EGResult: {
            /** @description Dirección: «a_sobre_b» (A dependiente) o «b_sobre_a». */
            direction: components["schemas"]["Direction"];
            /**
             * Dependent
             * @description Serie dependiente.
             */
            dependent: string;
            /**
             * Independent
             * @description Serie independiente.
             */
            independent: string;
            /**
             * Statistic
             * @description Estadístico de Engle–Granger.
             */
            statistic: number;
            /**
             * Pvalue
             * @description p-value de MacKinnon para residuos estimados (nunca el de un ADF ordinario sobre los residuos).
             */
            pvalue: number;
            /**
             * Critical Values
             * @description Valores críticos (1 %, 5 %, 10 %).
             */
            critical_values: {
                [key: string]: number;
            };
            /**
             * Nobs
             * @description Observaciones usadas.
             */
            nobs: number;
            /**
             * Trend
             * @description Términos deterministas (c = constante).
             * @default c
             */
            trend?: string;
            /**
             * Lags
             * @description Rezagos elegidos.
             */
            lags: number;
            /**
             * Maxlag
             * @description Rezagos máximos considerados.
             */
            maxlag: number;
            /**
             * Autolag
             * @description Criterio de selección de rezagos (AIC).
             * @default aic
             */
            autolag?: string;
            /**
             * Alpha Ols
             * @description α de la regresión de cointegración.
             */
            alpha_ols: number;
            /**
             * Beta Ols
             * @description β de la regresión de cointegración.
             */
            beta_ols: number;
            /**
             * Method
             * @description Método y fuente de los p-values.
             * @default Engle–Granger (statsmodels.coint, p-values de MacKinnon para residuos estimados)
             */
            method?: string;
            /**
             * Warning
             * @description Aviso (p. ej. series casi colineales: prueba no fiable).
             */
            warning?: string | null;
        };
        /**
         * EGStability
         * @description Estabilidad de Engle–Granger por ventanas dentro de la formación.
         */
        EGStability: {
            /** @description Dirección evaluada. */
            direction: components["schemas"]["Direction"];
            /**
             * Window
             * @description Tamaño de ventana (observaciones).
             */
            window: number;
            /**
             * Step
             * @description Paso entre ventanas.
             */
            step: number;
            /**
             * Alpha Level
             * @description Nivel α por ventana.
             */
            alpha_level: number;
            /**
             * Max Fail Frac
             * @description Fracción máxima tolerada de ventanas fallidas; por encima, el par es inestable.
             */
            max_fail_frac: number;
            /**
             * Windows
             * @description Resultado de cada ventana.
             */
            windows: components["schemas"]["EGWindow"][];
            /**
             * Frac Fail
             * @description Fracción de ventanas fallidas sobre TODAS las ventanas: p-value sin ajustar > α o ventana no evaluable (decisión E10).
             */
            frac_fail: number | null;
            /**
             * Beta Sign Change
             * @description True si β cambia de signo entre ventanas.
             */
            beta_sign_change: boolean;
            /**
             * Unstable
             * @description True si el resultado es inestable entre ventanas.
             */
            unstable: boolean;
            /**
             * Reasons
             * @description Motivos de la inestabilidad, en español.
             */
            reasons: string[];
        };
        /**
         * EGWindow
         * @description Engle–Granger en una ventana de la formación.
         */
        EGWindow: {
            /**
             * Start
             * Format: date
             * @description Inicio de la ventana.
             */
            start: string;
            /**
             * End
             * Format: date
             * @description Fin de la ventana.
             */
            end: string;
            /**
             * Nobs
             * @description Observaciones de la ventana.
             */
            nobs: number;
            /**
             * Statistic
             * @description Estadístico de Engle–Granger (null si la ventana no se pudo evaluar).
             */
            statistic?: number | null;
            /**
             * Pvalue
             * @description p-value sin ajustar de la ventana.
             */
            pvalue?: number | null;
            /**
             * Alpha
             * @description α de la ventana.
             */
            alpha?: number | null;
            /**
             * Beta
             * @description β de la ventana.
             */
            beta?: number | null;
            /**
             * Passed
             * @description True si la ventana rechaza la hipótesis nula: p-value sin ajustar ≤ α (una ventana no evaluable nunca pasa).
             */
            passed: boolean;
            /**
             * Evaluable
             * @description False si la ventana no se pudo evaluar.
             * @default true
             */
            evaluable?: boolean;
            /**
             * Reason
             * @description Por qué no se pudo evaluar (en español).
             */
            reason?: string | null;
        };
        /**
         * ErrorBody
         * @description Error de la API: código estable, mensaje en español y detalles.
         */
        ErrorBody: {
            /**
             * Code
             * @description Código estable del error (para programas)
             */
            code: string;
            /**
             * Message
             * @description Mensaje en español para el usuario
             */
            message: string;
            /**
             * Details
             * @description Datos adicionales del error (p. ej. «campos» con cada dato no válido).
             */
            details?: {
                [key: string]: unknown;
            };
        };
        /**
         * ErrorInfo
         * @description Error en español con código estable (como el de la API).
         */
        ErrorInfo: {
            /**
             * Code
             * @description Código estable del error
             */
            code: string;
            /**
             * Message
             * @description Mensaje en español
             */
            message: string;
            /**
             * Details
             * @description Datos adicionales
             */
            details?: {
                [key: string]: unknown;
            };
        };
        /**
         * ErrorResponse
         * @description Formato único de los errores de la API.
         */
        ErrorResponse: {
            /** @description Error con código estable y mensaje en español. */
            error: components["schemas"]["ErrorBody"];
        };
        /**
         * Event
         * @description Evento del backtest (señal no ejecutable, reducción de apalancamiento…).
         */
        Event: {
            /**
             * Date
             * Format: date
             * @description Fecha del evento.
             */
            date: string;
            /**
             * Kind
             * @description Tipo de evento (p. ej. «senal_no_ejecutable», «reduccion_apalancamiento», «capital_agotado»).
             */
            kind: string;
            /**
             * Message
             * @description Explicación en español.
             */
            message: string;
            /**
             * Details
             * @description Datos adicionales del evento.
             * @default {}
             */
            details?: {
                [key: string]: unknown;
            };
        };
        /**
         * ExampleOut
         * @description Par de ejemplo precargado. No se asume que ninguno esté cointegrado.
         */
        ExampleOut: {
            /**
             * Key
             * @description Identificador del ejemplo.
             */
            key: string;
            /**
             * Provider
             * @description Proveedor de los datos del ejemplo.
             */
            provider: string;
            /**
             * Symbol A
             * @description Símbolo de la pierna A.
             */
            symbol_a: string;
            /**
             * Symbol B
             * @description Símbolo de la pierna B.
             */
            symbol_b: string;
            /**
             * Title
             * @description Título para mostrar.
             */
            title: string;
            /**
             * Description
             * @description Descripción pedagógica (no promete ningún resultado).
             */
            description: string;
            /**
             * Synthetic
             * @description True si el ejemplo usa datos SINTÉTICOS.
             * @default false
             */
            synthetic?: boolean;
            /**
             * Available
             * @description True si el proveedor del ejemplo está habilitado en este servidor.
             * @default true
             */
            available?: boolean;
        };
        /**
         * ExitReason
         * @description Condición de salida. Prioridad, de mayor a menor: salida forzada > stop monetario > stop z > recalibración > fin de ventana > tiempo máximo > salida normal. Solo las decide el motor: «salida_forzada» (capital agotado o reducción imposible), «recalibracion» (con β recalibrado, el tramo nuevo no es válido o el ajuste de la pierna x no se puede ejecutar: se cierra la posición) y «fin_de_ventana» (cierre al final de un tramo de evaluación del avance por ventanas).
         * @enum {string}
         */
        ExitReason: "stop_monetario" | "stop_z" | "tiempo_maximo" | "salida_normal" | "salida_forzada" | "recalibracion" | "fin_de_ventana";
        /**
         * ExportRequest
         * @description Configuración a exportar y formato de los CSV.
         */
        ExportRequest: {
            /** @description Configuración (include_test debe ser false). */
            config: components["schemas"]["RunConfigIn"];
            /**
             * Excel Es
             * @description CSV para Excel en español: separador «;», coma decimal y UTF-8 con BOM. Por defecto, separador «,» y punto decimal.
             * @default false
             */
            excel_es?: boolean;
        };
        /**
         * FamilyBlock
         * @description Cabecera de la familia de la corrección del universo (A.4).
         */
        FamilyBlock: {
            /**
             * Method
             * @description bh (Benjamini–Hochberg) o by (Benjamini–Yekutieli)
             */
            method: string;
            /**
             * Method Label
             * @description Nombre del método
             */
            method_label: string;
            /**
             * Q
             * @description fdr_q de la configuración: no cambia ningún p ajustado ni decide nada (A8). Decide alpha_level, que hace de q: p ajustado ≤ α equivale a la corrección con q = α
             */
            q: number;
            /**
             * Alpha Level
             * @description Umbral del p ajustado que decide la evidencia
             */
            alpha_level: number;
            /**
             * M
             * @description Número de pruebas de la familia: m = 2N (dos por par)
             */
            m: number;
            /**
             * N Pairs
             * @description Pares en la familia (N; m = 2N)
             */
            n_pairs: number;
            /**
             * N Rejected
             * @description Pruebas con p ajustado ≤ alpha_level
             */
            n_rejected: number;
            /**
             * N Pairs Rejected
             * @description Pares con p ajustado ≤ alpha_level en la dirección elegida
             */
            n_pairs_rejected: number;
            /**
             * Excluded
             * @description Pares fuera de la familia y su motivo
             */
            excluded: components["schemas"]["FamilyExclusion"][];
            /**
             * Reserved After
             * @description Pares reservados durante el cálculo (en m, sin fila)
             */
            reserved_after?: components["schemas"]["ReservedAfter"][];
            /**
             * Summary
             * @description Resumen en español para la cabecera
             */
            summary: string;
        };
        /**
         * FamilyExclusion
         * @description Par que quedó fuera de la familia de la corrección, con su motivo.
         */
        FamilyExclusion: {
            /**
             * A
             * @description Símbolo de la serie A
             */
            a: string;
            /**
             * B
             * @description Símbolo de la serie B
             */
            b: string;
            /**
             * Pair Key
             * @description Identidad del par («proveedor:SÍMBOLO|…»)
             */
            pair_key: string;
            /**
             * Code
             * @description Motivo (código estable)
             */
            code: string;
            /**
             * Message
             * @description Motivo en español
             */
            message: string;
        };
        /**
         * FamilyTest
         * @description Una de las 2N pruebas de la familia (N pares), en orden canónico.
         */
        FamilyTest: {
            /**
             * A
             * @description Símbolo de la serie A
             */
            a: string;
            /**
             * B
             * @description Símbolo de la serie B
             */
            b: string;
            /**
             * Pair Key
             * @description Identidad del par
             */
            pair_key: string;
            /** @description Dirección de la prueba */
            direction: components["schemas"]["Direction"];
            /**
             * Dependent
             * @description Serie dependiente de la regresión
             */
            dependent: string;
            /**
             * Independent
             * @description Serie independiente de la regresión
             */
            independent: string;
            /**
             * P Raw
             * @description p-value original (Engle–Granger, MacKinnon)
             */
            p_raw: number;
            /**
             * P Adjusted
             * @description p-value ajustado con toda la familia (m = 2N, N pares)
             */
            p_adjusted: number;
            /**
             * Rejected
             * @description True si el p ajustado es ≤ alpha_level
             */
            rejected: boolean;
        };
        /**
         * FdrFamily
         * @description Familia de p-values de un ranking de pares (corrección por pruebas múltiples sobre todo el
         *     universo). Con ella, el estado del par usa la misma familia que en el ranking (m = número de
         *     p-values) en lugar de su familia propia de dos direcciones.
         */
        FdrFamily: {
            /**
             * Ranking Hash
             * @description Hash SHA-256 (64 caracteres hexadecimales) del ranking de origen
             */
            ranking_hash: string;
            /**
             * Pvalues
             * @description p-values sin ajustar de la familia del ranking, en su orden canónico (dos direcciones por par, con el par propio en las posiciones 0 y 1); entre 4 y 870
             */
            pvalues: number[];
        };
        /**
         * FdrFamilyIn
         * @description Familia de p-values del ranking del que se abrió el par (H9).
         */
        FdrFamilyIn: {
            /**
             * Ranking Hash
             * @description Hash SHA-256 (64 caracteres hexadecimales) del ranking de origen
             */
            ranking_hash: string;
            /**
             * Pvalues
             * @description p-values sin ajustar de la familia del ranking, en su orden canónico (dos direcciones por par, con el par propio en las posiciones 0 y 1); entre 4 y 870
             */
            pvalues: number[];
        };
        /**
         * GlossaryOut
         * @description Textos en español para tooltips y explicaciones.
         */
        GlossaryOut: {
            /**
             * Disclaimer
             * @description Aviso educativo obligatorio.
             * @default Herramienta educativa. No constituye asesoría de inversión. Resultados históricos y simulados no garantizan resultados futuros.
             */
            disclaimer?: string;
            /**
             * Concepts
             * @description Correlación, cointegración y aptitud para OU: tres conceptos distintos.
             */
            concepts: {
                [key: string]: string;
            };
            /**
             * Correlation Note
             * @description La correlación nunca prueba la cointegración.
             */
            correlation_note: string;
            /**
             * Fdr Explanation
             * @description Por qué se ajustan los p-values (FDR).
             */
            fdr_explanation: string;
            /**
             * Status Labels
             * @description Etiqueta de cada estado posible de un par.
             */
            status_labels: {
                [key: string]: string;
            };
            /**
             * Integration Labels
             * @description Interpretación combinada ADF + KPSS de cada serie.
             */
            integration_labels: {
                [key: string]: string;
            };
            /**
             * Price Type Labels
             * @description Etiqueta de cada tipo de precio.
             */
            price_type_labels: {
                [key: string]: string;
            };
            /**
             * Metric Help
             * @description Ayuda de una línea por métrica del backtest.
             */
            metric_help: {
                [key: string]: string;
            };
            /**
             * Execution Convention
             * @description Convención de ejecución (señal t, orden t+1).
             */
            execution_convention: string;
            /**
             * Dividends Note
             * @description Por qué los dividendos no se suman aparte.
             */
            dividends_note: string;
            /**
             * Yahoo Notice
             * @description Aviso sobre Yahoo Finance (fuente no oficial).
             */
            yahoo_notice: string;
            /**
             * Synthetic Note
             * @description Aviso que acompaña a todo dato SINTÉTICO.
             */
            synthetic_note: string;
            /**
             * Terms
             * @description Conceptos del ranking de un universo, del avance por ventanas (walk-forward), de la recalibración de β y de la rejilla de umbrales, por id estable (p. ej. «avance_por_ventanas»), en el orden en que conviene leerlos.
             */
            terms: {
                [key: string]: components["schemas"]["GlossaryTermOut"];
            };
        };
        /**
         * GlossaryTermOut
         * @description Concepto del glosario: nombre para mostrar, definición breve y conceptos relacionados.
         */
        GlossaryTermOut: {
            /**
             * Term
             * @description Nombre del concepto para mostrar, en español.
             */
            term: string;
            /**
             * Definition
             * @description Definición breve en español: la intuición y lo que el laboratorio hace con el concepto (las fórmulas y los ejemplos numéricos están en la pestaña Aprende).
             */
            definition: string;
            /**
             * Related
             * @description Ids de otros conceptos de «terms» relacionados con este, para enlazarlos (el enlace va en los dos sentidos).
             */
            related: string[];
        };
        /**
         * HealthOut
         * @description Estado del servicio y versión del código.
         */
        HealthOut: {
            /**
             * Status
             * @description «ok» si el servicio responde y puede escribir en sus carpetas de datos; «degradado» si alguna no se puede escribir (ver «problems»): cargar datos, subir archivos o crear estudios fallaría.
             * @default ok
             * @enum {string}
             */
            status?: "ok" | "degradado";
            /**
             * Problems
             * @description Problemas detectados, en español (vacío si «ok»).
             */
            problems?: string[];
            /**
             * Version
             * @description Versión del laboratorio.
             */
            version: string;
            /**
             * Code Version
             * @description Versión del código: hash de git (con «-dirty» si hay cambios sin confirmar), la variable GIT_COMMIT en Docker, o «desconocido».
             */
            code_version: string;
            /**
             * Disclaimer
             * @description Aviso educativo obligatorio.
             * @default Herramienta educativa. No constituye asesoría de inversión. Resultados históricos y simulados no garantizan resultados futuros.
             */
            disclaimer?: string;
        };
        /**
         * HedgeFit
         * @description Hedge ratio (α, β) estimado por MCO solo con la formación.
         */
        HedgeFit: {
            /** @description Tipo de spread: «log» o «precio». */
            spread_type: components["schemas"]["SpreadType"];
            /**
             * Dependent
             * @description Serie dependiente (la que se explica).
             */
            dependent: string;
            /**
             * Independent
             * @description Serie independiente.
             */
            independent: string;
            /**
             * Alpha
             * @description α estimado por MCO (solo formación).
             */
            alpha: number;
            /**
             * Beta
             * @description β (hedge ratio) estimado por MCO (solo formación).
             */
            beta: number;
            /**
             * Alpha Se
             * @description Error estándar MCO de α (orientativo: ver el aviso sobre la inferencia).
             */
            alpha_se: number;
            /**
             * Beta Se
             * @description Error estándar MCO de β (orientativo: ver el aviso sobre la inferencia).
             */
            beta_se: number;
            /**
             * R Squared
             * @description R² de la regresión de formación.
             */
            r_squared: number;
            /**
             * Nobs
             * @description Observaciones usadas en la estimación.
             */
            nobs: number;
            /**
             * Method
             * @description Método de estimación.
             * @default MCO (solo formación)
             */
            method?: string;
            /**
             * Estimation Start
             * Format: date
             * @description Inicio del periodo de estimación (formación).
             */
            estimation_start: string;
            /**
             * Estimation End
             * Format: date
             * @description Fin del periodo de estimación (formación).
             */
            estimation_end: string;
            /**
             * Units
             * @description Unidades del spread.
             */
            units: string;
            /**
             * Interpretation
             * @description Interpretación de β en español.
             */
            interpretation: string;
            /**
             * Warnings
             * @description Avisos en español.
             * @default []
             */
            warnings?: string[];
        };
        /**
         * HistogramOut
         * @description Histograma: número de trayectorias según el día en que cruzaron μ por primera vez.
         */
        HistogramOut: {
            /**
             * Bins
             * @description Bordes de los intervalos (len(bins) = len(counts) + 1), en días.
             */
            bins: number[];
            /**
             * Counts
             * @description Trayectorias que cruzaron μ en cada intervalo.
             */
            counts: number[];
        };
        /**
         * IntegrationResult
         * @description Orden de integración de una serie (ADF + KPSS).
         */
        IntegrationResult: {
            /**
             * Symbol
             * @description Símbolo de la serie.
             */
            symbol: string;
            /**
             * Alpha
             * @description Nivel de las pruebas.
             */
            alpha: number;
            /** @description ADF sobre log-precios (niveles). */
            level_adf: components["schemas"]["UnitRootTest"];
            /** @description KPSS sobre log-precios (niveles). */
            level_kpss: components["schemas"]["UnitRootTest"];
            /** @description ADF sobre las primeras diferencias. */
            diff_adf: components["schemas"]["UnitRootTest"];
            /** @description KPSS sobre las primeras diferencias. */
            diff_kpss: components["schemas"]["UnitRootTest"];
            /**
             * Classification
             * @description Interpretación combinada: «compatible_I1», «posiblemente_estacionaria» o «ambiguo».
             * @enum {string}
             */
            classification: "compatible_I1" | "posiblemente_estacionaria" | "ambiguo";
            /**
             * Explanation
             * @description Explicación en español.
             */
            explanation: string;
        };
        /**
         * JobAccepted
         * @description Trabajo creado: consulta su progreso y su resultado en GET /api/jobs/{job_id}.
         */
        JobAccepted: {
            /**
             * Job Id
             * @description Identificador del trabajo.
             */
            job_id: string;
            /**
             * Status
             * @description Estado inicial del trabajo («pendiente»).
             */
            status: string;
            /**
             * Status Url
             * @description Ruta para consultar el progreso y el resultado.
             */
            status_url: string;
            /**
             * Message
             * @description Explicación en español.
             */
            message: string;
        };
        /**
         * JobOut
         * @description Trabajo en segundo plano con su progreso y, al terminar, su resultado o su error.
         */
        JobOut: {
            /**
             * Id
             * @description Identificador del trabajo.
             */
            id: string;
            /**
             * Kind
             * @description Tipo de trabajo: «comparacion» (comparación de pares), «ranking» (ranking de un universo) o «avance_por_ventanas» (avance por ventanas). El resultado lleva el mismo valor en su campo «kind».
             */
            kind: string;
            /**
             * Title
             * @description Descripción corta.
             */
            title: string;
            /**
             * Status
             * @description Estado: «pendiente», «en_curso», «completado», «error» o «cancelado».
             * @default pendiente
             * @enum {string}
             */
            status?: "pendiente" | "en_curso" | "completado" | "error" | "cancelado";
            /**
             * Progress
             * @description Progreso de 0 a 1.
             * @default 0
             */
            progress?: number;
            /**
             * Message
             * @description Último mensaje de progreso, en español.
             * @default
             */
            message?: string;
            /**
             * Created At
             * Format: date-time
             * @description Creación (UTC, ISO 8601).
             */
            created_at: string;
            /**
             * Started At
             * @description Inicio de la ejecución (UTC).
             */
            started_at?: string | null;
            /**
             * Finished At
             * @description Fin de la ejecución (UTC).
             */
            finished_at?: string | null;
            /**
             * Cancel Requested
             * @description True si se pidió cancelarlo mientras se ejecutaba.
             * @default false
             */
            cancel_requested?: boolean;
            /**
             * Result
             * @description Resultado (solo si está completado), discriminado por su campo «kind», igual al del trabajo: «comparacion» → CompareResult (una fila por par, en el orden de la petición); «ranking» → RankingResult (pares clasificados, descartados y no evaluados, con la familia de la corrección por pruebas múltiples); «avance_por_ventanas» → WalkForwardResult (ventanas de estimación, tramos de evaluación y su agregado). Null mientras no termina, si se canceló o si terminó con error.
             */
            result?: (components["schemas"]["CompareResult"] | components["schemas"]["RankingResult"] | components["schemas"]["WalkForwardResult"]) | null;
            /** @description Error en español {code, message, details} si terminó con error (sin trazas). Los códigos posibles son los «errores del trabajo» de la ruta que lo creó (F45). */
            error?: components["schemas"]["ErrorBody"] | null;
            /**
             * Synthetic
             * @description True si el resultado usa datos SINTÉTICOS (null mientras no termina).
             */
            synthetic?: boolean | null;
            /**
             * Detail
             * @description Resumen breve del resultado, en español, para distinguir trabajos del mismo tipo en un listado. Rankings: «ranking 1a2b3c4d · 5 pares clasificados de 91 · m = 182» (los 8 primeros caracteres del ranking_hash, los pares clasificados, los evaluados y la m de la familia). Null mientras no termina o si el tipo de trabajo no lo da.
             */
            detail?: string | null;
        };
        /**
         * JobSummaryOut
         * @description Resumen de un trabajo (sin el resultado).
         */
        JobSummaryOut: {
            /**
             * Id
             * @description Identificador del trabajo.
             */
            id: string;
            /**
             * Kind
             * @description Tipo de trabajo: «comparacion» (comparación de pares), «ranking» (ranking de un universo) o «avance_por_ventanas» (avance por ventanas). El resultado lleva el mismo valor en su campo «kind».
             */
            kind: string;
            /**
             * Title
             * @description Descripción corta.
             */
            title: string;
            /**
             * Status
             * @description Estado: «pendiente», «en_curso», «completado», «error» o «cancelado».
             * @enum {string}
             */
            status: "pendiente" | "en_curso" | "completado" | "error" | "cancelado";
            /**
             * Progress
             * @description Progreso de 0 a 1.
             */
            progress: number;
            /**
             * Message
             * @description Último mensaje de progreso, en español.
             */
            message: string;
            /**
             * Created At
             * Format: date-time
             * @description Creación (UTC, ISO 8601).
             */
            created_at: string;
            /**
             * Finished At
             * @description Fin de la ejecución (UTC).
             */
            finished_at?: string | null;
            /** @description Error en español {code, message, details} si terminó con error (sin trazas). Los códigos posibles son los «errores del trabajo» de la ruta que lo creó (F45). */
            error?: components["schemas"]["ErrorBody"] | null;
            /**
             * Synthetic
             * @description True si el resultado usa datos SINTÉTICOS (null mientras no termina).
             */
            synthetic?: boolean | null;
            /**
             * Detail
             * @description Resumen breve del resultado, en español, para distinguir trabajos del mismo tipo en un listado. Rankings: «ranking 1a2b3c4d · 5 pares clasificados de 91 · m = 182» (los 8 primeros caracteres del ranking_hash, los pares clasificados, los evaluados y la m de la familia). Null mientras no termina o si el tipo de trabajo no lo da.
             */
            detail?: string | null;
        };
        /**
         * LegOut
         * @description Pierna del backtest.
         */
        LegOut: {
            /**
             * Symbol
             * @description Instrumento operado
             */
            symbol: string;
            /** @description Clase de activo (decide el slippage) */
            asset_class: components["schemas"]["AssetClass"];
        };
        /**
         * LjungBoxResult
         * @description Prueba de Ljung–Box en un rezago.
         */
        LjungBoxResult: {
            /**
             * Lag
             * @description Rezago.
             */
            lag: number;
            /**
             * Statistic
             * @description Estadístico de Ljung–Box.
             */
            statistic: number;
            /**
             * Pvalue
             * @description p-value.
             */
            pvalue: number;
        };
        /**
         * LoadRequest
         * @description Símbolos y rango de fechas a cargar de un proveedor.
         */
        LoadRequest: {
            /**
             * Provider
             * @description Proveedor (p. ej. «yahoo»). Si se omite, el proveedor por defecto.
             */
            provider?: string | null;
            /**
             * Symbols
             * @description Símbolos a cargar (de 1 a 30, sin repetir), p. ej. ["KO", "PEP"].
             */
            symbols: string[];
            /**
             * Start
             * Format: date
             * @description Fecha de inicio (AAAA-MM-DD), inclusive.
             */
            start: string;
            /**
             * End
             * Format: date
             * @description Fecha de fin (AAAA-MM-DD), inclusive.
             */
            end: string;
            /**
             * Refresh
             * @description True para forzar una descarga nueva aunque haya datos en caché. Una descarga nueva puede traer precios distintos (otro snapshot_id): los análisis anteriores siguen reproduciéndose con su instantánea.
             * @default false
             */
            refresh?: boolean;
        };
        /**
         * LoadResponse
         * @description Series cargadas (con su snapshot_id), errores por símbolo y avisos.
         */
        LoadResponse: {
            /**
             * Disclaimer
             * @description Aviso educativo obligatorio.
             * @default Herramienta educativa. No constituye asesoría de inversión. Resultados históricos y simulados no garantizan resultados futuros.
             */
            disclaimer?: string;
            /**
             * Synthetic
             * @description True si algún dato usado es SINTÉTICO.
             * @default false
             */
            synthetic?: boolean;
            /**
             * Series
             * @description Series cargadas (en el orden pedido), con su snapshot_id.
             */
            series: components["schemas"]["SeriesMetaOut"][];
            /**
             * Errors
             * @description Símbolos que fallaron, cada uno con su error.
             */
            errors?: components["schemas"]["SymbolErrorOut"][];
            /**
             * Cached
             * @description Símbolos servidos desde la caché local, sin descargar.
             */
            cached?: string[];
            /**
             * Notices
             * @description Avisos en español: índices o futuros no ejecutables (con el proxy SUGERIDO, que nunca se aplica en silencio), datos SINTÉTICOS, cripto spot…
             */
            notices?: string[];
        };
        /**
         * Metrics
         * @description Métricas del segmento (cada una con su ayuda en metric_help).
         */
        Metrics: {
            /**
             * Initial Capital
             * @description Capital asignado al par al inicio del segmento.
             */
            initial_capital: number;
            /**
             * Final Equity
             * @description Capital al último cierre del segmento, incluido el resultado no realizado.
             */
            final_equity: number;
            /**
             * Net Pnl
             * @description Ganancia o pérdida total después de todos los costes (realizada + no realizada).
             */
            net_pnl: number;
            /**
             * Gross Pnl
             * @description Ganancia o pérdida por movimiento de precios, antes de costes.
             */
            gross_pnl: number;
            /**
             * Total Return
             * @description Variación total del capital en el segmento: capital final / capital inicial − 1.
             */
            total_return: number;
            /**
             * Annualized Return
             * @description Retorno total expresado como tasa anual compuesta equivalente.
             */
            annualized_return: number | null;
            /**
             * Max Drawdown
             * @description Mayor caída del capital desde un máximo previo, en fracción del máximo.
             */
            max_drawdown: number;
            /**
             * Max Drawdown Duration
             * @description Observaciones desde el máximo previo hasta recuperarlo (o hasta el final si no se recupera).
             */
            max_drawdown_duration: number;
            /**
             * Max Drawdown Start
             * @description Fecha del máximo previo a la peor caída.
             */
            max_drawdown_start?: string | null;
            /**
             * Max Drawdown End
             * @description Fecha en que se recuperó el máximo, o el último cierre si no se recuperó.
             */
            max_drawdown_end?: string | null;
            /**
             * Max Drawdown Recovered
             * @description Indica si el capital volvió a su máximo previo dentro del segmento.
             */
            max_drawdown_recovered?: boolean | null;
            /**
             * Sharpe
             * @description Rendimiento medio diario neto dividido por su volatilidad, anualizado (tasa libre de riesgo 0).
             */
            sharpe: number | null;
            /**
             * Sharpe Convention
             * @description Convención usada en el Sharpe: tasa libre de riesgo y periodos por año.
             */
            sharpe_convention: string;
            /**
             * Periods Per Year
             * @description Observaciones por año para anualizar: 252 (acciones, ETF, mixtos) o 365 (solo cripto).
             */
            periods_per_year: number;
            /**
             * N Observations
             * @description Número de cierres diarios simulados en el segmento.
             */
            n_observations: number;
            /**
             * N Trades
             * @description Operaciones cerradas en el segmento (no incluye la que quede abierta al final).
             */
            n_trades: number;
            /**
             * N Open At End
             * @description Operaciones que siguen abiertas al último cierre; su resultado es no realizado.
             */
            n_open_at_end: number;
            /**
             * Win Rate
             * @description Fracción de operaciones cerradas con PnL neto positivo.
             */
            win_rate: number | null;
            /**
             * Avg Win
             * @description PnL neto medio de las operaciones cerradas con resultado positivo.
             */
            avg_win: number | null;
            /**
             * Avg Loss
             * @description PnL neto medio de las operaciones cerradas con resultado negativo (valor negativo).
             */
            avg_loss: number | null;
            /**
             * Profit Factor
             * @description Suma de ganancias / suma de pérdidas de las operaciones cerradas; no definido si no hubo pérdidas.
             */
            profit_factor: number | null;
            /**
             * Avg Holding Bars
             * @description Duración media de las operaciones cerradas, en observaciones.
             */
            avg_holding_bars: number | null;
            /**
             * Turnover
             * @description Nocional total operado (todas las piernas y ajustes) dividido por el capital inicial.
             */
            turnover: number;
            /**
             * Turnover Annual
             * @description Rotación expresada por año.
             */
            turnover_annual: number | null;
            /**
             * Avg Gross Exposure
             * @description Exposición bruta media diaria (suma de ambas piernas) / capital inicial, incluidos días sin posición.
             */
            avg_gross_exposure: number;
            /**
             * Max Leverage Used
             * @description Mayor apalancamiento observado al cierre: exposición bruta / capital.
             */
            max_leverage_used: number;
            /**
             * Total Costs
             * @description Suma de comisiones, slippage, préstamo de cortos y financiación.
             */
            total_costs: number;
            /**
             * Costs By Type
             * @description Costes desglosados: comisión, slippage, préstamo de cortos y financiación.
             */
            costs_by_type: {
                [key: string]: number;
            };
            /**
             * Costs Pct Of Gross
             * @description Costes totales como fracción del PnL bruto; no aplica si el PnL bruto es ≤ 0.
             */
            costs_pct_of_gross: number | null;
            /**
             * Realized Pnl
             * @description PnL neto de las operaciones ya cerradas.
             */
            realized_pnl: number;
            /**
             * Unrealized Pnl
             * @description PnL neto (marcado a mercado, menos costes ya pagados) de la operación abierta al final.
             */
            unrealized_pnl: number;
            /**
             * Warnings
             * @description Avisos sobre la fiabilidad de las métricas (p. ej. pocas operaciones).
             * @default []
             */
            warnings?: string[];
        };
        /**
         * NormalizedOut
         * @description Precios normalizados (base 100) sobre las fechas comunes.
         */
        NormalizedOut: {
            /**
             * Dates
             * @description Fechas comunes a todas las series (intersección).
             */
            dates: string[];
            /**
             * Series
             * @description Precios en base 100 desde la primera fecha común, por serie.
             */
            series: {
                [key: string]: (number | null)[];
            };
        };
        /**
         * NotEvaluatedPair
         * @description Par no evaluado: su periodo está reservado por la prueba pendiente de un estudio.
         */
        NotEvaluatedPair: {
            /**
             * A
             * @description Símbolo de la serie A
             */
            a: string;
            /**
             * B
             * @description Símbolo de la serie B
             */
            b: string;
            /**
             * Pair Key
             * @description Identidad del par
             */
            pair_key: string;
            /**
             * Code
             * @description Motivo (PERIODO_DE_PRUEBA_RESERVADO)
             */
            code: string;
            /**
             * Message
             * @description Motivo, estudio, fechas y cómo seguir
             */
            message: string;
            /**
             * Study Id
             * @description Estudio que reserva la prueba
             */
            study_id?: string | null;
            /**
             * Note
             * @description Nota adicional (p. ej. reservado durante el cálculo)
             */
            note?: string | null;
        };
        /**
         * OUForecast
         * @description Pronóstico del OU a un horizonte, con su intervalo predictivo.
         */
        OUForecast: {
            /**
             * Horizon
             * @description Horizonte h (días de negociación).
             */
            horizon: number;
            /**
             * Mean
             * @description E[X_{t+h} | X_t].
             */
            mean: number;
            /**
             * Std
             * @description Desviación estándar condicional.
             */
            std: number;
            /**
             * Lower
             * @description Límite inferior del intervalo predictivo.
             */
            lower: number;
            /**
             * Upper
             * @description Límite superior del intervalo predictivo.
             */
            upper: number;
            /**
             * Level
             * @description Nivel de confianza del intervalo.
             */
            level: number;
        };
        /**
         * OUInvalidOut
         * @description Ajuste OU NO válido: sin λ, μ, σ, σ_eq, vida media ni bandas (sección 17).
         */
        OUInvalidOut: {
            /**
             * Nobs
             * @description Transiciones usadas en el AR(1) de formación
             */
            nobs: number;
            /**
             * Dt
             * @description Δt en observaciones
             */
            dt: number;
            /**
             * Time Unit
             * @description Unidad de tiempo
             */
            time_unit: string;
            /**
             * A
             * @description Constante del AR(1) X_{t+1} = a + b·X_t + ε
             */
            a?: number | null;
            /**
             * B
             * @description Coeficiente del AR(1)
             */
            b?: number | null;
            /**
             * A Se
             * @description Error estándar de a
             */
            a_se?: number | null;
            /**
             * B Se
             * @description Error estándar de b
             */
            b_se?: number | null;
            /**
             * S2
             * @description Varianza residual del AR(1)
             */
            s2?: number | null;
            /**
             * Message
             * @description Interpretación en español
             */
            message: string;
            /**
             * Warnings
             * @description Avisos del ajuste
             */
            warnings?: string[];
            /**
             * Df Stat
             * @description Estadístico de Dickey–Fuller aumentado
             */
            df_stat?: number | null;
            /**
             * Df Crit
             * @description Valor crítico de MacKinnon al nivel df_alpha
             */
            df_crit?: number | null;
            /**
             * Df Pvalue
             * @description p-value de MacKinnon
             */
            df_pvalue?: number | null;
            /**
             * Df Lags
             * @description Rezagos de las diferencias (AIC)
             */
            df_lags?: number | null;
            /**
             * Df Alpha
             * @description Nivel de la prueba de raíz unitaria
             */
            df_alpha: number;
            /**
             * Df Estimated Residual
             * @description True: valores críticos de residuo estimado (como Engle–Granger)
             */
            df_estimated_residual: boolean;
            /**
             * Near Unit Root
             * @description 0 < b < 1 pero b no se distingue de 1
             */
            near_unit_root: boolean;
            /**
             * @description Motivo por el que no es un OU válido (enum property replaced by openapi-typescript)
             * @enum {string}
             */
            status: "b_no_positivo" | "datos_insuficientes" | "no_estacionario";
            /**
             * Valid
             * @description Siempre false: sin λ, μ, σ, σ_eq, vida media ni bandas.
             * @default false
             * @constant
             */
            valid?: false;
        };
        /**
         * OUStability
         * @description Estabilidad de los parámetros del OU por ventanas.
         */
        OUStability: {
            /**
             * Window
             * @description Tamaño de ventana (observaciones).
             */
            window: number;
            /**
             * Step
             * @description Paso entre ventanas.
             */
            step: number;
            /**
             * Windows
             * @description Parámetros por ventana.
             */
            windows: components["schemas"]["OUWindow"][];
            /**
             * N Invalid
             * @description Ventanas sin parámetros (b fuera de (0, 1) o datos insuficientes).
             */
            n_invalid: number;
            /**
             * Cv Lambda
             * @description Coeficiente de variación de λ entre ventanas.
             */
            cv_lambda: number | null;
            /**
             * Message
             * @description Interpretación en español.
             */
            message: string;
            /**
             * Unit Root Alpha
             * @description Nivel de la prueba ADF por ventana.
             * @default 0.05
             */
            unit_root_alpha?: number;
            /**
             * N Unit Root Tested
             * @description Ventanas en las que se pudo calcular la prueba ADF.
             * @default 0
             */
            n_unit_root_tested?: number;
            /**
             * N Unit Root Rejected
             * @description Ventanas en las que la prueba ADF rechaza la raíz unitaria.
             * @default 0
             */
            n_unit_root_rejected?: number;
        };
        /**
         * OUUnitsOut
         * @description Unidades de los parámetros del OU (Δt = 1 observación).
         */
        OUUnitsOut: {
            /**
             * Time Unit
             * @description Unidad de tiempo, p. ej. «día de negociación»
             */
            time_unit: string;
            /**
             * Lam
             * @description Unidad de λ (velocidad de reversión)
             */
            lam: string;
            /**
             * Half Life
             * @description Unidad de la vida media
             */
            half_life: string;
            /**
             * Sigma
             * @description Unidad de σ (volatilidad instantánea)
             */
            sigma: string;
            /**
             * Sigma Eq
             * @description Unidad de σ_eq (desviación estacionaria)
             */
            sigma_eq: string;
            /**
             * Mu
             * @description Unidad de μ (nivel del spread)
             */
            mu: string;
        };
        /**
         * OUValidOut
         * @description Ajuste OU válido: 0 < b < 1 y la prueba ADF rechaza la raíz unitaria (decisión O7).
         */
        OUValidOut: {
            /**
             * Nobs
             * @description Transiciones usadas en el AR(1) de formación
             */
            nobs: number;
            /**
             * Dt
             * @description Δt en observaciones
             */
            dt: number;
            /**
             * Time Unit
             * @description Unidad de tiempo
             */
            time_unit: string;
            /**
             * A
             * @description Constante del AR(1) X_{t+1} = a + b·X_t + ε
             */
            a?: number | null;
            /**
             * B
             * @description Coeficiente del AR(1)
             */
            b?: number | null;
            /**
             * A Se
             * @description Error estándar de a
             */
            a_se?: number | null;
            /**
             * B Se
             * @description Error estándar de b
             */
            b_se?: number | null;
            /**
             * S2
             * @description Varianza residual del AR(1)
             */
            s2?: number | null;
            /**
             * Message
             * @description Interpretación en español
             */
            message: string;
            /**
             * Warnings
             * @description Avisos del ajuste
             */
            warnings?: string[];
            /**
             * Df Stat
             * @description Estadístico de Dickey–Fuller aumentado
             */
            df_stat?: number | null;
            /**
             * Df Crit
             * @description Valor crítico de MacKinnon al nivel df_alpha
             */
            df_crit?: number | null;
            /**
             * Df Pvalue
             * @description p-value de MacKinnon
             */
            df_pvalue?: number | null;
            /**
             * Df Lags
             * @description Rezagos de las diferencias (AIC)
             */
            df_lags?: number | null;
            /**
             * Df Alpha
             * @description Nivel de la prueba de raíz unitaria
             */
            df_alpha: number;
            /**
             * Df Estimated Residual
             * @description True: valores críticos de residuo estimado (como Engle–Granger)
             */
            df_estimated_residual: boolean;
            /**
             * Near Unit Root
             * @description 0 < b < 1 pero b no se distingue de 1
             */
            near_unit_root: boolean;
            /**
             * @description Estado del ajuste (enum property replaced by openapi-typescript)
             * @enum {string}
             */
            status: "valido";
            /**
             * Valid
             * @description Siempre true: el ajuste OU es válido.
             * @default true
             * @constant
             */
            valid?: true;
            /**
             * Lam
             * @description λ: velocidad de reversión
             */
            lam: number;
            /**
             * Mu
             * @description μ: referencia estadística del modelo
             */
            mu: number;
            /**
             * Sigma
             * @description σ: volatilidad instantánea
             */
            sigma: number;
            /**
             * Sigma Eq
             * @description σ_eq = σ/√(2λ)
             */
            sigma_eq: number;
            /**
             * Half Life
             * @description Vida media = ln 2/λ
             */
            half_life: number;
            /**
             * Mu Se
             * @description Error estándar asintótico de μ
             */
            mu_se?: number | null;
            /** @description Unidades de cada parámetro */
            units: components["schemas"]["OUUnitsOut"];
        };
        /**
         * OUWindow
         * @description Parámetros del OU en una ventana.
         */
        OUWindow: {
            /**
             * Start
             * Format: date
             * @description Inicio de la ventana.
             */
            start: string;
            /**
             * End
             * Format: date
             * @description Fin de la ventana.
             */
            end: string;
            /**
             * Nobs
             * @description Observaciones de la ventana.
             */
            nobs: number;
            /**
             * Estimable
             * @description True si 0 < b < 1 en la ventana (parámetros calculables).
             */
            estimable: boolean;
            /**
             * B
             * @description Coeficiente AR(1) b.
             */
            b?: number | null;
            /**
             * Lam
             * @description λ de la ventana.
             */
            lam?: number | null;
            /**
             * Mu
             * @description μ de la ventana.
             */
            mu?: number | null;
            /**
             * Sigma
             * @description σ de la ventana.
             */
            sigma?: number | null;
            /**
             * Sigma Eq
             * @description σ_eq de la ventana.
             */
            sigma_eq?: number | null;
            /**
             * Half Life
             * @description Vida media de la ventana.
             */
            half_life?: number | null;
            /**
             * Unit Root Rejected
             * @description True si la prueba ADF rechaza la raíz unitaria (informativa).
             */
            unit_root_rejected?: boolean | null;
            /**
             * Df Stat
             * @description Estadístico ADF de la ventana.
             */
            df_stat?: number | null;
            /**
             * Df Pvalue
             * @description p-value ADF de la ventana.
             */
            df_pvalue?: number | null;
            /**
             * Df Lags
             * @description Rezagos de la prueba ADF.
             */
            df_lags?: number | null;
        };
        /**
         * PairAnalysisOut
         * @description Análisis completo de un par: estado, causas, pruebas, spread y OU.
         */
        PairAnalysisOut: {
            /**
             * Symbol A
             * @description Símbolo de la serie A analizada
             */
            symbol_a: string;
            /**
             * Symbol B
             * @description Símbolo de la serie B analizada
             */
            symbol_b: string;
            /**
             * Exec Symbol A
             * @description Instrumento ejecutable de A (proxy); null = se opera la propia serie
             */
            exec_symbol_a?: string | null;
            /**
             * Exec Symbol B
             * @description Instrumento ejecutable de B (proxy); null = se opera la propia serie
             */
            exec_symbol_b?: string | null;
            /** @description Estado del par (uno de exactamente cinco) */
            status: components["schemas"]["PairStatus"];
            /**
             * Status Label
             * @description Etiqueta del estado en español, con su símbolo
             */
            status_label: string;
            /**
             * Causes
             * @description Todas las causas del estado, por precedencia
             */
            causes: components["schemas"]["Cause"][];
            /**
             * Discard Reasons
             * @description Panel «¿Por qué se descartó este par?»
             */
            discard_reasons: components["schemas"]["Cause"][];
            /**
             * Strategy Allowed
             * @description True si se puede simular la estrategia
             */
            strategy_allowed: boolean;
            /**
             * Illustrative Only
             * @description True si el resultado es solo ilustrativo
             */
            illustrative_only: boolean;
            /**
             * Illustrative Banner
             * @description Banner «solo ilustrativo»
             */
            illustrative_banner?: string | null;
            /**
             * Illustrative Reasons
             * @description Motivos del banner
             */
            illustrative_reasons: string[];
            /** @description Informe de validación de datos */
            validation: components["schemas"]["ValidationReportOut"];
            /** @description Calendario efectivo */
            calendar?: components["schemas"]["CalendarType"] | null;
            /**
             * Time Unit
             * @description Unidad de tiempo del OU
             */
            time_unit?: string | null;
            /**
             * Periods Per Year
             * @description Periodos por año para anualizar
             */
            periods_per_year?: number | null;
            /** @description Fechas de corte congeladas 60/20/20 */
            split?: components["schemas"]["SampleSplit"] | null;
            /**
             * Integration
             * @description ADF/KPSS por símbolo (niveles y diferencias)
             */
            integration?: {
                [key: string]: components["schemas"]["IntegrationResult"];
            };
            /**
             * Eg
             * @description Engle–Granger por dirección
             */
            eg?: components["schemas"]["EGResult"][];
            /**
             * Eg P Adjusted
             * @description p-values ajustados (FDR) por dirección
             */
            eg_p_adjusted?: {
                [key: string]: number | null;
            };
            /** @description Decisión de Engle–Granger */
            eg_decision?: components["schemas"]["EGDecision"] | null;
            /** @description Dirección elegida */
            chosen_direction?: components["schemas"]["Direction"] | null;
            /**
             * Direction Was Auto
             * @description True si la dirección fue la de menor p-value
             */
            direction_was_auto: boolean;
            /**
             * Dependent Symbol
             * @description Variable dependiente del spread
             */
            dependent_symbol?: string | null;
            /** @description Estabilidad por ventanas */
            stability?: components["schemas"]["EGStability"] | null;
            /** @description α, β por MCO (solo formación) */
            hedge?: components["schemas"]["HedgeFit"] | null;
            /**
             * Ou
             * @description Ajuste OU (formación)
             */
            ou?: (components["schemas"]["OUValidOut"] | components["schemas"]["OUInvalidOut"]) | null;
            /**
             * Forecasts
             * @description Pronósticos a 1, 5 y 20 desde el fin de formación
             */
            forecasts?: components["schemas"]["OUForecast"][];
            /** @description Diagnóstico de residuos */
            residuals?: components["schemas"]["ResidualDiagnostics"] | null;
            /** @description Estabilidad de λ, μ, σ */
            ou_stability?: components["schemas"]["OUStability"] | null;
            /**
             * Correlation Train
             * @description Pearson de log-rendimientos en formación (solo exploratorio)
             */
            correlation_train?: number | null;
            /**
             * Warnings
             * @description Avisos del análisis
             */
            warnings?: string[];
            /** @description Precios analizados, alineados */
            prices?: components["schemas"]["PricesOut"] | null;
            /** @description Precios de los instrumentos ejecutables (si hay proxy) */
            exec_prices?: components["schemas"]["PricesOut"] | null;
            /** @description Spread con α, β fijos de formación */
            spread?: components["schemas"]["SeriesOut"] | null;
            /**
             * Spread Units
             * @description Unidades del spread
             */
            spread_units?: string | null;
            /** @description z con μ y σ_eq fijos de formación; null si el OU no es válido */
            zscore?: components["schemas"]["SeriesOut"] | null;
            /** @description Bandas del OU; null si no es válido */
            bands?: components["schemas"]["BandsOut"] | null;
            /**
             * Chart End
             * @description Última fecha de las series para gráficos
             */
            chart_end?: string | null;
            /**
             * Chart Note
             * @description Por qué las series terminan en chart_end
             */
            chart_note?: string | null;
        };
        /**
         * PairSpec
         * @description Par analizado y sus instrumentos ejecutables (proxies) opcionales.
         */
        PairSpec: {
            /** @description Serie A del par. */
            a: components["schemas"]["SeriesRef"];
            /** @description Serie B del par. */
            b: components["schemas"]["SeriesRef"];
            /** @description Instrumento ejecutable (proxy) de la pierna A, para índices y futuros (p. ej. SPY para ^GSPC). Debe elegirse explícitamente: el laboratorio nunca sustituye un índice por su proxy en silencio; sin él, la simulación queda bloqueada (PROXY_REQUERIDO). */
            exec_a?: components["schemas"]["SeriesRef"] | null;
            /** @description Instrumento ejecutable (proxy) de la pierna B (ver exec_a). */
            exec_b?: components["schemas"]["SeriesRef"] | null;
        };
        /**
         * PairSpecIn
         * @description Par analizado y sus instrumentos ejecutables (proxies) opcionales.
         */
        PairSpecIn: {
            /** @description Serie A del par. */
            a: components["schemas"]["SeriesRefIn"];
            /** @description Serie B del par. */
            b: components["schemas"]["SeriesRefIn"];
            /** @description Instrumento ejecutable (proxy) de la pierna A, para índices y futuros (p. ej. SPY para ^GSPC). Debe elegirse explícitamente: el laboratorio nunca sustituye un índice por su proxy en silencio; sin él, la simulación queda bloqueada (PROXY_REQUERIDO). */
            exec_a?: components["schemas"]["SeriesRefIn"] | null;
            /** @description Instrumento ejecutable (proxy) de la pierna B (ver exec_a). */
            exec_b?: components["schemas"]["SeriesRefIn"] | null;
        };
        /**
         * PairStatus
         * @description Estado del par: «evidencia» (✅ evidencia de cointegración en la ventana evaluada), «evidencia_insuficiente», «supuestos_dudosos», «inestable» (⚠️) o «datos_insuficientes» (⛔).
         * @enum {string}
         */
        PairStatus: "evidencia" | "evidencia_insuficiente" | "supuestos_dudosos" | "inestable" | "datos_insuficientes";
        /**
         * PriceType
         * @description Tipo de precio.
         * @enum {string}
         */
        PriceType: "cierre_ajustado" | "cierre" | "sintetico";
        /**
         * PricesOut
         * @description Precios alineados de las dos piernas (formato columnar, mismas fechas).
         */
        PricesOut: {
            /**
             * Symbol A
             * @description Símbolo de la pierna A
             */
            symbol_a: string;
            /**
             * Symbol B
             * @description Símbolo de la pierna B
             */
            symbol_b: string;
            /**
             * Dates
             * @description Fechas ISO (AAAA-MM-DD)
             */
            dates: string[];
            /**
             * A
             * @description Precios de A
             */
            a: (number | null)[];
            /**
             * B
             * @description Precios de B
             */
            b: (number | null)[];
        };
        /**
         * ProviderOut
         * @description Proveedor de datos habilitado (sin claves ni variables de entorno).
         */
        ProviderOut: {
            /**
             * Name
             * @description Nombre del proveedor (se usa en las peticiones).
             */
            name: string;
            /**
             * Label
             * @description Nombre para mostrar.
             */
            label: string;
            /**
             * Description
             * @description Descripción en español.
             */
            description: string;
            /**
             * Kind
             * @description «en_linea»: descarga datos de un servicio externo; «archivo»: CSV cargado por el usuario; «sintetico»: datos generados con semilla (nunca históricos).
             * @enum {string}
             */
            kind: "en_linea" | "archivo" | "sintetico";
            /**
             * Is Default
             * @description True si es el proveedor por defecto.
             */
            is_default: boolean;
            /**
             * Synthetic
             * @description True si el proveedor genera datos SINTÉTICOS.
             */
            synthetic: boolean;
            /**
             * Notices
             * @description Avisos para mostrar junto al proveedor (en español).
             */
            notices?: string[];
        };
        /**
         * ProxySuggestionOut
         * @description Proxy ejecutable sugerido para un índice o futuro (nunca se sustituye en silencio).
         */
        ProxySuggestionOut: {
            /**
             * Reference
             * @description Símbolo de la referencia no ejecutable (p. ej. «^GSPC»).
             */
            reference: string;
            /**
             * Name
             * @description Nombre de la referencia.
             */
            name: string;
            /**
             * Proxy
             * @description Instrumento ejecutable sugerido (p. ej. «SPY»).
             */
            proxy: string;
            /**
             * Note
             * @description Explicación del riesgo de base entre la referencia y el proxy.
             */
            note: string;
        };
        /**
         * RankingResult
         * @description Resultado del ranking de un universo (A.5): pares clasificados por puntaje (nunca por
         *     PnL), descartados con sus causas y no evaluados, con la familia de la corrección por
         *     pruebas múltiples de TODO el universo (m = 2 × pares en la familia) y la configuración
         *     reproducible con su hash. Las filas no llevan series diarias ni metadatos de las series: su
         *     configuración se reconstruye con «config_parts» y «config».
         */
        RankingResult: {
            /**
             * @description Tipo de resultado. Siempre «ranking»: distingue este resultado en JobOut.result (decisión H12). (enum property replaced by openapi-typescript)
             * @enum {string}
             */
            kind: "ranking";
            /**
             * Disclaimer
             * @description Aviso educativo obligatorio.
             * @default Herramienta educativa. No constituye asesoría de inversión. Resultados históricos y simulados no garantizan resultados futuros.
             */
            disclaimer?: string;
            /**
             * Synthetic
             * @description True si algún dato usado es SINTÉTICO.
             * @default false
             */
            synthetic?: boolean;
            /** @description Configuración reproducible con su hash */
            config: components["schemas"]["UniverseRankConfig"];
            /** @description Pesos del cálculo */
            weights: components["schemas"]["ScoreWeights"];
            /** @description División común del universo */
            split: components["schemas"]["UniverseSplit"];
            /**
             * N Pairs
             * @description Pares del universo pedido (n·(n−1)/2)
             */
            n_pairs: number;
            /** @description Familia de la corrección por pruebas múltiples */
            family: components["schemas"]["FamilyBlock"];
            /**
             * Family Tests
             * @description Pruebas de la familia en orden canónico
             */
            family_tests: components["schemas"]["FamilyTest"][];
            /**
             * Rows
             * @description Pares clasificados, ordenados por puntaje
             */
            rows: components["schemas"]["RankingRow"][];
            /**
             * Discarded
             * @description Pares descartados en orden canónico
             */
            discarded: components["schemas"]["DiscardedRow"][];
            /**
             * Not Evaluated
             * @description Pares no evaluados
             */
            not_evaluated: components["schemas"]["NotEvaluatedPair"][];
            /**
             * Series Not Loaded
             * @description Series que no se cargaron
             */
            series_not_loaded: components["schemas"]["SeriesNotLoaded"][];
            /**
             * Notes
             * @description Notas de la cabecera, en español
             */
            notes: string[];
        };
        /**
         * RankingRow
         * @description Par clasificado (✅ con la familia del universo y con permiso para operar).
         */
        RankingRow: {
            /**
             * Rank
             * @description Puesto (1 = mayor puntaje)
             */
            rank: number;
            /**
             * A
             * @description Símbolo de la serie A
             */
            a: string;
            /**
             * B
             * @description Símbolo de la serie B
             */
            b: string;
            /**
             * Pair Key
             * @description Identidad del par
             */
            pair_key: string;
            /**
             * Dependent
             * @description Serie dependiente (dirección elegida)
             */
            dependent: string;
            /**
             * Independent
             * @description Serie independiente
             */
            independent: string;
            /** @description Dirección elegida (menor p sin ajustar) */
            direction: components["schemas"]["Direction"];
            /** @description Estado del par (siempre ✅ en esta tabla) */
            status: components["schemas"]["PairStatus"];
            /**
             * Status Label
             * @description Estado en español
             */
            status_label: string;
            /**
             * In Family
             * @description Siempre True: la fila está en la familia
             * @default true
             */
            in_family?: boolean;
            /**
             * Score
             * @description Puntaje compuesto Σ wᵢ·sᵢ
             */
            score: number;
            /**
             * Components
             * @description Componentes s₁…s₆ con su desglose
             */
            components: {
                [key: string]: components["schemas"]["ScoreComponent"];
            };
            /**
             * P Raw
             * @description p original de la dirección elegida
             */
            p_raw: number | null;
            /**
             * P Adj Universe
             * @description p ajustado con la familia del universo
             */
            p_adj_universe: number | null;
            /**
             * P Adj Pair
             * @description p ajustado del par aislado (m = 2)
             */
            p_adj_pair: number | null;
            /**
             * Beta
             * @description β de formación (hedge ratio)
             */
            beta: number | null;
            /**
             * Half Life
             * @description Vida media del OU (en la unidad del par)
             */
            half_life: number | null;
            /**
             * Time Unit
             * @description Unidad de la vida media
             */
            time_unit: string | null;
            /**
             * Sigma Eq
             * @description σ de equilibrio del OU (unidades del spread)
             */
            sigma_eq: number | null;
            /**
             * Cost Ratio
             * @description Coste ida y vuelta / ((z_entrada − z_salida)·σ_eq)
             */
            cost_ratio: number | null;
            /** @description Validación simulada (null si no se pudo simular) */
            validation: components["schemas"]["ValidationSummary"] | null;
            /**
             * Error de la validación
             * @description Por qué no se pudo simular
             */
            validation_error?: string | null;
            /**
             * Illustrative Only
             * @description True si el resultado es solo ilustrativo
             */
            illustrative_only: boolean;
            /**
             * Illustrative Reasons
             * @description Motivos del «solo ilustrativo»
             */
            illustrative_reasons: string[];
            /**
             * Discard Reasons
             * @description Razones del panel de descarte
             */
            discard_reasons: components["schemas"]["Cause"][];
            /** @description Columna «Prueba» (solo estudios) */
            test_column?: components["schemas"]["TestColumn"] | null;
            /**
             * Synthetic
             * @description True si el par usa datos SINTÉTICOS
             */
            synthetic: boolean;
            /** @description Partes propias del RunConfig de la fila */
            config_parts: components["schemas"]["RowConfigParts"];
        };
        /**
         * RebalanceSummary
         * @description Resumen de los rebalanceos con β recalibrado (sección C.3, H24). Solo desglosa: sus
         *     costes ya están dentro de ``Trade.commission``/``slippage`` y de los costes diarios.
         */
        RebalanceSummary: {
            /**
             * N Rebalances
             * @description Rebalanceos de β ejecutados
             */
            n_rebalances: number;
            /**
             * Rebalance Commission
             * @description Comisión pagada en los rebalanceos
             */
            rebalance_commission: number;
            /**
             * Rebalance Slippage
             * @description Slippage pagado en los rebalanceos
             */
            rebalance_slippage: number;
            /**
             * Rebalance Costs
             * @description Comisión + slippage de los rebalanceos
             */
            rebalance_costs: number;
            /**
             * By Trade
             * @description Desglose por operación
             */
            by_trade: components["schemas"]["TradeRebalance"][];
            /**
             * Segments
             * @description Tabla de tramos (sección C.2)
             */
            segments: components["schemas"]["RecalibrationSegment"][];
        };
        /**
         * RecalibrationSegment
         * @description Una fila de la tabla de tramos de la recalibración de β (sección C.2, H32).
         *
         *     La construye quien calcula la recalibración (``model/recalibration.py``); el motor no la
         *     usa para decidir, solo la copia a ``RebalanceSummary.segments``. μ, σ_eq, λ y la vida
         *     media solo se rellenan si el tramo es válido (§17).
         */
        RecalibrationSegment: {
            /**
             * K
             * @description Número del tramo (0 = estimado en el último día de formación)
             */
            k: number;
            /**
             * Estimation Start
             * Format: date
             * @description Primera fecha de la ventana de estimación
             */
            estimation_start: string;
            /**
             * Estimation End
             * Format: date
             * @description Última fecha de la ventana de estimación (t_k)
             */
            estimation_end: string;
            /**
             * Applies From
             * @description Primera fecha en que se aplica (t_k + 1); null si no llega a aplicarse
             */
            applies_from?: string | null;
            /**
             * Alpha
             * @description α del tramo (MCO en la ventana)
             */
            alpha?: number | null;
            /**
             * Beta
             * @description β del tramo (MCO en la ventana)
             */
            beta?: number | null;
            /**
             * Valid
             * @description Tramo válido: 0 < b̂ < 1 con datos suficientes (H32)
             */
            valid: boolean;
            /**
             * Reason
             * @description Motivo si el tramo no es válido
             */
            reason?: string | null;
            /**
             * B Hat
             * @description b̂ del AR(1) del residuo del tramo
             */
            b_hat?: number | null;
            /**
             * Adf Pvalue
             * @description p del ADF del residuo del tramo (N = 2); se informa, no decide
             */
            adf_pvalue?: number | null;
            /**
             * Adf Rejects
             * @description True si el ADF del tramo rechaza la raíz unitaria (informativo)
             */
            adf_rejects?: boolean | null;
            /**
             * Mu
             * @description μ del OU del tramo (solo si es válido)
             */
            mu?: number | null;
            /**
             * Sigma Eq
             * @description σ_eq del OU del tramo (solo si es válido)
             */
            sigma_eq?: number | null;
            /**
             * Lam
             * @description λ del OU del tramo (solo si es válido)
             */
            lam?: number | null;
            /**
             * Half Life
             * @description Vida media del tramo (solo si es válido), en la unidad del par
             */
            half_life?: number | null;
            /**
             * Half Life Out Of Range
             * @description Vida media del tramo fuera de [1, 126]: se marca y no bloquea
             * @default false
             */
            half_life_out_of_range?: boolean;
        };
        /**
         * ReplayForm
         * @description Formulario multipart: run_config.json y formato de los CSV.
         */
        ReplayForm: {
            /**
             * File
             * Format: binary
             * @description run_config.json exportado por el laboratorio (con o sin prefijo SINTETICO_).
             */
            file: string;
            /**
             * Excel Es
             * @description CSV para Excel en español (separador «;», coma decimal, BOM).
             * @default false
             */
            excel_es?: boolean;
        };
        /**
         * ReplayJsonForm
         * @description Formulario multipart: run_config.json.
         */
        ReplayJsonForm: {
            /**
             * File
             * Format: binary
             * @description run_config.json exportado por el laboratorio (con o sin prefijo SINTETICO_).
             */
            file: string;
        };
        /**
         * ReplayOut
         * @description Reproducción de un run_config.json en JSON (para la interfaz).
         */
        ReplayOut: {
            /** @description Análisis del par reproducido. */
            analysis: components["schemas"]["AnalysisOut"];
            /** @description Backtest reproducido (con la prueba si la incluía). */
            backtest: components["schemas"]["BacktestOut"];
            /**
             * Test Included
             * @description True si el run_config.json incluía la prueba.
             */
            test_included: boolean;
            /**
             * Test Contaminated
             * @description Prueba contaminada según el registro persistente del estudio (null si no incluye la prueba).
             */
            test_contaminated?: boolean | null;
            /**
             * Test Contamination Note
             * @description Origen y motivo de la marca, según el registro del estudio.
             */
            test_contamination_note?: string | null;
        };
        /**
         * ReportRequest
         * @description Configuración del informe.
         */
        ReportRequest: {
            /** @description Configuración (include_test debe ser false). */
            config: components["schemas"]["RunConfigIn"];
        };
        /**
         * ReservedAfter
         * @description Par reservado durante el cálculo (paso 8, WP4b): cuenta en m, pero no se muestra.
         */
        ReservedAfter: {
            /**
             * A
             * @description Símbolo de la serie A
             */
            a: string;
            /**
             * B
             * @description Símbolo de la serie B
             */
            b: string;
            /**
             * Pair Key
             * @description Identidad del par
             */
            pair_key: string;
            /**
             * Study Id
             * @description Estudio que reservó la prueba
             */
            study_id: string;
        };
        /**
         * ReservedStudyOut
         * @description Estudio cuya prueba aún no ejecutada impone el corte de /correlations (G107 y G115).
         */
        ReservedStudyOut: {
            /**
             * Id
             * @description Identificador del estudio.
             */
            id: string;
            /**
             * Name
             * @description Nombre del estudio.
             */
            name: string;
            /**
             * Pair
             * @description Etiquetas de las dos series del par del estudio (como en ``symbols``).
             */
            pair: string[];
            /**
             * Test Start
             * Format: date
             * @description Primer día de su periodo de prueba reservado.
             */
            test_start: string;
            /**
             * Test End
             * Format: date
             * @description Último día de su periodo de prueba reservado.
             */
            test_end: string;
        };
        /**
         * ResidualDiagnostics
         * @description Diagnóstico de los residuos del AR(1) (ACF y Ljung–Box).
         */
        ResidualDiagnostics: {
            /**
             * Nlags
             * @description Rezagos de la ACF.
             */
            nlags: number;
            /**
             * Acf
             * @description Autocorrelación de los residuos AR(1), rezagos 1..nlags.
             */
            acf: number[];
            /**
             * Conf Band
             * @description Banda de confianza aproximada de la ACF (±).
             */
            conf_band: number;
            /**
             * Ljung Box
             * @description Pruebas de Ljung–Box.
             */
            ljung_box: components["schemas"]["LjungBoxResult"][];
            /**
             * Residual Mean
             * @description Media de los residuos.
             */
            residual_mean: number;
            /**
             * Residual Std
             * @description Desviación estándar de los residuos.
             */
            residual_std: number;
            /**
             * Autocorrelation Detected
             * @description True si Ljung–Box detecta autocorrelación.
             */
            autocorrelation_detected: boolean;
            /**
             * Message
             * @description Interpretación en español.
             */
            message: string;
        };
        /**
         * ReturnsOut
         * @description Log-rendimientos del par elegido (para el gráfico de dispersión).
         */
        ReturnsOut: {
            /**
             * Symbol A
             * @description Primera serie del par elegido.
             */
            symbol_a: string;
            /**
             * Symbol B
             * @description Segunda serie del par elegido.
             */
            symbol_b: string;
            /**
             * Dates
             * @description Fechas de los rendimientos (fechas comunes del par).
             */
            dates: string[];
            /**
             * A
             * @description Log-rendimientos de la primera serie.
             */
            a: (number | null)[];
            /**
             * B
             * @description Log-rendimientos de la segunda serie.
             */
            b: (number | null)[];
        };
        /**
         * RowConfigParts
         * @description Lo que cambia de un par a otro en su ``RunConfig`` (H36): el resto sale de la
         *     configuración del ranking (``row_run_config``).
         */
        RowConfigParts: {
            /** @description Series del par con instantánea y el rango del universo (y sus ejecutables) */
            pair: components["schemas"]["PairSpec"];
            /** @description División común COMPLETA del par (con la prueba común) */
            frozen_split: components["schemas"]["SampleSplit"];
            /** @description Procedencia de la selección (solo en las filas clasificadas) */
            selection_record?: components["schemas"]["SelectionRecord"] | null;
        };
        /**
         * RunConfig
         * @description Configuración completa y reproducible de una ejecución (``run_config.json``). El
         *     ``avance_config.json`` exportado por el avance por ventanas también vale tal cual: su clave
         *     informativa ``avance_por_ventanas`` se admite solo con 504, 126 y 126, y no se lee.
         */
        RunConfig: {
            /**
             * Schema Version
             * @description Versión del esquema de run_config.json.
             * @default 2
             */
            schema_version?: number;
            /** @description Par analizado y, si hace falta, sus instrumentos ejecutables. */
            pair: components["schemas"]["PairSpec"];
            /**
             * @description Parámetros del análisis estadístico (todo se estima solo con la formación).
             * @default {
             *       "spread_type": "log",
             *       "alpha_level": 0.05,
             *       "fdr_q": 0.05,
             *       "fdr_method": "bh",
             *       "maxlag": 12,
             *       "split": {
             *         "test": 0.2,
             *         "train": 0.6,
             *         "validation": 0.2
             *       },
             *       "min_train_obs": 500,
             *       "stability_window": 252,
             *       "stability_step": 63,
             *       "max_fail_frac": 0.4,
             *       "half_life_max": 126,
             *       "half_life_min": 1,
             *       "correlation_filter": false,
             *       "correlation_min": 0.5,
             *       "forecast_horizons": [
             *         1,
             *         5,
             *         20
             *       ],
             *       "forecast_level": 0.95
             *     }
             */
            analysis?: components["schemas"]["AnalysisConfig"];
            /**
             * @description Parámetros de la estrategia (umbrales en z, stops, capital, apalancamiento).
             * @default {
             *       "entry_z": 2,
             *       "exit_z": 0.5,
             *       "stop_z": 3.5,
             *       "stop_loss_pct": 0.05,
             *       "max_holding_mult": 3,
             *       "max_holding_min": 5,
             *       "cooldown_bars": 5,
             *       "rearm": true,
             *       "initial_capital": 10000,
             *       "gross_exposure_target": 1,
             *       "max_leverage": 2,
             *       "allow_short": true,
             *       "integer_units": false,
             *       "zscore_mode": "fijo",
             *       "rolling_window": 63
             *     }
             */
            strategy?: components["schemas"]["StrategyParams"];
            /**
             * @description Costes de transacción, préstamo de cortos y financiación.
             * @default {
             *       "commission_bps": 5,
             *       "slippage_bps_equity": 5,
             *       "slippage_bps_crypto": 10,
             *       "borrow_rate_annual": 0.03,
             *       "financing_rate_annual": 0.05,
             *       "day_count": 365
             *     }
             */
            costs?: components["schemas"]["CostParams"];
            /** @description Fechas de corte congeladas. Null = se calculan con «analysis.split» y la respuesta las devuelve fijadas. */
            frozen_split?: components["schemas"]["SampleSplit"] | null;
            /**
             * Seeds
             * @description Semillas usadas (datos SINTÉTICOS); la respuesta las completa.
             */
            seeds?: {
                [key: string]: number;
            };
            /**
             * Include Test
             * @description Incluir el segmento de prueba. En /pairs/analyze, /backtest y /export debe ser false: la prueba solo se ejecuta dentro de un estudio (/api/studies).
             * @default false
             */
            include_test?: boolean;
            /** @description HISTORICO o SINTETICO; lo fija el laboratorio según los datos usados. */
            data_origin?: components["schemas"]["DataOrigin"] | null;
            /**
             * Series
             * @description Metadatos de las series usadas (los rellena el laboratorio; no forman parte del hash).
             */
            series?: components["schemas"]["SeriesMeta"][];
            /**
             * Test History
             * @description Hashes de las configuraciones con las que ya se ejecutó la prueba (marca de prueba contaminada; no forman parte del hash).
             */
            test_history?: string[];
            /**
             * Code Version
             * @description Versión del código (hash de git); la rellena el laboratorio.
             */
            code_version?: string | null;
            /**
             * Config Hash
             * @description SHA-256 de la configuración canónica; lo recalcula el laboratorio.
             */
            config_hash?: string | null;
            /** @description Procedencia de los umbrales si se eligieron con la rejilla de la validación (par en el que se ajustaron, rejilla y celda). No forma parte del hash */
            threshold_tuning?: components["schemas"]["ThresholdTuningRecord"] | null;
            /** @description Procedencia del par si se eligió en un ranking (hash del ranking, pares evaluados y posición): su validación es optimista. No forma parte del hash */
            selection_record?: components["schemas"]["SelectionRecord"] | null;
        };
        /**
         * RunConfigIn
         * @description Configuración completa y reproducible de una ejecución (``run_config.json``). El
         *     ``avance_config.json`` exportado por el avance por ventanas también vale tal cual: su clave
         *     informativa ``avance_por_ventanas`` se admite solo con 504, 126 y 126, y no se lee.
         * @example {
         *       "pair": {
         *         "a": {
         *           "end": "2021-12-31",
         *           "provider": "yahoo",
         *           "start": "2016-01-04",
         *           "symbol": "KO"
         *         },
         *         "b": {
         *           "end": "2021-12-31",
         *           "provider": "yahoo",
         *           "start": "2016-01-04",
         *           "symbol": "PEP"
         *         }
         *       },
         *       "strategy": {
         *         "entry_z": 2,
         *         "exit_z": 0.5,
         *         "stop_z": 3.5
         *       }
         *     }
         */
        RunConfigIn: {
            /**
             * Schema Version
             * @description Versión del esquema de run_config.json.
             * @default 2
             */
            schema_version?: number;
            /** @description Par analizado y, si hace falta, sus instrumentos ejecutables. */
            pair: components["schemas"]["PairSpecIn"];
            /**
             * @description Parámetros del análisis estadístico (todo se estima solo con la formación).
             * @default {
             *       "spread_type": "log",
             *       "alpha_level": 0.05,
             *       "fdr_q": 0.05,
             *       "fdr_method": "bh",
             *       "maxlag": 12,
             *       "split": {
             *         "test": 0.2,
             *         "train": 0.6,
             *         "validation": 0.2
             *       },
             *       "min_train_obs": 500,
             *       "stability_window": 252,
             *       "stability_step": 63,
             *       "max_fail_frac": 0.4,
             *       "half_life_max": 126,
             *       "half_life_min": 1,
             *       "correlation_filter": false,
             *       "correlation_min": 0.5,
             *       "forecast_horizons": [
             *         1,
             *         5,
             *         20
             *       ],
             *       "forecast_level": 0.95
             *     }
             */
            analysis?: components["schemas"]["AnalysisConfigIn"];
            /**
             * @description Parámetros de la estrategia (umbrales en z, stops, capital, apalancamiento).
             * @default {
             *       "entry_z": 2,
             *       "exit_z": 0.5,
             *       "stop_z": 3.5,
             *       "stop_loss_pct": 0.05,
             *       "max_holding_mult": 3,
             *       "max_holding_min": 5,
             *       "cooldown_bars": 5,
             *       "rearm": true,
             *       "initial_capital": 10000,
             *       "gross_exposure_target": 1,
             *       "max_leverage": 2,
             *       "allow_short": true,
             *       "integer_units": false,
             *       "zscore_mode": "fijo",
             *       "rolling_window": 63
             *     }
             */
            strategy?: components["schemas"]["StrategyParamsIn"];
            /**
             * @description Costes de transacción, préstamo de cortos y financiación.
             * @default {
             *       "commission_bps": 5,
             *       "slippage_bps_equity": 5,
             *       "slippage_bps_crypto": 10,
             *       "borrow_rate_annual": 0.03,
             *       "financing_rate_annual": 0.05,
             *       "day_count": 365
             *     }
             */
            costs?: components["schemas"]["CostParamsIn"];
            /** @description Fechas de corte congeladas. Null = se calculan con «analysis.split» y la respuesta las devuelve fijadas. */
            frozen_split?: components["schemas"]["SampleSplitIn"] | null;
            /**
             * Seeds
             * @description Semillas usadas (datos SINTÉTICOS); la respuesta las completa.
             */
            seeds?: {
                [key: string]: number;
            };
            /**
             * Include Test
             * @description Incluir el segmento de prueba. En /pairs/analyze, /backtest y /export debe ser false: la prueba solo se ejecuta dentro de un estudio (/api/studies).
             * @default false
             */
            include_test?: boolean;
            /** @description HISTORICO o SINTETICO; lo fija el laboratorio según los datos usados. */
            data_origin?: components["schemas"]["DataOrigin"] | null;
            /**
             * Series
             * @description Metadatos de las series usadas (los rellena el laboratorio; no forman parte del hash).
             */
            series?: components["schemas"]["SeriesMeta"][];
            /**
             * Test History
             * @description Hashes de las configuraciones con las que ya se ejecutó la prueba (marca de prueba contaminada; no forman parte del hash).
             */
            test_history?: string[];
            /**
             * Code Version
             * @description Versión del código (hash de git); la rellena el laboratorio.
             */
            code_version?: string | null;
            /**
             * Config Hash
             * @description SHA-256 de la configuración canónica; lo recalcula el laboratorio.
             */
            config_hash?: string | null;
            /** @description Procedencia de los umbrales si se eligieron con la rejilla de la validación (par en el que se ajustaron, rejilla y celda). No forma parte del hash */
            threshold_tuning?: components["schemas"]["ThresholdTuningRecordIn"] | null;
            /** @description Procedencia del par si se eligió en un ranking (hash del ranking, pares evaluados y posición): su validación es optimista. No forma parte del hash */
            selection_record?: components["schemas"]["SelectionRecordIn"] | null;
        };
        /**
         * SampleSplit
         * @description Fechas de corte congeladas de formación, validación y prueba.
         */
        SampleSplit: {
            /**
             * Train Start
             * Format: date
             * @description Inicio de la formación.
             */
            train_start: string;
            /**
             * Train End
             * Format: date
             * @description Fin de la formación.
             */
            train_end: string;
            /**
             * Validation Start
             * @description Inicio de la validación.
             */
            validation_start: string | null;
            /**
             * Validation End
             * @description Fin de la validación.
             */
            validation_end: string | null;
            /**
             * Test Start
             * @description Inicio de la prueba.
             */
            test_start: string | null;
            /**
             * Test End
             * @description Fin de la prueba.
             */
            test_end: string | null;
            /**
             * N Train
             * @description Observaciones de formación.
             */
            n_train: number;
            /**
             * N Validation
             * @description Observaciones de validación.
             */
            n_validation: number;
            /**
             * N Test
             * @description Observaciones de prueba.
             */
            n_test: number;
        };
        /**
         * SampleSplitIn
         * @description Fechas de corte congeladas de la división (las devuelve el laboratorio ya fijadas).
         */
        SampleSplitIn: {
            /**
             * Train Start
             * Format: date
             * @description Inicio de la formación.
             */
            train_start: string;
            /**
             * Train End
             * Format: date
             * @description Fin de la formación.
             */
            train_end: string;
            /**
             * Validation Start
             * @description Inicio de la validación.
             */
            validation_start: string | null;
            /**
             * Validation End
             * @description Fin de la validación.
             */
            validation_end: string | null;
            /**
             * Test Start
             * @description Inicio de la prueba.
             */
            test_start: string | null;
            /**
             * Test End
             * @description Fin de la prueba.
             */
            test_end: string | null;
            /**
             * N Train
             * @description Observaciones de formación.
             */
            n_train: number;
            /**
             * N Validation
             * @description Observaciones de validación.
             */
            n_validation: number;
            /**
             * N Test
             * @description Observaciones de prueba.
             */
            n_test: number;
        };
        /**
         * ScoreComponent
         * @description Componente sᵢ ∈ [0, 1] del puntaje con sus entradas y una nota (H5).
         */
        ScoreComponent: {
            /**
             * Value
             * @description Valor del componente, entre 0 y 1
             */
            value: number;
            /**
             * Inputs
             * @description Entradas de la fórmula (para recalcular con otros pesos)
             */
            inputs: {
                [key: string]: number | boolean | string | null;
            };
            /**
             * Note
             * @description Cómo se calculó, en español
             */
            note: string;
        };
        /**
         * ScoreWeights
         * @description Pesos del puntaje R1 (H5): seis pesos ≥ 0 que suman 1 (± 1e-9). No se normalizan.
         */
        ScoreWeights: {
            /**
             * Cointegracion
             * @description Peso de s_cointegración (p ajustado)
             * @default 0.25
             */
            cointegracion?: number;
            /**
             * Estabilidad
             * @description Peso de s_estabilidad (ventanas de 252)
             * @default 0.2
             */
            estabilidad?: number;
            /**
             * Vida Media
             * @description Peso de s_vida_media (ideal entre 5 y 63)
             * @default 0.15
             */
            vida_media?: number;
            /**
             * Calidad Ou
             * @description Peso de s_calidad_ou (Ljung–Box y CV de λ)
             * @default 0.15
             */
            calidad_ou?: number;
            /**
             * Costes
             * @description Peso de s_costes (coste ida y vuelta frente a σ_eq)
             * @default 0.1
             */
            costes?: number;
            /**
             * Validacion
             * @description Peso de s_validación (Sharpe de validación)
             * @default 0.15
             */
            validacion?: number;
        };
        /**
         * Segment
         * @description Segmento de la muestra: formación, validación o prueba.
         * @enum {string}
         */
        Segment: "formacion" | "validacion" | "prueba";
        /**
         * SelectionRecord
         * @description Procedencia de un par elegido en un ranking (decisión H28): la validación del par ya se
         *     usó para elegirlo, así que es optimista. Es un registro, no un parámetro (fuera del hash).
         */
        SelectionRecord: {
            /**
             * Ranking Hash
             * @description Hash SHA-256 del ranking en el que se eligió el par
             */
            ranking_hash: string;
            /**
             * N Pairs
             * @description Pares evaluados en el ranking (N)
             */
            n_pairs: number;
            /**
             * Rank
             * @description Posición del par en el ranking
             */
            rank: number;
        };
        /**
         * SelectionRecordIn
         * @description Procedencia de un par elegido en un ranking (H28).
         */
        SelectionRecordIn: {
            /**
             * Ranking Hash
             * @description Hash SHA-256 del ranking en el que se eligió el par
             */
            ranking_hash: string;
            /**
             * N Pairs
             * @description Pares evaluados en el ranking (N)
             */
            n_pairs: number;
            /**
             * Rank
             * @description Posición del par en el ranking
             */
            rank: number;
        };
        /**
         * SeriesDataOut
         * @description Precios de cierre de una instantánea de la caché.
         */
        SeriesDataOut: {
            /**
             * Disclaimer
             * @description Aviso educativo obligatorio.
             * @default Herramienta educativa. No constituye asesoría de inversión. Resultados históricos y simulados no garantizan resultados futuros.
             */
            disclaimer?: string;
            /**
             * Synthetic
             * @description True si algún dato usado es SINTÉTICO.
             * @default false
             */
            synthetic?: boolean;
            /** @description Metadatos de la serie. */
            meta: components["schemas"]["SeriesMetaOut"];
            /** @description Precios de cierre tal como están en la caché (sin rellenar fechas; valores faltantes como null). */
            close: components["schemas"]["SeriesOut"];
        };
        /**
         * SeriesMeta
         * @description Metadatos de una serie descargada/cargada (sección 2.2).
         */
        SeriesMeta: {
            /** @description Activo de la serie. */
            asset: components["schemas"]["AssetInfo"];
            /** @description Tipo de precio: «cierre_ajustado», «cierre», «sintetico» («cierre_ajustado» = ajustado por splits y dividendos; los dividendos no se suman aparte en el PnL). */
            price_type: components["schemas"]["PriceType"];
            /**
             * Interval
             * @description Frecuencia de los datos (en la v1 solo «1d», diaria).
             * @default 1d
             */
            interval?: string;
            /**
             * Snapshot Id
             * @description Identificador de la instantánea inmutable en la caché local (direccionado por contenido). Con él se reproduce exactamente el análisis sin volver a descargar.
             */
            snapshot_id?: string | null;
            /**
             * Retrieved At
             * @description Fecha y hora UTC de la descarga o de la lectura del archivo. Null en datos SINTÉTICOS (son deterministas).
             */
            retrieved_at?: string | null;
            /**
             * Requested Start
             * @description Inicio del rango pedido (AAAA-MM-DD).
             */
            requested_start?: string | null;
            /**
             * Requested End
             * @description Fin del rango pedido (AAAA-MM-DD).
             */
            requested_end?: string | null;
            /**
             * Coverage Start
             * @description Primera fecha con datos.
             */
            coverage_start?: string | null;
            /**
             * Coverage End
             * @description Última fecha con datos.
             */
            coverage_end?: string | null;
            /**
             * N Obs
             * @description Número de observaciones (filas) de la serie.
             * @default 0
             */
            n_obs?: number;
            /**
             * Source Note
             * @description Nota sobre la fuente (proveedor, ajuste, escenario sintético…).
             * @default
             */
            source_note?: string;
            /**
             * Seed
             * @description Semilla del generador (solo datos SINTÉTICOS).
             */
            seed?: number | null;
        };
        /**
         * SeriesMetaOut
         * @description Metadatos de una serie descargada o cargada (sección 2.2).
         */
        SeriesMetaOut: {
            /** @description Activo de la serie. */
            asset: components["schemas"]["AssetInfoOut"];
            /** @description Tipo de precio: «cierre_ajustado», «cierre», «sintetico» («cierre_ajustado» = ajustado por splits y dividendos; los dividendos no se suman aparte en el PnL). */
            price_type: components["schemas"]["PriceType"];
            /**
             * Interval
             * @description Frecuencia de los datos (en la v1 solo «1d», diaria).
             * @default 1d
             */
            interval?: string;
            /**
             * Snapshot Id
             * @description Identificador de la instantánea inmutable en la caché local (direccionado por contenido). Con él se reproduce exactamente el análisis sin volver a descargar.
             */
            snapshot_id?: string | null;
            /**
             * Retrieved At
             * @description Fecha y hora UTC de la descarga o de la lectura del archivo. Null en datos SINTÉTICOS (son deterministas).
             */
            retrieved_at?: string | null;
            /**
             * Requested Start
             * @description Inicio del rango pedido (AAAA-MM-DD).
             */
            requested_start?: string | null;
            /**
             * Requested End
             * @description Fin del rango pedido (AAAA-MM-DD).
             */
            requested_end?: string | null;
            /**
             * Coverage Start
             * @description Primera fecha con datos.
             */
            coverage_start?: string | null;
            /**
             * Coverage End
             * @description Última fecha con datos.
             */
            coverage_end?: string | null;
            /**
             * N Obs
             * @description Número de observaciones (filas) de la serie.
             * @default 0
             */
            n_obs?: number;
            /**
             * Source Note
             * @description Nota sobre la fuente (proveedor, ajuste, escenario sintético…).
             * @default
             */
            source_note?: string;
            /**
             * Seed
             * @description Semilla del generador (solo datos SINTÉTICOS).
             */
            seed?: number | null;
        };
        /**
         * SeriesNotLoaded
         * @description Serie del universo que no se pudo cargar (ella o su instrumento ejecutable).
         */
        SeriesNotLoaded: {
            /**
             * Provider
             * @description Proveedor de la serie
             */
            provider: string;
            /**
             * Symbol
             * @description Símbolo de la serie
             */
            symbol: string;
            /**
             * Exec Symbol
             * @description Símbolo del ejecutable si el que falló fue el ejecutable
             */
            exec_symbol?: string | null;
            /** @description Error de la carga, en español */
            error: components["schemas"]["ErrorInfo"];
        };
        /**
         * SeriesOut
         * @description Serie temporal en formato columnar.
         */
        SeriesOut: {
            /**
             * Dates
             * @description Fechas (AAAA-MM-DD).
             */
            dates: string[];
            /**
             * Values
             * @description Valores (null si no hay dato o no es finito).
             */
            values: (number | null)[];
        };
        /**
         * SeriesQueryIn
         * @description Referencia a una serie: por instantánea de la caché o por proveedor + rango.
         */
        SeriesQueryIn: {
            /**
             * Provider
             * @description Proveedor (p. ej. «yahoo», «csv», «synthetic»).
             */
            provider: string;
            /**
             * Symbol
             * @description Símbolo.
             */
            symbol: string;
            /**
             * Snapshot Id
             * @description Instantánea de la caché. Si se indica, se usa SOLO la caché (reproducción exacta, nunca descarga).
             */
            snapshot_id?: string | null;
            /**
             * Start
             * @description Inicio (AAAA-MM-DD). Obligatorio sin snapshot_id; con él, recorta.
             */
            start?: string | null;
            /**
             * End
             * @description Fin (AAAA-MM-DD). Obligatorio sin snapshot_id; con él, recorta.
             */
            end?: string | null;
        };
        /**
         * SeriesRef
         * @description Referencia a una serie: instantánea de la caché o proveedor + símbolo + rango.
         */
        SeriesRef: {
            /**
             * Provider
             * @description Proveedor de datos (p. ej. «yahoo», «csv», «synthetic»).
             */
            provider: string;
            /**
             * Symbol
             * @description Símbolo de la serie en el proveedor (p. ej. «KO», «^GSPC», «SINT-COI-A»).
             */
            symbol: string;
            /**
             * Snapshot Id
             * @description Instantánea de la caché local. Si se indica, se usa exactamente esa instantánea, sin red (reproducción exacta). Las respuestas devuelven la configuración ya fijada.
             */
            snapshot_id?: string | null;
            /**
             * Start
             * @description Inicio (AAAA-MM-DD). Obligatorio sin snapshot_id; con él, recorta la instantánea.
             */
            start?: string | null;
            /**
             * End
             * @description Fin (AAAA-MM-DD). Obligatorio sin snapshot_id; con él, recorta la instantánea.
             */
            end?: string | null;
        };
        /**
         * SeriesRefIn
         * @description Referencia a una serie: instantánea de la caché o proveedor + símbolo + rango.
         */
        SeriesRefIn: {
            /**
             * Provider
             * @description Proveedor de datos (p. ej. «yahoo», «csv», «synthetic»).
             */
            provider: string;
            /**
             * Symbol
             * @description Símbolo de la serie en el proveedor (p. ej. «KO», «^GSPC», «SINT-COI-A»).
             */
            symbol: string;
            /**
             * Snapshot Id
             * @description Instantánea de la caché local. Si se indica, se usa exactamente esa instantánea, sin red (reproducción exacta). Las respuestas devuelven la configuración ya fijada.
             */
            snapshot_id?: string | null;
            /**
             * Start
             * @description Inicio (AAAA-MM-DD). Obligatorio sin snapshot_id; con él, recorta la instantánea.
             */
            start?: string | null;
            /**
             * End
             * @description Fin (AAAA-MM-DD). Obligatorio sin snapshot_id; con él, recorta la instantánea.
             */
            end?: string | null;
        };
        /**
         * SeriesValidationOut
         * @description Resultado de la limpieza de una serie (nunca se rellenan fechas ni valores).
         */
        SeriesValidationOut: {
            /**
             * Symbol
             * @description Símbolo de la serie.
             */
            symbol: string;
            /**
             * N Raw
             * @description Observaciones recibidas.
             */
            n_raw: number;
            /**
             * N Clean
             * @description Observaciones tras la limpieza (sin duplicados ni faltantes).
             */
            n_clean: number;
            /**
             * Unsorted
             * @description True si las fechas no estaban en orden cronológico.
             * @default false
             */
            unsorted?: boolean;
            /**
             * Duplicates Removed
             * @description Fechas duplicadas eliminadas (se conserva la última).
             * @default 0
             */
            duplicates_removed?: number;
            /**
             * Duplicate Dates
             * @description Fechas que estaban duplicadas.
             * @default []
             */
            duplicate_dates?: string[];
            /**
             * Missing Values
             * @description Precios faltantes (se eliminan; nunca se rellenan).
             * @default 0
             */
            missing_values?: number;
            /**
             * Missing Dates
             * @description Fechas con precio faltante.
             * @default []
             */
            missing_dates?: string[];
            /**
             * Non Positive
             * @description Precios menores o iguales a cero.
             * @default 0
             */
            non_positive?: number;
            /**
             * Non Positive Dates
             * @description Fechas con precio ≤ 0.
             * @default []
             */
            non_positive_dates?: string[];
            /**
             * Suspicious Jumps
             * @description Fechas con saltos sospechosos (posible error de ajuste).
             * @default []
             */
            suspicious_jumps?: string[];
            /**
             * Crypto Gaps
             * @description Fechas que faltan en una serie cripto (calendario de 7 días).
             * @default []
             */
            crypto_gaps?: string[];
            /**
             * Issues
             * @description Incidencias de la serie.
             * @default []
             */
            issues?: components["schemas"]["ValidationIssueOut"][];
        };
        /**
         * Severity
         * @description Severidad de una incidencia.
         * @enum {string}
         */
        Severity: "info" | "advertencia" | "error";
        /**
         * Side
         * @description Lado de la posición en el spread.
         * @enum {string}
         */
        Side: "largo_spread" | "corto_spread";
        /**
         * SimulateRequest
         * @description Parámetros de la simulación SINTÉTICA de un proceso OU.
         * @example {
         *       "horizon": 252,
         *       "lam": 0.05,
         *       "mu": 0,
         *       "n_paths": 200,
         *       "paths_returned": 50,
         *       "seed": 42,
         *       "sigma": 0.02,
         *       "x0": 0.1
         *     }
         */
        SimulateRequest: {
            /**
             * Lam
             * @description λ: velocidad de reversión (1/día de negociación). Vida media = ln(2)/λ.
             */
            lam: number;
            /**
             * Mu
             * @description μ: nivel de referencia del proceso.
             * @default 0
             */
            mu?: number;
            /**
             * Sigma
             * @description σ: volatilidad (unidades del spread por √día).
             */
            sigma: number;
            /**
             * X0
             * @description X₀: valor inicial. Debe ser distinto de μ (se mide el tiempo hasta cruzar μ).
             */
            x0: number;
            /**
             * Horizon
             * @description Horizonte en días de negociación (de 1 a 2520).
             * @default 252
             */
            horizon?: number;
            /**
             * N Paths
             * @description Trayectorias simuladas (de 1 a 500); todas entran en las estadísticas.
             * @default 200
             */
            n_paths?: number;
            /**
             * Seed
             * @description Semilla (entero ≥ 0): misma semilla, mismas trayectorias.
             * @default 42
             */
            seed?: number;
            /**
             * Paths Returned
             * @description Trayectorias que se devuelven para dibujar (de 0 a 100, y como máximo n_paths). No cambia las estadísticas, que usan todas las trayectorias. Cada trayectoria tiene horizon + 1 puntos: con el horizonte máximo, 100 trayectorias ocupan unos 5 MB de JSON (la respuesta se comprime si el cliente lo acepta).
             * @default 50
             */
            paths_returned?: number;
        };
        /**
         * SimulationOut
         * @description Simulación SINTÉTICA de un proceso OU con la transición exacta.
         */
        SimulationOut: {
            /**
             * Disclaimer
             * @description Aviso educativo obligatorio.
             * @default Herramienta educativa. No constituye asesoría de inversión. Resultados históricos y simulados no garantizan resultados futuros.
             */
            disclaimer?: string;
            /**
             * Synthetic
             * @description Siempre True: la simulación es SINTÉTICA.
             * @default true
             */
            synthetic?: boolean;
            /**
             * Label
             * @description Etiqueta permanente: «SINTÉTICO».
             * @default SINTÉTICO
             */
            label?: string;
            /**
             * Lam
             * @description λ usado.
             */
            lam: number;
            /**
             * Mu
             * @description μ usado.
             */
            mu: number;
            /**
             * Sigma
             * @description σ usado.
             */
            sigma: number;
            /**
             * X0
             * @description X₀ usado.
             */
            x0: number;
            /**
             * Horizon
             * @description Horizonte en días de negociación.
             */
            horizon: number;
            /**
             * N Paths
             * @description Trayectorias simuladas (todas usadas en las estadísticas).
             */
            n_paths: number;
            /**
             * Seed
             * @description Semilla.
             */
            seed: number;
            /**
             * Time Unit
             * @description Unidad de tiempo.
             * @default día de negociación
             */
            time_unit?: string;
            /**
             * Sigma Eq
             * @description σ_eq = σ/√(2λ): desviación estacionaria.
             */
            sigma_eq: number | null;
            /**
             * Half Life Theoretical
             * @description Vida media teórica ln(2)/λ.
             */
            half_life_theoretical: number | null;
            /**
             * Half Life Empirical
             * @description Vida media empírica: primer h en que la media de las trayectorias cae a la mitad de (X₀ − μ); null si no ocurre dentro del horizonte.
             */
            half_life_empirical: number | null;
            /**
             * Time Grid
             * @description Instantes 0..horizonte.
             */
            time_grid: (number | null)[];
            /**
             * Paths
             * @description Trayectorias devueltas para dibujar (las primeras n_paths_returned).
             */
            paths: (number | null)[][];
            /**
             * N Paths Returned
             * @description Número de trayectorias devueltas en «paths».
             */
            n_paths_returned: number;
            /**
             * Paths Note
             * @description Explicación del recorte de trayectorias.
             */
            paths_note: string;
            /**
             * Mean Empirical
             * @description Media de TODAS las trayectorias.
             */
            mean_empirical: (number | null)[];
            /**
             * Mean Theoretical
             * @description E[X_t] = μ + (X₀ − μ)e^{−λt}.
             */
            mean_theoretical: (number | null)[];
            /**
             * Band Lower Theoretical
             * @description Media condicional − 2 desviaciones estándar condicionales.
             */
            band_lower_theoretical: (number | null)[];
            /**
             * Band Upper Theoretical
             * @description Media condicional + 2 desviaciones estándar condicionales.
             */
            band_upper_theoretical: (number | null)[];
            /**
             * Stationary Lower
             * @description μ − 2·σ_eq.
             */
            stationary_lower: (number | null)[];
            /**
             * Stationary Upper
             * @description μ + 2·σ_eq.
             */
            stationary_upper: (number | null)[];
            /**
             * Crossing Times
             * @description Tiempo hasta cruzar μ por trayectoria (null si no cruzó).
             */
            crossing_times: (number | null)[];
            /**
             * Crossing Time Median
             * @description Mediana del tiempo de cruce (null si la mitad o más no cruzó).
             */
            crossing_time_median: number | null;
            /** @description Histograma del tiempo hasta cruzar μ. */
            crossing_hist: components["schemas"]["HistogramOut"];
            /**
             * N Not Crossed
             * @description Trayectorias que no cruzaron μ dentro del horizonte.
             */
            n_not_crossed: number;
            /**
             * Notes
             * @description Notas en español (sesgo del cruce discreto, bandas…).
             */
            notes: string[];
        };
        /**
         * SplitConfig
         * @description Proporciones de la división cronológica (deben sumar 1).
         */
        SplitConfig: {
            /**
             * Train
             * @description Fracción de formación (por defecto 0,6): selección, α, β y OU.
             * @default 0.6
             */
            train?: number;
            /**
             * Validation
             * @description Fracción de validación (por defecto 0,2): ajuste de umbrales.
             * @default 0.2
             */
            validation?: number;
            /**
             * Test
             * @description Fracción de prueba (por defecto 0,2): se evalúa UNA vez, solo dentro de un estudio. Las tres fracciones deben sumar 1.
             * @default 0.2
             */
            test?: number;
        };
        /**
         * SplitConfigIn
         * @description Proporciones de la división cronológica (deben sumar 1).
         */
        SplitConfigIn: {
            /**
             * Train
             * @description Fracción de formación (por defecto 0,6): selección, α, β y OU.
             * @default 0.6
             */
            train?: number;
            /**
             * Validation
             * @description Fracción de validación (por defecto 0,2): ajuste de umbrales.
             * @default 0.2
             */
            validation?: number;
            /**
             * Test
             * @description Fracción de prueba (por defecto 0,2): se evalúa UNA vez, solo dentro de un estudio. Las tres fracciones deben sumar 1.
             * @default 0.2
             */
            test?: number;
        };
        /**
         * SpreadType
         * @description Tipo de spread: logarítmico o en precios.
         * @enum {string}
         */
        SpreadType: "log" | "precio";
        /**
         * StrategyParams
         * @description Parámetros de la estrategia (sección 7.1).
         */
        StrategyParams: {
            /**
             * Entry Z
             * @description Entrada cuando |z| supera este umbral
             * @default 2
             */
            entry_z?: number;
            /**
             * Exit Z
             * @description Salida normal al volver a este nivel
             * @default 0.5
             */
            exit_z?: number;
            /**
             * Stop Z
             * @description Stop-loss en z
             * @default 3.5
             */
            stop_z?: number;
            /**
             * Stop Loss Pct
             * @description Stop monetario: fracción del capital asignado al par
             * @default 0.05
             */
            stop_loss_pct?: number;
            /**
             * Max Holding Mult
             * @description Tiempo máximo = mult × vida media
             * @default 3
             */
            max_holding_mult?: number;
            /**
             * Max Holding Min
             * @description Mínimo del tiempo máximo, en observaciones
             * @default 5
             */
            max_holding_min?: number;
            /**
             * Max Holding Override
             * @description Fija el tiempo máximo (ignora la vida media)
             */
            max_holding_override?: number | null;
            /**
             * Cooldown Bars
             * @description Enfriamiento tras un stop, en observaciones
             * @default 5
             */
            cooldown_bars?: number;
            /**
             * Rearm
             * @description Tras stop o tiempo máximo, exigir que z vuelva dentro de ±entrada
             * @default true
             */
            rearm?: boolean;
            /**
             * Initial Capital
             * @description Capital inicial asignado al par (por defecto 10.000, en su moneda).
             * @default 10000
             */
            initial_capital?: number;
            /**
             * Gross Exposure Target
             * @description Exposición bruta objetivo / capital
             * @default 1
             */
            gross_exposure_target?: number;
            /**
             * Max Leverage
             * @description Exposición bruta máxima / capital
             * @default 2
             */
            max_leverage?: number;
            /**
             * Allow Short
             * @description Permitir ventas en corto (por defecto sí). Sin cortos, las señales que exigen vender una pierna se registran como «señal no ejecutable».
             * @default true
             */
            allow_short?: boolean;
            /**
             * Integer Units
             * @description Redondear cantidades a enteros (hacia cero)
             * @default false
             */
            integer_units?: boolean;
            /**
             * Zscore Mode
             * @description «fijo» (por defecto: μ y σ_eq fijos de formación) o «movil» (solo comparación pedagógica).
             * @default fijo
             * @enum {string}
             */
            zscore_mode?: "fijo" | "movil";
            /**
             * Rolling Window
             * @description Ventana del z móvil (solo con zscore_mode = «movil»).
             * @default 63
             */
            rolling_window?: number;
            /** @description Recalibración móvil de β en validación y prueba (ventana y frecuencia, en observaciones). Null = β fijo de formación (por defecto). Incompatible con el z móvil */
            beta_recalibration?: components["schemas"]["BetaRecalibration"] | null;
        };
        /**
         * StrategyParamsIn
         * @description Parámetros de la estrategia (sección 7.1).
         */
        StrategyParamsIn: {
            /**
             * Entry Z
             * @description Entrada cuando |z| supera este umbral
             * @default 2
             */
            entry_z?: number;
            /**
             * Exit Z
             * @description Salida normal al volver a este nivel
             * @default 0.5
             */
            exit_z?: number;
            /**
             * Stop Z
             * @description Stop-loss en z
             * @default 3.5
             */
            stop_z?: number;
            /**
             * Stop Loss Pct
             * @description Stop monetario: fracción del capital asignado al par
             * @default 0.05
             */
            stop_loss_pct?: number;
            /**
             * Max Holding Mult
             * @description Tiempo máximo = mult × vida media
             * @default 3
             */
            max_holding_mult?: number;
            /**
             * Max Holding Min
             * @description Mínimo del tiempo máximo, en observaciones
             * @default 5
             */
            max_holding_min?: number;
            /**
             * Max Holding Override
             * @description Fija el tiempo máximo (ignora la vida media)
             */
            max_holding_override?: number | null;
            /**
             * Cooldown Bars
             * @description Enfriamiento tras un stop, en observaciones
             * @default 5
             */
            cooldown_bars?: number;
            /**
             * Rearm
             * @description Tras stop o tiempo máximo, exigir que z vuelva dentro de ±entrada
             * @default true
             */
            rearm?: boolean;
            /**
             * Initial Capital
             * @description Capital inicial asignado al par (por defecto 10.000, en su moneda).
             * @default 10000
             */
            initial_capital?: number;
            /**
             * Gross Exposure Target
             * @description Exposición bruta objetivo / capital
             * @default 1
             */
            gross_exposure_target?: number;
            /**
             * Max Leverage
             * @description Exposición bruta máxima / capital
             * @default 2
             */
            max_leverage?: number;
            /**
             * Allow Short
             * @description Permitir ventas en corto (por defecto sí). Sin cortos, las señales que exigen vender una pierna se registran como «señal no ejecutable».
             * @default true
             */
            allow_short?: boolean;
            /**
             * Integer Units
             * @description Redondear cantidades a enteros (hacia cero)
             * @default false
             */
            integer_units?: boolean;
            /**
             * Zscore Mode
             * @description «fijo» (por defecto: μ y σ_eq fijos de formación) o «movil» (solo comparación pedagógica).
             * @default fijo
             * @enum {string}
             */
            zscore_mode?: "fijo" | "movil";
            /**
             * Rolling Window
             * @description Ventana del z móvil (solo con zscore_mode = «movil»).
             * @default 63
             */
            rolling_window?: number;
            /** @description Recalibración móvil de β en validación y prueba (ventana y frecuencia, en observaciones). Null = β fijo de formación (por defecto). Incompatible con el z móvil */
            beta_recalibration?: components["schemas"]["BetaRecalibrationIn"] | null;
        };
        /**
         * StrategyPatch
         * @description Cambios de la estrategia: solo los campos enviados; los demás conservan su valor.
         */
        StrategyPatch: {
            /**
             * Entry Z
             * @description Entrada cuando |z| supera este umbral
             */
            entry_z?: number | null;
            /**
             * Exit Z
             * @description Salida normal al volver a este nivel
             */
            exit_z?: number | null;
            /**
             * Stop Z
             * @description Stop-loss en z
             */
            stop_z?: number | null;
            /**
             * Stop Loss Pct
             * @description Stop monetario: fracción del capital asignado al par
             */
            stop_loss_pct?: number | null;
            /**
             * Max Holding Mult
             * @description Tiempo máximo = mult × vida media
             */
            max_holding_mult?: number | null;
            /**
             * Max Holding Min
             * @description Mínimo del tiempo máximo, en observaciones
             */
            max_holding_min?: number | null;
            /**
             * Max Holding Override
             * @description Fija el tiempo máximo (ignora la vida media)
             */
            max_holding_override?: number | null;
            /**
             * Cooldown Bars
             * @description Enfriamiento tras un stop, en observaciones
             */
            cooldown_bars?: number | null;
            /**
             * Rearm
             * @description Tras stop o tiempo máximo, exigir que z vuelva dentro de ±entrada
             */
            rearm?: boolean | null;
            /**
             * Initial Capital
             * @description Capital inicial asignado al par (por defecto 10.000, en su moneda).
             */
            initial_capital?: number | null;
            /**
             * Gross Exposure Target
             * @description Exposición bruta objetivo / capital
             */
            gross_exposure_target?: number | null;
            /**
             * Max Leverage
             * @description Exposición bruta máxima / capital
             */
            max_leverage?: number | null;
            /**
             * Allow Short
             * @description Permitir ventas en corto (por defecto sí). Sin cortos, las señales que exigen vender una pierna se registran como «señal no ejecutable».
             */
            allow_short?: boolean | null;
            /**
             * Integer Units
             * @description Redondear cantidades a enteros (hacia cero)
             */
            integer_units?: boolean | null;
            /**
             * Zscore Mode
             * @description «fijo» (por defecto: μ y σ_eq fijos de formación) o «movil» (solo comparación pedagógica).
             */
            zscore_mode?: ("fijo" | "movil") | null;
            /**
             * Rolling Window
             * @description Ventana del z móvil (solo con zscore_mode = «movil»).
             */
            rolling_window?: number | null;
            /** @description Recalibración móvil de β en validación y prueba (ventana y frecuencia, en observaciones). Null = β fijo de formación (por defecto). Incompatible con el z móvil */
            beta_recalibration?: components["schemas"]["BetaRecalibrationIn"] | null;
        };
        /**
         * StudyChange
         * @description Cambio de configuración registrado en un estudio.
         */
        StudyChange: {
            /**
             * At
             * Format: date-time
             * @description Fecha y hora del cambio (UTC)
             */
            at: string;
            /**
             * Fields
             * @description Campos modificados (p. ej. strategy.entry_z)
             */
            fields: string[];
            /**
             * Hash Before
             * @description Hash de la configuración guardada antes del cambio
             */
            hash_before: string;
            /**
             * Hash After
             * @description Hash de la configuración guardada después del cambio
             */
            hash_after: string;
            /**
             * After Test
             * @description True si el cambio se hizo después de ver la prueba
             */
            after_test: boolean;
            /**
             * Test Hash After
             * @description Hash de la nueva configuración CON la prueba incluida (el que registra test_history); solo en cambios hechos después de ver la prueba
             */
            test_hash_after?: string | null;
            /**
             * Kind
             * @description parametros: cambio de parámetros (cuenta para la prueba); procedencia: solo se actualizó la procedencia de los umbrales (threshold_tuning), que no forma parte del hash ni contamina la prueba
             * @default parametros
             * @enum {string}
             */
            kind?: "parametros" | "procedencia";
            /**
             * Note
             * @description Nota del historial (p. ej. «procedencia de los umbrales actualizada»)
             */
            note?: string | null;
        };
        /**
         * StudyCreate
         * @description Configuración a congelar y nombre opcional del estudio.
         */
        StudyCreate: {
            /** @description Configuración del par (include_test debe ser false: la prueba se ejecuta después, una sola vez, con POST /api/studies/{id}/test). */
            config: components["schemas"]["RunConfigIn"];
            /**
             * Name
             * @description Nombre del estudio (por defecto «A / B»).
             * @default
             */
            name?: string;
        };
        /**
         * StudyDocOut
         * @description Estudio guardado en data/studies/ (sobrevive a reinicios): configuración congelada, cada ejecución de la prueba y cada cambio de configuración.
         */
        StudyDocOut: {
            /**
             * Id
             * @description Identificador del estudio (32 caracteres hexadecimales)
             */
            id: string;
            /**
             * Name
             * @description Nombre del estudio
             */
            name: string;
            /**
             * Created At
             * Format: date-time
             * @description Creación (UTC)
             */
            created_at: string;
            /**
             * Updated At
             * Format: date-time
             * @description Última modificación (UTC)
             */
            updated_at: string;
            /** @description Configuración congelada: instantáneas de datos y fechas de corte fijas; los parámetros solo cambian con PUT /api/studies/{id}/config (y quedan registrados) */
            config: components["schemas"]["RunConfig"];
            /**
             * Test Runs
             * @description Ejecuciones registradas de la prueba
             */
            test_runs?: components["schemas"]["StudyTestRun"][];
            /**
             * Changes
             * @description Cambios de configuración registrados
             */
            changes?: components["schemas"]["StudyChange"][];
            /**
             * Contaminated
             * @description True si la prueba está contaminada (marca permanente)
             * @default false
             */
            contaminated?: boolean;
            /**
             * Contamination Reason
             * @description Motivo de la contaminación, en español
             */
            contamination_reason?: string | null;
        };
        /**
         * StudyOut
         * @description Estudio con el estado de su prueba.
         */
        StudyOut: {
            /**
             * Disclaimer
             * @description Aviso educativo obligatorio.
             * @default Herramienta educativa. No constituye asesoría de inversión. Resultados históricos y simulados no garantizan resultados futuros.
             */
            disclaimer?: string;
            /**
             * Synthetic
             * @description True si algún dato usado es SINTÉTICO.
             * @default false
             */
            synthetic?: boolean;
            /** @description HISTORICO o SINTETICO (datos del estudio). */
            data_origin: components["schemas"]["DataOrigin"];
            /** @description Estudio completo. */
            study: components["schemas"]["StudyDocOut"];
            /**
             * Test Viewed
             * @description True si la prueba ya se ejecutó (y se vio).
             */
            test_viewed: boolean;
            /**
             * Contaminated
             * @description True si la prueba está contaminada (permanente).
             */
            contaminated: boolean;
            /**
             * Contamination Reason
             * @description Motivo de la contaminación.
             */
            contamination_reason?: string | null;
            /**
             * Contamination Text
             * @description Estado de la prueba explicado en español.
             */
            contamination_text: string;
            /**
             * Warning
             * @description Aviso tras un cambio hecho después de ver la prueba.
             */
            warning?: string | null;
            /**
             * Note
             * @description Regla de la prueba fuera de muestra.
             * @default La prueba fuera de muestra se ejecuta solo dentro de un estudio, con la configuración congelada. Ver la prueba y después cambiar cualquier parámetro (umbrales, costes o análisis) marca el estudio como «prueba contaminada» de forma permanente, también en las exportaciones: sus resultados dejan de ser una evaluación fuera de muestra.
             */
            note?: string;
        };
        /**
         * StudySummaryOut
         * @description Resumen de un estudio para listados.
         */
        StudySummaryOut: {
            /**
             * Id
             * @description Identificador del estudio.
             */
            id: string;
            /**
             * Name
             * @description Nombre del estudio.
             */
            name: string;
            /**
             * Symbols
             * @description Símbolos [A, B] del par.
             */
            symbols: string[];
            /**
             * Created At
             * Format: date-time
             * @description Creación (UTC).
             */
            created_at: string;
            /**
             * Updated At
             * Format: date-time
             * @description Última modificación (UTC).
             */
            updated_at: string;
            /**
             * Test Viewed
             * @description True si la prueba ya se ejecutó.
             */
            test_viewed: boolean;
            /**
             * Contaminated
             * @description True si la prueba está contaminada.
             */
            contaminated: boolean;
            /**
             * Synthetic
             * @description True si el estudio usa datos SINTÉTICOS.
             */
            synthetic: boolean;
            /** @description HISTORICO o SINTETICO. */
            data_origin: components["schemas"]["DataOrigin"];
        };
        /**
         * StudyTestOut
         * @description Resultado de ejecutar la prueba de un estudio.
         */
        StudyTestOut: {
            /**
             * Disclaimer
             * @description Aviso educativo obligatorio.
             * @default Herramienta educativa. No constituye asesoría de inversión. Resultados históricos y simulados no garantizan resultados futuros.
             */
            disclaimer?: string;
            /**
             * Synthetic
             * @description True si algún dato usado es SINTÉTICO.
             * @default false
             */
            synthetic?: boolean;
            /** @description HISTORICO o SINTETICO (datos del estudio). */
            data_origin: components["schemas"]["DataOrigin"];
            /** @description Estudio actualizado (con la ejecución registrada). */
            study: components["schemas"]["StudyOut"];
            /** @description Backtest con los segmentos de formación, validación y PRUEBA. */
            backtest: components["schemas"]["BacktestOut"];
            /**
             * Contaminated
             * @description True si la prueba está contaminada.
             */
            contaminated: boolean;
            /**
             * Contamination Text
             * @description Texto veraz sobre el estado de la prueba.
             */
            contamination_text: string;
        };
        /**
         * StudyTestRun
         * @description Ejecución registrada de la prueba fuera de muestra.
         */
        StudyTestRun: {
            /**
             * At
             * Format: date-time
             * @description Fecha y hora de la ejecución (UTC)
             */
            at: string;
            /**
             * Config Hash
             * @description Hash de la configuración con la que se ejecutó
             */
            config_hash: string;
            /**
             * Source
             * @description prueba: ejecución pedida; exportacion: ejecución al exportar con una configuración nueva; run_config: ejecución anterior importada del test_history del run_config.json; otro_estudio: ejecución de otro estudio del mismo par con un periodo de prueba que se solapa
             * @default prueba
             * @enum {string}
             */
            source?: "prueba" | "exportacion" | "run_config" | "otro_estudio";
            /**
             * Study Id
             * @description Estudio donde se ejecutó (solo para source = otro_estudio)
             */
            study_id?: string | null;
        };
        /**
         * StudyUpdate
         * @description Cambios de parámetros (los datos del par y la división no cambian) y, opcionalmente, la
         *     procedencia de los umbrales.
         * @example {
         *       "strategy": {
         *         "entry_z": 2.5
         *       }
         *     }
         */
        StudyUpdate: {
            /** @description Cambios de la estrategia. */
            strategy?: components["schemas"]["StrategyPatch"] | null;
            /** @description Cambios de los costes. */
            costs?: components["schemas"]["CostsPatch"] | null;
            /** @description Cambios del análisis. */
            analysis?: components["schemas"]["AnalysisPatch"] | null;
            /** @description Procedencia de los umbrales: el registro de la rejilla de validación (decisiones H28 y H33). Si se envía, SUSTITUYE el registro guardado; con null explícito se borra; si no se envía, se conserva. Por sí solo no es un cambio de parámetros: no forma parte del hash, no contamina la prueba y queda en el historial como «procedencia de los umbrales actualizada». Los umbrales que lo acompañen (strategy.entry_z, exit_z, stop_z) cuentan como siempre: después de ver la prueba, la contaminan. */
            threshold_tuning?: components["schemas"]["ThresholdTuningRecordIn"] | null;
        };
        /**
         * SymbolErrorOut
         * @description Error de un símbolo que no se pudo cargar (los demás sí se cargaron).
         */
        SymbolErrorOut: {
            /**
             * Symbol
             * @description Símbolo que no se pudo cargar.
             */
            symbol: string;
            /**
             * Status
             * @description Código HTTP que tendría este error por sí solo.
             */
            status: number;
            /** @description Error en español (code, message, details). */
            error: components["schemas"]["ErrorBody"];
        };
        /**
         * SyntheticOut
         * @description Par SINTÉTICO generado y guardado en la caché.
         */
        SyntheticOut: {
            /**
             * Disclaimer
             * @description Aviso educativo obligatorio.
             * @default Herramienta educativa. No constituye asesoría de inversión. Resultados históricos y simulados no garantizan resultados futuros.
             */
            disclaimer?: string;
            /**
             * Synthetic
             * @description Siempre True: datos SINTÉTICOS.
             * @default true
             */
            synthetic?: boolean;
            /**
             * Label
             * @description Etiqueta permanente: «SINTÉTICO».
             * @default SINTÉTICO
             */
            label?: string;
            /** @description Serie A (con snapshot_id en la caché). */
            a: components["schemas"]["SeriesMetaOut"];
            /** @description Serie B (con snapshot_id en la caché). */
            b: components["schemas"]["SeriesMetaOut"];
            /** @description Escenario generado. */
            scenario: components["schemas"]["SyntheticScenario"];
            /**
             * Scenario Label
             * @description Nombre del escenario en español.
             */
            scenario_label: string;
            /**
             * Params
             * @description Parámetros efectivos (con los del escenario).
             */
            params: {
                [key: string]: unknown;
            };
            /**
             * Note
             * @description Explicación en español.
             */
            note: string;
        };
        /**
         * SyntheticRequest
         * @description Parámetros del generador SINTÉTICO (los no indicados toman el valor del escenario).
         */
        SyntheticRequest: {
            /**
             * @description Escenario: cointegrado, cointegrado_baja_correlacion, correlado_no_cointegrado, independientes, cambio_beta.
             * @default cointegrado
             */
            scenario?: components["schemas"]["SyntheticScenario"];
            /**
             * N Obs
             * @description Observaciones (días hábiles).
             * @default 1500
             */
            n_obs?: number;
            /**
             * Start
             * Format: date
             * @description Primera fecha (lunes a viernes), entre 1900-01-01 y 2100-12-31.
             * @default 2018-01-01
             */
            start?: string;
            /**
             * Seed
             * @description Semilla (entero ≥ 0): reproducible.
             * @default 7
             */
            seed?: number;
            /**
             * Alpha
             * @description α de la relación log A = α + β·log B + X.
             * @default 0
             */
            alpha?: number;
            /**
             * Beta
             * @description β de la relación de cointegración.
             * @default 1
             */
            beta?: number;
            /**
             * Ou Lambda
             * @description λ del spread OU (1/día); vida media ln2/λ.
             * @default 0.1
             */
            ou_lambda?: number;
            /**
             * Ou Mu
             * @description μ del spread OU.
             * @default 0
             */
            ou_mu?: number;
            /**
             * Ou Sigma
             * @description σ del spread OU.
             * @default 0.01
             */
            ou_sigma?: number;
            /**
             * X0
             * @description Valor inicial del spread (por defecto μ).
             */
            x0?: number | null;
            /**
             * B Drift
             * @description Deriva diaria de log B.
             * @default 0.0002
             */
            b_drift?: number;
            /**
             * B Vol
             * @description Volatilidad diaria de B.
             * @default 0.01
             */
            b_vol?: number;
            /**
             * A Drift
             * @description Deriva de log A (escenarios no cointegrados).
             * @default 0.0002
             */
            a_drift?: number;
            /**
             * A Vol
             * @description Volatilidad de A (no cointegrados).
             * @default 0.01
             */
            a_vol?: number;
            /**
             * Rho
             * @description Correlación de los incrementos (correlado no cointegrado).
             * @default 0.9
             */
            rho?: number;
            /**
             * B Start Price
             * @description Precio inicial de B.
             * @default 100
             */
            b_start_price?: number;
            /**
             * A Start Price
             * @description Precio inicial de A (no cointegrados).
             * @default 100
             */
            a_start_price?: number;
        };
        /**
         * SyntheticScenario
         * @description Escenario del generador SINTÉTICO.
         * @enum {string}
         */
        SyntheticScenario: "cointegrado" | "cointegrado_baja_correlacion" | "correlado_no_cointegrado" | "independientes" | "cambio_beta";
        /**
         * SyntheticUniverseOut
         * @description Universo SINTÉTICO de demostración (H21): sus series, listas para el ranking, y la verdad
         *     del generador (qué pares están cointegrados por construcción, con λ y β reales). La
         *     interfaz muestra la verdad solo DESPUÉS del ranking.
         */
        SyntheticUniverseOut: {
            /**
             * Disclaimer
             * @description Aviso educativo obligatorio.
             * @default Herramienta educativa. No constituye asesoría de inversión. Resultados históricos y simulados no garantizan resultados futuros.
             */
            disclaimer?: string;
            /**
             * Synthetic
             * @description Siempre true: todos los datos son SINTÉTICOS.
             * @default true
             */
            synthetic?: boolean;
            /**
             * @description Siempre SINTETICO: no son precios históricos.
             * @default SINTETICO
             */
            data_origin?: components["schemas"]["DataOrigin"];
            /**
             * Key
             * @description Clave del universo de ejemplo («sint_uni»).
             */
            key: string;
            /**
             * Title
             * @description Título en español (empieza por «SINTÉTICO —»).
             */
            title: string;
            /**
             * Description
             * @description Qué contiene y para qué sirve, en español.
             */
            description: string;
            /**
             * Seed
             * @description Semilla del generador.
             */
            seed: number;
            /**
             * Start
             * Format: date
             * @description Primera sesión de las series.
             */
            start: string;
            /**
             * End
             * Format: date
             * @description Última sesión de las series.
             */
            end: string;
            /**
             * N Obs
             * @description Sesiones de cada serie.
             */
            n_obs: number;
            /**
             * N Series
             * @description Series del universo.
             */
            n_series: number;
            /**
             * N Pairs
             * @description Pares del universo (n·(n−1)/2).
             */
            n_pairs: number;
            /**
             * N True Pairs
             * @description Pares cointegrados por construcción.
             */
            n_true_pairs: number;
            /**
             * Series
             * @description Referencias de las series (proveedor «synthetic», símbolo y rango completo), listas para usarlas como «ref» en POST /api/universe/rank.
             */
            series: components["schemas"]["SeriesRef"][];
            /**
             * Series Truth
             * @description Verdad de cada serie (grupo y carga), por número.
             */
            series_truth: components["schemas"]["UniverseSeriesTruthOut"][];
            /**
             * Groups
             * @description Grupos del generador.
             */
            groups: components["schemas"]["UniverseGroupTruthOut"][];
            /**
             * True Pairs
             * @description Pares cointegrados por construcción, en orden (A, B). Los demás no lo están.
             */
            true_pairs: components["schemas"]["UniverseTruePairOut"][];
            /**
             * Note
             * @description Cómo leer la verdad del generador, en español.
             */
            note: string;
            /**
             * Notice
             * @description Aviso: datos SINTÉTICOS, no históricos.
             */
            notice: string;
        };
        /**
         * TestColumn
         * @description Columna «Prueba» (H7): solo el registro de estudios, sin métricas (la rellena WP4b).
         */
        TestColumn: {
            /**
             * State
             * @description Estado de la prueba del par en los estudios. Valores: «sin_estudio» (la prueba común sigue sin usar; solo se ejecuta en un estudio), «pendiente» (reservada por un estudio que aún no la ejecutó), «ejecutada» (un estudio ya la ejecutó y sigue limpia) o «contaminada» (ejecutada y con la configuración cambiada después). Nunca lleva métricas de la prueba.
             * @enum {string}
             */
            state: "sin_estudio" | "pendiente" | "ejecutada" | "contaminada";
            /**
             * Study Id
             * @description Estudio del par, si lo hay
             */
            study_id?: string | null;
            /**
             * Study Name
             * @description Nombre del estudio
             */
            study_name?: string | null;
            /**
             * Test Start
             * @description Inicio de la prueba del estudio
             */
            test_start?: string | null;
            /**
             * Test End
             * @description Fin de la prueba del estudio
             */
            test_end?: string | null;
            /**
             * Note
             * @description Explicación en español
             */
            note: string;
        };
        /**
         * ThresholdCell
         * @description Umbrales en z de una celda de la rejilla (entrada, salida y stop).
         */
        ThresholdCell: {
            /**
             * Entry Z
             * @description Entrada: |z| mayor que este umbral
             */
            entry_z: number;
            /**
             * Exit Z
             * @description Salida normal: |z| menor o igual que este umbral
             */
            exit_z: number;
            /**
             * Stop Z
             * @description Stop-loss en z
             */
            stop_z: number;
        };
        /**
         * ThresholdCellIn
         * @description Umbrales en z de una celda de la rejilla (entrada, salida y stop).
         */
        ThresholdCellIn: {
            /**
             * Entry Z
             * @description Entrada: |z| mayor que este umbral
             */
            entry_z: number;
            /**
             * Exit Z
             * @description Salida normal: |z| menor o igual que este umbral
             */
            exit_z: number;
            /**
             * Stop Z
             * @description Stop-loss en z
             */
            stop_z: number;
        };
        /**
         * ThresholdGrid
         * @description Valores de la rejilla de umbrales (en z). Cada lista se recorre en el orden enviado.
         */
        ThresholdGrid: {
            /**
             * Entry Values
             * @description Valores de entrada |z| (de 1 a 8, finitos, mayores que 0 y sin duplicados); por defecto 1,5; 1,75; 2; 2,25; 2,5
             */
            entry_values?: number[];
            /**
             * Exit Values
             * @description Valores de salida |z| (de 1 a 6, finitos, mayores o iguales que 0 y sin duplicados); por defecto 0; 0,25; 0,5; 0,75
             */
            exit_values?: number[];
            /**
             * Stop Values
             * @description Valores del stop en z (de 1 a 4, finitos, mayores que 0 y sin duplicados); null = el stop actual de la estrategia
             */
            stop_values?: number[] | null;
        };
        /**
         * ThresholdGridCell
         * @description Una combinación de la rejilla con sus métricas de VALIDACIÓN (o el motivo de la omisión).
         */
        ThresholdGridCell: {
            /**
             * Index
             * @description Posición en el orden de la rejilla (desde 0)
             */
            index: number;
            /**
             * Entry Z
             * @description Umbral de entrada |z|
             */
            entry_z: number;
            /**
             * Exit Z
             * @description Umbral de salida |z|
             */
            exit_z: number;
            /**
             * Stop Z
             * @description Stop en z
             */
            stop_z: number;
            /**
             * Is Current
             * @description True si son los umbrales actuales de la estrategia
             * @default false
             */
            is_current?: boolean;
            /**
             * Omitted Code
             * @description Código de la omisión (UMBRALES_INCONSISTENTES o SIMULACION_NO_POSIBLE)
             */
            omitted_code?: string | null;
            /**
             * Omitted Reason
             * @description Por qué no se evaluó, en español
             */
            omitted_reason?: string | null;
            /**
             * N Trades
             * @description Operaciones cerradas en la validación
             */
            n_trades?: number | null;
            /**
             * Sharpe
             * @description Sharpe neto anualizado de la validación
             */
            sharpe?: number | null;
            /**
             * Net Pnl
             * @description PnL neto de la validación
             */
            net_pnl?: number | null;
            /**
             * Max Drawdown
             * @description Drawdown máximo de la validación
             */
            max_drawdown?: number | null;
            /**
             * Total Costs
             * @description Costes totales de la validación
             */
            total_costs?: number | null;
            /**
             * Insufficient Sample
             * @description True con menos de 10 operaciones cerradas («n < 10»)
             */
            insufficient_sample?: boolean | null;
        };
        /**
         * ThresholdGridRequest
         * @description Rejilla de umbrales sobre la validación de un par (sección D.1): la configuración y los
         *     valores de entrada, salida y stop que se combinan (como mucho 192 combinaciones).
         * @example {
         *       "config": {
         *         "pair": {
         *           "a": {
         *             "end": "2021-12-31",
         *             "provider": "yahoo",
         *             "start": "2016-01-04",
         *             "symbol": "KO"
         *           },
         *           "b": {
         *             "end": "2021-12-31",
         *             "provider": "yahoo",
         *             "start": "2016-01-04",
         *             "symbol": "PEP"
         *           }
         *         },
         *         "strategy": {
         *           "entry_z": 2,
         *           "exit_z": 0.5,
         *           "stop_z": 3.5
         *         }
         *       },
         *       "entry_values": [
         *         1.5,
         *         1.75,
         *         2,
         *         2.25,
         *         2.5
         *       ],
         *       "exit_values": [
         *         0,
         *         0.25,
         *         0.5,
         *         0.75
         *       ]
         *     }
         */
        ThresholdGridRequest: {
            /** @description Configuración del par: la misma que en POST /api/backtest. include_test debe ser false y la división debe tener validación: la rejilla simula solo la validación, nunca la prueba. Sus umbrales (strategy.entry_z, exit_z y stop_z) son los «actuales»: el desempate del mayor Sharpe se inclina hacia ellos. */
            config: components["schemas"]["RunConfigIn"];
            /**
             * Entry Values
             * @description Valores de entrada |z|, en el orden en que se recorren: de 1 a 8, finitos, mayores que 0 y sin duplicados. Por defecto 1,5; 1,75; 2; 2,25; 2,5.
             */
            entry_values?: number[];
            /**
             * Exit Values
             * @description Valores de salida |z|: de 1 a 6, finitos, mayores o iguales que 0 y sin duplicados. Por defecto 0; 0,25; 0,5; 0,75.
             */
            exit_values?: number[];
            /**
             * Stop Values
             * @description Valores del stop en z: de 1 a 4, finitos, mayores que 0 y sin duplicados. Null (por defecto) = el stop actual de la estrategia. Como mucho 192 combinaciones (8 × 6 × 4).
             */
            stop_values?: number[] | null;
        };
        /**
         * ThresholdGridResult
         * @description Rejilla de umbrales sobre la VALIDACIÓN de un par (sección D.1, decisión H20). Solo
         *     propone: nunca cambia la estrategia. Con la estrategia bloqueada, ``strategy_allowed`` es
         *     false, ``blocking_causes`` dice por qué y ``cells`` está vacía.
         */
        ThresholdGridResult: {
            /**
             * Disclaimer
             * @description Aviso educativo obligatorio.
             * @default Herramienta educativa. No constituye asesoría de inversión. Resultados históricos y simulados no garantizan resultados futuros.
             */
            disclaimer?: string;
            /**
             * Synthetic
             * @description True si algún dato usado es SINTÉTICO.
             * @default false
             */
            synthetic?: boolean;
            /** @description HISTORICO o SINTETICO. */
            data_origin: components["schemas"]["DataOrigin"];
            /** @description Configuración evaluada y fijada (instantáneas, división congelada, semillas y hash), sin la prueba y SIN cambios: la rejilla nunca aplica unos umbrales. Su config_hash es el evaluated_config_hash del registro de procedencia. */
            config: components["schemas"]["RunConfig"];
            /**
             * Symbol A
             * @description Símbolo de la serie A.
             */
            symbol_a: string;
            /**
             * Symbol B
             * @description Símbolo de la serie B.
             */
            symbol_b: string;
            /**
             * Exec Symbol A
             * @description Instrumento ejecutable de A (proxy); null = se opera la propia serie.
             */
            exec_symbol_a?: string | null;
            /**
             * Exec Symbol B
             * @description Instrumento ejecutable de B (proxy); null = se opera la propia serie.
             */
            exec_symbol_b?: string | null;
            /** @description Estado del par (el mismo que en /pairs/analyze). */
            status: components["schemas"]["PairStatus"];
            /**
             * Status Label
             * @description Etiqueta del estado en español.
             */
            status_label: string;
            /**
             * Illustrative Only
             * @description True si el resultado es solo ilustrativo.
             */
            illustrative_only: boolean;
            /**
             * Illustrative Banner
             * @description Banner «solo ilustrativo».
             */
            illustrative_banner?: string | null;
            /**
             * Strategy Allowed
             * @description False si la estrategia está bloqueada para el par (p. ej. OU no válido o índice sin proxy ejecutable): entonces la rejilla no se calcula y cells está vacía.
             */
            strategy_allowed: boolean;
            /**
             * Blocking Causes
             * @description Por qué no se simula la estrategia (código y texto, las mismas causas que explica blocked_reason en POST /api/backtest). Vacía si la estrategia está permitida.
             */
            blocking_causes?: components["schemas"]["Cause"][];
            /** @description Rejilla evaluada: los valores en el orden enviado (null en stop_values = el stop actual de la estrategia). */
            grid: components["schemas"]["ThresholdGrid"];
            /**
             * Cells
             * @description Una celda por combinación, en el orden de la rejilla (entrada → salida → stop). Las que no cumplen salida < entrada < stop se omiten (omitted_code = UMBRALES_INCONSISTENTES) y no cuentan en K; las métricas son de la VALIDACIÓN.
             */
            cells?: components["schemas"]["ThresholdGridCell"][];
            /**
             * K Total
             * @description Combinaciones de la rejilla (evaluadas u omitidas).
             */
            k_total: number;
            /**
             * K Evaluated
             * @description K: combinaciones evaluadas (simuladas en la validación); 0 si está bloqueada.
             */
            k_evaluated: number;
            /** @description Umbrales actuales de la estrategia evaluada. */
            current: components["schemas"]["ThresholdCell"];
            /**
             * Current Index
             * @description Índice de la celda de los umbrales actuales; null si no están en la rejilla.
             */
            current_index?: number | null;
            /**
             * Highest Index
             * @description Índice de la celda con el mayor Sharpe de validación entre las que tienen al menos 10 operaciones cerradas; desempate por la menor distancia |Δentrada| + |Δsalida| + |Δstop| a los umbrales actuales y, a igual distancia, la primera en el orden de la rejilla. Null si ninguna celda llega a 10 operaciones. Es una propuesta, no un umbral «correcto».
             */
            highest_index?: number | null;
            /**
             * Highest Label
             * @description Nombre de la celda de highest_index (nunca «óptima»).
             * @default mayor Sharpe de validación en la rejilla
             */
            highest_label?: string;
            /**
             * Insufficient Label
             * @description Marca de las celdas con menos de 10 operaciones (muestra insuficiente).
             * @default n < 10
             */
            insufficient_label?: string;
            /**
             * Min Trades
             * @description Operaciones cerradas mínimas para que una celda pueda ser highest_index.
             * @default 10
             */
            min_trades?: number;
            /**
             * Sharpe Se
             * @description Error estándar aproximado del Sharpe anualizado: 1/√(años de validación) (MATEMATICAS §16.4).
             */
            sharpe_se?: number | null;
            /**
             * Expected Max K
             * @description E[máximo de K normales estándar independientes] (expected_max_normal(K); ≈ 1,87 con K = 20).
             */
            expected_max_k?: number | null;
            /**
             * Expected Max Null
             * @description Máximo del Sharpe esperado por azar si las K combinaciones fueran independientes: expected_max_k · sharpe_se. Las celdas vecinas están muy correlacionadas: es una cota superior orientativa.
             */
            expected_max_null?: number | null;
            /**
             * Validation Obs
             * @description Observaciones simuladas de la validación.
             */
            validation_obs?: number | null;
            /**
             * Validation Years
             * @description Años de validación (observaciones / periodos por año).
             */
            validation_years?: number | null;
            /**
             * Periods Per Year
             * @description Periodos por año (252 o 365).
             */
            periods_per_year?: number | null;
            /**
             * Validation Start
             * @description Primera fecha de la validación.
             */
            validation_start?: string | null;
            /**
             * Validation End
             * @description Última fecha de la validación (la rejilla no mira más allá).
             */
            validation_end?: string | null;
            /**
             * Error al preparar la validación
             * @description Por qué no se pudo preparar la simulación de la validación (si aplica).
             */
            validation_error?: string | null;
            /** @description Plantilla del registro de procedencia (threshold_tuning) sin la celda elegida: al aplicar una celda evaluada, el cliente lo completa con chosen = applied = esa celda y edited_after = false. Null si la estrategia está bloqueada o K = 0. */
            tuning_record?: components["schemas"]["ThresholdTuningTemplate"] | null;
            /**
             * Selection Bias Note
             * @description Aviso fijo de selección múltiple (D.2): para el diálogo de confirmación antes de usar unos umbrales.
             * @default Elegir el mayor de K resultados sobreajusta a la validación. Con K = 20 combinaciones y un error estándar del Sharpe de 0,92 (1,2 años de validación), el máximo esperado por azar, si las combinaciones fueran independientes, es ≈ 1,87 × 0,92 ≈ 1,7. Las celdas vecinas están muy correlacionadas, así que es una cota superior orientativa. La única medida honesta es la prueba de un estudio.
             */
            selection_bias_note?: string;
            /**
             * Notes
             * @description Avisos del servidor, en orden: selección múltiple con las cifras de esta rejilla, procedencia (par elegido en un ranking: el sesgo se acumula; familia del ranking; umbrales de una rejilla anterior), combinaciones omitidas, ninguna celda con 10 operaciones y que la rejilla nunca aplica nada. Con la estrategia bloqueada, «La rejilla no se calcula: la estrategia está bloqueada para este par.» y la procedencia.
             */
            notes?: string[];
            /**
             * Note
             * @description Cómo leer la rejilla.
             * @default Cada celda simula la VALIDACIÓN con esos umbrales y los parámetros estimados en formación (el z no cambia entre celdas); la prueba nunca se simula. Las celdas siguen el orden de la rejilla (entrada → salida → stop, cada lista en el orden enviado). La celda señalada es el «mayor Sharpe de validación en la rejilla» entre las que tienen al menos 10 operaciones cerradas, no un umbral «correcto»: elegirla sobreajusta a la validación. La rejilla no aplica nada; usar unos umbrales es una decisión tuya, que queda registrada como procedencia de los umbrales.
             */
            note?: string;
            /**
             * Metric Help
             * @description Ayuda de una línea por métrica de las celdas.
             */
            metric_help?: {
                [key: string]: string;
            };
        };
        /**
         * ThresholdTuningRecord
         * @description Procedencia de unos umbrales elegidos con la rejilla de la VALIDACIÓN (decisiones H20 y
         *     H33). Es un registro, no un parámetro: no forma parte del hash. Sigue a los umbrales, no al
         *     par: nombra el par en el que se ajustaron, y la validación de ese par queda optimista.
         */
        ThresholdTuningRecord: {
            /**
             * K Evaluated
             * @description K: combinaciones de umbrales evaluadas en la rejilla (como mucho 192)
             */
            k_evaluated: number;
            /**
             * Entry Values
             * @description Valores de entrada de la rejilla, en el orden enviado
             */
            entry_values: number[];
            /**
             * Exit Values
             * @description Valores de salida de la rejilla, en el orden enviado
             */
            exit_values: number[];
            /**
             * Stop Values
             * @description Valores del stop de la rejilla; null = se usó el stop de la estrategia
             */
            stop_values?: number[] | null;
            /** @description Celda de la rejilla elegida por el usuario */
            chosen: components["schemas"]["ThresholdCell"];
            /** @description Umbrales de la estrategia antes de aplicarla */
            previous: components["schemas"]["ThresholdCell"];
            /**
             * Evaluated Config Hash
             * @description Hash de la configuración con la que se calculó la rejilla
             */
            evaluated_config_hash: string;
            /**
             * Pair Key
             * @description Identidad del par en el que se ajustaron los umbrales (proveedor:símbolo)
             */
            pair_key: string;
            /**
             * Pair Label
             * @description Nombre del par en el que se ajustaron los umbrales, p. ej. «KO/PEP»
             */
            pair_label: string;
            /** @description Umbrales aplicados a la estrategia */
            applied: components["schemas"]["ThresholdCell"];
            /**
             * Edited After
             * @description True si los umbrales se editaron a mano después de aplicarlos
             * @default false
             */
            edited_after?: boolean;
        };
        /**
         * ThresholdTuningRecordIn
         * @description Procedencia de unos umbrales elegidos con la rejilla de la VALIDACIÓN (H20 y H33).
         */
        ThresholdTuningRecordIn: {
            /**
             * K Evaluated
             * @description K: combinaciones de umbrales evaluadas en la rejilla (como mucho 192)
             */
            k_evaluated: number;
            /**
             * Entry Values
             * @description Valores de entrada de la rejilla, en el orden enviado
             */
            entry_values: number[];
            /**
             * Exit Values
             * @description Valores de salida de la rejilla, en el orden enviado
             */
            exit_values: number[];
            /**
             * Stop Values
             * @description Valores del stop de la rejilla; null = se usó el stop de la estrategia
             */
            stop_values?: number[] | null;
            /** @description Celda de la rejilla elegida por el usuario */
            chosen: components["schemas"]["ThresholdCellIn"];
            /** @description Umbrales de la estrategia antes de aplicarla */
            previous: components["schemas"]["ThresholdCellIn"];
            /**
             * Evaluated Config Hash
             * @description Hash de la configuración con la que se calculó la rejilla
             */
            evaluated_config_hash: string;
            /**
             * Pair Key
             * @description Identidad del par en el que se ajustaron los umbrales (proveedor:símbolo)
             */
            pair_key: string;
            /**
             * Pair Label
             * @description Nombre del par en el que se ajustaron los umbrales, p. ej. «KO/PEP»
             */
            pair_label: string;
            /** @description Umbrales aplicados a la estrategia */
            applied: components["schemas"]["ThresholdCellIn"];
            /**
             * Edited After
             * @description True si los umbrales se editaron a mano después de aplicarlos
             * @default false
             */
            edited_after?: boolean;
        };
        /**
         * ThresholdTuningTemplate
         * @description Registro de procedencia de la rejilla sin la celda elegida (H20, H33): al aplicar una celda
         *     se completa con ``record(celda)``, que da el ``ThresholdTuningRecord`` de ``RunConfig``.
         */
        ThresholdTuningTemplate: {
            /**
             * K Evaluated
             * @description K: combinaciones evaluadas
             */
            k_evaluated: number;
            /**
             * Entry Values
             * @description Valores de entrada de la rejilla
             */
            entry_values: number[];
            /**
             * Exit Values
             * @description Valores de salida de la rejilla
             */
            exit_values: number[];
            /**
             * Stop Values
             * @description Valores del stop; null = el stop de la estrategia
             */
            stop_values?: number[] | null;
            /** @description Umbrales de la estrategia evaluada */
            previous: components["schemas"]["ThresholdCell"];
            /**
             * Evaluated Config Hash
             * @description Hash de la configuración evaluada
             */
            evaluated_config_hash: string;
            /**
             * Pair Key
             * @description Identidad del par (proveedor:símbolo de A y B)
             */
            pair_key: string;
            /**
             * Pair Label
             * @description Nombre del par, p. ej. «KO/PEP»
             */
            pair_label: string;
        };
        /**
         * Trade
         * @description Operación del backtest (las dos piernas), con su PnL y sus costes.
         */
        Trade: {
            /**
             * Trade Id
             * @description Número de la operación dentro del segmento.
             */
            trade_id: number;
            /** @description «largo_spread» (largo A, corto β·B) o «corto_spread» (corto A, largo β·B). */
            side: components["schemas"]["Side"];
            /**
             * Entry Signal Date
             * Format: date
             * @description Fecha de la señal de entrada (cierre de t).
             */
            entry_signal_date: string;
            /**
             * Entry Date
             * Format: date
             * @description Fecha de ejecución de la entrada (cierre de t+1).
             */
            entry_date: string;
            /**
             * Entry Z
             * @description z en el cierre de la señal de entrada.
             */
            entry_z: number;
            /**
             * Exit Signal Date
             * @description Fecha de la señal de salida (null si sigue abierta).
             */
            exit_signal_date?: string | null;
            /**
             * Exit Date
             * @description Fecha de ejecución de la salida (null si sigue abierta).
             */
            exit_date?: string | null;
            /**
             * Exit Z
             * @description z en el cierre de la señal de salida.
             */
            exit_z?: number | null;
            /** @description Condición de salida aplicada (según la prioridad de la sección 7.5). */
            exit_reason?: components["schemas"]["ExitReason"] | null;
            /**
             * Active Exit Conditions
             * @description Todas las condiciones de salida activas en la señal.
             * @default []
             */
            active_exit_conditions?: components["schemas"]["ExitReason"][];
            /**
             * Bars Held
             * @description Días de negociación con la posición abierta.
             * @default 0
             */
            bars_held?: number;
            /**
             * Q Y
             * @description Cantidad de la pierna A (positiva = larga, negativa = corta).
             */
            q_y: number;
            /**
             * Q X
             * @description Cantidad de la pierna B (positiva = larga, negativa = corta).
             */
            q_x: number;
            /**
             * Price Y Entry
             * @description Precio de ejecución de la pierna A en la entrada.
             */
            price_y_entry: number;
            /**
             * Price X Entry
             * @description Precio de ejecución de la pierna B en la entrada.
             */
            price_x_entry: number;
            /**
             * Price Y Exit
             * @description Precio de ejecución de la pierna A en la salida.
             */
            price_y_exit?: number | null;
            /**
             * Price X Exit
             * @description Precio de ejecución de la pierna B en la salida.
             */
            price_x_exit?: number | null;
            /**
             * Gross Pnl
             * @description PnL bruto de la operación (antes de costes).
             * @default 0
             */
            gross_pnl?: number;
            /**
             * Commission
             * @description Comisiones pagadas.
             * @default 0
             */
            commission?: number;
            /**
             * Slippage
             * @description Coste de bid-ask / slippage.
             * @default 0
             */
            slippage?: number;
            /**
             * Borrow
             * @description Coste de préstamo de los cortos.
             * @default 0
             */
            borrow?: number;
            /**
             * Financing
             * @description Coste de financiación del apalancamiento.
             * @default 0
             */
            financing?: number;
            /**
             * Total Costs
             * @description Costes totales de la operación.
             * @default 0
             */
            total_costs?: number;
            /**
             * Net Pnl
             * @description PnL neto = bruto − costes.
             * @default 0
             */
            net_pnl?: number;
            /**
             * Return On Capital
             * @description PnL neto / capital inicial del par.
             * @default 0
             */
            return_on_capital?: number;
            /**
             * Notional Traded
             * @description Nocional operado (entrada, salida y ajustes).
             * @default 0
             */
            notional_traded?: number;
            /**
             * Open At End
             * @description True si la operación seguía abierta al final del segmento.
             * @default false
             */
            open_at_end?: boolean;
        };
        /**
         * TradeRebalance
         * @description Rebalanceos de una operación con β recalibrado (incluidas las que no tuvieron).
         */
        TradeRebalance: {
            /**
             * Trade Id
             * @description Operación
             */
            trade_id: number;
            /**
             * N Rebalances
             * @description Rebalanceos de β ejecutados durante la operación
             */
            n_rebalances: number;
            /**
             * Commission
             * @description Comisión de esos rebalanceos
             */
            commission: number;
            /**
             * Slippage
             * @description Slippage de esos rebalanceos
             */
            slippage: number;
            /**
             * Costs
             * @description Comisión + slippage de esos rebalanceos
             */
            costs: number;
            /**
             * Entry Tramo
             * @description Tramo de la señal de entrada
             */
            entry_tramo: number;
            /**
             * Max Holding Bars
             * @description Tiempo máximo de la operación, con la vida media del tramo de entrada
             */
            max_holding_bars: number;
        };
        /**
         * UnitRootTest
         * @description Prueba de raíz unitaria (ADF) o de estacionariedad (KPSS).
         */
        UnitRootTest: {
            /**
             * Test
             * @description Prueba: «ADF» (H0: raíz unitaria) o «KPSS» (H0: estacionaria).
             * @enum {string}
             */
            test: "ADF" | "KPSS";
            /**
             * Series
             * @description Serie probada: «niveles» o «diferencias».
             * @enum {string}
             */
            series: "niveles" | "diferencias";
            /**
             * Statistic
             * @description Estadístico de la prueba.
             */
            statistic: number;
            /**
             * Pvalue
             * @description p-value.
             */
            pvalue: number;
            /**
             * Pvalue Bound
             * @description «exacto», o «menor_que»/«mayor_que» si el p-value de KPSS está fuera de la tabla (es una cota).
             * @default exacto
             * @enum {string}
             */
            pvalue_bound?: "exacto" | "menor_que" | "mayor_que";
            /**
             * Lags
             * @description Rezagos usados.
             */
            lags: number;
            /**
             * Nobs
             * @description Observaciones usadas.
             */
            nobs: number;
            /**
             * Regression
             * @description Términos deterministas (c = constante).
             * @default c
             */
            regression?: string;
            /**
             * Critical Values
             * @description Valores críticos (1 %, 5 %, 10 %).
             */
            critical_values: {
                [key: string]: number;
            };
            /**
             * Rejects Null
             * @description True si rechaza la hipótesis nula al nivel elegido.
             */
            rejects_null: boolean;
        };
        /**
         * UniverseCutDates
         * @description División común del universo (H3): rango del universo y fechas de corte.
         */
        UniverseCutDates: {
            /**
             * Universe Start
             * Format: date
             * @description Primera fecha común del universo
             */
            universe_start: string;
            /**
             * Train End
             * Format: date
             * @description Última fecha de la formación común
             */
            train_end: string;
            /**
             * Validation End
             * Format: date
             * @description Última fecha de la validación común
             */
            validation_end: string;
            /**
             * Universe End
             * Format: date
             * @description Última fecha común del universo (fin de la prueba)
             */
            universe_end: string;
        };
        /**
         * UniverseCutDatesIn
         * @description División común congelada del universo (H3): rango y fechas de corte.
         */
        UniverseCutDatesIn: {
            /**
             * Universe Start
             * Format: date
             * @description Primera fecha común del universo
             */
            universe_start: string;
            /**
             * Train End
             * Format: date
             * @description Última fecha de la formación común
             */
            train_end: string;
            /**
             * Validation End
             * Format: date
             * @description Última fecha de la validación común
             */
            validation_end: string;
            /**
             * Universe End
             * Format: date
             * @description Última fecha común del universo (fin de la prueba)
             */
            universe_end: string;
        };
        /**
         * UniverseGroupTruthOut
         * @description Verdad del generador sobre un grupo del universo SINTÉTICO.
         */
        UniverseGroupTruthOut: {
            /**
             * Key
             * @description Grupo (G1, G2, G3, LENTO, CNC o IND).
             */
            key: string;
            /**
             * Kind
             * @description Tipo del grupo (ver UniverseSeriesTruthOut.kind).
             * @enum {string}
             */
            kind: "cointegrado" | "correlado" | "independiente";
            /**
             * Symbols
             * @description Series del grupo.
             */
            symbols: string[];
            /**
             * Loadings
             * @description Cargas de las series, alineadas con «symbols» (null si no es cointegrado).
             */
            loadings: number[] | null;
            /**
             * Ou Lambda
             * @description λ real del OU idiosincrático (1/sesión; null si no es cointegrado).
             */
            ou_lambda: number | null;
            /**
             * Half Life
             * @description Vida media real ln 2/λ, en sesiones.
             */
            half_life: number | null;
            /**
             * Ou Sigma
             * @description σ real del OU idiosincrático.
             */
            ou_sigma: number | null;
            /**
             * Lesson
             * @description Qué enseña el grupo, en español.
             */
            lesson: string;
        };
        /**
         * UniverseRankConfig
         * @description Configuración reproducible del ranking (H8): contenido de ``ranking_config.json``.
         */
        UniverseRankConfig: {
            /**
             * Schema Version
             * @description Versión del esquema (1)
             * @default 1
             */
            schema_version?: number;
            /**
             * Series
             * @description Series del universo fijadas a su instantánea, en orden (proveedor, símbolo)
             */
            series: components["schemas"]["UniverseSeries"][];
            /** @description Configuración del análisis de cada par */
            analysis: components["schemas"]["AnalysisConfig"];
            /** @description Umbrales y parámetros iguales para todos */
            strategy: components["schemas"]["StrategyParams"];
            /** @description Costes de la validación */
            costs: components["schemas"]["CostParams"];
            /** @description Pesos del puntaje */
            weights: components["schemas"]["ScoreWeights"];
            /** @description División común del universo */
            cut_dates: components["schemas"]["UniverseCutDates"];
            /** @description HISTORICO o SINTETICO (si alguna serie lo es) */
            data_origin: components["schemas"]["DataOrigin"];
            /**
             * Code Version
             * @description Versión del código (fuera del hash)
             */
            code_version?: string | null;
            /**
             * Series Meta
             * @description Metadatos de las series usadas (fuera del hash)
             */
            series_meta?: components["schemas"]["SeriesMeta"][];
            /** @description Procedencia de los umbrales (fuera del hash) */
            threshold_tuning?: components["schemas"]["ThresholdTuningRecord"] | null;
            /**
             * Ranking Hash
             * @description SHA-256 de la identidad del ranking
             */
            ranking_hash?: string | null;
        };
        /**
         * UniverseRankConfigIn
         * @description Contenido de ranking_config.json (la forma EXACTA que exporta el laboratorio), para
         *     reproducir un ranking con POST /universe/rank/replay (decisión H29).
         */
        UniverseRankConfigIn: {
            /**
             * Schema Version
             * @description Versión del esquema de ranking_config.json (1). Otra → 400 RANKING_CONFIG_VERSION_DESCONOCIDA.
             * @default 1
             */
            schema_version?: number;
            /**
             * Series
             * @description Series del universo fijadas a su instantánea (snapshot_id), en orden (proveedor, símbolo). Sin instantánea → 400 RANKING_CONFIG_INVALIDO: la reproducción tiene que usar exactamente los mismos datos.
             */
            series: components["schemas"]["UniverseSeriesIn"][];
            /** @description Análisis de cada par (el del ranking original). */
            analysis: components["schemas"]["AnalysisConfigIn"];
            /** @description Umbrales y parámetros iguales para todos los pares. */
            strategy: components["schemas"]["StrategyParamsIn"];
            /** @description Costes de la validación de cada par. */
            costs: components["schemas"]["CostParamsIn"];
            /** @description Pesos del puntaje con los que se exportó el ranking. */
            weights: components["schemas"]["ScoreWeights"];
            /** @description División común CONGELADA: se usa tal cual, sin recalcularla, tras comprobar que coincide con las series fijadas (si no, error del trabajo DIVISION_INCOHERENTE). */
            cut_dates: components["schemas"]["UniverseCutDatesIn"];
            /** @description HISTORICO o SINTETICO (si alguna serie es sintética). */
            data_origin: components["schemas"]["DataOrigin"];
            /**
             * Code Version
             * @description Versión del código con la que se calculó (informativa: no interviene). Si es otra, el resultado lo avisa en sus notas.
             */
            code_version?: string | null;
            /**
             * Series Meta
             * @description Metadatos de las series usadas (informativos: no intervienen en el cálculo).
             */
            series_meta?: components["schemas"]["SeriesMeta"][];
            /** @description Procedencia de los umbrales (fuera del hash). */
            threshold_tuning?: components["schemas"]["ThresholdTuningRecordIn"] | null;
            /**
             * Ranking Hash
             * @description SHA-256 de la identidad del ranking. Se recalcula: si no coincide, 400 RANKING_CONFIG_HASH_DISTINTO (el archivo se modificó después de exportarlo).
             */
            ranking_hash?: string | null;
        };
        /**
         * UniverseRankExportRequest
         * @description Opciones de la exportación del ranking: pesos con los que ordenar y formato de los CSV.
         */
        UniverseRankExportRequest: {
            /** @description Pesos con los que ordenar el ZIP (null = los del cálculo). Con otros pesos el ZIP reordena las filas sin recalcular nada y lo dice en LEEME.txt; ranking_config.json guarda los pesos aplicados (y su hash cambia). Pesos no válidos → 400 PESOS_INVALIDOS. */
            weights?: components["schemas"]["ScoreWeights"] | null;
            /**
             * Excel Es
             * @description CSV para Excel en español: separador «;», coma decimal y UTF-8 con BOM. Por defecto, separador «,» y punto decimal.
             * @default false
             */
            excel_es?: boolean;
        };
        /**
         * UniverseRankRequest
         * @description Universo a clasificar (A.1): series, análisis, umbrales y costes iguales para todos los
         *     pares, y pesos del puntaje. Crea un trabajo en segundo plano de tipo «ranking».
         * @example {
         *       "series": [
         *         {
         *           "ref": {
         *             "end": "2021-12-31",
         *             "provider": "yahoo",
         *             "start": "2016-01-04",
         *             "symbol": "KO"
         *           }
         *         },
         *         {
         *           "ref": {
         *             "end": "2021-12-31",
         *             "provider": "yahoo",
         *             "start": "2016-01-04",
         *             "symbol": "PEP"
         *           }
         *         },
         *         {
         *           "ref": {
         *             "end": "2021-12-31",
         *             "provider": "yahoo",
         *             "start": "2016-01-04",
         *             "symbol": "XOM"
         *           }
         *         },
         *         {
         *           "ref": {
         *             "end": "2021-12-31",
         *             "provider": "yahoo",
         *             "start": "2016-01-04",
         *             "symbol": "CVX"
         *           }
         *         }
         *       ],
         *       "weights": {
         *         "calidad_ou": 0.15,
         *         "cointegracion": 0.25,
         *         "costes": 0.1,
         *         "estabilidad": 0.2,
         *         "validacion": 0.15,
         *         "vida_media": 0.15
         *       }
         *     }
         */
        UniverseRankRequest: {
            /**
             * Series
             * @description Series del universo (de 2 a 30; con n series hay n·(n−1)/2 pares y como mucho m = n·(n−1) pruebas en la familia). El orden no importa: los pares se forman en orden (proveedor, símbolo).
             */
            series: components["schemas"]["UniverseSeriesIn"][];
            /** @description Análisis de cada par, igual para todos. La dirección debe ser automática (null: en cada par se elige la de menor p sin ajustar), «fdr_family» debe ser null (la familia la crea el ranking con todos sus pares) y la división necesita validación mayor que 0 (el puntaje usa la validación). «fdr_q» sale en la cabecera, pero no decide. */
            analysis?: components["schemas"]["AnalysisConfigIn"];
            /** @description Umbrales y parámetros IGUALES para todos los pares (los de la validación de cada par). Se acepta la recalibración de β, con la misma regla para todos. */
            strategy?: components["schemas"]["StrategyParamsIn"];
            /** @description Costes de la validación de cada par (iguales para todos). */
            costs?: components["schemas"]["CostParamsIn"];
            /** @description Pesos del puntaje compuesto (seis pesos ≥ 0 que suman 1; no se normalizan). El puntaje ordena por evidencia estadística y calidad del modelo, nunca por PnL retrospectivo. */
            weights?: components["schemas"]["ScoreWeights"];
            /** @description Procedencia de los umbrales de «strategy» si salen de la rejilla de validación de un par: el resultado lo avisa (la validación de ese par es optimista). No forma parte del hash del ranking. Null si los umbrales no salen de una rejilla. */
            threshold_tuning?: components["schemas"]["ThresholdTuningRecordIn"] | null;
        };
        /**
         * UniverseSeries
         * @description Serie del universo y, si no es ejecutable (índice o futuro), su proxy ejecutable.
         */
        UniverseSeries: {
            /** @description Serie de análisis (proveedor, símbolo, instantánea, rango) */
            ref: components["schemas"]["SeriesRef"];
            /** @description Instrumento ejecutable de ESA serie (proxy); null = la propia serie */
            exec?: components["schemas"]["SeriesRef"] | null;
        };
        /**
         * UniverseSeriesIn
         * @description Serie del universo y, si no es ejecutable (índice o futuro), su proxy ejecutable.
         */
        UniverseSeriesIn: {
            /** @description Serie de análisis: proveedor, símbolo y rango (o instantánea de la caché). Cada serie aparece una sola vez en el universo (si no, UNIVERSO_DUPLICADO). */
            ref: components["schemas"]["SeriesRefIn"];
            /** @description Instrumento ejecutable (proxy) de ESA serie, para índices y futuros (p. ej. SPY para ^GSPC). Debe elegirse explícitamente: el laboratorio nunca sustituye un índice por su proxy en silencio. Null = la propia serie; si no es ejecutable, sus pares se analizan pero no se simulan (PROXY_REQUERIDO). */
            exec?: components["schemas"]["SeriesRefIn"] | null;
        };
        /**
         * UniverseSeriesTruthOut
         * @description Verdad del generador sobre una serie del universo SINTÉTICO.
         */
        UniverseSeriesTruthOut: {
            /**
             * Symbol
             * @description Símbolo de la serie (p. ej. «SINT-UNI-07»).
             */
            symbol: string;
            /**
             * Number
             * @description Número de la serie (de 1 a 14).
             */
            number: number;
            /**
             * Name
             * @description Nombre de la serie («SINTÉTICO — …»).
             */
            name: string;
            /**
             * Group
             * @description Grupo del generador (G1, G2, G3, LENTO, CNC o IND).
             */
            group: string;
            /**
             * Kind
             * @description Tipo del grupo: «cointegrado» (comparte una tendencia: cointegrada por construcción), «correlado» (rendimientos correlacionados sin cointegración) o «independiente» (paseo aleatorio propio).
             * @enum {string}
             */
            kind: "cointegrado" | "correlado" | "independiente";
            /**
             * Loading
             * @description Carga sobre la tendencia del grupo (null fuera de un grupo cointegrado).
             */
            loading: number | null;
        };
        /**
         * UniverseSplit
         * @description División común del universo con sus tamaños.
         */
        UniverseSplit: {
            /**
             * Universe Start
             * Format: date
             * @description Primera fecha común
             */
            universe_start: string;
            /**
             * Universe End
             * Format: date
             * @description Última fecha común
             */
            universe_end: string;
            /**
             * N Universe
             * @description Fechas comunes del universo
             */
            n_universe: number;
            /**
             * Train End
             * Format: date
             * @description Fin de la formación común
             */
            train_end: string;
            /**
             * Validation Start
             * @description Inicio de la validación común
             */
            validation_start: string | null;
            /**
             * Validation End
             * Format: date
             * @description Fin de la validación común
             */
            validation_end: string;
            /**
             * Test Start
             * @description Inicio de la prueba común (null si no hay)
             */
            test_start: string | null;
            /**
             * N Train
             * @description Fechas comunes de formación
             */
            n_train: number;
            /**
             * N Validation
             * @description Fechas comunes de validación
             */
            n_validation: number;
            /**
             * N Test
             * @description Fechas comunes de prueba (no se usan)
             */
            n_test: number;
        };
        /**
         * UniverseTruePairOut
         * @description Par cointegrado por construcción (dos series del mismo grupo cointegrado). A es la serie
         *     de número menor: log A = α + β·log B + S, con S un OU exacto.
         */
        UniverseTruePairOut: {
            /**
             * Symbol A
             * @description Serie A (la de número menor).
             */
            symbol_a: string;
            /**
             * Symbol B
             * @description Serie B.
             */
            symbol_b: string;
            /**
             * Group
             * @description Grupo cointegrado de las dos series.
             */
            group: string;
            /**
             * Ou Lambda
             * @description λ real del spread (1/sesión).
             */
            ou_lambda: number;
            /**
             * Half Life
             * @description Vida media real del spread (ln 2/λ, en sesiones).
             */
            half_life: number;
            /**
             * Beta A On B
             * @description β real de A sobre B (cociente de cargas).
             */
            beta_a_on_b: number;
            /**
             * Alpha A On B
             * @description α real de A sobre B.
             */
            alpha_a_on_b: number;
            /**
             * Sigma Eq A On B
             * @description σ de equilibrio real del spread de A sobre B.
             */
            sigma_eq_a_on_b: number;
            /**
             * Beta B On A
             * @description β real de B sobre A.
             */
            beta_b_on_a: number;
            /**
             * Alpha B On A
             * @description α real de B sobre A.
             */
            alpha_b_on_a: number;
            /**
             * Sigma Eq B On A
             * @description σ de equilibrio real del spread de B sobre A.
             */
            sigma_eq_b_on_a: number;
        };
        /**
         * ValidateRequest
         * @description Par a validar y parámetros del informe de validación.
         */
        ValidateRequest: {
            /** @description Serie A. */
            a: components["schemas"]["SeriesQueryIn"];
            /** @description Serie B. */
            b: components["schemas"]["SeriesQueryIn"];
            /**
             * @description Tipo de spread: «log» (por defecto) o «precio».
             * @default log
             */
            spread_type?: components["schemas"]["SpreadType"];
            /**
             * Min Train Obs
             * @description Mínimo de observaciones en formación (por defecto 500).
             * @default 500
             */
            min_train_obs?: number;
            /**
             * Train Fraction
             * @description Fracción de formación (por defecto 0,6).
             * @default 0.6
             */
            train_fraction?: number;
        };
        /**
         * ValidationIssueOut
         * @description Incidencia detectada al validar los datos.
         */
        ValidationIssueOut: {
            /**
             * Code
             * @description Código estable de la incidencia (p. ej. «DUPLICADOS», «MONEDA_DISTINTA»).
             */
            code: string;
            /** @description Severidad: «info», «advertencia» o «error». */
            severity: components["schemas"]["Severity"];
            /**
             * Message
             * @description Explicación en español.
             */
            message: string;
            /**
             * Symbol
             * @description Símbolo afectado (null si la incidencia es del par).
             */
            symbol?: string | null;
            /**
             * Dates
             * @description Fechas afectadas (AAAA-MM-DD).
             * @default []
             */
            dates?: string[];
            /**
             * Details
             * @description Datos adicionales de la incidencia.
             * @default {}
             */
            details?: {
                [key: string]: unknown;
            };
        };
        /**
         * ValidationOut
         * @description Informe de validación del par, con las series usadas y el aviso educativo.
         */
        ValidationOut: {
            /**
             * Series
             * @description Validación de cada serie.
             */
            series: components["schemas"]["SeriesValidationOut"][];
            /** @description Calendario del par: «bolsa», «cripto_7d» o «mixto» (siempre intersección). */
            calendar?: components["schemas"]["CalendarType"] | null;
            /**
             * N Aligned
             * @description Observaciones comunes a las dos series (intersección de fechas).
             * @default 0
             */
            n_aligned?: number;
            /**
             * N Train Estimate
             * @description Observaciones estimadas en la muestra de formación.
             * @default 0
             */
            n_train_estimate?: number;
            /**
             * Min Train Obs
             * @description Mínimo de observaciones exigido en formación.
             * @default 500
             */
            min_train_obs?: number;
            /**
             * Only In A
             * @description Fechas presentes solo en la serie A (no se rellenan).
             * @default 0
             */
            only_in_a?: number;
            /**
             * Only In B
             * @description Fechas presentes solo en la serie B (no se rellenan).
             * @default 0
             */
            only_in_b?: number;
            /**
             * Currency Mismatch
             * @description True si las monedas son distintas (bloquea el análisis en la v1).
             * @default false
             */
            currency_mismatch?: boolean;
            /**
             * Log Spread Allowed
             * @description False si hay precios ≤ 0 (el spread logarítmico exige precios > 0).
             * @default true
             */
            log_spread_allowed?: boolean;
            /**
             * Insufficient Data
             * @description True si la formación no alcanza el mínimo de observaciones.
             * @default false
             */
            insufficient_data?: boolean;
            /**
             * Blocked
             * @description True si el análisis queda bloqueado («⛔ Datos insuficientes»).
             * @default false
             */
            blocked?: boolean;
            /**
             * Issues
             * @description Todas las incidencias (de cada serie y del par).
             * @default []
             */
            issues?: components["schemas"]["ValidationIssueOut"][];
            /**
             * Status Message
             * @description Resumen en una frase, en español.
             * @default
             */
            status_message?: string;
            /**
             * Disclaimer
             * @description Aviso educativo obligatorio.
             * @default Herramienta educativa. No constituye asesoría de inversión. Resultados históricos y simulados no garantizan resultados futuros.
             */
            disclaimer?: string;
            /**
             * Synthetic
             * @description True si alguna serie es SINTÉTICA.
             * @default false
             */
            synthetic?: boolean;
            /**
             * Series Meta
             * @description Metadatos de las series validadas (A y B), con su snapshot_id.
             */
            series_meta?: components["schemas"]["SeriesMetaOut"][];
        };
        /**
         * ValidationReportOut
         * @description Informe de validación de datos de un par (sección 2.3).
         */
        ValidationReportOut: {
            /**
             * Series
             * @description Validación de cada serie.
             */
            series: components["schemas"]["SeriesValidationOut"][];
            /** @description Calendario del par: «bolsa», «cripto_7d» o «mixto» (siempre intersección). */
            calendar?: components["schemas"]["CalendarType"] | null;
            /**
             * N Aligned
             * @description Observaciones comunes a las dos series (intersección de fechas).
             * @default 0
             */
            n_aligned?: number;
            /**
             * N Train Estimate
             * @description Observaciones estimadas en la muestra de formación.
             * @default 0
             */
            n_train_estimate?: number;
            /**
             * Min Train Obs
             * @description Mínimo de observaciones exigido en formación.
             * @default 500
             */
            min_train_obs?: number;
            /**
             * Only In A
             * @description Fechas presentes solo en la serie A (no se rellenan).
             * @default 0
             */
            only_in_a?: number;
            /**
             * Only In B
             * @description Fechas presentes solo en la serie B (no se rellenan).
             * @default 0
             */
            only_in_b?: number;
            /**
             * Currency Mismatch
             * @description True si las monedas son distintas (bloquea el análisis en la v1).
             * @default false
             */
            currency_mismatch?: boolean;
            /**
             * Log Spread Allowed
             * @description False si hay precios ≤ 0 (el spread logarítmico exige precios > 0).
             * @default true
             */
            log_spread_allowed?: boolean;
            /**
             * Insufficient Data
             * @description True si la formación no alcanza el mínimo de observaciones.
             * @default false
             */
            insufficient_data?: boolean;
            /**
             * Blocked
             * @description True si el análisis queda bloqueado («⛔ Datos insuficientes»).
             * @default false
             */
            blocked?: boolean;
            /**
             * Issues
             * @description Todas las incidencias (de cada serie y del par).
             * @default []
             */
            issues?: components["schemas"]["ValidationIssueOut"][];
            /**
             * Status Message
             * @description Resumen en una frase, en español.
             * @default
             */
            status_message?: string;
        };
        /**
         * ValidationSummary
         * @description Resumen de la validación simulada de un par clasificado (nunca la prueba).
         */
        ValidationSummary: {
            /**
             * Sharpe
             * @description Sharpe de validación (null sin variación)
             */
            sharpe: number | null;
            /**
             * N Trades
             * @description Operaciones cerradas en validación
             */
            n_trades: number;
            /**
             * Net Pnl
             * @description PnL neto de validación (informativo; no ordena)
             */
            net_pnl: number;
            /**
             * Total Costs
             * @description Costes totales de validación
             */
            total_costs: number;
            /**
             * Insufficient Sample
             * @description True si hay menos de 10 operaciones
             */
            insufficient_sample: boolean;
            /**
             * Recalibration Valid
             * @description Con β recalibrado: tramos de la recalibración válidos en la validación (H67); null con β fijo
             */
            recalibration_valid?: number | null;
            /**
             * Recalibration Segments
             * @description Con β recalibrado: tramos de la recalibración en la validación; null con β fijo
             */
            recalibration_segments?: number | null;
        };
        /**
         * WalkForwardAggregateOut
         * @description Agregado del avance: los tramos de evaluación uno tras otro, cada uno con el capital
         *     inicial, y la curva aditiva capital inicial + Σ PnL neto (decisiones H16 y H30).
         */
        WalkForwardAggregateOut: {
            /** @description Serie diaria de todos los tramos de evaluación, en columnas: date, z, state, q_y, q_x, price_y, price_x, pnl_gross, cost_commission, cost_slippage, cost_borrow, cost_financing, cost_total, pnl_net, equity, gross_exposure, net_exposure, leverage, realized_cum, unrealized, trade_id, event; además ventana, dependiente, independiente (la dirección puede cambiar de una ventana a otra) y drawdown, drawdown_capital (caída desde el máximo, en moneda y como fracción del capital inicial). equity es la curva aditiva; trade_id es el número global; un tramo sin operar aporta días con PnL 0. */
            daily: components["schemas"]["ColumnsOut"];
            /**
             * Trades
             * @description Operaciones de todos los tramos, con número global.
             */
            trades?: components["schemas"]["WalkForwardTradeOut"][];
            /**
             * Events
             * @description Eventos del motor de todos los tramos (details.ventana dice de cuál).
             */
            events?: components["schemas"]["Event"][];
            /** @description Métricas del agregado (H30): rendimiento diario = PnL neto / capital inicial, retorno anualizado aritmético y Sharpe sin capitalizar. */
            metrics: components["schemas"]["AggregateMetrics"];
            /**
             * Metric Help
             * @description Ayuda de una línea por métrica del agregado.
             */
            metric_help?: {
                [key: string]: string;
            };
            /**
             * Gross Pnl
             * @description Suma del PnL bruto de los tramos.
             */
            gross_pnl: number;
            /**
             * Total Costs
             * @description Suma de los costes de los tramos.
             */
            total_costs: number;
            /**
             * Net Pnl
             * @description Suma del PnL neto de los tramos.
             */
            net_pnl: number;
            /**
             * N Windows Traded
             * @description Ventanas que operaron.
             */
            n_windows_traded: number;
            /**
             * N Windows Not Traded
             * @description Ventanas sin operar.
             */
            n_windows_not_traded: number;
        };
        /**
         * WalkForwardExportRequest
         * @description Exportación del avance por ventanas: la misma petición que POST /walkforward y el formato
         *     de los CSV.
         * @example {
         *       "config": {
         *         "pair": {
         *           "a": {
         *             "end": "2021-12-31",
         *             "provider": "yahoo",
         *             "start": "2016-01-04",
         *             "symbol": "KO"
         *           },
         *           "b": {
         *             "end": "2021-12-31",
         *             "provider": "yahoo",
         *             "start": "2016-01-04",
         *             "symbol": "PEP"
         *           }
         *         },
         *         "strategy": {
         *           "entry_z": 2,
         *           "exit_z": 0.5,
         *           "stop_z": 3.5
         *         }
         *       }
         *     }
         */
        WalkForwardExportRequest: {
            /** @description Configuración base del par: la misma que en POST /api/backtest. Las ventanas recorren solo formación y validación de su división (o todos los datos si la fracción de prueba es 0); include_test debe ser false, la recalibración de β debe ser null y analysis.min_train_obs y analysis.stability_window no pueden superar 504. El avance_config.json exportado se puede enviar tal cual: su clave informativa avance_por_ventanas se admite solo con 504, 126 y 126, y no se lee. */
            config: components["schemas"]["RunConfigIn"];
            /**
             * Excel Es
             * @description CSV para Excel en español: separador «;», coma decimal y UTF-8 con BOM. Por defecto, separador «,» y punto decimal.
             * @default false
             */
            excel_es?: boolean;
        };
        /**
         * WalkForwardRange
         * @description Rango del avance: formación + validación (o todos los datos sin prueba).
         */
        WalkForwardRange: {
            /**
             * Start
             * Format: date
             * @description Primera fecha del rango mostrado
             */
            start: string;
            /**
             * End
             * Format: date
             * @description Última fecha del rango (final de la validación)
             */
            end: string;
            /**
             * N Obs
             * @description Observaciones comunes del par en el rango
             */
            n_obs: number;
            /**
             * N Unused Start
             * @description Observaciones más antiguas sin usar (r)
             */
            n_unused_start: number;
            /**
             * Unused Start
             * @description Primera fecha sin usar (null si r = 0)
             */
            unused_start?: string | null;
            /**
             * Unused End
             * @description Última fecha sin usar (null si r = 0)
             */
            unused_end?: string | null;
        };
        /**
         * WalkForwardRequest
         * @description Avance por ventanas de un par: la configuración base (sección B). Las ventanas son fijas:
         *     504 observaciones de estimación y 126 de evaluación, con paso 126 (decisión H13).
         * @example {
         *       "config": {
         *         "pair": {
         *           "a": {
         *             "end": "2021-12-31",
         *             "provider": "yahoo",
         *             "start": "2016-01-04",
         *             "symbol": "KO"
         *           },
         *           "b": {
         *             "end": "2021-12-31",
         *             "provider": "yahoo",
         *             "start": "2016-01-04",
         *             "symbol": "PEP"
         *           }
         *         },
         *         "strategy": {
         *           "entry_z": 2,
         *           "exit_z": 0.5,
         *           "stop_z": 3.5
         *         }
         *       }
         *     }
         */
        WalkForwardRequest: {
            /** @description Configuración base del par: la misma que en POST /api/backtest. Las ventanas recorren solo formación y validación de su división (o todos los datos si la fracción de prueba es 0); include_test debe ser false, la recalibración de β debe ser null y analysis.min_train_obs y analysis.stability_window no pueden superar 504. El avance_config.json exportado se puede enviar tal cual: su clave informativa avance_por_ventanas se admite solo con 504, 126 y 126, y no se lee. */
            config: components["schemas"]["RunConfigIn"];
        };
        /**
         * WalkForwardResult
         * @description Resultado del avance por ventanas de un par (sección B.6), en GET /api/jobs/{job_id} →
         *     result cuando kind = «avance_por_ventanas». Cada ventana re-estima la dirección, α, β y el
         *     OU con sus 504 observaciones de estimación y simula el tramo de evaluación siguiente (126)
         *     con esos parámetros. Recorre solo formación y validación: el periodo reservado a los
         *     estudios no se usa.
         */
        WalkForwardResult: {
            /**
             * Disclaimer
             * @description Aviso educativo obligatorio.
             * @default Herramienta educativa. No constituye asesoría de inversión. Resultados históricos y simulados no garantizan resultados futuros.
             */
            disclaimer?: string;
            /**
             * Synthetic
             * @description True si algún dato usado es SINTÉTICO.
             * @default false
             */
            synthetic?: boolean;
            /**
             * @description Tipo de resultado: siempre «avance_por_ventanas». Distingue este resultado de los demás en JobOut.result (decisión H12). (enum property replaced by openapi-typescript)
             * @enum {string}
             */
            kind: "avance_por_ventanas";
            /** @description HISTORICO o SINTETICO. */
            data_origin: components["schemas"]["DataOrigin"];
            /** @description Configuración base fijada (instantáneas, división congelada, semillas y hash): reenviarla a POST /api/walkforward reproduce el avance. No lleva los tamaños de ventana: son fijos. */
            config: components["schemas"]["RunConfig"];
            /**
             * Symbol A
             * @description Símbolo de la serie A.
             */
            symbol_a: string;
            /**
             * Symbol B
             * @description Símbolo de la serie B.
             */
            symbol_b: string;
            /**
             * Exec Symbol A
             * @description Instrumento ejecutable de A (proxy); null = se opera la propia serie.
             */
            exec_symbol_a?: string | null;
            /**
             * Exec Symbol B
             * @description Instrumento ejecutable de B (proxy); null = se opera la propia serie.
             */
            exec_symbol_b?: string | null;
            /**
             * Estimation Obs
             * @description Observaciones de cada ventana de estimación (fijo: 504).
             * @default 504
             */
            estimation_obs?: number;
            /**
             * Evaluation Obs
             * @description Observaciones de cada tramo de evaluación (fijo: 126).
             * @default 126
             */
            evaluation_obs?: number;
            /**
             * Step
             * @description Paso entre ventanas (= 126: tramos sin solapes).
             * @default 126
             */
            step?: number;
            /** @description División de la configuración: el rango termina al final de su validación. */
            split: components["schemas"]["SampleSplit"];
            /** @description Rango que recorren las ventanas: formación + validación (o todos los datos si la fracción de prueba es 0), y las observaciones más antiguas que no se usan. */
            range: components["schemas"]["WalkForwardRange"];
            /** @description Calendario efectivo del par. */
            calendar: components["schemas"]["CalendarType"];
            /**
             * Time Unit
             * @description Unidad de tiempo del OU y de la vida media.
             */
            time_unit: string;
            /**
             * Periods Per Year
             * @description Periodos por año para anualizar (252 o 365).
             */
            periods_per_year: number;
            /**
             * Initial Capital
             * @description Capital inicial con que empieza cada ventana.
             */
            initial_capital: number;
            /**
             * Windows
             * @description Ventanas, de la más antigua a la última.
             */
            windows: components["schemas"]["WalkForwardWindowOut"][];
            /** @description Agregado de todos los tramos. */
            aggregate: components["schemas"]["WalkForwardAggregateOut"];
            /**
             * Notes
             * @description Avisos obligatorios del avance: rango (el periodo de prueba sigue reservado), potencia con 504 observaciones, reutilización de la selección, observaciones sin usar, z móvil, familia del ranking no aplicada, datos SINTÉTICOS y procedencia.
             */
            notes?: string[];
            /**
             * Note
             * @description Cómo leer el avance por ventanas.
             * @default Cada ventana decide con sus 504 observaciones de estimación: vuelve a elegir la dirección (salvo que la configuración la fije) y re-estima α, β, el spread y el OU. El tramo de evaluación siguiente (126 observaciones) se simula con esos parámetros fijos: ningún dato del tramo interviene en la decisión. Cada tramo empieza sin posición y con el capital inicial y cierra la posición abierta su último día (motivo «fin de ventana»); la curva agregada suma el PnL neto de los tramos sin reinvertir. Una ventana sin operar dice por qué y aporta días con PnL 0.
             */
            note?: string;
            /**
             * Metric Help
             * @description Ayuda de una línea por métrica de cada tramo (windows[].metrics).
             */
            metric_help?: {
                [key: string]: string;
            };
            /**
             * Execution Convention
             * @description Convención t → t+1.
             * @default La señal se calcula con el cierre del día t usando solo información disponible hasta t, y se ejecuta al cierre del día t+1 (siguiente observación disponible). Con datos diarios no se afirma ninguna ejecución intradía.
             */
            execution_convention?: string;
        };
        /**
         * WalkForwardTradeOut
         * @description Operación del avance por ventanas: número global, su ventana y los símbolos de la
         *     dirección de esa ventana (decisión H16).
         */
        WalkForwardTradeOut: {
            /**
             * Trade Id
             * @description Número GLOBAL de la operación en el avance: las operaciones de las ventanas anteriores más su número dentro del tramo (local_trade_id). Es el número de la columna trade_id del diario y de los eventos.
             */
            trade_id: number;
            /** @description «largo_spread» (largo y, corto β·x) o «corto_spread» (corto y, largo β·x), con las piernas y y x de SU ventana. */
            side: components["schemas"]["Side"];
            /**
             * Entry Signal Date
             * Format: date
             * @description Fecha de la señal de entrada (cierre de t).
             */
            entry_signal_date: string;
            /**
             * Entry Date
             * Format: date
             * @description Fecha de ejecución de la entrada (cierre de t+1).
             */
            entry_date: string;
            /**
             * Entry Z
             * @description z en el cierre de la señal de entrada, con μ y σ_eq de la ventana de estimación.
             */
            entry_z: number;
            /**
             * Exit Signal Date
             * @description Fecha de la señal de salida.
             */
            exit_signal_date?: string | null;
            /**
             * Exit Date
             * @description Fecha de ejecución de la salida: como muy tarde, el último día del tramo.
             */
            exit_date?: string | null;
            /**
             * Exit Z
             * @description z en el cierre de la señal de salida.
             */
            exit_z?: number | null;
            /** @description Condición de salida aplicada (prioridad de la sección 7.5); «fin_de_ventana» si la posición se cerró al acabar el tramo de evaluación. */
            exit_reason?: components["schemas"]["ExitReason"] | null;
            /**
             * Active Exit Conditions
             * @description Todas las condiciones de salida activas en la señal.
             * @default []
             */
            active_exit_conditions?: components["schemas"]["ExitReason"][];
            /**
             * Bars Held
             * @description Observaciones con la posición abierta.
             * @default 0
             */
            bars_held?: number;
            /**
             * Q Y
             * @description Cantidad de la pierna y: la ejecutable de la serie dependiente de ESTA ventana (ver «dependiente»; la dirección puede cambiar entre ventanas). Positiva = larga.
             */
            q_y: number;
            /**
             * Q X
             * @description Cantidad de la pierna x: la de la serie independiente de esta ventana.
             */
            q_x: number;
            /**
             * Price Y Entry
             * @description Precio de ejecución de la pierna y en la entrada.
             */
            price_y_entry: number;
            /**
             * Price X Entry
             * @description Precio de ejecución de la pierna x en la entrada.
             */
            price_x_entry: number;
            /**
             * Price Y Exit
             * @description Precio de ejecución de la pierna y en la salida.
             */
            price_y_exit?: number | null;
            /**
             * Price X Exit
             * @description Precio de ejecución de la pierna x en la salida.
             */
            price_x_exit?: number | null;
            /**
             * Gross Pnl
             * @description PnL bruto de la operación (antes de costes).
             * @default 0
             */
            gross_pnl?: number;
            /**
             * Commission
             * @description Comisiones pagadas.
             * @default 0
             */
            commission?: number;
            /**
             * Slippage
             * @description Coste de bid-ask / slippage.
             * @default 0
             */
            slippage?: number;
            /**
             * Borrow
             * @description Coste de préstamo de los cortos.
             * @default 0
             */
            borrow?: number;
            /**
             * Financing
             * @description Coste de financiación del apalancamiento.
             * @default 0
             */
            financing?: number;
            /**
             * Total Costs
             * @description Costes totales de la operación.
             * @default 0
             */
            total_costs?: number;
            /**
             * Net Pnl
             * @description PnL neto = bruto − costes.
             * @default 0
             */
            net_pnl?: number;
            /**
             * Return On Capital
             * @description PnL neto / capital inicial (cada ventana empieza con el mismo capital).
             * @default 0
             */
            return_on_capital?: number;
            /**
             * Notional Traded
             * @description Nocional operado (entrada, salida y ajustes).
             * @default 0
             */
            notional_traded?: number;
            /**
             * Open At End
             * @description Siempre false: cada tramo de evaluación cierra su posición el último día.
             * @default false
             */
            open_at_end?: boolean;
            /**
             * Ventana
             * @description Ventana k a la que pertenece la operación
             */
            ventana: number;
            /**
             * Dependiente
             * @description Símbolo dependiente (y) de la ventana
             */
            dependiente?: string | null;
            /**
             * Independiente
             * @description Símbolo independiente (x) de la ventana
             */
            independiente?: string | null;
            /**
             * Local Trade Id
             * @description Número de la operación dentro de su tramo
             */
            local_trade_id: number;
        };
        /**
         * WalkForwardWindowOut
         * @description Una ventana del avance: la ventana de estimación k (504 observaciones con las que se
         *     decide) y el tramo de evaluación k (las 126 siguientes, simuladas con los parámetros ya
         *     estimados). Con el OU no válido no hay λ, μ, σ_eq ni vida media.
         */
        WalkForwardWindowOut: {
            /**
             * K
             * @description Número de la ventana (1 = la más antigua).
             */
            k: number;
            /**
             * Estimation Label
             * @description Nombre de la estimación: «Ventana de estimación k».
             */
            estimation_label: string;
            /**
             * Evaluation Label
             * @description Nombre del tramo: «Tramo de evaluación k».
             */
            evaluation_label: string;
            /**
             * Estimation Start
             * Format: date
             * @description Primera fecha de la ventana de estimación.
             */
            estimation_start: string;
            /**
             * Estimation End
             * Format: date
             * @description Última fecha de la ventana de estimación.
             */
            estimation_end: string;
            /**
             * Evaluation Start
             * Format: date
             * @description Primera fecha del tramo de evaluación.
             */
            evaluation_start: string;
            /**
             * Evaluation End
             * Format: date
             * @description Última fecha del tramo de evaluación.
             */
            evaluation_end: string;
            /**
             * N Estimation
             * @description Observaciones de la ventana de estimación (504).
             */
            n_estimation: number;
            /**
             * N Evaluation
             * @description Observaciones del tramo de evaluación (126).
             */
            n_evaluation: number;
            /** @description Dirección de Engle–Granger de ESTA ventana: la de menor p sin ajustar, elegida de nuevo en cada ventana salvo que la configuración la fije. Null si la ventana no llegó a Engle–Granger y la dirección es automática. */
            direction?: components["schemas"]["Direction"] | null;
            /**
             * Dependent
             * @description Símbolo dependiente (y) de la ventana: puede cambiar de una ventana a otra (null sin dirección).
             */
            dependent?: string | null;
            /**
             * Independent
             * @description Símbolo independiente (x) de la ventana (null sin dirección).
             */
            independent?: string | null;
            /** @description Estado de la ventana, con la corrección por pruebas múltiples de sus dos direcciones (m = 2; nunca la familia de un ranking). */
            status: components["schemas"]["PairStatus"];
            /**
             * Status Label
             * @description Etiqueta del estado en español, con su símbolo.
             */
            status_label: string;
            /**
             * Causes
             * @description Causas del estado de la ventana, por precedencia.
             */
            causes?: components["schemas"]["Cause"][];
            /**
             * Discard Reasons
             * @description Panel «¿Por qué no operó esta ventana?»: los motivos de descarte de la estimación y, si el tramo no se pudo simular, SIMULACION_NO_POSIBLE.
             */
            discard_reasons?: components["schemas"]["Cause"][];
            /**
             * Illustrative
             * @description True si el resultado del tramo es solo ilustrativo: estado ⚠️ (opera igual, O5) o tramo que no se pudo simular.
             */
            illustrative: boolean;
            /**
             * Illustrative Reasons
             * @description Motivos por los que el tramo es solo ilustrativo.
             */
            illustrative_reasons?: string[];
            /**
             * Traded
             * @description True si el tramo de evaluación se simuló (OU válido y sin motivos que bloqueen la estrategia). False = «sin operar»: PnL 0 y capital plano.
             */
            traded: boolean;
            /**
             * Not Traded Code
             * @description Código de por qué la ventana no operó (p. ej. «OU_NO_VALIDO», «SIMULACION_NO_POSIBLE» o el de los datos insuficientes); null si operó.
             */
            not_traded_code?: string | null;
            /**
             * Not Traded Reason
             * @description Por qué la ventana no operó, en español; null si operó.
             */
            not_traded_reason?: string | null;
            /**
             * Eg P Raw
             * @description p-value de Engle–Granger sin ajustar de la dirección de la ventana.
             */
            eg_p_raw?: number | null;
            /**
             * Eg P Adjusted
             * @description p-value ajustado de la dirección de la ventana (corrección de sus dos direcciones, m = 2): es el que decide la evidencia.
             */
            eg_p_adjusted?: number | null;
            /**
             * Alpha
             * @description α de la ventana (MCO con sus 504 observaciones).
             */
            alpha?: number | null;
            /**
             * Beta
             * @description β de la ventana (MCO con sus 504 observaciones).
             */
            beta?: number | null;
            /**
             * Spread Units
             * @description Unidades del spread de la ventana.
             */
            spread_units?: string | null;
            /**
             * Ou Valid
             * @description True si el OU de la ventana es válido (0 < b < 1 y la ADF rechaza, O7).
             */
            ou_valid: boolean;
            /**
             * Lam
             * @description λ de la ventana; null si el OU no es válido.
             */
            lam?: number | null;
            /**
             * Mu
             * @description μ de la ventana; null si el OU no es válido.
             */
            mu?: number | null;
            /**
             * Sigma Eq
             * @description σ_eq de la ventana; null si el OU no es válido.
             */
            sigma_eq?: number | null;
            /**
             * Half Life
             * @description Vida media de la ventana, en la unidad «time_unit» del resultado; null si el OU no es válido (nunca se muestra con un OU no válido).
             */
            half_life?: number | null;
            /** @description Métricas del tramo de evaluación (el capital evoluciona desde el inicial dentro del tramo); null si la ventana no operó. */
            metrics?: components["schemas"]["Metrics"] | null;
            /**
             * N Trades
             * @description Operaciones del tramo.
             */
            n_trades: number;
            /**
             * N End Of Window Exits
             * @description Operaciones cerradas por «fin_de_ventana» el último día del tramo.
             */
            n_end_of_window_exits: number;
            /**
             * Gross Pnl
             * @description PnL bruto del tramo (0 si no operó).
             */
            gross_pnl: number;
            /**
             * Total Costs
             * @description Costes del tramo (0 si no operó).
             */
            total_costs: number;
            /**
             * Net Pnl
             * @description PnL neto del tramo (0 si no operó).
             */
            net_pnl: number;
            /**
             * Insufficient Sample
             * @description True con menos de 10 operaciones: muestra insuficiente para conclusiones.
             */
            insufficient_sample: boolean;
            /**
             * Warnings
             * @description Avisos del motor en el tramo.
             */
            warnings?: string[];
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type AggregateMetrics = components['schemas']['AggregateMetrics'];
export type AnalysisConfig = components['schemas']['AnalysisConfig'];
export type AnalysisConfigIn = components['schemas']['AnalysisConfigIn'];
export type AnalysisOut = components['schemas']['AnalysisOut'];
export type AnalysisPatch = components['schemas']['AnalysisPatch'];
export type AssetClass = components['schemas']['AssetClass'];
export type AssetInfo = components['schemas']['AssetInfo'];
export type AssetInfoOut = components['schemas']['AssetInfoOut'];
export type AssetMetadataOut = components['schemas']['AssetMetadataOut'];
export type BacktestOut = components['schemas']['BacktestOut'];
export type BacktestSegmentOut = components['schemas']['BacktestSegmentOut'];
export type BandsOut = components['schemas']['BandsOut'];
export type BetaRecalibration = components['schemas']['BetaRecalibration'];
export type BetaRecalibrationIn = components['schemas']['BetaRecalibrationIn'];
export type CSVUploadForm = components['schemas']['CSVUploadForm'];
export type CSVUploadOut = components['schemas']['CSVUploadOut'];
export type CalendarType = components['schemas']['CalendarType'];
export type Cause = components['schemas']['Cause'];
export type ColumnsOut = components['schemas']['ColumnsOut'];
export type CompareItem = components['schemas']['CompareItem'];
export type CompareRequest = components['schemas']['CompareRequest'];
export type CompareResult = components['schemas']['CompareResult'];
export type CorrelationOut = components['schemas']['CorrelationOut'];
export type CorrelationRequest = components['schemas']['CorrelationRequest'];
export type CostParams = components['schemas']['CostParams'];
export type CostParamsIn = components['schemas']['CostParamsIn'];
export type CostsPatch = components['schemas']['CostsPatch'];
export type DataOrigin = components['schemas']['DataOrigin'];
export type Direction = components['schemas']['Direction'];
export type DiscardedRow = components['schemas']['DiscardedRow'];
export type EGDecision = components['schemas']['EGDecision'];
export type EGResult = components['schemas']['EGResult'];
export type EGStability = components['schemas']['EGStability'];
export type EGWindow = components['schemas']['EGWindow'];
export type ErrorBody = components['schemas']['ErrorBody'];
export type ErrorInfo = components['schemas']['ErrorInfo'];
export type ErrorResponse = components['schemas']['ErrorResponse'];
export type Event = components['schemas']['Event'];
export type ExampleOut = components['schemas']['ExampleOut'];
export type ExitReason = components['schemas']['ExitReason'];
export type ExportRequest = components['schemas']['ExportRequest'];
export type FamilyBlock = components['schemas']['FamilyBlock'];
export type FamilyExclusion = components['schemas']['FamilyExclusion'];
export type FamilyTest = components['schemas']['FamilyTest'];
export type FdrFamily = components['schemas']['FdrFamily'];
export type FdrFamilyIn = components['schemas']['FdrFamilyIn'];
export type GlossaryOut = components['schemas']['GlossaryOut'];
export type GlossaryTermOut = components['schemas']['GlossaryTermOut'];
export type HealthOut = components['schemas']['HealthOut'];
export type HedgeFit = components['schemas']['HedgeFit'];
export type HistogramOut = components['schemas']['HistogramOut'];
export type IntegrationResult = components['schemas']['IntegrationResult'];
export type JobAccepted = components['schemas']['JobAccepted'];
export type JobOut = components['schemas']['JobOut'];
export type JobSummaryOut = components['schemas']['JobSummaryOut'];
export type LegOut = components['schemas']['LegOut'];
export type LjungBoxResult = components['schemas']['LjungBoxResult'];
export type LoadRequest = components['schemas']['LoadRequest'];
export type LoadResponse = components['schemas']['LoadResponse'];
export type Metrics = components['schemas']['Metrics'];
export type NormalizedOut = components['schemas']['NormalizedOut'];
export type NotEvaluatedPair = components['schemas']['NotEvaluatedPair'];
export type OUForecast = components['schemas']['OUForecast'];
export type OUInvalidOut = components['schemas']['OUInvalidOut'];
export type OUStability = components['schemas']['OUStability'];
export type OUUnitsOut = components['schemas']['OUUnitsOut'];
export type OUValidOut = components['schemas']['OUValidOut'];
export type OUWindow = components['schemas']['OUWindow'];
export type PairAnalysisOut = components['schemas']['PairAnalysisOut'];
export type PairSpec = components['schemas']['PairSpec'];
export type PairSpecIn = components['schemas']['PairSpecIn'];
export type PairStatus = components['schemas']['PairStatus'];
export type PriceType = components['schemas']['PriceType'];
export type PricesOut = components['schemas']['PricesOut'];
export type ProviderOut = components['schemas']['ProviderOut'];
export type ProxySuggestionOut = components['schemas']['ProxySuggestionOut'];
export type RankingResult = components['schemas']['RankingResult'];
export type RankingRow = components['schemas']['RankingRow'];
export type RebalanceSummary = components['schemas']['RebalanceSummary'];
export type RecalibrationSegment = components['schemas']['RecalibrationSegment'];
export type ReplayForm = components['schemas']['ReplayForm'];
export type ReplayJsonForm = components['schemas']['ReplayJsonForm'];
export type ReplayOut = components['schemas']['ReplayOut'];
export type ReportRequest = components['schemas']['ReportRequest'];
export type ReservedAfter = components['schemas']['ReservedAfter'];
export type ReservedStudyOut = components['schemas']['ReservedStudyOut'];
export type ResidualDiagnostics = components['schemas']['ResidualDiagnostics'];
export type ReturnsOut = components['schemas']['ReturnsOut'];
export type RowConfigParts = components['schemas']['RowConfigParts'];
export type RunConfig = components['schemas']['RunConfig'];
export type RunConfigIn = components['schemas']['RunConfigIn'];
export type SampleSplit = components['schemas']['SampleSplit'];
export type SampleSplitIn = components['schemas']['SampleSplitIn'];
export type ScoreComponent = components['schemas']['ScoreComponent'];
export type ScoreWeights = components['schemas']['ScoreWeights'];
export type Segment = components['schemas']['Segment'];
export type SelectionRecord = components['schemas']['SelectionRecord'];
export type SelectionRecordIn = components['schemas']['SelectionRecordIn'];
export type SeriesDataOut = components['schemas']['SeriesDataOut'];
export type SeriesMeta = components['schemas']['SeriesMeta'];
export type SeriesMetaOut = components['schemas']['SeriesMetaOut'];
export type SeriesNotLoaded = components['schemas']['SeriesNotLoaded'];
export type SeriesOut = components['schemas']['SeriesOut'];
export type SeriesQueryIn = components['schemas']['SeriesQueryIn'];
export type SeriesRef = components['schemas']['SeriesRef'];
export type SeriesRefIn = components['schemas']['SeriesRefIn'];
export type SeriesValidationOut = components['schemas']['SeriesValidationOut'];
export type Severity = components['schemas']['Severity'];
export type Side = components['schemas']['Side'];
export type SimulateRequest = components['schemas']['SimulateRequest'];
export type SimulationOut = components['schemas']['SimulationOut'];
export type SplitConfig = components['schemas']['SplitConfig'];
export type SplitConfigIn = components['schemas']['SplitConfigIn'];
export type SpreadType = components['schemas']['SpreadType'];
export type StrategyParams = components['schemas']['StrategyParams'];
export type StrategyParamsIn = components['schemas']['StrategyParamsIn'];
export type StrategyPatch = components['schemas']['StrategyPatch'];
export type StudyChange = components['schemas']['StudyChange'];
export type StudyCreate = components['schemas']['StudyCreate'];
export type StudyDocOut = components['schemas']['StudyDocOut'];
export type StudyOut = components['schemas']['StudyOut'];
export type StudySummaryOut = components['schemas']['StudySummaryOut'];
export type StudyTestOut = components['schemas']['StudyTestOut'];
export type StudyTestRun = components['schemas']['StudyTestRun'];
export type StudyUpdate = components['schemas']['StudyUpdate'];
export type SymbolErrorOut = components['schemas']['SymbolErrorOut'];
export type SyntheticOut = components['schemas']['SyntheticOut'];
export type SyntheticRequest = components['schemas']['SyntheticRequest'];
export type SyntheticScenario = components['schemas']['SyntheticScenario'];
export type SyntheticUniverseOut = components['schemas']['SyntheticUniverseOut'];
export type TestColumn = components['schemas']['TestColumn'];
export type ThresholdCell = components['schemas']['ThresholdCell'];
export type ThresholdCellIn = components['schemas']['ThresholdCellIn'];
export type ThresholdGrid = components['schemas']['ThresholdGrid'];
export type ThresholdGridCell = components['schemas']['ThresholdGridCell'];
export type ThresholdGridRequest = components['schemas']['ThresholdGridRequest'];
export type ThresholdGridResult = components['schemas']['ThresholdGridResult'];
export type ThresholdTuningRecord = components['schemas']['ThresholdTuningRecord'];
export type ThresholdTuningRecordIn = components['schemas']['ThresholdTuningRecordIn'];
export type ThresholdTuningTemplate = components['schemas']['ThresholdTuningTemplate'];
export type Trade = components['schemas']['Trade'];
export type TradeRebalance = components['schemas']['TradeRebalance'];
export type UnitRootTest = components['schemas']['UnitRootTest'];
export type UniverseCutDates = components['schemas']['UniverseCutDates'];
export type UniverseCutDatesIn = components['schemas']['UniverseCutDatesIn'];
export type UniverseGroupTruthOut = components['schemas']['UniverseGroupTruthOut'];
export type UniverseRankConfig = components['schemas']['UniverseRankConfig'];
export type UniverseRankConfigIn = components['schemas']['UniverseRankConfigIn'];
export type UniverseRankExportRequest = components['schemas']['UniverseRankExportRequest'];
export type UniverseRankRequest = components['schemas']['UniverseRankRequest'];
export type UniverseSeries = components['schemas']['UniverseSeries'];
export type UniverseSeriesIn = components['schemas']['UniverseSeriesIn'];
export type UniverseSeriesTruthOut = components['schemas']['UniverseSeriesTruthOut'];
export type UniverseSplit = components['schemas']['UniverseSplit'];
export type UniverseTruePairOut = components['schemas']['UniverseTruePairOut'];
export type ValidateRequest = components['schemas']['ValidateRequest'];
export type ValidationIssueOut = components['schemas']['ValidationIssueOut'];
export type ValidationOut = components['schemas']['ValidationOut'];
export type ValidationReportOut = components['schemas']['ValidationReportOut'];
export type ValidationSummary = components['schemas']['ValidationSummary'];
export type WalkForwardAggregateOut = components['schemas']['WalkForwardAggregateOut'];
export type WalkForwardExportRequest = components['schemas']['WalkForwardExportRequest'];
export type WalkForwardRange = components['schemas']['WalkForwardRange'];
export type WalkForwardRequest = components['schemas']['WalkForwardRequest'];
export type WalkForwardResult = components['schemas']['WalkForwardResult'];
export type WalkForwardTradeOut = components['schemas']['WalkForwardTradeOut'];
export type WalkForwardWindowOut = components['schemas']['WalkForwardWindowOut'];
export type $defs = Record<string, never>;
export interface operations {
    health_api_health_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Respuesta correcta. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HealthOut"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    providers_api_providers_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Respuesta correcta. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ProviderOut"][];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    examples_api_examples_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Respuesta correcta. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExampleOut"][];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    proxies_api_proxies_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Respuesta correcta. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ProxySuggestionOut"][];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    glossary_api_glossary_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Respuesta correcta. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GlossaryOut"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    search_assets_api_assets_search_get: {
        parameters: {
            query: {
                /** @description Texto a buscar (símbolo o parte del nombre), hasta 100 caracteres. */
                q: string;
                /** @description Proveedor de datos (p. ej. «yahoo», «csv», «synthetic»). Si se omite, el proveedor por defecto (ver /api/providers). */
                provider?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Respuesta correcta. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AssetInfoOut"][];
                };
            };
            /** @description Configuración o petición inválida */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Recurso no encontrado */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Datos no válidos o análisis bloqueado */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description El proveedor limitó las peticiones */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Fallo del proveedor de datos externo */
            502: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sin conexión con el proveedor de datos */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    asset_metadata_api_assets_metadata_get: {
        parameters: {
            query: {
                /** @description Símbolo en el proveedor (p. ej. «KO», «^GSPC», «BTC-USD»). */
                symbol: string;
                /** @description Proveedor de datos (p. ej. «yahoo», «csv», «synthetic»). Si se omite, el proveedor por defecto (ver /api/providers). */
                provider?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Respuesta correcta. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AssetMetadataOut"];
                };
            };
            /** @description Configuración o petición inválida */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Recurso no encontrado */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Datos no válidos o análisis bloqueado */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description El proveedor limitó las peticiones */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Fallo del proveedor de datos externo */
            502: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sin conexión con el proveedor de datos */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    asset_metadata_path_api_assets__provider___symbol__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Proveedor de datos. */
                provider: string;
                /** @description Símbolo en el proveedor. */
                symbol: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Respuesta correcta. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AssetMetadataOut"];
                };
            };
            /** @description Configuración o petición inválida */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Recurso no encontrado */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Datos no válidos o análisis bloqueado */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description El proveedor limitó las peticiones */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Fallo del proveedor de datos externo */
            502: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sin conexión con el proveedor de datos */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    load_data_api_data_load_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LoadRequest"];
            };
        };
        responses: {
            /** @description Respuesta correcta. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LoadResponse"];
                };
            };
            /** @description Configuración o petición inválida */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description ORIGEN_NO_PERMITIDO: la petición llega desde una página web que no es la propia API ni uno de MRLAB_CORS_ORIGINS (decisión F29). */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Recurso no encontrado */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description CUERPO_DEMASIADO_GRANDE: el cuerpo JSON supera 1 MB (decisión F30). */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Datos no válidos o análisis bloqueado */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description El proveedor limitó las peticiones */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Fallo del proveedor de datos externo */
            502: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sin conexión con el proveedor de datos */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    generate_synthetic_api_data_synthetic_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SyntheticRequest"];
            };
        };
        responses: {
            /** @description Respuesta correcta. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SyntheticOut"];
                };
            };
            /** @description Configuración o petición inválida */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description ORIGEN_NO_PERMITIDO: la petición llega desde una página web que no es la propia API ni uno de MRLAB_CORS_ORIGINS (decisión F29). */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Recurso no encontrado */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description CUERPO_DEMASIADO_GRANDE: el cuerpo JSON supera 1 MB (decisión F30). */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Datos no válidos o análisis bloqueado */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    list_cache_api_data_cache_get: {
        parameters: {
            query?: {
                /** @description Filtrar por proveedor. */
                provider?: string | null;
                /** @description Filtrar por símbolo (sin distinguir mayúsculas). */
                symbol?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Respuesta correcta. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SeriesMetaOut"][];
                };
            };
            /** @description Configuración o petición inválida */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Datos no válidos o análisis bloqueado */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    series_data_api_data_series_get: {
        parameters: {
            query: {
                /** @description Instantánea. */
                snapshot_id: string;
                /** @description Inicio opcional (AAAA-MM-DD). */
                start?: string | null;
                /** @description Fin opcional (AAAA-MM-DD). */
                end?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Respuesta correcta. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SeriesDataOut"];
                };
            };
            /** @description Recurso no encontrado */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Datos no válidos o análisis bloqueado */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    validate_data_api_data_validate_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ValidateRequest"];
            };
        };
        responses: {
            /** @description Respuesta correcta. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ValidationOut"];
                };
            };
            /** @description Configuración o petición inválida */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description ORIGEN_NO_PERMITIDO: la petición llega desde una página web que no es la propia API ni uno de MRLAB_CORS_ORIGINS (decisión F29). */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Recurso no encontrado */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description CUERPO_DEMASIADO_GRANDE: el cuerpo JSON supera 1 MB (decisión F30). */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Datos no válidos o análisis bloqueado */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description El proveedor limitó las peticiones */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Fallo del proveedor de datos externo */
            502: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sin conexión con el proveedor de datos */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    upload_csv_api_data_csv_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "multipart/form-data": components["schemas"]["CSVUploadForm"];
            };
        };
        responses: {
            /** @description Respuesta correcta. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CSVUploadOut"];
                };
            };
            /** @description Configuración o petición inválida */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description ORIGEN_NO_PERMITIDO: la petición llega desde una página web que no es la propia API ni uno de MRLAB_CORS_ORIGINS (decisión F29). */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Recurso no encontrado */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description El archivo supera el tamaño máximo */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Datos no válidos o análisis bloqueado */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    correlations_api_correlations_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CorrelationRequest"];
            };
        };
        responses: {
            /** @description Respuesta correcta. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CorrelationOut"];
                };
            };
            /** @description Configuración o petición inválida. Códigos de la división: DIVISION_INVALIDA (analysis.split con proporciones de formación, validación y prueba que no suman 1). */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description ORIGEN_NO_PERMITIDO: la petición llega desde una página web que no es la propia API ni uno de MRLAB_CORS_ORIGINS (decisión F29). */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Recurso no encontrado */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description CUERPO_DEMASIADO_GRANDE: el cuerpo JSON supera 1 MB (decisión F30). */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Datos no válidos o análisis bloqueado */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description El proveedor limitó las peticiones */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Fallo del proveedor de datos externo */
            502: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sin conexión con el proveedor de datos */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    analyze_api_pairs_analyze_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RunConfigIn"];
            };
        };
        responses: {
            /** @description Respuesta correcta. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AnalysisOut"];
                };
            };
            /** @description Configuración o petición inválida. Códigos propios del periodo de prueba: PERIODO_DE_PRUEBA_RESERVADO (las fechas que se mostrarían incluyen la prueba, aún no ejecutada, de un estudio del mismo par: decisión F25), PRUEBA_YA_MOSTRADA (al crear un estudio: su prueba cae en fechas que otro estudio del par ya mostró como formación o validación), DIVISION_INCOHERENTE (frozen_split no coincide con los datos: F39) y PRUEBA_SOLO_EN_ESTUDIO (include_test fuera de un estudio). Códigos de la estrategia: UMBRALES_INCONSISTENTES (los umbrales no cumplen salida < entrada < stop), CONFIGURACION_ESTRATEGIA_INVALIDA (strategy.beta_recalibration fuera de rango: la ventana entre 60 y 2.520 observaciones y al menos max(60, 2·(maxlag + 2) + 31), y la frecuencia entre 1 y la ventana) y RECALIBRACION_CON_Z_MOVIL (strategy.beta_recalibration con zscore_mode = «movil»: con β recalibrado cada tramo tiene su propio z). Códigos del análisis: CONFIGURACION_ANALISIS_INVALIDA (analysis.fdr_family mal formada: ranking_hash de 64 caracteres hexadecimales y un número par de p-values en [0, 1], entre 4 y 870, con los del par en las posiciones 0 y 1) y FAMILIA_FDR_NO_COINCIDE (los p-values de las posiciones 0 y 1 de analysis.fdr_family no coinciden con los que da el análisis del par: la familia es de otro par o de otros datos). Códigos de la división: DIVISION_INVALIDA (analysis.split con proporciones de formación, validación y prueba que no suman 1). En /backtest/compare, los errores que dependen de los datos (PERIODO_DE_PRUEBA_RESERVADO, DIVISION_INCOHERENTE y FAMILIA_FDR_NO_COINCIDE) llegan en el campo error de cada fila; los demás rechazan la petición entera. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description ORIGEN_NO_PERMITIDO: la petición llega desde una página web que no es la propia API ni uno de MRLAB_CORS_ORIGINS (decisión F29). */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Recurso no encontrado */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description CUERPO_DEMASIADO_GRANDE: el cuerpo JSON supera 1 MB (decisión F30). */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Datos no válidos o análisis bloqueado */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description El proveedor limitó las peticiones */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Fallo del proveedor de datos externo */
            502: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sin conexión con el proveedor de datos */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    simulate_api_ou_simulate_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SimulateRequest"];
            };
        };
        responses: {
            /** @description Respuesta correcta. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SimulationOut"];
                };
            };
            /** @description Configuración o petición inválida */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description ORIGEN_NO_PERMITIDO: la petición llega desde una página web que no es la propia API ni uno de MRLAB_CORS_ORIGINS (decisión F29). */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description CUERPO_DEMASIADO_GRANDE: el cuerpo JSON supera 1 MB (decisión F30). */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Datos no válidos o análisis bloqueado */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    backtest_api_backtest_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RunConfigIn"];
            };
        };
        responses: {
            /** @description Respuesta correcta. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BacktestOut"];
                };
            };
            /** @description Configuración o petición inválida. Códigos propios del periodo de prueba: PERIODO_DE_PRUEBA_RESERVADO (las fechas que se mostrarían incluyen la prueba, aún no ejecutada, de un estudio del mismo par: decisión F25), PRUEBA_YA_MOSTRADA (al crear un estudio: su prueba cae en fechas que otro estudio del par ya mostró como formación o validación), DIVISION_INCOHERENTE (frozen_split no coincide con los datos: F39) y PRUEBA_SOLO_EN_ESTUDIO (include_test fuera de un estudio). Códigos de la estrategia: UMBRALES_INCONSISTENTES (los umbrales no cumplen salida < entrada < stop), CONFIGURACION_ESTRATEGIA_INVALIDA (strategy.beta_recalibration fuera de rango: la ventana entre 60 y 2.520 observaciones y al menos max(60, 2·(maxlag + 2) + 31), y la frecuencia entre 1 y la ventana) y RECALIBRACION_CON_Z_MOVIL (strategy.beta_recalibration con zscore_mode = «movil»: con β recalibrado cada tramo tiene su propio z). Códigos del análisis: CONFIGURACION_ANALISIS_INVALIDA (analysis.fdr_family mal formada: ranking_hash de 64 caracteres hexadecimales y un número par de p-values en [0, 1], entre 4 y 870, con los del par en las posiciones 0 y 1) y FAMILIA_FDR_NO_COINCIDE (los p-values de las posiciones 0 y 1 de analysis.fdr_family no coinciden con los que da el análisis del par: la familia es de otro par o de otros datos). Códigos de la división: DIVISION_INVALIDA (analysis.split con proporciones de formación, validación y prueba que no suman 1). En /backtest/compare, los errores que dependen de los datos (PERIODO_DE_PRUEBA_RESERVADO, DIVISION_INCOHERENTE y FAMILIA_FDR_NO_COINCIDE) llegan en el campo error de cada fila; los demás rechazan la petición entera. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description ORIGEN_NO_PERMITIDO: la petición llega desde una página web que no es la propia API ni uno de MRLAB_CORS_ORIGINS (decisión F29). */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Recurso no encontrado */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description CUERPO_DEMASIADO_GRANDE: el cuerpo JSON supera 1 MB (decisión F30). */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Datos no válidos o análisis bloqueado */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description El proveedor limitó las peticiones */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Fallo del proveedor de datos externo */
            502: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sin conexión con el proveedor de datos */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    compare_api_backtest_compare_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CompareRequest"];
            };
        };
        responses: {
            /** @description Trabajo creado. */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JobAccepted"];
                };
            };
            /** @description Configuración o petición inválida. Códigos propios del periodo de prueba: PERIODO_DE_PRUEBA_RESERVADO (las fechas que se mostrarían incluyen la prueba, aún no ejecutada, de un estudio del mismo par: decisión F25), PRUEBA_YA_MOSTRADA (al crear un estudio: su prueba cae en fechas que otro estudio del par ya mostró como formación o validación), DIVISION_INCOHERENTE (frozen_split no coincide con los datos: F39) y PRUEBA_SOLO_EN_ESTUDIO (include_test fuera de un estudio). Códigos de la estrategia: UMBRALES_INCONSISTENTES (los umbrales no cumplen salida < entrada < stop), CONFIGURACION_ESTRATEGIA_INVALIDA (strategy.beta_recalibration fuera de rango: la ventana entre 60 y 2.520 observaciones y al menos max(60, 2·(maxlag + 2) + 31), y la frecuencia entre 1 y la ventana) y RECALIBRACION_CON_Z_MOVIL (strategy.beta_recalibration con zscore_mode = «movil»: con β recalibrado cada tramo tiene su propio z). Códigos del análisis: CONFIGURACION_ANALISIS_INVALIDA (analysis.fdr_family mal formada: ranking_hash de 64 caracteres hexadecimales y un número par de p-values en [0, 1], entre 4 y 870, con los del par en las posiciones 0 y 1) y FAMILIA_FDR_NO_COINCIDE (los p-values de las posiciones 0 y 1 de analysis.fdr_family no coinciden con los que da el análisis del par: la familia es de otro par o de otros datos). Códigos de la división: DIVISION_INVALIDA (analysis.split con proporciones de formación, validación y prueba que no suman 1). En /backtest/compare, los errores que dependen de los datos (PERIODO_DE_PRUEBA_RESERVADO, DIVISION_INCOHERENTE y FAMILIA_FDR_NO_COINCIDE) llegan en el campo error de cada fila; los demás rechazan la petición entera. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description ORIGEN_NO_PERMITIDO: la petición llega desde una página web que no es la propia API ni uno de MRLAB_CORS_ORIGINS (decisión F29). */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description CUERPO_DEMASIADO_GRANDE: el cuerpo JSON supera 1 MB (decisión F30). */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Datos no válidos o análisis bloqueado */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    thresholds_api_backtest_thresholds_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ThresholdGridRequest"];
            };
        };
        responses: {
            /** @description Respuesta correcta. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ThresholdGridResult"];
                };
            };
            /** @description Configuración o petición inválida. Códigos propios de la rejilla: REJILLA_INVALIDA (valores de la rejilla no válidos: de 1 a 8 entradas, de 1 a 6 salidas y de 1 a 4 stops; números finitos, entrada y stop mayores que 0 y salida mayor o igual que 0, sin duplicados y como mucho 192 combinaciones (details.campo nombra la lista); o ninguna combinación cumple salida < entrada < stop), CONFIGURACION_ANALISIS_INVALIDA (la división no tiene validación (analysis.split.validation = 0 o frozen_split sin validación) o, con estos datos, la validación queda vacía: la rejilla solo mira la validación; o analysis.fdr_family mal formada: ranking_hash de 64 caracteres hexadecimales y un número par de p-values en [0, 1], entre 4 y 870, con los del par en las posiciones 0 y 1) y CONFIGURACION_ESTRATEGIA_INVALIDA (con recalibración de β, más de 1.000 recalibraciones en la validación (⌈n_validación / every⌉): la rejilla es síncrona y su coste se acota (decisión H54; details.every_minimo da el «every» mínimo que cabe); o strategy.beta_recalibration fuera de rango: la ventana entre 60 y 2.520 observaciones y al menos max(60, 2·(maxlag + 2) + 31), y la frecuencia entre 1 y la ventana). Códigos propios del periodo de prueba: PERIODO_DE_PRUEBA_RESERVADO (las fechas que se mostrarían incluyen la prueba, aún no ejecutada, de un estudio del mismo par: decisión F25), PRUEBA_YA_MOSTRADA (al crear un estudio: su prueba cae en fechas que otro estudio del par ya mostró como formación o validación), DIVISION_INCOHERENTE (frozen_split no coincide con los datos: F39) y PRUEBA_SOLO_EN_ESTUDIO (include_test fuera de un estudio). Códigos de la estrategia: UMBRALES_INCONSISTENTES (los umbrales no cumplen salida < entrada < stop) y RECALIBRACION_CON_Z_MOVIL (strategy.beta_recalibration con zscore_mode = «movil»: con β recalibrado cada tramo tiene su propio z). Códigos del análisis: FAMILIA_FDR_NO_COINCIDE (los p-values de las posiciones 0 y 1 de analysis.fdr_family no coinciden con los que da el análisis del par: la familia es de otro par o de otros datos). Códigos de la división: DIVISION_INVALIDA (analysis.split con proporciones de formación, validación y prueba que no suman 1). PRUEBA_SOLO_EN_ESTUDIO, REJILLA_INVALIDA, la división sin validación y la configuración se comprueban antes de cargar ninguna serie; la cota de recalibraciones, también si la configuración trae frozen_split (si no, después del análisis y antes de estimar ningún tramo). Una combinación de la rejilla que no cumple salida < entrada < stop no es un error: su celda se omite (omitted_code = UMBRALES_INCONSISTENTES) y no cuenta en K; UMBRALES_INCONSISTENTES como error se refiere a los umbrales actuales de config.strategy. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description ORIGEN_NO_PERMITIDO: la petición llega desde una página web que no es la propia API ni uno de MRLAB_CORS_ORIGINS (decisión F29). */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Recurso no encontrado */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description CUERPO_DEMASIADO_GRANDE: el cuerpo JSON supera 1 MB (decisión F30). */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Datos no válidos o análisis bloqueado */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description El proveedor limitó las peticiones */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Fallo del proveedor de datos externo */
            502: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sin conexión con el proveedor de datos */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    rank_api_universe_rank_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UniverseRankRequest"];
            };
        };
        responses: {
            /** @description Trabajo creado. */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JobAccepted"];
                };
            };
            /** @description Configuración o petición inválida. Códigos propios del ranking: UNIVERSO_INSUFICIENTE (menos de 2 series), UNIVERSO_DUPLICADO (una serie repetida: mismo proveedor y símbolo), CONFIGURACION_ANALISIS_INVALIDA (analysis.direction fijada, cuando en el ranking la dirección es automática; analysis.fdr_family no nula, porque la familia la crea el ranking; o analysis.split.validation = 0, porque el ranking puntúa la validación), PESOS_INVALIDOS (algún peso negativo o no finito, o pesos que no suman 1 ± 1e-9), RANKING_EN_CURSO (ya hay un ranking pendiente o en curso: se calcula un ranking a la vez) y PRUEBA_SOLO_EN_ESTUDIO (include_test = true: el ranking nunca usa el periodo de prueba). Códigos de la estrategia: UMBRALES_INCONSISTENTES (los umbrales no cumplen salida < entrada < stop), CONFIGURACION_ESTRATEGIA_INVALIDA (strategy.beta_recalibration fuera de rango: la ventana entre 60 y 2.520 observaciones y al menos max(60, 2·(maxlag + 2) + 31), y la frecuencia entre 1 y la ventana) y RECALIBRACION_CON_Z_MOVIL (strategy.beta_recalibration con zscore_mode = «movil»: con β recalibrado cada tramo tiene su propio z). Códigos de la división: DIVISION_INVALIDA (analysis.split con proporciones de formación, validación y prueba que no suman 1). Con más de 30 series la petición no valida (422, lista demasiado larga). */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description ORIGEN_NO_PERMITIDO: la petición llega desde una página web que no es la propia API ni uno de MRLAB_CORS_ORIGINS (decisión F29). */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description CUERPO_DEMASIADO_GRANDE: el cuerpo JSON supera 1 MB (decisión F30). */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Datos no válidos o análisis bloqueado */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    replay_api_universe_rank_replay_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UniverseRankConfigIn"];
            };
        };
        responses: {
            /** @description Trabajo creado. */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JobAccepted"];
                };
            };
            /** @description Configuración o petición inválida. Códigos propios de la reproducción: RANKING_CONFIG_VERSION_DESCONOCIDA (schema_version distinto de 1; se comprueba primero), RANKING_CONFIG_HASH_DISTINTO (ranking_hash no coincide con el recalculado: el archivo se modificó después de exportarlo), RANKING_CONFIG_INVALIDO (alguna serie o ejecutable sin snapshot_id: la reproducción exige las instantáneas fijadas), UNIVERSO_INSUFICIENTE (menos de 2 series), UNIVERSO_DUPLICADO (una serie repetida: mismo proveedor y símbolo), CONFIGURACION_ANALISIS_INVALIDA (analysis.direction fijada, cuando en el ranking la dirección es automática; analysis.fdr_family no nula, porque la familia la crea el ranking; o analysis.split.validation = 0, porque el ranking puntúa la validación), PESOS_INVALIDOS (algún peso negativo o no finito, o pesos que no suman 1 ± 1e-9) y RANKING_EN_CURSO (ya hay un ranking pendiente o en curso: se calcula un ranking a la vez). Códigos de la estrategia: UMBRALES_INCONSISTENTES (los umbrales no cumplen salida < entrada < stop), CONFIGURACION_ESTRATEGIA_INVALIDA (strategy.beta_recalibration fuera de rango: la ventana entre 60 y 2.520 observaciones y al menos max(60, 2·(maxlag + 2) + 31), y la frecuencia entre 1 y la ventana) y RECALIBRACION_CON_Z_MOVIL (strategy.beta_recalibration con zscore_mode = «movil»: con β recalibrado cada tramo tiene su propio z). Códigos de la división: DIVISION_INVALIDA (analysis.split con proporciones de formación, validación y prueba que no suman 1). */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description ORIGEN_NO_PERMITIDO: la petición llega desde una página web que no es la propia API ni uno de MRLAB_CORS_ORIGINS (decisión F29). */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description CUERPO_DEMASIADO_GRANDE: el cuerpo JSON supera 1 MB (decisión F30). */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Datos no válidos o análisis bloqueado */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    synthetic_universe_api_universe_synthetic_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Respuesta correcta. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SyntheticUniverseOut"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    export_ranking_api_universe_rank__job_id__export_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador del trabajo. */
                job_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UniverseRankExportRequest"];
            };
        };
        responses: {
            /** @description Archivo ZIP determinista con LEEME.txt, ranking.csv, descartes.csv, familia_fdr.csv, no_evaluados.csv y ranking_config.json (nombre ranking_<hash8>.zip, o SINTETICO_ranking_<hash8>.zip si alguna serie es SINTÉTICA). */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/zip": string;
                };
            };
            /** @description Configuración o petición inválida. Códigos propios: TRABAJO_DE_OTRO_TIPO (el trabajo existe pero no es un ranking) y PESOS_INVALIDOS (los pesos del cuerpo no son válidos, como en POST /universe/rank). */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description ORIGEN_NO_PERMITIDO: la petición llega desde una página web que no es la propia API ni uno de MRLAB_CORS_ORIGINS (decisión F29). */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description TRABAJO_NO_ENCONTRADO: el trabajo no existe o se descartó por antigüedad (vuelve a calcularlo enviando ranking_config.json a POST /api/universe/rank/replay). */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description El trabajo no tiene resultado que exportar. Códigos: TRABAJO_NO_TERMINADO (el trabajo aún está pendiente o en curso) y TRABAJO_SIN_RESULTADO (el trabajo se canceló o terminó con error). */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description CUERPO_DEMASIADO_GRANDE: el cuerpo JSON supera 1 MB (decisión F30). */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Datos no válidos o análisis bloqueado */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    walkforward_api_walkforward_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["WalkForwardRequest"];
            };
        };
        responses: {
            /** @description Trabajo creado. */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JobAccepted"];
                };
            };
            /** @description Configuración o petición inválida. Códigos propios del avance: PRUEBA_SOLO_EN_ESTUDIO (include_test = true: el avance recorre solo formación y validación; la prueba se ejecuta una vez, dentro de un estudio), RECALIBRACION_NO_DISPONIBLE_EN_AVANCE (strategy.beta_recalibration no es null: el avance ya re-estima α y β en cada ventana) y CONFIGURACION_ANALISIS_INVALIDA (analysis.min_train_obs o analysis.stability_window mayores que 504: cada ventana estima con 504 observaciones y todas saldrían ⛔ o sin estabilidad; o analysis.fdr_family mal formada: ranking_hash de 64 caracteres hexadecimales y un número par de p-values en [0, 1], entre 4 y 870, con los del par en las posiciones 0 y 1). Códigos de la estrategia: UMBRALES_INCONSISTENTES (los umbrales no cumplen salida < entrada < stop), CONFIGURACION_ESTRATEGIA_INVALIDA (strategy.beta_recalibration fuera de rango: la ventana entre 60 y 2.520 observaciones y al menos max(60, 2·(maxlag + 2) + 31), y la frecuencia entre 1 y la ventana) y RECALIBRACION_CON_Z_MOVIL (strategy.beta_recalibration con zscore_mode = «movil»: con β recalibrado cada tramo tiene su propio z). Códigos de la división: DIVISION_INVALIDA (analysis.split con proporciones de formación, validación y prueba que no suman 1). Se comprueban antes de crear el trabajo y sin cargar ninguna serie. Los errores que dependen de los datos terminan el trabajo (ver la descripción de la ruta). */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description ORIGEN_NO_PERMITIDO: la petición llega desde una página web que no es la propia API ni uno de MRLAB_CORS_ORIGINS (decisión F29). */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description CUERPO_DEMASIADO_GRANDE: el cuerpo JSON supera 1 MB (decisión F30). */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Datos no válidos o análisis bloqueado */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    export_walkforward_api_walkforward_export_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["WalkForwardExportRequest"];
            };
        };
        responses: {
            /** @description Archivo ZIP determinista con LEEME.txt, ventanas.csv, diario.csv, operaciones.csv y avance_config.json (nombre avance_<A>_<B>.zip, o SINTETICO_avance_<A>_<B>.zip con datos SINTÉTICOS; también los archivos llevan el prefijo). */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/zip": string;
                };
            };
            /** @description Configuración o petición inválida. Códigos propios del avance: PRUEBA_SOLO_EN_ESTUDIO (include_test = true: el avance recorre solo formación y validación; la prueba se ejecuta una vez, dentro de un estudio), RECALIBRACION_NO_DISPONIBLE_EN_AVANCE (strategy.beta_recalibration no es null: el avance ya re-estima α y β en cada ventana) y CONFIGURACION_ANALISIS_INVALIDA (analysis.min_train_obs o analysis.stability_window mayores que 504: cada ventana estima con 504 observaciones y todas saldrían ⛔ o sin estabilidad; o analysis.fdr_family mal formada: ranking_hash de 64 caracteres hexadecimales y un número par de p-values en [0, 1], entre 4 y 870, con los del par en las posiciones 0 y 1). Códigos que dependen de los datos (aquí síncronos): PERIODO_DE_PRUEBA_RESERVADO (un estudio del mismo par, con la prueba aún sin ejecutar, reserva fechas de formación + validación de esta configuración: decisión F25), VENTANAS_INSUFICIENTES (el rango tiene menos de 504 + 126 = 630 observaciones comunes; el mensaje dice cuántas hay) y DIVISION_INCOHERENTE (config.frozen_split no coincide con las fechas del par: F39). Códigos de la estrategia: UMBRALES_INCONSISTENTES (los umbrales no cumplen salida < entrada < stop), CONFIGURACION_ESTRATEGIA_INVALIDA (strategy.beta_recalibration fuera de rango: la ventana entre 60 y 2.520 observaciones y al menos max(60, 2·(maxlag + 2) + 31), y la frecuencia entre 1 y la ventana) y RECALIBRACION_CON_Z_MOVIL (strategy.beta_recalibration con zscore_mode = «movil»: con β recalibrado cada tramo tiene su propio z). Códigos de la división: DIVISION_INVALIDA (analysis.split con proporciones de formación, validación y prueba que no suman 1). Los errores al cargar las series responden con su código HTTP habitual: SIMBOLO_SIN_DATOS y SNAPSHOT_NO_ENCONTRADO 404, SIN_DATOS_EN_RANGO y DATOS_INSUFICIENTES 422, PROVEEDOR_DESCONOCIDO 400, LIMITE_PETICIONES 429, ERROR_RED 503 y otros fallos del proveedor 502. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description ORIGEN_NO_PERMITIDO: la petición llega desde una página web que no es la propia API ni uno de MRLAB_CORS_ORIGINS (decisión F29). */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Recurso no encontrado */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description CUERPO_DEMASIADO_GRANDE: el cuerpo JSON supera 1 MB (decisión F30). */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Datos no válidos o análisis bloqueado */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description El proveedor limitó las peticiones */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Fallo del proveedor de datos externo */
            502: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sin conexión con el proveedor de datos */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    list_studies_api_studies_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Respuesta correcta. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StudySummaryOut"][];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    create_study_api_studies_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["StudyCreate"];
            };
        };
        responses: {
            /** @description Estudio creado. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StudyOut"];
                };
            };
            /** @description Configuración o petición inválida. Códigos propios del periodo de prueba: PERIODO_DE_PRUEBA_RESERVADO (las fechas que se mostrarían incluyen la prueba, aún no ejecutada, de un estudio del mismo par: decisión F25), PRUEBA_YA_MOSTRADA (al crear un estudio: su prueba cae en fechas que otro estudio del par ya mostró como formación o validación), DIVISION_INCOHERENTE (frozen_split no coincide con los datos: F39) y PRUEBA_SOLO_EN_ESTUDIO (include_test fuera de un estudio). Códigos de la estrategia: UMBRALES_INCONSISTENTES (los umbrales no cumplen salida < entrada < stop), CONFIGURACION_ESTRATEGIA_INVALIDA (strategy.beta_recalibration fuera de rango: la ventana entre 60 y 2.520 observaciones y al menos max(60, 2·(maxlag + 2) + 31), y la frecuencia entre 1 y la ventana) y RECALIBRACION_CON_Z_MOVIL (strategy.beta_recalibration con zscore_mode = «movil»: con β recalibrado cada tramo tiene su propio z). Códigos del análisis: CONFIGURACION_ANALISIS_INVALIDA (analysis.fdr_family mal formada: ranking_hash de 64 caracteres hexadecimales y un número par de p-values en [0, 1], entre 4 y 870, con los del par en las posiciones 0 y 1) y FAMILIA_FDR_NO_COINCIDE (los p-values de las posiciones 0 y 1 de analysis.fdr_family no coinciden con los que da el análisis del par: la familia es de otro par o de otros datos). Códigos de la división: DIVISION_INVALIDA (analysis.split con proporciones de formación, validación y prueba que no suman 1). En /backtest/compare, los errores que dependen de los datos (PERIODO_DE_PRUEBA_RESERVADO, DIVISION_INCOHERENTE y FAMILIA_FDR_NO_COINCIDE) llegan en el campo error de cada fila; los demás rechazan la petición entera. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description ORIGEN_NO_PERMITIDO: la petición llega desde una página web que no es la propia API ni uno de MRLAB_CORS_ORIGINS (decisión F29). */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Recurso no encontrado */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description CUERPO_DEMASIADO_GRANDE: el cuerpo JSON supera 1 MB (decisión F30). */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Datos no válidos o análisis bloqueado */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description El proveedor limitó las peticiones */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Fallo del proveedor de datos externo */
            502: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sin conexión con el proveedor de datos */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    get_study_api_studies__study_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador del estudio (32 caracteres hexadecimales). */
                study_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Respuesta correcta. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StudyOut"];
                };
            };
            /** @description Configuración o petición inválida */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Recurso no encontrado */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Datos no válidos o análisis bloqueado */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    delete_study_api_studies__study_id__delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador del estudio (32 caracteres hexadecimales). */
                study_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Estudio eliminado (sin contenido). */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Configuración o petición inválida */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description ORIGEN_NO_PERMITIDO: la petición llega desde una página web que no es la propia API ni uno de MRLAB_CORS_ORIGINS (decisión F29). */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Recurso no encontrado */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Datos no válidos o análisis bloqueado */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    update_study_api_studies__study_id__config_put: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador del estudio (32 caracteres hexadecimales). */
                study_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["StudyUpdate"];
            };
        };
        responses: {
            /** @description Respuesta correcta. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StudyOut"];
                };
            };
            /** @description Configuración o petición inválida. Códigos propios: DIVISION_CONGELADA (se intentó cambiar analysis.split: la división está congelada), UMBRALES_INCONSISTENTES (los umbrales no cumplen salida < entrada < stop), CONFIGURACION_ESTRATEGIA_INVALIDA (strategy.beta_recalibration fuera de rango: la ventana entre 60 y 2.520 observaciones y al menos max(60, 2·(maxlag + 2) + 31), y la frecuencia entre 1 y la ventana), RECALIBRACION_CON_Z_MOVIL (strategy.beta_recalibration con zscore_mode = «movil»: con β recalibrado cada tramo tiene su propio z), CONFIGURACION_ANALISIS_INVALIDA (analysis.fdr_family mal formada: ranking_hash de 64 caracteres hexadecimales y un número par de p-values en [0, 1], entre 4 y 870, con los del par en las posiciones 0 y 1), FAMILIA_FDR_NO_COINCIDE (los p-values de las posiciones 0 y 1 de analysis.fdr_family no coinciden con los que da el análisis del par: la familia es de otro par o de otros datos) y DIVISION_INVALIDA (analysis.split con proporciones de formación, validación y prueba que no suman 1). Un cambio del análisis que conserva analysis.fdr_family repite el análisis de formación con los datos fijados del estudio antes de guardar, la misma comprobación que al crearlo: si la familia ya no es la de este par con estos datos (o no lo fue nunca), responde FAMILIA_FDR_NO_COINCIDE y el estudio no cambia. Para analizar el par con su familia propia, envía analysis.fdr_family = null. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description ORIGEN_NO_PERMITIDO: la petición llega desde una página web que no es la propia API ni uno de MRLAB_CORS_ORIGINS (decisión F29). */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Recurso no encontrado */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description CUERPO_DEMASIADO_GRANDE: el cuerpo JSON supera 1 MB (decisión F30). */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Datos no válidos o análisis bloqueado */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    run_study_test_api_studies__study_id__test_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador del estudio (32 caracteres hexadecimales). */
                study_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Respuesta correcta. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StudyTestOut"];
                };
            };
            /** @description Configuración o petición inválida. Códigos propios del periodo de prueba: PERIODO_DE_PRUEBA_RESERVADO (las fechas que se mostrarían incluyen la prueba, aún no ejecutada, de un estudio del mismo par: decisión F25), PRUEBA_YA_MOSTRADA (al crear un estudio: su prueba cae en fechas que otro estudio del par ya mostró como formación o validación), DIVISION_INCOHERENTE (frozen_split no coincide con los datos: F39) y PRUEBA_SOLO_EN_ESTUDIO (include_test fuera de un estudio). Códigos de la estrategia: UMBRALES_INCONSISTENTES (los umbrales no cumplen salida < entrada < stop), CONFIGURACION_ESTRATEGIA_INVALIDA (strategy.beta_recalibration fuera de rango: la ventana entre 60 y 2.520 observaciones y al menos max(60, 2·(maxlag + 2) + 31), y la frecuencia entre 1 y la ventana) y RECALIBRACION_CON_Z_MOVIL (strategy.beta_recalibration con zscore_mode = «movil»: con β recalibrado cada tramo tiene su propio z). Códigos del análisis: CONFIGURACION_ANALISIS_INVALIDA (analysis.fdr_family mal formada: ranking_hash de 64 caracteres hexadecimales y un número par de p-values en [0, 1], entre 4 y 870, con los del par en las posiciones 0 y 1) y FAMILIA_FDR_NO_COINCIDE (los p-values de las posiciones 0 y 1 de analysis.fdr_family no coinciden con los que da el análisis del par: la familia es de otro par o de otros datos). Códigos de la división: DIVISION_INVALIDA (analysis.split con proporciones de formación, validación y prueba que no suman 1). En /backtest/compare, los errores que dependen de los datos (PERIODO_DE_PRUEBA_RESERVADO, DIVISION_INCOHERENTE y FAMILIA_FDR_NO_COINCIDE) llegan en el campo error de cada fila; los demás rechazan la petición entera. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description ORIGEN_NO_PERMITIDO: la petición llega desde una página web que no es la propia API ni uno de MRLAB_CORS_ORIGINS (decisión F29). */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Recurso no encontrado */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Datos no válidos o análisis bloqueado */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    export_study_api_studies__study_id__export_get: {
        parameters: {
            query?: {
                /** @description CSV para Excel en español (separador «;», coma decimal, BOM). */
                excel_es?: boolean;
            };
            header?: never;
            path: {
                /** @description Identificador del estudio (32 caracteres hexadecimales). */
                study_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Archivo ZIP con operaciones.csv, diario.csv, pruebas_estadisticas.csv, informe.html, run_config.json y LEEME.txt (prefijo SINTETICO_ en todos si los datos son sintéticos). */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/zip": string;
                };
            };
            /** @description Configuración o petición inválida. Códigos propios del periodo de prueba: PERIODO_DE_PRUEBA_RESERVADO (las fechas que se mostrarían incluyen la prueba, aún no ejecutada, de un estudio del mismo par: decisión F25), PRUEBA_YA_MOSTRADA (al crear un estudio: su prueba cae en fechas que otro estudio del par ya mostró como formación o validación), DIVISION_INCOHERENTE (frozen_split no coincide con los datos: F39) y PRUEBA_SOLO_EN_ESTUDIO (include_test fuera de un estudio). Códigos de la estrategia: UMBRALES_INCONSISTENTES (los umbrales no cumplen salida < entrada < stop), CONFIGURACION_ESTRATEGIA_INVALIDA (strategy.beta_recalibration fuera de rango: la ventana entre 60 y 2.520 observaciones y al menos max(60, 2·(maxlag + 2) + 31), y la frecuencia entre 1 y la ventana) y RECALIBRACION_CON_Z_MOVIL (strategy.beta_recalibration con zscore_mode = «movil»: con β recalibrado cada tramo tiene su propio z). Códigos del análisis: CONFIGURACION_ANALISIS_INVALIDA (analysis.fdr_family mal formada: ranking_hash de 64 caracteres hexadecimales y un número par de p-values en [0, 1], entre 4 y 870, con los del par en las posiciones 0 y 1) y FAMILIA_FDR_NO_COINCIDE (los p-values de las posiciones 0 y 1 de analysis.fdr_family no coinciden con los que da el análisis del par: la familia es de otro par o de otros datos). Códigos de la división: DIVISION_INVALIDA (analysis.split con proporciones de formación, validación y prueba que no suman 1). En /backtest/compare, los errores que dependen de los datos (PERIODO_DE_PRUEBA_RESERVADO, DIVISION_INCOHERENTE y FAMILIA_FDR_NO_COINCIDE) llegan en el campo error de cada fila; los demás rechazan la petición entera. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Recurso no encontrado */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Datos no válidos o análisis bloqueado */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    report_study_api_studies__study_id__report_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador del estudio (32 caracteres hexadecimales). */
                study_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Informe HTML autocontenido en español: el mismo informe.html que va dentro del ZIP (prefijo SINTETICO_ si los datos son sintéticos). Funciona sin internet: lleva plotly.js incrustado y no carga nada externo. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/html": string;
                };
            };
            /** @description Configuración o petición inválida. Códigos propios del periodo de prueba: PERIODO_DE_PRUEBA_RESERVADO (las fechas que se mostrarían incluyen la prueba, aún no ejecutada, de un estudio del mismo par: decisión F25), PRUEBA_YA_MOSTRADA (al crear un estudio: su prueba cae en fechas que otro estudio del par ya mostró como formación o validación), DIVISION_INCOHERENTE (frozen_split no coincide con los datos: F39) y PRUEBA_SOLO_EN_ESTUDIO (include_test fuera de un estudio). Códigos de la estrategia: UMBRALES_INCONSISTENTES (los umbrales no cumplen salida < entrada < stop), CONFIGURACION_ESTRATEGIA_INVALIDA (strategy.beta_recalibration fuera de rango: la ventana entre 60 y 2.520 observaciones y al menos max(60, 2·(maxlag + 2) + 31), y la frecuencia entre 1 y la ventana) y RECALIBRACION_CON_Z_MOVIL (strategy.beta_recalibration con zscore_mode = «movil»: con β recalibrado cada tramo tiene su propio z). Códigos del análisis: CONFIGURACION_ANALISIS_INVALIDA (analysis.fdr_family mal formada: ranking_hash de 64 caracteres hexadecimales y un número par de p-values en [0, 1], entre 4 y 870, con los del par en las posiciones 0 y 1) y FAMILIA_FDR_NO_COINCIDE (los p-values de las posiciones 0 y 1 de analysis.fdr_family no coinciden con los que da el análisis del par: la familia es de otro par o de otros datos). Códigos de la división: DIVISION_INVALIDA (analysis.split con proporciones de formación, validación y prueba que no suman 1). En /backtest/compare, los errores que dependen de los datos (PERIODO_DE_PRUEBA_RESERVADO, DIVISION_INCOHERENTE y FAMILIA_FDR_NO_COINCIDE) llegan en el campo error de cada fila; los demás rechazan la petición entera. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Recurso no encontrado */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Datos no válidos o análisis bloqueado */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    export_api_export_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ExportRequest"];
            };
        };
        responses: {
            /** @description Archivo ZIP con operaciones.csv, diario.csv, pruebas_estadisticas.csv, informe.html, run_config.json y LEEME.txt (prefijo SINTETICO_ en todos si los datos son sintéticos). */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/zip": string;
                };
            };
            /** @description Configuración o petición inválida. Códigos propios del periodo de prueba: PERIODO_DE_PRUEBA_RESERVADO (las fechas que se mostrarían incluyen la prueba, aún no ejecutada, de un estudio del mismo par: decisión F25), PRUEBA_YA_MOSTRADA (al crear un estudio: su prueba cae en fechas que otro estudio del par ya mostró como formación o validación), DIVISION_INCOHERENTE (frozen_split no coincide con los datos: F39) y PRUEBA_SOLO_EN_ESTUDIO (include_test fuera de un estudio). Códigos de la estrategia: UMBRALES_INCONSISTENTES (los umbrales no cumplen salida < entrada < stop), CONFIGURACION_ESTRATEGIA_INVALIDA (strategy.beta_recalibration fuera de rango: la ventana entre 60 y 2.520 observaciones y al menos max(60, 2·(maxlag + 2) + 31), y la frecuencia entre 1 y la ventana) y RECALIBRACION_CON_Z_MOVIL (strategy.beta_recalibration con zscore_mode = «movil»: con β recalibrado cada tramo tiene su propio z). Códigos del análisis: CONFIGURACION_ANALISIS_INVALIDA (analysis.fdr_family mal formada: ranking_hash de 64 caracteres hexadecimales y un número par de p-values en [0, 1], entre 4 y 870, con los del par en las posiciones 0 y 1) y FAMILIA_FDR_NO_COINCIDE (los p-values de las posiciones 0 y 1 de analysis.fdr_family no coinciden con los que da el análisis del par: la familia es de otro par o de otros datos). Códigos de la división: DIVISION_INVALIDA (analysis.split con proporciones de formación, validación y prueba que no suman 1). En /backtest/compare, los errores que dependen de los datos (PERIODO_DE_PRUEBA_RESERVADO, DIVISION_INCOHERENTE y FAMILIA_FDR_NO_COINCIDE) llegan en el campo error de cada fila; los demás rechazan la petición entera. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description ORIGEN_NO_PERMITIDO: la petición llega desde una página web que no es la propia API ni uno de MRLAB_CORS_ORIGINS (decisión F29). */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Recurso no encontrado */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description CUERPO_DEMASIADO_GRANDE: el cuerpo JSON supera 1 MB (decisión F30). */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Datos no válidos o análisis bloqueado */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description El proveedor limitó las peticiones */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Fallo del proveedor de datos externo */
            502: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sin conexión con el proveedor de datos */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    report_api_report_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ReportRequest"];
            };
        };
        responses: {
            /** @description Informe HTML autocontenido en español: el mismo informe.html que va dentro del ZIP (prefijo SINTETICO_ si los datos son sintéticos). Funciona sin internet: lleva plotly.js incrustado y no carga nada externo. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/html": string;
                };
            };
            /** @description Configuración o petición inválida. Códigos propios del periodo de prueba: PERIODO_DE_PRUEBA_RESERVADO (las fechas que se mostrarían incluyen la prueba, aún no ejecutada, de un estudio del mismo par: decisión F25), PRUEBA_YA_MOSTRADA (al crear un estudio: su prueba cae en fechas que otro estudio del par ya mostró como formación o validación), DIVISION_INCOHERENTE (frozen_split no coincide con los datos: F39) y PRUEBA_SOLO_EN_ESTUDIO (include_test fuera de un estudio). Códigos de la estrategia: UMBRALES_INCONSISTENTES (los umbrales no cumplen salida < entrada < stop), CONFIGURACION_ESTRATEGIA_INVALIDA (strategy.beta_recalibration fuera de rango: la ventana entre 60 y 2.520 observaciones y al menos max(60, 2·(maxlag + 2) + 31), y la frecuencia entre 1 y la ventana) y RECALIBRACION_CON_Z_MOVIL (strategy.beta_recalibration con zscore_mode = «movil»: con β recalibrado cada tramo tiene su propio z). Códigos del análisis: CONFIGURACION_ANALISIS_INVALIDA (analysis.fdr_family mal formada: ranking_hash de 64 caracteres hexadecimales y un número par de p-values en [0, 1], entre 4 y 870, con los del par en las posiciones 0 y 1) y FAMILIA_FDR_NO_COINCIDE (los p-values de las posiciones 0 y 1 de analysis.fdr_family no coinciden con los que da el análisis del par: la familia es de otro par o de otros datos). Códigos de la división: DIVISION_INVALIDA (analysis.split con proporciones de formación, validación y prueba que no suman 1). En /backtest/compare, los errores que dependen de los datos (PERIODO_DE_PRUEBA_RESERVADO, DIVISION_INCOHERENTE y FAMILIA_FDR_NO_COINCIDE) llegan en el campo error de cada fila; los demás rechazan la petición entera. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description ORIGEN_NO_PERMITIDO: la petición llega desde una página web que no es la propia API ni uno de MRLAB_CORS_ORIGINS (decisión F29). */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Recurso no encontrado */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description CUERPO_DEMASIADO_GRANDE: el cuerpo JSON supera 1 MB (decisión F30). */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Datos no válidos o análisis bloqueado */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description El proveedor limitó las peticiones */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Fallo del proveedor de datos externo */
            502: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sin conexión con el proveedor de datos */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    replay_api_runs_replay_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "multipart/form-data": components["schemas"]["ReplayForm"];
            };
        };
        responses: {
            /** @description Archivo ZIP con operaciones.csv, diario.csv, pruebas_estadisticas.csv, informe.html, run_config.json y LEEME.txt (prefijo SINTETICO_ en todos si los datos son sintéticos). */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/zip": string;
                };
            };
            /** @description Configuración o petición inválida. Códigos propios del periodo de prueba: PERIODO_DE_PRUEBA_RESERVADO (las fechas que se mostrarían incluyen la prueba, aún no ejecutada, de un estudio del mismo par: decisión F25), PRUEBA_YA_MOSTRADA (al crear un estudio: su prueba cae en fechas que otro estudio del par ya mostró como formación o validación), DIVISION_INCOHERENTE (frozen_split no coincide con los datos: F39) y PRUEBA_SOLO_EN_ESTUDIO (include_test fuera de un estudio). Códigos de la estrategia: UMBRALES_INCONSISTENTES (los umbrales no cumplen salida < entrada < stop), CONFIGURACION_ESTRATEGIA_INVALIDA (strategy.beta_recalibration fuera de rango: la ventana entre 60 y 2.520 observaciones y al menos max(60, 2·(maxlag + 2) + 31), y la frecuencia entre 1 y la ventana) y RECALIBRACION_CON_Z_MOVIL (strategy.beta_recalibration con zscore_mode = «movil»: con β recalibrado cada tramo tiene su propio z). Códigos del análisis: CONFIGURACION_ANALISIS_INVALIDA (analysis.fdr_family mal formada: ranking_hash de 64 caracteres hexadecimales y un número par de p-values en [0, 1], entre 4 y 870, con los del par en las posiciones 0 y 1) y FAMILIA_FDR_NO_COINCIDE (los p-values de las posiciones 0 y 1 de analysis.fdr_family no coinciden con los que da el análisis del par: la familia es de otro par o de otros datos). Códigos de la división: DIVISION_INVALIDA (analysis.split con proporciones de formación, validación y prueba que no suman 1). En /backtest/compare, los errores que dependen de los datos (PERIODO_DE_PRUEBA_RESERVADO, DIVISION_INCOHERENTE y FAMILIA_FDR_NO_COINCIDE) llegan en el campo error de cada fila; los demás rechazan la petición entera. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description ORIGEN_NO_PERMITIDO: la petición llega desde una página web que no es la propia API ni uno de MRLAB_CORS_ORIGINS (decisión F29). */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Recurso no encontrado */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description El archivo supera el tamaño máximo */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Datos no válidos o análisis bloqueado */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    replay_json_api_runs_replay_json_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "multipart/form-data": components["schemas"]["ReplayJsonForm"];
            };
        };
        responses: {
            /** @description Respuesta correcta. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReplayOut"];
                };
            };
            /** @description Configuración o petición inválida. Códigos propios del periodo de prueba: PERIODO_DE_PRUEBA_RESERVADO (las fechas que se mostrarían incluyen la prueba, aún no ejecutada, de un estudio del mismo par: decisión F25), PRUEBA_YA_MOSTRADA (al crear un estudio: su prueba cae en fechas que otro estudio del par ya mostró como formación o validación), DIVISION_INCOHERENTE (frozen_split no coincide con los datos: F39) y PRUEBA_SOLO_EN_ESTUDIO (include_test fuera de un estudio). Códigos de la estrategia: UMBRALES_INCONSISTENTES (los umbrales no cumplen salida < entrada < stop), CONFIGURACION_ESTRATEGIA_INVALIDA (strategy.beta_recalibration fuera de rango: la ventana entre 60 y 2.520 observaciones y al menos max(60, 2·(maxlag + 2) + 31), y la frecuencia entre 1 y la ventana) y RECALIBRACION_CON_Z_MOVIL (strategy.beta_recalibration con zscore_mode = «movil»: con β recalibrado cada tramo tiene su propio z). Códigos del análisis: CONFIGURACION_ANALISIS_INVALIDA (analysis.fdr_family mal formada: ranking_hash de 64 caracteres hexadecimales y un número par de p-values en [0, 1], entre 4 y 870, con los del par en las posiciones 0 y 1) y FAMILIA_FDR_NO_COINCIDE (los p-values de las posiciones 0 y 1 de analysis.fdr_family no coinciden con los que da el análisis del par: la familia es de otro par o de otros datos). Códigos de la división: DIVISION_INVALIDA (analysis.split con proporciones de formación, validación y prueba que no suman 1). En /backtest/compare, los errores que dependen de los datos (PERIODO_DE_PRUEBA_RESERVADO, DIVISION_INCOHERENTE y FAMILIA_FDR_NO_COINCIDE) llegan en el campo error de cada fila; los demás rechazan la petición entera. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description ORIGEN_NO_PERMITIDO: la petición llega desde una página web que no es la propia API ni uno de MRLAB_CORS_ORIGINS (decisión F29). */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Recurso no encontrado */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description El archivo supera el tamaño máximo */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Datos no válidos o análisis bloqueado */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    list_jobs_api_jobs_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Respuesta correcta. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JobSummaryOut"][];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    get_job_api_jobs__job_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador del trabajo. */
                job_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Respuesta correcta. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JobOut"];
                };
            };
            /** @description TRABAJO_NO_ENCONTRADO: el trabajo no existe o se descartó por antigüedad (de los rankings se guardan como mucho los 10 resultados más recientes). */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Datos no válidos o análisis bloqueado */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    cancel_job_api_jobs__job_id__delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Identificador del trabajo. */
                job_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Respuesta correcta. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JobOut"];
                };
            };
            /** @description ORIGEN_NO_PERMITIDO: la petición llega desde una página web que no es la propia API ni uno de MRLAB_CORS_ORIGINS (decisión F29). */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Recurso no encontrado */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description El trabajo ya terminó */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Datos no válidos o análisis bloqueado */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Error interno inesperado */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
}
