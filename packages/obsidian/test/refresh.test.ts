// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stats } from '@mdv/web';
import { stubCanvas } from '../../web/test/stub-canvas';
import MdvPlugin from '../src/main';
import { fakeApp, MarkdownRenderer, type MarkdownRenderChild, type Plugin } from './fake-obsidian';

const path = '노트.md';
const def = 'define 카드\nbox 처음';
const use = 'use 카드';
const plain = 'box 독립';
const config = 'config\nfont-size: 21\nstyle 강조 {fill: red}';
const doc = (...sources: string[]) => sources.map((s) => ['```mdv', s, '```'].join('\n')).join('\n\n');
const wait = async (ms = 400) => vi.advanceTimersByTimeAsync(ms);
const own = (el: HTMLElement) => el.querySelector<HTMLElement>('.mdv-block[data-own]');
const svg = (el: HTMLElement) => own(el)?.querySelector('.mdv-host')?.shadowRoot?.innerHTML;
const warning = (el: HTMLElement) => own(el)?.querySelector('.mdv-warnings')?.textContent;

let app: ReturnType<typeof fakeApp>;
let plugin: Plugin;
const visibility = new Map<Element, (visible: boolean) => void>();
const resize = new Map<Element, () => void>();

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'],
  });
  stubCanvas();
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(private change: (entries: { isIntersecting: boolean }[]) => void) {}
      target?: Element;
      observe(el: Element) {
        this.target = el;
        visibility.set(el, (isIntersecting) => this.change([{ isIntersecting }]));
      }
      disconnect() {
        visibility.delete(this.target!);
      }
    },
  );
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private change: (entries: never[]) => void) {}
      target?: Element;
      observe(el: Element) {
        this.target = el;
        if (el.classList.contains('test-block')) resize.set(el, () => this.change([]));
      }
      disconnect() {
        resize.delete(this.target!);
      }
    },
  );
  app = fakeApp();
  plugin = new MdvPlugin(app as never, {} as never) as unknown as Plugin;
  plugin.onload();
});

afterEach(() => {
  plugin.unload();
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  visibility.clear();
  resize.clear();
});

async function draw(source: string, sourcePath = path, lineStart?: number) {
  const el = document.createElement('div');
  el.className = 'test-block';
  document.body.appendChild(el);
  let child!: MarkdownRenderChild;
  await plugin.processors.get('mdv')!(source + '\n', el, {
    sourcePath,
    getSectionInfo: () => (lineStart === undefined ? null : { lineStart }),
    addChild: (c: MarkdownRenderChild) => {
      child = c;
    },
  });
  return { el, child };
}

describe('사전 정의 변경', () => {
  it('저장하지 않은 설정 추가·스타일 수정·삭제를 같은 문서의 두 화면에만 반영한다', async () => {
    const styled = 'box .강조 강조';
    app.open(path, doc(plain, styled));
    app.open('다른.md', doc(plain));
    const a = (await draw(plain)).el;
    const b = (await draw(plain)).el;
    const c = (await draw(styled)).el;
    const other = (await draw(plain, '다른.md')).el;
    const untouched = own(other);
    const original = svg(a);
    expect(original).toContain('독립');
    app.edit(path, doc(config, plain, styled));
    await wait();
    for (const el of [a, b, c]) expect(svg(el)).toContain('font-size="21"');
    const red = svg(c);
    const before = own(a);
    app.edit(path, doc(config.replace('red', 'blue'), plain, styled));
    await wait();
    expect(own(a)).not.toBe(before);
    expect(svg(c)).not.toBe(red);
    app.edit(path, doc(plain, styled));
    await wait();
    expect(svg(a)).toBe(original);
    expect(svg(b)).toBe(original);
    expect(own(other)).toBe(untouched);
    expect(app.files.get(path)).toBe(doc(plain, styled));
  });

  it('중첩 참조와 정의를 갱신하고, 없는 정의도 다시 생기면 경고가 사라진다', async () => {
    const nested = 'define 바깥\nrows\n  use 카드';
    const outer = 'use 바깥';
    const local = 'define 카드\n  box 지역\nrows\n  use 카드';
    const text = (d?: string) => doc(local, plain, nested, outer, use, ...(d ? [d] : []));
    app.open(path, text(def));
    const direct = (await draw(use)).el;
    const indirect = (await draw(outer)).el;
    const definition = (await draw(nested)).el;
    const separate = (await draw(plain)).el;
    const inside = (await draw(local)).el;
    const keep = [own(separate), own(inside)];
    expect(svg(inside)).toContain('지역');
    app.edit(path, text('define 카드\nround 변경'));
    await wait();
    for (const el of [direct, indirect, definition]) expect(svg(el)).toContain('변경');
    for (const d of ['define 새이름\nbox 변경', undefined]) {
      app.edit(path, text(d));
      await wait();
      expect(warning(direct)).toBeTruthy();
      expect(own(direct)?.querySelector('pre')?.textContent).toContain(use);
    }
    app.modify(path, text(def));
    await wait();
    expect(warning(direct)).toBeUndefined();
    expect(svg(direct)).toContain('처음');
    expect(own(separate)).toBe(keep[0]);
    expect(own(inside)).toBe(keep[1]);
  });

  it('정의를 사용 블록 뒤로 옮기거나 울타리를 복구해도 사용 자리를 유지한다', async () => {
    app.open(path, doc(def, use));
    const { el } = await draw(use);
    app.edit(path, doc(use, 'define 카드\nbox 옮김'));
    await wait();
    expect(own(el)?.dataset.mdvSource).toBe(use);
    expect(svg(el)).toContain('옮김');
    app.edit(path, doc(def));
    await wait();
    app.edit(path, doc(def, use));
    await wait();
    expect(svg(el)).toContain('처음');
  });

  it('중복 정의는 문서의 첫 정의를 쓰고 첫 정의가 없어지면 다음 것을 쓴다', async () => {
    const second = 'define 카드\nbox 둘째';
    app.open(path, doc(def, second, use));
    const block = (await draw(use)).el;
    const duplicate = (await draw(second)).el;
    expect(svg(block)).toContain('처음');
    expect(warning(duplicate)).toBeTruthy();
    app.edit(path, doc(second, use));
    await wait();
    expect(svg(block)).toContain('둘째');
    expect(warning(duplicate)).toBeUndefined();
  });

  it('일반 본문은 엔진 호출 없이 진단 줄만 옮기고 지역 정의와 일반 블록은 각 자리만 바꾼다', async () => {
    const local = 'define 조각\n  box 지역\nrows\n  use 조각';
    const text = doc(use, local, plain);
    app.open(path, text);
    const a = (await draw(use)).el;
    const b = (await draw(local)).el;
    const c = (await draw(plain)).el;
    const prior = [own(a), own(b), own(c)];
    const count = stats.engineCalls;
    expect(warning(a)).toContain('줄 2');
    app.edit(path, '문단\n\n' + text);
    await wait();
    expect(stats.engineCalls).toBe(count);
    expect(warning(a)).toContain('줄 4');
    app.edit(path, text.replace('지역', '고침'));
    await wait();
    expect(svg(b)).toContain('고침');
    expect(own(b)).not.toBe(prior[1]);
    expect(own(c)).toBe(prior[2]);
    const kept = own(b);
    app.edit(path, text.replace('지역', '고침').replace('독립', '별개'));
    await wait();
    expect(svg(c)).toContain('별개');
    expect(own(b)).toBe(kept);
    expect(own(a)).toBe(prior[0]);
  });

  it('연속 입력을 모으고 자동 저장으로 중복 갱신하지 않는다', async () => {
    app.open(path, doc(def, use));
    const a = (await draw(use)).el;
    const first = own(a);
    const next = doc('define 카드\nbox 최신', use);
    app.edit(path, doc('define 카드\nbox 중간', use));
    await wait(120);
    app.edit(path, next);
    app.modify(path, doc(def, use));
    await wait(149);
    expect(own(a)).toBe(first);
    await wait();
    expect(svg(a)).toContain('최신');
    const count = stats.mounts;
    app.modify(path, next);
    await wait();
    expect(stats.mounts).toBe(count);
  });

  it('늦은 파일 읽기로 새 편집을 덮지 않고 대기 중에 열린 화면도 함께 그린다', async () => {
    app.open(path, doc(def, use));
    const a = (await draw(use)).el;
    let finish!: (text: string) => void;
    const read = new Promise<string>((resolve) => {
      finish = resolve;
    });
    vi.spyOn(app.vault, 'cachedRead').mockReturnValueOnce(read);
    app.modify(path, doc(def, use));
    app.edit(path, doc('define 카드\nbox 새로', use));
    const b = (await draw(use)).el;
    await wait();
    finish(doc(def, use));
    await wait();
    for (const el of [a, b]) expect(svg(el)).toContain('새로');
  });

  it('블록을 닫으면 대기 중인 Markdown 결과를 붙이지 않고 같은 저장 이벤트도 재시작하지 않는다', async () => {
    app.open(path, doc(def, use));
    const { el, child } = await draw(use);
    const before = own(el);
    let finish!: () => void;
    const delayed = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const renderer = vi.spyOn(MarkdownRenderer, 'render').mockReturnValue(delayed);
    const next = doc('define 카드\nmd 작업', use);
    app.edit(path, next);
    await wait();
    app.modify(path, next);
    await wait();
    expect(renderer).toHaveBeenCalledTimes(1);
    child.unload();
    finish();
    await wait();
    expect(own(el)).toBe(before);
    expect(visibility.size).toBe(0);
  });

  it('화면 밖의 같은 원문은 보일 때 마지막 입력으로 갱신한다', async () => {
    app.open(path, doc(def, use, use));
    const a = (await draw(use, path, 5)).el;
    const b = (await draw(use, path, 9)).el;
    visibility.get(b)!(false);
    for (const word of ['중간', '최신']) {
      app.edit(path, doc('define 카드\nbox ' + word, use, use));
      await wait();
      expect(svg(a)).toContain(word);
      expect(svg(b)).toContain('처음');
    }
    visibility.get(b)!(true);
    await wait();
    expect(svg(b)).toContain('최신');
    expect(own(b)?.dataset.mdvId).toBe('b9');
  });

  it('느린 조각이 준비되는 동안 지난 그림을 유지하고 늦은 결과를 버린다', async () => {
    app.open(path, doc(def, use));
    const a = (await draw(use)).el;
    let release!: () => void;
    const slow = new Promise<void>((resolve) => {
      release = resolve;
    });
    const render = MarkdownRenderer.render;
    const spy = vi.spyOn(MarkdownRenderer, 'render').mockImplementation(async (...args) => {
      if (args[1].includes('느림')) await slow;
      return render(...args);
    });
    app.edit(path, doc('define 카드\nmd 느림', use));
    await wait();
    expect(spy).toHaveBeenCalled();
    expect(svg(a)).toContain('처음');
    app.edit(path, doc('define 카드\nrows\n  md 최신\n  image 그림.png', use));
    await wait();
    const latest = own(a);
    expect(latest?.querySelector('.mdv-fragments')?.textContent).toContain('최신');
    expect(latest?.querySelector('.mdv-fragments')?.textContent).toContain('![](<그림.png>)');
    release();
    await wait();
    expect(own(a)).toBe(latest);
  });

  it('한 자리의 조각 처리 실패는 원문으로 되돌리고 다음 편집에서 복구한다', async () => {
    app.open(path, doc(def, use));
    const a = (await draw(use)).el;
    const b = (await draw(use)).el;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(MarkdownRenderer, 'render').mockRejectedValueOnce(new Error('실패'));
    app.edit(path, doc('define 카드\nmd 내용', use));
    await wait();
    expect(a.querySelector('pre code')?.textContent).toBe(use + '\n');
    expect(own(b)?.querySelector('.mdv-fragments')?.textContent).toContain('내용');
    app.edit(path, doc(def, use));
    await wait();
    expect(svg(a)).toContain('처음');
  });

  it('폭이 생기면 그리고 블록 종료·이름 변경·플러그인 종료 때 관찰과 예약을 끝낸다', async () => {
    app.open(path, doc(plain));
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(0);
    const a = await draw(plain);
    expect(svg(a.el)).toBeUndefined();
    width.mockReturnValue(800);
    resize.get(a.el)!();
    expect(svg(a.el)).toContain('독립');
    const b = await draw(plain);
    app.edit(path, doc(config, plain));
    a.child.unload();
    expect(visibility.size).toBe(1);
    app.rename(path, '새.md');
    expect(resize.size).toBe(0);
    await draw(plain, '새.md');
    app.modify('새.md', doc(config, plain));
    plugin.unload();
    await wait(2000);
    expect(visibility.size).toBe(0);
    expect(resize.size).toBe(0);
    expect(svg(b.el)).not.toContain('font-size="21"');
    expect(vi.getTimerCount()).toBe(0);
  });
});
