/**
 * Markdown 원문에서 전용 블록을 찾는다. 편집기의 오류 표시, 명령의 "커서가 있는 블록", 명령줄 변환이 쓴다.
 * 미리보기는 호스트의 Markdown 처리가 찾아 주므로 이것을 쓰지 않는다. 둘이 같은 블록을 찾아야 한다:
 * 인용문(`>`)과 목록 안에 있는 블록도 찾고, 그 안의 내용은 미리보기가 받는 것과 같게 앞머리를 떼어 돌려준다.
 *
 * 다루지 않는 것: 목록 안의 인용문 안에 있는 블록 (인용문 안의 목록은 다룬다).
 */
import type { SourceBlock } from '@mdv/engine';
import { LANGUAGE } from './hook';

export interface FoundBlock extends SourceBlock {
  /** 여는 울타리와 닫는 울타리의 줄 (0부터) */
  open: number;
  close: number;
  /** 여는 울타리 앞에 적힌 것 (인용 표시, 목록 표시, 들여쓰기). 블록을 다른 것으로 바꿔 쓸 때 앞에 붙인다 */
  lead: string;
  /** 이어지는 줄의 앞머리. lead 에서 목록 표시를 공백으로 바꾼 것 */
  rest: string;
  /** 앞머리가 있는 블록에서 호스트가 넘긴 글과 대조할 본문. 인용 표시와 들여쓰기를 포함한다. */
  rawSource?: string;
}

const QUOTE = /^([ \t]{0,3})>([ \t]?)/;
const ITEM = /^( *)([-*+]|\d{1,9}[.)])( +|$)/;
const OPEN = /^(`{3,}|~{3,})[ \t]*([^\s`]*)/;

const indentOf = (text: string): number => text.length - text.trimStart().length;

// Markdown의 인용·목록과 울타리 위치를 찾을 때만 탭을 다음 네 칸 경계까지 펼친다.
const tabWidth = (column: number): number => 4 - (column % 4);

function expand(text: string, base: number): string {
  if (!text.includes('\t')) return text;
  let extra = 0;
  return text.replace(/\t/g, (_, index: number) => {
    const width = tabWidth(base + index + extra);
    extra += width - 1;
    return ' '.repeat(width);
  });
}

interface Peeled {
  quotes: number;
  quoted: string;
  /** 마지막 인용 표시가 차지한 칸 수. markdown-it은 이 칸부터 탭 너비를 잰다. */
  base: number;
  /** 앞머리를 벗긴 원문과 Markdown 위치 판정용 사본 */
  raw: string;
  text: string;
}

function peelQuotes(line: string, max = Infinity): Peeled {
  let raw = line;
  let quoted = '';
  let quotes = 0;
  let base = 0;
  while (quotes < max) {
    const match = QUOTE.exec(raw);
    if (!match) break;
    const spaces = expand(match[1]!, base);
    if (spaces.length > 3) break;
    // > 바로 뒤의 탭은 한 칸에 들어갈 때만 인용 표시와 함께 떼어 낸다.
    const keepTab = match[2] === '\t' && tabWidth(base + spaces.length + 1) > 1;
    const marker = spaces + '>' + (match[2] ? ' ' : '');
    quoted += marker;
    base = marker.length;
    raw = raw.slice(match[0].length - (keepTab ? 1 : 0));
    quotes++;
  }
  return { quotes, quoted, base, raw, text: expand(raw, base) };
}

/** 울타리만큼 들여쓴 부분을 떼고 MDV 본문은 탭을 포함해 원문 그대로 둔다. */
function bodyText({ raw, base, text }: Peeled, indent: number): string {
  if (!indent) return raw;
  const skip = Math.min(indentOf(text), indent);
  let index = 0;
  let column = 0;
  while (column < skip) {
    column += raw[index] === '\t' ? tabWidth(base + column) : 1;
    index++;
  }
  // 들여쓰기 경계가 탭 안에 있으면 경계 뒤의 칸만 공백으로 남긴다.
  return ' '.repeat(column - skip) + raw.slice(index);
}

export function findBlocks(markdown: string): FoundBlock[] {
  const lines = markdown.split(/\r?\n/);
  const found: FoundBlock[] = [];
  /** 열려 있는 목록 항목들의 내용이 시작하는 칸 */
  let items: number[] = [];
  let quotesBefore = 0;

  for (let i = 0; i < lines.length; i++) {
    const peeled = peelQuotes(lines[i]!);
    let text = peeled.text;
    if (text.trim() === '') continue;
    // 인용의 깊이가 달라지면 목록도 새로 시작한다
    if (peeled.quotes !== quotesBefore) items = [];
    quotesBefore = peeled.quotes;

    // 들여쓰기가 모자란 줄은 그 목록 항목을 닫는다
    let indent = indentOf(text);
    while (items.length > 0 && indent < items[items.length - 1]!) items.pop();
    let column = items[items.length - 1] ?? 0;
    // 목록 표시. 한 줄에 여럿일 수 있다 ("- 1. 글"). raw 는 글자를 그대로 둔 것이고 text 는 표시를 공백으로 바꾼 것이다
    const raw = text;
    for (;;) {
      const item = ITEM.exec(text.slice(column));
      if (!item || item[1]!.length > 3) break;
      const markerEnd = column + item[1]!.length + item[2]!.length;
      const spaces = item[3]!.length;
      const empty = text.slice(markerEnd).trim() === '';
      // 내용이 시작하는 칸. 표시 뒤의 공백이 한 칸에서 네 칸이면 그 뒤, 아니면 표시 바로 다음 칸이다
      column = !empty && spaces >= 1 && spaces <= 4 ? markerEnd + spaces : markerEnd + 1;
      items.push(column);
      text = empty ? '' : ' '.repeat(column) + text.slice(column);
      if (empty) break;
    }
    if (text.trim() === '') continue;
    indent = indentOf(text);
    // 네 칸 넘게 들여쓴 것은 울타리가 아니라 들여쓴 코드다
    if (indent - column > 3) continue;
    const open = OPEN.exec(text.slice(indent));
    if (!open) continue;
    const fence = open[1]!;
    // 백틱 울타리의 언어 이름 뒤에는 백틱이 올 수 없다
    if (fence[0] === '`' && text.slice(indent + fence.length).includes('`')) continue;

    const body: string[] = [];
    let close = lines.length;
    let closed = false;
    for (let j = i + 1; j < lines.length; j++) {
      const inner = peelQuotes(lines[j]!, peeled.quotes);
      // 인용이 끝나거나 목록 항목이 끝나면 블록도 거기서 끝난다
      if (inner.quotes < peeled.quotes) {
        close = j;
        break;
      }
      const blank = inner.text.trim() === '';
      if (!blank && indentOf(inner.text) < column) {
        close = j;
        break;
      }
      const end = /^(`{3,}|~{3,})[ \t]*$/.exec(inner.text.trimStart());
      if (
        end &&
        indentOf(inner.text) - column <= 3 &&
        end[1]![0] === fence[0] &&
        end[1]!.length >= fence.length
      ) {
        close = j;
        closed = true;
        break;
      }
      body.push(bodyText(inner, indent));
    }
    if (open[2] === LANGUAGE) {
      found.push({
        id: `b${i}`,
        source: body.join('\n'),
        ...(peeled.quotes || indent ? { rawSource: lines.slice(i + 1, close).join('\n') } : {}),
        startLine: i + 2,
        open: i,
        // 닫는 울타리가 없으면 내용의 마지막 줄까지가 블록이다
        close: closed ? close : Math.max(i, close - 1),
        lead: peeled.quoted + raw.slice(0, indent),
        rest: peeled.quoted + ' '.repeat(indent),
      });
    }
    i = closed ? close : close - 1;
  }
  return found;
}
