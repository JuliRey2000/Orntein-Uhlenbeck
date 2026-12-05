import { ouInvalidoPrueba, ouValidoPrueba, sinteticoPrueba } from './fixtures';
import { comparacionGeneradorEstimado, escenarioConOU, numeroDe } from './par';

describe('comparación generador frente a estimado', () => {
  it('lee solo números finitos de los parámetros del generador', () => {
    expect(numeroDe({ a: 1.5, b: 'x', c: Number.NaN }, 'a')).toBe(1.5);
    expect(numeroDe({ a: 1.5, b: 'x', c: Number.NaN }, 'b')).toBeNull();
    expect(numeroDe({ a: 1.5, b: 'x', c: Number.NaN }, 'c')).toBeNull();
    expect(numeroDe({}, 'falta')).toBeNull();
  });

  it('con OU válido: λ, vida media, σ, σ_eq y μ del generador junto a los estimados', () => {
    const filas = comparacionGeneradorEstimado(sinteticoPrueba().params, ouValidoPrueba());
    expect(filas.map((f) => f.clave)).toEqual(['lam', 'vida', 'sigma', 'sigma_eq', 'mu']);
    const porClave = Object.fromEntries(filas.map((f) => [f.clave, f]));
    expect(porClave.lam?.generador).toBe(0.05);
    expect(porClave.lam?.estimado).toBe(0.0478);
    expect(porClave.vida?.generador).toBeCloseTo(13.86, 2);
    expect(porClave.vida?.dias).toBe(true);
    expect(porClave.sigma_eq?.generador).toBeCloseTo(0.0632, 4);
    expect(porClave.mu?.etiqueta).toBe('μ (referencia estadística del modelo)');
  });

  it('sin OU válido no hay filas (no se muestran λ, μ, σ_eq ni vida media)', () => {
    expect(comparacionGeneradorEstimado(sinteticoPrueba().params, ouInvalidoPrueba())).toEqual([]);
    expect(comparacionGeneradorEstimado(sinteticoPrueba().params, null)).toEqual([]);
  });

  it('parámetros ausentes quedan como null sin romper las fórmulas', () => {
    const filas = comparacionGeneradorEstimado({}, ouValidoPrueba());
    expect(filas.every((f) => f.generador === null)).toBe(true);
  });

  it('solo compara escenarios cuyo spread es un OU', () => {
    expect(escenarioConOU('cointegrado')).toBe(true);
    expect(escenarioConOU('cointegrado_baja_correlacion')).toBe(true);
    expect(escenarioConOU('independientes')).toBe(false);
    expect(escenarioConOU('correlado_no_cointegrado')).toBe(false);
    expect(escenarioConOU(undefined)).toBe(false);
    // Los λ, μ y σ por defecto de un escenario sin OU no se presentan como «generados».
    const params = { ...sinteticoPrueba().params, scenario: 'independientes' };
    expect(comparacionGeneradorEstimado(params, ouValidoPrueba())).toEqual([]);
    const conOU = { ...sinteticoPrueba().params, scenario: 'cointegrado' };
    expect(comparacionGeneradorEstimado(conOU, ouValidoPrueba())).toHaveLength(5);
  });
});
