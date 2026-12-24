import type { Photo } from '../core/photos';

/** Região marcada na foto, em frações da largura e da altura. */
export interface Region { x: number; y: number; w: number; h: number }
export const FULL: Region = { x: 0, y: 0, w: 1, h: 1 };

export async function getJson(url: string): Promise<any> {
  const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status });
  return r.json();
}
function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => no(new Error('IMAGE')); i.src = src; });
}
async function draw(p: Photo, r: Region, max: number): Promise<HTMLCanvasElement> {
  const img = await loadImage(p.image), W = img.naturalWidth, H = img.naturalHeight, sw = Math.max(1, r.w * W), sh = Math.max(1, r.h * H), k = Math.min(1, max / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(sw * k)); c.height = Math.max(1, Math.round(sh * k));
  c.getContext('2d', { willReadFrequently: true })!.drawImage(img, r.x * W, r.y * H, sw, sh, 0, 0, c.width, c.height);
  return c;
}
export async function pixels(p: Photo, r: Region, max: number): Promise<ImageData> {
  const c = await draw(p, r, max);
  return c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
}
export async function toBase64(p: Photo, max = 1024): Promise<{ mime: string; base64: string }> {
  return { mime: 'image/jpeg', base64: (await draw(p, FULL, max)).toDataURL('image/jpeg', 0.88).split(',')[1] };
}
export function fromFiles(files: Iterable<File>, author: string, license: string): Photo[] {
  return [...files].filter((f) => f.type.startsWith('image/')).map((f, i) => {
    const url = URL.createObjectURL(f);
    return { id: `u${Date.now()}-${i}`, title: f.name.replace(/\.\w+$/, ''), thumb: url, image: url, width: 0, height: 0, author, license, licenseUrl: '', page: '', source: 'upload' as const };
  });
}

/** Chaves do usuário: só no localStorage deste navegador, enviadas apenas ao serviço a que pertencem. */
export const secrets = {
  get(k: 'gemini' | 'mapillary'): string { try { return localStorage.getItem(`cf-key-${k}`) ?? ''; } catch { return ''; } },
  set(k: 'gemini' | 'mapillary', v: string) { try { if (v.trim()) localStorage.setItem(`cf-key-${k}`, v.trim()); else localStorage.removeItem(`cf-key-${k}`); } catch { /* armazenamento bloqueado: vale só nesta sessão */ } },
};
