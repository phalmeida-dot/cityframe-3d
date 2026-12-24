import type { MapFeatures, Pt } from '../src/core/types';

/** Seis prédios soltos, de tamanhos e alturas diferentes, sem cor mapeada. */
export function cubeRow(): MapFeatures {
  const sq = (x: number, y: number, a: number, b: number): Pt[] => [[x, y], [x + a, y], [x + a, y + b], [x, y + b]];
  const at: [number, number, number, number, number][] = [[-80, -70, 40, 26, 12], [-20, -75, 26, 30, 18], [30, -70, 44, 24, 9], [-80, 10, 30, 40, 24], [-20, 20, 36, 28, 15], [40, 15, 34, 34, 30]];
  return { buildings: at.map(([x, y, a, b, h], i) => ({ id: `w${i + 1}`, polys: [[sq(x, y, a, b)]], tags: { building: 'yes', height: String(h) }, parts: [] })), structures: [], roads: [{ pts: [[-105, -20], [105, -20]], widthM: 8, rank: 3 }], roadAreas: [], walls: [], water: [], waterLines: [], sea: [], green: [], waterIncomplete: false };
}
