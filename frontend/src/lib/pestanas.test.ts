import {
  idPanel,
  idTab,
  irAPestana,
  nombrePestana,
  PESTANA_INICIAL,
  PESTANAS,
  pestanaDesdeHash,
} from './pestanas';

describe('pestañas', () => {
  it('son 9, en el orden de la sección 11', () => {
    expect(PESTANAS.map((p) => `${p.numero}. ${p.titulo}`)).toEqual([
      '1. Universo y datos',
      '2. Correlaciones',
      '3. Cointegración y ranking',
      '4. Spread y modelo OU',
      '5. Estrategia',
      '6. Backtest y riesgo',
      '7. Simulación sintética',
      '8. Exportación',
      '9. Aprende',
    ]);
    expect(new Set(PESTANAS.map((p) => p.id)).size).toBe(9);
  });

  it('pestanaDesdeHash acepta #id, #/id y mayúsculas; si no existe, la inicial', () => {
    expect(pestanaDesdeHash('#spread-ou')).toBe('spread-ou');
    expect(pestanaDesdeHash('#/backtest')).toBe('backtest');
    expect(pestanaDesdeHash('#APRENDE')).toBe('aprende');
    expect(pestanaDesdeHash('')).toBe(PESTANA_INICIAL);
    expect(pestanaDesdeHash('#no-existe')).toBe('universo');
  });

  it('nombre e ids', () => {
    expect(nombrePestana('spread-ou')).toBe('4. Spread y modelo OU');
    expect(idTab('backtest')).toBe('tab-backtest');
    expect(idPanel('backtest')).toBe('panel-backtest');
  });

  it('irAPestana cambia el hash', () => {
    irAPestana('estrategia');
    expect(window.location.hash).toBe('#estrategia');
    irAPestana('universo');
    expect(window.location.hash).toBe('#universo');
  });
});
