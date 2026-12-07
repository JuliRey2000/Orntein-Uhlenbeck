import type { JobOut, WalkForwardResult } from '@/api';
import { COLORES } from '@/lib/plotly';

import avance from './fixtures/avance-cointegrado.json';
import {
  capasTramos,
  descripcionPnlTramos,
  descripcionTramo,
  figuraCapitalAvance,
  figuraDrawdownAvance,
  figuraPnlTramos,
  MAX_ROTULOS_TRAMO,
  MAX_TRAMOS_CON_VALOR,
  pasoRotulos,
  rotuloTramo,
  SOMBRAS_TRAMO,
  textoRotulosTramo,
} from './graficosVentanas';

const R = (avance as unknown as JobOut).result as WalkForwardResult;

describe('graficosVentanas', () => {
  it('los tramos alternan dos sombras neutras y se rotulan T1…Tk, sin «prueba»', () => {
    const { shapes, annotations } = capasTramos(R.windows);
    expect(shapes).toHaveLength(R.windows.length);
    expect(shapes.map((s) => s.fillcolor)).toEqual([
      SOMBRAS_TRAMO[0],
      SOMBRAS_TRAMO[1],
      SOMBRAS_TRAMO[0],
    ]);
    expect(shapes[0]).toMatchObject({
      x0: R.windows[0]?.evaluation_start,
      x1: R.windows[0]?.evaluation_end,
    });
    expect(annotations.map((a) => a.text)).toEqual(['T1', 'T2', 'T3']);
    expect(annotations[0]?.hovertext).toBe(
      'Tramo de evaluación 1: 2020-03-25 a 2020-09-16 (sin operar)',
    );
    for (const a of annotations) expect(String(a.hovertext)).not.toMatch(/prueba/i);
    expect(rotuloTramo(12)).toBe('T12');
    expect(descripcionTramo(R.windows[1]!)).not.toContain('sin operar');
  });

  it('curva agregada: capital diario del servidor y la línea del capital inicial', () => {
    const f = figuraCapitalAvance(R);
    const traza = f.datos[0] as { x: string[]; y: (number | null)[] };
    expect(traza.x).toHaveLength(R.aggregate.daily.columns['date']!.length);
    expect(traza.y.at(0)).toBe(R.initial_capital);
    expect(traza.y.at(-1)).toBeCloseTo(R.aggregate.metrics.final_equity, 6);
    const lineas = (f.layout.shapes ?? []).filter((s) => s.type === 'line');
    expect(lineas).toHaveLength(1);
    expect(lineas[0]?.y0).toBe(R.initial_capital);
  });

  it('drawdown en % del capital inicial (drawdown_capital × 100) con los tramos sombreados', () => {
    const f = figuraDrawdownAvance(R);
    const y = (f.datos[0] as { y: (number | null)[] }).y;
    const dd = R.aggregate.daily.columns['drawdown_capital'] as number[];
    expect(y).toHaveLength(dd.length);
    const minimo = Math.min(...y.filter((v): v is number => v !== null));
    expect(minimo).toBeCloseTo(R.aggregate.metrics.max_drawdown_capital * 100, 6);
    expect(f.layout.shapes).toHaveLength(R.windows.length);
  });

  it('PnL neto por tramo: una barra por ventana con su valor escrito; «sin operar» si no operó', () => {
    const f = figuraPnlTramos(R.windows);
    const barras = f.datos[0] as {
      x: string[];
      y: number[];
      text: string[];
      textfont: { size: number };
      marker: { color: string[] };
    };
    expect(barras.x).toEqual(['T1', 'T2', 'T3']);
    expect(barras.y).toEqual(R.windows.map((w) => w.net_pnl));
    expect(barras.text[0]).toBe('sin operar');
    // Sin la moneda (va en el título del eje) para que quepa sobre la barra.
    expect(barras.text[1]).toBe('+148,78');
    expect(barras.marker.color).toEqual([COLORES.eje, COLORES.capital, COLORES.capital]);
    expect(figuraPnlTramos([]).datos).toEqual([]);
  });

  it('el valor de las barras no se encoge por debajo de 10 px: tamaño fijo y uniformtext «hide»', () => {
    // Antes, sin textfont ni uniformtext, Plotly lo escalaba a 5–7 px para que cupiera.
    const f = figuraPnlTramos(R.windows);
    expect((f.datos[0] as { textfont?: { size: number } }).textfont).toEqual({ size: 11 });
    expect(f.layout.uniformtext).toEqual({ minsize: 10, mode: 'hide' });
  });

  it('con 34 tramos: un rótulo de cada 5 (sombras en todos) y barras sin el valor escrito', () => {
    const base = R.windows[1]!;
    const ventanas = Array.from({ length: 34 }, (_, i) => ({
      ...base,
      k: i + 1,
      evaluation_label: `Tramo de evaluación ${i + 1}`,
      evaluation_start: `2001-01-${String((i % 28) + 1).padStart(2, '0')}`,
    }));
    expect(pasoRotulos(8)).toBe(1);
    expect(pasoRotulos(9)).toBe(2);
    expect(pasoRotulos(34)).toBe(5);
    const { shapes, annotations } = capasTramos(ventanas);
    expect(shapes).toHaveLength(34);
    // Antes, los 34 rótulos se montaban unos sobre otros («T1T2T3T4 5 6 7…»).
    expect(annotations.map((a) => a.text)).toEqual(['T1', 'T6', 'T11', 'T16', 'T21', 'T26', 'T31']);
    expect(annotations.length).toBeLessThanOrEqual(MAX_ROTULOS_TRAMO);
    expect(textoRotulosTramo(34)).toBe(
      'Con 34 tramos se rotula uno de cada 5 (T1, T6, T11…); las sombras siguen alternando en cada tramo.',
    );
    expect(textoRotulosTramo(5)).toBe('');
    // Más de 12 tramos: el valor no se escribe sobre la barra.
    expect(MAX_TRAMOS_CON_VALOR).toBe(12);
    const barras = figuraPnlTramos(ventanas).datos[0] as { text?: string[] };
    expect(barras.text).toBeUndefined();
    const doce = figuraPnlTramos(ventanas.slice(0, 12)).datos[0] as { text?: string[] };
    expect(doce.text).toHaveLength(12);
    expect(descripcionPnlTramos(34)).toContain('está al pasar el cursor y en la tabla de ventanas');
    expect(descripcionPnlTramos(5)).toContain('con su valor escrito sobre la barra cuando cabe');
  });
});
