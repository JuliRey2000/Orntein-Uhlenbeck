/**
 * Pestaña «7. Simulación sintética» (sección 6.3 de la especificación).
 *
 * Simula trayectorias de un proceso de Ornstein–Uhlenbeck con la transición EXACTA
 * (`POST /api/ou/simulate`) y permite generar un par SINTÉTICO cointegrado con los mismos
 * parámetros (`POST /api/data/synthetic`), que pasa a ser el par actual. Todo lo que se ve
 * aquí es SINTÉTICO: marco violeta y etiqueta permanentes; nunca modifica datos históricos.
 */
import { useEffect, useMemo, useState } from 'react';

import { Boton, Cargando, Formula, MensajeError, Seccion } from '@/components';
import { formatNumber } from '@/lib/format';
import { irAPestana } from '@/lib/pestanas';
import { useConfigEfectiva } from '@/store';

import { FormularioOU } from './FormularioOU';
import { GenerarParSintetico } from './GenerarParSintetico';
import { MarcoSintetico } from './MarcoSintetico';
import {
  PARAMETROS_INICIALES,
  peticionSimulacion,
  teoriaOU,
  validarParametros,
  type ParametrosSimulacion,
} from './modelo';
import { ResultadosSimulacion } from './ResultadosSimulacion';
import { useSimulacion } from './useSimulacion';

const num = (x: number) => formatNumber(x, { decimales: 4, minDecimales: 0 });

export default function Simulacion() {
  const [parametros, setParametros] = useState<ParametrosSimulacion>(PARAMETROS_INICIALES);
  const { resultado, cargando, error, simular } = useSimulacion();
  const { analysis } = useConfigEfectiva();
  const errores = useMemo(() => validarParametros(parametros), [parametros]);
  const valido = errores.length === 0;

  // Primera simulación con los valores iniciales al abrir la pestaña (decisión de la fase 3).
  useEffect(() => {
    void simular(PARAMETROS_INICIALES);
  }, [simular]);

  const desactualizado =
    resultado !== null &&
    JSON.stringify(peticionSimulacion(parametros)) !==
      JSON.stringify({
        lam: resultado.lam,
        mu: resultado.mu,
        sigma: resultado.sigma,
        x0: resultado.x0,
        horizon: resultado.horizon,
        n_paths: resultado.n_paths,
        seed: resultado.seed,
        paths_returned: resultado.n_paths_returned,
      });

  const teoria = valido ? teoriaOU(parametros) : null;

  return (
    <MarcoSintetico>
      <Seccion
        titulo="Un proceso que vuelve a su referencia"
        descripcion={
          <>
            <p>
              Un proceso de Ornstein–Uhlenbeck (OU) funciona como una banda elástica: cuanto más se
              aleja X de μ, más fuerte es el tirón que lo devuelve (λ), mientras un ruido aleatorio
              (σ) lo empuja en cualquier dirección. Aquí ves muchas realizaciones del mismo proceso:
              la reversión es una tendencia de la <strong>media</strong>, no una promesa para cada
              trayectoria.
            </p>
          </>
        }
      >
        <div className="space-y-2 rounded-lg border border-borde bg-superficie p-4 text-sm">
          <Formula
            bloque
            tex="dX_t = \lambda\,(\mu - X_t)\,dt + \sigma\,dW_t"
            etiqueta="d X sub t igual a lambda por mu menos X sub t, d t, más sigma d W sub t"
          />
          <p>
            La API simula con la <strong>transición exacta</strong> (no con la aproximación de
            Euler, que se degrada cuando λ es grande):
          </p>
          <Formula
            bloque
            tex="X_{t+1} = \mu + (X_t - \mu)\,e^{-\lambda} + \varepsilon_t,\qquad \varepsilon_t \sim N\!\left(0,\ \sigma_{eq}^2\,(1 - e^{-2\lambda})\right)"
          />
          {teoria && (
            <p className="text-tinta-suave">
              Ejemplo con tus parámetros: una desviación inicial X₀ − μ ={' '}
              {num(parametros.x0 - parametros.mu)} se espera que sea{' '}
              {num((parametros.x0 - parametros.mu) * teoria.b)} al día siguiente (se multiplica por
              b = e<sup>−λ</sup> = {num(teoria.b)}) y la mitad,{' '}
              {num((parametros.x0 - parametros.mu) / 2)}, al cabo de la vida media. Cada
              trayectoria, en cambio, se desvía de ese camino medio por el ruido.{' '}
              <button
                type="button"
                className="text-acento underline"
                onClick={() => irAPestana('aprende')}
              >
                Más en 9. Aprende
              </button>
            </p>
          )}
        </div>
      </Seccion>

      <Seccion
        titulo="Parámetros"
        descripcion="Elige λ, μ, σ y X₀, el horizonte, cuántas trayectorias simular y la semilla. Los campos aceptan coma o punto decimal."
      >
        <FormularioOU
          parametros={parametros}
          onCambio={(c) => setParametros((p) => ({ ...p, ...c }))}
          onSimular={() => void simular(parametros)}
          onRestablecer={() => setParametros(PARAMETROS_INICIALES)}
          cargando={cargando}
          errores={errores}
          vidaMediaMin={analysis.half_life_min}
          vidaMediaMax={analysis.half_life_max}
        />
      </Seccion>

      <Seccion
        titulo="Trayectorias simuladas"
        descripcion="Media teórica frente a media de las trayectorias, bandas condicionales y estacionarias, tiempo hasta cruzar μ y vida media teórica frente a empírica."
        acciones={
          desactualizado && valido ? (
            <Boton
              variante="primario"
              tamano="sm"
              cargando={cargando}
              onClick={() => void simular(parametros)}
            >
              Simular con los parámetros actuales
            </Boton>
          ) : undefined
        }
      >
        <MensajeError
          error={error}
          titulo="No se pudo simular"
          onReintentar={valido ? () => void simular(parametros) : undefined}
        />
        {cargando && <Cargando texto="Simulando trayectorias…" />}
        {desactualizado && !cargando && (
          <p className="text-sm text-advertencia" role="status">
            Los parámetros cambiaron desde la última simulación: lo que ves corresponde a los
            parámetros anteriores (indicados abajo). Pulsa «Simular» para actualizar.
          </p>
        )}
        {resultado ? (
          <ResultadosSimulacion sim={resultado} />
        ) : (
          !cargando &&
          !error && (
            <p className="rounded-lg border border-dashed border-borde bg-superficie px-4 py-6 text-center text-sm text-tinta-suave">
              Todavía no hay ninguna simulación. Revisa los parámetros y pulsa «Simular».
            </p>
          )
        )}
      </Seccion>

      <Seccion
        titulo="Del proceso a un par de precios"
        descripcion="¿Recupera el análisis los parámetros que elegiste si solo ve los precios? Genera un par SINTÉTICO cuyo spread es este OU y analízalo."
      >
        <GenerarParSintetico parametros={parametros} valido={valido} />
      </Seccion>
    </MarcoSintetico>
  );
}
