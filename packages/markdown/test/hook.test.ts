import MarkdownIt from 'markdown-it';
import { describe, expect, it } from 'vitest';
import { extendMarkdownIt } from '../src/hook';

const DOC = [
  '# 제목',
  '',
  '```js',
  'const a = 1;',
  '```',
  '',
  '```mdv',
  'cols',
  '  box #a 요청',
  '  md',
  '    **굵은 글자**',
  '```',
  '',
  '끝',
].join('\n');

describe('미리보기 연결부 (ADR-014)', () => {
  it('전용 언어가 아닌 코드 블록과 그 밖의 내용은 그대로다', () => {
    const plain = new MarkdownIt().render(DOC.replace('```mdv', '```text'));
    const hooked = extendMarkdownIt(new MarkdownIt()).render(DOC.replace('```mdv', '```text'));
    expect(hooked).toBe(plain);
  });

  it('전용 블록은 원래 코드 블록 출력을 그대로 품는다', () => {
    const plain = new MarkdownIt().render('```mdv\ncols\n  box #a 요청\n```\n');
    const hooked = extendMarkdownIt(new MarkdownIt()).render('```mdv\ncols\n  box #a 요청\n```\n');
    expect(hooked).toContain(`<div class="mdv-source">${plain}</div>`);
  });

  it('블록 자리에 순번, 문서 기준 시작 줄, 원문, 호스트가 그린 조각을 담는다', () => {
    const html = extendMarkdownIt(new MarkdownIt()).render(DOC);
    expect(html).toContain('data-mdv-id="b6"');
    expect(html).toContain('data-mdv-line="8"'); // "cols" 가 문서의 8번째 줄
    expect(html).toContain('data-mdv-source="cols&#10;  box #a 요청&#10;  md&#10;    **굵은 글자**&#10;"');
    expect(html).toContain(
      '<div data-mdv-slot="b6:0" data-mdv-kind="md"><p><strong>굵은 글자</strong></p>\n</div>',
    );
    expect(html).toContain('<pre><code class="language-js">');
  });

  it('사용 블록의 조각은 정의와 값을 합쳐 만든다. 이미지도 호스트의 처리에 맡긴다', () => {
    const source = [
      '```mdv',
      'define 양식',
      'cols',
      '  image $그림',
      '  md $내용',
      '```',
      '',
      '```mdv',
      'use 양식',
      '그림: ./a b.png',
      '내용: **굵게**',
      '```',
      '',
    ].join('\n');
    const html = extendMarkdownIt(new MarkdownIt()).render(source);
    expect(html).toContain(
      '<div data-mdv-slot="b7:0" data-mdv-kind="image"><p><img src="./a%20b.png" alt=""></p>',
    );
    expect(html).toContain('<div data-mdv-slot="b7:1" data-mdv-kind="md"><p><strong>굵게</strong></p>');
  });

  it('원문에 든 따옴표와 꺾쇠가 속성을 깨지 않는다', () => {
    const html = extendMarkdownIt(new MarkdownIt()).render('```mdv\nbox "a" <b>\n```\n');
    expect(html).toContain('data-mdv-source="box &quot;a&quot; &lt;b&gt;&#10;"');
  });

  it('조각을 손보는 일은 어댑터가 넘긴 함수로 한다. 넘기지 않으면 그대로 둔다', () => {
    const source = '```mdv\nmd\n  **굵게**\n```\n';
    expect(extendMarkdownIt(new MarkdownIt()).render(source)).toContain('<p><strong>굵게</strong></p>');
    const cleaned = extendMarkdownIt(new MarkdownIt(), {
      cleanFragment: (html) => html.replace(/<\/?strong>/g, ''),
    }).render(source);
    expect(cleaned).toContain('<p>굵게</p>');
    // 원문 코드 블록은 손대지 않는다
    expect(cleaned).toContain('**굵게**');
  });
});
