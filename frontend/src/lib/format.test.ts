import {
  enumerar,
  esNumero,
  formatCobertura,
  formatConteo,
  formatDecimal,
  formatDias,
  formatEntero,
  formatFecha,
  formatFechaHora,
  formatMoneda,
  formatMultiplicador,
  formatNumber,
  formatObservaciones,
  formatPb,
  formatPorcentaje,
  formatPValue,
  formatRangoFechas,
  formatSignificativo,
  formatZ,
  esNumeroAmbiguo,
  lecturasAmbiguas,
  parseNumero,
  pluralizarUnidad,
  SIN_DATO,
} from './format';

describe('formatNumber: agrupación forzada es-ES', () => {
  it.each([
    [10000, '10.000'],
    [4214, '4.214'],
    [1000, '1.000'],
    [999, '999'],
    [1234567.891, '1.234.567,89'],
    [0.05, '0,05'],
    [0.5, '0,5'],
    [2, '2'],
    [-4214, '-4.214'],
    [-0.05, '-0,05'],
  ])('%s → %s', (x, esperado) => {
    expect(formatNumber(x)).toBe(esperado);
  });

  it('decimales fijos', () => {
    expect(formatNumber(1234.5, 2)).toBe('1.234,50');
    expect(formatNumber(0.5, 2)).toBe('0,50');
    expect(formatNumber(10000, 0)).toBe('10.000');
    expect(formatNumber(1.005, { decimales: 4 })).toBe('1,0050');
  });

  it('redondea y recorta ceros con minDecimales', () => {
    expect(formatNumber(0.123456, { decimales: 4, minDecimales: 0 })).toBe('0,1235');
    expect(formatNumber(0.1, { decimales: 4, minDecimales: 0 })).toBe('0,1');
    expect(formatNumber(2.999, 2)).toBe('3,00');
    expect(formatNumber(4213.6, 0)).toBe('4.214');
  });

  it('nunca muestra «-0»', () => {
    expect(formatNumber(-0)).toBe('0');
    expect(formatNumber(-0.004, 2)).toBe('0,00');
    expect(formatNumber(-0.0001)).toBe('0');
  });

  it('signo explícito solo en positivos no nulos', () => {
    expect(formatNumber(12.3, { signo: true })).toBe('+12,3');
    expect(formatNumber(-12.3, { signo: true })).toBe('-12,3');
    expect(formatNumber(0, { signo: true })).toBe('0');
    expect(formatNumber(0.001, { decimales: 2, signo: true })).toBe('0,00');
  });

  it.each([null, undefined, NaN, Infinity, -Infinity])('%s → «—»', (x) => {
    expect(formatNumber(x)).toBe(SIN_DATO);
    expect(formatEntero(x)).toBe('—');
    expect(formatPorcentaje(x)).toBe('—');
    expect(formatPValue(x)).toBe('—');
    expect(formatPb(x)).toBe('—');
    expect(formatMoneda(x)).toBe('—');
    expect(formatMultiplicador(x)).toBe('—');
    expect(formatZ(x)).toBe('—');
    expect(formatDias(x)).toBe('—');
    expect(formatObservaciones(x)).toBe('—');
  });

  it('esNumero solo acepta números finitos', () => {
    expect(esNumero(1)).toBe(true);
    expect(esNumero(NaN)).toBe(false);
    expect(esNumero('1')).toBe(false);
    expect(esNumero(null)).toBe(false);
  });
});

describe('formatos derivados', () => {
  it('entero y decimal', () => {
    expect(formatEntero(4214)).toBe('4.214');
    expect(formatEntero(4214.6)).toBe('4.215');
    expect(formatDecimal(0.12345)).toBe('0,12');
    expect(formatDecimal(1234.5678, 3)).toBe('1.234,568');
  });

  it('cifras significativas sin ceros finales', () => {
    expect(formatSignificativo(1.00349)).toBe('1,0035');
    expect(formatSignificativo(0.097412)).toBe('0,09741');
    expect(formatSignificativo(0.0000523312)).toBe('0,00005233');
    expect(formatSignificativo(12345.67891)).toBe('12.345,6789');
    expect(formatSignificativo(-0.5)).toBe('-0,5');
    expect(formatSignificativo(0)).toBe('0');
    expect(formatSignificativo(null)).toBe('—');
    expect(formatSignificativo(0.123456, 2)).toBe('0,12');
  });

  it('porcentaje con espacio antes de %', () => {
    expect(formatPorcentaje(0.123)).toBe('12,3 %');
    expect(formatPorcentaje(-0.05, 2)).toBe('-5,00 %');
    expect(formatPorcentaje(0.05, 1, { signo: true })).toBe('+5,0 %');
    expect(formatPorcentaje(12.5, 0)).toBe('1.250 %');
  });

  it('p-values: «< 0,001» y 4 decimales', () => {
    expect(formatPValue(0.0004)).toBe('< 0,001');
    expect(formatPValue(0)).toBe('< 0,001');
    expect(formatPValue(0.001)).toBe('0,0010');
    expect(formatPValue(0.0312)).toBe('0,0312');
    expect(formatPValue(0.5)).toBe('0,5000');
    expect(formatPValue(0.1, 'mayor_que')).toBe('> 0,1000');
    expect(formatPValue(0.01, 'menor_que')).toBe('< 0,0100');
  });

  it('puntos básicos', () => {
    expect(formatPb(5)).toBe('5 pb');
    expect(formatPb(2.5)).toBe('2,5 pb');
    expect(formatPb(1250)).toBe('1.250 pb');
  });

  it('moneda con código detrás', () => {
    expect(formatMoneda(10000)).toBe('10.000,00 USD');
    expect(formatMoneda(-1234.567, 'EUR')).toBe('-1.234,57 EUR');
    expect(formatMoneda(12.5, null)).toBe('12,50');
    expect(formatMoneda(150, 'USD', { decimales: 0, signo: true })).toBe('+150 USD');
  });

  it('multiplicador y z', () => {
    expect(formatMultiplicador(1.5)).toBe('1,50×');
    expect(formatZ(2.049)).toBe('+2,05');
    expect(formatZ(-1.3)).toBe('-1,30');
    expect(formatZ(0)).toBe('0,00');
  });
});

describe('fechas ISO', () => {
  it('fecha sola se conserva', () => {
    expect(formatFecha('2010-01-04')).toBe('2010-01-04');
  });
  it('fecha y hora se pasa a su día en UTC', () => {
    expect(formatFecha('2026-10-10T23:30:00-03:00')).toBe('2026-10-11');
    expect(formatFecha('2026-10-10T11:30:00Z')).toBe('2026-10-10');
  });
  it('vacía o inválida → «—»', () => {
    expect(formatFecha(null)).toBe('—');
    expect(formatFecha('')).toBe('—');
    expect(formatFecha('no es fecha')).toBe('—');
    expect(formatFechaHora(undefined)).toBe('—');
  });
  it('fecha y hora en UTC', () => {
    expect(formatFechaHora('2026-10-10T11:30:45Z')).toBe('2026-10-10 11:30 UTC');
    expect(formatFechaHora('2026-10-10T08:30:00-03:00')).toBe('2026-10-10 11:30 UTC');
  });
  it('rango y cobertura (sección 2.2)', () => {
    expect(formatRangoFechas('2010-01-04', '2026-10-09')).toBe('2010-01-04 a 2026-10-09');
    expect(formatRangoFechas(null, null)).toBe('—');
    expect(
      formatCobertura({ coverage_start: '2010-01-04', coverage_end: '2026-10-09', n_obs: 4214 }),
    ).toBe('2010-01-04 a 2026-10-09, 4.214 observaciones');
    expect(formatCobertura({ coverage_start: null, coverage_end: null })).toBe('—');
  });
  it('observaciones en singular y plural', () => {
    expect(formatObservaciones(1)).toBe('1 observación');
    expect(formatObservaciones(4214)).toBe('4.214 observaciones');
  });
});

describe('días de negociación', () => {
  it('plural y singular', () => {
    expect(formatDias(7.1157)).toBe('7,1 días de negociación');
    expect(formatDias(1)).toBe('1 día de negociación');
    expect(formatDias(1.04)).toBe('1 día de negociación');
    expect(formatDias(21)).toBe('21 días de negociación');
    expect(formatDias(1500)).toBe('1.500 días de negociación');
  });
  it('otra unidad y decimales', () => {
    expect(formatDias(3, { unidad: 'día' })).toBe('3 días');
    expect(formatDias(2.345, { decimales: 2 })).toBe('2,35 días de negociación');
    expect(pluralizarUnidad('días', 2)).toBe('días');
    expect(pluralizarUnidad('día de negociación', -1)).toBe('día de negociación');
  });
});

describe('parseNumero', () => {
  it.each([
    ['0,05', 0.05],
    ['0.05', 0.05],
    ['0.005', 0.005],
    ['10.000', 10000],
    ['1.500', 1500],
    ['10000', 10000],
    ['10.000,5', 10000.5],
    ['10,000.5', 10000.5],
    ['1e-3', 0.001],
    ['-2,5', -2.5],
    ['−2,5', -2.5],
    [' 3 ', 3],
    ['1 000', 1000],
    ['.5', 0.5],
    ['2.5', 2.5],
  ])('«%s» → %s', (texto, esperado) => {
    expect(parseNumero(texto)).toBeCloseTo(esperado, 12);
  });

  it.each(['', '   ', 'abc', '1,2,3', '1..2', '--1', null, undefined])('«%s» → null', (t) => {
    expect(parseNumero(t)).toBeNull();
  });

  // ¿10 o 10.000? Depende del país: no se adivina (revisión UX de la fase 3).
  it.each(['10,000', '1,500', '-2,500', '999,999', ' 10,000 '])('«%s» es ambiguo → null', (t) => {
    expect(esNumeroAmbiguo(t)).toBe(true);
    expect(parseNumero(t)).toBeNull();
  });

  it.each([
    ['0,005', 0.005],
    ['10,5', 10.5],
    ['10,00', 10],
    ['1000,000', 1000],
    ['10,0000', 10],
  ])('«%s» no es ambiguo → %s', (texto, esperado) => {
    expect(esNumeroAmbiguo(texto)).toBe(false);
    expect(parseNumero(texto)).toBeCloseTo(esperado, 12);
  });
});

describe('lecturasAmbiguas', () => {
  it.each([
    ['10,000', 10000, 10, '10.000', '10,0'],
    ['1,500', 1500, 1.5, '1.500', '1,5'],
    ['2,125', 2125, 2.125, '2.125', '2,1250'],
    ['2,120', 2120, 2.12, '2.120', '2,12'],
    ['-2,500', -2500, -2.5, '-2.500', '-2,5'],
  ])('«%s» → %s o %s, escritos «%s» y «%s»', (texto, miles, decimal, textoMiles, textoDecimal) => {
    const l = lecturasAmbiguas(texto);
    expect(l).toEqual({ miles, decimal, textoMiles, textoDecimal });
    // Las sugerencias nunca son ambiguas y se leen como la lectura que nombran.
    expect(esNumeroAmbiguo(textoMiles)).toBe(false);
    expect(esNumeroAmbiguo(textoDecimal)).toBe(false);
    expect(parseNumero(textoMiles)).toBe(miles);
    expect(parseNumero(textoDecimal)).toBeCloseTo(decimal, 12);
  });

  it.each(['10,5', '10.000', '2,1250', '', null])('«%s» no es ambiguo → null', (t) => {
    expect(lecturasAmbiguas(t)).toBeNull();
  });
});

describe('enumerar', () => {
  it.each([
    [[], ''],
    [['A'], 'A'],
    [['A', 'B'], 'A y B'],
    [['A', 'B', 'el ejecutable de A'], 'A, B y el ejecutable de A'],
  ])('%j → «%s» (comas y una sola «y»)', (partes, texto) => {
    expect(enumerar(partes)).toBe(texto);
  });
});

describe('formatConteo (B8)', () => {
  it('concuerda en número', () => {
    expect(formatConteo(1, 'par', 'pares')).toBe('1 par');
    expect(formatConteo(0, 'par', 'pares')).toBe('0 pares');
    expect(formatConteo(1500, 'observación', 'observaciones')).toBe('1.500 observaciones');
  });
});
