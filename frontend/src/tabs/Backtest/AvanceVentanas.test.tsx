import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Annotation, Layout } from 'plotly.js-dist-min';

import {
  type AnalysisOut,
  api,
  ApiError,
  type JobOut,
  type RunConfigIn,
  type WalkForwardResult,
} from '@/api';
import type * as ModuloPlotly from '@/lib/plotly';
import { labStore } from '@/store';

import { AvanceVentanas } from './AvanceVentanas';
import avance from './fixtures/avance-cointegrado.json';
import Backtest from './index';
import {
  EXPLICACION_ERRORES_AVANCE,
  NOTA_RANGO_AVANCE,
  NOTA_RANGO_AVANCE_SIN_PRUEBA,
  TITULO_AVANCE,
} from './textos';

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

/** Trabajo real de la API (SINTÉTICO, cointegrado, λ = 0,03, semilla 7, con selection_record). */
const JOB = avance as unknown as JobOut;
const R = JOB.result as WalkForwardResult;
const SIM_A = R.symbol_a;
const SIM_B = R.symbol_b;

function prepararPar() {
  labStore.setState((s) => ({
    par: {
      ...s.par,
      a: { provider: 'synthetic', symbol: SIM_A },
      b: { provider: 'synthetic', symbol: SIM_B },
    },
  }));
}

function trabajoConError(code: string, message: string, details: Record<string, unknown> = {}) {
  return {
    ...JOB,
    status: 'error',
    progress: 0.2,
    message: 'El trabajo terminó con un error.',
    result: null,
    error: { code, message, details },
  } as unknown as JobOut;
}

function simularAvance(trabajo: JobOut = JOB) {
  const crear = vi
    .spyOn(api, 'avanceVentanas')
    .mockResolvedValue({ job_id: trabajo.id, status: 'pendiente' } as never);
  vi.spyOn(api, 'trabajo').mockResolvedValue(trabajo);
  return crear;
}

/** Anotaciones de los gráficos que recibió Plotly (simulado). */
function anotacionesPlotly(): Partial<Annotation>[] {
  return plotly.react.mock.calls.flatMap(
    (c) => (c as unknown as [HTMLElement, unknown, Partial<Layout>])[2]?.annotations ?? [],
  );
}

beforeEach(() => {
  labStore.getState().reiniciar();
  plotly.react.mockClear();
  vi.restoreAllMocks();
  vi.spyOn(api, 'estudios').mockResolvedValue([]);
  Object.assign(URL, {
    createObjectURL: vi.fn(() => 'blob:prueba'),
    revokeObjectURL: vi.fn(),
  });
});

describe('Avance por ventanas (walk-forward)', () => {
  it('se titula «Avance por ventanas (walk-forward)» en la pestaña 6, con su entrada del índice', () => {
    prepararPar();
    render(<Backtest />);
    expect(
      screen.getByRole('heading', { level: 3, name: 'Avance por ventanas (walk-forward)' }),
    ).toBeInTheDocument();
    expect(TITULO_AVANCE).toBe('Avance por ventanas (walk-forward)');
    expect(
      screen.getByRole('button', { name: '5. Avance por ventanas (walk-forward)' }),
    ).toBeInTheDocument();
    expect(document.getElementById('bt-avance-ventanas')).toContainElement(
      screen.getByTestId('avance-ventanas'),
    );
    expect(screen.getByTestId('lanzar-avance')).toBeEnabled();
  });

  it('sin par: lo explica y no ofrece el cálculo', () => {
    render(<AvanceVentanas />);
    expect(screen.getByTestId('avance-sin-par')).toHaveTextContent('Primero elige un par');
    expect(screen.queryByTestId('lanzar-avance')).not.toBeInTheDocument();
  });

  it('E = 504, V = 126 y el paso de 126 son fijos: sin campos editables y con el porqué', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    const crear = simularAvance();
    render(<AvanceVentanas />);
    const fijos = screen.getByTestId('avance-tamanos-fijos');
    expect(fijos).toHaveTextContent(/Ventana de estimación \(E\).*504observaciones/);
    expect(fijos).toHaveTextContent(/Tramo de evaluación \(V\).*126observaciones/);
    expect(fijos).toHaveTextContent('Paso entre ventanas126observaciones');
    for (const rol of ['textbox', 'spinbutton', 'checkbox', 'combobox', 'slider'] as const) {
      expect(within(fijos).queryAllByRole(rol)).toHaveLength(0);
    }
    expect(fijos.querySelectorAll('input, select, textarea')).toHaveLength(0);
    expect(screen.getByTestId('avance-por-que-fijos')).toHaveTextContent(
      'no se pueden editar. Si se pudieran cambiar, se podrían probar tamaños de ventana sobre los mismos datos',
    );
    expect(screen.getByTestId('avance-por-que-fijos')).toHaveTextContent(
      'otra forma de optimizar con la validación',
    );

    // La petición no lleva E ni V (los fija el servidor) y nunca incluye la prueba.
    await usuario.click(screen.getByTestId('lanzar-avance'));
    await screen.findByTestId('resultado-avance');
    const config = crear.mock.calls[0]?.[0] as RunConfigIn;
    expect(config.include_test ?? false).toBe(false);
    expect(JSON.stringify(config)).not.toMatch(/estimation_obs|evaluation_obs|"step"/);
  });

  it('muestra el texto de potencia con 504 observaciones (B.5), el rango y la reutilización', () => {
    prepararPar();
    render(<AvanceVentanas />);
    const notas = screen.getByTestId('avance-notas-obligatorias');
    expect(screen.getByTestId('avance-potencia')).toHaveTextContent(
      'Cada ventana estima con 504 observaciones, frente a las de la formación completa: la prueba de Engle–Granger (y la regla de validez del OU, 0 < b < 1 y la ADF rechaza, que usa esa misma prueba) tiene menos potencia. Más ventanas de un par cointegrado de verdad saldrán «sin operar», y esto no prueba que la relación se haya roto.',
    );
    expect(notas).toHaveTextContent(
      'Las ventanas recorren solo formación y validación; el periodo de prueba sigue reservado.',
    );
    expect(notas).toHaveTextContent(
      'Si elegiste este par (o sus umbrales) mirando estos mismos datos, el avance no lo corrige',
    );
    // Intuición → fórmula → ejemplo numérico (F.4).
    expect(screen.getByTestId('avance-ejemplo')).toHaveTextContent(
      'n = 1.200 observaciones de formación + validación',
    );
    expect(screen.getByTestId('avance-ejemplo')).toHaveTextContent('r = 696 − 5·126 = 66');
    expect(screen.getByTestId('avance-ejemplo')).toHaveTextContent('con n = 2.320, 14 ventanas');
  });

  it('con la división del último análisis prevé las ventanas; sin prueba reservada lo dice', () => {
    prepararPar();
    const conSplit = (n_test: number) =>
      ({
        analysis: { split: { n_train: 720, n_validation: 240, n_test } },
      }) as unknown as AnalysisOut;
    labStore.setState({ analisis: conSplit(0) });
    const { unmount } = render(<AvanceVentanas />);
    expect(screen.getByTestId('avance-prevision')).toHaveTextContent(
      'n = 960 observaciones de formación + validación → 3 ventanas; las 78 más antiguas no se usan.',
    );
    expect(screen.getByTestId('avance-potencia')).toHaveTextContent(
      'frente a 720 de la formación completa',
    );
    const notas = screen.getByTestId('avance-notas-obligatorias');
    expect(notas).toHaveTextContent(NOTA_RANGO_AVANCE_SIN_PRUEBA);
    expect(notas).not.toHaveTextContent(NOTA_RANGO_AVANCE);
    unmount();

    labStore.setState({ analisis: conSplit(240) });
    render(<AvanceVentanas />);
    expect(screen.getByTestId('avance-notas-obligatorias')).toHaveTextContent(NOTA_RANGO_AVANCE);
  });

  it('una ventana sin operar muestra su causa y no muestra vida media', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    simularAvance();
    render(<AvanceVentanas />);
    await usuario.click(screen.getByTestId('lanzar-avance'));
    const resultado = await screen.findByTestId('resultado-avance');

    const w1 = R.windows[0];
    expect(w1?.traded).toBe(false);
    expect(w1?.half_life).toBeNull();
    const sinOperar = within(resultado).getByTestId('ventana-sin-operar-1');
    expect(sinOperar).toHaveTextContent(
      'El spread no se comporta como un OU (sin reversión demostrable)',
    );
    expect(sinOperar).toHaveTextContent('la prueba de Dickey–Fuller aumentada (ADF) no rechaza');
    expect(sinOperar).toHaveTextContent('Su tramo aporta 126 días con PnL 0');
    expect(within(resultado).getByTestId('opero-1')).toHaveTextContent(
      'Sin operar: El spread no se comporta como un OU',
    );
    // Sin vida media ni parámetros del OU en la ventana sin operar (§17).
    expect(within(resultado).getByTestId('vida-media-1')).toHaveTextContent('— (OU no válido)');
    expect(within(resultado).getByTestId('vida-media-1')).not.toHaveTextContent(/\d/);
    const detalle1 = within(resultado).getByTestId('detalle-ventana-1');
    expect(detalle1).toHaveTextContent('No válido: sin λ, μ, σ_eq, vida media ni bandas.');
    expect(within(detalle1).queryByText('Vida media')).not.toBeInTheDocument();
    expect(within(detalle1).queryByText('σ_eq')).not.toBeInTheDocument();
    // Las ventanas que operaron sí tienen su vida media.
    expect(within(resultado).getByTestId('vida-media-2')).toHaveTextContent(
      '13,8 días de negociación',
    );
    expect(within(resultado).getByTestId('opero-2')).toHaveTextContent('Sí');
    expect(within(resultado).queryByTestId('ventana-sin-operar-2')).not.toBeInTheDocument();
    expect(within(resultado).getByTestId('resumen-avance')).toHaveTextContent(
      '3 ventanas · 2 operaron · 1 sin operar',
    );
  });

  it('B8: con una ventana que operó, «1 operó» (no «1 operaron»)', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    const uno = structuredClone(JOB);
    const r = uno.result as WalkForwardResult;
    r.aggregate.n_windows_traded = 1;
    r.aggregate.n_windows_not_traded = 2;
    simularAvance(uno);
    render(<AvanceVentanas />);
    await usuario.click(screen.getByTestId('lanzar-avance'));
    const resultado = await screen.findByTestId('resultado-avance');
    expect(within(resultado).getByTestId('resumen-avance')).toHaveTextContent(
      '3 ventanas · 1 operó · 2 sin operar',
    );
  });

  it('la palabra «prueba» no aparece en las etiquetas de las ventanas ni de los tramos', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    simularAvance();
    render(<AvanceVentanas />);
    await usuario.click(screen.getByTestId('lanzar-avance'));
    const resultado = await screen.findByTestId('resultado-avance');
    for (const w of R.windows) {
      const estimacion = within(resultado).getByTestId(`etiqueta-estimacion-${w.k}`);
      const tramo = within(resultado).getByTestId(`etiqueta-tramo-${w.k}`);
      expect(estimacion).toHaveTextContent(`Ventana de estimación ${w.k}`);
      expect(tramo).toHaveTextContent(`Tramo de evaluación ${w.k}`);
      expect(estimacion.textContent).not.toMatch(/prueba/i);
      expect(tramo.textContent).not.toMatch(/prueba/i);
    }
    const tabla = within(resultado).getByTestId('tabla-ventanas');
    for (const th of within(tabla).getAllByRole('columnheader')) {
      expect(th.textContent).not.toMatch(/prueba/i);
    }
    // Rótulos de los tramos en los gráficos: T1…Tk (y su texto al pasar el cursor).
    await waitFor(() => expect(plotly.react).toHaveBeenCalled());
    const rotulos = anotacionesPlotly().filter((a) => a.name === 'etiqueta-periodo');
    expect(rotulos.map((a) => a.text)).toEqual(expect.arrayContaining(['T1', 'T2', 'T3']));
    for (const a of rotulos) {
      expect(String(a.text)).not.toMatch(/prueba/i);
      expect(String(a.hovertext)).not.toMatch(/prueba/i);
    }
  });

  it('columnas dependiente e independiente por ventana: la dirección puede cambiar', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    simularAvance();
    render(<AvanceVentanas />);
    await usuario.click(screen.getByTestId('lanzar-avance'));
    const resultado = await screen.findByTestId('resultado-avance');
    const tabla = within(resultado).getByTestId('tabla-ventanas');
    const encabezados = within(tabla)
      .getAllByRole('columnheader')
      .map((th) => th.textContent ?? '');
    expect(encabezados.some((t) => t.startsWith('Dependiente (y)'))).toBe(true);
    expect(encabezados.some((t) => t.startsWith('Independiente (x)'))).toBe(true);

    // Ventana 1: B sobre A; ventanas 2 y 3: A sobre B (la 2 marca el cambio).
    expect(within(tabla).getByTestId('dependiente-1')).toHaveTextContent(SIM_B);
    expect(within(tabla).getByTestId('independiente-1')).toHaveTextContent(SIM_A);
    expect(within(tabla).getByTestId('dependiente-2')).toHaveTextContent(`${SIM_A}cambia`);
    expect(within(tabla).getByTestId('independiente-2')).toHaveTextContent(SIM_B);
    expect(within(tabla).getByTestId('dependiente-3')).not.toHaveTextContent('cambia');
    expect(within(tabla).getByTestId('cambios-direccion')).toHaveTextContent(
      'La dirección cambió en 1 ventana',
    );

    // Las operaciones del agregado también nombran el dependiente y el independiente.
    const operaciones = within(resultado).getByRole('table', {
      name: 'Operaciones del avance por ventanas',
    });
    const cab = within(operaciones)
      .getAllByRole('columnheader')
      .map((th) => th.textContent ?? '');
    expect(cab).toEqual(
      expect.arrayContaining(['Ventana', 'Dependiente (y)', 'Independiente (x)']),
    );
    expect(within(operaciones).getAllByRole('row')).toHaveLength(1 + R.aggregate.trades!.length);
  });

  it('muestra el agregado (H30) con «% con resultado positivo» y el aviso de muestra insuficiente', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    simularAvance();
    render(<AvanceVentanas />);
    await usuario.click(screen.getByTestId('lanzar-avance'));
    const metricas = await screen.findByTestId('metricas-agregado');
    expect(metricas).toHaveTextContent(/PnL neto.*\+724,00/);
    expect(metricas).toHaveTextContent(/% con resultado positivo.*66,7 %/);
    expect(metricas).not.toHaveTextContent(/ganadora/i);
    expect(within(metricas).getByTestId('avance-sharpe')).toHaveTextContent('1,13');
    expect(within(metricas).getByTestId('avance-muestra-insuficiente')).toHaveTextContent(
      '6 operaciones cerradas en total',
    );
    expect(metricas).toHaveTextContent('sin capitalizar');
  });

  it('con selection_record, avisa de la selección antes y después de calcular', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    labStore.setState({
      registroSeleccion: { ranking_hash: 'a'.repeat(64), n_pairs: 91, rank: 2 },
    });
    const crear = simularAvance();
    render(<AvanceVentanas />);
    expect(screen.getByTestId('aviso-seleccion-avance')).toHaveTextContent(
      'La validación de este par ya se usó para elegirlo en un ranking de 91 pares',
    );
    expect(screen.getByTestId('aviso-seleccion-avance')).toHaveTextContent('Puesto 2 de 91');
    await usuario.click(screen.getByTestId('lanzar-avance'));
    const config = crear.mock.calls[0]?.[0] as RunConfigIn;
    expect(config.selection_record?.n_pairs).toBe(91);
    expect(await screen.findByTestId('aviso-seleccion-resultado-avance')).toHaveTextContent(
      'ranking de 91 pares (puntaje con Sharpe de validación): es optimista',
    );
  });

  it('con β recalibrado el avance no está disponible y se explica por qué', () => {
    prepararPar();
    labStore.getState().setEstrategia({ beta_recalibration: { window: 252, every: 21 } });
    render(<AvanceVentanas />);
    expect(screen.getByTestId('avance-no-disponible-recalibracion')).toHaveTextContent(
      'El avance ya re-estima α y β en cada ventana',
    );
    expect(screen.getByTestId('avance-no-disponible-recalibracion')).toHaveTextContent(
      'RECALIBRACION_NO_DISPONIBLE_EN_AVANCE',
    );
    expect(screen.getByTestId('lanzar-avance')).toBeDisabled();
  });

  it('con un mínimo de formación mayor que 504 lo explica y no lo lanza', () => {
    prepararPar();
    labStore.getState().setAnalisis({ min_train_obs: 600 });
    render(<AvanceVentanas />);
    expect(screen.getByTestId('avance-analisis-incompatible')).toHaveTextContent(
      'Mínimo de formación: 600',
    );
    expect(screen.getByTestId('lanzar-avance')).toBeDisabled();
  });

  it.each([
    [
      'VENTANAS_INSUFICIENTES',
      'No hay datos suficientes para el avance por ventanas: hay 629 observaciones en formación + validación; el avance necesita al menos 504 + 126 = 630.',
      {},
    ],
    [
      'DIVISION_INCOHERENTE',
      'La división congelada (frozen_split) no es coherente con los datos: la validación declara 240 observaciones, pero los datos tienen 239 fechas comunes en ese tramo.',
      {},
    ],
    [
      'PERIODO_DE_PRUEBA_RESERVADO',
      'Estas fechas están reservadas como periodo de prueba del estudio «Mi estudio».',
      {
        study_id: 'est-1',
        estudio: 'Mi estudio',
        test_start: '2021-01-04',
        test_end: '2021-09-03',
      },
    ],
  ])(
    'el error del trabajo %s se muestra con su texto y su explicación',
    async (code, mensaje, detalles) => {
      const usuario = userEvent.setup();
      prepararPar();
      simularAvance(trabajoConError(code, mensaje, detalles));
      render(<AvanceVentanas />);
      await usuario.click(screen.getByTestId('lanzar-avance'));
      const error = await screen.findByTestId('mensaje-error');
      expect(error).toHaveAttribute('data-codigo', code);
      expect(error).toHaveTextContent(mensaje);
      expect(screen.getByTestId('explicacion-error-avance')).toHaveTextContent(
        EXPLICACION_ERRORES_AVANCE[code]!,
      );
      expect(screen.queryByTestId('resultado-avance')).not.toBeInTheDocument();
    },
  );

  it('un 400 síncrono (RECALIBRACION_NO_DISPONIBLE_EN_AVANCE) se muestra con su texto', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    vi.spyOn(api, 'avanceVentanas').mockRejectedValue(
      new ApiError(
        'RECALIBRACION_NO_DISPONIBLE_EN_AVANCE',
        'El avance por ventanas ya re-estima α y β en cada ventana; desactiva la recalibración de β para usarlo.',
      ),
    );
    render(<AvanceVentanas />);
    await usuario.click(screen.getByTestId('lanzar-avance'));
    const error = await screen.findByTestId('mensaje-error');
    expect(error).toHaveAttribute('data-codigo', 'RECALIBRACION_NO_DISPONIBLE_EN_AVANCE');
    expect(error).toHaveTextContent('desactiva la recalibración de β para usarlo');
  });

  it('se puede cancelar mientras calcula: no muestra resultados parciales y recibe el foco', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    vi.spyOn(api, 'avanceVentanas').mockResolvedValue({
      job_id: JOB.id,
      status: 'pendiente',
    } as never);
    vi.spyOn(api, 'trabajo').mockResolvedValue({
      ...JOB,
      status: 'en_curso',
      progress: 0.4,
      message: 'Ventana 2 de 3: estimación 2018-10-12…2020-09-16',
      result: null,
    } as unknown as JobOut);
    const cancelarApi = vi.spyOn(api, 'cancelarTrabajo').mockResolvedValue(undefined as never);
    render(<AvanceVentanas />);
    await usuario.click(screen.getByTestId('lanzar-avance'));
    expect(await screen.findByTestId('progreso-avance')).toHaveTextContent(
      'Ventana 2 de 3: estimación',
    );
    await usuario.click(screen.getByTestId('cancelar-avance'));
    const cancelado = await screen.findByTestId('avance-cancelado');
    expect(cancelado).toHaveTextContent('no se muestra ningún resultado parcial');
    await waitFor(() => expect(cancelado).toHaveFocus());
    expect(cancelarApi).toHaveBeenCalledWith(JOB.id);
    expect(screen.queryByTestId('resultado-avance')).not.toBeInTheDocument();
  });

  it('exporta el ZIP con la misma configuración y avisa de que recalcula', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    const crear = simularAvance();
    let resolver: (v: { blob: Blob; nombre: string; tipo: string }) => void = () => undefined;
    const exportar = vi.spyOn(api, 'exportarAvance').mockImplementation(
      () =>
        new Promise((r) => {
          resolver = r;
        }),
    );
    render(<AvanceVentanas />);
    await usuario.click(screen.getByTestId('lanzar-avance'));
    const titulo = await screen.findByRole('heading', { name: /Resultado del avance/ });
    await waitFor(() => expect(titulo).toHaveFocus());
    await usuario.click(screen.getByTestId('exportar-avance'));
    expect(await screen.findByText(/Recalculando el avance en el servidor/)).toBeInTheDocument();
    expect(exportar.mock.calls[0]?.[0]).toEqual(crear.mock.calls[0]?.[0]);
    resolver({
      blob: new Blob(['zip']),
      nombre: 'SINTETICO_avance.zip',
      tipo: 'application/zip',
    });
    expect(await screen.findByTestId('descarga-avance')).toHaveTextContent('SINTETICO_avance.zip');
  });

  it('no usa lenguaje promocional', async () => {
    const usuario = userEvent.setup();
    prepararPar();
    simularAvance();
    render(<AvanceVentanas />);
    await usuario.click(screen.getByTestId('lanzar-avance'));
    await screen.findByTestId('resultado-avance');
    expect(screen.getByTestId('avance-ventanas').textContent).not.toMatch(
      /óptim|ganador|rentable|garantizad|mejor par|recomendad|\bfunciona\b|oportunidad|valor justo de/i,
    );
  });
});
