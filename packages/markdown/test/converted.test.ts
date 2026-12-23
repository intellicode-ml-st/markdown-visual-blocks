import MarkdownIt from 'markdown-it';
import { describe, expect, it } from 'vitest';
import {
  blockImageName,
  convertedPath,
  findBlocks,
  imageLink,
  linkTarget,
  replaceBlocks,
  type BlockReplacement,
} from '../src';

const F = '```';

describe('변환본의 이름', () => {
  it('변환본은 문서 옆의 이름_converted.html 또는 .md 다', () => {
    expect(convertedPath('a/보고서.md')).toBe('a/보고서_converted.html');
    expect(convertedPath('a/보고서.md', 'md')).toBe('a/보고서_converted.md');
  });

  it('블록 이미지는 문서이름-mdv-N 이다', () => {
    expect(blockImageName('a/보고서.md', 3)).toBe('a/보고서-mdv-3');
    expect(blockImageName('a.b/문서', 1)).toBe('a.b/문서-mdv-1');
  });

  it('파일 이름은 NFC 로 맞추고, 폴더 이름은 그대로 둔다 (#65)', () => {
    const [folder, name] = ['폴더'.normalize('NFD'), '보고서'.normalize('NFD')];
    expect(blockImageName(`${folder}/${name}.md`, 3)).toBe(`${folder}/보고서-mdv-3`);
    expect(blockImageName(`C:\\${folder}\\${name}.md`, 3)).toBe(`C:\\${folder}\\보고서-mdv-3`);
    expect(blockImageName(`${name}.md`, 1)).toBe('보고서-mdv-1');
  });
});

describe('이미지 참조', () => {
  it('#, ?, :, 빈칸, 괄호가 있어도 주소가 잘리지 않는다', () => {
    const target = linkTarget('보고서#1 ?(a):b-mdv-1.svg');
    expect(target).not.toMatch(/[#?:() ]/);
    expect(decodeURIComponent(target)).toBe('보고서#1 ?(a):b-mdv-1.svg');
    expect(linkTarget('그림/a#b.svg')).toBe(`${encodeURIComponent('그림')}/a%23b.svg`);
    const html = new MarkdownIt().render(imageLink('그림 1', '보고서#1 (2).svg'));
    expect(html).toContain(`<img src="${linkTarget('보고서#1 (2).svg')}" alt="그림 1">`);
  });

  it('대체 글의 대괄호는 뺀다. 링크가 끊기지 않는다', () => {
    expect(imageLink('[그림] 1', 'a.svg')).toBe('![그림 1](a.svg)');
  });
});

describe('블록 자리 바꾸기', () => {
  const text = [
    '# 제목',
    '',
    `${F}mdv`,
    'box 가',
    F,
    '',
    `> ${F}mdv`,
    '> box 나',
    `> ${F}`,
    '',
    `- ${F}mdv`,
    '  box 다',
    `  ${F}`,
    '- 끝',
    '',
    `${F}mdv`,
    'config',
    F,
  ].join('\n');
  const blocks = findBlocks(text);
  const choose =
    (...kinds: BlockReplacement[]) =>
    (_b: unknown, i: number): BlockReplacement =>
      kinds[i]!;

  it('줄로 바꾸면 앞뒤에 빈 줄을 두고 인용문과 목록의 앞머리를 지킨다', () => {
    const out = replaceBlocks(
      text,
      blocks,
      choose(
        { kind: 'line', text: '![1](a-1.svg)' },
        { kind: 'line', text: '![2](a-2.svg)' },
        { kind: 'line', text: '![3](a-3.svg)' },
        { kind: 'keep' },
      ),
    );
    const html = new MarkdownIt().render(out);
    expect(html).toMatch(/<blockquote>\s*<p><img src="a-2\.svg"/);
    expect(html).toMatch(/<ul>\s*<li>\s*<p><img src="a-3\.svg"[\s\S]*<li>\s*<p>끝/);
    expect(html.match(/<ul>/g)).toHaveLength(1);
    // 그대로 둔 블록은 원문 코드 블록이다
    expect(out).toContain(`${F}mdv\nconfig\n${F}`);
    expect(out).not.toContain('box ');
  });

  it('뺀 블록은 자리째 없어지고 나머지 줄은 그대로다', () => {
    const out = replaceBlocks(
      text,
      blocks,
      choose({ kind: 'remove' }, { kind: 'keep' }, { kind: 'keep' }, { kind: 'remove' }),
    );
    expect(out).not.toContain('box 가');
    expect(out).not.toContain('config');
    expect(out).toContain('> box 나');
    expect(out.startsWith('# 제목\n\n\n')).toBe(true);
  });

  it('모두 그대로 두면 원문과 같다', () => {
    expect(replaceBlocks(text, blocks, () => ({ kind: 'keep' }))).toBe(text);
  });
});
