import { lonToTile, latToTile, type Projector } from './geo';
import { HttpError, type Notice, type Platform } from './types';

export const TERRARIUM_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';
export const decodeTerrarium = (r: number, g: number, b: number) => r * 256 + g + b / 256 - 32768;
const valid = (h: number) => h > -11050 && h < 8900;

/** Troca NoData/valores absurdos e espículas isoladas pela mediana dos vizinhos válidos. */
export function sanitizeDem(h: Float32Array, w: number, ht: number, pixelM: number): number {
  const src = h.slice();
  let fixed = 0;
  // Um pixel só é espícula se destoar da mediana mais do que um paredão real (~80°) permitiria.
  const limit = Math.max(40, pixelM * 6);
  const near: number[] = [];
  for (let y = 0; y < ht; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    const ok = valid(src[i]);
    let med = NaN;
    for (let rad = 1; rad <= (ok ? 1 : 32); rad *= 2) {
      near.length = 0;
      for (let dy = -rad; dy <= rad; dy += rad) for (let dx = -rad; dx <= rad; dx += rad) {
        const xx = x + dx, yy = y + dy;
        if ((dx || dy) && xx >= 0 && yy >= 0 && xx < w && yy < ht && valid(src[yy * w + xx])) near.push(src[yy * w + xx]);
      }
      if (near.length >= 3) { near.sort((a, b) => a - b); med = near[near.length >> 1]; break; }
    }
    if (!ok) { h[i] = Number.isNaN(med) ? 0 : med; fixed++; }
    else if (!Number.isNaN(med) && Math.abs(src[i] - med) > limit) { h[i] = med; fixed++; }
  }
  return fixed;
}

export interface Dem { sample(x: number, y: number): number; zoom: number; fixed: number; missing: number }

/** Baixa e costura os tiles Terrarium que cobrem a área; amostragem bilinear em metros locais. */
export async function loadDem(pf: Platform, proj: Projector, halfW: number, halfH: number, cellM: number, notices: Notice[]): Promise<Dem> {
  const [lonW, latS] = proj.inv(-halfW, -halfH), [lonE, latN] = proj.inv(halfW, halfH);
  const lat0 = (latS + latN) / 2;
  const ideal = Math.ceil(Math.log2((156543.034 * Math.cos((lat0 * Math.PI) / 180)) / cellM));
  for (let z = Math.min(15, Math.max(5, ideal)); z >= 5; z--) {
    const fx = (lon: number) => lonToTile(lon, z) * 256 - 0.5, fy = (lat: number) => latToTile(lat, z) * 256 - 0.5;
    const tx0 = Math.floor((fx(lonW) - 2) / 256), tx1 = Math.floor((fx(lonE) + 3) / 256);
    const ty0 = Math.max(0, Math.floor((fy(latN) - 2) / 256)), ty1 = Math.min(2 ** z - 1, Math.floor((fy(latS) + 3) / 256));
    const cols = tx1 - tx0 + 1, rows = ty1 - ty0 + 1;
    if (cols * rows > 30) continue;
    const w = cols * 256, ht = rows * 256, h = new Float32Array(w * ht).fill(-32768);
    let missing = 0, notFound = 0;
    await Promise.all(Array.from({ length: cols * rows }, async (_, k) => {
      const cx = k % cols, cy = (k / cols) | 0, n = 2 ** z;
      try {
        const png = await pf.decodePng(await pf.fetchBytes(`${TERRARIUM_URL}/${z}/${(((tx0 + cx) % n) + n) % n}/${ty0 + cy}.png`, { timeoutMs: 20000, cacheDays: 365 }));
        for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
          const p = (y * png.width + x) * 4;
          h[(cy * 256 + y) * w + cx * 256 + x] = decodeTerrarium(png.data[p], png.data[p + 1], png.data[p + 2]);
        }
      } catch (e) {
        missing++;
        if (e instanceof HttpError && (e.status === 404 || e.status === 403)) notFound++;
      }
    }));
    if (missing === cols * rows && notFound < missing) break; // rede fora: não adianta tentar outros zooms
    if (missing) continue; // zoom sem cobertura completa: usa o anterior
    const pixelM = (156543.034 * Math.cos((lat0 * Math.PI) / 180)) / 2 ** z;
    const fixed = sanitizeDem(h, w, ht, pixelM);
    return {
      zoom: z, fixed, missing,
      sample(x, y) {
        const [lon, lat] = proj.inv(x, y);
        const px = Math.min(w - 1.001, Math.max(0, fx(lon) - tx0 * 256)), py = Math.min(ht - 1.001, Math.max(0, fy(lat) - ty0 * 256));
        const ix = px | 0, iy = py | 0, u = px - ix, v = py - iy, i = iy * w + ix;
        return (h[i] * (1 - u) + h[i + 1] * u) * (1 - v) + (h[i + w] * (1 - u) + h[i + w + 1] * u) * v;
      },
    };
  }
  notices.push({ code: 'demUnavailable' });
  return { zoom: 0, fixed: 0, missing: 1, sample: () => 0 };
}
