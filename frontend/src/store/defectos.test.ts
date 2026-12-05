import {
  analisisEfectivo,
  costesEfectivos,
  DEFECTOS_ANALISIS,
  DEFECTOS_COSTES,
  DEFECTOS_ESTRATEGIA,
  estrategiaEfectiva,
} from './defectos';

interface Propiedad {
  default?: unknown;
}
interface Esquema {
  properties?: Record<string, Propiedad>;
}
interface OpenApi {
  components: { schemas: Record<string, Esquema> };
}

// Contrato del backend, si está disponible (en la imagen Docker del frontend no lo está).
const contratos = import.meta.glob<OpenApi>('../../../backend/openapi.json', {
  import: 'default',
  eager: true,
});
const openapi = Object.values(contratos)[0];

function defectosDe(nombre: string): Record<string, unknown> {
  const props = openapi!.components.schemas[nombre]?.properties ?? {};
  return Object.fromEntries(
    Object.entries(props)
      .filter(([, p]) => 'default' in p)
      .map(([k, p]) => [k, p.default]),
  );
}

describe('valores por defecto', () => {
  it.runIf(openapi !== undefined)('coinciden con los de la API (openapi.json)', () => {
    const analisis = defectosDe('AnalysisConfigIn');
    const estrategia = defectosDe('StrategyParamsIn');
    const costes = defectosDe('CostParamsIn');
    const split = defectosDe('SplitIn');
    expect(Object.keys(analisis).length).toBeGreaterThan(5);

    for (const [k, v] of Object.entries(analisis)) {
      if (k === 'split') continue;
      expect([k, DEFECTOS_ANALISIS[k as keyof typeof DEFECTOS_ANALISIS]]).toEqual([k, v]);
    }
    expect(DEFECTOS_ANALISIS.split).toEqual({ ...DEFECTOS_ANALISIS.split, ...split });
    for (const [k, v] of Object.entries(estrategia)) {
      expect([k, DEFECTOS_ESTRATEGIA[k as keyof typeof DEFECTOS_ESTRATEGIA]]).toEqual([k, v]);
    }
    for (const [k, v] of Object.entries(costes)) {
      expect([k, DEFECTOS_COSTES[k as keyof typeof DEFECTOS_COSTES]]).toEqual([k, v]);
    }
    // Y no falta ningún campo del contrato.
    expect(Object.keys(DEFECTOS_ESTRATEGIA).sort()).toEqual(
      Object.keys(openapi!.components.schemas.StrategyParamsIn!.properties!).sort(),
    );
    expect(Object.keys(DEFECTOS_COSTES).sort()).toEqual(
      Object.keys(openapi!.components.schemas.CostParamsIn!.properties!).sort(),
    );
    expect(Object.keys(DEFECTOS_ANALISIS).sort()).toEqual(
      Object.keys(openapi!.components.schemas.AnalysisConfigIn!.properties!).sort(),
    );
  });

  it('la configuración efectiva combina defectos y cambios (la división campo a campo)', () => {
    const a = analisisEfectivo({ alpha_level: 0.01, split: { train: 0.7 } });
    expect(a.alpha_level).toBe(0.01);
    expect(a.fdr_q).toBe(DEFECTOS_ANALISIS.fdr_q);
    expect(a.split).toEqual({ ...DEFECTOS_ANALISIS.split, train: 0.7 });
    expect(estrategiaEfectiva({ entry_z: 2.5 }).entry_z).toBe(2.5);
    expect(estrategiaEfectiva({}).exit_z).toBe(0.5);
    expect(costesEfectivos({ commission_bps: 1 })).toEqual({
      ...DEFECTOS_COSTES,
      commission_bps: 1,
    });
  });
});
