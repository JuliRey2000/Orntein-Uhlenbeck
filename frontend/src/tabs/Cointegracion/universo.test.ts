import type { RankingResult, UniverseSeriesIn } from '@/api';

import fixture from './fixtures/ranking.json';
import { cambioDeUniverso, textoCambioUniverso } from './universo';

const RESULTADO = fixture.resultado as unknown as RankingResult;

/** El universo marcado igual al del resultado (sin instantáneas: no cuentan). */
function marcadasDel(r: RankingResult): UniverseSeriesIn[] {
  return r.config.series.map((s) => ({
    ref: { provider: s.ref.provider, symbol: s.ref.symbol },
    exec: s.exec ? { provider: s.exec.provider, symbol: s.exec.symbol } : null,
  }));
}

describe('cambioDeUniverso (resultado del ranking frente al universo marcado)', () => {
  it('mismo universo (en otro orden y sin instantáneas): null', () => {
    expect(cambioDeUniverso(marcadasDel(RESULTADO).reverse(), RESULTADO)).toBeNull();
  });

  it('series quitadas y añadidas, con el texto del aviso', () => {
    const marcadas = marcadasDel(RESULTADO).slice(1);
    marcadas.push({ ref: { provider: 'yahoo', symbol: 'KO' }, exec: null });
    const c = cambioDeUniverso(marcadas, RESULTADO)!;
    const quitada = RESULTADO.config.series[0]!.ref.symbol;
    expect(c).toEqual({ nResultado: 5, nMarcadas: 5, anadidas: ['KO'], quitadas: [quitada] });
    expect(textoCambioUniverso(c)).toBe(
      `Este resultado se calculó con otro universo (5 series); el marcado ahora tiene 5 series (con KO; sin ${quitada}). Vuelve a calcular el ranking para ver el del universo actual: la familia (m) y los puestos dependen de todas las series.`,
    );
  });

  it('cambiar el ejecutable (proxy) de una serie también es otro universo', () => {
    const marcadas = marcadasDel(RESULTADO);
    marcadas[0] = { ...marcadas[0]!, exec: { provider: 'yahoo', symbol: 'SPY' } };
    expect(cambioDeUniverso(marcadas, RESULTADO)).not.toBeNull();
  });

  it('las series que no se pudieron cargar cuentan como parte del universo del resultado', () => {
    const conFallo: RankingResult = {
      ...RESULTADO,
      series_not_loaded: [
        {
          provider: 'yahoo',
          symbol: '^GSPC',
          exec_symbol: 'SPY',
          error: { code: 'SIN_DATOS', message: 'sin datos' },
        },
      ],
    };
    const marcadas = [
      ...marcadasDel(RESULTADO),
      { ref: { provider: 'yahoo', symbol: '^GSPC' }, exec: { provider: 'yahoo', symbol: 'SPY' } },
    ];
    expect(cambioDeUniverso(marcadas, conFallo)).toBeNull();
    const c = cambioDeUniverso(marcadasDel(RESULTADO), conFallo)!;
    expect(c.quitadas).toEqual(['^GSPC']);
    expect(c.nResultado).toBe(6);
  });

  it('con muchas series, la lista se abrevia («y N más»)', () => {
    const c = cambioDeUniverso([], RESULTADO)!;
    expect(c.quitadas).toHaveLength(5);
    expect(textoCambioUniverso(c)).toMatch(
      /el marcado ahora tiene 0 series \(sin .+, .+, .+ y 2 más\)/,
    );
  });
});
