import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react';

import { cx } from '@/lib/cx';

/**
 * Ayuda de una línea junto a un dato o un control. Se abre al pasar el ratón, al enfocar con
 * el teclado (Tab) o al pulsar; se cierra con Escape, al salir del botón o al pulsar fuera.
 * El texto queda asociado al botón con aria-describedby (lectores de pantalla).
 * El globo se desplaza en horizontal si se saldría de la ventana (p. ej. junto al borde
 * derecho de un formulario).
 *
 * Pulsar no alterna a ciegas (decisión G96): en una pantalla táctil, un toque emite
 * «enter → focus → click» y la ayuda se abría y se cerraba en el mismo toque, así que nunca se
 * veía; con el ratón, el clic cerraba la ayuda que el propio cursor había abierto. Ahora un
 * toque o un clic la FIJA abierta (aunque el cursor salga) y el siguiente la cierra; con el
 * teclado (Enter o Espacio) alterna. El área táctil mide 24 × 24 px sin cambiar el aspecto.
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
  /** Abierto por un clic o un toque: no se cierra al salir el cursor. */
  const [fijado, setFijado] = useState(false);
  const refGlobo = useRef<HTMLSpanElement>(null);
  const refRaiz = useRef<HTMLSpanElement>(null);
  /** Estado justo ANTES de pulsar (pointerdown llega antes que focus y que click). */
  const refAntes = useRef<{ abierto: boolean; fijado: boolean; tipo: string } | null>(null);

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

  // Pulsar fuera cierra la ayuda fijada (Safari en iOS no enfoca el botón al tocarlo, así que
  // no siempre hay un blur que la cierre).
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: Event) => {
      if (e.target instanceof Node && refRaiz.current?.contains(e.target)) return;
      setAbierto(false);
      setFijado(false);
    };
    document.addEventListener('pointerdown', fuera);
    return () => document.removeEventListener('pointerdown', fuera);
  }, [abierto]);

  function cerrar() {
    setAbierto(false);
    setFijado(false);
  }

  function alPulsarTecla(e: KeyboardEvent) {
    if (e.key === 'Escape') cerrar();
  }

  function alPresionar(e: PointerEvent) {
    refAntes.current = { abierto, fijado, tipo: e.pointerType };
  }

  function alPulsar(e: MouseEvent) {
    const antes = refAntes.current;
    refAntes.current = null;
    if (e.detail === 0 || !antes) {
      // Teclado (Enter o Espacio): alterna.
      setAbierto((a) => !a);
      setFijado(false);
      return;
    }
    // Ratón: el clic fija la ayuda que abrió el cursor; si ya estaba fijada, la cierra.
    // Toque o lápiz: abre y fija; si ya estaba abierta antes del toque, la cierra.
    const cerrarAhora = antes.tipo === 'mouse' ? antes.fijado : antes.abierto;
    if (cerrarAhora) cerrar();
    else {
      setAbierto(true);
      setFijado(true);
    }
  }

  return (
    <span
      ref={refRaiz}
      className={cx('relative inline-flex align-middle', className)}
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') setAbierto(true);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse' && !fijado) setAbierto(false);
      }}
    >
      <button
        type="button"
        aria-label={etiqueta}
        aria-describedby={id}
        aria-expanded={abierto}
        onFocus={() => setAbierto(true)}
        onBlur={cerrar}
        onPointerDown={alPresionar}
        onClick={alPulsar}
        onKeyDown={alPulsarTecla}
        className="relative inline-flex h-4 w-4 cursor-help items-center justify-center rounded-full border border-tinta-suave text-[0.65rem] leading-none font-bold text-tinta-suave before:absolute before:-inset-1 before:content-[''] hover:border-acento hover:text-acento"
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
