import { Window } from 'happy-dom';
import { afterAll, describe, expect, it } from 'vitest';
import { LANDING_CSS, landing } from './landing.mts';

/** 가이드 빌드가 그린 블록 자리와 같은 꼴 */
const block = (id: string, source: string): string =>
  `<div class="mdv-block" data-mdv-id="${id}" data-mdv-source="${source}"><div class="mdv-source"><pre><code>${source}</code></pre></div><div class="mdv-fragments" hidden></div></div>`;

/** 소개 문구(intro.md)에 판의 예시와 README 짝을 채워 그린 것 (introMarkdown → renderGuide → prefixIds) */
const COPY = [
  '<h1 id="intro-h-1">Markdown Visual Blocks</h1>',
  '<p>글로 적으면, 그림은 도구가 그립니다.</p>',
  '<p>Markdown 코드 블록 하나에 적습니다.</p>',
  '<h2 id="intro-h-2">첫 그림</h2>',
  '<h3 id="intro-h-3">한 장 요약</h3>',
  block('c1', 'title: 주문 서비스 한 장 요약\nrows\n  box 가\n  box 나'),
  '<h2 id="intro-h-4">무엇을 그릴 수 있나</h2>',
  '<h3 id="intro-h-5">흐름</h3>',
  block('c2', 'a -&gt; b'),
  '<h3 id="intro-h-6">표</h3>',
  block('c3', 'table\n  | 가 |'),
  '<h2 id="intro-h-7">전과 후</h2>',
  '<p>칸을 합친 표.</p>',
  '<p><strong>전</strong>: HTML 로 적는다.</p>',
  '<pre><code class="language-html">&lt;table&gt;</code></pre>',
  '<p><strong>후</strong>: 보이는 모양대로 적는다.</p>',
  block('c4', 'table\n  | 가 |'),
  '<h2 id="intro-h-8">원칙</h2>',
  '<ul><li><strong>문서가 깨지지 않습니다.</strong> 코드 블록으로 남습니다.</li><li><strong>좌표를 적지 않습니다.</strong> 도구가 계산합니다.</li></ul>',
  '<h2 id="intro-h-9">쓰는 곳</h2>',
  '<p>편집기 확장이나 명령줄로 씁니다.</p>',
  '<h2 id="intro-h-10">끝</h2>',
  '<p>시작해 보세요.</p>',
].join('\n');

/** 태그 README 의 앞부분을 그린 것. 라벨 띠, 알림, 쓰는 곳의 사실만 여기서 읽는다 */
const README = [
  '<h1 id="h-1">Markdown Visual Blocks</h1>',
  '<p><strong>Markdown 문서 안에서 그립니다.</strong></p>',
  '<blockquote><p>개발 중인 판입니다.</p></blockquote>',
  '<h2 id="h-2">무엇을 제공하나</h2>',
  '<ul><li><strong>개념 도식</strong>: 상자와 화살표</li><li><strong>영역 배치</strong>: 칸 나누기</li></ul>',
  '<h2 id="h-3">지원 대상</h2>',
  '<table><thead><tr><th>대상</th><th>되는 것</th><th>조건</th></tr></thead><tbody><tr><td>VS Code</td><td>가</td><td>1.90 이상</td></tr><tr><td>명령줄</td><td>나</td><td>Node.js 22 이상</td></tr></tbody></table>',
].join('\n');

const OPTIONS = {
  tag: '0.1.0-rc.1',
  install: '#usage-h-3',
  readme: 'https://github.com/o/r/blob/0.1.0-rc.1/README.md',
};
const window = new Window();
afterAll(() => window.happyDOM.close());
/** 결과를 DOM 으로 읽는다 */
function read(html: string): HTMLElement {
  const root = window.document.createElement('div');
  root.innerHTML = html;
  return root as unknown as HTMLElement;
}
const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const out = read(landing(COPY, README, OPTIONS));
const CTA = ['바로 써 보기 #playground', '문법 가이드 #syntax', '설치 방법 #usage-h-3'];
const links = (el: Element | null | undefined): string[] =>
  [...(el?.querySelectorAll('.cta a') ?? [])].map((a) => `${text(a)} ${a.getAttribute('href')}`);

describe('첫 화면', () => {
  it('문구의 이름은 작은 줄로, 첫 문단은 큰 제목(쉼표 앞은 흐리게)으로, 둘째 문단은 부제로', () => {
    expect(text(out.querySelector('.hero .name'))).toBe('Markdown Visual Blocks');
    const h1 = out.querySelector('.hero h1');
    expect(h1?.id).toBe('intro-h-1');
    expect(text(h1?.querySelector('.lead'))).toBe('글로 적으면,');
    expect(text(h1)).toBe('글로 적으면, 그림은 도구가 그립니다.');
    expect(text(out.querySelector('.hero .sub'))).toBe('Markdown 코드 블록 하나에 적습니다.');
    expect(out.querySelectorAll('h1')).toHaveLength(1);
  });

  it('단추 셋과 README 의 알림 한 줄', () => {
    expect(links(out.querySelector('.hero'))).toEqual(CTA);
    expect(text(out.querySelector('.hero .note'))).toBe('개발 중인 판입니다.');
  });

  it('첫 그림은 FIG. 01 틀에 그림만 크게, 캡션에 title 과 원문 줄 수', () => {
    const fig = out.querySelector('.hero figure.fig');
    expect(text(fig?.querySelector('figcaption'))).toBe('FIG. 01 주문 서비스 한 장 요약 · 원문 4줄');
    expect(fig?.querySelector('.mdv-block')?.getAttribute('data-mdv-id')).toBe('c1');
    expect(fig?.classList.contains('show-source')).toBe(false);
  });

  it('첫 그림 아래에 원문 보기(접힘)와 직접 고쳐 보기 단추', () => {
    const fig = out.querySelector('.hero figure.fig');
    const reveal = fig?.querySelector('button[data-act="source"]');
    expect(text(reveal)).toBe('원문 보기');
    expect(reveal?.getAttribute('aria-expanded')).toBe('false');
    expect(text(fig?.querySelector('button[data-act="open"]'))).toBe('직접 고쳐 보기');
  });

  it('구역 이름(첫 그림, 끝)과 캡션 제목은 페이지에 남기지 않는다', () => {
    const headings = [...out.querySelectorAll('h2, h3')].map((h) => text(h));
    expect(headings).toEqual(['무엇을 그릴 수 있나', '전과 후', '원칙', '쓰는 곳']);
  });

  it('라벨 띠: 그리는 것과 쓰는 곳은 README 에서, 판은 태그', () => {
    const specs = [...out.querySelectorAll('.hero .specs > div')].map(
      (d) => `${text(d.querySelector('dt'))}=${text(d.querySelector('dd'))}`,
    );
    expect(specs).toEqual(['그리는 것=개념 도식 · 영역 배치', '쓰는 곳=VS Code · 명령줄', '판=0.1.0-rc.1']);
  });
});

describe('본문', () => {
  it('무엇을 그릴 수 있나: 예시마다 FIG 칸, 누르면 플레이그라운드로', () => {
    const cards = [...out.querySelectorAll('.gallery > figure.fig.card')];
    expect(cards.map((c) => text(c.querySelector('figcaption')))).toEqual([
      'FIG. 02 · 흐름 원문 1줄 →',
      'FIG. 03 · 표 원문 2줄 →',
    ]);
    expect(cards.map((c) => c.getAttribute('data-act'))).toEqual(['open', 'open']);
    expect(cards[0]?.querySelector('button[data-act="open"]')?.getAttribute('aria-label')).toBe(
      '흐름 예시를 플레이그라운드에서 고쳐 보기',
    );
    expect(cards[1]?.querySelector('.mdv-block')?.getAttribute('data-mdv-id')).toBe('c3');
  });

  it('전과 후: README 짝을 갤러리 다음 번호의 A, B 로 나란히', () => {
    const figs = [...out.querySelectorAll('.ba > figure.fig')];
    expect(figs.map((f) => text(f.querySelector('figcaption')))).toEqual(['FIG. 04A · 전', 'FIG. 04B · 후']);
    expect(figs[0]?.querySelector('pre code.language-html')).not.toBeNull();
    expect(figs[1]?.querySelector('.mdv-block')?.getAttribute('data-mdv-id')).toBe('c4');
    expect(text(out.querySelector('.ba')?.previousElementSibling)).toBe('칸을 합친 표.');
  });

  it('원칙: 굵은 글로 시작하는 목록은 칸으로', () => {
    const points = out.querySelector('ul.points');
    expect(text(points?.querySelector('li strong'))).toBe('문서가 깨지지 않습니다.');
    expect(points?.children).toHaveLength(2);
  });

  it('쓰는 곳: 문구 뒤에 README 지원 표의 대상과 조건, 그리고 사용 가이드의 설치로', () => {
    const uses = [...out.querySelectorAll('.uses > div')].map(
      (d) => `${text(d.querySelector('dt'))}=${text(d.querySelector('dd'))}`,
    );
    expect(uses).toEqual(['VS Code=1.90 이상', '명령줄=Node.js 22 이상']);
    const more = out.querySelector('.uses + p.more a');
    expect(`${text(more)} ${more?.getAttribute('href')}`).toBe('설치와 조건 자세히 → #usage-h-3');
  });

  it('끝: 큰 문장, 단추 셋, README 전체로 가는 링크', () => {
    const closing = out.querySelector('.closing');
    expect(text(closing?.querySelector('p.big'))).toBe('시작해 보세요.');
    expect(links(closing)).toEqual(CTA);
    const readme = closing?.querySelector('a.readme');
    expect(readme?.getAttribute('href')).toBe(OPTIONS.readme);
    expect(text(readme)).toBe('README 전체 보기 ↗');
  });
});

describe('문구나 README 모양이 달라졌을 때', () => {
  it('이름(h1)이 없으면 손대지 않는다', () => {
    const source = '<h2 id="intro-h-1">가</h2><p>나</p><ul><li>다</li></ul>';
    expect(landing(source, README, OPTIONS)).toBe(source);
  });

  it('첫 그림 구역이 없으면 첫 화면은 글과 단추만', () => {
    const bare = read(landing('<h1 id="intro-h-1">이름</h1><p>설명 한 줄</p>', README, OPTIONS));
    expect(text(bare.querySelector('.hero h1'))).toBe('설명 한 줄');
    expect(bare.querySelector('.hero figure')).toBeNull();
    expect(bare.querySelector('.hero .sub')).toBeNull();
    expect(links(bare.querySelector('.hero'))).toEqual(CTA);
  });

  it('README 에 목록과 표가 없으면 라벨 띠는 판만, 쓰는 곳은 문구와 링크만', () => {
    const plain = read(landing(COPY, '<h1>이름</h1><p>글</p>', OPTIONS));
    expect([...plain.querySelectorAll('.specs dt')].map((d) => text(d))).toEqual(['판']);
    expect(plain.querySelector('.uses')).toBeNull();
    expect(plain.querySelector('.hero .note')).toBeNull();
    expect(text(plain.querySelector('p.more a'))).toBe('설치와 조건 자세히 →');
  });
});

describe('첫 그림 타이핑 틀', () => {
  const typed = read(landing(COPY, README, { ...OPTIONS, typing: true }));
  const fig = typed.querySelector('.hero figure.fig.typing');

  it('typing 이면 편집기와 미리보기를 나란히 두고 끝 원문을 미리 채운다', () => {
    expect(fig).not.toBeNull();
    const editor = fig?.querySelector('.stage > .editor');
    expect(editor?.getAttribute('aria-hidden')).toBe('true');
    expect(editor?.querySelector('pre > code')?.textContent).toBe(
      'title: 주문 서비스 한 장 요약\nrows\n  box 가\n  box 나',
    );
    expect(fig?.querySelectorAll('.stage > .preview > .mdv-block')).toHaveLength(1);
    expect(text(fig?.querySelector('figcaption'))).toBe('FIG. 01 주문 서비스 한 장 요약 · 원문 4줄');
    expect(text(fig?.querySelector('figcaption .fig-about'))).toBe('주문 서비스 한 장 요약 · 원문 4줄');
  });

  it('typing 틀에는 원문 보기와 다시 보기가 없고, 빈 사례 단추 자리와 숨은 일시 정지가 있다', () => {
    expect(fig?.querySelector('[data-act="source"]')).toBeNull();
    expect(fig?.querySelector('[data-act="replay"]')).toBeNull();
    const cases = fig?.querySelector('.fig-actions > .cases');
    expect(cases?.getAttribute('role')).toBe('group');
    expect(cases?.getAttribute('aria-label')).toBe('사례');
    expect(cases?.children).toHaveLength(0);
    const pause = fig?.querySelector('button[data-act="pause"]');
    expect(text(pause)).toBe('일시 정지');
    expect(pause?.hasAttribute('hidden')).toBe(true);
    // 글이 바뀌는 단추라 눌림 상태(aria-pressed)는 두지 않는다
    expect(pause?.hasAttribute('aria-pressed')).toBe(false);
    expect(text(fig?.querySelector('button[data-act="open"]'))).toBe('직접 고쳐 보기');
  });

  it('미리보기 칸 구석에 경고를 숨긴다는 꼬리표를 숨겨 둔다 (치기 시작할 때 app 이 보인다)', () => {
    const tag = fig?.querySelector('.stage > .fig-tag');
    expect(text(tag)).toBe('타이핑 과정에서 발생하는 경고는 숨김');
    expect(tag?.hasAttribute('hidden')).toBe(true);
  });

  it('typing 이 아니면 지금처럼 원문 보기가 있다', () => {
    expect(out.querySelector('.fig.typing')).toBeNull();
    expect(out.querySelector('.hero [data-act="source"]')).not.toBeNull();
  });
});

describe('소개 쪽 모양', () => {
  const rule = (selector: string): string => {
    const at = LANDING_CSS.indexOf(`${selector} {`);
    return at < 0 ? '' : LANDING_CSS.slice(at, LANDING_CSS.indexOf('}', at));
  };
  const narrow = LANDING_CSS.slice(LANDING_CSS.indexOf('@media (max-width: 900px)'));

  it('첫 그림의 원문은 원문 보기를 눌렀을 때만, 갤러리 칸의 원문은 보이지 않는다', () => {
    // 가이드 style.css 가 .doc .mdv-block .mdv-source 를 display: block !important 로 둔다. 더 구체적인 !important 라야 이긴다
    expect(rule('.doc.landing .hero .fig:not(.show-source) .mdv-block .mdv-source')).toMatch(
      /display: none !important/,
    );
    expect(rule('.doc.landing .gallery .mdv-block .mdv-source')).toMatch(/display: none !important/);
  });

  it('갤러리 칸은 400px 보다 좁아지지 않는다 (엔진은 800px 캔버스에 그려 줄이므로, 더 좁으면 글자가 절반 아래로 작아진다)', () => {
    const min = /minmax\((\d+)px, 1fr\)/.exec(rule('.landing .gallery'))?.[1];
    expect(Number(min)).toBeGreaterThanOrEqual(400);
  });

  it('첫 그림의 원문을 펼쳐도 왼쪽 글은 위에 남는다 (가운데 맞춤이면 틀이 길어질 때 화면 밖으로 내려간다)', () => {
    expect(rule('.landing .hero:has(.fig.show-source)')).toMatch(/align-items: start/);
  });

  it('FIG 틀 안의 블록은 틀 너비로 늘인다 (가이드의 align-items: start 를 물려받으면 그림이 제 크기로 틀을 넘는다)', () => {
    expect(rule('.doc.landing .fig .mdv-block')).toMatch(/align-items: stretch/);
  });

  it('좁은 화면에서 갤러리는 한 줄에 한 칸 (칸의 최소 너비가 화면을 넘지 않게)', () => {
    expect(narrow).toMatch(/\.landing \.gallery \{[^}]*grid-template-columns: minmax\(0, 1fr\)/);
  });

  it('좁은 화면에서 넓은 표는 표 안에서만 옆으로 밀린다', () => {
    expect(narrow).toMatch(/\.landing table \{[^}]*display: block[^}]*overflow-x: auto/);
  });

  it('좁은 화면에서 라벨 띠는 세로로 쌓는다 (옆으로 접히면 칸 사이 세로줄이 엉뚱한 데 남는다)', () => {
    expect(narrow).toMatch(/\.landing \.specs \{[^}]*flex-direction: column/);
  });

  it('타이핑 틀이 있으면 첫 화면은 한 단: 글 위, 틀 아래', () => {
    expect(rule('.landing .hero:has(.fig.typing)')).toMatch(/grid-template-columns: minmax\(0, 1fr\)/);
  });

  it('편집기와 미리보기는 2:3, 틀 높이는 420px 로 고정 (사례마다, 치는 동안 그림 크기가 달라도 들썩이지 않게)', () => {
    expect(rule('.landing .fig.typing .stage')).toMatch(
      /grid-template-columns: minmax\(0, 2fr\) minmax\(0, 3fr\)/,
    );
    expect(rule('.landing .fig.typing .stage')).toMatch(/height: 420px/);
    expect(rule('.landing .fig.typing .preview')).toMatch(/overflow: hidden/);
    expect(rule('.landing .fig.typing .editor')).toMatch(/position: relative/);
    expect(rule('.doc.landing .fig.typing .editor pre')).toMatch(/position: absolute[^}]*overflow: auto/);
  });

  it('꼬리표는 미리보기와 같은 칸의 오른쪽 위에, 그림 위에 겹친다. display 를 정하지 않아 hidden 이 먹는다', () => {
    expect(rule('.landing .fig.typing .preview')).toMatch(/grid-area: 1 \/ 2/);
    expect(rule('.landing .fig.typing .fig-tag')).toMatch(
      /grid-area: 1 \/ 2[^}]*align-self: start[^}]*justify-self: end/,
    );
    expect(rule('.landing .fig.typing .fig-tag')).not.toMatch(/display/);
    // 줄인 그림(transform)이 꼬리표 위로 그려지지 않게
    expect(rule('.landing .fig.typing .fig-tag')).toMatch(/position: relative[^}]*z-index: 1/);
    expect(narrow).toMatch(
      /\.landing \.fig\.typing \.preview, \.landing \.fig\.typing \.fig-tag \{ grid-area: 2 \/ 1; \}/,
    );
  });

  it('좁은 화면에서 편집기와 미리보기를 위아래로', () => {
    expect(narrow).toMatch(/\.landing \.fig\.typing \.stage \{[^}]*grid-template-columns: minmax\(0, 1fr\)/);
    expect(narrow).toMatch(/\.landing \.fig\.typing \.editor \{[^}]*height: 14em/);
    expect(narrow).toMatch(/\.landing \.fig\.typing \.stage \{[^}]*height: auto/);
    expect(narrow).toMatch(/\.landing \.fig\.typing \.preview \{[^}]*height: 300px/);
  });

  it('사례 단추는 여러 줄로 감기고, 지금 사례는 눌린 모양', () => {
    expect(rule('.landing .fig-actions .cases')).toMatch(/flex-wrap: wrap/);
    expect(rule('.landing .fig-actions .cases button[aria-pressed="true"]')).not.toBe('');
  });

  it('움직임 줄이기에서 커서가 깜빡이지 않는다', () => {
    expect(LANDING_CSS).toMatch(
      /@media \(prefers-reduced-motion: reduce\) \{\s*\.landing \.caret \{ animation: none; \}/,
    );
  });

  it('원칙이 네 칸이면 2×2 로 (한 줄에 셋이면 넷째가 홀로 남는다). 좁은 화면에서는 한 줄에 한 칸', () => {
    const four = '.landing ul.points:has(> li:nth-child(4):last-child)';
    expect(rule(four)).toMatch(/grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
    expect(narrow).toContain(`${four} { grid-template-columns: minmax(0, 1fr); }`);
  });

  it('한국어 글은 낱말 단위로 줄을 바꾼다', () => {
    expect(rule('#intro > main.landing')).toMatch(/word-break: keep-all/);
  });
});
