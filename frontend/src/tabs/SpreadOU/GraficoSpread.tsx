/**
 * Spread de formación y validación (nunca la prueba, F5). Con un OU válido se dibujan μ
 * (referencia estadística del modelo) y las bandas estacionarias μ ± 1·σ_eq y μ ± 2·σ_eq;
 * con un OU no válido, solo el spread y un aviso (sección 17).
 */
import { useMemo } from 'react';
import type { Annotation, Layout, Shape } from 'plotly.js-dist-min';

import { esOUValido, type PairAnalysisOut } from '@/api';
import { Aviso, EtiquetaSintetico, Grafico, Seccion, TablaDatos } from '@/components';
import { formatFecha, formatNumber } from '@/lib/format';
import {
  COLORES,
  etiquetaLinea,
  franjaHorizontal,
  lineaHorizontal,
  trazaLinea,
} from '@/lib/plotly';

import { TITULO_NO_ESTACIONARIO } from './textos';
import {
  finGraficos,
  formatValor,
  recortarSerie,
  segmentoDeFecha,
  segmentosMuestra,
} from './utilidades';

interface FilaSpread {
  fecha: string;
  valor: number | null;
}

export function GraficoSpread({
  analisis,
  sintetico,
}: {
  analisis: PairAnalysisOut;
  sintetico: boolean;
}) {
  const ou = analisis.ou;
  const valido = esOUValido(ou);
  const bandas = valido ? (analisis.bands ?? null) : null;
  const fin = finGraficos(analisis);
  const serie = useMemo(() => recortarSerie(analisis.spread, fin), [analisis.spread, fin]);
  const unidades = analisis.spread_units ?? analisis.hedge?.units ?? '';

  const layout = useMemo<Partial<Layout>>(() => {
    const seg = segmentosMuestra(analisis.split);
    const shapes: Partial<Shape>[] = [...seg.shapes];
    const annotations: Partial<Annotation>[] = [...seg.annotations];
    if (bandas) {
      shapes.push(
        franjaHorizontal(bandas.lower2, bandas.upper2, COLORES.banda2),
        franjaHorizontal(bandas.lower1, bandas.upper1, COLORES.banda1),
        lineaHorizontal(bandas.mu, { color: COLORES.referencia, trazo: 'dash' }),
      );
      annotations.push(
        etiquetaLinea(bandas.mu, 'μ (referencia estadística del modelo)'),
        etiquetaLinea(bandas.upper1, 'μ + 1·σ_eq', COLORES.textoSecundario),
        etiquetaLinea(bandas.lower1, 'μ − 1·σ_eq', COLORES.textoSecundario),
        etiquetaLinea(bandas.upper2, 'μ + 2·σ_eq', COLORES.textoSecundario),
        etiquetaLinea(bandas.lower2, 'μ − 2·σ_eq', COLORES.textoSecundario),
      );
    }
    return { shapes, annotations, xaxis: seg.xaxis, showlegend: false };
  }, [analisis.split, bandas]);

  const datos = useMemo(
    () =>
      serie.fechas.length > 0
        ? [
            trazaLinea({
              x: serie.fechas,
              y: serie.valores,
              nombre: 'Spread',
              color: COLORES.spread,
              formatoY: ',.5~f',
            }),
          ]
        : [],
    [serie],
  );

  const filas = useMemo<FilaSpread[]>(
    () => serie.fechas.map((fecha, i) => ({ fecha, valor: serie.valores[i] ?? null })),
    [serie],
  );

  const descripcion = bandas
    ? `Spread diario de formación y validación (${formatFecha(serie.fechas[0])} a ${formatFecha(serie.fechas.at(-1))}) con μ = ${formatValor(bandas.mu)} y las bandas estacionarias μ ± 1·σ_eq (${formatValor(bandas.lower1)} a ${formatValor(bandas.upper1)}) y μ ± 2·σ_eq (${formatValor(bandas.lower2)} a ${formatValor(bandas.upper2)}), estimadas solo en la formación. El periodo de prueba está reservado y no se dibuja.`
    : `Spread diario de formación y validación (${formatFecha(serie.fechas[0])} a ${formatFecha(serie.fechas.at(-1))}) sin μ ni bandas, porque el OU no es válido. El periodo de prueba está reservado y no se dibuja.`;

  return (
    <Seccion
      id="ou-spread"
      titulo={bandas ? '3. El spread con μ y sus bandas estacionarias' : '3. El spread'}
      descripcion={
        <p>
          El spread usa α y β fijos de la formación en todas las fechas. La zona gris es la
          formación (donde se estimó todo), la azul la validación (datos que el modelo no vio) y la
          naranja, sin datos, la prueba reservada.
          {bandas ? (
            <>
              {' '}
              Las bandas μ ± k·σ_eq describen dónde se mueve el spread <em>a largo plazo</em> si el
              OU fuera correcto; no son un pronóstico.
            </>
          ) : (
            ' Sin un OU válido no hay μ ni bandas: solo se puede mirar la trayectoria del spread.'
          )}
        </p>
      }
      acciones={sintetico ? <EtiquetaSintetico /> : undefined}
    >
      {!valido && ou && serie.fechas.length > 0 && (
        <Aviso
          tono="advertencia"
          titulo={
            ou.status === 'datos_insuficientes'
              ? 'No hay un OU ajustado para este spread'
              : TITULO_NO_ESTACIONARIO
          }
        >
          <p data-testid="spread-sin-bandas">
            Se dibuja solo el spread: sin un OU válido no hay μ, σ_eq ni bandas que mostrar.
          </p>
        </Aviso>
      )}
      {serie.fechas.length === 0 ? (
        <p className="text-sm text-tinta-suave" data-testid="spread-no-disponible">
          No hay spread: el análisis se detuvo antes de construirlo.
        </p>
      ) : (
        <Grafico
          titulo={bandas ? 'Spread, μ y bandas μ ± 1·σ_eq y μ ± 2·σ_eq' : 'Spread'}
          descripcion={descripcion}
          datos={datos}
          layout={layout}
          tituloY={unidades ? `Spread (${unidades.split(' (')[0]})` : 'Spread'}
          alto={380}
          sintetico={sintetico}
          tabla={
            <TablaDatos<FilaSpread>
              titulo="Spread por fecha (formación y validación)"
              filas={filas}
              claveFila={(f) => f.fecha}
              maxFilas={30}
              densa
              columnas={[
                { clave: 'fecha', titulo: 'Fecha', valor: (f) => formatFecha(f.fecha) },
                {
                  clave: 'segmento',
                  titulo: 'Segmento',
                  valor: (f) => segmentoDeFecha(analisis.split, f.fecha),
                },
                {
                  clave: 'spread',
                  titulo: 'Spread',
                  numerica: true,
                  valor: (f) => formatNumber(f.valor, 5),
                },
              ]}
            />
          }
        />
      )}
      {analisis.chart_note && (
        <p className="text-xs text-tinta-suave" data-testid="nota-grafico">
          {analisis.chart_note}
        </p>
      )}
    </Seccion>
  );
}
