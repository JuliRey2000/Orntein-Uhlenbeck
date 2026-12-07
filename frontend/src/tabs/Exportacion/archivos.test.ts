import type { BacktestOut, JobSummaryOut, RunConfig, SampleSplit } from '@/api';

import {
  ARCHIVOS_EXPORTACION,
  ARCHIVOS_FASE4,
  configSintetica,
  ERRORES_REPRODUCCION,
  ETIQUETAS_ORIGEN_FASE4,
  formatTamano,
  hashCorto,
  instantaneas,
  monedaConfig,
  motivosSinAvance,
  nombreArchivo,
  nombreRunConfig,
  rankingsExportables,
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

describe('archivos de la fase 4 (ranking, avance, recalibración y rejilla)', () => {
  it('los seis archivos originales del ZIP de un par siguen intactos', () => {
    expect(ARCHIVOS_EXPORTACION.map((a) => a.base)).toEqual([
      'operaciones.csv',
      'diario.csv',
      'pruebas_estadisticas.csv',
      'informe.html',
      'run_config.json',
      'LEEME.txt',
    ]);
    // Ninguno de los archivos nuevos se coló en el arreglo original.
    for (const nuevo of ['ranking.csv', 'ventanas.csv', 'recalibraciones.csv', 'rebalanceos.csv']) {
      expect(ARCHIVOS_EXPORTACION.some((a) => a.base === nuevo)).toBe(false);
    }
  });

  it('ARCHIVOS_FASE4 es un arreglo aparte, en el orden en que la API escribe cada ZIP', () => {
    expect(ARCHIVOS_FASE4).not.toBe(ARCHIVOS_EXPORTACION);
    const de = (origen: string) =>
      ARCHIVOS_FASE4.filter((a) => a.origen === origen).map((a) => a.base);
    expect(de('ranking')).toEqual([
      'LEEME.txt',
      'ranking.csv',
      'descartes.csv',
      'familia_fdr.csv',
      'no_evaluados.csv',
      'ranking_config.json',
    ]);
    expect(de('avance')).toEqual([
      'LEEME.txt',
      'ventanas.csv',
      'diario.csv',
      'operaciones.csv',
      'avance_config.json',
    ]);
    expect(de('recalibracion')).toEqual(['recalibraciones.csv', 'rebalanceos.csv']);
    // La rejilla no tiene ZIP: su procedencia va en run_config.json.
    expect(de('rejilla')).toEqual(['run_config.json']);
    expect(ARCHIVOS_FASE4.find((a) => a.origen === 'rejilla')!.contenido).toContain(
      'threshold_tuning',
    );
    const claves = ARCHIVOS_FASE4.map((a) => `${a.origen}-${a.base}`);
    expect(new Set(claves).size).toBe(claves.length);
    for (const origen of Object.keys(ETIQUETAS_ORIGEN_FASE4)) {
      expect(de(origen).length).toBeGreaterThan(0);
    }
  });

  it('A7: descartes.csv no dice que un descartado tenga el OU no válido', () => {
    const descartes = ARCHIVOS_FASE4.find((a) => a.base === 'descartes.csv')!;
    expect(descartes.detalle).not.toMatch(/no tiene un OU válido/);
    expect(descartes.detalle).toContain('aunque su OU sea válido (columna ou_valido)');
    expect(descartes.contenido).toContain('ou_valido');
  });

  it('textos sin lenguaje promocional y sin llamar «prueba» a los tramos del avance', () => {
    for (const a of ARCHIVOS_FASE4) {
      const texto = `${a.contenido} ${a.detalle}`;
      expect(texto.length).toBeGreaterThan(20);
      expect(texto).not.toMatch(
        /rentable|oportunidad|ganador|óptimo|mejor par|garantizad|recomendado/i,
      );
      expect(texto).not.toMatch(/tramos? de prueba|ventanas? de prueba/i);
    }
    const recal = ARCHIVOS_FASE4.find((a) => a.base === 'recalibraciones.csv')!;
    expect(recal.detalle).toContain('no es un único proceso OU');
    expect(recal.detalle).toContain('Con β fijo este archivo no existe');
    const config = ARCHIVOS_FASE4.find((a) => a.base === 'ranking_config.json')!;
    expect(config.detalle).toContain('POST /api/universe/rank/replay');
  });

  it('rankings exportables: solo los rankings terminados, del más reciente al más antiguo', () => {
    const t = (id: string, kind: string, status: string, fin: string | null): JobSummaryOut => ({
      id,
      kind,
      title: id,
      status: status as JobSummaryOut['status'],
      progress: 1,
      message: '',
      created_at: '2026-12-06T10:00:00Z',
      finished_at: fin,
    });
    const lista = [
      t('r1', 'ranking', 'completado', '2026-12-06T10:05:00Z'),
      t('c1', 'comparacion', 'completado', '2026-12-06T10:06:00Z'),
      t('r2', 'ranking', 'error', '2026-12-06T10:07:00Z'),
      t('r3', 'ranking', 'completado', '2026-12-06T10:09:00Z'),
      t('a1', 'avance_por_ventanas', 'completado', '2026-12-06T10:10:00Z'),
      t('r4', 'ranking', 'en_curso', null),
    ];
    expect(rankingsExportables(lista).map((x) => x.id)).toEqual(['r3', 'r1']);
    expect(lista.map((x) => x.id)[0]).toBe('r1'); // no modifica la lista recibida
  });

  it('motivos para no exportar el avance: β recalibrado, parámetros del análisis y n < 630', () => {
    const base = (cambios: Record<string, unknown>) =>
      ({
        ...configPrueba(true),
        strategy: { entry_z: 2, exit_z: 0.5, stop_z: 3.5, beta_recalibration: null },
        analysis: { min_train_obs: 252, stability_window: 252 },
        frozen_split: { n_train: 900, n_validation: 300, n_test: 300 },
        ...cambios,
      }) as unknown as RunConfig;
    expect(motivosSinAvance(base({}))).toEqual([]);
    const recal = motivosSinAvance(
      base({ strategy: { beta_recalibration: { window: 252, every: 21 } } }),
    );
    expect(recal).toHaveLength(1);
    expect(recal[0]).toContain('RECALIBRACION_NO_DISPONIBLE_EN_AVANCE');
    const analisis = motivosSinAvance(base({ analysis: { min_train_obs: 600 } }));
    expect(analisis[0]).toContain('CONFIGURACION_ANALISIS_INVALIDA');
    expect(analisis[0]).toContain('600');
    const corto = motivosSinAvance(
      base({ frozen_split: { n_train: 400, n_validation: 229, n_test: 0 } }),
    );
    expect(corto[0]).toContain('629 observaciones');
    expect(corto[0]).toContain('VENTANAS_INSUFICIENTES');
    expect(
      motivosSinAvance(base({ frozen_split: { n_train: 400, n_validation: 230, n_test: 0 } })),
    ).toEqual([]);
  });
});
