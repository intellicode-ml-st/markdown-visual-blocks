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
