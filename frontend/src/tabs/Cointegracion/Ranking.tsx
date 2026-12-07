/**
 * Sección «Ranking del universo» (sección 12, decisión R1, diseño A y F.3).
 *
 * 1. Elige el universo (`ElegirUniverso`): de 2 a 30 series, con su proxy ejecutable si hace falta.
 * 2. Calcula el ranking: estimación de la duración (confirmación por encima de 120 s), trabajo en
 *    segundo plano con progreso y cancelación (`useTrabajo`), o reproducción desde
 *    ranking_config.json.
 * 3. Resultado: familia del universo (m = 2N, N pares), pesos editables, tabla en el orden del puntaje
 *    (nunca por PnL ni por la prueba), descartes con sus causas, no evaluados y exportación ZIP.
 *    «Analizar este par» abre la fila en esta pestaña con su configuración (`configDeFila`).
 *
 * El resultado vive en el estado local de la sección (G50): no va al store.
 */
import { useEffect, useMemo, useRef, useState } from 'react';

import {
  aApiError,
  api,
  guardarDescarga,
  resultadoRanking,
  TIPOS_TRABAJO,
  useTrabajo,
  type DiscardedRow,
  type JobAccepted,
  type RankingResult,
  type RankingRow,
  type SyntheticUniverseOut,
} from '@/api';
import {
  Aviso,
  BarraProgreso,
  Boton,
  CampoTexto,
  Casilla,
  DialogoConfirmacion,
  ErrorReservado,
  Formula,
  InfoTooltip,
  MensajeError,
  Seccion,
  SelectorArchivo,
  TablaDatos,
} from '@/components';
import { desplazarASeccion } from '@/lib/desplazar';
import { formatDuracion } from '@/lib/duracion';
import { tituloCausa } from '@/lib/estados';
import {
  formatConteo,
  formatDias,
  formatEntero,
  formatFechaHora,
  formatRangoFechas,
} from '@/lib/format';
import { useAccion } from '@/lib/useAccion';
import {
  analisisEfectivo,
  fijarRankingVisto,
  labStore,
  selectEtiquetaPar,
  useLab,
  useShallow,
} from '@/store';

import { CabeceraFamilia } from './CabeceraFamilia';
import { columnaPruebaVigente, type EstadoPrueba, type EstudioDeFila } from './columnaPrueba';
import { EditorPesos } from './EditorPesos';
import { ElegirUniverso } from './ElegirUniverso';
import {
  PESOS_POR_DEFECTO,
  configDeFila,
  enFamilia,
  familiaDeFila,
  ordenarFilas,
  pesosCompletos,
  pesosIguales,
  type Pesos,
} from './puntaje';
import { TablaDescartes } from './TablaDescartes';
import { TablaRanking } from './TablaRanking';
import { AYUDAS_RANKING } from './textos';
import {
  cambioDeUniverso,
  peticionRanking,
  textoCambioUniverso,
  textoSinProxy,
  useUniverso,
} from './universo';

type FilaRanking = RankingRow | DiscardedRow;

function esClasificada(fila: FilaRanking): fila is RankingRow {
  return 'rank' in fila;
}

/**
 * Un ranking que la interfaz sigue sin haberlo lanzado desde esta vista (H57): «existente» si
 * ya estaba en curso al abrir la pestaña (se recargó la página o se lanzó desde otra pestaña
 * del navegador) y «ocupado» si la API respondió RANKING_EN_CURSO al pedir uno nuevo.
 */
type RankingAjeno = 'existente' | 'ocupado';

/**
 * Crea el trabajo con `crear`; si la API responde RANKING_EN_CURSO (se calcula un ranking a la
 * vez, H36), devuelve el trabajo que ya está en curso (`details.job_id`) para seguirlo.
 */
function crearOSeguir(
  crear: (signal: AbortSignal) => Promise<JobAccepted>,
  alSeguirOtro: () => void,
): (signal: AbortSignal) => Promise<JobAccepted> {
  return async (signal) => {
    try {
      return await crear(signal);
    } catch (e) {
      const error = aApiError(e);
      const id = error.code === 'RANKING_EN_CURSO' ? error.details['job_id'] : undefined;
      if (typeof id !== 'string' || id === '') throw error;
      alSeguirOtro();
      return { job_id: id, status: 'en_curso', status_url: `/api/jobs/${id}`, message: '' };
    }
  };
}

/** Estados de un trabajo que todavía no ha terminado. */
const ACTIVOS = new Set(['pendiente', 'en_curso']);

/** «yahoo:KO|yahoo:PEP» → «KO / PEP». */
function parDeClave(clave: string): string {
  return clave
    .split('|')
    .map((s) => s.slice(s.indexOf(':') + 1))
    .join(' / ');
}

/** Comparación del resultado con la verdad del generador del universo SINTÉTICO. */
function VerdadGenerador({
  resultado,
  universo,
}: {
  resultado: RankingResult;
  universo: SyntheticUniverseOut;
}) {
  const clave = (x: string, y: string) => [x.toUpperCase(), y.toUpperCase()].sort().join('|');
  const verdaderos = new Set(universo.true_pairs.map((p) => clave(p.symbol_a, p.symbol_b)));
  const clasificados = new Map(resultado.rows.map((r) => [clave(r.a, r.b), r]));
  const descartados = new Map(resultado.discarded.map((d) => [clave(d.a, d.b), d]));
  const aciertos = universo.true_pairs.filter((p) =>
    clasificados.has(clave(p.symbol_a, p.symbol_b)),
  );
  const falsos = resultado.rows.filter((r) => !verdaderos.has(clave(r.a, r.b)));
  return (
    <details className="text-sm" data-testid="verdad-generador">
      <summary className="cursor-pointer font-semibold">
        Comparar con la verdad del generador (SINTÉTICO)
      </summary>
      <div className="mt-2 space-y-2">
        <p>
          El generador construyó{' '}
          {formatConteo(universo.true_pairs.length, 'par cointegrado', 'pares cointegrados')};{' '}
          {universo.true_pairs.length === 1 ? 'de él' : 'de ellos'},{' '}
          {formatConteo(aciertos.length, 'sale', 'salen')} ✅ en este ranking.{' '}
          {falsos.length === 1
            ? 'Hay 1 par ✅ que no está cointegrado por construcción (un descubrimiento falso en esta muestra).'
            : `Hay ${formatEntero(falsos.length)} pares ✅ que no están cointegrados por construcción (descubrimientos falsos en esta muestra).`}{' '}
          Solo con datos SINTÉTICOS se puede hacer esta comparación: con precios reales la verdad no
          se conoce.
        </p>
        <TablaDatos
          titulo="Pares cointegrados por construcción"
          densa
          filas={universo.true_pairs}
          claveFila={(p) => clave(p.symbol_a, p.symbol_b)}
          columnas={[
            { clave: 'par', titulo: 'Par', valor: (p) => `${p.symbol_a} / ${p.symbol_b}` },
            { clave: 'grupo', titulo: 'Grupo', valor: (p) => p.group },
            {
              clave: 'vida',
              titulo: 'Vida media real',
              numerica: true,
              valor: (p) => formatDias(p.half_life),
            },
            {
              clave: 'ranking',
              titulo: 'En el ranking',
              valor: (p) => {
                const k = clave(p.symbol_a, p.symbol_b);
                const r = clasificados.get(k);
                if (r) return `✅ puesto ${formatEntero(r.rank)}`;
                const d = descartados.get(k);
                return d ? `descartado: ${d.status_label}` : 'no evaluado';
              },
            },
          ]}
        />
      </div>
    </details>
  );
}

export function Ranking() {
  const universo = useUniverso();
  const ranking = useTrabajo();
  const { seguir: seguirTrabajo } = ranking;
  const [ajeno, setAjeno] = useState<RankingAjeno | null>(null);
  const faseRef = useRef(ranking.fase);
  useEffect(() => {
    faseRef.current = ranking.fase;
  }, [ranking.fase]);
  const [pesos, setPesos] = useState<Pesos>({ ...PESOS_POR_DEFECTO });
  const [verdad, setVerdad] = useState<SyntheticUniverseOut | null>(null);
  const [confirmarLargo, setConfirmarLargo] = useState(false);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [filaPendiente, setFilaPendiente] = useState<FilaRanking | null>(null);
  const [abierta, setAbierta] = useState<{ n: number; texto: string } | null>(null);
  const [filaEstudio, setFilaEstudio] = useState<RankingRow | null>(null);
  const [nombreEstudio, setNombreEstudio] = useState('');
  const [estudioCreado, setEstudioCreado] = useState<string | null>(null);
  // Estudios creados desde la tabla, por par, del ranking que se ve (H58).
  const [creados, setCreados] = useState<{
    job: string | null;
    porPar: Readonly<Record<string, EstudioDeFila>>;
  }>({ job: null, porPar: {} });
  const [excelEs, setExcelEs] = useState(false);
  const [ultimaDescarga, setUltimaDescarga] = useState<string | null>(null);
  const refResultado = useRef<HTMLHeadingElement>(null);
  const refCancelado = useRef<HTMLParagraphElement>(null);

  const { config, registroUmbrales, hayPar, etiquetaPar, estudios } = useLab(
    useShallow((s) => ({
      config: s.config,
      registroUmbrales: s.registroUmbrales,
      hayPar: s.par.a !== null || s.par.b !== null,
      etiquetaPar: selectEtiquetaPar(s),
      estudios: s.estudios,
    })),
  );
  const analisis = analisisEfectivo(config.analysis);
  const { resumen } = universo;

  const resultado = ranking.fase === 'completado' ? resultadoRanking(ranking.trabajo) : null;
  const cambioUniverso = useMemo(
    () => (resultado ? cambioDeUniverso(resumen.series, resultado) : null),
    [resultado, resumen.series],
  );
  const jobId = ranking.trabajo?.id ?? null;
  // La pestaña 8 marca en su lista el ranking que se ve aquí (H60).
  const idVisto = resultado ? jobId : null;
  useEffect(() => {
    fijarRankingVisto(idVisto);
  }, [idVisto]);
  useEffect(() => () => fijarRankingVisto(null), []);
  const creadosAqui = creados.job === jobId ? creados.porPar : {};
  const creadoDe = (fila: FilaRanking): EstudioDeFila | undefined => creadosAqui[fila.pair_key];
  const pruebaDe = (fila: FilaRanking) =>
    columnaPruebaVigente(fila.test_column, creadoDe(fila), estudios);
  const delCalculo = useMemo(
    () => (resultado ? pesosCompletos(resultado.weights) : null),
    [resultado],
  );
  const distintos = delCalculo !== null && !pesosIguales(pesos, delCalculo);
  const filas = useMemo(
    () => (resultado ? ordenarFilas(resultado.rows, pesos) : []),
    [resultado, pesos],
  );

  const zip = useAccion((signal, id: string, w: Pesos | null, excel: boolean) =>
    api.exportarRanking(id, { weights: w, excelEs: excel }, { signal }),
  );
  const estudio = useAccion((signal, fila: RankingRow, nombre: string, r: RankingResult) =>
    api.crearEstudio(configDeFila(r, fila), nombre, { signal }),
  );

  // Un ranking en curso en la API que esta vista no lanzó (página recargada u otra pestaña del
  // navegador): se sigue con su progreso y su botón «Cancelar» (H57). Sin esto, el trabajo
  // seguía ocupando el servidor y cualquier ranking nuevo acababa en RANKING_EN_CURSO.
  useEffect(() => {
    const control = new AbortController();
    api.trabajos({ signal: control.signal }).then(
      (lista) => {
        if (control.signal.aborted || faseRef.current !== 'inactivo') return;
        const activo = lista.find(
          (t) => t.kind === TIPOS_TRABAJO.ranking && ACTIVOS.has(t.status ?? ''),
        );
        if (!activo) return;
        setAjeno('existente');
        void seguirTrabajo(activo.id);
      },
      () => undefined,
    );
    return () => control.abort();
  }, [seguirTrabajo]);

  // Foco (F.5): al resumen del resultado al terminar y al mensaje al cancelar.
  useEffect(() => {
    if (ranking.fase === 'completado') refResultado.current?.focus();
    if (ranking.fase === 'cancelado') refCancelado.current?.focus();
  }, [ranking.fase]);

  // Tras «Analizar este par»: desplazamiento a «Analizar el par» y foco en su encabezado (G101).
  // Va en un efecto para ejecutarse después de que el diálogo devuelva el foco al cerrarse.
  useEffect(() => {
    if (!abierta) return;
    desplazarYEnfocar('coint-analizar');
  }, [abierta]);

  // ------------------------------------------------------------------ lanzar
  const bloqueo =
    (analisis.split.validation ?? 0) <= 0
      ? 'El ranking puntúa la validación: con una validación del 0 % no hay nada que puntuar. Cambia la división del análisis (formación, validación y prueba) en «Parámetros del análisis».'
      : null;
  const puedeCalcular = resumen.errores.length === 0 && bloqueo === null && !ranking.enCurso;

  const lanzar = () => {
    setConfirmarLargo(false);
    setAjeno(null);
    const s = labStore.getState();
    const peticion = peticionRanking(resumen.series, s.config, s.registroUmbrales, pesos);
    void ranking.iniciar(
      crearOSeguir(
        (signal) => api.rankingUniverso(peticion, { signal }),
        () => setAjeno('ocupado'),
      ),
    );
  };

  const calcular = () => {
    if (!puedeCalcular) return;
    if (resumen.estimacion?.pideConfirmacion) setConfirmarLargo(true);
    else lanzar();
  };

  const reproducir = () => {
    if (!archivo || ranking.enCurso) return;
    setAjeno(null);
    void ranking.iniciar(
      crearOSeguir(
        (signal) => api.reproducirRanking(archivo, { signal }),
        () => setAjeno('ocupado'),
      ),
    );
  };

  // ------------------------------------------------------- analizar una fila
  const abrirFila = (fila: FilaRanking) => {
    if (!resultado) return;
    const cfg = configDeFila(resultado, fila);
    const s = labStore.getState();
    s.aplicarRunConfig(cfg);
    void labStore.getState().analizar();
    setFilaPendiente(null);
    const familia = cfg.analysis?.fdr_family;
    const fuera =
      !enFamilia(fila) && 'family_exclusion' in fila && fila.family_exclusion
        ? ` Este par quedó fuera de la familia del ranking (${tituloCausa(fila.family_exclusion.code).toLowerCase()}): se analiza con su familia propia (m = 2).`
        : '';
    const texto =
      `Se abrió ${fila.a} / ${fila.b} en «Analizar el par» con la división común del ranking` +
      (familia
        ? ` y la familia del universo (m = ${formatEntero(familia.pvalues.length)}).`
        : '.') +
      fuera;
    setAbierta((a) => ({ n: (a?.n ?? 0) + 1, texto }));
  };

  const pedirAnalizar = (fila: FilaRanking) => {
    if (hayPar) setFilaPendiente(fila);
    else abrirFila(fila);
  };

  // -------------------------------------------------------------- estudios
  const pedirEstudio = (fila: RankingRow) => {
    if (creadoDe(fila)) return;
    setEstudioCreado(null);
    estudio.limpiarError();
    // Con la fecha y la hora: dos rankings del mismo universo tienen el mismo hash (H58).
    setNombreEstudio(
      `Ranking ${(resultado?.config.ranking_hash ?? '').slice(0, 8)} · ${fila.a} / ${fila.b} · ${formatFechaHora(new Date().toISOString())}`,
    );
    setFilaEstudio(fila);
  };

  const crearEstudio = async () => {
    if (!filaEstudio || !resultado) return;
    const fila = filaEstudio;
    const creado = await estudio.ejecutar(fila, nombreEstudio.trim(), resultado);
    setFilaEstudio(null);
    if (creado) {
      setEstudioCreado(creado.study.name);
      setCreados((c) => ({
        job: jobId,
        porPar: {
          ...(c.job === jobId ? c.porPar : {}),
          [fila.pair_key]: { id: creado.study.id, nombre: creado.study.name },
        },
      }));
      void labStore.getState().cargarEstudios();
    }
  };

  // ------------------------------------------------------------- exportar
  const descargar = async () => {
    if (!jobId || !resultado) return;
    const d = await zip.ejecutar(jobId, distintos ? pesos : null, excelEs);
    if (d) {
      guardarDescarga(d);
      setUltimaDescarga(d.nombre);
    }
  };

  const errorTrabajo = ranking.error;
  // Solo se ofrece quitar la serie cuya retirada alarga de verdad la historia común (H66): si
  // todas las series cubren las mismas fechas, el problema es la fracción de formación.
  const serieTardia =
    errorTrabajo?.code === 'UNIVERSO_SIN_HISTORIAL_COMUN' &&
    typeof errorTrabajo.details['serie_que_acorta'] === 'string'
      ? errorTrabajo.details['serie_que_acorta']
      : null;
  const serieTardiaMarcada =
    serieTardia !== null &&
    resumen.marcadas.some((c) => c.ref.symbol.toUpperCase() === serieTardia.toUpperCase());

  const pendienteFamilia =
    filaPendiente && resultado ? familiaDeFila(resultado, filaPendiente) : null;

  return (
    <Seccion
      id="coint-ranking"
      titulo="Ranking del universo"
      ayuda={AYUDAS_RANKING.universo}
      descripcion={
        <>
          <p>
            <strong>Intuición.</strong> Comparar muchos pares a la vez exige más cuidado que
            analizar uno: con 30 activos hay {formatEntero(435)} pares y {formatEntero(870)}{' '}
            direcciones, y con un umbral del 5 % aparecerían unos {formatEntero(43)}{' '}
            «descubrimientos» por puro azar aunque ningún par estuviera cointegrado. Por eso el
            ranking corrige los p-values sobre TODO el universo (m = 2 × pares) y ordena con un
            puntaje de pesos visibles, nunca por el PnL.
          </p>
          <Formula
            bloque
            tex={String.raw`\text{puntaje} = \sum_i w_i\, s_i,\qquad s_i \in [0, 1],\qquad \sum_i w_i = 1`}
            etiqueta="El puntaje es la suma de cada peso w i por su puntaje s i, con s entre cero y uno y pesos que suman uno."
          />
          <p>
            <strong>Ejemplo.</strong> Con s = (1; 1; 1; 0,885; 0,787; 0,492) y los pesos por defecto
            (0,25; 0,20; 0,15; 0,15; 0,10; 0,15), el puntaje es 0,25 + 0,20 + 0,15 + 0,133 + 0,079 +
            0,074 ≈ 0,885. Solo entran en la tabla los pares ✅ con OU válido; el resto va a
            «descartados» con sus causas.
          </p>
        </>
      }
    >
      <ElegirUniverso
        universo={universo}
        deshabilitado={ranking.enCurso}
        onUniversoSintetico={setVerdad}
      />

      <div className="space-y-3" data-testid="calcular-ranking-paso">
        <h4 className="text-base font-bold">2. Calcula el ranking</h4>
        {resumen.estimacion ? (
          <p className="text-sm" data-testid="estimacion-ranking">
            Duración estimada: <strong>{formatDuracion(resumen.estimacion.segundos)}</strong> (
            {resumen.estimacion.texto}, con unas {formatEntero(resumen.estimacion.nObs)} fechas
            comunes).
          </p>
        ) : (
          resumen.n >= 2 && (
            <p className="text-sm text-tinta-suave" data-testid="estimacion-ranking">
              Duración estimada: no se puede calcular (falta la cobertura de alguna serie).
            </p>
          )
        )}
        {config.analysis.direction && (
          <p className="text-sm text-tinta-suave" data-testid="nota-direccion">
            La dirección fijada en los parámetros del análisis no se usa en el ranking: en cada par
            se elige la de menor p-value.
          </p>
        )}
        {registroUmbrales && (
          <p className="text-sm text-tinta-suave" data-testid="umbrales-de-rejilla">
            Los umbrales de «5. Estrategia» salen de la rejilla de validación del par{' '}
            {parDeClave(registroUmbrales.pair_key)}
            {registroUmbrales.edited_after ? ' (editados después)' : ''}: el ranking guarda esa
            procedencia y simula la validación de todos los pares con ellos.
          </p>
        )}
        {resumen.sinProxy.length > 0 && (
          <Aviso tono="advertencia" titulo="Series sin instrumento ejecutable">
            <p data-testid="aviso-sin-proxy">{textoSinProxy(resumen.sinProxy)}</p>
          </Aviso>
        )}
        {bloqueo && (
          <p className="text-sm text-bloqueo" data-testid="bloqueo-ranking">
            {bloqueo}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Boton
            variante="primario"
            onClick={calcular}
            disabled={!puedeCalcular && !ranking.enCurso}
            cargando={ranking.enCurso}
            data-testid="calcular-ranking"
          >
            Calcular el ranking
          </Boton>
          {ranking.enCurso && (
            <Boton variante="peligro" onClick={ranking.cancelar} data-testid="cancelar-ranking">
              Cancelar el ranking
            </Boton>
          )}
        </div>
        {ranking.enCurso && ajeno && (
          <p role="status" className="text-sm" data-testid="ranking-ajeno">
            {ajeno === 'ocupado'
              ? 'No se lanzó tu ranking: ya había otro en curso en el servidor (se calcula uno a la vez), lanzado antes de recargar la página o desde otra pestaña del navegador. Abajo ves su progreso: espera a que termine para ver su resultado aquí, o cancélalo y vuelve a pulsar «Calcular el ranking».'
              : 'Hay un ranking en curso en el servidor, lanzado antes de recargar la página o desde otra pestaña del navegador. Abajo ves su progreso: cuando termine, su resultado aparecerá aquí; también puedes cancelarlo.'}
          </p>
        )}
        {ranking.enCurso && (
          <div aria-live="polite" data-testid="progreso-ranking">
            <BarraProgreso
              valor={ranking.progreso}
              texto={ranking.trabajo?.message || 'En cola: esperando a un trabajador de cálculo…'}
            />
          </div>
        )}
        {ranking.fase === 'cancelado' && (
          <p
            ref={refCancelado}
            tabIndex={-1}
            role="status"
            className="text-sm font-semibold"
            data-testid="ranking-cancelado"
          >
            {ajeno
              ? 'El ranking que ya estaba en curso se canceló: no se muestra ningún resultado parcial. Ya puedes calcular el tuyo.'
              : 'Ranking cancelado: no se muestra ningún resultado parcial.'}
          </p>
        )}
        {ranking.fase === 'error' && (
          <div className="space-y-2">
            <MensajeError
              error={errorTrabajo}
              titulo="No se pudo calcular el ranking"
              onCerrar={() => {
                setAjeno(null);
                ranking.reiniciar();
              }}
            />
            {serieTardia && serieTardiaMarcada && (
              <Boton
                onClick={() => {
                  universo.desmarcarSimbolo(serieTardia);
                  ranking.reiniciar();
                }}
                data-testid="quitar-serie-tardia"
              >
                Quitar {serieTardia} del universo
              </Boton>
            )}
          </div>
        )}

        <details className="text-sm" data-testid="reproducir-ranking">
          <summary className="cursor-pointer font-semibold">
            Reproducir un ranking desde su ranking_config.json
          </summary>
          <div className="mt-2 space-y-2">
            <p className="text-tinta-suave">
              El ZIP de un ranking incluye ranking_config.json: con él se vuelve a calcular con las
              mismas series (instantáneas fijadas), la misma división y los mismos pesos. Si el
              archivo se editó, el hash no coincide y la API lo rechaza.
            </p>
            <SelectorArchivo
              etiqueta="ranking_config.json"
              archivo={archivo}
              onElegir={setArchivo}
              accept=".json,application/json"
              testId="archivo-ranking-config"
            />
            <Boton
              onClick={reproducir}
              disabled={!archivo || ranking.enCurso}
              data-testid="reproducir-ranking-boton"
            >
              Reproducir el ranking
            </Boton>
          </div>
        </details>
      </div>

      {resultado && (
        <div className="space-y-4" data-testid="resultado-ranking">
          <h4 ref={refResultado} tabIndex={-1} className="text-base font-bold">
            3. Resultado: {formatEntero(resultado.rows.length)}{' '}
            {resultado.rows.length === 1 ? 'par clasificado' : 'pares clasificados'} (✅) de{' '}
            {formatConteo(resultado.n_pairs, 'evaluado', 'evaluados')}
          </h4>
          {cambioUniverso && (
            <Aviso tono="advertencia" titulo="Resultado de otro universo">
              <span data-testid="ranking-universo-cambiado">
                {textoCambioUniverso(cambioUniverso)}
              </span>
            </Aviso>
          )}
          <CabeceraFamilia resultado={resultado} />
          {delCalculo && (
            <EditorPesos
              key={jobId ?? ''}
              aplicados={pesos}
              delCalculo={delCalculo}
              onAplicar={setPesos}
            />
          )}
          {abierta && (
            <p role="status" className="text-sm" data-testid="fila-abierta">
              {abierta.texto}
            </p>
          )}
          {estudioCreado && (
            <p role="status" className="text-sm" data-testid="estudio-creado">
              Estudio «{estudioCreado}» creado con la división común del ranking: su prueba queda
              reservada. Ejecútala (una sola vez) en «6. Backtest y riesgo».
            </p>
          )}
          <ErrorReservado error={estudio.error} sujeto="Este estudio" />
          <MensajeError
            error={estudio.error}
            titulo="No se pudo crear el estudio"
            onCerrar={estudio.limpiarError}
          />
          {resultado.rows.length > 0 ? (
            <TablaRanking
              resultado={resultado}
              filas={filas}
              pesos={pesos}
              onAnalizar={pedirAnalizar}
              onCrearEstudio={pedirEstudio}
              pruebaDe={pruebaDe}
              creadoDe={creadoDe}
            />
          ) : (
            <p className="text-sm" data-testid="ranking-sin-clasificados">
              {textoSinClasificados(resultado)}
            </p>
          )}
          <TablaDescartes resultado={resultado} onAnalizar={pedirAnalizar} />
          {resultado.not_evaluated.length > 0 && (
            <TablaDatos
              titulo={
                <span className="inline-flex items-center gap-1">
                  Pares no evaluados
                  <InfoTooltip texto={AYUDAS_RANKING.noEvaluados} etiqueta="Ayuda: no evaluados" />
                </span>
              }
              densa
              filas={resultado.not_evaluated}
              claveFila={(n) => n.pair_key}
              columnas={[
                { clave: 'par', titulo: 'Par', valor: (n) => `${n.a} / ${n.b}` },
                {
                  clave: 'motivo',
                  titulo: 'Motivo',
                  valor: (n) => (
                    <span>
                      <strong>{tituloCausa(n.code)}</strong>. {n.message}
                    </span>
                  ),
                },
                { clave: 'estudio', titulo: 'Estudio', valor: (n) => n.study_id ?? '—' },
              ]}
            />
          )}
          {resultado.series_not_loaded.length > 0 && (
            <TablaDatos
              titulo={
                <span className="inline-flex items-center gap-1">
                  Series que no se pudieron cargar
                  <InfoTooltip
                    texto={AYUDAS_RANKING.seriesNoCargadas}
                    etiqueta="Ayuda: series no cargadas"
                  />
                </span>
              }
              densa
              filas={resultado.series_not_loaded}
              claveFila={(s) => `${s.provider}:${s.symbol}`}
              columnas={[
                {
                  clave: 'serie',
                  titulo: 'Serie',
                  valor: (s) => `${s.symbol}${s.exec_symbol ? ` (opera ${s.exec_symbol})` : ''}`,
                },
                { clave: 'error', titulo: 'Error', valor: (s) => s.error.message },
              ]}
            />
          )}
          <div className="space-y-2 rounded-lg border border-borde bg-superficie p-3">
            <h5 className="text-sm font-bold">Exportar</h5>
            <p className="text-sm text-tinta-suave">
              ZIP con LEEME.txt, ranking.csv, descartes.csv, familia_fdr.csv, no_evaluados.csv y
              ranking_config.json (para reproducirlo).
              {distintos && ' Se exportará con los pesos aplicados (reordenado; el LEEME lo dice).'}
            </p>
            <Casilla
              etiqueta="CSV para Excel en español (separador «;» y coma decimal)"
              marcada={excelEs}
              onCambio={setExcelEs}
            />
            <Boton
              onClick={() => void descargar()}
              cargando={zip.cargando}
              data-testid="descargar-ranking"
            >
              Descargar ranking (ZIP)
            </Boton>
            {ultimaDescarga && (
              <p role="status" className="text-sm" data-testid="descarga-ranking">
                Descargado: {ultimaDescarga}
              </p>
            )}
            <MensajeError
              error={zip.error}
              titulo="No se pudo exportar el ranking"
              onCerrar={zip.limpiarError}
            />
          </div>
          {resultado.synthetic && verdad && (
            <VerdadGenerador resultado={resultado} universo={verdad} />
          )}
        </div>
      )}

      {confirmarLargo && resumen.estimacion && (
        <DialogoConfirmacion
          titulo={`El ranking tardará unos ${formatDuracion(resumen.estimacion.segundos)}`}
          textoConfirmar="Calcular igualmente"
          textoCancelar="Volver"
          onConfirmar={lanzar}
          onCancelar={() => setConfirmarLargo(false)}
          testId="confirmar-ranking-largo"
        >
          <p data-testid="duracion-confirmacion">
            Estimación: {resumen.estimacion.texto} ({formatEntero(resumen.pares)} pares con unas{' '}
            {formatEntero(resumen.estimacion.nObs)} fechas comunes).
          </p>
          <p>
            Mientras dura ocupa uno de los 2 trabajadores de cálculo (otro análisis o backtest puede
            tener que esperar). Puedes cancelarlo en cualquier momento.
          </p>
          <p>
            Para acortarlo: reduce el número de series (los pares crecen con el cuadrado: 30 series
            son {formatEntero(435)} pares y 20 son {formatEntero(190)}) o usa series con un rango de
            fechas más corto.
          </p>
        </DialogoConfirmacion>
      )}

      {filaPendiente && resultado && (
        <DialogoConfirmacion
          titulo="¿Sustituir el par actual?"
          textoConfirmar={`Analizar ${filaPendiente.a} / ${filaPendiente.b}`}
          onConfirmar={() => abrirFila(filaPendiente)}
          onCancelar={() => setFilaPendiente(null)}
          testId="confirmar-analizar-fila"
        >
          <p>
            El par actual ({etiquetaPar}) y sus resultados se sustituirán por{' '}
            <strong>
              {filaPendiente.a} / {filaPendiente.b}
            </strong>{' '}
            con la configuración del ranking:
          </p>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              la división común del universo (formación hasta {resultado.split.train_end},
              validación de{' '}
              {formatRangoFechas(resultado.split.validation_start, resultado.split.validation_end)}
              );
            </li>
            <li>
              {pendienteFamilia
                ? `la familia del universo (m = ${formatEntero(pendienteFamilia.pvalues.length)}): su estado será el mismo que en el ranking;`
                : 'su familia propia (m = 2): el par está fuera de la familia del ranking;'}
            </li>
            {esClasificada(filaPendiente) && filaPendiente.config_parts.selection_record ? (
              <li>
                el registro de selección (puesto{' '}
                {formatEntero(filaPendiente.config_parts.selection_record.rank)} de{' '}
                {formatEntero(filaPendiente.config_parts.selection_record.n_pairs)} pares en el
                ranking calculado): su validación ya se usó para elegirlo, así que es optimista.
              </li>
            ) : (
              <li>sin registro de selección: este par no se eligió con su validación.</li>
            )}
          </ul>
        </DialogoConfirmacion>
      )}

      {filaEstudio && resultado && (
        <DialogoConfirmacion
          titulo={`Crear un estudio con ${filaEstudio.a} / ${filaEstudio.b}`}
          textoConfirmar="Crear el estudio"
          cargando={estudio.cargando}
          onConfirmar={() => void crearEstudio()}
          onCancelar={() => setFilaEstudio(null)}
          testId="crear-estudio-fila"
        >
          <p>
            El estudio congela la división común del ranking y reserva el periodo de prueba (
            {formatRangoFechas(resultado.split.test_start, resultado.split.universe_end)}), que solo
            se ejecutará una vez dentro del estudio. Guarda también la familia del universo y el
            registro de selección.
          </p>
          {(() => {
            const previa = pruebaDe(filaEstudio);
            return previa && previa.state !== 'sin_estudio' && previa.study_name ? (
              <Aviso tono="advertencia" titulo="Este par ya tiene un estudio con esta prueba">
                <p data-testid="estudio-previo">
                  El estudio «{previa.study_name}» usa el mismo periodo de prueba
                  {ESTADO_ESTUDIO_PREVIO[previa.state]}. La prueba de un par y periodo se evalúa una
                  sola vez: si otro estudio del par la ejecuta antes con otra configuración, la de
                  este quedará marcada como contaminada.
                </p>
              </Aviso>
            ) : null;
          })()}
          <CampoTexto
            etiqueta="Nombre del estudio"
            valor={nombreEstudio}
            onCambio={setNombreEstudio}
            maxLength={120}
          />
        </DialogoConfirmacion>
      )}
    </Seccion>
  );
}

/**
 * Texto de la tabla vacía (sin puestos). Neutro: un par se clasifica si es ✅, su OU es válido y
 * se puede simular; si todos los descartes son solo por falta de un ejecutable (proxy), lo dice
 * (hallazgo B5 de la ronda 2: antes decía «ningún par es ✅ con OU válido» aunque lo fueran).
 */
function textoSinClasificados(resultado: Pick<RankingResult, 'discarded'>): string {
  const descartes = resultado.discarded;
  const soloProxy =
    descartes.length > 0 &&
    descartes.every(
      (d) =>
        d.discard_reasons.length > 0 &&
        d.discard_reasons.every((c) => c.code === 'PROXY_REQUERIDO'),
    );
  if (soloProxy) {
    return 'Ningún par se puede clasificar: todos los descartes son solo por falta de un instrumento ejecutable (proxy) para una serie que no se opera directamente, como un índice. Elige con qué operar cada una en el universo («Operar con») y vuelve a calcular el ranking; el laboratorio nunca sustituye una serie en silencio.';
  }
  return 'Ningún par cumple las condiciones para clasificarse (✅, OU válido y simulación posible): no hay puestos. Mira los descartes y sus causas.';
}

/**
 * Estado de la prueba del estudio previo en el aviso del diálogo «Crear estudio». No se usa la
 * nota de la columna: ya nombra el estudio y el aviso lo repetiría (conocido de la fase 4).
 */
const ESTADO_ESTUDIO_PREVIO: Record<Exclude<EstadoPrueba, 'sin_estudio'>, string> = {
  pendiente: ' y su prueba está pendiente (reservada)',
  ejecutada: ' y ya ejecutó su prueba (limpia)',
  contaminada: ' y ya ejecutó su prueba, que quedó contaminada',
};

/** Desplaza hasta una sección y pone el foco en su encabezado (tabindex −1 si no lo tenía). */
function desplazarYEnfocar(id: string): void {
  desplazarASeccion(id);
  const encabezado = document.getElementById(id)?.querySelector<HTMLElement>('h3');
  if (!encabezado) return;
  if (!encabezado.hasAttribute('tabindex')) encabezado.setAttribute('tabindex', '-1');
  encabezado.focus();
}
