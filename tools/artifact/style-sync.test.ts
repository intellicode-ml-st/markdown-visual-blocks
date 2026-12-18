import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { THEME_CSS } from './theme.mts';

// #43: 저장소 가이드의 style.css 는 판(태그)에 실려 artifact 에도 들어간다. artifact 는 판의 style.css 위에
// theme.mts 를 덮으므로, 두 곳의 색과 글꼴 값이 다르면 판에 따라 모양이 달라진다. 옛 판(새 style.css 가 없는 판)을
// 그리는 동안은 theme.mts 를 줄일 수 없어서, 값이 같은지를 여기서 지킨다
const STYLE = readFileSync(new URL('../guide/style.css', import.meta.url), 'utf8');
const NAMES = [
  '--paper',
  '--ink',
  '--dim',
  '--rule',
  '--sheet',
  '--grid',
  '--warm',
  '--on-warm',
  '--serif',
  '--mono',
];

/** 규칙 하나(선택자 그대로)의 사용자 정의 값들. 빈칸은 하나로 */
function tokens(css: string, selector: string): Record<string, string> {
  const at = css.indexOf(`${selector} {`);
  if (at < 0) throw new Error(`${selector} 규칙이 없다`);
  const body = css.slice(at, css.indexOf('}', at));
  return Object.fromEntries(
    [...body.matchAll(/(--[a-z-]+)\s*:\s*([^;]+);/g)].map((m) => [
      m[1],
      (m[2] ?? '').replace(/\s+/g, ' ').trim(),
    ]),
  );
}
const pick = (all: Record<string, string>, names: string[]) =>
  Object.fromEntries(names.map((n) => [n, all[n]]));

describe('가이드 style.css 와 artifact 의 theme.mts 의 색과 글꼴', () => {
  it('밝은 화면의 값이 같다', () => {
    expect(pick(tokens(STYLE, ':root'), NAMES)).toEqual(pick(tokens(THEME_CSS, ':root'), NAMES));
  });

  it('어두운 화면의 값이 같다 (글꼴은 화면 모드와 상관없다)', () => {
    const colors = NAMES.filter((n) => n !== '--serif' && n !== '--mono');
    const dark = ":root[data-theme='dark']";
    expect(pick(tokens(STYLE, dark), colors)).toEqual(pick(tokens(THEME_CSS, dark), colors));
  });

  it('값이 비어 있지 않다 (이름을 바꾸면 이 시험도 고친다)', () => {
    for (const value of Object.values(pick(tokens(STYLE, ':root'), NAMES))) expect(value).toBeTruthy();
  });
});
