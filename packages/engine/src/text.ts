/**
 * 줄바꿈과 말줄임. 엔진이 직접 한다 (ADR-007). 폭은 측정기에 묻는다.
 * 한글 같은 전각 글자는 글자 단위로, 그 밖은 단어 단위로 나눈다 (syntax-spec 7절).
 */
import type { Measurer, TextStyle } from './measurer';

export const ELLIPSIS = '…';

/** 여백을 더했다가 뺄 때 생기는 소수 오차는 글자가 넘친 것으로 보지 않는다. */
export function fitsText(width: number, limit: number): boolean {
  return width <= limit + 1e-9;
}

/** 줄의 첫머리에 오면 안 되는 글자. 앞 글자에 붙인다 */
const CLOSERS = new Set(Array.from(',.!?:;)]}%…、。，．！？：；）］｝」』〉》'));
/** 줄의 끝에 오면 안 되는 글자. 뒤 글자에 붙인다 */
const OPENERS = new Set(Array.from('([{「『〈《（［｛'));

/** 글자 단위로 줄을 나눌 수 있는 글자인가 (한글, 한자, 가나, 전각) */
export function isWide(ch: string): boolean {
  const code = ch.codePointAt(0) ?? 0;
  return (
    (code >= 0x1100 && code <= 0x11ff) ||
    (code >= 0x2e80 && code <= 0x9fff) ||
    (code >= 0xac00 && code <= 0xd7a3) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xff00 && code <= 0xff60)
  );
}

// 실행 환경의 문자소 표에 따라 SVG가 달라지지 않도록, 함께 그릴 이모지 조합을 명시한다.
const REGIONAL_INDICATOR = /^[\u{1f1e6}-\u{1f1ff}]$/u;
// 이음 문자, 키캡, 모양 선택, 피부색, 국기의 태그 문자
const EMOJI_PART = /\u200d|\u20e3|[\ufe0e\ufe0f]|[\u{1f3fb}-\u{1f3ff}]|[\u{e0020}-\u{e007f}]/u;

export function textCharacters(text: string): string[] {
  const chars: string[] = [];
  for (const ch of text) {
    const last = chars.at(-1);
    if (
      last &&
      !/^\s/u.test(last) &&
      !/\s/u.test(ch) &&
      (EMOJI_PART.test(ch) ||
        last.endsWith('\u200d') ||
        (REGIONAL_INDICATOR.test(ch) && REGIONAL_INDICATOR.test(last)))
    )
      chars[chars.length - 1] += ch;
    else chars.push(ch);
  }
  return chars;
}

interface Unit {
  text: string;
  /** 앞에 띄어쓰기가 있었는가 */
  spaced: boolean;
}

/** 한 문단을 줄을 나눌 수 있는 조각으로 자른다 */
function units(paragraph: string): Unit[] {
  const out: Unit[] = [];
  let spaced = false;
  let glueNext = false;
  let lastChar = '';
  for (const ch of textCharacters(paragraph)) {
    if (/\s/.test(ch)) {
      spaced = true;
      glueNext = false;
      continue;
    }
    const last = out[out.length - 1];
    const joinWord = last !== undefined && !spaced && !isWide(ch) && !isWide(lastChar) && !OPENERS.has(ch);
    if (last && !spaced && (glueNext || CLOSERS.has(ch) || joinWord)) last.text += ch;
    else out.push({ text: ch, spaced });
    spaced = false;
    glueNext = OPENERS.has(ch);
    lastChar = ch;
  }
  return out;
}

export interface Wrapped {
  lines: string[];
  /** 가장 긴 줄의 폭. maxWidth 보다 크면 나눌 수 없는 조각이 넘친 것이다 */
  width: number;
  lineHeight: number;
}

export function wrapText(text: string, maxWidth: number, style: TextStyle, measurer: Measurer): Wrapped {
  const widthOf = (s: string): number => (s === '' ? 0 : measurer.measureText(s, style).width);
  const lineHeight = measurer.measureText('가', style).lineHeight;
  const lines: string[] = [];
  let width = 0;
  const push = (line: string, w: number): void => {
    lines.push(line);
    width = Math.max(width, w);
  };

  for (const paragraph of text.split('\n')) {
    let current = '';
    let currentWidth = 0;
    for (const unit of units(paragraph)) {
      const candidate = current === '' ? unit.text : current + (unit.spaced ? ' ' : '') + unit.text;
      const candidateWidth = widthOf(candidate);
      if (current === '' || fitsText(candidateWidth, maxWidth)) {
        current = candidate;
        currentWidth = candidateWidth;
      } else {
        push(current, currentWidth);
        current = unit.text;
        currentWidth = widthOf(unit.text);
      }
    }
    push(current, currentWidth);
  }
  return { lines, width, lineHeight };
}

/** 폭에 들어갈 때까지 뒤를 잘라 내고 말줄임표를 붙인다 */
export function ellipsize(line: string, maxWidth: number, style: TextStyle, measurer: Measurer): string {
  const chars = textCharacters(line);
  while (chars.length > 0) {
    const candidate = chars.join('').trimEnd() + ELLIPSIS;
    if (fitsText(measurer.measureText(candidate, style).width, maxWidth)) return candidate;
    chars.pop();
  }
  return ELLIPSIS;
}

/** 줄 수를 줄이고, 잘린 마지막 줄 끝에 말줄임표를 붙인다 */
export function clampLines(
  lines: string[],
  maxLines: number,
  maxWidth: number,
  style: TextStyle,
  measurer: Measurer,
): string[] {
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, Math.max(1, maxLines));
  const last = kept.length - 1;
  kept[last] = ellipsize(kept[last]!, maxWidth, style, measurer);
  return kept;
}
