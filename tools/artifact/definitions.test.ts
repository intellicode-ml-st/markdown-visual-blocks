import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { describeBlock } from '../../packages/engine/src/index';
import { diagnose } from '../../packages/markdown/src/index';
import * as guideDefinitions from '../guide/definitions.mts';
import * as guideFences from '../guide/fences.mts';
import * as artifactDefinitions from './definitions.mts';
import * as artifactFences from './fences.mts';

// #46, PR #51 리뷰 6: 저장소 가이드 빌드(tools/guide, main 에도 간다)는 이 폴더를 가져다 쓰지 못해 같은 규칙을
// 따로 둔다. 같은 시험을 두 구현에 돌려 둘이 갈라지지 않게 한다
const IMPLEMENTATIONS = [
  ['artifact', artifactDefinitions.withDefinitions, artifactFences],
  ['저장소 가이드', guideDefinitions.withDefinitions, guideFences],
] as const;

const MEETING = 'define 회의록\nrows\n  box $제목';
const USE_MEETING = 'use 회의록\n$제목 = 주간 회의';
const CARD = 'define 명함\nhide: yes\ncols\n  circle $이름';
const USE_CARD = 'use 명함\n$이름 = 김';
const FRAGMENT = 'define 카드\n  box $제목\n\ncols\n  use 카드\n    $제목 = 로그인';

describe.each(IMPLEMENTATIONS)(
  '%s: 다른 블록의 정의를 쓰는 예제를 문서로',
  (_, withDefinitions, { mdvFences }) => {
    it('정의를 쓰지 않는 블록은 그대로', () => {
      expect(withDefinitions('box 가', ['box 가', MEETING])).toBe('box 가');
    });

    it('블록 안의 조각만 쓰면 그대로 (같은 블록에 정의가 있다)', () => {
      expect(withDefinitions(FRAGMENT, [FRAGMENT, MEETING])).toBe(FRAGMENT);
    });

    it('첫 줄의 조각 이름 뒤에 이름, 스타일, 크기, 속성이 와도 같은 블록의 조각이다 (엔진과 같게)', () => {
      for (const rest of ['#a', '.강조', '@120', '{width: 200}']) {
        const block = `use 칸 ${rest}\n  $이름 = 김\ndefine 칸\n  use 명함`;
        expect(describeBlock(block)).toMatchObject({ role: 'draw', refers: true });
        expect(withDefinitions(block, [CARD, block]), rest).toContain(CARD);
      }
    });

    it('문서의 정의 블록을 쓰면 정의 블록과 사용 블록을 각각 울타리로 감싼 Markdown 문서로', () => {
      const doc = withDefinitions(USE_MEETING, [MEETING, USE_MEETING, CARD, USE_CARD]);
      expect(doc).toBe(`\`\`\`mdv\n${MEETING}\n\`\`\`\n\n\`\`\`mdv\n${USE_MEETING}\n\`\`\`\n`);
    });

    it('숨긴 정의 블록도 찾는다', () => {
      expect(withDefinitions(USE_CARD, [MEETING, USE_MEETING, CARD, USE_CARD])).toContain(CARD);
    });

    it('조각 안에서 쓴 이름도 문서의 정의 블록에서 찾는다 (같은 블록에 그 조각이 없을 때)', () => {
      const inner = 'cols\n  use 명함\n    $이름 = 박';
      expect(withDefinitions(inner, [CARD, inner])).toContain(CARD);
    });

    it('첫 줄 앞의 빈 줄과 주석은 건너뛴다 (엔진과 같게)', () => {
      const define = '// 회의 기록 양식\n\ndefine 회의록\nrows\n  box $제목';
      const use = '// 이번 주\nuse 회의록\n$제목 = 주간 회의';
      expect(describeBlock(define).role).toBe('define');
      expect(describeBlock(use).role).toBe('use');
      expect(withDefinitions(use, [define, use])).toBe(
        `\`\`\`mdv\n${define}\n\`\`\`\n\n\`\`\`mdv\n${use}\n\`\`\`\n`,
      );
    });

    it('정의 블록과 사용 블록의 이름은 줄 끝까지다 (빈칸이 있어도)', () => {
      const define = 'define 개인 카드\nbox $이름';
      const use = 'use 개인 카드\n$이름 = 김';
      expect(withDefinitions(use, [define, use])).toContain(define);
    });

    it('여러 줄 글(""" 구간), md 본문, --- 아래 값 속의 use 줄은 쓰는 이름이 아니다', () => {
      const quoted = 'box #note\n  """\n  use 회의록\n  """';
      const body = 'md\n  use 회의록 처럼 적는다';
      const values = 'box $설명\n---\n$설명 = """\nuse 회의록\n"""';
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
      const use = 'use 글\n$본문 =\n  """\n  ```js\n  x\n  ```\n  """';
      expect(withDefinitions(use, [def, use])).toContain(`\`\`\`\`mdv\n${use}\n\`\`\`\`\n`);
    });

    it('조각을 쓰는 줄 아래가 아니면 줄 끝의 : """ 는 여러 줄 값의 시작이 아니다 (상자 글이다, 엔진과 같게)', () => {
      const define = 'define 카드\nbox 내용';
      const block = 'rows\n  box 문법: """\n  use 카드';
      expect(describeBlock(block).refers).toBe(true);
      expect(withDefinitions(block, [define, block])).toContain(define);
    });

    it('조각에 넘기는 값의 여러 줄 글 속 use 줄은 쓰는 이름이 아니다', () => {
      const block = 'cols\n  use 명함\n    $이름="""\n    use 회의록\n    """';
      const doc = withDefinitions(block, [MEETING, CARD, block]);
      expect(doc).toContain(CARD);
      expect(doc).not.toContain(MEETING);
    });

    it('이전 공개 판의 여러 줄 값 안의 use도 참조에서 뺀다', () => {
      const block = 'cols\n  use 명함\n    이름: """\n    use 회의록\n    """';
      expect(withDefinitions(block, [MEETING, CARD, block])).not.toContain(MEETING);
    });

    it('repeat 줄도 조각을 쓰는 줄이다. 같은 블록의 조각이면 그대로 (엔진과 같게)', () => {
      const define = 'define 알림\nround $내용';
      const block = 'cols\n  repeat 알림\n    | $내용 |\n    | 접수 |';
      expect(describeBlock(block).refers).toBe(true);
      expect(withDefinitions(block, [define, block])).toContain(define);
      const local = 'define 알림\n  round $내용\n\ncols\n  repeat 알림\n    | $내용 |\n    | 접수 |';
      expect(describeBlock(local).refers).toBe(false);
      expect(withDefinitions(local, [define, local])).toBe(local);
    });

    it('블록 하나인데 그대로 두면 문서로 읽힐 원문(md 본문에 적은 mdv 울타리)은 더 긴 울타리로 감싸 블록 하나로 연다', () => {
      const block = 'md\n  ```mdv\n  box 가\n  ```';
      expect(mdvFences(withDefinitions(block, [block])).map((f) => f.source)).toEqual([block]);
    });

    it('새 할당값 안의 콜론은 옛 여러 줄 값의 시작이 아니다', () => {
      const a = 'define A\nbox $x';
      const b = 'define B\nbox 끝';
      const source = 'rows\n  use A\n    $x = 예시: """\n  use B';
      expect(mdvFences(withDefinitions(source, [a, b, source])).map((f) => f.source)).toEqual([a, b, source]);
    });
  },
);

/** 저장소의 원고: README, 두 가이드, 예제 파일. 다음 판에 그대로 들어간다 */
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const MANUSCRIPTS = [
  'README.md',
  'docs/guide/syntax.md',
  'docs/guide/usage.md',
  ...readdirSync(join(ROOT, 'examples'))
    .filter((name) => name.endsWith('.md'))
    .map((name) => `examples/${name}`),
];

describe.each(IMPLEMENTATIONS)(
  '%s: 저장소의 원고로 대조 (엔진이 참조하는 줄을 더했는데 여기를 고치지 않으면 걸린다)',
  (_, withDefinitions, { fenced, isDocument, mdvFences }) => {
    it.each(MANUSCRIPTS)('%s: 블록을 하나씩 열어도 원래 문서에 없던 진단이 나지 않는다', (file) => {
      const text = readFileSync(join(ROOT, file), 'utf8');
      const blocks = mdvFences(text).map((f) => f.source);
      const known = new Set(diagnose(text).map((d) => d.ref));
      for (const block of blocks) {
        const opened = withDefinitions(block, blocks);
        const fresh = diagnose(isDocument(opened) ? opened : fenced(opened))
          .map((d) => d.ref)
          .filter((ref) => !known.has(ref));
        expect({ block, fresh }).toEqual({ block, fresh: [] });
      }
    });
  },
);
