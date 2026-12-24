import { HttpError, type Platform } from '../core/types';

const CACHE = 'cityframe-v1', STAMP = 'x-cityframe-at';
/** Plataforma do navegador: fetch com timeout, Cache API e PNG via createImageBitmap/OffscreenCanvas. */
export const browserPlatform: Platform = {
  async fetchBytes(url, o = {}) {
    const store = o.cacheDays && !o.body && 'caches' in self ? await caches.open(CACHE).catch(() => null) : null;
    const hit = await store?.match(url);
    if (hit && Date.now() - +(hit.headers.get(STAMP) ?? 0) < o.cacheDays! * 864e5) return new Uint8Array(await hit.arrayBuffer());
    const r = await fetch(url, {
      method: o.method ?? 'GET', body: o.body, signal: AbortSignal.timeout(o.timeoutMs ?? 30000),
      headers: o.body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : undefined,
    });
    if (!r.ok) throw new HttpError(r.status, `HTTP ${r.status}`);
    const b = new Uint8Array(await r.arrayBuffer());
    // Cota cheia não pode derrubar a geração.
    await store?.put(url, new Response(b.slice(), { headers: { [STAMP]: String(Date.now()) } })).catch(() => undefined);
    return b;
  },
  async decodePng(bytes) {
    // Sem gerenciamento de cor nem alfa pré-multiplicado: os canais são dados de altitude.
    const bmp = await createImageBitmap(new Blob([bytes.slice()], { type: 'image/png' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(bmp, 0, 0);
    const d = g.getImageData(0, 0, bmp.width, bmp.height);
    bmp.close();
    return { width: d.width, height: d.height, data: d.data };
  },
};
