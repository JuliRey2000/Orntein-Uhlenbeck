import {
  Boton,
  Cargando,
  EstadoPar,
  EtiquetaSintetico,
  ListaDatos,
  MensajeError,
  Dato,
  Tarjeta,
} from '@/components';
import type { GlossaryTermOut } from '@/api';
import { ESTADOS_PAR, ORDEN_ESTADOS } from '@/lib/estados';

import { irASeccion } from '../indice';
import { SeccionAprende } from '../SeccionAprende';
import { useGlosario } from '../useGlosario';

const CONCEPTOS: Record<string, string> = {
  correlacion: 'Correlación',
  cointegracion: 'Cointegración',
  aptitud_ou: 'Aptitud para OU',
};

/** Quita «Nombre: » del principio del texto si repite el término que ya muestra la lista. */
function sinPrefijo(texto: string, nombre: string): string {
  const prefijo = `${nombre}:`;
  if (!texto.toLowerCase().startsWith(prefijo.toLowerCase())) return texto;
  const resto = texto.slice(prefijo.length).trimStart();
  return resto.charAt(0).toUpperCase() + resto.slice(1);
}

/** Id del elemento de un concepto de `terms` (destino de sus enlaces «Relacionados»). */
const idTermino = (id: string) => `glosario-termino-${id}`;

/**
 * Conceptos de la fase 4 (`glosario.terms`: ranking, avance por ventanas, recalibración de β y
 * rejilla), en el orden de la API. Los enlaces «Relacionados» se construyen desde `related`
 * (solo con ids presentes en `terms`) y son botones: llevan el foco al concepto sin tocar el hash
 * de la URL, que selecciona la pestaña.
 */
function TerminosFase4({ terminos }: { terminos: Readonly<Record<string, GlossaryTermOut>> }) {
  const entradas = Object.entries(terminos);
  if (entradas.length === 0) return null;
  return (
    <Tarjeta titulo="Ranking, avance por ventanas, recalibración de β y rejilla">
      <dl className="space-y-3 text-sm" data-testid="glosario-terminos">
        {entradas.map(([id, t]) => {
          const relacionados = t.related.filter((r) => r !== id && terminos[r] !== undefined);
          return (
            <div
              key={id}
              id={idTermino(id)}
              tabIndex={-1}
              data-testid={`termino-${id}`}
              className="scroll-mt-4 rounded-md p-1 focus-visible:outline-2 focus-visible:outline-acento"
            >
              <dt className="font-semibold">{t.term}</dt>
              <dd className="text-tinta-suave">{t.definition}</dd>
              {relacionados.length > 0 && (
                <dd className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="text-tinta-suave">Relacionados:</span>
                  {relacionados.map((r) => (
                    <button
                      key={r}
                      type="button"
                      className="rounded border border-borde px-1.5 py-0.5 text-acento underline hover:bg-acento-suave"
                      aria-label={`Ir al concepto «${terminos[r]!.term}»`}
                      onClick={() => irASeccion(idTermino(r))}
                    >
                      {terminos[r]!.term}
                    </button>
                  ))}
                </dd>
              )}
            </div>
          );
        })}
      </dl>
    </Tarjeta>
  );
}

/** Glosario de la API (GET /api/glossary): estados, conceptos, etiquetas y avisos. */
export function Glosario() {
  const { glosario, cargando, error, recargar } = useGlosario();

  return (
    <SeccionAprende
      id="aprende-glosario"
      descripcion="Los mismos textos que usa el laboratorio en sus ayudas, avisos y exportaciones."
    >
      {!glosario ? (
        cargando ? (
          <Cargando texto="Cargando el glosario…" />
        ) : error ? (
          <MensajeError
            error={error}
            titulo="No se pudo cargar el glosario"
            onReintentar={() => void recargar()}
          />
        ) : (
          <div className="space-y-2 rounded-lg border border-dashed border-borde bg-superficie px-4 py-6 text-center text-sm">
            <p>El glosario todavía no está disponible.</p>
            <Boton tamano="sm" variante="secundario" onClick={() => void recargar()}>
              Cargar el glosario
            </Boton>
          </div>
        )
      ) : (
        <div className="space-y-4" data-testid="glosario">
          <Tarjeta titulo="Los cinco estados de un par">
            <ul className="space-y-2 text-sm">
              {ORDEN_ESTADOS.map((e) => (
                <li key={e} className="flex flex-col gap-1 sm:flex-row sm:items-start sm:gap-3">
                  <EstadoPar estado={e} compacto className="shrink-0" />
                  <span className="text-tinta-suave">{ESTADOS_PAR[e].explicacion}</span>
                </li>
              ))}
            </ul>
          </Tarjeta>
          <div className="grid gap-4 lg:grid-cols-2">
            <Tarjeta titulo="Conceptos">
              <dl className="space-y-2 text-sm">
                {Object.entries(glosario.concepts).map(([clave, texto]) => {
                  const nombre = CONCEPTOS[clave] ?? clave;
                  return (
                    <div key={clave}>
                      <dt className="font-semibold">{nombre}</dt>
                      <dd className="text-tinta-suave">{sinPrefijo(texto, nombre)}</dd>
                    </div>
                  );
                })}
                <div>
                  <dt className="font-semibold">Correlación frente a cointegración</dt>
                  <dd className="text-tinta-suave">{glosario.correlation_note}</dd>
                </div>
                <div>
                  <dt className="font-semibold">Pruebas múltiples (FDR)</dt>
                  <dd className="text-tinta-suave">{glosario.fdr_explanation}</dd>
                </div>
              </dl>
            </Tarjeta>
            <Tarjeta titulo="Ejecución, precios y datos">
              <dl className="space-y-2 text-sm">
                <div>
                  <dt className="font-semibold">Convención de ejecución</dt>
                  <dd className="text-tinta-suave">{glosario.execution_convention}</dd>
                </div>
                <div>
                  <dt className="font-semibold">Dividendos</dt>
                  <dd className="text-tinta-suave">{glosario.dividends_note}</dd>
                </div>
                <div>
                  <dt className="flex items-center gap-2 font-semibold">
                    Datos sintéticos <EtiquetaSintetico />
                  </dt>
                  <dd className="text-tinta-suave">{glosario.synthetic_note}</dd>
                </div>
                <div>
                  <dt className="font-semibold">Yahoo Finance</dt>
                  <dd className="text-tinta-suave">{glosario.yahoo_notice}</dd>
                </div>
              </dl>
            </Tarjeta>
          </div>
          <TerminosFase4 terminos={glosario.terms ?? {}} />
          <Tarjeta titulo="Etiquetas">
            <ListaDatos>
              {Object.entries(glosario.integration_labels).map(([clave, texto]) => (
                <Dato key={clave} etiqueta="Integración (ADF + KPSS)" valor={texto} />
              ))}
              {Object.entries(glosario.price_type_labels).map(([clave, texto]) => (
                <Dato key={clave} etiqueta="Tipo de precio" valor={texto} />
              ))}
            </ListaDatos>
          </Tarjeta>
        </div>
      )}
    </SeccionAprende>
  );
}
