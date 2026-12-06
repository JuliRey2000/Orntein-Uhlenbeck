/**
 * Explorador de correlaciones (sección 3, POST /api/correlations): matrices de Pearson y
 * Spearman de los log-rendimientos con n por celda, precios base 100, correlación móvil
 * del par elegido y sus rendimientos (serie temporal y dispersión).
 *
 * Todo es EXPLORATORIO: nada de esto prueba la cointegración. Igual que el análisis, nada
 * llega más allá del final de la validación: el periodo de prueba se sombrea como reservado
 * y sin datos (la petición lleva la división del análisis; decisión G91). Si la prueba
 * pendiente de un estudio (del par o de una serie añadida) empieza antes, todo termina antes
 * de ella, se sombrea desde ahí y los rótulos dicen hasta cuándo llegan los datos (G115).
 */
import { useMemo, useState } from 'react';
import type { Layout, PlotMouseEvent } from 'plotly.js-dist-min';

import { api, esMetaSintetica } from '@/api';
import type { CorrelationOut, CorrelationRequest, SeriesMetaOut } from '@/api/schema';
import {
  Aviso,
  Boton,
  CampoNumero,
  Cargando,
  Casilla,
  Dato,
  EstadoVacio,
  EtiquetaSintetico,
  Formula,
  Grafico,
  ListaAvisos,
  ListaDatos,
  MensajeError,
  Seccion,
  TablaDatos,
  Tarjeta,
} from '@/components';
import { cx } from '@/lib/cx';
import { formatCobertura, formatEntero, formatNumber, formatRangoFechas } from '@/lib/format';
import {
  COLORES,
  etiquetaLinea,
  fusionarLayout,
  lineaHorizontal,
  segmentosMuestra,
  trazaLinea,
} from '@/lib/plotly';
import {
  selectEsSintetico,
  selectParCompleto,
  useConfigEfectiva,
  useLab,
  useShallow,
} from '@/store';

import {
  MAX_SERIES,
  VENTANA_POR_DEFECTO,
  colorSerie,
  consultaDesdeMeta,
  consultaSerie,
  corteReservado,
  fechaMasTemprana,
  filasPares,
  nDelPar,
  nombreEstudioReservado,
  pearsonDelPar,
  periodoMostrado,
  rangoMovil,
  recortarCorrelacion,
  spearmanDelPar,
  textoSombreadoReservado,
  trazaDispersion,
  trazaMapaCalor,
  trazasNormalizados,
  trazasRendimientos,
  type FilaPar,
  type Metodo,
} from './graficos';
import { useConsulta, usePeticionManual } from './usePeticion';

const VENTANA_MIN = 2;
const VENTANA_MAX = 2520;

const AYUDA_PEARSON =
  'Correlación lineal de los log-rendimientos diarios, de −1 a +1. Sensible a días extremos.';
const AYUDA_SPEARMAN =
  'Correlación de los rangos (posiciones) de los rendimientos: mide si se mueven en la misma dirección aunque la relación no sea lineal, y pesa menos los días extremos.';
const AYUDA_N =
  'Días con rendimiento en ambas series (fechas comunes, sin rellenar). Con pocas observaciones la correlación es poco fiable.';
const AYUDA_VENTANA =
  'Número de observaciones comunes de cada cálculo de la correlación móvil. 63 sesiones ≈ 3 meses de bolsa.';

/** Mismo activo (proveedor + símbolo), para no repetir A o B entre las series extra. */
function mismoActivo(
  meta: SeriesMetaOut,
  ref: { provider: string; symbol: string } | null,
): boolean {
  return ref !== null && meta.asset.provider === ref.provider && meta.asset.symbol === ref.symbol;
}

const LAYOUT_MAPA: Partial<Layout> = {
  xaxis: { type: 'category', showgrid: false, zeroline: false, automargin: true },
  yaxis: {
    type: 'category',
    autorange: 'reversed',
    showgrid: false,
    zeroline: false,
    automargin: true,
  },
  margin: { l: 16, r: 16, t: 16, b: 16 },
};

function MapaCalor({
  r,
  metodo,
  onElegir,
}: {
  r: CorrelationOut;
  metodo: Metodo;
  onElegir: (i: number, j: number) => void;
}) {
  const datos = useMemo(() => trazaMapaCalor(r, metodo), [r, metodo]);
  const filas = useMemo(() => filasPares(r), [r]);
  const nombre = metodo === 'pearson' ? 'Pearson' : 'Spearman';
  const descripcion = `Matriz de correlaciones de ${nombre} de los log-rendimientos entre ${formatEntero(r.symbols.length)} series. ${filas
    .map(
      (f) =>
        `${f.a} y ${f.b}: ${formatNumber(metodo === 'pearson' ? f.pearson : f.spearman, 2)} con n = ${formatEntero(f.n)}`,
    )
    .join('; ')}.`;

  function alClic(e: PlotMouseEvent) {
    const p = e.points[0];
    if (!p) return;
    const i = r.symbols.indexOf(String(p.y));
    const j = r.symbols.indexOf(String(p.x));
    if (i >= 0 && j >= 0 && i !== j) onElegir(Math.min(i, j), Math.max(i, j));
  }

  return (
    <Grafico
      titulo={
        <span className="flex items-center gap-1">
          {nombre}
          <span className="font-normal text-tinta-suave">(valor y n en cada celda)</span>
        </span>
      }
      descripcion={descripcion}
      datos={datos}
      layout={LAYOUT_MAPA}
      ejeFechas={false}
      alto={Math.max(260, 90 + 56 * r.symbols.length)}
      sintetico={r.synthetic}
      onClic={alClic}
      config={{ displayModeBar: false }}
    />
  );
}

/** Series extra de la caché local para ampliar la matriz (hasta MAX_SERIES en total). */
function SeriesExtra({
  elegidas,
  onCambio,
}: {
  elegidas: SeriesMetaOut[];
  onCambio: (extras: SeriesMetaOut[]) => void;
}) {
  const { a, b } = useLab(useShallow((s) => ({ a: s.par.a, b: s.par.b })));
  const cache = usePeticionManual<SeriesMetaOut[]>();
  const maximo = MAX_SERIES - 2;
  const disponibles = (cache.datos ?? []).filter(
    (m, i, todas) =>
      !mismoActivo(m, a) &&
      !mismoActivo(m, b) &&
      // Una sola instantánea por activo (la más reciente que devuelve la caché).
      todas.findIndex(
        (o) => o.asset.provider === m.asset.provider && o.asset.symbol === m.asset.symbol,
      ) === i,
  );
  const elegida = (m: SeriesMetaOut) => elegidas.some((e) => e.snapshot_id === m.snapshot_id);

  function alternar(m: SeriesMetaOut, marcada: boolean) {
    if (marcada) onCambio([...elegidas, m].slice(0, maximo));
    else onCambio(elegidas.filter((e) => e.snapshot_id !== m.snapshot_id));
  }

  return (
    <Tarjeta
      titulo="Más series en la matriz (opcional)"
      ayuda="Añade series que ya están en la caché local para ver cómo se relacionan con A y B. No se descarga nada."
      acciones={
        <Boton
          tamano="sm"
          cargando={cache.cargando}
          onClick={() => void cache.ejecutar((signal) => api.cache({}, { signal }))}
        >
          {cache.datos ? 'Actualizar la lista' : 'Ver las series de la caché'}
        </Boton>
      }
    >
      <p className="text-sm text-tinta-suave">
        La matriz admite hasta {formatEntero(MAX_SERIES)} series (A, B y {formatEntero(maximo)}{' '}
        más). La correlación móvil, los rendimientos y la dispersión son siempre de un par.
      </p>
      <MensajeError
        error={cache.error}
        titulo="No se pudo leer la caché local"
        className="mt-2"
        onReintentar={() => void cache.ejecutar((signal) => api.cache({}, { signal }))}
      />
      {cache.datos && disponibles.length === 0 && (
        <p className="mt-2 text-sm text-tinta-suave">
          La caché no tiene otras series aparte de A y B. Carga más en «1. Universo y datos».
        </p>
      )}
      {disponibles.length > 0 && (
        <fieldset className="mt-3">
          <legend className="text-sm font-medium">
            Series de la caché ({formatEntero(elegidas.length)} de {formatEntero(maximo)} elegidas)
          </legend>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2" data-testid="series-extra">
            {disponibles.map((m) => {
              const marcada = elegida(m);
              return (
                <li key={m.snapshot_id ?? m.asset.symbol}>
                  <Casilla
                    marcada={marcada}
                    deshabilitado={!marcada && elegidas.length >= maximo}
                    onCambio={(v) => alternar(m, v)}
                    etiqueta={
                      <span className="flex flex-wrap items-center gap-1">
                        <code className="font-mono">{m.asset.symbol}</code>
                        {esMetaSintetica(m) && <EtiquetaSintetico tamano="sm" />}
                        <span className="text-xs text-tinta-suave">{formatCobertura(m)}</span>
                      </span>
                    }
                  />
                </li>
              );
            })}
          </ul>
        </fieldset>
      )}
    </Tarjeta>
  );
}

function ComoLeer({ r }: { r: CorrelationOut | null }) {
  const [sa, sb] = r?.pair_symbols ?? [];
  return (
    <Tarjeta titulo="Cómo leer la correlación">
      <div className="grid gap-4 text-sm lg:grid-cols-3">
        <div className="space-y-1">
          <p className="font-semibold">Intuición</p>
          <p>
            Si un día A sube más de lo normal, ¿B también? La correlación resume esa coincidencia en
            un número entre −1 (van al revés) y +1 (van a la vez). Se calcula sobre rendimientos, no
            sobre precios: dos precios con tendencia parecen relacionados aunque no lo estén
            (correlación espuria).
          </p>
        </div>
        <div className="space-y-1">
          <p className="font-semibold">Fórmula</p>
          <Formula
            bloque
            tex={String.raw`r_t = \ln\frac{P_t}{P_{t-1}},\qquad \rho = \frac{\operatorname{cov}(r_A, r_B)}{\sigma_A\,\sigma_B}`}
            etiqueta="Log-rendimiento y correlación de Pearson"
          />
          <p className="text-tinta-suave">
            Spearman aplica la misma fórmula a las posiciones (rangos) de los rendimientos.
          </p>
        </div>
        <div className="space-y-1">
          <p className="font-semibold">Ejemplo con este par</p>
          {r && sa && sb ? (
            <p>
              Entre <code className="font-mono">{sa}</code> y{' '}
              <code className="font-mono">{sb}</code>, ρ = {formatNumber(pearsonDelPar(r), 2)} con n
              = {formatEntero(nDelPar(r))} días comunes
              {r.reserved_study && r.shown_end
                ? ` hasta el ${r.shown_end} (${nombreEstudioReservado(r) ?? ''} reserva su prueba desde el ${r.reserved_study.test_start})`
                : r.shown_end
                  ? ` de formación y validación (hasta el ${r.shown_end}; la prueba queda reservada)`
                  : ''}
              . Eso dice cuánto se acompañan día a día, pero no si el spread vuelve: eso se evalúa
              en «3. Cointegración y ranking».
            </p>
          ) : (
            <p className="text-tinta-suave">Aparece cuando se calculan las correlaciones.</p>
          )}
        </div>
      </div>
    </Tarjeta>
  );
}

function Resultados({
  r: respuesta,
  ventana,
  onElegirPar,
}: {
  r: CorrelationOut;
  ventana: number;
  onElegirPar: (i: number, j: number) => void;
}) {
  const { analysis } = useConfigEfectiva();
  // Defensa adicional (G91): nada posterior al corte de la API ni al final de los gráficos
  // del análisis del par (si lo hay: con piernas ejecutables su división puede ser otra).
  const finAnalisis = useLab((s) => s.analisis?.analysis.chart_end ?? null);
  const hasta = fechaMasTemprana(respuesta.shown_end, respuesta.split ? finAnalisis : null);
  const r = useMemo(() => recortarCorrelacion(respuesta, hasta), [respuesta, hasta]);
  const segmentos = useMemo(
    () => segmentosMuestra(r.split, r.normalized.dates[0] ?? r.returns.dates[0], corteReservado(r)),
    [r],
  );
  // La banda global ya avisa si el par es SINTÉTICO; aquí solo si lo es una serie añadida.
  const parSintetico = useLab(selectEsSintetico);
  const filtroActivo = analysis.correlation_filter === true;
  const minimo = analysis.correlation_min ?? 0.5;
  const filas = useMemo(() => filasPares(r), [r]);
  const [sa = 'A', sb = 'B'] = r.pair_symbols;
  const [pi = 0, pj = 1] = r.pair;
  const pearson = pearsonDelPar(r);
  const spearman = spearmanDelPar(r);
  const n = nDelPar(r);
  const rango = rangoMovil(r.rolling.values);
  // Periodo de la ρ de referencia: con la prueba reservada, solo formación y validación; si
  // corta un estudio, solo hasta su prueba (G115).
  const periodo = periodoMostrado(r);
  const periodoRho = periodo.rotulo;

  const normalizados = useMemo(() => trazasNormalizados(r), [r]);
  const rendimientos = useMemo(() => trazasRendimientos(r), [r]);
  const dispersion = useMemo(() => trazaDispersion(r), [r]);
  const movil = useMemo(
    () =>
      rangoMovil(r.rolling.values) === null
        ? []
        : [
            trazaLinea({
              x: r.rolling.dates,
              y: r.rolling.values,
              nombre: `Correlación móvil (${formatEntero(r.window)})`,
              color: COLORES.texto,
              formatoY: '.2f',
            }),
          ],
    [r],
  );
  const layoutMovil = useMemo<Partial<Layout>>(
    () => ({
      ...segmentos,
      yaxis: { range: [-1.05, 1.05], tickvals: [-1, -0.5, 0, 0.5, 1], zeroline: false },
      showlegend: false,
      shapes: [
        ...segmentos.shapes,
        lineaHorizontal(0, { color: COLORES.eje, trazo: 'solid', ancho: 1 }),
        ...(pearson === null
          ? []
          : [lineaHorizontal(pearson, { color: COLORES.textoSecundario, trazo: 'dash' })]),
        ...(filtroActivo
          ? [lineaHorizontal(minimo, { color: COLORES.umbralEntrada, trazo: 'dot' })]
          : []),
      ],
      annotations: [
        ...segmentos.annotations,
        ...(pearson === null
          ? []
          : [
              etiquetaLinea(
                pearson,
                `${periodoRho}: ${formatNumber(pearson, 2)}`,
                COLORES.textoSecundario,
              ),
            ]),
        ...(filtroActivo
          ? [
              etiquetaLinea(
                minimo,
                `mínimo del filtro: ${formatNumber(minimo, 2)}`,
                COLORES.umbralEntrada,
              ),
            ]
          : []),
      ],
    }),
    [pearson, periodoRho, filtroActivo, minimo, segmentos],
  );
  const layoutNormalizados = useMemo<Partial<Layout>>(() => ({ ...segmentos }), [segmentos]);
  const layoutDispersion = useMemo<Partial<Layout>>(
    () => ({ showlegend: false, hovermode: 'closest' }),
    [],
  );
  const layoutRendimientos = useMemo<Partial<Layout>>(
    () => fusionarLayout({ hovermode: 'x unified' }, segmentos),
    [segmentos],
  );

  return (
    <div className="space-y-5">
      {r.synthetic && !parSintetico && (
        <Aviso tono="sintetico" titulo="Hay series SINTÉTICAS en la matriz">
          <p>
            Alguna de las series añadidas es SINTÉTICA: sirve para aprender, no describe ningún
            mercado. Los gráficos llevan la marca SINTÉTICO.
          </p>
        </Aviso>
      )}
      <ListaAvisos avisos={r.warnings} titulo="Avisos del cálculo" />
      {r.reserved_note && (
        <Aviso tono="info" titulo="El periodo de prueba no se muestra">
          <p data-testid="nota-prueba-reservada">{r.reserved_note}</p>
          <p className="mt-1">
            Las correlaciones, los precios base 100, la correlación móvil y los rendimientos usan
            {r.reserved_study && r.shown_end
              ? ` solo los datos hasta el ${r.shown_end}, antes de la prueba de ese estudio`
              : ' solo la formación y la validación'}
            : así nada de lo que ves aquí sirve para elegir umbrales con la prueba.
          </p>
        </Aviso>
      )}

      <div>
        <h4 className="mb-2 text-base font-semibold">Matrices de correlación</h4>
        <div className="grid gap-3 lg:grid-cols-2" data-testid="mapas-calor">
          <MapaCalor r={r} metodo="pearson" onElegir={onElegirPar} />
          <MapaCalor r={r} metodo="spearman" onElegir={onElegirPar} />
        </div>
        <p className="mt-1 text-xs text-tinta-suave">
          Azul: se mueven a la vez; rojo: al revés; gris: sin relación lineal. Cada celda usa sus
          propias fechas comunes (n). Pulsa una celda, o «Ver» en la tabla, para estudiar ese par
          abajo.
        </p>
        <TablaDatos
          className="mt-3"
          titulo="Correlación de cada par de series"
          densa
          filas={filas}
          claveFila={(f) => f.clave}
          resaltarFila={(f) => f.i === pi && f.j === pj}
          columnas={[
            {
              clave: 'par',
              titulo: 'Par',
              valor: (f: FilaPar) => (
                <span className="whitespace-nowrap">
                  <code className="font-mono">{f.a}</code> ·{' '}
                  <code className="font-mono">{f.b}</code>
                </span>
              ),
            },
            {
              clave: 'pearson',
              titulo: 'Pearson',
              numerica: true,
              valor: (f) => formatNumber(f.pearson, 2),
              ayuda: AYUDA_PEARSON,
            },
            {
              clave: 'spearman',
              titulo: 'Spearman',
              numerica: true,
              valor: (f) => formatNumber(f.spearman, 2),
              ayuda: AYUDA_SPEARMAN,
            },
            {
              clave: 'n',
              titulo: 'n',
              numerica: true,
              valor: (f) => formatEntero(f.n),
              ayuda: AYUDA_N,
            },
            {
              clave: 'ver',
              titulo: 'Estudiar',
              valor: (f) =>
                f.i === pi && f.j === pj ? (
                  <span className="text-xs font-medium text-tinta-suave">En estudio</span>
                ) : (
                  <Boton
                    tamano="sm"
                    variante="sutil"
                    onClick={() => onElegirPar(f.i, f.j)}
                    aria-label={`Ver la correlación móvil de ${f.a} y ${f.b}`}
                  >
                    Ver
                  </Boton>
                ),
            },
          ]}
        />
      </div>

      <Grafico
        titulo="Precios normalizados (base 100)"
        descripcion={`Precio de cada serie dividido por su primer valor común y multiplicado por 100, de ${formatRangoFechas(r.normalized.dates[0], r.normalized.dates.at(-1))}. Permite comparar trayectorias con precios de distinta escala.${textoSombreadoReservado(r)}`}
        datos={normalizados}
        layout={layoutNormalizados}
        tituloY="Base 100"
        sintetico={r.synthetic}
        alto={340}
        tabla={
          <TablaDatos
            titulo="Valor final de cada serie (base 100)"
            ocultarTitulo
            densa
            filas={r.symbols}
            claveFila={(s) => s}
            columnas={[
              {
                clave: 'serie',
                titulo: 'Serie',
                valor: (s, i) => (
                  <span className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="inline-block h-0.5 w-4"
                      style={{ backgroundColor: colorSerie(i) }}
                    />
                    <code className="font-mono">{s}</code>
                  </span>
                ),
              },
              {
                clave: 'final',
                titulo: `Valor el ${r.normalized.dates.at(-1) ?? '—'}`,
                numerica: true,
                valor: (s) => {
                  const v = (r.normalized.series[s] ?? []).filter((x) => x !== null);
                  return formatNumber(v.at(-1), 2);
                },
              },
            ]}
          />
        }
      />

      <section aria-labelledby="titulo-par-estudio" className="space-y-3">
        <h4 id="titulo-par-estudio" className="text-base font-semibold">
          Par en estudio: <code className="font-mono">{sa}</code> y{' '}
          <code className="font-mono">{sb}</code>
        </h4>
        <ListaDatos>
          <Dato etiqueta="Pearson" valor={formatNumber(pearson, 2)} ayuda={AYUDA_PEARSON} />
          <Dato etiqueta="Spearman" valor={formatNumber(spearman, 2)} ayuda={AYUDA_SPEARMAN} />
          <Dato etiqueta="n" valor={formatEntero(n)} unidad="días comunes" ayuda={AYUDA_N} />
          <Dato
            etiqueta="Correlación móvil"
            valor={
              rango ? `${formatNumber(rango.min, 2)} a ${formatNumber(rango.max, 2)}` : 'Sin datos'
            }
            unidad={`ventana ${formatEntero(r.window)}`}
            ayuda="Mínimo y máximo de la correlación calculada en ventanas móviles. Si varía mucho, la relación diaria no es estable."
          />
        </ListaDatos>

        <Grafico
          titulo={`Correlación móvil de ${formatEntero(r.window)} sesiones`}
          descripcion={
            rango
              ? `Correlación de Pearson de ${sa} y ${sb} en ventanas móviles de ${formatEntero(r.window)} observaciones; oscila entre ${formatNumber(rango.min, 2)} y ${formatNumber(rango.max, 2)}. La línea discontinua es la correlación ${periodo.frase} (${formatNumber(pearson, 2)}).`
              : 'Sin correlación móvil: la ventana es mayor que las observaciones comunes.'
          }
          datos={movil}
          layout={layoutMovil}
          tituloY="ρ"
          sintetico={r.synthetic}
          alto={300}
          vacio={`La ventana (${formatEntero(ventana)}) es mayor que las observaciones comunes del par (${formatEntero(n)}): no hay correlación móvil que dibujar. Reduce la ventana.`}
        />

        <div className="grid gap-3 lg:grid-cols-2">
          <Grafico
            titulo="Log-rendimientos diarios (%)"
            descripcion={`Log-rendimientos diarios de ${sa} y ${sb} en porcentaje, en las fechas comunes.`}
            datos={rendimientos}
            layout={layoutRendimientos}
            tituloY="%"
            sintetico={r.synthetic}
            alto={320}
          />
          <Grafico
            titulo="Dispersión de los rendimientos"
            descripcion={`Cada punto es un día: rendimiento de ${sa} en el eje horizontal y de ${sb} en el vertical. Cuanto más se alinean en diagonal, mayor la correlación (${formatNumber(pearson, 2)}).`}
            datos={dispersion}
            layout={layoutDispersion}
            ejeFechas={false}
            tituloX={`${sa} (%)`}
            tituloY={`${sb} (%)`}
            sintetico={r.synthetic}
            alto={320}
          />
        </div>
      </section>
    </div>
  );
}

export function Explorador() {
  const completo = useLab(selectParCompleto);
  const { a, b, execA, execB } = useLab(
    useShallow((s) => ({ a: s.par.a, b: s.par.b, execA: s.par.execA, execB: s.par.execB })),
  );
  const [ventana, setVentana] = useState(VENTANA_POR_DEFECTO);
  const [extras, setExtras] = useState<SeriesMetaOut[]>([]);
  const [parElegido, setParElegido] = useState<[number, number]>([0, 1]);

  const extrasVigentes = extras.filter((m) => !mismoActivo(m, a) && !mismoActivo(m, b));
  const total = 2 + extrasVigentes.length;
  const [pi, pj] = parElegido;
  const par: [number, number] = pi < total && pj < total && pi !== pj ? parElegido : [0, 1];

  // La división del análisis: la API corta todo al final de la validación (G91). Con los
  // ejecutables del par, sobre las mismas fechas que el análisis (G121).
  const { analysis } = useConfigEfectiva();
  const { train, validation, test } = analysis.split;
  const peticion: CorrelationRequest | null =
    a && b
      ? {
          series: [consultaSerie(a), consultaSerie(b), ...extrasVigentes.map(consultaDesdeMeta)],
          window: ventana,
          pair: par,
          split: { train, validation, test },
          exec_a: execA ? consultaSerie(execA) : null,
          exec_b: execB ? consultaSerie(execB) : null,
        }
      : null;
  const { datos, anteriores, cargando, error, reintentar } = useConsulta(
    peticion,
    (p: CorrelationRequest, signal) => api.correlaciones(p, { signal }),
  );
  const simbolos = peticion?.series.map((s) => s.symbol) ?? [];
  // Mientras se recalcula (otra ventana u otro par) se atenúan los datos anteriores de las
  // mismas series; con otras series no se muestran (serían de otro par).
  const r =
    datos ??
    (cargando && anteriores && anteriores.symbols.join('|') === simbolos.join('|')
      ? anteriores
      : null);

  return (
    <Seccion
      id="explorador-correlaciones"
      titulo="Explorador de correlaciones"
      ayuda="Correlaciones de los log-rendimientos diarios en las fechas comunes de cada par de series. Es exploratorio: no prueba la cointegración."
      descripcion={
        <p>
          Cómo se mueven las series día a día. Útil para conocer el par, pero recuerda: una
          correlación alta no implica cointegración, y una baja no la descarta.
        </p>
      }
    >
      {!completo ? (
        <EstadoVacio
          titulo="Primero elige un par en Universo y datos…"
          pestana="universo"
          textoAccion="Ir a 1. Universo y datos"
        >
          <p>
            Carga un par de ejemplo, busca dos activos, sube tus CSV o genera un par SINTÉTICO.
            Después vuelve aquí para ver cómo se mueven juntos.
          </p>
        </EstadoVacio>
      ) : (
        <div className="space-y-4">
          <ComoLeer r={r} />

          <div className="flex flex-wrap items-end gap-4">
            <CampoNumero
              className="w-80 max-w-full"
              etiqueta="Ventana de la correlación móvil"
              valor={ventana}
              onCambio={(v) => {
                if (v !== null) setVentana(v);
              }}
              min={VENTANA_MIN}
              max={VENTANA_MAX}
              entero
              unidad="sesiones"
              ayuda={AYUDA_VENTANA}
            />
            {ventana !== VENTANA_POR_DEFECTO && (
              <Boton tamano="sm" variante="sutil" onClick={() => setVentana(VENTANA_POR_DEFECTO)}>
                Volver a {formatEntero(VENTANA_POR_DEFECTO)}
              </Boton>
            )}
          </div>

          <SeriesExtra elegidas={extrasVigentes} onCambio={setExtras} />

          {cargando && <Cargando texto="Calculando las correlaciones…" />}
          <MensajeError
            error={error}
            titulo="No se pudieron calcular las correlaciones"
            onReintentar={reintentar}
          />
          {r && (
            <div
              className={cx('transition-opacity', cargando && 'opacity-50')}
              aria-busy={cargando || undefined}
              data-testid="resultados-correlacion"
            >
              <Resultados r={r} ventana={ventana} onElegirPar={(i, j) => setParElegido([i, j])} />
            </div>
          )}
        </div>
      )}
    </Seccion>
  );
}
