import type { CrossSection, Manifold } from 'manifold-3d';
import { Arena, type Wasm } from '../solids';
import type { Pt } from '../types';
import type { MonumentSpec, PaletteKey, RoofType } from './spec';

export interface BuildOpts {
  /** mm por metro, na horizontal e na vertical. */
  sx: number; sz: number;
  minFeature: number; minRelief: number;
  /** Altura do piso do monumento acima do pé da escada e profundidade total do embasamento (mm). */
  podiumMm: number; belowMm: number;
}
export interface MonumentPart { key: PaletteKey; solid: Manifold }
export interface BuiltMonument { parts: MonumentPart[]; /** Extensão ocupada (mm), no referencial local. */ box: { x0: number; x1: number; y0: number; y1: number }; bays: number }

/** Onde duas peças se cruzam, fica a cor que vem primeiro. */
const PRIORITY: PaletteKey[] = ['domeDetail', 'trim', 'domeAccent', 'dome', 'drum', 'wall', 'roof', 'base'];
const EPS = 0.12; // embutimento entre peças: garante contato em área, nunca só por aresta

/**
 * Constrói o monumento em mm com o piso em z = 0, frente em +x. Tudo sai de operações booleanas entre sólidos fechados;
 * o que na escala ficaria mais fino que o bico é engrossado ou reduzido em número, nunca omitido em silêncio.
 */
export function buildMonument(w: Wasm, s: MonumentSpec, o: BuildOpts): BuiltMonument {
  const A = new Arena(), { sx: S, sz: V, minFeature: mf } = o, M = w.Manifold;
  const solids: Record<string, Manifold[]> = {}, cuts: Manifold[] = [];
  const add = (k: PaletteKey, m: Manifold) => { (solids[k] ??= []).push(A.keep(m)); };
  const thick = Math.max(mf, 0.3), relief = Math.max(0.18, Math.min(0.3, mf * 0.5)), lay = Math.max(0.2, o.minRelief * 0.6);
  let bayCount = 0;
  try {
    const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => A.keep(M.cube([x1 - x0, y1 - y0, z1 - z0])).translate(x0, y0, z0);
    const cyl = (x: number, y: number, z0: number, z1: number, r0: number, r1 = r0, n = 0) => A.keep(M.cylinder(z1 - z0, r0, r1, n || (r0 > 2 ? 48 : r0 > 0.6 ? 24 : 12))).translate(x, y, z0);
    /** Extruda uma figura (t, z) desenhada na parede: `at` = origem, `n` = normal externa, de d0 a d1 ao longo dela. */
    const onWall = (cs: CrossSection, at: Pt, n: Pt, d0: number, d1: number) => {
      const e = A.keep(A.keep(cs.extrude(d1 - d0)).translate(0, 0, d0));
      return e.transform([-n[1], n[0], 0, 0, 0, 0, 1, 0, n[0], n[1], 0, 0, at[0], at[1], 0, 1]);
    };
    const poly = (p: Pt[]) => A.keep(w.CrossSection.nonZero([p]));
    const rect = (t: number, z0: number, wd: number, h: number) => poly([[t - wd / 2, z0], [t + wd / 2, z0], [t + wd / 2, z0 + h], [t - wd / 2, z0 + h]]);
    const arch = (t: number, z0: number, wd: number, h: number) => {
      const r = wd / 2, k = Math.max(0, h - r), p: Pt[] = [[t - r, z0], [t + r, z0]];
      for (let i = 0; i <= 10; i++) p.push([t + r * Math.cos((Math.PI * i) / 10), z0 + k + Math.min(r, h) * Math.sin((Math.PI * i) / 10)]);
      return poly(p);
    };
    const ngon = (rx: number, ry: number, n: number, k = 1): Pt[] => Array.from({ length: n }, (_, i): Pt => [k * rx * Math.cos((2 * Math.PI * (i + 0.5)) / n), k * ry * Math.sin((2 * Math.PI * (i + 0.5)) / n)]);

    // ---------- Fachadas ----------
    const minPitch = mf + 2 * thick + mf;
    const opening = (at: Pt, n: Pt, t: number, z: number, wd: number, h: number, round: boolean) => {
      const shape = round ? A.keep(A.keep(w.CrossSection.circle(Math.min(wd, h) / 2, 16)).translate([t, z + h / 2])) : s.windows === 'arched' && h > wd * 1.05 ? arch(t, z, wd, h) : rect(t, z, wd, h);
      cuts.push(A.keep(onWall(shape, at, n, -Math.max(0.3 * S, 0.35), 1)));
      const ring = A.keep(A.keep(shape.offset(thick * 0.8, 'Miter', 2)).subtract(shape));
      add('trim', onWall(ring, at, n, -EPS - 0.1, relief));
    };
    /** Vãos de uma parede p→q (sentido anti-horário). `gap` = faixa central ocupada pelo pórtico. */
    const facade = (p: Pt, q: Pt, z0: number, H: number, floors: number, bays: number, gap = 0) => {
      const L = Math.hypot(q[0] - p[0], q[1] - p[1]), d: Pt = [(q[0] - p[0]) / L, (q[1] - p[1]) / L], n: Pt = [d[1], -d[0]], mid: Pt = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      const nf = Math.max(1, Math.min(floors, Math.floor(H / Math.max(1.3, 3.2 * lay)))), fh = H / nf, pil = Math.max(0.8 * S, thick), usable = L - 2 * pil;
      const nb = Math.min(bays, Math.floor(usable / minPitch));
      if (s.pilasters) for (const t of [-L / 2 + pil / 2, L / 2 - pil / 2]) add('trim', onWall(rect(t, z0, pil, H), mid, n, -EPS, relief * 1.35));
      if (nb < 1 || s.windows === 'none') return;
      const pitch = usable / nb, wd = Math.max(mf, Math.min(pitch - 2 * thick - mf, pitch * 0.42, 2 * S));
      for (let i = 0; i < nb; i++) {
        const t = -usable / 2 + pitch * (i + 0.5);
        if (gap > 0 && Math.abs(t) < gap / 2 + wd / 2 + thick) continue;
        bayCount++;
        for (let f = 0; f < nf; f++) {
          const oculus = s.attic && f === nf - 1 && nf > 1;
          opening(mid, n, t, z0 + fh * (f + (oculus ? 0.28 : 0.2)), oculus ? Math.max(wd, mf * 1.4) : wd, fh * (oculus ? 0.42 : 0.56), oculus);
        }
      }
    };
    const walls = (ring: Pt[], x: number, y: number, z0: number, H: number, floors: number, bays: (i: number) => number, gap: (i: number) => number = () => 0) =>
      ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; facade([p[0] + x, p[1] + y], [q[0] + x, q[1] + y], z0, H, floors, bays(i), gap(i)); });
    /** Cobertura sobre a planta (caixa hx × hy ou elipse), de z0 a z0 + h, com beiral recuado. */
    const cover = (type: RoofType, round: boolean, x: number, y: number, hx: number, hy: number, z0: number, h: number, key: PaletteKey) => {
      if (type === 'flat' || h < lay) return;
      const pts: [number, number, number][] = [], low = z0 - EPS;
      if (type === 'dome') { add(key, A.keep(A.keep(M.sphere(1, 40)).scale([hx, hy, h])).trimByPlane([0, 0, 1], 0).translate(x, y, low)); return; }
      for (const [a, b] of round ? ngon(hx, hy, 32) : ([[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]] as Pt[])) pts.push([x + a, y + b, low]);
      const alongX = hx >= hy, L = Math.max(hx, hy), k = round || type === 'pyramidal' ? 0 : type === 'gabled' ? L : L - Math.min(hx, hy) * 0.85;
      if (k < 0.05) pts.push([x, y, z0 + h]); else for (const e of [-k, k]) pts.push(alongX ? [x + e, y, z0 + h] : [x, y + e, z0 + h]);
      add(key, M.hull(pts));
    };
    const cornice = (cs: CrossSection, z: number, h: number, out: number, x = 0, y = 0) => add('trim', A.keep(A.keep(cs.offset(out, 'Miter', 2)).extrude(h)).translate(x, y, z - h + EPS));

    // ---------- Corpo ----------
    const D = s.depthM * S, W = s.widthM * S, H = Math.max(s.wallHeightM * V, 1.2), por = s.portico, Pd = por ? Math.max(por.depthM * S, 3 * thick) : 0;
    const cx = -Pd / 2, hx = D / 2, hy = W / 2, ell = s.plan === 'ellipse';
    const nEll = Math.max(12, Math.min(80, 2 * (s.frontBays + s.sideBays), Math.floor((Math.PI * (hx + hy)) / Math.max(minPitch + 2 * thick, 1.8))));
    const ring: Pt[] = ell ? ngon(hx, hy, nEll) : [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]];
    const plan = poly(ring), out = Math.max(0.35 * S, 0.3), band = Math.max(0.45 * V, lay * 1.4);
    let wall = A.keep(A.keep(plan.extrude(H + 0.4)).translate(cx, 0, -0.4));
    // Paredes, na ordem do anel retangular: sul, frente, norte, fundos.
    const Wp = por ? por.widthM * S : 0;
    walls(ring, cx, 0, 0, H - band, s.floors, (i) => (ell ? 1 : i % 2 ? s.frontBays : s.sideBays), (i) => (!ell && i === 1 ? Wp : 0));
    const levels = Math.max(1, Math.min(s.floors, Math.floor((H - band) / Math.max(1.3, 3.2 * lay))));
    for (let f = 1; f < levels; f++) cornice(plan, ((H - band) * f) / levels + lay / 2 - EPS, lay, out * 0.55, cx);
    cornice(plan, H, band, out, cx);
    if (s.courtyard) {
      const k = 1 - Math.min(0.5, Math.max(0.28, (3 * thick) / Math.min(hx, hy))), hole = A.keep(A.keep(poly(ell ? ngon(hx, hy, nEll, k) : ring.map(([a, b]): Pt => [a * k, b * k])).extrude(H + 10)).translate(cx, 0, lay));
      cuts.push(hole);
      solids.trim = (solids.trim ?? []).map((m) => A.keep(m.subtract(hole)));
    } else cover(s.roof.type, ell, cx, 0, hx - 0.05, hy - 0.05, H + EPS, s.roof.heightM * V, 'roof');

    // ---------- Volumes adicionais (torres, alas) ----------
    let x0 = cx - hx, x1 = cx + hx + Pd, y0 = -hy, y1 = hy;
    const extra: Manifold[] = [];
    for (const v of s.volumes) {
      const a = Math.max(v.depthM * S, 2 * thick) / 2, b = Math.max(v.widthM * S, 2 * thick) / 2, h = Math.max(v.heightM * V, 0.6), x = cx + v.x * S, y = v.y * S, round = v.shape === 'cylinder';
      const r: Pt[] = round ? ngon(a, b, 32) : [[-a, -b], [a, -b], [a, b], [-a, b]], cs = poly(r);
      extra.push(A.keep(A.keep(cs.extrude(h + 0.4)).translate(x, y, -0.4)));
      if (!round) walls(r, x, y, 0, h - lay, Math.max(1, Math.round((s.floors * v.heightM) / s.wallHeightM)), (i) => Math.max(1, Math.round((i % 2 ? v.widthM : v.depthM) / Math.max(2.5, s.widthM / Math.max(1, s.frontBays)))));
      cornice(cs, h, lay * 1.2, out * 0.6, x, y);
      cover(v.roof, round, x, y, a - 0.03, b - 0.03, h + EPS, v.roofHeightM * V, v.roof === 'dome' ? 'dome' : 'roof');
      x0 = Math.min(x0, x - a); x1 = Math.max(x1, x + a); y0 = Math.min(y0, y - b); y1 = Math.max(y1, y + b);
    }
    if (extra.length) wall = A.keep(M.union([wall, ...extra]));

    // ---------- Pórtico ----------
    if (por) {
      const xb = cx + hx, xf = xb + Pd, hw = Wp / 2, nl = Math.min(por.levels, levels), topH = nl >= levels ? H : ((H - band) * nl) / levels, ent = Math.max(0.7 * V, lay * 1.6), slab = Math.max(0.5 * V, lay * 1.5);
      const rc = Math.max(0.45 * S, mf * 0.6), nc = Math.max(2, Math.min(por.columns, Math.floor((Wp - 2 * rc) / (2 * rc + Math.max(mf, 0.4))) + 1)), z = (i: number) => (nl === levels && i === nl ? H : ((H - band) * i) / levels);
      const yc = (i: number) => -hw + rc + 0.05 + ((2 * hw - 2 * rc - 0.1) * i) / (nc - 1), pitch = yc(1) - yc(0), back = xb - 0.4;
      // Portas em arco ao fundo de cada intercolúnio.
      for (let f = 0; f < nl; f++) for (let i = 0; i + 1 < nc; i++) {
        const wd = Math.max(mf, pitch * 0.4), h = (z(f + 1) - z(f)) * 0.55;
        cuts.push(A.keep(onWall(s.windows === 'rect' ? rect((yc(i) + yc(i + 1)) / 2, z(f) + 0.05, wd, h) : arch((yc(i) + yc(i + 1)) / 2, z(f) + 0.05, wd, h), [xb, 0], [1, 0], -0.4, 0.01)));
      }
      for (let f = 0; f < nl; f++) {
        const a = z(f), b = z(f + 1);
        if (f === 0 && por.arcade) {
          const tw = Math.max(1.1 * S, thick * 1.6), half = (2 * hw) / (nc - 1), wd = Math.max(mf, half - Math.max(thick, 0.9 * S)), h = (b - a) * 0.74;
          let g = A.keep(A.keep(box(back, xf, -hw, hw, -0.4, b)).subtract(A.keep(box(xb - 0.01, xf - tw, -hw + tw, hw - tw, 0, b - slab))));
          for (let i = 0; i < nc - 1; i++) g = A.keep(g.subtract(A.keep(onWall(arch(-hw + half * (i + 0.5), 0, wd, h), [xf, 0], [1, 0], -tw - 0.1, 1))));
          const sw = Math.max(mf, Pd - tw - Math.max(thick, 0.9 * S));
          g = A.keep(g.subtract(A.keep(onWall(arch(0, 0, Math.min(sw, h * 1.2), h), [xb + (Pd - tw) / 2 + 0.05, -hw], [0, -1], -2 * hw - 1, 1))));
          add('wall', g.translate(0, 0, 0));
          add('trim', box(back, xf + out * 0.7, -hw - out * 0.7, hw + out * 0.7, b - lay, b + EPS));
        } else {
          for (let i = 0; i < nc; i++) add('trim', cyl(xf - rc - 0.05, yc(i), a - EPS, b - ent + EPS, rc, rc * 0.92));
          // Colunas laterais: a primeira do canto já existe; as demais voltam até a parede.
          const ns = Math.floor((Pd - 2 * rc) / Math.max(pitch, 2 * rc + mf));
          for (let k = 1; k <= ns; k++) for (const sd of [-1, 1]) add('trim', cyl(xf - rc - 0.05 - ((Pd - rc) * k) / (ns + 1), sd * (hw - rc - 0.05), a - EPS, b - ent + EPS, rc, rc * 0.92));
          if (rc * 2 + 0.3 < pitch) for (let i = 0; i < nc; i++) for (const [p, q] of [[a - EPS, a + lay], [b - ent - lay, b - ent + EPS]]) add('trim', box(xf - 2 * rc - 0.13, xf + 0.03, yc(i) - rc - 0.08, yc(i) + rc + 0.08, p, q));
          add('trim', box(back, xf + out * 0.4, -hw - out * 0.4, hw + out * 0.4, b - ent, b + (f === nl - 1 ? 0 : EPS)));
          if (s.podium.balustrade && f > 0) {
            const t = Math.max(mf, 0.35), h = Math.max(0.9 * V, lay * 2);
            add('wall', box(xf - rc - 0.05 - t / 2, xf - rc - 0.05 + t / 2, -hw + rc, hw - rc, a - EPS, a + h));
            for (const sd of [-1, 1]) add('wall', box(back, xf - rc, sd * (hw - rc - 0.05) - t / 2, sd * (hw - rc - 0.05) + t / 2, a - EPS, a + h));
          }
        }
      }
      if (por.pediment !== 'none') {
        const hp = Math.max(por.pedimentHeightM * V, 1), ov = out * 0.7, hb = hw + ov, zb = topH - 0.02;
        const shape = (inset: number): Pt[] => {
          if (por.pediment === 'triangular') { const k = inset / hp * hb; return [[-hb + inset + k * 1.2, zb + inset], [hb - inset - k * 1.2, zb + inset], [0, zb + hp - inset * 1.25]]; }
          const R = (hb * hb + hp * hp) / (2 * hp), zc = zb + hp - R, r = R - inset, a0 = Math.asin(Math.max(-1, Math.min(1, (zb + inset - zc) / r))), pts: Pt[] = [];
          for (let i = 0; i <= 24; i++) { const a = a0 + ((Math.PI - 2 * a0) * i) / 24; pts.push([r * Math.cos(a), zc + r * Math.sin(a)]); }
          return pts;
        };
        const fr = Math.max(thick, 0.7 * S), full = poly(shape(0)), depth = Math.min(Pd, Math.max(1, 2 * S)), at: Pt = [xf + ov, 0];
        const inner = poly(shape(fr)), ok = inner.area() > 0.3 && hp > 2.4 * fr, field = ok ? A.keep(onWall(inner, at, [1, 0], -depth + 0.3, 1)) : null;
        const frame = A.keep(onWall(full, at, [1, 0], -depth, 0));
        add('trim', field ? frame.subtract(field) : frame.translate(0, 0, 0));
        if (field) {
          add('wall', onWall(A.keep(inner.offset(0.05, 'Miter', 2)), at, [1, 0], -depth, -0.35));
          // Brasão central com duas figuras reclinadas, resumidas a elipses em relevo.
          const c = zb + fr + (hp - 2 * fr) * 0.36, r = (hp - 2 * fr) * 0.27;
          const oval = (t: number, zz: number, a: number, b: number, g: number) => { const q = A.keep(A.keep(A.keep(w.CrossSection.circle(1, 14)).scale([a, b])).rotate(g)); return A.keep(A.keep(q.translate([t, zz])).intersect(inner)); };
          if (r > 0.18) for (const q of [oval(0, c, r * 0.75, r, 0), oval(-r * 1.9, c - r * 0.35, r * 1.15, r * 0.42, 22), oval(r * 1.9, c - r * 0.35, r * 1.15, r * 0.42, -22)]) if (!q.isEmpty()) add('trim', onWall(q, at, [1, 0], -0.5, -0.08));
        }
        add('roof', onWall(A.keep(full.offset(-0.06, 'Miter', 2)), at, [1, 0], -(Pd + ov + Math.min(hx * 0.5, 5 * S)), -depth + EPS));
      }
    }

    // ---------- Tambor, cúpula e lanternim ----------
    if (s.dome) {
      const d = s.dome, r = Math.max((d.diameterM * S) / 2, thick * 2), x = cx + d.x * (hx - r), zr = Math.max(H - EPS, 0), dh = Math.max(d.drumHeightM * V, 0), zd = H + dh, h = Math.max(d.heightM * V, 1), rd = r * 0.97;
      const shellAt = (k: number, e: number) => A.keep(A.keep(A.keep(A.keep(M.sphere(1, 64)).scale([k + e, k + e, h + e])).trimByPlane([0, 0, 1], 0)).translate(x, 0, zd - EPS));
      const wedge = (a0: number, a1: number, z0: number, z1: number) => A.keep(A.keep(poly([[0, 0], [3 * r * Math.cos(a0), 3 * r * Math.sin(a0)], [3 * r * Math.cos((a0 + a1) / 2), 3 * r * Math.sin((a0 + a1) / 2)], [3 * r * Math.cos(a1), 3 * r * Math.sin(a1)]]).extrude(z1 - z0)).translate(x, 0, z0));
      const n = Math.max(4, 2 * Math.round(Math.min(d.gores, (2 * Math.PI * r) / (mf * 1.8)) / 2)), step = (2 * Math.PI) / n;
      const slabZ = (z0: number, z1: number) => A.keep(box(x - 3 * r, x + 3 * r, -3 * r, 3 * r, z0, z1));
      add('dome', shellAt(r, 0).translate(0, 0, 0));
      const skin = (e: number) => A.keep(shellAt(r, e).subtract(shellAt(r, -Math.min(0.6, r * 0.25))));
      /** Losangos e triângulos do mosaico: placas radiais recortadas pela casca, então acompanham a curva. */
      const radial = (a: number, pts: Pt[]) => A.keep(onWall(poly(pts), [x, 0], [Math.cos(a), Math.sin(a)], r * 0.05, 3 * r));
      if (d.pattern !== 'plain') {
        const odd = Array.from({ length: n / 2 }, (_, i) => wedge(step * 2 * i, step * (2 * i + 1), zd - 1, zd + h * 0.93));
        add('domeAccent', skin(0.1).intersect(A.keep(M.union(odd))));
      }
      if (d.pattern === 'mosaic') {
        const b = Math.max(0.09 * h, lay * 1.3), hi = skin(0.2);
        add('domeDetail', hi.intersect(slabZ(zd - EPS, zd + b)));
        add('trim', skin(0.16).intersect(slabZ(zd + b - 0.01, zd + b + Math.max(lay, 0.05 * h))));
        const hw = Math.min((Math.PI * r) / n * 0.62, 0.16 * h), hh = Math.max(0.15 * h, hw), zc = zd + 0.42 * h, dia: Manifold[] = [];
        if (hw > mf * 0.45) for (let i = 0; i < n / 2; i++) dia.push(radial(step * (2 * i + 1.5), [[-hw, zc], [0, zc - hh], [hw, zc], [0, zc + hh]]));
        if (dia.length) add('domeDetail', hi.intersect(A.keep(M.union(dia))));
      }
      if (dh > 0.3) {
        const drumTop = zd, ringZ = (k: PaletteKey, rr: number, z0: number, z1: number) => add(k, cyl(x, 0, z0, z1, rr, rr, 64));
        ringZ('drum', rd, zr - Math.min(0.4, H * 0.1), drumTop);
        ringZ('trim', rd + out * 0.8, drumTop - Math.max(lay * 1.3, 0.3), drumTop - EPS * 0.5);
        const low = d.pattern === 'mosaic' ? H + dh * 0.62 : H + lay;
        if (d.pattern === 'mosaic') {
          // Faixa inferior do tambor: verde com triângulos amarelos; acima, faixa escura com frisos claros verticais.
          const tube = (e: number, q0: number, q1: number) => A.keep(A.keep(cyl(x, 0, q0, q1, rd + e, rd + e, 64)).subtract(A.keep(cyl(x, 0, q0 - 1, q1 + 1, rd - 0.5, rd - 0.5, 64))));
          const zz = tube(0.18, zr, low), tri: Manifold[] = [], ht = (Math.PI * rd) / n * 0.95;
          for (let i = 0; i < n; i++) tri.push(radial(step * i, [[-ht, H + dh * 0.16], [ht, H + dh * 0.16], [0, low - lay * 0.6]]));
          const yellow = A.keep(zz.intersect(A.keep(M.union(tri))));
          add('dome', yellow.translate(0, 0, 0));
          add('domeAccent', tube(0.1, zr, low).subtract(yellow));
          ringZ('trim', rd + 0.22, low - lay * 0.5, low + lay * 0.6);
        }
        const nw = Math.max(6, Math.min(24, Math.floor((2 * Math.PI * rd) / (mf * 3.4)))), zh = drumTop - low - Math.max(lay * 1.3, 0.3);
        if (zh > lay * 2) for (let i = 0; i < nw; i++) { const a = (2 * Math.PI * (i + 0.5)) / nw; add('trim', onWall(rect(0, low, mf, zh), [x, 0], [Math.cos(a), Math.sin(a)], rd - 0.4, rd + 0.15)); }
      }
      if (d.lanternHeightM > 0) {
        const l = Math.max(d.lanternHeightM * V, 1.4), rl = Math.max(1.1 * S, mf * 1.2), z0 = zd + h - EPS;
        add('domeAccent', cyl(x, 0, z0 - 0.35, z0 + l * 0.18, rl * 1.55, rl * 1.25));
        add('trim', cyl(x, 0, z0 - 0.4, z0 + l * 0.58, rl));
        add('trim', cyl(x, 0, z0 + l * 0.52, z0 + l, rl * 1.12, Math.max(mf * 0.45, rl * 0.3)));
      }
    }

    // ---------- Embasamento, escadaria e balaustrada ----------
    const mg = Math.max(s.podium.marginM * S, 0.35), hp = o.podiumMm, zb = -o.belowMm;
    let X0 = x0 - mg, X1 = x1 + mg, Y0 = y0 - mg, Y1 = y1 + mg;
    if (ell && !por && !s.volumes.length) add('base', A.keep(A.keep(plan.offset(mg, 'Miter', 2)).extrude(o.belowMm)).translate(cx, 0, zb)); else add('base', box(X0, X1, Y0, Y1, zb, 0));
    const stairs = s.podium.stairs && hp > lay * 1.5, sw = Math.min((por ? Wp : W * 0.4) * 0.75, Y1 - Y0 - 1) / 2;
    if (hp > lay * 3 && s.podium.balustrade) {
      const t = Math.max(mf * 1.2, 0.4 * S), h = Math.max(0.9 * V, lay * 2.4), i = 0.08, cap = lay;
      const rail = (a0: number, a1: number, b0: number, b1: number) => { add('wall', box(a0, a1, b0, b1, -EPS, h)); add('trim', box(a0 - 0.05, a1 + 0.05, b0 - 0.05, b1 + 0.05, h - EPS, h + cap)); };
      rail(X0 + i, X0 + i + t, Y0 + i, Y1 - i); rail(X0 + i, X1 - i, Y0 + i, Y0 + i + t); rail(X0 + i, X1 - i, Y1 - i - t, Y1 - i);
      if (stairs) { rail(X1 - i - t, X1 - i, Y0 + i, -sw - 0.1); rail(X1 - i - t, X1 - i, sw + 0.1, Y1 - i); } else rail(X1 - i - t, X1 - i, Y0 + i, Y1 - i);
    }
    if (stairs) {
      const n = Math.max(3, Math.min(16, Math.round(hp / Math.max(lay * 1.1, 0.22)))), run = Math.max(0.45 * S, mf * 0.95), pw = Math.max(mf * 1.4, 0.5 * S), len = n * run;
      // O lance se abre para baixo, como na escadaria do Largo.
      for (let i = 0; i < n; i++) { const f = sw * (1 + (0.25 * (i + 1)) / n); add('trim', box(X1 - 0.4, X1 + run * (i + 1), -f, f, zb, (-hp * (i + 1)) / (n + 1))); }
      const rh = Math.max(0.8 * V, lay * 2);
      for (const sd of [-1, 1]) {
        const pts: [number, number, number][] = [];
        for (const [x, y, top] of [[X1 - 0.3, sw, 0], [X1 + len + 0.2, sw * 1.25, -hp]] as const) for (const k of [-0.1, pw]) for (const q of [zb, top + rh]) pts.push([x, sd * (y + k), q]);
        add('base', M.hull(pts));
      }
      X1 += len + 0.2; Y0 = Math.min(Y0, -sw * 1.25 - pw); Y1 = Math.max(Y1, sw * 1.25 + pw);
    }

    // Os vãos cortam só as paredes; molduras e cornijas são sólidos à parte.
    const body = cuts.length ? wall.subtract(A.keep(M.union(cuts))) : wall.translate(0, 0, 0);
    (solids.wall ??= []).push(A.keep(body));
    const parts: MonumentPart[] = [];
    for (const key of PRIORITY) {
      const list = (solids[key] ?? []).filter((m) => !m.isEmpty());
      if (list.length) parts.push({ key, solid: M.union(list) });
    }
    for (const p of parts) if (p.solid.status() !== 'NoError') throw new Error(`MONUMENT_${p.key}_${p.solid.status()}`);
    return { parts, box: { x0: X0, x1: X1, y0: Y0, y1: Y1 }, bays: bayCount };
  } finally { A.dispose(); }
}

/** Calçamento em ondas: faixas escuras de largura constante serpenteando sobre a praça (mm). */
export function wavePaving(w: Wasm, area: CrossSection, S: number, minFeature: number): CrossSection {
  const b = area.bounds(), t = Math.max(2.2 * S, minFeature * 2), amp = t * 0.9, wl = t * 7, bands: CrossSection[] = [];
  const n = Math.max(2, Math.ceil(((b.max[0] - b.min[0]) / wl) * 12)), px = (i: number) => b.min[0] - 1 + ((b.max[0] - b.min[0] + 2) * i) / n;
  for (let y = b.min[1] - amp; y < b.max[1] + amp + t; y += 2 * t) {
    const up: Pt[] = [], dn: Pt[] = [];
    for (let i = 0; i <= n; i++) { const x = px(i), o = amp * Math.sin((2 * Math.PI * x) / wl); up.push([x, y + o]); dn.push([x, y + o + t]); }
    bands.push(w.CrossSection.nonZero([[...up, ...dn.reverse()]]));
  }
  const u = w.CrossSection.union(bands), i = u.intersect(area), s = i.simplify(0.01);
  bands.forEach((x) => x.delete()); u.delete(); i.delete();
  return s;
}
