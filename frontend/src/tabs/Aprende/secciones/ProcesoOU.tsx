import { Boton, Formula, TablaDatos } from '@/components';
import { formatDias, formatNumber, formatPorcentaje, formatZ } from '@/lib/format';
import { irAPestana } from '@/lib/pestanas';
import { useConfigEfectiva } from '@/store';

import { Cuidado, Ecuaciones, Ejemplo, Intuicion, Tema } from '../Bloques';
import { CalculadoraOU } from '../CalculadoraOU';
import {
  eulerFrenteExacta,
  nEfectivo,
  ouDesdeAR1,
  sigmaEq,
  tablaCondicional,
  vidaMedia,
  type FilaCondicional,
} from '../ejemplos';
import { fijo } from '../formato';
import { SeccionAprende } from '../SeccionAprende';

const PARAMETROS = [
  {
    simbolo: 'λ',
    que: 'Velocidad de reversión: cada día la desviación esperada respecto de μ se multiplica por e^(−λ) (para λ pequeño, se reduce ≈ λ·100 %).',
    unidades: '1/día de negociación',
  },
  {
    simbolo: 'μ',
    que: 'Referencia estadística del modelo: el nivel alrededor del cual fluctuó el spread en formación. No es un objetivo de precio.',
    unidades: 'unidades del spread',
  },
  { simbolo: 'σ', que: 'Intensidad del ruido.', unidades: 'unidades del spread / √día' },
  {
    simbolo: 'σ_eq = σ/√(2λ)',
    que: 'Tamaño típico de las desviaciones a largo plazo.',
    unidades: 'unidades del spread',
  },
  {
    simbolo: 'Vida media = ln 2/λ',
    que: 'Tiempo en que la desviación ESPERADA se reduce a la mitad.',
    unidades: 'días de negociación',
  },
] as const;

export function ProcesoOU() {
  const { analysis } = useConfigEfectiva();
  const ar1 = ouDesdeAR1(0.0004, 0.95, 0.0195);
  const p = { lam: 0.05, mu: 0, sigma: 0.02 };
  const se = sigmaEq(p.lam, p.sigma);
  const condicional = tablaCondicional(p, 2 * se, [1, 5, 14, 20, 60]);
  const euler = [0.05, 0.5].map((x) => ({ lamDt: x, ...eulerFrenteExacta(x) }));
  const ne = nEfectivo(Math.exp(-0.05), 5000);

  return (
    <SeccionAprende
      id="aprende-ou"
      descripcion="El modelo de Ornstein–Uhlenbeck describe un spread que vuelve a su referencia. Solo se usa si el ajuste es válido: si no, el laboratorio no muestra λ, μ, σ_eq, vida media ni bandas."
    >
      <Tema titulo="La ecuación y cada parámetro">
        <Intuicion>
          <p>
            <strong>Una banda elástica:</strong> cuanto más se aleja el spread de μ, más fuerte es
            el tirón que lo devuelve (λ·(μ − X)). Al mismo tiempo, un ruido aleatorio (σ·dW) lo
            empuja en cualquier dirección. El spread vive en el equilibrio entre esas dos fuerzas:
            más ruido ensancha su rango; una reversión más rápida lo estrecha.
          </p>
        </Intuicion>
        <Ecuaciones
          formulas={[
            {
              tex: 'dX_t = \\lambda\\,(\\mu - X_t)\\,dt + \\sigma\\,dW_t',
              etiqueta: 'd X sub t igual a lambda por mu menos X sub t, d t, más sigma d W sub t',
            },
            {
              tex: '\\frac{d\\operatorname{Var}}{dt} = \\sigma^2 - 2\\lambda\\operatorname{Var} = 0 \\;\\Rightarrow\\; \\sigma_{eq} = \\frac{\\sigma}{\\sqrt{2\\lambda}}',
            },
            { tex: '\\text{vida media} = \\frac{\\ln 2}{\\lambda}' },
          ]}
        />
        <TablaDatos
          titulo="Parámetros del OU"
          densa
          filas={PARAMETROS}
          claveFila={(f) => f.simbolo}
          columnas={[
            {
              clave: 's',
              titulo: 'Parámetro',
              valor: (f) => <strong>{f.simbolo}</strong>,
              className: 'whitespace-nowrap',
            },
            {
              clave: 'q',
              titulo: 'Qué representa',
              valor: (f) => f.que,
              className: 'min-w-[16rem]',
            },
            { clave: 'u', titulo: 'Unidades', valor: (f) => f.unidades },
          ]}
        />
      </Tema>

      <Tema titulo="La transición exacta (no Euler)">
        <Intuicion>
          <p>
            Integrando la ecuación entre dos días se obtiene una relación <strong>exacta</strong>:
            el valor de mañana es la referencia más la desviación de hoy encogida por b = e^(−λ),
            más un ruido normal. Es un AR(1), sin error de discretización. La aproximación de Euler
            (b ≈ 1 − λ) se degrada cuando la reversión es rápida.
          </p>
        </Intuicion>
        <Ecuaciones
          formulas={[
            {
              tex: 'X_{t+\\Delta t} = \\mu + (X_t - \\mu)\\,e^{-\\lambda\\Delta t} + \\varepsilon_t,\\qquad \\varepsilon_t \\sim N\\!\\left(0,\\ \\sigma_{eq}^2\\,(1 - e^{-2\\lambda\\Delta t})\\right)',
            },
            {
              tex: 'X_{t+1} = a + b\\,X_t + \\varepsilon_t,\\quad b = e^{-\\lambda},\\quad a = \\mu\\,(1 - b),\\quad s^2 = \\sigma_{eq}^2\\,(1 - b^2)',
            },
          ]}
        />
        <Ejemplo titulo="Euler frente a la exacta">
          <TablaDatos
            titulo="Coeficiente diario b según el método"
            densa
            filas={euler}
            claveFila={(f) => String(f.lamDt)}
            columnas={[
              { clave: 'l', titulo: 'λΔt', numerica: true, valor: (f) => fijo(f.lamDt, 2) },
              {
                clave: 'e',
                titulo: 'Euler 1 − λΔt',
                numerica: true,
                valor: (f) => fijo(f.euler, 4),
              },
              {
                clave: 'x',
                titulo: 'Exacta e^(−λΔt)',
                numerica: true,
                valor: (f) => fijo(f.exacta, 4),
              },
            ]}
          />
        </Ejemplo>
      </Tema>

      <Tema titulo="Estimación con un AR(1)">
        <Ecuaciones
          formulas={[
            {
              tex: '\\hat\\lambda = -\\ln \\hat b,\\quad \\hat\\mu = \\frac{\\hat a}{1 - \\hat b},\\quad \\hat\\sigma = \\sqrt{\\frac{2\\hat\\lambda\\,s^2}{1 - \\hat b^2}},\\quad \\hat\\sigma_{eq} = \\frac{s}{\\sqrt{1 - \\hat b^2}}',
            },
          ]}
        >
          <p>
            Se estima por MCO sobre los pares consecutivos (X_t, X_t+1) de la formación, solo con
            pares que tienen ambos valores (un hueco nunca crea una transición ficticia), y se
            invierten las relaciones de la transición exacta.
          </p>
        </Ecuaciones>
        {ar1 && (
          <Ejemplo titulo="AR(1) estimado con a = 0,0004, b = 0,95 y s = 0,0195">
            <ul className="list-disc space-y-1 pl-5">
              <li>
                <Formula tex="\hat\lambda" /> = −ln 0,95 = {fijo(ar1.lam, 4)} por día.
              </li>
              <li>
                <Formula tex="\hat\mu" /> = 0,0004 / 0,05 = {fijo(ar1.mu, 3)} log-puntos (la
                referencia estadística del modelo).
              </li>
              <li>
                <Formula tex="\hat\sigma" /> = {fijo(ar1.sigma, 4)} log-puntos/√día.
              </li>
              <li>
                <Formula tex="\hat\sigma_{eq}" /> = 0,0195 / √0,0975 = {fijo(ar1.sigmaEq, 4)}{' '}
                log-puntos (≈ {formatPorcentaje(ar1.sigmaEq, 1)}).
              </li>
              <li>
                Vida media = 0,693 / {fijo(ar1.lam, 4)} = {formatDias(ar1.vidaMedia)}.
              </li>
            </ul>
          </Ejemplo>
        )}
      </Tema>

      <Tema titulo="Media y varianza condicionales">
        <Ecuaciones
          formulas={[
            { tex: '\\mathbb{E}[X_{t+h} \\mid X_t] = \\mu + (X_t - \\mu)\\,e^{-\\lambda h}' },
            {
              tex: '\\operatorname{Var}[X_{t+h} \\mid X_t] = \\sigma_{eq}^2\\,(1 - e^{-2\\lambda h})',
            },
          ]}
        >
          <p>
            Cuando h crece, la media tiende a μ y la varianza a σ_eq²: la distribución estacionaria
            N(μ, σ_eq²). Las bandas estacionarias μ ± k·σ_eq responden a «¿dónde suele moverse a
            largo plazo?»; el intervalo condicional, a «partiendo de hoy, ¿dónde podría estar en h
            días?».
          </p>
        </Ecuaciones>
        <Ejemplo
          titulo={`λ = 0,05, σ = 0,02, μ = 0, partiendo de z = 2 (σ_eq = ${fijo(se, 4)}, vida media ${formatDias(vidaMedia(p.lam))})`}
        >
          <TablaDatos<FilaCondicional>
            titulo="Pronóstico condicional desde X = 2·σ_eq"
            densa
            filas={condicional}
            claveFila={(f) => String(f.h)}
            columnas={[
              { clave: 'h', titulo: 'h (días)', numerica: true, valor: (f) => fijo(f.h, 0) },
              {
                clave: 'm',
                titulo: 'Media condicional',
                numerica: true,
                valor: (f) => fijo(f.media, 4),
              },
              { clave: 'z', titulo: 'z esperado', numerica: true, valor: (f) => formatZ(f.z) },
              { clave: 'd', titulo: 'Desviación', numerica: true, valor: (f) => fijo(f.desv, 4) },
              {
                clave: 'ic',
                titulo: 'Intervalo 95 %',
                numerica: true,
                valor: (f) => `[${fijo(f.inferior, 4)} ; ${fijo(f.superior, 4)}]`,
                className: 'whitespace-nowrap',
              },
            ]}
          />
          <p>
            A 20 días la media esperada sigue siendo positiva, pero el intervalo ya incluye valores
            negativos (el spread pudo cruzar μ) y valores más altos que el de partida. La reversión
            es una <strong>tendencia</strong>, no una promesa.
          </p>
        </Ejemplo>
        <Cuidado>
          <p>
            Bandas e intervalos usan <Formula tex="\hat\lambda" />, <Formula tex="\hat\mu" /> y{' '}
            <Formula tex="\hat\sigma" /> como si fueran exactos, así que son más estrechos de lo que
            deberían. λ es el parámetro más difícil de estimar: con λ = 0,05 y{' '}
            {formatNumber(5000, 0)} observaciones, el n efectivo para estimar μ es solo ≈{' '}
            {formatNumber(ne.nEfectivo, 0)} (error estándar ≈ {fijo(ne.eeRelativo, 3)}·σ_eq), y con
            252 observaciones la vida media puede ir de 7,6 a 75,8 días (± 2 errores estándar).
          </p>
        </Cuidado>
      </Tema>

      <Tema titulo="Cuándo el ajuste OU es válido">
        <Ecuaciones
          formulas={[
            {
              tex: '\\text{OU válido} \\iff 0 < \\hat b < 1 \\;\\text{ y }\\; p_{\\text{ADF}} \\le \\alpha',
              etiqueta:
                'OU válido si y solo si b estimado está entre 0 y 1 y la prueba ADF rechaza la raíz unitaria',
            },
          ]}
        >
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <Formula tex="\hat b \ge 1" />: no hay tirón hacia μ (paseo aleatorio) o hay un empuje
              que aleja. <Formula tex="\hat b \le 0" />: el spread oscila de signo, algo que un OU
              no produce. En ambos casos no se calculan λ, μ, σ, vida media, bandas ni z: sin z no
              hay estrategia.
            </li>
            <li>
              <Formula tex="0 < \hat b < 1" /> no basta: en un paseo aleatorio MCO subestima b, y{' '}
              <Formula tex="\hat b = 0{,}99" /> daría una vida media engañosa de{' '}
              {formatDias(vidaMedia(-Math.log(0.99)), { decimales: 0 })}. Por eso se exige además
              que la prueba ADF rechace la raíz unitaria. Para el spread de un par es exactamente el
              paso interno de Engle–Granger (p sin ajustar).
            </li>
            <li>
              Vida media fuera de [{formatNumber(analysis.half_life_min, 0)},{' '}
              {formatNumber(analysis.half_life_max, 0)}] días (configuración actual): razón de
              descarte. Por ejemplo, <Formula tex="\hat b = 0{,}4" /> da una vida media de{' '}
              {formatDias(vidaMedia(-Math.log(0.4)), { decimales: 2 })}.
            </li>
          </ul>
        </Ecuaciones>
      </Tema>

      <CalculadoraOU vidaMin={analysis.half_life_min} vidaMax={analysis.half_life_max} />
      <div>
        <Boton variante="secundario" onClick={() => irAPestana('simulacion')}>
          Ver trayectorias en 7. Simulación sintética
        </Boton>
      </div>
    </SeccionAprende>
  );
}
