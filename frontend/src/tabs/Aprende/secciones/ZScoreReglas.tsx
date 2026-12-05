import { Formula, TablaDatos } from '@/components';
import { formatMoneda, formatNumber } from '@/lib/format';

import { Cuidado, Ecuaciones, Ejemplo, Intuicion, Tema } from '../Bloques';
import { dimensionarLog, tiempoMaximo } from '../ejemplos';
import { SeccionAprende } from '../SeccionAprende';

const REGLAS = [
  {
    regla: 'Entrada',
    defecto: 'z = ± 2,0',
    accion: 'z > +2 → vender el spread; z < −2 → comprar el spread',
  },
  {
    regla: 'Salida normal',
    defecto: 'z = ± 0,5',
    accion: 'Corto: z ≤ +0,5. Largo: z ≥ −0,5 (salidas direccionales)',
  },
  { regla: 'Stop por z', defecto: 'z = ± 3,5', accion: 'Corto: z ≥ +3,5. Largo: z ≤ −3,5' },
  {
    regla: 'Stop monetario',
    defecto: '5 % del capital',
    accion: 'PnL neto acumulado de la operación ≤ −5 % del capital inicial',
  },
  {
    regla: 'Tiempo máximo',
    defecto: '3 × vida media (mín. 5)',
    accion: 'Observaciones desde la ejecución de la entrada',
  },
  {
    regla: 'Enfriamiento',
    defecto: '5 observaciones',
    accion: 'Solo tras un stop: no hay entradas durante 5 cierres',
  },
] as const;

const usd = (x: number) => formatMoneda(x, 'USD');

export function ZScoreReglas() {
  const d = dimensionarLog(10_000, 0.8, 60, 170);
  const filas = [
    { concepto: 'N = G / (1 + |β|)', calculo: '10.000 / 1,8', resultado: usd(d.N) },
    {
      concepto: 'q_A = +N / P_A',
      calculo: `+${formatNumber(d.N, 2)} / 60`,
      resultado: `${formatNumber(d.qA, { decimales: 2, signo: true })} acciones (${formatMoneda(d.nocionalA, 'USD', { signo: true })})`,
    },
    {
      concepto: 'q_B = −β·N / P_B',
      calculo: `−0,8 · ${formatNumber(d.N, 2)} / 170`,
      resultado: `${formatNumber(d.qB, 2)} acciones (${usd(d.nocionalB)})`,
    },
    { concepto: 'Exposición bruta', calculo: '|q_A·P_A| + |q_B·P_B|', resultado: usd(d.bruta) },
    { concepto: 'Exposición neta', calculo: 'q_A·P_A + q_B·P_B', resultado: usd(d.neta) },
  ];

  return (
    <SeccionAprende
      id="aprende-z"
      descripcion="El z-score traduce el spread a «cuántas desviaciones estacionarias» lo separan de su referencia. Las reglas deciden cuándo operar; el dimensionamiento, cuánto de cada activo."
    >
      <Tema titulo="z fijo y z móvil">
        <Intuicion>
          <p>
            El <strong>z fijo</strong> usa <Formula tex="\hat\mu" /> y{' '}
            <Formula tex="\hat\sigma_{eq}" /> de la formación: en validación y prueba no usa
            información futura ni necesita calentamiento, y deja ver una ruptura (se queda en
            valores extremos). El <strong>z móvil</strong> (media y desviación de las últimas w
            observaciones) se muestra solo como comparación: persigue al spread, así que tras una
            ruptura vuelve a 0 y parece una reversión que en los precios nunca ocurrió.
          </p>
        </Intuicion>
        <Ecuaciones
          formulas={[
            {
              tex: 'z_t = \\frac{X_t - \\hat\\mu}{\\hat\\sigma_{eq}}\\quad (\\hat\\mu,\\ \\hat\\sigma_{eq} \\text{ fijos, de formación})',
            },
            {
              tex: 'z_t^{\\text{móvil}} = \\frac{X_t - m_t}{s_t},\\quad m_t, s_t \\text{ de las últimas } w \\text{ observaciones hasta } t',
            },
          ]}
        >
          <p>Los umbrales z = ± 2 equivalen a las bandas estacionarias μ ± 2·σ_eq.</p>
        </Ecuaciones>
      </Tema>

      <Tema titulo="Reglas de la estrategia">
        <TablaDatos
          titulo="Reglas y valores por defecto"
          densa
          filas={REGLAS}
          claveFila={(f) => f.regla}
          columnas={[
            { clave: 'r', titulo: 'Regla', valor: (f) => <strong>{f.regla}</strong> },
            {
              clave: 'd',
              titulo: 'Por defecto',
              valor: (f) => f.defecto,
              className: 'whitespace-nowrap',
            },
            { clave: 'a', titulo: 'Condición', valor: (f) => f.accion, className: 'min-w-[16rem]' },
          ]}
        />
        <Ejemplo titulo="prioridad, tiempo máximo y rearme">
          <ul className="list-disc space-y-1 pl-5">
            <li>
              Si coinciden varias salidas: stop monetario &gt; stop por z &gt; tiempo máximo &gt;
              salida normal. Se registran todas las condiciones activas y la aplicada.
            </li>
            <li>
              Con vida media de 13,9 días, el tiempo máximo es 3 × 13,9 = 41,6 →{' '}
              {formatNumber(tiempoMaximo(13.9), 0)} observaciones.
            </li>
            <li>
              Con 10.000 USD de capital, el stop monetario se activa al perder 500 USD netos. Se
              evalúa al cierre t y se ejecuta en t+1: la pérdida real puede superar el 5 % si hay un
              salto.
            </li>
            <li>
              <strong>Rearme:</strong> tras un stop o el tiempo máximo no se vuelve a entrar por ese
              lado hasta que z regrese dentro de ± entrada. Sin esta regla, un stop en z = 3,6
              seguido de z = 3,0 repetiría la misma operación perdedora.
            </li>
            <li>
              <strong>Salidas direccionales:</strong> leer «|z| ≤ 0,5» literalmente dejaría abierta
              una posición corta si z salta de +1 a −1 (el spread revirtió más allá de μ a tu
              favor).
            </li>
          </ul>
        </Ejemplo>
      </Tema>

      <Tema titulo="Tamaño de las piernas">
        <Intuicion>
          <p>
            Con el spread logarítmico, β relaciona nocionales: una posición con N USD en A y −β·N
            USD en B gana aproximadamente N·ΔX. Esa aproximación solo explica el diseño: el PnL real
            se calcula siempre con cantidades y precios (tema 9).
          </p>
        </Intuicion>
        <Ecuaciones
          formulas={[
            {
              tex: 'G = \\text{exposición objetivo} \\times \\text{capital},\\qquad N = \\frac{G}{1 + |\\beta|}',
            },
            {
              tex: '\\text{Comprar el spread: } q_A = +\\frac{N}{P_A},\\quad q_B = -\\frac{\\beta N}{P_B}',
            },
            {
              tex: '\\text{Spread en precios: } q_A = \\pm\\frac{G}{P_A + |\\beta|\\,P_B},\\quad q_B = \\mp\\beta\\,q_A',
            },
          ]}
        />
        <Ejemplo titulo="capital 10.000 USD, β = 0,8, P_A = 60, P_B = 170, comprar el spread">
          <TablaDatos
            titulo="Dimensionamiento con spread logarítmico"
            densa
            filas={filas}
            claveFila={(f) => f.concepto}
            columnas={[
              {
                clave: 'c',
                titulo: 'Concepto',
                valor: (f) => f.concepto,
                className: 'whitespace-nowrap',
              },
              { clave: 'k', titulo: 'Cálculo', valor: (f) => f.calculo },
              { clave: 'r', titulo: 'Resultado', numerica: true, valor: (f) => f.resultado },
            ]}
          />
        </Ejemplo>
        <Cuidado>
          <p>
            Con β &lt; 0 las dos piernas van en la misma dirección (comprar el spread es comprar A y
            comprar B). Sin ventas en corto, las señales que requieren cortar una pierna se
            registran como «señal no ejecutable»: no se opera una sola pierna, porque eso ya no es
            una estrategia de pares. En cripto spot, el corto requiere derivados (fuera de la v1).
            El apalancamiento máximo (2×) se respeta reduciendo la posición y registrando la razón.
          </p>
        </Cuidado>
      </Tema>
    </SeccionAprende>
  );
}
