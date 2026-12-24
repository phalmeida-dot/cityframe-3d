/** Busca de fotos livres. Só usa APIs públicas do Wikimedia (sem chave) e, se o usuário informar token, o Mapillary. */
export interface Photo {
  id: string; title: string; thumb: string; /** Versão de ~1000 px para seleção de cor, relevo e IA. */ image: string; width: number; height: number;
  author: string; license: string; licenseUrl: string; page: string; source: 'commons' | 'mapillary' | 'upload';
}
export type GetJson = (url: string) => Promise<any>;
export class PhotoError extends Error { constructor(public code: 'busy' | 'network' | 'token', message: string) { super(message); } }

const COMMONS = 'https://commons.wikimedia.org/w/api.php', WIKIDATA = 'https://www.wikidata.org/w/api.php';
const q = (base: string, p: Record<string, string | number>) => `${base}?${new URLSearchParams({ format: 'json', origin: '*', ...Object.fromEntries(Object.entries(p).map(([k, v]) => [k, String(v)])) })}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const BUSY = /too-busy|ratelimited|maxlag|readonly|internal_api_error/i;

/** Repete com espera crescente quando o Wikimedia responde "search too busy", limite de taxa ou erro 5xx. */
export async function withRetry(get: GetJson, url: string, tries = 4, waitMs = 700): Promise<any> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    if (i) await sleep(waitMs * 2 ** (i - 1) * (0.8 + Math.random() * 0.4));
    try {
      const j = await get(url);
      if (!j?.error) return j;
      last = new PhotoError(BUSY.test(j.error.code ?? '') ? 'busy' : 'network', String(j.error.info ?? j.error.code));
      if (!BUSY.test(j.error.code ?? '')) throw last;
    } catch (e) {
      last = e;
      const status = (e as { status?: number }).status;
      if ((e instanceof PhotoError && e.code !== 'busy') || (status && status < 500 && status !== 429)) throw e;
    }
  }
  throw last instanceof PhotoError ? last : new PhotoError('network', last instanceof Error ? last.message : String(last));
}

const plain = (h: string | undefined) => (h ?? '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const http = (u: string | undefined) => (u && /^(https?:)?\/\//.test(u) ? u.replace(/^\/\//, 'https://') : '');
const FREE = /^(cc[ -]?0|cc[ -]?by|public domain|pd\b|no restrictions|attribution|gfdl|fal\b|free art)/i;

/** Lê a resposta de prop=imageinfo; ignora o que não é foto ou não declara licença livre. */
export function parseCommons(json: any): Photo[] {
  const pages: any[] = Object.values(json?.query?.pages ?? {}), out: Photo[] = [];
  for (const p of pages.sort((a, b) => (a.index ?? 0) - (b.index ?? 0))) {
    const i = p.imageinfo?.[0], m = i?.extmetadata ?? {};
    if (!i?.thumburl || !/^image\/(jpeg|png|webp|tiff)$/.test(i.mime ?? 'image/jpeg')) continue;
    const license = plain(m.LicenseShortName?.value);
    if (!FREE.test(license)) continue;
    out.push({
      id: `c${p.pageid}`, title: String(p.title).replace(/^[^:]+:/, '').replace(/\.\w+$/, ''), thumb: i.width > 400 ? String(i.thumburl).replace('/960px-', '/330px-') : i.thumburl, image: i.thumburl, width: i.width, height: i.height,
      author: plain(m.Artist?.value) || plain(m.Credit?.value) || '?', license, licenseUrl: http(m.LicenseUrl?.value), page: http(i.descriptionurl), source: 'commons',
    });
  }
  return out;
}

const INFO = { prop: 'imageinfo', iiprop: 'url|extmetadata|size|mime', iiurlwidth: 960, iiextmetadatafilter: 'LicenseShortName|LicenseUrl|Artist|Credit' };
export const geoUrl = (lat: number, lon: number, radius: number) => q(COMMONS, { action: 'query', generator: 'geosearch', ggscoord: `${lat}|${lon}`, ggsradius: Math.max(10, Math.min(10000, Math.round(radius))), ggslimit: 40, ggsnamespace: 6, ...INFO });
export const categoryUrl = (cat: string) => q(COMMONS, { action: 'query', generator: 'categorymembers', gcmtitle: `Category:${cat}`, gcmtype: 'file', gcmlimit: 100, ...INFO });

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const wordsOf = (name: string) => fold(name).split(/[^a-z0-9]+/).filter((x) => x.length > 2 && !/^\d+$/.test(x));
const matches = (title: string, words: string[]) => words.filter((x) => fold(title).includes(x)).length;
/** Artigo próximo cujo nome combina com o do lugar. Sem nome parecido não há palpite: o vizinho mais perto costuma ser outra coisa. */
export function pickArticle(json: any, name: string): string | null {
  const words = wordsOf(name), pages: any[] = Object.values(json?.query?.pages ?? {}).filter((p: any) => p.pageprops?.wikibase_item) as any[];
  const best = pages.sort((a, b) => matches(b.title, words) - matches(a.title, words) || (a.index ?? 0) - (b.index ?? 0))[0];
  return best && matches(best.title, words) >= Math.max(1, words.length / 2) ? best.pageprops.wikibase_item : null;
}
const metersBetween = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => Math.hypot((a.lat - b.lat) * 111195, (a.lon - b.lon) * 111195 * Math.cos((a.lat * Math.PI) / 180));

export interface PhotoQuery { lat: number; lon: number; name: string; lang: 'pt' | 'en'; radiusM: number }
export interface PhotoResult { photos: Photo[]; category: string | null; errors: string[] }
/**
 * Categoria do Commons do lugar (Wikipédia → Wikidata) somada à busca por coordenada. O artigo é procurado pelo título e,
 * se não servir, entre os vizinhos; só vale se o Wikidata o situar perto dali. Uma falha não derruba a outra.
 */
export async function findPhotos(get: GetJson, o: PhotoQuery, waitMs = 700): Promise<PhotoResult> {
  const errors: string[] = [], err = (e: unknown) => { errors.push(e instanceof PhotoError ? `${e.code}: ${e.message}` : String(e)); return [] as Photo[]; };
  const wiki = `https://${o.lang}.wikipedia.org/w/api.php`, words = wordsOf(o.name);
  let category: string | null = null;
  const categoryOf = async (item: string | null): Promise<string | null> => {
    if (!item) return null;
    const c = (await withRetry(get, q(WIKIDATA, { action: 'wbgetentities', ids: item, props: 'claims' }), 4, waitMs))?.entities?.[item]?.claims, at = c?.P625?.[0]?.mainsnak?.datavalue?.value;
    if (at && metersBetween(o, { lat: at.latitude, lon: at.longitude }) > 5000) return null; // homônimo em outro lugar
    return c?.P373?.[0]?.mainsnak?.datavalue?.value ?? null;
  };
  const byCategory = async (): Promise<Photo[]> => {
    if (!words.length) return [];
    category = await categoryOf(pickArticle(await withRetry(get, q(wiki, { action: 'query', titles: o.name, redirects: 1, prop: 'pageprops', ppprop: 'wikibase_item' }), 4, waitMs), o.name))
      ?? await categoryOf(pickArticle(await withRetry(get, q(wiki, { action: 'query', generator: 'geosearch', ggscoord: `${o.lat}|${o.lon}`, ggsradius: 400, ggslimit: 12, prop: 'pageprops', ppprop: 'wikibase_item' }), 4, waitMs), o.name));
    return category ? parseCommons(await withRetry(get, categoryUrl(category), 4, waitMs)) : [];
  };
  const [a, b] = await Promise.all([byCategory().catch(err), withRetry(get, geoUrl(o.lat, o.lon, o.radiusM), 4, waitMs).then(parseCommons).catch(err)]);
  const all = [...words, ...(category ? wordsOf(category) : [])];
  // Nome do lugar no título sobe; interiores, placas, selos e fotos antigas, pouco úteis para forma e cor da fachada, descem.
  const rank = (p: Photo) => matches(p.title, all) - (/interior|inside|placa|cartaz|poster|stamp|selo|ticket|map\b|mapa|night|noturn|noite/i.test(p.title) ? 3 : 0) - (/\.tiff?/i.test(p.image) ? 2 : 0) - (/\b1[89]\d\d\b/.test(p.title) ? 2 : 0);
  const seen = new Set<string>(), photos = [...a, ...b].filter((p) => !seen.has(p.id) && seen.add(p.id)).map((p, i) => ({ p, i, r: rank(p) })).sort((x, y) => y.r - x.r || x.i - y.i).map((x) => x.p).slice(0, 100);
  if (!photos.length && errors.length) throw new PhotoError(errors.some((e) => e.startsWith('busy')) ? 'busy' : 'network', errors.join(' | '));
  return { photos, category, errors };
}

/** Mapillary: exige o token do próprio usuário; imagens CC BY-SA 4.0. */
export const mapillaryUrl = (token: string, lat: number, lon: number, radiusM: number) => {
  const dy = Math.min(radiusM, 400) / 111195, dx = dy / Math.cos((lat * Math.PI) / 180);
  return `https://graph.mapillary.com/images?${new URLSearchParams({ access_token: token, fields: 'id,thumb_256_url,thumb_1024_url,creator,captured_at,width,height', bbox: [lon - dx, lat - dy, lon + dx, lat + dy].map((v) => v.toFixed(6)).join(','), limit: '40' })}`;
};
export function parseMapillary(json: any): Photo[] {
  return (Array.isArray(json?.data) ? json.data : []).filter((d: any) => d.id && d.thumb_1024_url).map((d: any): Photo => ({
    id: `m${d.id}`, title: d.captured_at ? new Date(d.captured_at).toISOString().slice(0, 10) : String(d.id), thumb: d.thumb_256_url ?? d.thumb_1024_url, image: d.thumb_1024_url, width: d.width ?? 1024, height: d.height ?? 768,
    author: d.creator?.username ?? '?', license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/', page: `https://www.mapillary.com/app/?pKey=${encodeURIComponent(d.id)}`, source: 'mapillary',
  }));
}
/** Nunca repassa a mensagem crua: o erro do Mapillary pode ecoar a URL com o token. */
export async function findMapillary(get: GetJson, token: string, lat: number, lon: number, radiusM: number): Promise<Photo[]> {
  let j: any;
  try { j = await get(mapillaryUrl(token, lat, lon, radiusM)); } catch (e) {
    const s = (e as { status?: number }).status;
    throw new PhotoError(s && [400, 401, 403, 500].includes(s) ? 'token' : 'network', s ? `HTTP ${s}` : 'Mapillary');
  }
  if (j?.error) throw new PhotoError('token', `Mapillary ${j.error.code ?? ''}`);
  return parseMapillary(j);
}
