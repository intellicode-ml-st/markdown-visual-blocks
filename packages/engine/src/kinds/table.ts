/**
 * 표. 스스로 그리지 않는 편의 표기다. 한 줄에 한 행을 적은 본문을 rows, cols, text 로 푼다.
 * 뒤 단계는 풀린 결과만 본다. 그래서 배치와 그리기에는 표를 위한 코드가 없다.
 *
 *   table {head: 1, widths: 30% * *}
 *     | 항목   | 목표  | 현재 |
 *     | $그림  | <     | 0.4s |      <: 왼쪽 칸과 합침, ^: 위 칸과 합침
 *     그림: image ./a.png            칸의 내용이 $이름 이고 아래에 "이름: 오브젝트" 가 있으면 그 오브젝트를 넣는다
 *
 * 합친 칸은 rows 와 cols 를 번갈아 중첩해 만든다. 그렇게 나눌 수 없는 모양은 합치기를 무시하고 알린다.
 */
import type { AstNode, SourceValue } from '../model';
import type { ExpandContext, KindDefinition } from './registry';
import { rectAnchor } from './shapes';

interface Cell {
  r0: number;
  c0: number;
  /** 끝은 포함하지 않는다 */
  r1: number;
  c1: number;
  text: string;
  line: number;
}

const DEFINITION = /^([^\s:|][^:|]*?)\s*:\s*(.*)$/;
const PLACEHOLDER = /^\$(\S+)$/;
const STYLE_USE = /^\.([^\s.{}@#]+)(?:\s+|$)/;
/** 칸에 넣은 오브젝트의 기본 여백 */
const CELL_PADDING = '8 12';
/** 표가 스스로 쓰는 속성. 나머지는 바깥 틀에 넘긴다 */
const attributeExamples = {
  head: '1',
  side: '1',
  widths: '30% *',
  aligns: 'left right',
  'head-style': 'accent',
};
const OWN = new Set([...Object.keys(attributeExamples), 'padding', 'divider', 'align']);

function splitRow(line: string): string[] {
  let body = line.trim().slice(1);
  if (body.endsWith('|') && !body.endsWith('\\|')) body = body.slice(0, -1);
  const cells: string[] = [];
  let current = '';
  for (let i = 0; i < body.length; i++) {
    const ch = body[i]!;
    if (ch === '\\' && body[i + 1] === '|') {
      current += '|';
      i += 1;
    } else if (ch === '\\' && body[i + 1] === 'n') {
      current += '\n';
      i += 1;
    } else if (ch === '|') {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function expand(node: AstNode, ctx: ExpandContext): AstNode | undefined {
  const first = node.bodyLine ?? node.line + 1;
  const rowLines: { cells: string[]; line: number }[] = [];
  const definitions = new Map<string, { source: string[]; line: number; used: boolean }>();
  let open: { source: string[]; line: number; used: boolean } | undefined;
  let baseIndent = 0;

  (node.body ?? '').split('\n').forEach((raw, index) => {
    const line = first + index;
    const text = raw.trim();
    if (text === '' || text.startsWith('//')) {
      if (open) open.source.push('');
      return;
    }
    const indent = raw.length - raw.trimStart().length;
    if (indent > 0 && open) {
      open.source.push(raw.slice(Math.min(indent, baseIndent)));
      return;
    }
    open = undefined;
    if (text.startsWith('|')) {
      rowLines.push({ cells: splitRow(text), line });
      return;
    }
    const definition = DEFINITION.exec(text);
    if (definition && indent === 0) {
      open = { source: [definition[2]!], line, used: false };
      baseIndent = 0;
      definitions.set(definition[1]!.replace(/^\$/, ''), open);
      return;
    }
    ctx.warn('unknown-line', line, text.split(/\s/)[0] ?? '');
  });

  if (rowLines.length === 0) {
    ctx.warn('table-empty', node.line);
    return undefined;
  }
  const rowCount = rowLines.length;
  const colCount = Math.max(...rowLines.map((row) => row.cells.length));
  for (const row of rowLines) {
    if (row.cells.length < colCount) {
      ctx.warn('table-ragged', row.line, `${row.cells.length}칸, 다른 행은 ${colCount}칸`);
      while (row.cells.length < colCount) row.cells.push('');
    }
  }

  // ── 칸 합치기 ─────────────────────────────────────────
  const build = (merge: boolean): Cell[] | undefined => {
    const owner: Cell[][] = [];
    const cells: Cell[] = [];
    let valid = true;
    rowLines.forEach((row, r) => {
      owner[r] = [];
      row.cells.forEach((text, c) => {
        const joined = !merge
          ? undefined
          : text === '<'
            ? owner[r]![c - 1]
            : text === '^'
              ? owner[r - 1]?.[c]
              : undefined;
        if (merge && (text === '<' || text === '^') && !joined) {
          ctx.warn('table-merge', row.line, text === '<' ? '첫 열의 "<"' : '첫 행의 "^"');
        }
        if (joined) {
          joined.r1 = Math.max(joined.r1, r + 1);
          joined.c1 = Math.max(joined.c1, c + 1);
          owner[r]![c] = joined;
          return;
        }
        const cell: Cell = {
          r0: r,
          c0: c,
          r1: r + 1,
          c1: c + 1,
          text: text === '<' || text === '^' ? '' : text,
          line: row.line,
        };
        cells.push(cell);
        owner[r]![c] = cell;
      });
    });
    // 합친 칸은 빈틈없는 네모여야 한다
    for (const cell of cells) {
      for (let r = cell.r0; r < cell.r1; r++) {
        for (let c = cell.c0; c < cell.c1; c++) if (owner[r]![c] !== cell) valid = false;
      }
    }
    return valid ? cells : undefined;
  };

  // ── 속성 ─────────────────────────────────────────────
  const attr = (key: string): SourceValue | undefined => node.attrs[key];
  const count = (key: string): number => {
    const value = attr(key);
    if (!value) return 0;
    if (/^\d+$/.test(value.value)) return Number(value.value);
    ctx.warn('bad-value', value.line, `${key}: ${value.value}`);
    return 0;
  };
  const head = count('head');
  const side = count('side');
  const aligns = (attr('aligns')?.value ?? '').split(/\s+/).filter(Boolean);
  const headStyle = attr('head-style');
  if (headStyle && !ctx.styleNames.has(headStyle.value))
    ctx.warn('unknown-style', headStyle.line, headStyle.value);

  // 열 폭은 전체에 대한 몫으로 바꿔 둔다. 중첩한 자리에서도 같은 세로선에 맞추기 위해서다
  const widthAttr = attr('widths');
  const tokens = (widthAttr?.value ?? '').split(/\s+/).filter(Boolean);
  if (widthAttr && tokens.some((token) => token !== '*' && !/^\d+(?:\.\d+)?%$/.test(token))) {
    ctx.warn('bad-value', widthAttr.line, `widths: ${widthAttr.value}`);
  }
  const fixed = Array.from({ length: colCount }, (_, c) => {
    const match = /^(\d+(?:\.\d+)?)%$/.exec(tokens[c] ?? '*');
    return match ? Number(match[1]) / 100 : undefined;
  });
  const taken = fixed.reduce<number>((a, b) => a + (b ?? 0), 0);
  const autos = fixed.filter((value) => value === undefined).length;
  const share = autos > 0 ? Math.max(0, 1 - taken) / autos : 0;
  const fractions = fixed.map((value) => value ?? share);
  const span = (c0: number, c1: number): number => fractions.slice(c0, c1).reduce((a, b) => a + b, 0);

  const at = (value: string, line: number): SourceValue => ({ value, line });
  const container = (kind: 'rows' | 'cols', children: AstNode[], line: number): AstNode => ({
    kind,
    text: '',
    attrs: { arrange: at('split', line) },
    children,
    line,
  });

  const leaf = (cell: Cell): AstNode => {
    const placeholder = PLACEHOLDER.exec(cell.text);
    const definition = placeholder ? definitions.get(placeholder[1]!) : undefined;
    if (definition) {
      definition.used = true;
      const parsed = ctx.parseObjects(definition.source.join('\n'), definition.line);
      // 넣은 오브젝트가 칸의 선에 붙지 않게 여백을 준다. 직접 적은 여백이 이긴다
      for (const object of parsed) {
        object.attrs['padding'] ??= attr('padding') ?? at(CELL_PADDING, definition.line);
      }
      if (parsed.length === 1) return parsed[0]!;
      if (parsed.length > 1) return container('rows', parsed, definition.line);
    }
    const made: AstNode = {
      kind: 'text',
      text: definition ? '' : cell.text,
      attrs: {},
      children: [],
      line: cell.line,
    };
    for (;;) {
      const use = STYLE_USE.exec(made.text);
      if (!use || !ctx.styleNames.has(use[1]!)) break;
      ctx.useStyle(made, use[1]!);
      made.text = made.text.slice(use[0].length).trim();
    }
    const align = aligns[cell.c0] ?? attr('align')?.value;
    if (align) made.attrs['align'] = at(align, (attr('aligns') ?? attr('align'))!.line);
    const padding = attr('padding');
    if (padding) made.attrs['padding'] = padding;
    if (cell.r0 < head || cell.c0 < side) {
      if (headStyle && ctx.styleNames.has(headStyle.value)) ctx.useStyle(made, headStyle.value);
      else if (!headStyle) {
        made.attrs['font-weight'] = at('bold', cell.line);
        made.attrs['fill'] = at('lightgray', cell.line);
      }
    }
    return made;
  };

  /** 네모난 구역을 가로줄이나 세로줄로 끝까지 가를 수 있으면 rows, cols 의 중첩으로 만든다 */
  const carve = (cells: Cell[], r0: number, r1: number, c0: number, c1: number): AstNode | undefined => {
    const inside = cells.filter((cell) => cell.r0 >= r0 && cell.r1 <= r1 && cell.c0 >= c0 && cell.c1 <= c1);
    const only = inside[0];
    if (inside.length === 1 && only && only.r0 === r0 && only.r1 === r1 && only.c0 === c0 && only.c1 === c1) {
      return leaf(only);
    }
    const cut = (from: number, to: number, crosses: (cell: Cell, at: number) => boolean): number[] => {
      const cuts: number[] = [];
      for (let k = from + 1; k < to; k++) if (!inside.some((cell) => crosses(cell, k))) cuts.push(k);
      return cuts;
    };
    const line = inside[0]?.line ?? node.line;
    const across = cut(r0, r1, (cell, k) => cell.r0 < k && cell.r1 > k);
    if (across.length > 0) {
      const parts: AstNode[] = [];
      [r0, ...across].forEach((from, i) => {
        const part = carve(cells, from, across[i] ?? r1, c0, c1);
        if (part) parts.push(part);
      });
      return parts.length === across.length + 1 ? container('rows', parts, line) : undefined;
    }
    const down = cut(c0, c1, (cell, k) => cell.c0 < k && cell.c1 > k);
    if (down.length > 0) {
      const parts: AstNode[] = [];
      const whole = span(c0, c1);
      [c0, ...down].forEach((from, i) => {
        const to = down[i] ?? c1;
        const part = carve(cells, r0, r1, from, to);
        if (!part) return;
        // 크기를 적은 오브젝트를 넣은 칸도 표의 열 폭을 따른다
        part.size = `${Number(((span(from, to) / (whole || 1)) * 100).toFixed(4))}%`;
        parts.push(part);
      });
      return parts.length === down.length + 1 ? container('cols', parts, line) : undefined;
    }
    return undefined;
  };

  let merged = build(true);
  if (!merged) ctx.warn('table-merge', node.line, '합친 칸이 네모가 아님');
  let grid = merged ? carve(merged, 0, rowCount, 0, colCount) : undefined;
  if (merged && !grid) ctx.warn('table-merge', node.line, '가로줄이나 세로줄로 나눌 수 없는 모양');
  if (!grid) {
    merged = build(false)!;
    grid = carve(merged, 0, rowCount, 0, colCount);
  }
  if (!grid) return undefined;
  for (const [name, definition] of definitions) {
    if (!definition.used) ctx.warn('unused-value', definition.line, name);
  }

  // 바깥 틀. 선과 색은 여기서 정하고 안쪽이 물려받는다
  const frame = isFrame(grid) ? grid : container('rows', [grid], node.line);
  delete frame.size;
  frame.line = node.line;
  frame.attrs = {
    ...frame.attrs,
    border: at('solid', node.line),
    divider: attr('divider') ?? at('solid', node.line),
    gap: at('0', node.line),
  };
  for (const [key, value] of Object.entries(node.attrs)) if (!OWN.has(key)) frame.attrs[key] = value;
  if (node.name !== undefined) frame.name = node.name;
  if (node.size !== undefined) frame.size = node.size;
  return frame;
}

/** 표가 만든 틀인가 (칸 하나짜리 표는 틀이 없어 따로 씌운다) */
function isFrame(node: AstNode): boolean {
  return (node.kind === 'rows' || node.kind === 'cols') && node.attrs['arrange']?.value === 'split';
}

export const table: KindDefinition = {
  name: 'table',
  children: 'body',
  countsAsDepth: false,
  shape: false,
  expand,
  anchor: rectAnchor,
  draw: () => '',
  attributeExamples,
  helpExample: 'table {head: 1}\n  | 항목 | 값 |\n  | 응답 시간 | 0.42초 |',
};
