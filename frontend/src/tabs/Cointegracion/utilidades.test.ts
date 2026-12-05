import type { AnalysisOut, EGStability } from '@/api';

import cointegrado from './fixtures/analisis-cointegrado.json';
import independientes from './fixtures/analisis-independientes.json';
import {
  egOrdenadas,
  etiquetaNivel,
  filasIntegracion,
  filasPValores,
  formatValor,
  integracionesOrdenadas,
  minimoFormacion,
  minimoVentana,
  nombreDireccion,
  nombreMetodoFdr,
  puntosPValor,
  resumenEstabilidad,
  valorCritico,
} from './utilidades';

const coint = (cointegrado as unknown as AnalysisOut).analysis;
const indep = (independientes as unknown as AnalysisOut).analysis;

describe('utilidades de Cointegración', () => {
  it('formatValor usa ~4 cifras significativas con coma decimal', () => {
    expect(formatValor(1.003512)).toBe('1,0035');
    expect(formatValor(0.022225883)).toBe('0,02223');
    expect(formatValor(-0.000052325)).toBe('-0,00005233');
    expect(formatValor(0)).toBe('0');
    expect(formatValor(null)).toBe('—');
    expect(formatValor(12345.678)).toBe('12.345,678');
  });

  it('etiquetas de nivel y valores críticos', () => {
    expect(etiquetaNivel('5%')).toBe('5 %');
    expect(valorCritico({ '1%': -3.9, '5%': -3.34, '10%': -3.04 }, '5%')).toBe(-3.34);
    expect(valorCritico(null, '1%')).toBeNull();
    expect(valorCritico({ '5%': -3.3 }, '10%')).toBeNull();
  });

  it('nombres de dirección y de método', () => {
    expect(nombreDireccion('a_sobre_b', 'KO', 'PEP')).toBe('KO sobre PEP');
    expect(nombreDireccion('b_sobre_a', 'KO', 'PEP')).toBe('PEP sobre KO');
    expect(nombreMetodoFdr('bh')).toBe('Benjamini–Hochberg');
    expect(nombreMetodoFdr('by')).toBe('Benjamini–Yekutieli');
    expect(nombreMetodoFdr(undefined)).toBe('Benjamini–Hochberg');
  });

  it('integración: series en el orden del par y las cuatro pruebas de la decisión E2', () => {
    const series = integracionesOrdenadas(coint);
    expect(series.map((r) => r.symbol)).toEqual([coint.symbol_a, coint.symbol_b]);
    const primera = series[0];
    expect(primera).toBeDefined();
    if (!primera) return;
    const filas = filasIntegracion(primera);
    expect(filas.map((f) => f.clave)).toEqual([
      'niveles-adf',
      'niveles-kpss',
      'diferencias-adf',
      'diferencias-kpss',
    ]);
    expect(filas[0]?.nula).toBe('Raíz unitaria (no estacionaria)');
    expect(filas[1]?.nula).toBe('Estacionaria');
  });

  it('Engle–Granger en las dos direcciones, en orden fijo', () => {
    expect(egOrdenadas(coint).map((e) => e.direction)).toEqual(['a_sobre_b', 'b_sobre_a']);
  });

  it('p original y ajustado lado a lado, con la regla p ajustado ≤ α (A8)', () => {
    const filas = filasPValores(indep);
    expect(filas).toHaveLength(2);
    const elegida = filas.find((f) => f.elegida);
    expect(elegida?.direccion).toBe('a_sobre_b');
    expect(elegida?.pOriginal).toBeCloseTo(0.4818, 4);
    expect(elegida?.pAjustado).toBeCloseTo(0.7177, 4);
    expect(elegida?.rechaza).toBe(false);
    expect(filasPValores(coint).every((f) => f.rechaza === true)).toBe(true);
    expect(filasPValores({ ...coint, eg_decision: null })).toEqual([]);
  });

  it('estabilidad: cuenta como fallidas las ventanas que no rechazan y las no evaluables (E10)', () => {
    const e = coint.stability as EGStability;
    const r = resumenEstabilidad(e);
    expect(r.total).toBe(11);
    expect(r.fallidas).toBe(3);
    expect(r.fraccionFallidas).toBeCloseTo(3 / 11, 6);
    const { rechazan, noRechazan } = puntosPValor(e.windows);
    expect(rechazan.length + noRechazan.length).toBe(r.evaluables);

    const w0 = e.windows[0];
    if (!w0) throw new Error('El fixture debería tener ventanas');
    const conNoEvaluable: EGStability = {
      ...e,
      frac_fail: null,
      windows: [...e.windows, { ...w0, evaluable: false, passed: false, pvalue: null }],
    };
    const r2 = resumenEstabilidad(conNoEvaluable);
    expect(r2.noEvaluables).toBe(1);
    expect(r2.fallidas).toBe(4);
    expect(r2.fraccionFallidas).toBeCloseTo(4 / 12, 6);
    expect(puntosPValor(conNoEvaluable.windows).noRechazan).toHaveLength(3);
  });

  it('mínimos de ventana y de formación (decisión E12)', () => {
    expect(minimoVentana(12)).toBe(56);
    expect(minimoFormacion(12)).toBe(30);
    expect(minimoFormacion(20)).toBe(45);
  });
});
