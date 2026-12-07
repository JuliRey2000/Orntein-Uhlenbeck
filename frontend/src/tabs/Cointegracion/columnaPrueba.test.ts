import type { StudySummaryOut, TestColumn } from '@/api';

import { columnaPruebaVigente, NOTA_ACTUALIZADA, NOTA_CREADO } from './columnaPrueba';

function resumen(id: string, cambios: Partial<StudySummaryOut> = {}): StudySummaryOut {
  return {
    id,
    name: `Estudio ${id}`,
    symbols: ['A', 'B'],
    created_at: '2026-12-06T10:00:00Z',
    updated_at: '2026-12-06T10:00:00Z',
    test_viewed: false,
    contaminated: false,
    synthetic: true,
    data_origin: 'sintetico',
    ...cambios,
  } as StudySummaryOut;
}

const SIN_ESTUDIO: TestColumn = {
  state: 'sin_estudio',
  note: 'sin estudio: la prueba sigue sin usar (se ejecuta en un estudio)',
};

describe('columna «Prueba» vigente (H58)', () => {
  it('sin cambios devuelve la del servidor', () => {
    expect(columnaPruebaVigente(SIN_ESTUDIO, undefined, [])).toBe(SIN_ESTUDIO);
    expect(columnaPruebaVigente(null, undefined, [])).toBeNull();
  });

  it('un estudio creado desde la fila la pone «pendiente (reservada)» aunque la lista no lo tenga', () => {
    const c = columnaPruebaVigente(SIN_ESTUDIO, { id: 'e1', nombre: 'Mi estudio' }, []);
    expect(c).toMatchObject({ state: 'pendiente', study_id: 'e1', study_name: 'Mi estudio' });
    expect(c?.note).toBe(`pendiente en el estudio «Mi estudio» (reservada); ${NOTA_CREADO}`);
  });

  it('la ejecución de la prueba en la pestaña 6 se ve sin recalcular el ranking', () => {
    const creado = { id: 'e1', nombre: 'Mi estudio' };
    expect(
      columnaPruebaVigente(SIN_ESTUDIO, creado, [resumen('e1', { test_viewed: true })])?.state,
    ).toBe('ejecutada');
    expect(
      columnaPruebaVigente(SIN_ESTUDIO, creado, [
        resumen('e1', { test_viewed: true, contaminated: true }),
      ])?.state,
    ).toBe('contaminada');
  });

  it('el estudio que nombra el servidor toma su estado actual de la lista', () => {
    const servidor: TestColumn = {
      state: 'pendiente',
      study_id: 'e9',
      study_name: 'Anterior',
      note: 'pendiente en el estudio «Anterior» (reservada)',
    };
    expect(columnaPruebaVigente(servidor, undefined, [resumen('e9')])).toBe(servidor);
    const c = columnaPruebaVigente(servidor, undefined, [resumen('e9', { test_viewed: true })]);
    expect(c?.state).toBe('ejecutada');
    expect(c?.note).toBe(`ejecutada en el estudio «Anterior» (limpia); ${NOTA_ACTUALIZADA}`);
    // Sin el estudio en la lista (eliminado o lista sin cargar): la del servidor.
    expect(columnaPruebaVigente(servidor, undefined, [])).toBe(servidor);
  });

  it('gana el estado más grave; en un empate, la del servidor', () => {
    const servidor: TestColumn = {
      state: 'ejecutada',
      study_id: 'e9',
      study_name: 'Anterior',
      note: 'ejecutada en el estudio «Anterior» (limpia)',
    };
    const creado = { id: 'e1', nombre: 'Nuevo' };
    expect(columnaPruebaVigente(servidor, creado, [])).toBe(servidor);
    expect(
      columnaPruebaVigente(servidor, creado, [
        resumen('e9', { test_viewed: true }),
        resumen('e1', { test_viewed: true, contaminated: true }),
      ])?.study_name,
    ).toBe('Nuevo');
  });
});
