/**
 * Estado global del laboratorio (Zustand): el par elegido, sus metadatos, la
 * configuración en edición, el último análisis (con su configuración FIJADA), el
 * último backtest, los estudios y el estado de carga/error de cada operación.
 *
 * Reglas de invalidación (para no mostrar resultados que no corresponden a lo elegido):
 * - Cambiar el par (cargar, generar, subir, usar, quitar, intercambiar, aplicar un
 *   run_config) → se borran validación, análisis, backtest, configuración fijada y el
 *   estudio activo; las peticiones en curso de esas operaciones se cancelan.
 * - Las operaciones que traen series ('cargar', 'sintetico', 'csv') son una sola familia
 *   (decisiones G98 y G109): cada carga sabe qué huecos del par sustituye (A, B, sus
 *   ejecutables o el par entero). Empezar una carga, o cualquier otro cambio del par, cancela
 *   las cargas en curso que sustituyen alguno de los MISMOS huecos; las de otros huecos
 *   siguen («Cargar solo A» no se pierde al subir un CSV para B). Así una carga lenta no
 *   sustituye después, en silencio, lo que el alumno ya eligió (ni borra su análisis), y si
 *   se cancela una carga por otra elección, «Avisos de la carga de las series» lo dice.
 * - El ejecutable (proxy) de A o de B pertenece a la serie para la que se eligió (G117):
 *   cambiar esa serie por otro activo, o quitarla, quita también su ejecutable (y cancela las
 *   cargas de ejecutable en curso para la serie anterior) y lo avisa.
 * - Los avisos y errores de cada carga quedan ligados a los huecos que trajo (G118): se
 *   muestran mientras sus series sigan en el par, aunque después termine otra carga de otro
 *   hueco.
 * - Cambiar parámetros del análisis → se borran validación, análisis, backtest y
 *   configuración fijada.
 * - Cambiar estrategia o costes → se borra el backtest y la configuración fijada; el
 *   análisis se conserva marcado `analisisDesactualizado` (su estado no cambia, pero las
 *   razones que dependen de la simulación sí pueden cambiar).
 * - Un resultado que llega después de un cambio que lo invalida se descarta.
 *
 * Procedencia (fase 4, decisiones H9, H28 y H33; diseño D.3 y D.4):
 * - La familia del ranking (`config.analysis.fdr_family`) y la división congelada
 *   (`divisionCongelada`, la común del ranking) dependen de los datos del par: se borran al
 *   cambiarlo. Cambiar otro campo del análisis quita la familia (el par vuelve a m = 2) y lo
 *   avisa en `avisoAnalisis`; cambiar `analysis.split` quita la división congelada.
 * - `registroSeleccion` (`selection_record`) es propio del par: se conserva al cambiar el
 *   análisis y se borra al pasar a otro par (otros activos A y B).
 * - `registroUmbrales` (`threshold_tuning`) sigue a los umbrales, no al par: cambiar de par lo
 *   conserva; editarlos a mano lo marca `edited_after = true`; solo lo borran
 *   `restaurarUmbrales()`, restablecer la estrategia, otra aplicación de la rejilla (lo
 *   sustituye) y `aplicarRunConfig` (toma el de la configuración cargada o ninguno).
 * - Los cuatro viajan en `construirRunConfig`; `include_test` es siempre false.
 *
 * Estado de la API (decisión G99): GET /api/health no se consulta solo al cargar. Si
 * cualquier petición falla por falta de conexión (API_NO_DISPONIBLE), `operaciones.salud`
 * pasa a error («API no disponible» en la cabecera); si después cualquier petición va bien,
 * se vuelve a comprobar la salud, y al recuperarla se repiten las cargas de fondo que
 * fallaron por la conexión (glosario, catálogos, estudios). Mientras dura el error, la App
 * vuelve a comprobar la salud cada `INTERVALO_SALUD_MS`.
 */
import { createStore, type StoreApi } from 'zustand/vanilla';

import { api as apiPorDefecto, type ApiLab, type ClaveSerie } from '@/api';
import { ApiError, CODIGOS_CLIENTE, aApiError } from '@/api/errores';
import type {
  AnalysisConfigIn,
  RunConfigIn,
  SeriesMetaOut,
  SeriesRefIn,
  StrategyParamsIn,
  SymbolErrorOut,
  ThresholdTuningRecord,
} from '@/api/schema';
import { refDesdeMeta } from '@/api/tipos';
import { enumerar } from '@/lib/format';

import { mismosUmbrales, umbralesDe } from './defectos';
import { comprobada, FORMA } from './forma';
import { clavePar } from './selectores';
import type {
  ConfigEdicion,
  EstadoLab,
  EstadoOperacion,
  LabState,
  Operacion,
  ParElegido,
  SeccionConfig,
  SeriesCargadas,
} from './tipos';

/**
 * Aviso al quitar la familia del ranking por un cambio del análisis (H9): con otra
 * configuración los p-values del par ya no son los del ranking.
 */
export const AVISO_FAMILIA_QUITADA = 'El análisis cambió: el par vuelve a m = 2 (familia propia).';

/** Aviso al quitar la división congelada (la común del ranking) por cambiar `analysis.split`. */
export const AVISO_DIVISION_QUITADA =
  'La división cambió: ya no se usan las fechas de corte de la configuración cargada (la división común del ranking), sino la nueva división del análisis.';

const CLAVES: ClaveSerie[] = ['a', 'b', 'execA', 'execB'];

const OPERACIONES: Operacion[] = [
  'salud',
  'glosario',
  'catalogos',
  'cargar',
  'sintetico',
  'csv',
  'validar',
  'analizar',
  'backtest',
  'estudios',
  'estudio',
  'prueba',
];

/** Operaciones cuyo resultado depende del par: se cancelan al cambiarlo. */
const OPS_DEL_PAR: Operacion[] = ['validar', 'analizar', 'backtest', 'estudio', 'prueba'];

/** Cada cuánto se vuelve a comprobar GET /api/health mientras la API no responde (G99). */
export const INTERVALO_SALUD_MS = 15_000;

/** Operaciones que traen series del par: se cancelan entre sí si sustituyen un mismo hueco. */
const CARGAS_DEL_PAR: Operacion[] = ['cargar', 'sintetico', 'csv'];

/** Nombre de cada hueco del par en los avisos («la carga de KO para A»). */
const NOMBRE_HUECO: Record<ClaveSerie, string> = {
  a: 'A',
  b: 'B',
  execA: 'el ejecutable de A',
  execB: 'el ejecutable de B',
};

/** Ejecutable (proxy) de cada serie del par (G117). */
const EJECUTABLE_DE: Partial<Record<ClaveSerie, ClaveSerie>> = { a: 'execA', b: 'execB' };

/** Hueco que ocupa cada uno al intercambiar A y B. */
const INTERCAMBIO: Record<ClaveSerie, ClaveSerie> = {
  a: 'b',
  b: 'a',
  execA: 'execB',
  execB: 'execA',
};

/** True si dos referencias son el mismo activo (proveedor y símbolo; la instantánea da igual). */
function mismoActivo(x: SeriesRefIn | null, y: SeriesRefIn | null): boolean {
  return (
    !!x &&
    !!y &&
    x.provider === y.provider &&
    x.symbol.trim().toUpperCase() === y.symbol.trim().toUpperCase()
  );
}

/**
 * Avisos y errores de una carga, ligados a los huecos del par cuyas series trajo (G118). Se
 * muestran mientras alguna de esas series siga en el par.
 */
interface EntradaCarga {
  huecos: ClaveSerie[];
  avisos: string[];
  errores: SymbolErrorOut[];
}

/** El hueco como objeto de una acción («quitaste la serie A»). */
const OBJETO_HUECO: Record<ClaveSerie, string> = {
  a: 'la serie A',
  b: 'la serie B',
  execA: 'el ejecutable de A',
  execB: 'el ejecutable de B',
};

/** Una carga en curso: qué huecos sustituye y cómo se nombra en un aviso (G109). */
interface CargaEnCurso {
  /** Huecos del par que sustituye (la carga de un par entero también vacía los ejecutables). */
  huecos: readonly ClaveSerie[];
  /** Huecos para los que trae una serie (en «Cargar A y B» y en el SINTÉTICO, A y B). */
  trae: readonly ClaveSerie[];
  descripcion: string;
  /** Avisos de las cargas que canceló al empezar (se conservan al aplicar su resultado). */
  avisos?: string[];
}

/**
 * Aviso de una carga cancelada (decisión G112). `motivo` es la elección que la sustituye,
 * redactada para seguir a «porque» («empezó la subida del CSV para B», «elegiste XOM para
 * A»); `sustituye`, los huecos que cambia esa elección. Si la carga cancelada traía series
 * para otros huecos, el aviso dice que esas no se cargaron (no que se sustituyeron).
 */
function avisoCancelacion(
  cancelada: CargaEnCurso,
  motivo: string,
  sustituye: readonly ClaveSerie[],
): string {
  const sinCargar = cancelada.trae.filter((h) => !sustituye.includes(h));
  const aviso = `Se canceló ${cancelada.descripcion}, que seguía en curso, porque ${motivo}.`;
  if (sinCargar.length === 0) return aviso;
  const series = enumerar(sinCargar.map((h) => NOMBRE_HUECO[h]));
  return sinCargar.length === 1
    ? `${aviso} La serie ${series} no se cargó: vuelve a elegirla si la necesitas.`
    : `${aviso} Las series ${series} no se cargaron: vuelve a elegirlas si las necesitas.`;
}

function operacionesIniciales(): Record<Operacion, EstadoOperacion> {
  return Object.fromEntries(
    OPERACIONES.map((op) => [op, { cargando: false, error: null }]),
  ) as Record<Operacion, EstadoOperacion>;
}

const parVacio = (): ParElegido => ({ a: null, b: null, execA: null, execB: null });
const seriesVacias = (): SeriesCargadas => ({ a: null, b: null, execA: null, execB: null });
const configVacia = (): ConfigEdicion => ({ analysis: {}, strategy: {}, costs: {} });

export function estadoInicial(): EstadoLab {
  return {
    salud: null,
    glosario: null,
    proveedores: [],
    ejemplos: [],
    proxies: [],
    par: parVacio(),
    series: seriesVacias(),
    avisosCarga: [],
    erroresCarga: [],
    sintetico: null,
    validacion: null,
    config: configVacia(),
    analisis: null,
    analisisDesactualizado: false,
    configFijada: null,
    backtest: null,
    divisionCongelada: null,
    registroSeleccion: null,
    registroUmbrales: null,
    avisoAnalisis: null,
    estudios: [],
    estudioActivo: null,
    pruebaEstudio: null,
    operaciones: operacionesIniciales(),
    ui: { panelDescarteAbierto: true },
  };
}

/**
 * Resultados que dejan de valer al cambiar el par, con la división congelada y el aviso del
 * análisis (dependen de los datos del par). La familia del ranking y `selection_record` los
 * trata `cambiarPar`; `threshold_tuning` sigue a los umbrales y no se toca (H33).
 */
function sinResultadosDelPar(): Partial<EstadoLab> {
  return {
    validacion: null,
    analisis: null,
    analisisDesactualizado: false,
    configFijada: null,
    backtest: null,
    estudioActivo: null,
    pruebaEstudio: null,
    divisionCongelada: null,
    avisoAnalisis: null,
  };
}

/** El análisis sin la familia del ranking (vuelve a m = 2). */
function sinFamilia(analysis: AnalysisConfigIn): AnalysisConfigIn {
  const { fdr_family: _familia, ...resto } = analysis;
  return resto;
}

/**
 * `threshold_tuning` tras cambiar la estrategia (H33): unos umbrales distintos de los
 * aplicados lo marcan `edited_after = true` (regla conservadora: se editaron viendo la
 * rejilla). Una vez marcado, sigue marcado.
 */
function trasEditarUmbrales(
  registro: ThresholdTuningRecord | null,
  estrategia: StrategyParamsIn,
): ThresholdTuningRecord | null {
  if (!registro || registro.edited_after === true) return registro;
  if (mismosUmbrales(umbralesDe(estrategia), registro.applied)) return registro;
  return { ...registro, edited_after: true };
}

function igual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Aplica cambios parciales; las claves con `undefined` vuelven al valor por defecto. */
function aplicarCambios<T extends object>(actual: T, cambios: Partial<T>): T {
  const r = { ...actual } as Record<string, unknown>;
  for (const [k, v] of Object.entries(cambios)) {
    if (v === undefined) delete r[k];
    else r[k] = v;
  }
  return r as T;
}

/** Lo que necesita `construirRunConfig`: el par, la configuración y su procedencia. */
export type EstadoRunConfig = Pick<EstadoLab, 'par' | 'config'> &
  Partial<Pick<EstadoLab, 'divisionCongelada' | 'registroSeleccion' | 'registroUmbrales'>>;

/**
 * Construye el RunConfig a enviar con el par, la configuración en edición (con
 * `analysis.fdr_family` si la hay) y su procedencia: `frozen_split` (división congelada),
 * `threshold_tuning` y `selection_record`, solo si existen.
 * Nunca incluye la prueba (include_test: false). Lanza si falta una pierna.
 */
export function construirRunConfig(s: EstadoRunConfig): RunConfigIn {
  const { a, b, execA, execB } = s.par;
  if (!a || !b) {
    throw new ApiError(
      CODIGOS_CLIENTE.FALTAN_DATOS,
      'Primero elige o genera las dos series del par en «1. Universo y datos».',
    );
  }
  const config: RunConfigIn = {
    pair: {
      a: { ...a },
      b: { ...b },
      exec_a: execA ? { ...execA } : null,
      exec_b: execB ? { ...execB } : null,
    },
    include_test: false,
  };
  if (Object.keys(s.config.analysis).length) config.analysis = { ...s.config.analysis };
  if (Object.keys(s.config.strategy).length) config.strategy = { ...s.config.strategy };
  if (Object.keys(s.config.costs).length) config.costs = { ...s.config.costs };
  if (s.divisionCongelada) config.frozen_split = { ...s.divisionCongelada };
  if (s.registroUmbrales) config.threshold_tuning = { ...s.registroUmbrales };
  if (s.registroSeleccion) config.selection_record = { ...s.registroSeleccion };
  return config;
}

/** Busca, en una lista de metadatos, la serie de una referencia (proveedor y símbolo). */
function metaDeRef(
  ref: SeriesRefIn | null | undefined,
  metas: SeriesMetaOut[],
): SeriesMetaOut | null {
  if (!ref) return null;
  const sym = ref.symbol.trim().toUpperCase();
  return (
    metas.find(
      (m) =>
        m.asset.symbol.trim().toUpperCase() === sym &&
        m.asset.provider === ref.provider &&
        (!ref.snapshot_id || !m.snapshot_id || m.snapshot_id === ref.snapshot_id),
    ) ?? null
  );
}

export type LabStore = StoreApi<LabState>;

/**
 * Crea un store del laboratorio. La App usa `labStore` (más abajo); las pruebas crean
 * el suyo con una API falsa: `crearLabStore(apiFalsa)`.
 */
export function crearLabStore(api: ApiLab = apiPorDefecto): LabStore {
  /** Controladores de las peticiones en curso, por operación. */
  const controladores = new Map<Operacion, AbortController>();
  /** Huecos que sustituye cada carga en curso de la familia (G109). */
  const cargasEnCurso = new Map<Operacion, CargaEnCurso>();
  /** Avisos y errores de las cargas cuyas series siguen en el par (G118). */
  let registroCarga: EntradaCarga[] = [];
  /** Se incrementa cuando cambia el par o el análisis: invalida resultados en curso. */
  let genPar = 0;
  /** Se incrementa cuando cambian la estrategia o los costes. */
  let genEstrategia = 0;

  return createStore<LabState>()((set, get) => {
    function setOp(op: Operacion, cambios: Partial<EstadoOperacion>) {
      set((s) => ({
        operaciones: { ...s.operaciones, [op]: { ...s.operaciones[op], ...cambios } },
      }));
    }

    function cancelar(ops: Operacion[]) {
      for (const op of ops) {
        controladores.get(op)?.abort();
        controladores.delete(op);
        cargasEnCurso.delete(op);
        if (get().operaciones[op].cargando) setOp(op, { cargando: false });
      }
    }

    /**
     * Ejecuta una operación con su estado de carga y error. Cancela la anterior de la misma
     * operación. Devuelve null si falla o se cancela (el error queda en `operaciones[op]`).
     */
    async function ejecutar<T>(
      op: Operacion,
      tarea: (signal: AbortSignal) => Promise<T>,
      aplicar: (resultado: T) => void,
      vigente: () => boolean = () => true,
    ): Promise<T | null> {
      controladores.get(op)?.abort();
      const c = new AbortController();
      controladores.set(op, c);
      // La salud conserva su error mientras se vuelve a comprobar (sin parpadeo a «conectada»).
      setOp(op, op === 'salud' ? { cargando: true } : { cargando: true, error: null });
      try {
        const resultado = await tarea(c.signal);
        if (c.signal.aborted || !vigente()) {
          // Resultado obsoleto (cambió el par o la configuración): se descarta.
          if (controladores.get(op) === c) setOp(op, { cargando: false });
          return null;
        }
        aplicar(resultado);
        setOp(op, { cargando: false, error: null });
        // La API respondió: si la cabecera la daba por caída, se vuelve a comprobar (G99).
        if (op !== 'salud' && get().operaciones.salud.error) void get().cargarSalud();
        return resultado;
      } catch (e) {
        const error = aApiError(e);
        if (controladores.get(op) === c) {
          setOp(op, { cargando: false, error: error.esCancelacion ? null : error });
        }
        // Sin conexión: la cabecera deja de decir «API conectada» (G99).
        if (error.esDeConexion && op !== 'salud') setOp('salud', { error });
        return null;
      } finally {
        if (controladores.get(op) === c) controladores.delete(op);
      }
    }

    /**
     * Cancela las cargas en curso (salvo `excepto`) que sustituyen alguno de `huecos` y
     * devuelve un aviso por cada una que dice qué elección la sustituyó (`motivo`; G109 y
     * G112). Las cargas de otros huecos siguen.
     */
    function cancelarCargasDe(
      huecos: readonly ClaveSerie[],
      motivo: string,
      excepto?: Operacion,
    ): string[] {
      const avisos: string[] = [];
      for (const op of CARGAS_DEL_PAR) {
        const carga = cargasEnCurso.get(op);
        if (op === excepto || !carga || !carga.huecos.some((h) => huecos.includes(h))) continue;
        cancelar([op]);
        avisos.push(avisoCancelacion(carga, motivo, huecos));
      }
      return avisos;
    }

    /**
     * Actualiza los avisos y errores de carga (G118): los de los huecos `sustituidos` dejan de
     * mostrarse (sus series ya no están en el par), los de los demás huecos se conservan y se
     * añaden `nuevas`. Devuelve lo que muestra «Avisos de la carga de las series».
     */
    function registrarCarga(
      sustituidos: readonly ClaveSerie[],
      nuevas: EntradaCarga[],
    ): Pick<EstadoLab, 'avisosCarga' | 'erroresCarga'> {
      registroCarga = [
        ...registroCarga.map((e) => ({
          ...e,
          huecos: e.huecos.filter((h) => !sustituidos.includes(h)),
        })),
        ...nuevas,
      ].filter((e) => e.huecos.length > 0 && (e.avisos.length > 0 || e.errores.length > 0));
      const avisosCarga: string[] = [];
      const erroresCarga: SymbolErrorOut[] = [];
      for (const e of registroCarga) {
        for (const a of e.avisos) if (!avisosCarga.includes(a)) avisosCarga.push(a);
        erroresCarga.push(...e.errores);
      }
      return { avisosCarga, erroresCarga };
    }

    /**
     * Cambia los `huecos` del par (por defecto, todos) y borra todo lo que dependía de él.
     * Cancela también las cargas en curso que sustituyen alguno de esos huecos (salvo
     * `origen`, la carga que trae este cambio) y lo avisa con `motivo` (G109 y G112).
     * `carga` trae los avisos y errores de este cambio y qué huecos dejan de tener los suyos
     * (por defecto, `huecos`; G118).
     */
    function cambiarPar(
      par: ParElegido,
      series: SeriesCargadas,
      extra: Partial<EstadoLab>,
      cambio:
        | { motivo: string; huecos?: readonly ClaveSerie[] }
        | { origen: Operacion; huecos?: readonly ClaveSerie[] },
      carga: { entradas?: EntradaCarga[]; sustituidos?: readonly ClaveSerie[] } = {},
    ) {
      genPar += 1;
      cancelar(OPS_DEL_PAR);
      const huecos = cambio.huecos ?? CLAVES;
      const origen = 'origen' in cambio ? cambio.origen : undefined;
      const propia = origen ? cargasEnCurso.get(origen) : undefined;
      const motivo =
        'motivo' in cambio ? cambio.motivo : `terminó ${propia?.descripcion ?? 'otra carga'}`;
      const avisos = [...(propia?.avisos ?? []), ...cancelarCargasDe(huecos, motivo, origen)];
      const mostrados = registrarCarga(carga.sustituidos ?? huecos, [
        ...(carga.entradas ?? []),
        { huecos: [...huecos], avisos, errores: [] },
      ]);
      // Procedencia (H9, H28): la familia del ranking depende de los datos del par y se
      // borra; `selection_record` solo si el par pasa a ser OTRO (otros activos A y B).
      const s = get();
      const procedencia: Partial<EstadoLab> = {
        config: s.config.analysis.fdr_family
          ? { ...s.config, analysis: sinFamilia(s.config.analysis) }
          : s.config,
        registroSeleccion:
          s.registroSeleccion && clavePar(par) !== null && clavePar(par) === clavePar(s.par)
            ? s.registroSeleccion
            : null,
      };
      set({ par, series, ...sinResultadosDelPar(), ...procedencia, ...extra, ...mostrados });
    }

    /**
     * Carga de series del par que sustituye `huecos`: cancela antes las otras cargas en curso
     * de esos mismos huecos (no las de otros; decisiones G98 y G109).
     */
    async function cargaDelPar<T>(
      op: Operacion,
      carga: CargaEnCurso,
      tarea: (signal: AbortSignal) => Promise<T>,
      aplicar: (resultado: T) => void,
    ): Promise<T | null> {
      const anterior = cargasEnCurso.get(op);
      const motivo = `empezó ${carga.descripcion}`;
      // Cambiar A (o B) quita su ejecutable (G117): las cargas de ejecutable en curso, elegidas
      // para la serie anterior, también se cancelan.
      const afectados = conEjecutables(carga.huecos);
      const avisos = cancelarCargasDe(afectados, motivo, op);
      // La misma operación en curso se cancela siempre (un controlador por operación): si
      // sustituía otros huecos, también se avisa.
      if (anterior && anterior.huecos.some((h) => !afectados.includes(h))) {
        avisos.push(avisoCancelacion(anterior, motivo, afectados));
      }
      if (avisos.length > 0) {
        set(registrarCarga([], [{ huecos: [...carga.huecos], avisos, errores: [] }]));
      }
      const enCurso: CargaEnCurso = { ...carga, avisos };
      cargasEnCurso.set(op, enCurso);
      try {
        return await ejecutar(op, tarea, aplicar);
      } finally {
        if (cargasEnCurso.get(op) === enCurso) cargasEnCurso.delete(op);
      }
    }

    /**
     * Tras recuperar la conexión, repite las cargas de fondo que fallaron por ella (o que
     * nunca llegaron) y no están ya en curso.
     */
    function recuperarCargas() {
      const s = get();
      const repetir = (op: Operacion, falta: boolean) =>
        !s.operaciones[op].cargando && (falta || Boolean(s.operaciones[op].error?.esDeConexion));
      if (repetir('glosario', s.glosario === null)) void s.cargarGlosario();
      if (repetir('catalogos', s.proveedores.length === 0)) void s.cargarCatalogos();
      if (repetir('estudios', false)) void s.cargarEstudios();
    }

    /**
     * `huecos` más los ejecutables de las series de `huecos` que hoy tienen una serie: cambiar
     * esa serie quita su ejecutable (G117).
     */
    function conEjecutables(huecos: readonly ClaveSerie[]): ClaveSerie[] {
      const par = get().par;
      const r = [...huecos];
      for (const h of huecos) {
        const exec = EJECUTABLE_DE[h];
        if (exec && par[h] && !r.includes(exec)) r.push(exec);
      }
      return r;
    }

    /**
     * El par con `meta` en el hueco `clave` (null = quitarla). Si `clave` es A o B y cambia
     * de activo, su ejecutable se quita y se avisa (G117): se eligió para la serie anterior.
     * `huecos`: lo que sustituye el cambio (la serie y, si cambia, su ejecutable).
     */
    function sustituirSerie(clave: ClaveSerie, meta: SeriesMetaOut | null) {
      const s = get();
      const nueva = meta ? refDesdeMeta(meta) : null;
      const par: ParElegido = { ...s.par, [clave]: nueva };
      const series: SeriesCargadas = { ...s.series, [clave]: meta };
      const huecos: ClaveSerie[] = [clave];
      const avisos: string[] = [];
      const exec = EJECUTABLE_DE[clave];
      const anterior = s.par[clave];
      if (exec && anterior && !mismoActivo(anterior, nueva)) {
        huecos.push(exec);
        const ejecutable = s.par[exec];
        if (ejecutable) {
          par[exec] = null;
          series[exec] = null;
          const quitado = `el ejecutable ${ejecutable.symbol.trim()} elegido para ${anterior.symbol.trim()}`;
          avisos.push(
            nueva
              ? `Se quitó ${quitado}: elige uno para ${nueva.symbol.trim()} si lo necesitas.`
              : `Se quitó también ${quitado}.`,
          );
        }
      }
      return { par, series, huecos, avisos };
    }

    /**
     * Pone una estrategia y su `threshold_tuning` (H33). Si cambia algo, invalida el backtest
     * y la configuración fijada y deja el análisis desactualizado: la procedencia de los
     * umbrales también cambia las notas que genera el servidor.
     */
    function cambiarEstrategia(
      strategy: StrategyParamsIn,
      registroUmbrales: ThresholdTuningRecord | null,
    ) {
      const s = get();
      if (igual(strategy, s.config.strategy) && igual(registroUmbrales, s.registroUmbrales)) {
        return;
      }
      genEstrategia += 1;
      cancelar(['backtest']);
      set((st) => ({
        config: { ...st.config, strategy },
        registroUmbrales,
        backtest: null,
        configFijada: null,
        analisisDesactualizado: st.analisis !== null,
      }));
    }

    return {
      ...estadoInicial(),

      // ------------------------------------------------------------ servidor
      iniciar: async () => {
        await Promise.all([get().cargarSalud(), get().cargarGlosario(), get().cargarCatalogos()]);
      },

      cargarSalud: () => {
        const estabaCaida = get().operaciones.salud.error !== null;
        return ejecutar(
          'salud',
          comprobada((signal) => api.salud({ signal }), FORMA.salud, 'a la comprobación de salud'),
          (salud) => {
            set({ salud });
            if (estabaCaida) recuperarCargas();
          },
        );
      },

      cargarGlosario: () =>
        ejecutar(
          'glosario',
          (signal) => api.glosario({ signal }),
          (glosario) => set({ glosario }),
        ),

      cargarCatalogos: async () => {
        await ejecutar(
          'catalogos',
          (signal) =>
            Promise.all([
              api.proveedores({ signal }),
              api.ejemplos({ signal }),
              api.proxies({ signal }),
            ]),
          ([proveedores, ejemplos, proxies]) => set({ proveedores, ejemplos, proxies }),
        );
      },

      // -------------------------------------------------------------- datos
      cargarPar: (p) =>
        cargaDelPar(
          'cargar',
          {
            huecos: CLAVES,
            trae: ['a', 'b'],
            descripcion: `la carga de ${p.symbolA.trim()} y ${p.symbolB.trim()}`,
          },
          comprobada(
            (signal) =>
              api.cargarDatos(
                {
                  provider: p.provider,
                  symbols: [p.symbolA, p.symbolB],
                  start: p.start,
                  end: p.end,
                  refresh: p.refresh ?? false,
                },
                { signal },
              ),
            FORMA.carga,
            'a la carga de datos',
          ),
          (r) => {
            const buscar = (sym: string) =>
              r.series.find((m) => m.asset.symbol.toUpperCase() === sym.trim().toUpperCase()) ??
              null;
            const a = buscar(p.symbolA);
            const b = buscar(p.symbolB);
            // Cada error, con la serie que no se cargó (deja de mostrarse al cargarla; G118).
            const errores = r.errors ?? [];
            const deSimbolo = (sym: string) =>
              errores.filter((e) => e.symbol.trim().toUpperCase() === sym.trim().toUpperCase());
            const otros = errores.filter(
              (e) => !deSimbolo(p.symbolA).includes(e) && !deSimbolo(p.symbolB).includes(e),
            );
            // Igual con los avisos: el de una serie («KO» es…) va con su hueco y deja de
            // mostrarse al sustituirla; solo los que no nombran una sola serie van con las dos
            // (G122).
            const avisos = r.notices ?? [];
            const nombra = (aviso: string, sym: string) =>
              aviso.toUpperCase().includes(`«${sym.trim().toUpperCase()}»`);
            const avisosDe = (sym: string, otro: string) =>
              avisos.filter((n) => nombra(n, sym) && !nombra(n, otro));
            const avisosA = avisosDe(p.symbolA, p.symbolB);
            const avisosB = avisosDe(p.symbolB, p.symbolA);
            const comunes = avisos.filter((n) => !avisosA.includes(n) && !avisosB.includes(n));
            cambiarPar(
              {
                a: a ? refDesdeMeta(a) : null,
                b: b ? refDesdeMeta(b) : null,
                execA: null,
                execB: null,
              },
              { a, b, execA: null, execB: null },
              { sintetico: null },
              { origen: 'cargar' },
              {
                entradas: [
                  { huecos: ['a'], avisos: avisosA, errores: deSimbolo(p.symbolA) },
                  { huecos: ['b'], avisos: avisosB, errores: deSimbolo(p.symbolB) },
                  { huecos: ['a', 'b'], avisos: comunes, errores: otros },
                ],
              },
            );
          },
        ),

      cargarSerie: async (clave, p) => {
        const r = await cargaDelPar(
          'cargar',
          {
            huecos: [clave],
            trae: [clave],
            descripcion: `la carga de ${p.symbol.trim()} para ${NOMBRE_HUECO[clave]}`,
          },
          comprobada(
            (signal) =>
              api.cargarDatos(
                {
                  provider: p.provider,
                  symbols: [p.symbol],
                  start: p.start,
                  end: p.end,
                  refresh: p.refresh ?? false,
                },
                { signal },
              ),
            FORMA.carga,
            'a la carga de datos',
          ),
          (r) => {
            const meta = r.series[0] ?? null;
            const entrada = (avisos: string[] = []): EntradaCarga => ({
              huecos: [clave],
              avisos: [...(r.notices ?? []), ...avisos],
              errores: r.errors ?? [],
            });
            if (meta) {
              const { par, series, huecos, avisos } = sustituirSerie(clave, meta);
              // `huecos` incluye el ejecutable si A (o B) cambia de activo: una carga en curso
              // de ese ejecutable, elegido para la serie anterior, se cancela y se avisa (G122).
              cambiarPar(
                par,
                series,
                {},
                { origen: 'cargar', huecos },
                { entradas: [entrada(avisos)], sustituidos: huecos },
              );
            } else {
              set(registrarCarga([], [entrada()]));
            }
          },
        );
        return r?.series[0] ?? null;
      },

      generarSintetico: (p) =>
        cargaDelPar(
          'sintetico',
          { huecos: CLAVES, trae: ['a', 'b'], descripcion: 'la generación del par SINTÉTICO' },
          comprobada(
            (signal) => api.generarSintetico(p, { signal }),
            FORMA.sintetico,
            'a la generación del par SINTÉTICO',
          ),
          (r) =>
            cambiarPar(
              { a: refDesdeMeta(r.a), b: refDesdeMeta(r.b), execA: null, execB: null },
              { a: r.a, b: r.b, execA: null, execB: null },
              { sintetico: r },
              { origen: 'sintetico' },
              { entradas: [{ huecos: ['a', 'b'], avisos: [r.note], errores: [] }] },
            ),
        ),

      subirCsv: (clave, campos) =>
        cargaDelPar(
          'csv',
          {
            huecos: [clave],
            trae: [clave],
            descripcion: `la subida del CSV para ${NOMBRE_HUECO[clave]}`,
          },
          comprobada(
            (signal) => api.subirCsv(campos, { signal }),
            FORMA.csv,
            'a la subida del CSV',
          ),
          (r) => {
            const { par, series, huecos, avisos } = sustituirSerie(clave, r.series);
            cambiarPar(
              par,
              series,
              {},
              { origen: 'csv', huecos },
              {
                entradas: [
                  { huecos: [clave], avisos: [...(r.notices ?? []), ...avisos], errores: [] },
                ],
                sustituidos: huecos,
              },
            );
          },
        ),

      usarSerie: (clave, meta) => {
        const { par, series, huecos, avisos } = sustituirSerie(clave, meta);
        cambiarPar(
          par,
          series,
          {},
          { motivo: `elegiste ${meta.asset.symbol.trim()} para ${NOMBRE_HUECO[clave]}`, huecos },
          { entradas: [{ huecos: [clave], avisos, errores: [] }] },
        );
      },

      quitarSerie: (clave) => {
        const { par, series, huecos, avisos } = sustituirSerie(clave, null);
        cambiarPar(
          par,
          series,
          {},
          { motivo: `quitaste ${OBJETO_HUECO[clave]}`, huecos },
          { entradas: [{ huecos: [...huecos], avisos, errores: [] }] },
        );
      },

      intercambiarPiernas: () => {
        const { par, series } = get();
        // Los avisos de cada serie la acompañan a su nuevo hueco (G118).
        registroCarga = registroCarga.map((e) => ({
          ...e,
          huecos: e.huecos.map((h) => INTERCAMBIO[h]),
        }));
        cambiarPar(
          { a: par.b, b: par.a, execA: par.execB, execB: par.execA },
          { a: series.b, b: series.a, execA: series.execB, execB: series.execA },
          {},
          { motivo: 'intercambiaste A y B' },
          { sustituidos: [] },
        );
      },

      limpiarPar: () => {
        cambiarPar(parVacio(), seriesVacias(), { sintetico: null }, { motivo: 'vaciaste el par' });
      },

      validar: async () => {
        const { par, config } = get();
        if (!par.a || !par.b) {
          setOp('validar', {
            error: new ApiError(
              CODIGOS_CLIENTE.FALTAN_DATOS,
              'Primero elige o genera las dos series del par en «1. Universo y datos».',
            ),
          });
          return null;
        }
        const consulta = (r: SeriesRefIn) => ({
          provider: r.provider,
          symbol: r.symbol,
          snapshot_id: r.snapshot_id ?? null,
          start: r.start ?? null,
          end: r.end ?? null,
        });
        const gen = genPar;
        return ejecutar(
          'validar',
          (signal) =>
            api.validar(
              {
                a: consulta(par.a!),
                b: consulta(par.b!),
                ...(config.analysis.spread_type
                  ? { spread_type: config.analysis.spread_type }
                  : {}),
                ...(config.analysis.min_train_obs !== undefined
                  ? { min_train_obs: config.analysis.min_train_obs }
                  : {}),
                ...(config.analysis.split?.train !== undefined
                  ? { train_fraction: config.analysis.split.train }
                  : {}),
              },
              { signal },
            ),
          (validacion) => set({ validacion }),
          () => gen === genPar,
        );
      },

      // ------------------------------------------------------- configuración
      setAnalisis: (cambios) => {
        const s = get();
        const actual = s.config;
        let analysis = aplicarCambios(actual.analysis, cambios);
        if (igual(analysis, actual.analysis)) return;
        const avisos: string[] = [];
        // H9: con otra configuración los p-values del par ya no son los del ranking. Solo un
        // cambio explícito de la propia familia la conserva (o la sustituye).
        const familia = actual.analysis.fdr_family;
        if (familia && !('fdr_family' in cambios)) analysis = sinFamilia(analysis);
        if (familia && !analysis.fdr_family) avisos.push(AVISO_FAMILIA_QUITADA);
        // Otra división sustituye a la congelada (si no, la API seguiría usando la congelada).
        let divisionCongelada = s.divisionCongelada;
        if (divisionCongelada && !igual(analysis.split, actual.analysis.split)) {
          divisionCongelada = null;
          avisos.push(AVISO_DIVISION_QUITADA);
        }
        genPar += 1;
        cancelar(['validar', 'analizar', 'backtest']);
        set({
          config: { ...actual, analysis },
          divisionCongelada,
          ...(avisos.length > 0 ? { avisoAnalisis: avisos.join(' ') } : {}),
          validacion: null,
          analisis: null,
          analisisDesactualizado: false,
          configFijada: null,
          backtest: null,
        });
      },

      setEstrategia: (cambios) => {
        const { config, registroUmbrales } = get();
        const strategy = aplicarCambios(config.strategy, cambios);
        if (igual(strategy, config.strategy)) return;
        cambiarEstrategia(strategy, trasEditarUmbrales(registroUmbrales, strategy));
      },

      aplicarRejilla: (plantilla, celda) => {
        const umbrales = { entry_z: celda.entry_z, exit_z: celda.exit_z, stop_z: celda.stop_z };
        // La plantilla del servidor más la celda elegida: sustituye cualquier registro anterior.
        const registro: ThresholdTuningRecord = {
          ...plantilla,
          chosen: { ...umbrales },
          applied: { ...umbrales },
          edited_after: false,
        };
        cambiarEstrategia({ ...get().config.strategy, ...umbrales }, registro);
      },

      restaurarUmbrales: () => {
        const strategy = aplicarCambios(get().config.strategy, {
          entry_z: undefined,
          exit_z: undefined,
          stop_z: undefined,
        });
        cambiarEstrategia(strategy, null);
      },

      setCostes: (cambios) => {
        const actual = get().config;
        const costs = aplicarCambios(actual.costs, cambios);
        if (igual(costs, actual.costs)) return;
        genEstrategia += 1;
        cancelar(['backtest']);
        set((s) => ({
          config: { ...actual, costs },
          backtest: null,
          configFijada: null,
          analisisDesactualizado: s.analisis !== null,
        }));
      },

      restablecerConfig: (seccion) => {
        const secciones: SeccionConfig[] = seccion ? [seccion] : ['analysis', 'strategy', 'costs'];
        for (const sec of secciones) {
          const vacio = Object.fromEntries(
            Object.keys(get().config[sec]).map((k) => [k, undefined]),
          );
          if (sec === 'analysis') get().setAnalisis(vacio);
          // Los umbrales vuelven a los de partida: su procedencia (H33) ya no aplica.
          else if (sec === 'strategy') cambiarEstrategia({}, null);
          else get().setCostes(vacio);
        }
      },

      aplicarRunConfig: (config) => {
        const metas = (config.series ?? []) as SeriesMetaOut[];
        const par: ParElegido = {
          a: { ...config.pair.a },
          b: { ...config.pair.b },
          execA: config.pair.exec_a ? { ...config.pair.exec_a } : null,
          execB: config.pair.exec_b ? { ...config.pair.exec_b } : null,
        };
        const series = Object.fromEntries(
          CLAVES.map((k) => [k, metaDeRef(par[k], metas)]),
        ) as SeriesCargadas;
        genEstrategia += 1;
        cambiarPar(
          par,
          series,
          {
            config: {
              // Con su familia del ranking (fdr_family), si la trae (H9).
              analysis: { ...(config.analysis ?? {}) },
              strategy: { ...(config.strategy ?? {}) },
              costs: { ...(config.costs ?? {}) },
            },
            sintetico: null,
            // La procedencia de lo cargado (D.3, D.4): la suya o ninguna.
            divisionCongelada: config.frozen_split ? { ...config.frozen_split } : null,
            registroSeleccion: config.selection_record ? { ...config.selection_record } : null,
            registroUmbrales: config.threshold_tuning ? { ...config.threshold_tuning } : null,
          },
          { motivo: 'cargaste una configuración guardada como par actual' },
        );
      },

      runConfigActual: () => construirRunConfig(get()),

      // ------------------------------------------------------------ análisis
      analizar: async () => {
        let config: RunConfigIn;
        try {
          config = construirRunConfig(get());
        } catch (e) {
          setOp('analizar', { error: aApiError(e) });
          return null;
        }
        const gPar = genPar;
        const gEst = genEstrategia;
        return ejecutar(
          'analizar',
          comprobada(
            (signal) => api.analizar(config, { signal }),
            FORMA.analisis,
            'al análisis del par',
          ),
          (analisis) => {
            const vigenteEstrategia = gEst === genEstrategia;
            set({
              analisis,
              analisisDesactualizado: !vigenteEstrategia,
              configFijada: vigenteEstrategia ? analisis.config : null,
            });
          },
          () => gPar === genPar,
        );
      },

      ejecutarBacktest: async () => {
        let config: RunConfigIn;
        try {
          config = construirRunConfig(get());
        } catch (e) {
          setOp('backtest', { error: aApiError(e) });
          return null;
        }
        const gPar = genPar;
        const gEst = genEstrategia;
        return ejecutar(
          'backtest',
          comprobada((signal) => api.backtest(config, { signal }), FORMA.backtest, 'al backtest'),
          (backtest) => set({ backtest, configFijada: backtest.config }),
          () => gPar === genPar && gEst === genEstrategia,
        );
      },

      // ------------------------------------------------------------- estudios
      cargarEstudios: () =>
        ejecutar(
          'estudios',
          comprobada(
            (signal) => api.estudios({ signal }),
            FORMA.estudios,
            'a la lista de estudios',
          ),
          (estudios) => set({ estudios }),
        ),

      crearEstudio: async (nombre = '') => {
        let config: RunConfigIn;
        try {
          config = construirRunConfig(get());
        } catch (e) {
          setOp('estudio', { error: aApiError(e) });
          return null;
        }
        const r = await ejecutar(
          'estudio',
          comprobada(
            (signal) => api.crearEstudio(config, nombre, { signal }),
            FORMA.estudio,
            'al crear el estudio',
          ),
          (estudioActivo) => set({ estudioActivo, pruebaEstudio: null }),
        );
        if (r) void get().cargarEstudios();
        return r;
      },

      abrirEstudio: (id) =>
        ejecutar(
          'estudio',
          comprobada((signal) => api.estudio(id, { signal }), FORMA.estudio, 'al abrir el estudio'),
          (estudioActivo) =>
            set((s) => ({
              estudioActivo,
              pruebaEstudio: s.estudioActivo?.study.id === id ? s.pruebaEstudio : null,
            })),
        ),

      actualizarEstudio: async (cambios) => {
        const activo = get().estudioActivo;
        if (!activo) {
          setOp('estudio', {
            error: new ApiError(CODIGOS_CLIENTE.FALTAN_DATOS, 'No hay ningún estudio abierto.'),
          });
          return null;
        }
        const r = await ejecutar(
          'estudio',
          comprobada(
            (signal) => api.actualizarEstudio(activo.study.id, cambios, { signal }),
            FORMA.estudio,
            'al actualizar el estudio',
          ),
          (estudioActivo) => set({ estudioActivo }),
        );
        if (r) void get().cargarEstudios();
        return r;
      },

      ejecutarPruebaEstudio: async () => {
        const activo = get().estudioActivo;
        if (!activo) {
          setOp('prueba', {
            error: new ApiError(CODIGOS_CLIENTE.FALTAN_DATOS, 'No hay ningún estudio abierto.'),
          });
          return null;
        }
        const r = await ejecutar(
          'prueba',
          comprobada(
            (signal) => api.ejecutarPruebaEstudio(activo.study.id, { signal }),
            FORMA.prueba,
            'a la prueba del estudio',
          ),
          (pruebaEstudio) => set({ pruebaEstudio, estudioActivo: pruebaEstudio.study }),
        );
        if (r) void get().cargarEstudios();
        return r;
      },

      eliminarEstudio: async (id) => {
        const r = await ejecutar(
          'estudios',
          (signal) => api.eliminarEstudio(id, { signal }).then(() => true),
          () =>
            set((s) => ({
              estudios: s.estudios.filter((e) => e.id !== id),
              ...(s.estudioActivo?.study.id === id
                ? { estudioActivo: null, pruebaEstudio: null }
                : {}),
            })),
        );
        return r === true;
      },

      cerrarEstudio: () => {
        cancelar(['estudio', 'prueba']);
        set({ estudioActivo: null, pruebaEstudio: null });
      },

      // ------------------------------------------------------------- interfaz
      limpiarError: (op) => setOp(op, { error: null }),

      cancelarOperacion: (op) => cancelar([op]),

      alternarPanelDescarte: (abierto) =>
        set((s) => ({
          ui: { ...s.ui, panelDescarteAbierto: abierto ?? !s.ui.panelDescarteAbierto },
        })),

      descartarAnalisis: () => {
        cancelar(['analizar', 'backtest']);
        set({ analisis: null, analisisDesactualizado: false, configFijada: null, backtest: null });
      },

      reiniciar: () => {
        genPar += 1;
        genEstrategia += 1;
        cancelar(OPERACIONES.filter((op) => !['salud', 'glosario', 'catalogos'].includes(op)));
        registroCarga = [];
        const { salud, glosario, proveedores, ejemplos, proxies, operaciones } = get();
        set({
          ...estadoInicial(),
          salud,
          glosario,
          proveedores,
          ejemplos,
          proxies,
          operaciones: {
            ...operacionesIniciales(),
            salud: operaciones.salud,
            glosario: operaciones.glosario,
            catalogos: operaciones.catalogos,
          },
        });
      },
    };
  });
}

/** Store único de la aplicación. */
export const labStore: LabStore = crearLabStore();
