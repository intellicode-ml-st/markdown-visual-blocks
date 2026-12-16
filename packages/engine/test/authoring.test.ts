import fc from 'fast-check';
import { describe, it, expect, vi } from 'vitest';
import { render, findSlots, describeBlock, type Measurer } from '../src';

const sourceBlock = (source: string) => ({ source, id: 'b', startLine: 1 });
const draw = (source: string, measurer?: Measurer) =>
  render({ mode: 'embedded', blocks: [sourceBlock(source)], includeLayout: true, measurer }).blocks[0]!;

describe('repeat', () => {
  const part = `style 기본 {fill: blue}
style 강조 {fill: red}
style 작게 {font-size: 11}
define 내부
  text $값
define 카드
  rows
    use 내부
      값: $제목
    md $본문
cols`;
  it('행마다 use와 같은 형제와 연결선, 빈 값, 슬롯을 만든다', () => {
    const before =
      part +
      `
  use 카드 #a .기본 @200
    제목: 한글 | &
    본문:
  use 카드 #b .기본 .강조 .작게 @200
    제목: <
    본문: """
      첫째
      둘째
    """
a -> b`;
    const after =
      part +
      String.raw`
  repeat 카드 .기본 @200
    | # | . | 제목 | 본문 |
    | a | | 한글 \| & | |
    | b | 강조 작게 | < | 첫째\n둘째 |
a -> b`;
    const expected = draw(before),
      result = draw(after);
    expect(result.warnings).toEqual([]);
    expect(result.svg).toBe(expected.svg);
    expect(result.svg).toContain('#d9534f');
    expect(result.slots).toEqual(expected.slots);
    expect(result.layout![0]!.children).toHaveLength(2);
    expect(findSlots([sourceBlock(after)]).map((s) => s.source)).toEqual(['', '첫째\n둘째']);
    expect(describeBlock(after).refers).toBe(false);
    expect(describeBlock('repeat 외부\n  | 제목 |\n  | 한글 |').refers).toBe(true);
  });
  it('생략한 열은 블록 값으로 채우고 repeat라는 연결 이름을 보존한다', () => {
    const result = draw(
      'define c\n  text $a\n  text $b\nrows\n  repeat c\n    | # | a |\n    | repeat | ^ |\n  box #end 끝\nrepeat -> end\n---\nb: 대체',
    );
    expect(result.warnings).toEqual([]);
    expect(result.svg).toContain('대체');
    expect(result.svg).toContain('^');
    expect(result.svg).toContain('<line');
  });
  it('잘못된 머리행은 묶음만, 칸 수 오류는 자료 행만 건너뛴다', () => {
    const result = draw(`define 카드
  text $값
rows
  repeat 카드
    | 값 | 값 |
    | 하나 | 둘 |
  repeat 카드
    | | 값 |
  repeat 카드
    | 값 | . |
    | 누락 |
    | 보임 | 오타 |
  repeat 없는조각
    | 값 |
    | 자료 |
  box 마지막`);
    expect(result.warnings.map((w) => [w.code, w.line])).toEqual([
      ['repeat-header', 5],
      ['repeat-header', 8],
      ['repeat-columns', 11],
      ['unknown-style', 12],
      ['unknown-part', 15],
    ]);
    expect(result.svg).toContain('보임');
    expect(result.svg).toContain('마지막');
    expect(result.svg).not.toContain('누락');
  });
  it.each(['{id: x}', '#x'])('repeat 공통 이름 %s는 거부하고 # 열의 이름만 등록한다', (name) => {
    const b = draw(`define 카드
  box $값
cols
  repeat 카드 ${name}
    | # | 값 |
    |   | 가 |
    | x | 나 |`);
    expect(b.warnings).toMatchObject([{ line: 4, message: expect.stringContaining('# 열') }]);
    expect(b.layout![0]!.children.map((c) => c.name)).toEqual([undefined, 'x']);
  });
  it('없는 값을 참조한 자료 행과 use의 값 줄을 알리고 정의 위치를 보존한다', () => {
    const b = draw(`define 카드
  md $본문
rows
  repeat 카드
    | 본문 |
    | $검수내용 |
    | $결제내용 |
  use 카드
    본문: $배송내용`);
    expect(b.warnings.map((w) => [w.code, w.line])).toEqual([
      ['missing-value', 6],
      ['missing-value', 7],
      ['missing-value', 9],
    ]);
    expect(b.layout![0]!.children.map((c) => c.source.line)).toEqual([2, 2, 2]);
  });
  it('다른 조각으로 넘긴 참조도 처음 적은 자료 행에 경고한다', () => {
    const b = draw(
      'define 내부\n  text $값\ndefine 외부\n  use 내부\n    값: $내용\nrows\n  repeat 외부\n    | 내용 |\n    | $없음 |',
    );
    expect(b.warnings).toMatchObject([{ code: 'missing-value', line: 9 }]);
  });
  it('순환 참조를 감지한다', () => {
    expect(
      draw('define a\n  repeat a\n    | # |\n    | x |\nrows\n  use a').warnings.map((w) => w.code),
    ).toContain('part-cycle');
  });
  it('무작위 입력 300건도 다음 형제를 그린다', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 50 }), fc.string(), (header, value) => {
        const result = draw(
          `define a\n  text $x\nrows\n  repeat a @auto\n    | ${header} |\n    | ${value} |\n  text 안전`,
        );
        expect(result.svg).toContain('안전');
        expect(result.warnings.some((w) => w.code === 'internal')).toBe(false);
      }),
      { numRuns: 300, seed: 1215 },
    );
  });
});

describe('내용 크기', () => {
  const measurer: Measurer = {
    measureText: (text) => ({ width: text.length * 10, lineHeight: 20 }),
    measureSlot: () => ({ height: 60 }),
  };
  const layout = (src: string) => draw(src, measurer);
  it.each(['A', '가입 승인'])('기본 측정기의 소수 폭도 %s 전체를 한 줄에 그린다', (text) => {
    const b = draw(`cols\n  text ${text} @auto\n  text 끝`);
    expect(b.svg).toContain(`>${text}</text>`);
  });
  it('자동 폭에 딱 맞는 도형 제목도 그대로 남긴다', () => {
    const b = draw('cols\n  box 가입 승인 @auto\n    box A\n  text 끝');
    expect(b.svg).toContain('>가입 승인</text>');
  });
  it('줄인 가로 자동 칸에서는 긴 단어도 다음 칸 위에 그리지 않는다', () => {
    const b = draw(
      'cols {gap: 0}\n  box 첫째 @650\n  box unbreakableWord @auto {overflow: grow}\n  box 끝 @50',
    );
    expect(b.svg).not.toContain('>unbreakableWord</text>');
    expect(b.svg).toContain('…</text>');
  });
  it('가로 자동 칸의 grow도 뒤쪽 고정 칸을 그림 안에 남긴다', () => {
    const b = draw(
      'cols {gap: 0}\n  box 첫째 @700\n  box 마지막열내용전체 @auto {overflow: grow}\n  box 끝 @50',
    );
    const cells = b.layout![0]!.children.map((c) => c.frame);
    expect(cells.map((c) => c.width)).toEqual([700, 18, 50]);
    expect(cells[2]!.x + cells[2]!.width).toBeLessThanOrEqual(b.width!);
    expect(b.warnings).toMatchObject([{ code: 'auto-shrunk' }]);
    expect(b.warnings[0]!.message).not.toContain('overflow: grow');
  });
  it.each(['-10', '+40'])('자동 칸의 폭 증감 %s를 한 번만 적용한다', (delta) => {
    const src = 'cols\n  box 가나다라마 @auto';
    const base = draw(src + '\n  text 끝').layout![0]!.children[0]!;
    const item = draw(src + ` {width: ${delta}}\n  text 끝`).layout![0]!.children[0]!;
    expect(item.frame.width).toBeCloseTo(base.frame.width + Number(delta));
    expect(item.box.width).toBeCloseTo(item.frame.width);
  });
  it('자동 폭에서 모양을 지키는 도형의 명시한 폭도 반영한다', () => {
    const b = draw('cols\n  circle AAA @auto {width: +50}\n  text 끝');
    const cell = b.layout![0]!.children[0]!;
    expect(cell.box.width).toBeCloseTo(cell.frame.width);
  });
  it('자동 폭을 계산할 때도 잘못된 값과 음수 결과를 알린다', () => {
    const b = draw('cols\n  box A @auto {width: -1000}\n  box B @auto {width: xx}');
    expect(b.warnings.map((w) => [w.code, w.line])).toEqual([
      ['negative-size', 2],
      ['bad-value', 3],
    ]);
  });
  it.each(['box\n      box A', 'box A {height: 60}'])('중첩 행에서 %s와 형제의 높이를 맞춘다', (first) => {
    const b = draw(`ratio: 16:9\nrows {gap: 0}\n  rows @auto\n    ${first}\n    box B\n  text 끝 @320`);
    expect(b.height).toBe(450);
    expect(b.warnings.map((w) => w.code)).toEqual(['auto-shrunk']);
  });
  it('줄인 자동 행 안에서 도형을 모을 때도 배정한 높이를 지킨다', () => {
    const b = draw('ratio: 16:9\nrows {gap: 0}\n  rows @auto\n    box A\n    box B\n  text 끝 @350');
    expect(b.height).toBe(450);
    const row = b.layout![0]!.children[0]!;
    expect(row.frame.height).toBe(68);
    expect(row.children[1]!.box.y + row.children[1]!.box.height).toBeLessThanOrEqual(row.frame.y + 68);
    expect(b.warnings.map((w) => w.code)).toEqual(['auto-shrunk']);
  });
  it('고정과 비율, 자동 폭을 뺀 나머지를 고유 폭이 없는 칸과 나눈다', () => {
    const b = layout(
      'cols {gap: 10, padding: 4}\n  box A @120\n  text B @20%\n  round 상태 @auto\n  md @auto\n  image a\n  text 나머지',
    );
    expect(b.layout![0]!.children.map((c) => c.frame.width)).toEqual([
      120,
      142,
      44,
      404 / 3,
      404 / 3,
      404 / 3,
    ]);
    expect(b.warnings).toEqual([]);
  });
  it('중첩 폭은 안쪽 도형, 글자, 간격과 여백을 포함한다', () => {
    const b = layout(
      'cols\n  rows @auto {padding: 2 5}\n    cols {gap: 5}\n      text ABC\n      round D\n    box 짧음\n  text 나머지',
    );
    expect(b.layout![0]!.children[0]!.frame.width).toBe(103);
    expect(b.warnings).toEqual([]);
  });
  it('확정된 폭에서 줄바꿈하고 남은 높이만 분배한다', () => {
    const src = 'ratio: 16:9\nrows\n  text ' + '가'.repeat(100) + ' @auto\n  text 아래';
    const b = layout(src);
    expect(b.warnings).toEqual([]);
    expect(b.layout![0]!.children.map((c) => c.frame.height)).toEqual([64, 330]);
    expect(b.svg).not.toContain('…');
    expect(layout(src.replace('@auto', '{size: auto}')).svg).toEqual(b.svg);
    expect(layout(src.slice(src.indexOf('rows'))).height).toBe(164);
  });
  it('공간 부족 시 자동 칸만 비례 축소하고 명시한 grow는 허용한다', () => {
    const src = 'cols {gap: 0}\n  text A @700\n  text A @auto\n  text ABCD @auto';
    const b = layout(src);
    const widths = b.layout![0]!.children.map((c) => c.frame.width);
    expect(widths[0]).toBe(700);
    expect(widths[1]).toBeCloseTo((68 * 34) / 98);
    expect(widths[2]).toBeCloseTo((68 * 64) / 98);
    expect(b.warnings.map((w) => w.code)).toEqual(['auto-shrunk']);
    const tall = 'ratio: 16:9\nrows\n  text A @380\n  text B @auto';
    expect(layout(tall).height).toBe(450);
    expect(layout(tall + ' {overflow: grow}').height).toBe(480);
    expect(layout(tall + ' {overflow: grow}').warnings.map((w) => w.code)).toEqual(['ratio-broken']);
  });
  it('모으기 우선과 반복 조각 크기를 지킨다', () => {
    const pack = 'cols {arrange: pack}\n  text A @auto\n  text B';
    expect(layout(pack).svg).toBe(layout(pack.replace(' @auto', '')).svg);
    const b = layout(
      'define c\n  box $x\ncols\n  repeat c @auto\n    | x |\n    | A |\n    | BB |\n  text 끝',
    );
    expect(b.layout![0]!.children.map((c) => c.frame.width)).toEqual([34, 44, 642]);
  });
  it('중첩 자동 칸에서 같은 측정은 한 번만 하고 다음 실행 때는 다시 잰다', () => {
    const measureSlot = vi.fn(measurer.measureSlot);
    const src = 'ratio: 16:9\nrows\n  rows @auto\n    rows @auto\n      md @auto\n        본문\n  text 끝';
    for (let i = 1; i <= 2; i++) {
      const b = draw(src, { ...measurer, measureSlot });
      expect(b.slots[0]!.height).toBe(60);
      expect(measureSlot).toHaveBeenCalledTimes(i);
    }
  });
});
