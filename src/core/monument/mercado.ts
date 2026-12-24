import type { Wasm } from '../solids';
import type { Pt } from '../types';
import { EPS, Kit, type BuildOpts, type BuiltMonument, type P3, type PartKey } from './kit';

/**
 * Mercado Municipal Adolpho Lisboa. Conjunto conferido no contorno do OSM (69 × 73 m) e nas fotos do Commons:
 * frente de alvenaria vermelha e amarela com pavilhão do relógio e dois pavilhões de esquina; atrás, galpões de ferro
 * verde com telhado vermelho em níveis, lanternim e vitrais em leque; na beira do rio, o pavilhão de três águas-furtadas
 * e o coreto. Frente (Rua dos Barés) em +x, rio em -x, z = 0 no piso.
 */
export function buildMercado(w: Wasm, o: BuildOpts, q: { river?: boolean } = {}): BuiltMonument {
  const k = new Kit(w, o), { S, V, mf, mr, d } = k;
  try {
    const m = (v: number) => v * S, z = (v: number) => v * V, E: Pt = [1, 0], W: Pt = [-1, 0], N: Pt = [0, 1], So: Pt = [0, -1], zb = -o.belowMm;
    const B = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => k.box(m(x0), m(x1), m(y0), m(y1), z0, z1);
    const plan = (x0: number, x1: number, y0: number, y1: number) => k.poly([[m(x0), m(y0)], [m(x1), m(y0)], [m(x1), m(y1)], [m(x0), m(y1)]]);
    k.add('stone', B(-41, 40, -38, 38, zb, -mr * 0.6)); k.add('road', B(-40.9, 39.9, -37.9, 37.9, -mr * 0.6 - EPS, 0));

    // ==================== Alvenaria da Rua dos Barés ====================
    const quoins = (at: Pt, n: Pt, t: number, z0: number, z1: number, wd: number) => { // faixas amarelas alternadas nos cunhais
      const c = Math.max(z(1.15), 2.6 * mr), kn = Math.max(1, Math.floor((z1 - z0) / c)); k.pilaster(at, n, t, z0, z1, m(wd) * 0.55);
      for (let i = 0; i < kn; i++) k.add('trim', k.onWall(k.rect(t, z0 + ((z1 - z0) * (i + 0.22)) / kn, Math.max(m(wd), 2.6 * mf), ((z1 - z0) / kn) * 0.56), at, n, -EPS, d * 1.15));
    };
    const finial = (x: number, y: number, z0: number, r = 0.55) => k.add('trim', k.lathe(x, y, [[k.t(r, 0.8), z0 - EPS], [k.t(r, 0.8), z0 + z(0.7)], [k.t(r * 0.6, 0.55), z0 + z(0.9)], [k.t(r * 1.05, 0.85), z0 + z(1.5)], [k.t(r * 0.4, 0.45), z0 + z(2.1)]], 12));
    /** Porta de loja em arco abatido, com ombreiras amarelas e folha de enrolar. */
    const shop = (at: Pt, n: Pt, t: number, h = 4.3) => k.win(at, n, t, 0, m(2.1), z(h), { glass: 'accent' });
    const body = (x0: number, x1: number, y0: number, y1: number, h: number) => { const p = plan(x0, x1, y0, y1); k.add('wall', k.prism(p, -0.4, z(h))); k.add('trim', k.prism(k.offset(p, d), -0.4, Math.max(z(0.8), mr))); return p; };
    const crown = (p: ReturnType<typeof plan>, h: number, para: number) => { k.cornice(p, z(h), z(0.7), m(0.6)); k.add('wall', k.ring(p, Math.max(m(0.6), mf * 1.3), z(h) - EPS, z(h + para))); const o = k.offset(p, Math.max(m(0.15), d)); k.add('trim', k.ring(o, Math.max(m(0.9), mf * 2.2), z(h + para) + mr * 0.6 - Math.max(z(0.3), mr), z(h + para) + mr * 0.6)); }; // capeamento só sobre a mureta: o telhado fica à vista

    // Alas térreas.
    const XF = 34.5, wing = body(24, XF, -34, 34, 6.4); crown(wing, 6.4, 1.2); k.add('roof', k.prism(k.offset(wing, -Math.max(m(0.6), mf * 1.3)), z(6.3), z(6.9)));
    for (const s of [-1, 1]) { const a = Math.min(m(7.4), m(21.8)), b = m(21.8), c = Math.max(1, Math.min(5, Math.floor((b - a) / (6.2 * mf)))), st = (b - a) / c; for (let i = 0; i < c; i++) { shop([m(XF), 0], E, s * (a + st * (i + 0.5))); if (i) k.pilaster([m(XF), 0], E, s * (a + st * i), 0, z(6), m(0.8)); } }
    // Pavilhões de esquina, de dois pavimentos, com frontãozinho de 1906.
    for (const s of [-1, 1]) {
      const y0 = s > 0 ? 22 : -35, y1 = y0 + 13, yc = (y0 + y1) / 2, p = body(20.5, 36, y0, y1, 12.4); crown(p, 12.4, 1.3); k.cornice(p, z(6.4), z(0.6), m(0.45));
      k.roof('roof', m(28.25), m(yc), m(7.75) - Math.max(m(1), 2 * mf), m(6.5) - Math.max(m(1), 2 * mf), z(12.4), z(2.6), 1);
      for (const [at, n, L] of [[[m(36), m(yc)], E, 13], [[m(28.25), m(s > 0 ? y1 : y0)], s > 0 ? N : So, 15.5], [[m(20.5), m(yc)], W, 13], [[m(28.25), m(s > 0 ? y0 : y1)], s > 0 ? So : N, 15.5]] as [Pt, Pt, number][]) {
        const up = n === W || (n[1] !== 0 && n[1] !== s); // faces internas: só o andar de cima fica livre
        for (const e of [-1, 1]) quoins(at, n, e * (m(L / 2) - Math.max(m(0.9), 1.4 * mf)), z(up ? 7 : 0.8), z(12), 1.8);
        if (!up) for (const e of [-1, 1]) { shop(at, n, e * m(L * 0.29)); } if (!up) k.win(at, n, 0, z(1.2), m(1.8), z(3.2), { kind: 'rect', glass: 'accent' });
        for (const e of [-1, 1]) k.win(at, n, e * m(L * 0.29), z(7.6), m(1.4), z(3), { kind: 'rect', hood: 'gable', glass: 'accent' });
        k.row(at, n, -m(1.9), m(1.9), 3, z(7.6), m(0.8), z(3.5), { glass: 'accent' });
        if (!up) { const h0 = z(13.7), hw = m(2.4); k.add('wall', k.onWall(k.poly([[-hw, h0 - z(1.4)], [hw, h0 - z(1.4)], [hw, h0 + z(1.5)], [0, h0 + z(2.6)], [-hw, h0 + z(1.5)]]), at, n, -Math.max(m(0.9), 2 * mf), -0.02)); k.add('trim', k.onWall(k.poly([[-hw * 1.15, h0 + z(1.2)], [hw * 1.15, h0 + z(1.2)], [hw * 1.15, h0 + z(1.2) + mr], [0, h0 + z(2.9) + mr], [-hw * 1.15, h0 + z(1.2) + mr]]), at, n, -Math.max(m(1), 2.2 * mf), d)); k.add('trim', k.onWall(k.rect(0, h0 + z(0.1), hw * 1.1, Math.max(z(0.8), mr)), at, n, -EPS, d)); finial(at[0] - n[0] * m(0.5), at[1] - n[1] * m(0.5), h0 + z(2.9), 0.5); }
      }
      for (const x of [21.2, 35.3]) for (const y of [y0 + 0.7, y1 - 0.7]) finial(m(x), m(y), z(13.8));
    }
    // Pavilhão central com portal, cartela e torre do relógio.
    {
      const p = body(22.5, 37.2, -7.2, 7.2, 14.6), F: Pt = [m(37.2), 0]; crown(p, 14.6, 1.6); k.cornice(p, z(6.6), z(0.6), m(0.5));
      k.roof('roof', m(29.9), 0, m(7.3) - Math.max(m(1), 2 * mf), m(7.2) - Math.max(m(1), 2 * mf), z(14.6), z(1.9), 1);
      for (const [at, n, L] of [[F, E, 14.4], [[m(29.9), m(7.2)], N, 14.7], [[m(29.9), -m(7.2)], So, 14.7]] as [Pt, Pt, number][]) for (const e of [-1, 1]) quoins(at, n, e * (m(L / 2) - Math.max(m(0.9), 1.4 * mf)), z(n === E ? 0.8 : 7.2), z(14.2), 1.8);
      for (const e of [-1, 1]) { k.win(F, E, e * m(4.7), z(1.4), m(1.5), z(3), { kind: 'rect', hood: 'gable', glass: 'accent' }); k.row(F, E, e * m(4.7) - m(1.3), e * m(4.7) + m(1.3), 2, z(7.8), m(0.85), z(3.9), { glass: 'accent' }); }
      k.win(F, E, 0, 0, m(4.4), z(5.7), { kind: 'rect' }); // portal aberto
      const lun = z(7), lr = Math.max(m(2.6), 3 * mf); k.win(F, E, 0, lun, 2 * lr, Math.max(z(2.8), lr * V / S), { kind: 'arch' });
      for (let i = 1; i < 6; i++) { const a = (Math.PI * i) / 6; k.add('metal', k.onWall(k.poly([[-mf * 0.35 * Math.sin(a), lun + mf * 0.35 * Math.cos(a)], [mf * 0.35 * Math.sin(a), lun - mf * 0.35 * Math.cos(a)], [lr * 0.95 * Math.cos(a) + mf * 0.35 * Math.sin(a), lun + lr * 0.95 * Math.sin(a) - mf * 0.35 * Math.cos(a)], [lr * 0.95 * Math.cos(a) - mf * 0.35 * Math.sin(a), lun + lr * 0.95 * Math.sin(a) + mf * 0.35 * Math.cos(a)]]), F, E, -d - 0.05, -0.02)); }
      k.add('base', k.onWall(k.rect(0, z(11.3), m(5), Math.max(z(1.5), 2 * mr)), F, E, -EPS, d)); k.add('trim', k.onWall(k.A.keep(k.rect(0, z(11.3) - mf, m(5) + 2 * mf, Math.max(z(1.5), 2 * mr) + 2 * mf).subtract(k.rect(0, z(11.3), m(5), Math.max(z(1.5), 2 * mr)))), F, E, -EPS, d * 1.5));
      const tx = 35, h0 = z(16.2); // torre do relógio
      k.add('wall', B(tx - 2.2, tx + 2, -2.4, 2.4, z(14.4), z(20.6))); const tp = plan(tx - 2.2, tx + 2, -2.4, 2.4); k.cornice(tp, z(20.8), z(0.7), m(0.5)); k.cornice(tp, h0 + mr, z(0.5), m(0.3));
      for (const e of [-1, 1]) { k.pilaster([m(tx + 2), 0], E, e * m(2), h0, z(20.4), m(0.7)); k.add('trim', k.onWall(k.poly([[e * m(2.3), h0 - EPS], [e * m(4.6), h0 - EPS], [e * m(4.4), h0 + z(0.8)], [e * m(3), h0 + z(1.5)], [e * m(2.3), h0 + z(3.4)]]), [m(tx + 1.4), 0], E, -Math.max(m(1.4), 2 * mf), 0)); }
      const cr = Math.max(m(1.35), 2 * mf); k.add('trim', k.onWall(k.disc(0, z(18.4), cr + mf), [m(tx + 2), 0], E, -EPS, d)); k.add('base', k.onWall(k.disc(0, z(18.4), cr), [m(tx + 2), 0], E, -EPS * 2, d * 1.6)); // mostrador
      if (cr > 2.2 * mf) for (const [a, l] of [[Math.PI / 2, 0.75], [Math.PI * 0.2, 0.55]]) k.add('glass', k.onWall(k.poly([[-mf * 0.3, z(18.4) - mf * 0.3], [mf * 0.3, z(18.4) - mf * 0.3], [cr * l * Math.cos(a) + mf * 0.3, z(18.4) + cr * l * Math.sin(a)], [cr * l * Math.cos(a) - mf * 0.3, z(18.4) + cr * l * Math.sin(a)]]), [m(tx + 2), 0], E, d * 1.5, d * 1.6 + mr * 0.6));
      k.add('wall', B(tx - 1.2, tx + 1.2, -1.5, 1.5, z(20.6), z(23))); k.add('trim', k.onWall(k.arch(0, z(20.7), Math.max(m(3.4), 3 * mf), z(3.4)), [m(tx + 1.2), 0], E, -Math.max(m(2.6), 2 * mf), d * 0.4)); k.cut('trim', k.onWall(k.arch(0, z(20.9), Math.max(m(1.7), mf), z(2.2)), [m(tx + 1.2), 0], E, -d, 2)); finial(m(tx), 0, z(24), 0.6);
      for (const e of [-1, 1]) { finial(m(36.4), e * m(6.5), z(16.2)); finial(m(36.4), e * m(3.6), z(16.2)); finial(m(23.2), e * m(6.5), z(16.2)); }
    }

    // ==================== Galpões de ferro ====================
    /** Vedação de ferro: vidro escuro entre montantes e travessas verdes, sobre mureta. */
    const iron = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, key: PartKey = 'metal') => {
      const p = plan(x0, x1, y0, y1); k.add('glass', k.prism(p, -0.4, z(z1))); k.add('base', k.prism(k.offset(p, d), -0.4, z(z0)));
      for (const zz of [z0, (z0 + z1) / 2, z1 - 0.3]) k.add(key, k.prism(k.offset(p, d), z(zz) - 0.02, z(zz) + Math.max(mr, z(0.3))));
      for (const [at, n, L] of [[[m(x1), m((y0 + y1) / 2)], E, m(y1 - y0)], [[m(x0), m((y0 + y1) / 2)], W, m(y1 - y0)], [[m((x0 + x1) / 2), m(y1)], N, m(x1 - x0)], [[m((x0 + x1) / 2), m(y0)], So, m(x1 - x0)]] as [Pt, Pt, number][]) { const c = Math.max(2, Math.round(L / Math.max(m(2.2), 3 * mf))); for (let i = 0; i <= c; i++) k.add(key, k.onWall(k.rect(-L / 2 + (L * i) / c, z(z0), mf, z(z1 - z0)), at, n, -EPS, d)); }
      return p;
    };
    /** Faixa de venezianas: lâminas horizontais em relevo. */
    const louver = (p: ReturnType<typeof plan>, z0: number, z1: number) => { k.add('metal', k.prism(p, z(z0) - EPS, z(z1) + EPS)); const c = Math.floor((z(z1) - z(z0)) / (2 * mr)); for (let i = 0; i < c; i++) { const a = z(z0) + (i + 0.25) * ((z(z1) - z(z0)) / c); k.add('metal', k.prism(k.offset(p, d), a, a + mr)); } };
    /** Vitral em leque num tímpano semicircular: anéis de vidro colorido e raios de ferro. */
    const fan = (at: Pt, n: Pt, t: number, z0: number, r: number, kz = 1) => {
      const ann = (a: number, b: number) => k.A.keep(k.disc(t, z0, a, a * kz).subtract(k.disc(t, z0, Math.max(0.01, b), Math.max(0.01, b * kz)))), up = k.rect(t, z0, 4 * r, 2 * r * kz);
      const g = (a: number, b: number, key: PartKey, h: number) => k.add(key, k.onWall(k.A.keep(ann(a, b).intersect(up)), at, n, -EPS * 2, h));
      k.add('glass', k.onWall(k.A.keep(k.disc(t, z0, r, r * kz).intersect(up)), at, n, -EPS, d * 0.3)); g(r, r - 1.1 * mf, 'metal', d); if (r > 5 * mf) { g(r * 0.8, r * 0.62, 'domeDetail', d * 0.7); g(r * 0.4, r * 0.4 - mf, 'metal', d); }
      const c = Math.max(3, Math.min(11, Math.floor((Math.PI * r) / (3 * mf)))); for (let i = 1; i < c; i++) { const a = (Math.PI * i) / c, u: Pt = [Math.cos(a), Math.sin(a) * kz], v: Pt = [-Math.sin(a) * mf * 0.5, Math.cos(a) * mf * 0.5], b = r * (r > 5 * mf ? 0.36 : 0.1); k.add('metal', k.onWall(k.poly([[t + u[0] * b + v[0], z0 + u[1] * b + v[1]], [t + u[0] * b - v[0], z0 + u[1] * b - v[1]], [t + u[0] * r * 0.97 - v[0], z0 + u[1] * r * 0.97 - v[1]], [t + u[0] * r * 0.97 + v[0], z0 + u[1] * r * 0.97 + v[1]]]), at, n, -EPS, d)); }
    };
    const crest = (x0: number, x1: number, y: number, zz: number) => k.add('roof', k.box(m(x0), m(x1), m(y) - mf * 0.6, m(y) + mf * 0.6, zz - EPS * 3, zz + Math.max(mr, z(0.4))));

    // Pavilhões laterais (peixe e carne): vedação aberta, marquise, venezianas, abóbada abatida e lanternim.
    for (const s of [-1, 1]) {
      const yc = s * 26, a = 6.4, x0 = -16, x1 = 20.4; iron(x0 + 0.5, x1, yc - 6, yc + 6, 1.1, 4.8);
      k.add('roof', k.hull([[x0 - 2.6, a + 2.8, 4.6], [x1, a + 2.8, 4.6], [x0 - 2.6, a + 2.8, 4.9], [x1, a + 2.8, 4.9], [x0 + 0.2, a - 0.3, 6.3], [x1, a - 0.3, 6.3]].flatMap(([x, y, c]): P3[] => [[m(x), m(yc) + m(y), z(c)], [m(x), m(yc) - m(y), z(c)]])));
      for (let x = x0 - 2; x < x1; x += Math.max(4.4, (5 * mf) / S)) for (const e of [-1, 1]) k.add('metal', k.cyl(m(x), m(yc) + e * m(a + 2.2), -0.3, z(4.8), k.t(0.25, 0.6)));
      const lp = plan(x0, x1, yc - a, yc + a); louver(lp, 6.2, 7.6);
      const rise = 3.5, arc = (r: number, up: number): Pt[] => { const hw = m(a) + r, h = z(rise) + up, R = (hw * hw + h * h) / (2 * h), a0 = Math.asin((R - h) / R); return Array.from({ length: 25 }, (_, i): Pt => { const g = a0 + ((Math.PI - 2 * a0) * i) / 24; return [R * Math.cos(g), z(7.6) + h - R + R * Math.sin(g)]; }); };
      const ax: Pt = [m(x0), m(yc)]; k.add('roof', k.onWall(k.poly(arc(m(0.4), 0)), [m(x1), m(yc)], W, 0, m(x1 - x0) - Math.max(m(0.8), 2 * d)));
      k.add('metal', k.onWall(k.poly(arc(m(0.5), mr * 0.6)), ax, W, -Math.max(m(1.2), 3 * d), 0)); k.add('metal', k.onWall(k.A.keep(k.poly(arc(m(0.5), mr * 0.6)).subtract(k.offset(k.poly(arc(0, 0)), -Math.max(m(0.35), mf)))), ax, W, -EPS, d * 1.4));
      fan(ax, W, 0, z(7.7), m(a) * 0.62, (z(rise) * 0.84) / (m(a) * 0.62));
      for (const e of [-1, 1]) for (const [t, r] of [[4.7, 0.62], [3.95, 0.4]]) k.add('metal', k.onWall(k.disc(e * m(t), z(7.6 + r * 1.3), k.t(r, 0.8)), ax, W, -EPS, d));
      const lq = plan(x0 + 0.2, x1, yc - 1.9, yc + 1.9); louver(lq, 10.7, 12.3); k.roof('roof', m((x0 + x1) / 2), m(yc), m((x1 - x0) / 2 + 0.5), m(2.5), z(12.3), z(1.3), 0, 'x'); crest(x0, x1, yc, z(13.6));
      k.add('metal', k.onWall(k.poly([[-m(2.1), z(10.6)], [m(2.1), z(10.6)], [m(2.1), z(12.4)], [0, z(13.7)], [-m(2.1), z(12.4)]]), [m(x0), m(yc)], W, -0.3, d)); const gr = Math.max(m(0.85), 1.6 * mf); k.add('gold', k.onWall(k.A.keep(k.disc(0, z(12), gr).subtract(k.disc(0, z(12), Math.max(0.05, gr - mf)))), [m(x0), m(yc)], W, 0, 2 * d), k.onWall(k.disc(0, z(12), mf * 0.6), [m(x0), m(yc)], W, 0, 2 * d));
      k.add('roof', k.lathe(m(x0) + mf * 0.4, m(yc), [[mf * 0.7, z(13.3)], [mf * 0.5, z(14.3)], [mf * 0.75, z(14.7)], [mf * 0.45, z(15.6)]], 8));
    }
    // Galpão central em três níveis de telhado, com claraboia.
    {
      iron(-13, 24, -17, 17, 1.1, 5); k.roof('roof', m(5.5), 0, m(19), m(18.6), z(5), z(6.2), 0.55, 'x');
      const c1 = plan(-9, 21, -8.6, 8.6); louver(c1, 7, 9.4); k.roof('roof', m(6), 0, m(15.8), m(9.4), z(9.4), z(3.3), 0.4, 'x'); const c2 = plan(-6, 18, -2.4, 2.4); louver(c2, 11.2, 12.9); k.roof('roof', m(6), 0, m(12.6), m(3), z(12.9), z(1.4), 0, 'x'); crest(-6, 18, 0, z(14.3));
    }
    // Pavilhão da beira do rio: ferro e vidro, telhado de quatro águas e três águas-furtadas.
    {
      const x0 = -36, x1 = -19, y0 = 20.5; iron(x0, x1, -y0, y0, 1.3, 6); k.roof('roof', m((x0 + x1) / 2), 0, m((x1 - x0) / 2 + 1.2), m(y0 + 1.2), z(6), z(4), 1, 'y');
      const r = 7.2; k.add('roof', k.box(m(-27.5) - mf * 0.6, m(-27.5) + mf * 0.6, -m(y0 - r), m(y0 - r), z(9.6), z(10) + Math.max(mr, z(0.4))));
      for (const y of [-13.5, 0, 13.5]) for (const [X, n] of [[x0 - 1, W], [x1 + 1, E]] as [number, Pt][]) {
        const at: Pt = [m(X), m(y)], h0 = z(6), hw = m(3.2), hh = z(3.6), tri: Pt[] = [[-hw, h0], [hw, h0], [0, h0 + hh]];
        k.add('metal', k.onWall(k.poly(tri), at, n, -m(1.6), 0)); fan(at, n, 0, h0 + mr * 0.6, Math.min(hw * 0.52, hh * 0.5));
        const ro = Math.max(m(0.5), mf), cap: Pt[] = [[-hw - ro, h0 - z(0.5)], [-hw - ro, h0 + mr], [0, h0 + hh + mr * 1.4], [hw + ro, h0 + mr], [hw + ro, h0 - z(0.5)], [hw, h0], [0, h0 + hh], [-hw, h0]];
        k.add('roof', k.onWall(k.poly(cap), at, n, -m(9), Math.max(m(0.7), d)));
        k.add('roof', k.onWall(k.poly(tri), at, n, -m(9), -m(1.4))); k.add('metal', k.onWall(k.rect(0, 0, hw * 1.7, z(5.4)), at, n, -m(1.2), -m(0.6))); k.add('glass', k.onWall(k.rect(0, z(0.2), hw * 1.35, z(4.3)), at, n, -m(1.4), -m(0.6) + mf * 0.5));
        k.add('roof', k.lathe(at[0] - n[0] * m(0.4), at[1], [[mf * 0.7, h0 + hh], [mf * 0.45, h0 + hh + z(1.4)]], 8));
      }
      k.add('base', B(-28.1, -26.9, -9, 9, z(9.8), z(12.2))); k.add('wall', k.ring(plan(-28.1, -26.9, -9, 9), mf, z(12.2) - mr, z(12.2) + mr * 0.5)); // letreiro
      const lt = z(1.2); if (lt > 1.1) { for (let i = 0; i < 9; i++) k.add('wall', B(-28.4, -26.6, -7.7 + i * 1.75, -6.9 + i * 1.75, z(10.6), z(11.7))); }
    }
    // Coreto octogonal.
    {
      const x = m(-27), y = m(29.8), r = m(4.2), oc = k.poly(k.ngon(r, r, 8, x, y)); k.add('base', k.prism(k.offset(oc, d), -0.3, z(1))); k.add('glass', k.prism(oc, -0.3, z(4.6))); for (const [a, b] of k.ngon(r, r, 8, x, y)) k.add('metal', k.cyl(a, b, -0.3, z(4.8), k.t(0.3, 0.7))); k.add('metal', k.prism(k.offset(oc, d), z(3.4), z(4.7)));
      k.add('roof', k.hull([...k.ngon(r * 1.3, r * 1.3, 8, x, y).flatMap((p): P3[] => [[p[0], p[1], z(4.6)], [p[0], p[1], z(4.6) + mr * 0.7]]), ...k.ngon(r * 0.8, r * 0.8, 8, x, y).map((p): P3 => [p[0], p[1], z(6.4)]), ...k.ngon(r * 0.2, r * 0.2, 8, x, y).map((p): P3 => [p[0], p[1], z(7.6)])]));
      k.add('roof', k.lathe(x, y, [[mf * 0.8, z(7.3)], [mf * 0.5, z(8.6)], [mf * 0.8, z(9)], [mf * 0.45, z(10.2)]], 8));
    }
    // Mureta e gradil do lado do rio.
    const e = m(0.6); k.balustrade([[m(-10), m(37) + 0, 0], [m(-40) + e, m(37), 0], [m(-40) + e, -m(37), 0], [m(-10), -m(37), 0]] as P3[], z(1.8), { panel: 'metal', cap: 'metal', post: 9 });
    let X0 = -41;
    if (q.river) { // cais e lâmina do Rio Negro
      X0 = -58; k.add('stone', k.hull([[-41, zb], [-41, -mr], [-45, zb], [-45, -o.podiumMm * 0.7]].flatMap(([x, c]): P3[] => [[m(x) + (x === -41 ? 0.3 : 0), m(38), c], [m(x) + (x === -41 ? 0.3 : 0), -m(38), c]]))); k.add('river', B(-58, -42, -38, 38, zb, -o.podiumMm * 0.85));
      for (const [y, l] of [[-22, 9], [4, 12], [25, 8]]) { const h0 = -o.podiumMm * 0.85; k.add('base', k.hull([...k.rectPts(m(l * 0.36), m(1.6), m(-51), m(y)).map((p): P3 => [p[0], p[1], h0 - 0.2]), ...k.rectPts(m(l * 0.42), m(2), m(-51), m(y)).map((p): P3 => [p[0], p[1], h0 + z(1.4)]), [m(-51 + l * 0.62), m(y), h0 + z(1.7)]])); k.add('metal', k.box(m(-51 - l * 0.3), m(-51 + l * 0.25), m(y - 1.5), m(y + 1.5), h0 + z(1), h0 + z(3.4))); k.add('roof', k.box(m(-51 - l * 0.36), m(-51 + l * 0.3), m(y - 1.9), m(y + 1.9), h0 + z(3.2), h0 + z(3.2) + Math.max(mr, z(0.4)))); } // barcos regionais
    }
    return k.finish({ x0: m(X0), x1: m(40), y0: -m(38), y1: m(38) });
  } finally { k.A.dispose(); }
}
