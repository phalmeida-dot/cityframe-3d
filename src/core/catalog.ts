import { categoryOf, designFor, type Category, type Design, type Typology } from './monument/design';

export type Continent = 'SA' | 'NA' | 'EU' | 'AS' | 'AF' | 'OC' | 'ME';
export const CONTINENTS: Continent[] = ['SA', 'NA', 'EU', 'AS', 'ME', 'AF', 'OC'];
type Two = { pt: string; en: string };
export interface Destination {
  id: string; qid: string; name: Two; city: Two; country: string; countryName: Two; continent: Continent; type: Typology; category: Category;
  lat: number; lon: number; /** Medidas declaradas no Wikidata (0 = sem dado). */ heightM: number; lengthM: number; spanM: number; material: string;
  /** Largura de área sugerida para o modelo com entorno (m). */ areaM: number; key: string;
}
/** Formato compacto gravado por tools/build-catalog.mjs. */
export interface RawCatalog { source: string; built: string; types: string[]; materials: string[]; countries: (string | number)[][]; rows: (string | number)[][] }

export const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[ıİ]/g, 'i').replace(/[øØ]/g, 'o').replace(/[łŁ]/g, 'l').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** Destaques, na ordem em que aparecem. */
export const FEATURED = ['teatro-amazonas', 'ponte-rio-negro', 'mercado-adolpho-lisboa'];
/** Medidas do contorno para enquadrar: o monumento ocupa cerca de 40% da largura. */
export const areaFor = (g: Pick<Design, 'l' | 'b' | 'h' | 'type'>) => { const m = Math.max(g.l, g.b), k = g.type.endsWith('bridge') ? 1.5 : 2.6; return Math.round(Math.min(4000, Math.max(200, m * k, g.h * 1.6)) / 20) * 20; };

export function decodeCatalog(c: RawCatalog): Destination[] {
  return c.rows.map((r) => {
    const [id, qid, pt, en, cpt, cen, ci, ti, lat, lon, heightM, lengthM, spanM, mi] = r as [string, string, string, string, string, string, number, number, number, number, number, number, number, number], k = c.countries[ci];
    const type = c.types[ti] as Typology, d = { id, qid, name: { pt, en: en || pt }, city: { pt: cpt, en: cen || cpt }, country: String(k[0]), countryName: { pt: String(k[1]), en: String(k[2]) }, continent: k[3] as Continent, type, category: categoryOf(type), lat, lon, heightM, lengthM, spanM, material: c.materials[mi], areaM: 0, key: '' };
    d.areaM = id === 'teatro-amazonas' ? 240 : id === 'mercado-adolpho-lisboa' ? 260 : areaFor(designOf(d));
    d.key = ` ${normalize([pt, en, cpt, cen, k[1], k[2]].join(' '))}`;
    return d;
  });
}
export const designOf = (d: Destination): Design => designFor({ qid: d.qid, type: d.type, name: `${d.name.pt} ${d.name.en}`, country: d.country, continent: d.continent, material: d.material, heightM: d.heightM, lengthM: d.lengthM, spanM: d.spanM });

let cache: Promise<Destination[]> | null = null;
/** Carregado sob demanda: o JSON fica num pacote próprio, fora do carregamento inicial. */
export function loadCatalog(): Promise<Destination[]> {
  cache ??= import('../data/catalog.json').then((m) => decodeCatalog((m.default ?? m) as unknown as RawCatalog)).catch((e) => { cache = null; throw e; });
  return cache;
}

export interface CatalogFilter { query?: string; continent?: Continent | ''; country?: string; category?: Category | ''; type?: Typology | '' }
/** Busca sem acento por nome, cidade ou país: todas as palavras precisam iniciar alguma palavra do destino. */
export function filterCatalog(list: Destination[], f: CatalogFilter): Destination[] {
  const words = normalize(f.query ?? '').split(' ').filter(Boolean), whole = normalize(f.query ?? '');
  const out = list.filter((d) => (!f.continent || d.continent === f.continent) && (!f.country || d.country === f.country) && (!f.category || d.category === f.category) && (!f.type || d.type === f.type) && words.every((w) => d.key.includes(` ${w}`)));
  if (!words.length) { const top = (d: Destination) => { const i = FEATURED.indexOf(d.id); return i < 0 ? 99 : i; }; return out.map((d, i) => [d, i] as const).sort((a, b) => top(a[0]) - top(b[0]) || a[1] - b[1]).map(([d]) => d); }
  const score = (d: Destination) => { const n = [normalize(d.name.pt), normalize(d.name.en)]; return n.includes(whole) ? 0 : n.some((x) => x.startsWith(whole)) ? 1 : n.some((x) => words.every((w) => ` ${x}`.includes(` ${w}`))) ? 2 : 3; };
  return out.map((d, i) => [d, score(d), i] as const).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(([d]) => d);
}
