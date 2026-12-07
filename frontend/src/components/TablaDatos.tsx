import { useState, type ReactNode } from 'react';

import { cx } from '@/lib/cx';
import { formatEntero } from '@/lib/format';

import { InfoTooltip } from './InfoTooltip';

export interface ColumnaTabla<T> {
  /** Identificador único de la columna. */
  clave: string;
  /** Encabezado visible. */
  titulo: ReactNode;
  /**
   * Contenido de la celda YA formateado (usa lib/format: formatNumber, formatFecha…).
   * Las fechas en tablas van siempre en ISO (AAAA-MM-DD).
   */
  valor: (fila: T, indice: number) => ReactNode;
  /** Columnas numéricas: alineadas a la derecha y con cifras tabulares. */
  numerica?: boolean;
  /** Ayuda de una línea en el encabezado. */
  ayuda?: string;
  /** Clases extra para las celdas de esta columna. */
  className?: string;
  /**
   * El encabezado puede partirse en varias líneas (por defecto no se parte). Sirve para que
   * una tabla ancha quepa sin esconder columnas a la derecha.
   */
  ajustarTitulo?: boolean;
}

/**
 * Tabla accesible y simple (sin ordenar ni paginar). Desplazamiento horizontal propio
 * en pantallas estrechas; con `maxFilas` muestra las primeras y un botón «Mostrar todas».
 *
 *   <TablaDatos
 *     titulo="Operaciones de la validación"
 *     filas={trades}
 *     claveFila={(t) => `${t.entry_date}-${t.side}`}
 *     columnas={[
 *       { clave: 'fecha', titulo: 'Entrada', valor: (t) => formatFecha(t.entry_date) },
 *       { clave: 'pnl', titulo: 'PnL neto', numerica: true, valor: (t) => formatMoneda(t.pnl_net, moneda) },
 *     ]}
 *   />
 */
export function TablaDatos<T>({
  columnas,
  filas,
  claveFila,
  titulo,
  ocultarTitulo = false,
  maxFilas,
  vacio = 'No hay filas que mostrar.',
  densa = false,
  resaltarFila,
  className,
}: {
  columnas: readonly ColumnaTabla<T>[];
  filas: readonly T[];
  /** Clave estable de cada fila (no uses solo el índice si las filas cambian de orden). */
  claveFila: (fila: T, indice: number) => string;
  /** Título de la tabla (caption): obligatorio para lectores de pantalla. */
  titulo: ReactNode;
  /** Oculta visualmente el título (sigue disponible para lectores de pantalla). */
  ocultarTitulo?: boolean;
  /** Muestra solo las primeras N filas con un botón para ver todas. */
  maxFilas?: number;
  /** Texto si no hay filas. */
  vacio?: ReactNode;
  /** Celdas más compactas. */
  densa?: boolean;
  /** Devuelve true para resaltar una fila (p. ej. el par elegido). */
  resaltarFila?: (fila: T) => boolean;
  className?: string;
}) {
  const [todas, setTodas] = useState(false);
  const limite = maxFilas !== undefined && !todas ? maxFilas : filas.length;
  const visibles = filas.slice(0, limite);
  const ocultas = filas.length - visibles.length;
  const celda = densa ? 'px-2 py-1' : 'px-3 py-1.5';

  return (
    <div className={cx('space-y-2', className)} data-testid="tabla-datos">
      <div
        className="overflow-x-auto rounded-lg border border-borde bg-superficie"
        tabIndex={0}
        role="region"
        aria-label={typeof titulo === 'string' ? titulo : 'Tabla de datos'}
      >
        <table className="w-full border-collapse text-sm">
          <caption
            className={cx(
              'px-3 pt-2 pb-1 text-left text-sm font-semibold',
              ocultarTitulo && 'sr-only',
            )}
          >
            {titulo}
          </caption>
          <thead className="bg-fondo">
            <tr>
              {columnas.map((c) => (
                <th
                  key={c.clave}
                  scope="col"
                  className={cx(
                    celda,
                    'border-b border-borde align-bottom text-xs font-semibold text-tinta-suave',
                    !c.ajustarTitulo && 'whitespace-nowrap',
                    c.numerica ? 'text-right' : 'text-left',
                  )}
                >
                  <span
                    className={cx('inline-flex items-center gap-1', c.numerica && 'justify-end')}
                  >
                    {c.titulo}
                    {c.ayuda && (
                      <InfoTooltip
                        texto={c.ayuda}
                        etiqueta={`Ayuda: ${typeof c.titulo === 'string' ? c.titulo : c.clave}`}
                      />
                    )}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibles.length === 0 ? (
              <tr>
                <td colSpan={columnas.length} className="px-3 py-4 text-center text-tinta-suave">
                  {vacio}
                </td>
              </tr>
            ) : (
              visibles.map((fila, i) => (
                <tr
                  key={claveFila(fila, i)}
                  className={cx(
                    'border-b border-borde-suave last:border-b-0',
                    resaltarFila?.(fila) && 'bg-acento-suave',
                  )}
                >
                  {columnas.map((c) => (
                    <td
                      key={c.clave}
                      className={cx(
                        celda,
                        c.numerica ? 'text-right whitespace-nowrap tabular-nums' : 'text-left',
                        c.className,
                      )}
                    >
                      {c.valor(fila, i)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {maxFilas !== undefined && filas.length > maxFilas && (
        <button
          type="button"
          onClick={() => setTodas((v) => !v)}
          className="text-sm font-semibold text-acento hover:underline"
        >
          {todas
            ? `Mostrar solo las primeras ${formatEntero(maxFilas)}`
            : `Mostrar todas (${formatEntero(filas.length)} filas; ${formatEntero(ocultas)} ocultas)`}
        </button>
      )}
    </div>
  );
}
