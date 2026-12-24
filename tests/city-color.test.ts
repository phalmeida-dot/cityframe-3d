import Module from 'manifold-3d';
import { strFromU8, unzipSync } from 'fflate';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { write3mf } from '../src/core/exporters';
import { buildModel, planMonument } from '../src/core/pipeline';
import { projector } from '../src/core/geo';
import { normalizeSpec } from '../src/core/monument/spec';
import type { Wasm } from '../src/core/solids';
import { DEFAULT_CONFIG, type MapFeatures, type ModelConfig, type Notice, type Pt } from '../src/core/types';

// O Teatro da v2.1 tem mais peças: gerar o modelo passa dos 5 s padrão quando os arquivos rodam em paralelo.
vi.setConfig({ testTimeout: 60000 });
let w: Wasm;
beforeAll(async () => { w = await Module(); w.setup(); });
const sq = (x: number, y: number, a: number, b = a): Pt[] => [[x, y], [x + a, y], [x + a, y + b], [x, y + b]];
const src = { used: 'osm-api' as const, detail: 't', waterFrom: 't', attempts: [] };
const feats = (o: Partial<MapFeatures>): MapFeatures => ({ buildings: [], structures: [], roads: [], roadAreas: [], walls: [], water: [], waterLines: [], sea: [], green: [], waterIncomplete: false, ...o });
const b = (id: string, ring: Pt[], tags: Record<string, string> = {}, parts: MapFeatures['buildings'][0]['parts'] = []) => ({ id, polys: [[ring]], tags: { building: 'yes', height: '15', ...tags }, parts });
const run = (c: ModelConfig, f: MapFeatures) => {
  const notices: Notice[] = [], r = buildModel(w, c, f, { zoom: 14, sample: (x, y) => 30 + x * 0.03 + y * 0.01 }, src, notices, () => undefined);
  expect(r.gate.checks.filter((x) => !x.ok)).toEqual([]); expect(r.layersGate.checks.filter((x) => !x.ok)).toEqual([]);
  expect(r.layers.reduce((s, l) => s + l.stats.volumeCm3, 0) / r.stats.volumeCm3).toBeCloseTo(1, 2);
  expect(new Set(r.layers.map((l) => l.key)).size).toBe(r.layers.length);
  return r;
};
const base: ModelConfig = { ...DEFAULT_CONFIG, lat: 10, lon: 10, areaM: 300, widthMm: 80, depthMm: 80, frameWidthMm: 6, plaqueText: 'X' };

describe('prédios com cores do OSM', () => {
  const city = feats({ buildings: [
    b('1', sq(-60, -60, 30), { 'building:colour': 'sand', 'roof:colour': 'red', 'roof:shape': 'gabled' }), b('2', sq(-30, -60, 30), { 'building:colour': 'sand', 'roof:colour': 'red' }), // telhado plano colorido, parede comum
    b('3', sq(20, 20, 40), { 'building:colour': '#d8c69a' }, [{ id: 'p', polys: [[sq(20, 20, 40)]], tags: { 'building:part': 'yes', height: '25' } }]), b('4', sq(-80, 30, 40)),
  ] });
  it('agrupa por cor em peças fechadas e grava as cores no 3MF', () => {
    const r = run({ ...base, detailSurroundings: false }, city), keys = r.layers.filter((l) => l.id === 'buildings').map((l) => l.key).sort();
    expect(keys).toEqual(['buildings', 'buildings:roof:#ff0000', 'buildings:wall:#d8c69a']);
    expect(r.stats.coloredBuildings).toBe(3);
    const x = strFromU8(unzipSync(write3mf(r.layers.map((l) => ({ mesh: l.mesh, color: l.color, name: l.key })), 't'))['3D/3dmodel.model']);
    for (const c of ['#D8C69AFF', '#FF0000FF', '#F1E6D2FF']) expect(x).toContain(c);
    expect(x.match(/<item /g)).toHaveLength(r.layers.length);
  });
  it('entorno detalhado mantém as cores do OSM e dá tons só a quem não tem cor mapeada', () => {
    const r = run(base, city), keys = r.layers.filter((l) => l.id === 'buildings').map((l) => l.key);
    expect(keys).toEqual(expect.arrayContaining(['buildings:roof:#ff0000', 'buildings:wall:#d8c69a']));
    expect(keys.length).toBeGreaterThan(3); expect(r.stats.coloredBuildings).toBe(3);
  });
  it('desligado, volta à cor única do v1', () => expect(run({ ...base, osmColors: false }, city).layers.filter((l) => l.id === 'buildings')).toHaveLength(1));
});

describe('monumento no modelo da cidade', () => {
  const teatro: ModelConfig = { ...base, lat: -3.13026, lon: -60.02342, areaM: 200 };
  // Contorno real do OSM (way 794449274), em metros.
  const foot: Pt[] = [[-33.5, -14.2], [29, -17.7], [29.8, -11.1], [36.1, -11.9], [36.1, 5.8], [29.8, 5.8], [29.8, 13.3], [-31.9, 15.7]];
  const area = feats({ buildings: [b('w794449274', foot, { height: '' }), b('viz', sq(-40, 50, 30))], squares: [{ name: 'Praça São Sebastião', polys: [[sq(-73, -45, 160, 85)]] }], green: [[sq(-73, -45, 160, 85)]], roads: [{ pts: [[-90, 45], [90, 45]], widthM: 7, rank: 3 }, { pts: [[-60, -40], [80, 30]], widthM: 2, rank: 1 }] });
  it('troca o volume genérico, segue o contorno e pavimenta a praça em duas cores', () => {
    const r = run(teatro, area), keys = r.layers.map((l) => l.key);
    for (const k of ['wall', 'trim', 'roof', 'dome', 'domeAccent', 'domeDetail', 'drum', 'base']) expect(keys).toContain(`monument:${k}`);
    expect(keys).toEqual(expect.arrayContaining(['paving:pavingDark', 'paving:pavingLight']));
    expect(keys.some((k) => k.startsWith('buildings'))).toBe(true); // o vizinho pode ter um tom próprio
    expect(r.stats).toMatchObject({ monument: 'Teatro Amazonas', buildingsTotal: 1 });
    const s = planMonument(teatro, area, projector(teatro.lat, teatro.lon), 0.34, 34, 34, [])!;
    expect(Math.abs(s.angle)).toBeLessThan(0.1); // fachada para leste, com o leve giro do contorno
    expect(s.spec!.depthM + s.spec!.portico!.depthM).toBeCloseTo(69.3, 0);
  });
  it('escala pequena demais: avisa e mantém o volume simples do v1', () => {
    const r = run({ ...teatro, areaM: 1500 }, area);
    expect(r.notices.map((x) => x.code)).toEqual(expect.arrayContaining(['monumentTooSmall', 'landmark']));
    expect(r.stats.monument).toBeNull();
  });
  it('spec da IA entra no centro, girada, e substitui o que está embaixo; na borda é cortada', () => {
    const spec = normalizeSpec({ name: 'Torre', widthM: 25, depthM: 25, wallHeightM: 30, floors: 4 }).spec, f = feats({ buildings: [b('a', sq(-10, -10, 20)), b('c', sq(60, 60, 30))] });
    const r = run({ ...base, monument: { spec, lat: 10, lon: 10, bearing: 40 } }, f);
    expect(r.stats).toMatchObject({ monument: 'Torre', buildingsTotal: 1 });
    const e = run({ ...base, monument: { spec, lat: 10, lon: 10 + 140 / 109500, bearing: 0 } }, f);
    expect(e.notices.map((x) => x.code)).toContain('monumentCut');
  });
});
