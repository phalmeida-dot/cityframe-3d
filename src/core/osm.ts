import { cleanPoly, interiorPoint, pointInPoly, polyArea, ringBounds, type Projector } from './geo';
import { parseLength } from './heights';
import type { Building, MapFeatures, Poly, Pt, Ring, Tags } from './types';

export interface OsmNode { lon: number; lat: number; tags?: Tags }
export interface OsmWay { nodes: string[]; tags: Tags }
export interface OsmRelation { members: { type: string; ref: string; role: string }[]; tags: Tags }
export interface OsmData { nodes: Map<string, OsmNode>; ways: Map<string, OsmWay>; relations: Map<string, OsmRelation> }
export const emptyOsm = (): OsmData => ({ nodes: new Map(), ways: new Map(), relations: new Map() });

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unesc = (s: string) => s.includes('&') ? s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e: string) =>
  e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m) : s;
const attr = (s: string, k: string) => { const m = new RegExp(`(?:^|\\s)${k}=(?:"([^"]*)"|'([^']*)')`).exec(s); return m ? unesc(m[1] ?? m[2]) : ''; };

/** Leitor do XML da API OSM; sem DOM, roda igual em worker e Node. Acumula em `into` (blocos vizinhos). */
export function parseOsmXml(xml: string, into = emptyOsm()): OsmData {
  if (!/<osm[\s>]/.test(xml)) throw new Error('resposta não é OSM XML');
  const re = /<(\/?)(node|way|relation|nd|tag|member)\b((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
  let node: OsmNode | null = null, way: OsmWay | null = null, rel: OsmRelation | null = null;
  for (let m; (m = re.exec(xml));) {
    const [, close, name, a, self] = m;
    if (close) { node = way = rel = null; continue; }
    if (name === 'nd') way?.nodes.push(attr(a, 'ref'));
    else if (name === 'tag') {
      const k = attr(a, 'k'), v = attr(a, 'v');
      if (node) (node.tags ??= {})[k] = v; else if (way) way.tags[k] = v; else if (rel) rel.tags[k] = v;
    } else if (name === 'member') rel?.members.push({ type: attr(a, 'type'), ref: attr(a, 'ref'), role: attr(a, 'role') });
    else {
      node = way = rel = null;
      const id = attr(a, 'id');
      if (attr(a, 'visible') === 'false') continue;
      if (name === 'node') { const n: OsmNode = { lon: +attr(a, 'lon'), lat: +attr(a, 'lat') }; into.nodes.set(id, n); if (!self) node = n; }
      else if (name === 'way') { way = { nodes: [], tags: {} }; into.ways.set(id, way); }
      else { rel = { members: [], tags: {} }; into.relations.set(id, rel); }
    }
  }
  return into;
}

/** JSON do Overpass ([out:json] com out body / out skel). */
export function parseOverpassJson(json: { elements?: any[]; remark?: string }, into = emptyOsm()): OsmData {
  if (!Array.isArray(json.elements)) throw new Error('resposta do Overpass sem elements');
  if (json.remark && /error|timed out/i.test(json.remark)) throw new Error(`Overpass: ${json.remark}`);
  for (const e of json.elements) {
    const id = String(e.id);
    if (e.type === 'node') into.nodes.set(id, { lon: e.lon, lat: e.lat, tags: e.tags ?? into.nodes.get(id)?.tags });
    else if (e.type === 'way') into.ways.set(id, { nodes: (e.nodes ?? []).map(String), tags: e.tags ?? into.ways.get(id)?.tags ?? {} });
    else if (e.type === 'relation') into.relations.set(id, { members: (e.members ?? []).map((m: any) => ({ type: m.type, ref: String(m.ref), role: m.role ?? '' })), tags: e.tags ?? {} });
  }
  return into;
}

/** Costura trechos de ids de nós em cadeias; `closed` indica anel completo. */
export function stitch(parts: string[][], directed = false): { ids: string[]; closed: boolean }[] {
  const left = parts.filter((p) => p.length > 1).map((p) => p.slice());
  const out: { ids: string[]; closed: boolean }[] = [];
  const isClosed = (c: string[]) => c.length > 3 && c[0] === c[c.length - 1];
  while (left.length) {
    let cur = left.pop()!;
    for (let grew = true; grew && !isClosed(cur);) {
      grew = false;
      for (let i = 0; i < left.length; i++) {
        const p = left[i], a = cur[0], b = cur[cur.length - 1], pa = p[0], pb = p[p.length - 1];
        if (isClosed(p)) continue;
        if (pa === b) cur = cur.concat(p.slice(1));
        else if (pb === a) cur = p.concat(cur.slice(1));
        else if (!directed && pb === b) cur = cur.concat(p.slice().reverse().slice(1));
        else if (!directed && pa === a) cur = p.slice().reverse().concat(cur.slice(1));
        else continue;
        left.splice(i, 1); grew = true; break;
      }
    }
    out.push({ ids: cur, closed: isClosed(cur) });
  }
  return out;
}

/** Monta os polígonos (externos + buracos) de uma relation multipolygon costurando os membros. */
export function assembleMultipolygon(rel: OsmRelation, osm: OsmData, proj: Projector): { polys: Poly[]; incomplete: boolean } {
  let incomplete = false;
  const rings = (inner: boolean): Ring[] => {
    const parts: string[][] = [];
    for (const m of rel.members) {
      if (m.type !== 'way' || (m.role === 'inner') !== inner || !['', 'outer', 'inner', 'outline'].includes(m.role)) continue;
      const w = osm.ways.get(m.ref);
      if (!w) { if (!inner) incomplete = true; continue; }
      parts.push(w.nodes);
    }
    const res: Ring[] = [];
    for (const c of stitch(parts)) {
      const pts = c.closed ? toPts(c.ids, osm, proj) : null;
      if (pts) res.push(pts); else if (!inner) incomplete = true;
    }
    return res;
  };
  const inners = rings(true);
  const polys = rings(false).map((o): Poly => [o]).sort((a, b) => polyArea(a) - polyArea(b));
  for (const h of inners) {
    const pt = interiorPoint([h]);
    polys.find((p) => pointInPoly(pt[0], pt[1], [p[0]]))?.push(h);
  }
  return { polys: polys.map((p) => cleanPoly(p)).filter((p): p is Poly => !!p), incomplete };
}

function toPts(ids: string[], osm: OsmData, proj: Projector): Pt[] | null {
  const out: Pt[] = [];
  for (const id of ids) { const n = osm.nodes.get(id); if (!n) return null; out.push(proj.fwd(n.lon, n.lat)); }
  return out;
}

const ROAD_W: Record<string, [number, number]> = { // [largura m, hierarquia 1..5 (5 = mais importante)]
  motorway: [22, 5], trunk: [18, 5], primary: [14, 5], secondary: [12, 4], tertiary: [10, 4], motorway_link: [8, 4], trunk_link: [8, 4],
  primary_link: [7, 4], secondary_link: [7, 4], tertiary_link: [6, 3], residential: [7, 3], unclassified: [7, 3], living_street: [6, 3], road: [6, 3],
  pedestrian: [6, 3], service: [4, 2], track: [3.5, 2], footway: [2, 1], path: [1.6, 1], steps: [2.2, 1], cycleway: [2, 1], bridleway: [2, 1],
};
export function roadSpec(t: Tags): { widthM: number; rank: number } | null {
  const spec = ROAD_W[t.highway];
  if (!spec) return null;
  if (['sidewalk', 'crossing', 'link'].includes(t.footway) || t.service === 'parking_aisle' || t.service === 'driveway') return null;
  const w = parseLength(t.width) ?? (parseLength(t.lanes) ? parseLength(t.lanes)! * 3.2 : undefined);
  return { widthM: Math.min(40, Math.max(spec[0] * 0.5, w ?? spec[0])), rank: spec[1] };
}
const underground = (t: Tags) => (!!t.tunnel && t.tunnel !== 'no') || t.location === 'underground' || t.indoor === 'yes' || +(t.layer ?? 0) < 0 && !t.bridge;
const GREEN: [string, Set<string>][] = [
  ['leisure', new Set(['park', 'garden', 'golf_course', 'nature_reserve'])],
  ['landuse', new Set(['forest', 'grass', 'meadow', 'village_green', 'recreation_ground', 'cemetery', 'orchard', 'vineyard'])],
  ['natural', new Set(['wood', 'scrub', 'grassland', 'heath'])],
];
export const isGreen = (t: Tags) => GREEN.some(([k, s]) => s.has(t[k]));
export const isWater = (t: Tags) => t.natural === 'water' || t.landuse === 'reservoir' || t.landuse === 'basin' || t.waterway === 'riverbank' || t.waterway === 'dock';
const WATERWAY_W: Record<string, number> = { river: 14, canal: 9, stream: 2.5, tidal_channel: 6 };
const HISTORIC_AREA = new Set(['castle', 'fort', 'tower', 'monument', 'memorial', 'tomb', 'temple', 'church', 'city_gate', 'aqueduct', 'pyramid', 'building', 'manor', 'monastery']);
const STRUCTS = new Set(['tower', 'communications_tower', 'obelisk', 'chimney', 'lighthouse', 'water_tower', 'storage_tank', 'silo', 'windmill', 'cooling_tower', 'gasometer']);

function isBuilding(t: Tags): boolean {
  if (t.building && t.building !== 'no') return true;
  if (STRUCTS.has(t.man_made)) return true;
  if (t.man_made === 'bridge') return false; // o tabuleiro é tratado na camada de vias
  return HISTORIC_AREA.has(t.historic) || (t.tourism === 'artwork' && !!t.height);
}

/** Converte OSM bruto nas feições do modelo, em metros locais. `hw/hh` = meia-extensão recebida (m). */
export function extractFeatures(osm: OsmData, proj: Projector, hw: number, hh: number): MapFeatures {
  const f: MapFeatures = { buildings: [], structures: [], roads: [], roadAreas: [], walls: [], water: [], waterLines: [], sea: [], green: [], waterIncomplete: false };
  const outlines: Building[] = [], parts: { id: string; polys: Poly[]; tags: Tags }[] = [];
  const consumed = new Set<string>(); // ways já representados por relations com as mesmas tags

  const area = (id: string, polys: Poly[], t: Tags, incomplete: boolean) => {
    if (underground(t)) return;
    if (isWater(t)) { f.water.push(...polys); if (incomplete) f.waterIncomplete = true; return; }
    if (!polys.length) return;
    const part = t['building:part'];
    if (t.name && (t.place === 'square' || t.leisure === 'park' || t.highway === 'pedestrian')) (f.squares ??= []).push({ name: t.name, polys });
    if (part && part !== 'no') { parts.push({ id, polys, tags: t }); return; }
    if (isBuilding(t)) { outlines.push({ id, polys, tags: t, parts: [] }); return; }
    if (t.man_made === 'bridge' || t.man_made === 'pier') { f.roadAreas.push(...polys); return; }
    if ((t.highway === 'pedestrian' || t.highway === 'footway') || t.place === 'square') { f.roadAreas.push(...polys); return; }
    if (isGreen(t)) f.green.push(...polys);
  };

  for (const [id, r] of osm.relations) {
    if (r.tags.type !== 'multipolygon' && !(r.tags.type === 'building' && r.tags.building)) continue;
    const tags = { ...r.tags };
    if (!isWater(tags) && !isGreen(tags) && !isBuilding(tags) && !tags['building:part'] && !tags.highway && !tags.man_made) {
      // Estilo antigo: tags no membro externo.
      const outer = r.members.find((m) => m.type === 'way' && m.role !== 'inner' && osm.ways.has(m.ref));
      if (!outer) continue;
      Object.assign(tags, osm.ways.get(outer.ref)!.tags);
    }
    if (tags.type === 'building') continue; // o contorno já vem como way próprio
    const { polys, incomplete } = assembleMultipolygon(r, osm, proj);
    for (const m of r.members) if (m.type === 'way' && m.role !== 'inner') {
      const wt = osm.ways.get(m.ref)?.tags;
      if (wt && ((isBuilding(wt) && isBuilding(tags)) || (isWater(wt) && isWater(tags)) || (isGreen(wt) && isGreen(tags)))) consumed.add(m.ref);
    }
    area(`r${id}`, polys, tags, incomplete);
  }

  const coast: string[][] = [];
  for (const [id, w] of osm.ways) {
    const t = w.tags;
    if (t.natural === 'coastline') coast.push(w.nodes);
    const closed = w.nodes.length > 3 && w.nodes[0] === w.nodes[w.nodes.length - 1];
    const pts = toPts(w.nodes, osm, proj);
    if (!pts || pts.length < 2) continue;
    if (t.barrier === 'retaining_wall' || t.barrier === 'city_wall' || t.barrier === 'wall' || t.historic === 'citywalls') {
      const city = t.barrier === 'city_wall' || t.historic === 'citywalls';
      f.walls.push({ pts, heightM: parseLength(t.height) ?? (city ? 8 : 2.2), widthM: parseLength(t.width) ?? (city ? 2.5 : 0.8) });
    }
    const isAreaHighway = closed && t.highway && (t.area === 'yes');
    if (t.highway && !isAreaHighway) {
      const spec = roadSpec(t);
      if (spec && !underground(t)) f.roads.push({ pts, ...spec });
    } else if (['rail', 'light_rail', 'tram', 'narrow_gauge', 'funicular', 'monorail'].includes(t.railway) && !underground(t) && !t.service) {
      f.roads.push({ pts, widthM: 3.2, rank: t.railway === 'tram' ? 2 : 3 });
    }
    if (WATERWAY_W[t.waterway] && !underground(t) && !closed) f.waterLines.push({ pts, widthM: parseLength(t.width) ?? WATERWAY_W[t.waterway], rank: t.waterway === 'stream' ? 1 : 4 });
    if (closed && !consumed.has(id) && (!t.highway || isAreaHighway)) {
      const p = cleanPoly([pts]);
      if (p) area(`w${id}`, [p], t, false);
    }
  }

  for (const [id, n] of osm.nodes) {
    const t = n.tags;
    if (!t) continue;
    const statue = (t.tourism === 'artwork' || t.historic === 'monument' || t.historic === 'memorial') && (!!t.height || t.artwork_type === 'statue' || t.memorial === 'statue' || t.historic === 'monument');
    if (STRUCTS.has(t.man_made) || t.man_made === 'monument' || statue) f.structures.push({ id: `n${id}`, at: proj.fwd(n.lon, n.lat), tags: t });
  }

  assignParts(outlines, parts);
  f.buildings = outlines;
  const inside = ([x, y]: Pt) => f.buildings.some((b) => b.polys.some((p) => { const q = ringBounds(p[0]); return x >= q.x0 && x <= q.x1 && y >= q.y0 && y <= q.y1 && pointInPoly(x, y, p); }));
  f.structures = f.structures.filter((s) => !inside(s.at)); // já representadas pelo edifício

  if (coast.length) {
    const sea = seaPolygons(stitch(coast, true).map((c) => toPts(c.ids, osm, proj) ?? []), hw, hh);
    if (sea) f.sea = sea; else f.waterIncomplete = true;
  }
  return f;
}

/** Liga cada building:part ao contorno que o contém; partes órfãs viram edifícios próprios. */
export function assignParts(outlines: Building[], parts: { id: string; polys: Poly[]; tags: Tags }[]): void {
  const boxes = outlines.map((b) => b.polys.map((p) => ringBounds(p[0])));
  const areas = outlines.map((b) => b.polys.reduce((s, p) => s + polyArea(p), 0));
  const orphans: Building[] = [];
  for (const part of parts) {
    const [x, y] = interiorPoint(part.polys[0]);
    let best = -1;
    outlines.forEach((b, i) => {
      if (best >= 0 && areas[i] >= areas[best]) return;
      if (b.polys.some((p, k) => { const q = boxes[i][k]; return x >= q.x0 && x <= q.x1 && y >= q.y0 && y <= q.y1 && pointInPoly(x, y, [p[0]]); })) best = i;
    });
    if (best >= 0) outlines[best].parts.push(part);
    else orphans.push({ id: part.id, polys: part.polys, tags: { ...part.tags, building: part.tags.building ?? 'yes' }, parts: [] });
  }
  outlines.push(...orphans);
}

/**
 * Converte linhas de costa (terra à esquerda, mar à direita) em polígonos de mar dentro do retângulo.
 * Devolve null quando a costa não fecha contra a borda (dados incompletos).
 */
export function seaPolygons(chains: Pt[][], hw: number, hh: number): Poly[] | null {
  const onRight: Pt[][] = [], loops: Ring[] = [];
  const inR = ([x, y]: Pt) => x > -hw && x < hw && y > -hh && y < hh;
  const cut = (a: Pt, b: Pt): [number, number] | null => { // Liang–Barsky
    let t0 = 0, t1 = 1;
    const dx = b[0] - a[0], dy = b[1] - a[1];
    for (const [p, q] of [[-dx, a[0] + hw], [dx, hw - a[0]], [-dy, a[1] + hh], [dy, hh - a[1]]]) {
      if (p === 0) { if (q < 0) return null; continue; }
      const r = q / p;
      if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; }
    }
    return t1 > t0 ? [t0, t1] : null;
  };
  for (const chain of chains) {
    if (chain.length < 2) return null;
    const c0 = chain[0], cn = chain[chain.length - 1], closed = c0[0] === cn[0] && c0[1] === cn[1];
    if (closed && chain.every(inR)) { loops.push(chain.slice(0, -1)); continue; }
    let pts = chain;
    if (closed) { const k = chain.findIndex((p) => !inR(p)); pts = [...chain.slice(k, -1), ...chain.slice(0, k + 1)]; }
    else if (inR(c0) || inR(cn)) return null;
    let cur: Pt[] | null = null;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1], t = cut(a, b);
      if (!t) { cur = null; continue; }
      const at = (u: number): Pt => [a[0] + u * (b[0] - a[0]), a[1] + u * (b[1] - a[1])];
      if (!cur) { cur = [at(t[0])]; onRight.push(cur); }
      cur.push(at(t[1]));
      if (t[1] < 1) cur = null;
    }
  }
  if (!onRight.length && !loops.length) return [];
  // Invertendo cada trecho o mar fica à esquerda; fecha-se caminhando pela borda no sentido anti-horário.
  const per = ([x, y]: Pt) => {
    const d = [Math.abs(y + hh), Math.abs(x - hw), Math.abs(y - hh), Math.abs(x + hw)], k = d.indexOf(Math.min(...d));
    return k === 0 ? x + hw : k === 1 ? 2 * hw + y + hh : k === 2 ? 2 * hw + 2 * hh + hw - x : 4 * hw + 2 * hh + hh - y;
  };
  const P = 4 * (hw + hh);
  const corners: [number, Pt][] = [[0, [-hw, -hh]], [2 * hw, [hw, -hh]], [2 * hw + 2 * hh, [hw, hh]], [4 * hw + 2 * hh, [-hw, hh]]];
  const segs = onRight.filter((s) => s.length > 1).map((s) => { const r = s.slice().reverse(); return { r, start: per(r[0]), end: per(r[r.length - 1]), used: false }; });
  const outer: Ring[] = [];
  for (const s of segs) {
    if (s.used) continue;
    const ring: Ring = [];
    let cur = s;
    for (let guard = 0; guard <= segs.length; guard++) {
      cur.used = true; ring.push(...cur.r);
      const fwd = (v: number) => (((v - cur.end) % P) + P) % P;
      let next = s, dist = fwd(s.start) || (s === cur ? P : 0);
      for (const o of segs) if (!o.used && fwd(o.start) < dist) { next = o; dist = fwd(o.start); }
      ring.push(...corners.map(([c, p]) => [fwd(c), p] as const).filter(([d]) => d > 0 && d < dist).sort((a, b) => a[0] - b[0]).map(([, p]) => p));
      if (next === s) break;
      cur = next;
    }
    outer.push(ring);
  }
  const area = (r: Ring) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return a / 2; };
  const islands = loops.filter((r) => area(r) > 0), seas = loops.filter((r) => area(r) < 0);
  if (!outer.length && islands.length && !seas.length) outer.push([[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]);
  const polys: Poly[] = [...outer, ...seas].map((r) => [r]);
  for (const isl of islands) { const q = isl[0]; polys.find((p) => pointInPoly(q[0], q[1], [p[0]]))?.push(isl); }
  return polys.map((p) => cleanPoly(p)).filter((p): p is Poly => !!p);
}
