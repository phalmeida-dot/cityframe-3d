import type { CrossSection, Manifold } from 'manifold-3d';
import { Arena, type Wasm } from '../solids';
import type { Pt } from '../types';

export interface BuildOpts {
  /** mm por metro, na horizontal e na vertical. */
  sx: number; sz: number;
  minFeature: number; minRelief: number;
  /** Altura do piso do monumento acima do pé da escada e profundidade total do embasamento (mm). */
  podiumMm: number; belowMm: number;
}
/** Peças de cor de um monumento. A ordem é a prioridade: onde duas se cruzam, fica a cor da primeira. */
export const PART_KEYS = ['domeDetail', 'gold', 'trim', 'domeAccent', 'dome', 'glass', 'drum', 'cable', 'accent', 'metal', 'wall', 'road', 'roof', 'stone', 'deck', 'base', 'lawn', 'river'] as const;
export type PartKey = (typeof PART_KEYS)[number];
export interface MonumentPart { key: PartKey; solid: Manifold }
export interface BuiltMonument { parts: MonumentPart[]; /** Extensão ocupada (mm), no referencial local. */ box: { x0: number; x1: number; y0: number; y1: number }; bays: number }

/** FNV-1a de um rótulo com a semente: variação estável, independente da ordem das chamadas. */
export const mix = (seed: number, tag: string) => { let h = (seed ^ 2166136261) >>> 0; for (let i = 0; i < tag.length; i++) h = Math.imul(h ^ tag.charCodeAt(i), 16777619); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15; return (h >>> 0) / 4294967296; };

/** Embutimento entre peças: garante contato em área, nunca só por aresta. */
export const EPS = 0.12;
export type P3 = [number, number, number];
export type WinKind = 'arch' | 'rect' | 'round' | 'lunette';
export interface WinOpts { kind?: WinKind; hood?: boolean | 'gable'; balcony?: boolean; frame?: PartKey | null; glass?: PartKey | null; wall?: PartKey; /** Caixilhos e traçaria no vão (padrão: quando cabem). */ mull?: boolean; /** Peitoril (padrão: janelas acima do chão). */ sill?: boolean }

/**
 * Caixa de ferramentas dos monumentos: tudo é sólido fechado, com frente em +x e piso em z = 0 (mm).
 * `t`/`tz` devolvem a medida real em mm ou o mínimo imprimível do perfil, o que for maior.
 */
export class Kit {
  readonly A = new Arena();
  readonly S: number; readonly V: number; readonly mf: number;
  /** Menor degrau vertical e menor saliência/rebaixo lateral impressos com nitidez. */
  readonly mr: number; readonly d: number;
  bays = 0;
  /** Semente do destino: escolhe telha, dentículos, traçaria e outros acabamentos. */
  seed = 1;
  private groups = new Map<string, { cut: Manifold; parts: [PartKey, Manifold][] }>();
  /** 0 a 1, estável para o par destino + rótulo. */
  vary(tag: string) { return mix(this.seed, tag); }
  pick<X>(tag: string, l: readonly X[]): X { return l[Math.min(l.length - 1, Math.floor(this.vary(tag) * l.length))]; }
  private solids: Partial<Record<PartKey, Manifold[]>> = {};
  private cuts: Partial<Record<PartKey, Manifold[]>> = {};
  constructor(readonly w: Wasm, readonly o: BuildOpts) { this.S = o.sx; this.V = o.sz; this.mf = Math.max(o.minFeature, 0.1); this.mr = Math.max(o.minRelief, 0.15); this.d = Math.max(this.mf, 0.15); }
  m(v: number) { return v * this.S; }
  t(v: number, k = 1) { return Math.max(v * this.S, this.mf * k); }
  tz(v: number, k = 1) { return Math.max(v * this.V, this.mr * k); }

  add(k: PartKey, ...ms: Manifold[]) { (this.solids[k] ??= []).push(...ms.filter((x) => !x.isEmpty())); }
  cut(k: PartKey, ...ms: Manifold[]) { (this.cuts[k] ??= []).push(...ms); }
  union(ms: Manifold[]) { return this.A.keep(this.w.Manifold.union(ms)); }
  sub(a: Manifold, ...b: Manifold[]) { return b.length ? this.A.keep(a.subtract(b.length > 1 ? this.union(b) : b[0])) : a; }
  and(a: Manifold, b: Manifold) { return this.A.keep(a.intersect(b)); }
  move(m: Manifold, x: number, y: number, z = 0) { return this.A.keep(m.translate(x, y, z)); }
  turn(m: Manifold, deg: number) { return this.A.keep(m.rotate([0, 0, deg])); }

  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) { return this.move(this.A.keep(this.w.Manifold.cube([Math.max(1e-3, x1 - x0), Math.max(1e-3, y1 - y0), Math.max(1e-3, z1 - z0)])), x0, y0, z0); }
  segs(r: number) { return r > 6 ? 64 : r > 2 ? 40 : r > 0.6 ? 20 : 12; }
  cyl(x: number, y: number, z0: number, z1: number, r0: number, r1 = r0, n = this.segs(Math.max(r0, r1))) { return this.move(this.A.keep(this.w.Manifold.cylinder(Math.max(1e-3, z1 - z0), r0, r1, n)), x, y, z0); }
  ball(x: number, y: number, z: number, r: number, k = 1) { return this.move(this.A.keep(this.A.keep(this.w.Manifold.sphere(r, this.segs(r))).scale([1, 1, k])), x, y, z); }
  hull(pts: P3[]) { return this.A.keep(this.w.Manifold.hull(pts)); }
  /** Barra reta entre dois pontos, com seção w (horizontal) × h (na vertical). */
  bar(a: P3, b: P3, w: number, h = w) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n: Pt = L > 1e-6 ? [-(b[1] - a[1]) / L, (b[0] - a[0]) / L] : [0, 1], u: Pt = [n[1], -n[0]], steep = Math.abs(b[2] - a[2]) > L, pts: P3[] = [];
    for (const p of [a, b]) for (const i of [-0.5, 0.5]) for (const j of [-0.5, 0.5]) pts.push(steep ? [p[0] + n[0] * i * w + u[0] * j * h, p[1] + n[1] * i * w + u[1] * j * h, p[2]] : [p[0] + n[0] * i * w, p[1] + n[1] * i * w, p[2] + j * h]);
    return this.hull(pts);
  }
  poly(p: Pt[]) { return this.A.keep(this.w.CrossSection.nonZero([p])); }
  polys(p: Pt[][]) { return this.A.keep(this.w.CrossSection.nonZero(p)); }
  offset(cs: CrossSection, r: number, join: 'Miter' | 'Round' = 'Miter') { return this.A.keep(cs.offset(r, join, 2, 24)); }
  prism(cs: CrossSection, z0: number, z1: number, x = 0, y = 0) { return this.move(this.A.keep(cs.extrude(Math.max(1e-3, z1 - z0))), x, y, z0); }
  /** Anel vertical seguindo o contorno, com a espessura toda para dentro. */
  ring(cs: CrossSection, th: number, z0: number, z1: number, x = 0, y = 0) { const i = this.offset(cs, -th); return this.prism(i.isEmpty() ? cs : this.A.keep(cs.subtract(i)), z0, z1, x, y); }
  /** Sólido de revolução a partir de um perfil [raio, z] de baixo para cima. */
  lathe(x: number, y: number, prof: Pt[], n = this.segs(Math.max(...prof.map((p) => p[0])))) {
    const z0 = prof[0][1], z1 = prof[prof.length - 1][1], pts: Pt[] = [[0, z0], ...prof.filter((p) => p[0] > 1e-3 || (p[1] !== z0 && p[1] !== z1)), [0, z1]];
    return this.move(this.A.keep(this.poly(pts).revolve(n)), x, y, 0);
  }
  rectPts(hx: number, hy: number, x = 0, y = 0): Pt[] { return [[x - hx, y - hy], [x + hx, y - hy], [x + hx, y + hy], [x - hx, y + hy]]; }
  ngon(rx: number, ry: number, n: number, x = 0, y = 0, a0 = Math.PI / n): Pt[] { return Array.from({ length: n }, (_, i): Pt => [x + rx * Math.cos(a0 + (2 * Math.PI * i) / n), y + ry * Math.sin(a0 + (2 * Math.PI * i) / n)]); }

  // ---------- Desenho na parede: coordenadas (t, z), t para a esquerda de quem olha de dentro ----------
  onWall(cs: CrossSection, at: Pt, n: Pt, d0: number, d1: number) {
    const e = this.A.keep(this.A.keep(cs.extrude(d1 - d0)).translate(0, 0, d0));
    return this.A.keep(e.transform([-n[1], n[0], 0, 0, 0, 0, 1, 0, n[0], n[1], 0, 0, at[0], at[1], 0, 1]));
  }
  rect(t: number, z0: number, wd: number, h: number) { return this.poly([[t - wd / 2, z0], [t + wd / 2, z0], [t + wd / 2, z0 + h], [t - wd / 2, z0 + h]]); }
  arch(t: number, z0: number, wd: number, h: number, pointed = 0) {
    const r = wd / 2, rise = Math.min(h, r * (1 + pointed)), k = h - rise, p: Pt[] = [[t - r, z0], [t + r, z0]], n = r > 1.5 ? 20 : 10;
    for (let i = 0; i <= n; i++) { const a = (Math.PI * i) / n, s = Math.sin(a); p.push([t + r * Math.cos(a), z0 + k + rise * (pointed ? s ** (1 / (1 + pointed)) * (1 - 0.12 * pointed * (1 - s)) : s)]); }
    return this.poly(p);
  }
  disc(t: number, z: number, r: number, rz = r) { return this.poly(Array.from({ length: r > 1.2 ? 28 : 16 }, (_, i): Pt => [t + r * Math.cos((2 * Math.PI * (i + 0.5)) / (r > 1.2 ? 28 : 16)), z + rz * Math.sin((2 * Math.PI * (i + 0.5)) / (r > 1.2 ? 28 : 16))])); }

  /** Traçaria e caixilhos de um vão (figura na origem), só quando cada pano de vidro continua mais largo que o bico. */
  private tracery(cs: CrossSection, kind: WinKind, wd: number, h: number): CrossSection | null {
    const b = this.mf, bars: Pt[][] = [];
    if (kind === 'round') {
      const r = Math.min(wd, h) / 2, c = r; if (r < 2.4 * b) return null;
      const big = r > 6.5 * b, n = big ? Math.min(12, 2 * Math.floor((Math.PI * r) / (5.2 * b))) : r > 4 * b ? 6 : 4, hub = big ? r * 0.2 : b * 0.8, disc = (q: number) => this.disc(0, c, q);
      for (let i = 0; i < n; i++) { const a = (2 * Math.PI * (i + 0.5)) / n, u: Pt = [Math.cos(a), Math.sin(a)], v: Pt = [-u[1] * b * 0.5, u[0] * b * 0.5]; bars.push([[v[0], c + v[1]], [-v[0], c - v[1]], [u[0] * r * 1.1 - v[0], c + u[1] * r * 1.1 - v[1]], [u[0] * r * 1.1 + v[0], c + u[1] * r * 1.1 + v[1]]]); }
      let t = this.A.keep(this.polys(bars.map((q) => (area(q) < 0 ? q.reverse() : q))).add(disc(hub + b * 0.4)));
      if (big) { t = this.A.keep(t.add(this.A.keep(disc(r * 0.62 + b * 0.5).subtract(disc(r * 0.62 - b * 0.5))))); if (hub > 1.7 * b) t = this.A.keep(t.subtract(disc(hub - b * 0.6))); }
      return this.A.keep(t.intersect(cs));
    }
    if (wd < 3.4 * b) return null;
    const nv = Math.min(4, Math.max(1, Math.floor(wd / (3.1 * b)) - 1)), pane = wd / (nv + 1), nh = Math.min(5, Math.floor(h / Math.max(pane * 1.5, 3 * b)));
    for (let i = 1; i <= nv; i++) bars.push([[-wd / 2 + pane * i - b / 2, -0.1], [-wd / 2 + pane * i + b / 2, -0.1], [-wd / 2 + pane * i + b / 2, h + 0.1], [-wd / 2 + pane * i - b / 2, h + 0.1]]);
    for (let i = 1; i < nh; i++) bars.push([[-wd / 2 - 0.1, (h * i) / nh - b / 2], [wd / 2 + 0.1, (h * i) / nh - b / 2], [wd / 2 + 0.1, (h * i) / nh + b / 2], [-wd / 2 - 0.1, (h * i) / nh + b / 2]]);
    return this.A.keep(this.polys(bars).intersect(cs));
  }
  /**
   * Janela completa: rebaixo, vidro escuro no fundo, caixilhos, moldura em relevo com peitoril e fecho do arco (aduelas nos
   * arcos grandes); frontão e sacada opcionais. `wd` × `h` é o vão; o que a escala deixaria mais fino que o bico é engrossado.
   * Janelas iguais compartilham os mesmos sólidos: só a posição muda.
   */
  win(at: Pt, n: Pt, t: number, z: number, wd: number, h: number, q: WinOpts = {}) {
    const { kind = 'arch', frame = 'trim', glass = 'glass', wall = 'wall' } = q, low = z < 0.1;
    wd = Math.max(wd, this.mf); h = Math.max(h, this.mr); this.bays++;
    const sill = (q.sill ?? true) && !low && !q.balcony, id = [kind, wd.toFixed(3), h.toFixed(3), frame, glass, q.hood ?? '', q.balcony ?? '', sill, q.mull ?? true].join('|');
    let g = this.groups.get(id); if (!g) this.groups.set(id, (g = this.window(kind, wd, h, frame, glass, q, sill)));
    const put = (m: Manifold) => this.A.keep(m.transform([-n[1], n[0], 0, 0, 0, 0, 1, 0, n[0], n[1], 0, 0, at[0] - n[1] * t, at[1] + n[0] * t, z, 1]));
    const c = put(g.cut); this.cut(wall, c); if (low && wall !== 'stone') this.cut('stone', c);
    for (const [k, m] of g.parts) this.add(k, put(m));
  }
  private window(kind: WinKind, wd: number, h: number, frame: PartKey | null, glass: PartKey | null, q: WinOpts, sill: boolean): { cut: Manifold; parts: [PartKey, Manifold][] } {
    const d = this.d, mf = this.mf, fr = Math.max(mf, Math.min(0.32 * this.S, wd * 0.35)), parts: [PartKey, Manifold][] = [], rec = wd > 7 * mf && h > 7 * mf ? 1.7 * d : d;
    const ex = (cs: CrossSection, d0: number, d1: number) => this.A.keep(this.A.keep(cs.extrude(d1 - d0)).translate(0, 0, d0)), put = (k: PartKey, cs: CrossSection, d0: number, d1: number) => { if (!cs.isEmpty()) parts.push([k, ex(cs, d0, d1)]); };
    const cs = kind === 'round' ? this.disc(0, h / 2, Math.min(wd, h) / 2) : kind === 'rect' ? this.rect(0, 0, wd, h) : this.arch(0, 0, wd, h);
    if (glass) {
      put(glass, this.offset(cs, 0.05), -rec - d - 0.05, -rec);
      const tr = q.mull === false ? null : this.tracery(cs, kind, wd, h); if (tr) put(frame ?? 'trim', tr, -rec - d * 0.6, -rec + Math.max(d * 0.7, this.mr * 0.6));
    }
    if (frame) {
      const arch = kind === 'arch' || kind === 'lunette', r = wd / 2; let ring = this.A.keep(this.offset(cs, fr).subtract(cs));
      if (q.balcony === undefined && h > 5 * this.mr && wd > 2.6 * mf && arch) ring = this.A.keep(ring.add(this.poly([[-mf * 0.6, h - 0.02], [mf * 0.6, h - 0.02], [mf * 0.85, h + fr * 1.25 + this.mr * 0.5], [-mf * 0.85, h + fr * 1.25 + this.mr * 0.5]]))); // fecho
      put(frame, ring, -rec - EPS, d);
      if (arch && r > 3.4 * mf && h > r) put(frame, this.voussoirs(0, 0, wd, h, fr), d - EPS, d + Math.max(d * 0.75, this.mr * 0.7));
      if (sill) put(frame, this.rect(0, -fr - this.mr * 0.25, wd + 2 * fr + mf * 1.1, Math.max(this.mr, fr * 0.8)), -EPS, d * 1.8);
    }
    if (q.hood) {
      const w2 = wd / 2 + fr * 1.8, zt = h + fr, hh = Math.max(this.mr, 0.45 * this.V);
      put(frame ?? 'trim', q.hood === 'gable' ? this.poly([[-w2, zt], [w2, zt], [w2, zt + hh * 0.6], [0, zt + hh * 0.6 + w2 * 0.55], [-w2, zt + hh * 0.6]]) : this.rect(0, zt, 2 * w2, hh), -EPS, d * 1.6);
      if (w2 > 3 * mf) for (const s of [-1, 1]) put(frame ?? 'trim', this.rect(s * (w2 - mf * 0.7), zt - Math.max(2 * this.mr, fr), mf * 1.2, Math.max(2 * this.mr, fr) + EPS), -EPS, d * 1.3); // mísulas
    }
    if (q.balcony) put('glass', this.rect(0, -Math.max(this.mr, 0.25 * this.V), wd + 2.4 * fr, Math.max(2 * this.mr, 1.05 * this.V)), -EPS, Math.max(d * 1.5, 0.6 * this.S));
    return { cut: ex(cs, glass ? -rec - d : -d, 1.5 * d), parts };
  }
  /** Aduelas: blocos do arco separados por juntas radiais, com o fecho maior. Figura para `onWall`. */
  voussoirs(t: number, z0: number, wd: number, h: number, fr: number, pointed = 0): CrossSection {
    const r = wd / 2, zc = z0 + h - Math.min(h, r * (1 + pointed)), ring = this.A.keep(this.offset(this.arch(t, z0, wd, h, pointed), fr).subtract(this.arch(t, z0 - 1, wd, h + 1, pointed))), up = this.A.keep(ring.intersect(this.rect(t, zc, 6 * r, 6 * r)));
    const n = 2 * Math.max(2, Math.floor((Math.PI * (r + fr)) / (5 * this.mf))) + 1, j = this.mf * 0.8, cuts: Pt[][] = [];
    for (let i = 1; i < n; i++) { const a = (Math.PI * i) / n, u: Pt = [Math.cos(a), Math.sin(a)], v: Pt = [(-u[1] * j) / 2, (u[0] * j) / 2], R = (r + fr) * (1.4 + pointed); cuts.push([[t - v[0], zc - v[1]], [t + u[0] * R - v[0], zc + u[1] * R - v[1]], [t + u[0] * R + v[0], zc + u[1] * R + v[1]], [t + v[0], zc + v[1]]]); }
    return this.A.keep(up.subtract(this.polys(cuts)));
  }
  /** Fileira de `n` janelas iguais entre t0 e t1; reduz a quantidade quando não caberiam com molduras imprimíveis. */
  row(at: Pt, n: Pt, t0: number, t1: number, count: number, z: number, wd: number, h: number, q: WinOpts = {}) {
    const L = t1 - t0, k = Math.max(0, Math.min(count, Math.floor(L / (Math.max(wd, this.mf) + 3.2 * this.mf)))), step = L / Math.max(1, k);
    for (let i = 0; i < k; i++) this.win(at, n, t0 + step * (i + 0.5), z, wd, h, q);
    return k;
  }
  /** Cornija perfilada em volta de uma planta: friso, mísula e coroa em degraus; `dentil` acrescenta dentículos sob a coroa. */
  cornice(cs: CrossSection, zTop: number, h: number, out: number, key: PartKey = 'trim', x = 0, y = 0, dentil = false) {
    const o = Math.max(out, this.d), hh = Math.max(h, this.mr), n = Math.min(3, Math.floor(hh / this.mr), Math.floor(o / (this.d * 0.75)));
    if (n < 2) this.add(key, this.prism(this.offset(cs, o), zTop - hh, zTop, x, y));
    else for (let i = 0; i < n; i++) this.add(key, this.prism(this.offset(cs, (o * (i + 1)) / n), zTop - (hh * (n - i)) / n, zTop - (hh * (n - 1 - i)) / n + (i < n - 1 ? EPS : 0), x, y));
    if (dentil) { const dh = Math.max(this.mr * 1.1, hh * 0.5), g = this.comb(cs, Math.max(this.d, o * 0.6)); if (g) this.add(key, this.prism(g, zTop - hh - dh, zTop - hh + EPS, x, y)); }
  }
  /** Fileira de dentes ao longo das arestas de uma planta (dentículos, mísulas): uma só figura, extrudada de uma vez. */
  comb(cs: CrossSection, out: number, w = this.mf * 1.15, gap = this.mf * 1.25): CrossSection | null {
    const t: Pt[][] = [];
    for (const r of cs.toPolygons() as Pt[][]) for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.min(160, Math.floor((L - w) / (w + gap))) + 1; if (L < 2 * w) continue;
      const u: Pt = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], v: Pt = [u[1], -u[0]], st = n > 1 ? (L - w) / (n - 1) : 0;
      for (let j = 0; j < n; j++) { const s = n > 1 ? st * j : (L - w) / 2, P = (q: number, e: number): Pt => [a[0] + u[0] * q + v[0] * e, a[1] + u[1] * q + v[1] * e]; t.push([P(s, out), P(s + w, out), P(s + w, -0.3), P(s, -0.3)]); }
    }
    return t.length ? this.polys(t.map((q) => (area(q) < 0 ? q.reverse() : q))) : null;
  }
  pilaster(at: Pt, n: Pt, t: number, z0: number, z1: number, wd: number, key: PartKey = 'trim', k = 1) { this.add(key, this.onWall(this.rect(t, z0, Math.max(wd, this.mf * 1.2), z1 - z0), at, n, -EPS, this.d * k)); }
  /** Coluna com plinto, toro, fuste com caneluras (quando cabem), equino e ábaco. */
  column(x: number, y: number, z0: number, z1: number, r: number, key: PartKey = 'trim', sq = false, corinthian = false) {
    const R = Math.max(r, this.mf * 0.6), c = Math.max(this.mr, R * 0.7), q = R * 1.32, nf = Math.min(20, Math.floor((2 * Math.PI * R) / (2.3 * this.mf)));
    if (nf >= 8) { // caneluras: estrela suave, sulcos da largura do bico
      const e = Math.max(this.mr * 0.6, R * 0.09), N = nf * 4, p = Array.from({ length: N }, (_, i): Pt => { const a = (2 * Math.PI * i) / N, g = R - (i % 4 === 2 ? e : i % 2 ? e * 0.55 : 0); return [g * Math.cos(a), g * Math.sin(a)]; });
      this.add(key, this.move(this.A.keep(this.poly(p).extrude(z1 - z0 + 2 * EPS, 0, 0, [0.88, 0.88])), x, y, z0 - EPS));
    } else this.add(key, this.cyl(x, y, z0 - EPS, z1 + EPS, R, R * 0.9));
    if (z1 - z0 > 9 * this.mr) this.add(key, this.cyl(x, y, z0 + c * 0.5, z0 + c + Math.max(this.mr, R * 0.4), Math.max(R * 1.18, R + this.mf * 0.25), R));
    if (corinthian && z1 - z0 > 8 * this.mr) { // sino que se abre até o ábaco quadrado, com colar embaixo
      const h = Math.max(2.4 * this.mr, R * 2.1), e = q * 1.12;
      this.add(key, this.box(x - q, x + q, y - q, y + q, z0 - EPS, z0 + c), this.cyl(x, y, z1 - h, z1 - h * 0.86, R * 1.18), this.cyl(x, y, z1 - h * 0.87, z1 - c * 0.5, R * 0.92, e), this.box(x - e, x + e, y - e, y + e, z1 - c * 0.6, z1 + EPS));
    } else if (z1 - z0 > 5 * this.mr) {
      for (const [a, b] of [[z0 - EPS, z0 + c], [z1 - c, z1 + EPS]]) this.add(key, sq || q < 0.5 ? this.box(x - q, x + q, y - q, y + q, a, b) : this.cyl(x, y, a, b, q));
      if (z1 - z0 > 9 * this.mr) this.add(key, this.cyl(x, y, z1 - c - Math.max(this.mr, R * 0.5), z1 - c + EPS, R * 0.92, q));
    }
  }
  /** Balaustrada ao longo de uma linha: muro cheio na espessura mínima, balaústres em relevo, corrimão e pilaretes. */
  balustrade(line: P3[], h: number, o: { panel?: PartKey; cap?: PartKey; post?: number; ribs?: boolean } = {}) {
    const { panel = 'wall', cap = 'trim', post = 5, ribs = true } = o, th = this.t(0.35, 1.1), H = Math.max(h, 3 * this.mr), cz = this.mr, pw = this.t(0.9, 2.2);
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 0.05) continue;
      const strip = (z0: number, z1: number, w: number) => { const nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L, pts: P3[] = []; for (const p of [a, b]) for (const s of [-w / 2, w / 2]) for (const z of [z0, z1]) pts.push([p[0] + nx * s, p[1] + ny * s, p[2] + z]); return this.hull(pts); };
      this.add(panel, strip(-EPS * 2, H - cz * 0.5, th));
      this.add(cap, strip(H - cz, H, th + 2 * this.d * 0.7));
      if (ribs && H > 4 * this.mr) { const k = Math.floor(L / Math.max(2.4 * this.mf, 0.5 * this.S)); for (let j = 0; j < k && k < 120; j++) { const f = (j + 0.5) / k, p: P3 = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]; this.add(panel, this.cyl(p[0], p[1], p[2] - EPS, p[2] + H - cz * 0.6, th / 2 + this.d * 0.55, undefined, 6)); } }
    }
    // Pilaretes nas pontas e a cada `post` metros do percurso, não em cada segmento de uma curva.
    const seg = line.slice(1).map((b, i) => Math.hypot(b[0] - line[i][0], b[1] - line[i][1])), tot = seg.reduce((x, y) => x + y, 0), n = Math.max(1, Math.round(tot / Math.max(post * this.S, 6 * this.mf)));
    for (let j = 0; j <= n; j++) {
      let r = (tot * j) / n, i = 0; while (i < seg.length - 1 && r > seg[i]) r -= seg[i++];
      const a = line[i], b = line[i + 1], f = Math.min(1, r / (seg[i] || 1)), q: P3 = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
      this.add(cap, this.box(q[0] - pw / 2, q[0] + pw / 2, q[1] - pw / 2, q[1] + pw / 2, q[2] - EPS * 2, q[2] + H + cz * 0.6));
    }
  }
  /** Telhado sobre a caixa hx × hy: cumeeira ao longo do eixo x (ou y). `hip` = 0 duas águas, 1 quatro águas. */
  roof(key: PartKey, x: number, y: number, hx: number, hy: number, z0: number, h: number, hip = 1, along: 'x' | 'y' = hx >= hy ? 'x' : 'y') {
    const pts: P3[] = this.rectPts(hx, hy, x, y).flatMap((p): P3[] => [[p[0], p[1], z0 - EPS], [p[0], p[1], z0 + 0.02]]), L = along === 'x' ? hx : hy, W = along === 'x' ? hy : hx, k = Math.max(0, L - W * hip);
    for (const s of [-k, k]) pts.push(along === 'x' ? [x + s, y, z0 + h] : [x, y + s, z0 + h]);
    const m = this.hull(pts); this.add(key, m); this.tiles(key, x, y, L, W, k, z0 + 0.02, h, along, pts); return m;
  }
  /** Nervura sobre uma superfície inclinada, de a até b, embutida e com `rel` de saliência na vertical. */
  rib(a: P3, b: P3, w: number, rel: number, emb = 0.65) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n: Pt = [(-(b[1] - a[1]) / L) * w * 0.5, ((b[0] - a[0]) / L) * w * 0.5], p: P3[] = [];
    for (const q of [a, b]) for (const s of [-1, 1]) for (const e of [-emb, rel]) p.push([q[0] + n[0] * s, q[1] + n[1] * s, q[2] + e]);
    return this.hull(p);
  }
  /** Acabamento do telhado: 'tile' canais no caimento, 'slate' fiadas na horizontal, 'seam' chapas com junta em pé. */
  get roofing(): 'tile' | 'slate' | 'seam' { return this.pick('roofing', ['tile', 'tile', 'slate', 'seam', 'tile'] as const); }
  /** Telhas, espigões e cumeeira das águas de um telhado (medidas em mm, no eixo da cumeeira). */
  private tiles(key: PartKey, x: number, y: number, L: number, W: number, k: number, z0: number, h: number, along: 'x' | 'y', shell: P3[]) {
    // Telhas e cumeeira ficam dentro do envelope do telhado erguido pelo próprio relevo: nada passa do beiral nem lasca na cumeeira.
    const tl: Manifold[] = [], rg: Manifold[] = [], env = (d: number) => this.hull([...shell, ...shell.map((p): P3 => [p[0], p[1], p[2] + d])]);
    const rel = this.tileRel(W, h); this.tilesInto(tl, rg, x, y, L, W, k, z0, h, along, rel);
    if (tl.length) this.add(key, this.and(this.union(tl), env(rel * 1.5)));
    if (rg.length) this.add(key, this.and(this.union(rg), env(rel * 2.55)));
  }
  /** Relevo vertical da telha: nunca menos que ~0,45 mm de saliência medida na horizontal, para não virar lasca nas águas íngremes. */
  private tileRel(W: number, h: number) { return Math.max(this.mr * 0.85, 0.34, (0.45 * h) / Math.max(W, 1e-6));
  }
  private tilesInto(tl: Manifold[], rg: Manifold[], x: number, y: number, L: number, W: number, k: number, z0: number, h: number, along: 'x' | 'y', rel: number) {
    const mf = this.mf, sl = Math.hypot(W, h), P = (u: number, v: number, z: number): P3 => (along === 'x' ? [x + u, y + v, z] : [x + v, y + u, z]);
    if (W < 4 * mf || sl < 6 * mf || h < 2 * this.mr) return;
    const mode = this.roofing, w = mf * 1.28, pitch = Math.max((mode === 'seam' ? 5 : 3.2) * mf, (mode === 'seam' ? 1.6 : 0.9) * this.S), run = L - k, top = 0.96;
    if (mode === 'slate') {
      const n = Math.min(26, Math.floor(sl / Math.max(3 * mf, 0.8 * this.S)));
      for (let i = 1; i < n; i++) { const f = i / n, z = z0 + h * f, U = L - run * f, V = W * (1 - f); for (const s of [-1, 1]) { tl.push(this.rib(P(-U, s * V, z), P(U, s * V, z), w, rel * 0.95, 0.9)); if (run > 1) tl.push(this.rib(P(s * U, -V, z), P(s * U, V, z), w, rel * 0.95, 0.9)); } }
    } else {
      const n = Math.min(110, Math.max(2, Math.floor((2 * L) / pitch)));
      for (let i = 0; i <= n; i++) { const u = -L + w * 0.6 + ((2 * L - 1.2 * w) * i) / n, f = Math.min(top, run > 1e-6 ? (L - Math.abs(u)) / run : top); if (f * sl > 2 * mf) for (const s of [-1, 1]) tl.push(this.rib(P(u, s * W, z0), P(u, s * W * (1 - f), z0 + h * f), w, rel, 0.9)); }
      if (run > 2 * mf) { const m = Math.max(2, Math.floor((2 * W) / pitch)); for (let i = 1; i < m; i++) { const v = -W + (2 * W * i) / m, f = Math.min(top, 1 - Math.abs(v) / W); if (f * run > 2 * mf) for (const s of [-1, 1]) tl.push(this.rib(P(s * L, v, z0), P(s * (L - run * f), v, z0 + h * f), w, rel, 0.9)); } }
    }
    const rw = mf * 1.7, up = rel * 1.7; // cumeeira e espigões
    if (k > mf) rg.push(this.rib(P(-k, 0, z0 + h), P(k, 0, z0 + h), rw, up, 0.5));
    if (run > 2 * mf) for (const s of [-1, 1]) for (const t of [-1, 1]) rg.push(this.rib(P(s * L, t * W, z0), P(s * k, 0, z0 + h), rw, up * 0.85));
  }
  /** Gomos salientes sobre uma superfície de revolução dada pelo perfil [raio, z]. */
  gores(key: PartKey, x: number, y: number, prof: Pt[], n: number, rel: number, w = this.mf * 1.15, a0 = 0) {
    const min = Math.max((n * w) / (2 * Math.PI) * 1.35, w), use = prof.filter((p) => p[0] >= min); if (use.length < 2 || n < 3) return;
    const cs = this.poly([...use.map(([r, z]): Pt => [Math.max(0.02, r - 0.6), z - 0.05]), ...use.slice().reverse().map(([r, z], i): Pt => [r + rel, z + (i ? 0 : rel * 0.3)])].reverse() as Pt[]);
    const one = this.onWall(cs, [0, 0], [0, -1], -w / 2, w / 2);
    for (let i = 0; i < n; i++) this.add(key, this.move(this.turn(one, ((a0 + (2 * Math.PI * i) / n) * 180) / Math.PI), x, y));
  }
  /** Escadaria reta que desce de x0 para +x. */
  stairs(key: PartKey, x0: number, y: number, hw: number, rise: number, zb: number, o: { run?: number; flare?: number; max?: number } = {}) {
    const n = Math.max(2, Math.min(o.max ?? 14, Math.floor(rise / this.mr))), run = Math.max((o.run ?? 0.42) * this.S, this.mf), fl = o.flare ?? 1;
    for (let i = 0; i < n; i++) { const f = hw * (1 + ((fl - 1) * (i + 1)) / n); this.add(key, this.box(x0 - 0.4, x0 + run * (i + 1), y - f, y + f, zb, (-rise * (i + 1)) / (n + 0.6))); }
    return x0 + run * n;
  }

  /** Sólidos já lançados numa cor (leitura). */
  protected laid(k: PartKey) { return this.solids[k] ?? []; }

  finish(box: BuiltMonument['box']): BuiltMonument {
    const parts: MonumentPart[] = [];
    for (const key of PART_KEYS) {
      const list = (this.solids[key] ?? []).filter((m) => !m.isEmpty());
      if (!list.length) continue;
      const u = this.w.Manifold.union(list), c = this.cuts[key];
      if (c?.length) { const s = u.subtract(this.union(c)); u.delete(); if (!s.isEmpty()) parts.push({ key, solid: s }); else s.delete(); } else parts.push({ key, solid: u });
    }
    for (const p of parts) if (p.solid.status() !== 'NoError') throw new Error(`MONUMENT_${p.key}_${p.solid.status()}`);
    return { parts, box, bays: this.bays };
  }
}
const area = (r: Pt[]) => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
