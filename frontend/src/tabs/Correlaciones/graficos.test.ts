import { COLORES, COLORES_SERIES } from '@/lib/plotly';

import { correlacionPrueba, metaPrueba } from './fixtures';
import {
  MAX_SERIES,
  VENTANA_POR_DEFECTO,
  colorSerie,
  consultaDesdeMeta,
  consultaSerie,
  filasPares,
  nDelPar,
  pearsonDelPar,
  rangoMovil,
  spearmanDelPar,
  textoCelda,
  trazaDispersion,
  trazaMapaCalor,
  trazasNormalizados,
  trazasRendimientos,
} from './graficos';

const r = correlacionPrueba(['KO', 'PEP', 'SPY']);

describe('graficos de correlaciones', () => {
  it('ventana por defecto 63 y como mucho una serie por color de la paleta', () => {
    expect(VENTANA_POR_DEFECTO).toBe(63);
    expect(MAX_SERIES).toBe(COLORES_SERIES.length);
  });

  it('el color sigue a la serie: A, B y después la paleta en orden fijo', () => {
    expect(colorSerie(0)).toBe(COLORES.serieA);
    expect(colorSerie(1)).toBe(COLORES.serieB);
    expect(colorSerie(2)).toBe(COLORES_SERIES[2]);
    expect(colorSerie(7)).toBe(COLORES_SERIES[7]);
  });

  it('consultas fijadas a la instantánea', () => {
    expect(
      consultaSerie({ provider: 'yahoo', symbol: 'KO', snapshot_id: 's1', start: '2020-01-01' }),
    ).toEqual({
      provider: 'yahoo',
      symbol: 'KO',
      snapshot_id: 's1',
      start: '2020-01-01',
      end: null,
    });
    expect(consultaDesdeMeta(metaPrueba('PEP'))).toEqual({
      provider: 'yahoo',
      symbol: 'PEP',
      snapshot_id: 'snap-PEP',
      start: '2020-01-01',
      end: '2020-01-08',
    });
  });

  it('cada celda muestra el valor y su n con formato español', () => {
    expect(textoCelda(0.7030462, 1499)).toBe('0,70<br>n = 1.499');
    expect(textoCelda(null, 0)).toBe('—<br>n = 0');
  });

  it('mapa de calor simétrico de −1 a +1 con gris en el 0', () => {
    const [traza] = trazaMapaCalor(r, 'pearson') as [Record<string, unknown>];
    expect(traza.type).toBe('heatmap');
    expect(traza.zmin).toBe(-1);
    expect(traza.zmax).toBe(1);
    expect(traza.zmid).toBe(0);
    expect(traza.x).toEqual(['KO', 'PEP', 'SPY']);
    const texto = traza.text as string[][];
    expect(texto[0]?.[1]).toBe('0,70<br>n = 5');
    const [spearman] = trazaMapaCalor(r, 'spearman') as [Record<string, unknown>];
    expect((spearman.text as string[][])[0]?.[1]).toBe('0,68<br>n = 5');
  });

  it('filasPares lista cada par distinto una sola vez', () => {
    const filas = filasPares(r);
    expect(filas.map((f) => `${f.a}-${f.b}`)).toEqual(['KO-PEP', 'KO-SPY', 'PEP-SPY']);
    expect(filas[0]).toMatchObject({ i: 0, j: 1, pearson: 0.7, n: 5 });
  });

  it('datos del par elegido', () => {
    expect(pearsonDelPar(r)).toBe(0.7);
    expect(spearmanDelPar(r)).toBeCloseTo(0.68);
    expect(nDelPar(r)).toBe(5);
    expect(rangoMovil(r.rolling.values)).toEqual({ min: 0.4, max: 0.8 });
    expect(rangoMovil([null, null])).toBeNull();
  });

  it('precios base 100: una línea por serie, con su color y sin unir huecos', () => {
    const trazas = trazasNormalizados(r) as Record<string, unknown>[];
    expect(trazas).toHaveLength(3);
    expect(trazas[2]?.name).toBe('SPY');
    expect(trazas[2]?.line).toMatchObject({ color: COLORES_SERIES[2] });
    expect(trazas[0]?.connectgaps).toBe(false);
  });

  it('rendimientos en % y dispersión solo con los días que tienen los dos', () => {
    const [a] = trazasRendimientos(r) as Record<string, unknown>[];
    expect(a?.y).toEqual([1, -2, null, 0.5, 0.1]);
    const [puntos] = trazaDispersion(r) as Record<string, unknown>[];
    expect(puntos?.x).toEqual([1, -2, 0.1]);
    expect(puntos?.y).toEqual([1.2, -1.5, 0.2]);
    expect(puntos?.customdata).toEqual(['2020-01-02', '2020-01-03', '2020-01-08']);
  });
});
