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
      '$그림 = ./a b.png',
      '$내용 = **굵게**',
      '```',
      '',
    ].join('\n');
    const html = extendMarkdownIt(new MarkdownIt()).render(source);
    expect(html).toContain(
      '<div data-mdv-slot="b7:0" data-mdv-kind="image"><p><img src="./a%20b.png" alt=""></p>',
    );
    expect(html).toContain('<div data-mdv-slot="b7:1" data-mdv-kind="md"><p><strong>굵게</strong></p>');
  });

  it('image 줄의 경로는 Markdown 이 아니다. 이름에 든 &amp; 를 & 로 풀지 않는다 (#74)', () => {
    const html = (name: string) =>
      extendMarkdownIt(new MarkdownIt()).render(`\`\`\`mdv\ncols\n  image ./${name}\n\`\`\`\n`);
    expect(html('a&amp;b.png')).toContain('<img src="./a&amp;amp;b.png" alt="">');
    expect(html('a&#38;b.png')).toContain('<img src="./a&amp;#38;b.png" alt="">');
    expect(html('a&b.png')).toContain('<img src="./a&amp;b.png" alt="">');
  });

  it('웹 주소에 적힌 &amp; 는 & 로 읽는다. HTML 에서 복사한 주소도 같은 그림을 부른다 (#74)', () => {
    const html = (url: string) =>
      extendMarkdownIt(new MarkdownIt()).render(`\`\`\`mdv\ncols\n  image ${url}\n\`\`\`\n`);
    const src = '<img src="https://e.com/a.png?x=1&amp;y=2" alt="">';
    expect(html('https://e.com/a.png?x=1&amp;y=2')).toContain(src);
    expect(html('https://e.com/a.png?x=1&y=2')).toContain(src);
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

describe('칸과 본문의 상태 분리', () => {
  const source = [
    '# same',
    '[본문](#same-1)',
    '',
    '```mdv',
    'cols',
    '  md',
    '    # same',
    '  md',
    '    # same',
    '```',
    '',
    '# same',
    '',
    '```js',
    'x',
    '```',
  ].join('\n');

  function numbered() {
    const md = new MarkdownIt();
    md.renderer.rules.heading_open = (tokens, i, options, env, self) => {
      const n = Number(env?.count ?? 0);
      env!.count = n + 1;
      tokens[i]!.attrSet('id', n ? 'same-' + n : 'same');
      return self.renderToken(tokens, i, options);
    };
    return md;
  }

  it('칸 제목이 본문의 번호, 앵커, 일반 코드 출력을 바꾸지 않는다', () => {
    const plain = numbered().render(source);
    const hooked = extendMarkdownIt(numbered()).render(source);
    expect(hooked.slice(0, hooked.indexOf('<div class="mdv-block"'))).toBe(
      plain.slice(0, plain.indexOf('<pre>')),
    );
    expect(hooked.slice(hooked.lastIndexOf('<h1'))).toBe(plain.slice(plain.lastIndexOf('<h1')));
  });

  it('본문 정의를 우선하며 칸 안의 정의는 그 칸에서만 쓴다', () => {
    const env = { references: { A: { href: '/host', title: '' } } };
    const html = extendMarkdownIt(new MarkdownIt()).render(
      [
        '```mdv',
        'cols',
        '  md',
        '    [a]: /shadow',
        '    [b]: /local',
        '',
        '    [a] and [b]',
        '  md',
        '    [b]',
        '```',
      ].join('\n'),
      env,
    );
    expect(html).toContain('href="/host"');
    expect(html.match(/href="\/local"/g)).toHaveLength(1);
    expect(html).toContain('<p>[b]</p>');
    expect(Object.keys(env.references)).toEqual(['A']);
  });

  it('참조의 항목까지 복사하고 칸마다 새 환경을 쓴다', () => {
    const md = new MarkdownIt();
    const host = { references: { A: { href: '/host', title: '' } } };
    const seen: string[] = [];
    md.renderer.rules.heading_open = (_t, _i, _o, env) => {
      seen.push(env!.references!.A!.href);
      env!.references!.A!.href = '/changed';
      return '<h1>';
    };
    extendMarkdownIt(md).render(
      source.slice(source.indexOf('```mdv'), source.indexOf('\n```\n\n#') + 4),
      host,
    );
    expect(seen).toEqual(['/host', '/host']);
    expect(host.references.A.href).toBe('/host');
  });

  it('환경 생성에 실패하면 원문을 유지한다', () => {
    const options = {
      createFragmentEnv() {
        throw new Error('실패');
      },
    };
    expect(extendMarkdownIt(new MarkdownIt(), options).render(DOC)).toBe(new MarkdownIt().render(DOC));
  });
});

describe('처리기 등록', () => {
  it('후속 확장과 첫 설정을 유지하고 한 번만 감싼다', () => {
    const md = extendMarkdownIt(new MarkdownIt(), { cleanFragment: () => '첫 설정' });
    const first = md.renderer.rules.fence!;
    const later: typeof first = (...args) => first(...args) + '<!-- 뒤 -->';
    md.renderer.rules.fence = later;
    extendMarkdownIt(md, { cleanFragment: () => '둘째 설정' });
    const html = md.render(DOC);
    expect(html.match(/class="mdv-block"/g)).toHaveLength(1);
    expect(md.renderer.rules.fence).toBe(later);
    expect(html).toContain('첫 설정');
    expect(html).not.toContain('둘째 설정');
    expect(extendMarkdownIt(new MarkdownIt()).render(DOC)).toContain('<strong>');
  });

  it('원래 처리기가 없을 때는 나중에 다시 등록할 수 있다', () => {
    const md = new MarkdownIt();
    const original = md.renderer.rules.fence!;
    delete md.renderer.rules.fence;
    extendMarkdownIt(md);
    md.renderer.rules.fence = original;
    expect(extendMarkdownIt(md).render(DOC)).toContain('mdv-block');
  });
});
