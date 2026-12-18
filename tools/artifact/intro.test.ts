import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { examplesOf } from './compose.mts';
import { diagnose } from '../../packages/markdown/src/index';
import { absoluteLinks, heroCheck, introMarkdown, introSource } from './intro.mts';
import { readExampleFiles } from './examples.mts';
import { mdvFences } from './fences.mts';

const EXAMPLE =
  '````markdown\n```mdv\nbox 가\n```\n````\n\n![위 블록이 그려진 모습](examples/images/a.svg)\n';

describe('소개 쪽 원고 (README 앞부분)', () => {
  it('설치 제목 앞까지만 쓴다', () => {
    const { text } = introSource(
      '# 이름\n\n한 줄 설명\n\n## 지원 대상\n\n표\n\n## 설치\n\n설치 글\n\n## 삭제\n',
    );
    expect(text).toContain('한 줄 설명');
    expect(text).toContain('## 지원 대상');
    expect(text).not.toContain('설치 글');
    expect(text).not.toContain('## 삭제');
  });

  it('설치 제목이 없으면 멈춘다 (어디까지 쓸지 모른다)', () => {
    expect(() => introSource('# 이름\n\n## 설치하기\n')).toThrow(/## 설치/);
  });

  it('Markdown 예시로 감싼 mdv 블록은 풀어서 그 자리에서 그리고, 바로 뒤의 그림 파일 줄은 뺀다', () => {
    const { text, dropped } = introSource(`# 이름\n\n${EXAMPLE}\n다음 글\n\n## 설치\n`);
    expect(text).toContain('```mdv\nbox 가\n```');
    expect(text).not.toContain('````markdown');
    expect(text).not.toContain('examples/images');
    expect(text).toContain('다음 글');
    expect(dropped).toEqual([]);
  });

  it('mdv 가 아닌 Markdown 예시는 그대로 둔다', () => {
    const { text } = introSource('# 이름\n\n````markdown\n# 제목\n````\n\n## 설치\n');
    expect(text).toContain('````markdown\n# 제목\n````');
  });

  it('artifact 에서 열리지 않는 그 밖의 그림(파일, 바깥 주소)은 빼고 알린다', () => {
    const { text, dropped } = introSource(
      '# 이름\n\n![배지](https://img.example/b.svg) 글\n\n![그림](docs/a.png)\n\n## 설치\n',
    );
    expect(text).not.toMatch(/!\[/);
    expect(text).toContain(' 글');
    expect(dropped).toEqual(['https://img.example/b.svg', 'docs/a.png']);
  });
});

describe('소개 쪽 링크', () => {
  const tag = '0.1.0-rc.1';

  it('가이드 원고 링크는 페이지 안의 쪽 이름으로 바꾼다', () => {
    expect(absoluteLinks('<a href="docs/guide/usage.md">사용</a>', tag)).toBe('<a href="#usage">사용</a>');
    expect(absoluteLinks('<a href="docs/guide/syntax.md#표">문법</a>', tag)).toBe(
      '<a href="#syntax">문법</a>',
    );
    expect(absoluteLinks('<a href="./docs/guide/playground.html">놀이터</a>', tag)).toBe(
      '<a href="#playground">놀이터</a>',
    );
  });

  it('그 밖의 상대 링크는 그 판의 GitHub 주소로 바꾼다', () => {
    expect(absoluteLinks('<a href="LICENSE">라이선스</a>', tag)).toBe(
      '<a href="https://github.com/intellicode-ml-st/markdown-visual-blocks/blob/0.1.0-rc.1/LICENSE">라이선스</a>',
    );
  });

  it('바깥 주소와 쪽 안 링크는 그대로 둔다', () => {
    const html = '<a href="https://example.test/x">x</a><a href="#h-1">y</a><a href="mailto:a@b.c">z</a>';
    expect(absoluteLinks(html, tag)).toBe(html);
  });
});

describe('소개 전용 문구 (tools/artifact/intro.md) 를 판의 예시와 합치기', () => {
  const EXAMPLES = [
    { label: '9. 연결선', source: '#a -> #b' },
    { label: '표: table', source: 'table\n  | 가 |' },
  ];
  const README = [
    '# 이름',
    '',
    '## 무엇이 좋아지나',
    '',
    '**전**: HTML 로 적는다.',
    '',
    '```html',
    '<table></table>',
    '```',
    '',
    '**후**: 보이는 모양대로',
    '적는다.',
    '',
    '```mdv',
    'table',
    '  | 가 |',
    '```',
    '',
    '### 그 밖에',
  ].join('\n');
  const merge = (copy: string) => introMarkdown(copy, { examples: EXAMPLES, readme: README });

  it('예시 목록의 항목 (**캡션** 예시 이름) 을 캡션 제목과 판의 mdv 블록으로 바꾼다', () => {
    const { text, warnings } = merge(
      '# 이름\n\n## 무엇을 그릴 수 있나\n\n- **흐름** 9. 연결선\n- **표** 표: table\n',
    );
    expect(text).toContain('### 흐름\n\n```mdv\n#a -> #b\n```');
    expect(text).toContain('### 표\n\n```mdv\ntable\n  | 가 |\n```');
    expect(text).not.toContain('- **흐름**');
    expect(warnings).toEqual([]);
  });

  it('첫 그림 구역도 같은 방식으로 판의 예시를 가져온다', () => {
    const { text } = merge('# 이름\n\n## 첫 그림\n\n- **한 장** 9. 연결선\n');
    expect(text).toContain('## 첫 그림\n\n### 한 장\n\n```mdv\n#a -> #b\n```');
  });

  it('판에 없는 예시 이름은 빼고 경고한다', () => {
    const { text, warnings } = merge(
      '## 무엇을 그릴 수 있나\n\n- **흐름** 9. 연결선\n- **없음** 99. 없는 예시\n',
    );
    expect(text).not.toContain('없음');
    expect(warnings).toEqual(['소개 문구의 예시를 판의 문법 가이드에서 찾지 못해 뺐다: 99. 없는 예시']);
  });

  it('정의 블록과 함께 여는 예시(여러 블록 문서)는 그림 하나로 넣지 못해 빼고 경고한다. 다음 예시는 남는다', () => {
    const doc = '```mdv\ndefine 회의록\nbox $제목\n```\n\n```mdv\nuse 회의록\n$제목 = 가\n```\n';
    const { text, warnings } = introMarkdown(
      '## 무엇을 그릴 수 있나\n\n- **회의** 회의록\n- **흐름** 9. 연결선\n',
      { examples: [{ label: '회의록', source: doc }, ...EXAMPLES], readme: README },
    );
    expect(mdvFences(text)).toEqual([{ heading: '흐름', source: '#a -> #b' }]);
    expect(warnings).toEqual([
      '소개 문구의 예시가 다른 블록의 정의를 써서 그림 하나로 넣지 못해 뺐다: 회의록',
    ]);
  });

  it('예시 원문에 백틱 울타리 줄이 있으면 더 긴 울타리로 감싼다', () => {
    const source = 'md\n  ```js\n  x\n  ```';
    const { text } = introMarkdown('## 무엇을 그릴 수 있나\n\n- **글** 코드\n', {
      examples: [{ label: '코드', source }],
      readme: README,
    });
    expect(mdvFences(text)).toEqual([{ heading: '글', source }]);
  });

  it('md 본문에 mdv 울타리를 적은 예시는 블록 하나라 그대로 넣는다 (정의를 쓰는 문서로 오인하지 않는다)', () => {
    const source = 'md\n  ```mdv\n  box 가\n  ```';
    const { text, warnings } = introMarkdown('## 무엇을 그릴 수 있나\n\n- **글** 코드\n', {
      examples: examplesOf(`## 코드\n\n\`\`\`\`mdv\n${source}\n\`\`\`\`\n`),
      readme: README,
    });
    expect(warnings).toEqual([]);
    expect(mdvFences(text)).toEqual([{ heading: '글', source }]);
  });

  it('전과 후 구역 뒤에는 README 의 전/후 짝을 그대로 붙인다 (그림은 판에서 온다)', () => {
    const { text } = merge('## 전과 후\n\n칸을 합친 표.\n\n## 원칙\n\n- **가.** 나\n');
    const pair = text.slice(text.indexOf('## 전과 후'), text.indexOf('## 원칙'));
    expect(pair).toContain('칸을 합친 표.');
    expect(pair).toContain('**전**: HTML 로 적는다.\n\n```html\n<table></table>\n```');
    expect(pair).toContain('**후**: 보이는 모양대로\n적는다.\n\n```mdv\ntable\n  | 가 |\n```');
    expect(pair).not.toContain('그 밖에');
  });

  it('README 에 전/후 짝이 없으면 전과 후 구역을 빼고 경고한다', () => {
    const { text, warnings } = introMarkdown('## 전과 후\n\n글.\n\n## 끝\n\n마무리.\n', {
      examples: EXAMPLES,
      readme: '# 이름\n\n글만 있다.\n',
    });
    expect(text).not.toContain('전과 후');
    expect(text).toContain('## 끝\n\n마무리.');
    expect(warnings).toEqual(['README 에서 **전**/**후** 짝을 찾지 못해 소개의 전과 후 구역을 뺐다']);
  });

  it('모르는 구역 이름은 경고하고 그대로 둔다', () => {
    const { text, warnings } = merge('## 원칙들\n\n글.\n');
    expect(text).toContain('## 원칙들\n\n글.');
    expect(warnings).toEqual([
      '소개 문구의 구역 이름이 정해진 것(첫 그림, 무엇을 그릴 수 있나, 전과 후, 원칙, 쓰는 곳, 끝)이 아니라 평범한 구역으로 둔다: 원칙들',
    ]);
  });
});

describe('첫 그림 단계 (mdv 울타리 여러 개)', () => {
  const fence = (body: string): string => `\`\`\`mdv\n${body}\n\`\`\`\n`;
  const STEPS: [string, string, string] = [
    'ratio: 16:9\nbox 가',
    'ratio: 16:9\nbox 가\nbox 나',
    'ratio: 16:9\nbox #가 가\nbox #나 나\n#가 -> #나',
  ];
  const COPY = `# 이름\n\n제목\n\n## 첫 그림\n\n${STEPS.map(fence).join('\n')}\n## 끝\n\n마지막\n`;
  const merge = (copy: string, check?: (source: string) => string[]) =>
    introMarkdown(copy, { examples: [], readme: '# 이름\n', check });

  it('울타리 여러 개는 한 사례의 단계가 되고 구역에는 끝 단계만 남는다', () => {
    const { text, cases, warnings } = merge(COPY);
    expect(cases).toEqual([{ name: '사례 1', steps: STEPS }]);
    expect(warnings).toEqual([]);
    expect(text).toContain(`### 첫 그림\n\n${fence(STEPS[2])}`);
    expect(text.match(/```mdv/g)).toHaveLength(1);
    expect(text).toContain('## 끝');
  });

  it('경고 난 중간 단계는 빼고 알린다', () => {
    const { cases, warnings } = merge(COPY, (s) => (s === STEPS[1] ? ['3줄: 모르는 종류'] : []));
    expect(cases[0]?.steps).toEqual([STEPS[0], STEPS[2]]);
    expect(warnings).toEqual(["소개 첫 그림 '사례 1'의 2번째 단계에 경고가 있어 뺐다: 3줄: 모르는 종류"]);
  });

  it('끝 단계에 경고가 나면 그 사례를 빼고, 남은 사례가 없으면 첫 그림을 뺀다', () => {
    const { text, cases, warnings } = merge(COPY, (s) => (s === STEPS[2] ? ['2줄: 이름 없음'] : []));
    expect(cases).toEqual([]);
    expect(text).not.toContain('```mdv');
    expect(text).not.toContain('## 첫 그림');
    expect(warnings).toEqual(["소개 첫 그림 '사례 1'의 끝 단계에 경고가 있어 뺐다: 2줄: 이름 없음"]);
  });

  it('남은 단계가 하나여도 사례다 (빈 편집기에서 친다)', () => {
    const { text, cases } = merge(COPY, (s) => (s === STEPS[2] ? [] : ['1줄: 틀림']));
    expect(cases).toEqual([{ name: '사례 1', steps: [STEPS[2]] }]);
    expect(text).toContain(fence(STEPS[2]));
  });

  it('울타리도 예제 참조도 없으면 예시 이름 방식 그대로', () => {
    const { text, cases } = introMarkdown('## 첫 그림\n\n- **흐름** 9. 연결선\n', {
      examples: [{ label: '9. 연결선', source: '#a -> #b' }],
      readme: '# 이름\n',
    });
    expect(cases).toEqual([]);
    expect(text).toContain('### 흐름\n\n```mdv\n#a -> #b\n```');
  });
});

describe('첫 그림 사례 (손으로 적은 사례와 판의 예제 참조)', () => {
  const fence = (body: string): string => `\`\`\`mdv\n${body}\n\`\`\`\n`;
  const FILES = { '01-flow': `# 01. 흐름도\n\n설명\n\n${fence('x')}\n${fence('y')}` };
  const merge = (hero: string, check?: (source: string) => string[]) =>
    introMarkdown(`# 이름\n\n## 첫 그림\n\n${hero}\n## 끝\n\n마지막\n`, {
      examples: [],
      readme: '# 이름\n',
      check,
      exampleFiles: FILES,
    });

  it('### 이름 뒤의 울타리와 예제 참조가 차례로 사례가 되고, 구역에는 첫 사례의 끝 그림만', () => {
    const { text, cases, warnings } = merge(`### 결제\n\n${fence('A')}\n${fence('B')}\n- 01-flow 2\n`);
    expect(cases).toEqual([
      { name: '결제', steps: ['A', 'B'] },
      { name: '흐름도', steps: ['y'] },
    ]);
    expect(warnings).toEqual([]);
    expect(text.match(/```mdv/g)).toHaveLength(1);
    expect(text).toContain(`### 첫 그림\n\n${fence('B')}`);
  });

  it('판에 없는 예제 파일이나 번호는 빼고 경고한다', () => {
    const { cases, warnings } = merge('- 01-flow 9\n- 99-none 1\n- 01-flow 1\n');
    expect(cases).toEqual([{ name: '흐름도', steps: ['x'] }]);
    expect(warnings).toEqual([
      '소개 첫 그림의 예제를 판에서 찾지 못해 뺐다: 01-flow 9',
      '소개 첫 그림의 예제를 판에서 찾지 못해 뺐다: 99-none 1',
    ]);
  });

  it('검사에서 경고가 난 예제는 빼고 경고한다', () => {
    const { cases, warnings } = merge('- 01-flow 2\n- 01-flow 1\n', (s) => (s === 'y' ? ['1줄: 나쁨'] : []));
    expect(cases).toEqual([{ name: '흐름도', steps: ['x'] }]);
    expect(warnings).toEqual(['소개 첫 그림의 예제 01-flow 2에 경고가 있어 뺐다: 1줄: 나쁨']);
  });

  it('### 없이 적은 사례의 이름은 끝 단계의 title', () => {
    const { cases } = merge(fence('title: 주문\nbox a'));
    expect(cases).toEqual([{ name: '주문', steps: ['title: 주문\nbox a'] }]);
  });

  it('예제 참조 줄 끝에 이름을 적으면 예제 제목 대신 그 이름', () => {
    const { cases } = merge('- 01-flow 2 둘째 흐름\n- 01-flow 1\n');
    expect(cases).toEqual([
      { name: '둘째 흐름', steps: ['y'] },
      { name: '흐름도', steps: ['x'] },
    ]);
  });

  it('손으로 적은 사례의 끝 단계가 경고면 그 사례만 빠진다', () => {
    const { cases, warnings } = merge(`### 결제\n\n${fence('A')}\n- 01-flow 1\n`, (s) =>
      s === 'A' ? ['1줄: 틀림'] : [],
    );
    expect(cases).toEqual([{ name: '흐름도', steps: ['x'] }]);
    expect(warnings).toEqual(["소개 첫 그림 '결제'의 끝 단계에 경고가 있어 뺐다: 1줄: 틀림"]);
  });

  // #50: 손으로 적은 사례도 예제 파일과 같은 규칙(markdown-it 울타리)으로 나눈다
  it.each([
    ['셋으로 열고 셋으로 닫으면', '```', '```'],
    ['넷으로 열고 넷으로 닫으면', '````', '````'],
    ['셋으로 열고 넷으로 닫으면', '```', '````'],
  ])('%s 사례 이름과 단계가 그대로다', (_, open, close) => {
    const { cases, warnings } = merge(
      `### 점검\n\n${open}mdv\nbox 점검\n${close}\n\n### 결제\n\n${fence('A')}\n${fence('B')}`,
    );
    expect(cases).toEqual([
      { name: '점검', steps: ['box 점검'] },
      { name: '결제', steps: ['A', 'B'] },
    ]);
    expect(warnings).toEqual([]);
  });

  // PR #51 리뷰 4: mdv 가 아닌 울타리 안의 줄을 사례 이름, 예제 참조, 구역 경계로 읽었다
  it.each([
    ['사례 이름 줄', '### 가짜'],
    ['예제 참조 줄', '- 01-flow 1'],
    ['구역 제목 줄', '## 가짜'],
  ])('다른 언어 울타리 안의 %s은 읽지 않는다', (_, line) => {
    const { cases, warnings } = merge(
      `### 점검\n\n${fence('box 첫')}\n\`\`\`text\n${line}\n\`\`\`\n\n${fence('box 둘')}`,
    );
    expect(cases).toEqual([{ name: '점검', steps: ['box 첫', 'box 둘'] }]);
    expect(warnings).toEqual([]);
  });

  it('md 본문에 백틱 세 개 울타리가 든 원문은 긴 울타리로 적으면 한 단계다', () => {
    const body = 'md\n  ```mdv\n  box 가\n  ```\n  끝';
    const { cases } = merge(`### 글\n\n\`\`\`\`mdv\n${body}\n\`\`\`\`\n\n- 01-flow 1\n`);
    expect(cases).toEqual([
      { name: '글', steps: [body] },
      { name: '흐름도', steps: ['x'] },
    ]);
  });

  it('참조한 예제의 원문에 백틱 울타리 줄이 있으면 구역의 끝 그림을 더 긴 울타리로 감싼다', () => {
    const body = 'md\n  ```mdv\n  box 가\n  ```\n  last';
    const { text, cases } = introMarkdown('# 이름\n\n## 첫 그림\n\n- 02-md 1\n\n## 끝\n\n마지막\n', {
      examples: [],
      readme: '# 이름\n',
      exampleFiles: { '02-md': `# 02. 글\n\n\`\`\`\`mdv\n${body}\n\`\`\`\`\n` },
    });
    expect(cases).toEqual([{ name: '글', steps: [body] }]);
    expect(mdvFences(text).map((f) => f.source)).toEqual([body]);
  });
});

describe('첫 그림 검사 (판의 진단기)', () => {
  const inner = 'md\n  ```mdv\n  box 하나\n  ```\n';
  /** 02-md 의 첫 블록은 백틱 네 개 울타리 안에 body 를 적은 것, 01-flow 는 바른 블록 하나 */
  const merge = (body: string) =>
    introMarkdown('# 이름\n\n## 첫 그림\n\n- 02-md 1\n- 01-flow 1\n\n## 끝\n\n마지막\n', {
      examples: [],
      readme: '# 이름\n',
      check: heroCheck(diagnose),
      exampleFiles: {
        '02-md': `# 02. 글\n\n\`\`\`\`mdv\n${body}\n\`\`\`\`\n`,
        '01-flow': '# 01. 흐름도\n\n```mdv\nbox 가\n```\n',
      },
    });

  it('md 본문에 울타리를 적은 원문도 안쪽 닫는 줄 뒤까지 검사해, 경고가 있으면 원문 기준 줄로 알리고 그 사례를 뺀다', () => {
    const { cases, warnings } = merge(`${inner}box 끝 {fill: bluuu}`);
    expect(cases.map((c) => c.name)).toEqual(['흐름도']);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/^소개 첫 그림의 예제 02-md 1에 경고가 있어 뺐다: 5줄: /);
  });

  it('안쪽 닫는 줄 뒤가 바른 글이면 경고 없이 넣는다', () => {
    const body = `${inner}box 끝`;
    const { cases, warnings } = merge(body);
    expect(warnings).toEqual([]);
    expect(cases).toEqual([
      { name: '글', steps: [body] },
      { name: '흐름도', steps: ['box 가'] },
    ]);
  });
});

describe('저장소의 소개 문구 (tools/artifact/intro.md)', () => {
  const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');
  /** 지금 저장소의 examples/ (빌드는 판의 것을 읽는다) */
  const exampleFiles = readExampleFiles(fileURLToPath(new URL('../../examples/', import.meta.url)));

  it('정해진 구역만 쓰고, 예시 이름은 지금의 문법 가이드에, 전/후 짝은 지금의 README 에 있다', () => {
    const { warnings } = introMarkdown(read('./intro.md'), {
      examples: examplesOf(read('../../docs/guide/syntax.md')),
      readme: introSource(read('../../README.md')).text,
      exampleFiles,
      check: heroCheck(diagnose),
    });
    expect(warnings).toEqual([]);
  });

  it('첫 그림은 결제 흐름(6단계), 흐름도, 손으로 적은 도형과 색(5단계), 그다음 예제 5개', () => {
    const { cases } = introMarkdown(read('./intro.md'), {
      examples: examplesOf(read('../../docs/guide/syntax.md')),
      readme: introSource(read('../../README.md')).text,
      exampleFiles,
    });
    expect(cases.map((c) => c.name)).toEqual([
      '결제 흐름',
      '흐름도',
      '도형과 색',
      '화면 나누기',
      '표',
      '표 안에 그림 넣기',
      '조각 되풀이',
      '한 장 요약',
    ]);
    expect(cases.map((c) => c.steps.length)).toEqual([6, 1, 5, 1, 1, 1, 1, 1]);
  });

  it('도형과 색은 스타일 이름만 정해 묶은 뒤 모양을 바꿔 가다가 판의 예제(02-shapes 3번)와 같은 끝에 닿는다', () => {
    const { cases } = introMarkdown(read('./intro.md'), {
      examples: examplesOf(read('../../docs/guide/syntax.md')),
      readme: introSource(read('../../README.md')).text,
      exampleFiles,
    });
    const steps = cases[2]?.steps ?? [];
    expect(steps[0]).toMatch(/^style done\nstyle todo\ncols\n/);
    expect(steps[0]).not.toContain('{');
    const blocks = [...(exampleFiles['02-shapes'] ?? '').matchAll(/```mdv\n([\s\S]*?)\n```/g)];
    expect(steps.at(-1)?.replace(/\n+$/, '')).toBe(blocks[2]?.[1]);
  });

  it('원칙은 쓰기 편한 것부터: 코드 몇 줄, 모양을 한 번만 정하기(스타일과 양식), AI, 어디서나 같은 그림. 끝은 짧게 권한다', () => {
    const copy = read('./intro.md');
    const section = (name: string): string => {
      const from = copy.indexOf(`## ${name}\n`);
      const to = copy.indexOf('\n## ', from + 1);
      return copy.slice(from, to < 0 ? undefined : to);
    };
    const points = [...section('원칙').matchAll(/^- \*\*(.+?)\*\*(.*)$/gm)];
    expect(points.map((m) => m[1])).toEqual([
      '코드 몇 줄이면 됩니다.',
      '모양은 한 번만 정합니다.',
      'AI가 쓴 것도 바로 고칩니다.',
      '어디서 열어도 같은 그림.',
    ]);
    expect(points[1]?.[2]).toMatch(/스타일[^.]*양식/);
    expect(section('끝').replace('## 끝', '').trim()).toBe('시작해 보세요.');
  });

  it('첫 그림 단계가 있으면 앞뒤 단계가 서로 다르다', () => {
    const { cases } = introMarkdown(read('./intro.md'), {
      examples: examplesOf(read('../../docs/guide/syntax.md')),
      readme: introSource(read('../../README.md')).text,
      exampleFiles,
    });
    const steps = cases[0]?.steps ?? [];
    steps.forEach((step, i) => {
      if (i > 0) expect(step).not.toBe(steps[i - 1]);
    });
  });
});
