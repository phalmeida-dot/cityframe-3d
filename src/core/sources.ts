import { clipToRect, type BBox, type Projector } from './geo';
import { emptyOsm, extractFeatures, parseOsmXml, parseOverpassJson, type OsmData } from './osm';
import { loadOpenFreeMap } from './ofm';
import { HttpError, type MapFeatures, type ModelConfig, type Notice, type Platform, type Progress, type SourceId } from './types';

/** Só instâncias com base global. overpass.osm.ch fica de fora: cobre apenas a Suíça e responde 200 vazio. */
export const OVERPASS_MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];
export interface SourceReport { used: SourceId | 'none'; detail: string; waterFrom: string; attempts: { source: string; ok: boolean; info: string }[] }

const text = (b: Uint8Array) => new TextDecoder().decode(b);
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 160);

async function pool<T>(items: T[], n: number, fn: (t: T) => Promise<void>) {
  const q = items.slice();
  await Promise.all(Array.from({ length: n }, async () => { for (let it; (it = q.shift()) !== undefined;) await fn(it); }));
}

/** API OSM em blocos: divide em 4 sempre que o servidor recusar por excesso de nós. */
export async function loadOsmApi(pf: Platform, bb: BBox, sideM: number, onPart: (n: number) => void): Promise<OsmData> {
  const osm = emptyOsm();
  let done = 0, requests = 0;
  const split = (b: BBox): BBox[] => {
    const x = (b.w + b.e) / 2, y = (b.s + b.n) / 2;
    return [{ ...b, e: x, n: y }, { ...b, w: x, n: y }, { ...b, e: x, s: y }, { ...b, w: x, s: y }];
  };
  const load = async (b: BBox, depth: number): Promise<void> => {
    if (++requests > 90) throw new Error('área densa demais para a API OSM');
    try {
      const url = `https://api.openstreetmap.org/api/0.6/map?bbox=${[b.w, b.s, b.e, b.n].map((v) => v.toFixed(6)).join(',')}`;
      parseOsmXml(text(await pf.fetchBytes(url, { timeoutMs: 60000, cacheDays: 7 })), osm);
      onPart(++done);
    } catch (e) {
      if (!(e instanceof HttpError && e.status === 400) || depth >= 4) throw e;
      for (const q of split(b)) await load(q, depth + 1);
    }
  };
  await pool(sideM > 1300 ? split(bb) : [bb], 2, (b) => load(b, sideM > 1300 ? 1 : 0));
  return osm;
}

export function overpassQuery(bb: BBox): string {
  const b = `(${bb.s},${bb.w},${bb.n},${bb.e})`;
  return `[out:json][timeout:50];(way["building"]${b};way["building:part"]${b};relation["building"]["type"="multipolygon"]${b};relation["building:part"]${b};` +
    `way["highway"]${b};way["railway"]${b};way["natural"]${b};way["waterway"]${b};way["leisure"]${b};way["landuse"]${b};way["man_made"]${b};way["historic"]${b};way["barrier"~"wall"]${b};` +
    `relation["type"="multipolygon"]["natural"~"^(water|wood|scrub)$"]${b};relation["type"="multipolygon"]["landuse"]${b};relation["type"="multipolygon"]["leisure"]${b};` +
    `node["man_made"]${b};node["historic"]${b};node["tourism"="artwork"]${b};)->.a;.a out body;way(r.a)${b}->.m;.m out body;(node(w.a);node(w.m););out skel;`;
}

const countOf = (f: MapFeatures) => f.buildings.length + f.roads.length + f.water.length + f.green.length + f.sea.length;

/** Percorre as fontes na ordem do plano, recusa respostas vazias e relata o que foi de fato usado. */
export async function loadFeatures(pf: Platform, cfg: ModelConfig, proj: Projector, bb: BBox, hw: number, hh: number, notices: Notice[], progress: Progress): Promise<{ features: MapFeatures; report: SourceReport }> {
  const side = Math.max(hw, hh) * 2;
  const attempts: SourceReport['attempts'] = [];
  // Baixado sempre: completa mar/lagoas cujos anéis saem da área e serve de contraprova contra respostas vazias.
  const ofmP = loadOpenFreeMap(pf, proj, bb).then((f) => ({ f, err: '' }), (e) => ({ f: null, err: errText(e) }));

  let features: MapFeatures | null = null, used: SourceId = 'osm-api', detail = '';
  const accept = async (f: MapFeatures, source: string): Promise<boolean> => {
    const n = f.buildings.length, ofm = (await ofmP).f;
    if (countOf(f) === 0 || (n === 0 && ofm && ofm.buildings.length > 20)) {
      attempts.push({ source, ok: false, info: `respondeu sem dados úteis (${n} prédios, ${f.roads.length} vias)` });
      notices.push({ code: 'emptyResponse', params: { source } });
      return false;
    }
    attempts.push({ source, ok: true, info: `${n} prédios, ${f.roads.length} vias` });
    return true;
  };

  // Acima de ~4 km a API de edição recusaria dezenas de blocos; nessa escala os tiles vetoriais bastam.
  const order: SourceId[] = cfg.source !== 'auto' ? [cfg.source] : side > 4200 ? ['openfreemap'] : ['osm-api', 'overpass', 'openfreemap'];
  if (cfg.source === 'auto' && side > 4200) notices.push({ code: 'largeArea' });
  for (const src of order) {
    if (features) break;
    if (src === 'osm-api') {
      progress('osm', 0.08);
      try {
        const osm = await loadOsmApi(pf, bb, side, (n) => progress('osm', Math.min(0.3, 0.1 + n * 0.02), { n }));
        const f = extractFeatures(osm, proj, hw, hh);
        if (await accept(f, 'OpenStreetMap API')) { features = f; used = 'osm-api'; detail = 'api.openstreetmap.org'; }
      } catch (e) { attempts.push({ source: 'OpenStreetMap API', ok: false, info: errText(e) }); }
    } else if (src === 'overpass') {
      for (const url of OVERPASS_MIRRORS) {
        const host = new URL(url).host;
        progress('overpass', 0.15, { host });
        try {
          const raw = text(await pf.fetchBytes(url, { method: 'POST', body: 'data=' + encodeURIComponent(overpassQuery(bb)), timeoutMs: 40000, cacheDays: 7 }));
          const f = extractFeatures(parseOverpassJson(JSON.parse(raw)), proj, hw, hh);
          if (await accept(f, host)) { features = f; used = 'overpass'; detail = host; break; }
        } catch (e) { attempts.push({ source: host, ok: false, info: errText(e) }); }
      }
    } else {
      progress('ofm', 0.25);
      const { f, err } = await ofmP;
      if (f) { features = f; used = 'openfreemap'; detail = 'tiles.openfreemap.org'; attempts.push({ source: 'OpenFreeMap', ok: true, info: `${f.buildings.length} prédios, ${f.roads.length} vias` }); }
      else attempts.push({ source: 'OpenFreeMap', ok: false, info: err });
    }
  }
  if (!features) throw new Error('SOURCES_FAILED: ' + attempts.map((a) => `${a.source}: ${a.info}`).join(' | '));
  if (attempts.some((a) => !a.ok)) notices.push({ code: 'fallbackUsed', params: { source: detail } });

  let waterFrom = detail;
  if (used !== 'openfreemap') {
    const { f: ofm } = await ofmP;
    const none = !features.water.length && !features.sea.length;
    if (features.waterIncomplete || none) {
      if (ofm && (ofm.water.length || ofm.sea.length)) {
        features = { ...features, water: [...features.water, ...ofm.water], sea: features.sea.length ? features.sea : ofm.sea };
        if (clipToRect([...ofm.water, ...ofm.sea], hw, hh).length) {
          waterFrom = `${detail} + tiles.openfreemap.org`;
          notices.push({ code: 'waterFromTiles' });
        }
      } else if (features.waterIncomplete) notices.push({ code: 'waterIncomplete' });
    }
  }
  if (!features.buildings.length) notices.push({ code: 'noBuildings' });
  return { features, report: { used, detail, waterFrom, attempts } };
}
