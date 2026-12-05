import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { LimiteError } from '@/components';
import { AVISO_EDUCATIVO } from '@/lib/estados';
import { labStore } from '@/store';

import { App } from './App';

/**
 * Revisión de operaciones de la fase 3: una excepción al renderizar una pestaña (p. ej.
 * POST /api/pairs/analyze respondiendo 200 con «{}») dejaba la página en blanco, sin el
 * aviso educativo obligatorio.
 */
const fallo = vi.hoisted(() => ({ activo: true }));

vi.mock('@/app/pestanas', async () => {
  const { PESTANAS } = await import('@/lib/pestanas');
  const componentes = Object.fromEntries(
    PESTANAS.map(({ id }) => [
      id,
      function PestanaFalsa() {
        if (id === 'cointegracion' && fallo.activo) {
          const analisis = {} as { analysis?: { status: string } };
          return <p>{analisis.analysis!.status}</p>;
        }
        return <p data-testid={`contenido-${id}`}>{id}</p>;
      },
    ]),
  );
  return { COMPONENTES_PESTANA: componentes };
});

beforeEach(() => {
  fallo.activo = true;
  window.location.hash = '#cointegracion';
  labStore.getState().reiniciar();
  labStore.setState({ iniciar: vi.fn(() => Promise.resolve()) });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.mocked(console.error).mockRestore();
});

describe('App: límite de errores por pestaña (G102)', () => {
  it('un error en una pestaña no deja la página en blanco', async () => {
    const usuario = userEvent.setup();
    render(<App />);
    const panel = screen.getByTestId('panel-cointegracion');
    const error = within(panel).getByTestId('error-pestana');
    expect(error).toHaveTextContent('Algo falló al mostrar «3. Cointegración y ranking»');
    expect(error).toHaveTextContent(/Detalle: .*status/);
    // La cabecera, el aviso educativo y las pestañas siguen ahí.
    expect(screen.getByTestId('aviso-educativo')).toHaveTextContent(AVISO_EDUCATIVO);
    expect(screen.getAllByRole('tab')).toHaveLength(9);
    act(() => {
      window.location.hash = '#universo';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(screen.getByTestId('contenido-universo')).toBeVisible();
    // «Volver a intentarlo» vuelve a montar la pestaña.
    act(() => {
      window.location.hash = '#cointegracion';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    fallo.activo = false;
    await usuario.click(within(panel).getByRole('button', { name: 'Volver a intentarlo' }));
    expect(within(panel).queryByTestId('error-pestana')).not.toBeInTheDocument();
    expect(within(panel).getByTestId('contenido-cointegracion')).toBeVisible();
  });
});

describe('LimiteError de toda la App', () => {
  it('si falla fuera de las pestañas, el mensaje lleva el aviso educativo', () => {
    function Rota(): never {
      throw new Error('fallo de la cabecera');
    }
    render(
      <LimiteError nombre="el laboratorio" aviso>
        <Rota />
      </LimiteError>,
    );
    expect(screen.getByTestId('aviso-educativo')).toHaveTextContent(AVISO_EDUCATIVO);
    expect(screen.getByTestId('error-pestana')).toHaveTextContent(
      'Algo falló al mostrar «el laboratorio»',
    );
  });
});
