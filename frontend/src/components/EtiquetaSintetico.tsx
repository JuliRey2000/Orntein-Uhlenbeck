import { cx } from '@/lib/cx';

const TEXTO_AYUDA = 'Datos SINTÉTICOS generados por el laboratorio: no son precios históricos.';

/** Etiqueta permanente «SINTÉTICO» para datos generados (D5). */
export function EtiquetaSintetico({
  tamano = 'md',
  className,
}: {
  tamano?: 'sm' | 'md';
  className?: string;
}) {
  return (
    <span
      title={TEXTO_AYUDA}
      aria-label={`SINTÉTICO. ${TEXTO_AYUDA}`}
      data-testid="etiqueta-sintetico"
      className={cx(
        'inline-flex items-center rounded border-2 border-sintetico-borde bg-sintetico-fondo font-bold tracking-wide text-sintetico uppercase',
        tamano === 'sm' ? 'px-1.5 py-0 text-[0.7rem]' : 'px-2 py-0.5 text-xs',
        className,
      )}
    >
      SINTÉTICO
    </span>
  );
}

/**
 * Banda a todo lo ancho que la App muestra mientras el par es SINTÉTICO. Las pestañas
 * no necesitan repetirla; sí deben poner `EtiquetaSintetico` junto a resultados,
 * tablas y exportaciones de datos sintéticos.
 */
export function BandaSintetico() {
  return (
    <div
      role="status"
      data-testid="banda-sintetico"
      className="flex flex-wrap items-center gap-2 border-y-2 border-sintetico-borde bg-sintetico-fondo px-4 py-1.5 text-sm text-sintetico"
    >
      <EtiquetaSintetico tamano="sm" />
      <span>
        Estás trabajando con datos <strong>SINTÉTICOS</strong> generados por el laboratorio: no son
        precios históricos y sirven para aprender cómo se comportan las pruebas.
      </span>
    </div>
  );
}
