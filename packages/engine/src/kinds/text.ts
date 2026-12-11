import { num } from '../svg';
import { drawLabel, measureLabel } from './label';
import type { KindDefinition } from './registry';
import { rectAnchor } from './shapes';

/** 테두리 없는 글자. 채움색을 적으면 그 색의 바탕만 깐다 */
export const text: KindDefinition = {
  name: 'text',
  children: 'none',
  countsAsDepth: true,
  shape: true,
  measure: (node, request, ctx) => measureLabel(node.text, request, ctx),
  anchor: rectAnchor,
  draw(placed, ctx) {
    const b = placed.box;
    const fill = placed.style.paint.fill;
    const back =
      fill && fill !== 'none'
        ? `<rect x="${num(b.x)}" y="${num(b.y)}" width="${num(b.width)}" height="${num(b.height)}" fill="${fill}"/>`
        : '';
    return back + drawLabel(placed, ctx);
  },
  helpExample: 'text 3분기 실험 결과',
};
