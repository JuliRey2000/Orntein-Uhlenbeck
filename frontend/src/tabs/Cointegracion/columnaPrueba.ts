/**
 * Columna «Prueba (solo estudio)» vigente de una fila del ranking (H7 y H58).
 *
 * El servidor la calcula al terminar el ranking (`test_column`, con UNA lectura de los
 * estudios). Después, el alumno puede crear un estudio desde la misma fila o ejecutar la prueba
 * de un estudio en «6. Backtest y riesgo»: sin ponerla al día, la columna seguía diciendo «Sin
 * estudio» hasta recalcular el ranking. Aquí se combina con la lista de estudios del store
 * (`estudios`, que se vuelve a cargar al crear un estudio o ejecutar su prueba):
 *
 * - el estudio que nombra el servidor (`study_id`) toma su estado actual de la lista;
 * - un estudio creado desde esta vista para la fila cuenta como «pendiente (reservada)» hasta
 *   que la lista diga otra cosa (su prueba es la común del ranking: siempre se solapa).
 *
 * Como en el servidor, gana el estado más grave: contaminada > ejecutada > pendiente > sin
 * estudio. Nunca lleva métricas de la prueba (§17).
 */
import type { StudySummaryOut, TestColumn } from '@/api';

export type EstadoPrueba = TestColumn['state'];

/** Estudio creado desde la tabla del ranking para una fila. */
export interface EstudioDeFila {
  id: string;
  nombre: string;
}

const GRAVEDAD: Record<EstadoPrueba, number> = {
  sin_estudio: 0,
  pendiente: 1,
  ejecutada: 2,
  contaminada: 3,
};

/** Nota de la columna con el estado leído de la lista de estudios (mismas palabras que la API). */
const NOTAS: Record<Exclude<EstadoPrueba, 'sin_estudio'>, (estudio: string) => string> = {
  pendiente: (e) => `pendiente en el estudio «${e}» (reservada)`,
  ejecutada: (e) => `ejecutada en el estudio «${e}» (limpia)`,
  contaminada: (e) => `ejecutada en el estudio «${e}» (contaminada)`,
};

export const NOTA_ACTUALIZADA =
  'estado actualizado con la lista de estudios (el ranking la leyó al calcularse)';
export const NOTA_CREADO = 'estudio creado desde esta tabla después de calcular el ranking';

function estadoDe(e: StudySummaryOut): Exclude<EstadoPrueba, 'sin_estudio'> {
  if (!e.test_viewed) return 'pendiente';
  return e.contaminated ? 'contaminada' : 'ejecutada';
}

/** Columna «Prueba» vigente (o null si el servidor no la dio y no hay estudio creado aquí). */
export function columnaPruebaVigente(
  servidor: TestColumn | null | undefined,
  creado: EstudioDeFila | undefined,
  estudios: readonly StudySummaryOut[],
): TestColumn | null {
  const candidatas: TestColumn[] = [];
  if (servidor) {
    const resumen = servidor.study_id
      ? estudios.find((e) => e.id === servidor.study_id)
      : undefined;
    const estado = resumen ? estadoDe(resumen) : servidor.state;
    candidatas.push(
      resumen && estado !== servidor.state
        ? {
            ...servidor,
            state: estado,
            note: `${NOTAS[estado as Exclude<EstadoPrueba, 'sin_estudio'>](servidor.study_name ?? resumen.name)}; ${NOTA_ACTUALIZADA}`,
          }
        : servidor,
    );
  }
  if (creado && creado.id !== servidor?.study_id) {
    const resumen = estudios.find((e) => e.id === creado.id);
    const estado = resumen ? estadoDe(resumen) : 'pendiente';
    candidatas.push({
      state: estado,
      study_id: creado.id,
      study_name: creado.nombre,
      note: `${NOTAS[estado](creado.nombre)}; ${NOTA_CREADO}`,
    });
  }
  if (candidatas.length === 0) return null;
  // El primero gana los empates: el del servidor conserva su nota (motivo, reserva…).
  return candidatas.reduce((a, b) => (GRAVEDAD[b.state] > GRAVEDAD[a.state] ? b : a));
}
