/**
 * Cabecera del resultado del ranking (diseño A.4 y F.3): la familia de pruebas múltiples del
 * universo (método, m = 2N con N pares, rechazos y pares fuera de la familia), la división común, las notas
 * del servidor y el aviso permanente de que el orden nunca usa el PnL ni la prueba.
 */
import type { RankingResult } from '@/api';
import { Aviso, Dato, EtiquetaSintetico, InfoTooltip, ListaAvisos, ListaDatos } from '@/components';
import { tituloCausa } from '@/lib/estados';
import { formatEntero, formatNumber, formatRangoFechas } from '@/lib/format';

import { AVISO_ORDEN_RANKING, AYUDAS_RANKING } from './textos';

export function CabeceraFamilia({ resultado }: { resultado: RankingResult }) {
  const { family, split, config } = resultado;
  const notas = resultado.notes.filter((n) => n.trim() !== AVISO_ORDEN_RANKING);
  const hash = config.ranking_hash ?? '';

  return (
    <div className="space-y-3" data-testid="cabecera-familia">
      <Aviso tono="info" titulo="Cómo se ordena">
        <p data-testid="aviso-orden-ranking">{AVISO_ORDEN_RANKING}</p>
      </Aviso>
      {resultado.synthetic && (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <EtiquetaSintetico />
          Ranking calculado con datos SINTÉTICOS: no son precios históricos.
        </p>
      )}
      <div className="space-y-2 rounded-lg border border-borde bg-superficie p-3">
        <h5 className="flex items-center gap-1 text-sm font-bold">
          Familia de pruebas múltiples del universo
          <InfoTooltip texto={AYUDAS_RANKING.familia} etiqueta="Ayuda: familia del universo" />
        </h5>
        <p className="text-sm" data-testid="resumen-familia">
          {family.summary}
        </p>
        <ListaDatos>
          <Dato etiqueta="Método" valor={family.method_label} ayuda={AYUDAS_RANKING.bh} />
          <Dato
            etiqueta="Pruebas en la familia (m)"
            valor={
              <span data-testid="m-familia">
                2 × {formatEntero(family.n_pairs)} = {formatEntero(family.m)}
              </span>
            }
            ayuda={AYUDAS_RANKING.mComoMaximo}
          />
          <Dato
            etiqueta="Nivel α"
            valor={formatNumber(family.alpha_level, { decimales: 4, minDecimales: 0 })}
          />
          <Dato
            etiqueta="Rechazos (p ajustado ≤ α)"
            valor={`${formatEntero(family.n_rejected)} pruebas (${formatEntero(family.n_pairs_rejected)} pares)`}
          />
          <Dato etiqueta="Pares evaluados" valor={formatEntero(resultado.n_pairs)} />
          <Dato
            etiqueta="Identificador del ranking"
            valor={
              <span className="font-mono text-sm" title={hash}>
                {hash.slice(0, 12) || '—'}
              </span>
            }
          />
        </ListaDatos>
        <p className="text-xs text-tinta-suave">{AYUDAS_RANKING.bh}</p>
        {family.excluded.length > 0 && (
          <details className="text-sm" data-testid="excluidos-familia">
            <summary className="cursor-pointer font-semibold">
              Fuera de la familia: {formatEntero(family.excluded.length)}{' '}
              {family.excluded.length === 1 ? 'par' : 'pares'}
            </summary>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              {family.excluded.map((e) => (
                <li key={e.pair_key}>
                  <strong>
                    {e.a} / {e.b}
                  </strong>
                  : {tituloCausa(e.code)}. <span className="text-tinta-suave">{e.message}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
        {(family.reserved_after ?? []).length > 0 && (
          <Aviso tono="advertencia" titulo="Reservados durante el cálculo">
            <p>
              Estos pares cuentan en m, pero pasaron a «no evaluados» porque un estudio reservó su
              prueba mientras se calculaba el ranking:{' '}
              {(family.reserved_after ?? []).map((r) => `${r.a} / ${r.b}`).join(', ')}.
            </p>
          </Aviso>
        )}
      </div>
      <ListaDatos>
        <Dato
          etiqueta="Formación común"
          valor={`${formatRangoFechas(split.universe_start, split.train_end)} (${formatEntero(split.n_train)} obs.)`}
        />
        <Dato
          etiqueta="Validación común"
          valor={`${formatRangoFechas(split.validation_start, split.validation_end)} (${formatEntero(split.n_validation)} obs.)`}
        />
        <Dato
          etiqueta="Prueba (reservada, sin mirar)"
          valor={
            split.n_test > 0
              ? `${formatRangoFechas(split.test_start, split.universe_end)} (${formatEntero(split.n_test)} obs.)`
              : 'sin prueba'
          }
        />
      </ListaDatos>
      <ListaAvisos avisos={notas} tono="info" titulo="Notas del cálculo" />
    </div>
  );
}
