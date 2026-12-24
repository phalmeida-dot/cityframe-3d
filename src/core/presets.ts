import type { ModelConfig } from './types';

export interface Preset { id: string; name: string; place: { pt: string; en: string }; lat: number; lon: number; areaM: number; file: string; cfg?: Partial<ModelConfig>; label?: string }
export const PRESETS: Preset[] = [
  { id: 'teatro-amazonas', name: 'Teatro Amazonas', place: { pt: 'Manaus, Brasil', en: 'Manaus, Brazil' }, lat: -3.13026, lon: -60.02342, areaM: 560, file: 'teatro-amazonas-manaus', cfg: { buildingScale: 1.3 } },
  { id: 'torre-eiffel', name: 'Torre Eiffel', place: { pt: 'Paris, França', en: 'Paris, France' }, lat: 48.8583, lon: 2.2945, areaM: 900, file: 'torre-eiffel-paris' },
  { id: 'rio', name: 'Pão de Açúcar & Cristo', place: { pt: 'Rio de Janeiro, Brasil', en: 'Rio de Janeiro, Brazil' }, lat: -22.9500, lon: -43.1830, areaM: 7600, file: 'pao-de-acucar-cristo-rio', cfg: { exaggeration: 1.3 } },
  { id: 'coliseu', name: 'Coliseu', place: { pt: 'Roma, Itália', en: 'Rome, Italy' }, lat: 41.8902, lon: 12.4922, areaM: 700, file: 'coliseu-roma' },
  { id: 'machu-picchu', name: 'Machu Picchu', place: { pt: 'Cusco, Peru', en: 'Cusco, Peru' }, lat: -13.1613, lon: -72.5458, areaM: 1300, file: 'machu-picchu-peru', cfg: { buildingScale: 1.5 } },
  { id: 'manhattan', name: 'Manhattan', place: { pt: 'Nova York, EUA', en: 'New York, USA' }, lat: 40.7080, lon: -74.0110, areaM: 1900, file: 'manhattan-nova-york' },
  { id: 'veneza', name: 'Veneza', place: { pt: 'Vêneto, Itália', en: 'Veneto, Italy' }, lat: 45.4345, lon: 12.3375, areaM: 1100, file: 'veneza-italia', cfg: { buildingScale: 1.2 } },
  { id: 'santorini', name: 'Santorini', place: { pt: 'Oia, Grécia', en: 'Oia, Greece' }, lat: 36.4617, lon: 25.3760, areaM: 1500, file: 'santorini-grecia' },
];
