import { strToU8, Zip, ZipDeflate } from 'fflate';
import { type Mesh, type QualityGate } from './quality';
import { LAYER_COLORS, type LayerId } from './types';

const ATTR = 'Map data (c) OpenStreetMap contributors, ODbL. Terrain: AWS Open Data Terrain Tiles (Mapzen). OpenFreeMap.';

export class ExportBlocked extends Error {}
export function assertExportable(gate: QualityGate): void {
  if (!gate.ok) throw new ExportBlocked('BLOCKED: ' + gate.checks.filter((c) => !c.ok).map((c) => `${c.id}=${c.detail}`).join(', '));
}

export function writeStl(m: Mesh): Uint8Array<ArrayBuffer> {
  const n = m.indices.length / 3, buf = new ArrayBuffer(84 + n * 50), dv = new DataView(buf), out = new Uint8Array(buf);
  out.set(strToU8('CityFrame 3D binary STL (mm) - Map data (c) OpenStreetMap contributors').slice(0, 80));
  dv.setUint32(80, n, true);
  const p = m.positions;
  for (let f = 0, o = 84; f < n; f++, o += 50) {
    const [a, b, c] = [m.indices[f * 3] * 3, m.indices[f * 3 + 1] * 3, m.indices[f * 3 + 2] * 3];
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
    [nx / l, ny / l, nz / l].forEach((v, i) => dv.setFloat32(o + i * 4, v, true));
    [a, b, c].forEach((v, i) => { for (let k = 0; k < 3; k++) dv.setFloat32(o + 12 + i * 12 + k * 4, p[v + k], true); });
  }
  return out;
}

const num = (v: number) => String(Math.round(v * 1e4) / 1e4);
function concat(chunks: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(chunks.reduce((s, c) => s + c.length, 0));
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}
/** Junta texto em blocos: arquivos grandes estouram o limite de string do motor JS. */
class TextSink {
  private buf: string[] = [];
  constructor(private push: (b: Uint8Array) => void) {}
  write(s: string) { this.buf.push(s); if (this.buf.length > 20000) this.flush(); }
  flush() { if (this.buf.length) this.push(strToU8(this.buf.join(''))); this.buf = []; }
}

export function writeObj(m: Mesh, name = 'CityFrame3D'): Uint8Array<ArrayBuffer> {
  const chunks: Uint8Array[] = [], s = new TextSink((b) => chunks.push(b)), p = m.positions, t = m.indices;
  s.write(`# CityFrame 3D - unit: millimeter\n# ${ATTR}\no ${name.normalize('NFD').replace(/[^\w-]+/g, '_')}\n`);
  for (let i = 0; i < p.length; i += 3) s.write(`v ${num(p[i])} ${num(p[i + 1])} ${num(p[i + 2])}\n`);
  for (let i = 0; i < t.length; i += 3) s.write(`f ${t[i] + 1} ${t[i + 1] + 1} ${t[i + 2] + 1}\n`);
  s.flush();
  return concat(chunks);
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** 3MF multicolor: um objeto por camada, reunidos num objeto-pai com components para manter o alinhamento. */
export function write3mf(layers: { id: LayerId; mesh: Mesh; name?: string }[], title: string): Uint8Array<ArrayBuffer> {
  const chunks: Uint8Array[] = [];
  const zip = new Zip((err, d) => { if (err) throw err; chunks.push(d); });
  const file = (name: string, fn: (s: TextSink) => void) => {
    const e = new ZipDeflate(name, { level: 6 });
    zip.add(e);
    const s = new TextSink((b) => e.push(b));
    fn(s); s.flush(); e.push(new Uint8Array(0), true);
  };
  file('[Content_Types].xml', (s) => s.write('<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'));
  file('_rels/.rels', (s) => s.write('<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'));
  file('3D/3dmodel.model', (s) => {
    s.write('<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="pt-BR" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">');
    s.write(`<metadata name="Title">${esc(title)}</metadata><metadata name="Application">CityFrame 3D 1.0</metadata><metadata name="Copyright">${esc(ATTR)}</metadata><resources><basematerials id="1">`);
    for (const l of layers) s.write(`<base name="${esc(l.name ?? l.id)}" displaycolor="${LAYER_COLORS[l.id].toUpperCase()}FF"/>`);
    s.write('</basematerials>');
    let x0 = Infinity, y0 = Infinity, z0 = Infinity;
    layers.forEach((l, k) => {
      const p = l.mesh.positions, t = l.mesh.indices;
      s.write(`<object id="${k + 2}" type="model" pid="1" pindex="${k}" name="${esc(l.name ?? l.id)}"><mesh><vertices>`);
      for (let i = 0; i < p.length; i += 3) {
        x0 = Math.min(x0, p[i]); y0 = Math.min(y0, p[i + 1]); z0 = Math.min(z0, p[i + 2]);
        s.write(`<vertex x="${num(p[i])}" y="${num(p[i + 1])}" z="${num(p[i + 2])}"/>`);
      }
      s.write('</vertices><triangles>');
      for (let i = 0; i < t.length; i += 3) s.write(`<triangle v1="${t[i]}" v2="${t[i + 1]}" v3="${t[i + 2]}"/>`);
      s.write('</triangles></mesh></object>');
    });
    const root = layers.length + 2;
    s.write(`<object id="${root}" type="model" name="${esc(title)}"><components>${layers.map((_, k) => `<component objectid="${k + 2}"/>`).join('')}</components></object></resources>`);
    s.write(`<build><item objectid="${root}" transform="1 0 0 0 1 0 0 0 1 ${num(-x0)} ${num(-y0)} ${num(-z0)}"/></build></model>`);
  });
  zip.end();
  return concat(chunks);
}

export function readStl(b: Uint8Array): { positions: Float32Array; indices: Uint32Array } {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), n = dv.getUint32(80, true), pos = new Float32Array(n * 9);
  for (let f = 0; f < n; f++) for (let k = 0; k < 9; k++) pos[f * 9 + k] = dv.getFloat32(84 + f * 50 + 12 + k * 4, true);
  return { positions: pos, indices: Uint32Array.from({ length: n * 3 }, (_, i) => i) };
}
