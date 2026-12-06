/**
 * Tipos del estado global del laboratorio (Zustand).
 */
import type { ApiError, CamposCsv, ClaveSerie } from '@/api';
import type {
  AnalysisConfigIn,
  AnalysisOut,
  BacktestOut,
  CostParamsIn,
  CSVUploadOut,
  ExampleOut,
  GlossaryOut,
  HealthOut,
  LoadResponse,
  ProviderOut,
  ProxySuggestionOut,
  RunConfig,
  RunConfigIn,
  SampleSplit,
  SelectionRecord,
  SeriesMetaOut,
  SeriesRefIn,
  StrategyParamsIn,
  StudyOut,
  StudySummaryOut,
  StudyTestOut,
  StudyUpdate,
  SymbolErrorOut,
  SyntheticOut,
  SyntheticRequest,
  ThresholdCell,
  ThresholdTuningRecord,
  ThresholdTuningTemplate,
  ValidationOut,
} from '@/api/schema';

/** Operaciones asíncronas con estado de carga y error propios. */
export type Operacion =
  | 'salud'
  | 'glosario'
  | 'catalogos'
  | 'cargar'
  | 'sintetico'
  | 'csv'
  | 'validar'
  | 'analizar'
  | 'backtest'
  | 'estudios'
  | 'estudio'
  | 'prueba';

export interface EstadoOperacion {
  cargando: boolean;
  /** Último error en español (null si la última ejecución fue bien o se canceló). */
  error: ApiError | null;
}

/**
 * Par elegido: referencias de las series A y B y de sus instrumentos ejecutables
 * (proxies) opcionales. Tras cargar, cada referencia queda fijada a su `snapshot_id`.
 */
export type ParElegido = Record<ClaveSerie, SeriesRefIn | null>;

/** Metadatos (sección 2.2) de cada serie cargada. */
export type SeriesCargadas = Record<ClaveSerie, SeriesMetaOut | null>;

/**
 * Configuración en edición: solo los valores que el usuario cambió (la API completa
 * los valores por defecto; ver DEFECTOS_* en defectos.ts).
 */
export interface ConfigEdicion {
  analysis: AnalysisConfigIn;
  strategy: StrategyParamsIn;
  costs: CostParamsIn;
}

export type SeccionConfig = keyof ConfigEdicion;

/** Parámetros para cargar un par de un proveedor (POST /api/data/load). */
export interface PeticionCargaPar {
  provider: string;
  symbolA: string;
  symbolB: string;
  /** AAAA-MM-DD */
  start: string;
  /** AAAA-MM-DD */
  end: string;
  /** Forzar descarga aunque esté en caché. */
  refresh?: boolean;
}

/** Parámetros para cargar una sola serie (p. ej. el proxy ejecutable de una pierna). */
export interface PeticionCargaSerie {
  provider: string;
  symbol: string;
  start: string;
  end: string;
  refresh?: boolean;
}

export interface EstadoLab {
  // ------------------------------------------------------------ servidor
  /** GET /api/health (versión del código, estado). */
  salud: HealthOut | null;
  /** GET /api/glossary (textos para tooltips). */
  glosario: GlossaryOut | null;
  proveedores: ProviderOut[];
  ejemplos: ExampleOut[];
  proxies: ProxySuggestionOut[];

  // -------------------------------------------------------------- datos
  par: ParElegido;
  series: SeriesCargadas;
  /**
   * Avisos en español de las cargas de las series que siguen en el par (índices sin proxy,
   * SINTÉTICO, cripto, ejecutable quitado…; G118).
   */
  avisosCarga: string[];
  /** Símbolos que no se pudieron cargar (mientras su hueco no tenga otra serie; G118). */
  erroresCarga: SymbolErrorOut[];
  /** Último par SINTÉTICO generado (escenario, parámetros, nota). */
  sintetico: SyntheticOut | null;
  /** Último informe de validación del par actual. */
  validacion: ValidationOut | null;

  // ------------------------------------------------- configuración y resultados
  config: ConfigEdicion;
  /** Último análisis del par actual (con su configuración FIJADA en `analisis.config`). */
  analisis: AnalysisOut | null;
  /**
   * True si la estrategia o los costes cambiaron después del análisis: el estado del par y
   * la estadística siguen valiendo, pero las razones que dependen de la simulación
   * (p. ej. COSTES_SUPERAN_BRUTO) pueden haber cambiado. Vuelve a analizar.
   */
  analisisDesactualizado: boolean;
  /**
   * Configuración FIJADA (instantáneas, fechas de corte, semillas, hash) que corresponde a
   * los parámetros actuales: la del último análisis o backtest vigente; null si cambió algo.
   * Es la que se exporta y se reproduce.
   */
  configFijada: RunConfig | null;
  /** Último backtest (formación y validación; nunca la prueba). */
  backtest: BacktestOut | null;

  // ------------------------------------------- procedencia (fase 4: H9, H28, H33)
  /**
   * División congelada de la configuración cargada con `aplicarRunConfig` (`frozen_split`):
   * la división común del ranking en un par abierto desde él (H3) o la de un `run_config.json`.
   * Viaja en `construirRunConfig`, así el par se analiza con las MISMAS fechas que en el
   * ranking (y su familia coincide). Es propia del par: se borra al cambiarlo, y también al
   * cambiar `analysis.split` (la división nueva sustituye a la congelada).
   */
  divisionCongelada: SampleSplit | null;
  /**
   * `selection_record` (H28): el par se eligió en un ranking mirando su validación. Es propio
   * del par (D.4): se conserva al cambiar el análisis y se borra al cambiar a OTRO par (si A y
   * B siguen siendo los mismos activos, p. ej. al intercambiarlos o cambiar un ejecutable, se
   * conserva: el par se eligió igualmente con su validación).
   */
  registroSeleccion: SelectionRecord | null;
  /**
   * `threshold_tuning` (H33): procedencia de los umbrales elegidos en la rejilla de
   * validación. Sigue a los umbrales, no al par: cambiar de par lo conserva (nombra el par en
   * el que se ajustó); editar a mano entrada, salida o stop lo conserva con
   * `edited_after = true`. Solo lo borran `restaurarUmbrales()`, restablecer la estrategia,
   * otra aplicación de la rejilla (lo sustituye) y `aplicarRunConfig` (toma el de la
   * configuración cargada o ninguno).
   */
  registroUmbrales: ThresholdTuningRecord | null;
  /**
   * Aviso del último cambio del análisis que quitó la familia del ranking
   * («El análisis cambió: el par vuelve a m = 2 (familia propia).») o la división congelada.
   * Se borra al cambiar de par o cargar una configuración.
   */
  avisoAnalisis: string | null;

  // ------------------------------------------------------------- estudios
  estudios: StudySummaryOut[];
  estudioActivo: StudyOut | null;
  /** Resultado de la prueba del estudio activo (solo tras ejecutarla). */
  pruebaEstudio: StudyTestOut | null;

  // ---------------------------------------------------- operaciones e interfaz
  operaciones: Record<Operacion, EstadoOperacion>;
  ui: { panelDescarteAbierto: boolean };
}

export interface AccionesLab {
  /** Carga salud, glosario y catálogos (la App lo llama al arrancar). */
  iniciar: () => Promise<void>;
  cargarSalud: () => Promise<HealthOut | null>;
  cargarGlosario: () => Promise<GlossaryOut | null>;
  /** Proveedores, ejemplos y proxies sugeridos. */
  cargarCatalogos: () => Promise<void>;

  /** Carga A y B de un proveedor y fija el par (invalida los resultados). */
  cargarPar: (p: PeticionCargaPar) => Promise<LoadResponse | null>;
  /** Carga una serie en una posición (a, b, execA, execB). */
  cargarSerie: (clave: ClaveSerie, p: PeticionCargaSerie) => Promise<SeriesMetaOut | null>;
  /** Genera un par SINTÉTICO y lo fija como par actual. */
  generarSintetico: (p: SyntheticRequest) => Promise<SyntheticOut | null>;
  /** Sube un CSV y lo coloca en una posición. */
  subirCsv: (clave: ClaveSerie, campos: CamposCsv) => Promise<CSVUploadOut | null>;
  /** Usa unos metadatos ya conocidos (p. ej. de la caché) en una posición. */
  usarSerie: (clave: ClaveSerie, meta: SeriesMetaOut) => void;
  /** Vacía una posición (p. ej. quitar el proxy ejecutable). */
  quitarSerie: (clave: ClaveSerie) => void;
  /** Intercambia A y B (con sus ejecutables). */
  intercambiarPiernas: () => void;
  /** Vacía el par y todos los resultados. */
  limpiarPar: () => void;

  /** POST /api/data/validate con el par actual. */
  validar: () => Promise<ValidationOut | null>;

  /**
   * Cambia parámetros del análisis (invalida validación, análisis y backtest). Si el par
   * tenía la familia del ranking (`fdr_family`) y el cambio es de otro campo, la quita y lo
   * avisa en `avisoAnalisis` (los p-values ya no son los del ranking; H9). Conserva
   * `selection_record`. Cambiar `split` quita la división congelada.
   */
  setAnalisis: (cambios: Partial<AnalysisConfigIn>) => void;
  /**
   * Cambia parámetros de la estrategia (invalida el backtest; el análisis queda desactualizado).
   * Con `threshold_tuning`, unos umbrales distintos de los aplicados lo marcan
   * `edited_after = true` (H33).
   */
  setEstrategia: (cambios: Partial<StrategyParamsIn>) => void;
  /** Cambia los costes (igual que setEstrategia). */
  setCostes: (cambios: Partial<CostParamsIn>) => void;
  /**
   * Vuelve a los valores por defecto (una sección o todas). Restablecer la estrategia
   * devuelve también los umbrales a los de partida, así que borra `threshold_tuning`.
   */
  restablecerConfig: (seccion?: keyof ConfigEdicion) => void;
  /**
   * Carga un run_config.json o la configuración de una fila del ranking (par, parámetros,
   * metadatos, `frozen_split`, `fdr_family`, `selection_record` y `threshold_tuning`);
   * invalida los resultados. Nunca arrastra `include_test`.
   */
  aplicarRunConfig: (config: RunConfig | RunConfigIn) => void;
  /**
   * Aplica una celda de la rejilla de umbrales (D.3, H33): pone sus tres umbrales en la
   * estrategia y guarda `threshold_tuning` (la plantilla `tuning_record` de la respuesta con
   * `chosen` = `applied` = la celda y `edited_after = false`), SUSTITUYENDO el anterior.
   * Nunca se llama sola: la interfaz pide confirmación antes (DialogoConfirmacion).
   */
  aplicarRejilla: (plantilla: ThresholdTuningTemplate, celda: ThresholdCell) => void;
  /**
   * «Restaurar los umbrales por defecto» (H33): devuelve entrada, salida y stop a
   * DEFECTOS_ESTRATEGIA y borra `threshold_tuning`. El resto de la estrategia no cambia.
   */
  restaurarUmbrales: () => void;
  /**
   * RunConfig para enviar a la API con el estado actual (include_test siempre false).
   * Lanza ApiError «FALTAN_DATOS» si falta alguna pierna.
   */
  runConfigActual: () => RunConfigIn;

  /** POST /api/pairs/analyze con el estado actual. */
  analizar: () => Promise<AnalysisOut | null>;
  /** POST /api/backtest con el estado actual. */
  ejecutarBacktest: () => Promise<BacktestOut | null>;

  cargarEstudios: () => Promise<StudySummaryOut[] | null>;
  /** Crea un estudio con la configuración actual (congela instantáneas y división). */
  crearEstudio: (nombre?: string) => Promise<StudyOut | null>;
  abrirEstudio: (id: string) => Promise<StudyOut | null>;
  /** PUT /api/studies/{id}/config del estudio activo (puede contaminar la prueba). */
  actualizarEstudio: (cambios: StudyUpdate) => Promise<StudyOut | null>;
  /**
   * Ejecuta la prueba del estudio activo (POST /api/studies/{id}/test): ÚNICA vía para ver
   * el periodo de prueba. Pide confirmación al usuario ANTES de llamarla.
   */
  ejecutarPruebaEstudio: () => Promise<StudyTestOut | null>;
  eliminarEstudio: (id: string) => Promise<boolean>;
  cerrarEstudio: () => void;

  limpiarError: (op: Operacion) => void;
  /**
   * Cancela la petición en curso de una operación (p. ej. una descarga lenta de `cargar`).
   * El resultado, si llega después, se descarta; no deja error. No hace nada si no hay
   * ninguna en curso.
   */
  cancelarOperacion: (op: Operacion) => void;
  alternarPanelDescarte: (abierto?: boolean) => void;
  /**
   * Borra el último análisis y el backtest (y la configuración fijada) sin tocar el par, la
   * configuración ni los estudios; cancela los que estén en curso. Lo usa «Volver a
   * intentarlo» en la cabecera y el panel lateral (decisión G114).
   */
  descartarAnalisis: () => void;
  /** Vuelve al estado inicial (conserva salud, glosario y catálogos). */
  reiniciar: () => void;
}

export type LabState = EstadoLab & AccionesLab;
