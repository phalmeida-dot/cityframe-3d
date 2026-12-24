import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { validateConfig } from '../core/config';
import { projector } from '../core/geo';
import type { ModelResult } from '../core/pipeline';
import { PRESETS } from '../core/presets';
import type { DepthMap, ReliefOptions, ReliefResult } from '../core/relief';
import { DEFAULT_CONFIG, type ModelConfig, type ProfileId } from '../core/types';
import { APP_VERSION } from '../version';
import type { ExportFormat, FromWorker, Target, ToWorker } from '../worker/protocol';
import AiPanel from './AiPanel';
import type { CatalogPick } from './CatalogPanel';
import { translator, type Key, type Lang } from './i18n';
import { FULL } from './images';
import { legendName, partName } from './labels';
import RefPanel, { type PhotoState } from './RefPanel';
import ReliefPanel from './ReliefPanel';
import type { View } from './Preview3D';
import { searchPlaces, type Place } from './search';

const CatalogPanel = lazy(() => import('./CatalogPanel'));
const MapPanel = lazy(() => import('./MapPanel'));
const Preview3D = lazy(() => import('./Preview3D'));
type Side = 'files' | 'photos' | 'relief' | 'ai';
const NONE = new Set<string>(), EMPTY: ModelResult['structures'] = [], WHOLE: View = { target: 'all', n: 0 }, noop = () => undefined;
type Result = Omit<ModelResult, 'solid'>;
const MIME: Record<ExportFormat, string> = { stl: 'model/stl', '3mf': 'model/3mf', obj: 'model/obj' };
const SIZES = [100, 150, 200], BEDS: [number, number][] = [[120, 120], [180, 180], [220, 220], [256, 256], [300, 300], [400, 400]];
const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'cityframe';

function initialLang(): Lang { try { return localStorage.getItem('cf-lang') === 'en' ? 'en' : 'pt'; } catch { return 'pt'; } }
const first = PRESETS[0];

export default function App() {
  const [lang, setLang] = useState<Lang>(initialLang), t = useMemo(() => translator(lang), [lang]);
  const [cfg, setCfg] = useState<ModelConfig>({ ...DEFAULT_CONFIG, ...first.cfg, name: first.name, plaqueText: first.name, lat: first.lat, lon: first.lon, areaM: first.areaM });
  const [preset, setPreset] = useState<string | null>(first.id), [customSize, setCustomSize] = useState(false);
  const [tab, setTab] = useState<'map' | 'model' | 'relief'>('map'), [side, setSide] = useState<Side>('files');
  const [query, setQuery] = useState(''), [hits, setHits] = useState<Place[] | null>(null), [searchMsg, setSearchMsg] = useState<Key | null>(null);
  const [prog, setProg] = useState<{ stage: string; pct: number; params?: Record<string, string | number> } | null>(null);
  const [result, setResult] = useState<Result | null>(null), [error, setError] = useState<string | null>(null), [exporting, setExporting] = useState<ExportFormat | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set()), [wire, setWire] = useState(false), [section, setSection] = useState(0), [view, setView] = useState<View>({ target: 'all', n: 0 }), [selected, setSelected] = useState<number | null>(null);
  const [colors, setColors] = useState<Record<string, string>>({}), [photos, setPhotos] = useState<PhotoState>({ list: [], current: null, region: FULL });
  const [relief, setRelief] = useState<Omit<ReliefResult, 'solid'> | null>(null), [reliefBusy, setReliefBusy] = useState(false), [reliefErr, setReliefErr] = useState<string | null>(null);
  const worker = useRef<Worker | null>(null), fileName = useRef('cityframe'), searchId = useRef(0);

  const set = <K extends keyof ModelConfig>(k: K, v: ModelConfig[K]) => setCfg((c) => ({ ...c, [k]: v }));
  useEffect(() => { document.documentElement.lang = lang === 'pt' ? 'pt-BR' : 'en'; try { localStorage.setItem('cf-lang', lang); } catch { /* armazenamento bloqueado */ } }, [lang]);
  useEffect(() => () => worker.current?.terminate(), []);

  const look = (target: View['target']) => setView((v) => ({ target, n: v.n + 1 }));
  /** Clique na prévia: seleciona e vai até a estrutura; no chão ou no céu, só desfaz a seleção. */
  const pickStructure = (i: number | null) => { setSelected(i); if (i !== null) look(i); };
  const seeAll = () => { setSelected(null); look('all'); };
  useEffect(() => {
    if (tab !== 'model' || !result) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !(e.target instanceof HTMLElement && e.target.matches('input:not([type=checkbox]):not([type=range]), textarea, select'))) seeAll(); };
    addEventListener('keydown', esc); return () => removeEventListener('keydown', esc);
  }, [tab, result]);

  const errors = useMemo(() => validateConfig(cfg), [cfg]);
  const stale = !!result && JSON.stringify(result.config) !== JSON.stringify(cfg);

  function getWorker(): Worker {
    if (worker.current) return worker.current;
    const w = new Worker(new URL('../worker/model.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      if (data.type === 'progress') setProg({ stage: data.stage, pct: data.pct, params: data.params });
      else if (data.type === 'result') { setResult(data.result); setProg(null); setHidden(new Set()); setSection(0); setSelected(null); look('all'); setTab('model'); }
      else if (data.type === 'relief') { setRelief(data.result); setReliefBusy(false); setTab('relief'); }
      else if (data.type === 'file') {
        const a = document.createElement('a'), url = URL.createObjectURL(new Blob([data.bytes], { type: MIME[data.format] }));
        a.href = url; a.download = `${fileName.current}${data.target === 'relief' ? '-relevo' : ''}.${data.format}`; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
        setExporting(null);
      } else if (data.during === 'relief' || data.target === 'relief') { setReliefErr(data.message); setReliefBusy(false); setExporting(null); }
      else { setError(data.message); setProg(null); setExporting(null); setSide('files'); }
    };
    w.onerror = (e) => { setError(e.message || 'worker'); setProg(null); setRelief(null); setReliefBusy(false); setExporting(null); w.terminate(); worker.current = null; };
    return (worker.current = w);
  }
  const send = (m: ToWorker) => getWorker().postMessage(m);
  function generate(next: ModelConfig = cfg) {
    if (validateConfig(next).length) return;
    if (prog) cancel(); // troca de destino no meio de uma geração
    setError(null); setResult(null); setProg({ stage: 'start', pct: 0.01 });
    fileName.current = slug(next.name) + (next.solo ? '-monumento' : '');
    send({ type: 'generate', config: next });
  }
  function cancel() { worker.current?.terminate(); worker.current = null; setProg(null); setRelief(null); setReliefBusy(false); if (tab === 'relief') setTab('map'); }
  function exportAs(format: ExportFormat, target: Target = 'model') {
    setExporting(format); if (target === 'relief') setReliefErr(null); else setError(null);
    const layers = (target === 'relief' ? relief : result)?.layers ?? [];
    send({ type: 'export', target, format, title: target === 'relief' ? photos.current?.title ?? cfg.name : result!.config.name, names: Object.fromEntries(layers.map((l) => [l.key, partName(l, t)])), colors });
  }
  function buildReliefFrom(depth: DepthMap, options: ReliefOptions) { if (!result) fileName.current = slug(cfg.name); setReliefErr(null); setReliefBusy(true); send({ type: 'relief', depth, options }); }
  function insert(monument: ModelConfig['monument']) { const next = { ...cfg, buildings: true, monument }; setCfg(next); setColors({}); generate(next); }

  function choose(p: { name: string; lat: number; lon: number; areaM: number }, extra: Partial<ModelConfig> = {}, id: string | null = null): ModelConfig {
    const next = { ...cfg, exaggeration: 1, buildingScale: 1, monument: null, destination: null, ...extra, name: p.name, plaqueText: p.name, lat: p.lat, lon: p.lon, areaM: p.areaM };
    setCfg(next); setPreset(id); setColors({}); setHits(null); setSearchMsg(null); setTab('map');
    return next;
  }
  /** Destino do catálogo: preenche lugar e área e já gera, com o monumento detalhado ligado. */
  function pickDestination({ place, name, areaM }: CatalogPick) { generate(choose({ name, lat: place.lat, lon: place.lon, areaM }, { destination: place, buildings: true, detailed: true })); }
  /** Mover o centro mantém o destino enquanto ele continuar dentro da área. */
  function moveTo(lat: number, lon: number) {
    setCfg((c) => { const d = c.destination, p = d && projector(lat, lon).fwd(d.lon, d.lat); return { ...c, lat, lon, destination: p && Math.max(Math.abs(p[0]), Math.abs(p[1])) < c.areaM / 2 ? d : null }; });
    setPreset(null);
  }
  async function search(e: FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    const id = ++searchId.current;
    setHits(null); setSearchMsg('searching');
    try {
      const r = await searchPlaces(query.trim(), lang);
      if (id !== searchId.current) return;
      setSearchMsg(r.length ? null : 'noResults');
      if (r.length) { choose(r[0]); setHits(r.length > 1 ? r : null); }
    } catch { if (id === searchId.current) setSearchMsg('searchError'); }
  }

  const n = (v: number, d = 0) => (Math.abs(v) < 0.5 / 10 ** d ? 0 : v).toLocaleString(lang === 'pt' ? 'pt-BR' : 'en', { minimumFractionDigits: d, maximumFractionDigits: d });
  const errText = (m: string) => m.startsWith('SOURCES_FAILED') ? t('e_sources') : m.startsWith('CONFIG: ') ? m.slice(8).split(',').map((k) => t(`e_${k}` as Key)).join(' ') : t('e_generic', { m });
  const check = (k: 'relief' | 'buildings' | 'roads' | 'water' | 'green' | 'frame' | 'plaque' | 'osmColors' | 'detailed', disabled = false) => (
    <label className="check"><input type="checkbox" checked={cfg[k]} disabled={disabled} onChange={(e) => set(k, e.target.checked)} />{t(k)}</label>);
  const range = (k: 'areaM' | 'exaggeration' | 'buildingScale' | 'baseMm' | 'frameWidthMm', label: Key, min: number, max: number, step: number, show: string, disabled = false) => (
    <label className="field"><span>{t(label)}<output>{show}</output></span>
      <input type="range" min={min} max={max} step={step} value={cfg[k]} disabled={disabled} onChange={(e) => set(k, +e.target.value)} /></label>);

  const s = result?.stats, busy = !!prog;
  return (
    <div className="app">
      <header>
        <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width="30" height="30" />
        <div className="brand"><h1>CityFrame 3D</h1><p>{t('tagline')}</p></div>
        <span className="version" data-testid="app-version">{APP_VERSION}</span>
        <div className="seg lang" role="group" aria-label="Idioma / Language">
          {(['pt', 'en'] as Lang[]).map((l) => <button key={l} aria-pressed={lang === l} data-testid={`lang-${l}`} onClick={() => setLang(l)}>{l.toUpperCase()}</button>)}
        </div>
      </header>

      <main>
        <aside className="controls">
          <Sec title={t('catalogT')}><Suspense fallback={<p className="hint">{t('catLoading')}</p>}><CatalogPanel t={t} lang={lang} selected={cfg.destination?.id ?? null} onPick={pickDestination} /></Suspense></Sec>

          <Sec title={t('place')}>
            <form className="search" onSubmit={search} role="search">
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('search')} aria-label={t('search')} data-testid="search-input" />
              <button type="submit" data-testid="search-button">{t('go')}</button>
            </form>
            {searchMsg && <p className="hint" role="status">{t(searchMsg)}</p>}
            {hits && <ul className="hits" data-testid="search-results">{hits.map((h, i) => <li key={i}><button onClick={() => { choose(h); setHits(hits); }} aria-current={h.lat === cfg.lat && h.lon === cfg.lon}>{h.label}</button></li>)}</ul>}
            <h3>{t('presets')}</h3>
            <div className="presets">{PRESETS.map((p) => (
              <button key={p.id} data-testid={`preset-${p.id}`} aria-pressed={preset === p.id} onClick={() => choose(p, p.cfg, p.id)}><b>{p.name}</b><small>{p.place[lang]}</small></button>))}</div>
            {range('areaM', 'area', 200, 8000, 20, cfg.areaM >= 1000 ? `${n(cfg.areaM / 1000, 2)} km` : `${n(cfg.areaM)} m`)}
          </Sec>

          <Sec title={t('size')}>
            <div className="seg">
              {SIZES.map((v) => <button key={v} aria-pressed={!customSize && cfg.widthMm === v && cfg.depthMm === v} onClick={() => { setCustomSize(false); setCfg((c) => ({ ...c, widthMm: v, depthMm: v })); }}>{v}×{v}</button>)}
              <button aria-pressed={customSize} onClick={() => setCustomSize(true)}>{t('custom')}</button>
            </div>
            {customSize && <div className="two">{(['widthMm', 'depthMm'] as const).map((k) => (
              <label className="field" key={k}><span>{t(k === 'widthMm' ? 'width' : 'depth')}</span><input type="number" min={40} max={400} value={cfg[k] || ''} onChange={(e) => set(k, +e.target.value)} /></label>))}</div>}
            <div className="two">
              <label className="field"><span>{t('bed')}</span><select value={cfg.bedMm.join('x')} onChange={(e) => set('bedMm', e.target.value.split('x').map(Number) as [number, number])}>{BEDS.map((b) => <option key={b[0]} value={b.join('x')}>{b[0]} × {b[1]} mm</option>)}</select></label>
              <label className="field"><span>{t('profile')}</span><select value={cfg.profile} onChange={(e) => set('profile', e.target.value as ProfileId)}>{(['fdm04', 'fdm06', 'resin'] as const).map((p) => <option key={p} value={p}>{t(p)}</option>)}</select></label>
            </div>
          </Sec>

          <Sec title={t('content')}>
            <div className="checks">{check('relief')}{check('buildings')}{check('roads')}{check('water')}{check('green')}{check('osmColors', !cfg.buildings)}{check('detailed', !cfg.buildings)}</div>
            {(preset === 'teatro-amazonas' || s?.monument === 'Teatro Amazonas') && <label className="field"><span>{t('pediment')}</span><select value={cfg.pediment} disabled={!cfg.detailed || !cfg.buildings} data-testid="pediment" onChange={(e) => set('pediment', e.target.value as ModelConfig['pediment'])}><option value="triangular">{t('pedTri')}</option><option value="arched">{t('pedArc')}</option></select></label>}
            {range('exaggeration', 'exaggeration', 0.5, 4, 0.1, `${n(cfg.exaggeration, 1)}×`, !cfg.relief)}
            {range('buildingScale', 'buildingScale', 0.5, 3, 0.1, `${n(cfg.buildingScale, 1)}×`, !cfg.buildings)}
          </Sec>

          <Sec title={t('frameSec')}>
            <div className="checks">{check('frame')}{check('plaque', !cfg.frame && !cfg.solo)}</div>
            <label className="field"><span>{t('plaqueText')}</span><input type="text" maxLength={48} value={cfg.plaqueText} disabled={!(cfg.frame || cfg.solo) || !cfg.plaque} onChange={(e) => set('plaqueText', e.target.value)} /></label>
          </Sec>

          <details><summary>{t('advanced')}</summary>
            {range('baseMm', 'base', 2, 10, 0.5, `${n(cfg.baseMm, 1)} mm`)}
            {range('frameWidthMm', 'frameWidth', 4, 16, 0.5, `${n(cfg.frameWidthMm, 1)} mm`, !cfg.frame)}
            <label className="field"><span>{t('roadStyle')}</span><select value={cfg.roadStyle} disabled={!cfg.roads} onChange={(e) => set('roadStyle', e.target.value as ModelConfig['roadStyle'])}><option value="raised">{t('raised')}</option><option value="groove">{t('groove')}</option></select></label>
            <label className="field"><span>{t('source')}</span><select value={cfg.source} data-testid="source" onChange={(e) => set('source', e.target.value as ModelConfig['source'])}><option value="auto">{t('auto')}</option><option value="osm-api">OpenStreetMap API</option><option value="overpass">Overpass</option><option value="openfreemap">OpenFreeMap</option></select></label>
          </details>

          <div className="action">
            <div className="modes">
              <label className="check"><input type="checkbox" checked={cfg.solo} data-testid="solo-monument" onChange={(e) => set('solo', e.target.checked)} />{t('solo')}</label>
              <label className="check"><input type="checkbox" checked={cfg.detailSurroundings} disabled={cfg.solo || !cfg.buildings} data-testid="detail-surroundings" onChange={(e) => set('detailSurroundings', e.target.checked)} />{t('detailSurroundings')}</label>
            </div>
            {errors.length > 0 && <p className="bad" role="alert">{errors.map((k) => t(`e_${k}` as Key)).join(' ')}</p>}
            {busy ? <div className="progress" role="status" data-testid="progress">
              <div><span>{t(`s_${prog.stage}` as Key, prog.params)}</span><button onClick={cancel}>{t('cancel')}</button></div>
              <progress value={prog.pct} max={1} /></div>
              : <button className="primary" data-testid="generate" disabled={errors.length > 0} onClick={() => generate()}>{t(result ? 'regenerate' : 'generate')}</button>}
          </div>
        </aside>

        <section className="stage">
          <div className="tabs" role="tablist">
            {(['map', 'model', ...(relief ? ['relief' as const] : [])] as const).map((k) => <button key={k} role="tab" aria-selected={tab === k} data-testid={`tab-${k}`} onClick={() => setTab(k)}>{t(k === 'relief' ? 'reliefTab' : k)}</button>)}
            <span className="where">{cfg.name} · {cfg.lat.toFixed(4)}, {cfg.lon.toFixed(4)} · <a href={`https://earth.google.com/web/@${cfg.lat.toFixed(6)},${cfg.lon.toFixed(6)},60a,${Math.round(cfg.areaM * 1.6)}d,35y,0h,55t,0r`} target="_blank" rel="noreferrer" data-testid="earth-link">{t('earth')}</a></span>
          </div>
          <div className="view">
            <Suspense fallback={null}>
              <div className="pane" hidden={tab !== 'map'}>
                <MapPanel lat={cfg.lat} lon={cfg.lon} areaM={cfg.areaM} aspect={(cfg.depthMm - (cfg.frame ? 2 * cfg.frameWidthMm : 0)) / Math.max(1, cfg.widthMm - (cfg.frame ? 2 * cfg.frameWidthMm : 0))} onMove={moveTo} />
                <p className="tip">{t('mapHint')}</p>
              </div>
              {tab === 'model' && (result ? <div className="pane">
                <Preview3D layers={result.layers} structures={result.structures} colors={colors} view={view} selected={selected} onSelect={pickStructure} hidden={hidden} wireframe={wire} section={section} fallback={t('noWebgl')} />
                <p className="tip" data-testid="selection">{selected === null ? t('pickHint') : result.structures[selected].name || t('unnamed')}</p>
                <div className="tools">
                  <div className="legend" role="group" aria-label={t('layers')}>{result.layers.map((l) => (
                    <button key={l.key} aria-pressed={!hidden.has(l.key)} data-testid={`layer-${l.key}`} onClick={() => setHidden((h) => { const x = new Set(h); if (!x.delete(l.key)) x.add(l.key); return x; })}><i style={{ background: colors[l.key] ?? l.color }} />{legendName(l, t)}</button>))}</div>
                  <div className="row">
                    <label className="check"><input type="checkbox" checked={wire} data-testid="wireframe" onChange={(e) => setWire(e.target.checked)} />{t('wireframe')}</label>
                    <label className="cut">{t('section')}<input type="range" min={0} max={0.98} step={0.01} value={section} data-testid="section" onChange={(e) => setSection(+e.target.value)} /></label>
                    {s?.monument && <button data-testid="focus" onClick={() => { setSelected(null); look(result.structures.findIndex((x) => x.kind === 'monument')); }}>{t('focus')}</button>}
                    {selected !== null && <button data-testid="focus-structure" onClick={() => look(selected)}>{t('focusStructure')}</button>}
                    <button data-testid="view-all" title="Esc" onClick={seeAll}>{t('viewAll')}</button>
                  </div>
                </div></div> : <p className="empty">{busy ? t(`s_${prog.stage}` as Key, prog.params) : t('empty')}</p>)}
              {tab === 'relief' && relief && <div className="pane"><Preview3D layers={relief.layers} structures={EMPTY} colors={colors} view={WHOLE} selected={null} onSelect={noop} hidden={NONE} wireframe={false} section={0} fallback={t('noWebgl')} /></div>}
            </Suspense>
          </div>
        </section>

        <aside className="report">
          <div className="seg side" role="tablist" aria-label={t('panels')}>{(['files', 'photos', 'relief', 'ai'] as Side[]).map((k) => <button key={k} role="tab" aria-selected={side === k} data-testid={`side-${k}`} onClick={() => setSide(k)}>{t(`side_${k}` as Key)}</button>)}</div>
          <div hidden={side !== 'photos'}><RefPanel active={side === 'photos'} t={t} lang={lang} cfg={cfg} photos={photos} setPhotos={setPhotos} layers={result?.layers ?? []} colors={colors} setColors={setColors} /></div>
          <div hidden={side !== 'relief'}><ReliefPanel t={t} n={n} photos={photos} setPhotos={setPhotos} openPhotos={() => setSide('photos')} result={relief} building={reliefBusy} error={reliefErr} exporting={!!exporting} build={buildReliefFrom} exportAs={(f) => exportAs(f, 'relief')} /></div>
          <div hidden={side !== 'ai'}><AiPanel t={t} cfg={cfg} photos={photos} openPhotos={() => setSide('photos')} busy={busy} insert={insert} /></div>
          <div hidden={side !== 'files'}>
          {error && <div className="alert" role="alert" data-testid="error"><b>{t('errorT')}</b><p>{errText(error)}</p></div>}
          {result && s ? <>
            {stale && <p className="alert soft">{t('stale')}</p>}
            <Sec title={t('exportT')}>
              <div className="exports">{([['stl', 'stlHint'], ['3mf', 'mfHint'], ['obj', 'objHint']] as [ExportFormat, Key][]).map(([f, h]) => (
                <button key={f} data-testid={`export-${f}`} disabled={!!exporting || !(f === '3mf' ? result.layersGate : result.gate).ok} onClick={() => exportAs(f)}><b>{f.toUpperCase()}</b><small>{exporting === f ? t('exporting') : t(h)}</small></button>))}</div>
            </Sec>
            <Sec title={t('check')}>
              <p className={result.gate.ok ? 'verdict ok' : 'verdict no'} data-testid="gate">{t(result.gate.ok ? 'approved' : 'rejected')}</p>
              <ul className="gate">{result.gate.checks.map((c) => <li key={c.id} className={c.ok ? 'ok' : 'no'}><span>{t(`g_${c.id}` as Key)}</span><em>{c.detail}</em></li>)}
                <li className={result.layersGate.ok ? 'ok' : 'no'}><span>{t('g_layers')}</span><em>{result.layers.filter((l) => l.gate.ok).length} / {result.layers.length}</em></li></ul>
              <dl data-testid="stats">
                <Row k={t('dims')} v={`${s.sizeMm.map((v) => n(v, 1)).join(' × ')} mm`} /><Row k={t('volume')} v={`${n(s.volumeCm3, 1)} cm³`} />
                <Row k={t('triangles')} v={n(s.triangles)} /><Row k={t('vertices')} v={n(s.vertices)} />
                <Row k={t('watertight')} v={t(s.watertight ? 'yes' : 'no')} /><Row k={t('bodies')} v={n(s.components)} />
                {s.monument && <Row k={t('l_monument')} v={s.monument} />}{s.coloredBuildings > 0 && <Row k={t('colored')} v={n(s.coloredBuildings)} />}
                <Row k={t('scale')} v={`1 : ${n(s.ratio)}`} />{s.demZoom > 0 && <Row k={t('reliefRange')} v={`${n(s.reliefM[0])} – ${n(s.reliefM[1])} m`} />}
                {result.config.buildings && !result.config.solo && <><Row k={t('bCount')} v={t('of', { a: n(s.buildings), b: n(s.buildingsTotal) })} />
                  <Row k={t('heightsFrom')} v={t('heightsVal', { m: n(s.heightOrigins.height + s.heightOrigins.levels), e: n(s.heightOrigins.estimate) })} /></>}
              </dl>
            </Sec>
            <Sec title={t('data')}>
              {result.config.solo ? <p className="hint">{t('soloData')}</p> : <dl data-testid="sources"><Row k={t('srcMap')} v={result.source.detail} />{result.config.water && <Row k={t('srcWater')} v={result.source.waterFrom} />}
                <Row k={t('srcDem')} v={s.demZoom ? t('demVal', { z: s.demZoom }) : t(result.config.relief ? 'unavailable' : 'off')} /></dl>}
              {result.source.attempts.some((a) => !a.ok) && <><h3>{t('attempts')}</h3><ul className="plain">{result.source.attempts.filter((a) => !a.ok).map((a, i) => <li key={i}>{a.source}: {a.info}</li>)}</ul></>}
              {result.notices.length > 0 && <><h3>{t('notices')}</h3><ul className="plain" data-testid="notices">{result.notices.map((x, i) => <li key={i}>{t(`n_${x.code}` as Key, x.params)}</li>)}</ul></>}
            </Sec></> : !error && <p className="hint blank">{t('reportEmpty')}</p>}
          </div>
        </aside>
      </main>

      <footer data-testid="credits">
        <span>© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a> (ODbL)</span>
        <span><a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noreferrer">Terrain Tiles</a> (AWS Open Data / Mapzen)</span>
        <span><a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a> © OpenMapTiles</span>
      </footer>
    </div>
  );
}
const Sec = ({ title, children }: { title: string; children: ReactNode }) => <section className="sec"><h2>{title}</h2>{children}</section>;
const Row = ({ k, v }: { k: string; v: string }) => <div><dt>{k}</dt><dd>{v}</dd></div>;
