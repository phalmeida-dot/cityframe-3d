import Module from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadCatalog, type Destination } from '../src/core/catalog';
import type { Wasm } from '../src/core/solids';
import { APP_VERSION } from '../src/version';
import { expectWatertight, solo, thinShare } from './solo-helpers';

let w: Wasm, list: Destination[];
beforeAll(async () => { w = await Module(); w.setup(); list = await loadCatalog(); });

describe('CityFrame 3D v2.3 (25/12/2026)', () => {
  it('o selo de versão é v2.3 · 25/12/2026', () => { expect(APP_VERSION).toBe('v2.4 · 25/12/2026'); });
  it.each(['museu-de-arte-de-sao-paulo', 'monumento-as-bandeiras', 'obelisco-do-ibirapuera'])('%s: estanque e thinShare < 0.004', (id) => {
    const r = solo(w, list.find((x) => x.id === id)!);
    expectWatertight(r, id);
    expect(thinShare(w, r, 0.36), id).toBeLessThan(0.004);
  }, 60000);
});
