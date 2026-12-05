import { TablaDatos } from '@/components';
import { formatEntero, formatNumber } from '@/lib/format';

import { Cuidado, Ecuaciones, Ejemplo, Intuicion, Tema } from '../Bloques';
import { CalculadoraBH } from '../CalculadoraBH';
import {
  benjaminiHochberg,
  comparacionCorrecciones,
  falsosPositivosEsperados,
  P_EJEMPLO_BH,
  paresUniverso,
} from '../ejemplos';
import { SeccionAprende } from '../SeccionAprende';
import { TablaBH } from '../TablaBH';
import { useGlosario } from '../useGlosario';

const p3 = (x: number) => formatNumber(x, 3);

const UN_PAR: readonly (readonly [number, number])[] = [
  [0.03, 0.4],
  [0.03, 0.045],
  [0.02, 0.6],
];

export function PruebasMultiples() {
  const { glosario } = useGlosario();
  const universo = paresUniverso(30);
  const filas = benjaminiHochberg(P_EJEMPLO_BH, 0.05);
  const resumen = comparacionCorrecciones(P_EJEMPLO_BH, 0.05);
  const unPar = UN_PAR.map(([a, b]) => {
    const f = benjaminiHochberg([a, b]).sort((x, y) => x.original - y.original);
    const ajA = f[0]?.ajustado ?? 1;
    const ajB = f[1]?.ajustado ?? 1;
    const elegido = a <= b ? ajA : ajB;
    return { a, b, ajA, ajB, evidencia: elegido <= 0.05 };
  });

  return (
    <SeccionAprende
      id="aprende-multiples"
      descripcion="Cada prueba tiene una probabilidad de dar un falso positivo. Al probar muchos pares (o las dos direcciones de uno), esa probabilidad se acumula."
    >
      <Tema titulo="El problema y la tasa de falsos descubrimientos">
        <Intuicion>
          <p>
            {glosario?.fdr_explanation ??
              'Si pruebas muchos pares, algunos parecerán cointegrados por puro azar. La corrección de Benjamini–Hochberg controla la proporción esperada de falsos descubrimientos.'}
          </p>
          <p>
            Con 30 activos hay {formatEntero(universo.pares)} pares y{' '}
            {formatEntero(universo.direcciones)} direcciones: unos{' '}
            {formatEntero(Math.round(falsosPositivosEsperados(universo.direcciones)))} falsos
            positivos esperados al 5 % aunque ningún par estuviera cointegrado.
          </p>
        </Intuicion>
        <Ecuaciones
          formulas={[
            {
              tex: '\\mathrm{FDR} = \\mathbb{E}\\!\\left[\\frac{V}{\\max(R, 1)}\\right]',
              etiqueta: 'FDR: esperanza de falsos descubrimientos entre descubrimientos totales',
            },
            {
              tex: 'p_{(1)} \\le p_{(2)} \\le \\dots \\le p_{(m)};\\quad k^* = \\max\\{k : p_{(k)} \\le q\\,k/m\\}',
            },
            {
              tex: '\\tilde p_{(i)} = \\min_{k \\ge i}\\ \\min\\!\\left(1,\\ \\frac{m\\,p_{(k)}}{k}\\right),\\quad \\text{se rechaza si } \\tilde p_{(i)} \\le q',
            },
          ]}
        >
          <p>
            V son los falsos descubrimientos y R los descubrimientos totales. Los p ajustados no
            dependen de q: q solo decide qué se rechaza. El laboratorio muestra siempre el p
            original y el ajustado lado a lado; el estado del par usa el ajustado.
          </p>
        </Ecuaciones>
        <Ejemplo titulo="m = 10 (5 pares × 2 direcciones), q = 0,05">
          <TablaBH filas={filas} titulo="Benjamini–Hochberg paso a paso" />
          <p>
            Sin corrección (p ≤ 0,05): <strong>{formatEntero(resumen.sinCorreccion)}</strong>{' '}
            descubrimientos. Benjamini–Hochberg: <strong>{formatEntero(resumen.bh)}</strong>.
            Bonferroni (p ≤ {formatNumber(resumen.umbralBonferroni, 3)}):{' '}
            <strong>{formatEntero(resumen.bonferroni)}</strong>. Bonferroni controla la probabilidad
            de <em>algún</em> falso positivo y pierde mucha potencia; BH es un punto intermedio
            razonable para explorar un universo.
          </p>
        </Ejemplo>
        <Ejemplo titulo="un solo par: m = 2">
          <TablaDatos
            titulo="Las dos direcciones de un par"
            densa
            filas={unPar}
            claveFila={(f) => `${f.a}-${f.b}`}
            columnas={[
              { clave: 'a', titulo: 'p (A sobre B)', numerica: true, valor: (f) => p3(f.a) },
              { clave: 'b', titulo: 'p (B sobre A)', numerica: true, valor: (f) => p3(f.b) },
              {
                clave: 'aj',
                titulo: 'p ajustados',
                numerica: true,
                valor: (f) => `${p3(f.ajA)} ; ${p3(f.ajB)}`,
              },
              {
                clave: 'dec',
                titulo: 'Con la dirección de menor p',
                valor: (f) => (f.evidencia ? 'Evidencia' : 'Evidencia insuficiente'),
              },
            ]}
          />
          <p>
            El primer caso es el más instructivo: un p original de 0,030 «parece significativo»,
            pero tras reconocer que se hicieron dos intentos queda en 0,060 y ya no supera el
            umbral.
          </p>
        </Ejemplo>
        <CalculadoraBH />
        <Cuidado>
          <p>
            BH supone pruebas independientes o con dependencia positiva. La variante de
            Benjamini–Yekutieli vale con cualquier dependencia a cambio de ser más conservadora
            (multiplica por c(m) = 1 + 1/2 + … + 1/m; c(2) = 1,5).
          </p>
        </Cuidado>
      </Tema>
    </SeccionAprende>
  );
}
