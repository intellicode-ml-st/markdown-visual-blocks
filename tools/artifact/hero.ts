/**
 * 소개 쪽 첫 그림의 타이핑 재생기. 사례를 차례로(마지막 다음은 처음) 빈 편집기에서 치고, 사례 안에서는
 * 단계(원문 스냅숏)마다 앞 단계와 다른 곳만 그 자리에 친다. 치는 동안 몇 조각마다, 그리고 단계 끝마다
 * draw 로 미리보기를 다시 그린다. 그리기는 app 이 맡는다(이 파일은 엔진을 모른다).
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

/** 사례 하나. 단계는 원문 스냅숏이고 마지막이 끝 그림이다(intro.mts 의 HeroCase 와 같은 모양) */
export interface HeroCase {
  name: string;
  steps: string[];
}

export interface HeroOptions {
  cases: HeroCase[];
  /** 글을 칠 요소(pre 안의 code). 스크롤은 부모(pre)만 움직인다 */
  editor: HTMLElement;
  /**
   * 미리보기를 이 원문으로 다시 그린다. 빈 글이면 비운다. final 은 단계나 사례의 끝인가
   * (쓰다 만 순간이 아니라 그대로 보여야 하는 그림인가)
   */
  draw: (source: string, final: boolean) => void;
  /** 지금 사례가 바뀌었다(재생, 건너뛰기, 되풀이, show) */
  onCase?: (index: number) => void;
  /** prefers-reduced-motion. 참이면 치지 않고 끝 상태만 */
  reduced: boolean;
  /** 한 조각을 치는 가장 긴 간격과 가장 짧은 간격(ms) */
  charMs?: number;
  minCharMs?: number;
  /** 사례 하나를 치는 데 쓰려는 시간(ms). 긴 사례는 간격을 줄인다 */
  caseMs?: number;
  /** 단계 사이 멈춤(ms) */
  pauseMs?: number;
  /** 사례를 다 친 뒤 보여 주는 시간(ms) */
  holdMs?: number;
  /** 치는 동안 다시 그리는 간격(ms). 조각 몇 개마다 한 번으로 바꿔 센다 */
  drawMs?: number;
  timers?: HeroTimers;
}

export interface HeroPlayer {
  /** 그 사례(없으면 지금 사례)를 빈 편집기에서 처음부터 친다. 멈춤도 푼다 */
  play(index?: number): void;
  /** 그 사례의 끝 상태만 보인다. 타이머를 남기지 않고 멈춤 상태는 그대로 */
  show(index: number): void;
  /** 치던 자리에서 멈춘다 */
  pause(): void;
  /** 멈춘 자리에서 잇는다. 이을 것이 없으면 지금 사례를 처음부터 */
  resume(): void;
  /** 타이머를 모두 지우고 지금 사례의 끝 상태로 둔다 */
  stop(): void;
  current(): number;
  paused(): boolean;
  /** 지금 사례의 끝 원문 */
  final(): string;
}

/** 사례 하나에서 지우고 칠 조각 수. 앞 단계와의 차이만 다루므로 지울 조각과 칠 조각을 더한다 */
/** 가로 스크롤에서 커서 오른쪽에 남길 자리(px). 편집기 글자로 서너 자 */
const CARET_ROOM = 32;

function pieceCount(steps: string[]): number {
  let prev = '';
  let count = 0;
  for (const step of steps) {
    const { at, remove, insert } = diffSteps(prev, step);
    count += chunks(prev.slice(at, at + remove)).length + chunks(insert).length;
    prev = step;
  }
  return count;
}

export function startHero(o: HeroOptions): HeroPlayer {
  const charMs = o.charMs ?? 30;
  const minCharMs = o.minCharMs ?? 8;
  const caseMs = o.caseMs ?? 12000;
  const pauseMs = o.pauseMs ?? 600;
  const holdMs = o.holdMs ?? 3000;
  const drawMs = o.drawMs ?? 60;
  const timers: HeroTimers = o.timers ?? {
    set: (fn, ms) => window.setTimeout(fn, ms),
    clear: (id) => window.clearTimeout(id),
  };
  const doc = o.editor.ownerDocument;
  const finalOf = (index: number): string => {
    const steps = o.cases[index]?.steps ?? [];
    return steps[steps.length - 1] ?? '';
  };
  let index = 0;
  let isPaused = false;
  let timer: number | undefined;
  /** 타이머가 부를 일과 그 기다림. 멈추면 타이머만 지우고 이것은 남겨 둔다 */
  let pending: { fn: () => void; ms: number } | undefined;
  let drawnKey: string | undefined;
  let text = '';

  const later = (fn: () => void, ms: number): void => {
    pending = { fn, ms };
    timer = timers.set(() => {
      timer = undefined;
      pending = undefined;
      fn();
    }, ms);
  };
  const halt = (): void => {
    if (timer !== undefined) timers.clear(timer);
    timer = undefined;
  };
  const cancel = (): void => {
    halt();
    pending = undefined;
  };
  const redraw = (source: string, final: boolean): void => {
    const key = `${final ? 1 : 0}${source}`;
    if (drawnKey === key) return;
    drawnKey = key;
    o.draw(source, final);
  };

  /**
   * 편집기에 글을 놓는다. caret 이 있으면 그 자리에 커서를 두고, 커서가 보이게 편집기 칸만 스크롤한다.
   * 세로는 커서 줄을 가운데쯤에, 가로는 커서가 오른쪽 끝에서 CARET_ROOM 만큼 안쪽에 오게(줄 앞이면 0)
   */
  function put(caret: number | null): void {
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
    if (!box) return;
    box.scrollTop = Math.max(0, mark.offsetTop - box.clientHeight / 2);
    box.scrollLeft = Math.max(0, mark.offsetLeft - box.clientWidth + CARET_ROOM);
  }

  function showFinal(at: number): void {
    cancel();
    index = at;
    o.onCase?.(at);
    text = finalOf(at);
    put(null);
    redraw(text, true);
  }

  /** 사례 하나를 빈 편집기에서 친다. 다 치면 holdMs 뒤 다음 사례(마지막 다음은 처음) */
  function begin(at: number): void {
    cancel();
    index = at;
    o.onCase?.(at);
    const steps = o.cases[at]?.steps ?? [];
    const gap = Math.min(charMs, Math.max(minCharMs, caseMs / Math.max(1, pieceCount(steps))));
    const every = Math.max(1, Math.ceil(drawMs / gap));
    text = '';
    put(0);
    redraw('', true);

    const step = (s: number): void => {
      const target = steps[s];
      if (target === undefined) return;
      const { at: from, remove, insert } = diffSteps(text, target);
      // 바뀐 부분은 뒤에서부터 한 조각씩 지운 뒤 새 조각을 친다. 지우기와 치기는 같은 간격, 같은 그리기 주기
      const erased = chunks(text.slice(from, from + remove)).reverse();
      const typed = chunks(insert);
      const total = erased.length + typed.length;
      let caret = from + remove;
      const done = (): void => {
        redraw(target, true);
        if (s + 1 < steps.length) return later(() => step(s + 1), pauseMs);
        put(null);
        later(() => begin((at + 1) % o.cases.length), holdMs);
      };
      const act = (k: number): void => {
        if (k < erased.length) {
          const piece = erased[k]!;
          caret -= piece.length;
          text = text.slice(0, caret) + text.slice(caret + piece.length);
        } else {
          const piece = typed[k - erased.length]!;
          text = text.slice(0, caret) + piece + text.slice(caret);
          caret += piece.length;
        }
        put(caret);
        if (k + 1 >= total) return done();
        if ((k + 1) % every === 0) redraw(text, false);
        later(() => act(k + 1), gap);
      };
      put(caret);
      if (total === 0) return done();
      later(() => act(0), gap);
    };
    step(0);
  }

  function play(at = index): void {
    isPaused = false;
    if (o.reduced || o.cases.length === 0) return showFinal(at);
    begin(at);
  }

  return {
    play,
    show: showFinal,
    pause(): void {
      isPaused = true;
      halt();
    },
    resume(): void {
      isPaused = false;
      const next = pending;
      if (!next) return play();
      halt();
      later(next.fn, next.ms);
    },
    stop(): void {
      showFinal(index);
    },
    current: () => index,
    paused: () => isPaused,
    final: () => finalOf(index),
  };
}
