/**
 * 소개 쪽 첫 그림의 타이핑 재생기. 단계(원문 스냅숏)마다 앞 단계와 다른 곳만 그 자리에 치고,
 * 한 단계를 다 치면 draw 로 미리보기를 다시 그린다. 그리기는 app 이 맡는다(이 파일은 엔진을 모른다).
 * 빌드가 이 파일을 태그 폴더로 복사해 묶으므로, 다른 파일을 가져오지 않는다.
 */

export interface StepDiff {
  /** 바뀐 곳이 시작하는 글자 자리 */
  at: number;
  /** 거기서 지울 글자 수 */
  remove: number;
  /** 그 자리에 넣을 글 */
  insert: string;
}

/** 같은 앞부분과 같은 뒷부분을 뺀 한 구간. 바뀐 곳이 여럿이면 그 사이도 다시 친다 */
export function diffSteps(prev: string, next: string): StepDiff {
  let head = 0;
  while (head < prev.length && head < next.length && prev[head] === next[head]) head++;
  let tail = 0;
  while (
    tail < prev.length - head &&
    tail < next.length - head &&
    prev[prev.length - 1 - tail] === next[next.length - 1 - tail]
  )
    tail++;
  return { at: head, remove: prev.length - head - tail, insert: next.slice(head, next.length - tail) };
}

/** 한 번에 칠 조각. 줄바꿈은 그 뒤의 들여쓰기 공백과 함께 한 번에 */
function chunks(text: string): string[] {
  return text.match(/\n[ \t]*|[^\n]/g) ?? [];
}

export interface HeroTimers {
  set: (fn: () => void, ms: number) => number;
  clear: (id: number) => void;
}

export interface HeroOptions {
  /** 단계 원문. 마지막이 끝 그림이다 */
  steps: string[];
  /** 글을 칠 요소(pre 안의 code). 스크롤은 부모(pre)만 움직인다 */
  editor: HTMLElement;
  /** 미리보기를 이 원문으로 다시 그린다. 빈 글이면 비운다(높이는 app 이 지킨다) */
  draw: (source: string) => void;
  /** [다시 보기]. 치는 동안과 움직임을 줄인 때는 숨는다 */
  replay: HTMLElement;
  /** prefers-reduced-motion. 참이면 치지 않고 곧바로 끝 상태 */
  reduced: boolean;
  /** 한 조각을 치는 간격(ms) */
  charMs?: number;
  /** 단계 사이 멈춤(ms) */
  pauseMs?: number;
  timers?: HeroTimers;
}

export interface HeroPlayer {
  /** 처음부터 친다. 치는 중이면 앞의 것을 지우고 다시 */
  play(): void;
  /** 타이머를 모두 지우고 끝 상태로 둔다 */
  stop(): void;
}

export function startHero(o: HeroOptions): HeroPlayer {
  const charMs = o.charMs ?? 30;
  const pauseMs = o.pauseMs ?? 600;
  const timers: HeroTimers = o.timers ?? {
    set: (fn, ms) => window.setTimeout(fn, ms),
    clear: (id) => window.clearTimeout(id),
  };
  const final = o.steps[o.steps.length - 1] ?? '';
  const doc = o.editor.ownerDocument;
  let timer: number | undefined;
  let drawn: string | undefined;
  let text = '';

  const later = (fn: () => void, ms: number): void => {
    timer = timers.set(() => {
      timer = undefined;
      fn();
    }, ms);
  };
  const cancel = (): void => {
    if (timer !== undefined) timers.clear(timer);
    timer = undefined;
  };
  const redraw = (source: string): void => {
    if (drawn === source) return;
    drawn = source;
    o.draw(source);
  };

  /** 편집기에 글을 놓는다. caret 이 있으면 그 자리에 커서를 두고, 커서 줄이 보이게 편집기 칸만 스크롤한다 */
  function show(caret: number | null): void {
    if (caret === null) {
      o.editor.replaceChildren(doc.createTextNode(text));
      return;
    }
    const mark = doc.createElement('span');
    mark.className = 'caret';
    o.editor.replaceChildren(
      doc.createTextNode(text.slice(0, caret)),
      mark,
      doc.createTextNode(text.slice(caret)),
    );
    const box = o.editor.parentElement;
    if (box) box.scrollTop = Math.max(0, mark.offsetTop - box.clientHeight / 2);
  }

  function end(): void {
    cancel();
    text = final;
    show(null);
    redraw(final);
    o.replay.hidden = o.reduced;
  }

  function step(index: number): void {
    const target = o.steps[index];
    if (target === undefined) return end();
    const { at, remove, insert } = diffSteps(text, target);
    text = text.slice(0, at) + text.slice(at + remove);
    let caret = at;
    const pieces = chunks(insert);
    const done = (): void => {
      redraw(target);
      if (index + 1 < o.steps.length) later(() => step(index + 1), pauseMs);
      else end();
    };
    const type = (i: number): void => {
      const piece = pieces[i];
      if (piece === undefined) return done();
      text = text.slice(0, caret) + piece + text.slice(caret);
      caret += piece.length;
      show(caret);
      if (i + 1 < pieces.length) later(() => type(i + 1), charMs);
      else done();
    };
    show(caret);
    later(() => type(0), charMs);
  }

  return {
    play(): void {
      cancel();
      if (o.reduced || o.steps.length === 0) return end();
      o.replay.hidden = true;
      text = '';
      redraw('');
      step(0);
    },
    stop: end,
  };
}
