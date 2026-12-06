/**
 * Paso 1 del ranking: «Elige el universo (de 2 a 30 series)» (diseño F.3, H31).
 *
 * Candidatas: el par actual, el universo SINTÉTICO de demostración (14 series) y la caché local
 * (bajo demanda: nada se pide a la API al abrir la pestaña). Contador en vivo de series, pares y
 * m como máximo; aviso si se mezclan series SINTÉTICAS y reales; y, para cada serie que no se
 * puede operar directamente, «Operar con» con el proxy sugerido SIN marcar (nunca se sustituye
 * un índice por un proxy en silencio, §2.2).
 */
import { useId, useState } from 'react';

import { api, type SeriesMetaOut, type SyntheticUniverseOut } from '@/api';
import { Aviso, Boton, Casilla, EtiquetaSintetico, InfoTooltip, MensajeError } from '@/components';
import { etiquetaProveedor } from '@/lib/estados';
import { formatEntero, formatRangoFechas } from '@/lib/format';
import { useAccion } from '@/lib/useAccion';
import { useLab, useShallow } from '@/store';

import { AYUDAS_RANKING } from './textos';
import {
  MAX_SERIES_UNIVERSO,
  candidataDesdeMeta,
  candidatasSinteticas,
  refProxy,
  type CandidataSerie,
  type EstadoUniverso,
} from './universo';

/** «1 serie» / «14 series». */
function series(n: number): string {
  return `${formatEntero(n)} ${n === 1 ? 'serie' : 'series'}`;
}

/** «1 par» / «91 pares». */
function pares(n: number): string {
  return `${formatEntero(n)} ${n === 1 ? 'par' : 'pares'}`;
}

/** Selector «Operar con» de una serie marcada (H31): sin proxy por defecto. */
function OperarCon({
  candidata,
  elegido,
  onElegir,
  deshabilitado,
}: {
  candidata: CandidataSerie;
  elegido: string | null;
  onElegir: (simbolo: string | null) => void;
  deshabilitado: boolean;
}) {
  const nombre = useId();
  const { ref, proxySugerido, execDelPar, noEjecutable } = candidata;
  const opciones: { simbolo: string; texto: string }[] = [];
  if (execDelPar) {
    opciones.push({
      simbolo: execDelPar.symbol,
      texto: `${execDelPar.symbol} (el ejecutable que elegiste para el par actual)`,
    });
  }
  if (
    proxySugerido &&
    !opciones.some((o) => o.simbolo.toUpperCase() === proxySugerido.simbolo.toUpperCase())
  ) {
    opciones.push({
      simbolo: proxySugerido.simbolo,
      texto: `${proxySugerido.simbolo} (proxy sugerido${proxySugerido.nota ? `: ${proxySugerido.nota}` : ''})`,
    });
  }
  return (
    <div className="mt-1 ml-6 space-y-1 text-sm" data-testid={`operar-con-${ref.symbol}`}>
      {noEjecutable && (
        <p className="text-advertencia">
          <strong>No se puede operar directamente</strong> ({ref.symbol} es un índice, un futuro o
          un activo no ejecutable).
        </p>
      )}
      <fieldset className="space-y-1" disabled={deshabilitado}>
        <legend className="flex items-center gap-1 font-semibold">
          Operar con
          <InfoTooltip
            texto={AYUDAS_RANKING.proxy}
            etiqueta={`Ayuda: operar con (${ref.symbol})`}
          />
        </legend>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name={nombre}
            checked={elegido === null}
            onChange={() => onElegir(null)}
            className="h-4 w-4 accent-acento"
          />
          Sin proxy (sus pares se analizan, pero no se simulan)
        </label>
        {opciones.map((o) => (
          <label key={o.simbolo} className="flex items-center gap-2">
            <input
              type="radio"
              name={nombre}
              checked={elegido !== null && elegido.toUpperCase() === o.simbolo.toUpperCase()}
              onChange={() => onElegir(o.simbolo)}
              className="h-4 w-4 accent-acento"
            />
            {o.texto}
          </label>
        ))}
        {opciones.length === 0 && (
          <p className="text-tinta-suave">
            La API no sugiere ningún proxy para {ref.symbol}: carga el instrumento ejecutable como
            ejecutable del par en «1. Universo y datos» y añade el par actual.
          </p>
        )}
      </fieldset>
    </div>
  );
}

/** Texto de una candidata: proveedor, rango y observaciones. */
function detalleCandidata(c: CandidataSerie): string {
  const partes = [etiquetaProveedor(c.ref.provider)];
  if (c.cobertura) {
    partes.push(formatRangoFechas(c.cobertura.coverage_start, c.cobertura.coverage_end));
    partes.push(`${formatEntero(c.cobertura.n_obs)} obs.`);
  }
  if (c.procedencia === 'par') partes.push('par actual');
  return partes.join(' · ');
}

export function ElegirUniverso({
  universo,
  deshabilitado = false,
  onUniversoSintetico,
}: {
  universo: EstadoUniverso;
  /** Mientras se calcula un ranking no se cambia el universo. */
  deshabilitado?: boolean;
  /** Recibe el universo SINTÉTICO cargado (para comparar después con la verdad del generador). */
  onUniversoSintetico?: (u: SyntheticUniverseOut) => void;
}) {
  const { par, metas, catalogo } = useLab(
    useShallow((s) => ({ par: s.par, metas: s.series, catalogo: s.proxies })),
  );
  const cache = useAccion((signal) => api.cache({}, { signal }));
  const sintetico = useAccion((signal) => api.universoSintetico({ signal }));
  const { candidatas, marcadas, proxies, resumen } = universo;
  /** Series que devolvió la última lectura de la caché (null si aún no se leyó). */
  const [leidasCache, setLeidasCache] = useState<number | null>(null);

  const parListo = par.a !== null && par.b !== null && metas.a !== null && metas.b !== null;

  const anadirPar = () => {
    if (!metas.a || !metas.b) return;
    universo.anadir(
      [
        candidataDesdeMeta(metas.a, 'par', catalogo, par.execA),
        candidataDesdeMeta(metas.b, 'par', catalogo, par.execB),
      ],
      true,
    );
  };

  const anadirSintetico = async () => {
    const u = await sintetico.ejecutar();
    if (!u) return;
    universo.anadir(candidatasSinteticas(u), true);
    onUniversoSintetico?.(u);
  };

  const verCache = async () => {
    const lista: SeriesMetaOut[] | null = await cache.ejecutar();
    if (!lista) return;
    setLeidasCache(lista.length);
    universo.anadir(
      lista.map((m) => candidataDesdeMeta(m, 'cache', catalogo)),
      false,
    );
  };

  return (
    <div className="space-y-3" data-testid="elegir-universo">
      <h4 className="text-base font-bold">
        1. Elige el universo (de 2 a {MAX_SERIES_UNIVERSO} series)
      </h4>
      <div className="flex flex-wrap gap-2">
        <Boton
          onClick={anadirPar}
          disabled={!parListo || deshabilitado}
          data-testid="anadir-par-actual"
        >
          Añadir el par actual
        </Boton>
        <Boton
          onClick={() => void anadirSintetico()}
          cargando={sintetico.cargando}
          disabled={deshabilitado}
          data-testid="anadir-universo-sintetico"
        >
          Universo SINTÉTICO de demostración (14 series)
        </Boton>
        <Boton
          onClick={() => void verCache()}
          cargando={cache.cargando}
          disabled={deshabilitado}
          data-testid="ver-cache"
        >
          Ver las series de la caché local…
        </Boton>
      </div>
      {!parListo && (
        <p className="text-xs text-tinta-suave">
          «Añadir el par actual» necesita las dos series del par cargadas en «1. Universo y datos».
        </p>
      )}
      <MensajeError
        error={sintetico.error}
        titulo="No se pudo cargar el universo SINTÉTICO"
        onCerrar={sintetico.limpiarError}
      />
      <MensajeError
        error={cache.error}
        titulo="No se pudo leer la caché local"
        onCerrar={cache.limpiarError}
      />
      {leidasCache === 0 && (
        <p className="text-sm text-tinta-suave" data-testid="cache-vacia">
          La caché local está vacía: carga series en «1. Universo y datos» (quedan en la caché) o
          usa el universo SINTÉTICO de demostración.
        </p>
      )}
      {candidatas.length === 0 && !cache.cargando && !sintetico.cargando && (
        <p className="text-sm text-tinta-suave">
          Aún no hay series candidatas: añade el par actual, el universo SINTÉTICO de demostración o
          las series que ya tengas en la caché local.
        </p>
      )}

      {candidatas.length > 0 && (
        <fieldset className="space-y-2" disabled={deshabilitado}>
          <legend className="text-sm font-semibold">Series candidatas</legend>
          <div className="flex flex-wrap gap-2">
            <Boton tamano="sm" variante="sutil" onClick={() => universo.marcarTodas(true)}>
              Marcar todas
            </Boton>
            <Boton tamano="sm" variante="sutil" onClick={() => universo.marcarTodas(false)}>
              Desmarcar todas
            </Boton>
          </div>
          <ul
            className="max-h-96 space-y-1 overflow-y-auto rounded-lg border border-borde bg-superficie p-2"
            data-testid="lista-candidatas"
          >
            {candidatas.map((c) => {
              const marcada = marcadas.has(c.clave);
              const elegido = proxies[c.clave]?.symbol ?? null;
              return (
                <li key={c.clave} className="rounded px-1 py-1">
                  <Casilla
                    marcada={marcada}
                    onCambio={(v) => universo.alternar(c.clave, v)}
                    etiqueta={
                      <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-semibold">{c.ref.symbol}</span>
                        <span className="text-tinta-suave">{c.nombre}</span>
                        {c.sintetico && <EtiquetaSintetico tamano="sm" />}
                        <span className="text-xs text-tinta-suave">{detalleCandidata(c)}</span>
                      </span>
                    }
                  />
                  {marcada && (c.noEjecutable || c.execDelPar) && (
                    <OperarCon
                      candidata={c}
                      elegido={elegido}
                      deshabilitado={deshabilitado}
                      onElegir={(simbolo) =>
                        universo.elegirProxy(c.clave, simbolo ? refProxy(c, simbolo) : null)
                      }
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </fieldset>
      )}

      <p className="flex flex-wrap items-center gap-1 text-sm" data-testid="contador-universo">
        <span>
          {series(resumen.n)} · {pares(resumen.pares)} ·{' '}
          <strong>
            m como máximo = 2 × {formatEntero(resumen.pares)} = {formatEntero(resumen.mMaximo)}
          </strong>
        </span>
        <InfoTooltip texto={AYUDAS_RANKING.mComoMaximo} etiqueta="Ayuda: m como máximo" />
      </p>

      {resumen.errores.length > 0 && resumen.n > 0 && (
        <ul
          className="list-disc space-y-0.5 pl-5 text-sm text-bloqueo"
          data-testid="errores-universo"
        >
          {resumen.errores.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}

      {resumen.mezcla && (
        <Aviso tono="sintetico" titulo="Mezclas series SINTÉTICAS y reales">
          <p data-testid="aviso-mezcla">
            Los pares entre una serie SINTÉTICA y una real no describen ningún mercado: el ranking
            se marcará como SINTÉTICO y cada fila dirá su tipo de datos.
          </p>
        </Aviso>
      )}
    </div>
  );
}
