// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { diffSteps, startHero, type HeroOptions } from './hero.ts';

describe('앞뒤 단계의 차이', () => {
  it('사이에 줄을 끼워 넣은 것', () => {
    expect(diffSteps('a\nb\n', 'a\nx\nb\n')).toEqual({ at: 2, remove: 0, insert: 'x\n' });
  });

  it('줄 끝에 속성을 붙인 것', () => {
    expect(diffSteps('box A', 'box A {fill: red}')).toEqual({ at: 5, remove: 0, insert: ' {fill: red}' });
  });

  it('지운 것', () => {
    expect(diffSteps('abc', 'ac')).toEqual({ at: 1, remove: 1, insert: '' });
  });
});

describe('타이핑 재생', () => {
  let pre: HTMLPreElement;
  let editor: HTMLElement;
  let replay: HTMLButtonElement;
  let draw: ReturnType<typeof vi.fn<(source: string) => void>>;
  const timers = {
    set: (fn: () => void, ms: number): number => setTimeout(fn, ms) as unknown as number,
    clear: (id: number): void => clearTimeout(id),
  };
  const hero = (steps: string[], more: Partial<HeroOptions> = {}) =>
    startHero({ steps, editor, draw, replay, reduced: false, charMs: 10, pauseMs: 100, timers, ...more });

  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '<pre><code></code></pre><button hidden>다시 보기</button>';
    pre = document.querySelector('pre') as HTMLPreElement;
    editor = pre.querySelector('code') as HTMLElement;
    replay = document.querySelector('button') as HTMLButtonElement;
    draw = vi.fn<(source: string) => void>();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('처음에 미리보기를 비우고, 그 뒤로는 단계 끝에서만 다시 그린다', () => {
    hero(['ab', 'abcd']).play();
    const drawn = (): string[] => draw.mock.calls.map(([source]) => source);
    expect(drawn()).toEqual(['']);
    vi.advanceTimersByTime(19);
    expect(drawn()).toEqual(['']);
    vi.advanceTimersByTime(1);
    expect(drawn()).toEqual(['', 'ab']);
    vi.advanceTimersByTime(100 + 19);
    expect(drawn()).toEqual(['', 'ab']);
    vi.advanceTimersByTime(1);
    expect(drawn()).toEqual(['', 'ab', 'abcd']);
  });

  it('끝나면 편집기 글이 끝 단계와 같고 다시 보기가 보인다 (차이가 두 군데여도)', () => {
    const player = hero(['ratio: 16:9\na1b2c', 'ratio: 16:9\naXb2cY']);
    player.play();
    expect(replay.hidden).toBe(true);
    vi.runAllTimers();
    expect(editor.textContent).toBe('ratio: 16:9\naXb2cY');
    expect(replay.hidden).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('줄바꿈 뒤 들여쓰기는 한 번에 넣는다', () => {
    hero(['rows\n    box A']).play();
    // 글자 14개지만 줄바꿈과 공백 넷이 한 번이라 10번에 끝난다
    vi.advanceTimersByTime(99);
    expect(draw).not.toHaveBeenCalledWith('rows\n    box A');
    vi.advanceTimersByTime(1);
    expect(draw).toHaveBeenCalledWith('rows\n    box A');
  });

  it('치는 동안 커서가 넣는 자리에 있다', () => {
    hero(['ab', 'aXYb']).play();
    vi.advanceTimersByTime(20 + 100 + 10);
    const caret = editor.querySelector('.caret');
    expect(caret).not.toBeNull();
    expect(caret?.previousSibling?.textContent).toBe('aX');
    expect(caret?.nextSibling?.textContent).toBe('b');
  });

  it('움직임 줄이기면 곧바로 끝 상태, 다시 보기는 숨긴다', () => {
    hero(['a', 'ab'], { reduced: true }).play();
    expect(editor.textContent).toBe('ab');
    expect(editor.querySelector('.caret')).toBeNull();
    expect(draw).toHaveBeenCalledWith('ab');
    expect(replay.hidden).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stop 은 타이머를 남기지 않고 끝 상태로 둔다', () => {
    const player = hero(['ab', 'abcd']);
    player.play();
    vi.advanceTimersByTime(15);
    player.stop();
    expect(vi.getTimerCount()).toBe(0);
    expect(editor.textContent).toBe('abcd');
    expect(editor.querySelector('.caret')).toBeNull();
    expect(draw).toHaveBeenLastCalledWith('abcd');
    expect(replay.hidden).toBe(false);
  });

  it('재생 중 play 를 다시 부르면 처음부터, 타이머는 하나', () => {
    const player = hero(['ab', 'abcd']);
    player.play();
    vi.advanceTimersByTime(15);
    player.play();
    expect(vi.getTimerCount()).toBe(1);
    expect(editor.textContent).toBe('');
    vi.runAllTimers();
    expect(editor.textContent).toBe('abcd');
  });

  it('편집기 칸만 스크롤하고 페이지는 움직이지 않는다', () => {
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
    hero(['a\nb\nc']).play();
    vi.runAllTimers();
    expect(scroll).not.toHaveBeenCalled();
    scroll.mockRestore();
  });
});
