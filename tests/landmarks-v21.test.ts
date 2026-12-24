import Module from 'manifold-3d';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { loadCatalog, type Destination } from '../src/core/catalog';
import { validateConfig } from '../src/core/config';
import { DEDICATED } from '../src/core/monument/dedicated';
import { buildModel, type ModelResult } from '../src/core/pipeline';
import { cubeRow } from './town';
import { toMesh, type Wasm } from '../src/core/solids';
import { DEFAULT_CONFIG, type ModelConfig, type Notice } from '../src/core/types';
import { expectWatertight, solo, soloConfig, thinShare } from './solo-helpers';

vi.setConfig({ testTimeout: 90000 });
let w: Wasm, list: Destination[];
beforeAll(async () => { w = await Module(); w.setup(); list = await loadCatalog(); });

describe('marcos de Manaus, só o monumento', () => {
  it.each(DEDICATED.map((d) => d.id))('%s: estanque, cabe na peça, sem parede fina, e o clique acha o monumento', (id) => {
    const d = list.find((x) => x.id === id)!, r = solo(w, d);
    expectWatertight(r, id); expect(thinShare(w, r, 0.36)).toBeLessThan(0.003);
    expect(r.layers.filter((l) => l.id === 'monument').length).toBeGreaterThanOrEqual(5);
    expect(r.layers.some((l) => ['buildings', 'roads'].includes(l.id))).toBe(false);
    expect(r.stats.sizeMm[0]).toBeLessThanOrEqual(150.01); expect(r.stats.sizeMm[1]).toBeLessThanOrEqual(150.01);
    expect(r.structures).toHaveLength(1); expect(r.notices.map((n) => n.code)).toContain('monumentDedicated');
    for (const l of r.layers.filter((x) => x.id === 'monument')) { expect(l.owner).toHaveLength(l.mesh.indices.length / 3); expect([...l.owner!].every((o) => o === 0)).toBe(true); }
  });
  it('sem monumento conhecido no centro, a configuração é recusada', () => {
    expect(validateConfig({ ...DEFAULT_CONFIG, lat: 10, lon: 10, solo: true, destination: null })).toContain('solo');
    expect(validateConfig(soloConfig(list[0]))).toEqual([]);
  });
});

describe('medida de espessura', () => {
  it('controle: acusa uma parede de 0,2 mm e aceita uma de 0,6 mm', () => {
    const wall = (t: number) => ({ solid: toMesh(w.Manifold.cube([20, 20, 20]).add(w.Manifold.cube([20, t, 20]).translate([19, 5, 0]))), stats: { sizeMm: [39, 20, 20] } }) as unknown as ModelResult;
    expect(thinShare(w, wall(0.2), 0.36)).toBeGreaterThan(0.005); expect(thinShare(w, wall(0.6), 0.36)).toBeLessThan(0.0005);
  });
});

describe('prédios do entorno', () => {
  const build = (detail: boolean): ModelResult => {
    const c: ModelConfig = { ...DEFAULT_CONFIG, lat: 10, lon: 10, areaM: 220, widthMm: 120, depthMm: 120, plaqueText: 'X', detailSurroundings: detail }, notices: Notice[] = [];
    return buildModel(w, c, cubeRow(), { zoom: 14, sample: (x, y) => 30 + x * 0.02 + y * 0.01 }, { used: 'osm-api', detail: 't', waterFrom: 't', attempts: [] }, notices, () => undefined);
  };
  it('ligado por padrão; ligado ganha janelas, telhados e tons; desligado volta ao volume liso; os dois estanques', () => {
    expect(DEFAULT_CONFIG.detailSurroundings).toBe(true);
    const on = build(true), off = build(false), b = (r: ModelResult) => r.layers.filter((l) => l.id === 'buildings');
    expectWatertight(on, 'ligado'); expectWatertight(off, 'desligado');
    expect(b(off).map((l) => l.key)).toEqual(['buildings']); expect(b(on).length).toBeGreaterThan(1);
    const tri = (r: ModelResult) => b(r).reduce((s, l) => s + l.stats.triangles, 0);
    expect(tri(on)).toBeGreaterThan(5 * tri(off));
    // Cada prédio continua clicável: todos aparecem como donos de algum triângulo.
    for (const r of [on, off]) { const seen = new Set(b(r).flatMap((l) => [...l.owner!])); expect(r.structures).toHaveLength(6); r.structures.forEach((_, i) => expect(seen.has(i)).toBe(true)); }
  });
  it('as janelas não afinam as paredes abaixo do traço', () => expect(thinShare(w, build(true), 0.36, 8)).toBeLessThan(0.003));
});
