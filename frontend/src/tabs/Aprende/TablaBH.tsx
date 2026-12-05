import { TablaDatos } from '@/components';
import { formatEntero, formatNumber } from '@/lib/format';

import type { FilaBH } from './ejemplos';

const p4 = (x: number) => formatNumber(x, 4);

/** Tabla del procedimiento de Benjamini–Hochberg (filas en orden ascendente de p). */
export function TablaBH({
  filas,
  titulo,
  mostrarOriginal = false,
}: {
  filas: readonly FilaBH[];
  titulo: string;
  /** Muestra la posición del p-value en la lista escrita por el usuario. */
  mostrarOriginal?: boolean;
}) {
  return (
    <TablaDatos<FilaBH>
      titulo={titulo}
      densa
      filas={filas}
      claveFila={(f) => `${f.k}-${f.original}`}
      maxFilas={20}
      resaltarFila={(f) => f.rechaza}
      columnas={[
        { clave: 'k', titulo: 'k', numerica: true, valor: (f) => formatEntero(f.k) },
        ...(mostrarOriginal
          ? [
              {
                clave: 'orig',
                titulo: 'N.º escrito',
                numerica: true,
                valor: (f: FilaBH) => formatEntero(f.original + 1),
              },
            ]
          : []),
        { clave: 'p', titulo: 'p₍ₖ₎', numerica: true, valor: (f) => p4(f.p) },
        {
          clave: 'umbral',
          titulo: 'Umbral q·k/m',
          numerica: true,
          valor: (f) => formatNumber(f.umbral, { decimales: 4, minDecimales: 3 }),
        },
        { clave: 'esc', titulo: 'm·p₍ₖ₎/k', numerica: true, valor: (f) => p4(f.escalado) },
        {
          clave: 'aj',
          titulo: 'p ajustado',
          numerica: true,
          ayuda:
            'El menor m·p/k desde esa fila hacia abajo (y como mucho 1): conserva el orden de los p originales.',
          valor: (f) => <strong>{p4(f.ajustado)}</strong>,
        },
        {
          clave: 'rech',
          titulo: '¿Se rechaza?',
          valor: (f) => (f.rechaza ? <strong>Sí</strong> : 'No'),
        },
      ]}
    />
  );
}
