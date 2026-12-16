/**
 * 도형 안의 글자. 도형 종류들이 함께 쓴다.
 * 폭 안에서 줄을 나누고, 자리가 정해져 있으면 잘라 말줄임표를 붙인다 (ADR-008).
 */
import type { Box, Measured, PlacedNode, SizeRequest } from '../model';
import { esc, num } from '../svg';
import { clampLines, ellipsize, fitsText, wrapText } from '../text';
import type { DrawContext, LayoutContext } from './registry';
import { textColor } from './shapes';

export function measureLabel(text: string, request: SizeRequest, ctx: LayoutContext): Measured {
  const { style, measurer } = ctx;
  const textStyle = { fontSize: style.fontSize, bold: style.bold };
  const padW = style.padding.left + style.padding.right;
  const padH = style.padding.top + style.padding.bottom;
  const grow = style.overflow === 'grow';
  const outerLimit = request.width ?? request.maxWidth;
  const inner = Math.max(0, outerLimit - padW);

  const wrapped = wrapText(text, inner, textStyle, measurer);
  const lineHeight = wrapped.lineHeight;
  let lines = wrapped.lines;
  let contentWidth = wrapped.width;
  if (!fitsText(contentWidth, inner) && (!grow || style.autoWidth)) {
    // 나눌 수 없는 긴 조각이 폭을 넘었다
    lines = lines.map((line) =>
      !fitsText(measurer.measureText(line, textStyle).width, inner)
        ? ellipsize(line, inner, textStyle, measurer)
        : line,
    );
    contentWidth = inner;
  }
  const width = request.width ?? (grow ? contentWidth + padW : Math.min(outerLimit, contentWidth + padW));

  const natural = lines.length * lineHeight + padH;
  const limit = request.height ?? request.maxHeight;
  let height = request.height ?? natural;
  if (limit !== undefined && (style.autoHeight ? !fitsText(natural, limit) : natural > limit)) {
    if (grow) {
      height = natural;
    } else {
      const maxLines = Math.max(1, Math.floor((limit - padH) / lineHeight));
      lines = clampLines(lines, maxLines, inner, textStyle, measurer);
      height = limit;
    }
  }
  return { width, height, lines, lineHeight };
}

/** 상자 안에 글자 줄들을 그린다. 세로로는 가운데에 둔다. into 를 주면 그 상자 안에 그린다 */
export function drawLabel(placed: PlacedNode, ctx: DrawContext, into?: Box): string {
  const { style } = placed;
  const box = into ?? placed.box;
  const lines = placed.lines ?? [];
  if (lines.every((line) => line === '')) return '';
  const lineHeight = placed.lineHeight ?? style.fontSize * ctx.defaults.lineHeightRatio;
  const top = box.y + box.height / 2 - (lineHeight * (lines.length - 1)) / 2;
  const x =
    style.align === 'left'
      ? box.x + style.padding.left
      : style.align === 'right'
        ? box.x + box.width - style.padding.right
        : box.x + box.width / 2;
  const anchor = style.align === 'left' ? 'start' : style.align === 'right' ? 'end' : 'middle';
  const size = style.fontSize === ctx.defaults.fontSize ? '' : ` font-size="${num(style.fontSize)}"`;
  const color = textColor(placed, ctx);
  const weight = style.bold ? ' font-weight="bold"' : '';
  return lines
    .map(
      (line, i) =>
        `<text x="${num(x)}" y="${num(top + i * lineHeight)}" text-anchor="${anchor}" dominant-baseline="central"${size}${weight} fill="${color}">${esc(line)}</text>`,
    )
    .join('');
}
