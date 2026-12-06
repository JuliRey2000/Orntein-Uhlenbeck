import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { AnalysisOut } from '@/api/schema';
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
    // El detalle se describe en español; el mensaje del navegador (en inglés) queda plegado
    // (revisión de la fase 3, ronda 4; G120).
    expect(within(error).getByTestId('detalle-error')).toHaveTextContent(
      'Qué falló: un dato no tenía la forma que la interfaz esperaba',
    );
    expect(within(error).getByTestId('detalle-error')).not.toHaveTextContent(/reading|undefined/);
    const tecnico = within(error).getByText(/^TypeError: .*status/);
    expect(tecnico).toHaveAttribute('lang', 'en');
    expect(tecnico.closest('details')).not.toHaveAttribute('open');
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

describe('App: foco del teclado al reintentar (G122)', () => {
  it('si el reintento de una pestaña vuelve a fallar, el foco queda en el nuevo «Volver a intentarlo»', async () => {
    // Revisión de la fase 3 (ronda 4): con un fallo que se repite, el foco caía en <body>
    // tras pulsar Enter en «Volver a intentarlo» (WCAG 2.4.3).
    const usuario = userEvent.setup();
    render(<App />);
    const panel = screen.getByTestId('panel-cointegracion');
    within(panel).getByRole('button', { name: 'Volver a intentarlo' }).focus();
    await usuario.keyboard('{Enter}');
    const boton = within(panel).getByRole('button', { name: 'Volver a intentarlo' });
    expect(within(panel).getByTestId('error-pestana')).toBeInTheDocument();
    expect(document.activeElement).toBe(boton);
    // Y si el siguiente reintento sale bien, el foco no se pierde (G120).
    fallo.activo = false;
    await usuario.keyboard('{Enter}');
    expect(within(panel).getByTestId('contenido-cointegracion')).toBeVisible();
    expect(document.activeElement).not.toBe(document.body);
  });
});

describe('App: límites de la cabecera y del panel lateral (G110)', () => {
  it('un análisis con una forma inesperada no tapa el aviso ni las pestañas', async () => {
    // Revisión de la fase 3 (ronda 2): con /api/pairs/analyze respondiendo «{}», la cabecera
    // fallaba (TypeError reading 'status'), saltaba el límite de toda la App y no quedaba
    // ninguna pestaña.
    fallo.activo = false;
    const usuario = userEvent.setup();
    labStore.setState({
      par: {
        a: { provider: 'synthetic', symbol: 'SINT-A' },
        b: { provider: 'synthetic', symbol: 'SINT-B' },
        execA: null,
        execB: null,
      },
      analisis: {} as AnalysisOut,
    });
    render(<App />);
    const error = screen.getByTestId('error-zona');
    expect(error).toHaveTextContent('Algo falló al mostrar la cabecera');
    expect(error).not.toHaveTextContent('otra pestaña');
    expect(screen.queryByTestId('error-raiz')).not.toBeInTheDocument();
    expect(screen.getByTestId('aviso-educativo')).toHaveTextContent(AVISO_EDUCATIVO);
    expect(screen.getAllByRole('tab')).toHaveLength(9);
    expect(screen.getByTestId('contenido-cointegracion')).toBeVisible();
    // «Volver a intentarlo» borra el análisis que la rompía (G114) y la vuelve a mostrar.
    await usuario.click(within(error).getByRole('button', { name: 'Volver a intentarlo' }));
    expect(screen.queryByTestId('error-zona')).not.toBeInTheDocument();
    expect(screen.getByTestId('cabecera-par')).toHaveTextContent('SINT-A / SINT-B');
    expect(labStore.getState().analisis).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('main'));
  });

  it('panel lateral: el texto no dice dónde están las pestañas y reintentar no repite el fallo', async () => {
    // Revisión de la fase 3 (ronda 3): el panel decía «Las pestañas siguen funcionando
    // debajo» (en escritorio están al lado) y su «Volver a intentarlo» volvía a dibujar con
    // el mismo análisis, así que el error seguía ahí.
    fallo.activo = false;
    const usuario = userEvent.setup();
    const par = {
      a: { provider: 'synthetic', symbol: 'SINT-A' },
      b: { provider: 'synthetic', symbol: 'SINT-B' },
      execA: null,
      execB: null,
    };
    labStore.setState({
      par,
      analisis: {
        config: { pair: {} },
        analysis: { status: 'evidencia', discard_reasons: 'x' },
      } as unknown as AnalysisOut,
    });
    render(<App />);
    const error = screen.getByTestId('error-zona');
    expect(error).toHaveTextContent(
      'Algo falló al mostrar el panel «¿Por qué se descartó este par?»',
    );
    expect(error).not.toHaveTextContent('debajo');
    expect(error).toHaveTextContent('El aviso educativo y las pestañas siguen funcionando.');
    expect(error).toHaveTextContent('«Volver a intentarlo» borra el último análisis y el backtest');
    // La cabecera (que no lee las razones) sigue bien.
    expect(screen.getByTestId('cabecera-par')).toHaveTextContent('SINT-A / SINT-B');
    // Con el teclado: el foco no cae en <body> al desaparecer el panel (G120).
    const boton = within(error).getByRole('button', { name: 'Volver a intentarlo' });
    boton.focus();
    await usuario.keyboard('{Enter}');
    expect(screen.queryByTestId('error-zona')).not.toBeInTheDocument();
    expect(labStore.getState().analisis).toBeNull();
    expect(labStore.getState().par).toEqual(par);
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(screen.getByRole('main'));
  });
});

describe('LimiteError de una zona', () => {
  it('sin una forma de vaciar lo que falla no ofrece «Volver a intentarlo»', () => {
    function Rota(): never {
      throw new Error('dato roto');
    }
    render(
      <LimiteError ambito="zona" nombre="la zona">
        <Rota />
      </LimiteError>,
    );
    const error = screen.getByTestId('error-zona');
    expect(error).toHaveTextContent('Volver a dibujarla con los mismos datos fallaría igual');
    expect(within(error).getByTestId('detalle-error')).toHaveTextContent(
      'Qué falló: un error interno de la interfaz.',
    );
    expect(within(error).queryByRole('button', { name: 'Volver a intentarlo' })).toBeNull();
    expect(within(error).getByRole('button', { name: 'Recargar la página' })).toBeVisible();
  });
});

describe('LimiteError de toda la App', () => {
  it('lleva el aviso educativo, no promete otras pestañas y al reintentar vacía el estado', async () => {
    const usuario = userEvent.setup();
    const estado = { roto: true };
    const reiniciar = vi.fn(() => {
      estado.roto = false;
    });
    function QuizaRota() {
      if (estado.roto) throw new Error('fallo fuera de las pestañas');
      return <p data-testid="recuperada">De nuevo en marcha</p>;
    }
    render(
      <LimiteError ambito="raiz" nombre="el laboratorio" alReintentar={reiniciar}>
        <QuizaRota />
      </LimiteError>,
    );
    expect(screen.getByTestId('aviso-educativo')).toHaveTextContent(AVISO_EDUCATIVO);
    const error = screen.getByTestId('error-raiz');
    expect(error).toHaveTextContent('Algo falló al mostrar el laboratorio');
    expect(error).toHaveTextContent('vacía el par, la configuración y los resultados');
    expect(error).not.toHaveTextContent('otra pestaña');
    // «Volver a intentarlo» primero vacía el estado que provocaba el fallo y después dibuja.
    await usuario.click(screen.getByRole('button', { name: 'Volver a intentarlo' }));
    expect(reiniciar).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('recuperada')).toBeVisible();
  });
});
