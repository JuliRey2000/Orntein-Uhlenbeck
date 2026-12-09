import { render, screen, within } from '@testing-library/react';

import type { BacktestOut, BacktestSegmentOut } from '@/api';
import type * as ModuloPlotly from '@/lib/plotly';
import { labStore } from '@/store';

import { textoBetaSegmento } from './fase4';
import betaFijo from './fixtures/backtest-beta-fijo.json';
import betaRecalibrado from './fixtures/backtest-beta-recalibrado.json';
import { VistaSegmento } from './VistaSegmento';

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

const FIJO = (betaFijo as unknown as BacktestOut).segments!.validacion!;
const RECAL = (betaRecalibrado as unknown as BacktestOut).segments!.validacion!;
const UMBRALES = { entry_z: 2, exit_z: 0.5, stop_z: 3.5, max_leverage: 2 };

function vista(seg: BacktestSegmentOut) {
  return render(
    <VistaSegmento seg={seg} moneda="USD" umbrales={UMBRALES} sintetico idBase="bt-validacion" />,
  );
}

beforeEach(() => {
  labStore.getState().reiniciar();
  plotly.react.mockClear();
});

describe('VistaSegmento: β fijo o recalibrado', () => {
  it('con β fijo dice «(fijo de formación)» y no muestra rebalanceos', () => {
    expect(FIJO.rebalancing).toBeNull();
    vista(FIJO);
    expect(screen.getByTestId('bt-validacion-beta')).toHaveTextContent(
      'β = 1,0014 (fijo de formación)',
    );
    expect(screen.queryByTestId('bt-validacion-rebalanceos')).not.toBeInTheDocument();
  });

  it('con β recalibrado lo rotula por tramos y muestra los rebalanceos y su coste', () => {
    vista(RECAL);
    const beta = screen.getByTestId('bt-validacion-beta');
    expect(beta).toHaveTextContent('β recalibrado por tramos (15 de 15 tramos válidos, β entre');
    expect(beta).toHaveTextContent('β fijo de formación = 1,0014');
    expect(beta).not.toHaveTextContent('(fijo de formación)');

    const reb = screen.getByTestId('bt-validacion-rebalanceos');
    expect(within(reb).getByTestId('bt-validacion-rebalanceos-numero')).toHaveTextContent('2');
    expect(within(reb).getByTestId('bt-validacion-rebalanceos-coste')).toHaveTextContent(
      '0,08 USD',
    );
    expect(reb).toHaveTextContent(/Comisión.*0,04 USD/);
    expect(reb).toHaveTextContent(/Slippage.*0,04 USD/);
    expect(reb).toHaveTextContent('Tramos válidos (0 < b̂ < 1): 15 de 15');
    expect(reb).toHaveTextContent('no es un único OU');
    // El aviso del servidor con el resumen de la recalibración sigue en los avisos.
    expect(screen.getByText(/Validación con β recalibrado \(ventanas de 252/)).toBeInTheDocument();
  });

  it('textoBetaSegmento: rango de β de los tramos válidos', () => {
    const betas = RECAL.rebalancing!.segments.map((s) => s.beta!);
    const min = Math.min(...betas)
      .toFixed(4)
      .replace('.', ',');
    const max = Math.max(...betas)
      .toFixed(4)
      .replace('.', ',');
    expect(textoBetaSegmento(RECAL)).toContain(`β entre ${min} y ${max}`);
    expect(textoBetaSegmento({ beta: null, rebalancing: null })).toBe('');
  });

  it('las métricas llaman «% con resultado positivo» a la fracción de operaciones con PnL > 0', () => {
    vista(FIJO);
    const v = screen.getByTestId('bt-validacion-vista');
    expect(within(v).getByText('% con resultado positivo')).toBeInTheDocument();
    expect(v).not.toHaveTextContent(/ganadora/i);
  });

  it('la prioridad de salida incluye la recalibración de β y el fin de ventana', () => {
    vista(RECAL);
    expect(
      screen.getByText(/stop en z > recalibración de β > fin de ventana > tiempo máximo/),
    ).toBeInTheDocument();
  });

  it('cierre de la fase 4: si ningún tramo tuvo datos para estimar b̂, lo dice en vez de «baja potencia: 0 de 15»', () => {
    const sinDatos = structuredClone(RECAL);
    const reb = sinDatos.rebalancing!;
    reb.segments = reb.segments.map((t) => ({
      ...t,
      valid: false,
      reason:
        'datos insuficientes: la ventana de 2.520 observaciones empezaría antes del primer dato',
      b_hat: null,
      adf_pvalue: null,
      adf_rejects: null,
    }));
    render(
      <VistaSegmento
        seg={sinDatos}
        moneda="USD"
        umbrales={UMBRALES}
        sintetico
        idBase="bt-validacion"
        ventanaRecalibracion={2520}
      />,
    );
    const resumen = screen.getByTestId('bt-validacion-resumen-tramos');
    expect(resumen).toHaveTextContent(
      'Tramos válidos (0 < b̂ < 1): 0 de 15; ningún tramo tuvo datos suficientes para estimar b̂ ni el ADF (el motivo de cada uno está en los eventos del motor).',
    );
    expect(resumen).not.toHaveTextContent('potencia');
    expect(resumen).not.toHaveTextContent('ADF rechaza');
  });

  it('H83: «baja potencia» solo con una ventana de 252 observaciones o menos', () => {
    const { unmount } = render(
      <VistaSegmento
        seg={RECAL}
        moneda="USD"
        umbrales={UMBRALES}
        sintetico
        idBase="bt-validacion"
        ventanaRecalibracion={252}
      />,
    );
    expect(screen.getByTestId('bt-validacion-resumen-tramos')).toHaveTextContent(
      'tramos en los que el ADF rechaza (informativo, baja potencia con 252 observaciones): 15 de 15.',
    );
    unmount();
    render(
      <VistaSegmento
        seg={RECAL}
        moneda="USD"
        umbrales={UMBRALES}
        sintetico
        idBase="bt-validacion"
        ventanaRecalibracion={1008}
      />,
    );
    const largo = screen.getByTestId('bt-validacion-resumen-tramos');
    expect(largo).toHaveTextContent(
      'tramos en los que el ADF rechaza (informativo, con 1.008 observaciones): 15 de 15.',
    );
    expect(largo).not.toHaveTextContent('baja potencia');
  });
});
