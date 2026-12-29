import { num } from '../svg';
import { drawFrameLabel, titleArea, titleInset } from './frame';
import { measureLabel } from './label';
import type { KindDefinition } from './registry';
import { rectAnchor, shapePaint } from './shapes';

/** 제목이 붙은 테두리. 다른 오브젝트를 담는 용도다. 채움색을 적지 않으면 속이 비어 있다 */
export const group: KindDefinition = {
  name: 'group',
  children: 'objects',
  countsAsDepth: true,
  shape: true,
  flow: 'column',
  inset: titleInset,
  titleArea,
  measure: (node, request, ctx) => measureLabel(node.text, request, ctx),
  anchor: rectAnchor,
  draw(placed, ctx) {
    const b = placed.box;
    const paint = shapePaint(
      placed,
      placed.style.paint.fill ? ctx : { ...ctx, palette: { ...ctx.palette, fill: 'none' } },
    );
    return (
      `<rect x="${num(b.x)}" y="${num(b.y)}" width="${num(b.width)}" height="${num(b.height)}" ${paint}/>` +
      drawFrameLabel(placed, ctx)
    );
  },
  helpExample: 'group #server 서버\n  box 인증\n  box 주문 처리',
};
