import type { CrossSection, Manifold } from 'manifold-3d';
import { bboxAround, clipToRect, interiorPoint, pointInPoly, polyArea, projector, ringBounds } from './geo';
import { buildingHeight, structureHeight, type HeightOrigin } from './heights';
import { cristoSolid, enrichBuilding, LANDMARKS, towerSolid } from './landmarks';
import { qualityGate, type Mesh, type MeshReport, type QualityGate } from './quality';
import { orientedBox, roofSolid, taper } from './roofs';
import { Arena, finalize, gridX, gridY, gridZ, heightfield, section, strokes, tidy, toPolys, type Grid, type Solid, type Wasm } from './solids';
import { loadFeatures, type SourceReport } from './sources';
import { validateConfig } from './config';
import { loadDem } from './terrarium';
import { textSection } from './text';
import { PROFILES, type Building, type LayerId, type MapFeatures, type ModelConfig, type Notice, type Platform, type Poly, type Progress, type Pt, type Tags } from './types';

export interface MeshStats { vertices: number; triangles: number; volumeCm3: number; sizeMm: number[]; watertight: boolean; components: number; boundaryEdges: number; nonManifoldEdges: number; misorientedEdges: number }
export interface LayerResult { id: LayerId; mesh: Mesh; stats: MeshStats; gate: QualityGate }
export interface ModelStats extends MeshStats {
  scale: number; ratio: number; reliefM: [number, number]; reliefMm: number; demZoom: number;
  buildings: number; buildingsTotal: number; discarded: number; heightOrigins: Record<HeightOrigin, number>; heightsMm: [number, number];
  roads: number; waterCm2: number; repairs: number; ms: number;
}
export interface ModelResult { config: ModelConfig; solid: Mesh; layers: LayerResult[]; stats: ModelStats; gate: QualityGate; layersGate: QualityGate; source: SourceReport; notices: Notice[] }

const statsOf = (r: MeshReport): MeshStats => ({
  vertices: r.vertices, triangles: r.triangles, volumeCm3: r.volumeMm3 / 1000, sizeMm: r.size, watertight: r.watertight, components: r.components.length,
  boundaryEdges: r.boundaryEdges, nonManifoldEdges: r.nonManifoldEdges, misorientedEdges: r.misorientedEdges,
});

/** Baixa os dados e gera o modelo. */
export async function generateModel(w: Wasm, pf: Platform, cfg: ModelConfig, progress: Progress): Promise<ModelResult> {
  const errs = validateConfig(cfg);
  if (errs.length) throw new Error('CONFIG: ' + errs.join(','));
  const notices: Notice[] = [], proj = projector(cfg.lat, cfg.lon), innerW = cfg.widthMm - (cfg.frame ? 2 * cfg.frameWidthMm : 0), innerD = cfg.depthMm - (cfg.frame ? 2 * cfg.frameWidthMm : 0);
  const hwM = cfg.areaM / 2, hhM = (cfg.areaM * innerD) / innerW / 2;
  progress('start', 0.03);
  const n = Math.round(Math.min(230, Math.max(80, Math.max(innerW, innerD) / 0.7))), cellMm = Math.max(innerW, innerD) / n;
  const demP = cfg.relief ? loadDem(pf, proj, hwM, hhM, (cellMm * cfg.areaM) / innerW, notices) : Promise.resolve(null);
  demP.catch(() => undefined);
  const m = 1.06; // margem: costas e vias que cruzam a borda precisam de contexto além do recorte
  const { features, report } = await loadFeatures(pf, cfg, proj, bboxAround(proj, hwM * m, hhM * m), hwM * m, hhM * m, notices, progress);
  progress('dem', 0.35);
  const dem = await demP;
  return buildModel(w, cfg, features, dem ? { sample: dem.sample, zoom: dem.zoom } : null, report, notices, progress, proj);
}

/** Parte pura do pipeline (sem rede): feições em metros + relevo → sólidos validados. */
export function buildModel(w: Wasm, cfg: ModelConfig, feats: MapFeatures, dem: { sample(x: number, y: number): number; zoom: number } | null, source: SourceReport, notices: Notice[], progress: Progress, proj = projector(cfg.lat, cfg.lon)): ModelResult {
  const t0 = Date.now(), A = new Arena();
  try {
    const fw = cfg.frame ? cfg.frameWidthMm : 0, hw = cfg.widthMm / 2 - fw, hh = cfg.depthMm / 2 - fw;
    const S = (2 * hw) / cfg.areaM; // mm por metro
    const { minFeature, minRelief } = PROFILES[cfg.profile];
    const mm = (polys: Poly[]) => polys.map((p) => p.map((r) => r.map(([x, y]): Pt => [x * S, y * S])));
    const over = 0.5; // sobra além da área útil; o corte final sai exato pela interseção com o relevo
    const clip = (polys: Poly[], o = over) => clipToRect(mm(polys), hw + o, hh + o);
    const rect = A.keep(w.CrossSection.square([2 * (hw + over), 2 * (hh + over)], true));
    const strokeMin = Math.max(minFeature * 1.5, 0.3), d2 = Math.max(minFeature, 0.12);

    // ---------- 2D: água, verde, vias ----------
    progress('clean2d', 0.42);
    const inLimits = (pts: Pt[]) => { const b = ringBounds(pts); return b.x1 * S > -hw - 2 && b.x0 * S < hw + 2 && b.y1 * S > -hh - 2 && b.y0 * S < hh + 2; };
    let water = A.keep(new w.CrossSection([])), sea = water;
    if (cfg.water) {
      sea = A.keep(section(w, clip(feats.sea)));
      const lines = strokes(w, feats.waterLines.filter((l) => inLimits(l.pts) && (l.rank > 1 || l.widthM * S >= strokeMin * 0.4))
        .map((l) => ({ pts: l.pts.map(([x, y]): Pt => [x * S, y * S]), width: Math.max(l.widthM * S, strokeMin) })));
      const lakes = section(w, clip(feats.water));
      const all = A.keep(w.CrossSection.union([sea, lakes, lines])), clean = A.keep(tidy(all, d2, 0.02));
      water = A.keep(clean.intersect(rect));
      lines.delete(); lakes.delete();
    }
    const hasWater = !water.isEmpty();
    const minRank = S >= 0.07 ? 1 : S >= 0.05 ? 2 : S >= 0.022 ? 3 : 4;
    const usedRoads = cfg.roads ? feats.roads.filter((r) => r.rank >= minRank && inLimits(r.pts)) : [];
    let roads = A.keep(new w.CrossSection([]));
    if (usedRoads.length || (cfg.roads && feats.roadAreas.length)) {
      const s = strokes(w, usedRoads.map((r) => ({ pts: r.pts.map(([x, y]): Pt => [x * S, y * S]), width: Math.max(r.widthM * S, r.rank > 1 ? strokeMin : strokeMin * 0.8) })));
      const areas = section(w, clip(feats.roadAreas)), u = A.keep(s.add(areas)), clean = A.keep(tidy(u, d2, 0.02));
      roads = A.keep(clean.intersect(rect));
      s.delete(); areas.delete();
    }
    const groove = cfg.roadStyle === 'groove';
    const waterGrow = A.keep(water.offset(0.06, 'Miter', 2));
    let green = A.keep(new w.CrossSection([]));
    if (cfg.green && feats.green.length) {
      let g = A.keep(A.keep(section(w, clip(feats.green))).subtract(waterGrow));
      if (groove) g = A.keep(g.subtract(A.keep(roads.offset(0.06, 'Miter', 2))));
      green = A.keep(A.keep(tidy(g, d2, 0.03)).intersect(rect));
      if (hasWater) green = A.keep(green.subtract(waterGrow));
    }

    // ---------- Relevo ----------
    progress('terrain', 0.48);
    const long = Math.max(hw, hh) * 2, cell = long / Math.round(Math.min(230, Math.max(80, long / 0.7)));
    const grid: Grid = { nx: Math.max(3, Math.round((2 * hw) / cell) + 1), ny: Math.max(3, Math.round((2 * hh) / cell) + 1), hw, hh, z: new Float32Array(0) };
    const N = grid.nx * grid.ny;
    let hM: Float32Array = new Float32Array(N);
    if (dem) for (let j = 0, k = 0; j < grid.ny; j++) for (let i = 0; i < grid.nx; i++, k++) hM[k] = dem.sample(gridX(grid, i) / S, gridY(grid, j) / S);
    const buildingAreaM2 = feats.buildings.reduce((s, b) => s + b.polys.reduce((q, p) => q + polyArea(p), 0), 0);
    if (dem) {
      const cellM = cell / S, urban = buildingAreaM2 / (4 * (hw / S) * (hh / S)) > 0.1;
      // O DEM global inclui telhados e ruído; em malha urbana suaviza-se ~35 m para não duplicar os prédios no chão.
      const raw = blur(hM, grid.nx, grid.ny, 5 / cellM);
      hM = raw;
      if (urban) {
        // Encostas (morros, falésias) preservam o relevo original; só o chão pouco inclinado é suavizado.
        const soft = blur(raw, grid.nx, grid.ny, 35 / cellM), wide = blur(raw, grid.nx, grid.ny, Math.max(1, 60 / cellM));
        hM = raw.map((v, k) => {
          const i = k % grid.nx, j = (k / grid.nx) | 0, at = (a: number, b: number) => wide[Math.min(grid.ny - 1, Math.max(0, b)) * grid.nx + Math.min(grid.nx - 1, Math.max(0, a))];
          const slope = Math.hypot(at(i + 1, j) - at(i - 1, j), at(i, j + 1) - at(i, j - 1)) / (2 * cellM), t = Math.min(1, Math.max(0, (slope - 0.12) / 0.15));
          return soft[k] * (1 - t) + v * t;
        });
      }
      if (hasWater) flattenWater(hM, grid, toPolys(water), toPolys(sea));
    }
    const sorted = Float32Array.from(hM).sort(), h0 = sorted[0], h1 = sorted[N - 1];
    const kz = S * cfg.exaggeration;
    grid.z = hM.map((h) => cfg.baseMm + (h - h0) * kz);
    const reliefMm = (h1 - h0) * kz;
    if (cfg.relief && dem && reliefMm < 0.4) notices.push({ code: 'flatRelief', params: { m: +(h1 - h0).toFixed(1) } });

    const wDepth = Math.min(0.8, cfg.baseMm * 0.3), rRise = Math.max(0.5, minRelief), gRise = Math.max(0.25, minRelief * 0.6);
    const roadOff = groove ? -Math.min(0.6, cfg.baseMm * 0.25) : rRise;
    const low = Math.max(hasWater ? wDepth : 0, groove && !roads.isEmpty() ? -roadOff : 0);
    const deep = low + Math.min(0.8, (cfg.baseMm - low) * 0.45); // espessura da peça de cor
    const top = cfg.baseMm + reliefMm + 20;
    // 0,01 mm é invisível na impressão e corta a maior parte dos triângulos das áreas planas.
    const hf = (o: number) => { const f = A.keep(heightfield(w, grid, o)); return A.keep(f.simplify(0.01)); };
    const core = hf(-low);
    const drape = (cs: CrossSection, off: number) => { const p = A.keep(cs.extrude(top)), q = A.keep(p.translate(0, 0, 0.4)); return A.keep(q.intersect(hf(off))); };
    let ground = core;
    if (low > 0) {
      let land = A.keep(rect.subtract(water));
      if (groove) land = A.keep(land.subtract(roads));
      ground = A.keep(core.add(drape(land, 0)));
    }
    const roadSolid = roads.isEmpty() ? null : drape(roads, roadOff);
    const greenSolid = green.isEmpty() ? null : drape(green, gRise);

    // ---------- Prédios e monumentos ----------
    progress('buildings', 0.56);
    const bs: Manifold[] = [], origins: Record<HeightOrigin, number> = { height: 0, levels: 0, estimate: 0 };
    let used = 0, discarded = 0, hMin = Infinity, hMax = 0, total = 0;
    const footing = low + 0.6, zFloor = 0.3;
    const groundUnder = (polys: Poly[]) => {
      const zs: number[] = [], add = (x: number, y: number) => zs.push(gridZ(grid, Math.max(-hw, Math.min(hw, x)), Math.max(-hh, Math.min(hh, y))));
      for (const p of polys) {
        for (const r of p) for (let i = 0; i < r.length; i++) {
          const a = r[i], b = r[(i + 1) % r.length], k = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (cell * 0.5)));
          for (let q = 0; q < k; q++) add(a[0] + ((b[0] - a[0]) * q) / k, a[1] + ((b[1] - a[1]) * q) / k);
        }
        const b = ringBounds(p[0]);
        for (let j = Math.max(0, Math.ceil(((b.y0 + hh) / (2 * hh)) * (grid.ny - 1))); j < grid.ny && gridY(grid, j) <= b.y1; j++)
          for (let i = Math.max(0, Math.ceil(((b.x0 + hw) / (2 * hw)) * (grid.nx - 1))); i < grid.nx && gridX(grid, i) <= b.x1; i++)
            if (pointInPoly(gridX(grid, i), gridY(grid, j), p)) zs.push(grid.z[j * grid.nx + i]);
      }
      zs.sort((a, b) => a - b);
      return { min: zs[0], med: zs[zs.length >> 1], max: zs[zs.length - 1] };
    };
    const clipB = A.keep(w.CrossSection.square([2 * (hw - 0.01), 2 * (hh - 0.01)], true));
    /** Planta imprimível: engrossa o que é fino e relevante, descarta migalhas, sobrepõe vizinhos em 0,02 mm. */
    const footprint = (polys: Poly[], tall: boolean): CrossSection | null => {
      const raw = section(w, polys), area = raw.area();
      let cs: CrossSection | null = null;
      const er = raw.offset(-minFeature / 2, 'Miter', 2), thin = er.area() <= 0;
      er.delete();
      if (area < 1e-6 || (thin && !tall && area < minFeature * minFeature * 1.5)) { raw.delete(); return null; }
      cs = raw.offset(thin ? Math.max(0.02, minFeature / 2 - Math.min(area / Math.max(1e-6, perimeter(polys) / 2), minFeature) / 2) : 0.02, 'Miter', 2);
      raw.delete();
      const s = cs.simplify(0.012), c = s.intersect(clipB);
      cs.delete(); s.delete();
      if (c.isEmpty() || c.area() < 0.01) { c.delete(); return null; }
      return c;
    };
    const addSolid = (polys: Poly[], z0: number, z1: number, roofMm: number, tags: Tags, tall: boolean): boolean => {
      const cs = footprint(polys, tall);
      if (!cs) return false;
      const shape = tags['roof:shape'] ?? 'flat';
      let roof: Manifold | null = null;
      if (shape !== 'flat' && roofMm > 0.15 && z1 - roofMm >= z0) {
        const list = cs.decompose(), roofs: Manifold[] = [];
        for (const part of list) {
          const poly = toPolys(part)[0], r = poly && roofSolid(w, part, poly, shape, roofMm, tags);
          if (r) roofs.push(r);
          part.delete();
        }
        if (roofs.length) { const u = w.Manifold.union(roofs); roof = u.translate(0, 0, z1 - roofMm); u.delete(); roofs.forEach((r) => r.delete()); }
      }
      const wallTop = roof ? z1 - roofMm : z1;
      const wall = cs.extrude(Math.max(0.05, wallTop - z0 + (roof ? 0.002 : 0)));
      bs.push(A.keep(wall.translate(0, 0, z0)));
      if (roof) bs.push(A.keep(roof));
      wall.delete(); cs.delete();
      return true;
    };

    if (cfg.buildings) {
      const V = S * cfg.buildingScale;
      const list = clipBuildings(feats.buildings, hw / S, hh / S);
      total = list.length;
      const seen = new Set<string>();
      for (const lm of LANDMARKS) {
        const at = proj.fwd(lm.lon, lm.lat);
        if (Math.abs(at[0]) * S > hw || Math.abs(at[1]) * S > hh) continue;
        if (list.some((b) => enrichBuilding(b, at, lm.id))) { seen.add(lm.id); notices.push({ code: 'landmark', params: { name: lm.name } }); }
        if (lm.id === 'cristo') {
          const s = Math.max(V, 8 / 38);
          // O DEM de 30 m desloca o cume em até ~130 m; a estátua fica no ponto mais alto ao redor.
          let p: Pt = [at[0] * S, at[1] * S], best = gridZ(grid, p[0], p[1]);
          for (let dx = -200; dx <= 200; dx += 10) for (let dy = -200; dy <= 200; dy += 10) {
            const q: Pt = [(at[0] + dx) * S, (at[1] + dy) * S], z = Math.hypot(dx, dy) <= 200 ? gridZ(grid, q[0], q[1]) : -1;
            if (z > best + 0.02) { best = z; p = q; }
          }
          const g = groundUnder([[[[p[0] - 1, p[1] - 1], [p[0] + 1, p[1] - 1], [p[0] + 1, p[1] + 1], [p[0] - 1, p[1] + 1]]]]);
          if (Math.abs(p[0]) + 14 * s < hw && Math.abs(p[1]) + 14 * s < hh) {
            const c = cristoSolid(w, s), foot = w.Manifold.cube([10 * s, 10 * s, g.max - g.min + footing + 0.05], true);
            bs.push(A.keep(c.translate(p[0], p[1], g.max)), A.keep(foot.translate(p[0], p[1], (g.max + 0.05 + g.min - footing) / 2)));
            c.delete(); foot.delete(); seen.add('cristo-solid');
            notices.push({ code: s > V * 1.01 ? 'landmarkSymbolic' : 'landmark', params: { name: lm.name } });
          }
        }
      }
      // Fator local: se boa parte da vizinhança tem altura mapeada, as estimativas acompanham a mediana real.
      const ratios: number[] = [];
      for (const b of list) { const a = area(b.polys), k = buildingHeight(b.tags, a, b.id); if (k.origin !== 'estimate' && a > 25) ratios.push(k.top / buildingHeight({ building: 'yes' }, a, b.id).top); }
      ratios.sort((a, b) => a - b);
      const local = ratios.length >= 12 && ratios.length > list.length * 0.08 ? Math.min(2.5, Math.max(0.6, ratios[ratios.length >> 1])) : 1;

      const supports = list.some((b) => b.tags.min_height || b.tags['building:min_level'])
        ? list.map((b) => ({ b, h: buildingHeight(b.tags, area(b.polys), b.id), box: ringBounds(b.polys[0][0]) })) : [];
      for (const b of list) {
        const outline = mm(b.polys), a = area(b.polys), width = 2 * orientedBox(b.polys[0][0]).hs;
        const g = groundUnder(outline), z0 = Math.max(zFloor, g.min - footing), H = buildingHeight(b.tags, a, b.id, width, local);
        const zTop = (h: number) => Math.max(g.med + h * V, g.max + Math.max(0.3, minRelief * 0.75));
        // Mais baixo que uma fração de camada de impressão: não existiria na peça.
        if (!b.parts.length && H.top * V < minRelief * 0.3) { discarded++; continue; }
        let ok = false;
        const tower = b.tags['building:shape'] === 'pyramidal' && b.polys[0].length === 1;
        if (tower) {
          const t = towerSolid(w, b, S, H.top * V), foot = footprint(outline, true);
          const box = w.Manifold.cube([2 * hw - 0.02, 2 * hh - 0.02, 1000], true), cut = t.intersect(box);
          bs.push(A.keep(cut.translate(0, 0, g.med)));
          if (foot) { const f = foot.extrude(g.max - z0 + 0.3); bs.push(A.keep(f.translate(0, 0, z0))); f.delete(); foot.delete(); }
          t.delete(); box.delete(); cut.delete(); ok = true;
        }
        const partArea = b.parts.reduce((s, p) => s + area(p.polys), 0);
        const parts = b.parts.map((p) => { const pa = area(p.polys); return { p, h: buildingHeight(p.tags, pa, p.id, 2 * orientedBox(p.polys[0][0]).hs, local) }; });
        for (const { p, h } of parts) {
          let base = z0;
          if (h.min > 0) {
            // Só fica suspensa se outra parte (ou o contorno mantido) a sustenta; senão desce até o chão — nada flutua.
            const pt = interiorPoint(p.polys[0]);
            const carried = parts.some((o) => o.p !== p && o.h.min < h.min && o.h.top >= h.min - 0.3 && o.p.polys.some((q) => pointInPoly(pt[0], pt[1], q)));
            if (carried) base = Math.max(z0, zTop(h.min) - 0.05);
            else if (tower) continue; // plataformas largas da torre já estão no perfil
          }
          if (addSolid(mm(p.polys), base, zTop(h.top), h.roof * V, p.tags, h.top > 12)) { ok = true; hMax = Math.max(hMax, h.top * V); hMin = Math.min(hMin, h.top * V); origins[h.origin]++; }
        }
        // building:part substitui o contorno; o que as partes não cobrem só permanece se for relevante, e baixo.
        if (!tower && (!parts.length || partArea < a * 0.6)) {
          let h = H;
          if (parts.length) { const lowest = Math.min(...parts.map((q) => q.h.top)); h = { ...H, top: Math.min(H.top, Math.max(3, lowest)), roof: 0 }; }
          const base = H.min > 0 && supports.some((o) => o.b !== b && buildingUnder(o, b, H.min)) ? Math.max(z0, zTop(H.min) - 0.05) : z0;
          if (addSolid(outline, base, zTop(h.top), h.roof * V, b.tags, h.top > 12)) { ok = true; hMax = Math.max(hMax, h.top * V); hMin = Math.min(hMin, h.top * V); origins[H.origin]++; }
        } else if (tower) { origins[H.origin]++; hMax = Math.max(hMax, H.top * V); }
        if (ok) used++; else discarded++;
      }
      for (const s of feats.structures) {
        const c: Pt = [s.at[0] * S, s.at[1] * S], h = structureHeight(s.tags), type = s.tags.man_made ?? '';
        if (seen.has('cristo-solid') && /cristo|christ/i.test(s.tags.name ?? '')) continue;
        const r = Math.max(minFeature * 0.75, Math.min(h * 0.12, type === 'storage_tank' ? 8 : 4) * S);
        if (Math.abs(c[0]) > hw - r || Math.abs(c[1]) > hh - r || h * V < 0.3) continue;
        const cir = w.CrossSection.circle(r, 16), t = taper(w, cir, [0, 0], h * V, (k) => (type === 'storage_tank' || type === 'silo' ? 1 : 1 - 0.45 * k), 2);
        const g = groundUnder([[[[c[0] - r, c[1] - r], [c[0] + r, c[1] - r], [c[0] + r, c[1] + r], [c[0] - r, c[1] + r]]]]), foot = cir.extrude(g.max - g.min + footing + 0.05);
        bs.push(A.keep(t.translate(c[0], c[1], g.max)), A.keep(foot.translate(c[0], c[1], Math.max(zFloor, g.min - footing))));
        cir.delete(); t.delete(); foot.delete();
      }
      // Muros e terraços: essenciais em sítios arqueológicos; em cidade, só muralhas altas.
      const walls = feats.walls.filter((l) => inLimits(l.pts) && l.heightM * V >= 0.28 && (l.heightM >= 5 || S >= 0.1 && buildingAreaM2 < 0.1 * cfg.areaM ** 2));
      const byH = new Map<number, typeof walls>();
      for (const l of walls) { const k = Math.max(0.4, Math.round(l.heightM * V * 10) / 10); byH.set(k, [...(byH.get(k) ?? []), l]); }
      for (const [k, ls] of byH) {
        const s = strokes(w, ls.map((l) => ({ pts: l.pts.map(([x, y]): Pt => [x * S, y * S]), width: Math.max(l.widthM * S, minFeature * 1.1) })));
        const c = A.keep(A.keep(tidy(s, d2 * 0.8, 0.02)).intersect(clipB));
        s.delete();
        if (!c.isEmpty()) bs.push(drape(c, k));
      }
    }
    const city = bs.length ? A.keep(w.Manifold.union(bs)) : null;
    for (const m of [ground, roadSolid, greenSolid, city]) m?.status(); // avalia uma vez; sem isso o CSG adiado é refeito em cada uso

    // ---------- Moldura e placa ----------
    let frame: Manifold | null = null, letters: Manifold | null = null;
    if (cfg.frame) {
      const H = cfg.baseMm + 3, out = A.keep(w.CrossSection.square([cfg.widthMm, cfg.depthMm], true)), inn = A.keep(w.CrossSection.square([2 * (hw - 0.02), 2 * (hh - 0.02)], true));
      frame = A.keep(A.keep(out.subtract(inn)).extrude(H));
      const label = cfg.plaque ? cfg.plaqueText.trim() : '';
      if (label) {
        const t = textSection(w, label, Math.min(5, fw * 0.5), 2 * hw - 10);
        A.keep(t.cs);
        if (t.missing) notices.push({ code: 'missingGlyphs', params: { chars: t.missing } });
        if (!t.cs.isEmpty()) {
          const y = -cfg.depthMm / 2 + fw / 2, plate = A.keep(w.CrossSection.square([t.width + 6, fw * 0.8], true));
          frame = A.keep(frame.add(A.keep(A.keep(plate.extrude(1)).translate(0, y, H - 0.4))));
          letters = A.keep(A.keep(t.cs.extrude(1.2)).translate(0, y, H + 0.2));
          if (t.cap < 2.2 && minFeature > 0.1) notices.push({ code: 'smallText', params: { mm: t.cap.toFixed(1) } });
        }
      }
    }

    // ---------- Sólido único ----------
    progress('union', 0.68);
    const present = [ground, roadSolid, greenSolid, city, frame, letters].filter((x): x is Manifold => !!x);
    const all = w.Manifold.union(present);
    if (all.status() !== 'NoError') throw new Error(`MANIFOLD_${all.status()}`);
    const bounds = { hw: cfg.widthMm / 2, hh: cfg.depthMm / 2 };
    const solid = finalize(w, all, true, bounds);
    all.delete();
    const gate = qualityGate(solid.report, solid.status, { size: [cfg.widthMm, cfg.depthMm], bed: cfg.bedMm, components: 1 });

    // ---------- Peças por cor (sem sobreposição entre si) ----------
    progress('layers', 0.82);
    const layers: LayerResult[] = [];
    let taken: Manifold | null = null;
    // Borda mais larga que a peça: com laterais coincidentes sobrariam lascas de cor na parede do terreno.
    const under = A.keep(A.keep(heightfield(w, grid, -deep, 0.3)).simplify(0.01));
    const piece = (id: LayerId, src: Manifold | null, thin: boolean) => {
      if (!src) return;
      let p = thin ? A.keep(src.subtract(under)) : src;
      if (taken) p = A.keep(p.subtract(taken));
      if (p.isEmpty() || p.volume() < 0.02) return;
      const s = finalize(w, A.keep(p.simplify(0.001)).translate(0, 0, 0), false, bounds);
      if (!s.report.triangles) return;
      layers.push(layerResult(id, s));
      taken = taken ? A.keep(taken.add(p)) : p;
    };
    piece('text', letters, false);
    piece('frame', frame, false);
    piece('buildings', city, false);
    piece('roads', roadSolid, true);
    if (hasWater) piece('water', drape(water, -wDepth), true);
    piece('green', greenSolid, true);
    piece('terrain', ground, false);
    const layersGate: QualityGate = { ok: layers.every((l) => l.gate.ok), checks: layers.flatMap((l) => l.gate.checks.map((c) => ({ ...c, id: `${l.id}:${c.id}` }))) };

    progress('done', 1);
    return {
      config: cfg, solid: solid.mesh, layers: layers.reverse(), gate, layersGate, source, notices,
      stats: {
        ...statsOf(solid.report), scale: S, ratio: Math.round(1000 / S), reliefM: [h0, h1], reliefMm, demZoom: dem?.zoom ?? 0,
        buildings: used, buildingsTotal: total, discarded, heightOrigins: origins, heightsMm: [Number.isFinite(hMin) ? hMin : 0, hMax],
        roads: usedRoads.length, waterCm2: water.area() / 100, repairs: solid.repairs, ms: Date.now() - t0,
      },
    };
  } finally { A.dispose(); }
}

function layerResult(id: LayerId, s: Solid): LayerResult {
  return { id, mesh: s.mesh, stats: statsOf(s.report), gate: qualityGate(s.report, s.status, {}) };
}
const area = (p: Poly[]) => p.reduce((s, q) => s + polyArea(q), 0);
const perimeter = (polys: Poly[]) => polys.reduce((s, p) => s + p[0].reduce((q, a, i) => { const b = p[0][(i + 1) % p[0].length]; return q + Math.hypot(b[0] - a[0], b[1] - a[1]); }, 0), 0);
function buildingUnder(o: { b: Building; h: { min: number; top: number }; box: ReturnType<typeof ringBounds> }, b: Building, min: number): boolean {
  if (o.h.min >= min || o.h.top < min - 0.3) return false;
  const q = ringBounds(b.polys[0][0]);
  if (q.x0 > o.box.x1 || q.x1 < o.box.x0 || q.y0 > o.box.y1 || q.y1 < o.box.y0) return false;
  const pt = interiorPoint(b.polys[0]);
  return o.b.polys.some((p) => pointInPoly(pt[0], pt[1], p));
}

/** Recorta contornos e partes pela área útil (m), descartando o que ficou de fora. */
export function clipBuildings(list: Building[], hw: number, hh: number): Building[] {
  const out: Building[] = [];
  for (const b of list) {
    const polys = clipToRect(b.polys, hw, hh);
    if (!polys.length) continue;
    out.push({ ...b, polys, parts: b.parts.map((p) => ({ ...p, polys: clipToRect(p.polys, hw, hh) })).filter((p) => p.polys.length) });
  }
  return out;
}

/** Suavização gaussiana separável (sigma em células). */
export function blur(src: Float32Array, nx: number, ny: number, sigma: number): Float32Array {
  if (sigma < 0.3) return src;
  const r = Math.min(40, Math.ceil(sigma * 2.5)), k = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
  const pass = (a: Float32Array, step: number, len: number, lines: number, jump: number) => {
    const o = new Float32Array(a.length);
    for (let l = 0; l < lines; l++) for (let i = 0; i < len; i++) {
      let s = 0, q = 0;
      for (let d = -r; d <= r; d++) { const j = i + d; if (j < 0 || j >= len) continue; s += a[l * jump + j * step] * k[d + r]; q += k[d + r]; }
      o[l * jump + i * step] = s / q;
    }
    return o;
  };
  return pass(pass(src, 1, nx, ny, nx), nx, ny, nx, 1);
}

/** Mar = cota 0; lagos e canais planos por corpo d'água; rios íngremes mantêm a declividade. */
export function flattenWater(h: Float32Array, g: Grid, water: Poly[], sea: Poly[]): void {
  const nodes = (p: Poly) => {
    const b = ringBounds(p[0]), ids: number[] = [];
    for (let j = 0; j < g.ny; j++) { const y = gridY(g, j); if (y < b.y0 || y > b.y1) continue; for (let i = 0; i < g.nx; i++) { const x = gridX(g, i); if (x >= b.x0 && x <= b.x1 && pointInPoly(x, y, p)) ids.push(j * g.nx + i); } }
    return ids;
  };
  const isSea = new Uint8Array(h.length);
  for (const p of sea) for (const k of nodes(p)) isSea[k] = 1;
  if (sea.length) {
    // Perto da costa o DEM mistura batimetria: terra firme não fica abaixo do mar, salvo em pôlderes.
    const land = [...h].filter((_, k) => !isSea[k]).sort((a, b) => a - b), polder = land.length > 0 && land[land.length >> 1] < 0;
    for (let k = 0; k < h.length; k++) if (isSea[k]) h[k] = 0; else if (!polder) h[k] = Math.max(h[k], 0.3);
  }
  for (const p of water) {
    const ids = nodes(p).filter((k) => !isSea[k]);
    if (ids.length < 2) continue;
    const v = ids.map((k) => h[k]).sort((a, b) => a - b), lvl = v[Math.floor(v.length * 0.2)];
    if (v[Math.floor(v.length * 0.9)] - v[Math.floor(v.length * 0.1)] < 9) for (const k of ids) h[k] = lvl;
  }
}
