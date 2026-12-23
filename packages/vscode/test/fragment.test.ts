import { describe, expect, it } from 'vitest';
import MarkdownIt from 'markdown-it';
import { extendMarkdownIt } from '@mdv/markdown';
import { cleanFragment, createFragmentEnv } from '../src/fragment';

describe('VS Code 미리보기의 표식 지우기', () => {
  it('조각에서 호스트의 문서 단위 표식을 걷어 낸다 (실제 VS Code 출력에서 확인한 모양)', () => {
    const fromHost =
      '<span id="markdown-mermaid" aria-hidden="true" data-config="{}"></span>\n\t<p data-line="0" class="code-line" dir="auto"><strong>굵게</strong></p>' +
      '<pre><code data-line="2" class="code-line language-js" dir="auto">x</code></pre>';
    expect(cleanFragment(fromHost)).toBe(
      '<p dir="auto"><strong>굵게</strong></p><pre><code class="language-js" dir="auto">x</code></pre>',
    );
  });
});

it('조각의 이미지 경로와 추적은 유지하고 본문 제목 생성기는 넘기지 않는다', () => {
  const host = {
    currentDocument: { path: '/a/doc.md' },
    resourceProvider: { base: 'preview' },
    containingImages: new Set<string>(),
    slugifier: {},
    unrelated: {},
  };
  const md = new MarkdownIt();
  md.renderer.rules.image = (tokens, i, _o, context) => {
    const env = context as typeof host;
    env.containingImages.add(String(tokens[i]!.attrGet('src')));
    return [env.resourceProvider.base, env.currentDocument.path, env.slugifier, env.unrelated].join('|');
  };
  expect(extendMarkdownIt(md, { createFragmentEnv }).render('```mdv\nimage ./a.png\n```', host)).toContain(
    'preview|/a/doc.md||',
  );
  expect([...host.containingImages]).toEqual(['./a.png']);
});
