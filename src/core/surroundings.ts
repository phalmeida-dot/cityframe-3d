import type { CrossSection, Manifold } from 'manifold-3d';
import { shade, seedOf } from './monument/design';
import { orientedBox } from './roofs';
import type { Wasm } from './solids';
import type { ModelConfig, Pt, Tags } from './types';

/** Tons do entorno: três de parede (null = cor padrão dos prédios) e dois de telhado, coerentes com o destino. */
export interface TownPalette { walls: (string | null)[]; roofs: string[] }
const WARM: TownPalette = { walls: [null, '#e2c08c', '#d9a78c'], roofs: ['#b0583f', '#8d857b'] };
const TOWN: [string[], TownPalette][] = [
  [['skyscraper', 'stadium', 'station', 'suspension_bridge', 'cable_bridge'], { walls: [null, '#cfd3d4', '#c9b59a'], roofs: ['#8a8f92', '#a9674e'] }],
  [['pagoda', 'shrine', 'buddhist_temple'], { walls: [null, '#cbb89a', '#a9927a'], roofs: ['#5f666b', '#7c5a45'] }],
  [['mosque', 'mausoleum', 'pyramid', 'hindu_temple'], { walls: [null, '#dcbf90', '#cfa883'], roofs: ['#b98a62', '#9c9184'] }],
];
export const townPalette = (cfg: ModelConfig): TownPalette => TOWN.find(([t]) => cfg.destination && !cfg.destination.design.dedicated && t.includes(cfg.destination.design.type))?.[1] ?? WARM;
export const hash01 = (s: string) => { let h = seedOf(s); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15; return (h >>> 0) / 4294967296; };
export { shade };

export type RoofStyle = 'flat' | 'gabled' | 'hipped' | 'skillion';
/** Telhado para prédios sem roof:shape: baixos e regulares ganham águas; os demais, terraço com platibanda. */
export function pickRoof(id: string, tags: Tags, ring: Pt[], areaM2: number, topM: number): RoofStyle {
  if (tags['roof:shape'] || tags['building:part'] || ring.length > 9 || topM > 15 || areaM2 > 900) return 'flat';
  const b = orientedBox(ring), box = 4 * b.hl * b.hs;
  if (box < 1e-6 || areaM2 / box < 0.82) return 'flat';
  const h = hash01(`${id}t`);
  return h < 0.36 ? 'hipped' : h < 0.68 ? 'gabled' : h < 0.82 ? 'skillion' : 'flat';
}

export interface FacadeOpts { minFeature: number; minRelief: number; /** mm por metro na horizontal e na vertical. */ S: number; V: number; id: string; /** O ponto (mm) está dentro de um prédio vizinho? */ blocked(x: number, y: number): boolean }
export const FACADE_MIN = 9; // lado mínimo em larguras de bico para as janelas serem legíveis

/**
 * Parede com janelas rebaixadas. Os vãos são recortes verticais na planta (2D, barato) e as faixas de andar fecham
 * a planta inteira entre eles; cada pilastra e cada rebaixo respeita a largura mínima do perfil. Só fachadas expostas são recortadas.
 */
export function facade(w: Wasm, cs: CrossSection, z0: number, zGround: number, z1: number, o: FacadeOpts): Manifold[] | null {
  const mf = Math.max(o.minFeature, 0.12), mr = Math.max(o.minRelief, 0.15), dp = mf, H = z1 - zGround, style = hash01(`${o.id}f`);
  const pitch = Math.max(2.6 * mf, (2.9 + 1.4 * hash01(`${o.id}p`)) * o.S), ww = Math.max(1.25 * mf, pitch * (style < 0.3 ? 0.62 : 0.46)), rowH = Math.max(3 * mr, 3.1 * o.V), rows = Math.min(14, Math.floor((H - mr) / rowH));
  if (rows < 1) return null;
  const cuts: Pt[][] = [];
  for (const r of cs.toPolygons() as Pt[][]) for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.min(40, Math.floor((L - 2.4 * mf) / pitch));
    if (n < 1) continue;
    const u: Pt = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], out: Pt = [u[1], -u[0]], s0 = (L - n * pitch) / 2;
    for (let k = 0; k < n; k++) {
      const c = s0 + pitch * (k + 0.5), x = a[0] + u[0] * c, y = a[1] + u[1] * c;
      if (o.blocked(x + out[0] * mf * 0.7, y + out[1] * mf * 0.7)) continue;
      const P = (t: number, d: number): Pt => [x + u[0] * t + out[0] * d, y + u[1] * t + out[1] * d], q = ww / 2;
      cuts.push([P(-q, -dp), P(q, -dp), P(q, mf), P(-q, mf)].reverse());
    }
  }
  if (!cuts.length) return null;
  // As janelas são retângulos anti-horários disjuntos.
  const pos = cuts.map((c) => (area2(c) < 0 ? c.slice().reverse() : c)), holes = w.CrossSection.nonZero(pos), core = cs.subtract(holes);
  holes.delete();
  // Sobra um miolo com a espessura mínima? Planta estreita demais perderia a parede.
  const check = core.offset(-mf / 2, 'Miter', 2), whole = check.numContour() > 0 && check.area() > cs.area() * 0.3; check.delete();
  if (!whole) { core.delete(); return null; }
  const out: Manifold[] = [], slab = (c: CrossSection, a: number, b: number) => { const e = c.extrude(Math.max(0.05, b - a)); out.push(e.translate(0, 0, a)); e.delete(); };
  slab(core, z0, z1);
  const fh = (H - mr) / rows, wh = Math.max(mr * 1.3, fh * (style < 0.3 ? 0.62 : 0.52)); let z = z0;
  for (let i = 0; i < rows; i++) { const s = zGround + fh * i + (fh - wh) * 0.6; slab(cs, z, s); z = s + wh; }
  slab(cs, z, z1); core.delete();
  return out;
}
const area2 = (r: Pt[]) => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);

/** Platibanda com terraço rebaixado e, nos maiores, casa de máquinas. Devolve [parede, telhado]. */
export function terrace(w: Wasm, cs: CrossSection, z1: number, o: FacadeOpts): { wall: Manifold[]; floor: Manifold | null } {
  const mf = Math.max(o.minFeature, 0.12), mr = Math.max(o.minRelief, 0.15), th = Math.max(1.3 * mf, 0.4 * o.S), inn = cs.offset(-th, 'Miter', 2), up = Math.max(mr, 0.9 * o.V), wall: Manifold[] = [];
  if (inn.isEmpty() || inn.area() < 9 * mf * mf) { inn.delete(); return { wall, floor: null }; }
  const ring = cs.subtract(inn), e = ring.extrude(up + 0.05); wall.push(e.translate(0, 0, z1 - 0.05)); e.delete(); ring.delete();
  const lay = Math.max(mr * 0.5, 0.2), g = inn.offset(0.03, 'Miter', 2), f = g.extrude(lay), floor = f.translate(0, 0, z1 - lay * 0.5); f.delete(); g.delete();
  const deep = inn.offset(-2.2 * mf, 'Miter', 2);
  if (!deep.isEmpty() && deep.area() > 60 * mf * mf && hash01(`${o.id}m`) < 0.62) {
    const parts = deep.decompose(), big = parts.reduce((a, b) => (b.area() > a.area() ? b : a)), ring0 = (big.toPolygons() as Pt[][]).sort((a, b) => Math.abs(area2(b)) - Math.abs(area2(a)))[0], b = orientedBox(ring0), k = 0.24 + 0.14 * hash01(`${o.id}k`), hl = Math.max(1.6 * mf, Math.min(b.hl * k * 1.5, 5 * o.S)), hs = Math.max(1.4 * mf, Math.min(b.hs * k * 1.6, 3.5 * o.S)), s = b.hl * (hash01(`${o.id}s`) - 0.5) * 0.6;
    const P = (x: number, y: number): Pt => [b.c[0] + (s + x) * b.u[0] - y * b.u[1], b.c[1] + (s + x) * b.u[1] + y * b.u[0]], box = w.CrossSection.nonZero([[P(-hl, -hs), P(hl, -hs), P(hl, hs), P(-hl, hs)]]), fit = box.intersect(big);
    if (!fit.isEmpty() && fit.area() > box.area() * 0.8) { const x = fit.extrude(Math.max(2.2 * mr, 2.6 * o.V) + 0.1); wall.push(x.translate(0, 0, z1 - 0.1)); x.delete(); }
    box.delete(); fit.delete(); parts.forEach((p) => p.delete());
  }
  deep.delete(); inn.delete();
  return { wall, floor };
}
