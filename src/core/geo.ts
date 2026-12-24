import polygonClipping from 'polygon-clipping';
import type { Poly, Pt, Ring } from './types';

const R = 6371008.8;
const D = Math.PI / 180;
export interface BBox { w: number; s: number; e: number; n: number }

/** Projeção equiretangular local centrada (metros). Erro < 0,1% nas áreas suportadas (≤ 12 km). */
export function projector(lat0: number, lon0: number) {
  const kx = R * D * Math.cos(lat0 * D), ky = R * D;
  const wrap = (d: number) => (d > 180 ? d - 360 : d < -180 ? d + 360 : d);
  return {
    fwd: (lon: number, lat: number): Pt => [wrap(lon - lon0) * kx, (lat - lat0) * ky],
    inv: (x: number, y: number): Pt => [lon0 + x / kx, lat0 + y / ky],
  };
}
export type Projector = ReturnType<typeof projector>;

export function bboxAround(p: Projector, halfW: number, halfH: number): BBox {
  const [w, s] = p.inv(-halfW, -halfH), [e, n] = p.inv(halfW, halfH);
  return { w: Math.max(-180, w), s: Math.max(-85, s), e: Math.min(180, e), n: Math.min(85, n) };
}

export const lonToTile = (lon: number, z: number) => ((lon + 180) / 360) * 2 ** z;
export const latToTile = (lat: number, z: number) => {
  const s = Math.sin(lat * D);
  return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 2 ** z;
};
export const tileToLon = (x: number, z: number) => (x / 2 ** z) * 360 - 180;
export const tileToLat = (y: number, z: number) => Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) / D;

export function ringArea(r: Ring): number {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return a / 2;
}
export const polyArea = (p: Poly) => p.reduce((s, r, i) => s + (i ? -1 : 1) * Math.abs(ringArea(r)), 0);

/** Fecha/limpa anel: remove ponto final repetido, duplicados consecutivos e colineares. */
export function cleanRing(ring: Ring, eps = 1e-3): Ring | null {
  const r: Ring = [];
  for (const p of ring) {
    if (!Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
    const q = r[r.length - 1];
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > eps) r.push(p);
  }
  while (r.length > 1 && Math.hypot(r[0][0] - r[r.length - 1][0], r[0][1] - r[r.length - 1][1]) <= eps) r.pop();
  for (let changed = true; changed && r.length >= 3;) {
    changed = false;
    for (let i = 0; i < r.length && r.length >= 3; i++) {
      const a = r[(i + r.length - 1) % r.length], b = r[i], c = r[(i + 1) % r.length];
      const base = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const cross = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
      if (base < eps || cross / base < eps) { r.splice(i--, 1); changed = true; }
    }
  }
  return r.length >= 3 && Math.abs(ringArea(r)) > eps * eps ? r : null;
}
/** Limpa polígono e normaliza orientação: externo anti-horário, buracos horários. */
export function cleanPoly(poly: Poly, eps = 1e-3): Poly | null {
  const outer = poly[0] && cleanRing(poly[0], eps);
  if (!outer) return null;
  if (ringArea(outer) < 0) outer.reverse();
  const out: Poly = [outer];
  for (const h of poly.slice(1)) {
    const c = cleanRing(h, eps);
    if (c) { if (ringArea(c) > 0) c.reverse(); out.push(c); }
  }
  return out;
}

export function ringBounds(r: Ring) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of r) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return { x0, y0, x1, y1 };
}

/** Recorte 2D rigoroso pelo retângulo útil |x|≤hw, |y|≤hh, preservando buracos. */
export function clipToRect(polys: Poly[], hw: number, hh: number): Poly[] {
  const rect: Poly = [[[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]];
  const out: Poly[] = [];
  for (const poly of polys) {
    const b = ringBounds(poly[0]);
    if (b.x0 >= -hw && b.x1 <= hw && b.y0 >= -hh && b.y1 <= hh) { out.push(poly); continue; }
    if (b.x1 <= -hw || b.x0 >= hw || b.y1 <= -hh || b.y0 >= hh) continue;
    let res: Poly[];
    try {
      res = polygonClipping.intersection(poly as never, rect as never) as unknown as Poly[];
    } catch {
      // Geometria auto-intersectante que o sweep-line não resolve: Sutherland–Hodgman (retângulo é convexo).
      res = [poly.map((r) => clipRingConvex(r, hw, hh)).filter((r) => r.length >= 3)];
    }
    for (const p of res) { const c = p.length ? cleanPoly(p) : null; if (c) out.push(c); }
  }
  return out;
}
function clipRingConvex(ring: Ring, hw: number, hh: number): Ring {
  let r = ring;
  for (const [ax, s, lim] of [[0, 1, hw], [0, -1, hw], [1, 1, hh], [1, -1, hh]] as const) {
    const out: Ring = [];
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], da = lim - s * a[ax], db = lim - s * b[ax];
      if (da >= 0) out.push(a);
      if (da >= 0 !== db >= 0) { const t = da / (da - db); out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]); }
    }
    r = out;
  }
  return r;
}

export function pointInRing(x: number, y: number, r: Ring): boolean {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i], b = r[j];
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
export const pointInPoly = (x: number, y: number, p: Poly) => pointInRing(x, y, p[0]) && !p.slice(1).some((h) => pointInRing(x, y, h));

/** Ponto garantidamente interno (varredura horizontal no meio do anel). */
export function interiorPoint(p: Poly): Pt {
  const b = ringBounds(p[0]);
  let best: Pt = p[0][0], bestW = -1;
  for (const f of [0.5, 0.37, 0.63, 0.2, 0.8]) {
    const y = b.y0 + (b.y1 - b.y0) * f, xs: number[] = [];
    for (const r of p) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const a = r[i], c = r[j];
      if (a[1] > y !== c[1] > y) xs.push(((c[0] - a[0]) * (y - a[1])) / (c[1] - a[1]) + a[0]);
    }
    xs.sort((m, n) => m - n);
    for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > bestW) { bestW = xs[i + 1] - xs[i]; best = [(xs[i] + xs[i + 1]) / 2, y]; }
  }
  return best;
}
