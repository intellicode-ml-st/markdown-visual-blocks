/**
 * 옛 표기 고치기. 고칠 글이 하나로 정해지는 줄만 바꾸고, 바뀐 글과 바뀐 줄을 돌려준다.
 * 편집기의 빠른 수정과 명령줄의 mdv fix 가 함께 쓴다. 파일을 읽고 쓰지 않는다.
 */
import { diagnose, type Diagnosis } from './diagnose';
import { findBlocks } from './fences';

/** 줄 하나의 바뀜. 앞머리(인용, 목록, 들여쓰기)와 줄 끝의 공백은 들어 있지 않다 */
export interface TextEdit {
  /** 문서 기준 줄 번호 (1부터) */
  line: number;
  /** from 이 시작하는 칸 (0부터) */
  column: number;
  from: string;
  to: string;
  /** 이 줄에 났던 진단의 번호 */
  ref: string;
  /** 같은 자리에 같은 이름을 적은, 바로 앞의 고칠 줄. 그 줄만 고치면 쓰이는 값이 바뀐다(editsWith) */
  follows?: number;
}

export interface FixResult {
  text: string;
  edits: TextEdit[];
}

/** 엔진과 같이 들여쓰기의 탭을 두 칸으로 센다 */
const indentOf = (line: string): number => /^[ \t]*/.exec(line)![0].replace(/\t/g, '  ').length;

/**
 * 고친 줄에 남아도 되는 진단. 표기를 잘못 고쳤다는 뜻이 아니고 그림에서 줄이 빠지지도 않는다.
 * 탭(1002), 연결 줄의 들여쓰기(1007), 실행 환경(5xxx. 단독 파일의 md 서식 등)
 */
const HARMLESS = /^MDV(?:1002|1007|5\d{3})$/;

/** 고친 줄에 이 진단이 있으면 되돌린다 */
const badLines = (found: Diagnosis[]): Set<number> =>
  new Set(found.filter((d) => !HARMLESS.test(d.ref)).map((d) => d.line));

/**
 * 고치면 아래 줄이 이 줄의 본문이 될 수 있는가. 값의 여는 """(다음 줄에 와도 된다)와 표의 칸 정의가 그렇다.
 * 엔진처럼 빈 줄과 주석을 건너뛰고 본다.
 * 넓게 잡아도 결과는 같고 진단만 한 번 더 한다
 */
function opensBody(to: string, lines: string[], index: number): boolean {
  if (!to.startsWith('$')) return false;
  const next = lines.slice(index + 1).find((line) => !/^\s*(?:\/\/|$)/.test(line));
  return /=\s*(?:""")?$/.test(to) || (next !== undefined && indentOf(next) > indentOf(lines[index]!));
}

/**
 * single: 단독 파일(.mdv).
 * 진단된 줄을 한꺼번에 고치면 안 된다. 여러 줄 값의 첫 줄이 옛 표기면 그 본문까지 틀린 값으로 진단된다.
 * 그래서 블록마다 위에서부터 고치다가, 본문이 딸릴 수 있는 줄을 고치면 멈추고 다시 진단한다.
 *
 * 두 가지는 고친 것이 아니므로 결과에서 뺀다. 고친 줄에 진단이 남는 것(없는 이름, 쓰이지 않는 값)과,
 * 새 표기로 적혀 이미 쓰이는 값을 덮어 그림이 바뀌는 것이다.
 * 빼는 일은 끝에 한다. 먼저 되돌리면 그 아래 본문을 다시 잘못 읽는다
 */
export function fixText(text: string, single = false): FixResult {
  // 홀수 자리는 줄바꿈이다. 줄마다 적힌 그대로 되붙인다
  const parts = text.split(/(\r?\n)/);
  const original = [...parts];
  const tried = new Map<number, TextEdit>();
  /** 결과에서 뺄 줄 */
  const rejected = new Set<number>();
  /** 줄마다, 같은 자리에 같은 이름을 먼저 적은 줄 */
  const before = new Map<number, number>();
  let found = diagnose(text, single);

  for (;;) {
    const now = parts.join('');
    const blocks = single ? [{ source: now, startLine: 1, open: 0, close: Infinity }] : findBlocks(now);
    let changed = false;
    for (const { source, startLine, open, close } of blocks) {
      const lines = source.split(/\r?\n/);
      for (const { line, fix, ref } of found) {
        if (!fix || line <= open || line > close + 1 || tried.has(line)) continue;
        const { from, to, overrides } = fix;
        // 우리가 고친 줄을 덮는 것은 괜찮다. 옛 문서도 뒤의 값을 썼다
        if (overrides && (!tried.has(overrides) || rejected.has(overrides))) rejected.add(line);
        if (overrides) before.set(line, overrides);
        const at = (line - 1) * 2;
        const column = parts[at]!.trimEnd().length - from.length;
        tried.set(line, { line, column, from, to, ref });
        parts[at] = parts[at]!.slice(0, column) + to + parts[at]!.slice(column + from.length);
        changed = true;
        if (opensBody(to, lines, line - startLine)) break;
      }
    }
    if (!changed) break;
    found = diagnose(parts.join(''), single);
  }

  // 되돌리면 가려져 있던 진단이 드러날 수 있다(닫지 않은 """ 는 다른 진단을 막는다). 드러난 줄도 되돌린다
  const bad = badLines(found);
  for (const line of tried.keys()) if (bad.has(line)) rejected.add(line);
  while (rejected.size > 0) {
    for (const line of rejected) {
      parts[(line - 1) * 2] = original[(line - 1) * 2]!;
      tried.delete(line);
    }
    rejected.clear();
    if (tried.size === 0) break;
    const shown = badLines(diagnose(parts.join(''), single));
    for (const line of tried.keys()) if (shown.has(line)) rejected.add(line);
  }
  for (const edit of tried.values()) {
    const follows = before.get(edit.line);
    if (follows && tried.has(follows)) edit.follows = follows;
  }
  return { text: parts.join(''), edits: [...tried.values()].sort((a, b) => a.line - b.line) };
}

/**
 * edit 을 따로 고칠 때 함께 고칠 줄. 같은 자리에 같은 이름을 아래에 또 적었으면 그 줄도 넣는다.
 * 위 줄만 고치면 아래의 옛 줄 대신 위의 값이 쓰이고, 다음에는 원래 새 표기였던 줄과 가릴 수 없어 아래 줄을 고치지 못한다
 */
export function editsWith(edits: TextEdit[], edit: TextEdit): TextEdit[] {
  const lines = new Set([edit.line]);
  return edits.filter(({ line, follows }) => {
    if (follows && lines.has(follows)) lines.add(line);
    return lines.has(line);
  });
}
