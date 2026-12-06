import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { api, type AnalysisOut, type RunConfigIn } from '@/api';
import type * as ModuloPlotly from '@/lib/plotly';
import { labStore } from '@/store';

import cointegrado from './fixtures/analisis-cointegrado.json';
import datosInsuficientes from './fixtures/analisis-datos-insuficientes.json';
import independientes from './fixtures/analisis-independientes.json';
import Cointegracion from './index';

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
const INDEP = independientes as unknown as AnalysisOut;
const INSUF = datosInsuficientes as unknown as AnalysisOut;

/** Fija el par del análisis en el store (y, si se pide, el análisis ya hecho). */
function prepararPar(analisis: AnalysisOut, conAnalisis = true) {
  const a = analisis.analysis;
  labStore.setState((s) => ({
    par: {
      ...s.par,
      a: { provider: 'synthetic', symbol: a.symbol_a },
      b: { provider: 'synthetic', symbol: a.symbol_b },
    },
    analisis: conAnalisis ? analisis : null,
  }));
}

beforeEach(() => {
  labStore.getState().reiniciar();
  plotly.react.mockClear();
  vi.restoreAllMocks();
});

describe('Cointegración y ranking', () => {
  it('sin par: estado vacío que lleva a Universo y el ranking del universo sin datos', () => {
    const analizar = vi.spyOn(api, 'analizar');
    const cache = vi.spyOn(api, 'cache');
    const sintetico = vi.spyOn(api, 'universoSintetico');
    render(<Cointegracion />);
    expect(screen.getByTestId('estado-vacio')).toHaveTextContent(
      'Primero elige un par en Universo y datos…',
    );
    expect(screen.queryByTestId('boton-analizar')).not.toBeInTheDocument();
    // El ranking se puede preparar sin par, pero no pide nada a la API ni inventa filas.
    expect(screen.getByTestId('elegir-universo')).toBeInTheDocument();
    expect(screen.getByTestId('contador-universo')).toHaveTextContent(
      '0 series · 0 pares · m como máximo = 2 × 0 = 0',
    );
    expect(screen.queryByTestId('tabla-ranking')).not.toBeInTheDocument();
    expect(screen.getByText(/nunca por el\s+PnL/)).toBeInTheDocument();
    expect(cache).not.toHaveBeenCalled();
    expect(sintetico).not.toHaveBeenCalled();
    expect(analizar).not.toHaveBeenCalled();
  });

  it('analiza el par con la configuración del store, sin pedir la prueba', async () => {
    const usuario = userEvent.setup();
    prepararPar(COINT, false);
    const analizar = vi.spyOn(api, 'analizar').mockResolvedValue(COINT);
    render(<Cointegracion />);
    await usuario.click(screen.getByTestId('boton-analizar'));
    expect(analizar).toHaveBeenCalledTimes(1);
    const config = analizar.mock.calls[0]?.[0] as RunConfigIn;
    expect(config.include_test ?? false).toBe(false);
    expect(config.pair?.a?.symbol).toBe(COINT.analysis.symbol_a);
    await waitFor(() => expect(screen.getByTestId('estado-analisis')).toBeInTheDocument());
    expect(screen.getByTestId('estado-analisis')).toHaveTextContent(
      'Evidencia de cointegración en la ventana evaluada',
    );
    expect(screen.getByTestId('hash-configuracion')).toHaveTextContent(
      COINT.config.config_hash ?? '',
    );
    expect(screen.getByTestId('boton-analizar')).toHaveTextContent('Volver a analizar el par');
  });

  it('par cointegrado: integración, Engle–Granger, BH y estabilidad', async () => {
    prepararPar(COINT);
    render(<Cointegracion />);
    const clasificaciones = screen.getAllByTestId('clasificacion-integracion');
    expect(clasificaciones).toHaveLength(2);
    for (const c of clasificaciones) expect(c).toHaveTextContent('Compatible con I(1)');
    expect(screen.getByTestId('direccion-elegida')).toHaveTextContent(
      `${COINT.analysis.symbol_a} sobre ${COINT.analysis.symbol_b}`,
    );
    expect(screen.getByText('(automática: menor p-value)')).toBeInTheDocument();
    expect(screen.getByTestId('mensaje-decision')).toHaveTextContent(
      'hay evidencia de cointegración',
    );
    expect(screen.getByTestId('decision-fdr')).toHaveTextContent('Hay evidencia');
    expect(screen.getByTestId('ventanas-fallidas')).toHaveTextContent('3 de 11');
    expect(screen.getByTestId('ventanas-fallidas')).toHaveTextContent('27 %');
    expect(screen.getByTestId('cambio-signo')).toHaveTextContent('No');
    // Valores críticos al 1, 5 y 10 % en la tabla de Engle–Granger.
    const seccionEg = document.getElementById('coint-engle-granger');
    expect(seccionEg).not.toBeNull();
    if (!seccionEg) return;
    expect(within(seccionEg).getAllByText(/VC 1 %|1 %/).length).toBeGreaterThan(0);
    // Los gráficos se dibujan con Plotly (simulado).
    await waitFor(() => expect(plotly.react).toHaveBeenCalled());
  });

  it('par independiente: p original y ajustado lado a lado, ventanas fallidas y cambio de signo', () => {
    prepararPar(INDEP);
    render(<Cointegracion />);
    expect(screen.getByTestId('estado-analisis')).toHaveTextContent('Evidencia insuficiente');
    const seccion = document.getElementById('coint-pruebas-multiples');
    expect(seccion).not.toBeNull();
    if (!seccion) return;
    expect(within(seccion).getAllByText('0,4818').length).toBeGreaterThan(0);
    expect(within(seccion).getAllByText('0,7177').length).toBeGreaterThan(0);
    expect(screen.getByTestId('decision-fdr')).toHaveTextContent('Evidencia insuficiente');
    expect(screen.getByTestId('ventanas-fallidas')).toHaveTextContent('11 de 11');
    expect(screen.getByTestId('cambio-signo')).toHaveTextContent('Sí');
    expect(screen.getByTestId('resultado-estabilidad')).toHaveTextContent('Inestable');
    // Nunca lenguaje promocional.
    expect(document.body.textContent ?? '').not.toMatch(
      /estrategia ganadora|par rentable|cointegración garantizada/i,
    );
  });

  it('datos insuficientes: cada sección lo dice en lugar de mostrar números', () => {
    prepararPar(INSUF);
    render(<Cointegracion />);
    expect(screen.getByTestId('integracion-no-disponible')).toBeInTheDocument();
    expect(screen.getByTestId('eg-no-disponible')).toBeInTheDocument();
    expect(screen.getByTestId('fdr-no-disponible')).toBeInTheDocument();
    expect(screen.getByTestId('estabilidad-no-disponible')).toBeInTheDocument();
  });

  it('cambiar el tipo de spread y la división actualiza el store y borra el análisis', async () => {
    const usuario = userEvent.setup();
    prepararPar(COINT);
    render(<Cointegracion />);
    await usuario.selectOptions(screen.getByLabelText('Tipo de spread'), 'precio');
    expect(labStore.getState().config.analysis.spread_type).toBe('precio');
    expect(labStore.getState().analisis).toBeNull();

    const formacion = screen.getByLabelText('Formación');
    const validacion = screen.getByLabelText('Validación');
    const prueba = screen.getByLabelText('Prueba (reservada)');
    const aplicar = screen.getByRole('button', { name: 'Aplicar la división' });
    expect(aplicar).toBeDisabled();
    await usuario.clear(formacion);
    await usuario.type(formacion, '70');
    await usuario.tab();
    // 70 + 20 + 20 no suma 100: no se puede aplicar.
    expect(screen.getByRole('alert')).toHaveTextContent('deben sumar 100 %');
    expect(aplicar).toBeDisabled();
    await usuario.clear(validacion);
    await usuario.type(validacion, '15');
    await usuario.tab();
    await usuario.clear(prueba);
    await usuario.type(prueba, '15');
    await usuario.tab();
    expect(aplicar).toBeEnabled();
    await usuario.click(aplicar);
    expect(labStore.getState().config.analysis.split).toEqual({
      train: 0.7,
      validation: 0.15,
      test: 0.15,
    });

    await usuario.click(screen.getByRole('button', { name: 'Restablecer valores por defecto' }));
    expect(labStore.getState().config.analysis.spread_type).toBeUndefined();
    expect(labStore.getState().config.analysis.split).toBeUndefined();
  });
});
