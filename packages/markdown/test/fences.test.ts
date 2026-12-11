import MarkdownIt from 'markdown-it';
import { describe, expect, it } from 'vitest';
import { findBlocks } from '../src/fences';

/** 미리보기가 찾는 블록: 호스트와 같은 Markdown 처리기의 울타리 토큰 */
function byMarkdownIt(text: string): { id: string; source: string; startLine: number }[] {
  return new MarkdownIt()
    .parse(text, {})
    .filter((t) => t.type === 'fence' && t.info.trim().split(/\s+/)[0] === 'mdv')
    .map((t) => ({ id: `b${t.map![0]}`, source: t.content.replace(/\n$/, ''), startLine: t.map![0] + 2 }));
}
const ours = (text: string) =>
  findBlocks(text).map(({ id, source, startLine }) => ({ id, source, startLine }));

const F = '```';
const CASES: Record<string, string> = {
  '맨 바깥': `글\n\n${F}mdv\nbox 가\n  box 나\n${F}\n\n글`,
  '물결 울타리': `~~~mdv\nbox 가\n~~~`,
  '긴 울타리 안의 짧은 울타리': `${F}${F}mdv\nbox 가\n${F}\nbox 나\n${F}${F}`,
  '세 칸 들여쓴 울타리': `   ${F}mdv\n   box 가\n     box 나\n   ${F}`,
  '네 칸 들여쓴 것은 코드': `글\n\n    ${F}mdv\n    box 가\n    ${F}`,
  '다른 언어의 블록 안': `${F}md\n${F}${F}mdv\nbox 가\n${F}\n\n${F}mdv\nbox 나\n${F}`,
  인용문: `> 글\n>\n> ${F}mdv\n> box 가\n>   box 나\n> ${F}\n\n글`,
  '공백 없는 인용 표시': `>${F}mdv\n>box 가\n>${F}`,
  '겹친 인용문': `> > ${F}mdv\n> > box 가\n> > ${F}`,
  콜아웃: `> [!note] 제목\n> ${F}mdv\n> cols\n>   box 가\n>   box 나\n> ${F}`,
  '인용문이 끝나면 블록도 끝난다': `> ${F}mdv\n> box 가\n\n글`,
  목록: `- 항목\n\n  ${F}mdv\n  box 가\n    box 나\n  ${F}\n\n- 다음`,
  '번호 목록': `1. 항목\n\n   ${F}mdv\n   box 가\n   ${F}\n2. 다음`,
  '넓은 번호 목록': `10. 항목\n\n    ${F}mdv\n    box 가\n    ${F}`,
  '목록 표시와 같은 줄': `- ${F}mdv\n  box 가\n    box 나\n  ${F}`,
  '겹친 목록': `- 바깥\n  - 안\n\n    ${F}mdv\n    box 가\n    ${F}\n\n  ${F}mdv\n  box 나\n  ${F}`,
  '목록 안에서 더 들여쓴 울타리': `- 항목\n\n   ${F}mdv\n   box 가\n     box 나\n   ${F}`,
  '목록이 끝난 뒤': `- 항목\n\n글\n\n${F}mdv\nbox 가\n${F}`,
  '목록 항목이 끝나면 블록도 끝난다': `- 항목\n\n  ${F}mdv\n  box 가\n글`,
  '인용문 안의 목록': `> - 항목\n>\n>   ${F}mdv\n>   box 가\n>   ${F}`,
  '닫지 않은 블록': `${F}mdv\nbox 가\nbox 나`,
  '빈 블록': `${F}mdv\n${F}`,
  '블록 안의 빈 줄': `- 항목\n\n  ${F}mdv\n  box 가\n\n  box 나\n  ${F}`,
  '언어 이름이 다르면 아니다': `${F}mdvx\nbox 가\n${F}\n\n${F} mdv 옵션\nbox 나\n${F}`,
  '여러 블록': `${F}mdv\nbox 가\n${F}\n\n> ${F}mdv\n> box 나\n> ${F}\n\n- ${F}mdv\n  box 다\n  ${F}`,
  '가로줄과 굵은 글자는 목록이 아니다': `* * *\n\n**굵게**\n\n- - -\n\n${F}mdv\nbox 가\n${F}`,
};

describe('원문에서 찾은 블록은 미리보기가 찾는 블록과 같다', () => {
  for (const [name, text] of Object.entries(CASES)) {
    it(name, () => {
      expect(ours(text)).toEqual(byMarkdownIt(text));
    });
  }

  it('검사할 블록이 실제로 있다', () => {
    const counts = Object.values(CASES).map((text) => byMarkdownIt(text).length);
    expect(counts.filter((n) => n > 0).length).toBeGreaterThan(20);
  });

  it('줄바꿈이 CRLF 여도 같다', () => {
    const text = `> ${F}mdv\r\n> box 가\r\n> ${F}\r\n`;
    expect(ours(text)).toEqual([{ id: 'b0', source: 'box 가', startLine: 2 }]);
  });
});

describe('블록의 자리', () => {
  it('울타리의 줄과 앞머리를 알려 준다', () => {
    const [quote] = findBlocks(`> 글\n> ${F}mdv\n> box 가\n> ${F}`);
    expect(quote).toMatchObject({ open: 1, close: 3, lead: '> ', rest: '> ' });
    const [item] = findBlocks(`- ${F}mdv\n  box 가\n  ${F}`);
    expect(item).toMatchObject({ open: 0, close: 2, lead: '- ', rest: '  ' });
    const [nested] = findBlocks(`1. 글\n\n   ${F}mdv\n   box 가\n   ${F}`);
    expect(nested).toMatchObject({ open: 2, close: 4, lead: '   ', rest: '   ' });
    const [open] = findBlocks(`${F}mdv\nbox 가\nbox 나`);
    expect(open).toMatchObject({ open: 0, close: 2 });
  });
});
