import { describe, expect, it } from 'vitest';
import { absoluteLinks, introSource } from './intro.mts';

const EXAMPLE =
  '````markdown\n```mdv\nbox 가\n```\n````\n\n![위 블록이 그려진 모습](examples/images/a.svg)\n';

describe('소개 쪽 원고 (README 앞부분)', () => {
  it('설치 제목 앞까지만 쓴다', () => {
    const { text } = introSource(
      '# 이름\n\n한 줄 설명\n\n## 지원 대상\n\n표\n\n## 설치\n\n설치 글\n\n## 삭제\n',
    );
    expect(text).toContain('한 줄 설명');
    expect(text).toContain('## 지원 대상');
    expect(text).not.toContain('설치 글');
    expect(text).not.toContain('## 삭제');
  });

  it('설치 제목이 없으면 멈춘다 (어디까지 쓸지 모른다)', () => {
    expect(() => introSource('# 이름\n\n## 설치하기\n')).toThrow(/## 설치/);
  });

  it('Markdown 예시로 감싼 mdv 블록은 풀어서 그 자리에서 그리고, 바로 뒤의 그림 파일 줄은 뺀다', () => {
    const { text, dropped } = introSource(`# 이름\n\n${EXAMPLE}\n다음 글\n\n## 설치\n`);
    expect(text).toContain('```mdv\nbox 가\n```');
    expect(text).not.toContain('````markdown');
    expect(text).not.toContain('examples/images');
    expect(text).toContain('다음 글');
    expect(dropped).toEqual([]);
  });

  it('mdv 가 아닌 Markdown 예시는 그대로 둔다', () => {
    const { text } = introSource('# 이름\n\n````markdown\n# 제목\n````\n\n## 설치\n');
    expect(text).toContain('````markdown\n# 제목\n````');
  });

  it('artifact 에서 열리지 않는 그 밖의 그림(파일, 바깥 주소)은 빼고 알린다', () => {
    const { text, dropped } = introSource(
      '# 이름\n\n![배지](https://img.example/b.svg) 글\n\n![그림](docs/a.png)\n\n## 설치\n',
    );
    expect(text).not.toMatch(/!\[/);
    expect(text).toContain(' 글');
    expect(dropped).toEqual(['https://img.example/b.svg', 'docs/a.png']);
  });
});

describe('소개 쪽 링크', () => {
  const tag = '0.1.0-rc.1';

  it('가이드 원고 링크는 페이지 안의 쪽 이름으로 바꾼다', () => {
    expect(absoluteLinks('<a href="docs/guide/usage.md">사용</a>', tag)).toBe('<a href="#usage">사용</a>');
    expect(absoluteLinks('<a href="docs/guide/syntax.md#표">문법</a>', tag)).toBe(
      '<a href="#syntax">문법</a>',
    );
    expect(absoluteLinks('<a href="./docs/guide/playground.html">놀이터</a>', tag)).toBe(
      '<a href="#playground">놀이터</a>',
    );
  });

  it('그 밖의 상대 링크는 그 판의 GitHub 주소로 바꾼다', () => {
    expect(absoluteLinks('<a href="LICENSE">라이선스</a>', tag)).toBe(
      '<a href="https://github.com/intellicode-ml-st/markdown-visual-blocks/blob/0.1.0-rc.1/LICENSE">라이선스</a>',
    );
  });

  it('바깥 주소와 쪽 안 링크는 그대로 둔다', () => {
    const html = '<a href="https://example.test/x">x</a><a href="#h-1">y</a><a href="mailto:a@b.c">z</a>';
    expect(absoluteLinks(html, tag)).toBe(html);
  });
});
