import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { CONTINENTS, designOf, FEATURED, filterCatalog, loadCatalog, type Continent, type Destination } from '../core/catalog';
import { CATEGORIES, categoryOf, TYPOLOGIES, type Category, type Typology } from '../core/monument/design';
import { placeDestination, type PlacedDesign } from '../core/monument/dedicated';
import { CATEGORY_LABEL, CONTINENT_LABEL, TYPE_LABEL } from './catalogLabels';
import type { Lang, Tr } from './i18n';

export interface CatalogPick { place: PlacedDesign; name: string; areaM: number }
const ROW = 46, EXTRA = 6;

/** Catálogo de destinos: busca instantânea, filtros e lista virtualizada (só as linhas visíveis existem no DOM). */
export default function CatalogPanel({ t, lang, selected, onPick }: { t: Tr; lang: Lang; selected: string | null; onPick(p: CatalogPick): void }) {
  const [all, setAll] = useState<Destination[] | null>(null), [failed, setFailed] = useState(false), [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState(''), [continent, setContinent] = useState<Continent | ''>(''), [country, setCountry] = useState(''), [kind, setKind] = useState('');
  const [top, setTop] = useState(0), box = useRef<HTMLDivElement>(null), [boxH, setBoxH] = useState(280), L = lang === 'pt' ? 0 : 1, q = useDeferredValue(query);
  useEffect(() => { let on = true; setFailed(false); loadCatalog().then((l) => on && setAll(l), () => on && setFailed(true)); return () => { on = false; }; }, [attempt]);
  useEffect(() => { if (!box.current) return; const ro = new ResizeObserver(([e]) => setBoxH(e.contentRect.height)); ro.observe(box.current); return () => ro.disconnect(); }, [!all]);

  const countries = useMemo(() => {
    const m = new Map<string, string>();
    for (const d of all ?? []) if (!continent || d.continent === continent) m.set(d.country, d.countryName[lang]);
    return [...m].sort((a, b) => a[1].localeCompare(b[1], lang));
  }, [all, continent, lang]);
  const list = useMemo(() => {
    const [k, v] = kind.split(':');
    return all ? filterCatalog(all, { query: q, continent, country, category: k === 'c' ? (v as Category) : '', type: k === 't' ? (v as Typology) : '' }) : [];
  }, [all, q, continent, country, kind]);
  useEffect(() => { box.current?.scrollTo(0, 0); setTop(0); }, [list]);

  const n = (v: number) => v.toLocaleString(lang === 'pt' ? 'pt-BR' : 'en');
  const pick = (d: Destination) => onPick({ place: placeDestination(d, designOf(d), lang), name: d.name[lang], areaM: d.areaM });
  if (failed) return <p className="hint" role="alert">{t('catError')} <button className="link" onClick={() => setAttempt((a) => a + 1)}>{t('retry')}</button></p>;
  if (!all) return <p className="hint" role="status">{t('catLoading')}</p>;

  const from = Math.max(0, Math.floor(top / ROW) - EXTRA), shown = list.slice(from, from + Math.ceil(boxH / ROW) + 2 * EXTRA), filtered = list.length !== all.length;
  return (
    <div className="catalog" data-testid="catalog">
      <p className="count" role="status" data-testid="catalog-count">{t(filtered ? 'catSome' : 'catAll', { a: n(list.length), n: n(all.length) })}</p>
      <div className="featured" role="group" aria-label={t('catManaus')}><h3>{t('catManaus')}</h3>
        {FEATURED.map((id) => all.find((d) => d.id === id)).map((d) => d && <button key={d.id} data-testid={`featured-${d.id}`} aria-pressed={selected === d.id} onClick={() => pick(d)}>{d.id === 'mercado-adolpho-lisboa' ? 'Mercado Adolpho Lisboa' : d.name[lang]}</button>)}</div>
      <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('catSearch')} aria-label={t('catSearch')} data-testid="catalog-search" />
      <div className="filters">
        <select value={continent} aria-label={t('catContinent')} data-testid="catalog-continent" onChange={(e) => { setContinent(e.target.value as Continent | ''); setCountry(''); }}><option value="">{t('catContinent')}</option>{CONTINENTS.map((c) => <option key={c} value={c}>{CONTINENT_LABEL[c][L]}</option>)}</select>
        <select value={country} aria-label={t('catCountry')} data-testid="catalog-country" onChange={(e) => setCountry(e.target.value)}><option value="">{t('catCountry')}</option>{countries.map(([c, name]) => <option key={c} value={c}>{name}</option>)}</select>
        <select value={kind} aria-label={t('catType')} data-testid="catalog-type" onChange={(e) => setKind(e.target.value)}><option value="">{t('catType')}</option>
          {CATEGORIES.map((c) => { const ts = TYPOLOGIES.filter((x) => categoryOf(x) === c); return <optgroup key={c} label={CATEGORY_LABEL[c][L]}>{ts.length > 1 && <option value={`c:${c}`}>{CATEGORY_LABEL[c][L]}</option>}{ts.map((x) => <option key={x} value={`t:${x}`}>{TYPE_LABEL[x][L]}</option>)}</optgroup>; })}</select>
      </div>
      <div className="rows" ref={box} onScroll={(e) => setTop(e.currentTarget.scrollTop)}>
        {list.length ? <ul style={{ height: list.length * ROW }}>{shown.map((d, i) => (
          <li key={d.id} style={{ top: (from + i) * ROW, height: ROW }} aria-setsize={list.length} aria-posinset={from + i + 1}>
            <button data-testid="catalog-item" data-id={d.id} aria-pressed={selected === d.id} onClick={() => pick(d)}><b>{d.name[lang]}</b><small>{[d.city[lang], d.countryName[lang]].filter(Boolean).join(', ')} · {TYPE_LABEL[d.type][L]}</small></button></li>))}</ul>
          : <p className="hint">{t('catNone')}</p>}
      </div>
    </div>
  );
}
