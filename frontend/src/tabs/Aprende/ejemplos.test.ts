import { describe, expect, it } from 'vitest';

import fixtureRanking from '@/tabs/Cointegracion/fixtures/ranking.json';
import { PESOS_POR_DEFECTO } from '@/tabs/Cointegracion/puntaje';

import {
  ajustadosBH,
  armonico,
  benjaminiHochberg,
  benjaminiYekutieli,
  coberturaBetaLog,
  combinacionesRejilla,
  comparacionCorrecciones,
  componenteCointegracion,
  COMPONENTES_R1,
  componenteVidaMedia,
  correlacionCointegradoBaja,
  costeDiasNaturales,
  costeIdaVuelta,
  costeTransaccion,
  derivaBetaFijo,
  desviacionAcumulada,
  desviacionDiariaSpread,
  dimensionarLog,
  division,
  drawdown,
  ENTRADAS_REJILLA,
  errorEstandarSharpe,
  errorEstandarSharpeValidacion,
  estadisticasOperaciones,
  eulerFrenteExacta,
  fallidasParaInestable,
  familiaUniverso,
  K_EJEMPLO_MAXIMO,
  leerPValues,
  MAXIMO_REJILLA,
  maximoEsperadoNormales,
  maximoPorAzar,
  metricasAgregado,
  minimoComunes,
  movimientoBruto,
  nEfectivo,
  NULAS_EJEMPLO_BY,
  NULAS_EJEMPLO_FAMILIA,
  numeroVentanas,
  ouDesdeAR1,
  P_EJEMPLO_BH,
  P_EJEMPLO_BY,
  P_EJEMPLO_FAMILIA,
  paresUniverso,
  PESOS_R1,
  PNL_EJEMPLO_AGREGADO,
  pnlFrenteSpread,
  POTENCIA_TRAMOS,
  POTENCIA_VENTANAS_AVANCE,
  puntajeCostes,
  puntajeR1,
  rebalanceoPiernaX,
  rendimientosLog,
  rendimientosSimples,
  retornoAnualizado,
  S_EJEMPLO_R1,
  SALIDAS_REJILLA,
  sharpe,
  sigmaEq,
  tablaCondicional,
  tiempoCaminoMedio,
  tiempoMaximo,
  umbralMenorP,
  UNIVERSO_SINTETICO_SEMILLA_7,
  ventanasAvance,
  vidaMedia,
  zRestandoDosVeces,
} from './ejemplos';

/** Los valores esperados son los de docs/MATEMATICAS.md (con su redondeo). */
describe('ejemplos de Aprende frente a MATEMATICAS.md', () => {
  it('rendimientos: 100 → 110 → 100 (sección 1)', () => {
    const log = rendimientosLog([100, 110, 100]);
    const simples = rendimientosSimples([100, 110, 100]);
    expect(log[0]).toBeCloseTo(0.0953, 4);
    expect(log[1]).toBeCloseTo(-0.0953, 4);
    expect(log[0]! + log[1]!).toBeCloseTo(0, 12);
    expect(simples[0]).toBeCloseTo(0.1, 10);
    expect(simples[1]).toBeCloseTo(-0.0909, 4);
    expect(simples[0]! + simples[1]!).toBeCloseTo(0.0091, 4);
  });

  it('correlación 0,9 sin cointegración y cointegración con correlación 0,35 (sección 2.2)', () => {
    const d = desviacionDiariaSpread(0.01, 0.9);
    expect(d).toBeCloseTo(0.00447, 5);
    expect(desviacionAcumulada(d, 250)).toBeCloseTo(0.0707, 3);
    expect(desviacionAcumulada(d, 1000)).toBeCloseTo(0.1414, 3);
    const c = correlacionCointegradoBaja(0.01, 0.5, 0.03);
    expect(c.sigmaEq).toBeCloseTo(0.03, 10);
    expect(c.desvDeltaX).toBeCloseTo(0.0266, 4);
    expect(c.corr).toBeCloseTo(0.35, 2);
    expect(c.vidaMedia).toBeCloseTo(1.39, 2);
  });

  it('Benjamini–Hochberg con m = 10 (sección 5.3)', () => {
    const filas = benjaminiHochberg(P_EJEMPLO_BH, 0.05);
    expect(filas.map((f) => Number(f.ajustado.toFixed(4)))).toEqual([
      0.01, 0.02, 0.04, 0.075, 0.09, 0.15, 0.2857, 0.4375, 0.6667, 0.85,
    ]);
    expect(filas.map((f) => f.rechaza)).toEqual([
      true,
      true,
      true,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
    expect(filas[3]!.umbral).toBeCloseTo(0.02, 10);
    expect(comparacionCorrecciones(P_EJEMPLO_BH)).toEqual({
      sinCorreccion: 5,
      bh: 3,
      bonferroni: 2,
      umbralBonferroni: 0.005,
    });
  });

  it('Benjamini–Hochberg con un solo par, m = 2 (sección 5.4)', () => {
    const ajustados = (ps: number[]) =>
      benjaminiHochberg(ps)
        .sort((x, y) => x.original - y.original)
        .map((f) => Number(f.ajustado.toFixed(4)));
    expect(ajustados([0.03, 0.4])).toEqual([0.06, 0.4]);
    expect(ajustados([0.03, 0.045])).toEqual([0.045, 0.045]);
    expect(ajustados([0.02, 0.6])).toEqual([0.04, 0.6]);
  });

  it('BH conserva el orden original y acota en 1', () => {
    const filas = benjaminiHochberg([0.9, 0.5, 0.99]);
    expect(filas.map((f) => f.original)).toEqual([1, 0, 2]);
    expect(Math.max(...filas.map((f) => f.ajustado))).toBeLessThanOrEqual(1);
  });

  it('universo y falsos positivos (sección 5.1)', () => {
    expect(paresUniverso(30)).toEqual({ pares: 435, direcciones: 870 });
  });

  it('lee p-values con coma o punto y separa los no válidos', () => {
    expect(leerPValues('0,001; 0.04\n0,5 abc 1,5 1e-3')).toEqual({
      valores: [0.001, 0.04, 0.5, 0.001],
      invalidos: ['abc', '1,5'],
    });
  });

  it('ventanas de estabilidad (sección 6.2)', () => {
    expect(numeroVentanas(1500)).toBe(20);
    expect(numeroVentanas(500)).toBe(4);
    expect(numeroVentanas(200)).toBe(0);
    expect(fallidasParaInestable(20)).toBe(9);
  });

  it('cobertura con β logarítmico y α restado dos veces (sección 7)', () => {
    const c = coberturaBetaLog(50, 200, 1, 100);
    expect(c.correcto.accionesB).toBe(25);
    expect(c.correcto.nocionalB).toBe(5000);
    expect(c.incorrecto.nocionalB).toBe(20000);
    expect(zRestandoDosVeces(0, 0.3, 0.05)).toBeCloseTo(-6, 10);
  });

  it('Euler frente a la transición exacta (sección 8.2)', () => {
    expect(eulerFrenteExacta(0.05).exacta).toBeCloseTo(0.9512, 4);
    expect(eulerFrenteExacta(0.5).exacta).toBeCloseTo(0.6065, 4);
    expect(eulerFrenteExacta(0.5).euler).toBe(0.5);
  });

  it('estimador AR(1) → OU (sección 8.3)', () => {
    const ou = ouDesdeAR1(0.0004, 0.95, 0.0195)!;
    expect(ou.lam).toBeCloseTo(0.0513, 4);
    expect(ou.mu).toBeCloseTo(0.008, 6);
    expect(ou.sigma).toBeCloseTo(0.02, 4);
    expect(ou.sigmaEq).toBeCloseTo(0.0624, 4);
    expect(ou.vidaMedia).toBeCloseTo(13.5, 1);
    expect(ouDesdeAR1(0, 1, 0.01)).toBeNull();
    expect(ouDesdeAR1(0, -0.2, 0.01)).toBeNull();
    expect(vidaMedia(-Math.log(0.4))).toBeCloseTo(0.76, 2);
  });

  it('media y varianza condicionales desde z = 2 (sección 8.4)', () => {
    const p = { lam: 0.05, mu: 0, sigma: 0.02 };
    const se = sigmaEq(p.lam, p.sigma);
    expect(se).toBeCloseTo(0.0632, 4);
    expect(vidaMedia(p.lam)).toBeCloseTo(13.9, 1);
    const filas = tablaCondicional(p, 2 * se, [1, 5, 14, 20, 60]);
    expect(filas.map((f) => Number(f.media.toFixed(4)))).toEqual([
      0.1203, 0.0985, 0.0628, 0.0465, 0.0063,
    ]);
    expect(filas.map((f) => Number(f.z.toFixed(2)))).toEqual([1.9, 1.56, 0.99, 0.74, 0.1]);
    expect(filas.map((f) => Number(f.desv.toFixed(4)))).toEqual([
      0.0195, 0.0397, 0.0549, 0.0588, 0.0632,
    ]);
    expect(filas[0]!.inferior).toBeCloseTo(0.0821, 4);
    expect(filas[3]!.inferior).toBeCloseTo(-0.0687, 4);
    expect(tiempoCaminoMedio(2, 0.5, 0.05)).toBeCloseTo(27.7, 1);
    expect(tiempoMaximo(13.9)).toBe(42);
    expect(tiempoMaximo(1)).toBe(5);
  });

  it('n efectivo para estimar μ (sección 8.6)', () => {
    const r = nEfectivo(Math.exp(-0.05), 5000);
    expect(r.nEfectivo).toBeCloseTo(125, 0);
    expect(r.eeRelativo).toBeCloseTo(0.089, 3);
  });

  it('dimensionamiento con spread logarítmico (sección 12.1)', () => {
    const d = dimensionarLog(10_000, 0.8, 60, 170);
    expect(d.N).toBeCloseTo(5555.56, 2);
    expect(d.qA).toBeCloseTo(92.59, 2);
    expect(d.qB).toBeCloseTo(-26.14, 2);
    expect(d.bruta).toBeCloseTo(10_000, 6);
    expect(d.neta).toBeCloseTo(1111.11, 2);
  });

  it('división 60/20/20 y mínimo de observaciones (sección 13.1)', () => {
    expect(division(1500)).toEqual({ formacion: 900, validacion: 300, prueba: 300 });
    expect(minimoComunes(500)).toBe(834);
  });

  it('PnL real frente a N·ΔX (sección 14.2)', () => {
    const e1 = pnlFrenteSpread(100, -50, [50, 55], [100, 108], 5000);
    expect(e1.real).toBeCloseTo(100, 10);
    expect(e1.aproximado).toBeCloseTo(91.75, 2);
    expect(e1.errorRelativo).toBeCloseTo(0.08, 2);
    const e2 = pnlFrenteSpread(100, -50, [50, 65], [100, 105], 5000);
    expect(e2.real).toBeCloseTo(1250, 10);
    expect(e2.aproximado).toBeCloseTo(1067.87, 2);
    expect(e2.errorRelativo).toBeCloseTo(0.15, 2);
  });

  it('costes (sección 15.2 y 15.3)', () => {
    expect(costeTransaccion(10_000)).toBeCloseTo(10, 10);
    expect(costeDiasNaturales(4444.44, 0.03, 10)).toBeCloseTo(3.65, 2);
    expect(costeDiasNaturales(4444.44, 0.03, 3)).toBeCloseTo(1.1, 2);
    expect(costeDiasNaturales(5000, 0.05, 1)).toBeCloseTo(0.68, 2);
    expect(movimientoBruto(5555.56, 0.03)).toBeCloseTo(250, 0);
    expect(movimientoBruto(5555.56, 0.005)).toBeCloseTo(41.67, 2);
  });

  it('métricas (sección 16.2 y 16.3)', () => {
    expect(sharpe(0.0004, 0.008)).toBeCloseTo(0.79, 2);
    expect(retornoAnualizado(0.1, 504)).toBeCloseTo(0.0488, 4);
    expect(drawdown(10_800, 9_900)).toBeCloseTo(-0.0833, 4);
    expect(estadisticasOperaciones([600, 400, 300, -200, -450])).toEqual({
      n: 5,
      aciertos: 0.6,
      gananciaMedia: 1300 / 3,
      perdidaMedia: -325,
      factorBeneficio: 2,
    });
    expect(estadisticasOperaciones([100]).factorBeneficio).toBeNull();
    expect(errorEstandarSharpe(2)).toBeCloseTo(0.71, 2);
  });
});

/**
 * Fase 4: los números nuevos de Aprende frente a docs/MATEMATICAS.md (§5.6, §10.1–10.2, §13.3,
 * §15.4 y §16.4), con su redondeo (G69).
 */
describe('ejemplos de la fase 4 frente a MATEMATICAS.md', () => {
  const r4 = (x: number) => Number(x.toFixed(4));

  it('familia del universo: 0,002 frente a 0,132 con 130 pruebas de p = 1 (sección 5.6)', () => {
    const f = familiaUniverso(P_EJEMPLO_FAMILIA, NULAS_EJEMPLO_FAMILIA);
    expect(f.m).toBe(132);
    expect(f.soloPar.ajustados.map(r4)).toEqual([0.002, 0.02]);
    expect(f.soloPar.evidencia).toBe(true);
    expect(f.enFamilia.ajustados.map(r4)).toEqual([0.132, 1]);
    expect(f.enFamilia.evidencia).toBe(false);
    // Con BY, la misma familia de 132 pruebas da 0,7212 (c(132) = 5,4638).
    expect(r4(f.enFamiliaBY.c)).toBe(5.4638);
    expect(r4(f.enFamiliaBY.ajustados[0])).toBe(0.7212);
  });

  it('BY con m = 176 (88 pares) y valores de referencia de c(m) (secciones 5.5 y 5.6)', () => {
    expect(r4(armonico(176))).toBe(5.7505);
    expect(r4(armonico(182))).toBe(5.784);
    expect(r4(armonico(870))).toBe(7.3463);
    expect(armonico(2)).toBe(1.5);
    const familia = [
      P_EJEMPLO_BY[0],
      P_EJEMPLO_BY[1],
      ...new Array<number>(NULAS_EJEMPLO_BY).fill(1),
    ];
    expect(familia).toHaveLength(176);
    const bh = ajustadosBH(familia);
    const by = benjaminiYekutieli(familia);
    expect(r4(bh[0]!)).toBe(0.0176);
    expect(r4(bh[1]!)).toBe(0.0264);
    expect(r4(by[0]!)).toBe(0.1012);
    expect(r4(by[1]!)).toBe(0.1518);
    const u = umbralMenorP(176);
    expect(Number(u.bh.toFixed(6))).toBe(0.000284);
    expect(Number(u.by.toFixed(7))).toBe(0.0000494);
    const f = familiaUniverso(P_EJEMPLO_BY, NULAS_EJEMPLO_BY);
    expect(f.enFamilia.evidencia).toBe(true);
    expect(f.enFamiliaBY.evidencia).toBe(false);
  });

  it('BY coincide con BH multiplicado por c(m) y acota en 1', () => {
    const ps = [0.01, 0.04, 0.03, 0.2];
    const bh = ajustadosBH(ps);
    const by = benjaminiYekutieli(ps);
    ps.forEach((_, i) => expect(by[i]).toBeCloseTo(Math.min(1, bh[i]! * armonico(4)), 12));
    expect(Math.max(...benjaminiYekutieli([0.5, 0.9, 0.99]))).toBeLessThanOrEqual(1);
  });

  it('universo SINTÉTICO con semilla 7: 5 pares ✅ verdaderos y 0 falsos (sección 5.6)', () => {
    expect(UNIVERSO_SINTETICO_SEMILLA_7).toMatchObject({
      series: 14,
      pares: 91,
      m: 182,
      pruebasRechazadas: 14,
      paresConPAjustadoBajo: 7,
      clasificados: 5,
      verdaderos: 5,
      falsos: 0,
    });
    expect(UNIVERSO_SINTETICO_SEMILLA_7.m).toBe(2 * UNIVERSO_SINTETICO_SEMILLA_7.pares);
  });

  it('puntaje R1: los pesos son los del ranking y reproducen el puntaje del servidor', () => {
    expect(PESOS_R1).toEqual(PESOS_POR_DEFECTO);
    expect(COMPONENTES_R1.reduce((s, k) => s + PESOS_R1[k], 0)).toBeCloseTo(1, 12);
    expect(Number(puntajeR1(S_EJEMPLO_R1).toFixed(3))).toBe(0.885);
    const fila = fixtureRanking.resultado.rows[0]!;
    const s = Object.fromEntries(
      COMPONENTES_R1.map((k) => [k, fila.components[k].value]),
    ) as Record<(typeof COMPONENTES_R1)[number], number>;
    expect(Math.abs(puntajeR1(s) - fila.score)).toBeLessThan(1e-12);
    expect(componenteVidaMedia(14)).toBe(1);
    expect(componenteVidaMedia(3)).toBe(0.5);
    expect(componenteVidaMedia(94.5)).toBe(0.5);
    expect(componenteVidaMedia(200)).toBe(0);
    expect(componenteCointegracion(0.05)).toBe(0.5);
    expect(componenteCointegracion(0.2)).toBe(0);
  });

  it('coste ida y vuelta en unidades del spread: 0,91 y 0,47 (sección 15.4)', () => {
    const acciones = {
      comisionPb: 5,
      slippageYPb: 5,
      slippageXPb: 5,
      beta: 1,
      spread: 'log',
    } as const;
    const cx = costeIdaVuelta(acciones);
    expect(cx).toBeCloseTo(0.004, 12);
    const ancho = puntajeCostes(cx, 0.03);
    expect(ancho.recorrido).toBeCloseTo(0.045, 12);
    expect(Number(ancho.cociente!.toFixed(3))).toBe(0.089);
    expect(Number(ancho.s.toFixed(2))).toBe(0.91);
    const estrecho = puntajeCostes(cx, 0.005);
    expect(estrecho.recorrido).toBeCloseTo(0.0075, 12);
    expect(Number(estrecho.cociente!.toFixed(3))).toBe(0.533);
    expect(Number(estrecho.s.toFixed(2))).toBe(0.47);
    expect(costeIdaVuelta({ ...acciones, slippageYPb: 10, slippageXPb: 10 })).toBeCloseTo(
      0.006,
      12,
    );
    expect(costeIdaVuelta({ ...acciones, beta: 1.5 })).toBeCloseTo(0.005, 12);
    const precios = costeIdaVuelta({ ...acciones, beta: 1.2, spread: 'precio', pY: 50, pX: 40 });
    expect(precios).toBeCloseTo(0.196, 12);
    const p = puntajeCostes(precios, 1);
    expect(Number(p.cociente!.toFixed(3))).toBe(0.131);
    expect(Number(p.s.toFixed(2))).toBe(0.87);
    expect(puntajeCostes(cx, null).s).toBe(0);
  });

  it('aritmética de las ventanas del avance (sección 13.3)', () => {
    expect(ventanasAvance(629)).toBeNull();
    const filas = [630, 1200, 1500, 2320].map((n) => {
      const v = ventanasAvance(n)!;
      return [n, v.nVentanas, v.r, v.evaluadas];
    });
    expect(filas).toEqual([
      [630, 1, 0, 126],
      [1200, 5, 66, 630],
      [1500, 7, 114, 882],
      [2320, 14, 52, 1764],
    ]);
    const v = ventanasAvance(1200)!;
    expect(v.ventanas[0]).toEqual({ k: 1, estimacion: [66, 570], evaluacion: [570, 696] });
    expect(v.ventanas[4]).toEqual({ k: 5, estimacion: [570, 1074], evaluacion: [1074, 1200] });
    // Ancladas al final: el último tramo termina en la última observación.
    expect(ventanasAvance(2320)!.ventanas.at(-1)!.evaluacion[1]).toBe(2320);
  });

  it('potencia con 504 observaciones (sección 13.3)', () => {
    expect(POTENCIA_VENTANAS_AVANCE).toEqual([
      { obs: 252, o7: 0.33 },
      { obs: 504, o7: 0.82 },
      { obs: 900, o7: 1 },
    ]);
  });

  it('métricas del agregado con capital fijo (sección 13.3)', () => {
    const m = metricasAgregado(10_000, PNL_EJEMPLO_AGREGADO);
    expect(m.rendimientos.map((x) => Number(x.toFixed(4)))).toEqual([
      0.002, -0.0035, 0.003, -0.0015, 0.001,
    ]);
    expect(m.curva).toEqual([10_000, 10_020, 9_985, 10_015, 10_000, 10_010]);
    expect(m.retornoTotal).toBeCloseTo(0.001, 12);
    expect(m.media).toBeCloseTo(0.0002, 12);
    expect(Number(m.retornoAnualizado.toFixed(4))).toBe(0.0504);
    expect(Number(m.desviacion.toFixed(7))).toBe(0.0026599);
    expect(Number(m.volatilidad.toFixed(4))).toBe(0.0422);
    expect(Number(m.sharpe.toFixed(2))).toBe(1.19);
    expect(m.drawdownMaximo).toBe(-35);
    expect(m.drawdownMaximoRelativo).toBeCloseTo(-0.0035, 12);
  });

  it('spread recalibrado: el ejemplo SINT-RUP (sección 10.1)', () => {
    const se = sigmaEq(0.1, 0.004);
    expect(Number(se.toFixed(4))).toBe(0.0089);
    const diez = derivaBetaFijo(0.4, 0.1, se);
    expect(Number(diez.anadido.toFixed(4))).toBe(0.0381);
    expect(Number(diez.sigmas.toFixed(2))).toBe(4.26);
    const cinco = derivaBetaFijo(0.4, 0.05, se);
    expect(Number(cinco.anadido.toFixed(4))).toBe(0.0195);
    expect(Number(cinco.sigmas.toFixed(2))).toBe(2.18);
    expect(rebalanceoPiernaX(1.4, 100, 'log', 50, 40)).toBeCloseTo(-175, 10);
    expect(rebalanceoPiernaX(1.4, 100, 'precio')).toBeCloseTo(-140, 10);
  });

  it('potencia de un tramo: la tabla de la sección 10.2 (POTENCIA_TRAMOS)', () => {
    expect(
      POTENCIA_TRAMOS.map((f) => [
        f.lam,
        f.vidaMedia === null ? null : Number(f.vidaMedia.toFixed(1)),
        f.ventana,
        f.o7,
        f.valida,
        f.validaVidaMedia,
      ]),
    ).toEqual([
      [0.05, 13.9, 252, 0.33, 1, 1],
      [0.05, 13.9, 504, 0.82, 1, 1],
      [0.1, 6.9, 252, 0.84, 1, 1],
      [0.1, 6.9, 504, 0.99, 1, 1],
      [0.25, 2.8, 252, 0.99, 1, 1],
      [0.25, 2.8, 504, 1, 1, 1],
      [0, null, 252, 0.07, 0.99, 0.95],
      [0, null, 504, 0.04, 0.99, 0.9],
    ]);
  });

  it('E[máx de K normales]: K = 20 → 1,8675 y la tabla de la sección 16.4', () => {
    expect(K_EJEMPLO_MAXIMO.map((K) => r4(maximoEsperadoNormales(K)))).toEqual([
      0, 0.5642, 1.163, 1.5388, 1.8675, 1.9653, 2.4737, 2.7325, 2.9941,
    ]);
    // K = 2: 1/√π exacto.
    expect(maximoEsperadoNormales(2)).toBeCloseTo(1 / Math.sqrt(Math.PI), 9);
  });

  it('error estándar del Sharpe y máximo por azar (sección 16.4)', () => {
    expect(r4(errorEstandarSharpeValidacion(300))).toBe(0.9165);
    expect(r4(errorEstandarSharpeValidacion(504))).toBe(0.7071);
    expect(r4(errorEstandarSharpeValidacion(300, 365))).toBe(1.103);
    expect(Number(maximoPorAzar(20, 300).maximo.toFixed(2))).toBe(1.71);
    expect(Number(maximoPorAzar(20, 504).maximo.toFixed(2))).toBe(1.32);
    expect(Number(maximoPorAzar(91, 300).maximo.toFixed(2))).toBe(2.27);
    expect(Number(maximoPorAzar(20, 300).anios.toFixed(2))).toBe(1.19);
  });

  it('combinaciones de la rejilla: K = 5 × 4 = 20 por defecto y 192 como máximo', () => {
    expect(combinacionesRejilla(ENTRADAS_REJILLA, SALIDAS_REJILLA, [3.5])).toEqual({
      total: 20,
      coherentes: 20,
    });
    expect(MAXIMO_REJILLA.entradas * MAXIMO_REJILLA.salidas * MAXIMO_REJILLA.stops).toBe(192);
    // Solo cuentan en K las que cumplen salida < entrada < stop.
    expect(combinacionesRejilla([1, 2], [0.5, 1.5], [1.8, 3])).toEqual({ total: 8, coherentes: 4 });
  });
});
