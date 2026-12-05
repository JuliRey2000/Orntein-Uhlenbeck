import { useSyncExternalStore } from 'react';

import { pestanaDesdeHash, type PestanaId } from '@/lib/pestanas';

function suscribir(aviso: () => void): () => void {
  window.addEventListener('hashchange', aviso);
  return () => window.removeEventListener('hashchange', aviso);
}

/** Pestaña activa según el hash de la URL (`#spread-ou`…); cambia con `irAPestana`. */
export function usePestanaActiva(): PestanaId {
  return useSyncExternalStore(
    suscribir,
    () => pestanaDesdeHash(window.location.hash),
    () => pestanaDesdeHash(''),
  );
}
