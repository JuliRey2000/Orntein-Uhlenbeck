// Código de Plotly tal como está instalado (para comprobar las claves del locale).
import plotlyMinificado from 'plotly.js-dist-min/plotly.min.js?raw';

import {
  abreviarEtiquetasPeriodo,
  COLORES,
  COLORES_SERIES,
  configBase,
  configSintetica,
  fusionarLayout,
  layoutBase,
  LOCALE_ES,
  lineaHorizontal,
  NOMBRE_PNG_SINTETICO,
  segmentosMuestra,
  trazaLinea,
  type PlotlyApi,
} from './plotly';

describe('ayudas de Plotly', () => {
  it('layoutBase usa separadores españoles y fechas ISO', () => {
    const l = layoutBase();
    expect(l.separators).toBe(',.');
    expect(l.hovermode).toBe('x unified');
    expect(l.xaxis?.type).toBe('date');
    expect(l.xaxis?.hoverformat).toBe('%Y-%m-%d');
    expect(l.yaxis?.separatethousands).toBe(true);
    expect(l.yaxis?.exponentformat).toBe('none');
    expect(l.annotations).toEqual([]);
  });

  it('sin eje de fechas: hover del punto más cercano', () => {
    const l = layoutBase({ ejeFechas: false, tituloX: 'z', tituloY: 'Frecuencia' });
    expect(l.hovermode).toBe('closest');
    expect(l.xaxis?.type).toBeUndefined();
    expect(l.xaxis?.separatethousands).toBe(true);
    expect(l.xaxis?.title).toEqual({ text: 'z' });
  });

  it('datos SINTÉTICOS: marca de agua', () => {
    const l = layoutBase({ sintetico: true });
    expect(l.annotations).toHaveLength(1);
    expect(l.annotations?.[0]?.text).toBe('SINTÉTICO');
  });

  it('configBase: sin logo, sin enlaces externos y locale «es» propio', () => {
    const c = configBase();
    expect(c.displaylogo).toBe(false);
    expect(c.showSendToCloud).toBe(false);
    expect(c.locale).toBe('es');
    expect(c.locales).toHaveProperty('es.format.decimal', ',');
    expect(c.locales).toHaveProperty('es.format.thousands', '.');
    expect(JSON.stringify(c)).not.toMatch(/https?:/);
    expect(configBase({ staticPlot: true }).staticPlot).toBe(true);
  });

  it('fusionarLayout concatena anotaciones y formas y fusiona ejes a un nivel', () => {
    const r = fusionarLayout(
      layoutBase({ sintetico: true }),
      { shapes: [lineaHorizontal(0)], yaxis: { title: { text: 'Spread' } } },
      { shapes: [lineaHorizontal(1)], annotations: [{ text: 'μ' }], height: 300 },
      undefined,
    );
    expect(r.shapes).toHaveLength(2);
    expect(r.annotations).toHaveLength(2);
    expect(r.height).toBe(300);
    expect(r.yaxis?.title).toEqual({ text: 'Spread' });
    expect(r.yaxis?.gridcolor).toBe(COLORES.rejilla);
    expect(r.separators).toBe(',.');
  });

  it('trazaLinea: línea de 2 px sin rellenar huecos', () => {
    const t = trazaLinea({ x: ['2020-01-01'], y: [1], nombre: 'A' }) as Record<string, unknown>;
    expect(t.type).toBe('scatter');
    expect(t.connectgaps).toBe(false);
    expect(t.line).toEqual({ color: COLORES_SERIES[0], width: 2, dash: 'solid' });
  });

  it('paleta categórica: 8 colores fijos y distintos', () => {
    expect(new Set(COLORES_SERIES).size).toBe(8);
    expect(COLORES.serieA).toBe(COLORES_SERIES[0]);
    expect(COLORES.serieB).toBe(COLORES_SERIES[1]);
  });

  it('segmentosMuestra fija el rango del eje X a los datos y la prueba (no a las etiquetas)', () => {
    const split = {
      train_start: '2018-01-01',
      train_end: '2021-06-30',
      validation_start: '2021-07-01',
      validation_end: '2022-08-05',
      test_start: '2022-08-08',
      test_end: '2023-09-29',
    };
    const s = segmentosMuestra(split);
    // Sin rango explícito, el autorango de Plotly incluía el ancho de «Prueba (reservada)»
    // y en un móvil estiraba el eje hasta 2026 (revisión UX de la fase 3).
    expect(s.xaxis).toEqual({ range: ['2018-01-01', '2023-09-29'], autorange: false });
    expect(s.shapes).toHaveLength(3);
    expect(s.annotations.map((a) => a.text)).toEqual([
      'Formación',
      'Validación',
      'Prueba (reservada)',
    ]);
    expect(segmentosMuestra(split, '2017-06-01').xaxis?.range).toEqual([
      '2017-06-01',
      '2023-09-29',
    ]);
    expect(segmentosMuestra(null)).toEqual({ shapes: [], annotations: [] });
    // En un gráfico estrecho se abrevian (el texto completo queda al pasar el cursor).
    const corto = abreviarEtiquetasPeriodo({
      annotations: [...s.annotations, { text: 'μ (referencia estadística del modelo)' }],
    });
    expect(corto.annotations?.map((a) => a.text)).toEqual([
      'Form.',
      'Valid.',
      'Prueba',
      'μ (referencia estadística del modelo)',
    ]);
    expect(corto.annotations?.[2]?.hovertext).toBe('Prueba (reservada)');
  });

  it('el locale «es» traduce los textos de la barra de la versión INSTALADA de Plotly', () => {
    const plotly = plotlyMinificado;
    // Textos que muestra la barra de herramientas (y sus avisos) en un gráfico cartesiano.
    const claves = [
      'Download plot as a PNG',
      'Preparing image - this may take a few seconds',
      'Image download succeeded',
      'Sorry, there was a problem downloading your image!',
      'Zoom',
      'Pan',
      'Zoom in',
      'Zoom out',
      'Autoscale',
      'Reset axes',
      'Double-click to zoom back out',
    ];
    for (const clave of claves) {
      expect(plotly, `plotly.min.js ya no usa «${clave}»`).toContain(`"${clave}"`);
      expect(LOCALE_ES.dictionary, `falta traducir «${clave}»`).toHaveProperty([clave]);
    }
  });

  it('PNG de un gráfico SINTÉTICO: prefijo SINTETICO_ y rótulo opaco en la imagen', () => {
    const descargar = vi.fn((_figura: unknown, _opciones: unknown) => Promise.resolve(''));
    const Plotly = { Icons: { camera: { svg: '' } }, downloadImage: descargar };
    const c = configSintetica(Plotly as unknown as PlotlyApi, configBase());
    expect(c.toImageButtonOptions?.filename).toBe(NOMBRE_PNG_SINTETICO);
    expect(NOMBRE_PNG_SINTETICO).toMatch(/^SINTETICO_/);
    expect(c.modeBarButtonsToRemove).toContain('toImage');
    const boton = c.modeBarButtonsToAdd?.[0];
    if (!boton || typeof boton === 'string') throw new Error('falta el botón de descarga');
    const gd = Object.assign(document.createElement('div'), {
      data: [{ type: 'scatter', y: [1] }],
      layout: { annotations: [{ text: 'SINTÉTICO' }] },
    });
    boton.click(gd as never, new MouseEvent('click'));
    expect(descargar).toHaveBeenCalledTimes(1);
    const [figura, opciones] = descargar.mock.calls[0] as [
      { layout: { annotations: { text: string }[] } },
      { filename: string },
    ];
    expect(opciones.filename).toBe(NOMBRE_PNG_SINTETICO);
    expect(figura.layout.annotations.map((a) => a.text).join(' ')).toContain('Datos SINTÉTICOS');
    // El gráfico de la pantalla no cambia.
    expect(gd.layout.annotations).toHaveLength(1);
  });

  it('redibujar un gráfico SINTÉTICO da la misma configuración a Plotly (sin newPlot en cada redibujado)', () => {
    // Plotly.react compara la configuración elemento a elemento: un botón nuevo en cada
    // llamada la hacía distinta, Plotly rehacía el gráfico entero cada vez y la prueba de un
    // estudio dejaba la página colgada (e2e de la pestaña 6).
    const Plotly = { Icons: { camera: { svg: '' } }, downloadImage: vi.fn() };
    const a = configSintetica(Plotly as unknown as PlotlyApi, configBase());
    const b = configSintetica(Plotly as unknown as PlotlyApi, configBase());
    expect(b.modeBarButtonsToAdd?.[0]).toBe(a.modeBarButtonsToAdd?.[0]);
    expect(b).toEqual(a);
  });
});
