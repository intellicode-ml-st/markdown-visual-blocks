// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mountAll, releaseRoot, resultOf, stats, watch } from '../src/mount';

const roots: HTMLElement[] = [];
const stops: (() => void)[] = [];
function area(height: number) {
  const root = document.createElement('section');
  root.dataset.height = String(height);
  document.body.append(root);
  roots.push(root);
  return root;
}

function block(root: HTMLElement, source = 'md 내용', html = '내용', id = 'b0') {
  const wrapper = document.createElement('div');
  wrapper.className = 'mdv-block';
  Object.assign(wrapper.dataset, { mdvId: id, mdvSource: source, mdvLine: '2' });
  const kind = source.startsWith('image') ? 'image' : 'md';
  wrapper.innerHTML =
    '<div class="mdv-source"></div><div class="mdv-fragments" hidden>' +
    (html ? `<div data-mdv-slot="${id}:0" data-mdv-kind="${kind}">${html}</div>` : '') +
    '</div>';
  root.append(wrapper);
  return wrapper;
}
const draw = (root: HTMLElement) => mountAll(document, new Set(), root);
const height = (el: HTMLElement) => resultOf(el)?.block.slots[0]?.height;
const frame = async () => vi.advanceTimersByTimeAsync(40);
const image = (el: HTMLElement) => el.querySelector('.mdv-view img')!;
const late = new Map<Element, () => void>();
beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'setTimeout', 'clearTimeout'],
  });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return new DOMRect(0, 0, 100, Number(this.closest<HTMLElement>('section')?.dataset.height));
  });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private notify: (entries: unknown[]) => void) {}
      observe(target: Element) {
        late.set(target, () => this.notify([{ target, contentRect: { height: 200 } }]));
      }
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  for (const stop of stops.splice(0)) stop?.();
  for (const root of roots.splice(0)) root.remove();
  late.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each([
  [40, 140],
  [140, 40],
])('같은 ID와 원문이라도 각 영역에서 잰 높이를 쓴다 (%i, %i)', (a, b) => {
  const left = area(a),
    right = area(b);
  const x = block(left),
    y = block(right);
  draw(left);
  draw(right);
  expect(height(x)).toBe(a);
  expect(height(y)).toBe(b);
  x.dataset.mdvSource = 'md 수정';
  draw(left);
  const calls = stats.engineCalls;
  y.remove();
  const copy = block(right);
  draw(right);
  expect(height(copy)).toBe(b);
  expect(stats.engineCalls).toBe(calls);
});

it('본문과 숨은 원본, 표시 사본, 다른 칸의 제목 ID를 분리하고 해당 앵커만 바꾼다', () => {
  const root = area(80);
  root.innerHTML = '<h1 id="same">본문</h1>';
  const html =
    '<h2 id="same">same</h2><a href="#same" data-href="#same">칸</a><a href="#outer">밖</a><svg><g id="math"></g><use href="#math"></use></svg>';
  const x = block(root, 'md 제목', html);
  block(root, 'md 제목', html, 'b1');
  draw(root);
  const headings = [...root.querySelectorAll('h1[id],h2[id]')].map((h) => h.id);
  expect(new Set(headings).size).toBe(headings.length);
  expect(root.querySelector('h1')!.id).toBe('same');
  const body = x.querySelector('.mdv-slot-body')!;
  const id = body.querySelector('h2')!.id;
  expect(id).toBeTruthy();
  expect(body.querySelector('a')!.getAttribute('href')).toBe('#' + id);
  expect(body.querySelector('a')!.getAttribute('data-href')).toBe('#' + id);
  expect(body.querySelector('a:last-of-type')!.getAttribute('href')).toBe('#outer');
  expect(body.querySelector('use')!.getAttribute('href')).toBe('#math');
  // 호스트가 같은 내용의 숨은 조각만 갱신해도 본문 앵커를 가리지 않는다.
  x.querySelector('.mdv-fragments h2')!.id = 'same';
  const count = stats.engineCalls;
  draw(root);
  expect(root.querySelectorAll('[id="same"]')).toHaveLength(1);
  expect(stats.engineCalls).toBe(count);
  mountAll(document, new Set([x]), root);
  expect(x.querySelector('.mdv-view h2')!.id).toBe(id);
});

it('전체 감시와 별도 감시가 겹쳐도 교체한 블록은 소속 문서에서만 그린다', async () => {
  const a = area(30),
    b = area(120);
  const x = block(a),
    y = block(b);
  stops.push(watch(document), watch(document, a), watch(document, b));
  await frame();
  expect([height(x), height(y)]).toEqual([30, 120]);
  const calls = stats.engineCalls;
  x.remove();
  const next = block(a, 'md 편집');
  await frame();
  expect(height(next)).toBe(30);
  expect(stats.engineCalls - calls).toBe(1);
  expect(height(y)).toBe(120);
});

it('중복 감시는 마지막 해제까지 이어지고 해제하면 예약이 취소된다', async () => {
  const a = area(30);
  const x = block(a);
  const first = watch(document, a),
    last = watch(document, a);
  stops.push(first, last);
  expect(vi.getTimerCount()).toBe(1);
  first();
  first();
  await frame();
  expect(height(x)).toBe(30);
  last();
  const y = block(a, 'md 취소', '취소', 'b3');
  watch(document, a)();
  await frame();
  expect(resultOf(y)).toBeUndefined();
});

it('직접 표시한 영역 종료 후 예전 이미지와 크기 알림은 재등록해도 무시한다', async () => {
  const a = area(50),
    b = area(70);
  const x = block(a, 'image ./a.png', '<img>'),
    y = block(a, 'md 글', '글', 'b2');
  const z = block(b, 'image ./a.png', '<img>');
  draw(a);
  draw(b);
  const old = image(x),
    notify = late.get(y.querySelector('.mdv-slot-body')!)!;
  notify();
  releaseRoot(a);
  draw(a);
  const calls = stats.engineCalls;
  old.dispatchEvent(new Event('error'));
  notify();
  image(z).dispatchEvent(new Event('error'));
  await frame();
  expect(stats.engineCalls - calls).toBe(1);
  expect(x.querySelector('.mdv-warnings')).toBeNull();
  expect(z.querySelector('.mdv-warnings')).not.toBeNull();
});

it('같은 양식 이름과 다른 설정을 문서별로 해석한다', () => {
  for (const [label, color] of [
    ['첫째', 'red'],
    ['둘째', 'blue'],
  ] as const) {
    const root = area(50);
    block(root, 'config\nfill: ' + color, '');
    block(root, 'define 양식\nbox ' + label, '', 'b3');
    const use = block(root, 'use 양식', '', 'b6');
    draw(root);
    expect(resultOf(use)?.block.svg).toContain(label);
    expect(resultOf(use)?.block.svg).toContain(color === 'red' ? '#d9534f' : '#337ab7');
  }
});

it('감시를 종료한 뒤의 이미지 오류나 예약된 크기 알림은 다른 감시를 깨우지 않는다', async () => {
  const a = area(30),
    b = area(60);
  const x = block(a, 'image ./a.png', '<img>'),
    y = block(a, 'md 글', '글', 'b2');
  const z = block(b);
  const stop = watch(document, a);
  stops.push(stop, watch(document, b));
  await frame();
  const img = image(x);
  const notify = late.get(y.querySelector('.mdv-slot-body')!)!;
  notify();
  stop();
  const calls = stats.engineCalls;
  img.dispatchEvent(new Event('error'));
  notify();
  await frame();
  expect(stats.engineCalls).toBe(calls);
  expect(resultOf(x)).toBeUndefined();
  expect(height(z)).toBe(60);
  z.replaceChildren();
  await frame();
  expect(z.querySelector('.mdv-view')).not.toBeNull();
});

it('영역 사이를 이동한 블록은 새 범위의 크기로 잰다', () => {
  const a = area(30),
    b = area(70);
  const x = block(a);
  draw(a);
  b.appendChild(x);
  draw(b);
  draw(a);
  expect(height(x)).toBe(70);
});
