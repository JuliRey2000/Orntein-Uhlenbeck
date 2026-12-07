import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {
  api,
  ApiError,
  type AnalysisOut,
  type RunConfig,
  type RunConfigIn,
  type SampleSplit,
  type StudyOut,
  type StudyUpdate,
  type ThresholdGridResult,
} from '@/api';
import { labStore } from '@/store';

import { AjusteUmbrales } from './AjusteUmbrales';
import cointegrado from './fixtures/rejilla-cointegrado.json';
import familia from './fixtures/rejilla-familia.json';
import independientes from './fixtures/rejilla-independientes.json';
import porDefecto from './fixtures/rejilla-por-defecto.json';
import seleccion from './fixtures/rejilla-seleccion.json';

const COINT = cointegrado as unknown as ThresholdGridResult;
const DEFECTO = porDefecto as unknown as ThresholdGridResult;
const SELECCION = seleccion as unknown as ThresholdGridResult;
const FAMILIA = familia as unknown as ThresholdGridResult;
const BLOQUEADA = independientes as unknown as ThresholdGridResult;

const PAR_COI = {
  a: { provider: 'synthetic', symbol: 'SINT-COI-A' },
  b: { provider: 'synthetic', symbol: 'SINT-COI-B' },
};

function prepararPar(
  par: {
    a: { provider: string; symbol: string };
    b: { provider: string; symbol: string };
  } = PAR_COI,
) {
  labStore.setState((s) => ({ par: { ...s.par, a: par.a, b: par.b } }));
}

/** Estudio mínimo abierto (lo que el componente y la comprobación de forma leen). */
function estudio(
  o: { testViewed?: boolean; contaminated?: boolean; par?: typeof PAR_COI } = {},
): StudyOut {
  const par = o.par ?? PAR_COI;
  return {
    data_origin: 'SINTETICO',
    synthetic: true,
    test_viewed: o.testViewed ?? false,
    contaminated: o.contaminated ?? false,
    contamination_text: '',
    study: {
      id: 'est-1',
      name: 'Estudio COI',
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
      config: {
        pair: {
          a: { ...par.a, snapshot_id: 'x' },
          b: { ...par.b, snapshot_id: 'y' },
        },
        strategy: {},
      },
    },
  } as unknown as StudyOut;
}

function mockRejilla(r: ThresholdGridResult = COINT) {
  return vi.spyOn(api, 'rejillaUmbrales').mockResolvedValue(r);
}

async function calcular(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.click(screen.getByTestId('calcular-rejilla'));
  await screen.findByTestId('resultado-rejilla');
}

function dialogo() {
  return screen.queryByTestId('dialogo-usar-umbrales');
}

beforeEach(() => {
  labStore.getState().reiniciar();
  vi.restoreAllMocks();
});

describe('B6: celdas evaluadas sin operaciones', () => {
  it('se escriben «sin op.» (no «—», que es «omitida») y la leyenda no inventa una escala', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    const sinOperaciones = structuredClone(COINT);
    sinOperaciones.cells = (sinOperaciones.cells ?? []).map((c) =>
      c.omitted_code ? c : { ...c, sharpe: null, n_trades: 0, insufficient_sample: true },
    );
    sinOperaciones.highest_index = null;
    mockRejilla(sinOperaciones);
    render(<AjusteUmbrales />);
    await calcular(usuario);
    const celda = screen.getByTestId('celda-rejilla-5');
    expect(celda).toHaveTextContent('sin op.');
    expect(celda).not.toHaveTextContent('—');
    expect(celda).toHaveAccessibleName(/sin Sharpe de validación: no operó; 0 operaciones/);
    const leyenda = screen.getByTestId('leyenda-rejilla');
    expect(leyenda).toHaveTextContent('sin op. = evaluada, pero sin operaciones en la validación');
    expect(leyenda).toHaveTextContent('— = combinación omitida');
    expect(within(leyenda).getByTestId('leyenda-sin-sharpe')).toBeInTheDocument();
    expect(leyenda).not.toHaveTextContent('Sharpe 0,50');
  });

  it('con Sharpe, la escala de color se mantiene', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    mockRejilla();
    render(<AjusteUmbrales />);
    await calcular(usuario);
    const leyenda = screen.getByTestId('leyenda-rejilla');
    expect(within(leyenda).queryByTestId('leyenda-sin-sharpe')).not.toBeInTheDocument();
    expect(leyenda).toHaveTextContent(/Sharpe -?\d/);
  });
});

describe('AjusteUmbrales: rejilla solo con la validación', () => {
  it('pide la rejilla por defecto sin la prueba y muestra el mapa accesible', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    const rejilla = mockRejilla();
    render(<AjusteUmbrales />);
    expect(screen.getByTestId('k-rejilla')).toHaveTextContent('K = 20 combinaciones');
    await calcular(usuario);

    expect(rejilla).toHaveBeenCalledTimes(1);
    const [config, valores] = rejilla.mock.calls[0] as [RunConfigIn, unknown];
    expect(config.include_test ?? false).toBe(false);
    expect(valores).toEqual({
      entry_values: [1.5, 1.75, 2, 2.25, 2.5],
      exit_values: [0, 0.25, 0.5, 0.75],
      stop_values: null,
    });

    const mapa = screen.getByTestId('mapa-rejilla');
    // Una tabla por stop, con título y encabezados de fila y columna.
    const tablas = within(mapa).getAllByRole('table');
    expect(tablas).toHaveLength(2);
    expect(tablas[0]).toHaveAccessibleName(/stop ±3 \(filas: entrada; columnas: salida\)/);
    expect(within(tablas[1]!).getAllByRole('rowheader')).toHaveLength(4);
    // Cada celda es un botón con su texto; la del mayor valor se nombra sin «óptima».
    const mayor = screen.getByTestId('celda-rejilla-5');
    expect(mayor).toHaveAccessibleName(
      /Sharpe de validación 2,11; 15 operaciones cerradas; mayor Sharpe de validación en la rejilla/,
    );
    expect(mayor).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('celda-rejilla-6')).toHaveAccessibleName(
      /muestra insuficiente \(n < 10\)/,
    );
    expect(screen.getByTestId('celda-rejilla-23')).toHaveAccessibleName(/umbrales actuales/);
    expect(screen.getByTestId('resultado-rejilla')).not.toHaveTextContent(/óptim/i);
    // Datos SINTÉTICOS etiquetados.
    expect(screen.getByTestId('resultado-rejilla')).toHaveTextContent(/SINTÉTICO/i);

    // Seleccionar otra celda con el teclado.
    screen.getByTestId('celda-rejilla-23').focus();
    await usuario.keyboard('{Enter}');
    expect(screen.getByTestId('celda-rejilla-23')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('celda-seleccionada')).toHaveTextContent(
      'entrada ±2, salida ±0,5, stop ±3,5',
    );
  });

  it('nunca aplica sin confirmación: cancelar no cambia nada; confirmar aplica y registra', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    mockRejilla();
    render(<AjusteUmbrales />);
    await calcular(usuario);

    await usuario.click(screen.getByTestId('usar-umbrales'));
    const d = dialogo();
    expect(d).toBeInTheDocument();
    // El aviso de selección múltiple (D.2) está en el diálogo.
    expect(within(d!).getByTestId('dialogo-aviso-seleccion')).toHaveTextContent(
      'Elegir el mayor de K resultados sobreajusta a la validación',
    );
    // En otro par el servidor no dice «validación optimista» (TUNING_OTHER_PAIR_NOTE): el
    // diálogo ya no lo promete (revisión de la fase 4, ronda 2).
    expect(d).not.toHaveTextContent('también si después cambias de par');
    expect(d).toHaveTextContent(
      'Cualquier backtest de este par con ellos mostrará el aviso de validación optimista',
    );
    expect(d).toHaveTextContent(
      'en otro par, el aviso dirá que se eligieron con la validación de este y que no son los de partida',
    );
    expect(labStore.getState().config.strategy.entry_z).toBeUndefined();
    expect(labStore.getState().registroUmbrales).toBeNull();

    await usuario.click(within(d!).getByRole('button', { name: 'Cancelar' }));
    expect(dialogo()).not.toBeInTheDocument();
    expect(labStore.getState().config.strategy.entry_z).toBeUndefined();
    expect(labStore.getState().registroUmbrales).toBeNull();
    expect(screen.getByTestId('anuncio-umbrales')).not.toHaveTextContent('Umbrales aplicados');

    await usuario.click(screen.getByTestId('usar-umbrales'));
    await usuario.click(within(dialogo()!).getByRole('button', { name: 'Usar estos umbrales' }));
    await waitFor(() => expect(dialogo()).not.toBeInTheDocument());
    const s = labStore.getState();
    expect(s.config.strategy).toMatchObject({ entry_z: 1, exit_z: 0.5, stop_z: 3.5 });
    expect(s.registroUmbrales).toMatchObject({
      ...COINT.tuning_record,
      chosen: { entry_z: 1, exit_z: 0.5, stop_z: 3.5 },
      applied: { entry_z: 1, exit_z: 0.5, stop_z: 3.5 },
      edited_after: false,
    });
    expect(screen.getByTestId('anuncio-umbrales')).toHaveTextContent(
      'Umbrales aplicados a la estrategia: entrada ±1, salida ±0,5, stop ±3,5',
    );
    expect(screen.getByTestId('procedencia-umbrales')).toHaveTextContent('SINT-COI-A/SINT-COI-B');
  });

  it('con un estudio ya probado, el diálogo avisa de la contaminación antes de confirmar', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    mockRejilla();
    const respuesta = estudio({ testViewed: true });
    const actualizar = vi.spyOn(api, 'actualizarEstudio').mockResolvedValue(respuesta);
    vi.spyOn(api, 'estudios').mockResolvedValue([]);
    labStore.setState({ estudioActivo: estudio({ testViewed: true }) });
    render(<AjusteUmbrales />);
    await calcular(usuario);
    await usuario.click(screen.getByTestId('usar-umbrales'));

    const d = dialogo()!;
    expect(within(d).getByTestId('aviso-contaminacion')).toHaveTextContent(
      'La prueba de este estudio ya se ejecutó: cambiar los umbrales la contamina de forma permanente',
    );
    // Por prudencia, no se marca por defecto.
    const casilla = within(d).getByTestId('aplicar-al-estudio');
    expect(casilla).not.toBeChecked();
    expect(casilla).toHaveAccessibleName(/Aplicar también al estudio abierto «Estudio COI»/);

    await usuario.click(casilla);
    await usuario.click(within(d).getByRole('button', { name: 'Usar estos umbrales' }));
    await waitFor(() => expect(actualizar).toHaveBeenCalledTimes(1));
    const [id, cambios] = actualizar.mock.calls[0] as [string, StudyUpdate];
    expect(id).toBe('est-1');
    expect(cambios.strategy).toEqual({ entry_z: 1, exit_z: 0.5, stop_z: 3.5 });
    expect(cambios.threshold_tuning).toMatchObject({
      pair_key: 'synthetic:SINT-COI-A|synthetic:SINT-COI-B',
      chosen: { entry_z: 1, exit_z: 0.5, stop_z: 3.5 },
      edited_after: false,
    });
    await waitFor(() =>
      expect(screen.getByTestId('anuncio-umbrales')).toHaveTextContent(
        'También se guardaron en el estudio «Estudio COI»',
      ),
    );
  });

  it('con un estudio sin probar no hay aviso de contaminación y se aplica también al estudio', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    mockRejilla();
    const actualizar = vi.spyOn(api, 'actualizarEstudio').mockResolvedValue(estudio());
    vi.spyOn(api, 'estudios').mockResolvedValue([]);
    labStore.setState({ estudioActivo: estudio() });
    render(<AjusteUmbrales />);
    await calcular(usuario);
    await usuario.click(screen.getByTestId('usar-umbrales'));
    const d = dialogo()!;
    expect(within(d).queryByTestId('aviso-contaminacion')).not.toBeInTheDocument();
    expect(within(d).getByTestId('aplicar-al-estudio')).toBeChecked();
    await usuario.click(within(d).getByRole('button', { name: 'Usar estos umbrales' }));
    await waitFor(() => expect(actualizar).toHaveBeenCalledTimes(1));
  });

  it('un estudio abierto de otro par no se ofrece ni se cambia', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    mockRejilla();
    const actualizar = vi.spyOn(api, 'actualizarEstudio');
    labStore.setState({
      estudioActivo: estudio({
        testViewed: true,
        par: {
          a: { provider: 'synthetic', symbol: 'SINT-IND-A' },
          b: { provider: 'synthetic', symbol: 'SINT-IND-B' },
        },
      }),
    });
    render(<AjusteUmbrales />);
    await calcular(usuario);
    await usuario.click(screen.getByTestId('usar-umbrales'));
    expect(screen.queryByTestId('aplicar-al-estudio')).not.toBeInTheDocument();
    await usuario.click(within(dialogo()!).getByRole('button', { name: 'Usar estos umbrales' }));
    expect(actualizar).not.toHaveBeenCalled();
  });

  it('con selection_record, el aviso del ranking aparece junto al de K', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    mockRejilla(SELECCION);
    render(<AjusteUmbrales />);
    await calcular(usuario);
    const bloque = screen.getByTestId('aviso-seleccion-multiple');
    expect(bloque).toHaveTextContent('Elegir el mayor de K resultados sobreajusta a la validación');
    expect(bloque).toHaveTextContent('En esta rejilla: K = 24 combinaciones evaluadas');
    expect(within(bloque).getByTestId('aviso-seleccion-ranking')).toHaveTextContent(
      'Además, esta validación ya se usó para elegir el par en un ranking de 91 pares',
    );
    // El diálogo también los muestra juntos.
    await usuario.click(screen.getByTestId('usar-umbrales'));
    expect(within(dialogo()!).getByTestId('dialogo-aviso-seleccion')).toHaveTextContent(
      'ranking de 91 pares',
    );
  });

  it('con solo fdr_family no hay aviso de selección del ranking (solo la nota de familia)', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    mockRejilla(FAMILIA);
    render(<AjusteUmbrales />);
    await calcular(usuario);
    const bloque = screen.getByTestId('aviso-seleccion-multiple');
    expect(bloque).toHaveTextContent('En esta rejilla: K = 24');
    expect(screen.queryByTestId('aviso-seleccion-ranking')).not.toBeInTheDocument();
    expect(screen.getByTestId('resultado-rejilla')).not.toHaveTextContent(
      'ya se usó para elegir el par',
    );
    expect(screen.getByTestId('resultado-rejilla')).toHaveTextContent(
      'familia del universo (m = 6)',
    );
  });

  it('sin celdas con 10 operaciones no señala ninguna y lo explica', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    mockRejilla(DEFECTO);
    render(<AjusteUmbrales />);
    await calcular(usuario);
    expect(screen.getByTestId('resultado-rejilla')).toHaveTextContent(
      'Ninguna celda llega a 10 operaciones cerradas',
    );
    const mapa = screen.getByTestId('mapa-rejilla');
    expect(within(mapa).queryAllByRole('button', { name: /mayor Sharpe/ })).toHaveLength(0);
    // Seleccionada por defecto: la de los umbrales actuales, con su aviso de muestra insuficiente.
    expect(screen.getByTestId('celda-rejilla-10')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('celda-seleccionada')).toHaveTextContent('n < 10');
  });

  it('estrategia bloqueada: causas y sin mapa ni botón de usar', async () => {
    const usuario = userEvent.setup();
    prepararPar({
      a: { provider: 'synthetic', symbol: 'SINT-IND-A' },
      b: { provider: 'synthetic', symbol: 'SINT-IND-B' },
    });
    mockRejilla(BLOQUEADA);
    render(<AjusteUmbrales />);
    await calcular(usuario);
    const bloqueo = screen.getByTestId('rejilla-bloqueada');
    expect(bloqueo).toHaveTextContent('Estrategia bloqueada');
    expect(bloqueo).toHaveTextContent(BLOQUEADA.blocking_causes![0]!.message);
    expect(screen.queryByTestId('mapa-rejilla')).not.toBeInTheDocument();
    expect(screen.queryByTestId('usar-umbrales')).not.toBeInTheDocument();
    expect(screen.getByTestId('anuncio-umbrales')).toHaveTextContent(
      'La estrategia está bloqueada',
    );
  });

  it('si la configuración cambia después de calcular, no deja usar la rejilla', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    mockRejilla();
    render(<AjusteUmbrales />);
    await calcular(usuario);
    expect(screen.getByTestId('usar-umbrales')).toBeEnabled();
    act(() => labStore.getState().setCostes({ commission_bps: 9 }));
    expect(screen.getByText('Rejilla desactualizada')).toBeInTheDocument();
    expect(screen.getByTestId('usar-umbrales')).toBeDisabled();
    // Cambiar solo los umbrales no la invalida (son lo que la rejilla prueba).
    act(() => {
      labStore.getState().setCostes({ commission_bps: undefined });
      labStore.getState().setEstrategia({ entry_z: 2.5 });
    });
    expect(screen.getByTestId('usar-umbrales')).toBeEnabled();
    expect(screen.queryByText('Rejilla desactualizada')).not.toBeInTheDocument();
  });

  it('con β recalibrado avisa ANTES de enviar si pasa de 1.000 recalibraciones y propone «cada»', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    // Flujo real: el alumno analiza el par y DESPUÉS activa la recalibración. Cambiar la
    // estrategia borra `configFijada` pero conserva el análisis (desactualizado): el aviso usa la
    // validación del análisis.
    labStore.setState({
      analisis: { config: { frozen_split: { n_validation: 1500 } } } as unknown as AnalysisOut,
      configFijada: { frozen_split: { n_validation: 1500 } } as unknown as RunConfig,
    });
    labStore.getState().setEstrategia({ beta_recalibration: { window: 252, every: 1 } });
    expect(labStore.getState().configFijada).toBeNull();
    const rejilla = mockRejilla();
    render(<AjusteUmbrales />);
    const aviso = screen.getByTestId('aviso-recalibracion-rejilla');
    expect(aviso).toHaveTextContent(
      'Con β recalibrado cada 1 observación, la rejilla volvería a estimar β unas 1.500 veces en la validación (1.500 observaciones), y como es un cálculo síncrono admite como mucho 1.000: el servidor la rechazará. Recalibra cada 2 observaciones o más',
    );
    expect(rejilla).not.toHaveBeenCalled();
    await usuario.click(screen.getByTestId('usar-every-minimo'));
    expect(labStore.getState().config.strategy.beta_recalibration).toEqual({
      window: 252,
      every: 2,
    });
    // Con every = 2 cabe (750 recalibraciones): sin aviso, aunque se conoce la validación.
    expect(labStore.getState().analisis).not.toBeNull();
    expect(screen.queryByTestId('aviso-recalibracion-rejilla')).not.toBeInTheDocument();
    // Con la división congelada del ranking manda esa validación.
    act(() => {
      labStore.setState({ divisionCongelada: { n_validation: 2500 } as unknown as SampleSplit });
    });
    expect(screen.getByTestId('aviso-recalibracion-rejilla')).toHaveTextContent(
      'unas 1.250 veces en la validación (2.500 observaciones)',
    );
  });

  it('si el servidor rechaza la rejilla por la cota, propone su «every» mínimo', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    labStore.getState().setEstrategia({ beta_recalibration: { window: 252, every: 1 } });
    vi.spyOn(api, 'rejillaUmbrales').mockRejectedValue(
      new ApiError(
        'CONFIGURACION_ESTRATEGIA_INVALIDA',
        'La rejilla con recalibración de β volvería a estimar β 1.200 veces en la validación…',
        { status: 400, details: { every_minimo: 3, recalibraciones: 1200, maximo: 1000 } },
      ),
    );
    render(<AjusteUmbrales />);
    // Sin la validación del análisis no hay aviso previo; manda la respuesta del servidor.
    expect(screen.queryByTestId('aviso-recalibracion-rejilla')).not.toBeInTheDocument();
    await usuario.click(screen.getByTestId('calcular-rejilla'));
    const proponer = await screen.findByTestId('usar-every-minimo');
    expect(proponer).toHaveTextContent('Recalibrar cada 3 observaciones');
    await usuario.click(proponer);
    expect(labStore.getState().config.strategy.beta_recalibration).toEqual({
      window: 252,
      every: 3,
    });
    expect(screen.queryByTestId('usar-every-minimo')).not.toBeInTheDocument();
  });

  it('valida los valores antes de pedir la rejilla', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    const rejilla = mockRejilla();
    render(<AjusteUmbrales />);
    const entradas = screen.getByRole('textbox', { name: /Entradas/ });
    await usuario.clear(entradas);
    await usuario.type(entradas, '1,5; 1,5');
    expect(screen.getByText(/Entrada: hay valores repetidos/)).toBeInTheDocument();
    expect(screen.getByTestId('calcular-rejilla')).toBeDisabled();
    await usuario.clear(entradas);
    await usuario.type(entradas, '1; 2');
    const stops = screen.getByRole('textbox', { name: /Stops/ });
    await usuario.type(stops, '3; 4');
    expect(screen.getByTestId('k-rejilla')).toHaveTextContent('K = 16 combinaciones');
    await usuario.click(screen.getByTestId('calcular-rejilla'));
    expect(rejilla.mock.calls[0]?.[1]).toEqual({
      entry_values: [1, 2],
      exit_values: [0, 0.25, 0.5, 0.75],
      stop_values: [3, 4],
    });
  });
});

describe('AjusteUmbrales: procedencia y restauración (H33)', () => {
  function aplicarCelda5() {
    labStore.getState().aplicarRejilla(COINT.tuning_record!, COINT.cells![5]!);
  }

  it('la procedencia muestra el par en el que se ajustaron y «editados a mano» si procede', () => {
    prepararPar();
    aplicarCelda5();
    render(<AjusteUmbrales />);
    const p = screen.getByTestId('procedencia-umbrales');
    expect(p).toHaveTextContent('Se ajustaron con la validación de SINT-COI-A/SINT-COI-B (K = 24');
    expect(p).toHaveTextContent('entrada ±1, salida ±0,5, stop ±3,5');
    expect(screen.queryByTestId('umbrales-editados-a-mano')).not.toBeInTheDocument();
    expect(p).not.toHaveTextContent('No es el par actual');

    act(() => labStore.getState().setEstrategia({ entry_z: 1.25 }));
    expect(labStore.getState().registroUmbrales?.edited_after).toBe(true);
    expect(screen.getByTestId('umbrales-editados-a-mano')).toHaveTextContent('Editados a mano');
  });

  it('cambiar de par conserva la procedencia y dice que es de otro par', () => {
    prepararPar();
    aplicarCelda5();
    prepararPar({
      a: { provider: 'synthetic', symbol: 'SINT-IND-A' },
      b: { provider: 'synthetic', symbol: 'SINT-IND-B' },
    });
    render(<AjusteUmbrales />);
    const p = screen.getByTestId('procedencia-umbrales');
    expect(p).toHaveTextContent('SINT-COI-A/SINT-COI-B');
    expect(p).toHaveTextContent('No es el par actual');
  });

  it('«Restaurar los umbrales por defecto» borra la procedencia y lo anuncia', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    aplicarCelda5();
    render(<AjusteUmbrales />);
    const anuncio = screen.getByTestId('anuncio-umbrales');
    expect(anuncio).toHaveAttribute('aria-live', 'polite');
    expect(anuncio).toHaveAttribute('role', 'status');
    expect(anuncio).toBeEmptyDOMElement();

    await usuario.click(screen.getByTestId('restaurar-umbrales'));
    const s = labStore.getState();
    expect(s.registroUmbrales).toBeNull();
    expect(s.config.strategy.entry_z).toBeUndefined();
    expect(s.config.strategy.exit_z).toBeUndefined();
    expect(s.config.strategy.stop_z).toBeUndefined();
    expect(anuncio).toHaveTextContent(
      'Umbrales restaurados a los valores por defecto (entrada ±2, salida ±0,5, stop ±3,5). Se borró la procedencia de la rejilla.',
    );
    expect(screen.getByTestId('procedencia-umbrales')).toHaveTextContent(
      'Los umbrales actuales no salen de la rejilla',
    );

    // Sin nada que restaurar, también lo dice.
    await usuario.click(screen.getByTestId('restaurar-umbrales'));
    expect(anuncio).toHaveTextContent('ya eran los valores por defecto');
  });
});
