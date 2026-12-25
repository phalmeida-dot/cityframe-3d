import Module from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { designOf, loadCatalog, type Destination } from '../src/core/catalog';
import { DEDICATED } from '../src/core/monument/dedicated';
import type { Wasm } from '../src/core/solids';
import { APP_VERSION } from '../src/version';
import { expectWatertight, solo, thinShare } from './solo-helpers';

let w: Wasm, list: Destination[];
beforeAll(async () => { w = await Module(); w.setup(); list = await loadCatalog(); });
const tris = (r: ReturnType<typeof solo>) => r.layers.filter((l) => l.id === 'monument').reduce((a, l) => a + l.mesh.indices.length / 3, 0);

describe('detalhamento v2.2 (24/12/2026)', () => {
  it('o selo de versão é v2.2 · 24/12/2026', () => { expect(APP_VERSION).toBe('v2.4 · 25/12/2026'); });
  it.each(['museu-de-arte-de-sao-paulo', 'monumento-as-bandeiras', 'obelisco-do-ibirapuera'])('%s: modelagem foto-fiel estanque, sem parede fina e com relevo rico', (id) => {
    const r = solo(w, list.find((x) => x.id === id)!);
    expectWatertight(r, id); expect(thinShare(w, r, 0.36), id).toBeLessThan(0.004);
    expect(tris(r), id).toBeGreaterThan(1500);
  }, 60000);
  it('obeliscos da tipologia ganham nervuras e faixas, estanques e sem parede fina', () => {
    const ds = list.filter((x) => x.type === 'obelisk' && !DEDICATED.some((k) => k.id === x.id) && designOf(x).style !== 'column').slice(0, 3);
    expect(ds.length).toBeGreaterThan(0);
    for (const d of ds) { const r = solo(w, d); expectWatertight(r, d.id); expect(thinShare(w, r, 0.36), d.id).toBeLessThan(0.004); expect(r.layers.some((l) => l.key === 'monument:trim'), d.id).toBe(true); }
  }, 120000);
  it('arranha-céus em lâmina ganham lajes de pavimento, estanques e sem parede fina', () => {
    const ds = list.filter((x) => x.type === 'skyscraper' && designOf(x).style === 'slab').slice(0, 3);
    expect(ds.length).toBeGreaterThan(0);
    for (const d of ds) { const r = solo(w, d); expectWatertight(r, d.id); expect(thinShare(w, r, 0.36), d.id).toBeLessThan(0.004); }
  }, 120000);
});
