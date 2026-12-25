import type { Manifold } from 'manifold-3d';
import type { Wasm } from '../solids';

/**
 * Esculturas e árvores orgânicas: campos de distância com uniões suaves, convertidos em malha fechada pelo próprio Manifold.
 * Tudo é normalizado (altura 1, frente em +x) e guardado em cache; quem usa escala para mm.
 */
type Field = (x: number, y: number, z: number) => number;
type V3 = [number, number, number];
interface Shape { pos: Float32Array; tri: Uint32Array }
const cache = new Map<string, Shape>();
const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const smin = (a: number, b: number, k: number) => { const h = clamp(0.5 + (0.5 * (b - a)) / k); return b + (a - b) * h - k * h * (1 - h); };
const limb = (x: number, y: number, z: number, a: V3, b: V3, r0: number, r1: number) => { const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2], h = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)); return Math.hypot(px - bx * h, py - by * h, pz - bz * h) - (r0 + (r1 - r0) * h); };
const oval = (x: number, y: number, z: number, c: V3, r: V3) => { const px = (x - c[0]) / r[0], py = (y - c[1]) / r[1], pz = (z - c[2]) / r[2], k = Math.hypot(px, py, pz); return (k - 1) * Math.min(r[0], r[1], r[2]) * (k > 1 ? 1 : 1); };
const step = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Interpola uma tabela [z, rx, ry]. */
const table = (t: V3[], z: number): [number, number] => { let i = 1; while (i < t.length - 1 && z > t[i][0]) i++; const a = t[i - 1], b = t[i], f = step(a[0], b[0], z); return [a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]; };
/** Corpo vestido: seções elípticas com pregas que se abrem para baixo. */
const robe = (x: number, y: number, z: number, t: V3[], folds: number, amp: number, twist = 2.5, x0 = 0) => {
  const [rx, ry] = table(t, z), px = x - x0, a = Math.atan2(y / ry, px / rx), k = Math.hypot(px / rx, y / ry), down = 1 - step(0.1, 0.72, z);
  const f = amp * (0.35 + 0.65 * down) * (Math.sin(folds * a + twist * z * 4 + 0.8) + 0.45 * Math.sin((folds * 1.6 + 1) * a - twist * z * 6)), d = (k - 1) * Math.min(rx, ry) - f;
  return Math.max(d, z - t[t.length - 1][0]);
};
const head = (x: number, y: number, z: number, c: V3, r: number, o: { beard?: boolean; hair?: number; face?: number } = {}) => {
  const px = x - c[0], py = y - c[1], pz = z - c[2]; let d = oval(px, py, pz, [0, 0, 0], [r * 0.95, r * 0.78, r * 1.18]);
  d = smin(d, oval(px, py, pz, [r * 0.42, 0, -r * 0.55], [r * 0.45, r * 0.48, r * 0.5]), r * 0.25); // queixo
  d = smin(d, limb(px, py, pz, [r * 0.86, 0, r * 0.18], [r * 1.12, 0, -r * 0.14], r * 0.12, r * 0.19), r * 0.12); // nariz
  d = smin(d, limb(px, py, pz, [r * 0.72, -r * 0.42, r * 0.3], [r * 0.72, r * 0.42, r * 0.3], r * 0.2, r * 0.2), r * 0.16); // arcada
  for (const s of [-1, 1]) d = Math.max(d, -oval(px, py, pz, [r * 0.98, s * r * 0.33, r * 0.08], [r * 0.2, r * 0.2, r * 0.13]));
  if (o.hair) { d = smin(d, oval(px, py, pz, [-r * 0.14, 0, r * 0.24], [r * 1.02, r * 1.02, r * 1.14]), r * 0.1); d = smin(d, limb(px, py, pz, [-r * 0.38, 0, 0.02 * r], [-r * 0.44, 0, -r * o.hair], r * 0.84, r * 0.66), r * 0.22); }
  if (o.beard) d = smin(d, limb(px, py, pz, [r * 0.55, 0, -r * 0.7], [r * 0.6, 0, -r * 1.3], r * 0.42, r * 0.2), r * 0.18);
  return d;
};
/** Figuras; `q` é o raio mínimo imprimível na escala normalizada. */
const FIGURES: Record<string, (q: number) => [Field, V3, V3]> = {
  // Cristo de braços abertos: túnica art déco em pregas retas, mangas largas pendentes, cabeça inclinada.
  open: (q) => { const T: V3[] = [[0, 0.115, 0.135], [0.12, 0.1, 0.118], [0.45, 0.083, 0.1], [0.62, 0.08, 0.108], [0.76, 0.072, 0.128], [0.83, 0.045, 0.075], [0.85, 0.03, 0.03]]; return [(x, y, z) => {
    let d = robe(x, y, z, T, 11, 0.0075, 0.35); const a = Math.abs(y);
    d = smin(d, limb(x, a, z, [0, 0.09, 0.785], [0.012, 0.3, 0.783], Math.max(0.046, q), Math.max(0.04, q)), 0.03);
    // manga: pano que cai do braço, mais comprido junto ao punho
    const drop = 0.05 + 0.075 * step(0.1, 0.33, a), sl = Math.max(Math.abs(z - (0.79 - drop / 2)) - drop / 2, Math.abs(x - 0.004) - Math.max(0.03, q) + 0.007 * Math.sin(a * 95 + z * 25), a - 0.355, 0.06 - a); d = smin(d, sl, 0.018);
    d = smin(d, limb(x, a, z, [0.012, 0.3, 0.783], [0.018, 0.415, 0.782], Math.max(0.026, q), Math.max(0.021, q)), 0.012);
    d = smin(d, oval(x, a, z, [0.022, 0.445, 0.782], [Math.max(0.024, q), 0.045, Math.max(0.017, q)]), 0.012); d = smin(d, limb(x, a, z, [0.03, 0.42, 0.785], [0.05, 0.445, 0.79], Math.max(0.01, q), Math.max(0.008, q)), 0.008);
    // manto cruzado suave integrado à túnica
    d = smin(d, limb(x, y, z, [0.052, -0.095, 0.71], [0.068, 0.062, 0.47], 0.015, 0.013), 0.026); d = smin(d, limb(x, y, z, [0.068, 0.062, 0.47], [0.074, 0.045, 0.21], 0.013, 0.014), 0.026);
    d = smin(d, limb(x, y, z, [0, 0, 0.82], [0.012, 0, 0.875], 0.036, 0.032), 0.022); d = smin(d, head(x, y, z, [0.02, 0, 0.928], 0.059, { beard: true, hair: 1.2 }), 0.014);
    for (const s of [-1, 1]) d = smin(d, oval(x, y, z, [0.115, s * 0.045, 0.012], [0.045, 0.026, 0.022]), 0.01);
    return d; }, [-0.17, -0.53, -0.03], [0.19, 0.53, 1.03]]; },
  // Liberdade: estola pesada, braço direito erguido, tábua no esquerdo, diadema (raios e tocha entram à parte).
  torch: (q) => { const T: V3[] = [[0, 0.15, 0.165], [0.2, 0.128, 0.142], [0.48, 0.108, 0.125], [0.6, 0.096, 0.112], [0.72, 0.092, 0.13], [0.8, 0.06, 0.09], [0.83, 0.034, 0.036]]; return [(x, y, z) => {
    let d = robe(x, y, z, T, 9, 0.0125, 1.1);
    d = smin(d, limb(x, y, z, [0, -0.1, 0.765], [0.012, -0.165, 0.89], 0.05, 0.04), 0.03); d = smin(d, limb(x, y, z, [0.012, -0.165, 0.89], [0.03, -0.18, 1.08], 0.037, 0.026), 0.015); d = smin(d, oval(x, y, z, [0.032, -0.18, 1.1], [0.034, 0.032, 0.034]), 0.012);
    d = smin(d, limb(x, y, z, [0, 0.11, 0.755], [0.03, 0.17, 0.6], 0.05, 0.045), 0.03); d = smin(d, limb(x, y, z, [0.03, 0.17, 0.6], [0.14, 0.125, 0.585], 0.042, 0.027), 0.02); d = smin(d, limb(x, y, z, [0, 0.16, 0.62], [-0.015, 0.165, 0.36], 0.04, 0.018), 0.03);
    { const c = Math.cos(0.45), s = Math.sin(0.45), px = (x - 0.135) * c + (y - 0.115) * s, py = -(x - 0.135) * s + (y - 0.115) * c; d = smin(d, Math.max(Math.abs(px) - Math.max(0.019, q), Math.abs(py) - 0.062, Math.abs(z - 0.655) - 0.098), 0.006); }
    d = smin(d, limb(x, y, z, [0.075, -0.11, 0.74], [0.11, 0.1, 0.5], 0.026, 0.022), 0.018); d = smin(d, limb(x, y, z, [0.11, 0.1, 0.5], [0.13, 0.06, 0.24], 0.022, 0.02), 0.02); d = smin(d, limb(x, y, z, [0.115, 0.03, 0.5], [0.15, -0.05, 0.1], 0.02, 0.026), 0.02);
    d = smin(d, limb(x, y, z, [0, 0, 0.79], [0.008, 0, 0.87], 0.038, 0.034), 0.02); d = smin(d, head(x, y, z, [0.014, 0, 0.915], 0.057, { hair: 0.5 }), 0.012);
    { const k = Math.hypot(x - 0.008, y); d = smin(d, Math.max(Math.abs(k - 0.057) - Math.max(0.013, q), Math.abs(z - 0.952 - x * 0.25) - 0.014), 0.006); }
    return d; }, [-0.2, -0.25, -0.03], [0.23, 0.25, 1.16]]; },
  // Buda em lótus: pernas cruzadas, mãos em dhyana, manto sobre o ombro, orelhas longas e ushnisha.
  seated: (q) => [(x, y, z) => {
    const a = Math.abs(y); let d = oval(x, y, z, [-0.02, 0, 0.1], [0.24, 0.3, 0.115]);
    d = smin(d, limb(x, a, z, [-0.06, 0.13, 0.13], [0.14, 0.335, 0.105], 0.11, 0.085), 0.05); d = smin(d, limb(x, y, z, [0.15, 0.32, 0.09], [0.24, -0.12, 0.1], 0.07, 0.05), 0.03); d = smin(d, limb(x, y, z, [0.14, -0.32, 0.085], [0.2, 0.1, 0.135], 0.07, 0.045), 0.03);
    d = smin(d, oval(x, y, z, [-0.05, 0, 0.34], [0.135, 0.17, 0.22]), 0.06); d = smin(d, oval(x, y, z, [-0.05, 0, 0.56], [0.12, 0.215, 0.12]), 0.07);
    d = smin(d, limb(x, a, z, [-0.05, 0.215, 0.6], [-0.01, 0.285, 0.36], 0.072, 0.06), 0.035); d = smin(d, limb(x, a, z, [-0.01, 0.285, 0.36], [0.16, 0.09, 0.225], 0.058, 0.04), 0.03); d = smin(d, oval(x, y, z, [0.18, 0, 0.225], [0.05, 0.1, 0.034]), 0.02);
    // pregas do manto: sulcos em arco a partir do ombro esquerdo
    const r = Math.hypot(y - 0.2, z - 0.72); d += 0.0075 * Math.sin(r * 78) * step(0.02, 0.1, x + 0.05) * step(0.26, 0.31, z) * (1 - step(0.6, 0.66, z)); d += 0.006 * Math.sin(Math.hypot(x, y) * 70) * (1 - step(0.13, 0.2, z)) * step(0.03, 0.06, z);
    d = smin(d, limb(x, y, z, [0.07, -0.13, 0.36], [0.045, 0.16, 0.6], 0.018, 0.022), 0.012);
    d = smin(d, limb(x, y, z, [-0.04, 0, 0.64], [-0.02, 0, 0.73], 0.062, 0.058), 0.03); d = smin(d, head(x, y, z, [-0.005, 0, 0.81], 0.088, {}), 0.015);
    d = smin(d, oval(x, y, z, [-0.02, 0, 0.845], [0.09, 0.083, 0.082]) + 0.0035 * Math.sin(y * 210) * Math.sin(z * 210), 0.006); d = smin(d, oval(x, y, z, [-0.025, 0, 0.94], [0.045, 0.045, 0.05]), 0.02); d = smin(d, limb(x, a, z, [-0.008, 0.077, 0.825], [0, 0.076, 0.745], Math.max(0.014, q), Math.max(0.017, q)), 0.008);
    return d; }, [-0.33, -0.47, -0.03], [0.34, 0.47, 1.03]],
  // Cavalo a passo com cavaleiro; pescoço arqueado, crina, cauda e manta.
  horse: (q) => [(x, y, z) => {
    const a = Math.abs(y); let d = smin(oval(x, y, z, [0.15, 0, 0.455], [0.135, 0.1, 0.125]), oval(x, y, z, [-0.17, 0, 0.47], [0.145, 0.108, 0.125]), 0.05); d = smin(d, limb(x, y, z, [0.13, 0, 0.45], [-0.16, 0, 0.45], 0.1, 0.1), 0.04);
    const L = (h: V3, k: V3, f: V3, p: V3) => { d = smin(d, limb(x, y, z, h, k, 0.062, 0.037), 0.03); d = smin(d, limb(x, y, z, k, f, Math.max(0.033, q), Math.max(0.024, q)), 0.012); d = smin(d, limb(x, y, z, f, p, Math.max(0.026, q), Math.max(0.032, q)), 0.01); };
    L([0.2, 0.06, 0.4], [0.3, 0.065, 0.29], [0.27, 0.065, 0.13], [0.31, 0.065, 0.095]); L([0.19, -0.06, 0.4], [0.2, -0.065, 0.23], [0.19, -0.065, 0.06], [0.215, -0.065, 0.02]); L([-0.2, 0.065, 0.42], [-0.26, 0.07, 0.23], [-0.3, 0.07, 0.07], [-0.275, 0.07, 0.02]); L([-0.18, -0.065, 0.42], [-0.17, -0.07, 0.24], [-0.23, -0.07, 0.08], [-0.2, -0.07, 0.02]);
    d = smin(d, limb(x, y, z, [0.22, 0, 0.5], [0.35, 0, 0.73], 0.095, 0.055), 0.04); d = smin(d, limb(x, y, z, [0.35, 0, 0.745], [0.475, 0, 0.61], 0.052, 0.03), 0.02); d = smin(d, limb(x, a, z, [0.335, 0.026, 0.78], [0.335, 0.032, 0.825], Math.max(0.014, q), Math.max(0.01, q)), 0.008);
    d = smin(d, limb(x, y, z, [0.315, 0, 0.8], [0.13, 0, 0.6], Math.max(0.026, q), Math.max(0.03, q)) + 0.006 * Math.sin((x - z) * 120), 0.012); d = smin(d, limb(x, y, z, [-0.3, 0, 0.53], [-0.38, 0, 0.42], Math.max(0.034, q), Math.max(0.045, q)), 0.02); d = smin(d, limb(x, y, z, [-0.38, 0, 0.42], [-0.37, 0, 0.2], Math.max(0.045, q), Math.max(0.024, q)) + 0.004 * Math.sin(y * 200 + z * 40), 0.02);
    d = smin(d, Math.max(oval(x, y, z, [-0.02, 0, 0.47], [0.115, 0.122, 0.13]), 0.42 - z), 0.008); // manta
    d = smin(d, limb(x, a, z, [-0.01, 0.06, 0.6], [0.09, 0.125, 0.45], 0.052, 0.04), 0.02); d = smin(d, limb(x, a, z, [0.09, 0.125, 0.45], [0.05, 0.132, 0.3], 0.036, 0.027), 0.012); d = smin(d, limb(x, a, z, [0.05, 0.132, 0.29], [0.105, 0.135, 0.275], Math.max(0.022, q), Math.max(0.018, q)), 0.01);
    d = smin(d, limb(x, y, z, [-0.02, 0, 0.6], [-0.01, 0, 0.8], 0.06, 0.07), 0.02); d = smin(d, oval(x, y, z, [-0.01, 0, 0.8], [0.062, 0.1, 0.05]), 0.03); d = smin(d, limb(x, y, z, [-0.06, 0, 0.8], [-0.2, 0, 0.56], 0.065, 0.075) + 0.007 * Math.sin(y * 90), 0.03); // capa
    d = smin(d, limb(x, y, z, [0, 0.1, 0.8], [0.07, 0.13, 0.68], 0.034, 0.03), 0.015); d = smin(d, limb(x, y, z, [0.07, 0.13, 0.68], [0.17, 0.05, 0.67], 0.028, 0.023), 0.012); d = smin(d, limb(x, y, z, [0, -0.1, 0.8], [0.08, -0.15, 0.86], 0.034, 0.03), 0.015); d = smin(d, limb(x, y, z, [0.08, -0.15, 0.86], [0.2, -0.17, 0.97], 0.028, Math.max(0.022, q)), 0.012);
    d = smin(d, limb(x, y, z, [-0.01, 0, 0.84], [0, 0, 0.88], 0.028, 0.026), 0.01); d = smin(d, head(x, y, z, [0.004, 0, 0.922], 0.042, { hair: 0.3 }), 0.008); d = smin(d, Math.max(oval(x, y, z, [-0.002, 0, 0.955], [0.075, 0.066, 0.02]), -1), 0.006); // chapéu
    return d; }, [-0.47, -0.23, -0.03], [0.55, 0.23, 1.02]],
  // Herói em pé com manto e contraposto.
  stand: (q) => standing(q, false), sword: (q) => standing(q, true),
};
function standing(q: number, sword: boolean): [Field, V3, V3] {
  const T: V3[] = [[0.3, 0.085, 0.112], [0.45, 0.082, 0.1], [0.58, 0.066, 0.084], [0.72, 0.08, 0.118], [0.79, 0.064, 0.108], [0.835, 0.034, 0.04]];
  return [(x, y, z) => {
    let d = Math.max(robe(x, y, z, T, 9, 0.008, 0.8), 0.3 - z);
    d = smin(d, limb(x, y, z, [0.005, -0.055, 0.42], [0.03, -0.062, 0.22], 0.058, 0.04), 0.02); d = smin(d, limb(x, y, z, [0.03, -0.062, 0.22], [0.01, -0.066, 0.03], 0.042, 0.027), 0.012); d = smin(d, limb(x, y, z, [0, 0.055, 0.42], [0.012, 0.062, 0.22], 0.058, 0.041), 0.02); d = smin(d, limb(x, y, z, [0.012, 0.062, 0.22], [-0.03, 0.068, 0.03], 0.042, 0.028), 0.012);
    d = smin(d, limb(x, y, z, [0, -0.066, 0.02], [0.075, -0.075, 0.016], 0.03, 0.024), 0.012); d = smin(d, limb(x, y, z, [-0.04, 0.068, 0.02], [0.035, 0.088, 0.016], 0.03, 0.024), 0.012);
    // manto às costas, do ombro ao chão
    { const w = 0.085 + 0.07 * (1 - z), m = Math.max(Math.abs(x + 0.062 + 0.05 * (1 - z) + 0.01 * Math.sin(y * 62 + z * 4)) - Math.max(0.021, q), Math.abs(y) - w, z - 0.8); d = smin(d, m, 0.03); }
    d = smin(d, limb(x, y, z, [0.05, 0.1, 0.77], [0.075, -0.07, 0.6], 0.022, 0.018), 0.014); d = smin(d, Math.max(Math.abs(Math.hypot(x, y * 0.8) - 0.066) - 0.014, Math.abs(z - 0.575) - 0.014), 0.008);
    const A = (s: number, e: V3, h: V3) => { d = smin(d, limb(x, y, z, [0, s * 0.105, 0.765], e, 0.042, 0.033), 0.02); d = smin(d, limb(x, y, z, e, h, 0.032, 0.023), 0.012); d = smin(d, oval(x, y, z, h, [0.029, 0.026, 0.032]), 0.01); };
    if (sword) { A(-1, [0.05, -0.18, 0.91], [0.08, -0.2, 1.08]); A(1, [0.03, 0.17, 0.6], [0.11, 0.13, 0.52]); d = Math.min(d, limb(x, y, z, [0.08, -0.2, 1.06], [0.1, -0.25, 1.5], Math.max(0.02, q), Math.max(0.011, q))); d = smin(d, limb(x, y, z, [0.03, -0.215, 1.135], [0.135, -0.205, 1.135], Math.max(0.014, q), Math.max(0.014, q)), 0.006); }
    else { A(-1, [0.045, -0.165, 0.6], [0.17, -0.14, 0.66]); d = smin(d, limb(x, y, z, [0.17, -0.14, 0.6], [0.18, -0.14, 0.76], Math.max(0.02, q), Math.max(0.02, q)), 0.008); A(1, [-0.01, 0.17, 0.6], [0.045, 0.145, 0.46]); }
    d = smin(d, limb(x, y, z, [0, 0, 0.8], [0.008, 0, 0.87], 0.034, 0.03), 0.018); return smin(d, head(x, y, z, [0.012, 0, 0.922], 0.054, { hair: 0.35 }), 0.01);
  }, [-0.2, -0.33, -0.03], [0.24, 0.27, sword ? 1.54 : 1.02]];
}

function shape(w: Wasm, key: string, make: () => [Field, V3, V3], edge: number, flat: boolean): Shape {
  let s = cache.get(key); if (s) return s;
  const [f, min, max] = make(), m = w.Manifold.levelSet((p) => { const d = -f(p[0], p[1], p[2]); return flat ? Math.min(d, p[2]) : d; }, { min, max }, edge, 0), t = m.simplify(edge * 0.06), parts = t.decompose(), main = parts.reduce((a, b) => (b.volume() > a.volume() ? b : a)), g = main.getMesh();
  s = { pos: new Float32Array(g.numVert * 3), tri: g.triVerts.slice() }; for (let i = 0; i < g.numVert; i++) for (let k = 0; k < 3; k++) s.pos[i * 3 + k] = g.vertProperties[i * g.numProp + k];
  m.delete(); t.delete(); parts.forEach((p) => p.delete()); cache.set(key, s); return s;
}
const solid = (w: Wasm, s: Shape, sx: number, sy: number, sz: number, x: number, y: number, z: number, turn = 0): Manifold => {
  const p = new Float32Array(s.pos.length), c = Math.cos(turn), q = Math.sin(turn); for (let i = 0; i < p.length; i += 3) { const a = s.pos[i] * sx, b = s.pos[i + 1] * sy; p[i] = x + a * c - b * q; p[i + 1] = y + a * q + b * c; p[i + 2] = z + s.pos[i + 2] * sz; }
  return new w.Manifold(new w.Mesh({ numProp: 3, vertProperties: p, triVerts: s.tri }));
};
/** Figura de altura `u` (mm) com os pés em z; `mf` é a espessura mínima do perfil. */
export function figure(w: Wasm, pose: string, u: number, mf: number, x: number, y: number, z: number): Manifold {
  const q = Math.ceil(((mf * 0.68) / u) / 0.004) * 0.004, e = Math.round(1 / Math.max(1 / 88, Math.min(1 / 40, 0.42 / u)));
  return solid(w, shape(w, `${pose}|${q.toFixed(3)}|${e}`, () => FIGURES[pose](q), 1 / e, true), u, u, u, x, y, z);
}
export type Tree = 'broad' | 'cypress' | 'pine' | 'palm';
/** Copa de árvore (sem o tronco), raio 1 e altura 1, base em z = 0; quatro variantes por espécie. */
function crown(kind: Tree, v: number): [Field, V3, V3] {
  const h = (i: number) => { const s = Math.sin(i * 127.1 + v * 311.7) * 43758.5453; return s - Math.floor(s); };
  if (kind === 'broad') { const b = Array.from({ length: 11 }, (_, i): [V3, number] => { const a = i * 2.399 + v, t = i / 10, r = 0.62 * Math.sqrt(1 - (t - 0.35) ** 2 * 1.6); return [[r * Math.cos(a) * (0.75 + 0.3 * h(i)), r * Math.sin(a) * (0.75 + 0.3 * h(i + 9)), 0.24 + 0.52 * t], 0.27 + 0.1 * h(i + 20)]; }); return [(x, y, z) => { let d = oval(x, y, z, [0, 0, 0.48], [0.62, 0.62, 0.36]); for (const [c, r] of b) d = smin(d, Math.hypot(x - c[0], y - c[1], (z - c[2]) * 1.35) - r, 0.05); return d + 0.035 * Math.sin(x * 17 + v) * Math.sin(y * 17) * Math.sin(z * 22); }, [-1.15, -1.15, -0.1], [1.15, 1.15, 1.15]]; }
  if (kind === 'cypress') return [(x, y, z) => { const r = 0.94 * Math.sqrt(clamp(z * 9)) * (1 - z) ** 0.62, a = Math.atan2(y, x); return (Math.hypot(x, y) - r - 0.13 * r * Math.sin(5 * a + z * 26 + v) * Math.sin(z * 40)) * 0.6; }, [-1.2, -1.2, -0.02], [1.2, 1.2, 1.02]];
  return [(x, y, z) => { const n = 5, t = clamp(z, 0, 0.999) * n, f = t - Math.floor(t), r = (1 - z) * 0.95 * (1.12 - 0.5 * f) + 0.06, a = Math.atan2(y, x); return (Math.hypot(x, y) - r * (1 + 0.12 * Math.sin(9 * a + Math.floor(t) * 2 + v))) * 0.45; }, [-1.3, -1.3, -0.02], [1.3, 1.3, 1.05]];
}
/** Árvore pronta em mm: [tronco, copa]. A copa sempre envolve o topo do tronco, então nada fica solto. */
export function tree(w: Wasm, kind: Tree, v: number, x: number, y: number, z: number, h: number, r: number, mf: number): [Manifold, Manifold] {
  const rt = Math.max(mf * 0.62, h * 0.045), cyl = (a: number, b: number, r0: number, r1: number, n = 10) => { const c = w.Manifold.cylinder(b - a, r0, r1, n), t = c.translate(x, y, z + a); c.delete(); return t; };
  if (kind === 'palm') {
    const n = 8, c = h * 0.8, f: Manifold[] = [], b = w.Manifold.sphere(Math.max(r * 0.2, mf), 10), q = b.translate(x, y, z + c); b.delete(); f.push(q);
    for (let i = 0; i < n; i++) { const a = (2 * Math.PI * i) / n + v, wd = Math.max(mf * 0.8, r * 0.17), P = (d: number, s: number, up: number): V3 => [x + Math.cos(a) * d - Math.sin(a) * s, y + Math.sin(a) * d + Math.cos(a) * s, z + c + up], th = Math.max(mf * 0.9, r * 0.12); f.push(w.Manifold.hull([P(0, -wd * 0.6, 0), P(0, wd * 0.6, 0), P(0, 0, th), P(r * 0.55, -wd, r * 0.2), P(r * 0.55, wd, r * 0.2), P(r * 0.55, 0, r * 0.2 + th)]), w.Manifold.hull([P(r * 0.52, -wd, r * 0.2), P(r * 0.52, wd, r * 0.2), P(r * 0.52, 0, r * 0.2 + th), P(r, -mf * 0.3, -r * 0.22), P(r, mf * 0.3, -r * 0.22), P(r, 0, -r * 0.22 + mf * 0.9)])); }
    const u = w.Manifold.union(f); f.forEach((m) => m.delete()); return [cyl(-0.3, c, rt, rt * 0.8), u];
  }
  const base = kind === 'broad' ? h * 0.3 : h * 0.1, s = shape(w, `${kind}${v % 4}`, () => crown(kind, v % 4), kind === 'broad' ? 0.17 : 0.15, false);
  return [cyl(-0.3, base + (h - base) * 0.4, rt * 1.15, rt * 0.8), solid(w, s, r, r, h - base, x, y, z + base, v * 1.7)];
}
