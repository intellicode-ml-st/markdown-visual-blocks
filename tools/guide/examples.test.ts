import { describe, expect, it } from 'vitest';
import { GUIDE_EXAMPLE_FILES, examplesOf, openedSources } from './examples.mts';

const FENCE = '```';

describe('플레이그라운드 예제 모으기 (가이드를 그리는 markdown-it 과 같은 규칙)', () => {
  it('제목을 이름으로 쓰고, 같은 제목 아래 둘째부터는 번호를 붙인다', () => {
    const md = `## 상자\n${FENCE}mdv\nbox 1\n${FENCE}\n${FENCE}mdv\nbox 2\n${FENCE}\n### 선\n${FENCE}mdv\nbox 3\n${FENCE}\n`;
    expect(examplesOf(md)).toEqual([
      { label: '상자', source: 'box 1' },
      { label: '상자 (2)', source: 'box 2' },
      { label: '선', source: 'box 3' },
    ]);
  });

  it('닫는 울타리가 없어도 끝나고, 문서 끝까지가 그 예제다', () => {
    expect(examplesOf(`## 가\n${FENCE}mdv\nbox a\nbox b\n`)).toEqual([
      { label: '가', source: 'box a\nbox b' },
    ]);
  });

  it('닫는 줄 뒤에 빈칸이 있어도 그 줄에서 닫는다', () => {
    const md = `## 가\n${FENCE}mdv\nbox a\n${FENCE}  \n\n## 나\n${FENCE}mdv\nbox b\n${FENCE}\n`;
    expect(examplesOf(md)).toEqual([
      { label: '가', source: 'box a' },
      { label: '나', source: 'box b' },
    ]);
  });

  // PR #51 리뷰 1: 벗긴 원문을 그대로 열면 플레이그라운드가 안쪽 울타리를 보고 문서로 읽어 바깥 블록을 잃었다
  it('백틱 네 개로 연 mdv 블록(md 본문에 울타리를 적은 예)도 모으고, 안쪽보다 긴 울타리로 감싸 블록 하나로 연다', () => {
    const body = `md\n  ${FENCE}mdv\n  box 가\n  ${FENCE}\n  끝`;
    expect(examplesOf(`## 글\n${FENCE}\`mdv\n${body}\n${FENCE}\`\n`)).toEqual([
      { label: '글', source: `${FENCE}\`mdv\n${body}\n${FENCE}\`\n` },
    ]);
  });

  it('원문에 백틱이 더 긴 줄이 있으면 그보다 긴 울타리로 감싼다', () => {
    const body = `md\n  ${FENCE}\`\`mdv\n  box 가\n  ${FENCE}\`\``;
    expect(examplesOf(`## 글\n${FENCE}\`\`\`mdv\n${body}\n${FENCE}\`\`\`\n`)).toEqual([
      { label: '글', source: `${FENCE}\`\`\`mdv\n${body}\n${FENCE}\`\`\`\n` },
    ]);
  });

  it('다른 언어로 감싼 코드 예시 안의 mdv 울타리는 모으지 않는다', () => {
    const md = `## 예시\n${FENCE}\`markdown\n${FENCE}mdv\nbox 안\n${FENCE}\n${FENCE}\`\n${FENCE}mdv\nbox 밖\n${FENCE}\n`;
    expect(examplesOf(md)).toEqual([{ label: '예시', source: 'box 밖' }]);
  });
});

// PR #51 리뷰 6: 다른 블록의 정의를 쓰는 예제는 그 블록만 열면 정의를 찾지 못해(MDV4006) 그려지지 않았다
describe('다른 블록의 정의를 쓰는 블록 열기', () => {
  const DEFINE = 'define 카드\nbox $제목';
  const USE = 'use 카드\n제목: 가';
  const md = `## 정의\n${FENCE}mdv\n${DEFINE}\n${FENCE}\n## 쓰기\n${FENCE}mdv\n${USE}\n${FENCE}\n`;
  const opened = `${FENCE}mdv\n${DEFINE}\n${FENCE}\n\n${FENCE}mdv\n${USE}\n${FENCE}\n`;

  it('예제는 그 정의 블록과 함께 Markdown 문서로 연다', () => {
    expect(examplesOf(md)).toEqual([
      { label: '정의', source: DEFINE },
      { label: '쓰기', source: opened },
    ]);
  });

  it('가이드 쪽의 열 원문 표에는 바꿔 여는 블록만, 블록 원문을 열쇠로 넣는다', () => {
    const body = `md\n  ${FENCE}mdv\n  box 가\n  ${FENCE}`;
    const withBody = `${md}## 글\n${FENCE}\`mdv\n${body}\n${FENCE}\`\n`;
    expect(openedSources(withBody)).toEqual({
      [USE]: opened,
      [body]: `${FENCE}\`mdv\n${body}\n${FENCE}\`\n`,
    });
  });
});

describe('예제 원고 목록', () => {
  it('문법 가이드, 반복 작성 예제 차례다', () => {
    expect(GUIDE_EXAMPLE_FILES).toEqual([
      ['docs', 'guide', 'syntax.md'],
      ['examples', '11-authoring.md'],
    ]);
  });
});
