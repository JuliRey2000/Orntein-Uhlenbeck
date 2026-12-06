import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Data } from 'plotly.js-dist-min';

import {
  api,
  ApiError,
  type BacktestOut,
  type JobOut,
  type RunConfigIn,
  type StudyOut,
  type StudySummaryOut,
  type StudyTestOut,
  type SyntheticOut,
} from '@/api';
import type * as ModuloPlotly from '@/lib/plotly';
import { labStore } from '@/store';

import bloqueado from './fixtures/backtest-bloqueado.json';
import cointegrado from './fixtures/backtest-cointegrado.json';
import comparacion from './fixtures/comparacion.json';
import estudio from './fixtures/estudio.json';
import pruebaEstudio from './fixtures/prueba-estudio.json';
import Backtest from './index';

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

const COINT = cointegrado as unknown as BacktestOut;
const BLOQ = bloqueado as unknown as BacktestOut;
const ESTUDIO = estudio as unknown as StudyOut;
const PRUEBA = pruebaEstudio as unknown as StudyTestOut;
// El fixture es la referencia de la fase 3, sin `result.kind` (la prueba de contrato del
// backend comprueba que la API actual solo le añade `kind` y notas vacías). La API actual
// siempre envía kind = 'comparacion' y el cliente discrimina por él (H12).
const JOB = {
  ...comparacion,
  result: { ...comparacion.result, kind: 'comparacion' },
} as unknown as JobOut;

function resumen(e: StudyOut): StudySummaryOut {
  const c = e.study.config;
  return {
    id: e.study.id,
    name: e.study.name,
    symbols: [c.pair.a.symbol, c.pair.b.symbol],
    created_at: e.study.created_at,
    updated_at: e.study.updated_at,
    test_viewed: e.test_viewed,
    contaminated: e.contaminated,
    synthetic: e.synthetic ?? false,
    data_origin: e.data_origin,
  };
}

function prepararPar(b: BacktestOut = COINT) {
  labStore.setState((s) => ({
    par: {
      ...s.par,
      a: { provider: 'synthetic', symbol: b.symbol_a },
      b: { provider: 'synthetic', symbol: b.symbol_b },
    },
  }));
}

/** Trazas que recibió Plotly (simulado). */
function trazasPlotly(): Data[] {
  return plotly.react.mock.calls.flatMap((c) => (c as unknown as [HTMLElement, Data[]])[1]);
}

beforeEach(() => {
  labStore.getState().reiniciar();
  plotly.react.mockClear();
  vi.restoreAllMocks();
  vi.spyOn(api, 'estudios').mockResolvedValue([]);
});

describe('Backtest y riesgo', () => {
  it('sin par: estado vacío que lleva a Universo; la comparación y los estudios siguen visibles', async () => {
    render(<Backtest />);
    expect(screen.getByTestId('estado-vacio')).toHaveTextContent(
      'Primero elige un par en Universo y datos…',
    );
    expect(screen.getByTestId('boton-comparar')).toBeDisabled();
    expect(await screen.findByText(/Todavía no hay estudios/)).toBeInTheDocument();
    expect(api.estudios).toHaveBeenCalled();
  });

  it('ejecuta /api/backtest sin la prueba y muestra la validación por defecto', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    const backtest = vi.spyOn(api, 'backtest').mockResolvedValue(COINT);
    render(<Backtest />);
    await usuario.click(screen.getByTestId('boton-backtest'));
    expect(backtest).toHaveBeenCalledTimes(1);
    const config = backtest.mock.calls[0]?.[0] as RunConfigIn;
    expect(config.include_test ?? false).toBe(false);

    const vista = await screen.findByTestId('bt-validacion-vista');
    // Muestra insuficiente (2 operaciones), Sharpe con su convención y desglose del PnL.
    expect(within(vista).getByTestId('bt-validacion-muestra-insuficiente')).toHaveTextContent(
      'Muestra insuficiente para conclusiones estadísticas',
    );
    expect(within(vista).getByTestId('bt-validacion-sharpe')).toHaveTextContent('rf = 0');
    expect(within(vista).getByTestId('bt-validacion-n-trades')).toHaveTextContent('2');
    const desglose = within(vista).getByTestId('bt-validacion-desglose');
    expect(desglose).toHaveTextContent('Préstamo de cortos');
    expect(desglose).toHaveTextContent('PnL realizado');
    // Tabla de operaciones con motivo de salida y condiciones activas.
    expect(within(vista).getAllByText('Salida normal (|z| ≤ salida)').length).toBeGreaterThan(0);
    // Avisos del análisis (SINTÉTICO, etc.) y resumen por segmento sin la prueba.
    expect(
      screen.getByText('Avisos del análisis que afectan a la lectura del backtest'),
    ).toBeVisible();
    expect(screen.getByRole('radio', { name: /Validación/ })).toBeChecked();
    expect(screen.queryByRole('radio', { name: /Prueba/ })).not.toBeInTheDocument();
    // Gráfico de z con marcadores de entrada y salida.
    await waitFor(() => expect(plotly.react).toHaveBeenCalled());
    const nombres = trazasPlotly().map((t) => t.name);
    expect(nombres).toContain('Entrada: vender el spread');
    expect(nombres).toContain('Salida');
  });

  it('formación: se puede elegir y se marca como dentro de muestra', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    labStore.setState({ backtest: COINT });
    render(<Backtest />);
    await usuario.click(screen.getByRole('radio', { name: /Formación/ }));
    const vista = screen.getByTestId('bt-formacion-vista');
    expect(vista).toHaveTextContent('dentro de muestra (ilustrativo)');
    expect(within(vista).getByText(/Formación: resultado DENTRO DE MUESTRA/)).toBeInTheDocument();
  });

  it('estrategia bloqueada: explica por qué no se simuló', () => {
    prepararPar(BLOQ);
    labStore.setState({ backtest: BLOQ });
    render(<Backtest />);
    expect(screen.getByTestId('backtest-bloqueado')).toHaveTextContent(
      'La simulación de la estrategia está bloqueada para este par',
    );
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });

  it('PERIODO_DE_PRUEBA_RESERVADO: explica el error y permite abrir el estudio', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    vi.spyOn(api, 'backtest').mockRejectedValue(
      new ApiError('PERIODO_DE_PRUEBA_RESERVADO', 'Las fechas incluyen el periodo de prueba.', {
        status: 400,
        details: {
          study_id: ESTUDIO.study.id,
          estudio: 'Estudio de ejemplo',
          test_start: '2022-08-08',
          test_end: '2023-09-29',
          rango_mostrado: ['2018-01-01', '2023-09-29'],
        },
      }),
    );
    const abrir = vi.spyOn(api, 'estudio').mockResolvedValue(ESTUDIO);
    render(<Backtest />);
    await usuario.click(screen.getByTestId('boton-backtest'));
    const explicacion = await screen.findByTestId('explicacion-reservado');
    expect(explicacion).toHaveTextContent('2022-08-08 a 2023-09-29');
    await usuario.click(within(explicacion).getByRole('button', { name: /Abrir el estudio/ }));
    expect(abrir).toHaveBeenCalledWith(ESTUDIO.study.id, expect.anything());
    expect(await screen.findByTestId('estudio-activo')).toBeInTheDocument();
  });

  it('compara pares como trabajo: cada par con su capital y en el orden de la lista', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    const sintetico = {
      a: { asset: { symbol: 'SINT-X-A', provider: 'synthetic' }, snapshot_id: 's1' },
      b: { asset: { symbol: 'SINT-X-B', provider: 'synthetic' }, snapshot_id: 's2' },
      scenario: 'independientes',
      scenario_label: 'Independientes',
    } as unknown as SyntheticOut;
    vi.spyOn(api, 'generarSintetico').mockResolvedValue(sintetico);
    const comparar = vi
      .spyOn(api, 'compararBacktests')
      .mockResolvedValue({ job_id: JOB.id, status: 'pendiente' } as never);
    vi.spyOn(api, 'trabajo').mockResolvedValue(JOB);
    render(<Backtest />);

    await usuario.click(screen.getByTestId('anadir-par-actual'));
    await usuario.click(screen.getByTestId('anadir-sintetico'));
    const lista = await screen.findByTestId('lista-comparacion');
    expect(within(lista).getAllByRole('listitem')).toHaveLength(2);
    const capital2 = screen.getByRole('textbox', { name: 'Capital inicial del par 2' });
    await usuario.clear(capital2);
    await usuario.type(capital2, '5000{Enter}');

    await usuario.click(screen.getByTestId('boton-comparar'));
    const configs = comparar.mock.calls[0]?.[0] ?? [];
    expect(configs).toHaveLength(2);
    expect(configs.map((c) => c.strategy?.initial_capital)).toEqual([10000, 5000]);
    expect(configs.every((c) => (c.include_test ?? false) === false)).toBe(true);

    const resultado = await screen.findByTestId('resultado-comparacion');
    const filas = within(resultado).getAllByRole('row').slice(1);
    expect(filas[0]).toHaveTextContent('SINT-U99E3B79F-A / SINT-U99E3B79F-B');
    expect(filas[1]).toHaveTextContent('SINT-U8AF86A20-A / SINT-U8AF86A20-B');
    expect(filas[1]).toHaveTextContent('5.000,00 USD');
    expect(filas[1]).toHaveTextContent('estrategia bloqueada');
    expect(resultado).toHaveTextContent('nunca se ordenan por PnL');
  });

  it('crear un estudio y ejecutar la prueba una sola vez, con confirmación', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    const crear = vi.spyOn(api, 'crearEstudio').mockResolvedValue(ESTUDIO);
    vi.spyOn(api, 'estudios').mockResolvedValue([resumen(ESTUDIO)]);
    const ejecutar = vi.spyOn(api, 'ejecutarPruebaEstudio').mockResolvedValue(PRUEBA);
    render(<Backtest />);

    await usuario.type(screen.getByRole('textbox', { name: /Nombre del estudio/ }), 'Mi estudio');
    await usuario.click(screen.getByTestId('boton-crear-estudio'));
    expect(crear).toHaveBeenCalledTimes(1);
    expect(crear.mock.calls[0]?.[1]).toBe('Mi estudio');
    const activo = await screen.findByTestId('estudio-activo');
    expect(within(activo).getByTestId('estado-prueba')).toHaveTextContent(
      'La prueba aún no se ha ejecutado',
    );

    // Abrir el diálogo y cancelar: no se ejecuta.
    await usuario.click(within(activo).getByTestId('boton-prueba'));
    let dialogo = screen.getByTestId('dialogo-prueba');
    expect(dialogo).toHaveTextContent('una sola vez');
    expect(dialogo).toHaveTextContent('prueba contaminada');
    await usuario.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByTestId('dialogo-prueba')).not.toBeInTheDocument();
    expect(ejecutar).not.toHaveBeenCalled();

    // Confirmar: se ejecuta una vez y se muestra el segmento de prueba.
    await usuario.click(within(activo).getByTestId('boton-prueba'));
    dialogo = screen.getByTestId('dialogo-prueba');
    await usuario.click(
      within(dialogo).getByRole('button', { name: 'Sí, ejecutar la prueba una vez' }),
    );
    expect(ejecutar).toHaveBeenCalledTimes(1);
    const resultado = await screen.findByTestId('resultado-prueba');
    expect(resultado).toHaveTextContent('Prueba no contaminada');
    expect(within(resultado).getByTestId('prueba-vista')).toBeInTheDocument();
    expect(within(resultado).getByText('Prueba')).toBeInTheDocument();
  });

  it('cambiar parámetros después de ver la prueba avisa y deja la marca de contaminación', async () => {
    const usuario = userEvent.setup();
    const vista: StudyOut = PRUEBA.study;
    const contaminado: StudyOut = {
      ...vista,
      contaminated: true,
      contamination_reason: 'Se cambió strategy.entry_z después de ver la prueba.',
      contamination_text: 'PRUEBA CONTAMINADA: la configuración cambió después de ver la prueba.',
      warning:
        'La prueba ya se había ejecutado: el estudio queda marcado como «prueba contaminada».',
    };
    labStore.setState({ estudioActivo: vista, pruebaEstudio: PRUEBA });
    labStore.getState().setEstrategia({ entry_z: 2.5 });
    const actualizar = vi.spyOn(api, 'actualizarEstudio').mockResolvedValue(contaminado);
    render(<Backtest />);

    const activo = screen.getByTestId('estudio-activo');
    expect(within(activo).getByText('entry_z')).toBeInTheDocument();
    await usuario.click(within(activo).getByTestId('boton-aplicar-cambios'));
    const dialogo = screen.getByTestId('dialogo-cambios');
    expect(dialogo).toHaveTextContent('La prueba quedará contaminada para siempre');
    await usuario.click(
      within(dialogo).getByRole('button', { name: 'Sí, cambiar y contaminar la prueba' }),
    );
    expect(actualizar).toHaveBeenCalledWith(
      vista.study.id,
      { strategy: { entry_z: 2.5 } },
      expect.anything(),
    );
    expect(await screen.findByTestId('marca-contaminada')).toHaveTextContent('PRUEBA CONTAMINADA');
    expect(screen.getByTestId('marca-contaminada')).toHaveTextContent(
      'Se cambió strategy.entry_z después de ver la prueba.',
    );
    // El resultado de la prueba (obtenido antes del cambio) también queda marcado.
    const resultado = screen.getByTestId('resultado-prueba');
    expect(within(resultado).getByTestId('resultado-contaminado')).toHaveTextContent(
      'PRUEBA CONTAMINADA',
    );
    expect(resultado).toHaveTextContent('antes de cambiar los parámetros');
    expect(resultado).not.toHaveTextContent('Prueba no contaminada');
  });

  it('PRUEBA_YA_MOSTRADA al crear un estudio: explica por qué', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    vi.spyOn(api, 'crearEstudio').mockRejectedValue(
      new ApiError('PRUEBA_YA_MOSTRADA', 'El periodo de prueba ya se mostró.', {
        status: 400,
        details: {
          study_id: 'abc',
          estudio: 'Anterior',
          test_start: '2022-08-08',
          test_end: '2023-09-29',
          rango_mostrado: ['2018-01-01', '2023-09-29'],
        },
      }),
    );
    render(<Backtest />);
    await usuario.click(screen.getByTestId('boton-crear-estudio'));
    const explicacion = await screen.findByTestId('explicacion-reservado');
    expect(explicacion).toHaveAttribute('data-codigo', 'PRUEBA_YA_MOSTRADA');
    expect(explicacion).toHaveTextContent('ya mostró como formación o validación');
  });
});
