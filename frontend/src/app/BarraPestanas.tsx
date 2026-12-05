import { useRef, type KeyboardEvent } from 'react';

import { cx } from '@/lib/cx';
import { idTab, idPanel, irAPestana, PESTANAS, type PestanaId } from '@/lib/pestanas';

/**
 * Barra de las 9 pestañas (patrón ARIA «tabs» con activación automática): Tab entra en
 * la pestaña activa; ← → cambian de pestaña; Inicio y Fin van a la primera y la última.
 * Cada pestaña es un enlace `#id`, así que la URL se puede recargar o compartir.
 */
export function BarraPestanas({ activa }: { activa: PestanaId }) {
  const refs = useRef<Partial<Record<PestanaId, HTMLAnchorElement | null>>>({});

  function mover(e: KeyboardEvent<HTMLAnchorElement>, indice: number) {
    let destino: number | null = null;
    if (e.key === 'ArrowRight') destino = (indice + 1) % PESTANAS.length;
    else if (e.key === 'ArrowLeft') destino = (indice - 1 + PESTANAS.length) % PESTANAS.length;
    else if (e.key === 'Home') destino = 0;
    else if (e.key === 'End') destino = PESTANAS.length - 1;
    else if (e.key === ' ') {
      e.preventDefault();
      irAPestana(PESTANAS[indice]!.id);
      return;
    }
    if (destino === null) return;
    e.preventDefault();
    const id = PESTANAS[destino]!.id;
    irAPestana(id);
    refs.current[id]?.focus();
  }

  return (
    <div className="border-b border-borde bg-superficie">
      <div
        role="tablist"
        aria-label="Pestañas del laboratorio"
        className="mx-auto flex max-w-[1600px] overflow-x-auto px-2"
      >
        {PESTANAS.map((p, i) => {
          const seleccionada = p.id === activa;
          return (
            <a
              key={p.id}
              ref={(el) => {
                refs.current[p.id] = el;
              }}
              id={idTab(p.id)}
              href={`#${p.id}`}
              role="tab"
              aria-selected={seleccionada}
              aria-controls={idPanel(p.id)}
              tabIndex={seleccionada ? 0 : -1}
              onKeyDown={(e) => mover(e, i)}
              className={cx(
                '-mb-px shrink-0 border-b-[3px] px-2 py-2.5 text-sm whitespace-nowrap no-underline',
                seleccionada
                  ? 'border-acento font-semibold text-acento'
                  : 'border-transparent text-tinta-suave hover:border-borde hover:text-tinta',
              )}
            >
              <span className="tabular-nums">{p.numero}.</span> {p.titulo}
            </a>
          );
        })}
      </div>
    </div>
  );
}
