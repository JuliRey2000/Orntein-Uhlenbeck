import { TablaDatos } from '@/components';
import { formatMoneda, formatPorcentaje } from '@/lib/format';

import { Cuidado, Ecuaciones, Ejemplo, Intuicion, Tema } from '../Bloques';
import {
  costeDiasNaturales,
  costeTransaccion,
  movimientoBruto,
  pnlFrenteSpread,
} from '../ejemplos';
import { SeccionAprende } from '../SeccionAprende';
import { useGlosario } from '../useGlosario';

const usd = (x: number) => formatMoneda(x, 'USD');

export function PnLCostes() {
  const { glosario } = useGlosario();
  const casos = [
    { mov: 'A: 50 → 55 (+10 %); B: 100 → 108 (+8 %)', a: [50, 55], b: [100, 108] },
    { mov: 'A: 50 → 65 (+30 %); B: 100 → 105 (+5 %)', a: [50, 65], b: [100, 105] },
  ].map((c) => ({
    ...c,
    ...pnlFrenteSpread(100, -50, [c.a[0]!, c.a[1]!], [c.b[0]!, c.b[1]!], 5000),
  }));
  const costes = [
    {
      concepto: 'Entrada con G = 10.000 (acciones)',
      calculo: '10.000·(5 + 5)/10.000',
      monto: costeTransaccion(10_000),
    },
    {
      concepto: 'Préstamo de un corto de 4.444,44 USD, 10 días naturales',
      calculo: '0,03·4.444,44·10/365',
      monto: costeDiasNaturales(4444.44, 0.03, 10),
    },
    {
      concepto: 'Préstamo de viernes a lunes (3 días naturales)',
      calculo: '0,03·4.444,44·3/365',
      monto: costeDiasNaturales(4444.44, 0.03, 3),
    },
    {
      concepto: 'Financiación: exposición 15.000 con capital 10.000, un día',
      calculo: '0,05·5.000/365',
      monto: costeDiasNaturales(5000, 0.05, 1),
    },
  ];
  const idaVuelta = 2 * costeTransaccion(10_000);
  const tamanos = [0.03, 0.005].map((s) => {
    const bruto = movimientoBruto(5555.56, s);
    return { sigmaEq: s, bruto, fraccion: idaVuelta / bruto };
  });

  return (
    <SeccionAprende
      id="aprende-pnl"
      descripcion="El resultado en dinero sale de las cantidades que se tenían y de cómo cambiaron los precios, menos los costes de cada día."
    >
      <Tema titulo="La fórmula del PnL">
        <Intuicion>
          <p>
            Cada día se marcan a mercado las cantidades que había{' '}
            <strong>al cierre anterior</strong>: lo que se ejecuta en el cierre t empieza a ganar o
            perder desde t+1. α no interviene en el PnL: solo desplaza el nivel del spread.
          </p>
        </Intuicion>
        <Ecuaciones
          formulas={[
            {
              tex: '\\Delta\\Pi_t = q_{A,t-1}\\,(P_{A,t} - P_{A,t-1}) + q_{B,t-1}\\,(P_{B,t} - P_{B,t-1}) - C_t',
              etiqueta:
                'PnL del día: cantidad de A por variación de su precio, más cantidad de B por variación de su precio, menos costes',
            },
            { tex: '\\text{Capital}_t = \\text{Capital}_{t-1} + \\Delta\\Pi_t' },
            {
              tex: '\\textstyle\\sum \\text{bruto} - \\sum \\text{costes} = \\sum \\text{neto},\\qquad \\text{realizado} + \\text{no realizado} = \\text{total}',
            },
          ]}
        />
      </Tema>

      <Tema titulo="Por qué NUNCA es la diferencia del spread logarítmico">
        <Intuicion>
          <ul className="list-disc space-y-1 pl-5">
            <li>ΔX está en log-puntos, no en dinero.</li>
            <li>
              N·ΔX es una aproximación de primer orden: con cantidades fijas, los nocionales cambian
              cuando se mueven los precios.
            </li>
            <li>Los rendimientos logarítmicos no se suman entre activos.</li>
          </ul>
        </Intuicion>
        <Ejemplo titulo="β = 1, N = 5.000: +100 acciones de A a 50 USD y −50 de B a 100 USD">
          <TablaDatos
            titulo="PnL real frente a N·ΔX"
            densa
            filas={casos}
            claveFila={(f) => f.mov}
            columnas={[
              { clave: 'm', titulo: 'Movimiento', valor: (f) => f.mov, className: 'min-w-[14rem]' },
              {
                clave: 'r',
                titulo: 'PnL real (con cantidades)',
                numerica: true,
                valor: (f) => <strong>{formatMoneda(f.real, 'USD', { signo: true })}</strong>,
              },
              {
                clave: 'a',
                titulo: 'N·ΔX (incorrecto)',
                numerica: true,
                valor: (f) => usd(f.aproximado),
              },
              {
                clave: 'e',
                titulo: 'Error',
                numerica: true,
                valor: (f) => formatPorcentaje(f.errorRelativo, 0),
              },
            ]}
          />
          <p>
            Además, N·ΔX ignora los costes, el redondeo y las reducciones por apalancamiento. Por
            eso el motor calcula siempre q·ΔP.
          </p>
        </Ejemplo>
        <Cuidado>
          <p>
            {glosario?.dividends_note ??
              'Los precios ajustados ya incluyen los dividendos: sumarlos aparte los contaría dos veces.'}
          </p>
        </Cuidado>
      </Tema>

      <Tema titulo="Costes">
        <Ecuaciones
          formulas={[
            {
              tex: '\\text{Comisión} = |\\Delta q|\\,P\\cdot\\frac{5}{10\\,000},\\qquad \\text{Slippage} = |\\Delta q|\\,P\\cdot\\frac{s}{10\\,000}',
            },
            {
              tex: '\\text{Préstamo} = 3\\,\\%\\cdot|\\text{nocional corto}_{t-1}|\\cdot\\frac{d_t}{365},\\qquad \\text{Financiación} = 5\\,\\%\\cdot\\max(0,\\ \\text{bruta}_{t-1} - \\text{capital}_{t-1})\\cdot\\frac{d_t}{365}',
            },
          ]}
        >
          <p>
            s = 5 pb en acciones y ETF, 10 pb en cripto. Comisión y slippage se cobran en cada
            pierna y en cada ajuste de cantidades; préstamo y financiación se devengan por días
            naturales (d_t): el lunes devenga el fin de semana. El efectivo no se remunera.
          </p>
        </Ecuaciones>
        <Ejemplo>
          <TablaDatos
            titulo="Costes de ejemplo"
            densa
            filas={costes}
            claveFila={(f) => f.concepto}
            columnas={[
              {
                clave: 'c',
                titulo: 'Concepto',
                valor: (f) => f.concepto,
                className: 'min-w-[14rem]',
              },
              {
                clave: 'k',
                titulo: 'Cálculo',
                valor: (f) => f.calculo,
                className: 'whitespace-nowrap',
              },
              { clave: 'm', titulo: 'Monto', numerica: true, valor: (f) => usd(f.monto) },
            ]}
          />
        </Ejemplo>
        <Ejemplo titulo="costes frente al tamaño del movimiento">
          <p>
            Una operación de z = 2 a z = 0,5 captura del orden de N·(2 − 0,5)·σ_eq. Con N = 5.555,56
            USD y ≈ {usd(idaVuelta)} de costes de ida y vuelta:
          </p>
          <TablaDatos
            titulo="Peso de los costes según σ_eq"
            densa
            filas={tamanos}
            claveFila={(f) => String(f.sigmaEq)}
            columnas={[
              {
                clave: 's',
                titulo: 'σ_eq del spread',
                numerica: true,
                valor: (f) => formatPorcentaje(f.sigmaEq, 1),
              },
              {
                clave: 'b',
                titulo: 'Movimiento bruto aproximado',
                numerica: true,
                valor: (f) => usd(f.bruto),
              },
              {
                clave: 'f',
                titulo: 'Costes / bruto',
                numerica: true,
                valor: (f) => formatPorcentaje(f.fraccion, 0),
              },
            ]}
          />
          <p>
            Un spread con σ_eq muy pequeña puede revertir de forma impecable y aun así no cubrir los
            costes.
          </p>
        </Ejemplo>
      </Tema>
    </SeccionAprende>
  );
}
