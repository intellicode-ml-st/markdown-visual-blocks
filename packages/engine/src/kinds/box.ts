import { num } from '../svg';
import { drawFrameLabel, titleArea, titleInset } from './frame';
import { measureLabel } from './label';
import type { KindDefinition } from './registry';
import { rectAnchor, shapePaint } from './shapes';

/** 사각형 도형. 자식을 담을 수 있다 */
export const box: KindDefinition = {
  name: 'box',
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
    return (
      `<rect x="${num(b.x)}" y="${num(b.y)}" width="${num(b.width)}" height="${num(b.height)}" ${shapePaint(placed, ctx)}/>` +
      drawFrameLabel(placed, ctx)
    );
  },
  helpExample: 'box #auth 인증',
};
