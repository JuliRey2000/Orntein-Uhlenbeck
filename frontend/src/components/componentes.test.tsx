import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ApiError } from '@/api';
import type { Cause, SeriesMetaOut } from '@/api/schema';
import { AVISO_EDUCATIVO, ESTADOS_PAR, ORDEN_ESTADOS } from '@/lib/estados';

import { AvisoEducativo } from './AvisoEducativo';
import { useState } from 'react';

import { Boton, CampoNumero, Selector } from './Controles';
import { DialogoConfirmacion } from './DialogoConfirmacion';
import { EstadoPar } from './EstadoPar';
import { EstadoVacio } from './EstadoVacio';
import { BandaSintetico, EtiquetaSintetico } from './EtiquetaSintetico';
import { FichaSerie } from './FichaSerie';
import { Formula } from './Formula';
import { InfoTooltip } from './InfoTooltip';
import { MensajeError } from './MensajeError';
import { PanelDescarte } from './PanelDescarte';
import { TablaDatos } from './TablaDatos';

describe('AvisoEducativo', () => {
  it.each(['caja', 'banda'] as const)('muestra el texto exacto (%s)', (variante) => {
    render(<AvisoEducativo variante={variante} />);
    const aviso = screen.getByTestId('aviso-educativo');
    expect(aviso).toHaveTextContent(AVISO_EDUCATIVO);
    expect(aviso).toHaveAttribute('role', 'note');
  });
});

describe('EtiquetaSintetico', () => {
  it('dice SINTÉTICO y lo explica', () => {
    render(
      <>
        <EtiquetaSintetico />
        <BandaSintetico />
      </>,
    );
    expect(screen.getAllByTestId('etiqueta-sintetico')[0]).toHaveTextContent('SINTÉTICO');
    expect(screen.getByTestId('banda-sintetico')).toHaveTextContent('no son precios históricos');
  });
});

describe('EstadoPar', () => {
  it.each(ORDEN_ESTADOS)('estado %s: icono y texto exactos', (estado) => {
    render(<EstadoPar estado={estado} compacto />);
    const e = screen.getByTestId('estado-par');
    expect(e).toHaveAttribute('data-estado', estado);
    expect(e).toHaveTextContent(ESTADOS_PAR[estado].etiqueta);
  });

  it('sin análisis: «Sin analizar»', () => {
    render(<EstadoPar estado={null} />);
    expect(screen.getByTestId('estado-par')).toHaveTextContent('Sin analizar');
  });

  it('lista las causas con su mensaje de la API', () => {
    const causas: Cause[] = [
      {
        code: 'EG_NO_RECHAZA',
        message: 'p ajustado 0,41 > 0,05.',
        status: 'evidencia_insuficiente',
      },
    ] as Cause[];
    render(<EstadoPar estado="evidencia_insuficiente" causas={causas} />);
    expect(screen.getByText('p ajustado 0,41 > 0,05.')).toBeInTheDocument();
    expect(screen.getByText(ESTADOS_PAR.evidencia_insuficiente.explicacion)).toBeInTheDocument();
  });
});

describe('PanelDescarte', () => {
  it('muestra todas las razones, cuáles bloquean y si la simulación está permitida', () => {
    render(
      <PanelDescarte
        desactualizado
        datos={{
          status: 'evidencia',
          strategy_allowed: false,
          blocked_reason: 'El OU no es válido: no hay estrategia.',
          discard_reasons: [
            { code: 'OU_NO_ESTACIONARIO', message: 'b = 1,02 ≥ 1.' },
            { code: 'COSTES_SUPERAN_BRUTO', message: 'Costes 120 > bruto 80.' },
          ] as Cause[],
        }}
      />,
    );
    const panel = screen.getByTestId('panel-descarte');
    expect(
      within(panel).getByRole('heading', { name: '¿Por qué se descartó este par?' }),
    ).toBeVisible();
    const items = within(panel).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Bloquea la simulación');
    expect(items[0]).toHaveTextContent('b = 1,02 ≥ 1.');
    expect(items[1]).not.toHaveTextContent('Bloquea la simulación');
    expect(panel).toHaveTextContent('2 razones con esta configuración (1 bloquea la simulación)');
    expect(panel).toHaveTextContent('El OU no es válido: no hay estrategia.');
    expect(panel).toHaveTextContent('vuelve a analizar');
  });

  it('sin razones no sugiere que el par «funciona»', () => {
    render(
      <PanelDescarte
        datos={{ status: 'evidencia', discard_reasons: [], strategy_allowed: true }}
      />,
    );
    const panel = screen.getByTestId('panel-descarte');
    expect(panel).toHaveTextContent('no garantiza que la relación se mantenga');
    expect(panel.textContent ?? '').not.toMatch(/funciona/i);
  });
});

describe('MensajeError', () => {
  it('muestra el mensaje, los campos y el código', async () => {
    const reintentar = vi.fn();
    const e = new ApiError('PETICION_INVALIDA', 'La petición no es válida.', {
      status: 422,
      details: { campos: [{ campo: 'strategy.entry_z', motivo: 'Debe ser > 0.', recibido: -1 }] },
    });
    render(<MensajeError error={e} onReintentar={reintentar} />);
    const m = screen.getByRole('alert');
    expect(m).toHaveTextContent('La petición no es válida.');
    expect(m).toHaveTextContent('strategy.entry_z: Debe ser > 0. (recibido: -1)');
    expect(m).toHaveTextContent('Código: PETICION_INVALIDA · HTTP 422');
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(reintentar).toHaveBeenCalledOnce();
  });

  it('no muestra nada sin error ni para una cancelación', () => {
    const { container } = render(
      <>
        <MensajeError error={null} />
        <MensajeError error={ApiError.cancelada()} />
      </>,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('convierte cualquier valor lanzado', () => {
    render(<MensajeError error={new Error('algo')} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Error inesperado en la interfaz: algo');
  });
});

describe('InfoTooltip', () => {
  it('se abre con el teclado y se cierra con Escape', async () => {
    const usuario = userEvent.setup();
    render(
      <InfoTooltip
        texto="Tiempo típico para recorrer la mitad del camino."
        etiqueta="Ayuda: vida media"
      />,
    );
    const boton = screen.getByRole('button', { name: 'Ayuda: vida media' });
    expect(boton).toHaveAccessibleDescription('Tiempo típico para recorrer la mitad del camino.');
    expect(boton).toHaveAttribute('aria-expanded', 'false');
    await usuario.tab();
    expect(boton).toHaveFocus();
    expect(boton).toHaveAttribute('aria-expanded', 'true');
    await usuario.keyboard('{Escape}');
    expect(boton).toHaveAttribute('aria-expanded', 'false');
  });

  it('un toque (pantalla táctil) la abre y la deja abierta; el siguiente la cierra', () => {
    // Revisión UX de la fase 3: el toque emitía focus (abría) y click (cerraba) a la vez.
    render(<InfoTooltip texto="Ayuda." etiqueta="Ayuda: semilla" />);
    const boton = screen.getByRole('button', { name: 'Ayuda: semilla' });
    const tocar = () => {
      fireEvent.pointerDown(boton, { pointerType: 'touch' });
      fireEvent.pointerEnter(boton, { pointerType: 'touch' });
      fireEvent.focus(boton);
      fireEvent.click(boton, { detail: 1 });
    };
    tocar();
    expect(boton).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('tooltip')).toBeVisible();
    tocar();
    expect(boton).toHaveAttribute('aria-expanded', 'false');
    // Tocar fuera también la cierra.
    tocar();
    fireEvent.pointerDown(document.body, { pointerType: 'touch' });
    expect(boton).toHaveAttribute('aria-expanded', 'false');
  });

  it('con el ratón, el clic fija la ayuda que abrió el cursor (no la cierra)', () => {
    render(<InfoTooltip texto="Ayuda." etiqueta="Ayuda: semilla" />);
    const boton = screen.getByRole('button', { name: 'Ayuda: semilla' });
    const raiz = boton.parentElement!;
    fireEvent.pointerEnter(raiz, { pointerType: 'mouse' });
    expect(boton).toHaveAttribute('aria-expanded', 'true');
    fireEvent.pointerDown(boton, { pointerType: 'mouse' });
    fireEvent.click(boton, { detail: 1 });
    expect(boton).toHaveAttribute('aria-expanded', 'true');
    // Fijada: sigue abierta aunque el cursor salga.
    fireEvent.pointerLeave(raiz, { pointerType: 'mouse' });
    expect(boton).toHaveAttribute('aria-expanded', 'true');
    // Un segundo clic la cierra.
    fireEvent.pointerDown(boton, { pointerType: 'mouse' });
    fireEvent.click(boton, { detail: 1 });
    expect(boton).toHaveAttribute('aria-expanded', 'false');
    // Sin fijar, al salir el cursor se cierra.
    fireEvent.pointerEnter(raiz, { pointerType: 'mouse' });
    fireEvent.pointerLeave(raiz, { pointerType: 'mouse' });
    expect(boton).toHaveAttribute('aria-expanded', 'false');
  });
});

describe('CampoNumero', () => {
  it('acepta coma decimal y solo confirma al salir del campo', async () => {
    const usuario = userEvent.setup();
    const cambio = vi.fn();
    render(<CampoNumero etiqueta="Entrada |z|" valor={2} onCambio={cambio} min={0} max={10} />);
    const campo = screen.getByLabelText('Entrada |z|');
    expect(campo).toHaveValue('2');
    await usuario.clear(campo);
    await usuario.type(campo, '2,5');
    expect(cambio).not.toHaveBeenCalled();
    await usuario.tab();
    expect(cambio).toHaveBeenCalledWith(2.5);
  });

  it('rechaza valores no numéricos o fuera de rango con un mensaje en español', async () => {
    const usuario = userEvent.setup();
    const cambio = vi.fn();
    render(<CampoNumero etiqueta="Capital" valor={10000} onCambio={cambio} min={100} entero />);
    const campo = screen.getByLabelText('Capital');
    expect(campo).toHaveValue('10.000');
    await usuario.clear(campo);
    await usuario.type(campo, 'abc{Enter}');
    expect(screen.getByText(/Escribe un número/)).toBeInTheDocument();
    expect(campo).toHaveAttribute('aria-invalid', 'true');
    await usuario.clear(campo);
    await usuario.type(campo, '50{Enter}');
    expect(screen.getByText('Debe ser mayor o igual que 100.')).toBeInTheDocument();
    await usuario.clear(campo);
    await usuario.type(campo, '1,5{Enter}');
    expect(screen.getByText('Debe ser un número entero.')).toBeInTheDocument();
    expect(cambio).not.toHaveBeenCalled();
    await usuario.clear(campo);
    await usuario.type(campo, '20.000{Enter}');
    expect(cambio).toHaveBeenCalledWith(20000);
  });

  it('«10,000» es ambiguo (¿10 o 10.000?): no se acepta en silencio y se pide aclararlo', async () => {
    // Revisión UX de la fase 3: en México y Centroamérica «10,000» es diez mil; antes se
    // tomaba como 10 y el backtest corría con 10 USD sin ningún aviso.
    const usuario = userEvent.setup();
    const cambio = vi.fn();
    render(<CampoNumero etiqueta="Capital" valor={5000} onCambio={cambio} min={1} />);
    const campo = screen.getByLabelText('Capital');
    await usuario.clear(campo);
    await usuario.type(campo, '10,000{Enter}');
    expect(cambio).not.toHaveBeenCalled();
    expect(campo).toHaveAttribute('aria-invalid', 'true');
    // Las dos sugerencias son inequívocas (nunca el mismo texto ambiguo).
    expect(campo).toHaveAccessibleDescription(
      '«10,000» es ambiguo: la coma puede separar miles o decimales. Escribe «10.000» si son miles o «10,0» si es un decimal.',
    );
    await usuario.clear(campo);
    await usuario.type(campo, '10.000{Enter}');
    expect(cambio).toHaveBeenLastCalledWith(10000);
    await usuario.clear(campo);
    await usuario.type(campo, '10,5{Enter}');
    expect(cambio).toHaveBeenLastCalledWith(10.5);
  });

  it('acepta su propio formato de tres decimales: «2,125» mostrado o escrito (ronda 2)', async () => {
    // Revisión de la fase 3 (ronda 2): el campo mostraba «2,125» y al salir lo rechazaba
    // como ambiguo, y «2,125» escrito en un campo de 0 a 10 no se podía introducir.
    const usuario = userEvent.setup();
    const cambio = vi.fn();
    const { rerender } = render(
      <CampoNumero etiqueta="Umbral" valor={1} onCambio={cambio} min={0} max={10} />,
    );
    const campo = screen.getByLabelText('Umbral');
    await usuario.clear(campo);
    await usuario.type(campo, '2,1250{Enter}');
    expect(cambio).toHaveBeenLastCalledWith(2.125);
    rerender(<CampoNumero etiqueta="Umbral" valor={2.125} onCambio={cambio} min={0} max={10} />);
    expect(campo).toHaveValue('2,125');
    // Entrar y salir sin tocar nada no es un error ni cambia el valor.
    await usuario.click(campo);
    await usuario.tab();
    expect(campo).not.toHaveAttribute('aria-invalid');
    expect(cambio).toHaveBeenCalledTimes(1);
    // Escrito a mano: 2.125 (miles) no cabe entre 0 y 10, así que solo queda el decimal.
    await usuario.clear(campo);
    await usuario.type(campo, '2,125{Enter}');
    expect(campo).not.toHaveAttribute('aria-invalid');
    rerender(<CampoNumero etiqueta="Umbral" valor={0.5} onCambio={cambio} min={0} max={10} />);
    await usuario.clear(campo);
    await usuario.type(campo, '2,125{Enter}');
    expect(cambio).toHaveBeenLastCalledWith(2.125);
    // Un campo entero: «1,500» solo puede ser 1.500.
    render(
      <CampoNumero etiqueta="Ventana" valor={63} onCambio={cambio} min={2} max={2520} entero />,
    );
    const ventana = screen.getByLabelText('Ventana');
    await usuario.clear(ventana);
    await usuario.type(ventana, '1,500{Enter}');
    expect(cambio).toHaveBeenLastCalledWith(1500);
    expect(ventana).not.toHaveAttribute('aria-invalid');
  });

  it('«25,000» por encima del máximo no se toma como 25 en silencio (G113)', async () => {
    // Revisión de la fase 3 (ronda 3): en un campo entero, la lectura decimal de «25,000»
    // (25) también cabía, así que se tomaba 25 sin aviso: el error ×1000 de G94.
    const usuario = userEvent.setup();
    const cambio = vi.fn();
    render(
      <CampoNumero
        etiqueta="Observaciones"
        valor={1500}
        onCambio={cambio}
        min={2}
        max={20000}
        entero
      />,
    );
    const campo = screen.getByLabelText('Observaciones');
    await usuario.clear(campo);
    await usuario.type(campo, '25,000{Enter}');
    expect(cambio).not.toHaveBeenCalled();
    expect(campo).toHaveAttribute('aria-invalid', 'true');
    expect(campo).toHaveAccessibleDescription(
      '«25,000» se lee como 25.000 (la coma separa los miles). Debe estar entre 2 y 20.000. Si quieres 25, escribe «25».',
    );
    // «3,000» cabe de las dos formas: sigue siendo ambiguo (G94 y G108).
    await usuario.clear(campo);
    await usuario.type(campo, '3,000{Enter}');
    expect(campo).toHaveAccessibleDescription(/«3,000» es ambiguo/);
    expect(cambio).not.toHaveBeenCalled();
    // Base de días de los devengos (entero, 0 a 366): «1,000» tampoco es 1.
    render(
      <CampoNumero
        etiqueta="Base de días"
        valor={365}
        onCambio={cambio}
        min={0}
        max={366}
        entero
      />,
    );
    const base = screen.getByLabelText('Base de días');
    await usuario.clear(base);
    await usuario.type(base, '1,000{Enter}');
    expect(cambio).not.toHaveBeenCalled();
    expect(base).toHaveAccessibleDescription(
      '«1,000» se lee como 1.000 (la coma separa los miles). Debe estar entre 0 y 366. Si quieres 1, escribe «1».',
    );
    await usuario.clear(base);
    await usuario.type(base, '1{Enter}');
    expect(cambio).toHaveBeenLastCalledWith(1);
    // Con decimales de verdad la lectura decimal sigue valiendo (G108): «2,125» en 0 a 10.
    render(<CampoNumero etiqueta="Umbral" valor={1} onCambio={cambio} min={0} max={10} />);
    const umbral = screen.getByLabelText('Umbral');
    await usuario.clear(umbral);
    await usuario.type(umbral, '5,000{Enter}');
    expect(umbral).toHaveAttribute('aria-invalid', 'true');
    await usuario.clear(umbral);
    await usuario.type(umbral, '2,125{Enter}');
    expect(cambio).toHaveBeenLastCalledWith(2.125);
    expect(umbral).not.toHaveAttribute('aria-invalid');
  });

  it('con permitirVacio, vaciar el campo devuelve null', async () => {
    const usuario = userEvent.setup();
    const cambio = vi.fn();
    render(<CampoNumero etiqueta="Tiempo máximo" valor={30} onCambio={cambio} permitirVacio />);
    await usuario.clear(screen.getByLabelText('Tiempo máximo'));
    await usuario.tab();
    expect(cambio).toHaveBeenCalledWith(null);
  });
});

describe('Selector', () => {
  it('cambia de opción', async () => {
    const cambio = vi.fn();
    render(
      <Selector
        etiqueta="Spread"
        valor="log"
        onCambio={cambio}
        opciones={[
          { valor: 'log', etiqueta: 'Logarítmico' },
          { valor: 'precio', etiqueta: 'En precios' },
        ]}
      />,
    );
    await userEvent.selectOptions(screen.getByLabelText('Spread'), 'precio');
    expect(cambio).toHaveBeenCalledWith('precio');
  });
});

describe('TablaDatos', () => {
  const filas = Array.from({ length: 12 }, (_, i) => ({
    fecha: `2020-01-${String(i + 1).padStart(2, '0')}`,
    pnl: i * 1000.5,
  }));

  it('tiene título, alinea los números y limita las filas', async () => {
    render(
      <TablaDatos
        titulo="Operaciones"
        filas={filas}
        claveFila={(f) => f.fecha}
        maxFilas={5}
        columnas={[
          { clave: 'fecha', titulo: 'Fecha', valor: (f) => f.fecha },
          { clave: 'pnl', titulo: 'PnL', numerica: true, valor: (f) => String(f.pnl) },
        ]}
      />,
    );
    const tabla = screen.getByRole('table', { name: 'Operaciones' });
    expect(within(tabla).getAllByRole('row')).toHaveLength(6);
    expect(within(tabla).getByRole('columnheader', { name: 'PnL' })).toHaveClass('text-right');
    await userEvent.click(
      screen.getByRole('button', { name: /Mostrar todas \(12 filas; 7 ocultas\)/ }),
    );
    expect(within(tabla).getAllByRole('row')).toHaveLength(13);
  });

  it('sin filas muestra el texto vacío', () => {
    render(
      <TablaDatos
        titulo="Vacía"
        filas={[]}
        claveFila={() => 'x'}
        vacio="Todavía no hay operaciones."
        columnas={[{ clave: 'a', titulo: 'A', valor: () => '' }]}
      />,
    );
    expect(screen.getByText('Todavía no hay operaciones.')).toBeInTheDocument();
  });
});

describe('Formula', () => {
  it('renderiza LaTeX con KaTeX (con MathML accesible)', () => {
    const { container } = render(
      <Formula tex="dX_t = \theta(\mu - X_t)\,dt + \sigma\,dW_t" bloque />,
    );
    expect(container.querySelector('.katex-display')).not.toBeNull();
    expect(container.querySelector('math')).not.toBeNull();
  });

  it('un LaTeX con error no rompe la página', () => {
    const { container } = render(<Formula tex="\frac{1}{" />);
    expect(container.querySelector('.katex-error, .katex')).not.toBeNull();
  });

  it('acepta una lectura en palabras', () => {
    render(<Formula tex="\beta" etiqueta="beta" />);
    expect(screen.getByRole('img', { name: 'beta' })).toBeInTheDocument();
  });
});

describe('FichaSerie', () => {
  const base: SeriesMetaOut = {
    asset: {
      symbol: '^GSPC',
      name: 'S&P 500',
      asset_class: 'indice',
      currency: 'USD',
      provider: 'yahoo',
      origin: 'HISTORICO',
      executable: false,
      suggested_proxy: 'SPY',
      notes: ['Índice: no se puede comprar directamente.'],
    },
    price_type: 'cierre_ajustado',
    snapshot_id: 'abc123',
    retrieved_at: '2026-10-10T11:30:00Z',
    coverage_start: '2010-01-04',
    coverage_end: '2026-10-09',
    n_obs: 4214,
  };

  it('muestra los metadatos de la sección 2.2', () => {
    render(<FichaSerie meta={base} titulo="Serie A" />);
    const ficha = screen.getByTestId('ficha-serie');
    expect(ficha).toHaveTextContent('S&P 500');
    expect(ficha).toHaveTextContent('2010-01-04 a 2026-10-09, 4.214 observaciones');
    expect(ficha).toHaveTextContent('2026-10-10 11:30 UTC');
    expect(ficha).toHaveTextContent('sugerido: SPY');
    expect(ficha).toHaveTextContent('no se sustituye en silencio');
    expect(ficha).toHaveTextContent('Yahoo Finance');
    expect(ficha).toHaveTextContent('Histórico');
    expect(within(ficha).queryByTestId('etiqueta-sintetico')).toBeNull();
  });

  it('datos SINTÉTICOS: etiqueta, semilla y sin fecha de descarga', () => {
    const sintetica: SeriesMetaOut = {
      ...base,
      asset: {
        ...base.asset,
        symbol: 'SINT-A',
        provider: 'synthetic',
        origin: 'SINTETICO',
        executable: true,
      },
      price_type: 'sintetico',
      retrieved_at: null,
      seed: 7,
    };
    render(<FichaSerie meta={sintetica} />);
    const ficha = screen.getByTestId('ficha-serie');
    expect(within(ficha).getAllByTestId('etiqueta-sintetico').length).toBeGreaterThan(0);
    expect(ficha).toHaveTextContent('No aplica (SINTÉTICO, semilla 7)');
  });

  it('moneda desconocida: avisa de que el análisis queda bloqueado', () => {
    render(<FichaSerie meta={{ ...base, asset: { ...base.asset, currency: null } }} />);
    expect(screen.getByTestId('ficha-serie')).toHaveTextContent('Desconocida');
  });
});

describe('EstadoVacio', () => {
  it('lleva a la pestaña indicada', async () => {
    render(<EstadoVacio titulo="Primero elige un par" pestana="universo" />);
    await act(async () => {
      await userEvent.click(screen.getByRole('button', { name: 'Ir a 1. Universo y datos' }));
    });
    expect(window.location.hash).toBe('#universo');
  });
});

describe('Foco del teclado (G101)', () => {
  // Revisión UX de la fase 3: el foco volvía a <body> tras «Analizar el par», «Ejecutar el
  // backtest» o al cerrar «¿Sustituir el par actual?».
  it('un botón que carga conserva el foco y no repite la acción', async () => {
    const usuario = userEvent.setup();
    const accion = vi.fn();
    const { rerender } = render(
      <Boton cargando={false} onClick={accion}>
        Analizar el par
      </Boton>,
    );
    const boton = screen.getByRole('button', { name: 'Analizar el par' });
    await usuario.click(boton);
    expect(accion).toHaveBeenCalledTimes(1);
    rerender(
      <Boton cargando onClick={accion}>
        Analizar el par
      </Boton>,
    );
    expect(boton).not.toBeDisabled();
    expect(boton).toHaveAttribute('aria-disabled', 'true');
    expect(boton).toHaveAttribute('aria-busy', 'true');
    expect(boton).toHaveFocus();
    await usuario.click(boton);
    await usuario.keyboard('{Enter}');
    expect(accion).toHaveBeenCalledTimes(1);
  });

  it('un botón de envío que carga no vuelve a enviar el formulario', async () => {
    const usuario = userEvent.setup();
    const enviar = vi.fn((e: { preventDefault: () => void }) => e.preventDefault());
    render(
      <form onSubmit={enviar}>
        <input aria-label="Semilla" />
        <Boton type="submit" cargando>
          Generar par SINTÉTICO
        </Boton>
      </form>,
    );
    await usuario.type(screen.getByLabelText('Semilla'), '7{Enter}');
    await usuario.click(screen.getByRole('button', { name: 'Generar par SINTÉTICO' }));
    expect(enviar).not.toHaveBeenCalled();
  });

  it('al cerrar el diálogo de confirmación el foco vuelve al botón que lo abrió', async () => {
    const usuario = userEvent.setup();
    function Prueba() {
      const [abierto, setAbierto] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setAbierto(true)}>
            Generar un par sintético…
          </button>
          {abierto && (
            <DialogoConfirmacion
              titulo="¿Sustituir el par actual?"
              textoConfirmar="Sustituir"
              onConfirmar={() => setAbierto(false)}
              onCancelar={() => setAbierto(false)}
            >
              Se perderá el análisis.
            </DialogoConfirmacion>
          )}
        </>
      );
    }
    render(<Prueba />);
    const abrir = screen.getByRole('button', { name: 'Generar un par sintético…' });
    await usuario.click(abrir);
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    await usuario.keyboard('{Escape}');
    expect(screen.queryByRole('button', { name: 'Cancelar' })).not.toBeInTheDocument();
    expect(abrir).toHaveFocus();
    await usuario.click(abrir);
    await usuario.click(screen.getByRole('button', { name: 'Sustituir' }));
    expect(abrir).toHaveFocus();
  });
});
