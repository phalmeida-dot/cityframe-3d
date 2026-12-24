import Module from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildMonument, wavePaving, type BuildOpts } from '../src/core/monument/build';
import { LIBRARY } from '../src/core/monument/library';
import { normalizeSpec, type MonumentSpec } from '../src/core/monument/spec';
import { analyzeMesh } from '../src/core/quality';
import { finalize, type Wasm } from '../src/core/solids';

let w: Wasm;
beforeAll(async () => { w = await Module(); w.setup(); });
const opts = (S: number, over: Partial<BuildOpts> = {}): BuildOpts => ({ sx: S, sz: S, minFeature: 0.4, minRelief: 0.4, podiumMm: 4.5 * S, belowMm: 4.5 * S + 1.5, ...over });
/** Confere cada cor, já recortada como no 3MF, e a união; devolve os volumes por peça. */
function check(spec: MonumentSpec, o: BuildOpts) {
  const m = buildMonument(w, spec, o), vol: Record<string, number> = {};
  let taken = w.Manifold.union([]);
  for (const p of m.parts) {
    const f = finalize(w, p.solid.subtract(taken), false);
    expect(f.status, p.key).toBe('NoError');
    expect(analyzeMesh(f.mesh), p.key).toMatchObject({ watertight: true, boundaryEdges: 0, nonManifoldEdges: 0, misorientedEdges: 0 });
    vol[p.key] = f.report.volumeMm3; taken = taken.add(p.solid);
  }
  const u = finalize(w, taken, true);
  expect(u.report).toMatchObject({ watertight: true }); expect(u.report.components).toHaveLength(1);
  expect(Object.values(vol).reduce((a, b) => a + b, 0) / u.report.volumeMm3).toBeCloseTo(1, 2);
  return { m, vol, u };
}

describe('Teatro Amazonas detalhado', () => {
  const spec = LIBRARY[0].spec;
  it.each(['triangular', 'arched'] as const)('frontão %s: oito cores fechadas, sem sobreposição, num corpo só', (pediment) => {
    const { m, vol, u } = check({ ...spec, portico: { ...spec.portico!, pediment } }, opts(0.558));
    expect(Object.keys(vol).sort()).toEqual(['base', 'dome', 'domeAccent', 'domeDetail', 'drum', 'roof', 'trim', 'wall']);
    expect(m.bays).toBeGreaterThanOrEqual(28);
    // Altura: embasamento + corpo + tambor + cúpula + lanternim.
    expect(u.report.size[2]).toBeCloseTo((4.5 + 18 + 8 + 8.5 + 4.5) * 0.558 + 1.5, 0);
    expect(m.box.x1).toBeGreaterThan(-m.box.x0); // a escadaria avança para a frente
  });
  it.each([[0.2, 0.4], [0.3, 0.6], [1.2, 0.05]])('continua fechado na escala %f mm/m com detalhe mínimo de %f mm', (S, mf) => { check(spec, opts(S, { minFeature: mf })); });
});

describe('monumentos paramétricos (IA)', () => {
  const cases: [string, unknown][] = [
    ['igreja com torres e telhado de duas águas', { widthM: 20, depthM: 45, wallHeightM: 14, floors: 2, windows: 'arched', roof: { type: 'gabled', heightM: 6 }, volumes: [{ shape: 'box', x: 20, y: 8, widthM: 5, heightM: 28, roof: 'pyramidal', roofHeightM: 8 }, { shape: 'box', x: 20, y: -8, widthM: 5, heightM: 28, roof: 'dome', roofHeightM: 3 }] }],
    ['anfiteatro oval aberto', { plan: 'ellipse', courtyard: true, widthM: 156, depthM: 188, wallHeightM: 48, floors: 4, frontBays: 20, sideBays: 20, windows: 'arched' }],
    ['templo com colunata', { widthM: 30, depthM: 40, wallHeightM: 14, floors: 1, windows: 'none', roof: { type: 'gabled', heightM: 5 }, podium: { heightM: 2, marginM: 2, stairs: true }, portico: { widthM: 30, depthM: 8, columns: 8, levels: 1, pediment: 'triangular', pedimentHeightM: 5 } }],
    ['rotunda com cúpula lisa', { plan: 'circle', widthM: 30, depthM: 30, wallHeightM: 12, floors: 1, dome: { diameterM: 26, drumHeightM: 3, heightM: 12, gores: 12, pattern: 'plain' } }],
    ['palácio com pátio', { widthM: 60, depthM: 60, wallHeightM: 16, floors: 3, courtyard: true, pilasters: true }],
    ['spec vazia (tudo por omissão)', {}],
  ];
  it.each(cases)('%s é fechado', (_n, raw) => { const s = normalizeSpec(raw).spec; check(s, opts(26 / Math.max(s.widthM, s.depthM), { podiumMm: 1, belowMm: 2.5 })); });
});

it('calçamento em ondas: faixas dentro da praça, cerca de metade da área', () => {
  const sq = w.CrossSection.square([60, 30], true), d = wavePaving(w, sq, 0.5, 0.4);
  expect(d.area() / sq.area()).toBeGreaterThan(0.4); expect(d.area() / sq.area()).toBeLessThan(0.6);
  expect(d.subtract(sq).area()).toBeLessThan(1e-6);
});
