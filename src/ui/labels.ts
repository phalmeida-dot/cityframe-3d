import type { LayerResult } from '../core/pipeline';
import type { Key, Tr } from './i18n';

/** Nome de uma peça de cor, usado na legenda e gravado no 3MF. */
export function partName(l: Pick<LayerResult, 'id' | 'part' | 'color'>, t: Tr): string {
  if (!l.part) return t(`l_${l.id}` as Key);
  if (l.id === 'buildings') return `${t(l.part === 'roof' ? 'p_roofs' : 'p_walls')} ${l.color}`;
  return t(`p_${l.part}` as Key);
}
