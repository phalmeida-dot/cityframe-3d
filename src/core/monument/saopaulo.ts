import type { Wasm } from '../solids';
import { EPS, Kit, type BuildOpts, type BuiltMonument, type P3, type PartKey } from './kit';

/**
 * Marcos de São Paulo com modelagem dedicada (v2.2, detalhamento foto-fiel no padrão do Teatro Amazonas).
 * Frente em +x, z = 0 no piso; tudo sólido fechado, como os demais monumentos.
 */
type Solid = ReturnType<Kit['box']>;

/** Árvore estilizada: tronco e copa, ligada ao piso. */
function tree(k: Kit, x: number, y: number, z0: number, hM: number, rM: number) {
  const m = (v: number) => v * k.S, rt = Math.max(m(0.35), 0.55 * k.mf), rc = Math.max(m(rM), 1.6 * k.mf), H = Math.max(hM * k.V, 4 * k.mr);
  k.add('stone', k.cyl(m(x), m(y), z0 - EPS, z0 + H * 0.45, rt));
  k.add('lawn', k.ball(m(x), m(y), z0 + H * 0.62, rc, (H * 0.42) / rc));
}

/** MASP (Lina Bo Bardi, 1968): caixa de vidro de ~74 × 29 m suspensa a ~8 m por dois pórticos vermelhos, com vão livre embaixo. */
export function buildMasp(w: Wasm, o: BuildOpts): BuiltMonument {
  const k = new Kit(w, o), { S, V, mf, mr, d } = k;
  try {
    const m = (v: number) => v * S, z = (v: number) => v * V, zb = -o.belowMm;
    const B = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => k.box(m(x0), m(x1), m(y0), m(y1), z0, z1);
    // Belvedere: esplanada em mosaico português sob o vão livre, em faixas alternadas.
    k.add('stone', B(-48, 48, -30, 30, zb, -mr * 0.6));
    k.add('road', B(-47.8, 47.8, -29.8, 29.8, -mr * 0.6 - EPS, 0));
    const bw = Math.max(m(1.6), 2.2 * mf);
    for (let y = -28, i = 0; y < 28; y += bw / S, i++) if (i % 2 === 0) k.add('base', k.box(-m(46), m(46), m(y), Math.min(m(28), m(y) + bw * 0.5), -EPS, mr * 0.35));
    // Muretas do mirante nas bordas norte e sul da esplanada.
    const mw = Math.max(m(0.6), 1.2 * mf) / S;
    for (const sy of [-1, 1]) for (const [x0, x1] of [[-47.6, -18], [18, 47.6]]) {
      const ya = sy > 0 ? 28.6 - mw : -28.6, yb = sy > 0 ? 28.6 : -28.6 + mw;
      k.add('base', k.box(m(x0), m(x1), m(ya), m(yb), -EPS, Math.max(z(1.0), 2 * mr)));
    }
    // Nível inferior (subsolo semienterrado com auditório e biblioteca): terraço rebaixado na borda sul, com faixa de vidro,
    // escadaria larga e rampa, deixando o vão livre sob a caixa totalmente aberto.
    const ZL = -Math.max(z(2.4), 3 * mr);
    k.add('road', B(-34, 34, -29.6, -24.6, zb, ZL));
    k.add('wall', B(-34, 34, -24.6, -23.6, zb, mr * 0.3));
    k.add('glass', B(-33, 33, -24.6 - d * 0.3, -24.6 + EPS, ZL + mr, ZL + Math.max(z(1.8), 2 * mr)));
    for (let x = -32; x <= 32.01; x += 2.6) k.add('metal', k.box(m(x) - mf / 2, m(x) + mf / 2, -m(24.6) - d * 0.6, -m(24.6) + EPS, ZL + mr * 0.8, ZL + Math.max(z(1.9), 2.2 * mr)));
    const nS = 5, run = Math.max(m(0.6), mf * 1.1);
    for (let i = 0; i < nS; i++) k.add('trim', k.box(-m(11), m(11), -m(23.6) - (i + 1) * run, -m(23.6) + EPS, zb, ZL * ((i + 1) / (nS + 0.5)) + mr * 0.2));
    k.add('trim', k.hull([[m(13), -m(23.6), mr * 0.3], [m(16.5), -m(23.6), mr * 0.3], [m(13), -m(23.6) - nS * run, ZL + mr * 0.2], [m(16.5), -m(23.6) - nS * run, ZL + mr * 0.2]].flatMap(([x, y, zz]): P3[] => [[x, y, zz], [x, y, zb]])));
    // Espelho d'água e canteiros do Parque Trianon na borda norte.
    k.add('base', B(-31, 31, 24.4, 27.8, -EPS, mr * 0.6));
    k.add('river', B(-30.4, 30.4, 24.9, 27.3, -EPS, mr * 0.35));
    for (const x of [-40, -35, 35, 40]) tree(k, x, 25.5, 0, 9, 3.2);
    for (const x of [-42, 42]) for (const y of [-20, 20]) tree(k, x, y, 0, 8, 2.8);

    // Caixa suspensa: laje inferior (piso da galeria), cortina de vidro e laje de cobertura.
    const ZU = 8.2, ZT = 18.6, HX = 37, HY = 14.5;
    k.add('wall', B(-HX, HX, -HY, HY, z(ZU), z(ZU + 1.0)));
    k.add('wall', B(-HX, HX, -HY, HY, z(ZT), z(ZT + 1.4)));
    k.add('trim', B(-HX - 0.3, HX + 0.3, -HY - 0.3, HY + 0.3, z(ZT + 1.4) - mr, z(ZT + 1.4) + mr * 0.6));
    k.add('glass', B(-HX + 0.3, HX - 0.3, -HY + 0.3, HY - 0.3, z(ZU + 1.0) - EPS, z(ZT) + EPS));
    // Caixilhos: montantes verticais a cada ~2,1 m e travessas horizontais nas 4 faces.
    const prot = Math.max(d * 0.9, mr * 0.8), mw2 = Math.max(m(0.22), mf * 0.9), zg0 = z(ZU + 1.0), zg1 = z(ZT);
    const mull = (x: number, y: number, nx: number, ny: number) => {
      if (nx) k.add('trim', k.box(nx > 0 ? m(x) - EPS : m(x) - prot, nx > 0 ? m(x) + prot : m(x) + EPS, m(y) - mw2 / 2, m(y) + mw2 / 2, zg0, zg1));
      else k.add('trim', k.box(m(x) - mw2 / 2, m(x) + mw2 / 2, ny > 0 ? m(y) - EPS : m(y) - prot, ny > 0 ? m(y) + prot : m(y) + EPS, zg0, zg1));
    };
    const stepX = Math.max(2.1, (2.4 * mf) / S);
    for (const ny of [-1, 1]) { const n = Math.floor((2 * (HX - 0.8)) / stepX); for (let i = 0; i <= n; i++) mull(-(HX - 0.8) + ((2 * (HX - 0.8)) * i) / n, ny * HY, 0, ny); }
    for (const nx of [-1, 1]) { const n = Math.floor((2 * (HY - 0.8)) / stepX); for (let i = 0; i <= n; i++) mull(nx * HX, -(HY - 0.8) + ((2 * (HY - 0.8)) * i) / n, nx, 0); }
    for (const f of [0.25, 0.5, 0.75]) {
      const zc = zg0 + (zg1 - zg0) * f, th = Math.max(mr * 0.9, z(0.18));
      k.add('trim', B(-HX - prot / S, HX + prot / S, -HY - prot / S, HY + prot / S, zc - th / 2, zc + th / 2));
    }
    // Laje intermediária entre os dois níveis de galeria.
    k.add('metal', B(-HX - prot * 0.5 / S, HX + prot * 0.5 / S, -HY - prot * 0.5 / S, HY + prot * 0.5 / S, z(13.2), z(13.2) + Math.max(mr, z(0.45))));

    // Dois pórticos vermelhos: quatro pilares robustos fora da caixa e duas grandes vigas protendidas sobre a cobertura.
    const px = 27.5, yc = 15.9, pw = Math.max(m(2.8), 2.6 * mf), pd = Math.max(m(2.4), 2.6 * mf), ZB = 22.8;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const x = sx * px, y = sy * yc;
        k.add('accent', k.box(m(x) - pd / 2, m(x) + pd / 2, m(y) - pw / 2, m(y) + pw / 2, -EPS, z(ZB)));
        k.add('accent', k.box(m(x) - pd * 0.12, m(x) + pd * 0.12, sy > 0 ? m(y) + pw / 2 - EPS : m(y) - pw / 2 - d * 0.5, sy > 0 ? m(y) + pw / 2 + d * 0.5 : m(y) - pw / 2 + EPS, z(0.5), z(ZB - 0.8)));
      }
      const x = sx * px, yb = m(yc) + pw / 2;
      k.add('accent', k.hull([[m(x) - pd / 2, -yb, z(ZT + 1.4) - EPS], [m(x) + pd / 2, -yb, z(ZT + 1.4) - EPS], [m(x) - pd / 2, yb, z(ZT + 1.4) - EPS], [m(x) + pd / 2, yb, z(ZT + 1.4) - EPS],
        [m(x) - pd / 2, -yb, z(ZB - 0.9)], [m(x) + pd / 2, -yb, z(ZB - 0.9)], [m(x) - pd / 2, yb, z(ZB - 0.9)], [m(x) + pd / 2, yb, z(ZB - 0.9)],
        [m(x) - pd / 2, 0, z(ZB)], [m(x) + pd / 2, 0, z(ZB)]]));
      for (const sy of [-1, 1]) k.add('accent', k.box(m(x) - pd * 0.62, m(x) + pd * 0.62, sy * yb - pw * 0.18, sy * yb + pw * 0.18, z(ZB - 1.4), z(ZB - 0.2)));
    }
    for (const sy of [-1, 1]) k.add('accent', k.box(-m(px) - pd / 2, m(px) + pd / 2, sy * m(HY - 2.2) - pw * 0.22, sy * m(HY - 2.2) + pw * 0.22, z(ZT + 1.4) - EPS, z(ZT + 1.4) + Math.max(z(1.2), 2 * mr)));
    k.add('metal', B(-8, 8, -4.5, 4.5, z(ZT + 1.4) - EPS, z(ZT + 1.4) + Math.max(z(1.6), 2.5 * mr)));
    for (const x of [-18, 18]) k.add('glass', B(x - 3, x + 3, -2, 2, z(ZT + 1.4) - EPS, z(ZT + 1.4) + Math.max(z(0.9), 1.8 * mr)));
    return k.finish({ x0: -m(48), x1: m(48), y0: -m(30), y1: m(30) });
  } finally { k.A.dispose(); }
}

/** Segmento de membro orgânico: casco convexo de duas "esferas" (em mm) ao longo de a → b. */
function limb(k: Kit, a: P3, b: P3, ra: number, rb = ra): Solid {
  ra = Math.max(ra, 0.62 * k.mf); rb = Math.max(rb, 0.62 * k.mf);
  const pts: P3[] = [];
  const dirs = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [0.7, 0.7, 0], [-0.7, 0.7, 0], [0.7, -0.7, 0], [-0.7, -0.7, 0], [0.7, 0, 0.7], [-0.7, 0, 0.7], [-0.7, 0, -0.7], [0.7, 0, -0.7], [0, 0.7, 0.7], [0, -0.7, 0.7], [0, 0.7, -0.7], [0, -0.7, -0.7]];
  for (const [p, r] of [[a, ra], [b, rb]] as [P3, number][]) for (const [u, v, q] of dirs) pts.push([p[0] + u * r, p[1] + v * r, p[2] + q * r]);
  return k.hull(pts);
}

/** Monumento às Bandeiras (Victor Brecheret, 1953): ~50 × 11 × 8,4 m, grupo escultórico em granito em forma de nau puxada por cavalos e homens. */
export function buildBandeiras(w: Wasm, o: BuildOpts): BuiltMonument {
  const k = new Kit(w, o), { S, V, mf, mr } = k;
  try {
    const m = (v: number) => v * S, z = (v: number) => v * V, zb = -o.belowMm;
    const B = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => k.box(m(x0), m(x1), m(y0), m(y1), z0, z1);
    // Praça Armando de Sales Oliveira: calçadas e gramados do Ibirapuera.
    k.add('stone', B(-34, 34, -16, 16, zb, -mr * 0.6)); k.add('road', B(-33.8, 33.8, -15.8, 15.8, -mr * 0.6 - EPS, 0));
    for (const sy of [-1, 1]) k.add('lawn', k.box(-m(33), m(33), sy > 0 ? m(12.2) : -m(15.4), sy > 0 ? m(15.4) : -m(12.2), -EPS, mr * 0.45));
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) tree(k, sx * 29, sy * 13.8, 0, 8, 2.6);
    // Espelho d'água envolvente com borda e base monumental escalonada em granito.
    k.add('base', B(-30.5, 30.5, -11.4, 11.4, -EPS, mr * 0.7));
    k.add('river', B(-29.6, 29.6, -10.5, 10.5, -EPS, mr * 0.45));
    k.add('base', B(-26.5, 26.5, -6.6, 6.6, -EPS, z(0.6)));
    k.add('base', B(-25.2, 25.2, -5.5, 5.5, z(0.6) - EPS, z(1.2)));
    k.add('base', B(-24.2, 24.2, -4.7, 4.7, z(1.2) - EPS, z(1.8)));
    k.add('trim', k.box(m(25.2) - EPS, m(25.2) + Math.max(k.d * 0.6, mr * 0.5), -m(2.2), m(2.2), z(0.7), z(1.1)));
    for (let i = 0; i < 3; i++) k.add('base', k.box(m(26.5), m(26.5) + (3 - i) * Math.max(m(0.5), mf), -m(3), m(3), -EPS, z(0.6) * ((i + 1) / 3.2)));

    const ZB0 = 1.8, Z0 = z(ZB0) - EPS, key: PartKey = 'wall';
    const P = (x: number, y: number, zz: number): P3 => [m(x), m(y), z(zz)];
    // Núcleo baixo e alongado (o "casco" da nau), que sobe suavemente da popa à proa; as figuras ficam em relevo sobre ele.
    const prof: [number, number, number][] = [[-23.5, 2.6, 3.0], [-18, 3.4, 3.4], [-12, 4.0, 3.7], [-6, 4.5, 3.9], [0, 5.0, 4.0], [6, 5.4, 4.0], [11, 5.6, 3.9]];
    for (let i = 0; i < prof.length - 1; i++) {
      const [xa, ha, wa] = prof[i], [xb, hb, wb] = prof[i + 1];
      k.add(key, k.hull([xa, xb].flatMap((x, j) => { const ww = j ? wb : wa, h = j ? hb : ha; return [-1, 1].flatMap((s): P3[] => [P(x, s * ww, ZB0 - 0.1), P(x, s * ww * 0.9, h)]); })));
    }
    const fig = Math.max(m(0.62), 1.05 * mf);
    /** Figura humana inclinada para frente puxando: pés em (x, y, zp), corpo inclinado para +x. */
    const puller = (x: number, y: number, zp: number, hgt: number, lean = 0.38) => {
      const hip = zp + hgt * 0.46, sh = zp + hgt * 0.8, dx = hgt * lean;
      k.add(key, limb(k, P(x - hgt * 0.12, y, zp + hgt * 0.05), P(x, y, hip), fig * 0.5, fig * 0.62)); // perna de trás
      k.add(key, limb(k, P(x + hgt * 0.16, y, zp + hgt * 0.05), P(x, y, hip), fig * 0.5, fig * 0.62)); // perna da frente
      k.add(key, limb(k, P(x, y, hip), P(x + dx, y, sh), fig * 0.78, fig * 0.7)); // torso
      k.add(key, k.ball(m(x + dx + hgt * 0.08), m(y), z(sh + hgt * 0.12), fig * 0.55, 1.15)); // cabeça
      k.add(key, limb(k, P(x + dx, y + Math.sign(y || 1) * hgt * 0.12, sh - hgt * 0.05), P(x + dx + hgt * 0.34, y + Math.sign(y || 1) * hgt * 0.1, sh - hgt * 0.2), fig * 0.34, fig * 0.28)); // braço
    };
    // Laterais: filas de bandeirantes e indígenas em alto-relevo, inclinados para a frente, com as cordas tensionadas.
    for (let i = 0; i < 8; i++) {
      const x = -19 + i * 3.6, top = 3.0 + i * 0.36;
      for (const sy of [-1, 1]) puller(x, sy * 4.05, ZB0 + 0.3, Math.max(3.4, (top + 1.2 - ZB0) * 0.9));
    }
    for (const sy of [-1, 1]) { const rr = Math.max(m(0.3), 0.9 * mf); k.add(key, k.bar(P(-21.5, sy * 4.35, 4.6), P(12.5, sy * 4.35, 8.2), 2 * rr, 2 * rr)); }
    // Topo: duas filas de figuras ascendentes sobre o casco.
    for (let i = 0; i < 7; i++) {
      const x = -17 + i * 4.0, top = 3.4 + i * 0.34;
      for (const sy of [-1, 1]) puller(x, sy * 1.7, top - 0.6, 3.2, 0.42);
    }
    // Proa: dois conjuntos equestres lado a lado, com peito e pescoço projetados e cavaleiros bandeirantes montados.
    for (const sy of [-1, 1]) {
      const y = sy * 2.1, R = Math.max(m(1.15), 1.45 * mf), leg = Math.max(m(0.36), 0.6 * mf);
      k.add(key, limb(k, P(12.5, y, 6.4), P(18.6, y, 6.6), R, R * 0.92)); // corpo
      k.add(key, limb(k, P(17.8, y, 7.2), P(20.2, y, 10.0), R * 0.62, R * 0.42)); // pescoço
      k.add(key, limb(k, P(20.0, y, 10.2), P(21.9, y, 9.3), R * 0.42, R * 0.28)); // cabeça
      // ears removed
      for (const [lx, fx, ly] of [[13.4, 12.6, 0.62], [14.6, 15.4, 0.66], [17.6, 18.8, 0.62], [18.4, 17.8, 0.66]]) k.add(key, limb(k, P(lx, y + sy * ly, 6.0), P(fx, y + sy * ly, ZB0 + 0.2), leg, leg * 0.8));
      k.add(key, limb(k, P(11.8, y, 6.6), P(10.8, y, 4.4), leg, leg * 0.6)); // cauda
      // Suporte das patas até a base (as patas dianteiras avançam além do casco).
      k.add(key, k.hull([P(12.2, y - 1.3, ZB0 - 0.1), P(19.2, y - 1.3, ZB0 - 0.1), P(12.2, y + 1.3, ZB0 - 0.1), P(19.2, y + 1.3, ZB0 - 0.1), P(13, y - 1.0, 5.4), P(18.4, y - 1.0, 5.6), P(13, y + 1.0, 5.4), P(18.4, y + 1.0, 5.6)]));
      // Cavaleiro
      k.add(key, limb(k, P(15.2, y, 7.6), P(15.9, y, 10.0), Math.max(m(0.72), 1.0 * mf), Math.max(m(0.58), 0.9 * mf)));
      k.add(key, k.ball(m(16.2), m(y), z(10.6), Math.max(m(0.52), 0.8 * mf), 1.15));
      k.add(key, limb(k, P(15.9, y + sy * 0.55, 9.6), P(18.6, y + sy * 0.3, 9.0), Math.max(m(0.24), 0.5 * mf)));
      k.add(key, limb(k, P(15.2, y + sy * 0.7, 7.8), P(16.6, y + sy * 0.85, 6.6), Math.max(m(0.3), 0.5 * mf)));
    }
    // Popa: canoa/monção curva sendo arrastada, com figuras empurrando na traseira.
    const hullPts: P3[] = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8, x = -25.8 + t * 6.2, ww = 0.6 + 2.5 * Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.85)), top = 6.6 - 1.6 * t, bot = 2.2 + 0.6 * t;
      for (const s of [-1, 1]) hullPts.push(P(x, s * ww, bot), P(x, s * ww * 0.92, top), P(x, s * ww * 0.55, top + 0.25));
    }
    k.add(key, k.hull([...hullPts, P(-22.5, 0, ZB0 - 0.1), P(-24.5, 0, ZB0 - 0.1)]));
    k.add('base', B(-24.2, -20.5, -3.2, 3.2, Z0, z(2.6)));
    for (const sy of [-1, 0, 1]) {
      const y = sy * 1.9;
      k.add(key, limb(k, P(-24.6, y, ZB0 + 0.2), P(-23.4, y, 4.6), fig * 0.55, fig * 0.7));
      k.add(key, limb(k, P(-23.4, y, 4.4), P(-22.2, y, 6.2), fig * 0.75, fig * 0.65));
      k.add(key, k.ball(m(-21.8), m(y), z(6.8), fig * 0.55, 1.15));
      k.add(key, limb(k, P(-22.6, y + 0.45, 5.9), P(-21.2, y + 0.45, 6.2), fig * 0.32));
    }
    return k.finish({ x0: -m(34), x1: m(34), y0: -m(16), y1: m(16) });
  } finally { k.A.dispose(); }
}

/** Obelisco do Ibirapuera (Obelisco Mausoléu aos Heróis de 32, Galileo Ugo Emendabili, 1955): 72 m de travertino sobre a cripta. */
export function buildObeliscoIbirapuera(w: Wasm, o: BuildOpts): BuiltMonument {
  const k = new Kit(w, o), { S, V, mf, mr, d } = k;
  try {
    const m = (v: number) => v * S, z = (v: number) => v * V, zb = -o.belowMm, T = 72;
    const B = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => k.box(m(x0), m(x1), m(y0), m(y1), z0, z1);
    const DIRS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    k.add('stone', B(-27, 27, -27, 27, zb, -mr * 0.6)); k.add('road', B(-26.8, 26.8, -26.8, 26.8, -mr * 0.6 - EPS, 0));
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) { k.add('lawn', k.box(sx > 0 ? m(17) : -m(26), sx > 0 ? m(26) : -m(17), sy > 0 ? m(17) : -m(26), sy > 0 ? m(26) : -m(17), -EPS, mr * 0.45)); tree(k, sx * 21.5, sy * 21.5, 0, 9, 3); tree(k, sx * 23, sy * 12, 0, 7, 2.4); tree(k, sx * 12, sy * 23, 0, 7, 2.4); }
    // Espelho d'água em cruz em volta do conjunto, com borda.
    k.add('base', B(-16.5, 16.5, -7.5, 7.5, -EPS, mr * 0.6)); k.add('base', B(-7.5, 7.5, -16.5, 16.5, -EPS, mr * 0.6));
    k.add('river', B(-15.9, 15.9, -6.9, 6.9, -EPS, mr * 0.35)); k.add('river', B(-6.9, 6.9, -15.9, 15.9, -EPS, mr * 0.35));
    // Mausoléu/cripta em cruz, com cornija e portas de bronze.
    const cross = (a: number, b: number, z0: number, z1: number, key: PartKey) => { k.add(key, B(-a, a, -b, b, z0, z1)); k.add(key, B(-b, b, -a, a, z0, z1)); };
    cross(13.5, 5.2, -EPS, z(1.2), 'base');
    cross(10.5, 4.4, z(1.2) - EPS, z(4.4), 'wall');
    cross(10.9, 4.8, z(4.4) - mr, z(4.4) + mr * 0.5, 'trim');
    for (const [dx, dy] of DIRS) {
      k.win([dx * m(10.5), dy * m(10.5)], [dx, dy], 0, z(1.5), Math.max(m(1.8), 1.5 * mf), z(2.2), { kind: 'rect', wall: 'wall', glass: 'metal' });
      const nS = 6, run = Math.max(m(0.55), mf * 1.1);
      for (let i = 0; i < nS; i++) {
        const c0 = 10.5 + i * (run / S), c1 = 14.2, h = z(1.2) * (1 - (i + 1) / (nS + 0.4)) + mr * 0.5;
        if (dx) k.add('base', k.box(dx > 0 ? m(c0) : -m(c1), dx > 0 ? m(c1) : -m(c0), -m(4.6), m(4.6), -EPS, Math.max(h, mr * 0.6)));
        else k.add('base', k.box(-m(4.6), m(4.6), dy > 0 ? m(c0) : -m(c1), dy > 0 ? m(c1) : -m(c0), -EPS, Math.max(h, mr * 0.6)));
      }
      for (const s of [-1, 1]) {
        const a0 = 10.3, a1 = 14.4, w0 = 4.6, w1 = 5.6;
        if (dx) k.add('wall', k.box(dx > 0 ? m(a0) : -m(a1), dx > 0 ? m(a1) : -m(a0), s > 0 ? m(w0) : -m(w1), s > 0 ? m(w1) : -m(w0), -EPS, z(1.7)));
        else k.add('wall', k.box(s > 0 ? m(w0) : -m(w1), s > 0 ? m(w1) : -m(w0), dy > 0 ? m(a0) : -m(a1), dy > 0 ? m(a1) : -m(a0), -EPS, z(1.7)));
      }
    }
    // Piras/urnas cerimoniais nos cantos entre os braços.
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const x = sx * 7.6, y = sy * 7.6, r = Math.max(m(0.9), 1.2 * mf);
      k.add('base', k.box(m(x) - r * 1.3, m(x) + r * 1.3, m(y) - r * 1.3, m(y) + r * 1.3, -EPS, z(0.9)));
      k.add('trim', k.lathe(m(x), m(y), [[r * 0.6, z(0.9) - EPS], [r * 0.55, z(1.6)], [r, z(2.3)], [r * 0.8, z(2.7)], [r * 0.9, z(2.9)]]));
      k.add('accent', k.hull([[m(x) - r * 0.5, m(y) - r * 0.5, z(2.9) - EPS], [m(x) + r * 0.5, m(y) - r * 0.5, z(2.9) - EPS], [m(x) - r * 0.5, m(y) + r * 0.5, z(2.9) - EPS], [m(x) + r * 0.5, m(y) + r * 0.5, z(2.9) - EPS], [m(x), m(y), z(4.0)]]));
    }
    // Pedestal do fuste, com frisos e painéis em relevo.
    k.add('wall', B(-5.4, 5.4, -5.4, 5.4, z(4.4) - EPS, z(8.2)));
    k.add('trim', B(-5.9, 5.9, -5.9, 5.9, z(7.8), z(8.6)));
    for (const [dx, dy] of DIRS) k.add('trim', k.onWall(k.rect(0, z(5.2), m(6.4), z(2.0)), [dx * m(5.4), dy * m(5.4)], [dx, dy], -EPS, d * 0.7));
    // Fuste afilado com nervuras verticais e faixas horizontais de relevos.
    const r0 = Math.max(3.7, (1.6 * mf) / S), r1 = Math.max(2.2, (1.2 * mf) / S), ZA = 8.6, ZB = 67.2;
    const rr = (zz: number) => r0 + ((r1 - r0) * (zz - ZA)) / (ZB - ZA);
    k.add('wall', k.hull([...k.rectPts(m(r0), m(r0)).map((p): P3 => [p[0], p[1], z(ZA) - EPS]), ...k.rectPts(m(r1), m(r1)).map((p): P3 => [p[0], p[1], z(ZB)])]));
    const rib = Math.max(m(0.3), mf * 0.8), out = Math.max(d * 0.8, mr * 0.7);
    for (const [dx, dy] of DIRS) for (const t of [-0.62, 0, 0.62]) {
      const pts: P3[] = [];
      for (const [zz, h] of [[ZA, rr(ZA)], [ZB, rr(ZB)]] as [number, number][]) for (const s of [-1, 1]) for (const q of [-EPS, out]) { const tt = t * h + (s * rib) / (2 * S); const [x, y] = dx ? [dx * (h + q), tt] : [tt, dy * (h + q)]; pts.push([m(x), m(y), z(zz)]); }
      k.add('trim', k.hull(pts));
    }
    for (const f of [0.08, 0.3, 0.52, 0.74, 0.9]) {
      const zz = ZA + (ZB - ZA) * f, h = rr(zz), bh = Math.max(z(1.6), 2 * mr), e = (out * 0.6) / S;
      k.add('trim', B(-h - e, h + e, -h - e, h + e, z(zz), z(zz) + bh));
    }
    const rt = r1;
    k.add('trim', B(-rt - 0.35, rt + 0.35, -rt - 0.35, rt + 0.35, z(ZB) - EPS, z(ZB) + Math.max(mr, z(0.8))));
    k.add('wall', k.hull([...k.rectPts(m(rt) * 1.02, m(rt) * 1.02).map((p): P3 => [p[0], p[1], z(ZB + 0.8) - EPS]), [0, 0, z(T)]]));
    return k.finish({ x0: -m(27), x1: m(27), y0: -m(27), y1: m(27) });
  } finally { k.A.dispose(); }
}
