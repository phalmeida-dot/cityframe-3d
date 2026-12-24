/**
 * Gera src/data/catalog.json a partir de fontes abertas. Nada de coordenada escrita à mão: tudo vem do Wikidata (CC0),
 * e o país declarado é conferido contra os limites do Natural Earth (domínio público).
 *
 *   node tools/build-catalog.mjs            usa .cache/catalog quando existir
 *   node tools/build-catalog.mjs --refresh  baixa tudo de novo
 *
 * Etapas: 1) SPARQL por classe e por país → QIDs; 2) API wbgetentities → nomes, país, cidade, medidas, material;
 * 3) validação (ponto no país, sem demolidos, sem duplicatas); 4) seleção equilibrada; 5) JSON compacto.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { FORCED, MANAUS, PT_NAMES, SKIP, CITIES } from './catalog-curation.mjs';

const CACHE = '.cache/catalog', OUT = 'src/data/catalog.json', refresh = process.argv.includes('--refresh'), TARGET = 1300;
const HEADERS = { 'User-Agent': 'open-data-catalog-builder/1.0 (Node.js; build script)', Accept: 'application/json' };
mkdirSync(CACHE, { recursive: true }); mkdirSync('src/data', { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url, params) {
  const u = params ? `${url}?${new URLSearchParams(params)}` : url, file = `${CACHE}/${createHash('sha1').update(u).digest('hex')}.json`;
  if (!refresh && existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  for (let k = 0; ; k++) {
    try {
      const r = await fetch(u, { headers: HEADERS, signal: AbortSignal.timeout(70000) });
      if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { wait: +(r.headers.get('retry-after') ?? 0) });
      const j = await r.json(); writeFileSync(file, JSON.stringify(j)); return j;
    } catch (e) { if (k >= (e.wait ? 6 : 2)) throw e; await sleep(Math.max(e.wait * 1000 || 0, 2500 * (k + 1))); }
  }
}
async function pool(items, n, fn) { const out = []; let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } })); return out; }

// Ordem = prioridade quando o item pertence a várias classes. [classe Wikidata, tipologia, mínimo de sitelinks, limite]
const CLASSES = [
  ['Q158555', 'cable_bridge', 7, 90], ['Q12570', 'suspension_bridge', 10, 90], ['Q158438', 'arch_bridge', 14, 110], ['Q39715', 'lighthouse', 9, 110], ['Q38720', 'windmill', 8, 40],
  ['Q143912', 'triumphal_arch', 9, 90], ['Q12516', 'pyramid', 10, 70], ['Q199451', 'pagoda', 6, 70], ['Q7362268', 'amphitheatre', 10, 60], ['Q54831', 'amphitheatre', 14, 60], ['Q483110', 'stadium', 32, 130],
  ['Q267596', 'greek_temple', 10, 60], ['Q842402', 'hindu_temple', 9, 90], ['Q845945', 'shrine', 9, 50], ['Q5393308', 'buddhist_temple', 9, 110], ['Q32815', 'mosque', 16, 160], ['Q34627', 'synagogue', 9, 50], ['Q162875', 'mausoleum', 14, 70],
  ['Q23413', 'castle', 20, 200], ['Q57831', 'fortress', 18, 150], ['Q1785071', 'fortress', 9, 80], ['Q82117', 'gate', 12, 60], ['Q853854', 'clock_tower', 9, 50], ['Q1440300', 'tower', 10, 110], ['Q11166728', 'tower', 10, 90], ['Q11303', 'skyscraper', 26, 130],
  ['Q2977', 'cathedral', 18, 240], ['Q44613', 'monastery', 20, 120], ['Q16970', 'church', 26, 200], ['Q153562', 'theatre', 14, 90], ['Q16560', 'palace', 18, 200], ['Q24354', 'theatre', 12, 90], ['Q55488', 'station', 24, 60],
  ['Q207694', 'museum', 24, 110], ['Q33506', 'museum', 34, 120], ['Q1779653', 'statue', 5, 60], ['Q179700', 'statue', 11, 90], ['Q170980', 'obelisk', 6, 60], ['Q1930585', 'obelisk', 8, 60], ['Q330284', 'market', 7, 60], ['Q839954', 'ruins', 24, 170],
];
const RANK = new Map(CLASSES.map(([q], i) => [q, i])), TYPE = new Map(CLASSES.map(([q, t]) => [q, t]));
/** Regiões com menos cobertura na Wikipédia entram com exigência menor de sitelinks. */
const BOOST = [
  ['Brasil', ['Q155'], 5, 260], ['América do Sul', ['Q414', 'Q298', 'Q419', 'Q739', 'Q736', 'Q750', 'Q77', 'Q733', 'Q717', 'Q734', 'Q730'], 8, 200], ['México e América Central', ['Q96', 'Q774', 'Q241', 'Q800', 'Q804', 'Q783', 'Q786', 'Q766', 'Q792', 'Q811'], 9, 130],
  ['Canadá e EUA', ['Q16', 'Q30'], 22, 160], ['Oceania', ['Q408', 'Q664', 'Q712', 'Q691', 'Q683', 'Q678'], 6, 130],
  ['Norte da África', ['Q79', 'Q1028', 'Q948', 'Q262', 'Q1016'], 9, 150], ['África', ['Q258', 'Q114', 'Q115', 'Q1033', 'Q117', 'Q1041', 'Q924', 'Q1036', 'Q1037', 'Q1029', 'Q1019', 'Q954', 'Q953', 'Q916', 'Q1009', 'Q1008', 'Q912', 'Q965', 'Q1049', 'Q986', 'Q1027', 'Q1032', 'Q974'], 5, 170],
  ['Oriente Médio', ['Q794', 'Q796', 'Q801', 'Q810', 'Q822', 'Q858', 'Q851', 'Q878', 'Q846', 'Q398', 'Q817', 'Q842', 'Q805', 'Q219060'], 9, 180], ['Sul e Sudeste Asiático', ['Q668', 'Q843', 'Q902', 'Q837', 'Q854', 'Q836', 'Q869', 'Q881', 'Q424', 'Q819', 'Q833', 'Q334', 'Q252', 'Q928'], 11, 220],
  ['Leste Asiático e Ásia Central', ['Q148', 'Q17', 'Q884', 'Q865', 'Q711', 'Q232', 'Q265', 'Q813', 'Q874', 'Q863', 'Q227', 'Q230', 'Q399'], 14, 220],
];
const sparql = (q) => get('https://query.wikidata.org/sparql', { format: 'json', query: q });
const qid = (u) => u.slice(u.lastIndexOf('/') + 1);

const found = new Map(); // QID → { classes, links }
const note = (q, cls, links) => { const f = found.get(q) ?? { classes: new Set(), links }; f.classes.add(cls); found.set(q, f); };
const failed = [];
// Fecho de subclasses, para classificar localmente o que vem das consultas por país.
const closure = new Map();
await pool(CLASSES, 3, async ([c]) => { for (const b of (await sparql(`SELECT ?t WHERE { ?t wdt:P279* wd:${c} }`)).results.bindings) { const t = qid(b.t.value); closure.set(t, [...(closure.get(t) ?? []), c]); } });
console.log('subclasses', closure.size);
// Lugar turístico = tem coordenada; sitelinks (edições da Wikipédia) servem de medida de relevância.
const byClass = async ([c, t, min, lim]) => {
  const q = (d) => `SELECT DISTINCT ?i ?c ?s WHERE { VALUES ?c { wd:${c} }  ?i wdt:P31 ?t . ?t wdt:P279${d} ?c . ?i wdt:P625 ?g ; wikibase:sitelinks ?s . FILTER(?s >= ${min}) } ORDER BY DESC(?s) LIMIT ${lim}`;
  let r; try { r = await sparql(q('*')); } catch { try { r = await sparql(q('?')); } catch (e) { failed.push(`${t} ${c}: ${e.message}`); return; } }
  for (const b of r.results.bindings) note(qid(b.i.value), c, +b.s.value);
};
const SETTLEMENTS = 'wd:Q3184121,wd:Q515,wd:Q4022,wd:Q23442,wd:Q8502,wd:Q355304,wd:Q928830,wd:Q1248784,wd:Q532,wd:Q486972,wd:Q3957,wd:Q1549591,wd:Q23397,wd:Q46831';
const byCountry = async ({ c, min, lim }) => {
  let r; try { r = await sparql(`SELECT DISTINCT ?i ?t ?s WHERE { hint:Query hint:optimizer "None". ?i wdt:P17 wd:${c} . ?i wikibase:sitelinks ?s . FILTER(?s >= ${min}) ?i wdt:P625 ?g . ?i wdt:P31 ?t . FILTER(?t NOT IN (${SETTLEMENTS})) }`); } catch (e) { failed.push(`país ${c}: ${e.message}`); return; }
  const items = new Map(); for (const b of r.results.bindings) for (const k of closure.get(qid(b.t.value)) ?? []) { const q = qid(b.i.value); items.set(q, { s: +b.s.value, k: [...(items.get(q)?.k ?? []), k] }); }
  for (const [q, v] of [...items].sort((x, y) => y[1].s - x[1].s).slice(0, lim)) for (const k of v.k) note(q, k, v.s);
  console.log('país', c, items.size, '→ total', found.size);
};
await pool(CLASSES, 2, byClass); console.log('por classe', found.size);
await pool(BOOST.flatMap(([, cs, min, lim]) => cs.map((c) => ({ c, min, lim: Math.max(12, Math.min(lim, Math.ceil((lim * 2.2) / cs.length))) }))), 2, byCountry);
if (failed.length) console.log('consultas que falharam:', failed);
for (const m of [...MANAUS, ...Object.keys(FORCED).map((q) => ({ qid: q }))]) if (!found.has(m.qid)) found.set(m.qid, { classes: new Set(), links: 1 });

async function entities(ids, props = 'labels|claims') {
  const parts = []; for (let i = 0; i < ids.length; i += 50) parts.push(ids.slice(i, i + 50));
  const out = {};
  for (const r of await pool(parts, 3, (p) => get('https://www.wikidata.org/w/api.php', { action: 'wbgetentities', format: 'json', ids: p.join('|'), props, languages: 'pt-br|pt|en|mul|es' }))) Object.assign(out, r.entities);
  // A API corta respostas grandes (países têm milhares de declarações): o que faltou é pedido em lotes pequenos.
  const missing = ids.filter((q) => !out[q]); if (missing.length && ids.length > 5) for (let i = 0; i < missing.length; i += 5) Object.assign(out, await entities(missing.slice(i, i + 5), props));
  if (missing.length && ids.length <= 5 && ids.length > 1) for (const q of missing) Object.assign(out, await entities([q], props));
  return out;
}
const best = (e, p) => { const c = (e?.claims?.[p] ?? []).filter((x) => x.rank !== 'deprecated' && x.mainsnak.snaktype === 'value'), pref = c.filter((x) => x.rank === 'preferred'); return pref.length ? pref : c; };
const now = (c) => c.filter((x) => !x.qualifiers?.P582 && !x.qualifiers?.P576);
const ids = (e, p) => now(best(e, p)).map((c) => c.mainsnak.datavalue.value.id);
const UNIT = { Q11573: 1, Q3710: 0.3048, Q828224: 1000, Q253276: 1609.344, Q174728: 0.01, Q218593: 0.0254, Q482798: 0.9144 };
const meters = (e, p) => { const v = best(e, p).map((c) => { const q = c.mainsnak.datavalue.value, k = UNIT[qid(q.unit)]; return k ? +q.amount * k : 0; }); return v.length ? Math.max(...v) : 0; };
const label = (e, lang) => { const l = e?.labels ?? {}; for (const k of lang === 'pt' ? ['pt-br', 'pt', 'mul', 'en', 'es'] : ['en', 'mul', 'pt', 'es']) if (l[k]) return l[k].value; return null; };

const all = await entities([...found.keys()]);
console.log('entidades', Object.keys(all).length);
const countryIds = [...new Set(Object.values(all).flatMap((e) => ids(e, 'P17')))], countries = await entities(countryIds);

// Sobe a hierarquia administrativa (P131) até chegar a uma cidade ou município.
const CITY = new Set('Q515 Q1549591 Q3957 Q484170 Q747074 Q262166 Q42744322 Q3184121 Q5119 Q1637706 Q200250 Q532 Q15284 Q2039348 Q127448 Q2074737 Q494721 Q1093829 Q7930989 Q1907114 Q174844 Q208511 Q133442 Q1520223 Q5327704 Q1187811 Q13218391 Q17318027 Q902814 Q15303838 Q748149 Q1066984 Q51929311 Q2264924 Q3301053 Q755707 Q856076 Q13539802 Q4286337 Q58339717 Q15127012 Q1115575 Q493522 Q640364 Q1221156'.split(' '));
CITY.delete('Q4286337'); CITY.delete('Q1221156');
const places = {};
let level = [...new Set(Object.values(all).flatMap((e) => ids(e, 'P131')))];
for (let k = 0; k < 4 && level.length; k++) { Object.assign(places, await entities(level)); level = [...new Set(level.filter((q) => !ids(places[q], 'P31').some((c) => CITY.has(c))).flatMap((q) => ids(places[q], 'P131')))].filter((q) => !places[q]); console.log('níveis administrativos', k + 1, Object.keys(places).length); }
function cityOf(e) {
  const start = ids(e, 'P131'); let cur = start[0];
  for (let k = 0; k < 5 && cur; k++) { if (countryIds.includes(cur) && !ids(places[cur], 'P31').some((c) => CITY.has(c))) break; if (ids(places[cur], 'P31').some((c) => CITY.has(c))) return places[cur]; cur = ids(places[cur], 'P131')[0]; }
  return places[start[0]] ?? null;
}

// Natural Earth: polígonos dos países, para conferir a coordenada.
const ne = await get('https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson');
const shapes = new Map();
for (const f of ne.features) { const p = f.properties, iso = [p.ISO_A2_EH, p.ISO_A2, p.WB_A2].find((x) => /^[A-Z]{2}$/.test(x ?? '')); if (!iso) continue; const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates, old = shapes.get(iso); /* territórios repetem o ISO do país */ shapes.set(iso, old ? { continent: old.polys.length >= polys.length ? old.continent : p.CONTINENT, polys: [...old.polys, ...polys] } : { continent: p.CONTINENT, polys }); }
const inRing = (x, y, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
/** Distância (km, aproximada) até o país; 0 = dentro. */
function gap(iso, lat, lon) {
  const s = shapes.get(iso); if (!s) return null;
  let d = Infinity; const k = Math.cos((lat * Math.PI) / 180);
  for (const p of s.polys) {
    if (inRing(lon, lat, p[0])) return 0;
    for (let i = 1; i < p[0].length; i++) { const [ax, ay] = p[0][i - 1], [bx, by] = p[0][i], vx = (bx - ax) * k, vy = by - ay, wx = (lon - ax) * k, wy = lat - ay, t = Math.max(0, Math.min(1, (wx * vx + wy * vy) / (vx * vx + vy * vy || 1))); d = Math.min(d, Math.hypot(wx - t * vx, wy - t * vy)); }
  }
  return d * 111.2;
}
const MIDDLE_EAST = new Set('AE BH IR IQ IL JO KW LB OM PS QA SA SY YE'.split(' ')), CONT = { 'South America': 'SA', 'North America': 'NA', Europe: 'EU', Asia: 'AS', Africa: 'AF', Oceania: 'OC' };
const CONT_FIX = { TR: 'AS', CY: 'EU', RU: 'EU', HK: 'AS', MO: 'AS', SG: 'AS', MV: 'AS', MU: 'AF', SC: 'AF', CV: 'AF', VA: 'EU', MT: 'EU', MC: 'EU', GI: 'EU', GE: 'AS', AM: 'AS', AZ: 'AS', EG: 'AF' };
const MATERIAL = { Q40861: 'marble', Q13085: 'sandstone', Q23757: 'limestone', Q41177: 'granite', Q40089: 'brick', Q1026: '', Q11427: 'steel', Q22657: 'concrete', Q12404597: 'concrete', Q11469: 'glass', Q287: 'wood', Q11426: 'steel', Q483269: 'steel', Q34095: 'bronze', Q753: 'copper', Q897: 'gold', Q177463: 'copper', Q663: 'steel', Q23497: 'brick', Q43338: 'steel', Q22731: 'stone', Q133036: 'steel', Q643252: 'concrete' };
const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), slug = (s) => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const town = new Set(); // cidades e municípios de hoje não são um monumento
for (const c of ['Q515', 'Q3957', 'Q15284', 'Q532', 'Q82794', 'Q23442', 'Q23397', 'Q8502', 'Q4022']) for (const b of (await sparql(`SELECT ?t WHERE { ?t wdt:P279* wd:${c} }`)).results.bindings) if (!closure.has(qid(b.t.value))) town.add(qid(b.t.value));
const tidyCity = (c) => (c ?? '').replace(/^(Município|Municipalidade|municipality|comuna|cidade|City) d?[aeo]?f? ?/i, '').replace(/ (Municipality|Regional Council|City Council)$/, '').replace(/^Roma Capitale$/, 'Roma').replace(/^\((.*)\)$/, '$1');
const tidyName = (n) => { const t = n.replace(/[,;\s]+$/, '').replace(/ \([^)]*\)$/, ''); return t[0].toUpperCase() + t.slice(1); };
const reject = {}, no = (k) => { reject[k] = (reject[k] ?? 0) + 1; return null; };
const NOT_PLACE = new Set(['Q515', 'Q1549591', 'Q5119', 'Q3957', 'Q486972', 'Q6256', 'Q133442', 'Q1637706', 'Q532', 'Q484170', 'Q747074', 'Q34442', 'Q43229', 'Q4830453', 'Q1190554']);
function toEntry(q) {
  const e = all[q], f = found.get(q), man = MANAUS.find((m) => m.qid === q), forced = man ?? FORCED[q];
  if (!e?.claims || SKIP.has(q)) return no('ignorado');
  const g = best(e, 'P625')[0]?.mainsnak.datavalue.value;
  if (!g || (g.globe && !g.globe.endsWith('/Q2'))) return no('sem coordenada');
  if (!forced && (best(e, 'P576').length || ids(e, 'P5816').some((s) => ['Q56556915', 'Q56558133'].includes(s)))) return no('demolido');
  if (!forced && ids(e, 'P31').some((c) => NOT_PLACE.has(c) || town.has(c))) return no('é cidade ou outra coisa');
  const cls = [...f.classes].sort((a, b) => RANK.get(a) - RANK.get(b)), direct = cls.find((c) => ids(e, 'P31').includes(c));
  const type = forced?.type ?? TYPE.get(direct && RANK.get(direct) < RANK.get(cls[0]) + 12 ? direct : cls[0]);
  if (!type) return no('sem tipologia');
  if (!forced && type === 'statue' && meters(e, 'P2048') > 0 && meters(e, 'P2048') < 6) return no('peça de museu');
  let hit = null;
  for (const c of ids(e, 'P17')) { const iso = best(countries[c], 'P297')[0]?.mainsnak.datavalue.value ?? (c === 'Q55' ? 'NL' : undefined); if (!iso) continue; const d = gap(iso, g.latitude, g.longitude); if (d !== null && d <= 25 && (!hit || d < hit.d)) hit = { iso, c, d }; }
  if (!hit) { if (process.env.DEBUG && f.links > 25) console.log('incoerente', q, label(e, 'pt'), ids(e, 'P17').map((c) => best(countries[c], 'P297')[0]?.mainsnak.datavalue.value ?? c).join(), g.latitude, g.longitude); return no('país incoerente com a coordenada'); }
  const en = label(e, 'en'), pt = PT_NAMES[q] ?? forced?.name ?? label(e, 'pt');
  if (!en || !pt || /^Q\d+$/.test(en)) return no('sem nome');
  // Alfabetos não latinos não têm glifo na placa.
  if (/[^\u0000-\u024F\u1E00-\u1EFF‘’“”–—·ʻʼ]/u.test(pt + en)) return no('nome em outro alfabeto');
  const c = cityOf(e), cont = MIDDLE_EAST.has(hit.iso) ? 'ME' : CONT_FIX[hit.iso] ?? CONT[shapes.get(hit.iso).continent];
  if (!cont) return no('sem continente');
  const r = (v, d) => Math.round(v * 10 ** d) / 10 ** d;
  return { q, type, pt: tidyName(pt), en: tidyName(en), city: CITIES[q] ?? [tidyCity(label(c, 'pt')), tidyCity(label(c, 'en'))], iso: hit.iso, country: hit.c, cont, lat: r(g.latitude, 6), lon: r(g.longitude, 6), h: r(meters(e, 'P2048'), 1), len: r(Math.max(meters(e, 'P2043'), /bridge/.test(type) ? 0 : 0), 0), span: r(meters(e, 'P2787'), 0), mat: ids(e, 'P186').map((m) => MATERIAL[m]).find(Boolean) ?? '', links: f.links, must: !!forced };
}
const list = [...found.keys()].map(toEntry).filter(Boolean).sort((a, b) => b.must - a.must || b.links - a.links || (a.q < b.q ? -1 : 1));

// Seleção: relevância, com teto por tipologia e continente para não virar só igrejas europeias.
const contMax = { EU: 430, AS: 300, NA: 210, SA: 230, AF: 150, ME: 130, OC: 90 }, seen = new Set(), at = [], nCont = {}, nType = {}, pick = [];
function take(e, free) {
  const key = `${norm(e.pt)}|${norm(e.city[0])}`, key2 = `${norm(e.en)}|${norm(e.city[1])}`;
  if (seen.has(key) || seen.has(key2)) return no('mesmo nome e cidade');
  // Dois itens da mesma tipologia a menos de 30 m são quase sempre o mesmo lugar.
  if (!e.must && at.some((p) => p.type === e.type && Math.hypot((p.lat - e.lat) * 111195, (p.lon - e.lon) * 111195 * Math.cos((e.lat * Math.PI) / 180)) < 30)) return no('mesmo ponto');
  if (!free && ((nCont[e.cont] ?? 0) >= contMax[e.cont] || (nType[e.type] ?? 0) >= (['cathedral', 'church', 'palace', 'castle', 'fortress', 'mosque', 'ruins', 'museum'].includes(e.type) ? 85 : 60))) return no('teto da categoria');
  seen.add(key); seen.add(key2); at.push(e); nCont[e.cont] = (nCont[e.cont] ?? 0) + 1; nType[e.type] = (nType[e.type] ?? 0) + 1; pick.push(e); done.add(e.q);
}
// Primeiro os curados, depois uma cota mínima por tipologia e continente, por fim os mais relevantes.
const done = new Set(); list.filter((e) => e.must).forEach((e) => take(e, true));
for (const [by, min] of [['type', 26], ['cont', 70]]) for (const v of new Set(list.map((e) => e[by]))) for (const e of list) { if ((by === 'type' ? nType : nCont)[v] >= min) break; if (e[by] === v && !done.has(e.q)) take(e, by === 'type'); }
let br = pick.filter((e) => e.iso === 'BR').length; for (const e of list) if (e.iso === 'BR' && !done.has(e.q) && br < 80) { take(e, false); br++; }
for (const e of list) { if (pick.length >= TARGET) break; if (!done.has(e.q)) take(e, false); }
const slugs = new Set(), types = [...new Set(pick.map((e) => e.type))].sort(), isos = [...new Set(pick.map((e) => e.iso))].sort(), mats = ['', ...new Set(pick.map((e) => e.mat).filter(Boolean))];
const rows = pick.map((e) => {
  const m = MANAUS.find((x) => x.qid === e.q); let id = m?.id ?? slug(e.pt); if (!id || slugs.has(id)) id = `${id || 'local'}-${slug(e.city[0]) || e.iso.toLowerCase()}`; if (slugs.has(id)) id += `-${e.q.toLowerCase()}`; slugs.add(id);
  // [id, QID, pt, en ('' = igual), cidade pt, cidade en ('' = igual), país, tipologia, lat, lon, altura m, comprimento m, vão m, material]
  return [id, e.q, e.pt, e.en === e.pt ? '' : e.en, e.city[0], e.city[1] === e.city[0] ? '' : e.city[1], isos.indexOf(e.iso), types.indexOf(e.type), e.lat, e.lon, e.h, e.len, e.span, mats.indexOf(e.mat)];
});
const box = (iso) => { const b = [90, 180, -90, -180]; for (const p of shapes.get(iso).polys) for (const [x, y] of p[0]) { b[0] = Math.min(b[0], y); b[1] = Math.min(b[1], x); b[2] = Math.max(b[2], y); b[3] = Math.max(b[3], x); } return b.map((v) => Math.round(v * 100) / 100); };
const country = isos.map((iso) => { const e = pick.find((p) => p.iso === iso); return [iso, label(countries[e.country], 'pt'), label(countries[e.country], 'en'), e.cont, ...box(iso)]; });
writeFileSync(OUT, JSON.stringify({ source: 'Wikidata (CC0)', built: new Date().toISOString().slice(0, 10), types, materials: mats, countries: country, rows }).replace(/\],\[/g, '],\n['));
console.log(`\n${rows.length} destinos, ${isos.length} países`, nCont, nType, '\ndescartes:', reject, '\ncom altura', pick.filter((e) => e.h).length, 'com comprimento', pick.filter((e) => e.len).length, 'com material', pick.filter((e) => e.mat).length);
