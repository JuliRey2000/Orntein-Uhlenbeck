import { ApiError } from '@/api';
import type { SeriesMetaOut, ValidationOut } from '@/api/schema';

import {
  ESCENARIOS,
  FORMULARIO_CSV_VACIO,
  ORDEN_ESCENARIOS,
  comprobacionesValidacion,
  erroresCsv,
  errorRango,
  esArchivoGrande,
  esErrorDeRed,
  esNoEjecutable,
  formatTamano,
  hoyIso,
  listaFechas,
  resultadoValidacion,
} from './utilidades';

function serie(symbol: string, cambios: Partial<ValidationOut['series'][number]> = {}) {
  return { symbol, n_raw: 1500, n_clean: 1500, ...cambios };
}

function meta(symbol: string, cambios: Partial<SeriesMetaOut['asset']> = {}): SeriesMetaOut {
  return {
    asset: {
      symbol,
      name: symbol,
      asset_class: 'accion',
      currency: 'USD',
      provider: 'yahoo',
      ...cambios,
    },
    price_type: 'cierre_ajustado',
    n_obs: 1500,
  };
}

function informe(cambios: Partial<ValidationOut> = {}): ValidationOut {
  return {
    series: [serie('KO'), serie('PEP')],
    calendar: 'bolsa',
    n_aligned: 1500,
    n_train_estimate: 900,
    min_train_obs: 500,
    only_in_a: 0,
    only_in_b: 0,
    currency_mismatch: false,
    log_spread_allowed: true,
    insufficient_data: false,
    blocked: false,
    issues: [],
    status_message: 'Datos aptos.',
    series_meta: [meta('KO'), meta('PEP')],
    ...cambios,
  };
}

function porClave(v: ValidationOut) {
  return Object.fromEntries(comprobacionesValidacion(v).map((c) => [c.clave, c]));
}

describe('fechas', () => {
  it('hoyIso devuelve la fecha UTC en formato ISO', () => {
    expect(hoyIso(new Date('2026-12-05T23:30:00Z'))).toBe('2026-12-05');
  });

  it('errorRango exige dos fechas ISO en orden', () => {
    expect(errorRango('2015-01-01', '2026-12-05')).toBeNull();
    expect(errorRango('', '2026-12-05')).toMatch(/AAAA-MM-DD/);
    expect(errorRango('2026-12-05', '2015-01-01')).toBe(
      'La fecha de inicio debe ser anterior a la de fin.',
    );
    expect(errorRango('2020-01-01', '2020-01-01')).not.toBeNull();
  });
});

describe('errores', () => {
  it('distingue la falta de red del proveedor de otros errores', () => {
    expect(esErrorDeRed(new ApiError('ERROR_RED', 'Sin conexión con Yahoo.'))).toBe(true);
    expect(esErrorDeRed(new ApiError('LIMITE_PETICIONES', 'Demasiadas peticiones.'))).toBe(true);
    expect(esErrorDeRed(new ApiError('API_NO_DISPONIBLE', 'La API no responde.'))).toBe(false);
    expect(esErrorDeRed(null)).toBe(false);
  });

  it('reconoce el archivo demasiado grande por código o por 413', () => {
    expect(esArchivoGrande(new ApiError('ARCHIVO_DEMASIADO_GRANDE', 'Muy grande.'))).toBe(true);
    expect(esArchivoGrande(new ApiError('OTRO', 'x', { status: 413 }))).toBe(true);
    expect(esArchivoGrande(new ApiError('CSV_INVALIDO', 'x', { status: 422 }))).toBe(false);
    expect(esArchivoGrande(undefined)).toBe(false);
  });
});

describe('formato', () => {
  it('formatTamano usa bytes, KB y MB con coma decimal', () => {
    expect(formatTamano(850)).toBe('850 bytes');
    expect(formatTamano(12_800)).toBe('12,5 KB');
    expect(formatTamano(1_310_720)).toBe('1,25 MB');
    expect(formatTamano(-1)).toBe('—');
  });

  it('listaFechas resume las fechas con «y N más»', () => {
    expect(listaFechas([])).toBe('');
    expect(listaFechas(['2020-01-02', '2020-01-03'])).toBe('2020-01-02, 2020-01-03');
    expect(listaFechas(['a', 'b', 'c', 'd'], 2)).toBe('a, b y 2 más');
  });
});

describe('informe de validación', () => {
  it('un par limpio da todas las comprobaciones correctas', () => {
    const v = informe();
    expect(resultadoValidacion(v)).toBe('apto');
    const c = porClave(v);
    expect(Object.keys(c)).toEqual([
      'orden',
      'faltantes',
      'positivos',
      'minimo',
      'moneda',
      'saltos',
      'calendario',
    ]);
    expect(c.orden?.tono).toBe('ok');
    expect(c.faltantes?.tono).toBe('ok');
    expect(c.minimo?.resultado).toBe(
      '900 observaciones estimadas en formación de 1.500 observaciones comunes.',
    );
    expect(c.moneda?.resultado).toBe('Las dos series cotizan en USD.');
    expect(c.calendario?.tono).toBe('info');
  });

  it('informa duplicados y faltantes sin rellenarlos', () => {
    const c = porClave(
      informe({
        series: [
          serie('KO', { duplicates_removed: 2, missing_values: 1, unsorted: true }),
          serie('PEP'),
        ],
        only_in_a: 3,
        issues: [{ code: 'FALTANTES', severity: 'advertencia', message: 'Faltan precios.' }],
      }),
    );
    expect(c.orden?.tono).toBe('aviso');
    expect(c.orden?.resultado).toContain('Fechas fuera de orden en KO');
    expect(c.orden?.resultado).toContain('2 fechas duplicadas eliminadas');
    expect(c.faltantes?.tono).toBe('aviso');
    expect(c.faltantes?.resultado).toContain('1 precio faltante: se eliminan, nunca se rellenan.');
    expect(c.faltantes?.resultado).toContain('A: 3, B: 0');
  });

  it('bloquea por precios ≤ 0 con spread logarítmico y solo avisa con spread en precios', () => {
    const v = informe({
      series: [serie('KO', { non_positive: 3 }), serie('PEP')],
      log_spread_allowed: false,
      blocked: true,
    });
    expect(resultadoValidacion(v)).toBe('bloqueado');
    expect(porClave(v).positivos?.tono).toBe('bloqueo');
    const precio = comprobacionesValidacion(v, 'precio').find((c) => c.clave === 'positivos');
    expect(precio?.tono).toBe('aviso');
  });

  it('bloquea con menos de 500 observaciones en formación', () => {
    const c = porClave(informe({ n_train_estimate: 300, n_aligned: 500, insufficient_data: true }));
    expect(c.minimo?.tono).toBe('bloqueo');
    expect(c.minimo?.resultado).toContain('por debajo del mínimo de 500');
  });

  it('bloquea con monedas distintas', () => {
    const c = porClave(
      informe({
        currency_mismatch: true,
        blocked: true,
        series_meta: [meta('KO'), meta('SAN.MC', { currency: 'EUR' })],
      }),
    );
    expect(c.moneda?.tono).toBe('bloqueo');
    expect(c.moneda?.resultado).toContain('USD y EUR');
  });

  it('avisa de saltos > 50 % y del desfase cripto/bolsa', () => {
    const v = informe({
      calendar: 'mixto',
      series: [serie('BTC-USD', { suspicious_jumps: ['2020-03-12'] }), serie('SPY')],
      issues: [
        {
          code: 'DESFASE_CIERRE_CRIPTO',
          severity: 'advertencia',
          message: 'Los cierres no coinciden.',
        },
      ],
    });
    expect(resultadoValidacion(v)).toBe('incidencias');
    const c = porClave(v);
    expect(c.saltos?.tono).toBe('aviso');
    expect(c.saltos?.resultado).toContain('BTC-USD 2020-03-12');
    expect(c.calendario?.tono).toBe('aviso');
    expect(c.calendario?.resultado).toContain('Desfase de cierre');
  });
});

describe('formulario CSV', () => {
  it('exige archivo, símbolo, moneda ISO, clase y tipo de precio', () => {
    const e = erroresCsv(FORMULARIO_CSV_VACIO, null);
    expect(Object.keys(e).sort()).toEqual(
      ['archivo', 'asset_class', 'currency', 'price_type', 'symbol'].sort(),
    );
    const archivo = new File(['date,close\n2020-01-02,1\n'], 'ko.csv', { type: 'text/csv' });
    expect(
      erroresCsv(
        {
          ...FORMULARIO_CSV_VACIO,
          symbol: 'KO',
          currency: 'usd',
          asset_class: 'accion',
          price_type: 'cierre',
        },
        archivo,
      ),
    ).toEqual({});
    expect(
      erroresCsv({ ...FORMULARIO_CSV_VACIO, currency: 'DOLAR' }, archivo).currency,
    ).toBeDefined();
  });
});

describe('esNoEjecutable', () => {
  it('marca índices, futuros y activos no ejecutables', () => {
    expect(esNoEjecutable(meta('^GSPC', { asset_class: 'indice' }))).toBe(true);
    expect(esNoEjecutable(meta('ES=F', { asset_class: 'futuro' }))).toBe(true);
    expect(esNoEjecutable(meta('X', { executable: false }))).toBe(true);
    expect(esNoEjecutable(meta('KO'))).toBe(false);
    expect(esNoEjecutable(null)).toBe(false);
  });
});

describe('escenarios del generador SINTÉTICO', () => {
  it('el formulario ofrece todos, incluido el cambio de β (fase 4), sin repetir', () => {
    expect(ORDEN_ESCENARIOS).toContain('cambio_beta');
    expect(new Set(ORDEN_ESCENARIOS).size).toBe(ORDEN_ESCENARIOS.length);
    expect([...ORDEN_ESCENARIOS].sort()).toEqual(Object.keys(ESCENARIOS).sort());
    expect(ORDEN_ESCENARIOS.at(-1)).toBe('cambio_beta');
    expect(ESCENARIOS.cambio_beta.titulo).toBe('Par con cambio de β');
  });
});
