/**
 * Resultado de /api/backtest: estado del par, banners (bloqueado, solo ilustrativo,
 * SINTÉTICO), avisos del análisis (p. ej. riesgo de base con un proxy), convención de
 * ejecución, resumen por segmento y la vista detallada del segmento elegido (por defecto,
 * validación: la formación está dentro de muestra y es solo ilustrativa).
 */
import { useState } from 'react';

import type { BacktestOut, BacktestSegmentOut, Segment } from '@/api';
import {
  Aviso,
  BannerIlustrativo,
  EstadoPar,
  EtiquetaSintetico,
  ListaAvisos,
  PanelDescarte,
  Seccion,
  TablaDatos,
} from '@/components';
import {
  formatDecimal,
  formatEntero,
  formatMoneda,
  formatPorcentaje,
  formatRangoFechas,
} from '@/lib/format';

import {
  monedaDeConfig,
  segmentosOrdenados,
  umbralesDe,
  ventanaRecalibracionDe,
} from './utilidades';
import { VistaSegmento } from './VistaSegmento';

/** Tabla resumen: una fila por segmento (en orden cronológico). */
export function ResumenSegmentos({
  segmentos,
  moneda,
  titulo,
}: {
  segmentos: readonly BacktestSegmentOut[];
  moneda: string | null;
  titulo: string;
}) {
  return (
    <TablaDatos
      titulo={titulo}
      filas={segmentos}
      claveFila={(s) => s.segment}
      densa
      columnas={[
        {
          clave: 'seg',
          titulo: 'Segmento',
          valor: (s) => (
            <span>
              <span className="font-semibold">
                {s.label.charAt(0).toUpperCase() + s.label.slice(1)}
              </span>
              {s.in_sample && (
                <span className="block text-xs text-tinta-suave">
                  dentro de muestra (ilustrativo)
                </span>
              )}
            </span>
          ),
        },
        {
          clave: 'fechas',
          titulo: 'Fechas',
          className: 'whitespace-nowrap',
          valor: (s) => formatRangoFechas(s.start, s.end),
        },
        {
          clave: 'ops',
          titulo: 'Operaciones',
          numerica: true,
          valor: (s) => (s.metrics ? formatEntero(s.metrics.n_trades) : '—'),
        },
        {
          clave: 'neto',
          titulo: 'PnL neto',
          numerica: true,
          valor: (s) => formatMoneda(s.metrics?.net_pnl, moneda, { signo: true }),
        },
        {
          clave: 'ret',
          titulo: 'Retorno total',
          numerica: true,
          valor: (s) => formatPorcentaje(s.metrics?.total_return, 2, { signo: true }),
        },
        {
          clave: 'dd',
          titulo: 'Máx. drawdown',
          numerica: true,
          valor: (s) => (s.metrics ? formatPorcentaje(-Math.abs(s.metrics.max_drawdown), 2) : '—'),
        },
        {
          clave: 'sharpe',
          titulo: 'Sharpe',
          numerica: true,
          ayuda: 'Rendimiento medio diario neto / su volatilidad, anualizado; rf = 0.',
          valor: (s) =>
            s.metrics?.sharpe === null || s.metrics?.sharpe === undefined
              ? 'no definido'
              : formatDecimal(s.metrics.sharpe, 2),
        },
        {
          clave: 'costes',
          titulo: 'Costes',
          numerica: true,
          valor: (s) => formatMoneda(s.metrics?.total_costs, moneda),
        },
        {
          clave: 'error',
          titulo: 'Nota',
          valor: (s) =>
            s.error ??
            (s.metrics && s.metrics.n_trades < 10 ? 'muestra insuficiente (< 10 operaciones)' : ''),
        },
      ]}
    />
  );
}

export function ResultadoBacktest({ backtest }: { backtest: BacktestOut }) {
  const segmentos = segmentosOrdenados(backtest).filter((s) => s.segment !== 'prueba');
  const [elegido, setElegido] = useState<Segment>('validacion');
  const actual =
    segmentos.find((s) => s.segment === elegido) ??
    segmentos.find((s) => s.segment === 'validacion') ??
    segmentos[0] ??
    null;
  const moneda = monedaDeConfig(backtest.config);
  const umbrales = umbralesDe(backtest);

  return (
    <>
      <Seccion
        id="bt-resultado"
        titulo="Resultado del backtest"
        descripcion="Formación (dentro de muestra, solo ilustrativa) y validación (fuera de la muestra de estimación). La prueba no se simula aquí."
      >
        <div className="space-y-3" data-testid="resultado-backtest">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold">
              {backtest.symbol_a}
              {backtest.exec_symbol_a ? ` (opera ${backtest.exec_symbol_a})` : ''} /{' '}
              {backtest.symbol_b}
              {backtest.exec_symbol_b ? ` (opera ${backtest.exec_symbol_b})` : ''}
            </span>
            {backtest.synthetic && <EtiquetaSintetico tamano="sm" />}
            <EstadoPar estado={backtest.status} compacto />
          </div>

          {!backtest.strategy_allowed && (
            <div data-testid="backtest-bloqueado">
              <Aviso tono="error" titulo="No se simuló la estrategia: está bloqueada para este par">
                {backtest.blocked_reason ??
                  'El par no tiene un modelo OU válido en formación, así que no hay z ni señales.'}
              </Aviso>
            </div>
          )}
          {backtest.strategy_allowed && backtest.illustrative_only && (
            <BannerIlustrativo
              banner={backtest.illustrative_banner}
              motivos={backtest.illustrative_reasons}
            />
          )}
          {(backtest.discard_reasons ?? []).length > 0 && (
            // Plegado: el panel lateral ya muestra las razones del análisis; aquí son las
            // de esta ejecución del backtest (misma configuración), para quien las busque.
            <details className="rounded-lg border border-borde bg-superficie px-4 py-2">
              <summary className="cursor-pointer text-sm font-semibold text-acento">
                Razones de descarte de este backtest ({backtest.discard_reasons?.length ?? 0})
              </summary>
              <div className="mt-2">
                <PanelDescarte datos={backtest} />
              </div>
            </details>
          )}
          <ListaAvisos
            avisos={backtest.analysis_warnings}
            tono="advertencia"
            titulo="Avisos del análisis que afectan a la lectura del backtest"
          />
          <Aviso tono="info" titulo="Convención de ejecución">
            {backtest.execution_convention}
          </Aviso>
        </div>
      </Seccion>

      {segmentos.length > 0 && (
        <Seccion
          id="bt-segmentos"
          titulo="Formación frente a validación"
          descripcion={backtest.in_sample_note}
        >
          <ResumenSegmentos
            segmentos={segmentos}
            moneda={moneda}
            titulo="Resumen por segmento (sin la prueba)"
          />
          <fieldset className="flex flex-wrap items-center gap-3 text-sm">
            <legend className="mb-1 font-medium">Segmento que se detalla abajo</legend>
            {segmentos.map((s) => (
              <label key={s.segment} className="inline-flex items-center gap-1.5">
                <input
                  type="radio"
                  name="segmento-backtest"
                  value={s.segment}
                  checked={actual?.segment === s.segment}
                  onChange={() => setElegido(s.segment)}
                  className="accent-acento"
                />
                {s.label.charAt(0).toUpperCase() + s.label.slice(1)}
                {s.in_sample ? ' (ilustrativo)' : ''}
              </label>
            ))}
          </fieldset>
          {actual && (
            <VistaSegmento
              key={actual.segment}
              seg={actual}
              moneda={moneda}
              umbrales={umbrales}
              sintetico={backtest.synthetic ?? false}
              idBase={`bt-${actual.segment}`}
              ventanaRecalibracion={ventanaRecalibracionDe(backtest)}
            />
          )}
        </Seccion>
      )}
    </>
  );
}
