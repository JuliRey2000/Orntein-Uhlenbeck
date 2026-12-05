/**
 * Funciones tipadas para cada operación de la API del laboratorio.
 *
 * Todas devuelven los datos de la respuesta o lanzan `ApiError` (mensaje en
 * español). Todas aceptan `{ signal }` para cancelar (p. ej. al cambiar de par).
 *
 * Regla de la prueba fuera de muestra (8.1, F2, F24–F26): la interfaz NUNCA envía
 * `include_test: true` a /pairs/analyze, /backtest, /backtest/compare, /export ni al
 * crear un estudio. Estas funciones lo comprueban y rechazan con `ApiError`
 * («PRUEBA_SOLO_EN_ESTUDIO») sin llamar a la API. La única vía para ver la prueba
 * es `ejecutarPruebaEstudio(id)`.
 */
import { crearCliente, desenvolver, type ClienteApi } from './cliente';
import { descargaDesdeRespuesta, type Descarga } from './descargas';
import { ApiError, CODIGOS_CLIENTE } from './errores';
import type {
  AnalysisOut,
  AssetInfoOut,
  AssetMetadataOut,
  BacktestOut,
  CorrelationOut,
  CorrelationRequest,
  CSVUploadForm,
  CSVUploadOut,
  ExampleOut,
  GlossaryOut,
  HealthOut,
  JobAccepted,
  JobOut,
  JobSummaryOut,
  LoadRequest,
  LoadResponse,
  ProviderOut,
  ProxySuggestionOut,
  ReplayOut,
  RunConfigIn,
  SeriesDataOut,
  SeriesMetaOut,
  SimulateRequest,
  SimulationOut,
  StudyOut,
  StudySummaryOut,
  StudyTestOut,
  StudyUpdate,
  SyntheticOut,
  SyntheticRequest,
  ValidateRequest,
  ValidationOut,
} from './schema';

/** Opciones comunes de cada llamada. */
export interface OpcionesLlamada {
  /** Cancela la petición (la promesa se rechaza con una ApiError de cancelación). */
  signal?: AbortSignal;
}

/** Campos del formulario de subida de un CSV (`POST /api/data/csv`). */
export interface CamposCsv {
  /** Archivo CSV con columnas date, close (opcionales open, high, low, volume). */
  archivo: Blob;
  /** Nombre del archivo (si `archivo` no es un File); decide la marca SINTETICO_ (D10). */
  nombreArchivo?: string;
  symbol: string;
  /** Código ISO de 3 letras (USD, EUR, MXN…). */
  currency: string;
  /** accion, etf, indice, futuro, cripto, divisa u otro. */
  asset_class: CSVUploadForm['asset_class'];
  /** cierre_ajustado, cierre o sintetico. */
  price_type: CSVUploadForm['price_type'];
  name?: string;
  /** HISTORICO o SINTETICO (un indicio de datos sintéticos siempre gana, D10). */
  origin?: 'HISTORICO' | 'SINTETICO';
  seed?: number;
}

/** Lanza si la configuración pide la prueba fuera de un estudio. */
export function exigirSinPrueba(config: RunConfigIn, operacion: string): void {
  if (config.include_test === true) {
    throw new ApiError(
      CODIGOS_CLIENTE.PRUEBA_SOLO_EN_ESTUDIO,
      `La interfaz no puede pedir el periodo de prueba en «${operacion}»: la prueba fuera de ` +
        'muestra solo se ejecuta una vez, dentro de un estudio (pestaña «6. Backtest y riesgo»).',
    );
  }
}

function formularioCsv(c: CamposCsv): FormData {
  const f = new FormData();
  const nombre = c.nombreArchivo ?? (c.archivo instanceof File ? c.archivo.name : 'serie.csv');
  f.append('file', c.archivo, nombre);
  f.append('symbol', c.symbol);
  f.append('currency', c.currency);
  f.append('asset_class', c.asset_class);
  f.append('price_type', c.price_type);
  if (c.name !== undefined) f.append('name', c.name);
  if (c.origin !== undefined) f.append('origin', c.origin);
  if (c.seed !== undefined) f.append('seed', String(c.seed));
  return f;
}

function formularioArchivo(archivo: Blob, extra: Record<string, string> = {}): FormData {
  const f = new FormData();
  f.append('file', archivo, archivo instanceof File ? archivo.name : 'run_config.json');
  for (const [k, v] of Object.entries(extra)) f.append(k, v);
  return f;
}

/** Crea el conjunto de funciones sobre un cliente (inyectable en pruebas). */
export function crearApi(cliente: ClienteApi = crearCliente()) {
  return {
    // ---------------------------------------------------------------- meta
    /** GET /api/health — estado del servicio, versión del código y aviso. */
    salud: (o: OpcionesLlamada = {}): Promise<HealthOut> =>
      desenvolver(cliente.GET('/api/health', { signal: o.signal })),

    /** GET /api/providers — proveedores habilitados (sin claves). */
    proveedores: (o: OpcionesLlamada = {}): Promise<ProviderOut[]> =>
      desenvolver(cliente.GET('/api/providers', { signal: o.signal })),

    /** GET /api/examples — pares de ejemplo (ninguno se asume cointegrado). */
    ejemplos: (o: OpcionesLlamada = {}): Promise<ExampleOut[]> =>
      desenvolver(cliente.GET('/api/examples', { signal: o.signal })),

    /** GET /api/proxies — proxies sugeridos para índices y futuros. */
    proxies: (o: OpcionesLlamada = {}): Promise<ProxySuggestionOut[]> =>
      desenvolver(cliente.GET('/api/proxies', { signal: o.signal })),

    /** GET /api/glossary — textos en español para tooltips. */
    glosario: (o: OpcionesLlamada = {}): Promise<GlossaryOut> =>
      desenvolver(cliente.GET('/api/glossary', { signal: o.signal })),

    // -------------------------------------------------------------- activos
    /** GET /api/assets/search?q=&provider= */
    buscarActivos: (
      q: string,
      provider?: string,
      o: OpcionesLlamada = {},
    ): Promise<AssetInfoOut[]> =>
      desenvolver(
        cliente.GET('/api/assets/search', {
          params: { query: { q, ...(provider ? { provider } : {}) } },
          signal: o.signal,
        }),
      ),

    /** GET /api/assets/metadata?provider=&symbol= — incluye el proxy SUGERIDO si no es ejecutable. */
    metadatosActivo: (
      symbol: string,
      provider?: string,
      o: OpcionesLlamada = {},
    ): Promise<AssetMetadataOut> =>
      desenvolver(
        cliente.GET('/api/assets/metadata', {
          params: { query: { symbol, ...(provider ? { provider } : {}) } },
          signal: o.signal,
        }),
      ),

    // ---------------------------------------------------------------- datos
    /** POST /api/data/load — carga 1..30 símbolos de un proveedor (con caché). */
    cargarDatos: (cuerpo: LoadRequest, o: OpcionesLlamada = {}): Promise<LoadResponse> =>
      desenvolver(cliente.POST('/api/data/load', { body: cuerpo, signal: o.signal })),

    /** POST /api/data/synthetic — par SINTÉTICO (queda en la caché con su snapshot_id). */
    generarSintetico: (cuerpo: SyntheticRequest, o: OpcionesLlamada = {}): Promise<SyntheticOut> =>
      desenvolver(cliente.POST('/api/data/synthetic', { body: cuerpo, signal: o.signal })),

    /** GET /api/data/cache — series en la caché local (nunca descarga). */
    cache: (
      filtro: { provider?: string; symbol?: string } = {},
      o: OpcionesLlamada = {},
    ): Promise<SeriesMetaOut[]> =>
      desenvolver(cliente.GET('/api/data/cache', { params: { query: filtro }, signal: o.signal })),

    /** GET /api/data/series — precios de una instantánea (sin rellenar fechas). */
    serie: (
      snapshotId: string,
      rango: { start?: string; end?: string } = {},
      o: OpcionesLlamada = {},
    ): Promise<SeriesDataOut> =>
      desenvolver(
        cliente.GET('/api/data/series', {
          params: { query: { snapshot_id: snapshotId, ...rango } },
          signal: o.signal,
        }),
      ),

    /** POST /api/data/validate — informe de validación del par (sección 2.3). */
    validar: (cuerpo: ValidateRequest, o: OpcionesLlamada = {}): Promise<ValidationOut> =>
      desenvolver(cliente.POST('/api/data/validate', { body: cuerpo, signal: o.signal })),

    /** POST /api/data/csv (multipart) — registra un CSV en la caché. */
    subirCsv: (campos: CamposCsv, o: OpcionesLlamada = {}): Promise<CSVUploadOut> => {
      const formulario = formularioCsv(campos);
      return desenvolver(
        cliente.POST('/api/data/csv', {
          // El tipo generado describe el archivo como string; se envía FormData.
          body: {} as CSVUploadForm,
          bodySerializer: () => formulario,
          signal: o.signal,
        }),
      );
    },

    // ------------------------------------------------------------- análisis
    /** POST /api/correlations — explorador de relaciones (sección 3). */
    correlaciones: (cuerpo: CorrelationRequest, o: OpcionesLlamada = {}): Promise<CorrelationOut> =>
      desenvolver(cliente.POST('/api/correlations', { body: cuerpo, signal: o.signal })),

    /**
     * POST /api/pairs/analyze — análisis completo del par (con los backtests de formación y
     * validación, F4). Devuelve la configuración FIJADA en `config`: guárdala.
     */
    analizar: async (config: RunConfigIn, o: OpcionesLlamada = {}): Promise<AnalysisOut> => {
      exigirSinPrueba(config, 'analizar el par');
      return desenvolver(cliente.POST('/api/pairs/analyze', { body: config, signal: o.signal }));
    },

    /** POST /api/ou/simulate — simulación SINTÉTICA de un OU (transición exacta). */
    simularOU: (cuerpo: SimulateRequest, o: OpcionesLlamada = {}): Promise<SimulationOut> =>
      desenvolver(cliente.POST('/api/ou/simulate', { body: cuerpo, signal: o.signal })),

    // ------------------------------------------------------------- backtest
    /** POST /api/backtest — segmentos de formación y validación (nunca la prueba). */
    backtest: async (config: RunConfigIn, o: OpcionesLlamada = {}): Promise<BacktestOut> => {
      exigirSinPrueba(config, 'backtest');
      return desenvolver(cliente.POST('/api/backtest', { body: config, signal: o.signal }));
    },

    /** POST /api/backtest/compare — 202 con el trabajo; espera el resultado con `esperarTrabajo`. */
    compararBacktests: async (
      configs: RunConfigIn[],
      o: OpcionesLlamada = {},
    ): Promise<JobAccepted> => {
      configs.forEach((c, i) => exigirSinPrueba(c, `comparar pares (par ${i + 1})`));
      return desenvolver(
        cliente.POST('/api/backtest/compare', { body: { configs }, signal: o.signal }),
      );
    },

    // ------------------------------------------------------------- trabajos
    /** GET /api/jobs — trabajos en segundo plano. */
    trabajos: (o: OpcionesLlamada = {}): Promise<JobSummaryOut[]> =>
      desenvolver(cliente.GET('/api/jobs', { signal: o.signal })),

    /** GET /api/jobs/{id} — progreso y, al terminar, resultado o error. */
    trabajo: (id: string, o: OpcionesLlamada = {}): Promise<JobOut> =>
      desenvolver(
        cliente.GET('/api/jobs/{job_id}', { params: { path: { job_id: id } }, signal: o.signal }),
      ),

    /** DELETE /api/jobs/{id} — cancela (409 si ya terminó). */
    cancelarTrabajo: (id: string, o: OpcionesLlamada = {}): Promise<JobOut> =>
      desenvolver(
        cliente.DELETE('/api/jobs/{job_id}', {
          params: { path: { job_id: id } },
          signal: o.signal,
        }),
      ),

    // ------------------------------------------------------------- estudios
    /** GET /api/studies */
    estudios: (o: OpcionesLlamada = {}): Promise<StudySummaryOut[]> =>
      desenvolver(cliente.GET('/api/studies', { signal: o.signal })),

    /** POST /api/studies — congela la configuración (instantáneas y división). */
    crearEstudio: async (
      config: RunConfigIn,
      nombre = '',
      o: OpcionesLlamada = {},
    ): Promise<StudyOut> => {
      exigirSinPrueba(config, 'crear un estudio');
      return desenvolver(
        cliente.POST('/api/studies', { body: { config, name: nombre }, signal: o.signal }),
      );
    },

    /** GET /api/studies/{id} */
    estudio: (id: string, o: OpcionesLlamada = {}): Promise<StudyOut> =>
      desenvolver(
        cliente.GET('/api/studies/{study_id}', {
          params: { path: { study_id: id } },
          signal: o.signal,
        }),
      ),

    /** PUT /api/studies/{id}/config — cambios parciales (contamina si la prueba ya se vio). */
    actualizarEstudio: (
      id: string,
      cambios: StudyUpdate,
      o: OpcionesLlamada = {},
    ): Promise<StudyOut> =>
      desenvolver(
        cliente.PUT('/api/studies/{study_id}/config', {
          params: { path: { study_id: id } },
          body: cambios,
          signal: o.signal,
        }),
      ),

    /**
     * POST /api/studies/{id}/test — ÚNICA vía para ejecutar el periodo de prueba (una vez).
     * Pide confirmación explícita en la interfaz antes de llamarla.
     */
    ejecutarPruebaEstudio: (id: string, o: OpcionesLlamada = {}): Promise<StudyTestOut> =>
      desenvolver(
        cliente.POST('/api/studies/{study_id}/test', {
          params: { path: { study_id: id } },
          signal: o.signal,
        }),
      ),

    /** DELETE /api/studies/{id} — 204. */
    eliminarEstudio: async (id: string, o: OpcionesLlamada = {}): Promise<void> => {
      await desenvolver(
        cliente.DELETE('/api/studies/{study_id}', {
          params: { path: { study_id: id } },
          signal: o.signal,
        }),
      );
    },

    /** GET /api/studies/{id}/export — ZIP del estudio (con la marca de contaminación). */
    exportarEstudio: async (
      id: string,
      excelEs = false,
      o: OpcionesLlamada = {},
    ): Promise<Descarga> => {
      const llamada = cliente.GET('/api/studies/{study_id}/export', {
        params: { path: { study_id: id }, query: { excel_es: excelEs } },
        parseAs: 'blob',
        signal: o.signal,
      });
      return descargaConNombre(llamada, `estudio_${id.slice(0, 8)}.zip`);
    },

    // ----------------------------------------------------------- exportación
    /** POST /api/export — ZIP de la configuración (prefijo SINTETICO_ si aplica). */
    exportar: async (
      config: RunConfigIn,
      excelEs = false,
      o: OpcionesLlamada = {},
    ): Promise<Descarga> => {
      exigirSinPrueba(config, 'exportar');
      const llamada = cliente.POST('/api/export', {
        body: { config, excel_es: excelEs },
        parseAs: 'blob',
        signal: o.signal,
      });
      return descargaConNombre(llamada, 'exportacion.zip');
    },

    /**
     * POST /api/report — informe HTML autocontenido (el informe.html del ZIP de /api/export,
     * mismos bytes; funciona sin internet). Sin la prueba: esa va en `informeEstudio`.
     */
    informe: async (config: RunConfigIn, o: OpcionesLlamada = {}): Promise<Descarga> => {
      exigirSinPrueba(config, 'generar el informe');
      const llamada = cliente.POST('/api/report', {
        body: { config },
        parseAs: 'blob',
        signal: o.signal,
      });
      return descargaConNombre(llamada, 'informe.html');
    },

    /**
     * GET /api/studies/{id}/report — informe HTML del estudio (con la prueba solo si ya se
     * ejecutó, y su estado de contaminación).
     */
    informeEstudio: async (id: string, o: OpcionesLlamada = {}): Promise<Descarga> => {
      const llamada = cliente.GET('/api/studies/{study_id}/report', {
        params: { path: { study_id: id } },
        parseAs: 'blob',
        signal: o.signal,
      });
      return descargaConNombre(llamada, `informe_estudio_${id.slice(0, 8)}.html`);
    },

    /** POST /api/runs/replay (multipart) — el mismo ZIP byte a byte desde run_config.json. */
    reproducir: async (
      archivo: Blob,
      excelEs = false,
      o: OpcionesLlamada = {},
    ): Promise<Descarga> => {
      const formulario = formularioArchivo(archivo, { excel_es: String(excelEs) });
      const llamada = cliente.POST('/api/runs/replay', {
        body: {} as never,
        bodySerializer: () => formulario,
        parseAs: 'blob',
        signal: o.signal,
      });
      return descargaConNombre(llamada, 'reproduccion.zip');
    },

    /** POST /api/runs/replay/json (multipart) — análisis y backtest reproducidos, en JSON. */
    reproducirJson: (archivo: Blob, o: OpcionesLlamada = {}): Promise<ReplayOut> => {
      const formulario = formularioArchivo(archivo);
      return desenvolver(
        cliente.POST('/api/runs/replay/json', {
          body: {} as never,
          bodySerializer: () => formulario,
          signal: o.signal,
        }),
      );
    },
  };
}

/** Tipo del objeto de funciones de la API (para inyectarlo en el store y en pruebas). */
export type ApiLab = ReturnType<typeof crearApi>;

async function descargaConNombre(
  llamada: Promise<{ data?: Blob; error?: unknown; response: Response }>,
  porDefecto: string,
): Promise<Descarga> {
  let respuesta: Response | undefined;
  const blob = await desenvolver(
    llamada.then((r) => {
      respuesta = r.response;
      return r;
    }),
  );
  if (!respuesta) throw ApiError.sinConexion();
  return descargaDesdeRespuesta(blob, respuesta, porDefecto);
}

/** Funciones de la API sobre el mismo origen (Vite o nginx reenvían /api). */
export const api: ApiLab = crearApi();
