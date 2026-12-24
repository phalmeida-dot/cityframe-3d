import { useEffect, useRef, useState } from 'react';
import { deltaE } from '../core/colors';
import type { LayerResult } from '../core/pipeline';
import { extractPalette, type Swatch } from '../core/palette';
import { findMapillary, findPhotos, PhotoError, type Photo } from '../core/photos';
import type { ModelConfig } from '../core/types';
import type { Lang, Tr } from './i18n';
import { FULL, fromFiles, getJson, pixels, secrets, type Region } from './images';
import { legendName } from './labels';
import { Credit, KeyField, RegionPhoto, Thumbs } from './PhotoTools';

export interface PhotoState { list: Photo[]; current: Photo | null; region: Region }
interface Props {
  active: boolean; t: Tr; lang: Lang; cfg: ModelConfig; photos: PhotoState; setPhotos: (f: (s: PhotoState) => PhotoState) => void;
  layers: LayerResult[]; colors: Record<string, string>; setColors: (c: Record<string, string>) => void;
}

export default function RefPanel({ active, t, lang, cfg, photos, setPhotos, layers, colors, setColors }: Props) {
  const [status, setStatus] = useState<{ kind: 'idle' | 'busy' | 'error' | 'done'; msg?: string }>({ kind: 'idle' }), [token, setToken] = useState(() => secrets.get('mapillary'));
  const [palette, setPalette] = useState<Swatch[]>([]), [pick, setPick] = useState<string | null>(null), [palErr, setPalErr] = useState(false);
  const doneFor = useRef(''), run = useRef(0), place = `${cfg.lat.toFixed(4)},${cfg.lon.toFixed(4)}`;
  const add = (list: Photo[], replace: boolean) => setPhotos((s) => {
    const keep = replace ? s.list.filter((p) => p.source === 'upload') : s.list, ids = new Set(keep.map((p) => p.id)), next = [...keep, ...list.filter((p) => !ids.has(p.id))];
    return { ...s, list: next, current: s.current && next.some((p) => p.id === s.current!.id) ? s.current : null };
  });

  async function search() {
    const id = ++run.current;
    doneFor.current = place;
    setStatus({ kind: 'busy' });
    try {
      const r = await findPhotos(getJson, { lat: cfg.lat, lon: cfg.lon, name: cfg.name, lang, radiusM: Math.min(1000, Math.max(150, cfg.areaM / 2)) });
      if (id !== run.current) return;
      add(r.photos, true);
      setStatus({ kind: 'done', msg: r.photos.length ? t('photosFound', { n: r.photos.length }) : t('photosNone') });
    } catch (e) { if (id === run.current) { add([], true); setStatus({ kind: 'error', msg: t(e instanceof PhotoError && e.code === 'busy' ? 'photosBusy' : 'photosError') }); } }
  }
  // Busca sozinha ao abrir o painel ou quando o lugar muda; a espera evita disparos ao arrastar o marcador.
  useEffect(() => {
    if (!active || doneFor.current === place) return;
    const h = setTimeout(search, 500);
    return () => clearTimeout(h);
  }, [active, place]);

  async function mapillary() {
    const id = ++run.current;
    setStatus({ kind: 'busy' });
    try { const r = await findMapillary(getJson, token, cfg.lat, cfg.lon, cfg.areaM / 2); if (id !== run.current) return; add(r, false); setStatus({ kind: 'done', msg: r.length ? t('photosFound', { n: r.length }) : t('photosNone') }); }
    catch (e) { if (id === run.current) setStatus({ kind: 'error', msg: t(e instanceof PhotoError && e.code === 'token' ? 'mapillaryToken' : 'photosError') }); }
  }

  const cur = photos.current, reg = photos.region;
  useEffect(() => {
    if (!cur) { setPalette([]); return; }
    let live = true;
    setPalErr(false);
    pixels(cur, reg, 220).then((d) => { if (live) { setPalette(extractPalette(d.data, 6)); setPick(null); } }, () => { if (live) { setPalette([]); setPalErr(true); } });
    return () => { live = false; };
  }, [cur, reg]);

  /** Cada cor extraída vai para a peça do monumento com o tom mais parecido, sem repetir. */
  function auto() {
    const parts = layers.filter((l) => l.id === 'monument'), next = { ...colors }, used = new Set<string>();
    const pairs = parts.flatMap((l) => palette.map((s) => ({ key: l.key, c: s.color, d: deltaE(l.color, s.color) }))).sort((a, b) => a.d - b.d);
    for (const p of pairs) if (p.d < 38 && !used.has(p.key) && !used.has(p.c)) { next[p.key] = p.c; used.add(p.key); used.add(p.c); }
    setColors(next);
  }

  return <>
    <section className="sec"><h2>{t('refT')}</h2>
      <p className="hint">{t('refRights')}</p>
      <div className="row">
        <button type="button" onClick={search} disabled={status.kind === 'busy'} data-testid="photos-search">{t(status.kind === 'busy' ? 'photosSearching' : 'photosSearch')}</button>
        <label className="upload">{t('upload')}<input type="file" accept="image/*" multiple data-testid="photo-upload" onChange={(e) => {
          const up = fromFiles(e.target.files ?? [], t('you'), t('ownPhoto')); e.target.value = '';
          if (up.length) setPhotos((s) => ({ list: [...up, ...s.list], current: up[0], region: FULL }));
        }} /></label>
      </div>
      {status.msg && <p className={status.kind === 'error' ? 'bad' : 'hint'} role="status" data-testid="photos-status">{status.msg}</p>}
      {photos.list.length > 0 && <Thumbs photos={photos.list} picked={cur ? [cur.id] : []} label={t('refT')} onPick={(p) => setPhotos((s) => ({ ...s, current: p, region: FULL }))} />}
      <details><summary>{t('mapillaryT')}</summary><p className="hint">{t('mapillaryHint')}</p>
        <KeyField kind="mapillary" label={t('mapillaryKey')} t={t} value={token} onChange={setToken} />
        <button type="button" disabled={!token || status.kind === 'busy'} onClick={mapillary}>{t('mapillaryGo')}</button></details>
    </section>
    {cur && <section className="sec"><h2>{t('paletteT')}</h2>
      <RegionPhoto p={cur} region={reg} t={t} onRegion={(r) => setPhotos((s) => ({ ...s, region: r }))} />
      <Credit p={cur} t={t} />
      <p className="hint">{t('regionHint')} <button type="button" className="link" onClick={() => setPhotos((s) => ({ ...s, region: FULL }))}>{t('wholePhoto')}</button></p>
      {palErr && <p className="bad">{t('photoRead')}</p>}
      <div className="swatches" data-testid="palette">{palette.map((s) => <button type="button" key={s.color} aria-pressed={pick === s.color} aria-label={`${s.color} ${Math.round(s.share * 100)}%`} title={`${s.color} · ${Math.round(s.share * 100)}%`} style={{ background: s.color }} onClick={() => setPick(pick === s.color ? null : s.color)} />)}</div>
      {palette.length > 0 && layers.some((l) => l.id === 'monument') && <button type="button" onClick={auto} data-testid="palette-auto">{t('paletteAuto')}</button>}
    </section>}
    <section className="sec"><h2>{t('partColors')}</h2>
      {layers.length ? <><p className="hint">{t(pick ? 'pickPart' : 'partHint')}</p>
        <ul className="parts" data-testid="part-colors">{layers.slice().reverse().map((l) => { const c = colors[l.key] ?? l.color; return <li key={l.key}>
          <input type="color" value={c} aria-label={legendName(l, t)} onChange={(e) => setColors({ ...colors, [l.key]: e.target.value })} /><span>{legendName(l, t)}</span>
          {pick && <button type="button" onClick={() => setColors({ ...colors, [l.key]: pick })}><i style={{ background: pick }} />{t('apply')}</button>}
          {colors[l.key] && !pick && <button type="button" onClick={() => { const n = { ...colors }; delete n[l.key]; setColors(n); }}>{t('undo')}</button>}</li>; })}</ul>
        {Object.keys(colors).length > 0 && <button type="button" onClick={() => setColors({})}>{t('resetColors')}</button>}</> : <p className="hint">{t('partEmpty')}</p>}
    </section>
  </>;
}
