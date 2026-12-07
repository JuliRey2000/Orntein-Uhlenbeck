import {
  analisisEfectivo,
  costesEfectivos,
  DEFECTOS_ANALISIS,
  DEFECTOS_COSTES,
  DEFECTOS_ESTRATEGIA,
  DEFECTOS_PESOS,
  DEFECTOS_RECALIBRACION,
  DEFECTOS_REJILLA,
  estrategiaEfectiva,
  mismosUmbrales,
  umbralesDe,
} from './defectos';

interface Propiedad {
  default?: unknown;
  description?: string;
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
  const esquema = openapi!.components.schemas[nombre];
  // Un nombre que no existe en el contrato no debe dar un objeto vacío que pase sin comprobar nada.
  if (esquema === undefined) throw new Error(`El contrato no tiene el esquema ${nombre}`);
  const props = esquema.properties ?? {};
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
    const split = defectosDe('SplitConfigIn');
    expect(Object.keys(analisis).length).toBeGreaterThan(5);
    expect(Object.keys(split).sort()).toEqual(['test', 'train', 'validation']);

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

  it.runIf(openapi !== undefined)('los de la fase 4 coinciden con los de la API', () => {
    const esquemas = openapi!.components.schemas;
    // Pesos del puntaje R1 (H5) y recalibración de β (sección C): defaults del contrato.
    expect(DEFECTOS_PESOS).toEqual(defectosDe('ScoreWeights'));
    expect(Object.keys(DEFECTOS_PESOS).sort()).toEqual(
      Object.keys(esquemas.ScoreWeights!.properties!).sort(),
    );
    expect(DEFECTOS_RECALIBRACION).toEqual(defectosDe('BetaRecalibration'));
    // La rejilla (H20) usa default_factory: sus valores solo están en la descripción.
    const rejilla = esquemas.ThresholdGridRequest!.properties!;
    const enDescripcion = (campo: string) => {
      const m = /Por defecto ([\d,; ]+)\./.exec(rejilla[campo]!.description ?? '');
      return m![1]!.split(';').map((v) => Number(v.trim().replace(',', '.')));
    };
    expect(DEFECTOS_REJILLA.entry_values).toEqual(enDescripcion('entry_values'));
    expect(DEFECTOS_REJILLA.exit_values).toEqual(enDescripcion('exit_values'));
    expect(rejilla.stop_values!.description).toMatch(/Null \(por defecto\) = el stop actual/);
    expect(DEFECTOS_REJILLA.stop_values).toBeNull();
    // Campos de procedencia que el store envía en el RunConfig (H28, H33), con null por defecto.
    for (const campo of ['threshold_tuning', 'selection_record', 'frozen_split']) {
      expect(esquemas.RunConfigIn!.properties).toHaveProperty(campo);
    }
    expect(esquemas.AnalysisConfigIn!.properties).toHaveProperty('fdr_family');
    expect(esquemas.UniverseRankRequest!.properties).toHaveProperty('threshold_tuning');
    expect(esquemas.StudyUpdate!.properties).toHaveProperty('threshold_tuning');
  });

  it('los pesos por defecto suman 1 y la rejilla por defecto tiene K = 20', () => {
    const suma = Object.values(DEFECTOS_PESOS).reduce((a, b) => a + b, 0);
    expect(Math.abs(suma - 1)).toBeLessThan(1e-12);
    expect(DEFECTOS_REJILLA.entry_values.length * DEFECTOS_REJILLA.exit_values.length).toBe(20);
    expect(DEFECTOS_REJILLA.entry_values).toContain(DEFECTOS_ESTRATEGIA.entry_z);
    expect(DEFECTOS_REJILLA.exit_values).toContain(DEFECTOS_ESTRATEGIA.exit_z);
  });

  it('umbralesDe completa con los valores por defecto y mismosUmbrales compara las tres', () => {
    expect(umbralesDe({})).toEqual({ entry_z: 2, exit_z: 0.5, stop_z: 3.5 });
    expect(umbralesDe({ entry_z: 2.25, stop_loss_pct: 0.1 })).toEqual({
      entry_z: 2.25,
      exit_z: 0.5,
      stop_z: 3.5,
    });
    const x = { entry_z: 2, exit_z: 0.5, stop_z: 3.5 };
    expect(mismosUmbrales(x, umbralesDe({}))).toBe(true);
    expect(mismosUmbrales(x, { ...x, stop_z: 3 })).toBe(false);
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
