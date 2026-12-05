import type { ReactNode } from 'react';

import { esMetaSintetica } from '@/api/tipos';
import type { SeriesMetaOut } from '@/api/schema';
import { cx } from '@/lib/cx';
import {
  ETIQUETAS_CLASE_ACTIVO,
  ETIQUETAS_ORIGEN,
  ETIQUETAS_TIPO_PRECIO,
  etiquetaProveedor,
} from '@/lib/estados';
import { formatCobertura, formatFechaHora, formatRangoFechas } from '@/lib/format';
import { useLab } from '@/store';

import { EtiquetaSintetico } from './EtiquetaSintetico';

function Fila({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(8rem,11rem)_1fr] gap-x-3 py-1">
      <dt className="text-xs font-medium text-tinta-suave">{etiqueta}</dt>
      <dd className="min-w-0 text-sm break-words">{children}</dd>
    </div>
  );
}

/**
 * Ficha de metadatos de una serie (sección 2.2): nombre, símbolo, ejecutable o proxy,
 * moneda, tipo de precio, proveedor, cobertura, fecha de descarga, origen, notas e
 * instantánea. Muestra la etiqueta SINTÉTICO y la semilla si los datos son generados.
 */
export function FichaSerie({
  meta,
  titulo,
  ejecutable,
  className,
}: {
  meta: SeriesMetaOut;
  /** Título de la ficha (p. ej. «Serie A»). Por defecto, el nombre del activo. */
  titulo?: ReactNode;
  /** Metadatos del instrumento ejecutable (proxy) elegido para esta pierna, si lo hay. */
  ejecutable?: SeriesMetaOut | null;
  className?: string;
}) {
  const proveedores = useLab((s) => s.proveedores);
  const { asset } = meta;
  const sintetico = esMetaSintetica(meta);
  const nombreProveedor =
    proveedores.find((p) => p.name === asset.provider)?.label ?? etiquetaProveedor(asset.provider);
  const esEjecutable = asset.executable !== false;
  const pedido =
    meta.requested_start || meta.requested_end
      ? formatRangoFechas(meta.requested_start, meta.requested_end)
      : null;

  return (
    <article
      data-testid="ficha-serie"
      data-sintetico={sintetico || undefined}
      className={cx(
        'rounded-lg border bg-superficie p-4',
        sintetico ? 'border-2 border-sintetico-borde' : 'border-borde',
        className,
      )}
    >
      <header className="mb-2 flex flex-wrap items-center gap-2">
        <h4 className="text-base font-semibold">{titulo ?? asset.name}</h4>
        {sintetico && <EtiquetaSintetico tamano="sm" />}
      </header>
      <dl className="divide-y divide-borde-suave">
        <Fila etiqueta="Nombre">{asset.name}</Fila>
        <Fila etiqueta="Símbolo">
          <code className="font-mono">{asset.symbol}</code>
          {asset.exchange ? <span className="text-tinta-suave"> · {asset.exchange}</span> : null}
        </Fila>
        <Fila etiqueta="Clase de activo">{ETIQUETAS_CLASE_ACTIVO[asset.asset_class]}</Fila>
        <Fila etiqueta="Ejecutable">
          {esEjecutable ? (
            'Sí (se puede comprar y vender directamente)'
          ) : (
            <span>
              <strong>No.</strong> Para simular hay que elegir un instrumento ejecutable (proxy)
              {asset.suggested_proxy ? (
                <>
                  ; sugerido: <code className="font-mono">{asset.suggested_proxy}</code> (no se
                  sustituye en silencio)
                </>
              ) : null}
              .
              {ejecutable ? (
                <>
                  {' '}
                  Elegido: <code className="font-mono">{ejecutable.asset.symbol}</code> —{' '}
                  {ejecutable.asset.name}.
                </>
              ) : null}
            </span>
          )}
        </Fila>
        <Fila etiqueta="Moneda">
          {asset.currency ?? (
            <span className="text-bloqueo">
              Desconocida: el análisis queda bloqueado hasta conocerla.
            </span>
          )}
        </Fila>
        <Fila etiqueta="Tipo de precio">{ETIQUETAS_TIPO_PRECIO[meta.price_type]}</Fila>
        <Fila etiqueta="Proveedor">{nombreProveedor}</Fila>
        <Fila etiqueta="Cobertura">{formatCobertura(meta)}</Fila>
        {pedido && <Fila etiqueta="Rango pedido">{pedido}</Fila>}
        <Fila etiqueta="Fecha de descarga">
          {sintetico
            ? `No aplica (SINTÉTICO${meta.seed !== null && meta.seed !== undefined ? `, semilla ${meta.seed}` : ''})`
            : formatFechaHora(meta.retrieved_at)}
        </Fila>
        <Fila etiqueta="Origen">
          {sintetico ? (
            <EtiquetaSintetico tamano="sm" />
          ) : (
            ETIQUETAS_ORIGEN[asset.origin ?? 'HISTORICO']
          )}
        </Fila>
        {meta.source_note ? <Fila etiqueta="Fuente">{meta.source_note}</Fila> : null}
        {asset.notes && asset.notes.length > 0 ? (
          <Fila etiqueta="Notas">
            <ul className="list-disc space-y-0.5 pl-4">
              {asset.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </Fila>
        ) : null}
        {meta.snapshot_id ? (
          <Fila etiqueta="Instantánea">
            <code className="font-mono text-xs break-all">{meta.snapshot_id}</code>
          </Fila>
        ) : null}
      </dl>
    </article>
  );
}
