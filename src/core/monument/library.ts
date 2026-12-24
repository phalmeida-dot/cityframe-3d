import type { MonumentSpec } from './spec';

export interface LibraryEntry { id: string; name: string; wikidata: string; spec: MonumentSpec; /** Rumo da fachada principal, em graus a partir do norte. */ front: number; square?: string }

/**
 * Teatro Amazonas. Planta e orientação vêm do contorno do OSM; alturas e número de vãos são estimados sobre fotos
 * livres do Commons (não há levantamento público nem altura no OSM/Wikidata).
 */
const TEATRO: MonumentSpec = {
  name: 'Teatro Amazonas', typology: 'theatre', plan: 'rect', courtyard: false,
  widthM: 29.5, depthM: 63, wallHeightM: 18, floors: 3, frontBays: 7, sideBays: 13, windows: 'arched', attic: true, pilasters: true,
  roof: { type: 'hipped', heightM: 4 },
  podium: { heightM: 4.5, marginM: 7, stairs: true, balustrade: true },
  portico: { widthM: 17.7, depthM: 6.3, columns: 6, levels: 3, arcade: true, pediment: 'triangular', pedimentHeightM: 5 },
  dome: { diameterM: 18, drumHeightM: 8, heightM: 8.5, x: 0, gores: 16, pattern: 'mosaic', lanternHeightM: 4.5 },
  volumes: [],
  palette: {
    wall: '#d98c86', trim: '#f5eee2', roof: '#8a4a3c', dome: '#e8b93a', domeAccent: '#2f8a4c', domeDetail: '#2c5aa0', drum: '#4b4a68', base: '#8d5a48', pavingLight: '#e6e3da', pavingDark: '#33383d',
  },
};
export const LIBRARY: LibraryEntry[] = [{ id: 'teatro-amazonas', name: 'Teatro Amazonas', wikidata: 'Q1434444', spec: TEATRO, front: 90, square: 'São Sebastião' }];
