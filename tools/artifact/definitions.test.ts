import { describe, expect, it } from 'vitest';
import { describeBlock } from '../../packages/engine/src/index';
import { withDefinitions } from './definitions.mts';

const MEETING = 'define 회의록\nrows\n  box $제목';
const USE_MEETING = 'use 회의록\n제목: 주간 회의';
const CARD = 'define 명함\nhide: yes\ncols\n  circle $이름';
const USE_CARD = 'use 명함\n이름: 김';
const FRAGMENT = 'define 카드\n  box $제목\n\ncols\n  use 카드\n    제목: 로그인';

describe('다른 블록의 정의를 쓰는 예제를 문서로', () => {
  it('정의를 쓰지 않는 블록은 그대로', () => {
    expect(withDefinitions('box 가', ['box 가', MEETING])).toBe('box 가');
  });

  it('블록 안의 조각만 쓰면 그대로 (같은 블록에 정의가 있다)', () => {
    expect(withDefinitions(FRAGMENT, [FRAGMENT, MEETING])).toBe(FRAGMENT);
  });

  it('문서의 정의 블록을 쓰면 정의 블록과 사용 블록을 각각 울타리로 감싼 Markdown 문서로', () => {
    const doc = withDefinitions(USE_MEETING, [MEETING, USE_MEETING, CARD, USE_CARD]);
    expect(doc).toBe(`\`\`\`mdv\n${MEETING}\n\`\`\`\n\n\`\`\`mdv\n${USE_MEETING}\n\`\`\`\n`);
  });

  it('숨긴 정의 블록도 찾는다', () => {
    expect(withDefinitions(USE_CARD, [MEETING, USE_MEETING, CARD, USE_CARD])).toContain(CARD);
  });

  it('조각 안에서 쓴 이름도 문서의 정의 블록에서 찾는다 (같은 블록에 그 조각이 없을 때)', () => {
    const inner = 'cols\n  use 명함\n    이름: 박';
    expect(withDefinitions(inner, [CARD, inner])).toContain(CARD);
  });

  it('첫 줄 앞의 빈 줄과 주석은 건너뛴다 (엔진과 같게)', () => {
    const define = '// 회의 기록 양식\n\ndefine 회의록\nrows\n  box $제목';
    const use = '// 이번 주\nuse 회의록\n제목: 주간 회의';
    expect(describeBlock(define).role).toBe('define');
    expect(describeBlock(use).role).toBe('use');
    expect(withDefinitions(use, [define, use])).toBe(
      `\`\`\`mdv\n${define}\n\`\`\`\n\n\`\`\`mdv\n${use}\n\`\`\`\n`,
    );
  });

  it('정의 블록과 사용 블록의 이름은 줄 끝까지다 (빈칸이 있어도)', () => {
    const define = 'define 개인 카드\nbox $이름';
    const use = 'use 개인 카드\n이름: 김';
    expect(withDefinitions(use, [define, use])).toContain(define);
  });

  it('여러 줄 글(""" 구간), md 본문, --- 아래 값 속의 use 줄은 쓰는 이름이 아니다', () => {
    const quoted = 'box #note\n  """\n  use 회의록\n  """';
    const body = 'md\n  use 회의록 처럼 적는다';
    const values = 'box $설명\n---\n설명: """\nuse 회의록\n"""';
    for (const block of [quoted, body, values]) {
      expect(describeBlock(block).refers).toBe(false);
      expect(withDefinitions(block, [MEETING, block])).toBe(block);
    }
  });

  it('정의 블록이 다른 정의 블록을 쓰면 그것도 넣는다. 서로 가리켜도 끝난다', () => {
    const a = 'define 가\nuse 나';
    const b = 'define 나\nuse 가';
    const doc = withDefinitions('use 가', [a, b, 'use 가']);
    expect(doc.indexOf(a)).toBeGreaterThan(-1);
    expect(doc.indexOf(b)).toBeGreaterThan(-1);
    expect(doc.split('```mdv').length - 1).toBe(3);
  });

  it('찾지 못한 이름은 두고(블록 그대로), 끝 줄바꿈 차이는 무시한다 (가이드 블록의 원문은 줄바꿈으로 끝난다)', () => {
    expect(withDefinitions('use 없음\n', ['use 없음\n'])).toBe('use 없음\n');
    expect(withDefinitions(`${USE_MEETING}\n`, [`${MEETING}\n`, `${USE_MEETING}\n`])).toBe(
      withDefinitions(USE_MEETING, [MEETING, USE_MEETING]),
    );
  });

  it('원문에 백틱 울타리가 있으면 더 긴 울타리로 감싼다', () => {
    const def = 'define 글\nmd $본문';
    const use = 'use 글\n본문:\n  """\n  ```js\n  x\n  ```\n  """';
    expect(withDefinitions(use, [def, use])).toContain(`\`\`\`\`mdv\n${use}\n\`\`\`\`\n`);
  });
});
