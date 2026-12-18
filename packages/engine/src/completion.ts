import {
  ASSIGNMENT,
  CONNECTION,
  leadingStyles,
  inspectBlock,
  isNoise,
  TEXT_FENCE,
  STYLE_USE,
  STYLE_DEFINITION,
  localStyleNames,
  objectPrefix,
} from './block-syntax';
import { scanLine } from './display-text';
import { referenceHints } from './suggest';
import type { SourceBlock } from './model';
import { own } from './dict';
import { createDefaultRegistry } from './kinds';
import { objectAttributes } from './kinds/registry';
import {
  LABEL_KEYS,
  LINE_KEYS,
  ATTRIBUTE_CHOICES,
  BLOCK_ATTRS,
  COMMON_ATTRS,
  CONFIG_KEYS,
  STYLE_ATTRS,
} from './tables';

export interface SyntaxItem {
  label: string;
  insert: string;
  example: string;
  kind: 'keyword' | 'attribute' | 'value';
  /** 오타를 고칠 때만 커서 뒤까지 포함한 기존 토큰을 준다. */
  replace?: string;
}

const examples: Record<string, string> = {
  width: '200',
  height: '100',
  padding: '8 12',
  gap: '16',
  'font-size': '14',
  title: '제목',
  ratio: '16:9',
  id: 'start',
  size: '30%',
  each: 'accent',
  widths: '30% *',
};

/** 실제 해석처럼 첫 설정 블록만 다른 그림에 스타일을 제공한다. */
function sharedStyles(blocks: readonly SourceBlock[]): string[] {
  for (const block of blocks) {
    const lines = block.source.split(/\r?\n/);
    const first = lines.find((line) => !isNoise({ text: line.trim(), indent: 0 }));
    if (first?.trimEnd() !== 'config') continue;
    return lines.flatMap((line) => STYLE_DEFINITION.exec(line.trimEnd())?.[1] ?? []);
  }
  return [];
}

function styleCorrection(line: string, caret: number, styles: ReadonlySet<string>): SyntaxItem[] | undefined {
  const rest = objectPrefix(line, styles).rest;
  const name = STYLE_USE.exec(rest)?.[1];
  if (!name || !/^[\p{L}\p{N}_-]+$/u.test(name)) return;
  const offset = caret - (line.length - rest.length);
  if (offset <= 1 || offset > name.length + 1) return;
  const match = referenceHints([styles])(name);
  if (!match || !STYLE_USE.test('.' + match)) return;
  return [
    {
      label: '.' + match,
      insert: '.' + match,
      kind: 'value',
      replace: '.' + name,
      example: `‘.${name}’ 스타일이 없어 글자로 보입니다. 선택하면 ‘.${match}’ 스타일을 적용합니다.`,
    },
  ];
}

/** 블록 전체로 조각을 찾고 커서 앞까지 읽어 글자와 값 영역을 건너뛴다. */
export function completeSyntax(
  source: string[],
  index: number,
  prefix: string,
  suffix: string,
  single: boolean,
  blocks: readonly SourceBlock[] = [],
): SyntaxItem[] {
  const registry = createDefaultRegistry();
  const lines = source.map((raw) => ({ text: raw.trim(), indent: raw.length - raw.trimStart().length }));
  const current = lines[index];
  if (!current) return [];
  // 조각의 첫 줄을 들여쓴 직후에도 종류를 고를 수 있게 입력 중인 줄을 센다.
  if (!current.text && current.indent) current.text = '?';
  const { start, role, parts } = inspectBlock(lines, registry);
  const hasFirst = start >= 0 && start < index;
  if (hasFirst && (role === 'use' || lines[start]!.text === '/help')) return [];
  const parents: { indent: number; head: string }[] = [];
  let fenced = false;
  for (let i = 0; i < index; i++) {
    const line = lines[i]!;
    if (isNoise(line)) continue;
    const { text, indent } = line;
    if (fenced) {
      if (text === TEXT_FENCE) fenced = false;
      continue;
    }
    // 본문에 있는 따옴표는 다음 오브젝트의 완성 여부에 영향을 주지 않는다.
    while (parents.length && parents.at(-1)!.indent >= indent) parents.pop();
    const last = parents.at(-1);
    if (last && registry.get(last.head)?.children === 'body') continue;
    if (
      text === TEXT_FENCE ||
      (last?.head === 'use' && text.endsWith(TEXT_FENCE) && ASSIGNMENT.exec(text)?.[2] === TEXT_FENCE)
    ) {
      fenced = true;
      continue;
    }
    if (!indent && text === '---') return [];
    // use 아래의 줄은 들여쓰기가 달라도 모두 값이다. 다음 줄의 부모가 되지 않는다.
    if (last?.head === 'use' || last?.head === 'repeat') continue;
    parents.push({ indent, head: text.split(/\s+/, 1)[0]! });
  }
  if (fenced) return [];
  const indent = prefix.length - prefix.trimStart().length;
  const scope = parents.filter((p) => p.indent < indent);
  if (scope.some((p) => registry.get(p.head)?.children === 'body' || p.head === 'use' || p.head === 'repeat'))
    return [];
  const parent = scope.at(-1)?.head;
  const line = prefix.trimStart();
  if (line.startsWith('//')) return [];
  const kind = line.split(/\s+/, 1)[0]!;
  const object = registry.get(kind);
  const body = line.slice(kind.length);
  const styles = new Set<string>();
  if (object && !object.slot && object.children !== 'body' && role !== 'config' && body.includes('.')) {
    for (const name of localStyleNames(lines, registry)) styles.add(name);
    for (const name of sharedStyles(blocks)) styles.add(name);
    const full = current.text.slice(kind.length);
    const correction = styleCorrection(full, body.length, styles);
    if (correction) return correction;
  }
  const scanned = object ? scanLine(body, object, styles) : scanLine(line);
  const outside = object ? kind + scanned.outside : scanned.outside;
  const inside = scanned.inside;
  if (inside) return [];
  const size = /\s@([a-z]*)$/i.exec(line);
  if (size && !outside.includes('{') && 'auto'.startsWith(size[1]!.toLowerCase())) {
    if (registry.get(kind) || kind === 'use' || kind === 'repeat')
      return [{ label: 'auto', insert: 'auto', example: '@auto · 내용 크기', kind: 'value' }];
  }
  const brace = outside.lastIndexOf('{');
  const inline = brace >= 0;
  const conn = inline ? CONNECTION.exec(leadingStyles(outside.slice(0, brace).trim()).rest) : null;
  const head = inline ? line.split(/\s+/, 1)[0] : parent;
  const def = head ? registry.get(head) : undefined;
  if (
    inline &&
    (!/\s$/.test(line.slice(0, brace)) ||
      (!conn && !def && head !== 'style' && head !== 'use' && head !== 'repeat'))
  )
    return [];
  const fragment = inline ? line.slice(Math.max(brace, line.lastIndexOf(',')) + 1).trimStart() : line;
  const match = /^(?:([A-Za-z][\w-]*)\s*:\s*)?(\/?[A-Za-z-]*)$/.exec(fragment);
  if (!match) return [];
  const [, key, typed = ''] = match;
  const items: SyntaxItem[] = [];
  const config = hasFirst && role === 'config' && !inline && !parent;
  const keys = new Set(
    conn
      ? conn[5] === undefined
        ? LINE_KEYS
        : LABEL_KEYS
      : config
        ? [...CONFIG_KEYS, 'hide']
        : head === 'style'
          ? STYLE_ATTRS
          : COMMON_ATTRS,
  );
  if (!config && !inline && !parent) {
    for (const name of BLOCK_ATTRS) if (name !== 'hide' || role === 'define') keys.add(name);
  } else if (!conn && !config && head !== 'style') {
    for (const name of objectAttributes(def)) keys.add(name);
  }
  if (key) {
    if (!keys.has(key)) return [];
    const space = /:\S*$/.test(fragment) ? ' ' : '';
    for (const label of own(ATTRIBUTE_CHOICES, key) ?? []) {
      items.push({ label, insert: space + label, example: `${key}: ${label}`, kind: 'value' });
    }
  } else {
    const keyword = (label: string, example: string) =>
      items.push({ label, insert: label, example, kind: 'keyword' });
    if (!inline) {
      if (!config && (!parent || parent === 'define' || def?.children === 'objects')) {
        for (const name of registry.names()) keyword(name, registry.get(name)!.helpExample);
        if (!single || parts.size) {
          keyword('use', 'use 카드');
          keyword('repeat', 'repeat 카드\n  | $제목 |\n  | 안내 |');
        }
        if (!indent) keyword('define', 'define 카드\n  box $제목');
      }
      if (!indent) keyword('style', 'style accent {fill: lightblue}');
      if (!hasFirst && !indent) {
        if (!single) keyword('config', 'config\nfont-size: 16');
        keyword('/help', '간추린 문법과 예제 보기');
      }
    }
    for (const label of keys) {
      const value = def?.attributeExamples?.[label] ?? examples[label] ?? own(ATTRIBUTE_CHOICES, label)?.[0];
      const insert = /^\s*:/.test(suffix) ? label : label + ': ';
      items.push({ label, insert, example: `${label}: ${value}`, kind: 'attribute' });
    }
  }
  const query = typed.toLowerCase();
  return items.filter((item) => item.label.startsWith(query));
}
