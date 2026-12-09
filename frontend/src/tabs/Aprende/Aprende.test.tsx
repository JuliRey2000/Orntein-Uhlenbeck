import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { api, ApiError, type GlossaryOut } from '@/api';
import { labStore } from '@/store';
import { textoPotenciaAvance } from '@/tabs/Backtest/textos';

import Aprende from './index';
import { SECCIONES_APRENDE } from './indice';

function glosarioPrueba(terms: GlossaryOut['terms'] = {}): GlossaryOut {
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
    terms,
  };
}

beforeEach(() => {
  labStore.getState().reiniciar();
  vi.restoreAllMocks();
});

describe('Aprende', () => {
  it('índice con los 16 temas; un botón lleva el foco al tema sin cambiar el hash', async () => {
    const usuario = userEvent.setup();
    window.location.hash = '#aprende';
    render(<Aprende />);
    const indice = screen.getByTestId('indice-aprende');
    const botones = within(indice).getAllByRole('button');
    expect(botones).toHaveLength(SECCIONES_APRENDE.length);
    expect(botones).toHaveLength(16);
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
    expect(document.body.textContent).not.toMatch(
      /rentable|oportunidad|ganador|valor justo|mejor par/i,
    );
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

  it('A10: el nivel de la calculadora BH se presenta como el α de la pestaña 3', () => {
    render(<Aprende />);
    const calc = screen.getByTestId('calculadora-bh');
    expect(within(calc).getByRole('textbox', { name: /Nivel q \(= α\)/ })).toBeInTheDocument();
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

  it('temas de la fase 4: intuición → fórmula → ejemplo, tras «Métricas» y antes de «Cuándo NO aplica»', () => {
    render(<Aprende />);
    const ids = SECCIONES_APRENDE.map((s) => s.id);
    expect(ids.slice(9, 16)).toEqual([
      'aprende-metricas',
      'aprende-ranking',
      'aprende-avance',
      'aprende-beta',
      'aprende-rejilla',
      'aprende-no-aplica',
      'aprende-glosario',
    ]);
    for (const id of ['aprende-ranking', 'aprende-avance', 'aprende-beta', 'aprende-rejilla']) {
      const seccion = screen.getByTestId(id);
      expect(within(seccion).getAllByText('Intuición').length).toBeGreaterThan(0);
      expect(within(seccion).getAllByText('Fórmula').length).toBeGreaterThan(0);
      expect(within(seccion).getAllByText(/^Ejemplo numérico/).length).toBeGreaterThan(0);
      expect(seccion.querySelectorAll('.katex').length).toBeGreaterThan(0);
      // Sin lenguaje promocional (§17).
      expect(seccion.textContent).not.toMatch(
        /rentable|oportunidad|ganador|valor justo|óptimo|mejor par|garantizad|recomendado/i,
      );
    }
    expect(
      screen.getByRole('heading', { name: 'Tema 12: Avance por ventanas (walk-forward)' }),
    ).toBeInTheDocument();
  });

  it('familia del universo: 0,002 frente a 0,132, BY y el universo SINTÉTICO sin prometer la FDR', () => {
    render(<Aprende />);
    const ranking = screen.getByTestId('aprende-ranking');
    const familia = within(ranking).getByRole('table', { name: 'Familia del universo con BH' });
    const filas = within(familia).getAllByRole('row');
    expect(filas[1]).toHaveTextContent('0,002 ; 0,02');
    expect(filas[1]).toHaveTextContent('Evidencia');
    expect(filas[2]).toHaveTextContent('m = 132');
    expect(filas[2]).toHaveTextContent('0,132 ; 1');
    expect(filas[2]).toHaveTextContent('Evidencia insuficiente');
    expect(ranking).toHaveTextContent('0,7212');
    expect(ranking).toHaveTextContent('c(132) = 5,4638');
    expect(ranking).toHaveTextContent('BH por sí solo no lo garantiza en un universo');
    // A8: referencias que el alumno puede resolver (el tema de Aprende y MATEMATICAS), no
    // «sección 6», que en la interfaz parece la pestaña 6.
    expect(ranking).not.toHaveTextContent(/\(sección \d\)/);
    expect(ranking).toHaveTextContent('MATEMATICAS §6');
    expect(ranking).toHaveTextContent('MATEMATICAS §3');
    expect(ranking).toHaveTextContent('5 pares ✅: 5 cointegrados por construcción y 0 falsos');
    expect(within(ranking).getAllByText('SINTÉTICO').length).toBeGreaterThan(0);
    // Puntaje R1 y costes de ida y vuelta (0,91 y 0,47).
    expect(ranking).toHaveTextContent('≈ 0,885');
    const costes = within(ranking).getByRole('table', {
      name: 'Coste de ida y vuelta frente al recorrido',
    });
    const fc = within(costes).getAllByRole('row');
    expect(fc[1]).toHaveTextContent('0,91');
    expect(fc[2]).toHaveTextContent('0,47');
    expect(fc[5]).toHaveTextContent('0,87');
  });

  it('avance por ventanas: aritmética, potencia y agregado sin llamar «prueba» a los tramos', () => {
    render(<Aprende />);
    const avance = screen.getByTestId('aprende-avance');
    const tabla = within(avance).getByRole('table', {
      name: 'Ventanas según las observaciones del rango',
    });
    const filas = within(tabla).getAllByRole('row');
    expect(filas[1]).toHaveTextContent('VENTANAS_INSUFICIENTES');
    expect(filas[3]).toHaveTextContent(/1\.200\s*5\s*66\s*630/);
    expect(filas[5]).toHaveTextContent(/2\.320\s*14\s*52\s*1\.764/);
    expect(avance).toHaveTextContent('[66, 570)');
    expect(avance).toHaveTextContent('[1.074, 1.200)');
    expect(avance).toHaveTextContent('ventana de estimación');
    expect(avance).toHaveTextContent('tramo de evaluación');
    expect(avance.textContent).not.toMatch(/tramos? de prueba|ventanas? de prueba/i);
    const agregado = within(avance).getByRole('table', { name: 'Agregado con capital fijo' });
    expect(agregado).toHaveTextContent('5,04 %');
    expect(agregado).toHaveTextContent('4,22 %');
    expect(agregado).toHaveTextContent('1,19');
    expect(agregado).toHaveTextContent('-35 (-0,35 % de C₀)');
    expect(
      within(avance).getByRole('table', {
        name: 'Fracción de réplicas que pasan la regla de validez del OU',
      }),
    ).toHaveTextContent('0,82');
  });

  it('avance por ventanas: la nota de potencia es la vigente de la API (sin «O7»)', () => {
    render(<Aprende />);
    // Antes citaba la versión anterior de POWER_NOTE («la validez del OU, que es la misma
    // prueba, O7»); ahora es el mismo texto que muestra la pestaña 6 con 900 observaciones.
    expect(screen.getByTestId('aprende-avance-potencia')).toHaveTextContent(
      textoPotenciaAvance(900),
    );
  });

  it('temas de la fase 4: sin identificadores del código («O7», «every», «threshold_tuning»…)', () => {
    render(<Aprende />);
    const internos = /fin_de_ventana|threshold_tuning|\bO7\b|\bevery\b|pierna [AB]\b/;
    for (const id of ['aprende-ranking', 'aprende-avance', 'aprende-beta', 'aprende-rejilla']) {
      const texto = screen.getByTestId(id).textContent ?? '';
      expect(texto, id).not.toMatch(internos);
    }
  });

  it('recalibración de β: textos obligatorios y la tabla POTENCIA_TRAMOS', () => {
    render(<Aprende />);
    const beta = screen.getByTestId('aprende-beta');
    expect(within(beta).getByTestId('aprende-beta-texto')).toHaveTextContent(
      'no es un único proceso OU de parámetros constantes',
    );
    expect(within(beta).getByTestId('aprende-beta-potencia')).toHaveTextContent(
      'un tramo de recalibración válido no prueba que la relación siga viva',
    );
    // «Tramo» calificado (revisión de la fase 4, ronda 2): el título habla de la ventana de
    // cada recalibración, no de «un tramo de 252 observaciones» (el tramo dura 21 sesiones).
    expect(
      within(beta).getByText('Potencia de la ventana de 252 observaciones de cada recalibración'),
    ).toBeInTheDocument();
    expect(beta).not.toHaveTextContent('Potencia de un tramo de 252 observaciones');
    const avance = screen.getByTestId('aprende-avance');
    expect(avance).not.toHaveTextContent('la potencia de un tramo de la recalibración');
    expect(avance).toHaveTextContent(
      'el de la ventana de 252 observaciones de cada recalibración de β',
    );
    const tabla = within(beta).getByRole('table', {
      name: 'Fracción de tramos válidos según la regla',
    });
    const filas = within(tabla).getAllByRole('row');
    expect(filas).toHaveLength(9);
    expect(filas[1]).toHaveTextContent(/0,05\s*13,9 d\s*252\s*0,33\s*1,00\s*1,00/);
    expect(filas[7]).toHaveTextContent(/sin reversión\s*252\s*0,07\s*0,99\s*0,95/);
    expect(beta).toHaveTextContent('unas 4,26 σ_eq');
    expect(beta).toHaveTextContent('unas 2,18 σ_eq');
  });

  it('cierre de la fase 4: la lectura de m = 2N dice N, no K (H79)', () => {
    render(<Aprende />);
    const ranking = screen.getByTestId('aprende-ranking');
    expect(
      within(ranking).getByRole('img', {
        name: 'm es dos veces N, el número de pares con Engle–Granger calculado en las dos direcciones',
      }),
    ).toBeInTheDocument();
    // Ninguna lectura de una fórmula de los temas de la fase 4 llama K a los pares o las ventanas
    // (K es el número de combinaciones de la rejilla).
    for (const id of ['aprende-ranking', 'aprende-avance', 'aprende-beta']) {
      for (const img of within(screen.getByTestId(id)).queryAllByRole('img')) {
        expect(img.getAttribute('aria-label') ?? '', id).not.toMatch(/\bK\b/);
      }
    }
  });

  it('H83: la recalibración explica que con una ventana más larga el ADF gana potencia', () => {
    render(<Aprende />);
    const item = screen.getByTestId('aprende-beta-ventana-larga');
    expect(item).toHaveTextContent('con λ = 0,05 y 504 observaciones, el 82 % de los tramos');
    expect(item).toHaveTextContent('con una ventana de más de 252 observaciones');
    expect(item).toHaveTextContent('ya no dice «con tan pocas»; la regla del tramo no cambia');
  });

  it('recalibración de β: el ejemplo SINT-RUP usa solo la validación y el rebalanceo es al cierre siguiente', () => {
    render(<Aprende />);
    const beta = screen.getByTestId('aprende-beta');
    // Los 29 tramos y β ≈ 1,40 solo existen al ejecutar la prueba (14 tramos son de la prueba):
    // compararlos invitaría a elegir el modo de β por la prueba (§8.1 y §17).
    expect(beta.textContent).not.toMatch(/29 tramos|29 OU|7,96|≈ 1,40/);
    expect(beta).toHaveTextContent('Todas las cifras son de la validación');
    expect(beta).toHaveTextContent('15 tramos, todos válidos');
    expect(beta).toHaveTextContent('El |z| máximo es 3,61');
    expect(beta).toHaveTextContent('«prueba contaminada»');
    expect(beta).toHaveTextContent(
      'al cierre del primer día de un tramo nuevo (t_k + 1) se decide el ajuste, que se ejecuta al cierre siguiente',
    );
  });

  it('rejilla: K = 20, E[máx de 20 normales] = 1,8675 y el máximo por azar', () => {
    render(<Aprende />);
    const rejilla = screen.getByTestId('aprende-rejilla');
    const tabla = within(rejilla).getByRole('table', { name: 'E[máx de K normales estándar]' });
    expect(within(tabla).getAllByRole('row')).toHaveLength(10);
    expect(tabla).toHaveTextContent('1,8675');
    expect(tabla).toHaveTextContent('2,9941');
    expect(rejilla).toHaveTextContent('K = 5 × 4 = 20');
    expect(rejilla).toHaveTextContent('≈ 1,71');
    expect(rejilla).toHaveTextContent('≈ 2,27');
    expect(rejilla).toHaveTextContent('SE = 1/√(300/252) = 0,9165');
  });

  it('glosario: conceptos de la fase 4 con enlaces construidos desde «related»', async () => {
    const usuario = userEvent.setup();
    labStore.setState({
      glosario: glosarioPrueba({
        avance_por_ventanas: {
          term: 'Avance por ventanas',
          definition: 'Definición del avance.',
          related: ['walk_forward', 'no_existe'],
        },
        walk_forward: {
          term: 'Walk-forward',
          definition: 'Nombre en inglés del avance por ventanas.',
          related: ['avance_por_ventanas'],
        },
      }),
    });
    render(<Aprende />);
    const terminos = screen.getByTestId('glosario-terminos');
    const avance = within(terminos).getByTestId('termino-avance_por_ventanas');
    expect(avance).toHaveTextContent('Definición del avance.');
    // Solo se enlazan los ids que existen en «terms».
    expect(within(avance).getAllByRole('button')).toHaveLength(1);
    await usuario.click(
      within(avance).getByRole('button', { name: 'Ir al concepto «Walk-forward»' }),
    );
    expect(document.activeElement?.id).toBe('glosario-termino-walk_forward');
    const wf = within(terminos).getByTestId('termino-walk_forward');
    await usuario.click(
      within(wf).getByRole('button', { name: 'Ir al concepto «Avance por ventanas»' }),
    );
    expect(document.activeElement?.id).toBe('glosario-termino-avance_por_ventanas');
  });

  it('glosario sin conceptos de la fase 4: no muestra la tarjeta', () => {
    labStore.setState({ glosario: glosarioPrueba() });
    render(<Aprende />);
    expect(screen.getByTestId('glosario')).toBeInTheDocument();
    expect(screen.queryByTestId('glosario-terminos')).not.toBeInTheDocument();
  });
});
