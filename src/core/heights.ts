import type { Tags } from './types';

/** Lê "12", "12.5 m", "12,5", "40 ft", "40'6\"" → metros. */
export function parseLength(v: string | undefined): number | undefined {
  if (!v) return undefined;
  const s = v.trim().replace(',', '.');
  const ft = /^([\d.]+)\s*(?:'|ft|feet)\s*(?:([\d.]+)\s*(?:"|in))?/.exec(s);
  if (ft) return +ft[1] * 0.3048 + (ft[2] ? +ft[2] * 0.0254 : 0);
  const m = /^(-?\d+(?:\.\d+)?)\s*(km)?/.exec(s);
  return m ? +m[1] * (m[2] ? 1000 : 1) : undefined;
}

const TYPE_HEIGHT: Record<string, number> = {
  house: 6.5, detached: 6.5, semidetached_house: 6.5, terrace: 7.5, bungalow: 4, farm: 6, residential: 9, apartments: 16, dormitory: 13,
  commercial: 12, office: 20, retail: 6.5, supermarket: 7, industrial: 9, warehouse: 9, hotel: 18, hospital: 16, school: 9, university: 13,
  church: 15, chapel: 8, cathedral: 28, basilica: 25, mosque: 16, temple: 12, synagogue: 12, shrine: 6, monastery: 11, religious: 12,
  castle: 15, palace: 18, fort: 9, ruins: 3, civic: 12, public: 12, government: 15, museum: 14, theatre: 20, train_station: 12,
  stadium: 25, grandstand: 12, garage: 3, garages: 3, carport: 2.8, shed: 2.8, hut: 3, cabin: 3.5, kiosk: 3, roof: 4.5, greenhouse: 3.5,
  toilets: 3, service: 3.5, houseboat: 4, boathouse: 5, construction: 8, parking: 9,
};
const STRUCT_HEIGHT: Record<string, number> = {
  tower: 35, communications_tower: 80, obelisk: 22, chimney: 35, lighthouse: 25, water_tower: 28, mast: 30, storage_tank: 10, silo: 15,
  windmill: 15, cooling_tower: 80, gasometer: 30, bridge: 5, statue: 6, monument: 8, column: 12,
};

function hash01(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** Tipo efetivo: tags específicas (torre, teatro, igreja…) vencem o genérico building=yes. */
export function buildingType(t: Tags): string {
  if (STRUCT_HEIGHT[t.man_made]) return t.man_made;
  const b = [t.building, t['building:part']].find((v) => v && v !== 'yes' && v !== 'no');
  if (b) return b;
  if (t.amenity === 'place_of_worship') return t.religion === 'muslim' ? 'mosque' : t.religion === 'christian' ? 'church' : 'temple';
  for (const k of ['amenity', 'tourism', 'historic', 'leisure']) if (TYPE_HEIGHT[t[k]] || STRUCT_HEIGHT[t[k]]) return t[k];
  return t.shop ? 'retail' : t.office ? 'office' : 'yes';
}

export type HeightOrigin = 'height' | 'levels' | 'estimate';
export interface BuildingHeight { top: number; min: number; roof: number; origin: HeightOrigin }
const POINTED = new Set(['dome', 'onion', 'pyramidal', 'cone']);

/** height → building:levels×3 + telhado → estimativa por tipo e área (variação determinística por id). */
export function buildingHeight(t: Tags, areaM2: number, id: string, widthM = Math.sqrt(areaM2), localFactor = 1): BuildingHeight {
  const shape = t['roof:shape'] ?? 'flat', roofLevels = parseLength(t['roof:levels']);
  const explicitRoof = parseLength(t['roof:height']) ?? (roofLevels !== undefined ? roofLevels * 3 : undefined);
  let roof = 0;
  if (shape !== 'flat') {
    roof = explicitRoof ?? (shape === 'dome' || shape === 'pyramidal' || shape === 'cone' ? widthM * 0.5 : shape === 'onion' ? widthM * 0.9
      : shape === 'skillion' ? widthM * 0.15 : Math.min(6, widthM * 0.3));
  }
  let min = parseLength(t.min_height) ?? parseLength(t['building:min_height'])
    ?? (parseLength(t['building:min_level']) ?? parseLength(t.min_level) ?? 0) * 3;
  let top = parseLength(t.height) ?? parseLength(t['building:height']) ?? 0;
  let origin: HeightOrigin = 'height';
  const lv = parseLength(t['building:levels']) ?? 0;
  if (top <= 0 && lv > 0) { top = lv * 3 + roof; origin = 'levels'; }
  if (top <= 0) {
    origin = 'estimate';
    const type = buildingType(t), base = STRUCT_HEIGHT[type] ?? TYPE_HEIGHT[type];
    const byArea = areaM2 < 25 ? 3 : areaM2 < 80 ? 4.5 : areaM2 < 200 ? 6.5 : areaM2 < 500 ? 8.5 : areaM2 < 1500 ? 11 : areaM2 < 5000 ? 13 : 11;
    const annex = base && !STRUCT_HEIGHT[type] && areaM2 < 60 ? 0.6 : 1; // anexos pequenos não têm a altura do tipo
    top = (base ? base * annex : byArea * localFactor) * (0.88 + 0.24 * hash01(id));
    if (min > 0 && top <= min) top = min + 3;
  }
  top = Math.min(top, 900);
  if (min < 0 || min >= top) min = 0;
  return { top, min, roof: Math.min(roof, (top - min) * (explicitRoof === undefined && !POINTED.has(shape) ? 0.6 : 1)), origin };
}

export function structureHeight(t: Tags): number {
  const h = parseLength(t.height);
  if (h && h > 0) return Math.min(h, 900);
  if (t.artwork_type === 'statue' || t.memorial === 'statue') return 6;
  return STRUCT_HEIGHT[t.man_made] ?? STRUCT_HEIGHT[t.historic] ?? 6;
}
