import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { findSlots, render, type SourceBlock } from '../src/index';

const FENCE = '"""';
const DEFINE = ['define 회의록', 'cols', '  box #t $제목', '  box $참석자', '  md $내용'].join('\n');

function doc(...sources: string[]): SourceBlock[] {
  return sources.map((source, i) => ({ id: `b${i}`, source, startLine: i * 100 + 1 }));
}
function draw(blocks: SourceBlock[], mode: 'embedded' | 'standalone' = 'embedded') {
  return render({ blocks, mode, colors: 'fixed' }).blocks.map((b) => ({
    ...b,
    codes: b.warnings.map((w) => [w.code, w.line]),
  }));
}

describe('한 블록 안에서 내용 분리 (--- 아래의 값)', () => {
  it('$이름 자리에 값을 채운다', () => {
    const [block] = draw(
      doc(
        ['cols', '  box $제목', '  box $참석자', '---', '$제목 = 주간 회의', '$참석자 = 김, 이'].join('\n'),
      ),
    );
    expect(block!.codes).toEqual([]);
    expect(block!.svg).toContain('>주간 회의</text>');
    expect(block!.svg).toContain('>김, 이</text>');
    expect(block!.svg).not.toContain('$');
  });

  it('여러 줄 값은 도형에서 줄마다 그려진다', () => {
    const [block] = draw(
      doc(['box $글', '---', '$글 =', `  ${FENCE}`, '  첫째', '  둘째', `  ${FENCE}`].join('\n')),
    );
    expect(block!.svg).toContain('>첫째</text>');
    expect(block!.svg).toContain('>둘째</text>');
  });

  it('값이 없는 자리는 이름을 그대로 보이고 그 줄에 경고한다', () => {
    const [block] = draw(doc(['cols', '  box $제목', '  box $없음', '---', '$제목 = 회의'].join('\n')));
    expect(block!.codes).toEqual([['missing-value', 3]]);
    expect(block!.svg).toContain('>$없음</text>');
  });

  it('쓰이지 않는 값은 그 줄에 경고한다', () => {
    const [block] = draw(doc(['box $제목', '---', '$제목 = 회의', '$남는값 = 1'].join('\n')));
    expect(block!.codes).toEqual([['unused-value', 4]]);
  });

  it('일반 글의 금액은 경고하고 Markdown 수식은 그대로 둔다', () => {
    const [block] = draw(doc('cols\n  box 가격 $100\n  md\n    수식 $x^2$'));
    expect(block!.codes).toEqual([['quote-text', 2]]);
    expect(block!.svg).toContain('>가격 $100</text>');
  });
});

describe('블록 간 참조 (define, use)', () => {
  const USE_A = [
    'use 회의록',
    '$제목 = 주간 회의',
    '$참석자 = 김, 이',
    '$내용 =',
    `  ${FENCE}`,
    '  **결정** 사항',
    `  ${FENCE}`,
  ].join('\n');
  const USE_B = ['use 회의록', '$제목 = 설계 검토', '$참석자 = 박', '$내용 = 한 줄'].join('\n');

  it('정의 하나를 사용 블록 둘이 각자의 값으로 그린다', () => {
    const [def, a, b] = draw(doc(DEFINE, USE_A, USE_B));
    expect([def!.status, a!.status, b!.status]).toEqual(['drawn', 'drawn', 'drawn']);
    expect([def!.codes, a!.codes, b!.codes]).toEqual([[], [], []]);
    expect(a!.svg).toContain('>주간 회의</text>');
    expect(b!.svg).toContain('>설계 검토</text>');
    expect(a!.dependsOn).toEqual(['b0']);
    expect(def!.dependsOn).toEqual([]);
  });

  it('정의 블록은 $이름 이 보이는 상태로 그린다. hide: yes 를 적을 때만 숨긴다', () => {
    expect(draw(doc(DEFINE))[0]).toMatchObject({ status: 'drawn', warnings: [] });
    const [def] = draw(doc(DEFINE.replace('define 회의록', 'define 회의록\nhide: no')));
    expect(def!.status).toBe('drawn');
    expect(draw(doc(DEFINE.replace('define 회의록', 'define 회의록\nhide: yes')))[0]!.status).toBe('hidden');
    expect(def!.codes).toEqual([]);
    expect(def!.svg).toContain('>$제목</text>');
  });

  it('정의는 사용 블록의 뒤에 있어도 된다', () => {
    const [use, def] = draw(doc(USE_B, DEFINE));
    expect(use!.status).toBe('drawn');
    expect(use!.dependsOn).toEqual([def!.id]);
  });

  it('사용 블록의 md 빈자리는 그 블록의 번호를 갖고 채운 본문을 원문으로 갖는다', () => {
    const blocks = doc(DEFINE, USE_A, USE_B);
    expect(findSlots(blocks).map((s) => [s.blockId, s.slotId, s.source])).toEqual([
      ['b0', 'b0:0', '$내용'],
      ['b1', 'b1:0', '**결정** 사항'],
      ['b2', 'b2:0', '한 줄'],
    ]);
    const [, a] = draw(blocks);
    expect(a!.slots.map((s) => [s.slotId, s.source])).toEqual([['b1:0', '**결정** 사항']]);
  });

  it('빈자리의 원문이 채운 값이면 그 값을 적은 줄을 함께 돌려준다 (#74)', () => {
    const blocks = doc(
      'define 카드\nrows\n  image $그림\n  image ./고정.png',
      'use 카드\n$그림 = ./a.png',
      'cols\n  use 카드\n    $그림 = ./b.png\n  use 카드\n    $그림 = $공통\n---\n$공통 = ./c.png',
    );
    expect(findSlots(blocks).map((s) => [s.source, s.line, s.valueLine])).toEqual([
      ['$그림', 3, undefined],
      ['./고정.png', 4, undefined],
      ['./a.png', 3, 102],
      ['./고정.png', 4, undefined],
      ['./b.png', 3, 203],
      ['./고정.png', 4, undefined],
      ['./c.png', 3, 207],
      ['./고정.png', 4, undefined],
    ]);
  });

  it('없는 정의를 참조하면 사용 블록 자리에 정의 이름과 함께 경고한다', () => {
    const [use] = draw(doc('use 없는양식\n$제목 = 가'));
    expect(use!.status).toBe('failed');
    expect(use!.warnings).toEqual([
      expect.objectContaining({ code: 'unknown-define', line: 1, severity: 'fatal' }),
    ]);
    expect(use!.warnings[0]!.message).toContain('없는양식');
  });

  it('값이 없는 자리는 사용 블록의 첫 줄에 경고한다', () => {
    const [, use] = draw(doc(DEFINE, 'use 회의록\n$제목 = 가'));
    expect(use!.codes).toEqual([
      ['missing-value', 101],
      ['missing-value', 101],
    ]);
    expect(use!.status).toBe('drawn');
  });

  it('정의에 오류가 있으면 정의 블록에 줄 번호로, 사용 블록에는 한 줄로 알린다', () => {
    const broken = ['define 양식', 'cols', '  box $제목', '  bx 모름', '  box 끝 {width: wide}'].join('\n');
    const [def, use] = draw(doc(broken, 'use 양식\n$제목 = 가'));
    expect(def!.codes).toEqual([
      ['unknown-line', 4],
      ['bad-value', 5],
    ]);
    expect(use!.codes).toEqual([['define-has-errors', 101]]);
    expect(use!.svg).toContain('>가</text>');
  });

  it('정의를 그릴 수 없으면 사용 블록도 그 이유로 실패한다', () => {
    const [def, use] = draw(doc(`define 양식\nbox\n  ${FENCE}\n  닫지 않음`, 'use 양식'));
    expect(def!.status).toBe('failed');
    expect(use!.warnings).toEqual([expect.objectContaining({ code: 'define-broken', severity: 'fatal' })]);
  });

  it('같은 이름의 정의가 둘이면 둘째에 경고하고 첫 정의를 쓴다', () => {
    const [, second, use] = draw(
      doc('define 양식\nbox "첫째 $값"', 'define 양식\nbox 둘째', 'use 양식\n$값 = 가'),
    );
    expect(second!.codes).toEqual([['duplicate-define', 101]]);
    expect(use!.dependsOn).toEqual(['b0']);
  });

  it('정의 블록에 hide: yes 를 적으면 정의는 보이지 않고 사용 블록은 그대로 그려진다', () => {
    const hidden = DEFINE.replace('define 회의록', 'define 회의록\nhide: yes');
    const [def, use] = draw(doc(hidden, 'use 회의록\n$제목 = 가\n$참석자 = 나\n$내용 = 다'));
    expect(def).toMatchObject({ status: 'hidden', warnings: [] });
    expect(def!.svg).toBeUndefined();
    expect(use!.status).toBe('drawn');
    expect(use!.codes).toEqual([]);
    expect(use!.svg).toContain('>가</text>');
  });

  it('숨긴 정의에 오류가 있으면 숨기지 않고 그려서 경고를 보인다. 배치 단계의 경고도 같다', () => {
    const late = draw(doc('define 양식\nbox $값 {fill: skyish}'))[0]!;
    expect(late.status).toBe('drawn');
    expect(late.codes).toEqual([['bad-value', 2]]);
    const broken = 'define 양식\nhide: yes\ncols\n  bx 모름\n  box $값';
    const [def] = draw(doc(broken));
    expect(def!.status).toBe('drawn');
    expect(def!.codes).toEqual([['unknown-line', 4]]);
    expect(draw(doc('define 양식\nhide: maybe\nbox $값'))[0]!.codes).toEqual([['bad-value', 2]]);
  });

  it('한 블록의 오류는 다른 블록에 영향을 주지 않는다', () => {
    const [bad, def, use] = draw(doc('use 없음', DEFINE, 'use 회의록\n$제목 = 가\n$참석자 = 나\n$내용 = 다'));
    expect(bad!.status).toBe('failed');
    expect([def!.status, use!.status]).toEqual(['drawn', 'drawn']);
    expect(use!.codes).toEqual([]);
  });

  it('단독 파일에서 정의를 찾을 수 없으면 같은 파일에 적는 방법을 알린다', () => {
    const [block] = draw(doc('use 회의록\n$제목 = 가'), 'standalone');
    expect(block!.warnings.at(-1)).toMatchObject({
      code: 'no-ref-standalone',
      severity: 'fatal',
      message:
        '단독 파일에서 참조할 정의가 없음. 같은 파일에 "define 이름"을 적고 그 아래에 내용을 들여쓸 것. "$이름 = 값" 줄은 use 아래에 들여쓸 것.',
    });
    // 같은 원문을 알린 대로 고치면 값까지 들어간다. 정의는 앞에 두어도 뒤에 두어도 된다
    const [use, define] = ['use 회의록\n  $제목 = 가', 'define 회의록\n  box $제목'];
    for (const source of [`${use}\n${define}`, `${define}\n${use}`]) {
      const [fixed] = draw(doc(source), 'standalone');
      expect([fixed!.status, fixed!.codes]).toEqual(['drawn', []]);
      expect(fixed!.svg).toContain('>가</text>');
    }
  });
});

describe('기준 예제: 회의록 양식 (정의 하나, 사용 둘)', () => {
  it('fixtures/reference.md 의 전용 블록이 모두 경고 없이 그려진다', () => {
    const text = readFileSync(fileURLToPath(new URL('./fixtures/reference.md', import.meta.url)), 'utf8');
    const lines = text.split('\n');
    const blocks: SourceBlock[] = [];
    for (let i = 0; i < lines.length; i++) {
      if (lines[i] !== '```mdv') continue;
      const end = lines.indexOf('```', i + 1);
      blocks.push({ id: `b${i}`, source: lines.slice(i + 1, end).join('\n'), startLine: i + 2 });
      i = end;
    }
    expect(blocks).toHaveLength(8);
    const results = draw(blocks);
    expect(results.every((r) => r.status === 'drawn')).toBe(true);
    expect(results.flatMap((r) => r.warnings)).toEqual([]);
    expect(results[3]!.svg).toContain('>주간 회의</text>');
    expect(results[4]!.svg).toContain('>설계 검토</text>');
    expect(results[3]!.slots[0]!.source).toContain('## 결정 사항');
  });
});
