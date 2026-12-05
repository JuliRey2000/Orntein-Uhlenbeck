/**
 * Estabilidad de λ, μ y σ por ventanas de la formación con α y β fijos (decisión E8). Solo
 * con un OU válido. La ADF por ventana es informativa (poca potencia con 252 observaciones).
 */
import { useMemo } from 'react';
import type { Data } from 'plotly.js-dist-min';

import type { OUStability, OUValidOut, OUWindow } from '@/api';
import {
  Aviso,
  Dato,
  EtiquetaSintetico,
  Grafico,
  ListaAvisos,
  ListaDatos,
  Seccion,
  TablaDatos,
} from '@/components';
import {
  esNumero,
  formatDias,
  formatEntero,
  formatFecha,
  formatNumber,
  formatPValue,
} from '@/lib/format';
import { COLORES, etiquetaLinea, lineaHorizontal } from '@/lib/plotly';

import { AYUDAS } from './textos';
import { formatValor } from './utilidades';

type ClaveParametro = 'lam' | 'mu' | 'sigma';

const PARAMETROS: readonly {
  clave: ClaveParametro;
  titulo: string;
  simbolo: string;
}[] = [
  { clave: 'lam', titulo: 'λ por ventana', simbolo: 'λ' },
  { clave: 'mu', titulo: 'μ por ventana', simbolo: 'μ' },
  { clave: 'sigma', titulo: 'σ por ventana', simbolo: 'σ' },
];

function trazaParametro(
  ventanas: readonly OUWindow[],
  clave: ClaveParametro,
  simbolo: string,
): Data[] {
  const con = ventanas.filter((w) => w.estimable && esNumero(w[clave]));
  if (con.length === 0) return [];
  return [
    {
      type: 'scatter',
      mode: 'lines+markers',
      x: con.map((w) => w.end),
      y: con.map((w) => w[clave] ?? null),
      name: `${simbolo} por ventana`,
      line: { color: COLORES.spread, width: 1.5 },
      marker: {
        color: COLORES.spread,
        size: 8,
        symbol: con.map((w) => (w.unit_root_rejected ? 'circle' : 'circle-open')),
      },
      customdata: con.map((w) => [w.start, w.end, w.unit_root_rejected ? 'rechaza' : 'no rechaza']),
      hovertemplate: `Ventana %{customdata[0]} a %{customdata[1]}: ${simbolo} = %{y:,.5~f} (ADF %{customdata[2]})<extra></extra>`,
    },
  ];
}

export function EstabilidadOU({
  estabilidad,
  ou,
  sintetico,
}: {
  estabilidad: OUStability | null | undefined;
  ou: OUValidOut;
  sintetico: boolean;
}) {
  const ventanas = useMemo(() => estabilidad?.windows ?? [], [estabilidad]);
  const conParametros = ventanas.filter((w) => w.estimable && esNumero(w.lam));
  const sinParametros = ventanas.filter((w) => !w.estimable || !esNumero(w.lam));
  const unidadTiempo = ou.units.time_unit || ou.time_unit;

  const graficos = useMemo(
    () =>
      PARAMETROS.map((p) => {
        const referencia = ou[p.clave];
        return {
          ...p,
          datos: trazaParametro(ventanas, p.clave, p.simbolo),
          layout: {
            showlegend: false,
            shapes: [lineaHorizontal(referencia, { color: COLORES.referencia, trazo: 'dot' })],
            annotations: [etiquetaLinea(referencia, 'toda la formación')],
          },
          referencia,
        };
      }),
    [ventanas, ou],
  );

  return (
    <Seccion
      id="ou-estabilidad"
      titulo="8. ¿Los parámetros del OU son estables? (por ventanas)"
      descripcion={
        <p>
          <strong>Intuición.</strong> Se recorta la formación en ventanas que se solapan y, con α y
          β fijos, se vuelve a ajustar el AR(1) en cada una. Si λ, μ o σ cambian mucho de una
          ventana a otra, el modelo de toda la formación es un promedio de dinámicas distintas y sus
          bandas y vida media son menos fiables. Los círculos llenos marcan ventanas donde la ADF
          rechaza la raíz unitaria; los vacíos, donde no rechaza.
        </p>
      }
      acciones={sintetico ? <EtiquetaSintetico /> : undefined}
    >
      {!estabilidad ? (
        <p className="text-sm text-tinta-suave" data-testid="estabilidad-ou-no-disponible">
          La API no devolvió la estabilidad del OU (la formación puede ser más corta que una
          ventana).
        </p>
      ) : (
        <>
          <Aviso tono="info" titulo="Resumen">
            <p data-testid="mensaje-estabilidad-ou">{estabilidad.message}</p>
          </Aviso>
          <ListaDatos>
            <Dato
              etiqueta="Ventanas"
              ayuda={AYUDAS.ventanasOU}
              valor={formatEntero(ventanas.length)}
              unidad={`de ${formatEntero(estabilidad.window)} obs., paso ${formatEntero(estabilidad.step)}`}
            />
            <Dato
              etiqueta="CV de λ"
              ayuda={AYUDAS.cvLambda}
              valor={<span data-testid="cv-lambda">{formatNumber(estabilidad.cv_lambda, 2)}</span>}
            />
            <Dato
              etiqueta="Ventanas sin parámetros"
              ayuda={AYUDAS.ventanasSinParametros}
              valor={formatEntero(estabilidad.n_invalid)}
            />
            {estabilidad.n_unit_root_tested != null && (
              <Dato
                etiqueta="ADF rechaza en"
                ayuda={AYUDAS.adfVentanas}
                valor={`${formatEntero(estabilidad.n_unit_root_rejected ?? 0)} de ${formatEntero(estabilidad.n_unit_root_tested)}`}
              />
            )}
          </ListaDatos>
          {conParametros.length === 0 ? (
            <p className="text-sm text-tinta-suave">
              En ninguna ventana b quedó entre 0 y 1: no hay parámetros que dibujar.
            </p>
          ) : (
            <div className="grid gap-4 xl:grid-cols-3 *:min-w-0">
              {graficos.map((g) => (
                <Grafico
                  key={g.clave}
                  titulo={g.titulo}
                  descripcion={`${g.simbolo} estimado en cada ventana (fecha de fin en el eje), frente al valor de toda la formación (${formatValor(g.referencia)}). Va de ${formatValor(Math.min(...conParametros.map((w) => w[g.clave] ?? g.referencia)))} a ${formatValor(Math.max(...conParametros.map((w) => w[g.clave] ?? g.referencia)))}.`}
                  datos={g.datos}
                  layout={g.layout}
                  tituloX="Fin de la ventana"
                  tituloY={g.simbolo}
                  alto={260}
                  sintetico={sintetico}
                />
              ))}
            </div>
          )}
          <TablaDatos<OUWindow>
            titulo="Parámetros del OU por ventana"
            filas={ventanas}
            claveFila={(w) => `${w.start}-${w.end}`}
            maxFilas={12}
            densa
            columnas={[
              {
                clave: 'inicio',
                titulo: 'Inicio',
                className: 'whitespace-nowrap',
                valor: (w) => formatFecha(w.start),
              },
              {
                clave: 'fin',
                titulo: 'Fin',
                className: 'whitespace-nowrap',
                valor: (w) => formatFecha(w.end),
              },
              { clave: 'nobs', titulo: 'Obs.', numerica: true, valor: (w) => formatEntero(w.nobs) },
              { clave: 'b', titulo: 'b', numerica: true, valor: (w) => formatValor(w.b) },
              { clave: 'lam', titulo: 'λ', numerica: true, valor: (w) => formatValor(w.lam) },
              {
                clave: 'vm',
                titulo: 'Vida media',
                numerica: true,
                valor: (w) => formatDias(w.half_life, { unidad: unidadTiempo }),
              },
              { clave: 'mu', titulo: 'μ', numerica: true, valor: (w) => formatValor(w.mu) },
              { clave: 'sigma', titulo: 'σ', numerica: true, valor: (w) => formatValor(w.sigma) },
              {
                clave: 'sigmaEq',
                titulo: 'σ_eq',
                numerica: true,
                valor: (w) => formatValor(w.sigma_eq),
              },
              {
                clave: 'p',
                titulo: 'p ADF',
                numerica: true,
                valor: (w) => formatPValue(w.df_pvalue),
              },
              {
                clave: 'adf',
                titulo: 'ADF',
                valor: (w) =>
                  w.unit_root_rejected == null
                    ? '—'
                    : w.unit_root_rejected
                      ? 'Rechaza'
                      : 'No rechaza',
              },
            ]}
          />
          {sinParametros.length > 0 && (
            <ListaAvisos
              titulo="Ventanas sin parámetros del OU"
              avisos={sinParametros.map(
                (w) =>
                  `Ventana ${formatFecha(w.start)} a ${formatFecha(w.end)}: b = ${formatValor(w.b)} fuera de (0, 1); no hay λ, μ ni σ en ella.`,
              )}
            />
          )}
        </>
      )}
    </Seccion>
  );
}
