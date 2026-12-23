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
      $값 = $제목
    md $본문
cols`;
  it('행마다 use와 같은 형제와 연결선, 빈 값, 슬롯을 만든다', () => {
    const before =
      part +
      `
  use 카드 #a .기본 @200
    $제목 = 한글 | &
    $본문 =
  use 카드 #b .기본 .강조 .작게 @200
    $제목 = <
    $본문 = """
      첫째
      둘째
    """
#a -> #b`;
    const after =
      part +
      String.raw`
  repeat 카드 .기본 @200
    | # | . | $제목 | $본문 |
    | #a | | 한글 \| & | |
    | #b | .강조 .작게 | < | 첫째\n둘째 |
#a -> #b`;
    const expected = draw(before),
      result = draw(after);
    expect(result.warnings).toEqual([]);
    expect(result.svg).toBe(expected.svg);
    expect(result.svg).toContain('#d9534f');
    expect(result.slots).toEqual(expected.slots);
    expect(result.layout![0]!.children).toHaveLength(2);
    expect(findSlots([sourceBlock(after)]).map((s) => s.source)).toEqual(['', '첫째\n둘째']);
    expect(describeBlock(after).refers).toBe(false);
    expect(describeBlock('repeat 외부\n  | $제목 |\n  | 한글 |').refers).toBe(true);
  });
  it('생략한 열은 블록 값으로 채우고 repeat라는 연결 이름을 보존한다', () => {
    const result = draw(
      'define c\n  text $a\n  text $b\nrows\n  repeat c\n    | # | $a |\n    | #repeat | ^ |\n  box #end 끝\n#repeat -> #end\n---\n$b = 대체',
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
    | $값 | $값 |
    | 하나 | 둘 |
  repeat 카드
    | | $값 |
  repeat 카드
    | $값 | . |
    | 누락 |
    | 보임 | .오타 |
  repeat 없는조각
    | $값 |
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
    | # | $값 |
    |   | 가 |
    | #x | 나 |`);
    expect(b.warnings).toMatchObject([{ line: 4, message: expect.stringContaining('# 열') }]);
    expect(b.layout![0]!.children.map((c) => c.name)).toEqual([undefined, 'x']);
  });
  it('없는 값을 참조한 자료 행과 use의 값 줄을 알리고 정의 위치를 보존한다', () => {
    const b = draw(`define 카드
  md $본문
rows
  repeat 카드
    | $본문 |
    | $검수내용 |
    | $결제내용 |
  use 카드
    $본문 = $배송내용`);
    expect(b.warnings.map((w) => [w.code, w.line])).toEqual([
      ['missing-value', 6],
      ['missing-value', 7],
      ['missing-value', 9],
    ]);
    expect(b.layout![0]!.children.map((c) => c.source.line)).toEqual([2, 2, 2]);
  });
  it('다른 조각으로 넘긴 참조도 처음 적은 자료 행에 경고한다', () => {
    const b = draw(
      'define 내부\n  text $값\ndefine 외부\n  use 내부\n    $값 = $내용\nrows\n  repeat 외부\n    | $내용 |\n    | $없음 |',
    );
    expect(b.warnings).toMatchObject([{ code: 'missing-value', line: 9 }]);
  });
  it('순환 참조를 감지한다', () => {
    expect(
      draw('define a\n  repeat a\n    | # |\n    | #x |\nrows\n  use a').warnings.map((w) => w.code),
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
    // 남은 14보다 한 줄 높이 20을 우선한다. 20 이상이면 화면 비율을 지킨다.
    expect(layout(tall).height).toBe(456);
    expect(layout(tall.replace('@380', '@374')).height).toBe(450);
    expect(layout(tall + ' {overflow: grow}').height).toBe(480);
    expect(layout(tall + ' {overflow: grow}').warnings.map((w) => w.code)).toEqual(['ratio-broken']);
  });
  it('모으기 우선과 반복 조각 크기를 지킨다', () => {
    const pack = 'cols {arrange: pack}\n  text A @auto\n  text B';
    expect(layout(pack).svg).toBe(layout(pack.replace(' @auto', '')).svg);
    const b = layout(
      'define c\n  box $x\ncols\n  repeat c @auto\n    | $x |\n    | A |\n    | BB |\n  text 끝',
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

describe('자동 칸의 경계', () => {
  it.each(['md hello', 'image a.png'])('%s를 담은 도형의 폭은 배정된 칸에서 한 번 조정한다', (body) => {
    for (const delta of [-10, -1000]) {
      const b = draw(`cols\n  box @auto {width: ${delta}}\n    ${body}\n  box 끝`);
      const item = b.layout![0]!.children[0]!;
      expect(item.frame.width).toBe(372);
      expect(item.box.width).toBe(Math.max(0, 372 + delta));
      expect(b.warnings.map((w) => [w.code, w.line])).toEqual(delta === -10 ? [] : [['negative-size', 2]]);
    }
  });
  it('고유 폭이 없는 자동 영역의 증감은 나머지 칸과 나눈 몫에 적용한다', () => {
    const b = draw('cols\n  md 본문 @auto {width: -10}\n  box 끝');
    expect(b.layout![0]!.children.map((item) => item.frame.width)).toEqual([362, 382]);
  });
  it.each([67, 68, 120])('높이 %i만큼 빼고 한 줄도 남지 않으면 글자를 겹치지 않게 놓는다', (height) => {
    const b = draw(
      `ratio: 16:9\nrows {gap: 0}\n  rows @auto\n    box A {height: ${height}}\n    box 둘째\n    box 셋째\n  text 끝 @350`,
    );
    const [, second, third] = b.layout![0]!.children[0]!.children;
    expect(third!.box.y - second!.box.y).toBeCloseTo(19.6);
    expect(b.warnings.map((w) => w.code)).toContain('ratio-broken');
  });
  it('가로로 모은 중첩 상자에만 줄인 높이를 전달한다', () => {
    const b = draw(
      'ratio: 16:9\nrows {gap: 0}\n  cols @auto\n    box\n      box A\n      box B\n    box C\n  text 끝 @320',
    );
    const row = b.layout![0]!.children[0]!;
    expect([b.height, row.frame.height]).toEqual([450, 98]);
    expect(row.children[1]!.box.height).toBeCloseTo(43.6);
    expect(b.warnings.map((w) => w.code)).toEqual(['auto-shrunk']);
  });
  const long = 'W'.repeat(20);
  const narrow = `cols {gap: 0}\n  box 첫째 @650\n  md ${long} @auto {width: 300, overflow: grow}\n  text 끝 @50`;
  it('삽입한 Markdown의 grow는 높이를 늘려도 자동 폭을 넘지 않는다', () => {
    expect(draw(narrow).slots[0]).toMatchObject({ width: 68, clip: true });
  });
  it('단독 SVG의 긴 Markdown 단어는 자동 폭에서 말줄임표 없이 자른다', () => {
    const b = render({ mode: 'standalone', blocks: [sourceBlock(narrow)] }).blocks[0]!;
    expect(b.svg).toMatch(/>W+<\/text>/);
    expect(b.svg).not.toContain(long);
    expect(b.svg).not.toContain('…');
  });
  it.each([250, 330, 331])('고정 행이 %i일 때 자동 행의 최종 높이로 비율을 나눈다', (last) => {
    const b = draw(
      `ratio: 16:9\nrows {gap: 0}\n  rows @auto\n    box 제목 @30%\n    box 내용 @70%\n  box 끝 @${last}`,
    );
    const row = b.layout![0]!.children[0]!;
    expect(row.children[0]!.frame.height).toBeCloseTo(row.frame.height * 0.3);
    expect(row.children[1]!.frame.height).toBeCloseTo(row.frame.height * 0.7);
    expect(row.frame.height).toBeCloseTo(Math.min(43.6 / 0.3, 418 - last));
    expect(b.warnings.map((w) => w.code)).toEqual(last === 250 ? [] : ['auto-shrunk']);
  });
  it('비율을 생략한 자동 행은 각 자식의 고유 높이를 유지한다', () => {
    const b = draw('ratio: 16:9\nrows\n  rows @auto\n    md 본문\n    text 제목\n  box 끝');
    expect(b.layout![0]!.children[0]!.children.map((c) => c.frame.height)).toEqual([
      expect.closeTo(39.2),
      expect.closeTo(43.6),
    ]);
  });
  it.each(['md abc', 'image a.png', 'rows'])('%s의 자동 높이 조정과 경고는 화면 비율과 무관하다', (kind) => {
    for (const height of ['+20', '-1000', 'bad', '120']) {
      const source = `rows\n  ${kind} @auto {height: ${height}}${kind === 'rows' ? '\n    box A' : ''}\n  box 끝`;
      const fixed = draw('ratio: 16:9\n' + source);
      const free = draw(source);
      expect(fixed.layout![0]!.children[0]!.frame.height).toBeCloseTo(
        free.layout![0]!.children[0]!.frame.height,
      );
      expect(fixed.warnings.map((w) => [w.code, w.line])).toEqual(
        free.warnings.map((w) => [w.code, w.line + 1]),
      );
    }
  });
  it('줄인 자동 영역에서도 잘못 쓴 높이를 한 번 경고한다', () => {
    const b = draw('ratio: 16:9\nrows {gap: 0}\n  md 본문 @auto {height: bad}\n  box 끝 @400');
    expect(b.warnings.filter((w) => w.code === 'bad-value').map((w) => w.line)).toEqual([3]);
    expect(b.slots[0]!.height).toBe(18);
  });
  it('고정 화면이 아니면 자동 행 안의 비율에 경고한다', () => {
    const b = draw('rows @auto\n  box 제목 @30%\n  box 내용 @70%');
    expect(b.warnings.map((w) => w.code)).toEqual([
      'height-ratio-without-ratio',
      'height-ratio-without-ratio',
    ]);
  });
  it('반복한 Markdown 행마다 높이를 한 번 더한다', () => {
    const b = draw(
      'ratio: 16:9\ndefine 카드\n  md $값 {height: +20}\nrows\n  repeat 카드 @auto\n    | $값 |\n    | 첫째 |\n    | 둘째 |\n  box 끝',
    );
    expect(b.slots.map((s) => s.height)).toEqual([expect.closeTo(59.2), expect.closeTo(59.2)]);
  });
});

describe('중첩된 자동 칸과 공간 부족', () => {
  const long = '가나다 라마바 사아자 차카타 파하'.repeat(4);
  it.each([0, 150])('비율 칸에 긴 글자가 들어갈 높이를 먼저 구한다 (마지막 행 %i)', (last) => {
    const b = draw(`ratio: 16:9
rows {gap: 0}
  rows @auto
    cols @30%
      box ${long} @200
      text 옆
    box 짧음 @70%
  box 끝 @${last}`);
    const row = b.layout![0]!.children[0]!;
    expect(row.frame.height).toBeCloseTo(Math.min(122 / 0.3, 418 - last));
    expect(row.children[0]!.frame.height).toBeCloseTo(row.frame.height * 0.3);
    expect(b.warnings.map((w) => w.code)).toEqual(last ? ['auto-shrunk'] : []);
    if (!last) expect(b.svg).not.toContain('…');
  });
  it('본문 높이와 남은 몫, 안쪽 여백과 간격을 함께 반영한다', () => {
    const b = draw(
      'ratio: 16:9\nrows\n  rows @auto {padding: 5, gap: 8}\n    md 본문 @50%\n    box 끝 @100\n  box 아래',
    );
    expect(b.layout![0]!.children[0]!.frame.height).toBeCloseTo(218);
    expect(b.slots[0]!.height).toBeCloseTo(100);
    expect(b.warnings).toEqual([]);
  });
  it.each(['cols', 'rows', 'cols {arrange: split}'])('%s 안의 폭 감소를 중복 적용하지 않는다', (kind) => {
    const b = draw(`cols\n  ${kind} @auto\n    box 가나다라마 {width: -50}\n  text 끝`);
    const group = b.layout![0]!.children[0]!;
    expect(group.frame.width).toBeCloseTo(41.62);
    expect(group.children[0]!.box.width).toBeCloseTo(41.62);
    expect(b.svg).not.toContain('…');
    expect(b.warnings).toEqual([]);
  });
  it.each(['md 본문', 'image a.png'])('%s의 폭을 늘려도 고정 칸은 남긴다', (kind) => {
    const b = draw(`cols {gap: 0}\n  ${kind} @auto {width: +80}\n  box 끝 @50`);
    expect(b.layout![0]!.children.map((c) => c.frame.width)).toEqual([718, 50]);
    expect(b.warnings.map((w) => w.code)).toEqual(['auto-shrunk']);
  });
  it('자동 칸의 폭 증가를 다른 칸에서 가져올 수 있으면 줄이지 않는다', () => {
    const b = draw('cols {gap: 0}\n  md 본문 @auto {width: +80}\n  box 옆\n  box 끝 @50');
    expect(b.layout![0]!.children.map((c) => c.frame.width)).toEqual([439, 279, 50]);
    expect(b.warnings).toEqual([]);
  });
  it.each([400, 418])('반복한 자동 행도 한 줄 높이를 남긴다 (마지막 행 %i)', (last) => {
    const b = draw(`ratio: 16:9
define 카드
  box $내용
rows {gap: 0}
  repeat 카드 @auto
    | $내용 |
    | A |
    | B |
  text 끝 @${last}`);
    const [a, second] = b.layout![0]!.children;
    expect(a!.box.height).toBeCloseTo(19.6);
    expect(second!.box.y - a!.box.y).toBeCloseTo(19.6);
    expect(b.warnings.map((w) => w.code)).toEqual(['ratio-broken', 'auto-shrunk']);
  });
  it.each(['cols', 'rows'])('%s 자동 행 아래 한 단계 안쪽에서도 세로 비율을 지킨다', (kind) => {
    for (const last of [200, 330, 331]) {
      const b = draw(
        `ratio: 16:9\nrows {gap: 0}\n  ${kind} @auto\n    rows\n      box 제목 @30%\n      box 내용 @70%\n  box 끝 @${last}`,
      );
      const group = b.layout![0]!.children[0]!.children[0]!;
      expect(group.children[0]!.frame.height).toBeCloseTo(group.frame.height * 0.3);
      expect(group.children[1]!.frame.height).toBeCloseTo(group.frame.height * 0.7);
      expect(b.warnings.map((w) => w.code)).toEqual(last === 200 ? [] : ['auto-shrunk']);
    }
  });
  it.each([100, 200])('비율 행에서 높이를 %i 줄여도 경고 없이 겹치지 않는다', (delta) => {
    const b = draw(
      `ratio: 16:9\nrows {gap: 0}\n  rows @auto {height: -${delta}}\n    box 제목 @30%\n    box 내용 @70%\n  box 끝 @330`,
    );
    const [a, second] = b.layout![0]!.children[0]!.children;
    expect(second!.box.y - a!.box.y).toBeGreaterThanOrEqual(19.59);
    expect(b.warnings.length).toBeGreaterThan(0);
    expect(b.warnings.filter((w) => w.code === 'negative-size').map((w) => w.line)).toEqual(
      delta === 200 ? [3] : [],
    );
  });
  it('좁은 도형의 여백은 도형 안에, 선택 범위는 배정한 칸에 둔다', () => {
    const b = draw('cols\n  box #a 내용 @300 {width: 100, padding: 10}\n  text 끝');
    const item = b.layout![0]!.children[0]!;
    expect(item.frame).toMatchObject({ x: 16, width: 300 });
    expect(item.box).toMatchObject({ x: 116, width: 100 });
    expect(item.paddingBoxes.map((p) => [p.x, p.width])).toEqual([
      [116, 100],
      [116, 100],
      [116, 10],
      [206, 10],
    ]);
  });
});

it('비율로 구한 높이가 소수 오차만큼 작아도 마지막 줄을 자르지 않는다', () => {
  const b = draw(`ratio: 16:9
rows {gap: 0}
  rows @auto
    cols @42%
      box ${'가'.repeat(81)} @200
      text 옆
    box 짧음 @58%
  box 끝 @5`);
  expect(b.warnings).toEqual([]);
  expect(b.svg).not.toContain('…');
});

it('고유 폭을 알 수 없는 형제의 순서가 바뀌어도 나눈 폭에서 한 번만 뺀다', () => {
  for (const reverse of [false, true]) {
    const children = ['    box 가나다라마 {width: -50}', '    md 본문'];
    if (reverse) children.reverse();
    const b = draw('cols\n  cols @auto\n' + children.join('\n') + '\n  text 끝');
    const child = b.layout![0]!.children[0]!.children[reverse ? 1 : 0]!;
    expect(child.box.width).toBeCloseTo(child.frame.width - 50);
  }
});

describe('자동 칸 안에서 크기를 조정할 때', () => {
  const screen = (contents: string, last = 50) =>
    `ratio: 16:9\nrows {gap: 0}\n  rows @auto\n${contents}\n  box 끝 @${last}`;

  it.each(['cols', 'rows'])('자동 폭이 줄면 안쪽 %s의 폭도 줄여 형제 칸을 남긴다', (kind) => {
    const b = draw(`cols {gap: 0}
  box 시작 @600
  cols @auto
    ${kind} {width: -10}
      box 가나다라마바사아자차카타
    box 다음
  box 끝 @50`);
    const [, group, end] = b.layout![0]!.children;
    const [first, second] = group!.children;
    expect(group!.box.width).toBe(118);
    expect(first!.box.width + second!.box.width).toBeCloseTo(118);
    expect(second!.box.x + second!.box.width).toBeCloseTo(end!.box.x);
    expect(b.svg).not.toContain('…');
    expect(b.warnings.map((w) => w.code)).toEqual(['auto-shrunk']);
  });

  it.each(['+40', '-40'])('안쪽 폭을 %s 조정한 두 영역은 좁아져도 두 본문을 모두 표시한다', (delta) => {
    for (const last of [600, 300]) {
      const b = draw(`cols {gap: 0}
  cols @auto
    rows {width: ${delta}}
      box 가나다라마바사아자차카타
    rows
      box 파하주문접수결제확인
  box 끝 @${last}`);
      const group = b.layout![0]!.children[0]!;
      const [first, second] = group.children;
      expect(first!.frame.width + second!.frame.width).toBeCloseTo(group.frame.width);
      expect(b.svg).not.toContain('…');
      if (last === 300) expect(first!.frame.width).toBeCloseTo(186.29 + Number(delta));
      expect(b.warnings.map((w) => w.code)).toEqual(last === 600 ? ['auto-shrunk'] : []);
    }
  });

  it.each(['cols', 'rows'])('비율 칸 옆 %s의 높이를 늘려도 다른 행의 네 줄이 모두 들어간다', (kind) => {
    const b = draw(
      screen(`    box 제목 @30%
    ${kind} {height: +20}
      box A
    box 가나다라마바사 {width: 60}`),
    );
    const row = b.layout![0]!.children[0]!;
    expect(row.children[1]!.frame.height).toBeCloseTo(63.6);
    expect(row.children[2]!.frame.height).toBeCloseTo(102.4);
    expect(row.frame.height).toBeCloseTo((63.6 + 102.4) / 0.7);
    expect(b.svg).not.toContain('…');
    expect(b.warnings).toEqual([]);
  });

  it('비율 칸의 높이에 도형의 증가량을 다시 더하지 않는다', () => {
    const b = draw(screen('    box 제목 @30% {height: +20}\n    box 본문 @70%'));
    const row = b.layout![0]!.children[0]!;
    expect(row.children.map((c) => c.box.height)).toEqual([expect.closeTo(63.6), expect.closeTo(148.4)]);
    expect(row.frame.height).toBeCloseTo(212);
    expect(b.warnings).toEqual([]);
  });

  it('비율 칸의 높이에 도형의 감소량을 다시 빼지 않는다', () => {
    const b = draw(screen('    box 가나다라마바사 @50% {width: 60, height: -20}\n    box 본문 @50%'));
    const first = b.layout![0]!.children[0]!.children[0]!;
    expect(first.frame.height).toBeCloseTo(82.4);
    expect(first.box.height).toBeCloseTo(82.4);
  });

  it.each([0, 10, 12])('직접 지정한 높이 %i는 한 줄보다 작아도 유지한다', (height) => {
    for (const last of [50, 380]) {
      const b = draw(screen(`    text A {height: ${height}, font-size: 10}\n    box B\n    box C`, last));
      expect(b.layout![0]!.children[0]!.children[0]!.box.height).toBe(height);
    }
  });

  it.each([400, 418])('단독 SVG에서 한 줄이 들어가지 않는 Markdown은 그리지 않는다 (@%i)', (last) => {
    const source = `ratio: 16:9\nrows {gap: 0}\n  md 첫째 @auto\n  md 둘째 @auto\n  box 끝 @${last}`;
    const b = render({ mode: 'standalone', blocks: [sourceBlock(source)] }).blocks[0]!;
    expect(b.svg).not.toMatch(/첫째|둘째/);
    expect(b.svg).toContain('끝');
    expect(b.warnings.map((w) => w.code)).toContain('auto-shrunk');
    expect(draw(source).slots.map((s) => s.height)).toEqual([(418 - last) / 2, (418 - last) / 2]);
  });
});

it('비율 칸 옆 도형의 높이도 내용에서 한 번만 늘린다', () => {
  const b = draw(
    'ratio: 16:9\nrows {gap: 0}\n  rows @auto\n    box 제목 @30%\n    box 중간 {height: +20}\n    box 본문\n  box 끝 @50',
  );
  const row = b.layout![0]!.children[0]!;
  expect(row.children[1]!.box.height).toBeCloseTo(63.6);
  expect(row.children[0]!.frame.height).toBeCloseTo(row.frame.height * 0.3);
});

it('비율 칸에 적은 음수 높이 경고를 유지한다', () => {
  const b = draw(
    'ratio: 16:9\nrows {gap: 0}\n  rows @auto\n    box 제목 @30% {height: -1000}\n    box 내용 @70%\n  box 끝 @50',
  );
  expect(b.warnings.map((w) => [w.code, w.line])).toContainEqual(['negative-size', 4]);
});

it('자동 행 안에서 @숫자로 적은 세로 칸도 그 높이를 유지한다', () => {
  const b = draw(
    'ratio: 16:9\nrows {gap: 0}\n  rows @auto\n    box A @10\n    box B @30%\n    box C\n  box 끝 @50',
  );
  const row = b.layout![0]!.children[0]!;
  expect(row.children[0]!.box.height).toBe(10);
  expect(row.children[1]!.frame.height).toBeCloseTo(row.frame.height * 0.3);
});

it('고정 높이 Markdown도 한 줄이 들어갈 때부터 그린다', () => {
  const source = 'ratio: 16:9\nrows {gap: 0}\n  md 첫째 @0\n  md 둘째 @10\n  md 셋째 @19.6';
  const b = render({ mode: 'standalone', blocks: [sourceBlock(source)] }).blocks[0]!;
  expect(b.svg).not.toMatch(/첫째|둘째/);
  expect(b.svg).toContain('셋째');
});

describe.each(['embedded', 'standalone'] as const)('자동 영역 안의 증감 (%s)', (mode) => {
  const show = (source: string) =>
    render({ mode, blocks: [sourceBlock(source)], includeLayout: true }).blocks[0]!;
  const screen = (rows: string, last = 50) =>
    show(`ratio: 16:9\nrows {gap: 0}\n  ${rows}\n  box 끝 @${last}`);

  it.each([50, 310])('고정 묶음의 실제 높이로 바깥 50퍼센트를 계산한다 (끝 @%i)', (last) => {
    const rows = (group: string, delta = '') =>
      screen(
        `rows @auto${delta}
    box 위 @50%
    rows ${group}
      box 첫째
      box 둘째
      box 셋째`,
        last,
      );
    const expected = rows('{height: 30, arrange: split}');
    for (const delta of ['', ' {height: +0}']) {
      const b = rows('@30 {arrange: split}', delta);
      const [top, group] = b.layout![0]!.children[0]!.children;
      expect(top!.frame.height).toBeCloseTo(last === 50 ? 58.8 : 54);
      expect(group!.frame.height).toBeCloseTo(58.8);
      for (const child of group!.children) expect(child.box.height).toBeCloseTo(19.6);
      expect(b.svg).toBe(expected.svg);
      expect(b.warnings).toEqual(expected.warnings);
      if (last === 50) expect(b.warnings.map((w) => [w.code, w.line])).toEqual([['sizes-exceed', 5]]);
    }
  });

  it.each(['@30 {arrange: split}', '{height: 30, arrange: split}'])(
    '늘어난 고정 묶음의 몫을 나머지 칸에 다시 배정하지 않는다 (%s)',
    (group) => {
      for (const delta of ['', ' {height: +0}']) {
        const b = screen(`rows @auto${delta}
    box 위 @50%
    rows ${group}
      box 첫째
      box 둘째
      box 셋째
    box 아래`);
        const row = b.layout![0]!.children[0]!;
        expect(row.children.map((c) => c.frame.height)).toEqual([
          expect.closeTo(102.4),
          expect.closeTo(58.8),
          expect.closeTo(43.6),
        ]);
        expect(row.frame.height).toBeCloseTo(204.8);
        expect(b.warnings.map((w) => [w.code, w.line])).toEqual([['sizes-exceed', 5]]);
      }
    },
  );

  it('가로 자동 행에서 직접 높이를 증감한 열을 칸 가운데에 놓는다', () => {
    for (const [attr, height] of [
      ['', 130.8],
      [', height: +0', 43.6],
      [', height: +20', 63.6],
    ] as const) {
      const b = screen(`cols @auto
    rows {arrange: split${attr}}
      box 하나 {fill: lightblue}
    rows
      box 가
      box 나
      box 다`);
      const { frame, box } = b.layout![0]!.children[0]!.children[0]!;
      expect(frame.height).toBeCloseTo(130.8);
      expect(box.height).toBeCloseTo(height);
      expect(box.y + box.height / 2).toBeCloseTo(frame.y + frame.height / 2);
      expect(b.warnings).toEqual([]);
    }
  });

  it.each([350, 360])('가로 분할을 다시 배치해도 높이를 한 번만 늘린다 (끝 @%i)', (last) => {
    const cols = (attr: string) =>
      screen(
        `cols @auto${attr}
    box A {height: +20}
    box B @50`,
        last,
      );
    const original = cols('');
    const zero = cols(' {height: +0}');
    for (const b of [original, zero]) {
      const row = b.layout![0]!.children[0]!;
      expect(row.frame.height).toBeCloseTo(last === 350 ? 63.6 : 58);
      expect(row.children[0]!.box.height).toBeCloseTo(row.frame.height);
      expect(b.height).toBe(450);
      expect(b.warnings.map((w) => w.code)).toEqual(last === 350 ? [] : ['auto-shrunk']);
    }
    expect(zero.svg).toBe(original.svg);
  });

  it.each(['+20', '-10'])('행을 늘려도 가로 칸의 높이는 내용에서 증감한다 (%s)', (delta) => {
    const b = screen(`cols @auto {height: +30}
    box A {height: ${delta}}
    rows {arrange: split, height: ${delta}}
      box B
    box C @50`);
    const row = b.layout![0]!.children[0]!;
    expect(row.frame.height).toBeCloseTo(43.6 + Math.max(0, Number(delta)) + 30);
    expect(row.children[0]!.box.height).toBeCloseTo(43.6 + Number(delta));
    expect(row.children[1]!.box.height).toBeCloseTo(43.6 + Number(delta));
    expect(b.warnings).toEqual([]);
  });

  it.each(['', ' @50'])('이웃에 맞춰 늘어난 열은 남은 높이를 나눈다 (첫 칸%s)', (first) => {
    const cols = (size: string) =>
      screen(`cols ${size}
    rows
      box 가
      box 나
      box 다
    rows {arrange: split}
      box 하나${first} {fill: lightblue}
      box 둘 {fill: lightyellow}`);
    const b = cols('@auto');
    const right = b.layout![0]!.children[0]!.children[1]!;
    expect(right.box.height).toBeCloseTo(130.8);
    expect(right.children.map((child) => child.box.height)).toEqual([
      expect.closeTo(first ? 50 : 65.4),
      expect.closeTo(first ? 80.8 : 65.4),
    ]);
    expect(b.svg).toBe(cols('@130.8').svg);
    expect(b.warnings).toEqual([]);
  });

  it.each(['rows @100', 'rows {height: 100}'])(
    '자동 행 안의 고정 높이가 부족해도 두 줄이 겹치지 않는다 (%s)',
    (group) => {
      for (const title of [100, 90]) {
        const b = screen(`rows @auto
    ${group}
      box 제목 @${title}
      box 첫째
      box 둘째`);
        const [, first, second] = b.layout![0]!.children[0]!.children[0]!.children;
        expect(first!.box.height).toBeCloseTo(19.6);
        expect(second!.box.y - first!.box.y).toBeCloseTo(19.6);
        expect(b.warnings.map((w) => [w.code, w.line])).toEqual([['sizes-exceed', 4]]);
      }
    },
  );

  it('자동 폭 안의 고정 묶음에서도 Markdown 폭을 줄여 옆 칸을 남긴다', () => {
    const b = show(`cols {gap: 0}
  cols @auto
    cols @300
      md 본문 {width: +100}
      box 옆 @50
  box 끝 @50`);
    const group = b.layout![0]!.children[0]!.children[0]!;
    expect(group.children.map((child) => child.frame.width)).toEqual([250, 50]);
    expect(b.warnings.filter((w) => w.code === 'auto-shrunk').map((w) => w.line)).toEqual([3]);
  });

  it('이웃 열의 높이를 나눌 때 긴 쪽의 마지막 줄을 남긴다', () => {
    const b = screen(`cols @auto
    rows
      box 가
      box 나
      box 다
      box 라
    rows {arrange: split}
      box 가나다라마바사 {width: 60}
      box 둘`);
    const right = b.layout![0]!.children[0]!.children[1]!;
    const [first, second] = right.children;
    expect(b.svg).not.toContain('…');
    expect(first!.box.height + second!.box.height).toBeCloseTo(right.box.height);
    expect(b.warnings).toEqual([]);
  });

  it('글자 한 줄을 확보해도 안쪽에 직접 적은 높이는 그대로 둔다', () => {
    const b = screen(`rows @auto
    rows @100
      box 제목 @90
      box 첫째 @5
      box 둘째 {height: 5}`);
    const group = b.layout![0]!.children[0]!.children[0]!;
    expect(group.children.map((item) => item.box.height)).toEqual([90, 5, 5]);
    expect(b.warnings).toEqual([]);
  });

  it.each(['@auto', '@50'])('남는 높이를 쓸 칸이 없어도 40퍼센트의 기준을 유지한다 (%s)', (size) => {
    for (const delta of [0, 20]) {
      const b = screen(`rows @auto {height: +${delta}}
    box 가나다라마바사 @40% {width: 60, height: +20}
    box B ${size}`);
      const row = b.layout![0]!.children[0]!;
      expect(row.frame.height).toBeCloseTo(306 + delta);
      expect(row.children[0]!.box.height).toBeCloseTo(row.frame.height * 0.4);
      expect(b.svg).not.toContain('…');
      expect(b.warnings).toEqual([]);
    }
  });

  it('비율에 필요한 빈 공간과 여백을 포함해 높이를 구한 뒤 가용 높이까지만 줄인다', () => {
    const b = screen(
      `rows @auto {padding: 5, gap: 8}
    box 가나다라마바사 @40% {width: 60, height: +20}
    box B @auto`,
      100,
    );
    const row = b.layout![0]!.children[0]!;
    expect(row.frame.height).toBeCloseTo(318);
    expect(row.children[0]!.box.height).toBeCloseTo(120);
    expect(b.warnings.map((w) => w.code)).toEqual(['auto-shrunk']);
  });

  it.each(['box B', 'md 본문'])('비율이 없으면 높이를 늘려도 각 행의 내용 높이를 보존한다 (%s)', (next) => {
    const rows = (attr: string) =>
      `rows @auto {${next === 'box B' ? 'arrange: split, ' : ''}gap: 0${attr}}
    box 가나다라마바사 {width: 60}
    ${next}`;
    const original = screen(rows(''));
    const children = original.layout![0]!.children[0]!.children;
    expect(children[0]!.box.height).toBeCloseTo(102.4);
    for (const delta of [0, 20]) {
      const b = screen(rows(`, height: +${delta}`));
      const row = b.layout![0]!.children[0]!;
      expect(row.box.height).toBeCloseTo(original.layout![0]!.children[0]!.box.height + delta);
      expect(row.children).toEqual(children);
      expect(b.svg).not.toContain('…');
      if (!delta) expect(b.svg).toBe(original.svg);
    }
  });

  it.each(['rows @200', 'rows {height: 200}'])(
    '안쪽 %s의 증감은 고정 높이에서 나눈 몫을 기준으로 한다',
    (inner) => {
      for (const delta of ['-20', '+20']) {
        const rows = (outer: string) => `rows ${outer}
    ${inner}
      cols {height: ${delta}}
        box 가나다라 {width: 60}
      box 아래`;
        const b = screen(rows('@auto'));
        const fixed = screen(rows('@200'));
        const group = b.layout![0]!.children[0]!.children[0]!;
        expect(group.children.map((c) => c.frame.height)).toEqual([100 + Number(delta), 100 - Number(delta)]);
        expect(b.svg).toBe(fixed.svg);
        expect(b.svg).not.toContain('…');
      }
    },
  );

  it.each(['md 본문', 'image a.png'])('자동 폭을 물려받은 %s의 증가가 옆의 고정 칸을 밀지 않는다', (body) => {
    const b = show(`cols {gap: 0}
  cols @auto
    ${body} {width: +100}
    box 옆 @50
  box 끝 @50`);
    const [group, end] = b.layout![0]!.children;
    const [first, next] = group!.children;
    expect(first!.frame.width).toBe(668);
    expect(next!.frame.x + next!.frame.width).toBe(end!.frame.x);
    expect(b.warnings.filter((w) => w.code === 'auto-shrunk').map((w) => w.line)).toEqual([2]);
  });
});

it('고정 Markdown 행의 한 줄 기준은 삽입용 슬롯 크기를 바꾸지 않는다', () => {
  const source = 'ratio: 16:9\nrows {gap: 0}\n  md 첫째 @10\n  md 둘째 @19.6';
  expect(draw(source).slots.map((s) => [s.height, s.clip])).toEqual([
    [10, true],
    [19.6, true],
  ]);
  const b = render({ mode: 'standalone', blocks: [sourceBlock(source)] }).blocks[0]!;
  expect(b.svg).not.toContain('첫째');
  expect(b.svg).toContain('둘째');
});
