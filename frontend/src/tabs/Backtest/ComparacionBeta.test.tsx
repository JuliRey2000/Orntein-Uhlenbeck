import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Data, Layout } from 'plotly.js-dist-min';

import { api, type BacktestOut, type RunConfigIn } from '@/api';
import type * as ModuloPlotly from '@/lib/plotly';
import { COLORES_SERIES } from '@/lib/plotly';
import { labStore } from '@/store';

import { ComparacionBeta } from './ComparacionBeta';
import betaFijo from './fixtures/backtest-beta-fijo.json';
import betaRecalibrado from './fixtures/backtest-beta-recalibrado.json';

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

/**
 * Respuestas reales de la API (SINTÉTICO «cambio de β», semilla 7, con selection_record):
 * solo el segmento de validación, que es lo único que usa la comparación.
 */
const FIJO = betaFijo as unknown as BacktestOut;
const RECAL = betaRecalibrado as unknown as BacktestOut;

function prepararPar() {
  labStore.setState((s) => ({
    par: {
      ...s.par,
      a: { provider: 'synthetic', symbol: FIJO.symbol_a },
      b: { provider: 'synthetic', symbol: FIJO.symbol_b },
    },
  }));
}

/** api.backtest simulado: con recalibración devuelve el recalibrado; sin ella, el fijo. */
function simularBacktests() {
  return vi
    .spyOn(api, 'backtest')
    .mockImplementation((config: RunConfigIn) =>
      Promise.resolve(config.strategy?.beta_recalibration ? RECAL : FIJO),
    );
}

function llamadasPlotly(): { datos: Data[]; layout: Partial<Layout> }[] {
  return plotly.react.mock.calls.map((c) => {
    const [, datos, layout] = c as unknown as [HTMLElement, Data[], Partial<Layout>];
    return { datos, layout };
  });
}

beforeEach(() => {
  labStore.getState().reiniciar();
  plotly.react.mockClear();
  vi.restoreAllMocks();
});

describe('β fijo frente a recalibrado', () => {
  it('B4: si ningún tramo tuvo datos para estimar b̂, no habla de la potencia del ADF', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    const sinDatos = structuredClone(RECAL);
    const reb = sinDatos.segments!.validacion!.rebalancing!;
    reb.segments = reb.segments.map((s) => ({
      ...s,
      valid: false,
      reason:
        'datos insuficientes: la ventana de 2.520 observaciones empezaría antes del primer dato',
      b_hat: null,
      adf_pvalue: null,
      adf_rejects: null,
    }));
    vi.spyOn(api, 'backtest').mockImplementation((config: RunConfigIn) =>
      Promise.resolve(config.strategy?.beta_recalibration ? sinDatos : FIJO),
    );
    render(<ComparacionBeta />);
    await usuario.click(screen.getByTestId('comparar-beta'));
    const resumen = await screen.findByTestId('resumen-tramos');
    expect(resumen).toHaveTextContent(
      'Tramos válidos: 0 de 15; ningún tramo tuvo datos suficientes para estimar b̂ ni el ADF',
    );
    expect(resumen).not.toHaveTextContent('baja potencia');
  });

  it('H83: con una ventana de más de 252 observaciones no habla de «baja potencia»', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    labStore.getState().setEstrategia({ beta_recalibration: { window: 504, every: 21 } });
    simularBacktests();
    render(<ComparacionBeta />);
    expect(screen.getByTestId('beta-textos-obligatorios')).not.toHaveTextContent('tan pocas');
    await usuario.click(screen.getByTestId('comparar-beta'));
    const resumen = await screen.findByTestId('resumen-tramos');
    expect(resumen).toHaveTextContent(
      'tramos en los que el ADF rechaza (informativo, con 504 observaciones): 15 de 15.',
    );
    expect(resumen).not.toHaveTextContent('baja potencia');
  });

  it('hace dos POST /backtest (β fijo y recalibrado), sin la prueba', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    const backtest = simularBacktests();
    render(<ComparacionBeta />);
    expect(screen.getByTestId('parametros-comparacion-beta')).toHaveTextContent(
      'ventana de 252 observaciones, cada 21 (valores por defecto',
    );
    await usuario.click(screen.getByTestId('comparar-beta'));
    await screen.findByTestId('resultado-comparacion-beta');
    expect(backtest).toHaveBeenCalledTimes(2);
    const configs = backtest.mock.calls.map((c) => c[0]);
    expect(configs.map((c) => c.strategy?.beta_recalibration ?? null)).toEqual([
      null,
      { window: 252, every: 21 },
    ]);
    expect(configs.every((c) => (c.include_test ?? false) === false)).toBe(true);
    // La estrategia del laboratorio no cambia: son dos backtests aparte.
    expect(labStore.getState().config.strategy.beta_recalibration).toBeUndefined();
  });

  it('muestra los rebalanceos y su coste, separados, y la diferencia sin elegir un modo', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    simularBacktests();
    render(<ComparacionBeta />);
    await usuario.click(screen.getByTestId('comparar-beta'));
    const resultado = await screen.findByTestId('resultado-comparacion-beta');

    // Tabla lado a lado: rebalanceos y su coste en filas propias.
    const tabla = within(resultado).getByTestId('tabla-comparacion-beta');
    expect(within(tabla).getByTestId('beta-fijo-rebalanceos')).toHaveTextContent('0 (β fijo)');
    expect(within(tabla).getByTestId('beta-recalibrado-rebalanceos')).toHaveTextContent('2');
    expect(within(tabla).getByTestId('beta-recalibrado-coste-rebalanceos')).toHaveTextContent(
      '0,08',
    );
    expect(within(tabla).getByTestId('beta-diferencia-rebalanceos')).toHaveTextContent('+2');
    // Diferencias recalibrado − fijo (Sharpe 1,149 − 0,925; PnL 214,99 − 161,88; 5 − 4 op.).
    expect(within(tabla).getByTestId('beta-diferencia-sharpe')).toHaveTextContent('+0,22');
    expect(within(tabla).getByTestId('beta-diferencia-neto')).toHaveTextContent('+53,11');
    expect(within(tabla).getByTestId('beta-diferencia-operaciones')).toHaveTextContent('+1');
    expect(within(tabla).getByTestId('beta-fijo-dd')).toHaveTextContent('-0,80 %');

    // Desglose de los rebalanceos (comisión + slippage) y por operación.
    const reb = within(resultado).getByTestId('rebalanceos-beta');
    expect(within(reb).getByTestId('rebalanceos-numero')).toHaveTextContent('2');
    expect(within(reb).getByTestId('rebalanceos-coste')).toHaveTextContent('0,08');
    expect(reb).toHaveTextContent(/Comisión.*0,04/);
    expect(reb).toHaveTextContent(/Slippage.*0,04/);
    const porOperacion = within(reb).getByRole('table', { name: 'Rebalanceos por operación' });
    expect(within(porOperacion).getAllByRole('row')).toHaveLength(1 + 2);
    expect(within(reb).getByTestId('resumen-tramos')).toHaveTextContent(
      'Tramos válidos: 15 de 15; tramos en los que el ADF rechaza (informativo, baja potencia con 252 observaciones): 15 de 15.',
    );

    // Lectura neutral: no dice qué modo conviene.
    expect(within(resultado).getByTestId('lectura-comparacion-beta')).toHaveTextContent(
      'no dice qué modo conviene',
    );
    expect(screen.getByTestId('comparacion-beta').textContent).not.toMatch(
      /mejor|óptim|ganador|rentable|garantizad|recomendad|\bfunciona\b|oportunidad|valor justo de/i,
    );
    expect(within(resultado).getByTestId('comparacion-beta-muestra-insuficiente')).toBeVisible();
  });

  it('la tabla de tramos escribe α, β y σ_eq con 4 decimales fijos', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    simularBacktests();
    render(<ComparacionBeta />);
    await usuario.click(screen.getByTestId('comparar-beta'));
    const resultado = await screen.findByTestId('resultado-comparacion-beta');
    const tabla = within(resultado).getByRole('table', { name: /^Tramos de la recalibración/ });
    const cabeceras = within(tabla)
      .getAllByRole('columnheader')
      .map((th) => th.textContent ?? '');
    const filas = within(tabla).getAllByRole('row').slice(1);
    expect(filas.length).toBeGreaterThan(1);
    for (const titulo of ['α', 'β', 'σ_eq']) {
      const i = cabeceras.findIndex((c) => c.startsWith(titulo));
      expect(i, titulo).toBeGreaterThanOrEqual(0);
      for (const fila of filas) {
        const celda = within(fila).getAllByRole('cell')[i]!.textContent ?? '';
        // Antes se quitaban los ceros finales: «1,07» junto a «0,9512».
        expect(celda, `${titulo}: ${celda}`).toMatch(/^(-?\d+,\d{4}|—)$/);
      }
    }
  });

  it('dibuja β por tramo (escalones) frente al β fijo y las dos curvas de capital', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    simularBacktests();
    render(<ComparacionBeta />);
    await usuario.click(screen.getByTestId('comparar-beta'));
    await screen.findByTestId('resultado-comparacion-beta');
    await waitFor(() => expect(plotly.react).toHaveBeenCalledTimes(2));
    const llamadas = llamadasPlotly();
    const beta = llamadas.find((l) => l.datos.some((d) => d.name === 'β recalibrado (por tramos)'));
    const trazaBeta = beta?.datos[0] as { line?: { shape?: string } };
    expect(trazaBeta.line?.shape).toBe('hv');
    const fijo = FIJO.segments!.validacion!.beta!;
    expect(beta?.layout.shapes?.some((s) => s.y0 === fijo && s.y1 === fijo)).toBe(true);
    const capital = llamadas.find((l) => l.datos.some((d) => d.name === 'β fijo de formación'));
    const colores = capital?.datos.map((d) => (d as { line?: { color?: string } }).line?.color);
    expect(colores).toEqual([COLORES_SERIES[0], COLORES_SERIES[1]]);
  });

  it('con selection_record, avisa de que la validación ya se usó para elegir el par', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    labStore.setState({
      registroSeleccion: { ranking_hash: 'a'.repeat(64), n_pairs: 91, rank: 2 },
    });
    const backtest = simularBacktests();
    render(<ComparacionBeta />);
    const aviso = screen.getByTestId('aviso-seleccion-beta');
    expect(aviso).toHaveTextContent(
      'La validación de este par ya se usó para elegirlo en un ranking de 91 pares (puntaje con Sharpe de validación): es optimista.',
    );
    expect(aviso).toHaveTextContent('Puesto 2 de 91');
    await usuario.click(screen.getByTestId('comparar-beta'));
    const resultado = await screen.findByTestId('resultado-comparacion-beta');
    expect(backtest.mock.calls.every((c) => c[0].selection_record?.n_pairs === 91)).toBe(true);
    expect(within(resultado).getByTestId('aviso-seleccion-resultado-beta')).toHaveTextContent(
      'ranking de 91 pares',
    );
  });

  it('sin selection_record no muestra el aviso de selección', () => {
    prepararPar();
    render(<ComparacionBeta />);
    expect(screen.queryByTestId('aviso-seleccion-beta')).not.toBeInTheDocument();
  });

  it('incluye los textos obligatorios de C.5 con la ventana y la frecuencia de «5. Estrategia»', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    labStore.getState().setEstrategia({ beta_recalibration: { window: 504, every: 63 } });
    const backtest = simularBacktests();
    render(<ComparacionBeta />);
    const textos = screen.getByTestId('beta-textos-obligatorios');
    expect(textos).toHaveTextContent(
      'Con β recalibrado, el spread se redefine cada 63 días: X_t = f(y_t) − α_k − β_k·f(x_t).',
    );
    expect(textos).toHaveTextContent(
      'la serie completa no es un único proceso OU de parámetros constantes',
    );
    expect(textos).toHaveTextContent(
      'Potencia. Cada β de la recalibración se estima con las 504 observaciones anteriores',
    );
    expect(textos).toHaveTextContent(
      'un tramo de recalibración válido no prueba que la relación siga viva',
    );
    await usuario.click(screen.getByTestId('comparar-beta'));
    await screen.findByTestId('resultado-comparacion-beta');
    expect(backtest.mock.calls.map((c) => c[0].strategy?.beta_recalibration ?? null)).toEqual([
      null,
      { window: 504, every: 63 },
    ]);
  });

  it('con el z móvil no está disponible y explica por qué', () => {
    prepararPar();
    labStore.getState().setEstrategia({ zscore_mode: 'movil' });
    render(<ComparacionBeta />);
    expect(screen.getByTestId('comparacion-beta-z-movil')).toHaveTextContent(
      'RECALIBRACION_CON_Z_MOVIL',
    );
    expect(screen.getByTestId('comparar-beta')).toBeDisabled();
  });
});
