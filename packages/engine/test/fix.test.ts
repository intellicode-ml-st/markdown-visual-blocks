import { describe, expect, it } from 'vitest';
import { render } from '../src/index';

/** 줄마다 붙은 고침. 고침이 없는 경고는 undefined */
const fixes = (source: string) =>
  render({ blocks: [{ id: 'b', source, startLine: 1 }], mode: 'embedded' })
    .blocks[0]!.warnings.filter((w) => ['MDV1015', 'MDV2006'].includes(w.ref))
    .map((w) => w.fix);

describe('경고에 붙는 고침: 고칠 글이 하나로 정해질 때만 붙는다 (#70)', () => {
  it.each([
    ['a -> b', '#a -> #b'],
    ['a <-> #b', '#a <-> #b'],
    ['#a--b', '#a--#b'],
    ['a -> b : 예', '#a -> #b : 예'],
    ['.선 .굵게 a -> b {stroke: red} : .강조 예', '.선 .굵게 #a -> #b {stroke: red} : .강조 예'],
  ])('연결: %s', (from, to) => {
    expect(fixes(from)).toEqual([{ from, to }]);
  });

  it.each([
    ['a -> b -> c'],
    ['#a -> #b 라벨'],
    ['#a -> #b{stroke: red}'],
    ['a -> b 라벨'],
    ['#a -> #b -> #c'],
  ])('연결: 다른 까닭이거나 #만 붙여서는 맞지 않는 줄에는 붙지 않는다: %s', (line) => {
    expect(fixes(line)).toEqual([undefined]);
  });

  it.each([
    ['이름: 홍길동', '$이름 = 홍길동'],
    ['이름:홍길동', '$이름 = 홍길동'],
    ['설명: """', '$설명 = """'],
    ['비움:', '$비움 ='],
    ['주소: https://e.com/a:b', '$주소 = https://e.com/a:b'],
  ])('값: %s', (from, to) => {
    expect(fixes(`text 가\n---\n${from}`)[0]).toEqual({ from, to });
  });

  it('값: 변수 이름으로 쓸 수 없거나 콜론이 없으면 붙지 않는다', () => {
    expect(fixes('text 가\n---\n담당 이름: 김\n2호: 김\n그냥 글')).toEqual([undefined, undefined, undefined]);
  });

  it('조각의 값과 표의 칸 정의에도 붙는다', () => {
    expect(fixes('define 카드\n  box $이름\nrows\n  use 카드\n    이름: 가')).toEqual([
      { from: '이름: 가', to: '$이름 = 가' },
    ]);
    expect(fixes('table\n  | $내용 |\n  내용: 가')).toEqual([{ from: '내용: 가', to: '$내용 = 가' }]);
  });

  it('값: 같은 자리의 앞선 값을 덮게 되면 그 줄 번호를 함께 준다', () => {
    expect(fixes('text $이름\n---\n$이름 = 가\n이름: 나')).toEqual([
      { from: '이름: 나', to: '$이름 = 나', overrides: 3 },
    ]);
    expect(fixes('table\n  | $내용 |\n  $내용 = 가\n  내용: 나')).toEqual([
      { from: '내용: 나', to: '$내용 = 나', overrides: 3 },
    ]);
  });

  it('값: 앞선 줄이 옛 표기여도 줄 번호를 준다. 자리가 다르면 주지 않는다', () => {
    expect(fixes('text $이름\n---\n이름: 가\n이름: 나\n이름: 다').map((f) => f?.overrides)).toEqual([
      undefined,
      3,
      4,
    ]);
    expect(fixes('table\n  | $내용 |\n  내용: 가\n  내용: 나').map((f) => f?.overrides)).toEqual([
      undefined,
      3,
    ]);
    const uses = 'define 카드\n  box $이름\nrows\n  use 카드\n    이름: 가\n  use 카드\n    이름: 나';
    expect(fixes(uses).map((f) => f?.overrides)).toEqual([undefined, undefined]);
  });
});
