/**
 * Diagnóstico de los residuos del AR(1) de formación: ACF hasta 20 rezagos con su banda
 * aproximada y prueba de Ljung–Box (decisión O4). Solo con un OU válido.
 */
import { useMemo } from 'react';
import type { Data, Layout } from 'plotly.js-dist-min';

import type { LjungBoxResult, ResidualDiagnostics } from '@/api';
import {
  Aviso,
  Dato,
  EtiquetaSintetico,
  Formula,
  Grafico,
  ListaDatos,
  Seccion,
  TablaDatos,
} from '@/components';
import { formatEntero, formatNumber, formatPValue } from '@/lib/format';
import { COLORES, etiquetaLinea, lineaHorizontal } from '@/lib/plotly';

import { AYUDAS } from './textos';
import { formatEstadistico, formatValor } from './utilidades';

interface FilaAcf {
  rezago: number;
  acf: number;
  fuera: boolean;
}

export function Residuos({
  residuos,
  sintetico,
}: {
  residuos: ResidualDiagnostics | null | undefined;
  sintetico: boolean;
}) {
  const filas = useMemo<FilaAcf[]>(
    () =>
      (residuos?.acf ?? []).map((v, i) => ({
        rezago: i + 1,
        acf: v,
        fuera: residuos ? Math.abs(v) > residuos.conf_band : false,
      })),
    [residuos],
  );
  const nFuera = filas.filter((f) => f.fuera).length;

  const datos = useMemo<Data[]>(
    () =>
      filas.length > 0
        ? [
            {
              type: 'bar',
              x: filas.map((f) => f.rezago),
              y: filas.map((f) => f.acf),
              name: 'Autocorrelación de los residuos',
              marker: { color: COLORES.spread },
              hovertemplate: 'Rezago %{x}: %{y:,.4f}<extra></extra>',
            },
          ]
        : [],
    [filas],
  );

  const layout = useMemo<Partial<Layout>>(() => {
    if (!residuos) return {};
    const b = residuos.conf_band;
    return {
      showlegend: false,
      shapes: [
        lineaHorizontal(0, { color: COLORES.eje, trazo: 'solid', ancho: 1 }),
        lineaHorizontal(b, { color: COLORES.textoSecundario, trazo: 'dash', ancho: 1 }),
        lineaHorizontal(-b, { color: COLORES.textoSecundario, trazo: 'dash', ancho: 1 }),
      ],
      annotations: [
        etiquetaLinea(b, `+${formatNumber(b, 3)} (banda aproximada)`, COLORES.textoSecundario),
      ],
      xaxis: { dtick: 1 },
    };
  }, [residuos]);

  return (
    <Seccion
      id="ou-residuos"
      titulo="7. ¿Quedó algo sin explicar? Diagnóstico de residuos"
      descripcion={
        <>
          <p>
            <strong>Intuición.</strong> Si el AR(1) captura la dinámica del spread, lo que sobra
            (los residuos ε) debería ser ruido sin memoria: la autocorrelación en cada rezago
            debería quedar dentro de la banda y la prueba de Ljung–Box no debería rechazar. Que no
            rechace no prueba que el modelo sea correcto; solo que no se ve memoria evidente.
          </p>
          <Formula
            bloque
            tex={String.raw`Q(m) = n(n+2)\sum_{k=1}^{m}\frac{\hat\rho_k^{\,2}}{n-k} \;\sim\; \chi^2_{m-1}`}
            etiqueta="El estadístico de Ljung–Box suma las autocorrelaciones al cuadrado ponderadas hasta el rezago m y se compara con una ji cuadrado con m menos 1 grados de libertad (se descuenta el parámetro del AR(1))."
          />
        </>
      }
      acciones={sintetico ? <EtiquetaSintetico /> : undefined}
    >
      {!residuos ? (
        <p className="text-sm text-tinta-suave" data-testid="residuos-no-disponible">
          La API no devolvió el diagnóstico de residuos de este análisis.
        </p>
      ) : (
        <>
          <Aviso
            tono={residuos.autocorrelation_detected ? 'advertencia' : 'info'}
            titulo={
              residuos.autocorrelation_detected
                ? 'Hay autocorrelación en los residuos'
                : 'No se detecta autocorrelación en los residuos'
            }
          >
            <p data-testid="mensaje-residuos">{residuos.message}</p>
          </Aviso>
          <ListaDatos>
            <Dato
              etiqueta="Media de los residuos"
              ayuda={AYUDAS.mediaResiduos}
              valor={formatValor(residuos.residual_mean, 3)}
            />
            <Dato
              etiqueta="Desviación de los residuos"
              ayuda={AYUDAS.desvResiduos}
              valor={formatValor(residuos.residual_std)}
            />
            <Dato
              etiqueta="Banda de la ACF"
              ayuda={AYUDAS.banda}
              valor={`± ${formatNumber(residuos.conf_band, 4)}`}
            />
            <Dato
              etiqueta="Rezagos fuera de la banda"
              ayuda={AYUDAS.acf}
              valor={`${formatEntero(nFuera)} de ${formatEntero(filas.length)}`}
            />
          </ListaDatos>
          <Grafico
            titulo={`Autocorrelación de los residuos (rezagos 1 a ${formatEntero(residuos.nlags)})`}
            descripcion={`Autocorrelación de los residuos del AR(1) en los rezagos 1 a ${formatEntero(residuos.nlags)}, con la banda aproximada ± ${formatNumber(residuos.conf_band, 4)}. ${formatEntero(nFuera)} rezagos quedan fuera de la banda; por azar se espera alrededor de 1 de cada 20.`}
            datos={datos}
            layout={layout}
            ejeFechas={false}
            tituloX="Rezago (días de negociación)"
            tituloY="Autocorrelación"
            alto={280}
            sintetico={sintetico}
            tabla={
              <TablaDatos<FilaAcf>
                titulo="Autocorrelación por rezago"
                filas={filas}
                claveFila={(f) => String(f.rezago)}
                densa
                columnas={[
                  {
                    clave: 'rezago',
                    titulo: 'Rezago',
                    numerica: true,
                    valor: (f) => formatEntero(f.rezago),
                  },
                  {
                    clave: 'acf',
                    titulo: 'ACF',
                    numerica: true,
                    valor: (f) => formatNumber(f.acf, 4),
                  },
                  {
                    clave: 'fuera',
                    titulo: 'Fuera de la banda',
                    valor: (f) => (f.fuera ? 'Sí' : 'No'),
                  },
                ]}
              />
            }
          />
          <TablaDatos<LjungBoxResult>
            titulo="Prueba de Ljung–Box sobre los residuos"
            filas={residuos.ljung_box}
            claveFila={(l) => String(l.lag)}
            columnas={[
              {
                clave: 'lag',
                titulo: 'Rezagos m',
                numerica: true,
                ayuda: AYUDAS.ljungBox,
                valor: (l) => formatEntero(l.lag),
              },
              {
                clave: 'q',
                titulo: 'Estadístico Q',
                numerica: true,
                valor: (l) => formatEstadistico(l.statistic),
              },
              {
                clave: 'p',
                titulo: 'p-value',
                numerica: true,
                valor: (l) => formatPValue(l.pvalue),
              },
              {
                clave: 'lectura',
                titulo: 'Lectura al 5 %',
                valor: (l) =>
                  l.pvalue < 0.05 ? 'Autocorrelación detectada' : 'Sin autocorrelación evidente',
              },
            ]}
          />
          <p className="text-xs text-tinta-suave">
            La banda ±1,96/√n es aproximada y se aplica rezago a rezago: con 20 rezagos es normal
            que alguno la cruce por azar. La prueba de Ljung–Box los evalúa en conjunto.
          </p>
        </>
      )}
    </Seccion>
  );
}
