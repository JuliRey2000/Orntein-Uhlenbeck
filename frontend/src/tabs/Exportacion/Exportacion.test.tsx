import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { api, ApiError, type StudySummaryOut } from '@/api';
import type { RunConfig } from '@/api/schema';
import { labStore } from '@/store';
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

beforeEach(() => {
  labStore.getState().reiniciar();
  vi.restoreAllMocks();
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
});
