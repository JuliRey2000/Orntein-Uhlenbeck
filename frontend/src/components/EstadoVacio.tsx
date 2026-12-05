import type { ReactNode } from 'react';

import { cx } from '@/lib/cx';
import { irAPestana, nombrePestana, type PestanaId } from '@/lib/pestanas';

/**
 * Estado vacío con una explicación y, opcionalmente, un enlace a la pestaña donde se
 * resuelve (p. ej. «Primero elige un par en 1. Universo de activos»).
 */
export function EstadoVacio({
  titulo,
  children,
  pestana,
  textoAccion,
  className,
}: {
  titulo: ReactNode;
  children?: ReactNode;
  /** Pestaña a la que lleva el botón. */
  pestana?: PestanaId;
  /** Texto del botón (por defecto «Ir a <pestaña>»). */
  textoAccion?: string;
  className?: string;
}) {
  return (
    <div
      data-testid="estado-vacio"
      className={cx(
        'rounded-lg border border-dashed border-borde bg-superficie px-6 py-8 text-center',
        className,
      )}
    >
      <p className="text-base font-semibold">{titulo}</p>
      {children && <div className="mx-auto mt-2 max-w-xl text-sm text-tinta-suave">{children}</div>}
      {pestana && (
        <button
          type="button"
          onClick={() => irAPestana(pestana)}
          className="mt-4 inline-flex items-center rounded-md border border-acento bg-acento px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-acento-oscuro"
        >
          {textoAccion ?? `Ir a ${nombrePestana(pestana)}`}
        </button>
      )}
    </div>
  );
}
