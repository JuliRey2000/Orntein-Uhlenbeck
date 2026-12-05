import type { BacktestOut, RunConfig, SampleSplit } from '@/api';

import {
  ARCHIVOS_EXPORTACION,
  configSintetica,
  ERRORES_REPRODUCCION,
  formatTamano,
  hashCorto,
  instantaneas,
  monedaConfig,
  nombreArchivo,
  nombreRunConfig,
  segmentosOrdenados,
  textoRunConfig,
  tramosDivision,
} from './archivos';

function configPrueba(sintetico: boolean): RunConfig {
  const proveedor = sintetico ? 'synthetic' : 'yahoo';
  return {
    data_origin: sintetico ? 'SINTETICO' : 'HISTORICO',
    include_test: false,
    config_hash: 'abcdef0123456789abcdef',
    pair: {
      a: { provider: proveedor, symbol: 'KO', snapshot_id: 'snap-ko', start: '2015-01-02' },
      b: { provider: proveedor, symbol: 'PEP', snapshot_id: null, end: '2020-12-31' },
      exec_a: null,
      exec_b: null,
    },
    series: [{ asset: { symbol: 'KO', currency: 'USD' } }],
  } as unknown as RunConfig;
}

describe('archivos de la exportación', () => {
  it('describe los seis archivos del ZIP', () => {
    expect(ARCHIVOS_EXPORTACION.map((a) => a.base)).toHaveLength(6);
    expect(ARCHIVOS_EXPORTACION.some((a) => a.base === 'run_config.json')).toBe(true);
    for (const a of ARCHIVOS_EXPORTACION) {
      expect(a.contenido.length).toBeGreaterThan(0);
      expect(`${a.contenido} ${a.detalle}`).not.toMatch(/funciona|rentable|oportunidad/i);
    }
  });

  it('prefija SINTETICO_ los nombres de un análisis sintético', () => {
    expect(nombreArchivo('precios.csv', true)).toBe('SINTETICO_precios.csv');
    expect(nombreArchivo('precios.csv', false)).toBe('precios.csv');
    expect(configSintetica(configPrueba(true))).toBe(true);
    expect(configSintetica(configPrueba(false))).toBe(false);
    expect(nombreRunConfig(configPrueba(true))).toBe('SINTETICO_run_config.json');
    expect(nombreRunConfig(configPrueba(false))).toBe('run_config.json');
  });

  it('una serie con proveedor sintético basta para marcar la configuración', () => {
    const c = configPrueba(false);
    const mixta = {
      ...c,
      data_origin: 'HISTORICO',
      pair: { ...c.pair, b: { ...c.pair.b, provider: 'synthetic' } },
    } as RunConfig;
    expect(configSintetica(mixta)).toBe(true);
  });

  it('lista las instantáneas de las series presentes', () => {
    expect(instantaneas(configPrueba(false))).toEqual([
      {
        rol: 'Serie A',
        simbolo: 'KO',
        proveedor: 'yahoo',
        instantanea: 'snap-ko',
        inicio: '2015-01-02',
        fin: null,
      },
      {
        rol: 'Serie B',
        simbolo: 'PEP',
        proveedor: 'yahoo',
        instantanea: 'sin instantánea',
        inicio: null,
        fin: '2020-12-31',
      },
    ]);
  });

  it('hash corto, moneda y texto del run_config', () => {
    expect(hashCorto('abcdef0123456789abcdef')).toBe('abcdef012345…');
    expect(hashCorto('abc')).toBe('abc');
    expect(hashCorto(null)).toBe('—');
    expect(monedaConfig(configPrueba(false))).toBe('USD');
    const texto = textoRunConfig(configPrueba(false));
    expect(texto.endsWith('\n')).toBe(true);
    expect(JSON.parse(texto)).toMatchObject({ include_test: false });
  });

  it('tamaños con formato español', () => {
    expect(formatTamano(512)).toBe('512 B');
    expect(formatTamano(2048)).toBe('2 kB');
    expect(formatTamano(3.5 * 1024 * 1024)).toBe('3,5 MB');
  });

  it('la división cronológica marca la prueba como no exportable', () => {
    const split = {
      train_start: '2015-01-02',
      train_end: '2018-06-29',
      n_train: 900,
      validation_start: '2018-07-02',
      validation_end: '2019-09-30',
      n_validation: 300,
      test_start: '2019-10-01',
      test_end: '2020-12-31',
      n_test: 300,
    } as SampleSplit;
    const tramos = tramosDivision(split);
    expect(tramos.map((t) => [t.clave, t.seExporta])).toEqual([
      ['formacion', true],
      ['validacion', true],
      ['prueba', false],
    ]);
  });

  it('ordena los segmentos del backtest sin inventar los que faltan', () => {
    const bt = {
      segments: { validacion: { segment: 'validacion' }, formacion: { segment: 'formacion' } },
    } as unknown as BacktestOut;
    expect(segmentosOrdenados(bt).map((s) => s.segment)).toEqual(['formacion', 'validacion']);
  });

  it('explica los errores de reproducción conocidos', () => {
    expect(ERRORES_REPRODUCCION.map((e) => e.codigo)).toEqual(
      expect.arrayContaining([
        'SNAPSHOT_NO_ENCONTRADO',
        'RUN_CONFIG_HASH_DISTINTO',
        'PRUEBA_SOLO_EN_ESTUDIO',
      ]),
    );
  });
});
