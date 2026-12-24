import type { CrossSection, Manifold } from 'manifold-3d';
import { soloDesign } from './config';
import { buildMonument, wavePaving } from './monument/build';
import type { Floor } from './monument/design';
import type { BuiltMonument } from './monument/kit';
import { buildDesign, isBridge, podiumOf } from './monument/place';
import { layerResult, statsOf, type LayerResult, type ModelResult } from './pipeline';
import { qualityGate, type QualityGate } from './quality';
import { Arena, finalize, settled, type Wasm } from './solids';
import { textSection } from './text';
import { LAYER_COLORS, PROFILES, type LayerId, type ModelConfig, type Notice, type Progress, type Pt } from './types';

/** Acabamento do piso: camada, cor e, no calçamento em ondas, a segunda cor. */
const FLOOR: Record<Floor, [LayerId, string | undefined, string]> = { stone: ['paving', 'pavingLight', '#d8d3c8'], water: ['water', undefined, '#2f6f94'], lawn: ['green', undefined, '#6c9f58'], sand: ['terrain', undefined, '#d9c08c'], waves: ['paving', 'pavingLight', '#e6e3da'] };

/** Só o monumento: ampliado até ocupar a peça, sobre um plinto em degraus com friso, piso próprio e placa. */
export function buildSolo(w: Wasm, cfg: ModelConfig, notices: Notice[], progress: Progress): ModelResult {
  const t0 = Date.now(), A = new Arena();
  try {
    progress('buildings', 0.2);
    const { minFeature, minRelief } = PROFILES[cfg.profile], place = cfg.monument ? null : soloDesign(cfg), g = place?.design ?? null, spec = cfg.monument?.spec ?? null;
    if (!g && !spec) throw new Error('CONFIG: solo');
    const name = spec?.name ?? place!.name, bridge = !!g && isBridge(g), label = cfg.plaque ? cfg.plaqueText.trim() : '';
    const rim = Math.max(3.2, 5 * minFeature), front = label ? Math.max(9, rim + 5) : rim, step = Math.max(1.6, 2.5 * minFeature), H1 = Math.max(3, cfg.baseMm), H2 = H1 + 1.6, zf = H2 + 1.2, gap = 2.5;
    const maxX = cfg.widthMm - 2 * (rim + step + gap), maxY = cfg.depthMm - rim - front - 2 * (step + gap), maxZ = Math.min(210, 1.25 * Math.max(cfg.widthMm, cfg.depthMm)) - zf;
    // No referencial local a frente é +x; na base ela olha para o observador (−y). Pontes ficam ao comprido.
    const along = g?.l ?? spec!.depthM + (spec!.portico?.depthM ?? 0) + 2 * spec!.podium.marginM, across = g?.b ?? spec!.widthM + 2 * spec!.podium.marginM, tall = g?.h ?? spec!.wallHeightM + Math.max(spec!.roof.heightM, spec!.dome ? spec!.dome.drumHeightM + spec!.dome.heightM + spec!.dome.lanternHeightM : 0, ...spec!.volumes.map((v) => v.heightM + v.roofHeightM - spec!.wallHeightM)), [wx, wy] = bridge ? [along, across] : [across, along];
    const make = (S: number): BuiltMonument => { const pod = g ? podiumOf(g) : spec!.podium.heightM, podiumMm = bridge ? 0 : Math.max(pod * S, 2.2 * minRelief), o = { sx: S, sz: S, minFeature, minRelief, podiumMm, belowMm: podiumMm + 1.1 }; return g ? buildDesign(w, g, o, { pediment: cfg.pediment, solo: true }) : buildMonument(w, spec!, o) as BuiltMonument; };
    let S = Math.min(maxX / wx, maxY / wy, maxZ / tall), m = make(S);
    // As larguras mínimas alargam peças pequenas: mede a planta pronta e corrige a escala.
    for (let i = 0; i < 4; i++) {
      const q = m.box, [ex, ey] = bridge ? [q.x1 - q.x0, q.y1 - q.y0] : [q.y1 - q.y0, q.x1 - q.x0], top = Math.max(...m.parts.map((p) => p.solid.boundingBox().max[2])), k = Math.min(maxX / ex, maxY / ey, maxZ / top);
      if (k >= 0.999 && (k < 1.06 || i > 1)) break;
      m.parts.forEach((p) => p.solid.delete()); S *= Math.min(k, 1.6) * (i ? 0.985 : 0.997); m = make(S);
    }
    m.parts.forEach((p) => A.keep(p.solid));
    const q = m.box, [ex, ey] = bridge ? [q.x1 - q.x0, q.y1 - q.y0] : [q.y1 - q.y0, q.x1 - q.x0], pod = bridge ? 0 : Math.max((g ? podiumOf(g) : spec!.podium.heightM) * S, 2.2 * minRelief);
    // A base acompanha a planta: esguia para torres e estátuas, comprida para pontes.
    const pad = 2 * Math.max(gap, Math.min(ex, ey) * 0.14), text = label ? textSection(w, label, Math.min(6, front * 0.52), cfg.widthMm * 0.8) : null; if (text) A.keep(text.cs);
    const Bx = Math.min(cfg.widthMm, Math.max(46, ex + pad + 2 * (rim + step), (text?.width ?? 0) + 2 * (rim + step) + 6)), By = Math.min(cfg.depthMm, Math.max(44, ey + pad + rim + front + 2 * step, bridge ? Bx * 0.3 : 0));
    const R = (hx: number, y0: number, y1: number): Pt[] => [[-hx, y0], [hx, y0], [hx, y1], [-hx, y1]], sq = (p: Pt[]) => A.keep(w.CrossSection.nonZero([p])), pr = (cs: CrossSection, a: number, b: number) => A.keep(A.keep(cs.extrude(b - a)).translate(0, 0, a));
    const hx = Bx / 2, y0 = -By / 2, y1 = By / 2, inner = R(hx - step - rim, y0 + step + front, y1 - step - rim), cy = (inner[0][1] + inner[2][1]) / 2;
    // Plinto: rodapé, friso rebaixado, mesa e borda que emoldura o piso.
    const groove = Math.max(minRelief, 0.6), foot = pr(sq(R(hx, y0, y1)), 0, H1 * 0.55), waist = pr(sq(R(hx - step * 0.7, y0 + step * 0.7, y1 - step * 0.7)), H1 * 0.55 - 0.05, H1), table = pr(sq(R(hx - step * 0.25, y0 + step * 0.25, y1 - step * 0.25)), H1 - 0.05, H1 + groove), body = pr(sq(R(hx - step, y0 + step, y1 - step)), H1, zf + 0.1), rimTop = Math.max(0.8, 2 * minRelief);
    const ring = pr(A.keep(sq(R(hx - step, y0 + step, y1 - step)).subtract(sq(inner))), zf, zf + rimTop), plinth = A.keep(w.Manifold.union([foot, waist, table, body, ring]));
    const [id, part, color] = FLOOR[g?.floor ?? 'stone'], pal = (g?.palette ?? spec!.palette) as Record<string, string>, floor = pr(sq(inner), zf - 0.6, zf + 0.35), waves = g?.floor === 'waves' ? A.keep(wavePaving(w, sq(inner), Math.max(S, 0.35), minFeature)) : null, dark = waves && !waves.isEmpty() ? pr(waves, zf, zf + 0.35 + Math.max(0.15, minRelief * 0.5)) : null;
    const letters: Manifold[] = [];
    if (text && !text.cs.isEmpty()) { letters.push(A.keep(A.keep(text.cs.extrude(1.1)).translate(0, y0 + step + front / 2, zf + rimTop - 0.2))); if (text.missing) notices.push({ code: 'missingGlyphs', params: { chars: text.missing } }); if (text.cap < 2.2 && minFeature > 0.1) notices.push({ code: 'smallText', params: { mm: text.cap.toFixed(1) } }); }
    const dz = zf + 0.35 + pod - 0.02, ox = -(q.x0 + q.x1) / 2, oy = -(q.y0 + q.y1) / 2, lim = A.keep(A.keep(w.Manifold.cube([2 * hx - 2 * (step + rim) - 0.04, inner[2][1] - inner[0][1] - 0.04, 1000], true)).translate(0, cy, 500 + 1));
    const parts = m.parts.map((p) => { const c = A.keep(p.solid.translate(ox, oy, 0)), r = bridge ? c : A.keep(c.rotate([0, 0, -90])), t = A.keep(r.translate(0, cy, dz)); return { key: p.key as string, solid: A.keep(t.intersect(lim)) }; }).filter((p) => !p.solid.isEmpty());

    progress('union', 0.6);
    const bounds = { hw: Bx / 2, hh: By / 2 }, monu = A.keep(w.Manifold.union(parts.map((p) => p.solid))), all = w.Manifold.union([plinth, floor, ...(dark ? [dark] : []), ...letters, monu]);
    if (all.status() !== 'NoError') throw new Error(`MANIFOLD_${all.status()}`);
    const solid = finalize(w, all, true, bounds); all.delete();
    const gate = qualityGate(solid.report, solid.status, { size: [Bx, By], bed: cfg.bedMm, components: 1 });
    progress('layers', 0.75);
    const layers: LayerResult[] = []; let taken: Manifold | null = null;
    const piece = (lid: LayerId, src: Manifold | undefined | null, key?: string, c = LAYER_COLORS[lid]) => {
      if (!src) return; const p: Manifold = taken ? A.keep(src.subtract(taken)) : src; if (p.isEmpty() || p.volume() < 0.02) return;
      const s = finalize(w, A.keep(p.simplify(0.001)).translate(0, 0, 0), false, bounds); if (!s.report.triangles) return;
      const l = layerResult(lid, s, c, key); if (lid === 'monument') l.owner = new Int32Array(s.mesh.indices.length / 3); layers.push(l); taken = settled(A, taken ? A.keep(taken.add(p)) : p);
    };
    piece('text', letters[0]); for (const p of parts) piece('monument', p.solid, p.key, pal[p.key]); piece('paving', dark, 'pavingDark', '#33383d'); piece(id, floor, part, color); piece('frame', plinth);
    const layersGate: QualityGate = { ok: layers.every((l) => l.gate.ok), checks: layers.flatMap((l) => l.gate.checks.map((c) => ({ ...c, id: `${l.key}:${c.id}` }))) }, b = monu.boundingBox();
    notices.push({ code: spec ? 'monumentAi' : g!.dedicated ? 'monumentDedicated' : g!.curated ? 'designCurated' : 'designTypology', params: { name } });
    progress('done', 1);
    return {
      config: cfg, solid: solid.mesh, layers: layers.reverse(), gate, layersGate, source: { used: 'none', detail: '—', waterFrom: '—', attempts: [] }, notices,
      structures: [{ name, kind: 'monument', min: [b.min[0], b.min[1], b.min[2]], max: [b.max[0], b.max[1], b.max[2]], front: -Math.PI / 2 }],
      stats: { ...statsOf(solid.report), scale: S, ratio: Math.round(1000 / S), reliefM: [0, 0], reliefMm: 0, demZoom: 0, buildings: 0, buildingsTotal: 0, discarded: 0, heightOrigins: { height: 0, levels: 0, estimate: 0 }, heightsMm: [0, b.max[2] - zf], coloredBuildings: 0, monument: name, roads: 0, waterCm2: 0, repairs: solid.repairs, ms: Date.now() - t0 },
    };
  } finally { A.dispose(); }
}
