/**
 * 자식을 담는 도형(box, round, group)이 함께 쓰는 것.
 * 자식이 있으면 도형의 글자는 위쪽의 제목이 되고, 자식은 그 아래에 놓인다.
 */
import type { Measurer } from '../measurer';
import type { AstNode, Box, Insets, PlacedNode, SizeRequest } from '../model';
import { ellipsize, fitsText } from '../text';
import { drawLabel } from './label';
import type { DrawContext, LayoutContext } from './registry';

type TitleInset = Insets & { minWidth: number; lines?: string[]; lineHeight?: number };

export function titleInset(node: AstNode, request: SizeRequest, ctx: LayoutContext): TitleInset {
  const none = { top: 0, right: 0, bottom: 0, left: 0, minWidth: 0 };
  if (node.text === '') return none;
  const { style, measurer } = ctx;
  const textStyle = { fontSize: style.fontSize, bold: false };
  const available = Math.max(
    0,
    (request.width ?? request.maxWidth) - style.padding.left - style.padding.right,
  );
  let minWidth = 0;
  const lines = node.text.split('\n').map((line) => {
    const width = measurer.measureText(line, textStyle).width;
    minWidth = Math.max(minWidth, Math.min(width, available));
    return fitsText(width, available) ? line : ellipsize(line, available, textStyle, measurer);
  });
  const lineHeight = measurer.measureText('가', textStyle).lineHeight;
  return { ...none, top: lines.length * lineHeight + style.padding.top / 2, minWidth, lines, lineHeight };
}

/** 제목 글자가 그려지는 자리. 제목이 없으면 undefined */
export function titleArea({ box, style, lines = [], lineHeight = 0 }: PlacedNode, measurer: Measurer) {
  const text = { fontSize: style.fontSize, bold: style.bold };
  const width = Math.max(0, ...lines.map((line) => measurer.measureText(line, text).width));
  if (width === 0) return undefined;
  const { left, right, top } = style.padding;
  const x =
    style.align === 'left'
      ? box.x + left
      : style.align === 'right'
        ? box.x + box.width - right - width
        : box.x + (box.width - width) / 2;
  return { x, y: box.y + top, width, height: lines.length * lineHeight } satisfies Box;
}

/** 자식이 있으면 글자를 위쪽 제목으로, 없으면 도형의 가운데에 그린다 */
export function drawFrameLabel(placed: PlacedNode, ctx: DrawContext): string {
  if (placed.children.length === 0) return drawLabel(placed, ctx);
  const lines = placed.lines ?? [];
  const lineHeight = placed.lineHeight ?? placed.style.fontSize * ctx.defaults.lineHeightRatio;
  return drawLabel(placed, ctx, {
    x: placed.box.x,
    y: placed.box.y + placed.style.padding.top,
    width: placed.box.width,
    height: lines.length * lineHeight,
  });
}
