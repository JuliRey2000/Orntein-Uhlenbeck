// @vitest-environment node
import type { SeriesMetaOut } from '@/api/schema';

import { CLASES_NO_EJECUTABLES, esNoEjecutable } from './ejecutable';

/** Metadatos mínimos de una serie de la clase dada. */
function meta(symbol: string, asset: Partial<SeriesMetaOut['asset']> = {}): SeriesMetaOut {
  return {
    asset: {
      symbol,
      name: symbol,
      asset_class: 'accion',
      currency: 'USD',
      provider: 'yahoo',
      origin: 'HISTORICO',
      ...asset,
    },
  } as SeriesMetaOut;
}

// Código del backend, si está disponible (en la imagen Docker del frontend no lo está).
const fuentes = import.meta.glob<string>(
  [
    '../../../backend/src/mrlab/analysis/pair_pipeline.py',
    '../../../backend/src/mrlab/domain/models.py',
  ],
  { query: '?raw', import: 'default', eager: true },
);
const pipeline = Object.entries(fuentes).find(([ruta]) => ruta.endsWith('pair_pipeline.py'))?.[1];
const modelos = Object.entries(fuentes).find(([ruta]) => ruta.endsWith('models.py'))?.[1];

describe('esNoEjecutable: los mismos casos que _is_non_executable del backend', () => {
  it('un índice no es ejecutable (aunque los metadatos digan executable = true)', () => {
    expect(esNoEjecutable(meta('^GSPC', { asset_class: 'indice' }))).toBe(true);
    expect(esNoEjecutable(meta('^GSPC', { asset_class: 'indice', executable: true }))).toBe(true);
  });

  it('un futuro no es ejecutable', () => {
    expect(esNoEjecutable(meta('ES=F', { asset_class: 'futuro' }))).toBe(true);
    expect(esNoEjecutable(meta('GC=F', { asset_class: 'futuro', executable: true }))).toBe(true);
  });

  it('un activo marcado executable = false no es ejecutable, sea cual sea su clase', () => {
    expect(esNoEjecutable(meta('X', { executable: false }))).toBe(true);
    expect(esNoEjecutable(meta('Y', { asset_class: 'etf', executable: false }))).toBe(true);
  });

  it('un ETF, una acción, una cripto o una divisa sí son ejecutables', () => {
    expect(esNoEjecutable(meta('SPY', { asset_class: 'etf' }))).toBe(false);
    expect(esNoEjecutable(meta('SPY', { asset_class: 'etf', executable: true }))).toBe(false);
    expect(esNoEjecutable(meta('KO'))).toBe(false);
    expect(esNoEjecutable(meta('BTC-USD', { asset_class: 'cripto' }))).toBe(false);
    expect(esNoEjecutable(meta('EURUSD=X', { asset_class: 'divisa' }))).toBe(false);
    // Sin la marca (null o ausente) manda la clase.
    expect(esNoEjecutable(meta('PEP', { executable: null as unknown as boolean }))).toBe(false);
  });

  it('acepta el activo directamente y no bloquea sin serie', () => {
    expect(esNoEjecutable({ asset_class: 'indice' })).toBe(true);
    expect(esNoEjecutable({ asset_class: 'etf', executable: true })).toBe(false);
    expect(esNoEjecutable(null)).toBe(false);
    expect(esNoEjecutable(undefined)).toBe(false);
  });

  it.runIf(pipeline !== undefined && modelos !== undefined)(
    'las clases no ejecutables coinciden con NON_EXECUTABLE_CLASSES del backend',
    () => {
      const bloque = /NON_EXECUTABLE_CLASSES\s*=\s*frozenset\(\{([^}]*)\}\)/.exec(modelos!);
      expect(bloque).not.toBeNull();
      // Miembros del enum (INDEX, FUTURE) → sus valores en español («indice», «futuro»).
      const clases = [...bloque![1]!.matchAll(/AssetClass\.([A-Z_]+)/g)].map((m) => {
        const valor = new RegExp(`\\b${m[1]} = "([a-z_]+)"`).exec(modelos!);
        return valor![1]!;
      });
      expect(clases.length).toBeGreaterThan(0);
      expect([...CLASES_NO_EJECUTABLES].sort()).toEqual(clases.sort());
      // Y la regla: no ejecutable si executable es falso o la clase es de esa lista.
      expect(pipeline).toMatch(
        /return not asset\.executable or asset\.asset_class in NON_EXECUTABLE_CLASSES/,
      );
    },
  );
});
