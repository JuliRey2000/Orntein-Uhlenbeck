/**
 * Explicación pedagógica de los errores de la API que protegen el periodo de prueba
 * (decisiones F25 y F44). El mensaje exacto de la API se muestra aparte con
 * `MensajeError`; aquí solo se explica el porqué.
 */
import { aApiError } from '@/api';
import { Aviso, Boton } from '@/components';
import { irAPestana } from '@/lib/pestanas';

export function ExplicacionPeriodoReservado({ error }: { error: unknown }) {
  if (error === null || error === undefined) return null;
  const e = aApiError(error);
  if (e.code !== 'PERIODO_DE_PRUEBA_RESERVADO') return null;
  return (
    <Aviso tono="advertencia" titulo="¿Por qué no se puede analizar ese periodo?">
      <p>
        Un estudio de este par reservó su periodo de prueba y todavía no ha ejecutado su prueba.
        Mientras tanto, ningún análisis ni backtest fuera de ese estudio puede mostrar esas fechas:
        si pudieras verlas con otros umbrales antes de ejecutar la prueba, acabarías eligiendo los
        umbrales mirando la prueba, y dejaría de ser una evaluación fuera de muestra.
      </p>
      <p className="mt-1">
        Puedes usar un rango de fechas que termine antes de ese periodo, ejecutar primero la prueba
        del estudio o eliminarlo si ya no lo necesitas (sección «Estudio y prueba fuera de muestra»
        de la pestaña 6).
      </p>
      <div className="mt-2">
        <Boton tamano="sm" onClick={() => irAPestana('backtest')}>
          Ir a 6. Backtest y riesgo
        </Boton>
      </div>
    </Aviso>
  );
}
