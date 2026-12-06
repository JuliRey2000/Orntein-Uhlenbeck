import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { api, type JobAccepted, type SeriesMetaOut } from '@/api';
import { labStore } from '@/store';

import { Ranking } from './Ranking';

/** Metadatos de una serie de la caché. */
function meta(
  symbol: string,
  asset: Partial<SeriesMetaOut['asset']> = {},
  resto: Partial<Omit<SeriesMetaOut, 'asset'>> = {},
): SeriesMetaOut {
  return {
    asset: {
      symbol,
      name: `Activo ${symbol}`,
      asset_class: 'accion',
      currency: 'USD',
      provider: 'yahoo',
      executable: true,
      origin: 'REAL',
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
  } as SeriesMetaOut;
}

const GSPC = meta('^GSPC', {
  name: 'S&P 500 (índice)',
  asset_class: 'indice',
  executable: false,
  suggested_proxy: 'SPY',
});
const KO = meta('KO', { name: 'Coca-Cola' });

const ACEPTADO: JobAccepted = {
  job_id: 'trabajo-ranking',
  status: 'pendiente',
  status_url: '/api/jobs/trabajo-ranking',
  message: 'En cola',
};

beforeEach(() => {
  labStore.getState().reiniciar();
  vi.restoreAllMocks();
});

/** Lee la caché (^GSPC y KO), marca las dos y devuelve el espía del ranking. */
async function marcarIndiceYAccion(usuario: ReturnType<typeof userEvent.setup>) {
  const cache = vi.spyOn(api, 'cache').mockResolvedValue([GSPC, KO]);
  const ranking = vi.spyOn(api, 'rankingUniverso').mockResolvedValue(ACEPTADO);
  vi.spyOn(api, 'trabajo').mockReturnValue(new Promise(() => {}));
  render(<Ranking />);
  expect(cache).not.toHaveBeenCalled();
  await usuario.click(screen.getByTestId('ver-cache'));
  const lista = await screen.findByTestId('lista-candidatas');
  // La caché se añade SIN marcar: el alumno elige.
  expect(screen.getByTestId('contador-universo')).toHaveTextContent('0 series · 0 pares');
  await usuario.click(within(lista).getByRole('checkbox', { name: /\^GSPC/ }));
  await usuario.click(within(lista).getByRole('checkbox', { name: /KO/ }));
  expect(screen.getByTestId('contador-universo')).toHaveTextContent(
    '2 series · 1 par · m como máximo = 2 × 1 = 2',
  );
  return ranking;
}

describe('ElegirUniverso: series índice y proxy ejecutable (H31)', () => {
  it('el proxy sugerido aparece SIN marcar; sin proxy, aviso antes de lanzar y exec = null', async () => {
    const usuario = userEvent.setup();
    const ranking = await marcarIndiceYAccion(usuario);

    const operar = screen.getByTestId('operar-con-^GSPC');
    expect(operar).toHaveTextContent('No se puede operar directamente');
    const grupo = within(operar).getByRole('group', { name: /Operar con/ });
    const sinProxy = within(grupo).getByRole('radio', { name: /Sin proxy/ });
    const spy = within(grupo).getByRole('radio', { name: /SPY \(proxy sugerido/ });
    expect(sinProxy).toBeChecked();
    expect(spy).not.toBeChecked();
    // KO es ejecutable: no ofrece «Operar con».
    expect(screen.queryByTestId('operar-con-KO')).not.toBeInTheDocument();

    // El aviso sale ANTES de lanzar.
    expect(screen.getByTestId('aviso-sin-proxy')).toHaveTextContent(
      '1 serie sin instrumento ejecutable (^GSPC): sus pares saldrán descartados con PROXY_REQUERIDO (se analizan, pero no se simulan).',
    );
    expect(ranking).not.toHaveBeenCalled();

    await usuario.click(screen.getByTestId('calcular-ranking'));
    await waitFor(() => expect(ranking).toHaveBeenCalledTimes(1));
    const peticion = ranking.mock.calls[0]![0];
    expect(peticion.series).toEqual([
      {
        ref: {
          provider: 'yahoo',
          symbol: '^GSPC',
          snapshot_id: 'snap-^GSPC',
          start: '2015-01-01',
          end: '2024-12-31',
        },
        exec: null,
      },
      {
        ref: {
          provider: 'yahoo',
          symbol: 'KO',
          snapshot_id: 'snap-KO',
          start: '2015-01-01',
          end: '2024-12-31',
        },
        exec: null,
      },
    ]);
    expect(peticion).not.toHaveProperty('include_test');
  });

  it('al elegir el proxy, la petición lo lleva y el aviso desaparece', async () => {
    const usuario = userEvent.setup();
    const ranking = await marcarIndiceYAccion(usuario);
    const operar = screen.getByTestId('operar-con-^GSPC');
    await usuario.click(within(operar).getByRole('radio', { name: /SPY \(proxy sugerido/ }));
    expect(within(operar).getByRole('radio', { name: /SPY \(proxy sugerido/ })).toBeChecked();
    expect(screen.queryByTestId('aviso-sin-proxy')).not.toBeInTheDocument();
    // Volver a «Sin proxy» devuelve el aviso; y otra vez SPY.
    await usuario.click(within(operar).getByRole('radio', { name: /Sin proxy/ }));
    expect(screen.getByTestId('aviso-sin-proxy')).toBeInTheDocument();
    await usuario.click(within(operar).getByRole('radio', { name: /SPY \(proxy sugerido/ }));

    await usuario.click(screen.getByTestId('calcular-ranking'));
    await waitFor(() => expect(ranking).toHaveBeenCalledTimes(1));
    const peticion = ranking.mock.calls[0]![0];
    expect(peticion.series[0]!.exec).toEqual({
      provider: 'yahoo',
      symbol: 'SPY',
      start: '2015-01-01',
      end: '2024-12-31',
    });
    expect(peticion.series[1]!.exec).toBeNull();
    // Mientras se calcula, el universo no se puede cambiar.
    expect(within(operar).getByRole('group', { name: /Operar con/ })).toBeDisabled();
  });

  it('el ejecutable que el alumno ya eligió en el par actual se conserva', async () => {
    const usuario = userEvent.setup();
    const spyRef = { provider: 'yahoo', symbol: 'SPY', start: '2015-01-01', end: '2024-12-31' };
    labStore.setState((s) => ({
      par: {
        ...s.par,
        a: { provider: 'yahoo', symbol: '^GSPC' },
        b: { provider: 'yahoo', symbol: 'KO' },
        execA: spyRef,
      },
      series: { ...s.series, a: GSPC, b: KO },
    }));
    const ranking = vi.spyOn(api, 'rankingUniverso').mockResolvedValue(ACEPTADO);
    vi.spyOn(api, 'trabajo').mockReturnValue(new Promise(() => {}));
    render(<Ranking />);
    await usuario.click(screen.getByTestId('anadir-par-actual'));
    const operar = screen.getByTestId('operar-con-^GSPC');
    expect(
      within(operar).getByRole('radio', { name: /SPY \(el ejecutable que elegiste/ }),
    ).toBeChecked();
    expect(screen.queryByTestId('aviso-sin-proxy')).not.toBeInTheDocument();
    await usuario.click(screen.getByTestId('calcular-ranking'));
    await waitFor(() => expect(ranking).toHaveBeenCalledTimes(1));
    expect(ranking.mock.calls[0]![0].series[0]!.exec).toEqual(spyRef);
  });

  it('caché vacía y errores del universo', async () => {
    const usuario = userEvent.setup();
    vi.spyOn(api, 'cache').mockResolvedValue([]);
    render(<Ranking />);
    await usuario.click(screen.getByTestId('ver-cache'));
    expect(await screen.findByTestId('cache-vacia')).toHaveTextContent('La caché local está vacía');
    expect(screen.getByTestId('calcular-ranking')).toBeDisabled();
  });

  it('la misma serie con dos instantáneas no se puede marcar dos veces', async () => {
    const usuario = userEvent.setup();
    vi.spyOn(api, 'cache').mockResolvedValue([KO, meta('KO', {}, { snapshot_id: 'otra' })]);
    render(<Ranking />);
    await usuario.click(screen.getByTestId('ver-cache'));
    await usuario.click(await screen.findByRole('button', { name: 'Marcar todas' }));
    expect(screen.getByTestId('errores-universo')).toHaveTextContent(
      'KO está marcada 2 veces (instantáneas distintas): deja solo una.',
    );
    expect(screen.getByTestId('calcular-ranking')).toBeDisabled();
  });

  it('mezclar series SINTÉTICAS y reales lo avisa', async () => {
    const usuario = userEvent.setup();
    vi.spyOn(api, 'cache').mockResolvedValue([
      KO,
      meta('SINT-A', { provider: 'synthetic', origin: 'SINTETICO' }, { price_type: 'sintetico' }),
    ]);
    render(<Ranking />);
    await usuario.click(screen.getByTestId('ver-cache'));
    await usuario.click(await screen.findByRole('button', { name: 'Marcar todas' }));
    expect(screen.getByTestId('aviso-mezcla')).toHaveTextContent(
      'el ranking se marcará como SINTÉTICO',
    );
  });
});
