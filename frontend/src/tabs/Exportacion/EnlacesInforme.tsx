import { EtiquetaSintetico } from '@/components';
import type { InformeListo } from '@/lib/useAccion';

import { formatTamano } from './archivos';

const CLASE_ENLACE =
  'inline-flex items-center rounded-md border px-3 py-1.5 text-sm font-semibold focus-visible:outline-2';

/**
 * Enlaces a un informe HTML ya generado: abrirlo en una pestaña nueva del navegador o
 * guardarlo. El informe es autocontenido (no carga nada externo y se abre sin conexión).
 */
export function EnlacesInforme({
  informe,
  titulo,
  sintetico = false,
}: {
  informe: InformeListo;
  titulo: string;
  sintetico?: boolean;
}) {
  return (
    <div
      data-testid="informe-listo"
      role="status"
      className="space-y-2 rounded-md border border-evidencia-borde bg-evidencia-fondo px-3 py-2 text-sm"
    >
      <p className="flex flex-wrap items-center gap-2">
        <span aria-hidden="true">✅</span>
        <span>
          {titulo}: <strong className="break-all">{informe.nombre}</strong> (
          {formatTamano(informe.tamano)}).
        </span>
        {sintetico && <EtiquetaSintetico />}
      </p>
      <div className="flex flex-wrap gap-2">
        <a
          href={informe.url}
          target="_blank"
          rel="noopener noreferrer"
          className={`${CLASE_ENLACE} border-acento bg-acento text-white hover:bg-acento-oscuro`}
        >
          Abrir el informe en una pestaña nueva
        </a>
        <a
          href={informe.url}
          download={informe.nombre}
          className={`${CLASE_ENLACE} border-borde bg-superficie text-tinta hover:bg-fondo`}
        >
          Guardar el informe (.html)
        </a>
      </div>
    </div>
  );
}
