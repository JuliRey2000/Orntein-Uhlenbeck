/**
 * Reglas de la estrategia (secciones 7.2 y 7.5; decisiones S1, S2, S3 y S6), explicadas
 * con intuición, fórmula y un ejemplo con los parámetros actuales.
 */
import { Formula, Tarjeta } from '@/components';
import { formatDias, formatMoneda, formatNumber, formatPorcentaje } from '@/lib/format';
import { selectMoneda, selectOUValido, useConfigEfectiva, useLab } from '@/store';

import { tiempoMaximo } from './dimensionamiento';

const z = (x: number) => formatNumber(x, { decimales: 2, minDecimales: 0 });

export function Reglas() {
  const { strategy: e } = useConfigEfectiva();
  const ou = useLab(selectOUValido);
  const hedge = useLab((s) => s.analisis?.analysis.hedge ?? null);
  const moneda = useLab(selectMoneda);
  const convencion = useLab((s) => s.glosario?.execution_convention);
  const limite = e.initial_capital * e.stop_loss_pct;
  const maxObs = ou ? tiempoMaximo(e, ou.half_life) : null;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Tarjeta titulo="Cuándo se entra">
          <div className="space-y-2 text-sm">
            <p>
              El z-score dice a cuántas desviaciones estacionarias (σ_eq) está el spread de su
              referencia estadística μ. Si se aleja mucho hacia arriba, la estrategia apuesta a que
              vuelva y <strong>vende el spread</strong>; si se aleja hacia abajo, lo{' '}
              <strong>compra</strong>. μ y σ_eq son fijos, estimados solo con la formación.
            </p>
            <Formula
              bloque
              tex="z_t = \dfrac{X_t - \mu}{\sigma_{eq}}"
              etiqueta="z sub t igual a X sub t menos mu, dividido por sigma de equilibrio"
            />
            <ul className="list-disc space-y-1 pl-5">
              <li>
                <Formula tex={`z_t > +${z(e.entry_z).replace(',', '{,}')}`} /> → vender el spread:
                corto en A y largo en β·B.
              </li>
              <li>
                <Formula tex={`z_t < -${z(e.entry_z).replace(',', '{,}')}`} /> → comprar el spread:
                largo en A y corto en β·B.
              </li>
            </ul>
            <p className="text-tinta-suave">
              A es la pierna dependiente del spread (
              <Formula tex="X = \ln A - \alpha - \beta \ln B" />
              {hedge ? (
                <>
                  ; en este par, A = <strong>{hedge.dependent}</strong> y B ={' '}
                  <strong>{hedge.independent}</strong>
                </>
              ) : null}
              ). Ejemplo: con entrada ±{z(e.entry_z)}, si al cierre de hoy z = {z(e.entry_z + 0.3)},
              se vende el spread al cierre del día siguiente.
            </p>
          </div>
        </Tarjeta>

        <Tarjeta titulo="Cuándo se sale">
          <div className="space-y-2 text-sm">
            <p>
              Se sale cuando el spread volvió cerca de μ (salida normal) o cuando la operación salió
              mal: z siguió alejándose (stop en z), la pérdida en dinero llegó al límite (stop
              monetario) o pasó demasiado tiempo (tiempo máximo). Las salidas son direccionales: un
              corto que revierte más allá de μ también sale.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <caption className="sr-only">Condiciones de salida según el lado</caption>
                <thead className="bg-fondo text-xs text-tinta-suave">
                  <tr>
                    <th scope="col" className="px-2 py-1 text-left">
                      Condición
                    </th>
                    <th scope="col" className="px-2 py-1 text-left">
                      Corto del spread
                    </th>
                    <th scope="col" className="px-2 py-1 text-left">
                      Largo del spread
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-borde-suave">
                    <th scope="row" className="px-2 py-1 text-left font-medium">
                      Salida normal
                    </th>
                    <td className="px-2 py-1">z ≤ +{z(e.exit_z)}</td>
                    <td className="px-2 py-1">z ≥ −{z(e.exit_z)}</td>
                  </tr>
                  <tr className="border-b border-borde-suave">
                    <th scope="row" className="px-2 py-1 text-left font-medium">
                      Stop en z
                    </th>
                    <td className="px-2 py-1">z ≥ +{z(e.stop_z)}</td>
                    <td className="px-2 py-1">z ≤ −{z(e.stop_z)}</td>
                  </tr>
                  <tr className="border-b border-borde-suave">
                    <th scope="row" className="px-2 py-1 text-left font-medium">
                      Stop monetario
                    </th>
                    <td className="px-2 py-1" colSpan={2}>
                      PnL neto de la operación ≤ −{formatPorcentaje(e.stop_loss_pct, 1)} del capital
                      inicial (−{formatMoneda(limite, moneda)})
                    </td>
                  </tr>
                  <tr>
                    <th scope="row" className="px-2 py-1 text-left font-medium">
                      Tiempo máximo
                    </th>
                    <td className="px-2 py-1" colSpan={2}>
                      {e.max_holding_override !== null
                        ? `${formatNumber(e.max_holding_override)} observaciones (valor fijo)`
                        : `${formatNumber(e.max_holding_mult)} × vida media, redondeado, mínimo ${formatNumber(e.max_holding_min)} observaciones`}
                      {maxObs !== null && ou && e.max_holding_override === null && (
                        <>
                          {' '}
                          — en este par: {formatNumber(e.max_holding_mult)} ×{' '}
                          {formatDias(ou.half_life, { unidad: ou.time_unit })} →{' '}
                          <strong>{formatNumber(maxObs)} observaciones</strong>
                        </>
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="text-tinta-suave">
              El stop monetario se evalúa con el cierre de t y se ejecuta en t+1: con un salto de
              precio, la pérdida real puede superar el límite.
            </p>
          </div>
        </Tarjeta>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Tarjeta titulo="Si se cumplen varias condiciones a la vez">
          <div className="space-y-2 text-sm">
            <p>
              Se aplica la de mayor prioridad y se registran <strong>todas</strong> las condiciones
              activas (las verás en la tabla de operaciones del backtest):
            </p>
            <ol className="list-decimal space-y-1 pl-5" data-testid="prioridad-salidas">
              <li>Stop monetario</li>
              <li>Stop en z</li>
              <li>Tiempo máximo</li>
              <li>Salida normal</li>
            </ol>
            <p className="text-tinta-suave">
              Por encima de todas está la «salida forzada», que decide el motor solo si el capital
              se agota o si una reducción de apalancamiento dejaría una pierna en 0 unidades.
            </p>
          </div>
        </Tarjeta>

        <Tarjeta titulo="Enfriamiento, rearme y ejecución">
          <ul className="list-disc space-y-1.5 pl-5 text-sm">
            <li>
              <strong>Enfriamiento</strong> (solo tras un stop): se ignoran las señales de entrada
              durante {formatNumber(e.cooldown_bars)}{' '}
              {e.cooldown_bars === 1 ? 'observación' : 'observaciones'}, para no volver a entrar en
              plena ruptura.
            </li>
            <li>
              <strong>Rearme</strong> ({e.rearm ? 'activado' : 'desactivado'}): tras un stop o el
              tiempo máximo, no se vuelve a entrar por ese lado hasta que z regrese dentro de ±
              {z(e.entry_z)}. Sin esta regla, un stop en z = {z(e.stop_z + 0.1)} seguido de z ={' '}
              {z(e.entry_z + 1)} repetiría la misma operación perdedora.
            </li>
            <li>
              <strong>Sin información futura:</strong>{' '}
              {convencion ??
                'la señal se calcula con el cierre de t y se ejecuta al cierre de t+1.'}
            </li>
          </ul>
        </Tarjeta>
      </div>
    </div>
  );
}
