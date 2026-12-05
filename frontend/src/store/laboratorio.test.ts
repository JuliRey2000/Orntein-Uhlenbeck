import { ApiError, CODIGOS_CLIENTE, type ApiLab } from '@/api';
import type {
  AnalysisOut,
  BacktestOut,
  RunConfig,
  SeriesMetaOut,
  StudyOut,
  StudyTestOut,
  SyntheticOut,
} from '@/api/schema';

import { crearLabStore } from './laboratorio';
import {
  selectEsSintetico,
  selectEstadoPar,
  selectEtiquetaPar,
  selectMoneda,
  selectOUValido,
  selectParCompleto,
} from './selectores';

// ------------------------------------------------------------------ datos de prueba

function meta(symbol: string, extra: Partial<SeriesMetaOut['asset']> = {}): SeriesMetaOut {
  const sintetico = symbol.startsWith('SINT');
  return {
    asset: {
      symbol,
      name: sintetico ? `SINTÉTICO — ${symbol}` : symbol,
      asset_class: sintetico ? 'otro' : 'accion',
      currency: 'USD',
      provider: sintetico ? 'synthetic' : 'yahoo',
      origin: sintetico ? 'SINTETICO' : 'HISTORICO',
      ...extra,
    },
    price_type: sintetico ? 'sintetico' : 'cierre_ajustado',
    snapshot_id: `snap-${symbol}`,
    requested_start: '2018-01-01',
    requested_end: '2023-12-29',
    coverage_start: '2018-01-01',
    coverage_end: '2023-12-29',
    n_obs: 1500,
    seed: sintetico ? 7 : null,
  };
}

const SINTETICO = {
  a: meta('SINT-A'),
  b: meta('SINT-B'),
  scenario: 'cointegrado',
  scenario_label: 'Cointegrado',
  params: {},
  note: 'Datos SINTÉTICOS generados con semilla 7.',
  synthetic: true,
} as unknown as SyntheticOut;

function runConfig(hash: string): RunConfig {
  return { config_hash: hash, pair: { a: {}, b: {} } } as unknown as RunConfig;
}

function analisis(hash = 'h-analisis', status = 'evidencia'): AnalysisOut {
  return {
    config: runConfig(hash),
    synthetic: true,
    data_origin: 'SINTETICO',
    analysis: {
      status,
      discard_reasons: [],
      strategy_allowed: true,
      illustrative_only: false,
      illustrative_reasons: [],
      ou: { valid: true, status: 'valido', half_life: 7 },
    },
  } as unknown as AnalysisOut;
}

function backtest(hash = 'h-backtest'): BacktestOut {
  return { config: runConfig(hash), synthetic: true } as unknown as BacktestOut;
}

function estudio(id: string): StudyOut {
  return {
    study: { id, name: 'Estudio' },
    test_viewed: false,
    contaminated: false,
  } as unknown as StudyOut;
}

/** Promesa que se resuelve o rechaza desde fuera. */
function diferida<T>() {
  let resolver!: (v: T) => void;
  let rechazar!: (e: unknown) => void;
  const promesa = new Promise<T>((res, rej) => {
    resolver = res;
    rechazar = rej;
  });
  return { promesa, resolver, rechazar };
}

/** API falsa: cada método es un vi.fn; las pruebas cambian su implementación. */
function crearApiFalsa() {
  return {
    salud: vi.fn(() => Promise.resolve({ status: 'ok', version: '0.1.0', code_version: 'abc' })),
    glosario: vi.fn(() => Promise.resolve({ terms: [] })),
    proveedores: vi.fn(() =>
      Promise.resolve([{ name: 'synthetic', label: 'Generador SINTÉTICO' }]),
    ),
    ejemplos: vi.fn(() => Promise.resolve([])),
    proxies: vi.fn(() => Promise.resolve([])),
    generarSintetico: vi.fn(() => Promise.resolve(SINTETICO)),
    cargarDatos: vi.fn(),
    validar: vi.fn(),
    analizar: vi.fn((_config: unknown, _o?: { signal?: AbortSignal }) =>
      Promise.resolve(analisis()),
    ),
    backtest: vi.fn((_config: unknown, _o?: { signal?: AbortSignal }) =>
      Promise.resolve(backtest()),
    ),
    estudios: vi.fn(() => Promise.resolve([{ id: 'e1' }, { id: 'e2' }])),
    crearEstudio: vi.fn((_config: unknown, _nombre?: string) => Promise.resolve(estudio('e1'))),
    estudio: vi.fn((id: string) => Promise.resolve(estudio(id))),
    actualizarEstudio: vi.fn(),
    ejecutarPruebaEstudio: vi.fn((id: string) =>
      Promise.resolve({ study: estudio(id), contaminated: false } as unknown as StudyTestOut),
    ),
    eliminarEstudio: vi.fn(() => Promise.resolve()),
  };
}

function preparar() {
  const api = crearApiFalsa();
  const store = crearLabStore(api as unknown as ApiLab);
  return { api, store, s: () => store.getState() };
}

async function conParSintetico() {
  const p = preparar();
  await p.s().generarSintetico({ scenario: 'cointegrado', seed: 7 });
  return p;
}

// ------------------------------------------------------------------------ pruebas

describe('store del laboratorio', () => {
  it('estado inicial vacío y sin operaciones en curso', () => {
    const { s } = preparar();
    expect(s().par).toEqual({ a: null, b: null, execA: null, execB: null });
    expect(s().analisis).toBeNull();
    expect(Object.values(s().operaciones).every((o) => !o.cargando && !o.error)).toBe(true);
    expect(selectParCompleto(s())).toBe(false);
    expect(selectEtiquetaPar(s())).toBe('');
    expect(selectEsSintetico(s())).toBe(false);
    expect(selectEstadoPar(s())).toBeNull();
  });

  it('iniciar carga salud, glosario y catálogos', async () => {
    const { s, api } = preparar();
    await s().iniciar();
    expect(s().salud?.code_version).toBe('abc');
    expect(s().glosario).not.toBeNull();
    expect(s().proveedores).toHaveLength(1);
    expect(api.proxies).toHaveBeenCalledOnce();
  });

  it('un par SINTÉTICO queda fijado a sus instantáneas y se marca como sintético', async () => {
    const { s } = await conParSintetico();
    expect(s().par.a).toEqual({
      provider: 'synthetic',
      symbol: 'SINT-A',
      snapshot_id: 'snap-SINT-A',
      start: '2018-01-01',
      end: '2023-12-29',
    });
    expect(s().series.b?.asset.symbol).toBe('SINT-B');
    expect(s().sintetico).toBe(SINTETICO);
    expect(s().avisosCarga).toEqual([SINTETICO.note]);
    expect(selectEsSintetico(s())).toBe(true);
    expect(selectParCompleto(s())).toBe(true);
    expect(selectEtiquetaPar(s())).toBe('SINT-A / SINT-B');
    expect(selectMoneda(s())).toBe('USD');
  });

  it('runConfigActual: include_test siempre false y solo los cambios del usuario', async () => {
    const { s } = await conParSintetico();
    expect(s().runConfigActual()).toEqual({
      pair: { a: s().par.a, b: s().par.b, exec_a: null, exec_b: null },
      include_test: false,
    });
    s().setEstrategia({ entry_z: 2.5 });
    const c = s().runConfigActual();
    expect(c.strategy).toEqual({ entry_z: 2.5 });
    expect(c.analysis).toBeUndefined();
    expect(c.include_test).toBe(false);
  });

  it('sin par, runConfigActual y analizar dan FALTAN_DATOS en español', async () => {
    const { s, api } = preparar();
    expect(() => s().runConfigActual()).toThrow(/Universo y datos/);
    expect(await s().analizar()).toBeNull();
    expect(s().operaciones.analizar.error?.code).toBe(CODIGOS_CLIENTE.FALTAN_DATOS);
    expect(api.analizar).not.toHaveBeenCalled();
  });

  it('analizar guarda el análisis y su configuración FIJADA, con estado de carga', async () => {
    const { s, api } = await conParSintetico();
    const d = diferida<AnalysisOut>();
    api.analizar.mockReturnValueOnce(d.promesa);
    const promesa = s().analizar();
    expect(s().operaciones.analizar.cargando).toBe(true);
    d.resolver(analisis('h1'));
    await promesa;
    expect(s().operaciones.analizar).toEqual({ cargando: false, error: null });
    expect(s().analisis?.config.config_hash).toBe('h1');
    expect(s().configFijada?.config_hash).toBe('h1');
    expect(selectEstadoPar(s())).toBe('evidencia');
    expect(selectOUValido(s())).not.toBeNull();
    const enviado = api.analizar.mock.calls[0]![0] as { include_test: boolean };
    expect(enviado.include_test).toBe(false);
  });

  it('un error de la API queda en la operación y se puede limpiar', async () => {
    const { s, api } = await conParSintetico();
    api.analizar.mockRejectedValueOnce(new ApiError('DATOS_INSUFICIENTES', 'Pocos datos.'));
    expect(await s().analizar()).toBeNull();
    expect(s().operaciones.analizar.error?.message).toBe('Pocos datos.');
    expect(s().operaciones.analizar.cargando).toBe(false);
    s().limpiarError('analizar');
    expect(s().operaciones.analizar.error).toBeNull();
  });

  it('cambiar la estrategia invalida el backtest y deja el análisis desactualizado', async () => {
    const { s } = await conParSintetico();
    await s().analizar();
    await s().ejecutarBacktest();
    expect(s().backtest).not.toBeNull();
    expect(s().configFijada?.config_hash).toBe('h-backtest');

    s().setEstrategia({ entry_z: 2 }); // mismo valor que el defecto, pero es un cambio explícito
    expect(s().backtest).toBeNull();
    expect(s().configFijada).toBeNull();
    expect(s().analisis).not.toBeNull();
    expect(s().analisisDesactualizado).toBe(true);

    const antes = s().config;
    s().setEstrategia({ entry_z: 2 }); // sin cambios: no hace nada
    expect(s().config).toBe(antes);

    await s().analizar();
    expect(s().analisisDesactualizado).toBe(false);
    expect(s().configFijada).not.toBeNull();
  });

  it('cambiar los costes sin análisis no marca nada como desactualizado', async () => {
    const { s } = await conParSintetico();
    s().setCostes({ commission_bps: 1 });
    expect(s().analisisDesactualizado).toBe(false);
    expect(s().config.costs).toEqual({ commission_bps: 1 });
    s().setCostes({ commission_bps: undefined });
    expect(s().config.costs).toEqual({});
  });

  it('cambiar el análisis borra validación, análisis y backtest', async () => {
    const { s } = await conParSintetico();
    await s().analizar();
    await s().ejecutarBacktest();
    s().setAnalisis({ alpha_level: 0.01 });
    expect(s().analisis).toBeNull();
    expect(s().backtest).toBeNull();
    expect(s().configFijada).toBeNull();
    expect(s().config.analysis).toEqual({ alpha_level: 0.01 });
  });

  it('un análisis que llega después de cambiar el par se descarta', async () => {
    const { s, api } = await conParSintetico();
    const d = diferida<AnalysisOut>();
    api.analizar.mockReturnValueOnce(d.promesa);
    const promesa = s().analizar();
    s().intercambiarPiernas();
    d.resolver(analisis());
    expect(await promesa).toBeNull();
    expect(s().analisis).toBeNull();
    expect(s().operaciones.analizar.cargando).toBe(false);
    expect(s().par.a?.symbol).toBe('SINT-B');
    // La petición en curso se abortó.
    const opciones = api.analizar.mock.calls[0]![1] as { signal: AbortSignal };
    expect(opciones.signal.aborted).toBe(true);
  });

  it('un análisis que llega después de cambiar la estrategia se aplica pero queda desactualizado', async () => {
    const { s, api } = await conParSintetico();
    const d = diferida<AnalysisOut>();
    api.analizar.mockReturnValueOnce(d.promesa);
    const promesa = s().analizar();
    s().setEstrategia({ exit_z: 0 });
    d.resolver(analisis('h-viejo'));
    await promesa;
    expect(s().analisis?.config.config_hash).toBe('h-viejo');
    expect(s().analisisDesactualizado).toBe(true);
    expect(s().configFijada).toBeNull();
  });

  it('un backtest que llega después de cambiar los costes se descarta', async () => {
    const { s, api } = await conParSintetico();
    const d = diferida<BacktestOut>();
    api.backtest.mockReturnValueOnce(d.promesa);
    const promesa = s().ejecutarBacktest();
    s().setCostes({ slippage_bps_equity: 20 });
    d.resolver(backtest());
    expect(await promesa).toBeNull();
    expect(s().backtest).toBeNull();
    expect(s().operaciones.backtest.cargando).toBe(false);
  });

  it('volver a analizar cancela la petición anterior sin dejar error', async () => {
    const { s, api } = await conParSintetico();
    api.analizar.mockImplementationOnce(
      (_c, o) =>
        new Promise<AnalysisOut>((_, rechazar) =>
          o?.signal?.addEventListener('abort', () => rechazar(ApiError.cancelada())),
        ),
    );
    const primera = s().analizar();
    const segunda = s().analizar();
    expect(await primera).toBeNull();
    expect(await segunda).not.toBeNull();
    expect(s().operaciones.analizar.error).toBeNull();
  });

  it('cancelarOperacion aborta una carga lenta sin dejar error ni cambiar el par', async () => {
    const { s, api } = await conParSintetico();
    const parAntes = s().par;
    api.cargarDatos.mockImplementationOnce(
      (_p: unknown, o?: { signal?: AbortSignal }) =>
        new Promise((_, rechazar) =>
          o?.signal?.addEventListener('abort', () => rechazar(ApiError.cancelada())),
        ),
    );
    const carga = s().cargarPar({
      provider: 'yahoo',
      symbolA: 'KO',
      symbolB: 'PEP',
      start: '2018-01-01',
      end: '2023-12-29',
    });
    expect(s().operaciones.cargar.cargando).toBe(true);
    s().cancelarOperacion('cargar');
    expect(await carga).toBeNull();
    expect(s().operaciones.cargar).toEqual({ cargando: false, error: null });
    expect(s().par).toEqual(parAntes);
    // Sin nada en curso no hace nada.
    s().cancelarOperacion('cargar');
    expect(s().operaciones.cargar.cargando).toBe(false);
  });

  it('una carga lenta de otro par que termina después de generar otro se descarta (G98)', async () => {
    // Revisión de la fase 3: la respuesta tardía de /api/data/load sustituía el par generado
    // después (y borraba su análisis) sin aviso.
    const { s, api } = preparar();
    const lenta = diferida<unknown>();
    api.cargarDatos.mockImplementationOnce(() => lenta.promesa);
    const carga = s().cargarPar({
      provider: 'yahoo',
      symbolA: 'KO',
      symbolB: 'PEP',
      start: '2018-01-01',
      end: '2023-12-29',
    });
    expect(s().operaciones.cargar.cargando).toBe(true);
    await s().generarSintetico({ scenario: 'cointegrado', seed: 7 });
    // Generar otro par cancela la carga pendiente.
    expect(s().operaciones.cargar).toEqual({ cargando: false, error: null });
    await s().analizar();
    expect(s().analisis).not.toBeNull();
    // La respuesta llega tarde (la API falsa no atiende la señal) y se descarta.
    lenta.resolver({ series: [meta('KO'), meta('PEP')], notices: [], errors: [] });
    expect(await carga).toBeNull();
    expect(s().par.a?.symbol).toBe('SINT-A');
    expect(s().analisis).not.toBeNull();
    expect(s().operaciones.cargar).toEqual({ cargando: false, error: null });
  });

  it('elegir una serie a mano o subir un CSV cancela la generación SINTÉTICA pendiente', async () => {
    const { s, api } = preparar();
    const lenta = diferida<SyntheticOut>();
    api.generarSintetico.mockImplementationOnce(() => lenta.promesa);
    const generacion = s().generarSintetico({ scenario: 'cointegrado', seed: 7 });
    expect(s().operaciones.sintetico.cargando).toBe(true);
    s().usarSerie('a', meta('KO'));
    expect(s().operaciones.sintetico.cargando).toBe(false);
    lenta.resolver(SINTETICO);
    expect(await generacion).toBeNull();
    expect(s().par.a?.symbol).toBe('KO');
    expect(s().sintetico).toBeNull();
  });

  it('la salud de la API se actualiza con las demás peticiones y se recuperan las cargas (G99)', async () => {
    // Revisión de la fase 3: GET /api/health solo se pedía al cargar la página.
    const { s, api } = preparar();
    await s().iniciar();
    expect(s().operaciones.salud.error).toBeNull();
    // La API se cae: una acción falla por la conexión y la cabecera deja de decir «conectada».
    api.estudios.mockImplementationOnce(() => Promise.reject(ApiError.sinConexion()));
    api.salud.mockImplementation(() => Promise.reject(ApiError.sinConexion()));
    await s().cargarEstudios();
    expect(s().operaciones.estudios.error?.esDeConexion).toBe(true);
    expect(s().operaciones.salud.error?.esDeConexion).toBe(true);
    // Mientras se vuelve a comprobar, el error se conserva (sin parpadeo a «conectada»).
    const comprobacion = s().cargarSalud();
    expect(s().operaciones.salud).toMatchObject({ cargando: true });
    expect(s().operaciones.salud.error).not.toBeNull();
    await comprobacion;
    expect(s().operaciones.salud.error).not.toBeNull();
    // La API vuelve: la siguiente acción que va bien comprueba la salud y repite los estudios.
    api.salud.mockImplementation(() =>
      Promise.resolve({ status: 'ok', version: '0.1.0', code_version: 'abc' }),
    );
    api.estudios.mockClear();
    await s().generarSintetico({ scenario: 'cointegrado', seed: 7 });
    await vi.waitFor(() => expect(s().operaciones.salud.error).toBeNull());
    await vi.waitFor(() => expect(api.estudios).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(s().operaciones.estudios.error).toBeNull());
  });

  it('limpiarPar, quitarSerie y usarSerie cambian el par e invalidan resultados', async () => {
    const { s } = await conParSintetico();
    await s().analizar();
    s().usarSerie('execA', meta('SPY'));
    expect(s().par.execA?.symbol).toBe('SPY');
    expect(s().analisis).toBeNull();
    expect(selectEtiquetaPar(s())).toBe('SINT-A (opera SPY) / SINT-B');
    s().quitarSerie('execA');
    expect(s().par.execA).toBeNull();
    s().limpiarPar();
    expect(s().par.a).toBeNull();
    expect(s().sintetico).toBeNull();
    expect(selectEsSintetico(s())).toBe(false);
  });

  it('restablecerConfig vuelve a los valores por defecto', async () => {
    const { s } = await conParSintetico();
    s().setAnalisis({ alpha_level: 0.01 });
    s().setEstrategia({ entry_z: 3 });
    s().restablecerConfig('strategy');
    expect(s().config.strategy).toEqual({});
    expect(s().config.analysis).toEqual({ alpha_level: 0.01 });
    s().restablecerConfig();
    expect(s().config).toEqual({ analysis: {}, strategy: {}, costs: {} });
  });

  it('aplicarRunConfig fija el par, la configuración y los metadatos de las series', () => {
    const { s } = preparar();
    s().aplicarRunConfig({
      pair: {
        a: { provider: 'synthetic', symbol: 'SINT-A', snapshot_id: 'snap-SINT-A' },
        b: { provider: 'synthetic', symbol: 'SINT-B', snapshot_id: 'snap-SINT-B' },
      },
      strategy: { entry_z: 1.5 },
      include_test: true,
      series: [meta('SINT-A'), meta('SINT-B')],
    });
    expect(s().par.a?.snapshot_id).toBe('snap-SINT-A');
    expect(s().series.b?.asset.symbol).toBe('SINT-B');
    expect(s().config.strategy).toEqual({ entry_z: 1.5 });
    // Nunca se arrastra include_test: la interfaz siempre envía false.
    expect(s().runConfigActual().include_test).toBe(false);
  });

  it('estudios: crear, ejecutar la prueba y eliminar', async () => {
    const { s, api } = await conParSintetico();
    const creado = await s().crearEstudio('Mi estudio');
    expect(creado?.study.id).toBe('e1');
    expect((api.crearEstudio.mock.calls[0]![0] as { include_test: boolean }).include_test).toBe(
      false,
    );
    expect(api.crearEstudio.mock.calls[0]![1]).toBe('Mi estudio');
    await vi.waitFor(() => expect(s().estudios).toHaveLength(2));

    const prueba = await s().ejecutarPruebaEstudio();
    expect(prueba).not.toBeNull();
    expect(s().pruebaEstudio).toBe(prueba);
    expect(api.ejecutarPruebaEstudio).toHaveBeenCalledWith('e1', expect.anything());

    expect(await s().eliminarEstudio('e1')).toBe(true);
    expect(s().estudios.map((e) => e.id)).toEqual(['e2']);
    expect(s().estudioActivo).toBeNull();
    expect(s().pruebaEstudio).toBeNull();
  });

  it('sin estudio abierto, la prueba no se pide', async () => {
    const { s, api } = await conParSintetico();
    expect(await s().ejecutarPruebaEstudio()).toBeNull();
    expect(s().operaciones.prueba.error?.code).toBe(CODIGOS_CLIENTE.FALTAN_DATOS);
    expect(api.ejecutarPruebaEstudio).not.toHaveBeenCalled();
  });

  it('cambiar el par cierra el estudio activo', async () => {
    const { s } = await conParSintetico();
    await s().abrirEstudio('e2');
    expect(s().estudioActivo?.study.id).toBe('e2');
    s().intercambiarPiernas();
    expect(s().estudioActivo).toBeNull();
  });

  it('reiniciar conserva salud y catálogos', async () => {
    const { s } = await conParSintetico();
    await s().iniciar();
    s().alternarPanelDescarte(false);
    s().reiniciar();
    expect(s().par.a).toBeNull();
    expect(s().salud).not.toBeNull();
    expect(s().proveedores).toHaveLength(1);
    expect(s().ui.panelDescarteAbierto).toBe(true);
  });
});
