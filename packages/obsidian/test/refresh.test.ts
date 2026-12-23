// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stats } from '@mdv/web';
import { stubCanvas } from '../../web/test/stub-canvas';
import MdvPlugin from '../src/main';
import {
  fakeApp,
  MarkdownRenderer,
  MarkdownView,
  TFile,
  Platform,
  type MarkdownRenderChild,
  type Plugin,
} from './fake-obsidian';

const path = '노트.md';
const def = 'define 카드\nbox 처음';
const use = 'use 카드';
const plain = 'box 독립';
const config = 'config\nfont-size: 21\nstyle 강조 {fill: red}';
const doc = (...sources: string[]) => sources.map((s) => ['```mdv', s, '```'].join('\n')).join('\n\n');
const wait = async (ms = 400) => vi.advanceTimersByTimeAsync(ms);
const staging = () => document.body.querySelector('.markdown-rendered[aria-hidden="true"]');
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

async function draw(
  source: string,
  sourcePath = path,
  lineStart?: number | (() => number | undefined),
  host = document,
  parent = host.body,
) {
  const el = host.createElement('div');
  el.className = 'test-block';
  parent.appendChild(el);
  let child!: MarkdownRenderChild;
  await plugin.processors.get('mdv')!(source + '\n', el, {
    sourcePath,
    getSectionInfo: () => {
      const line = typeof lineStart === 'function' ? lineStart() : lineStart;
      return line === undefined ? null : { lineStart: line };
    },
    addChild: (c: MarkdownRenderChild) => {
      child = c;
    },
  });
  return { el, child };
}

describe('목록 안의 스타일', () => {
  const source = 'style done {fill:#123456}\nrows\n  text A\n\tbox .don B';
  const raw = source.replace(/^/gm, '  ');
  const list = ['- ~~~mdv', raw, '  ~~~'].join('\n');

  it('목록 앞머리까지 받은 Live Preview와 읽기 화면이 같은 줄을 그리고 함께 갱신된다', async () => {
    app.open(path, list.replaceAll('\n', '\r\n'));
    const live = (await draw(raw, path, 0)).el;
    const reading = (await draw(source, path, 0)).el;
    expect(own(live)?.dataset.mdvSource).toBe(source);
    expect(svg(live)).toBe(svg(reading));
    expect(svg(live)).toContain('.don B');
    app.edit(path, list.replace('.don', '.done'));
    await wait();
    for (const el of [live, reading]) {
      expect(svg(el)).toContain('#123456');
      expect(svg(el)).not.toContain('.done');
      expect(warning(el)).toContain('MDV1002');
      expect(warning(el)).toContain('줄 5');
      expect(warning(el)).not.toContain('MDV1001');
    }
  });

  it('다른 곳에 들여쓴 본문이 같아도 여는 줄의 원문이 맞는 목록을 고른다', async () => {
    app.open(path, list + '\n\n' + doc(raw));
    expect(own((await draw(raw, path, 0)).el)?.dataset.mdvId).toBe('b0');
    expect(own((await draw(raw, path, 7)).el)?.dataset.mdvId).toBe('b7');
  });

  it('여는 줄을 모르거나 원문이 다르면 임의로 앞머리를 떼지 않는다', async () => {
    app.open(path, list);
    const other = raw.replace(' B', ' 새로 입력');
    expect(own((await draw(raw)).el)?.dataset.mdvSource).toBe(raw);
    expect(own((await draw(other, path, 0)).el)?.dataset.mdvSource).toBe(other);
  });
});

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
    app.closeEditor(path);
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

  it('입력 직후 편집기를 닫고 바깥에서 정의를 바꾸면 그 변경을 반영한다', async () => {
    // PR #35 리뷰: 마지막 입력에서 0.15초 안에 온 저장 알림을 읽지 않고 버렸다
    app.open(path, doc(def, use));
    const a = (await draw(use)).el;
    app.edit(path, doc('define 카드\nbox 편집', use));
    await wait(50);
    app.closeEditor(path);
    app.modify(path, doc('define 카드\nbox 바깥', use));
    await wait();
    expect(svg(a)).toContain('바깥');
    expect(svg((await draw(use)).el)).toContain('바깥');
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
    expect(staging()).not.toBeNull();
    child.unload();
    expect(staging()).toBeNull();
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

  it('경로가 없거나 같은 Canvas 경로인 카드끼리 편집 내용을 공유하지 않는다', async () => {
    const board = '보드.canvas';
    app.open(board, '{}');
    const read = vi.spyOn(app.vault, 'cachedRead');
    const a = (await draw('box 첫카드', board)).el;
    const b = (await draw('box 둘카드', board)).el;
    for (const file of [null, board]) {
      for (const text of [doc('box 첫카드'), doc('box 둘카드'), doc(plain, config)]) {
        app.edit(file, text);
        await wait();
        expect(svg(a)).toContain('첫카드');
        expect(svg(b)).toContain('둘카드');
      }
    }
    expect(read).not.toHaveBeenCalled();
  });

  it('정의를 고치면서 블록을 추가해도 정의가 갱신되고 짝이 사라지면 원문이 남는다', async () => {
    app.open(path, doc(def, use));
    const a = (await draw(def, path, 0)).el;
    const b = (await draw(use)).el;
    const next = 'define 카드\nbox 나중';
    app.edit(path, doc(next, plain, use));
    await wait();
    expect(own(a)?.dataset.mdvSource).toBe(next);
    expect(svg(b)).toContain('나중');
    app.edit(path, doc(plain, use));
    await wait();
    expect(a.querySelector('pre code')?.textContent).toBe(next + '\n');
    expect(warning(b)).toBeTruthy();
    app.edit(path, doc(next, plain, use));
    await wait();
    expect(own(a)?.dataset.mdvSource).toBe(next);
  });

  it('두 블록을 한 번에 고친 뒤 호스트가 다시 만든 자리에 최신 원문을 그린다', async () => {
    app.open(path, doc('box 가', 'box 나'));
    const a = await draw('box 가');
    const b = await draw('box 나');
    app.edit(path, doc('box 나', 'box 다'));
    const first = (await draw('box 나', path, 0)).el;
    const second = (await draw('box 다', path, 4)).el;
    a.child.unload();
    b.child.unload();
    await wait();
    expect(svg(first)).toContain('나');
    expect(svg(second)).toContain('다');
  });

  it('일반 블록과 사용 블록을 맞바꾼 뒤에도 사용 자리만 새 정의로 그린다', async () => {
    app.open(path, doc(def, plain, use));
    const a = (await draw(plain, path, 5)).el;
    const b = (await draw(use, path, 9)).el;
    const keep = own(a);
    app.edit(path, doc(def, use, plain));
    await wait();
    expect(svg(b)).toContain('처음');
    app.edit(path, doc('define 카드\nbox 최신', use, plain));
    await wait();
    expect(svg(b)).toContain('최신');
    expect(own(a)).toBe(keep);
  });

  it.each(['가', '라'])('현재 줄 없이 앞 블록을 빼고 끝에 %s를 넣어도 남은 그림은 유지한다', async (last) => {
    app.open(path, doc('box 가', 'box 나', 'box 다'));
    const [a, b, c] = await Promise.all([draw('box 가'), draw('box 나'), draw('box 다')]);
    const keep = [own(b.el), own(c.el)];
    app.edit(path, doc('box 나', 'box 다', 'box ' + last));
    await wait();
    expect(own(b.el)).toBe(keep[0]);
    expect(own(c.el)).toBe(keep[1]);
    if (last === '가') expect(svg(a.el)).toContain('가');
  });

  it('입력 대기 중 읽기 화면이 새로 만든 정의는 곧바로 그리고 기존 사용 자리는 나중에 갱신한다', async () => {
    app.open(path, doc(def, use));
    const block = (await draw(use)).el;
    const next = 'define 카드\nbox 최신';
    app.edit(path, doc(next, use));
    const added = (await draw(next, path, 0)).el;
    expect(svg(added)).toContain('최신');
    expect(warning(added)).toBeUndefined();
    expect(svg(block)).toContain('처음');
    await wait();
    expect(svg(added)).toContain('최신');
    expect(svg(block)).toContain('최신');
  });

  it('폴더를 옮기면 이미지와 Markdown 칸만 새 경로로 다시 그린다', async () => {
    const image = 'image ./사진.png';
    const md = 'md [참고](./자료.md)';
    app.open(path, doc(image, md, plain));
    const a = (await draw(image)).el;
    const b = (await draw(md)).el;
    const c = (await draw(plain)).el;
    const keep = own(c);
    const render = vi.spyOn(MarkdownRenderer, 'render');
    app.rename(path, '옮김.md');
    await wait();
    expect(render).not.toHaveBeenCalled();
    app.rename('옮김.md', '새/옮김.md');
    await wait();
    expect(render).toHaveBeenCalledTimes(2);
    for (const el of [a, b]) expect(own(el)?.querySelector('p')?.dataset.sourcePath).toBe('새/옮김.md');
    expect(own(c)).toBe(keep);
  });

  it('옮기기 전에 시작한 이미지 처리가 늦게 끝나도 새 폴더의 결과를 남긴다', async () => {
    const image = 'image ./사진.png';
    app.open(path, doc(image));
    let finish!: () => void;
    const slow = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const render = vi.spyOn(MarkdownRenderer, 'render').mockReturnValueOnce(slow);
    const pending = draw(image);
    await wait(0);
    app.rename(path, '새/노트.md');
    await wait();
    expect(render.mock.calls.at(-1)?.[3]).toBe('새/노트.md');
    finish();
    const { el } = await pending;
    expect(own(el)?.querySelector('.mdv-fragments')?.textContent).toContain('사진.png');
  });

  it('바깥 변경을 읽는 중 이름이 바뀌면 새 파일을 다시 읽고 늦은 결과는 버린다', async () => {
    app.open(path, doc(def, use));
    const a = (await draw(use)).el;
    let finish!: (text: string) => void;
    const slow = new Promise<string>((resolve) => {
      finish = resolve;
    });
    const read = vi.spyOn(app.vault, 'cachedRead').mockReturnValueOnce(slow);
    app.modify(path, doc('define 카드\nbox 바깥', use));
    app.rename(path, '새.md');
    await wait();
    expect(read.mock.calls.at(-1)?.[0].path).toBe('새.md');
    expect(svg(a)).toContain('바깥');
    finish(doc(def, use));
    await wait();
    expect(svg(a)).toContain('바깥');
  });

  it('바깥 변경 알림 뒤에 편집기가 새 글을 불러오면 그림도 갱신한다', async () => {
    app.open(path, doc(config, plain));
    const a = (await draw(plain)).el;
    app.edit(path, doc(config, plain));
    const next = doc(config.replace('21', '24'), plain);
    app.modify(path, next);
    await wait(10);
    app.edit(path, next);
    await wait();
    expect(svg(a)).toContain('font-size="24"');
  });

  it.each([4, undefined])(
    '가운데 경고와 같은 원문이 앞에 생겨도 가운데 줄을 유지한다 (현재 줄 %s)',
    async (line) => {
      const missing = 'use 없음';
      app.open(path, doc('box 가', missing, 'box 다'));
      const mid = (await draw(missing, path, line)).el;
      app.edit(path, doc(missing, missing, 'box 라'));
      await wait();
      expect(warning(mid)).toContain('줄 6');
    },
  );

  it('동일한 블록을 앞에 삽입하면 호스트가 알려준 현재 위치에 경고를 표시한다', async () => {
    const missing = 'use 없음';
    app.open(path, doc(missing));
    let line = 0;
    const mid = (await draw(missing, path, () => line)).el;
    line = 4;
    app.edit(path, doc(missing, missing));
    await wait();
    expect(warning(mid)).toContain('줄 6');
  });

  it('메인 창의 프레임이 멈춰 있어도 별도 창은 자신의 프레임으로 갱신한다', async () => {
    const host = document.implementation.createHTMLDocument();
    const request = vi.fn(window.requestAnimationFrame.bind(window));
    Object.defineProperty(host, 'defaultView', {
      value: {
        requestAnimationFrame: request,
        cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
      },
    });
    app.open(path, doc(plain));
    const main = (await draw(plain)).el;
    const pop = (await draw(plain, path, 0, host)).el;
    vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(123);
    app.edit(path, doc(config, plain));
    await wait();
    expect(request).toHaveBeenCalled();
    expect(svg(pop)).toContain('font-size="21"');
    expect(svg(main)).not.toContain('font-size="21"');
  });

  it('편집 반영 뒤에도 열린 편집기보다 오래된 저장으로 되돌리지 않는다', async () => {
    app.open(path, doc(def, use));
    const a = (await draw(use)).el;
    app.edit(path, doc('define 카드\nbox 최신', use));
    await wait();
    app.open('다른.md', doc(plain));
    app.modify(path, doc(def, use));
    await wait();
    expect(svg(a)).toContain('최신');
    app.closeEditor(path);
    app.modify(path, doc(def, use));
    await wait();
    expect(svg(a)).toContain('처음');
  });

  it.each([true, false])('정의에서 난 경고는 사용 자리와 독립적으로 옮긴다 (정의가 앞 %s)', async (first) => {
    const broken = 'define 카드\nrows\n  use 없음';
    const [a, b] = first ? [broken, use] : [use, broken];
    app.open(path, doc(a, b));
    const el = (await draw(use)).el;
    const count = stats.engineCalls;
    expect(warning(el)).toContain(first ? '줄 4' : '줄 8');
    app.edit(path, doc(a) + '\n\n문단\n\n' + doc(b));
    await wait();
    resize.get(el)!();
    expect(warning(el)).toContain(first ? '줄 4' : '줄 10');
    expect(stats.engineCalls).toBe(count);
    const split = (await draw(use)).el;
    expect(warning(split)).toContain(first ? '줄 4' : '줄 10');
  });

  it.each(['조각 정리', '화면 교체'])(
    '%s 실패 후에도 다른 자리와 나중에 보인 자리를 갱신한다',
    async (step) => {
      app.open(path, doc(def, use));
      const a = await draw(use);
      const b = await draw(use);
      const c = await draw(use);
      visibility.get(c.el)!(false);
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      const fail = () => {
        throw new Error(step);
      };
      if (step === '조각 정리') vi.spyOn(a.child, 'removeChild').mockImplementationOnce(fail);
      else vi.spyOn(a.el, 'replaceChildren').mockImplementationOnce(fail);
      app.edit(path, doc('define 카드\nmd 최신', use));
      await wait();
      expect(log).toHaveBeenCalled();
      if (step === '화면 교체') expect(a.el.querySelector('pre code')?.textContent).toBe(use + '\n');
      else expect(own(a.el)?.querySelector('.mdv-fragments')?.textContent).toContain('최신');
      expect(own(b.el)?.querySelector('.mdv-fragments')?.textContent).toContain('최신');
      visibility.get(c.el)!(true);
      await wait();
      expect(own(c.el)?.querySelector('.mdv-fragments')?.textContent).toContain('최신');
    },
  );

  it('폭이 생기면 그리고 이름 변경 뒤에도 갱신하며 종료 때 관찰과 예약을 끝낸다', async () => {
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
    expect(resize.size).toBe(1);
    await wait();
    expect(svg(b.el)).toContain('font-size="21"');
    app.edit('새.md', doc(config.replace('21', '22'), plain));
    await wait();
    expect(svg(b.el)).toContain('font-size="22"');
    app.edit('새.md', doc(config, plain));
    plugin.unload();
    await wait(2000);
    expect(visibility.size).toBe(0);
    expect(resize.size).toBe(0);
    expect(svg(b.el)).not.toContain('font-size="21"');
    expect(vi.getTimerCount()).toBe(0);
  });
});

it('분할 화면의 가이드 상태를 분리하고 줄 이동과 정의 변경을 반영한다', async () => {
  const d = 'define 카드\nrows\n  box 내용';
  app.open(path, doc(d, use));
  const a = await draw(use);
  const b = await draw(use);
  const guide = (el: HTMLElement) => own(el)!.querySelector('.mdv-guides')!.shadowRoot!;
  guide(a.el).querySelector('button')!.click();
  const info = () => guide(a.el).querySelector('output')!.textContent;
  expect(info()).toContain('정의 L3 · 사용 L8');
  app.edit(path, '\n' + doc(d, use).replace('\n\n', '\n\n\n'));
  await wait();
  expect(info()).toContain('정의 L4 · 사용 L10');
  app.edit(path, doc(d.replace('내용', '수정'), use));
  await wait();
  expect(info()).toContain('정의 L3 · 사용 L8');
  expect(guide(b.el).querySelector('output')).toBeNull();
  a.child.unload();
  const reopened = await draw(use);
  expect(guide(reopened.el).querySelector('output')).toBeNull();
});

it.each([true, false])(
  '읽기 패널이 원문을 교체해도 가이드를 유지한다 (문서 갱신이 나중에 도착함 %s)',
  async (late) => {
    const pane = document.body.appendChild(document.createElement('div'));
    pane.className = 'markdown-preview-view';
    app.open(path, doc(plain, use));
    if (late) await draw(use);
    const show = (source: string) => draw(source, path, 0, document, pane);
    const before = await show(plain);
    own(before.el)!.querySelector('.mdv-guides')!.shadowRoot!.querySelector('button')!.click();
    before.child.unload();
    before.el.remove();
    if (!late) app.open(path, doc('box 변경', use));
    const after = await show('box 변경');
    const guide = own(after.el)!.querySelector('.mdv-guides')!.shadowRoot!;
    expect(guide.querySelector('button')!.getAttribute('aria-pressed')).toBe('true');
    app.edit(path, doc('box 변경', use));
    await wait();
    expect(guide.querySelector('output')!.textContent).toContain('box L2');
  },
);

it('호스트가 연결된 칸에서 그린 도식을 표시하고 임시 자리를 남기지 않는다', async () => {
  const source = 'md\n  ```mermaid\n  graph TD\n  A-->B\n  ```';
  app.open(path, doc(source));
  const connected: boolean[] = [];
  vi.spyOn(MarkdownRenderer, 'render').mockImplementation(async (_app, _md, el) => {
    connected.push(el.isConnected);
    if (el.isConnected) el.innerHTML = '<div class="mermaid"><svg id="chart"></svg></div>';
  });
  const a = await draw(source);
  await wait();
  expect(connected).toEqual([true]);
  expect(a.el.querySelector('.mdv-view .mermaid svg')?.id).toBe('chart');
  expect(staging()).toBeNull();
});

describe('숨긴 설정과 정의를 Live Preview에서 찾기', () => {
  const setup = 'config\nhide: true\nstyle 이름 {fill: red}';
  const card = '// 안내\ndefine 명함\nhide: yes\nbox $이름';
  const picker = () =>
    document.querySelector<HTMLSelectElement>('select[aria-label="숨긴 MDV 블록 표시 방식"]')!;
  const change = (mode: string) => {
    const select = picker();
    select.value = mode;
    select.dispatchEvent(new Event('change'));
  };
  const place = (el: HTMLElement) => el.querySelector<HTMLElement>('.mdv-hidden-label');
  /** 보이는 숨김 표시의 단추. 자리만 두고 가린 표시는 없는 것으로 본다 */
  const tag = (el: HTMLElement) => {
    const host = place(el);
    return host?.style.visibility === 'hidden' ? undefined : host?.shadowRoot?.querySelector('button');
  };
  const editor = () => ({
    getValue: vi.fn(() => String(app.files.get(path))),
    setCursor: vi.fn(),
    scrollIntoView: vi.fn(),
    focus: vi.fn(),
  });
  let current: ReturnType<typeof editor>;
  let view: MarkdownView;
  beforeEach(() => {
    current = editor();
    view = new MarkdownView(new TFile(path), current);
    document.body.appendChild(view.containerEl);
    vi.spyOn(app.workspace, 'getLeavesOfType').mockReturnValue([{ view }]);
  });
  const pane = (cls = 'markdown-source-view') => view.containerEl.createDiv({ cls });
  const show = (source: string, parent = pane(), line?: number | (() => number | undefined)) =>
    draw(source, path, line, document, parent);

  it('Config는 Label의 설정 줄만 유지한다. 전환으로 그림을 다시 그리지 않는다', async () => {
    app.open(path, doc(setup, card, 'use 명함\n$이름 = 민수'));
    const a = await show(setup);
    const b = await show(card);
    const c = await show('use 명함\n$이름 = 민수');
    const calls = stats.engineCalls;
    expect(picker().value).toBe('config');
    const first = tag(a.el);
    expect(first?.textContent).toBe('config');
    expect(tag(b.el)).toBeUndefined();
    expect(svg(c.el)).toContain('민수');
    change('label');
    expect(tag(a.el)).toBe(first);
    expect(first?.className).toBe('label');
    expect(tag(b.el)?.textContent).toBe('명함');
    expect(tag(b.el)?.title).toBe('define 명함 · 9행');
    expect(tag(c.el)).toBeUndefined();
    change('compact');
    expect(tag(b.el)?.textContent).toBe('define 명함L9');
    change('hover');
    expect(tag(a.el)?.className).toBe('hover');
    expect(tag(b.el)?.className).toBe('hover');
    expect(plugin.runCommand('hidden-blocks-hidden')).toBe(true);
    expect(picker().value).toBe('hidden');
    expect(tag(a.el)).toBeUndefined();
    expect(tag(b.el)).toBeUndefined();
    expect(stats.engineCalls).toBe(calls);
    a.child.unload();
    change('label');
    expect(tag(a.el)).toBeUndefined();
    expect(tag(b.el)).toBeTruthy();
  });

  it('읽기 화면, 삽입된 노트, 경고와 일반 블록에는 표시를 붙이지 않는다', async () => {
    const broken = 'define 경고\nhide: yes\nbox 내용 @wrong';
    app.open(path, doc(setup, broken, plain));
    change('compact');
    const read = await show(setup, pane('markdown-preview-view'));
    const embed = await show(setup, pane().createDiv({ cls: 'markdown-embed' }));
    const error = await show(broken);
    const normal = await show(plain);
    for (const { el } of [read, embed, error, normal]) expect(tag(el)).toBeUndefined();
    expect(warning(error.el)).toBeTruthy();
    expect(svg(normal.el)).toContain('독립');
    expect(own(read.el)?.style.display).toBe('none');
  });

  it('분할한 노트에서 누른 쪽의 편집 전 원문을 다시 확인하고 이동한 줄을 따른다', async () => {
    let text = doc(card);
    app.open(path, text);
    const first = editor();
    current.getValue.mockImplementation(() => text);
    const other = new MarkdownView(new TFile(path), first);
    vi.mocked(app.workspace.getLeavesOfType).mockReturnValue([{ view: other }, { view }]);
    change('compact');
    const { el } = await show(card);
    expect(tag(el)?.title).toBe('define 명함 · 3행');
    text = '제목\n\n' + text;
    app.edit(path, text);
    tag(el)!.click();
    expect(first.setCursor).not.toHaveBeenCalled();
    expect(current.setCursor).toHaveBeenCalledWith({ line: 4, ch: 0 });
    expect(current.focus).toHaveBeenCalledOnce();
    await wait();
    expect(tag(el)?.title).toBe('define 명함 · 5행');
    expect(tag(el)?.textContent).toBe('define 명함L5');
    text = doc(plain);
    tag(el)!.click();
    expect(current.setCursor).toHaveBeenCalledOnce();
    app.edit(path, text);
    await wait();
    expect(tag(el)).toBeUndefined();
  });

  it('같은 원문이 여럿이고 여는 줄을 모르면 임의의 위치를 표시하지 않는다', async () => {
    app.open(path, doc(card, card));
    change('compact');
    const unknown = await show(card);
    expect(tag(unknown.el)).toBeUndefined();
    const first = await show(card, pane(), 0);
    const second = await show(card, pane(), 7);
    expect(tag(first.el)?.title).toBe('define 명함 · 3행');
    expect(tag(second.el)).toBeUndefined();
    expect(warning(second.el)).toBeTruthy();
  });

  it.each(['편집 전', '갱신 대기 중'])(
    '%s에 그린 둘째 정의의 위치가 확인되면 중복 경고를 보인다',
    async (when) => {
      const text = doc(card, card);
      app.open(path, text);
      change('compact');
      let first = 0;
      const a = await show(card, pane(), () => first);
      const edit = () => {
        first = 1;
        app.edit(path, '제목\n' + text);
      };
      if (when === '갱신 대기 중') edit();
      let open: number | undefined = undefined;
      const { el } = await show(card, pane(), () => open);
      expect(tag(el)).toBeUndefined();
      if (when === '편집 전') edit();
      open = 8;
      await wait();
      expect(tag(a.el)?.title).toBe('define 명함 · 4행');
      expect(warning(el)).toContain('MDV4007');
      expect(warning(el)).toContain('줄 11');
      resize.get(el)!();
      expect(tag(el)).toBeUndefined();
    },
  );

  it.each([true, false])(
    '첫째 정의의 위치를 구별할 수 있는지 갱신 때 다시 확인한다 (처음 %s)',
    async (known) => {
      const text = doc(card, card);
      app.open(path, text);
      change('compact');
      let open = known ? 0 : undefined;
      const { el } = await show(card, pane(), () => open);
      expect(tag(el)?.title).toBe(known ? 'define 명함 · 3행' : undefined);
      const calls = stats.engineCalls;
      open = known ? undefined : 1;
      app.edit(path, '제목\n' + text);
      await wait();
      expect(tag(el)?.title).toBe(known ? undefined : 'define 명함 · 4행');
      resize.get(el)!();
      expect(tag(el)?.title).toBe(known ? undefined : 'define 명함 · 4행');
      expect(stats.engineCalls).toBe(calls);
    },
  );

  it('화면 밖에서 둘째 정의로 바뀐 자리는 다시 그리기 전에도 첫째 표시를 쓰지 않는다', async () => {
    const text = doc(card, card);
    app.open(path, text);
    change('label');
    let open = 0;
    const { el } = await show(card, pane(), () => open);
    expect(tag(el)).toBeTruthy();
    visibility.get(el)!(false);
    open = 8;
    app.edit(path, '제목\n' + text);
    await wait();
    resize.get(el)!();
    expect(tag(el)).toBeUndefined();
    visibility.get(el)!(true);
    await wait();
    expect(warning(el)).toContain('MDV4007');
    expect(tag(el)).toBeUndefined();
  });

  describe('입력 대기 중에 그린 정의가 다음 편집으로 둘째가 되면 옛 표시를 바로 없앤다 (PR #39 리뷰)', () => {
    // 가짜 앱의 edit()는 파일을 바꾸지 않으므로 편집기가 마지막 편집 글을 돌려주게 한다
    let latest = '';
    const edit = (text: string) => {
      latest = text;
      app.edit(path, text);
    };
    beforeEach(() => {
      latest = '';
      current.getValue.mockImplementation(() => latest || String(app.files.get(path)));
      change('compact');
    });

    it('보이는 자리: 다시 그리는 동안에도 옛 위치를 표시하거나 이동하지 않는다', async () => {
      const memo = '// 안내\ndefine 명함\nhide: yes\nmd 느림';
      app.open(path, doc(plain));
      await show(plain, pane(), 0);
      edit(doc(memo, plain));
      let open = 0;
      const { el } = await show(memo, pane(), () => open);
      await wait(50);
      let release!: () => void;
      const slow = new Promise<void>((resolve) => {
        release = resolve;
      });
      const render = MarkdownRenderer.render;
      vi.spyOn(MarkdownRenderer, 'render').mockImplementation(async (...args) => {
        if (args[1].includes('느림')) await slow;
        return render(...args);
      });
      edit(doc(memo, memo, plain));
      open = 7;
      await wait();
      expect(tag(el)).toBeUndefined();
      resize.get(el)!();
      expect(tag(el)).toBeUndefined();
      release();
      await wait();
      expect(warning(el)).toContain('MDV4007');
      expect(tag(el)).toBeUndefined();
    });

    it('화면 밖 자리: 줄이 바뀐 둘째 위치에 표시를 붙이지 않는다', async () => {
      const text = doc(card, card);
      app.open(path, text);
      await show(card, pane(), 0);
      await show(card, pane(), 7);
      edit('제목\n' + text);
      let open = 1;
      const { el } = await show(card, pane(), () => open);
      visibility.get(el)!(false);
      await wait(50);
      edit('제목\n둘째 줄\n' + text);
      open = 9;
      await wait();
      expect(tag(el)).toBeUndefined();
      resize.get(el)!();
      expect(tag(el)).toBeUndefined();
      visibility.get(el)!(true);
      await wait();
      expect(warning(el)).toContain('MDV4007');
      expect(tag(el)).toBeUndefined();
    });
  });

  // 처음 그림은 그대로 두고, 그 뒤의 '느림' 조각 그리기만 붙잡는다
  const hold = () => {
    let release!: () => void;
    const slow = new Promise<void>((resolve) => {
      release = resolve;
    });
    const render = MarkdownRenderer.render;
    vi.spyOn(MarkdownRenderer, 'render').mockImplementation(async (...args) => {
      if (args[1].includes('느림')) await slow;
      return render(...args);
    });
    return () => release();
  };

  describe('짝지은 선언의 중복 여부가 편집으로 바뀌면 다시 그리기 전에도 표시를 맞춘다 (이슈 #57)', () => {
    const memo = '// 안내\ndefine 명함\nhide: yes\nmd 느림';
    const insert = async (before: string) => {
      app.open(path, doc(memo));
      change('compact');
      let open = 0;
      const { el } = await show(memo, pane(), () => open);
      await wait();
      const first = tag(el);
      expect(first?.title).toBe('define 명함 · 3행');
      const release = hold();
      const text = doc(before, memo);
      current.getValue.mockReturnValue(text);
      open = 6;
      app.edit(path, text);
      await wait();
      return { el, first, release };
    };

    it('같은 이름의 정의를 앞에 넣으면 느린 조각을 기다리는 동안에도 옛 표시를 없앤다', async () => {
      const { el, release } = await insert('define 명함\nhide: yes\nbox 새것');
      expect(tag(el)).toBeUndefined();
      resize.get(el)!();
      expect(tag(el)).toBeUndefined();
      release();
      await wait();
      expect(warning(el)).toContain('MDV4007');
      expect(tag(el)).toBeUndefined();
    });

    it('다른 이름의 정의를 앞에 넣으면 표시를 그대로 두고 줄 번호만 바로 옮긴다', async () => {
      const { el, first, release } = await insert('define 다른것\nhide: yes\nbox 새것');
      expect(tag(el)).toBe(first);
      expect(tag(el)?.title).toBe('define 명함 · 9행');
      release();
      await wait();
      expect(warning(el)).toBeUndefined();
      expect(tag(el)?.title).toBe('define 명함 · 9행');
    });

    it.each([
      ['앞', true],
      ['뒤', false],
    ])('화면 밖의 숨긴 설정 %s에 설정을 넣으면 첫 설정일 때만 표시를 둔다', async (_, before) => {
      app.open(path, doc(setup));
      change('compact');
      let open = 0;
      const { el } = await show(setup, pane(), () => open);
      await wait();
      const first = tag(el);
      expect(first).toBeTruthy();
      visibility.get(el)!(false);
      const extra = 'config\nhide: true\nstyle 다른 {fill: blue}';
      const text = before ? doc(extra, setup) : doc(setup, extra);
      current.getValue.mockReturnValue(text);
      open = before ? 6 : 0;
      app.edit(path, text);
      await wait();
      if (before) expect(tag(el)).toBeUndefined();
      else expect(tag(el)).toBe(first);
      visibility.get(el)!(true);
      await wait();
      if (before) {
        expect(warning(el)).toContain('MDV4012');
        expect(tag(el)).toBeUndefined();
      } else {
        expect(warning(el)).toBeUndefined();
        expect(tag(el)).toBeTruthy();
      }
    });

    // 같은 원문이 여럿인지는 지난 그림의 블록 목록이 아니라 지금 문서로 판단한다 (PR #62 리뷰)
    const reopen = async (before: string[], after: string[]) => {
      app.open(path, doc(...before));
      change('compact');
      let open: number | undefined = 0;
      const { el } = await show(memo, pane(), () => open);
      await wait();
      const first = tag(el);
      expect(first?.title).toBe('define 명함 · 3행');
      const release = hold();
      const text = '제목\n' + doc(...after);
      current.getValue.mockReturnValue(text);
      open = undefined;
      app.edit(path, text);
      await wait();
      return { el, first, release };
    };

    it('같은 원문의 정의가 하나 더 생기고 여는 줄을 모르면 기다리는 동안에도 위치를 보이지 않는다', async () => {
      const { el, release } = await reopen([memo], [memo, memo]);
      expect(tag(el)).toBeUndefined();
      resize.get(el)!();
      expect(tag(el)).toBeUndefined();
      release();
      await wait();
      expect(tag(el)).toBeUndefined();
    });

    it('같은 원문의 정의가 하나로 줄면 여는 줄을 몰라도 남은 표시의 줄 번호를 바로 옮긴다', async () => {
      const { el, first, release } = await reopen([memo, memo], [memo]);
      expect(tag(el)).toBe(first);
      expect(tag(el)?.title).toBe('define 명함 · 4행');
      resize.get(el)!();
      expect(tag(el)?.title).toBe('define 명함 · 4행');
      release();
      await wait();
      expect(tag(el)?.title).toBe('define 명함 · 4행');
    });

    it('내용이 바뀐 정의의 옛 경고는 기다리는 동안 그 정의의 새 위치로 옮기지 않는다', async () => {
      // 옛 정의는 6행에서 시작하고 경고는 12행이다. 새 정의는 10행에서 시작하고 문서는 12줄이다
      app.open(path, doc(use, 'define 카드\nrows\n\n\n\n\n  use 없음'));
      const { el } = await show(use);
      await wait();
      expect(warning(el)).toContain('줄 12');
      const release = hold();
      const text = doc(use, plain, 'define 카드\nmd 느림');
      current.getValue.mockReturnValue(text);
      app.edit(path, text);
      await wait();
      expect(warning(el)).toContain('줄 12');
      resize.get(el)!();
      expect(warning(el)).toContain('줄 12');
      release();
      await wait();
      expect(warning(el)).toBeUndefined();
    });
  });

  describe('숨긴 정의가 기대는 정의나 설정이 바뀌면 다시 그리기 전에도 옛 표시를 가린다 (이슈 #63)', () => {
    const part = 'define 부품\nbox 가';
    const memo = '// 안내\ndefine 명함\nhide: yes\nmd 느림\nuse 부품';
    const other = 'define 기타\nbox 나';
    const settings = 'config\nfont-size: 21';
    // memo 앞의 블록은 모두 두 줄이라 하나마다 다섯 줄(울타리 둘, 본문 둘, 빈 줄)이다
    const edit = async (before: string[], after: string[]) => {
      app.open(path, doc(...before));
      change('compact');
      let open = before.indexOf(memo) * 5;
      const { el } = await show(memo, pane(), () => open);
      await wait();
      const first = tag(el);
      const host = place(el);
      expect(first?.title).toBe(`define 명함 · ${open + 3}행`);
      const release = hold();
      const text = doc(...after);
      current.getValue.mockReturnValue(text);
      open = after.indexOf(memo) * 5;
      app.edit(path, text);
      await wait();
      return { el, first, host, release, title: `define 명함 · ${open + 3}행` };
    };

    // 경고가 생기는지는 다시 그려 봐야 안다(측정 크기에 달린 경고가 있다). 그래서 기대는 것이 바뀌면
    // 경고가 없을 편집에서도 다시 그릴 때까지 표시를 가린다. 떼어 내면 그 높이만큼 아래 글이 튀므로 자리는 둔다
    it.each<[string, string[], string[], string?]>([
      ['이름이 바뀌어 경고가 생김', [part, memo], ['define 부품2\nbox 가', memo], 'MDV4020'],
      [
        '간접으로 기대는 정의의 이름이 바뀜',
        ['define 나사\nbox 가', 'define 부품\nuse 나사', memo],
        ['define 나사2\nbox 가', 'define 부품\nuse 나사', memo],
        'MDV4020',
      ],
      ['기대는 정의의 내용만 바뀜', [part, memo], ['define 부품\nbox 나', memo]],
      ['기대는 정의 앞에 같은 이름의 정의를 넣음', [part, memo], ['define 부품\nbox 다른것', part, memo]],
      ['설정을 처음 넣음', [part, memo], [settings, part, memo]],
      ['기대던 설정을 고침', [settings, part, memo], ['config\nfont-size: 22', part, memo]],
    ])('%s: 기다리는 동안 자리는 두고 표시를 가린다', async (_, before, after, code) => {
      const { el, host, release, title } = await edit(before, after);
      expect(tag(el)).toBeUndefined();
      expect(place(el)).toBe(host);
      resize.get(el)!();
      expect(tag(el)).toBeUndefined();
      expect(place(el)).toBe(host);
      release();
      await wait();
      if (code) {
        expect(warning(el)).toContain(code);
        expect(place(el)).toBeNull();
      } else {
        expect(warning(el)).toBeUndefined();
        expect(tag(el)?.title).toBe(title);
      }
    });

    it('가린 동안 표시 방식을 바꿔도 옛 표시가 다시 보이지 않는다', async () => {
      const { el, release, title } = await edit([part, memo], ['define 부품\nbox 나', memo]);
      change('config');
      expect(place(el)).toBeNull();
      change('label');
      expect(place(el)).toBeTruthy();
      expect(tag(el)).toBeUndefined();
      release();
      await wait();
      expect(tag(el)?.title).toBe(title);
      expect(tag(el)?.className).toBe('label');
    });

    it.each([
      ['관련 없는 정의를 앞에 넣음', [part, memo], [other, part, memo]],
      ['관련 없는 정의를 뒤에서 고침', [part, memo, other], [part, memo, 'define 기타\nbox 다']],
      ['기대는 정의를 뒤로 옮김', [part, memo], [memo, part]],
      [
        '쓰이지 않는 둘째 설정을 고침',
        [settings, part, memo, 'config\nfont-size: 30'],
        [settings, part, memo, 'config\nfont-size: 31'],
      ],
      // 원문이 같으면 어느 사본에 기대도 결과가 같다
      ['기대는 정의를 지웠지만 같은 사본이 남음', [part, other, part, memo], [other, part, memo]],
      ['기대는 설정을 지웠지만 같은 사본이 남음', [settings, part, settings, memo], [part, settings, memo]],
    ])('%s: 표시를 그대로 두고 줄 번호만 맞춘다', async (_, before, after) => {
      const { el, first, release, title } = await edit(before, after);
      expect(tag(el)).toBe(first);
      expect(tag(el)?.title).toBe(title);
      resize.get(el)!();
      expect(tag(el)?.title).toBe(title);
      release();
      await wait();
      expect(warning(el)).toBeUndefined();
      expect(tag(el)?.title).toBe(title);
    });
  });

  it.each([7, undefined])(
    '같은 블록을 앞에 넣은 직후 클릭한 자리의 여는 줄을 확인한다 (%s)',
    async (line) => {
      app.open(path, doc(card));
      change('compact');
      let open: number | undefined = 0;
      const { el } = await show(card, pane(), () => open);
      const text = doc(card, card);
      current.getValue.mockReturnValue(text);
      open = line;
      app.edit(path, text);
      tag(el)!.click();
      if (line === undefined) expect(current.setCursor).not.toHaveBeenCalled();
      else expect(current.setCursor).toHaveBeenCalledWith({ line: 9, ch: 0 });
      await wait();
      expect(tag(el)).toBeUndefined();
    },
  );

  it('새 정의의 Markdown을 기다리는 동안 이전 표시를 없애고 옛 위치로 이동하지 않는다', async () => {
    app.open(path, doc(card));
    change('compact');
    const { el } = await show(card);
    const old = tag(el)!;
    expect(old.title).toBe('define 명함 · 3행');
    let finish!: () => void;
    vi.spyOn(MarkdownRenderer, 'render').mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const text = doc('define 새카드\nhide: yes\nmd 느림');
    current.getValue.mockReturnValue(text);
    app.edit(path, text);
    await wait();
    old.click();
    expect(current.setCursor).not.toHaveBeenCalled();
    expect(tag(el)).toBeUndefined();
    resize.get(el)!();
    change('label');
    expect(tag(el)).toBeUndefined();
    finish();
    await wait();
    expect(tag(el)?.title).toBe('define 새카드 · 2행');
    tag(el)!.click();
    expect(current.setCursor).toHaveBeenCalledWith({ line: 1, ch: 0 });
  });

  it('늦게 발생한 이미지 오류로 경고를 그리면 숨김 표시도 구독도 남지 않는다', async () => {
    const source = 'define 그림\nhide: yes\nimage ./none.png';
    app.open(path, doc(source));
    change('label');
    const image = document.createElement('img');
    image.src = './none.png';
    const copies = vi.spyOn(image, 'cloneNode');
    vi.spyOn(MarkdownRenderer, 'render').mockImplementation(async (_, _md, el) => {
      el.appendChild(image);
    });
    const { el } = await show(source);
    expect(tag(el)?.title).toBe('define 그림 · 2행');
    const copy = copies.mock.results[0]!.value as HTMLImageElement;
    copy.dispatchEvent(new Event('error'));
    await wait();
    expect(warning(el)).toContain('MDV5005');
    resize.get(el)!();
    expect(tag(el)).toBeUndefined();
    change('hidden');
    change('compact');
    expect(tag(el)).toBeUndefined();
  });

  it('작업 공간의 편집기에 속하지 않는 자리에는 이동 단추를 붙이지 않는다', async () => {
    app.open(path, doc(setup));
    const outside = document.body.createDiv({ cls: 'markdown-source-view' });
    const { el } = await show(setup, outside);
    expect(tag(el)).toBeUndefined();
  });

  it('편집기가 새 정의를 문서보다 먼저 그려도 위치를 찾은 뒤에 표시한다', async () => {
    app.open(path, doc(plain));
    change('compact');
    const { el } = await show(card);
    expect(tag(el)).toBeUndefined();
    app.edit(path, doc(plain, card));
    await wait();
    expect(tag(el)?.title).toBe('define 명함 · 7행');
  });

  it('보관소 설정을 읽거나 쓰지 못해도 기본값에서 시작해 표시를 전환한다', async () => {
    plugin.unload();
    const unavailable = () => {
      throw new Error('저장소 접근 실패');
    };
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(app, 'loadLocalStorage').mockImplementation(unavailable);
    vi.spyOn(app, 'saveLocalStorage').mockImplementation(unavailable);
    plugin = new MdvPlugin(app as never, {} as never) as unknown as Plugin;
    plugin.onload();
    expect(picker().value).toBe('config');
    app.open(path, doc(card));
    const { el } = await show(card);
    expect(tag(el)).toBeUndefined();
    expect(plugin.runCommand('hidden-blocks-label')).toBe(true);
    expect(tag(el)?.textContent).toBe('명함');
  });

  it('보관소의 표시 방식을 복원하고 모바일에서는 명령만 등록한다', async () => {
    change('compact');
    plugin.unload();
    plugin = new MdvPlugin(app as never, {} as never) as unknown as Plugin;
    plugin.onload();
    expect(picker().value).toBe('compact');
    plugin.unload();
    Platform.isMobile = true;
    try {
      plugin = new MdvPlugin(app as never, {} as never) as unknown as Plugin;
      plugin.onload();
      expect(picker()).toBeNull();
      app.open(path, doc(card));
      const { el } = await show(card);
      expect(tag(el)?.className).toBe('compact');
      expect(plugin.runCommand('hidden-blocks-label')).toBe(true);
      expect(tag(el)?.className).toBe('label');
    } finally {
      Platform.isMobile = false;
    }
  });
});
