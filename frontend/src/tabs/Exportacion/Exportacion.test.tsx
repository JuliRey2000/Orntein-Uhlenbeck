import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { api, ApiError, type JobSummaryOut, type StudySummaryOut } from '@/api';
import type { RunConfig } from '@/api/schema';
import { fijarRankingVisto, labStore } from '@/store';
import analisis from '@/tabs/Cointegracion/fixtures/analisis-cointegrado.json';

import Exportacion from './index';

function estudioPrueba(cambios: Partial<StudySummaryOut>): StudySummaryOut {
  return {
    id: 'e1',
    name: 'Estudio KO-PEP',
    symbols: ['KO', 'PEP'],
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-01T10:00:00Z',
    test_viewed: false,
    contaminated: false,
    synthetic: false,
    data_origin: 'HISTORICO',
    ...cambios,
  };
}

function trabajoPrueba(cambios: Partial<JobSummaryOut>): JobSummaryOut {
  return {
    id: 'job-r1',
    kind: 'ranking',
    title: 'Ranking de 14 series: SINT-U01, SINT-U02, …',
    status: 'completado',
    progress: 1,
    message: 'Terminado',
    created_at: '2026-12-06T10:00:00Z',
    finished_at: '2026-12-06T10:00:30Z',
    synthetic: true,
    ...cambios,
  };
}

beforeEach(() => {
  labStore.getState().reiniciar();
  fijarRankingVisto(null);
  vi.restoreAllMocks();
  // GET /api/jobs (rankings exportables de la fase 4): vacío salvo que la prueba diga otra cosa.
  vi.spyOn(api, 'trabajos').mockResolvedValue([]);
  Object.assign(URL, {
    createObjectURL: vi.fn(() => 'blob:prueba'),
    revokeObjectURL: vi.fn(),
  });
});

describe('Exportación', () => {
  it('sin par ni estudios: estados vacíos y reproducción deshabilitada', async () => {
    vi.spyOn(api, 'estudios').mockResolvedValue([]);
    render(<Exportacion />);
    expect(screen.getByText('Primero elige un par en 1. Universo y datos')).toBeInTheDocument();
    expect(await screen.findByText('Todavía no hay estudios guardados')).toBeInTheDocument();
    const reproducir = screen.getByTestId('reproducir');
    expect(within(reproducir).getByText('Ningún archivo elegido')).toBeInTheDocument();
    expect(
      within(reproducir).getByRole('button', { name: 'Reproducir y ver el resumen' }),
    ).toBeDisabled();
    // Contenido de cada archivo y prefijo de los datos sintéticos.
    const contenido = screen.getByTestId('contenido-archivos');
    expect(contenido).toHaveTextContent('SINTETICO_');
    expect(contenido).toHaveTextContent('run_config.json');
  });

  it('estudios: estado de la prueba, etiqueta SINTÉTICO y ZIP con la opción Excel', async () => {
    const usuario = userEvent.setup();
    vi.spyOn(api, 'estudios').mockResolvedValue([
      estudioPrueba({}),
      estudioPrueba({
        id: 'e2',
        name: 'Estudio sintético',
        symbols: ['SINT-A', 'SINT-B'],
        synthetic: true,
        data_origin: 'SINTETICO',
        test_viewed: true,
        contaminated: true,
      }),
    ]);
    const exportar = vi.spyOn(api, 'exportarEstudio').mockResolvedValue({
      blob: new Blob(['PK'], { type: 'application/zip' }),
      nombre: 'SINTETICO_estudio.zip',
      tipo: 'application/zip',
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    render(<Exportacion />);
    const lista = await screen.findByTestId('estudios-exportables');
    const filaSint = (await within(lista).findByText('Estudio sintético')).closest('tr')!;
    expect(within(filaSint).getByText('SINTÉTICO')).toBeInTheDocument();
    expect(filaSint).toHaveTextContent('Ejecutada, contaminada');
    expect(filaSint).toHaveTextContent('2026-12-01');
    const filaHist = within(lista).getByText('Estudio KO-PEP').closest('tr')!;
    expect(filaHist).toHaveTextContent('No ejecutada (no se incluye)');
    expect(within(filaHist).queryByText('SINTÉTICO')).not.toBeInTheDocument();

    await usuario.click(within(lista).getByRole('checkbox', { name: /CSV para Excel en español/ }));
    await usuario.click(
      within(lista).getByRole('button', {
        name: 'Descargar el ZIP del estudio Estudio sintético',
      }),
    );
    expect(exportar).toHaveBeenCalledWith('e2', true, expect.anything());
    expect(await within(lista).findByTestId('zip-estudio-descargado')).toHaveTextContent(
      'SINTETICO_estudio.zip',
    );
  });

  it('instantáneas: el proveedor se muestra con su nombre legible, no «synthetic»', () => {
    // Conocido de la fase 3: la tabla mostraba «synthetic» tal cual.
    vi.spyOn(api, 'estudios').mockResolvedValue([]);
    const config = analisis.config as unknown as RunConfig;
    labStore.setState({
      par: { a: config.pair.a, b: config.pair.b, execA: null, execB: null },
      configFijada: config,
    });
    render(<Exportacion />);
    const tabla = screen.getByRole('table', {
      name: /Instantáneas de datos que fija la configuración/,
    });
    expect(within(tabla).getAllByText('Generador SINTÉTICO')).toHaveLength(2);
    expect(within(tabla).queryByText('synthetic')).not.toBeInTheDocument();
  });

  it('reproducción: explica el error de hash distinto', async () => {
    const usuario = userEvent.setup();
    vi.spyOn(api, 'estudios').mockResolvedValue([]);
    vi.spyOn(api, 'reproducirJson').mockRejectedValue(
      new ApiError('RUN_CONFIG_HASH_DISTINTO', 'El hash del archivo no coincide.', {
        status: 400,
      }),
    );
    render(<Exportacion />);
    const reproducir = screen.getByTestId('reproducir');
    const archivo = new File(['{"config_hash":"x"}'], 'run_config.json', {
      type: 'application/json',
    });
    await usuario.upload(within(reproducir).getByTestId('entrada-run-config'), archivo);
    expect(reproducir).toHaveTextContent(/Elegido: run_config\.json \(19 B\)/);
    await usuario.click(
      within(reproducir).getByRole('button', { name: 'Reproducir y ver el resumen' }),
    );
    expect(
      await within(reproducir).findByText('No se pudo reproducir el archivo'),
    ).toBeInTheDocument();
    expect(within(reproducir).getByText(/El hash del archivo no coincide/)).toBeInTheDocument();
  });

  it('fase 4: rankings terminados con su ZIP, sin otros tipos de trabajo', async () => {
    const usuario = userEvent.setup();
    vi.spyOn(api, 'estudios').mockResolvedValue([]);
    vi.spyOn(api, 'trabajos').mockResolvedValue([
      trabajoPrueba({}),
      trabajoPrueba({ id: 'job-c1', kind: 'comparacion', title: 'Comparación de 3 pares' }),
      trabajoPrueba({ id: 'job-r2', status: 'error', title: 'Ranking con error' }),
    ]);
    const exportar = vi.spyOn(api, 'exportarRanking').mockResolvedValue({
      blob: new Blob(['PK'], { type: 'application/zip' }),
      nombre: 'SINTETICO_ranking_0123abcd.zip',
      tipo: 'application/zip',
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    render(<Exportacion />);
    expect(
      screen.getByRole('heading', { name: 'Resultados de ranking, avance y rejilla' }),
    ).toBeInTheDocument();
    const rankings = screen.getByTestId('rankings-exportables');
    const filas = await within(rankings).findAllByTestId('ranking-exportable');
    expect(filas).toHaveLength(1);
    expect(filas[0]).toHaveTextContent('Ranking de 14 series');
    expect(within(filas[0]!).getByText('SINTÉTICO')).toBeInTheDocument();
    expect(rankings).not.toHaveTextContent('Comparación de 3 pares');
    expect(rankings).not.toHaveTextContent('Ranking con error');

    await usuario.click(
      screen.getByRole('checkbox', { name: /CSV para Excel en español \(ranking y avance\)/ }),
    );
    await usuario.click(
      within(filas[0]!).getByRole('button', {
        name: /^Descargar el ZIP del ranking: Ranking de 14/,
      }),
    );
    expect(exportar).toHaveBeenCalledWith('job-r1', { excelEs: true }, expect.anything());
    expect(await within(rankings).findByTestId('zip-ranking-descargado')).toHaveTextContent(
      'SINTETICO_ranking_0123abcd.zip',
    );
  });

  it('fase 4 (H60): dos rankings del mismo universo se distinguen por su hash y se marca el de la pestaña 3', async () => {
    vi.spyOn(api, 'estudios').mockResolvedValue([]);
    vi.spyOn(api, 'trabajos').mockResolvedValue([
      trabajoPrueba({
        id: 'job-r2',
        detail: 'ranking 9f8e7d6c · 4 pares clasificados de 91 · m = 182',
      }),
      trabajoPrueba({ detail: 'ranking 0123abcd · 5 pares clasificados de 91 · m = 182' }),
      trabajoPrueba({ id: 'job-r3abcdef0', detail: null }),
    ]);
    fijarRankingVisto('job-r1');
    render(<Exportacion />);
    const rankings = screen.getByTestId('rankings-exportables');
    const filas = await within(rankings).findAllByTestId('ranking-exportable');
    expect(filas).toHaveLength(3);
    // Mismo título; el resumen del servidor los distingue (antes eran idénticas).
    expect(filas.map((f) => within(f).getByTestId('detalle-ranking').textContent)).toEqual([
      'ranking 9f8e7d6c · 4 pares clasificados de 91 · m = 182',
      'ranking 0123abcd · 5 pares clasificados de 91 · m = 182',
      'trabajo job-r3ab',
    ]);
    expect(within(filas[0]!).queryByTestId('ranking-visto')).not.toBeInTheDocument();
    expect(within(filas[1]!).getByTestId('ranking-visto')).toHaveTextContent(
      'el que ves en «3. Cointegración»',
    );
    expect(
      within(filas[1]!).getByRole('button', {
        name: 'Descargar el ZIP del ranking: Ranking de 14 series: SINT-U01, SINT-U02, … (ranking 0123abcd · 5 pares clasificados de 91 · m = 182)',
      }),
    ).toBeInTheDocument();
    // Al cambiar el ranking de la pestaña 3, la marca lo sigue.
    act(() => fijarRankingVisto('job-r2'));
    expect(within(filas[0]!).getByTestId('ranking-visto')).toBeInTheDocument();
    expect(within(filas[1]!).queryByTestId('ranking-visto')).not.toBeInTheDocument();
  });

  it('fase 4: al volver a la pestaña 8 la lista de rankings se consulta de nuevo', async () => {
    vi.spyOn(api, 'estudios').mockResolvedValue([]);
    const trabajos = vi
      .spyOn(api, 'trabajos')
      .mockResolvedValueOnce([])
      .mockResolvedValue([trabajoPrueba({})]);
    const irA = (hash: string) =>
      act(() => {
        window.location.hash = hash;
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      });
    try {
      irA('#exportacion');
      render(<Exportacion />);
      const rankings = screen.getByTestId('rankings-exportables');
      expect(await within(rankings).findByTestId('sin-rankings')).toBeInTheDocument();
      expect(trabajos).toHaveBeenCalledTimes(1);
      // Salir de la pestaña (sigue montada) no consulta nada.
      irA('#cointegracion');
      expect(trabajos).toHaveBeenCalledTimes(1);
      // Volver: el ranking calculado entretanto aparece sin pulsar «Recargar».
      irA('#exportacion');
      expect(await within(rankings).findByTestId('ranking-exportable')).toHaveTextContent(
        'Ranking de 14 series',
      );
      expect(trabajos).toHaveBeenCalledTimes(2);
    } finally {
      irA('');
    }
  });

  it('fase 4: un ranking que ya no está en memoria explica cómo reproducirlo', async () => {
    const usuario = userEvent.setup();
    vi.spyOn(api, 'estudios').mockResolvedValue([]);
    vi.spyOn(api, 'trabajos').mockResolvedValue([trabajoPrueba({ synthetic: false })]);
    vi.spyOn(api, 'exportarRanking').mockRejectedValue(
      new ApiError('TRABAJO_NO_ENCONTRADO', 'El trabajo job-r1 no existe.', { status: 404 }),
    );
    render(<Exportacion />);
    const rankings = screen.getByTestId('rankings-exportables');
    const fila = await within(rankings).findByTestId('ranking-exportable');
    expect(within(fila).queryByText('SINTÉTICO')).not.toBeInTheDocument();
    await usuario.click(within(fila).getByRole('button', { name: /Descargar el ZIP del ranking/ }));
    expect(await within(rankings).findByTestId('ranking-no-encontrado')).toHaveTextContent(
      'ranking_config.json',
    );
  });

  it('fase 4: sin rankings ni configuración fijada, lo dice; la rejilla sin procedencia', async () => {
    vi.spyOn(api, 'estudios').mockResolvedValue([]);
    render(<Exportacion />);
    expect(await screen.findByTestId('sin-rankings')).toHaveTextContent(
      'No hay rankings terminados',
    );
    expect(screen.getByTestId('avance-sin-config')).toBeInTheDocument();
    expect(screen.getByTestId('sin-procedencia')).toHaveTextContent('threshold_tuning');
    // Tabla de archivos de la fase 4, aparte de la de los seis archivos del par.
    const tabla = screen.getByRole('table', {
      name: /Archivos de ranking, avance, recalibración y rejilla/,
    });
    expect(tabla).toHaveTextContent('familia_fdr.csv');
    expect(tabla).toHaveTextContent('ventanas.csv');
    expect(tabla).toHaveTextContent('rebalanceos.csv');
    expect(screen.getByTestId('contenido-archivos')).not.toHaveTextContent('familia_fdr.csv');
  });

  it('fase 4: ZIP del avance de la configuración fijada, sin include_test', async () => {
    const usuario = userEvent.setup();
    vi.spyOn(api, 'estudios').mockResolvedValue([]);
    const config = analisis.config as unknown as RunConfig;
    labStore.setState({
      par: { a: config.pair.a, b: config.pair.b, execA: null, execB: null },
      configFijada: config,
    });
    const exportar = vi.spyOn(api, 'exportarAvance').mockResolvedValue({
      blob: new Blob(['PK'], { type: 'application/zip' }),
      nombre: 'SINTETICO_avance_SINT-A_SINT-B.zip',
      tipo: 'application/zip',
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    render(<Exportacion />);
    const avance = screen.getByTestId('avance-exportable');
    expect(within(avance).getAllByText('SINTÉTICO').length).toBeGreaterThan(0);
    expect(avance).toHaveTextContent('No es la prueba');
    await usuario.click(
      within(avance).getByRole('button', { name: 'Descargar el ZIP del avance por ventanas' }),
    );
    expect(exportar).toHaveBeenCalledWith(config, false, expect.anything());
    expect(config.include_test).not.toBe(true);
    expect(await within(avance).findByTestId('zip-avance-descargado')).toHaveTextContent(
      'SINTETICO_avance_SINT-A_SINT-B.zip',
    );
  });

  it('fase 4: con β recalibrado no ofrece el avance y explica por qué', async () => {
    vi.spyOn(api, 'estudios').mockResolvedValue([]);
    const base = analisis.config as unknown as RunConfig;
    const config = {
      ...base,
      strategy: { ...base.strategy, beta_recalibration: { window: 252, every: 21 } },
    } as RunConfig;
    const exportar = vi.spyOn(api, 'exportarAvance');
    labStore.setState({
      par: { a: config.pair.a, b: config.pair.b, execA: null, execB: null },
      configFijada: config,
    });
    render(<Exportacion />);
    const avance = screen.getByTestId('avance-exportable');
    expect(within(avance).getByTestId('avance-no-exportable')).toHaveTextContent(
      'RECALIBRACION_NO_DISPONIBLE_EN_AVANCE',
    );
    expect(
      within(avance).queryByRole('button', { name: /Descargar el ZIP del avance/ }),
    ).not.toBeInTheDocument();
    expect(exportar).not.toHaveBeenCalled();
    expect(await screen.findByTestId('sin-rankings')).toBeInTheDocument();
  });

  it('fase 4: muestra la procedencia de los umbrales elegidos en la rejilla', async () => {
    vi.spyOn(api, 'estudios').mockResolvedValue([]);
    const celda = (e: number, s: number) => ({ entry_z: e, exit_z: s, stop_z: 3.5 });
    labStore.setState({
      registroUmbrales: {
        k_evaluated: 20,
        entry_values: [1.5, 1.75, 2, 2.25, 2.5],
        exit_values: [0, 0.25, 0.5, 0.75],
        stop_values: null,
        chosen: celda(2.25, 0.25),
        previous: celda(2, 0.5),
        applied: celda(2.25, 0.25),
        evaluated_config_hash: 'abc',
        pair_key: 'synthetic:SINT-A|synthetic:SINT-B',
        pair_label: 'SINT-A/SINT-B',
        edited_after: true,
      },
    });
    render(<Exportacion />);
    const actual = screen.getByTestId('procedencia-actual');
    expect(actual).toHaveTextContent('SINT-A/SINT-B');
    expect(actual).toHaveTextContent('K = 20');
    expect(actual).toHaveTextContent('entrada ±2,25');
    expect(actual).toHaveTextContent('editados a mano después');
    expect(await screen.findByTestId('sin-rankings')).toBeInTheDocument();
  });
});
