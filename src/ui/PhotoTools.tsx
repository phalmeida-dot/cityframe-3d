import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { Photo } from '../core/photos';
import type { Tr } from './i18n';
import type { Region } from './images';
import { secrets } from './images';

export function Thumbs({ photos, picked, onPick, label }: { photos: Photo[]; picked: string[]; onPick: (p: Photo) => void; label: string }) {
  return <ul className="thumbs" aria-label={label} data-testid="photo-thumbs">{photos.map((p) => (
    <li key={p.id}><button type="button" aria-pressed={picked.includes(p.id)} title={`${p.title} · ${p.author} · ${p.license}`} onClick={() => onPick(p)}>
      <img src={p.thumb} alt={p.title} loading="lazy" crossOrigin="anonymous" /></button></li>))}</ul>;
}

export const Credit = ({ p, t }: { p: Photo; t: Tr }) => <p className="credit" data-testid="photo-credit">
  {p.page ? <a href={p.page} target="_blank" rel="noreferrer">{p.title}</a> : p.title} · {t('by')} {p.author} · {p.licenseUrl ? <a href={p.licenseUrl} target="_blank" rel="noreferrer">{p.license}</a> : p.license}</p>;

/** Foto com seleção de região: arrastar marca um retângulo; clicar marca uma pequena área em volta do ponto. */
export function RegionPhoto({ p, region, onRegion, t }: { p: Photo; region: Region; onRegion: (r: Region) => void; t: Tr }) {
  const el = useRef<HTMLDivElement>(null), start = useRef<[number, number] | null>(null), [drag, setDrag] = useState<Region | null>(null);
  const at = (e: PointerEvent): [number, number] => { const b = el.current!.getBoundingClientRect(); return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height].map((v) => Math.min(1, Math.max(0, v))) as [number, number]; };
  const make = (a: [number, number], b: [number, number]): Region => ({ x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]), h: Math.abs(a[1] - b[1]) });
  const r = drag ?? region;
  return <div className="region" ref={el} data-testid="region" role="group" aria-label={t('regionHint')}
    onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); start.current = at(e); }}
    onPointerMove={(e) => { if (start.current) setDrag(make(start.current, at(e))); }}
    onPointerCancel={() => { start.current = null; setDrag(null); }}
    onPointerUp={(e) => {
      if (!start.current) return;
      const b = at(e), q = make(start.current, b), k = 0.04;
      onRegion(q.w > 0.02 && q.h > 0.02 ? q : { x: Math.min(1 - 2 * k, Math.max(0, b[0] - k)), y: Math.min(1 - 2 * k, Math.max(0, b[1] - k)), w: 2 * k, h: 2 * k });
      start.current = null; setDrag(null);
    }}>
    <img src={p.image} alt={p.title} crossOrigin="anonymous" draggable={false} />
    <i style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` }} />
  </div>;
}

/** Campo de chave do usuário, com salvar e limpar. O valor nunca sai do navegador, exceto para o serviço dono da chave. */
export function KeyField({ kind, label, t, value, onChange }: { kind: 'gemini' | 'mapillary'; label: string; t: Tr; value: string; onChange: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return <form className="key" onSubmit={(e) => { e.preventDefault(); secrets.set(kind, draft); onChange(draft.trim()); }}>
    <label className="field"><span>{label}</span><input type="password" autoComplete="off" spellCheck={false} value={draft} data-testid={`key-${kind}`} onChange={(e) => setDraft(e.target.value)} /></label>
    <div className="row"><button type="submit" disabled={!draft.trim() || draft.trim() === value} data-testid={`key-${kind}-save`}>{t('keySave')}</button>
      <button type="button" disabled={!value && !draft} data-testid={`key-${kind}-clear`} onClick={() => { secrets.set(kind, ''); setDraft(''); onChange(''); }}>{t('keyClear')}</button>
      <small role="status">{t(value ? 'keyStored' : 'keyNone')}</small></div>
  </form>;
}
