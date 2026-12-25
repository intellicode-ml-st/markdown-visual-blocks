/**
 * 옛 표기 고치기. 고칠 글이 하나로 정해지는 줄만 바꾸고, 바뀐 글과 바뀐 줄을 돌려준다.
 * 편집기의 빠른 수정과 명령줄의 mdv fix 가 함께 쓴다. 파일을 읽고 쓰지 않는다.
 */
import { diagnose } from './diagnose';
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
}

export interface FixResult {
  text: string;
  edits: TextEdit[];
}

/** 엔진과 같이 들여쓰기의 탭을 두 칸으로 센다 */
const indentOf = (line: string): number => /^[ \t]*/.exec(line)![0].replace(/\t/g, '  ').length;

/**
 * 고치면 아래 줄이 이 줄의 본문이 될 수 있는가. 값의 여는 """(다음 줄에 와도 된다)와 표의 칸 정의가 그렇다.
 * 넓게 잡아도 결과는 같고 진단만 한 번 더 한다
 */
function opensBody(to: string, lines: string[], index: number): boolean {
  if (!to.startsWith('$')) return false;
  const next = lines.slice(index + 1).find((line) => line.trim() !== '');
  return /=\s*(?:""")?$/.test(to) || (next !== undefined && indentOf(next) > indentOf(lines[index]!));
}

/**
 * single: 단독 파일(.mdv).
 * 진단된 줄을 한꺼번에 고치면 안 된다. 여러 줄 값의 첫 줄이 옛 표기면 그 본문까지 틀린 값으로 진단된다.
 * 그래서 블록마다 위에서부터 고치다가, 본문이 딸릴 수 있는 줄을 고치면 멈추고 다시 진단한다. 고친 줄에 진단이 남으면(없는 이름, 쓰이지 않는 값)
 * 고친 것이 아니므로 결과에서 뺀다. 빼는 일은 끝에 한다. 먼저 되돌리면 그 아래 본문을 다시 잘못 읽는다
 */
export function fixText(text: string, single = false): FixResult {
  // 홀수 자리는 줄바꿈이다. 줄마다 적힌 그대로 되붙인다
  const parts = text.split(/(\r?\n)/);
  const original = [...parts];
  const tried = new Map<number, TextEdit>();
  let found = diagnose(text, single);

  for (;;) {
    const now = parts.join('');
    const blocks = single ? [{ source: now, startLine: 1, open: 0, close: Infinity }] : findBlocks(now);
    let changed = false;
    for (const { source, startLine, open, close } of blocks) {
      const lines = source.split(/\r?\n/);
      for (const { line, fix, ref } of found) {
        if (!fix || line <= open || line > close + 1 || tried.has(line)) continue;
        const { from, to } = fix;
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

  const wrong = new Set(found.map((d) => d.line));
  const edits = [...tried.values()].filter((e) => !wrong.has(e.line)).sort((a, b) => a.line - b.line);
  for (const line of tried.keys()) {
    if (wrong.has(line)) parts[(line - 1) * 2] = original[(line - 1) * 2]!;
  }
  return { text: parts.join(''), edits };
}
