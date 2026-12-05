/**
 * Cabecera de la pestaña: botón para analizar el par (POST /api/pairs/analyze con la
 * configuración del store), carga, error, estado del par con todas sus causas (A1) y la
 * configuración FIJADA que devolvió la API.
 */
import {
  Aviso,
  Boton,
  Cargando,
  EstadoPar,
  EstadoVacio,
  EtiquetaSintetico,
  MensajeError,
  Seccion,
  Tarjeta,
} from '@/components';
import {
  selectEsSintetico,
  selectEtiquetaPar,
  selectParCompleto,
  useLab,
  useOperacion,
  useShallow,
} from '@/store';

import { ConfiguracionFijada } from './ConfiguracionFijada';

export function AnalizarPar() {
  const parCompleto = useLab(selectParCompleto);
  const etiquetaPar = useLab(selectEtiquetaPar);
  const sintetico = useLab(selectEsSintetico);
  const { analisis, desactualizado } = useLab(
    useShallow((s) => ({ analisis: s.analisis, desactualizado: s.analisisDesactualizado })),
  );
  const analizar = useLab((s) => s.analizar);
  const limpiarError = useLab((s) => s.limpiarError);
  const { cargando, error } = useOperacion('analizar');

  if (!parCompleto) {
    return (
      <Seccion titulo="Analizar el par" id="coint-analizar">
        <EstadoVacio titulo="Primero elige un par en Universo y datos…" pestana="universo">
          La cointegración se prueba sobre dos series: elige o genera un par (por ejemplo, un par
          SINTÉTICO sin internet) y vuelve aquí para analizarlo.
        </EstadoVacio>
      </Seccion>
    );
  }

  const resultado = analisis?.analysis ?? null;

  return (
    <Seccion
      id="coint-analizar"
      titulo="Analizar el par"
      descripcion={
        <>
          <p>
            El análisis se hace <strong>solo con la muestra de formación</strong>: primero se
            comprueba que cada serie se comporte como un precio (I(1)), luego se busca una relación
            de largo plazo entre ellas (Engle–Granger en las dos direcciones), se corrige por haber
            hecho varias pruebas y se repite la prueba en ventanas para ver si la relación se
            sostiene. El resultado es uno de cinco estados, siempre con sus causas.
          </p>
        </>
      }
      acciones={
        <>
          {sintetico && <EtiquetaSintetico />}
          <Boton
            variante="primario"
            cargando={cargando}
            onClick={() => void analizar()}
            data-testid="boton-analizar"
          >
            {resultado ? 'Volver a analizar el par' : 'Analizar el par'}
          </Boton>
        </>
      }
    >
      <p className="text-sm">
        <span className="font-medium">Par actual: </span>
        <span className="font-semibold">{etiquetaPar}</span>
      </p>

      {cargando && <Cargando texto="Analizando el par (pruebas, spread y OU)…" />}
      <MensajeError
        error={error}
        titulo="No se pudo analizar el par"
        onReintentar={() => void analizar()}
        onCerrar={() => limpiarError('analizar')}
      />

      {!resultado && !cargando && !error && (
        <Aviso tono="info" titulo="Todavía no hay un análisis con estos parámetros">
          Pulsa «Analizar el par». Si cambias un parámetro del análisis, el resultado anterior se
          borra para no mezclar configuraciones.
        </Aviso>
      )}

      {resultado && analisis && (
        <div className="grid gap-4 lg:grid-cols-2 *:min-w-0">
          <Tarjeta
            titulo="Estado del par"
            ayuda="Uno de exactamente cinco estados, con todas sus causas por orden de precedencia (decisiones E6 y A1)."
          >
            <div data-testid="estado-analisis">
              <EstadoPar estado={resultado.status} causas={resultado.causes} />
            </div>
            {desactualizado && (
              <Aviso tono="advertencia" className="mt-3">
                La estrategia o los costes cambiaron después del análisis. El estado y las pruebas
                de esta pestaña siguen valiendo; las razones de descarte que dependen de la
                simulación pueden cambiar: vuelve a analizar para actualizarlas.
              </Aviso>
            )}
            <p className="mt-3 text-xs text-tinta-suave">
              Las razones de descarte para operar (OU no válido, vida media, costes…) están en el
              panel lateral «¿Por qué se descartó este par?».
            </p>
          </Tarjeta>
          <Tarjeta
            titulo="Configuración fijada"
            ayuda="La API completa los valores por defecto y fija instantáneas, fechas de corte y semillas: esta es la configuración que se exporta y se reproduce."
            acciones={sintetico ? <EtiquetaSintetico tamano="sm" /> : undefined}
          >
            <p className="mb-2 text-sm">
              <span className="font-medium">Hash: </span>
              <code className="text-xs break-all" data-testid="hash-configuracion">
                {analisis.config.config_hash ?? '—'}
              </code>
            </p>
            <details>
              <summary className="cursor-pointer text-sm font-semibold text-acento">
                Ver instantáneas, fechas de corte, parámetros y hash
              </summary>
              <div className="mt-3">
                <ConfiguracionFijada config={analisis.config} />
              </div>
            </details>
          </Tarjeta>
        </div>
      )}
    </Seccion>
  );
}
