import type { AnalysisOut, SampleSplit } from '@/api';
import { COLORES } from '@/lib/plotly';

import cointegrado from './fixtures/analisis-cointegrado.json';
import {
  aproxPorcentaje,
  avisosSinRepetir,
  finGraficos,
  formatValor,
  recortarSerie,
  segmentoDeFecha,
  segmentosMuestra,
  valorEnFecha,
  vidaMediaFueraDeRango,
} from './utilidades';

const coint = (cointegrado as unknown as AnalysisOut).analysis;
const split = coint.split as SampleSplit;

describe('utilidades de Spread y modelo OU', () => {
  it('formatValor con ~4 cifras significativas', () => {
    expect(formatValor(0.09741032365563135)).toBe('0,09741');
    expect(formatValor(5.232509782743036e-5)).toBe('0,00005233');
    expect(formatValor(7.115746612344553)).toBe('7,1157');
    expect(formatValor(undefined)).toBe('—');
  });

  it('finGraficos: chart_end de la API o, si falta, el fin de la validación', () => {
    expect(finGraficos(coint)).toBe('2022-08-05');
    expect(finGraficos({ ...coint, chart_end: null })).toBe(split.validation_end);
    expect(finGraficos({ ...coint, chart_end: null, split: null })).toBeNull();
  });

  it('recortarSerie nunca devuelve fechas posteriores al corte (F5) ni rellena huecos', () => {
    const serie = {
      dates: ['2022-08-04', '2022-08-05', '2022-08-08', '2022-08-09'],
      values: [0.1, null, 0.3, 0.4],
    };
    expect(recortarSerie(serie, '2022-08-05')).toEqual({
      fechas: ['2022-08-04', '2022-08-05'],
      valores: [0.1, null],
    });
    expect(recortarSerie(serie, null).fechas).toHaveLength(4);
    expect(recortarSerie(null, '2022-08-05')).toEqual({ fechas: [], valores: [] });
    // El fixture real ya termina en la validación.
    const r = recortarSerie(coint.spread, finGraficos(coint));
    expect(r.fechas.at(-1)).toBe('2022-08-05');
    expect(r.fechas.every((d) => d < (split.test_start ?? '9999'))).toBe(true);
  });

  it('valorEnFecha: punto de partida del pronóstico (último dato de la formación)', () => {
    const x = valorEnFecha(coint.spread, split.train_end);
    expect(x).not.toBeNull();
    expect(valorEnFecha(coint.spread, '1999-01-01')).toBeNull();
    expect(valorEnFecha(coint.spread, null)).toBeNull();
  });

  it('segmentos de la muestra: formación, validación y prueba reservada', () => {
    const { shapes, annotations } = segmentosMuestra(split);
    expect(shapes).toHaveLength(3);
    expect(shapes.map((s) => s.fillcolor)).toEqual([
      COLORES.formacion,
      COLORES.validacion,
      COLORES.prueba,
    ]);
    expect(annotations.map((a) => a.text)).toEqual([
      'Formación',
      'Validación',
      'Prueba (reservada)',
    ]);
    expect(segmentosMuestra(null).shapes).toEqual([]);
    expect(segmentoDeFecha(split, '2019-05-02')).toBe('Formación');
    expect(segmentoDeFecha(split, '2022-01-03')).toBe('Validación');
    expect(segmentoDeFecha(split, '2023-01-03')).toBe('Prueba');
    expect(segmentoDeFecha(null, '2023-01-03')).toBe('—');
  });

  it('vida media fuera del rango operable (126 y 1 días por defecto)', () => {
    expect(vidaMediaFueraDeRango(7.1, 1, 126)).toBeNull();
    expect(vidaMediaFueraDeRango(130, 1, 126)).toBe('larga');
    expect(vidaMediaFueraDeRango(0.6, 1, 126)).toBe('corta');
    expect(vidaMediaFueraDeRango(126, 1, 126)).toBeNull();
  });

  it('avisos sin repetir', () => {
    expect(avisosSinRepetir(['a', 'b', 'a', null, '', 'c'], ['c', undefined])).toEqual(['a', 'b']);
  });

  it('aproximación en porcentaje solo para el spread logarítmico', () => {
    expect(aproxPorcentaje(0.022225883, true)).toBe('≈ 2,22 %');
    expect(aproxPorcentaje(0.022225883, false)).toBe('');
    expect(aproxPorcentaje(null, true)).toBe('');
  });
});
