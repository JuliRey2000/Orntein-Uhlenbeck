import { describe, expect, it } from 'vitest';

import { DEFECTOS_ESTRATEGIA } from '@/store';

import { dimensionar, MOTIVO_SIN_CORTOS, redondearAlPar, tiempoMaximo } from './dimensionamiento';
import { contarCruces } from './graficoZ';
import {
  aApi,
  aPantalla,
  CAMPOS_COSTES,
  CAMPOS_SALIDAS,
  CAMPOS_UMBRALES,
  errorCota,
  errorUmbrales,
  validarCambioEstrategia,
} from './parametros';

const BASE = {
  beta: 0.8,
  tipoSpread: 'log' as const,
  precioY: 60,
  precioX: 170,
  capital: 10_000,
  exposicionObjetivo: 1,
  apalancamientoMax: 2,
  permitirCortos: true,
  unidadesEnteras: false,
};

describe('dimensionamiento (sección 7.3, como el motor)', () => {
  it('ejemplo de la especificación: β = 0,8, P_A = 60, P_B = 170, G = 10.000', () => {
    const r = dimensionar({ ...BASE, lado: 'largo_spread' });
    expect(r.ejecutable).toBe(true);
    expect(r.nocionalBase).toBeCloseTo(5555.5556, 3);
    expect(r.qY).toBeCloseTo(92.5926, 3);
    expect(r.qX).toBeCloseTo(-26.1438, 3);
    expect(r.exposicionBruta).toBeCloseTo(10_000, 6);
    expect(r.apalancamiento).toBeCloseTo(1, 9);
  });

  it('vender el spread invierte los signos', () => {
    const r = dimensionar({ ...BASE, lado: 'corto_spread' });
    expect(r.qY).toBeCloseTo(-92.5926, 3);
    expect(r.qX).toBeCloseTo(26.1438, 3);
  });

  it('β < 0: las dos piernas van en la misma dirección', () => {
    const r = dimensionar({ ...BASE, beta: -0.5, lado: 'largo_spread' });
    expect(r.qY).toBeGreaterThan(0);
    expect(r.qX).toBeGreaterThan(0);
  });

  it('sin cortos: β > 0 nunca es ejecutable; β < 0 solo al comprar el spread', () => {
    const sin = { ...BASE, permitirCortos: false };
    expect(dimensionar({ ...sin, lado: 'largo_spread' }).ejecutable).toBe(false);
    expect(dimensionar({ ...sin, lado: 'largo_spread' }).motivos).toEqual([MOTIVO_SIN_CORTOS]);
    expect(dimensionar({ ...sin, lado: 'corto_spread' }).ejecutable).toBe(false);
    expect(dimensionar({ ...sin, beta: -0.5, lado: 'largo_spread' }).ejecutable).toBe(true);
    expect(dimensionar({ ...sin, beta: -0.5, lado: 'corto_spread' }).ejecutable).toBe(false);
  });

  it('la exposición objetivo por encima del apalancamiento máximo se reduce al tope', () => {
    const r = dimensionar({ ...BASE, exposicionObjetivo: 3, lado: 'largo_spread' });
    expect(r.reducido).toBe(true);
    expect(r.g).toBe(20_000);
    expect(r.exposicionBruta).toBeCloseTo(20_000, 6);
    expect(r.motivos).toHaveLength(1);
  });

  it('con unidades enteras se trunca hacia cero; si una pierna queda en 0, no se opera', () => {
    const r = dimensionar({ ...BASE, unidadesEnteras: true, lado: 'corto_spread' });
    expect(r.qY).toBe(-92);
    expect(r.qX).toBe(26);
    const cero = dimensionar({
      ...BASE,
      capital: 100,
      unidadesEnteras: true,
      lado: 'largo_spread',
    });
    expect(cero.ejecutable).toBe(false);
    expect(cero.motivos.join(' ')).toContain('0 unidades');
  });

  it('spread en precios: q_A = ±G/(P_A + |β|P_B) y q_B = −β·q_A', () => {
    const r = dimensionar({ ...BASE, tipoSpread: 'precio', lado: 'largo_spread' });
    expect(r.qY).toBeCloseTo(10_000 / (60 + 0.8 * 170), 9);
    expect(r.qX).toBeCloseTo(-0.8 * r.qY, 9);
  });
});

describe('tiempo máximo (7.1)', () => {
  it('redondeo al par, como Python', () => {
    expect(redondearAlPar(2.5)).toBe(2);
    expect(redondearAlPar(3.5)).toBe(4);
    expect(redondearAlPar(7.2)).toBe(7);
  });

  it('3 × vida media con mínimo 5 y valor fijo opcional', () => {
    const p = { max_holding_mult: 3, max_holding_min: 5, max_holding_override: null };
    expect(tiempoMaximo(p, 10)).toBe(30);
    expect(tiempoMaximo(p, 1)).toBe(5);
    expect(tiempoMaximo(p, 2.5)).toBe(8); // 7,5 → 8 (al par)
    expect(tiempoMaximo({ ...p, max_holding_override: 12 }, 10)).toBe(12);
    expect(tiempoMaximo(p, null)).toBe(5);
  });
});

describe('validación de parámetros', () => {
  it('salida < entrada < stop', () => {
    expect(errorUmbrales({ exit_z: 0.5, entry_z: 2, stop_z: 3.5 })).toBeNull();
    expect(errorUmbrales({ exit_z: 0.5, entry_z: 3.5, stop_z: 3.5 })).toContain(
      'salida < entrada < stop',
    );
    expect(validarCambioEstrategia(DEFECTOS_ESTRATEGIA, 'entry_z', 4)).toContain(
      'El cambio no se aplicó',
    );
    expect(validarCambioEstrategia(DEFECTOS_ESTRATEGIA, 'exit_z', 2)).not.toBeNull();
    expect(validarCambioEstrategia(DEFECTOS_ESTRATEGIA, 'entry_z', 2.5)).toBeNull();
    expect(validarCambioEstrategia(DEFECTOS_ESTRATEGIA, 'max_holding_override', null)).toBeNull();
    expect(validarCambioEstrategia(DEFECTOS_ESTRATEGIA, 'cooldown_bars', null)).not.toBeNull();
  });

  it('cotas exclusivas, enteros y máximos', () => {
    const entrada = CAMPOS_UMBRALES.find((c) => c.clave === 'entry_z');
    const stopMonetario = CAMPOS_SALIDAS.find((c) => c.clave === 'stop_loss_pct');
    const base = CAMPOS_COSTES.find((c) => c.clave === 'day_count');
    if (!entrada || !stopMonetario || !base) throw new Error('faltan campos');
    expect(errorCota(entrada, 0)).toContain('mayor que 0');
    expect(errorCota(entrada, 0.1)).toBeNull();
    expect(errorCota(stopMonetario, 120)).toContain('menor o igual que 100');
    expect(errorCota(base, 360.5)).toContain('entero');
    expect(errorCota(base, 0)).toContain('mayor que 0');
  });

  it('escala de porcentajes sin ruido binario', () => {
    expect(aPantalla(0.07, 100)).toBe(7);
    expect(aPantalla(0.05, 100)).toBe(5);
    expect(aApi(5, 100)).toBe(0.05);
    expect(aApi(3, 100)).toBe(0.03);
    expect(aPantalla(null, 100)).toBeNull();
  });
});

describe('cruces de los umbrales', () => {
  it('cuenta cierres por encima de +entrada y por debajo de −entrada', () => {
    expect(contarCruces([0, 2.1, -2.5, null, 1.9, -1], 2)).toEqual({
      porEncima: 1,
      porDebajo: 1,
      total: 5,
    });
  });
});
