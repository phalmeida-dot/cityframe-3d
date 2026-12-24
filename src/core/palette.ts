import { toHex, toLab } from './colors';

export interface Swatch { color: string; share: number }
/**
 * Paleta de uma região RGBA por k-means em Lab. Sementes determinísticas (cor mais distante das já escolhidas),
 * então a mesma seleção sempre devolve as mesmas cores.
 */
export function extractPalette(rgba: ArrayLike<number>, k = 6, maxSamples = 6000): Swatch[] {
  const n = rgba.length >> 2, step = Math.max(1, Math.floor(n / maxSamples)), pts: number[][] = [], rgb: number[][] = [];
  for (let i = 0; i < n; i += step) {
    const o = i * 4;
    if (rgba[o + 3] < 128) continue;
    rgb.push([rgba[o], rgba[o + 1], rgba[o + 2]]); pts.push(toLab(toHex(rgba[o], rgba[o + 1], rgba[o + 2])));
  }
  if (!pts.length) return [];
  const d2 = (a: number[], b: number[]) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  const mean = [0, 1, 2].map((c) => pts.reduce((s, p) => s + p[c], 0) / pts.length);
  const near = pts.map((p) => d2(p, mean));
  let centers = [pts[near.indexOf(Math.min(...near))]];
  const dist = pts.map((p) => d2(p, centers[0]));
  while (centers.length < k) {
    // Percentil 98 em vez do máximo: um pixel isolado não vira semente.
    const cut = dist.slice().sort((a, b) => a - b)[Math.floor(dist.length * 0.98)];
    if (cut < 16) break;
    const c = pts[dist.findIndex((d) => d >= cut)];
    centers.push(c); pts.forEach((p, i) => { dist[i] = Math.min(dist[i], d2(p, c)); });
  }
  const own = new Int32Array(pts.length);
  for (let it = 0; it < 14; it++) {
    let moved = false;
    pts.forEach((p, i) => { let b = 0; for (let c = 1; c < centers.length; c++) if (d2(p, centers[c]) < d2(p, centers[b])) b = c; if (own[i] !== b) { own[i] = b; moved = true; } });
    if (!moved && it) break;
    const sum = centers.map(() => [0, 0, 0, 0]);
    pts.forEach((p, i) => { const s = sum[own[i]]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++; });
    centers = centers.map((c, i) => (sum[i][3] ? [sum[i][0] / sum[i][3], sum[i][1] / sum[i][3], sum[i][2] / sum[i][3]] : c));
  }
  const acc = centers.map(() => [0, 0, 0, 0]);
  rgb.forEach((c, i) => { const s = acc[own[i]]; s[0] += c[0]; s[1] += c[1]; s[2] += c[2]; s[3]++; });
  return acc.filter((s) => s[3]).map((s) => ({ color: toHex(s[0] / s[3], s[1] / s[3], s[2] / s[3]), share: s[3] / pts.length })).sort((a, b) => b.share - a.share);
}
