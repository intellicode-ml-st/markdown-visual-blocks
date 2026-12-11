import { num } from '../svg';
import { drawLabel, measureLabel } from './label';
import type { KindDefinition } from './registry';
import { ellipseAnchor, shapePaint } from './shapes';

/** 폭이 높이의 이 배수보다 작으면 원으로 그린다 */
const ROUND_UNTIL = 1.3;

/** 원 또는 타원. 글자가 든 사각형을 감싸는 크기다 */
export const circle: KindDefinition = {
  name: 'circle',
  children: 'none',
  countsAsDepth: true,
  shape: true,
  keepsShape: true,
  measure(node, request, ctx) {
    const k = Math.SQRT2;
    const limitWidth = request.width ?? request.maxWidth;
    const limitHeight = request.height ?? request.maxHeight;
    const label = measureLabel(
      node.text,
      { maxWidth: limitWidth / k, maxHeight: limitHeight === undefined ? undefined : limitHeight / k },
      ctx,
    );
    let height = request.height ?? Math.min(limitHeight ?? Infinity, label.height * k);
    let width = request.width ?? Math.min(limitWidth, label.width * k);
    // 폭과 높이가 비슷하면 원으로 맞춘다. 글자가 길 때만 타원이 된다
    if (request.width === undefined && request.height === undefined && width < height * ROUND_UNTIL) {
      const side = Math.min(Math.max(width, height), limitWidth, limitHeight ?? Infinity);
      width = side;
      height = side;
    }
    return { width, height, lines: label.lines, lineHeight: label.lineHeight };
  },
  anchor: ellipseAnchor,
  draw(placed, ctx) {
    const b = placed.box;
    return (
      `<ellipse cx="${num(b.x + b.width / 2)}" cy="${num(b.y + b.height / 2)}" rx="${num(b.width / 2)}" ry="${num(b.height / 2)}" ${shapePaint(placed, ctx)}/>` +
      drawLabel(placed, ctx)
    );
  },
  helpExample: 'circle #db DB',
};
