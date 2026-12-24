import type { Manifold } from 'manifold-3d';
import type { Wasm } from '../solids';
import type { Pt } from '../types';
import { EPS, Kit, type BuildOpts, type BuiltMonument, type P3 } from './kit';

export interface TeatroOpts { /** Largura do corpo e comprimento do corpo com o pórtico (m), do contorno do OSM. */ widthM: number; lengthM: number; pediment: 'arched' | 'triangular' }
export const TEATRO_DIMS: TeatroOpts = { widthM: 29.5, lengthM: 69.3, pediment: 'arched' };

/**
 * Teatro Amazonas, medido sobre fotos livres do Commons (ver IMPLEMENTACAO.md):
 * proporções da fachada leste numa vista de drone frontal, laterais numa vista sul, esplanada pelo OSM.
 * Origem no centro do conjunto corpo + pórtico; frente (leste) em +x; z = 0 no piso da esplanada.
 */
export function buildTeatro(w: Wasm, t: TeatroOpts, o: BuildOpts): BuiltMonument {
  const k = new Kit(w, o), { S, V, mf, mr, d } = k;
  try {
    const m = (v: number) => v * S, z = (v: number) => v * V;
    const PD = 6.3, XF = t.lengthM / 2, XB = XF - PD, XR = -XF, HY = t.widthM / 2, cx = (XB + XR) / 2, HX = (XB - XR) / 2;
    // Cotas medidas (m): cornija do térreo, cornija principal, topo do ático.
    const Z1 = 5.4, Z2 = 13.2, Z3 = 17.6, PW = 8.85;
    const E: Pt = [1, 0], W: Pt = [-1, 0], N: Pt = [0, 1], So: Pt = [0, -1];

    // ---------- Corpo ----------
    const plan = k.poly(k.rectPts(m(HX), m(HY), m(cx), 0));
    k.add('wall', k.prism(plan, -0.4, z(Z3)));
    k.add('base', k.prism(k.offset(plan, d), -0.4, Math.max(z(0.9), mr))); // embasamento mais escuro
    k.cornice(plan, z(Z1) + mr / 2, z(0.7), m(0.45));
    k.cornice(plan, z(Z2), z(0.55), m(0.55)); k.cornice(plan, z(Z2) + Math.max(mr, z(0.5)), z(0.5), m(1.0)); // cornija principal, em dois degraus
    k.cornice(plan, z(Z3), z(0.7), m(0.5));
    k.add('trim', k.ring(k.offset(plan, d * 0.5), Math.max(mf * 1.4, m(0.6)), z(Z3) - EPS, z(Z3) + Math.max(mr, z(0.6)))); // platibanda

    /** Um tramo de fachada com os três níveis: porta/janela em arco, janela com óculo, luneta no ático. */
    const bays = (at: Pt, n: Pt, t0: number, t1: number, count: number, q: { hood?: boolean; upper?: 'lunette' | 'round' } = {}) => {
      const L = m(t1 - t0), c = Math.max(1, Math.min(count, Math.floor(L / (4.6 * mf)))), step = L / c;
      for (let i = 0; i < c; i++) {
        const a = m(t0) + step * (i + 0.5), wd = Math.min(m(1.5), step - 3.4 * mf);
        k.win(at, n, a, z(1.2), wd, z(3.2));
        k.win(at, n, a, z(Z1 + 1.1), wd, z(3.6), { hood: q.hood, balcony: true });
        const ro = Math.max(mf * 1.1, m(0.8)); if (z(1.4) > 2.2 * mr) k.win(at, n, a, z(Z1 + 5.9), ro, ro, { kind: 'round' });
        if (q.upper === 'round') k.win(at, n, a, z(Z2 + 1.4), Math.min(m(1.7), wd * 1.2), z(1.9), { kind: 'round' });
        else k.win(at, n, a, z(Z2 + 1.5), Math.min(m(2.9), step - 3 * mf), Math.max(z(1.6), 2 * mr));
      }
    };
    /** Pilastra de canto a canto da altura, com cunhais. */
    const pil = (at: Pt, n: Pt, a: number, wd: number, q = 1) => k.pilaster(at, n, m(a), 0, z(Z3) + mr / 2, m(wd), 'trim', q);

    // ---------- Laterais (sul e norte): 3 vãos + pilastra + 1 vão + corpo central de 7 vãos, espelhado ----------
    const C = 12.4, sideAt = (s: Pt): Pt => [m(cx), s[1] * m(HY)];
    for (const n of [So, N]) {
      const at = sideAt(n), sg = -n[1]; // onWall: t cresce para +x no sul e para -x no norte
      for (const e of [-1, 1]) {
        const P = (a: number) => e * a;
        const span = (a: number, b: number): [number, number] => (e > 0 ? [a, b] : [-b, -a]);
        pil(at, n, P(HX - 0.8), 1.6, 1.2); pil(at, n, P(HX - 14.2), 1.3); pil(at, n, P(C + 0.6), 1.1);
        bays(at, n, ...span(HX - 13.4, HX - 1.8), 3); bays(at, n, ...span(C + 1.3, HX - 15), 1);
      }
      // Corpo central saliente: colunas gigantes, janelas com verga e óculos nos dois níveis.
      const pj = Math.max(m(0.7), d), face: Pt = [at[0], at[1] + n[1] * pj], x0 = m(cx) - m(C), x1 = m(cx) + m(C);
      k.add('wall', k.box(x0, x1, Math.min(at[1] - n[1], face[1]), Math.max(at[1] - n[1], face[1]), -0.4, z(Z3 - 0.4)));
      const cp = k.poly(k.rectPts(m(C), pj / 2 + 0.2, m(cx), at[1] + n[1] * (pj / 2 - 0.2)));
      k.cornice(cp, z(Z2) + Math.max(mr, z(0.5)), z(0.9), m(0.9)); k.cornice(cp, z(Z3) + Math.max(mr, z(0.5)), z(1), m(0.9));
      const nb = Math.min(7, Math.floor(m(2 * C) / (5 * mf))), st = m(2 * C) / nb;
      for (let i = 0; i <= nb; i++) { const a = -m(C) + Math.min(Math.max(st * i, m(0.6)), m(2 * C) - m(0.6)); k.column(m(cx) + sg * a, face[1] + n[1] * m(0.1), z(Z1 + 1), z(Z2 - 0.4), m(0.42)); k.pilaster(face, n, a, z(Z2 + 0.6), z(Z3 - 0.3), m(0.8), 'trim', 1.2); }
      for (let i = 0; i < nb; i++) { const a = -m(C) + st * (i + 0.5), wd = Math.min(m(1.5), st - 4 * mf); k.win(face, n, a, z(Z1 + 1.2), wd, z(3.4), { hood: true }); k.win(face, n, a, z(Z2 + 1.3), Math.max(mf * 1.2, m(1.4)), z(2), { kind: 'round' }); }

      // Galeria térrea em arcos com terraço e balaustrada.
      const GD = Math.max(m(4.2), 4 * mf), gy = at[1] + n[1] * GD, gh = z(Z1 - 0.2), wl = Math.max(m(0.8), mf * 1.4), gx = m(C + 1);
      const Y = (a: number, b: number): [number, number] => (a < b ? [a, b] : [b, a]);
      let g = k.box(m(cx) - gx, m(cx) + gx, ...Y(at[1] - n[1] * 0.4, gy), -0.4, gh);
      const hollow = k.box(m(cx) - gx + wl, m(cx) + gx - wl, ...Y(at[1] + n[1] * d, gy - n[1] * wl), 0, gh - Math.max(mr * 1.5, z(0.6)));
      const na = 5, ap = (2 * gx) / na, holes: Manifold[] = [hollow];
      for (let i = 0; i < na; i++) holes.push(k.onWall(k.arch(-gx + ap * (i + 0.5), 0, Math.min(m(3), ap - 2.5 * mf), z(4.2)), [m(cx), gy], n, -wl - 0.2, 1));
      holes.push(k.onWall(k.arch(0, 0, Math.min(m(2.6), GD - 2 * wl), z(4)), [m(cx), at[1] + n[1] * (GD / 2)], E, -gx - 1, gx + 1));
      g = k.sub(g, ...holes); k.add('base', g);
      const deck = k.poly(k.rectPts(gx, GD / 2, m(cx), at[1] + n[1] * GD / 2)); k.cornice(deck, gh + mr * 0.8, z(0.5), m(0.4));
      const b = Math.max(mf * 0.6, m(0.25)), rz = gh + mr * 0.8, yy = gy - n[1] * b;
      k.balustrade([[m(cx) - gx + b, at[1] + n[1] * d, rz], [m(cx) - gx + b, yy, rz], [m(cx) + gx - b, yy, rz], [m(cx) + gx - b, at[1] + n[1] * d, rz]], z(1.1));
      for (const e of [-1, 1]) { const x = m(cx) + e * (gx - b); k.add('glass', k.lathe(x, yy, [[mf * 0.9, rz], [mf * 0.8, rz + z(1.4)], [mf * 0.6, rz + z(1.5)], [mf * 0.75, rz + z(2.6)], [mf * 0.5, rz + z(3.3)]] as Pt[], 10)); } // figuras de ferro nos cantos
    }

    // ---------- Fundos: 1 + 5 + 1 vãos ----------
    const back: Pt = [m(XR), 0];
    for (const s of [-1, 1]) { pil(back, W, s * (HY - 0.8), 1.6, 1.2); pil(back, W, s * (HY - 6.1), 1.1); }
    bays(back, W, -HY + 1.7, -HY + 5.5, 1); bays(back, W, -HY + 6.7, HY - 6.7, 5); bays(back, W, HY - 5.5, HY - 1.7, 1);

    // ---------- Frente: um vão de cada lado do pórtico ----------
    const front: Pt = [m(XB), 0];
    for (const s of [-1, 1]) {
      pil(front, E, s * (HY - 0.75), 1.5, 1.2);
      const c = s * (HY - 1.5 + PW) / 2; bays(front, E, c - 2, c + 2, 1, { hood: true });
      k.add('trim', k.onWall(k.rect(m(c), z(Z2 + 0.55), m(3.4), Math.max(mr, z(0.7))), front, E, -EPS, d)); // cartelas com nomes
    }

    // ---------- Pórtico ----------
    const xb = m(XB), xf = m(XF), pw = m(PW), wl = Math.max(m(1.1), mf * 1.6), sl = Math.max(z(0.6), mr * 1.5);
    const NA = 5, bw = Math.max(m(2.1), wl * 1.3), ap = (2 * (pw - bw)) / NA; // 5 arcos entre cunhais brancos
    { // Térreo em arcos
      const holes: Manifold[] = [k.box(xb + d, xf - wl, -pw + wl, pw - wl, 0, z(Z1) - sl)];
      for (let i = 0; i < NA; i++) holes.push(k.onWall(k.arch(-pw + bw + ap * (i + 0.5), 0, Math.max(mf, ap - Math.max(m(0.9), mf)), z(4)), [xf, 0], E, -wl - 0.3, 1));
      holes.push(k.onWall(k.arch(0, 0, Math.max(mf, xf - xb - 2 * wl), z(4)), [(xb + xf) / 2, 0], N, -pw - 1, pw + 1));
      k.add('wall', k.sub(k.box(xb - 0.4, xf, -pw, pw, -0.4, z(Z1)), ...holes));
      k.add('base', k.sub(k.box(xb, xf + d * 0.6, -pw - d * 0.6, pw + d * 0.6, -0.4, Math.max(z(0.9), mr)), ...holes));
      // Cunhais rusticados: juntas horizontais em relevo.
      for (const s of [-1, 1]) for (const [at, n, c, ww] of [[[xf, 0], E, s * (pw - bw / 2), bw], [[(xb + xf) / 2, s * pw], s > 0 ? N : So, (s > 0 ? -1 : 1) * ((xf - xb) / 2 - wl / 2), wl]] as [Pt, Pt, number, number][]) {
        const c0 = Math.max(4 * mr, z(1.05)), nj = Math.max(1, Math.floor((z(Z1) - z(0.9)) / c0)), hj = (z(Z1) - z(0.9)) / nj;
        for (let i = 0; i < nj; i++) k.add('trim', k.onWall(k.rect(c, z(0.9) + hj * i, ww, hj - Math.max(mr * 0.9, z(0.12))), at, n, -EPS, d));
        k.add('trim', k.onWall(k.rect(c, z(0.9), ww, z(Z1) - z(0.9)), at, n, -EPS, d * 0.5));
      }
      for (let i = 0; i < NA; i++) { const a = -pw + bw + ap * (i + 0.5); k.win(front, E, a, 0, Math.max(mf, ap - 2.6 * mf), z(3.7)); }
    }
    const deckAt = (h: number, th: number, out: number) => k.add('trim', k.box(xb - 0.4, xf + m(out), -pw - m(out), pw + m(out), h - th, h));
    deckAt(z(Z1) + mr * 0.6, sl, 0.55);
    // Duas ordens: colunas aos pares nos cantos e quatro centrais, alinhadas aos pilares dos arcos.
    const rc = Math.max(m(0.45), mf * 0.62), xc = xf - rc * 1.45, pairs = 2 * rc * 1.35 + mf * 0.6;
    const ys = [-pw + rc * 1.4, ...(bw - rc * 1.4 > pairs ? [-pw + rc * 1.4 + pairs] : []), ...[1, 2, 3, 4].map((i) => -pw + bw + ap * i)], all = [...ys, ...ys.slice(0, ys.length - 4).map((y) => -y)];
    const order = (z0: number, z1: number, r: number) => {
      for (const y of all) k.column(xc, y, z0, z1, r, 'trim', true, true);
      for (const s of [-1, 1]) for (const x of [xb + (xc - xb) * 0.04, xb + (xc - xb) * 0.52]) k.column(Math.max(x, xb + r * 0.7), s * (pw - rc * 1.4), z0, z1, r, 'trim', true, true);
    };
    const e2 = Math.max(z(1), 2 * mr), z1 = z(Z1) + mr * 0.6;
    order(z1, z(Z2) + z(0.5) - e2, rc);
    deckAt(z(Z2) + z(0.2), e2 - z(0.3), 0.25); deckAt(z(Z2) + Math.max(mr, z(0.5)), Math.max(mr, z(0.45)), 1.0);
    const zt = z(Z3) + Math.max(mr, z(0.4)), e3 = Math.max(z(0.9), 2 * mr);
    order(z(Z2) + Math.max(mr, z(0.5)), zt - e3, rc * 0.86);
    deckAt(zt - Math.max(mr, z(0.35)), e3 - Math.max(mr, z(0.35)), 0.25); deckAt(zt, Math.max(mr, z(0.45)), 1.0);
    // Dentículos sob as duas cornijas do pórtico, na frente e nos lados.
    const dent = Math.max(m(0.28), mf), dh = Math.max(z(0.35), mr), dentils = (zz: number) => {
      const n = Math.floor((pw + m(0.6)) / dent / 1.1), y1 = pw + m(0.45);
      for (let i = 0; i < n; i++) { const y = -y1 + (2 * y1 * i) / (n - 1); k.add('trim', k.box(xf - 0.1, xf + m(0.25) + d, y - dent / 2, y + dent / 2, zz - dh, zz + EPS * 0.5)); }
      const c = Math.floor((xf - xb) / dent / 2.2); for (const s of [-1, 1]) for (let i = 0; i < c; i++) { const x = xb + ((xf - xb) * (i + 0.5)) / c; k.add('trim', k.box(x - dent / 2, x + dent / 2, s > 0 ? pw - 0.1 : -pw - m(0.25) - d, s > 0 ? pw + m(0.25) + d : -pw + 0.1, zz - dh, zz + EPS * 0.5)); }
    };
    dentils(z(Z2) + Math.max(mr, z(0.5)) - Math.max(mr, z(0.45))); dentils(zt - Math.max(mr, z(0.45)));
    k.balustrade([[xb + 0.2, -pw + rc * 1.4, z1], [xc, -pw + rc * 1.4, z1], [xc, pw - rc * 1.4, z1], [xb + 0.2, pw - rc * 1.4, z1]], z(1.05), { post: 3.2 });
    // Fundo da loggia: portas em arco com verga e óculos.
    for (let i = 0; i < NA; i++) { const a = -pw + bw + ap * (i + 0.5), wd = Math.min(m(1.5), ap - 3.4 * mf); k.win(front, E, a, z1 + mr, wd, z(3.8), { hood: true }); k.win(front, E, a, z(Z2 + 1.2), Math.min(m(1.8), ap - 3 * mf), z(1.6), { kind: 'round' }); }

    // ---------- Frontão ----------
    {
      const ov = m(1), hb = pw + ov, hp = z(4.9), zb = zt - 0.02, at: Pt = [xf + ov * 0.75, 0], dp = Math.max(m(3), 1.2);
      const shape = (q: number, up = 0): Pt[] => {
        if (t.pediment === 'triangular') { const a = Math.atan2(hp, hb), dx = q / Math.tan(a / 2); return [[-hb + dx, zb + q], [hb - dx, zb + q], [0, zb + hp - q / Math.cos(a)]]; }
        const R = (hb * hb + hp * hp) / (2 * hp), zc = zb + hp - R, r = R - q, a0 = Math.asin(Math.max(-1, Math.min(1, (zb + q + up - zc) / r)));
        return Array.from({ length: 41 }, (_, i): Pt => { const a = a0 + ((Math.PI - 2 * a0) * i) / 40; return [r * Math.cos(a), zc + r * Math.sin(a)]; });
      };
      const fr = Math.max(m(0.85), mf * 1.5), full = k.poly(shape(0)), inner = k.poly(shape(fr)), rec = Math.max(2 * d, m(0.6));
      const field = k.onWall(inner, at, E, -dp + 0.25, 2);
      k.add('trim', k.sub(k.onWall(full, at, E, -dp, 0), field));
      k.add('trim', k.onWall(k.A.keep(full.subtract(k.poly(shape(fr * 0.45)))), at, E, -EPS, d)); // filete externo da arquivolta
      k.add('wall', k.onWall(k.offset(inner, 0.05), at, E, -dp + 0.2, -rec));
      // Brasão de 1896 com volutas e duas figuras reclinadas.
      const u = hp - 2 * fr, c = zb + fr + u * 0.42, el = (tt: number, zz: number, a: number, b: number, g = 0) => k.A.keep(k.A.keep(k.A.keep(k.disc(0, 0, 1).scale([Math.max(a, mf * 0.55), Math.max(b, mf * 0.55)])).rotate(g)).translate([tt, zz]));
      const put = (list: ReturnType<typeof el>[], h: number) => { const cs = k.A.keep(k.A.keep(k.w.CrossSection.union(list)).intersect(inner)); if (!cs.isEmpty()) k.add('trim', k.onWall(cs, at, E, -rec - EPS, -rec + h)); };
      put([el(0, c, u * 0.24, u * 0.36), el(0, c + u * 0.34, u * 0.2, u * 0.1), el(-u * 0.2, c + u * 0.2, u * 0.1, u * 0.1), el(u * 0.2, c + u * 0.2, u * 0.1, u * 0.1), el(0, c - u * 0.32, u * 0.3, u * 0.09)], d);
      put([el(0, c, u * 0.15, u * 0.24)], 1.9 * d);
      for (const s of [-1, 1]) {
        // Figura sentada e reclinada: tronco junto ao brasão, braço estendido com o pergaminho, pernas para o canto.
        const fig = (p: Pt[]) => k.poly((s > 0 ? p : p.slice().reverse()).map(([a, b]): Pt => [s * a * u, zb + fr + b * u]));
        put([fig([[0.42, -0.05], [1.95, -0.05], [2.02, 0.05], [1.93, 0.17], [1.84, 0.09], [1.5, 0.16], [1.2, 0.33], [0.98, 0.4], [0.8, 0.41], [0.74, 0.66], [0.62, 0.74], [0.5, 0.74], [0.42, 0.62], [0.46, 0.35]])], 1.2 * d);
        put([fig([[0.72, 0.6], [0.68, 0.5], [0.96, 0.44], [1.3, 0.55], [1.36, 0.64], [1.24, 0.66], [0.95, 0.55]]), fig([[0.55, 0.14], [0.78, 0.36], [1.02, 0.33], [1.45, 0.08], [1.4, 0.0], [0.98, 0.16], [0.7, 0.06]]), fig([[0.47, 0.62], [0.52, 0.71], [0.64, 0.71], [0.69, 0.6], [0.62, 0.36], [0.5, 0.36]])], 1.9 * d);
        put([el(s * u * 0.58, zb + fr + u * 0.84, u * 0.085, u * 0.11)], 2 * d);
      }
      for (const s of [-1, 1]) k.add('trim', k.lathe(xf, s * (hb - m(0.4)), [[mf * 0.9, zb], [mf * 0.9, zb + z(0.6)], [mf * 0.6, zb + z(0.7)], [mf * 0.9, zb + z(1.2)], [0.02, zb + z(1.9)]] as Pt[], 10)); // acrotérios
      // Telhado de duas águas que liga o frontão à cobertura principal.
      k.add('roof', k.hull([...k.rectPts((xf - xb) / 2 + m(3), pw - 0.05, (xb + xf) / 2 - m(3.4), 0).map((p): P3 => [p[0], p[1], zb - 0.1]), [xf - m(0.8), 0, zb + hp * 0.86], [xb - m(10), 0, zb + hp * 0.86]]));
    }

    // ---------- Cobertura: quatro águas íngremes atrás da platibanda ----------
    const pi = Math.max(m(1.1), mf * 1.6), RZ = 7.4;
    k.roof('roof', m(cx), 0, m(HX) - pi, m(HY) - pi, z(Z3) + 0.05, z(RZ), 1.15);
    for (const s of [-1, 1]) k.add('trim', k.lathe(m(cx) + s * (m(HX) - m(HY) * 1.08), 0, [[mf * 0.8, z(Z3 + RZ) - z(0.6)], [mf * 0.55, z(Z3 + RZ) + z(0.9)], [mf * 0.45, z(Z3 + RZ) + z(1.8)]] as Pt[], 8));

    // ---------- Tambor e cúpula ----------
    {
      const X = m(cx), r = m(8.6), zd = z(28), a = r * 1.035, hd = z(7.6), zg0 = z(25.3), zc0 = z(24.4), ps = d;
      const tube = (e: number, q0: number, q1: number, dep = Math.max(0.7, 2 * mf)) => k.sub(k.cyl(X, 0, q0, q1, r + e, r + e, 96), k.cyl(X, 0, q0 - 1, q1 + 1, r - dep, r - dep, 64));
      const domeProf = (e: number): Pt[] => { // meia elipse que se abre em curva côncava até o pescoço do lanternim
        const p: Pt[] = [], neck = Math.max(m(1), mf * 1.4); for (let i = 0; i <= 14; i++) { const f = (i / 14) * 1.27, x = Math.cos(f), y = Math.sin(f); p.push([Math.max(neck, a * x + e), zd + hd * 0.93 * y + e * 0.4]); }
        p.push([neck + (p[14][0] - neck) * 0.45 + e * 0.5, zd + hd * 0.955 + e], [neck + e * 0.4, zd + hd * 1.1 + e]); return p;
      };
      const dome = (e: number) => k.lathe(X, 0, [[a + e, zd - 0.3], ...domeProf(e)], 96);
      const base = dome(0), skin = (e: number) => k.sub(dome(e), k.lathe(X, 0, [[a - 0.9, zd - 0.6], ...domeProf(-0.7).map(([q, h]): Pt => [Math.max(0.05, q), h - 0.4])], 64));
      k.add('dome', base); k.add('drum', k.cyl(X, 0, z(Z3) - 0.4, zd, r, r, 96));
      const radial = (g: number, pts: Pt[]) => k.onWall(k.poly(pts), [X, 0], [Math.cos(g), Math.sin(g)], r * 0.2, r * 1.6);
      const loz = (g: number, zc: number, hw: number, hh: number) => radial(g, [[-hw, zc], [0, zc - hh], [hw, zc], [0, zc + hh]]);
      // Faixa verde com grandes losangos amarelos (norte e sul) e quatro menores, cada um com losango azul no centro.
      const g0 = z(Z3) - 0.3, zm = z(21), green = tube(ps * 0.5, g0, zc0), big = [90, 270], small = [32, 148, 212, 328], rad = Math.PI / 180;
      const yellow = k.union([...big.map((g) => loz(g * rad, zm, r * 0.82, z(3.2))), ...small.map((g) => loz(g * rad, zm + z(0.4), r * 0.24, z(1.9)))]);
      const blue = k.union([...big.map((g) => loz(g * rad, zm, Math.max(mf, r * 0.13), z(1.15))), ...small.map((g) => loz(g * rad, zm + z(0.4), Math.max(mf * 0.8, r * 0.09), z(0.8)))]);
      const y1 = tube(ps, g0, zc0);
      k.add('domeAccent', k.sub(green, yellow)); k.add('dome', k.sub(k.and(y1, yellow), blue)); k.add('domeDetail', k.and(tube(ps * 1.6, g0, zc0), blue));
      // Faixas xadrez acima e abaixo da galeria envidraçada.
      const checks = (n0: number) => { const n = 2 * Math.round(Math.min(n0, (2 * Math.PI * r) / (mf * 2.2)) / 2), st = (2 * Math.PI) / n; return k.union(Array.from({ length: n / 2 }, (_, i) => radial(st * 2 * i, [[-(Math.PI * r) / n, g0], [(Math.PI * r) / n, g0], [(Math.PI * r) / n, zd + hd], [-(Math.PI * r) / n, zd + hd]]))); };
      const ck = checks(40), c1 = tube(ps, zc0 - 0.02, Math.max(zg0, zc0 + mr)), slab = k.box(X - 3 * r, X + 3 * r, -3 * r, 3 * r, zd + mr * 0.6, zd + mr * 0.6 + Math.max(mr, z(0.8))), c2 = k.and(skin(ps * 0.7), slab);
      k.add('domeDetail', k.and(c1, ck), k.and(c2, ck)); k.add('dome', k.sub(c1, ck)); k.add('domeAccent', k.sub(c2, ck));
      // Galeria: vidro escuro com montantes claros e anel de arremate.
      const nm = Math.max(8, Math.min(40, Math.floor((2 * Math.PI * r) / (mf * 3.2))));
      for (let i = 0; i < nm; i++) { const g = (2 * Math.PI * i) / nm; k.add(i % 3 ? 'glass' : 'trim', k.onWall(k.rect(0, zg0 - 0.05, mf, zd - zg0), [X, 0], [Math.cos(g), Math.sin(g)], r - 0.4, r + d)); }
      k.add('trim', tube(d * 1.6, zd - Math.max(mr, z(0.3)), zd + mr * 0.6), tube(d * 1.2, zg0 - mr * 0.5, zg0 + mr * 0.5));
      // Cúpula dourada: gomos em relevo, oito losangos azuis e estrela junto ao pescoço.
      const nz = 8, dia = Array.from({ length: nz }, (_, i) => loz(((i + 0.5) * 2 * Math.PI) / nz, zd + hd * 0.56, r * 0.15, hd * 0.2)), star = Array.from({ length: nz }, (_, i) => radial((i * 2 * Math.PI) / nz, [[-r * 0.17, zd + hd * 1.3], [0, zd + hd * 0.74], [r * 0.17, zd + hd * 1.3]]));
      const eye = k.union(Array.from({ length: nz }, (_, i) => loz(((i + 0.5) * 2 * Math.PI) / nz, zd + hd * 0.56, Math.max(mf * 0.7, r * 0.045), hd * 0.06)));
      k.add('domeDetail', k.sub(k.and(skin(ps), k.union([...dia, ...star])), eye)); k.add('dome', k.and(skin(ps * 0.9), eye));
      const rib = skin(ps * 0.8), low = k.box(X - 3 * r, X + 3 * r, -3 * r, 3 * r, zd + mr + z(0.8), zd + hd * 0.72);
      k.add('dome', k.and(k.and(rib, low), k.union(Array.from({ length: nz }, (_, i) => radial((i * 2 * Math.PI) / nz, k.rectPts(mf * 0.6, hd, 0, zd + hd * 0.5))))));
      const l0 = zd + hd * 1.04, rl = Math.max(m(1.1), mf * 1.5), lh = Math.max(z(2.6), 2);
      k.add('domeAccent', k.lathe(X, 0, [[rl * 1.25, l0 - 0.4], [rl * 1.05, l0 + lh * 0.18]] as Pt[], 20));
      k.add('metal', k.lathe(X, 0, [[rl * 0.9, l0], [rl * 1.12, l0 + lh * 0.2], [rl * 1.05, l0 + lh * 0.5], [rl * 0.75, l0 + lh * 0.8], [rl * 0.4, l0 + lh], [mf * 0.6, l0 + lh * 1.05], [mf * 0.5, l0 + lh * 1.6]] as Pt[], 20));
    }

    // ---------- Esplanada, rampas, escadaria imperial e escadas laterais ----------
    const h = o.podiumMm, zb = -o.belowMm, X0 = m(-46), YE = m(27.5), XA = m(39), XT = m(60), XE = m(67), yT = m(14.5), yR = m(17.5);
    const cap = Math.max(mr, z(0.35)), rh = Math.max(z(1.15), 3.2 * mr), wt = k.t(0.5, 1.2);
    const slab = (cs: ReturnType<Kit['poly']>, top: number) => { k.add('stone', k.prism(cs, zb, top - mr * 0.6)); k.add('road', k.prism(k.offset(cs, -0.02), top - mr * 0.6 - EPS, top)); };
    // Terraço principal em volta do Teatro e terraço ajardinado à frente, com cantos arredondados junto à escada.
    slab(k.poly([[X0, -YE], [XA, -YE], [XA, YE], [X0, YE]]), 0);
    const sw = m(3.1), rr = Math.min(m(6), yT * 0.5), corner = (s: number): Pt[] => Array.from({ length: 9 }, (_, i): Pt => { const a = ((1 - i / 8) * Math.PI) / 2; return [XT - rr + rr * Math.cos(a), s * (yT - rr + rr * Math.sin(a))]; });
    const nose = (s: number): Pt[] => Array.from({ length: 7 }, (_, i): Pt => { const a = ((i / 6) * Math.PI) / 2; return [XT - m(4) * (1 - Math.cos(a)), s * (sw + m(4) * (1 - Math.sin(a)))]; });
    const right: Pt[] = [...corner(-1), ...nose(-1)], terrace: Pt[] = [[XA - 1, -yT], ...right, ...right.slice().reverse().map(([x, y]): Pt => [x, -y]), [XA - 1, yT]];
    const tcs = k.poly(terrace); slab(tcs, 0);
    k.add('lawn', k.prism(k.A.keep(k.offset(tcs, -m(3)).subtract(k.poly(k.rectPts(m(30), sw * 1.3, m(48), 0)))), -EPS, Math.max(mr * 0.8, z(0.25))));
    // Cornija e contrafortes do muro de pedra.
    const wallTop = (line: P3[]) => { k.balustrade(line, rh); };
    if (h > 3 * mr) {
      const e = wt * 0.55;
      const stairX = m(5), sl2 = m(11), hasSide = h > 4 * mr, open = stairX + sl2 + m(0.2);
      for (const s of [-1, 1]) {
        const y = s * (YE - e);
        // Muro lateral com as aberturas das escadas de dois lances.
        if (hasSide) { wallTop([[X0 + e, y, 0], [-open - m(3), y, 0]]); wallTop([[-open, y, 0], [open, y, 0]]); wallTop([[open + m(3), y, 0], [XA, y, 0]]); } else wallTop([[X0 + e, y, 0], [XA, y, 0]]);
        for (let x = X0 + m(3); x < XA; x += Math.max(m(6.5), 5 * mf)) if (!hasSide || Math.abs(x) > open + m(4)) k.add('stone', k.box(x - k.t(0.5), x + k.t(0.5), s > 0 ? YE - 0.3 : -YE - d, s > 0 ? YE + d : -YE + 0.3, zb, -cap));
        k.add('trim', k.box(X0 - d * 0.6, XA, s > 0 ? YE - 0.3 : -YE - d * 0.8, s > 0 ? YE + d * 0.8 : -YE + 0.3, -cap, EPS * 0.5));
        // Escada dupla em V encostada ao muro: dois lances descem para o centro, onde há o portão.
        if (hasSide) {
          const wd = Math.max(m(3), 3 * mf), y0 = YE - 0.3, y1 = YE + wd, n = Math.max(3, Math.min(14, Math.floor(h / mr))), Yb = (a: number, b: number): [number, number] => (s > 0 ? [a, b] : [-b, -a]);
          for (const q of [-1, 1]) {
            for (let i = 0; i < n; i++) { const a = stairX + (sl2 * i) / n, b = stairX + sl2 + m(3); k.add('trim', k.box(q > 0 ? a : -b, q > 0 ? b : -a, ...Yb(y0, y1), zb, -h + (h * (i + 1)) / n - (i === n - 1 ? 0.01 : 0))); }
            const yo = s * (y1 - wt * 0.5); k.add('stone', k.hull([stairX, stairX + sl2 + m(3)].flatMap((x, i) => [-1, 1].flatMap((g): P3[] => [[q * x, yo + g * wt * 0.55, zb], [q * x, yo + g * wt * 0.55, i ? 0 : -h + mr]]))));
            wallTop([[q * stairX, yo, -h + mr], [q * (stairX + sl2), yo, 0], [q * (stairX + sl2 + m(3)), yo, 0]]);
          }
          k.cut('stone', k.onWall(k.rect(0, -h, m(3), h * 0.72), [0, s * YE], [0, s], -2 * d, 1)); k.add('glass', k.onWall(k.rect(0, -h, m(3) + 0.1, h * 0.72), [0, s * YE], [0, s], -2 * d - 0.1, -d));
        }
        // Rampas de carros dos dois lados do terraço, descendo até a rua.
        const ya = s > 0 ? yR : -YE, yb = s > 0 ? YE : -yR, ramp = (top0: number, q0: number, q1: number, down = 0) => k.hull([[XA - 0.5, top0], [XE, -h + down]].flatMap(([x, zz]) => [q0, q1].flatMap((yy): P3[] => [[x, yy, zb], [x, yy, zz]])));
        k.add('stone', ramp(-mr * 0.5, ya, yb, -mr * 0.5 + 0.05)); k.add('road', k.hull([[XA - 0.5, 0], [XE - 0.05, -h + 0.05]].flatMap(([x, zz]) => [ya + 0.03, yb - 0.03].flatMap((yy): P3[] => [[x, yy, Math.max(zb, zz - mr)], [x, yy, zz]]))));
        const yo = s * (YE - e), yi = s * (yR + e);
        wallTop([[XA, yo, 0], [XE, yo, -h]]); k.add('trim', k.bar([XA, s * YE, -cap / 2], [XE, s * YE, -h], 2 * d * 0.8, cap));
        // Entre a rampa e o terraço: vala preenchida, com a balaustrada do terraço por cima.
        k.add('stone', k.hull([[XA - 0.5, -mr], [XT - rr, -mr]].flatMap(([x, zz]) => [s * (yT - 0.3), yi].flatMap((yy): P3[] => [[x, yy, zb], [x, yy, x > XA ? zz - h * 0.35 : zz]]))));
      }
      wallTop([[X0 + e, -YE + e, 0], [X0 + e, YE - e, 0]]);
      k.add('trim', k.box(X0 - d * 0.8, X0 + 0.3, -YE - d * 0.8, YE + d * 0.8, -cap, EPS * 0.5));
      for (let y = -YE + m(4); y < YE; y += Math.max(m(6.5), 5 * mf)) k.add('stone', k.box(X0 - d, X0 + 0.3, y - k.t(0.5), y + k.t(0.5), zb, -cap));
      // Balaustrada do terraço frontal, aberta no meio.
      k.add('trim', k.prism(k.A.keep(k.offset(tcs, d * 0.7).subtract(k.offset(tcs, -0.3))), -cap, EPS * 0.4));
      for (const s of [-1, 1]) {
        const path = [[XA + m(1), -yT] as Pt, ...right].map(([x, y]): P3 => { const vx = x - m(50), vy = y + m(8.5), L = Math.hypot(vx, vy) || 1; return [x - (vx / L) * e * 1.4, (y - (vy / L) * e * 1.4) * -s, 0]; });
        wallTop(path);
      }
      // Escadaria imperial: lance central que se abre em curva para o Largo, com muretas e balaustradas curvas.
      const n = Math.max(4, Math.min(18, Math.floor(h / mr))), sx0 = XT - m(4.4), sl = Math.max(m(10), n * mf * 0.8), hwAt = (f: number) => sw + m(3.4) * f ** 2.2;
      for (let i = 0; i < n; i++) { const f = (i + 1) / n, x1 = sx0 + sl * f, a: Pt[] = []; for (let j = 0; j <= 6; j++) a.push([sx0 - 0.4 + (x1 - sx0 + 0.4) * (j / 6), -hwAt((f * j) / 6)]); k.add('trim', k.prism(k.poly([...a, ...a.slice().reverse().map(([x, y]): Pt => [x, -y])]), zb, -(h * (i + 1)) / (n + 0.6))); }
      for (const s of [-1, 1]) {
        const P = (f: number): P3 => [sx0 + sl * f, s * (hwAt(f) + wt * 0.5), -h * (f * n) / (n + 0.6)], ln = Array.from({ length: 7 }, (_, i) => P(i / 6));
        for (let i = 1; i < ln.length; i++) k.add('stone', k.hull([ln[i - 1], ln[i]].flatMap(([x, y, zz]) => [-1, 1].flatMap((g): P3[] => [[x, y + g * wt * 0.6, zb], [x, y + g * wt * 0.6, zz + mr * 0.8]]))));
        k.balustrade(ln.map(([x, y, zz]): P3 => [x, y, zz + mr * 0.8]), rh * 0.85, { post: 40 });
        const [x, y, zz] = ln[6], q = Math.max(m(0.8), mf * 1.4); k.add('base', k.cyl(x, y, zb, zz + rh * 1.25, q)); k.add('trim', k.lathe(x, y, [[q * 1.25, zz + rh * 1.2], [q * 1.25, zz + rh * 1.2 + mr], [q * 0.5, zz + rh * 1.2 + 1.8 * mr]] as Pt[], 14));
      }
    }
    const ext = YE + Math.max(m(3), 3 * mf);
    return k.finish({ x0: X0 - d, x1: XE + m(1), y0: -ext, y1: ext });
  } finally { k.A.dispose(); }
}
