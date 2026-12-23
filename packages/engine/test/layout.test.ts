import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { render, type Measurer } from '../src/index';
import { createDefaultRegistry } from '../src/kinds';
import type { PlacedNode } from '../src/model';
import { layout } from '../src/stages/layout';
import { parse } from '../src/stages/parse';
import { DEFAULTS } from '../src/tables';

const registry = createDefaultRegistry();

/** 글자 하나가 10, 줄 높이가 20 인 측정기 (글자 크기 14 기준). 빈자리의 높이는 정해 준 값이다 */
function measurerWith(slotHeight = 100): Measurer {
  return {
    measureText: (text, style) => ({
      width: (Array.from(text).length * 10 * style.fontSize) / 14,
      lineHeight: (20 * style.fontSize) / 14,
    }),
    measureSlot: () => ({ height: slotHeight }),
  };
}

function lay(lines: string[], slotHeight = 100, mode: 'embedded' | 'standalone' = 'embedded') {
  const parsed = parse({ id: 'b', source: lines.join('\n'), startLine: 1 }, registry);
  const block = layout(parsed, { registry, measurer: measurerWith(slotHeight), mode, defaults: DEFAULTS });
  const all: PlacedNode[] = [];
  const walk = (p: PlacedNode): void => {
    all.push(p);
    p.children.forEach(walk);
  };
  block.roots.forEach(walk);
  const named = (name: string): PlacedNode => all.find((p) => p.node.name === name)!;
  const codes = [...parsed.warnings, ...block.warnings]
    .sort((x, y) => x.line - y.line)
    .map((w) => [w.code, w.line]);
  return { block, all, named, codes };
}

describe('나누기: 자리를 칸으로 나눈다', () => {
  it('cols 는 영역을 똑같은 폭으로 나눈다', () => {
    const { block } = lay(['cols', '  md', '    가', '  md', '    나']);
    expect(block.slots.map((s) => [s.x, s.width])).toEqual([
      [16, 372],
      [412, 372],
    ]);
    expect(block.size).toEqual({ width: 800, height: 132 });
  });

  it('크기를 적은 자식이 먼저 갖고 나머지가 똑같이 나눈다', () => {
    const { block, codes } = lay(['cols', '  md @25%', '  md @100', '  md', '  md']);
    expect(codes).toEqual([]);
    expect(block.slots.map((s) => s.width)).toEqual([174, 100, 211, 211]);
    expect(block.slots.map((s) => s.x)).toEqual([16, 214, 338, 573]);
  });

  it('크기를 더한 것이 자리보다 크면 그 줄에 경고한다', () => {
    expect(lay(['cols', '  md @80%', '  md @50%']).codes).toEqual([['sizes-exceed', 1]]);
  });

  it('rows 는 위에서 아래로 놓고 내용 높이를 따른다', () => {
    const { block } = lay(['rows', '  md', '  md']);
    expect(block.slots.map((s) => [s.y, s.height])).toEqual([
      [16, 100],
      [140, 100],
    ]);
    expect(block.size.height).toBe(256);
  });

  it('ratio 없이 높이를 비율로 적으면 그 줄에 경고하고 내용 높이를 따른다', () => {
    const { block, codes } = lay(['rows', '  md @30%', '  md']);
    expect(codes).toEqual([['height-ratio-without-ratio', 2]]);
    expect(block.slots.map((s) => s.height)).toEqual([100, 100]);
  });

  it('크기를 적은 도형은 그 방향으로 칸을 채운다', () => {
    const { named } = lay(['cols', '  box #a 가 @25%', '  md']);
    expect(named('a').box).toMatchObject({ x: 16, width: 186 });
  });
});

describe('고정 화면 (ratio)', () => {
  const SCREEN = [
    'ratio: 16:9',
    'rows',
    '  box #title 3분기 실험 결과 @20%',
    '  cols',
    '    md @50%',
    '      그림 가',
    '    rows',
    '      md',
    '        그림 나',
    '      md',
    '        그림 다',
  ];

  it('이미지 세 장 배치의 구조가 자리만으로 그려진다', () => {
    const { block, named, codes } = lay(SCREEN, 900);
    expect(codes).toEqual([]);
    expect(block.size).toEqual({ width: 800, height: 450 });
    expect(named('title').box.height).toBeCloseTo(78.8);
    const [a, b, c] = block.slots;
    expect(a).toMatchObject({ x: 16, width: 372 });
    expect(a!.y).toBeCloseTo(16 + 78.8 + 24);
    expect(a!.height).toBeCloseTo(315.2);
    expect(b).toMatchObject({ x: 412, width: 372 });
    expect(b!.height).toBeCloseTo(145.6);
    expect(c!.y).toBeCloseTo(b!.y + 145.6 + 24);
    expect(c!.y + c!.height).toBeCloseTo(450 - 16);
  });

  it('내용이 작아도 화면의 높이는 그대로다', () => {
    expect(lay(['ratio: 4:3', 'box 가']).block.size.height).toBe(600);
  });

  it('overflow: grow 로 화면보다 커지면 비율을 지키지 못했다고 알린다', () => {
    const { block, codes } = lay(['ratio: 16:9', 'overflow: grow', 'rows', '  md', '  md'], 400);
    expect(codes).toEqual([['ratio-broken', 1]]);
    expect(block.size.height).toBe(16 + 400 + 24 + 400 + 16);
  });

  it('읽을 수 없는 ratio 는 경고하고 내용 높이를 따른다', () => {
    const { block, codes } = lay(['ratio: wide', 'box 가']);
    expect(codes).toEqual([['bad-ratio', 1]]);
    expect(block.size.height).toBe(16 + 44 + 16);
  });
});

describe('모으기: 도형만 있으면 내용 크기대로 모은다 (ADR-016)', () => {
  it('cols 안의 도형들은 간격을 두고 가운데에 모인다', () => {
    const { named } = lay(['cols', '  box #a 가', '  box #b 나']);
    expect(named('a').box).toEqual({ x: 354, y: 16, width: 34, height: 44 });
    expect(named('b').box.x).toBe(354 + 34 + 24);
  });

  it('영역이 하나라도 있으면 나눈다. 나눈 칸은 도형이 채우고, 같은 줄의 도형은 높이가 같다', () => {
    const { named, block } = lay(['cols', '  box #a 가', '  md', '  box #b 나 {height: 30}']);
    expect(named('a').box).toEqual({ x: 16, y: 16, width: 240, height: 100 });
    expect(block.slots[0]).toMatchObject({ x: 280, width: 240 });
    expect(named('b').box).toMatchObject({ width: 240, height: 30, y: 16 + 35 }); // 높이를 적으면 그대로
  });

  it('arrange 속성으로 뒤집는다', () => {
    const split = lay(['cols', '  arrange: split', '  box #a 가', '  box #b 나']);
    expect(split.named('a').box).toMatchObject({ x: 16, width: 372 });
    expect(split.named('b').box).toMatchObject({ x: 412, width: 372 });
    expect(lay(['cols {arrange: spread}', '  box 가']).codes).toEqual([['bad-value', 1]]);
  });

  it('블록 맨 위에 나열한 도형은 위에서 아래로, 가운데에 놓인다', () => {
    const { named, block } = lay(['box #a 가', 'box #b 나나나']);
    expect(named('a').box).toMatchObject({ x: 383, y: 16 });
    expect(named('b').box).toMatchObject({ x: 373, y: 84 });
    expect(block.size.height).toBe(144);
  });

  it('내용 크기대로 들어가지 않으면 똑같이 나눈 폭 안에서 줄을 바꾼다', () => {
    const long = '가'.repeat(40);
    const { all } = lay(['cols', `  box ${long}`, `  box ${long}`, `  box ${long}`]);
    for (const p of all.filter((n) => n.node.kind === 'box')) {
      expect(p.box.x).toBeGreaterThanOrEqual(16);
      expect(p.box.x + p.box.width).toBeLessThanOrEqual(784);
      expect(p.lines!.length).toBe(2);
    }
  });
});

describe('줄바꿈과 넘침 (ADR-007, ADR-008)', () => {
  it('한글은 글자 단위로, 영문은 단어 단위로 나눈다', () => {
    expect(lay(['box #a 가나다라마바사아자차 {width: 74}']).named('a').lines).toEqual([
      '가나다라마',
      '바사아자차',
    ]);
    expect(lay(['box #a hello world foo {width: 124}']).named('a').lines).toEqual(['hello', 'world foo']);
  });

  it('닫는 문장부호는 줄 첫머리에 오지 않는다', () => {
    expect(lay(['box #a 가나다라마. 바사 {width: 74}']).named('a').lines).toEqual(['가나다라', '마. 바사']);
  });

  it('여러 줄 글자는 적은 대로 줄을 나눈다', () => {
    const { named } = lay(['box #a', '  """', '  첫째', '  둘째 줄', '  """']);
    expect(named('a').lines).toEqual(['첫째', '둘째 줄']);
    expect(named('a').box).toMatchObject({ width: 40 + 24, height: 40 + 24 });
  });

  it('높이가 정해진 자리를 넘으면 잘라 내고 말줄임표를 붙인다. 경고는 없다', () => {
    const { named, codes } = lay(['box #a 가나다라마바사아자차 {width: 74, height: 44}']);
    expect(named('a').lines).toEqual(['가나다라…']);
    expect(named('a').box.height).toBe(44);
    expect(codes).toEqual([]);
  });

  it('overflow: grow 면 자리가 내용에 맞춰 늘어난다', () => {
    const { named } = lay(['box #a 가나다라마바사아자차 {width: 74, height: 44, overflow: grow}']);
    expect(named('a').lines).toEqual(['가나다라마', '바사아자차']);
    expect(named('a').box.height).toBe(64);
  });

  it('나눌 수 없는 긴 단어가 폭을 넘으면 말줄임표로 자른다', () => {
    expect(lay(['box #a abcdefghijkl {width: 74}']).named('a').lines).toEqual(['abcd…']);
  });

  it('md는 grow로 늘린 높이에서도 경계를 지키고 이미지는 기존 처리를 유지한다', () => {
    const { block } = lay(['rows', '  md @60'], 300);
    expect(block.slots[0]).toMatchObject({ height: 60, clip: true });
    const grown = lay(['rows', '  md @60 {overflow: grow}'], 300).block;
    expect(grown.slots[0]).toMatchObject({ height: 300, clip: true });
    const image = lay(['rows', '  image a.png @60 {overflow: grow}'], 300).block;
    expect(image.slots[0]).toMatchObject({ height: 60, clip: false });
  });

  it('단독 파일의 md 는 폭 안에서 줄을 바꾼다', () => {
    const { all } = lay(['cols', '  md', '    ' + '가'.repeat(50), '  md', '    나'], 100, 'standalone');
    expect(all.filter((p) => p.node.kind === 'md')[0]!.lines).toEqual(['가'.repeat(37), '가'.repeat(13)]);
  });
});

describe('조정용 속성과 증감 표기 (syntax-spec 4절)', () => {
  it('도형의 width, height 는 절댓값 또는 계산된 값에서의 증감이다', () => {
    expect(lay(['box #a 가 {width: 200, height: 100}']).named('a').box).toMatchObject({
      width: 200,
      height: 100,
    });
    expect(lay(['box #a 가 {width: +20, height: +6}']).named('a').box).toMatchObject({
      width: 54,
      height: 50,
    });
  });

  it('padding 과 font-size 의 증감은 기본값이 기준이다', () => {
    expect(lay(['box #a 가', '  padding: +4']).named('a').box).toMatchObject({ width: 42, height: 52 });
    expect(lay(['box #a 가', '  padding: 0 20']).named('a').box).toMatchObject({ width: 50, height: 20 });
    expect(lay(['box #a 가', '  font-size: -2']).named('a').style.fontSize).toBe(12);
  });

  it('결과가 0보다 작아지면 0으로 두고 그 줄 번호로 경고한다', () => {
    const { named, codes } = lay(['box #a 가', '  width: -100']);
    expect(named('a').box.width).toBe(0);
    expect(codes).toEqual([['negative-size', 2]]);
  });

  it('영역을 늘리면 같은 줄의 다른 영역들이 남은 공간을 나눠 갖는다', () => {
    const { block } = lay(['cols', '  md {width: +40}', '  md', '  md']);
    expect(block.slots.map((s) => s.width)).toEqual([280, 220, 220]);
  });

  it('gap 은 자식 사이의 간격이다. 블록에 적으면 블록 전체의 기본이 된다', () => {
    const own = lay(['cols {gap: 8}', '  box #a 가', '  box #b 나']);
    expect(own.named('b').box.x - own.named('a').box.x).toBe(34 + 8);
    const whole = lay(['gap: 8', 'box #a 가', 'box #b 나']);
    expect(whole.named('b').box.y - whole.named('a').box.y).toBe(44 + 8);
  });

  it('align 은 글자의 정렬이다', () => {
    const source = 'box 가나 {width: 200, align: left}';
    const svg = render({ blocks: [{ id: 'b', source, startLine: 1 }], mode: 'standalone' }).blocks[0]!.svg!;
    expect(svg).toContain('text-anchor="start"');
  });

  it('읽을 수 없는 값은 그 줄에 경고하고 기본을 쓴다', () => {
    const { named, codes } = lay(['box #a 가', '  width: wide', '  align: middle', '  padding: 1 2 3']);
    expect(codes).toEqual([
      ['bad-value', 2],
      ['bad-value', 3],
      ['bad-value', 4],
    ]);
    expect(named('a').box).toMatchObject({ width: 34, height: 44 });
  });
});

describe('조합: 어떤 구조에도 무너지지 않는다', () => {
  const size = fc.constantFrom('', '', '', ' @30%', ' @120', ' @100%', ' @0');
  const attrs = fc.constantFrom(
    '',
    '',
    '',
    ' {width: +30}',
    ' {width: 5000}',
    ' {height: -500}',
    ' {padding: 0 40, font-size: +6}',
    ' {gap: 0, arrange: split}',
    ' {arrange: pack}',
    ' {overflow: grow, height: 10}',
    ' {align: right, font-size: 1}',
    ' {fill: navy, border: dashed}',
  );
  const text = fc.constantFrom('', '가', '요청 처리', 'a-very-long-unbreakable-word-here', '가'.repeat(120));
  const tree = fc.letrec<{ leaf: string[]; branch: string[]; node: string[] }>((tie) => ({
    leaf: fc
      .tuple(fc.constantFrom('box', 'md', 'round', 'circle', 'diamond', 'text', 'image'), text, size, attrs)
      .map(([kind, t, s, a]) =>
        kind === 'md' ? [`md${s}${a}`, `  ${t || '본문'}`] : [`${kind} ${t}${s}${a}`],
      ),
    branch: fc
      .tuple(
        fc.constantFrom('rows', 'cols', 'group', 'box', 'round'),
        size,
        attrs,
        fc.array(tie('node'), { maxLength: 4 }),
      )
      .map(([kind, s, a, kids]) => [`${kind}${s}${a}`, ...kids.flat().map((line) => `  ${line}`)]),
    node: fc.oneof({ depthSize: 'small' }, tie('leaf'), tie('branch')),
  }));
  const source = fc
    .tuple(
      fc.constantFrom('', 'ratio: 16:9', 'ratio: 1:3', 'overflow: grow', 'gap: 0'),
      fc.array(tree.node, { maxLength: 3 }),
    )
    .map(([head, nodes]) => [head, ...nodes.flat()].join('\n'));

  // 무작위 입력 1500개를 그려 혼자 돌려도 3.5~4.3초 걸린다. 다른 시험과 함께 돌면 기본 제한 5초를 넘는다(6.8초를 봤다)
  it('모든 자리가 유한하고 크기가 0 이상이다. 같은 입력은 같은 그림이다. 블록 전체 실패의 비율을 기록한다 (R009)', () => {
    let total = 0;
    let failed = 0;
    let expectedEmpty = 0;
    let unexpected = 0;
    fc.assert(
      fc.property(source, fc.constantFrom('embedded' as const, 'standalone' as const), (text, mode) => {
        const parsed = parse({ id: 'b', source: text, startLine: 1 }, registry);
        const block = layout(parsed, { registry, measurer: measurerWith(), mode, defaults: DEFAULTS });
        const check = (p: PlacedNode): void => {
          for (const value of [p.box.x, p.box.y, p.box.width, p.box.height]) {
            expect(Number.isFinite(value)).toBe(true);
          }
          expect(p.box.width).toBeGreaterThanOrEqual(0);
          expect(p.box.height).toBeGreaterThanOrEqual(0);
          p.children.forEach(check);
        };
        block.roots.forEach(check);
        expect(Number.isFinite(block.size.height)).toBe(true);

        const input = { blocks: [{ id: 'b', source: text, startLine: 1 }], mode };
        const once = render(input).blocks[0]!;
        total += 1;
        if (once.status === 'failed') {
          failed += 1;
          // 도형이 하나도 없는 입력(머리 줄만 있다)은 '비어 있음'(empty)으로 실패하는 것이 예상된 동작이다
          const hasNode = /^\s*(box|md|round|circle|diamond|text|image|rows|cols|group)\b/m.test(text);
          if (!hasNode && once.warnings.some((w) => w.code === 'empty')) expectedEmpty += 1;
          else unexpected += 1;
        }
        expect(once.warnings.some((w) => w.code === 'internal')).toBe(false);
        expect(render(input).blocks[0]!.svg).toBe(once.svg);
        if (once.svg) expect(once.svg).not.toMatch(/NaN|Infinity/);
      }),
      { numRuns: 1500 },
    );
    // 문서(implementation-plan.md R009)에는 "기록한다"만 있고 기준 숫자는 없다. 실패의 거의 전부(약 26%)가 도형이 없는 입력의 empty 이고,
    // 도형이 있는데 실패한 경우(unexpected)가 진짜 실패다. 진짜 실패에만 상한을 건다
    console.log(
      `[fuzz layout] 블록 전체 실패 ${failed}/${total} (${((failed / total) * 100).toFixed(1)}%): 도형 없음 ${expectedEmpty}, 그 밖 ${unexpected} (${((unexpected / total) * 100).toFixed(1)}%)`,
    );
    expect(unexpected / total).toBeLessThanOrEqual(0.02);
  }, 30000);
});

describe('가로 칸의 폭 증감 (#54)', () => {
  it.each(['md 본문', 'image ./a.png', 'rows', 'cols', 'box 본문'])(
    '%s의 폭을 늘려도 끝 칸이 그림 안에 남는다',
    (kind) => {
      const { block } = lay(['cols {gap: 0}', '  ' + kind + ' {width: +80}', '  box 끝 @50']);
      const [first, end] = block.roots[0]!.children;
      expect(first!.box.width).toBe(718);
      expect(end!.box).toMatchObject({ x: 734, width: 50 });
      expect(block.warnings.map((w) => [w.ref, w.line])).toEqual(kind === 'box 본문' ? [] : [['MDV3005', 1]]);
    },
  );

  it('중첩된 칸은 바깥 형제 앞에서 끝나고 안쪽 배치 줄에 한 번만 경고한다', () => {
    const { block, codes } = lay([
      'cols {gap: 0}',
      '  cols @300',
      '    md 본문 {width: +100}',
      '    box 옆 @50',
      '  box 끝',
    ]);
    const [group, end] = block.roots[0]!.children;
    expect(group!.children.map((c) => c.box.width)).toEqual([250, 50]);
    expect(group!.children[1]!.box.x + 50).toBe(end!.box.x);
    expect(codes).toEqual([['auto-shrunk', 2]]);
  });

  it.each(['', '@auto'])('일반 칸과 md %s의 증감 후 요청 폭에 비례해 줄인다', (size) => {
    const { block, codes } = lay([
      'cols {gap: 0}',
      '  md 본문 {width: +80}',
      '  md 다음 ' + size + ' {width: -20}',
      '  box 끝 @568',
    ]);
    expect(block.slots.map((s) => s.width)).toEqual([
      expect.closeTo((200 * 180) / 260),
      expect.closeTo((200 * 80) / 260),
    ]);
    expect(codes).toEqual([['auto-shrunk', 1]]);
  });

  it.each([59, 80])('폭을 +%i 늘려 남은 폭을 다 쓰면 크기 없는 칸은 폭이 0이다', (delta) => {
    const { block, codes } = lay([
      'cols {gap: 0}',
      '  md 본문 {width: +' + delta + '}',
      '  md 옆',
      '  box 끝 @650',
    ]);
    expect(block.slots.map((s) => s.width)).toEqual([118, 0]);
    expect(codes).toEqual(delta === 59 ? [] : [['auto-shrunk', 1]]);
  });

  it('비율 합이 넘치고 증감한 칸도 줄어들면 두 원인을 모두 알린다', () => {
    const { block, codes } = lay(['cols', '  md @80%', '  md @50%', '  md x {width: +10}']);
    expect(block.slots[2]!.width).toBe(0);
    expect(codes).toEqual([
      ['sizes-exceed', 1],
      ['auto-shrunk', 1],
    ]);
  });

  it('공간이 충분하면 증감 뒤 남은 폭을 크기 없는 칸에 준다', () => {
    const { block, codes } = lay(['cols {gap: 0}', '  md 본문 {width: +80}', '  md 다음', '  md 끝 @50%']);
    expect(block.slots.map((s) => s.width)).toEqual([272, 112, 384]);
    expect(codes).toEqual([]);
  });

  it('여백과 간격을 뺀 중첩 영역에서 비율 칸의 위치와 폭을 지킨다', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 200, max: 700 }),
        fc.integer({ min: 0, max: 20 }),
        fc.integer({ min: 0, max: 20 }),
        fc.integer({ min: 1, max: 90 }),
        fc.integer({ min: -100, max: 500 }),
        (width, pad, gap, percent, delta) => {
          const { block } = lay([
            'cols {gap: 0}',
            '  cols @' + width + ' {padding: ' + pad + ', gap: ' + gap + '}',
            '    md 본문 {width: ' + (delta >= 0 ? '+' : '') + delta + '}',
            '    md 다음',
            '    md 끝 @' + percent + '%',
            '  box 바깥',
          ]);
          const [first, middle, last] = block.slots;
          const fixed = ((width - 2 * pad - 2 * gap) * percent) / 100;
          expect(last!.width).toBeCloseTo(fixed);
          expect(last!.x + fixed).toBeCloseTo(16 + width - pad);
          expect(first!.width).toBeGreaterThanOrEqual(0);
          expect(middle!.width).toBeGreaterThanOrEqual(0);
        },
      ),
    );
  });
});

describe('Markdown 가로 넘침 (#53)', () => {
  const word = 'W'.repeat(20);

  it.each(['', ' @68', ' @auto', ' @8%'])('단독 그림의 md%s는 들어가는 글자만 그린다', (size) => {
    const source = `cols {gap: 0}
  box 첫째 @650
  md ${word}${size}
  text 끝 @50`;
    const blocks = [{ id: 'b', source, startLine: 1 }];
    const b = render({ blocks, mode: 'standalone', includeLayout: true }).blocks[0]!;
    const cell = b.layout![0]!.children[1]!;
    expect(cell.frame.width).toBeCloseTo(size === ' @8%' ? 61.44 : 68);
    expect(b.svg).toContain(size === ' @8%' ? '>WWWW</text>' : '>WWWWW</text>');
    expect(b.svg).not.toContain('…');
  });

  it('grow는 줄을 먼저 나눈 뒤 넘친 단어만 자르고 높이를 늘린다', () => {
    const lines = [
      'cols {gap: 0}',
      '  md 가나 ' + word + ' 다음 @50 {height: 20, overflow: grow}',
      '  box 끝',
    ];
    const { block } = lay(lines, 100, 'standalone');
    const cell = block.roots[0]!.children[0]!;
    expect(cell.box).toMatchObject({ width: 50, height: 60 });
    expect(cell.lines).toEqual(['가나', 'WWWWW', '다음']);
    expect(lay(lines).block.slots[0]).toMatchObject({
      width: 50,
      height: 100,
      clip: true,
      source: '가나 ' + word + ' 다음',
    });
  });

  it.each([0, 9, 10])('폭 %i에서 한 글자보다 좁아도 이모지와 한글을 쪼개지 않는다', (width) => {
    const { block } = lay(['cols {gap: 0}', '  md 😀😀 한 @' + width, '  box 끝'], 100, 'standalone');
    const cell = block.roots[0]!.children[0]!;
    expect(cell.box).toMatchObject({ x: 16, width });
    expect(cell.lines).toEqual(width < 10 ? ['', ''] : ['😀', '한']);
  });
});

describe('단독 Markdown의 본문 경계 (#53)', () => {
  it('안쪽 여백을 뺀 본문 범위에서만 글자를 그린다', () => {
    const source = 'cols {gap: 0}\n  md 본문 @100 {padding: 4 8, overflow: grow}\n  md 다음';
    const { svg } = render({ mode: 'standalone', blocks: [{ id: 'b', startLine: 1, source }] }).blocks[0]!;
    expect(svg).toMatch(
      /<svg x="24" y="20" width="84" height="19\.6" overflow="hidden"><text [^>]+>본문<\/text><\/svg>/,
    );
  });

  it.each(['🇰🇷', '👍🏽', '👩‍💻', '1️⃣'])('폭 68에서 %s의 일부만 남기지 않는다', (emoji) => {
    const source = 'cols {gap: 0}\n  box 첫째 @650\n  md ' + emoji.repeat(6) + '\n  text 끝 @50';
    const { svg } = render({ mode: 'standalone', blocks: [{ id: 'b', startLine: 1, source }] }).blocks[0]!;
    const count = Array.from(emoji).length === 2 ? 3 : 2;
    expect(svg).toContain('>' + emoji.repeat(count) + '</text>');
  });

  it('전각 기호와 이모지 선택 문자를 같은 줄에 둔다', () => {
    const { block } = lay(['cols {gap: 0}', '  md 가㊗️나 @20', '  box 끝'], 100, 'standalone');
    expect(block.roots[0]!.children[0]!.lines).toEqual(['가', '㊗️', '나']);
  });

  it('이음 문자 뒤의 공백이 앞 글자를 지우지 않는다', () => {
    const { block } = lay(['md 가\u200d 나'], 100, 'standalone');
    expect(block.roots[0]!.lines).toEqual(['가\u200d 나']);
  });

  it('이모지 하나보다 좁으면 이음 문자의 앞부분도 그리지 않는다', () => {
    const { block } = lay(['cols {gap: 0}', '  md 👩‍💻 @18', '  box 끝'], 100, 'standalone');
    expect(block.roots[0]!.children[0]!.lines).toEqual(['']);
  });
});
