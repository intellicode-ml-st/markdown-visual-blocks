// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';

/** 가이드 빌드(build.mjs)가 만드는 쪽: 미리보기 연결부가 쓴 블록 자리들과 빌드가 넣은 열 원문 표 */
function page(blocks: string[], opened: Record<string, string>): void {
  const attr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  document.body.innerHTML =
    blocks
      .map(
        (source, i) =>
          `<div class="mdv-block" data-mdv-id="b${i + 1}" data-mdv-line="1" data-mdv-source="${attr(source)}">` +
          '<div class="mdv-source"><pre><code></code></pre></div><div class="mdv-fragments" hidden></div></div>',
      )
      .join('') + `<script type="application/json" id="mdv-opened">${JSON.stringify(opened)}</script>`;
}

const hrefs = (): string[] =>
  [...document.querySelectorAll<HTMLAnchorElement>('a.try')].map((a) =>
    decodeURIComponent(a.getAttribute('href')?.replace('playground.html#src=', '') ?? ''),
  );

// PR #51 리뷰 1, 6: '직접 고쳐 보기'도 블록 원문만 넘겨, 정의를 쓰는 블록과 md 본문에 울타리를 적은 블록이
// 플레이그라운드에서 제대로 열리지 않았다
describe('가이드 쪽의 직접 고쳐 보기', () => {
  it('빌드가 넣은 열 원문 표에 있는 블록은 그 원문을, 없는 블록은 블록 원문을 연다', async () => {
    // 미리보기 연결부가 쓰는 블록 원문은 줄바꿈으로 끝난다
    page(['define 카드\nbox $제목\n', 'use 카드\n제목: 가\n'], {
      'use 카드\n제목: 가': '정의와 함께 연 문서',
    });
    vi.resetModules();
    await import('./page.ts');
    expect(hrefs()).toEqual(['define 카드\nbox $제목\n', '정의와 함께 연 문서']);
  });
});
