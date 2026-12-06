/**
 * Explicación de los dos errores que protegen el periodo de prueba (decisiones F25 y F44):
 * PERIODO_DE_PRUEBA_RESERVADO (las fechas que se mostrarían incluyen la prueba reservada
 * de un estudio) y PRUEBA_YA_MOSTRADA (la prueba de un estudio nuevo cae en fechas que otro
 * estudio del mismo par ya mostró). El mensaje exacto de la API se muestra aparte con
 * `MensajeError`; aquí se explica el porqué y se ofrece abrir el estudio implicado.
 *
 * Compartido (G82): lo usan el backtest, la comparación, los estudios y, en la fase 4, el
 * avance por ventanas y el ranking (`sujeto` nombra lo que mostraría esas fechas).
 */
import { aApiError } from '@/api';
import { formatRangoFechas } from '@/lib/format';

import { Aviso } from './Aviso';
import { Boton } from './Controles';

function texto(details: Record<string, unknown>, clave: string): string | null {
  const v = details[clave];
  return typeof v === 'string' ? v : null;
}

export function ErrorReservado({
  error,
  onAbrirEstudio,
  sujeto = 'Este backtest',
}: {
  error: unknown;
  /** Abre el estudio implicado (id) en la sección de estudios. */
  onAbrirEstudio?: (id: string) => void;
  /**
   * Qué mostraría las fechas reservadas, con mayúscula inicial (por defecto «Este backtest»;
   * p. ej. «Este avance por ventanas»).
   */
  sujeto?: string;
}) {
  if (error === null || error === undefined) return null;
  const e = aApiError(error);
  if (e.code !== 'PERIODO_DE_PRUEBA_RESERVADO' && e.code !== 'PRUEBA_YA_MOSTRADA') return null;
  const id = texto(e.details, 'study_id');
  const nombre = texto(e.details, 'estudio');
  const prueba = formatRangoFechas(texto(e.details, 'test_start'), texto(e.details, 'test_end'));
  const rango = e.details['rango_mostrado'];
  const mostrado =
    Array.isArray(rango) && typeof rango[0] === 'string' && typeof rango[1] === 'string'
      ? formatRangoFechas(rango[0], rango[1])
      : null;

  return (
    <div data-testid="explicacion-reservado" data-codigo={e.code}>
      {e.code === 'PERIODO_DE_PRUEBA_RESERVADO' ? (
        <Aviso tono="advertencia" titulo="¿Por qué no se puede simular ese periodo?">
          <p>
            El estudio {nombre ? <strong>«{nombre}»</strong> : 'de este par'} reservó su periodo de
            prueba ({prueba}) y todavía no ha ejecutado su prueba. {sujeto} mostraría
            {mostrado ? ` ${mostrado}` : ' esas fechas'}. Si pudieras ver la prueba con otros
            umbrales antes de ejecutarla dentro del estudio, acabarías eligiendo los umbrales
            mirándola y dejaría de ser una evaluación fuera de muestra.
          </p>
          <p className="mt-1">
            Opciones: usa un rango de datos que termine antes de{' '}
            {texto(e.details, 'test_start') ?? 'ese periodo'}, ejecuta primero la prueba del estudio
            o elimínalo si ya no lo necesitas.
          </p>
          {id && onAbrirEstudio && (
            <div className="mt-2">
              <Boton tamano="sm" onClick={() => onAbrirEstudio(id)}>
                Abrir el estudio{nombre ? ` «${nombre}»` : ''}
              </Boton>
            </div>
          )}
        </Aviso>
      ) : (
        <Aviso tono="advertencia" titulo="¿Por qué no se puede crear este estudio?">
          <p>
            Su periodo de prueba ({prueba}) cae en fechas que el estudio{' '}
            {nombre ? <strong>«{nombre}»</strong> : 'anterior'} ya mostró como formación o
            validación{mostrado ? ` (${mostrado})` : ''}. Esas fechas ya se vieron (y pudieron
            influir en tus decisiones), así que no serían una prueba fuera de muestra.
          </p>
          <p className="mt-1">
            Usa un rango de datos más largo, cuyo periodo de prueba empiece después de lo ya
            mostrado.
          </p>
          {id && onAbrirEstudio && (
            <div className="mt-2">
              <Boton tamano="sm" onClick={() => onAbrirEstudio(id)}>
                Abrir el estudio{nombre ? ` «${nombre}»` : ''}
              </Boton>
            </div>
          )}
        </Aviso>
      )}
    </div>
  );
}
