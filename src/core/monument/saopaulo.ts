import type { Wasm } from '../solids';
import { EPS, Kit, type BuildOpts, type BuiltMonument, type P3, type PartKey } from './kit';

/**
 * Marcos de São Paulo com modelagem dedicada (v2.1.1). Medidas aproximadas conferidas em fotos livres e no Wikidata.
 * Frente em +x, z = 0 no piso; tudo sólido fechado, como os demais monumentos.
 */
type B = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => ReturnType<Kit['box']>;

/** MASP (Lina Bo Bardi, 1968): caixa de vidro de ~74 × 29 m suspensa a ~8 m do chão por dois pórticos vermelhos nas extremidades, com vão livre embaixo. */
export function buildMasp(w: Wasm, o: BuildOpts): BuiltMonument {
  const k = new Kit(w, o), { S, V, mf, mr } = k;
  try {
    const m = (v: number) => v * S, z = (v: number) => v * V, zb = -o.belowMm;
    const B: B = (x0, x1, y0, y1, z0, z1) => k.box(m(x0), m(x1), m(y0), m(y1), z0, z1);
    const pw = Math.max(m(2.6), 2.2 * mf), pd = Math.max(m(2.2), 2.2 * mf); // seção dos pilares vermelhos
    k.add('stone', B(-46, 46, -26, 26, zb, -mr * 0.6)); k.add('road', B(-45.8, 45.8, -25.8, 25.8, -mr * 0.6 - EPS, 0));
    // Corpo semi-enterrado sob o vão (auditório e biblioteca), com a faixa de vidro do térreo.
    k.add('wall', B(-31, 31, -19.5, 19.5, -EPS, z(0.8))); k.add('glass', B(-30.6, 30.6, -19.1, 19.1, z(0.2), z(0.6)));
    // Caixa suspensa: lajes de concreto em cima e embaixo e cortina de vidro escuro entre elas.
    k.add('wall', B(-37, 37, -14.5, 14.5, z(8.2), z(9.3))); k.add('glass', B(-36.7, 36.7, -14.2, 14.2, z(9.3) - EPS, z(18.4) + EPS)); k.add('wall', B(-37, 37, -14.5, 14.5, z(18.4), z(19.8)));
    // Dois pórticos vermelhos: quatro pilares que sobem pelas laterais e vigas transversais sobre a cobertura.
    for (const px of [-27.5, 27.5]) for (const sy of [-1, 1]) {
      const yc = sy * 15.6; k.add('accent', k.box(m(px) - pd / 2, m(px) + pd / 2, m(yc) - pw / 2, m(yc) + pw / 2, -EPS, z(22.6)));
    }
    for (const px of [-27.5, 27.5]) k.add('accent', k.box(m(px) - pd / 2, m(px) + pd / 2, -m(15.6) - pw / 2, m(15.6) + pw / 2, z(19.8) - EPS, z(22.6)));
    return k.finish({ x0: -m(46), x1: m(46), y0: -m(26), y1: m(26) });
  } finally { k.A.dispose(); }
}

/** Monumento às Bandeiras (Victor Brecheret): bloco de granito de ~44 × 8 m, escalonado da popa à proa, sobre base e espelho d'água. */
export function buildBandeiras(w: Wasm, o: BuildOpts): BuiltMonument {
  const k = new Kit(w, o), { S, V, mf, mr } = k;
  try {
    const m = (v: number) => v * S, z = (v: number) => v * V, zb = -o.belowMm;
    const B: B = (x0, x1, y0, y1, z0, z1) => k.box(m(x0), m(x1), m(y0), m(y1), z0, z1);
    const X0 = -22, X1 = 22, HW = 4.2, N = 10, prof = [2.6, 3.3, 3.9, 4.4, 4.9, 5.5, 6.3, 7.3, 8.6, 10.4];
    k.add('stone', B(-31, 31, -11, 11, zb, -mr * 0.6)); k.add('road', B(-30.8, 30.8, -10.8, 10.8, -mr * 0.6 - EPS, 0));
    // Espelho d'água ao redor e base escalonada.
    k.add('river', B(-28.5, 28.5, -9.6, 9.6, -mr * 0.6 - EPS, mr * 0.3));
    k.add('base', B(-25.5, 25.5, -6.2, 6.2, -EPS, z(0.7))); k.add('base', B(-24, 24, -5.1, 5.1, z(0.7) - EPS, z(1.4)));
    const zb0 = z(1.4) - EPS, L = (X1 - X0) / N, hw = Math.max(m(HW), 3 * mf);
    for (let i = 0; i < N; i++) {
      const a = X0 + i * L, b = a + L + (i < N - 1 ? 0.05 : 0), top = z(1.4 + prof[i]);
      k.add('wall', k.box(m(a), m(b), -hw, hw, zb0, top));
      // Figuras do grupo escultórico: cabeças e ombros em relevo sobre o topo de cada trecho.
      const cx = m((a + X0 + (i + 1) * L) / 2), rh = Math.max(z(1.1), 2.4 * mr), rr = Math.max(m(0.75), 1.3 * mf);
      for (const sy of i === N - 1 ? [0] : [-0.45, 0.45]) k.add('wall', k.hull([[cx - rr, m(sy * HW) - rr, top - EPS], [cx + rr, m(sy * HW) - rr, top - EPS], [cx - rr, m(sy * HW) + rr, top - EPS], [cx + rr, m(sy * HW) + rr, top - EPS], [cx - rr * 0.7, m(sy * HW) - rr * 0.7, top + rh * 0.6], [cx + rr * 0.7, m(sy * HW) + rr * 0.7, top + rh * 0.6], [cx, m(sy * HW), top + rh]]));
    }
    // Proa: ponta avançada do bloco, mais alta.
    const tip: P3[] = [[m(X1) - EPS, -hw, zb0], [m(X1) - EPS, hw, zb0], [m(X1) - EPS, -hw, z(11.8)], [m(X1) - EPS, hw, z(11.8)], [m(X1 + 2.4), -hw * 0.45, z(6.2)], [m(X1 + 2.4), hw * 0.45, z(6.2)], [m(X1 + 2.4), -hw * 0.45, zb0], [m(X1 + 2.4), hw * 0.45, zb0]];
    k.add('wall', k.hull(tip));
    return k.finish({ x0: -m(31), x1: m(31), y0: -m(11), y1: m(11) });
  } finally { k.A.dispose(); }
}

/** Obelisco do Ibirapuera (Obelisco Mausoléu aos Heróis de 32, 1955): 72 m de concreto revestido de travertino, sobre cripta larga com escadarias. */
export function buildObeliscoIbirapuera(w: Wasm, o: BuildOpts): BuiltMonument {
  const k = new Kit(w, o), { S, V, mf, mr } = k;
  try {
    const m = (v: number) => v * S, z = (v: number) => v * V, zb = -o.belowMm, T = 72;
    const B: B = (x0, x1, y0, y1, z0, z1) => k.box(m(x0), m(x1), m(y0), m(y1), z0, z1);
    const sq = (h: number, zz0: number, zz1: number, key: PartKey, t = h) => k.add(key, k.hull([...k.rectPts(m(h), m(h)).map((p): P3 => [p[0], p[1], zz0]), ...k.rectPts(m(t), m(t)).map((p): P3 => [p[0], p[1], zz1])]));
    k.add('stone', B(-24, 24, -24, 24, zb, -mr * 0.6)); k.add('road', B(-23.8, 23.8, -23.8, 23.8, -mr * 0.6 - EPS, 0));
    // Cripta (mausoléu) e escadarias nas quatro faces.
    k.add('base', B(-13, 13, -13, 13, -EPS, z(1.4))); k.add('wall', B(-9.5, 9.5, -9.5, 9.5, z(1.4) - EPS, z(4.6)));
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let i = 0; i < 4; i++) {
      const a = 13 - i * 0.9, c0 = 9.5 + (3 - i) * 0.9, c1 = 13.2, hgt = z(1.4) * ((i + 1) / 4.4);
      if (dx) k.add('base', k.box(dx > 0 ? m(c0) : -m(c1), dx > 0 ? m(c1) : -m(c0), -m(a) * 0.55, m(a) * 0.55, -EPS, Math.max(hgt, mr)));
      else k.add('base', k.box(-m(a) * 0.55, m(a) * 0.55, dy > 0 ? m(c0) : -m(c1), dy > 0 ? m(c1) : -m(c0), -EPS, Math.max(hgt, mr)));
    }
    // Pedestal e fuste afilado até 66 m, com o piramidão até 72 m.
    k.add('wall', B(-5.2, 5.2, -5.2, 5.2, z(4.6) - EPS, z(8.5))); k.add('trim', B(-5.6, 5.6, -5.6, 5.6, z(8.1), z(8.7)));
    const r0 = Math.max(3.6, (1.6 * mf) / S), r1 = Math.max(2.1, (1.2 * mf) / S);
    sq(r0, z(8.7) - EPS, z(66), 'wall', r1);
    k.add('wall', k.hull([...k.rectPts(m(r1) * 1.02, m(r1) * 1.02).map((p): P3 => [p[0], p[1], z(66) - EPS]), [0, 0, z(T)]]));
    return k.finish({ x0: -m(24), x1: m(24), y0: -m(24), y1: m(24) });
  } finally { k.A.dispose(); }
}
