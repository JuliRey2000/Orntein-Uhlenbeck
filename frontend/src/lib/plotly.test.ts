import {
  COLORES,
  COLORES_SERIES,
  configBase,
  fusionarLayout,
  layoutBase,
  lineaHorizontal,
  trazaLinea,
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
});
