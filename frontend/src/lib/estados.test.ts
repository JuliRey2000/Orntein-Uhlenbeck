import {
  AVISO_EDUCATIVO,
  CODIGOS_QUE_BLOQUEAN_ESTRATEGIA,
  ESTADOS_PAR,
  ETIQUETAS_MOTIVO_SALIDA,
  ORDEN_ESTADOS,
  TITULOS_CAUSA,
  etiquetaProveedor,
  tituloCausa,
} from './estados';

// Contrato de la API, si está disponible (en la imagen Docker del frontend no lo está).
const contratos = import.meta.glob<string>('../../../backend/openapi.json', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const openapi = Object.values(contratos)[0];

/** Nombres en mayúsculas de openapi.json que NO son códigos de error (variables de entorno). */
const NO_SON_CODIGOS = new Set(['GIT_COMMIT', 'MRLAB_CORS_ORIGINS']);

/** Códigos nuevos de la fase 4 (decisión H25) y otros que el cliente muestra con tituloCausa. */
const CODIGOS_FASE4 = [
  'CONFIGURACION_ESTRATEGIA_INVALIDA',
  'CONFIGURACION_ANALISIS_INVALIDA',
  'REJILLA_INVALIDA',
  'PESOS_INVALIDOS',
  'UNIVERSO_DUPLICADO',
  'UNIVERSO_INSUFICIENTE',
  'UNIVERSO_SIN_HISTORIAL_COMUN',
  'RANKING_EN_CURSO',
  'TRABAJO_DE_OTRO_TIPO',
  'TRABAJO_NO_TERMINADO',
  'TRABAJO_SIN_RESULTADO',
  'RANKING_CONFIG_HASH_DISTINTO',
  'RANKING_CONFIG_VERSION_DESCONOCIDA',
  'RECALIBRACION_CON_Z_MOVIL',
  'RECALIBRACION_NO_DISPONIBLE_EN_AVANCE',
  'VENTANAS_INSUFICIENTES',
  'FAMILIA_FDR_NO_COINCIDE',
  'P_NO_CALCULABLE',
  'CALCULO_NO_POSIBLE',
  'RANKING_CONFIG_INVALIDO',
  'UNIVERSO_DEMASIADO_GRANDE',
  'DIVISION_INVALIDA',
  'SIN_ENGLE_GRANGER',
  'SERIE_NO_CARGADA',
  'UMBRALES_INCONSISTENTES',
];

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

  it('cada código nuevo de la fase 4 (H25) tiene su propio título en español', () => {
    for (const codigo of CODIGOS_FASE4) {
      expect([codigo, TITULOS_CAUSA[codigo]]).toEqual([codigo, expect.any(String)]);
      expect(tituloCausa(codigo)).not.toBe(codigo);
    }
    expect(tituloCausa('FAMILIA_FDR_NO_COINCIDE')).toBe(
      'La familia del ranking no corresponde a este par',
    );
  });

  it.runIf(openapi !== undefined)('cada código de error de openapi.json tiene título', () => {
    const codigos = new Set(openapi!.match(/\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/g) ?? []);
    const sinTitulo = [...codigos].filter((c) => !NO_SON_CODIGOS.has(c) && !TITULOS_CAUSA[c]);
    expect(sinTitulo).toEqual([]);
    expect(codigos.size).toBeGreaterThan(30);
  });

  it('los títulos no usan lenguaje promocional ni prometen nada', () => {
    const todo = Object.values(TITULOS_CAUSA).join(' ').toLowerCase();
    expect(todo).not.toMatch(
      /estrategia ganadora|par rentable|cointegración garantizada|óptim|mejor par|garantiza/,
    );
  });

  it('motivos de salida de la fase 4: fin de ventana y recalibración de β', () => {
    expect(ETIQUETAS_MOTIVO_SALIDA.fin_de_ventana).toBe('Fin de ventana');
    expect(ETIQUETAS_MOTIVO_SALIDA.recalibracion).toBe('Recalibración de β');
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
