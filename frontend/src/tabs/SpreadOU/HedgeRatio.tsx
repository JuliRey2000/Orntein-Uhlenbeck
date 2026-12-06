/**
 * Sección 5: construcción del spread. α y β por MCO solo con la formación (error estándar,
 * R², método, periodo, tipo de spread, unidades e interpretación) y el aviso sobre la
 * inferencia MCO (decisión E7).
 */
import type { HedgeFit } from '@/api';
import {
  Aviso,
  Dato,
  EtiquetaSintetico,
  Formula,
  ListaAvisos,
  ListaDatos,
  Seccion,
} from '@/components';
import { ETIQUETAS_TIPO_SPREAD } from '@/lib/estados';
import { formatEntero, formatNumber, formatRangoFechas } from '@/lib/format';

import { AYUDAS } from './textos';
import { formatValor } from './utilidades';

const FORMULA_LOG = String.raw`X_t = \ln P_{A,t} - \alpha - \beta \cdot \ln P_{B,t}`;
const FORMULA_PRECIO = String.raw`X_t = P_{A,t} - \alpha - \beta \cdot P_{B,t}`;

export function HedgeRatio({
  hedge,
  sintetico,
}: {
  hedge: HedgeFit | null | undefined;
  sintetico: boolean;
}) {
  return (
    <Seccion
      id="ou-hedge"
      titulo="1. El spread: α y β estimados en la formación"
      descripcion={
        <>
          <p>
            <strong>Intuición.</strong> El spread es lo que queda de una serie cuando se le quita la
            parte que «explica» la otra. Si las dos comparten una tendencia de largo plazo, ese
            resto debería oscilar alrededor de un nivel en lugar de deambular. α y β se estiman{' '}
            <strong>solo con la formación</strong> y quedan fijos en validación y prueba.
          </p>
          <p data-testid="nota-recalibracion">
            Opcionalmente, en «5. Estrategia», β puede recalibrarse en el backtest (validación y
            prueba de un estudio) con una ventana móvil de datos pasados. Aquí β es siempre el de la
            formación: la vida media, las bandas y σ_eq de esta pestaña se refieren a este spread
            con β fijo.
          </p>
          <Formula
            bloque
            tex={hedge?.spread_type === 'precio' ? FORMULA_PRECIO : FORMULA_LOG}
            etiqueta={
              hedge?.spread_type === 'precio'
                ? 'X es el precio de A menos alfa menos beta por el precio de B.'
                : 'X es el logaritmo del precio de A menos alfa menos beta por el logaritmo del precio de B.'
            }
          />
          <p className="mt-1">
            Con el spread logarítmico, β es una elasticidad: relaciona <strong>nocionales</strong>{' '}
            (por cada 1 USD en A, β USD en B). En precios, β son <strong>unidades</strong> de B por
            cada unidad de A. Como α ya está dentro del spread, el spread de formación tiene media 0
            y μ se estima sobre él: el mismo nivel nunca se resta dos veces.
          </p>
        </>
      }
      acciones={sintetico ? <EtiquetaSintetico /> : undefined}
    >
      {!hedge ? (
        <p className="text-sm text-tinta-suave" data-testid="hedge-no-disponible">
          No hay α ni β: el análisis se detuvo antes de construir el spread (revisa el estado del
          par en 3. Cointegración y ranking).
        </p>
      ) : (
        <>
          <p className="text-sm">
            <span className="font-medium">A (dependiente):</span> {hedge.dependent} ·{' '}
            <span className="font-medium">B (independiente):</span> {hedge.independent}
          </p>
          <ListaDatos>
            <Dato
              etiqueta="α"
              ayuda={AYUDAS.alfa}
              valor={<span data-testid="valor-alfa">{formatValor(hedge.alpha)}</span>}
              unidad={`EE ${formatValor(hedge.alpha_se)}`}
            />
            <Dato
              etiqueta="β (hedge ratio)"
              ayuda={AYUDAS.beta}
              valor={<span data-testid="valor-beta">{formatValor(hedge.beta)}</span>}
              unidad={`EE ${formatValor(hedge.beta_se)}`}
            />
            <Dato
              etiqueta="R² (formación)"
              ayuda={AYUDAS.r2}
              valor={formatNumber(hedge.r_squared, 4)}
            />
            <Dato
              etiqueta="Observaciones"
              ayuda={AYUDAS.nobsHedge}
              valor={formatEntero(hedge.nobs)}
            />
            <Dato
              etiqueta="Método"
              ayuda={AYUDAS.metodo}
              valor={hedge.method ?? 'MCO (solo formación)'}
            />
            <Dato
              etiqueta="Periodo de estimación"
              ayuda={AYUDAS.periodo}
              valor={formatRangoFechas(hedge.estimation_start, hedge.estimation_end)}
            />
            <Dato
              etiqueta="Tipo de spread"
              ayuda={AYUDAS.tipoSpread}
              valor={ETIQUETAS_TIPO_SPREAD[hedge.spread_type]}
            />
            <Dato etiqueta="Unidades del spread" ayuda={AYUDAS.unidades} valor={hedge.units} />
          </ListaDatos>
          <Aviso tono="info" titulo="Cómo se lee β">
            <p data-testid="interpretacion-beta">{hedge.interpretation}</p>
          </Aviso>
          {(hedge.warnings ?? []).length > 0 ? (
            <ListaAvisos
              avisos={hedge.warnings}
              titulo="Inferencia MCO: el error estándar y el R² son solo referencia"
            />
          ) : (
            <Aviso
              tono="advertencia"
              titulo="Inferencia MCO: el error estándar y el R² son solo referencia"
            >
              Con precios no estacionarios, I(1), los errores estándar y el R² de MCO no sirven para
              la inferencia convencional, estén o no cointegradas las series: sin cointegración la
              regresión puede ser espuria (R² alto sin relación real). La evidencia la da la prueba
              de Engle–Granger.
            </Aviso>
          )}
        </>
      )}
    </Seccion>
  );
}
