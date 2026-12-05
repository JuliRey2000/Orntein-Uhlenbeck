import { useMemo } from 'react';

import type { SimulationOut } from '@/api';
import {
  Dato,
  EtiquetaSintetico,
  Grafico,
  ListaAvisos,
  ListaDatos,
  TablaDatos,
  Tarjeta,
} from '@/components';
import { formatDias, formatEntero, formatNumber, formatPorcentaje } from '@/lib/format';

import {
  capasHistograma,
  capasTrayectorias,
  capasVidaMedia,
  trazasHistograma,
  trazasTrayectorias,
  trazasVidaMedia,
} from './graficos';
import { barrasHistograma, cruzaron, fraccionRestante, indicesMuestra } from './modelo';
import { AYUDAS_RESULTADOS } from './textos';

const num = (x: number | null | undefined) => formatNumber(x, { decimales: 4, minDecimales: 0 });

/** Resultados de una simulación OU: datos clave, tres gráficos con su tabla y notas. */
export function ResultadosSimulacion({ sim }: { sim: SimulationOut }) {
  const unidad = sim.time_unit || 'día de negociación';
  const dias = (x: number | null | undefined) => formatDias(x, { unidad });

  const trayectorias = useMemo(() => trazasTrayectorias(sim), [sim]);
  const capasTray = useMemo(() => capasTrayectorias(sim), [sim]);
  const histograma = useMemo(() => trazasHistograma(sim), [sim]);
  const capasHist = useMemo(() => capasHistograma(sim), [sim]);
  const vidaMedia = useMemo(() => trazasVidaMedia(sim), [sim]);
  const capasVida = useMemo(() => capasVidaMedia(sim), [sim]);

  const filasMedia = useMemo(
    () => indicesMuestra(sim.time_grid.length, 21),
    [sim.time_grid.length],
  );
  const fraccion = useMemo(() => fraccionRestante(sim), [sim]);
  const barras = useMemo(() => barrasHistograma(sim.crossing_hist), [sim.crossing_hist]);
  const nCruzaron = cruzaron(sim);

  return (
    <div className="space-y-4" data-testid="resultados-simulacion">
      <Tarjeta
        titulo={
          <span className="flex flex-wrap items-center gap-2">
            Resultado de la simulación <EtiquetaSintetico tamano="sm" />
          </span>
        }
      >
        <ListaDatos>
          <Dato etiqueta="σ_eq" valor={num(sim.sigma_eq)} ayuda={AYUDAS_RESULTADOS.sigmaEq} />
          <Dato
            etiqueta="Vida media teórica"
            valor={dias(sim.half_life_theoretical)}
            ayuda={AYUDAS_RESULTADOS.vidaTeorica}
          />
          <Dato
            etiqueta="Vida media empírica"
            valor={
              sim.half_life_empirical != null
                ? dias(sim.half_life_empirical)
                : 'No se alcanzó en el horizonte'
            }
            ayuda={AYUDAS_RESULTADOS.vidaEmpirica}
          />
          <Dato
            etiqueta="Mediana del tiempo hasta cruzar μ"
            valor={
              sim.crossing_time_median != null
                ? dias(sim.crossing_time_median)
                : 'La mitad o más no cruzó'
            }
            ayuda={AYUDAS_RESULTADOS.medianaCruce}
          />
          <Dato
            etiqueta="Trayectorias que cruzaron μ"
            valor={`${formatEntero(nCruzaron)} de ${formatEntero(sim.n_paths)}`}
            unidad={`(${formatPorcentaje(sim.n_paths > 0 ? nCruzaron / sim.n_paths : null)})`}
            ayuda={AYUDAS_RESULTADOS.cruzaron}
          />
          <Dato
            etiqueta="Parámetros"
            valor={`λ = ${num(sim.lam)} · μ = ${num(sim.mu)} · σ = ${num(sim.sigma)} · X₀ = ${num(sim.x0)}`}
            className="col-span-2"
            ayuda={AYUDAS_RESULTADOS.parametros}
          />
          <Dato
            etiqueta="Semilla y horizonte"
            valor={`${formatEntero(sim.seed)} · ${dias(sim.horizon)}`}
            ayuda={AYUDAS_RESULTADOS.semilla}
          />
        </ListaDatos>
      </Tarjeta>

      <Grafico
        titulo="Trayectorias simuladas, media y bandas"
        descripcion={`Trayectorias SINTÉTICAS de un OU con λ = ${num(sim.lam)}, μ = ${num(sim.mu)} y σ = ${num(sim.sigma)}, desde X₀ = ${num(sim.x0)}, durante ${dias(sim.horizon)}. La media de las ${formatEntero(sim.n_paths)} trayectorias sigue a la media teórica, que se acerca a μ de forma exponencial; las bandas condicionales (± 2 desviaciones) se abren hasta la banda estacionaria μ ± 2·σ_eq.`}
        sintetico
        ejeFechas={false}
        datos={trayectorias}
        layout={capasTray}
        alto={420}
        tituloX="Días de negociación desde X₀"
        tituloY="Valor del proceso"
        tabla={
          <TablaDatos
            titulo="Media y bandas en algunos instantes"
            densa
            filas={filasMedia}
            claveFila={(i) => String(i)}
            columnas={[
              {
                clave: 't',
                titulo: 'Día',
                numerica: true,
                valor: (i) => formatEntero(sim.time_grid[i]),
              },
              {
                clave: 'emp',
                titulo: 'Media empírica',
                numerica: true,
                valor: (i) => num(sim.mean_empirical[i]),
              },
              {
                clave: 'teo',
                titulo: 'Media teórica',
                numerica: true,
                valor: (i) => num(sim.mean_theoretical[i]),
              },
              {
                clave: 'inf',
                titulo: 'Banda inferior',
                numerica: true,
                valor: (i) => num(sim.band_lower_theoretical[i]),
              },
              {
                clave: 'sup',
                titulo: 'Banda superior',
                numerica: true,
                valor: (i) => num(sim.band_upper_theoretical[i]),
              },
            ]}
          />
        }
      />
      <p className="text-xs text-tinta-suave">{sim.paths_note}</p>

      <div className="grid gap-4 xl:grid-cols-2">
        <Grafico
          titulo="Vida media: teórica frente a empírica"
          descripcion={`Porcentaje de la desviación inicial (X₀ − μ) que queda en cada día: la curva teórica es e^(−λt) y la empírica sale de la media de las trayectorias. Cruzan el 50 % en la vida media: teórica ${dias(sim.half_life_theoretical)}, empírica ${sim.half_life_empirical != null ? dias(sim.half_life_empirical) : 'no alcanzada en el horizonte'}.`}
          sintetico
          ejeFechas={false}
          datos={vidaMedia}
          layout={capasVida}
          alto={340}
          tituloX="Días de negociación desde X₀"
          tituloY="Desviación restante"
          tabla={
            <TablaDatos
              titulo="Desviación inicial restante"
              densa
              filas={indicesMuestra(fraccion.t.length, 21)}
              claveFila={(i) => String(i)}
              columnas={[
                {
                  clave: 't',
                  titulo: 'Día',
                  numerica: true,
                  valor: (i) => formatEntero(fraccion.t[i]),
                },
                {
                  clave: 'teo',
                  titulo: 'Teórica',
                  numerica: true,
                  valor: (i) => formatPorcentaje(fraccion.teorica[i]),
                },
                {
                  clave: 'emp',
                  titulo: 'Empírica',
                  numerica: true,
                  valor: (i) => formatPorcentaje(fraccion.empirica[i]),
                },
              ]}
            />
          }
        />
        <Grafico
          titulo="Tiempo hasta cruzar μ por primera vez"
          descripcion={`Histograma del primer día en que cada trayectoria cruzó μ. Cruzaron ${formatEntero(nCruzaron)} de ${formatEntero(sim.n_paths)}; mediana ${sim.crossing_time_median != null ? dias(sim.crossing_time_median) : 'no definida'} frente a una vida media teórica de ${dias(sim.half_life_theoretical)}.`}
          sintetico
          ejeFechas={false}
          datos={histograma}
          layout={capasHist}
          alto={340}
          tituloX="Días hasta el primer cruce"
          tituloY="Trayectorias"
          vacio="Ninguna trayectoria cruzó μ dentro del horizonte."
          tabla={
            <TablaDatos
              titulo="Trayectorias por intervalo de días hasta el cruce"
              densa
              filas={barras}
              claveFila={(b) => `${b.desde}`}
              maxFilas={15}
              columnas={[
                {
                  clave: 'desde',
                  titulo: 'Desde (día)',
                  numerica: true,
                  valor: (b) => formatNumber(b.desde, 1),
                },
                {
                  clave: 'hasta',
                  titulo: 'Hasta (día)',
                  numerica: true,
                  valor: (b) => formatNumber(b.hasta, 1),
                },
                {
                  clave: 'n',
                  titulo: 'Trayectorias',
                  numerica: true,
                  valor: (b) => formatEntero(b.cuenta),
                },
              ]}
            />
          }
        />
      </div>

      <ListaAvisos avisos={sim.notes} tono="info" titulo="Cómo leer esta simulación" />
    </div>
  );
}
