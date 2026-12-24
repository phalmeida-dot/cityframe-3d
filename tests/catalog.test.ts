import { beforeAll, describe, expect, it } from 'vitest';
import raw from '../src/data/catalog.json';
import { CONTINENTS, designOf, FEATURED, filterCatalog, loadCatalog, normalize, type Destination, type RawCatalog } from '../src/core/catalog';
import { DEDICATED, placeDestination } from '../src/core/monument/dedicated';
import { TYPOLOGIES } from '../src/core/monument/design';
import { validateConfig } from '../src/core/config';
import { DEFAULT_CONFIG } from '../src/core/types';

let list: Destination[];
beforeAll(async () => { list = await loadCatalog(); });
const repeated = (keys: string[]) => keys.filter((k, i) => keys.indexOf(k) !== i);

describe('catálogo de destinos', () => {
  it('tem pelo menos 1.000 destinos únicos por id, QID e nome + cidade', () => {
    expect(list.length).toBeGreaterThanOrEqual(1000);
    expect(repeated(list.map((d) => d.id))).toEqual([]);
    expect(repeated(list.map((d) => d.qid))).toEqual([]);
    expect(repeated(list.map((d) => `${normalize(d.name.pt)}|${normalize(d.city.pt)}|${d.country}`))).toEqual([]);
    expect(list.filter((d) => !/^Q\d+$/.test(d.qid) || !/^[a-z0-9-]+$/.test(d.id) || !d.name.pt || !d.name.en || !d.city.pt)).toEqual([]);
  });
  it('coordenadas válidas e dentro da caixa do próprio país', () => {
    const box = new Map((raw as unknown as RawCatalog).countries.map((c) => [c[0], c.slice(4).map(Number)]));
    const out = list.filter((d) => {
      const [s, w, n, e] = box.get(d.country)!, m = 0.3; // folga para ilhas e costa
      const lonOk = w <= e ? d.lon >= w - m && d.lon <= e + m : d.lon >= w - m || d.lon <= e + m;
      return !(Math.abs(d.lat) <= 85 && Math.abs(d.lon) <= 180 && !(d.lat === 0 && d.lon === 0) && d.lat >= s - m && d.lat <= n + m && lonOk);
    });
    expect(out.map((d) => `${d.id} ${d.country} ${d.lat},${d.lon}`)).toEqual([]);
  });
  it('cobre os sete blocos de continente e todas as tipologias', () => {
    for (const c of CONTINENTS) expect(list.filter((d) => d.continent === c).length, c).toBeGreaterThanOrEqual(50);
    for (const t of TYPOLOGIES) expect(list.some((d) => d.type === t), t).toBe(true);
  });
  it('traz os marcos de Manaus, no topo da lista', () => {
    expect(filterCatalog(list, {}).slice(0, 3).map((d) => d.id)).toEqual(FEATURED);
    for (const k of DEDICATED) {
      const d = list.find((x) => x.id === k.id)!;
      expect(Math.hypot(d.lat - k.lat, d.lon - k.lon) * 111, k.id).toBeLessThan(2); // km; a ponte tem 3,6 km
      expect(placeDestination(d, designOf(d)).design.dedicated).toBeTruthy();
    }
  });
  it('busca sem acento por nome, cidade e país, e combina os filtros', () => {
    const ids = (query: string) => filterCatalog(list, { query }).map((d) => d.id);
    expect(ids('MERCADO adolpho')[0]).toBe('mercado-adolpho-lisboa'); expect(ids('manaus')).toEqual(expect.arrayContaining(['teatro-amazonas']));
    expect(ids('Índia')).toEqual(ids('india')); expect(ids('taj mahal')[0]).toBe('taj-mahal'); expect(ids('zzzz')).toEqual([]);
    const br = filterCatalog(list, { continent: 'SA', country: 'BR', type: 'theatre' });
    expect(br.length).toBeGreaterThan(0); expect(br.every((d) => d.country === 'BR' && d.type === 'theatre')).toBe(true);
    expect(filterCatalog(list, { continent: 'EU', country: 'BR' })).toEqual([]);
  });
  it('todo destino vira uma configuração válida, com projeto determinístico', () => {
    const bad = list.filter((d) => {
      const g = designOf(d), c = { ...DEFAULT_CONFIG, name: d.name.pt, plaqueText: d.name.pt, lat: d.lat, lon: d.lon, areaM: d.areaM, destination: placeDestination(d, g) };
      return [g.h, g.l, g.b].some((v) => !(v > 0 && v < 5000)) || Object.values(g.palette).some((x) => !/^#[0-9a-f]{6}$/i.test(x!)) || validateConfig(c).length || validateConfig({ ...c, solo: true }).length || JSON.stringify(g) !== JSON.stringify(designOf(d));
    });
    expect(bad.map((d) => d.id)).toEqual([]);
  });
});
