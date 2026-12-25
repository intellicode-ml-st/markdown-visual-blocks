import { describe, expect, it } from 'vitest';
import { diagnose } from '../src/diagnose';
import { fixText } from '../src/fix';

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

  it('블록이 많고 고칠 줄이 많아도 오래 걸리지 않는다', () => {
    const block = doc('define 카드', '  box $이름', 'rows', ...Array(8).fill('  use 카드\n    이름: 가'));
    const started = performance.now();
    expect(fixText(block.repeat(60)).edits).toHaveLength(480);
    expect(performance.now() - started).toBeLessThan(3000);
  });
});
