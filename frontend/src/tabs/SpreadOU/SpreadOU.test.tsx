import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Annotation, Data, Layout, Shape } from 'plotly.js-dist-min';

import { api, type AnalysisOut, type OUValidOut, type RunConfigIn } from '@/api';
import type * as ModuloPlotly from '@/lib/plotly';
import { COLORES } from '@/lib/plotly';
import { labStore } from '@/store';

import cointegrado from './fixtures/analisis-cointegrado.json';
import datosInsuficientes from './fixtures/analisis-datos-insuficientes.json';
import independientes from './fixtures/analisis-independientes.json';
import SpreadOU from './index';

const plotly = vi.hoisted(() => ({
  react: vi.fn((div: HTMLElement) => {
    Object.assign(div, { on: vi.fn() });
    return Promise.resolve(div);
  }),
  purge: vi.fn(),
  Plots: { resize: vi.fn() },
}));

vi.mock('@/lib/plotly', async (original) => ({
  ...(await original<typeof ModuloPlotly>()),
  cargarPlotly: () => Promise.resolve(plotly),
}));

const COINT = cointegrado as unknown as AnalysisOut;
const INDEP = independientes as unknown as AnalysisOut;
const INSUF = datosInsuficientes as unknown as AnalysisOut;

function prepararPar(analisis: AnalysisOut, conAnalisis = true) {
  const a = analisis.analysis;
  labStore.setState((s) => ({
    par: {
      ...s.par,
      a: { provider: 'synthetic', symbol: a.symbol_a },
      b: { provider: 'synthetic', symbol: a.symbol_b },
    },
    analisis: conAnalisis ? analisis : null,
  }));
}

/** Trazas y layouts que recibió Plotly (simulado). */
function llamadasPlotly(): { datos: Data[]; layout: Partial<Layout> }[] {
  return plotly.react.mock.calls.map((c) => {
    const [, datos, layout] = c as unknown as [HTMLElement, Data[], Partial<Layout>];
    return { datos, layout };
  });
}

beforeEach(() => {
  labStore.getState().reiniciar();
  plotly.react.mockClear();
  vi.restoreAllMocks();
});

describe('Spread y modelo OU', () => {
  it('sin par: estado vacío que lleva a Universo', () => {
    render(<SpreadOU />);
    expect(screen.getByTestId('estado-vacio')).toHaveTextContent(
      'Primero elige un par en Universo y datos…',
    );
  });

  it('con par y sin análisis: analiza con la configuración del store, sin la prueba', async () => {
    const usuario = userEvent.setup();
    prepararPar(COINT, false);
    const analizar = vi.spyOn(api, 'analizar').mockResolvedValue(COINT);
    render(<SpreadOU />);
    await usuario.click(screen.getByTestId('boton-analizar-ou'));
    expect(analizar).toHaveBeenCalledTimes(1);
    const config = analizar.mock.calls[0]?.[0] as RunConfigIn;
    expect(config.include_test ?? false).toBe(false);
    await waitFor(() => expect(screen.getByTestId('valor-lambda')).toBeInTheDocument());
    await waitFor(() => expect(plotly.react).toHaveBeenCalled());
  });

  it('OU válido: α, β, λ, vida media, σ_eq, bandas, z, pronóstico, residuos y estabilidad', async () => {
    prepararPar(COINT);
    render(<SpreadOU />);
    expect(screen.getByTestId('estado-par-ou')).toHaveTextContent('Evidencia de cointegración');
    expect(screen.getByTestId('valor-beta')).toBeInTheDocument();
    expect(screen.getByTestId('interpretacion-beta')).not.toBeEmptyDOMElement();
    expect(screen.getByTestId('valor-b')).toHaveTextContent('0,9072');
    expect(screen.getByTestId('valor-lambda')).toHaveTextContent('0,09741');
    expect(screen.getByText('1/día de negociación')).toBeInTheDocument();
    expect(screen.getByTestId('valor-vida-media')).toHaveTextContent('7,1 días de negociación');
    expect(screen.getByTestId('valor-sigma-eq')).toHaveTextContent('0,02223');
    expect(screen.getByText(/≈ 2,22 %/)).toBeInTheDocument();
    expect(screen.getByTestId('vida-media-en-rango')).toBeInTheDocument();
    expect(screen.queryByTestId('ou-no-valido')).not.toBeInTheDocument();
    expect(screen.getByTestId('ultimo-z')).toHaveTextContent(/^[+-]\d/);
    expect(screen.getByTestId('origen-pronostico')).toHaveTextContent('2021-06-11');
    for (const h of ['1 día de negociación', '5 días de negociación', '20 días de negociación']) {
      expect(screen.getByText(h)).toBeInTheDocument();
    }
    expect(screen.getByTestId('mensaje-residuos')).toHaveTextContent('Ljung–Box');
    expect(screen.getByTestId('cv-lambda')).toHaveTextContent('0,30');
    expect(screen.getByTestId('nota-bandas')).toHaveTextContent('distribución estacionaria');
    expect(screen.getByTestId('nota-grafico')).toHaveTextContent('2022-08-05');
    // μ nunca como «valor justo» afirmado: solo como referencia estadística del modelo.
    expect(screen.getAllByText(/referencia estadística del modelo/).length).toBeGreaterThan(0);
    expect(document.body.textContent ?? '').not.toMatch(
      /estrategia ganadora|par rentable|cointegración garantizada/i,
    );

    await waitFor(() => expect(plotly.react).toHaveBeenCalled());
    const llamadas = llamadasPlotly();
    // El gráfico del spread lleva las bandas μ ± 1·σ_eq y μ ± 2·σ_eq.
    const conBandas = llamadas.find((l) =>
      (l.layout.shapes ?? []).some((s: Partial<Shape>) => s.fillcolor === COLORES.banda1),
    );
    expect(conBandas).toBeDefined();
    // F5: ningún gráfico con fechas dibuja la prueba.
    for (const { datos } of llamadas) {
      for (const traza of datos) {
        const x = (traza as { x?: unknown[] }).x ?? [];
        for (const v of x) {
          if (typeof v === 'string') expect(v <= '2022-08-05').toBe(true);
        }
      }
    }
  });

  it('OU no válido: aviso claro y nada de λ, vida media, bandas, z ni pronóstico', async () => {
    prepararPar(INDEP);
    render(<SpreadOU />);
    const aviso = screen.getByTestId('ou-no-valido');
    expect(aviso).toBeInTheDocument();
    expect(
      screen.getAllByText('El spread no muestra reversión estacionaria compatible con un OU')
        .length,
    ).toBeGreaterThan(0);
    expect(screen.getByTestId('valor-b')).toHaveTextContent('0,9904');
    expect(screen.getByTestId('spread-sin-bandas')).toBeInTheDocument();
    for (const id of [
      'valor-lambda',
      'valor-vida-media',
      'valor-mu',
      'valor-sigma',
      'valor-sigma-eq',
      'ultimo-z',
      'origen-pronostico',
      'mensaje-residuos',
      'cv-lambda',
      'nota-bandas',
    ]) {
      expect(screen.queryByTestId(id)).not.toBeInTheDocument();
    }
    for (const id of [
      'ou-parametros',
      'ou-zscore',
      'ou-pronostico',
      'ou-residuos',
      'ou-estabilidad',
    ]) {
      expect(document.getElementById(id)).toBeNull();
    }

    await waitFor(() => expect(plotly.react).toHaveBeenCalled());
    for (const { layout } of llamadasPlotly()) {
      const shapes = layout.shapes ?? [];
      expect(
        shapes.some(
          (s: Partial<Shape>) => s.fillcolor === COLORES.banda1 || s.fillcolor === COLORES.banda2,
        ),
      ).toBe(false);
      const textos = (layout.annotations ?? []).map((a: Partial<Annotation>) => a.text ?? '');
      expect(textos.some((t) => t.includes('μ') || t.includes('σ_eq'))).toBe(false);
    }
  });

  it('vida media mayor que 126 días: aviso con el mensaje de la API', () => {
    const ou = COINT.analysis.ou as OUValidOut;
    const mensaje =
      'Vida media de 150,0 días de negociación, por encima del máximo de 126: la reversión es demasiado lenta para operar con este horizonte.';
    const lenta: AnalysisOut = {
      ...COINT,
      analysis: {
        ...COINT.analysis,
        ou: { ...ou, half_life: 150, lam: Math.log(2) / 150 },
        discard_reasons: [{ code: 'VIDA_MEDIA_LARGA', status: null, message: mensaje }],
      },
    };
    prepararPar(lenta);
    render(<SpreadOU />);
    const aviso = screen.getByTestId('aviso-vida-media');
    expect(aviso).toHaveTextContent(mensaje);
    expect(screen.getByText(/Vida media mayor que 126 días/)).toBeInTheDocument();
    expect(screen.queryByTestId('vida-media-en-rango')).not.toBeInTheDocument();
  });

  it('vida media menor que 1 día: aviso aunque la API no mande el mensaje', () => {
    const ou = COINT.analysis.ou as OUValidOut;
    const rapida: AnalysisOut = {
      ...COINT,
      analysis: { ...COINT.analysis, ou: { ...ou, half_life: 0.5, lam: Math.log(2) / 0.5 } },
    };
    prepararPar(rapida);
    render(<SpreadOU />);
    expect(screen.getByTestId('aviso-vida-media')).toHaveTextContent('menos de un día');
  });

  it('datos insuficientes: ni α ni β ni OU, y lo dice', () => {
    prepararPar(INSUF);
    render(<SpreadOU />);
    expect(screen.getByTestId('hedge-no-disponible')).toBeInTheDocument();
    expect(screen.getByTestId('ou-no-disponible')).toBeInTheDocument();
    expect(screen.getByTestId('spread-no-disponible')).toBeInTheDocument();
    expect(screen.queryByTestId('valor-lambda')).not.toBeInTheDocument();
  });
});
