import { describe, expect, it } from 'vitest';
import { describeBlock, findSlots, render, type SourceBlock } from '../src/index';

const doc = (...sources: string[]): SourceBlock[] =>
  sources.map((source, i) => ({ id: `b${i}`, source, startLine: i * 100 + 1 }));
const drawAll = (blocks: SourceBlock[], mode: 'embedded' | 'standalone' = 'embedded') =>
  render({ blocks, mode, colors: 'fixed' }).blocks.map((b) => ({
    ...b,
    codes: b.warnings.map((w) => [w.code, w.line]),
  }));
const draw = (source: string) => drawAll(doc(source), 'standalone')[0]!;

const CARD = ['define 카드', '  box {fill: lightyellow}', '    text $제목', '    text $설명', ''].join('\n');

describe('블록 안의 조각 (define 아래에 들여쓴 것, use 줄)', () => {
  it('조각을 여러 번 쓰고 줄마다 값을 준다', () => {
    const block = draw(
      `${CARD}cols\n  use 카드\n    $제목 = 로그인\n    $설명 = 계정 확인\n  use 카드\n    $제목 = 주문\n    $설명 = 재고 확인`,
    );
    expect(block.status).toBe('drawn');
    expect(block.codes).toEqual([]);
    for (const text of ['로그인', '계정 확인', '주문', '재고 확인'])
      expect(block.svg).toContain(`>${text}</text>`);
    expect(block.svg!.match(/fill="#fff6c9"/g)!.length).toBe(2);
  });

  it('첫 줄이 조각의 정의여도 그리는 블록이다. 단독 파일에서도 쓸 수 있다', () => {
    const block = draw(`${CARD}use 카드\n  $제목 = 가\n  $설명 = 나`);
    expect(block).toMatchObject({ status: 'drawn', codes: [] });
    // 첫 줄이 이 블록의 조각을 쓰는 줄이어도 사용 블록이 아니다
    expect(draw(`use 카드\n  $제목 = 가\n  $설명 = 나\n${CARD}`)).toMatchObject({
      status: 'drawn',
      codes: [],
    });
  });

  it.each(['#a', '.강조', '@120', '{width: 200}', '#a .강조 @120 {fill: lightblue}'])(
    '첫 줄의 조각 이름 뒤에 %s 가 와도 이 블록의 조각을 쓴다',
    (rest) => {
      const source = `use 칸 ${rest}\n  $글 = 가\ndefine 칸\n  box $글\nstyle 강조 {font-weight: bold}`;
      const [block] = drawAll(doc(source), 'standalone');
      expect(block).toMatchObject({ status: 'drawn', codes: [] });
      expect(block!.svg).toContain('>가</text>');
      expect(describeBlock(source)).toMatchObject({ role: 'draw', refers: false });
      // 그 이름의 조각이 없으면 앞에서처럼 사용 블록이다
      expect(describeBlock(source.replace('define 칸', 'define 줄')).role).toBe('use');
    },
  );

  it('use 줄의 이름, 크기, 속성은 조각의 맨 위 오브젝트가 갖는다. 안쪽 이름은 바깥에서 가리킬 수 없다', () => {
    const block = draw(
      'define 칸\n  box #안 $글\n\ncols\n  use 칸 #a @30% {fill: lightblue}\n    $글 = 가\n  use 칸 #b\n    $글 = 나\n#a -> #b\n#안 -> #b',
    );
    expect(block.codes).toEqual([['unknown-name', 10]]);
    expect(block.svg).toContain('fill="#d0e7f9"');
  });

  it('부모의 each 는 조각 자신의 속성보다 약하다', () => {
    const block = draw(
      'style 파랑 {fill: lightblue}\ndefine 칸\n  box {fill: lightyellow}\n\ncols {each: 파랑}\n  use 칸\n  box 가',
    );
    expect(block.svg!.match(/fill="#fff6c9"/g)!.length).toBe(1);
    expect(block.svg!.match(/fill="#d0e7f9"/g)!.length).toBe(1);
  });

  it('값이 없는 자리는 블록의 값이 채운다. 그래도 없으면 경고하고, 쓰이지 않은 값도 알린다', () => {
    const passed = draw(`${CARD}use 카드\n  $제목 = 가\n---\n$설명 = 블록의 값`);
    expect(passed.codes).toEqual([]);
    expect(passed.svg).toContain('>블록의 값</text>');
    expect(draw(`${CARD}use 카드\n  $제목 = 가\n  $없는것 = 나`).codes).toEqual([
      ['missing-value', 4],
      ['unused-value', 7],
    ]);
  });

  it('여러 줄 값과 Markdown 자리도 채운다. 빈자리의 번호는 겹치지 않는다', () => {
    const source =
      'define 칸\n  md $글\n\ncols\n  use 칸\n    $글 =\n      """\n      **가**\n      둘째\n      """\n  use 칸\n    $글 = 나';
    const slots = findSlots(doc(source));
    expect(slots.map((s) => [s.slotId, s.source])).toEqual([
      ['b0:0', '**가**\n둘째'],
      ['b0:1', '나'],
    ]);
  });

  it('조각이 여러 오브젝트면 위아래로 묶는다. 조각 안에서 다른 조각을 쓰고 값을 넘길 수 있다', () => {
    const block = draw(
      'define 줄\n  text $글\n\ndefine 묶음\n  use 줄\n    $글 = $머리\n  box $본문\n\nuse 묶음\n  $머리 = 위\n  $본문 = 아래',
    );
    expect(block.codes).toEqual([]);
    expect(block.svg).toContain('>위</text>');
    expect(block.svg).toContain('>아래</text>');
  });

  it('없는 조각, 자기 자신을 쓰는 조각, 조각 안의 연결 줄은 알리고 나머지를 그린다', () => {
    expect(draw('cols\n  use 없음\n  box 가')).toMatchObject({
      status: 'drawn',
      codes: [['unknown-part', 2]],
    });
    const cycle = draw('define 가\n  box 상자\n    use 나\n\ndefine 나\n  use 가\n\nuse 가');
    expect(cycle.status).toBe('drawn');
    expect(cycle.codes.map((c) => c[0])).toEqual(['part-cycle']);
    expect(draw('define 칸\n  box #x 가\n  box #y 나\n  #x -> #y\n\nuse 칸').codes).toEqual([
      ['part-connection', 4],
    ]);
  });

  it('중첩 깊이는 펼친 뒤의 모양으로 센다', () => {
    const block = draw('define 깊음\n  box\n    box\n      box 끝\n\nbox\n  use 깊음');
    expect(block.codes).toEqual([['too-deep', 7]]);
  });

  it('같은 이름의 조각이 둘이면 둘째에 경고하고 첫째를 쓴다', () => {
    const block = draw('define 칸\n  box 첫째\n\ndefine 칸\n  box 둘째\n\nuse 칸');
    expect(block.codes).toEqual([['duplicate-define', 4]]);
    expect(block.svg).toContain('>첫째</text>');
  });
});

describe('문서의 정의 블록을 조각으로 쓰기', () => {
  it('같은 블록에 조각이 없으면 문서의 정의 블록을 찾는다', () => {
    const [def, block] = drawAll(
      doc(
        'define 명함\ncols\n  circle $이름\n  box $소개',
        'rows\n  use 명함\n    $이름 = 김\n    $소개 = 설계\n  use 명함\n    $이름 = 이\n    $소개 = 구현',
      ),
    );
    expect(def!.status).toBe('drawn');
    expect(block).toMatchObject({ status: 'drawn', codes: [], dependsOn: ['b0'] });
    for (const text of ['김', '설계', '이', '구현']) expect(block!.svg).toContain(`>${text}</text>`);
  });

  it('정의 블록이 자신의 조각을 쓰면 그 조각도 함께 온다', () => {
    const [, block] = drawAll(
      doc('define 틀\ndefine 칸\n  box $글\n\ncols\n  use 칸\n    $글 = 정의 안의 조각', 'use 틀'),
    );
    expect(block!.codes).toEqual([]);
    expect(block!.svg).toContain('>정의 안의 조각</text>');
  });

  it('단독 파일에는 문서가 없으므로 찾지 못한다', () => {
    expect(draw('cols\n  use 명함\n    $이름 = 김').codes).toEqual([['unknown-part', 2]]);
  });
});
