import { describe, expect, it } from 'vitest';
import { diagnose } from '../src/diagnose';
import { editsWith, fixText } from '../src/fix';

const F = '```';
const doc = (...body: string[]) => [`${F}mdv`, ...body, F, ''].join('\n');
const NODES = ['cols', '  box #a 가', '  box #b 나'];

describe('옛 표기 고치기 (#70)', () => {
  it('연결과 값을 고치고, 고친 줄을 문서의 줄과 칸으로 알린다', () => {
    const text = `# 제목\n\n${doc('cols', '  box #a $이름', '  box #b 나', 'a -> b', '---', '이름: 홍길동')}`;
    const fixed = fixText(text);
    expect(fixed.text).toBe(text.replace('a -> b', '#a -> #b').replace('이름: 홍', '$이름 = 홍'));
    expect(fixed.edits).toEqual([
      { line: 7, column: 0, from: 'a -> b', to: '#a -> #b', ref: 'MDV1015' },
      { line: 9, column: 0, from: '이름: 홍길동', to: '$이름 = 홍길동', ref: 'MDV2006' },
    ]);
    expect(diagnose(fixed.text)).toEqual([]);
  });

  it.each([
    ['같은 줄의 """', ['설명: """', '주소: 서울', '시간: 10시', '"""'], '$설명 = """'],
    ['다음 줄의 """', ['설명:', '"""', '주소: 서울', '"""'], '$설명 ='],
  ])('여러 줄 값의 본문은 그대로 둔다: %s', (_, value, first) => {
    const text = doc('text $설명', '---', ...value);
    const fixed = fixText(text);
    expect(fixed.text).toBe(doc('text $설명', '---', first, ...value.slice(1)));
    expect(fixed.edits).toHaveLength(1);
  });

  it('표의 칸 정의도 첫 줄만 고친다', () => {
    const text = doc('table', '  | $내용 |', '  내용: md', '    - 주소: 서울');
    expect(fixText(text).text).toBe(doc('table', '  | $내용 |', '  $내용 = md', '    - 주소: 서울'));
  });

  it.each([
    ['주석', ['  // 메모']],
    ['빈 줄과 주석 여러 개', ['', '  // 하나', '', '      // 둘']],
  ])('표의 칸 정의와 본문 사이에 %s이 있어도 본문은 그대로 둔다', (_, between) => {
    const body = (first: string) => ['table', '  | $내용 |', first, ...between, '    주소: 서울'];
    expect(fixText(doc(...body('  내용: md'))).text).toBe(doc(...body('  $내용 = md')));
    expect(fixText(body('  내용: md').join('\n'), true).text).toBe(body('  $내용 = md').join('\n'));
  });

  it('탭과 연결 줄의 들여쓰기 경고는 표기의 잘못이 아니므로, 남아도 고친다', () => {
    const define = doc('define 카드', '  box $이름');
    expect(fixText(define + doc('rows', '\tuse 카드', '\t\t이름: 김')).text).toBe(
      define + doc('rows', '\tuse 카드', '\t\t$이름 = 김'),
    );
    expect(fixText(doc('table', '\t| $a |', '\ta: box 가')).text).toBe(
      doc('table', '\t| $a |', '\t$a = box 가'),
    );
    expect(fixText(doc(...NODES, '  a -> b')).text).toBe(doc(...NODES, '  #a -> #b'));
  });

  it('되돌린 뒤에 드러난 진단도 본다: 닫지 않은 """ 가 가리던 없는 이름과 안 쓰는 값', () => {
    const text = doc(
      ...['cols', '  box #a $설명', '  box #b $이름', '없음 -> b', 'a -> b'],
      ...['---', '안씀: 0', '이름: 김', '설명: """', '본문'],
    );
    const fixed = fixText(text);
    expect(fixed.edits.map((e) => e.to)).toEqual(['#a -> #b', '$이름 = 김']);
    const left = new Set(diagnose(fixed.text).map((d) => d.line));
    expect(fixed.edits.filter((e) => left.has(e.line))).toEqual([]);
  });

  describe('새 표기와 섞인 같은 이름', () => {
    const at = (...values: string[]) => doc('text $이름', '---', ...values);

    it('이미 쓰이는 새 표기의 값을 덮게 되는 줄은 고치지 않는다', () => {
      for (const text of [
        at('$이름 = 새것', '이름: 옛것'),
        at('$이름 = 새것', '이름: 옛것', '이름: 더 옛것'),
        doc('table', '  | $이름 |', '  $이름 = 새것', '  이름: 옛것'),
        doc('define 카드', '  box $이름') + doc('use 카드', '$이름 = 새것', '이름: 옛것'),
      ]) {
        expect(fixText(text)).toEqual({ text, edits: [] });
      }
    });

    it('고치지 않는 줄이 여러 줄 값이면 그 본문도 그대로 둔다', () => {
      const text = at('$이름 = 새것', '이름: """', '주소: 서울', '이름: 본문', '"""');
      expect(fixText(text)).toEqual({ text, edits: [] });
    });

    it('덮지 않으면 고친다: 새 표기가 뒤에 있거나, 둘 다 옛 표기거나, 자리가 다르다', () => {
      expect(fixText(at('이름: 옛것', '$이름 = 새것')).text).toBe(at('$이름 = 옛것', '$이름 = 새것'));
      expect(fixText(at('이름: """', '하나', '"""', '이름: 둘')).text).toBe(
        at('$이름 = """', '하나', '"""', '$이름 = 둘'),
      );
      const define = doc('define 카드', '  box $이름');
      const cards = (second: string) =>
        define + doc('rows', '  use 카드', '    $이름 = 가', '  use 카드', `    ${second}`);
      expect(fixText(cards('이름: 나')).text).toBe(cards('$이름 = 나'));
    });

    it('여러 줄 값의 본문에 든 같은 모양의 줄은 값으로 세지 않는다', () => {
      const values = (sign: (name: string) => string) =>
        doc(
          'rows',
          '  text $설명',
          '  text $이름',
          '---',
          `${sign('설명')}"""`,
          '$이름 = 본문',
          '"""',
          `${sign('이름')}김`,
        );
      expect(fixText(values((n) => `${n}: `)).text).toBe(values((n) => `$${n} = `));
    });
  });

  it('고쳐도 진단이 남는 줄은 되돌린다: 쓰이지 않는 값, 없는 이름, 닫지 않은 """', () => {
    for (const text of [
      doc('define 카드', '  box $이름', 'rows', '  use 카드', '    $이름 = 가', '    fill: red'),
      doc('cols', '  box 가', '  box 나', '가 -> 나'),
      doc('text $설명', '---', '설명: """', '닫지 않음'),
    ]) {
      expect(fixText(text)).toEqual({ text, edits: [] });
    }
  });

  it('되돌린 여러 줄 값의 본문도 고치지 않는다. 본문의 이름과 같은 자리가 있어도 그렇다', () => {
    const text = doc('text $주소', '---', '안 쓰는 말: 0', '메모: """', '주소: 서울', '"""');
    expect(fixText(text)).toEqual({ text, edits: [] });
  });

  it('되돌린 줄 아래의 다른 줄은 계속 고친다', () => {
    const fixed = fixText(doc(...NODES, '없음 -> b', 'a -> b'));
    expect(fixed.edits.map((e) => e.line)).toEqual([6]);
  });

  it('인용문과 목록의 앞머리, 들여쓰기, 줄 끝의 공백, 줄바꿈 방식을 그대로 둔다', () => {
    const text = [
      `> - ${F}mdv`,
      '>   cols',
      '>   \tbox #a 가',
      '>   \tbox #b 나',
      '>   a -> b  ',
      `>   ${F}`,
      '> 글: 그대로',
      '',
    ].join('\r\n');
    const fixed = fixText(text);
    expect(fixed.text).toBe(text.replace('a -> b  ', '#a -> #b  '));
    expect(fixed.edits).toEqual([{ line: 5, column: 4, from: 'a -> b', to: '#a -> #b', ref: 'MDV1015' }]);
  });

  it('줄바꿈이 섞인 문서도 줄마다 그대로 둔다', () => {
    const text = `글\r\n글\n${F}mdv\r\ncols\n  box #a 가\r\n  box #b 나\na -> b\r\n${F}`;
    expect(fixText(text).text).toBe(text.replace('a -> b', '#a -> #b'));
  });

  it('전용 블록 밖과 다른 언어의 블록은 보지 않는다', () => {
    const text = `이름: 값\n\n${F}js\na -> b\n${F}\n`;
    expect(fixText(text)).toEqual({ text, edits: [] });
  });

  it('다른 블록의 정의에 값을 채우는 블록과 단독 파일도 고친다', () => {
    const define = doc('define 카드', 'box $이름');
    expect(fixText(define + doc('use 카드', '이름: 가')).text).toBe(define + doc('use 카드', '$이름 = 가'));
    expect(fixText([...NODES, 'a -> b'].join('\n'), true).text).toBe([...NODES, '#a -> #b'].join('\n'));
  });

  it('단독 파일은 고칠 수 없는 알림(md 서식)이 있어도 고치고, 다시 고쳐도 바뀌지 않는다', () => {
    const once = fixText('cols\n  md\n    **굵게**\n  box #a 가\n  box #b 나\na -> b\n', true);
    expect(once.edits).toHaveLength(1);
    expect(fixText(once.text, true)).toEqual({ text: once.text, edits: [] });
  });

  it('같은 이름을 여러 번 적었으면 위 줄은 아래 줄과 함께 고친다. 어느 줄부터 고쳐도 모두 고친 것과 같다', () => {
    const text = doc(
      'cols',
      '  text $이름',
      '  text $주소',
      '---',
      '이름: 하나',
      '주소: 가',
      '이름: 둘',
      '이름: 셋',
    );
    const { edits } = fixText(text);
    expect(edits.map((e) => editsWith(edits, e).map((x) => x.line))).toEqual([[6, 8, 9], [7], [8, 9], [9]]);
  });

  it('블록이 많고 고칠 줄이 많아도 오래 걸리지 않는다', () => {
    const block = doc('define 카드', '  box $이름', 'rows', ...Array(8).fill('  use 카드\n    이름: 가'));
    const started = performance.now();
    expect(fixText(block.repeat(60)).edits).toHaveLength(480);
    expect(performance.now() - started).toBeLessThan(3000);
  });
});
