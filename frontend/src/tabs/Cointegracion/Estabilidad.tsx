/**
 * Sección 4.4: estabilidad de Engle–Granger por ventanas dentro de la formación (p-value y
 * β por ventana, umbral, % de ventanas que lo superan y cambio de signo de β; decisiones
 * E5 y E10).
 */
import type { Data } from 'plotly.js-dist-min';

import type { EGStability, EGWindow, PairAnalysisOut } from '@/api';
import {
  Dato,
  EtiquetaSintetico,
  Formula,
  Grafico,
  ListaAvisos,
  ListaDatos,
  Seccion,
  TablaDatos,
} from '@/components';
import {
  esNumero,
  formatEntero,
  formatFecha,
  formatNumber,
  formatPorcentaje,
  formatPValue,
} from '@/lib/format';
import { COLORES, etiquetaLinea, lineaHorizontal } from '@/lib/plotly';

import { AYUDAS } from './textos';
import {
  formatEstadistico,
  formatValor,
  nombreDireccion,
  puntosPValor,
  resumenEstabilidad,
} from './utilidades';

const PLANTILLA_VENTANA = 'Ventana %{customdata[0]} a %{customdata[1]} (%{customdata[2]} obs.)';

function datosVentana(w: EGWindow): [string, string, string] {
  return [w.start, w.end, formatEntero(w.nobs)];
}

function trazasPValor(e: EGStability): Data[] {
  const { rechazan, noRechazan } = puntosPValor(e.windows);
  const evaluables = e.windows.filter((w) => w.evaluable !== false && esNumero(w.pvalue));
  return [
    {
      type: 'scatter',
      mode: 'lines',
      x: evaluables.map((w) => w.end),
      y: evaluables.map((w) => w.pvalue ?? null),
      name: 'p-value por ventana',
      showlegend: false,
      line: { color: COLORES.eje, width: 1 },
      hoverinfo: 'skip',
      connectgaps: false,
    },
    {
      type: 'scatter',
      mode: 'markers',
      x: rechazan.map((w) => w.end),
      y: rechazan.map((w) => w.pvalue ?? null),
      customdata: rechazan.map(datosVentana),
      name: 'Rechaza (p ≤ α)',
      marker: { symbol: 'circle', size: 10, color: COLORES.spread },
      hovertemplate: `${PLANTILLA_VENTANA}<br>p = %{y:,.4f}: rechaza<extra></extra>`,
    },
    {
      type: 'scatter',
      mode: 'markers',
      x: noRechazan.map((w) => w.end),
      y: noRechazan.map((w) => w.pvalue ?? null),
      customdata: noRechazan.map(datosVentana),
      name: 'No rechaza (p > α)',
      marker: { symbol: 'x', size: 11, color: COLORES.referencia },
      hovertemplate: `${PLANTILLA_VENTANA}<br>p = %{y:,.4f}: no rechaza<extra></extra>`,
    },
  ];
}

function trazasBeta(e: EGStability): Data[] {
  const conBeta = e.windows.filter((w) => esNumero(w.beta));
  return [
    {
      type: 'scatter',
      mode: 'lines+markers',
      x: conBeta.map((w) => w.end),
      y: conBeta.map((w) => w.beta ?? null),
      customdata: conBeta.map(datosVentana),
      name: 'β por ventana',
      line: { color: COLORES.serieA, width: 2 },
      marker: { size: 7, color: COLORES.serieA },
      hovertemplate: `${PLANTILLA_VENTANA}<br>β = %{y:,.4f}<extra></extra>`,
      connectgaps: false,
    },
  ];
}

export function Estabilidad({
  analisis,
  sintetico,
}: {
  analisis: PairAnalysisOut;
  sintetico: boolean;
}) {
  const e = analisis.stability;
  const betaFormacion = analisis.eg?.find((x) => x.direction === e?.direction)?.beta_ols ?? null;

  return (
    <Seccion
      id="coint-estabilidad"
      titulo="4. ¿La relación se sostiene en el tiempo? (estabilidad entre ventanas)"
      descripcion={
        <>
          <p>
            <strong>Intuición.</strong> Una relación que aparece en toda la formación puede deberse
            a un solo periodo. Se repite Engle–Granger en ventanas de unas 252 observaciones (≈ 1
            año) que avanzan de 63 en 63 (≈ 1 trimestre), siempre con la dirección elegida. Los
            p-values de cada ventana no se ajustan: son un diagnóstico, no un descubrimiento
            (decisión E5).
          </p>
          <Formula
            bloque
            tex={String.raw`\text{ventanas} = \left\lfloor \frac{n - w}{s} \right\rfloor + 1,\qquad \text{inestable si } \frac{\#\{p_j > \alpha\}}{\text{ventanas}} > \text{máximo} \ \text{ o } \ \beta \text{ cambia de signo}`}
            etiqueta="Número de ventanas: parte entera de n menos w entre s, más uno. Inestable si la fracción de ventanas con p mayor que alfa supera el máximo o si beta cambia de signo."
          />
          <p className="mt-1">
            Con 252 observaciones la prueba tiene poca potencia: incluso una relación real puede no
            detectarse en algunas ventanas, así que muchos pares reales saldrán «inestables». Una
            ventana que no se puede evaluar cuenta como fallida (decisión E10).
          </p>
        </>
      }
      acciones={sintetico ? <EtiquetaSintetico /> : undefined}
    >
      {!e ? (
        <p className="text-sm text-tinta-suave" data-testid="estabilidad-no-disponible">
          No hay estabilidad por ventanas: el análisis se detuvo antes (revisa el estado del par).
        </p>
      ) : (
        <ContenidoEstabilidad
          e={e}
          betaFormacion={betaFormacion}
          simboloA={analisis.symbol_a}
          simboloB={analisis.symbol_b}
        />
      )}
    </Seccion>
  );
}

function ContenidoEstabilidad({
  e,
  betaFormacion,
  simboloA,
  simboloB,
}: {
  e: EGStability;
  betaFormacion: number | null;
  simboloA: string;
  simboloB: string;
}) {
  const r = resumenEstabilidad(e);
  const alfa = e.alpha_level;
  const noEvaluables = e.windows.filter((w) => w.evaluable === false);
  const tabla = (
    <TablaDatos<EGWindow>
      titulo="Engle–Granger por ventana (dirección fija, p sin ajustar)"
      densa
      maxFilas={12}
      filas={e.windows}
      claveFila={(w) => `${w.start}-${w.end}`}
      columnas={[
        {
          clave: 'inicio',
          titulo: 'Inicio',
          className: 'whitespace-nowrap',
          valor: (w) => formatFecha(w.start),
        },
        {
          clave: 'fin',
          titulo: 'Fin',
          className: 'whitespace-nowrap',
          valor: (w) => formatFecha(w.end),
        },
        { clave: 'n', titulo: 'Obs.', numerica: true, valor: (w) => formatEntero(w.nobs) },
        {
          clave: 'estadistico',
          titulo: 'Estadístico',
          numerica: true,
          valor: (w) => formatEstadistico(w.statistic),
        },
        { clave: 'p', titulo: 'p-value', numerica: true, valor: (w) => formatPValue(w.pvalue) },
        { clave: 'beta', titulo: 'β', numerica: true, valor: (w) => formatValor(w.beta) },
        {
          clave: 'resultado',
          titulo: 'Resultado',
          valor: (w) =>
            w.evaluable === false
              ? `No evaluable: ${w.reason ?? 'sin motivo'}`
              : w.passed
                ? 'Rechaza (p ≤ α)'
                : 'No rechaza (p > α)',
        },
      ]}
    />
  );

  return (
    <>
      <ListaDatos>
        <Dato
          etiqueta="Dirección evaluada"
          ayuda={AYUDAS.direccionEvaluada}
          valor={nombreDireccion(e.direction, simboloA, simboloB)}
        />
        <Dato
          etiqueta="Ventanas"
          ayuda={AYUDAS.ventanas}
          valor={formatEntero(r.total)}
          unidad={`de ${formatEntero(e.window)} obs., paso ${formatEntero(e.step)}`}
        />
        <Dato
          etiqueta="Ventanas con p > α"
          ayuda={AYUDAS.fallidas}
          valor={
            <span data-testid="ventanas-fallidas">
              {formatEntero(r.fallidas)} de {formatEntero(r.total)} (
              {formatPorcentaje(r.fraccionFallidas, 0)})
            </span>
          }
        />
        <Dato
          etiqueta="Máximo tolerado"
          ayuda={AYUDAS.maxFallidas}
          valor={formatPorcentaje(e.max_fail_frac, 0)}
        />
        <Dato
          etiqueta="Cambio de signo de β"
          ayuda={AYUDAS.cambioSigno}
          valor={<span data-testid="cambio-signo">{e.beta_sign_change ? 'Sí' : 'No'}</span>}
        />
        <Dato
          etiqueta="Resultado"
          valor={
            <span data-testid="resultado-estabilidad">
              {e.unstable ? '⚠️ Inestable entre ventanas' : 'Sin inestabilidad con estas reglas'}
            </span>
          }
        />
      </ListaDatos>

      <ListaAvisos
        avisos={e.reasons}
        tono={e.unstable ? 'advertencia' : 'info'}
        titulo="Lectura de la API"
      />

      {r.total === 0 ? null : (
        <div className="grid gap-4 lg:grid-cols-2 *:min-w-0">
          <Grafico
            titulo="p-value de Engle–Granger por ventana"
            descripcion={`p-value sin ajustar de cada ventana (fecha de fin en el eje), con el umbral α = ${formatNumber(alfa, { decimales: 4, minDecimales: 0 })}. ${formatEntero(r.fallidas)} de ${formatEntero(r.total)} ventanas fallan (${formatPorcentaje(r.fraccionFallidas, 0)}): su p-value supera el umbral o no se pudieron evaluar; el máximo tolerado es ${formatPorcentaje(e.max_fail_frac, 0)}.`}
            datos={trazasPValor(e)}
            tituloX="Fin de la ventana"
            tituloY="p-value"
            alto={300}
            layout={{
              shapes: [lineaHorizontal(alfa, { color: COLORES.umbralEntrada, trazo: 'dash' })],
              annotations: [
                etiquetaLinea(
                  alfa,
                  `α = ${formatNumber(alfa, { decimales: 4, minDecimales: 0 })}`,
                  COLORES.umbralEntrada,
                ),
              ],
              yaxis: { rangemode: 'tozero' },
            }}
            tabla={tabla}
          />
          <Grafico
            titulo="β por ventana"
            descripcion={`β estimado en cada ventana, con la línea del cero${esNumero(betaFormacion) ? ` y el β de toda la formación (${formatValor(betaFormacion)})` : ''}. ${e.beta_sign_change ? 'β cambia de signo entre ventanas: la relación se invirtió.' : 'β mantiene el mismo signo en todas las ventanas con β.'}`}
            datos={trazasBeta(e)}
            tituloX="Fin de la ventana"
            tituloY="β"
            alto={300}
            layout={{
              shapes: [
                lineaHorizontal(0, { color: COLORES.eje, trazo: 'solid', ancho: 1 }),
                ...(esNumero(betaFormacion)
                  ? [lineaHorizontal(betaFormacion, { color: COLORES.referencia, trazo: 'dot' })]
                  : []),
              ],
              annotations: esNumero(betaFormacion)
                ? [etiquetaLinea(betaFormacion, 'β de toda la formación')]
                : [],
            }}
          />
        </div>
      )}
      {noEvaluables.length > 0 && (
        <ListaAvisos
          avisos={noEvaluables.map(
            (w) =>
              `Ventana ${formatFecha(w.start)} a ${formatFecha(w.end)}: no evaluable (${w.reason ?? 'sin motivo'}); cuenta como fallida.`,
          )}
          titulo="Ventanas no evaluables"
        />
      )}
    </>
  );
}
