import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Layout } from 'plotly.js-dist-min';

import { api, type AnalysisOut, type RunConfigIn } from '@/api';
import type * as ModuloPlotly from '@/lib/plotly';
import { labStore } from '@/store';

import cointegrado from './fixtures/analisis-cointegrado.json';
import independientes from './fixtures/analisis-independientes.json';
import Estrategia from './index';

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

/** Escribe un valor en un campo numérico y lo confirma con Intro. */
async function escribir(
  usuario: ReturnType<typeof userEvent.setup>,
  nombre: RegExp,
  texto: string,
) {
  const campo = screen.getByRole('textbox', { name: nombre });
  await usuario.clear(campo);
  await usuario.type(campo, `${texto}{Enter}`);
}

beforeEach(() => {
  labStore.getState().reiniciar();
  plotly.react.mockClear();
  vi.restoreAllMocks();
});

describe('Estrategia', () => {
  it('sin par: estado vacío que lleva a Universo, pero las reglas y los parámetros se ven', () => {
    render(<Estrategia />);
    expect(screen.getAllByTestId('estado-vacio')[0]).toHaveTextContent(
      'Primero elige un par en Universo y datos…',
    );
    expect(screen.getByTestId('prioridad-salidas')).toHaveTextContent('Stop monetario');
    expect(screen.getByTestId('formulario-estrategia')).toBeInTheDocument();
    expect(screen.getByTestId('formulario-costes')).toBeInTheDocument();
  });

  it('con par sin análisis: analiza sin pedir nunca la prueba', async () => {
    const usuario = userEvent.setup();
    prepararPar(COINT, false);
    const analizar = vi.spyOn(api, 'analizar').mockResolvedValue(COINT);
    render(<Estrategia />);
    await usuario.click(screen.getByRole('button', { name: 'Analizar el par' }));
    expect(analizar).toHaveBeenCalledTimes(1);
    const config = analizar.mock.calls[0]?.[0] as RunConfigIn;
    expect(config.include_test ?? false).toBe(false);
    await waitFor(() => expect(screen.getByTestId('ejemplo-dimensionamiento')).toBeInTheDocument());
  });

  it('OU válido: z con umbrales, prioridad de salidas, tiempo máximo y ejemplo de tamaño', async () => {
    prepararPar(COINT);
    render(<Estrategia />);
    expect(screen.queryByTestId('estrategia-bloqueada')).not.toBeInTheDocument();
    const prioridad = within(screen.getByTestId('prioridad-salidas'))
      .getAllByRole('listitem')
      .map((li) => li.textContent ?? '');
    expect(prioridad[0]).toContain('Stop monetario');
    expect(prioridad[1]).toContain('Stop en z');
    expect(prioridad[2]).toContain('Tiempo máximo');
    expect(prioridad[3]).toContain('Salida normal');
    // Vida media 7,12 → 3 × 7,12 = 21,35 → 21 observaciones.
    expect(screen.getByTestId('tiempo-maximo')).toHaveTextContent('21');
    // Ejemplo de dimensionamiento con β ≈ 1,0035 y capital 10.000 (formato forzado).
    const ejemplo = screen.getByTestId('ejemplo-dimensionamiento');
    expect(ejemplo).toHaveTextContent('10.000');
    expect(ejemplo).toHaveTextContent('1,0035');
    expect(screen.getByTestId('signo-beta')).toHaveTextContent('direcciones opuestas');
    await waitFor(() => expect(plotly.react).toHaveBeenCalled());
    const layouts = plotly.react.mock.calls.map(
      (c) => (c as unknown as [HTMLElement, unknown, Partial<Layout>])[2],
    );
    const textos = layouts.flatMap((l) => (l.annotations ?? []).map((a) => String(a.text)));
    expect(textos.some((t) => t.includes('Vender el spread'))).toBe(true);
    expect(textos.some((t) => t.includes('Prueba (reservada)'))).toBe(true);
    expect(screen.getByTestId('cruces-formacion')).toHaveTextContent('En la formación');
  });

  it('OU no válido: estrategia bloqueada, sin z-score ni vida media', () => {
    prepararPar(INDEP);
    render(<Estrategia />);
    const bloqueo = screen.getByTestId('estrategia-bloqueada');
    expect(bloqueo).toHaveTextContent('Estrategia bloqueada para este par');
    expect(screen.getByText('Sin OU válido no hay z-score')).toBeInTheDocument();
    expect(screen.queryByTestId('cruces-formacion')).not.toBeInTheDocument();
    expect(screen.getByTestId('tiempo-maximo')).toHaveTextContent('OU no válido');
    // β < 0 en este par: las dos piernas en la misma dirección.
    expect(screen.getByTestId('signo-beta')).toHaveTextContent('misma dirección');
    expect(screen.getByTestId('ejemplo-dimensionamiento')).toHaveTextContent(
      'La estrategia está bloqueada para este par',
    );
  });

  it('valida salida < entrada < stop y no aplica el cambio', async () => {
    const usuario = userEvent.setup();
    render(<Estrategia />);
    await escribir(usuario, /^Entrada$/, '4');
    expect(await screen.findByRole('alert')).toHaveTextContent('salida < entrada < stop');
    expect(labStore.getState().config.strategy.entry_z).toBeUndefined();

    await escribir(usuario, /^Entrada$/, '2,5');
    expect(labStore.getState().config.strategy.entry_z).toBe(2.5);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('porcentajes en pantalla y fracciones en la API; volver al defecto borra el cambio', async () => {
    const usuario = userEvent.setup();
    render(<Estrategia />);
    await escribir(usuario, /^Stop monetario$/, '7');
    expect(labStore.getState().config.strategy.stop_loss_pct).toBe(0.07);
    await escribir(usuario, /^Stop monetario$/, '5');
    expect(labStore.getState().config.strategy.stop_loss_pct).toBeUndefined();

    await escribir(usuario, /^Comisión por pierna$/, '2000');
    expect(labStore.getState().config.costs.commission_bps).toBeUndefined();
    await escribir(usuario, /^Préstamo de cortos$/, '4');
    expect(labStore.getState().config.costs.borrow_rate_annual).toBe(0.04);
  });

  it('sin cortos: avisa de que con β > 0 ninguna señal es ejecutable', async () => {
    const usuario = userEvent.setup();
    prepararPar(COINT);
    render(<Estrategia />);
    await usuario.click(screen.getByRole('checkbox', { name: 'Permitir ventas en corto' }));
    expect(labStore.getState().config.strategy.allow_short).toBe(false);
    expect(screen.getByText('Con β > 0, ninguna señal de este par será ejecutable.')).toBeVisible();
    expect(screen.getByTestId('ejemplo-dimensionamiento')).toHaveTextContent('no ejecutable');
  });
});
