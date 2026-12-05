/**
 * ¿El spread se comporta como un OU? AR(1) de formación y prueba ADF (decisión O7). Si el
 * OU no es válido: aviso claro y NADA de λ, μ, σ, σ_eq, vida media ni bandas (sección 17).
 */
import { esOUValido, type OUOut } from '@/api';
import {
  Aviso,
  Dato,
  EtiquetaSintetico,
  Formula,
  ListaAvisos,
  ListaDatos,
  Seccion,
} from '@/components';
import { formatEntero, formatNumber, formatPValue } from '@/lib/format';

import { AYUDAS, TITULO_NO_ESTACIONARIO } from './textos';
import { formatEstadistico, formatValor } from './utilidades';

function tituloInvalido(status: string): string {
  if (status === 'datos_insuficientes') return 'No hay datos suficientes para ajustar un OU';
  return TITULO_NO_ESTACIONARIO;
}

function explicacionInvalido(status: string): string {
  switch (status) {
    case 'b_no_positivo':
      return 'El coeficiente b del AR(1) es menor o igual que 0: el spread no tiende a volver de forma gradual hacia un nivel, que es lo que describe un OU.';
    case 'datos_insuficientes':
      return 'Con estos datos no se puede estimar el AR(1) o la prueba de raíz unitaria (pocas observaciones, un spread casi constante o series colineales).';
    default:
      return 'Un b algo menor que 1 aparece incluso en un paseo aleatorio (sesgo de Dickey–Fuller): sin que la prueba ADF rechace la raíz unitaria no hay evidencia de que las desviaciones se corrijan.';
  }
}

export function ValidezOU({ ou, sintetico }: { ou: OUOut | null | undefined; sintetico: boolean }) {
  const valido = esOUValido(ou);
  return (
    <Seccion
      id="ou-validez"
      titulo="2. ¿El spread se comporta como un proceso de Ornstein–Uhlenbeck?"
      descripcion={
        <>
          <p>
            <strong>Intuición.</strong> Un OU es como una banda elástica: cuanto más se aleja el
            spread de su referencia, más fuerte es el tirón que lo devuelve, mientras un ruido lo
            empuja al azar. Con datos diarios se estima como un AR(1) y se exige que{' '}
            <strong>0 &lt; b &lt; 1</strong> y que la prueba de Dickey–Fuller aumentada (ADF){' '}
            <strong>rechace la raíz unitaria</strong> (decisión O7). Sobre el spread de formación es
            el mismo cálculo que Engle–Granger sin la corrección por pruebas múltiples.
          </p>
          <Formula
            bloque
            tex={String.raw`dX_t = \lambda(\mu - X_t)\,dt + \sigma\,dW_t \quad\Longrightarrow\quad X_{t+1} = a + b\,X_t + \varepsilon_t,\ \ \varepsilon_t \sim N(0, s^2),\ \ b = e^{-\lambda}`}
            etiqueta="La ecuación del OU: dX igual a lambda por mu menos X, por dt, más sigma por dW. En datos diarios equivale a un AR(1): X de mañana igual a a más b por X de hoy más un error; b es e elevado a menos lambda."
          />
        </>
      }
      acciones={sintetico ? <EtiquetaSintetico /> : undefined}
    >
      {!ou ? (
        <Aviso tono="advertencia" titulo="No se ajustó el OU">
          <p data-testid="ou-no-disponible">
            El análisis se detuvo antes de ajustar el modelo (revisa el estado del par en 3.
            Cointegración y ranking). No hay λ, μ, σ, vida media ni bandas.
          </p>
        </Aviso>
      ) : (
        <>
          {valido ? (
            <Aviso tono="info" titulo="Ajuste OU válido en la formación">
              <p data-testid="mensaje-ou">{ou.message}</p>
            </Aviso>
          ) : (
            <Aviso tono="error" titulo={tituloInvalido(ou.status)}>
              <div data-testid="ou-no-valido" className="space-y-1">
                <p>{explicacionInvalido(ou.status)}</p>
                <p data-testid="mensaje-ou">{ou.message}</p>
                <p className="font-semibold">
                  Por eso no se muestran λ, μ, σ, σ_eq, vida media, bandas, pronósticos ni z-score,
                  y la simulación de la estrategia queda bloqueada para este par.
                </p>
              </div>
            </Aviso>
          )}
          <ListaDatos>
            <Dato
              etiqueta="a (AR(1))"
              ayuda={AYUDAS.a}
              valor={formatValor(ou.a)}
              unidad={ou.a_se != null ? `EE ${formatValor(ou.a_se)}` : undefined}
            />
            <Dato
              etiqueta="b (AR(1))"
              ayuda={AYUDAS.b}
              valor={<span data-testid="valor-b">{formatValor(ou.b)}</span>}
              unidad={ou.b_se != null ? `EE ${formatValor(ou.b_se)}` : undefined}
            />
            <Dato etiqueta="s² (varianza residual)" ayuda={AYUDAS.s2} valor={formatValor(ou.s2)} />
            <Dato
              etiqueta="Transiciones"
              ayuda={AYUDAS.transiciones}
              valor={formatEntero(ou.nobs)}
            />
            <Dato
              etiqueta="Estadístico ADF"
              ayuda={AYUDAS.dfStat}
              valor={formatEstadistico(ou.df_stat)}
            />
            <Dato
              etiqueta={`Valor crítico al ${formatNumber(ou.df_alpha * 100, { decimales: 2, minDecimales: 0 })} %`}
              ayuda={AYUDAS.dfCrit}
              valor={formatEstadistico(ou.df_crit)}
            />
            <Dato etiqueta="p-value ADF" ayuda={AYUDAS.dfP} valor={formatPValue(ou.df_pvalue)} />
            <Dato etiqueta="Rezagos (AIC)" ayuda={AYUDAS.dfLags} valor={formatEntero(ou.df_lags)} />
          </ListaDatos>
          <p className="text-xs text-tinta-suave">
            {ou.df_estimated_residual
              ? 'Valores críticos de Engle–Granger (residuo estimado con estos mismos datos, N = 2).'
              : 'Valores críticos de una serie observada (N = 1).'}
            {ou.near_unit_root &&
              ' b está entre 0 y 1, pero no se distingue estadísticamente de 1.'}
          </p>
          <ListaAvisos avisos={ou.warnings} titulo="Avisos del ajuste" />
        </>
      )}
    </Seccion>
  );
}
