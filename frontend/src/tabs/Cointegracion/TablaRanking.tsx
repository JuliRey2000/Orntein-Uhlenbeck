/**
 * Tabla de los pares clasificados (✅) del ranking (diseño A.4, A.6 y F.3; §4.3 y §17).
 *
 * - Orden: el del puntaje (Σ wᵢ·sᵢ con los pesos aplicados). Solo se puede reordenar la VISTA
 *   por el puntaje, el p ajustado del universo o el par; el puesto sigue siendo el del puntaje.
 *   Ninguna columna de PnL, de validación ni de prueba se puede ordenar.
 * - «p original» y «p ajustado (universo, m = 2N)» van siempre visibles y contiguas, con la
 *   ayuda de la familia en las dos cabeceras (§4.3). El p del par aislado (m = 2) solo aparece
 *   en el «Detalle» de la fila, junto al desglose del puntaje.
 * - «Prueba (solo estudio)» dice si la prueba se usó en un estudio, nunca su resultado.
 */
import { Fragment, useId, useState, type ReactNode } from 'react';

import type { RankingResult, RankingRow, TestColumn } from '@/api';
import {
  Boton,
  Casilla,
  EtiquetaSintetico,
  InfoTooltip,
  ListaAvisos,
  TablaDatos,
} from '@/components';
import { cx } from '@/lib/cx';
import { ETIQUETAS_DIRECCION } from '@/lib/estados';
import { formatDias, formatEntero, formatNumber, formatPValue, SIN_DATO } from '@/lib/format';

import type { EstudioDeFila } from './columnaPrueba';
import { textoEntrada } from './entradasPuntaje';
import {
  CLAVES_COMPONENTES,
  SENTIDO_INICIAL,
  ordenarVista,
  type ClaveComponente,
  type FilaPuntuada,
  type OrdenTabla,
  type Pesos,
} from './puntaje';
import { AYUDAS_RANKING, COMPONENTES_PUNTAJE, ESTADOS_PRUEBA } from './textos';

/** Filas visibles antes de «Mostrar todas». */
export const MAX_FILAS_RANKING = 25;

const CELDA = 'px-2 py-1.5';
// Las cabeceras largas («p ajustado (universo, m = 2N = 182)») pueden partirse en líneas: con
// whitespace-nowrap la tabla medía 1.750 px y a 1280 px escondía las acciones (H59).
const CABECERA = 'border-b border-borde text-xs font-semibold text-tinta-suave align-bottom';
/**
 * Columna de acciones fija a la derecha: «Analizar este par», «Crear estudio» y «Detalle» se ven
 * aunque la tabla se desplace (por ejemplo, con el desglose s₁…s₆ o a 768 px; H59).
 */
const FIJA_DERECHA =
  'sticky right-0 z-[1] border-l border-borde-suave shadow-[-4px_0_6px_-4px_rgba(0,0,0,0.15)]';

type Sentido = 'ascendente' | 'descendente';

/** Barra neutra de 0 a 1 con su valor en texto (sin colores de estado). */
function Barra({ valor, decimales = 3 }: { valor: number; decimales?: number }) {
  const v = Math.max(0, Math.min(1, valor));
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        aria-hidden="true"
        className="inline-block h-2 w-14 overflow-hidden rounded-full bg-borde-suave"
      >
        <span className="block h-full bg-acento" style={{ width: `${v * 100}%` }} />
      </span>
      <span className="tabular-nums">{formatNumber(valor, decimales)}</span>
    </span>
  );
}

/** Componente de una fila con su peso y su contribución, para el desglose del detalle. */
interface FilaComponente {
  clave: ClaveComponente;
  simbolo: string;
  nombre: string;
  valor: number;
  peso: number;
  entradas: string;
  nota: string;
}

function componentesDe(fila: RankingRow, pesos: Pesos): FilaComponente[] {
  return CLAVES_COMPONENTES.map((clave) => {
    const c = fila.components[clave];
    const info = COMPONENTES_PUNTAJE.find((x) => x.clave === clave)!;
    return {
      clave,
      simbolo: info.simbolo,
      nombre: info.componente,
      valor: c?.value ?? Number.NaN,
      peso: pesos[clave],
      entradas: c
        ? Object.entries(c.inputs)
            .map(([k, v]) => textoEntrada(k, v))
            .join('; ')
        : SIN_DATO,
      nota: c?.note ?? '',
    };
  });
}

/** Detalle plegable de una fila: p del par aislado (m = 2) y desglose del puntaje. */
function DetalleFila({
  f,
  pesos,
  test,
}: {
  f: FilaPuntuada;
  pesos: Pesos;
  /** Columna «Prueba» vigente (`columnaPruebaVigente`). */
  test: TestColumn | null;
}) {
  const { fila } = f;
  return (
    <div className="space-y-3 py-2 text-sm" data-testid={`detalle-${fila.pair_key}`}>
      <p className="flex flex-wrap items-center gap-1" data-testid="p-par-aislado">
        <span>
          p ajustado del par aislado (m = 2): <strong>{formatPValue(fila.p_adj_pair)}</strong>
        </span>
        <InfoTooltip texto={AYUDAS_RANKING.pAislado} etiqueta="Ayuda: por qué el p cambia con m" />
        <span className="text-tinta-suave">
          (en el universo: {formatPValue(fila.p_adj_universe)}; original: {formatPValue(fila.p_raw)}
          )
        </span>
      </p>
      <p>
        Dirección: {fila.dependent} sobre {fila.independent} ({ETIQUETAS_DIRECCION[fila.direction]})
        · β = {formatNumber(fila.beta, 4)} · σ_eq = {formatNumber(fila.sigma_eq, 6)} · coste ida y
        vuelta / ((z_e − z_s)·σ_eq) = {formatNumber(fila.cost_ratio, 3)}
      </p>
      <TablaDatos<FilaComponente>
        titulo={`Desglose del puntaje (${formatNumber(f.puntaje, 3)} = Σ wᵢ·sᵢ)`}
        densa
        filas={componentesDe(fila, pesos)}
        claveFila={(c) => c.clave}
        columnas={[
          {
            clave: 'componente',
            titulo: 'Componente',
            valor: (c) => `${c.simbolo} · ${c.nombre}`,
          },
          {
            clave: 's',
            titulo: 'sᵢ',
            numerica: true,
            valor: (c) => formatNumber(c.valor, 3),
          },
          {
            clave: 'w',
            titulo: 'wᵢ',
            numerica: true,
            valor: (c) => formatNumber(c.peso, { decimales: 4, minDecimales: 2 }),
          },
          {
            clave: 'ws',
            titulo: 'wᵢ·sᵢ',
            numerica: true,
            valor: (c) => formatNumber(c.peso * c.valor, 3),
          },
          { clave: 'entradas', titulo: 'Entradas', valor: (c) => c.entradas },
          { clave: 'nota', titulo: 'Cálculo', valor: (c) => c.nota },
        ]}
      />
      {fila.validation_error && (
        <p className="text-bloqueo">Error de la validación: {fila.validation_error}</p>
      )}
      <ListaAvisos
        avisos={fila.illustrative_only ? fila.illustrative_reasons : []}
        titulo="Resultado de la validación solo ilustrativo"
      />
      <ListaAvisos
        avisos={fila.discard_reasons.map((c) => c.message)}
        titulo="Avisos del análisis"
      />
      {test && (
        <p className="text-tinta-suave">
          Prueba: {ESTADOS_PRUEBA[test.state]}
          {test.study_name ? ` (estudio «${test.study_name}»)` : ''}. {test.note}
        </p>
      )}
    </div>
  );
}

/** Columna de la tabla. */
interface Columna {
  clave: string;
  titulo: ReactNode;
  /** Ayuda en la cabecera. */
  ayuda?: string;
  /** Orden permitido (solo estas columnas se pueden ordenar). */
  orden?: OrdenTabla;
  numerica?: boolean;
  /** El valor puede partirse en líneas (p. ej. «11,9 días de negociación»). */
  envolver?: boolean;
  /** Clases extra de la cabecera y de las celdas (p. ej. un ancho mínimo). */
  className?: string;
  /** Fondo opaco de la cabecera y de las celdas (columna fija). */
  fondo?: { cabecera: string; celda: string };
  valor: (f: FilaPuntuada) => ReactNode;
}

export function TablaRanking({
  resultado,
  filas,
  pesos,
  onAnalizar,
  onCrearEstudio,
  pruebaDe = (fila) => fila.test_column ?? null,
  creadoDe = () => undefined,
}: {
  resultado: RankingResult;
  /** Filas en el orden del puntaje, con su puesto (`ordenarFilas`). */
  filas: readonly FilaPuntuada[];
  /** Pesos aplicados (para el desglose). */
  pesos: Pesos;
  onAnalizar: (fila: RankingRow) => void;
  onCrearEstudio: (fila: RankingRow) => void;
  /**
   * Columna «Prueba» vigente de la fila: la del servidor puesta al día con los estudios creados
   * o ejecutados después de calcular el ranking (H58). Por defecto, la del servidor.
   */
  pruebaDe?: (fila: RankingRow) => TestColumn | null;
  /** Estudio creado desde esta tabla para la fila (desactiva «Crear estudio»; H58). */
  creadoDe?: (fila: RankingRow) => EstudioDeFila | undefined;
}) {
  const idBase = useId();
  const [orden, setOrden] = useState<{ clave: OrdenTabla; sentido: Sentido }>({
    clave: 'puntaje',
    sentido: 'descendente',
  });
  const [desglose, setDesglose] = useState(false);
  const [todas, setTodas] = useState(false);
  const [abiertos, setAbiertos] = useState<ReadonlySet<string>>(() => new Set());
  const m = resultado.family.m;

  const ordenar = (clave: OrdenTabla) =>
    setOrden((o) =>
      o.clave === clave
        ? { clave, sentido: o.sentido === 'ascendente' ? 'descendente' : 'ascendente' }
        : { clave, sentido: SENTIDO_INICIAL[clave] },
    );

  const alternarDetalle = (clave: string) =>
    setAbiertos((a) => {
      const r = new Set(a);
      if (r.has(clave)) r.delete(clave);
      else r.add(clave);
      return r;
    });

  const columnas: Columna[] = [
    {
      clave: 'puesto',
      titulo: 'Puesto',
      numerica: true,
      valor: (f) => <span data-testid="puesto">{formatEntero(f.puesto)}</span>,
    },
    {
      clave: 'par',
      titulo: 'Par',
      orden: 'par',
      valor: (f) => (
        <span className="inline-flex flex-wrap items-center gap-1">
          <span className="font-semibold" data-testid="par-ranking">
            <span className="whitespace-nowrap">{f.fila.a} /</span>{' '}
            <span className="whitespace-nowrap">{f.fila.b}</span>
          </span>
          {f.fila.synthetic && <EtiquetaSintetico tamano="sm" />}
        </span>
      ),
    },
    {
      clave: 'puntaje',
      titulo: 'Puntaje',
      ayuda: AYUDAS_RANKING.puntaje,
      orden: 'puntaje',
      valor: (f) => <Barra valor={f.puntaje} />,
    },
    ...(desglose
      ? CLAVES_COMPONENTES.map((clave): Columna => {
          const info = COMPONENTES_PUNTAJE.find((x) => x.clave === clave)!;
          return {
            clave: `s-${clave}`,
            titulo: info.simbolo,
            ayuda: `${info.componente}: ${info.puntaje}.`,
            valor: (f) => <Barra valor={f.fila.components[clave]?.value ?? 0} decimales={2} />,
          };
        })
      : []),
    {
      clave: 'p-original',
      titulo: 'p original',
      ayuda: AYUDAS_RANKING.familia,
      numerica: true,
      valor: (f) => formatPValue(f.fila.p_raw),
    },
    {
      clave: 'p-ajustado',
      titulo: `p ajustado (universo, m = 2N = ${formatEntero(m)})`,
      ayuda: AYUDAS_RANKING.familia,
      orden: 'p_ajustado',
      numerica: true,
      valor: (f) => formatPValue(f.fila.p_adj_universe),
    },
    {
      clave: 'vida-media',
      titulo: 'Vida media',
      ayuda: AYUDAS_RANKING.vidaMedia,
      numerica: true,
      envolver: true,
      className: 'min-w-[6.5rem]',
      valor: (f) =>
        f.fila.half_life === null
          ? SIN_DATO
          : formatDias(f.fila.half_life, f.fila.time_unit ? { unidad: f.fila.time_unit } : {}),
    },
    {
      clave: 'sharpe',
      titulo: 'Sharpe (validación)',
      ayuda: AYUDAS_RANKING.validacion,
      numerica: true,
      valor: (f) =>
        f.fila.validation_error
          ? 'error'
          : formatNumber(f.fila.validation?.sharpe ?? null, { decimales: 2 }),
    },
    {
      clave: 'operaciones',
      titulo: 'Operaciones (validación)',
      ayuda: AYUDAS_RANKING.validacion,
      numerica: true,
      valor: (f) => {
        const v = f.fila.validation;
        if (!v) return SIN_DATO;
        const insuficiente = v.insufficient_sample || v.n_trades < 10;
        // Con β recalibrado (H67): cuántos tramos de la recalibración fueron válidos; con
        // ninguno, el par no pudo operar (no es que no se alcanzaran los umbrales).
        const tramos = v.recalibration_segments ?? null;
        const validos = v.recalibration_valid ?? 0;
        return (
          <span>
            {formatEntero(v.n_trades)}
            {insuficiente && (
              <span className="block text-xs text-advertencia">muestra insuficiente</span>
            )}
            {tramos !== null && (
              <span
                className={`block text-xs ${validos === 0 ? 'text-bloqueo' : 'text-tinta-suave'}`}
                data-testid="tramos-validos"
              >
                {validos === 0
                  ? `sin tramos de β válidos (0 de ${formatEntero(tramos)})`
                  : `tramos de β válidos: ${formatEntero(validos)} de ${formatEntero(tramos)}`}
              </span>
            )}
          </span>
        );
      },
    },
    {
      clave: 'ilustrativo',
      titulo: 'Solo ilustrativo',
      ayuda: AYUDAS_RANKING.soloIlustrativo,
      valor: (f) => (f.fila.illustrative_only ? 'Sí' : 'No'),
    },
    {
      clave: 'prueba',
      titulo: 'Prueba (solo estudio)',
      ayuda: AYUDAS_RANKING.columnaPrueba,
      valor: (f) => {
        const t = pruebaDe(f.fila);
        if (!t) return SIN_DATO;
        return (
          <span title={t.note} data-testid="estado-prueba">
            {ESTADOS_PRUEBA[t.state]}
            {t.study_name && (
              <span className="block text-xs text-tinta-suave">«{t.study_name}»</span>
            )}
          </span>
        );
      },
    },
    {
      clave: 'acciones',
      titulo: 'Acciones',
      className: FIJA_DERECHA,
      fondo: { cabecera: 'bg-fondo', celda: 'bg-superficie' },
      valor: (f) => (
        <span className="flex flex-col items-stretch gap-1">
          <Boton
            tamano="sm"
            variante="primario"
            onClick={() => onAnalizar(f.fila)}
            aria-label={`Analizar este par: ${f.fila.a} / ${f.fila.b}`}
            className="whitespace-nowrap"
          >
            Analizar este par
          </Boton>
          {creadoDe(f.fila) ? (
            <Boton
              tamano="sm"
              disabled
              title={`Ya creaste el estudio «${creadoDe(f.fila)!.nombre}» desde esta fila: su prueba queda reservada.`}
              aria-label={`Estudio ya creado: ${f.fila.a} / ${f.fila.b}`}
              className="whitespace-nowrap"
              data-testid="estudio-ya-creado"
            >
              Estudio creado
            </Boton>
          ) : (
            <Boton
              tamano="sm"
              onClick={() => onCrearEstudio(f.fila)}
              aria-label={`Crear estudio: ${f.fila.a} / ${f.fila.b}`}
              className="whitespace-nowrap"
            >
              Crear estudio
            </Boton>
          )}
          <Boton
            tamano="sm"
            variante="sutil"
            aria-expanded={abiertos.has(f.fila.pair_key)}
            aria-controls={`${idBase}-${f.puesto}`}
            onClick={() => alternarDetalle(f.fila.pair_key)}
            aria-label={`Detalle: ${f.fila.a} / ${f.fila.b}`}
          >
            {abiertos.has(f.fila.pair_key) ? 'Ocultar detalle' : 'Detalle'}
          </Boton>
        </span>
      ),
    },
  ];

  const vista = ordenarVista(filas, orden.clave, orden.sentido);
  const visibles = todas ? vista : vista.slice(0, MAX_FILAS_RANKING);
  const ocultas = vista.length - visibles.length;
  const titulo = `Pares clasificados (✅), ordenados por puntaje${orden.clave === 'puntaje' && orden.sentido === 'descendente' ? '' : ' (vista reordenada; el puesto es el del puntaje)'}`;

  return (
    <div className="space-y-2" data-testid="tabla-ranking">
      <Casilla
        etiqueta="Mostrar el desglose del puntaje en la tabla (s₁…s₆)"
        marcada={desglose}
        onCambio={setDesglose}
        ayuda={AYUDAS_RANKING.desglose}
      />
      <div
        className="overflow-x-auto rounded-lg border border-borde bg-superficie"
        tabIndex={0}
        role="region"
        aria-label="Tabla del ranking"
      >
        <table className="w-full border-collapse text-sm">
          <caption className="px-3 pt-2 pb-1 text-left text-sm font-semibold">{titulo}</caption>
          <thead className="bg-fondo">
            <tr>
              {columnas.map((c) => {
                const activo = c.orden !== undefined && orden.clave === c.orden;
                const contenido = (
                  <span
                    className={cx('inline-flex items-center gap-1', c.numerica && 'justify-end')}
                  >
                    {c.titulo}
                    {c.ayuda && (
                      <InfoTooltip
                        texto={c.ayuda}
                        etiqueta={`Ayuda: ${typeof c.titulo === 'string' ? c.titulo : c.clave}`}
                      />
                    )}
                  </span>
                );
                return (
                  <th
                    key={c.clave}
                    scope="col"
                    data-columna={c.clave}
                    aria-sort={
                      c.orden === undefined
                        ? undefined
                        : activo
                          ? orden.sentido === 'ascendente'
                            ? 'ascending'
                            : 'descending'
                          : 'none'
                    }
                    className={cx(
                      CELDA,
                      CABECERA,
                      c.numerica ? 'text-right' : 'text-left',
                      c.className,
                      c.fondo?.cabecera,
                    )}
                  >
                    {c.orden !== undefined ? (
                      <span className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => ordenar(c.orden!)}
                          className="inline-flex items-center gap-1 rounded font-semibold hover:text-tinta"
                          data-testid={`ordenar-${c.clave}`}
                        >
                          {c.titulo}
                          <span aria-hidden="true">
                            {activo ? (orden.sentido === 'ascendente' ? '▲' : '▼') : '↕'}
                          </span>
                        </button>
                        {c.ayuda && (
                          <InfoTooltip
                            texto={c.ayuda}
                            etiqueta={`Ayuda: ${typeof c.titulo === 'string' ? c.titulo : c.clave}`}
                          />
                        )}
                      </span>
                    ) : (
                      contenido
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {visibles.map((f) => {
              const abierto = abiertos.has(f.fila.pair_key);
              return (
                <Fragment key={f.fila.pair_key}>
                  <tr
                    className="border-b border-borde-suave align-top"
                    data-testid="fila-ranking"
                    data-par={f.fila.pair_key}
                  >
                    {columnas.map((c) => (
                      <td
                        key={c.clave}
                        data-columna={c.clave}
                        className={cx(
                          CELDA,
                          c.numerica
                            ? cx('text-right tabular-nums', !c.envolver && 'whitespace-nowrap')
                            : 'text-left',
                          c.className,
                          c.fondo?.celda,
                        )}
                      >
                        {c.valor(f)}
                      </td>
                    ))}
                  </tr>
                  {abierto && (
                    <tr id={`${idBase}-${f.puesto}`} className="border-b border-borde-suave">
                      <td colSpan={columnas.length} className="bg-fondo px-3">
                        <DetalleFila f={f} pesos={pesos} test={pruebaDe(f.fila)} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {vista.length > MAX_FILAS_RANKING && (
        <button
          type="button"
          onClick={() => setTodas((v) => !v)}
          className="text-sm font-semibold text-acento hover:underline"
        >
          {todas
            ? `Mostrar solo las primeras ${formatEntero(MAX_FILAS_RANKING)}`
            : `Mostrar todas (${formatEntero(vista.length)} filas; ${formatEntero(ocultas)} ocultas)`}
        </button>
      )}
    </div>
  );
}
