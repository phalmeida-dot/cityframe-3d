import type { LayerResult } from '../core/pipeline';
import type { Key, Tr } from './i18n';

/** Nome de uma peça de cor, usado na legenda e gravado no 3MF. */
export function partName(l: Pick<LayerResult, 'id' | 'part' | 'color'>, t: Tr): string {
  if (!l.part) return t(`l_${l.id}` as Key);
  if (l.id === 'buildings') return `${t(l.part === 'roof' ? 'p_roofs' : 'p_walls')} ${l.color}`;
  return t(`p_${l.part}` as Key);
}

/** Tom por extenso para a legenda: "Paredes ocre" diz mais que um código. No 3MF fica o código, que não se repete. */
function toneKey(hex: string): Key {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), hi = Math.max(r, g, b), lo = Math.min(r, g, b), c = hi - lo, L = (hi + lo) / 2;
  if (c < 0.1) return L > 0.75 ? 't_white' : L < 0.25 ? 't_black' : 't_gray';
  const h = (((hi === r ? (g - b) / c : hi === g ? 2 + (b - r) / c : 4 + (r - g) / c) * 60) + 360) % 360;
  if (h < 28 || h >= 330) return L > 0.62 ? 't_salmon' : L > 0.35 && c > 0.6 ? 't_red' : 't_terracotta';
  if (h < 70) return L > 0.82 ? 't_cream' : L < 0.35 ? 't_brown' : c > 0.6 ? 't_yellow' : 't_ochre';
  return h < 170 ? 't_green' : 't_blue';
}
export const legendName = (l: Pick<LayerResult, 'id' | 'part' | 'color'>, t: Tr): string => (l.part && l.id === 'buildings' ? `${t(l.part === 'roof' ? 'p_roofs' : 'p_walls')}: ${t(toneKey(l.color))}` : partName(l, t));
