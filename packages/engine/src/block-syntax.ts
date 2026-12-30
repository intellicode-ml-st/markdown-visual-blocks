import type { KindRegistry } from './kinds/registry';
import type { BlockRole, LineFix } from './model';

export const VARIABLE_NAME = /[\p{L}_][\p{L}\p{N}_]*/u;
export const ASSIGNMENT = new RegExp('^\\$(' + VARIABLE_NAME.source + ')\\s*=\\s*(.*)$', 'u');
export const ATTRIBUTE = /^([A-Za-z][A-Za-z0-9-]*)\s*:\s*(.*)$/;
export const TEXT_FENCE = '"""';

const ROLE = /^(define|use)(?:\s+(.*))?$/;
/** 조각을 쓰는 줄에서 조각 이름 뒤에 오는 것: #이름 .스타일 @크기 {속성} */
const AFTER_PART = /\s+[#.@{].*$/;

interface SourceLine {
  indent: number;
  text: string;
}

/** 들여쓰기의 탭은 해석과 완성에서 모두 공백 두 칸으로 센다. */
export function readSourceLine(source: string) {
  const lead = /^[ \t]*/.exec(source)![0];
  const raw = lead.includes('\t') ? lead.replace(/\t/g, '  ') + source.slice(lead.length) : source;
  return { raw, text: raw.trim(), indent: raw.length - raw.trimStart().length };
}

export const isNoise = (l: SourceLine): boolean => l.text === '' || l.text.startsWith('//');

/** 값의 여는 울타리는 등호 옆이나 빈 줄을 건너뛴 다음 줄에 올 수 있다. */
export function assignmentFence(lines: readonly SourceLine[], index: number, value: string): number {
  if (value === TEXT_FENCE) return index;
  if (value) return -1;
  let next = index + 1;
  while (lines[next]?.text === '') next++;
  return lines[next]?.text === TEXT_FENCE ? next : -1;
}

/** 조각은 쓰는 줄보다 뒤에 정의할 수 있어 해석과 완성 모두 블록 전체에서 먼저 찾는다. */
export function inspectBlock(lines: SourceLine[], registry: KindRegistry, fragment = false) {
  const parts = new Map<number, string>();
  let start = -1;
  let meaningful = 0;
  let nextIndent = 0;
  const canDefine = !registry.get('define');
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i]!;
    if (isNoise(line)) continue;
    if (canDefine && !line.indent && nextIndent > 0) {
      const match = ROLE.exec(line.text);
      if (match?.[1] === 'define') parts.set(i, (match[2] ?? '').trim());
    }
    nextIndent = line.indent;
    start = i;
    meaningful++;
  }

  const first = lines[start];
  let role: BlockRole = 'draw';
  let name = '';
  if (!fragment && first) {
    if (first.text === '/help' && meaningful === 1) role = 'help';
    else if (!first.indent && first.text === 'config') role = 'config';
    else if (!first.indent) {
      const match = ROLE.exec(first.text);
      if (match && !registry.get(match[1]!)) {
        name = (match[2] ?? '').trim();
        if (match[1] === 'define' && !parts.has(start)) role = 'define';
        if (match[1] === 'use' && ![...parts.values()].includes(name.replace(AFTER_PART, ''))) role = 'use';
      }
    }
  }
  return { start, meaningful, parts, role, name };
}

export const CONNECTION =
  /^#([^\s#<>:{}-][^\s#<>:{}]*?)\s*(<->|->|--)\s*#([^\s#<>:{}-][^\s#<>:{}]*)(?:\s+\{([^{}]*)\})?(?:\s*:\s*(.*))?$/;
export const STYLE_USE = /^\.([^\s.{}@#]+)(?:\s+|$)/;

export function leadingStyles(source: string) {
  const names: string[] = [];
  let rest = source;
  for (let match = STYLE_USE.exec(rest); match; match = STYLE_USE.exec(rest)) {
    names.push(match[1]!);
    rest = rest.slice(match[0].length);
  }
  return { names, rest };
}

export const STYLE = /^style(?:\s+(.*))?$/;
export const STYLE_DEFINITION = /^style\s+([^\s{]+)\s*(?:\{(.*)\})?$/;

const OLD_CONNECTION = /^\S+?\s*(?:<->|->|--)\s*\S+/;

/** 0.1.0-rc.1 까지의 표기. 이름 앞에 #이 없어도 되던 연결과, 콜론으로 적던 값 */
const OLD_ENDS = /^#?([^\s#<>:{}-][^\s#<>:{}]*?)(\s*(?:<->|->|--)\s*)#?([^\s#<>:{}-].*)$/;
const OLD_VALUE = new RegExp('^(' + VARIABLE_NAME.source + ')\\s*:\\s*(.*)$', 'u');

/** #을 붙이기만 해서 맞는 연결이 될 때만 고침을 준다. 콜론이 빠졌거나 이어 쓴 연결은 사람이 고른다 */
export function connectionFix(text: string): LineFix | undefined {
  const { rest } = leadingStyles(text);
  const ends = OLD_ENDS.exec(rest);
  if (!ends) return;
  const fixed = `#${ends[1]}${ends[2]}#${ends[3]}`;
  if (fixed !== rest && CONNECTION.test(fixed))
    return { from: text, to: text.slice(0, text.length - rest.length) + fixed };
}

/**
 * 값을 적는 자리 하나의 고침. 이름이 변수 이름으로 쓸 수 있을 때만 준다.
 * filledAt: 이 자리에서 그 이름을 새 표기로 채운 줄. 옛 표기로 적은 줄은 여기서 기억한다
 */
export function valueFixes(filledAt: (name: string) => number | undefined) {
  const old = new Map<string, number>();
  return (text: string, line: number): LineFix | undefined => {
    const value = OLD_VALUE.exec(text);
    if (!value) return;
    const name = value[1]!;
    const overrides = Math.max(filledAt(name) ?? 0, old.get(name) ?? 0);
    old.set(name, line);
    return { from: text, to: `$${name} = ${value[2]}`.trimEnd(), ...(overrides && { overrides }) };
  };
}

/** 조각을 쓰는 줄이 오브젝트 줄로서 갖는 성질 */
const USE_LINE = {
  shape: false,
  children: 'none',
  countsAsDepth: false,
  slot: undefined,
  expand: undefined,
} as const;

/** 조각 이름의 콜론이나 연결선의 repeat를 속성이나 종류로 오인하지 않게 순서를 공유한다. */
export function readStatement(text: string, registry: KindRegistry) {
  const space = text.search(/\s/);
  const head = space < 0 ? text : text.slice(0, space);
  const kind = registry.get(head);
  const useKind = !registry.get('use');
  const isRepeat = useKind && head === 'repeat' && !kind && !OLD_CONNECTION.test(text);
  const isUse = useKind && (head === 'use' || isRepeat);
  const def = isUse ? USE_LINE : kind;
  if (def) return { head, space, def, isUse, isRepeat };
  const attribute = ATTRIBUTE.exec(text);
  if (attribute) return { head, attribute };
  const prefix = leadingStyles(text);
  const conn = CONNECTION.exec(prefix.rest);
  return { head, prefix, conn, badConnection: !conn && OLD_CONNECTION.test(prefix.rest) };
}

/** 속성, 연결선, 여러 줄 글자는 열린 오브젝트를 닫지 않는다. */
export function ownerOf<T extends { indent: number }>(stack: readonly T[], indent: number): T | undefined {
  for (let k = stack.length - 1; k >= 0; k--) {
    if (stack[k]!.indent < indent) return stack[k];
  }
}

/** 새 오브젝트를 열 때만 형제를 닫는다. 한 단계보다 적게 들여쓴 형제도 여기서 맞춘다. */
export function objectParent<T extends { indent: number }>(
  stack: T[],
  indent: number,
  acceptsChildren: (parent: T) => boolean,
) {
  while (stack.length && stack.at(-1)!.indent >= indent) stack.pop();
  const above = stack.at(-1);
  const grand = stack.at(-2);
  if (above && grand && !acceptsChildren(above) && indent - above.indent < above.indent - grand.indent)
    stack.pop();
  return stack.at(-1);
}

/** 해석과 완성에서 같은 줄을 건너뛴다. 커서 뒤에 정의된 스타일도 찾는다. */
export function blockContext(
  lines: readonly SourceLine[],
  registry: KindRegistry,
  parts: ReadonlyMap<number, string>,
  index = -1,
) {
  const styles = new Set<string>();
  const seenParts = new Set<string>();
  const parents: { indent: number; head: string; acceptsChildren: boolean }[] = [];
  let skipDeeperThan = -1;
  let openStyle = false;
  let cursor: { parent?: string; objectLine?: boolean } | undefined;
  let fenced = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const { text, indent } = line;
    if (fenced) {
      if (text === TEXT_FENCE) fenced = false;
      continue;
    }
    if (i !== index && isNoise(line)) continue;
    if (skipDeeperThan >= 0) {
      if (indent > skipDeeperThan) continue;
      skipDeeperThan = -1;
    }
    if (!indent && text === '---') break;
    if (!indent) openStyle = false;
    if (openStyle) {
      if (i === index) cursor = { parent: 'style' };
      continue;
    }
    const parent = ownerOf(parents, indent);
    if (parent?.head === 'use' && !registry.get('use')) {
      // 값 줄은 들여쓰기가 달라도 다음 값의 부모가 되지 않는다.
      const value = ASSIGNMENT.exec(text)?.[2];
      const opener = value === undefined ? -1 : assignmentFence(lines, i, value);
      if (opener >= 0) {
        fenced = true;
        i = opener;
      }
      continue;
    }
    if (i === index) cursor = { parent: parent?.head };
    if (isNoise(line)) continue;
    if (text === TEXT_FENCE) {
      fenced = true;
      continue;
    }
    if (!indent && !registry.get('style') && STYLE.test(text)) {
      const name = STYLE_DEFINITION.exec(text)?.[1];
      if (name) {
        styles.add(name);
        openStyle = true;
      }
      continue;
    }
    // 여러 줄 글자 안에 적힌 define은 같은 이름의 실제 정의를 가리지 않는다.
    const part = parts.get(i);
    if (part !== undefined) {
      parents.length = 0;
      if (!part || seenParts.has(part)) skipDeeperThan = indent;
      else {
        seenParts.add(part);
        parents.push({ indent, head: 'define', acceptsChildren: true });
      }
      continue;
    }
    const statement = readStatement(text, registry);
    if (!statement.def) {
      if (!statement.attribute && !statement.conn && !statement.badConnection) skipDeeperThan = indent;
      continue;
    }
    const owner = objectParent(parents, indent, (p) => p.acceptsChildren);
    // 한 단계보다 적게 들여쓴 형제를 맞춘 다음에야 스타일을 적용할 수 있는 줄인지 안다.
    const accepted = !owner || owner.acceptsChildren;
    if (i === index && cursor) cursor.objectLine = accepted;
    if (!accepted || statement.isRepeat) {
      skipDeeperThan = indent;
      continue;
    }
    const { head, def } = statement;
    parents.push({ indent, head, acceptsChildren: def.children === 'objects' });
    if (def.children === 'body') {
      while (i + 1 < lines.length) {
        const next = lines[i + 1]!;
        if (next.indent <= indent && (next.text || i + 1 === index)) break;
        i++;
      }
    }
  }
  return { styles, cursor };
}

/** #이름 하나와 실제로 정의한 스타일까지만 건너뛴다. 모르는 .이름부터는 일반 글자다. */
export function objectPrefix(source: string, styles: ReadonlySet<string>) {
  let rest = source.trimStart();
  const names: string[] = [];
  let name: string | undefined;
  for (;;) {
    const id = !name && /^#(\S+)\s*/.exec(rest);
    if (id) {
      name = id[1]!;
      rest = rest.slice(id[0].length);
      continue;
    }
    const style = STYLE_USE.exec(rest);
    if (!style || !styles.has(style[1]!)) break;
    names.push(style[1]!);
    rest = rest.slice(style[0].length);
  }
  return { name, names, rest };
}
