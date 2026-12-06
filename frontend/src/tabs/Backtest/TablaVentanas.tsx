/**
 * Tabla de las ventanas del avance por ventanas (walk-forward, B.2): para cada ventana k, su
 * ventana de estimación y su tramo de evaluación (las etiquetas del servidor; nunca
 * «prueba»), el dependiente y el independiente (la dirección puede cambiar entre ventanas), el
 * estado con m = 2, α y β, la vida media SOLO si el OU es válido (§17), si operó y por qué no,
 * y el resultado del tramo.
 *
 * Las ventanas sin operar se listan además debajo, siempre visibles, con su causa completa.
 */
import type { WalkForwardWindowOut } from '@/api';
import { Aviso, EstadoPar, ListaAvisos, TablaDatos } from '@/components';
import { ETIQUETAS_DIRECCION, tituloCausa } from '@/lib/estados';
import {
  formatDecimal,
  formatEntero,
  formatMoneda,
  formatNumber,
  formatPValue,
  formatRangoFechas,
} from '@/lib/format';

import { cambiaDireccion, textoOpero, textoVidaMedia } from './fase4';
import { AYUDAS_AVANCE } from './textos';

const coef = (x: number | null | undefined) => formatNumber(x, { decimales: 4, minDecimales: 2 });

export function TablaVentanas({
  ventanas,
  moneda,
  unidadTiempo,
}: {
  ventanas: readonly WalkForwardWindowOut[];
  moneda: string | null;
  /** Unidad de la vida media (`time_unit` del resultado), p. ej. «día de negociación». */
  unidadTiempo?: string;
}) {
  const sinOperar = ventanas.filter((w) => !w.traded);
  const cambios = ventanas.filter((_, i) => cambiaDireccion(ventanas, i)).length;

  return (
    <div className="space-y-3" data-testid="tabla-ventanas">
      <p className="text-xs text-tinta-suave">{AYUDAS_AVANCE.direccion}</p>
      {cambios > 0 && (
        <p className="text-sm" data-testid="cambios-direccion">
          La dirección cambió en {formatEntero(cambios)} {cambios === 1 ? 'ventana' : 'ventanas'}{' '}
          respecto a la anterior (marca «cambia»).
        </p>
      )}
      <TablaDatos
        titulo="Ventanas del avance: estimación, tramo de evaluación, dirección y resultado"
        filas={ventanas}
        claveFila={(w) => String(w.k)}
        densa
        columnas={[
          {
            clave: 'k',
            titulo: 'k',
            numerica: true,
            valor: (w) => formatEntero(w.k),
          },
          {
            clave: 'estimacion',
            titulo: 'Ventana de estimación',
            ayuda: AYUDAS_AVANCE.estimacion,
            className: 'min-w-[11rem]',
            valor: (w) => (
              <span className="block">
                <span className="font-medium" data-testid={`etiqueta-estimacion-${w.k}`}>
                  {w.estimation_label}
                </span>
                <span className="block text-xs text-tinta-suave">
                  {formatRangoFechas(w.estimation_start, w.estimation_end)} ·{' '}
                  {formatEntero(w.n_estimation)} obs.
                </span>
              </span>
            ),
          },
          {
            clave: 'evaluacion',
            titulo: 'Tramo de evaluación',
            ayuda: AYUDAS_AVANCE.evaluacion,
            className: 'min-w-[11rem]',
            valor: (w) => (
              <span className="block">
                <span className="font-medium" data-testid={`etiqueta-tramo-${w.k}`}>
                  {w.evaluation_label}
                </span>
                <span className="block text-xs text-tinta-suave">
                  {formatRangoFechas(w.evaluation_start, w.evaluation_end)} ·{' '}
                  {formatEntero(w.n_evaluation)} obs.
                </span>
              </span>
            ),
          },
          {
            clave: 'dependiente',
            titulo: 'Dependiente (y)',
            ayuda:
              'Activo y de la regresión de esta ventana: la dirección se elige de nuevo en cada una.',
            className: 'min-w-[9rem]',
            valor: (w, i) => (
              <span className="block" data-testid={`dependiente-${w.k}`}>
                {w.dependent ?? '—'}
                {cambiaDireccion(ventanas, i) && (
                  <span
                    className="ml-1 inline-block rounded border border-advertencia-borde bg-advertencia-fondo px-1 text-xs font-medium text-advertencia"
                    title={`La dirección cambia respecto a la ventana ${w.k - 1}`}
                  >
                    cambia
                  </span>
                )}
                {w.direction && (
                  <span className="block text-xs text-tinta-suave">
                    {ETIQUETAS_DIRECCION[w.direction]}
                  </span>
                )}
              </span>
            ),
          },
          {
            clave: 'independiente',
            titulo: 'Independiente (x)',
            ayuda: 'Activo x de la regresión de esta ventana.',
            className: 'min-w-[8rem]',
            valor: (w) => <span data-testid={`independiente-${w.k}`}>{w.independent ?? '—'}</span>,
          },
          {
            clave: 'estado',
            titulo: 'Estado (m = 2)',
            ayuda: AYUDAS_AVANCE.ilustrativa,
            className: 'min-w-[10rem]',
            valor: (w) => (
              <span className="block">
                <EstadoPar estado={w.status} compacto />
                {w.illustrative && w.traded && (
                  <span className="block text-xs text-tinta-suave">ilustrativa</span>
                )}
              </span>
            ),
          },
          {
            clave: 'p',
            titulo: 'p EG ajustado',
            numerica: true,
            ayuda:
              'p-value de Engle–Granger en la dirección elegida, ajustado por las dos direcciones del par (m = 2), con solo las 504 observaciones de la ventana.',
            valor: (w) => formatPValue(w.eg_p_adjusted),
          },
          {
            clave: 'beta',
            titulo: 'β',
            numerica: true,
            ayuda:
              'β de la MCO de la ventana. Si la dirección cambia, β pasa a medir la otra regresión: no se compara entre ventanas con dependientes distintos.',
            valor: (w) => coef(w.beta),
          },
          {
            clave: 'vida',
            titulo: 'Vida media',
            numerica: true,
            ayuda:
              'Solo si el OU de la ventana es válido; si no, no hay vida media ni bandas (y la ventana no opera).',
            valor: (w) => (
              <span data-testid={`vida-media-${w.k}`}>{textoVidaMedia(w, unidadTiempo)}</span>
            ),
          },
          {
            clave: 'opero',
            titulo: '¿Operó?',
            ayuda: AYUDAS_AVANCE.sinOperar,
            className: 'min-w-[10rem]',
            valor: (w) => <span data-testid={`opero-${w.k}`}>{textoOpero(w)}</span>,
          },
          {
            clave: 'n',
            titulo: 'Operaciones',
            numerica: true,
            ayuda: 'Operaciones del tramo; entre paréntesis, las cerradas por fin de ventana.',
            valor: (w) =>
              w.n_end_of_window_exits > 0
                ? `${formatEntero(w.n_trades)} (${formatEntero(w.n_end_of_window_exits)} fin de ventana)`
                : formatEntero(w.n_trades),
          },
          {
            clave: 'neto',
            titulo: 'PnL neto',
            numerica: true,
            valor: (w) => formatMoneda(w.net_pnl, moneda, { signo: true }),
          },
          {
            clave: 'costes',
            titulo: 'Costes',
            numerica: true,
            valor: (w) => formatMoneda(w.total_costs, moneda),
          },
          {
            clave: 'sharpe',
            titulo: 'Sharpe del tramo',
            numerica: true,
            ayuda:
              'Sharpe del tramo con sus propias métricas (capital que evoluciona desde el inicial). Con menos de 10 operaciones, muestra insuficiente.',
            valor: (w) => (w.metrics ? formatDecimal(w.metrics.sharpe, 2) : '—'),
          },
          {
            clave: 'muestra',
            titulo: 'Muestra',
            valor: (w) =>
              !w.traded ? '—' : w.insufficient_sample ? 'insuficiente (< 10 op.)' : 'suficiente',
          },
        ]}
      />

      {sinOperar.length > 0 && (
        <Aviso
          tono="info"
          titulo={`${formatEntero(sinOperar.length)} de ${formatEntero(ventanas.length)} ${
            ventanas.length === 1 ? 'ventana' : 'ventanas'
          } sin operar`}
        >
          <ul className="space-y-2" data-testid="ventanas-sin-operar">
            {sinOperar.map((w) => (
              <li key={w.k} data-testid={`ventana-sin-operar-${w.k}`}>
                <p className="font-medium">
                  {w.estimation_label} → {w.evaluation_label} (
                  {formatRangoFechas(w.evaluation_start, w.evaluation_end)}):{' '}
                  {w.not_traded_code ? tituloCausa(w.not_traded_code) : 'sin operar'}.
                </p>
                {w.not_traded_reason && (
                  <p className="text-xs text-tinta-suave">{w.not_traded_reason}</p>
                )}
                <p className="text-xs text-tinta-suave">
                  Su tramo aporta {formatEntero(w.n_evaluation)} días con PnL 0. Sin OU válido no se
                  muestran vida media ni bandas.
                </p>
              </li>
            ))}
          </ul>
        </Aviso>
      )}

      <div className="space-y-2">
        {ventanas.map((w) => (
          <DetalleVentana key={w.k} w={w} moneda={moneda} unidadTiempo={unidadTiempo} />
        ))}
      </div>
    </div>
  );
}

/** Detalle plegable de una ventana: causas, parámetros estimados y avisos. */
function DetalleVentana({
  w,
  moneda,
  unidadTiempo,
}: {
  w: WalkForwardWindowOut;
  moneda: string | null;
  unidadTiempo?: string;
}) {
  const causas = w.causes ?? [];
  return (
    <details
      className="rounded-md border border-borde-suave px-3 py-2 text-sm"
      data-testid={`detalle-ventana-${w.k}`}
    >
      <summary className="cursor-pointer font-medium">
        Detalle de la ventana {formatEntero(w.k)} ({w.dependent ?? '—'} sobre {w.independent ?? '—'}
        ; {w.traded ? 'operó' : 'sin operar'})
      </summary>
      <div className="mt-2 space-y-2">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4">
          <div>
            <dt className="text-xs text-tinta-suave">p EG original</dt>
            <dd className="tabular-nums">{formatPValue(w.eg_p_raw)}</dd>
          </div>
          <div>
            <dt className="text-xs text-tinta-suave">α</dt>
            <dd className="tabular-nums">{coef(w.alpha)}</dd>
          </div>
          <div>
            <dt className="text-xs text-tinta-suave">β</dt>
            <dd className="tabular-nums">{coef(w.beta)}</dd>
          </div>
          {w.ou_valid ? (
            <>
              <div>
                <dt className="text-xs text-tinta-suave">λ</dt>
                <dd className="tabular-nums">{coef(w.lam)}</dd>
              </div>
              <div>
                <dt className="text-xs text-tinta-suave">μ</dt>
                <dd className="tabular-nums">{coef(w.mu)}</dd>
              </div>
              <div>
                <dt className="text-xs text-tinta-suave">σ_eq</dt>
                <dd className="tabular-nums">{coef(w.sigma_eq)}</dd>
              </div>
              <div>
                <dt className="text-xs text-tinta-suave">Vida media</dt>
                <dd className="tabular-nums">{textoVidaMedia(w, unidadTiempo)}</dd>
              </div>
            </>
          ) : (
            <div className="col-span-2">
              <dt className="text-xs text-tinta-suave">OU</dt>
              <dd>No válido: sin λ, μ, σ_eq, vida media ni bandas.</dd>
            </div>
          )}
          <div>
            <dt className="text-xs text-tinta-suave">PnL bruto</dt>
            <dd className="tabular-nums">{formatMoneda(w.gross_pnl, moneda, { signo: true })}</dd>
          </div>
        </dl>
        {w.spread_units && (
          <p className="text-xs text-tinta-suave">Unidades del spread: {w.spread_units}.</p>
        )}
        {causas.length > 0 && (
          <div>
            <p className="text-xs font-semibold">Causas del estado de la ventana</p>
            <ul className="list-disc space-y-1 pl-5 text-xs">
              {causas.map((c, i) => (
                <li key={`${c.code}-${i}`}>
                  <span className="font-medium">{tituloCausa(c.code)}:</span> {c.message}
                </li>
              ))}
            </ul>
          </div>
        )}
        <ListaAvisos avisos={w.warnings} tono="advertencia" titulo="Avisos del tramo" />
      </div>
    </details>
  );
}
