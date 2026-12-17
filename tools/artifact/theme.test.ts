import { describe, expect, it } from 'vitest';
import { LANDING_CSS } from './landing.mts';
import { THEME_CSS } from './theme.mts';

/** 선택자 하나의 규칙 본문 (처음 나오는 것) */
const ruleIn = (css: string, selector: string): string => {
  const at = css.indexOf(`${selector} {`);
  return at < 0 ? '' : css.slice(at, css.indexOf('}', at));
};
const rule = (selector: string): string => ruleIn(THEME_CSS, selector);
const narrow = THEME_CSS.slice(THEME_CSS.indexOf('@media (max-width: 900px)'));
const narrowRule = (selector: string): string => ruleIn(narrow, selector);

describe('페이지 전체 모양 (소개 쪽 디자인을 위 막대, 플레이그라운드, 가이드, 바닥에)', () => {
  it('종이와 잉크 색은 밝은 화면과 어두운 화면 둘 다 정한다', () => {
    expect(rule(':root')).toMatch(/--paper: #f5f3ee[^}]*--warm: #c2531c/);
    expect(rule(":root[data-theme='dark']")).toMatch(/--paper: #0b0c0e[^}]*--warm: #ec8a5c/);
    expect(rule(':root')).toMatch(/--serif: [^;]*Noto Serif KR/);
    expect(rule(':root')).toMatch(/--mono: [^;]*IBM Plex Mono/);
  });

  it('가이드의 색 이름을 소개가 보일 때만이 아니라 늘 종이와 잉크로 돌린다. 가이드의 어두운 화면 값보다 강한 선택자로', () => {
    // 가이드 style.css 의 :root[data-theme='dark'] 와 같은 무게라야 뒤에 오는 이쪽이 이긴다
    const map = rule(':root, :root[data-theme]');
    for (const [name, value] of [
      ['bg', 'paper'],
      ['fg', 'ink'],
      ['muted', 'dim'],
      ['line', 'rule'],
      ['soft', 'sheet'],
      ['accent', 'warm'],
    ])
      expect(map).toContain(`--${name}: var(--${value})`);
    expect(LANDING_CSS).not.toContain(':root:has(#intro');
  });

  it('바탕은 어느 쪽에서나 소개 쪽의 격자. 그림 칸은 격자 없는 종이 위에', () => {
    expect(rule('body')).toMatch(/background-image: linear-gradient\(var\(--grid\)/);
    expect(rule('body')).toMatch(/background-size: 40px 40px/);
    expect(LANDING_CSS).not.toMatch(/#intro \{[^}]*background-image/);
    expect(rule(':is(#syntax, #usage, #playground) .mdv-block .mdv-view')).toMatch(
      /background: var\(--paper\)/,
    );
  });

  it('위 막대: 이름은 명조, 쪽 단추는 각진 고정폭 글꼴, 지금 쪽은 주황 바탕', () => {
    expect(rule('header.top .brand')).toContain('var(--serif)');
    expect(rule('header.top .tab')).toMatch(/border-radius: 0/);
    expect(rule('header.top .tab')).toContain('var(--mono)');
    expect(rule("header.top .tab[aria-current='page']")).toMatch(
      /background: var\(--warm\)[^}]*color: var\(--on-warm\)/,
    );
  });

  it('가이드: 제목은 명조, 목차와 표 머리와 코드는 고정폭. 그림 안(Markdown 칸)의 글은 엔진이 잰 그대로 둔다', () => {
    for (const h of ['h1', 'h2', 'h3'])
      expect(rule(`:is(#syntax, #usage) .doc > ${h}`)).toContain('var(--serif)');
    expect(rule(':is(#syntax, #usage) > nav.toc a')).toContain('var(--mono)');
    expect(rule(':is(#syntax, #usage) .doc > table th')).toContain('var(--mono)');
    expect(rule(':is(#syntax, #usage) .doc code:not(.mdv-view *)')).toContain('var(--mono)');
    expect(THEME_CSS).not.toMatch(/\.doc (h1|h2|h3|table|th|td|code|pre|ul|p) \{/);
  });

  it('가이드의 큰 제목은 소개 쪽처럼 위에 줄을 긋고 아래 줄은 없앤다', () => {
    expect(rule(':is(#syntax, #usage) .doc > h2')).toMatch(/border-top: 1px solid var\(--rule\)/);
    expect(rule(':is(#syntax, #usage) .doc > h2')).toMatch(/border-bottom: 0/);
  });

  it('표는 세로줄 없이 가로줄만 (소개 쪽 표와 같게)', () => {
    expect(rule(':is(#syntax, #usage) .doc > table :is(th, td)')).toMatch(
      /border: 0[^}]*border-bottom: 1px solid var\(--rule\)/,
    );
  });

  it('둥근 모서리를 없앤다: 단추, 목록 상자, 코드, 원문, 그림 칸, 인용, 고쳐 보기 단추, 결과 칸', () => {
    for (const selector of [
      'header.top .tab',
      ':is(#syntax, #usage) > nav.toc a',
      ':is(#syntax, #usage) .doc code:not(.mdv-view *)',
      ':is(#syntax, #usage) .doc pre:not(.mdv-view *)',
      ':is(#syntax, #usage, #playground) .mdv-block .mdv-view',
      ':is(#syntax, #usage) .doc > blockquote',
      ':is(#syntax, #usage, #playground) .mdv-block[data-mdv-hidden]::after',
      '.mdv-source .try',
      '#playground :is(select, button)',
      '#pg-result-text',
    ])
      expect(rule(selector), selector).toMatch(/border-radius: 0/);
  });

  it('플레이그라운드: 단추는 소개 쪽 단추처럼 고정폭, 편집기는 소개 첫 그림의 편집기처럼 종이 한 장 위 고정폭', () => {
    expect(rule('#playground :is(select, button)')).toContain('var(--mono)');
    expect(rule('#pg-input')).toMatch(/background: var\(--sheet\)[^}]*var\(--mono\)/);
  });

  it('한국어 글은 본문도 목차도 낱말 단위로 줄을 바꾼다', () => {
    expect(rule(':is(#syntax, #usage) .doc')).toMatch(/word-break: keep-all/);
    expect(rule(':is(#syntax, #usage) > nav.toc')).toMatch(/word-break: keep-all/);
  });

  it('바닥 글은 고정폭 작은 글', () => {
    expect(rule('footer.site')).toContain('var(--mono)');
  });

  it('좁은 화면에서 가이드 예제는 한 열. 그림 칸도 첫 열로 (판의 가이드 CSS 는 이 규칙이 약해 그림이 폭 2px 둘째 열에 남는다)', () => {
    expect(narrowRule(':is(#syntax, #usage) .doc .mdv-block')).toMatch(
      /grid-template-columns: minmax\(0, 1fr\)/,
    );
    expect(
      narrowRule(
        ':is(#syntax, #usage) .doc .mdv-block > :is(.mdv-source, .mdv-view, .mdv-warnings, .mdv-help)',
      ),
    ).toMatch(/grid-column: 1[^}]*grid-row: auto/);
    expect(narrowRule(':is(#syntax, #usage) .doc .mdv-block[data-mdv-hidden]::after')).toMatch(
      /grid-column: 1/,
    );
  });

  it('좁은 화면에서 넓은 표는 표 안에서만 옆으로 밀린다', () => {
    expect(narrowRule(':is(#syntax, #usage) .doc > table')).toMatch(/display: block[^}]*overflow-x: auto/);
  });
});
