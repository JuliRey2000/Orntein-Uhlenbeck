/**
 * «β fijo frente a recalibrado» (C.4, H19): dos POST /api/backtest del par actual, con
 * `beta_recalibration = null` y con los parámetros de recalibración, y solo la VALIDACIÓN
 * (la formación usa siempre el β fijo y la prueba se reserva para un estudio). No hay
 * endpoint propio; el resultado vive en el estado local de la sección (G50).
 *
 * Muestra lado a lado Sharpe, PnL neto, drawdown máximo y operaciones; el número de
 * rebalanceos y su coste (comisión + slippage), separados; la diferencia entre los dos modos
 * (sin decir cuál conviene); la tabla de tramos; β por tramo frente al β fijo y las dos curvas
 * de capital. Incluye los textos obligatorios de C.5 y el aviso de selección si el par se
 * eligió en un ranking (`selection_record`).
 */
import { useEffect, useRef, useState, type RefObject } from 'react';

import {
  api,
  type BacktestOut,
  type BacktestSegmentOut,
  type BetaRecalibration,
  type RebalanceSummary,
  type RunConfigIn,
} from '@/api';
import {
  Aviso,
  Boton,
  Cargando,
  Dato,
  ErrorReservado,
  EtiquetaSintetico,
  Formula,
  Grafico,
  ListaAvisos,
  ListaDatos,
  MensajeError,
  TablaDatos,
  Tarjeta,
} from '@/components';
import {
  formatDias,
  formatEntero,
  formatMoneda,
  formatPorcentaje,
  formatPValue,
  formatRangoFechas,
} from '@/lib/format';
import { irAPestana } from '@/lib/pestanas';
import { useAccion } from '@/lib/useAccion';
import {
  DEFECTOS_RECALIBRACION,
  selectEsSintetico,
  selectEtiquetaPar,
  selectMoneda,
  selectParCompleto,
  useConfigEfectiva,
  useLab,
} from '@/store';

import {
  claveParCompleta,
  coef,
  configConBeta,
  filasComparacion,
  resumenTramos,
  type ResultadoComparacionBeta,
} from './fase4';
import { figuraBetaTramos, figuraCapitalComparada } from './graficos';
import {
  AYUDAS_COMPARACION_BETA,
  PREFIJO_NOTA_SELECCION,
  textoNoEsUnUnicoOU,
  textoPotenciaTramos,
  textoSeleccionRanking,
} from './textos';
import { MIN_OPERACIONES } from './utilidades';

/** Segmento de validación de un backtest (null si no existe o falló). */
function validacionDe(b: BacktestOut): BacktestSegmentOut | null {
  const s = b.segments?.validacion ?? null;
  return s && !s.error ? s : null;
}

export function ComparacionBeta({ onAbrirEstudio }: { onAbrirEstudio?: (id: string) => void }) {
  const parCompleto = useLab(selectParCompleto);
  const etiquetaPar = useLab(selectEtiquetaPar);
  const sintetico = useLab(selectEsSintetico);
  const moneda = useLab(selectMoneda);
  const clavePar = useLab((s) => claveParCompleta(s.par));
  const registro = useLab((s) => s.registroSeleccion);
  const runConfigActual = useLab((s) => s.runConfigActual);
  const { strategy } = useConfigEfectiva();
  const recal = strategy.beta_recalibration;
  const parametros: Required<BetaRecalibration> = {
    window: recal?.window ?? DEFECTOS_RECALIBRACION.window,
    every: recal?.every ?? DEFECTOS_RECALIBRACION.every,
  };
  const zMovil = strategy.zscore_mode === 'movil';

  /** Último resultado, con el par con que se calculó: solo vale para ese par (G50). */
  const [guardado, setGuardado] = useState<{
    clave: string;
    r: ResultadoComparacionBeta;
  } | null>(null);
  const [parAccion, setParAccion] = useState<string | null>(null);
  const refResultado = useRef<HTMLHeadingElement>(null);
  const comparacion = useAccion(
    async (signal, base: RunConfigIn, p: Required<BetaRecalibration>) => {
      const [fijo, recalibrado] = await Promise.all([
        api.backtest(configConBeta(base, null), { signal }),
        api.backtest(configConBeta(base, p), { signal }),
      ]);
      return { fijo, recalibrado, parametros: p };
    },
  );
  const resultado = guardado && guardado.clave === clavePar ? guardado.r : null;
  const errorVigente = parAccion === clavePar ? comparacion.error : null;

  useEffect(() => {
    if (resultado) refResultado.current?.focus();
  }, [resultado]);

  async function comparar() {
    let base: RunConfigIn;
    try {
      base = runConfigActual();
    } catch {
      // Sin par: el botón no se muestra, pero la acción no debe romper.
      return;
    }
    const clave = clavePar;
    setGuardado(null);
    setParAccion(clave);
    const r = await comparacion.ejecutar(base, parametros);
    if (r) setGuardado({ clave, r });
  }

  if (!parCompleto) {
    return (
      <p className="text-sm text-tinta-suave" data-testid="comparacion-beta-sin-par">
        Primero elige un par en «1. Universo y datos…» para comparar β fijo y recalibrado.
      </p>
    );
  }

  return (
    <div className="space-y-4" data-testid="comparacion-beta">
      <Tarjeta titulo="Qué compara">
        <div className="space-y-3 text-sm">
          <p>{AYUDAS_COMPARACION_BETA.intuicion}</p>
          <Formula
            tex={AYUDAS_COMPARACION_BETA.formulaRebalanceo}
            bloque
            etiqueta={AYUDAS_COMPARACION_BETA.etiquetaFormulaRebalanceo}
          />
          <p>{AYUDAS_COMPARACION_BETA.ejemploRebalanceo}</p>
          <p>{AYUDAS_COMPARACION_BETA.soloValidacion}</p>
        </div>
      </Tarjeta>

      <Aviso tono="advertencia" titulo="β recalibrado: lo que hay que saber">
        <div className="space-y-2" data-testid="beta-textos-obligatorios">
          <p>{textoNoEsUnUnicoOU(parametros.every)}</p>
          <p>{textoPotenciaTramos(parametros.window)}</p>
        </div>
      </Aviso>

      {registro && (
        <div data-testid="aviso-seleccion-beta">
          <Aviso tono="advertencia" titulo="Par elegido en un ranking">
            <p>
              {textoSeleccionRanking(registro.n_pairs)} Puesto {formatEntero(registro.rank)} de{' '}
              {formatEntero(registro.n_pairs)}. Esta comparación vuelve a usar la misma validación,
              así que la diferencia entre los dos modos también es optimista.
            </p>
          </Aviso>
        </div>
      )}

      {zMovil && (
        <div data-testid="comparacion-beta-z-movil">
          <Aviso tono="advertencia" titulo="No disponible con el z móvil">
            <p>{AYUDAS_COMPARACION_BETA.zMovil}</p>
            <button
              type="button"
              className="mt-1 text-acento underline hover:no-underline"
              onClick={() => irAPestana('estrategia')}
            >
              Ir a 5. Estrategia
            </button>
          </Aviso>
        </div>
      )}

      <Tarjeta titulo="Comparar en validación">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold">Par: {etiquetaPar}</span>
            {sintetico && <EtiquetaSintetico tamano="sm" />}
          </div>
          <p className="text-sm" data-testid="parametros-comparacion-beta">
            Recalibración: ventana de {formatEntero(parametros.window)} observaciones, cada{' '}
            {formatEntero(parametros.every)}
            {recal
              ? ' (de «5. Estrategia»)'
              : ' (valores por defecto: la recalibración está desactivada en «5. Estrategia»)'}
            . {AYUDAS_COMPARACION_BETA.parametros}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Boton
              variante="primario"
              onClick={() => void comparar()}
              cargando={comparacion.cargando}
              disabled={zMovil}
              data-testid="comparar-beta"
            >
              {resultado ? 'Volver a comparar' : 'Comparar β fijo y recalibrado (validación)'}
            </Boton>
            <span className="text-xs text-tinta-suave">
              Dos backtests de la validación; nunca el periodo de prueba.
            </span>
          </div>
          {comparacion.cargando && (
            <Cargando texto="Ejecutando los dos backtests de la validación (β fijo y recalibrado)…" />
          )}
          <MensajeError
            error={errorVigente}
            titulo="No se pudo comparar β fijo y recalibrado"
            onReintentar={() => void comparar()}
            onCerrar={comparacion.limpiarError}
          />
          <ErrorReservado error={errorVigente} onAbrirEstudio={onAbrirEstudio} />
        </div>
      </Tarjeta>

      {resultado && <ResultadoComparacion r={resultado} moneda={moneda} refTitulo={refResultado} />}
    </div>
  );
}

function ResultadoComparacion({
  r,
  moneda,
  refTitulo,
}: {
  r: ResultadoComparacionBeta;
  moneda: string | null;
  refTitulo: RefObject<HTMLHeadingElement | null>;
}) {
  const segFijo = validacionDe(r.fijo);
  const segRecal = validacionDe(r.recalibrado);
  const sintetico =
    r.fijo.synthetic === true ||
    r.recalibrado.synthetic === true ||
    r.fijo.data_origin === 'SINTETICO';
  const rebalanceo = segRecal?.rebalancing ?? null;
  const notas = Array.from(new Set([...(r.fijo.notes ?? []), ...(r.recalibrado.notes ?? [])]));
  const notaSeleccion = notas.filter((n) => n.startsWith(PREFIJO_NOTA_SELECCION));
  const otrasNotas = notas.filter((n) => !n.startsWith(PREFIJO_NOTA_SELECCION));
  const avisosFijo = new Set(segFijo?.warnings ?? []);
  const avisosRecal = (segRecal?.warnings ?? []).filter(
    (w) => !avisosFijo.has(w) && !w.startsWith(PREFIJO_NOTA_SELECCION),
  );
  const bloqueos = [r.fijo, r.recalibrado]
    .map((b) => b.blocked_reason)
    .filter((x): x is string => !!x);

  if (!segFijo || !segRecal) {
    return (
      <div className="space-y-3" data-testid="resultado-comparacion-beta">
        <h4 ref={refTitulo} tabIndex={-1} className="text-base font-bold">
          Comparación de β fijo y recalibrado
        </h4>
        <Aviso tono="advertencia" titulo="No hay validación que comparar">
          {bloqueos.length > 0 ? (
            <ul className="list-disc space-y-1 pl-5">
              {Array.from(new Set(bloqueos)).map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          ) : (
            <p>
              Uno de los dos backtests no tiene segmento de validación (o falló):{' '}
              {segFijo?.error ?? segRecal?.error ?? 'sin detalles'}.
            </p>
          )}
        </Aviso>
        <ListaAvisos avisos={otrasNotas} tono="info" titulo="Notas" />
      </div>
    );
  }

  const mFijo = segFijo.metrics ?? null;
  const mRecal = segRecal.metrics ?? null;
  const capitalInicial = mFijo?.initial_capital ?? mRecal?.initial_capital ?? 0;
  const filas = filasComparacion(mFijo, mRecal, rebalanceo, moneda);
  const figBeta = figuraBetaTramos(segRecal, segFijo.beta);
  const figCapital = figuraCapitalComparada(segFijo, segRecal, capitalInicial);
  const pocas =
    (mFijo && mFijo.n_trades < MIN_OPERACIONES) || (mRecal && mRecal.n_trades < MIN_OPERACIONES);

  return (
    <div className="space-y-4" data-testid="resultado-comparacion-beta">
      <div className="space-y-1">
        <h4
          ref={refTitulo}
          tabIndex={-1}
          className="flex flex-wrap items-center gap-2 text-base font-bold"
        >
          Validación con β fijo y con β recalibrado: {r.fijo.symbol_a} / {r.fijo.symbol_b}
          {sintetico && <EtiquetaSintetico tamano="sm" />}
        </h4>
        <p className="text-sm text-tinta-suave">
          {formatRangoFechas(segFijo.start, segFijo.end)} · recalibración con ventana de{' '}
          {formatEntero(r.parametros.window)} observaciones, cada {formatEntero(r.parametros.every)}{' '}
          · β fijo de formación = {coef(segFijo.beta)}.
        </p>
      </div>

      {notaSeleccion.length > 0 && (
        <div data-testid="aviso-seleccion-resultado-beta">
          <ListaAvisos
            avisos={notaSeleccion}
            tono="advertencia"
            titulo="Selección por el ranking"
          />
        </div>
      )}
      {pocas && (
        <Aviso tono="advertencia" titulo="Muestra insuficiente">
          <span data-testid="comparacion-beta-muestra-insuficiente">
            Menos de {formatEntero(MIN_OPERACIONES)} operaciones cerradas en al menos uno de los dos
            modos: la diferencia describe esta validación, pero no permite distinguir un efecto de β
            del azar.
          </span>
        </Aviso>
      )}

      <div data-testid="tabla-comparacion-beta">
        <TablaDatos
          titulo="Validación con β fijo y con β recalibrado, lado a lado"
          filas={filas}
          claveFila={(f) => f.clave}
          densa
          columnas={[
            {
              clave: 'metrica',
              titulo: 'Métrica',
              className: 'min-w-[12rem]',
              valor: (f) => f.metrica,
            },
            {
              clave: 'fijo',
              titulo: 'β fijo de formación',
              numerica: true,
              valor: (f) => <span data-testid={`beta-fijo-${f.clave}`}>{f.fijo}</span>,
            },
            {
              clave: 'recalibrado',
              titulo: 'β recalibrado',
              numerica: true,
              valor: (f) => (
                <span data-testid={`beta-recalibrado-${f.clave}`}>{f.recalibrado}</span>
              ),
            },
            {
              clave: 'diferencia',
              titulo: 'Diferencia (recalibrado − fijo)',
              numerica: true,
              valor: (f) => <span data-testid={`beta-diferencia-${f.clave}`}>{f.diferencia}</span>,
            },
          ]}
        />
      </div>
      <p className="text-sm" data-testid="lectura-comparacion-beta">
        {AYUDAS_COMPARACION_BETA.lectura}
      </p>

      <Rebalanceos
        rebalanceo={rebalanceo}
        moneda={moneda}
        costesTotales={mRecal?.total_costs}
        ventana={r.parametros.window}
      />

      <div className="grid gap-4 xl:grid-cols-2">
        <Grafico
          titulo="β por tramo frente al β fijo"
          descripcion={AYUDAS_COMPARACION_BETA.graficoBeta}
          datos={figBeta.datos}
          layout={figBeta.layout}
          tituloY="β"
          sintetico={sintetico}
          alto={300}
        />
        <Grafico
          titulo="Capital neto en validación: β fijo y recalibrado"
          descripcion={AYUDAS_COMPARACION_BETA.graficoCapital}
          datos={figCapital.datos}
          layout={figCapital.layout}
          tituloY={moneda ? `Capital (${moneda})` : 'Capital'}
          sintetico={sintetico}
          alto={300}
        />
      </div>

      <ListaAvisos avisos={avisosRecal} tono="info" titulo="Avisos del backtest recalibrado" />
      <ListaAvisos avisos={otrasNotas} tono="info" titulo="Notas" />
    </div>
  );
}

/** Rebalanceos y su coste, separados del resto de costes, y la tabla de tramos. */
function Rebalanceos({
  rebalanceo,
  moneda,
  costesTotales,
  ventana,
}: {
  rebalanceo: RebalanceSummary | null;
  moneda: string | null;
  costesTotales: number | null | undefined;
  /** Observaciones de cada tramo (la potencia del ADF depende de ellas). */
  ventana: number;
}) {
  if (!rebalanceo) {
    return (
      <Aviso tono="info">
        El backtest recalibrado no trae el desglose de rebalanceos (sin recalibración aplicada).
      </Aviso>
    );
  }
  const dinero = (x: number | null | undefined) => formatMoneda(x, moneda);
  const tramos = resumenTramos(rebalanceo.segments);
  const conRebalanceo = rebalanceo.by_trade.filter((t) => t.n_rebalances > 0);
  const peso =
    typeof costesTotales === 'number' && costesTotales > 0
      ? rebalanceo.rebalance_costs / costesTotales
      : null;
  return (
    <Tarjeta titulo="Rebalanceos de β y tramos">
      <div className="space-y-3" data-testid="rebalanceos-beta">
        <p className="text-sm">{AYUDAS_COMPARACION_BETA.rebalanceos}</p>
        <ListaDatos>
          <Dato
            etiqueta="Rebalanceos"
            valor={
              <span data-testid="rebalanceos-numero">{formatEntero(rebalanceo.n_rebalances)}</span>
            }
          />
          <Dato etiqueta="Comisión" valor={dinero(rebalanceo.rebalance_commission)} />
          <Dato etiqueta="Slippage" valor={dinero(rebalanceo.rebalance_slippage)} />
          <Dato
            etiqueta="Coste de los rebalanceos"
            valor={
              <span data-testid="rebalanceos-coste">{dinero(rebalanceo.rebalance_costs)}</span>
            }
          />
          {peso !== null && (
            <Dato etiqueta="Parte de los costes totales" valor={formatPorcentaje(peso, 2)} />
          )}
        </ListaDatos>
        {conRebalanceo.length > 0 && (
          <TablaDatos
            titulo="Rebalanceos por operación"
            filas={conRebalanceo}
            claveFila={(t) => String(t.trade_id)}
            densa
            columnas={[
              {
                clave: 'op',
                titulo: 'Operación',
                numerica: true,
                valor: (t) => formatEntero(t.trade_id),
              },
              {
                clave: 'tramo',
                titulo: 'Tramo de entrada',
                numerica: true,
                valor: (t) => formatEntero(t.entry_tramo),
              },
              {
                clave: 'n',
                titulo: 'Rebalanceos',
                numerica: true,
                valor: (t) => formatEntero(t.n_rebalances),
              },
              {
                clave: 'comision',
                titulo: 'Comisión',
                numerica: true,
                valor: (t) => dinero(t.commission),
              },
              {
                clave: 'slippage',
                titulo: 'Slippage',
                numerica: true,
                valor: (t) => dinero(t.slippage),
              },
              { clave: 'coste', titulo: 'Coste', numerica: true, valor: (t) => dinero(t.costs) },
              {
                clave: 'max',
                titulo: 'Tiempo máximo',
                numerica: true,
                ayuda: 'Fijado al entrar con la vida media del tramo de entrada.',
                valor: (t) => `${formatEntero(t.max_holding_bars)} obs.`,
              },
            ]}
          />
        )}
        <p className="text-sm" data-testid="resumen-tramos">
          Tramos válidos: {formatEntero(tramos.validos)} de {formatEntero(tramos.total)};{' '}
          {tramos.total > 0 && tramos.conEstimacion === 0 ? (
            <>
              ningún tramo tuvo datos suficientes para estimar b̂ ni el ADF (motivo de cada uno en la
              tabla de tramos).
            </>
          ) : (
            <>
              tramos en los que el ADF rechaza (informativo, baja potencia con{' '}
              {formatEntero(ventana)} observaciones): {formatEntero(tramos.adfRechaza)} de{' '}
              {formatEntero(tramos.total)}.
            </>
          )}
        </p>
        <p className="text-xs text-tinta-suave">{AYUDAS_COMPARACION_BETA.tramos}</p>
        <TablaDatos
          titulo="Tramos de la recalibración (k = 0: estimado con el último día de la formación)"
          filas={rebalanceo.segments}
          claveFila={(s) => String(s.k)}
          maxFilas={12}
          densa
          columnas={[
            { clave: 'k', titulo: 'k', numerica: true, valor: (s) => formatEntero(s.k) },
            {
              clave: 'estimacion',
              titulo: 'Estimación',
              className: 'whitespace-nowrap',
              valor: (s) => formatRangoFechas(s.estimation_start, s.estimation_end),
            },
            {
              clave: 'desde',
              titulo: 'Se aplica desde',
              className: 'whitespace-nowrap',
              valor: (s) => s.applies_from ?? '—',
            },
            { clave: 'alpha', titulo: 'α', numerica: true, valor: (s) => coef(s.alpha) },
            { clave: 'beta', titulo: 'β', numerica: true, valor: (s) => coef(s.beta) },
            {
              clave: 'valido',
              titulo: 'Válido (0 < b̂ < 1)',
              valor: (s) =>
                s.valid
                  ? `Sí (b̂ = ${coef(s.b_hat)})`
                  : `No: ${s.reason ?? 'sin reversión estimable'}`,
            },
            {
              clave: 'adf',
              titulo: 'ADF (informativo)',
              numerica: true,
              valor: (s) =>
                s.adf_pvalue === null || s.adf_pvalue === undefined
                  ? '—'
                  : `${formatPValue(s.adf_pvalue)} (${s.adf_rejects ? 'rechaza' : 'no rechaza'})`,
            },
            {
              clave: 'sigma',
              titulo: 'σ_eq,k',
              numerica: true,
              valor: (s) => (s.valid ? coef(s.sigma_eq) : '—'),
            },
            {
              clave: 'vida',
              titulo: 'Vida media del tramo',
              numerica: true,
              valor: (s) =>
                !s.valid || s.half_life === null || s.half_life === undefined
                  ? '—'
                  : `${formatDias(s.half_life)}${s.half_life_out_of_range ? ' (fuera de rango)' : ''}`,
            },
          ]}
        />
      </div>
    </Tarjeta>
  );
}
