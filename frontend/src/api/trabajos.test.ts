// @vitest-environment node
import type { JobOut } from './schema';
import {
  ETIQUETAS_TIPO_TRABAJO,
  TIPOS_TRABAJO,
  resultadoAvance,
  resultadoComparacion,
  resultadoDeTipo,
  resultadoRanking,
} from './trabajos';

/** Trabajo completado con un resultado arbitrario (las pruebas solo leen `kind`). */
function trabajo(kind: string, result: unknown): JobOut {
  return {
    id: 'j1',
    kind,
    status: 'completado',
    progress: 1,
    message: '',
    result: result as JobOut['result'],
  } as JobOut;
}

describe('resultado de un trabajo, discriminado por kind (H12)', () => {
  const comparacion = { kind: 'comparacion', items: [] };
  const ranking = { kind: 'ranking', rows: [], discarded: [], family_tests: [] };
  const avance = { kind: 'avance_por_ventanas', windows: [], aggregate: {} };

  it('cada helper devuelve solo el resultado de su tipo', () => {
    expect(resultadoComparacion(trabajo('comparacion', comparacion))).toBe(comparacion);
    expect(resultadoRanking(trabajo('ranking', ranking))).toBe(ranking);
    expect(resultadoAvance(trabajo('avance_por_ventanas', avance))).toBe(avance);

    expect(resultadoRanking(trabajo('comparacion', comparacion))).toBeNull();
    expect(resultadoAvance(trabajo('comparacion', comparacion))).toBeNull();
    expect(resultadoComparacion(trabajo('ranking', ranking))).toBeNull();
    expect(resultadoAvance(trabajo('ranking', ranking))).toBeNull();
    expect(resultadoComparacion(trabajo('avance_por_ventanas', avance))).toBeNull();
    expect(resultadoRanking(trabajo('avance_por_ventanas', avance))).toBeNull();
  });

  it('un resultado con «items» que no es de kind «comparacion» NO es una comparación', () => {
    // Regresión de H12: la unión antigua se resolvía por los campos presentes («items»).
    const conItems = { kind: 'ranking', items: [{ a: 'KO' }], rows: [] };
    expect(resultadoComparacion(trabajo('ranking', conItems))).toBeNull();
    expect(resultadoRanking(trabajo('ranking', conItems))).toBe(conItems);
    // Y una comparación sin kind (forma de otra versión de la API) no se acepta a ciegas.
    expect(resultadoComparacion(trabajo('comparacion', { items: [] }))).toBeNull();
  });

  it('sin resultado (en curso, cancelado, con error) o con un valor raro → null', () => {
    const enCurso = { ...trabajo('ranking', null), status: 'en_curso' } as JobOut;
    expect(resultadoRanking(enCurso)).toBeNull();
    expect(resultadoRanking({ result: undefined })).toBeNull();
    expect(resultadoRanking(null)).toBeNull();
    expect(resultadoRanking(undefined)).toBeNull();
    for (const raro of [[], 'ranking', 3, { kind: 3 }]) {
      expect(resultadoRanking(trabajo('ranking', raro))).toBeNull();
    }
  });

  it('resultadoDeTipo admite los tres literales de kind', () => {
    expect(Object.values(TIPOS_TRABAJO).sort()).toEqual(
      ['avance_por_ventanas', 'comparacion', 'ranking'].sort(),
    );
    for (const tipo of Object.values(TIPOS_TRABAJO)) {
      const r = { kind: tipo };
      expect(resultadoDeTipo(trabajo(tipo, r), tipo)).toBe(r);
      expect(ETIQUETAS_TIPO_TRABAJO[tipo]).toMatch(/^[A-ZÁÉÍÓÚ]/);
    }
    expect(ETIQUETAS_TIPO_TRABAJO.avance_por_ventanas).toBe('Avance por ventanas (walk-forward)');
  });
});
