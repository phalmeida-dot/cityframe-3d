import type { CrossSection, Manifold } from 'manifold-3d';
import { towerProfile } from '../landmarks';
import type { Wasm } from '../solids';
import type { Pt } from '../types';
import type { Design, Typology } from './design';
import { EPS, Kit, type BuildOpts, type BuiltMonument, type P3, type PartKey, type WinKind } from './kit';
import { figure, tree as sculptTree, type Tree } from './sculpt';

interface HallOpts { floors?: number; bay?: number; kind?: WinKind; key?: PartKey; ww?: number; wh?: number; cornice?: boolean; pil?: boolean; /** Faces com janelas: f(rente), b (fundos), l, r. */ faces?: string; hood?: boolean | 'gable'; frame?: PartKey | null; door?: boolean }
type DomeKind = 'half' | 'pointed' | 'onion' | 'low' | 'bell';
const DOME: Record<DomeKind, Pt[]> = {
  half: Array.from({ length: 9 }, (_, i): Pt => [Math.cos((i * Math.PI) / 16), Math.sin((i * Math.PI) / 16)]),
  low: Array.from({ length: 7 }, (_, i): Pt => [Math.cos((i * Math.PI) / 12), Math.sin((i * Math.PI) / 12)]),
  pointed: [[0.96, 0], [1.03, 0.16], [1.04, 0.3], [0.97, 0.46], [0.82, 0.62], [0.58, 0.78], [0.3, 0.91], [0.06, 1]],
  onion: [[0.72, 0], [0.95, 0.12], [1.08, 0.27], [1.04, 0.42], [0.82, 0.57], [0.48, 0.7], [0.2, 0.84], [0.05, 1]],
  bell: [[1, 0], [1, 0.08], [0.9, 0.12], [0.86, 0.3], [0.78, 0.5], [0.6, 0.72], [0.34, 0.9], [0.24, 1]],
};

/** Kit com os elementos compartilhados pelas tipologias. Medidas de entrada em metros, salvo indicação. */
class Typ extends Kit {
  readonly zb: number; readonly H: number; readonly L: number; readonly B: number; readonly st: string; readonly n: number;
  private q: BuiltMonument['box'] = { x0: 0, x1: 0, y0: 0, y1: 0 }; private s: number;
  constructor(w: Wasm, o: BuildOpts, g: Design) { super(w, o); this.zb = -o.belowMm; this.H = g.h; this.L = g.l; this.B = g.b; this.st = g.style; this.n = g.n; this.s = g.seed >>> 0 || 1; this.seed = this.s; }
  z(v: number) { return v * this.V; }
  /** Sorteio determinístico: o mesmo destino gera sempre a mesma peça. */
  r(a = 0, b = 1) { this.s = (Math.imul(this.s, 1664525) + 1013904223) >>> 0; return a + ((this.s >>> 8) / 16777216) * (b - a); }
  ext(x0: number, x1: number, y0: number, y1: number) { const q = this.q; this.q = { x0: Math.min(q.x0, x0), x1: Math.max(q.x1, x1), y0: Math.min(q.y0, y0), y1: Math.max(q.y1, y1) }; }
  end() { return this.finish(this.q); }

  /** Embasamento em degraus (planta em mm): vai do piso do monumento até abaixo do terreno. */
  plinth(cs: CrossSection, steps = 2, key: PartKey = 'base') {
    const pod = this.o.podiumMm, n = Math.max(1, Math.min(steps, Math.floor(pod / this.mr))), run = Math.max(this.m(0.7), this.mf * 1.3);
    for (let i = 0; i < n; i++) { const c = i ? this.offset(cs, run * i) : cs, b = c.bounds(); this.add(key, this.prism(c, this.zb, (-pod * i) / n)); this.ext(b.min[0], b.max[0], b.min[1], b.max[1]); }
    if (pod > 1.8 * this.mr) this.add('trim', this.ring(this.offset(cs, this.d * 0.25), Math.max(this.mf * 0.85, this.d), -this.mr * 0.7, this.mr * 0.35));
  }
  /** Árvore orgânica (sculpt.ts), sempre assentada com embutimento e fora de caminhos/fachadas. */
  grove(pts: [number, number, number?, number?][], kind?: Tree, z0 = 0) {
    const sp = kind ?? this.pick('tree', ['broad', 'broad', 'cypress', 'pine'] as const);
    pts.forEach(([x, y, hM = 7.5, rM = 2.6], i) => {
      const h = Math.max(hM * this.V, 5 * this.mr), r = Math.max(rM * this.S, (sp === 'cypress' ? 1.15 : 1.7) * this.mf);
      const [tr, cr] = sculptTree(this.w, sp, (this.seed + i) % 4, x, y, z0, h, r, this.mf);
      this.add('stone', tr); this.add('lawn', cr);
    });
  }
  slab(hx: number, hy: number, margin = 3, steps = 2, key: PartKey = 'base', x = 0) {
    const g = Math.max(this.m(margin), 2.5 * this.mf), cs = this.poly(this.rectPts(hx + g, hy + g, x));
    this.plinth(cs, steps, key);
    if (key === 'lawn' && Math.min(hx, hy) > 10 * this.mf && g > 4.5 * this.mf && this.vary('grove') > 0.25) {
      const sp = this.pick('treeSp', ['broad', 'cypress', 'pine'] as const), ox = hx + g * 0.56, oy = hy + g * 0.56;
      this.grove([[x - ox, -oy, 8, 2.5], [x - ox, oy, 7, 2.2], [x + ox * 0.4, oy, 7.5, 2.3]], sp, 0);
    }
  }
  /** Volume com fileiras de janelas, soco, frisos de andar, cunhais e cornija com dentículos; cantos em mm. */
  hall(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, q: HallOpts = {}) {
    const { key = 'wall', bay = 4.5, kind = 'arch', faces = 'fblr', cornice = true } = q, h = z1 - z0, ch = cornice ? Math.max(this.mr, h * 0.055) : 0;
    const fl = Math.max(1, Math.min(q.floors ?? 1, Math.floor(h / Math.max(3.4 * this.mr, 4.2 * this.mf)))), fh = (h - ch) / fl;
    this.add(key, this.box(x0, x1, y0, y1, z0 - EPS, z1));
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, wX = x1 - x0, wY = y1 - y0, cs = this.poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
    const side: [string, Pt, Pt, number][] = [['f', [x1, cy], [1, 0], wY], ['b', [x0, cy], [-1, 0], wY], ['l', [cx, y1], [0, 1], wX], ['r', [cx, y0], [0, -1], wX]];
    const ww = Math.max(this.mf, Math.min(q.ww ?? bay * 0.42, bay * 0.6) * this.S), wh = fh * (q.wh ?? 0.54);
    const hasHood = q.hood ?? (this.vary('hood') > 0.45 && fh > 6 * this.mr);
    if (h > 5 * this.mr && Math.min(wX, wY) > 4 * this.mf) this.add('stone', this.prism(this.offset(cs, this.d * 0.45), z0 - EPS, z0 + Math.max(this.mr, Math.min(fh * 0.16, this.z(0.9)))));
    if (fh > 3 * this.mr) for (const [f, at, n, len] of side) {
      if (!faces.includes(f)) continue;
      const c = Math.max(1, Math.round(len / this.m(bay)));
      for (let i = 0; i < fl; i++) {
        const z = z0 + fh * i + fh * 0.24;
        if (f === 'f' && q.door && !i) { const dw = Math.max(1.4 * this.mf, Math.min(len * 0.25, this.m(3.2))), k = (c - 1) / 2; this.win(at, n, 0, z0 + 0.02, dw, fh * 0.74, { kind: 'arch', wall: key, frame: q.frame, hood: 'gable' }); for (const s of [-1, 1]) this.row(at, n, s > 0 ? dw : -len * 0.47, s > 0 ? len * 0.47 : -dw, Math.floor(k), z, ww, wh, { kind, wall: key, frame: q.frame }); }
        else this.row(at, n, -len * 0.47, len * 0.47, c, z, ww, wh, { kind, wall: key, hood: i === 1 || (fl === 1 && i === 0) ? hasHood : false, frame: q.frame });
      }
      if (q.pil || (fl >= 2 && len > 10 * this.mf && fh > 4.5 * this.mr && this.vary('pil') > 0.35)) {
        const pw = q.pil ? this.m(0.75) : this.m(0.6);
        for (let i = 0; i <= c; i++) if (q.pil || i === 0 || i === c || (c >= 4 && i % 2 === 0)) this.pilaster(at, n, Math.max(-len / 2 + this.mf * 0.7, Math.min(len / 2 - this.mf * 0.7, -len * 0.47 + (len * 0.94 * i) / c)), z0, z1 - ch, pw);
      }
    }
    const dentil = cornice && ch > 1.4 * this.mr && Math.min(wX, wY) > 7 * this.mf && this.vary('dentil') > 0.32;
    if (cornice) {
      this.cornice(cs, z1 + EPS, ch, Math.max(this.m(0.55), this.d * 1.1), 'trim', 0, 0, dentil);
      if (fl > 1) for (let i = 1; i < fl; i++) this.cornice(cs, z0 + fh * i, Math.max(this.mr, fh * 0.06), this.d * 0.8);
    }
  }
  dome(key: PartKey, x: number, y: number, z0: number, r: number, h: number, kind: DomeKind = 'half', n?: number) {
    const prof = DOME[kind].map(([a, b], i, l): Pt => [Math.max(a * r, i === l.length - 1 ? this.mf * 0.55 : this.mf * 0.6), z0 - EPS + b * (h + EPS)]);
    this.add(key, this.lathe(x, y, prof, n));
    if (r > 3.2 * this.mf && h > 4 * this.mr) {
      this.add('trim', this.cyl(x, y, z0 - EPS, z0 + Math.max(this.mr * 1.1, h * 0.07), r * 1.035, r * 1.0, n));
      const ng = kind === 'onion' ? this.pick('ngO', [8, 10, 12] as const) : this.pick('ng', [8, 12, 16] as const);
      const gk: PartKey = key === 'gold' ? 'gold' : this.pick('gk', ['trim', 'domeAccent'] as const);
      this.gores(gk, x, y, prof, ng, Math.max(this.mr * 0.65, r * 0.045), Math.max(this.mf * 0.9, r * 0.07));
    }
    this.top(x, y, z0 + h, Math.max(r * 0.3, 3.2 * this.mr));
  }
  /** Remate fino, com base em colar e espessura sempre acima do mínimo imprimível. */
  top(x: number, y: number, z0: number, h: number, key: PartKey = 'gold') {
    const r = Math.max(this.mf * 0.62, 0.25);
    this.add(key, this.cyl(x, y, z0 - Math.max(EPS, this.mr), z0 + h, r, r * 0.92), this.ball(x, y, z0 + h * 0.42, r * 1.65));
    if (h > 4 * this.mr) this.add(key, this.cyl(x, y, z0 - EPS, z0 + Math.max(this.mr, h * 0.12), r * 1.65, r * 1.1), this.ball(x, y, z0 + h * 0.85, r * 1.25));
  }
  cone(key: PartKey, x: number, y: number, z0: number, r: number, h: number, n?: number) {
    this.add(key, this.cyl(x, y, z0 - EPS, z0 + h, r, Math.max(this.mf * 0.58, 0.23), n));
    if (r > 2.5 * this.mf && h > 3 * this.mr) this.add('trim', this.cyl(x, y, z0 - EPS, z0 + Math.max(this.mr, h * 0.06), r * 1.03, r * 0.98, n));
  }
  /** Coruchéu de base quadrada com lado 2r (mm), nervuras de canto e colarinho na base. */
  spire(key: PartKey, x: number, y: number, z0: number, r: number, h: number) {
    const t = Math.max(this.mf * 0.55, 0.22);
    this.add(key, this.hull([...this.rectPts(r, r, x, y).flatMap((p): P3[] => [[p[0], p[1], z0 - EPS], [p[0], p[1], z0 + 0.03]]), ...this.rectPts(t, t, x, y).map((p): P3 => [p[0], p[1], z0 + h])]));
    if (r > 2.2 * this.mf && h > 5 * this.mr) {
      this.add('trim', this.box(x - r * 1.04, x + r * 1.04, y - r * 1.04, y + r * 1.04, z0 - EPS, z0 + Math.max(this.mr, h * 0.04)));
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) this.add('trim', this.bar([x + sx * r * 0.96, y + sy * r * 0.96, z0], [x + sx * t * 0.8, y + sy * t * 0.8, z0 + h * 0.94], this.mf * 1.15, this.mf * 1.15));
    }
  }
  /** Telhado asiático: aba larga e rasa, corpo íngreme e quinas arrebitadas. Quando `flat`, fecha até `z0 + h` (sem vão). */
  flare(key: PartKey, x: number, y: number, z0: number, hx: number, hy: number, h: number, flat = false) {
    const e = Math.max(this.mr, h * 0.14), lo: P3[] = this.rectPts(hx, hy, x, y).flatMap((p): P3[] => [[p[0], p[1], z0 - EPS], [p[0], p[1], z0 + e]]), a = 0.62, zm = z0 + e + (h - e) * 0.36;
    this.add(key, this.hull([...lo, ...this.rectPts(hx * a, hy * a, x, y).map((p): P3 => [p[0], p[1], zm])]));
    if (flat) {
      this.add(key, this.hull([...this.rectPts(hx * a, hy * a, x, y).map((p): P3 => [p[0], p[1], zm - EPS]), ...this.rectPts(hx * 0.56, hy * 0.56, x, y).map((p): P3 => [p[0], p[1], z0 + h + EPS])]));
    } else {
      const L = Math.max(hx, hy) - Math.min(hx, hy), k = Math.max(L * 0.95, Math.min(hx, hy) * 0.18), v = hx >= hy;
      this.add(key, this.hull([...this.rectPts(hx * a, hy * a, x, y).flatMap((p): P3[] => [[p[0], p[1], zm - e * 0.5], [p[0], p[1], zm]]), ...[-k, k].flatMap((s): P3[] => [-1, 1].map((q) => (v ? [x + s, y + q * this.mf * 0.6, z0 + h] : [x + q * this.mf * 0.6, y + s, z0 + h])))]));
      this.add('trim', v ? this.box(x - k, x + k, y - this.mf * 0.65, y + this.mf * 0.65, z0 + h - EPS, z0 + h + this.mr * 1.1) : this.box(x - this.mf * 0.65, x + this.mf * 0.65, y - k, y + k, z0 + h - EPS, z0 + h + this.mr * 1.1));
      for (const s of [-1, 1]) this.add('gold', v ? this.box(x + s * k - this.mf * 0.6, x + s * k + this.mf * 0.6, y - this.mf * 0.6, y + this.mf * 0.6, z0 + h - EPS, z0 + h + this.mr * 2.1) : this.box(x - this.mf * 0.6, x + this.mf * 0.6, y + s * k - this.mf * 0.6, y + s * k + this.mf * 0.6, z0 + h - EPS, z0 + h + this.mr * 2.1));
    }
    const wd = Math.max(this.mf * 1.2, hx * 0.055);
    for (const s of [-1, 1]) for (const t of [-1, 1]) this.add(key, this.bar([x + s * hx * a * 0.95, y + t * hy * a * 0.95, zm - e * 0.2], [x + s * hx * 1.01, y + t * hy * 1.01, z0 + e + h * 0.06], wd, Math.max(this.mr, e)));
    if (Math.min(hx, hy) > 5 * this.mf) for (const s of [-1, 1]) {
      const m = this.comb(this.poly(this.rectPts(hx * 0.88, hy * 0.88, x, y)), Math.max(this.d, hx * 0.06), this.mf * 1.1, this.mf * 1.4);
      if (m && s > 0) this.add('accent', this.prism(m, z0 - EPS, z0 + Math.max(this.mr * 0.8, e * 0.55)));
    }
  }
  /** Ameias ao longo de um segmento (mm), com capeamento quando a altura comporta. */
  merlons(a: Pt, b: Pt, z0: number, th: number, key: PartKey = 'wall') {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), w = Math.max(this.m(1.2), 1.5 * this.mf), n = Math.max(2, Math.min(60, Math.floor(L / (2 * w)))), h = Math.max(this.z(1.4), 1.6 * this.mr);
    for (let i = 0; i < n; i++) {
      const f = (i + 0.25) / n, g = (i + 0.75) / n, p = (t: number, zz: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, zz];
      this.add(key, this.bar(p(f, z0 + h / 2 - EPS / 2), p(g, z0 + h / 2 - EPS / 2), th, h + EPS));
      if (h > 2.2 * this.mr) this.add('trim', this.bar(p(f, z0 + h + this.mr * 0.25), p(g, z0 + h + this.mr * 0.25), th + this.d * 0.6, this.mr * 0.7));
    }
  }
  merlonBox(hx: number, hy: number, z0: number, x = 0, y = 0, key: PartKey = 'wall') { const t = Math.max(this.m(0.7), 1.1 * this.mf), p = this.rectPts(hx - t / 2, hy - t / 2, x, y); p.forEach((a, i) => this.merlons(a, p[(i + 1) % 4], z0, t, key)); }
  merlonRing(x: number, y: number, r: number, z0: number, key: PartKey = 'wall') { const w = Math.max(this.m(1.1), 1.5 * this.mf), n = Math.max(4, Math.min(16, Math.floor((Math.PI * r) / w))), h = Math.max(this.z(1.4), 1.6 * this.mr), t = Math.max(this.m(0.7), 1.1 * this.mf), c = r - t / 2; for (let i = 0; i < n; i++) { const a = (2 * Math.PI * i) / n, d = w / 2 / c; this.add(key, this.bar([x + c * Math.cos(a - d), y + c * Math.sin(a - d), z0 + h / 2 - EPS / 2], [x + c * Math.cos(a + d), y + c * Math.sin(a + d), z0 + h / 2 - EPS / 2], t, h + EPS)); } }
  /** Janelas em volta de uma planta circular ou elíptica. */
  around(rx: number, ry: number, n: number, z: number, wd: number, h: number, kind: WinKind = 'arch', x = 0, y = 0, key: PartKey = 'wall', frame: PartKey | null = 'trim') {
    const per = Math.PI * (rx + ry), c = Math.min(n, Math.floor(per / (Math.max(wd, this.mf) + 3 * this.mf)));
    for (let i = 0; i < c; i++) { const a = (2 * Math.PI * (i + 0.5)) / c, nx = Math.cos(a) / rx, ny = Math.sin(a) / ry, l = Math.hypot(nx, ny); this.win([x + rx * Math.cos(a), y + ry * Math.sin(a)], [nx / l, ny / l], 0, z, wd, h, { kind, wall: key, frame }); }
  }
  tunnel(t: number, z0: number, wd: number, h: number, axis: 'x' | 'y', keys: PartKey[], pointed = 0, at = 0, len = 1e3) { const c = this.onWall(this.arch(t, z0, wd, h, pointed), axis === 'x' ? [at, 0] : [0, at], axis === 'x' ? [1, 0] : [0, 1], -len, len); for (const k of keys) this.cut(k, c); }
  gable(key: PartKey, x0: number, x1: number, hy: number, z0: number, h: number, y = 0, over = 0.4) { const e = this.m(over); this.roof(key, (x0 + x1) / 2, y, (x1 - x0) / 2 + e, hy + e, z0, h, 0, 'x'); }
  person(x: number, y: number, z0: number, h: number, pose: string, key: PartKey) {
    const u = h, r = (v: number) => Math.max(v * u, this.mf * 0.58), g = (a: P3, b: P3, p: number, q = p) => this.add(key, this.union([this.hull([...this.disk(x + a[0] * u, y + a[1] * u, z0 + a[2] * u, r(p)), ...this.disk(x + b[0] * u, y + b[1] * u, z0 + b[2] * u, r(q))])]));
    const body = figure(this.w, pose, u, this.mf, x, y, z0 - EPS);
    this.add(key, body);
    if (pose === 'torch') {
      this.add('gold', this.cyl(x + 0.032 * u, y - 0.18 * u, z0 + 1.07 * u, z0 + 1.17 * u, r(0.034), r(0.058)), this.ball(x + 0.032 * u, y - 0.18 * u, z0 + 1.22 * u, r(0.048), 1.55));
      for (let i = 0; i < 7; i++) { const a = (Math.PI * (i + 0.5)) / 7 - Math.PI / 2; this.add('gold', this.hull([...this.disk(x + 0.014 * u, y + 0.052 * u * Math.sin(a), z0 + (0.95 + 0.02 * Math.cos(a)) * u, r(0.014)), ...this.disk(x + 0.03 * u, y + 0.135 * u * Math.sin(a), z0 + (0.95 + 0.12 * Math.cos(a)) * u, Math.max(0.009 * u, this.mf * 0.5))])); }
    } else if (pose === 'sword') {
      g([0.08, -0.2, 1.05], [0.1, -0.25, 1.5], 0.022, 0.013);
    }
  }
  private disk(x: number, y: number, z: number, r: number): P3[] { const p: P3[] = []; for (const [a, b, c] of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.7, 0.7, 0], [0.7, -0.7, 0], [0.7, 0, 0.7], [0.7, 0, -0.7], [0, 0.7, 0.7], [0, 0.7, -0.7]]) p.push([x + a * r, y + b * r, z + c * r], [x - a * r, y - b * r, z - c * r]); return p; }
}
type Gen = (k: Typ) => void;

// ---------- Pontes (eixo em x, z = 0 na água) ----------
const strip = (k: Typ, key: PartKey, x0: number, x1: number, y0: number, y1: number, f: (x: number) => number, a: number, b: number, n = 1) => { for (let i = 0; i < n; i++) { const p = x0 + ((x1 - x0) * i) / n, q = x0 + ((x1 - x0) * (i + 1)) / n; k.add(key, k.hull([p, q].flatMap((x) => [y0, y1].flatMap((y) => [a, b].map((e): P3 => [k.m(x), y, f(x) + e]))))); } };
function deck(k: Typ, L: number, HW: number, f: (x: number) => number, th: number, n = 1, wall: PartKey = 'deck') {
  const rw = Math.max(k.m(0.5), k.mf), rail = Math.max(k.z(1.4), 2 * k.mr);
  strip(k, wall, -L, L, -HW, HW, f, -th, 0, n); strip(k, 'road', -L, L, -HW + 1.6 * rw, HW - 1.6 * rw, f, -k.mr * 0.6, k.mr * 0.4, n);
  if (HW > 5 * k.mf) strip(k, 'trim', -L, L, -k.mf / 2, k.mf / 2, f, -k.mr * 0.3, k.mr, n);
  for (const s of [-1, 1]) strip(k, 'accent', -L, L, s > 0 ? HW - rw : -HW, s > 0 ? HW : -HW + rw, f, -EPS, rail, n);
  return rail;
}
const foot = (k: Typ, x: number, hx: number, hy: number, top = 5) => { k.add('stone', k.box(x - hx, x + hx, -hy, hy, k.zb, Math.max(k.z(top), 2 * k.mr))); k.ext(x - hx, x + hx, -hy, hy); };
const banks = (k: Typ, L: number, HW: number, zd: number) => { for (const s of [-1, 1]) { const w = Math.max(k.m(16), 3 * k.mf), a = k.m(L) - w, b = HW * 1.7; k.add('stone', k.hull(([[a - w * 0.3, b, k.zb], [a, HW * 1.05, zd], [k.m(L), b, k.zb], [k.m(L), HW * 1.05, zd]] as P3[]).flatMap(([x, y, z]): P3[] => [[x * s, y, z], [x * s, -y, z]]))); k.ext(-k.m(L), k.m(L), -b, b); } };
const cable: Gen = (k) => {
  const L = k.L / 2, HW = Math.max(k.m(k.B / 2), 3.6 * k.mf), zd = k.z(k.H * 0.3), th = Math.max(k.z(3), 2 * k.mr), f = () => zd, one = k.n === 1, xs = one ? [0] : [-L * 0.54, L * 0.54], lw = Math.max(k.m(4.5), 1.7 * k.mf), T = k.z(k.H), cw = Math.max(k.m(0.5), 1.1 * k.mf), mono = k.st === 'mono', harp = k.r() > 0.6;
  deck(k, L, HW, f, th); banks(k, L, HW, zd - th * 0.5);
  for (const px of xs) {
    const x = k.m(px), leg = (y0: number, z0: number, y1: number, z1: number, a = lw, b = lw * 0.8) => k.add('wall', k.hull([...k.rectPts(a * 0.6, a / 2, x, y0).map((p): P3 => [p[0], p[1], z0]), ...k.rectPts(b * 0.6, b / 2, x, y1).map((p): P3 => [p[0], p[1], z1])]));
    foot(k, x, lw * 1.5, HW + lw * 1.7);
    const Y = HW + lw * 0.55;
    if (mono) { leg(0, k.zb, 0, T, lw * 1.4, lw * 0.9); }
    else if (k.st === 'H') { for (const s of [-1, 1]) leg(s * Y, k.zb, s * Y, T); for (const zz of [zd - th - lw * 0.3, T * 0.72, T - lw]) k.add('wall', k.box(x - lw * 0.45, x + lw * 0.45, -Y, Y, zz - lw * 0.45, zz + lw * 0.45)); }
    else { const zy = k.st === 'Y' ? T * 0.68 : T * 0.94; for (const s of [-1, 1]) { leg(s * Y, k.zb, s * Y, zd); leg(s * Y, zd - EPS, s * lw * 0.3, zy); } k.add('wall', k.box(x - lw * 0.45, x + lw * 0.45, -Y, Y, zd - th - lw * 0.6, zd - th * 0.6)); leg(0, zy - lw, 0, T, lw * 1.35, lw); }
    const reach = one ? L * 0.92 : L * 0.45, n = Math.max(4, Math.min(16, Math.floor(k.m(reach) / (3.4 * k.mf))));
    for (const sx of [-1, 1]) for (const sy of mono ? [0] : [-1, 1]) for (let i = 0; i < n; i++) {
      const t = (i + 1) / n, zt = harp ? zd + (T - zd) * (0.3 + 0.66 * t) : zd + (T - zd) * (0.66 + 0.3 * t), ax = x + sx * k.m(reach) * t;
      k.add('cable', k.bar([ax, sy * (HW - k.mf * 0.5), zd - th * 0.3], [x, k.st === 'H' ? sy * Y : sy * lw * 0.25, zt], cw, cw));
      k.add('accent', k.box(ax - cw * 0.7, ax + cw * 0.7, sy * (HW - k.mf * 0.5) - cw * 0.6, sy * (HW - k.mf * 0.5) + cw * 0.6, zd - th * 0.6, zd + k.mr * 1.4));
    }
    if (!mono) k.add('accent', k.cyl(x, 0, T - EPS, T + Math.max(k.z(2.8), 2 * k.mr), Math.max(k.mf * 0.62, 0.25)));
    if (k.st === 'H' && T - zd > 10 * k.mr) for (const [za, zb] of [[zd + (T - zd) * 0.12, T * 0.72], [T * 0.72, T - lw]]) {
      k.add('wall', k.bar([x, -Y, za], [x, Y, zb], lw * 0.38, lw * 0.38), k.bar([x, Y, za], [x, -Y, zb], lw * 0.38, lw * 0.38));
    }
  }
  for (const s of [-1, 1]) for (let x = one ? L * 0.95 : L; x > (one ? L * 0.9 : L * 0.82); x -= 40) { k.add('wall', k.box(s * k.m(x) - lw * 0.5, s * k.m(x) + lw * 0.5, -HW * 0.6, HW * 0.6, k.zb, zd)); }
  k.ext(-k.m(L) - lw, k.m(L) + lw, -HW - lw * 1.3, HW + lw * 1.3);
};
const suspension: Gen = (k) => {
  const L = k.L / 2, sp = L * 0.6, HW = Math.max(k.m(k.B / 2), 3.6 * k.mf), T = k.z(k.H), zd = T * 0.34, th = Math.max(k.z(3), 2 * k.mr), lw = Math.max(k.m(k.H * 0.035), 1.6 * k.mf), Y = HW + lw * 0.4, cw = Math.max(k.m(0.9), 1.3 * k.mf), low = zd + Math.max(k.z(3), 4 * k.mr), stone = k.st === 'stone';
  deck(k, L, HW, () => zd, th); banks(k, L, HW, zd - th * 0.5);
  for (const s of [-1, 1]) {
    const x = k.m(sp) * s; foot(k, x, lw * 1.8, Y + lw * 1.5);
    if (stone) { k.add('wall', k.box(x - lw * 1.1, x + lw * 1.1, -Y - lw * 0.7, Y + lw * 0.7, k.zb, T)); const a = (HW * 2) / 2; for (const q of [-1, 1]) k.tunnel(q * a * 0.5, zd, a * 0.72, (T - zd) * 0.72, 'x', ['wall'], 0.5, x, lw * 3); k.cornice(k.poly(k.rectPts(lw * 1.1, Y + lw * 0.7, x)), T + EPS, k.z(3.2), k.m(1.1), 'trim', 0, 0, true); for (const y of [-Y, Y]) k.add('trim', k.box(x - lw * 1.25, x + lw * 1.25, y - lw * 0.55, y + lw * 0.55, T - EPS, T + Math.max(k.z(2), 1.6 * k.mr))); }
    else { for (const y of [-Y, Y]) { k.add('wall', k.hull([...k.rectPts(lw, lw * 0.6, x, y).map((p): P3 => [p[0], p[1], k.zb]), ...k.rectPts(lw * 0.65, lw * 0.5, x, y).map((p): P3 => [p[0], p[1], T])])); k.add('accent', k.box(x - lw * 0.75, x + lw * 0.75, y - lw * 0.55, y + lw * 0.55, T - EPS, T + Math.max(k.z(1.8), 1.5 * k.mr))); } const fs = [0.28, 0.5, 0.66, 0.82, 0.97]; for (let j = 0; j < fs.length; j++) { const f = fs[j]; k.add('wall', k.box(x - lw * 0.4, x + lw * 0.4, -Y, Y, T * f - lw * 0.5, T * f + lw * 0.5)); if (j > 0) k.add('wall', k.bar([x, -Y, T * fs[j - 1]], [x, Y, T * f], lw * 0.36, lw * 0.36), k.bar([x, Y, T * fs[j - 1]], [x, -Y, T * f], lw * 0.36, lw * 0.36)); } }
    for (const y of [-Y, Y]) { k.add('cable', k.bar([x, y, T - cw * 0.3], [k.m(L * 0.985) * s, y, zd], cw, cw)); k.add('stone', k.box(k.m(L * 0.985) * s - lw * 1.2, k.m(L * 0.985) * s + lw * 0.6, y - lw * 0.7, y + lw * 0.7, zd - th * 2, zd + lw * 0.7)); k.ext(-k.m(L) - lw, k.m(L) + lw, -Y - lw, Y + lw); }
  }
  const c = (x: number) => low + (T - low - cw * 0.3) * (x / sp) ** 2, n = 24;
  for (const y of [-Y, Y]) {
    for (let i = 0; i < n; i++) { const a = -sp + (2 * sp * i) / n, b = -sp + (2 * sp * (i + 1)) / n; k.add('cable', k.bar([k.m(a), y, c(a)], [k.m(b), y, c(b)], cw, cw)); }
    const g = Math.max(12, (3.6 * k.mf) / k.S); for (let x = 0; x < sp - g * 0.4; x += g) for (const s of x ? [-1, 1] : [1]) k.add('cable', k.box(s * k.m(x) - k.mf * 0.55, s * k.m(x) + k.mf * 0.55, y - k.mf * 0.55, y + k.mf * 0.55, zd - th * 0.8, c(x)));
    k.add('deck', k.box(-k.m(L), k.m(L), Math.min(y, Math.sign(y) * HW) - (y < 0 ? 0 : k.mf), Math.max(y, Math.sign(y) * HW) + (y < 0 ? k.mf : 0), zd - th, zd));
  }
};
const archBridge: Gen = (k) => {
  const L = k.L / 2, HW = Math.max(k.m(k.B / 2), 3 * k.mf);
  if (k.st === 'steel') {
    const T = k.z(k.H), zd = T * 0.4, th = Math.max(k.z(2.5), 2 * k.mr), R = L * 0.8, aw = Math.max(k.m(2.2), 1.7 * k.mf), Y = HW + aw * 0.4, c = (x: number) => T * (0.12 + 0.88 * (1 - (x / R) ** 2)), n = 22;
    deck(k, L, HW + aw * 0.2, () => zd, th); banks(k, L, HW, zd - th * 0.5);
    for (const y of [-Y, Y]) { for (let i = 0; i < n; i++) { const a = -R + (2 * R * i) / n, b = -R + (2 * R * (i + 1)) / n; k.add('metal', k.bar([k.m(a), y, c(a)], [k.m(b), y, c(b)], aw, Math.max(aw, k.z(k.H * 0.05)))); } const g = Math.max(9, (3.8 * k.mf) / k.S); for (let x = 0; x < R * 0.96; x += g) for (const s of x ? [-1, 1] : [1]) { k.add('metal', k.box(s * k.m(x) - k.mf * 0.6, s * k.m(x) + k.mf * 0.6, y - k.mf * 0.6, y + k.mf * 0.6, Math.min(zd - th * 0.6, c(x)), Math.max(zd - th * 0.5, c(x)))); const x2 = x + g; if (x2 < R * 0.92 && Math.abs(c(x) - zd) > 5 * k.mr) k.add('metal', k.bar([s * k.m(x), y, zd - th * 0.5], [s * k.m(x2), y, c(x2)], k.mf * 1.15, k.mf * 1.15)); } }
    for (let x = 0; c(x) > zd + 6 * k.mr; x += Math.max(18, (6 * k.mf) / k.S)) for (const s of x ? [-1, 1] : [1]) k.add('metal', k.box(s * k.m(x) - k.mf * 0.7, s * k.m(x) + k.mf * 0.7, -Y, Y, c(x) - aw * 0.4, c(x) + aw * 0.4));
    for (const s of [-1, 1]) { const x = k.m(R) * s, p = Math.max(k.m(7), 3 * k.mf); foot(k, x, p * 1.3, Y + p); for (const y of [-Y, Y]) if (k.r() > 0.3 || s > 0) { k.add('stone', k.box(x - p * 0.7, x + p * 0.7, y - p * 0.55, y + p * 0.55, 0, zd + k.z(k.H * 0.12))); k.cornice(k.poly(k.rectPts(p * 0.7, p * 0.55, x, y)), zd + k.z(k.H * 0.12), k.z(1), k.m(0.4), 'stone'); } }
    return;
  }
  // Ponte de alvenaria: n arcos com o do meio um pouco maior, talhamares e parapeito.
  const T = k.z(k.H), n = k.n, hump = k.st === 'hump' ? 0.32 : 0.08, f = (x: number) => T * (1 - hump * (x / L) ** 2), w = Array.from({ length: n }, (_, i) => 1 + 0.35 * (1 - Math.abs(i - (n - 1) / 2) / Math.max(1, (n - 1) / 2 + 0.5))), usable = 2 * L * 0.86, u = usable / w.reduce((a, b) => a + b, 0);
  const segs = 10; strip(k, 'wall', -L, L, -HW, HW, (x) => f(x) , -T * 0.12, 0, segs); for (let i = 0; i < segs; i++) { const a = -L + (2 * L * i) / segs, b = -L + (2 * L * (i + 1)) / segs; k.add('wall', k.hull([a, b].flatMap((x) => [-HW, HW].flatMap((y): P3[] => [[k.m(x), y, k.zb], [k.m(x), y, f(x)]])))); }
  let x = -usable / 2;
  for (let i = 0; i < n; i++) { const s = u * w[i], c = x + s / 2, wd = Math.max(k.mf * 2, k.m(s) - Math.max(k.m(s * 0.16), 2 * k.mf)), h = Math.min(f(c) - Math.max(2.4 * k.mr, T * 0.12), wd * 0.5 + T * 0.35); k.tunnel(-k.m(c), k.zb - 1, wd, h - k.zb + 1, 'y', ['wall']); const ring = k.A.keep(k.offset(k.arch(-k.m(c), k.zb, wd, h - k.zb), Math.max(k.mf, k.m(0.7))).subtract(k.arch(-k.m(c), k.zb - 1, wd, h - k.zb + 1))); for (const q of [1, -1] as const) k.add('trim', k.and(k.onWall(q > 0 ? ring : k.A.keep(ring.mirror([1, 0])), [0, q * HW], [0, q], -EPS, k.d), k.box(-1e3, 1e3, -1e3, 1e3, k.zb, 1e3))); x += s; if (i < n - 1) for (const q of [-1, 1]) { const p = Math.max(k.m(Math.min(s * 0.1, k.B * 0.3)), 1.3 * k.mf), z1 = f(x) * 0.52; k.ext(0, 0, -HW - p * 1.7, HW + p * 1.7); k.add('stone', k.hull(([[-p, 0], [p, 0], [0, p * 1.6]] as Pt[]).flatMap(([a, b]): P3[] => [[k.m(x) + a, q * (HW - EPS + b), k.zb], [k.m(x) + a, q * (HW - EPS + b), z1]]))); k.add('trim', k.hull(([[-p * 1.05, 0], [p * 1.05, 0], [0, p * 1.65]] as Pt[]).map(([a, b]): P3 => [k.m(x) + a, q * (HW - EPS + b), z1 - EPS]).concat([[k.m(x), q * (HW + p * 0.55), z1 + p * 0.9]]))); } }
  const rw = Math.max(k.m(0.5), k.mf), rail = Math.max(k.z(1.1), 2 * k.mr);
  strip(k, 'road', -L, L, -HW + rw, HW - rw, f, -k.mr * 0.6, k.mr * 0.4, segs); for (const s of [-1, 1]) strip(k, 'trim', -L, L, s > 0 ? HW - rw : -HW - k.d * 0.6, s > 0 ? HW + k.d * 0.6 : -HW + rw, f, -k.mr * 0.7, rail, segs);
  k.ext(-k.m(L), k.m(L), -HW * 1.3 - k.mf * 2, HW * 1.3 + k.mf * 2);
};

// ---------- Torres ----------
const lighthouse: Gen = (k) => {
  const r0 = Math.max(k.m(k.L / 2), 2.6 * k.mf), r1 = Math.max(r0 * k.r(0.58, 0.74), 2 * k.mf), T = k.z(k.H), zg = T * 0.8, sq = k.st === 'square', n = sq ? 4 : k.st === 'oct' ? 8 : undefined, at = (z: number) => r0 + ((r1 - r0) * z) / zg, turn = sq ? Math.SQRT2 : 1;
  const seg = (z0: number, z1: number, g = 0) => { const c = k.cyl(0, 0, z0, z1, (at(z0) + g) * turn, (at(z1) + g) * turn, n); return sq ? k.turn(c, 45) : c; };
  k.slab(r0 * 1.7, r0 * 1.7, 2, 3); k.add('wall', seg(-EPS, zg)); k.add('stone', k.cyl(0, 0, -EPS, T * 0.05, r0 * 1.3));
  const bands = k.n; for (let i = 0; i < bands; i++) { const h = zg / (2 * bands + 1); k.add('accent', seg(h * (2 * i + 1), h * (2 * i + 2), 0.04)); }
  for (let i = 0; i < 3; i++) { const z = zg * (0.18 + 0.26 * i); k.win([at(z), 0], [1, 0], 0, z, Math.max(k.m(0.9), k.mf), Math.max(k.z(1.8), 2 * k.mr)); }
  k.add('trim', k.lathe(0, 0, [[r1 * 0.95, zg - T * 0.03], [r1 * 1.5, zg], [r1 * 1.5, zg + Math.max(k.mr, T * 0.012)]]));
  { const gc = k.comb(k.poly(k.ngon(r1 * 1.15, r1 * 1.15, n ?? 12)), Math.max(k.d, r1 * 0.25), k.mf * 1.0, k.mf * 1.15); if (gc) k.add('trim', k.prism(gc, zg - T * 0.038, zg - T * 0.008)); }
  k.add('metal', k.ring(k.poly(k.ngon(r1 * 1.45, r1 * 1.45, 24)), k.mf * 1.1, zg, zg + Math.max(T * 0.045, 2.5 * k.mr)));
  k.add('trim', k.cyl(0, 0, zg, zg + T * 0.03, r1 * 0.95)); k.add('glass', k.cyl(0, 0, zg, zg + T * 0.11, r1 * 0.78)); for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; k.add('metal', k.cyl(r1 * 0.78 * Math.cos(a), r1 * 0.78 * Math.sin(a), zg, zg + T * 0.11 + EPS, Math.max(k.mf * 0.58, 0.23), undefined, 8)); }
  k.dome('roof', 0, 0, zg + T * 0.11, r1 * 0.98, T * 0.065, 'low');
  if (k.r() > 0.35) { const w = r0 * 1.5, x = -r0 * 2.6; k.plinth(k.poly(k.rectPts(w * 0.75, w * 1.15, x)), 1); k.hall(x - w * 0.6, x + w * 0.6, -w, w, 0, T * 0.13, { kind: 'rect', bay: 3, wh: 0.45 }); k.roof('roof', x, 0, w * 0.75, w * 1.1, T * 0.13, T * 0.09, 0.6); k.add('stone', k.box(x - w * 0.35, x - w * 0.15, w * 0.55, w * 0.8, T * 0.14, T * 0.26)); }
};
const windmill: Gen = (k) => {
  const T = k.z(k.H), r0 = Math.max(k.m(k.L / 2), 3 * k.mf), r1 = r0 * 0.66, zc = T * 0.84, stone = k.st === 'stone', n = stone ? 32 : 8;
  k.slab(r0 * 1.2, r0 * 1.2, 2, 2); k.add('wall', k.cyl(0, 0, -EPS, zc, r0, stone ? r0 * 0.9 : r1, n)); const rt = stone ? r0 * 0.9 : r1;
  if (!stone) { const zg = T * 0.3, rg = r0 * 1.35; k.add('metal', k.cyl(0, 0, zg - T * 0.03, zg, r0 * 0.95, rg, 8), k.ring(k.poly(k.ngon(rg, rg, 8, 0, 0, 0)), k.mf * 1.1, zg - EPS, zg + Math.max(T * 0.04, 2 * k.mr))); }
  for (const a of [0.4, -0.4, 2.6, 3.7]) for (const f of [0.12, 0.5]) { const r = r0 + (rt - r0) * f; k.win([r * 0.93 * Math.cos(a), r * 0.93 * Math.sin(a)], [Math.cos(a), Math.sin(a)], 0, zc * f, Math.max(k.m(0.9), k.mf), Math.max(k.z(1.5), 2 * k.mr), { kind: 'rect' }); }
  k.win([r0 * 0.96, 0], [1, 0], 0, 0.02, Math.max(k.m(1.3), 1.3 * k.mf), T * 0.13); if (stone) k.cone('roof', 0, 0, zc, rt * 1.12, T * 0.16); else k.add('roof', k.ball(0, 0, zc, rt * 1.08, 0.9));
  const X = rt * 1.35 + k.mf, R = Math.min(k.z(k.H * 0.62), zc * 0.86), zh = zc + rt * 0.25, a0 = k.r(0.2, 1.2), th = 1.3 * k.mf; k.add('metal', k.bar([0, 0, zh], [X + th * 0.9, 0, zh], Math.max(k.m(0.6), 1.8 * k.mf)));
  for (let i = 0; i < 4; i++) { const a = a0 + (i * Math.PI) / 2, u: Pt = [Math.cos(a), Math.sin(a)], v: Pt = [-u[1], u[0]], quad = (s0: number, s1: number, t0: number, t1: number, d0: number, d1: number) => k.hull([[s0, t0], [s1, t0], [s1, t1], [s0, t1]].flatMap(([s, t]) => [d0, d1].map((d): P3 => [X + d, u[0] * s + v[0] * t, zh + u[1] * s + v[1] * t]))); const sw = Math.max(k.m(2), 2.6 * k.mf); k.add('metal', quad(0, R, -k.mf * 0.6, k.mf * 0.6, -th * 0.5, th * 0.8)); k.add('trim', quad(R * 0.18, R, 0, sw, -th * 0.45, th * 0.45)); const nb = Math.min(9, Math.floor((R * 0.8) / (2.6 * k.mf))); for (let j = 0; j <= nb; j++) { const s = R * 0.18 + ((R * 0.82 - k.mf) * j) / nb; k.add('metal', quad(s, s + k.mf, 0, sw, -th * 0.4, th * 0.8)); } }
  k.ext(-r0, X + 2 * th, -R * 1.02, R * 1.02);
};
const clockFace = (k: Typ, at: Pt, n: Pt, z: number, r: number) => { r = Math.max(r, 2 * k.mf); k.add('gold', k.onWall(k.A.keep(k.disc(0, z, r + Math.max(k.mf, r * 0.14)).subtract(k.disc(0, z, r))), at, n, -EPS, k.d * 1.4)); k.add('trim', k.onWall(k.disc(0, z, r + 0.05), at, n, -EPS, k.d * 0.7)); const w = Math.max(k.mf * 0.5, r * 0.06); k.add('glass', k.onWall(k.poly([[-w, z - w], [w, z - w], [w, z + r * 0.78], [-w, z + r * 0.78]]), at, n, 0, k.d * 1.2), k.onWall(k.poly([[-w, z - w], [r * 0.55, z - w], [r * 0.55, z + w], [-w, z + w]]), at, n, 0, k.d * 1.2)); };
const DIRS: Pt[] = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const clockTower: Gen = (k) => {
  const T = k.z(k.H), r = Math.max(k.m(k.L / 2), 3 * k.mf), zc = T * 0.6, zb = T * 0.76, g = r * 1.08;
  k.slab(r * 1.3, r * 1.3, 2, 3); k.add('stone', k.box(-r * 1.15, r * 1.15, -r * 1.15, r * 1.15, -EPS, T * 0.07)); k.hall(-r, r, -r, r, 0, zc, { floors: 4, bay: Math.max(3, (2 * r) / k.S / 2.2), wh: 0.5 }); for (const s of [-1, 1]) for (const t of [-1, 1]) k.add('trim', k.box(s * r - k.d * 1.6, s * r + k.d * 1.6, t * r - k.d * 1.6, t * r + k.d * 1.6, 0, zc));
  k.add('wall', k.box(-g, g, -g, g, zc - EPS, zb)); k.cornice(k.poly(k.rectPts(g, g)), zb + EPS, k.z(0.8), k.m(0.6)); for (const n of DIRS) clockFace(k, [n[0] * g, n[1] * g], n, (zc + zb) / 2, Math.min(g, (zb - zc) / 2) * 0.72);
  if (k.st === 'spire') { k.spire('roof', 0, 0, zb, g * 1.02, T * 0.24); for (const s of [-1, 1]) for (const t of [-1, 1]) k.spire('trim', s * g * 0.88, t * g * 0.88, zb, Math.max(g * 0.14, k.mf), T * 0.08); k.top(0, 0, T, T * 0.05); }
  else if (k.st === 'dome') { k.add('wall', k.cyl(0, 0, zb - EPS, zb + T * 0.09, g * 0.78, undefined, 8)); k.around(g * 0.74, g * 0.74, 8, zb + T * 0.012, k.m(1.2), T * 0.06); k.dome('dome', 0, 0, zb + T * 0.09, g * 0.86, T * 0.13, 'half'); }
  else { k.hall(-g * 0.8, g * 0.8, -g * 0.8, g * 0.8, zb, zb + T * 0.12, { bay: Math.max(2, g / k.S / 1.6), wh: 0.6 }); k.roof('roof', 0, 0, g * 0.95, g * 0.95, zb + T * 0.12, T * 0.12, 1); k.top(0, 0, T, T * 0.05); }
};
const tower: Gen = (k) => {
  const T = k.z(k.H);
  if (k.st === 'tv') {
    const r = Math.max(k.m(k.H * 0.035), 2 * k.mf), zp = T * k.r(0.52, 0.62), rp = Math.max(r * k.r(2.3, 3), 4 * k.mf); k.slab(r * 3.2, r * 3.2, 4, 2);
    if (k.r() > 0.5) for (let i = 0; i < 3; i++) { const a = (i * 2 * Math.PI) / 3; k.add('wall', k.hull([[r * 3, T * 0.0], [r * 0.6, zp * 0.55]].flatMap(([d, z]) => k.rectPts(r * 0.45, r * 0.45, d * Math.cos(a), d * Math.sin(a)).map((p): P3 => [p[0], p[1], z - EPS])))); }
    k.add('wall', k.lathe(0, 0, [[r * 1.8, -EPS], [r * 1.15, zp * 0.3], [r * 0.85, zp], [r * 0.7, T * 0.7]])); const ph = T * 0.075; k.add('trim', k.lathe(0, 0, [[r * 0.8, zp - ph * 0.6], [rp, zp], [rp, zp + ph * 0.25]])); k.add('glass', k.cyl(0, 0, zp + ph * 0.2, zp + ph * 0.75, rp * 0.96)); k.add('trim', k.lathe(0, 0, [[rp, zp + ph * 0.7], [rp, zp + ph], [r * 0.8, zp + ph * 1.5]])); k.add('metal', k.cyl(0, 0, T * 0.69, T * 0.84, Math.max(r * 0.42, k.mf * 0.9))); k.add('accent', k.cyl(0, 0, T * 0.83, T, Math.max(r * 0.22, k.mf * 0.6))); return;
  }
  const r = Math.max(k.m(k.L / 2), 3 * k.mf);
  k.slab(r * 1.25, r * 1.25, 3, 2);
  if (k.st === 'arcade') {
    // Campanário de galerias superpostas, com a inclinação aplicada andar a andar.
    const n = k.n, h = T / n, tilt = Math.tan((4 * Math.PI) / 180), c = Math.min(24, Math.floor((2 * Math.PI * r) / (3.2 * k.mf))); for (let i = 0; i < n; i++) { const z = h * i, x = z * tilt, q = i === n - 1 ? r * 0.76 : r, a = i === 0 ? 0.97 : 0.78; k.add('wall', k.cyl(x, 0, z - EPS, z + h, q * a)); k.add('trim', k.cyl(x, 0, z + h - Math.max(k.mr, h * 0.16), z + h + EPS, q)); for (let j = 0; j < c; j++) { const g = (2 * Math.PI * j) / c, R = q - k.mf * 0.7; k.add('trim', k.cyl(x + R * Math.cos(g), R * Math.sin(g), z - EPS, z + h, Math.max(k.mf * 0.6, k.m(0.25)), undefined, 8)); } k.around(q * a, q * a, 10, z + h * 0.1, k.m(1), h * 0.5, 'arch', x, 0, 'wall', null); } k.ext(-r, r + T * tilt, -r, r); return;
  }
  if (k.st === 'round') { k.add('wall', k.cyl(0, 0, -EPS, T * 0.86, r * 1.1, r)); for (let i = 0; i < 4; i++) k.around(r * 1.02, r * 1.02, 6, T * (0.12 + 0.18 * i), k.m(0.9), T * 0.07); k.add('trim', k.lathe(0, 0, [[r * 0.98, T * 0.82], [r * 1.2, T * 0.87], [r * 1.2, T * 0.9]])); if (k.r() > 0.5) { k.cone('roof', 0, 0, T * 0.9, r * 1.24, T * 0.26); k.top(0, 0, T * 1.16, T * 0.04); } else k.merlonRing(0, 0, r * 1.2, T * 0.9); return; }
  const tiers = k.st === 'tiers' ? k.n : 1; let z = 0, s = r; const lean = (T * 0.88) / tiers;
  for (let i = 0; i < tiers; i++) { k.hall(-s, s, -s, s, z, z + lean, { floors: Math.max(1, Math.round(5 / tiers)), bay: Math.max(2.6, (2 * s) / k.S / 2.4) }); z += lean; if (i < tiers - 1) s *= 0.86; }
  if (tiers > 1) { k.dome('dome', 0, 0, z, s * 0.72, T * 0.14, 'half'); return; }
  const g = s * 1.14; k.add('trim', k.hull([...k.rectPts(s, s).map((p): P3 => [p[0], p[1], z - T * 0.03]), ...k.rectPts(g, g).flatMap((p): P3[] => [[p[0], p[1], z], [p[0], p[1], z + T * 0.03]])])); z += T * 0.03;
  if (k.st === 'roofed') { k.roof('roof', 0, 0, g * 1.02, g * 1.02, z, T * 0.2, 1); k.top(0, 0, z + T * 0.2, T * 0.04); } else k.merlonBox(g, g, z);
};
const skyscraper: Gen = (k) => {
  const T = k.z(k.H), hx = Math.max(k.m(k.L / 2), 4 * k.mf), hy = Math.max(k.m(k.B / 2), 4 * k.mf), rib = Math.max(k.mf, k.m(0.8)), step = Math.max(k.z(8), 3.2 * k.mr);
  k.slab(hx * 1.25, hy * 1.25, 6, 2, 'base'); k.add('stone', k.box(-hx * 1.15, hx * 1.15, -hy * 1.15, hy * 1.15, -EPS, T * 0.035));
  const box = (a: number, b: number, z0: number, z1: number) => {
    k.add('glass', k.box(-a, a, -b, b, z0 - EPS, z1)); for (const [at, n, len] of [[[a, 0], [1, 0], 2 * b], [[-a, 0], [-1, 0], 2 * b], [[0, b], [0, 1], 2 * a], [[0, -b], [0, -1], 2 * a]] as [Pt, Pt, number][]) { const c = Math.max(2, Math.min(18, Math.floor(len / (2.6 * rib)))); for (let i = 0; i <= c; i++) k.pilaster(at, n, -len / 2 + rib * 0.6 + ((len - rib * 1.2) * i) / c, z0, z1, rib / k.mf > 1.2 ? rib : k.mf, 'wall'); }
    k.add('wall', k.box(-a - k.d, a + k.d, -b - k.d, b + k.d, z1 - Math.max(k.mr, T * 0.012), z1 + EPS));
    const nf = Math.min(16, Math.floor((z1 - z0) / Math.max(k.z(4.2), 4.5 * k.mr))); for (let i = 1; i < nf; i++) { const zz = z0 + ((z1 - z0) * i) / nf; k.add('wall', k.box(-a - k.d * 0.55, a + k.d * 0.55, -b - k.d * 0.55, b + k.d * 0.55, zz - k.mr * 0.45, zz + k.mr * 0.45)); }
  };
  if (k.st === 'setback') { const n = k.n; let z = 0; for (let i = 0; i < n; i++) { const f = 1 - 0.62 * (i / n) ** 1.1, z1 = T * 0.86 * (1 - (1 - (i + 1) / n) ** 1.5); box(hx * f, hy * f, z, z1); if (i < n - 1) k.add('trim', k.ring(k.poly(k.rectPts(hx * f + k.d, hy * f + k.d)), k.mf * 1.1, z1 - EPS, z1 + Math.max(k.mr, T * 0.008))); z = z1; } k.spire('metal', 0, 0, z, hx * 0.3, T * 0.09); k.top(0, 0, T * 0.95, T * 0.09, 'metal'); return; }
  if (k.st === 'slab') { box(hx, hy, 0, T); k.add('trim', k.ring(k.poly(k.rectPts(hx + k.d, hy + k.d)), k.mf * 1.2, T - EPS, T + Math.max(k.mr * 1.6, T * 0.012))); k.add('metal', k.box(-hx * 0.52, hx * 0.44, -hy * 0.52, hy * 0.52, T - EPS, T * 1.028)); k.add('trim', k.ring(k.poly(k.ngon(Math.min(hx, hy) * 0.34, Math.min(hx, hy) * 0.34, 24)), k.mf * 0.9, T * 1.026, T * 1.032)); if (k.r() > 0.35) k.top(hx * 0.2, 0, T * 1.028, T * 0.12, 'metal'); return; }
  // Torres afiladas e torcidas: pavimentos em vidro com lajes salientes que giram com a altura.
  const n = Math.min(60, Math.floor(T / step)), tw = k.st === 'twist' ? k.r(60, 100) : 0, e = Math.max(k.mr, step * 0.35), round = k.st === 'round', prof = (t: number) => k.st === 'twist' ? 1 - 0.18 * t : round ? 0.86 + 0.16 * Math.sin(Math.PI * Math.min(1, t * 1.05)) - 0.35 * t ** 3 : 1 - 0.68 * t ** 1.4;
  const cs = k.poly(round ? k.ngon(hx, hy, 40) : k.rectPts(hx, hy));
  for (let i = 0; i < n; i++) { const t = i / n, f = prof(t), z0 = T * t, z1 = T * ((i + 1) / n), c = k.A.keep(k.A.keep(cs.scale([f, f])).rotate(tw * t)); k.add('glass', k.prism(c, z0 - EPS, z1)); k.add('wall', k.prism(k.offset(c, k.d), z1 - e, z1 + EPS)); if (i % 3 === 0) { const f2 = prof((i + 1) / n); for (let j = 0; j < 4; j++) { const a = ((j * 90 + tw * t) * Math.PI) / 180, R1 = Math.min(hx, hy) * f, R2 = Math.min(hx, hy) * f2; k.add('trim', k.bar([R1 * Math.cos(a), R1 * Math.sin(a), z0], [R2 * Math.cos(a), R2 * Math.sin(a), z1], k.mf * 1.05, k.mf * 1.05)); } } }
  const f = prof(1); if (k.st === 'taper') { k.add('trim', k.cyl(0, 0, T - EPS, T + T * 0.035, Math.min(hx, hy) * f * 0.72, Math.max(k.mf, Math.min(hx, hy) * f * 0.25))); k.top(0, 0, T + T * 0.02, T * 0.15, 'metal'); } else k.add('metal', k.cyl(0, 0, T - EPS, T * 1.025, Math.min(hx, hy) * f * 0.62));
};
const lattice: Gen = (k) => {
  const T = k.z(k.H), R = Math.max(k.m(k.L / 2), 5 * k.mf), musa = k.st === 'straight', p = (t: number) => (musa ? 1 - 0.12 * t : towerProfile(t) * 0.86), lw = (t: number) => Math.max(musa ? k.m(0.35) : R * 0.24 * (1 - t) ** 1.3 + R * 0.035, 1.3 * k.mf), lv = musa ? Array.from({ length: k.n + 1 }, (_, i) => i / k.n) : [0, 0.09, 0.175, 0.26, 0.35, 0.44, 0.54, 0.64, 0.74, 0.84], bw = Math.max(k.m(0.3), 1.05 * k.mf);
  k.slab(R * 1.12, R * 1.12, 2, 2);
  const c = (t: number) => Math.max(R * p(t) - lw(t) / 2, lw(t) * 0.5), at = (sx: number, sy: number, t: number): P3 => [sx * c(t), sy * c(t), T * t];
  for (let i = 1; i < lv.length; i++) {
    const a = lv[i - 1], b = lv[i];
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) k.add('metal', k.hull([a, b].flatMap((t) => { const q = at(sx, sy, t), h = lw(t) / 2; return k.rectPts(h, h, q[0], q[1]).map((r): P3 => [r[0], r[1], q[2] - (t === a ? EPS : -EPS)]); })));
    if (!musa && i < 3) continue; // pernas independentes até a segunda plataforma
    for (const [u, v] of [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]]) if (c(b) > 1.3 * bw) { k.add('metal', k.bar(at(u[0], u[1], a), at(v[0], v[1], b), bw, bw), k.bar(at(v[0], v[1], a), at(u[0], u[1], b), bw, bw), k.bar(at(u[0], u[1], b), at(v[0], v[1], b), bw, bw)); }
  }
  const plat = (t: number, g = 1.12) => { const h = Math.max(R * p(t) * g, 1.5 * k.mf), e = Math.max(T * 0.014, 1.6 * k.mr); k.add('trim', k.box(-h, h, -h, h, T * t - e, T * t + e * 0.45)); k.add('metal', k.ring(k.poly(k.rectPts(h, h)), Math.max(k.mf * 1.15, 0.45), T * t, T * t + e * 0.45 + Math.max(k.z(1.2), 2.1 * k.mr))); const gc = k.comb(k.poly(k.rectPts(h * 0.9, h * 0.9)), Math.max(k.d, h * 0.08), k.mf * 1.1, k.mf * 1.2); if (gc) k.add('trim', k.prism(gc, T * t - e * 1.55, T * t - e * 0.5)); };
  if (musa) { for (let i = 1; i <= k.n; i++) if (i === k.n || i % Math.max(1, Math.round(k.n / 3)) === 0) plat(i / k.n, i === k.n ? 1.3 : 1.08); k.add('stone', k.box(-R * 0.3, R * 0.3, -R * 0.3, R * 0.3, -EPS, T)); k.roof('roof', 0, 0, R * 0.62, R * 0.62, T, T * 0.05, 1); return; }
  // Sapatas em alvenaria nas quatro pernas.
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) { const q = at(sx, sy, 0), ps = lw(0) * 0.72; k.add('stone', k.box(q[0] - ps, q[0] + ps, q[1] - ps, q[1] + ps, -EPS, Math.max(T * 0.025, 2.5 * k.mr))); }
  plat(0.175, 1.12); plat(0.35, 1.16); plat(0.84, 1.52);
  // Arcos decorativos entre as pernas, assentados sobre as sapatas.
  for (const n of DIRS) { const at0: Pt = [n[0] * R * 0.7, n[1] * R * 0.7], ro = R * 0.56, cs = k.A.keep(k.arch(0, 0, 2 * ro, T * 0.132).subtract(k.arch(0, -1, 2 * ro - 2.6 * bw, T * 0.132 - 1.3 * bw + 1))); k.add('metal', k.onWall(cs, at0, n, -bw * 0.65, bw * 0.65)); }
  k.add('metal', k.cyl(0, 0, T * 0.83, T * 0.9, Math.max(R * 0.08, k.mf * 1.1))); k.add('trim', k.cyl(0, 0, T * 0.87, T * 0.895, Math.max(R * 0.14, k.mf * 1.5))); k.top(0, 0, T * 0.9, T * 0.1, 'metal');
};
const obelisk: Gen = (k) => {
  const T = k.z(k.H), r = Math.max(k.m(k.L / 2), 1.8 * k.mf);
  k.slab(r * 3.4, r * 3.4, 1, 3); for (let i = 0; i < 3; i++) k.add('stone', k.box(-r * (2.9 - 0.6 * i), r * (2.9 - 0.6 * i), -r * (2.9 - 0.6 * i), r * (2.9 - 0.6 * i), -EPS, T * 0.035 * (i + 1)));
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) { const bp = r * 2.5; k.add('trim', k.box(sx * bp - k.mf * 0.9, sx * bp + k.mf * 0.9, sy * bp - k.mf * 0.9, sy * bp + k.mf * 0.9, -EPS, Math.max(T * 0.055, 2.6 * k.mr))); }
  const zb = T * 0.105, ph = T * 0.1; k.add('wall', k.box(-r * 1.4, r * 1.4, -r * 1.4, r * 1.4, zb - EPS, zb + ph)); k.cornice(k.poly(k.rectPts(r * 1.4, r * 1.4)), zb + ph + EPS, k.z(0.5), k.m(0.3)); for (const n of DIRS) k.add('gold', k.onWall(k.rect(0, zb + ph * 0.25, r * 1.7, ph * 0.45), [n[0] * r * 1.4, n[1] * r * 1.4], n, -EPS, k.d * 0.8));
  const z0 = zb + ph; if (k.st === 'column') { k.add('wall', k.lathe(0, 0, [[r * 1.25, z0 - EPS], [r * 1.2, z0 + T * 0.02], [r, z0 + T * 0.03], [r * 0.86, T * 0.78]])); const nf = Math.min(5, Math.floor((T * 0.5) / (5 * k.mr))); for (let i = 1; i <= nf; i++) { const z = z0 + ((T * 0.78 - z0) * i) / (nf + 1); k.add('trim', k.cyl(0, 0, z, z + k.mr, r * 0.96 + k.d)); } k.add('trim', k.lathe(0, 0, [[r * 0.86, T * 0.77], [r * 1.5, T * 0.81], [r * 1.5, T * 0.83]])); k.person(0, 0, T * 0.83 - EPS, Math.max(T * 0.17, 9 * k.mf), k.r() > 0.5 ? 'sword' : 'stand', 'gold'); return; }
  const a = r * 0.68, zt = T * 0.93; k.add('wall', k.hull([...k.rectPts(r, r).map((p): P3 => [p[0], p[1], z0 - EPS]), ...k.rectPts(a, a).map((p): P3 => [p[0], p[1], zt])])); k.spire('gold', 0, 0, zt, a, T * 0.07);
  // v2.2: nervuras verticais nas faces e faixas horizontais em relevo, como nos obeliscos revestidos.
  const rr = (zz: number) => r + ((a - r) * (zz - z0)) / (zt - z0), rib = Math.max(k.mf * 1.1, k.m(0.18)), out = Math.max(k.d * 0.7, k.mr * 0.6);
  for (const n of DIRS) for (const t of [-0.5, 0, 0.5]) { const pts: P3[] = []; for (const zz of [z0, zt]) { const h = rr(zz); for (const s of [-1, 1]) for (const q of [-EPS, out]) { const tt = t * h + s * rib / 2; pts.push(n[0] ? [n[0] * (h + q), tt, zz] : [tt, n[1] * (h + q), zz]); } } k.add('trim', k.hull(pts)); }
  for (const f of [0.2, 0.45, 0.7]) { const zz = z0 + (zt - z0) * f, h = rr(zz) + out * 0.5, bh = Math.max(k.mr * 1.2, (zt - z0) * 0.025); k.add('trim', k.box(-h, h, -h, h, zz, zz + bh)); }
};

// ---------- Religião ----------
/** Igreja de planta longitudinal: torres, nave com contrafortes, transepto, abside e coroamento. */
const church: Gen = (k) => {
  if (k.st === 'rotunda') return rotunda(k);
  const st = k.st, go = st === 'gothic', T = k.z(k.H), hl = k.m(k.L / 2), W = Math.max(k.m(k.B / 2), 5 * k.mf), nave = W * 0.62, zn = T * (go ? 0.42 : k.n ? 0.4 : 0.56), za = zn * 0.62, tw = W * (k.n === 1 ? 0.42 : 0.4), roofH = nave * (go ? 1.35 : 0.75), kind: WinKind = 'arch', bay = Math.max(4, k.L / 16);
  if (st === 'onion' || st === 'byzantine' || st === 'conical') return orthodox(k);
  k.slab(hl * 1.0, W * 1.12, 3, 3);
  const xf = hl - (k.n === 1 ? tw * 2 : tw * 2), xb = -hl + nave * 0.9;
  k.hall(xb, xf, -W * 0.94, W * 0.94, 0, za, { bay, kind, faces: 'lr' }); for (const s of [-1, 1]) k.add('roof', k.hull([xb, xf].flatMap((x): P3[] => [[x, s * W, za - EPS], [x, s * W, za + 0.05], [x, s * nave * 0.9, za - EPS], [x, s * nave * 0.9, za + (zn - za) * 0.45]])));
  k.hall(xb, xf, -nave, nave, 0, zn, { bay, kind, faces: '', cornice: false }); for (const s of [1, -1] as const) k.row([(xb + xf) / 2, s * nave], [0, s], -(xf - xb) * 0.47, (xf - xb) * 0.47, Math.round((xf - xb) / k.m(bay)), za + (zn - za) * 0.55, k.m(bay * 0.34), (zn - za) * 0.36, { kind });
  k.gable('roof', xb, xf + 0.1, nave, zn, roofH);
  // Abside poligonal.
  k.add('wall', k.cyl(xb, 0, -EPS, zn * 0.86, nave * 0.9, undefined, 10)); k.cone('roof', xb, 0, zn * 0.86, nave * 0.98, roofH * 0.7, 10); k.around(nave * 0.855, nave * 0.855, 10, zn * 0.25, k.m(bay * 0.3), zn * 0.38, kind, xb, 0);
  const nb = Math.min(9, Math.floor((xf - xb) / Math.max(k.m(bay), 3.4 * k.mf))); if (go) for (let i = 0; i <= nb; i++) for (const s of [-1, 1]) { const x = xb + ((xf - xb) * i) / nb, b = Math.max(k.mf * 1.2, k.m(0.9)); k.add('trim', k.box(x - b / 2, x + b / 2, s > 0 ? W * 0.9 : -W * 1.1, s > 0 ? W * 1.1 : -W * 0.9, -EPS, za * 1.04)); k.spire('trim', x, s * W * 1.02, za * 1.04, b * 0.62, zn * 0.2); if (W - nave > 3 * k.mf) k.add('trim', k.bar([x, s * W * 1.02, za], [x, s * nave * 0.97, zn * 0.93], b * 0.8, Math.max(k.mr * 1.4, zn * 0.05))); }
  const xt = xb + (xf - xb) * 0.3, tr = W * (go ? 1.16 : 1.1); if (k.L > 34) { k.hall(xt - nave * 0.8, xt + nave * 0.8, -tr, tr, 0, zn, { bay, faces: '', kind }); k.roof('roof', xt, 0, nave * 0.84, tr * 1.01, zn, roofH * 0.95, 0, 'y'); for (const s of [1, -1] as const) { k.win([xt, s * tr], [0, s], 0, zn * 0.62, nave * 0.62, nave * 0.62, { kind: 'round' }); k.row([xt, s * tr], [0, s], -nave * 0.66, nave * 0.66, 3, zn * 0.16, nave * 0.24, zn * 0.34, { kind }); } k.ext(-hl, hl, -tr - k.m(1), tr + k.m(1)); }
  if (st === 'dome' || st === 'baroque' && k.r() > 0.45 && k.L > 34) { const r = nave * 0.95, z0 = zn + roofH * 0.35, dh = T * 0.14; k.add('wall', k.box(xt - nave * 0.8, xt + nave * 0.8, -nave * 0.95, nave * 0.95, zn - 0.5, z0)); k.add('drum', k.cyl(xt, 0, z0 - EPS, z0 + dh, r * 0.88)); k.around(r * 0.88, r * 0.88, 12, z0 + dh * 0.2, r * 0.2, dh * 0.6, 'arch', xt, 0, 'drum'); k.add('trim', k.cyl(xt, 0, z0 + dh - k.mr, z0 + dh + EPS, r)); k.dome('dome', xt, 0, z0 + dh, r * 0.92, r * 1.05, 'half'); k.add('trim', k.cyl(xt, 0, z0 + dh + r, z0 + dh + r * 1.35, Math.max(r * 0.17, k.mf * 0.8))); }
  else if (go && k.L > 34) { const s = Math.max(nave * 0.22, 1.2 * k.mf); k.add('trim', k.box(xt - s, xt + s, -s, s, zn, zn + roofH * 1.25)); k.spire('roof', xt, 0, zn + roofH * 1.25, s, T * 0.24); }
  // Frontispício: rosácea, portais e torres.
  const ff = hl - (k.n === 2 ? tw * 0.25 : tw * 0.7), zg = zn + roofH * (go ? 0.85 : 0.95); k.add('wall', k.box(xf - 0.3, ff, -nave, nave, -EPS, zn)); k.gable('wall', xf - 0.3, ff, nave, zn, zg - zn, 0, 0);
  const f: Pt = [ff, 0]; k.cornice(k.poly([[xf, -nave], [ff, -nave], [ff, nave], [xf, nave]]), zn + EPS, k.mr, k.m(0.4));
  if (st === 'baroque') { k.add('wall', k.onWall(k.arch(0, zn - EPS, nave * 1.15, roofH * 1.15), f, [1, 0], -Math.max(k.m(1), 2 * k.mf), 0.06)); k.add('trim', k.onWall(k.A.keep(k.arch(0, zn, nave * 1.2 + 2 * k.mf, roofH * 1.15 + 1.5 * k.mr).subtract(k.arch(0, zn - 1, nave * 1.15, roofH * 1.15 + 1))), f, [1, 0], -Math.max(k.m(1), 2 * k.mf), k.d)); k.win(f, [1, 0], 0, zn + roofH * 0.25, nave * 0.4, nave * 0.4, { kind: 'round' }); k.row(f, [1, 0], -nave * 0.9, nave * 0.9, 3, zn * 0.56, nave * 0.26, zn * 0.26, { kind: 'arch', hood: true }); for (const s of [-1, -0.36, 0.36, 1]) k.pilaster(f, [1, 0], s * nave * 0.93, 0, zn - k.mr, nave * 0.09); }
  else k.win(f, [1, 0], 0, zn * 0.6, nave * 0.84, nave * 0.84, { kind: 'round' });
  if (st !== 'baroque' && nave > 5 * k.mf) { for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 4, c = nave * 0.42, zc = zn * 0.6 + c; k.add('trim', k.onWall(k.poly([[-c * Math.cos(a) - k.mf * 0.4 * Math.sin(a), zc - c * Math.sin(a) + k.mf * 0.4 * Math.cos(a)], [-c * Math.cos(a) + k.mf * 0.4 * Math.sin(a), zc - c * Math.sin(a) - k.mf * 0.4 * Math.cos(a)], [c * Math.cos(a) + k.mf * 0.4 * Math.sin(a), zc + c * Math.sin(a) - k.mf * 0.4 * Math.cos(a)], [c * Math.cos(a) - k.mf * 0.4 * Math.sin(a), zc + c * Math.sin(a) + k.mf * 0.4 * Math.cos(a)]]), f, [1, 0], -k.d * 1.1, -k.d * 0.1)); } }
  k.row(f, [1, 0], -nave * 0.95, nave * 0.95, k.L > 40 ? 3 : 1, 0.02, nave * 0.36, zn * 0.4, { kind: 'arch', hood: st === 'gothic' ? 'gable' : false });
  const crown = (x: number, y: number, z: number, r: number, h: number) => { if (go) { k.spire('roof', x, y, z, r * 0.92, h); for (const a of [-1, 1]) for (const b of [-1, 1]) k.spire('trim', x + a * r * 0.86, y + b * r * 0.86, z, Math.max(r * 0.16, k.mf * 0.8), h * 0.28); k.top(x, y, z + h, h * 0.1); } else if (st === 'baroque' || st === 'dome') { k.dome('dome', x, y, z, r * 0.95, h * 0.62, k.r() > 0.5 ? 'onion' : 'half', 16); } else { k.roof('roof', x, y, r * 1.06, r * 1.06, z, h * 0.6, 1); k.top(x, y, z + h * 0.6, h * 0.16); } };
  const tow = (x: number, y: number) => { const hT = go ? T * 0.66 : T * 0.8; k.hall(x - tw, x + tw, y - tw, y + tw, 0, hT, { floors: go ? 4 : 3, bay: Math.max(2.4, (tw * 2) / k.S / (go ? 2.2 : 1.3)), kind: 'arch', wh: 0.55 }); if (tw > 4 * k.mf) for (const a of [-1, 1]) for (const b of [-1, 1]) k.add('trim', k.box(x + a * tw - k.d * 1.3, x + a * tw + k.d * 1.3, y + b * tw - k.d * 1.3, y + b * tw + k.d * 1.3, 0, hT)); crown(x, y, hT, tw, T - hT); };
  if (k.n === 2) for (const s of [-1, 1]) tow(hl - tw, s * (nave + tw * 0.55)); else if (k.n === 1) tow(hl - tw, k.r() > 0.6 ? nave + tw * 0.4 : 0); else { k.top(ff - Math.max(k.m(0.6), k.mf), 0, zg, T * 0.14); }
};
/** Rotunda com pórtico de templo e cúpula baixa em degraus. */
function rotunda(k: Typ) {
  const T = k.z(k.H), W = Math.max(k.m(k.B / 2), 6 * k.mf), hx = k.m(k.L / 2), cx = -hx + W, z1 = T * 0.68, r = Math.max(W * 0.05, 0.75 * k.mf), hy = W * 0.62, zc = T * 0.36; k.slab(hx, W, 2, 2);
  k.add('wall', k.cyl(cx, 0, -EPS, z1, W)); for (const f of [0.34, 0.66, 1]) k.add('trim', k.cyl(cx, 0, z1 * f - k.mr, z1 * f + EPS, W + k.d)); k.around(W, W, 18, z1 * 0.72, k.m(2.4), z1 * 0.17, 'arch', cx, 0); for (let i = 0; i < 5; i++) k.add('dome', k.cyl(cx, 0, z1 - EPS + (i ? (T * 0.07 * i) / 5 : 0), z1 + (T * 0.07 * (i + 1)) / 5, W * (0.96 - 0.035 * i))); k.dome('dome', cx, 0, z1 + T * 0.06, W * 0.8, T * 0.22, 'low'); k.add('trim', k.cyl(cx, 0, z1 + T * 0.2, T, W * 0.17));
  const xb = cx + W * 0.9; k.add('wall', k.box(xb - W * 0.2, xb + (hx - xb) * 0.35, -hy, hy, -EPS, zc)); k.win([xb + (hx - xb) * 0.35, 0], [1, 0], 0, 0.02, hy * 0.34, zc * 0.8, { kind: 'rect' }); const X = hx - r * 1.6; for (let i = 0; i < 8; i++) k.column(X, -hy + r * 1.4 + ((2 * hy - 2.8 * r) * i) / 7, 0, zc, r, 'trim', true); for (const y of [-1, 1]) k.column((X + xb + (hx - xb) * 0.35) / 2, y * (hy - r * 1.4), 0, zc, r, 'trim', true);
  k.add('trim', k.box(xb - W * 0.2, hx, -hy, hy, zc - EPS, zc + T * 0.06)); k.gable('roof', xb - W * 0.2, hx, hy, zc + T * 0.06, T * 0.17, 0, 0.3); k.add('wall', k.onWall(k.poly([[-hy * 0.8, zc + T * 0.075], [hy * 0.8, zc + T * 0.075], [0, zc + T * 0.2]]), [hx + k.m(0.3), 0], [1, 0], -EPS, k.d * 0.6));
}
function orthodox(k: Typ) {
  const T = k.z(k.H), W = Math.max(k.m(k.B / 2), 5 * k.mf), hx = Math.max(k.m(k.L / 2) * 0.8, W * 0.9), z1 = T * 0.44, dk: DomeKind = k.st === 'onion' ? 'onion' : 'half', col: PartKey = 'dome';
  k.slab(hx + W * 0.2, W, 3, 3); k.hall(-hx, hx, -W * 0.92, W * 0.92, 0, z1, { floors: 2, bay: Math.max(3.4, k.B / 6), door: true, pil: true }); for (const y of k.st === 'conical' ? [0] : [-0.55, 0, 0.55]) k.add('wall', k.cyl(-hx, y * W, -EPS, z1 * 0.72, W * (k.st === 'conical' ? 0.55 : 0.27)), k.cyl(-hx, y * W, z1 * 0.72 - EPS, z1 * 0.86, W * (k.st === 'conical' ? 0.55 : 0.27), k.mf));
  if (k.st === 'conical') { k.roof('roof', 0, 0, hx * 1.03, W * 0.62, z1, z1 * 0.32, 0, 'x'); k.roof('roof', 0, 0, W * 0.62, W * 0.96, z1, z1 * 0.32, 0, 'y'); } else k.roof('roof', 0, 0, hx * 1.02, W * 0.95, z1, z1 * 0.14, 1);
  const drum = (x: number, y: number, r: number, h: number, up: number) => { r = Math.max(r, 1.8 * k.mf); k.add('drum', k.cyl(x, y, z1 - EPS, z1 + h, r * 0.8)); k.around(r * 0.8, r * 0.8, 8, z1 + h * 0.42, r * 0.22, h * 0.46, 'arch', x, y, 'drum'); k.add('trim', k.cyl(x, y, z1 + h - k.mr, z1 + h + EPS, r * 0.92)); if (k.st === 'conical') { k.cone('roof', x, y, z1 + h, r * 1.02, up * 1.1); k.top(x, y, z1 + h + up * 1.1, up * 0.3); } else k.dome(col, x, y, z1 + h, r, up, dk); };
  drum(0, 0, W * 0.44, T * 0.28, T * 0.2); if (k.n >= 4) for (const a of [-1, 1]) for (const b of [-1, 1]) drum(a * hx * 0.62, b * W * 0.6, W * 0.24, T * 0.16, T * 0.15);
  if (k.n % 2 === 0) { const r = Math.max(W * 0.26, 2.4 * k.mf), x = hx + r * 0.8; k.plinth(k.poly(k.rectPts(r * 1.4, r * 1.6, x)), 2); k.hall(x - r, x + r, -r, r, 0, T * 0.66, { floors: 3, bay: (2 * r) / k.S }); if (dk === 'onion') k.dome(col, x, 0, T * 0.66, r * 0.8, T * 0.16, 'onion'); else k.roof('roof', x, 0, r * 1.05, r * 1.05, T * 0.66, T * 0.1, 1); }
}
const monastery: Gen = (k) => {
  const T = k.z(k.H), hx = k.m(k.L / 2), hy = k.m(k.B / 2), w = Math.max(hy * 0.24, 5 * k.mf), z1 = T * 0.3, rh = w * 0.55; k.slab(hx, hy, 3, 2);
  for (const [x0, x1, y0, y1] of [[-hx, hx, hy - w, hy], [-hx, -hx + w, -hy, hy], [hx - w, hx, -hy + w * 1.4, hy]]) { k.hall(x0, x1, y0, y1, 0, z1, { floors: 2, bay: 4 }); k.roof('roof', (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2 + k.m(0.4), (y1 - y0) / 2 + k.m(0.4), z1, rh, 1); }
  // Igreja no lado sul, com uma ou duas torres.
  const cy = -hy + w * 0.7, cw = w * 0.7, zc = T * 0.46; k.hall(-hx * 0.9, hx * 0.92, cy - cw, cy + cw, 0, zc, { bay: 5, faces: 'flr', door: true }); k.gable('roof', -hx * 0.9, hx * 0.92, cw, zc, cw * 0.9, cy); k.ext(-hx, hx, cy - cw - k.m(2), hy); const t = cw * 0.52;
  for (const s of k.n > 1 ? [-1, 1] : [-1]) { const y = cy + s * cw * 0.72, x = hx * 0.92 - t; k.hall(x - t, x + t, y - t, y + t, 0, T * 0.74, { floors: 3, bay: (2 * t) / k.S }); if (k.st === 'baroque') k.dome('dome', x, y, T * 0.74, t * 0.95, T * 0.2, 'onion', 16); else k.spire('roof', x, y, T * 0.74, t * 1.05, T * 0.26); k.top(x, y, T * (k.st === 'baroque' ? 0.94 : 1), T * 0.04); }
  k.add('lawn', k.box(-hx + w, hx - w, -hy + w * 1.4, hy - w, -EPS, k.mr)); k.add('stone', k.cyl(0, (w * 0.4) / 2, -EPS, z1 * 0.35, Math.max(w * 0.2, 1.5 * k.mf), undefined, 8)); k.balustrade(([[-hx + w * 1.2, -hy + w * 1.6], [hx - w * 1.2, -hy + w * 1.6], [hx - w * 1.2, hy - w * 1.2], [-hx + w * 1.2, hy - w * 1.2], [-hx + w * 1.2, -hy + w * 1.6]] as Pt[]).map((p): P3 => [p[0], p[1], 0]), z1 * 0.3, { panel: 'wall', post: 4, ribs: false });
  if (hx - w * 1.6 > 5 * k.mf && hy - w * 1.8 > 5 * k.mf) k.grove([[-hx * 0.35, hy * 0.32, 7.5, 1.8], [hx * 0.35, hy * 0.32, 7.5, 1.8], [-hx * 0.35, -hy * 0.08, 7, 1.7], [hx * 0.35, -hy * 0.08, 7, 1.7]], 'cypress', k.mr * 0.5);
};
const synagogue: Gen = (k) => {
  const T = k.z(k.H), hx = k.m(k.L / 2), W = Math.max(k.m(k.B / 2), 5 * k.mf), z1 = T * 0.55, t = W * 0.24; k.slab(hx, W, 3, 3); k.hall(-hx, hx * 0.94, -W, W, 0, z1, { floors: 2, bay: 5, faces: 'lrb' }); k.gable('roof', -hx, hx * 0.94, W, z1, W * 0.55); const f: Pt = [hx, 0];
  k.add('wall', k.box(hx * 0.9, hx, -W * 0.72, W * 0.72, -EPS, z1)); k.gable('wall', hx * 0.9, hx, W * 0.72, z1, W * 0.5, 0, 0); k.win(f, [1, 0], 0, z1 * 0.58, W * 0.62, W * 0.62, { kind: 'round' }); for (let i = 0; i < 2; i++) { const c = W * 0.27, a0 = Math.PI / 2 + i * Math.PI, zc = z1 * 0.58 + W * 0.31, tri = (r: number): Pt[] => [0, 1, 2].map((j): Pt => [r * Math.cos(a0 + (j * 2 * Math.PI) / 3), zc + r * Math.sin(a0 + (j * 2 * Math.PI) / 3)]); if (c > 4 * k.mf) k.add('gold', k.onWall(k.A.keep(k.poly(tri(c)).subtract(k.poly(tri(c - 2.2 * k.mf)))), f, [1, 0], -k.d * 1.1, -k.d * 0.05)); }
  k.row(f, [1, 0], -W * 0.66, W * 0.66, 3, 0.02, W * 0.24, z1 * 0.4, { hood: true });
  for (const s of [-1, 1]) { const x = hx * 0.97 - t, y = s * (W - t * 0.7); k.hall(x - t, x + t, y - t, y + t, 0, T * 0.74, { floors: 3, bay: (2 * t) / k.S }); k.add('drum', k.cyl(x, y, T * 0.74 - EPS, T * 0.8, t * 0.72, undefined, 8)); k.dome('dome', x, y, T * 0.8, t * 0.86, T * 0.13, k.st === 'dome' ? 'onion' : 'half'); }
  k.ext(-hx, hx, -W - t, W + t); if (k.st === 'dome') { const z = z1 + W * 0.25; k.add('drum', k.cyl(-hx * 0.15, 0, z1 - EPS, z + T * 0.12, W * 0.56)); k.around(W * 0.56, W * 0.56, 12, z + T * 0.02, W * 0.13, T * 0.08, 'arch', -hx * 0.15, 0, 'drum'); k.dome('dome', -hx * 0.15, 0, z + T * 0.12, W * 0.62, T * 0.2, 'half'); }
};
const minaret = (k: Typ, x: number, y: number, h: number, r: number) => {
  r = Math.max(r, 1.5 * k.mf); const bal = (z: number, q: number) => k.add('trim', k.lathe(x, y, [[q * 0.9, z - q * 0.7], [q * 1.5, z], [q * 1.5, z + Math.max(k.mr * 1.6, q * 0.4)]]));
  k.ext(x - r * 1.5, x + r * 1.5, y - r * 1.5, y + r * 1.5);
  if (k.st === 'maghreb') { r *= 1.35; k.hall(x - r, x + r, y - r, y + r, 0, h * 0.78, { floors: 4, bay: Math.max(2, (2 * r) / k.S / 2) }); k.merlonBox(r * 1.05, r * 1.05, h * 0.78, x, y, 'trim'); k.hall(x - r * 0.5, x + r * 0.5, y - r * 0.5, y + r * 0.5, h * 0.78, h * 0.93, { bay: r / k.S }); k.dome('dome', x, y, h * 0.93, r * 0.5, h * 0.06); return; }
  k.add('wall', k.cyl(x, y, k.zb, h * 0.22, r * 1.3, undefined, 8)); k.add('wall', k.cyl(x, y, h * 0.2, h * 0.62, r)); bal(h * 0.62, r); k.add('wall', k.cyl(x, y, h * 0.6, h * 0.84, r * 0.78)); bal(h * 0.82, r * 0.78);
  if (k.st === 'ottoman') { k.cone('roof', x, y, h * 0.84, r * 0.95, h * 0.16); k.top(x, y, h, h * 0.04); } else { k.add('wall', k.cyl(x, y, h * 0.83, h * 0.92, r * 0.6)); k.dome('dome', x, y, h * 0.92, r * 0.85, h * 0.08, 'pointed'); }
};
const mosque: Gen = (k) => {
  if (k.st === 'octagon') return mausoleum(new Proxy(k, { get: (o, p) => { const v = p === 'st' ? 'oct' : Reflect.get(o, p, o); return typeof v === 'function' ? v.bind(o) : v; } }));
  const T = k.z(k.H), hx = k.m(k.L / 2), W = Math.max(k.m(k.B / 2), 6 * k.mf), z1 = T * 0.3, st = k.st, cx = -hx * 0.36, R = Math.min(W * 0.5, hx * 0.42), dk: DomeKind = st === 'ottoman' || st === 'maghreb' ? 'half' : 'pointed'; k.slab(hx, W, 5, 3);
  k.hall(-hx, hx * 0.28, -W, W, 0, z1, { floors: 2, bay: 5 }); if (st === 'maghreb') k.merlonBox(hx * 0.64, W, z1, -hx * 0.36, 0, 'trim');
  k.add('wall', k.box(cx - R * 1.08, cx + R * 1.08, -R * 1.08, R * 1.08, z1 - EPS, z1 * 1.3)); k.add('drum', k.cyl(cx, 0, z1 * 1.3 - EPS, z1 * 1.62, R)); k.around(R, R, 16, z1 * 1.34, R * 0.15, z1 * 0.2, 'arch', cx, 0, 'drum'); k.dome('dome', cx, 0, z1 * 1.62, R * 1.03, R * (dk === 'half' ? 0.86 : 1.25), dk);
  if (st === 'ottoman') for (const [a, b] of DIRS) k.add('dome', k.and(k.ball(cx + a * R * 1.02, b * R * 1.02, z1 * 1.02, R * 0.72, 0.62), k.box(-1e3, 1e3, -1e3, 1e3, z1 * 0.9, 1e3))); else for (const s of [-1, 1]) { k.add('drum', k.cyl(cx, s * W * 0.72, z1 - EPS, z1 * 1.2, R * 0.42)); k.dome('dome', cx, s * W * 0.72, z1 * 1.2, R * 0.45, R * 0.52, dk); }
  // Pátio com arcadas e pórtico.
  const p = Math.max(W * 0.13, 2.6 * k.mf), zp = z1 * 0.52, bays = Math.min(11, Math.floor((2 * W) / (3.6 * k.mf + k.m(2)))); for (const [x0, x1, y0, y1] of [[hx * 0.28, hx, W - p, W], [hx * 0.28, hx, -W, -W + p], [hx - p, hx, -W, W]]) k.hall(x0, x1, y0, y1, 0, zp, { bay: (2 * W) / k.S / bays, wh: 0.62 });
  for (let i = 0; i < bays; i++) k.add('dome', k.ball(hx - p / 2, -W + ((2 * W) * (i + 0.5)) / bays, zp, Math.min(p, (2 * W) / bays) * 0.42, 0.8)); const iw = Math.max(W * 0.26, 4 * k.mf), ih = st === 'persian' ? z1 * 1.35 : z1 * 0.82; for (const [x, n] of st === 'persian' ? [[hx * 0.3, 1], [hx, 1]] : [[hx, 1]]) { k.add('wall', k.box(x - p * 0.8, x + k.d * 2, -iw, iw, -EPS, ih)); k.win([x + k.d * 2, 0], [n, 0], 0, 0.02, iw * 1.1, ih * 0.78, {}); k.cornice(k.poly([[x - p * 0.8, -iw], [x + k.d * 2, -iw], [x + k.d * 2, iw], [x - p * 0.8, iw]]), ih + EPS, k.mr, k.m(0.4), 'accent'); }
  k.add('road', k.box(hx * 0.28, hx - p, -W + p, W - p, -EPS, k.mr)); k.add('stone', k.cyl(hx * 0.6, 0, 0, z1 * 0.2, Math.max(W * 0.08, 1.4 * k.mf), undefined, 8)); k.dome('dome', hx * 0.6, 0, z1 * 0.2, Math.max(W * 0.1, 1.8 * k.mf), z1 * 0.14, 'half', 8);
  const r = Math.max(k.m(1.9), 1.5 * k.mf), pos: Pt[] = [[hx * 0.28, W + r * 0.4], [hx * 0.28, -W - r * 0.4], [-hx, W + r * 0.4], [-hx, -W - r * 0.4], [hx, W + r * 0.4], [hx, -W - r * 0.4]]; for (const [x, y] of pos.slice(0, k.n)) minaret(k, x, y, T, r);
};
const mausoleum: Gen = (k) => {
  const T = k.z(k.H), W = Math.max(k.m(k.B / 2), 6 * k.mf), z1 = T * 0.42, c = W * 0.24, oct = k.st === 'oct', cs = k.poly(oct ? k.ngon(W * 1.06, W * 1.06, 8) : [[W, -W + c], [W, W - c], [W - c, W], [-W + c, W], [-W, W - c], [-W, -W + c], [-W + c, -W], [W - c, -W]]);
  k.slab(W * 1.15, W * 1.15, 6, 3); k.add('wall', k.prism(cs, -EPS, z1)); k.cornice(cs, z1 + EPS, k.z(0.8), k.m(0.5)); const face = oct ? W * 1.06 * Math.cos(Math.PI / 8) : W;
  for (const n of DIRS) { const at: Pt = [n[0] * face, n[1] * face], pw = oct ? W * 0.36 : W * 0.4, zp = z1 * (oct ? 0.98 : 1.14); if (!oct) k.add('wall', k.onWall(k.rect(0, -EPS, pw * 2, zp + EPS), at, n, -W * 0.3, k.d)); k.win([n[0] * (face + (oct ? 0 : k.d)), n[1] * (face + (oct ? 0 : k.d))], n, 0, 0.02, pw * 1.15, z1 * 0.8, { wall: 'wall' }); if (!oct) for (const s of [-1, 1]) for (const f of [0.08, 0.52]) k.win(at, n, s * W * 0.58, z1 * f, W * 0.18, z1 * 0.32); }
  if (!oct) for (const a of [-1, 1]) for (const b of [-1, 1]) { const x = a * (W - c / 2), y = b * (W - c / 2), l = Math.SQRT1_2; for (const f of [0.08, 0.52]) k.win([x, y], [a * l, b * l], 0, z1 * f, W * 0.16, z1 * 0.32); const rr = Math.max(W * 0.17, 2 * k.mf); k.add('trim', k.cyl(a * W * 0.62, b * W * 0.62, z1 - EPS, z1 + T * 0.02, rr * 1.15)); for (let i = 0; i < 6; i++) k.add('trim', k.cyl(a * W * 0.62 + rr * Math.cos((i * Math.PI) / 3), b * W * 0.62 + rr * Math.sin((i * Math.PI) / 3), z1, z1 + T * 0.09, k.mf * 0.55, undefined, 8)); k.add('wall', k.cyl(a * W * 0.62, b * W * 0.62, z1, z1 + T * 0.09, rr * 0.45)); k.add('trim', k.cyl(a * W * 0.62, b * W * 0.62, z1 + T * 0.085, z1 + T * 0.1, rr * 1.25)); k.dome('dome', a * W * 0.62, b * W * 0.62, z1 + T * 0.1, rr * 1.05, rr * 1.15, 'pointed'); }
  const R = W * (oct ? 0.72 : 0.47), dh = T * 0.13; k.add('drum', k.cyl(0, 0, z1 - EPS, z1 + dh, R * 0.95)); k.around(R * 0.95, R * 0.95, 16, z1 + dh * 0.2, R * 0.12, dh * 0.55, 'arch', 0, 0, 'drum'); k.add('accent', k.cyl(0, 0, z1 + dh - k.mr, z1 + dh + EPS, R)); k.dome('dome', 0, 0, z1 + dh, R, T * 0.45 - R * 0.1, k.st === 'cone' ? 'pointed' : 'pointed');
  if (k.n === 4) for (const a of [-1, 1]) for (const b of [-1, 1]) minaret(k, a * W * 1.75, b * W * 1.75, T * 0.74, W * 0.09);
  if (k.n === 4) {
    k.plinth(k.poly(k.rectPts(W * 1.95, W * 1.95)), 2);
    k.add('lawn', k.box(W * 1.12, W * 1.92, -W * 1.65, -W * 0.3, -EPS, k.mr * 0.6), k.box(W * 1.12, W * 1.92, W * 0.3, W * 1.65, -EPS, k.mr * 0.6));
    k.add('river', k.box(W * 1.12, W * 1.92, -W * 0.18, W * 0.18, -EPS, k.mr * 0.45));
    k.grove([[W * 1.38, -W * 0.55, 8.5, 1.8], [W * 1.38, W * 0.55, 8.5, 1.8], [W * 1.68, -W * 0.55, 8.5, 1.8], [W * 1.68, W * 0.55, 8.5, 1.8]], 'cypress', k.mr * 0.3);
  }
};
const pagoda: Gen = (k) => {
  const n = k.n, T = k.z(k.H), R = Math.max(k.m(k.L / 2), 4 * k.mf), oct = k.st === 'oct', Z = T * 0.84, hs = Array.from({ length: n }, (_, i) => 1 - (0.32 * i) / n), u = Z / hs.reduce((a, b) => a + b, 0); let z = 0; k.slab(R * 1.45, R * 1.45, 1.5, 3, 'stone');
  for (let i = 0; i < n; i++) {
    const h = u * hs[i], r = R * (1 - (oct ? 0.42 : 0.38) * (i / n)), wh = h * 0.58, o = r * (oct ? 1.32 : 1.55), zz = z + wh;
    if (oct) { k.add('wall', k.cyl(0, 0, z - EPS, zz + EPS, r, undefined, 8)); for (let j = 0; j < 8; j++) { const a = ((j + 0.5) * Math.PI) / 4, ap = r * Math.cos(Math.PI / 8); if (r > 3.6 * k.mf) k.win([ap * Math.cos(a), ap * Math.sin(a)], [Math.cos(a), Math.sin(a)], 0, z + wh * 0.18, r * 0.28, wh * 0.56, { frame: r > 6 * k.mf ? 'trim' : null }); k.add('trim', k.cyl(r * Math.cos((j * Math.PI) / 4), r * Math.sin((j * Math.PI) / 4), z - EPS, zz, k.mf * 0.6, undefined, 6)); } k.add('roof', k.lathe(0, 0, [[o * 0.96, zz], [o, zz + Math.max(k.mr, h * 0.07)], [r * 0.95, z + h * 0.88], [r * 0.7, z + h]], 8)); }
    else { k.add('wall', k.box(-r, r, -r, r, z - EPS, zz + EPS)); for (const d of DIRS) { const at: Pt = [d[0] * r, d[1] * r]; k.row(at, d, -r * 0.9, r * 0.9, 3, z + wh * 0.16, r * 0.34, wh * 0.6, { kind: 'rect', frame: r > 6 * k.mf ? 'trim' : null }); for (const t of [-0.94, -0.33, 0.33, 0.94]) k.pilaster(at, d, t * r, z, zz, r * 0.08, 'accent'); } k.flare('roof', 0, 0, zz, o, o, h - wh + EPS, true); if (i < n - 1) k.add('accent', k.ring(k.poly(k.rectPts(r * 0.98, r * 0.98)), k.mf * 1.1, z + h * 0.7, z + h + Math.max(k.mr * 2, h * 0.1))); }
    z += h;
  }
  const r = R * 0.55; if (!oct) k.flare('roof', 0, 0, z - u * hs[n - 1] * 0.32, R * 0.85, R * 0.85, u * 0.55); const p = Math.max(k.mf * 0.6, R * 0.05); k.add('gold', k.cyl(0, 0, z - u * 0.2, T, p), k.ball(0, 0, T, p * 1.7)); const nr = Math.min(7, Math.floor((T - z) / (3 * k.mr))); for (let i = 0; i < nr; i++) k.add('gold', k.cyl(0, 0, z + ((T - z) * (i + 0.6)) / (nr + 0.6), z + ((T - z) * (i + 0.6)) / (nr + 0.6) + k.mr, Math.max(r * 0.42 * (1 - i / (nr * 1.6)), 1.5 * k.mf)));
};
/** Pavilhão asiático com colunata e telhado em abas. */
const pavilion = (k: Typ, x: number, hx: number, hy: number, z0: number, z1: number, rh: number, dbl: boolean, wall: PartKey = 'wall') => {
  const i = 0.8, zz = dbl ? z0 + (z1 - z0) * 0.55 : z1; k.add(wall, k.box(x - hx * i, x + hx * i, -hy * i, hy * i, z0 - EPS, z1 + EPS)); k.row([x + hx * i, 0], [1, 0], -hy * i * 0.95, hy * i * 0.95, 5, z0 + 0.02, hy * 0.2, (zz - z0) * 0.7, { kind: 'rect', wall });
  const cy = Math.max(3, Math.min(10, Math.floor((2 * hy) / Math.max(k.m(4), 4 * k.mf)))), cx = Math.max(2, Math.min(8, Math.floor((2 * hx) / Math.max(k.m(4), 4 * k.mf)))), r = Math.max(k.m(0.35), k.mf * 0.65); for (let j = 0; j <= cy; j++) for (const s of [-1, 1]) k.add('accent', k.cyl(x + s * hx * 0.97, -hy * 0.97 + (hy * 1.94 * j) / cy, z0 - EPS, zz + EPS, r)); for (let j = 1; j < cx; j++) for (const s of [-1, 1]) k.add('accent', k.cyl(x - hx * 0.97 + (hx * 1.94 * j) / cx, s * hy * 0.97, z0 - EPS, zz + EPS, r));
  if (dbl) { k.flare('roof', x, 0, zz, hx * 1.32, hy * 1.2, rh * 0.75, true); k.flare('roof', x, 0, z1, hx * 1.08, hy * 1.02, rh); } else k.flare('roof', x, 0, z1, hx * 1.32, hy * 1.2, rh); k.ext(x - hx * 1.4, x + hx * 1.4, -hy * 1.25, hy * 1.25);
};
const buddhist: Gen = (k) => {
  const T = k.z(k.H), hx = k.m(k.L / 2), hy = Math.max(k.m(k.B / 2), 6 * k.mf);
  if (k.st === 'stupa') {
    const R = Math.min(hx, hy); k.slab(R, R, 2, 2, 'stone'); const n = 3; for (let i = 0; i < n; i++) { const r = R * (1 - 0.14 * i); k.add('base', k.box(-r, r, -r, r, -EPS, T * 0.05 * (i + 1))); k.cornice(k.poly(k.rectPts(r, r)), T * 0.05 * (i + 1), k.mr, k.m(0.4), 'trim'); } const z0 = T * 0.15;
    for (const d of DIRS) { const w = R * 0.16, a = R * 0.98; k.add('trim', k.hull([[a, 0], [a, -EPS], [R * 0.66, z0]].flatMap(([p, z]) => [-w, w].map((t): P3 => [d[0] * p - d[1] * t, d[1] * p + d[0] * t, z])).concat([-w, w].map((t): P3 => [d[0] * R * 0.6 - d[1] * t, d[1] * R * 0.6 + d[0] * t, -EPS])))); k.add('gold', k.box(d[0] * R * 0.66 - w * 0.8, d[0] * R * 0.66 + w * 0.8, d[1] * R * 0.66 - w * 0.8, d[1] * R * 0.66 + w * 0.8, z0 - EPS, z0 + T * 0.1)); k.spire('gold', d[0] * R * 0.66, d[1] * R * 0.66, z0 + T * 0.1, w * 0.8, T * 0.09); }
    for (const a of [-1, 1]) for (const b of [-1, 1]) { k.add('dome', k.cyl(a * R * 0.86, b * R * 0.86, 0, T * 0.07, R * 0.09)); k.cone('dome', a * R * 0.86, b * R * 0.86, T * 0.065, R * 0.09, T * 0.14); }
    k.add('trim', k.cyl(0, 0, z0 - EPS, z0 + T * 0.04, R * 0.62)); const zb = z0 + T * 0.04; k.dome('dome', 0, 0, zb, R * 0.56, T * 0.33, 'bell', 40); k.add('gold', k.box(-R * 0.17, R * 0.17, -R * 0.17, R * 0.17, zb + T * 0.31, zb + T * 0.37)); const zs = zb + T * 0.36, m = Math.min(12, Math.floor((T - zs) / (2.4 * k.mr))); k.add('gold', k.cyl(0, 0, zs - EPS, T, R * 0.1, k.mf * 0.5)); for (let i = 0; i < m; i++) { const f = i / m, z = zs + (T - zs) * 0.75 * f; k.add('gold', k.cyl(0, 0, z, z + k.mr, Math.max(R * 0.16 * (1 - f), k.mf))); } return;
  }
  const t = T * 0.1; k.slab(hx * 1.5, hy * 1.45, 2, 2, 'stone'); for (let i = 0; i < 2; i++) k.add('stone', k.box(-hx * (1.45 - 0.14 * i), hx * (1.45 - 0.14 * i), -hy * (1.35 - 0.1 * i), hy * (1.35 - 0.1 * i), -EPS, (t * (i + 1)) / 2)); const s = Math.max(2, Math.min(8, Math.floor(t / k.mr))), run = Math.max(k.mf, k.m(0.5)); for (let i = 0; i < s; i++) k.add('trim', k.box(hx * 1.2, hx * 1.45 + run * (i + 1), -hy * 0.28, hy * 0.28, -EPS, (t * (s - i)) / (s + 0.5))); k.ext(-hx * 1.5, hx * 1.45 + run * (s + 1), -hy * 1.45, hy * 1.45);
  pavilion(k, 0, hx, hy, t, T * (k.n > 1 ? 0.6 : 0.5), T * (k.n > 1 ? 0.38 : 0.48), k.n > 1); if (k.st === 'wat') for (const q of [-1, 1]) k.add('gold', k.hull(([[hx * 1.0, 0], [-hx * 1.0, 0]] as Pt[]).flatMap(([x]): P3[] => [[x * 0.4 * q, -k.mf, T * 0.95], [x * 0.4 * q, k.mf, T * 0.95], [x * 0.5 * q, 0, T * 1.08]])));
};
const shrine: Gen = (k) => {
  const T = k.z(k.H), hy = Math.max(k.m(k.B / 2), 5 * k.mf), hx = Math.max(k.m(k.L * 0.2), 4 * k.mf), cx = -k.m(k.L / 2) + hx * 1.3, t = T * 0.14; k.slab(k.m(k.L / 2), hy * 1.25, 2, 2, 'stone'); k.add('accent', k.box(cx - hx * 1.05, cx + hx * 1.05, -hy * 1.02, hy * 1.02, -EPS, t)); const s = Math.max(2, Math.min(6, Math.floor(t / k.mr))); for (let i = 0; i < s; i++) k.add('stone', k.box(cx, cx + hx * 1.05 + Math.max(k.mf, k.m(0.4)) * (i + 1), -hy * 0.3, hy * 0.3, -EPS, (t * (s - i)) / (s + 0.5)));
  pavilion(k, cx, hx, hy * 0.92, t, T * 0.55, T * 0.45, k.n > 1); const x = k.m(k.L / 2) * 0.72, w = hy * 0.62, h = T * 0.72, r = Math.max(k.m(0.5), 0.9 * k.mf); k.add('road', k.box(cx + hx, k.m(k.L / 2), -hy * 0.2, hy * 0.2, -EPS, k.mr * 0.8));
  for (const q of [-1, 1]) { k.add('accent', k.cyl(x, q * w, -EPS, h * 0.95, r * 1.1, r)); k.add('stone', k.cyl(x, q * w, -EPS, h * 0.06, r * 1.7)); k.add('stone', k.box(x - r, x + r, q * hy * 0.42 - r, q * hy * 0.42 + r, -EPS, h * 0.22), k.box(x - r * 1.6, x + r * 1.6, q * hy * 0.42 - r * 1.6, q * hy * 0.42 + r * 1.6, h * 0.2, h * 0.28)); }
  k.add('accent', k.box(x - r * 0.7, x + r * 0.7, -w * 1.18, w * 1.18, h * 0.7, h * 0.78)); k.add('accent', k.box(x - r * 0.9, x + r * 0.9, -w * 1.25, w * 1.25, h * 0.88, h * 0.96)); k.add('roof', k.hull(([[-1.42, 1.08], [-0.6, 0.97], [0.6, 0.97], [1.42, 1.08], [-1.36, 0.95], [1.36, 0.95]] as Pt[]).flatMap(([y, z]) => [-r * 1.2, r * 1.2].map((a): P3 => [x + a, y * w, z * h])))); k.add('gold', k.box(x - r * 0.6, x + r * 0.9, -w * 0.12, w * 0.12, h * 0.76, h * 0.9));
};
const hindu: Gen = (k) => {
  const T = k.z(k.H), hx = k.m(k.L / 2), W = Math.max(k.m(k.B / 2), 5 * k.mf); k.slab(hx, W, 3, 3, 'stone');
  const ratha = (r: number): Pt[] => { const a = r * 0.55, b = r * 0.8, o: Pt[] = [[r, -a], [r, a], [b * 1.08, a], [b * 1.08, b * 1.08], [a, b * 1.08], [a, r]]; return DIRS.flatMap((_, q) => o.slice(1).map(([x, y]): Pt => { const c = [1, 0, -1, 0][q], s = [0, 1, 0, -1][q]; return [x * c - y * s, x * s + y * c]; })); };
  if (k.st === 'dravida') {
    // Gopuram: portal em tronco de pirâmide com andares esculpidos e coroamento em abóbada; pátio murado atrás.
    const gx = hx * 0.24, x0 = hx - gx, gy = W * 0.62, n = Math.max(3, Math.min(k.n, Math.floor((T * 0.7) / (4 * k.mr)))), zb = T * 0.18; k.hall(x0 - gx, x0 + gx, -gy, gy, 0, zb, { bay: 5, faces: 'lr', key: 'stone' }); k.tunnel(0, -1, Math.max(gy * 0.3, 2 * k.mf), zb * 0.75 + 1, 'x', ['stone', 'trim'], 0, x0, gx * 2);
    for (let i = 0; i < n; i++) { const f = 1 - 0.5 * (i / n), z = zb + (T * 0.68 * i) / n, h = (T * 0.68) / n; k.add(i % 2 ? 'accent' : 'wall', k.box(x0 - gx * 0.94 * f, x0 + gx * 0.94 * f, -gy * 0.96 * f, gy * 0.96 * f, z - EPS, z + h)); k.add('trim', k.box(x0 - gx * f, x0 + gx * f, -gy * f, gy * f, z + h * 0.78, z + h)); const c = Math.floor((2 * gy * f) / (3 * k.mf + k.m(1.2))); for (let j = 0; j < c; j++) for (const s of [-1, 1]) k.add(['gold', 'dome', 'trim'][(i + j) % 3] as PartKey, k.box(x0 + s * gx * 0.94 * f - k.mf, x0 + s * gx * 0.94 * f + k.mf, -gy * 0.9 * f + ((gy * 1.8 * f) * (j + 0.25)) / c, -gy * 0.9 * f + ((gy * 1.8 * f) * (j + 0.75)) / c, z, z + h * 0.72)); }
    const f = 0.5, z = T * 0.86; k.add('dome', k.and(k.hull([-1, 1].flatMap((s) => Array.from({ length: 13 }, (_, i): P3 => [x0 + gx * f * Math.cos((i * Math.PI) / 12), s * gy * f, z - EPS + T * 0.1 * Math.sin((i * Math.PI) / 12)]))), k.box(-1e3, 1e3, -1e3, 1e3, z - EPS, 1e3))); for (let i = -2; i <= 2; i++) k.top(x0, i * gy * f * 0.42, z + T * 0.1, T * 0.05);
    const zw = T * 0.09, th = Math.max(k.m(1.5), 1.6 * k.mf); k.add('stone', k.ring(k.poly([[-hx, -W], [x0, -W], [x0, W], [-hx, W]]), th, -EPS, zw)); k.hall(-hx * 0.6, hx * 0.2, -W * 0.4, W * 0.4, 0, T * 0.14, { bay: 4, key: 'stone' }); k.add('dome', k.box(-hx * 0.6, -hx * 0.6 + W * 0.5, -W * 0.25, W * 0.25, T * 0.13, T * 0.22)); k.dome('gold', -hx * 0.6 + W * 0.25, 0, T * 0.22, W * 0.24, T * 0.09); return;
  }
  const r = Math.min(W * 0.92, hx * 0.5), x = -hx + r, Z = T * 0.88, n = Math.max(6, Math.min(16, Math.floor(Z / (3 * k.mr)))), cs = k.poly(ratha(r)); for (let i = 0; i < n; i++) { const t = i / n, f = t < 0.22 ? 1 : 1 - 0.62 * ((t - 0.22) / 0.78) ** 1.7, z0 = Z * t, z1 = (Z * (i + 1)) / n; k.add('wall', k.prism(k.A.keep(cs.scale([f * 0.95, f * 0.95])), z0 - EPS, z1, x)); k.add(i === 3 ? 'accent' : 'trim', k.prism(k.A.keep(cs.scale([f, f])), z1 - (z1 - z0) * 0.4, z1 + EPS, x)); }
  k.add('dome', k.cyl(x, 0, Z - EPS, Z + T * 0.045, r * 0.44)); k.add('gold', k.ball(x, 0, Z + T * 0.06, r * 0.18)); k.top(x, 0, Z + T * 0.07, T * 0.06);
  let px = x + r * 0.9; for (const [s, h] of [[0.86, 0.46], [0.66, 0.34]]) { const w = W * s, len = Math.min(w * 1.7, (hx * 1.9 - (px + hx)) * (s > 0.8 ? 0.6 : 1)); if (len < 3 * k.mf) break; const q = px + len; k.hall(px - 0.3, q, -w, w, 0, T * h * 0.52, { bay: 3, faces: 'flr', door: true }); const m = 4; for (let i = 0; i < m; i++) { const f = 1 - i / (m + 0.4), hz = (T * h * 0.48) / m; k.add(i % 2 ? 'trim' : 'dome', k.box((px + q) / 2 - (len / 2) * f, (px + q) / 2 + (len / 2) * f, -w * f, w * f, T * h * 0.52 + hz * i - EPS, T * h * 0.52 + hz * (i + 1))); } k.top((px + q) / 2, 0, T * h, T * 0.05); px = q; }
};

// ---------- Antiguidade ----------
const greek: Gen = (k) => {
  const T = k.z(k.H), hx = k.m(k.L / 2), hy = Math.max(k.m(k.B / 2), 5 * k.mf), ruin = k.st === 'ruin', zs = T * 0.09, zc = T * (k.r(0.62, 0.68)), ze = zc + T * 0.13, r = Math.max(hy * 0.075, 0.75 * k.mf);
  k.slab(hx * 1.06, hy * 1.08, 2, 2); for (let i = 0; i < 3; i++) { const e = Math.max(k.mf, k.m(0.5)) * (2 - i); k.add('stone', k.box(-hx - e, hx + e, -hy - e, hy + e, -EPS, (zs * (i + 1)) / 3)); }
  const f = Math.max(3, Math.min(k.n, Math.floor((2 * hy - 2 * r) / (3.4 * r)) + 1)), s = Math.max(4, Math.min(2 * f + 1, Math.floor((2 * hx - 2 * r) / (3.4 * r)) + 1)), X = hx - r * 1.5, Y = hy - r * 1.5; const pos: Pt[] = []; for (let i = 0; i < f; i++) for (const q of [-1, 1]) pos.push([q * X, -Y + (2 * Y * i) / (f - 1)]); for (let i = 1; i < s - 1; i++) for (const q of [-1, 1]) pos.push([-X + (2 * X * i) / (s - 1), q * Y]);
  for (const [x, y] of pos) { const broken = ruin && x < X * 0.2 && k.r() > 0.55; if (broken) k.add('trim', k.cyl(x, y, zs - EPS, zs + (zc - zs) * k.r(0.25, 0.8), r, r * 0.95)); else k.column(x, y, zs, zc, r, 'trim', true); }
  if (!ruin) { k.hall(-hx * 0.74, hx * 0.7, -hy * 0.58, hy * 0.58, zs, zc + EPS, { faces: '', door: false, cornice: false }); k.win([hx * 0.7, 0], [1, 0], 0, zs + 0.02, hy * 0.36, (zc - zs) * 0.75, { kind: 'rect' }); k.add('trim', k.box(-hx, hx, -hy, hy, zc - EPS, ze)); k.add('accent', k.ring(k.poly(k.rectPts(hx + k.d * 0.5, hy + k.d * 0.5)), k.mf * 1.2, zc + (ze - zc) * 0.42, zc + (ze - zc) * 0.82)); { const tg = k.comb(k.poly(k.rectPts(hx, hy)), Math.max(k.d * 0.8, k.mf * 0.55), k.mf * 1.0, k.mf * 1.35); if (tg) k.add('trim', k.prism(tg, zc + (ze - zc) * 0.36, zc + (ze - zc) * 0.88)); } k.cornice(k.poly(k.rectPts(hx, hy)), ze + EPS, k.mr, k.m(0.6), 'trim', 0, 0, true); k.gable('roof', -hx, hx, hy, ze, T - ze); for (const q of [-1, 1]) k.add('wall', k.onWall(k.poly([[-hy * 0.8, ze + k.mr * 0.7], [hy * 0.8, ze + k.mr * 0.7], [0, ze + (T - ze) * 0.82]]), [q * (hx + k.m(0.4)), 0], [q, 0], -k.d, k.d * 0.5)); for (const [x, y, z] of [[hx, 0, T], [hx, hy, ze], [hx, -hy, ze], [-hx, 0, T]]) k.add('gold', k.box(x - k.mf * 1.4, x, y - k.mf * 0.8 - (y > 0 ? k.mf : 0), y + k.mf * 0.8 + (y < 0 ? k.mf : 0), z - EPS * 2, z + 2.5 * k.mr)); return; }
  const th = Math.max(r * 2.2, 1.6 * k.mf); k.add('trim', k.box(X - th / 2, X + th / 2, -hy, hy, zc - EPS, ze)); for (const q of [-1, 1]) k.add('trim', k.box(X * 0.18, X, q * Y - th / 2, q * Y + th / 2, zc - EPS, ze)); k.add('trim', k.onWall(k.poly([[-hy, ze - EPS], [hy, ze - EPS], [hy * 0.1, ze + (T - ze) * 0.95], [-hy * 0.35, ze + (T - ze) * 0.68]]), [X, 0], [1, 0], -th / 2, th / 2)); for (const q of [-1, 1]) k.add('wall', k.box(-hx * 0.6, hx * 0.3, q * hy * 0.5 - th / 2, q * hy * 0.5 + th / 2, zs - EPS, zs + (zc - zs) * (q > 0 ? 0.45 : 0.62)));
};
const pyramid: Gen = (k) => {
  const T = k.z(k.H), R = Math.max(k.m(k.L / 2), 6 * k.mf);
  if (k.st === 'smooth') { k.slab(R * 1.02, R * 1.02, 6, 1); const n = Math.min(34, Math.floor(T / (1.4 * k.mr))), cap = Math.ceil(n * 0.86); for (let i = 0; i < n; i++) { const f = 1 - i / n; k.add(i >= cap ? 'trim' : 'wall', k.box(-R * f, R * f, -R * f, R * f, (T * i) / n - EPS, (T * (i + 1)) / n)); } k.win([R * (1 - 1 / n), 0], [1, 0], 0, (T * 1) / n, R * 0.07, T * 0.07, { kind: 'rect' }); return; }
  const n = Math.min(k.n, Math.floor((T * 0.8) / (3 * k.mr))), Z = T * 0.8, top = 0.36; k.slab(R * 1.12, R * 1.12, 4, 2, 'stone'); const at = (i: number) => R * (1 - (1 - top) * (i / n));
  for (let i = 0; i < n; i++) { const a = at(i), b = at(i + 1) + (a - at(i + 1)) * 0.45, z0 = (Z * i) / n, z1 = (Z * (i + 1)) / n; k.add('wall', k.hull([...k.rectPts(a, a).map((p): P3 => [p[0], p[1], z0 - EPS]), ...k.rectPts(b, b).map((p): P3 => [p[0], p[1], z1])])); k.add('trim', k.ring(k.poly(k.rectPts(b + k.d * 0.6, b + k.d * 0.6)), k.mf * 1.4, z1 - Math.max(k.mr, (z1 - z0) * 0.2), z1 + 0.02)); }
  const sides = k.st === 'four' ? DIRS : DIRS.slice(0, 1), sw = R * 0.2, ns = Math.min(40, Math.floor(Z / k.mr)); for (const d of sides) { const rot = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => k.turn(k.box(x0, x1, y0, y1, z0, z1), (Math.atan2(d[1], d[0]) * 180) / Math.PI); for (let i = 0; i < ns; i++) k.add('stone', rot(at(n) * 0.8, R * 1.1 - (R * 1.08 - at(n)) * (i / ns), -sw, sw, (Z * i) / ns - EPS, (Z * (i + 1)) / ns)); const e = Math.max(k.mf * 1.2, sw * 0.16); for (const s of [-1, 1]) k.add('trim', k.turn(k.hull([[R * 1.13, 0], [R * 1.13, k.mr * 2], [at(n) * 1.0, Z + k.mr], [at(n) * 0.9, 0]].flatMap(([x, z]) => [0, e].map((t): P3 => [x, s * (sw + t), z - EPS]))), (Math.atan2(d[1], d[0]) * 180) / Math.PI)); }
  const c = at(n) * 0.72; k.add('wall', k.box(-c, c, -c, c, Z - EPS, T * 0.94)); for (const d of DIRS) k.row([d[0] * c, d[1] * c], d, -c * 0.9, c * 0.9, d[0] === 1 ? 3 : 1, Z + 0.02, c * 0.32, T * 0.085, { kind: 'rect' }); k.cornice(k.poly(k.rectPts(c, c)), T * 0.945, T * 0.03, k.m(0.5)); k.add('accent', k.box(-c * 0.9, c * 0.9, -c * 0.3, c * 0.3, T * 0.94 - EPS, T));
};
const amphi: Gen = (k) => {
  const T = k.z(k.H), a = k.m(k.L / 2), b = k.m(k.B / 2), E = (f: number, g = 0) => k.poly(k.ngon(a * f - g, b * f - g, 96));
  if (k.st === 'half') {
    // Teatro antigo: cávea semicircular aberta para a frente, orquestra e parede de cena.
    const R = b, n = Math.max(5, Math.min(16, Math.floor(T / (1.1 * k.mr)))), cut = k.poly([[-3 * R, -3 * R], [0, -3 * R], [0, 3 * R], [-3 * R, 3 * R]]), arc = (r: number) => k.A.keep(k.poly(k.ngon(r, r, 80)).intersect(cut)), x = R * 0.35; k.plinth(k.poly([[-R + x - k.m(3), -R - k.m(3)], [R * 0.62 + x, -R - k.m(3)], [R * 0.62 + x, R + k.m(3)], [-R + x - k.m(3), R + k.m(3)]]), 2);
    for (let i = 0; i < n; i++) { const r = R * (0.34 + (0.62 * i) / n); k.add(i === Math.floor(n / 2) ? 'trim' : 'stone', k.prism(k.A.keep(arc(R).subtract(arc(r))), -EPS, (T * 0.8 * (i + 1)) / n, x)); } k.add('wall', k.prism(k.A.keep(arc(R).subtract(arc(R - Math.max(k.m(2), 1.6 * k.mf)))), -EPS, T * 0.92, x)); for (let i = 0; i < 7; i++) { const g = Math.PI / 2 + ((i + 0.5) * Math.PI) / 7, w = Math.max(k.mf, k.m(0.9)); for (let j = 0; j < n; j++) { const r = R * (0.34 + (0.62 * j) / n), r2 = r + (R * 0.62) / n; k.add('trim', k.bar([x + r * Math.cos(g), r * Math.sin(g), (T * 0.8 * (j + 0.5)) / n], [x + r2 * Math.cos(g), r2 * Math.sin(g), (T * 0.8 * (j + 0.5)) / n], w, (T * 0.8) / n + k.mr * 0.8)); } }
    k.add('road', k.prism(k.poly(k.ngon(R * 0.33, R * 0.33, 40)), -EPS, k.mr, x)); const zs = T * 0.55, sx = x + R * 0.42, sd = Math.max(R * 0.09, 2.6 * k.mf); k.add('base', k.box(x + R * 0.2, sx + sd, -R * 0.62, R * 0.62, -EPS, T * 0.09)); k.hall(sx, sx + sd, -R * 0.62, R * 0.62, 0, zs, { floors: 2, bay: 5, faces: 'fb' }); const nc = Math.min(11, Math.floor((R * 1.2) / (3.6 * k.mf))); for (let i = 0; i < nc; i++) k.column(sx - Math.max(k.m(1.2), 1.6 * k.mf), -R * 0.58 + (R * 1.16 * i) / (nc - 1), T * 0.09, k.r() > 0.3 ? zs * 0.6 : zs * 0.35, k.m(0.4)); return;
  }
  const fl = Math.max(1, Math.min(k.n, Math.floor(T / (4.2 * k.mr)))), wt = Math.max(k.m(5), 3 * k.mf); k.plinth(E(1.04), 2); k.add('wall', k.prism(k.A.keep(E(1).subtract(E(1, wt))), -EPS, T)); const fh = T / fl, cnt = Math.min(64, Math.floor((Math.PI * (a + b)) / Math.max(k.m(6.5), 4.4 * k.mf)));
  for (let i = 0; i < fl; i++) { k.around(a, b, cnt, fh * i + fh * 0.12, k.m(4), fh * 0.62, i === 3 ? 'rect' : 'arch'); const ch = Math.max(k.mr, fh * 0.07), co = Math.max(k.m(0.5), k.d); k.add('trim', k.ring(k.offset(E(1), co), wt * 0.7 + co, fh * (i + 1) + EPS - ch, fh * (i + 1) + EPS)); }
  // Pilastras no ático e suportes do velário no coroamento.
  if (fl >= 3 && Math.min(a, b) > 16 * k.mf) { const nm = Math.min(48, Math.floor(cnt * 0.75)); for (let i = 0; i < nm; i++) { const g = (2 * Math.PI * i) / nm, x = (a + k.d * 0.5) * Math.cos(g), y = (b + k.d * 0.5) * Math.sin(g), r = Math.max(k.mf * 0.55, 0.24); k.add('trim', k.cyl(x, y, T - fh * 0.9, T + Math.max(k.mr * 1.5, fh * 0.14), r, undefined, 8)); } }
  const n = Math.max(4, Math.min(14, Math.floor(T / (1.5 * k.mr)))); for (let i = 0; i < n; i++) k.add('stone', k.prism(k.A.keep(E(1, wt * 0.6).subtract(E(0.5 + (0.36 * i) / n))), -EPS, (T * 0.78 * (i + 1)) / n)); k.add('road', k.prism(E(0.52), -EPS, k.mr)); for (const d of DIRS) k.tunnel(0, -0.01, Math.max(k.m(5), 2 * k.mf), T * 0.16, d[0] ? 'x' : 'y', ['stone'], 0, (d[0] || d[1]) * (d[0] ? a : b) * 0.62, (d[0] ? a : b) * 0.2);
  // Anel externo quebrado, como nos anfiteatros que chegaram até nós.
  if (k.st === 'ruin') { const g = k.r(0.3, 1.2); k.cut('wall', k.move(k.turn(k.box(-3 * a, 3 * a, -3 * a, 0, T * (1 - 1 / fl) , T * 2), (g * 180) / Math.PI), 0, -b * 0.1)); k.cut('trim', k.move(k.turn(k.box(-3 * a, 3 * a, -3 * a, 0, T * (1 - 1 / fl), T * 2), (g * 180) / Math.PI), 0, -b * 0.1)); k.cut('glass', k.move(k.turn(k.box(-3 * a, 3 * a, -3 * a, 0, T * (1 - 1 / fl), T * 2), (g * 180) / Math.PI), 0, -b * 0.1)); }
};
const stadium: Gen = (k) => {
  const T = k.z(k.H), a = k.m(k.L / 2), b = k.m(k.B / 2), sq = k.st === 'rect' ? 4 : 2.6, pts = (f: number, g = 0): Pt[] => Array.from({ length: 88 }, (_, i): Pt => { const t = (2 * Math.PI * (i + 0.5)) / 88, c = Math.cos(t), s = Math.sin(t); return [(a * f - g) * Math.sign(c) * Math.abs(c) ** (2 / sq), (b * f - g) * Math.sign(s) * Math.abs(s) ** (2 / sq)]; }), E = (f: number, g = 0) => k.poly(pts(f, g));
  const px = a * 0.5, py = b * 0.42, zr = T * 0.74; k.plinth(E(1.05), 2); k.add('wall', k.prism(k.A.keep(E(0.98).subtract(E(0.98, Math.max(k.m(4), 2.4 * k.mf)))), -EPS, zr)); const n = Math.max(5, Math.min(14, Math.floor(zr / (1.3 * k.mr)))); for (let i = 0; i < n; i++) k.add(i === Math.floor(n * 0.5) ? 'trim' : 'accent', k.prism(k.A.keep(E(0.96).subtract(E(0.62 + (0.28 * i) / n))), -EPS, (T * 0.62 * (i + 1)) / n));
  k.add('road', k.prism(E(0.64), -EPS, k.mr * 0.6)); k.add('lawn', k.box(-px, px, -py, py, -EPS, k.mr * 1.3)); const w = k.mf * 1.05, z1 = k.mr * 1.3, ln = (x0: number, x1: number, y0: number, y1: number) => k.add('trim', k.box(x0, x1, y0, y1, z1 - EPS, z1 + k.mr * 0.7)); const ex = px * 0.93, ey = py * 0.92; for (const s of [-1, 1]) { ln(-ex, ex, s * ey - w / 2, s * ey + w / 2); ln(s * ex - w / 2, s * ex + w / 2, -ey, ey); if (px > 12 * k.mf) { ln(s * ex * 0.7 - w / 2, s * ex * 0.7 + w / 2, -ey * 0.55, ey * 0.55); for (const q of [-1, 1]) ln(Math.min(s * ex, s * ex * 0.7), Math.max(s * ex, s * ex * 0.7), q * ey * 0.55 - w / 2, q * ey * 0.55 + w / 2); } } ln(-w / 2, w / 2, -ey, ey); if (py > 6 * k.mf) k.add('trim', k.ring(k.poly(k.ngon(py * 0.26, py * 0.26, 28)), w, z1 - EPS, z1 + k.mr * 0.7));
  // Pele da fachada: painéis em leque ou trançado, e cobertura em anel.
  const m = Math.min(56, Math.floor((Math.PI * (a + b)) / Math.max(k.m(9), 4 * k.mf))), P = (t: number, f: number): Pt => { const c = Math.cos(t), s = Math.sin(t); return [a * f * Math.sign(c) * Math.abs(c) ** (2 / sq), b * f * Math.sign(s) * Math.abs(s) ** (2 / sq)]; }, rw = Math.max(k.m(1.2), 1.3 * k.mf), weave = k.st === 'weave' || k.r() > 0.6;
  for (let i = 0; i < m; i++) { const t = (2 * Math.PI * i) / m, d = (2 * Math.PI) / m, A = P(t, 0.97), rib = (u: number) => { const Bp = P(t + u, 1.0); k.add('metal', k.bar([A[0], A[1], 0], [Bp[0], Bp[1], zr + EPS], rw, rw)); }; if (weave) { rib(d); rib(-d); } else rib(0); }
  if (k.st !== 'open') { const e = Math.max(k.mr * 1.5, T * 0.04), inn = k.r(0.66, 0.74), o = pts(1.01), q = pts(inn), rr = k.A.keep(k.w.Manifold.hull([...o.map((p): P3 => [p[0], p[1], zr - EPS]), ...o.map((p): P3 => [p[0], p[1], zr + e]), ...pts(0.86).map((p): P3 => [p[0], p[1], T])])); k.add('roof', k.sub(rr, k.hull([...pts(0.94).map((p): P3 => [p[0], p[1], zr - 1]), ...pts(0.94).map((p): P3 => [p[0], p[1], zr - EPS * 0.5]), ...pts(0.8).map((p): P3 => [p[0], p[1], T - e])]), k.prism(k.poly(q), 0, 2 * T))); const nr = 24; for (let i = 0; i < nr; i++) { const g = (2 * Math.PI * i) / nr, a0 = P(g, 1.005), a1 = P(g, inn + 0.02); k.add('metal', k.bar([a0[0], a0[1], zr + e * 0.6], [a1[0], a1[1], zr + e * 0.6], Math.max(k.mf * 0.9, 0.4), Math.max(k.mr * 0.9, 0.4))); } } else for (const s of [-1, 1]) for (const q of [-1, 1]) { const p = P(Math.atan2(q, s), 1.02), r = Math.max(k.m(1), 0.9 * k.mf); k.add('metal', k.cyl(p[0], p[1], k.zb, T * 1.5, r)); k.add('trim', k.box(p[0] - r * 2.4, p[0] + r * 2.4, p[1] - r * 2.4, p[1] + r * 2.4, T * 1.42, T * 1.56)); k.ext(-Math.abs(p[0]) - r * 3, Math.abs(p[0]) + r * 3, -Math.abs(p[1]) - r * 3, Math.abs(p[1]) + r * 3); }
};
const triumphal: Gen = (k) => {
  const T = k.z(k.H), W = Math.max(k.m(k.B / 2), 5 * k.mf), D = Math.max(k.m(k.L / 2), 2.6 * k.mf), z1 = T * 0.7, za = T * 0.76; k.slab(D, W, 3, 3); k.add('wall', k.box(-D, D, -W, W, -EPS, z1)); k.add('stone', k.box(-D - k.d, D + k.d, -W - k.d, W + k.d, -EPS, T * 0.07));
  const three = k.n === 3, aw = W * (three ? 0.56 : 0.86), ah = z1 * 0.84, open = (t: number, w: number, h: number) => { k.tunnel(t, -0.02, w, h, 'x', ['wall', 'stone', 'trim', 'glass', 'gold']); const ring = k.A.keep(k.offset(k.arch(t, 0, w, h), Math.max(k.mf, k.m(0.6))).subtract(k.arch(t, -1, w, h + 1))); for (const s of [1, -1] as const) k.add('trim', k.onWall(s > 0 ? ring : k.A.keep(ring.mirror([1, 0])), [s * D, 0], [s, 0], -EPS, k.d)); };
  open(0, aw, ah); if (three) for (const s of [-1, 1]) open(s * W * 0.66, W * 0.32, ah * 0.6);
  for (const s of [1, -1] as const) { for (const t of three ? [-0.93, -0.4, 0.4, 0.93] : [-0.92, -0.56, 0.56, 0.92]) { const x = s * (D + Math.max(k.m(0.7), k.mf * 0.9)), r = Math.max(k.m(0.55), 0.7 * k.mf); k.add('stone', k.box(Math.min(s * D, x + s * r * 1.5), Math.max(s * D, x + s * r * 1.5), t * W - r * 1.5, t * W + r * 1.5, -EPS, T * 0.14)); k.column(x, t * W, T * 0.14, z1, r); k.add('trim', k.box(Math.min(s * D, x + s * r * 1.6), Math.max(s * D, x + s * r * 1.6), t * W - r * 1.7, t * W + r * 1.7, z1 - EPS, za + EPS)); } if (!three) for (const q of [-1, 1]) k.add('trim', k.onWall(k.rect(q * W * 0.74, z1 * 0.42, W * 0.2, z1 * 0.3), [s * D, 0], [s, 0], -EPS, k.d)); }
  k.add('wall', k.box(-D, D, -W, W, z1 - EPS, za)); k.cornice(k.poly(k.rectPts(D, W)), za + EPS, k.z(k.H * 0.03), k.m(0.6), 'trim', 0, 0, true); k.add('wall', k.box(-D * 0.94, D * 0.94, -W * 0.95, W * 0.95, za - EPS, T * 0.97)); for (const s of [1, -1] as const) { k.add('gold', k.onWall(k.A.keep(k.rect(0, za + T * 0.05, W * 1.1, T * 0.12).subtract(k.rect(0, za + T * 0.05 + k.mf, W * 1.1 - 2 * k.mf, T * 0.12 - 2 * k.mf))), [s * D * 0.94, 0], [s, 0], -EPS, k.d)); for (const q of [-1, 1]) k.add('trim', k.onWall(k.rect(q * W * 0.72, za + T * 0.04, W * 0.24, T * 0.13), [s * D * 0.94, 0], [s, 0], -EPS, k.d * 0.8)); } k.cornice(k.poly(k.rectPts(D * 0.94, W * 0.95)), T, T * 0.03, k.m(0.5), 'trim', 0, 0, true); for (const s of [1, -1] as const) k.row([0, s * W], [0, s], -D * 0.8, D * 0.8, 1, z1 * 0.25, D * 0.5, z1 * 0.45, { glass: null });
  if (k.st === 'quadriga') { const u = T * 0.26; for (const y of [-0.36, -0.12, 0.12, 0.36]) k.person(D * 0.2, y * W * 0.9, T - EPS, u, 'horse', 'metal'); k.person(-D * 0.35, 0, T - EPS, u * 1.25, 'torch', 'metal'); }
};
const ruins: Gen = (k) => {
  const T = k.z(k.H), hx = k.m(k.L / 2), hy = k.m(k.B / 2);
  if (k.st === 'circle') { const R = Math.min(hx, hy), n = Math.min(16, Math.floor((2 * Math.PI * R) / Math.max(k.m(5.5), 5 * k.mf))), w = Math.max(k.m(2.2), 2.1 * k.mf), t = Math.max(k.m(1.2), 1.5 * k.mf); k.plinth(k.poly(k.ngon(R * 1.25, R * 1.25, 64)), 1, 'lawn'); const st = (r: number, a: number, h: number, ww = w) => k.add('wall', k.move(k.turn(k.hull([...k.rectPts(t / 2, ww / 2).map((p): P3 => [p[0], p[1], -EPS]), ...k.rectPts(t * 0.42, ww * 0.42).map((p): P3 => [p[0], p[1], h])]), (a * 180) / Math.PI), r * Math.cos(a), r * Math.sin(a))); let prev = false; for (let i = 0; i < n; i++) { const a = (2 * Math.PI * i) / n, up = k.r() > 0.22; if (up) st(R, a, T * 0.76); if (up && prev) { const b = a - (2 * Math.PI) / n; k.add('stone', k.bar([R * Math.cos(b), R * Math.sin(b), T * 0.76 + T * 0.09], [R * Math.cos(a), R * Math.sin(a), T * 0.76 + T * 0.09], t, T * 0.19)); } prev = up; } for (let i = 0; i < 5; i++) { const a = Math.PI + (i - 2) * 0.62, r = R * 0.52, q = Math.max(k.m(2.2), 2 * k.mf) / r; for (const s of [-0.62, 0.62]) st(r, a + s * q, T * 0.92, w * 0.9); k.add('stone', k.bar([r * Math.cos(a - q), r * Math.sin(a - q), T * 1.0], [r * Math.cos(a + q), r * Math.sin(a + q), T * 1.0], t, T * 0.17)); } return; }
  k.slab(hx, hy, 3, 2, 'stone'); const th = Math.max(k.m(1.1), 1.5 * k.mf), wall = (x0: number, y0: number, x1: number, y1: number, h: number) => { const L = Math.hypot(x1 - x0, y1 - y0), n = Math.max(2, Math.min(9, Math.round(L / Math.max(k.m(3), 4 * k.mf)))); let q = h; for (let i = 0; i < n; i++) { q = Math.max(k.mr * 2, Math.min(h, q + h * k.r(-0.34, 0.3))); const p = (t: number): P3 => [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, q / 2 - EPS / 2]; k.add('wall', k.bar(p(i / n), p((i + 1) / n + (i < n - 1 ? 0.01 : 0)), th, q + EPS)); } };
  k.add('lawn', k.box(-hx * 0.97, hx * 0.97, -hy * 0.97, hy * 0.97, -EPS, k.mr * 0.8)); k.add('road', k.box(-hx * 0.97, hx, -hy * 0.09, hy * 0.09, -EPS, k.mr * 1.3));
  if (k.st === 'classic') { const n = Math.min(12, Math.floor((1.7 * hx) / Math.max(k.m(4), 4.2 * k.mf))), r = Math.max(k.m(0.55), 0.8 * k.mf), zc = T * 0.82; for (const s of [-1, 1]) { let prev = false; k.add('stone', k.box(-hx * 0.9, hx * 0.9, s * hy * 0.3 - r * 2, s * hy * 0.3 + r * 2, -EPS, T * 0.06)); for (let i = 0; i < n; i++) { const x = -hx * 0.85 + (1.7 * hx * i) / (n - 1), up = k.r() > 0.42; if (up) k.column(x, s * hy * 0.3, T * 0.06, zc, r, 'trim', true); else k.add('trim', k.cyl(x, s * hy * 0.3, 0, T * k.r(0.15, 0.55), r)); if (up && prev) k.add('trim', k.box(x - (1.7 * hx) / (n - 1) - r * 1.3, x + r * 1.3, s * hy * 0.3 - r * 1.3, s * hy * 0.3 + r * 1.3, zc - EPS, T)); prev = up; } } } else { const w = hy * 0.26; k.hall(-hx * 0.75, hx * 0.1, -w, w, 0, T * 0.55, { bay: 5, cornice: false }); k.cut('wall', k.box(-hx * 0.7, hx * 0.05, -w + th, w - th, k.mr, T * 2)); k.gable('wall', hx * 0.1 - th, hx * 0.1, w, T * 0.55, T * 0.45, 0, 0); k.tunnel(0, -0.02, w * 0.5, T * 0.34, 'x', ['wall', 'glass', 'trim'], 0.3, hx * 0.1, th * 2.4); }
  const cx = [-0.88, -0.45, -0.05, 0.4, 0.86], cy = [0.46, 0.92]; for (const s of [-1, 1]) { for (const y of cy) for (let i = 0; i < 4; i++) if (k.r() > 0.2) wall(cx[i] * hx, s * y * hy, cx[i + 1] * hx, s * y * hy, T * k.r(0.16, 0.42)); for (const x of cx) if (k.r() > 0.15) wall(x * hx, s * cy[0] * hy, x * hx, s * cy[1] * hy, T * k.r(0.16, 0.4)); }
};

// ---------- Defesa ----------
const roundTower = (k: Typ, x: number, y: number, r: number, h: number, cone: boolean) => { r = Math.max(r, 2.4 * k.mf); k.add('wall', k.cyl(x, y, k.zb, h, r * 1.08, r)); k.add('trim', k.lathe(x, y, [[r * 0.97, h - r * 0.4], [r * 1.18, h], [r * 1.18, h + k.mr]])); for (const f of [0.35, 0.68]) k.around(r * 1.01, r * 1.01, 5, h * f, k.m(0.7), h * 0.12, 'arch', x, y, 'wall', r > 4 * k.mf ? 'trim' : null); if (cone) { k.cone('roof', x, y, h + k.mr, r * 1.25, r * 2.5); k.top(x, y, h + k.mr + r * 2.5, r * 0.6); } else k.merlonRing(x, y, r * 1.18, h + k.mr); k.ext(x - r * 1.25, x + r * 1.25, y - r * 1.25, y + r * 1.25); };
const castle: Gen = (k) => {
  const T = k.z(k.H), hx = k.m(k.L / 2), hy = k.m(k.B / 2);
  if (k.st === 'tenshu') {
    const zb = T * 0.24, R = Math.min(hx, hy); k.slab(R * 1.25, R * 1.25, 4, 2, 'lawn'); k.add('stone', k.hull([...k.rectPts(R * 1.15, R * 1.05).map((p): P3 => [p[0], p[1], -EPS]), ...k.rectPts(R * 0.9, R * 0.82).map((p): P3 => [p[0], p[1], zb])])); const n = k.n; let z = zb; const u = (T * 0.72) / (n + 0.4); for (let i = 0; i < n; i++) { const f = 1 - (0.5 * i) / n, a = R * 0.84 * f, b = R * 0.76 * f; k.add('wall', k.box(-a, a, -b, b, z - EPS, z + u * 0.6 + EPS)); for (const [at, d, l] of [[[a, 0], [1, 0], b], [[-a, 0], [-1, 0], b], [[0, b], [0, 1], a], [[0, -b], [0, -1], a]] as [Pt, Pt, number][]) k.row(at, d, -l * 0.85, l * 0.85, 5 - Math.min(2, i), z + u * 0.16, k.m(0.9), u * 0.28, { kind: 'rect', frame: null }); k.flare('roof', 0, 0, z + u * 0.6, a * 1.28, b * 1.3, i === n - 1 ? u * 0.85 : u * 0.42, i < n - 1); if (i === 1) for (const s of [-1, 1]) k.add('trim', k.hull(([[0, 0.98], [-0.34, 0.62], [0.34, 0.62]] as Pt[]).flatMap(([y, q]): P3[] => [[s * a * 1.22, y * b, z + u * q], [s * a * 0.8, y * b, z + u * q]]))); z += u; } for (const s of [-1, 1]) k.add('gold', k.bar([0, s * R * 0.16, T * 0.97], [0, s * R * 0.24, T * 1.04], k.mf * 1.2, k.mf * 1.5)); return;
  }
  const cone = k.st === 'schloss', zw = T * 0.27, th = Math.max(k.m(2.4), 2 * k.mf), r = Math.min(hx, hy) * 0.17, cs = k.poly([[-hx, -hy * 0.8], [hx * 0.9, -hy], [hx, hy * 0.7], [-hx * 0.6, hy]]), p: Pt[] = [[-hx, -hy * 0.8], [hx * 0.9, -hy], [hx, hy * 0.7], [-hx * 0.6, hy]]; k.plinth(k.offset(cs, Math.max(k.m(4), 3 * k.mf), 'Round'), 3, 'lawn');
  k.add('wall', k.ring(cs, th, k.zb, zw)); p.forEach((a, i) => { const b = p[(i + 1) % 4]; k.merlons(a, b, zw, Math.max(k.mf * 1.2, k.m(0.8))); }); p.forEach(([x, y], i) => roundTower(k, x, y, r * [1.05, 0.9, 1, 1.2][i], T * [0.5, 0.42, 0.46, 0.56][i], cone)); k.add('road', k.prism(k.offset(cs, -th * 0.9), -EPS, k.mr));
  // Casa da porta voltada para a frente.
  const gx = hx * 0.95, gy = -hy * 0.15, g = Math.max(r * 0.75, 2 * k.mf); k.hall(gx - g, gx + g * 0.9, gy - g * 1.5, gy + g * 1.5, 0, zw * 1.35, { faces: '' }); k.win([gx + g * 0.9, gy], [1, 0], 0, 0.02, g * 1.2, zw * 0.72, {}); if (cone) k.roof('roof', gx, gy, g * 1.1, g * 1.6, zw * 1.35, g * 1.3); else k.merlonBox(g * 0.95, g * 1.55, zw * 1.35, gx, gy);
  const kx = -hx * 0.42, w = Math.min(hx, hy) * 0.42; k.hall(kx - w * 0.75, kx + w * 0.75, -w, w, 0, T * 0.6, { floors: 4, bay: 5 }); if (cone) { k.roof('roof', kx, 0, w * 0.82, w * 1.06, T * 0.6, w * 0.95); roundTower(k, kx + w * 0.85, w * 1.05, r * 0.62, T * 0.7, true); roundTower(k, kx - w * 0.8, -w * 1.05, r * 0.75, T * 0.8, true); } else { k.merlonBox(w * 0.75, w, T * 0.6, kx); k.hall(kx - w * 0.7, kx - w * 0.05, w * 0.3, w * 0.95, T * 0.58, T * 0.86, { floors: 2, bay: 4 }); k.merlonBox(w * 0.36, w * 0.36, T * 0.86, kx - w * 0.38, w * 0.62); }
  const lx = hx * 0.12; k.hall(kx + w * 0.75 - 0.3, lx + w * 0.95, hy * 0.18, hy * 0.18 + w * 0.6, 0, T * 0.3, { floors: 2, bay: 4.5 }); k.roof('roof', (kx + w * 0.75 + lx + w * 0.95) / 2, hy * 0.18 + w * 0.3, (lx + w * 0.2 - kx) / 2 + k.m(0.4), w * 0.34, T * 0.3, w * 0.36, 0);
};
const fortress: Gen = (k) => {
  const T = k.z(k.H), hx = k.m(k.L / 2), hy = k.m(k.B / 2), R = Math.min(hx, hy);
  if (k.st === 'star') {
    // Forte abaluartado: baluartes em ponta de lança, muralha inclinada, terrapleno e quartéis.
    const n = k.n, pts: Pt[] = [], c = R * 0.7; for (let i = 0; i < n; i++) { const a = (2 * Math.PI * i) / n + Math.PI / n, h = Math.PI / n; for (const [d, r] of [[-h * 0.42, c * Math.cos(h * 0.6)], [-h * 0.3, R * 0.86], [0, R], [h * 0.3, R * 0.86], [h * 0.42, c * Math.cos(h * 0.6)]]) pts.push([r * Math.cos(a + d), r * Math.sin(a + d)]); }
    const cs = k.poly(pts), zw = T * 0.5, slope = Math.min(R * 0.06, k.m(4)); k.plinth(k.offset(cs, Math.max(k.m(8), 3 * k.mf), 'Round'), 1, 'lawn'); for (let i = 0; i < 4; i++) k.add('wall', k.prism(k.offset(cs, (slope * (3 - i)) / 3), i ? (zw * i) / 4 - EPS : k.zb, (zw * (i + 1)) / 4)); k.add('trim', k.ring(cs, Math.max(k.m(1.6), 1.6 * k.mf), zw - EPS, zw + Math.max(k.z(1.4), 2 * k.mr))); const inner = k.poly(k.ngon(c * 0.55, c * 0.55, n)); k.add('lawn', k.prism(inner, zw * 0.42, zw * 0.52));
    const q = c * 0.3; k.hall(-q * 1.3, q * 0.1, -q * 1.2, q * 1.2, zw * 0.48, T * 0.72, { floors: 2, bay: 4.5 }); k.roof('roof', -q * 0.6, 0, q * 0.76, q * 1.26, T * 0.72, q * 0.4); pts.forEach((p, i) => { if (i % 5 === 2) { const r = Math.max(k.m(1.6), 1.3 * k.mf); k.add('trim', k.cyl(p[0] * 0.965, p[1] * 0.965, zw * 0.8, zw + T * 0.14, r)); k.dome('roof', p[0] * 0.965, p[1] * 0.965, zw + T * 0.14, r * 1.15, r * 1.1); } }); const gx = c * Math.cos(Math.PI / n) * 0.985; k.hall(gx * 0.86, gx + slope, -q * 0.32, q * 0.32, 0, zw * 1.25, { faces: '' }); k.win([gx + slope, 0], [1, 0], 0, 0.02, q * 0.3, zw * 0.75); k.top(q * 0.5, 0, zw * 0.5, T * 0.5, 'metal'); return;
  }
  const zw = T * 0.42, th = Math.max(k.m(3), 2.2 * k.mf), cs = k.poly(k.rectPts(hx, hy)); k.plinth(k.offset(cs, Math.max(k.m(5), 3 * k.mf), 'Round'), 2, 'stone'); k.add('wall', k.ring(cs, th, k.zb, zw)); const c = k.rectPts(hx, hy); c.forEach((a, i) => k.merlons(a, c[(i + 1) % 4], zw, Math.max(k.m(0.8), 1.2 * k.mf))); k.add('road', k.prism(k.offset(cs, -th * 0.9), -EPS, k.mr)); const r = R * 0.13, mid = Math.max(1, Math.round((hx / hy) * 1.2));
  for (const [x, y] of c) roundTower(k, x, y, r * 1.15, T * 0.62, k.st === 'towers'); for (const s of [-1, 1]) for (let i = 1; i <= mid; i++) roundTower(k, -hx + (2 * hx * i) / (mid + 1), s * hy, r * 0.8, T * 0.52, k.st === 'towers'); for (const s of [-1, 1]) roundTower(k, hx, s * hy * 0.24, r * 0.9, T * 0.6, k.st === 'towers'); k.hall(hx - r * 0.8, hx + r * 0.6, -hy * 0.24, hy * 0.24, 0, zw * 1.2, { faces: '' }); k.win([hx + r * 0.6, 0], [1, 0], 0, 0.02, hy * 0.2, zw * 0.8, {}); k.merlons([hx + r * 0.4, -hy * 0.2], [hx + r * 0.4, hy * 0.2], zw * 1.2, 1.2 * k.mf);
  k.hall(-hx * 0.6, -hx * 0.1, -hy * 0.4, hy * 0.4, 0, T * 0.6, { floors: 3, bay: 5 }); if (k.st === 'towers') k.roof('roof', -hx * 0.35, 0, hx * 0.27, hy * 0.42, T * 0.6, hy * 0.26); else { k.merlonBox(hx * 0.25, hy * 0.4, T * 0.6, -hx * 0.35); k.hall(-hx * 0.5, -hx * 0.24, -hy * 0.2, hy * 0.2, T * 0.58, T * 0.82, { floors: 1, bay: 4 }); k.dome('dome', -hx * 0.37, 0, T * 0.82, Math.min(hx * 0.12, hy * 0.18), T * 0.18, 'half'); }
};
const gate: Gen = (k) => {
  if (k.st === 'quadriga') {
    // Propileu dórico com cinco passagens e quadriga.
    const T = k.z(k.H), W = Math.max(k.m(k.B / 2), 8 * k.mf), D = Math.max(k.m(k.L / 2), 3 * k.mf), c = W * 0.56, zc = T * 0.68, r = Math.max(k.m(0.9), 0.8 * k.mf); k.slab(D, W, 2, 2); for (let i = 0; i < 6; i++) { const y = -c + r * 1.4 + ((2 * c - 2.8 * r) * i) / 5; k.add('wall', k.box(-D * 0.75, D * 0.75, y - r * 0.8, y + r * 0.8, -EPS, zc + EPS)); for (const s of [-1, 1]) k.column(s * (D - r * 1.4), y, 0, zc, r, 'trim', true); } k.add('trim', k.box(-D, D, -c, c, zc, zc + T * 0.09)); k.cornice(k.poly(k.rectPts(D, c)), zc + T * 0.1, k.mr, k.m(0.5)); k.add('wall', k.box(-D * 0.9, D * 0.9, -c * 0.96, c * 0.96, zc + T * 0.08, T * 0.88)); k.add('trim', k.box(-D * 0.8, D * 0.8, -c * 0.42, c * 0.42, T * 0.86, T));
    for (const s of [-1, 1]) { const y0 = s > 0 ? c : -W, y1 = s > 0 ? W : -c; k.hall(-D * 0.9, D * 0.9, y0, y1, 0, T * 0.44, { kind: 'rect', bay: 4 }); k.gable('roof', -D * 0.9, D * 0.9, (y1 - y0) / 2, T * 0.44, T * 0.12, (y0 + y1) / 2); } for (const y of [-0.27, -0.09, 0.09, 0.27]) k.person(D * 0.15, y * c, T - EPS, T * 0.24, 'horse', 'metal'); k.person(-D * 0.35, 0, T - EPS, T * 0.32, 'sword', 'metal'); return;
  }
  const T = k.z(k.H), W = Math.max(k.m(k.B / 2), 5 * k.mf), D = Math.max(k.m(k.L / 2), 3 * k.mf);
  if (k.st === 'east') { const zb = T * 0.4; k.slab(D, W, 3, 2); k.add('wall', k.hull([...k.rectPts(D, W).map((p): P3 => [p[0], p[1], -EPS]), ...k.rectPts(D * 0.92, W * 0.95).map((p): P3 => [p[0], p[1], zb])])); for (const t of k.n === 3 ? [-0.5, 0, 0.5] : [0]) k.tunnel(t * W, -0.02, W * 0.22 * (t ? 0.8 : 1), zb * (t ? 0.58 : 0.7), 'x', ['wall']); k.cornice(k.poly(k.rectPts(D * 0.92, W * 0.95)), zb + EPS, k.z(0.8), k.m(0.5)); pavilion(k, 0, D * 0.6, W * 0.68, zb, T * 0.76, T * 0.24, k.n === 3, 'accent'); return; }
  const z1 = T * 0.62, r = W * 0.28; k.slab(D, W, 3, 2); k.hall(-D, D, -W + r, W - r, 0, z1, { floors: 3, bay: 4, faces: '' }); for (const s of [1, -1] as const) k.row([s * D, 0], [s, 0], -(W - r) * 0.85, (W - r) * 0.85, 4, z1 * 0.7, k.m(1.4), z1 * 0.18); k.tunnel(0, -0.02, W * 0.52, z1 * 0.58, 'x', ['wall', 'trim', 'glass'], 0.25); const ring = k.A.keep(k.offset(k.arch(0, 0, W * 0.52, z1 * 0.58, 0.25), Math.max(k.mf, k.m(0.7))).subtract(k.arch(0, -1, W * 0.52, z1 * 0.58 + 1, 0.25))); void ring;
  if (k.st === 'classic') { for (const s of [1, -1] as const) for (const t of [-0.88, -0.6, 0.6, 0.88]) k.pilaster([s * D, 0], [s, 0], t * (W - r), 0, z1 * 0.93, k.m(1.1), 'trim', 1.6); k.hall(-D * 0.7, D * 0.7, -W * 0.4, W * 0.4, z1, T * 0.84, { bay: 4 }); k.roof('roof', 0, 0, D * 0.78, W * 0.45, T * 0.84, T * 0.13); for (const s of [-1, 1]) k.hall(-D * 1.04, D * 1.04, s > 0 ? W - r * 1.6 : -W, s > 0 ? W : -W + r * 1.6, 0, T * 0.55, { floors: 2, bay: 4 }); return; }
  k.merlonBox(D, W - r, z1); for (const s of [-1, 1]) roundTower(k, 0, s * (W - r * 0.6), Math.max(r, D * 0.7), k.st === 'cones' ? T * 0.68 : T * 0.88, k.st === 'cones');
};

// ---------- Civil ----------
const civic: Gen = (k) => {
  if (k.st === 'east') return buddhist(k);
  if (k.st === 'shells') {
    // Cascas em gomos de esfera sobre um grande embasamento, em duas fileiras.
    const T = k.z(k.H), hx = k.m(k.L / 2), W = k.m(k.B / 2), zb = T * 0.2; k.slab(hx, W, 4, 2); k.add('base', k.box(-hx, hx * 0.92, -W, W, -EPS, zb)); const s = Math.max(3, Math.min(9, Math.floor(zb / k.mr))); for (let i = 0; i < s; i++) k.add('base', k.box(-hx - Math.max(k.mf, k.m(0.8)) * (i + 1), -hx + 1, -W * 0.8, W * 0.8, -EPS, (zb * (s - i)) / (s + 0.5))); k.ext(-hx - Math.max(k.mf, k.m(0.8)) * (s + 1), hx, -W, W);
    const shell = (x: number, y: number, len: number, w: number, h: number, dir: number) => { const N = 14, rib = (f: number, sc: number): P3[] => Array.from({ length: N + 1 }, (_, i) => { const a = (Math.PI * i) / N, c = Math.cos(a), q = Math.sin(a) ** 0.72; return [x + dir * len * f, y + c * w * sc, zb - EPS + h * q * sc] as P3; }), full = k.hull([...rib(0.62, 1), ...rib(0.28, 0.86), ...rib(0, 0.42), ...rib(0.62, 1).map(([px, py, pz], i): P3 => [px + dir * len * 0.38 * Math.sin((Math.PI * i) / N) ** 1.4, py, pz])]); k.add('roof', full); const t = Math.max(1.4 * k.mf, len * 0.05), face = k.hull([...rib(0.62, 0.82).map(([px, py, pz]): P3 => [px + dir * len * 0.5, py, pz]), ...rib(0.5, 0.82)]); k.cut('roof', k.move(face, dir * t * 0.6, 0)); k.add('glass', k.and(k.move(face, -dir * t * 0.4, 0), full)); };
    for (const [y, f] of [[-W * 0.47, 1], [W * 0.47, 0.84]]) { for (const [x, l, h] of [[-0.42, 0.62, 0.62], [-0.02, 0.66, 0.8], [0.3, 0.6, 0.55]]) shell(hx * x, y, hx * l * f, W * 0.4 * f, (T - zb) * h * 1.25 * f, 1); shell(hx * -0.28, y, hx * 0.42 * f, W * 0.34 * f, (T - zb) * 0.5 * f, -1); } shell(-hx * 0.9, W * 0.9 - W * 0.22, hx * 0.2, W * 0.16, (T - zb) * 0.25, 1); return;
  }
  const T = k.z(k.H), hx = k.m(k.L / 2), W = Math.max(k.m(k.B / 2), 6 * k.mf), st = k.st, dome = st.includes('dome'), z1 = T * (dome ? 0.5 : st === 'mansard' ? 0.68 : 0.76), fl = k.n, bay = 4.2;
  if (st === 'modern') { const m = 3 + Math.round(k.r()); k.slab(hx, W, 5, 2); let z = 0; for (let i = 0; i < m; i++) { const h = (T * k.r(0.8, 1.2)) / m, a = hx * k.r(0.55, 0.88), b = W * k.r(0.6, 0.92), x = (hx - a) * k.r(-0.8, 0.8), y = (W - b) * k.r(-0.8, 0.8); k.add('glass', k.box(x - a * 0.92, x + a * 0.92, y - b * 0.92, y + b * 0.92, z - EPS, z + h * 0.42 + EPS)); k.add(i % 2 ? 'accent' : 'wall', k.box(x - a, x + a, y - b, y + b, z + h * 0.38, z + h)); k.add('wall', k.box(x - a * 0.35, x + a * 0.35, y - b * 0.95, y + b * 0.95, z - EPS, z + h * 0.5)); const c = Math.min(22, Math.floor((2 * b) / (3.4 * k.mf))); for (let j = 0; j < c; j++) k.add('trim', k.box(x + a - k.mf, x + a + k.d * 0.8, y - b + ((2 * b) * (j + 0.3)) / c, y - b + ((2 * b) * (j + 0.3)) / c + k.mf, z, z + h)); z += h; } return; }
  k.slab(hx * 1.02, W, 4, 3); const wing = W * 0.24, cen = W * 0.3, back = -hx * (st === 'u' || st === 'mansard' ? 0.5 : 0.92), body = st === 'u' || st === 'mansard' ? hx * 0.36 : hx * 0.82, o = { floors: fl, bay, kind: 'rect' as WinKind, hood: 'gable' as const };
  const cap = (x0: number, x1: number, y0: number, y1: number, z: number, big = false) => { const a = (x1 - x0) / 2, b = (y1 - y0) / 2, x = (x0 + x1) / 2, y = (y0 + y1) / 2, h = Math.min((T - z) * (big ? 1 : 0.72), Math.min(a, b) * 0.8); if (st === 'mansard') { k.add('roof', k.hull([...k.rectPts(a, b, x, y).map((p): P3 => [p[0], p[1], z - EPS]), ...k.rectPts(a * 0.86, b - a * 0.14, x, y).map((p): P3 => [p[0], p[1], z + h * 0.72]), ...k.rectPts(a * 0.4, b - a * 0.6, x, y).map((p): P3 => [p[0], p[1], z + h])])); for (const s of [-1, 1]) { const n = Math.floor(b / (2.6 * k.mf + k.m(1.4))); for (let i = 0; i < n; i++) { const t = y - b * 0.85 + (b * 1.7 * (i + 0.5)) / n, u = Math.max(k.m(0.7), 0.9 * k.mf); k.add('trim', k.box(Math.min(x + s * a * 0.55, x + s * a * 0.98), Math.max(x + s * a * 0.55, x + s * a * 0.98), t - u, t + u, z, z + h * 0.45)); } } } else if (st === 'balustrade') { k.balustrade([[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]].map((p): P3 => [p[0] + Math.sign(x - p[0]) * k.mf, p[1] + Math.sign(y - p[1]) * k.mf, z]), k.z(1.3), { panel: 'trim' }); k.roof('roof', x, y, a * 0.86, b * 0.94, z, h * 0.5); } else k.roof('roof', x, y, a + k.m(0.4), b + k.m(0.4), z, h); };
  k.hall(back, body, -W, W, 0, z1, { ...o, pil: fl > 1 && k.r() > 0.4 }); cap(back, body, -W, W, z1); const fr = Math.max(body + k.m(2.2), body + 2 * k.mf); if (st === 'u' || st === 'mansard') for (const s of [-1, 1]) { const y0 = s > 0 ? W - wing : -W, y1 = s > 0 ? W : -W + wing; k.hall(back - k.m(1), hx * 0.86, y0, y1, 0, z1 * 1.04, o); cap(back - k.m(1), hx * 0.86, y0, y1, z1 * 1.04, true); }
  // Corpo central com pórtico e frontão.
  const zc = z1 * 1.08; k.hall(body - 0.5, fr, -cen, cen, 0, zc, { ...o, faces: 'f', door: true }); const n = Math.max(4, Math.min(8, Math.floor((2 * cen) / Math.max(k.m(3), 3.6 * k.mf)) + 1)), r = Math.max(k.m(0.55), 0.75 * k.mf), X = fr + Math.max(k.m(2.6), 2.4 * k.mf), z0 = st === 'temple' ? 0 : fl > 1 && z1 / fl > 5 * k.mr ? zc / fl : 0; if (z0) { k.add('stone', k.box(fr - 0.3, X + r * 1.8, -cen, cen, -EPS, z0)); k.row([X + r * 1.8, 0], [1, 0], -cen * 0.95, cen * 0.95, 3, 0.02, k.m(2.2), z0 * 0.72, { wall: 'stone' }); }
  for (let i = 0; i < n; i++) k.column(X, -cen + r * 1.6 + ((2 * cen - 3.2 * r) * i) / (n - 1), z0, zc * 0.92, r, 'trim', true); k.add('trim', k.box(fr - 0.3, X + r * 1.6, -cen, cen, zc * 0.92 - EPS, zc)); k.gable('trim', fr - 0.5, X + r * 1.6, cen, zc, cen * 0.42, 0, 0.2); k.add('accent', k.onWall(k.poly([[-cen * 0.72, zc + cen * 0.05], [cen * 0.72, zc + cen * 0.05], [0, zc + cen * 0.33]]), [X + r * 1.6 + k.m(0.2), 0], [1, 0], -EPS * 2, k.d * 0.6)); const pd = Math.max(X + r * 2, 0), sr = Math.max(k.mf * 1.2, k.m(0.5)); k.plinth(k.poly([[0, -cen * 1.12], [pd + sr * 2, -cen * 1.12], [pd + sr * 2, cen * 1.12], [0, cen * 1.12]]), 3); k.ext(-hx, pd + sr * 5, -W, W);
  if (dome) { const R = Math.min(cen * 0.95, (body - back) * 0.42), x = (body + back) / 2 + (body - back) * 0.1, zd = z1 * 1.16, dh = T * 0.12; k.add('wall', k.box(x - R * 1.12, x + R * 1.12, -R * 1.12, R * 1.12, z1 - EPS, zd)); k.cornice(k.poly(k.rectPts(R * 1.12, R * 1.12, x)), zd + EPS, k.mr, k.m(0.4)); k.add('drum', k.cyl(x, 0, zd - EPS, zd + dh, R * 0.9)); k.around(R * 0.9, R * 0.9, 14, zd + dh * 0.15, R * 0.16, dh * 0.6, 'arch', x, 0, 'drum'); k.add('trim', k.cyl(x, 0, zd + dh - k.mr, zd + dh + EPS, R)); k.dome('dome', x, 0, zd + dh, R * 0.94, T * 0.2, 'half'); k.add('trim', k.cyl(x, 0, zd + dh + T * 0.19, zd + dh + T * 0.25, Math.max(R * 0.16, k.mf))); }
  else if (st === 'theatre') { const a = (body - back) * 0.28; k.hall(back + a * 0.4, back + a * 2.2, -W * 0.62, W * 0.62, z1 - 0.2, T * 0.98, { faces: '', bay }); k.roof('roof', back + a * 1.3, 0, a * 0.94, W * 0.64, T * 0.98, T * 0.09); }
};
const station: Gen = (k) => {
  const T = k.z(k.H), hx = k.m(k.L / 2), W = Math.max(k.m(k.B / 2), 7 * k.mf), z1 = T * 0.44, fx = hx * 0.3; k.slab(hx, W, 4, 2); k.hall(fx, hx, -W, W, 0, z1, { floors: 2, bay: 5, pil: true }); k.roof('roof', (fx + hx) / 2, 0, (hx - fx) / 2, W, z1, T * 0.1);
  // Gare: abóbada de ferro e vidro atrás do edifício.
  const vault = (y: number, r: number, h: number, zs: number) => { const arc = (q: number, e: number): Pt[] => Array.from({ length: 17 }, (_, i): Pt => [y + q * Math.cos((i * Math.PI) / 16), zs + (h + e) * Math.sin((i * Math.PI) / 16)]), ex = (p: Pt[], a: number, b: number) => k.hull(p.flatMap(([t, z]): P3[] => [[a, t, z], [b, t, z]])); k.add('glass', ex([[y - r, zs - EPS], [y + r, zs - EPS], ...arc(r, 0)], -hx, fx + EPS)); k.add('stone', k.box(-hx, fx + EPS, y - r, y + r, -EPS, zs)); const n = Math.min(14, Math.floor((fx + hx) / Math.max(k.m(8), 4 * k.mf))); for (let i = 0; i <= n; i++) { const x = -hx + ((fx + hx - 1.3 * k.mf) * i) / n; k.add('metal', ex([[y - r - k.d, zs - k.mr], [y + r + k.d, zs - k.mr], ...arc(r + k.d, k.d)], x, x + 1.3 * k.mf)); } k.add('roof', ex([[y - r * 0.3, zs + h * 0.9], [y + r * 0.3, zs + h * 0.9], [y - r * 0.24, zs + h * 1.12], [y + r * 0.24, zs + h * 1.12]], -hx, fx + EPS)); };
  if (k.n > 1) for (const s of [-1, 1]) vault(s * W * 0.47, W * 0.44, T * 0.3, z1 * 0.5); else vault(0, W * 0.86, T * 0.42, z1 * 0.5);
  const c = W * 0.26, f = hx + k.d * 3; k.hall(hx * 0.6, f, -c, c, 0, z1 * 1.35, { faces: '' }); k.win([f, 0], [1, 0], 0, 0.02, c * 1.3, z1 * 1.0, { hood: true }); k.gable('wall', hx * 0.6, f, c, z1 * 1.35, c * 0.4, 0, 0); if (k.st === 'tower') { const r = c * 0.62, y = -W * 0.72; k.hall(hx - 2 * r, hx + k.d, y - r, y + r, 0, T * 0.8, { floors: 5, bay: (2 * r) / k.S / 1.2 }); clockFace(k, [hx + k.d, y], [1, 0], T * 0.71, r * 0.62); k.roof('roof', hx - r, y, r * 1.1, r * 1.1, T * 0.8, T * 0.2); k.top(hx - r, y, T, T * 0.05); } else { clockFace(k, [f, 0], [1, 0], z1 * 1.2, c * 0.24); for (const s of [-1, 1]) { k.hall(hx * 0.72, hx + k.d, s * W * 0.86 - c * 0.4, s * W * 0.86 + c * 0.4, 0, z1 * 1.25, { floors: 3, bay: 4 }); k.dome('dome', hx * 0.86, s * W * 0.86, z1 * 1.25, Math.min(c * 0.4, hx * 0.14), T * 0.16, 'half'); } }
};
const market: Gen = (k) => {
  const T = k.z(k.H), hx = k.m(k.L / 2), W = Math.max(k.m(k.B / 2), 6 * k.mf), z1 = T * 0.38, nave = W * 0.44; k.slab(hx, W, 3, 2); k.hall(-hx, hx * 0.94, -W, W, 0, z1, { bay: 4.5, wh: 0.62, pil: true }); for (const s of [-1, 1]) k.add('roof', k.hull([-hx, hx * 0.94].flatMap((x): P3[] => [[x, s * W, z1 - EPS], [x, s * W, z1 + 0.05], [x, s * nave * 0.8, z1 - EPS], [x, s * nave * 0.8, z1 + T * 0.14]]))); k.hall(-hx, hx * 0.94, -nave, nave, z1, T * 0.66, { bay: 3, key: 'metal', wh: 0.6, kind: 'rect', faces: 'lr' }); k.gable('roof', -hx, hx * 0.94, nave, T * 0.66, T * 0.2); k.add('glass', k.box(-hx * 0.8, hx * 0.75, -nave * 0.22, nave * 0.22, T * 0.76, T * 0.9)); k.roof('roof', -hx * 0.025, 0, hx * 0.8, nave * 0.3, T * 0.9, T * 0.07, 0);
  const f = hx + k.d; k.add('wall', k.box(hx * 0.9, hx, -nave * 1.12, nave * 1.12, -EPS, T * 0.68)); k.gable('wall', hx * 0.9, hx, nave * 1.12, T * 0.68, T * 0.24, 0, 0); k.win([hx, 0], [1, 0], 0, 0.02, nave * 1.05, T * 0.56, {}); k.cornice(k.poly([[hx * 0.9, -nave * 1.12], [hx, -nave * 1.12], [hx, nave * 1.12], [hx * 0.9, nave * 1.12]]), T * 0.68 + EPS, k.mr, k.m(0.4)); clockFace(k, [hx, 0], [1, 0], T * 0.77, nave * 0.17); void f; if (k.n > 1) for (const s of [-1, 1]) { const r = nave * 0.24, y = s * nave * 1.2; k.hall(hx - 2 * r, hx + k.d, y - r, y + r, 0, T * 0.84, { floors: 3, bay: (2 * r) / k.S }); k.roof('roof', hx - r, y, r * 1.08, r * 1.08, T * 0.84, T * 0.16); }
};
const statue: Gen = (k) => {
  const T = k.z(k.H), R = Math.max(k.m(k.L / 2), 4 * k.mf), ped = k.st === 'horse' ? 0.42 : k.st === 'seated' ? 0.22 : k.st === 'torch' ? 0.48 : k.st === 'open' ? 0.24 : 0.34, zp = T * ped, horse = k.st === 'horse'; k.slab(R, R, 1.5, 3);
  if (k.st === 'seated') {
    k.add('stone', k.cyl(0, 0, -EPS, zp * 0.58, R * 0.88, R * 0.82), k.cyl(0, 0, zp * 0.54, zp * 0.68, R * 0.78));
    const n = 16; for (let i = 0; i < n; i++) { const g = (2 * Math.PI * i) / n; k.add('gold', k.ball(R * 0.72 * Math.cos(g), R * 0.72 * Math.sin(g), zp * 0.66, R * 0.16, 0.85)); }
    k.add('gold', k.cyl(0, 0, zp * 0.42, zp + EPS, R * 0.68));
    k.person(0, 0, zp, (T - zp) * 0.98, 'seated', 'metal'); return;
  }
  if (k.st === 'open') {
    // Pedestal Art Déco escalonado do Cristo Redentor, com mirante e capela na base.
    k.add('stone', k.cyl(0, 0, -EPS, zp * 0.22, R * 0.98, R * 0.94, 16));
    k.add('wall', k.box(-R * 0.58, R * 0.58, -R * 0.58, R * 0.58, zp * 0.2 - EPS, zp * 0.88));
    k.add('trim', k.box(-R * 0.64, R * 0.64, -R * 0.64, R * 0.64, zp * 0.82, zp + EPS));
    k.win([R * 0.58, 0], [1, 0], 0, zp * 0.22, Math.max(R * 0.34, 1.4 * k.mf), zp * 0.46, { kind: 'arch', glass: 'glass', frame: 'trim' });
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) k.add('trim', k.box(sx * R * 0.52 - k.d * 0.9, sx * R * 0.52 + k.d * 0.9, sy * R * 0.52 - k.d * 0.9, sy * R * 0.52 + k.d * 0.9, zp * 0.2, zp * 0.9));
    k.person(0, 0, zp, (T - zp) * 1.0, 'open', 'metal');
    k.ext(-R, R, -(T - zp) * 0.54, (T - zp) * 0.54); return;
  }
  if (k.st === 'torch') {
    // Fort Wood em estrela de 11 pontas + pedestal clássico com colunata e balcão.
    const pts: Pt[] = []; for (let i = 0; i < 22; i++) { const a = (2 * Math.PI * i) / 22, r = i % 2 ? R * 0.78 : R * 1.02; pts.push([r * Math.cos(a), r * Math.sin(a)]); }
    k.add('stone', k.prism(k.poly(pts), -EPS, zp * 0.26));
    k.add('trim', k.ring(k.poly(pts), Math.max(k.mf * 1.2, R * 0.08), zp * 0.24, zp * 0.3));
    const a = R * 0.44;
    k.add('wall', k.box(-a * 1.15, a * 1.15, -a * 1.15, a * 1.15, zp * 0.26 - EPS, zp * 0.42));
    k.add('wall', k.box(-a, a, -a, a, zp * 0.4 - EPS, zp * 0.88));
    for (const d of DIRS) {
      const at: Pt = [d[0] * a, d[1] * a];
      for (const s of [-0.72, -0.24, 0.24, 0.72]) k.pilaster(at, d, s * a, zp * 0.42, zp * 0.78, Math.max(k.mf, a * 0.14), 'trim', 1.3);
      k.row(at, d, -a * 0.68, a * 0.68, 3, zp * 0.74, a * 0.22, zp * 0.11, { kind: 'rect', glass: 'glass', frame: 'trim' });
    }
    k.cornice(k.poly(k.rectPts(a, a)), zp * 0.92, zp * 0.08, k.m(0.4), 'trim', 0, 0, true);
    k.add('wall', k.box(-a * 0.82, a * 0.82, -a * 0.82, a * 0.82, zp * 0.9 - EPS, zp + EPS));
    k.person(0, 0, zp, (T - zp) * 0.82, 'torch', 'metal');
    k.ext(-R * 1.05, R * 1.05, -R * 1.05, R * 1.05); return;
  }
  k.add('stone', k.box(-R * 0.86, R * 0.86, -R * 0.86, R * 0.86, -EPS, zp * 0.16)); const a = horse ? R * 0.78 : R * 0.56, b = horse ? R * 0.4 : R * 0.56;
  k.add('wall', k.hull([...k.rectPts(a * 1.1, b * 1.1).map((p): P3 => [p[0], p[1], zp * 0.14]), ...k.rectPts(a, b).map((p): P3 => [p[0], p[1], zp * 0.92])])); k.cornice(k.poly(k.rectPts(a, b)), zp + EPS, zp * 0.1, k.m(0.3), 'trim', 0, 0, true); k.cornice(k.poly(k.rectPts(a * 1.08, b * 1.08)), zp * 0.26, zp * 0.08, k.m(0.2)); for (const d of DIRS) { const at: Pt = [d[0] * a * 1.03, d[1] * b * 1.03], w = d[0] ? b : a; k.add('gold', k.onWall(k.rect(0, zp * 0.38, w * 1.1, zp * 0.36), at, d, -Math.max(EPS, a * 0.06), k.d)); }
  k.person(0, 0, zp, horse ? Math.max(T - zp, 12 * k.mf) : T - zp, horse ? 'horse' : k.st, 'metal');
};

export const GENERATORS: Record<Typology, Gen> = {
  cable_bridge: cable, suspension_bridge: suspension, arch_bridge: archBridge, lighthouse, windmill, triumphal_arch: triumphal, pyramid, pagoda, amphitheatre: amphi, stadium, greek_temple: greek, hindu_temple: hindu, shrine, buddhist_temple: buddhist, mosque, synagogue, mausoleum, castle, fortress, gate, clock_tower: clockTower, tower, skyscraper, cathedral: church, monastery, church, theatre: civic, palace: civic, station, museum: civic, statue, obelisk, market, ruins, lattice_tower: lattice,
};
export function buildTypology(w: Wasm, g: Design, o: BuildOpts): BuiltMonument {
  const k = new Typ(w, o, g);
  try { GENERATORS[g.type as Typology](k); return k.end(); } finally { k.A.dispose(); }
}
export type { Manifold };
