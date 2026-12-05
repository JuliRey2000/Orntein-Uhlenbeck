import {
  AVISO_EDUCATIVO,
  CODIGOS_QUE_BLOQUEAN_ESTRATEGIA,
  ESTADOS_PAR,
  ORDEN_ESTADOS,
  etiquetaProveedor,
  tituloCausa,
} from './estados';

// Código del backend, si está disponible (en la imagen Docker del frontend no lo está).
const fuentes = import.meta.glob<string>('../../../backend/src/mrlab/analysis/pair_pipeline.py', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const pipeline = Object.values(fuentes)[0];

describe('estados del par', () => {
  it('el aviso educativo es el texto exacto de la especificación', () => {
    expect(AVISO_EDUCATIVO).toBe(
      'Herramienta educativa. No constituye asesoría de inversión. Resultados históricos y simulados no garantizan resultados futuros.',
    );
  });

  it('hay EXACTAMENTE cinco estados, con los textos exactos de la sección 4.5', () => {
    expect(Object.keys(ESTADOS_PAR)).toHaveLength(5);
    expect(ORDEN_ESTADOS).toHaveLength(5);
    expect(ORDEN_ESTADOS.map((e) => ESTADOS_PAR[e].etiqueta)).toEqual([
      '✅ Evidencia de cointegración en la ventana evaluada',
      '⚠️ Evidencia insuficiente',
      '⚠️ Supuestos dudosos',
      '⚠️ Resultado inestable entre ventanas',
      '⛔ Datos insuficientes',
    ]);
    for (const e of ORDEN_ESTADOS) {
      expect(ESTADOS_PAR[e].etiqueta).toBe(`${ESTADOS_PAR[e].icono} ${ESTADOS_PAR[e].texto}`);
    }
  });

  it('ningún texto sugiere que un par «funciona» ni habla de «valor justo»', () => {
    const todo = JSON.stringify(ESTADOS_PAR).toLowerCase();
    expect(todo).not.toMatch(/funciona|valor justo|rentable/);
  });

  it('títulos de causa: conocidos y respaldo legible para códigos nuevos', () => {
    expect(tituloCausa('OU_NO_ESTACIONARIO')).not.toBe('OU_NO_ESTACIONARIO');
    expect(tituloCausa('CODIGO_NUEVO_RARO')).toBe('Codigo nuevo raro');
    // Incidencia INFORMATIVA de fechas presentes en una sola serie: nunca «sin fechas comunes»
    // (salía junto a «1.364 observaciones comunes»; revisión de la fase 3).
    expect(tituloCausa('FECHAS_NO_COMUNES')).toBe(
      'Fechas presentes en una sola serie (se excluyen)',
    );
  });

  it('etiquetas de proveedor', () => {
    expect(etiquetaProveedor('synthetic')).toContain('SINTÉTICO');
    expect(etiquetaProveedor('otro')).toBe('otro');
  });

  it.runIf(pipeline !== undefined)(
    'los códigos que bloquean la estrategia coinciden con STRATEGY_BLOCKING_CODES del backend',
    () => {
      const bloque = /STRATEGY_BLOCKING_CODES = frozenset\(\s*\{([^}]*)\}/.exec(pipeline!);
      expect(bloque).not.toBeNull();
      const codigos = [...bloque![1]!.matchAll(/"([A-Z0-9_]+)"/g)].map((m) => m[1]).sort();
      expect([...CODIGOS_QUE_BLOQUEAN_ESTRATEGIA].sort()).toEqual(codigos);
    },
  );
});
