/**
 * Dimensionamiento de las piernas (sección 7.3; decisiones S5, S7 y S9): intuición,
 * fórmula y un ejemplo con los valores actuales del par (β de formación, precios del
 * último cierre mostrado y parámetros de la estrategia).
 */
import type { ReactNode } from 'react';

import type { Side } from '@/api';
import { Aviso, EstadoVacio, EtiquetaSintetico, Formula, Tarjeta } from '@/components';
import { formatDecimal, formatMoneda, formatMultiplicador, formatNumber } from '@/lib/format';
import {
  selectAnalisisPar,
  selectEsSintetico,
  selectMoneda,
  selectParCompleto,
  useConfigEfectiva,
  useLab,
} from '@/store';

import {
  dimensionar,
  preciosUltimoCierre,
  type ResultadoDimensionamiento,
} from './dimensionamiento';

const cantidad = (q: number) => formatNumber(q, { decimales: 4, minDecimales: 0, signo: true });

export function Dimensionamiento() {
  const parCompleto = useLab(selectParCompleto);
  const analisis = useLab(selectAnalisisPar);
  const moneda = useLab(selectMoneda);
  const sintetico = useLab(selectEsSintetico);
  const { strategy: e } = useConfigEfectiva();

  const formulas = (
    <Tarjeta titulo="La idea y las fórmulas">
      <div className="space-y-2 text-sm">
        <p>
          Con el spread logarítmico, β relaciona <strong>importes</strong> (nocionales), no
          cantidades: si A sube un 1 % cuando B sube un β %, una posición de N en A y de −β·N en B
          gana o pierde aproximadamente N × (cambio del spread). Por eso se reparte la exposición
          bruta G entre las dos piernas en proporción 1 : |β|.
        </p>
        <Formula
          bloque
          tex="N = \dfrac{G}{1 + |\beta|},\qquad q_A = \pm\dfrac{N}{P_A},\qquad q_B = \mp\dfrac{\beta\,N}{P_B}"
          etiqueta="N igual a G entre uno más el valor absoluto de beta; q A igual a más o menos N entre el precio de A; q B igual a menos o más beta por N entre el precio de B"
        />
        <Formula
          bloque
          tex="G = \min(\text{exposición objetivo},\ \text{apalancamiento máx.}) \times \text{capital}"
        />
        <p className="text-tinta-suave">
          Signo de arriba: comprar el spread; de abajo: venderlo. Con el spread en precios, β
          relaciona unidades: <Formula tex="q_A = \pm G/(P_A + |\beta| P_B)" /> y{' '}
          <Formula tex="q_B = \mp \beta\, q_A" />. El nocional se decide con el capital del cierre
          de la señal (t) y las cantidades con el precio de ejecución (t+1). Si el objetivo supera
          el apalancamiento máximo, se reduce y queda registrado. Por defecto se admiten fracciones
          de unidad; con redondeo, ambas piernas se truncan hacia cero.
        </p>
      </div>
    </Tarjeta>
  );

  if (!parCompleto || !analisis) {
    return (
      <div className="space-y-4">
        {formulas}
        <EstadoVacio
          titulo="Ejemplo numérico con los valores del par"
          pestana={parCompleto ? undefined : 'universo'}
        >
          {parCompleto
            ? 'Analiza el par (arriba) para ver el ejemplo con su β y sus precios.'
            : 'Primero elige un par en «1. Universo y datos» y analízalo: el ejemplo usa su β y sus precios reales.'}
        </EstadoVacio>
      </div>
    );
  }

  const hedge = analisis.hedge;
  const precios = hedge ? preciosUltimoCierre(analisis, hedge) : null;
  if (!hedge || !precios) {
    return (
      <div className="space-y-4">
        {formulas}
        <Aviso tono="info" titulo="Sin ejemplo numérico para este par">
          El análisis no estimó el hedge ratio β (por ejemplo, por datos insuficientes), así que no
          hay con qué dimensionar las piernas.
        </Aviso>
      </div>
    );
  }

  const calc = (lado: Side) =>
    dimensionar({
      lado,
      beta: hedge.beta,
      tipoSpread: hedge.spread_type,
      precioY: precios.precioY,
      precioX: precios.precioX,
      capital: e.initial_capital,
      exposicionObjetivo: e.gross_exposure_target,
      apalancamientoMax: e.max_leverage,
      permitirCortos: e.allow_short,
      unidadesEnteras: e.integer_units,
    });
  const largo = calc('largo_spread');
  const corto = calc('corto_spread');
  const betaTxt = formatNumber(hedge.beta, { decimales: 4, minDecimales: 2 });
  const absBeta = formatNumber(Math.abs(hedge.beta), { decimales: 4, minDecimales: 2 });

  return (
    <div className="space-y-4">
      {formulas}
      <Tarjeta
        titulo={
          <span className="flex flex-wrap items-center gap-2">
            Ejemplo con los valores actuales del par
            {sintetico && <EtiquetaSintetico tamano="sm" />}
          </span>
        }
      >
        <div className="space-y-3 text-sm" data-testid="ejemplo-dimensionamiento">
          {!analisis.strategy_allowed && (
            <Aviso tono="error">
              La estrategia está bloqueada para este par: el cálculo solo ilustra la fórmula con su
              β; el backtest no abrirá estas posiciones.
            </Aviso>
          )}
          <p>
            A = <strong>{precios.simboloY}</strong> (dependiente) y B ={' '}
            <strong>{precios.simboloX}</strong>, con β = {betaTxt} (spread{' '}
            {hedge.spread_type === 'log' ? 'logarítmico' : 'en precios'}, estimado solo con la
            formación). Precios del último cierre mostrado ({precios.fecha}
            {precios.ejecutables ? ', instrumentos ejecutables' : ''}): P_A ={' '}
            {formatDecimal(precios.precioY, 2)} y P_B = {formatDecimal(precios.precioX, 2)}. Capital
            = {formatMoneda(e.initial_capital, moneda)} (el inicial; en el backtest se usa el
            capital del cierre de cada señal). Es una ilustración, no una orden.
          </p>
          {hedge.spread_type === 'log' && largo.nocionalBase !== null && (
            <p className="text-tinta-suave">
              G = {formatMoneda(largo.g, moneda)}
              {largo.reducido ? ' (reducida al tope de apalancamiento)' : ''}; N = G / (1 +{' '}
              {absBeta}) = {formatMoneda(largo.nocionalBase, moneda)}.
            </p>
          )}
          <div className="overflow-x-auto rounded-md border border-borde">
            <table className="w-full border-collapse text-sm">
              <caption className="sr-only">
                Cantidades y exposición al comprar y al vender el spread
              </caption>
              <thead className="bg-fondo text-xs text-tinta-suave">
                <tr>
                  <th scope="col" className="px-2 py-1 text-left">
                    Concepto
                  </th>
                  <th scope="col" className="px-2 py-1 text-right">
                    Comprar el spread (z &lt; −entrada)
                  </th>
                  <th scope="col" className="px-2 py-1 text-right">
                    Vender el spread (z &gt; +entrada)
                  </th>
                </tr>
              </thead>
              <tbody>
                <Fila
                  concepto={`Cantidad de ${precios.simboloY} (q_A)`}
                  a={largo}
                  b={corto}
                  valor={(r) => cantidad(r.qY)}
                />
                <Fila
                  concepto={`Nocional de ${precios.simboloY}`}
                  a={largo}
                  b={corto}
                  valor={(r) => formatMoneda(r.nocionalY, moneda, { signo: true })}
                />
                <Fila
                  concepto={`Cantidad de ${precios.simboloX} (q_B)`}
                  a={largo}
                  b={corto}
                  valor={(r) => cantidad(r.qX)}
                />
                <Fila
                  concepto={`Nocional de ${precios.simboloX}`}
                  a={largo}
                  b={corto}
                  valor={(r) => formatMoneda(r.nocionalX, moneda, { signo: true })}
                />
                <Fila
                  concepto="Exposición bruta |q_A·P_A| + |q_B·P_B|"
                  a={largo}
                  b={corto}
                  valor={(r) => formatMoneda(r.exposicionBruta, moneda)}
                />
                <Fila
                  concepto="Exposición neta"
                  a={largo}
                  b={corto}
                  valor={(r) => formatMoneda(r.exposicionNeta, moneda, { signo: true })}
                />
                <Fila
                  concepto="Apalancamiento (bruta / capital)"
                  a={largo}
                  b={corto}
                  valor={(r) => formatMultiplicador(r.apalancamiento)}
                />
              </tbody>
            </table>
          </div>
          <Motivos titulo="Comprar el spread" r={largo} />
          <Motivos titulo="Vender el spread" r={corto} />
          <p className="text-tinta-suave">
            Signo positivo = largo (compra), negativo = corto (venta).{' '}
            {hedge.beta < 0
              ? `Como β = ${betaTxt} < 0, las dos piernas van en la MISMA dirección: comprar el spread es comprar A y comprar B; venderlo es vender las dos.`
              : `Como β = ${betaTxt} > 0, las piernas van en direcciones opuestas: siempre hay una pierna corta.`}
          </p>
        </div>
      </Tarjeta>
    </div>
  );
}

function Fila({
  concepto,
  a,
  b,
  valor,
}: {
  concepto: string;
  a: ResultadoDimensionamiento;
  b: ResultadoDimensionamiento;
  valor: (r: ResultadoDimensionamiento) => ReactNode;
}) {
  const celda = (r: ResultadoDimensionamiento) => (r.ejecutable ? valor(r) : 'no ejecutable');
  return (
    <tr className="border-b border-borde-suave last:border-b-0">
      <th scope="row" className="px-2 py-1 text-left font-medium">
        {concepto}
      </th>
      <td className="px-2 py-1 text-right whitespace-nowrap tabular-nums">{celda(a)}</td>
      <td className="px-2 py-1 text-right whitespace-nowrap tabular-nums">{celda(b)}</td>
    </tr>
  );
}

function Motivos({ titulo, r }: { titulo: string; r: ResultadoDimensionamiento }) {
  if (r.motivos.length === 0) return null;
  return (
    <Aviso
      tono={r.ejecutable ? 'info' : 'advertencia'}
      titulo={`${titulo}: ${r.ejecutable ? 'tamaño reducido' : 'señal no ejecutable'}`}
    >
      <ul className="list-disc space-y-1 pl-5">
        {r.motivos.map((m) => (
          <li key={m}>{m}</li>
        ))}
      </ul>
    </Aviso>
  );
}
