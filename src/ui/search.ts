export interface Place { name: string; label: string; lat: number; lon: number; areaM: number }

export function parseLatLon(q: string): { lat: number; lon: number } | null {
  const m = /^\s*(-?\d{1,2}(?:[.,]\d+)?)\s*°?\s*[,; ]\s*(-?\d{1,3}(?:[.,]\d+)?)\s*°?\s*$/.exec(q);
  if (!m) return null;
  const lat = +m[1].replace(',', '.'), lon = +m[2].replace(',', '.');
  return Math.abs(lat) <= 84 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

interface Hit { lat: string; lon: string; name?: string; display_name: string; importance?: number; boundingbox?: string[] }
/** Ordena por importância global e sugere a largura da área pelo tamanho do lugar. */
export function rankHits(hits: Hit[]): Place[] {
  return hits.slice().sort((a, b) => (b.importance ?? 0) - (a.importance ?? 0)).map((h) => {
    const bb = h.boundingbox?.map(Number), lat = +h.lat;
    const span = bb ? Math.max((bb[1] - bb[0]) * 111195, (bb[3] - bb[2]) * 111195 * Math.cos((lat * Math.PI) / 180)) : 800;
    return { name: h.name || h.display_name.split(',')[0], label: h.display_name, lat, lon: +h.lon, areaM: Math.round(Math.min(2000, Math.max(600, span * 1.6)) / 50) * 50 };
  });
}

export async function searchPlaces(q: string, lang: string): Promise<Place[]> {
  const c = parseLatLon(q);
  if (c) { const t = `${c.lat.toFixed(5)}, ${c.lon.toFixed(5)}`; return [{ name: t, label: t, ...c, areaM: 800 }]; }
  const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&accept-language=${lang === 'pt' ? 'pt-BR,pt,en' : 'en'}&q=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return rankHits(await r.json());
}
