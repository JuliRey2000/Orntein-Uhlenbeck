/**
 * Ejemplo pedagógico lado a lado (sección 3) con el generador SINTÉTICO:
 * «correlacionado pero no cointegrado» frente a «cointegrado con baja correlación».
 * Cada par se genera, se mide su correlación y se analiza (Engle–Granger y OU) con la
 * configuración por defecto, sin tocar el par actual del laboratorio.
 */
import { useMemo, useState } from 'react';
import type { Layout } from 'plotly.js-dist-min';

import { api, esOUValido, refDesdeMeta } from '@/api';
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
import { labStore, useOperacion } from '@/store';

import {
  VENTANA_POR_DEFECTO,
  consultaDesdeMeta,
  nDelPar,
  pearsonDelPar,
  spearmanDelPar,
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

interface ResultadoEscenario {
  escenario: EscenarioEjemplo;
  sintetico: SyntheticOut;
  correlacion: CorrelationOut;
  analisis: PairAnalysisOut;
}

interface Comparacion {
  semilla: number;
  resultados: ResultadoEscenario[];
}

async function generarEscenario(
  escenario: EscenarioEjemplo,
  semilla: number,
  signal: AbortSignal,
): Promise<ResultadoEscenario> {
  const sintetico = await api.generarSintetico({ scenario: escenario, seed: semilla }, { signal });
  const [correlacion, analisis] = await Promise.all([
    api.correlaciones(
      {
        series: [consultaDesdeMeta(sintetico.a), consultaDesdeMeta(sintetico.b)],
        window: VENTANA_POR_DEFECTO,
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
  return { escenario, sintetico, correlacion, analisis: analisis.analysis };
}

const LAYOUT_DISPERSION: Partial<Layout> = {
  showlegend: false,
  hovermode: 'closest',
  margin: { l: 48, r: 8, t: 8, b: 40 },
};
const LAYOUT_PRECIOS: Partial<Layout> = { margin: { l: 48, r: 8, t: 24, b: 32 } };

function Columna({ r, semilla }: { r: ResultadoEscenario; semilla: number }) {
  const texto = TEXTOS[r.escenario];
  const { analisis, correlacion } = r;
  const eg = analisis.eg_decision;
  const pAjustado = eg ? eg.p_adjusted[eg.direction] : null;
  const ou = analisis.ou;
  const detectado = eg?.evidence === true;
  const contradice = detectado !== texto.cointegrado;
  const [sa = 'A', sb = 'B'] = correlacion.pair_symbols;
  const precios = useMemo(() => trazasNormalizados(correlacion, 1.5), [correlacion]);
  const dispersion = useMemo(() => trazaDispersion(correlacion, 4), [correlacion]);
  const { cargando } = useOperacion('sintetico');

  return (
    <article
      className="flex min-w-0 flex-col gap-3 rounded-lg border-2 border-sintetico-borde bg-superficie p-4"
      data-testid={`ejemplo-${r.escenario}`}
      aria-labelledby={`titulo-${r.escenario}`}
    >
      <header className="space-y-1">
        <EtiquetaSintetico tamano="sm" />
        <h4 id={`titulo-${r.escenario}`} className="text-base font-bold">
          {texto.titulo}
        </h4>
        <p className="text-sm text-tinta-suave">{texto.construido}</p>
      </header>

      <div>
        <p className="mb-1 text-xs font-semibold tracking-wide text-tinta-suave uppercase">
          1. Correlación (rendimientos)
        </p>
        <ListaDatos className="sm:grid-cols-3 lg:grid-cols-3">
          <Dato
            etiqueta="Pearson"
            valor={formatNumber(pearsonDelPar(correlacion), 2)}
            ayuda="Correlación lineal de los log-rendimientos diarios en toda la muestra."
          />
          <Dato
            etiqueta="Spearman"
            valor={formatNumber(spearmanDelPar(correlacion), 2)}
            ayuda="Correlación de los rangos de los log-rendimientos."
          />
          <Dato
            etiqueta="n"
            valor={formatEntero(nDelPar(correlacion))}
            ayuda="Días con rendimiento en las dos series."
          />
        </ListaDatos>
      </div>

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

      {contradice && (
        <Aviso tono="advertencia" titulo="El resultado no coincide con lo construido">
          <p>{texto.contradiccion}</p>
        </Aviso>
      )}

      <Grafico
        titulo="Precios base 100"
        descripcion={`Precios normalizados a base 100 de ${sa} y ${sb} (SINTÉTICOS, semilla ${formatEntero(semilla)}).`}
        datos={precios}
        layout={LAYOUT_PRECIOS}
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
    void peticion.ejecutar(async (signal) => ({
      semilla: s,
      resultados: await Promise.all(ESCENARIOS_EJEMPLO.map((e) => generarEscenario(e, s, signal))),
    }));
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
