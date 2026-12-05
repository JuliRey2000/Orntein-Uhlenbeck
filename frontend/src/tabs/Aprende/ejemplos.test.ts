import { describe, expect, it } from 'vitest';

import {
  benjaminiHochberg,
  coberturaBetaLog,
  comparacionCorrecciones,
  correlacionCointegradoBaja,
  costeDiasNaturales,
  costeTransaccion,
  desviacionAcumulada,
  desviacionDiariaSpread,
  dimensionarLog,
  division,
  drawdown,
  errorEstandarSharpe,
  estadisticasOperaciones,
  eulerFrenteExacta,
  fallidasParaInestable,
  leerPValues,
  minimoComunes,
  movimientoBruto,
  nEfectivo,
  numeroVentanas,
  ouDesdeAR1,
  P_EJEMPLO_BH,
  paresUniverso,
  pnlFrenteSpread,
  rendimientosLog,
  rendimientosSimples,
  retornoAnualizado,
  sharpe,
  sigmaEq,
  tablaCondicional,
  tiempoCaminoMedio,
  tiempoMaximo,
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
