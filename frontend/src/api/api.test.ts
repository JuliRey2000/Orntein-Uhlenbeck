// @vitest-environment node
import { crearCliente } from './cliente';
import { nombreDesdeContentDisposition, limpiarNombre } from './descargas';
import { crearApi, exigirSinPrueba } from './endpoints';
import {
  aApiError,
  ApiError,
  CODIGOS_CLIENTE,
  esCancelacion,
  MENSAJE_SIN_CONEXION,
} from './errores';
import type { JobOut, RunConfigIn } from './schema';
import { esperarTrabajo, resultadoComparacion } from './trabajos';

type Manejador = (peticion: Request) => Response | Promise<Response>;

/** API sobre un fetch falso que registra las peticiones. */
function apiFalsa(manejador: Manejador) {
  const peticiones: Request[] = [];
  const fetchFalso = vi.fn(async (peticion: Request) => {
    peticiones.push(peticion.clone());
    return manejador(peticion);
  });
  const api = crearApi(crearCliente({ baseUrl: 'http://prueba', fetch: fetchFalso }));
  return { api, peticiones, fetchFalso };
}

function json(cuerpo: unknown, status = 200, cabeceras: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { 'Content-Type': 'application/json', ...cabeceras },
  });
}

const CONFIG: RunConfigIn = {
  pair: {
    a: { provider: 'synthetic', symbol: 'SINT-A' },
    b: { provider: 'synthetic', symbol: 'SINT-B' },
  },
};

describe('cliente de la API', () => {
  it('llama a /api/... y devuelve los datos', async () => {
    const { api, peticiones } = apiFalsa(() =>
      json({ status: 'ok', version: '0.1.0', code_version: 'abc' }),
    );
    const salud = await api.salud();
    expect(salud.code_version).toBe('abc');
    expect(peticiones[0]!.url).toBe('http://prueba/api/health');
    expect(peticiones[0]!.method).toBe('GET');
  });

  it('envía el cuerpo JSON y los parámetros de consulta', async () => {
    const { api, peticiones } = apiFalsa(() => json([]));
    await api.buscarActivos('ko pep', 'yahoo');
    expect(peticiones[0]!.url).toBe('http://prueba/api/assets/search?q=ko%20pep&provider=yahoo');
    const { api: api2, peticiones: p2 } = apiFalsa(() => json({ a: {}, b: {} }));
    await api2.generarSintetico({ scenario: 'cointegrado', seed: 7 });
    expect(p2[0]!.method).toBe('POST');
    expect(await p2[0]!.json()).toEqual({ scenario: 'cointegrado', seed: 7 });
  });

  it('un 422 PETICION_INVALIDA conserva el mensaje en español y los campos', async () => {
    const { api } = apiFalsa(() =>
      json(
        {
          error: {
            code: 'PETICION_INVALIDA',
            message: 'La petición no es válida: revisa los campos indicados.',
            details: {
              campos: [
                { campo: 'strategy.entry_z', motivo: 'Debe ser mayor que 0.', recibido: -1 },
                { campo: 'sin motivo' },
              ],
            },
          },
        },
        422,
      ),
    );
    const error = await api.analizar(CONFIG).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    const e = error as ApiError;
    expect(e.code).toBe('PETICION_INVALIDA');
    expect(e.status).toBe(422);
    expect(e.message).toBe('La petición no es válida: revisa los campos indicados.');
    expect(e.campos).toEqual([
      { campo: 'strategy.entry_z', motivo: 'Debe ser mayor que 0.', recibido: -1 },
    ]);
    expect(e.esDeConexion).toBe(false);
  });

  it('un 503 sin formato de la API (proxy sin backend) es «sin conexión»', async () => {
    const { api } = apiFalsa(() => new Response('Bad gateway', { status: 503 }));
    const e = (await api.salud().catch((x: unknown) => x)) as ApiError;
    expect(e.code).toBe(CODIGOS_CLIENTE.SIN_CONEXION);
    expect(e.esDeConexion).toBe(true);
    expect(e.status).toBe(503);
    expect(e.message).toContain('No se pudo conectar con la API del laboratorio');
  });

  it('un 404 HTML es una respuesta inesperada', async () => {
    const { api } = apiFalsa(
      () => new Response('<h1>404</h1>', { status: 404, headers: { 'Content-Type': 'text/html' } }),
    );
    const e = (await api.salud().catch((x: unknown) => x)) as ApiError;
    expect(e.code).toBe(CODIGOS_CLIENTE.RESPUESTA_INESPERADA);
    expect(e.message).toContain('404');
  });

  it('un 500 con el formato de la API conserva su código', async () => {
    const { api } = apiFalsa(() =>
      json({ error: { code: 'ERROR_INTERNO', message: 'Error interno.', details: null } }, 500),
    );
    const e = (await api.salud().catch((x: unknown) => x)) as ApiError;
    expect(e.code).toBe('ERROR_INTERNO');
    expect(e.details).toEqual({});
  });

  it('un fallo de red da el mensaje en español', async () => {
    const { api } = apiFalsa(() => {
      throw new TypeError('fetch failed');
    });
    const e = (await api.salud().catch((x: unknown) => x)) as ApiError;
    expect(e.code).toBe(CODIGOS_CLIENTE.SIN_CONEXION);
    expect(e.status).toBe(0);
    expect(e.message).toBe(MENSAJE_SIN_CONEXION);
  });

  it('cancelar con AbortSignal da una cancelación (no un error)', async () => {
    const { api } = apiFalsa(
      (peticion) =>
        new Promise<Response>((_, reject) => {
          peticion.signal.addEventListener('abort', () =>
            reject(new DOMException('Abortado', 'AbortError')),
          );
        }),
    );
    const c = new AbortController();
    const promesa = api.salud({ signal: c.signal });
    c.abort();
    const e = await promesa.catch((x: unknown) => x);
    expect(esCancelacion(e)).toBe(true);
    expect((e as ApiError).code).toBe(CODIGOS_CLIENTE.CANCELADO);
  });

  it('un JSON roto es una respuesta inesperada', async () => {
    const { api } = apiFalsa(
      () => new Response('{no es json', { headers: { 'Content-Type': 'application/json' } }),
    );
    const e = (await api.salud().catch((x: unknown) => x)) as ApiError;
    expect(e.code).toBe(CODIGOS_CLIENTE.RESPUESTA_INESPERADA);
  });
});

describe('la prueba fuera de muestra solo se pide dentro de un estudio', () => {
  const conPrueba: RunConfigIn = { ...CONFIG, include_test: true };

  it.each([
    ['analizar', (a: ReturnType<typeof crearApi>) => a.analizar(conPrueba)],
    ['backtest', (a: ReturnType<typeof crearApi>) => a.backtest(conPrueba)],
    [
      'compararBacktests',
      (a: ReturnType<typeof crearApi>) => a.compararBacktests([CONFIG, conPrueba]),
    ],
    ['crearEstudio', (a: ReturnType<typeof crearApi>) => a.crearEstudio(conPrueba)],
    ['exportar', (a: ReturnType<typeof crearApi>) => a.exportar(conPrueba)],
    ['informe', (a: ReturnType<typeof crearApi>) => a.informe(conPrueba)],
  ])('%s rechaza include_test=true sin llamar a la API', async (_, llamar) => {
    const { api, fetchFalso } = apiFalsa(() => json({}));
    const e = (await llamar(api).catch((x: unknown) => x)) as ApiError;
    expect(e).toBeInstanceOf(ApiError);
    expect(e.code).toBe(CODIGOS_CLIENTE.PRUEBA_SOLO_EN_ESTUDIO);
    expect(fetchFalso).not.toHaveBeenCalled();
  });

  it('include_test false o ausente sí se envía', () => {
    expect(() => exigirSinPrueba(CONFIG, 'x')).not.toThrow();
    expect(() => exigirSinPrueba({ ...CONFIG, include_test: false }, 'x')).not.toThrow();
  });
});

describe('descargas', () => {
  it.each([
    ['attachment; filename="SINTETICO_KO_PEP.zip"', 'SINTETICO_KO_PEP.zip'],
    ['attachment; filename="x.zip"; filename*=UTF-8\'\'an%C3%A1lisis%20KO.zip', 'análisis KO.zip'],
    ['attachment; filename=simple.json', 'simple.json'],
    ['attachment; filename="../../etc/passwd"', 'passwd'],
    ["attachment; filename*=UTF-8''%E0%A4%A", 'porDefecto.zip'],
    [null, 'porDefecto.zip'],
    ['attachment', 'porDefecto.zip'],
  ])('Content-Disposition «%s» → %s', (cabecera, nombre) => {
    expect(nombreDesdeContentDisposition(cabecera, 'porDefecto.zip')).toBe(nombre);
  });

  it('limpiarNombre quita rutas y caracteres reservados', () => {
    expect(limpiarNombre('C:\\datos\\a:b?.zip')).toBe('a_b_.zip');
  });

  it('exportar devuelve el blob con el nombre de la API', async () => {
    const { api, peticiones } = apiFalsa(
      () =>
        new Response(new Uint8Array([80, 75, 3, 4]), {
          headers: {
            'Content-Type': 'application/zip',
            'Content-Disposition': 'attachment; filename="SINTETICO_SINT-A_SINT-B.zip"',
          },
        }),
    );
    const d = await api.exportar(CONFIG, true);
    expect(d.nombre).toBe('SINTETICO_SINT-A_SINT-B.zip');
    expect(d.tipo).toBe('application/zip');
    expect(d.blob.size).toBe(4);
    expect(await peticiones[0]!.json()).toEqual({ config: CONFIG, excel_es: true });
  });

  it('una descarga fallida da el error de la API', async () => {
    const { api } = apiFalsa(() =>
      json({ error: { code: 'ESTUDIO_NO_ENCONTRADO', message: 'No existe.' } }, 404),
    );
    const e = (await api.exportarEstudio('abc').catch((x: unknown) => x)) as ApiError;
    expect(e.code).toBe('ESTUDIO_NO_ENCONTRADO');
  });

  it('subirCsv envía multipart con el archivo y los campos', async () => {
    const { api, peticiones } = apiFalsa(() => json({ series: {}, notices: [] }));
    await api.subirCsv({
      archivo: new Blob(['date,close\n2020-01-02,1\n'], { type: 'text/csv' }),
      nombreArchivo: 'ko.csv',
      symbol: 'KO',
      currency: 'USD',
      asset_class: 'accion',
      price_type: 'cierre_ajustado',
      seed: 3,
    });
    const p = peticiones[0]!;
    expect(p.url).toBe('http://prueba/api/data/csv');
    expect(p.headers.get('Content-Type')).toMatch(/^multipart\/form-data; boundary=/);
    const f = await p.formData();
    expect(f.get('symbol')).toBe('KO');
    expect(f.get('currency')).toBe('USD');
    expect(f.get('seed')).toBe('3');
    expect(f.get('name')).toBeNull();
    const archivo = f.get('file') as File;
    expect(archivo.name).toBe('ko.csv');
    expect(await archivo.text()).toContain('2020-01-02');
  });
});

describe('trabajos en segundo plano', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function trabajo(status: JobOut['status'], extra: Partial<JobOut> = {}): JobOut {
    return { id: 'j1', kind: 'comparacion', status, progress: 0, message: '', ...extra } as JobOut;
  }

  it('consulta hasta completar e informa del progreso', async () => {
    const estados = [
      trabajo('pendiente'),
      trabajo('en_curso', { progress: 0.5, message: 'Par 1 de 2' }),
      trabajo('completado', { progress: 1, result: { items: [] } as unknown as JobOut['result'] }),
    ];
    const api = {
      trabajo: vi.fn(() => Promise.resolve(estados.shift()!)),
      cancelarTrabajo: vi.fn(() => Promise.resolve(trabajo('cancelado'))),
    };
    const progreso: number[] = [];
    const promesa = esperarTrabajo(api, 'j1', {
      intervaloMs: 100,
      alProgresar: (t) => progreso.push(t.progress ?? 0),
    });
    await vi.advanceTimersByTimeAsync(250);
    const r = await promesa;
    expect(r.status).toBe('completado');
    expect(progreso).toEqual([0, 0.5, 1]);
    expect(api.trabajo).toHaveBeenCalledTimes(3);
    expect(resultadoComparacion(r)).toEqual({ items: [] });
    expect(resultadoComparacion(trabajo('completado'))).toBeNull();
  });

  it('un trabajo con error rechaza con el error de la API', async () => {
    const api = {
      trabajo: vi.fn(() =>
        Promise.resolve(
          trabajo('error', { error: { code: 'DATOS_INSUFICIENTES', message: 'Pocos datos.' } }),
        ),
      ),
      cancelarTrabajo: vi.fn(),
    };
    const e = (await esperarTrabajo(api, 'j1').catch((x: unknown) => x)) as ApiError;
    expect(e.code).toBe('DATOS_INSUFICIENTES');
    expect(e.message).toBe('Pocos datos.');
    expect(api.cancelarTrabajo).not.toHaveBeenCalled();
  });

  it('abortar cancela el trabajo en la API', async () => {
    const api = {
      trabajo: vi.fn(() => Promise.resolve(trabajo('en_curso'))),
      cancelarTrabajo: vi.fn(() => Promise.resolve(trabajo('cancelado'))),
    };
    const c = new AbortController();
    const promesa = esperarTrabajo(api, 'j1', { signal: c.signal, intervaloMs: 1000 });
    await vi.advanceTimersByTimeAsync(10);
    c.abort();
    const e = await promesa.catch((x: unknown) => x);
    expect(esCancelacion(e)).toBe(true);
    expect(api.cancelarTrabajo).toHaveBeenCalledWith('j1');
  });

  it('un trabajo cancelado en el servidor es una cancelación', async () => {
    const api = {
      trabajo: vi.fn(() => Promise.resolve(trabajo('cancelado'))),
      cancelarTrabajo: vi.fn(),
    };
    const e = await esperarTrabajo(api, 'j1').catch((x: unknown) => x);
    expect(esCancelacion(e)).toBe(true);
  });
});

describe('aApiError', () => {
  it('normaliza cualquier valor', () => {
    const original = ApiError.sinConexion();
    expect(aApiError(original)).toBe(original);
    expect(aApiError(new DOMException('x', 'AbortError')).esCancelacion).toBe(true);
    expect(aApiError(new Error('se rompió')).message).toBe(
      'Error inesperado en la interfaz: se rompió',
    );
    expect(aApiError(new TypeError('x is undefined')).code).toBe('ERROR_INTERFAZ');
    expect(aApiError('raro').code).toBe('ERROR_INTERFAZ');
  });
});
