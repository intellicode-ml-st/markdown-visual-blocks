// @vitest-environment happy-dom
// @vitest-environment-options {"url": "https://example.test/playground.html"}
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { examplesOf } from './examples.mts';

/** 가이드 빌드(build.mjs)가 만드는 플레이그라운드 쪽의 자리들 */
const EXAMPLES = [
  { label: '첫 예제', source: 'box 첫' },
  { label: '둘째 예제', source: 'box 둘째' },
];
function page(examples: readonly { label: string; source: string }[]): void {
  document.body.innerHTML =
    '<select id="pg-examples-list"><option value="">예제 불러오기…</option></select>' +
    '<button id="pg-link" type="button"></button><button id="pg-convert" type="button"></button>' +
    '<span id="pg-status"></span><textarea id="pg-input"></textarea><div id="pg-out"></div>' +
    `<script type="application/json" id="pg-examples">${JSON.stringify(examples)}</script>`;
}
/** 플레이그라운드 스크립트를 처음부터 다시 연다 (페이지를 다시 연 것과 같다) */
async function open(examples = EXAMPLES): Promise<HTMLTextAreaElement> {
  vi.resetModules();
  page(examples);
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

// PR #51 리뷰 1: md 본문에 울타리를 적은 예제를 열면 안쪽 블록만 그림이 되고 md 와 '끝'은 그림 밖으로 나갔다.
// HTML 변환도 같은 판별(isDocument)과 같은 그리기(md.render)를 쓰므로 그리기로 본다
describe('플레이그라운드의 예제 열기', () => {
  beforeEach(() => localStorage.clear());

  it('md 본문에 울타리를 적은 예제를 고르면 바깥 블록 하나가 원문 전체를 그린다', async () => {
    const FENCE = '```';
    const body = `md\n  ${FENCE}mdv\n  box 가\n  ${FENCE}\n  끝`;
    await open(examplesOf(`## 글\n${FENCE}\`mdv\n${body}\n${FENCE}\`\n`));
    const picker = document.getElementById('pg-examples-list') as HTMLSelectElement;
    picker.value = '0';
    picker.dispatchEvent(new Event('change'));
    const blocks = document.querySelectorAll<HTMLElement>('#pg-out > .mdv-block');
    expect([...blocks].map((block) => block.dataset.mdvSource)).toEqual([`${body}\n`]);
  });
});
