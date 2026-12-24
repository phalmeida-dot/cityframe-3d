import { useRef, useState } from 'react';
import { askGemini, GeminiError, geminiPrompt } from '../core/gemini';
import { LIBRARY } from '../core/monument/library';
import { normalizeSpec, SpecError, type MonumentSpec } from '../core/monument/spec';
import type { ModelConfig } from '../core/types';
import type { Key, Tr } from './i18n';
import { secrets, toBase64 } from './images';
import { KeyField, Thumbs } from './PhotoTools';
import type { PhotoState } from './RefPanel';

interface Props { t: Tr; cfg: ModelConfig; photos: PhotoState; openPhotos: () => void; busy: boolean; insert: (m: ModelConfig['monument']) => void }
export default function AiPanel({ t, cfg, photos, openPhotos, busy, insert }: Props) {
  const [key, setKey] = useState(() => secrets.get('gemini')), [ids, setIds] = useState<string[]>([]), [json, setJson] = useState(''), [fixes, setFixes] = useState<string[]>([]);
  const [bearing, setBearing] = useState(90), [run, setRun] = useState(false), [msg, setMsg] = useState<{ bad: boolean; text: string } | null>(null), abort = useRef<AbortController | null>(null);
  const chosen = photos.list.filter((p) => ids.includes(p.id));

  const show = (input: unknown): MonumentSpec | null => {
    try { const r = normalizeSpec(input); setJson(JSON.stringify(r.spec, null, 2)); setFixes(r.fixes); return r.spec; }
    catch (e) { setFixes([]); setMsg({ bad: true, text: t('specBad', { m: e instanceof SpecError ? e.message : String(e) }) }); return null; }
  };
  async function ask() {
    setMsg(null); setRun(true);
    const ac = (abort.current = new AbortController());
    try {
      const images = await Promise.all(chosen.map((p) => toBase64(p).catch(() => { throw new GeminiError('request', t('photoRead')); })));
      const r = await askGemini(fetch.bind(window), key, geminiPrompt(cfg.name, `${cfg.lat.toFixed(5)}, ${cfg.lon.toFixed(5)}`, images.length), images, ac.signal);
      if (ac.signal.aborted) return;
      if (show(r.text)) setMsg({ bad: false, text: t('aiDone', { m: r.model }) }); else setJson(r.text);
    } catch (e) {
      if (!ac.signal.aborted) setMsg({ bad: true, text: e instanceof GeminiError ? t(`ai_${e.code}` as Key, { m: e.message }) : t('ai_network', { m: e instanceof Error ? e.message : String(e) }) });
    } finally { if (abort.current === ac) setRun(false); }
  }
  return <>
    <section className="sec"><h2>{t('aiT')}</h2><p className="hint">{t('aiHint')}</p>
      <KeyField kind="gemini" label={t('aiKey')} t={t} value={key} onChange={setKey} />
      <p className="hint">{t('aiPrivacy')} <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">{t('aiGetKey')}</a></p>
      <h3>{t('aiPhotos', { n: chosen.length })}</h3>
      {photos.list.length ? <Thumbs photos={photos.list} picked={ids} label={t('refT')} onPick={(p) => setIds((s) => (s.includes(p.id) ? s.filter((x) => x !== p.id) : s.length < 4 ? [...s, p.id] : s))} /> : <button type="button" onClick={openPhotos}>{t('choosePhotos')}</button>}
      {run ? <div className="progress" role="status"><div><span>{t('aiRunning')}</span><button type="button" onClick={() => { abort.current?.abort(); setRun(false); }}>{t('cancel')}</button></div><progress /></div>
        : <button type="button" className="primary" disabled={!key || !chosen.length} onClick={ask} data-testid="ai-run">{t('aiRun')}</button>}
      {msg && <p className={msg.bad ? 'bad' : 'hint'} role="status" data-testid="ai-msg">{msg.text}</p>}
    </section>
    <section className="sec"><h2>{t('specT')}</h2><p className="hint">{t('specHint')}</p>
      <textarea rows={14} spellCheck={false} value={json} aria-label={t('specT')} data-testid="spec-json" onChange={(e) => { setJson(e.target.value); setFixes([]); }} />
      <div className="row"><button type="button" disabled={!json.trim()} data-testid="spec-check" onClick={() => { setMsg(null); if (show(json)) setMsg({ bad: false, text: t('specOk') }); }}>{t('specCheck')}</button>
        <button type="button" data-testid="spec-example" onClick={() => { setMsg(null); show(LIBRARY[0].spec); }}>{t('specExample')}</button></div>
      {fixes.length > 0 && <><h3>{t('specFixes')}</h3><ul className="plain" data-testid="spec-fixes">{fixes.slice(0, 12).map((f, i) => <li key={i}>{f}</li>)}</ul></>}
      <label className="field"><span>{t('bearing')}<output>{bearing}°</output></span><input type="range" min={0} max={359} step={1} value={bearing} data-testid="spec-bearing" onChange={(e) => setBearing(+e.target.value)} /></label>
      <button type="button" className="primary" disabled={!json.trim() || busy} data-testid="spec-insert" onClick={() => { setMsg(null); const spec = show(json); if (spec) insert({ spec, lat: cfg.lat, lon: cfg.lon, bearing }); }}>{t('specInsert')}</button>
      {cfg.monument && <button type="button" disabled={busy} onClick={() => insert(null)}>{t('specRemove')}</button>}
    </section>
  </>;
}
