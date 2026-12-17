import { describe, expect, it } from 'vitest';
import {
  type GuidePart,
  type PageParts,
  composePage,
  examplesOf,
  pageFingerprint,
  prefixIds,
  rewritePageLinks,
  usageForArtifact,
} from './compose.mts';
import { PAGES } from './ids.mts';
import { LANDING_CSS } from './landing.mts';
import { THEME_CSS } from './theme.mts';

const TAG = '0.1.0-rc.1';
const SOURCE = `https://github.com/intellicode-ml-st/markdown-visual-blocks/tree/${TAG}`;

/** 두 가이드가 똑같이 h-1, h-2 를 가진다. 지금 가이드 빌드가 쪽마다 번호를 새로 매기기 때문이다 */
const part = (body: string): GuidePart => ({
  body,
  headings: [
    { level: 2, text: '가', id: 'h-1' },
    { level: 2, text: '나', id: 'h-2' },
  ],
});

const PARTS: PageParts = {
  tag: TAG,
  banner: `/*! MD Visual Block ${TAG} | GPL-3.0-only | 소스: ${SOURCE} */`,
  style: 'body { margin: 0; }',
  intro: part(
    '<h1 id="h-1">이름</h1><p>한 줄 설명</p><h2 id="h-2">원칙</h2><p><a href="LICENSE">라이선스</a></p><h2 id="h-3">끝</h2><p>마무리.</p>',
  ),
  readme: part(
    '<h1 id="h-1">이름</h1><blockquote><p>개발 중인 판입니다.</p></blockquote><h2 id="h-2">가</h2>',
  ),
  syntax: part('<h2 id="h-1">가</h2><p><a href="playground.html">플레이그라운드</a></p><h2 id="h-2">나</h2>'),
  usage: part(
    '<h2 id="h-1">가</h2><p><a href="syntax.html">문법 가이드</a>, <a href="syntax.html#h-2">나</a></p><h2 id="h-2">나</h2>',
  ),
  examples: [{ label: '가', source: 'box 가' }],
  heroCases: [],
  script: 'console.log(1);',
  licenseText: 'GNU GENERAL PUBLIC LICENSE <b>3</b>',
  noticeText: '외부 코드 고지 markdown-it <MIT>',
};

const ids = (html: string): string[] => [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1] ?? '');
const hashLinks = (html: string): string[] => [...html.matchAll(/href="#([^"]*)"/g)].map((m) => m[1] ?? '');

describe('한 페이지 합치기', () => {
  const html = composePage(PARTS);

  it('HTML 문서로 시작하고, 창 제목은 저장소 이름이며 그 바로 뒤에 검색용 설명이 있다', () => {
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).toMatch(
      /<title>markdown-visual-blocks<\/title>\s*<meta name="claude:search" content="[^"]{1,599}">/,
    );
  });

  it('제목으로 갈 때 위 막대에 가리지 않게, 가이드 모양의 이동 여백을 막대 높이만큼 늘린다', () => {
    const page = composePage({ ...PARTS, style: 'html { scroll-padding-top: 16px; }' });
    const rules = [...page.matchAll(/scroll-padding-top:\s*([^;}]+)/g)].map((m) => m[1]?.trim());
    expect(rules.at(-1)).toBe('calc(var(--top) + 16px)');
  });

  it('페이지 전체 모양은 판의 가이드 모양 뒤에, 소개 쪽 모양 앞에 싣는다 (같은 무게의 선택자는 뒤의 것이 이긴다)', () => {
    const page = composePage({ ...PARTS, style: '/* 가이드 */' });
    const guide = page.indexOf('/* 가이드 */');
    const theme = page.indexOf(THEME_CSS);
    expect(guide).toBeGreaterThan(-1);
    expect(theme).toBeGreaterThan(guide);
    expect(page.indexOf(LANDING_CSS)).toBeGreaterThan(theme);
  });

  it('바닥과 스크립트 맨 앞에: 엔진과 가이드는 그 판의 태그, 페이지 틀은 dev 브랜치의 tools/artifact', () => {
    const frame = 'https://github.com/intellicode-ml-st/markdown-visual-blocks/tree/dev/tools/artifact';
    const footer = /<footer class="site">([\s\S]*?)<\/footer>/.exec(html)?.[1] ?? '';
    expect(footer).toContain(`href="${SOURCE}"`);
    expect(footer).toContain(`href="${frame}"`);
    expect(footer).toMatch(/엔진/);
    expect(footer).toMatch(/페이지 틀/);
    const script = /<script>(\/\*! MD Visual Block[\s\S]*?)<\/script>/.exec(html)?.[1] ?? '';
    expect(script.split('\n')[1]).toContain(frame);
  });

  it('그 판의 소스 링크와 라이선스 이름을 담는다', () => {
    expect(html).toContain(SOURCE);
    expect(html).toContain('GPL-3.0-only');
  });

  it('artifact 에서 깨지는 것(내려받기, 주소에 담은 내용, 다른 쪽 파일 링크, 화면 모드 단추)이 없다', () => {
    for (const broken of [
      'download',
      '#src=',
      'playground.html',
      'syntax.html',
      'usage.html',
      'mdv-guide-theme',
    ]) {
      expect(html, broken).not.toContain(broken);
    }
  });

  it('소개와 두 가이드의 제목 id 가 겹치지 않고, 쪽 안 링크는 모두 있는 곳을 가리킨다', () => {
    const all = ids(html);
    expect(new Set(all).size).toBe(all.length);
    for (const target of hashLinks(html)) {
      expect((PAGES as readonly string[]).includes(target) || all.includes(target), target).toBe(true);
    }
  });

  it('소개가 처음 보이고 나머지 쪽은 숨어 있다', () => {
    expect(html).toMatch(/<section id="intro">/);
    expect(html).toMatch(/<section id="playground" hidden>/);
    expect(html).toMatch(/<section id="syntax" hidden>/);
    expect(html).toMatch(/<section id="usage" hidden>/);
  });

  it('소개 쪽은 첫 화면(hero)에 바로 써 보기, 문법 가이드, 설치 방법 단추를 둔다', () => {
    const intro = /<section id="intro">([\s\S]*?)<\/section>/.exec(html)?.[1] ?? '';
    expect(intro).toMatch(/<div class="hero">[\s\S]*<h1[^>]*>[\s\S]*<div class="cta"/);
    expect(intro).toContain(
      '<a href="#playground">바로 써 보기</a><a href="#syntax">문법 가이드</a><a href="#usage">설치 방법</a>',
    );
  });

  it('페이지 밖에서 불러오는 것은 Google Fonts 의 글꼴뿐이다 (artifact 가 허락하는 곳)', () => {
    const external = [...html.matchAll(/<(?:link|script)[^>]+(?:href|src)="(https?:[^"]+)"/g)].map(
      (m) => m[1] ?? '',
    );
    expect(external.length).toBeGreaterThan(0);
    for (const url of external) expect(url, url).toMatch(/^https:\/\/fonts\.(googleapis|gstatic)\.com(\/|$)/);
  });

  it('좁은 화면에서는 쪽 단추 줄만 옆으로 밀리고 페이지는 넓어지지 않는다', () => {
    // flex 항목은 min-width 가 내용 너비라, 0 으로 두어야 overflow-x 가 듣는다
    expect(html).toMatch(/header\.top \.tabs \{[^}]*min-width: 0/);
    expect(html).toMatch(/header\.top \.brand \{[^}]*white-space: nowrap/);
  });

  it('직접 고쳐 보기 단추(늘 보인다)가 원문 첫 줄을 가리지 않게 원문 위에 자리를 둔다', () => {
    expect(html).toMatch(/\.mdv-source:has\(> \.try\) > pre \{[^}]*padding-top: \d+px/);
  });

  it('설치 방법 단추는 사용 가이드의 설치 제목으로 간다', () => {
    const withInstall = composePage({
      ...PARTS,
      usage: {
        body: '<h2 id="h-1">가</h2><h2 id="h-2">2. 설치와 띄우기</h2>',
        headings: [
          { level: 2, text: '가', id: 'h-1' },
          { level: 2, text: '2. 설치와 띄우기', id: 'h-2' },
        ],
      },
    });
    expect(withInstall).toContain('<a href="#usage-h-2">설치 방법</a>');
  });

  it('소개 쪽은 README 의 알림을 첫 화면에 두고, 끝에서 그 판의 README 전체로 보낸다', () => {
    expect(html).toContain('<p class="note">개발 중인 판입니다.</p>');
    expect(html).toContain(
      `<a class="readme" href="https://github.com/intellicode-ml-st/markdown-visual-blocks/blob/${TAG}/README.md">`,
    );
  });

  it('소개의 상대 링크는 그 판의 GitHub 주소로 간다', () => {
    expect(html).toContain(
      `href="https://github.com/intellicode-ml-st/markdown-visual-blocks/blob/${TAG}/LICENSE"`,
    );
  });

  it('고지 글은 HTML 로 해석되지 않게 넣는다', () => {
    expect(html).toContain('GNU GENERAL PUBLIC LICENSE &lt;b&gt;3&lt;/b&gt;');
    expect(html).toContain('markdown-it &lt;MIT&gt;');
  });

  it('예제 JSON 이스케이프: 원문에 </script> 나 <!-- 가 있어도 페이지가 깨지지 않고 원문 그대로 읽힌다', () => {
    const source = 'box </script><!-- x';
    const page = composePage({ ...PARTS, examples: [{ label: '가', source }] });
    expect(page).not.toContain(source);
    const json =
      /<script type="application\/json" id="pg-examples">([\s\S]*?)<\/script>/.exec(page)?.[1] ?? '';
    expect(JSON.parse(json)).toEqual([{ label: '가', source }]);
  });

  it('첫 그림 사례 목록을 JSON 으로 싣고 < 를 이스케이프한다', () => {
    const heroCases = [
      { name: '가 </script>', steps: ['ratio: 16:9\nbox </script><!-- x', 'ratio: 16:9\nbox 나'] },
    ];
    const page = composePage({ ...PARTS, heroCases });
    expect(page).not.toContain('</script><!-- x');
    const json =
      /<script type="application\/json" id="hero-cases">([\s\S]*?)<\/script>/.exec(page)?.[1] ?? '';
    expect(JSON.parse(json)).toEqual(heroCases);
  });

  it('사례가 하나라도 있으면 소개 첫 그림이 typing 틀', () => {
    const block =
      '<div class="mdv-block" data-mdv-id="b1" data-mdv-source="box 나"><div class="mdv-source"><pre><code>box 나</code></pre></div></div>';
    const intro = part(
      `<h1 id="h-1">이름</h1><p>제목</p><h2 id="h-2">첫 그림</h2><h3 id="h-3">첫 그림</h3>${block}`,
    );
    expect(composePage({ ...PARTS, intro, heroCases: [{ name: '가', steps: ['box 나'] }] })).toContain(
      'class="fig typing"',
    );
    expect(composePage({ ...PARTS, intro, heroCases: [] })).not.toContain('class="fig typing"');
  });

  it('사례 목록이 바뀌면 지문이 바뀐다', () => {
    expect(pageFingerprint({ ...PARTS, heroCases: [{ name: '가', steps: ['a'] }] })).not.toBe(
      pageFingerprint({ ...PARTS, heroCases: [{ name: '가', steps: ['b'] }] }),
    );
  });

  it('스크립트 안의 </script> 가 스크립트 요소를 일찍 닫지 않는다', () => {
    const page = composePage({ ...PARTS, script: 'const s = "</script>";' });
    expect(page.match(/<\/script>/g)?.length).toBe(page.match(/<script[\s>]/g)?.length);
  });

  it('스크립트 맨 앞에 판이 든 고지 한 줄, 그다음 페이지 틀 안내 한 줄이 온다', () => {
    const script = html.slice(html.indexOf(`<script>${PARTS.banner}\n`));
    expect(script).toMatch(/^<script>[^\n]*\n\/\*! 이 페이지의 틀[^\n]*\*\/\nconsole\.log\(1\);<\/script>/);
  });
});

describe('판, 지문 표시', () => {
  it('처음 12줄 안에 판과 지문이 있다', () => {
    const head = composePage(PARTS).split('\n').slice(0, 12).join('\n');
    expect(head).toMatch(/<meta name="mdv-artifact" content="0\.1\.0-rc\.1 sha256:[0-9a-f]{64}">/);
  });

  it('판만 다른 두 페이지는 지문이 같고, 본문이 다르면 다르다', () => {
    const next = { ...PARTS, tag: '0.1.0-rc.2', banner: '/*! MD Visual Block 0.1.0-rc.2 */' };
    expect(pageFingerprint(next)).toBe(pageFingerprint(PARTS));
    // 묶은 스크립트에는 엔진의 판 상수가 들어 있다 (판 올리기가 이 상수를 바꾼다)
    const engine = (tag: string, rest = 'f()'): PageParts => ({
      ...PARTS,
      tag,
      banner: `/*! MD Visual Block ${tag} */`,
      script: `var Qi="${tag}";${rest}`,
    });
    expect(pageFingerprint(engine('0.1.0-rc.2'))).toBe(pageFingerprint(engine('0.1.0-rc.1')));
    expect(pageFingerprint(engine('0.1.0-rc.2', 'g()'))).not.toBe(pageFingerprint(engine('0.1.0-rc.1')));
    expect(composePage(engine('0.1.0-rc.2'))).toContain('var Qi="0.1.0-rc.2"');
    expect(pageFingerprint({ ...PARTS, syntax: part('<p>다른 본문</p>') })).not.toBe(pageFingerprint(PARTS));
    expect(pageFingerprint(PARTS)).toMatch(/^sha256:[0-9a-f]{64}$/);
  });
});

describe('쪽 링크와 id', () => {
  it('다른 쪽 파일 링크를 같은 페이지 안의 이름으로 바꾼다', () => {
    expect(rewritePageLinks('<a href="syntax.html#h-3">')).toBe('<a href="#syntax-h-3">');
    expect(rewritePageLinks('<a href="usage.html">')).toBe('<a href="#usage">');
    expect(rewritePageLinks('<a href="playground.html#src=box">')).toBe('<a href="#playground">');
    expect(rewritePageLinks('<a href="https://example.com">')).toBe('<a href="https://example.com">');
  });

  it('제목 id 와 그것을 가리키는 링크에 쪽 이름을 붙인다', () => {
    const got = prefixIds(
      { body: '<h2 id="h-2">가</h2><a href="#h-2">', headings: [{ level: 2, text: '가', id: 'h-2' }] },
      'syntax',
    );
    expect(got.body).toBe('<h2 id="syntax-h-2">가</h2><a href="#syntax-h-2">');
    expect(got.headings).toEqual([{ level: 2, text: '가', id: 'syntax-h-2' }]);
  });
});

describe('예제 목록', () => {
  it('같은 제목 아래 두 번째 예제부터 번호를 붙인다', () => {
    const markdown = [
      '## 가',
      '```mdv',
      'box 1',
      '```',
      '```mdv',
      'box 2',
      '```',
      '## 나',
      '```mdv',
      'box 3',
      '```',
    ].join('\n');
    expect(examplesOf(markdown)).toEqual([
      { label: '가', source: 'box 1' },
      { label: '가 (2)', source: 'box 2' },
      { label: '나', source: 'box 3' },
    ]);
  });

  it('닫는 줄 끝에 빈칸이 있어도 예제를 합치지 않고, 닫히지 않아도 끝난다', () => {
    expect(examplesOf('## 가\n```mdv\nbox 1\n```  \n```mdv\nbox 2\n```\n')).toEqual([
      { label: '가', source: 'box 1' },
      { label: '가 (2)', source: 'box 2' },
    ]);
    expect(examplesOf('## 가\n```mdv\nbox 1\n')).toEqual([{ label: '가', source: 'box 1' }]);
  });

  it('다른 블록의 정의를 쓰는 예제는 그 정의 블록과 함께 Markdown 문서로 연다', () => {
    const markdown =
      '## 양식\n```mdv\ndefine 회의록\nrows\n  box $제목\n```\n\n```mdv\nuse 회의록\n$제목 = 주간\n```\n';
    const [define, use] = examplesOf(markdown);
    expect(define?.source).toBe('define 회의록\nrows\n  box $제목');
    expect(use?.source).toBe(
      '```mdv\ndefine 회의록\nrows\n  box $제목\n```\n\n```mdv\nuse 회의록\n$제목 = 주간\n```\n',
    );
  });
});

describe('사용 가이드를 artifact 에 맞추기', () => {
  const ROW =
    '| 플레이그라운드 | 위쪽의 **HTML로 변환** 단추. `playground_converted.html`을 내려받음 | 화면에서 실제로 잼 | 서식 있음 |';

  it('플레이그라운드 변환은 내려받기가 아니라 결과 칸과 복사라고 적는다. 파일로 연 플레이그라운드의 내려받기도 함께', () => {
    const { text, warnings } = usageForArtifact(`앞\n${ROW}\n뒤`);
    expect(warnings).toEqual([]);
    const row = text.split('\n')[1] ?? '';
    expect(row).toMatch(/결과 칸/);
    expect(row).toMatch(/복사/);
    expect(row).toContain('파일로 연 플레이그라운드는 `playground_converted.html`을 내려받음');
    expect(text.startsWith('앞\n')).toBe(true);
    expect(text.endsWith('\n뒤')).toBe(true);
  });

  it('내려받기를 말하는데 고칠 문장을 찾지 못하면 경고한다. 말하지 않으면 그대로', () => {
    expect(usageForArtifact('`playground_converted.html` 파일을 받습니다').warnings).toHaveLength(1);
    expect(usageForArtifact('플레이그라운드 설명')).toEqual({ text: '플레이그라운드 설명', warnings: [] });
  });
});
