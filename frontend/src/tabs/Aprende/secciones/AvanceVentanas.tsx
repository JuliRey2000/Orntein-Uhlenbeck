import { TablaDatos } from '@/components';
import { formatEntero, formatMoneda, formatNumber, formatPorcentaje } from '@/lib/format';

import { Cuidado, Ecuaciones, Ejemplo, Intuicion, Tema } from '../Bloques';
import {
  ESTIMACION_AVANCE as E,
  EVALUACION_AVANCE as V,
  metricasAgregado,
  N_EJEMPLO_AVANCE,
  PNL_EJEMPLO_AGREGADO,
  POTENCIA_VENTANAS_AVANCE,
  ventanasAvance,
} from '../ejemplos';
import { SeccionAprende } from '../SeccionAprende';

const CAPITAL = 10_000;

/**
 * Nota de potencia del avance con la formación de 900 observaciones (1.500 con 60/20/20): el
 * mismo texto que `POWER_NOTE` de la API y que `textoPotenciaAvance(900)` de la pestaña 6 (lo
 * comprueba Aprende.test.tsx).
 */
export const TEXTO_POTENCIA_AVANCE =
  `Cada ventana estima con ${formatEntero(E)} observaciones, frente a ${formatEntero(900)} de la ` +
  'formación completa: la prueba de Engle–Granger (y la regla de validez del OU, 0 < b < 1 y la ' +
  'ADF rechaza, que usa esa misma prueba) tiene menos potencia. Más ventanas de un par ' +
  'cointegrado de verdad saldrán «sin operar», y esto no prueba que la relación se haya roto.';

/** Intervalo de posiciones [a, b) con separador de miles. */
const intervalo = ([a, b]: readonly [number, number]) => `[${formatEntero(a)}, ${formatEntero(b)})`;

/**
 * «9. Aprende»: avance por ventanas (walk-forward). Vocabulario fijo: «ventana de estimación» y
 * «tramo de evaluación»; la palabra «prueba» se reserva para el periodo final de un estudio.
 */
export function AvanceVentanas() {
  const filas = N_EJEMPLO_AVANCE.map((n) => ({ n, v: ventanasAvance(n) }));
  const ejemplo = ventanasAvance(1200)!;
  const primera = ejemplo.ventanas[0]!;
  const ultima = ejemplo.ventanas[ejemplo.ventanas.length - 1]!;
  const ag = metricasAgregado(CAPITAL, PNL_EJEMPLO_AGREGADO);

  return (
    <SeccionAprende
      id="aprende-avance"
      descripcion="Una sola división formación/validación da un solo resultado de validación. El avance por ventanas (walk-forward) repite la estimación hacia delante y evalúa cada vez fuera de la muestra de estimación."
    >
      <Tema titulo="Ventana de estimación, tramo de evaluación y paso">
        <Intuicion>
          <p>
            El avance por ventanas (en inglés, walk-forward) estima con una{' '}
            <strong>ventana de estimación</strong> de {formatEntero(E)} observaciones, opera el{' '}
            <strong>tramo de evaluación</strong> de {formatEntero(V)} observaciones que la sigue,
            avanza {formatEntero(V)} y vuelve a estimar. Cada tramo de evaluación queda fuera de la
            muestra de su ventana de estimación y usa los α, β, μ y σ_eq ya estimados, sin volver a
            estimar nada.
          </p>
          <p>
            Cada ventana decide de nuevo con sus {formatEntero(E)} observaciones (Engle–Granger con
            m = 2 y la dirección elegida otra vez, α, β, el OU con su regla de validez y la
            estabilidad). Cada tramo empieza sin posición y con el capital inicial; una posición
            abierta al final del tramo se cierra («fin de ventana»: no se deciden entradas en las 3
            últimas observaciones y la salida se decide en la penúltima y se ejecuta en la última).
          </p>
        </Intuicion>
        <Ecuaciones
          formulas={[
            {
              tex: 'E = 504,\\quad V = 126,\\quad \\text{paso} = V;\\qquad n_{\\text{ventanas}} = \\left\\lfloor \\frac{n - E}{V} \\right\\rfloor,\\qquad r = (n - E) \\bmod V',
              etiqueta:
                'E igual a 504, V igual a 126 y el paso igual a V; número de ventanas: parte entera de n menos E entre V; r: resto de n menos E entre V',
            },
            {
              tex: '\\text{estimación}_k = [\\,r + (k-1)V,\\ r + (k-1)V + E\\,),\\qquad \\text{evaluación}_k = [\\,r + (k-1)V + E,\\ r + kV + E\\,)',
            },
            { tex: 'n \\ge E + V = 630' },
          ]}
        >
          <p>
            n son las observaciones de formación + validación (todos los datos si la fracción de
            prueba es 0). Las ventanas están ancladas al final: el último tramo de evaluación
            termina en la última observación del rango, y las r observaciones más antiguas no se
            usan (se informa). E y V son fijos en esta versión.
          </p>
        </Ecuaciones>
        <Ejemplo titulo="cuántas ventanas caben">
          <TablaDatos
            titulo="Ventanas según las observaciones del rango"
            densa
            filas={filas}
            claveFila={(f) => String(f.n)}
            columnas={[
              { clave: 'n', titulo: 'n (rango)', numerica: true, valor: (f) => formatEntero(f.n) },
              {
                clave: 'nv',
                titulo: 'Ventanas',
                numerica: true,
                valor: (f) => (f.v ? formatEntero(f.v.nVentanas) : '—'),
              },
              {
                clave: 'r',
                titulo: 'r (sin usar)',
                numerica: true,
                valor: (f) => (f.v ? formatEntero(f.v.r) : '—'),
              },
              {
                clave: 'ev',
                titulo: 'Observaciones evaluadas',
                valor: (f) =>
                  f.v ? formatEntero(f.v.evaluadas) : 'error VENTANAS_INSUFICIENTES (mínimo 630)',
              },
            ]}
          />
          <p>
            Con n = {formatEntero(1200)} (1.500 observaciones con 60/20/20) caben{' '}
            {formatEntero(ejemplo.nVentanas)} ventanas y las {formatEntero(ejemplo.r)} más antiguas
            no se usan. La ventana 1 estima con las posiciones {intervalo(primera.estimacion)} y
            evalúa {intervalo(primera.evaluacion)}; la ventana {formatEntero(ultima.k)} estima con{' '}
            {intervalo(ultima.estimacion)} y evalúa {intervalo(ultima.evaluacion)}.
          </p>
        </Ejemplo>
        <Cuidado>
          <p>
            <strong>No es la prueba.</strong> Las ventanas recorren solo formación y validación: el
            periodo de prueba sigue reservado para un estudio, que lo ejecuta una sola vez. Y el
            avance no corrige la selección: si el par o sus umbrales se eligieron mirando estos
            datos, el resultado sigue siendo optimista.
          </p>
        </Cuidado>
      </Tema>

      <Tema titulo="Potencia con 504 observaciones">
        <Intuicion>
          <p>
            Con menos observaciones, la prueba de Engle–Granger y la regla de validez del OU (0 &lt;
            b &lt; 1 y la ADF rechaza, que usa esa misma prueba) tienen menos potencia. Un par
            cointegrado de verdad puede salir «sin operar» en algunas ventanas aunque la relación
            siga ahí.
          </p>
        </Intuicion>
        <Ecuaciones
          formulas={[
            {
              tex: '\\text{potencia}(n) = \\Pr\\left[\\text{pasa la regla de validez del OU} \\mid \\text{OU verdadero con } \\lambda = 0{,}05\\right]',
              etiqueta:
                'Potencia con n observaciones: probabilidad de pasar la regla de validez del OU si el spread es un OU verdadero con lambda 0,05',
            },
          ]}
        >
          <p>
            Medida con réplicas simuladas (semilla 20261206, 300 réplicas, datos SIMULADOS): el
            mismo cálculo que el de la ventana de 252 observaciones de cada recalibración de β.
          </p>
        </Ecuaciones>
        <Ejemplo titulo="OU verdadero con vida media de 13,9 días">
          <TablaDatos
            titulo="Fracción de réplicas que pasan la regla de validez del OU"
            densa
            filas={POTENCIA_VENTANAS_AVANCE}
            claveFila={(f) => String(f.obs)}
            columnas={[
              {
                clave: 'obs',
                titulo: 'Observaciones',
                valor: (f) =>
                  `${formatEntero(f.obs)}${
                    f.obs === E
                      ? ' (una ventana del avance)'
                      : f.obs === 900
                        ? ' (la formación de 1.500 observaciones con 60/20/20)'
                        : ''
                  }`,
              },
              {
                clave: 'o7',
                titulo: 'Pasa la regla completa',
                numerica: true,
                valor: (f) => formatNumber(f.o7, 2),
              },
            ]}
          />
          <p data-testid="aprende-avance-potencia">
            {TEXTO_POTENCIA_AVANCE} Con esta vida media, alrededor de una ventana de cada cinco.
          </p>
        </Ejemplo>
      </Tema>

      <Tema titulo="Métricas del agregado: capital fijo por ventana">
        <Intuicion>
          <p>
            Cada ventana opera con el capital inicial C₀ fijo: lo ganado en una ventana no se
            reinvierte en la siguiente. Por eso la curva agregada es aditiva y los rendimientos se
            miden sobre C₀, no sobre la curva. Si la curva está en 9.000 y el día gana 90, el cambio
            porcentual diría 1 %, pero la ventana arriesgaba 10.000: el rendimiento es 0,9 %.
          </p>
        </Intuicion>
        <Ecuaciones
          formulas={[
            {
              tex: 'E_t = C_0 + \\sum_{s \\le t} \\text{PnL neto}_s,\\qquad r_t = \\frac{\\text{PnL neto}_t}{C_0}',
            },
            {
              tex: 'R = \\frac{\\sum \\text{PnL neto}}{C_0},\\qquad \\text{anualizado} = \\bar r\\,P,\\qquad \\text{volatilidad} = s_r\\sqrt{P},\\qquad \\text{Sharpe} = \\frac{\\bar r}{s_r}\\sqrt{P}',
            },
            { tex: '\\text{Drawdown}_t = E_t - \\max_{s \\le t} E_s' },
          ]}
        >
          <p>
            rf = 0; anualizado con 252 (acciones, ETF y pares mixtos); rendimientos diarios = PnL
            neto / capital inicial fijo, sin capitalizar, incluidos los días sin posición. Dentro de
            cada ventana el capital sí evoluciona desde C₀, así que sus métricas son las de siempre.
          </p>
        </Ecuaciones>
        <Ejemplo titulo="C₀ = 10.000; PnL neto diario 0, 20, −35, 30, −15 y 10">
          <TablaDatos
            titulo="Agregado con capital fijo"
            densa
            filas={[
              {
                c: 'Rendimientos',
                v: ag.rendimientos
                  .map((x) => formatNumber(x, { decimales: 4, minDecimales: 1 }))
                  .join(' ; '),
              },
              { c: 'Curva', v: ag.curva.map((x) => formatEntero(x)).join(' ; ') },
              { c: 'Retorno total', v: formatPorcentaje(ag.retornoTotal, 1) },
              { c: 'Retorno anualizado', v: formatPorcentaje(ag.retornoAnualizado, 2) },
              { c: 'Volatilidad', v: formatPorcentaje(ag.volatilidad, 2) },
              { c: 'Sharpe', v: formatNumber(ag.sharpe, 2) },
              {
                c: 'Drawdown máximo',
                v: `${formatMoneda(ag.drawdownMaximo, null, { decimales: 0 })} (${formatPorcentaje(ag.drawdownMaximoRelativo, 2)} de C₀)`,
              },
            ]}
            claveFila={(f) => f.c}
            columnas={[
              { clave: 'c', titulo: 'Concepto', valor: (f) => f.c },
              { clave: 'v', titulo: 'Valor', valor: (f) => f.v },
            ]}
          />
        </Ejemplo>
        <Cuidado>
          <p>
            Con 5 rendimientos el Sharpe no significa nada: el ejemplo solo muestra la aritmética.
            Con menos de 10 operaciones en una ventana o en el total aparece el aviso de muestra
            insuficiente.
          </p>
        </Cuidado>
      </Tema>
    </SeccionAprende>
  );
}
