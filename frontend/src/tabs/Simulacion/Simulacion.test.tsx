import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { api, ApiError, type AnalysisOut } from '@/api';
import type * as ModuloPlotly from '@/lib/plotly';
import { labStore } from '@/store';

import { ouInvalidoPrueba, ouValidoPrueba, simulacionPrueba, sinteticoPrueba } from './fixtures';
import Simulacion from './index';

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

function fijarAnalisis(ou: AnalysisOut['analysis']['ou'], status = 'evidencia') {
  labStore.setState({
    analisis: {
      analysis: {
        status,
        ou,
        symbol_a: 'SINT-COINT-A',
        dependent_symbol: 'SINT-COINT-A',
      },
    } as unknown as AnalysisOut,
  });
}

beforeEach(() => {
  labStore.getState().reiniciar();
  plotly.react.mockClear();
  vi.restoreAllMocks();
});

describe('Simulación sintética', () => {
  it('simula al abrir con los valores iniciales y marca todo como SINTÉTICO', async () => {
    const simular = vi.spyOn(api, 'simularOU').mockResolvedValue(simulacionPrueba());
    render(<Simulacion />);
    const marco = screen.getByTestId('marco-sintetico');
    expect(within(marco).getAllByText('SINTÉTICO').length).toBeGreaterThan(0);
    await screen.findByTestId('resultados-simulacion');
    expect(simular).toHaveBeenCalledTimes(1);
    expect(simular.mock.calls[0]?.[0]).toEqual({
      lam: 0.05,
      mu: 0,
      sigma: 0.02,
      x0: 0.1,
      horizon: 252,
      n_paths: 200,
      seed: 42,
      paths_returned: 50,
    });
    // Teoría con los parámetros (formato español) y veredicto de la vida media.
    expect(
      screen.getByText('Antes de simular: lo que dice la teoría con estos parámetros'),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/13,9/).length).toBeGreaterThan(0);
    expect(screen.getByText(/rango operable del análisis \(1 a 126 días\)/)).toBeInTheDocument();
    await waitFor(() => expect(plotly.react).toHaveBeenCalled());
  });

  it('valida los parámetros: X₀ igual a μ deshabilita «Simular» y avisa de que lo dibujado es anterior', async () => {
    const usuario = userEvent.setup();
    vi.spyOn(api, 'simularOU').mockResolvedValue(simulacionPrueba());
    render(<Simulacion />);
    await screen.findByTestId('resultados-simulacion');

    const x0 = screen.getByRole('textbox', { name: /X₀/ });
    await usuario.clear(x0);
    await usuario.type(x0, '0{Enter}');

    expect(await screen.findByText(/X₀ debe ser distinto de μ/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Simular' })).toBeDisabled();
    expect(
      screen.getByRole('button', {
        name: 'Generar un par sintético cointegrado con estos parámetros',
      }),
    ).toBeDisabled();
    expect(
      screen.getByText(/Los parámetros cambiaron desde la última simulación/),
    ).toBeInTheDocument();
  });

  it('muestra el error de la API con opción de reintentar', async () => {
    const usuario = userEvent.setup();
    const simular = vi
      .spyOn(api, 'simularOU')
      .mockRejectedValueOnce(
        new ApiError('PETICION_INVALIDA', 'λ fuera de rango.', { status: 422 }),
      )
      .mockResolvedValue(simulacionPrueba());
    render(<Simulacion />);
    expect(await screen.findByText('No se pudo simular')).toBeInTheDocument();
    expect(screen.getByText(/λ fuera de rango/)).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: /Reintentar/ }));
    await screen.findByTestId('resultados-simulacion');
    expect(simular).toHaveBeenCalledTimes(2);
  });

  it('genera un par sintético y compara lo generado con lo estimado solo si el OU es válido', async () => {
    const usuario = userEvent.setup();
    vi.spyOn(api, 'simularOU').mockResolvedValue(simulacionPrueba());
    const generar = vi.spyOn(api, 'generarSintetico').mockResolvedValue(sinteticoPrueba());
    render(<Simulacion />);
    await screen.findByTestId('resultados-simulacion');

    await usuario.click(
      screen.getByRole('button', {
        name: 'Generar un par sintético cointegrado con estos parámetros',
      }),
    );
    const par = await screen.findByTestId('par-generado');
    expect(generar.mock.calls[0]?.[0]).toEqual({
      scenario: 'cointegrado',
      seed: 42,
      ou_lambda: 0.05,
      ou_mu: 0,
      ou_sigma: 0.02,
      x0: 0.1,
    });
    expect(par).toHaveTextContent('SINT-COINT-A / SINT-COINT-B');
    expect(within(par).getByText('SINTÉTICO')).toBeInTheDocument();
    expect(within(par).getByRole('button', { name: 'Analizar el par ahora' })).toBeEnabled();

    fijarAnalisis(ouValidoPrueba());
    const comparacion = await screen.findByTestId('comparacion-generador');
    expect(
      within(comparacion).getByText('Lo que generaste frente a lo que se estima en la formación'),
    ).toBeInTheDocument();
    expect(
      within(comparacion).getByText('μ (referencia estadística del modelo)'),
    ).toBeInTheDocument();
    expect(within(comparacion).getByText('0,0478')).toBeInTheDocument();

    fijarAnalisis(ouInvalidoPrueba(), 'evidencia_insuficiente');
    await waitFor(() =>
      expect(screen.getByText('El OU estimado no es válido')).toBeInTheDocument(),
    );
    expect(
      screen.queryByText('Lo que generaste frente a lo que se estima en la formación'),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('0,0478')).not.toBeInTheDocument();
  });

  it('pide confirmación antes de sustituir un par existente', async () => {
    const usuario = userEvent.setup();
    vi.spyOn(api, 'simularOU').mockResolvedValue(simulacionPrueba());
    const generar = vi.spyOn(api, 'generarSintetico').mockResolvedValue(sinteticoPrueba());
    labStore.setState((s) => ({
      par: {
        ...s.par,
        a: { provider: 'yahoo', symbol: 'KO', snapshot_id: 'x', start: null, end: null },
        b: { provider: 'yahoo', symbol: 'PEP', snapshot_id: 'y', start: null, end: null },
      },
    }));
    render(<Simulacion />);
    await screen.findByTestId('resultados-simulacion');
    await usuario.click(
      screen.getByRole('button', {
        name: 'Generar un par sintético cointegrado con estos parámetros',
      }),
    );
    const dialogo = await screen.findByTestId('confirmar-par-sintetico');
    expect(dialogo).toHaveTextContent('KO / PEP');
    await usuario.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByTestId('confirmar-par-sintetico')).not.toBeInTheDocument();
    expect(generar).not.toHaveBeenCalled();
    // Confirmar sí genera el par.
    await usuario.click(
      screen.getByRole('button', {
        name: 'Generar un par sintético cointegrado con estos parámetros',
      }),
    );
    await usuario.click(
      within(await screen.findByTestId('confirmar-par-sintetico')).getByRole('button', {
        name: 'Generar el par sintético',
      }),
    );
    expect(generar).toHaveBeenCalledTimes(1);
  });

  it('par sintético sin spread OU (independientes): no presenta λ, μ ni σ como generados', async () => {
    const usuario = userEvent.setup();
    vi.spyOn(api, 'simularOU').mockResolvedValue(simulacionPrueba());
    const independientes = {
      ...sinteticoPrueba(),
      scenario: 'independientes',
      scenario_label: 'Paseos aleatorios independientes',
      params: { ...sinteticoPrueba().params, scenario: 'independientes' },
    } as const;
    vi.spyOn(api, 'generarSintetico').mockResolvedValue(independientes);
    render(<Simulacion />);
    await screen.findByTestId('resultados-simulacion');
    await usuario.click(
      screen.getByRole('button', {
        name: 'Generar un par sintético cointegrado con estos parámetros',
      }),
    );
    const par = await screen.findByTestId('par-generado');
    expect(within(par).getByTestId('sin-spread-ou')).toBeInTheDocument();
    expect(par).not.toHaveTextContent('Spread generado');

    fijarAnalisis(ouValidoPrueba(), 'evidencia_insuficiente');
    const comparacion = await screen.findByTestId('comparacion-generador');
    expect(within(comparacion).getByTestId('estado-par')).toHaveAttribute(
      'data-estado',
      'evidencia_insuficiente',
    );
    expect(
      within(comparacion).queryByText('Lo que generaste frente a lo que se estima en la formación'),
    ).not.toBeInTheDocument();
    expect(within(comparacion).queryByText('El OU estimado no es válido')).not.toBeInTheDocument();
  });
});
