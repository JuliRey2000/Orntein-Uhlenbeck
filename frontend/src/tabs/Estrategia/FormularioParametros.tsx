/**
 * Formulario de los parámetros de la estrategia (7.1) y de los costes (9). Cada valor se
 * guarda en el store solo si es válido (cotas de la API y salida < entrada < stop); si no,
 * se explica el motivo junto al campo y el valor anterior se conserva.
 */
import { useState } from 'react';

import {
  Boton,
  Casilla,
  CampoNumero,
  Formula,
  Selector,
  Tarjeta,
  type OpcionSelector,
} from '@/components';
import { formatDias, formatMoneda, formatNumber, formatPb, formatPorcentaje } from '@/lib/format';
import type { CostParamsIn, StrategyParamsIn } from '@/api';
import {
  DEFECTOS_COSTES,
  DEFECTOS_ESTRATEGIA,
  selectMoneda,
  selectOUValido,
  useConfigEfectiva,
  useLab,
} from '@/store';

import { tiempoMaximo } from './dimensionamiento';
import {
  aApi,
  aPantalla,
  cambioParcial,
  CAMPO_VENTANA_MOVIL,
  CAMPOS_CAPITAL,
  CAMPOS_COSTES,
  CAMPOS_SALIDAS,
  CAMPOS_UMBRALES,
  errorCota,
  modificado,
  validarCambioEstrategia,
  type ClaveNumCostes,
  type ClaveNumEstrategia,
  type DefinicionCampo,
} from './parametros';

const valorDefecto = (x: number | null, escala = 1) =>
  x === null ? 'automático' : formatNumber(aPantalla(x, escala), { decimales: 6, minDecimales: 0 });

/** Un parámetro numérico con su valor por defecto, su marca de «modificado» y su error. */
function CampoParametro<K extends string>({
  def,
  valor,
  defecto,
  unidad,
  onAplicar,
}: {
  def: DefinicionCampo<K>;
  /** Valor efectivo (escala de la API). */
  valor: number | null;
  defecto: number | null;
  unidad?: string;
  /** Aplica el valor (escala de la API); devuelve un error en español o null. */
  onAplicar: (valor: number | null) => string | null;
}) {
  const [error, setError] = useState<string | null>(null);
  const escala = def.escala ?? 1;
  return (
    <div className="space-y-0.5" data-campo={def.clave}>
      <CampoNumero
        etiqueta={def.etiqueta}
        valor={aPantalla(valor, escala)}
        unidad={unidad ?? def.unidad}
        ayuda={def.ayuda}
        min={def.min}
        max={def.max}
        entero={def.entero}
        permitirVacio={def.opcional}
        placeholder={def.opcional ? 'automático' : undefined}
        onCambio={(v) => {
          if (v !== null) {
            const cota = errorCota(def, v);
            if (cota) {
              setError(`${cota} El cambio no se aplicó.`);
              return;
            }
          }
          setError(onAplicar(v === null ? null : aApi(v, escala)));
        }}
      />
      <p className="text-xs text-tinta-suave">
        Por defecto: {valorDefecto(defecto, escala)}
        {modificado(valor, defecto) && (
          <span className="ml-1 font-semibold text-acento">· modificado</span>
        )}
      </p>
      {error && (
        <p role="alert" className="text-xs text-bloqueo">
          {error}
        </p>
      )}
    </div>
  );
}

const OPCIONES_Z: OpcionSelector<'fijo' | 'movil'>[] = [
  { valor: 'fijo', etiqueta: 'Fijo (μ y σ_eq de formación; el del modelo)' },
  { valor: 'movil', etiqueta: 'Móvil (solo comparación pedagógica)' },
];

export function FormularioEstrategia() {
  const { strategy: e } = useConfigEfectiva();
  const cambios = useLab((s) => s.config.strategy);
  const setEstrategia = useLab((s) => s.setEstrategia);
  const restablecer = useLab((s) => s.restablecerConfig);
  const moneda = useLab(selectMoneda);
  const ou = useLab(selectOUValido);

  function aplicar(clave: ClaveNumEstrategia, valor: number | null): string | null {
    const error = validarCambioEstrategia(e, clave, valor);
    if (error) return error;
    const igual = !modificado(valor, DEFECTOS_ESTRATEGIA[clave]);
    setEstrategia(
      cambioParcial<StrategyParamsIn, ClaveNumEstrategia>(clave, igual ? undefined : valor),
    );
    return null;
  }

  function aplicarBooleano(clave: 'rearm' | 'allow_short' | 'integer_units', valor: boolean): void {
    setEstrategia(
      cambioParcial<StrategyParamsIn, typeof clave>(
        clave,
        valor === DEFECTOS_ESTRATEGIA[clave] ? undefined : valor,
      ),
    );
  }

  const campo = (def: DefinicionCampo<ClaveNumEstrategia>, unidad?: string) => (
    <CampoParametro
      key={def.clave}
      def={def}
      valor={e[def.clave]}
      defecto={DEFECTOS_ESTRATEGIA[def.clave]}
      unidad={unidad}
      onAplicar={(v) => aplicar(def.clave, v)}
    />
  );

  const maxObs = tiempoMaximo(e, ou?.half_life ?? null);

  return (
    <div className="space-y-4" data-testid="formulario-estrategia">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-tinta-suave">
          Los campos aceptan coma o punto decimal y se aplican al salir del campo o al pulsar Enter.
          Cambiar un parámetro borra el backtest anterior (hay que volver a ejecutarlo).
        </p>
        <Boton
          tamano="sm"
          disabled={Object.keys(cambios).length === 0}
          onClick={() => restablecer('strategy')}
        >
          Restablecer la estrategia por defecto
        </Boton>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Tarjeta
          titulo="Umbrales en z"
          ayuda="Deben cumplir salida < entrada < stop. Se aplican simétricos: ±entrada, ±salida, ±stop."
        >
          <div className="space-y-3">{CAMPOS_UMBRALES.map((d) => campo(d))}</div>
        </Tarjeta>

        <Tarjeta titulo="Stops, tiempo y enfriamiento">
          <div className="space-y-3">
            {CAMPOS_SALIDAS.map((d) => campo(d))}
            <Casilla
              etiqueta="Rearme tras un stop o el tiempo máximo"
              marcada={e.rearm}
              onCambio={(v) => aplicarBooleano('rearm', v)}
              ayuda="No volver a entrar por el mismo lado hasta que z vuelva dentro de ±entrada."
            />
            <p className="rounded-md bg-fondo px-2 py-1.5 text-xs" data-testid="tiempo-maximo">
              <strong>Tiempo máximo con estos valores: </strong>
              {e.max_holding_override !== null
                ? `${formatNumber(e.max_holding_override)} observaciones (valor fijo).`
                : ou
                  ? `${formatNumber(e.max_holding_mult)} × ${formatDias(ou.half_life, { unidad: ou.time_unit })} = ${formatNumber(e.max_holding_mult * ou.half_life, 1)} → ${formatNumber(maxObs)} observaciones (mínimo ${formatNumber(e.max_holding_min)}).`
                  : 'depende de la vida media del OU, que este par no tiene (OU no válido o sin analizar).'}
            </p>
          </div>
        </Tarjeta>

        <Tarjeta titulo="Capital y tamaño">
          <div className="space-y-3">
            {CAMPOS_CAPITAL.map((d) =>
              campo(d, d.clave === 'initial_capital' ? (moneda ?? 'moneda del par') : undefined),
            )}
            <Casilla
              etiqueta="Permitir ventas en corto"
              marcada={e.allow_short}
              onCambio={(v) => aplicarBooleano('allow_short', v)}
              ayuda="Sin cortos, las señales que exigen vender una pierna se registran como «señal no ejecutable»."
            />
            <Casilla
              etiqueta="Redondear las cantidades a unidades enteras"
              marcada={e.integer_units}
              onCambio={(v) => aplicarBooleano('integer_units', v)}
              ayuda="Redondeo hacia cero de las dos piernas; si una queda en 0, no se opera."
            />
            <p className="text-xs text-tinta-suave">
              Exposición bruta objetivo:{' '}
              {formatMoneda(e.gross_exposure_target * e.initial_capital, moneda)} · tope por
              apalancamiento: {formatMoneda(e.max_leverage * e.initial_capital, moneda)}.
            </p>
          </div>
        </Tarjeta>
      </div>

      <Tarjeta
        titulo="Cómo se calcula z en el backtest"
        ayuda="El z del modelo usa μ y σ_eq fijos de formación; el móvil es solo una comparación pedagógica."
      >
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-3">
            <Selector
              etiqueta="Tipo de z-score"
              valor={e.zscore_mode === 'movil' ? 'movil' : 'fijo'}
              opciones={OPCIONES_Z}
              onCambio={(v) => setEstrategia({ zscore_mode: v === 'fijo' ? undefined : v })}
            />
            {e.zscore_mode === 'movil' && campo(CAMPO_VENTANA_MOVIL)}
          </div>
          <div className="space-y-2 text-sm text-tinta-suave">
            <p>
              El z <strong>fijo</strong> no usa información futura ni necesita calentamiento:{' '}
              <Formula tex="z_t = (X_t - \mu)/\sigma_{eq}" />.
            </p>
            <p>
              El z <strong>móvil</strong> usa la media y la desviación de las últimas w
              observaciones. Persigue al spread: si la relación se rompe, vuelve a 0 sin que los
              precios hayan revertido, y su escala ya no es la σ_eq del modelo.
            </p>
          </div>
        </div>
      </Tarjeta>
    </div>
  );
}

export function FormularioCostes() {
  const { costs: c, strategy: e } = useConfigEfectiva();
  const cambios = useLab((s) => s.config.costs);
  const setCostes = useLab((s) => s.setCostes);
  const restablecer = useLab((s) => s.restablecerConfig);
  const moneda = useLab(selectMoneda);
  const claseA = useLab((s) => s.series.a?.asset.asset_class);
  const claseB = useLab((s) => s.series.b?.asset.asset_class);
  const hayCripto = claseA === 'cripto' || claseB === 'cripto';

  function aplicar(clave: ClaveNumCostes, valor: number | null): string | null {
    if (valor === null) return 'Escribe un valor.';
    setCostes(
      cambioParcial<CostParamsIn, ClaveNumCostes>(
        clave,
        valor === DEFECTOS_COSTES[clave] ? undefined : valor,
      ),
    );
    return null;
  }

  const g = e.gross_exposure_target * e.initial_capital;
  const idaVuelta = (2 * g * (c.commission_bps + c.slippage_bps_equity)) / 10_000;
  const prestamo30 = (1000 * c.borrow_rate_annual * 30) / c.day_count;
  const exceso = Math.max(0, e.max_leverage - 1) * e.initial_capital;
  const financiacion30 = (exceso * c.financing_rate_annual * 30) / c.day_count;

  return (
    <div className="space-y-4" data-testid="formulario-costes">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-tinta-suave">
          Los costes se cobran aparte del movimiento de precios: PnL neto = PnL bruto − costes. Los
          ajustes de cantidades (rebalanceo) pagan los mismos costes que una entrada.
        </p>
        <Boton
          tamano="sm"
          disabled={Object.keys(cambios).length === 0}
          onClick={() => restablecer('costs')}
        >
          Restablecer los costes por defecto
        </Boton>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Tarjeta titulo="Costes de transacción y de mantenimiento">
          <div className="grid gap-3 sm:grid-cols-2">
            {CAMPOS_COSTES.map((def) => (
              <CampoParametro
                key={def.clave}
                def={def}
                valor={c[def.clave]}
                defecto={DEFECTOS_COSTES[def.clave]}
                onAplicar={(v) => aplicar(def.clave, v)}
              />
            ))}
          </div>
        </Tarjeta>
        <Tarjeta titulo="Ejemplo con tus valores">
          <div className="space-y-2 text-sm" data-testid="ejemplo-costes">
            <Formula
              bloque
              tex="\Delta\Pi_t = q_{A,t-1}\,\Delta P_{A,t} + q_{B,t-1}\,\Delta P_{B,t} - C_t"
              etiqueta="El PnL del día es la cantidad de A por la variación de su precio, más la de B, menos los costes"
            />
            <p className="text-tinta-suave">
              El PnL en dinero se calcula siempre con las cantidades y los precios, nunca como la
              diferencia del spread logarítmico.
            </p>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                <strong>Ida y vuelta</strong> con {formatMoneda(g, moneda)} de exposición bruta y
                dos piernas de acciones o ETF: se operan ≈ 2 ×{' '}
                {formatMoneda(g, moneda, { decimales: 0 })} de nocional, que pagan{' '}
                {formatPb(c.commission_bps)} de comisión + {formatPb(c.slippage_bps_equity)} de
                slippage ≈ <strong>{formatMoneda(idaVuelta, moneda)}</strong>.
                {hayCripto &&
                  ` Las piernas de cripto pagan ${formatPb(c.slippage_bps_crypto)} de slippage.`}
              </li>
              <li>
                <strong>Préstamo de cortos:</strong> 1.000 de nocional corto durante 30 días
                naturales cuestan 1.000 × {formatPorcentaje(c.borrow_rate_annual, 2)} × 30 /{' '}
                {formatNumber(c.day_count)} ≈ <strong>{formatMoneda(prestamo30, moneda)}</strong>.
              </li>
              <li>
                <strong>Financiación:</strong> solo se paga por la exposición que supera el capital.
                Al tope de {formatNumber(e.max_leverage, 2)}× se financiarían{' '}
                {formatMoneda(exceso, moneda)}: 30 días cuestan ≈{' '}
                <strong>{formatMoneda(financiacion30, moneda)}</strong>
                {exceso === 0 ? ' (con 1× o menos no hay nada que financiar)' : ''}.
              </li>
            </ul>
          </div>
        </Tarjeta>
      </div>
    </div>
  );
}
