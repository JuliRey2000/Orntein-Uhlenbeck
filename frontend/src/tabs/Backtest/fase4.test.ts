import type { BacktestOut, WalkForwardWindowOut } from '@/api';
import { textoPotenciaTramos as textoPotenciaTramosEstrategia } from '@/tabs/Estrategia/textos';

import {
  cambiaDireccion,
  claveParCompleta,
  configConBeta,
  filasComparacion,
  resumenTramos,
  textoOpero,
  textoVidaMedia,
} from './fase4';
import betaFijo from './fixtures/backtest-beta-fijo.json';
import betaRecalibrado from './fixtures/backtest-beta-recalibrado.json';
import {
  AYUDAS_AVANCE,
  contarVentanas,
  etiquetaAdfTramos,
  MINIMO_AVANCE,
  NOTA_RANGO_AVANCE,
  textoNoEsUnUnicoOU,
  textoPotenciaAvance,
  textoPotenciaTramos,
  textoSeleccionRanking,
} from './textos';

const FIJO = (betaFijo as unknown as BacktestOut).segments!.validacion!;
const RECAL = (betaRecalibrado as unknown as BacktestOut).segments!.validacion!;

function ventana(p: Partial<WalkForwardWindowOut>): WalkForwardWindowOut {
  return {
    k: 1,
    estimation_label: 'Ventana de estimación 1',
    evaluation_label: 'Tramo de evaluación 1',
    estimation_start: '2018-01-01',
    estimation_end: '2019-12-31',
    evaluation_start: '2020-01-01',
    evaluation_end: '2020-06-30',
    n_estimation: 504,
    n_evaluation: 126,
    status: 'evidencia',
    status_label: '✅ Evidencia',
    illustrative: false,
    traded: true,
    ou_valid: true,
    half_life: 7.1,
    n_trades: 3,
    n_end_of_window_exits: 0,
    gross_pnl: 0,
    total_costs: 0,
    net_pnl: 0,
    insufficient_sample: true,
    ...p,
  };
}

describe('aritmética de las ventanas (B.1)', () => {
  it('n_ventanas = ⌊(n − E)/V⌋ y r = (n − E) mod V, con los ejemplos de la especificación', () => {
    expect(contarVentanas(1200)).toEqual({ ventanas: 5, sinUsar: 66 });
    expect(contarVentanas(2320)).toEqual({ ventanas: 14, sinUsar: 52 });
    expect(contarVentanas(960)).toEqual({ ventanas: 3, sinUsar: 78 });
    expect(contarVentanas(630)).toEqual({ ventanas: 1, sinUsar: 0 });
    expect(contarVentanas(629)).toBeNull();
    expect(MINIMO_AVANCE).toBe(630);
  });

  it('A13: la fórmula visible usa n_ventanas, como Aprende; K queda para la rejilla', () => {
    expect(AYUDAS_AVANCE.formulaVentanas).toMatch(/^n_\{\\text\{ventanas\}\} = /);
    expect(AYUDAS_AVANCE.formulaVentanas).not.toMatch(/(^|[^_])K\s*=/);
  });
});

describe('textos obligatorios: los mismos que el servidor', () => {
  it('potencia con 504 observaciones (B.5) y rango', () => {
    expect(textoPotenciaAvance(720)).toBe(
      'Cada ventana estima con 504 observaciones, frente a 720 de la formación completa: la prueba de Engle–Granger (y la regla de validez del OU, 0 < b < 1 y la ADF rechaza, que usa esa misma prueba) tiene menos potencia. Más ventanas de un par cointegrado de verdad saldrán «sin operar», y esto no prueba que la relación se haya roto.',
    );
    // H68: con una formación de 504 observaciones o menos no dice «menos potencia».
    expect(textoPotenciaAvance(504)).toBe(
      'Cada ventana estima con 504 observaciones, tantas como las 504 de la formación completa: frente a ella no pierde potencia. Aun así, con 504 observaciones la prueba de Engle–Granger (y la regla de validez del OU, 0 < b < 1 y la ADF rechaza, que usa esa misma prueba) puede no detectar una relación real: una ventana «sin operar» no prueba que la relación se haya roto.',
    );
    expect(textoPotenciaAvance(450)).toBe(
      'Cada ventana estima con 504 observaciones, más que las 450 de la formación completa: frente a ella no pierde potencia. Aun así, con 504 observaciones la prueba de Engle–Granger (y la regla de validez del OU, 0 < b < 1 y la ADF rechaza, que usa esa misma prueba) puede no detectar una relación real: una ventana «sin operar» no prueba que la relación se haya roto.',
    );
    expect(NOTA_RANGO_AVANCE).toBe(
      'Las ventanas recorren solo formación y validación; el periodo de prueba sigue reservado.',
    );
  });

  it('C.5: «no es un único OU» y la potencia de un tramo', () => {
    expect(textoNoEsUnUnicoOU(21)).toContain('cada 21 días: X_t = f(y_t) − α_k − β_k·f(x_t).');
    expect(textoPotenciaTramos(252)).toMatch(
      /^Potencia\. Cada β de la recalibración se estima con las 252 observaciones anteriores/,
    );
  });

  it('H83: la nota de potencia y el ADF de los tramos se adaptan a la ventana', () => {
    expect(textoPotenciaTramos(252)).toContain('Con tan pocas, la prueba ADF tiene poca potencia');
    // El texto de ventana larga es el de `recalibration_power_note` del backend, con 504.
    expect(textoPotenciaTramos(504)).toBe(
      'Potencia. Cada β de la recalibración se estima con las 504 observaciones anteriores a su tramo de recalibración. Con más de 252, la prueba ADF gana potencia: con un OU verdadero de vida media de 14 días, rechaza la raíz unitaria en un tercio de las ventanas de 252 y en el 82 % de las de 504. Aun así, la regla no cambia con la ventana: un tramo de recalibración solo exige 0 < b̂ < 1 y el ADF de su ventana se muestra sin decidir. La otra cara: un tramo de recalibración válido no prueba que la relación siga viva. Con una relación rota, casi todos los tramos de recalibración siguen teniendo 0 < b̂ < 1. La evidencia de cointegración del par es la de la formación; la recalibración no la renueva.',
    );
    for (const [ventana, texto] of [
      [253, '253'],
      [2520, '2.520'],
    ] as const) {
      const nota = textoPotenciaTramos(ventana);
      expect(nota).toContain(`con las ${texto} observaciones anteriores`);
      expect(nota).not.toContain('tan pocas');
    }
    // La copia de «5. Estrategia» (las pestañas no se importan entre sí) dice lo mismo.
    for (const ventana of [60, 252, 253, 504, 2520]) {
      expect(textoPotenciaTramosEstrategia(ventana)).toBe(textoPotenciaTramos(ventana));
    }
    expect(etiquetaAdfTramos(252)).toBe('informativo, baja potencia con 252 observaciones');
    expect(etiquetaAdfTramos(1008)).toBe('informativo, con 1.008 observaciones');
    expect(etiquetaAdfTramos(null)).toBe('informativo');
  });

  it('H79: la lectura de la fórmula del número de ventanas dice n_ventanas, no K', () => {
    expect(AYUDAS_AVANCE.etiquetaFormulaVentanas).toMatch(/^El número de ventanas, n_ventanas, es/);
    expect(AYUDAS_AVANCE.etiquetaFormulaVentanas).not.toMatch(/\bK\b/);
    expect(AYUDAS_AVANCE.formulaVentanas).toContain('n_{\\text{ventanas}}');
  });

  it('nota de selección (H28) idéntica a la del servidor', () => {
    const servidor = (betaFijo as unknown as BacktestOut).notes?.[0];
    expect(textoSeleccionRanking(91)).toBe(servidor);
  });
});

describe('ventanas del avance', () => {
  it('la vida media solo con el OU válido; si no, la razón', () => {
    expect(textoVidaMedia(ventana({}))).toBe('7,1 días de negociación');
    expect(textoVidaMedia(ventana({ ou_valid: false, half_life: null }))).toBe('— (OU no válido)');
    // Aunque llegara un número, sin OU válido no se muestra (§17).
    expect(textoVidaMedia(ventana({ ou_valid: false, half_life: 9 }))).toBe('— (OU no válido)');
  });

  it('«Sin operar» con la causa en español', () => {
    expect(textoOpero(ventana({}))).toBe('Sí');
    expect(textoOpero(ventana({ traded: false, not_traded_code: 'OU_NO_VALIDO' }))).toBe(
      'Sin operar: El ajuste OU no es válido (sin vida media ni bandas)',
    );
  });

  it('marca el cambio de dependiente respecto a la ventana anterior', () => {
    const vs = [
      ventana({ k: 1, dependent: 'B' }),
      ventana({ k: 2, dependent: 'A' }),
      ventana({ k: 3, dependent: 'A' }),
    ];
    expect(vs.map((_, i) => cambiaDireccion(vs, i))).toEqual([false, true, false]);
  });

  it('la clave del par incluye ejecutables e instantáneas', () => {
    const base = {
      a: { provider: 'synthetic', symbol: 'X', snapshot_id: 's1' },
      b: { provider: 'synthetic', symbol: 'Y', snapshot_id: 's2' },
      execA: null,
      execB: null,
    };
    expect(claveParCompleta(base)).not.toBe(
      claveParCompleta({ ...base, a: { ...base.a, snapshot_id: 's3' } }),
    );
  });
});

describe('comparación de β (C.4)', () => {
  it('configConBeta: quita o pone la recalibración y nunca pide la prueba', () => {
    const base = {
      pair: {
        a: { provider: 'synthetic', symbol: 'X' },
        b: { provider: 'synthetic', symbol: 'Y' },
      },
      strategy: { entry_z: 1.5 },
      include_test: false,
    };
    expect(configConBeta(base, null).strategy).toEqual({ entry_z: 1.5, beta_recalibration: null });
    expect(configConBeta(base, { window: 252, every: 21 }).strategy).toEqual({
      entry_z: 1.5,
      beta_recalibration: { window: 252, every: 21 },
    });
    expect(configConBeta(base, null).include_test).toBe(false);
  });

  it('filas: rebalanceos y su coste aparte, y diferencia recalibrado − fijo', () => {
    const filas = filasComparacion(FIJO.metrics!, RECAL.metrics!, RECAL.rebalancing!, 'USD');
    const fila = (clave: string) => filas.find((f) => f.clave === clave)!;
    expect(fila('rebalanceos')).toMatchObject({
      fijo: '0 (β fijo)',
      recalibrado: '2',
      diferencia: '+2',
    });
    expect(fila('coste-rebalanceos').recalibrado).toBe('0,08 USD');
    expect(fila('sharpe').diferencia).toBe('+0,22');
    expect(fila('operaciones').diferencia).toBe('+1');
    expect(filas.map((f) => f.metrica).join(' ')).not.toMatch(/mejor|óptim/i);
  });

  it('resumen de tramos: válidos y con ADF que rechaza', () => {
    expect(resumenTramos(RECAL.rebalancing!.segments)).toEqual({
      total: 15,
      validos: 15,
      adfRechaza: 15,
      conEstimacion: 15,
    });
  });

  it('B4: sin b̂ en ningún tramo (datos insuficientes) lo cuenta', () => {
    const sinDatos = RECAL.rebalancing!.segments.map((s) => ({
      ...s,
      valid: false,
      b_hat: null,
      adf_pvalue: null,
      adf_rejects: null,
    }));
    expect(resumenTramos(sinDatos)).toEqual({
      total: 15,
      validos: 0,
      adfRechaza: 0,
      conEstimacion: 0,
    });
  });
});
