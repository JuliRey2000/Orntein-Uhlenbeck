import { ApiError, CODIGOS_CLIENTE, type ApiLab } from '@/api';
import type {
  AnalysisOut,
  BacktestOut,
  FdrFamily,
  RunConfig,
  RunConfigIn,
  SampleSplit,
  SelectionRecord,
  SeriesMetaOut,
  StudyOut,
  StudyTestOut,
  SyntheticOut,
  ThresholdTuningRecord,
  ThresholdTuningTemplate,
} from '@/api/schema';

import { DEFECTOS_ESTRATEGIA, umbralesDe } from './defectos';
import {
  AVISO_DIVISION_QUITADA,
  AVISO_FAMILIA_QUITADA,
  construirRunConfig as construirRunConfigDe,
  crearLabStore,
} from './laboratorio';
import {
  clavePar,
  selectClavePar,
  selectEsSintetico,
  selectEstadoPar,
  selectEtiquetaPar,
  selectFamiliaRanking,
  selectMoneda,
  selectOUValido,
  selectParCompleto,
  selectUmbralesDeOtroPar,
  selectUmbralesEditados,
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
    subirCsv: vi.fn(),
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

  it('una respuesta con una forma inesperada no entra en el store (G110)', async () => {
    // Revisión de la fase 3 (ronda 2): /api/pairs/analyze respondiendo 200 «{}» se guardaba
    // tal cual y rompía la cabecera.
    const { s, api } = await conParSintetico();
    await s().analizar();
    const previo = s().analisis;
    expect(previo).not.toBeNull();
    api.analizar.mockResolvedValueOnce({} as AnalysisOut);
    expect(await s().analizar()).toBeNull();
    expect(s().analisis).toBe(previo);
    const error = s().operaciones.analizar.error;
    expect(error?.code).toBe(CODIGOS_CLIENTE.RESPUESTA_INESPERADA);
    expect(error?.message).toMatch(
      /^La API respondió al análisis del par con datos que la interfaz no reconoce \(falta «config»\)/,
    );
    // Un estado que no es uno de los cinco tampoco.
    api.analizar.mockResolvedValueOnce({
      ...analisis(),
      analysis: { ...analisis().analysis, status: 'rentable' },
    } as unknown as AnalysisOut);
    expect(await s().analizar()).toBeNull();
    expect(s().operaciones.analizar.error?.message).toContain('no es uno de los cinco estados');
    // Ni unas razones de descarte que no son una lista (las lee el panel lateral; G114).
    api.analizar.mockResolvedValueOnce({
      ...analisis(),
      analysis: { ...analisis().analysis, discard_reasons: 'x' },
    } as unknown as AnalysisOut);
    expect(await s().analizar()).toBeNull();
    expect(s().operaciones.analizar.error?.message).toContain(
      '«analysis.discard_reasons» no es una lista',
    );
    expect(s().analisis).toBe(previo);
    // Ni un par SINTÉTICO sin series, ni una carga cuyas series no son metadatos.
    api.generarSintetico.mockResolvedValueOnce({} as SyntheticOut);
    expect(await s().generarSintetico({ scenario: 'cointegrado', seed: 1 })).toBeNull();
    expect(s().par.a?.symbol).toBe('SINT-A');
    api.cargarDatos.mockResolvedValueOnce({ series: [{}], notices: [], errors: [] });
    expect(
      await s().cargarPar({
        provider: 'yahoo',
        symbolA: 'KO',
        symbolB: 'PEP',
        start: '2018-01-01',
        end: '2023-12-29',
      }),
    ).toBeNull();
    expect(s().operaciones.cargar.error?.message).toContain('«series.0»');
    expect(s().par.a?.symbol).toBe('SINT-A');
    // Una forma correcta sigue funcionando.
    expect(await s().analizar()).not.toBeNull();
    expect(s().operaciones.analizar.error).toBeNull();
  });

  it('«Cargar solo A» sigue en curso al subir un CSV para B; cancelar A lo avisa (G109)', async () => {
    // Revisión de la fase 3 (ronda 2): subir un CSV para B cancelaba en silencio la carga de
    // A y la cabecera quedaba «Par: ¿? / BETA».
    const { s, api } = preparar();
    const lenta = diferida<unknown>();
    api.cargarDatos.mockImplementationOnce(() => lenta.promesa);
    const cargaA = s().cargarSerie('a', {
      provider: 'yahoo',
      symbol: 'KO',
      start: '2018-01-01',
      end: '2023-12-29',
    });
    expect(s().operaciones.cargar.cargando).toBe(true);
    api.subirCsv.mockImplementationOnce(() =>
      Promise.resolve({ series: meta('BETA'), notices: ['CSV leído.'] }),
    );
    await s().subirCsv('b', { archivo: new File(['x'], 'beta.csv') } as never);
    expect(s().par.b?.symbol).toBe('BETA');
    // La carga de A no se canceló: sigue en curso y, al llegar, completa el par.
    expect(s().operaciones.cargar.cargando).toBe(true);
    lenta.resolver({ series: [meta('KO')], notices: [], errors: [] });
    expect((await cargaA)?.asset.symbol).toBe('KO');
    expect(s().par.a?.symbol).toBe('KO');
    expect(s().par.b?.symbol).toBe('BETA');
    expect(s().avisosCarga.filter((a) => a.startsWith('Se canceló'))).toEqual([]);

    // Sustituir el MISMO hueco sí cancela la carga, y el alumno lo ve.
    const otra = diferida<unknown>();
    api.cargarDatos.mockImplementationOnce(() => otra.promesa);
    const cargaA2 = s().cargarSerie('a', {
      provider: 'yahoo',
      symbol: 'PEP',
      start: '2018-01-01',
      end: '2023-12-29',
    });
    s().usarSerie('a', meta('XOM'));
    expect(s().operaciones.cargar.cargando).toBe(false);
    otra.resolver({ series: [meta('PEP')], notices: [], errors: [] });
    expect(await cargaA2).toBeNull();
    expect(s().par.a?.symbol).toBe('XOM');
    expect(s().avisosCarga).toContain(
      'Se canceló la carga de PEP para A, que seguía en curso, porque elegiste XOM para A.',
    );

    // Un par nuevo entero cancela cualquier carga y el aviso sobrevive a sus propios avisos.
    const tercera = diferida<unknown>();
    api.cargarDatos.mockImplementationOnce(() => tercera.promesa);
    void s().cargarSerie('b', {
      provider: 'yahoo',
      symbol: 'CVX',
      start: '2018-01-01',
      end: '2023-12-29',
    });
    await s().generarSintetico({ scenario: 'cointegrado', seed: 7 });
    expect(s().par.a?.symbol).toBe('SINT-A');
    expect(s().avisosCarga).toEqual([
      SINTETICO.note,
      'Se canceló la carga de CVX para B, que seguía en curso, porque empezó la generación del par SINTÉTICO.',
    ]);
  });

  it('el aviso de una carga cancelada nombra la elección nueva y lo que no se cargó (G112)', async () => {
    // Revisión de la fase 3 (ronda 3): con «Cargar A y B» en curso, subir un CSV para B
    // avisaba «una elección posterior sustituye A y B y el ejecutable de A y el ejecutable
    // de B», aunque solo sustituía B (A quedaba vacía).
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
    api.subirCsv.mockImplementationOnce(() =>
      Promise.resolve({ series: meta('BETA'), notices: ['CSV leído.'] }),
    );
    await s().subirCsv('b', { archivo: new File(['x'], 'beta.csv') } as never);
    lenta.resolver({ series: [meta('KO'), meta('PEP')], notices: [], errors: [] });
    expect(await carga).toBeNull();
    expect(s().par.a).toBeNull();
    expect(s().par.b?.symbol).toBe('BETA');
    expect(s().avisosCarga).toEqual([
      'CSV leído.',
      'Se canceló la carga de KO y PEP, que seguía en curso, porque empezó la subida del CSV para B. La serie A no se cargó: vuelve a elegirla si la necesitas.',
    ]);

    // Elegir el ejecutable de A también cancela un par entero (lo vaciaría): ninguna de las
    // dos series se cargó, y la enumeración usa una sola «y».
    const otra = diferida<unknown>();
    api.cargarDatos.mockImplementationOnce(() => otra.promesa);
    const carga2 = s().cargarPar({
      provider: 'yahoo',
      symbolA: 'XOM',
      symbolB: 'CVX',
      start: '2018-01-01',
      end: '2023-12-29',
    });
    s().usarSerie('execA', meta('SPY'));
    otra.resolver({ series: [meta('XOM'), meta('CVX')], notices: [], errors: [] });
    expect(await carga2).toBeNull();
    expect(s().par.execA?.symbol).toBe('SPY');
    expect(s().avisosCarga.at(-1)).toBe(
      'Se canceló la carga de XOM y CVX, que seguía en curso, porque elegiste SPY para el ejecutable de A. Las series A y B no se cargaron: vuelve a elegirlas si las necesitas.',
    );

    // Vaciar el par cancela la carga que sigue en curso y el aviso dice por qué.
    const sola = diferida<unknown>();
    api.cargarDatos.mockImplementationOnce(() => sola.promesa);
    void s().cargarSerie('b', {
      provider: 'yahoo',
      symbol: 'CVX',
      start: '2018-01-01',
      end: '2023-12-29',
    });
    s().limpiarPar();
    expect(s().avisosCarga).toEqual([
      'Se canceló la carga de CVX para B, que seguía en curso, porque vaciaste el par.',
    ]);
    for (const aviso of s().avisosCarga) expect(aviso).not.toMatch(/ y [^,.]* y /);
  });

  it('cambiar la serie A por otro activo quita el ejecutable elegido para la anterior (G117)', async () => {
    // Revisión de la fase 3 (ronda 4): con A = IDXA (índice) operada con ETFPROXY, subir otra
    // serie A dejaba ETFPROXY como ejecutable de la nueva A, sin el aviso de riesgo de base.
    const { s, api } = preparar();
    const csv = (symbol: string, clase: SeriesMetaOut['asset']['asset_class'] = 'accion') =>
      api.subirCsv.mockImplementationOnce(() =>
        Promise.resolve({ series: meta(symbol, { asset_class: clase }), notices: [] }),
      );
    const archivo = { archivo: new File(['x'], 'x.csv') } as never;
    csv('IDXA', 'indice');
    await s().subirCsv('a', archivo);
    csv('ACCB');
    await s().subirCsv('b', archivo);
    csv('ETFPROXY', 'etf');
    await s().subirCsv('execA', archivo);
    expect(s().par.execA?.symbol).toBe('ETFPROXY');
    expect(selectEtiquetaPar(s())).toBe('IDXA (opera ETFPROXY) / ACCB');

    csv('OTRAACCION');
    await s().subirCsv('a', archivo);
    expect(s().par.a?.symbol).toBe('OTRAACCION');
    expect(s().par.execA).toBeNull();
    expect(s().series.execA).toBeNull();
    expect(selectEtiquetaPar(s())).toBe('OTRAACCION / ACCB');
    expect(s().avisosCarga).toContain(
      'Se quitó el ejecutable ETFPROXY elegido para IDXA: elige uno para OTRAACCION si lo necesitas.',
    );
    expect(construirRunConfigDe(s()).pair.exec_a).toBeNull();

    // Volver a cargar el MISMO activo (otras fechas) conserva su ejecutable.
    s().usarSerie('execA', meta('SPY', { asset_class: 'etf' }));
    api.cargarDatos.mockResolvedValueOnce({
      series: [meta('OTRAACCION')],
      notices: [],
      errors: [],
    });
    await s().cargarSerie('a', {
      provider: 'yahoo',
      symbol: 'otraaccion',
      start: '2019-01-01',
      end: '2023-12-29',
    });
    expect(s().par.execA?.symbol).toBe('SPY');

    // Elegir otra A de la caché o quitarla también lo quita.
    s().usarSerie('a', meta('KO'));
    expect(s().par.execA).toBeNull();
    expect(s().avisosCarga).toContain(
      'Se quitó el ejecutable SPY elegido para OTRAACCION: elige uno para KO si lo necesitas.',
    );
    s().usarSerie('execA', meta('SPY', { asset_class: 'etf' }));
    s().quitarSerie('a');
    expect(s().par.execA).toBeNull();
    expect(s().avisosCarga).toContain('Se quitó también el ejecutable SPY elegido para KO.');
    // El ejecutable de B no se toca al cambiar A.
    s().usarSerie('execB', meta('XLE', { asset_class: 'etf' }));
    s().usarSerie('a', meta('PEP'));
    expect(s().par.execB?.symbol).toBe('XLE');

    // Una carga de ejecutable en curso para la A anterior se cancela al cargar otra A.
    const lenta = diferida<unknown>();
    api.subirCsv.mockImplementationOnce(() => lenta.promesa);
    const ejecutable = s().subirCsv('execA', archivo);
    api.cargarDatos.mockResolvedValueOnce({ series: [meta('CVX')], notices: [], errors: [] });
    await s().cargarSerie('a', {
      provider: 'yahoo',
      symbol: 'CVX',
      start: '2018-01-01',
      end: '2023-12-29',
    });
    lenta.resolver({ series: meta('ETF2', { asset_class: 'etf' }), notices: [] });
    expect(await ejecutable).toBeNull();
    expect(s().par.a?.symbol).toBe('CVX');
    expect(s().par.execA).toBeNull();
    expect(s().avisosCarga).toContain(
      'Se canceló la subida del CSV para el ejecutable de A, que seguía en curso, porque empezó la carga de CVX para A.',
    );
  });

  it('dos cargas de huecos distintos: la que termina después no borra los avisos de la otra (G118)', async () => {
    // Revisión de la fase 3 (ronda 4): con «Cargar solo A» y la subida de un CSV para B a la
    // vez, los avisos de B desaparecían al terminar la carga de A (B seguía en el par).
    const { s, api } = preparar();
    const lenta = diferida<unknown>();
    api.cargarDatos.mockImplementationOnce(() => lenta.promesa);
    const cargaA = s().cargarSerie('a', {
      provider: 'synthetic',
      symbol: 'SINT-X-A',
      start: '2018-01-01',
      end: '2023-12-29',
    });
    api.subirCsv.mockImplementationOnce(() =>
      Promise.resolve({
        series: meta('SINT-COI-B'),
        notices: [
          'Los datos se tratan como SINTÉTICOS aunque el formulario declaraba datos históricos.',
        ],
      }),
    );
    await s().subirCsv('b', { archivo: new File(['x'], 'SINTETICO_SINT-COI-B.csv') } as never);
    lenta.resolver({
      series: [meta('SINT-X-A')],
      notices: ['«SINT-X-A» es una serie SINTÉTICA.'],
      errors: [{ symbol: 'OTRO', error: { code: 'X', message: 'falló' } }],
    });
    await cargaA;
    expect(s().par.a?.symbol).toBe('SINT-X-A');
    expect(s().par.b?.symbol).toBe('SINT-COI-B');
    expect(s().avisosCarga).toEqual([
      'Los datos se tratan como SINTÉTICOS aunque el formulario declaraba datos históricos.',
      '«SINT-X-A» es una serie SINTÉTICA.',
    ]);
    expect(s().erroresCarga.map((e) => e.symbol)).toEqual(['OTRO']);
    // Al intercambiar, cada aviso sigue a su serie; al sustituir una, se van los suyos.
    s().intercambiarPiernas();
    expect(s().avisosCarga).toHaveLength(2);
    s().usarSerie('a', meta('KO'));
    expect(s().avisosCarga).toEqual(['«SINT-X-A» es una serie SINTÉTICA.']);
    expect(s().erroresCarga.map((e) => e.symbol)).toEqual(['OTRO']);
    s().quitarSerie('b');
    expect(s().avisosCarga).toEqual([]);
    expect(s().erroresCarga).toEqual([]);
    // Un par entero sustituye todo; el error de una serie que no se cargó se va al cargarla.
    api.cargarDatos.mockResolvedValueOnce({
      series: [meta('KO')],
      notices: ['Aviso del par.'],
      errors: [{ symbol: 'PEP', error: { code: 'SIN_DATOS', message: 'sin datos' } }],
    });
    await s().cargarPar({
      provider: 'yahoo',
      symbolA: 'KO',
      symbolB: 'pep',
      start: '2018-01-01',
      end: '2023-12-29',
    });
    expect(s().avisosCarga).toEqual(['Aviso del par.']);
    expect(s().erroresCarga.map((e) => e.symbol)).toEqual(['PEP']);
    s().usarSerie('b', meta('PEP'));
    expect(s().erroresCarga).toEqual([]);
    expect(s().avisosCarga).toEqual(['Aviso del par.']);
    // Reiniciar el laboratorio lo vacía todo.
    s().reiniciar();
    expect(s().avisosCarga).toEqual([]);
    s().usarSerie('a', meta('KO'));
    expect(s().avisosCarga).toEqual([]);
  });

  it('«Cargar A y B»: el aviso de cada serie se va al sustituirla, los comunes se quedan (G122)', async () => {
    // Revisión de la fase 3 (ronda 4): tras «Cargar A y B» con series SINTÉTICAS y sustituir
    // solo A por un CSV histórico, seguía el aviso «SINT-A es una serie SINTÉTICA».
    const { s, api } = preparar();
    api.cargarDatos.mockResolvedValueOnce({
      series: [meta('SINT-U9-A'), meta('SINT-U9-B')],
      notices: [
        '«SINT-U9-A» es una serie SINTÉTICA: no son precios históricos.',
        '«SINT-U9-B» es una serie SINTÉTICA: no son precios históricos.',
        'La fecha de fin es posterior a hoy.',
      ],
      errors: [],
    });
    await s().cargarPar({
      provider: 'synthetic',
      symbolA: 'sint-u9-a',
      symbolB: 'SINT-U9-B',
      start: '2018-01-01',
      end: '2023-12-29',
    });
    expect(s().avisosCarga).toHaveLength(3);
    api.subirCsv.mockImplementationOnce(() =>
      Promise.resolve({ series: meta('REALA'), notices: [] }),
    );
    await s().subirCsv('a', { archivo: new File(['x'], 'REALA.csv') } as never);
    expect(selectEtiquetaPar(s())).toBe('REALA / SINT-U9-B');
    expect(s().avisosCarga).toEqual([
      '«SINT-U9-B» es una serie SINTÉTICA: no son precios históricos.',
      'La fecha de fin es posterior a hoy.',
    ]);
    s().usarSerie('b', meta('KO'));
    expect(s().avisosCarga).toEqual([]);
  });

  it('cambiar A cancela la carga en curso de su ejecutable, termine antes o después (G122)', async () => {
    // Revisión de la fase 3 (ronda 4): si el ejecutable elegido con la A anterior en pantalla
    // terminaba de cargarse DESPUÉS que la nueva A, se quedaba como ejecutable de la nueva A
    // sin aviso; si terminaba antes, se quitaba con aviso. Ahora el resultado no depende del
    // orden: la carga del ejecutable se cancela y se avisa.
    const archivo = { archivo: new File(['x'], 'x.csv') } as never;
    for (const ejecutableTerminaAntes of [false, true]) {
      const { s, api } = preparar();
      api.subirCsv.mockImplementationOnce(() =>
        Promise.resolve({ series: meta('IDXA', { asset_class: 'indice' }), notices: [] }),
      );
      await s().subirCsv('a', archivo);
      const cargaA = diferida<unknown>();
      api.cargarDatos.mockImplementationOnce(() => cargaA.promesa);
      const nuevaA = s().cargarSerie('a', {
        provider: 'synthetic',
        symbol: 'SINT-N-A',
        start: '2018-01-01',
        end: '2023-12-29',
      });
      const cargaExec = diferida<unknown>();
      api.subirCsv.mockImplementationOnce(() => cargaExec.promesa);
      const ejecutable = s().subirCsv('execA', archivo);
      const exec = { series: meta('ETFPROXY', { asset_class: 'etf' }), notices: [] };
      const a = { series: [meta('SINT-N-A')], notices: [], errors: [] };
      if (ejecutableTerminaAntes) {
        cargaExec.resolver(exec);
        await ejecutable;
        cargaA.resolver(a);
        await nuevaA;
        expect(s().avisosCarga).toContain(
          'Se quitó el ejecutable ETFPROXY elegido para IDXA: elige uno para SINT-N-A si lo necesitas.',
        );
      } else {
        cargaA.resolver(a);
        await nuevaA;
        cargaExec.resolver(exec);
        expect(await ejecutable).toBeNull();
        expect(s().avisosCarga.some((t) => t.startsWith('Se canceló la subida del CSV'))).toBe(
          true,
        );
      }
      expect(s().par.a?.symbol).toBe('SINT-N-A');
      expect(s().par.execA).toBeNull();
      expect(selectEtiquetaPar(s())).not.toContain('opera');
    }
  });

  it('descartarAnalisis borra el análisis y el backtest, no el par ni la configuración (G114)', async () => {
    const { s } = await conParSintetico();
    s().setEstrategia({ entry_z: 2.5 });
    await s().analizar();
    await s().ejecutarBacktest();
    expect(s().analisis).not.toBeNull();
    expect(s().backtest).not.toBeNull();
    s().descartarAnalisis();
    expect(s().analisis).toBeNull();
    expect(s().backtest).toBeNull();
    expect(s().configFijada).toBeNull();
    expect(s().par.a?.symbol).toBe('SINT-A');
    expect(s().config.strategy).toEqual({ entry_z: 2.5 });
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

// ------------------------------------------- procedencia de la fase 4 (H9, H28, H33)

const HASH_RANKING = 'ab12'.padEnd(64, '0');
const FAMILIA: FdrFamily = { ranking_hash: HASH_RANKING, pvalues: [0.001, 0.02, 0.3, 1] };
const SELECCION: SelectionRecord = { ranking_hash: HASH_RANKING, n_pairs: 2, rank: 1 };
const DIVISION: SampleSplit = {
  train_start: '2018-01-02',
  train_end: '2021-07-30',
  validation_start: '2021-08-02',
  validation_end: '2022-09-30',
  test_start: '2022-10-03',
  test_end: '2023-12-29',
  n_train: 900,
  n_validation: 300,
  n_test: 300,
};
const REF_KO = { provider: 'yahoo', symbol: 'KO', snapshot_id: 'snap-KO' };
const REF_PEP = { provider: 'yahoo', symbol: 'PEP', snapshot_id: 'snap-PEP' };

/** Configuración de una fila CLASIFICADA del ranking (KO/PEP): familia, selección y división. */
function filaClasificada(extra: Partial<RunConfigIn> = {}): RunConfigIn {
  return {
    pair: { a: { ...REF_KO }, b: { ...REF_PEP }, exec_a: null, exec_b: null },
    analysis: { maxlag: 12, fdr_family: FAMILIA },
    frozen_split: DIVISION,
    selection_record: SELECCION,
    include_test: false,
    series: [meta('KO'), meta('PEP')],
    ...extra,
  };
}

/** `tuning_record` de una respuesta de la rejilla evaluada en el par `clave` («KO/PEP»…). */
function plantilla(clave: string, etiqueta: string): ThresholdTuningTemplate {
  return {
    k_evaluated: 20,
    entry_values: [1.5, 1.75, 2, 2.25, 2.5],
    exit_values: [0, 0.25, 0.5, 0.75],
    stop_values: null,
    previous: { entry_z: 2, exit_z: 0.5, stop_z: 3.5 },
    evaluated_config_hash: 'cd34'.padEnd(64, '0'),
    pair_key: clave,
    pair_label: etiqueta,
  };
}

const CLAVE_SINT = 'synthetic:SINT-A|synthetic:SINT-B';
const CELDA_X = { entry_z: 2.25, exit_z: 0.25, stop_z: 3.5 };

describe('procedencia de la fase 4: familia del ranking y selection_record (H9, H28)', () => {
  it('aplicarRunConfig conserva fdr_family, selection_record y la división congelada', async () => {
    const { s, api } = preparar();
    s().aplicarRunConfig(filaClasificada());
    expect(s().config.analysis.fdr_family).toEqual(FAMILIA);
    expect(selectFamiliaRanking(s())).toEqual(FAMILIA);
    expect(s().registroSeleccion).toEqual(SELECCION);
    expect(s().divisionCongelada).toEqual(DIVISION);
    expect(s().avisoAnalisis).toBeNull();

    // Los tres viajan en el RunConfig (con la familia dentro del análisis).
    expect(s().runConfigActual()).toEqual({
      pair: { a: REF_KO, b: REF_PEP, exec_a: null, exec_b: null },
      include_test: false,
      analysis: { maxlag: 12, fdr_family: FAMILIA },
      frozen_split: DIVISION,
      selection_record: SELECCION,
    });
    await s().analizar();
    const enviado = api.analizar.mock.calls[0]![0] as RunConfigIn;
    expect(enviado.analysis?.fdr_family).toEqual(FAMILIA);
    expect(enviado.selection_record).toEqual(SELECCION);
    expect(enviado.frozen_split).toEqual(DIVISION);
    expect(enviado.include_test).toBe(false);
  });

  it('construirRunConfig nunca pone include_test (aunque la configuración cargada lo traiga)', async () => {
    const { s, api } = preparar();
    s().aplicarRunConfig(filaClasificada({ include_test: true }));
    expect(construirRunConfigDe(s()).include_test).toBe(false);
    expect(s().runConfigActual().include_test).toBe(false);
    await s().crearEstudio('Desde el ranking');
    const alta = api.crearEstudio.mock.calls[0]![0] as RunConfigIn;
    expect(alta.include_test).toBe(false);
    // El estudio se crea con la división común del ranking y con su procedencia.
    expect(alta.frozen_split).toEqual(DIVISION);
    expect(alta.selection_record).toEqual(SELECCION);
    // Sin procedencia, construirRunConfig no añade claves vacías.
    const minimo = construirRunConfigDe({ par: s().par, config: s().config });
    expect(minimo).not.toHaveProperty('frozen_split');
    expect(minimo).not.toHaveProperty('selection_record');
    expect(minimo).not.toHaveProperty('threshold_tuning');
  });

  it('setAnalisis quita fdr_family con aviso y conserva selection_record', async () => {
    const { s } = preparar();
    s().aplicarRunConfig(filaClasificada());
    await s().analizar();
    s().setAnalisis({ maxlag: 8 });
    expect(s().config.analysis).toEqual({ maxlag: 8 });
    expect(selectFamiliaRanking(s())).toBeNull();
    expect(s().avisoAnalisis).toBe(AVISO_FAMILIA_QUITADA);
    expect(s().avisoAnalisis).toBe('El análisis cambió: el par vuelve a m = 2 (familia propia).');
    expect(s().analisis).toBeNull();
    // La selección sigue: el par se eligió igualmente mirando su validación (D.4).
    expect(s().registroSeleccion).toEqual(SELECCION);
    // La división común sigue (no cambió la división).
    expect(s().divisionCongelada).toEqual(DIVISION);
    const c = s().runConfigActual();
    expect(c.analysis).toEqual({ maxlag: 8 });
    expect(c.selection_record).toEqual(SELECCION);
    expect(c.frozen_split).toEqual(DIVISION);
  });

  it('volver a m = 2 a propósito (fdr_family: undefined) también lo avisa; otra familia la sustituye', () => {
    const { s } = preparar();
    s().aplicarRunConfig(filaClasificada());
    const otra: FdrFamily = { ranking_hash: 'ef56'.padEnd(64, '0'), pvalues: [0.001, 0.02, 1, 1] };
    s().setAnalisis({ fdr_family: otra });
    expect(selectFamiliaRanking(s())).toEqual(otra);
    expect(s().avisoAnalisis).toBeNull();
    s().setAnalisis({ fdr_family: undefined });
    expect(selectFamiliaRanking(s())).toBeNull();
    expect(s().avisoAnalisis).toBe(AVISO_FAMILIA_QUITADA);
  });

  it('cambiar analysis.split quita la división congelada y lo avisa', () => {
    const { s } = preparar();
    s().aplicarRunConfig(filaClasificada());
    s().setAnalisis({ split: { train: 0.7, validation: 0.15, test: 0.15 } });
    expect(s().divisionCongelada).toBeNull();
    expect(s().avisoAnalisis).toBe(`${AVISO_FAMILIA_QUITADA} ${AVISO_DIVISION_QUITADA}`);
    expect(s().runConfigActual()).not.toHaveProperty('frozen_split');
    expect(s().registroSeleccion).toEqual(SELECCION);
  });

  it('cambiar de par borra fdr_family, selection_record, la división congelada y el aviso', () => {
    const { s } = preparar();
    s().aplicarRunConfig(filaClasificada());
    s().setAnalisis({ maxlag: 8, fdr_family: FAMILIA });
    s().usarSerie('a', meta('XOM'));
    expect(selectFamiliaRanking(s())).toBeNull();
    expect(s().config.analysis).toEqual({ maxlag: 8 });
    expect(s().registroSeleccion).toBeNull();
    expect(s().divisionCongelada).toBeNull();
    expect(s().avisoAnalisis).toBeNull();
    const c = s().runConfigActual();
    expect(c.analysis).toEqual({ maxlag: 8 });
    expect(c).not.toHaveProperty('selection_record');
    expect(c).not.toHaveProperty('frozen_split');
  });

  it('intercambiar A y B (el mismo par) borra la familia y la división, pero no selection_record', () => {
    const { s } = preparar();
    s().aplicarRunConfig(filaClasificada());
    s().intercambiarPiernas();
    expect(selectFamiliaRanking(s())).toBeNull();
    expect(s().divisionCongelada).toBeNull();
    expect(s().registroSeleccion).toEqual(SELECCION);
    // Con otro par, sí se borra.
    s().limpiarPar();
    expect(s().registroSeleccion).toBeNull();
  });

  it('clavePar sigue el criterio del servidor (proveedor:SÍMBOLO ordenados, sin importar A/B)', () => {
    expect(clavePar({ a: REF_PEP, b: REF_KO })).toBe('yahoo:KO|yahoo:PEP');
    expect(clavePar({ a: { provider: ' Yahoo ', symbol: 'ko ' }, b: REF_PEP })).toBe(
      'yahoo:KO|yahoo:PEP',
    );
    expect(clavePar({ a: REF_KO, b: null })).toBeNull();
  });
});

describe('procedencia de los umbrales: threshold_tuning sigue a los umbrales (H33)', () => {
  async function conRejillaEnX() {
    const p = await conParSintetico();
    expect(selectClavePar(p.s())).toBe(CLAVE_SINT);
    await p.s().analizar();
    await p.s().ejecutarBacktest();
    p.s().aplicarRejilla(plantilla(CLAVE_SINT, 'SINT-A/SINT-B'), CELDA_X);
    return p;
  }

  it('aplicar la rejilla pone los umbrales y guarda el registro (sin marcarlo editado)', async () => {
    const { s } = await conRejillaEnX();
    expect(umbralesDe(s().config.strategy)).toEqual(CELDA_X);
    const r = s().registroUmbrales!;
    expect(r.pair_key).toBe(CLAVE_SINT);
    expect(r.chosen).toEqual(CELDA_X);
    expect(r.applied).toEqual(CELDA_X);
    expect(r.edited_after).toBe(false);
    expect(r.previous).toEqual({ entry_z: 2, exit_z: 0.5, stop_z: 3.5 });
    expect(selectUmbralesDeOtroPar(s())).toBe(false);
    expect(selectUmbralesEditados(s())).toBe(false);
    // Como cualquier cambio de la estrategia: el backtest deja de valer.
    expect(s().backtest).toBeNull();
    expect(s().analisisDesactualizado).toBe(true);
    expect(s().runConfigActual().threshold_tuning).toEqual(r);
  });

  it('tras aplicar la rejilla en X, cambiar de par conserva threshold_tuning con el par X', async () => {
    const { s, api } = await conRejillaEnX();
    const registro = s().registroUmbrales;
    s().usarSerie('a', meta('XOM'));
    expect(s().par.a?.symbol).toBe('XOM');
    expect(s().registroUmbrales).toEqual(registro);
    expect(s().registroUmbrales?.pair_key).toBe(CLAVE_SINT);
    expect(umbralesDe(s().config.strategy)).toEqual(CELDA_X);
    expect(selectUmbralesDeOtroPar(s())).toBe(true);
    // Y viaja en la petición del par nuevo: el servidor redacta la variante «otro par».
    await s().analizar();
    const enviado = api.analizar.mock.calls.at(-1)![0] as RunConfigIn;
    expect(enviado.threshold_tuning?.pair_key).toBe(CLAVE_SINT);
    expect(enviado.strategy).toEqual(CELDA_X);
    // Generar otro par SINTÉTICO, vaciarlo o intercambiar piernas tampoco lo borra.
    s().intercambiarPiernas();
    s().limpiarPar();
    expect(s().registroUmbrales).toEqual(registro);
  });

  it('editar entry_z a mano lo conserva con edited_after = true; otros campos no lo tocan', async () => {
    const { s } = await conRejillaEnX();
    s().setEstrategia({ stop_loss_pct: 0.08, cooldown_bars: 3 });
    s().setCostes({ commission_bps: 1 });
    expect(s().registroUmbrales?.edited_after).toBe(false);
    expect(selectUmbralesEditados(s())).toBe(false);

    s().setEstrategia({ entry_z: 2.4 });
    expect(s().registroUmbrales?.edited_after).toBe(true);
    expect(s().registroUmbrales?.applied).toEqual(CELDA_X);
    expect(s().registroUmbrales?.pair_key).toBe(CLAVE_SINT);
    expect(selectUmbralesEditados(s())).toBe(true);
    expect(s().runConfigActual().threshold_tuning?.edited_after).toBe(true);
    // Volver al valor aplicado no lo «des-edita» (regla conservadora).
    s().setEstrategia({ entry_z: CELDA_X.entry_z });
    expect(s().registroUmbrales?.edited_after).toBe(true);
  });

  it('restaurarUmbrales() lo borra y devuelve los umbrales a DEFECTOS_ESTRATEGIA', async () => {
    const { s } = await conRejillaEnX();
    s().setEstrategia({ stop_loss_pct: 0.08 });
    s().restaurarUmbrales();
    expect(s().registroUmbrales).toBeNull();
    expect(umbralesDe(s().config.strategy)).toEqual({
      entry_z: DEFECTOS_ESTRATEGIA.entry_z,
      exit_z: DEFECTOS_ESTRATEGIA.exit_z,
      stop_z: DEFECTOS_ESTRATEGIA.stop_z,
    });
    // Solo los umbrales: el resto de la estrategia se queda.
    expect(s().config.strategy).toEqual({ stop_loss_pct: 0.08 });
    expect(s().runConfigActual()).not.toHaveProperty('threshold_tuning');
    expect(selectUmbralesDeOtroPar(s())).toBe(false);
  });

  it('aplicar otra rejilla lo sustituye (también tras editar a mano)', async () => {
    const { s } = await conRejillaEnX();
    s().setEstrategia({ exit_z: 0.4 });
    expect(s().registroUmbrales?.edited_after).toBe(true);
    s().usarSerie('a', meta('XOM'));
    const celdaY = { entry_z: 1.75, exit_z: 0, stop_z: 3 };
    s().aplicarRejilla(plantilla('synthetic:SINT-B|yahoo:XOM', 'XOM/SINT-B'), celdaY);
    const r = s().registroUmbrales!;
    expect(r.pair_key).toBe('synthetic:SINT-B|yahoo:XOM');
    expect(r.pair_label).toBe('XOM/SINT-B');
    expect(r.applied).toEqual(celdaY);
    expect(r.edited_after).toBe(false);
    expect(umbralesDe(s().config.strategy)).toEqual(celdaY);
    expect(selectUmbralesDeOtroPar(s())).toBe(false);
  });

  it('aplicar la celda actual guarda el registro aunque los umbrales no cambien', async () => {
    const { s } = await conParSintetico();
    await s().ejecutarBacktest();
    const actual = umbralesDe(s().config.strategy);
    s().setEstrategia({ ...actual });
    await s().ejecutarBacktest();
    expect(s().backtest).not.toBeNull();
    s().aplicarRejilla(plantilla(CLAVE_SINT, 'SINT-A/SINT-B'), actual);
    expect(s().registroUmbrales?.applied).toEqual(actual);
    // El backtest anterior no llevaba la procedencia: deja de valer.
    expect(s().backtest).toBeNull();
  });

  it('aplicarRunConfig toma el registro de la configuración cargada, o lo borra si no trae', async () => {
    const { s } = await conRejillaEnX();
    s().aplicarRunConfig(filaClasificada());
    expect(s().registroUmbrales).toBeNull();
    expect(s().runConfigActual()).not.toHaveProperty('threshold_tuning');

    const guardado: ThresholdTuningRecord = {
      ...plantilla('yahoo:KO|yahoo:PEP', 'KO/PEP'),
      chosen: CELDA_X,
      applied: CELDA_X,
      edited_after: true,
    };
    s().aplicarRunConfig(filaClasificada({ strategy: { ...CELDA_X }, threshold_tuning: guardado }));
    expect(s().registroUmbrales).toEqual(guardado);
    expect(s().runConfigActual().threshold_tuning).toEqual(guardado);
  });

  it('restablecer la estrategia (o todo) también lo borra', async () => {
    const { s } = await conRejillaEnX();
    s().restablecerConfig('costs');
    expect(s().registroUmbrales).not.toBeNull();
    s().restablecerConfig('strategy');
    expect(s().registroUmbrales).toBeNull();
    expect(s().config.strategy).toEqual({});
    s().aplicarRejilla(plantilla(CLAVE_SINT, 'SINT-A/SINT-B'), CELDA_X);
    s().restablecerConfig();
    expect(s().registroUmbrales).toBeNull();
    expect(s().config).toEqual({ analysis: {}, strategy: {}, costs: {} });
  });
});
