import { num } from '../svg';
import { drawFrameLabel, titleArea, titleInset } from './frame';
import { measureLabel } from './label';
import type { KindDefinition } from './registry';
import { rectAnchor, shapePaint } from './shapes';

/** 둥근 사각형. 자식을 담을 수 있다 */
export const round: KindDefinition = {
  name: 'round',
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
    const radius = Math.min(ctx.defaults.radius, b.width / 2, b.height / 2);
    return (
      `<rect x="${num(b.x)}" y="${num(b.y)}" width="${num(b.width)}" height="${num(b.height)}" rx="${num(radius)}" ${shapePaint(placed, ctx)}/>` +
      drawFrameLabel(placed, ctx)
    );
  },
  helpExample: 'round #user 사용자',
};
