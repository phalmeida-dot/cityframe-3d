import type { PlacedDesign } from './monument/dedicated';
import type { MonumentSpec } from './monument/spec';

export type Pt = [number, number];
export type Ring = Pt[];
/** Primeiro anel = contorno externo; demais = buracos. */
export type Poly = Ring[];
export type Tags = Record<string, string>;
export type LayerId = 'terrain' | 'water' | 'green' | 'paving' | 'roads' | 'buildings' | 'monument' | 'frame' | 'text';
export const LAYERS: LayerId[] = ['terrain', 'water', 'green', 'paving', 'roads', 'buildings', 'monument', 'frame', 'text'];
export const LAYER_COLORS: Record<LayerId, string> = {
  terrain: '#bfa982', water: '#3f8fc4', green: '#6c9f58', roads: '#7d848c',
  buildings: '#f1e6d2', paving: '#e4e2dc', monument: '#d98c86', frame: '#26313d', text: '#f0b352',
};

export type ProfileId = 'fdm04' | 'fdm06' | 'resin';
/** minFeature = menor largura imprimível; minRelief = menor degrau vertical visível (mm). */
export const PROFILES: Record<ProfileId, { minFeature: number; minRelief: number }> = {
  fdm04: { minFeature: 0.4, minRelief: 0.4 },
  fdm06: { minFeature: 0.6, minRelief: 0.5 },
  resin: { minFeature: 0.05, minRelief: 0.15 },
};

export type SourceId = 'osm-api' | 'overpass' | 'openfreemap';
export interface ModelConfig {
  name: string;
  lat: number;
  lon: number;
  /** Largura real (m) representada pela largura interna do modelo. */
  areaM: number;
  widthMm: number;
  depthMm: number;
  bedMm: [number, number];
  profile: ProfileId;
  baseMm: number;
  exaggeration: number;
  buildingScale: number;
  relief: boolean;
  buildings: boolean;
  roads: boolean;
  roadStyle: 'raised' | 'groove';
  water: boolean;
  green: boolean;
  frame: boolean;
  frameWidthMm: number;
  plaque: boolean;
  plaqueText: string;
  source: 'auto' | SourceId;
  /** Usa as cores de prédios e telhados do OSM. */
  osmColors: boolean;
  /** Troca o volume genérico pelo monumento da biblioteca quando a escala permite. */
  detailed: boolean;
  /** Faixas de andares, janelas, platibandas, telhados e tons variados nos prédios do entorno. */
  detailSurroundings: boolean;
  /** Só o monumento, ampliado sobre uma base própria, sem a cidade em volta. */
  solo: boolean;
  /** Destino do catálogo cujo monumento entra no modelo. */
  destination: PlacedDesign | null;
  /** Forma do frontão do Teatro Amazonas: curva, como nas fotos (padrão), ou triangular. */
  pediment: 'triangular' | 'arched';
  /** Monumento paramétrico (IA ou JSON editado) a inserir na coordenada indicada. */
  monument: { spec: MonumentSpec; lat: number; lon: number; bearing: number } | null;
}
export const DEFAULT_CONFIG: ModelConfig = {
  name: 'Teatro Amazonas', lat: -3.13025, lon: -60.02335, areaM: 700,
  widthMm: 150, depthMm: 150, bedMm: [220, 220], profile: 'fdm04', baseMm: 3,
  exaggeration: 1, buildingScale: 1, relief: true, buildings: true, roads: true, roadStyle: 'raised',
  water: true, green: true, frame: true, frameWidthMm: 8, plaque: true, plaqueText: 'Teatro Amazonas', source: 'auto',
  osmColors: true, detailed: true, detailSurroundings: true, solo: false, destination: null, pediment: 'arched', monument: null,
};

/** Aviso estruturado: a UI/CLI traduz pelo código. */
export interface Notice { code: string; params?: Record<string, string | number> }
export type Progress = (stage: string, pct: number, params?: Record<string, string | number>) => void;

export interface Building {
  id: string;
  polys: Poly[];
  tags: Tags;
  parts: { id: string; polys: Poly[]; tags: Tags }[];
}
export interface Line { pts: Pt[]; widthM: number; rank: number }
/** Feições em metros locais (x leste, y norte), centradas na área. */
export interface MapFeatures {
  buildings: Building[];
  structures: { id: string; at: Pt; tags: Tags }[];
  roads: Line[];
  roadAreas: Poly[];
  walls: { pts: Pt[]; heightM: number; widthM: number }[];
  water: Poly[];
  waterLines: Line[];
  sea: Poly[];
  green: Poly[];
  /** Praças e largos com nome (inclusive os mapeados como parque). */
  squares?: { name: string; polys: Poly[] }[];
  /** Há corpos d'água cujos anéis não puderam ser fechados com os dados recebidos. */
  waterIncomplete: boolean;
}

export interface FetchOpts { timeoutMs?: number; method?: 'GET' | 'POST'; body?: string; cacheDays?: number }
/** Tudo o que depende do ambiente (navegador × Node) fica atrás desta interface. */
export interface Platform {
  fetchBytes(url: string, opts?: FetchOpts): Promise<Uint8Array>;
  decodePng(bytes: Uint8Array): Promise<{ width: number; height: number; data: Uint8Array | Uint8ClampedArray }>;
}
export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
