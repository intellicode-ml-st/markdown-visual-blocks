import type { KindDefinition } from './registry';
import { rectAnchor } from './shapes';

/** 자식을 왼쪽에서 오른쪽으로 놓는 영역 */
export const cols: KindDefinition = {
  name: 'cols',
  children: 'objects',
  countsAsDepth: false,
  shape: false,
  flow: 'row',
  anchor: rectAnchor,
  draw: () => '',
  helpExample: 'cols\n  box 왼쪽\n  box 오른쪽',
};
