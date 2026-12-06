/**
 * El par elegido: ficha de metadatos de cada serie (sección 2.2), qué se analiza y qué se
 * opera, elección explícita del proxy de las piernas no ejecutables, avisos de la última
 * carga y datos del par SINTÉTICO generado.
 */
import { ApiError, esMetaSintetica } from '@/api';
import type { SeriesMetaOut } from '@/api/schema';
import {
  Aviso,
  Boton,
  EtiquetaSintetico,
  FichaSerie,
  ListaAvisos,
  MensajeError,
  Seccion,
  TablaDatos,
  Tarjeta,
} from '@/components';
import { formatNumber } from '@/lib/format';
import { useLab, useOperacion, useShallow } from '@/store';

import { SugerenciaSinRed, type VistaDatos } from './Comunes';
import { ElegirProxy } from './ElegirProxy';
import { CODIGOS_SIN_RED, esNoEjecutable } from './utilidades';

function textoPierna(meta: SeriesMetaOut | null, ejecutable: SeriesMetaOut | null) {
  if (!meta) return { analiza: '—', opera: '—' };
  const analiza = meta.asset.symbol;
  if (ejecutable) return { analiza, opera: ejecutable.asset.symbol };
  if (esNoEjecutable(meta)) return { analiza, opera: 'sin elegir (simulación bloqueada)' };
  return { analiza, opera: analiza };
}

function Pierna({
  pierna,
  meta,
  ejecutable,
  onInicioCarga,
}: {
  pierna: 'a' | 'b';
  meta: SeriesMetaOut | null;
  ejecutable: SeriesMetaOut | null;
  onInicioCarga: () => void;
}) {
  const quitarSerie = useLab((s) => s.quitarSerie);
  const letra = pierna.toUpperCase();
  if (!meta) {
    return (
      <div
        className="flex min-h-40 items-center justify-center rounded-lg border border-dashed border-borde bg-superficie p-4 text-center text-sm text-tinta-suave"
        data-testid={`pierna-vacia-${pierna}`}
      >
        Falta la serie {letra}. Elígela arriba (ejemplo, proveedor, CSV, caché o par SINTÉTICO).
      </div>
    );
  }
  return (
    <div className="space-y-2" data-testid={`pierna-${pierna}`}>
      <FichaSerie meta={meta} titulo={`Serie ${letra}`} ejecutable={ejecutable} />
      {ejecutable && (
        <FichaSerie
          meta={ejecutable}
          titulo={`Instrumento ejecutable de ${letra} (proxy elegido)`}
        />
      )}
      {esNoEjecutable(meta) && (
        <ElegirProxy
          key={meta.snapshot_id ?? meta.asset.symbol}
          pierna={pierna}
          meta={meta}
          ejecutable={ejecutable}
          onInicioCarga={onInicioCarga}
        />
      )}
      {!esNoEjecutable(meta) && ejecutable && (
        <div className="space-y-2" data-testid={`ejecutable-${pierna}`}>
          {/* Aunque la serie sea ejecutable, operar otra cosa tiene riesgo de base (G117). */}
          <Aviso
            tono="advertencia"
            titulo={`Pierna ${letra}: se analiza una serie y se opera otra`}
          >
            <p>
              Se analiza <code className="font-mono">{meta.asset.symbol}</code> y se opera{' '}
              <code className="font-mono">{ejecutable.asset.symbol}</code> (elegido por ti). La
              señal sale de una serie y el PnL de otra: hay <strong>riesgo de base</strong>. Si
              quieres operar {meta.asset.symbol}, quita el ejecutable.
            </p>
          </Aviso>
          <Boton
            tamano="sm"
            variante="peligro"
            onClick={() => quitarSerie(pierna === 'a' ? 'execA' : 'execB')}
          >
            Quitar el ejecutable de {letra}
          </Boton>
        </div>
      )}
      <div>
        <Boton tamano="sm" variante="sutil" onClick={() => quitarSerie(pierna)}>
          Quitar la serie {letra}
        </Boton>
      </div>
    </div>
  );
}

export function ParActual({
  mostrarErrorCarga,
  onInicioCarga,
  onIr,
}: {
  /** True si la última carga la inició este bloque (elección de proxy). */
  mostrarErrorCarga: boolean;
  onInicioCarga: () => void;
  onIr: (vista: VistaDatos) => void;
}) {
  const { a, b, execA, execB } = useLab(
    useShallow((s) => ({
      a: s.series.a,
      b: s.series.b,
      execA: s.series.execA,
      execB: s.series.execB,
    })),
  );
  const avisosCarga = useLab((s) => s.avisosCarga);
  const erroresCarga = useLab((s) => s.erroresCarga);
  const sintetico = useLab((s) => s.sintetico);
  const intercambiar = useLab((s) => s.intercambiarPiernas);
  const limpiarPar = useLab((s) => s.limpiarPar);
  const { error } = useOperacion('cargar');

  const hayAlgo = !!(a || b);
  const errorRedParcial = erroresCarga.find((e) => CODIGOS_SIN_RED.has(e.error.code));
  const piernaA = textoPierna(a, execA);
  const piernaB = textoPierna(b, execB);
  const esSintetico = [a, b, execA, execB].some((m) => esMetaSintetica(m));
  const mismoActivo =
    !!a &&
    !!b &&
    a.asset.provider === b.asset.provider &&
    a.asset.symbol.trim().toUpperCase() === b.asset.symbol.trim().toUpperCase();

  return (
    <Seccion
      id="par-actual"
      titulo={
        <span className="flex flex-wrap items-center gap-2">
          Par actual {esSintetico && <EtiquetaSintetico tamano="sm" />}
        </span>
      }
      descripcion="Ficha de cada serie: de dónde sale, qué tipo de precio es, qué cubre y si se puede operar directamente."
      acciones={
        hayAlgo ? (
          <>
            <Boton tamano="sm" onClick={intercambiar} disabled={!a || !b}>
              Intercambiar A ↔ B
            </Boton>
            <Boton tamano="sm" variante="peligro" onClick={limpiarPar}>
              Vaciar el par
            </Boton>
          </>
        ) : undefined
      }
    >
      {!hayAlgo ? (
        <div
          data-testid="par-vacio"
          className="rounded-lg border border-dashed border-borde bg-superficie px-6 py-8 text-center text-sm text-tinta-suave"
        >
          <p className="text-base font-semibold text-tinta">Todavía no hay par</p>
          <p className="mt-1">
            Elige un par de ejemplo, carga dos series de un proveedor, sube un CSV, usa la caché o
            genera un par SINTÉTICO (funciona sin internet).
          </p>
        </div>
      ) : (
        <>
          <dl
            className="grid gap-2 rounded-lg border border-borde bg-superficie p-3 text-sm sm:grid-cols-2"
            data-testid="analiza-opera"
          >
            <div>
              <dt className="text-xs font-medium text-tinta-suave">Se analiza</dt>
              <dd className="font-mono">
                A: {piernaA.analiza} · B: {piernaB.analiza}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-tinta-suave">Se opera</dt>
              <dd className="font-mono">
                A: {piernaA.opera} · B: {piernaB.opera}
              </dd>
            </div>
          </dl>
          {mismoActivo && (
            <Aviso tono="error" titulo="A y B son el mismo activo">
              <p>
                Ninguna prueba tiene sentido con el mismo activo en las dos piernas: el par quedará
                en «⛔ Datos insuficientes». Elige otro activo para A o para B.
              </p>
            </Aviso>
          )}
          <div className="grid gap-4 lg:grid-cols-2">
            <Pierna pierna="a" meta={a} ejecutable={execA} onInicioCarga={onInicioCarga} />
            <Pierna pierna="b" meta={b} ejecutable={execB} onInicioCarga={onInicioCarga} />
          </div>
        </>
      )}

      {mostrarErrorCarga && (
        <>
          <MensajeError error={error} titulo="No se pudo cargar el instrumento ejecutable" />
          <SugerenciaSinRed error={error} onIr={onIr} />
        </>
      )}

      {erroresCarga.length > 0 && (
        <Aviso tono="error" titulo="Algunas series no se pudieron cargar">
          <ul className="list-disc space-y-1 pl-4">
            {erroresCarga.map((e) => (
              <li key={e.symbol}>
                <code className="font-mono">{e.symbol}</code>: {e.error.message}{' '}
                <span className="font-mono text-xs text-tinta-suave">({e.error.code})</span>
              </li>
            ))}
          </ul>
        </Aviso>
      )}
      {errorRedParcial && (
        <SugerenciaSinRed
          error={new ApiError(errorRedParcial.error.code, errorRedParcial.error.message)}
          onIr={onIr}
        />
      )}

      <ListaAvisos
        avisos={avisosCarga.filter((t) => t !== sintetico?.note)}
        tono="info"
        titulo="Avisos de la carga de las series"
      />

      {sintetico && hayAlgo && (
        <Tarjeta
          className="border-2 border-sintetico-borde"
          titulo={
            <span className="flex flex-wrap items-center gap-2">
              Par generado: {sintetico.scenario_label} <EtiquetaSintetico tamano="sm" />
            </span>
          }
        >
          <p className="text-sm">{sintetico.note}</p>
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer text-acento">
              Ver los parámetros del generador
            </summary>
            <TablaDatos
              className="mt-2"
              titulo="Parámetros efectivos del generador SINTÉTICO"
              densa
              filas={Object.entries(sintetico.params)}
              claveFila={([k]) => k}
              columnas={[
                { clave: 'k', titulo: 'Parámetro', valor: ([k]) => <code>{k}</code> },
                {
                  clave: 'v',
                  titulo: 'Valor',
                  numerica: true,
                  valor: ([, v]) =>
                    typeof v === 'number'
                      ? formatNumber(v, { decimales: 6, minDecimales: 0 })
                      : typeof v === 'string'
                        ? v
                        : v === null || v === undefined
                          ? '—'
                          : JSON.stringify(v),
                },
              ]}
            />
          </details>
        </Tarjeta>
      )}
    </Seccion>
  );
}
