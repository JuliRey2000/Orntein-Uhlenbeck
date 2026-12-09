import { EtiquetaSintetico, TablaDatos } from '@/components';
import { formatEntero, formatNumber } from '@/lib/format';

import { Cuidado, Ecuaciones, Ejemplo, Intuicion, Tema } from '../Bloques';
import {
  ajustadosBH,
  benjaminiYekutieli,
  costeIdaVuelta,
  familiaUniverso,
  maximoPorAzar,
  NULAS_EJEMPLO_BY,
  NULAS_EJEMPLO_FAMILIA,
  P_EJEMPLO_BY,
  P_EJEMPLO_FAMILIA,
  PESOS_R1,
  puntajeCostes,
  puntajeR1,
  S_EJEMPLO_R1,
  UNIVERSO_SINTETICO_SEMILLA_7 as SINT,
  umbralMenorP,
  type CosteIdaVuelta,
  type ComponenteR1,
} from '../ejemplos';
import { SeccionAprende } from '../SeccionAprende';

const p3 = (x: number) => formatNumber(x, 3);
const p4 = (x: number) => formatNumber(x, 4);

/** Componentes del puntaje R1: nombre, fórmula (texto) y qué mide. */
const COMPONENTES: readonly {
  clave: ComponenteR1;
  nombre: string;
  formula: string;
  mide: string;
}[] = [
  {
    clave: 'cointegracion',
    nombre: 's₁ cointegración',
    formula: 'clip(1 − p̃/0,10)',
    mide: 'p ajustado del UNIVERSO de la dirección elegida',
  },
  {
    clave: 'estabilidad',
    nombre: 's₂ estabilidad',
    formula: '1 − fracción de ventanas fallidas (0 si β cambia de signo)',
    mide: 'Engle–Granger por ventanas de la formación',
  },
  {
    clave: 'vida_media',
    nombre: 's₃ vida media',
    formula: '1 en [5, 63]; (h − 1)/4 en [1, 5]; (126 − h)/63 en [63, 126]; 0 fuera',
    mide: 'vida media del OU en días de negociación',
  },
  {
    clave: 'calidad_ou',
    nombre: 's₄ calidad del OU',
    formula: '½·min(1, p_LB/0,05) + ½·(1 − min(1, CV de λ))',
    mide: 'residuos sin autocorrelación y λ estable entre ventanas',
  },
  {
    clave: 'costes',
    nombre: 's₅ costes',
    formula: 'clip(1 − C_X/((z_e − z_s)·σ_eq))',
    mide: 'coste de ida y vuelta frente al recorrido de una operación',
  },
  {
    clave: 'validacion',
    nombre: 's₆ validación',
    formula: 'clip(Sharpe/2), ×½ con menos de 10 operaciones',
    mide: 'Sharpe de la validación (nunca la prueba)',
  },
];

/** Casos de la sección 15.4 (comisión 5 pb, z_e = 2, z_s = 0,5). */
const CASOS_COSTES: readonly { caso: string; p: CosteIdaVuelta; sigmaEq: number | null }[] = [
  {
    caso: 'Log, β = 1, acciones (s = 5 pb), σ_eq = 3 %',
    p: { comisionPb: 5, slippageYPb: 5, slippageXPb: 5, beta: 1, spread: 'log' },
    sigmaEq: 0.03,
  },
  {
    caso: 'Log, β = 1, acciones, σ_eq = 0,5 %',
    p: { comisionPb: 5, slippageYPb: 5, slippageXPb: 5, beta: 1, spread: 'log' },
    sigmaEq: 0.005,
  },
  {
    caso: 'Log, β = 1, cripto (s = 10 pb)',
    p: { comisionPb: 5, slippageYPb: 10, slippageXPb: 10, beta: 1, spread: 'log' },
    sigmaEq: null,
  },
  {
    caso: 'Log, β = 1,5, acciones',
    p: { comisionPb: 5, slippageYPb: 5, slippageXPb: 5, beta: 1.5, spread: 'log' },
    sigmaEq: null,
  },
  {
    caso: 'Precios, β = 1,2, P_y = 50, P_x = 40, σ_eq = 1,0',
    p: {
      comisionPb: 5,
      slippageYPb: 5,
      slippageXPb: 5,
      beta: 1.2,
      spread: 'precio',
      pY: 50,
      pX: 40,
    },
    sigmaEq: 1,
  },
];

/** «9. Aprende»: familia del universo, puntaje compuesto y costes en unidades del spread. */
export function RankingUniverso() {
  const familia = familiaUniverso(P_EJEMPLO_FAMILIA, NULAS_EJEMPLO_FAMILIA);
  const by176 = [P_EJEMPLO_BY[0], P_EJEMPLO_BY[1], ...new Array<number>(NULAS_EJEMPLO_BY).fill(1)];
  const bh176 = ajustadosBH(by176);
  const byAj176 = benjaminiYekutieli(by176);
  const umbral176 = umbralMenorP(by176.length);
  const famBY = familiaUniverso(P_EJEMPLO_BY, NULAS_EJEMPLO_BY);
  const puntaje = puntajeR1(S_EJEMPLO_R1);
  const azarRanking = maximoPorAzar(SINT.pares, 300);
  const costes = CASOS_COSTES.map((c) => {
    const cx = costeIdaVuelta(c.p);
    return { ...c, cx, ...puntajeCostes(cx, c.sigmaEq) };
  });

  return (
    <SeccionAprende
      id="aprende-ranking"
      descripcion="El ranking analiza todos los pares de un conjunto de series con la misma configuración y las mismas fechas de corte. Corrige los p-values con la familia de TODOS los pares y ordena con un puntaje de pesos visibles, nunca por el PnL."
    >
      <Tema titulo="La familia del universo">
        <Intuicion>
          <p>
            Un par elegido dentro de un universo no se probó solo: se probó junto a todos los demás.
            Si el ranking evaluó {formatEntero(SINT.pares)} pares, la familia de Benjamini–Hochberg
            tiene m = 2 × {formatEntero(SINT.pares)} = {formatEntero(SINT.m)} pruebas, y el p
            ajustado de ese par sale de esa familia, no de m = 2. Un p que con m = 2 parece
            contundente puede dejar de serlo cuando se reconoce que se buscó entre muchos pares.
          </p>
          <p>
            El par es el mismo; lo que cambia es lo que se sabe de cómo se encontró. Por eso, al
            abrir un par desde el ranking con «Analizar este par», la pestaña 3 usa la misma familia
            (la misma m) y muestra el mismo estado que la tabla; si cambias la configuración del
            análisis, el par vuelve a su familia propia (m = 2).
          </p>
        </Intuicion>
        <Ecuaciones
          formulas={[
            {
              tex: 'm = 2N,\\qquad N = \\text{pares con Engle–Granger calculado en las dos direcciones}',
              etiqueta:
                'm es dos veces N, el número de pares con Engle–Granger calculado en las dos direcciones',
            },
            {
              tex: '\\tilde p_{(i)} = \\min_{k \\ge i}\\ \\min\\!\\left(1,\\ \\frac{m\\,p_{(k)}}{k}\\right)\\quad\\text{(BH)};\\qquad c(m) = \\sum_{k=1}^{m} \\frac{1}{k}\\quad\\text{(BY multiplica por } c(m)\\text{)}',
            },
            {
              tex: '\\text{evidencia si } \\tilde p_{\\text{dirección elegida}} \\le 0{,}05\\ \\text{(y el resto del diagnóstico: estabilidad, I(1), OU)}',
            },
          ]}
        >
          <p>
            Orden canónico de la familia: series por (proveedor, símbolo), pares (i, j) con i &lt; j
            y, de cada par, [p(A sobre B), p(B sobre A)]. Quedan fuera, con su motivo, los pares sin
            Engle–Granger, los colineales, los p no calculables y los que tienen la prueba reservada
            por un estudio.
          </p>
        </Ecuaciones>
        <Ejemplo titulo="el mismo par solo y junto a 130 pruebas sin ninguna señal">
          <TablaDatos
            titulo="Familia del universo con BH"
            densa
            filas={[
              {
                familia: 'El par solo (m = 2)',
                aj: familia.soloPar.ajustados,
                evidencia: familia.soloPar.evidencia,
              },
              {
                familia: `El par junto a otras ${formatEntero(NULAS_EJEMPLO_FAMILIA)} pruebas con p = 1 (m = ${formatEntero(familia.m)})`,
                aj: familia.enFamilia.ajustados,
                evidencia: familia.enFamilia.evidencia,
              },
            ]}
            claveFila={(f) => f.familia}
            columnas={[
              { clave: 'familia', titulo: 'Familia', valor: (f) => f.familia },
              {
                clave: 'p',
                titulo: 'p (A sobre B) ; p (B sobre A)',
                numerica: true,
                valor: () => `${p3(P_EJEMPLO_FAMILIA[0])} ; ${p3(P_EJEMPLO_FAMILIA[1])}`,
              },
              {
                clave: 'aj',
                titulo: 'p ajustados (BH)',
                numerica: true,
                valor: (f) =>
                  `${p3(f.aj[0])} ; ${formatNumber(f.aj[1], { decimales: 3, minDecimales: 0 })}`,
              },
              {
                clave: 'decision',
                titulo: 'Decisión',
                valor: (f) => (f.evidencia ? 'Evidencia' : 'Evidencia insuficiente'),
              },
            ]}
          />
          <p>
            Con p = 1 en las otras 130 pruebas el resultado no depende del azar: p̃₍₁₎ =
            min(132·0,001/1 ; 132·0,02/2 ; 132·1/j …) = min(0,132 ; 1,32 ; 1 …) ={' '}
            <strong>{p3(familia.enFamilia.ajustados[0])}</strong>. Con Benjamini–Yekutieli, la misma
            familia da {p4(familia.enFamiliaBY.ajustados[0])} (c(132) = {p4(familia.enFamiliaBY.c)}
            ).
          </p>
        </Ejemplo>
        <Ejemplo titulo="BH frente a BY con m = 176 (88 pares)">
          <p>
            Un par con p = (0,0001 ; 0,0003) junto a otras {formatEntero(NULAS_EJEMPLO_BY)} pruebas
            con p = 1. c(176) = {p4(famBY.enFamiliaBY.c)}.
          </p>
          <TablaDatos
            titulo="Benjamini–Hochberg y Benjamini–Yekutieli con m = 176"
            densa
            filas={[
              {
                metodo: 'BH',
                a: bh176[0]!,
                b: bh176[1]!,
                umbral: formatNumber(umbral176.bh, 6),
                evidencia: famBY.enFamilia.evidencia,
              },
              {
                metodo: 'BY',
                a: byAj176[0]!,
                b: byAj176[1]!,
                umbral: formatNumber(umbral176.by, 7),
                evidencia: famBY.enFamiliaBY.evidencia,
              },
            ]}
            claveFila={(f) => f.metodo}
            columnas={[
              { clave: 'metodo', titulo: 'Método', valor: (f) => f.metodo },
              { clave: 'a', titulo: 'Primer p ajustado', numerica: true, valor: (f) => p4(f.a) },
              { clave: 'b', titulo: 'Segundo p ajustado', numerica: true, valor: (f) => p4(f.b) },
              {
                clave: 'umbral',
                titulo: 'Umbral del menor p (rechaza si p ≤)',
                numerica: true,
                valor: (f) => f.umbral,
              },
              {
                clave: 'dec',
                titulo: 'Decisión',
                valor: (f) => (f.evidencia ? 'Evidencia' : 'Evidencia insuficiente'),
              },
            ]}
          />
        </Ejemplo>
        <Cuidado>
          <p>
            <strong>Qué garantiza la familia y qué no.</strong> BH controla la FDR si las pruebas
            son independientes o tienen dependencia positiva. En un universo, los pares que
            comparten una serie dependen unos de otros de otra forma: si una serie no parece I(1),
            los falsos rechazos llegan en bloque.{' '}
            <strong>BH por sí solo no lo garantiza en un universo.</strong> Por eso el ranking solo
            clasifica (✅) los pares que además pasan la estabilidad (tema «Engle–Granger y estado
            del par»; MATEMATICAS §6) y las comprobaciones de I(1) (tema «Raíces unitarias: ADF y
            KPSS»; MATEMATICAS §3), y Benjamini–Yekutieli es la opción conservadora cuando sospechas
            una dependencia fuerte (muchas series del mismo sector, un índice y sus componentes), a
            costa de potencia.
          </p>
          <p className="flex flex-wrap items-center gap-1.5">
            <EtiquetaSintetico tamano="sm" />
            <span>
              Universo de demostración SINT-UNI con semilla 7 (datos simulados, no históricos): m ={' '}
              {formatEntero(SINT.m)}, {formatEntero(SINT.pruebasRechazadas)} pruebas y{' '}
              {formatEntero(SINT.paresConPAjustadoBajo)} pares con p ajustado ≤ 0,05, y{' '}
              {formatEntero(SINT.clasificados)} pares ✅: {formatEntero(SINT.verdaderos)}{' '}
              cointegrados por construcción y {formatEntero(SINT.falsos)} falsos. Con BY, los mismos{' '}
              {formatEntero(SINT.clasificados)}.
            </span>
          </p>
        </Cuidado>
      </Tema>

      <Tema titulo="El puntaje compuesto (R1)">
        <Intuicion>
          <p>
            Cada componente sᵢ resume en una escala de 0 a 1 una cualidad del par; el puntaje los
            suma con pesos visibles que puedes cambiar. Cambiar los pesos solo reordena: los
            componentes no se recalculan. El orden resume la evidencia estadística y la calidad del
            modelo en esos datos; no es una recomendación de operar ningún par ni una predicción.
            Nunca entra el PnL retrospectivo ni el periodo de prueba.
          </p>
        </Intuicion>
        <Ecuaciones
          formulas={[
            {
              tex: '\\text{puntaje} = \\sum_{i=1}^{6} w_i\\, s_i,\\qquad s_i \\in [0, 1],\\qquad w_i \\ge 0,\\quad \\sum_i w_i = 1',
              etiqueta: 'El puntaje es la suma de cada peso por su componente; los pesos suman uno',
            },
          ]}
        >
          <TablaDatos
            titulo="Los seis componentes y sus pesos por defecto"
            densa
            filas={COMPONENTES}
            claveFila={(c) => c.clave}
            columnas={[
              { clave: 'nombre', titulo: 'Componente', valor: (c) => c.nombre },
              {
                clave: 'peso',
                titulo: 'Peso por defecto',
                numerica: true,
                valor: (c) => formatNumber(PESOS_R1[c.clave], 2),
              },
              { clave: 'formula', titulo: 'Fórmula', valor: (c) => c.formula },
              { clave: 'mide', titulo: 'Con qué', valor: (c) => c.mide },
            ]}
          />
        </Ecuaciones>
        <Ejemplo titulo="un par ✅ del universo SINTÉTICO">
          <p>
            Con s = (1 ; 1 ; 1 ; {p3(S_EJEMPLO_R1.calidad_ou)} ; {p3(S_EJEMPLO_R1.costes)} ;{' '}
            {p3(S_EJEMPLO_R1.validacion)}) y los pesos por defecto (0,25 ; 0,20 ; 0,15 ; 0,15 ; 0,10
            ; 0,15): 0,25 + 0,20 + 0,15 + {p3(0.15 * S_EJEMPLO_R1.calidad_ou)} +{' '}
            {p3(0.1 * S_EJEMPLO_R1.costes)} + {p3(0.15 * S_EJEMPLO_R1.validacion)} ≈{' '}
            <strong>{p3(puntaje)}</strong>.
          </p>
        </Ejemplo>
      </Tema>

      <Tema titulo="Coste de ida y vuelta en unidades del spread (s₅)">
        <Intuicion>
          <p>
            Una operación de z_entrada a z_salida captura cerca de (z_entrada − z_salida)·σ_eq de
            spread. El coste de una operación completa (comprar y vender cada pierna una vez),
            expresado en las mismas unidades, dice qué parte de ese recorrido se lleva.
          </p>
        </Intuicion>
        <Ecuaciones
          formulas={[
            {
              tex: 'C_X^{\\log} = 2\\left[(c + s_y) + |\\beta|\\,(c + s_x)\\right],\\qquad C_X^{\\text{precios}} = 2\\left[(c + s_y)\\,P_y + |\\beta|\\,(c + s_x)\\,P_x\\right]',
            },
            {
              tex: 's_{\\text{costes}} = \\operatorname{clip}\\!\\left(1 - \\frac{C_X}{(z_e - z_s)\\,\\sigma_{eq}},\\ 0,\\ 1\\right)',
            },
          ]}
        >
          <p>
            c es la comisión y s_y, s_x el slippage de cada pierna, en fracción (pb/10.000). El 2
            cuenta la entrada y la salida. Sin préstamo ni financiación: dependen de la duración,
            que no se conoce al puntuar. Sin σ_eq válida, s_costes = 0.
          </p>
        </Ecuaciones>
        <Ejemplo titulo="comisión 5 pb, z_e = 2, z_s = 0,5">
          <TablaDatos
            titulo="Coste de ida y vuelta frente al recorrido"
            densa
            filas={costes}
            claveFila={(c) => c.caso}
            columnas={[
              { clave: 'caso', titulo: 'Caso', valor: (c) => c.caso },
              { clave: 'cx', titulo: 'C_X', numerica: true, valor: (c) => p3(c.cx) },
              {
                clave: 'rec',
                titulo: '(z_e − z_s)·σ_eq',
                numerica: true,
                valor: (c) =>
                  c.recorrido === null
                    ? '—'
                    : formatNumber(c.recorrido, { decimales: 4, minDecimales: 1 }),
              },
              {
                clave: 'coc',
                titulo: 'Cociente',
                numerica: true,
                valor: (c) => (c.cociente === null ? '—' : p3(c.cociente)),
              },
              {
                clave: 's',
                titulo: 's_costes',
                numerica: true,
                valor: (c) => (c.sigmaEq === null ? '—' : formatNumber(c.s, 2)),
              },
            ]}
          />
          <p>
            Con σ_eq = 3 % los costes se llevan alrededor de un 9 % del movimiento; con 0,5 %, más
            de la mitad.
          </p>
        </Ejemplo>
        <Cuidado>
          <p>
            El Sharpe de validación es uno de los seis componentes (peso 0,15): la validación de un
            par elegido así queda optimista. Con {formatEntero(SINT.pares)} pares y una validación
            de 300 sesiones, el mayor Sharpe esperado por puro azar sería ≈ {p4(azarRanking.emax)} ×{' '}
            {p4(azarRanking.se)} ≈ {formatNumber(azarRanking.maximo, 2)} si los pares fueran
            independientes (tema «Rejilla de umbrales y sesgo de selección»). Solo la prueba de un
            estudio, que se ejecuta una vez, no está contaminada por esa selección.
          </p>
        </Cuidado>
      </Tema>
    </SeccionAprende>
  );
}
