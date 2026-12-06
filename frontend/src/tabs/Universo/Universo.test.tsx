import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ApiError, api } from '@/api';
import type {
  AssetMetadataOut,
  ExampleOut,
  ProviderOut,
  SeriesMetaOut,
  SeriesRefIn,
  ValidationOut,
} from '@/api/schema';
import { labStore } from '@/store';

import Universo from './index';
import { hoyIso } from './utilidades';

const PROVEEDORES: ProviderOut[] = [
  {
    name: 'yahoo',
    label: 'Yahoo Finance',
    description: 'Precios diarios ajustados.',
    kind: 'en_linea',
    is_default: true,
    synthetic: false,
    notices: ['Datos con fines educativos.'],
  },
  {
    name: 'synthetic',
    label: 'Generador SINTÉTICO',
    description: 'Pares con relación conocida.',
    kind: 'sintetico',
    is_default: false,
    synthetic: true,
  },
];

const EJEMPLOS: ExampleOut[] = [
  {
    key: 'ko_pep',
    provider: 'yahoo',
    symbol_a: 'KO',
    symbol_b: 'PEP',
    title: 'Coca-Cola y PepsiCo',
    description: 'Dos empresas del mismo sector.',
  },
];

function meta(
  symbol: string,
  asset: Partial<SeriesMetaOut['asset']> = {},
  extra: Partial<SeriesMetaOut> = {},
): SeriesMetaOut {
  return {
    asset: {
      symbol,
      name: symbol,
      asset_class: 'accion',
      currency: 'USD',
      provider: 'yahoo',
      ...asset,
    },
    price_type: 'cierre_ajustado',
    snapshot_id: `snap-${symbol}`,
    n_obs: 1500,
    coverage_start: '2015-01-02',
    coverage_end: '2020-12-31',
    requested_start: '2015-01-01',
    requested_end: '2020-12-31',
    ...extra,
  };
}

function ref(m: SeriesMetaOut): SeriesRefIn {
  return {
    provider: m.asset.provider,
    symbol: m.asset.symbol,
    snapshot_id: m.snapshot_id,
    start: m.requested_start,
    end: m.requested_end,
  };
}

/** Fija A y B con sus metadatos (sin pasar por la API). */
function fijarPar(a: SeriesMetaOut, b: SeriesMetaOut) {
  labStore.setState((s) => ({
    par: { ...s.par, a: ref(a), b: ref(b) },
    series: { ...s.series, a, b },
  }));
}

const validar = vi.fn(() => Promise.resolve(null));

beforeAll(() => {
  // jsdom no implementa scrollIntoView (los botones «Ir a…» desplazan la página).
  Element.prototype.scrollIntoView = vi.fn();
});

beforeEach(() => {
  labStore.getState().reiniciar();
  validar.mockClear();
  labStore.setState({ proveedores: PROVEEDORES, ejemplos: EJEMPLOS, validar });
});

describe('Universo y datos', () => {
  it('sin par: proveedores, estado vacío y ejemplos que no se dan por cointegrados', () => {
    render(<Universo />);
    const lista = screen.getByTestId('lista-proveedores');
    expect(lista).toHaveTextContent('Yahoo Finance');
    expect(lista).toHaveTextContent('Generador SINTÉTICO');
    expect(screen.getByTestId('par-vacio')).toBeInTheDocument();
    expect(screen.getByTestId('panel-ejemplos')).toHaveTextContent(
      'Ningún ejemplo se da por cointegrado',
    );
    expect(
      screen.getByText('El informe aparece cuando el par tiene sus dos series (A y B).'),
    ).toBeInTheDocument();
    expect(validar).not.toHaveBeenCalled();
  });

  it('carga un ejemplo con el rango elegido y, sin red, sugiere caché, CSV o SINTÉTICOS', async () => {
    const usuario = userEvent.setup();
    const cargarPar = vi.fn(() => {
      labStore.setState((s) => ({
        operaciones: {
          ...s.operaciones,
          cargar: {
            cargando: false,
            error: new ApiError('ERROR_RED', 'No se pudo conectar con Yahoo Finance.', {
              status: 503,
            }),
          },
        },
      }));
      return Promise.resolve(null);
    });
    labStore.setState({ cargarPar });
    render(<Universo />);
    await usuario.click(
      screen.getByRole('button', { name: 'Cargar el par de ejemplo Coca-Cola y PepsiCo' }),
    );
    expect(cargarPar).toHaveBeenCalledWith({
      provider: 'yahoo',
      symbolA: 'KO',
      symbolB: 'PEP',
      start: '2015-01-01',
      end: hoyIso(),
    });
    const panel = screen.getByTestId('panel-ejemplos');
    expect(panel).toHaveTextContent('No se pudo conectar con Yahoo Finance.');
    await usuario.click(within(panel).getByRole('button', { name: 'Generar un par SINTÉTICO' }));
    expect(screen.getByTestId('panel-sintetico')).toBeInTheDocument();
  });

  it('genera un par SINTÉTICO con escenario y semilla', async () => {
    const usuario = userEvent.setup();
    const generarSintetico = vi.fn(() => Promise.resolve(null));
    labStore.setState({ generarSintetico });
    render(<Universo />);
    const boton = screen.getByRole('button', { name: /Generar/ });
    expect(boton).toHaveAttribute('aria-pressed', 'false');
    await usuario.click(boton);
    expect(boton).toHaveAttribute('aria-pressed', 'true');
    await usuario.click(screen.getByRole('button', { name: 'Generar par SINTÉTICO' }));
    expect(generarSintetico).toHaveBeenCalledWith({ scenario: 'cointegrado', seed: 7 });
  });

  it('con un índice sugiere el proxy sin aplicarlo y deja elegir qué se opera', async () => {
    const usuario = userEvent.setup();
    const cargarSerie = vi.fn(() => Promise.resolve(null));
    labStore.setState({ cargarSerie });
    fijarPar(
      meta('^GSPC', { asset_class: 'indice', executable: false, suggested_proxy: 'SPY' }),
      meta('GLD', { asset_class: 'etf' }),
    );
    render(<Universo />);
    expect(validar).toHaveBeenCalledTimes(1);
    const analizaOpera = screen.getByTestId('analiza-opera');
    expect(analizaOpera).toHaveTextContent('^GSPC');
    expect(analizaOpera).toHaveTextContent('sin elegir (simulación bloqueada)');
    const proxy = screen.getByTestId('proxy-a');
    expect(proxy).toHaveTextContent('Sugerencia: SPY');
    // El modo (a), analizar y operar el proxy, está preseleccionado; nada se carga solo.
    expect(within(proxy).getByRole('radio', { name: /Analizar y operar el proxy/ })).toBeChecked();
    expect(cargarSerie).not.toHaveBeenCalled();
    await usuario.click(within(proxy).getByRole('radio', { name: /Analizar el índice/ }));
    await usuario.click(within(proxy).getByRole('button', { name: 'Operar A con SPY' }));
    expect(cargarSerie).toHaveBeenCalledWith('execA', {
      provider: 'yahoo',
      symbol: 'SPY',
      start: '2015-01-01',
      end: '2020-12-31',
    });
  });

  it('una serie ejecutable operada con otro instrumento avisa del riesgo de base (G117)', () => {
    // Revisión de la fase 3 (ronda 4): con un ejecutable en una pierna que ya era ejecutable
    // solo quedaba «proxy elegido», sin el aviso del riesgo de base.
    const spy = meta('SPY', { asset_class: 'etf' });
    fijarPar(meta('OTRAACCION'), meta('GLD', { asset_class: 'etf' }));
    labStore.setState((s) => ({
      par: { ...s.par, execA: ref(spy) },
      series: { ...s.series, execA: spy },
    }));
    render(<Universo />);
    const pierna = screen.getByTestId('ejecutable-a');
    expect(pierna).toHaveTextContent('Pierna A: se analiza una serie y se opera otra');
    expect(pierna).toHaveTextContent(
      'Se analiza OTRAACCION y se opera SPY (elegido por ti). La señal sale de una serie y el PnL de otra: hay riesgo de base.',
    );
    expect(within(pierna).getByRole('button', { name: 'Quitar el ejecutable de A' })).toBeVisible();
    expect(screen.queryByTestId('ejecutable-b')).not.toBeInTheDocument();
  });

  it('valida el par una vez y muestra el bloqueo con «⛔ Datos insuficientes»', () => {
    const a = meta('KO');
    const b = meta('SAN.MC', { currency: 'EUR' });
    const informe: ValidationOut = {
      series: [
        { symbol: 'KO', n_raw: 300, n_clean: 300 },
        { symbol: 'SAN.MC', n_raw: 300, n_clean: 298, missing_values: 2 },
      ],
      calendar: 'bolsa',
      n_aligned: 290,
      n_train_estimate: 174,
      min_train_obs: 500,
      currency_mismatch: true,
      insufficient_data: true,
      blocked: true,
      issues: [
        {
          code: 'MONEDA_DISTINTA',
          severity: 'error',
          message: 'KO cotiza en USD y SAN.MC en EUR.',
        },
      ],
      status_message: 'El análisis está bloqueado por los datos.',
      series_meta: [a, b],
    };
    fijarPar(a, b);
    const { rerender } = render(<Universo />);
    act(() => labStore.setState({ validacion: informe }));
    rerender(<Universo />);
    expect(validar).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('resumen-validacion')).toHaveTextContent(
      'El análisis está bloqueado por los datos.',
    );
    const seccion = screen.getByTestId('informe-validacion');
    expect(seccion).toHaveTextContent('Datos insuficientes');
    expect(seccion.querySelector('[data-comprobacion="moneda"]')).toHaveAttribute(
      'data-tono',
      'bloqueo',
    );
    expect(seccion.querySelector('[data-comprobacion="minimo"]')).toHaveAttribute(
      'data-tono',
      'bloqueo',
    );
    expect(seccion.querySelector('[data-comprobacion="faltantes"]')).toHaveTextContent(
      '2 precios faltantes: se eliminan, nunca se rellenan.',
    );
    expect(seccion).toHaveTextContent('KO cotiza en USD y SAN.MC en EUR.');
  });

  it('busca un activo y muestra el proxy SUGERIDO de un índice sin aplicarlo', async () => {
    const usuario = userEvent.setup();
    const indice = meta('^GSPC', {
      name: 'S&P 500',
      asset_class: 'indice',
      executable: false,
      suggested_proxy: 'SPY',
    }).asset;
    const buscar = vi.spyOn(api, 'buscarActivos').mockResolvedValue([indice]);
    const metadatos: AssetMetadataOut = {
      asset: indice,
      requires_proxy: true,
      proxy: {
        reference: '^GSPC',
        name: 'S&P 500',
        proxy: 'SPY',
        note: 'ETF que replica el índice.',
      },
      synthetic: false,
      note: 'Índice: no se puede operar directamente.',
    };
    const verMeta = vi.spyOn(api, 'metadatosActivo').mockResolvedValue(metadatos);
    const cargarSerie = vi.fn(() => Promise.resolve(null));
    labStore.setState({ cargarSerie });
    render(<Universo />);
    await usuario.click(screen.getByRole('button', { name: 'Buscar y cargar' }));
    const busqueda = screen.getByRole('search', { name: 'Buscar activos' });
    await usuario.type(within(busqueda).getByRole('textbox'), 'gspc');
    await usuario.click(within(busqueda).getByRole('button', { name: 'Buscar' }));
    expect(buscar).toHaveBeenCalledWith('gspc', 'yahoo', expect.anything());
    await usuario.click(await screen.findByRole('button', { name: 'Ver metadatos de ^GSPC' }));
    expect(verMeta).toHaveBeenCalledWith('^GSPC', 'yahoo', expect.anything());
    const ficha = (await screen.findByTestId('ficha-metadatos')).parentElement!;
    expect(ficha).toHaveTextContent('No es ejecutable');
    expect(ficha).toHaveTextContent('Sugerencia: SPY');
    expect(ficha).toHaveTextContent('Nada se sustituye en silencio');
    // Elegir el proxy solo rellena el formulario; nada se descarga sin pedirlo.
    await usuario.click(within(ficha).getByRole('button', { name: 'Poner el proxy SPY en A' }));
    expect(screen.getByRole('textbox', { name: 'Símbolo A' })).toHaveValue('SPY');
    expect(cargarSerie).not.toHaveBeenCalled();
  });

  it('explica el error 413 del CSV con el mensaje de la API', async () => {
    const usuario = userEvent.setup();
    labStore.setState((s) => ({
      operaciones: {
        ...s.operaciones,
        csv: {
          cargando: false,
          error: new ApiError('ARCHIVO_DEMASIADO_GRANDE', 'El archivo supera el límite de 5 MB.', {
            status: 413,
          }),
        },
      },
    }));
    render(<Universo />);
    await usuario.click(screen.getByRole('button', { name: 'Subir un CSV' }));
    const panel = screen.getByTestId('panel-csv');
    expect(panel).toHaveTextContent('El archivo supera el límite de 5 MB.');
    expect(panel).toHaveTextContent('¿Por qué es demasiado grande?');
  });

  it('el selector del CSV está en español: sin la entrada nativa visible («Choose File»)', async () => {
    const usuario = userEvent.setup();
    render(<Universo />);
    await usuario.click(screen.getByRole('button', { name: 'Subir un CSV' }));
    const panel = screen.getByTestId('panel-csv');
    const nativa = within(panel).getByTestId('entrada-csv');
    // Oculta y fuera del orden de tabulación: su texto depende del idioma del navegador (G65).
    expect(nativa).toHaveAttribute('aria-hidden', 'true');
    expect(nativa).toHaveAttribute('tabindex', '-1');
    expect(nativa).toHaveClass('sr-only');
    expect(
      within(panel).getByRole('button', { name: 'Elegir archivo…' }),
    ).toHaveAccessibleDescription('Archivo CSV');
    expect(panel).toHaveTextContent('Ningún archivo elegido');
    await usuario.upload(nativa, new File(['date,close\n'], 'acme.csv', { type: 'text/csv' }));
    expect(panel).toHaveTextContent('Elegido: acme.csv');
    expect(within(panel).getByRole('button', { name: 'Elegir otro archivo…' })).toBeInTheDocument();
  });
});
