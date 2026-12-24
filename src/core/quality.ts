/** Malha indexada, em mm, com vértices já soldados por posição. */
export interface Mesh { positions: Float32Array; indices: Uint32Array }

const Q = 1e4; // solda em 0,0001 mm: distinguível em float32 para peças de até 1 m

/**
 * Solda por posição, exatamente como um fatiador fará ao ler o STL, e elimina faces que colapsam.
 * Pares de faces coincidentes e opostas (parede de espessura zero) também se anulam.
 */
export function weld(pos: ArrayLike<number>, tri: ArrayLike<number>, stride = 3): Mesh {
  const n = pos.length / stride, size = 1 << Math.ceil(Math.log2(Math.max(16, n * 2)));
  const table = new Int32Array(size).fill(-1), remap = new Uint32Array(n);
  const q = new Int32Array(n * 3);
  let nv = 0;
  for (let i = 0; i < n; i++) {
    const x = Math.round(pos[i * stride] * Q), y = Math.round(pos[i * stride + 1] * Q), z = Math.round(pos[i * stride + 2] * Q);
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) >>> 0;
    h = (h ^ (h >>> 15)) & (size - 1);
    for (;;) {
      const v = table[h];
      if (v < 0) { table[h] = nv; q[nv * 3] = x; q[nv * 3 + 1] = y; q[nv * 3 + 2] = z; remap[i] = nv++; break; }
      if (q[v * 3] === x && q[v * 3 + 1] === y && q[v * 3 + 2] === z) { remap[i] = v; break; }
      h = (h + 1) & (size - 1);
    }
  }
  const out: number[] = [];
  const faces: number[] = [];
  for (let i = 0; i < tri.length; i += 3) {
    const a = remap[tri[i]], b = remap[tri[i + 1]], c = remap[tri[i + 2]];
    if (a !== b && b !== c && a !== c) faces.push(a, b, c);
  }
  // Anula faces opostas idênticas (mesmos 3 vértices, orientação contrária).
  const nf = faces.length / 3, dead = new Uint8Array(nf);
  const bucket = new Int32Array(nv).fill(-1), next = new Int32Array(nf);
  for (let f = 0; f < nf; f++) {
    const a = faces[f * 3], b = faces[f * 3 + 1], c = faces[f * 3 + 2], m = Math.min(a, b, c);
    const rot = m === a ? [b, c] : m === b ? [c, a] : [a, b];
    for (let g = bucket[m]; g >= 0; g = next[g]) {
      if (dead[g]) continue;
      const x = faces[g * 3], y = faces[g * 3 + 1], z = faces[g * 3 + 2];
      const r2 = m === x ? [y, z] : m === y ? [z, x] : [x, y];
      if (r2[0] === rot[1] && r2[1] === rot[0]) { dead[g] = dead[f] = 1; break; }
    }
    if (!dead[f]) { next[f] = bucket[m]; bucket[m] = f; }
  }
  for (let f = 0; f < nf; f++) if (!dead[f]) out.push(faces[f * 3], faces[f * 3 + 1], faces[f * 3 + 2]);
  // Compacta vértices não usados.
  const used = new Int32Array(nv).fill(-1), indices = new Uint32Array(out.length);
  let k = 0;
  for (let i = 0; i < out.length; i++) { if (used[out[i]] < 0) used[out[i]] = k++; indices[i] = used[out[i]]; }
  const positions = new Float32Array(k * 3);
  for (let v = 0; v < nv; v++) if (used[v] >= 0) for (let d = 0; d < 3; d++) positions[used[v] * 3 + d] = q[v * 3 + d] / Q;
  return { positions, indices };
}

export interface Component { volume: number; triangles: number; min: number[]; max: number[] }
export interface MeshReport {
  vertices: number; triangles: number; volumeMm3: number; min: number[]; max: number[]; size: number[];
  boundaryEdges: number; nonManifoldEdges: number; misorientedEdges: number; degenerate: number;
  watertight: boolean; components: Component[]; faceComponent: Int32Array; badEdges: [number, number][];
}

/** Conferência própria de topologia: cada aresta deve ter exatamente 2 faces, percorridas em sentidos opostos. */
export function analyzeMesh(m: Mesh): MeshReport {
  const { positions: p, indices: t } = m, nv = p.length / 3, nf = t.length / 3;
  const start = new Uint32Array(nv + 1);
  for (let f = 0; f < nf; f++) for (let e = 0; e < 3; e++) start[Math.min(t[f * 3 + e], t[f * 3 + ((e + 1) % 3)]) + 1]++;
  for (let i = 0; i < nv; i++) start[i + 1] += start[i];
  const fill = start.slice(), other = new Uint32Array(nf * 3), info = new Uint32Array(nf * 3);
  let degenerate = 0;
  for (let f = 0; f < nf; f++) {
    if (t[f * 3] === t[f * 3 + 1] || t[f * 3 + 1] === t[f * 3 + 2] || t[f * 3] === t[f * 3 + 2]) degenerate++;
    for (let e = 0; e < 3; e++) {
      const a = t[f * 3 + e], b = t[f * 3 + ((e + 1) % 3)], s = fill[Math.min(a, b)]++;
      other[s] = Math.max(a, b); info[s] = f * 2 + (a < b ? 1 : 0);
    }
  }
  const parent = new Int32Array(nf).map((_, i) => i);
  const find = (x: number) => { while (parent[x] !== x) x = parent[x] = parent[parent[x]]; return x; };
  let boundaryEdges = 0, nonManifoldEdges = 0, misorientedEdges = 0;
  const badEdges: [number, number][] = [];
  const order: number[] = [];
  for (let v = 0; v < nv; v++) {
    order.length = 0;
    for (let s = start[v]; s < start[v + 1]; s++) order.push(s);
    order.sort((a, b) => other[a] - other[b]);
    for (let i = 0; i < order.length;) {
      let j = i + 1, dir = info[order[i]] & 1;
      while (j < order.length && other[order[j]] === other[order[i]]) { dir += info[order[j]] & 1; parent[find(info[order[j]] >> 1)] = find(info[order[i]] >> 1); j++; }
      const n = j - i;
      if (n === 1) boundaryEdges++; else if (n > 2) nonManifoldEdges++; else if (dir !== 1) misorientedEdges++;
      if (n !== 2 || dir !== 1) badEdges.push([v, other[order[i]]]);
      i = j;
    }
  }
  const ids = new Map<number, number>(), components: Component[] = [], faceComponent = new Int32Array(nf);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  let volumeMm3 = 0;
  for (let f = 0; f < nf; f++) {
    const r = find(f);
    let c = ids.get(r);
    if (c === undefined) { c = components.length; ids.set(r, c); components.push({ volume: 0, triangles: 0, min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] }); }
    faceComponent[f] = c;
    const [a, b, d] = [t[f * 3] * 3, t[f * 3 + 1] * 3, t[f * 3 + 2] * 3], comp = components[c];
    const vol = (p[a] * (p[b + 1] * p[d + 2] - p[b + 2] * p[d + 1]) - p[a + 1] * (p[b] * p[d + 2] - p[b + 2] * p[d]) + p[a + 2] * (p[b] * p[d + 1] - p[b + 1] * p[d])) / 6;
    comp.volume += vol; comp.triangles++; volumeMm3 += vol;
    for (const v of [a, b, d]) for (let k = 0; k < 3; k++) {
      if (p[v + k] < comp.min[k]) comp.min[k] = p[v + k];
      if (p[v + k] > comp.max[k]) comp.max[k] = p[v + k];
    }
  }
  for (const c of components) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], c.min[k]); max[k] = Math.max(max[k], c.max[k]); }
  return {
    vertices: nv, triangles: nf, volumeMm3, min, max, size: max.map((v, k) => (nf ? v - min[k] : 0)),
    boundaryEdges, nonManifoldEdges, misorientedEdges, degenerate, components, faceComponent, badEdges,
    watertight: nf > 0 && !boundaryEdges && !nonManifoldEdges && !misorientedEdges && !degenerate,
  };
}

/** Extrai só as faces dos componentes escolhidos. */
export function keepComponents(m: Mesh, rep: MeshReport, keep: (c: Component, i: number) => boolean): Mesh {
  const ok = rep.components.map(keep), idx: number[] = [];
  for (let f = 0; f < rep.triangles; f++) if (ok[rep.faceComponent[f]]) idx.push(m.indices[f * 3], m.indices[f * 3 + 1], m.indices[f * 3 + 2]);
  return weld(m.positions, idx);
}

export interface GateCheck { id: string; ok: boolean; detail: string }
export interface QualityGate { ok: boolean; checks: GateCheck[] }

/** Portão honesto: tudo é medido na malha que será gravada; qualquer reprovação bloqueia a exportação. */
export function qualityGate(rep: MeshReport, manifoldStatus: string, expect: { size?: [number, number]; bed?: [number, number]; components?: number }): QualityGate {
  const checks: GateCheck[] = [
    { id: 'manifold', ok: manifoldStatus === 'NoError', detail: manifoldStatus },
    { id: 'edges', ok: rep.watertight, detail: `${rep.boundaryEdges} / ${rep.nonManifoldEdges} / ${rep.misorientedEdges}` },
    { id: 'volume', ok: rep.volumeMm3 > 0 && rep.components.every((c) => c.volume > 0), detail: `${(rep.volumeMm3 / 1000).toFixed(2)} cm³` },
  ];
  if (expect.components !== undefined) checks.push({ id: 'components', ok: rep.components.length === expect.components, detail: String(rep.components.length) });
  if (expect.size) checks.push({ id: 'size', ok: Math.abs(rep.size[0] - expect.size[0]) < 0.05 && Math.abs(rep.size[1] - expect.size[1]) < 0.05, detail: rep.size.map((v) => v.toFixed(1)).join(' × ') + ' mm' });
  if (expect.bed) {
    const [a, b] = [rep.size[0], rep.size[1]], [x, y] = expect.bed, e = 0.05;
    checks.push({ id: 'bed', ok: (a <= x + e && b <= y + e) || (a <= y + e && b <= x + e), detail: `${x} × ${y} mm` });
  }
  return { ok: checks.every((c) => c.ok), checks };
}
