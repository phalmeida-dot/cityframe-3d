import type { Wasm } from '../solids';
import { unzlibSync } from 'fflate';
import { BANDEIRAS_MESH_B64 } from './bandeirasMesh';
import { EPS, Kit, type BuildOpts, type BuiltMonument, type P3, type PartKey } from './kit';

/**
 * Marcos de São Paulo com modelagem dedicada (v2.2, detalhamento foto-fiel no padrão do Teatro Amazonas).
 * Frente em +x, z = 0 no piso; tudo sólido fechado, como os demais monumentos.
 */

/** Árvore com copa orgânica: tronco, galhos e um cacho de 5–7 lóbulos de folhagem, ligada ao piso. */
function tree(k: Kit, x: number, y: number, z0: number, hM: number, rM: number) {
  const m = (v: number) => v * k.S, rt = Math.max(m(0.35), 0.55 * k.mf), rc = Math.max(m(rM), 1.6 * k.mf), H = Math.max(hM * k.V, 4 * k.mr);
  const h = (Math.abs(Math.sin(x * 12.9898 + y * 78.233)) * 43758.5453) % 1;
  k.add('stone', k.cyl(m(x), m(y), z0 - EPS, z0 + H * 0.5, rt, rt * 0.75));
  const zc = z0 + H * 0.64, n = 5 + Math.floor(h * 3);
  k.add('lawn', k.ball(m(x), m(y), zc, rc * 0.72, (H * 0.34) / (rc * 0.72)));
  for (let i = 0; i < n; i++) {
    const a = h * 6.283 + (i * 6.283) / n, rr = rc * (0.5 + 0.12 * ((i * 7 + Math.floor(h * 10)) % 3)), off = rc * 0.52;
    const lz = zc + (i % 2 ? 0.18 : -0.12) * H * 0.4;
    k.add('lawn', k.ball(m(x) + Math.cos(a) * off, m(y) + Math.sin(a) * off, lz, rr, 0.85));
    if (i % 2 === 0) k.add('stone', k.bar([m(x), m(y), z0 + H * 0.4], [m(x) + Math.cos(a) * off * 0.8, m(y) + Math.sin(a) * off * 0.8, lz - rr * 0.3], Math.max(rt * 0.5, 0.5 * k.mf)));
  }
  k.add('lawn', k.ball(m(x), m(y), zc + H * 0.16, rc * 0.55, 0.9));
}

/** MASP (Lina Bo Bardi, 1968): caixa de vidro de ~74 × 29 m suspensa a ~8 m por dois pórticos vermelhos, com vão livre embaixo. */
export function buildMasp(w: Wasm, o: BuildOpts): BuiltMonument {
  const k = new Kit(w, o), { S, V, mf, mr, d } = k;
  try {
    const m = (v: number) => v * S, z = (v: number) => v * V, zb = -o.belowMm;
    const B = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => k.box(m(x0), m(x1), m(y0), m(y1), z0, z1);
    // Belvedere limpo: esplanada contínua de mosaico português, sem faixas, com muretas baixas nas bordas.
    k.add('stone', B(-48, 48, -32, 30, zb, -mr * 0.6));
    k.add('road', B(-47.8, 47.8, -31.8, 29.8, -mr * 0.6 - EPS, 0));
    const mw = Math.max(m(0.55), 1.1 * mf) / S;
    for (const [x0, x1] of [[-47.6, -20], [20, 47.6]] as [number, number][]) {
      k.add('base', k.box(m(x0), m(x1), m(28.7 - mw), m(28.7), -EPS, Math.max(z(0.85), 1.8 * mr)));
    }
    // Nível inferior da Av. 9 de Julho: terraço rebaixado, faixa envidraçada, escadaria larga e rampa, com o vão livre aberto.
    const ZL = -Math.max(z(3.2), 4 * mr);
    k.add('road', B(-36, 36, -31.6, -23.2, zb, ZL));
    k.add('wall', B(-36, 36, -23.2, -22.2, zb, mr * 0.25));
    k.add('glass', B(-35, 35, -23.2 - d * 0.35, -23.2 + EPS, ZL + mr * 0.6, ZL + Math.max(z(2.2), 2.4 * mr)));
    for (let x = -34; x <= 34.01; x += 2.4) k.add('metal', k.box(m(x) - mf * 0.45, m(x) + mf * 0.45, -m(23.2) - d * 0.7, -m(23.2) + EPS, ZL + mr * 0.4, ZL + Math.max(z(2.3), 2.5 * mr)));
    const nS = 8, run = Math.max(m(0.62), mf * 1.15);
    for (let i = 0; i < nS; i++) {
      const yInner = -23.2 - i * (run / S), yOuter = yInner - run / S;
      const top = ZL + (0 - ZL) * (1 - (i + 0.15) / nS);
      k.add('trim', k.box(-m(13), m(13), m(yOuter), m(yInner) + EPS, zb, Math.max(top, zb + mr)));
    }
    const yRamp = -23.2 - nS * (run / S);
    k.add('trim', k.hull([
      [m(15.2), -m(23.2), mr * 0.15], [m(19.2), -m(23.2), mr * 0.15],
      [m(15.2), m(yRamp), ZL + mr * 0.2], [m(19.2), m(yRamp), ZL + mr * 0.2],
    ].flatMap(([x, y, zz]): P3[] => [[x, y, zz], [x, y, zb]])));
    // Espelho d'água e árvores do Trianon, na borda norte.
    k.add('base', B(-30, 30, 24.6, 28.2, -EPS, mr * 0.55));
    k.add('river', B(-29.4, 29.4, 25.1, 27.7, -EPS, mr * 0.32));
    for (const x of [-41, -36, 36, 41]) tree(k, x, 25.6, 0, 9, 3.1);
    for (const x of [-43, 43]) for (const y of [-16, 16]) tree(k, x, y, 0, 8, 2.7);

    // Caixa suspensa: lajes de concreto aparentes em cima e embaixo, vidro recuado e dois pavimentos.
    const ZU = 8.0, ZT = 18.4, HX = 37, HY = 14.5;
    k.add('wall', B(-HX, HX, -HY, HY, z(ZU), z(ZU + 1.15)));
    k.add('wall', B(-HX - 0.15, HX + 0.15, -HY - 0.15, HY + 0.15, z(ZU + 0.15), z(ZU + 1.15)));
    k.add('wall', B(-HX, HX, -HY, HY, z(ZT), z(ZT + 1.15)));
    k.add('trim', B(-HX - 0.25, HX + 0.25, -HY - 0.25, HY + 0.25, z(ZT + 1.15) - mr * 0.4, z(ZT + 1.15) + mr * 0.45));
    const inset = 0.72;
    k.add('glass', B(-HX + inset, HX - inset, -HY + inset, HY - inset, z(ZU + 1.15) - EPS, z(ZT) + EPS));
    // Caixilhos finos à frente do vidro recuado, contidos entre as lajes e dentro da borda, sem dentes sob a laje.
    const prot = Math.max(d * 0.28, mr * 0.4), mw2 = Math.max(m(0.18), mf * 0.95), zg0 = z(ZU + 1.85), zg1 = z(ZT - 0.18);
    // Peitoril claro contínuo sobre a laje inferior, cobrindo o pé dos caixilhos para não formar dentes.
    k.add('trim', B(-HX - 0.08, HX + 0.08, -HY - 0.08, HY + 0.08, z(ZU + 1.15) - EPS, z(ZU + 1.95)));
    const mull = (x: number, y: number, nx: number, ny: number) => {
      if (nx) k.add('metal', k.box(nx > 0 ? m(x) - inset * S * 0.15 : m(x) - prot, nx > 0 ? m(x) + prot : m(x) + inset * S * 0.15, m(y) - mw2 / 2, m(y) + mw2 / 2, zg0, zg1));
      else k.add('metal', k.box(m(x) - mw2 / 2, m(x) + mw2 / 2, ny > 0 ? m(y) - inset * S * 0.15 : m(y) - prot, ny > 0 ? m(y) + prot : m(y) + inset * S * 0.15, zg0, zg1));
    };
    const stepX = Math.max(1.55, (1.7 * mf) / S);
    for (const ny of [-1, 1]) { const n = Math.max(8, Math.floor((2 * (HX - 1.1)) / stepX)); for (let i = 0; i <= n; i++) mull(-(HX - 1.1) + ((2 * (HX - 1.1)) * i) / n, ny * (HY - 0.08), 0, ny); }
    // Empenas curtas limpas: sem montantes, como na faixa lateral do MASP acima do peitoril.
    void 0;
    // Dois pavimentos: uma única travessa horizontal escura no meio, sem grade de blocos.
    const zMid = z(13.15), thMid = Math.max(mr * 0.85, z(0.38));
    const proud = prot * 0.85;
    k.add('metal', B(-HX + 0.2, HX - 0.2, -HY - proud / S, HY + proud / S, zMid - thMid / 2, zMid + thMid / 2));
    k.add('metal', B(-HX - proud / S, HX + proud / S, -HY + 0.2, HY - 0.2, zMid - thMid / 2, zMid + thMid / 2));

    // Dois pórticos vermelhos: quatro pilares robustos bem afastados da caixa, viga superior afilada nas pontas e viga inferior sob o piso suspenso.
    const px = 27.2, yc = 17.6, pw = Math.max(m(2.6), 2.4 * mf), pd = Math.max(m(2.5), 2.4 * mf), ZB = 23.4;
    const halfX = pd / 2, halfY = pw / 2;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const x = sx * px, y = sy * yc;
        k.add('accent', k.box(m(x) - halfX, m(x) + halfX, m(y) - halfY, m(y) + halfY, -EPS, z(ZB)));
      }
      const x = sx * px;
      // Viga superior transversal, apoiada nos pilares, com pontas afiladas para fora.
      const yOut = yc + pw / S / 2 + 2.4;
      const zLo = z(ZT + 1.55), zHi = z(ZB - 0.1), zTip = z(ZB - 2.6);
      k.add('accent', k.box(m(x) - halfX * 0.78, m(x) + halfX * 0.78, -m(yc), m(yc), zLo, zHi));
      for (const sy of [-1, 1]) {
        const yA = sy * yc, yB = sy * yOut;
        const pts: P3[] = [];
        for (const sx2 of [-1, 1]) {
          const xx = m(x) + sx2 * halfX * 0.78;
          pts.push([xx, m(yA), zLo], [xx, m(yA), zHi], [xx, m(yB), zLo], [xx, m(yB), zTip]);
        }
        k.add('accent', k.hull(pts));
      }
      // Viga inferior vermelha sob o 1º piso suspenso, ligando os dois pilares do pórtico.
      const zBeam0 = z(ZU) - Math.max(z(2.1), 2.6 * mr), zBeam1 = z(ZU + 0.35);
      k.add('accent', k.box(m(x) - halfX * 0.72, m(x) + halfX * 0.72, -m(yc) - halfY * 0.15, m(yc) + halfY * 0.15, zBeam0, zBeam1));
    }
    // Volumes técnicos discretos sobre a cobertura.
    k.add('wall', B(-6.5, 6.5, -3.6, 3.6, z(ZT + 1.15) - EPS, z(ZT + 1.15) + Math.max(z(1.5), 2.2 * mr)));
    for (const x of [-16, 16]) k.add('glass', B(x - 2.6, x + 2.6, -1.6, 1.6, z(ZT + 1.15) - EPS, z(ZT + 1.15) + Math.max(z(0.7), 1.5 * mr)));
    return k.finish({ x0: -m(48), x1: m(48), y0: -m(32), y1: m(30) });
  } finally { k.A.dispose(); }
}

/** Escultura do Monumento às Bandeiras decodificada uma vez (m): posições e índices prontos para o Manifold. */
let bandeirasCache: { pos: Float32Array; tri: Uint32Array } | null = null;
export function bandeirasSculpture(): { pos: Float32Array; tri: Uint32Array } {
  if (bandeirasCache) return bandeirasCache;
  const raw = unzlibSync(Uint8Array.from(atob(BANDEIRAS_MESH_B64), (c) => c.charCodeAt(0)));
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength), nV = dv.getUint32(0, true), nT = dv.getUint32(4, true);
  const lo = [0, 1, 2].map((i) => dv.getFloat64(8 + i * 8, true)), st = [0, 1, 2].map((i) => dv.getFloat64(32 + i * 8, true));
  const pos = new Float32Array(nV * 3), tri = new Uint32Array(nT * 3);
  let o = 56;
  for (let i = 0; i < nV * 3; i++, o += 2) pos[i] = lo[i % 3] + st[i % 3] * dv.getUint16(o, true);
  for (let i = 0; i < nT * 3; i++, o += 2) tri[i] = dv.getUint16(o, true);
  return (bandeirasCache = { pos, tri });
}

/**
 * Monumento às Bandeiras (Victor Brecheret, 1953), ~50 m de granito na Praça Armando de Sales Oliveira.
 * A escultura é uma reconstrução volumétrica (campo de distância + marching cubes, tools/v23/bandeiras_sdf.py) feita a partir
 * das fotos do Wikimedia Commons: 2 cavalos maciços com cavaleiros sobre o bloco alto da proa, o cortejo de bandeirantes em
 * 3 filas que se empurram (o "empurra-empurra"), fundidos num só bloco de granito, e a canoa de monção puxada na popa.
 * O embasamento troncopiramidal em blocos de granito, a praça e o gramado vêm do kit, com arestas vivas.
 */
export function buildBandeiras(w: Wasm, o: BuildOpts): BuiltMonument {
  const k = new Kit(w, o), { S, V, mr } = k;
  try {
    const m = (v: number) => v * S, z = (v: number) => v * V, zb = -o.belowMm, ZP = 3.4;
    const B = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => k.box(m(x0), m(x1), m(y0), m(y1), z0, z1);
    // Praça pavimentada em volta e gramados do Ibirapuera nas laterais.
    k.add('stone', B(-34, 34, -17, 17, zb, -mr * 0.6)); k.add('road', B(-33.8, 33.8, -16.8, 16.8, -mr * 0.6 - EPS, 0));
    for (const sy of [-1, 1]) k.add('lawn', k.box(-m(33.5), m(33.5), sy > 0 ? m(11.2) : -m(16.6), sy > 0 ? m(16.6) : -m(11.2), -EPS, mr * 0.45));
    for (const sy of [-1, 1]) for (const x of [-30, -12, 6]) tree(k, x + (sy > 0 ? 3 : 0), sy * 14.2, 0, 8.5, 2.8);
    // Embasamento: faixa vertical no pé e grande tronco de pirâmide em talude, em blocos de granito com juntas.
    const foot: [number, number, number, number] = [-26.2, 25.4, 8.4, 0.55], top: [number, number, number] = [-23.4, 22.6, 4.7];
    k.add('base', B(foot[0], foot[1], -foot[2], foot[2], -EPS, z(foot[3])));
    const fr: P3[] = [];
    for (const [x0, x1, hy, zz] of [[foot[0] + 0.3, foot[1] - 0.3, foot[2] - 0.3, z(foot[3]) - EPS], [top[0], top[1], top[2], z(ZP)]] as [number, number, number, number][])
      for (const [x, y] of [[x0, -hy], [x1, -hy], [x1, hy], [x0, hy]]) fr.push([m(x), m(y), zz]);
    k.add('base', k.hull(fr));
    // Juntas horizontais das fiadas e juntas verticais dos blocos, rebaixadas nas faces em talude.
    const jw = Math.max(mr, z(0.12)), jd = Math.max(k.d * 0.6, mr * 0.6);
    const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
    for (const f of [0.36, 0.7]) {
      const zz = lerp(z(foot[3]), z(ZP), f), hx0 = lerp(foot[0] + 0.3, top[0], f), hx1 = lerp(foot[1] - 0.3, top[1], f), hy = lerp(foot[2] - 0.3, top[2], f);
      const outer = k.box(m(hx0) - 2, m(hx1) + 2, -m(hy) - 2, m(hy) + 2, zz - jw / 2, zz + jw / 2), inner = k.box(m(hx0) + jd * 1.6, m(hx1) - jd * 1.6, -m(hy) + jd * 1.6, m(hy) - jd * 1.6, zz - jw, zz + jw);
      k.cut('base', k.sub(outer, inner));
    }
    // Placa com a dedicatória na face lateral, perto da proa (como nas fotos), e a assinatura do escultor.
    for (const sy of [-1, 1]) {
      const yp = lerp(foot[2] - 0.3, top[2], 0.5);
      k.add('trim', k.hull([[m(9), sy * m(yp + 0.25), z(1.4)], [m(15), sy * m(yp + 0.25), z(1.4)], [m(9), sy * m(yp - 0.9), z(2.4)], [m(15), sy * m(yp - 0.9), z(2.4)],
        [m(9), sy * m(yp - 1.4), z(1.4)], [m(15), sy * m(yp - 1.4), z(1.4)]]));
    }
    // A escultura em granito: malha volumétrica (m) levada para mm e assentada no topo do embasamento.
    const { pos, tri } = bandeirasSculpture(), p = new Float32Array(pos.length);
    for (let i = 0; i < pos.length; i += 3) { p[i] = pos[i] * S; p[i + 1] = pos[i + 1] * S; p[i + 2] = pos[i + 2] * V; }
    const sc = k.A.keep(new w.Manifold(new w.Mesh({ numProp: 3, vertProperties: p, triVerts: tri })));
    if (sc.status() !== 'NoError' || sc.isEmpty()) throw new Error('BANDEIRAS_SCULPTURE_' + sc.status());
    k.add('wall', sc);
    return k.finish({ x0: -m(34), x1: m(34), y0: -m(17), y1: m(17) });
  } finally { k.A.dispose(); }
}

export function buildObeliscoIbirapuera(w: Wasm, o: BuildOpts): BuiltMonument {
  const k = new Kit(w, o), { S, V, mf, mr, d } = k;
  try {
    const m = (v: number) => v * S, z = (v: number) => v * V, zb = -o.belowMm;
    const B = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => k.box(m(x0), m(x1), m(y0), m(y1), z0, z1);
    const DIRS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    // Praça cívica pavimentada, larga e baixa, com gramado e árvores nas bordas.
    k.add('stone', B(-30, 30, -28, 28, zb, -mr * 0.55));
    k.add('road', B(-29.8, 29.8, -27.8, 27.8, -mr * 0.55 - EPS, 0));
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      k.add('lawn', k.box(sx > 0 ? m(20) : -m(29), sx > 0 ? m(29) : -m(20), sy > 0 ? m(19) : -m(27), sy > 0 ? m(27) : -m(19), -EPS, mr * 0.4));
      tree(k, sx * 24.5, sy * 23, 0, 8, 2.6);
    }
    // Mausoléu horizontal em cruz, baixo, sem pedestal alto.
    const cross = (a: number, b: number, z0: number, z1: number, key: PartKey) => { k.add(key, B(-a, a, -b, b, z0, z1)); k.add(key, B(-b, b, -a, a, z0, z1)); };
    cross(20.2, 8.4, -EPS, z(0.38), 'base');
    cross(18.4, 7.4, z(0.38) - EPS, z(2.55), 'wall');
    cross(18.8, 7.8, z(2.55) - mr * 0.25, z(2.55) + Math.max(mr * 0.45, z(0.22)), 'trim');
    // Portal frontal em bronze: três arcos na face +x do braço da cruz, e portas menores nas outras faces.
    const front = 18.4;
    for (const t of [-3.6, 0, 3.6]) k.win([m(front), 0], [1, 0], m(t), z(0.45), Math.max(m(2.3), 1.7 * mf), z(1.85), { kind: 'arch', wall: 'wall', glass: 'metal', frame: 'trim' });
    for (const [dx, dy] of DIRS) if (dx !== 1) {
      k.win([dx * m(front), dy * m(front)], [dx, dy], 0, z(0.5), Math.max(m(1.9), 1.5 * mf), z(1.7), { kind: 'arch', wall: 'wall', glass: 'metal', frame: 'trim' });
    }
    // Inscrição em relevo acima dos arcos da frente.
    k.add('stone', k.onWall(k.rect(0, z(2.15), m(9.4), Math.max(z(0.32), 1.3 * mr)), [m(front), 0], [1, 0], -EPS, Math.max(d * 0.7, mr * 0.75)));
    // Escadarias monumentais largas em patamares, na frente, com muros laterais baixos.
    const nS = 6, run = Math.max(m(1.15), mf * 1.45);
    for (let i = 0; i < nS; i++) {
      const x0 = front + 0.15 + i * (run / S);
      const x1 = front + 0.4 + nS * (run / S);
      const h = z(0.85) * (1 - i / nS) + mr * 0.15;
      k.add('base', k.box(m(x0), m(x1), -m(10.6), m(10.6), -EPS, Math.max(h, mr * 0.4)));
    }
    for (const s of [-1, 1]) {
      k.add('wall', k.box(m(front + 0.15), m(front + 7.6), s > 0 ? m(10.5) : -m(11.5), s > 0 ? m(11.5) : -m(10.5), -EPS, z(0.72)));
      k.add('trim', k.box(m(front + 0.15), m(front + 7.6), s > 0 ? m(10.45) : -m(11.55), s > 0 ? m(11.55) : -m(10.45), z(0.72) - EPS, z(0.72) + Math.max(mr * 0.45, z(0.14))));
    }
    // Escadas laterais mais curtas nos outros braços, também baixas.
    for (const [dx, dy] of DIRS) if (dx !== 1) {
      for (let i = 0; i < 4; i++) {
        const c0 = front + 0.2 + i * (run / S) * 0.9, c1 = front + 5.4, h = z(0.42) * (1 - (i + 0.15) / 4) + mr * 0.12;
        if (dx) k.add('base', k.box(dx > 0 ? m(c0) : -m(c1), dx > 0 ? m(c1) : -m(c0), -m(6.2), m(6.2), -EPS, Math.max(h, mr * 0.35)));
        else k.add('base', k.box(-m(6.2), m(6.2), dy > 0 ? m(c0) : -m(c1), dy > 0 ? m(c1) : -m(c0), -EPS, Math.max(h, mr * 0.35)));
      }
    }

    // Fuste esguio de 72 m em travertino, nascendo logo acima do mausoléu.
    const r0 = Math.max(3.35, (1.45 * mf) / S), r1 = Math.max(2.35, (1.1 * mf) / S), ZA = 2.75, ZB = 68.4;
    const rr = (zz: number) => r0 + ((r1 - r0) * (zz - ZA)) / (ZB - ZA);
    k.add('wall', k.hull([...k.rectPts(m(r0), m(r0)).map((p): P3 => [p[0], p[1], z(ZA) - EPS]), ...k.rectPts(m(r1), m(r1)).map((p): P3 => [p[0], p[1], z(ZB)])]));
    // Faixas horizontais reentrantes das fiadas de travertino.
    const grooveH = Math.max(mr * 1.05, z(0.42)), grooveD = Math.max(d * 0.95, mr * 0.9);
    for (let zz = ZA + 3.4; zz < ZB - 1.6; zz += 2.15) {
      const h = rr(zz);
      const outer = B(-h - 1, h + 1, -h - 1, h + 1, z(zz) - grooveH / 2, z(zz) + grooveH / 2);
      const inner = B(-h + grooveD / S, h - grooveD / S, -h + grooveD / S, h - grooveD / S, z(zz) - grooveH, z(zz) + grooveH);
      k.cut('wall', k.sub(outer, inner));
    }
    // Caneluras finas verticais, reentrantes, em cada face.
    const canW = Math.max(m(0.16), mf * 0.5), canD = Math.max(d * 0.45, mr * 0.45);
    for (const [dx, dy] of DIRS) for (const t of [] as number[]) {
      const h = rr((ZA + ZB) / 2);
      if (dx) {
        const x0 = dx > 0 ? m(h) - canD : -m(h) - canD, x1 = dx > 0 ? m(h) + canD : -m(h) + canD;
        k.cut('wall', k.box(x0, x1, m(t * h) - canW / 2, m(t * h) + canW / 2, z(ZA + 1.6), z(ZB - 1.8)));
      } else {
        const y0 = dy > 0 ? m(h) - canD : -m(h) - canD, y1 = dy > 0 ? m(h) + canD : -m(h) + canD;
        k.cut('wall', k.box(m(t * h) - canW / 2, m(t * h) + canW / 2, y0, y1, z(ZA + 1.6), z(ZB - 1.8)));
      }
    }
    // Baixos-relevos frontais na parte baixa do fuste: figuras, cavalos e faixas de inscrição.
    const proud = Math.max(d * 0.95, mr * 1.15);
    const relief = (dx: number, dy: number, t: number, z0: number, wd: number, h: number) => {
      const face = rr(z0 + h / 2);
      k.add('stone', k.onWall(k.rect(m(t), z(z0), Math.max(m(wd), 1.5 * mf), Math.max(z(h), 1.8 * mr)), [dx * m(face), dy * m(face)], [dx, dy], -EPS, proud * 1.25));
    };
    const head = (dx: number, dy: number, t: number, zz: number) => {
      const face = rr(zz), rad = Math.max(m(0.42), mf * 0.85);
      const ox = dx ? dx * (m(face) + proud * 0.35) : m(t), oy = dy ? dy * (m(face) + proud * 0.35) : m(t);
      k.add('stone', k.ball(ox, oy, z(zz), rad * 1.15, 1.05));
    };
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as [number, number][]) {
      // figura em pé, figura ajoelhada, cavaleiro e faixa de inscrição
      relief(dx, dy, -1.45, 7.6, 1.15, 4.4); head(dx, dy, -1.45, 12.3);
      relief(dx, dy, 0.15, 7.2, 1.7, 2.6); head(dx, dy, 0.15, 10.1);
      relief(dx, dy, 1.55, 8.4, 1.05, 3.6); head(dx, dy, 1.55, 12.3);
      relief(dx, dy, -0.2, 13.6, 3.4, 0.7);
      relief(dx, dy, 0.6, 15.4, 1.5, 3.8); head(dx, dy, 0.6, 19.5);
      relief(dx, dy, -1.2, 16.2, 1.3, 2.2);
      relief(dx, dy, 0.0, 20.6, 3.6, 0.65);
    }
    // Topo escalonado, plano, sem piramidão.
    const rt = r1;
    k.add('wall', B(-rt * 1.04, rt * 1.04, -rt * 1.04, rt * 1.04, z(ZB) - EPS, z(69.3)));
    k.add('trim', B(-rt * 0.78, rt * 0.78, -rt * 0.78, rt * 0.78, z(69.3) - EPS, z(70.5)));
    k.add('wall', B(-rt * 0.52, rt * 0.52, -rt * 0.52, rt * 0.52, z(70.5) - EPS, z(72)));
    return k.finish({ x0: -m(30), x1: m(30), y0: -m(28), y1: m(28) });
  } finally { k.A.dispose(); }
}
