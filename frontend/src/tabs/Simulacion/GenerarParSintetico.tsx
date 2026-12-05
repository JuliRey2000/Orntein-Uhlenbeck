import { useState } from 'react';

import {
  Aviso,
  Boton,
  DialogoConfirmacion,
  EstadoPar,
  EtiquetaSintetico,
  MensajeError,
  TablaDatos,
  Tarjeta,
} from '@/components';
import { esOUValido } from '@/api';
import { formatCobertura, formatDias, formatEntero, formatNumber } from '@/lib/format';
import { irAPestana } from '@/lib/pestanas';
import { selectAnalisisPar, selectEtiquetaPar, useLab, useOperacion, useShallow } from '@/store';

import { peticionParSintetico, teoriaOU, type ParametrosSimulacion } from './modelo';
import {
  comparacionGeneradorEstimado,
  escenarioConOU,
  numeroDe,
  type FilaComparacion,
} from './par';

const num = (x: number | null | undefined) => formatNumber(x, { decimales: 4, minDecimales: 0 });

/**
 * Botón «Generar un par sintético cointegrado con estos parámetros» (sección 6.3): crea un
 * par SINTÉTICO cuyo spread es un OU con los λ, μ, σ y X₀ de la simulación y lo deja como
 * par actual. Después permite analizarlo y comparar lo que se estima con lo que se generó.
 */
export function GenerarParSintetico({
  parametros,
  valido,
}: {
  parametros: ParametrosSimulacion;
  /** False si los parámetros no son válidos (el botón se deshabilita). */
  valido: boolean;
}) {
  const generar = useLab((s) => s.generarSintetico);
  const analizar = useLab((s) => s.analizar);
  const sintetico = useLab((s) => s.sintetico);
  const etiquetaPar = useLab(selectEtiquetaPar);
  const analisisPar = useLab(selectAnalisisPar);
  const desactualizado = useLab((s) => s.analisisDesactualizado);
  const { serieA, serieB } = useLab(
    useShallow((s) => ({ serieA: s.series.a, serieB: s.series.b })),
  );
  const opSintetico = useOperacion('sintetico');
  const opAnalizar = useOperacion('analizar');

  const esParActual =
    sintetico !== null &&
    serieA?.snapshot_id === sintetico.a.snapshot_id &&
    serieB?.snapshot_id === sintetico.b.snapshot_id;

  /** Par que se sustituiría (mientras el diálogo de confirmación está abierto). */
  const [confirmando, setConfirmando] = useState<string | null>(null);

  async function generarAhora() {
    setConfirmando(null);
    await generar(peticionParSintetico(parametros));
  }

  function alGenerar() {
    // Sustituir un par descarta su análisis y su backtest: se pide confirmación.
    if (etiquetaPar !== '') setConfirmando(etiquetaPar);
    else void generarAhora();
  }

  const params = sintetico?.params ?? {};
  const conOU = sintetico !== null && escenarioConOU(sintetico.scenario);
  const filas: FilaComparacion[] =
    esParActual && analisisPar ? comparacionGeneradorEstimado(params, analisisPar.ou) : [];

  return (
    <Tarjeta
      titulo="Generar un par sintético cointegrado con estos parámetros"
      ayuda="Crea dos series SINTÉTICAS: log A = α + β·log B + X, donde X es un OU con estos λ, μ, σ y X₀ y log B es un paseo aleatorio. El par queda en la caché con su instantánea y pasa a ser el par actual."
    >
      <div className="space-y-3">
        <p className="text-sm text-tinta-suave">
          Sirve para comprobar si el laboratorio recupera, a partir de precios, los parámetros que
          tú elegiste. El spread del par es <strong>logarítmico</strong>: μ y σ se leen en
          log-puntos (0,01 ≈ 1 %). El resto (número de observaciones, fecha inicial, α, β y la serie
          B) toma los valores por defecto del generador, y la semilla es la de la simulación.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Boton
            variante="primario"
            cargando={opSintetico.cargando}
            disabled={!valido}
            onClick={alGenerar}
          >
            Generar un par sintético cointegrado con estos parámetros
          </Boton>
          {confirmando !== null && (
            <DialogoConfirmacion
              titulo="¿Sustituir el par actual?"
              textoConfirmar="Generar el par sintético"
              onConfirmar={() => void generarAhora()}
              onCancelar={() => setConfirmando(null)}
              testId="confirmar-par-sintetico"
            >
              <p>
                Generar el par sintético sustituye el par actual ({confirmando}) y descarta su
                análisis y su backtest.
              </p>
              <p>Los datos guardados en la caché, históricos o sintéticos, no se modifican.</p>
            </DialogoConfirmacion>
          )}
          {!valido && (
            <span className="text-xs text-tinta-suave">Corrige antes los parámetros.</span>
          )}
        </div>
        <MensajeError error={opSintetico.error} titulo="No se pudo generar el par sintético" />

        {esParActual && sintetico && (
          <div
            className="space-y-3 rounded-md border border-sintetico-borde bg-superficie p-3"
            data-testid="par-generado"
          >
            <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
              <EtiquetaSintetico tamano="sm" /> Par actual: {sintetico.a.asset.symbol} /{' '}
              {sintetico.b.asset.symbol}
            </p>
            <ul className="space-y-1 text-sm">
              <li>
                <span className="text-tinta-suave">Escenario:</span> {sintetico.scenario_label}
              </li>
              <li>
                <span className="text-tinta-suave">Cobertura:</span> {formatCobertura(sintetico.a)}
              </li>
              {conOU ? (
                <li>
                  <span className="text-tinta-suave">Spread generado:</span> λ ={' '}
                  {num(numeroDe(params, 'ou_lambda'))} · μ = {num(numeroDe(params, 'ou_mu'))} · σ ={' '}
                  {num(numeroDe(params, 'ou_sigma'))} · X₀ = {num(numeroDe(params, 'x0'))} · α ={' '}
                  {num(numeroDe(params, 'alpha'))} · β = {num(numeroDe(params, 'beta'))} · semilla{' '}
                  {formatEntero(numeroDe(params, 'seed'))}
                </li>
              ) : (
                <li data-testid="sin-spread-ou">
                  Este escenario no genera el spread con un OU: no hay λ, μ ni σ del generador con
                  los que comparar. Para comparar, genera el par con el botón de arriba.
                </li>
              )}
            </ul>
            <p className="text-xs text-tinta-suave">{sintetico.note}</p>

            {!analisisPar && (
              <div className="flex flex-wrap items-center gap-2">
                <Boton
                  variante="primario"
                  cargando={opAnalizar.cargando}
                  onClick={() => void analizar()}
                >
                  Analizar el par ahora
                </Boton>
                <Boton variante="sutil" onClick={() => irAPestana('universo')}>
                  Ver sus fichas en 1. Universo y datos
                </Boton>
              </div>
            )}
            <MensajeError
              error={opAnalizar.error}
              titulo="No se pudo analizar el par"
              onReintentar={() => void analizar()}
            />

            {analisisPar && (
              <div className="space-y-3" data-testid="comparacion-generador">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-semibold">Resultado del análisis:</span>
                  <EstadoPar estado={analisisPar.status} compacto />
                  {desactualizado && (
                    <span className="text-xs text-advertencia">
                      (la estrategia o los costes cambiaron después del análisis)
                    </span>
                  )}
                </div>
                {esOUValido(analisisPar.ou) && conOU ? (
                  <>
                    <TablaDatos
                      titulo="Lo que generaste frente a lo que se estima en la formación"
                      densa
                      filas={filas}
                      claveFila={(f) => f.clave}
                      columnas={[
                        { clave: 'p', titulo: 'Parámetro', valor: (f) => f.etiqueta },
                        {
                          clave: 'g',
                          titulo: 'En el generador',
                          numerica: true,
                          valor: (f) => (f.dias ? formatDias(f.generador) : num(f.generador)),
                        },
                        {
                          clave: 'e',
                          titulo: 'Estimado (formación)',
                          numerica: true,
                          valor: (f) => (f.dias ? formatDias(f.estimado) : num(f.estimado)),
                        },
                      ]}
                    />
                    <p className="text-xs text-tinta-suave">
                      El análisis estima solo con la formación (el 60 % inicial) y con la dirección
                      que eligió Engle–Granger (variable dependiente:{' '}
                      {analisisPar.dependent_symbol ?? analisisPar.symbol_a}). Las diferencias son
                      error de estimación: λ es el parámetro más difícil de estimar. El μ del
                      generador queda dentro de la α estimada (el residuo de formación tiene media
                      cero), por eso la μ estimada sale ≈ 0: es la consistencia α–μ.
                    </p>
                  </>
                ) : !esOUValido(analisisPar.ou) ? (
                  <Aviso tono="advertencia" titulo="El OU estimado no es válido">
                    <p>{analisisPar.ou?.message}</p>
                    <p className="mt-1">
                      Por eso no se muestran λ, μ, σ_eq ni la vida media estimados.
                      {conOU &&
                        ' Con una reversión muy lenta o muy rápida, o con poco ruido frente a B, los precios pueden no dejar ver el OU que generaste.'}
                    </p>
                  </Aviso>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <Boton variante="secundario" onClick={() => irAPestana('cointegracion')}>
                    Ver las pruebas en 3. Cointegración y ranking
                  </Boton>
                  <Boton variante="secundario" onClick={() => irAPestana('spread-ou')}>
                    Ver el spread en 4. Spread y modelo OU
                  </Boton>
                </div>
              </div>
            )}
          </div>
        )}
        {!esParActual && valido && (
          <p className="text-xs text-tinta-suave">
            Con estos parámetros, la vida media del spread generado sería de{' '}
            {formatDias(teoriaOU(parametros).vidaMedia)}.
          </p>
        )}
      </div>
    </Tarjeta>
  );
}
