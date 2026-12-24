import type { Destination } from '../catalog';
import { designFor, type Design } from './design';

/** Destino levado para a configuração: autocontido, para gerar sem o catálogo por perto. */
export interface PlacedDesign { id: string; name: string; lat: number; lon: number; design: Design }

/**
 * Marcos com modelagem dedicada. Ponto, rumo da frente (graus a partir do norte) e eixo medidos nas feições do OSM:
 * way 794449274 (Teatro), alargamento do tabuleiro no mastro (Ponte) e way 1201529225 (Mercado).
 */
export const DEDICATED: (PlacedDesign & { front: number })[] = [
  { id: 'teatro-amazonas', name: 'Teatro Amazonas', lat: -3.13026, lon: -60.02342, front: 90, design: designFor({ qid: 'Q1434444', type: 'theatre', name: 'Teatro Amazonas', country: 'BR', continent: 'SA', material: '', heightM: 0, lengthM: 0, spanM: 0 }) },
  { id: 'ponte-rio-negro', name: 'Ponte Rio Negro', lat: -3.1207, lon: -60.0799, front: 36, design: designFor({ qid: 'Q205516', type: 'cable_bridge', name: 'Ponte Rio Negro', country: 'BR', continent: 'SA', material: '', heightM: 0, lengthM: 3595, spanM: 0 }) },
  { id: 'mercado-adolpho-lisboa', name: 'Mercado Adolpho Lisboa', lat: -3.13995, lon: -60.02355, front: 25, design: designFor({ qid: 'Q9294997', type: 'market', name: 'Mercado Adolpho Lisboa', country: 'BR', continent: 'SA', material: '', heightM: 0, lengthM: 0, spanM: 0 }) },
];
export const isBridge = (g: Design) => g.type.endsWith('bridge');

export const placeDestination = (d: Destination, design: Design, lang: 'pt' | 'en' = 'pt'): PlacedDesign => {
  const k = DEDICATED.find((x) => x.id === d.id);
  return k ? { id: k.id, name: k.name, lat: k.lat, lon: k.lon, design: k.design } : { id: d.id, name: d.name[lang], lat: d.lat, lon: d.lon, design };
};
