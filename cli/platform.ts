import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { HttpError, type Platform } from '../src/core/types';

/** Plataforma Node: fetch nativo com cache em disco e PNG via pngjs. */
export function nodePlatform(cacheDir: string | null): Platform {
  if (cacheDir) mkdirSync(cacheDir, { recursive: true });
  return {
    async fetchBytes(url, o = {}) {
      const file = cacheDir && o.cacheDays ? join(cacheDir, createHash('sha1').update(url + (o.body ?? '')).digest('hex')) : null;
      if (file && existsSync(file) && Date.now() - statSync(file).mtimeMs < o.cacheDays! * 864e5) return new Uint8Array(readFileSync(file));
      const headers: Record<string, string> = { 'User-Agent': 'CityFrame3D/2.0' };
      if (o.body) headers['Content-Type'] = 'application/x-www-form-urlencoded';
      const r = await fetch(url, { method: o.method ?? 'GET', body: o.body, headers, signal: AbortSignal.timeout(o.timeoutMs ?? 30000) });
      if (!r.ok) throw new HttpError(r.status, `HTTP ${r.status}`);
      const b = new Uint8Array(await r.arrayBuffer());
      if (file) writeFileSync(file, b);
      return b;
    },
    async decodePng(bytes) { const p = PNG.sync.read(Buffer.from(bytes)); return { width: p.width, height: p.height, data: p.data }; },
  };
}
