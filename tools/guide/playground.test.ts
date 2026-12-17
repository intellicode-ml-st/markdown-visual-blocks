// @vitest-environment happy-dom
// @vitest-environment-options {"url": "https://example.test/playground.html"}
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** 가이드 빌드(build.mjs)가 만드는 플레이그라운드 쪽의 자리들 */
const EXAMPLES = [
  { label: '첫 예제', source: 'box 첫' },
  { label: '둘째 예제', source: 'box 둘째' },
];
function page(): void {
  document.body.innerHTML =
    '<select id="pg-examples-list"><option value="">예제 불러오기…</option></select>' +
    '<button id="pg-link" type="button"></button><button id="pg-convert" type="button"></button>' +
    '<span id="pg-status"></span><textarea id="pg-input"></textarea><div id="pg-out"></div>' +
    `<script type="application/json" id="pg-examples">${JSON.stringify(EXAMPLES)}</script>`;
}
/** 플레이그라운드 스크립트를 처음부터 다시 연다 (페이지를 다시 연 것과 같다) */
async function open(): Promise<HTMLTextAreaElement> {
  vi.resetModules();
  page();
  await import('./playground.ts');
  return document.getElementById('pg-input') as HTMLTextAreaElement;
}
const STORE = 'mdv-playground';

describe('플레이그라운드의 저장', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });
  afterEach(() => vi.useRealTimers());

  it('고친 뒤 0.15초 지나면 저장하고, 다시 열면 고친 글이 나온다', async () => {
    const input = await open();
    input.value = 'box 고친 글';
    input.dispatchEvent(new Event('input'));
    vi.advanceTimersByTime(200);
    expect(localStorage.getItem(STORE)).toBe('box 고친 글');
    expect((await open()).value).toBe('box 고친 글');
  });

  // #46: 고친 지 0.15초 안에 예제를 고르면, 늦게 돈 저장이 이미 예제로 바뀐 입력 칸을 저장했다
  it('고친 지 0.15초 안에 예제를 골라도 저장된 글과 다시 연 입력은 고친 글이다', async () => {
    const input = await open();
    input.value = 'box 고친 글';
    input.dispatchEvent(new Event('input'));
    vi.advanceTimersByTime(80);
    const picker = document.getElementById('pg-examples-list') as HTMLSelectElement;
    picker.value = '1';
    picker.dispatchEvent(new Event('change'));
    expect(input.value).toBe('box 둘째');
    vi.advanceTimersByTime(1000);
    expect(localStorage.getItem(STORE)).toBe('box 고친 글');
    expect((await open()).value).toBe('box 고친 글');
  });
});
