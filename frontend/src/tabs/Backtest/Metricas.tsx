/**
 * Métricas de un segmento (sección 10) con la ayuda de una línea de la API junto a cada
 * una, la convención del Sharpe junto al número y el aviso de muestra insuficiente.
 */
import type { Metrics } from '@/api';
import { Aviso, Dato, InfoTooltip, ListaDatos, Tarjeta } from '@/components';
import {
  formatDecimal,
  formatEntero,
  formatFecha,
  formatMoneda,
  formatMultiplicador,
  formatNumber,
  formatPorcentaje,
} from '@/lib/format';
import { useLab } from '@/store';

import { COSTES, coste, muestraInsuficiente, textoMuestraInsuficiente } from './utilidades';

export function Metricas({
  metricas,
  ayuda,
  moneda,
  idBase,
}: {
  metricas: Metrics;
  /** Ayuda de una línea por métrica (segment.metric_help). */
  ayuda: Record<string, string>;
  moneda: string | null;
  idBase: string;
}) {
  const glosario = useLab((s) => s.glosario?.metric_help);
  const a = (clave: string): string | undefined => ayuda[clave] ?? glosario?.[clave];
  const m = metricas;
  const dinero = (x: number | null | undefined, signo = false) =>
    formatMoneda(x, moneda, { signo });
  const sinPerdidas = m.profit_factor === null || m.profit_factor === undefined;
  const otrosAvisos = (m.warnings ?? []).filter(
    (w) => !w.toLowerCase().includes('muestra insuficiente'),
  );

  return (
    <div className="space-y-4">
      {muestraInsuficiente(m) && (
        <Aviso tono="advertencia" titulo="Muestra insuficiente">
          <span data-testid={`${idBase}-muestra-insuficiente`}>
            {textoMuestraInsuficiente(m)} Con {formatEntero(m.n_trades)}{' '}
            {m.n_trades === 1 ? 'operación cerrada' : 'operaciones cerradas'}, las métricas
            describen lo que pasó en esta ventana, pero no permiten distinguir habilidad de azar.
          </span>
        </Aviso>
      )}
      {otrosAvisos.length > 0 && (
        <Aviso tono="advertencia" titulo="Avisos sobre las métricas">
          <ul className="list-disc space-y-0.5 pl-5">
            {otrosAvisos.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </Aviso>
      )}

      <Tarjeta titulo="Resultado y riesgo">
        <ListaDatos>
          <Dato
            etiqueta="Capital inicial"
            valor={dinero(m.initial_capital)}
            ayuda={a('initial_capital')}
          />
          <Dato etiqueta="Capital final" valor={dinero(m.final_equity)} ayuda={a('final_equity')} />
          <Dato etiqueta="PnL neto" valor={dinero(m.net_pnl, true)} ayuda={a('net_pnl')} />
          <Dato
            etiqueta="Retorno total"
            valor={formatPorcentaje(m.total_return, 2, { signo: true })}
            ayuda={a('total_return')}
          />
          <Dato
            etiqueta="Retorno anualizado"
            valor={
              m.annualized_return === null || m.annualized_return === undefined
                ? 'no aplica'
                : formatPorcentaje(m.annualized_return, 2, { signo: true })
            }
            ayuda={a('annualized_return')}
          />
          <Dato
            etiqueta="Máximo drawdown"
            valor={
              <span data-testid={`${idBase}-max-dd`}>
                {formatPorcentaje(-Math.abs(m.max_drawdown), 2)}
                {m.max_drawdown_start && (
                  <span className="block text-xs font-normal text-tinta-suave">
                    desde {formatFecha(m.max_drawdown_start)}
                    {m.max_drawdown_end
                      ? m.max_drawdown_recovered
                        ? `; recuperado el ${formatFecha(m.max_drawdown_end)}`
                        : `; sin recuperar al ${formatFecha(m.max_drawdown_end)}`
                      : ''}
                  </span>
                )}
              </span>
            }
            ayuda={a('max_drawdown')}
          />
          <Dato
            etiqueta="Duración del drawdown"
            valor={`${formatEntero(m.max_drawdown_duration)} obs.`}
            ayuda={a('max_drawdown_duration')}
          />
          <Dato
            etiqueta="Sharpe"
            valor={
              <span data-testid={`${idBase}-sharpe`}>
                {m.sharpe === null || m.sharpe === undefined
                  ? 'no definido'
                  : formatDecimal(m.sharpe, 2)}
                <span className="block text-xs font-normal text-tinta-suave">
                  {m.sharpe_convention}
                </span>
              </span>
            }
            ayuda={a('sharpe')}
          />
          <Dato
            etiqueta="Observaciones"
            valor={`${formatEntero(m.n_observations)} (${formatEntero(m.periods_per_year)} por año)`}
            ayuda={a('n_observations')}
          />
        </ListaDatos>
      </Tarjeta>

      <Tarjeta titulo="Operaciones">
        <ListaDatos>
          <Dato
            etiqueta="Operaciones cerradas"
            valor={<span data-testid={`${idBase}-n-trades`}>{formatEntero(m.n_trades)}</span>}
            ayuda={a('n_trades')}
          />
          <Dato
            etiqueta="Abiertas al final"
            valor={formatEntero(m.n_open_at_end)}
            ayuda={a('n_open_at_end')}
          />
          <Dato
            etiqueta="% con resultado positivo"
            valor={
              m.win_rate === null || m.win_rate === undefined
                ? 'no aplica'
                : formatPorcentaje(m.win_rate, 1)
            }
            ayuda={a('win_rate')}
          />
          <Dato etiqueta="Ganancia media" valor={dinero(m.avg_win, true)} ayuda={a('avg_win')} />
          <Dato etiqueta="Pérdida media" valor={dinero(m.avg_loss)} ayuda={a('avg_loss')} />
          <Dato
            etiqueta="Profit factor"
            valor={
              sinPerdidas
                ? m.n_trades === 0
                  ? 'no definido (sin operaciones)'
                  : 'no definido (sin pérdidas)'
                : formatDecimal(m.profit_factor, 2)
            }
            ayuda={a('profit_factor')}
          />
          <Dato
            etiqueta="Duración media"
            valor={
              m.avg_holding_bars === null || m.avg_holding_bars === undefined
                ? 'no aplica'
                : `${formatNumber(m.avg_holding_bars, 1)} obs.`
            }
            ayuda={a('avg_holding_bars')}
          />
          <Dato
            etiqueta="Rotación"
            valor={`${formatDecimal(m.turnover, 2)} veces el capital`}
            ayuda={a('turnover')}
          />
          <Dato
            etiqueta="Rotación anual"
            valor={
              m.turnover_annual === null || m.turnover_annual === undefined
                ? 'no aplica'
                : `${formatDecimal(m.turnover_annual, 2)} por año`
            }
            ayuda={a('turnover_annual')}
          />
          <Dato
            etiqueta="Exposición bruta media"
            valor={formatMultiplicador(m.avg_gross_exposure)}
            ayuda={a('avg_gross_exposure')}
          />
          <Dato
            etiqueta="Apalancamiento máximo usado"
            valor={formatMultiplicador(m.max_leverage_used)}
            ayuda={a('max_leverage_used')}
          />
        </ListaDatos>
      </Tarjeta>

      <Tarjeta titulo="Del PnL bruto al neto">
        <div className="space-y-3 text-sm" data-testid={`${idBase}-desglose`}>
          <table className="w-full max-w-xl border-collapse">
            <caption className="sr-only">PnL bruto, costes por tipo y PnL neto</caption>
            <tbody>
              <FilaImporte
                concepto="PnL bruto (movimiento de precios)"
                valor={dinero(m.gross_pnl, true)}
                ayuda={a('gross_pnl')}
              />
              {COSTES.map((c) => (
                <FilaImporte
                  key={c.clave}
                  concepto={`− ${c.etiqueta}`}
                  valor={dinero(-coste(m, c.clave))}
                  sangria
                />
              ))}
              <FilaImporte
                concepto="− Costes totales"
                valor={dinero(-m.total_costs)}
                ayuda={a('total_costs')}
              />
              <FilaImporte concepto="= PnL neto" valor={dinero(m.net_pnl, true)} fuerte />
              <FilaImporte
                concepto="PnL realizado (operaciones cerradas)"
                valor={dinero(m.realized_pnl, true)}
                ayuda={a('realized_pnl')}
              />
              <FilaImporte
                concepto="PnL no realizado (operación abierta al final)"
                valor={dinero(m.unrealized_pnl, true)}
                ayuda={a('unrealized_pnl')}
              />
            </tbody>
          </table>
          <p className="text-tinta-suave">
            Costes sobre el PnL bruto:{' '}
            <strong>
              {m.costs_pct_of_gross === null || m.costs_pct_of_gross === undefined
                ? 'no aplica (el PnL bruto no es positivo)'
                : formatPorcentaje(m.costs_pct_of_gross, 1)}
            </strong>
            . Identidades: PnL neto = PnL bruto − costes = realizado + no realizado.
          </p>
        </div>
      </Tarjeta>
    </div>
  );
}

function FilaImporte({
  concepto,
  valor,
  ayuda,
  sangria = false,
  fuerte = false,
}: {
  concepto: string;
  valor: string;
  ayuda?: string;
  sangria?: boolean;
  fuerte?: boolean;
}) {
  return (
    <tr className="border-b border-borde-suave last:border-b-0">
      <th
        scope="row"
        className={`py-1 pr-3 text-left font-normal ${sangria ? 'pl-4 text-tinta-suave' : ''} ${fuerte ? 'font-semibold' : ''}`}
      >
        <span className="inline-flex items-center gap-1">
          {concepto}
          {ayuda && <InfoTooltip texto={ayuda} etiqueta={`Ayuda: ${concepto}`} />}
        </span>
      </th>
      <td
        className={`py-1 text-right tabular-nums whitespace-nowrap ${fuerte ? 'font-semibold' : ''}`}
      >
        {valor}
      </td>
    </tr>
  );
}
