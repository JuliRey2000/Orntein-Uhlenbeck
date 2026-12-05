/**
 * Pares de ejemplo (GET /api/examples). Ninguno se presenta como cointegrado: son
 * candidatos para comprobar en «3. Cointegración y ranking».
 */
import { useState } from 'react';

import type { ExampleOut } from '@/api/schema';
import { Aviso, Boton, Cargando, EtiquetaSintetico, MensajeError } from '@/components';
import { cx } from '@/lib/cx';
import { etiquetaProveedor } from '@/lib/estados';
import { useLab, useOperacion } from '@/store';

import { RangoFechas, SugerenciaSinRed, type Rango, type VistaDatos } from './Comunes';
import { errorRango } from './utilidades';

export function Ejemplos({
  rango,
  onRango,
  mostrarError,
  onInicioCarga,
  onIr,
}: {
  rango: Rango;
  onRango: (r: Rango) => void;
  /** True si la última carga la inició este panel (para mostrar su error aquí). */
  mostrarError: boolean;
  onInicioCarga: () => void;
  onIr: (vista: VistaDatos) => void;
}) {
  const ejemplos = useLab((s) => s.ejemplos);
  const proveedores = useLab((s) => s.proveedores);
  const cargarPar = useLab((s) => s.cargarPar);
  const cancelarOperacion = useLab((s) => s.cancelarOperacion);
  const { cargando, error } = useOperacion('cargar');
  const { cargando: cargandoCatalogos } = useOperacion('catalogos');
  const [pedido, setPedido] = useState<string | null>(null);
  const errorFechas = errorRango(rango.inicio, rango.fin);
  const hayEnLinea = ejemplos.some((e) => !e.synthetic);

  async function cargar(e: ExampleOut) {
    setPedido(e.key);
    onInicioCarga();
    await cargarPar({
      provider: e.provider,
      symbolA: e.symbol_a,
      symbolB: e.symbol_b,
      start: rango.inicio,
      end: rango.fin,
    });
    setPedido(null);
  }

  const nombreProveedor = (n: string) =>
    proveedores.find((p) => p.name === n)?.label ?? etiquetaProveedor(n);

  return (
    <div className="space-y-3" data-testid="panel-ejemplos">
      <Aviso tono="info" titulo="Ningún ejemplo se da por cointegrado">
        <p>
          Son candidatos habituales para practicar, no recomendaciones. La evidencia (o su ausencia)
          se comprueba en «3. Cointegración y ranking»: el valor del laboratorio está en ver cuándo
          un par <strong>no</strong> sirve y por qué.
        </p>
      </Aviso>
      {hayEnLinea && (
        <div className="max-w-xl">
          <RangoFechas rango={rango} onCambio={onRango} deshabilitado={cargando} />
        </div>
      )}
      {cargandoCatalogos && ejemplos.length === 0 && <Cargando texto="Cargando los ejemplos…" />}
      {!cargandoCatalogos && ejemplos.length === 0 && (
        <p className="text-sm text-tinta-suave">El servidor no ofrece pares de ejemplo.</p>
      )}
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {ejemplos.map((e) => {
          const disponible = e.available !== false;
          return (
            <li
              key={e.key}
              data-testid={`ejemplo-${e.key}`}
              className={cx(
                'flex flex-col gap-2 rounded-lg border bg-superficie p-3 text-sm',
                e.synthetic ? 'border-2 border-sintetico-borde' : 'border-borde',
              )}
            >
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-base font-semibold">{e.title}</h4>
                {e.synthetic && <EtiquetaSintetico tamano="sm" />}
              </div>
              <p className="font-mono text-xs">
                A: {e.symbol_a} · B: {e.symbol_b}
              </p>
              <p className="flex-1">{e.description}</p>
              <p className="text-xs text-tinta-suave">
                Fuente: {nombreProveedor(e.provider)}
                {e.synthetic ? ' (sin internet)' : ' (necesita internet)'}
              </p>
              <div>
                <Boton
                  tamano="sm"
                  variante="primario"
                  cargando={cargando && pedido === e.key}
                  disabled={!disponible || cargando || (!e.synthetic && errorFechas !== null)}
                  onClick={() => void cargar(e)}
                  aria-label={`Cargar el par de ejemplo ${e.title}`}
                >
                  Cargar este par
                </Boton>
                {!disponible && (
                  <p className="mt-1 text-xs text-tinta-suave">
                    Su proveedor no está habilitado en este servidor.
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {cargando && pedido && (
        <div className="flex flex-wrap items-center gap-3">
          <Cargando texto="Cargando el par… (si el proveedor en línea no responde, puede tardar unos segundos en reintentar)" />
          <Boton variante="secundario" tamano="sm" onClick={() => cancelarOperacion('cargar')}>
            Cancelar la carga
          </Boton>
        </div>
      )}
      {mostrarError && (
        <>
          <MensajeError error={error} titulo="No se pudo cargar el par de ejemplo" />
          <SugerenciaSinRed error={error} onIr={onIr} />
        </>
      )}
    </div>
  );
}
