import { classifyRings, VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { cleanPoly, latToTile, lonToTile, tileToLat, tileToLon, type BBox, type Projector } from './geo';
import { roadSpec } from './osm';
import type { MapFeatures, Platform, Poly, Pt } from './types';

const TILEJSON = 'https://tiles.openfreemap.org/planet';

/** Tiles vetoriais OpenFreeMap (esquema OpenMapTiles, z14) → mesmas feições usadas pelo caminho OSM. */
export async function loadOpenFreeMap(pf: Platform, proj: Projector, bb: BBox): Promise<MapFeatures> {
  const tj = JSON.parse(new TextDecoder().decode(await pf.fetchBytes(TILEJSON, { timeoutMs: 15000, cacheDays: 1 })));
  const tpl: string = tj.tiles[0], z = 14;
  const x0 = Math.floor(lonToTile(bb.w, z)), x1 = Math.floor(lonToTile(bb.e, z)), y0 = Math.floor(latToTile(bb.n, z)), y1 = Math.floor(latToTile(bb.s, z));
  const f: MapFeatures = { buildings: [], structures: [], roads: [], roadAreas: [], walls: [], water: [], waterLines: [], sea: [], green: [], waterIncomplete: false };
  const jobs: Promise<void>[] = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) jobs.push((async () => {
    const url = tpl.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));
    addTile(f, await pf.fetchBytes(url, { timeoutMs: 20000, cacheDays: 7 }), x, y, z, proj);
  })());
  await Promise.all(jobs);
  return f;
}

export function addTile(f: MapFeatures, bytes: Uint8Array, x: number, y: number, z: number, proj: Projector): void {
  if (!bytes.length) return;
  const vt = new VectorTile(new PbfReader(bytes));
  const each = (name: string, fn: (props: Record<string, string>, polys: () => Poly[], lines: () => Pt[][], id: string) => void) => {
    const layer = vt.layers[name];
    for (let i = 0; layer && i < layer.length; i++) {
      const ft = layer.feature(i), e = layer.extent;
      const pt = (p: { x: number; y: number }): Pt => proj.fwd(tileToLon(x + p.x / e, z), tileToLat(y + p.y / e, z));
      const props = Object.fromEntries(Object.entries(ft.properties).map(([k, v]) => [k, String(v)]));
      fn(props, () => ft.type !== 3 ? [] : classifyRings(ft.loadGeometry()).map((p) => cleanPoly(p.map((r) => r.map(pt)))).filter((p): p is Poly => !!p),
        () => ft.type !== 2 ? [] : ft.loadGeometry().map((l) => l.map(pt)), `t${x}/${y}/${i}`);
    }
  };
  each('building', (p, polys, _l, id) => {
    if (p.hide_3d === 'true') return; // contorno substituído por partes 3D
    const tags: Record<string, string> = { building: 'yes' };
    // O gerador dos tiles usa 5 m quando não há altura nem andares: tratar como desconhecida.
    if (p.render_height && +p.render_height !== 5) tags.height = p.render_height;
    if (+p.render_min_height > 0) tags.min_height = p.render_min_height;
    polys().forEach((q, k) => f.buildings.push({ id: `${id}/${k}`, polys: [q], tags, parts: [] }));
  });
  each('water', (p, polys) => {
    if (p.class === 'swimming_pool' || p.brunnel === 'tunnel') return;
    (p.class === 'ocean' ? f.sea : f.water).push(...polys());
  });
  each('waterway', (p, _p, lines) => {
    if (p.brunnel === 'tunnel') return;
    const w = { river: 14, canal: 9, stream: 2.5 }[p.class];
    if (w) for (const pts of lines()) f.waterLines.push({ pts, widthM: w, rank: p.class === 'stream' ? 1 : 4 });
  });
  each('transportation', (p, polys, lines) => {
    if (p.brunnel === 'tunnel') return;
    if (p.class === 'pier' || p.class === 'bridge') { f.roadAreas.push(...polys()); return; }
    const cls: Record<string, string> = { minor: 'residential', busway: 'residential', path: p.subclass === 'pedestrian' ? 'pedestrian' : 'path' };
    const rail = p.class === 'rail' || p.class === 'transit';
    const spec = rail ? { widthM: 3.2, rank: 3 } : roadSpec({ highway: cls[p.class] ?? p.class, service: p.service ?? '' });
    if (spec && !(rail && p.service)) for (const pts of lines()) f.roads.push({ pts, ...spec });
  });
  each('landcover', (p, polys) => { if (p.class === 'wood' || p.class === 'grass') f.green.push(...polys()); });
}
