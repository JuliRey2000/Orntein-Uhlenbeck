import type { ReactNode } from 'react';

import { Formula } from '@/components';
import { cx } from '@/lib/cx';

/**
 * Piezas de cada tema de «9. Aprende», siempre en el mismo orden:
 * intuición → fórmula → ejemplo numérico (y, si hace falta, «cuidado»).
 */

function Caja({
  etiqueta,
  detalle,
  icono,
  className,
  children,
}: {
  etiqueta: string;
  /** Texto tras la etiqueta, SIN pasar a mayúsculas (σ y Σ, o b y B, no son lo mismo). */
  detalle?: string;
  icono: string;
  className: string;
  children: ReactNode;
}) {
  return (
    <div className={cx('rounded-lg border p-4 text-sm', className)}>
      <p className="mb-2 flex flex-wrap items-baseline gap-x-1.5 text-xs font-bold">
        <span aria-hidden="true">{icono}</span>
        <span className="tracking-wide uppercase">
          {etiqueta}
          {detalle && ':'}
        </span>
        {detalle && <span className="font-semibold">{detalle}</span>}
      </p>
      <div className="space-y-2 leading-relaxed">{children}</div>
    </div>
  );
}

/** La idea en palabras, sin fórmulas. */
export function Intuicion({ children }: { children: ReactNode }) {
  return (
    <Caja etiqueta="Intuición" icono="💡" className="border-borde bg-superficie">
      {children}
    </Caja>
  );
}

/** Fórmulas del tema (cada una en su línea) con una explicación opcional. */
export function Ecuaciones({
  formulas,
  children,
}: {
  formulas: readonly { tex: string; etiqueta?: string }[];
  children?: ReactNode;
}) {
  return (
    <Caja etiqueta="Fórmula" icono="∑" className="border-info-borde bg-info-fondo">
      <div className="space-y-1 overflow-x-auto" tabIndex={0} role="group" aria-label="Fórmulas">
        {formulas.map((f) => (
          <Formula key={f.tex} tex={f.tex} etiqueta={f.etiqueta} bloque />
        ))}
      </div>
      {children}
    </Caja>
  );
}

/** Ejemplo con números (calculados en ejemplos.ts). */
export function Ejemplo({ titulo, children }: { titulo?: string; children: ReactNode }) {
  return (
    <Caja
      etiqueta="Ejemplo numérico"
      detalle={titulo}
      icono="🔢"
      className="border-evidencia-borde bg-superficie"
    >
      {children}
    </Caja>
  );
}

/** Error frecuente o límite del método. */
export function Cuidado({ children }: { children: ReactNode }) {
  return (
    <Caja etiqueta="Cuidado" icono="⚠️" className="border-advertencia-borde bg-advertencia-fondo">
      {children}
    </Caja>
  );
}

/** Tema dentro de una sección: título h4 y sus bloques. */
export function Tema({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="space-y-3">
      <h4 className="text-base font-semibold">{titulo}</h4>
      {children}
    </div>
  );
}
