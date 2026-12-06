/**
 * z-score con μ y σ_eq FIJOS de la formación (decisión O2). Solo con un OU válido: sin μ ni
 * σ_eq no hay z (sección 17). Los umbrales de la estrategia se eligen en «5. Estrategia».
 */
import { useMemo } from 'react';
import type { Annotation, Layout, Shape } from 'plotly.js-dist-min';

import type { BandsOut, PairAnalysisOut } from '@/api';
import {
  Dato,
  EtiquetaSintetico,
  Formula,
  Grafico,
  ListaDatos,
  Seccion,
  TablaDatos,
} from '@/components';
import { formatFecha, formatZ } from '@/lib/format';
import { COLORES, etiquetaLinea, lineaHorizontal, trazaLinea } from '@/lib/plotly';

import { AYUDAS } from './textos';
import {
  finGraficos,
  formatValor,
  recortarSerie,
  segmentoDeFecha,
  segmentosMuestra,
} from './utilidades';

interface FilaZ {
  fecha: string;
  z: number | null;
}

export function ZScore({
  analisis,
  bandas,
  sintetico,
}: {
  analisis: PairAnalysisOut;
  bandas: BandsOut;
  sintetico: boolean;
}) {
  const fin = finGraficos(analisis);
  const serie = useMemo(() => recortarSerie(analisis.zscore, fin), [analisis.zscore, fin]);
  const ultimaFecha = serie.fechas.at(-1) ?? null;
  const ultimoZ = serie.valores.at(-1) ?? null;

  const layout = useMemo<Partial<Layout>>(() => {
    const seg = segmentosMuestra(analisis.split);
    const shapes: Partial<Shape>[] = [
      ...seg.shapes,
      lineaHorizontal(0, { color: COLORES.referencia, trazo: 'dash' }),
      lineaHorizontal(1, { color: COLORES.textoSecundario, trazo: 'dot', ancho: 1 }),
      lineaHorizontal(-1, { color: COLORES.textoSecundario, trazo: 'dot', ancho: 1 }),
      lineaHorizontal(2, { color: COLORES.textoSecundario, trazo: 'dash', ancho: 1 }),
      lineaHorizontal(-2, { color: COLORES.textoSecundario, trazo: 'dash', ancho: 1 }),
    ];
    const annotations: Partial<Annotation>[] = [
      ...seg.annotations,
      etiquetaLinea(0, 'z = 0 (en μ)'),
      etiquetaLinea(2, 'z = +2', COLORES.textoSecundario),
      etiquetaLinea(-2, 'z = −2', COLORES.textoSecundario),
    ];
    return { shapes, annotations, xaxis: seg.xaxis, showlegend: false };
  }, [analisis.split]);

  const datos = useMemo(
    () =>
      serie.fechas.length > 0
        ? [
            trazaLinea({
              x: serie.fechas,
              y: serie.valores,
              nombre: 'z-score',
              color: COLORES.spread,
              formatoY: '+,.2f',
            }),
          ]
        : [],
    [serie],
  );

  const filas = useMemo<FilaZ[]>(
    () => serie.fechas.map((fecha, i) => ({ fecha, z: serie.valores[i] ?? null })),
    [serie],
  );

  return (
    <Seccion
      id="ou-zscore"
      titulo="5. z-score con μ y σ_eq fijos de la formación"
      descripcion={
        <>
          <p>
            <strong>Intuición.</strong> El z-score mide la distancia del spread a μ en «unidades de
            desviación estacionaria»: z = +2 significa que el spread está dos σ_eq por encima de la
            referencia. μ y σ_eq se estiman <strong>una sola vez en la formación</strong> y se
            aplican sin cambios a la validación (y a la prueba dentro de un estudio), así que no
            usan información futura.
          </p>
          <Formula
            bloque
            tex={String.raw`z_t = \frac{X_t - \mu}{\sigma_{eq}}`}
            etiqueta="z en t es el spread en t menos mu, dividido por sigma de equilibrio."
          />
        </>
      }
      acciones={sintetico ? <EtiquetaSintetico /> : undefined}
    >
      <ListaDatos>
        <Dato etiqueta="μ (fijo)" ayuda={AYUDAS.mu} valor={formatValor(bandas.mu)} />
        <Dato etiqueta="σ_eq (fijo)" ayuda={AYUDAS.sigmaEq} valor={formatValor(bandas.sigma_eq)} />
        <Dato
          etiqueta={ultimaFecha ? `z el ${formatFecha(ultimaFecha)}` : 'Último z'}
          ayuda={AYUDAS.z}
          valor={<span data-testid="ultimo-z">{formatZ(ultimoZ)}</span>}
        />
      </ListaDatos>
      <p className="text-sm">
        <strong>Ejemplo.</strong> Si el spread vale μ + 2·σ_eq = {formatValor(bandas.upper2)},
        entonces z = ({formatValor(bandas.upper2)} − {formatValor(bandas.mu)}) /{' '}
        {formatValor(bandas.sigma_eq)} = {formatZ(2)}. En el gráfico, las líneas z = ±1 y z = ±2
        equivalen a las bandas del spread.
      </p>
      {serie.fechas.length === 0 ? (
        <p className="text-sm text-tinta-suave" data-testid="zscore-no-disponible">
          La API no devolvió el z-score de este análisis.
        </p>
      ) : (
        <Grafico
          titulo="z-score (μ y σ_eq fijos de la formación)"
          descripcion={`z-score diario de formación y validación con las referencias z = 0, ±1 y ±2. El último valor dibujado (${formatFecha(ultimaFecha)}) es ${formatZ(ultimoZ)}. El periodo de prueba está reservado y no se dibuja.`}
          datos={datos}
          layout={layout}
          tituloY="z (desviaciones estacionarias)"
          alto={320}
          sintetico={sintetico}
          tabla={
            <TablaDatos<FilaZ>
              titulo="z-score por fecha (formación y validación)"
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
                { clave: 'z', titulo: 'z', numerica: true, valor: (f) => formatZ(f.z) },
              ]}
            />
          }
        />
      )}
      <p className="text-xs text-tinta-suave" data-testid="zscore-nota-umbrales">
        Los umbrales de entrada, salida y stop en z se fijan en «5. Estrategia». Allí, la sección
        «Ajuste de umbrales (validación)» compara varias combinaciones solo en la validación (nunca
        en la prueba), no cambia la estrategia por sí sola y deja registrada la procedencia de los
        umbrales que elijas. Esta z usa el β fijo de la formación y μ y σ_eq fijos: con β
        recalibrado (opción de «5. Estrategia»), el backtest calcula una z por tramos, con μ_k y
        σ_eq,k de cada tramo, que no se dibuja aquí. Una z «móvil», con media y desviación de una
        ventana que se desplaza, cambiaría de escala con el tiempo y la API del análisis no la
        calcula, así que tampoco se muestra.
      </p>
    </Seccion>
  );
}
