/**
 * Filtro exploratorio de correlación (sección 3): OPCIONAL y desactivado por defecto.
 * Si se activa, el análisis añade la razón de descarte FILTRO_CORRELACION cuando la
 * correlación de Pearson en la FORMACIÓN es menor que el mínimo. Nunca cambia el estado
 * del par ni sustituye a la prueba de cointegración.
 */
import { Aviso, Boton, CampoNumero, Casilla, Dato, ListaDatos, Seccion } from '@/components';
import { tituloCausa } from '@/lib/estados';
import { formatNumber } from '@/lib/format';
import { irAPestana } from '@/lib/pestanas';
import { selectAnalisisPar, useConfigEfectiva, useLab, useShallow } from '@/store';

const AYUDA_MINIMO =
  'Correlación de Pearson mínima de los log-rendimientos en la formación. Por debajo, el par se marca como descartado por el filtro (sin cambiar su estado).';

export function FiltroCorrelacion() {
  const { analysis } = useConfigEfectiva();
  const { setAnalisis, cambiado } = useLab(
    useShallow((s) => ({
      setAnalisis: s.setAnalisis,
      cambiado:
        s.config.analysis.correlation_filter !== undefined ||
        s.config.analysis.correlation_min !== undefined,
    })),
  );
  const analisis = useLab(selectAnalisisPar);
  const activo = analysis.correlation_filter === true;
  const minimo = analysis.correlation_min ?? 0.5;
  const descarte = analisis?.discard_reasons.find((c) => c.code === 'FILTRO_CORRELACION');
  const correlacionFormacion = analisis?.correlation_train;

  return (
    <Seccion
      id="filtro-correlacion"
      titulo="Filtro exploratorio de correlación (opcional)"
      ayuda="Un atajo para descartar pares que apenas se mueven juntos. Desactivado por defecto: nunca es una prueba de cointegración."
      descripcion={
        <p>
          Algunos operadores descartan de entrada los pares poco correlacionados. Aquí es opcional y
          está <strong>desactivado por defecto</strong>: un par con correlación baja puede estar
          cointegrado (mira el ejemplo de arriba), así que el filtro puede dejar fuera relaciones
          válidas.
        </p>
      }
      acciones={
        cambiado ? (
          <Boton
            tamano="sm"
            variante="sutil"
            onClick={() =>
              setAnalisis({ correlation_filter: undefined, correlation_min: undefined })
            }
          >
            Restablecer el filtro
          </Boton>
        ) : undefined
      }
    >
      <div className="space-y-4" data-testid="filtro-correlacion">
        <div className="flex flex-wrap items-end gap-6">
          <Casilla
            etiqueta="Aplicar el filtro de correlación en el análisis"
            marcada={activo}
            onCambio={(v) => setAnalisis({ correlation_filter: v })}
            ayuda="Si está activo, el análisis del par añade una razón de descarte cuando la correlación en formación es menor que el mínimo."
          />
          <CampoNumero
            className="w-44"
            etiqueta="Correlación mínima"
            valor={minimo}
            onCambio={(v) => {
              if (v !== null) setAnalisis({ correlation_min: v });
            }}
            min={-1}
            max={1}
            decimales={2}
            deshabilitado={!activo}
            ayuda={AYUDA_MINIMO}
          />
        </div>

        <Aviso tono="info" titulo="Cómo funciona">
          <ul className="list-disc space-y-1 pl-5">
            <li>
              Usa solo el tramo de <strong>formación</strong> (por defecto el 60 % inicial): la
              validación y la prueba no influyen en la decisión.
            </li>
            <li>
              No cambia el estado del par: si no lo supera, aparece como razón en «¿Por qué se
              descartó este par?».
            </li>
            <li>Cambiarlo borra el análisis actual del par: habrá que volver a analizarlo.</li>
          </ul>
        </Aviso>

        {analisis ? (
          <ListaDatos>
            <Dato
              etiqueta="Correlación en formación"
              valor={formatNumber(correlacionFormacion, 2)}
              ayuda="Pearson de los log-rendimientos del tramo de formación, calculada en el último análisis del par."
            />
            <Dato
              etiqueta="Filtro"
              valor={!activo ? 'Desactivado' : descarte ? 'No lo supera' : 'Lo supera'}
              unidad={activo ? `mínimo ${formatNumber(minimo, 2)}` : undefined}
              ayuda="Resultado del filtro en el último análisis. Es exploratorio: no dice nada sobre la cointegración."
            />
          </ListaDatos>
        ) : (
          <p className="text-sm text-tinta-suave">
            La correlación en formación aparece cuando se analiza el par en «3. Cointegración y
            ranking».{' '}
            <Boton tamano="sm" variante="sutil" onClick={() => irAPestana('cointegracion')}>
              Ir a 3. Cointegración y ranking
            </Boton>
          </p>
        )}

        {descarte && (
          <Aviso tono="advertencia" titulo={tituloCausa(descarte.code)}>
            <p>{descarte.message}</p>
            <p className="mt-1">
              Es una razón de descarte exploratoria: el estado del par lo decide la evidencia de
              cointegración y del OU, no la correlación.
            </p>
          </Aviso>
        )}
      </div>
    </Seccion>
  );
}
