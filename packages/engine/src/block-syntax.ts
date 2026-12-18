import type { KindRegistry } from './kinds/registry';
import type { BlockRole } from './model';

export const VARIABLE_NAME = /[\p{L}_][\p{L}\p{N}_]*/u;
export const ASSIGNMENT = new RegExp('^\\$(' + VARIABLE_NAME.source + ')\\s*=\\s*(.*)$', 'u');
export const ATTRIBUTE = /^([A-Za-z][A-Za-z0-9-]*)\s*:\s*(.*)$/;
export const TEXT_FENCE = '"""';

const ROLE = /^(define|use)(?:\s+(.*))?$/;

interface SourceLine {
  indent: number;
  text: string;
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
        if (match[1] === 'use' && ![...parts.values()].includes(name)) role = 'use';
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

export const STYLE_DEFINITION = /^style\s+([^\s{]+)\s*(?:\{(.*)\})?$/;

/** 자식을 받지 않는 줄에서 한 단계보다 적게 들여쓰면 들여쓰기가 어긋난 형제다. */
export function isOffsetSibling(indent: number, parent: { indent: number }, grand?: { indent: number }) {
  return grand !== undefined && indent - parent.indent < parent.indent - grand.indent;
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
  const parents: { indent: number; head: string; skip: boolean }[] = [];
  let cursor: { parent?: string } | undefined;
  let fenced = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const { text, indent } = line;
    if (fenced) {
      if (text === TEXT_FENCE) fenced = false;
      continue;
    }
    if (i !== index && isNoise(line)) continue;
    while (parents.length && parents.at(-1)!.indent >= indent) parents.pop();
    const parent = parents.at(-1);
    // 본문, 반복 자료와 해석이 무시한 하위 줄에서는 따옴표가 울타리를 열지 않는다.
    if (parent?.skip) continue;
    if (parent?.head === 'use') {
      // 값 줄은 들여쓰기가 달라도 다음 값의 부모가 되지 않는다.
      const value = ASSIGNMENT.exec(text)?.[2];
      const opener = value === undefined ? -1 : assignmentFence(lines, i, value);
      if (opener >= 0) {
        fenced = true;
        i = opener;
      }
      continue;
    }
    if (!indent && text === '---') break;
    if (i === index) cursor = { parent: parent?.head };
    if (isNoise(line) || parent?.head === 'style') continue;
    if (text === TEXT_FENCE) {
      fenced = true;
      continue;
    }
    const head = text.split(/\s+/, 1)[0]!;
    const kind = registry.get(head);
    if (!kind && !indent && head === 'style') {
      const name = STYLE_DEFINITION.exec(text)?.[1];
      if (name) styles.add(name);
    }
    // 여러 줄 글자 안에 적힌 define은 같은 이름의 실제 정의를 가리지 않는다.
    const part = parts.get(i);
    if (part !== undefined) {
      const skip = !part || seenParts.has(part);
      if (!skip) seenParts.add(part);
      parents.push({ indent, head, skip });
      continue;
    }
    // 해석과 같이 조각 줄을 속성보다 먼저 가린다. 예를 들어 use :카드의 :카드는 이름이다.
    if (!kind && head !== 'use' && head !== 'repeat' && ATTRIBUTE.test(text)) continue;
    let skip = kind ? kind.children === 'body' : head !== 'use' && head !== 'style';
    if ((kind || head === 'use') && parent && registry.get(parent.head)?.children === 'none') {
      if (isOffsetSibling(indent, parent, parents.at(-2))) parents.pop();
      else skip = true;
    }
    parents.push({ indent, head, skip });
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
