import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { api, ApiError, type GlossaryOut } from '@/api';
import { labStore } from '@/store';

import Aprende from './index';
import { SECCIONES_APRENDE } from './indice';

function glosarioPrueba(): GlossaryOut {
  return {
    disclaimer: 'Herramienta educativa.',
    concepts: { cointegracion: 'Texto de prueba sobre cointegración.' },
    correlation_note: 'La correlación no prueba la cointegración.',
    fdr_explanation: 'Explicación de prueba de la FDR.',
    status_labels: {},
    integration_labels: { i1: 'Integrada de orden 1' },
    price_type_labels: { cierre_ajustado: 'Cierre ajustado' },
    metric_help: { sharpe: 'Ayuda de prueba del Sharpe.' },
    execution_convention: 'Señal al cierre t, ejecución al cierre t+1.',
    dividends_note: 'Los precios ajustados ya incluyen dividendos.',
    yahoo_notice: 'Aviso de Yahoo.',
    synthetic_note: 'Nota de datos sintéticos.',
    terms: {},
  };
}

beforeEach(() => {
  labStore.getState().reiniciar();
  vi.restoreAllMocks();
});

describe('Aprende', () => {
  it('índice con los 12 temas; un botón lleva el foco al tema sin cambiar el hash', async () => {
    const usuario = userEvent.setup();
    window.location.hash = '#aprende';
    render(<Aprende />);
    const indice = screen.getByTestId('indice-aprende');
    const botones = within(indice).getAllByRole('button');
    expect(botones).toHaveLength(SECCIONES_APRENDE.length);
    expect(botones).toHaveLength(12);
    for (const s of SECCIONES_APRENDE) {
      expect(document.getElementById(s.id)).not.toBeNull();
    }
    await usuario.click(within(indice).getByRole('button', { name: /6\. El proceso de Ornstein/ }));
    expect(document.activeElement?.id).toBe('aprende-ou');
    expect(window.location.hash).toBe('#aprende');
    await usuario.click(screen.getByRole('button', { name: 'Volver al índice' }));
    expect(document.activeElement?.id).toBe('aprende-indice');
  });

  it('cada tema sigue intuición → fórmula → ejemplo y usa los cinco estados', () => {
    render(<Aprende />);
    expect(screen.getAllByText('Intuición').length).toBeGreaterThan(10);
    expect(screen.getAllByText('Fórmula').length).toBeGreaterThan(10);
    expect(screen.getAllByText(/^Ejemplo numérico/).length).toBeGreaterThan(10);
    const estados = screen.getByTestId('cinco-estados');
    expect(within(estados).getAllByRole('listitem')).toHaveLength(5);
    // μ siempre como referencia estadística del modelo; sin lenguaje de recomendación.
    expect(document.body.textContent).toMatch(/referencia estadística del modelo/);
    expect(document.body.textContent).not.toMatch(/rentable|oportunidad|ganador|valor justo/i);
  });

  it('calculadora BH: ajusta tus p-values y avisa de los valores no válidos', async () => {
    const usuario = userEvent.setup();
    render(<Aprende />);
    const calc = screen.getByTestId('calculadora-bh');
    await usuario.click(within(calc).getByRole('button', { name: 'Un solo par: 0,030 y 0,400' }));
    const estado = within(calc).getByRole('status');
    expect(estado).toHaveTextContent('m = 2');
    expect(estado).toHaveTextContent(/con Benjamini–Hochberg,\s*0/);
    expect(within(calc).getAllByText('0,0600').length).toBeGreaterThan(0);

    const texto = within(calc).getByRole('textbox', { name: /p-values/ });
    await usuario.clear(texto);
    await usuario.type(texto, '0,01 hola 2');
    expect(within(calc).getByRole('alert')).toHaveTextContent('Se ignoran 2 valores');
    expect(within(calc).getByRole('status')).toHaveTextContent('m = 1');
  });

  it('calculadora OU: vida media y aviso fuera del rango operable', async () => {
    const usuario = userEvent.setup();
    render(<Aprende />);
    const calc = screen.getByTestId('calculadora-ou');
    expect(within(calc).queryByText('Vida media fuera del rango operable')).not.toBeInTheDocument();
    const lam = within(calc).getByRole('textbox', { name: /λ \(por día\)/ });
    await usuario.clear(lam);
    await usuario.type(lam, '0,004{Enter}');
    expect(
      await within(calc).findByText('Vida media fuera del rango operable'),
    ).toBeInTheDocument();
  });

  it('glosario: estado vacío, error con reintento y contenido de la API', async () => {
    const usuario = userEvent.setup();
    const glosario = vi
      .spyOn(api, 'glosario')
      .mockRejectedValueOnce(new ApiError('API_NO_DISPONIBLE', 'La API no responde.'))
      .mockResolvedValue(glosarioPrueba());
    render(<Aprende />);
    const seccion = screen.getByTestId('aprende-glosario');
    expect(
      within(seccion).getByText('El glosario todavía no está disponible.'),
    ).toBeInTheDocument();

    await usuario.click(within(seccion).getByRole('button', { name: 'Cargar el glosario' }));
    expect(await within(seccion).findByText('No se pudo cargar el glosario')).toBeInTheDocument();

    await usuario.click(within(seccion).getByRole('button', { name: /Reintentar/ }));
    const contenido = await within(seccion).findByTestId('glosario');
    expect(glosario).toHaveBeenCalledTimes(2);
    expect(contenido).toHaveTextContent('Texto de prueba sobre cointegración.');
    expect(contenido).toHaveTextContent('Señal al cierre t, ejecución al cierre t+1.');
    expect(within(contenido).getByText('SINTÉTICO')).toBeInTheDocument();
    // Los textos del glosario llegan también a otros temas (métricas, BH).
    await waitFor(() =>
      expect(screen.getByText('Ayuda de prueba del Sharpe.')).toBeInTheDocument(),
    );
    expect(
      screen.getByText('Explicación de prueba de la FDR.', { selector: 'p' }),
    ).toBeInTheDocument();
  });
});
