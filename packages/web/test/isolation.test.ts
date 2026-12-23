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

it.each([false, true])(
  '개별 감시 등록 시점과 관계없이 바깥에 정의와 설정이 남지 않는다 (늦게 등록 %s)',
  async (later) => {
    const inner = area(30),
      outer = area(40);
    block(inner, 'config\nfill: red', '');
    block(inner, 'define tpl\nbox 안쪽', '', 'b3');
    const use = block(outer, 'use tpl', '', 'b6');
    const box = block(outer, 'box 바깥', '', 'b8');
    stops.push(watch(document));
    if (later) {
      await frame();
      expect(resultOf(use)?.block.svg).toContain('안쪽');
      expect(resultOf(box)?.block.svg).toContain('#d9534f');
    }
    stops.push(watch(document, inner));
    await frame();
    expect(resultOf(use)?.block.status).toBe('failed');
    expect(resultOf(use)?.block.warnings[0]?.code).toBe('unknown-define');
    expect(resultOf(box)?.block.svg).not.toContain('#d9534f');
  },
);

it('감시가 끝나고 화면에 남은 영역의 설정은 바깥에 적용되지 않는다', async () => {
  const inner = area(30),
    outer = area(40);
  block(inner, 'config\nfill: red', '');
  const box = block(outer, 'box 바깥', '', 'b3');
  const stop = watch(document, inner);
  stops.push(watch(document), stop);
  await frame();
  const old = block(inner, 'box 이전', '', 'b5');
  await frame();
  const view = old.querySelector('.mdv-view');
  expect(view).not.toBeNull();
  stop();
  old.dataset.mdvSource = 'box 갱신';
  const added = block(inner, 'box 안쪽', '', 'b6');
  await frame();
  const later = block(outer, 'box 추가', '', 'b9');
  await frame();
  expect(resultOf(box)?.block.svg).not.toContain('#d9534f');
  expect(resultOf(later)?.block.svg).not.toContain('#d9534f');
  expect(old.querySelector('.mdv-view')).toBe(view);
  expect(resultOf(added)).toBeUndefined();
  stops.push(watch(document, inner));
  await frame();
  expect(resultOf(old)?.block.svg).toContain('갱신');
  expect(resultOf(added)?.block.svg).toContain('#d9534f');
});

it('같은 칸의 동명 제목에 붙인 번호는 본문과 독립적이다', () => {
  const root = area(50);
  root.innerHTML = '<h1 id="same-1">본문</h1>';
  const x = block(
    root,
    'md 제목',
    '<h2 id="same">same</h2>'.repeat(3) +
      '<a href="#same-1" data-href="#same-1">둘째</a><a href="#same-2">셋째</a>',
  );
  draw(root);
  const view = x.querySelector('.mdv-view')!;
  const ids = [...view.querySelectorAll('h2')].map((h) => h.id);
  const links = view.querySelectorAll('a');
  expect(links[0]!.getAttribute('href')).toBe('#' + ids[1]);
  expect(links[0]!.getAttribute('data-href')).toBe('#' + ids[1]);
  expect(links[1]!.getAttribute('href')).toBe('#' + ids[2]);
  expect(root.querySelector('h1')!.id).toBe('same-1');
});

it('나중에 본문과 ID가 겹치면 배치 결과를 재사용해도 제목과 링크는 함께 바꾼다', () => {
  const root = area(50);
  const x = block(root, 'md 제목', '<h2 id="t">제목</h2><a href="#t">이동</a>');
  draw(root);
  const title = document.createElement('h1');
  const id = (title.id = x.querySelector('.mdv-view h2')!.id);
  root.append(title);
  const before = stats.engineCalls;
  draw(root);
  const next = x.querySelector('.mdv-view h2')!.id;
  expect(next).not.toBe(id);
  expect(title.id).toBe(id);
  expect(x.querySelector('.mdv-view a')?.getAttribute('href')).toBe('#' + next);
  expect(stats.engineCalls).toBe(before);
});

it('이미 읽힌 그림은 범위를 바꾸어도 한 번에 배치한다', async () => {
  vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true);
  vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(200);
  vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(100);
  for (const root of [area(30), area(70)]) {
    block(root, 'image ./pic.png', '<img src="./pic.png">');
    const before = stats.engineCalls;
    draw(root);
    await frame();
    expect(stats.engineCalls - before).toBe(1);
    releaseRoot(root);
    root.remove();
  }
});

it('늦게 읽은 그림의 비율만 같은 창에서 재사용하고 실제 비율이 달라지면 갱신한다', async () => {
  let width = 200;
  vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(false);
  vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockImplementation(() => width);
  vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(100);
  const first = area(30),
    second = area(70);
  const a = block(first, 'image ./late.png', '<img src="./late.png">');
  draw(first);
  image(a).dispatchEvent(new Event('load'));
  await frame();
  releaseRoot(first);
  const b = block(second, 'image ./late.png', '<img src="./late.png">');
  draw(second);
  const before = stats.engineCalls;
  image(b).dispatchEvent(new Event('load'));
  await frame();
  expect(stats.engineCalls).toBe(before);
  width = 300;
  mountAll(document, new Set([b]), second);
  image(b).dispatchEvent(new Event('load'));
  await frame();
  expect(stats.engineCalls).toBe(before + 2);
});

it('첫 갱신 전에 개별 감시를 해제해도 이미 분리된 설정은 바깥에서 빠진다', async () => {
  const inner = area(30),
    outer = area(40);
  const config = block(inner, 'config\nfill: red', '');
  const box = block(outer, 'box 바깥', '', 'b3');
  stops.push(watch(document));
  await frame();
  expect(resultOf(box)?.block.svg).toContain('#d9534f');
  watch(document, inner)();
  await frame();
  expect(resultOf(box)?.block.svg).not.toContain('#d9534f');
  expect(resultOf(config)).toBeUndefined();
});

it.each([
  { name: '복원', first: 0, shared: false, next: 2, calls: 1 },
  { name: '다른 영역이 먼저 읽음', first: 0, shared: true, next: 2, calls: 1 },
  { name: '같은 주소에서 비율 변경', first: 2, shared: false, next: 4, calls: 1 },
  { name: '같은 비율 재사용', first: 2, shared: false, next: 2, calls: 0 },
])(
  '다시 넣은 표의 그림은 측정할 때와 비율이 같아야 배치를 재사용한다 ($name)',
  async ({ first, shared, next, calls }) => {
    let ratio = first;
    vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockImplementation(() => !!ratio);
    vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockImplementation(() => ratio * 100);
    vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(100);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const width = parseFloat(this.style.width);
      const aspect = parseFloat(this.querySelector('img')?.style.aspectRatio ?? '');
      return new DOMRect(0, 0, width, aspect ? width / aspect : 0);
    });
    const path = './table-' + [first, shared, next].join('-') + '.png';
    const table = (root: HTMLElement) => {
      const el = block(
        root,
        'table\n  | 그림 | $그림 |\n  $그림 = image ' + path,
        '<img src="' + path + '">',
      );
      el.querySelector<HTMLElement>('[data-mdv-slot]')!.dataset.mdvKind = 'image';
      return el;
    };
    const root = area(40);
    const original = table(root);
    if (shared) block(root, 'box 나머지', '', 'b4');
    stops.push(watch(document, root));
    await frame();
    expect(height(original)).toBe(first ? 360 / first : 0);
    original.remove();
    await frame();
    ratio = next;
    if (shared) {
      const other = area(60);
      const copy = table(other);
      draw(other);
      expect(height(copy)).toBe(360 / next);
      releaseRoot(other);
      other.remove();
    }
    const before = stats.engineCalls;
    const restored = table(root);
    await frame();
    await frame();
    expect(height(restored)).toBe(360 / next);
    expect(stats.engineCalls - before).toBe(calls);
  },
);

it.each([
  { action: '다른 영역에 제목 추가', sameArea: false, lateId: false },
  { action: '다른 영역에서 ID 변경', sameArea: false, lateId: true },
  { action: '같은 영역에서 ID 변경', sameArea: true, lateId: true },
])('$action 후 본문과 제목 ID가 겹치면 해당 칸의 사본과 링크만 바꾼다', async ({ sameArea, lateId }) => {
  const a = area(30),
    b = area(40),
    outer = area(50);
  const x = block(a, 'md 제목', '<h2 id="t">제목</h2><a href="#t" data-href="#t">링크</a>');
  const y = block(b);
  stops.push(watch(document), watch(document, a), watch(document, b));
  await frame();
  const untouched = y.querySelector('.mdv-view');
  const before = stats.engineCalls;
  const title = document.createElement('h1');
  const id = x.querySelector('.mdv-view h2')!.id;
  if (!lateId) title.id = id;
  (sameArea ? a : outer).append(title);
  if (lateId) {
    await frame();
    await frame();
    title.id = id;
  }
  await frame();
  await frame();
  const next = x.querySelector('.mdv-view h2')!.id;
  expect(next).not.toBe(id);
  expect(document.querySelectorAll('#' + id)).toHaveLength(1);
  expect(document.getElementById(id)).toBe(title);
  const link = x.querySelector('.mdv-view a')!;
  expect(link.getAttribute('href')).toBe('#' + next);
  expect(link.getAttribute('data-href')).toBe('#' + next);
  expect(stats.engineCalls).toBe(before);
  expect(y.querySelector('.mdv-view')).toBe(untouched);
  expect(vi.getTimerCount()).toBe(0);
});

it('다른 확장이 일반 ID를 반복해서 바꿔도 화면 갱신을 예약하지 않는다', async () => {
  const root = area(40);
  block(root);
  const title = document.createElement('h1');
  root.append(title);
  stops.push(watch(document, root));
  await frame();
  await frame();
  const frames = vi.spyOn(window, 'requestAnimationFrame');
  for (let i = 0; i < 100; i++) title.id = 'title-' + i;
  await frame();
  expect(frames).not.toHaveBeenCalled();
});

it('양식의 이미지 비율이 달라져도 같은 묶음의 글 칸 높이를 잃지 않는다', () => {
  const root = area(60);
  block(root, 'define 글\nmd 내용', '', 'b0');
  block(root, 'define 그림\nimage ./part.png', '', 'b1');
  const text = () => block(root, 'use 글', '내용', 'b2');
  const picture = () => {
    const el = block(root, 'use 그림', '<img src="./part.png">', 'b3');
    el.querySelector<HTMLElement>('[data-mdv-slot]')!.dataset.mdvKind = 'image';
    return el;
  };
  const complete = vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(false);
  vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(200);
  vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(100);
  const first = text();
  const pic = picture();
  draw(root);
  expect(height(first)).toBe(60);
  complete.mockReturnValue(true);
  pic.replaceWith(picture());
  draw(root);
  const before = stats.engineCalls;
  const copy = text();
  first.replaceWith(copy);
  draw(root);
  expect(height(copy)).toBe(60);
  expect(stats.engineCalls).toBe(before);
});

it.each(['비우기', '해제'])('영역 %s 뒤에 같은 블록을 다시 붙여도 지난 가이드가 남지 않는다', (action) => {
  const root = area(40);
  const other = area(40);
  const a = block(root);
  const b = block(other);
  const toggle = (w: HTMLElement) => w.querySelector('.mdv-guides')!.shadowRoot!.querySelector('button')!;
  draw(root);
  draw(other);
  toggle(a).click();
  toggle(b).click();
  if (action === '해제') releaseRoot(root);
  else {
    a.remove();
    draw(root);
    root.append(a);
  }
  expect(resultOf(a)).toBeUndefined();
  draw(root);
  draw(other);
  expect(toggle(a).getAttribute('aria-pressed')).toBe('false');
  expect(toggle(b).getAttribute('aria-pressed')).toBe('true');
});
