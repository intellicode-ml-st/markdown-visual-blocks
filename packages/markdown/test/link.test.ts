import MarkdownIt from 'markdown-it';
import { describe, expect, it } from 'vitest';
import { findBlocks, linkBlockImages } from '../src';

const F = '```';
const text = [
  '# 제목',
  '',
  `${F}mdv`,
  'define 카드',
  'hide: yes',
  'box $이름',
  F,
  '',
  `${F}mdv`,
  'config',
  F,
  '',
  `${F}mdv`,
  'box 가',
  F,
  '',
  `${F}mdv`,
  '없는종류 나',
  F,
].join('\n');

describe('GitHub용 변환본 만들기', () => {
  const lines = findBlocks(text).map((b) => b.startLine);
  const figures = [
    { line: lines[0]!, status: 'hidden' },
    { line: lines[1]!, status: 'source' },
    { line: lines[2]!, status: 'drawn', svg: '<svg>가</svg>', extra: 1 },
    { line: lines[3]!, status: 'failed' },
  ];

  it('그려진 블록만 이미지 참조로 바꾸고, 숨긴 블록은 빼고, 나머지는 코드 블록으로 둔다', () => {
    const { markdown, images } = linkBlockImages(text, 'docs/내 문서.md', figures);
    expect(images.map((i) => i.base)).toEqual(['docs/내 문서-mdv-3']);
    // 부르는 쪽이 넘긴 그림 그대로다 (PNG 같은 덧붙인 값도 따라온다)
    expect(images[0]!.figure.extra).toBe(1);
    expect(markdown).not.toContain('define 카드');
    expect(markdown).toContain(`${F}mdv\nconfig\n${F}`);
    expect(markdown).toContain(`${F}mdv\n없는종류 나\n${F}`);
    const html = new MarkdownIt().render(markdown);
    expect(html).toContain(`<img src="${encodeURIComponent('내 문서-mdv-3.svg')}" alt="그림 3">`);
  });

  it('문서 이름이 NFD 여도 이미지 파일의 이름과 링크가 똑같이 NFC 다 (#65)', () => {
    const path = `docs/${'풀린이름'.normalize('NFD')}.md`;
    const { markdown, images } = linkBlockImages(text, path, figures);
    expect(images.map((i) => i.base)).toEqual(['docs/풀린이름-mdv-3']);
    expect(markdown).toContain(`![그림 3](${encodeURIComponent('풀린이름-mdv-3.svg')})`);
  });

  it('짝이 없는 블록은 원문 그대로 둔다', () => {
    const { markdown, images } = linkBlockImages(text, 'a.md', []);
    expect(images).toEqual([]);
    expect(markdown).toBe(text);
  });

  it('이미지는 문서 순서다', () => {
    const all = lines.map((line) => ({ line, status: 'drawn', svg: '<svg/>' }));
    expect(linkBlockImages(text, 'a.md', all).images.map((i) => i.base)).toEqual([
      'a-mdv-1',
      'a-mdv-2',
      'a-mdv-3',
      'a-mdv-4',
    ]);
  });
});
