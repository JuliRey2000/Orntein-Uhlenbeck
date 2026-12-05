import { aApiError } from '@/api/errores';
import { cx } from '@/lib/cx';

function textoRecibido(v: unknown): string {
  if (v === undefined) return '';
  if (v === null) return 'vacío';
  if (typeof v === 'string') return `«${v}»`;
  try {
    return JSON.stringify(v);
  } catch {
    return '(valor no representable)';
  }
}

/**
 * Muestra un error de la API tal cual llega (mensaje en español), con su código y,
 * en un 422 PETICION_INVALIDA, la lista de campos no válidos (details.campos).
 * Acepta cualquier valor lanzado: lo convierte con `aApiError`. No muestra nada
 * para null/undefined ni para una cancelación.
 */
export function MensajeError({
  error,
  titulo = 'No se pudo completar la operación',
  onReintentar,
  onCerrar,
  className,
}: {
  error: unknown;
  titulo?: string;
  onReintentar?: () => void;
  onCerrar?: () => void;
  className?: string;
}) {
  if (error === null || error === undefined) return null;
  const e = aApiError(error);
  if (e.esCancelacion) return null;
  const campos = e.campos;
  return (
    <div
      role="alert"
      data-testid="mensaje-error"
      data-codigo={e.code}
      className={cx(
        'rounded-md border border-bloqueo-borde bg-bloqueo-fondo px-3 py-2 text-sm text-tinta',
        className,
      )}
    >
      <p className="font-semibold text-bloqueo">
        <span aria-hidden="true">⛔ </span>
        {titulo}
      </p>
      <p className="mt-1">{e.message}</p>
      {campos.length > 0 && (
        <ul className="mt-1 list-disc space-y-0.5 pl-5">
          {campos.map((c, i) => (
            <li key={`${c.campo}-${i}`}>
              <code className="font-mono text-xs">{c.campo}</code>: {c.motivo}
              {c.recibido !== undefined && (
                <span className="text-tinta-suave"> (recibido: {textoRecibido(c.recibido)})</span>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <span className="font-mono text-xs text-tinta-suave">
          Código: {e.code}
          {e.status ? ` · HTTP ${e.status}` : ''}
        </span>
        {onReintentar && (
          <button
            type="button"
            onClick={onReintentar}
            className="rounded border border-bloqueo-borde bg-superficie px-2 py-0.5 text-xs font-semibold text-bloqueo hover:bg-bloqueo-fondo"
          >
            Reintentar
          </button>
        )}
        {onCerrar && (
          <button
            type="button"
            onClick={onCerrar}
            className="rounded px-2 py-0.5 text-xs text-tinta-suave underline hover:text-tinta"
          >
            Cerrar
          </button>
        )}
      </div>
    </div>
  );
}
