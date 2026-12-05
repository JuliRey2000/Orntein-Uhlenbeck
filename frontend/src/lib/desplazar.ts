/**
 * Desplazamiento a una sección de la página sin tocar el hash (el hash identifica la
 * pestaña activa; ver `IndiceSecciones`).
 */

/** Desplaza hasta el elemento `id` (sin animación si el usuario la ha reducido). */
export function desplazarASeccion(id: string): void {
  const destino = document.getElementById(id);
  if (!destino || typeof destino.scrollIntoView !== 'function') return;
  const reducido =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  destino.scrollIntoView({ behavior: reducido ? 'auto' : 'smooth', block: 'start' });
}
