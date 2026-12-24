import type { Manifold } from 'manifold-3d';
import { ringBounds, pointInPoly } from './geo';
import { orientedBox, taper } from './roofs';
import type { Wasm } from './solids';
import type { Building, Pt, Tags } from './types';

/**
 * Complementos para monumentos dos presets cujo volume o OSM não descreve. São volumes simplificados com
 * dimensões públicas aproximadas, sempre avisados na interface (aviso `landmark`).
 */
export interface Landmark { id: string; name: string; lat: number; lon: number }
export const LANDMARKS: Landmark[] = [
  { id: 'teatro-amazonas', name: 'Teatro Amazonas', lat: -3.13026, lon: -60.02342 },
  { id: 'eiffel', name: 'Tour Eiffel', lat: 48.85826, lon: 2.2945 },
  { id: 'cristo', name: 'Cristo Redentor', lat: -22.95192, lon: -43.21049 },
];

/** Acrescenta ao edifício do OSM só o que falta (tags explícitas do mapa continuam mandando). */
export function enrichBuilding(b: Building, at: Pt, id: string): boolean {
  if (!b.polys.some((p) => pointInPoly(at[0], at[1], p))) return false;
  if (id === 'eiffel') { b.tags = { ...b.tags, 'building:shape': 'pyramidal', height: b.tags.height ?? '330' }; return true; }
  if (id === 'teatro-amazonas' && !b.parts.length && !b.tags.height) {
    const box = orientedBox(b.polys[0][0]), circle = (r: number, k = 0): Pt[] =>
      Array.from({ length: 24 }, (_, i): Pt => [box.c[0] + k * box.u[0] + r * Math.cos((i * Math.PI) / 12), box.c[1] + k * box.u[1] + r * Math.sin((i * Math.PI) / 12)]);
    const t: Tags = { 'building:part': 'yes' };
    b.parts.push(
      { id: `${b.id}-corpo`, polys: b.polys, tags: { ...t, height: '24', 'roof:shape': 'hipped', 'roof:height': '6' } },
      { id: `${b.id}-tambor`, polys: [[circle(9)]], tags: { ...t, height: '37', 'roof:shape': 'dome', 'roof:height': '9' } },
      { id: `${b.id}-lanterna`, polys: [[circle(1.8)]], tags: { ...t, height: '41', 'roof:shape': 'pyramidal', 'roof:height': '3' } },
    );
    return true;
  }
  return false;
}

/** Perfil curvo da torre (fração da largura da base em função da altura relativa). */
export const towerProfile = (t: number): number => {
  const k: [number, number][] = [[0, 1], [0.08, 0.77], [0.175, 0.57], [0.26, 0.42], [0.35, 0.32], [0.5, 0.215], [0.7, 0.145], [0.84, 0.115], [0.91, 0.1], [0.94, 0.045], [1, 0.02]];
  for (let i = 1; i < k.length; i++) if (t <= k[i][0]) { const [a, b] = [k[i - 1], k[i]]; return a[1] + ((t - a[0]) / (b[0] - a[0])) * (b[1] - a[1]); }
  return 0.02;
};

export function towerSolid(w: Wasm, b: Building, scale: number, hMm: number): Manifold {
  const r = b.polys[0][0].map(([x, y]): Pt => [x * scale, y * scale]), q = ringBounds(r);
  const cs = w.CrossSection.nonZero([r]);
  const m = taper(w, cs, [(q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2], hMm, (t) => Math.max(towerProfile(t), 0.021), 34);
  cs.delete();
  return m;
}

/** Cristo Redentor: pedestal de 8 m, estátua de 30 m, 28 m de envergadura (eixo norte–sul, voltado a leste). */
export function cristoSolid(w: Wasm, s: number): Manifold {
  const box = (x: number, y: number, z: number, z0: number) => { const a = w.Manifold.cube([x * s, y * s, z * s], true), b = a.translate(0, 0, (z0 + z / 2) * s); a.delete(); return b; };
  const body = w.Manifold.cylinder(27.5 * s, 4.2 * s, 2.4 * s, 16), bodyUp = body.translate(0, 0, 7 * s);
  const head = w.Manifold.sphere(2 * s, 16), headUp = head.translate(0, 0, 36 * s);
  const parts = [box(10, 10, 8, 0), bodyUp, box(3.4, 28, 3.6, 28.5), headUp], u = w.Manifold.union(parts);
  [body, head, ...parts].forEach((p) => p.delete());
  return u;
}
