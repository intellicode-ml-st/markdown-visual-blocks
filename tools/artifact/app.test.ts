// @vitest-environment happy-dom
// @vitest-environment-options {"url": "https://example.test/"}
import { afterEach, describe, expect, it, vi } from 'vitest';
import { startApp } from './app.ts';
import { type PageParts, THEME_SCRIPT, composePage, examplesOf } from './compose.mts';
import { fenced } from './fences.mts';
import type { HeroCase } from './intro.mts';
import { IDS, PAGES, STORE_KEY } from './ids.mts';

/** 가이드 빌드가 만드는 블록 자리와 같은 꼴 */
const BLOCK =
  '<div class="mdv-block" data-mdv-id="b1" data-mdv-line="1" data-mdv-source="box 가">' +
  '<div class="mdv-source"><pre><code>box 가</code></pre></div><div class="mdv-fragments" hidden></div></div>';

/** 소개 쪽의 예시 블록 (가이드의 블록과 id 가 다르다) */
const introBlock = (id: string, source: string): string =>
  BLOCK.replace('data-mdv-id="b1"', `data-mdv-id="${id}"`).replaceAll('box 가', source);
/** 소개 문구에 판의 그림을 채워 그린 꼴: 첫 그림, 갤러리 칸 하나, 전/후 짝 */
const INTRO =
  '<h1>이름</h1><p>한 줄</p>' +
  `<h2>첫 그림</h2><h3>한 장</h3>${introBlock('i1', 'box 첫 그림')}` +
  `<h2>무엇을 그릴 수 있나</h2><h3>흐름</h3>${introBlock('i2', 'box 흐름')}` +
  '<h2>전과 후</h2><p><strong>전</strong>: 가</p><pre><code>x</code></pre>' +
  `<p><strong>후</strong>: 나</p>${introBlock('i3', 'box 후')}`;

const PARTS: PageParts = {
  tag: '0.1.0-rc.1',
  banner: '',
  style: '',
  intro: { body: INTRO, headings: [] },
  readme: { body: '<h1>이름</h1>', headings: [] },
  syntax: { body: `<h2 id="h-2">가</h2>${BLOCK}`, headings: [{ level: 2, text: '가', id: 'h-2' }] },
  usage: { body: '<h2 id="h-1">쓰기</h2>', headings: [{ level: 2, text: '쓰기', id: 'h-1' }] },
  examples: [{ label: '첫 예제', source: 'box 첫' }],
  heroCases: [],
  script: '',
  licenseText: '',
  noticeText: '',
};

let stop: (() => void) | undefined;
let writes: string[] = [];

function clipboard(value: unknown): void {
  Object.defineProperty(window.navigator, 'clipboard', { value, configurable: true });
}
/** 글을 받아 적는 클립보드 */
function recordingClipboard(): void {
  writes = [];
  clipboard({ writeText: async (text: string) => void writes.push(text) });
}

function start(hash = '', parts: PageParts = PARTS): void {
  history.replaceState(null, '', `/${hash ? `#${hash}` : ''}`);
  document.body.innerHTML = /<body>([\s\S]*)<\/body>/.exec(composePage(parts))?.[1] ?? '';
  stop = startApp(document);
}
function go(hash: string): void {
  history.replaceState(null, '', `/#${hash}`);
  window.dispatchEvent(new Event('hashchange'));
}
const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const visible = (): string[] => PAGES.filter((page) => !$(page).hidden);
const status = (): string => $(IDS.status).textContent ?? '';
const input = (): HTMLTextAreaElement => $<HTMLTextAreaElement>(IDS.input);
function type(text: string): void {
  input().value = text;
  input().dispatchEvent(new Event('input'));
}
function pick(index: number): void {
  const picker = $<HTMLSelectElement>(IDS.picker);
  picker.value = String(index);
  picker.dispatchEvent(new Event('change'));
}
/** 플레이그라운드에서 맨 바깥 블록의 원문 (끝 줄바꿈 없이) */
const topSource = (): string =>
  ($(IDS.output).querySelector<HTMLElement>('.mdv-block')?.dataset.mdvSource ?? '').replace(/\n$/, '');
/** 그 칸 바로 아래 요소들의 class */
const topLevel = (box: HTMLElement): string[] => [...box.children].map((el) => el.className);
/** md 본문에 mdv 울타리를 적은 블록 하나. 닫는 울타리 뒤의 last 도 그 블록의 본문이다 */
const MD_BODY = 'md\n  ```mdv\n  box 하나\n  ```\n  last';

afterEach(() => {
  stop?.();
  stop = undefined;
  vi.useRealTimers();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('쪽 고르기', () => {
  it('주소가 없으면 소개', () => {
    start();
    expect(visible()).toEqual(['intro']);
    expect(document.querySelector('a.tab[href="#intro"]')?.getAttribute('aria-current')).toBe('page');
    expect(document.querySelector('a.tab[href="#playground"]')?.hasAttribute('aria-current')).toBe(false);
  });

  it('#syntax 이면 문법 쪽만', () => {
    start('syntax');
    expect(visible()).toEqual(['syntax']);
    expect(document.querySelector('a.tab[href="#syntax"]')?.getAttribute('aria-current')).toBe('page');
  });

  it('다른 쪽으로 가면 앞 쪽의 스크롤 위치가 아니라 맨 위에서 시작한다', () => {
    start('syntax');
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    go('usage');
    expect(visible()).toEqual(['usage']);
    expect(scrollTo).toHaveBeenLastCalledWith(0, 0);
  });

  it('#syntax-h-2 이면 그 제목이 든 문법 쪽', () => {
    start();
    go('syntax-h-2');
    expect(visible()).toEqual(['syntax']);
  });

  it('모르는 주소는 소개', () => {
    for (const hash of ['', 'nope', '%E0%A4%A']) {
      start('usage');
      go(hash);
      expect(visible(), hash).toEqual(['intro']);
      stop?.();
    }
  });
});

describe('그리기', () => {
  it('첫 예제 그림의 경로를 입력 칸에 남기고 출력에는 판에 든 그림을 넣는다', () => {
    const source = 'image ../../examples/assets/fig-a.png';
    const sample = 'data:image/png;base64,iVBORw0KGgo=';
    vi.stubGlobal('GUIDE_SAMPLE_PNG', sample);
    start('playground', { ...PARTS, examples: [{ label: '그림', source }] });
    expect(input().value).toBe(source);
    expect($(IDS.output).querySelector('img')?.getAttribute('src')).toBe(sample);
  });

  it('숨긴 쪽은 그리지 않고, 보일 때 그린다', () => {
    start();
    expect($('syntax').querySelector('.mdv-view')).toBeNull();
    go('syntax');
    expect($('syntax').querySelector('.mdv-view')).not.toBeNull();
  });

  it('처음 보이는 소개 쪽의 예시도 그리고, 자기 단추가 없는 블록(전/후의 후)에만 직접 고쳐 보기를 붙인다', () => {
    start();
    expect($('intro').querySelectorAll('.mdv-view')).toHaveLength(3);
    const tries = [...$('intro').querySelectorAll('.try')];
    expect(tries.map((t) => t.closest<HTMLElement>('.mdv-block')?.dataset.mdvId)).toEqual(['i3']);
  });

  it('갤러리 칸을 누르면 그 예시를 플레이그라운드에서 연다', () => {
    start();
    ($('intro').querySelector('.card .fig-body') as HTMLElement).click();
    expect(input().value).toBe('box 흐름');
    expect(location.hash).toBe('#playground');
    expect(visible()).toEqual(['playground']);
  });

  it('갤러리 칸의 원문이 md 본문에 울타리를 적은 블록이어도 그 블록 하나로 연다', () => {
    const body = INTRO.replace(introBlock('i2', 'box 흐름'), introBlock('i2', MD_BODY));
    start('', { ...PARTS, intro: { body, headings: [] } });
    ($('intro').querySelector('.card .fig-body') as HTMLElement).click();
    expect(input().value).toBe(fenced(MD_BODY));
    expect(topSource()).toBe(MD_BODY);
    // last 는 블록 안(md 본문의 그림)에만 있고 블록 밖 문단으로 나오지 않는다
    expect(topLevel($(IDS.output))).toEqual(['mdv-block']);
  });

  it('첫 그림의 직접 고쳐 보기는 그 예시를 플레이그라운드에서 연다', () => {
    start();
    ($('intro').querySelector('.hero [data-act="open"]') as HTMLElement).click();
    expect(input().value).toBe('box 첫 그림');
    expect(visible()).toEqual(['playground']);
  });

  it('첫 그림의 원문 보기는 원문을 펼치고 다시 접는다', () => {
    start();
    const fig = $('intro').querySelector('.hero .fig') as HTMLElement;
    const button = fig.querySelector('[data-act="source"]') as HTMLElement;
    button.click();
    expect(fig.classList.contains('show-source')).toBe(true);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(button.textContent).toBe('원문 접기');
    button.click();
    expect(fig.classList.contains('show-source')).toBe(false);
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.textContent).toBe('원문 보기');
    expect(visible()).toEqual(['intro']);
  });

  it('직접 고쳐 보기: 같은 페이지 안에서 플레이그라운드로 그 예제를 연다', () => {
    start('syntax');
    expect($('syntax').querySelectorAll('.try')).toHaveLength(1);
    ($('syntax').querySelector('.try') as HTMLElement).click();
    expect(input().value).toBe('box 가');
    expect(location.hash).toBe('#playground');
    expect(visible()).toEqual(['playground']);
    go('syntax');
    expect($('syntax').querySelectorAll('.try')).toHaveLength(1);
  });
});

describe('양식 예제', () => {
  const DEFINE = 'define 회의록\nrows\n  box $제목';
  const USE = 'use 회의록\n$제목 = 주간';
  const MARKDOWN = `## 양식\n\`\`\`mdv\n${DEFINE}\n\`\`\`\n\n\`\`\`mdv\n${USE}\n\`\`\`\n`;
  /** 가이드 빌드처럼 원문은 줄바꿈으로 끝난다 */
  const block = (id: string, source: string): string =>
    BLOCK.replace('data-mdv-id="b1"', `data-mdv-id="${id}"`)
      .replace('data-mdv-source="box 가"', `data-mdv-source="${source}\n"`)
      .replace('<code>box 가</code>', `<code>${source}</code>`);
  const parts: PageParts = {
    ...PARTS,
    examples: examplesOf(MARKDOWN),
    syntax: {
      body: `<h2 id="h-2">양식</h2>${block('b1', DEFINE)}${block('b2', USE)}`,
      headings: [{ level: 2, text: '양식', id: 'h-2' }],
    },
  };

  it('직접 고쳐 보기와 예제 목록이 정의 블록까지 담은 같은 문서를 연다', () => {
    start('syntax', parts);
    ($('syntax').querySelectorAll<HTMLElement>('.try')[1] as HTMLElement).click();
    const opened = input().value;
    expect(opened).toContain(DEFINE);
    expect(opened).toContain(USE);
    expect(status()).toContain('Markdown 문서로 읽었습니다');
    const picker = $<HTMLSelectElement>(IDS.picker);
    picker.value = '1';
    picker.dispatchEvent(new Event('change'));
    expect(input().value).toBe(opened);
  });
});

describe('첫 그림 되풀이', () => {
  const CASES: HeroCase[] = [
    { name: '첫째', steps: ['ratio: 16:9\nbox 가', 'ratio: 16:9\nbox 가\nbox 나'] },
    { name: '둘째', steps: ['box 다'] },
  ];
  const finalOf = (c: HeroCase): string => c.steps[c.steps.length - 1] ?? '';
  const parts = (cases: HeroCase[]): PageParts => ({
    ...PARTS,
    heroCases: cases,
    intro: {
      body: INTRO.replace(introBlock('i1', 'box 첫 그림'), introBlock('i1', finalOf(cases[0] as HeroCase))),
      headings: [],
    },
  });
  const fig = (): HTMLElement => $('intro').querySelector('.hero .fig.typing') as HTMLElement;
  const editor = (): string => fig().querySelector('.editor code')?.textContent ?? '';
  const drawn = (): string =>
    (fig().querySelector<HTMLElement>('.preview .mdv-block')?.dataset.mdvSource ?? '').replace(/\n$/, '');
  const button = (act: string): HTMLButtonElement =>
    fig().querySelector(`[data-act="${act}"]`) as HTMLButtonElement;
  const chips = (): HTMLButtonElement[] => [...fig().querySelectorAll<HTMLButtonElement>('.cases button')];
  const about = (): string => fig().querySelector('.fig-about')?.textContent ?? '';
  /** 화면 관찰이 없는 곳: 소개 쪽이 보이면 곧바로 친다 */
  function startTyping(cases: HeroCase[] = CASES, hash = ''): void {
    vi.useFakeTimers();
    vi.stubGlobal('IntersectionObserver', undefined);
    start(hash, parts(cases));
  }
  /** 사례 하나를 다 칠 만큼 30ms 씩 나아가며 미리보기에 경고 칸이 있었는지 본다 */
  function sawWarnings(ms: number): boolean {
    let seen = false;
    for (let t = 0; t < ms; t += 30) {
      vi.advanceTimersByTime(30);
      if (fig().querySelector('.preview .mdv-warnings')) seen = true;
    }
    return seen;
  }

  it('사례 단추를 이름대로 채우고 첫 사례가 눌려 있으며, 캡션은 지금 사례', () => {
    startTyping();
    expect(chips().map((b) => b.textContent)).toEqual(['첫째', '둘째']);
    expect(chips().map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
    expect(about()).toBe('첫째 · 원문 3줄');
    expect(button('pause').hidden).toBe(false);
    expect(fig().querySelector<HTMLElement>('.fig-tag')?.hidden).toBe(false);
  });

  it('단계 끝 전에도 미리보기가 바뀐다 (글자마다 그리기)', () => {
    const long = 'box 가나다라마바사아자차카타파하';
    startTyping([{ name: '글자', steps: [long] }]);
    vi.advanceTimersByTime(250);
    expect(drawn()).toMatch(/^box 가/);
    expect(drawn()).not.toBe(long);
  });

  it('쓰다 만 순간의 경고 칸은 보이지 않는다 (같은 글이 플레이그라운드에서는 경고가 난다)', () => {
    startTyping([{ name: '속성', steps: ['box 가 {fill: lightblue}'] }]);
    expect(sawWarnings(900)).toBe(false);
    // 이 시험이 헛돌지 않게: 치는 도중의 글은 실제로 경고가 난다
    go('playground');
    type('box 가 {fill: l');
    vi.advanceTimersByTime(200);
    expect($(IDS.output).querySelector('.mdv-warnings')).not.toBeNull();
  });

  it('md 본문에 울타리를 적은 사례도 블록 하나로 그리고, 직접 고쳐 보기는 그 블록 하나를 연다', () => {
    startTyping([{ name: '본문', steps: [MD_BODY] }]);
    let seen = false;
    for (let t = 0; t < 6000 && !seen; t += 30) {
      vi.advanceTimersByTime(30);
      seen = drawn() === MD_BODY;
    }
    expect(seen).toBe(true);
    expect(topLevel(fig().querySelector('.preview .fit') as HTMLElement)).toEqual(['mdv-block']);
    button('open').click();
    expect(input().value).toBe(fenced(MD_BODY));
    expect(topSource()).toBe(MD_BODY);
  });

  it('끝 원문에 경고가 있으면 사례 끝에서는 그 그림을 둔다', () => {
    // 첫 사례(경고 없음)로 미리 채운 그림과 구별되게, 둘째 사례 끝에서 경고 난 끝 그림이 그려지는지 본다
    startTyping([
      { name: '보통', steps: ['box 가'] },
      { name: '모름', steps: ['zzz 가'] },
    ]);
    vi.advanceTimersByTime(150 + 3000 + 250);
    expect(editor()).toBe('zzz 가');
    expect(drawn()).toBe('zzz 가');
    expect(fig().querySelector('.preview .mdv-warnings')).not.toBeNull();
  });

  it('일시 정지를 누르면 멈추고, 다시 누르면 잇는다', () => {
    startTyping();
    vi.advanceTimersByTime(90);
    button('pause').click();
    expect(button('pause').textContent).toBe('재생');
    // 글이 바뀌는 단추에 눌림 상태까지 두면 화면 읽기에서 '재생, 눌림' 으로 읽힌다
    expect(button('pause').hasAttribute('aria-pressed')).toBe(false);
    const held = editor();
    vi.advanceTimersByTime(1000);
    expect(editor()).toBe(held);
    button('pause').click();
    expect(button('pause').textContent).toBe('일시 정지');
    vi.advanceTimersByTime(3000);
    expect(editor()).toBe(finalOf(CASES[0] as HeroCase));
  });

  it('치는 중 사례 단추를 누르면 그 사례를 빈 편집기에서 친다', () => {
    startTyping();
    vi.advanceTimersByTime(90);
    (chips()[1] as HTMLButtonElement).click();
    expect(editor()).toBe('');
    expect(about()).toBe('둘째 · 원문 1줄');
    expect(chips().map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
    vi.advanceTimersByTime(200);
    expect(editor()).toBe('box 다');
  });

  it('멈춘 중 사례 단추를 누르면 그 사례의 끝 그림만 두고 멈춘 채로', () => {
    startTyping();
    vi.advanceTimersByTime(90);
    button('pause').click();
    (chips()[1] as HTMLButtonElement).click();
    expect(editor()).toBe('box 다');
    expect(drawn()).toBe('box 다');
    vi.advanceTimersByTime(5000);
    expect(editor()).toBe('box 다');
    expect(button('pause').textContent).toBe('재생');
  });

  it('치는 중 직접 고쳐 보기는 지금 사례의 끝 원문을 연다', () => {
    startTyping();
    vi.advanceTimersByTime(90);
    (chips()[1] as HTMLButtonElement).click();
    vi.advanceTimersByTime(30);
    button('open').click();
    expect(input().value).toBe('box 다');
    expect(visible()).toEqual(['playground']);
  });

  it('다른 쪽에 가면 멈추고, 돌아오면 지금 사례를 처음부터 친다', () => {
    startTyping();
    vi.advanceTimersByTime(90);
    go('syntax');
    expect(editor()).toBe(finalOf(CASES[0] as HeroCase));
    vi.advanceTimersByTime(5000);
    expect(editor()).toBe(finalOf(CASES[0] as HeroCase));
    go('intro');
    expect(editor()).toBe('');
    vi.advanceTimersByTime(90);
    expect(editor()).not.toBe('');
  });

  it('멈춰 둔 채 다른 쪽에 갔다 오면 저절로 다시 돌지 않는다', () => {
    startTyping();
    vi.advanceTimersByTime(90);
    button('pause').click();
    go('syntax');
    go('intro');
    const held = editor();
    vi.advanceTimersByTime(5000);
    expect(editor()).toBe(held);
    expect(button('pause').textContent).toBe('재생');
  });

  it('멈춰 둔 채 다른 쪽에 다녀오거나 탭이 가려져도 멈춘 순간이 그대로이고, 재생하면 그 자리부터 잇는다', () => {
    startTyping();
    vi.advanceTimersByTime(90);
    button('pause').click();
    const held = editor();
    const heldDrawn = drawn();
    expect(held).not.toBe('');
    go('syntax');
    expect(editor()).toBe(held);
    go('intro');
    expect(editor()).toBe(held);
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(editor()).toBe(held);
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(editor()).toBe(held);
    expect(drawn()).toBe(heldDrawn);
    button('pause').click();
    vi.advanceTimersByTime(30);
    expect(editor().startsWith(held)).toBe(true);
    expect(editor().length).toBe(held.length + 1);
  });

  it('브라우저 탭이 가려지면 멈추고, 다시 보이면 지금 사례를 처음부터 친다', () => {
    startTyping();
    vi.advanceTimersByTime(90);
    const state = (value: string): void => {
      Object.defineProperty(document, 'visibilityState', { value, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    state('hidden');
    expect(editor()).toBe(finalOf(CASES[0] as HeroCase));
    vi.advanceTimersByTime(5000);
    expect(editor()).toBe(finalOf(CASES[0] as HeroCase));
    state('visible');
    expect(editor()).toBe('');
  });

  it('움직임 줄이기면 치지 않고, 사례 단추로 끝 그림끼리 바꾼다', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce') }));
    startTyping();
    expect(editor()).toBe(finalOf(CASES[0] as HeroCase));
    expect(button('pause').hidden).toBe(true);
    // 치지 않으니 숨기는 경고도 없다
    expect(fig().querySelector<HTMLElement>('.fig-tag')?.hidden).toBe(true);
    (chips()[1] as HTMLButtonElement).click();
    expect(editor()).toBe('box 다');
    vi.advanceTimersByTime(5000);
    expect(editor()).toBe('box 다');
    expect(drawn()).toBe('box 다');
  });

  type Seen = { isIntersecting: boolean; intersectionRatio: number };
  /** 가짜 화면 관찰. 실제 브라우저처럼 문턱을 넘을 때만 부르는 일은 시험에서 직접 한다 */
  function observer(): { seen: (ratio: number) => void; threshold: () => unknown } {
    let callback: ((entries: Seen[]) => void) | undefined;
    let threshold: unknown;
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: (entries: Seen[]) => void, options: { threshold?: unknown }) {
          callback = cb;
          threshold = options.threshold;
        }
        observe(): void {}
        disconnect(): void {}
      },
    );
    return {
      seen: (ratio) => callback?.([{ isIntersecting: ratio > 0, intersectionRatio: ratio }]),
      threshold: () => threshold,
    };
  }

  it('화면 관찰이 되면 틀이 화면에 들어올 때 치고, 나가면 멈춘다', () => {
    vi.useFakeTimers();
    const io = observer();
    start('', parts(CASES));
    // 0 을 넘을 때도 알려 달라고 해야 다 나간 것을 안다 (0.3 하나면 0.3 아래에서 다 나가도 다시 부르지 않는다)
    expect(io.threshold()).toEqual([0, 0.3]);
    expect(editor()).toBe(finalOf(CASES[0] as HeroCase));
    io.seen(1);
    expect(editor()).toBe('');
    vi.advanceTimersByTime(90);
    io.seen(0);
    expect(editor()).toBe(finalOf(CASES[0] as HeroCase));
    vi.advanceTimersByTime(5000);
    expect(editor()).toBe(finalOf(CASES[0] as HeroCase));
  });

  it('조금만(0.3 아래) 보일 때는 저절로 치지 않고, 그때 단추로 재생해도 화면 밖으로 다 나가면 멈춘다', () => {
    vi.useFakeTimers();
    const io = observer();
    start('', parts(CASES));
    io.seen(0.2);
    expect(editor()).toBe(finalOf(CASES[0] as HeroCase));
    (chips()[1] as HTMLButtonElement).click();
    vi.advanceTimersByTime(30);
    expect(editor()).not.toBe('box 다');
    io.seen(0);
    expect(editor()).toBe('box 다');
    vi.advanceTimersByTime(5000);
    expect(editor()).toBe('box 다');
  });

  it('단추로 재생한 뒤 더 들어와도(0.3 이상) 치던 사례를 처음부터 다시 치지 않는다', () => {
    vi.useFakeTimers();
    const io = observer();
    start('', parts(CASES));
    io.seen(0.2);
    (chips()[1] as HTMLButtonElement).click();
    vi.advanceTimersByTime(60);
    const typed = editor();
    io.seen(0.5);
    expect(editor()).toBe(typed);
  });

  it('멈춰 둔 채 화면 밖으로 나가도 멈춘 순간이 그대로', () => {
    vi.useFakeTimers();
    const io = observer();
    start('', parts(CASES));
    io.seen(1);
    vi.advanceTimersByTime(90);
    button('pause').click();
    const held = editor();
    io.seen(0);
    expect(editor()).toBe(held);
    io.seen(1);
    vi.advanceTimersByTime(5000);
    expect(editor()).toBe(held);
  });

  it('다른 쪽에 있을 때 그린 끝 그림도 소개로 돌아오면 칸에 맞춰 줄인다', () => {
    // 숨은 쪽은 칸 높이가 0 이라 그릴 때 잴 수 없다
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('preview') && !$('intro').hidden ? 300 : 0;
    });
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('fit') ? 600 : 0;
    });
    vi.useFakeTimers();
    const io = observer();
    start('', parts(CASES));
    io.seen(1);
    vi.advanceTimersByTime(90);
    go('syntax');
    expect(fig().querySelector<HTMLElement>('.preview > .fit')?.style.transform).toBe('');
    go('intro');
    expect(fig().querySelector<HTMLElement>('.preview > .fit')?.style.transform).toBe('scale(0.5)');
  });

  it('그림이 칸보다 크면 칸에 맞춰 줄인다', () => {
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('preview') ? 300 : 0;
    });
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('fit') ? 600 : 0;
    });
    startTyping();
    vi.advanceTimersByTime(3000);
    expect(fig().querySelector<HTMLElement>('.preview > .fit')?.style.transform).toMatch(/^scale\(0\.\d+\)$/);
  });
});

describe('처음 내용', () => {
  it('저장한 내용이 있으면 그것, 없으면 첫 예제', () => {
    start();
    expect(input().value).toBe('box 첫');
    stop?.();
    localStorage.setItem(STORE_KEY, 'box 저장');
    start();
    expect(input().value).toBe('box 저장');
  });

  it('고친 지 0.15초 안에 예제를 골라도 마지막으로 고친 글이 저장되고, 다시 열면 그 글이다', () => {
    vi.useFakeTimers();
    start('playground');
    type('box 작성 중');
    vi.advanceTimersByTime(220);
    expect(localStorage.getItem(STORE_KEY)).toBe('box 작성 중');
    type('box 마지막 글');
    vi.advanceTimersByTime(80);
    pick(0);
    vi.advanceTimersByTime(220);
    expect(input().value).toBe('box 첫');
    expect(localStorage.getItem(STORE_KEY)).toBe('box 마지막 글');
    stop?.();
    start('playground');
    expect(input().value).toBe('box 마지막 글');
  });

  it('저장소가 예외를 내도 첫 예제로 열린다', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    expect(() => start()).not.toThrow();
    expect(input().value).toBe('box 첫');
  });
});

describe('레이아웃 가이드', () => {
  const parts: PageParts = {
    ...PARTS,
    examples: [
      { label: '가', source: 'box 가' },
      { label: '나', source: 'box 나' },
    ],
  };
  const toggle = (): HTMLButtonElement =>
    $(IDS.output)
      .querySelector('.mdv-guides')
      ?.shadowRoot?.querySelector('button.toggle') as HTMLButtonElement;

  it('같은 그림을 고치는 동안은 켠 채로 두고, 새 예제를 열면 꺼진 채로 연다', () => {
    vi.useFakeTimers();
    start('playground', parts);
    pick(0);
    toggle().click();
    expect(toggle().getAttribute('aria-pressed')).toBe('true');
    type('box 가나');
    vi.advanceTimersByTime(200);
    expect(toggle().getAttribute('aria-pressed')).toBe('true');
    pick(1);
    expect(toggle().getAttribute('aria-pressed')).toBe('false');
    pick(0);
    expect(toggle().getAttribute('aria-pressed')).toBe('false');
  });
});

describe('복사', () => {
  it('내용 복사', async () => {
    recordingClipboard();
    start();
    $(IDS.copy).click();
    await vi.waitFor(() => expect(status()).toBe('내용을 복사했습니다.'));
    expect(writes).toEqual(['box 첫']);
  });

  it('clipboard 가 없으면 직접 선택하게 하고 글을 선택해 둔다', async () => {
    clipboard(undefined);
    start();
    expect(() => $(IDS.copy).click()).not.toThrow();
    await vi.waitFor(() => expect(status()).toContain('직접 선택'));
    expect([input().selectionStart, input().selectionEnd]).toEqual([0, 'box 첫'.length]);
  });

  it('clipboard 가 거절해도 같다', async () => {
    clipboard({ writeText: () => Promise.reject(new Error('NotAllowedError')) });
    start();
    $(IDS.copy).click();
    await vi.waitFor(() => expect(status()).toContain('직접 선택'));
  });
});

describe('변환', () => {
  it('결과 칸에 변환한 페이지가 들어가고, [복사]가 그 글을 복사한다', async () => {
    recordingClipboard();
    start();
    expect($(IDS.result).hidden).toBe(true);
    $(IDS.convert).click();
    await vi.waitFor(() => expect($(IDS.result).hidden).toBe(false), { timeout: 5000 });
    const text = $<HTMLTextAreaElement>(IDS.resultText).value;
    expect(text.startsWith('<!DOCTYPE html>')).toBe(true);
    $(IDS.resultCopy).click();
    await vi.waitFor(() => expect(writes).toEqual([text]));
  });

  it('변환 중 입력이 바뀌면 지난 입력의 결과를 버린다', async () => {
    start();
    $(IDS.convert).click();
    type('box 다른');
    await vi.waitFor(() => expect(status()).toContain('입력이 바뀌어'), { timeout: 5000 });
    expect($(IDS.result).hidden).toBe(true);
  });

  it('울타리 없이 쓴 블록의 경고 줄 번호가 미리보기와 같다 (임시 울타리 한 줄을 빼고 센다)', async () => {
    start('playground');
    type('box 가 {fill: bluuu}');
    $(IDS.convert).click();
    await vi.waitFor(() => expect($(IDS.result).hidden).toBe(false), { timeout: 5000 });
    const text = $<HTMLTextAreaElement>(IDS.resultText).value;
    expect(text).toContain('MDV2003 (줄 1)');
    expect(text).not.toContain('(줄 2)');
  });

  /** 지금 입력을 변환한 페이지 글 */
  async function converted(): Promise<string> {
    $(IDS.convert).click();
    await vi.waitFor(() => expect($(IDS.result).hidden).toBe(false), { timeout: 5000 });
    return $<HTMLTextAreaElement>(IDS.resultText).value;
  }

  it.each([
    ['인용문', '> ~~~mdv\n> box 하나\n> ~~~'],
    ['목록', '- ~~~mdv\n  box 하나\n  ~~~'],
  ])('%s 안의 mdv 블록을 붙여 넣어도 Markdown 문서로 읽어 그린다', async (_, text) => {
    start('playground');
    type(text);
    await vi.waitFor(() => expect(status()).toContain('Markdown 문서로 읽었습니다'));
    const page = await converted();
    expect(page).toContain('<svg');
    expect(page).not.toMatch(/MDV10(01|10)/);
  });

  it('블록 하나의 내용에 긴 백틱 울타리가 있어도 블록 전체가 그림이 된다 (뒤의 글이 그림 밖으로 나가지 않는다)', async () => {
    start('playground');
    type('md\n  `````js\n  hello\n  `````\n  last');
    const page = await converted();
    expect(page).toContain('<svg');
    expect(page).not.toContain('<p>last</p>');
  });

  it('입력을 고치면 결과 칸을 숨긴다', async () => {
    start();
    $(IDS.convert).click();
    await vi.waitFor(() => expect($(IDS.result).hidden).toBe(false), { timeout: 5000 });
    type('box 고침');
    expect($(IDS.result).hidden).toBe(true);
  });
});

describe('화면 모드', () => {
  it('뷰어가 정했으면 따르고, 정하지 않았으면 시스템 설정을 따른다', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const root = document.documentElement;
    root.dataset.theme = 'light';
    new Function(THEME_SCRIPT)();
    expect(root.dataset.theme).toBe('light');
    delete root.dataset.theme;
    new Function(THEME_SCRIPT)();
    expect(root.dataset.theme).toBe('dark');
    delete root.dataset.theme;
  });
});
