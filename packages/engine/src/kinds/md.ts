import { esc, num } from '../svg';
import { fitsText, textCharacters, wrapText } from '../text';
import type { KindDefinition } from './registry';
import { rectAnchor, textColor } from './shapes';

/**
 * 영역 안의 일반 Markdown.
 * 문서 삽입에서는 빈자리만 남기고 바깥이 호스트의 결과를 놓는다 (ADR-004).
 * 단독 파일에서는 서식 없이 글자로 그린다 (syntax-spec 13절).
 * 자리를 넘으면 말줄임표 없이 잘라 내기만 한다 (syntax-spec 7절).
 */
export const md: KindDefinition = {
  name: 'md',
  children: 'body',
  countsAsDepth: false,
  shape: false,
  slot: 'md',
  clipSlot: true,
  measure(node, request, ctx) {
    const width = request.width ?? request.maxWidth;
    const limit = request.height ?? request.maxHeight;
    const fit = (natural: number): number => {
      if (limit !== undefined && natural > limit) return ctx.style.overflow === 'grow' ? natural : limit;
      return request.height ?? natural;
    };
    if (ctx.mode === 'embedded' && node.slotId) {
      return { width, height: fit(ctx.measurer.measureSlot(node.slotId, width).height), slot: true };
    }
    ctx.warn('md-plain', node.line);
    const textStyle = { fontSize: ctx.style.fontSize, bold: false };
    const wrapped = wrapText(node.body ?? '', width, textStyle, ctx.measurer);
    const height = fit(wrapped.lines.length * wrapped.lineHeight);
    const visible = Math.floor(height / wrapped.lineHeight + 1e-6);
    const lines = wrapped.lines.slice(0, visible);
    // 줄을 나눠도 칸에 들어가지 않는 단어는 말줄임표 없이 보이는 부분만 남긴다.
    if (!fitsText(wrapped.width, width)) {
      for (const [i, line] of lines.entries()) {
        if (fitsText(ctx.measurer.measureText(line, textStyle).width, width)) continue;
        const chars = textCharacters(line);
        let low = 0,
          high = chars.length;
        while (low + 1 < high) {
          const mid = Math.floor((low + high) / 2);
          const prefix = chars.slice(0, mid).join('');
          if (fitsText(ctx.measurer.measureText(prefix, textStyle).width, width)) low = mid;
          else high = mid;
        }
        lines[i] = chars.slice(0, low).join('');
      }
    }
    return { width, height, lines, lineHeight: wrapped.lineHeight };
  },
  anchor: rectAnchor,
  draw(placed, ctx) {
    if (!placed.lines) return '';
    const at = placed.content ?? placed.box;
    const fontSize = placed.style.fontSize;
    const lineHeight = placed.lineHeight ?? fontSize * ctx.defaults.lineHeightRatio;
    const size = fontSize === ctx.defaults.fontSize ? '' : ` font-size="${num(fontSize)}"`;
    const text = placed.lines
      .map(
        (line, i) =>
          `<text x="0" y="${num(lineHeight * (i + 0.5))}" dominant-baseline="central"${size} fill="${textColor(placed, ctx)}">${esc(line)}</text>`,
      )
      .join('');
    // 실제 글꼴이 추정보다 넓어도 잉크가 이웃 칸을 덮지 않도록 본문 경계에서 가린다.
    return `<svg x="${num(at.x)}" y="${num(at.y)}" width="${num(at.width)}" height="${num(at.height)}" overflow="hidden">${text}</svg>`;
  },
  helpExample: 'md\n  **굵은 글자**와 [링크](https://example.com)',
};
