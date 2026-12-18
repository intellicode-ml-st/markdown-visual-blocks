import { describe, expect, it } from 'vitest';
import { fenced, isDocument, mdvFenceSpans, mdvFences } from './fences.mts';

const FENCE = '```';
const sources = (markdown: string): string[] => mdvFences(markdown).map((f) => f.source);

describe('mdv 울타리 읽기 (CommonMark 규칙)', () => {
  it('닫는 줄 끝에 빈칸이 있어도 그 줄에서 닫는다 (다음 예제와 합치지 않는다)', () => {
    const md = `## A\n${FENCE}mdv\nbox a\n${FENCE}  \n\n${FENCE}mdv\nbox b\n${FENCE}\n`;
    expect(sources(md)).toEqual(['box a', 'box b']);
  });

  it('여는 울타리보다 긴 울타리로 닫아도 되고, 짧은 줄로는 닫지 않는다', () => {
    expect(sources(`${FENCE}\`mdv\nbox a\n${FENCE}\nbox b\n${FENCE}\`\`\n`)).toEqual([
      `box a\n${FENCE}\nbox b`,
    ]);
  });

  it('물결 울타리도 읽고, 닫는 줄은 같은 글자로만', () => {
    expect(sources(`~~~mdv\nbox a\n${FENCE}\n~~~\n`)).toEqual([`box a\n${FENCE}`]);
  });

  it('닫는 줄이 없으면 문서 끝까지가 그 블록이다 (가이드 그리기와 같게). 읽기는 끝난다', () => {
    // 백틱 뒤에 글이 있는 줄은 닫는 줄이 아니다
    expect(sources(`## A\n${FENCE}mdv\nbox a\n${FENCE}x\n`)).toEqual([`box a\n${FENCE}x`]);
    expect(sources(`${FENCE}mdv\nbox a\n`)).toEqual(['box a']);
  });

  it('다른 언어 울타리 안의 mdv 울타리와 제목은 예제가 아니다', () => {
    const md = `## 바깥\n${FENCE}\`markdown\n## 안쪽\n${FENCE}mdv\nbox 안\n${FENCE}\n${FENCE}\`\n${FENCE}mdv\nbox 밖\n${FENCE}\n`;
    expect(mdvFences(md)).toEqual([{ heading: '바깥', source: 'box 밖' }]);
  });

  it('줄바꿈이 CRLF 여도 LF 와 같게 읽는다', () => {
    const md = `## A\n${FENCE}mdv\nbox a\n${FENCE}\n\n## B\n${FENCE}mdv\nbox b\n${FENCE}\n`;
    expect(mdvFences(md.replace(/\n/g, '\r\n'))).toEqual([
      { heading: 'A', source: 'box a' },
      { heading: 'B', source: 'box b' },
    ]);
  });

  it('인용문과 목록 안의 울타리도 읽는다 (가이드가 그리는 블록과 같게)', () => {
    const md = `> ${FENCE}mdv\n> box 인용\n> ${FENCE}\n\n- 항목\n\n  ${FENCE}mdv\n  box 목록\n  ${FENCE}\n`;
    expect(sources(md)).toEqual(['box 인용', 'box 목록']);
  });

  it('들여쓴 울타리는 내용 줄에서도 그만큼 앞 빈칸을 뗀다', () => {
    expect(sources(`  ${FENCE}mdv\n  define 카드\n  box $제목\n  ${FENCE}\n`)).toEqual([
      'define 카드\nbox $제목',
    ]);
  });

  it('제목은 바로 앞의 ## 또는 ### 제목. 정보 글의 첫 낱말이 mdv 일 때만', () => {
    const md = `## 가\n### 나\n${FENCE}mdv {x}\nbox 1\n${FENCE}\n${FENCE}mdvx\nbox 2\n${FENCE}\n`;
    expect(mdvFences(md)).toEqual([{ heading: '나', source: 'box 1' }]);
  });
});

describe('mdv 울타리의 줄 범위', () => {
  it('여는 줄부터 닫는 줄 다음 줄까지 (0부터). 여는 것보다 긴 줄로 닫아도 그 줄까지', () => {
    const md = `## A\n\n${FENCE}mdv\nbox a\n${FENCE}\`\n\n- 참조\n${FENCE}\`mdv\nbox b\n${FENCE}\`\n`;
    expect(mdvFenceSpans(md)).toEqual([
      { heading: 'A', source: 'box a', start: 2, end: 5 },
      { heading: 'A', source: 'box b', start: 7, end: 10 },
    ]);
  });

  it('닫는 줄이 없으면 문서의 마지막 줄 다음까지 (끝 줄바꿈 뒤의 빈 줄은 세지 않는다)', () => {
    expect(mdvFenceSpans(`x\n${FENCE}mdv\nbox a\nbox b\n`)).toEqual([
      { heading: '', source: 'box a\nbox b', start: 1, end: 4 },
    ]);
  });
});

describe('문서인지 블록 하나의 내용인지', () => {
  it('인용문과 목록 안에 mdv 울타리가 있어도 문서다 (가이드와 같게 읽는다)', () => {
    expect(isDocument('> ~~~mdv\n> box 하나\n> ~~~')).toBe(true);
    expect(isDocument('- ~~~mdv\n  box 하나\n  ~~~')).toBe(true);
  });

  it('mdv 가 아닌 울타리만 있으면 블록 하나의 내용이다', () => {
    expect(isDocument('md\n  `````js\n  hello\n  `````\n  last')).toBe(false);
    expect(isDocument('box 가')).toBe(false);
  });

  it('감싼 울타리는 원문 안의 어떤 백틱 줄보다 길다 (원문이 그대로 블록 하나가 된다)', () => {
    const source = 'md\n  `````js\n  hello\n  `````\n  last';
    expect(fenced(source)).toBe(`\`\`\`\`\`\`mdv\n${source}\n\`\`\`\`\`\`\n`);
    expect(sources(fenced(source))).toEqual([source]);
  });
});
