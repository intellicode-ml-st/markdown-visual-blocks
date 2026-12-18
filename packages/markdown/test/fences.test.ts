import { render } from '@mdv/engine';
import MarkdownIt from 'markdown-it';
import { describe, expect, it } from 'vitest';
import { completeAt, diagnose, findBlocks } from '../src';

/** 미리보기가 찾는 블록: 호스트와 같은 Markdown 처리기의 울타리 토큰 */
function byMarkdownIt(text: string) {
  return new MarkdownIt()
    .parse(text, {})
    .filter((t) => t.type === 'fence' && t.info.trim().split(/\s+/)[0] === 'mdv')
    .map((t) => ({
      id: `b${t.map![0]}`,
      source: t.content.replace(/\n$/, ''),
      startLine: t.map![0] + 2,
      close: t.map![1] - 1,
    }));
}
const ours = (text: string) =>
  findBlocks(text).map(({ id, source, startLine, close }) => ({ id, source, startLine, close }));

const F = '```';
const CASES: Record<string, string> = {
  '맨 바깥': `글\n\n${F}mdv\nbox 가\n  box 나\n${F}\n\n글`,
  '물결 울타리': `~~~mdv\nbox 가\n~~~`,
  '긴 울타리 안의 짧은 울타리': `${F}${F}mdv\nbox 가\n${F}\nbox 나\n${F}${F}`,
  '세 칸 들여쓴 울타리': `   ${F}mdv\n   box 가\n     box 나\n   ${F}`,
  '네 칸 들여쓴 것은 코드': `글\n\n    ${F}mdv\n    box 가\n    ${F}`,
  '다른 언어의 블록 안': `${F}md\n${F}${F}mdv\nbox 가\n${F}\n\n${F}mdv\nbox 나\n${F}`,
  '글자 사이와 끝의 탭': `${F}mdv\nbox "가\t나"\t\n\t\n${F}`,
  '목록의 들여쓰기 경계에 걸친 탭': `- ${F}mdv\n \tbox 가\n\t\tbox 나\n  ${F}`,
  '목록 표시 뒤와 본문에 쓴 탭': `-\t${F}mdv\n\tbox 가\n\t\tbox 나\n\t${F}`,
  '인용 표시 바로 뒤의 탭': `> ${F}mdv\n>\tbox 가\n> \tbox 나\n> ${F}`,
  '인용 속 목록의 탭': `> - ${F}mdv\n> \tbox 가\n>   \tbox 나\n>   ${F}`,
  '겹친 인용 속 목록의 탭': `> > - ${F}mdv\n> > \tbox 가\n> >   ${F}`,
  '겹친 인용 속 목록 표시 뒤의 공백이 네 칸을 넘으면 들여쓴 코드': `> > - \t${F}mdv\n> > \tbox 가\n> > \t${F}`,
  '겹친 인용 표시 바로 뒤의 탭': `> > > ${F}mdv\n> > >\tbox 가\n> > > ${F}`,
  '겹친 인용의 번호 목록은 탭으로 이어진다': '> > 1. ~~~mdv\n> > \tbox A\n> >    ~~~',
  '겹친 인용에서 네 칸짜리 탭 뒤는 들여쓴 코드다': '> > \t~~~mdv\n> > \tbox A\n> > \n> > 중요한 설명입니다.',
  '겹친 인용에서 네 칸짜리 탭 뒤는 닫는 울타리가 아니다':
    '> > ~~~mdv\n> > box A\n> > \t~~~\n> > box B\n> > ~~~',
  '겹친 인용에서 탭에 걸친 울타리의 본문': '>   >\t~~~mdv\n>   >\tbox A\n>   >\t~~~',
  '앞 인용의 폭은 본문을 떼는 칸 수에 더하지 않는다': '>> \t~~~mdv\n>> \tbox A\n>> \t~~~',
  '본문의 탭은 인용의 들여쓰기보다 넓을 수 있다': '>>   ~~~mdv\n>> \tbox B\n>>   ~~~',
  '탭으로 네 칸을 들여쓰면 인용을 더 열지 않는다': '> > \t> ~~~mdv\n> > \t> box A\n> > \t> ~~~',
  '열린 인용은 탭으로 네 칸을 들여써도 이어진다': '> > > ~~~mdv\n> > \t> box A\n> > \t> ~~~',
  '열린 인용은 공백 네 칸 뒤에도 이어진다': '> > > ~~~mdv\n> >     > box A\n> >     > ~~~',
  '인용 세 겹에서 바로 앞 표시의 폭만 더한다': '> > > \t~~~mdv\n> > > \tbox A\n> > > \t~~~',
  '앞줄의 인용이 이어지면 탭 뒤의 울타리도 연다': '> > > 글\n> > \t> ~~~mdv\n> > \t> box A\n> > \t> ~~~',
  '인용이 끝난 뒤에는 탭 뒤의 인용을 다시 열지 않는다':
    '> > > 글\n\n> > \t> ~~~mdv\n> > \t> box A\n> > \t> ~~~',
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

  it.each([
    ['닫음', '\r\n  ~~~'],
    ['열림', ''],
  ])('목록 위치를 대조할 원문에 들여쓰기만 남기고 울타리는 뺀다 (%s)', (_, end) => {
    const [block] = findBlocks('- ~~~mdv\r\n  rows\r\n  \tbox B' + end);
    expect(block).toMatchObject({ source: 'rows\n\tbox B', rawSource: '  rows\n  \tbox B' });
  });

  it('줄바꿈이 CRLF 여도 같다', () => {
    const text = `> ${F}mdv\r\n> box 가\r\n> ${F}\r\n`;
    expect(ours(text)).toEqual([{ id: 'b0', source: 'box 가', startLine: 2, close: 2 }]);
  });
});

describe('블록의 자리', () => {
  it('겹친 인용의 목록 안에서만 스타일을 제안하고 일반 코드에는 진단도 내지 않는다', () => {
    const body = '> > \tstyle done {fill:#123456}\n> > \tbox .don A';
    const list = `> > 1. ~~~mdv\n${body}\n> >    ~~~`;
    const code = `> > \t~~~mdv\n${body}\n> > \n> > 중요한 설명입니다.`;
    const start = '> > \tbox '.length;
    expect(completeAt(list, 2, start + 3)).toMatchObject({
      start,
      end: start + 4,
      query: '.do',
      items: [{ insert: '.done' }],
    });
    expect(completeAt(code, 2, start + 3)).toBeUndefined();
    expect(diagnose(list)).toEqual([]);
    expect(diagnose(code)).toEqual([]);
  });

  it.each([
    ['', 1],
    ['>', 1],
    ['> >', 2],
  ] as const)('빈 줄의 인용 표시가 달라지면 앞 목록을 이어 가지 않는다 (%s)', (gap, count) => {
    const first = '> > 1. ~~~mdv\n> > \tbox A\n> >    ~~~';
    const second = '> > \t~~~mdv\n> > \tbox B\n> > \t~~~';
    const text = [first, gap, second].join('\n');
    expect(byMarkdownIt(text)).toHaveLength(count);
    expect(ours(text)).toEqual(byMarkdownIt(text));
  });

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

describe.each([
  ['일반', '', ''],
  ['인용', '> ', '> '],
  ['목록', '- ', '  '],
  ['인용 안의 목록', '> - ', '>   '],
] as const)('%s 울타리 안의 탭', (_, first, rest) => {
  it.each([
    ['rows\n  text A\n\tbox .don B', true],
    ['rows\n\ttext A\n    box .don B', false],
    ['rows\n\timage p\n    box .don B', false],
    ['rows\n\ttext A\n    use 카드 .don', false],
    ['text A\n\tbox .don B', false],
    ['rows\n\ttext A\n  box .don\tB', true],
  ] as const)('미리보기와 스타일 제안, 진단 위치가 같다 (%s)', (body, applied) => {
    const lines = ['style done {fill:#123456}', ...body.split('\n'), 'define 카드', '  box B', F];
    const doc = [first + F + 'mdv', ...lines.map((line) => rest + line)].join('\r\n');
    const preview = (text: string) => render({ mode: 'embedded', blocks: byMarkdownIt(text) }).blocks[0]!;
    const line = lines.findIndex((s) => s.includes('.don'));
    const start = rest.length + lines[line]!.indexOf('.don');
    const hint = completeAt(doc, line + 1, start + 3);
    expect(preview(doc.replace('.don', '.done')).svg?.includes('#123456')).toBe(applied);
    if (applied) {
      expect(hint).toMatchObject({ start, end: start + 4, query: '.do', items: [{ insert: '.done' }] });
    } else expect(hint).toBeUndefined();
    const warnings = preview(doc).warnings.map(({ line, ref }) => [line, ref]);
    expect(warnings.some(([, ref]) => ref === 'MDV1002')).toBe(true);
    expect(diagnose(doc).map(({ line, ref }) => [line, ref])).toEqual(warnings);
  });
});

it('목록의 들여쓰기에 걸친 탭 앞은 완성하지 않고 그 뒤는 원문 위치로 바꾼다', () => {
  const doc = '- ~~~mdv\n\tbox {fill:\tred}\n  ~~~';
  expect(completeAt(doc, 1, 0)).toBeUndefined();
  expect(completeAt(doc, 1, 8)).toMatchObject({
    start: 6,
    end: 10,
    query: 'fi',
    items: [{ insert: 'fill' }],
  });
});
