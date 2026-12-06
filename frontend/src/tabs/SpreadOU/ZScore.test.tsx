import { render, screen } from '@testing-library/react';

import type { AnalysisOut } from '@/api';
import type * as ModuloPlotly from '@/lib/plotly';
import { labStore } from '@/store';

import cointegrado from './fixtures/analisis-cointegrado.json';
import SpreadOU from './index';

const plotly = vi.hoisted(() => ({
  react: vi.fn((div: HTMLElement) => {
    Object.assign(div, { on: vi.fn() });
    return Promise.resolve(div);
  }),
  purge: vi.fn(),
  Plots: { resize: vi.fn() },
}));

vi.mock('@/lib/plotly', async (original) => ({
  ...(await original<typeof ModuloPlotly>()),
  cargarPlotly: () => Promise.resolve(plotly),
}));

const COINT = cointegrado as unknown as AnalysisOut;

function prepararPar() {
  const a = COINT.analysis;
  labStore.setState((s) => ({
    par: {
      ...s.par,
      a: { provider: 'synthetic', symbol: a.symbol_a },
      b: { provider: 'synthetic', symbol: a.symbol_b },
    },
    analisis: COINT,
  }));
}

beforeEach(() => {
  labStore.getState().reiniciar();
  plotly.react.mockClear();
});

describe('z-score y β: referencias a la fase 4', () => {
  it('la nota de umbrales ya no promete «la fase 4»: remite al ajuste en validación', () => {
    prepararPar();
    render(<SpreadOU />);
    const nota = screen.getByTestId('zscore-nota-umbrales');
    expect(nota).not.toHaveTextContent(/fase 4/i);
    expect(nota).toHaveTextContent('«Ajuste de umbrales (validación)»');
    expect(nota).toHaveTextContent('solo en la validación (nunca en la prueba)');
    expect(nota).toHaveTextContent('no cambia la estrategia por sí sola');
    // Con β recalibrado la z es por tramos y no se dibuja en esta pestaña.
    expect(nota).toHaveTextContent('una z por tramos, con μ_k y σ_eq,k de cada tramo');
    expect(nota).toHaveTextContent('no se dibuja aquí');
    expect(nota.textContent).not.toMatch(/óptim|mejor/i);
  });

  it('el hedge ratio avisa de que β puede recalibrarse en el backtest, no aquí', () => {
    prepararPar();
    render(<SpreadOU />);
    const nota = screen.getByTestId('nota-recalibracion');
    expect(nota).toHaveTextContent('β puede recalibrarse en el backtest');
    expect(nota).toHaveTextContent('Aquí β es siempre el de la formación');
  });
});
