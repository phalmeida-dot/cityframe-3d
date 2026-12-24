import Module from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { analyzeMesh } from '../src/core/quality';
import { buildRelief, DEFAULT_RELIEF, depthToHeights, syntheticDepth, type DepthMap } from '../src/core/relief';
import type { Wasm } from '../src/core/solids';

let w: Wasm;
beforeAll(async () => { w = await Module(); w.setup(); });
const small = { ...DEFAULT_RELIEF, widthMm: 60 };

describe('relevo por profundidade', () => {
  it.each([['com moldura', {}], ['sem moldura, invertido', { border: false, invert: true }], ['sem suavizar, alto', { smooth: 0, depthMm: 15 }]])('%s: placa e peças fechadas', (_n, over) => {
    const o = { ...small, ...over }, r = buildRelief(w, syntheticDepth(), o);
    expect(r.gate.checks.filter((c) => !c.ok)).toEqual([]);
    expect(r.layers).toHaveLength(2);
    for (const l of r.layers) expect(analyzeMesh(l.mesh)).toMatchObject({ watertight: true, boundaryEdges: 0, nonManifoldEdges: 0 });
    expect(r.stats.sizeMm[0]).toBeCloseTo(60, 2); expect(r.stats.sizeMm[1]).toBeCloseTo((60 * 220) / 320, 1);
    expect(r.stats.components).toBe(1);
    expect(r.layers.reduce((s, l) => s + l.stats.volumeCm3, 0) / r.stats.volumeCm3).toBeCloseTo(1, 2);
  });
  it('mapa ruidoso com NaN e infinitos ainda fecha', () => {
    const data = Float32Array.from({ length: 90 * 60 }, (_, i) => (i % 97 === 0 ? NaN : i % 101 === 0 ? Infinity : Math.sin(i * 12.9898) * 43758.5453 % 1));
    expect(buildRelief(w, { width: 90, height: 60, data }, small).gate.ok).toBe(true);
  });
  const ramp: DepthMap = { width: 4, height: 4, data: Float32Array.from([9, 9, 9, 9, 6, 6, 6, 6, 3, 3, 3, 3, 0, 0, 0, 0]) };
  it('não espelha: o topo da foto vira o lado +y; inverter troca alto e baixo', () => {
    const h = depthToHeights(ramp, 4, 4, { smooth: 0, invert: false, gamma: 1, level: false });
    expect(h[0]).toBeCloseTo(0); expect(h[15]).toBeCloseTo(1);
    expect(depthToHeights(ramp, 4, 4, { smooth: 0, invert: true, gamma: 1, level: false })[0]).toBeCloseTo(1);
  });
  it('corrigir inclinação tira a rampa e realça a saliência', () => {
    const n = 40, data = Float32Array.from({ length: n * n }, (_, k) => (k % n) * 1 + (Math.hypot((k % n) - 20, ((k / n) | 0) - 20) < 6 ? 6 : 0)), at = (h: Float32Array, i: number, j: number) => h[j * n + i];
    const raw = depthToHeights({ width: n, height: n, data }, n, n, { smooth: 0, invert: false, gamma: 1, level: false }), lev = depthToHeights({ width: n, height: n, data }, n, n, { smooth: 0, invert: false, gamma: 1, level: true });
    expect(at(raw, 38, 2)).toBeGreaterThan(at(raw, 20, 20)); expect(at(lev, 20, 20)).toBeGreaterThan(at(lev, 38, 2) + 0.4);
  });
  it('recusa mapa liso, vazio, de tamanho errado e medidas fora da faixa', () => {
    const o = { smooth: 0, invert: false, gamma: 1, level: false };
    expect(() => depthToHeights({ width: 2, height: 2, data: new Float32Array(4) }, 4, 4, o)).toThrow('DEPTH_FLAT');
    expect(() => depthToHeights({ width: 2, height: 2, data: new Float32Array(4).fill(NaN) }, 4, 4, o)).toThrow('DEPTH_EMPTY');
    expect(() => depthToHeights({ width: 3, height: 2, data: new Float32Array(4) }, 4, 4, o)).toThrow('DEPTH_SIZE');
    expect(() => buildRelief(w, ramp, { ...small, widthMm: 5000 })).toThrow('RELIEF_SIZE');
  });
});
