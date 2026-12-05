import { EstadoPar, Formula, TablaDatos } from '@/components';
import type { PairStatus } from '@/api';
import { ESTADOS_PAR } from '@/lib/estados';
import { formatEntero, formatPorcentaje } from '@/lib/format';

import { Cuidado, Ecuaciones, Ejemplo, Intuicion, Tema } from '../Bloques';
import { fallidasParaInestable, numeroVentanas } from '../ejemplos';
import { SeccionAprende } from '../SeccionAprende';

const CRITICOS = [
  { tabla: 'ADF ordinario', c1: '−3,43', c5: '−2,86', c10: '−2,57' },
  { tabla: 'Engle–Granger, 2 variables', c1: '−3,90', c5: '−3,34', c10: '−3,04' },
] as const;

/** Precedencia del estado principal cuando hay varias causas (decisión E6). */
const PRECEDENCIA: readonly PairStatus[] = [
  'datos_insuficientes',
  'supuestos_dudosos',
  'evidencia_insuficiente',
  'inestable',
  'evidencia',
];

const TAU_EJEMPLO = [
  { tabla: 'ADF ordinario (incorrecto)', p: '≈ 0,035', conclusion: '«Hay cointegración»' },
  {
    tabla: 'Engle–Granger / MacKinnon (correcto)',
    p: '≈ 0,110',
    conclusion: 'Evidencia insuficiente',
  },
] as const;

export function EngleGranger() {
  const ventanas = numeroVentanas(1500);
  const fallidas = fallidasParaInestable(ventanas);

  return (
    <SeccionAprende
      id="aprende-engle-granger"
      descripcion="Engle–Granger busca la combinación de los dos log-precios que vuelve a un nivel estable y prueba si ese residuo es estacionario."
    >
      <Tema titulo="Los dos pasos">
        <Intuicion>
          <p>
            Primero se estima por mínimos cuadrados (MCO) cuánto de B «explica» a A; lo que sobra
            (el residuo) es el spread candidato. Después se pregunta si ese residuo tiene raíz
            unitaria. Si no la tiene, el residuo vuelve a su nivel: hay evidencia de cointegración.
          </p>
        </Intuicion>
        <Ecuaciones
          formulas={[
            {
              tex: '\\text{Paso 1 (MCO): } y_t = \\alpha + \\beta\\,x_t + u_t \\;\\Rightarrow\\; \\hat u_t = y_t - \\hat\\alpha - \\hat\\beta\\,x_t',
            },
            {
              tex: '\\text{Paso 2 (ADF sin constante): } \\Delta\\hat u_t = \\gamma\\,\\hat u_{t-1} + \\sum_{j=1}^{p}\\varphi_j\\,\\Delta\\hat u_{t-j} + e_t,\\quad H_0: \\gamma = 0 \\text{ (no hay cointegración)}',
            },
          ]}
        >
          <p>El ADF del paso 2 no lleva constante: los residuos de MCO ya tienen media cero.</p>
        </Ecuaciones>
      </Tema>

      <Tema titulo="Por qué su p-value NO es el de un ADF ordinario">
        <Intuicion>
          <p>
            MCO elige α y β para que los residuos sean lo más pequeños posible. Con eso, los
            residuos <strong>parecen</strong> más estacionarios de lo que son, incluso entre dos
            paseos aleatorios independientes. Aplicarles un ADF ordinario es jugar con un mazo
            marcado: «descubre» cointegración demasiadas veces. Las tablas de MacKinnon para
            residuos estimados corrigen ese sesgo con valores críticos más negativos.
          </p>
        </Intuicion>
        <TablaDatos
          titulo="Valores críticos asintóticos (con constante)"
          densa
          filas={CRITICOS}
          claveFila={(f) => f.tabla}
          columnas={[
            { clave: 'tabla', titulo: 'Tabla', valor: (f) => f.tabla },
            { clave: 'c1', titulo: '1 %', numerica: true, valor: (f) => f.c1 },
            { clave: 'c5', titulo: '5 %', numerica: true, valor: (f) => f.c5 },
            { clave: 'c10', titulo: '10 %', numerica: true, valor: (f) => f.c10 },
          ]}
        />
        <Ejemplo titulo="el mismo estadístico, dos conclusiones">
          <p>El estadístico sobre los residuos vale τ = −3,00:</p>
          <TablaDatos
            titulo="p-value según la tabla usada"
            densa
            filas={TAU_EJEMPLO}
            claveFila={(f) => f.tabla}
            columnas={[
              { clave: 'tabla', titulo: 'Tabla usada', valor: (f) => f.tabla },
              { clave: 'p', titulo: 'p-value', numerica: true, valor: (f) => f.p },
              { clave: 'c', titulo: 'Conclusión al 5 %', valor: (f) => f.conclusion },
            ]}
          />
          <p>
            Por eso el laboratorio toma el p-value exclusivamente de la prueba de Engle–Granger
            (tablas de MacKinnon para residuos estimados) y una prueba automática verifica que no
            coincide con el de un ADF ordinario sobre los residuos.
          </p>
        </Ejemplo>
        <Cuidado>
          <p>
            <strong>Las dos direcciones no son simétricas:</strong> regresar A sobre B no da los
            mismos residuos que B sobre A (
            <Formula tex="\hat\beta_{AB}\cdot\hat\beta_{BA} = R^2" />
            ). El laboratorio calcula ambas, usa por defecto la de menor p-value y lo indica; la
            dirección elegida define cuál es A en el spread. Elegir el menor de dos p-values es una
            pequeña selección: por eso se corrige por pruebas múltiples incluso con un solo par
            (tema 4).
          </p>
          <p>
            Si las dos series son casi idénticas salvo escala (R² ≈ 1), la prueba devuelve p = 0,
            que no es evidencia fiable: el par se descarta como series colineales.
          </p>
        </Cuidado>
      </Tema>

      <Tema titulo="Estabilidad entre ventanas y estado del par">
        <Intuicion>
          <p>
            Una relación que aparece en toda la formación puede deberse a un solo periodo. Se repite
            Engle–Granger en ventanas de 252 observaciones (≈ 1 año) que avanzan de 63 en 63 (≈ 1
            trimestre), con la dirección fija.
          </p>
        </Intuicion>
        <Ecuaciones
          formulas={[
            { tex: '\\text{ventanas} = \\left\\lfloor \\frac{n - 252}{63} \\right\\rfloor + 1' },
            {
              tex: '\\text{inestable} \\iff \\frac{\\text{ventanas fallidas}}{\\text{ventanas}} > 40\\,\\% \\;\\text{ o }\\; \\beta \\text{ cambia de signo}',
            },
          ]}
        />
        <Ejemplo>
          <p>
            Con {formatEntero(1500)} observaciones de formación hay ⌊1.248/63⌋ + 1 ={' '}
            {formatEntero(ventanas)} ventanas. El resultado es inestable si fallan{' '}
            {formatEntero(fallidas)} o más ({formatEntero(fallidas)}/{formatEntero(ventanas)} ={' '}
            {formatPorcentaje(fallidas / ventanas, 0)} &gt; 40 %). Con 252 observaciones la prueba
            tiene poca potencia: muchos pares reales salen inestables, y eso es información sobre la
            fragilidad de la evidencia.
          </p>
        </Ejemplo>
        <div className="space-y-2 text-sm">
          <p>
            Hay exactamente cinco estados. Si se activan varias causas, el principal sigue este
            orden de precedencia, y siempre se listan todas:
          </p>
          <ul className="space-y-2" data-testid="cinco-estados">
            {PRECEDENCIA.map((e) => (
              <li key={e} className="flex flex-col gap-1 sm:flex-row sm:items-start sm:gap-3">
                <EstadoPar estado={e} compacto className="shrink-0" />
                <span className="text-tinta-suave">{ESTADOS_PAR[e].explicacion}</span>
              </li>
            ))}
          </ul>
          <p>
            «Evidencia» significa evidencia en la ventana evaluada, nunca cointegración garantizada.
            Un estado distinto de evidencia, o cualquier razón de descarte, hace que el backtest sea
            solo ilustrativo.
          </p>
        </div>
      </Tema>
    </SeccionAprende>
  );
}
