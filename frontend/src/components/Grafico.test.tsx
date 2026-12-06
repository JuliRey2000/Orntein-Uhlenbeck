import { act, render, screen, waitFor } from '@testing-library/react';
import type { Layout } from 'plotly.js-dist-min';

import type * as ModuloPlotly from '@/lib/plotly';
import { segmentosMuestra } from '@/lib/plotly';

import { Grafico } from './Grafico';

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

function ultimoLayout(): Partial<Layout> {
  const llamada = plotly.react.mock.calls.at(-1) as unknown as [
    HTMLElement,
    unknown[],
    Partial<Layout>,
  ];
  return llamada[2];
}

describe('Grafico', () => {
  beforeEach(() => {
    plotly.react.mockClear();
  });

  it('dibuja con separadores españoles, alto fijo y descripción accesible', async () => {
    render(
      <Grafico
        titulo="Spread"
        descripcion="Spread diario con su media."
        datos={[{ type: 'scatter', x: ['2020-01-02'], y: [1] }]}
        layout={{ shapes: [{ type: 'line', y0: 0, y1: 0 }] }}
        alto={300}
        sintetico={false}
      />,
    );
    await waitFor(() => expect(plotly.react).toHaveBeenCalled());
    const layout = ultimoLayout();
    expect(layout.separators).toBe(',.');
    expect(layout.height).toBe(300);
    expect(layout.shapes).toHaveLength(1);
    expect(layout.annotations).toEqual([]);
    expect(screen.getByRole('figure', { name: 'Spread' })).toHaveAccessibleDescription(
      'Spread diario con su media.',
    );
    const config = (plotly.react.mock.calls.at(-1) as unknown as unknown[])[3] as Record<
      string,
      unknown
    >;
    expect(config.displaylogo).toBe(false);
  });

  it('marca de agua SINTÉTICO y borde propio', async () => {
    render(<Grafico descripcion="x" datos={[{ type: 'scatter', y: [1] }]} sintetico />);
    await waitFor(() => expect(plotly.react).toHaveBeenCalled());
    expect(ultimoLayout().annotations?.[0]?.text).toBe('SINTÉTICO');
    expect(screen.getByTestId('grafico')).toHaveAttribute('data-sintetico', 'true');
    expect(screen.getByRole('figure')).toHaveAccessibleDescription('x Datos SINTÉTICOS.');
  });

  it('no pasa a Plotly los objetos del componente padre (Plotly los modifica)', async () => {
    const layout: Partial<Layout> = { xaxis: { title: { text: 'Fecha' } } };
    render(<Grafico descripcion="x" datos={[{ type: 'scatter', y: [1] }]} layout={layout} />);
    await waitFor(() => expect(plotly.react).toHaveBeenCalled());
    expect(ultimoLayout().xaxis).not.toBe(layout.xaxis);
  });

  it('sin datos muestra el mensaje y no llama a Plotly', () => {
    render(<Grafico descripcion="x" datos={[]} vacio="Todavía no hay operaciones." />);
    expect(screen.getByText('Todavía no hay operaciones.')).toBeInTheDocument();
    expect(plotly.react).not.toHaveBeenCalled();
  });

  it('en un móvil oculta la etiqueta que no cabe en su franja y la nombra debajo (G116)', async () => {
    // Revisión de la fase 3 (ronda 4): con el corte de un estudio, «Valid.» y «Prueba» se
    // pisaban a 390 px («ValidPrueba»).
    const observadores: (() => void)[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        readonly cb: () => void;
        constructor(cb: () => void) {
          this.cb = cb;
        }
        observe() {
          observadores.push(this.cb);
        }
        disconnect() {}
      },
    );
    const ancho = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(330);
    try {
      const split = {
        train_start: '2018-01-01',
        train_end: '2021-06-11',
        validation_start: '2021-06-14',
        validation_end: '2022-08-05',
        test_start: '2022-08-08',
        test_end: '2023-09-29',
      };
      const corte = { ultimo: '2022-01-07', inicio: '2022-01-10', fin: '2023-09-29' };
      render(
        <Grafico
          descripcion="x"
          datos={[{ type: 'scatter', x: ['2018-01-02'], y: [1] }]}
          layout={segmentosMuestra(split, null, corte)}
          sintetico={false}
        />,
      );
      await waitFor(() => expect(plotly.react).toHaveBeenCalled());
      expect(screen.queryByTestId('etiquetas-ocultas')).not.toBeInTheDocument();
      act(() => observadores.forEach((cb) => cb()));
      await waitFor(() =>
        expect(ultimoLayout().annotations?.map((a) => [a.text, a.visible])).toEqual([
          ['Form.', undefined],
          ['Validación', false],
          ['Prueba', undefined],
        ]),
      );
      expect(screen.getByTestId('etiquetas-ocultas')).toHaveTextContent(
        'Franja sin rótulo por falta de espacio: Validación',
      );
      // Al ensancharse vuelve la etiqueta y desaparece la nota.
      ancho.mockReturnValue(1100);
      act(() => observadores.forEach((cb) => cb()));
      await waitFor(() =>
        expect(ultimoLayout().annotations?.map((a) => a.text)).toEqual([
          'Formación',
          'Validación',
          'Prueba (reservada)',
        ]),
      );
      expect(screen.queryByTestId('etiquetas-ocultas')).not.toBeInTheDocument();
    } finally {
      ancho.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('ofrece la tabla equivalente', () => {
    render(<Grafico descripcion="x" datos={[]} tabla={<p>tabla de datos</p>} />);
    expect(screen.getByText('Ver los datos en una tabla')).toBeInTheDocument();
  });
});
