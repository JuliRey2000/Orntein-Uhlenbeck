import type { RunConfig } from '@/api';
import { DEFECTOS_ANALISIS, DEFECTOS_COSTES, DEFECTOS_ESTRATEGIA } from '@/store';

import { COLORES } from '@/lib/plotly';

import { COLOR_MOTIVO } from './graficos';
import {
  ETIQUETAS_EVENTO,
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

// Motor del backend, si está disponible (en la imagen Docker del frontend no lo está).
const fuentesMotor = import.meta.glob<string>('../../../../backend/src/mrlab/backtest/engine.py', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const motor = Object.values(fuentesMotor)[0];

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

  it('eventos de la fase 4: fin de ventana y recalibración de β', () => {
    expect(etiquetaEvento('fin_de_ventana')).toBe('Cierre al final de la ventana');
    expect(etiquetaEvento('entrada_omitida_fin_de_ventana')).toBe(
      'Entrada omitida (fin de ventana cercano)',
    );
    expect(etiquetaEvento('rebalanceo_beta')).toBe('Rebalanceo por recalibración de β');
    expect(etiquetaEvento('salida_recalibracion')).toBe('Salida por recalibración de β');
    // En el avance por ventanas se habla de «ventana», nunca de «prueba».
    expect(Object.values(ETIQUETAS_EVENTO).join(' ')).not.toMatch(/prueba/i);
  });

  it('cada motivo de salida tiene su color, distinto del de la línea de salida', () => {
    const colores = Object.values(COLOR_MOTIVO);
    expect(new Set(colores).size).toBe(colores.length);
    expect(colores).not.toContain(COLORES.umbralSalida);
    expect(COLOR_MOTIVO.fin_de_ventana).not.toBe(COLORES.textoSecundario);
  });

  it.runIf(motor !== undefined)('cada tipo de evento del motor tiene etiqueta en español', () => {
    const tipos = new Set<string>();
    for (const m of motor!.matchAll(/self\._event\(\s*\w+,\s*"([a-z_]+)"/g)) tipos.add(m[1]!);
    // Señales bloqueadas: `_entry_block` devuelve (tipo, mensaje, nota).
    for (const m of motor!.matchAll(/return \(\s*"([a-z_]+)",/g)) tipos.add(m[1]!);
    expect(tipos.size).toBeGreaterThanOrEqual(12);
    expect([...tipos].filter((k) => !(k in ETIQUETAS_EVENTO))).toEqual([]);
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
