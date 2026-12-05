import { useId } from 'react';

import type { Cause, PairStatus } from '@/api/schema';
import { cx } from '@/lib/cx';
import { CODIGOS_QUE_BLOQUEAN_ESTRATEGIA, ESTADOS_PAR, tituloCausa } from '@/lib/estados';

import { EstadoPar } from './EstadoPar';

/**
 * Lo que necesita el panel. Lo cumplen `PairAnalysisOut`, `BacktestOut` y `CompareItem`.
 */
export interface DatosDescarte {
  status?: PairStatus | null;
  discard_reasons?: Cause[];
  strategy_allowed?: boolean;
  illustrative_only?: boolean;
  illustrative_reasons?: string[];
  blocked_reason?: string | null;
}

/**
 * Panel «¿Por qué se descartó este par?» (sección 11, A1, O5a): el estado y TODAS las
 * razones concretas de descarte que da la API, cuáles bloquean la simulación, y si el
 * resultado de la estrategia es solo ilustrativo. La App lo muestra en el lateral
 * cuando hay un análisis; una pestaña puede reutilizarlo (p. ej. para una fila de una
 * comparación).
 */
export function PanelDescarte({
  datos,
  desactualizado = false,
  titulo = '¿Por qué se descartó este par?',
  className,
}: {
  datos: DatosDescarte;
  /** Muestra que la estrategia o los costes cambiaron después del análisis. */
  desactualizado?: boolean;
  titulo?: string;
  className?: string;
}) {
  const idTitulo = useId();
  const razones = datos.discard_reasons ?? [];
  const bloquean = razones.filter((r) => CODIGOS_QUE_BLOQUEAN_ESTRATEGIA.has(r.code));
  return (
    <section
      aria-labelledby={idTitulo}
      data-testid="panel-descarte"
      className={cx('space-y-3 text-sm', className)}
    >
      <h2 id={idTitulo} className="text-base font-bold">
        {titulo}
      </h2>
      <EstadoPar estado={datos.status} compacto />

      {desactualizado && (
        <p className="rounded border border-advertencia-borde bg-advertencia-fondo px-2 py-1 text-advertencia">
          La estrategia o los costes cambiaron después del análisis: vuelve a analizar el par para
          actualizar las razones que dependen de la simulación.
        </p>
      )}

      {razones.length === 0 ? (
        <p className="text-tinta-suave">
          Con esta configuración no aparece ninguna razón de descarte. Esto describe solo la ventana
          evaluada (formación): no garantiza que la relación se mantenga fuera de ella.
        </p>
      ) : (
        <>
          <p className="text-tinta-suave">
            {razones.length === 1 ? '1 razón' : `${razones.length} razones`} con esta configuración
            {bloquean.length > 0 &&
              ` (${bloquean.length === 1 ? '1 bloquea' : `${bloquean.length} bloquean`} la simulación)`}
            :
          </p>
          <ol className="space-y-2">
            {razones.map((r, i) => (
              <li
                key={`${r.code}-${i}`}
                data-codigo={r.code}
                className="rounded-md border border-borde-suave bg-superficie p-2"
              >
                <p className="font-semibold">
                  {r.status && (
                    <span
                      aria-label={ESTADOS_PAR[r.status].texto}
                      title={ESTADOS_PAR[r.status].texto}
                    >
                      {ESTADOS_PAR[r.status].icono}{' '}
                    </span>
                  )}
                  {tituloCausa(r.code)}
                </p>
                {CODIGOS_QUE_BLOQUEAN_ESTRATEGIA.has(r.code) && (
                  <p className="mt-0.5 inline-block rounded bg-bloqueo-fondo px-1.5 text-xs font-semibold text-bloqueo">
                    Bloquea la simulación
                  </p>
                )}
                <p className="mt-1 text-tinta-suave">{r.message}</p>
              </li>
            ))}
          </ol>
        </>
      )}

      {datos.strategy_allowed !== undefined && (
        <p
          className={cx(
            'rounded-md border px-2 py-1.5',
            datos.strategy_allowed
              ? datos.illustrative_only
                ? 'border-advertencia-borde bg-advertencia-fondo text-advertencia'
                : 'border-borde bg-superficie text-tinta'
              : 'border-bloqueo-borde bg-bloqueo-fondo text-bloqueo',
          )}
        >
          <strong>Simulación de la estrategia: </strong>
          {datos.strategy_allowed
            ? datos.illustrative_only
              ? 'permitida, pero el resultado es solo ilustrativo.'
              : 'permitida.'
            : (datos.blocked_reason ?? 'bloqueada para este par.')}
        </p>
      )}
    </section>
  );
}
