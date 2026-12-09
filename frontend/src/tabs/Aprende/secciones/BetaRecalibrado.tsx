import { EtiquetaSintetico, TablaDatos } from '@/components';
import { formatEntero, formatNumber } from '@/lib/format';

import { Cuidado, Ecuaciones, Ejemplo, Intuicion, Tema } from '../Bloques';
import {
  derivaBetaFijo,
  FRECUENCIA_RECALIBRACION as CADA,
  POTENCIA_TRAMOS,
  sigmaEq,
  VENTANA_RECALIBRACION as VENTANA,
  type FilaPotenciaTramo,
} from '../ejemplos';
import { SeccionAprende } from '../SeccionAprende';

/** Texto obligatorio de la recalibración (C.5; MATEMATICAS §10.1). */
const TEXTO_NO_ES_UN_OU =
  `Con β recalibrado, el spread se redefine cada ${formatEntero(CADA)} días: X_t = f(y_t) − α_k − ` +
  'β_k·f(x_t). Cada tramo tiene su propio OU (μ_k, σ_eq,k, λ_k), así que la serie completa no es ' +
  'un único proceso OU de parámetros constantes: la vida media, las bandas y σ_eq de la pestaña 4 ' +
  'se refieren al spread con β fijo de formación. Recalibrar adapta β a lo que pase, también a una ' +
  'relación que se está rompiendo, y cada ajuste paga costes de rebalanceo.';

/** Texto obligatorio de potencia de la ventana de cada recalibración (C.5; MATEMATICAS §10.2). */
const TEXTO_POTENCIA =
  `Potencia. Cada β de la recalibración se estima con las ${formatEntero(VENTANA)} observaciones ` +
  'anteriores a su tramo de recalibración. Con tan pocas, la prueba ADF tiene poca potencia: con ' +
  'un OU verdadero de vida media de 14 días, rechaza la raíz unitaria solo en un tercio de las ' +
  'ventanas de 252. Por eso un tramo de recalibración solo exige 0 < b̂ < 1 y el ADF de su ' +
  'ventana se muestra sin decidir. La otra cara: un tramo de recalibración válido no prueba que ' +
  'la relación siga viva. Con una relación rota, casi todos los tramos de recalibración siguen ' +
  'teniendo 0 < b̂ < 1. La evidencia de cointegración del par es la de la formación; la ' +
  'recalibración no la renueva.';

const f2 = (x: number) => formatNumber(x, 2);

/** «9. Aprende»: recalibración móvil de β, rebalanceos y potencia de la ventana de cada recalibración. */
export function BetaRecalibrado() {
  const se = sigmaEq(0.1, 0.004);
  const diez = derivaBetaFijo(0.4, 0.1, se);
  const cinco = derivaBetaFijo(0.4, 0.05, se);
  const fila252 = POTENCIA_TRAMOS.find((f) => f.lam === 0.05 && f.ventana === 252)!;
  const fila504 = POTENCIA_TRAMOS.find((f) => f.lam === 0.05 && f.ventana === 504)!;

  return (
    <SeccionAprende
      id="aprende-beta"
      descripcion="Opción del backtest de validación y prueba (5. Estrategia): volver a estimar α, β y el OU cada cierto tiempo con datos pasados. Adapta β a un cambio, pero el spread deja de ser un único OU."
    >
      <Tema titulo="Spread recalibrado: por qué no es un único OU">
        <Intuicion>
          <p>
            Con β fijo, el spread de validación y prueba sigue la misma fórmula que en formación, y
            z mide distancias en unidades de un único OU. Si β se recalibra cada{' '}
            {formatEntero(CADA)} días, cada tramo tiene su propio spread y su propio OU. La serie
            que resulta de pegar los tramos no tiene una vida media, unas bandas ni una σ_eq únicas:
            cada tramo trae las suyas.
          </p>
        </Intuicion>
        <Ecuaciones
          formulas={[
            {
              tex: 't_k = \\text{último día de formación} + k\\cdot c\\qquad(c = \\text{«cada»} = 21)',
              etiqueta:
                'La recalibración k es el último día de formación más k veces c, donde c es «Recalibrar cada», 21 por defecto',
            },
            {
              tex: '\\text{MCO de } f(y) \\text{ sobre } f(x) \\text{ en } [t_k - w + 1,\\ t_k] \\;\\Rightarrow\\; \\alpha_k,\\ \\beta_k;\\quad \\text{OU del residuo} \\Rightarrow \\hat b_k,\\ \\mu_k,\\ \\sigma_{eq,k},\\ \\lambda_k\\quad (w = 252)',
            },
            {
              tex: 't_k < t \\le t_{k+1}:\\quad X_t = f(y_t) - \\alpha_k - \\beta_k f(x_t),\\qquad z_t = \\frac{X_t - \\mu_k}{\\sigma_{eq,k}}',
              etiqueta:
                'Entre la recalibración k y la siguiente, el spread usa alfa k y beta k, y su z usa mu k y sigma eq k',
            },
            {
              tex: 'q_x^{*} = -\\beta_k\\, q_y\\, \\frac{P_y}{P_x}\\ \\ (\\text{log}),\\qquad q_x^{*} = -\\beta_k\\, q_y\\ \\ (\\text{precios})',
              etiqueta:
                'Rebalanceo: la nueva cantidad de x es menos beta k por la cantidad de y (por P y entre P x con spread logarítmico)',
            },
          ]}
        >
          <ul className="list-disc space-y-1 pl-5">
            <li>
              f = ln con spread logarítmico e identidad con spread en precios. Los parámetros del
              tramo k solo usan datos ≤ t_k y se aplican desde t_k + 1: no hay información futura.
            </li>
            <li>
              z salta en los cambios de tramo aunque los precios no se muevan, porque cambian α_k,
              β_k, μ_k y σ_eq,k.
            </li>
            <li>
              Con una posición abierta, al cierre del primer día de un tramo nuevo (t_k + 1) se
              decide el ajuste, que se ejecuta al cierre siguiente, como toda orden del backtest
              (rebalanceo): se mantiene q_y, la pierna dependiente, y la pierna x va al β nuevo. Ese
              primer día, z ya usa β_k pero la cobertura sigue siendo la del tramo anterior: un día
              de retraso, sin información futura. Cada ajuste paga comisión y slippage sobre |Δq_x|
              · P_x.
            </li>
          </ul>
          <p className="font-medium" data-testid="aprende-beta-texto">
            {TEXTO_NO_ES_UN_OU}
          </p>
        </Ecuaciones>
        <Ejemplo titulo="SINT-RUP: β pasa de 1,0 a 1,4 dentro de la validación">
          <p className="flex flex-wrap items-center gap-1.5">
            <EtiquetaSintetico tamano="sm" />
            <span>
              Datos simulados, no históricos: λ = 0,1 y σ = 0,004, así que σ_eq = 0,004/√0,2 ≈{' '}
              {formatNumber(se, 4)}. El cambio ocurre el 2022-04-25, cuando faltan 75 de las 300
              sesiones de la validación. Todas las cifras son de la validación.
            </span>
          </p>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <strong>β fijo</strong> (1,0014, estimado en formación): tras el cambio, el spread
              acumula 0,4·Δln x. Un movimiento de x del 10 % añade 0,4·ln 1,1 ={' '}
              {formatNumber(diez.anadido, 4)}, unas {f2(diez.sigmas)} σ_eq (por encima del stop de
              3,5); uno del 5 % añade {formatNumber(cinco.anadido, 4)}, unas {f2(cinco.sigmas)}{' '}
              σ_eq. El |z| máximo es 3,68 y una de las 5 operaciones termina por el stop en z.
            </li>
            <li>
              <strong>β recalibrado</strong> (ventana {formatEntero(VENTANA)}, cada{' '}
              {formatEntero(CADA)}): 15 tramos, todos válidos, con β_k entre 0,95 y 1,07, σ_eq,k
              entre 0,0080 y 0,0099 y vida media entre 5,4 y 7,6 días: 15 OU distintos, no uno. β_k
              solo empieza a subir en el último tramo (1,07), porque su ventana tiene 69 de sus 252
              observaciones después del cambio: la ventana tarda meses en llenarse de datos
              posteriores. El |z| máximo es 3,61 y también una operación termina por el stop en z.
            </li>
          </ul>
          <p>
            En esta validación los dos modos casi no se distinguen, y la prueba no sirve para
            desempatar: se evalúa una sola vez, en un estudio, con el modo elegido antes de verla.
            Ejecutar la prueba del mismo par y periodo con β fijo y después con β recalibrado marca
            el segundo estudio como «prueba contaminada». Es un cambio de β limpio en datos
            simulados. Con datos reales, recalibrar también se adapta a una relación que se está
            rompiendo.
          </p>
        </Ejemplo>
        <Cuidado>
          <p>
            Cada recalibración con una posición abierta paga costes de rebalanceo, que se muestran
            aparte para comparar β fijo y recalibrado. La recalibración no se combina con el z móvil
            (cada tramo ya define su escala) ni con el avance por ventanas (que ya re-estima β en
            cada ventana).
          </p>
        </Cuidado>
      </Tema>

      <Tema titulo="Potencia de la ventana de 252 observaciones de cada recalibración">
        <Intuicion>
          <p>
            Un OU verdadero con vida media de 14 días, observado durante 252 días, no siempre parece
            estacionario: la prueba ADF necesita muestras largas para distinguir una reversión lenta
            de un paseo aleatorio. Si cada tramo tuviera que pasar la regla de validez del OU
            completa (0 &lt; b̂ &lt; 1 y la ADF rechaza), un par cointegrado de verdad perdería
            muchos tramos por falta de potencia, y se leería como una ruptura.
          </p>
        </Intuicion>
        <Ecuaciones
          formulas={[
            {
              tex: '\\text{tramo válido} \\iff \\text{datos suficientes y } 0 < \\hat b_k < 1',
              etiqueta:
                'Un tramo es válido si y solo si hay datos suficientes y b gorro k está entre 0 y 1',
            },
          ]}
        >
          <ul className="list-disc space-y-1 pl-5">
            <li>El ADF del residuo del tramo se calcula y se informa, pero NO decide.</li>
            <li>Una vida media del tramo fuera de [1, 126] se marca, pero NO invalida.</li>
            <li>
              El permiso para operar es el de la formación (la regla de validez del OU completa).
            </li>
            <li>
              Un tramo no válido cierra la posición y no deja entrar (salida «recalibración de β»).
            </li>
          </ul>
        </Ecuaciones>
        <Ejemplo titulo="300 réplicas simuladas por fila (semilla 20261206)">
          <TablaDatos<FilaPotenciaTramo>
            titulo="Fracción de tramos válidos según la regla"
            densa
            filas={POTENCIA_TRAMOS}
            claveFila={(f) => `${f.lam}-${f.ventana}`}
            columnas={[
              {
                clave: 'lam',
                titulo: 'λ verdadero',
                numerica: true,
                valor: (f) => formatNumber(f.lam, { decimales: 2, minDecimales: 0 }),
              },
              {
                clave: 'vida',
                titulo: 'Vida media',
                valor: (f) =>
                  f.vidaMedia === null ? 'sin reversión' : `${formatNumber(f.vidaMedia, 1)} d`,
              },
              {
                clave: 'ventana',
                titulo: 'Ventana',
                numerica: true,
                valor: (f) => formatEntero(f.ventana),
              },
              {
                clave: 'o7',
                titulo: 'Regla completa (la ADF rechaza)',
                numerica: true,
                valor: (f) => f2(f.o7),
              },
              { clave: 'valida', titulo: '0 < b̂ < 1', numerica: true, valor: (f) => f2(f.valida) },
              {
                clave: 'vm',
                titulo: '0 < b̂ < 1 y vida media en [1, 126]',
                numerica: true,
                valor: (f) => f2(f.validaVidaMedia),
              },
            ]}
          />
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <strong>La regla completa filtra por potencia:</strong> con λ = 0,05 y 252
              observaciones, solo el {formatNumber(fila252.o7 * 100, 0)} % de los tramos de un OU
              verdadero lo pasaría (un tercio).
            </li>
            <li data-testid="aprende-beta-ventana-larga">
              <strong>Con una ventana más larga, el ADF gana potencia:</strong> con λ = 0,05 y 504
              observaciones, el {formatNumber(fila504.o7 * 100, 0)} % de los tramos la pasaría. Por
              eso, con una ventana de más de 252 observaciones, la nota de potencia de las pestañas
              «5. Estrategia» y «6. Backtest y riesgo» ya no dice «con tan pocas»; la regla del
              tramo no cambia.
            </li>
            <li>
              <strong>0 &lt; b̂ &lt; 1 no inventa rupturas:</strong> el 100 % de los tramos de un OU
              verdadero es válido en todas las filas.
            </li>
            <li>
              <strong>Pero tampoco las detecta:</strong> sin reversión (una relación rota), el 99 %
              de los tramos sigue teniendo 0 &lt; b̂ &lt; 1.
            </li>
          </ul>
          <p className="font-medium" data-testid="aprende-beta-potencia">
            {TEXTO_POTENCIA}
          </p>
        </Ejemplo>
        <Cuidado>
          <p>
            Un tramo de recalibración válido no prueba que la relación siga viva. La evidencia de
            cointegración del par es la de la formación; la recalibración no la renueva.
          </p>
        </Cuidado>
      </Tema>
    </SeccionAprende>
  );
}
