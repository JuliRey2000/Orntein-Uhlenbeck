import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ApiError, api } from '@/api';
import type {
  AnalysisOut,
  CorrelationRequest,
  SeriesMetaOut,
  SyntheticOut,
  SyntheticRequest,
} from '@/api/schema';
import type * as ModuloPlotly from '@/lib/plotly';
import { labStore } from '@/store';

import { analisisPrueba, correlacionPrueba, metaPrueba } from './fixtures';
import Correlaciones from './index';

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

function fijarPar(a: SeriesMetaOut, b: SeriesMetaOut) {
  const ref = (m: SeriesMetaOut) => ({
    provider: m.asset.provider,
    symbol: m.asset.symbol,
    snapshot_id: m.snapshot_id,
    start: m.requested_start,
    end: m.requested_end,
  });
  labStore.setState((s) => ({
    par: { ...s.par, a: ref(a), b: ref(b) },
    series: { ...s.series, a, b },
  }));
}

function sinteticoPrueba(escenario: SyntheticRequest['scenario']): SyntheticOut {
  const sufijo = escenario === 'correlado_no_cointegrado' ? 'X' : 'Y';
  return {
    synthetic: true,
    label: 'SINTÉTICO',
    scenario: escenario,
    scenario_label: escenario,
    a: metaPrueba(`SINT-${sufijo}-A`, true),
    b: metaPrueba(`SINT-${sufijo}-B`, true),
    params: {},
    note: '',
  } as SyntheticOut;
}

beforeEach(() => {
  labStore.getState().reiniciar();
  plotly.react.mockClear();
});

describe('Correlaciones', () => {
  it('sin par: los tres conceptos, el estado vacío y el filtro desactivado', async () => {
    const usuario = userEvent.setup();
    const correlaciones = vi.spyOn(api, 'correlaciones');
    window.location.hash = '';
    render(<Correlaciones />);
    for (const c of ['correlacion', 'cointegracion', 'aptitud_ou']) {
      expect(screen.getByTestId(`concepto-${c}`)).toBeInTheDocument();
    }
    expect(screen.getByText('La correlación nunca prueba la cointegración')).toBeInTheDocument();
    const vacio = screen.getByTestId('estado-vacio');
    expect(vacio).toHaveTextContent('Primero elige un par en Universo y datos…');
    expect(correlaciones).not.toHaveBeenCalled();
    // Filtro exploratorio: opcional y desactivado por defecto.
    const filtro = screen.getByTestId('filtro-correlacion');
    expect(
      within(filtro).getByRole('checkbox', { name: /Aplicar el filtro de correlación/ }),
    ).not.toBeChecked();
    expect(within(filtro).getByRole('textbox', { name: /Correlación mínima/ })).toBeDisabled();
    await usuario.click(within(vacio).getByRole('button', { name: 'Ir a 1. Universo y datos' }));
    expect(window.location.hash).toBe('#universo');
  });

  it('con par: pide las correlaciones de la instantánea y cambia la ventana', async () => {
    const usuario = userEvent.setup();
    const correlaciones = vi
      .spyOn(api, 'correlaciones')
      .mockImplementation((cuerpo: CorrelationRequest) =>
        Promise.resolve({ ...correlacionPrueba(['KO', 'PEP']), window: cuerpo.window ?? 63 }),
      );
    fijarPar(metaPrueba('KO'), metaPrueba('PEP'));
    render(<Correlaciones />);
    const resultados = await screen.findByTestId('resultados-correlacion');
    expect(correlaciones).toHaveBeenCalledTimes(1);
    const [cuerpo] = correlaciones.mock.calls[0] as [CorrelationRequest];
    expect(cuerpo.window).toBe(63);
    expect(cuerpo.pair).toEqual([0, 1]);
    expect(cuerpo.series.map((s) => s.snapshot_id)).toEqual(['snap-KO', 'snap-PEP']);
    expect(within(screen.getByTestId('mapas-calor')).getAllByTestId('grafico')).toHaveLength(2);
    expect(resultados).toHaveTextContent('Par en estudio: KO y PEP');
    expect(resultados).toHaveTextContent('0,40 a 0,80');

    const ventana = screen.getByRole('textbox', { name: /Ventana de la correlación móvil/ });
    await usuario.clear(ventana);
    await usuario.type(ventana, '126{Enter}');
    await waitFor(() => expect(correlaciones).toHaveBeenCalledTimes(2));
    expect((correlaciones.mock.calls[1] as [CorrelationRequest])[0].window).toBe(126);
    expect(await screen.findByText('Correlación móvil de 126 sesiones')).toBeInTheDocument();
  });

  it('con ejecutables, pide la división sobre las mismas fechas que el análisis (G121)', async () => {
    const correlaciones = vi
      .spyOn(api, 'correlaciones')
      .mockResolvedValue(correlacionPrueba(['KO', 'PEP']));
    fijarPar(metaPrueba('KO'), metaPrueba('PEP'));
    const execA = {
      provider: 'yahoo',
      symbol: 'SPY',
      snapshot_id: 'snap-SPY',
      start: null,
      end: null,
    };
    labStore.setState((s) => ({ par: { ...s.par, execA } }));
    render(<Correlaciones />);
    await screen.findByTestId('resultados-correlacion');
    const [cuerpo] = correlaciones.mock.calls[0] as [CorrelationRequest];
    expect(cuerpo.exec_a).toEqual(execA);
    expect(cuerpo.exec_b).toBeNull();
    // El ejecutable no entra en la matriz: solo alinea la división con la del análisis.
    expect(cuerpo.series.map((s) => s.symbol)).toEqual(['KO', 'PEP']);
  });

  it('el periodo de prueba queda reservado: pide la división, no dibuja la prueba y la sombrea (G91)', async () => {
    const respuesta = {
      ...correlacionPrueba(['KO', 'PEP']),
      split: {
        train_start: '2020-01-01',
        train_end: '2020-01-03',
        validation_start: '2020-01-06',
        validation_end: '2020-01-06',
        test_start: '2020-01-07',
        test_end: '2020-01-08',
        n_train: 3,
        n_validation: 1,
        n_test: 2,
      },
      // La API ya recorta; aquí se finge que no para comprobar la defensa del cliente.
      shown_end: '2020-01-06',
      reserved_note: 'El periodo de prueba (2020-01-07 a 2020-01-08) está reservado.',
    };
    const correlaciones = vi.spyOn(api, 'correlaciones').mockResolvedValue(respuesta);
    labStore.getState().setAnalisis({ split: { train: 0.7, validation: 0.2, test: 0.1 } });
    fijarPar(metaPrueba('KO'), metaPrueba('PEP'));
    render(<Correlaciones />);
    const resultados = await screen.findByTestId('resultados-correlacion');
    const [cuerpo] = correlaciones.mock.calls[0] as [CorrelationRequest];
    expect(cuerpo.split).toEqual({ train: 0.7, validation: 0.2, test: 0.1 });
    expect(within(resultados).getByTestId('nota-prueba-reservada')).toHaveTextContent(
      'está reservado',
    );
    expect(
      screen.getAllByText(/hasta el 2020-01-06; la prueba queda reservada/).length,
    ).toBeGreaterThan(0);
    await waitFor(() => expect(plotly.react.mock.calls.length).toBeGreaterThanOrEqual(5));
    const fechasDibujadas: string[] = [];
    const rotulos: string[] = [];
    let sombreadas = 0;
    for (const llamada of plotly.react.mock.calls as unknown as [
      HTMLElement,
      { type?: string; x?: unknown[] }[],
      { shapes?: { x0?: unknown }[]; annotations?: { text?: string }[] },
    ][]) {
      const [, trazas, layout] = llamada;
      for (const t of trazas) {
        if (t.type === 'scatter' && Array.isArray(t.x))
          fechasDibujadas.push(...t.x.filter((x): x is string => typeof x === 'string'));
      }
      if (layout.annotations?.some((a) => a.text === 'Prueba (reservada)')) sombreadas += 1;
      rotulos.push(...(layout.annotations ?? []).map((a) => a.text ?? ''));
    }
    // La ρ de referencia de la correlación móvil es la de formación y validación (ronda 2).
    expect(rotulos).toContain('formación y validación: 0,70');
    expect(rotulos.filter((t) => t.includes('toda la muestra'))).toEqual([]);
    expect(fechasDibujadas.length).toBeGreaterThan(0);
    // Ninguna fecha del periodo de prueba (2020-01-07 y 2020-01-08) llega a Plotly.
    expect(fechasDibujadas.filter((f) => /^\d{4}-/.test(f) && f > '2020-01-06')).toEqual([]);
    // Precios base 100, correlación móvil y rendimientos sombrean la prueba reservada.
    expect(sombreadas).toBeGreaterThanOrEqual(3);
  });

  it('si corta la prueba pendiente de un estudio, el sombreado y los rótulos lo dicen (G115)', async () => {
    // Revisión de la fase 3 (ronda 3): con el corte de un estudio (2020-01-03) antes del final
    // de la validación de la división (2020-01-06), se sombreaba «Validación» sin datos, la
    // prueba reservada empezaba en la fecha de la división y n y la ρ se rotulaban «de
    // formación y validación».
    const base = correlacionPrueba(['KO', 'PEP']);
    const respuesta = {
      ...base,
      // Correlación móvil desde el primer día, para que haya línea de referencia que rotular.
      rolling: { ...base.rolling, values: [0.5, 0.6, 0.4, 0.6, 0.8] },
      split: {
        train_start: '2020-01-01',
        train_end: '2020-01-02',
        validation_start: '2020-01-03',
        validation_end: '2020-01-06',
        test_start: '2020-01-07',
        test_end: '2020-01-08',
        n_train: 2,
        n_validation: 2,
        n_test: 2,
      },
      shown_end: '2020-01-03',
      reserved_note:
        'El estudio «Reserva» (XOM y CVX) reserva su periodo de prueba (2020-01-06 a 2020-01-08) y aún no lo ha ejecutado: estos datos terminan el 2020-01-03.',
      reserved_study: {
        id: 'e1',
        name: 'Reserva',
        pair: ['XOM', 'CVX'],
        test_start: '2020-01-06',
        test_end: '2020-01-08',
      },
    };
    vi.spyOn(api, 'correlaciones').mockResolvedValue(respuesta);
    fijarPar(metaPrueba('KO'), metaPrueba('PEP'));
    render(<Correlaciones />);
    const resultados = await screen.findByTestId('resultados-correlacion');
    expect(screen.getByText(/días comunes hasta el 2020-01-03/)).toHaveTextContent(
      'hasta el 2020-01-03 (el estudio «Reserva» (XOM y CVX) reserva su prueba desde el 2020-01-06)',
    );
    expect(resultados).toHaveTextContent('usan solo los datos hasta el 2020-01-03');
    expect(document.body).not.toHaveTextContent('formación y validación');
    expect(resultados).toHaveTextContent(
      'Desde el 2020-01-06 se sombrea como prueba reservada, sin datos: el estudio «Reserva» (XOM y CVX) aún no ejecutó su prueba',
    );
    expect(resultados).toHaveTextContent(
      'La línea discontinua es la correlación hasta el 2020-01-03',
    );
    await waitFor(() => expect(plotly.react.mock.calls.length).toBeGreaterThanOrEqual(5));
    const rotulos: string[] = [];
    let conCorte = 0;
    for (const [, trazas, layout] of plotly.react.mock.calls as unknown as [
      HTMLElement,
      { type?: string; x?: unknown[] }[],
      {
        shapes?: { x0?: unknown; x1?: unknown }[];
        annotations?: { text?: string; x?: unknown }[];
      },
    ][]) {
      for (const t of trazas) {
        if (t.type !== 'scatter' || !Array.isArray(t.x)) continue;
        const fechas = t.x.filter((x): x is string => typeof x === 'string' && /^\d{4}-/.test(x));
        expect(fechas.filter((f) => f > '2020-01-03')).toEqual([]);
      }
      rotulos.push(...(layout.annotations ?? []).map((a) => a.text ?? ''));
      const prueba = layout.annotations?.find((a) => a.text === 'Prueba (reservada)');
      if (!prueba) continue;
      conCorte += 1;
      // La prueba reservada empieza donde empieza la del estudio y la validación termina en
      // el último dato mostrado.
      expect(prueba.x).toBe('2020-01-06');
      expect(layout.shapes?.map((f) => [f.x0, f.x1])).toEqual(
        expect.arrayContaining([
          ['2020-01-03', '2020-01-03'],
          ['2020-01-06', '2020-01-08'],
        ]),
      );
    }
    expect(conCorte).toBeGreaterThanOrEqual(3);
    expect(rotulos).toContain('hasta el 2020-01-03: 0,70');
    expect(rotulos.filter((t) => t.includes('formación y validación'))).toEqual([]);
  });

  it('muestra el error de la API tal cual y permite reintentar', async () => {
    const usuario = userEvent.setup();
    const correlaciones = vi
      .spyOn(api, 'correlaciones')
      .mockRejectedValueOnce(new Error('Sin fechas comunes entre las series.'))
      .mockResolvedValue(correlacionPrueba(['KO', 'PEP']));
    fijarPar(metaPrueba('KO'), metaPrueba('PEP'));
    render(<Correlaciones />);
    expect(
      await screen.findByText(/No se pudieron calcular las correlaciones/),
    ).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByTestId('resultados-correlacion')).toBeInTheDocument();
    expect(correlaciones).toHaveBeenCalledTimes(2);
  });

  it('el filtro cambia la configuración del análisis y explica su descarte', async () => {
    const usuario = userEvent.setup();
    render(<Correlaciones />);
    const filtro = screen.getByTestId('filtro-correlacion');
    await usuario.click(
      within(filtro).getByRole('checkbox', { name: /Aplicar el filtro de correlación/ }),
    );
    expect(labStore.getState().config.analysis.correlation_filter).toBe(true);
    const minimo = within(filtro).getByRole('textbox', { name: /Correlación mínima/ });
    expect(minimo).toBeEnabled();
    await usuario.clear(minimo);
    await usuario.type(minimo, '0,6{Enter}');
    expect(labStore.getState().config.analysis.correlation_min).toBe(0.6);

    const analisis = analisisPrueba(false);
    analisis.analysis.discard_reasons = [
      {
        code: 'FILTRO_CORRELACION',
        status: null,
        message: 'La correlación en formación (0,20) es menor que el mínimo (0,60).',
      },
    ];
    analisis.analysis.correlation_train = 0.2;
    labStore.setState({ analisis });
    expect(await within(filtro).findByText('No lo supera')).toBeInTheDocument();
    expect(filtro).toHaveTextContent('La correlación en formación (0,20) es menor que el mínimo');

    await usuario.click(screen.getByRole('button', { name: 'Restablecer el filtro' }));
    expect(labStore.getState().config.analysis).toEqual({});
    expect(labStore.getState().analisis).toBeNull();
  });

  it('ejemplo pedagógico: dos pares SINTÉTICOS lado a lado sin tocar el par actual', async () => {
    const usuario = userEvent.setup();
    const generar = vi
      .spyOn(api, 'generarSintetico')
      .mockImplementation((p: SyntheticRequest) => Promise.resolve(sinteticoPrueba(p.scenario)));
    const correlaciones = vi
      .spyOn(api, 'correlaciones')
      .mockImplementation((c: CorrelationRequest) =>
        Promise.resolve(
          correlacionPrueba(
            c.series.map((s) => s.symbol),
            c.series[0]?.symbol.includes('-X-') ? 0.89 : 0.32,
            { sintetico: true },
          ),
        ),
      );
    const analizar = vi.spyOn(api, 'analizar').mockImplementation((): Promise<AnalysisOut> =>
      // Por construcción: X no está cointegrado; Y sí. Aquí X da un falso positivo.
      Promise.resolve(analisisPrueba(true)),
    );
    render(<Correlaciones />);
    await usuario.click(screen.getByRole('button', { name: 'Generar el ejemplo' }));
    const ejemplo = await screen.findByTestId('ejemplo-pedagogico');
    expect(generar).toHaveBeenCalledWith(
      { scenario: 'correlado_no_cointegrado', seed: 7 },
      expect.anything(),
    );
    expect(generar).toHaveBeenCalledWith(
      { scenario: 'cointegrado_baja_correlacion', seed: 7 },
      expect.anything(),
    );
    expect(correlaciones).toHaveBeenCalledTimes(2);
    for (const llamada of analizar.mock.calls) {
      expect(llamada[0].include_test).toBe(false);
    }
    const correlado = within(ejemplo).getByTestId('ejemplo-correlado_no_cointegrado');
    const cointegrado = within(ejemplo).getByTestId('ejemplo-cointegrado_baja_correlacion');
    expect(correlado).toHaveTextContent('0,89');
    expect(cointegrado).toHaveTextContent('0,32');
    expect(within(correlado).getAllByTestId('etiqueta-sintetico').length).toBeGreaterThan(0);
    // La vida media solo aparece con un OU válido.
    expect(cointegrado).toHaveTextContent('1,3 días de negociación');
    // El falso positivo se señala como tal.
    expect(correlado).toHaveTextContent('falso positivo');
    expect(cointegrado).not.toHaveTextContent('no coincide con lo construido');
    // El par actual no cambia.
    expect(labStore.getState().par.a).toBeNull();
  });

  it('ejemplo pedagógico: pide la división por defecto, no dibuja la prueba y la sombrea (G107)', async () => {
    // Revisión de la fase 3 (ronda 2): el ejemplo pedía /api/correlations sin división y
    // dibujaba el periodo de prueba, también el de un estudio pendiente de ese par.
    const usuario = userEvent.setup();
    vi.spyOn(api, 'generarSintetico').mockImplementation((p: SyntheticRequest) =>
      Promise.resolve(sinteticoPrueba(p.scenario)),
    );
    const division = {
      train_start: '2020-01-01',
      train_end: '2020-01-03',
      validation_start: '2020-01-06',
      validation_end: '2020-01-06',
      test_start: '2020-01-07',
      test_end: '2020-01-08',
      n_train: 3,
      n_validation: 1,
      n_test: 2,
    };
    const correlaciones = vi
      .spyOn(api, 'correlaciones')
      .mockImplementation((c: CorrelationRequest) =>
        Promise.resolve({
          ...correlacionPrueba(
            c.series.map((s) => s.symbol),
            0.5,
            { sintetico: true },
          ),
          split: division,
          // La API ya recorta; aquí se finge que no para comprobar la defensa del cliente.
          shown_end: '2020-01-06',
          reserved_note:
            'El estudio «Reserva» reserva su periodo de prueba (2020-01-07 a 2020-01-08) y aún no lo ha ejecutado.',
        }),
      );
    const analisis = analisisPrueba(true);
    analisis.analysis.chart_end = '2020-01-06';
    vi.spyOn(api, 'analizar').mockResolvedValue(analisis);
    render(<Correlaciones />);
    await usuario.click(screen.getByRole('button', { name: 'Generar el ejemplo' }));
    const ejemplo = await screen.findByTestId('ejemplo-pedagogico');
    for (const [cuerpo] of correlaciones.mock.calls as [CorrelationRequest][]) {
      expect(cuerpo.split).toEqual({ train: 0.6, validation: 0.2, test: 0.2 });
    }
    expect(within(ejemplo).getAllByTestId('nota-prueba-reservada-ejemplo')).toHaveLength(2);
    expect(ejemplo).toHaveTextContent('El periodo de prueba (2020-01-07 a 2020-01-08) se sombrea');
    await waitFor(() => expect(plotly.react.mock.calls.length).toBeGreaterThanOrEqual(4));
    const fechasDibujadas: string[] = [];
    let sombreadas = 0;
    for (const llamada of plotly.react.mock.calls as unknown as [
      HTMLElement,
      { type?: string; x?: unknown[]; customdata?: unknown[] }[],
      { annotations?: { text?: string }[] },
    ][]) {
      const [, trazas, layout] = llamada;
      for (const t of trazas) {
        for (const v of [...(t.x ?? []), ...(t.customdata ?? [])])
          if (typeof v === 'string') fechasDibujadas.push(v);
      }
      if (layout.annotations?.some((a) => a.text === 'Prueba (reservada)')) sombreadas += 1;
    }
    expect(fechasDibujadas.length).toBeGreaterThan(0);
    // Ni los precios base 100 ni la dispersión llevan fechas del periodo de prueba.
    expect(fechasDibujadas.filter((f) => /^\d{4}-/.test(f) && f > '2020-01-06')).toEqual([]);
    expect(sombreadas).toBeGreaterThanOrEqual(2);
  });

  it('ejemplo pedagógico: si un estudio reserva la prueba de un par, la otra columna se muestra igual (G119)', async () => {
    // Revisión de la fase 3 (ronda 4): con un estudio 50/20/30 pendiente sobre uno de los
    // pares, su análisis respondía 400 y el ejemplo fallaba entero (Promise.all), sin el
    // recorte ni el sombreado que describen G107 y G115.
    const usuario = userEvent.setup();
    vi.spyOn(api, 'generarSintetico').mockImplementation((p: SyntheticRequest) =>
      Promise.resolve(sinteticoPrueba(p.scenario)),
    );
    vi.spyOn(api, 'correlaciones').mockImplementation((c: CorrelationRequest) => {
      const conEstudio = c.series[0]?.symbol.includes('-Y-') ?? false;
      return Promise.resolve({
        ...correlacionPrueba(
          c.series.map((s) => s.symbol),
          conEstudio ? 0.39 : 0.9,
          { sintetico: true },
        ),
        ...(conEstudio
          ? {
              shown_end: '2020-01-03',
              reserved_note: 'El estudio «Estudio del ejemplo» reserva su periodo de prueba.',
              reserved_study: {
                id: 'e1',
                name: 'Estudio del ejemplo',
                pair: ['SINT-Y-A', 'SINT-Y-B'],
                test_start: '2020-01-06',
                test_end: '2020-01-08',
              },
            }
          : {}),
      });
    });
    vi.spyOn(api, 'analizar').mockImplementation((config) =>
      config.pair.a.symbol.includes('-Y-')
        ? Promise.reject(
            new ApiError('PERIODO_DE_PRUEBA_RESERVADO', 'Usa un rango que termine antes…', {
              status: 400,
            }),
          )
        : Promise.resolve(analisisPrueba(false)),
    );
    render(<Correlaciones />);
    await usuario.click(screen.getByRole('button', { name: 'Generar el ejemplo' }));
    const ejemplo = await screen.findByTestId('ejemplo-pedagogico');
    expect(screen.queryByText('No se pudo preparar el ejemplo')).not.toBeInTheDocument();
    // La columna sin estudio, completa.
    const correlado = within(ejemplo).getByTestId('ejemplo-correlado_no_cointegrado');
    expect(correlado).toHaveTextContent('0,90');
    expect(correlado).toHaveTextContent('sin reversión demostrable');
    // La del estudio: correlación recortada y su sombreado, y por qué no hay análisis.
    const cointegrado = within(ejemplo).getByTestId('ejemplo-cointegrado_baja_correlacion');
    expect(cointegrado).toHaveTextContent('0,39');
    const reservado = within(cointegrado).getByTestId('ejemplo-analisis-reservado');
    expect(reservado).toHaveTextContent(
      'El estudio «Estudio del ejemplo» (SINT-Y-A y SINT-Y-B) aún no ejecutó su prueba, que empieza el 2020-01-06.',
    );
    expect(reservado).toHaveTextContent('Prueba con otra semilla');
    expect(cointegrado).not.toHaveTextContent('Usa un rango que termine antes');
    expect(cointegrado).not.toHaveTextContent('Vida media');
    expect(cointegrado).toHaveTextContent('Desde el 2020-01-06 se sombrea como prueba reservada');
    expect(within(cointegrado).getAllByRole('figure')).toHaveLength(2);
  });

  it('ejemplo pedagógico: si fallan los dos pares, un solo mensaje con «Reintentar»', async () => {
    const usuario = userEvent.setup();
    vi.spyOn(api, 'generarSintetico').mockRejectedValue(ApiError.sinConexion());
    render(<Correlaciones />);
    await usuario.click(screen.getByRole('button', { name: 'Generar el ejemplo' }));
    expect(await screen.findByText('No se pudo preparar el ejemplo')).toBeInTheDocument();
    expect(screen.queryByTestId('ejemplo-pedagogico')).not.toBeInTheDocument();
  });

  it('sin OU válido no muestra vida media ni λ', async () => {
    const usuario = userEvent.setup();
    vi.spyOn(api, 'generarSintetico').mockImplementation((p: SyntheticRequest) =>
      Promise.resolve(sinteticoPrueba(p.scenario)),
    );
    vi.spyOn(api, 'correlaciones').mockImplementation((c: CorrelationRequest) =>
      Promise.resolve(
        correlacionPrueba(
          c.series.map((s) => s.symbol),
          0.5,
          { sintetico: true },
        ),
      ),
    );
    vi.spyOn(api, 'analizar').mockResolvedValue(analisisPrueba(false));
    render(<Correlaciones />);
    await usuario.click(screen.getByRole('button', { name: 'Generar el ejemplo' }));
    const ejemplo = await screen.findByTestId('ejemplo-pedagogico');
    expect(ejemplo).not.toHaveTextContent('Vida media');
    expect(ejemplo).not.toHaveTextContent('λ');
    expect(within(ejemplo).getAllByText(/sin reversión demostrable/)).toHaveLength(2);
    // El cointegrado por construcción que no se detecta también se señala.
    expect(within(ejemplo).getByTestId('ejemplo-cointegrado_baja_correlacion')).toHaveTextContent(
      'potencia limitada',
    );
  });
});
