import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { findSlots, render, type SourceBlock } from '../src/index';
import { MESSAGE_NUMBERS } from '../src/tables';

/**
 * 가이드의 예제는 문법이 바뀌면 함께 바뀌어야 한다.
 * 가이드 원고의 전용 블록이 모두 경고 없이 그려지는지 본다.
 * 일부러 틀린 예제는 울타리에 "mdv 경고예제" 라고 적는다.
 */
function blocksOf(file: string): { blocks: SourceBlock[]; intended: Set<string> } {
  const text = readFileSync(fileURLToPath(new URL(`../../../${file}`, import.meta.url)), 'utf8');
  const lines = text.split('\n');
  const blocks: SourceBlock[] = [];
  const intended = new Set<string>();
  for (let i = 0; i < lines.length; i++) {
    const open = /^```mdv(\s+\S+)?\s*$/.exec(lines[i]!);
    if (!open) continue;
    const end = lines.indexOf('```', i + 1);
    const id = `b${i}`;
    blocks.push({ id, source: lines.slice(i + 1, end).join('\n'), startLine: i + 2 });
    if (open[1]) intended.add(id);
    i = end;
  }
  return { blocks, intended };
}

describe('가이드의 예제', () => {
  it('모든 예제 문서의 그림과 로컬 이미지가 실제로 있다', () => {
    const root = new URL('../../../', import.meta.url);
    const file = (name: string) => readFileSync(new URL(name, root), 'utf8');
    const guide = file('docs/guide/syntax.md');
    const index = file('examples/README.md');
    const paths = [...index.matchAll(/\]\((\d\d-[\w-]+\.md)\)/g)].map((m) => 'examples/' + m[1]);
    expect(paths).toHaveLength(11);
    expect(guide.match(/image \.\.\/\.\.\/examples\/assets\/fig-a\.png/g)).toHaveLength(2);
    for (const path of [...paths, 'docs/guide/syntax.md', 'docs/guide/usage.md', 'docs/syntax-spec.md']) {
      const doc = file(path);
      const folder = new URL(path, root);
      for (const match of doc.matchAll(/(?:^|\n)!\[[^\]]*\]\(([^)]+)\)|\bimage (\.\.?\/[^\s`]+)/g)) {
        const url = new URL((match[1] ?? match[2])!, folder);
        expect(readFileSync(url).length, url.pathname).toBeGreaterThan(0);
      }
      if (path.startsWith('examples/')) {
        const { blocks } = blocksOf(path);
        expect(blocks.length).toBeGreaterThan(0);
        for (const result of render({ blocks, mode: 'embedded' }).blocks)
          expect(result.warnings, path).toEqual([]);
      }
    }
  });

  it('단독 파일로 변환한 주문 처리 예제의 단계 이름이 한 줄에 남는다', () => {
    const { blocks } = blocksOf('examples/11-authoring.md');
    const results = render({ blocks, mode: 'standalone', document: true }).blocks;
    for (const block of results.slice(1)) {
      for (const title of ['주문 접수', '결제 확인', '상품 검수'])
        expect(block.svg).toContain(`>${title}</text>`);
    }
  });

  it('주문 처리 예제에서 표 밖의 Markdown과 use가 같은 순서와 내용으로 그려진다', () => {
    const { blocks } = blocksOf('examples/11-authoring.md');
    expect(blocks).toHaveLength(3);
    const { blocks: results } = render({ blocks, mode: 'embedded', includeLayout: true });
    for (const block of results) {
      expect(block.warnings).toEqual([]);
      expect(block.status).toBe('drawn');
      expect(block.layout![0]!.children.map((n) => n.name)).toEqual(['접수', '결제', '검수', '출고']);
    }
    const slots = (block: SourceBlock) => findSlots([block]).map((slot) => slot.source);
    const bodies = slots(blocks[1]!);
    expect(bodies).toHaveLength(4);
    expect(bodies[2]).toContain('**포장 전 확인**\n\n- ');
    expect(slots(blocks[2]!)).toEqual(bodies);
    const plain = blocks[2]!.source.replace(' {fill: lightyellow}', '');
    const draw = (source: string) =>
      render({ blocks: [{ ...blocks[1]!, source }], mode: 'embedded' }).blocks[0]!.svg;
    expect(draw(plain)).toEqual(draw(blocks[1]!.source));
  });

  for (const file of ['docs/guide/syntax.md', 'docs/guide/usage.md', 'docs/guide/agents.md']) {
    it(`${file}: 모든 예제가 경고 없이 그려진다`, () => {
      const { blocks, intended } = blocksOf(file);
      expect(blocks.length).toBeGreaterThan(5);
      const result = render({ blocks, mode: 'embedded' });
      for (const block of result.blocks) {
        if (intended.has(block.id)) {
          expect(block.warnings.length, `경고 예제 ${block.id}`).toBeGreaterThan(0);
          continue;
        }
        const first = blocks.find((b) => b.id === block.id)!;
        expect(block.warnings, `${file} ${first.startLine}번째 줄의 예제`).toEqual([]);
        expect(['drawn', 'hidden', 'source', 'help']).toContain(block.status);
      }
    });
  }
});

/**
 * 문법 명세의 예제도 엔진과 어긋나면 안 된다. 명세의 코드 블록(언어 이름 없는 울타리)을 한 문서로 그려 본다.
 * 명세에는 정의와 사용, 설정 블록의 예제가 있어서 함께 그려야 서로를 찾는다.
 */
describe('문법 명세의 예제', () => {
  it('syntax-spec.md: 모든 예제가 경고 없이 그려진다', () => {
    const path = fileURLToPath(new URL('../../../docs/syntax-spec.md', import.meta.url));
    const lines = readFileSync(path, 'utf8').split('\n');
    const blocks: SourceBlock[] = [];
    for (let i = 0; i < lines.length; i++) {
      if (lines[i] !== '```') continue;
      const end = lines.indexOf('```', i + 1);
      expect(end, `${i + 1}번째 줄의 울타리가 닫히지 않음`).toBeGreaterThan(i);
      blocks.push({ id: `b${i}`, source: lines.slice(i + 1, end).join('\n'), startLine: i + 2 });
      i = end;
    }
    expect(blocks.length).toBeGreaterThan(10);
    const result = render({ blocks, mode: 'embedded' });
    for (const block of result.blocks) {
      const first = blocks.find((b) => b.id === block.id)!;
      expect(block.warnings, `syntax-spec.md ${first.startLine}번째 줄의 예제`).toEqual([]);
      expect(['drawn', 'hidden', 'source', 'help']).toContain(block.status);
    }
  });
});

describe('가이드의 진단과 칸 크기, 속성 우선순위', () => {
  it('11절의 표에 모든 진단 번호가 한 번씩 차례대로 있다', () => {
    const guide = readFileSync(new URL('../../../docs/guide/syntax.md', import.meta.url), 'utf8');
    const listed = [...guide.matchAll(/^\| MDV(\d{4}) \|/gm)].map((row) => Number(row[1]));
    expect(listed).toEqual(Object.values(MESSAGE_NUMBERS).sort((a, b) => a - b));
  });

  it('11절의 표에서 (오류)라고 적은 번호는 실제로 그림을 그리지 못한다', () => {
    const open = 'text\n  """\n  닫지 않은 글자';
    const cases: [ref: string, mode: 'embedded' | 'standalone', ...sources: string[]][] = [
      ['MDV1004', 'embedded', open],
      ['MDV1010', 'embedded', 'style 강조 {fill: lightblue}'],
      ['MDV4006', 'embedded', 'use 카드'],
      ['MDV4009', 'embedded', `define 카드\n${open}`, 'use 카드'],
      ['MDV5002', 'standalone', 'use 카드'],
    ];
    for (const [ref, mode, ...sources] of cases) {
      const blocks = sources.map((source, i) => ({ source, id: String(i), startLine: 1 }));
      const block = render({ mode, blocks }).blocks.at(-1)!;
      expect(block.status, ref).toBe('failed');
      expect(block.warnings.filter((w) => w.severity === 'fatal').map((w) => w.ref)).toEqual([ref]);
    }
    const guide = readFileSync(new URL('../../../docs/guide/syntax.md', import.meta.url), 'utf8');
    const marked = [...guide.matchAll(/^\| (MDV\d{4}) \|[^|]*\(오류\) \|/gm)].map((row) => row[1]);
    // 내부 오류(MDV9001)는 문서로 낼 수 없다
    expect(marked).toEqual([...cases.map(([ref]) => ref), 'MDV9001']);
  });

  const last = (...sources: string[]) =>
    render({
      mode: 'embedded',
      includeLayout: true,
      blocks: sources.map((source, i) => ({ source, id: String(i), startLine: 1 })),
    }).blocks.at(-1)!;
  it.each([
    ['{fill=red}', 'MDV2001'],
    ['{fill:red; border:dashed}', 'MDV2003'],
    ['{fill:red border:dashed}', 'MDV2003'],
    ['@40px', 'MDV2002'],
  ])('문법 가이드에 든 %s 오류를 실제 진단과 대조한다', (bad, ref) => {
    const b = last('box 글 ' + bad);
    expect(b.warnings.map((w) => w.ref)).toEqual([ref]);
    expect(b.svg).not.toContain('fill="#d9534f"');
    expect(b.svg).not.toContain('stroke-dasharray=');
    const guide = readFileSync(new URL('../../../docs/guide/syntax.md', import.meta.url), 'utf8');
    const example = guide.split('\n').find((line) => line.includes('`' + bad + '`'));
    expect(example).toContain(ref);
    expect(guide).toContain('| ' + ref + ' |');
  });

  it('6절 원고의 안쪽 cols는 바깥 rows의 간격을 물려받는다', () => {
    const { blocks } = blocksOf('docs/guide/syntax.md');
    const source = blocks.find((b) => b.source.includes('text .좁게 응답 시간'))!.source;
    for (const [text, width] of [
      [source, 307.2],
      [source.replace(', gap:0', ''), 297.6],
    ] as const) {
      const b = last(text);
      expect(b.warnings).toEqual([]);
      const first = b.layout![0]!.children[0]!.children[0]!;
      expect(first.frame.width).toBeCloseTo(width);
      expect(first.box.width).toBe(40);
    }
  });

  it('화면 비율이 없어도 부모가 직접 정한 높이를 나눈다', () => {
    const { blocks } = blocksOf('docs/guide/syntax.md');
    const source = blocks.find((b) => b.source.startsWith('rows {height:300, gap:0}'))?.source;
    expect(source).toBeDefined();
    const block = last(source!);
    expect(block.warnings).toEqual([]);
    expect(block.layout![0]!.children.map((n) => n.frame.height)).toEqual([120, 180]);
    const missing = last(source!.replace('height:300, ', ''));
    expect(missing.warnings).toMatchObject([
      { ref: 'MDV3002', message: expect.stringMatching(/ratio.*height.*함\.$/) },
    ]);
  });

  it('고정 높이에서 도형이 칸보다 크면 남은 행에 따라 넘침이 달라진다', () => {
    const source = 'ratio:16:9\nrows\n  box A @100 {height:150}\n  text B';
    for (const [suffix, height, codes] of [
      ['', 500, ['MDV3003']],
      [' @100', 450, []],
    ] as const) {
      const b = last(source + suffix);
      expect(b.layout![0]!.children[0]!.frame.height).toBe(150);
      expect(b.height).toBe(height);
      expect(b.warnings.map((w) => w.ref)).toEqual(codes);
    }
  });

  it('세로에서 나눌 높이가 정해졌을 때와 자동일 때의 같은 행을 비교한다', () => {
    const { blocks } = blocksOf('docs/guide/syntax.md');
    const source = blocks.find((b) => b.source.includes('cols @100 {height:150}'))?.source;
    expect(source).toBeDefined();
    for (const [prefix, height] of [
      ['', 150],
      ['ratio:16:9\n', 100],
    ] as const) {
      const b = last(prefix + source);
      expect(b.warnings).toEqual([]);
      expect(b.layout![0]!.children[0]!.frame.height).toBe(height);
    }
  });

  it('열을 나눌 때 일반 cols와 표에서 같은 상자의 크기 우선순위가 다르다', () => {
    const { blocks } = blocksOf('docs/guide/syntax.md');
    const source = blocks.find((b) => b.source.includes('$A = box A @40% {size:50%}'))?.source;
    expect(source).toBeDefined();
    const general = blocks.find((b) => b.source.startsWith('cols {widths:25% *,gap:0}'))?.source;
    expect(general).toContain('box A @40% {size:50%}');
    const table = last(source!);
    const cols = last(general!);
    expect([...table.warnings, ...cols.warnings]).toEqual([]);
    expect(table.layout![0]!.children[0]!.frame.width).toBe(192);
    expect(cols.layout![0]!.children[0]!.frame.width).toBe(384);
  });
  it('40% 칸과 그 안에 그린 폭 40 도형, 별도 영역의 폭을 구별한다', () => {
    const b = last(
      'style 좁게 {fill:blue,width:40}\ncols {gap:0}\n  text .좁게 응답 시간 @40% {fill:red}\n  rows {width:120}\n    text 값\n  text 나머지',
    );
    expect(b.warnings).toEqual([]);
    const [shape, region] = b.layout![0]!.children;
    expect(shape!.frame.width).toBeCloseTo(307.2);
    expect(shape!.box.width).toBe(40);
    expect(shape!.box.x - shape!.frame.x).toBeCloseTo((307.2 - 40) / 2);
    expect(region!.frame.width).toBe(120);
    expect(b.svg).toContain('fill="#d9534f"');
  });
  it('size와 widths를 순서대로 비교하고 단위 오류와 스타일 속성 오류를 구별한다', () => {
    const b = last(
      'cols {widths:90 90 90 90,gap:0}\n  text A @40 {size:50}\n    size:60\n  text B @40 {size:50}\n  text C @40\n  text D\n  text E',
    );
    expect(b.warnings).toEqual([]);
    expect(b.layout![0]!.children.map((n) => n.frame.width)).toEqual([60, 50, 40, 90, 528]);
    expect(last('text 글자 @40px').warnings.map((w) => w.ref)).toEqual(['MDV2002']);
    expect(last('style 잘못 {size:40}\ntext .잘못 글자').warnings.map((w) => w.ref)).toEqual(['MDV2005']);
  });
  it('글자 크기를 기본값에서 직접 속성까지 한 단계씩 덮어쓴다', () => {
    for (let expected = 14; expected <= 22; expected++) {
      const source = [
        'style 기본 {font-size:18}',
        'style 작게 {font-size:19}',
        'style 크게 {font-size:20}',
        expected >= 16 ? 'font-size:16' : '',
        expected >= 17 ? 'rows {font-size:17}' : 'rows',
        expected >= 18 ? '  rows {each:기본}' : '  rows',
        [
          '    text',
          expected >= 19 ? '.작게' : '',
          expected >= 20 ? '.크게' : '',
          '글자',
          expected >= 21 ? '{font-size:21}' : '',
        ]
          .filter(Boolean)
          .join(' '),
        expected >= 22 ? '      font-size:22' : '',
      ].join('\n');
      const b = expected >= 15 ? last('config\nfont-size:15', source) : last(source);
      expect(b.warnings).toEqual([]);
      const tag = /<text [^>]*>글자/.exec(b.svg!)![0];
      const size = (s: string) => /font-size="(\d+)"/.exec(s)?.[1];
      expect(Number(size(tag) ?? size(b.svg!))).toBe(expected);
    }
  });
});

it('그림 교체 안내의 한 줄을 그대로 쓰면 표에 이미지 자리가 생긴다', () => {
  const guide = readFileSync(new URL('../../../docs/guide/syntax.md', import.meta.url), 'utf8');
  const assignment = /`([^`\n]*image \.\.\/\.\.\/examples\/assets\/fig-a\.png)`/.exec(guide)?.[1];
  const source = 'table\n  | $그림 |\n  ' + assignment;
  const b = render({ mode: 'embedded', blocks: [{ id: 'image', source, startLine: 1 }] }).blocks[0]!;
  expect(b.warnings).toEqual([]);
  expect(b.slots).toMatchObject([{ source: '../../examples/assets/fig-a.png' }]);
});

/**
 * 에이전트용 안내(mdv guide)의 말이 실제 진단과 같은가. 진단이 바뀌면 안내도 고쳐야 한다.
 * 여기서 0건인 것이 mdv check 의 0건이다
 */
describe('에이전트용 안내', () => {
  const guide = readFileSync(new URL('../../../docs/guide/agents.md', import.meta.url), 'utf8');
  const warningsOf = (source: string) =>
    render({ mode: 'embedded', blocks: [{ id: 'a', source, startLine: 1 }] }).blocks[0]!.warnings;

  const pair = 'cols\n  box #a 가\n  box #b 나\n';
  const mistakes: [string, string, (line: string) => string][] = [
    ['rows:', 'rows', (line) => `${line}\n  box 가`],
    ['a -> b', '#a -> #b', (line) => pair + line],
    ['#a --> #b', '#a -> #b', (line) => pair + line],
    ['이름: 지민', '$이름 = 지민', (line) => `text $이름\n---\n${line}`],
    ['box 가 {fill=red}', 'box 가 {fill: red}', (line) => line],
    ['box 가 {fill: red; border: dashed}', 'box 가 {fill: red, border: dashed}', (line) => line],
    ['box 가 @40px', 'box 가 @40', (line) => `cols\n  ${line}\n  box 나`],
    ['box 가 {fill: $색}', 'box .강조 가', (line) => `style 강조 {fill: lightblue}\n${line}`],
    ['rect 가', 'box 가', (line) => line],
    ['text 안녕 $이름', 'text "안녕 $이름"', (line) => `${line}\n---\n$이름 = 지민`],
  ];

  it('흔한 실수 표에 있는 것은 모두 아래에서 대조한다', () => {
    const table = guide.split('## 흔한 실수')[1]!.split('\n## ')[0]!;
    const rows = [...table.matchAll(/^\| `([^`]+)` \| `([^`]+)` \|/gm)].map((m) => [m[1], m[2]]);
    expect(rows).toEqual(mistakes.map(([bad, good]) => [bad, good]));
  });

  it.each(mistakes)('%s 는 진단이 나고 %s 는 나지 않는다', (bad, good, wrap) => {
    expect(warningsOf(wrap(bad)).length).toBeGreaterThan(0);
    expect(warningsOf(wrap(good))).toEqual([]);
  });

  it.each([
    ['들여쓴 연결 줄', pair + '  #a -> #b'],
    ['들여쓰기의 탭', 'cols\n\tbox 가'],
  ])('%s 도 진단이 난다', (_, source) => expect(warningsOf(source).length).toBeGreaterThan(0));

  // 진단이 새로 생겨 이 시험이 깨지면, 안내의 "검사가 잡지 못하는 것"에서 그 항목을 뺀다
  it.each([
    ['<br>', 'box 가<br>나'],
    ['\\n', 'box 가\\n나'],
    ['`"""`를 넣은 도형 줄', 'box 제목\n  """\n  첫째\n  """'],
    ['좁은 도형', 'cols\n  box 좁은 자리에 다 들어가지 않는 긴 글자 {width: 60, height: 30}'],
    ['.스타일', 'box .강조 가'],
    ['text #태그', 'text #태그'],
    ['사이에 다른 도형', 'cols\n  box #a 가\n  box #b 나\n  box #c 다\n#a -> #c'],
  ])('검사가 잡지 못한다고 적은 %s 는 정말 진단이 없다', (name, source) => {
    expect(guide.split('## 검사가 잡지 못하는 것')[1]).toContain(name);
    expect(warningsOf(source)).toEqual([]);
  });

  it('한 쪽을 넘지 않는다', () => expect(guide.split('\n').length).toBeLessThanOrEqual(180));
});
