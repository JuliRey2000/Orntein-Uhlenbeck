/**
 * «Avance por ventanas (walk-forward)» (sección B de la fase 4; H13–H17, H30): un trabajo
 * en segundo plano (POST /api/walkforward, kind «avance_por_ventanas») con progreso y
 * cancelación, y su resultado en el estado local de la sección (G50).
 *
 * - E = 504, V = 126 y el paso de 126 son FIJOS: se muestran sin campos editables, con el
 *   motivo (editarlos sería otra forma de optimizar con la validación).
 * - Solo formación + validación; nunca la prueba (include_test = false siempre).
 * - Cada ventana vuelve a elegir la dirección: el resultado nombra el dependiente y el
 *   independiente de cada una. Una ventana sin operar dice por qué y no muestra vida media.
 * - No disponible con β recalibrado (RECALIBRACION_NO_DISPONIBLE_EN_AVANCE): se explica.
 * - La exportación (POST /api/walkforward/export) recalcula el avance de forma síncrona.
 */
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';

import {
  api,
  aApiError,
  ETIQUETAS_ESTADO_TRABAJO,
  guardarDescarga,
  resultadoAvance,
  useTrabajo,
  type AggregateMetrics,
  type ApiError,
  type Event,
  type RunConfigIn,
  type WalkForwardResult,
  type WalkForwardTradeOut,
} from '@/api';
import {
  Aviso,
  BarraProgreso,
  Boton,
  Cargando,
  Casilla,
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
import { ETIQUETAS_LADO, ETIQUETAS_MOTIVO_SALIDA, tituloCausa } from '@/lib/estados';
import {
  formatDecimal,
  formatEntero,
  formatFecha,
  formatMoneda,
  formatNumber,
  formatPorcentaje,
  formatRangoFechas,
} from '@/lib/format';
import { irAPestana } from '@/lib/pestanas';
import { useAccion } from '@/lib/useAccion';
import {
  selectEsSintetico,
  selectEtiquetaPar,
  selectMoneda,
  selectParCompleto,
  useConfigEfectiva,
  useLab,
} from '@/store';

import { claveParCompleta } from './fase4';
import {
  descripcionPnlTramos,
  figuraCapitalAvance,
  figuraDrawdownAvance,
  figuraPnlTramos,
  textoRotulosTramo,
} from './graficosVentanas';
import { TablaVentanas } from './TablaVentanas';
import {
  AYUDAS_AVANCE,
  contarVentanas,
  EXPLICACION_ERRORES_AVANCE,
  MINIMO_AVANCE,
  NOTA_RANGO_AVANCE,
  NOTA_RANGO_AVANCE_SIN_PRUEBA,
  NOTA_SELECCION_AVANCE,
  OBS_ESTIMACION,
  OBS_EVALUACION,
  PASO_AVANCE,
  PREFIJO_NOTA_SELECCION,
  textoPotenciaAvance,
  textoSeleccionRanking,
} from './textos';
import { etiquetaEvento, MIN_OPERACIONES } from './utilidades';

const z = (x: number) => formatNumber(x, { decimales: 2, minDecimales: 0 });

export function AvanceVentanas({ onAbrirEstudio }: { onAbrirEstudio?: (id: string) => void }) {
  const parCompleto = useLab(selectParCompleto);
  const etiquetaPar = useLab(selectEtiquetaPar);
  const sintetico = useLab(selectEsSintetico);
  const moneda = useLab(selectMoneda);
  const clavePar = useLab((s) => claveParCompleta(s.par));
  const registro = useLab((s) => s.registroSeleccion);
  const split = useLab((s) => s.analisis?.analysis.split ?? null);
  const runConfigActual = useLab((s) => s.runConfigActual);
  const { analysis, strategy } = useConfigEfectiva();
  const avance = useTrabajo();
  const { reiniciar } = avance;

  const [configCalculada, setConfigCalculada] = useState<RunConfigIn | null>(null);
  /** Par con el que se lanzó el último avance: el resultado solo vale para ese par (G50). */
  const [parCalculado, setParCalculado] = useState<string | null>(null);
  const [excelEs, setExcelEs] = useState(false);
  const [descargado, setDescargado] = useState<string | null>(null);
  const exportacion = useAccion(async (signal, config: RunConfigIn, excel: boolean) => {
    const d = await api.exportarAvance(config, excel, { signal });
    guardarDescarga(d);
    return d.nombre;
  });

  const refResultado = useRef<HTMLHeadingElement>(null);
  const refCancelado = useRef<HTMLParagraphElement>(null);

  // Foco (F.5): al resumen al terminar y al mensaje al cancelar.
  useEffect(() => {
    if (avance.fase === 'completado') refResultado.current?.focus();
    if (avance.fase === 'cancelado') refCancelado.current?.focus();
  }, [avance.fase]);

  const vigente = parCalculado === clavePar;
  const resultado = vigente && avance.trabajo ? resultadoAvance(avance.trabajo) : null;
  const deOtroPar = !vigente && avance.fase === 'completado';
  const conRecalibracion = strategy.beta_recalibration != null;
  const analisisIncompatible =
    analysis.min_train_obs > OBS_ESTIMACION || analysis.stability_window > OBS_ESTIMACION;
  const bloqueado = conRecalibracion || analisisIncompatible;
  const nRango = split ? split.n_train + split.n_validation : null;
  const prevision = nRango !== null ? contarVentanas(nRango) : null;

  function lanzar() {
    setDescargado(null);
    setParCalculado(clavePar);
    exportacion.limpiarError();
    void avance.iniciar(async (signal) => {
      const config = runConfigActual();
      setConfigCalculada(config);
      return api.avanceVentanas(config, { signal });
    });
  }

  async function exportar() {
    if (!configCalculada) return;
    setDescargado(null);
    const nombre = await exportacion.ejecutar(configCalculada, excelEs);
    if (nombre) setDescargado(nombre);
  }

  if (!parCompleto) {
    return (
      <p className="text-sm text-tinta-suave" data-testid="avance-sin-par">
        Primero elige un par en «1. Universo y datos…»: el avance por ventanas (walk-forward)
        re-estima el par en ventanas sucesivas de su formación y su validación.
      </p>
    );
  }

  return (
    <div className="space-y-4" data-testid="avance-ventanas">
      <Tarjeta titulo="Qué hace el avance">
        <div className="space-y-3 text-sm">
          <p>{AYUDAS_AVANCE.intuicion}</p>
          <Formula
            tex={AYUDAS_AVANCE.formulaVentanas}
            bloque
            etiqueta={AYUDAS_AVANCE.etiquetaFormulaVentanas}
          />
          <Formula
            tex={AYUDAS_AVANCE.formulaVentanaK}
            bloque
            etiqueta={AYUDAS_AVANCE.etiquetaFormulaVentanaK}
          />
          <p data-testid="avance-ejemplo">{AYUDAS_AVANCE.ejemploVentanas}</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>{AYUDAS_AVANCE.estimacion}</li>
            <li>{AYUDAS_AVANCE.evaluacion}</li>
            <li>{AYUDAS_AVANCE.sinOperar}</li>
            <li>{AYUDAS_AVANCE.finDeVentana}</li>
            <li>{AYUDAS_AVANCE.capital}</li>
            <li>{AYUDAS_AVANCE.sinUsar}</li>
          </ul>
          <Formula
            tex={AYUDAS_AVANCE.formulaAgregado}
            bloque
            etiqueta={AYUDAS_AVANCE.etiquetaFormulaAgregado}
          />
          <p>{AYUDAS_AVANCE.ejemploAgregado}</p>
          <p className="font-medium">{AYUDAS_AVANCE.noEsLaPrueba}</p>
        </div>
      </Tarjeta>

      <Tarjeta titulo="Tamaños de las ventanas (fijos)">
        <div className="space-y-3" data-testid="avance-tamanos-fijos">
          <ListaDatos>
            <Dato
              etiqueta="Ventana de estimación (E)"
              valor={formatEntero(OBS_ESTIMACION)}
              unidad="observaciones"
              ayuda={AYUDAS_AVANCE.estimacion}
            />
            <Dato
              etiqueta="Tramo de evaluación (V)"
              valor={formatEntero(OBS_EVALUACION)}
              unidad="observaciones"
              ayuda={AYUDAS_AVANCE.evaluacion}
            />
            <Dato
              etiqueta="Paso entre ventanas"
              valor={formatEntero(PASO_AVANCE)}
              unidad="observaciones"
            />
            <Dato
              etiqueta="Mínimo de formación + validación"
              valor={formatEntero(MINIMO_AVANCE)}
              unidad="observaciones"
            />
          </ListaDatos>
          <p className="text-sm" data-testid="avance-por-que-fijos">
            {AYUDAS_AVANCE.fijos}
          </p>
          {nRango !== null && (
            <p className="text-sm" data-testid="avance-prevision">
              {prevision
                ? `Con la división del último análisis de este par: n = ${formatEntero(nRango)} observaciones de formación + validación → ${formatEntero(prevision.ventanas)} ${prevision.ventanas === 1 ? 'ventana' : 'ventanas'}; ${prevision.sinUsar === 0 ? 'no sobra ninguna observación' : `las ${formatEntero(prevision.sinUsar)} más antiguas no se usan`}.`
                : `Con la división del último análisis de este par hay ${formatEntero(nRango)} observaciones de formación + validación, menos de las ${formatEntero(MINIMO_AVANCE)} necesarias: el avance terminaría con el error VENTANAS_INSUFICIENTES.`}
            </p>
          )}
        </div>
      </Tarjeta>

      <Aviso tono="advertencia" titulo="Antes de interpretar el avance">
        <ul className="list-disc space-y-1 pl-5" data-testid="avance-notas-obligatorias">
          <li>{split?.n_test === 0 ? NOTA_RANGO_AVANCE_SIN_PRUEBA : NOTA_RANGO_AVANCE}</li>
          <li data-testid="avance-potencia">{textoPotenciaAvance(split?.n_train ?? null)}</li>
          <li>{NOTA_SELECCION_AVANCE}</li>
        </ul>
      </Aviso>

      {registro && (
        <div data-testid="aviso-seleccion-avance">
          <Aviso tono="advertencia" titulo="Par elegido en un ranking">
            <p>
              {textoSeleccionRanking(registro.n_pairs)} Puesto {formatEntero(registro.rank)} de{' '}
              {formatEntero(registro.n_pairs)}. El avance recorre esos mismos datos (formación y
              validación): tampoco es una medida independiente.
            </p>
          </Aviso>
        </div>
      )}

      {conRecalibracion && (
        <div data-testid="avance-no-disponible-recalibracion">
          <Aviso tono="advertencia" titulo="No disponible con β recalibrado">
            <p>{AYUDAS_AVANCE.recalibracion}</p>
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
      {analisisIncompatible && (
        <div data-testid="avance-analisis-incompatible">
          <Aviso tono="advertencia" titulo="Parámetros del análisis incompatibles con E = 504">
            <p>
              Mínimo de formación: {formatEntero(analysis.min_train_obs)}; ventana de estabilidad:{' '}
              {formatEntero(analysis.stability_window)}. {AYUDAS_AVANCE.analisisIncompatible}
            </p>
          </Aviso>
        </div>
      )}

      <Tarjeta titulo="Calcular el avance">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold">Par: {etiquetaPar}</span>
            {sintetico && <EtiquetaSintetico tamano="sm" />}
          </div>
          <p className="text-sm" data-testid="avance-parametros">
            Estrategia de «5. Estrategia»: entrada ±{z(strategy.entry_z)}, salida ±
            {z(strategy.exit_z)}, stop ±{z(strategy.stop_z)}, z{' '}
            {strategy.zscore_mode === 'movil' ? 'móvil' : 'fijo'}; α y β se re-estiman en cada
            ventana y quedan fijos dentro de su tramo; capital por tramo{' '}
            {formatMoneda(strategy.initial_capital, moneda)}.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Boton
              variante="primario"
              onClick={lanzar}
              disabled={bloqueado || avance.enCurso}
              data-testid="lanzar-avance"
            >
              {resultado ? 'Volver a calcular el avance' : 'Calcular el avance por ventanas'}
            </Boton>
            {avance.enCurso && (
              <Boton variante="peligro" onClick={avance.cancelar} data-testid="cancelar-avance">
                Cancelar el avance
              </Boton>
            )}
            <span className="text-xs text-tinta-suave">Nunca incluye el periodo de prueba.</span>
          </div>
          {avance.enCurso && (
            <div aria-live="polite" data-testid="progreso-avance">
              <BarraProgreso
                valor={avance.progreso}
                texto={
                  avance.trabajo?.message ||
                  ETIQUETAS_ESTADO_TRABAJO[avance.trabajo?.status ?? 'pendiente']
                }
              />
            </div>
          )}
          {deOtroPar && (
            <p role="status" className="text-sm" data-testid="avance-de-otro-par">
              El par cambió después de calcular el avance: el resultado anterior era de otro par y
              no se muestra. Vuelve a calcularlo.
            </p>
          )}
          {avance.fase === 'cancelado' && vigente && (
            <p
              ref={refCancelado}
              tabIndex={-1}
              role="status"
              className="text-sm font-semibold"
              data-testid="avance-cancelado"
            >
              Avance cancelado: no se muestra ningún resultado parcial.
            </p>
          )}
          {avance.fase === 'error' && vigente && (
            <ErrorAvance
              error={avance.error}
              onAbrirEstudio={onAbrirEstudio}
              onCerrar={reiniciar}
            />
          )}
        </div>
      </Tarjeta>

      {resultado && (
        <ResultadoAvance r={resultado} moneda={moneda} refTitulo={refResultado}>
          <div className="space-y-2 rounded-lg border border-borde bg-superficie p-3">
            <h5 className="text-sm font-bold">Exportar</h5>
            <p className="text-sm text-tinta-suave">{AYUDAS_AVANCE.exportar}</p>
            <Casilla
              etiqueta="CSV para Excel en español (separador «;» y coma decimal)"
              marcada={excelEs}
              onCambio={setExcelEs}
            />
            <Boton
              onClick={() => void exportar()}
              cargando={exportacion.cargando}
              disabled={!configCalculada}
              data-testid="exportar-avance"
            >
              Descargar el avance (ZIP)
            </Boton>
            {exportacion.cargando && (
              <Cargando texto="Recalculando el avance en el servidor para generar el ZIP…" />
            )}
            <MensajeError
              error={exportacion.error}
              titulo="No se pudo exportar el avance"
              onCerrar={exportacion.limpiarError}
            />
            {descargado && (
              <p role="status" className="text-sm" data-testid="descarga-avance">
                Descargado: {descargado}
              </p>
            )}
          </div>
        </ResultadoAvance>
      )}
    </div>
  );
}

/** Error del avance: mensaje de la API, qué significa y, si procede, el estudio implicado. */
function ErrorAvance({
  error,
  onAbrirEstudio,
  onCerrar,
}: {
  error: ApiError | null;
  onAbrirEstudio?: (id: string) => void;
  onCerrar: () => void;
}) {
  if (!error) return null;
  const e = aApiError(error);
  const explicacion = EXPLICACION_ERRORES_AVANCE[e.code];
  return (
    <div className="space-y-2" data-testid="error-avance">
      <MensajeError
        error={e}
        titulo={`No se pudo calcular el avance: ${tituloCausa(e.code)}`}
        onCerrar={onCerrar}
      />
      {explicacion && (
        <p className="text-sm" data-testid="explicacion-error-avance">
          {explicacion}
        </p>
      )}
      <ErrorReservado error={e} onAbrirEstudio={onAbrirEstudio} sujeto="Este avance por ventanas" />
    </div>
  );
}

function ResultadoAvance({
  r,
  moneda,
  refTitulo,
  children,
}: {
  r: WalkForwardResult;
  moneda: string | null;
  refTitulo: RefObject<HTMLHeadingElement | null>;
  children?: ReactNode;
}) {
  const ag = r.aggregate;
  const notas = r.notes ?? [];
  const notaSeleccion = notas.filter((n) => n.startsWith(PREFIJO_NOTA_SELECCION));
  const otrasNotas = notas.filter((n) => !n.startsWith(PREFIJO_NOTA_SELECCION));
  const sintetico = r.synthetic === true || r.data_origin === 'SINTETICO';
  const unidad = r.time_unit || undefined;
  const capital = figuraCapitalAvance(r);
  const dd = figuraDrawdownAvance(r);
  const pnl = figuraPnlTramos(r.windows);
  const rotulos = textoRotulosTramo(r.windows.length);
  const s = r.config.strategy;

  return (
    <div className="space-y-4" data-testid="resultado-avance">
      <div className="space-y-1">
        <h4
          ref={refTitulo}
          tabIndex={-1}
          className="flex flex-wrap items-center gap-2 text-base font-bold"
        >
          Resultado del avance: {r.symbol_a} / {r.symbol_b}
          {sintetico && <EtiquetaSintetico tamano="sm" />}
        </h4>
        <p className="text-sm" data-testid="resumen-avance">
          {formatEntero(r.windows.length)} {r.windows.length === 1 ? 'ventana' : 'ventanas'} ·{' '}
          {formatEntero(ag.n_windows_traded)} {ag.n_windows_traded === 1 ? 'operó' : 'operaron'} ·{' '}
          {formatEntero(ag.n_windows_not_traded)} sin operar · rango{' '}
          {formatRangoFechas(r.range.start, r.range.end)} ({formatEntero(r.range.n_obs)} obs. de
          formación + validación)
          {r.range.n_unused_start > 0
            ? ` · ${formatEntero(r.range.n_unused_start)} obs. sin usar (${formatRangoFechas(r.range.unused_start, r.range.unused_end)})`
            : ''}
          .
        </p>
        <p className="text-xs text-tinta-suave">
          E = {formatEntero(r.estimation_obs ?? OBS_ESTIMACION)}, V ={' '}
          {formatEntero(r.evaluation_obs ?? OBS_EVALUACION)}, paso{' '}
          {formatEntero(r.step ?? PASO_AVANCE)} · umbrales del cálculo: entrada ±
          {z(s?.entry_z ?? 2)}, salida ±{z(s?.exit_z ?? 0.5)}, stop ±{z(s?.stop_z ?? 3.5)} · capital
          por tramo {formatMoneda(r.initial_capital, moneda)}.
        </p>
      </div>

      {r.note && <Aviso tono="info">{r.note}</Aviso>}
      {notaSeleccion.length > 0 && (
        <div data-testid="aviso-seleccion-resultado-avance">
          <ListaAvisos
            avisos={notaSeleccion}
            tono="advertencia"
            titulo="Selección por el ranking"
          />
        </div>
      )}
      <ListaAvisos avisos={otrasNotas} tono="info" titulo="Notas del avance" />
      {r.execution_convention && (
        <p className="text-xs text-tinta-suave">{r.execution_convention}</p>
      )}

      <MetricasAgregado
        m={ag.metrics}
        ayuda={ag.metric_help ?? r.metric_help ?? {}}
        moneda={moneda}
      />

      <Tarjeta titulo="Ventanas">
        <TablaVentanas ventanas={r.windows} moneda={moneda} unidadTiempo={unidad} />
      </Tarjeta>

      <div className="grid gap-4 xl:grid-cols-2">
        <Grafico
          titulo="Curva de capital agregada"
          descripcion={`Capital inicial más el PnL neto acumulado de los tramos de evaluación, sin reinvertir. Las sombras alternas marcan los tramos T1…Tk; la línea punteada es el capital inicial.${rotulos ? ` ${rotulos}` : ''}`}
          datos={capital.datos}
          layout={capital.layout}
          tituloY={moneda ? `Capital (${moneda})` : 'Capital'}
          sintetico={sintetico}
          alto={320}
        />
        <Grafico
          titulo="Drawdown del agregado"
          descripcion={`Caída de la curva agregada desde su máximo previo, en % del capital inicial (la curva es aditiva). Tramos T1…Tk sombreados.${rotulos ? ` ${rotulos}` : ''}`}
          datos={dd.datos}
          layout={dd.layout}
          tituloY="Drawdown (% de C₀)"
          sintetico={sintetico}
          alto={320}
        />
        <Grafico
          titulo="PnL neto por tramo de evaluación"
          descripcion={descripcionPnlTramos(r.windows.length)}
          datos={pnl.datos}
          layout={pnl.layout}
          ejeFechas={false}
          tituloX="Tramo de evaluación"
          tituloY={moneda ? `PnL neto (${moneda})` : 'PnL neto'}
          sintetico={sintetico}
          alto={300}
          vacio="No hay tramos."
        />
      </div>

      <Tarjeta titulo="Operaciones de todos los tramos">
        <TablaOperacionesAvance trades={ag.trades ?? []} moneda={moneda} />
      </Tarjeta>
      <Tarjeta titulo="Eventos del motor">
        <TablaEventosAvance eventos={ag.events ?? []} />
      </Tarjeta>

      {children}
    </div>
  );
}

/** Métricas del agregado (H30): rendimientos sobre el capital inicial fijo, sin capitalizar. */
function MetricasAgregado({
  m,
  ayuda,
  moneda,
}: {
  m: AggregateMetrics;
  ayuda: Record<string, string>;
  moneda: string | null;
}) {
  const a = (clave: string): string | undefined => ayuda[clave];
  const dinero = (x: number | null | undefined, signo = false) =>
    formatMoneda(x, moneda, { signo });
  const otros = (m.warnings ?? []).filter((w) => !w.toLowerCase().includes('muestra insuficiente'));
  return (
    <Tarjeta titulo="Agregado de los tramos">
      <div className="space-y-3" data-testid="metricas-agregado">
        {m.n_trades < MIN_OPERACIONES && (
          <Aviso tono="advertencia" titulo="Muestra insuficiente">
            <span data-testid="avance-muestra-insuficiente">
              {formatEntero(m.n_trades)}{' '}
              {m.n_trades === 1 ? 'operación cerrada' : 'operaciones cerradas'} en total (menos de{' '}
              {formatEntero(MIN_OPERACIONES)}): las métricas describen lo que pasó, pero no permiten
              distinguir habilidad de azar.
            </span>
          </Aviso>
        )}
        <ListaAvisos avisos={otros} tono="advertencia" titulo="Avisos sobre las métricas" />
        <ListaDatos>
          <Dato etiqueta="PnL neto" valor={dinero(m.net_pnl, true)} ayuda={a('net_pnl')} />
          <Dato etiqueta="PnL bruto" valor={dinero(m.gross_pnl, true)} ayuda={a('gross_pnl')} />
          <Dato etiqueta="Costes totales" valor={dinero(m.total_costs)} ayuda={a('total_costs')} />
          <Dato
            etiqueta="Capital final agregado"
            valor={dinero(m.final_equity)}
            ayuda={a('final_equity')}
          />
          <Dato
            etiqueta="Rendimiento total"
            valor={formatPorcentaje(m.total_return, 2, { signo: true })}
            ayuda={a('total_return')}
          />
          <Dato
            etiqueta="Rendimiento anualizado (aritmético)"
            valor={formatPorcentaje(m.annualized_return, 2, { signo: true })}
            ayuda={a('annualized_return')}
          />
          <Dato
            etiqueta="Volatilidad anualizada"
            valor={formatPorcentaje(m.volatility, 2)}
            ayuda={a('volatility')}
          />
          <Dato
            etiqueta="Sharpe"
            valor={<span data-testid="avance-sharpe">{formatDecimal(m.sharpe, 2)}</span>}
            ayuda={a('sharpe')}
          />
          <Dato
            etiqueta="Drawdown máximo"
            valor={`${dinero(m.max_drawdown_amount)} (${formatPorcentaje(m.max_drawdown_capital, 2)} de C₀)`}
            ayuda={a('max_drawdown_amount') ?? a('max_drawdown')}
          />
          <Dato
            etiqueta="Operaciones cerradas"
            valor={formatEntero(m.n_trades)}
            ayuda={a('n_trades')}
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
          <Dato
            etiqueta="Observaciones"
            valor={formatEntero(m.n_observations)}
            ayuda={a('n_observations')}
          />
        </ListaDatos>
        <p className="text-xs text-tinta-suave">Convención del Sharpe: {m.sharpe_convention}.</p>
      </div>
    </Tarjeta>
  );
}

function motivoSalida(t: WalkForwardTradeOut): string {
  if (t.open_at_end) return 'Abierta al final (no realizada)';
  return t.exit_reason ? ETIQUETAS_MOTIVO_SALIDA[t.exit_reason] : '—';
}

function TablaOperacionesAvance({
  trades,
  moneda,
}: {
  trades: readonly WalkForwardTradeOut[];
  moneda: string | null;
}) {
  return (
    <div className="space-y-2">
      <p className="text-xs text-tinta-suave">
        Señal = cierre de t; ejecución = cierre de t+1. q_y y q_x se refieren al dependiente y al
        independiente de SU ventana. N.º es el número global de la operación; bajo la ventana, «n.º»
        es su número dentro del tramo.
      </p>
      <TablaDatos
        titulo="Operaciones del avance por ventanas"
        ocultarTitulo
        filas={trades}
        claveFila={(t) => String(t.trade_id)}
        maxFilas={30}
        densa
        vacio="No hubo operaciones en ningún tramo."
        columnas={[
          { clave: 'id', titulo: 'N.º', numerica: true, valor: (t) => formatEntero(t.trade_id) },
          {
            // El número dentro del tramo va bajo la ventana (H59): como columna aparte, a 1280 px
            // la tabla no cabía y escondía el PnL neto.
            clave: 'ventana',
            titulo: 'Ventana',
            numerica: true,
            valor: (t) => (
              <span className="block">
                {formatEntero(t.ventana)}
                <span className="block whitespace-nowrap text-xs text-tinta-suave">
                  n.º {formatEntero(t.local_trade_id)}
                </span>
              </span>
            ),
          },
          {
            clave: 'dependiente',
            titulo: 'Dependiente (y)',
            ajustarTitulo: true,
            className: 'break-words',
            valor: (t) => t.dependiente ?? '—',
          },
          {
            clave: 'independiente',
            titulo: 'Independiente (x)',
            ajustarTitulo: true,
            className: 'break-words',
            valor: (t) => t.independiente ?? '—',
          },
          {
            clave: 'lado',
            titulo: 'Lado',
            className: 'min-w-[7rem]',
            valor: (t) => ETIQUETAS_LADO[t.side],
          },
          {
            // Entrada y salida en una celda (H59): con dos columnas, a 1280 px la tabla medía
            // 1.208 px en 860 y escondía el motivo de salida, los costes y el PnL neto.
            clave: 'fechas',
            titulo: 'Entrada y salida (ejecución)',
            ajustarTitulo: true,
            className: 'whitespace-nowrap',
            valor: (t) => (
              <span className="block">
                <span className="block">{formatFecha(t.entry_date)}</span>
                <span className="block text-tinta-suave">
                  {t.exit_date ? `→ ${formatFecha(t.exit_date)}` : '→ —'}
                </span>
              </span>
            ),
          },
          {
            clave: 'motivo',
            titulo: 'Motivo de salida',
            ajustarTitulo: true,
            className: 'min-w-[7rem]',
            valor: motivoSalida,
          },
          {
            clave: 'costes',
            titulo: 'Costes',
            numerica: true,
            valor: (t) => formatMoneda(t.total_costs, moneda),
          },
          {
            clave: 'neto',
            titulo: 'PnL neto',
            numerica: true,
            valor: (t) => formatMoneda(t.net_pnl, moneda, { signo: true }),
          },
        ]}
      />
    </div>
  );
}

function ventanaDeEvento(e: Event): string {
  const v = e.details?.['ventana'];
  return typeof v === 'number' ? formatEntero(v) : '—';
}

function TablaEventosAvance({ eventos }: { eventos: readonly Event[] }) {
  return (
    <TablaDatos
      titulo="Eventos del motor en el avance por ventanas"
      ocultarTitulo
      filas={eventos}
      claveFila={(e, i) => `${e.date}-${e.kind}-${i}`}
      maxFilas={20}
      densa
      vacio="Sin eventos en los tramos de evaluación."
      columnas={[
        { clave: 'fecha', titulo: 'Fecha', valor: (e) => formatFecha(e.date) },
        { clave: 'ventana', titulo: 'Ventana', numerica: true, valor: ventanaDeEvento },
        { clave: 'tipo', titulo: 'Tipo', valor: (e) => etiquetaEvento(e.kind) },
        { clave: 'mensaje', titulo: 'Explicación', valor: (e) => e.message },
      ]}
    />
  );
}
