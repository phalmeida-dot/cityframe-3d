import type { Wasm } from '../solids';
import type { Pt } from '../types';
import { EPS, Kit, type BuildOpts, type BuiltMonument, type P3 } from './kit';

/**
 * Ponte Jornalista Phelippe Daou (Rio Negro). Proporções medidas sobre a vista lateral do vão estaiado e as vistas
 * aéreas do Commons: dois vãos de 200 m, mastro com quatro pernas que se fundem numa agulha, dois planos de estais
 * que saem da agulha e se ancoram nas bordas do tabuleiro. x = eixo do tabuleiro; z = 0 na lâmina d'água.
 */
export function buildPonte(w: Wasm, q: { lengthM?: number; banks?: boolean }, o: BuildOpts): BuiltMonument {
  const k = new Kit(w, o), { S, V, mf, mr, d } = k;
  try {
    const m = (v: number) => v * S, z = (v: number) => v * V, zb = -o.belowMm, L = (q.lengthM ?? 640) / 2;
    const ZD = 72, ZX = 136, ZT = 182, HW = Math.max(m(10.4), 4.2 * mf); // tabuleiro, travessa de fusão das pernas, topo
    const deckZ = (x: number) => z(ZD - Math.max(0, Math.abs(x) - 200) * 0.03); // greide desce para as margens
    const th = Math.max(z(4.2), 2 * mr), rail = Math.max(z(1.6), 2 * mr), rw = Math.max(m(0.6), mf), xs = [-L, ...[-200, 200].filter((x) => Math.abs(x) < L), L];
    const strip = (x0: number, x1: number, y0: number, y1: number, a: number, b: number) => k.hull([x0, x1].flatMap((x) => [y0, y1].flatMap((y) => [a, b].map((e): P3 => [m(x), y, deckZ(x) + e]))));
    for (let i = 1; i < xs.length; i++) {
      const a = xs[i - 1], b = xs[i], f = (y0: number, y1: number, e0: number, e1: number) => strip(a, b, y0, y1, e0, e1);
      // Caixão trapezoidal, pista, faixas, barreira e guarda-corpo amarelo.
      k.add('deck', k.hull([a, b].flatMap((x): P3[] => [[m(x), -HW, deckZ(x) - 0.05], [m(x), HW, deckZ(x) - 0.05], [m(x), -HW, deckZ(x) - th * 0.45], [m(x), HW, deckZ(x) - th * 0.45], [m(x), -HW * 0.55, deckZ(x) - th], [m(x), HW * 0.55, deckZ(x) - th]])));
      k.add('road', f(-HW + rw * 1.5, HW - rw * 1.5, -mr * 0.7, mr * 0.3));
      k.add('gold', f(-mf / 2, mf / 2, -mr * 0.5, mr * 0.3 + mr * 0.7));
      for (const s of [-1, 1]) { k.add('deck', f(...((s > 0 ? [HW - rw * 1.7, HW] : [-HW, -HW + rw * 1.7]) as [number, number]), -mr, mr * 0.9)); k.add('accent', f(...((s > 0 ? [HW - rw, HW] : [-HW, -HW + rw]) as [number, number]), -EPS, rail)); }
    }
    // Faixas brancas tracejadas, quando a pista comporta.
    const lane = (HW - rw * 1.7) / 2;
    if (lane > 2.4 * mf) for (const s of [-1, 1]) for (let x = -L + 8; x < L - 12; x += Math.max(16, (5 * mf) / S)) k.add('trim', k.hull([x, x + Math.max(7, (2 * mf) / S)].flatMap((p) => [-mf / 2, mf / 2].flatMap((y) => [-mr * 0.4, mr].map((e): P3 => [m(p), s * lane + y, deckZ(p) + e])))));

    // ---------- Mastro ----------
    const lw = Math.max(m(5), 1.7 * mf), X0 = 13.5, Y0 = Math.max(m(13), HW + lw * 0.35), X1 = 5.6, Y1 = Math.max(m(4), lw * 0.55), leg = (a: P3, b: P3, wa: number, wb: number) => k.hull([[a, wa], [b, wb]].flatMap(([p, u]) => { const [x, y, c] = p as P3, h = (u as number) / 2; return k.rectPts(h, h, x, y).map((r): P3 => [r[0], r[1], c]); }));
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      k.add('wall', leg([m(X0) * sx, Y0 * sy, z(12)], [m(X0) * sx, Y0 * sy, z(ZD) + 0.05], lw * 1.12, lw));
      k.add('wall', leg([m(X0) * sx, Y0 * sy, z(ZD) - EPS], [m(X1) * sx, Y1 * sy, z(ZX)], lw, lw * 0.92));
    }
    for (const sx of [-1, 1]) k.add('wall', k.box(m(X0) * sx - lw * 0.55, m(X0) * sx + lw * 0.55, -Y0 - lw * 0.55, Y0 + lw * 0.55, z(ZD) - th - Math.max(z(4), 2 * mr), z(ZD) - th * 0.6));
    const cx = m(X1) + lw * 0.75, cy = Y1 + lw * 0.65; k.add('wall', k.box(-cx, cx, -cy, cy, z(ZX) - Math.max(z(2.2), mr), z(ZX) + Math.max(z(1.4), mr)));
    const nb: Pt = [Math.max(m(4.4), 1.5 * mf), Math.max(m(3.8), 1.4 * mf)], nt: Pt = [Math.max(m(2.6), 1.1 * mf), Math.max(m(2.6), 1.1 * mf)];
    k.add('wall', k.hull([...k.rectPts(nb[0], nb[1]).map((p): P3 => [p[0], p[1], z(ZX) - 0.2]), ...k.rectPts(nt[0], nt[1]).map((p): P3 => [p[0], p[1], z(ZT)])]));
    k.add('accent', k.cyl(0, 0, z(ZT) - EPS, z(ZT) + Math.max(z(3), 2 * mr), mf * 0.6));
    // Blocos de fundação em degraus sobre estacas aparentes.
    const pile = (x: number, y: number, hx: number, hy: number, top: number) => {
      const n = (a: number) => Math.max(2, Math.floor((2 * a) / (2.6 * mf))), r = Math.max(mf * 0.6, m(1.1)), zc = z(top * 0.45);
      k.add('base', k.box(x - hx * 0.86, x + hx * 0.86, y - hy * 0.86, y + hy * 0.86, zb, zc + EPS));
      for (const s of [-1, 1]) { for (let i = 0; i < n(hx); i++) k.add('base', k.cyl(x - hx * 0.86 + (2 * hx * 0.86 * i) / (n(hx) - 1), y + s * hy * 0.86, zb, zc + EPS, r, r, 10)); for (let i = 0; i < n(hy); i++) k.add('base', k.cyl(x + s * hx * 0.86, y - hy * 0.86 + (2 * hy * 0.86 * i) / (n(hy) - 1), zb, zc + EPS, r, r, 10)); }
      k.add('stone', k.box(x - hx, x + hx, y - hy, y + hy, zc, z(top * 0.8)), k.box(x - hx * 0.8, x + hx * 0.8, y - hy * 0.8, y + hy * 0.8, z(top * 0.8) - EPS, z(top) + EPS));
    };
    for (const s of [-1, 1]) pile(0, s * Y0, Math.max(m(22), m(X0) + lw), Math.max(m(8), lw * 0.95), 14);
    k.add('stone', k.box(-m(6), m(6), -Y0, Y0, z(6.5), z(11)));

    // ---------- Estais: dois planos, da agulha às bordas do tabuleiro ----------
    const reach = Math.min(196, L - 6), first = 24, cw = Math.max(m(0.9), mf * 1.15), n = Math.max(5, Math.min(22, Math.floor(m(reach - first) / (4.4 * mf)))); // folga de mais de três bicos: os estais continuam legíveis de lado
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (let i = 0; i < n; i++) {
      const f = i / (n - 1), x = first + (reach - first) * f, top = ZX + 6 + (ZT - ZX - 10) * f;
      k.add('cable', k.bar([m(x) * sx, (HW - rw * 0.5) * sy, deckZ(x)], [sx * nt[0] * 0.5, sy * nt[1] * 0.45, z(top)], cw, cw));
      k.add('accent', k.box(m(x) * sx - cw * 0.8, m(x) * sx + cw * 0.8, HW * sy - (sy > 0 ? rw * 1.2 : 0), HW * sy + (sy > 0 ? 0 : rw * 1.2), deckZ(x) - EPS, deckZ(x) + rail + mr * 0.5));
    }

    // ---------- Pilares: gêmeos nos extremos do vão estaiado, depois a cada 45 m ----------
    const pier = (x: number, twin: boolean) => {
      const pw = Math.max(m(4.4), 1.5 * mf), py = Math.max(m(6), pw * 1.1), ht = deckZ(x) - th;
      for (const dx of twin ? [-5, 5] : [0]) { const X = m(x) + Math.sign(dx) * Math.max(m(5), pw * 0.95); for (const s of [-1, 1]) k.add('wall', k.box(X - pw / 2, X + pw / 2, s * py - pw / 2, s * py + pw / 2, z(4), ht + EPS)); k.add('wall', k.box(X - pw * 0.62, X + pw * 0.62, -py - pw * 0.75, py + pw * 0.75, ht - Math.max(z(3), 1.5 * mr), ht + th * 0.5)); }
      pile(m(x), 0, (twin ? Math.max(m(5), pw) : 0) + pw * 0.95, py + pw * 0.95, 7);
    };
    for (const s of [-1, 1]) { if (L > 206) pier(200 * s, true); for (let x = 245; x < L - 14; x += 45) pier(x * s, false); }
    // Cabeceiras: aterro gramado de cada margem.
    let hy = Y0 + lw;
    if (q.banks) for (const s of [-1, 1]) {
      const a = L - 34, t0 = deckZ(L) - th * 0.6, b = HW * 2.6; hy = Math.max(hy, b);
      k.add('lawn', k.hull([[a - 14, b, zb], [L, b, zb], [a - 10, b * 0.92, z(2)], [L, b, z(4)], [a + 6, HW * 1.25, t0], [L, HW * 1.25, t0]].flatMap(([x, y, c]): P3[] => [[m(x) * s, y, c], [m(x) * s, -y, c]])));
      k.add('stone', k.box(...((s > 0 ? [m(a), m(L)] : [-m(L), -m(a)]) as [number, number]), -HW * 1.1, HW * 1.1, zb, t0 + EPS * 2));
    }
    void d;
    return k.finish({ x0: -m(L), x1: m(L), y0: -hy, y1: hy });
  } finally { k.A.dispose(); }
}
