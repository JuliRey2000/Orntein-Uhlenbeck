/**
 * Universo del ranking (diseño F.2 y F.3, paso 1): series candidatas, las marcadas y el
 * instrumento ejecutable (proxy) de cada una. Estado LOCAL de la sección (no va al store ni a
 * `localStorage`); lo crea `Ranking` con `useUniverso` y lo muestra `ElegirUniverso`.
 *
 * Proxy ejecutable (§2.2, H31): una serie que no se puede operar (índice, futuro o
 * `executable = false`, `esNoEjecutable`) empieza SIN proxy; el sugerido se ofrece, pero solo
 * se usa si el alumno lo elige. Sin proxy, la petición lleva `exec = null` y sus pares saldrán
 * descartados con PROXY_REQUERIDO (se analizan, pero no se simulan).
 */
import { useCallback, useMemo, useState } from 'react';

import type {
  ProxySuggestionOut,
  RankingResult,
  SeriesMetaOut,
  SeriesRefIn,
  SyntheticUniverseOut,
  ThresholdTuningRecord,
  UniverseRankRequest,
  UniverseSeriesIn,
} from '@/api/schema';
import { esMetaSintetica, refDesdeMeta } from '@/api/tipos';
import {
  estimarDuracionRanking,
  nObsComun,
  numeroPares,
  type CoberturaSerie,
  type EstimacionRanking,
} from '@/lib/duracion';
import { esNoEjecutable } from '@/lib/ejecutable';
import { enumerar, formatEntero } from '@/lib/format';
import type { ConfigEdicion } from '@/store';

import type { Pesos } from './puntaje';

/** Mínimo y máximo de series de un universo (A.1). */
export const MIN_SERIES_UNIVERSO = 2;
export const MAX_SERIES_UNIVERSO = 30;

/** De dónde salió una candidata. */
export type ProcedenciaCandidata = 'par' | 'sintetico' | 'cache';

/** Una serie que se puede marcar para el universo. */
export interface CandidataSerie {
  /** Identidad de la candidata: proveedor, símbolo e instantánea. */
  clave: string;
  /** Activo (proveedor:SÍMBOLO), para detectar la misma serie marcada dos veces. */
  activo: string;
  ref: SeriesRefIn;
  nombre: string;
  procedencia: ProcedenciaCandidata;
  sintetico: boolean;
  /** No se puede comprar ni vender directamente (índice, futuro o `executable = false`). */
  noEjecutable: boolean;
  /** Proxy sugerido por la API (`suggested_proxy` o el catálogo de GET /api/proxies). */
  proxySugerido: { simbolo: string; nota: string | null } | null;
  /** Ejecutable que el alumno ya eligió para esta serie en el par actual (pestaña 1). */
  execDelPar: SeriesRefIn | null;
  /** Cobertura para estimar la duración (null si no se conoce). */
  cobertura: CoberturaSerie | null;
}

/** Activo de una referencia: «yahoo:KO». */
export function activoDe(ref: Pick<SeriesRefIn, 'provider' | 'symbol'>): string {
  return `${ref.provider.trim().toLowerCase()}:${ref.symbol.trim().toUpperCase()}`;
}

/** Clave de una candidata: «yahoo:KO@instantánea». */
export function claveCandidata(ref: SeriesRefIn): string {
  return `${activoDe(ref)}@${ref.snapshot_id ?? ''}`;
}

function cobertura(meta: SeriesMetaOut): CoberturaSerie | null {
  if (!meta.coverage_start || !meta.coverage_end || !meta.n_obs) return null;
  return {
    coverage_start: meta.coverage_start,
    coverage_end: meta.coverage_end,
    n_obs: meta.n_obs,
  };
}

/** Proxy sugerido de una serie no ejecutable: el de sus metadatos o el del catálogo. */
function proxySugerido(
  meta: SeriesMetaOut,
  catalogo: readonly ProxySuggestionOut[],
): CandidataSerie['proxySugerido'] {
  const simbolo = meta.asset.symbol.trim().toUpperCase();
  const delCatalogo = catalogo.find((p) => p.reference.trim().toUpperCase() === simbolo);
  if (meta.asset.suggested_proxy) {
    return {
      simbolo: meta.asset.suggested_proxy,
      nota:
        delCatalogo && delCatalogo.proxy.toUpperCase() === meta.asset.suggested_proxy.toUpperCase()
          ? delCatalogo.note
          : null,
    };
  }
  return delCatalogo ? { simbolo: delCatalogo.proxy, nota: delCatalogo.note } : null;
}

/** Candidata a partir de los metadatos de una serie (del par o de la caché). */
export function candidataDesdeMeta(
  meta: SeriesMetaOut,
  procedencia: ProcedenciaCandidata,
  catalogo: readonly ProxySuggestionOut[] = [],
  execDelPar: SeriesRefIn | null = null,
): CandidataSerie {
  const ref = refDesdeMeta(meta);
  const noEjecutable = esNoEjecutable(meta);
  return {
    clave: claveCandidata(ref),
    activo: activoDe(ref),
    ref,
    nombre: meta.asset.name,
    procedencia,
    sintetico: esMetaSintetica(meta),
    noEjecutable,
    proxySugerido: noEjecutable ? proxySugerido(meta, catalogo) : null,
    execDelPar: execDelPar ? { ...execDelPar } : null,
    cobertura: cobertura(meta),
  };
}

/** Candidatas del universo SINTÉTICO de demostración (GET /api/universe/synthetic). */
export function candidatasSinteticas(u: SyntheticUniverseOut): CandidataSerie[] {
  return u.series.map((s) => {
    const ref: SeriesRefIn = { ...s };
    const verdad = u.series_truth.find(
      (t) => t.symbol.trim().toUpperCase() === s.symbol.trim().toUpperCase(),
    );
    return {
      clave: claveCandidata(ref),
      activo: activoDe(ref),
      ref,
      nombre: verdad?.name ?? `SINTÉTICO — ${s.symbol}`,
      procedencia: 'sintetico',
      sintetico: true,
      noEjecutable: false,
      proxySugerido: null,
      execDelPar: null,
      cobertura: { coverage_start: u.start, coverage_end: u.end, n_obs: u.n_obs },
    };
  });
}

/** Resumen del universo marcado: contador, errores, avisos, estimación y la petición. */
export interface ResumenUniverso {
  marcadas: CandidataSerie[];
  n: number;
  pares: number;
  /** Cota de m: 2 × P (m se fija después del cálculo). */
  mMaximo: number;
  /** Errores que impiden lanzar el ranking (vacío si se puede). */
  errores: string[];
  /** Series no ejecutables marcadas que siguen sin proxy. */
  sinProxy: CandidataSerie[];
  /** True si se mezclan series SINTÉTICAS y reales. */
  mezcla: boolean;
  /** True si alguna serie marcada es SINTÉTICA. */
  sintetico: boolean;
  /** n̄ estimado (null si falta la cobertura de alguna serie). */
  nObs: number | null;
  estimacion: EstimacionRanking | null;
  /** `UniverseRankRequest.series`. */
  series: UniverseSeriesIn[];
}

/** Calcula el resumen del universo marcado. */
export function resumirUniverso(
  candidatas: readonly CandidataSerie[],
  marcadas: ReadonlySet<string>,
  proxies: Readonly<Record<string, SeriesRefIn | null>>,
): ResumenUniverso {
  const lista = candidatas.filter((c) => marcadas.has(c.clave));
  const n = lista.length;
  const pares = numeroPares(n);
  const errores: string[] = [];
  if (n < MIN_SERIES_UNIVERSO) {
    errores.push(
      n === 0
        ? 'Marca al menos 2 series para formar pares.'
        : 'Marca al menos otra serie: con una sola no hay pares.',
    );
  }
  if (n > MAX_SERIES_UNIVERSO) {
    errores.push(
      `Como máximo ${MAX_SERIES_UNIVERSO} series (has marcado ${formatEntero(n)}): desmarca ${formatEntero(n - MAX_SERIES_UNIVERSO)}.`,
    );
  }
  const porActivo = new Map<string, CandidataSerie[]>();
  for (const c of lista) porActivo.set(c.activo, [...(porActivo.get(c.activo) ?? []), c]);
  for (const repetidas of porActivo.values()) {
    if (repetidas.length > 1) {
      errores.push(
        `${repetidas[0]!.ref.symbol} está marcada ${formatEntero(repetidas.length)} veces (instantáneas distintas): deja solo una.`,
      );
    }
  }
  const sinProxy = lista.filter((c) => c.noEjecutable && !proxies[c.clave]);
  const sinteticas = lista.filter((c) => c.sintetico).length;
  const coberturas = lista.map((c) => c.cobertura);
  const nObs =
    n > 0 && coberturas.every((c): c is CoberturaSerie => c !== null)
      ? nObsComun(coberturas)
      : null;
  return {
    marcadas: lista,
    n,
    pares,
    mMaximo: 2 * pares,
    errores,
    sinProxy,
    mezcla: sinteticas > 0 && sinteticas < n,
    sintetico: sinteticas > 0,
    nObs,
    estimacion: nObs !== null && pares > 0 ? estimarDuracionRanking(pares, nObs) : null,
    series: lista.map((c) => ({
      ref: { ...c.ref },
      exec: proxies[c.clave] ? { ...proxies[c.clave]! } : null,
    })),
  };
}

/** Clave de una serie del universo con su ejecutable: «yahoo:^GSPC→SPY», «synthetic:SINT-UNI-01». */
function claveSerieUniverso(
  ref: Pick<SeriesRefIn, 'provider' | 'symbol'>,
  ejecutable: string | null | undefined,
): string {
  const exec = ejecutable?.trim().toUpperCase();
  return exec ? `${activoDe(ref)}→${exec}` : activoDe(ref);
}

/** Diferencia entre el universo marcado ahora y el de un resultado del ranking. */
export interface CambioUniverso {
  /** Series del universo del resultado (las cargadas y las que no se pudieron cargar). */
  nResultado: number;
  /** Series marcadas ahora. */
  nMarcadas: number;
  /** Símbolos marcados ahora que no estaban en el resultado. */
  anadidas: string[];
  /** Símbolos del resultado que ya no están marcados. */
  quitadas: string[];
}

/**
 * Compara el universo marcado con el de un resultado: las series del resultado son las de su
 * configuración (fijadas a su instantánea) y las que no se pudieron cargar. Cuenta el
 * proveedor, el símbolo y el ejecutable (proxy) elegido, no la instantánea. Devuelve null si
 * son el mismo universo. Sin esto, al cambiar el universo el resultado anterior seguía a la
 * vista sin ninguna marca, como si fuera del universo nuevo.
 */
export function cambioDeUniverso(
  marcadas: readonly UniverseSeriesIn[],
  resultado: Pick<RankingResult, 'config' | 'series_not_loaded'>,
): CambioUniverso | null {
  const delResultado = new Map<string, string>();
  for (const s of resultado.config.series) {
    delResultado.set(claveSerieUniverso(s.ref, s.exec?.symbol), s.ref.symbol);
  }
  for (const s of resultado.series_not_loaded) {
    delResultado.set(claveSerieUniverso(s, s.exec_symbol), s.symbol);
  }
  const ahora = new Map<string, string>();
  for (const s of marcadas) ahora.set(claveSerieUniverso(s.ref, s.exec?.symbol), s.ref.symbol);
  const anadidas = [...ahora].filter(([k]) => !delResultado.has(k)).map(([, s]) => s);
  const quitadas = [...delResultado].filter(([k]) => !ahora.has(k)).map(([, s]) => s);
  if (anadidas.length === 0 && quitadas.length === 0) return null;
  return { nResultado: delResultado.size, nMarcadas: ahora.size, anadidas, quitadas };
}

/** Hasta 4 símbolos y «y N más». */
function listaCorta(simbolos: readonly string[]): string {
  if (simbolos.length <= 4) return enumerar(simbolos);
  return `${simbolos.slice(0, 3).join(', ')} y ${formatEntero(simbolos.length - 3)} más`;
}

/**
 * Aviso de un resultado que no es del universo marcado: «Este resultado se calculó con otro
 * universo (14 series); el marcado ahora tiene 12 series (sin SINT-UNI-03 y SINT-UNI-04)…».
 */
export function textoCambioUniverso(c: CambioUniverso): string {
  const series = (n: number) => `${formatEntero(n)} ${n === 1 ? 'serie' : 'series'}`;
  const partes = [
    c.anadidas.length > 0 ? `con ${listaCorta(c.anadidas)}` : '',
    c.quitadas.length > 0 ? `sin ${listaCorta(c.quitadas)}` : '',
  ].filter(Boolean);
  return `Este resultado se calculó con otro universo (${series(c.nResultado)}); el marcado ahora tiene ${series(c.nMarcadas)} (${partes.join('; ')}). Vuelve a calcular el ranking para ver el del universo actual: la familia (m) y los puestos dependen de todas las series.`;
}

/** «2 series sin instrumento ejecutable (^GSPC y ^NDX): …» (F.3, H31). */
export function textoSinProxy(sinProxy: readonly CandidataSerie[]): string {
  const n = sinProxy.length;
  const simbolos = enumerar(sinProxy.map((c) => c.ref.symbol));
  return n === 1
    ? `1 serie sin instrumento ejecutable (${simbolos}): sus pares saldrán descartados con PROXY_REQUERIDO (se analizan, pero no se simulan).`
    : `${formatEntero(n)} series sin instrumento ejecutable (${simbolos}): sus pares saldrán descartados con PROXY_REQUERIDO (se analizan, pero no se simulan).`;
}

/** Referencia del proxy sugerido de una candidata (mismo proveedor y rango que la serie). */
export function refProxy(c: CandidataSerie, simbolo: string): SeriesRefIn {
  const ref: SeriesRefIn = { provider: c.ref.provider, symbol: simbolo };
  if (c.ref.start) ref.start = c.ref.start;
  if (c.ref.end) ref.end = c.ref.end;
  return ref;
}

/**
 * Petición del ranking (`UniverseRankRequest`) con el universo marcado y la configuración del
 * laboratorio: el análisis SIN la familia de un ranking anterior (`fdr_family`) ni la dirección
 * fijada (cada par elige la suya), la estrategia y los costes (los mismos para todos los pares),
 * los pesos aplicados y la procedencia de los umbrales (`threshold_tuning`, H33: sigue a los
 * umbrales aunque se ajustaran en otro par). Nunca lleva `include_test`.
 */
export function peticionRanking(
  series: readonly UniverseSeriesIn[],
  config: ConfigEdicion,
  registroUmbrales: ThresholdTuningRecord | null,
  pesos: Pesos,
): UniverseRankRequest {
  const { fdr_family: _familia, direction: _direccion, ...analysis } = config.analysis;
  const peticion: UniverseRankRequest = {
    series: series.map((s) => ({ ref: { ...s.ref }, exec: s.exec ? { ...s.exec } : null })),
    weights: { ...pesos },
    threshold_tuning: registroUmbrales ? { ...registroUmbrales } : null,
  };
  if (Object.keys(analysis).length > 0) peticion.analysis = analysis;
  if (Object.keys(config.strategy).length > 0) peticion.strategy = { ...config.strategy };
  if (Object.keys(config.costs).length > 0) peticion.costs = { ...config.costs };
  return peticion;
}

/** Estado del universo y sus acciones. */
export interface EstadoUniverso {
  candidatas: CandidataSerie[];
  marcadas: ReadonlySet<string>;
  proxies: Readonly<Record<string, SeriesRefIn | null>>;
  resumen: ResumenUniverso;
  /** Añade candidatas (sin repetir la misma clave) y, si se pide, las marca. */
  anadir: (nuevas: readonly CandidataSerie[], marcar: boolean) => void;
  alternar: (clave: string, marcada: boolean) => void;
  /** Marca o desmarca todas las candidatas. */
  marcarTodas: (marcar: boolean) => void;
  /** Elige el ejecutable de una serie (null = sin proxy). */
  elegirProxy: (clave: string, ref: SeriesRefIn | null) => void;
  /** Desmarca las series con ese símbolo (p. ej. la que empieza más tarde). Devuelve cuántas. */
  desmarcarSimbolo: (simbolo: string) => number;
  /** Quita todas las candidatas. */
  vaciar: () => void;
}

/** Estado local del universo del ranking. */
export function useUniverso(): EstadoUniverso {
  const [candidatas, setCandidatas] = useState<CandidataSerie[]>([]);
  const [marcadas, setMarcadas] = useState<ReadonlySet<string>>(() => new Set());
  const [proxies, setProxies] = useState<Readonly<Record<string, SeriesRefIn | null>>>({});

  const anadir = useCallback((nuevas: readonly CandidataSerie[], marcar: boolean) => {
    setCandidatas((actuales) => {
      const existentes = new Set(actuales.map((c) => c.clave));
      return [...actuales, ...nuevas.filter((c) => !existentes.has(c.clave))];
    });
    setProxies((p) => {
      const r = { ...p };
      for (const c of nuevas) {
        // El ejecutable que el alumno ya eligió en el par es una elección explícita; el
        // sugerido, no: la serie empieza sin proxy (H31).
        if (!(c.clave in r)) r[c.clave] = c.execDelPar ? { ...c.execDelPar } : null;
      }
      return r;
    });
    if (marcar) {
      setMarcadas((m) => {
        const r = new Set(m);
        for (const c of nuevas) r.add(c.clave);
        return r;
      });
    }
  }, []);

  const alternar = useCallback((clave: string, marcada: boolean) => {
    setMarcadas((m) => {
      const r = new Set(m);
      if (marcada) r.add(clave);
      else r.delete(clave);
      return r;
    });
  }, []);

  const marcarTodas = useCallback(
    (marcar: boolean) => setMarcadas(marcar ? new Set(candidatas.map((c) => c.clave)) : new Set()),
    [candidatas],
  );

  const elegirProxy = useCallback((clave: string, ref: SeriesRefIn | null) => {
    setProxies((p) => ({ ...p, [clave]: ref ? { ...ref } : null }));
  }, []);

  const desmarcarSimbolo = useCallback(
    (simbolo: string) => {
      const s = simbolo.trim().toUpperCase();
      const quitar = candidatas.filter(
        (c) => marcadas.has(c.clave) && c.ref.symbol.trim().toUpperCase() === s,
      );
      if (quitar.length > 0) {
        setMarcadas((m) => {
          const r = new Set(m);
          for (const c of quitar) r.delete(c.clave);
          return r;
        });
      }
      return quitar.length;
    },
    [candidatas, marcadas],
  );

  const vaciar = useCallback(() => {
    setCandidatas([]);
    setMarcadas(new Set());
    setProxies({});
  }, []);

  const resumen = useMemo(
    () => resumirUniverso(candidatas, marcadas, proxies),
    [candidatas, marcadas, proxies],
  );

  return {
    candidatas,
    marcadas,
    proxies,
    resumen,
    anadir,
    alternar,
    marcarTodas,
    elegirProxy,
    desmarcarSimbolo,
    vaciar,
  };
}
