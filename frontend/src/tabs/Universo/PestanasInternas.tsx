/**
 * Selector de vistas dentro de la pestaña: un grupo de botones conmutables
 * (aria-pressed) y el contenido de la vista elegida debajo.
 *
 * No usa los roles «tab»/«tabpanel» a propósito: la barra de la App ya es la única
 * lista de pestañas de la página (las pruebas y los lectores de pantalla cuentan 9).
 */
import { useId, type ReactNode } from 'react';

import { cx } from '@/lib/cx';

export interface VistaInterna<T extends string> {
  id: T;
  titulo: ReactNode;
}

export function PestanasInternas<T extends string>({
  etiqueta,
  vistas,
  activa,
  onCambio,
  children,
}: {
  /** Nombre accesible del grupo de botones. */
  etiqueta: string;
  vistas: readonly VistaInterna<T>[];
  activa: T;
  onCambio: (id: T) => void;
  /** Contenido de la vista activa. */
  children: ReactNode;
}) {
  const idContenido = useId();
  return (
    <div className="space-y-3">
      <div
        role="group"
        aria-label={etiqueta}
        className="flex flex-wrap gap-1.5 rounded-lg border border-borde bg-fondo p-1.5"
      >
        {vistas.map((v) => {
          const pulsada = v.id === activa;
          return (
            <button
              key={v.id}
              type="button"
              aria-pressed={pulsada}
              aria-controls={idContenido}
              data-vista={v.id}
              onClick={() => onCambio(v.id)}
              className={cx(
                'inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-semibold transition-colors',
                pulsada
                  ? 'border-acento bg-superficie text-acento shadow-sm'
                  : 'border-transparent text-tinta-suave hover:bg-superficie hover:text-tinta',
              )}
            >
              {v.titulo}
            </button>
          );
        })}
      </div>
      <div id={idContenido}>{children}</div>
    </div>
  );
}
