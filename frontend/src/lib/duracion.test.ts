// @vitest-environment node
import {
  estimarDuracionRanking,
  estimarRestante,
  formatDuracion,
  N_OBS_UNIVERSO_SINTETICO,
  nObsComun,
  numeroPares,
  SEGUNDOS_FIJOS_RANKING,
  UMBRAL_CONFIRMACION_S,
} from './duracion';

describe('estimarDuracionRanking (A.8, H11)', () => {
  it('435 pares con n = 1.500 → ≈ 72 s de cálculo; sin confirmación', () => {
    const e = estimarDuracionRanking(435, 1500);
    expect(e.segundosPorPar).toBeCloseTo(0.165, 6);
    expect(e.segundosCalculo).toBeCloseTo(72, 0);
    expect(e.segundos).toBeCloseTo(e.segundosCalculo + SEGUNDOS_FIJOS_RANKING, 9);
    expect(e.pideConfirmacion).toBe(false);
    expect(e.texto).toBe('≈ 0,17 s por par × 435 pares + 2 s ≈ 1 min 14 s');
  });

  it('435 pares con n = 4.000 → ≈ 191 s de cálculo; pide confirmación', () => {
    const e = estimarDuracionRanking(435, 4000);
    expect(e.segundosPorPar).toBeCloseTo(0.44, 6);
    expect(e.segundosCalculo).toBeCloseTo(191, 0);
    expect(e.pideConfirmacion).toBe(true);
    expect(e.texto).toBe('≈ 0,44 s por par × 435 pares + 2 s ≈ 3 min 13 s');
  });

  it('el umbral de confirmación es de 120 s (estrictamente por encima)', () => {
    expect(UMBRAL_CONFIRMACION_S).toBe(120);
    // Un par con n tal que T = 120 s exactos no la pide; un poco más, sí.
    const justo = estimarDuracionRanking(1, (UMBRAL_CONFIRMACION_S - 2) / 1.1e-4);
    expect(justo.segundos).toBeCloseTo(120, 9);
    expect(justo.pideConfirmacion).toBe(false);
    expect(estimarDuracionRanking(1, (UMBRAL_CONFIRMACION_S - 1.9) / 1.1e-4).pideConfirmacion).toBe(
      true,
    );
  });

  it('la demostración (14 series del universo SINTÉTICO, n = 1.500) tarda unos 17 s', () => {
    const e = estimarDuracionRanking(numeroPares(14), N_OBS_UNIVERSO_SINTETICO);
    expect(e.pares).toBe(91);
    expect(e.segundos).toBeCloseTo(17, 0);
    expect(e.pideConfirmacion).toBe(false);
  });

  it('numeroPares: S·(S − 1)/2', () => {
    expect(numeroPares(30)).toBe(435);
    expect(numeroPares(14)).toBe(91);
    expect(numeroPares(2)).toBe(1);
    expect(numeroPares(1)).toBe(0);
    expect(numeroPares(0)).toBe(0);
  });

  it('un solo par se nombra en singular', () => {
    expect(estimarDuracionRanking(1, 1500).texto).toBe('≈ 0,17 s por par × 1 par + 2 s ≈ 2 s');
  });
});

describe('formatDuracion', () => {
  it('segundos, minutos y horas, redondeados al segundo', () => {
    expect(formatDuracion(14.2)).toBe('14 s');
    expect(formatDuracion(73.8)).toBe('1 min 14 s');
    expect(formatDuracion(120)).toBe('2 min');
    expect(formatDuracion(200)).toBe('3 min 20 s');
    expect(formatDuracion(3725)).toBe('1 h 2 min 5 s');
    expect(formatDuracion(-1)).toBe('—');
    expect(formatDuracion(Number.NaN)).toBe('—');
  });
});

describe('nObsComun: n̄ ≈ mínᵢ [n_obsᵢ × (días comunes / días de cobertura de i)]', () => {
  it('series con la misma cobertura → el menor n_obs', () => {
    const s = { coverage_start: '2018-01-01', coverage_end: '2023-12-29' };
    expect(
      nObsComun([
        { ...s, n_obs: 1500 },
        { ...s, n_obs: 1490 },
      ]),
    ).toBe(1490);
  });

  it('una serie que empieza más tarde recorta a las demás en proporción', () => {
    // A cubre 2018–2023 (≈ 6 años) con 1.500 obs.; B solo 2021–2023 (3 años) con 750.
    const n = nObsComun([
      { coverage_start: '2018-01-01', coverage_end: '2023-12-31', n_obs: 1500 },
      { coverage_start: '2021-01-01', coverage_end: '2023-12-31', n_obs: 750 },
    ]);
    expect(n).not.toBeNull();
    expect(n!).toBeGreaterThan(740);
    expect(n!).toBeLessThanOrEqual(750);
  });

  it('sin solapamiento → 0; sin series → null', () => {
    expect(
      nObsComun([
        { coverage_start: '2018-01-01', coverage_end: '2019-12-31', n_obs: 500 },
        { coverage_start: '2021-01-01', coverage_end: '2023-12-31', n_obs: 750 },
      ]),
    ).toBe(0);
    expect(nObsComun([])).toBeNull();
  });
});

describe('estimarRestante (con la velocidad real)', () => {
  it('25 % en 30 s → 90 s restantes; sin progreso → null; terminado → 0', () => {
    expect(estimarRestante(0.25, 30)).toBeCloseTo(90, 9);
    expect(estimarRestante(0, 30)).toBeNull();
    expect(estimarRestante(1, 30)).toBe(0);
  });
});
