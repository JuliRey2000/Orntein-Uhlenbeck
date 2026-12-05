/**
 * Estado global del laboratorio (Zustand): el par elegido, sus metadatos, la
 * configuración en edición, el último análisis (con su configuración FIJADA), el
 * último backtest, los estudios y el estado de carga/error de cada operación.
 *
 * Reglas de invalidación (para no mostrar resultados que no corresponden a lo elegido):
 * - Cambiar el par (cargar, generar, subir, usar, quitar, intercambiar, aplicar un
 *   run_config) → se borran validación, análisis, backtest, configuración fijada y el
 *   estudio activo; las peticiones en curso de esas operaciones se cancelan.
 * - Las operaciones que traen un par nuevo ('cargar', 'sintetico', 'csv') son una sola
 *   familia (decisión G98): empezar una cancela las demás en curso, y cualquier otro
 *   cambio del par las cancela también. Así una carga lenta no sustituye después, en
 *   silencio, el par que el alumno ya eligió (ni borra su análisis).
 * - Cambiar parámetros del análisis → se borran validación, análisis, backtest y
 *   configuración fijada.
 * - Cambiar estrategia o costes → se borra el backtest y la configuración fijada; el
 *   análisis se conserva marcado `analisisDesactualizado` (su estado no cambia, pero las
 *   razones que dependen de la simulación sí pueden cambiar).
 * - Un resultado que llega después de un cambio que lo invalida se descarta.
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
import type { RunConfigIn, SeriesMetaOut, SeriesRefIn } from '@/api/schema';
import { refDesdeMeta } from '@/api/tipos';

import type {
  ConfigEdicion,
  EstadoLab,
  EstadoOperacion,
  LabState,
  Operacion,
  ParElegido,
  SeriesCargadas,
} from './tipos';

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

/** Operaciones que traen un par nuevo: una cancela a las demás (G98). */
const CARGAS_DEL_PAR: Operacion[] = ['cargar', 'sintetico', 'csv'];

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
    estudios: [],
    estudioActivo: null,
    pruebaEstudio: null,
    operaciones: operacionesIniciales(),
    ui: { panelDescarteAbierto: true },
  };
}

/** Resultados que dejan de valer al cambiar el par. */
function sinResultadosDelPar(): Partial<EstadoLab> {
  return {
    validacion: null,
    analisis: null,
    analisisDesactualizado: false,
    configFijada: null,
    backtest: null,
    estudioActivo: null,
    pruebaEstudio: null,
  };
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

/**
 * Construye el RunConfig a enviar con el par y la configuración en edición.
 * Nunca incluye la prueba (include_test: false). Lanza si falta una pierna.
 */
export function construirRunConfig(s: Pick<EstadoLab, 'par' | 'config'>): RunConfigIn {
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
     * Cambia el par y borra todo lo que dependía de él. Cancela también las cargas de otro
     * par que sigan en curso (salvo `origen`, la carga que trae este par).
     */
    function cambiarPar(
      par: ParElegido,
      series: SeriesCargadas,
      extra: Partial<EstadoLab> = {},
      origen?: Operacion,
    ) {
      genPar += 1;
      cancelar([...OPS_DEL_PAR, ...CARGAS_DEL_PAR.filter((op) => op !== origen)]);
      set({ par, series, ...sinResultadosDelPar(), ...extra });
    }

    /** Carga de un par nuevo: cancela antes las otras cargas de la familia en curso. */
    function cargaDelPar<T>(
      op: Operacion,
      tarea: (signal: AbortSignal) => Promise<T>,
      aplicar: (resultado: T) => void,
    ): Promise<T | null> {
      cancelar(CARGAS_DEL_PAR.filter((otra) => otra !== op));
      return ejecutar(op, tarea, aplicar);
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

    function conSerie(clave: ClaveSerie, meta: SeriesMetaOut | null) {
      const s = get();
      return {
        par: { ...s.par, [clave]: meta ? refDesdeMeta(meta) : null },
        series: { ...s.series, [clave]: meta },
      };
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
          (signal) => api.salud({ signal }),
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
          (r) => {
            const buscar = (sym: string) =>
              r.series.find((m) => m.asset.symbol.toUpperCase() === sym.trim().toUpperCase()) ??
              null;
            const a = buscar(p.symbolA);
            const b = buscar(p.symbolB);
            cambiarPar(
              {
                a: a ? refDesdeMeta(a) : null,
                b: b ? refDesdeMeta(b) : null,
                execA: null,
                execB: null,
              },
              { a, b, execA: null, execB: null },
              { avisosCarga: r.notices ?? [], erroresCarga: r.errors ?? [], sintetico: null },
              'cargar',
            );
          },
        ),

      cargarSerie: async (clave, p) => {
        const r = await cargaDelPar(
          'cargar',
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
          (r) => {
            const meta = r.series[0] ?? null;
            if (meta) {
              const { par, series } = conSerie(clave, meta);
              cambiarPar(
                par,
                series,
                { avisosCarga: r.notices ?? [], erroresCarga: r.errors ?? [] },
                'cargar',
              );
            } else {
              set({ avisosCarga: r.notices ?? [], erroresCarga: r.errors ?? [] });
            }
          },
        );
        return r?.series[0] ?? null;
      },

      generarSintetico: (p) =>
        cargaDelPar(
          'sintetico',
          (signal) => api.generarSintetico(p, { signal }),
          (r) =>
            cambiarPar(
              { a: refDesdeMeta(r.a), b: refDesdeMeta(r.b), execA: null, execB: null },
              { a: r.a, b: r.b, execA: null, execB: null },
              { avisosCarga: [r.note], erroresCarga: [], sintetico: r },
              'sintetico',
            ),
        ),

      subirCsv: (clave, campos) =>
        cargaDelPar(
          'csv',
          (signal) => api.subirCsv(campos, { signal }),
          (r) => {
            const { par, series } = conSerie(clave, r.series);
            cambiarPar(par, series, { avisosCarga: r.notices ?? [], erroresCarga: [] }, 'csv');
          },
        ),

      usarSerie: (clave, meta) => {
        const { par, series } = conSerie(clave, meta);
        cambiarPar(par, series);
      },

      quitarSerie: (clave) => {
        const { par, series } = conSerie(clave, null);
        cambiarPar(par, series);
      },

      intercambiarPiernas: () => {
        const { par, series } = get();
        cambiarPar(
          { a: par.b, b: par.a, execA: par.execB, execB: par.execA },
          { a: series.b, b: series.a, execA: series.execB, execB: series.execA },
        );
      },

      limpiarPar: () => {
        cambiarPar(parVacio(), seriesVacias(), {
          avisosCarga: [],
          erroresCarga: [],
          sintetico: null,
        });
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
        const actual = get().config;
        const analysis = aplicarCambios(actual.analysis, cambios);
        if (igual(analysis, actual.analysis)) return;
        genPar += 1;
        cancelar(['validar', 'analizar', 'backtest']);
        set({
          config: { ...actual, analysis },
          validacion: null,
          analisis: null,
          analisisDesactualizado: false,
          configFijada: null,
          backtest: null,
        });
      },

      setEstrategia: (cambios) => {
        const actual = get().config;
        const strategy = aplicarCambios(actual.strategy, cambios);
        if (igual(strategy, actual.strategy)) return;
        genEstrategia += 1;
        cancelar(['backtest']);
        set((s) => ({
          config: { ...actual, strategy },
          backtest: null,
          configFijada: null,
          analisisDesactualizado: s.analisis !== null,
        }));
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
        if (!seccion) {
          const actual = get().config;
          if (igual(actual, configVacia())) return;
          genPar += 1;
          genEstrategia += 1;
          cancelar(['validar', 'analizar', 'backtest']);
          set({
            config: configVacia(),
            validacion: null,
            analisis: null,
            analisisDesactualizado: false,
            configFijada: null,
            backtest: null,
          });
          return;
        }
        const actual = get().config[seccion];
        const vacio = Object.fromEntries(Object.keys(actual).map((k) => [k, undefined]));
        if (seccion === 'analysis') get().setAnalisis(vacio);
        else if (seccion === 'strategy') get().setEstrategia(vacio);
        else get().setCostes(vacio);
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
        cambiarPar(par, series, {
          config: {
            analysis: { ...(config.analysis ?? {}) },
            strategy: { ...(config.strategy ?? {}) },
            costs: { ...(config.costs ?? {}) },
          },
          avisosCarga: [],
          erroresCarga: [],
          sintetico: null,
        });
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
          (signal) => api.analizar(config, { signal }),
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
          (signal) => api.backtest(config, { signal }),
          (backtest) => set({ backtest, configFijada: backtest.config }),
          () => gPar === genPar && gEst === genEstrategia,
        );
      },

      // ------------------------------------------------------------- estudios
      cargarEstudios: () =>
        ejecutar(
          'estudios',
          (signal) => api.estudios({ signal }),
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
          (signal) => api.crearEstudio(config, nombre, { signal }),
          (estudioActivo) => set({ estudioActivo, pruebaEstudio: null }),
        );
        if (r) void get().cargarEstudios();
        return r;
      },

      abrirEstudio: (id) =>
        ejecutar(
          'estudio',
          (signal) => api.estudio(id, { signal }),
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
          (signal) => api.actualizarEstudio(activo.study.id, cambios, { signal }),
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
          (signal) => api.ejecutarPruebaEstudio(activo.study.id, { signal }),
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

      reiniciar: () => {
        genPar += 1;
        genEstrategia += 1;
        cancelar(OPERACIONES.filter((op) => !['salud', 'glosario', 'catalogos'].includes(op)));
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
