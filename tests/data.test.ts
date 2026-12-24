import { describe, expect, it } from 'vitest';
import { clipToRect, cleanRing, polyArea, projector } from '../src/core/geo';
import { buildingHeight, parseLength } from '../src/core/heights';
import { assignParts, extractFeatures, parseOsmXml, parseOverpassJson, seaPolygons, stitch } from '../src/core/osm';
import { loadFeatures } from '../src/core/sources';
import { decodeTerrarium, sanitizeDem } from '../src/core/terrarium';
import { DEFAULT_CONFIG, HttpError, type Notice, type Platform, type Poly, type Pt } from '../src/core/types';
import { parseLatLon, rankHits } from '../src/ui/search';

const sq = (x: number, y: number, s: number): Pt[] => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];

describe('Terrarium', () => {
  it('decodifica RGB em metros', () => {
    expect(decodeTerrarium(128, 0, 0)).toBe(0);
    expect(decodeTerrarium(137, 98, 128)).toBeCloseTo(2402.5);
    expect(decodeTerrarium(127, 246, 0)).toBe(-10);
  });
  it('corrige NoData e espículas e preserva encosta real', () => {
    const w = 20, h = Float32Array.from({ length: w * w }, (_, i) => (i % w) * 8);
    h[5 * w + 5] = -32768; h[10 * w + 10] = 5000;
    expect(sanitizeDem(h, w, w, 10)).toBe(2);
    expect(Math.abs(h[5 * w + 5] - 40)).toBeLessThan(9);
    expect(Math.abs(h[10 * w + 10] - 80)).toBeLessThan(9);
    expect(h[3 * w + 12]).toBe(96);
  });
});

const proj = projector(0, 0), M = 1 / 111195.08; // ~1 m em graus no equador
function xml(nodes: Record<string, Pt>, body: string) {
  return `<?xml version="1.0"?><osm version="0.6">${Object.entries(nodes).map(([id, p]) => `<node id="${id}" lat="${p[1] * M}" lon="${p[0] * M}"/>`).join('')}${body}</osm>`;
}
const way = (id: string, refs: string[], tags: Record<string, string> = {}) => `<way id="${id}">${refs.map((r) => `<nd ref="${r}"/>`).join('')}${Object.entries(tags).map(([k, v]) => `<tag k="${k}" v="${v}"/>`).join('')}</way>`;

describe('OSM', () => {
  const nodes: Record<string, Pt> = { a: [0, 0], b: [40, 0], c: [40, 40], d: [0, 40], e: [10, 10], f: [20, 10], g: [20, 20], h: [10, 20] };
  it('costura membros invertidos do multipolígono e mantém o buraco', () => {
    const f = extractFeatures(parseOsmXml(xml(nodes, way('1', ['a', 'b', 'c']) + way('2', ['a', 'd', 'c']) + way('3', ['e', 'f', 'g', 'h', 'e'])
      + '<relation id="9"><member type="way" ref="1" role="outer"/><member type="way" ref="2" role="outer"/><member type="way" ref="3" role="inner"/><tag k="type" v="multipolygon"/><tag k="building" v="palace"/></relation>')), proj, 100, 100);
    expect(f.buildings).toHaveLength(1);
    expect(f.buildings[0].polys[0]).toHaveLength(2);
    expect(polyArea(f.buildings[0].polys[0])).toBeCloseTo(1600 - 100, 0);
  });
  it('sinaliza água com anel incompleto em vez de perdê-la em silêncio', () => {
    const f = extractFeatures(parseOsmXml(xml(nodes, way('1', ['a', 'b', 'c']) + '<relation id="9"><member type="way" ref="1" role="outer"/><member type="way" ref="77" role="outer"/><tag k="type" v="multipolygon"/><tag k="natural" v="water"/></relation>')), proj, 100, 100);
    expect(f.waterIncomplete).toBe(true);
  });
  it('associa building:part ao contorno e decodifica entidades', () => {
    const osm = parseOsmXml(xml(nodes, way('1', ['a', 'b', 'c', 'd', 'a'], { building: 'yes', name: 'A &amp; B &gt; C' }) + way('2', ['e', 'f', 'g', 'h', 'e'], { 'building:part': 'yes', height: '30', min_height: '10' })));
    const f = extractFeatures(osm, proj, 100, 100);
    expect(f.buildings).toHaveLength(1);
    expect(f.buildings[0].tags.name).toBe('A & B > C');
    expect(f.buildings[0].parts.map((p) => p.id)).toEqual(['w2']);
  });
  it('parte órfã vira edifício', () => {
    const o: Parameters<typeof assignParts>[0] = [];
    assignParts(o, [{ id: 'p', polys: [[sq(0, 0, 5)]], tags: { 'building:part': 'yes' } }]);
    expect(o).toHaveLength(1);
  });
  it('ignora vias subterrâneas e lê JSON do Overpass', () => {
    const n = Object.entries(nodes).map(([id, p]) => ({ type: 'node', id, lat: p[1] * M, lon: p[0] * M }));
    const f = extractFeatures(parseOverpassJson({ elements: [...n, { type: 'way', id: 1, nodes: ['a', 'b'], tags: { highway: 'primary' } }, { type: 'way', id: 2, nodes: ['c', 'd'], tags: { highway: 'primary', tunnel: 'yes' } }] }), proj, 100, 100);
    expect(f.roads).toHaveLength(1);
    expect(() => parseOverpassJson({ elements: [], remark: 'runtime error: Query timed out' })).toThrow();
  });
  it('stitch marca cadeia aberta', () => { expect(stitch([['1', '2'], ['3', '2']])[0]).toMatchObject({ closed: false }); });
  it('linha de costa: mar à direita, ilha vira buraco', () => {
    const land = seaPolygons([[[0, -200], [0, 200]]], 100, 100)!; // terra a oeste, mar a leste
    expect(land.reduce((s, p) => s + polyArea(p), 0)).toBeCloseTo(100 * 200, 3);
    expect(Math.min(...land[0][0].map((p) => p[0]))).toBeCloseTo(0);
    const isle = seaPolygons([[...sq(-10, -10, 20), [-10, -10]]], 100, 100)!;
    expect(polyArea(isle[0])).toBeCloseTo(200 * 200 - 400, 3);
    expect(seaPolygons([[[0, -200], [0, 0]]], 100, 100)).toBeNull();
  });
});

describe('alturas', () => {
  it('height > levels > estimativa', () => {
    expect(buildingHeight({ building: 'yes', height: '22,5 m', 'building:levels': '3' }, 200, '1')).toMatchObject({ top: 22.5, origin: 'height' });
    expect(buildingHeight({ building: 'yes', 'building:levels': '4', 'roof:shape': 'gabled', 'roof:height': '2' }, 200, '1')).toMatchObject({ top: 14, roof: 2, origin: 'levels' });
    expect(buildingHeight({ building: 'yes', 'building:levels': '8', 'building:min_level': '2' }, 200, '1').min).toBe(6);
    expect(parseLength('40 ft')).toBeCloseTo(12.19, 2);
    expect(parseLength("6'6\"")).toBeCloseTo(1.98, 2);
  });
  it('estimativas variam por tipo e área, nunca constantes', () => {
    const hs = [30, 100, 300, 900, 3000].map((a, i) => buildingHeight({ building: 'yes' }, a, `w${i}`).top);
    expect(new Set(hs).size).toBe(5);
    expect(buildingHeight({ building: 'cathedral' }, 900, 'x').top).toBeGreaterThan(buildingHeight({ building: 'garage' }, 900, 'x').top * 4);
  });
});

describe('recorte e busca', () => {
  it('recorta exatamente na borda e preserva buraco', () => {
    const p: Poly = [sq(-50, -50, 100), sq(-5, -5, 10).reverse()];
    const out = clipToRect([p, [sq(200, 200, 5)]], 20, 20);
    expect(out).toHaveLength(1);
    expect(polyArea(out[0])).toBeCloseTo(1600 - 100, 6);
    for (const r of out[0]) for (const [x, y] of r) { expect(Math.abs(x)).toBeLessThanOrEqual(20); expect(Math.abs(y)).toBeLessThanOrEqual(20); }
  });
  it('descarta anéis degenerados (lâminas do projeto original)', () => {
    expect(cleanRing([[0, 0], [4, 0], [8, 0], [0, 0]])).toBeNull();
    expect(cleanRing([[0, 0], [2, 0], [4, 0], [4, 4], [4, 4], [0, 4], [0, 0]])).toHaveLength(4);
  });
  it('ordena por importância e aceita coordenadas', () => {
    expect(rankHits([{ lat: '50', lon: '-116', display_name: 'Mount Machu Picchu, Canada', importance: 0.2 }, { lat: '-13.16', lon: '-72.54', display_name: 'Machu Picchu, Peru', importance: 0.6 }])[0].lat).toBeCloseTo(-13.16);
    expect(parseLatLon('-3.13, -60.02')).toEqual({ lat: -3.13, lon: -60.02 });
    expect(parseLatLon('Rua 10, 20')).toBeNull();
  });
});

describe('fontes', () => {
  const bb = { w: -100 * M, s: -100 * M, e: 100 * M, n: 100 * M };
  const good = { elements: [...['a', 'b', 'c', 'd'].map((id, i) => ({ type: 'node', id, lat: [0, 0, 40, 40][i] * M, lon: [0, 40, 40, 0][i] * M })), { type: 'way', id: 1, nodes: ['a', 'b', 'c', 'd', 'a'], tags: { building: 'yes' } }] };
  it('recusa 200 vazio, passa ao próximo espelho e avisa', async () => {
    const urls: string[] = [], notices: Notice[] = [];
    const pf: Platform = {
      decodePng: () => Promise.reject(new Error('n/a')),
      async fetchBytes(u) {
        urls.push(u);
        if (u.includes('api.openstreetmap.org')) throw new HttpError(503, 'HTTP 503');
        if (u.includes('overpass-api.de')) return new TextEncoder().encode('{"elements":[]}');
        if (u.includes('kumi')) return new TextEncoder().encode(JSON.stringify(good));
        throw new Error('fora do ar');
      },
    };
    const { features, report } = await loadFeatures(pf, DEFAULT_CONFIG, proj, bb, 100, 100, notices, () => undefined);
    expect(features.buildings).toHaveLength(1);
    expect(report.detail).toBe('overpass.kumi.systems');
    expect(notices.map((n) => n.code)).toEqual(expect.arrayContaining(['emptyResponse', 'fallbackUsed']));
    expect(urls.some((u) => u.includes('osm.ch'))).toBe(false);
  });
  it('erro explícito quando tudo falha', async () => {
    const pf: Platform = { decodePng: () => Promise.reject(new Error()), fetchBytes: () => Promise.reject(new Error('offline')) };
    await expect(loadFeatures(pf, DEFAULT_CONFIG, proj, bb, 100, 100, [], () => undefined)).rejects.toThrow('SOURCES_FAILED');
  });
});
