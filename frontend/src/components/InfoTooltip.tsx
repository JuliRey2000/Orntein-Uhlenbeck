import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';

import { cx } from '@/lib/cx';

/**
 * Ayuda de una línea junto a un dato o un control. Se abre al pasar el cursor, al
 * enfocar con el teclado (Tab) o al pulsar; se cierra con Escape o al salir.
 * El texto queda asociado al botón con aria-describedby (lectores de pantalla).
 * El globo se desplaza en horizontal si se saldría de la ventana (p. ej. junto al borde
 * derecho de un formulario).
 */
export function InfoTooltip({
  texto,
  etiqueta = 'Más información',
  className,
}: {
  /** Texto de ayuda (una o dos frases). */
  texto: string;
  /** Nombre accesible del botón, p. ej. «Ayuda: vida media». */
  etiqueta?: string;
  className?: string;
}) {
  const id = useId();
  const [abierto, setAbierto] = useState(false);
  const refGlobo = useRef<HTMLSpanElement>(null);

  // Mantiene el globo dentro de la ventana (8 px de margen) moviéndolo en horizontal.
  useLayoutEffect(() => {
    const globo = refGlobo.current;
    if (!globo) return;
    globo.style.marginLeft = '';
    if (!abierto) return;
    const r = globo.getBoundingClientRect();
    const ancho = document.documentElement.clientWidth || window.innerWidth;
    const margen = 8;
    let dx = 0;
    if (r.right > ancho - margen) dx = ancho - margen - r.right;
    if (r.left + dx < margen) dx = margen - r.left;
    if (dx !== 0) globo.style.marginLeft = `${Math.round(dx)}px`;
  }, [abierto]);

  function alPulsarTecla(e: KeyboardEvent) {
    if (e.key === 'Escape') setAbierto(false);
  }

  return (
    <span
      className={cx('relative inline-flex align-middle', className)}
      onMouseEnter={() => setAbierto(true)}
      onMouseLeave={() => setAbierto(false)}
    >
      <button
        type="button"
        aria-label={etiqueta}
        aria-describedby={id}
        aria-expanded={abierto}
        onFocus={() => setAbierto(true)}
        onBlur={() => setAbierto(false)}
        onClick={() => setAbierto((a) => !a)}
        onKeyDown={alPulsarTecla}
        className="inline-flex h-4 w-4 cursor-help items-center justify-center rounded-full border border-tinta-suave text-[0.65rem] leading-none font-bold text-tinta-suave hover:border-acento hover:text-acento"
      >
        ?
      </button>
      <span
        ref={refGlobo}
        role="tooltip"
        id={id}
        className={cx(
          'absolute top-full left-1/2 z-30 mt-1 w-64 max-w-[80vw] -translate-x-1/2 rounded-md bg-tinta px-2.5 py-1.5 text-xs font-normal leading-snug text-white shadow-lg',
          abierto ? 'block' : 'hidden',
        )}
      >
        {texto}
      </span>
    </span>
  );
}
