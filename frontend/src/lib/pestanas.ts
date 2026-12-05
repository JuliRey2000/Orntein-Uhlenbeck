/**
 * Las 9 pestañas, en el orden de la especificación (sección 11), y la navegación por
 * el hash de la URL (`#universo`, `#spread-ou`…), que permite recargar y compartir el
 * enlace de una pestaña.
 */

export const PESTANAS = [
  { id: 'universo', numero: 1, titulo: 'Universo y datos' },
  { id: 'correlaciones', numero: 2, titulo: 'Correlaciones' },
  { id: 'cointegracion', numero: 3, titulo: 'Cointegración y ranking' },
  { id: 'spread-ou', numero: 4, titulo: 'Spread y modelo OU' },
  { id: 'estrategia', numero: 5, titulo: 'Estrategia' },
  { id: 'backtest', numero: 6, titulo: 'Backtest y riesgo' },
  { id: 'simulacion', numero: 7, titulo: 'Simulación sintética' },
  { id: 'exportacion', numero: 8, titulo: 'Exportación' },
  { id: 'aprende', numero: 9, titulo: 'Aprende' },
] as const;

export type PestanaId = (typeof PESTANAS)[number]['id'];

export const PESTANA_INICIAL: PestanaId = 'universo';

/** Pestaña que corresponde a un hash («#cointegracion», «#/cointegracion» o «cointegracion»). */
export function pestanaDesdeHash(hash: string): PestanaId {
  const limpio = decodeURIComponent(hash.replace(/^#\/?/, '')).trim().toLowerCase();
  const encontrada = PESTANAS.find((p) => p.id === limpio);
  return encontrada ? encontrada.id : PESTANA_INICIAL;
}

/** Nombre visible: «4. Spread y modelo OU». */
export function nombrePestana(id: PestanaId): string {
  const p = PESTANAS.find((x) => x.id === id);
  return p ? `${p.numero}. ${p.titulo}` : id;
}

/**
 * Cambia de pestaña desde cualquier parte (p. ej. un botón «Ir a 1. Universo y datos»).
 * La App escucha `hashchange` y muestra la pestaña.
 */
export function irAPestana(id: PestanaId): void {
  if (window.location.hash !== `#${id}`) window.location.hash = id;
}

/** id del elemento `tab` de una pestaña (barra de pestañas). */
export const idTab = (id: PestanaId): string => `tab-${id}`;

/** id del `tabpanel` de una pestaña. */
export const idPanel = (id: PestanaId): string => `panel-${id}`;
