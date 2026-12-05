/**
 * Pronóstico condicional del OU a h = 1, 5 y 20 días de negociación desde el último dato de
 * la formación, con su intervalo predictivo (decisión O3). Solo con un OU válido.
 */
import { useMemo } from 'react';
import type { Data, Layout } from 'plotly.js-dist-min';

import type { BandsOut, OUForecast, OUValidOut, SampleSplit, SeriesOut } from '@/api';
import { Aviso, EtiquetaSintetico, Formula, Grafico, Seccion, TablaDatos } from '@/components';
import {
  esNumero,
  formatDias,
  formatFecha,
  formatNumber,
  formatPorcentaje,
  pluralizarUnidad,
} from '@/lib/format';
import { COLORES, etiquetaLinea, franjaHorizontal, lineaHorizontal } from '@/lib/plotly';

import { AYUDAS } from './textos';
import { formatValor, valorEnFecha } from './utilidades';

export function Pronostico({
  ou,
  pronosticos,
  bandas,
  spread,
  split,
  sintetico,
}: {
  ou: OUValidOut;
  pronosticos: readonly OUForecast[];
  bandas: BandsOut | null | undefined;
  spread: SeriesOut | null | undefined;
  split: SampleSplit | null | undefined;
  sintetico: boolean;
}) {
  const origen = split?.train_end ?? null;
  const xOrigen = valorEnFecha(spread, origen);
  const nivel = pronosticos[0]?.level ?? 0.95;
  const unidadTiempo = ou.units.time_unit || ou.time_unit;
  const unidadPlural = pluralizarUnidad(unidadTiempo, 2);
  const ejemplo = pronosticos.find((p) => p.horizon === 5) ?? pronosticos[0];

  const datos = useMemo<Data[]>(() => {
    if (pronosticos.length === 0) return [];
    const xs: number[] = [];
    const ys: number[] = [];
    const arriba: number[] = [];
    const abajo: number[] = [];
    if (esNumero(xOrigen)) {
      xs.push(0);
      ys.push(xOrigen);
      arriba.push(0);
      abajo.push(0);
    }
    for (const p of pronosticos) {
      xs.push(p.horizon);
      ys.push(p.mean);
      arriba.push(p.upper - p.mean);
      abajo.push(p.mean - p.lower);
    }
    return [
      {
        type: 'scatter',
        mode: 'lines+markers',
        x: xs,
        y: ys,
        name: `Media condicional e intervalo al ${formatPorcentaje(nivel, 0)}`,
        line: { color: COLORES.spread, width: 2 },
        marker: { color: COLORES.spread, size: 8 },
        error_y: {
          type: 'data',
          symmetric: false,
          array: arriba,
          arrayminus: abajo,
          color: COLORES.spread,
          thickness: 1.5,
          width: 6,
        },
        hovertemplate: 'h = %{x}: media %{y:,.5~f}<extra></extra>',
      },
    ];
  }, [pronosticos, xOrigen, nivel]);

  const layout = useMemo<Partial<Layout>>(() => {
    if (!bandas) return { showlegend: false };
    return {
      showlegend: false,
      shapes: [
        franjaHorizontal(bandas.lower2, bandas.upper2, COLORES.banda2),
        lineaHorizontal(bandas.mu, { color: COLORES.referencia, trazo: 'dash' }),
      ],
      annotations: [
        etiquetaLinea(bandas.mu, 'μ'),
        etiquetaLinea(bandas.upper2, 'μ + 2·σ_eq (banda estacionaria)', COLORES.textoSecundario),
      ],
      xaxis: { tickmode: 'array', tickvals: [0, 1, 5, 10, 15, 20], rangemode: 'tozero' },
    };
  }, [bandas]);

  return (
    <Seccion
      id="ou-pronostico"
      titulo="6. Pronóstico condicional a 1, 5 y 20 días"
      descripcion={
        <>
          <p>
            <strong>Intuición.</strong> Partiendo del último valor de la formación, el OU espera que
            la desviación respecto de μ se vaya cerrando y que la incertidumbre crezca con el
            horizonte hasta estabilizarse en la de las bandas estacionarias. A un día el intervalo
            es estrecho; a 20 días ya se parece a μ ± 1,96·σ_eq.
          </p>
          <Formula
            bloque
            tex={String.raw`\mathbb{E}[X_{t+h}\mid X_t] = \mu + (X_t - \mu)\,e^{-\lambda h},\qquad \operatorname{DE}[X_{t+h}\mid X_t] = \sigma_{eq}\sqrt{1 - e^{-2\lambda h}}`}
            etiqueta="La media esperada a h días es mu más la desviación actual por e elevado a menos lambda h; la desviación estándar condicional es sigma de equilibrio por la raíz de uno menos e elevado a menos dos lambda h."
          />
        </>
      }
      acciones={sintetico ? <EtiquetaSintetico /> : undefined}
    >
      {pronosticos.length === 0 ? (
        <p className="text-sm text-tinta-suave" data-testid="pronostico-no-disponible">
          La API no devolvió pronósticos para este análisis.
        </p>
      ) : (
        <>
          <p className="text-sm" data-testid="origen-pronostico">
            <span className="font-medium">Punto de partida: </span>
            spread el {formatFecha(origen)} (último dato de la formación) = {formatValor(xOrigen)}.
            Los horizontes se cuentan en {unidadPlural} desde esa fecha.
          </p>
          <TablaDatos<OUForecast>
            titulo={`Pronóstico condicional e intervalo predictivo al ${formatPorcentaje(nivel, 0)}`}
            filas={pronosticos}
            claveFila={(p) => String(p.horizon)}
            columnas={[
              {
                clave: 'h',
                titulo: 'Horizonte h',
                ayuda: AYUDAS.horizonte,
                valor: (p) => formatDias(p.horizon, { unidad: unidadTiempo, decimales: 0 }),
              },
              {
                clave: 'media',
                titulo: 'Media condicional',
                numerica: true,
                ayuda: AYUDAS.media,
                valor: (p) => formatNumber(p.mean, 5),
              },
              {
                clave: 'de',
                titulo: 'Desviación condicional',
                numerica: true,
                ayuda: AYUDAS.desviacion,
                valor: (p) => formatNumber(p.std, 5),
              },
              {
                clave: 'intervalo',
                titulo: 'Intervalo predictivo',
                numerica: true,
                ayuda: AYUDAS.intervalo,
                valor: (p) => `[${formatNumber(p.lower, 5)}; ${formatNumber(p.upper, 5)}]`,
              },
              {
                clave: 'nivel',
                titulo: 'Nivel',
                numerica: true,
                valor: (p) => formatPorcentaje(p.level, 0),
              },
            ]}
          />
          {ejemplo && esNumero(xOrigen) && (
            <p className="text-sm">
              <strong>Ejemplo (h = {formatNumber(ejemplo.horizon, 0)}).</strong>{' '}
              {formatValor(ou.mu)} + ({formatValor(xOrigen)} − {formatValor(ou.mu)}) · e
              <sup>
                −{formatValor(ou.lam)}·{formatNumber(ejemplo.horizon, 0)}
              </sup>{' '}
              = {formatValor(ejemplo.mean)}; con una desviación condicional de{' '}
              {formatValor(ejemplo.std)}, el intervalo al {formatPorcentaje(nivel, 0)} va de{' '}
              {formatValor(ejemplo.lower)} a {formatValor(ejemplo.upper)}.
            </p>
          )}
          <Grafico
            titulo="Media condicional e intervalo predictivo por horizonte"
            descripcion={`Media condicional del spread a ${pronosticos.map((p) => formatNumber(p.horizon, 0)).join(', ')} ${unidadPlural} desde el ${formatFecha(origen)}, con barras del intervalo al ${formatPorcentaje(nivel, 0)}, sobre la banda estacionaria μ ± 2·σ_eq. El intervalo se ensancha con h y se acerca a la banda.`}
            datos={datos}
            layout={layout}
            ejeFechas={false}
            tituloX={`Horizonte h (${unidadPlural})`}
            tituloY="Spread"
            alto={300}
            sintetico={sintetico}
          />
          <Aviso tono="advertencia" titulo="Sin incertidumbre de los parámetros">
            Los intervalos tratan λ, μ y σ como si fueran exactos. La incertidumbre de su estimación
            no está incluida en esta versión, así que los intervalos reales serían más anchos.
          </Aviso>
        </>
      )}
    </Seccion>
  );
}
