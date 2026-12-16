// @vitest-environment happy-dom
// @vitest-environment-options {"url": "https://example.test/"}
import { afterEach, describe, expect, it, vi } from 'vitest';
import { startApp } from './app.ts';
import { type PageParts, THEME_SCRIPT, composePage } from './compose.mts';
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
  heroSteps: [],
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

describe('첫 그림 타이핑', () => {
  const STEPS = ['ratio: 16:9\nbox 가', 'ratio: 16:9\nbox 가\nbox 나'];
  const TYPING: PageParts = {
    ...PARTS,
    heroSteps: STEPS,
    intro: {
      body: INTRO.replace(introBlock('i1', 'box 첫 그림'), introBlock('i1', STEPS[1] ?? '')),
      headings: [],
    },
  };
  const fig = (): HTMLElement => $('intro').querySelector('.hero .fig.typing') as HTMLElement;
  const editor = (): string => fig().querySelector('.editor code')?.textContent ?? '';
  const drawn = (): string =>
    (fig().querySelector<HTMLElement>('.preview .mdv-block')?.dataset.mdvSource ?? '').replace(/\n$/, '');
  const replay = (): HTMLElement => fig().querySelector('[data-act="replay"]') as HTMLElement;
  /** 화면 관찰이 없는 곳: 소개 쪽이 보이면 곧바로 친다 */
  function startTyping(hash = ''): void {
    vi.useFakeTimers();
    vi.stubGlobal('IntersectionObserver', undefined);
    start(hash, TYPING);
  }

  it('소개 쪽에서 첫 그림이 타이핑되고 끝 단계가 그려진다', () => {
    startTyping();
    expect(editor()).toBe('');
    expect(replay().hidden).toBe(true);
    vi.runAllTimers();
    expect(editor()).toBe(STEPS[1]);
    expect(drawn()).toBe(STEPS[1]);
    expect(fig().querySelector('.preview .mdv-view')).not.toBeNull();
    expect(replay().hidden).toBe(false);
  });

  it('재생 중 직접 고쳐 보기는 끝 단계를 연다', () => {
    startTyping();
    vi.advanceTimersByTime(100);
    (fig().querySelector('[data-act="open"]') as HTMLElement).click();
    expect(input().value).toBe(STEPS[1]);
    expect(visible()).toEqual(['playground']);
  });

  it('다른 쪽에 갔다 오면 끝 상태이고 다시 치지 않는다', () => {
    startTyping();
    vi.advanceTimersByTime(100);
    go('syntax');
    expect(editor()).toBe(STEPS[1]);
    go('intro');
    vi.advanceTimersByTime(5000);
    expect(editor()).toBe(STEPS[1]);
    expect(drawn()).toBe(STEPS[1]);
    expect(replay().hidden).toBe(false);
  });

  it('다시 보기를 누르면 처음부터 다시 친다', () => {
    startTyping();
    vi.runAllTimers();
    replay().click();
    expect(editor()).toBe('');
    expect(replay().hidden).toBe(true);
    vi.runAllTimers();
    expect(editor()).toBe(STEPS[1]);
  });

  it('움직임 줄이기면 치지 않고 끝 그림 그대로', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce') }));
    startTyping();
    expect(editor()).toBe(STEPS[1]);
    vi.advanceTimersByTime(5000);
    expect(editor()).toBe(STEPS[1]);
    expect(drawn()).toBe(STEPS[1]);
    expect(replay().hidden).toBe(true);
  });

  it('화면 관찰이 되면 틀이 화면에 들어올 때 시작한다', () => {
    let seen: ((entries: { isIntersecting: boolean }[]) => void) | undefined;
    vi.useFakeTimers();
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
          seen = callback;
        }
        observe(): void {}
        disconnect(): void {}
      },
    );
    start('', TYPING);
    expect(editor()).toBe(STEPS[1]);
    seen?.([{ isIntersecting: true }]);
    expect(editor()).toBe('');
    vi.runAllTimers();
    expect(editor()).toBe(STEPS[1]);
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
