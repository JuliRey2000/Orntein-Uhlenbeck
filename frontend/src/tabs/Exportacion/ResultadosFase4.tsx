/**
 * «Resultados de ranking, avance y rejilla» (fase 4, F.1): qué archivos produce cada resultado
 * (`ARCHIVOS_FASE4`) y sus descargas desde la pestaña 8.
 *
 * - Rankings: los trabajos de tipo «ranking» terminados que el servidor aún guarda en memoria
 *   (`GET /api/jobs`), cada uno con su ZIP (`POST /api/universe/rank/{id}/export`, con los pesos
 *   del cálculo). Si ya no está, se explica cómo reproducirlo con su ranking_config.json.
 * - Avance por ventanas: el ZIP de la configuración FIJADA (`POST /api/walkforward/export`, que
 *   lo recalcula), o por qué no se puede (β recalibrado, parámetros del análisis, pocas
 *   observaciones).
 * - Rejilla: no tiene ZIP; su procedencia viaja en run_config.json (`threshold_tuning`).
 *
 * Nunca envía include_test: ni el ranking ni el avance usan la prueba.
 */
import { useEffect, useRef, useState } from 'react';

import { aApiError, api, guardarDescarga, type JobSummaryOut, type RunConfig } from '@/api';
import { usePestanaActiva } from '@/app/usePestanaActiva';
import {
  Boton,
  Cargando,
  Casilla,
  EtiquetaSintetico,
  MensajeError,
  TablaDatos,
  Tarjeta,
} from '@/components';
import { formatEntero, formatFechaHora, formatNumber } from '@/lib/format';
import { useAccion } from '@/lib/useAccion';
import { irAPestana } from '@/lib/pestanas';
import { useLab, useRankingVisto } from '@/store';

import {
  ARCHIVOS_FASE4,
  configSintetica,
  ESTIMACION_AVANCE,
  ETIQUETAS_ORIGEN_FASE4,
  EVALUACION_AVANCE,
  formatTamano,
  motivosSinAvance,
  rankingsExportables,
  type DescripcionArchivoFase4,
} from './archivos';
import { AYUDAS_EXPORTACION } from './textos';

const z = (x: number) => formatNumber(x, { decimales: 2, minDecimales: 1 });

export function ResultadosFase4() {
  const [excelEs, setExcelEs] = useState(false);

  return (
    <div className="space-y-4" data-testid="resultados-fase4">
      <Casilla
        etiqueta="CSV para Excel en español (ranking y avance)"
        marcada={excelEs}
        onCambio={setExcelEs}
        ayuda={AYUDAS_EXPORTACION.excelEs}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <RankingsGuardados excelEs={excelEs} />
        <AvanceDelAnalisis excelEs={excelEs} />
      </div>
      <ProcedenciaRejilla />
      <TablaDatos<DescripcionArchivoFase4>
        titulo="Archivos de ranking, avance, recalibración y rejilla"
        filas={ARCHIVOS_FASE4}
        claveFila={(f) => `${f.origen}-${f.base}`}
        columnas={[
          {
            clave: 'origen',
            titulo: 'Resultado',
            valor: (f) => ETIQUETAS_ORIGEN_FASE4[f.origen],
            className: 'min-w-[10rem]',
          },
          {
            clave: 'nombre',
            titulo: 'Archivo',
            valor: (f) => <span className="font-mono text-xs break-all">{f.base}</span>,
            className: 'min-w-[9rem]',
          },
          {
            clave: 'contenido',
            titulo: 'Qué contiene',
            valor: (f) => f.contenido,
            className: 'min-w-[16rem]',
          },
          {
            clave: 'detalle',
            titulo: 'Para leerlo bien',
            valor: (f) => f.detalle,
            className: 'min-w-[16rem]',
          },
        ]}
      />
      <p className="text-sm text-tinta-suave">
        Mismo formato que el ZIP de un par: CSV con encabezados en español y la columna{' '}
        <code className="font-mono">tipo_datos</code>, fecha y permisos fijos dentro del ZIP (la
        misma configuración con los mismos datos da los mismos bytes) y el prefijo{' '}
        <code className="font-mono">SINTETICO_</code> en todos los archivos si alguna serie es
        SINTÉTICA. El ZIP del ranking se llama <code className="font-mono">ranking_</code> más los 8
        primeros caracteres de su hash; el del avance, <code className="font-mono">avance_</code>{' '}
        más los símbolos del par.
      </p>
    </div>
  );
}

// ------------------------------------------------------------------------------- ranking

/**
 * Resumen de un ranking de la lista: «ranking 1a2b3c4d · 5 pares clasificados de 91 · m = 182»
 * (`detail` del servidor). Sin él (un servidor anterior), el inicio del id del trabajo.
 */
function detalleRanking(t: Pick<JobSummaryOut, 'id' | 'detail'>): string {
  return t.detail ?? `trabajo ${t.id.slice(0, 8)}`;
}

/** Rankings terminados que el servidor aún guarda, cada uno con su ZIP. */
function RankingsGuardados({ excelEs }: { excelEs: boolean }) {
  const visto = useRankingVisto();
  const [trabajos, setTrabajos] = useState<JobSummaryOut[] | null>(null);
  const [enCurso, setEnCurso] = useState<string | null>(null);
  const [descargado, setDescargado] = useState<string | null>(null);

  const [errorInicial, setErrorInicial] = useState<unknown>(null);

  // Las pestañas siguen montadas al salir de ellas: la lista se consulta al montar y otra vez
  // cada vez que se vuelve a «8. Exportación», para que aparezca un ranking calculado entretanto
  // en la pestaña 3 sin pulsar «Recargar». El resultado llega en un callback, no durante el
  // efecto.
  const activa = usePestanaActiva() === 'exportacion';
  const consultada = useRef(false);
  useEffect(() => {
    if (!activa && consultada.current) return;
    consultada.current = true;
    const control = new AbortController();
    api.trabajos({ signal: control.signal }).then(
      (t) => {
        setErrorInicial(null);
        setTrabajos(rankingsExportables(t));
      },
      (e: unknown) => {
        if (!aApiError(e).esCancelacion) setErrorInicial(e);
      },
    );
    return () => control.abort();
  }, [activa]);

  const lista = useAccion((signal) => api.trabajos({ signal }));
  const recargar = async () => {
    setErrorInicial(null);
    const t = await lista.ejecutar();
    if (t) setTrabajos(rankingsExportables(t));
  };
  const errorLista: unknown = lista.error ?? errorInicial;

  const zip = useAccion((signal, id: string, excel: boolean) =>
    api.exportarRanking(id, { excelEs: excel }, { signal }),
  );

  const descargar = async (t: JobSummaryOut) => {
    setEnCurso(t.id);
    setDescargado(null);
    const d = await zip.ejecutar(t.id, excelEs);
    setEnCurso(null);
    if (!d) return;
    guardarDescarga(d);
    setDescargado(`${d.nombre} (${formatTamano(d.blob.size)})`);
  };

  const noEncontrado = zip.error !== null && aApiError(zip.error).code === 'TRABAJO_NO_ENCONTRADO';

  return (
    <Tarjeta titulo="Rankings del universo">
      <div className="space-y-3 text-sm" data-testid="rankings-exportables">
        <p>
          Los rankings se calculan en «3. Cointegración». El servidor guarda en memoria los últimos;
          cada uno se descarga con los pesos con los que se calculó (con otros pesos, desde su tabla
          en la pestaña 3).
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Boton
            variante="sutil"
            tamano="sm"
            cargando={lista.cargando}
            onClick={() => void recargar()}
          >
            Recargar los rankings del servidor
          </Boton>
        </div>
        <MensajeError
          error={errorLista}
          titulo="No se pudo consultar la lista de rankings"
          onReintentar={() => void recargar()}
        />
        {trabajos === null ? (
          errorLista === null && <Cargando texto="Consultando los rankings del servidor…" />
        ) : trabajos.length === 0 ? (
          <p data-testid="sin-rankings">
            No hay rankings terminados en este servidor.{' '}
            <button
              type="button"
              className="text-acento underline hover:no-underline"
              onClick={() => irAPestana('cointegracion')}
            >
              Ir a 3. Cointegración
            </button>
          </p>
        ) : (
          <ul className="space-y-2" aria-label="Rankings terminados">
            {trabajos.map((t) => (
              <li
                key={t.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-borde p-2"
                data-testid="ranking-exportable"
              >
                <span className="min-w-0 space-y-0.5">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold break-words">{t.title}</span>
                    {t.synthetic && <EtiquetaSintetico tamano="sm" />}
                    {t.id === visto && (
                      <span
                        className="rounded border border-info-borde bg-info-fondo px-1.5 text-xs font-medium"
                        data-testid="ranking-visto"
                      >
                        el que ves en «3. Cointegración»
                      </span>
                    )}
                  </span>
                  {/* Hash, clasificados y m: distinguen dos rankings del mismo universo (H60). */}
                  <span className="block text-xs break-words" data-testid="detalle-ranking">
                    {detalleRanking(t)}
                  </span>
                  <span className="block text-xs text-tinta-suave">
                    Terminado: {formatFechaHora(t.finished_at ?? t.created_at)}
                  </span>
                </span>
                <Boton
                  tamano="sm"
                  variante="secundario"
                  cargando={enCurso === t.id}
                  disabled={enCurso !== null}
                  aria-label={`Descargar el ZIP del ranking: ${t.title} (${detalleRanking(t)})`}
                  onClick={() => void descargar(t)}
                >
                  ZIP del ranking
                </Boton>
              </li>
            ))}
          </ul>
        )}
        <MensajeError
          error={zip.error}
          titulo="No se pudo descargar el ZIP del ranking"
          onCerrar={zip.limpiarError}
        />
        {noEncontrado && (
          <p data-testid="ranking-no-encontrado">
            Ese ranking ya no está en la memoria del servidor (se guardan los últimos o se
            reinició). Para obtener su ZIP, vuelve a calcularlo en «3. Cointegración» con
            «Reproducir un ranking» y su <code className="font-mono">ranking_config.json</code>: usa
            las mismas instantáneas de la caché local.
          </p>
        )}
        {descargado && (
          <p role="status" className="text-evidencia" data-testid="zip-ranking-descargado">
            <span aria-hidden="true">✅</span> ZIP del ranking descargado: {descargado}.
          </p>
        )}
      </div>
    </Tarjeta>
  );
}

// -------------------------------------------------------------------------------- avance

/** ZIP del avance por ventanas de la configuración fijada (lo recalcula el servidor). */
function AvanceDelAnalisis({ excelEs }: { excelEs: boolean }) {
  const configFijada = useLab((s) => s.configFijada);

  return (
    <Tarjeta titulo="Avance por ventanas del análisis actual">
      <div className="space-y-3 text-sm" data-testid="avance-exportable">
        <p>
          El avance por ventanas (walk-forward) se calcula y se explica en «6. Backtest y riesgo».
          Aquí se descarga su ZIP para la configuración fijada del último análisis: el servidor lo
          recalcula (ventana de estimación de {formatEntero(ESTIMACION_AVANCE)} observaciones y
          tramo de evaluación de {formatEntero(EVALUACION_AVANCE)}, fijos) solo con formación y
          validación.
        </p>
        {configFijada ? (
          <AvanceConfig config={configFijada} excelEs={excelEs} />
        ) : (
          <p data-testid="avance-sin-config">
            Todavía no hay una configuración fijada: analiza un par (en «Exportar el análisis
            actual» o en la pestaña 3) para poder descargar su avance.
          </p>
        )}
      </div>
    </Tarjeta>
  );
}

function AvanceConfig({ config, excelEs }: { config: RunConfig; excelEs: boolean }) {
  const [descargado, setDescargado] = useState<string | null>(null);
  const zip = useAccion((signal, excel: boolean) => api.exportarAvance(config, excel, { signal }));
  const motivos = motivosSinAvance(config);
  const sintetico = configSintetica(config);
  const { pair, strategy } = config;

  const descargar = async () => {
    setDescargado(null);
    const d = await zip.ejecutar(excelEs);
    if (!d) return;
    guardarDescarga(d);
    setDescargado(`${d.nombre} (${formatTamano(d.blob.size)})`);
  };

  return (
    <>
      <p className="flex flex-wrap items-center gap-1.5">
        <span className="font-semibold">
          Par: {pair.a.symbol} / {pair.b.symbol}
        </span>
        {sintetico && <EtiquetaSintetico tamano="sm" />}
        {strategy?.entry_z != null && strategy.exit_z != null && strategy.stop_z != null && (
          <span>
            (entrada ±{z(strategy.entry_z)}, salida ±{z(strategy.exit_z)}, stop ±
            {z(strategy.stop_z)})
          </span>
        )}
      </p>
      {motivos.length > 0 ? (
        <div data-testid="avance-no-exportable">
          <p className="font-semibold">No se puede calcular el avance de esta configuración:</p>
          <ul className="list-disc space-y-1 pl-5">
            {motivos.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      ) : (
        <Boton
          variante="secundario"
          cargando={zip.cargando}
          onClick={() => void descargar()}
          data-testid="exportar-avance-8"
        >
          Descargar el ZIP del avance por ventanas
        </Boton>
      )}
      {zip.cargando && <Cargando texto="Recalculando el avance por ventanas en el servidor…" />}
      <MensajeError
        error={zip.error}
        titulo="No se pudo exportar el avance por ventanas"
        onCerrar={zip.limpiarError}
      />
      {descargado && (
        <p role="status" className="text-evidencia" data-testid="zip-avance-descargado">
          <span aria-hidden="true">✅</span> ZIP del avance descargado: {descargado}.
        </p>
      )}
      <p className="text-tinta-suave">
        No es la prueba: las ventanas recorren solo formación y validación, y el periodo de prueba
        sigue reservado para un estudio. Si el par o sus umbrales se eligieron mirando estos datos,
        el avance sigue siendo optimista.
      </p>
    </>
  );
}

// ------------------------------------------------------------------------------- rejilla

/** La rejilla no tiene ZIP: su procedencia viaja en run_config.json (threshold_tuning). */
function ProcedenciaRejilla() {
  const registro = useLab((s) => s.registroUmbrales);
  return (
    <Tarjeta titulo="Rejilla de umbrales">
      <div className="space-y-2 text-sm" data-testid="procedencia-rejilla-8">
        <p>
          La rejilla de umbrales (en «5. Estrategia») no tiene ZIP propio: solo informa, en la
          validación. Si usas unos umbrales de la rejilla, su procedencia (par, K combinaciones,
          celda elegida y si los editaste a mano) viaja en la clave{' '}
          <code className="font-mono">threshold_tuning</code> del run_config.json, de los estudios y
          del ranking.
        </p>
        {registro ? (
          <p data-testid="procedencia-actual">
            Umbrales actuales elegidos en la rejilla de {registro.pair_label} entre K ={' '}
            {formatEntero(registro.k_evaluated)} combinaciones: entrada ±
            {z(registro.applied.entry_z)}, salida ±{z(registro.applied.exit_z)}, stop ±
            {z(registro.applied.stop_z)}
            {registro.edited_after ? ' (editados a mano después)' : ''}. Su validación es optimista:
            elegir el mayor de K resultados sobreajusta a la validación.
          </p>
        ) : (
          <p data-testid="sin-procedencia">
            Los umbrales actuales no salen de la rejilla: el run_config.json no lleva{' '}
            <code className="font-mono">threshold_tuning</code>.
          </p>
        )}
      </div>
    </Tarjeta>
  );
}
