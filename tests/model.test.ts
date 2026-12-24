import Module from 'manifold-3d';
import { strFromU8, unzipSync } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';
import { assertExportable, readStl, write3mf, writeObj, writeStl } from '../src/core/exporters';
import { buildModel } from '../src/core/pipeline';
import { validateConfig } from '../src/core/config';
import { analyzeMesh, qualityGate, weld, type Mesh } from '../src/core/quality';
import { roofSolid, orientedBox } from '../src/core/roofs';
import { finalize, type Wasm } from '../src/core/solids';
import { DEFAULT_CONFIG, type MapFeatures, type ModelConfig, type Poly, type Pt } from '../src/core/types';

let w: Wasm;
beforeAll(async () => { w = await Module(); w.setup(); });

const cube = (): Mesh => ({ positions: new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1]), indices: new Uint32Array([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]) });
const sq = (x: number, y: number, a: number, b = a): Pt[] => [[x, y], [x + a, y], [x + a, y + b], [x, y + b]];
const src = { used: 'osm-api' as const, detail: 't', waterFrom: 't', attempts: [] };
const feats = (o: Partial<MapFeatures> = {}): MapFeatures => ({ buildings: [], structures: [], roads: [], roadAreas: [], walls: [], water: [], waterLines: [], sea: [], green: [], waterIncomplete: false, ...o });
const b = (id: string, poly: Poly, tags: Record<string, string> = {}, parts: MapFeatures['buildings'][0]['parts'] = []) => ({ id, polys: [poly], tags: { building: 'yes', ...tags }, parts });
const cfg: ModelConfig = { ...DEFAULT_CONFIG, lat: 10, lon: 10, areaM: 400, widthMm: 80, depthMm: 80, frameWidthMm: 6, plaqueText: 'São João' };
const hill = { zoom: 14, sample: (x: number, y: number) => 100 + 40 * Math.exp(-(x * x + y * y) / 9000) + x * 0.05 };

describe('quality gate', () => {
  it('aprova cubo e mede volume', () => {
    const r = analyzeMesh(cube());
    expect(r).toMatchObject({ watertight: true, boundaryEdges: 0, vertices: 8, triangles: 12 });
    expect(r.volumeMm3).toBeCloseTo(1);
    expect(qualityGate(r, 'NoError', { size: [1, 1], bed: [10, 10], components: 1 }).ok).toBe(true);
  });
  it('reprova furo, face invertida, corpo extra e tamanho errado — e bloqueia a exportação', () => {
    const hole = cube(); hole.indices = hole.indices.slice(3);
    const g = qualityGate(analyzeMesh(hole), 'NoError', {});
    expect(analyzeMesh(hole).boundaryEdges).toBe(3);
    expect(g.ok).toBe(false);
    expect(() => assertExportable(g)).toThrow('BLOCKED');
    const flip = cube(); [flip.indices[0], flip.indices[1]] = [flip.indices[1], flip.indices[0]];
    expect(analyzeMesh(flip).misorientedEdges).toBe(3);
    const c = cube(), two: Mesh = { positions: new Float32Array([...c.positions, ...c.positions.map((v) => v + 5)]), indices: new Uint32Array([...c.indices, ...c.indices.map((i) => i + 8)]) };
    expect(qualityGate(analyzeMesh(two), 'NoError', { components: 1 }).ok).toBe(false);
    expect(qualityGate(analyzeMesh(c), 'NoError', { size: [2, 1] }).ok).toBe(false);
    expect(qualityGate(analyzeMesh(c), 'NotManifold', {}).ok).toBe(false);
  });
  it('detecta aresta com 4 faces e finalize a corrige', () => {
    const a = w.Manifold.cube([5, 5, 5]), c = a.translate(5, 5, 0), u = a.add(c), g = u.getMesh();
    expect(analyzeMesh(weld(g.vertProperties, g.triVerts, g.numProp)).nonManifoldEdges).toBeGreaterThan(0);
    const s = finalize(w, u, true);
    expect(s.report).toMatchObject({ watertight: true, nonManifoldEdges: 0 });
    expect(s.report.components).toHaveLength(1);
  });
  it('preenche cavidade e apoia corpo flutuante', () => {
    const o = w.Manifold.cube([10, 10, 10], true), i = w.Manifold.cube([4, 4, 4], true);
    const s = finalize(w, o.subtract(i), true);
    expect(s.report.components).toHaveLength(1);
    expect(s.report.volumeMm3).toBeCloseTo(1000, 1);
    const f = finalize(w, w.Manifold.cube([10, 10, 2]).add(w.Manifold.cube([2, 2, 2]).translate(4, 4, 6)), true);
    expect(f.report.components).toHaveLength(1);
    expect(f.report.watertight).toBe(true);
  });
});

describe('telhados', () => {
  it.each(['dome', 'onion', 'pyramidal', 'gabled', 'hipped', 'half-hipped', 'skillion', 'round', 'mansard', 'gambrel'])('%s é estanque em planta quadrada, em L e com pátio', (shape) => {
    const L: Pt[] = [[0, 0], [10, 0], [10, 4], [4, 4], [4, 10], [0, 10]];
    for (const poly of [[sq(0, 0, 8, 5)], [L], [sq(0, 0, 10), sq(3, 3, 4).reverse()]] as Poly[]) {
      const m = roofSolid(w, w.CrossSection.evenOdd(poly), poly, shape, 3, {})!;
      expect(m.status()).toBe('NoError');
      const s = finalize(w, m, false);
      expect(s.report.watertight).toBe(true);
      expect(s.report.size[2]).toBeGreaterThan(1.5); // com pátio no centro o cume fica no vazio
      expect(s.report.size[2]).toBeLessThan(3.2);
    }
  });
  it('caixa orientada acha o eixo longo', () => { const o = orientedBox(sq(0, 0, 20, 6)); expect([o.hl, o.hs]).toEqual([10, 3]); });
});

describe('pipeline completo sintético', () => {
  const city = feats({
    buildings: [
      b('1', [sq(-60, -60, 30)], { height: '20' }), b('2', [sq(-30, -30, 30)], { height: '35' }), // encostam só na quina
      b('3', [sq(0, -60, 30)], { height: '20' }), b('4', [sq(30, -60, 30)], { height: '12', 'roof:shape': 'gabled' }), // parede comum
      b('5', [sq(40, 40, 60), sq(55, 55, 25).reverse()], { height: '18' }), // pátio
      b('6', [sq(-90, 40, 40)], { height: '60' }, [{ id: 'p1', polys: [[sq(-90, 40, 40)]], tags: { 'building:part': 'yes', height: '20' } }, { id: 'p2', polys: [[sq(-80, 50, 20)]], tags: { 'building:part': 'yes', min_height: '20', height: '60', 'roof:shape': 'dome' } }]),
      b('7', [sq(100, -150, 20)], { height: '30', min_height: '15' }), // suspenso sem apoio
      b('8', [sq(180, 0, 80)], { height: '15' }), // cruza a borda
    ],
    roads: [{ pts: [[-300, 5], [300, 5]], widthM: 10, rank: 5 }, { pts: [[70, -300], [70, 300]], widthM: 6, rank: 3 }],
    water: [[sq(-190, -190, 100)]], green: [[sq(-100, -100, 90)]], structures: [{ id: 'n1', at: [130, 130], tags: { man_made: 'chimney', height: '40' } }],
  });
  it.each([['relevo, moldura e vias em relevo', {}], ['vias em sulco, sem moldura', { roadStyle: 'groove', frame: false }], ['resina retangular', { profile: 'resin', depthMm: 60 }]] as [string, Partial<ModelConfig>][])('%s: sólido único e peças estanques', (_n, over) => {
    const c = { ...cfg, ...over }, r = buildModel(w, c, city, hill, src, [], () => undefined);
    expect(r.gate.checks.filter((x) => !x.ok)).toEqual([]);
    expect(r.layersGate.checks.filter((x) => !x.ok)).toEqual([]);
    expect(r.stats.components).toBe(1);
    expect(r.stats.sizeMm[0]).toBeCloseTo(c.widthMm, 2);
    expect(r.stats.sizeMm[1]).toBeCloseTo(c.depthMm, 2);
    expect(r.layers.map((l) => l.id)).toEqual(expect.arrayContaining(['terrain', 'water', 'green', 'roads', 'buildings']));
    // As peças por cor não se sobrepõem: somadas dão o volume do sólido.
    expect(r.layers.reduce((s, l) => s + l.stats.volumeCm3, 0) / r.stats.volumeCm3).toBeCloseTo(1, 2);
    // Prédios cortados na área útil da moldura.
    // Com o entorno detalhado os prédios se dividem em várias peças de cor: vale o conjunto delas.
    const lim = c.widthMm / 2 - (c.frame ? c.frameWidthMm : 0);
    let mx = 0; for (const { mesh: { positions: p } } of r.layers.filter((l) => l.id === 'buildings')) for (let i = 0; i < p.length; i += 3) mx = Math.max(mx, Math.abs(p[i]));
    expect(mx).toBeLessThanOrEqual(lim + 1e-3);
    expect(mx).toBeGreaterThan(lim - 0.1);
  });
  it('relevo plano e área vazia continuam imprimíveis', () => {
    const r = buildModel(w, { ...cfg, relief: false }, feats(), null, src, [], () => undefined);
    expect(r.gate.ok).toBe(true);
  });
  it('configuração inválida é apontada', () => {
    expect(validateConfig({ ...cfg, widthMm: 300, bedMm: [220, 220] })).toContain('bed');
    expect(validateConfig(cfg)).toEqual([]);
  });
});

describe('exportadores', () => {
  it('STL binário: tamanho, contagem, normais e releitura estanque', () => {
    const s = writeStl(cube());
    expect(s.length).toBe(84 + 12 * 50);
    expect(new DataView(s.buffer).getUint32(80, true)).toBe(12);
    expect(strFromU8(s.slice(0, 5))).not.toBe('solid');
    const r = readStl(s);
    expect(analyzeMesh(weld(r.positions, r.indices))).toMatchObject({ watertight: true, vertices: 8 });
  });
  it('OBJ indexado a partir de 1', () => {
    const t = strFromU8(writeObj(cube(), 'São Paulo'));
    expect(t.match(/^v /gm)).toHaveLength(8);
    expect(t.match(/^f /gm)).toHaveLength(12);
    expect(Math.min(...[...t.matchAll(/^f (\d+) (\d+) (\d+)/gm)].flatMap((m) => m.slice(1).map(Number)))).toBe(1);
  });
  it('3MF: pacote válido, milímetros, uma cor por grupo e um item fechado por peça', () => {
    const z = unzipSync(write3mf([{ name: 'terrain', color: '#bfa982', mesh: cube() }, { name: 'Água & mar', color: '#3f8fc4', mesh: cube() }, { name: 'base', color: '#BFA982', mesh: cube() }], 'Teste <1>'));
    expect(Object.keys(z).sort()).toEqual(['3D/3dmodel.model', 'Metadata/Slic3r_PE_model.config', '[Content_Types].xml', '_rels/.rels']);
    const x = strFromU8(z['3D/3dmodel.model']);
    expect(x).toContain('unit="millimeter"');
    expect([...x.matchAll(/<m:colorgroup id="(\d+)"><m:color color="(#[0-9A-F]{8})"\/><\/m:colorgroup>/g)].map((m) => m.slice(1))).toEqual([['1', '#BFA982FF'], ['2', '#3F8FC4FF']]);
    const objs = [...x.matchAll(/<object id="(\d+)" type="model" pid="(\d+)" pindex="0" name="([^"]*)">/g)].map((m) => m.slice(1));
    expect(objs).toEqual([['3', '1', 'terrain'], ['4', '2', 'Água &amp; mar'], ['5', '1', 'base']]);
    // Mesma transformação em todos os itens: as peças continuam alinhadas entre si.
    const items = [...x.matchAll(/<item objectid="(\d+)" transform="([^"]+)"/g)];
    expect(items.map((m) => m[1])).toEqual(['3', '4', '5']);
    expect(new Set(items.map((m) => m[2])).size).toBe(1);
    expect(x).toContain('Teste &lt;1&gt;');
    expect(strFromU8(z['Metadata/Slic3r_PE_model.config']).match(/key="extruder" value="(\d)"/g)).toEqual(['key="extruder" value="1"', 'key="extruder" value="2"', 'key="extruder" value="1"']);
  });
});
