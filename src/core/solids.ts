import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d';
import { ringBounds } from './geo';
import { analyzeMesh, keepComponents, weld, type Mesh, type MeshReport } from './quality';
import type { Poly, Pt } from './types';

export type Wasm = ManifoldToplevel;
/** Libera em lote os objetos WASM (o coletor do JS não os enxerga). */
export class Arena {
  private items: { delete(): void }[] = [];
  keep<T extends { delete(): void }>(o: T): T { this.items.push(o); return o; }
  dispose() { for (const o of this.items) o.delete(); this.items = []; }
}

/**
 * Avalia a operação e descarta o histórico das malhas de origem. Cada booleana soma os históricos dos dois lados:
 * em `usado = usado + (peça − usado)` ele dobra a cada peça e, com ~20 cores, esgota os 4 GB do WASM.
 */
export const settled = (A: Arena, m: Manifold): Manifold => A.keep(m.asOriginal());

export interface Grid { nx: number; ny: number; hw: number; hh: number; z: Float32Array }
export const gridX = (g: Grid, i: number) => (i === g.nx - 1 ? g.hw : -g.hw + (2 * g.hw * i) / (g.nx - 1));
export const gridY = (g: Grid, j: number) => (j === g.ny - 1 ? g.hh : -g.hh + (2 * g.hh * j) / (g.ny - 1));

/** Cota do topo da malha em (x, y), coerente com a triangulação de heightfield(). */
export function gridZ(g: Grid, x: number, y: number): number {
  const fx = Math.min(g.nx - 1.000001, Math.max(0, ((x + g.hw) / (2 * g.hw)) * (g.nx - 1))), fy = Math.min(g.ny - 1.000001, Math.max(0, ((y + g.hh) / (2 * g.hh)) * (g.ny - 1)));
  const i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, k = j * g.nx + i;
  const a = g.z[k], b = g.z[k + 1], c = g.z[k + g.nx], d = g.z[k + g.nx + 1];
  return u >= v ? a + u * (b - a) + v * (d - b) : a + v * (c - a) + u * (d - c);
}

/** Sólido estanque com topo = relevo + offset, laterais verticais e fundo plano em z = 0. `skirt` afasta só a borda. */
export function heightfield(w: Wasm, g: Grid, offset: number, skirt = 0): Manifold {
  const { nx, ny } = g, n = nx * ny, ring: number[] = [];
  for (let i = 0; i < nx - 1; i++) ring.push(i);
  for (let j = 0; j < ny - 1; j++) ring.push(j * nx + nx - 1);
  for (let i = nx - 1; i > 0; i--) ring.push((ny - 1) * nx + i);
  for (let j = ny - 1; j > 0; j--) ring.push(j * nx);
  const m = ring.length, v = new Float32Array((n + m + 1) * 3), t = new Uint32Array(((nx - 1) * (ny - 1) * 2 + m * 3) * 3);
  for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) { v[k * 3] = gridX(g, i) + (i === 0 ? -skirt : i === nx - 1 ? skirt : 0); v[k * 3 + 1] = gridY(g, j) + (j === 0 ? -skirt : j === ny - 1 ? skirt : 0); v[k * 3 + 2] = g.z[k] + offset; }
  ring.forEach((r, i) => { v[(n + i) * 3] = v[r * 3]; v[(n + i) * 3 + 1] = v[r * 3 + 1]; });
  let o = 0;
  const tri = (a: number, b: number, c: number) => { t[o++] = a; t[o++] = b; t[o++] = c; };
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    tri(a, b, d); tri(a, d, c);
  }
  for (let i = 0; i < m; i++) {
    const k = (i + 1) % m, a = ring[i], b = ring[k], A = n + i, B = n + k;
    tri(A, B, b); tri(A, b, a); tri(n + m, B, A);
  }
  return new w.Manifold(new w.Mesh({ numProp: 3, vertProperties: v, triVerts: t }));
}

/** Polígonos (com buracos) → seção 2D válida, unindo sobreposições. */
export function section(w: Wasm, polys: Poly[]): CrossSection {
  if (!polys.length) return new w.CrossSection([]);
  // cleanPoly garante externo anti-horário e buraco horário; cada polígono é resolvido e depois unido.
  if (polys.every((p) => p.length === 1)) return w.CrossSection.nonZero(polys.map((p) => p[0]));
  const parts = polys.map((p) => w.CrossSection.evenOdd(p)), u = w.CrossSection.union(parts);
  parts.forEach((p) => p.delete());
  return u;
}

/** Faixa de largura constante ao longo de linhas, com cantos arredondados. */
export function strokes(w: Wasm, lines: { pts: Pt[]; width: number }[]): CrossSection {
  const c: Pt[][] = [];
  for (const { pts, width } of lines) {
    const r = width / 2, n = r > 0.6 ? 12 : 8;
    for (let i = 0; i < pts.length; i++) {
      c.push(Array.from({ length: n }, (_, k): Pt => [pts[i][0] + r * Math.cos((2 * Math.PI * k) / n), pts[i][1] + r * Math.sin((2 * Math.PI * k) / n)]));
      if (!i) continue;
      const a = pts[i - 1], b = pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < 1e-6) continue;
      const ux = ((b[1] - a[1]) / l) * r, uy = (-(b[0] - a[0]) / l) * r;
      c.push([[a[0] + ux, a[1] + uy], [b[0] + ux, b[1] + uy], [b[0] - ux, b[1] - uy], [a[0] - ux, a[1] - uy]]);
    }
  }
  return c.length ? w.CrossSection.nonZero(c) : new w.CrossSection([]);
}

/** Abertura morfológica (remove lâminas < d) seguida de fechamento (tapa frestas < d). */
export function tidy(cs: CrossSection, d: number, eps: number): CrossSection {
  const a = cs.offset(-d / 2, 'Miter', 2), b = a.offset(d, 'Miter', 2), c = b.offset(-d / 2, 'Miter', 2), e = c.simplify(eps);
  a.delete(); b.delete(); c.delete();
  return e;
}

/** Converte CrossSection de volta em polígonos com buracos. */
export function toPolys(cs: CrossSection): Poly[] {
  const parts = cs.decompose();
  const out = parts.map((p) => {
    const rings = p.toPolygons() as Pt[][];
    const area = (r: Pt[]) => { const b = ringBounds(r); return (b.x1 - b.x0) * (b.y1 - b.y0); };
    return rings.sort((x, y) => area(y) - area(x));
  });
  parts.forEach((p) => p.delete());
  return out.filter((p) => p.length);
}

/** Extrai a malha soldada; vértices a menos de 0,01 mm da borda externa são encostados nela (medida final exata). */
export function toMesh(m: Manifold, bounds?: { hw: number; hh: number }): Mesh {
  const g = m.getMesh(), p = g.vertProperties, n = g.numProp;
  if (bounds) for (let i = 0; i < p.length; i += n) {
    if (Math.abs(Math.abs(p[i]) - bounds.hw) < 0.01) p[i] = Math.sign(p[i]) * bounds.hw;
    if (Math.abs(Math.abs(p[i + 1]) - bounds.hh) < 0.01) p[i + 1] = Math.sign(p[i + 1]) * bounds.hh;
  }
  return weld(p, g.triVerts, n);
}
export const fromMesh = (w: Wasm, m: Mesh): Manifold => new w.Manifold(new w.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));

export interface Solid { mesh: Mesh; report: MeshReport; status: string; repairs: number }

/**
 * Leva o sólido booleano até uma malha que continua estanque depois de soldada por posição (é assim que o STL é lido).
 * Contatos só por aresta (dois volumes que se encostam numa quina) recebem um filete mínimo de material;
 * cavidades internas são preenchidas; ilhas soltas ganham um pilar até a base quando `single` é exigido.
 */
export function finalize(w: Wasm, input: Manifold, single: boolean, bounds?: { hw: number; hh: number }): Solid {
  let cur = input.simplify(0.004), repairs = 0;
  const swap = (n: Manifold) => { cur.delete(); cur = n; };
  let mesh = toMesh(cur, bounds), report = analyzeMesh(mesh);
  const floor = report.min[2];
  for (let iter = 0; iter < 14; iter++) {
    if (!report.triangles) break;
    if (report.badEdges.length) {
      const r = 0.03 + 0.015 * iter, p = mesh.positions, patches: Manifold[] = [];
      for (const [a, b] of report.badEdges.slice(0, 4000)) {
        const pts: [number, number, number][] = [];
        for (const v of [a, b]) for (let k = 0; k < 8; k++) {
          // Cubo levemente torto para não gerar novas faces coplanares; nunca passa dos limites da peça.
          let x = p[v * 3] + (k & 1 ? r : -r * 0.93), y = p[v * 3 + 1] + (k & 2 ? r * 0.97 : -r);
          if (bounds) { x = Math.max(-bounds.hw, Math.min(bounds.hw, x)); y = Math.max(-bounds.hh, Math.min(bounds.hh, y)); }
          pts.push([x, y, Math.max(floor, p[v * 3 + 2] + (k & 4 ? r * 0.9 : -r * 1.07))]);
        }
        const h = w.Manifold.hull(pts);
        if (h.isEmpty()) h.delete(); else patches.push(h);
      }
      repairs += patches.length;
      const u = w.Manifold.union([cur, ...patches]);
      patches.forEach((x) => x.delete());
      swap(u);
    } else {
      const comps = report.components;
      if (comps.every((c) => c.volume > 0.02) && (!single || comps.length === 1)) break;
      const main = comps.reduce((b, c, i) => (c.volume > comps[b].volume ? i : b), 0);
      const kept = keepComponents(mesh, report, (c, i) => i === main || c.volume > 0.02);
      const rep2 = analyzeMesh(kept);
      swap(fromMesh(w, kept));
      if (cur.status() !== 'NoError') throw new Error(`MANIFOLD_${cur.status()}`);
      if (single && rep2.components.length > 1) {
        const m2 = rep2.components.reduce((b, c, i) => (c.volume > rep2.components[b].volume ? i : b), 0);
        const pillars: Manifold[] = [];
        rep2.components.forEach((c, i) => {
          if (i === m2) return;
          const solid = fromMesh(w, keepComponents(kept, rep2, (_, k) => k === i)), foot = solid.project();
          const h = Math.max(0.1, c.min[2] + Math.min(0.05, (c.max[2] - c.min[2]) / 2) - floor - 0.4);
          const col = foot.extrude(h);
          pillars.push(col.translate(0, 0, floor + 0.4));
          solid.delete(); foot.delete(); col.delete();
        });
        repairs += pillars.length;
        const u = w.Manifold.union([cur, ...pillars]);
        pillars.forEach((x) => x.delete());
        swap(u);
      }
    }
    mesh = toMesh(cur, bounds); report = analyzeMesh(mesh);
  }
  // Prova final: a malha que será gravada precisa ser aceita de volta pelo próprio Manifold.
  const back = fromMesh(w, mesh), status = report.triangles ? back.status() : 'Empty';
  back.delete(); cur.delete();
  return { mesh, report, status, repairs };
}
