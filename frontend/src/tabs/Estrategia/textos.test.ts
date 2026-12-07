/**
 * Textos de la pestaña 5 de la fase 4 (revisión de la fase 4): el ejemplo SINT-RUP no compara
 * β fijo y recalibrado con la prueba (§8.1 y §17), el rebalanceo se ejecuta al cierre siguiente
 * (como el motor, MATEMATICAS §10.1) y ningún texto usa identificadores del código.
 */
import { AYUDAS_BETA, AYUDAS_REJILLA, TEXTOS_DIALOGO } from './textos';

const INTERNOS = /fin_de_ventana|threshold_tuning|\bO7\b|\bevery\b|pierna [AB]\b/;

describe('textos de la pestaña 5 (fase 4)', () => {
  it('el ejemplo SINT-RUP compara los dos modos solo con la validación', () => {
    const { ejemplo } = AYUDAS_BETA;
    // Antes: «7,96 en la prueba del estudio … en la prueba ninguna operación termina por el stop».
    expect(ejemplo).not.toMatch(/7,96|29 tramos|en la prueba (del estudio|ninguna)/);
    expect(ejemplo).toContain('solo con la validación');
    expect(ejemplo).toContain('el |z| máximo llega a 3,68');
    expect(ejemplo).toContain('15 tramos válidos');
    expect(ejemplo).toContain('el |z| máximo es 3,61');
    expect(ejemplo).toContain('marca el segundo estudio como «prueba contaminada»');
  });

  it('el rebalanceo se decide el primer día del tramo y se ejecuta al cierre siguiente', () => {
    const { rebalanceo } = AYUDAS_BETA;
    expect(rebalanceo).toContain(
      'al cierre del primer día de un tramo nuevo se decide el ajuste al β nuevo, que se ejecuta al cierre siguiente',
    );
    expect(rebalanceo).toContain(
      'se mantiene la pierna dependiente (y) y se ajusta la independiente (x)',
    );
  });

  it('ningún texto para el alumno usa identificadores del código', () => {
    for (const [grupo, textos] of Object.entries({ AYUDAS_BETA, AYUDAS_REJILLA, TEXTOS_DIALOGO })) {
      for (const [clave, texto] of Object.entries(textos)) {
        expect(texto, `${grupo}.${clave}`).not.toMatch(INTERNOS);
      }
    }
  });
});
