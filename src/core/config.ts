import { projector } from './geo';
import { DEDICATED, type PlacedDesign } from './monument/dedicated';
import type { ModelConfig } from './types';

/** Monumento do modo solo: o destino escolhido ou o marco dedicado que estiver na área. */
export function soloDesign(c: ModelConfig): PlacedDesign | null {
  if (c.destination) return c.destination;
  const p = projector(c.lat, c.lon);
  return DEDICATED.find((d) => { const [x, y] = p.fwd(d.lon, d.lat); return Math.max(Math.abs(x), Math.abs(y)) < c.areaM / 2; }) ?? null;
}

/** Códigos dos campos inválidos (lista vazia = configuração imprimível). */
export function validateConfig(c: ModelConfig): string[] {
  const e: string[] = [], within = (v: number, a: number, b: number) => Number.isFinite(v) && v >= a && v <= b;
  if (!within(c.lat, -80, 84) || !within(c.lon, -180, 180)) e.push('coords');
  if (!within(c.areaM, 100, 12000)) e.push('area');
  if (!within(c.widthMm, 40, 400) || !within(c.depthMm, 40, 400) || c.widthMm / c.depthMm > 3 || c.depthMm / c.widthMm > 3) e.push('size');
  if (!within(c.baseMm, 2, 20)) e.push('base');
  if (!within(c.exaggeration, 0.1, 5) || !within(c.buildingScale, 0.5, 4)) e.push('scale');
  if (c.frame && !within(c.frameWidthMm, 3, Math.min(c.widthMm, c.depthMm) / 5)) e.push('frame');
  if (c.solo && !c.monument && !soloDesign(c)) e.push('solo');
  const [x, y] = c.bedMm;
  if (!((c.widthMm <= x && c.depthMm <= y) || (c.widthMm <= y && c.depthMm <= x))) e.push('bed');
  return e;
}
