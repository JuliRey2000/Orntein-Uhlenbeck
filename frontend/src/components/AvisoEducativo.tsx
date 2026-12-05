import { AVISO_EDUCATIVO } from '@/lib/estados';
import { cx } from '@/lib/cx';

/**
 * Aviso obligatorio (sección 0), con el texto EXACTO. La App lo muestra como banda en
 * todas las pestañas: no hace falta repetirlo dentro de una pestaña. Las exportaciones y
 * los informes llevan el suyo (lo pone la API).
 */
export function AvisoEducativo({
  variante = 'caja',
  className,
}: {
  /** «caja»: recuadro dentro del contenido; «banda»: a todo lo ancho (lo usa la App). */
  variante?: 'caja' | 'banda';
  className?: string;
}) {
  const texto = (
    <>
      <span aria-hidden="true">⚠ </span>
      {AVISO_EDUCATIVO}
    </>
  );
  if (variante === 'banda') {
    return (
      <div className={cx('border-b border-advertencia-borde bg-advertencia-fondo', className)}>
        <p
          role="note"
          aria-label="Aviso educativo"
          data-testid="aviso-educativo"
          className="mx-auto max-w-[1600px] px-4 py-2 text-sm font-medium text-advertencia"
        >
          {texto}
        </p>
      </div>
    );
  }
  return (
    <p
      role="note"
      aria-label="Aviso educativo"
      data-testid="aviso-educativo"
      className={cx(
        'rounded-md border border-advertencia-borde bg-advertencia-fondo px-3 py-2 text-sm font-medium text-advertencia',
        className,
      )}
    >
      {texto}
    </p>
  );
}
