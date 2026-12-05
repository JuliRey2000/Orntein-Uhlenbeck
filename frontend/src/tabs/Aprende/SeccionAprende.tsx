import type { ReactNode } from 'react';

import { Seccion } from '@/components';

import { SECCIONES_APRENDE, type IdSeccionAprende } from './indice';

/**
 * Sección de «9. Aprende» con el título del índice. El contenedor recibe el foco al llegar
 * desde el índice (tabIndex −1) y deja margen arriba al desplazarse.
 */
export function SeccionAprende({
  id,
  descripcion,
  children,
}: {
  id: IdSeccionAprende;
  descripcion?: ReactNode;
  children: ReactNode;
}) {
  const info = SECCIONES_APRENDE.find((s) => s.id === id);
  const numero = SECCIONES_APRENDE.findIndex((s) => s.id === id) + 1;
  return (
    <div
      id={id}
      tabIndex={-1}
      data-testid={id}
      className="scroll-mt-4 rounded-lg border border-borde bg-fondo p-3 sm:p-4"
    >
      <Seccion titulo={`Tema ${numero}: ${info?.titulo ?? ''}`} descripcion={descripcion}>
        <div className="space-y-6">{children}</div>
      </Seccion>
    </div>
  );
}
