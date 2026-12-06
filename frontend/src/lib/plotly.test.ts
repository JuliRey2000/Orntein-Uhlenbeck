// Código de Plotly tal como está instalado (para comprobar las claves del locale).
import plotlyMinificado from 'plotly.js-dist-min/plotly.min.js?raw';

import {
  ajustarEtiquetasPeriodo,
  etiquetasOcultas,
  formasEtiquetasPeriodo,
  COLORES,
  COLORES_SERIES,
  configBase,
  configSintetica,
  ESCALA_DIVERGENTE,
  fusionarLayout,
  layoutBase,
  LOCALE_ES,
  lineaHorizontal,
  NOMBRE_PNG_SINTETICO,
  segmentosMuestra,
  trazaLinea,
  trazaMapaCalorBase,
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

  it('colores de las salidas de la fase 4: contraste ≥ 4,5:1 y distintos de las líneas', () => {
    const lineal = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    const luminancia = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => lineal(parseInt(hex.slice(i, i + 2), 16) / 255));
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const contraste = (hex: string) => 1.05 / (luminancia(hex) + 0.05);
    for (const color of [COLORES.recalibracion, COLORES.finDeVentana]) {
      expect(contraste(color)).toBeGreaterThanOrEqual(4.5);
      // Ninguno coincide con un color de línea, umbral o serie.
      const otros = Object.entries(COLORES)
        .filter(([k]) => k !== 'recalibracion' && k !== 'finDeVentana')
        .map(([, v]) => v);
      expect(otros).not.toContain(color);
      expect(COLORES_SERIES as readonly string[]).not.toContain(color);
    }
    expect(COLORES.recalibracion).not.toBe(COLORES.finDeVentana);
    // El rosa claro de la paleta no llegaba a 3:1 (por eso no se usa para una marca).
    expect(contraste(COLORES_SERIES[4])).toBeLessThan(3);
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
    const corto = ajustarEtiquetasPeriodo(
      { annotations: [...s.annotations, { text: 'μ (referencia estadística del modelo)' }] },
      390,
    );
    expect(corto.annotations?.map((a) => a.text)).toEqual([
      'Form.',
      'Valid.',
      'Prueba',
      'μ (referencia estadística del modelo)',
    ]);
    expect(corto.annotations?.[2]?.hovertext).toBe('Prueba (reservada)');
  });

  it('segmentosMuestra con el corte de un estudio: nada de validación sin datos (G115)', () => {
    // Revisión de la fase 3 (ronda 3): con la prueba pendiente de un estudio que empieza
    // antes que la de la división, se sombreaba como «Validación» un tramo sin datos y la
    // prueba reservada empezaba en la fecha de la división.
    const split = {
      train_start: '2018-01-01',
      train_end: '2021-06-11',
      validation_start: '2021-06-14',
      validation_end: '2022-08-05',
      test_start: '2022-08-08',
      test_end: '2023-09-29',
    };
    const corte = { ultimo: '2022-01-07', inicio: '2022-01-10', fin: '2023-09-29' };
    const s = segmentosMuestra(split, null, corte);
    expect(s.shapes.map((f) => [String(f.x0), String(f.x1)])).toEqual([
      ['2018-01-01', '2021-06-11'],
      ['2021-06-14', '2022-01-07'],
      ['2022-01-10', '2023-09-29'],
    ]);
    expect(s.annotations.map((a) => [a.text, String(a.x)])).toEqual([
      ['Formación', '2018-01-01'],
      ['Validación', '2021-06-14'],
      ['Prueba (reservada)', '2022-01-10'],
    ]);
    expect(s.xaxis?.range).toEqual(['2018-01-01', '2023-09-29']);
    // Si la prueba del estudio empieza dentro de la formación, no hay validación que sombrear;
    // si termina antes que la de la división, la reserva llega hasta el final de esta.
    const temprano = segmentosMuestra(split, null, {
      ultimo: '2020-01-03',
      inicio: '2020-01-06',
      fin: '2021-01-29',
    });
    expect(temprano.shapes.map((f) => [String(f.x0), String(f.x1)])).toEqual([
      ['2018-01-01', '2020-01-03'],
      ['2020-01-06', '2023-09-29'],
    ]);
    expect(temprano.annotations.map((a) => a.text)).toEqual(['Formación', 'Prueba (reservada)']);
    // Sin división (API llamada sin «split»), solo la prueba reservada del estudio.
    const sinDivision = segmentosMuestra(null, '2018-01-01', corte);
    expect(sinDivision.annotations.map((a) => a.text)).toEqual(['Prueba (reservada)']);
    expect(sinDivision.xaxis?.range).toEqual(['2018-01-01', '2023-09-29']);
  });

  it('una etiqueta que no cabe en su segmento se abrevia o se oculta, nunca pisa la siguiente (G116)', () => {
    // Revisión de la fase 3 (ronda 4): con el corte de un estudio 50/20/30 pendiente, la
    // validación sombreada dura unos 7 meses; a 390 px «Valid.» era más ancha que su franja y
    // se leía «ValidPrueba».
    const split = {
      train_start: '2018-01-01',
      train_end: '2021-06-11',
      validation_start: '2021-06-14',
      validation_end: '2022-08-05',
      test_start: '2022-08-08',
      test_end: '2023-09-29',
    };
    const corte = { ultimo: '2022-01-07', inicio: '2022-01-10', fin: '2023-09-29' };
    const margin = { l: 56, r: 16 };
    const conCorte = { ...segmentosMuestra(split, null, corte), margin };
    // 330 px: el ancho del gráfico en un teléfono de 390 px.
    expect(formasEtiquetasPeriodo(conCorte, 330)).toEqual(['corta', 'oculta', 'corta']);
    const ajustado = ajustarEtiquetasPeriodo(conCorte, 330);
    expect(ajustado.annotations?.map((a) => [a.text, a.visible])).toEqual([
      ['Form.', undefined],
      ['Validación', false],
      ['Prueba', undefined],
    ]);
    expect(etiquetasOcultas(ajustado)).toEqual([
      { texto: 'Validación', color: COLORES.validacion },
    ]);
    // Con más ancho cabe abreviada y, en escritorio, completa.
    expect(formasEtiquetasPeriodo(conCorte, 560)).toEqual(['corta', 'corta', 'corta']);
    expect(formasEtiquetasPeriodo(conCorte, 1100)).toEqual(['completa', 'completa', 'completa']);
    // A 700 px (≥ 640) la completa no cabe en ~59 px de franja: se abrevia, no se oculta.
    expect(formasEtiquetasPeriodo(conCorte, 700)).toEqual(['completa', 'corta', 'completa']);
    // Sin el corte del estudio (validación de 14 meses) «Valid.» cabe también a 330 px.
    const sinCorte = { ...segmentosMuestra(split), margin };
    expect(formasEtiquetasPeriodo(sinCorte, 330)).toEqual(['corta', 'corta', 'corta']);
    expect(etiquetasOcultas(ajustarEtiquetasPeriodo(sinCorte, 330))).toEqual([]);
    // Sin medir el ancho (0) o sin rango de fechas, no se oculta nada.
    expect(formasEtiquetasPeriodo(conCorte, 0)).toEqual(['completa', 'completa', 'completa']);
    expect(formasEtiquetasPeriodo({ ...conCorte, xaxis: {} }, 330)).toEqual([
      'corta',
      'corta',
      'corta',
    ]);
  });

  it('mide el texto: a 360 px con la división por defecto «Valid.» cabe y se dibuja (G122)', () => {
    // Revisión de la fase 3 (ronda 4): la estimación por lo alto (6,5 px por carácter) ocultaba
    // «Valid.» (28,5 px reales a 11 px) en la franja de validación de unos 43 px de un móvil de
    // 360 px, el caso más habitual (sin estudio, división 60/20/20).
    const split = {
      train_start: '2018-01-01',
      train_end: '2021-06-11',
      validation_start: '2021-06-14',
      validation_end: '2022-08-05',
      test_start: '2022-08-08',
      test_end: '2023-09-29',
    };
    const margin = { l: 56, r: 16 };
    const porDefecto = { ...segmentosMuestra(split), margin };
    const medir = (texto: string) => texto.length * 4.75; // «Valid.» = 28,5 px, como en Chromium
    // 290 px: el ancho del gráfico en un teléfono de 360 px (área de datos de 218 px).
    expect(formasEtiquetasPeriodo(porDefecto, 290, () => null)).toEqual([
      'corta',
      'oculta',
      'corta',
    ]);
    expect(formasEtiquetasPeriodo(porDefecto, 290, medir)).toEqual(['corta', 'corta', 'corta']);
    // Lo que de verdad no cabe se sigue ocultando: la validación de ~26 px del corte de un estudio.
    const corte = { ultimo: '2022-01-07', inicio: '2022-01-10', fin: '2023-09-29' };
    const conCorte = { ...segmentosMuestra(split, null, corte), margin };
    expect(formasEtiquetasPeriodo(conCorte, 330, medir)).toEqual(['corta', 'oculta', 'corta']);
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

describe('mapa de calor común (G27, G82)', () => {
  it('la escala divergente es simétrica: gris neutro en el centro, rojo y azul en los extremos', () => {
    expect(ESCALA_DIVERGENTE.map(([p]) => p)).toEqual([0, 0.25, 0.5, 0.75, 1]);
    expect(ESCALA_DIVERGENTE[2]).toEqual([0.5, '#efefef']);
    expect(ESCALA_DIVERGENTE[0]?.[1]).toBe('#a32627');
    expect(ESCALA_DIVERGENTE[4]?.[1]).toBe('#1757ac');
  });

  it('trazaMapaCalorBase: estilo común, texto opcional y centro por defecto', () => {
    const t = trazaMapaCalorBase({
      z: [
        [1, null],
        [0.5, 1],
      ],
      x: ['A', 'B'],
      y: ['A', 'B'],
      texto: [
        ['1,00', ''],
        ['0,50', '1,00'],
      ],
      zmin: -1,
      zmax: 1,
      hovertemplate: '%{z}<extra></extra>',
      tituloBarra: 'ρ',
    }) as Record<string, unknown>;
    expect(t).toMatchObject({
      type: 'heatmap',
      zmin: -1,
      zmax: 1,
      zmid: 0,
      colorscale: ESCALA_DIVERGENTE,
      texttemplate: '%{text}',
      xgap: 2,
      ygap: 2,
      colorbar: { title: { text: 'ρ' }, thickness: 12, tickformat: '.1f' },
    });
    // La celda sin dato queda vacía (null), nunca se rellena.
    expect((t.z as (number | null)[][])[0]?.[1]).toBeNull();

    const sinTexto = trazaMapaCalorBase({
      z: [[0.1]],
      x: [1.5],
      y: [0.25],
      hovertemplate: '%{z}',
      formatoBarra: '.2f',
    }) as Record<string, unknown>;
    expect(sinTexto).not.toHaveProperty('text');
    expect(sinTexto).not.toHaveProperty('zmid');
    expect(sinTexto.colorbar).toEqual({ thickness: 12, tickformat: '.2f' });
  });
});
