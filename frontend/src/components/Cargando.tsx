import { formatPorcentaje } from '@/lib/format';
import { cx } from '@/lib/cx';

/** Indicador de carga accesible (anuncia el texto a los lectores de pantalla). */
export function Cargando({
  texto = 'Cargando…',
  className,
}: {
  texto?: string;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cx('inline-flex items-center gap-2 text-sm text-tinta-suave', className)}
    >
      <span
        aria-hidden="true"
        className="h-4 w-4 animate-spin rounded-full border-2 border-borde border-t-acento"
      />
      <span>{texto}</span>
    </div>
  );
}

/** Barra de progreso de 0 a 1 (trabajos en segundo plano), con su mensaje. */
export function BarraProgreso({
  valor,
  texto,
  className,
}: {
  /** Progreso de 0 a 1. */
  valor: number;
  /** Mensaje de progreso en español (p. ej. `trabajo.message`). */
  texto?: string;
  className?: string;
}) {
  const v = Math.max(0, Math.min(1, Number.isFinite(valor) ? valor : 0));
  return (
    <div className={cx('space-y-1', className)}>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(v * 100)}
        aria-valuetext={`${formatPorcentaje(v, 0)}${texto ? ` — ${texto}` : ''}`}
        className="h-2.5 w-full overflow-hidden rounded-full bg-borde-suave"
      >
        <div className="h-full bg-acento transition-[width]" style={{ width: `${v * 100}%` }} />
      </div>
      <p className="text-xs text-tinta-suave">
        {formatPorcentaje(v, 0)}
        {texto ? ` — ${texto}` : ''}
      </p>
    </div>
  );
}
