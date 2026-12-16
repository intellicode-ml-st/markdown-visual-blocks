// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { diffSteps, startHero, type HeroCase, type HeroOptions } from './hero.ts';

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
  let draw: ReturnType<typeof vi.fn<(source: string, final: boolean) => void>>;
  let onCase: ReturnType<typeof vi.fn<(index: number) => void>>;
  const timers = {
    set: (fn: () => void, ms: number): number => setTimeout(fn, ms) as unknown as number,
    clear: (id: number): void => clearTimeout(id),
  };
  const one = (...steps: string[]): HeroCase[] => [{ name: '하나', steps }];
  const hero = (cases: HeroCase[], more: Partial<HeroOptions> = {}) =>
    startHero({
      cases,
      editor,
      draw,
      onCase,
      reduced: false,
      charMs: 10,
      minCharMs: 1,
      caseMs: 1e9,
      pauseMs: 100,
      holdMs: 1000,
      drawMs: 10,
      timers,
      ...more,
    });
  const drawn = (): [string, boolean][] => draw.mock.calls.map(([source, final]) => [source, final]);

  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '<pre><code></code></pre>';
    pre = document.querySelector('pre') as HTMLPreElement;
    editor = pre.querySelector('code') as HTMLElement;
    draw = vi.fn<(source: string, final: boolean) => void>();
    onCase = vi.fn<(index: number) => void>();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('기본 간격에서는 두 조각마다, 단계 끝에서는 언제나 그린다', () => {
    hero(one('abcd'), { charMs: 30, drawMs: 60 }).play();
    vi.advanceTimersByTime(120);
    expect(drawn()).toEqual([
      ['', true],
      ['ab', false],
      ['abcd', true],
    ]);
  });

  it('drawMs 가 간격보다 짧으면 글자마다 그린다', () => {
    hero(one('abcd'), { charMs: 30, drawMs: 30 }).play();
    vi.advanceTimersByTime(120);
    expect(drawn().map(([source]) => source)).toEqual(['', 'a', 'ab', 'abc', 'abcd']);
  });

  it('긴 사례는 빨리 치되 글자당 minCharMs 아래로는 내려가지 않는다', () => {
    const fast = { charMs: 30, minCharMs: 8, caseMs: 12000 };
    const first = hero(one('a'.repeat(1000)), fast);
    first.play();
    vi.advanceTimersByTime(11999);
    expect(editor.textContent).not.toBe('a'.repeat(1000));
    vi.advanceTimersByTime(1);
    expect(editor.textContent).toBe('a'.repeat(1000));
    first.stop();

    hero(one('b'.repeat(4000)), fast).play();
    vi.advanceTimersByTime(12000);
    expect(editor.textContent?.length).toBeLessThan(4000);
    vi.advanceTimersByTime(20000);
    expect(editor.textContent).toBe('b'.repeat(4000));
  });

  it('사례를 다 치면 holdMs 뒤 다음 사례를 빈 편집기에서, 마지막 다음은 처음', () => {
    const player = hero([
      { name: '가', steps: ['ab'] },
      { name: '나', steps: ['cd'] },
    ]);
    player.play();
    expect(onCase.mock.calls).toEqual([[0]]);
    vi.advanceTimersByTime(20);
    expect(editor.textContent).toBe('ab');
    vi.advanceTimersByTime(1000);
    expect(onCase.mock.calls).toEqual([[0], [1]]);
    expect(player.current()).toBe(1);
    expect(editor.textContent).toBe('');
    vi.advanceTimersByTime(20 + 1000);
    expect(onCase.mock.calls).toEqual([[0], [1], [0]]);
  });

  it('멈추면 글이 그대로이고, 이으면 그 자리부터 친다', () => {
    const player = hero(one('abcdef'));
    player.play();
    vi.advanceTimersByTime(30);
    expect(editor.textContent).toBe('abc');
    player.pause();
    expect(player.paused()).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(1000);
    expect(editor.textContent).toBe('abc');
    player.resume();
    expect(player.paused()).toBe(false);
    vi.advanceTimersByTime(30);
    expect(editor.textContent).toBe('abcdef');
  });

  it('play(i) 는 그 사례를 처음부터 치고 멈춤을 푼다', () => {
    const player = hero([
      { name: '가', steps: ['ab'] },
      { name: '나', steps: ['cd'] },
    ]);
    player.play();
    vi.advanceTimersByTime(10);
    player.pause();
    player.play(1);
    expect(player.paused()).toBe(false);
    expect(player.current()).toBe(1);
    expect(editor.textContent).toBe('');
    vi.advanceTimersByTime(20);
    expect(editor.textContent).toBe('cd');
  });

  it('show(i) 는 그 사례의 끝 상태만 두고 타이머를 남기지 않는다 (멈춤은 그대로)', () => {
    const player = hero([
      { name: '가', steps: ['ab'] },
      { name: '나', steps: ['c', 'cd'] },
    ]);
    player.play();
    vi.advanceTimersByTime(10);
    player.pause();
    player.show(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(editor.textContent).toBe('cd');
    expect(editor.querySelector('.caret')).toBeNull();
    expect(draw).toHaveBeenLastCalledWith('cd', true);
    expect(player.paused()).toBe(true);
    expect(player.current()).toBe(1);
    expect(player.final()).toBe('cd');
    expect(onCase).toHaveBeenLastCalledWith(1);
  });

  it('stop 은 타이머를 지우고 지금 사례의 끝 상태로 둔다', () => {
    const player = hero(one('ab', 'abcd'));
    player.play();
    vi.advanceTimersByTime(15);
    player.stop();
    expect(vi.getTimerCount()).toBe(0);
    expect(editor.textContent).toBe('abcd');
    expect(editor.querySelector('.caret')).toBeNull();
    expect(draw).toHaveBeenLastCalledWith('abcd', true);
  });

  it('이을 것이 없으면 resume 은 지금 사례를 처음부터 친다', () => {
    const player = hero(one('ab'));
    player.play();
    vi.advanceTimersByTime(5);
    player.stop();
    player.resume();
    expect(editor.textContent).toBe('');
    vi.advanceTimersByTime(20);
    expect(editor.textContent).toBe('ab');
  });

  it('재생 중 play 를 다시 부르면 처음부터, 대기 타이머는 하나', () => {
    const player = hero(one('ab', 'abcd'));
    player.play();
    vi.advanceTimersByTime(15);
    player.play();
    expect(vi.getTimerCount()).toBe(1);
    expect(editor.textContent).toBe('');
    vi.advanceTimersByTime(20 + 100 + 20);
    expect(editor.textContent).toBe('abcd');
  });

  it('움직임 줄이기면 play 는 끝 상태만 둔다', () => {
    const player = hero(
      [
        { name: '가', steps: ['a'] },
        { name: '나', steps: ['b', 'bc'] },
      ],
      { reduced: true },
    );
    player.play(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(editor.textContent).toBe('bc');
    expect(draw).toHaveBeenLastCalledWith('bc', true);
  });

  it('차이가 두 군데여도 끝 글은 끝 단계와 같다', () => {
    // hold 를 길게 두어 같은 사례를 다시 치기 전, 끝 상태의 글을 본다
    hero(one('ratio: 16:9\na1b2c', 'ratio: 16:9\naXb2cY'), { holdMs: 1e9 }).play();
    vi.advanceTimersByTime(5000);
    expect(editor.textContent).toBe('ratio: 16:9\naXb2cY');
    expect(drawn()).toContainEqual(['ratio: 16:9\naXb2cY', true]);
  });

  it('바뀐 글자는 뒤에서부터 한 글자씩 지운 뒤 새 글자를 친다', () => {
    hero(one('fill: blue}', 'fill: green}'), { holdMs: 1e9 }).play();
    // 첫 단계 11글자(110ms)와 pauseMs(100) 뒤에 둘째 단계가 시작한다. 시작할 때는 아직 지우지 않았다
    vi.advanceTimersByTime(110 + 100);
    expect(editor.textContent).toBe('fill: blue}');
    vi.advanceTimersByTime(10);
    expect(editor.querySelector('.caret')?.previousSibling?.textContent).toBe('fill: blu');
    const seen = [editor.textContent];
    for (let k = 0; k < 8; k++) {
      vi.advanceTimersByTime(10);
      seen.push(editor.textContent);
    }
    expect(seen).toEqual([
      'fill: blu}',
      'fill: bl}',
      'fill: b}',
      'fill: }',
      'fill: g}',
      'fill: gr}',
      'fill: gre}',
      'fill: gree}',
      'fill: green}',
    ]);
    expect(drawn()).toContainEqual(['fill: green}', true]);
  });

  it('지우는 글자도 사례 시간 안에 센다', () => {
    // 친 글자 셋(a, b, c)과 지운 글자 둘(b, a): 다섯 조각에 caseMs 50 이면 조각당 10ms
    hero(one('ab', 'c'), { charMs: 30, caseMs: 50, holdMs: 1e9 }).play();
    vi.advanceTimersByTime(20);
    expect(editor.textContent).toBe('ab');
    vi.advanceTimersByTime(100 + 30);
    expect(editor.textContent).toBe('c');
    expect(drawn()).toContainEqual(['c', true]);
  });

  it('줄바꿈 뒤 들여쓰기는 한 번에 넣는다', () => {
    hero(one('rows\n    box A')).play();
    // 글자 14개지만 줄바꿈과 공백 넷이 한 번이라 10번에 끝난다
    vi.advanceTimersByTime(99);
    expect(draw).not.toHaveBeenCalledWith('rows\n    box A', true);
    vi.advanceTimersByTime(1);
    expect(draw).toHaveBeenCalledWith('rows\n    box A', true);
  });

  it('치는 동안 커서가 넣는 자리에 있다', () => {
    hero(one('ab', 'aXYb')).play();
    vi.advanceTimersByTime(20 + 100 + 10);
    const caret = editor.querySelector('.caret');
    expect(caret).not.toBeNull();
    expect(caret?.previousSibling?.textContent).toBe('aX');
    expect(caret?.nextSibling?.textContent).toBe('b');
  });

  it('긴 줄을 치면 커서가 보이게 편집기 칸을 옆으로 스크롤하고, 새 줄에서는 왼쪽으로 돌아온다', () => {
    // 글자 폭 10, 편집기 칸 폭 100. 커서 자리는 줄 앞에서부터 센 글자 수로 잰다
    const left = vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      const before = this.classList.contains('caret') ? (this.previousSibling?.textContent ?? '') : '';
      return (before.length - before.lastIndexOf('\n') - 1) * 10;
    });
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      return this === pre ? 100 : 0;
    });
    hero(one(`${'a'.repeat(20)}\nb`)).play();
    vi.advanceTimersByTime(200);
    const caretX = 200 - pre.scrollLeft;
    expect(caretX).toBeGreaterThan(0);
    expect(caretX).toBeLessThan(100);
    vi.advanceTimersByTime(10);
    expect(pre.scrollLeft).toBe(0);
    left.mockRestore();
    width.mockRestore();
  });

  it('편집기 칸만 스크롤하고 페이지는 움직이지 않는다', () => {
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
    hero(one('a\nb\nc')).play();
    vi.advanceTimersByTime(500);
    expect(scroll).not.toHaveBeenCalled();
    scroll.mockRestore();
  });
});
