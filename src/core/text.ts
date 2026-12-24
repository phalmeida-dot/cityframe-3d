import type { CrossSection } from 'manifold-3d';
import font from './font.json';
import type { Wasm } from './solids';
import type { Pt } from './types';

const glyphs = font.glyphs as unknown as Record<string, [number, number[][]]>;

/** Contornos do texto com altura de maiúscula `cap` (mm), centrados na origem. Letras fora da fonte são relatadas. */
export function textSection(w: Wasm, text: string, cap: number, maxW: number): { cs: CrossSection; width: number; cap: number; missing: string } {
  let missing = '', pen = 0;
  const placed: { at: number; contours: number[][] }[] = [];
  for (const ch of text.normalize('NFC')) {
    const g = glyphs[ch] ?? glyphs[ch.normalize('NFD')[0]];
    if (!g) { missing += ch; continue; }
    placed.push({ at: pen, contours: g[1] });
    pen += g[0] + 40; // espaçamento extra: evita letras fundidas na impressão
  }
  const s = Math.min(cap / font.capHeight, maxW / Math.max(pen, 1)), dx = -pen / 2, dy = -font.capHeight / 2;
  const contours = placed.flatMap((p) => p.contours.map((c) => {
    const r: Pt[] = [];
    for (let i = 0; i < c.length; i += 2) r.push([(c[i] + p.at + dx) * s, (c[i + 1] + dy) * s]);
    return r;
  }));
  return { cs: contours.length ? w.CrossSection.nonZero(contours) : new w.CrossSection([]), width: pen * s, cap: font.capHeight * s, missing };
}
