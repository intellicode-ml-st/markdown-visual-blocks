import { describe, expect, it } from 'vitest';
import { createDefaultRegistry } from '../src/kinds/index';
import { formatWarning, render } from '../src/index';
import { parse } from '../src/stages/parse';

const tree = (source: string) => parse({ id: 'b', source, startLine: 1 }, createDefaultRegistry());
const attrs = (source: string) => {
  const flat: Record<string, string>[] = [];
  const walk = (nodes: ReturnType<typeof tree>['roots']): void =>
    nodes.forEach((n) => {
      flat.push(Object.fromEntries(Object.entries(n.attrs).map(([k, v]) => [k, v.value])));
      walk(n.children);
    });
  const parsed = tree(source);
  walk(parsed.roots);
  return { flat, codes: parsed.warnings.map((w) => [w.code, w.line]), parsed };
};

describe('스타일 정의 (확인 지점 3의 요청)', () => {
  it('style 이름 {속성} 으로 정의하고 .이름 으로 쓴다', () => {
    const { flat, codes, parsed } = attrs(
      'style head {fill: navy, align: left}\ncols\n  text .head 항목\n  text 내용',
    );
    expect(codes).toEqual([]);
    expect(flat).toEqual([{}, { fill: 'navy', align: 'left' }, {}]);
    expect(parsed.roots[0]!.children[0]!.text).toBe('항목');
    expect(parsed.roots).toHaveLength(1);
  });

  it('속성을 아래에 들여써서 정의할 수 있다. 정의는 쓰는 곳의 뒤에 있어도 된다', () => {
    const { flat, codes } = attrs('box .warn 주의\nstyle warn\n  fill: lightred\n  border: dashed');
    expect(codes).toEqual([]);
    expect(flat).toEqual([{ fill: 'lightred', border: 'dashed' }]);
  });

  it('직접 적은 속성이 스타일을 이긴다. 스타일 여럿은 뒤의 것이 이긴다', () => {
    const { flat } = attrs(
      'style a {fill: navy, border: dashed}\nstyle b {fill: red}\nbox .a .b 가 {border: solid}\nbox .a 나\n  fill: white',
    );
    expect(flat).toEqual([
      { fill: 'red', border: 'solid' },
      { fill: 'white', border: 'dashed' },
    ]);
  });

  it('#이름과 함께 쓸 수 있다. 순서는 상관없다', () => {
    const { parsed } = attrs('style s {fill: navy}\ncols\n  box #a .s 가\n  box .s #b 나\n#a -> #b');
    const [a, b] = parsed.roots[0]!.children;
    expect([a!.name, a!.text, a!.attrs['fill']!.value]).toEqual(['a', '가', 'navy']);
    expect([b!.name, b!.text, b!.attrs['fill']!.value]).toEqual(['b', '나', 'navy']);
  });

  it('each 는 바로 아래 자식 모두에 스타일을 준다. 자식이 적은 것이 이긴다', () => {
    const { flat, codes } = attrs(
      'style head {fill: navy}\nstyle key {fill: lightgray}\ncols {each: head}\n  text 항목\n  text .key 내용\n  text 상태 {fill: red}',
    );
    expect(codes).toEqual([]);
    expect(flat).toEqual([{}, { fill: 'navy' }, { fill: 'lightgray' }, { fill: 'red' }]);
  });

  it('정의되지 않은 .이름 은 글자다. each 의 모르는 이름은 경고한다', () => {
    const { parsed } = attrs('box .env 파일');
    expect(parsed.roots[0]!.text).toBe('.env 파일');
    expect(parsed.warnings).toEqual([]);
    expect(attrs('cols {each: 없음}\n  box 가').codes).toEqual([['unknown-style', 1]]);
  });

  it('스타일 정의에 적은 each 는 그 줄에 경고하고 무시한다. each 는 묶음 줄에 직접 적는다', () => {
    // PR #33 리뷰: 스타일에서 온 each 는 효과도 경고도 없이 사라졌다
    for (const [source, line] of [
      ['style accent {fill: red}\nstyle parent {each: accent}\ncols .parent\n  box A', 2],
      ['style accent {fill: red}\nstyle parent\n  each: accent\ncols .parent\n  box A', 3],
    ] as const) {
      const { flat, codes, parsed } = attrs(source);
      expect(codes, source).toEqual([['unknown-attr', line]]);
      expect(parsed.warnings[0]!.message).toContain('묶음 줄에 직접');
      expect(flat, source).toEqual([{}, {}]);
    }
    // 같은 스타일 안의 다른 속성은 그대로 쓴다
    expect(
      attrs('style accent {fill: red}\nstyle parent {each: accent, gap: 4}\ncols .parent\n  box A').flat,
    ).toEqual([{ gap: '4' }, {}]);
  });

  it('덮어쓴 정의와 같은 정의 안에서 반복한 each 도 줄마다 경고한다', () => {
    // PR #55 리뷰: 다 읽은 뒤에 남은 each 만 경고해서, 뒤의 정의나 줄이 덮은 앞 줄은 경고 없이 사라졌다
    expect(attrs('style p {each: 강조}\nstyle p {fill: red}\nbox .p 가').codes).toEqual([
      ['unknown-attr', 1],
      ['duplicate-style', 2],
    ]);
    expect(attrs('style p\n  each: 가\n  each: 강조\nbox .p 가').codes).toEqual([
      ['unknown-attr', 2],
      ['unknown-attr', 3],
    ]);
    expect(attrs('style p {each: 가}\nstyle p\n  each: 나\nbox .p 가').flat).toEqual([{}]);
  });

  it('잘못 적은 정의와 중복은 그 줄에 경고한다', () => {
    expect(attrs('style\nbox 가').codes).toEqual([['bad-style', 1]]);
    expect(attrs('style a {fill: red}\nstyle a {fill: blue}\nbox .a 가').flat).toEqual([{ fill: 'blue' }]);
    expect(attrs('style a {fill: red}\nstyle a {fill: blue}\nbox .a 가').codes).toEqual([
      ['duplicate-style', 2],
    ]);
  });

  it('표: 머리 줄과 첫 열의 모양을 한 번만 적는다', () => {
    const source = [
      'style head {fill: navy}',
      'style key {fill: lightgray}',
      'rows {border: solid, divider: solid, gap: 0}',
      '  cols {each: head}',
      '    text 항목 @25%',
      '    text 목표',
      '  cols',
      '    text .key 응답 시간 @25%',
      '    text 0.5초',
    ].join('\n');
    const block = render({ blocks: [{ id: 'b', source, startLine: 1 }], mode: 'embedded', colors: 'fixed' })
      .blocks[0]!;
    expect(block.warnings).toEqual([]);
    expect(block.svg!.match(/fill="#1f3a5f"/g)!.length).toBe(2);
    expect(block.svg!.match(/fill="#d3d3d3"/g)!.length).toBe(1);
  });

  it('정의 블록의 스타일은 사용 블록에도 적용된다', () => {
    const blocks = [
      {
        id: 'd',
        source: 'define 표\nstyle head {fill: navy}\ncols {each: head}\n  text $가\n  text $나',
        startLine: 1,
      },
      { id: 'u', source: 'use 표\n$가 = 하나\n$나 = 둘', startLine: 10 },
    ];
    const [, use] = render({ blocks, mode: 'embedded', colors: 'fixed' }).blocks;
    expect(use!.warnings).toEqual([]);
    expect(use!.svg!.match(/fill="#1f3a5f"/g)!.length).toBe(2);
  });
});

describe('진단의 표시 형식 (확인 지점 3의 지적)', () => {
  const diagnose = (source: string) =>
    render({ blocks: [{ id: 'b', source, startLine: 1 }], mode: 'embedded' }).blocks[0]!.warnings;

  it('등급, 번호, 줄, 문구의 순서로 적는다', () => {
    const [w] = diagnose('cols\n  bx 모름');
    expect(w).toMatchObject({ ref: 'MDV1001', severity: 'recoverable', line: 2 });
    expect(formatWarning(w!)).toBe(
      '경고 MDV1001 (줄 2): 알 수 없는 종류 "bx". 해당 줄과 하위 줄을 무시함. 힌트: "box"',
    );
  });

  it('그리지 못한 경우는 오류다', () => {
    const [w] = diagnose('box\n  """\n  닫지 않음');
    expect(formatWarning(w!)).toBe('오류 MDV1004 (줄 2): 여는 """ 에 대응하는 닫는 """ 가 없음.');
  });

  it('진단 번호는 서로 겹치지 않는다', async () => {
    const { MESSAGES, MESSAGE_NUMBERS } = await import('../src/tables');
    const numbers = Object.values(MESSAGE_NUMBERS);
    expect(new Set(numbers).size).toBe(numbers.length);
    expect(Object.keys(MESSAGE_NUMBERS).sort()).toEqual(Object.keys(MESSAGES).sort());
  });
});
