import { readFileSync } from 'node:fs';
import Module from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadCatalog, type Destination } from '../src/core/catalog';
import { TYPOLOGIES } from '../src/core/monument/design';
import { DEDICATED } from '../src/core/monument/dedicated';
import type { Wasm } from '../src/core/solids';
import { APP_VERSION } from '../src/version';
import { expectWatertight, solo, thinShare } from './solo-helpers';

let w: Wasm, list: Destination[];
const baseTipos: { id: string; type: string; mono: number; ms: number }[] = JSON.parse(
  readFileSync(new URL('./fixtures/v24-base-tipos.json', import.meta.url), 'utf8'),
);
const monoTris = (r: ReturnType<typeof solo>) => r.layers.filter((l) => l.id === 'monument').reduce((a, l) => a + l.mesh.indices.length / 3, 0);

beforeAll(async () => { w = await Module(); w.setup(); list = await loadCatalog(); });

describe('CityFrame 3D v2.4 (25/12/2026)', () => {
  it('o selo de versão é v2.4 · 25/12/2026', () => {
    expect(APP_VERSION).toBe('v2.4 · 25/12/2026');
  });

  it('as 35 tipologias são estanques, corpo único, sem parede fina e com mais triângulos que na v2.3', () => {
    expect(baseTipos.length).toBe(35);
    const notImproved: string[] = [];
    for (const base of baseTipos) {
      const d = list.find((x) => x.id === base.id)!;
      expect(d, base.id).toBeDefined();
      const r = solo(w, d);
      expectWatertight(r, base.id);
      expect(thinShare(w, r, 0.36), `${base.type}/${base.id} thinShare`).toBeLessThan(0.004);
      const mt = monoTris(r);
      if (mt <= base.mono) notImproved.push(`${base.type}/${base.id}: ${base.mono} -> ${mt}`);
    }
    expect(notImproved, `tipologias sem ganho de detalhe: ${notImproved.join(', ')}`).toEqual([]);
  }, 300000);

  // Uma tipologia por caso: cada uma tem o próprio prazo e a falha aponta direto a tipologia.
  it.each([...TYPOLOGIES])('amostra ampla (3 por tipologia): %s mantém determinismo e estanqueidade', (t) => {
    const ded = new Set(DEDICATED.map((k) => k.id));
    const pick = list.filter((d) => d.type === t && !ded.has(d.id)).slice(0, 3);
    expect(pick.length, `${t}: amostra`).toBe(3);
    const first = pick.map((d) => { const r = solo(w, d); expectWatertight(r, `${t}/${d.id}`); return r; })[0];
    const again = solo(w, pick[0]);
    expect(monoTris(again), `${t}/${pick[0].id} determinismo tris`).toBe(monoTris(first));
    expect(again.stats.volumeCm3, `${t}/${pick[0].id} determinismo vol`).toBeCloseTo(first.stats.volumeCm3, 6);
  }, 180000);

  it.each([
    'cristo-redentor',
    'estatua-da-liberdade',
    'torre-eiffel',
    'coliseu',
    'taj-mahal',
    'museu-de-arte-de-sao-paulo',
    'monumento-as-bandeiras',
    'obelisco-do-ibirapuera',
    'teatro-amazonas',
    'ponte-rio-negro',
    'mercado-adolpho-lisboa',
  ])('%s: ícone polido estanque e sem parede fina', (id) => {
    const d = list.find((x) => x.id === id)!;
    const r = solo(w, d);
    expectWatertight(r, id);
    expect(thinShare(w, r, 0.36), id).toBeLessThan(0.004);
  }, 120000);
});
