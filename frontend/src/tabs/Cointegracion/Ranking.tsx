/**
 * Sección «Ranking del universo» (sección 12 y decisión R1): explica cómo será el ranking
 * de la fase 4 (FDR sobre todos los pares, puntaje con pesos visibles, nunca por PnL) sin
 * mostrar datos inventados.
 */
import { Aviso, Formula, Seccion, TablaDatos } from '@/components';
import { formatEntero, formatNumber } from '@/lib/format';

import { COMPONENTES_PUNTAJE } from './textos';

type Componente = (typeof COMPONENTES_PUNTAJE)[number];

export function Ranking() {
  return (
    <Seccion
      id="coint-ranking"
      titulo="Ranking del universo"
      descripcion={
        <p>
          Comparar muchos pares a la vez exige más cuidado que analizar uno: con 30 activos hay{' '}
          {formatEntero(435)} pares y {formatEntero(870)} direcciones, y con un umbral del 5 %
          aparecerían unos {formatEntero(43)} «descubrimientos» por puro azar aunque ningún par
          estuviera cointegrado.
        </p>
      }
    >
      <Aviso tono="info" titulo="Disponible en la fase 4">
        <p data-testid="ranking-fase-4">
          Esta versión analiza un par cada vez. El ranking de un universo de activos llega en la
          fase 4 del proyecto; hasta entonces no se muestra ninguna tabla de pares ordenados (no hay
          datos que ordenar).
        </p>
      </Aviso>
      <div className="grid gap-4 lg:grid-cols-2 *:min-w-0">
        <div className="space-y-2 text-sm">
          <p className="font-semibold">Cómo funcionará</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <strong>Corrección sobre todo el universo:</strong> Benjamini–Hochberg sobre todos los
              pares × 2 direcciones evaluados (m = 2 × número de pares), no solo sobre las dos
              direcciones de un par.
            </li>
            <li>
              <strong>Puntaje compuesto con pesos visibles:</strong> cada componente se lleva a una
              escala de 0 a 1 y se suma con su peso.
            </li>
            <li>
              <strong>Nunca se ordena por PnL retrospectivo:</strong> el resultado de la estrategia
              entra solo a través de la validación; el de la prueba va en una columna aparte y no
              cuenta en el puntaje.
            </li>
            <li>
              <strong>Descartados aparte:</strong> los pares que no son ✅ o cuyo OU no es válido
              van a una tabla de descartados con sus causas, en lugar de ocupar puestos del ranking.
            </li>
            <li>Se calculará en segundo plano, con barra de progreso (hasta 30 activos).</li>
          </ul>
          <Formula
            bloque
            tex={String.raw`\text{puntaje} = \sum_i w_i\, s_i,\qquad s_i \in [0, 1],\qquad \sum_i w_i = 1`}
            etiqueta="El puntaje es la suma de cada peso w i por su puntaje s i, con s entre cero y uno y pesos que suman uno."
          />
        </div>
        <TablaDatos<Componente>
          titulo="Componentes y pesos por defecto (decisión R1)"
          densa
          filas={COMPONENTES_PUNTAJE}
          claveFila={(c) => c.clave}
          columnas={[
            { clave: 'componente', titulo: 'Componente', valor: (c) => c.componente },
            {
              clave: 'peso',
              titulo: 'Peso',
              numerica: true,
              valor: (c) => formatNumber(c.peso, 2),
            },
            { clave: 'puntaje', titulo: 'Puntaje de 0 a 1', valor: (c) => c.puntaje },
          ]}
        />
      </div>
    </Seccion>
  );
}
