import type { KindRegistry } from './kinds/registry';
import type { BlockRole } from './model';

export const VARIABLE_NAME = /[\p{L}_][\p{L}\p{N}_]*/u;
export const ASSIGNMENT = new RegExp('^\\$(' + VARIABLE_NAME.source + ')\\s*=\\s*(.*)$', 'u');
export const TEXT_FENCE = '"""';

const ROLE = /^(define|use)(?:\s+(.*))?$/;

interface SourceLine {
  indent: number;
  text: string;
}

export const isNoise = (l: SourceLine): boolean => l.text === '' || l.text.startsWith('//');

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

/** 뒤에서 정의한 이름도 허용한다. 할당 영역의 style 모양 글자는 제외한다. */
export function localStyleNames(lines: readonly SourceLine[], registry: KindRegistry): Set<string> {
  const names = new Set<string>();
  let fenced = false;
  let bodyIndent: number | undefined;
  for (const line of lines) {
    if (isNoise(line)) continue;
    if (fenced) {
      if (line.text === TEXT_FENCE) fenced = false;
      continue;
    }
    // Markdown·표 본문에 적힌 따옴표는 바깥 줄에 영향을 주지 않는다.
    if (bodyIndent !== undefined && line.indent > bodyIndent) continue;
    bodyIndent = undefined;
    if (
      line.text === TEXT_FENCE ||
      (line.indent && line.text.endsWith(TEXT_FENCE) && ASSIGNMENT.exec(line.text)?.[2] === TEXT_FENCE)
    ) {
      fenced = true;
      continue;
    }
    if (registry.get(line.text.split(/\s+/, 1)[0]!)?.children === 'body') bodyIndent = line.indent;
    if (line.indent) continue;
    if (line.text === '---') break;
    const name = STYLE_DEFINITION.exec(line.text)?.[1];
    if (name) names.add(name);
  }
  return names;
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
