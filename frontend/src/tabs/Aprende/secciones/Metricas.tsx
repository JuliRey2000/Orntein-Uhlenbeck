import { Cargando, MensajeError, TablaDatos } from '@/components';
import { formatMoneda, formatNumber, formatPorcentaje } from '@/lib/format';

import { Cuidado, Ecuaciones, Ejemplo, Intuicion, Tema } from '../Bloques';
import {
  drawdown,
  errorEstandarSharpe,
  estadisticasOperaciones,
  retornoAnualizado,
  sharpe,
} from '../ejemplos';
import { NOMBRES_METRICAS } from '../nombres';
import { SeccionAprende } from '../SeccionAprende';
import { useGlosario } from '../useGlosario';

const OPERACIONES = [600, 400, 300, -200, -450] as const;

export function Metricas() {
  const { glosario, cargando, error, recargar } = useGlosario();
  const ops = estadisticasOperaciones(OPERACIONES);
  const ayudas = glosario
    ? Object.entries(glosario.metric_help).map(([clave, texto]) => ({
        clave,
        nombre: NOMBRES_METRICAS[clave] ?? clave,
        texto,
      }))
    : [];

  return (
    <SeccionAprende
      id="aprende-metricas"
      descripcion="Las métricas resumen la curva de capital neta de costes. Todas son estimaciones con error: con pocas operaciones no permiten conclusiones."
    >
      <Tema titulo="Fórmulas">
        <Intuicion>
          <p>
            Todo parte del rendimiento diario neto del capital, incluidos los días sin posición. El
            Sharpe compara el rendimiento medio con su variabilidad; el drawdown mide la peor caída
            desde un máximo; las métricas de operaciones describen cómo se repartieron ganancias y
            pérdidas.
          </p>
        </Intuicion>
        <Ecuaciones
          formulas={[
            {
              tex: 'r_t = \\frac{\\text{Capital}_t}{\\text{Capital}_{t-1}} - 1,\\qquad R = \\frac{\\text{Capital final}}{\\text{Capital inicial}} - 1',
            },
            {
              tex: '\\text{Retorno anualizado} = (1 + R)^{P/n_r} - 1,\\qquad \\text{Sharpe} = \\frac{\\bar r}{s_r}\\,\\sqrt{P}\\quad (r_f = 0)',
            },
            {
              tex: '\\text{Drawdown}_t = \\frac{\\text{Capital}_t}{\\max_{s \\le t} \\text{Capital}_s} - 1,\\qquad \\text{Factor de beneficio} = \\frac{\\sum \\text{ganancias}}{|\\sum \\text{pérdidas}|}',
            },
          ]}
        >
          <p>
            P = 252 para acciones, ETF y pares mixtos; 365 solo para pares de dos criptomonedas. La
            convención aparece junto al número («rf = 0; anualizado con 252»).
          </p>
        </Ecuaciones>
        <Ejemplo>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              Sharpe: media diaria 0,04 %, desviación diaria 0,8 % → 0,0004/0,008·√252 ≈{' '}
              {formatNumber(sharpe(0.0004, 0.008), 2)}.
            </li>
            <li>
              Retorno anualizado: R = 10 % en 504 rendimientos (≈ 2 años) → 1,10^(252/504) − 1 ={' '}
              {formatPorcentaje(retornoAnualizado(0.1, 504), 2)} anual.
            </li>
            <li>
              Drawdown: el capital sube de 10.000 a 10.800 (máximo) y baja a 9.900 → 9.900/10.800 −
              1 = {formatPorcentaje(drawdown(10_800, 9_900), 2)}.
            </li>
            <li>
              Operaciones con PnL 600, 400, 300, −200 y −450: aciertos{' '}
              {formatPorcentaje(ops.aciertos, 0)}, ganancia media{' '}
              {formatMoneda(ops.gananciaMedia, null)}, pérdida media{' '}
              {formatMoneda(ops.perdidaMedia, null)}, factor de beneficio{' '}
              {formatNumber(ops.factorBeneficio, 1)}. Con solo {formatNumber(ops.n, 0)} operaciones
              aparece el aviso «muestra insuficiente para conclusiones estadísticas» (menos de 10).
            </li>
          </ul>
        </Ejemplo>
        <Cuidado>
          <p>
            Un Sharpe es una estimación con error: con rendimientos aproximadamente independientes,
            su error estándar anualizado es del orden de 1/√años. En una validación de 2 años, un
            Sharpe de 0,79 tiene un error estándar de ≈ {formatNumber(errorEstandarSharpe(2), 1)}:
            no se distingue de cero. Por eso el laboratorio nunca ordena pares por resultados
            retrospectivos.
          </p>
        </Cuidado>
      </Tema>

      <Tema titulo="Qué significa cada métrica (textos del laboratorio)">
        {cargando && !glosario && <Cargando texto="Cargando el glosario…" />}
        <MensajeError
          error={glosario ? null : error}
          titulo="No se pudo cargar el glosario"
          onReintentar={() => void recargar()}
        />
        {glosario ? (
          <TablaDatos
            titulo="Métricas del backtest"
            densa
            filas={ayudas}
            claveFila={(f) => f.clave}
            maxFilas={12}
            columnas={[
              {
                clave: 'n',
                titulo: 'Métrica',
                valor: (f) => <strong>{f.nombre}</strong>,
                className: 'min-w-[10rem]',
              },
              {
                clave: 't',
                titulo: 'Qué significa',
                valor: (f) => f.texto,
                className: 'min-w-[18rem]',
              },
            ]}
          />
        ) : (
          !cargando &&
          !error && (
            <p className="text-sm text-tinta-suave">
              El glosario todavía no está disponible. Comprueba la conexión con la API.
            </p>
          )
        )}
      </Tema>
    </SeccionAprende>
  );
}
