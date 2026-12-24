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

/** Embutimento entre peças: garante contato em área, nunca só por aresta. */
export const EPS = 0.12;
export type P3 = [number, number, number];
export type WinKind = 'arch' | 'rect' | 'round' | 'lunette';
export interface WinOpts { kind?: WinKind; hood?: boolean | 'gable'; balcony?: boolean; frame?: PartKey | null; glass?: PartKey | null; wall?: PartKey }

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

  /**
   * Janela completa: rebaixo na parede, vidro escuro no fundo e moldura em relevo; frontão e sacada opcionais.
   * `wd` × `h` é o vão; tudo o que a escala deixaria mais fino que o bico é engrossado.
   */
  win(at: Pt, n: Pt, t: number, z: number, wd: number, h: number, q: WinOpts = {}) {
    const { kind = 'arch', frame = 'trim', glass = 'glass', wall = 'wall' } = q, d = this.d, fr = Math.max(this.mf, Math.min(0.32 * this.S, wd * 0.35));
    wd = Math.max(wd, this.mf); h = Math.max(h, this.mr);
    const cs = kind === 'round' ? this.disc(t, z + h / 2, Math.min(wd, h) / 2) : kind === 'rect' ? this.rect(t, z, wd, h) : this.arch(t, z, wd, h);
    this.bays++;
    this.cut(wall, this.onWall(cs, at, n, glass ? -2 * d : -d, 1.5 * d));
    if (glass) this.add(glass, this.onWall(this.offset(cs, 0.05), at, n, -2 * d - 0.05, -d));
    if (frame) this.add(frame, this.onWall(this.A.keep(this.offset(cs, fr).subtract(cs)), at, n, -d - EPS, d));
    if (q.hood) {
      const w2 = wd / 2 + fr * 1.8, zt = z + h + fr, hh = Math.max(this.mr, 0.45 * this.V);
      this.add(frame ?? 'trim', this.onWall(q.hood === 'gable' ? this.poly([[t - w2, zt], [t + w2, zt], [t + w2, zt + hh * 0.6], [t, zt + hh * 0.6 + w2 * 0.55], [t - w2, zt + hh * 0.6]]) : this.rect(t, zt, 2 * w2, hh), at, n, -EPS, d * 1.6));
    }
    if (q.balcony) this.add('glass', this.onWall(this.rect(t, z - Math.max(this.mr, 0.25 * this.V), wd + 2.4 * fr, Math.max(2 * this.mr, 1.05 * this.V)), at, n, -EPS, Math.max(d * 1.5, 0.6 * this.S)));
  }
  /** Fileira de `n` janelas iguais entre t0 e t1; reduz a quantidade quando não caberiam com molduras imprimíveis. */
  row(at: Pt, n: Pt, t0: number, t1: number, count: number, z: number, wd: number, h: number, q: WinOpts = {}) {
    const L = t1 - t0, k = Math.max(0, Math.min(count, Math.floor(L / (Math.max(wd, this.mf) + 3.2 * this.mf)))), step = L / Math.max(1, k);
    for (let i = 0; i < k; i++) this.win(at, n, t0 + step * (i + 0.5), z, wd, h, q);
    return k;
  }
  /** Faixa horizontal (cornija) em volta de uma planta. */
  cornice(cs: CrossSection, zTop: number, h: number, out: number, key: PartKey = 'trim', x = 0, y = 0) { const o = Math.max(out, this.d), hh = Math.max(h, this.mr); this.add(key, this.prism(this.offset(cs, o), zTop - hh, zTop, x, y)); }
  pilaster(at: Pt, n: Pt, t: number, z0: number, z1: number, wd: number, key: PartKey = 'trim', k = 1) { this.add(key, this.onWall(this.rect(t, z0, Math.max(wd, this.mf * 1.2), z1 - z0), at, n, -EPS, this.d * k)); }
  /** Coluna com base e capitel mais largos que o fuste. */
  column(x: number, y: number, z0: number, z1: number, r: number, key: PartKey = 'trim', sq = false, corinthian = false) {
    const R = Math.max(r, this.mf * 0.6), c = Math.max(this.mr, R * 0.7), q = R * 1.32;
    this.add(key, this.cyl(x, y, z0 - EPS, z1 + EPS, R, R * 0.9));
    if (corinthian && z1 - z0 > 8 * this.mr) { // sino que se abre até o ábaco quadrado, com colar embaixo
      const h = Math.max(2.4 * this.mr, R * 2.1), e = q * 1.12;
      this.add(key, this.box(x - q, x + q, y - q, y + q, z0 - EPS, z0 + c), this.cyl(x, y, z1 - h, z1 - h * 0.86, R * 1.18), this.cyl(x, y, z1 - h * 0.87, z1 - c * 0.5, R * 0.92, e), this.box(x - e, x + e, y - e, y + e, z1 - c * 0.6, z1 + EPS));
    } else if (z1 - z0 > 5 * this.mr) for (const [a, b] of [[z0 - EPS, z0 + c], [z1 - c, z1 + EPS]]) this.add(key, sq || q < 0.5 ? this.box(x - q, x + q, y - q, y + q, a, b) : this.cyl(x, y, a, b, q));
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
    const m = this.hull(pts); this.add(key, m); return m;
  }
  /** Escadaria reta que desce de x0 para +x. */
  stairs(key: PartKey, x0: number, y: number, hw: number, rise: number, zb: number, o: { run?: number; flare?: number; max?: number } = {}) {
    const n = Math.max(2, Math.min(o.max ?? 14, Math.floor(rise / this.mr))), run = Math.max((o.run ?? 0.42) * this.S, this.mf), fl = o.flare ?? 1;
    for (let i = 0; i < n; i++) { const f = hw * (1 + ((fl - 1) * (i + 1)) / n); this.add(key, this.box(x0 - 0.4, x0 + run * (i + 1), y - f, y + f, zb, (-rise * (i + 1)) / (n + 0.6))); }
    return x0 + run * n;
  }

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
