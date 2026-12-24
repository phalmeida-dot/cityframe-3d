import { useEffect, useRef, useState } from 'react';
import { DEFAULT_RELIEF, type DepthMap, type ReliefOptions, type ReliefResult } from '../core/relief';
import type { DepthFrom, ExportFormat } from '../worker/protocol';
import type { Key, Tr } from './i18n';
import { FULL, pixels } from './images';
import { Credit, RegionPhoto, Thumbs } from './PhotoTools';
import type { PhotoState } from './RefPanel';

interface Props {
  t: Tr; n: (v: number, d?: number) => string; photos: PhotoState; setPhotos: (f: (s: PhotoState) => PhotoState) => void; openPhotos: () => void;
  result: Omit<ReliefResult, 'solid'> | null; building: boolean; error: string | null; exporting: boolean;
  build: (d: DepthMap, o: ReliefOptions) => void; exportAs: (f: ExportFormat) => void;
}
export default function ReliefPanel({ t, n, photos, setPhotos, openPhotos, result, building, error, exporting, build, exportAs }: Props) {
  const [depth, setDepth] = useState<DepthMap | null>(null), [opt, setOpt] = useState<ReliefOptions>(DEFAULT_RELIEF);
  const [run, setRun] = useState<{ stage: 'download' | 'infer'; pct: number; mb: number } | null>(null), [fail, setFail] = useState<string | null>(null);
  const worker = useRef<Worker | null>(null);
  useEffect(() => () => worker.current?.terminate(), []);
  // Cada ajuste refaz a malha, com uma espera curta para não enfileirar trabalho enquanto o controle desliza.
  useEffect(() => { if (!depth) return; const h = setTimeout(() => build(depth, opt), 350); return () => clearTimeout(h); }, [depth, opt]);

  const stop = () => { worker.current?.terminate(); worker.current = null; setRun(null); };
  async function estimate() {
    const p = photos.current;
    if (!p) return;
    setFail(null); setRun({ stage: 'download', pct: 0, mb: 0 });
    let img: ImageData;
    try { img = await pixels(p, photos.region, 770); } catch { setRun(null); setFail(t('photoRead')); return; }
    const w = (worker.current ??= new Worker(new URL('../worker/depth.worker.ts', import.meta.url), { type: 'module' }));
    w.onmessage = ({ data }: MessageEvent<DepthFrom>) => {
      if (data.type === 'progress') setRun({ stage: data.stage, pct: data.pct, mb: data.mb });
      else if (data.type === 'depth') { setRun(null); setDepth({ width: data.width, height: data.height, data: data.data }); }
      else { setRun(null); setFail(t(data.stage === 'download' ? 'depthDownload' : 'depthInfer', { m: data.message.slice(0, 160) })); }
    };
    w.onerror = (e) => { stop(); setFail(t('depthDownload', { m: e.message || 'worker' })); };
    w.postMessage({ rgba: img.data, width: img.width, height: img.height });
  }
  const set = <K extends keyof ReliefOptions>(k: K, v: ReliefOptions[K]) => setOpt((o) => ({ ...o, [k]: v }));
  const range = (k: 'widthMm' | 'baseMm' | 'depthMm' | 'smooth' | 'gamma', label: Key, min: number, max: number, step: number, unit: string) => <label className="field"><span>{t(label)}<output>{n(opt[k], step < 1 ? 1 : 0)}{unit}</output></span>
    <input type="range" min={min} max={max} step={step} value={opt[k]} data-testid={`relief-${k}`} onChange={(e) => set(k, +e.target.value)} /></label>;
  const p = photos.current;
  return <>
    <section className="sec"><h2>{t('reliefT')}</h2><p className="hint">{t('reliefHint')}</p>
      {photos.list.length ? <Thumbs photos={photos.list} picked={p ? [p.id] : []} label={t('refT')} onPick={(x) => setPhotos((s) => ({ ...s, current: x, region: FULL }))} /> : <button type="button" onClick={openPhotos}>{t('choosePhotos')}</button>}
      {p && <><RegionPhoto p={p} region={photos.region} t={t} onRegion={(r) => setPhotos((s) => ({ ...s, region: r }))} /><Credit p={p} t={t} />
        <p className="hint">{t('reliefRegion')} <button type="button" className="link" onClick={() => setPhotos((s) => ({ ...s, region: FULL }))}>{t('wholePhoto')}</button></p>
        {run ? <div className="progress" role="status" data-testid="depth-progress"><div><span>{t(run.stage === 'download' ? 'depthS1' : 'depthS2', { mb: n(run.mb, 0) })}</span><button type="button" onClick={stop}>{t('cancel')}</button></div><progress max={1} value={run.stage === 'infer' ? undefined : run.pct} /></div>
          : <button type="button" className="primary" onClick={estimate} data-testid="depth-run">{t(depth ? 'depthAgain' : 'depthRun')}</button>}</>}
      {(fail || error) && <p className="bad" role="alert" data-testid="relief-error">{fail ?? t('reliefError', { m: error! })}</p>}
    </section>
    {depth && <section className="sec"><h2>{t('reliefAdjust')}</h2>
      {range('depthMm', 'reliefDepth', 1, 15, 0.5, ' mm')}{range('smooth', 'reliefSmooth', 0, 5, 0.5, '')}{range('gamma', 'reliefGamma', 0.4, 2.5, 0.1, '×')}{range('widthMm', 'width', 50, 220, 5, ' mm')}{range('baseMm', 'base', 1, 6, 0.5, ' mm')}
      <div className="checks"><label className="check"><input type="checkbox" checked={opt.invert} data-testid="relief-invert" onChange={(e) => set('invert', e.target.checked)} />{t('reliefInvert')}</label>
        <label className="check"><input type="checkbox" checked={opt.level} data-testid="relief-level" onChange={(e) => set('level', e.target.checked)} />{t('reliefLevel')}</label>
        <label className="check"><input type="checkbox" checked={opt.border} onChange={(e) => set('border', e.target.checked)} />{t('reliefBorder')}</label></div>
      {building ? <p className="hint" role="status">{t('reliefBuilding')}</p> : result && <>
        <p className={result.gate.ok && result.layersGate.ok ? 'verdict ok' : 'verdict no'} data-testid="relief-gate">{t(result.gate.ok && result.layersGate.ok ? 'approved' : 'rejected')}</p>
        <p className="hint">{result.stats.sizeMm.map((v) => n(v, 1)).join(' × ')} mm · {n(result.stats.volumeCm3, 1)} cm³ · {n(result.stats.triangles)} {t('triangles').toLowerCase()}</p>
        <div className="exports two-up">{(['stl', '3mf'] as const).map((f) => <button type="button" key={f} disabled={exporting || !(f === '3mf' ? result.layersGate : result.gate).ok} data-testid={`relief-export-${f}`} onClick={() => exportAs(f)}><b>{f.toUpperCase()}</b><small>{t(f === 'stl' ? 'objHint' : 'mfHint')}</small></button>)}</div>
        {p && p.source !== 'upload' && <p className="hint">{t('keepCredit')}</p>}</>}
    </section>}
  </>;
}
