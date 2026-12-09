/**
 * Estudio abierto: estado de la prueba (con la marca de contaminación y su texto), división
 * y parámetros congelados, cambio de parámetros (avisando de la contaminación), ejecución
 * de la prueba UNA vez con confirmación explícita, su resultado y el historial.
 */
import { useState } from 'react';

import type { StudyOut, StudyTestOut } from '@/api';
import { aApiError } from '@/api';
import {
  Aviso,
  BannerIlustrativo,
  Boton,
  Cargando,
  Dato,
  DialogoConfirmacion,
  EtiquetaSintetico,
  ListaAvisos,
  ListaDatos,
  MensajeError,
  TablaDatos,
  Tarjeta,
} from '@/components';
import {
  formatEntero,
  formatFechaHora,
  formatMoneda,
  formatNumber,
  formatPb,
  formatPorcentaje,
  formatRangoFechas,
} from '@/lib/format';
import {
  DEFECTOS_ANALISIS,
  DEFECTOS_COSTES,
  DEFECTOS_ESTRATEGIA,
  useConfigEfectiva,
  useLab,
  useOperacion,
} from '@/store';

import { ResumenSegmentos } from './ResultadoBacktest';
import {
  cambiosParaEstudio,
  cambiosRespectoA,
  desplazarA,
  diferenciasConEstudio,
  etiquetaOrigenPrueba,
  monedaDeConfig,
  nombreSeccion,
  segmentosOrdenados,
  textoValor,
  umbralesDe,
  ventanaRecalibracionDe,
  type DiferenciaParametro,
} from './utilidades';
import { VistaSegmento } from './VistaSegmento';

const n = (x: number | null | undefined) => formatNumber(x, { decimales: 2, minDecimales: 0 });

/** Marca y texto del estado de la prueba (contaminada, ejecutada o reservada). */
function EstadoPrueba({ estudio }: { estudio: StudyOut }) {
  if (estudio.contaminated) {
    // El texto de la API ya suele incluir el motivo y que la marca es permanente: no se
    // repite. El motivo solo se añade si el texto no lo contiene.
    const texto = estudio.contamination_text.trim();
    const motivo = estudio.contamination_reason?.trim() ?? '';
    const mostrarMotivo = motivo !== '' && !texto.includes(motivo);
    return (
      <div data-testid="marca-contaminada">
        <Aviso tono="error" titulo="PRUEBA CONTAMINADA">
          {texto ? (
            <p>{texto}</p>
          ) : (
            <p>
              La marca es permanente (también en las exportaciones): los resultados de la prueba de
              este estudio ya no son una evaluación fuera de muestra.
            </p>
          )}
          {mostrarMotivo && (
            <p className="mt-1">
              <strong>Motivo:</strong> {motivo}
            </p>
          )}
        </Aviso>
      </div>
    );
  }
  return (
    <div data-testid="estado-prueba">
      <Aviso
        tono="info"
        titulo={
          estudio.test_viewed
            ? 'Prueba ejecutada (no contaminada)'
            : 'Prueba reservada: sin ejecutar'
        }
      >
        {estudio.contamination_text}
      </Aviso>
    </div>
  );
}

export function EstudioActivo() {
  const activo = useLab((s) => s.estudioActivo);
  const prueba = useLab((s) => s.pruebaEstudio);
  const actualizarEstudio = useLab((s) => s.actualizarEstudio);
  const ejecutarPrueba = useLab((s) => s.ejecutarPruebaEstudio);
  const cerrarEstudio = useLab((s) => s.cerrarEstudio);
  const setEstrategia = useLab((s) => s.setEstrategia);
  const setCostes = useLab((s) => s.setCostes);
  const setAnalisis = useLab((s) => s.setAnalisis);
  const limpiarError = useLab((s) => s.limpiarError);
  const opEstudio = useOperacion('estudio');
  const opPrueba = useOperacion('prueba');
  const efectiva = useConfigEfectiva();
  const [dialogo, setDialogo] = useState<'cambios' | 'prueba' | null>(null);
  const [cargados, setCargados] = useState(false);

  if (!activo) return null;
  const doc = activo.study;
  const config = doc.config;
  const split = config.frozen_split;
  const moneda = monedaDeConfig(config);
  const difs = diferenciasConEstudio(config, efectiva);
  const ejecuciones = doc.test_runs ?? [];
  const propias = ejecuciones.filter((r) => (r.source ?? 'prueba') !== 'otro_estudio');
  const cambios = doc.changes ?? [];
  const pruebaDeEste = prueba && prueba.study.study.id === doc.id ? prueba : null;
  const s = config.strategy;
  const c = config.costs;

  function cargarEnLaboratorio() {
    const porSeccion = (sec: DiferenciaParametro['seccion']) => difs.some((d) => d.seccion === sec);
    if (porSeccion('strategy'))
      setEstrategia(cambiosRespectoA(config.strategy, DEFECTOS_ESTRATEGIA));
    if (porSeccion('costs')) setCostes(cambiosRespectoA(config.costs, DEFECTOS_COSTES));
    if (porSeccion('analysis'))
      setAnalisis(cambiosRespectoA(config.analysis, DEFECTOS_ANALISIS, ['split']));
    setCargados(true);
  }

  async function aplicarCambios() {
    const r = await actualizarEstudio(cambiosParaEstudio(difs));
    if (r) setDialogo(null);
  }

  async function confirmarPrueba() {
    setDialogo(null);
    await ejecutarPrueba();
    desplazarA('bt-resultado-prueba');
  }

  const errorPrueba = opPrueba.error ? aApiError(opPrueba.error) : null;

  return (
    <section
      id="bt-estudio-activo"
      aria-labelledby="titulo-estudio-activo"
      className="space-y-4 rounded-lg border-2 border-acento-suave p-4"
      data-testid="estudio-activo"
    >
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4
            id="titulo-estudio-activo"
            className="flex flex-wrap items-center gap-2 text-base font-bold"
          >
            Estudio abierto: «{doc.name || 'Sin nombre'}»
            {activo.synthetic && <EtiquetaSintetico tamano="sm" />}
          </h4>
          <p className="text-xs text-tinta-suave">
            {config.pair.a.symbol} / {config.pair.b.symbol} · creado{' '}
            {formatFechaHora(doc.created_at)} · última modificación{' '}
            {formatFechaHora(doc.updated_at)} · id {doc.id}
          </p>
        </div>
        <Boton tamano="sm" onClick={cerrarEstudio}>
          Cerrar el estudio
        </Boton>
      </header>

      {opEstudio.cargando && <Cargando texto="Actualizando el estudio…" />}
      <EstadoPrueba estudio={activo} />
      {activo.warning && (
        <Aviso tono="advertencia" titulo="Aviso tras el último cambio">
          {activo.warning}
        </Aviso>
      )}

      <div className="space-y-4">
        <Tarjeta titulo="División congelada">
          {split ? (
            <ListaDatos>
              <Dato
                etiqueta="Formación"
                valor={`${formatRangoFechas(split.train_start, split.train_end)} (${formatEntero(split.n_train)} obs.)`}
              />
              <Dato
                etiqueta="Validación"
                valor={`${formatRangoFechas(split.validation_start, split.validation_end)} (${formatEntero(split.n_validation)} obs.)`}
              />
              <Dato
                etiqueta="Prueba"
                valor={`${formatRangoFechas(split.test_start, split.test_end)} (${formatEntero(split.n_test)} obs.)`}
                ayuda="Último tramo de los datos: solo se simula al ejecutar la prueba de este estudio."
              />
            </ListaDatos>
          ) : (
            <p className="text-sm text-tinta-suave">El estudio no tiene una división congelada.</p>
          )}
        </Tarjeta>
        <Tarjeta titulo="Parámetros guardados en el estudio">
          <ListaDatos>
            <Dato
              etiqueta="Umbrales en z"
              valor={`entrada ±${n(s?.entry_z)}, salida ±${n(s?.exit_z)}, stop ±${n(s?.stop_z)}`}
            />
            <Dato etiqueta="Stop monetario" valor={formatPorcentaje(s?.stop_loss_pct, 1)} />
            <Dato etiqueta="Capital inicial" valor={formatMoneda(s?.initial_capital, moneda)} />
            <Dato
              etiqueta="Exposición y apalancamiento"
              valor={`${formatPorcentaje(s?.gross_exposure_target, 0)} · máx. ${n(s?.max_leverage)}×`}
            />
            <Dato
              etiqueta="Comisión y slippage"
              valor={`${formatPb(c?.commission_bps)} · ${formatPb(c?.slippage_bps_equity)} / ${formatPb(c?.slippage_bps_crypto)}`}
            />
            <Dato
              etiqueta="Préstamo y financiación"
              valor={`${formatPorcentaje(c?.borrow_rate_annual, 1)} · ${formatPorcentaje(c?.financing_rate_annual, 1)} anual`}
            />
          </ListaDatos>
        </Tarjeta>
      </div>

      <Tarjeta titulo="Cambiar los parámetros del estudio">
        <div className="space-y-3 text-sm">
          <p className="text-tinta-suave">
            Los datos del par y la división no cambian nunca. Los parámetros se cambian así:
            edítalos en «5. Estrategia» (si quieres partir de los del estudio, cárgalos primero) y
            aplica aquí las diferencias. Cada cambio queda registrado.
            {activo.test_viewed
              ? ' La prueba de este estudio YA se ejecutó: cualquier cambio lo marcará como «prueba contaminada» de forma permanente.'
              : ' Mientras la prueba no se ejecute, cambiar parámetros no contamina nada.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <Boton tamano="sm" onClick={cargarEnLaboratorio} disabled={difs.length === 0}>
              Cargar los parámetros del estudio en 5. Estrategia
            </Boton>
          </div>
          {cargados && difs.length === 0 && (
            <p className="text-xs text-tinta-suave">
              Parámetros del estudio cargados en el laboratorio (el par actual no cambia).
            </p>
          )}
          {difs.length === 0 ? (
            <p data-testid="sin-diferencias">
              Los parámetros actuales del laboratorio coinciden con los del estudio.
            </p>
          ) : (
            <>
              <TablaDatos
                titulo="Diferencias entre el estudio y el laboratorio"
                filas={difs}
                claveFila={(d) => `${d.seccion}.${d.campo}`}
                densa
                columnas={[
                  { clave: 'sec', titulo: 'Sección', valor: (d) => nombreSeccion(d.seccion) },
                  {
                    clave: 'campo',
                    titulo: 'Parámetro',
                    valor: (d) => <code className="font-mono text-xs">{d.campo}</code>,
                  },
                  { clave: 'est', titulo: 'En el estudio', valor: (d) => textoValor(d.estudio) },
                  { clave: 'act', titulo: 'En el laboratorio', valor: (d) => textoValor(d.actual) },
                ]}
              />
              <Boton
                variante={activo.test_viewed ? 'peligro' : 'secundario'}
                onClick={() => setDialogo('cambios')}
                data-testid="boton-aplicar-cambios"
              >
                Aplicar estos {formatEntero(difs.length)} cambios al estudio…
              </Boton>
            </>
          )}
        </div>
      </Tarjeta>

      <Tarjeta titulo="Prueba fuera de muestra">
        <div className="space-y-3 text-sm">
          <p>
            Simula formación, validación y <strong>prueba</strong> con la configuración guardada en
            el estudio (no con la del laboratorio).{' '}
            {propias.length > 0
              ? `Ejecutada ${formatEntero(propias.length)} ${propias.length === 1 ? 'vez' : 'veces'} en este estudio.`
              : 'Todavía no se ha ejecutado.'}
          </p>
          <Boton
            variante="primario"
            onClick={() => setDialogo('prueba')}
            cargando={opPrueba.cargando}
            disabled={!split?.test_start}
            data-testid="boton-prueba"
          >
            {activo.test_viewed
              ? 'Volver a ejecutar la prueba…'
              : 'Ejecutar la prueba fuera de muestra…'}
          </Boton>
          {opPrueba.cargando && (
            <Cargando texto="Ejecutando la prueba (formación, validación y prueba)…" />
          )}
          <MensajeError
            error={opPrueba.error}
            titulo="No se pudo ejecutar la prueba"
            onCerrar={() => limpiarError('prueba')}
          />
          {errorPrueba?.code === 'PRUEBA_NO_SIMULABLE' && (
            <Aviso tono="info">
              La prueba no se puede simular con este estudio (por ejemplo, porque la estrategia está
              bloqueada para el par o el periodo de prueba no tiene datos suficientes). El intento
              no cuenta como prueba vista.
            </Aviso>
          )}
          {errorPrueba?.code === 'SIN_PERIODO_PRUEBA' && (
            <Aviso tono="info">
              La división de este estudio no reserva un periodo de prueba (prueba = 0 %), así que no
              hay nada que ejecutar.
            </Aviso>
          )}
        </div>
      </Tarjeta>

      {pruebaDeEste && <ResultadoPrueba resultado={pruebaDeEste} estudio={activo} />}

      <div className="grid gap-4 lg:grid-cols-2">
        <Tarjeta titulo="Ejecuciones de la prueba">
          <TablaDatos
            titulo="Ejecuciones registradas de la prueba"
            ocultarTitulo
            filas={ejecuciones}
            claveFila={(r, i) => `${r.at}-${i}`}
            densa
            vacio="La prueba no se ha ejecutado."
            columnas={[
              { clave: 'at', titulo: 'Fecha', valor: (r) => formatFechaHora(r.at) },
              { clave: 'origen', titulo: 'Origen', valor: (r) => etiquetaOrigenPrueba(r) },
              {
                clave: 'hash',
                titulo: 'Configuración',
                ayuda: 'Huella (hash) de la configuración con la que se ejecutó.',
                valor: (r) => (
                  <code className="font-mono text-xs">{r.config_hash.slice(0, 12)}</code>
                ),
              },
            ]}
          />
        </Tarjeta>
        <Tarjeta titulo="Cambios registrados">
          <TablaDatos
            titulo="Cambios de configuración registrados"
            ocultarTitulo
            filas={cambios}
            claveFila={(ch, i) => `${ch.at}-${i}`}
            densa
            vacio="Sin cambios desde que se creó el estudio."
            columnas={[
              { clave: 'at', titulo: 'Fecha', valor: (ch) => formatFechaHora(ch.at) },
              { clave: 'campos', titulo: 'Campos', valor: (ch) => ch.fields.join(', ') },
              {
                clave: 'tras',
                titulo: '¿Después de ver la prueba?',
                valor: (ch) =>
                  ch.after_test ? <strong className="text-bloqueo">Sí (contamina)</strong> : 'No',
              },
            ]}
          />
        </Tarjeta>
      </div>
      <p className="text-xs text-tinta-suave">{activo.note}</p>

      {dialogo === 'cambios' && (
        <DialogoConfirmacion
          titulo={
            activo.test_viewed
              ? '¿Cambiar parámetros después de ver la prueba?'
              : '¿Aplicar los cambios al estudio?'
          }
          textoConfirmar={
            activo.test_viewed ? 'Sí, cambiar y contaminar la prueba' : 'Aplicar los cambios'
          }
          peligro={activo.test_viewed}
          cargando={opEstudio.cargando}
          onConfirmar={() => void aplicarCambios()}
          onCancelar={() => setDialogo(null)}
          testId="dialogo-cambios"
        >
          <ul className="list-disc space-y-0.5 pl-5">
            {difs.map((d) => (
              <li key={`${d.seccion}.${d.campo}`}>
                {nombreSeccion(d.seccion)} · <code className="font-mono text-xs">{d.campo}</code>:{' '}
                {textoValor(d.estudio)} → {textoValor(d.actual)}
              </li>
            ))}
          </ul>
          {activo.test_viewed ? (
            <Aviso tono="error" titulo="La prueba quedará contaminada para siempre">
              Ya viste la prueba de este estudio. Si cambias cualquier parámetro, el estudio quedará
              marcado como «prueba contaminada» de forma permanente, aunque después vuelvas a los
              valores originales: la prueba habría servido para elegir los parámetros.
            </Aviso>
          ) : (
            <p>
              La prueba todavía no se ha ejecutado, así que el cambio no la contamina. Queda
              registrado en el historial del estudio.
            </p>
          )}
          <MensajeError error={opEstudio.error} titulo="No se pudo cambiar el estudio" />
        </DialogoConfirmacion>
      )}

      {dialogo === 'prueba' && (
        <DialogoConfirmacion
          titulo={
            activo.test_viewed
              ? '¿Volver a ejecutar la prueba?'
              : '¿Ejecutar ahora la prueba fuera de muestra?'
          }
          textoConfirmar={
            activo.test_viewed ? 'Sí, volver a ejecutarla' : 'Sí, ejecutar la prueba una vez'
          }
          onConfirmar={() => void confirmarPrueba()}
          onCancelar={() => setDialogo(null)}
          testId="dialogo-prueba"
        >
          {activo.test_viewed ? (
            <>
              <p>
                La prueba de este estudio ya se ejecutó. Con la misma configuración el resultado es
                el mismo; la nueva ejecución quedará registrada.
              </p>
              {activo.contaminated && (
                <p className="font-semibold text-bloqueo">
                  Este estudio está marcado como «prueba contaminada»: el resultado no es una
                  evaluación fuera de muestra.
                </p>
              )}
            </>
          ) : (
            <>
              <p>
                La prueba es el último tramo de los datos
                {split?.test_start
                  ? ` (${formatRangoFechas(split.test_start, split.test_end)})`
                  : ''}{' '}
                y hasta ahora no ha influido en ninguna decisión. Por eso se ejecuta{' '}
                <strong>una sola vez</strong>: es la única medida de cómo se comportaría la
                estrategia con datos que no usaste para elegirla.
              </p>
              <p>
                Después de verla, cambiar cualquier parámetro de este estudio lo marcará como
                «prueba contaminada» de forma permanente (también en las exportaciones). Antes de
                seguir, asegúrate de haber terminado de elegir los parámetros con formación y
                validación.
              </p>
              <p className="text-tinta-suave">
                Se usará la configuración del estudio: entrada ±{n(s?.entry_z)}, salida ±
                {n(s?.exit_z)}, stop ±{n(s?.stop_z)}, capital{' '}
                {formatMoneda(s?.initial_capital, moneda)}.
              </p>
            </>
          )}
        </DialogoConfirmacion>
      )}
    </section>
  );
}

function ResultadoPrueba({
  resultado,
  estudio,
}: {
  resultado: StudyTestOut;
  /** Estado ACTUAL del estudio: si se contaminó después de esta ejecución, manda él. */
  estudio: StudyOut;
}) {
  const b = resultado.backtest;
  const segmentos = segmentosOrdenados(b);
  const pruebaSeg = segmentos.find((x) => x.segment === 'prueba') ?? null;
  const moneda = monedaDeConfig(b.config);
  const contaminadoDespues = estudio.contaminated && !resultado.contaminated;
  return (
    <section id="bt-resultado-prueba" className="space-y-3" data-testid="resultado-prueba">
      <h4 className="text-base font-bold">Resultado de la prueba fuera de muestra</h4>
      {resultado.contaminated || estudio.contaminated ? (
        <div data-testid="resultado-contaminado">
          <Aviso tono="error" titulo="PRUEBA CONTAMINADA">
            {contaminadoDespues ? (
              <>
                <p>
                  Este resultado se obtuvo antes de cambiar los parámetros, pero el estudio quedó
                  contaminado después de verlo: ya no es una evaluación fuera de muestra.
                </p>
                <p className="mt-1">{estudio.contamination_text}</p>
              </>
            ) : (
              resultado.contamination_text
            )}
          </Aviso>
        </div>
      ) : (
        <Aviso tono="info" titulo="Prueba no contaminada">
          {resultado.contamination_text}
        </Aviso>
      )}
      {!b.strategy_allowed && (
        <Aviso tono="error" titulo="La estrategia está bloqueada para este par">
          {b.blocked_reason}
        </Aviso>
      )}
      {b.strategy_allowed && b.illustrative_only && (
        <BannerIlustrativo banner={b.illustrative_banner} motivos={b.illustrative_reasons} />
      )}
      <ListaAvisos avisos={b.analysis_warnings} tono="advertencia" titulo="Avisos del análisis" />
      {segmentos.length > 0 && (
        <ResumenSegmentos
          segmentos={segmentos}
          moneda={moneda}
          titulo="Formación, validación y prueba (configuración del estudio)"
        />
      )}
      {pruebaSeg && (
        <VistaSegmento
          seg={pruebaSeg}
          moneda={moneda}
          umbrales={umbralesDe(b)}
          sintetico={b.synthetic ?? false}
          idBase="prueba"
          ventanaRecalibracion={ventanaRecalibracionDe(b)}
        />
      )}
    </section>
  );
}
