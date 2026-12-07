/**
 * Pares descartados del ranking (diseño A.4, A.5 y F.3): los que no son ✅ o cuyo OU no es
 * válido, en el orden canónico de los pares (nunca por resultado), con su estado, sus causas,
 * «p original» y «p ajustado (universo)» contiguos (o «fuera de la familia: {motivo}»), las
 * ventanas fallidas y el cambio de signo de β. El detalle plegable reutiliza `PanelDescarte`.
 */
import { Fragment, useId, useState } from 'react';

import type { DiscardedRow, RankingResult } from '@/api';
import { Boton, EstadoPar, InfoTooltip, PanelDescarte } from '@/components';
import { cx } from '@/lib/cx';
import { tituloCausa } from '@/lib/estados';
import { formatEntero, formatPorcentaje, formatPValue, SIN_DATO } from '@/lib/format';

import { AYUDAS_RANKING } from './textos';

const CELDA = 'px-2 py-1.5';
const CABECERA = 'border-b border-borde text-xs font-semibold whitespace-nowrap text-tinta-suave';

/** Filas visibles antes de «Mostrar todas». */
const MAX_FILAS_DESCARTES = 25;

/** «fuera de la familia: series colineales (…)» (el motivo, en minúscula inicial). */
function textoFueraDeFamilia(fila: DiscardedRow): string {
  const codigo = fila.family_exclusion?.code;
  const motivo = codigo ? tituloCausa(codigo) : 'sin p-values que corregir';
  return `fuera de la familia: ${motivo.charAt(0).toLowerCase()}${motivo.slice(1)}`;
}

/** Causas sin repetir el mismo código (la API puede repetirlas en `causes` y en `discard_reasons`). */
function causasDe(fila: DiscardedRow) {
  const vistas = new Set<string>();
  return [...fila.causes, ...fila.discard_reasons].filter((c) => {
    if (vistas.has(c.code)) return false;
    vistas.add(c.code);
    return true;
  });
}

export function TablaDescartes({
  resultado,
  onAnalizar,
}: {
  resultado: RankingResult;
  onAnalizar: (fila: DiscardedRow) => void;
}) {
  const idBase = useId();
  const [todas, setTodas] = useState(false);
  const [abiertos, setAbiertos] = useState<ReadonlySet<string>>(() => new Set());
  const filas = resultado.discarded;
  const visibles = todas ? filas : filas.slice(0, MAX_FILAS_DESCARTES);
  const m = resultado.family.m;

  const alternar = (clave: string) =>
    setAbiertos((a) => {
      const r = new Set(a);
      if (r.has(clave)) r.delete(clave);
      else r.add(clave);
      return r;
    });

  const columnas = 8;

  return (
    <div className="space-y-2" data-testid="tabla-descartes">
      <h5 className="flex items-center gap-1 text-sm font-bold">
        Pares descartados ({formatEntero(filas.length)})
        <InfoTooltip texto={AYUDAS_RANKING.descartes} etiqueta="Ayuda: pares descartados" />
      </h5>
      {filas.length === 0 ? (
        <p className="text-sm text-tinta-suave">Ningún par descartado.</p>
      ) : (
        <div
          className="overflow-x-auto rounded-lg border border-borde bg-superficie"
          tabIndex={0}
          role="region"
          aria-label="Tabla de pares descartados"
        >
          <table className="w-full border-collapse text-sm">
            <caption className="px-3 pt-2 pb-1 text-left text-sm font-semibold">
              Pares descartados, en el orden canónico (no por resultado)
            </caption>
            <thead className="bg-fondo">
              <tr>
                <th scope="col" className={cx(CELDA, CABECERA, 'text-left')}>
                  Par
                </th>
                <th scope="col" className={cx(CELDA, CABECERA, 'text-left')}>
                  Estado
                </th>
                <th scope="col" className={cx(CELDA, CABECERA, 'text-left')}>
                  Causas
                </th>
                <th
                  scope="col"
                  data-columna="p-original"
                  className={cx(CELDA, CABECERA, 'text-right')}
                >
                  <span className="inline-flex items-center gap-1">
                    p original
                    <InfoTooltip texto={AYUDAS_RANKING.familia} etiqueta="Ayuda: p original" />
                  </span>
                </th>
                <th
                  scope="col"
                  data-columna="p-ajustado"
                  className={cx(CELDA, CABECERA, 'text-right')}
                >
                  <span className="inline-flex items-center gap-1">
                    p ajustado (universo, m = 2N = {formatEntero(m)})
                    <InfoTooltip
                      texto={AYUDAS_RANKING.familia}
                      etiqueta="Ayuda: p ajustado del universo"
                    />
                  </span>
                </th>
                <th scope="col" className={cx(CELDA, CABECERA, 'text-right')}>
                  Ventanas fallidas
                </th>
                <th scope="col" className={cx(CELDA, CABECERA, 'text-left')}>
                  β cambia de signo
                </th>
                <th scope="col" className={cx(CELDA, CABECERA, 'text-left')}>
                  Acciones
                </th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((fila, i) => {
                const abierto = abiertos.has(fila.pair_key);
                const idDetalle = `${idBase}-${i}`;
                return (
                  <Fragment key={fila.pair_key}>
                    <tr
                      className="border-b border-borde-suave align-top"
                      data-testid="fila-descarte"
                      data-par={fila.pair_key}
                    >
                      <td className={cx(CELDA, 'font-semibold whitespace-nowrap')}>
                        {fila.a} / {fila.b}
                      </td>
                      <td className={CELDA}>
                        <EstadoPar estado={fila.status} compacto />
                      </td>
                      <td className={CELDA}>
                        <ul className="space-y-0.5" data-testid="causas-descarte">
                          {causasDe(fila).map((c) => (
                            <li key={c.code} title={c.message}>
                              {tituloCausa(c.code)}
                            </li>
                          ))}
                        </ul>
                      </td>
                      <td
                        data-columna="p-original"
                        className={cx(CELDA, 'text-right whitespace-nowrap tabular-nums')}
                      >
                        {formatPValue(fila.p_raw)}
                      </td>
                      <td
                        data-columna="p-ajustado"
                        className={cx(CELDA, 'text-right tabular-nums')}
                      >
                        {fila.in_family ? (
                          formatPValue(fila.p_adj_universe)
                        ) : (
                          <span
                            className="inline-flex items-center gap-1 text-left text-tinta-suave"
                            data-testid="fuera-de-familia"
                          >
                            {textoFueraDeFamilia(fila)}
                            <InfoTooltip
                              texto={
                                fila.family_exclusion?.message ?? AYUDAS_RANKING.fueraDeFamilia
                              }
                              etiqueta="Ayuda: por qué está fuera de la familia"
                            />
                          </span>
                        )}
                      </td>
                      <td className={cx(CELDA, 'text-right whitespace-nowrap tabular-nums')}>
                        {fila.frac_fail === null ? SIN_DATO : formatPorcentaje(fila.frac_fail, 0)}
                      </td>
                      <td className={CELDA}>
                        {fila.beta_sign_change === null
                          ? SIN_DATO
                          : fila.beta_sign_change
                            ? 'Sí'
                            : 'No'}
                      </td>
                      <td className={CELDA}>
                        <span className="flex flex-wrap gap-1">
                          <Boton
                            tamano="sm"
                            onClick={() => onAnalizar(fila)}
                            aria-label={`Analizar este par: ${fila.a} / ${fila.b}`}
                            className="whitespace-nowrap"
                          >
                            Analizar este par
                          </Boton>
                          <Boton
                            tamano="sm"
                            variante="sutil"
                            aria-expanded={abierto}
                            aria-controls={idDetalle}
                            onClick={() => alternar(fila.pair_key)}
                            aria-label={`Detalle: ${fila.a} / ${fila.b}`}
                          >
                            {abierto ? 'Ocultar' : 'Detalle'}
                          </Boton>
                        </span>
                      </td>
                    </tr>
                    {abierto && (
                      <tr id={idDetalle} className="border-b border-borde-suave">
                        <td colSpan={columnas} className="bg-fondo px-3 py-2">
                          <div
                            className="space-y-2 text-sm"
                            data-testid={`detalle-${fila.pair_key}`}
                          >
                            <p data-testid="p-par-aislado">
                              p ajustado del par aislado (m = 2):{' '}
                              <strong>{formatPValue(fila.p_adj_pair)}</strong>{' '}
                              <InfoTooltip
                                texto={AYUDAS_RANKING.pAislado}
                                etiqueta="Ayuda: por qué el p cambia con m"
                              />
                            </p>
                            {!fila.in_family && fila.family_exclusion && (
                              <p className="text-tinta-suave">{fila.family_exclusion.message}</p>
                            )}
                            <PanelDescarte
                              titulo={`¿Por qué se descartó ${fila.a} / ${fila.b}?`}
                              datos={{
                                status: fila.status,
                                discard_reasons: causasDe(fila),
                                strategy_allowed: fila.strategy_allowed,
                              }}
                            />
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {filas.length > MAX_FILAS_DESCARTES && (
        <button
          type="button"
          onClick={() => setTodas((v) => !v)}
          className="text-sm font-semibold text-acento hover:underline"
        >
          {todas
            ? `Mostrar solo los primeros ${formatEntero(MAX_FILAS_DESCARTES)}`
            : `Mostrar todos (${formatEntero(filas.length)}; ${formatEntero(filas.length - visibles.length)} ocultos)`}
        </button>
      )}
    </div>
  );
}
