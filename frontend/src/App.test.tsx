import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { AnalysisOut, SeriesMetaOut } from '@/api/schema';
import { AVISO_EDUCATIVO } from '@/lib/estados';
import { PESTANAS } from '@/lib/pestanas';
import { labStore } from '@/store';

import { App } from './App';

const iniciar = vi.fn(() => Promise.resolve());

function metaSintetica(symbol: string): SeriesMetaOut {
  return {
    asset: {
      symbol,
      name: `SINTÉTICO — ${symbol}`,
      asset_class: 'otro',
      currency: 'USD',
      provider: 'synthetic',
      origin: 'SINTETICO',
    },
    price_type: 'sintetico',
    snapshot_id: `snap-${symbol}`,
    n_obs: 1500,
    seed: 7,
  };
}

beforeEach(() => {
  window.location.hash = '';
  labStore.getState().reiniciar();
  // Sin servidor en jsdom: Universo valida el par al montarse; aquí no hace falta.
  labStore.setState({ iniciar, validar: vi.fn(() => Promise.resolve(null)) });
});

describe('App', () => {
  it('muestra las 9 pestañas en orden, el aviso y la pestaña del hash', async () => {
    window.location.hash = '#backtest';
    render(<App />);
    expect(iniciar).toHaveBeenCalled();
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(PESTANAS.map((p) => `${p.numero}. ${p.titulo}`));
    expect(screen.getByRole('tab', { selected: true })).toHaveTextContent('6. Backtest y riesgo');
    expect(screen.getByTestId('aviso-educativo')).toHaveTextContent(AVISO_EDUCATIVO);
    const panel = screen.getByRole('tabpanel');
    expect(within(panel).getByRole('heading', { level: 2 })).toHaveTextContent(
      '6. Backtest y riesgo',
    );
    expect(await within(panel).findByTestId('estado-vacio')).toHaveTextContent(
      'Primero elige un par en Universo y datos',
    );
  });

  it('navega con el teclado (flechas, Inicio y Fin) y con el hash', async () => {
    const usuario = userEvent.setup();
    render(<App />);
    const primera = screen.getByRole('tab', { selected: true });
    expect(primera).toHaveTextContent('1. Universo y datos');
    expect(primera).toHaveAttribute('tabindex', '0');
    primera.focus();
    await usuario.keyboard('{ArrowRight}');
    expect(window.location.hash).toBe('#correlaciones');
    act(() => {
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(screen.getByRole('tab', { selected: true })).toHaveTextContent('2. Correlaciones');
    await usuario.keyboard('{End}');
    expect(window.location.hash).toBe('#aprende');
    await usuario.keyboard('{Home}');
    expect(window.location.hash).toBe('#universo');
    await usuario.keyboard('{ArrowLeft}');
    expect(window.location.hash).toBe('#aprende');
  });

  it('un par SINTÉTICO activa la etiqueta, la banda y el estilo de la raíz', () => {
    const a = metaSintetica('SINT-A');
    const b = metaSintetica('SINT-B');
    act(() => labStore.getState().usarSerie('a', a));
    act(() => labStore.getState().usarSerie('b', b));
    const { container } = render(<App />);
    expect(container.firstElementChild).toHaveAttribute('data-sintetico', 'true');
    expect(screen.getByTestId('banda-sintetico')).toBeInTheDocument();
    expect(
      within(screen.getByTestId('cabecera-par')).getByTestId('etiqueta-sintetico'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('cabecera-par')).toHaveTextContent('SINT-A / SINT-B');
    expect(screen.getByTestId('estado-par')).toHaveTextContent('Sin analizar');
    expect(screen.queryByTestId('panel-lateral')).toBeNull();
  });

  it('con un análisis muestra el panel de descarte plegable', async () => {
    const usuario = userEvent.setup();
    act(() =>
      labStore.setState({
        analisis: {
          config: {},
          analysis: {
            status: 'evidencia_insuficiente',
            discard_reasons: [{ code: 'EG_NO_RECHAZA', message: 'p ajustado 0,41.', status: null }],
            strategy_allowed: true,
            illustrative_only: true,
          },
        } as unknown as AnalysisOut,
      }),
    );
    render(<App />);
    expect(screen.getByTestId('panel-descarte')).toHaveTextContent('p ajustado 0,41.');
    await usuario.click(screen.getByRole('button', { name: 'Ocultar el panel' }));
    expect(screen.getByRole('button', { name: /mostrar/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(labStore.getState().ui.panelDescarteAbierto).toBe(false);
  });

  it('sin conexión con la API muestra el error con «Reintentar»', () => {
    labStore.setState((s) => ({
      operaciones: {
        ...s.operaciones,
        salud: {
          cargando: false,
          error: Object.assign(new Error('No se pudo conectar con la API del laboratorio.'), {
            code: 'API_NO_DISPONIBLE',
          }) as never,
        },
      },
    }));
    render(<App />);
    expect(screen.getByTestId('salud-api')).toHaveTextContent('API no disponible');
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });
});
