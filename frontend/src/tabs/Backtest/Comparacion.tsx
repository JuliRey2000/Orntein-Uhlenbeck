/**
 * Comparación entre pares (POST /api/backtest/compare): un trabajo en segundo plano con
 * barra de progreso y cancelación. Cada par usa SU capital inicial; las métricas son las
 * de VALIDACIÓN (nunca la prueba) y la tabla respeta el orden de la lista (no se ordena
 * por resultado, para no convertir la comparación en una búsqueda del «mejor» par).
 */
import { useState } from 'react';

import {
  api,
  aApiError,
  apiErrorDesdeCuerpo,
  ETIQUETAS_ESTADO_TRABAJO,
  refDesdeMeta,
  resultadoComparacion,
  useTrabajo,
  type ApiError,
  type CompareItem,
  type RunConfigIn,
  type SeriesMetaOut,
  type SyntheticScenario,
} from '@/api';
import {
  Aviso,
  BannerIlustrativo,
  BarraProgreso,
  Boton,
  CampoNumero,
  EstadoPar,
  EtiquetaSintetico,
  ListaAvisos,
  MensajeError,
  PanelDescarte,
  Selector,
  TablaDatos,
  Tarjeta,
} from '@/components';
import { etiquetaProveedor } from '@/lib/estados';
import {
  formatDecimal,
  formatEntero,
  formatMoneda,
  formatPorcentaje,
  formatRangoFechas,
} from '@/lib/format';
import {
  selectEsSintetico,
  selectEtiquetaPar,
  selectParCompleto,
  useConfigEfectiva,
  useLab,
} from '@/store';

import { ErrorReservado } from './ErrorReservado';
import { ParEnLineas } from './ParEnLineas';
import { monedaDeConfig } from './utilidades';

const MAX_PARES = 10;

type OrigenPar = 'actual' | 'sintetico' | 'cache';

interface ParComparado {
  id: string;
  etiqueta: string;
  origen: OrigenPar;
  pair: RunConfigIn['pair'];
  capital: number;
  sintetico: boolean;
}

const ETIQUETAS_ORIGEN: Record<OrigenPar, string> = {
  actual: 'Par actual',
  sintetico: 'SINTÉTICO generado',
  cache: 'Caché local',
};

const ESCENARIOS: { valor: SyntheticScenario; etiqueta: string }[] = [
  { valor: 'cointegrado', etiqueta: 'Cointegrado' },
  { valor: 'cointegrado_baja_correlacion', etiqueta: 'Cointegrado con baja correlación' },
  { valor: 'correlado_no_cointegrado', etiqueta: 'Correlacionado pero no cointegrado' },
  { valor: 'independientes', etiqueta: 'Independientes' },
];

let contador = 0;
const nuevoId = () => `par-${++contador}`;

const claveMeta = (m: SeriesMetaOut) =>
  `${m.asset.provider}|${m.asset.symbol}|${m.snapshot_id ?? ''}`;

export function Comparacion() {
  const parCompleto = useLab(selectParCompleto);
  const etiquetaPar = useLab(selectEtiquetaPar);
  const sinteticoPar = useLab(selectEsSintetico);
  const parActual = useLab((s) => s.par);
  const cambios = useLab((s) => s.config);
  const { strategy } = useConfigEfectiva();
  const comparacion = useTrabajo();

  const [pares, setPares] = useState<ParComparado[]>([]);
  const [escenario, setEscenario] = useState<SyntheticScenario>('cointegrado');
  const [semilla, setSemilla] = useState<number>(7);
  const [generando, setGenerando] = useState(false);
  const [errorAlta, setErrorAlta] = useState<ApiError | null>(null);
  const [cache, setCache] = useState<SeriesMetaOut[] | null>(null);
  const [cargandoCache, setCargandoCache] = useState(false);
  const [cacheA, setCacheA] = useState('');
  const [cacheB, setCacheB] = useState('');

  const lleno = pares.length >= MAX_PARES;
  const resultado = comparacion.trabajo ? resultadoComparacion(comparacion.trabajo) : null;

  function anadir(p: Omit<ParComparado, 'id' | 'capital'>) {
    setErrorAlta(null);
    setPares((ps) =>
      ps.length >= MAX_PARES
        ? ps
        : [...ps, { ...p, id: nuevoId(), capital: strategy.initial_capital }],
    );
  }

  function anadirActual() {
    const { a, b, execA, execB } = parActual;
    if (!a || !b) return;
    anadir({
      etiqueta: etiquetaPar,
      origen: 'actual',
      pair: {
        a: { ...a },
        b: { ...b },
        exec_a: execA ? { ...execA } : null,
        exec_b: execB ? { ...execB } : null,
      },
      sintetico: sinteticoPar,
    });
  }

  async function anadirSintetico() {
    setGenerando(true);
    setErrorAlta(null);
    try {
      const r = await api.generarSintetico({ scenario: escenario, seed: semilla });
      anadir({
        etiqueta: `${r.a.asset.symbol} / ${r.b.asset.symbol} (${r.scenario_label}, semilla ${formatEntero(semilla)})`,
        origen: 'sintetico',
        pair: { a: refDesdeMeta(r.a), b: refDesdeMeta(r.b), exec_a: null, exec_b: null },
        sintetico: true,
      });
    } catch (e) {
      setErrorAlta(aApiError(e));
    } finally {
      setGenerando(false);
    }
  }

  async function verCache() {
    setCargandoCache(true);
    setErrorAlta(null);
    try {
      const metas = await api.cache();
      setCache(metas);
      setCacheA(metas[0] ? claveMeta(metas[0]) : '');
      setCacheB(metas[1] ? claveMeta(metas[1]) : '');
    } catch (e) {
      setErrorAlta(aApiError(e));
    } finally {
      setCargandoCache(false);
    }
  }

  function anadirDeCache() {
    const a = cache?.find((m) => claveMeta(m) === cacheA);
    const b = cache?.find((m) => claveMeta(m) === cacheB);
    if (!a || !b || cacheA === cacheB) return;
    const sint = (m: SeriesMetaOut) =>
      m.asset.provider === 'synthetic' || m.asset.origin === 'SINTETICO';
    anadir({
      etiqueta: `${a.asset.symbol} / ${b.asset.symbol}`,
      origen: 'cache',
      pair: { a: refDesdeMeta(a), b: refDesdeMeta(b), exec_a: null, exec_b: null },
      sintetico: sint(a) || sint(b),
    });
  }

  function configuraciones(): RunConfigIn[] {
    return pares.map((p) => {
      const config: RunConfigIn = {
        pair: {
          a: { ...p.pair.a },
          b: { ...p.pair.b },
          exec_a: p.pair.exec_a ? { ...p.pair.exec_a } : null,
          exec_b: p.pair.exec_b ? { ...p.pair.exec_b } : null,
        },
        strategy: { ...cambios.strategy, initial_capital: p.capital },
        include_test: false,
      };
      if (Object.keys(cambios.analysis).length) config.analysis = { ...cambios.analysis };
      if (Object.keys(cambios.costs).length) config.costs = { ...cambios.costs };
      return config;
    });
  }

  function comparar() {
    const configs = configuraciones();
    void comparacion.iniciar((signal) => api.compararBacktests(configs, { signal }));
  }

  const opcionesCache = (cache ?? []).map((m) => ({
    valor: claveMeta(m),
    etiqueta: `${m.asset.symbol} (${etiquetaProveedor(m.asset.provider)}; ${formatRangoFechas(m.coverage_start, m.coverage_end)})`,
  }));

  return (
    <div className="space-y-4">
      <Tarjeta titulo="1. Elige los pares (de 2 a 10)">
        <div className="space-y-4">
          <p className="text-sm text-tinta-suave">
            Todos los pares usan los parámetros de «5. Estrategia» y los costes actuales; cada uno
            tiene su propio capital inicial, en la moneda de sus precios (no se reparte un capital
            común: la cartera multi-par llegará en una fase posterior).
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <Boton
              onClick={anadirActual}
              disabled={!parCompleto || lleno}
              data-testid="anadir-par-actual"
            >
              Añadir el par actual
            </Boton>
            {!parCompleto && (
              <span className="text-xs text-tinta-suave">
                (Primero elige un par en Universo y datos… para añadirlo aquí.)
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <Selector
              etiqueta="Escenario SINTÉTICO"
              valor={escenario}
              opciones={ESCENARIOS}
              onCambio={setEscenario}
              ayuda="Genera un par SINTÉTICO con parámetros conocidos (no son precios históricos)."
            />
            <CampoNumero
              etiqueta="Semilla"
              valor={semilla}
              entero
              min={0}
              onCambio={(v) => v !== null && setSemilla(v)}
              ayuda="Misma semilla = mismo par (reproducible)."
              className="w-28"
            />
            <Boton
              onClick={() => void anadirSintetico()}
              cargando={generando}
              disabled={lleno}
              data-testid="anadir-sintetico"
            >
              Generar y añadir un par SINTÉTICO
            </Boton>
          </div>
          <div className="space-y-2">
            {cache === null ? (
              <Boton onClick={() => void verCache()} cargando={cargandoCache} variante="sutil">
                Añadir un par desde la caché local…
              </Boton>
            ) : cache.length < 2 ? (
              <p className="text-sm text-tinta-suave">
                La caché local tiene menos de dos series: carga datos en «1. Universo y datos».
              </p>
            ) : (
              <div className="flex flex-wrap items-end gap-3">
                <Selector
                  etiqueta="Serie A (caché)"
                  valor={cacheA}
                  opciones={opcionesCache}
                  onCambio={setCacheA}
                />
                <Selector
                  etiqueta="Serie B (caché)"
                  valor={cacheB}
                  opciones={opcionesCache}
                  onCambio={setCacheB}
                />
                <Boton onClick={anadirDeCache} disabled={lleno || cacheA === cacheB}>
                  Añadir este par
                </Boton>
                {cacheA === cacheB && (
                  <span className="text-xs text-bloqueo">Elige dos series distintas.</span>
                )}
              </div>
            )}
          </div>
          <MensajeError
            error={errorAlta}
            titulo="No se pudo añadir el par"
            onCerrar={() => setErrorAlta(null)}
          />

          {pares.length === 0 ? (
            <p className="text-sm text-tinta-suave" data-testid="comparacion-vacia">
              Todavía no hay pares en la lista.
            </p>
          ) : (
            <ol className="space-y-2" data-testid="lista-comparacion">
              {pares.map((p, i) => (
                <li
                  key={p.id}
                  className="flex flex-wrap items-end gap-3 rounded-md border border-borde-suave px-3 py-2"
                >
                  <div className="min-w-48 flex-1 text-sm">
                    <span className="font-semibold">
                      {i + 1}. {p.etiqueta}
                    </span>{' '}
                    {p.sintetico && <EtiquetaSintetico tamano="sm" />}
                    <span className="block text-xs text-tinta-suave">
                      {ETIQUETAS_ORIGEN[p.origen]}
                    </span>
                  </div>
                  <CampoNumero
                    etiqueta={`Capital inicial del par ${i + 1}`}
                    valor={p.capital}
                    min={0}
                    unidad="moneda del par"
                    onCambio={(v) =>
                      v !== null &&
                      v > 0 &&
                      setPares((ps) => ps.map((x) => (x.id === p.id ? { ...x, capital: v } : x)))
                    }
                    className="w-48"
                  />
                  <Boton
                    variante="sutil"
                    tamano="sm"
                    onClick={() => setPares((ps) => ps.filter((x) => x.id !== p.id))}
                    aria-label={`Quitar el par ${i + 1} (${p.etiqueta})`}
                  >
                    Quitar
                  </Boton>
                </li>
              ))}
            </ol>
          )}
        </div>
      </Tarjeta>

      <Tarjeta titulo="2. Compara en validación">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Boton
              variante="primario"
              onClick={comparar}
              disabled={pares.length < 2 || comparacion.enCurso}
              data-testid="boton-comparar"
            >
              Comparar {pares.length >= 2 ? `${formatEntero(pares.length)} pares` : 'los pares'}
            </Boton>
            {comparacion.enCurso && (
              <Boton
                variante="peligro"
                onClick={comparacion.cancelar}
                data-testid="cancelar-comparacion"
              >
                Cancelar
              </Boton>
            )}
            {pares.length < 2 && (
              <span className="text-xs text-tinta-suave">Añade al menos dos pares.</span>
            )}
          </div>
          {comparacion.enCurso && (
            <BarraProgreso
              valor={comparacion.progreso}
              texto={
                comparacion.trabajo?.message ??
                ETIQUETAS_ESTADO_TRABAJO[comparacion.trabajo?.status ?? 'pendiente']
              }
            />
          )}
          {comparacion.fase === 'cancelado' && (
            <Aviso tono="info">Comparación cancelada: no se guardó ningún resultado.</Aviso>
          )}
          <MensajeError error={comparacion.error} titulo="No se pudo comparar los pares" />
          <ErrorReservado error={comparacion.error} />
          {resultado && (
            <ResultadoComparacion
              items={resultado.items}
              ayuda={resultado.metric_help ?? {}}
              nota={resultado.note}
            />
          )}
        </div>
      </Tarjeta>
    </div>
  );
}

function ResultadoComparacion({
  items,
  ayuda,
  nota,
}: {
  items: readonly CompareItem[];
  ayuda: Record<string, string>;
  nota?: string;
}) {
  const conDetalle = items.filter(
    (it) =>
      it.error ||
      it.blocked_reason ||
      it.validation_error ||
      it.illustrative_only ||
      (it.warnings ?? []).length > 0 ||
      (it.discard_reasons ?? []).length > 0,
  );
  return (
    <div className="space-y-3" data-testid="resultado-comparacion">
      {nota && <Aviso tono="info">{nota}</Aviso>}
      <TablaDatos
        titulo="Validación de cada par (en el orden de la lista; no se ordena por resultado)"
        filas={items}
        claveFila={(it) => String(it.index)}
        densa
        columnas={[
          { clave: 'n', titulo: 'N.º', numerica: true, valor: (it) => formatEntero(it.index + 1) },
          {
            clave: 'par',
            titulo: 'Par',
            valor: (it) => (
              <span className="inline-flex flex-col items-start gap-1">
                <ParEnLineas simbolos={it.label} />
                {it.synthetic && <EtiquetaSintetico tamano="sm" />}
              </span>
            ),
          },
          {
            clave: 'estado',
            titulo: 'Estado',
            valor: (it) =>
              it.error ? (
                <span className="text-bloqueo">Error</span>
              ) : (
                <EstadoPar estado={it.status} compacto />
              ),
          },
          {
            clave: 'capital',
            titulo: 'Capital inicial',
            numerica: true,
            ayuda: ayuda['initial_capital'],
            valor: (it) => formatMoneda(it.initial_capital, monedaDeConfig(it.config)),
          },
          {
            clave: 'ops',
            titulo: 'Operaciones',
            numerica: true,
            ayuda: ayuda['n_trades'],
            valor: (it) =>
              it.validation_metrics ? formatEntero(it.validation_metrics.n_trades) : '—',
          },
          {
            clave: 'neto',
            titulo: 'PnL neto',
            numerica: true,
            ayuda: ayuda['net_pnl'],
            valor: (it) =>
              formatMoneda(it.validation_metrics?.net_pnl, monedaDeConfig(it.config), {
                signo: true,
              }),
          },
          {
            clave: 'ret',
            titulo: 'Retorno total',
            numerica: true,
            ayuda: ayuda['total_return'],
            valor: (it) =>
              formatPorcentaje(it.validation_metrics?.total_return, 2, { signo: true }),
          },
          {
            clave: 'dd',
            titulo: 'Máx. drawdown',
            numerica: true,
            ayuda: ayuda['max_drawdown'],
            valor: (it) =>
              it.validation_metrics
                ? formatPorcentaje(-Math.abs(it.validation_metrics.max_drawdown), 2)
                : '—',
          },
          {
            clave: 'sharpe',
            titulo: 'Sharpe',
            numerica: true,
            ayuda: ayuda['sharpe'],
            valor: (it) =>
              it.validation_metrics
                ? it.validation_metrics.sharpe === null ||
                  it.validation_metrics.sharpe === undefined
                  ? 'no definido'
                  : formatDecimal(it.validation_metrics.sharpe, 2)
                : '—',
          },
          {
            clave: 'costes',
            titulo: 'Costes',
            numerica: true,
            ayuda: ayuda['total_costs'],
            valor: (it) =>
              formatMoneda(it.validation_metrics?.total_costs, monedaDeConfig(it.config)),
          },
          {
            clave: 'nota',
            titulo: 'Lectura',
            valor: (it) =>
              it.error
                ? 'no se pudo analizar'
                : !it.strategy_allowed
                  ? 'estrategia bloqueada'
                  : it.validation_error
                    ? 'validación no simulada'
                    : [
                        it.illustrative_only ? 'solo ilustrativo' : '',
                        it.validation_metrics && it.validation_metrics.n_trades < 10
                          ? 'muestra insuficiente'
                          : '',
                      ]
                        .filter(Boolean)
                        .join(' · '),
          },
        ]}
      />
      {(() => {
        const convencion = items.find((it) => it.validation_metrics)?.validation_metrics
          ?.sharpe_convention;
        return convencion ? (
          <p className="text-xs text-tinta-suave">Sharpe: {convencion}.</p>
        ) : null;
      })()}
      {conDetalle.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-semibold">Detalles por par</p>
          {conDetalle.map((it) => (
            <details
              key={it.index}
              className="rounded-md border border-borde-suave px-3 py-2 text-sm"
            >
              <summary className="cursor-pointer font-medium">
                {formatEntero(it.index + 1)}. {it.label}
                {it.error ? ' — error' : ''}
              </summary>
              <div className="mt-2 space-y-2">
                {it.error && (
                  <MensajeError
                    error={apiErrorDesdeCuerpo(it.error)}
                    titulo="No se pudo analizar este par"
                  />
                )}
                {it.blocked_reason && (
                  <Aviso tono="error" titulo="Estrategia bloqueada">
                    {it.blocked_reason}
                  </Aviso>
                )}
                {it.validation_error && (
                  <Aviso tono="advertencia" titulo="Validación no simulada">
                    {it.validation_error}
                  </Aviso>
                )}
                {it.strategy_allowed && it.illustrative_only && (
                  <BannerIlustrativo banner={it.illustrative_banner} />
                )}
                <ListaAvisos avisos={it.warnings} tono="advertencia" titulo="Avisos del análisis" />
                {(it.discard_reasons ?? []).length > 0 && <PanelDescarte datos={it} />}
              </div>
            </details>
          ))}
        </div>
      )}
    </div>
  );
}
