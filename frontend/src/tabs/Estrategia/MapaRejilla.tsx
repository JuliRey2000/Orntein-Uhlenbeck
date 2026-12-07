/**
 * Mapa de la rejilla de umbrales (D.1): una tabla por valor del stop, con las entradas en las
 * filas y las salidas en las columnas. Cada celda evaluada es un botón que la selecciona y
 * escribe su Sharpe de validación y sus operaciones; el color (escala divergente común, rojo
 * negativo y azul positivo) nunca va solo. Las celdas con menos de 10 operaciones llevan trama
 * y el texto «n < 10»; la del mayor Sharpe de validación y la de los umbrales actuales llevan
 * su marca escrita. El texto tiene contraste de al menos 4,5:1 con el fondo efectivo (con la
 * trama): en blanco, en la tinta o, en los tonos intermedios, sobre una pastilla sólida. Es una tabla HTML (no un gráfico): se lee con lector de pantalla y con el
 * teclado, y cabe a 768 px (como mucho 6 columnas de salida).
 */
import type { CSSProperties } from 'react';

import type { ThresholdCell, ThresholdGridCell, ThresholdGridResult } from '@/api';
import { cx } from '@/lib/cx';
import { formatEntero, formatNumber } from '@/lib/format';
import { mismosUmbrales } from '@/store';

import {
  colorSharpe,
  descripcionCelda,
  escalaSharpe,
  mapasPorStop,
  SIN_OPERACIONES,
  textoSinSharpe,
  TRAMA_CSS,
} from './rejilla';
import { AYUDAS_REJILLA, ETIQUETA_INSUFICIENTE, ETIQUETA_MAYOR } from './textos';

const z = (x: number) => formatNumber(x, { decimales: 4, minDecimales: 0 });

/** Trama de las celdas con muestra insuficiente (no depende del color). */
const TRAMA: CSSProperties = { backgroundImage: TRAMA_CSS };

function Celda({
  celda,
  escala,
  mayor,
  actual,
  seleccionada,
  onSeleccionar,
}: {
  celda: ThresholdGridCell | null;
  escala: number;
  mayor: boolean;
  actual: boolean;
  seleccionada: boolean;
  onSeleccionar: (indice: number) => void;
}) {
  if (!celda) {
    return (
      <td className="border border-borde bg-fondo px-1 py-2 text-center text-xs text-tinta-suave">
        —
      </td>
    );
  }
  if (celda.omitted_code) {
    return (
      <td
        className="border border-borde bg-fondo px-1 py-2 text-center text-xs text-tinta-suave"
        title={celda.omitted_reason ?? undefined}
      >
        <span aria-hidden="true">—</span>
        <span className="sr-only">
          Combinación omitida: {celda.omitted_reason ?? 'no cumple salida < entrada < stop'}
        </span>
      </td>
    );
  }
  const sharpe =
    typeof celda.sharpe === 'number' && Number.isFinite(celda.sharpe) ? celda.sharpe : null;
  const trama = celda.insufficient_sample === true;
  const color = sharpe === null ? null : colorSharpe(sharpe, escala, trama);
  const estilo: CSSProperties = {
    ...(color ? { backgroundColor: color.fondo } : {}),
    ...(trama ? TRAMA : {}),
  };
  return (
    <td className="border border-borde p-0">
      <button
        type="button"
        data-testid={`celda-rejilla-${celda.index}`}
        aria-pressed={seleccionada}
        aria-label={descripcionCelda(celda, { mayor, actual })}
        onClick={() => onSeleccionar(celda.index)}
        style={estilo}
        className={cx(
          'flex min-h-14 w-full flex-col items-center justify-center gap-0.5 px-1 py-1 text-center leading-tight',
          // El contorno de foco global va hacia dentro: el contenedor con desplazamiento no lo recorta.
          'focus-visible:outline-offset-[-4px]',
          color?.textoClaro ? 'text-white' : 'text-tinta',
          sharpe === null && 'bg-superficie',
          seleccionada && 'ring-4 ring-inset ring-tinta',
        )}
      >
        <span
          className={cx(
            'flex flex-col items-center gap-0.5',
            color?.pastilla && 'rounded bg-superficie px-1.5 py-0.5 text-tinta shadow-sm',
          )}
          data-testid={color?.pastilla ? 'pastilla-celda' : undefined}
        >
          <span aria-hidden="true" className="text-sm font-semibold tabular-nums">
            {sharpe === null ? textoSinSharpe(celda) : formatNumber(sharpe, 2)}
          </span>
          <span aria-hidden="true" className="text-[0.7rem] tabular-nums">
            n = {formatEntero(celda.n_trades ?? 0)}
            {trama ? ` · ${ETIQUETA_INSUFICIENTE}` : ''}
          </span>
          {(mayor || actual) && (
            <span aria-hidden="true" className="text-[0.7rem] font-semibold">
              {mayor ? '▲ mayor' : ''}
              {mayor && actual ? ' · ' : ''}
              {actual ? '● actual' : ''}
            </span>
          )}
        </span>
      </button>
    </td>
  );
}

/**
 * Leyenda: escala de color con su valor, trama y marcas, en texto. Sin ningún Sharpe (ninguna
 * celda evaluada operó) no hay escala que mostrar: se dice en lugar de pintar ±0,50.
 */
function Leyenda({ escala, conSharpe }: { escala: number; conSharpe: boolean }) {
  const pasos = conSharpe ? [-1, -0.5, 0, 0.5, 1].map((f) => f * escala) : [];
  return (
    <div className="space-y-1 text-xs text-tinta-suave" data-testid="leyenda-rejilla">
      <p className="font-semibold text-tinta">Leyenda</p>
      {!conSharpe && (
        <p data-testid="leyenda-sin-sharpe">
          Ninguna celda evaluada tiene Sharpe (ninguna operó en la validación): no hay escala de
          color.
        </p>
      )}
      <ul className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {pasos.map((v) => {
          const c = colorSharpe(v, escala);
          return (
            <li key={v} className="flex items-center gap-1">
              <span
                aria-hidden="true"
                className="inline-block h-3 w-5 rounded-sm border border-borde"
                style={{ backgroundColor: c.fondo }}
              />
              <span className="tabular-nums">Sharpe {formatNumber(v, 2)}</span>
            </li>
          );
        })}
        <li className="flex items-center gap-1">
          <span
            aria-hidden="true"
            className="inline-block h-3 w-5 rounded-sm border border-borde bg-superficie"
            style={TRAMA}
          />
          <span>trama = {ETIQUETA_INSUFICIENTE} (muestra insuficiente)</span>
        </li>
        <li className="flex items-center gap-1">
          <span
            aria-hidden="true"
            className="inline-flex h-4 w-7 items-center justify-center rounded-sm border border-borde"
            style={{ backgroundColor: colorSharpe(0.75 * escala, escala).fondo }}
          >
            <span className="h-2.5 w-4 rounded-[2px] bg-superficie" />
          </span>
          <span>
            recuadro blanco = el valor se escribe sobre fondo sólido para leerse; el color de la
            celda es el de alrededor
          </span>
        </li>
        <li>▲ mayor = {ETIQUETA_MAYOR}</li>
        <li>● actual = los umbrales de la estrategia</li>
        <li>{SIN_OPERACIONES} = evaluada, pero sin operaciones en la validación (sin Sharpe)</li>
        <li>— = combinación omitida (no cumple salida &lt; entrada &lt; stop)</li>
      </ul>
    </div>
  );
}

export function MapaRejilla({
  resultado,
  actual,
  seleccionada,
  onSeleccionar,
}: {
  resultado: ThresholdGridResult;
  /**
   * Umbrales actuales de la estrategia (marca «actual»). Si faltan, los de la petición
   * (`is_current`), que pueden haber cambiado después, p. ej. al usar una celda.
   */
  actual?: ThresholdCell;
  /** Índice de la celda seleccionada (o null). */
  seleccionada: number | null;
  onSeleccionar: (indice: number) => void;
}) {
  const mapas = mapasPorStop(resultado);
  const escala = escalaSharpe(resultado.cells ?? []);
  const conSharpe = (resultado.cells ?? []).some(
    (c) => typeof c.sharpe === 'number' && Number.isFinite(c.sharpe),
  );
  return (
    <div className="space-y-3" data-testid="mapa-rejilla">
      <p className="text-xs text-tinta-suave">{AYUDAS_REJILLA.mapa}</p>
      <div className="grid gap-4 lg:grid-cols-2">
        {mapas.map((m) => (
          <div key={m.stop} className="min-w-0 max-w-full overflow-x-auto">
            <table className="w-full table-fixed border-collapse text-sm">
              <caption className="pb-1 text-left text-xs font-semibold text-tinta">
                Sharpe neto de validación con stop ±{z(m.stop)} (filas: entrada; columnas: salida)
              </caption>
              <thead>
                <tr>
                  <th
                    scope="col"
                    className="w-20 border border-borde bg-fondo px-1 py-1 text-left text-xs font-semibold"
                  >
                    entrada \ salida
                  </th>
                  {m.salidas.map((x) => (
                    <th
                      key={x}
                      scope="col"
                      className="border border-borde bg-fondo px-1 py-1 text-center text-xs font-semibold tabular-nums"
                    >
                      ±{z(x)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {m.entradas.map((e, fila) => (
                  <tr key={e}>
                    <th
                      scope="row"
                      className="border border-borde bg-fondo px-1 py-1 text-left text-xs font-semibold tabular-nums"
                    >
                      ±{z(e)}
                    </th>
                    {m.salidas.map((x, col) => {
                      const c = m.celdas[fila]?.[col] ?? null;
                      return (
                        <Celda
                          key={x}
                          celda={c}
                          escala={escala}
                          mayor={c !== null && c.index === resultado.highest_index}
                          actual={
                            c !== null &&
                            (actual ? mismosUmbrales(c, actual) : c.is_current === true)
                          }
                          seleccionada={c !== null && c.index === seleccionada}
                          onSeleccionar={onSeleccionar}
                        />
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
      <Leyenda escala={escala} conSharpe={conSharpe} />
    </div>
  );
}
