import type { RunConfigIn, ThresholdGridCell, ThresholdGridResult } from '@/api';

import cointegrado from './fixtures/rejilla-cointegrado.json';
import familia from './fixtures/rejilla-familia.json';
import porDefecto from './fixtures/rejilla-por-defecto.json';
import seleccion from './fixtures/rejilla-seleccion.json';
import {
  avisoRecalibracionRejilla,
  claveConfigRejilla,
  everyMinimoDelError,
  everyMinimoRejilla,
  recalibracionesRejilla,
  colorSharpe,
  combinacionesRejilla,
  descripcionCelda,
  distanciaDesempate,
  empatesDelMayor,
  escalaSharpe,
  leerValores,
  mapasPorStop,
  mayorSharpeDeValidacion,
  separarAvisos,
  SIN_OPERACIONES,
  textoCifras,
  textoSinSharpe,
  textoValores,
  TRAMA_ALFA,
  TRAMA_CSS,
  validarRejilla,
} from './rejilla';

const COINT = cointegrado as unknown as ThresholdGridResult;
const DEFECTO = porDefecto as unknown as ThresholdGridResult;
const CELDAS = COINT.cells ?? [];
const SELECCION = seleccion as unknown as ThresholdGridResult;
const FAMILIA = familia as unknown as ThresholdGridResult;

const ACTUAL = { entry_z: 2, exit_z: 0.5, stop_z: 3.5 };

function celda(
  index: number,
  entry_z: number,
  sharpe: number | null,
  n_trades = 20,
  extra: Partial<ThresholdGridCell> = {},
): ThresholdGridCell {
  return {
    index,
    entry_z,
    exit_z: 0.5,
    stop_z: 3.5,
    is_current: false,
    omitted_code: null,
    omitted_reason: null,
    n_trades,
    sharpe,
    net_pnl: 0,
    max_drawdown: 0,
    total_costs: 0,
    insufficient_sample: n_trades < 10,
    ...extra,
  };
}

describe('desempate del mayor Sharpe de validación (misma regla que el servidor)', () => {
  it('reproduce la celda del servidor con la respuesta real: empate exacto resuelto por distancia', () => {
    // Las celdas 4 (1; 0,5; 3) y 5 (1; 0,5; 3,5) tienen el mismo Sharpe (2,1109…); con los
    // umbrales actuales (2; 0,5; 3,5), la 5 está a distancia 1 y la 4 a 1,5.
    const c4 = CELDAS[4]!;
    const c5 = CELDAS[5]!;
    expect(c4.sharpe).toBe(c5.sharpe);
    expect(distanciaDesempate(c4, COINT.current)).toBe(1.5);
    expect(distanciaDesempate(c5, COINT.current)).toBe(1);
    expect(COINT.highest_index).toBe(5);
    expect(mayorSharpeDeValidacion(CELDAS, COINT.current, COINT.min_trades)).toBe(5);
    expect(empatesDelMayor(COINT).map((c) => c.index)).toEqual([4]);
  });

  it('redondea la distancia a 9 decimales: |1,7 − 2| y |2,3 − 2| empatan y gana el orden', () => {
    // En coma flotante, |1,7 − 2| = 0,30000000000000004 y |2,3 − 2| = 0,2999999999999998: sin
    // redondear ganaría la 2,3 (índice 1); redondeando empatan y gana la primera (índice 0).
    expect(Math.abs(1.7 - 2)).not.toBe(Math.abs(2.3 - 2));
    const celdas = [celda(0, 1.7, 1.2), celda(1, 2.3, 1.2)];
    expect(distanciaDesempate(celdas[0]!, ACTUAL)).toBe(0.3);
    expect(distanciaDesempate(celdas[1]!, ACTUAL)).toBe(0.3);
    expect(mayorSharpeDeValidacion(celdas, ACTUAL)).toBe(0);
    // El Sharpe se compara sin redondear: una diferencia mínima decide antes que la distancia.
    expect(mayorSharpeDeValidacion([celda(0, 1.7, 1.2), celda(1, 2.3, 1.2 + 1e-12)], ACTUAL)).toBe(
      1,
    );
  });

  it('solo cuentan las celdas evaluadas con ≥ 10 operaciones y Sharpe finito', () => {
    const celdas = [
      celda(0, 1.5, 9, 9), // n < 10
      celda(1, 1.75, 8, 30, { omitted_code: 'NO_COHERENTE', sharpe: null }),
      celda(2, 2, Number.NaN, 30),
      celda(3, 2.25, null, 30),
      celda(4, 2.5, 0.4, 10),
      celda(5, 1.25, 0.3, 50),
    ];
    expect(mayorSharpeDeValidacion(celdas, ACTUAL)).toBe(4);
    expect(mayorSharpeDeValidacion(celdas, ACTUAL, 11)).toBe(5);
  });

  it('sin ninguna celda con 10 operaciones no hay mayor valor (como el servidor)', () => {
    expect(DEFECTO.highest_index).toBeNull();
    expect(
      mayorSharpeDeValidacion(DEFECTO.cells ?? [], DEFECTO.current, DEFECTO.min_trades),
    ).toBeNull();
    expect(empatesDelMayor(DEFECTO)).toEqual([]);
  });
});

describe('K y valores de la rejilla', () => {
  it('la rejilla por defecto tiene K = 5 × 4 = 20 con el stop actual', () => {
    const v = validarRejilla(
      {
        entry_values: [1.5, 1.75, 2, 2.25, 2.5],
        exit_values: [0, 0.25, 0.5, 0.75],
        stop_values: null,
      },
      3.5,
    );
    expect(v).toEqual({ errores: {}, kTotal: 20, kCoherentes: 20 });
    expect(DEFECTO.k_evaluated).toBe(20);
  });

  it('K de la respuesta real y orden de las combinaciones (entrada → salida → stop)', () => {
    const valores = {
      entry_values: COINT.grid.entry_values!,
      exit_values: COINT.grid.exit_values!,
      stop_values: COINT.grid.stop_values ?? null,
    };
    const v = validarRejilla(valores, 3.5);
    expect(v.kCoherentes).toBe(COINT.k_evaluated);
    expect(v.kTotal).toBe(COINT.k_total);
    const combos = combinacionesRejilla(valores, 3.5);
    expect(combos.map((c) => [c.entry_z, c.exit_z, c.stop_z])).toEqual(
      CELDAS.map((c) => [c.entry_z, c.exit_z, c.stop_z]),
    );
  });

  it('las combinaciones que no cumplen salida < entrada < stop no cuentan en K', () => {
    const v = validarRejilla(
      { entry_values: [0.5, 2], exit_values: [0.5, 1], stop_values: null },
      3.5,
    );
    expect(v.kTotal).toBe(4);
    expect(v.kCoherentes).toBe(2);
    expect(v.errores).toEqual({});
    const ninguna = validarRejilla(
      { entry_values: [2], exit_values: [0.5], stop_values: [1.5] },
      3.5,
    );
    expect(ninguna.kCoherentes).toBe(0);
    expect(ninguna.errores.general).toContain('salida < entrada < stop');
  });

  it('valida las listas como la API (cantidad, signo, repetidos)', () => {
    const muchas = validarRejilla(
      { entry_values: [1, 2, 3, 4, 5, 6, 7, 8, 9], exit_values: [0], stop_values: null },
      10,
    );
    expect(muchas.errores.entry).toContain('de 1 a 8');
    const cero = validarRejilla({ entry_values: [0, 2], exit_values: [0], stop_values: null }, 3.5);
    expect(cero.errores.entry).toContain('mayores que 0');
    const negativa = validarRejilla(
      { entry_values: [2], exit_values: [-0.5], stop_values: null },
      3.5,
    );
    expect(negativa.errores.exit).toContain('mayores o iguales que 0');
    const repetidos = validarRejilla(
      { entry_values: [2], exit_values: [0.5], stop_values: [3, 3] },
      3.5,
    );
    expect(repetidos.errores.stop).toContain('repetidos');
    const cincoStops = validarRejilla(
      { entry_values: [2], exit_values: [0.5], stop_values: [3, 4, 5, 6, 7] },
      3.5,
    );
    expect(cincoStops.errores.stop).toContain('de 1 a 4');
  });

  it('lee listas en español con punto y coma y rechaza números ambiguos', () => {
    expect(leerValores('1,5; 1,75; 2')).toEqual({ valores: [1.5, 1.75, 2] });
    expect(leerValores('0.25;0,5')).toEqual({ valores: [0.25, 0.5] });
    expect(leerValores('  ')).toEqual({ valores: [] });
    const ambiguo = leerValores('2,250');
    expect('error' in ambiguo && ambiguo.error).toContain('ambiguo');
    const texto = leerValores('dos');
    expect('error' in texto && texto.error).toContain('no es un número');
    expect(textoValores([1.5, 1.75, 2])).toBe('1,5; 1,75; 2');
    expect(leerValores(textoValores([0, 0.25, 0.5, 0.75]))).toEqual({
      valores: [0, 0.25, 0.5, 0.75],
    });
  });
});

describe('mapas, color y avisos', () => {
  it('un mapa por stop: filas = entradas, columnas = salidas', () => {
    const mapas = mapasPorStop(COINT);
    expect(mapas.map((m) => m.stop)).toEqual([3, 3.5]);
    expect(mapas[1]!.celdas).toHaveLength(4);
    expect(mapas[1]!.celdas[0]).toHaveLength(3);
    expect(mapas[1]!.celdas[0]![2]!.index).toBe(5);
    expect(mapas[0]!.celdas[3]![2]!.index).toBe(22);
    // stop_values = null: un solo mapa con el stop actual.
    expect(mapasPorStop(DEFECTO).map((m) => m.stop)).toEqual([3.5]);
  });

  it('escala divergente centrada en 0 y texto con contraste', () => {
    const escala = escalaSharpe(CELDAS);
    expect(escala).toBeCloseTo(2.1109, 4);
    expect(colorSharpe(0, escala)).toEqual({
      fondo: '#efefef',
      textoClaro: false,
      pastilla: false,
    });
    expect(colorSharpe(escala, escala)).toEqual({
      fondo: '#1757ac',
      textoClaro: true,
      pastilla: false,
    });
    expect(colorSharpe(-escala, escala)).toEqual({
      fondo: '#a32627',
      textoClaro: true,
      pastilla: false,
    });
    expect(colorSharpe(10 * escala, escala).fondo).toBe('#1757ac');
    expect(escalaSharpe([])).toBe(0.5);
  });

  it('el texto de toda la escala tiene contraste ≥ 4,5:1 con el fondo efectivo, con y sin trama', () => {
    // WCAG 2.x calculado aquí aparte (no con las funciones del módulo).
    const rgb = (hex: string) =>
      [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
    const lum = ([r, g, b]: readonly number[]) => {
      const c = (v: number) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * c(r!) + 0.7152 * c(g!) + 0.0722 * c(b!);
    };
    const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const tinta = rgb('#1f2937');
    // La raya de la trama: la tinta al 22 % sobre el fondo (MapaRejilla, TRAMA_CSS).
    const raya = (f: readonly number[]) => f.map((v, k) => v * 0.78 + tinta[k]! * 0.22);
    let pastillas = 0;
    for (const trama of [false, true]) {
      for (let i = -150; i <= 150; i++) {
        const c = colorSharpe((i / 100) * 2, 2, trama);
        if (c.pastilla) {
          pastillas += 1;
          // Sobre la pastilla, la tinta sobre la superficie (blanca).
          expect(c.textoClaro).toBe(false);
          expect(ratio(lum(tinta), lum([255, 255, 255]))).toBeGreaterThanOrEqual(4.5);
          continue;
        }
        const texto = c.textoClaro ? lum([255, 255, 255]) : lum(tinta);
        const fondos = trama ? [rgb(c.fondo), raya(rgb(c.fondo))] : [rgb(c.fondo)];
        for (const f of fondos) {
          expect(ratio(texto, lum(f)), `Sharpe ${i / 50}, trama ${trama}`).toBeGreaterThanOrEqual(
            4.5,
          );
        }
      }
    }
    // Los tonos intermedios necesitan la pastilla (antes: 2,9:1 sobre la trama).
    expect(pastillas).toBeGreaterThan(0);
    expect(colorSharpe(1.48, 2).pastilla).toBe(true); // azul intermedio: 4,1:1 como mucho
    expect(colorSharpe(-1.36, 2, true).pastilla).toBe(true); // rojo con trama: 3,6:1
    expect(colorSharpe(0, 2, true).pastilla).toBe(false);
    expect(TRAMA_ALFA).toBe(0.22);
    expect(TRAMA_CSS).toContain('rgba(31, 41, 55, 0.22)');
  });

  it('B8: K = 1 en singular', () => {
    expect(textoCifras({ k: 1, se: 0.92, anos: 1.2, emaxK: 0, nulo: 0 })).toContain(
      'En esta rejilla: K = 1 combinación evaluada y un error estándar',
    );
    expect(textoCifras({ k: 24, se: 0.92, anos: 1.2, emaxK: 2, nulo: 1.8 })).toContain(
      'K = 24 combinaciones evaluadas y',
    );
  });

  it('B6: una celda evaluada sin Sharpe dice que no operó, sin «—»', () => {
    const base = CELDAS[6]!;
    const sinOp = { ...base, sharpe: null, n_trades: 0 };
    expect(textoSinSharpe(sinOp)).toBe(SIN_OPERACIONES);
    expect(SIN_OPERACIONES).toBe('sin op.');
    expect(textoSinSharpe({ n_trades: 3 })).toBe('sin Sharpe');
    const texto = descripcionCelda(sinOp, { mayor: false, actual: false });
    expect(texto).toContain('sin Sharpe de validación: no operó');
    expect(texto).not.toContain('—');
  });

  it('describe cada celda en texto (el color nunca va solo)', () => {
    const texto = descripcionCelda(CELDAS[6]!, { mayor: false, actual: false });
    expect(texto).toContain('Entrada ±1,25, salida ±0, stop ±3');
    expect(texto).toContain('9 operaciones cerradas');
    expect(texto).toContain('n < 10');
    expect(descripcionCelda(CELDAS[5]!, { mayor: true, actual: false })).toContain(
      'mayor Sharpe de validación en la rejilla',
    );
  });

  it('con selection_record, el aviso del ranking va aparte y junto al de K', () => {
    const a = separarAvisos(SELECCION);
    expect(a.seleccion[0]).toContain('Elegir el mayor de K resultados sobreajusta a la validación');
    expect(a.seleccion[1]).toContain('En esta rejilla: K = 24 combinaciones evaluadas');
    expect(a.ranking).toContain('ranking de 91 pares');
    expect(a.otras.some((n) => n.includes('ranking de 91 pares'))).toBe(false);
  });

  it('con solo fdr_family no hay aviso de selección del ranking (solo la nota de familia)', () => {
    expect(FAMILIA.config.selection_record ?? null).toBeNull();
    const a = separarAvisos(FAMILIA);
    expect(a.ranking).toBeNull();
    expect(a.otras.some((n) => n.includes('familia del universo'))).toBe(true);
    expect(separarAvisos(COINT).ranking).toBeNull();
  });

  it('la clave de la configuración ignora entrada, salida, stop y su procedencia', () => {
    const base = {
      pair: {
        a: { provider: 'synthetic', symbol: 'A' },
        b: { provider: 'synthetic', symbol: 'B' },
      },
      strategy: { entry_z: 2, allow_short: true },
      costs: {},
    } as unknown as RunConfigIn;
    const otraCelda = {
      ...base,
      strategy: { entry_z: 1.5, exit_z: 0.25, stop_z: 3, allow_short: true },
      threshold_tuning: COINT.tuning_record,
    } as unknown as RunConfigIn;
    expect(claveConfigRejilla(otraCelda)).toBe(claveConfigRejilla(base));
    const otrosCostes = { ...base, costs: { commission_bps: 9 } } as unknown as RunConfigIn;
    expect(claveConfigRejilla(otrosCostes)).not.toBe(claveConfigRejilla(base));
    const otraEstrategia = {
      ...base,
      strategy: { entry_z: 2, allow_short: false },
    } as unknown as RunConfigIn;
    expect(claveConfigRejilla(otraEstrategia)).not.toBe(claveConfigRejilla(base));
  });
});

describe('cota de la rejilla con β recalibrado (1.000 recalibraciones, como el servidor)', () => {
  it('⌈n / every⌉ recalibraciones y el «every» mínimo que cabe', () => {
    expect(recalibracionesRejilla(1500, 1)).toBe(1500);
    expect(recalibracionesRejilla(1500, 2)).toBe(750);
    expect(recalibracionesRejilla(301, 21)).toBe(15);
    expect(recalibracionesRejilla(0, 1)).toBe(0);
    expect(everyMinimoRejilla(1000)).toBe(1);
    expect(everyMinimoRejilla(1001)).toBe(2);
    expect(everyMinimoRejilla(2500)).toBe(3);
  });

  it('avisa solo si pasa de la cota; dice si el «every» mínimo cabe en la ventana', () => {
    expect(avisoRecalibracionRejilla(null, 1500)).toBeNull();
    expect(avisoRecalibracionRejilla({ window: 252, every: 1 }, null)).toBeNull();
    expect(avisoRecalibracionRejilla({ window: 252, every: 1 }, 1000)).toBeNull();
    const a = avisoRecalibracionRejilla({ window: 252, every: 1 }, 1001)!;
    expect(a).toMatchObject({ recalibraciones: 1001, everyMinimo: 2, cabeEnVentana: true });
    expect(a.texto).toContain('volvería a estimar β unas 1.001 veces');
    expect(a.texto).not.toContain('alarga la ventana');
    const estrecha = avisoRecalibracionRejilla({ window: 1, every: 1 }, 2500)!;
    expect(estrecha.cabeEnVentana).toBe(false);
    expect(estrecha.texto).toContain('y alarga la ventana de estimación');
  });

  it('lee details.every_minimo del 400 del servidor', () => {
    expect(everyMinimoDelError({ every_minimo: 3 })).toBe(3);
    expect(everyMinimoDelError({ every_minimo: '3' })).toBeNull();
    expect(everyMinimoDelError({})).toBeNull();
  });
});
