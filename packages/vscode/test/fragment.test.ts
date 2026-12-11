import { describe, expect, it } from 'vitest';
import { cleanFragment } from '../src/fragment';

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
