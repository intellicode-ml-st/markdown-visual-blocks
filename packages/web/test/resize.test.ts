// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountAll, releaseRoot } from '../src/mount';

/** 미리보기 연결부가 만드는 블록 자리와 같은 모양 */
function place(root: HTMLElement, source: string): HTMLElement {
  const wrapper = document.createElement('div');
  wrapper.className = 'mdv-block';
  wrapper.dataset.mdvId = 'b1';
  wrapper.dataset.mdvLine = '1';
  wrapper.dataset.mdvSource = source;
  wrapper.innerHTML =
    '<div class="mdv-source"><pre><code></code></pre></div><div class="mdv-fragments" hidden></div>';
  root.append(wrapper);
  return wrapper;
}

/** 관찰자에게 크기가 바뀌었다고 알린다. 실제 브라우저처럼 콜백 안에서 바뀐 크기는 같은 프레임에 다시 알리지 않는다 */
let notify: (entries: { target: Element; contentRect: { width: number; height: number } }[]) => void;
const roots: HTMLElement[] = [];

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'setTimeout', 'clearTimeout'],
  });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: typeof notify) {
        notify = callback;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  for (const root of roots.splice(0)) {
    releaseRoot(root);
    root.remove();
  }
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/**
 * 폭을 마음대로 바꿀 수 있는 그림 칸 하나를 그린다. 그림 높이는 500(기준 폭 800 에서).
 * reads 는 그린 뒤 칸의 폭을 읽은 횟수다. 크기 맞추기는 한 번에 폭을 한 번 읽는다
 */
function drawn(): { view: HTMLElement; setWidth: (width: number) => void; reads: () => number } {
  const root = document.createElement('section');
  document.body.append(root);
  roots.push(root);
  const wrapper = place(root, 'box 가');
  mountAll(document, new Set(), root);
  const view = wrapper.querySelector<HTMLElement>('.mdv-view')!;
  let width = 800;
  let reads = 0;
  Object.defineProperty(view, 'clientWidth', {
    get: () => {
      reads += 1;
      return width;
    },
    configurable: true,
  });
  Object.defineProperty(view.firstElementChild!, 'offsetHeight', { value: 500, configurable: true });
  return { view, setWidth: (next) => (width = next), reads: () => reads };
}

// #45: 관찰 콜백 안에서 관찰 중인 칸의 높이를 바꾸면 브라우저가 ResizeObserver loop 경고를 낸다
describe('그림 칸의 폭이 바뀔 때 크기 맞추기', () => {
  it('관찰 콜백 안에서는 칸의 크기를 바꾸지 않고, 다음 프레임에 맞춘다', () => {
    const { view, setWidth } = drawn();
    const before = view.style.height;
    setWidth(400);
    notify([{ target: view, contentRect: { width: 400, height: 500 } }]);
    expect(view.style.height).toBe(before);
    vi.advanceTimersByTime(20);
    expect(view.style.height).toBe('250px');
  });

  it('맞춘 뒤 높이만 바뀐 알림(폭이 같다)에는 다시 맞추지 않는다', () => {
    const { view, setWidth } = drawn();
    setWidth(400);
    notify([{ target: view, contentRect: { width: 400, height: 500 } }]);
    vi.advanceTimersByTime(20);
    view.style.height = '1px';
    notify([{ target: view, contentRect: { width: 400, height: 250 } }]);
    vi.advanceTimersByTime(20);
    expect(view.style.height).toBe('1px');
  });

  // PR #51 리뷰 5: 끝 높이만 보면 알릴 때마다 바로 맞추는 예전 코드도 같은 125px 이 되어 통과했다
  it('한 프레임 안에 여러 번 알려도 마지막 폭으로 한 번 맞춘다', () => {
    const { view, setWidth, reads } = drawn();
    setWidth(400);
    notify([{ target: view, contentRect: { width: 400, height: 500 } }]);
    setWidth(200);
    notify([{ target: view, contentRect: { width: 200, height: 500 } }]);
    expect(reads()).toBe(0);
    vi.advanceTimersByTime(20);
    expect(reads()).toBe(1);
    expect(view.style.height).toBe('125px');
  });
});
