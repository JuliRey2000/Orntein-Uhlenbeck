import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {
  api,
  ApiError,
  type JobAccepted,
  type JobOut,
  type RankingResult,
  type RankingRow,
  type RunConfig,
  type SeriesMetaOut,
  type StudyOut,
  type StudySummaryOut,
  type SyntheticUniverseOut,
  type ThresholdTuningTemplate,
} from '@/api';
import type * as ModuloPlotly from '@/lib/plotly';
import { labStore, rankingVistoStore } from '@/store';

import fixture from './fixtures/ranking.json';
import Cointegracion from './index';
import { Ranking } from './Ranking';
import { textoEntrada } from './entradasPuntaje';
import { AYUDAS_RANKING, ETIQUETAS_ENTRADAS_PUNTAJE } from './textos';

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

const RESULTADO = fixture.resultado as unknown as RankingResult;
const ESPERADOS = fixture.esperados as unknown as {
  pair_key: string;
  tipo: string;
  run_config: RunConfig;
}[];
const ID = 'trabajo-ranking';

function esperado(tipo: string): RunConfig {
  return ESPERADOS.find((e) => e.tipo === tipo)!.run_config;
}

/** Universo SINTÉTICO de prueba con las 5 series del fixture. */
const UNIVERSO = {
  key: 'SINT-UNI',
  title: 'Universo SINTÉTICO de demostración',
  description: '',
  seed: 7,
  start: '2018-01-01',
  end: '2023-09-29',
  n_obs: 1500,
  n_series: 5,
  n_pairs: 10,
  n_true_pairs: 1,
  series: RESULTADO.config.series.map((s) => ({ ...s.ref })),
  series_truth: RESULTADO.config.series.map((s, i) => ({
    symbol: s.ref.symbol,
    number: i + 1,
    name: `SINTÉTICO — serie ${s.ref.symbol}`,
  })),
  groups: [],
  true_pairs: [
    {
      symbol_a: 'SINT-UNI-02',
      symbol_b: 'SINT-UNI-06',
      group: 'G1',
      ou_lambda: 0.11,
      half_life: 6.3,
    },
  ],
  note: '',
  notice: '',
} as unknown as SyntheticUniverseOut;

const ACEPTADO: JobAccepted = {
  job_id: ID,
  status: 'pendiente',
  status_url: `/api/jobs/${ID}`,
  message: 'En cola',
};

function trabajo(cambios: Partial<JobOut>): JobOut {
  return {
    id: ID,
    kind: 'ranking',
    title: 'Ranking del universo',
    status: 'en_curso',
    progress: 0,
    message: '',
    created_at: '2026-01-01T00:00:00Z',
    result: null,
    ...cambios,
  };
}

function completado(resultado: RankingResult = RESULTADO): JobOut {
  return trabajo({ status: 'completado', progress: 1, result: resultado });
}

/** Metadatos de una serie de la caché. */
function meta(
  symbol: string,
  cambios: { asset?: Partial<SeriesMetaOut['asset']> } & Partial<Omit<SeriesMetaOut, 'asset'>> = {},
): SeriesMetaOut {
  const { asset, ...resto } = cambios;
  return {
    asset: {
      symbol,
      name: `Activo ${symbol}`,
      asset_class: 'accion',
      currency: 'USD',
      provider: 'yahoo',
      executable: true,
      ...asset,
    },
    price_type: 'cierre_ajustado',
    snapshot_id: `snap-${symbol}`,
    requested_start: '2015-01-01',
    requested_end: '2024-12-31',
    coverage_start: '2015-01-02',
    coverage_end: '2024-12-31',
    n_obs: 2515,
    ...resto,
  };
}

async function anadirUniversoSintetico(usuario: ReturnType<typeof userEvent.setup>) {
  vi.spyOn(api, 'universoSintetico').mockResolvedValue(UNIVERSO);
  await usuario.click(screen.getByTestId('anadir-universo-sintetico'));
  await waitFor(() =>
    expect(screen.getByTestId('contador-universo')).toHaveTextContent('5 series'),
  );
}

/** Lanza el ranking del universo SINTÉTICO y espera el resultado. Devuelve el espía. */
async function calcularRanking(
  usuario: ReturnType<typeof userEvent.setup>,
  resultado: RankingResult = RESULTADO,
) {
  const ranking = vi.spyOn(api, 'rankingUniverso').mockResolvedValue(ACEPTADO);
  vi.spyOn(api, 'trabajo').mockResolvedValue(completado(resultado));
  await anadirUniversoSintetico(usuario);
  await usuario.click(screen.getByTestId('calcular-ranking'));
  await screen.findByTestId('resultado-ranking');
  return ranking;
}

/** Copia de la fila 1 con otra identidad y otros componentes. */
function variante(a: string, b: string, valores: Record<string, number>): RankingRow {
  const fila = structuredClone(RESULTADO.rows[0]!);
  fila.a = a;
  fila.b = b;
  fila.pair_key = `synthetic:${a}|synthetic:${b}`;
  for (const [k, v] of Object.entries(valores)) fila.components[k]!.value = v;
  return fila;
}

function filasVisibles(): string[] {
  return screen.getAllByTestId('fila-ranking').map((f) => f.getAttribute('data-par') ?? '');
}

function indiceColumna(fila: HTMLElement, columna: string): number {
  return Array.from(fila.children).findIndex((c) => c.getAttribute('data-columna') === columna);
}

beforeEach(() => {
  labStore.getState().reiniciar();
  vi.restoreAllMocks();
  // GET /api/jobs al montar (¿hay un ranking en curso? H57): ninguno salvo que la prueba lo diga.
  vi.spyOn(api, 'trabajos').mockResolvedValue([]);
  Object.assign(URL, {
    createObjectURL: vi.fn(() => 'blob:prueba'),
    revokeObjectURL: vi.fn(),
  });
});

describe('ayudas del ranking (A8)', () => {
  it('ninguna ayuda remite a una sección «§» que el alumno no tiene', () => {
    for (const texto of Object.values(AYUDAS_RANKING)) {
      expect(texto).not.toMatch(/\(§\d+\)/);
    }
    expect(AYUDAS_RANKING.columnaPrueba).toContain('deja de ser una medida honesta');
  });
});

describe('desglose del puntaje (B7, A9)', () => {
  it('cada entrada de la API tiene nombre en español', () => {
    const claves = new Set<string>(['tramos_validos', 'tramos']);
    for (const fila of RESULTADO.rows)
      for (const c of Object.values(fila.components))
        for (const k of Object.keys(c.inputs)) claves.add(k);
    expect([...claves].filter((k) => !(k in ETIQUETAS_ENTRADAS_PUNTAJE))).toEqual([]);
    expect(textoEntrada('frac_fail', 0.2727272727)).toBe('ventanas fallidas = 27,3 %');
    expect(textoEntrada('beta_sign_change', false)).toBe('β cambia de signo = no');
    expect(textoEntrada('p_ajustado', 8.4e-8)).toBe('p ajustado = < 0,001');
    expect(textoEntrada('ljung_box_p', 0.716509)).toBe('p de Ljung–Box = 0,7165');
    expect(textoEntrada('cv_lambda', 0.149988)).toBe('CV de λ = 0,149988');
  });

  it('el detalle no muestra claves internas ni «p ajustado = 0»', async () => {
    const usuario = userEvent.setup();
    render(<Ranking />);
    await calcularRanking(usuario);
    await usuario.click(screen.getByRole('button', { name: 'Detalle: SINT-UNI-02 / SINT-UNI-06' }));
    const desglose = screen.getByTestId(`detalle-${RESULTADO.rows[0]!.pair_key}`);
    expect(desglose).toHaveTextContent('ventanas fallidas = ');
    expect(desglose).toHaveTextContent('p de Ljung–Box = ');
    expect(desglose).not.toHaveTextContent(/frac fail|beta sign change|ljung box p|cv lambda/);
    expect(desglose).not.toHaveTextContent(/p ajustado = 0(?![,\d])/);
  });
});

describe('tabla vacía (B5)', () => {
  function sinPuestos(codigos: string[][]): RankingResult {
    const base = structuredClone(RESULTADO);
    const plantilla = structuredClone(base.discarded[0]!);
    return {
      ...base,
      rows: [],
      discarded: codigos.map((codes, i) => ({
        ...structuredClone(plantilla),
        pair_key: `p${i}`,
        status: 'evidencia',
        ou_valid: true,
        discard_reasons: codes.map((code) => ({ code, status: null, message: code })),
      })),
    };
  }

  it('descartes solo por falta de proxy: lo dice y no niega que sean ✅ con OU válido', async () => {
    const usuario = userEvent.setup();
    render(<Ranking />);
    await calcularRanking(usuario, sinPuestos([['PROXY_REQUERIDO'], ['PROXY_REQUERIDO']]));
    const texto = screen.getByTestId('ranking-sin-clasificados');
    expect(texto).toHaveTextContent(
      'todos los descartes son solo por falta de un instrumento ejecutable (proxy)',
    );
    expect(texto).toHaveTextContent('«Operar con»');
    expect(texto).not.toHaveTextContent('Ningún par del universo es ✅');
  });

  it('B8: con un solo par evaluado, «de 1 evaluado»', async () => {
    const usuario = userEvent.setup();
    render(<Ranking />);
    await calcularRanking(usuario, { ...sinPuestos([['OU_NO_VALIDO']]), n_pairs: 1 });
    expect(screen.getByTestId('resultado-ranking')).toHaveTextContent(
      '3. Resultado: 0 pares clasificados (✅) de 1 evaluado',
    );
    expect(screen.getByTestId('resultado-ranking')).not.toHaveTextContent('1 evaluados');
  });

  it('con otras causas, un texto neutro con las tres condiciones', async () => {
    const usuario = userEvent.setup();
    render(<Ranking />);
    await calcularRanking(usuario, sinPuestos([['PROXY_REQUERIDO'], ['OU_NO_VALIDO']]));
    expect(screen.getByTestId('ranking-sin-clasificados')).toHaveTextContent(
      'Ningún par cumple las condiciones para clasificarse (✅, OU válido y simulación posible): no hay puestos.',
    );
  });
});

describe('Ranking del universo', () => {
  it('no pide nada a la API al montarse y cuenta «m como máximo» en vivo', async () => {
    const usuario = userEvent.setup();
    const cache = vi.spyOn(api, 'cache');
    render(<Ranking />);
    expect(cache).not.toHaveBeenCalled();
    expect(screen.getByTestId('calcular-ranking')).toBeDisabled();
    await anadirUniversoSintetico(usuario);
    const contador = screen.getByTestId('contador-universo');
    expect(contador).toHaveTextContent('5 series · 10 pares · m como máximo = 2 × 10 = 20');
    expect(screen.getAllByTestId('etiqueta-sintetico').length).toBeGreaterThan(0);
    // Estimación: 10 pares × 1,1·10⁻⁴ s × 1.500 + 2 s.
    expect(screen.getByTestId('estimacion-ranking')).toHaveTextContent('≈ 0,17 s por par × 10');
    await usuario.click(screen.getByRole('checkbox', { name: /SINT-UNI-08/ }));
    expect(contador).toHaveTextContent('4 series · 6 pares · m como máximo = 2 × 6 = 12');
    await usuario.click(screen.getByRole('button', { name: 'Desmarcar todas' }));
    expect(contador).toHaveTextContent('0 series · 0 pares · m como máximo = 2 × 0 = 0');
    expect(screen.getByTestId('calcular-ranking')).toBeDisabled();
  });

  it('progreso con el mensaje del trabajo y cancelación sin resultado parcial', async () => {
    const usuario = userEvent.setup();
    const ranking = vi.spyOn(api, 'rankingUniverso').mockResolvedValue(ACEPTADO);
    vi.spyOn(api, 'trabajo').mockResolvedValue(
      trabajo({ progress: 0.4, message: 'Par 4 de 10 · ≈ 3 s restantes' }),
    );
    const cancelar = vi
      .spyOn(api, 'cancelarTrabajo')
      .mockResolvedValue(trabajo({ status: 'cancelado' }));
    render(<Ranking />);
    await anadirUniversoSintetico(usuario);
    await usuario.click(screen.getByTestId('calcular-ranking'));

    const progreso = await screen.findByTestId('progreso-ranking');
    expect(progreso).toHaveAttribute('aria-live', 'polite');
    await waitFor(() =>
      expect(within(progreso).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40'),
    );
    expect(progreso).toHaveTextContent('Par 4 de 10 · ≈ 3 s restantes');
    const peticion = ranking.mock.calls[0]![0];
    expect(peticion).not.toHaveProperty('include_test');
    expect(peticion.series).toHaveLength(5);

    await usuario.click(screen.getByTestId('cancelar-ranking'));
    const cancelado = await screen.findByTestId('ranking-cancelado');
    expect(cancelado).toHaveTextContent(
      'Ranking cancelado: no se muestra ningún resultado parcial.',
    );
    await waitFor(() => expect(cancelado).toHaveFocus());
    await waitFor(() => expect(cancelar).toHaveBeenCalledWith(ID));
    expect(screen.queryByTestId('resultado-ranking')).not.toBeInTheDocument();
    expect(screen.queryByTestId('progreso-ranking')).not.toBeInTheDocument();
  });

  it('H57: al montarse sigue el ranking que ya estaba en curso (recarga u otra pestaña) y deja cancelarlo', async () => {
    const usuario = userEvent.setup();
    const lista = vi.spyOn(api, 'trabajos').mockResolvedValue([
      {
        id: 'otro-trabajo',
        kind: 'comparacion',
        title: 'Comparación',
        status: 'en_curso',
        progress: 0.2,
        message: '',
        created_at: '2026-12-06T10:00:00Z',
      },
      {
        id: ID,
        kind: 'ranking',
        title: 'Ranking de 30 series',
        status: 'en_curso',
        progress: 0.45,
        message: 'Par 196 de 435',
        created_at: '2026-12-06T10:00:00Z',
      },
    ]);
    const consulta = vi
      .spyOn(api, 'trabajo')
      .mockResolvedValue(trabajo({ progress: 0.45, message: 'Par 196 de 435 · ≈ 40 s restantes' }));
    const cancelar = vi
      .spyOn(api, 'cancelarTrabajo')
      .mockResolvedValue(trabajo({ status: 'cancelado' }));
    render(<Ranking />);

    // Antes: ni progreso ni «Cancelar»; el trabajo seguía ocupando el servidor a ciegas.
    const nota = await screen.findByTestId('ranking-ajeno');
    expect(lista).toHaveBeenCalledTimes(1);
    expect(nota).toHaveTextContent('Hay un ranking en curso en el servidor');
    const progreso = await screen.findByTestId('progreso-ranking');
    await waitFor(() =>
      expect(within(progreso).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '45'),
    );
    expect(progreso).toHaveTextContent('Par 196 de 435');
    expect(consulta).toHaveBeenCalledWith(ID, expect.anything());
    await usuario.click(screen.getByTestId('cancelar-ranking'));
    await waitFor(() => expect(cancelar).toHaveBeenCalledWith(ID));
    expect(await screen.findByTestId('ranking-cancelado')).toHaveTextContent(
      'El ranking que ya estaba en curso se canceló',
    );
  });

  it('H57: con RANKING_EN_CURSO sigue el ranking en curso (details.job_id) y muestra su resultado', async () => {
    const usuario = userEvent.setup();
    const ocupado = new ApiError(
      'RANKING_EN_CURSO',
      'Ya se está calculando un ranking: espera a que termine o cancélalo.',
      {
        status: 400,
        details: {
          job_id: 'ranking-anterior',
          kind: 'ranking',
          status: 'en_curso',
          progress: 0.5,
          status_url: '/api/jobs/ranking-anterior',
        },
      },
    );
    vi.spyOn(api, 'rankingUniverso').mockRejectedValue(ocupado);
    const consulta = vi
      .spyOn(api, 'trabajo')
      .mockResolvedValueOnce(trabajo({ id: 'ranking-anterior', progress: 0.5 }))
      .mockResolvedValue({ ...completado(), id: 'ranking-anterior' });
    render(<Ranking />);
    await anadirUniversoSintetico(usuario);
    await usuario.click(screen.getByTestId('calcular-ranking'));

    // Antes: «No se pudo calcular el ranking … cancélalo» sin ningún botón para hacerlo.
    expect(await screen.findByTestId('ranking-ajeno')).toHaveTextContent(
      'No se lanzó tu ranking: ya había otro en curso en el servidor',
    );
    expect(screen.getByTestId('cancelar-ranking')).toBeInTheDocument();
    await screen.findByTestId('resultado-ranking');
    expect(consulta).toHaveBeenCalledWith('ranking-anterior', expect.anything());
    expect(screen.queryByText('No se pudo calcular el ranking')).not.toBeInTheDocument();
  });

  describe('historial común corto: solo ofrece quitar la serie que de verdad lo acorta (H66)', () => {
    async function conError(details: Record<string, unknown>) {
      const usuario = userEvent.setup();
      vi.spyOn(api, 'rankingUniverso').mockResolvedValue(ACEPTADO);
      vi.spyOn(api, 'trabajo').mockResolvedValue({
        ...trabajo({ status: 'error', progress: 0.05 }),
        error: { code: 'UNIVERSO_SIN_HISTORIAL_COMUN', message: 'Sin historial común.', details },
      });
      render(<Ranking />);
      await anadirUniversoSintetico(usuario);
      await usuario.click(screen.getByTestId('calcular-ranking'));
      expect(await screen.findByText('Sin historial común.')).toBeInTheDocument();
    }

    it('todas las series con las mismas fechas: ningún botón «Quitar»', async () => {
      // Antes se ofrecía «Quitar <serie_mas_tardia>», que no arreglaba nada.
      await conError({
        serie_mas_tardia: 'SINT-UNI-02',
        serie_mas_corta: 'SINT-UNI-02',
        serie_que_acorta: null,
        todas_las_mismas_fechas: true,
        formacion_minima: 0.334,
      });
      expect(screen.queryByTestId('quitar-serie-tardia')).not.toBeInTheDocument();
    });

    it('una serie que acorta la historia: ofrece quitar esa', async () => {
      await conError({ serie_mas_tardia: 'SINT-UNI-01', serie_que_acorta: 'SINT-UNI-02' });
      expect(screen.getByTestId('quitar-serie-tardia')).toHaveTextContent(
        'Quitar SINT-UNI-02 del universo',
      );
    });
  });

  it('otro error al lanzar sigue siendo un error (sin seguir ningún trabajo)', async () => {
    const usuario = userEvent.setup();
    vi.spyOn(api, 'rankingUniverso').mockRejectedValue(
      new ApiError('PESOS_INVALIDOS', 'Los pesos deben sumar 1.', { status: 400 }),
    );
    const consulta = vi.spyOn(api, 'trabajo');
    render(<Ranking />);
    await anadirUniversoSintetico(usuario);
    await usuario.click(screen.getByTestId('calcular-ranking'));
    expect(await screen.findByText('Los pesos deben sumar 1.')).toBeInTheDocument();
    expect(consulta).not.toHaveBeenCalled();
    expect(screen.queryByTestId('ranking-ajeno')).not.toBeInTheDocument();
  });

  it('con β recalibrado, cada fila dice cuántos tramos fueron válidos (H67)', async () => {
    const usuario = userEvent.setup();
    const sinTramos = variante('SINT-UNI-01', 'SINT-UNI-08', { validacion: 0 });
    sinTramos.validation = {
      ...sinTramos.validation!,
      sharpe: null,
      n_trades: 0,
      recalibration_valid: 0,
      recalibration_segments: 15,
    };
    const conTramos = structuredClone(RESULTADO.rows[0]!);
    conTramos.validation = {
      ...conTramos.validation!,
      recalibration_valid: 12,
      recalibration_segments: 15,
    };
    render(<Ranking />);
    await calcularRanking(usuario, { ...RESULTADO, rows: [conTramos, sinTramos] });
    const textos = screen.getAllByTestId('tramos-validos').map((e) => e.textContent);
    expect(textos).toEqual(['tramos de β válidos: 12 de 15', 'sin tramos de β válidos (0 de 15)']);
  });

  it('con β fijo no hay recuento de tramos', async () => {
    const usuario = userEvent.setup();
    render(<Ranking />);
    await calcularRanking(usuario);
    expect(screen.queryByTestId('tramos-validos')).not.toBeInTheDocument();
  });

  it('tabla en el orden del puntaje; ninguna columna de PnL, validación ni prueba se ordena', async () => {
    const usuario = userEvent.setup();
    // Llegan desordenadas; la de puntaje más bajo tiene el mayor Sharpe de validación.
    const baja = variante('SINT-UNI-01', 'SINT-UNI-08', { validacion: 0 });
    baja.validation = { ...baja.validation!, sharpe: 9.5, net_pnl: 1e6, n_trades: 80 };
    baja.test_column = { state: 'ejecutada', study_name: 'E1', note: 'ejecutada (limpia)' };
    const resultado: RankingResult = {
      ...RESULTADO,
      rows: [baja, RESULTADO.rows[1]!, RESULTADO.rows[0]!],
    };
    render(<Ranking />);
    await calcularRanking(usuario, resultado);

    expect(filasVisibles()).toEqual([
      RESULTADO.rows[0]!.pair_key,
      RESULTADO.rows[1]!.pair_key,
      baja.pair_key,
    ]);
    expect(screen.getAllByTestId('puesto').map((p) => p.textContent)).toEqual(['1', '2', '3']);
    // Foco en el resumen del resultado al terminar.
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: /3\. Resultado/ })).toHaveFocus(),
    );

    const tabla = screen.getByTestId('tabla-ranking');
    const cabecera = (c: string) => tabla.querySelector<HTMLElement>(`th[data-columna="${c}"]`)!;
    expect(cabecera('puntaje')).toHaveAttribute('aria-sort', 'descending');
    for (const c of [
      'sharpe',
      'operaciones',
      'prueba',
      'ilustrativo',
      'vida-media',
      'p-original',
    ]) {
      expect(cabecera(c)).not.toHaveAttribute('aria-sort');
      expect(within(cabecera(c)).queryByRole('button', { name: /^(?!Ayuda)/ })).toBeNull();
    }
    expect(tabla.querySelectorAll('[data-testid^="ordenar-"]')).toHaveLength(3);
    expect(tabla).not.toHaveTextContent(/PnL/);
    // La columna de prueba solo dice el estado del estudio, nunca una métrica.
    expect(
      within(tabla)
        .getAllByTestId('estado-prueba')
        .map((e) => e.textContent),
    ).toEqual(['Sin estudio', 'Sin estudio', 'Ejecutada«E1»']);

    // Reordenar la vista por p ajustado no cambia los puestos del puntaje.
    await usuario.click(screen.getByTestId('ordenar-p-ajustado'));
    expect(cabecera('p-ajustado')).toHaveAttribute('aria-sort', 'ascending');
    expect(cabecera('puntaje')).toHaveAttribute('aria-sort', 'none');
    const puestos = screen
      .getAllByTestId('fila-ranking')
      .map((f) => [f.getAttribute('data-par'), within(f).getByTestId('puesto').textContent]);
    expect(puestos).toContainEqual([baja.pair_key, '3']);
    expect(puestos).toContainEqual([RESULTADO.rows[0]!.pair_key, '1']);
  });

  it('§4.3: p original y p ajustado del universo contiguos; p (m = 2) solo en el detalle', async () => {
    const usuario = userEvent.setup();
    render(<Ranking />);
    await calcularRanking(usuario);
    const tabla = screen.getByTestId('tabla-ranking');
    const cabeceras = Array.from(tabla.querySelectorAll('thead th'));
    const iOriginal = cabeceras.findIndex((th) => th.getAttribute('data-columna') === 'p-original');
    const iAjustado = cabeceras.findIndex((th) => th.getAttribute('data-columna') === 'p-ajustado');
    expect(iOriginal).toBeGreaterThanOrEqual(0);
    expect(iAjustado).toBe(iOriginal + 1);
    expect(cabeceras[iOriginal]).toHaveTextContent('p original');
    expect(cabeceras[iAjustado]).toHaveTextContent('p ajustado (universo, m = 2N = 18)');
    // La ayuda de la familia en las dos cabeceras.
    expect(
      within(cabeceras[iOriginal] as HTMLElement).getByRole('button', { name: /Ayuda/ }),
    ).toBeInTheDocument();
    expect(
      within(cabeceras[iAjustado] as HTMLElement).getByRole('button', { name: /Ayuda/ }),
    ).toBeInTheDocument();
    // La vida media exige el OU válido con la regla O7 completa, no solo 0 < b̂ < 1.
    const vidaMedia = cabeceras.find((th) => th.getAttribute('data-columna') === 'vida-media');
    expect(
      within(vidaMedia as HTMLElement).getByRole('button', { name: /Ayuda/ }),
    ).toHaveAccessibleDescription(/0 < b̂ < 1 y la prueba ADF rechaza la raíz unitaria \(O7\)/);
    for (const fila of screen.getAllByTestId('fila-ranking')) {
      expect(indiceColumna(fila, 'p-original')).toBe(iOriginal);
      expect(indiceColumna(fila, 'p-ajustado')).toBe(iAjustado);
    }
    // Ninguna columna muestra el p del par aislado (m = 2).
    expect(cabeceras.map((th) => th.textContent).join(' ')).not.toMatch(/aislado/);
    expect(tabla.querySelector('[data-testid="p-par-aislado"]')).toBeNull();

    // El p del par aislado (m = 2) solo aparece al abrir el detalle.
    expect(screen.queryByTestId('p-par-aislado')).not.toBeInTheDocument();
    const detalle = screen.getByRole('button', { name: 'Detalle: SINT-UNI-02 / SINT-UNI-06' });
    expect(detalle).toHaveAttribute('aria-expanded', 'false');
    await usuario.click(detalle);
    expect(detalle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('p-par-aislado')).toHaveTextContent(
      'p ajustado del par aislado (m = 2): < 0,001',
    );
    const desglose = screen.getByTestId(`detalle-${RESULTADO.rows[0]!.pair_key}`);
    expect(desglose).toHaveTextContent('s₆ · Resultado en validación (nunca en prueba)');
    expect(desglose).toHaveTextContent('Sharpe de validación 1,97');

    // Los descartes también: contiguos, y la fila fuera de la familia lo dice con su motivo.
    const descartes = screen.getByTestId('tabla-descartes');
    const cab = Array.from(descartes.querySelectorAll('thead th'));
    const jO = cab.findIndex((th) => th.getAttribute('data-columna') === 'p-original');
    expect(cab[jO + 1]).toHaveAttribute('data-columna', 'p-ajustado');
    const fuera = descartes.querySelector<HTMLElement>(
      '[data-par="synthetic:SINT-UNI-02|synthetic:SINT-UNI-02X"]',
    )!;
    expect(indiceColumna(fuera, 'p-ajustado')).toBe(jO + 1);
    expect(within(fuera).getByTestId('fuera-de-familia')).toHaveTextContent(
      'fuera de la familia: series colineales',
    );
  });

  it('descartes con sus causas, en el orden canónico', async () => {
    const usuario = userEvent.setup();
    render(<Ranking />);
    await calcularRanking(usuario);
    const filas = screen.getAllByTestId('fila-descarte');
    expect(filas.map((f) => f.getAttribute('data-par'))).toEqual(
      RESULTADO.discarded.map((d) => d.pair_key),
    );
    const causas = within(filas[0]!).getByTestId('causas-descarte');
    expect(causas).toHaveTextContent('Sin evidencia suficiente de cointegración');
    expect(causas).toHaveTextContent('Demasiadas ventanas sin evidencia');
    expect(causas).toHaveTextContent('β cambia de signo entre ventanas');
    expect(within(filas[0]!).getByText('0,3269')).toBeInTheDocument();
    expect(within(filas[0]!).getByText('0,4263')).toBeInTheDocument();
    expect(within(filas[1]!).getByTestId('causas-descarte')).toHaveTextContent(
      'La prueba de Engle–Granger no es fiable con estos datos',
    );
    await usuario.click(screen.getByRole('button', { name: 'Detalle: SINT-UNI-01 / SINT-UNI-02' }));
    expect(screen.getByTestId('panel-descarte')).toHaveTextContent(
      '¿Por qué se descartó SINT-UNI-01 / SINT-UNI-02?',
    );
    // La cabecera de la familia y el aviso permanente.
    expect(screen.getByTestId('aviso-orden-ranking')).toHaveTextContent(
      'nunca por PnL retrospectivo. El periodo de prueba no interviene.',
    );
    expect(screen.getByTestId('m-familia')).toHaveTextContent('2 × 9 = 18');
  });

  it('confirmación con la duración por encima de 120 s', async () => {
    const usuario = userEvent.setup();
    const metas = Array.from({ length: 30 }, (_, i) =>
      meta(`ACT${String(i).padStart(2, '0')}`, {
        coverage_start: '2008-01-02',
        coverage_end: '2023-12-29',
        n_obs: 4000,
      }),
    );
    vi.spyOn(api, 'cache').mockResolvedValue(metas);
    const ranking = vi.spyOn(api, 'rankingUniverso').mockResolvedValue(ACEPTADO);
    vi.spyOn(api, 'trabajo').mockResolvedValue(trabajo({ progress: 0.1 }));
    render(<Ranking />);
    await usuario.click(screen.getByTestId('ver-cache'));
    await usuario.click(await screen.findByRole('button', { name: 'Marcar todas' }));
    expect(screen.getByTestId('contador-universo')).toHaveTextContent(
      '30 series · 435 pares · m como máximo = 2 × 435 = 870',
    );
    await usuario.click(screen.getByTestId('calcular-ranking'));
    const dialogo = screen.getByTestId('confirmar-ranking-largo');
    expect(dialogo).toHaveTextContent('El ranking tardará unos 3 min 13 s');
    expect(dialogo).toHaveTextContent('≈ 0,44 s por par × 435 pares + 2 s ≈ 3 min 13 s');
    expect(ranking).not.toHaveBeenCalled();
    await usuario.click(within(dialogo).getByRole('button', { name: 'Volver' }));
    expect(ranking).not.toHaveBeenCalled();

    await usuario.click(screen.getByTestId('calcular-ranking'));
    await usuario.click(
      within(screen.getByTestId('confirmar-ranking-largo')).getByRole('button', {
        name: 'Calcular igualmente',
      }),
    );
    await waitFor(() => expect(ranking).toHaveBeenCalledTimes(1));
    expect(ranking.mock.calls[0]![0].series).toHaveLength(30);
  });

  it('por debajo de 120 s se lanza sin confirmar', async () => {
    const usuario = userEvent.setup();
    render(<Ranking />);
    const ranking = await calcularRanking(usuario);
    expect(screen.queryByTestId('confirmar-ranking-largo')).not.toBeInTheDocument();
    expect(ranking).toHaveBeenCalledTimes(1);
  });

  it('«Analizar este par» (clasificada) con diálogo: aplica la familia y el registro y analiza', async () => {
    const usuario = userEvent.setup();
    labStore.setState((s) => ({
      par: {
        ...s.par,
        a: { provider: 'yahoo', symbol: 'KO' },
        b: { provider: 'yahoo', symbol: 'PEP' },
      },
    }));
    const analizar = vi.spyOn(api, 'analizar').mockReturnValue(new Promise(() => {}));
    render(<Cointegracion />);
    await calcularRanking(usuario);

    await usuario.click(
      screen.getByRole('button', { name: 'Analizar este par: SINT-UNI-02 / SINT-UNI-06' }),
    );
    const dialogo = screen.getByTestId('confirmar-analizar-fila');
    expect(dialogo).toHaveTextContent('KO / PEP');
    expect(dialogo).toHaveTextContent('la familia del universo (m = 18)');
    expect(dialogo).toHaveTextContent('puesto 1 de 10 pares');
    expect(analizar).not.toHaveBeenCalled();
    await usuario.click(
      within(dialogo).getByRole('button', { name: 'Analizar SINT-UNI-02 / SINT-UNI-06' }),
    );

    await waitFor(() => expect(analizar).toHaveBeenCalledTimes(1));
    const cfg = esperado('clasificada');
    const enviado = analizar.mock.calls[0]![0];
    expect(enviado.include_test).toBe(false);
    expect(enviado.pair.a.symbol).toBe('SINT-UNI-02');
    expect(enviado.analysis?.fdr_family).toEqual(cfg.analysis!.fdr_family);
    expect(enviado.selection_record).toEqual(cfg.selection_record);
    expect(enviado.frozen_split).toEqual(cfg.frozen_split);
    const s = labStore.getState();
    expect(s.config.analysis.fdr_family).toEqual(cfg.analysis!.fdr_family);
    expect(s.registroSeleccion).toEqual(cfg.selection_record);
    expect(s.divisionCongelada).toEqual(cfg.frozen_split);
    // Foco en el encabezado de «Analizar el par».
    const seccion = document.getElementById('coint-analizar')!;
    await waitFor(() => expect(within(seccion).getByRole('heading', { level: 3 })).toHaveFocus());
  });

  it('H58: «Crear estudio» pone la columna «Prueba» al día y no crea duplicados en silencio', async () => {
    const usuario = userEvent.setup();
    const NOMBRE = 'Ranking de prueba · SINT-UNI-02 / SINT-UNI-06';
    const crear = vi.spyOn(api, 'crearEstudio').mockResolvedValue({
      study: { id: 'e-nuevo', name: NOMBRE },
      test_viewed: false,
      contaminated: false,
    } as unknown as StudyOut);
    const resumen = (cambios: Partial<StudySummaryOut>): StudySummaryOut =>
      ({
        id: 'e-nuevo',
        name: NOMBRE,
        symbols: ['SINT-UNI-02', 'SINT-UNI-06'],
        created_at: '2026-12-06T10:00:00Z',
        updated_at: '2026-12-06T10:00:00Z',
        test_viewed: false,
        contaminated: false,
        synthetic: true,
        data_origin: 'sintetico',
        ...cambios,
      }) as StudySummaryOut;
    vi.spyOn(api, 'estudios').mockResolvedValue([]);
    render(<Ranking />);
    await calcularRanking(usuario);
    const fila = () =>
      screen
        .getAllByTestId('fila-ranking')
        .find((f) => f.getAttribute('data-par') === RESULTADO.rows[0]!.pair_key)!;
    const prueba = () => within(fila()).getByTestId('estado-prueba');
    expect(prueba()).toHaveTextContent('Sin estudio');

    await usuario.click(
      within(fila()).getByRole('button', { name: 'Crear estudio: SINT-UNI-02 / SINT-UNI-06' }),
    );
    const dialogo = screen.getByTestId('crear-estudio-fila');
    // Nombre por defecto con la fecha y la hora (dos rankings del mismo universo tienen el
    // mismo hash): antes, tres estudios «Ranking d680562e · …» indistinguibles.
    expect(
      within(dialogo).getByRole<HTMLInputElement>('textbox', { name: /Nombre del estudio/ }).value,
    ).toMatch(/· SINT-UNI-02 \/ SINT-UNI-06 · \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC$/);
    expect(within(dialogo).queryByTestId('estudio-previo')).not.toBeInTheDocument();
    await usuario.click(within(dialogo).getByRole('button', { name: 'Crear el estudio' }));
    await screen.findByTestId('estudio-creado');
    expect(crear).toHaveBeenCalledTimes(1);

    // Antes: «Sin estudio» y el botón activo hasta recalcular el ranking.
    expect(prueba()).toHaveTextContent('Pendiente (reservada)');
    expect(prueba()).toHaveTextContent(`«${NOMBRE}»`);
    expect(prueba()).toHaveAttribute('title', expect.stringContaining('(reservada)'));
    expect(
      within(fila()).queryByRole('button', { name: 'Crear estudio: SINT-UNI-02 / SINT-UNI-06' }),
    ).not.toBeInTheDocument();
    expect(within(fila()).getByTestId('estudio-ya-creado')).toBeDisabled();

    // La prueba se ejecuta en la pestaña 6 (la lista de estudios se vuelve a cargar).
    act(() => labStore.setState({ estudios: [resumen({ test_viewed: true })] }));
    expect(prueba()).toHaveTextContent('Ejecutada');
    act(() =>
      labStore.setState({ estudios: [resumen({ test_viewed: true, contaminated: true })] }),
    );
    expect(prueba()).toHaveTextContent('Ejecutada (contaminada)');
  });

  it('H58: crear un estudio de un par que ya tiene uno lo avisa en el diálogo', async () => {
    const usuario = userEvent.setup();
    const conEstudio = structuredClone(RESULTADO.rows[0]!);
    conEstudio.test_column = {
      state: 'pendiente',
      study_id: 'e-viejo',
      study_name: 'Estudio anterior',
      note: 'pendiente en el estudio «Estudio anterior» (reservada)',
    };
    render(<Ranking />);
    await calcularRanking(usuario, {
      ...RESULTADO,
      rows: [conEstudio, ...RESULTADO.rows.slice(1)],
    });
    await usuario.click(
      screen.getByRole('button', { name: 'Crear estudio: SINT-UNI-02 / SINT-UNI-06' }),
    );
    const aviso = screen.getByTestId('estudio-previo');
    expect(aviso).toHaveTextContent(
      'El estudio «Estudio anterior» usa el mismo periodo de prueba y su prueba está pendiente (reservada). La prueba de un par y periodo se evalúa una sola vez',
    );
    // El nombre del estudio aparece una sola vez (antes se repetía con la nota de la columna).
    expect(aviso.textContent?.split('«Estudio anterior»')).toHaveLength(2);
  });

  it('cancelar el diálogo no toca el par actual', async () => {
    const usuario = userEvent.setup();
    labStore.setState((s) => ({
      par: {
        ...s.par,
        a: { provider: 'yahoo', symbol: 'KO' },
        b: { provider: 'yahoo', symbol: 'PEP' },
      },
    }));
    const analizar = vi.spyOn(api, 'analizar');
    render(<Ranking />);
    await calcularRanking(usuario);
    await usuario.click(
      screen.getByRole('button', { name: 'Analizar este par: SINT-UNI-02 / SINT-UNI-06' }),
    );
    await usuario.click(
      within(screen.getByTestId('confirmar-analizar-fila')).getByRole('button', {
        name: 'Cancelar',
      }),
    );
    expect(screen.queryByTestId('confirmar-analizar-fila')).not.toBeInTheDocument();
    expect(labStore.getState().par.a?.symbol).toBe('KO');
    expect(analizar).not.toHaveBeenCalled();
  });

  it('«Analizar este par» desde una descartada dentro de la familia: familia sin registro', async () => {
    const usuario = userEvent.setup();
    const analizar = vi.spyOn(api, 'analizar').mockReturnValue(new Promise(() => {}));
    render(<Ranking />);
    await calcularRanking(usuario);
    // Sin par actual no hay nada que sustituir: no hay diálogo.
    await usuario.click(
      screen.getByRole('button', { name: 'Analizar este par: SINT-UNI-01 / SINT-UNI-02' }),
    );
    expect(screen.queryByTestId('confirmar-analizar-fila')).not.toBeInTheDocument();
    await waitFor(() => expect(analizar).toHaveBeenCalledTimes(1));
    const cfg = esperado('descartada_en_familia');
    const enviado = analizar.mock.calls[0]![0];
    expect(enviado.analysis?.fdr_family).toEqual(cfg.analysis!.fdr_family);
    expect(enviado.analysis?.fdr_family?.pvalues).toHaveLength(18);
    expect(enviado.selection_record ?? null).toBeNull();
    expect(labStore.getState().registroSeleccion).toBeNull();
    expect(screen.getByTestId('fila-abierta')).toHaveTextContent(
      'con la división común del ranking y la familia del universo (m = 18).',
    );
  });

  it('«Analizar este par» desde una fuera de la familia: ni familia ni registro', async () => {
    const usuario = userEvent.setup();
    const analizar = vi.spyOn(api, 'analizar').mockReturnValue(new Promise(() => {}));
    render(<Ranking />);
    await calcularRanking(usuario);
    await usuario.click(
      screen.getByRole('button', { name: 'Analizar este par: SINT-UNI-02 / SINT-UNI-02X' }),
    );
    await waitFor(() => expect(analizar).toHaveBeenCalledTimes(1));
    const enviado = analizar.mock.calls[0]![0];
    expect(enviado.analysis?.fdr_family ?? null).toBeNull();
    expect(enviado.selection_record ?? null).toBeNull();
    expect(enviado.frozen_split).toEqual(esperado('descartada_fuera_de_familia').frozen_split);
    expect(labStore.getState().config.analysis.fdr_family ?? null).toBeNull();
    expect(screen.getByTestId('fila-abierta')).toHaveTextContent(
      'Este par quedó fuera de la familia del ranking (series colineales (el spread es casi constante)): se analiza con su familia propia (m = 2).',
    );
  });

  it('H33: los umbrales ajustados en X viajan en el ranking aunque el par sea Y', async () => {
    const usuario = userEvent.setup();
    const s = labStore.getState();
    labStore.setState((e) => ({
      par: {
        ...e.par,
        a: { provider: 'yahoo', symbol: 'KO' },
        b: { provider: 'yahoo', symbol: 'PEP' },
      },
    }));
    const plantilla: ThresholdTuningTemplate = {
      k_evaluated: 12,
      entry_values: [1.5, 2, 2.5],
      exit_values: [0, 0.5],
      stop_values: [3.5, 4],
      previous: { entry_z: 2, exit_z: 0.5, stop_z: 3.5 },
      evaluated_config_hash: 'hash-de-x',
      pair_key: 'yahoo:KO|yahoo:PEP',
      pair_label: 'KO / PEP',
    };
    s.aplicarRejilla(plantilla, { entry_z: 2.5, exit_z: 0.5, stop_z: 4 });
    labStore.getState().usarSerie('a', meta('XOM'));
    labStore.getState().usarSerie('b', meta('CVX'));
    expect(labStore.getState().par.a?.symbol).toBe('XOM');
    expect(labStore.getState().registroUmbrales?.pair_key).toBe('yahoo:KO|yahoo:PEP');

    render(<Ranking />);
    expect(screen.getByTestId('umbrales-de-rejilla')).toHaveTextContent('KO / PEP');
    const ranking = await calcularRanking(usuario);
    const peticion = ranking.mock.calls[0]![0];
    expect(peticion.threshold_tuning?.pair_key).toBe('yahoo:KO|yahoo:PEP');
    expect(peticion.threshold_tuning?.applied).toEqual({ entry_z: 2.5, exit_z: 0.5, stop_z: 4 });
    expect(peticion.strategy).toMatchObject({ entry_z: 2.5, exit_z: 0.5, stop_z: 4 });
    expect(peticion).not.toHaveProperty('include_test');
  });

  it('la petición no lleva la familia de un ranking anterior ni la dirección fijada', async () => {
    const usuario = userEvent.setup();
    labStore.setState((e) => ({
      config: {
        ...e.config,
        analysis: {
          direction: 'b_sobre_a',
          alpha_level: 0.1,
          fdr_family: { ranking_hash: 'x', pvalues: [0.1, 0.2, 0.3, 0.4] },
        },
      },
    }));
    render(<Ranking />);
    expect(screen.getByTestId('nota-direccion')).toBeInTheDocument();
    const ranking = await calcularRanking(usuario);
    const peticion = ranking.mock.calls[0]![0];
    expect(peticion.analysis).toEqual({ alpha_level: 0.1 });
    expect(peticion.weights).toEqual(RESULTADO.weights);
    expect(peticion.threshold_tuning).toBeNull();
  });

  it('sin validación no se puede calcular', () => {
    labStore.setState((e) => ({
      config: { ...e.config, analysis: { split: { train: 0.8, validation: 0, test: 0.2 } } },
    }));
    render(<Ranking />);
    expect(screen.getByTestId('bloqueo-ranking')).toHaveTextContent(
      'El ranking puntúa la validación',
    );
  });

  it('pesos: una suma distinta de 1 da error; otros pesos reordenan y se exportan', async () => {
    const usuario = userEvent.setup();
    const costosa = variante('SINT-UNI-01', 'SINT-UNI-08', { costes: 0, validacion: 1 });
    const barata = variante('SINT-UNI-06', 'SINT-UNI-08', { costes: 1, validacion: 0 });
    const resultado: RankingResult = { ...RESULTADO, rows: [costosa, barata] };
    const exportar = vi.spyOn(api, 'exportarRanking').mockResolvedValue({
      blob: new Blob(['zip']),
      nombre: 'SINTETICO_ranking_8fb31f3a.zip',
      tipo: 'application/zip',
    });
    render(<Ranking />);
    await calcularRanking(usuario, resultado);
    expect(filasVisibles()).toEqual([costosa.pair_key, barata.pair_key]);

    const costes = screen.getByLabelText('s₅ · Costes frente a σ_eq');
    await usuario.clear(costes);
    await usuario.type(costes, '0,05{Enter}');
    await usuario.click(screen.getByTestId('aplicar-pesos'));
    expect(screen.getByTestId('error-pesos')).toHaveTextContent(
      'Los pesos suman 0,95; deben sumar 1',
    );
    expect(filasVisibles()).toEqual([costosa.pair_key, barata.pair_key]);

    // costes 0,25 y validación 0: la barata pasa delante.
    await usuario.clear(costes);
    await usuario.type(costes, '0,25{Enter}');
    const validacion = screen.getByLabelText('s₆ · Resultado en validación (nunca en prueba)');
    await usuario.clear(validacion);
    await usuario.type(validacion, '0{Enter}');
    await usuario.click(screen.getByTestId('aplicar-pesos'));
    expect(screen.queryByTestId('error-pesos')).not.toBeInTheDocument();
    expect(filasVisibles()).toEqual([barata.pair_key, costosa.pair_key]);
    expect(screen.getByTestId('pesos-distintos')).toBeInTheDocument();

    await usuario.click(screen.getByTestId('descargar-ranking'));
    await waitFor(() => expect(exportar).toHaveBeenCalledTimes(1));
    expect(exportar.mock.calls[0]![0]).toBe(ID);
    expect(exportar.mock.calls[0]![1]).toEqual({
      weights: { ...RESULTADO.weights, costes: 0.25, validacion: 0 },
      excelEs: false,
    });
    expect(await screen.findByTestId('descarga-ranking')).toHaveTextContent(
      'SINTETICO_ranking_8fb31f3a.zip',
    );

    await usuario.click(screen.getByTestId('restaurar-pesos'));
    expect(filasVisibles()).toEqual([costosa.pair_key, barata.pair_key]);
    expect(screen.queryByTestId('pesos-distintos')).not.toBeInTheDocument();
  });

  it('H60: comparte el id del ranking que muestra con la pestaña 8 (y lo borra al desmontarse)', async () => {
    const usuario = userEvent.setup();
    const { unmount } = render(<Ranking />);
    expect(rankingVistoStore.getState().id).toBeNull();
    await calcularRanking(usuario);
    expect(rankingVistoStore.getState().id).toBe(ID);
    unmount();
    expect(rankingVistoStore.getState().id).toBeNull();
  });

  it('al cambiar el universo, el resultado anterior queda marcado como de otro universo', async () => {
    const usuario = userEvent.setup();
    render(<Ranking />);
    await calcularRanking(usuario);
    // Mismo universo: sin aviso.
    expect(screen.queryByTestId('ranking-universo-cambiado')).not.toBeInTheDocument();
    const simbolo = RESULTADO.config.series[2]!.ref.symbol;
    await usuario.click(screen.getByRole('checkbox', { name: new RegExp(`^${simbolo}`) }));
    expect(screen.getByTestId('contador-universo')).toHaveTextContent('4 series');
    const aviso = screen.getByTestId('ranking-universo-cambiado');
    expect(aviso).toHaveTextContent(
      `Este resultado se calculó con otro universo (5 series); el marcado ahora tiene 4 series (sin ${simbolo}). Vuelve a calcular el ranking`,
    );
    // Volver a marcarla: el resultado vuelve a ser del universo marcado.
    await usuario.click(screen.getByRole('checkbox', { name: new RegExp(`^${simbolo}`) }));
    expect(screen.queryByTestId('ranking-universo-cambiado')).not.toBeInTheDocument();
  });

  it('universo SINTÉTICO: compara con la verdad del generador tras el cálculo', async () => {
    const usuario = userEvent.setup();
    render(<Ranking />);
    await calcularRanking(usuario);
    const verdad = screen.getByTestId('verdad-generador');
    // B8: con un solo par, en singular.
    expect(verdad).toHaveTextContent('El generador construyó 1 par cointegrado; de él, 1 sale ✅');
    expect(verdad).toHaveTextContent(
      'Hay 1 par ✅ que no está cointegrado por construcción (un descubrimiento falso',
    );
    expect(verdad).toHaveTextContent('✅ puesto 1');
  });
});
