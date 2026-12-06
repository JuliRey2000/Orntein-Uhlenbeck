/**
 * Ejemplo pedagógico lado a lado (sección 3) con el generador SINTÉTICO:
 * «correlacionado pero no cointegrado» frente a «cointegrado con baja correlación».
 * Cada par se genera, se mide su correlación y se analiza (Engle–Granger y OU) con la
 * configuración por defecto, sin tocar el par actual del laboratorio.
 *
 * Como el explorador (G91 y G107), nada llega más allá del final de la validación de la
 * división por defecto (la misma del análisis) ni de la prueba pendiente de un estudio de
 * ese par: el periodo de prueba se sombrea como reservado y sin datos.
 *
 * Cada escenario se prepara por separado (G119): si falla uno, el otro se muestra igual. Si
 * un estudio pendiente reserva una prueba que empieza antes del final de la validación por
 * defecto, el análisis de ese par responde 400 PERIODO_DE_PRUEBA_RESERVADO: la columna
 * muestra la correlación recortada y su sombreado, y explica por qué no hay cointegración ni
 * OU.
 */
import { useMemo, useState } from 'react';
import type { Layout } from 'plotly.js-dist-min';

import { aApiError, api, esOUValido, refDesdeMeta, type ApiError } from '@/api';
import type {
  CorrelationOut,
  OUInvalidOut,
  PairAnalysisOut,
  SyntheticOut,
  SyntheticScenario,
} from '@/api/schema';
import {
  Aviso,
  Boton,
  CampoNumero,
  Cargando,
  Dato,
  EstadoPar,
  EtiquetaSintetico,
  Grafico,
  ListaDatos,
  MensajeError,
  Seccion,
} from '@/components';
import { ETIQUETAS_DIRECCION, tituloCausa } from '@/lib/estados';
import { formatDias, formatEntero, formatNumber, formatPValue } from '@/lib/format';
import { irAPestana } from '@/lib/pestanas';
import { LEYENDA_ABAJO, fusionarLayout, segmentosMuestra } from '@/lib/plotly';
import { DEFECTOS_ANALISIS, labStore, useOperacion } from '@/store';

import {
  VENTANA_POR_DEFECTO,
  consultaDesdeMeta,
  corteReservado,
  fechaMasTemprana,
  nDelPar,
  nombreEstudioReservado,
  pearsonDelPar,
  periodoMostrado,
  recortarCorrelacion,
  spearmanDelPar,
  textoSombreadoReservado,
  trazaDispersion,
  trazasNormalizados,
} from './graficos';
import { usePeticionManual } from './usePeticion';

type EscenarioEjemplo = Extract<
  SyntheticScenario,
  'correlado_no_cointegrado' | 'cointegrado_baja_correlacion'
>;

const ESCENARIOS_EJEMPLO: EscenarioEjemplo[] = [
  'correlado_no_cointegrado',
  'cointegrado_baja_correlacion',
];

const TEXTOS: Record<
  EscenarioEjemplo,
  { titulo: string; construido: string; cointegrado: boolean; contradiccion: string }
> = {
  correlado_no_cointegrado: {
    titulo: 'Muy correlacionados, pero NO cointegrados',
    construido:
      'Por construcción: dos paseos aleatorios con rendimientos diarios muy correlacionados y sin relación de largo plazo. El spread no vuelve.',
    cointegrado: false,
    contradiccion:
      'Con esta semilla la prueba encuentra evidencia aunque, por construcción, no hay cointegración: es un falso positivo. Ocurre por azar con algunas semillas; prueba con otra.',
  },
  cointegrado_baja_correlacion: {
    titulo: 'Cointegrados, con correlación baja',
    construido:
      'Por construcción: los log-precios mantienen una relación de largo plazo y el spread es un OU rápido y ruidoso, así que los rendimientos diarios apenas se parecen.',
    cointegrado: true,
    contradiccion:
      'Con esta semilla la prueba no detecta la relación que sí existe por construcción: las pruebas tienen potencia limitada. Prueba con otra semilla.',
  },
};

/** Código de causa equivalente a cada OU no válido (para su título corto). */
const CAUSA_OU: Record<OUInvalidOut['status'], string> = {
  no_estacionario: 'OU_NO_ESTACIONARIO',
  b_no_positivo: 'OU_B_NO_POSITIVO',
  datos_insuficientes: 'OU_DATOS_INSUFICIENTES',
};

/**
 * Un escenario del ejemplo. La correlación y el análisis pueden fallar por separado (p. ej.
 * el análisis, por la prueba reservada de un estudio; G119); si falla la generación del par,
 * solo queda `errorGeneracion`.
 */
interface ResultadoEscenario {
  escenario: EscenarioEjemplo;
  sintetico: SyntheticOut | null;
  correlacion: CorrelationOut | null;
  analisis: PairAnalysisOut | null;
  errorGeneracion: ApiError | null;
  errorCorrelacion: ApiError | null;
  errorAnalisis: ApiError | null;
}

interface Comparacion {
  semilla: number;
  resultados: ResultadoEscenario[];
}

/** Código de la API cuando lo pedido incluye la prueba pendiente de un estudio. */
const PRUEBA_RESERVADA = 'PERIODO_DE_PRUEBA_RESERVADO';

/** Valor o error de una promesa ya resuelta con `Promise.allSettled`. */
function valorOError<T>(r: PromiseSettledResult<T>): [T | null, ApiError | null] {
  return r.status === 'fulfilled' ? [r.value, null] : [null, aApiError(r.reason)];
}

async function generarEscenario(
  escenario: EscenarioEjemplo,
  semilla: number,
  signal: AbortSignal,
): Promise<ResultadoEscenario> {
  const sintetico = await api.generarSintetico({ scenario: escenario, seed: semilla }, { signal });
  const [rCorrelacion, rAnalisis] = await Promise.allSettled([
    api.correlaciones(
      {
        series: [consultaDesdeMeta(sintetico.a), consultaDesdeMeta(sintetico.b)],
        window: VENTANA_POR_DEFECTO,
        // La división por defecto, la misma que usa el análisis de abajo: la API corta todo
        // al final de la validación y antes de la prueba pendiente de un estudio (G91, G107).
        split: { ...DEFECTOS_ANALISIS.split },
      },
      { signal },
    ),
    api.analizar(
      {
        pair: { a: refDesdeMeta(sintetico.a), b: refDesdeMeta(sintetico.b) },
        include_test: false,
      },
      { signal },
    ),
  ]);
  const [correlacion, errorCorrelacion] = valorOError(rCorrelacion);
  const [analisis, errorAnalisis] = valorOError(rAnalisis);
  // Cancelado: que lo trate la petición entera.
  if (errorCorrelacion?.esCancelacion) throw errorCorrelacion;
  if (errorAnalisis?.esCancelacion) throw errorAnalisis;
  return {
    escenario,
    sintetico,
    correlacion,
    analisis: analisis?.analysis ?? null,
    errorGeneracion: null,
    errorCorrelacion,
    errorAnalisis,
  };
}

/**
 * Prepara los dos escenarios por separado (G119): si uno falla, el otro se muestra. Si fallan
 * los dos (sin conexión, cancelación…), falla la petición entera con el primer error.
 */
async function prepararComparacion(semilla: number, signal: AbortSignal): Promise<Comparacion> {
  const todos = await Promise.allSettled(
    ESCENARIOS_EJEMPLO.map((e) => generarEscenario(e, semilla, signal)),
  );
  const fallidos = todos.filter((r) => r.status === 'rejected');
  const primero = fallidos[0];
  if (primero && (fallidos.length === todos.length || aApiError(primero.reason).esCancelacion)) {
    throw aApiError(primero.reason);
  }
  return {
    semilla,
    resultados: ESCENARIOS_EJEMPLO.map((escenario, i) => {
      const r = todos[i];
      return r?.status === 'fulfilled'
        ? r.value
        : {
            escenario,
            sintetico: null,
            correlacion: null,
            analisis: null,
            errorGeneracion: aApiError(r?.reason),
            errorCorrelacion: null,
            errorAnalisis: null,
          };
    }),
  };
}

const LAYOUT_DISPERSION: Partial<Layout> = {
  showlegend: false,
  hovermode: 'closest',
  margin: { l: 48, r: 8, t: 8, b: 40 },
};
// Leyenda debajo: arriba tapaba las etiquetas de los segmentos (Form., Valid., Prueba).
const LAYOUT_PRECIOS: Partial<Layout> = {
  margin: { l: 48, r: 8, t: 24, b: 32 },
  legend: LEYENDA_ABAJO,
};

/** Cabecera de una columna: qué se construyó. */
function CabeceraColumna({ escenario }: { escenario: EscenarioEjemplo }) {
  const texto = TEXTOS[escenario];
  return (
    <header className="space-y-1">
      <EtiquetaSintetico tamano="sm" />
      <h4 id={`titulo-${escenario}`} className="text-base font-bold">
        {texto.titulo}
      </h4>
      <p className="text-sm text-tinta-suave">{texto.construido}</p>
    </header>
  );
}

const CLASES_COLUMNA =
  'flex min-w-0 flex-col gap-3 rounded-lg border-2 border-sintetico-borde bg-superficie p-4';

/**
 * Por qué no hay cointegración ni OU cuando un estudio pendiente reserva la prueba de este
 * par (G119): el análisis con la división por defecto la incluiría.
 */
function AnalisisReservado({ correlacion }: { correlacion: CorrelationOut | null }) {
  const estudio = correlacion ? nombreEstudioReservado(correlacion) : null;
  const inicio = correlacion?.reserved_study?.test_start;
  const quien = estudio
    ? `${estudio.charAt(0).toUpperCase()}${estudio.slice(1)}`
    : 'Un estudio de este par';
  return (
    <div data-testid="ejemplo-analisis-reservado">
      <Aviso tono="info" titulo="Sin cointegración ni OU: un estudio reserva la prueba de este par">
        <p>
          {quien} aún no ejecutó su prueba{inicio ? `, que empieza el ${inicio}` : ''}. El análisis
          con la división por defecto usaría fechas de ese periodo, así que no se hace: nada de lo
          que ves aquí sirve para elegir umbrales con la prueba.
          {correlacion ? ' La correlación y el gráfico llegan solo hasta antes de ella.' : ''}
        </p>
        <p className="mt-1">
          Prueba con otra semilla, o ejecuta la prueba de ese estudio en{' '}
          <button
            type="button"
            className="font-semibold text-acento underline"
            onClick={() => irAPestana('backtest')}
          >
            6. Backtest y riesgo
          </button>
          .
        </p>
      </Aviso>
    </div>
  );
}

function Columna({ r, semilla }: { r: ResultadoEscenario; semilla: number }) {
  if (!r.sintetico) {
    return (
      <article
        className={CLASES_COLUMNA}
        data-testid={`ejemplo-${r.escenario}`}
        aria-labelledby={`titulo-${r.escenario}`}
      >
        <CabeceraColumna escenario={r.escenario} />
        <MensajeError error={r.errorGeneracion} titulo="No se pudo generar este par" />
      </article>
    );
  }
  return <ColumnaConPar r={r} semilla={semilla} />;
}

function ColumnaConPar({ r, semilla }: { r: ResultadoEscenario; semilla: number }) {
  const texto = TEXTOS[r.escenario];
  const { analisis } = r;
  // Defensa adicional (G91): nada posterior al corte de la API ni al final de los gráficos
  // del análisis (la misma división).
  const hasta = fechaMasTemprana(r.correlacion?.shown_end, analisis?.chart_end);
  const correlacion = useMemo(
    () => (r.correlacion ? recortarCorrelacion(r.correlacion, hasta) : null),
    [r.correlacion, hasta],
  );
  const segmentos = useMemo(
    () =>
      correlacion
        ? segmentosMuestra(
            correlacion.split,
            correlacion.normalized.dates[0],
            corteReservado(correlacion),
          )
        : undefined,
    [correlacion],
  );
  const layoutPrecios = useMemo(() => fusionarLayout(LAYOUT_PRECIOS, segmentos), [segmentos]);
  const eg = analisis?.eg_decision;
  const pAjustado = eg ? eg.p_adjusted[eg.direction] : null;
  const ou = analisis?.ou;
  const detectado = eg?.evidence === true;
  const contradice = analisis !== null && detectado !== texto.cointegrado;
  const [sa = 'A', sb = 'B'] = correlacion?.pair_symbols ?? [];
  const precios = useMemo(
    () => (correlacion ? trazasNormalizados(correlacion, 1.5) : []),
    [correlacion],
  );
  const dispersion = useMemo(
    () => (correlacion ? trazaDispersion(correlacion, 4) : []),
    [correlacion],
  );
  const periodo = correlacion ? periodoMostrado(correlacion).frase : '';
  const { cargando } = useOperacion('sintetico');

  return (
    <article
      className={CLASES_COLUMNA}
      data-testid={`ejemplo-${r.escenario}`}
      aria-labelledby={`titulo-${r.escenario}`}
    >
      <CabeceraColumna escenario={r.escenario} />

      <div>
        <p className="mb-1 text-xs font-semibold tracking-wide text-tinta-suave uppercase">
          1. Correlación (rendimientos)
        </p>
        {correlacion ? (
          <ListaDatos className="sm:grid-cols-3 lg:grid-cols-3">
            <Dato
              etiqueta="Pearson"
              valor={formatNumber(pearsonDelPar(correlacion), 2)}
              ayuda={`Correlación lineal de los log-rendimientos diarios ${periodo} (la prueba queda reservada).`}
            />
            <Dato
              etiqueta="Spearman"
              valor={formatNumber(spearmanDelPar(correlacion), 2)}
              ayuda="Correlación de los rangos de los log-rendimientos."
            />
            <Dato
              etiqueta="n"
              valor={formatEntero(nDelPar(correlacion))}
              ayuda={`Días con rendimiento en las dos series, ${periodo}.`}
            />
          </ListaDatos>
        ) : (
          <MensajeError error={r.errorCorrelacion} titulo="No se pudo calcular la correlación" />
        )}
      </div>

      {analisis ? (
        <>
          <div>
            <p className="mb-1 text-xs font-semibold tracking-wide text-tinta-suave uppercase">
              2. Cointegración (precios, formación)
            </p>
            <EstadoPar estado={analisis.status} compacto />
            <ListaDatos className="mt-2 sm:grid-cols-2 lg:grid-cols-2">
              <Dato
                etiqueta="p ajustado (Engle–Granger)"
                valor={formatPValue(pAjustado)}
                ayuda="p-value de la prueba de Engle–Granger corregido por comparaciones múltiples, en la dirección elegida. Por debajo del nivel α (5 % por defecto) hay evidencia de cointegración."
              />
              <Dato
                etiqueta="Dirección"
                valor={eg ? ETIQUETAS_DIRECCION[eg.direction] : '—'}
                ayuda="Qué serie se regresa sobre cuál para construir el spread."
              />
            </ListaDatos>
          </div>

          <div>
            <p className="mb-1 text-xs font-semibold tracking-wide text-tinta-suave uppercase">
              3. Aptitud para OU (spread)
            </p>
            {esOUValido(ou) ? (
              <ListaDatos className="sm:grid-cols-2 lg:grid-cols-2">
                <Dato
                  etiqueta="Vida media"
                  valor={formatDias(ou.half_life, { unidad: ou.time_unit })}
                  ayuda="Tiempo esperado para que una desviación del spread respecto de μ (la referencia estadística del modelo) se reduzca a la mitad: ln 2 / λ."
                />
                <Dato
                  etiqueta="λ"
                  valor={formatNumber(ou.lam, 4)}
                  unidad={`por ${ou.time_unit}`}
                  ayuda="Velocidad de reversión del OU estimada en la formación."
                />
              </ListaDatos>
            ) : ou ? (
              <div className="text-sm">
                <p className="font-semibold">{tituloCausa(CAUSA_OU[ou.status])}</p>
                <details className="mt-1">
                  <summary className="cursor-pointer text-acento">Ver la explicación</summary>
                  <p className="mt-1">{ou.message}</p>
                </details>
              </div>
            ) : (
              <p className="text-sm text-tinta-suave">Sin ajuste del OU.</p>
            )}
          </div>
        </>
      ) : r.errorAnalisis?.code === PRUEBA_RESERVADA ? (
        <AnalisisReservado correlacion={correlacion} />
      ) : (
        <MensajeError error={r.errorAnalisis} titulo="No se pudo analizar este par" />
      )}

      {contradice && (
        <Aviso tono="advertencia" titulo="El resultado no coincide con lo construido">
          <p>{texto.contradiccion}</p>
        </Aviso>
      )}

      {correlacion?.reserved_note && (
        <p className="text-xs text-tinta-suave" data-testid="nota-prueba-reservada-ejemplo">
          {correlacion.reserved_note}
        </p>
      )}

      {correlacion && (
        <>
          <Grafico
            titulo="Precios base 100"
            descripcion={`Precios normalizados a base 100 de ${sa} y ${sb} (SINTÉTICOS, semilla ${formatEntero(semilla)}).${textoSombreadoReservado(correlacion)}`}
            datos={precios}
            layout={layoutPrecios}
            sintetico
            alto={220}
            config={{ displayModeBar: false }}
          />
          <Grafico
            titulo="Dispersión de los rendimientos (%)"
            descripcion={`Cada punto es un día: rendimiento de ${sa} (horizontal) frente al de ${sb} (vertical). Pearson ${formatNumber(pearsonDelPar(correlacion), 2)}.`}
            datos={dispersion}
            layout={LAYOUT_DISPERSION}
            ejeFechas={false}
            tituloX={`${sa} (%)`}
            tituloY={`${sb} (%)`}
            sintetico
            alto={240}
            config={{ displayModeBar: false }}
          />
        </>
      )}

      <div className="mt-auto pt-1">
        <Boton
          tamano="sm"
          cargando={cargando}
          onClick={() =>
            void labStore.getState().generarSintetico({ scenario: r.escenario, seed: semilla })
          }
        >
          Usar este par SINTÉTICO como par actual
        </Boton>
      </div>
    </article>
  );
}

export function EjemploPedagogico() {
  const [semilla, setSemilla] = useState(7);
  const peticion = usePeticionManual<Comparacion>();
  const { error: errorUso } = useOperacion('sintetico');
  const datos = peticion.datos;

  function generar() {
    const s = semilla;
    void peticion.ejecutar((signal) => prepararComparacion(s, signal));
  }

  return (
    <Seccion
      id="ejemplo-pedagogico"
      titulo={
        <span className="flex flex-wrap items-center gap-2">
          Ejemplo: correlación y cointegración no son lo mismo
          <EtiquetaSintetico tamano="sm" />
        </span>
      }
      ayuda="Dos pares SINTÉTICOS generados con la misma semilla, analizados con la configuración por defecto. El par actual del laboratorio no cambia."
      descripcion={
        <p>
          Se generan dos pares SINTÉTICOS cuya relación se conoce de antemano y se comparan las tres
          preguntas. Lo habitual: el primero tiene una correlación alta y ninguna evidencia de
          cointegración; el segundo, al revés. Los resultados dependen de la semilla.
        </p>
      }
    >
      <div className="flex flex-wrap items-end gap-3">
        <CampoNumero
          className="w-32"
          etiqueta="Semilla"
          valor={semilla}
          onCambio={(v) => {
            if (v !== null) setSemilla(v);
          }}
          min={0}
          max={4_294_967_295}
          entero
          ayuda="Número que fija el azar del generador: la misma semilla produce siempre las mismas series."
        />
        <Boton variante="primario" cargando={peticion.cargando} onClick={generar}>
          {datos ? 'Generar de nuevo' : 'Generar el ejemplo'}
        </Boton>
        {peticion.cargando && (
          <Boton variante="sutil" onClick={peticion.cancelar}>
            Cancelar
          </Boton>
        )}
      </div>

      {peticion.cargando && (
        <Cargando texto="Generando los dos pares SINTÉTICOS y analizándolos…" className="mt-3" />
      )}
      <MensajeError
        error={peticion.error}
        titulo="No se pudo preparar el ejemplo"
        onReintentar={generar}
        className="mt-3"
      />
      <MensajeError
        error={errorUso}
        titulo="No se pudo usar el par SINTÉTICO"
        onCerrar={() => labStore.getState().limpiarError('sintetico')}
        className="mt-3"
      />

      {!datos && !peticion.cargando && !peticion.error && (
        <p className="mt-3 rounded-lg border border-dashed border-borde bg-superficie px-4 py-6 text-center text-sm text-tinta-suave">
          Pulsa «Generar el ejemplo» para ver los dos pares lado a lado. No se descarga nada:
          funciona sin internet.
        </p>
      )}

      {datos && (
        <>
          <div
            className="mt-4 grid gap-4 lg:grid-cols-2"
            data-testid="ejemplo-pedagogico"
            aria-busy={peticion.cargando || undefined}
          >
            {datos.resultados.map((r) => (
              <Columna key={r.escenario} r={r} semilla={datos.semilla} />
            ))}
          </div>
          <Aviso tono="info" titulo="Qué muestra" className="mt-4">
            <p>
              La correlación mide si los rendimientos van a la vez día a día; la cointegración, si
              los precios mantienen una relación de largo plazo; la aptitud para OU, si el spread
              vuelve a un ritmo medible. Un par puede cumplir una y fallar en las otras. Para
              estudiar uno de estos pares a fondo, úsalo como par actual y ve a{' '}
              <button
                type="button"
                className="font-semibold text-acento underline"
                onClick={() => irAPestana('cointegracion')}
              >
                3. Cointegración y ranking
              </button>
              .
            </p>
          </Aviso>
        </>
      )}
    </Seccion>
  );
}
