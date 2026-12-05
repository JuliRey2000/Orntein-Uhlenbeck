import { Formula, TablaDatos } from '@/components';
import { formatEntero, formatMoneda, formatNumber } from '@/lib/format';

import { Cuidado, Ecuaciones, Ejemplo, Intuicion, Tema } from '../Bloques';
import { coberturaBetaLog, zRestandoDosVeces } from '../ejemplos';
import { SeccionAprende } from '../SeccionAprende';

export function SpreadHedge() {
  const c = coberturaBetaLog(50, 200, 1, 100);
  const zMal = zRestandoDosVeces(0, 0.3, 0.05);
  const filas = [
    {
      caso: 'Correcto (nocionales iguales)',
      a: `${formatEntero(100)} acciones = ${formatMoneda(c.nocionalA, 'USD', { decimales: 0 })}`,
      b: `${formatEntero(c.correcto.accionesB)} acciones = ${formatMoneda(c.correcto.nocionalB, 'USD', { decimales: 0 })}`,
      resultado: 'Cobertura equilibrada',
    },
    {
      caso: 'Incorrecto («β unidades»)',
      a: `${formatEntero(100)} acciones = ${formatMoneda(c.nocionalA, 'USD', { decimales: 0 })}`,
      b: `${formatEntero(c.incorrecto.accionesB)} acciones = ${formatMoneda(c.incorrecto.nocionalB, 'USD', { decimales: 0 })}`,
      resultado: 'La posición la domina B',
    },
  ];

  return (
    <SeccionAprende
      id="aprende-spread"
      descripcion="El spread es lo que se modeliza y se opera: el residuo de la relación entre A y B, con α y β fijados en formación."
    >
      <Tema titulo="Dos definiciones del spread">
        <Intuicion>
          <p>
            El spread logarítmico (por defecto) es invariante a la escala: un 1 % es un 1 % tanto si
            la acción vale 20 como 200, y β se interpreta como elasticidad. El spread en precios se
            mide en dinero y su volatilidad crece con el nivel de los precios; es más útil cuando
            ambos activos tienen precios parecidos y estables.
          </p>
        </Intuicion>
        <Ecuaciones
          formulas={[
            { tex: '\\text{Logarítmico: } X_t = \\ln P_{A,t} - \\alpha - \\beta\\,\\ln P_{B,t}' },
            { tex: '\\text{En precios: } X_t = P_{A,t} - \\alpha - \\beta\\,P_{B,t}' },
            {
              tex: '\\hat\\beta = \\frac{\\operatorname{Cov}(y, x)}{\\operatorname{Var}(x)},\\qquad \\hat\\alpha = \\bar y - \\hat\\beta\\,\\bar x \\;\\Rightarrow\\; \\textstyle\\sum_t \\hat u_t = 0',
            },
          ]}
        >
          <p>
            α y β se estiman por MCO <strong>solo con la formación</strong> y quedan fijos en
            validación y prueba. El spread logarítmico exige precios estrictamente positivos.
          </p>
        </Ecuaciones>
      </Tema>

      <Tema titulo="El hedge ratio β: elasticidad frente a unidades">
        <Intuicion>
          <p>
            Con el spread logarítmico, β relaciona <strong>nocionales</strong>: por cada 1 USD en A,
            β USD en B. Con el spread en precios, relaciona <strong>cantidades</strong>: por cada
            acción de A, β acciones de B.
          </p>
        </Intuicion>
        <Ejemplo titulo="A a 50 USD, B a 200 USD y β_log = 1">
          <TablaDatos
            titulo="Cobertura con β del spread logarítmico"
            densa
            filas={filas}
            claveFila={(f) => f.caso}
            columnas={[
              { clave: 'caso', titulo: '', valor: (f) => <strong>{f.caso}</strong> },
              { clave: 'a', titulo: 'Pierna A', valor: (f) => f.a },
              { clave: 'b', titulo: 'Pierna B', valor: (f) => f.b },
              { clave: 'r', titulo: 'Resultado', valor: (f) => f.resultado },
            ]}
          />
        </Ejemplo>
      </Tema>

      <Tema titulo="Consistencia α–μ: no restar dos veces el mismo nivel">
        <Intuicion>
          <p>
            Como α ya está dentro del spread, el residuo de formación tiene media cero. El μ del OU
            se estima sobre <strong>ese</strong> residuo (sale ≈ 0, no exactamente 0) y se usa tal
            cual en el z-score. μ es la <strong>referencia estadística del modelo</strong>: el nivel
            alrededor del cual fluctuó el spread en formación, no un objetivo de precio.
          </p>
        </Intuicion>
        <Ecuaciones
          formulas={[
            { tex: 'z_t = \\frac{X_t - \\hat\\mu}{\\hat\\sigma_{eq}}' },
            {
              tex: 'z_{\\text{erróneo}} = z_{\\text{correcto}} - \\frac{\\hat\\alpha}{\\hat\\sigma_{eq}}',
              etiqueta: 'z erróneo igual a z correcto menos alfa entre sigma de equilibrio',
            },
          ]}
        >
          <p>El nivel va en el spread o en μ, nunca en los dos.</p>
        </Ecuaciones>
        <Ejemplo titulo="α estimada = 0,30 y σ_eq = 0,05">
          <p>
            Si se resta <Formula tex="\hat\alpha" /> otra vez a un spread que ya lo excluía, cuando
            el spread está justo en su referencia (z correcto = 0) la pantalla mostraría z ={' '}
            {formatNumber(zMal, { decimales: 0 })}: una señal permanente de «comprar el spread» que
            además dispara el stop de inmediato. Una prueba automática verifica que{' '}
            <Formula tex="\hat\mu" /> sobre el residuo de formación es ≈ 0.
          </p>
        </Ejemplo>
        <Cuidado>
          <p>
            <strong>Regresión espuria:</strong> regresar un paseo aleatorio sobre otro independiente
            da con frecuencia un R² alto y un β «significativo». Un R² alto no prueba nada. Si las
            series sí están cointegradas, <Formula tex="\hat\beta" /> converge rápido pero sus
            errores estándar usuales no son válidos: el laboratorio los muestra solo como referencia
            descriptiva. La evidencia de cointegración la da Engle–Granger.
          </p>
        </Cuidado>
      </Tema>
    </SeccionAprende>
  );
}
