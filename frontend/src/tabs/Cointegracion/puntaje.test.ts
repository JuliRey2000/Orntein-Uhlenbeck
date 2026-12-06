import type { DiscardedRow, RankingResult, RankingRow, RunConfig } from '@/api';

import fixture from './fixtures/ranking.json';
import {
  CLAVES_COMPONENTES,
  ErrorPesos,
  PESOS_POR_DEFECTO,
  configDeFila,
  familiaDeFila,
  ordenarFilas,
  ordenarVista,
  pesosCompletos,
  pesosIguales,
  puntajeConPesos,
  sumaPesos,
  validarPesos,
  type Pesos,
} from './puntaje';

const RESULTADO = fixture.resultado as unknown as RankingResult;
const ESPERADOS = fixture.esperados as unknown as {
  pair_key: string;
  tipo: 'clasificada' | 'descartada_en_familia' | 'descartada_fuera_de_familia';
  con_familia: boolean;
  run_config: RunConfig;
}[];

function filaDe(pairKey: string): RankingRow | DiscardedRow {
  const fila = [...RESULTADO.rows, ...RESULTADO.discarded].find((r) => r.pair_key === pairKey);
  if (!fila) throw new Error(`No está en el fixture: ${pairKey}`);
  return fila;
}

/** Copia de una fila con otra identidad y, si se pide, otros componentes. */
function variante(
  base: RankingRow,
  a: string,
  b: string,
  cambios: Partial<Record<(typeof CLAVES_COMPONENTES)[number], number>> = {},
  p: number | null = base.p_adj_universe,
): RankingRow {
  const fila = structuredClone(base);
  fila.a = a;
  fila.b = b;
  fila.pair_key = `synthetic:${a}|synthetic:${b}`;
  fila.p_adj_universe = p;
  for (const [k, v] of Object.entries(cambios)) fila.components[k]!.value = v;
  return fila;
}

describe('pesos del puntaje', () => {
  it('los pesos por defecto son los de R1 y suman 1', () => {
    expect(PESOS_POR_DEFECTO).toEqual({
      cointegracion: 0.25,
      estabilidad: 0.2,
      vida_media: 0.15,
      calidad_ou: 0.15,
      costes: 0.1,
      validacion: 0.15,
    });
    expect(Math.abs(sumaPesos(PESOS_POR_DEFECTO) - 1)).toBeLessThan(1e-12);
    expect(validarPesos(PESOS_POR_DEFECTO)).toBeNull();
    expect(pesosCompletos(RESULTADO.weights)).toEqual(PESOS_POR_DEFECTO);
    expect(pesosCompletos({ costes: 0.2 }).costes).toBe(0.2);
  });

  it('una suma distinta de 1 da error y no se normaliza', () => {
    const p: Pesos = { ...PESOS_POR_DEFECTO, costes: 0.05 };
    expect(validarPesos(p)).toBe(
      'Los pesos suman 0,95; deben sumar 1 (no se normalizan automáticamente).',
    );
    expect(() => puntajeConPesos(RESULTADO.rows[0]!, p)).toThrow(ErrorPesos);
    expect(() => ordenarFilas(RESULTADO.rows, p)).toThrow('deben sumar 1');
    // Dentro de la tolerancia (1e-9) vale; fuera, no.
    expect(validarPesos({ ...PESOS_POR_DEFECTO, costes: 0.1 + 5e-10 })).toBeNull();
    expect(validarPesos({ ...PESOS_POR_DEFECTO, costes: 0.1 + 2e-9 })).toMatch(/suman 1,000000002/);
  });

  it('negativos y no finitos dan error', () => {
    expect(validarPesos({ ...PESOS_POR_DEFECTO, costes: -0.1, validacion: 0.35 })).toBe(
      'El peso de costes es negativo (-0,1).',
    );
    expect(validarPesos({ ...PESOS_POR_DEFECTO, vida_media: Number.NaN })).toBe(
      'El peso de vida media no es un número.',
    );
  });

  it('pesosIguales compara los seis', () => {
    expect(pesosIguales(PESOS_POR_DEFECTO, { ...PESOS_POR_DEFECTO })).toBe(true);
    expect(pesosIguales(PESOS_POR_DEFECTO, { ...PESOS_POR_DEFECTO, costes: 0.1000001 })).toBe(
      false,
    );
  });
});

describe('puntajeConPesos y orden', () => {
  it('los pesos por defecto reproducen el score del servidor (< 1e-12)', () => {
    expect(RESULTADO.rows.length).toBeGreaterThan(0);
    for (const fila of RESULTADO.rows) {
      expect(Math.abs(puntajeConPesos(fila, PESOS_POR_DEFECTO) - fila.score)).toBeLessThan(1e-12);
    }
  });

  it('ejemplo de la ayuda: s = (1; 1; 1; 0,885; 0,787; 0,492) → 0,885', () => {
    const fila = RESULTADO.rows[0]!;
    const s = CLAVES_COMPONENTES.map((k) => fila.components[k]!.value);
    expect(s.map((x) => Math.round(x * 1000) / 1000)).toEqual([1, 1, 1, 0.885, 0.787, 0.492]);
    expect(puntajeConPesos(fila, PESOS_POR_DEFECTO)).toBeCloseTo(0.885, 3);
  });

  it('con los pesos del cálculo reproduce el orden y los puestos del servidor', () => {
    const orden = ordenarFilas([...RESULTADO.rows].reverse(), pesosCompletos(RESULTADO.weights));
    expect(orden.map((f) => f.fila.pair_key)).toEqual(RESULTADO.rows.map((r) => r.pair_key));
    expect(orden.map((f) => f.puesto)).toEqual(RESULTADO.rows.map((r) => r.rank));
  });

  it('orden total y estable: puntaje, después p ajustado, después A y B, después la clave', () => {
    const base = RESULTADO.rows[0]!;
    const filas = [
      variante(base, 'ZZZ', 'AAA', {}, 0.01),
      variante(base, 'BBB', 'CCC', {}, 0.001),
      variante(base, 'bbb', 'AAA', {}, 0.001),
      variante(base, 'AAA', 'CCC', { validacion: 0 }, 1e-9),
      variante(base, 'CCC', 'DDD', {}, null),
    ];
    const esperado = ['bbb/AAA', 'BBB/CCC', 'ZZZ/AAA', 'CCC/DDD', 'AAA/CCC'];
    const nombres = (fs: ReturnType<typeof ordenarFilas>) =>
      fs.map((f) => `${f.fila.a}/${f.fila.b}`);
    expect(nombres(ordenarFilas(filas, PESOS_POR_DEFECTO))).toEqual(esperado);
    expect(nombres(ordenarFilas([...filas].reverse(), PESOS_POR_DEFECTO))).toEqual(esperado);
    // Repetir el orden no cambia nada (estable e idempotente).
    const una = ordenarFilas(filas, PESOS_POR_DEFECTO);
    expect(
      nombres(
        ordenarFilas(
          una.map((f) => f.fila),
          PESOS_POR_DEFECTO,
        ),
      ),
    ).toEqual(esperado);
  });

  it('el PnL y la prueba nunca entran en el orden', () => {
    const base = RESULTADO.rows[0]!;
    const alta = variante(base, 'AAA', 'BBB', { validacion: 0.2 });
    const baja = variante(base, 'CCC', 'DDD', { validacion: 0.1 });
    // La de puntaje más bajo tiene un PnL y un Sharpe de validación enormes y su prueba ejecutada.
    baja.validation = { ...baja.validation!, net_pnl: 1e9, sharpe: 99, n_trades: 500 };
    baja.test_column = { state: 'ejecutada', note: 'ejecutada en el estudio X (limpia)' };
    const orden = ordenarFilas([baja, alta], PESOS_POR_DEFECTO);
    expect(orden.map((f) => f.fila.a)).toEqual(['AAA', 'CCC']);
  });

  it('otros pesos reordenan sin recalcular los componentes', () => {
    const base = RESULTADO.rows[0]!;
    const costosa = variante(base, 'AAA', 'BBB', { costes: 0, validacion: 1 });
    const barata = variante(base, 'CCC', 'DDD', { costes: 1, validacion: 0 });
    const soloCostes: Pesos = { ...PESOS_POR_DEFECTO, costes: 0.25, validacion: 0 };
    expect(ordenarFilas([costosa, barata], PESOS_POR_DEFECTO)[0]!.fila.a).toBe('AAA');
    expect(ordenarFilas([costosa, barata], soloCostes)[0]!.fila.a).toBe('CCC');
    expect(costosa.components.costes!.value).toBe(0);
  });

  it('ordenarVista: p ajustado y par; los empates, por el puesto del puntaje', () => {
    const base = RESULTADO.rows[0]!;
    const filas = ordenarFilas(
      [
        variante(base, 'MMM', 'NNN', { validacion: 0 }, 0.0001),
        variante(base, 'AAA', 'BBB', {}, 0.01),
        variante(base, 'XXX', 'YYY', {}, null),
      ],
      PESOS_POR_DEFECTO,
    );
    const pares = (fs: ReturnType<typeof ordenarFilas>) => fs.map((f) => f.fila.a);
    expect(pares(filas)).toEqual(['AAA', 'XXX', 'MMM']);
    expect(pares(ordenarVista(filas, 'p_ajustado', 'ascendente'))).toEqual(['MMM', 'AAA', 'XXX']);
    expect(pares(ordenarVista(filas, 'par', 'ascendente'))).toEqual(['AAA', 'MMM', 'XXX']);
    expect(pares(ordenarVista(filas, 'puntaje', 'ascendente'))).toEqual(['MMM', 'XXX', 'AAA']);
    // El puesto es siempre el del puntaje.
    expect(ordenarVista(filas, 'par', 'ascendente').map((f) => f.puesto)).toEqual([1, 3, 2]);
  });
});

describe('configDeFila (row_run_config del backend)', () => {
  it('el fixture cubre los tres tipos de fila', () => {
    expect(ESPERADOS.map((e) => e.tipo).sort()).toEqual([
      'clasificada',
      'clasificada',
      'descartada_en_familia',
      'descartada_fuera_de_familia',
    ]);
  });

  it.each(ESPERADOS.map((e) => [e.tipo, e.pair_key, e] as const))(
    '%s %s: reproduce el RunConfig del backend',
    (_tipo, pairKey, esperado) => {
      expect(configDeFila(RESULTADO, filaDe(pairKey))).toEqual(esperado.run_config);
    },
  );

  it('familia y registro según el tipo de fila (H9)', () => {
    for (const e of ESPERADOS) {
      const cfg = configDeFila(RESULTADO, filaDe(e.pair_key));
      expect(cfg.include_test).toBe(false);
      if (e.tipo === 'clasificada') {
        expect(cfg.analysis?.fdr_family?.pvalues).toHaveLength(RESULTADO.family.m);
        expect(cfg.selection_record?.ranking_hash).toBe(RESULTADO.config.ranking_hash);
      } else if (e.tipo === 'descartada_en_familia') {
        expect(cfg.analysis?.fdr_family?.pvalues).toHaveLength(RESULTADO.family.m);
        expect(cfg.selection_record).toBeNull();
      } else {
        expect(cfg.analysis?.fdr_family).toBeNull();
        expect(cfg.selection_record).toBeNull();
      }
    }
  });

  it('familiaDeFila pone delante los dos p del propio par y el resto en orden canónico', () => {
    const fila = RESULTADO.rows[1]!;
    const familia = familiaDeFila(RESULTADO, fila)!;
    const propios = RESULTADO.family_tests.filter((t) => t.pair_key === fila.pair_key);
    expect(familia.pvalues.slice(0, 2)).toEqual([
      propios.find((t) => t.direction === 'a_sobre_b')!.p_raw,
      propios.find((t) => t.direction === 'b_sobre_a')!.p_raw,
    ]);
    const resto = RESULTADO.family_tests.filter((t) => t.pair_key !== fila.pair_key);
    expect(familia.pvalues.slice(2)).toEqual(resto.map((t) => t.p_raw));
    // Sin hash o con un solo par en la familia, no hay familia del universo.
    const sinHash = { ...RESULTADO, config: { ...RESULTADO.config, ranking_hash: null } };
    expect(familiaDeFila(sinHash, fila)).toBeNull();
    const unPar = { ...RESULTADO, family_tests: propios };
    expect(familiaDeFila(unPar, fila)).toBeNull();
  });
});
