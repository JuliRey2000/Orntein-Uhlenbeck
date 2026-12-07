import { TablaDatos } from '@/components';
import { formatEntero, formatNumber } from '@/lib/format';

import { Cuidado, Ecuaciones, Ejemplo, Intuicion, Tema } from '../Bloques';
import {
  combinacionesRejilla,
  ENTRADAS_REJILLA,
  K_EJEMPLO_MAXIMO,
  MAXIMO_REJILLA,
  maximoEsperadoNormales,
  maximoPorAzar,
  SALIDAS_REJILLA,
} from '../ejemplos';
import { SeccionAprende } from '../SeccionAprende';

const p4 = (x: number) => formatNumber(x, 4);
const lista = (xs: readonly number[]) =>
  xs.map((x) => formatNumber(x, { decimales: 2, minDecimales: 0 })).join(' ; ');

const NOTAS_K: Readonly<Record<number, string>> = {
  20: 'rejilla por defecto, 5 × 4',
  91: 'pares de 14 series',
  192: 'rejilla máxima, 8 × 6 × 4',
  435: 'pares de 30 series',
};

/** «9. Aprende»: rejilla de umbrales en la validación y sesgo de selección (E[máx de K]). */
export function AjusteUmbrales() {
  const rejilla = combinacionesRejilla(ENTRADAS_REJILLA, SALIDAS_REJILLA, [3.5]);
  const maximo = MAXIMO_REJILLA.entradas * MAXIMO_REJILLA.salidas * MAXIMO_REJILLA.stops;
  const tabla = K_EJEMPLO_MAXIMO.map((K) => ({ K, emax: maximoEsperadoNormales(K) }));
  const porDefecto = maximoPorAzar(20, 300);
  const larga = maximoPorAzar(20, 504);
  const cripto = maximoPorAzar(20, 300, 365);
  const ranking = maximoPorAzar(91, 300);

  return (
    <SeccionAprende
      id="aprende-rejilla"
      descripcion="Probar muchas combinaciones de umbrales en la validación y quedarse con la de mayor Sharpe sobreajusta a esa validación. La rejilla lo muestra todo y nunca aplica nada sola."
    >
      <Tema titulo="La rejilla de umbrales, solo con la validación">
        <Intuicion>
          <p>
            La rejilla simula en la validación cada combinación de umbrales de entrada, salida y
            stop con los parámetros estimados en formación (α, β, μ y σ_eq no cambian), y muestra el
            Sharpe de validación de cada una. Nunca mira la prueba y nunca aplica nada: usar unos
            umbrales es una decisión tuya, con confirmación, que queda registrada como procedencia
            de los umbrales.
          </p>
        </Intuicion>
        <Ecuaciones
          formulas={[
            {
              tex: 'K = \\#\\{(e, s, st) : s < e < st\\}\\qquad(\\text{salida} < \\text{entrada} < \\text{stop})',
              etiqueta:
                'K es el número de combinaciones con la salida menor que la entrada y la entrada menor que el stop',
            },
            {
              tex: 'K \\le 8 \\times 6 \\times 4 = 192',
            },
          ]}
        >
          <p>
            La celda del valor más alto entre las de al menos 10 operaciones se llama «mayor Sharpe
            de validación en la rejilla»: es el máximo de K intentos, no un valor verdadero. Las
            combinaciones incoherentes se omiten y no cuentan en K.
          </p>
        </Ecuaciones>
        <Ejemplo titulo="la rejilla por defecto">
          <p>
            Entradas {lista(ENTRADAS_REJILLA)}; salidas {lista(SALIDAS_REJILLA)}; stop: el actual
            (3,5). Todas cumplen salida &lt; entrada &lt; stop, así que K ={' '}
            {formatEntero(ENTRADAS_REJILLA.length)} × {formatEntero(SALIDAS_REJILLA.length)} ={' '}
            <strong>{formatEntero(rejilla.coherentes)}</strong>. Como mucho, {formatEntero(maximo)}{' '}
            combinaciones.
          </p>
        </Ejemplo>
      </Tema>

      <Tema titulo="Sesgo de selección: E[máx de K normales]">
        <Intuicion>
          <p>
            Si pruebas K combinaciones de umbrales y te quedas con la de mayor Sharpe de validación,
            ese máximo sale alto aunque ninguna combinación tenga ventaja real: entre muchos
            intentos, el azar produce alguno bueno. Lo mismo pasa al ordenar N pares por su Sharpe
            de validación (ahí los intentos son los N pares). El valor esperado de ese máximo por
            puro azar da una referencia de cuánto puede deberse a la suerte.
          </p>
        </Intuicion>
        <Ecuaciones
          formulas={[
            {
              tex: '\\mathrm{SE} = \\frac{1}{\\sqrt{\\text{años}}} = \\frac{1}{\\sqrt{n/P}}',
              etiqueta:
                'Error estándar del Sharpe anualizado: uno entre la raíz de los años de validación',
            },
            {
              tex: '\\mathbb{E}[\\max] = \\mathrm{SE}\\cdot \\mathbb{E}[\\text{máx de } K \\text{ normales}],\\qquad \\mathbb{E}[\\text{máx de } K \\text{ normales}] = \\int x\\, K\\,\\varphi(x)\\,\\Phi(x)^{K-1}\\,dx',
            },
          ]}
        >
          <p>
            n son las observaciones de la validación y P las del calendario (252, o 365 en pares de
            dos criptomonedas). φ y Φ son la densidad y la función de distribución de la normal
            estándar; la integral se calcula numéricamente. Supone K Sharpe independientes, sin
            señal (media 0) y con desviación SE.
          </p>
        </Ecuaciones>
        <Ejemplo titulo="el máximo esperado por azar">
          <TablaDatos
            titulo="E[máx de K normales estándar]"
            densa
            filas={tabla}
            claveFila={(f) => String(f.K)}
            columnas={[
              {
                clave: 'K',
                titulo: 'K',
                valor: (f) => `${formatEntero(f.K)}${NOTAS_K[f.K] ? ` (${NOTAS_K[f.K]})` : ''}`,
              },
              {
                clave: 'emax',
                titulo: 'E[máx de K normales]',
                numerica: true,
                valor: (f) => (f.K === 1 ? '0' : p4(f.emax)),
              },
            ]}
          />
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <strong>Rejilla por defecto.</strong> Validación de 300 observaciones con P = 252:{' '}
              {formatNumber(porDefecto.anios, 2)} años, SE = 1/√(300/252) = {p4(porDefecto.se)}. Con
              K = 20: E[máx] = {p4(porDefecto.emax)} × {p4(porDefecto.se)} ≈{' '}
              <strong>{formatNumber(porDefecto.maximo, 2)}</strong>. Un «mayor Sharpe de validación
              en la rejilla» de 1,7 es lo que daría el azar en promedio.
            </li>
            <li>
              <strong>Validación más larga.</strong> 504 observaciones: SE = {p4(larga.se)} y, con K
              = 20, E[máx] ≈ {formatNumber(larga.maximo, 2)}.
            </li>
            <li>
              <strong>Cripto.</strong> 300 observaciones con P = 365:{' '}
              {formatNumber(cripto.anios, 2)} años y SE = {p4(cripto.se)}.
            </li>
            <li>
              <strong>Ranking.</strong> 91 pares con una validación de 300 observaciones:{' '}
              {p4(ranking.emax)} × {p4(ranking.se)} ≈ {formatNumber(ranking.maximo, 2)}, si los
              Sharpe de los pares fueran independientes.
            </li>
          </ul>
          <p className="font-medium">
            El laboratorio lo dice así: «Elegir el mayor de K resultados sobreajusta a la
            validación. Con K = 20 combinaciones y un error estándar del Sharpe de 0,92 (1,2 años de
            validación), el máximo esperado por azar, si las combinaciones fueran independientes, es
            ≈ 1,87 × 0,92 ≈ 1,7. Las celdas vecinas están muy correlacionadas, así que es una cota
            superior orientativa. La única medida honesta es la prueba de un estudio.»
          </p>
        </Ejemplo>
        <Cuidado>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              Es una cota superior orientativa: las celdas vecinas de una rejilla dan resultados muy
              parecidos y los pares que comparten una serie también se parecen, así que el número
              efectivo de intentos es menor que K.
            </li>
            <li>
              <strong>El sesgo se acumula.</strong> Si un par se eligió en un ranking y después se
              ajustaron sus umbrales con la rejilla, su validación se usó dos veces para elegir.
              Solo la prueba de un estudio, que se ejecuta una vez, no está contaminada por ninguna
              de las dos selecciones.
            </li>
            <li>
              Los umbrales elegidos con la rejilla llevan su procedencia (par, K, celda y si se
              editaron a mano) a la configuración, a los estudios y al ranking. «Restaurar los
              umbrales por defecto» la borra.
            </li>
          </ul>
        </Cuidado>
      </Tema>
    </SeccionAprende>
  );
}
