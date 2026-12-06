// @vitest-environment node
import type { SeriesMetaOut } from './schema';
import { consultaDesdeMeta, consultaSerie } from './tipos';

describe('consultas de series compartidas (G82)', () => {
  it('consultaSerie rellena con null los campos que la referencia no trae', () => {
    expect(consultaSerie({ provider: 'yahoo', symbol: 'KO' })).toEqual({
      provider: 'yahoo',
      symbol: 'KO',
      snapshot_id: null,
      start: null,
      end: null,
    });
    expect(
      consultaSerie({ provider: 'yahoo', symbol: 'KO', snapshot_id: 's1', start: '2020-01-01' }),
    ).toMatchObject({ snapshot_id: 's1', start: '2020-01-01', end: null });
  });

  it('consultaDesdeMeta fija la instantánea y usa el rango pedido o, si no, la cobertura', () => {
    const meta = {
      asset: { provider: 'synthetic', symbol: 'SINT-A' },
      snapshot_id: 'snap-1',
      requested_start: null,
      requested_end: '2023-06-30',
      coverage_start: '2018-01-02',
      coverage_end: '2023-12-29',
    } as unknown as SeriesMetaOut;
    expect(consultaDesdeMeta(meta)).toEqual({
      provider: 'synthetic',
      symbol: 'SINT-A',
      snapshot_id: 'snap-1',
      start: '2018-01-02',
      end: '2023-06-30',
    });
  });
});
