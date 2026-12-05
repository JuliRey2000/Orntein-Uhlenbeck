import { act, render, screen } from '@testing-library/react';

import { labStore } from '@/store';

import { App } from './App';

/**
 * Revisión UX de la fase 3: cada cambio de pestaña volvía a renderizar TODAS las pestañas
 * montadas (≈1 s con CPU ×4 y el flujo completo). Se cuentan los renders de cada pestaña
 * con componentes de prueba en lugar de las pestañas reales.
 */
const renders = vi.hoisted(() => new Map<string, number>());

vi.mock('@/app/pestanas', async () => {
  const { PESTANAS } = await import('@/lib/pestanas');
  const componentes = Object.fromEntries(
    PESTANAS.map(({ id }) => [
      id,
      function PestanaFalsa() {
        renders.set(id, (renders.get(id) ?? 0) + 1);
        return <p data-testid={`contenido-${id}`}>{id}</p>;
      },
    ]),
  );
  return { COMPONENTES_PESTANA: componentes };
});

function ir(hash: string) {
  act(() => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
}

beforeEach(() => {
  renders.clear();
  window.location.hash = '';
  labStore.getState().reiniciar();
  labStore.setState({ iniciar: vi.fn(() => Promise.resolve()) });
});

describe('App: cambio de pestaña', () => {
  it('no vuelve a renderizar las pestañas ya montadas (G97)', () => {
    render(<App />);
    ir('#correlaciones');
    ir('#cointegracion');
    ir('#exportacion');
    expect(screen.getByTestId('contenido-exportacion')).toBeVisible();
    const antes = new Map(renders);
    // Ir y volver entre pestañas ya visitadas no renderiza ninguna de ellas.
    ir('#universo');
    ir('#cointegracion');
    ir('#exportacion');
    expect(renders).toEqual(antes);
    // Siguen montadas (conservan su estado) y solo la activa está visible.
    expect(screen.getByTestId('contenido-universo')).not.toBeVisible();
    expect(screen.getByTestId('contenido-exportacion')).toBeVisible();
  });
});
