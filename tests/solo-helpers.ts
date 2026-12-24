import { expect } from 'vitest';
import { designOf, type Destination } from '../src/core/catalog';
import { placeDestination } from '../src/core/monument/place';
import type { ModelResult } from '../src/core/pipeline';
import { analyzeMesh } from '../src/core/quality';
import { buildSolo } from '../src/core/solo';
import { fromMesh, type Wasm } from '../src/core/solids';
import { DEFAULT_CONFIG, type ModelConfig, type Notice } from '../src/core/types';

export const soloConfig = (d: Destination): ModelConfig => ({ ...DEFAULT_CONFIG, name: d.name.pt, plaqueText: d.name.pt, lat: d.lat, lon: d.lon, areaM: d.areaM, widthMm: 150, depthMm: 150, solo: true, destination: placeDestination(d, designOf(d)) });
export const solo = (w: Wasm, d: Destination) => { const notices: Notice[] = []; return buildSolo(w, soloConfig(d), notices, () => undefined); };

/** Mede de novo a malha pronta, sólido e cada cor, sem confiar no que o portão informou. */
export function expectWatertight(r: ModelResult, name = '') {
  const closed = { watertight: true, boundaryEdges: 0, nonManifoldEdges: 0, misorientedEdges: 0 };
  expect(r.gate.checks.filter((c) => !c.ok), name).toEqual([]); expect(r.layersGate.checks.filter((c) => !c.ok), name).toEqual([]);
  const s = analyzeMesh(r.solid); expect(s, name).toMatchObject(closed); expect(s.components, name).toHaveLength(1);
  for (const l of r.layers) expect(analyzeMesh(l.mesh), `${name} ${l.key}`).toMatchObject(closed);
  expect(new Set(r.layers.map((l) => l.key)).size).toBe(r.layers.length);
  // As cores repartem o sólido: sem sobreposição e sem vazio entre elas.
  expect(r.layers.reduce((a, l) => a + l.stats.volumeCm3, 0) / r.stats.volumeCm3, name).toBeCloseTo(1, 2);
}

/** Maior fração da área de um corte horizontal mais fina que `mm` (abertura morfológica em 24 alturas). */
export function thinShare(w: Wasm, r: ModelResult, mm: number, from = 5.5): number {
  const m = fromMesh(w, r.solid), h = r.stats.sizeMm[2]; let worst = 0;
  for (let k = 1; k <= 24; k++) {
    const cs = m.slice(from + ((h - from - 0.5) * k) / 25), a = cs.area();
    if (a >= 0.05) { const shrunk = cs.offset(-mm / 2, 'Miter', 4), back = shrunk.offset(mm / 2 + 0.005, 'Miter', 4), lost = cs.subtract(back); worst = Math.max(worst, lost.area() / a); shrunk.delete(); back.delete(); lost.delete(); }
    cs.delete();
  }
  m.delete(); return worst;
}
