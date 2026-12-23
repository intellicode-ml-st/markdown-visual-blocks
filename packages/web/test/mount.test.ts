// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { mountAll, stats } from '../src/mount';

/** 미리보기 연결부가 만드는 블록 자리와 같은 모양 */
function place(id: string, line: number, source: string): HTMLElement {
  const wrapper = document.createElement('div');
  wrapper.className = 'mdv-block';
  wrapper.dataset.mdvId = id;
  wrapper.dataset.mdvLine = String(line);
  wrapper.dataset.mdvSource = source;
  wrapper.innerHTML =
    '<div class="mdv-source"><pre><code></code></pre></div><div class="mdv-fragments" hidden></div>';
  wrapper.querySelector('code')!.textContent = source;
  document.body.appendChild(wrapper);
  return wrapper;
}

/** 화면이 바뀐 횟수를 센다 */
async function changesDuring(run: () => void): Promise<number> {
  let count = 0;
  const observer = new MutationObserver((records) => (count += records.length));
  observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true });
  run();
  await new Promise((resolve) => setTimeout(resolve, 0));
  observer.disconnect();
  return count;
}

describe('화면 실행부', () => {
  it('보이는 설정 블록이 있어도 둘째 실행은 화면을 건드리지 않는다', async () => {
    document.body.innerHTML = '';
    const config = place('b0', 2, 'config\nfill: lightyellow');
    const box = place('b5', 7, 'box 가');
    mountAll(document);
    expect(config.querySelector('.mdv-view')).toBeNull();
    expect(box.querySelector('.mdv-view')).not.toBeNull();

    const mounts = stats.mounts;
    expect(await changesDuring(() => mountAll(document))).toBe(0);
    expect(stats.mounts).toBe(mounts);
  });

  it('설정 블록의 내용이 바뀌면 다시 처리한다', () => {
    document.body.innerHTML = '';
    const config = place('b0', 2, 'config\nfill: lightyellow');
    place('b5', 7, 'box 가');
    mountAll(document);
    const mounts = stats.mounts;
    config.dataset.mdvSource = 'config\n없는키: 1';
    mountAll(document);
    expect(stats.mounts).toBe(mounts + 1);
    expect(config.querySelector('.mdv-warnings')).not.toBeNull();
  });

  it('호스트가 자리를 새로 만들면 다시 처리한다', () => {
    document.body.innerHTML = '';
    place('b0', 2, 'config\nfill: lightyellow');
    mountAll(document);
    const mounts = stats.mounts;
    document.body.innerHTML = '';
    place('b0', 2, 'config\nfill: lightyellow');
    mountAll(document);
    expect(stats.mounts).toBe(mounts + 1);
  });
});

describe('불러오지 못한 이미지', () => {
  const waitFrame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()));

  function placeImage(source: string): HTMLElement {
    const wrapper = place('b0', 2, source);
    wrapper.querySelector('.mdv-fragments')!.innerHTML =
      '<div data-mdv-slot="b0:0" data-mdv-kind="image"><p><img src="./none.png"></p></div>';
    return wrapper;
  }

  it('호스트가 이미지를 불러오지 못하면 그 줄에 경고한다', async () => {
    document.body.innerHTML = '';
    const wrapper = placeImage('cols\n  box 가\n  image ./none.png');
    mountAll(document);
    expect(wrapper.querySelector('.mdv-warnings')).toBeNull();

    wrapper.querySelector('.mdv-view img')!.dispatchEvent(new Event('error'));
    await waitFrame();
    const warnings = wrapper.querySelector('.mdv-warnings');
    expect(warnings?.textContent).toContain('MDV5005');
    expect(warnings?.textContent).toContain('(줄 4)');
    expect(warnings?.textContent).toContain('./none.png');
    // 그림은 그대로 그려져 있다
    expect(wrapper.querySelector('.mdv-view')).not.toBeNull();

    // 다시 그린 복사본이 같은 실패를 알려 와도 되풀이하지 않는다
    const mounts = stats.mounts;
    wrapper.querySelector('.mdv-view img')!.dispatchEvent(new Event('error'));
    await waitFrame();
    expect(stats.mounts).toBe(mounts);
  });

  it('경로를 고치면 지난 실패를 잊는다', async () => {
    document.body.innerHTML = '';
    const wrapper = placeImage('image ./none.png');
    mountAll(document);
    wrapper.querySelector('.mdv-view img')!.dispatchEvent(new Event('error'));
    await waitFrame();
    expect(wrapper.querySelector('.mdv-warnings')).not.toBeNull();

    wrapper.dataset.mdvSource = 'image ./fixed.png';
    mountAll(document);
    expect(wrapper.querySelector('.mdv-warnings')).toBeNull();
  });
});

it('가이드 탐색은 그림을 다시 그리지 않고 편집 뒤에도 해당 블록에서만 켜진다', () => {
  document.body.replaceChildren();
  const source = 'rows {padding: 9}\n  cols {gap: 4}\n    box #a A\n    box #b B\n  text 끝\n#a -> #b';
  const a = place('a', 2, source);
  const b = place('b', 12, 'box 다른 블록');
  mountAll(document);
  const guides = (w: HTMLElement) => w.querySelector('.mdv-guides')!.shadowRoot!;
  const toggle = (w: HTMLElement) => guides(w).querySelector('button.toggle')!;
  const calls = stats.engineCalls;
  const svg = a.querySelector('.mdv-host')!.shadowRoot!.innerHTML;
  expect(toggle(a).getAttribute('aria-pressed')).toBe('false');
  toggle(a).dispatchEvent(new MouseEvent('click'));
  const root = guides(a);
  const areas = root.querySelectorAll('svg > rect');
  expect(areas).toHaveLength(4);
  expect(root.querySelector('.name')).toBeNull();
  areas[1]!.dispatchEvent(new Event('pointerover'));
  const info = root.querySelector('output')!;
  expect(info.textContent).toContain('cols L3');
  expect(root.querySelector('g rect[fill="#0aaa8050"]')).toBeTruthy();
  areas[1]!.dispatchEvent(new MouseEvent('click'));
  areas[0]!.dispatchEvent(new Event('pointerover'));
  expect(info.textContent).toContain('고정');
  info.querySelector('button')!.click();
  expect(info.textContent).toContain('padding 9');
  expect(info.textContent).not.toContain('cols');
  root.host.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  expect(info.textContent).not.toContain('고정');
  expect(toggle(b).getAttribute('aria-pressed')).toBe('false');
  expect(stats.engineCalls).toBe(calls);
  expect(a.querySelector('.mdv-host')!.shadowRoot!.innerHTML).toBe(svg);
  document.body.replaceChildren();
  const edited = place('new', 5, source.replace('끝', '수정'));
  place('next', 15, 'box 다른 블록');
  mountAll(document);
  expect(toggle(edited).getAttribute('aria-pressed')).toBe('true');
  expect(guides(edited).querySelector('output')!.textContent).toContain('rows L5');
  (toggle(edited) as HTMLButtonElement).click();
  expect(guides(edited).querySelector('svg')).toBeNull();
});

it('가이드에서 조각 이름과 반복 행의 이름을 함께 표시하고 연결 범위와 원본 SVG를 유지한다', () => {
  document.body.replaceChildren();
  const a = place(
    'a',
    1,
    'define 카드\n  rows\n    text #제목 $값\ncols #목록\n  repeat 카드\n    | # | $값 |\n    | #one | 시작 |\n    | #two | 끝 |\n#one -> #two',
  );
  mountAll(document);
  const root = a.querySelector('.mdv-guides')!.shadowRoot!;
  const toggle = root.querySelector('button')!;
  expect(root.querySelector('.name')).toBeNull();
  toggle.click();
  const areas = root.querySelectorAll('svg > rect');
  const tip = () => root.querySelector<HTMLElement>('[role=tooltip]');
  expect(tip()).toBeNull();
  for (const [i, name] of ['#목록', '#one · 카드', '#제목', '#two · 카드', '#제목'].entries()) {
    areas[i]!.dispatchEvent(new PointerEvent('pointerover', { clientX: 50, clientY: 70 }));
    expect(tip()?.textContent).toBe(name);
    expect(root.querySelectorAll('.name')).toHaveLength(1);
    areas[i]!.dispatchEvent(new PointerEvent('pointerleave'));
    expect(tip()).toBeNull();
  }
  areas[1]!.dispatchEvent(new MouseEvent('click'));
  expect(root.querySelector('output')!.textContent).toContain('cols L4 › rows L2');
  const crumb = root.querySelectorAll('output button')[1]!;
  expect(crumb.getAttribute('aria-label')).toBe('#one · 카드 · rows L2');
  crumb.dispatchEvent(new PointerEvent('pointerover'));
  expect(tip()?.textContent).toBe('#one · 카드');
  expect(a.querySelector('.mdv-warnings')).toBeNull();
  expect(a.querySelector('.mdv-host')!.shadowRoot!.innerHTML).not.toContain('카드');
  toggle.click();
  expect(root.querySelector('.name')).toBeNull();
});

it('이름표가 포인터를 따라가며 화면 끝에서는 방향을 바꾸고 칸을 벗어나면 사라진다', () => {
  document.body.replaceChildren();
  const a = place('a', 1, 'rows #상위이름\n  cols\n    box 내용');
  mountAll(document);
  const calls = stats.engineCalls;
  const root = a.querySelector('.mdv-guides')!.shadowRoot!;
  root.querySelector('button')!.click();
  const area = root.querySelectorAll('svg > rect')[1]!;
  const move = (x: number, y: number) =>
    area.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y }));
  move(10, 10);
  const tip = root.querySelector<HTMLElement>('[role=tooltip]')!;
  expect(tip.textContent).toBe('#상위이름');
  Object.defineProperties(document.documentElement, {
    clientWidth: { value: 300, configurable: true },
    clientHeight: { value: 180, configurable: true },
  });
  try {
    tip.getBoundingClientRect = () => new DOMRect(0, 0, 120, 26);
    move(20, 30);
    expect([tip.style.left, tip.style.top]).toEqual(['34px', '44px']);
    move(296, 175);
    expect([tip.style.left, tip.style.top]).toEqual(['162px', '135px']);
    area.dispatchEvent(new PointerEvent('pointerleave'));
    expect(tip.isConnected).toBe(false);
    expect(stats.engineCalls).toBe(calls);
  } finally {
    Reflect.deleteProperty(document.documentElement, 'clientWidth');
    Reflect.deleteProperty(document.documentElement, 'clientHeight');
  }
});

it.each(['전체', '부분'])('%s 갱신으로 첫 블록이 둘째와 같아져도 가이드가 섞이지 않는다', (mode) => {
  document.body.replaceChildren();
  mountAll(document);
  let a = place('a', 2, 'box A');
  let b = place('b', 8, 'box B');
  const toggle = (w: HTMLElement) => w.querySelector('.mdv-guides')!.shadowRoot!.querySelector('button')!;
  mountAll(document);
  toggle(b).click();
  if (mode === '전체') {
    document.body.replaceChildren();
    a = place('a', 2, 'box B');
    b = place('b', 8, 'box B');
  } else a.dataset.mdvSource = 'box B';
  mountAll(document);
  expect([a, b].map((w) => toggle(w).getAttribute('aria-pressed'))).toEqual(['false', 'true']);
  toggle(b).click();
  expect(toggle(a).getAttribute('aria-pressed')).toBe('false');
});

it('정의 블록이 이동하면 고정한 영역은 유지하고 줄 번호만 옮긴다', () => {
  document.body.replaceChildren();
  mountAll(document);
  const use = place('u', 2, 'rows\n  use 카드 #a\n  box 끝');
  const def = place('d', 10, 'define 카드\ncols\n  box 시작');
  const guides = () => use.querySelector('.mdv-guides')!.shadowRoot!;
  mountAll(document);
  guides().querySelector('button')!.click();
  guides().querySelectorAll('svg > rect')[1]!.dispatchEvent(new MouseEvent('click'));
  const info = () => guides().querySelector('output')!.textContent;
  expect(info()).toContain('정의 L11');
  def.dataset.mdvLine = '20';
  mountAll(document);
  expect(info()).toContain('고정');
  expect(info()).toContain('정의 L21');
  guides().host.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  expect(info()).not.toContain('고정');
});

it.each([
  ['앞에 삽입', 'XX', 'YXX', 0, 1, 0],
  ['앞에서 삭제', 'YXX', 'XX', 1, 0, 0],
  ['빈 줄로 이동', 'XX', 'XX', 1, 1, 4],
] as const)(
  '같은 원문의 울타리 위치가 겹쳐도 가이드를 유지한다 (%s)',
  (_, before, after, from, to, lines) => {
    const show = (names: string, offset = 0) => {
      document.body.innerHTML = '';
      const blocks = Array.from(names, (name, i) => {
        const open = offset + 4 * i;
        return place('b' + open, open + 2, 'box ' + name);
      });
      mountAll(document);
      return blocks.map((w) => w.querySelector('.mdv-guides')!.shadowRoot!.querySelector('button')!);
    };
    show('');
    show(before)[from]!.click();
    expect(show(after, lines).map((t) => t.getAttribute('aria-pressed'))).toEqual(
      Array.from(after, (_, i) => String(i === to)),
    );
  },
);

it('같은 원문이 밀릴 때 남아 있는 요소의 가이드도 새 순서에 맞춰 연결한다', () => {
  document.body.innerHTML = '';
  mountAll(document);
  const old = place('b0', 2, 'box X');
  const kept = place('b4', 6, 'box X');
  const toggle = (w: HTMLElement) => w.querySelector('.mdv-guides')!.shadowRoot!.querySelector('button')!;
  mountAll(document);
  toggle(kept).click();
  old.remove();
  const last = place('b8', 10, 'box X');
  mountAll(document);
  const states = () => [kept, last].map((w) => toggle(w).getAttribute('aria-pressed'));
  expect(states()).toEqual(['false', 'true']);
  toggle(kept).click();
  expect(states()).toEqual(['true', 'true']);
  toggle(last).click();
  expect(states()).toEqual(['true', 'false']);
});
