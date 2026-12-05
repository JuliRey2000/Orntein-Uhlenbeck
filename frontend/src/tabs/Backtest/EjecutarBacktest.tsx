/**
 * Ejecutar el backtest del par actual: POST /api/backtest con la configuración del
 * laboratorio, SIEMPRE sin la prueba (include_test = false). La prueba solo se ve dentro
 * de un estudio (sección «Estudio y prueba fuera de muestra»).
 */
import { Aviso, Boton, Cargando, EstadoVacio, EtiquetaSintetico, MensajeError } from '@/components';
import {
  formatMoneda,
  formatMultiplicador,
  formatNumber,
  formatPb,
  formatPorcentaje,
} from '@/lib/format';
import { irAPestana } from '@/lib/pestanas';
import {
  selectEsSintetico,
  selectEtiquetaPar,
  selectMoneda,
  selectParCompleto,
  useConfigEfectiva,
  useLab,
  useOperacion,
} from '@/store';

import { ErrorReservado } from './ErrorReservado';

const n = (x: number) => formatNumber(x, { decimales: 2, minDecimales: 0 });

export function EjecutarBacktest({ onAbrirEstudio }: { onAbrirEstudio: (id: string) => void }) {
  const parCompleto = useLab(selectParCompleto);
  const etiquetaPar = useLab(selectEtiquetaPar);
  const sintetico = useLab(selectEsSintetico);
  const moneda = useLab(selectMoneda);
  const hayBacktest = useLab((s) => s.backtest !== null);
  const ejecutar = useLab((s) => s.ejecutarBacktest);
  const limpiarError = useLab((s) => s.limpiarError);
  const { cargando, error } = useOperacion('backtest');
  const { strategy: e, costs: c } = useConfigEfectiva();

  if (!parCompleto) {
    return (
      <EstadoVacio titulo="Primero elige un par en Universo y datos…" pestana="universo">
        El backtest simula la estrategia de «5. Estrategia» con el par elegido, en formación y
        validación. Carga un par (o genera uno SINTÉTICO) y vuelve aquí.
      </EstadoVacio>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold">Par: {etiquetaPar}</span>
        {sintetico && <EtiquetaSintetico tamano="sm" />}
      </div>
      <p className="text-sm" data-testid="resumen-parametros">
        Entrada ±{n(e.entry_z)}, salida ±{n(e.exit_z)}, stop ±{n(e.stop_z)} · stop monetario{' '}
        {formatPorcentaje(e.stop_loss_pct, 1)} · capital {formatMoneda(e.initial_capital, moneda)} ·
        exposición {formatPorcentaje(e.gross_exposure_target, 0)} (máx.{' '}
        {formatMultiplicador(e.max_leverage, 1)}) · {e.allow_short ? 'con' : 'sin'} cortos ·
        comisión {formatPb(c.commission_bps)}, slippage {formatPb(c.slippage_bps_equity)} (acciones)
        / {formatPb(c.slippage_bps_crypto)} (cripto), préstamo{' '}
        {formatPorcentaje(c.borrow_rate_annual, 1)}, financiación{' '}
        {formatPorcentaje(c.financing_rate_annual, 1)}.{' '}
        <button
          type="button"
          className="text-acento underline hover:no-underline"
          onClick={() => irAPestana('estrategia')}
        >
          Cambiar en 5. Estrategia
        </button>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Boton
          variante="primario"
          cargando={cargando}
          onClick={() => void ejecutar()}
          data-testid="boton-backtest"
        >
          {hayBacktest
            ? 'Volver a ejecutar el backtest'
            : 'Ejecutar el backtest (formación y validación)'}
        </Boton>
        <span className="text-xs text-tinta-suave">
          Nunca incluye el periodo de prueba: ese solo se ejecuta una vez, dentro de un estudio.
        </span>
      </div>
      {cargando && <Cargando texto="Simulando formación y validación (con costes)…" />}
      <MensajeError
        error={error}
        titulo="No se pudo ejecutar el backtest"
        onReintentar={() => void ejecutar()}
        onCerrar={() => limpiarError('backtest')}
      />
      <ErrorReservado error={error} onAbrirEstudio={onAbrirEstudio} />
      {!hayBacktest && !cargando && !error && (
        <Aviso tono="info" titulo="Todavía no hay un backtest con esta configuración">
          Pulsa «Ejecutar el backtest» para simular la estrategia. Si cambias un parámetro en «5.
          Estrategia», el resultado anterior se descarta y hay que volver a ejecutarlo.
        </Aviso>
      )}
    </div>
  );
}
