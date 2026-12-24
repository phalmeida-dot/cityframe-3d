import type { CrossSection, Manifold } from 'manifold-3d';
import type { Wasm } from './solids';
import type { Poly, Pt, Tags } from './types';
import { ringArea } from './geo';

function centroid(r: Pt[]): Pt {
  let x = 0, y = 0, a = 0;
  const [ox, oy] = r[0];
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const f = (r[j][0] - ox) * (r[i][1] - oy) - (r[i][0] - ox) * (r[j][1] - oy);
    a += f; x += (r[j][0] + r[i][0] - 2 * ox) * f; y += (r[j][1] + r[i][1] - 2 * oy) * f;
  }
  return Math.abs(a) < 1e-12 ? r[0] : [ox + x / (3 * a), oy + y / (3 * a)];
}
const starShaped = (r: Pt[], c: Pt) => r.every((p, i) => { const q = r[(i + 1) % r.length]; return (p[0] - c[0]) * (q[1] - c[1]) - (p[1] - c[1]) * (q[0] - c[0]) > 1e-9; });

/** Caixa orientada de menor área: centro, eixo longo (unitário) e meias-dimensões. */
export function orientedBox(r: Pt[]): { c: Pt; u: Pt; hl: number; hs: number } {
  let best = { c: [0, 0] as Pt, u: [1, 0] as Pt, hl: 1, hs: 1 }, bestA = Infinity;
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1e-9) continue;
    const ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l;
    let s0 = Infinity, s1 = -Infinity, t0 = Infinity, t1 = -Infinity;
    for (const [x, y] of r) { const s = x * ux + y * uy, t = -x * uy + y * ux; s0 = Math.min(s0, s); s1 = Math.max(s1, s); t0 = Math.min(t0, t); t1 = Math.max(t1, t); }
    const A = (s1 - s0) * (t1 - t0);
    if (A < bestA - 1e-9) {
      bestA = A;
      const sc = (s0 + s1) / 2, tc = (t0 + t1) / 2, hs = (s1 - s0) / 2, ht = (t1 - t0) / 2;
      const c: Pt = [sc * ux - tc * uy, sc * uy + tc * ux];
      best = hs >= ht ? { c, u: [ux, uy], hl: hs, hs: ht } : { c, u: [-uy, ux], hl: ht, hs };
    }
  }
  return best;
}

/** Sólido cuja seção em altura t∈[0,1] é a planta escalada por profile(t) em torno do centro. */
export function taper(w: Wasm, cs: CrossSection, c: Pt, h: number, profile: (t: number) => number, steps = 8): Manifold {
  const local = cs.translate([-c[0], -c[1]]), raw = w.Manifold.extrude(local, h, steps - 1, 0, profile(1) < 0.02 ? 0 : 1);
  const lin = profile(1) < 0.02;
  const m = raw.warp((v) => {
    const t = v[2] / h, base = lin ? 1 - t : 1;
    if (base < 1e-6) return;
    const k = Math.max(0.02, profile(t)) / base;
    v[0] *= k; v[1] *= k;
  });
  const out = m.translate(c[0], c[1], 0);
  local.delete(); raw.delete(); m.delete();
  return out;
}

const PROFILE: Record<string, (t: number) => number> = {
  dome: (t) => Math.sqrt(Math.max(0, 1 - t * t)),
  onion: (t) => (t < 0.35 ? 1 + 0.18 * Math.sin((t / 0.35) * Math.PI) : Math.pow(Math.max(0, 1 - (t - 0.35) / 0.65), 1.35)),
  pyramidal: (t) => 1 - t,
};

/**
 * Telhado sobre a planta `cs` (mm), de z=0 até z=h. Cúpulas/pirâmides escalam a planta; as demais formas
 * são interseções do prisma com um casco convexo na caixa orientada — estanques para qualquer planta.
 */
export function roofSolid(w: Wasm, cs: CrossSection, poly: Poly, shape: string, h: number, tags: Tags): Manifold | null {
  const ring = ringArea(poly[0]) < 0 ? poly[0].slice().reverse() : poly[0], c = centroid(ring);
  const radial = shape === 'cone' ? 'pyramidal' : shape;
  if (PROFILE[radial] && poly.length === 1 && starShaped(ring, c)) return taper(w, cs, c, h, PROFILE[radial], radial === 'pyramidal' ? 1 : 8);
  const b = orientedBox(ring), e = 0.05;
  let { u, hl, hs } = b;
  if (tags['roof:orientation'] === 'across') { u = [-u[1], u[0]]; [hl, hs] = [hs, hl]; }
  const at = (s: number, t: number, z: number): [number, number, number] => [b.c[0] + s * u[0] - t * u[1], b.c[1] + s * u[1] + t * u[0], z];
  const L = hl + e, S = hs + e, pts: [number, number, number][] = [];
  const box = (z: number) => { for (const s of [-L, L]) for (const t of [-S, S]) pts.push(at(s, t, z)); };
  box(-e);
  switch (radial) {
    case 'gabled': pts.push(at(-L, 0, h), at(L, 0, h)); break;
    case 'half-hipped': case 'hipped': case 'side_hipped': { const k = Math.max(0, hl - hs * (radial === 'hipped' ? 1 : 0.5)); pts.push(at(-k, 0, h), at(k, 0, h)); break; }
    case 'mansard': case 'gambrel': {
      const l1 = radial === 'mansard' ? hl - hs * 0.25 : L, l2 = radial === 'mansard' ? hl - hs * 0.6 : L;
      for (const s of [-1, 1]) { for (const t of [-0.75, 0.75]) pts.push(at(s * l1, t * hs, h * 0.65)); for (const t of [-0.2, 0.2]) pts.push(at(s * l2, t * hs, h)); }
      break;
    }
    case 'round':
      for (let i = 0; i <= 10; i++) { const a = (Math.PI * i) / 10; for (const l of [-L, L]) pts.push(at(l, S * Math.cos(a), h * Math.sin(a))); }
      break;
    case 'dome': case 'onion':
      for (let i = 0; i < 6; i++) { const f = (Math.PI * i) / 12; for (let k = 0; k < 24; k++) { const a = (Math.PI * k) / 12; pts.push(at(L * Math.cos(f) * Math.cos(a), S * Math.cos(f) * Math.sin(a), h * Math.sin(f))); } }
      pts.push(at(0, 0, h));
      break;
    case 'pyramidal': pts.push(at(0, 0, h)); break;
    case 'skillion': {
      // roof:direction = rumo (graus a partir do norte) para onde a água desce.
      const d = parseFloat(tags['roof:direction'] ?? '');
      const dir: Pt = Number.isFinite(d) ? [Math.sin((d * Math.PI) / 180), Math.cos((d * Math.PI) / 180)] : [-u[1], u[0]];
      const proj = ring.map((p) => (p[0] - b.c[0]) * dir[0] + (p[1] - b.c[1]) * dir[1]), p0 = Math.min(...proj), p1 = Math.max(...proj), W = Math.hypot(hl, hs) + e;
      pts.length = 0;
      for (const q of [-W, W]) {
        const P = (k: number, z: number): [number, number, number] => [b.c[0] + k * dir[0] - q * dir[1], b.c[1] + k * dir[1] + q * dir[0], z];
        pts.push(P(p0 - e, -e), P(p1 + e, -e), P(p0 - e, h), P(p0, h), P(p1 + e, 0));
      }
      break;
    }
    default: return null;
  }
  const hull = w.Manifold.hull(pts), prism = cs.extrude(h + e), out = prism.intersect(hull);
  hull.delete(); prism.delete();
  if (out.isEmpty()) { out.delete(); return null; }
  return out;
}
