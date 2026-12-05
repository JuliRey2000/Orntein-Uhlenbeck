import type { Cause, PairStatus } from '@/api/schema';
import { cx } from '@/lib/cx';
import { ESTADOS_PAR, tituloCausa, type TonoEstado } from '@/lib/estados';

const ESTILOS_TONO: Record<TonoEstado, string> = {
  evidencia: 'border-evidencia-borde bg-evidencia-fondo text-evidencia',
  advertencia: 'border-advertencia-borde bg-advertencia-fondo text-advertencia',
  bloqueo: 'border-bloqueo-borde bg-bloqueo-fondo text-bloqueo',
};

/**
 * Estado del par: uno de EXACTAMENTE cinco (sección 4.5), con icono y texto, y
 * opcionalmente la lista de causas que da la API (todas, por precedencia; A1).
 */
export function EstadoPar({
  estado,
  causas,
  compacto = false,
  className,
}: {
  /** Estado del análisis; null = todavía no se analizó. */
  estado: PairStatus | null | undefined;
  /** Causas del estado (`analysis.causes`); se listan si no es compacto. */
  causas?: Cause[];
  /** Solo la etiqueta (cabecera, tablas). */
  compacto?: boolean;
  className?: string;
}) {
  if (!estado) {
    return (
      <span
        data-testid="estado-par"
        className={cx(
          'inline-flex items-center rounded-md border border-borde bg-superficie px-2 py-0.5 text-sm text-tinta-suave',
          className,
        )}
      >
        Sin analizar
      </span>
    );
  }
  const info = ESTADOS_PAR[estado];
  const etiqueta = (
    <span
      data-testid="estado-par"
      data-estado={estado}
      title={compacto ? info.explicacion : undefined}
      className={cx(
        'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-sm font-semibold',
        ESTILOS_TONO[info.tono],
        compacto && className,
      )}
    >
      <span aria-hidden="true">{info.icono}</span> <span>{info.texto}</span>
    </span>
  );
  if (compacto) return etiqueta;
  return (
    <div className={cx('space-y-2', className)}>
      {etiqueta}
      <p className="text-sm text-tinta-suave">{info.explicacion}</p>
      {causas && causas.length > 0 && (
        <ul className="space-y-1.5 text-sm">
          {causas.map((c, i) => (
            <li
              key={`${c.code}-${i}`}
              className="rounded border border-borde-suave bg-superficie p-2"
            >
              <p className="font-semibold">{tituloCausa(c.code)}</p>
              <p className="text-tinta-suave">{c.message}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
