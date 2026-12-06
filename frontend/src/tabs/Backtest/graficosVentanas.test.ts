import type { JobOut, WalkForwardResult } from '@/api';
import { COLORES } from '@/lib/plotly';

import avance from './fixtures/avance-cointegrado.json';
import {
  capasTramos,
  descripcionTramo,
  figuraCapitalAvance,
  figuraDrawdownAvance,
  figuraPnlTramos,
  rotuloTramo,
  SOMBRAS_TRAMO,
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
    const f = figuraPnlTramos(R.windows, 'USD');
    const barras = f.datos[0] as {
      x: string[];
      y: number[];
      text: string[];
      marker: { color: string[] };
    };
    expect(barras.x).toEqual(['T1', 'T2', 'T3']);
    expect(barras.y).toEqual(R.windows.map((w) => w.net_pnl));
    expect(barras.text[0]).toBe('sin operar');
    expect(barras.text[1]).toBe('+148,78 USD');
    expect(barras.marker.color).toEqual([COLORES.eje, COLORES.capital, COLORES.capital]);
    expect(figuraPnlTramos([], null).datos).toEqual([]);
  });
});
