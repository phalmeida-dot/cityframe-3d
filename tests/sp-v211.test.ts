import Module from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { filterCatalog, loadCatalog, type Destination } from '../src/core/catalog';
import type { Wasm } from '../src/core/solids';
import { expectWatertight, solo, thinShare } from './solo-helpers';

let w: Wasm, list: Destination[];
beforeAll(async () => { w = await Module(); w.setup(); list = await loadCatalog(); });
const ids = (query: string) => filterCatalog(list, { query }).map((d) => d.id);

describe('MASP e monumentos do Ibirapuera (v2.1.1)', () => {
  it('o catálogo tem 1.302 destinos e a busca acha os três', () => {
    expect(list.length).toBe(1302);
    expect(ids('MASP')).toEqual(['museu-de-arte-de-sao-paulo']); expect(ids('masp')).toEqual(['museu-de-arte-de-sao-paulo']);
    expect(ids('ibirapuera').sort()).toEqual(['monumento-as-bandeiras', 'obelisco-do-ibirapuera']);
    expect(ids('bandeiras')).toContain('monumento-as-bandeiras'); expect(ids('obelisco')).toContain('obelisco-do-ibirapuera');
    expect(list.find((d) => d.id === 'monumento-as-bandeiras')).toMatchObject({ qid: 'Q2916105', type: 'statue', city: { pt: 'São Paulo' } });
    expect(list.find((d) => d.id === 'obelisco-do-ibirapuera')).toMatchObject({ qid: 'Q2914792', type: 'obelisk', heightM: 72 });
  });
  it.each(['museu-de-arte-de-sao-paulo', 'monumento-as-bandeiras', 'obelisco-do-ibirapuera'])('%s: modelagem dedicada, estanque e sem parede fina', (id) => {
    const r = solo(w, list.find((x) => x.id === id)!);
    expectWatertight(r, id); expect(thinShare(w, r, 0.36)).toBeLessThan(0.004);
    expect(r.notices.map((n) => n.code)).toContain('monumentDedicated');
    expect(r.layers.filter((l) => l.id === 'monument').length).toBeGreaterThanOrEqual(4);
  }, 60000);
});
