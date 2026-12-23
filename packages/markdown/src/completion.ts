import { completeSyntax, type SyntaxItem } from '@mdv/engine';
import { findBlocks } from './fences';

export interface Completion {
  start: number;
  end: number;
  query: string;
  items: SyntaxItem[];
}

/** 편집기의 0부터 센 줄과 칸. 인용·목록 앞머리를 뺀 내용은 엔진에, 교체 범위는 원문 기준으로 돌려준다. */
export function completeAt(
  text: string,
  line: number,
  column: number,
  single = false,
): Completion | undefined {
  const blocks = single ? [] : findBlocks(text);
  const block = blocks.find((b) => b.open < line && line <= b.close);
  if (!single && !block) return;
  const raw = text.split(/\r?\n/)[line];
  if (raw === undefined || column > raw.length) return;
  const lines = (block?.source ?? text).split(/\r?\n/);
  const index = block ? line - block.open - 1 : line;
  const current = lines[index];
  if (current === undefined || (block && line === block.close && /[`~]{3,}\s*$/.test(raw))) return;
  const after = raw.slice(column);
  // 커서가 아직 인용·목록의 앞머리 안에 있으면 (탭 일부만 본문에 남는 경우도) 완성하지 않는다.
  if (block && !current.endsWith(after)) return;
  const prefix = current.slice(0, current.length - after.length);
  const tail = /^[a-z-]*/i.exec(after)![0].length;
  const items = completeSyntax(lines, index, prefix, after.slice(tail), single, blocks);
  if (!items.length) return;
  const word = items[0]?.replace;
  if (word) {
    const start = column - (prefix.length - prefix.lastIndexOf('.'));
    return { start, end: start + word.length, query: raw.slice(start, column), items };
  }
  let start = prefix.length;
  while (start > 0 && /[a-z-]/i.test(prefix[start - 1]!)) start--;
  if (prefix[start - 1] === '/') start--;
  const query = prefix.slice(start);
  return { start: column - query.length, end: column + tail, query, items };
}
