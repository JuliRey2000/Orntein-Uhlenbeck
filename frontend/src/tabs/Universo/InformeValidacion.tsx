/**
 * Informe de validación de datos del par (POST /api/data/validate, sección 2.3): se
 * ejecuta solo al cambiar el par (o los parámetros que lo afectan) y antes de cualquier
 * análisis. Muestra cada comprobación con su resultado, las incidencias tal como las
 * explica la API y el estado al que lleva un bloqueo (⛔ Datos insuficientes).
 */
import { useEffect, useRef } from 'react';

import type { ValidationIssueOut, ValidationOut } from '@/api/schema';
import {
  Aviso,
  Boton,
  Cargando,
  Dato,
  EstadoPar,
  EtiquetaSintetico,
  ListaDatos,
  MensajeError,
  Seccion,
  TablaDatos,
} from '@/components';
import { cx } from '@/lib/cx';
import { ETIQUETAS_CALENDARIO, ETIQUETAS_SEVERIDAD, tituloCausa } from '@/lib/estados';
import { formatEntero } from '@/lib/format';
import { selectParCompleto, useConfigEfectiva, useLab, useOperacion, useShallow } from '@/store';

import {
  ICONOS_COMPROBACION,
  TEXTOS_TONO,
  comprobacionesValidacion,
  listaFechas,
  resultadoValidacion,
  type TonoComprobacion,
} from './utilidades';

const ICONO_SEVERIDAD: Record<ValidationIssueOut['severity'], string> = {
  info: 'ℹ️',
  advertencia: '⚠️',
  error: '⛔',
};

const CLASES_TONO: Record<TonoComprobacion, string> = {
  ok: 'text-evidencia',
  info: 'text-info',
  aviso: 'text-advertencia',
  bloqueo: 'text-bloqueo',
};

/** Clave del par y de los parámetros que cambian la validación (para revalidar solo si cambian). */
function useClaveValidacion(): string | null {
  const par = useLab((s) => s.par);
  const completo = useLab(selectParCompleto);
  const { analysis } = useConfigEfectiva();
  if (!completo) return null;
  return JSON.stringify([
    par.a,
    par.b,
    par.execA,
    par.execB,
    analysis.spread_type,
    analysis.min_train_obs,
    analysis.split.train,
  ]);
}

function Resumen({ v }: { v: ValidationOut }) {
  const resultado = resultadoValidacion(v);
  const tono =
    resultado === 'bloqueado' ? 'error' : resultado === 'incidencias' ? 'advertencia' : 'exito';
  const titulo =
    resultado === 'bloqueado'
      ? 'Análisis bloqueado por los datos'
      : resultado === 'incidencias'
        ? 'Datos utilizables, con incidencias que conviene revisar'
        : 'Datos aptos para el análisis';
  return (
    <Aviso tono={tono} titulo={titulo}>
      <p data-testid="resumen-validacion">{v.status_message}</p>
      {resultado === 'bloqueado' && (
        <div className="mt-2 space-y-1">
          <p>Con este bloqueo, el estado del par será:</p>
          <EstadoPar estado="datos_insuficientes" compacto />
        </div>
      )}
    </Aviso>
  );
}

export function InformeValidacion() {
  const validacion = useLab((s) => s.validacion);
  const validar = useLab((s) => s.validar);
  const completo = useLab(selectParCompleto);
  const { cargando, error } = useOperacion('validar');
  const { analysis } = useConfigEfectiva();
  const clave = useClaveValidacion();
  const ultima = useRef<string | null>(null);
  const { a, b } = useLab(useShallow((s) => ({ a: s.series.a, b: s.series.b })));

  // Se valida una vez por cada par (o cambio de parámetros que lo afecte), nunca en bucle.
  useEffect(() => {
    if (clave === null) {
      ultima.current = null;
      return;
    }
    if (ultima.current === clave) return;
    ultima.current = clave;
    void validar();
  }, [clave, validar]);

  const comprobaciones = validacion
    ? comprobacionesValidacion(validacion, analysis.spread_type)
    : [];
  const incidencias = validacion?.issues ?? [];

  return (
    <Seccion
      id="informe-validacion"
      titulo={
        <span className="flex flex-wrap items-center gap-2">
          Informe de validación
          {validacion?.synthetic && <EtiquetaSintetico tamano="sm" />}
        </span>
      }
      ayuda="Antes de cualquier análisis se revisan los datos: si algo los invalida, el par no se analiza a ciegas."
      descripcion={
        <p>
          Antes de buscar relaciones hay que confiar en los datos: fechas en orden, sin días
          inventados, precios positivos, la misma moneda y suficiente historia. Nada se rellena: lo
          que falta se informa y se excluye.
        </p>
      }
      acciones={
        completo ? (
          <Boton tamano="sm" cargando={cargando} onClick={() => void validar()}>
            Volver a validar
          </Boton>
        ) : undefined
      }
    >
      {!completo && (
        <p className="rounded-lg border border-dashed border-borde bg-superficie px-4 py-6 text-center text-sm text-tinta-suave">
          El informe aparece cuando el par tiene sus dos series (A y B).
        </p>
      )}
      {completo && cargando && <Cargando texto="Validando los datos del par…" />}
      {completo && (
        <MensajeError
          error={error}
          titulo="No se pudo validar el par"
          onReintentar={() => void validar()}
        />
      )}
      {completo && validacion && (
        <div className={cx('space-y-4', cargando && 'opacity-60')} data-testid="informe-validacion">
          <Resumen v={validacion} />

          <ListaDatos>
            <Dato
              etiqueta="Calendario"
              valor={validacion.calendar ? ETIQUETAS_CALENDARIO[validacion.calendar] : '—'}
              ayuda="Bolsa: días de negociación comunes. Cripto: 7 días. Mixto: solo los días de bolsa. Siempre intersección, sin rellenar."
            />
            <Dato
              etiqueta="Observaciones comunes"
              valor={formatEntero(validacion.n_aligned ?? 0)}
              ayuda="Fechas en las que hay precio de A y de B (intersección)."
            />
            <Dato
              etiqueta="En formación (estimadas)"
              valor={formatEntero(validacion.n_train_estimate ?? 0)}
              unidad={`mínimo ${formatEntero(validacion.min_train_obs ?? 500)}`}
              ayuda="Observaciones del primer tramo (por defecto el 60 %), donde se estiman las pruebas. Por debajo del mínimo, «⛔ Datos insuficientes»."
            />
            <Dato
              etiqueta="Solo en A / solo en B"
              valor={`${formatEntero(validacion.only_in_a ?? 0)} / ${formatEntero(validacion.only_in_b ?? 0)}`}
              ayuda="Fechas que tiene una serie y no la otra: se excluyen, nunca se rellenan."
            />
            <Dato
              etiqueta="Spread logarítmico"
              valor={validacion.log_spread_allowed === false ? 'Bloqueado' : 'Permitido'}
              ayuda="Exige precios estrictamente positivos (usa logaritmos)."
            />
            <Dato
              etiqueta="Monedas"
              valor={
                validacion.currency_mismatch
                  ? `Distintas (${[a?.asset.currency, b?.asset.currency].map((m) => m ?? '¿?').join(' y ')})`
                  : (a?.asset.currency ?? '—')
              }
              ayuda="Con monedas distintas el análisis se bloquea en esta versión (no se convierte el tipo de cambio)."
            />
          </ListaDatos>

          <div
            className="overflow-x-auto rounded-lg border border-borde bg-superficie"
            role="region"
            aria-label="Comprobaciones de los datos"
            tabIndex={0}
          >
            <table className="w-full border-collapse text-sm">
              <caption className="px-3 pt-2 pb-1 text-left text-sm font-semibold">
                Comprobaciones de los datos
              </caption>
              <thead className="bg-fondo">
                <tr>
                  <th
                    scope="col"
                    className="border-b border-borde px-3 py-1.5 text-left text-xs text-tinta-suave"
                  >
                    Comprobación
                  </th>
                  <th
                    scope="col"
                    className="border-b border-borde px-3 py-1.5 text-left text-xs text-tinta-suave"
                  >
                    Resultado
                  </th>
                  <th
                    scope="col"
                    className="border-b border-borde px-3 py-1.5 text-left text-xs text-tinta-suave"
                  >
                    Detalle
                  </th>
                </tr>
              </thead>
              <tbody>
                {comprobaciones.map((c) => (
                  <tr
                    key={c.clave}
                    className="border-b border-borde-suave last:border-b-0"
                    data-comprobacion={c.clave}
                    data-tono={c.tono}
                  >
                    <th scope="row" className="px-3 py-1.5 text-left align-top font-medium">
                      {c.titulo}
                      <span className="block text-xs font-normal text-tinta-suave">{c.ayuda}</span>
                    </th>
                    <td
                      className={cx(
                        'px-3 py-1.5 align-top font-semibold whitespace-nowrap',
                        CLASES_TONO[c.tono],
                      )}
                    >
                      <span aria-hidden="true">{ICONOS_COMPROBACION[c.tono]} </span>
                      {TEXTOS_TONO[c.tono]}
                    </td>
                    <td className="px-3 py-1.5 align-top">{c.resultado}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <TablaDatos
            titulo="Limpieza de cada serie"
            densa
            filas={validacion.series}
            claveFila={(s, i) => `${s.symbol}-${i}`}
            columnas={[
              {
                clave: 'serie',
                titulo: 'Serie',
                valor: (s) => <code className="font-mono">{s.symbol}</code>,
              },
              {
                clave: 'raw',
                titulo: 'Recibidas',
                numerica: true,
                valor: (s) => formatEntero(s.n_raw),
                ayuda: 'Filas recibidas del proveedor o del archivo.',
              },
              {
                clave: 'clean',
                titulo: 'Tras limpieza',
                numerica: true,
                valor: (s) => formatEntero(s.n_clean),
                ayuda:
                  'Observaciones válidas tras quitar duplicados y faltantes (sin rellenar nada).',
              },
              {
                clave: 'dup',
                titulo: 'Duplicadas',
                numerica: true,
                valor: (s) => formatEntero(s.duplicates_removed ?? 0),
                ayuda: 'Fechas repetidas: se conserva la última aparición.',
              },
              {
                clave: 'falt',
                titulo: 'Faltantes',
                numerica: true,
                valor: (s) => formatEntero(s.missing_values ?? 0),
                ayuda: 'Precios vacíos: se eliminan, nunca se rellenan.',
              },
              {
                clave: 'nopos',
                titulo: 'Precios ≤ 0',
                numerica: true,
                valor: (s) => formatEntero(s.non_positive ?? 0),
                ayuda: 'Impiden el spread logarítmico.',
              },
              {
                clave: 'saltos',
                titulo: 'Saltos > 50 %',
                numerica: true,
                valor: (s) => formatEntero((s.suspicious_jumps ?? []).length),
                ayuda: 'Variaciones diarias sospechosas (posible split o dividendo mal ajustado).',
              },
              {
                clave: 'huecos',
                titulo: 'Huecos cripto',
                numerica: true,
                valor: (s) => formatEntero((s.crypto_gaps ?? []).length),
                ayuda: 'Días que faltan en una serie cripto (que cotiza los 7 días).',
              },
              {
                clave: 'orden',
                titulo: 'Orden',
                valor: (s) => (s.unsorted ? 'Se ordenó' : 'Correcto'),
                ayuda: 'Si las fechas no venían en orden cronológico.',
              },
            ]}
          />

          <TablaDatos
            titulo={`Incidencias (${formatEntero(incidencias.length)})`}
            densa
            filas={incidencias}
            claveFila={(i, n) => `${i.code}-${i.symbol ?? 'par'}-${n}`}
            vacio="Sin incidencias."
            columnas={[
              {
                clave: 'sev',
                titulo: 'Severidad',
                valor: (i) => (
                  <span className="whitespace-nowrap">
                    <span aria-hidden="true">{ICONO_SEVERIDAD[i.severity]} </span>
                    {ETIQUETAS_SEVERIDAD[i.severity]}
                  </span>
                ),
              },
              { clave: 'tipo', titulo: 'Tipo', valor: (i) => tituloCausa(i.code) },
              {
                clave: 'serie',
                titulo: 'Serie',
                valor: (i) => (i.symbol ? <code className="font-mono">{i.symbol}</code> : 'El par'),
              },
              { clave: 'msg', titulo: 'Explicación', valor: (i) => i.message },
              {
                clave: 'fechas',
                titulo: 'Fechas',
                valor: (i) => ((i.dates ?? []).length ? listaFechas(i.dates ?? [], 3) : '—'),
              },
            ]}
          />
        </div>
      )}
    </Seccion>
  );
}
