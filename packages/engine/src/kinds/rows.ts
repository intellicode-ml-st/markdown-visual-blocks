import type { KindDefinition } from './registry';
import { rectAnchor } from './shapes';

/** 자식을 위에서 아래로 놓는 영역 */
export const rows: KindDefinition = {
  name: 'rows',
  children: 'objects',
  countsAsDepth: false,
  shape: false,
  flow: 'column',
  defaultStack: true,
  anchor: rectAnchor,
  draw: () => '',
  helpExample: 'rows\n  box 위\n  box 아래',
};
