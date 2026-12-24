import type { PartKey } from './kit';

export type DesignPalette = Partial<Record<PartKey | 'pavingLight' | 'pavingDark', string>>;
/** Cores dos marcos com modelagem dedicada, amostradas das fotos de referência. */
export const DEDICATED_PALETTES: Record<string, DesignPalette> = {
  teatro: {
    wall: '#d98c86', trim: '#f5eee2', roof: '#4d3a35', dome: '#dcaa33', domeAccent: '#2f8a4c', domeDetail: '#4169b0', drum: '#2f2d45', glass: '#2b303b', base: '#b9626a', stone: '#8a4f43', road: '#a39c94', lawn: '#6c9f58', metal: '#b9bdc2',
    pavingLight: '#e6e3da', pavingDark: '#33383d',
  },
  ponte: { lawn: '#6c9f58', cable: '#e3a91c', wall: '#c9c5bb', deck: '#b3afa6', road: '#3f4246', trim: '#f2efe6', accent: '#e3a91c', base: '#7b5a45', river: '#1f3d4d', gold: '#e3a91c', stone: '#a7a297' },
  mercado: {
    wall: '#c2412d', trim: '#eebb35', roof: '#c03a35', metal: '#2f5d4c', glass: '#26313a', domeDetail: '#5a6fa8', gold: '#e2b53b', base: '#e9dcc0', road: '#b9b1a2', accent: '#d98274', river: '#1f3d4d', lawn: '#6c9f58', stone: '#a79f92',
  },
};
