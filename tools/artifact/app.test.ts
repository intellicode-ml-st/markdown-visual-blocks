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
const INTRO_BLOCK = BLOCK.replace('data-mdv-id="b1"', 'data-mdv-id="i1"');

const PARTS: PageParts = {
  tag: '0.1.0-rc.1',
  banner: '',
  style: '',
  intro: { body: `<h1>이름</h1><p>한 줄</p>${INTRO_BLOCK}`, headings: [] },
  syntax: { body: `<h2 id="h-2">가</h2>${BLOCK}`, headings: [{ level: 2, text: '가', id: 'h-2' }] },
  usage: { body: '<h2 id="h-1">쓰기</h2>', headings: [{ level: 2, text: '쓰기', id: 'h-1' }] },
  examples: [{ label: '첫 예제', source: 'box 첫' }],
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

function start(hash = ''): void {
  history.replaceState(null, '', `/${hash ? `#${hash}` : ''}`);
  document.body.innerHTML = /<body>([\s\S]*)<\/body>/.exec(composePage(PARTS))?.[1] ?? '';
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

  it('처음 보이는 소개 쪽의 예시도 그리고, 직접 고쳐 보기를 붙인다', () => {
    start();
    expect($('intro').querySelector('.mdv-view')).not.toBeNull();
    expect($('intro').querySelectorAll('.try')).toHaveLength(1);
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
