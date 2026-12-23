import MarkdownIt from 'markdown-it';
import { describe, expect, it } from 'vitest';
import { convertMarkdown, imagePaths, pickBlocks, renderImages } from '../src/convert';

const F = '```';
const doc = (...blocks: string[]): string =>
  ['# 제목', '', ...blocks.flatMap((b) => [`${F}mdv`, b, F, '', '사이 글', '']), `${F}js`, 'x', F].join('\n');

describe('명령줄의 문서 변환', () => {
  it('md 형식: 블록 자리에 그림이 한 줄로 들어가고 나머지는 그대로다', () => {
    const out = convertMarkdown(doc('cols\n  box 가\n  box 나'), 'md');
    expect(out.figures).toBe(1);
    expect(out.markdown).not.toContain(`${F}mdv`);
    expect(out.markdown).toContain(`${F}js\nx\n${F}`);
    const line = out.markdown.split('\n').find((l) => l.startsWith('<div class="mdv-figure"><svg'))!;
    expect(line.endsWith('</svg></div>')).toBe(true);
    // 그림 줄의 앞뒤는 빈 줄이다. Markdown 이 HTML 덩어리로 읽는다
    const lines = out.markdown.split('\n');
    const at = lines.indexOf(line);
    expect([lines[at - 1], lines[at + 1]]).toEqual(['', '']);
    expect(out.finish(out.markdown)).toBe(out.markdown);
  });

  it('md 형식에 이미지 이름을 주면: 블록 자리에 이미지 참조가 들어가고 그림은 따로 돌려준다', () => {
    const text = doc(
      'config\nfill: lightyellow',
      'box 가',
      'define 카드\nhide: yes\nbox $이름',
      'box 나\n없는종류 다',
    );
    const out = convertMarkdown(text, 'md', {}, (n) => `내 문서 (1)-mdv-${n}.svg`);
    // 번호는 문서에서 몇 번째 전용 블록인지다. 그려지지 않는 블록(설정, 숨김)도 센다. --image 의 파일 이름과 같다
    expect(out.images.map((i) => i.number)).toEqual([2, 4]);
    expect(out.images.every((i) => i.svg.startsWith('<svg'))).toBe(true);
    expect(out.figures).toBe(2);
    // 문서에는 SVG 도 HTML 도 없다. 빈칸과 괄호는 링크가 끊기지 않게 바뀐다
    expect(out.markdown).not.toContain('<svg');
    expect(out.markdown).not.toContain('<div');
    const lines = out.markdown.split('\n');
    const at = lines.indexOf('![그림 2](%EB%82%B4%20%EB%AC%B8%EC%84%9C%20%281%29-mdv-2.svg)');
    expect(at).toBeGreaterThan(0);
    expect([lines[at - 1], lines[at + 1]]).toEqual(['', '']);
    const html = new MarkdownIt().render(out.markdown);
    expect(html.match(/<img src="[^"]*-mdv-\d\.svg" alt="그림 \d">/g)).toHaveLength(2);
    // 설정 블록은 원문으로 남고, 숨긴 블록은 빠지고, 경고는 그대로 나온다
    expect(out.markdown).toContain(`${F}mdv\nconfig\nfill: lightyellow\n${F}`);
    expect(out.markdown).not.toContain('define 카드');
    expect(out.warnings.length).toBeGreaterThan(0);
    // 이름을 주지 않으면 전과 같다
    expect(convertMarkdown(text, 'md').images).toEqual([]);
    // html 형식에서는 이름을 줘도 그림을 문서에 넣는다
    const page = convertMarkdown(text, 'html', {}, (n) => `a-${n}.svg`);
    expect(page.images).toEqual([]);
    expect(page.markdown).toContain('<!--mdv-figure-1-->');
  });

  it('html 형식: 자리 표시를 두었다가 본문을 바꾼 뒤 그림으로 바꾼다', () => {
    const out = convertMarkdown(doc('box 가', 'box 나'), 'html');
    expect(out.markdown).toContain('<!--mdv-figure-0-->');
    expect(out.markdown).toContain('<!--mdv-figure-1-->');
    const body = out.finish('<p>a</p><!--mdv-figure-1--><!--mdv-figure-9-->');
    expect(body).toMatch(/^<p>a<\/p><div class="mdv-figure"><svg .*<\/svg><\/div><!--mdv-figure-9-->$/);
  });

  it('숨긴 블록은 빠지고, 그리지 못한 블록은 코드 블록으로 남으며 경고가 나온다', () => {
    const out = convertMarkdown(
      doc('define 카드\nhide: yes\nbox $이름', 'use 카드\n$이름 = 김', 'config\nfill: lightyellow'),
      'md',
    );
    expect(out.markdown).not.toContain('define 카드');
    expect(out.markdown).toContain('김');
    // 설정 블록은 그림이 아니다. 원문 그대로 남는다
    expect(out.markdown).toContain(`${F}mdv\nconfig\nfill: lightyellow\n${F}`);
    expect(out.figures).toBe(1);
    const bad = convertMarkdown(doc('box 가\n없는종류 나'), 'md');
    expect(bad.warnings.length).toBeGreaterThan(0);
  });

  it('같은 입력에는 글자 단위로 같은 결과를 낸다', () => {
    const text = doc('table\n  | 가 | 나 |\n  | 1 | 2 |');
    expect(convertMarkdown(text, 'html').finish('<!--mdv-figure-0-->')).toBe(
      convertMarkdown(text, 'html').finish('<!--mdv-figure-0-->'),
    );
  });

  it('블록이 쓰는 로컬 이미지의 경로만 고른다', () => {
    expect(imagePaths(doc('cols\n  image ./a.png\n  image https://x.test/b.png\n  image ./a.png'))).toEqual([
      './a.png',
    ]);
  });

  it('이미지: 블록마다 그림 한 장이고, 문서의 정의와 설정이 적용된다', () => {
    const all = renderImages(
      doc('define 카드\nhide: yes\nbox $이름', 'use 카드\n$이름 = 김', 'config\nfill: lightyellow', 'box 가'),
    );
    expect(all.map((b) => [b.number, b.from, Boolean(b.svg)])).toEqual([
      [1, 3, false],
      [2, 11, true],
      [3, 18, false],
      [4, 25, true],
    ]);
    expect(all[1]!.svg).toContain('김');
    // 설정의 채움색이 다른 블록에 걸린다
    expect(all[3]!.svg).toContain('#fff6c9');
  });

  it('이미지: 번호나 줄로 블록을 고른다. 고르지 않으면 전부다', () => {
    const all = renderImages(doc('box 가', 'box 나', 'box 다'));
    expect(pickBlocks(all, [], undefined).map((b) => b.number)).toEqual([1, 2, 3]);
    expect(pickBlocks(all, [3, 1], undefined).map((b) => b.number)).toEqual([1, 3]);
    expect(pickBlocks(all, [], all[1]!.from + 1).map((b) => b.number)).toEqual([2]);
    expect(pickBlocks(all, [], 1)).toEqual([]);
  });

  it('이미지: 단독 파일은 글 전체가 블록 하나다', () => {
    const all = renderImages('cols\n  box 가\n  box 나', {}, true);
    expect(all).toHaveLength(1);
    expect(all[0]!.svg).toContain('<svg');
    expect([all[0]!.from, all[0]!.to]).toEqual([1, 3]);
  });
});

describe('인용문과 목록 안의 블록', () => {
  const F = '```';
  const figuresIn = (html: string): number => (html.match(/class="mdv-figure"/g) ?? []).length;

  it('인용문 안의 블록은 인용문 안에 그림으로 남는다', () => {
    const text = `> 글\n>\n> ${F}mdv\n> box 가\n> ${F}\n>\n> 끝`;
    const { markdown, figures } = convertMarkdown(text, 'md');
    expect(figures).toBe(1);
    expect(markdown.split('\n').every((line) => line.startsWith('>'))).toBe(true);
    const html = new MarkdownIt({ html: true }).render(markdown);
    expect(html).toMatch(/<blockquote>[\s\S]*mdv-figure[\s\S]*끝[\s\S]*<\/blockquote>/);
    expect(html).not.toContain('<pre>');
  });

  it.each(['md', 'html'] as const)('겹친 인용의 들여쓴 코드와 다음 문단을 보존한다 (%s)', (format) => {
    const text = '> > \t~~~mdv\n> > \tbox A\n> > \n> > 중요한 설명입니다.';
    const out = convertMarkdown(text, format, {}, () => 'figure.svg');
    expect(out.figures).toBe(0);
    expect(out.warnings).toEqual([]);
    expect(out.markdown).toBe(text);
    const html = out.finish(new MarkdownIt({ html: true }).render(out.markdown));
    expect(html).toContain('<p>중요한 설명입니다.</p>');
  });

  it('겹친 인용의 번호 목록과 탭 뒤의 가짜 닫는 울타리를 구분한다', () => {
    const list = '> > 1. ~~~mdv\n> > \tbox A\n> >    ~~~';
    const second = '> > ~~~mdv\n> > box A\n> > \t~~~\n> > box B\n> > ~~~';
    const out = convertMarkdown(list + '\n\n' + second, 'md', {}, (n) => `figure-${n}.svg`);
    expect(out.figures).toBe(2);
    expect(out.images[0]!.svg).toContain('>A<');
    expect(out.images[1]!.svg).toContain('>B<');
    expect(out.markdown).not.toMatch(/~~~|box B/);
    const html = new MarkdownIt().render(out.markdown);
    expect(html).toMatch(/<li>\s*<img src="figure-1\.svg"/);
    expect(html).toContain('<img src="figure-2.svg"');
  });

  it('목록 안의 블록은 그 항목 안에 남고 목록이 끊기지 않는다', () => {
    const text = `1. 하나\n\n   ${F}mdv\n   box 가\n   ${F}\n\n2. 둘\n\n- ${F}mdv\n  box 나\n  ${F}\n- 끝`;
    const { markdown, figures } = convertMarkdown(text, 'md');
    expect(figures).toBe(2);
    const html = new MarkdownIt({ html: true }).render(markdown);
    expect(html.match(/<ol>/g)).toHaveLength(1);
    expect(html).toMatch(/<li>\s*<p>하나<\/p>\s*<div class="mdv-figure">/);
    expect(html).toMatch(/<ul>\s*<li>\s*<div class="mdv-figure">/);
    expect(figuresIn(html)).toBe(2);
    expect(html).not.toContain('<pre>');
  });

  it('이미지 참조도 인용문과 목록 안에 남는다', () => {
    const text = `> ${F}mdv\n> box 가\n> ${F}\n\n1. 하나\n\n   ${F}mdv\n   box 나\n   ${F}\n\n2. 둘`;
    const { markdown } = convertMarkdown(text, 'md', {}, (n) => `a-mdv-${n}.svg`);
    const html = new MarkdownIt().render(markdown);
    expect(html).toMatch(/<blockquote>\s*<p><img src="a-mdv-1\.svg"/);
    expect(html).toMatch(/<li>\s*<p>하나<\/p>\s*<p><img src="a-mdv-2\.svg"/);
    expect(html.match(/<ol>/g)).toHaveLength(1);
  });

  it('HTML 형식에서도 자리 표시가 같은 자리에 놓인다', () => {
    const text = `> ${F}mdv\n> box 가\n> ${F}`;
    const { markdown, finish } = convertMarkdown(text, 'html');
    const html = finish(new MarkdownIt({ html: true }).render(markdown));
    expect(html).toMatch(/<blockquote>\s*<div class="mdv-figure"><svg/);
  });

  it('블록 번호와 줄로 고를 때도 찾는다', () => {
    const text = `> ${F}mdv\n> box 가\n> ${F}\n\n- 항목\n\n  ${F}mdv\n  box 나\n  ${F}`;
    const all = renderImages(text, {});
    expect(all.map((b) => [b.number, b.from, b.to])).toEqual([
      [1, 1, 3],
      [2, 7, 9],
    ]);
    expect(all.every((b) => b.svg !== undefined)).toBe(true);
  });
});
