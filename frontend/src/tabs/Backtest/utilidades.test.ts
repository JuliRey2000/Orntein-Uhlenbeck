import type { RunConfig } from '@/api';
import { DEFECTOS_ANALISIS, DEFECTOS_COSTES, DEFECTOS_ESTRATEGIA } from '@/store';

import {
  acumulada,
  cambiosParaEstudio,
  cambiosRespectoA,
  columnaNumerica,
  diferenciasConEstudio,
  drawdown,
  etiquetaEvento,
  muestraInsuficiente,
  textoMuestraInsuficiente,
  textoValor,
} from './utilidades';

const efectiva = {
  analysis: DEFECTOS_ANALISIS,
  strategy: DEFECTOS_ESTRATEGIA,
  costs: DEFECTOS_COSTES,
};

const guardada = {
  analysis: { ...DEFECTOS_ANALISIS, split: { train: 0.5, validation: 0.25, test: 0.25 } },
  strategy: { ...DEFECTOS_ESTRATEGIA },
  costs: { ...DEFECTOS_COSTES },
} as unknown as RunConfig;

describe('serie diaria', () => {
  it('drawdown: capital / máximo previo − 1', () => {
    const dd = drawdown([100, 110, 99, null, 121]);
    expect(dd[0]).toBe(0);
    expect(dd[1]).toBe(0);
    expect(dd[2]).toBeCloseTo(-0.1, 12);
    expect(dd[3]).toBeNull();
    expect(dd[4]).toBe(0);
  });

  it('acumulada trata los huecos como 0', () => {
    expect(acumulada([1, null, 2, -0.5])).toEqual([1, 1, 3, 2.5]);
  });

  it('columnaNumerica descarta lo que no es un número finito', () => {
    expect(columnaNumerica({ columns: { x: [1, 'a', null, 2.5] } }, 'x')).toEqual([
      1,
      null,
      null,
      2.5,
    ]);
    expect(columnaNumerica(null, 'x')).toEqual([]);
  });
});

describe('etiquetas y avisos', () => {
  it('eventos del motor en español', () => {
    expect(etiquetaEvento('senal_no_ejecutable')).toBe('Señal no ejecutable');
    expect(etiquetaEvento('nuevo_tipo')).toBe('nuevo tipo');
  });

  it('muestra insuficiente por debajo de 10 operaciones', () => {
    expect(muestraInsuficiente({ n_trades: 9 })).toBe(true);
    expect(muestraInsuficiente({ n_trades: 10 })).toBe(false);
    expect(textoMuestraInsuficiente({ warnings: [] })).toContain('menos de 10 operaciones');
  });

  it('valores con formato español', () => {
    expect(textoValor(0.05)).toBe('0,05');
    expect(textoValor(10000)).toBe('10.000');
    expect(textoValor(null)).toBe('automático');
    expect(textoValor(true)).toBe('sí');
  });
});

describe('cambios de un estudio', () => {
  it('sin cambios no hay diferencias (la división congelada no cuenta)', () => {
    expect(diferenciasConEstudio(guardada, efectiva)).toEqual([]);
  });

  it('solo los campos que cambian, con el valor actual del laboratorio', () => {
    const actual = {
      ...efectiva,
      strategy: { ...DEFECTOS_ESTRATEGIA, entry_z: 2.5, max_holding_override: 12 },
      costs: { ...DEFECTOS_COSTES, commission_bps: 2 },
    };
    const difs = diferenciasConEstudio(guardada, actual);
    expect(difs.map((d) => `${d.seccion}.${d.campo}`)).toEqual([
      'strategy.entry_z',
      'strategy.max_holding_override',
      'costs.commission_bps',
    ]);
    expect(cambiosParaEstudio(difs)).toEqual({
      strategy: { entry_z: 2.5, max_holding_override: 12 },
      costs: { commission_bps: 2 },
    });
  });

  it('volver a «automático» envía null explícito', () => {
    const conFijo = {
      ...guardada,
      strategy: { ...DEFECTOS_ESTRATEGIA, max_holding_override: 12 },
    } as unknown as RunConfig;
    const difs = diferenciasConEstudio(conFijo, efectiva);
    expect(cambiosParaEstudio(difs)).toEqual({ strategy: { max_holding_override: null } });
  });

  it('cargar en el laboratorio solo guarda lo que difiere de los valores por defecto', () => {
    const r = cambiosRespectoA({ ...DEFECTOS_ESTRATEGIA, entry_z: 2.5 }, DEFECTOS_ESTRATEGIA);
    expect(r.entry_z).toBe(2.5);
    expect(r.exit_z).toBeUndefined();
    expect('exit_z' in r).toBe(true);
    const a = cambiosRespectoA(guardada.analysis, DEFECTOS_ANALISIS, ['split']);
    expect('split' in a).toBe(false);
  });
});
