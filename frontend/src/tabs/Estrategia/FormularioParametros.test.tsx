import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { ThresholdGridResult } from '@/api';
import { labStore } from '@/store';

import cointegrado from './fixtures/rejilla-cointegrado.json';
import { FormularioEstrategia } from './FormularioParametros';
import { errorRecalibracion, ventanaMinimaRecalibracion } from './parametros';

const REJILLA = cointegrado as unknown as ThresholdGridResult;

/** Escribe un valor en un campo numérico y lo confirma con Intro. */
async function escribir(
  usuario: ReturnType<typeof userEvent.setup>,
  nombre: RegExp,
  texto: string,
) {
  const campo = screen.getByRole('textbox', { name: nombre });
  await usuario.clear(campo);
  await usuario.type(campo, `${texto}{Enter}`);
}

const recal = () => labStore.getState().config.strategy.beta_recalibration;

beforeEach(() => {
  labStore.getState().reiniciar();
});

describe('Recalibración de β en los parámetros de la estrategia', () => {
  it('por defecto β fijo; al activarla, ventana 252 y cada 21', async () => {
    const usuario = userEvent.setup();
    render(<FormularioEstrategia />);
    const casilla = screen.getByTestId('activar-recalibracion');
    expect(casilla).not.toBeChecked();
    expect(casilla).toHaveAccessibleName('Recalibrar β en la validación y la prueba');
    expect(recal()).toBeUndefined();
    expect(screen.queryByTestId('campos-recalibracion')).not.toBeInTheDocument();

    await usuario.click(casilla);
    expect(recal()).toEqual({ window: 252, every: 21 });
    const campos = screen.getByTestId('campos-recalibracion');
    expect(within(campos).getByRole('textbox', { name: /Ventana de estimación/ })).toHaveValue(
      '252',
    );
    expect(within(campos).getByRole('textbox', { name: /Recalibrar cada/ })).toHaveValue('21');
    // Los textos obligatorios de C.5 usan los valores elegidos.
    expect(screen.getByTestId('texto-no-unico-ou')).toHaveTextContent(
      'el spread se redefine cada 21 días',
    );
    expect(screen.getByTestId('texto-no-unico-ou')).toHaveTextContent(
      'la serie completa no es un único proceso OU',
    );
    expect(screen.getByTestId('texto-potencia-tramos')).toHaveTextContent(
      'Cada β de la recalibración se estima con las 252 observaciones anteriores',
    );

    await usuario.click(casilla);
    expect(recal()).toBeUndefined();
  });

  it('explica la potencia de la ventana de cada recalibración y que un tramo válido no prueba nada', () => {
    render(<FormularioEstrategia />);
    const tarjeta = screen.getByTestId('tarjeta-beta-recalibrado');
    expect(tarjeta).toHaveTextContent('Intuición.');
    expect(tarjeta).toHaveTextContent('Fórmula.');
    expect(tarjeta).toHaveTextContent('Ejemplo numérico.');
    const potencia = screen.getByTestId('texto-potencia-tramos');
    expect(potencia).toHaveTextContent(
      'un tramo de recalibración válido no prueba que la relación siga viva',
    );
    expect(potencia).toHaveTextContent('el ADF de su ventana se muestra sin decidir');
    expect(tarjeta).toHaveTextContent('se calcula y se informa, pero no decide');
    // Sin lenguaje promocional.
    expect(tarjeta).not.toHaveTextContent(/óptim|ganadora|rentable|garantizada/i);
  });

  it('respeta las cotas de la API: ventana de 60 a 2.520 y «cada» de 1 a la ventana', async () => {
    const usuario = userEvent.setup();
    render(<FormularioEstrategia />);
    await usuario.click(screen.getByTestId('activar-recalibracion'));
    const ventana = () => screen.getByRole('textbox', { name: /Ventana de estimación/ });
    const cada = () => screen.getByRole('textbox', { name: /Recalibrar cada/ });

    await escribir(usuario, /Ventana de estimación/, '59');
    expect(ventana()).toHaveAccessibleDescription('Debe estar entre 60 y 2.520.');
    expect(recal()).toEqual({ window: 252, every: 21 });

    await escribir(usuario, /Ventana de estimación/, '2521');
    expect(ventana()).toHaveAccessibleDescription('Debe estar entre 60 y 2.520.');
    expect(recal()).toEqual({ window: 252, every: 21 });

    await escribir(usuario, /Ventana de estimación/, '252,5');
    expect(ventana()).toHaveAccessibleDescription('Debe ser un número entero.');

    await escribir(usuario, /Recalibrar cada/, '253');
    expect(cada()).toHaveAccessibleDescription('Debe estar entre 1 y 252.');
    expect(recal()).toEqual({ window: 252, every: 21 });

    await escribir(usuario, /Recalibrar cada/, '0');
    expect(cada()).toHaveAccessibleDescription('Debe estar entre 1 y 252.');
    expect(recal()).toEqual({ window: 252, every: 21 });

    await escribir(usuario, /Ventana de estimación/, '504');
    await escribir(usuario, /Recalibrar cada/, '63');
    expect(recal()).toEqual({ window: 504, every: 63 });

    // Reducir la ventana por debajo de «cada» no se aplica (validación de la recalibración
    // completa, como la API).
    await escribir(usuario, /Ventana de estimación/, '60');
    expect(screen.getByRole('alert')).toHaveTextContent(
      '«Recalibrar cada» debe ser un entero entre 1 y la ventana (60); quedaría en 63. El cambio no se aplicó.',
    );
    expect(recal()).toEqual({ window: 504, every: 63 });
  });

  it('el mínimo de la ventana depende de los rezagos máximos del análisis', async () => {
    expect(ventanaMinimaRecalibracion(12)).toBe(60);
    expect(ventanaMinimaRecalibracion(20)).toBe(75);
    expect(errorRecalibracion({ window: 70, every: 21 }, 20)).toContain('entre 75 y 2.520');
    expect(errorRecalibracion({ window: 75, every: 75 }, 20)).toBeNull();
    expect(errorRecalibracion({ window: 252, every: 0 }, 12)).toContain('entre 1 y la ventana');
    expect(errorRecalibracion({ window: 252.5, every: 21 }, 12)).toContain('entero');

    const usuario = userEvent.setup();
    labStore.getState().setAnalisis({ maxlag: 20 });
    render(<FormularioEstrategia />);
    await usuario.click(screen.getByTestId('activar-recalibracion'));
    await escribir(usuario, /Ventana de estimación/, '70');
    expect(
      screen.getByRole('textbox', { name: /Ventana de estimación/ }),
    ).toHaveAccessibleDescription('Debe estar entre 75 y 2.520.');
    expect(recal()).toEqual({ window: 252, every: 21 });
    expect(screen.getByTestId('campos-recalibracion')).toHaveTextContent(
      'la ventana va de 75 a 2.520',
    );
  });

  it('con el z móvil no se puede activar y explica por qué (RECALIBRACION_CON_Z_MOVIL)', () => {
    labStore.getState().setEstrategia({ zscore_mode: 'movil' });
    render(<FormularioEstrategia />);
    const casilla = screen.getByTestId('activar-recalibracion');
    expect(casilla).toBeDisabled();
    const motivo = screen.getByTestId('motivo-recalibracion-z-movil');
    expect(motivo).toHaveTextContent('No disponible con el z móvil');
    expect(motivo).toHaveTextContent('RECALIBRACION_CON_Z_MOVIL');
    expect(casilla).toHaveAccessibleDescription(/No disponible con el z móvil/);
  });

  it('con β recalibrado, la opción del z móvil se desactiva y se explica', async () => {
    const usuario = userEvent.setup();
    render(<FormularioEstrategia />);
    await usuario.click(screen.getByTestId('activar-recalibracion'));
    const movil = screen.getByRole('option', { name: /Móvil/ });
    expect(movil).toBeDisabled();
    expect(movil).toHaveTextContent('no disponible con β recalibrado');
    expect(screen.getByTestId('z-movil-no-disponible')).toHaveTextContent(
      'El z móvil no está disponible mientras β se recalibra',
    );
    expect(labStore.getState().config.strategy.zscore_mode).toBeUndefined();
  });

  it('una configuración cargada con las dos cosas avisa del conflicto y deja desactivar', async () => {
    const usuario = userEvent.setup();
    labStore.getState().setEstrategia({
      zscore_mode: 'movil',
      beta_recalibration: { window: 252, every: 21 },
    });
    render(<FormularioEstrategia />);
    expect(screen.getByRole('alert')).toHaveTextContent('RECALIBRACION_CON_Z_MOVIL');
    const casilla = screen.getByTestId('activar-recalibracion');
    expect(casilla).toBeEnabled();
    await usuario.click(casilla);
    expect(recal()).toBeUndefined();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('Procedencia de los umbrales en la tarjeta de los umbrales (H33)', () => {
  it('sin rejilla no muestra nada; con ella, el par y «editados a mano»', () => {
    render(<FormularioEstrategia />);
    expect(screen.queryByTestId('procedencia-umbrales-compacta')).not.toBeInTheDocument();
    act(() => labStore.getState().aplicarRejilla(REJILLA.tuning_record!, REJILLA.cells![5]!));
    const p = screen.getByTestId('procedencia-umbrales-compacta');
    expect(p).toHaveTextContent('SINT-COI-A/SINT-COI-B');
    expect(p).not.toHaveTextContent('Editados a mano');
    act(() => labStore.getState().setEstrategia({ exit_z: 0.25 }));
    expect(screen.getByTestId('procedencia-umbrales-compacta')).toHaveTextContent(
      'Editados a mano',
    );
  });
});
