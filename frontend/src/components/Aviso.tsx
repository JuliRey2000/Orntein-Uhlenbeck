import type { ReactNode } from 'react';

import { cx } from '@/lib/cx';

export type TonoAviso = 'info' | 'advertencia' | 'error' | 'exito' | 'sintetico';

const ESTILOS: Record<TonoAviso, { caja: string; icono: string }> = {
  info: { caja: 'border-info-borde bg-info-fondo text-info', icono: 'ℹ️' },
  advertencia: {
    caja: 'border-advertencia-borde bg-advertencia-fondo text-advertencia',
    icono: '⚠️',
  },
  error: { caja: 'border-bloqueo-borde bg-bloqueo-fondo text-bloqueo', icono: '⛔' },
  exito: { caja: 'border-evidencia-borde bg-evidencia-fondo text-evidencia', icono: '✅' },
  sintetico: { caja: 'border-sintetico-borde bg-sintetico-fondo text-sintetico', icono: '🧪' },
};

/** Caja de aviso con icono (el color nunca va solo). */
export function Aviso({
  tono = 'info',
  titulo,
  children,
  className,
}: {
  tono?: TonoAviso;
  titulo?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  const e = ESTILOS[tono];
  return (
    <div
      role={tono === 'error' ? 'alert' : 'note'}
      className={cx('flex gap-2 rounded-md border px-3 py-2 text-sm', e.caja, className)}
    >
      <span aria-hidden="true" className="shrink-0">
        {e.icono}
      </span>
      <div className="min-w-0 space-y-1">
        {titulo && <p className="font-semibold">{titulo}</p>}
        {children && <div className="text-tinta">{children}</div>}
      </div>
    </div>
  );
}

/** Lista de avisos en español de la API (warnings, notices…); no muestra nada si está vacía. */
export function ListaAvisos({
  avisos,
  tono = 'advertencia',
  titulo,
  className,
}: {
  avisos: readonly string[] | null | undefined;
  tono?: TonoAviso;
  titulo?: ReactNode;
  className?: string;
}) {
  if (!avisos || avisos.length === 0) return null;
  return (
    <Aviso tono={tono} titulo={titulo} className={className}>
      {avisos.length === 1 ? (
        <p>{avisos[0]}</p>
      ) : (
        <ul className="list-disc space-y-1 pl-4">
          {avisos.map((a, i) => (
            <li key={i}>{a}</li>
          ))}
        </ul>
      )}
    </Aviso>
  );
}

/**
 * Banner rojo permanente «El par no superó los filtros: resultado solo ilustrativo»
 * (O5, O5a), con sus motivos. Muéstralo encima de cualquier resultado de la estrategia
 * o del backtest cuando `illustrative_only` sea true.
 */
export function BannerIlustrativo({
  banner,
  motivos,
  className,
}: {
  /** `illustrative_banner` de la API (si falta, se usa el texto estándar). */
  banner?: string | null;
  /** `illustrative_reasons` de la API. */
  motivos?: readonly string[] | null;
  className?: string;
}) {
  const titulo = 'El par no superó los filtros: resultado solo ilustrativo.';
  return (
    <div
      role="alert"
      data-testid="banner-ilustrativo"
      className={cx(
        'rounded-md border-2 border-bloqueo bg-bloqueo-fondo px-3 py-2 text-sm text-bloqueo',
        className,
      )}
    >
      <p className="font-bold">
        <span aria-hidden="true">⛔ </span>
        {titulo}
      </p>
      {motivos && motivos.length > 0 ? (
        <ul className="mt-1 list-disc space-y-1 pl-5 text-tinta">
          {motivos.map((m, i) => (
            <li key={i}>{m}</li>
          ))}
        </ul>
      ) : (
        banner && banner !== titulo && <p className="mt-1 text-tinta">{banner}</p>
      )}
    </div>
  );
}
