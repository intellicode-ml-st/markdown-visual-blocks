import { own } from '../dict';
import { esc, num } from '../svg';
import { ellipsize } from '../text';
import type { KindDefinition } from './registry';
import { rectAnchor } from './shapes';

/** 단독 파일에서 자리만 표시할 때의 가로세로 비 */
const PLACEHOLDER_RATIO = 9 / 16;

/**
 * 이미지. 문서 삽입에서는 빈자리만 남기고 바깥이 호스트가 불러온 이미지를 놓는다 (ADR-004).
 * 높이가 정해진 칸에서는 칸을 채우고, 아니면 그 폭에서의 이미지 높이를 따른다.
 */
export const image: KindDefinition = {
  name: 'image',
  children: 'none',
  countsAsDepth: false,
  shape: false,
  slot: 'image',
  measure(node, request, ctx) {
    // 채운 경로는 값을 적은 줄에 알린다. 고칠 곳이 거기다
    const line = node.valueLine ?? node.line;
    const width = request.width ?? request.maxWidth;
    const limit = request.height ?? request.maxHeight;
    if (ctx.mode === 'embedded' && node.slotId) {
      const natural = ctx.measurer.measureSlot(node.slotId, width).height;
      // 호스트가 불러오지 못했다고 바깥이 알려 준 이미지. 자리는 그대로 두고 알린다
      if (own(ctx.images, node.text.trim()) === null) ctx.warn('image-not-found', line, node.text.trim());
      // 높이가 정해진 칸은 채운다. 이미지는 그 안에 비율을 지켜 들어간다
      return { width, height: limit ?? natural, slot: true };
    }
    // 단독 빌드: 바깥이 읽어 준 이미지는 그림에 넣는다. 웹 주소와 읽지 못한 것은 자리만 표시한다
    const source = node.text.trim();
    const found = own(ctx.images, source);
    if (found && found.width > 0 && found.height > 0) {
      return { width, height: limit ?? (width * found.height) / found.width };
    }
    if (/^https?:\/\//i.test(source)) ctx.warn('image-remote', line, source);
    else if (ctx.images) ctx.warn('image-not-found', line, source);
    else ctx.warn('image-standalone', line);
    const textStyle = { fontSize: ctx.style.fontSize, bold: false };
    const measured = ctx.measurer.measureText(node.text, textStyle);
    const label = measured.width > width ? ellipsize(node.text, width, textStyle, ctx.measurer) : node.text;
    const height = limit ?? width * PLACEHOLDER_RATIO;
    return { width, height, lines: [label], lineHeight: measured.lineHeight };
  },
  anchor: rectAnchor,
  draw(placed, ctx) {
    const b = placed.content ?? placed.box;
    if (!placed.lines) {
      const found = ctx.mode === 'standalone' ? own(ctx.images, placed.node.text.trim()) : undefined;
      if (!found) return '';
      return `<image href="${esc(found.href)}" x="${num(b.x)}" y="${num(b.y)}" width="${num(b.width)}" height="${num(b.height)}" preserveAspectRatio="xMidYMid meet"/>`;
    }
    return (
      `<rect x="${num(b.x)}" y="${num(b.y)}" width="${num(b.width)}" height="${num(b.height)}" fill="none" stroke="${ctx.palette.stroke}" stroke-width="${num(ctx.defaults.strokeWidth)}" stroke-dasharray="6 4"/>` +
      `<text x="${num(b.x + b.width / 2)}" y="${num(b.y + b.height / 2)}" text-anchor="middle" dominant-baseline="central" fill="${ctx.palette.text}">${esc(placed.lines[0] ?? '')}</text>`
    );
  },
  helpExample: 'image ./fig-a.png',
};
