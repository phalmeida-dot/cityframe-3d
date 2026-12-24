// Uma amostra por tipologia do catálogo; dividida em dois arquivos (a e b) para rodar em paralelo.
import Module from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadCatalog, type Destination } from '../src/core/catalog';
import { DEDICATED } from '../src/core/monument/dedicated';
import { TYPOLOGIES } from '../src/core/monument/design';
import type { Wasm } from '../src/core/solids';
import { expectWatertight, solo, thinShare } from './solo-helpers';

let w: Wasm, list: Destination[];
beforeAll(async () => { w = await Module(); w.setup(); list = await loadCatalog(); });

describe('amostra por tipologia', () => {
  it.each(TYPOLOGIES.filter((_, i) => i % 2 === 1))('%s: estanque, por cor e inteira, e sem parede mais fina que o traço', (type) => {
    const d = list.find((x) => x.type === type && !DEDICATED.some((k) => k.id === x.id))!, r = solo(w, d);
    expectWatertight(r, d.id);
    expect(r.layers.filter((l) => l.id === 'monument').length, 'cores do monumento').toBeGreaterThanOrEqual(2);
    expect(thinShare(w, r, 0.36), d.id).toBeLessThan(0.004); // perfil de 0,4 mm, com 10% de tolerância
  }, 60000);
});
