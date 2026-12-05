import type { ReactNode } from 'react';

import { cx } from '@/lib/cx';

import { InfoTooltip } from './InfoTooltip';

/**
 * Bloque con título (h3; la App pone el h2 con el nombre de la pestaña) dentro de una pestaña. Usa `descripcion` para la intuición
 * (primero la idea, luego la fórmula, luego el ejemplo numérico).
 */
export function Seccion({
  titulo,
  descripcion,
  ayuda,
  acciones,
  id,
  children,
  className,
}: {
  titulo: ReactNode;
  descripcion?: ReactNode;
  /** Ayuda de una línea junto al título. */
  ayuda?: string;
  /** Botones o controles a la derecha del título. */
  acciones?: ReactNode;
  id?: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <section id={id} className={cx('space-y-3', className)}>
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <h3 className="flex items-center gap-2 text-lg font-bold">
            {titulo}
            {ayuda && <InfoTooltip texto={ayuda} etiqueta="Ayuda sobre esta sección" />}
          </h3>
          {descripcion && <div className="max-w-3xl text-sm text-tinta-suave">{descripcion}</div>}
        </div>
        {acciones && <div className="flex flex-wrap items-center gap-2">{acciones}</div>}
      </header>
      {children}
    </section>
  );
}

/** Tarjeta: superficie blanca con borde, título opcional (h4) y acciones. */
export function Tarjeta({
  titulo,
  ayuda,
  acciones,
  children,
  className,
}: {
  titulo?: ReactNode;
  ayuda?: string;
  acciones?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx('rounded-lg border border-borde bg-superficie p-4 shadow-sm', className)}>
      {(titulo || acciones) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {titulo && (
            <h4 className="flex items-center gap-2 text-base font-semibold">
              {titulo}
              {ayuda && <InfoTooltip texto={ayuda} etiqueta="Ayuda" />}
            </h4>
          )}
          {acciones && <div className="flex flex-wrap items-center gap-2">{acciones}</div>}
        </div>
      )}
      {children}
    </div>
  );
}

/**
 * Dato con etiqueta, valor ya formateado, unidad y ayuda de una línea
 * (métricas, parámetros del OU, α y β…).
 */
export function Dato({
  etiqueta,
  valor,
  unidad,
  ayuda,
  className,
}: {
  etiqueta: ReactNode;
  /** Valor YA formateado (usa las funciones de lib/format). */
  valor: ReactNode;
  unidad?: ReactNode;
  ayuda?: string;
  className?: string;
}) {
  return (
    <div className={cx('min-w-0', className)}>
      <dt className="flex items-center gap-1 text-xs font-medium text-tinta-suave">
        {etiqueta}
        {ayuda && (
          <InfoTooltip
            texto={ayuda}
            etiqueta={`Ayuda: ${typeof etiqueta === 'string' ? etiqueta : 'dato'}`}
          />
        )}
      </dt>
      <dd className="text-base font-semibold tabular-nums">
        {valor}
        {unidad && <span className="ml-1 text-xs font-normal text-tinta-suave">{unidad}</span>}
      </dd>
    </div>
  );
}

/** Rejilla de `Dato` (lista de definiciones). */
export function ListaDatos({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <dl className={cx('grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 lg:grid-cols-4', className)}>
      {children}
    </dl>
  );
}
