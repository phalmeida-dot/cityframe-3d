import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildingColors, deltaE, parseColor, reduceColors, toRgb } from '../src/core/colors';
import { projector } from '../src/core/geo';
import { extractFeatures, parseOsmXml } from '../src/core/osm';
import { extractPalette } from '../src/core/palette';
import { findMapillary, findPhotos, parseCommons, parseMapillary, PhotoError, withRetry } from '../src/core/photos';

describe('cores do OSM', () => {
  it.each([
    ['#abc', '#aabbcc'], ['#A1B2C3', '#a1b2c3'], ['a1b2c3', '#a1b2c3'], ['#11223344', '#112233'], ['rgb(255, 128, 0)', '#ff8000'], ['sand', '#d8c69a'], ['White', '#ffffff'], ['light_grey', '#d3d3d3'], ['light gray', '#d3d3d3'],
    ['grey', '#808080'], ['dark-red', '#8b0000'], ['terracotta', '#c8694b'], ['beige', '#f5f5dc'], ['red;white', '#ff0000'], ['amarelo', '#f2cf4a'], ['weiß', '#ffffff'], ['rosso', '#d0312d'], ['brown', '#a52a2a'], ['pink', '#ffc0cb'],
  ])('%s → %s', (a, b) => expect(parseColor(a)).toBe(b));
  it('deriva claro/escuro e recusa o que não é cor', () => {
    expect(toRgb(parseColor('dark_terracotta')!)[0]).toBeLessThan(toRgb(parseColor('terracotta')!)[0]);
    for (const v of ['', undefined, 'multi', 'yes', '#12', '#ggg', 'add', 'bad', '12']) expect(parseColor(v)).toBeNull();
  });
  it('cor vence material; a parte herda do contorno só o que lhe falta', () => {
    expect(buildingColors({ 'building:colour': 'sand', 'building:material': 'brick', 'roof:material': 'roof_tiles' })).toEqual({ wall: '#d8c69a', roof: '#b5583c' });
    expect(buildingColors({ 'building:colour': 'nada', 'building:material': 'brick' }).wall).toBe('#a5553f');
    expect(buildingColors({ 'roof:colour': 'red' }, { 'building:colour': 'sand', 'roof:colour': 'sand' })).toEqual({ wall: '#d8c69a', roof: '#ff0000' });
    expect(buildingColors({ building: 'yes' })).toEqual({ wall: null, roof: null });
  });
  it('reduz a paleta: funde tons próximos e respeita o limite', () => {
    const m = reduceColors(new Map([['#ff0000', 100], ['#fa0505', 5], ['#0000ff', 50], ['#00ff00', 1], ['#f1e6d0', 90]]), 2, '#f1e6d2');
    expect(m.get('#fa0505')).toBe('#ff0000'); expect(m.get('#f1e6d0')).toBe('#f1e6d2');
    expect(new Set(m.values()).size).toBeLessThanOrEqual(3);
    expect(deltaE('#ffffff', '#000000')).toBeCloseTo(100, 0);
  });
  // Resposta real da API do OSM guardada na pesquisa; fora do repositório, então o teste só roda onde ela existe.
  const real = '../pesquisa-v2/coliseu.json';
  it.runIf(existsSync(real))('Coliseu real traz building:colour=sand', () => {
    const tags = [...parseOsmXml(readFileSync(real, 'utf8')).relations.values()].map((r) => r.tags).filter((t) => t['building:colour'] === 'sand');
    expect(tags.length).toBeGreaterThan(0);
    expect(buildingColors(tags[0]).wall).toBe('#d8c69a');
  });
  it('parque ou praça com nome é guardado como largo', () => {
    const x = '<osm><node id="1" lat="0" lon="0"/><node id="2" lat="0" lon="0.001"/><node id="3" lat="0.001" lon="0.001"/><way id="9"><nd ref="1"/><nd ref="2"/><nd ref="3"/><nd ref="1"/><tag k="leisure" v="park"/><tag k="name" v="Praça X"/></way></osm>';
    const f = extractFeatures(parseOsmXml(x), projector(0, 0), 200, 200);
    expect(f.squares).toHaveLength(1); expect(f.green).toHaveLength(1);
  });
});

describe('paleta por região', () => {
  const img = (list: [number, number, number, number][]) => Uint8ClampedArray.from(list.flatMap(([r, g, b, n]) => Array.from({ length: n }, (_, i) => [r + (i % 3), g, b, 255]).flat()));
  it('separa as cores dominantes, ordena por área e é determinística', () => {
    const d = img([[211, 140, 134, 600], [236, 227, 221, 300], [60, 140, 80, 100]]), p = extractPalette(d, 5);
    expect(p[0].share).toBeCloseTo(0.6, 1);
    expect(deltaE(p[0].color, '#d38c86')).toBeLessThan(3);
    expect(p.some((s) => deltaE(s.color, '#3c8c50') < 4)).toBe(true);
    expect(extractPalette(d, 5)).toEqual(p);
  });
  it('região lisa dá uma cor; transparente não dá nenhuma', () => {
    expect(extractPalette(img([[10, 20, 30, 50]]), 6)).toHaveLength(1);
    expect(extractPalette(new Uint8ClampedArray(40), 6)).toEqual([]);
  });
});

const page = (id: number, over: Record<string, unknown> = {}, meta: Record<string, string> = {}) => ({ pageid: id, title: `File:Foto ${id}.jpg`, imageinfo: [{ thumburl: `https://thumb.wikimedia.org/${id}.jpg`, width: 10, height: 10, mime: 'image/jpeg', descriptionurl: `https://commons.wikimedia.org/wiki/File:${id}`, extmetadata: Object.fromEntries(Object.entries({ LicenseShortName: 'CC BY-SA 4.0', Artist: '<a href="x">Ana &amp; Cia</a>', ...meta }).map(([k, v]) => [k, { value: v }])), ...over }] });
const pages = (...p: ReturnType<typeof page>[]) => ({ query: { pages: Object.fromEntries(p.map((x) => [x.pageid, x])) } });
const busy = { error: { code: 'cirrussearch-too-busy-error', info: 'Search is currently too busy.' } };

describe('fotos livres', () => {
  it('lê autor e licença e descarta o que não é livre ou não é foto', () => {
    const p = parseCommons(pages(page(1), page(2, {}, { LicenseShortName: 'Fair use' }), page(3, { mime: 'application/pdf' }), page(4, {}, { LicenseShortName: 'Public domain' })));
    expect(p.map((x) => x.id)).toEqual(['c1', 'c4']);
    expect(p[0]).toMatchObject({ author: 'Ana & Cia', license: 'CC BY-SA 4.0', title: 'Foto 1' });
  });
  it('link com esquema perigoso na licença é descartado', () => expect(parseCommons(pages(page(1, {}, { LicenseUrl: 'javascript:alert(1)' })))[0].licenseUrl).toBe(''));
  it('"search too busy" é repetido até responder; erro definitivo não', async () => {
    let n = 0;
    expect(await withRetry(async () => (++n < 3 ? busy : { ok: 1 }), 'u', 4, 1)).toEqual({ ok: 1 });
    expect(n).toBe(3);
    n = 0;
    await expect(withRetry(async () => { n++; return { error: { code: 'badvalue', info: 'x' } }; }, 'u', 4, 1)).rejects.toThrow('x');
    expect(n).toBe(1);
    await expect(withRetry(async () => busy, 'u', 2, 1)).rejects.toMatchObject({ code: 'busy' });
  });
  const entity = (id: string, cat: string, lat: number, lon: number) => ({ entities: { [id]: { claims: { P373: [{ mainsnak: { datavalue: { value: cat } } }], P625: [{ mainsnak: { datavalue: { value: { latitude: lat, longitude: lon } } } }] } } } });
  const art = (index: number, title: string, item: string) => ({ index, title, pageprops: { wikibase_item: item } });
  const at = { lat: -3.13, lon: -60.02, name: 'Teatro Amazonas', lang: 'pt' as const, radiusM: 200 };
  it('acha a categoria pelo título do artigo, soma a busca por coordenada sem repetir e ordena por relevância', async () => {
    const r = await findPhotos(async (u) => {
      if (u.includes('titles=')) return { query: { pages: { b: art(0, 'Teatro Amazonas', 'Q1434444') } } };
      if (u.includes('wikidata.org')) return entity('Q1434444', 'Teatro Amazonas', -3.1302, -60.0234);
      return u.includes('categorymembers') ? pages(page(1), { ...page(2), title: 'File:Teatro Amazonas frente.jpg' }) : pages(page(2), page(3));
    }, at, 1);
    expect(r.category).toBe('Teatro Amazonas');
    expect(r.photos.map((p) => p.id)).toEqual(['c2', 'c1', 'c3']);
  });
  it('homônimo distante e vizinho de outro nome não emprestam a categoria', async () => {
    const r = await findPhotos(async (u) => {
      if (u.includes('titles=')) return { query: { pages: { b: art(0, 'Teatro Amazonas', 'Q1') } } };
      if (u.includes('wikidata.org')) return entity('Q1', 'Outro teatro', 48, 2);
      if (u.includes('wikipedia.org')) return { query: { pages: { a: art(-1, 'Avenida Eduardo Ribeiro', 'Q2') } } };
      return u.includes('categorymembers') ? pages(page(9)) : pages(page(3));
    }, at, 1);
    expect(r.category).toBeNull(); expect(r.photos.map((p) => p.id)).toEqual(['c3']);
  });
  it('uma fonte fora do ar não derruba a outra; as duas fora dão erro claro', async () => {
    const o = { lat: 0, lon: 0, name: 'Casa', lang: 'en' as const, radiusM: 100 };
    const r = await findPhotos(async (u) => { if (u.includes('wikipedia')) throw new Error('fora'); return pages(page(7)); }, o, 1);
    expect(r.photos).toHaveLength(1); expect(r.errors).toHaveLength(1);
    await expect(findPhotos(async () => busy, o, 1)).rejects.toMatchObject({ code: 'busy' });
  });
  it('Mapillary: converte a resposta e nunca expõe o token no erro', async () => {
    expect(parseMapillary({ data: [{ id: '1', thumb_1024_url: 'https://x/1', creator: { username: 'bia' } }, { id: '2' }] })).toMatchObject([{ id: 'm1', author: 'bia', license: 'CC BY-SA 4.0' }]);
    const e = await findMapillary(async (u) => { throw Object.assign(new Error(u), { status: 401 }); }, 'SEGREDO', 0, 0, 100).catch((x) => x);
    expect(e).toBeInstanceOf(PhotoError); expect(e.code).toBe('token'); expect(String(e.message)).not.toContain('SEGREDO');
  });
});
