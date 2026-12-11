import { num } from '../svg';
import { drawLabel, measureLabel } from './label';
import type { KindDefinition } from './registry';
import { diamondAnchor, shapePaint } from './shapes';

/** 마름모. 글자가 든 사각형의 네 귀가 변 안에 들어오는 크기다 */
export const diamond: KindDefinition = {
  name: 'diamond',
  children: 'none',
  countsAsDepth: true,
  shape: true,
  measure(node, request, ctx) {
    const pad = ctx.style.padding;
    const padW = pad.left + pad.right;
    const padH = pad.top + pad.bottom;
    const limitWidth = request.width ?? request.maxWidth;
    const limitHeight = request.height ?? request.maxHeight;
    const label = measureLabel(
      node.text,
      {
        maxWidth: (limitWidth + padW) / 2,
        maxHeight: limitHeight === undefined ? undefined : (limitHeight + padH) / 2,
      },
      ctx,
    );
    return {
      width: request.width ?? Math.max(0, label.width * 2 - padW),
      height: request.height ?? Math.max(0, label.height * 2 - padH),
      lines: label.lines,
      lineHeight: label.lineHeight,
    };
  },
  anchor: diamondAnchor,
  draw(placed, ctx) {
    const b = placed.box;
    const cx = b.x + b.width / 2;
    const cy = b.y + b.height / 2;
    const points = [
      `${num(cx)},${num(b.y)}`,
      `${num(b.x + b.width)},${num(cy)}`,
      `${num(cx)},${num(b.y + b.height)}`,
      `${num(b.x)},${num(cy)}`,
    ].join(' ');
    return `<polygon points="${points}" ${shapePaint(placed, ctx)}/>` + drawLabel(placed, ctx);
  },
  helpExample: 'diamond #check 재고가 있는가',
};
