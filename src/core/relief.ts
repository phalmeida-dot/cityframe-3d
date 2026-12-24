import { qualityGate, type QualityGate } from './quality';
import { Arena, finalize, heightfield, type Grid, type Wasm } from './solids';
import { layerResult, statsOf, type LayerResult, type MeshStats } from './pipeline';

export interface DepthMap { width: number; height: number; /** Linha a linha, de cima para baixo; maior = mais perto da câmera. */ data: Float32Array }
export interface ReliefOptions { widthMm: number; baseMm: number; depthMm: number; smooth: number; invert: boolean; gamma: number; /** Remove a rampa de fundo (foto tirada de lado ou de baixo). */ level: boolean; border: boolean; colorBase: string; colorRelief: string }
export const DEFAULT_RELIEF: ReliefOptions = { widthMm: 120, baseMm: 2, depthMm: 5, smooth: 1, invert: false, gamma: 1, level: true, border: true, colorBase: '#26313d', colorRelief: '#f1e6d2' };
export interface ReliefResult { layers: LayerResult[]; solid: { positions: Float32Array; indices: Uint32Array }; stats: MeshStats; gate: QualityGate; layersGate: QualityGate }

/** Reamostra (média por área), normaliza entre os percentis 1 e 99, suaviza preservando degraus e aplica inversão e contraste. */
export function depthToHeights(d: DepthMap, nx: number, ny: number, o: Pick<ReliefOptions, 'smooth' | 'invert' | 'gamma' | 'level'>): Float32Array {
  if (d.width < 2 || d.height < 2 || d.data.length !== d.width * d.height) throw new Error('DEPTH_SIZE');
  const src = d.data, finite = Array.from(src).filter(Number.isFinite).sort((a, b) => a - b);
  if (!finite.length) throw new Error('DEPTH_EMPTY');
  const lo = finite[Math.floor(finite.length * 0.01)], hi = finite[Math.floor((finite.length - 1) * 0.99)], span = hi - lo;
  if (!(span > 1e-9)) throw new Error('DEPTH_FLAT');
  let out: Float32Array = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    // Linha 0 da grade é o lado de baixo da peça; na imagem é a última.
    const y0 = ((ny - 1 - j) / ny) * d.height, y1 = ((ny - j) / ny) * d.height, x0 = (i / nx) * d.width, x1 = ((i + 1) / nx) * d.width;
    let s = 0, c = 0;
    for (let y = Math.floor(y0); y < Math.max(Math.floor(y0) + 1, Math.floor(y1)); y++) for (let x = Math.floor(x0); x < Math.max(Math.floor(x0) + 1, Math.floor(x1)); x++) {
      const v = src[Math.min(d.height - 1, y) * d.width + Math.min(d.width - 1, x)];
      if (Number.isFinite(v)) { s += v; c++; }
    }
    out[j * nx + i] = c ? Math.min(1, Math.max(0, (s / c - lo) / span)) : 0;
  }
  if (o.level) out = levelPlane(out, nx, ny);
  for (let it = 0; it < Math.round(o.smooth * 2); it++) {
    // Bilateral 3×3: tira o ruído sem apagar a quina entre planos.
    const p = out; out = new Float32Array(p.length);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const v = p[j * nx + i]; let s = 0, w = 0;
      for (let b = Math.max(0, j - 1); b <= Math.min(ny - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(nx - 1, i + 1); a++) { const q = p[b * nx + a], k = Math.exp(-((q - v) ** 2) / 0.018); s += q * k; w += k; }
      out[j * nx + i] = s / w;
    }
  }
  return out.map((v) => Math.pow(o.invert ? 1 - v : v, o.gamma));
}

/** Subtrai o plano de mínimos quadrados e volta a ocupar a faixa 0–1. */
function levelPlane(h: Float32Array, nx: number, ny: number): Float32Array {
  // Em grade regular as coordenadas centradas são ortogonais: cada inclinação sai de uma soma própria.
  const u = (i: number) => (2 * i) / (nx - 1) - 1, v = (j: number) => (2 * j) / (ny - 1) - 1;
  let su = 0, sv = 0, uu = 0, vv = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const z = h[j * nx + i]; su += z * u(i); sv += z * v(j); uu += u(i) ** 2; vv += v(j) ** 2; }
  const out = h.map((z, k) => z - (su / uu) * u(k % nx) - (sv / vv) * v((k / nx) | 0)), s = Float32Array.from(out).sort(), lo = s[Math.floor(s.length * 0.005)], hi = s[Math.floor((s.length - 1) * 0.995)];
  return hi - lo < 1e-4 ? h : out.map((z) => Math.min(1, Math.max(0, (z - lo) / (hi - lo))));
}

/** Mapa de profundidade → placa sólida fechada: base plana, relevo por cima e, se pedido, moldura. */
export function buildRelief(w: Wasm, d: DepthMap, o: ReliefOptions, minFeature = 0.4): ReliefResult {
  if (![o.widthMm, o.baseMm, o.depthMm].every(Number.isFinite) || o.widthMm < 30 || o.widthMm > 300 || o.baseMm < 0.8 || o.baseMm > 10 || o.depthMm < 0.5 || o.depthMm > 30) throw new Error('RELIEF_SIZE');
  const A = new Arena();
  try {
    const W = o.widthMm, H = Math.min(400, Math.max(20, (W * d.height) / d.width)), cell = Math.max(minFeature, Math.max(W, H) / 360), nx = Math.max(8, Math.round(W / cell) + 1), ny = Math.max(8, Math.round(H / cell) + 1);
    const h = depthToHeights(d, nx, ny, o), g: Grid = { nx, ny, hw: W / 2, hh: H / 2, z: h.map((v) => o.baseMm + 0.2 + v * o.depthMm) };
    let relief = A.keep(A.keep(heightfield(w, g, 0)).simplify(0.01));
    const outline = A.keep(w.CrossSection.square([W, H], true));
    let base = A.keep(outline.extrude(o.baseMm));
    if (o.border) {
      const t = Math.max(2, W * 0.025), ring = A.keep(outline.subtract(A.keep(w.CrossSection.square([W - 2 * t, H - 2 * t], true))));
      base = A.keep(base.add(A.keep(ring.extrude(o.baseMm + o.depthMm + 0.8))));
      relief = A.keep(relief.subtract(base));
    } else relief = A.keep(relief.subtract(base));
    const b = { hw: W / 2, hh: H / 2 }, whole = finalize(w, base.add(relief), true, b), gate = qualityGate(whole.report, whole.status, { size: [W, H], components: 1 });
    const layers = [layerResult('frame', finalize(w, base.translate(0, 0, 0), false, b), o.colorBase, 'reliefBase'), layerResult('monument', finalize(w, relief.translate(0, 0, 0), false, b), o.colorRelief, 'relief')];
    return { layers, solid: whole.mesh, stats: statsOf(whole.report), gate, layersGate: { ok: layers.every((l) => l.gate.ok), checks: layers.flatMap((l) => l.gate.checks) } };
  } finally { A.dispose(); }
}

/** Fachada sintética (pórtico, colunas, frontão, arcos e cúpula) para testes e para o CLI, sem depender do modelo de IA. */
export function syntheticDepth(width = 320, height = 220): DepthMap {
  const data = new Float32Array(width * height);
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
    const x = (i + 0.5) / width - 0.5, y = 1 - (j + 0.5) / height;
    let v = 0.05;
    if (Math.abs(x) < 0.42 && y < 0.55) { v = 0.45; const bx = ((x + 0.42) % 0.12) - 0.06, by = (y % 0.27) - 0.05; if (Math.abs(bx) < 0.025 && by > 0 && (by < 0.11 || Math.hypot(bx, by - 0.11) < 0.025)) v = 0.32; }
    if (Math.hypot(x, (y - 0.6) * 0.8) < 0.16 && y >= 0.55) v = 0.25 + 0.3 * Math.sqrt(Math.max(0, 1 - (Math.hypot(x, (y - 0.6) * 0.8) / 0.16) ** 2));
    if (Math.abs(x) < 0.2 && y < 0.5) { v = 0.6; for (let k = 0; k < 6; k++) { const c = Math.abs(x - (-0.18 + 0.072 * k)); if (c < 0.014) v = 0.75 + 0.2 * Math.sqrt(1 - (c / 0.014) ** 2); } }
    if (y >= 0.5 && y < 0.68 && Math.abs(x) < 0.22 * (1 - (y - 0.5) / 0.18)) v = 0.95;
    if (y < 0.1 && Math.abs(x) < 0.24) v = 0.85 + 0.15 * (Math.floor(((0.1 - y) / 0.1) * 4) / 4);
    data[j * width + i] = v;
  }
  return { width, height, data };
}
