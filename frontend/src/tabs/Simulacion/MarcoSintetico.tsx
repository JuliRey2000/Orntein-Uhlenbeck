import type { ReactNode } from 'react';

import { EtiquetaSintetico } from '@/components';

/**
 * Marco visual permanente de la simulación: borde violeta discontinuo, rayado tenue y la
 * etiqueta SINTÉTICO. Se ve SIEMPRE en esta pestaña (aunque el par actual sea histórico):
 * todo lo que hay dentro son datos generados.
 */
export function MarcoSintetico({ children }: { children: ReactNode }) {
  return (
    <div
      data-testid="marco-sintetico"
      className="space-y-6 rounded-lg border-2 border-dashed border-sintetico-borde p-3 sm:p-4"
      style={{
        backgroundImage:
          'repeating-linear-gradient(135deg, color-mix(in srgb, var(--color-sintetico-borde) 7%, transparent) 0 14px, transparent 14px 28px)',
      }}
    >
      <div
        role="note"
        className="flex flex-wrap items-center gap-2 rounded-md border border-sintetico-borde bg-sintetico-fondo px-3 py-2 text-sm text-sintetico"
      >
        <EtiquetaSintetico />
        <span className="text-tinta">
          Modo educativo: todo lo que ves en esta pestaña son trayectorias{' '}
          <strong>SINTÉTICAS</strong> de un proceso de Ornstein–Uhlenbeck generadas con una semilla.
          No son precios de mercado y nunca modifican los datos históricos ni la caché.
        </span>
      </div>
      {children}
    </div>
  );
}
