import { Window } from 'happy-dom';
import { afterAll, describe, expect, it } from 'vitest';
import { LANDING_CSS, landing } from './landing.mts';

/** README 앞부분을 가이드 빌드로 그린 것과 같은 꼴 (줄인 것) */
const block = (id: string, source: string): string =>
  `<div class="mdv-block" data-mdv-id="${id}" data-mdv-source="${source}"><div class="mdv-source"><pre><code>${source}</code></pre></div><div class="mdv-fragments" hidden></div></div>`;
const README = [
  '<h1 id="intro-h-1">Markdown Visual Blocks</h1>',
  '<p><strong>Markdown 문서 안에서, 구조만 적어 도식과 화면 배치를 그립니다.</strong></p>',
  '<blockquote><p>개발 중인 판입니다.</p></blockquote>',
  '<h2 id="intro-h-2">무엇을 제공하나</h2>',
  '<p>설명 문단</p>',
  '<ul><li><strong>개념 도식</strong>: 상자와 화살표</li><li><strong>영역 배치</strong>: 칸 나누기</li></ul>',
  block('b1', 'title: 한 문서 안에서\ncols\n  box 가'),
  '<h2 id="intro-h-3">무엇이 좋아지나</h2>',
  '<h3 id="intro-h-4">칸을 합친 표</h3>',
  '<p><strong>전</strong>: HTML 로 적는다.</p>',
  '<pre><code class="language-html">&lt;table&gt;</code></pre>',
  '<p><strong>후</strong>: 보이는 모양대로 적는다.</p>',
  block('b2', 'table\n  | 가 |'),
  '<h3 id="intro-h-5">그 밖에 기대할 수 있는 것</h3>',
  '<ul><li><strong>문서가 깨지지 않습니다.</strong> 코드 블록으로 남습니다.</li><li><strong>테마를 따릅니다.</strong> 밝고 어둡게.</li></ul>',
  '<h2 id="intro-h-6">지원 대상</h2>',
  '<table><thead><tr><th>대상</th><th>되는 것</th></tr></thead><tbody><tr><td>VS Code</td><td>가</td></tr><tr><td>명령줄</td><td>나</td></tr></tbody></table>',
  '<ul><li>VS Code 의 <strong>자체 미리보기</strong>에는 그리지 않습니다.</li></ul>',
].join('\n');

const OPTIONS = { tag: '0.1.0-rc.1', install: '#usage-h-3' };
const window = new Window();
afterAll(() => window.happyDOM.close());
/** 결과를 DOM 으로 읽는다 */
function read(html: string): HTMLElement {
  const root = window.document.createElement('div');
  root.innerHTML = html;
  return root as unknown as HTMLElement;
}
const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const out = read(landing(README, OPTIONS));

describe('소개 쪽 첫 화면', () => {
  it('이름은 작은 줄로, 한 줄 설명은 큰 제목으로 두고 id 를 지킨다', () => {
    expect(text(out.querySelector('.hero .name'))).toBe('Markdown Visual Blocks');
    const h1 = out.querySelector('.hero h1');
    expect(h1?.id).toBe('intro-h-1');
    expect(text(h1?.querySelector('.lead'))).toBe('Markdown 문서 안에서,');
    expect(text(h1)).toBe('Markdown 문서 안에서, 구조만 적어 도식과 화면 배치를 그립니다.');
    expect(out.querySelectorAll('h1')).toHaveLength(1);
  });

  it('제목 뒤에 바로 써 보기, 문법 가이드, 설치 방법 단추가 있다', () => {
    const links = [...out.querySelectorAll('.hero .cta a')].map(
      (a) => `${text(a)} ${a.getAttribute('href')}`,
    );
    expect(links).toEqual(['바로 써 보기 #playground', '문법 가이드 #syntax', '설치 방법 #usage-h-3']);
  });

  it('인용으로 적은 알림은 첫 화면의 작은 줄이 된다', () => {
    expect(text(out.querySelector('.hero .note'))).toBe('개발 중인 판입니다.');
    expect(out.querySelector('blockquote')).toBeNull();
  });

  it('첫 예시 블록을 FIG. 01 틀로 옮기고, 캡션 오른쪽에 그 블록의 title 을 적는다', () => {
    const fig = out.querySelector('.hero figure.fig');
    expect(text(fig?.querySelector('figcaption'))).toBe('FIG. 01 한 문서 안에서');
    expect(fig?.querySelector('.mdv-block')?.getAttribute('data-mdv-id')).toBe('b1');
    expect(out.querySelectorAll('[data-mdv-id="b1"]')).toHaveLength(1);
  });

  it('라벨 띠: 그리는 것(첫 굵은 글 목록), 쓰는 곳(지원 표의 첫 칸), 판', () => {
    const specs = [...out.querySelectorAll('.hero .specs > div')].map(
      (d) => `${text(d.querySelector('dt'))}=${text(d.querySelector('dd'))}`,
    );
    expect(specs).toEqual(['그리는 것=개념 도식 · 영역 배치', '쓰는 곳=VS Code · 명령줄', '판=0.1.0-rc.1']);
  });
});

describe('소개 쪽 본문', () => {
  it('전, 후 짝은 FIG. 02A 와 02B 로 나란히 놓고 화살표로 잇는다', () => {
    const pair = out.querySelector('.ba');
    const figs = [...(pair?.querySelectorAll(':scope > figure.fig') ?? [])];
    expect(figs.map((f) => text(f.querySelector('figcaption')))).toEqual([
      'FIG. 02A · 전 칸을 합친 표',
      'FIG. 02B · 후 칸을 합친 표',
    ]);
    expect(figs[0]?.querySelector('pre code.language-html')).not.toBeNull();
    expect(text(figs[0]?.querySelector('p'))).toBe('전: HTML 로 적는다.');
    expect(figs[1]?.querySelector('.mdv-block')?.getAttribute('data-mdv-id')).toBe('b2');
    expect(pair?.querySelector('.arrow')).not.toBeNull();
  });

  it('항목마다 굵은 글로 시작하는 목록은 칸(points)으로, 굵은 글 뒤의 쌍점은 뗀다', () => {
    const lists = [...out.querySelectorAll('ul.points')];
    expect(lists).toHaveLength(2);
    expect(text(lists[0]?.querySelector('li'))).toBe('개념 도식 상자와 화살표');
    expect(out.querySelectorAll('ul:not(.points)')).toHaveLength(1);
  });

  it('제목과 본문 순서는 README 그대로다', () => {
    const order = [...out.querySelectorAll('h2, h3')].map((h) => text(h));
    expect(order).toEqual([
      '무엇을 제공하나',
      '무엇이 좋아지나',
      '칸을 합친 표',
      '그 밖에 기대할 수 있는 것',
      '지원 대상',
    ]);
  });
});

describe('README 모양이 달라졌을 때', () => {
  it('찾지 못한 부분은 평범한 문서 모양으로 두고 멈추지 않는다', () => {
    const source = '<h2 id="intro-h-1">가</h2><p>나</p><ul><li>다</li></ul>';
    expect(landing(source, OPTIONS)).toBe(source);
  });

  it('제목만 있고 예시나 표가 없으면 첫 화면은 글과 단추만', () => {
    const bare = read(landing('<h1 id="intro-h-1">이름</h1><p>설명 한 줄</p><h2>가</h2>', OPTIONS));
    expect(text(bare.querySelector('.hero h1'))).toBe('설명 한 줄');
    expect(bare.querySelector('.hero figure')).toBeNull();
    expect(bare.querySelector('.hero .specs dd')?.textContent).toBe('0.1.0-rc.1');
    expect(bare.querySelectorAll('.hero .cta a')).toHaveLength(3);
  });
});

describe('소개 쪽 모양', () => {
  const rule = (selector: string): string => {
    const at = LANDING_CSS.indexOf(`${selector} {`);
    return at < 0 ? '' : LANDING_CSS.slice(at, LANDING_CSS.indexOf('}', at));
  };

  it('FIG 틀 안의 블록은 틀 너비로 늘인다 (가이드의 align-items: start 를 물려받으면 그림이 제 크기로 틀을 넘는다)', () => {
    expect(rule('.doc.landing .fig .mdv-block')).toMatch(/align-items: stretch/);
  });

  it('좁은 화면에서 넓은 표는 표 안에서만 옆으로 밀린다', () => {
    const narrow = LANDING_CSS.slice(LANDING_CSS.indexOf('@media (max-width: 900px)'));
    expect(narrow).toMatch(/\.landing table \{[^}]*display: block[^}]*overflow-x: auto/);
  });

  it('좁은 화면에서 라벨 띠는 세로로 쌓는다 (옆으로 접히면 칸 사이 세로줄이 엉뚱한 데 남는다)', () => {
    const narrow = LANDING_CSS.slice(LANDING_CSS.indexOf('@media (max-width: 900px)'));
    expect(narrow).toMatch(/\.landing \.specs \{[^}]*flex-direction: column/);
  });

  it('한국어 글은 낱말 단위로 줄을 바꾼다', () => {
    expect(rule('#intro > main.landing')).toMatch(/word-break: keep-all/);
  });
});
