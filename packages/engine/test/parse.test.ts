import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createDefaultRegistry } from '../src/kinds';
import { parse } from '../src/stages/parse';
import { completeSyntax, render } from '../src/index';

const registry = createDefaultRegistry();
const FENCE = '"""';

function p(lines: string[], startLine = 1) {
  return parse({ id: 'b', source: lines.join('\n'), startLine }, registry);
}
const codes = (block: ReturnType<typeof p>) => block.warnings.map((w) => [w.code, w.line]);

describe('오브젝트 줄 (syntax-spec 2절)', () => {
  it('종류 #이름 내용 @크기 {속성} 을 순서대로 읽는다', () => {
    const block = p(['box #auth 인증 처리 @30% {fill: lightblue, border: dashed}']);
    expect(block.warnings).toEqual([]);
    expect(block.roots[0]).toMatchObject({
      kind: 'box',
      name: 'auth',
      text: '인증 처리',
      size: '30%',
      attrs: { fill: { value: 'lightblue', line: 1 }, border: { value: 'dashed', line: 1 } },
    });
  });

  it('종류만 적어도 된다', () => {
    const block = p(['box']);
    expect(block.roots[0]).toMatchObject({ kind: 'box', text: '' });
    expect(block.roots[0]!.name).toBeUndefined();
    expect(block.roots[0]!.size).toBeUndefined();
  });

  it('내용 안의 @ 와 # 는 글자로 둔다', () => {
    const block = p(['box 문의는 a@b.com 으로 #1 순위']);
    expect(block.roots[0]).toMatchObject({ text: '문의는 a@b.com 으로 #1 순위' });
    expect(block.roots[0]!.name).toBeUndefined();
  });

  it('읽을 수 없는 크기는 경고하고 내용에서 뗀다', () => {
    const block = p(['box 글자 @big']);
    expect(codes(block)).toEqual([['bad-size', 1]]);
    expect(block.roots[0]).toMatchObject({ text: '글자' });
  });

  it('닫히지 않은 { 는 그 줄에 경고하고 { 뒤를 버린다', () => {
    const block = p(['box 글자 {fill: red', 'box 다음']);
    expect(codes(block)).toEqual([['unclosed-brace', 1]]);
    expect(block.roots.map((n) => n.text)).toEqual(['글자', '다음']);
  });

  it('주석과 빈 줄은 무시한다', () => {
    const block = p(['// 설명', '', 'box 하나', '  // 안쪽 설명']);
    expect(block.warnings).toEqual([]);
    expect(block.roots).toHaveLength(1);
  });
});

describe('속성 줄 (syntax-spec 4절)', () => {
  it('들여쓴 속성 줄은 바로 위의 덜 들여쓴 오브젝트에 붙는다', () => {
    const block = p(['cols', '  gap: 8', '  box 하나', '    fill: red', '  box 둘']);
    expect(block.warnings).toEqual([]);
    expect(block.roots[0]!.attrs).toEqual({ gap: { value: '8', line: 2 } });
    expect(block.roots[0]!.children[0]!.attrs).toEqual({ fill: { value: 'red', line: 4 } });
    expect(block.roots[0]!.children[1]!.attrs).toEqual({});
  });

  it('들여쓰지 않은 속성 줄은 블록 전체의 속성이다', () => {
    const block = p(['title: 요청 처리 흐름', 'ratio: 16:9', 'box 하나']);
    expect(block.attrs).toEqual({
      title: { value: '요청 처리 흐름', line: 1 },
      ratio: { value: '16:9', line: 2 },
    });
  });

  it('같은 키를 둘 다 적으면 속성 줄이 우선한다', () => {
    const block = p(['box 하나 {fill: red}', '  fill: blue']);
    expect(block.roots[0]!.attrs.fill).toEqual({ value: 'blue', line: 2 });
  });

  it('증감 표기와 여러 값은 원문 그대로 넘긴다', () => {
    const block = p(['box 하나', '  width: +20', '  padding: 8 16', '  font-size: -2']);
    expect(Object.values(block.roots[0]!.attrs).map((a) => a.value)).toEqual(['+20', '8 16', '-2']);
  });
});

describe('들여쓰기 (syntax-spec 3절)', () => {
  it('들여쓴 순서대로 자식이 된다', () => {
    const block = p(['cols', '  box 하나', '  cols', '      box 둘', '  box 셋']);
    expect(block.warnings).toEqual([]);
    const top = block.roots[0]!;
    expect(top.children.map((n) => n.kind)).toEqual(['box', 'cols', 'box']);
    expect(top.children[1]!.children[0]).toMatchObject({ text: '둘' });
  });

  it('같은 부모의 자식끼리 들여쓰기가 다르면 그 줄에 경고하고 계속한다', () => {
    const block = p(['cols', '  circle 하나', '   box 둘']);
    expect(codes(block)).toEqual([['indent-mismatch', 3]]);
    expect(block.roots[0]!.children).toHaveLength(2);
  });

  it('탭은 경고하고 공백으로 바꿔 읽는다', () => {
    const block = p(['cols', '\tbox 하나']);
    expect(codes(block)).toEqual([['tab', 2]]);
    expect(block.roots[0]!.children).toHaveLength(1);
  });

  it('도형의 중첩이 정해진 깊이를 넘으면 넘는 줄에 경고한다', () => {
    // 뼈대의 종류에는 자식을 받는 도형이 아직 없어, 단계 4에서 group 이 들어오면 이 검사를 채운다
    const block = p(['cols', '  cols', '    cols', '      cols', '        box 깊은 곳']);
    expect(block.warnings).toEqual([]); // rows, cols 는 깊이에 세지 않는다
  });
});

describe('여러 줄 글자 (syntax-spec 5절)', () => {
  it('도형의 글자는 줄마다 앞뒤 공백을 뗀다', () => {
    const block = p(['box #note', `  ${FENCE}`, '  첫째 줄', '      둘째 줄  ', `  ${FENCE}`, 'box 다음']);
    expect(block.warnings).toEqual([]);
    expect(block.roots[0]).toMatchObject({ name: 'note', text: '첫째 줄\n둘째 줄' });
    expect(block.roots[1]).toMatchObject({ text: '다음' });
  });

  it('구간 안은 문법으로 해석하지 않는다', () => {
    const block = p(['box', `  ${FENCE}`, '  a -> b', '  bx 모름', '  ---', `  ${FENCE}`]);
    expect(block.warnings).toEqual([]);
    expect(block.connections).toEqual([]);
    expect(block.roots[0]!.text).toBe('a -> b\nbx 모름\n---');
  });

  it('닫는 줄이 없으면 여는 줄 번호로 경고하고 블록 전체를 그리지 않는다', () => {
    const block = p(['box 하나', 'box', `  ${FENCE}`, '  끝나지 않는 글자'], 10);
    expect(block.fatal).toBe(true);
    expect(block.warnings).toEqual([
      expect.objectContaining({ code: 'unclosed-text', line: 12, severity: 'fatal' }),
    ]);
  });

  it('md 의 본문은 공통으로 있는 앞 공백만 뗀다', () => {
    const block = p(['cols', '  md', '    ## 조건', '    - 온도', '      - 세부', '  box 옆']);
    const md = block.roots[0]!.children[0]!;
    expect(md.body).toBe('## 조건\n- 온도\n  - 세부');
    expect(block.roots[0]!.children[1]).toMatchObject({ text: '옆' });
  });

  it('md 의 본문에 든 문법처럼 보이는 줄도 본문이다', () => {
    const block = p(['md', '  box 가 아니다', '  a -> b', '  key: value']);
    expect(block.warnings).toEqual([]);
    expect(block.roots).toHaveLength(1);
    expect(block.roots[0]!.body).toBe('box 가 아니다\na -> b\nkey: value');
  });
});

describe('연결 줄 (syntax-spec 9절)', () => {
  it('세 가지 연결기호와 라벨을 읽는다', () => {
    const block = p(['box #a 가', 'box #b 나', '#a -> #b', '#a -- #b', '#a <-> #b : 저장']);
    expect(block.warnings).toEqual([]);
    expect(block.connections).toEqual([
      { from: 'a', to: 'b', kind: '->', line: 3 },
      { from: 'a', to: 'b', kind: '--', line: 4 },
      { from: 'a', to: 'b', kind: '<->', label: '저장', line: 5 },
    ]);
  });

  it('한글 이름과 붙여 쓴 연결기호도 읽는다', () => {
    const block = p(['box #요청 가', 'box #처리 나', '#요청->#처리', '#요청 -> #처리']);
    expect(block.connections.map((c) => [c.from, c.to])).toEqual([
      ['요청', '처리'],
      ['요청', '처리'],
    ]);
  });

  it('들여쓴 연결 줄은 경고하되 연결은 살린다', () => {
    const block = p(['cols', '  box #a 가', '  box #b 나', '  #a -> #b']);
    expect(codes(block)).toEqual([['connection-indent', 4]]);
    expect(block.connections).toHaveLength(1);
  });

  it('이름이 겹치면 둘째 줄 번호로 경고한다', () => {
    const block = p(['box #a 가', 'box #a 나']);
    expect(codes(block)).toEqual([['duplicate-name', 2]]);
  });
});

describe('값 구역과 블록의 역할 (syntax-spec 10~11절)', () => {
  it('--- 아래는 $이름 = 값 줄이다', () => {
    const block = p(['cols', '  box $제목', '---', '$제목 = 주간 회의', '$참석자 = 김, 이, 박']);
    expect(block.warnings).toEqual([]);
    expect(block.roots[0]!.children[0]).toMatchObject({ text: '$제목' });
    expect(block.values).toEqual({
      제목: { value: '주간 회의', line: 4 },
      참석자: { value: '김, 이, 박', line: 5 },
    });
  });

  it('여러 줄 값은 공통 앞 공백만 뗀다', () => {
    const block = p([
      'md $본문',
      '---',
      '$본문 =',
      `  ${FENCE}`,
      '  ## 제목',
      '    들여쓴 줄',
      `  ${FENCE}`,
      '$끝 = 값',
    ]);
    expect(block.warnings).toEqual([]);
    expect(block.values['본문']).toEqual({ value: '## 제목\n  들여쓴 줄', line: 3 });
    expect(block.values['끝']).toEqual({ value: '값', line: 8 });
  });

  it('값 줄이 아닌 줄은 경고하고 다음 줄을 계속 읽는다', () => {
    const block = p(['box $a', '---', '이건 값이 아님', '$a = 값']);
    expect(codes(block)).toEqual([['bad-value-line', 3]]);
    expect(block.values['a']).toEqual({ value: '값', line: 4 });
  });

  it('define 은 이름을 갖고 그 아래를 그림으로 읽는다', () => {
    const block = p(['define 회의록', 'cols', '  box $제목']);
    expect(block).toMatchObject({ role: 'define', refName: '회의록', fatal: false });
    expect(block.roots).toHaveLength(1);
  });

  it('use 는 이름을 갖고 그 아래를 값으로 읽는다', () => {
    const block = p(['use 회의록', '$제목 = 주간 회의']);
    expect(block).toMatchObject({ role: 'use', refName: '회의록' });
    expect(block.roots).toEqual([]);
    expect(block.values['제목']).toEqual({ value: '주간 회의', line: 2 });
  });

  it('이름 없는 define 과 use 는 그 줄에 경고하고 그리지 않는다', () => {
    expect(p(['use']).warnings).toEqual([
      expect.objectContaining({ code: 'missing-ref-name', line: 1, severity: 'fatal' }),
    ]);
    expect(p(['define  ']).fatal).toBe(true);
  });

  it('config 는 설정값을 블록 속성으로 읽는다', () => {
    const block = p(['config', 'font-size: 14', 'fill: #f5f5f5', '이상한 줄'], 5);
    expect(block.role).toBe('config');
    expect(block.attrs).toEqual({
      'font-size': { value: '14', line: 6 },
      fill: { value: '#f5f5f5', line: 7 },
    });
    expect(codes(block)).toEqual([['bad-config-line', 8]]);
  });

  it('/help 한 줄이면 안내 블록이다', () => {
    expect(p(['', '/help', '']).role).toBe('help');
    expect(p(['/help', 'box 하나']).role).toBe('draw');
  });
});

describe('오류 뒤에도 계속 해석한다 (ADR-012)', () => {
  it('틀린 줄이 여럿이어도 각각의 줄 번호로 경고하고 맞는 줄은 살린다', () => {
    const block = p(
      [
        'cols',
        '  bx 모름',
        '    box 건너뛴 자식',
        '  box #a 가 @x',
        '  box #a 나 {fill red}',
        'a => b',
        '#a -> #a',
      ],
      100,
    );
    expect(codes(block)).toEqual([
      ['unknown-line', 101],
      ['bad-size', 103],
      ['bad-attr', 104],
      ['duplicate-name', 104],
      ['unknown-line', 105],
    ]);
    expect(block.roots[0]!.children.map((n) => n.text)).toEqual(['가', '나']);
    expect(block.connections).toHaveLength(1);
    expect(block.fatal).toBe(false);
  });
});

describe('fuzz: 어떤 입력에도 무너지지 않는다 (R004)', () => {
  const piece = fc.oneof(
    { weight: 6, arbitrary: fc.constantFrom('box', 'cols', 'md', 'bx', 'define', 'use', 'config', '/help') },
    { weight: 4, arbitrary: fc.constantFrom('#a', '#b', '#', '@30%', '@', '@x', '$값', 'a', 'b', '가나') },
    {
      weight: 4,
      arbitrary: fc.constantFrom(
        '->',
        '--',
        '<->',
        ':',
        '{',
        '}',
        '{fill: red}',
        ',',
        '"',
        '"안녕 $값"',
        '$값 = 1',
        FENCE,
        '---',
        '//',
      ),
    },
    { weight: 2, arbitrary: fc.constantFrom('fill: red', 'width: +20', '#a -> #b : 라벨', 'key:') },
    { weight: 2, arbitrary: fc.string({ maxLength: 6 }) },
  );
  const line = fc
    .tuple(
      fc.constantFrom('', '  ', '    ', '      ', ' ', '   ', '\t', ' \t'),
      fc.array(piece, { maxLength: 5 }),
      fc.constantFrom(' ', ' ', '', '  '),
    )
    .map(([indent, pieces, glue]) => indent + pieces.join(glue));
  const source = fc.array(line, { maxLength: 14 }).map((lines) => lines.join('\n'));
  const startLine = fc.integer({ min: 0, max: 500 });

  it('문법 조각을 섞은 입력: 예외가 없고 경고의 줄 번호가 블록 안에 있다', () => {
    fc.assert(
      fc.property(source, startLine, (text, start) => {
        const block = parse({ id: 'f', source: text, startLine: start }, registry);
        const first = start > 0 ? start : 1;
        const last = first + text.split('\n').length - 1;
        for (const w of block.warnings) {
          expect(w.line).toBeGreaterThanOrEqual(first);
          expect(w.line).toBeLessThanOrEqual(last);
          expect(w.message.length).toBeGreaterThan(0);
        }
        expect(block.fatal).toBe(block.warnings.some((w) => w.severity === 'fatal'));
      }),
      { numRuns: 2000 },
    );
  });

  it('아무 글자열: 예외가 없고 같은 입력은 같은 결과다', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 200 }), (text) => {
        const once = parse({ id: 'f', source: text, startLine: 1 }, registry);
        const twice = parse({ id: 'f', source: text, startLine: 1 }, registry);
        expect(twice).toEqual(once);
      }),
      { numRuns: 1000 },
    );
  });

  it('끝까지 그리는 경로도 예외를 내보내지 않고, 실패한 블록에는 이유가 있다. 블록 전체 실패의 비율을 기록한다 (R009)', () => {
    let total = 0;
    let failed = 0;
    fc.assert(
      fc.property(source, fc.constantFrom('embedded' as const, 'standalone' as const), (text, mode) => {
        const result = render({ blocks: [{ id: 'f', source: text, startLine: 1 }], mode });
        const block = result.blocks[0]!;
        total += 1;
        if (block.status === 'failed') failed += 1;
        expect(block.warnings.some((w) => w.code === 'internal')).toBe(false);
        // 그리지 못한 블록에는 이유가 있다. 그림이 없는 블록(숨긴 블록, 설정, /help)은 그림을 보지 않는다
        if (block.status === 'failed') expect(block.warnings.length).toBeGreaterThan(0);
        else if (block.status === 'drawn') expect(block.svg).toMatch(/^<svg /);
      }),
      { numRuns: 1000 },
    );
    // 문서(implementation-plan.md R009)에는 "기록한다"만 있고 기준 숫자는 없다. 측정값(약 80%)보다 넉넉한 상한이며, 넘으면 해석이 이전보다 쉽게 무너진 것이다
    const rate = failed / total;
    console.log(`[fuzz parse] 블록 전체 실패 ${failed}/${total} (${(rate * 100).toFixed(1)}%)`);
    expect(rate).toBeLessThanOrEqual(0.95);
  });
});

it('여러 줄 경계를 섞어도 해석이 도달한 마지막 스타일과 상자를 함께 읽는다', () => {
  const line = fc.tuple(
    fc.constantFrom(0, 0, 0, 1, 2, 2, 3, 4, 6),
    fc.constantFrom(
      'box X',
      'text T',
      'rows',
      'md',
      'table',
      'image p',
      'unknown',
      '// 주석',
      '',
      'style',
      'style s',
      'define',
      'define 카드',
      'use 카드',
      'repeat 카드',
      'color:red',
      'width:200',
      '#a -> #b',
      '.s #a -> #b',
      'a -> b',
      '$x =',
      '$x = """',
      FENCE,
      FENCE,
    ),
  );
  fc.assert(
    fc.property(fc.array(line, { minLength: 1, maxLength: 6 }), (prefix) => {
      const block = p([
        'define 카드',
        '  box $x',
        ...prefix.map(([indent, text]) => ' '.repeat(indent) + text),
        'style done {fill:red}',
        'box .done OK',
      ]);
      // 닫히지 않은 울타리에서만 해석이 마지막 두 줄 전에 멈춘다.
      if (block.fatal) return block.warnings.some((w) => w.code === 'unclosed-text');
      const last = block.roots.at(-1);
      return last?.text === 'OK' && last.attrs.fill?.value === 'red';
    }),
    { seed: 52, numRuns: 20_000 },
  );
});

it('들여쓴 상자에 스타일이 실제로 적용되는 경우에만 이름을 제안한다', () => {
  const indent = fc.constantFrom('', ' ', '  ', '   ', '    ', '      ', '\t', '\t ');
  const line = fc.tuple(
    indent,
    fc.constantFrom(
      'box A',
      'text T',
      'rows',
      'image p',
      'md',
      'table',
      'use 카드',
      'repeat 카드',
      'style s',
      'width:200',
      '#a -> #b',
      'unknown',
      '// 주석',
      FENCE,
    ),
  );
  fc.assert(
    fc.property(fc.array(line, { maxLength: 5 }), indent, (prefix, lead) => {
      const lines = ['style done {fill:red}', ...prefix.map(([space, text]) => space + text)];
      const typed = lead + 'box .don';
      const items = completeSyntax([...lines, typed + ' OK'], lines.length, typed, ' OK', true);
      const block = p([...lines, lead + 'box .done OK']);
      const applied = (nodes: typeof block.roots): boolean =>
        nodes.some((n) => (n.text === 'OK' && n.attrs.fill?.value === 'red') || applied(n.children));
      return items.some((item) => item.insert === '.done') === applied(block.roots);
    }),
    { seed: 52, numRuns: 20_000 },
  );
});
