/**
 * Sección «Ajuste de umbrales con la validación» de la pestaña 5 (sección D del diseño de la
 * fase 4; decisiones H6, H20, H28 y H33).
 *
 * - Pide al servidor la rejilla (`POST /api/backtest/thresholds`, sin la prueba): cada celda es
 *   una combinación de entrada, salida y stop simulada SOLO en la validación.
 * - Muestra el mapa (tablas accesibles), el aviso fijo de selección múltiple con las cifras de
 *   esta rejilla y, si el par se eligió en un ranking (`selection_record`), el aviso de esa
 *   selección junto al de K. Con la estrategia bloqueada, solo las causas (sin mapa).
 * - Nunca aplica nada sola: «Usar estos umbrales» abre una confirmación; al confirmar se copia
 *   la plantilla `tuning_record` con la celda (`aplicarRejilla`) y, si hay un estudio abierto
 *   del mismo par y se elige, se envía al estudio con `PUT /studies/{id}/config`. Si la prueba
 *   de ese estudio ya se ejecutó, el diálogo avisa de que cambiar los umbrales la contamina.
 * - «Restaurar los umbrales por defecto» devuelve los tres umbrales a sus valores por defecto,
 *   borra la procedencia y lo anuncia (región aria-live).
 *
 * `ProcedenciaUmbrales` (también en la tarjeta de los umbrales) dice en qué par se ajustaron
 * los umbrales actuales y si después se editaron a mano (H33).
 */
import { useId, useMemo, useState } from 'react';

import {
  aApiError,
  api,
  type RunConfigIn,
  type StudyOut,
  type ThresholdCell,
  type ThresholdGridCell,
  type ThresholdGridResult,
} from '@/api';
import {
  Aviso,
  BannerIlustrativo,
  Boton,
  CampoTexto,
  DialogoConfirmacion,
  Dato,
  EstadoVacio,
  ErrorReservado,
  EtiquetaSintetico,
  Formula,
  ListaAvisos,
  ListaDatos,
  MensajeError,
  TablaDatos,
  Tarjeta,
  type ColumnaTabla,
} from '@/components';
import { tituloCausa } from '@/lib/estados';
import {
  formatConteo,
  formatEntero,
  formatMoneda,
  formatNumber,
  formatPorcentaje,
  formatRangoFechas,
} from '@/lib/format';
import { useAccion } from '@/lib/useAccion';
import {
  clavePar,
  construirRunConfig,
  DEFECTOS_ESTRATEGIA,
  DEFECTOS_RECALIBRACION,
  DEFECTOS_REJILLA,
  labStore,
  mismosUmbrales,
  selectClavePar,
  selectMoneda,
  selectParCompleto,
  selectUmbralesDeOtroPar,
  selectUmbralesEditados,
  umbralesDe,
  useConfigEfectiva,
  useLab,
  useOperacion,
} from '@/store';

import { MapaRejilla } from './MapaRejilla';
import {
  avisoRecalibracionRejilla,
  claveConfigRejilla,
  empatesDelMayor,
  everyMinimoDelError,
  leerValores,
  separarAvisos,
  textoUmbrales,
  textoValores,
  validarRejilla,
  type ValoresRejillaEdicion,
} from './rejilla';
import { AYUDAS_REJILLA, ETIQUETA_INSUFICIENTE, ETIQUETA_MAYOR, TEXTOS_DIALOGO } from './textos';

const z = (x: number) => formatNumber(x, { decimales: 4, minDecimales: 0 });

const UMBRALES_DEFECTO: ThresholdCell = {
  entry_z: DEFECTOS_ESTRATEGIA.entry_z,
  exit_z: DEFECTOS_ESTRATEGIA.exit_z,
  stop_z: DEFECTOS_ESTRATEGIA.stop_z,
};

// ------------------------------------------------------------------ procedencia (H33)

/**
 * Procedencia de los umbrales actuales: el par en el que se ajustaron con la rejilla, K, la
 * celda aplicada y si después se editaron a mano o se cambió de par. `compacta` (tarjeta de los
 * umbrales) no muestra nada si los umbrales no salen de la rejilla.
 */
export function ProcedenciaUmbrales({ compacta = false }: { compacta?: boolean }) {
  const registro = useLab((s) => s.registroUmbrales);
  const editados = useLab(selectUmbralesEditados);
  const deOtroPar = useLab(selectUmbralesDeOtroPar);
  const parCompleto = useLab(selectParCompleto);
  const testId = compacta ? 'procedencia-umbrales-compacta' : 'procedencia-umbrales';

  if (!registro) {
    if (compacta) return null;
    return (
      <p data-testid={testId} className="text-sm text-tinta-suave">
        Los umbrales actuales no salen de la rejilla: no hay procedencia registrada, y la validación
        de este par no se usó para elegirlos.
      </p>
    );
  }
  return (
    <div data-testid={testId}>
      <Aviso tono="advertencia" titulo="Umbrales elegidos con la validación (rejilla)">
        <p>
          Se ajustaron con la validación de <strong>{registro.pair_label}</strong> (K ={' '}
          {formatEntero(registro.k_evaluated)} combinaciones): {textoUmbrales(registro.applied)}. Su
          validación es optimista; solo la prueba de un estudio es honesta.
        </p>
        {deOtroPar && parCompleto && (
          <p>
            No es el par actual: para este par la validación no se usó en el ajuste, pero los
            umbrales no son los de partida. Compáralos con los valores por defecto.
          </p>
        )}
        {editados && (
          <p data-testid="umbrales-editados-a-mano">
            <strong>Editados a mano</strong> después de aplicarlos: se eligieron viendo la rejilla,
            así que la procedencia se conserva.
          </p>
        )}
        {!compacta && (
          <p className="text-xs text-tinta-suave">
            Umbrales anteriores a la rejilla: {textoUmbrales(registro.previous)}.
          </p>
        )}
      </Aviso>
    </div>
  );
}

// ------------------------------------------------------------------------ intro

function Explicacion() {
  return (
    <Tarjeta titulo="Por qué la validación de unos umbrales elegidos es optimista">
      <p className="mb-3 text-sm">{AYUDAS_REJILLA.descripcion}</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-2 text-sm">
          <p>
            <strong>Intuición.</strong> {AYUDAS_REJILLA.intuicion}
          </p>
          <p>{AYUDAS_REJILLA.soloValidacion}</p>
        </div>
        <div className="min-w-0 space-y-2 text-sm">
          <p>
            <strong>Fórmula.</strong>
          </p>
          <Formula
            bloque
            tex={AYUDAS_REJILLA.formulaSe}
            etiqueta={AYUDAS_REJILLA.etiquetaFormula}
          />
          <Formula
            bloque
            tex={AYUDAS_REJILLA.formulaMax}
            etiqueta={AYUDAS_REJILLA.etiquetaFormula}
          />
          <p>
            <strong>Ejemplo numérico.</strong> {AYUDAS_REJILLA.ejemplo}
          </p>
        </div>
      </div>
    </Tarjeta>
  );
}

// --------------------------------------------------------------- editor de valores

interface TextosRejilla {
  entry: string;
  exit: string;
  stop: string;
}

const TEXTOS_DEFECTO: TextosRejilla = {
  entry: textoValores(DEFECTOS_REJILLA.entry_values),
  exit: textoValores(DEFECTOS_REJILLA.exit_values),
  stop: '',
};

/** Lee los tres campos: valores y errores por campo (más la validación de la API). */
function leerTextos(
  t: TextosRejilla,
  stopActual: number,
): {
  valores: ValoresRejillaEdicion | null;
  errores: Partial<Record<'entry' | 'exit' | 'stop' | 'general', string>>;
  kTotal: number;
  kCoherentes: number;
} {
  const errores: Partial<Record<'entry' | 'exit' | 'stop' | 'general', string>> = {};
  const e = leerValores(t.entry);
  const x = leerValores(t.exit);
  const s = t.stop.trim() === '' ? { valores: null } : leerValores(t.stop);
  if ('error' in e) errores.entry = e.error;
  if ('error' in x) errores.exit = x.error;
  if ('error' in s) errores.stop = s.error;
  if ('error' in e || 'error' in x || 'error' in s) {
    return { valores: null, errores, kTotal: 0, kCoherentes: 0 };
  }
  const valores: ValoresRejillaEdicion = {
    entry_values: e.valores,
    exit_values: x.valores,
    stop_values: s.valores,
  };
  const v = validarRejilla(valores, stopActual);
  const ok = Object.keys(v.errores).length === 0;
  return {
    valores: ok ? valores : null,
    errores: v.errores,
    kTotal: v.kTotal,
    kCoherentes: v.kCoherentes,
  };
}

// ----------------------------------------------------------------- tabla de celdas

function columnasCeldas(
  moneda: string | null,
  r: ThresholdGridResult,
): ColumnaTabla<ThresholdGridCell>[] {
  return [
    { clave: 'entry', titulo: 'Entrada', numerica: true, valor: (c) => `±${z(c.entry_z)}` },
    { clave: 'exit', titulo: 'Salida', numerica: true, valor: (c) => `±${z(c.exit_z)}` },
    { clave: 'stop', titulo: 'Stop', numerica: true, valor: (c) => `±${z(c.stop_z)}` },
    {
      clave: 'n',
      titulo: 'Operaciones',
      numerica: true,
      ayuda: r.metric_help?.n_trades,
      valor: (c) => (c.omitted_code ? '—' : formatEntero(c.n_trades ?? 0)),
    },
    {
      clave: 'sharpe',
      titulo: 'Sharpe de validación',
      numerica: true,
      ayuda: r.metric_help?.sharpe,
      valor: (c) => formatNumber(c.sharpe ?? null, 2),
    },
    {
      clave: 'pnl',
      titulo: 'PnL neto',
      numerica: true,
      ayuda: r.metric_help?.net_pnl,
      valor: (c) => formatMoneda(c.net_pnl ?? null, moneda, { signo: true }),
    },
    {
      clave: 'dd',
      titulo: 'Drawdown máximo',
      numerica: true,
      ayuda: r.metric_help?.max_drawdown,
      valor: (c) => formatPorcentaje(c.max_drawdown ?? null, 1),
    },
    {
      clave: 'nota',
      titulo: 'Nota',
      valor: (c) =>
        [
          c.omitted_code ? `omitida: ${c.omitted_reason ?? c.omitted_code}` : null,
          c.insufficient_sample ? ETIQUETA_INSUFICIENTE : null,
          c.index === r.highest_index ? ETIQUETA_MAYOR : null,
          c.is_current ? 'umbrales de la petición' : null,
        ]
          .filter(Boolean)
          .join(' · ') || '—',
    },
  ];
}

// ------------------------------------------------------------------ diálogo (D.3)

function DialogoUsar({
  resultado,
  celda,
  estudio,
  guardando,
  onConfirmar,
  onCancelar,
}: {
  resultado: ThresholdGridResult;
  celda: ThresholdGridCell;
  /** Estudio abierto del mismo par (o null). */
  estudio: StudyOut | null;
  guardando: boolean;
  onConfirmar: (alEstudio: boolean) => void;
  onCancelar: () => void;
}) {
  const registro = useLab((s) => s.registroUmbrales);
  const avisos = separarAvisos(resultado);
  const umbralesEstudio = estudio ? umbralesDe(estudio.study.config.strategy ?? {}) : null;
  const cambiaEstudio = umbralesEstudio !== null && !mismosUmbrales(celda, umbralesEstudio);
  const contamina = estudio !== null && estudio.test_viewed && cambiaEstudio;
  const [alEstudio, setAlEstudio] = useState(estudio !== null && !contamina);
  const idCasilla = useId();

  return (
    <DialogoConfirmacion
      titulo={TEXTOS_DIALOGO.titulo}
      textoConfirmar={TEXTOS_DIALOGO.confirmar}
      peligro={alEstudio && contamina}
      cargando={guardando}
      onConfirmar={() => onConfirmar(alEstudio && estudio !== null)}
      onCancelar={onCancelar}
      testId="dialogo-usar-umbrales"
    >
      <p>
        Celda elegida: <strong>{textoUmbrales(celda)}</strong>. Sharpe de validación{' '}
        {formatNumber(celda.sharpe ?? null, 2)} con {formatEntero(celda.n_trades ?? 0)} operaciones
        cerradas.
      </p>
      <div data-testid="dialogo-aviso-seleccion" className="space-y-2">
        <ListaAvisos avisos={avisos.seleccion} titulo="Selección múltiple" />
        {avisos.ranking && (
          <Aviso tono="advertencia" titulo="Selección por el ranking">
            <p>{avisos.ranking}</p>
          </Aviso>
        )}
      </div>
      {celda.insufficient_sample && <Aviso tono="advertencia">{TEXTOS_DIALOGO.insuficiente}</Aviso>}
      <p>{TEXTOS_DIALOGO.registro}</p>
      {registro && (
        <p>
          {TEXTOS_DIALOGO.sustituye}: la rejilla de {registro.pair_label} (K ={' '}
          {formatEntero(registro.k_evaluated)}, {textoUmbrales(registro.applied)}).
        </p>
      )}
      <p>{TEXTOS_DIALOGO.backtest}</p>
      {estudio && (
        <div className="space-y-2 rounded-md border border-borde p-3">
          <div className="flex items-start gap-2">
            <input
              id={idCasilla}
              type="checkbox"
              data-testid="aplicar-al-estudio"
              checked={alEstudio}
              onChange={(e) => setAlEstudio(e.target.checked)}
              className="mt-1 h-4 w-4 accent-acento"
            />
            <label htmlFor={idCasilla} className="text-sm">
              Aplicar también al estudio abierto «{estudio.study.name}» (PUT de su configuración con
              los umbrales y su procedencia).
            </label>
          </div>
          {contamina && (
            <div data-testid="aviso-contaminacion">
              <Aviso tono="error" titulo="La prueba de este estudio ya se ejecutó">
                <p>{TEXTOS_DIALOGO.contaminacion}</p>
                {!alEstudio && (
                  <p>
                    Sin marcar la casilla, el estudio conserva sus umbrales (
                    {textoUmbrales(umbralesEstudio)}) y solo cambia la estrategia del laboratorio.
                  </p>
                )}
              </Aviso>
            </div>
          )}
          {estudio.test_viewed && !cambiaEstudio && <p>{TEXTOS_DIALOGO.soloProcedencia}</p>}
          {estudio.contaminated && <p>{TEXTOS_DIALOGO.yaContaminado}</p>}
        </div>
      )}
    </DialogoConfirmacion>
  );
}

// ----------------------------------------------------------------------- resultado

function CabeceraResultado({ r }: { r: ThresholdGridResult }) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold">
          {r.symbol_a}/{r.symbol_b}
        </span>
        {r.synthetic && <EtiquetaSintetico />}
        <span className="text-tinta-suave">
          Validación {formatRangoFechas(r.validation_start ?? null, r.validation_end ?? null)} (
          {formatEntero(r.validation_obs ?? null)} sesiones)
        </span>
      </div>
      {r.illustrative_only && <BannerIlustrativo banner={r.illustrative_banner} />}
    </div>
  );
}

function PanelCelda({
  r,
  celda,
  moneda,
  puedeUsar,
  motivoNoUsar,
  onUsar,
}: {
  r: ThresholdGridResult;
  celda: ThresholdGridCell;
  moneda: string | null;
  puedeUsar: boolean;
  motivoNoUsar: string | null;
  onUsar: () => void;
}) {
  const empates = celda.index === r.highest_index ? empatesDelMayor(r) : [];
  return (
    <div
      data-testid="celda-seleccionada"
      className="space-y-3 rounded-lg border border-borde bg-superficie p-4"
    >
      <p className="text-sm font-semibold">
        Celda seleccionada: {textoUmbrales(celda)}
        {celda.index === r.highest_index && <span> · {ETIQUETA_MAYOR}</span>}
      </p>
      <ListaDatos>
        <Dato
          etiqueta="Sharpe de validación"
          valor={formatNumber(celda.sharpe ?? null, 2)}
          ayuda={r.metric_help?.sharpe}
        />
        <Dato
          etiqueta="Operaciones cerradas"
          valor={formatEntero(celda.n_trades ?? 0)}
          ayuda={r.metric_help?.n_trades}
        />
        <Dato
          etiqueta="PnL neto"
          valor={formatMoneda(celda.net_pnl ?? null, moneda, { signo: true })}
          ayuda={r.metric_help?.net_pnl}
        />
        <Dato
          etiqueta="Drawdown máximo"
          valor={formatPorcentaje(celda.max_drawdown ?? null, 1)}
          ayuda={r.metric_help?.max_drawdown}
        />
        <Dato
          etiqueta="Costes"
          valor={formatMoneda(celda.total_costs ?? null, moneda)}
          ayuda={r.metric_help?.total_costs}
        />
      </ListaDatos>
      {celda.insufficient_sample && (
        <Aviso tono="advertencia">
          {ETIQUETA_INSUFICIENTE}: {TEXTOS_DIALOGO.insuficiente}
        </Aviso>
      )}
      {empates.length > 0 && (
        <p className="text-xs text-tinta-suave" data-testid="empates-mayor">
          Empata en Sharpe con {empates.map((c) => textoUmbrales(c)).join('; ')}. El desempate elige
          la más cercana a los umbrales de la petición ({textoUmbrales(r.current)}) por |Δentrada| +
          |Δsalida| + |Δstop| y, después, la primera en el orden de la rejilla.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Boton data-testid="usar-umbrales" onClick={onUsar} disabled={!puedeUsar}>
          Usar estos umbrales…
        </Boton>
        {motivoNoUsar && <span className="text-xs text-tinta-suave">{motivoNoUsar}</span>}
      </div>
      <p className="text-xs text-tinta-suave">{AYUDAS_REJILLA.nuncaSola}</p>
    </div>
  );
}

// ------------------------------------------------------------------------ sección

interface ResultadoRejilla {
  r: ThresholdGridResult;
  /** `claveConfigRejilla` de la configuración enviada. */
  clave: string;
}

export function AjusteUmbrales() {
  const parCompleto = useLab(selectParCompleto);
  const moneda = useLab(selectMoneda);
  const claveParActual = useLab(selectClavePar);
  const estudioActivo = useLab((s) => s.estudioActivo);
  const registro = useLab((s) => s.registroUmbrales);
  const aplicarRejilla = useLab((s) => s.aplicarRejilla);
  const restaurarUmbrales = useLab((s) => s.restaurarUmbrales);
  const opEstudio = useOperacion('estudio');
  const claveActual = useLab((s) => {
    try {
      return claveConfigRejilla(construirRunConfig(s));
    } catch {
      return null;
    }
  });
  const { strategy: e } = useConfigEfectiva();
  const actuales = umbralesDe(e);
  const setEstrategia = useLab((s) => s.setEstrategia);
  // Validación del último análisis: con β recalibrado, avisa ANTES de enviar si la rejilla
  // pasaría de 1.000 recalibraciones (la API la rechazaría; H54).
  // Validación que usará la rejilla: la división congelada (la común del ranking) o la del último
  // análisis. No `configFijada`: cualquier cambio de la estrategia (también el de «Recalibrar
  // cada») la borra, y el aviso desaparecería justo cuando hace falta. El análisis se conserva
  // (solo queda «desactualizado») y se borra si cambia la división.
  const nValidacion = useLab(
    (s) =>
      s.divisionCongelada?.n_validation ?? s.analisis?.config?.frozen_split?.n_validation ?? null,
  );
  const recal = e.beta_recalibration
    ? {
        window: e.beta_recalibration.window ?? DEFECTOS_RECALIBRACION.window,
        every: e.beta_recalibration.every ?? DEFECTOS_RECALIBRACION.every,
      }
    : null;
  const avisoRecal = avisoRecalibracionRejilla(recal, nValidacion);

  const [textos, setTextos] = useState<TextosRejilla>(TEXTOS_DEFECTO);
  const [resultado, setResultado] = useState<ResultadoRejilla | null>(null);
  const [seleccion, setSeleccion] = useState<number | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [errorEstudio, setErrorEstudio] = useState(false);
  const [errorConfig, setErrorConfig] = useState<unknown>(null);
  const [anuncio, setAnuncio] = useState('');

  const accion = useAccion((signal, config: RunConfigIn, valores: ValoresRejillaEdicion) =>
    api.rejillaUmbrales(config, valores, { signal }),
  );

  const lectura = useMemo(() => leerTextos(textos, actuales.stop_z), [textos, actuales.stop_z]);
  const r = resultado?.r ?? null;
  const desactualizada = resultado !== null && resultado.clave !== claveActual;
  const celda = r?.cells?.find((c) => c.index === seleccion) ?? null;
  const estudioDelPar =
    estudioActivo &&
    claveParActual !== null &&
    clavePar(estudioActivo.study.config.pair) === claveParActual
      ? estudioActivo
      : null;
  const avisos = r ? separarAvisos(r) : null;

  /** «Recalibrar cada» = `every` (la ventana no cambia), para que la rejilla quepa en la cota. */
  function usarEveryMinimo(every: number) {
    if (!recal || every > recal.window) return;
    setEstrategia({ beta_recalibration: { window: recal.window, every } });
    accion.limpiarError();
    setAnuncio(
      `«Recalibrar cada» = ${formatEntero(every)} observaciones (la ventana sigue en ${formatEntero(recal.window)}). Ya puedes calcular la rejilla.`,
    );
  }
  const errorRejilla = accion.error !== null ? aApiError(accion.error) : null;
  const everyDelError =
    errorRejilla?.code === 'CONFIGURACION_ESTRATEGIA_INVALIDA'
      ? everyMinimoDelError(errorRejilla.details)
      : null;
  const everyPropuesto = everyDelError ?? avisoRecal?.everyMinimo ?? null;
  const puedeProponer = recal !== null && everyPropuesto !== null && everyPropuesto <= recal.window;

  async function calcular() {
    if (!lectura.valores) return;
    let config: RunConfigIn;
    try {
      config = labStore.getState().runConfigActual();
    } catch (err) {
      setErrorConfig(err);
      return;
    }
    setErrorConfig(null);
    const res = await accion.ejecutar(config, lectura.valores);
    if (!res) return;
    setResultado({ r: res, clave: claveConfigRejilla(config) });
    const primera = (res.cells ?? []).find((c) => !c.omitted_code)?.index ?? null;
    setSeleccion(res.highest_index ?? res.current_index ?? primera);
    setAnuncio(
      res.strategy_allowed
        ? `Rejilla calculada: K = ${formatConteo(res.k_evaluated, 'combinación evaluada', 'combinaciones evaluadas')} en la validación.`
        : 'La estrategia está bloqueada: la rejilla no simula ninguna celda.',
    );
  }

  async function confirmar(alEstudio: boolean) {
    if (!r?.tuning_record || !celda) return;
    aplicarRejilla(r.tuning_record, celda);
    let extra = '';
    setErrorEstudio(false);
    if (alEstudio && estudioDelPar) {
      setGuardando(true);
      const nuevo = labStore.getState().registroUmbrales;
      const ok = await labStore.getState().actualizarEstudio({
        strategy: { entry_z: celda.entry_z, exit_z: celda.exit_z, stop_z: celda.stop_z },
        threshold_tuning: nuevo,
      });
      setGuardando(false);
      if (ok) {
        extra = ` También se guardaron en el estudio «${estudioDelPar.study.name}».`;
      } else {
        extra = ' No se pudieron guardar en el estudio (mira el error).';
        setErrorEstudio(true);
      }
    }
    setConfirmando(false);
    setAnuncio(
      `Umbrales aplicados a la estrategia: ${textoUmbrales(celda)}. Su procedencia queda registrada (rejilla de ${r.tuning_record.pair_label}, K = ${formatEntero(r.tuning_record.k_evaluated)}).${extra}`,
    );
  }

  function restaurar() {
    const habia = registro !== null || !mismosUmbrales(actuales, UMBRALES_DEFECTO);
    restaurarUmbrales();
    setAnuncio(
      habia
        ? `Umbrales restaurados a los valores por defecto (${textoUmbrales(UMBRALES_DEFECTO)}). Se borró la procedencia de la rejilla.`
        : `Los umbrales ya eran los valores por defecto (${textoUmbrales(UMBRALES_DEFECTO)}) y no había procedencia que borrar.`,
    );
  }

  let motivoNoUsar: string | null = null;
  if (desactualizada) motivoNoUsar = 'La configuración cambió: vuelve a calcular la rejilla.';
  else if (r && !r.tuning_record) motivoNoUsar = 'La respuesta no trae la plantilla del registro.';
  else if (celda?.omitted_code) motivoNoUsar = 'Combinación omitida: no se puede usar.';

  return (
    <div className="space-y-6">
      <Explicacion />

      <Tarjeta
        titulo="Procedencia de los umbrales actuales"
        ayuda={AYUDAS_REJILLA.procedencia}
        acciones={
          <Boton
            variante="secundario"
            tamano="sm"
            data-testid="restaurar-umbrales"
            onClick={restaurar}
          >
            Restaurar los umbrales por defecto
          </Boton>
        }
      >
        <div className="space-y-2">
          <ProcedenciaUmbrales />
          <p className="text-xs text-tinta-suave">{AYUDAS_REJILLA.restaurar}</p>
          <p
            role="status"
            aria-live="polite"
            data-testid="anuncio-umbrales"
            className="min-h-5 text-sm font-medium"
          >
            {anuncio}
          </p>
          {errorEstudio && opEstudio.error && (
            <MensajeError error={opEstudio.error} titulo="No se pudo actualizar el estudio" />
          )}
        </div>
      </Tarjeta>

      {!parCompleto ? (
        <EstadoVacio titulo="Todavía no hay un par para la rejilla" pestana="universo">
          Primero elige un par en «1. Universo y datos». La rejilla usa su validación.
        </EstadoVacio>
      ) : (
        <Tarjeta
          titulo="Valores de la rejilla"
          acciones={
            <Boton
              variante="sutil"
              tamano="sm"
              onClick={() => setTextos(TEXTOS_DEFECTO)}
              disabled={
                textos.entry === TEXTOS_DEFECTO.entry &&
                textos.exit === TEXTOS_DEFECTO.exit &&
                textos.stop === TEXTOS_DEFECTO.stop
              }
            >
              Rejilla por defecto
            </Boton>
          }
        >
          <div className="space-y-3">
            <p className="text-sm text-tinta-suave">{AYUDAS_REJILLA.valores}</p>
            <div className="grid gap-3 md:grid-cols-3">
              <CampoTexto
                etiqueta="Entradas (|z|)"
                valor={textos.entry}
                onCambio={(v) => setTextos((t) => ({ ...t, entry: v }))}
                ayuda={AYUDAS_REJILLA.entrada}
                error={lectura.errores.entry}
              />
              <CampoTexto
                etiqueta="Salidas (|z|)"
                valor={textos.exit}
                onCambio={(v) => setTextos((t) => ({ ...t, exit: v }))}
                ayuda={AYUDAS_REJILLA.salida}
                error={lectura.errores.exit}
              />
              <CampoTexto
                etiqueta="Stops (|z|)"
                valor={textos.stop}
                onCambio={(v) => setTextos((t) => ({ ...t, stop: v }))}
                ayuda={AYUDAS_REJILLA.stop}
                placeholder={`vacío = stop actual (${z(actuales.stop_z)})`}
                error={lectura.errores.stop}
              />
            </div>
            {lectura.errores.general && (
              <p className="text-sm text-bloqueo" role="alert">
                {lectura.errores.general}
              </p>
            )}
            <p className="text-sm" data-testid="k-rejilla">
              K ={' '}
              {formatConteo(
                lectura.kCoherentes,
                'combinación que cumple',
                'combinaciones que cumplen',
              )}{' '}
              salida &lt; entrada &lt; stop (de {formatEntero(lectura.kTotal)} en la rejilla; como
              mucho 8 × 6 × 4 = 192).
            </p>
            {avisoRecal && (
              <Aviso
                tono="advertencia"
                titulo="La recalibración de β pasa de la cota de la rejilla"
              >
                <span className="block" data-testid="aviso-recalibracion-rejilla">
                  {avisoRecal.texto}
                </span>
                {puedeProponer && everyPropuesto !== null && (
                  <Boton
                    className="mt-2"
                    tamano="sm"
                    variante="secundario"
                    data-testid="usar-every-minimo"
                    onClick={() => usarEveryMinimo(everyPropuesto)}
                  >
                    Recalibrar cada {formatEntero(everyPropuesto)} observaciones
                  </Boton>
                )}
              </Aviso>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Boton
                data-testid="calcular-rejilla"
                onClick={() => void calcular()}
                cargando={accion.cargando}
                disabled={!lectura.valores}
              >
                Calcular la rejilla en la validación
              </Boton>
              <span className="text-xs text-tinta-suave">
                Umbrales actuales: {textoUmbrales(actuales)} (referencia del desempate).
              </span>
            </div>
          </div>
        </Tarjeta>
      )}

      {errorConfig !== null && (
        <MensajeError error={errorConfig} onCerrar={() => setErrorConfig(null)} />
      )}
      {accion.error !== null && (
        <div className="space-y-2">
          <MensajeError
            error={accion.error}
            titulo="No se pudo calcular la rejilla"
            onCerrar={accion.limpiarError}
          />
          {!avisoRecal && everyDelError !== null && puedeProponer && (
            <Boton
              tamano="sm"
              variante="secundario"
              data-testid="usar-every-minimo"
              onClick={() => usarEveryMinimo(everyDelError)}
            >
              Recalibrar cada {formatEntero(everyDelError)} observaciones
            </Boton>
          )}
          <ErrorReservado error={accion.error} sujeto="Esta rejilla" />
        </div>
      )}

      {r && (
        <Tarjeta titulo="Rejilla de umbrales en la validación">
          <div className="space-y-4" data-testid="resultado-rejilla">
            <CabeceraResultado r={r} />
            {r.note && <p className="text-sm text-tinta-suave">{r.note}</p>}
            {desactualizada && (
              <Aviso tono="advertencia" titulo="Rejilla desactualizada">
                La configuración del par, del análisis, de los costes o de la estrategia (sin contar
                entrada, salida y stop) cambió desde que se calculó: vuelve a calcularla antes de
                usar una celda.
              </Aviso>
            )}
            {!r.strategy_allowed ? (
              <div data-testid="rejilla-bloqueada" className="space-y-2">
                <Aviso tono="error" titulo="Estrategia bloqueada: no hay rejilla">
                  <ul className="list-disc space-y-1 pl-4">
                    {(r.blocking_causes ?? []).map((c) => (
                      <li key={c.code}>
                        <strong>{tituloCausa(c.code)}.</strong> {c.message}
                      </li>
                    ))}
                  </ul>
                </Aviso>
                <ListaAvisos avisos={r.notes} tono="info" />
              </div>
            ) : (
              <>
                {r.validation_error && <Aviso tono="error">{r.validation_error}</Aviso>}
                <div data-testid="aviso-seleccion-multiple" className="space-y-2">
                  <ListaAvisos
                    avisos={avisos?.seleccion}
                    titulo="Selección múltiple: validación optimista"
                  />
                  {avisos?.ranking && (
                    <div data-testid="aviso-seleccion-ranking">
                      <Aviso tono="advertencia" titulo="Selección por el ranking">
                        <p>{avisos.ranking}</p>
                      </Aviso>
                    </div>
                  )}
                </div>
                <ListaAvisos avisos={avisos?.otras} tono="info" titulo="Notas" />
                {(r.cells ?? []).length > 0 && (
                  <>
                    <MapaRejilla
                      resultado={r}
                      actual={actuales}
                      seleccionada={seleccion}
                      onSeleccionar={setSeleccion}
                    />
                    {celda && (
                      <PanelCelda
                        r={r}
                        celda={celda}
                        moneda={moneda}
                        puedeUsar={motivoNoUsar === null}
                        motivoNoUsar={motivoNoUsar}
                        onUsar={() => setConfirmando(true)}
                      />
                    )}
                    <details className="rounded-md border border-borde p-3">
                      <summary className="cursor-pointer text-sm font-semibold">
                        Todas las celdas en una tabla ({formatEntero((r.cells ?? []).length)})
                      </summary>
                      <TablaDatos
                        className="mt-3"
                        titulo="Celdas de la rejilla en su orden (entrada → salida → stop)"
                        columnas={columnasCeldas(moneda, r)}
                        filas={r.cells ?? []}
                        claveFila={(c) => String(c.index)}
                        resaltarFila={(c) => c.index === seleccion}
                        densa
                      />
                    </details>
                  </>
                )}
              </>
            )}
          </div>
        </Tarjeta>
      )}

      {confirmando && r && celda && (
        <DialogoUsar
          resultado={r}
          celda={celda}
          estudio={estudioDelPar}
          guardando={guardando}
          onConfirmar={(alEstudio) => void confirmar(alEstudio)}
          onCancelar={() => setConfirmando(false)}
        />
      )}
    </div>
  );
}
