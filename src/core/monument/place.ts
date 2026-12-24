import type { Wasm } from '../solids';
import { isBridge } from './dedicated';
import type { Design } from './design';
import type { BuildOpts, BuiltMonument } from './kit';
import { buildMercado } from './mercado';
import { buildPonte } from './ponte';
import { buildTeatro, TEATRO_DIMS } from './teatro';
import { buildTypology } from './typologies';
import { buildBandeiras, buildMasp, buildObeliscoIbirapuera } from './saopaulo';

export interface DesignOpts { pediment?: 'arched' | 'triangular'; /** Medidas do contorno do OSM (m), só no Teatro. */ dims?: { widthM: number; lengthM: number }; /** Comprimento da ponte no modelo da cidade (m). */ lengthM?: number; solo?: boolean }
export function buildDesign(w: Wasm, g: Design, o: BuildOpts, q: DesignOpts = {}): BuiltMonument {
  switch (g.dedicated) {
    case 'teatro': return buildTeatro(w, { ...TEATRO_DIMS, ...q.dims, pediment: q.pediment ?? 'arched' }, o);
    case 'ponte': return buildPonte(w, { lengthM: q.lengthM, banks: q.solo }, o);
    case 'mercado': return buildMercado(w, o, { river: q.solo });
    case 'masp': return buildMasp(w, o);
    case 'bandeiras': return buildBandeiras(w, o);
    case 'obelisco': return buildObeliscoIbirapuera(w, o);
    default: return buildTypology(w, g, o);
  }
}
/** Desnível entre o piso e a rua (m). */
export const podiumOf = (g: Design) => (g.dedicated === 'teatro' ? 4.5 : g.dedicated === 'mercado' ? 1.2 : g.dedicated === 'masp' || g.dedicated === 'bandeiras' || g.dedicated === 'obelisco' ? 0.6 : isBridge(g) ? 0 : ['pyramid', 'stadium', 'amphitheatre', 'cathedral', 'palace', 'museum', 'theatre', 'mosque', 'mausoleum', 'greek_temple'].includes(g.type) ? 1.8 : 1.1);
export { DEDICATED, isBridge, placeDestination, type PlacedDesign } from './dedicated';
