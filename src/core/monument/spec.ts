import { parseColor } from '../colors';

export type RoofType = 'flat' | 'hipped' | 'gabled' | 'pyramidal' | 'dome';
export const PALETTE_KEYS = ['wall', 'trim', 'roof', 'dome', 'domeAccent', 'domeDetail', 'drum', 'base', 'pavingLight', 'pavingDark'] as const;
export type PaletteKey = (typeof PALETTE_KEYS)[number];
export type Palette = Record<PaletteKey, string>;
export interface Volume { shape: 'box' | 'cylinder'; x: number; y: number; widthM: number; depthM: number; heightM: number; roof: RoofType; roofHeightM: number }
/** Descrição paramétrica de um monumento, em metros. x aponta para a frente e y para a esquerda de quem sai pela porta. */
export interface MonumentSpec {
  name: string;
  typology: string;
  plan: 'rect' | 'ellipse';
  courtyard: boolean;
  widthM: number;
  depthM: number;
  wallHeightM: number;
  floors: number;
  frontBays: number;
  sideBays: number;
  windows: 'arched' | 'rect' | 'none';
  /** Último andar com óculos redondos no lugar de janelas. */
  attic: boolean;
  pilasters: boolean;
  roof: { type: RoofType; heightM: number };
  podium: { heightM: number; marginM: number; stairs: boolean; balustrade: boolean };
  portico: { widthM: number; depthM: number; columns: number; levels: number; arcade: boolean; pediment: 'triangular' | 'arched' | 'none'; pedimentHeightM: number } | null;
  dome: { diameterM: number; drumHeightM: number; heightM: number; x: number; gores: number; pattern: 'plain' | 'gores' | 'mosaic'; lanternHeightM: number } | null;
  volumes: Volume[];
  palette: Palette;
}

export const DEFAULT_PALETTE: Palette = {
  wall: '#d9c7a8', trim: '#f3ecdf', roof: '#9a5a44', dome: '#c9b27a', domeAccent: '#8f9a6a', domeDetail: '#5c6f86', drum: '#b9b2a4', base: '#9c8f80', pavingLight: '#e4e2dc', pavingDark: '#3c4046',
};

const num = { type: 'number' }, int = { type: 'integer' }, bool = { type: 'boolean' }, hex = { type: 'string', description: 'cor #rrggbb' };
const pick = (...v: string[]) => ({ type: 'string', enum: v });
const obj = (properties: Record<string, unknown>) => ({ type: 'object', properties, required: Object.keys(properties) });
/** JSON Schema pedido ao modelo (subconjunto aceito por `responseJsonSchema`). */
export const SPEC_SCHEMA = obj({
  name: { type: 'string' }, typology: { type: 'string', description: 'theatre, church, palace, temple, tower, castle, house, stadium…' }, plan: pick('rect', 'ellipse'), courtyard: bool,
  widthM: { ...num, description: 'largura da fachada principal, sem escadas' }, depthM: { ...num, description: 'profundidade do corpo, sem o pórtico' }, wallHeightM: { ...num, description: 'do piso à cornija' },
  floors: int, frontBays: { ...int, description: 'vãos (janelas) por andar na frente' }, sideBays: int, windows: pick('arched', 'rect', 'none'), attic: bool, pilasters: bool,
  roof: obj({ type: pick('flat', 'hipped', 'gabled', 'pyramidal', 'dome'), heightM: num }),
  podium: obj({ heightM: num, marginM: num, stairs: bool, balustrade: bool }),
  portico: obj({ present: bool, widthM: num, depthM: num, columns: { ...int, description: 'colunas na frente por andar' }, levels: int, arcade: { ...bool, description: 'térreo em arcos' }, pediment: pick('triangular', 'arched', 'none'), pedimentHeightM: num }),
  dome: obj({ present: bool, diameterM: num, drumHeightM: num, heightM: num, x: { ...num, description: 'posição de -1 (fundos) a 1 (frente)' }, gores: int, pattern: pick('plain', 'gores', 'mosaic'), lanternHeightM: num }),
  volumes: { type: 'array', description: 'torres, alas e outros blocos fora do corpo principal', items: obj({ shape: pick('box', 'cylinder'), x: { ...num, description: 'metros à frente do centro' }, y: { ...num, description: 'metros à esquerda do centro' }, widthM: num, depthM: num, heightM: num, roof: pick('flat', 'hipped', 'gabled', 'pyramidal', 'dome'), roofHeightM: num }) },
  palette: obj({ wall: hex, trim: hex, roof: hex, dome: hex, domeAccent: hex, domeDetail: hex, drum: hex, base: hex }),
});

export class SpecError extends Error {}
/** Extrai o objeto JSON de um texto que pode vir com cercas de código, comentários ou vírgulas sobrando. */
export function extractJson(text: string): unknown {
  const t = text.replace(/^\uFEFF/, '').replace(/```(?:json)?/gi, '').trim();
  const a = t.indexOf('{');
  if (a < 0) throw new SpecError('NO_JSON');
  let depth = 0, end = -1, str = false;
  for (let i = a; i < t.length; i++) {
    const c = t[i];
    if (str) { if (c === '\\') i++; else if (c === '"') str = false; continue; }
    if (c === '"') str = true; else if (c === '{') depth++; else if (c === '}' && --depth === 0) { end = i + 1; break; }
  }
  if (end < 0) throw new SpecError('TRUNCATED');
  const body = t.slice(a, end);
  try { return JSON.parse(body); } catch { /* tenta de novo sem comentários nem vírgulas finais */ }
  // Só mexe fora de strings: o primeiro ramo consome as strings inteiras.
  const soft = body.replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_, s) => s ?? '').replace(/("(?:\\.|[^"\\])*")|,(\s*[}\]])/g, (_, s, e) => s ?? e);
  try { return JSON.parse(soft); } catch (e) { throw new SpecError(`SYNTAX: ${e instanceof Error ? e.message : e}`); }
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const toNum = (v: unknown): number => {
  if (typeof v === 'number') return v;
  const m = typeof v === 'string' ? /-?\d+(?:[.,]\d+)?/.exec(v) : null;
  return m ? +m[0].replace(',', '.') : NaN;
};

/** Valida e normaliza qualquer entrada: números em faixas construíveis, enumerações conhecidas, cores válidas. `fixes` lista o que mudou. */
export function normalizeSpec(input: unknown): { spec: MonumentSpec; fixes: string[] } {
  let raw = typeof input === 'string' ? extractJson(input) : input;
  if (Array.isArray(raw)) raw = raw[0];
  if (isObj(raw)) for (const k of ['monument', 'spec', 'monumento']) if (isObj(raw[k])) { raw = raw[k]; break; }
  if (!isObj(raw)) throw new SpecError('NOT_OBJECT');
  const fixes: string[] = [], r: Obj = raw;
  const n = (o: Obj, k: string, path: string, def: number, lo: number, hi: number, int = false): number => {
    let v = toNum(o[k]);
    if (!Number.isFinite(v)) { fixes.push(`${path}${k}: ${o[k] === undefined ? '∅' : JSON.stringify(o[k])} → ${def}`); return def; }
    if (int) v = Math.round(v);
    const c = Math.min(hi, Math.max(lo, v));
    if (c !== v) fixes.push(`${path}${k}: ${v} → ${c}`);
    return c;
  };
  const e = <T extends string>(o: Obj, k: string, path: string, opts: readonly T[], def: T, alias: Record<string, T> = {}): T => {
    const s = String(o[k] ?? '').trim().toLowerCase(), v = (opts as readonly string[]).includes(s) ? (s as T) : alias[s];
    if (v) return v;
    fixes.push(`${path}${k}: ${o[k] === undefined ? '∅' : JSON.stringify(o[k])} → ${def}`);
    return def;
  };
  const b = (o: Obj, k: string, def: boolean): boolean => { const v = o[k]; return typeof v === 'boolean' ? v : typeof v === 'string' ? /^(true|sim|yes|1)$/i.test(v) : typeof v === 'number' ? v !== 0 : def; };
  const sub = (k: string): Obj => (isObj(r[k]) ? (r[k] as Obj) : {});
  const ROOFS = ['flat', 'hipped', 'gabled', 'pyramidal', 'dome'] as const, ROOF_ALIAS: Record<string, RoofType> = { hip: 'hipped', gable: 'gabled', pyramid: 'pyramidal', cone: 'pyramidal', conical: 'pyramidal', spire: 'pyramidal', none: 'flat', plano: 'flat' };

  const widthM = n(r, 'widthM', '', 20, 3, 400), depthM = n(r, 'depthM', '', 20, 3, 400), wallHeightM = n(r, 'wallHeightM', '', 12, 2, 300);
  const short = Math.min(widthM, depthM), roof = sub('roof'), pod = sub('podium'), por = sub('portico'), dom = sub('dome'), pal = sub('palette');
  const roofType = e(roof, 'type', 'roof.', ROOFS, 'flat', ROOF_ALIAS), floors = n(r, 'floors', '', Math.max(1, Math.round(wallHeightM / 4.5)), 1, 60, true);
  const has = (o: Obj, k: string) => isObj(r[k]) && Object.keys(o).length > 0 && b(o, 'present', true);
  const palette = { ...DEFAULT_PALETTE };
  for (const k of PALETTE_KEYS) {
    if (pal[k] === undefined) continue;
    const c = parseColor(String(pal[k]));
    if (c) palette[k] = c; else fixes.push(`palette.${k}: ${JSON.stringify(pal[k])} → ${palette[k]}`);
  }
  const volumes: Volume[] = (Array.isArray(r.volumes) ? r.volumes : []).filter(isObj).slice(0, 24).map((v, i) => {
    const p = `volumes[${i}].`, w = n(v, 'widthM', p, 5, 0.5, 300), roofT = e(v, 'roof', p, ROOFS, 'flat', ROOF_ALIAS);
    return {
      shape: e(v, 'shape', p, ['box', 'cylinder'] as const, 'box', { round: 'cylinder', square: 'box', tower: 'box' }), x: n(v, 'x', p, 0, -400, 400), y: n(v, 'y', p, 0, -400, 400), widthM: w, depthM: n(v, 'depthM', p, w, 0.5, 300),
      heightM: n(v, 'heightM', p, wallHeightM, 0.5, 400), roof: roofT, roofHeightM: roofT === 'flat' ? 0 : n(v, 'roofHeightM', p, w * 0.6, 0.2, 200),
    };
  });
  return {
    fixes,
    spec: {
      name: String(r.name ?? '').trim().slice(0, 80) || 'Monumento', typology: String(r.typology ?? 'other').slice(0, 40),
      plan: r.plan === undefined ? 'rect' : e(r, 'plan', '', ['rect', 'ellipse'] as const, 'rect', { round: 'ellipse', circle: 'ellipse', circular: 'ellipse', oval: 'ellipse', square: 'rect', rectangular: 'rect' }), courtyard: b(r, 'courtyard', false),
      widthM, depthM, wallHeightM, floors, frontBays: n(r, 'frontBays', '', Math.round(widthM / 4), 0, 80, true), sideBays: n(r, 'sideBays', '', Math.round(depthM / 4), 0, 80, true),
      windows: e(r, 'windows', '', ['arched', 'rect', 'none'] as const, 'rect', { arch: 'arched', rectangular: 'rect', arco: 'arched' }), attic: b(r, 'attic', false), pilasters: b(r, 'pilasters', false),
      roof: { type: roofType, heightM: roofType === 'flat' ? 0 : n(roof, 'heightM', 'roof.', short * 0.25, 0.2, 200) },
      podium: { heightM: isObj(r.podium) ? n(pod, 'heightM', 'podium.', 0, 0, 40) : 0, marginM: isObj(r.podium) ? n(pod, 'marginM', 'podium.', 1, 0, 40) : 0, stairs: b(pod, 'stairs', false), balustrade: b(pod, 'balustrade', false) },
      portico: has(por, 'portico') ? {
        widthM: n(por, 'widthM', 'portico.', widthM * 0.5, 1, widthM), depthM: n(por, 'depthM', 'portico.', 4, 0.5, 60), columns: n(por, 'columns', 'portico.', 6, 2, 24, true), levels: n(por, 'levels', 'portico.', 1, 1, Math.max(1, Math.min(6, floors)), true),
        arcade: b(por, 'arcade', false), pediment: e(por, 'pediment', 'portico.', ['triangular', 'arched', 'none'] as const, 'triangular', { triangle: 'triangular', curved: 'arched', segmental: 'arched', arch: 'arched' }), pedimentHeightM: n(por, 'pedimentHeightM', 'portico.', 3, 0, 60),
      } : null,
      dome: has(dom, 'dome') ? {
        diameterM: n(dom, 'diameterM', 'dome.', short * 0.5, 1, short), drumHeightM: n(dom, 'drumHeightM', 'dome.', 2, 0, 80), heightM: n(dom, 'heightM', 'dome.', short * 0.25, 0.5, 150), x: n(dom, 'x', 'dome.', 0, -1, 1),
        gores: n(dom, 'gores', 'dome.', 12, 4, 48, true), pattern: e(dom, 'pattern', 'dome.', ['plain', 'gores', 'mosaic'] as const, 'plain'), lanternHeightM: n(dom, 'lanternHeightM', 'dome.', 0, 0, 60),
      } : null,
      volumes, palette,
    },
  };
}
