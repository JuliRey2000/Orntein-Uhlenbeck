/**
 * Sección 4.2: Engle–Granger en las dos direcciones (estadístico, p-value de MacKinnon,
 * valores críticos al 1/5/10 %, nivel, ventana, observaciones, tendencia y rezagos), con
 * la dirección elegida e indicada (decisión E3).
 */
import type { Data } from 'plotly.js-dist-min';

import type { EGResult, PairAnalysisOut } from '@/api';
import {
  Aviso,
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
  formatEntero,
  formatNumber,
  formatPValue,
  formatRangoFechas,
  esNumero,
} from '@/lib/format';
import { COLORES } from '@/lib/plotly';

import { AYUDAS } from './textos';
import {
  egOrdenadas,
  etiquetaNivel,
  etiquetaTendencia,
  formatEstadistico,
  formatValor,
  NIVELES_CRITICOS,
  textoDireccion,
  valorCritico,
} from './utilidades';

/** Trazas del gráfico «estadístico frente a valores críticos» (una fila por dirección). */
function trazasRegla(eg: readonly EGResult[]): Data[] {
  const conEstadistico = eg.filter((e) => esNumero(e.statistic));
  const criticos = conEstadistico.flatMap((e) =>
    NIVELES_CRITICOS.map((n) => ({ e, n, v: valorCritico(e.critical_values, n) })),
  );
  const validos = criticos.filter((c) => c.v !== null);
  return [
    {
      type: 'scatter',
      mode: 'text+markers',
      name: 'Valores críticos (1 %, 5 %, 10 %)',
      x: validos.map((c) => c.v),
      y: validos.map((c) => textoDireccion(c.e)),
      text: validos.map((c) => etiquetaNivel(c.n)),
      textposition: 'top center',
      cliponaxis: false,
      textfont: { size: 10, color: COLORES.textoSecundario },
      marker: {
        symbol: 'line-ns-open',
        size: 18,
        color: COLORES.textoSecundario,
        line: { width: 2 },
      },
      hovertemplate: 'Valor crítico al %{text}: %{x:,.3f}<extra></extra>',
    },
    {
      type: 'scatter',
      mode: 'markers',
      name: 'Estadístico de Engle–Granger',
      x: conEstadistico.map((e) => e.statistic),
      y: conEstadistico.map((e) => textoDireccion(e)),
      marker: { symbol: 'diamond', size: 12, color: COLORES.serieA },
      hovertemplate: 'Estadístico: %{x:,.3f}<extra>%{y}</extra>',
    },
  ];
}

export function EngleGranger({
  analisis,
  sintetico,
}: {
  analisis: PairAnalysisOut;
  sintetico: boolean;
}) {
  const eg = egOrdenadas(analisis);
  const decision = analisis.eg_decision;
  const elegida = decision?.direction ?? analisis.chosen_direction ?? null;
  const automatica = decision?.direction_was_auto ?? analisis.direction_was_auto;
  const primera = eg[0];
  const split = analisis.split;
  const alfa = decision?.alpha_level ?? null;
  const avisos = eg.map((e) => e.warning).filter((w): w is string => !!w);
  const egElegida = eg.find((e) => e.direction === elegida) ?? null;

  return (
    <Seccion
      id="coint-engle-granger"
      titulo="2. ¿Hay una relación de largo plazo? (Engle–Granger)"
      descripcion={
        <>
          <p>
            <strong>Intuición.</strong> Se busca la mezcla de las dos series que se mantiene
            estable: se regresa una sobre la otra y se comprueba si lo que sobra (el residuo, que es
            el spread candidato) vuelve a su nivel o deambula. Regresar A sobre B no es lo mismo que
            B sobre A, así que se prueban las dos direcciones.
          </p>
          <Formula
            bloque
            tex={String.raw`\text{Paso 1 (MCO): } y_t = \alpha + \beta\,x_t + u_t`}
            etiqueta="Paso uno: regresión por mínimos cuadrados de y sobre x."
          />
          <Formula
            bloque
            tex={String.raw`\text{Paso 2 (ADF sobre } \hat u_t\text{): } \Delta \hat u_t = \gamma\,\hat u_{t-1} + \sum_{j=1}^{p}\phi_j\,\Delta\hat u_{t-j} + e_t,\quad H_0:\ \gamma = 0`}
            etiqueta="Paso dos: prueba ADF sobre los residuos; la hipótesis nula, gamma igual a cero, es que no hay cointegración."
          />
          <p className="mt-1">
            MCO elige α y β para que el residuo sea lo más pequeño posible, así que el residuo
            «parece» más estable de lo que es. Por eso el p-value sale de las tablas de MacKinnon
            para residuos estimados (más exigentes), nunca de un ADF ordinario. Ejemplo: un
            estadístico de −3,00 daría p ≈ 0,035 con un ADF ordinario («hay cointegración»), pero p
            ≈ 0,110 con Engle–Granger (evidencia insuficiente).
          </p>
        </>
      }
      acciones={sintetico ? <EtiquetaSintetico /> : undefined}
    >
      {eg.length === 0 ? (
        <p className="text-sm text-tinta-suave" data-testid="eg-no-disponible">
          No hay resultados de Engle–Granger: el análisis se detuvo antes (revisa el estado del par
          y sus causas).
        </p>
      ) : (
        <>
          <ListaDatos>
            <Dato
              etiqueta="Nivel α"
              ayuda={AYUDAS.egNivel}
              valor={formatNumber(alfa, { decimales: 4, minDecimales: 0 })}
            />
            <Dato
              etiqueta="Ventana evaluada"
              ayuda={AYUDAS.egVentana}
              valor={split ? formatRangoFechas(split.train_start, split.train_end) : '—'}
            />
            <Dato
              etiqueta="Observaciones"
              ayuda={AYUDAS.observaciones}
              valor={formatEntero(primera?.nobs)}
            />
            <Dato
              etiqueta="Tendencia"
              ayuda={AYUDAS.egTendencia}
              valor={etiquetaTendencia(primera?.trend)}
            />
            <Dato
              etiqueta="Selección de rezagos"
              ayuda={AYUDAS.egRezagos}
              valor={`${(primera?.autolag ?? 'aic').toUpperCase()}, máximo ${formatEntero(primera?.maxlag)}`}
            />
            <Dato
              etiqueta="Dirección elegida"
              ayuda={AYUDAS.egElegida}
              valor={
                <span data-testid="direccion-elegida">
                  {egElegida ? textoDireccion(egElegida) : '—'}
                </span>
              }
              unidad={automatica ? '(automática: menor p-value)' : '(fijada por ti)'}
            />
          </ListaDatos>

          <TablaDatos<EGResult>
            titulo="Engle–Granger en las dos direcciones (solo formación)"
            densa
            filas={eg}
            claveFila={(e) => e.direction}
            resaltarFila={(e) => e.direction === elegida}
            columnas={[
              {
                clave: 'direccion',
                titulo: 'Dirección (dependiente sobre independiente)',
                valor: (e) => (
                  <span>
                    {textoDireccion(e)}
                    {e.direction === elegida && (
                      <span className="ml-1 rounded bg-acento px-1 text-xs font-semibold text-white">
                        elegida
                      </span>
                    )}
                  </span>
                ),
              },
              {
                clave: 'estadistico',
                titulo: 'Estadístico',
                numerica: true,
                ayuda: AYUDAS.egEstadistico,
                valor: (e) => formatEstadistico(e.statistic),
              },
              {
                clave: 'p',
                titulo: 'p-value (MacKinnon)',
                numerica: true,
                ayuda: AYUDAS.egPvalor,
                valor: (e) => formatPValue(e.pvalue),
              },
              ...NIVELES_CRITICOS.map((nivel) => ({
                clave: `vc-${nivel}`,
                titulo: `VC ${etiquetaNivel(nivel)}`,
                numerica: true,
                ayuda: nivel === '1%' ? AYUDAS.egCriticos : undefined,
                valor: (e: EGResult) => formatNumber(valorCritico(e.critical_values, nivel), 3),
              })),
              {
                clave: 'rezagos',
                titulo: 'Rezagos',
                numerica: true,
                ayuda: AYUDAS.egRezagos,
                valor: (e) => `${formatEntero(e.lags)} / ${formatEntero(e.maxlag)}`,
              },
              {
                clave: 'n',
                titulo: 'Obs.',
                numerica: true,
                ayuda: AYUDAS.observaciones,
                valor: (e) => formatEntero(e.nobs),
              },
              {
                clave: 'alfa',
                titulo: 'α (MCO)',
                numerica: true,
                ayuda: AYUDAS.egAlfaBeta,
                valor: (e) => formatValor(e.alpha_ols),
              },
              {
                clave: 'beta',
                titulo: 'β (MCO)',
                numerica: true,
                ayuda: AYUDAS.egAlfaBeta,
                valor: (e) => formatValor(e.beta_ols),
              },
            ]}
          />

          <Grafico
            titulo="Estadístico frente a valores críticos"
            descripcion={`Para cada dirección, el estadístico de Engle–Granger (rombo) y los valores críticos al 1 %, 5 % y 10 % (marcas verticales). Hay rechazo a un nivel cuando el estadístico queda a la izquierda de su valor crítico. ${eg
              .map(
                (e) =>
                  `${textoDireccion(e)}: estadístico ${formatEstadistico(e.statistic)}, valor crítico al 5 % ${formatNumber(valorCritico(e.critical_values, '5%'), 3)}.`,
              )
              .join(' ')}`}
            datos={trazasRegla(eg)}
            ejeFechas={false}
            alto={200}
            tituloX="Estadístico (más a la izquierda, más evidencia)"
            layout={{
              yaxis: { type: 'category', automargin: true, range: [-0.5, eg.length - 0.15] },
              margin: { l: 16, r: 16, t: 36, b: 48 },
            }}
          />

          {decision && (
            <Aviso
              tono="info"
              titulo={
                automatica
                  ? 'Dirección elegida automáticamente (la de menor p-value)'
                  : 'Dirección fijada en los parámetros'
              }
            >
              <p data-testid="mensaje-decision">{decision.message}</p>
            </Aviso>
          )}
          <ListaAvisos avisos={avisos} titulo="Avisos de la prueba" />
          {primera?.method && <p className="text-xs text-tinta-suave">Método: {primera.method}.</p>}
        </>
      )}
    </Seccion>
  );
}
