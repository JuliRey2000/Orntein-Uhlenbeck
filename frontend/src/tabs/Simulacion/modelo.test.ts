import { simulacionPrueba } from './fixtures';
import {
  barrasHistograma,
  cruzaron,
  EJEMPLOS,
  ejemploActivo,
  fraccionRestante,
  indicesMuestra,
  PARAMETROS_INICIALES,
  peticionParSintetico,
  peticionSimulacion,
  teoriaOU,
  validarParametros,
  veredictoVidaMedia,
} from './modelo';

describe('validarParametros', () => {
  it('acepta los valores iniciales', () => {
    expect(validarParametros(PARAMETROS_INICIALES)).toEqual([]);
  });

  it('explica cada problema en español', () => {
    const errores = validarParametros({
      ...PARAMETROS_INICIALES,
      lam: 0,
      sigma: -1,
      x0: 0,
      horizonte: 3000,
      trayectorias: 0,
      dibujadas: 101,
      semilla: 1.5,
    });
    expect(errores).toEqual([
      'λ debe ser un número mayor que 0.',
      'σ debe ser un número mayor que 0.',
      expect.stringContaining('X₀ debe ser distinto de μ'),
      'El horizonte debe ser un entero entre 1 y 2.520 días de negociación.',
      'Las trayectorias deben ser un entero entre 1 y 500.',
      'Las trayectorias dibujadas deben ser un entero entre 0 y 100.',
      'La semilla debe ser un entero mayor o igual que 0.',
    ]);
  });

  it('rechaza valores no finitos', () => {
    expect(validarParametros({ ...PARAMETROS_INICIALES, lam: Number.NaN })).toHaveLength(1);
    expect(validarParametros({ ...PARAMETROS_INICIALES, mu: Number.POSITIVE_INFINITY })).toEqual(
      expect.arrayContaining(['μ debe ser un número.']),
    );
  });
});

describe('peticiones a la API', () => {
  it('simulación: traduce los nombres y nunca pide más dibujadas que simuladas', () => {
    expect(peticionSimulacion(PARAMETROS_INICIALES)).toEqual({
      lam: 0.05,
      mu: 0,
      sigma: 0.02,
      x0: 0.1,
      horizon: 252,
      n_paths: 200,
      seed: 42,
      paths_returned: 50,
    });
    expect(
      peticionSimulacion({ ...PARAMETROS_INICIALES, trayectorias: 10, dibujadas: 50 })
        .paths_returned,
    ).toBe(10);
  });

  it('par sintético: escenario cointegrado con los mismos λ, μ, σ, X₀ y semilla', () => {
    expect(peticionParSintetico({ ...PARAMETROS_INICIALES, semilla: 7 })).toEqual({
      scenario: 'cointegrado',
      seed: 7,
      ou_lambda: 0.05,
      ou_mu: 0,
      ou_sigma: 0.02,
      x0: 0.1,
    });
  });
});

describe('teoriaOU', () => {
  it('reproduce el ejemplo de la especificación (λ = 0,05; σ = 0,02)', () => {
    const t = teoriaOU(PARAMETROS_INICIALES);
    expect(t.b).toBeCloseTo(0.9512, 4);
    expect(t.sigmaEq).toBeCloseTo(0.0632, 4);
    expect(t.vidaMedia).toBeCloseTo(13.86, 2);
    expect(t.zInicial).toBeCloseTo(1.58, 2);
  });

  it('veredicto de la vida media frente al rango operable', () => {
    expect(veredictoVidaMedia(0.69, 1, 126)).toBe('demasiado_rapida');
    expect(veredictoVidaMedia(13.9, 1, 126)).toBe('en_rango');
    expect(veredictoVidaMedia(173, 1, 126)).toBe('demasiado_lenta');
  });

  it('los ejemplos lento y rápido caen fuera del rango por defecto', () => {
    const vida = (id: string) => {
      const e = EJEMPLOS.find((x) => x.id === id)!;
      return teoriaOU({ ...PARAMETROS_INICIALES, ...e.cambios }).vidaMedia;
    };
    expect(veredictoVidaMedia(vida('base'), 1, 126)).toBe('en_rango');
    expect(veredictoVidaMedia(vida('lenta'), 1, 126)).toBe('demasiado_lenta');
    expect(veredictoVidaMedia(vida('rapida'), 1, 126)).toBe('demasiado_rapida');
  });
});

describe('transformaciones de la respuesta', () => {
  it('fracción restante: 1 al inicio, teórica e^{−λt} y nulos conservados', () => {
    const f = fraccionRestante(simulacionPrueba());
    expect(f.t).toEqual([0, 1, 2, 3, 4]);
    expect(f.teorica[0]).toBe(1);
    expect(f.teorica[1]).toBeCloseTo(0.951, 3);
    expect(f.empirica[3]).toBeNull();
    expect(f.empirica[4]).toBeCloseTo(0.5, 6);
  });

  it('fracción restante: omite instantes nulos de la malla', () => {
    const f = fraccionRestante(simulacionPrueba({ time_grid: [0, null, 2, 3, 4] }));
    expect(f.t).toEqual([0, 2, 3, 4]);
    expect(f.teorica).toHaveLength(4);
  });

  it('histograma: centro y ancho de cada intervalo', () => {
    expect(barrasHistograma({ bins: [0, 2, 4], counts: [3, 1] })).toEqual([
      { desde: 0, hasta: 2, centro: 1, ancho: 2, cuenta: 3 },
      { desde: 2, hasta: 4, centro: 3, ancho: 2, cuenta: 1 },
    ]);
    expect(barrasHistograma({ bins: [], counts: [] })).toEqual([]);
  });

  it('muestra de índices: incluye la primera y la última', () => {
    expect(indicesMuestra(0, 5)).toEqual([]);
    expect(indicesMuestra(3, 5)).toEqual([0, 1, 2]);
    const m = indicesMuestra(253, 9);
    expect(m[0]).toBe(0);
    expect(m.at(-1)).toBe(252);
    expect(m).toHaveLength(9);
  });

  it('cruzaron y ejemplo activo', () => {
    expect(cruzaron(simulacionPrueba())).toBe(1);
    expect(ejemploActivo(PARAMETROS_INICIALES)?.id).toBe('base');
    expect(ejemploActivo({ ...PARAMETROS_INICIALES, lam: 0.07 })).toBeUndefined();
  });
});
