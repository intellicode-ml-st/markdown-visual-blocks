import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { convertedPage } from '../../web/src/index';
import { convertedPath } from '../src/converted';
import { findBlocks } from '../src/fences';
import { fromAttribute, imageMarkdown, imageNames } from '../src/imageNames';
import { readImageInfo } from '../src/imageSize';

describe('Markdown 원문에서 전용 블록 찾기', () => {
  const F = '```';
  it('mdv 블록만 찾고 줄 번호를 미리보기와 같게 매긴다', () => {
    const text = [
      '# 제목',
      '',
      `${F}mdv`,
      'box 가',
      F,
      '',
      `${F}js`,
      'x',
      F,
      '',
      '~~~mdv',
      'box 나',
      '~~~',
    ].join('\n');
    expect(findBlocks(text)).toEqual([
      { id: 'b2', source: 'box 가', startLine: 4, open: 2, close: 4, lead: '', rest: '' },
      { id: 'b10', source: 'box 나', startLine: 12, open: 10, close: 12, lead: '', rest: '' },
    ]);
  });

  it('블록 안의 더 짧은 울타리와 다른 언어 블록 안의 mdv 는 블록이 아니다', () => {
    const inner = ['````mdv', 'md', `  ${F}js`, '  x', `  ${F}`, '````'].join('\n');
    expect(findBlocks(inner).map((b) => b.source)).toEqual([`md\n  ${F}js\n  x\n  ${F}`]);
    expect(findBlocks(['````md', `${F}mdv`, 'box', F, '````'].join('\n'))).toEqual([]);
  });

  it('닫지 않은 블록은 문서 끝까지다', () => {
    expect(findBlocks(`${F}mdv\nbox 가`)).toMatchObject([{ source: 'box 가', close: 1 }]);
  });
});

describe('이미지 경로로 찾아볼 이름 (#74)', () => {
  it.each([
    ['./a.png', ['./a.png']],
    // 이름에 %20 이 그대로 든 파일이 있을 수 있어, 적힌 그대로가 언제나 먼저다
    ['./그림%20하나.png', ['./그림%20하나.png', './그림 하나.png']],
    ['./a.png?v=1', ['./a.png?v=1', './a.png']],
    ['./a.png#x', ['./a.png#x', './a.png']],
    ['./a%20b.png?v=1', ['./a%20b.png?v=1', './a b.png?v=1', './a%20b.png', './a b.png']],
    // 그린 HTML 에서 읽은 경로는 한글만 %로 바뀌어 있다. 한글만 푼 이름이 문서에 적힌 이름이다
    ['./%EC%A0%90%20%ED%95%98.png', ['./%EC%A0%90%20%ED%95%98.png', './점%20하.png', './점 하.png']],
    // 이름 안의 #은 %23 으로 적는다. 풀어서 나온 #은 떼지 않는다
    ['./a%23b.png', ['./a%23b.png', './a#b.png']],
    // 주소로 풀 수 없는 이름
    ['./100%.png?v=1', ['./100%.png?v=1', './100%.png']],
  ])('%s', (source, names) => {
    expect(imageNames(source)).toEqual(names);
  });
});

it('image 줄의 경로를 Markdown 으로 바꿀 때 개체로 읽힐 & 만 바꿔 적는다. 역슬래시는 Obsidian 에서 듣지 않는다 (#74)', () => {
  expect(imageMarkdown('./a&amp;b.png')).toBe('![](<./a&amp;amp;b.png>)');
  expect(imageMarkdown('./a&b.png?x=1&y=2')).toBe('![](<./a&b.png?x=1&y=2>)');
  // 웹 주소는 파일 이름이 아니다. HTML 에서 복사한 &amp; 는 & 로 풀려야 같은 주소가 된다
  expect(imageMarkdown('https://e.com/a.png?x=1&amp;y=2')).toBe('![](<https://e.com/a.png?x=1&amp;y=2>)');
  expect(imageMarkdown('HTTP://e.com/a.png?x=1&amp;y=2')).toBe('![](<HTTP://e.com/a.png?x=1&amp;y=2>)');
});

it('HTML 속성의 글자를 한 번만 되돌린다. 이름에 &lt; 가 그대로 든 파일도 제 이름이 된다', () => {
  expect(fromAttribute('./a&amp;b.png')).toBe('./a&b.png');
  expect(fromAttribute('&amp;lt;&quot;&lt;&gt;')).toBe('&lt;"<>');
});

describe('이미지 파일의 크기 읽기', () => {
  it('PNG', () => {
    const png = readFileSync(fileURLToPath(new URL('./fixtures/fig-a.png', import.meta.url)));
    const info = readImageInfo(png)!;
    expect(info.mime).toBe('image/png');
    expect(info.width).toBeGreaterThan(0);
    expect(info.height).toBeGreaterThan(0);
  });

  it('GIF, JPEG, SVG', () => {
    const gif = Uint8Array.from([...'GIF89a'].map((c) => c.charCodeAt(0)).concat([0x20, 0x01, 0x10, 0x00]));
    expect(readImageInfo(gif)).toEqual({ mime: 'image/gif', width: 288, height: 16 });
    const jpeg = Uint8Array.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x64, 0x00, 0xc8, 0,
      0, 0,
    ]);
    expect(readImageInfo(jpeg)).toEqual({ mime: 'image/jpeg', width: 200, height: 100 });
    const svg = new TextEncoder().encode('<?xml version="1.0"?><svg xmlns="x" viewBox="0 0 320 180"></svg>');
    expect(readImageInfo(svg)).toEqual({ mime: 'image/svg+xml', width: 320, height: 180 });
  });

  it('모르는 형식은 읽지 않는다', () => {
    expect(readImageInfo(new TextEncoder().encode('그림이 아니다'))).toBeUndefined();
    expect(readImageInfo(new Uint8Array(0))).toBeUndefined();
  });
});

describe('문서 변환의 결과 파일', () => {
  it('변환본은 문서 옆의 이름_converted.html 이다', () => {
    expect(convertedPath('/a/b/설계.md')).toBe('/a/b/설계_converted.html');
    expect(convertedPath('/a/b.c/notes.markdown')).toBe('/a/b.c/notes_converted.html');
    expect(convertedPath('/a/README')).toBe('/a/README_converted.html');
  });

  it('파일 하나로 열리는 HTML 이고 스크립트를 넣지 않는다', () => {
    const page = convertedPage('a <b>', '<h1>제목</h1>');
    expect(page.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(page).toContain('<title>a &lt;b&gt;</title>');
    expect(page).toContain('<main>\n<h1>제목</h1>\n</main>');
    expect(page).not.toContain('<script');
  });
});
