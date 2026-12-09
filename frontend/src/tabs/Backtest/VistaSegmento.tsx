/**
 * Un segmento del backtest (formación, validación o prueba): avisos, métricas, desglose
 * del PnL, gráficos (sección 11), tabla de operaciones con su motivo de salida y las
 * condiciones activas, y eventos del motor.
 */
import { useMemo } from 'react';

import type { BacktestSegmentOut, Event, RebalanceSummary, Trade } from '@/api';
import { Aviso, Dato, Grafico, ListaAvisos, ListaDatos, TablaDatos, Tarjeta } from '@/components';
import { ETIQUETAS_LADO, ETIQUETAS_MOTIVO_SALIDA } from '@/lib/estados';
import {
  formatEntero,
  formatFecha,
  formatMoneda,
  formatNumber,
  formatPorcentaje,
  formatRangoFechas,
  formatZ,
} from '@/lib/format';

import {
  figuraApalancamiento,
  figuraCapital,
  figuraDrawdown,
  figuraHistograma,
  figuraExposicion,
  figuraPnl,
  figuraZ,
} from './graficos';
import { resumenTramos, textoBetaSegmento } from './fase4';
import { Metricas } from './Metricas';
import { etiquetaAdfTramos } from './textos';
import { columnaNumerica, columnaTexto, drawdown, etiquetaEvento } from './utilidades';

export interface UmbralesBacktest {
  entry_z: number;
  exit_z: number;
  stop_z: number;
  max_leverage: number;
}

interface FilaCapital {
  fecha: string;
  capital: number | null;
  dd: number | null;
}

const cantidad = (q: number) => formatNumber(q, { decimales: 4, minDecimales: 0, signo: true });

export function VistaSegmento({
  seg,
  moneda,
  umbrales,
  sintetico,
  idBase,
  ventanaRecalibracion = null,
}: {
  seg: BacktestSegmentOut;
  moneda: string | null;
  umbrales: UmbralesBacktest;
  sintetico: boolean;
  idBase: string;
  /** Ventana de la recalibración de β (observaciones), para el resumen de los tramos. */
  ventanaRecalibracion?: number | null;
}) {
  const m = seg.metrics ?? null;
  const capitalInicial = m?.initial_capital ?? 0;
  const figuras = useMemo(
    () => ({
      capital: figuraCapital(seg, capitalInicial),
      dd: figuraDrawdown(seg),
      z: figuraZ(seg, umbrales),
      pnl: figuraPnl(seg),
      exposicion: figuraExposicion(seg),
      apalancamiento: figuraApalancamiento(seg, umbrales.max_leverage),
      histograma: figuraHistograma(seg),
    }),
    [seg, capitalInicial, umbrales],
  );
  const filasCapital = useMemo<FilaCapital[]>(() => {
    const fechas = columnaTexto(seg.daily, 'date');
    const capital = columnaNumerica(seg.daily, 'equity');
    const dd = drawdown(capital);
    return fechas.map((fecha, i) => ({ fecha, capital: capital[i] ?? null, dd: dd[i] ?? null }));
  }, [seg]);

  const nombre = seg.label;
  const pierna = (clave: 'y' | 'x') => seg.legs?.[clave]?.symbol ?? (clave === 'y' ? 'A' : 'B');

  return (
    <div className="space-y-4" data-testid={`${idBase}-vista`}>
      <p className="text-sm text-tinta-suave">
        {nombre.charAt(0).toUpperCase() + nombre.slice(1)}: {formatRangoFechas(seg.start, seg.end)}
        {seg.in_sample
          ? ' · dentro de muestra (ilustrativo)'
          : ' · fuera de la muestra de estimación'}
        {seg.max_holding_bars ? ` · tiempo máximo ${formatEntero(seg.max_holding_bars)} obs.` : ''}
        <span data-testid={`${idBase}-beta`}>{textoBetaSegmento(seg)}</span>
        {` · A = ${pierna('y')}, B = ${pierna('x')}`}
      </p>
      {seg.error && (
        <Aviso tono="error" titulo={`No se pudo simular el segmento de ${nombre}`}>
          {seg.error}
        </Aviso>
      )}
      <ListaAvisos avisos={seg.warnings} tono="advertencia" titulo="Avisos del backtest" />

      {m ? (
        <Metricas metricas={m} ayuda={seg.metric_help ?? {}} moneda={moneda} idBase={idBase} />
      ) : (
        !seg.error && <Aviso tono="info">Este segmento no tiene métricas.</Aviso>
      )}

      {seg.daily && (
        <div className="grid gap-4 xl:grid-cols-2">
          <Grafico
            titulo="Curva de capital neta"
            descripcion={`Capital del par al cierre de cada día del segmento de ${nombre}, después de todos los costes; la línea punteada es el capital inicial.`}
            datos={figuras.capital.datos}
            layout={figuras.capital.layout}
            tituloY={moneda ? `Capital (${moneda})` : 'Capital'}
            sintetico={sintetico}
            alto={300}
            tabla={
              <TablaDatos
                titulo={`Capital y drawdown diarios (${nombre})`}
                filas={filasCapital}
                claveFila={(f) => f.fecha}
                maxFilas={20}
                densa
                columnas={[
                  { clave: 'fecha', titulo: 'Fecha', valor: (f) => formatFecha(f.fecha) },
                  {
                    clave: 'capital',
                    titulo: 'Capital',
                    numerica: true,
                    valor: (f) => formatMoneda(f.capital, moneda),
                  },
                  {
                    clave: 'dd',
                    titulo: 'Drawdown',
                    numerica: true,
                    valor: (f) => formatPorcentaje(f.dd, 2),
                  },
                ]}
              />
            }
          />
          <Grafico
            titulo="Drawdown"
            descripcion={`Caída del capital desde su máximo previo, en %, durante ${nombre}.`}
            datos={figuras.dd.datos}
            layout={figuras.dd.layout}
            tituloY="Drawdown (%)"
            sintetico={sintetico}
            alto={300}
          />
          <Grafico
            titulo="z-score con entradas y salidas"
            descripcion={`z diario del spread en ${nombre} con los umbrales del backtest; triángulos: señales de entrada (hacia arriba: comprar el spread; hacia abajo: venderlo); cruces: señales de salida, coloreadas por motivo. Cada señal se ejecuta al cierre siguiente.`}
            datos={figuras.z.datos}
            layout={figuras.z.layout}
            tituloY="z"
            sintetico={sintetico}
            alto={360}
          />
          <Grafico
            titulo="PnL bruto, costes y PnL neto acumulados"
            descripcion={`Acumulados diarios en ${nombre}: lo que ganó o perdió el movimiento de precios (bruto), lo que costó operar (comisiones, slippage, préstamo y financiación) y el resultado neto.`}
            datos={figuras.pnl.datos}
            layout={figuras.pnl.layout}
            tituloY={moneda ?? 'Importe'}
            sintetico={sintetico}
            alto={360}
          />
          <Grafico
            titulo="Exposición bruta y neta"
            descripcion={`Exposición bruta (|A| + |B|) y neta (A + B) al cierre de cada día de ${nombre}, en moneda del par.`}
            datos={figuras.exposicion.datos}
            layout={figuras.exposicion.layout}
            tituloY={moneda ?? 'Importe'}
            sintetico={sintetico}
            alto={300}
          />
          <Grafico
            titulo="Apalancamiento"
            descripcion={`Exposición bruta dividida por el capital en cada cierre de ${nombre}; la línea discontinua es el apalancamiento máximo permitido.`}
            datos={figuras.apalancamiento.datos}
            layout={figuras.apalancamiento.layout}
            tituloY="Bruta / capital"
            sintetico={sintetico}
            alto={300}
          />
          <Grafico
            titulo="PnL neto por operación"
            descripcion={`Histograma del PnL neto (después de costes) de las operaciones cerradas en ${nombre}.`}
            datos={figuras.histograma.datos}
            layout={figuras.histograma.layout}
            ejeFechas={false}
            tituloX={moneda ? `PnL neto (${moneda})` : 'PnL neto'}
            tituloY="Operaciones"
            sintetico={sintetico}
            alto={300}
            vacio="No hay operaciones cerradas en este segmento."
          />
        </div>
      )}

      {seg.rebalancing && (
        <RebalanceosSegmento
          rebalanceo={seg.rebalancing}
          moneda={moneda}
          idBase={idBase}
          ventana={ventanaRecalibracion}
        />
      )}

      <Tarjeta titulo="Operaciones">
        <TablaOperaciones trades={seg.trades ?? []} moneda={moneda} nombre={nombre} />
      </Tarjeta>
      <Tarjeta titulo="Eventos del motor">
        <TablaEventos eventos={seg.events ?? []} nombre={nombre} />
      </Tarjeta>
    </div>
  );
}

/**
 * Rebalanceos de β del segmento (solo con β recalibrado) y su coste, separados (C.3). El resumen
 * de los tramos dice lo mismo que `segments_summary` del backend: si ningún tramo tuvo datos
 * para estimar b̂, lo dice en vez de hablar de la potencia de un ADF que no se calculó, y «baja
 * potencia» solo con una ventana de 252 observaciones o menos (H83).
 */
function RebalanceosSegmento({
  rebalanceo,
  moneda,
  idBase,
  ventana,
}: {
  rebalanceo: RebalanceSummary;
  moneda: string | null;
  idBase: string;
  ventana: number | null;
}) {
  const tramos = resumenTramos(rebalanceo.segments);
  return (
    <Tarjeta titulo="Rebalanceos de β (β recalibrado)">
      <div className="space-y-2" data-testid={`${idBase}-rebalanceos`}>
        <p className="text-sm text-tinta-suave">
          Con una posición abierta, el primer día de cada tramo nuevo se ajusta la pierna x al β del
          tramo y se paga comisión y slippage. Esos costes ya están en los costes totales y en el
          PnL neto; aquí se muestran aparte.
        </p>
        <ListaDatos>
          <Dato
            etiqueta="Rebalanceos"
            valor={
              <span data-testid={`${idBase}-rebalanceos-numero`}>
                {formatEntero(rebalanceo.n_rebalances)}
              </span>
            }
          />
          <Dato etiqueta="Comisión" valor={formatMoneda(rebalanceo.rebalance_commission, moneda)} />
          <Dato etiqueta="Slippage" valor={formatMoneda(rebalanceo.rebalance_slippage, moneda)} />
          <Dato
            etiqueta="Coste de los rebalanceos"
            valor={
              <span data-testid={`${idBase}-rebalanceos-coste`}>
                {formatMoneda(rebalanceo.rebalance_costs, moneda)}
              </span>
            }
          />
        </ListaDatos>
        <p className="text-sm" data-testid={`${idBase}-resumen-tramos`}>
          Tramos válidos (0 &lt; b̂ &lt; 1): {formatEntero(tramos.validos)} de{' '}
          {formatEntero(tramos.total)};{' '}
          {tramos.total > 0 && tramos.conEstimacion === 0 ? (
            <>
              ningún tramo tuvo datos suficientes para estimar b̂ ni el ADF (el motivo de cada uno
              está en los eventos del motor).
            </>
          ) : (
            <>
              tramos en los que el ADF rechaza ({etiquetaAdfTramos(ventana)}):{' '}
              {formatEntero(tramos.adfRechaza)} de {formatEntero(tramos.total)}. La serie completa
              no es un único OU: cada tramo tiene su μ_k, σ_eq,k y λ_k.
            </>
          )}
        </p>
      </div>
    </Tarjeta>
  );
}

function motivoSalida(t: Trade): string {
  if (t.open_at_end) return 'Abierta al final (no realizada)';
  return t.exit_reason ? ETIQUETAS_MOTIVO_SALIDA[t.exit_reason] : '—';
}

function condicionesActivas(t: Trade): string {
  const c = t.active_exit_conditions ?? [];
  if (c.length === 0) return '—';
  return c.map((x) => ETIQUETAS_MOTIVO_SALIDA[x]).join(' · ');
}

function TablaOperaciones({
  trades,
  moneda,
  nombre,
}: {
  trades: readonly Trade[];
  moneda: string | null;
  nombre: string;
}) {
  return (
    <div className="space-y-2">
      <p className="text-xs text-tinta-suave">
        Señal = cierre de t; ejecución = cierre de t+1. «Condiciones activas» lista todas las
        condiciones de salida que se cumplían en la señal; se aplica la de mayor prioridad (salida
        forzada &gt; stop monetario &gt; stop en z &gt; recalibración de β &gt; fin de ventana &gt;
        tiempo máximo &gt; salida normal).
      </p>
      <TablaDatos
        titulo={`Operaciones del segmento de ${nombre}`}
        ocultarTitulo
        filas={trades}
        claveFila={(t) => String(t.trade_id)}
        maxFilas={50}
        densa
        vacio="No hubo operaciones en este segmento."
        columnas={[
          { clave: 'id', titulo: 'N.º', numerica: true, valor: (t) => formatEntero(t.trade_id) },
          {
            clave: 'lado',
            titulo: 'Lado',
            className: 'min-w-[11rem]',
            valor: (t) => ETIQUETAS_LADO[t.side],
          },
          {
            clave: 'senal',
            titulo: 'Señal de entrada',
            className: 'whitespace-nowrap',
            valor: (t) => formatFecha(t.entry_signal_date),
          },
          {
            clave: 'entrada',
            titulo: 'Entrada (ejecución)',
            className: 'whitespace-nowrap',
            valor: (t) => formatFecha(t.entry_date),
          },
          { clave: 'zent', titulo: 'z entrada', numerica: true, valor: (t) => formatZ(t.entry_z) },
          {
            clave: 'salida',
            titulo: 'Salida (ejecución)',
            className: 'whitespace-nowrap',
            valor: (t) => formatFecha(t.exit_date),
          },
          { clave: 'zsal', titulo: 'z salida', numerica: true, valor: (t) => formatZ(t.exit_z) },
          {
            clave: 'motivo',
            titulo: 'Motivo de salida',
            className: 'min-w-[9rem]',
            valor: motivoSalida,
          },
          {
            clave: 'activas',
            titulo: 'Condiciones activas',
            className: 'min-w-[9rem]',
            ayuda: 'Todas las condiciones de salida que se cumplían en la señal de salida.',
            valor: condicionesActivas,
          },
          {
            clave: 'dias',
            titulo: 'Obs.',
            numerica: true,
            ayuda: 'Días de negociación con la posición abierta.',
            valor: (t) => formatEntero(t.bars_held),
          },
          { clave: 'qy', titulo: 'q_A', numerica: true, valor: (t) => cantidad(t.q_y) },
          { clave: 'qx', titulo: 'q_B', numerica: true, valor: (t) => cantidad(t.q_x) },
          {
            clave: 'bruto',
            titulo: 'PnL bruto',
            numerica: true,
            valor: (t) => formatMoneda(t.gross_pnl, moneda, { signo: true }),
          },
          {
            clave: 'costes',
            titulo: 'Costes',
            numerica: true,
            ayuda: 'Comisión + slippage + préstamo de cortos + financiación de la operación.',
            valor: (t) => formatMoneda(t.total_costs, moneda),
          },
          {
            clave: 'neto',
            titulo: 'PnL neto',
            numerica: true,
            valor: (t) => formatMoneda(t.net_pnl, moneda, { signo: true }),
          },
          {
            clave: 'ret',
            titulo: 'Sobre capital',
            numerica: true,
            ayuda: 'PnL neto / capital inicial del par.',
            valor: (t) => formatPorcentaje(t.return_on_capital, 2, { signo: true }),
          },
        ]}
      />
      {trades.length > 0 && (
        <p className="text-xs text-tinta-suave">
          Nocional operado en total:{' '}
          {formatMoneda(
            trades.reduce((s, t) => s + (t.notional_traded ?? 0), 0),
            moneda,
          )}
          ; costes medios por operación:{' '}
          {formatMoneda(
            trades.reduce((s, t) => s + (t.total_costs ?? 0), 0) / trades.length,
            moneda,
          )}
          .
        </p>
      )}
    </div>
  );
}

function TablaEventos({ eventos, nombre }: { eventos: readonly Event[]; nombre: string }) {
  return (
    <TablaDatos
      titulo={`Eventos del motor en ${nombre}`}
      ocultarTitulo
      filas={eventos}
      claveFila={(e, i) => `${e.date}-${e.kind}-${i}`}
      maxFilas={30}
      densa
      vacio="Sin eventos: no hubo señales no ejecutables, reducciones de tamaño, señales ignoradas por enfriamiento o rearme, ni capital agotado."
      columnas={[
        { clave: 'fecha', titulo: 'Fecha', valor: (e) => formatFecha(e.date) },
        { clave: 'tipo', titulo: 'Tipo', valor: (e) => etiquetaEvento(e.kind) },
        { clave: 'mensaje', titulo: 'Explicación', valor: (e) => e.message },
      ]}
    />
  );
}
