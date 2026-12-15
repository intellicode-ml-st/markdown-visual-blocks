import { own } from './dict';
import { createDefaultRegistry } from './kinds';
import { objectAttributes } from './kinds/registry';
import { ATTRIBUTE_CHOICES, BLOCK_ATTRS, COMMON_ATTRS, CONFIG_KEYS } from './tables';

export interface SyntaxItem {
  label: string;
  insert: string;
  example: string;
  kind: 'keyword' | 'attribute' | 'value';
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

/** 커서 앞까지 읽어 글자와 값 영역을 건너뛴다. 본문과 자식 구분은 종류 정의를 따른다. */
export function completeSyntax(
  previous: string[],
  prefix: string,
  suffix: string,
  single: boolean,
): SyntaxItem[] {
  const registry = createDefaultRegistry();
  const parents: { indent: number; head: string }[] = [];
  let first = '';
  let fenced = false;
  for (const raw of previous) {
    const text = raw.trim();
    if (!text || text.startsWith('//')) continue;
    // 본문에 있는 따옴표는 다음 오브젝트의 완성 여부에 영향을 주지 않는다.
    const indent = raw.length - raw.trimStart().length;
    const last = parents.at(-1);
    if (last && last.indent < indent && registry.get(last.head)?.children === 'body') continue;
    if (text === '"""') {
      fenced = !fenced;
      continue;
    }
    if (fenced) continue;
    if (!indent && text === '---') return [];
    first ||= text;
    while (parents.length && parents.at(-1)!.indent >= indent) parents.pop();
    parents.push({ indent, head: text.split(/\s+/, 1)[0]! });
  }
  if (fenced || /^use(?:\s|$)/.test(first) || first === '/help') return [];
  const indent = prefix.length - prefix.trimStart().length;
  const scope = parents.filter((p) => p.indent < indent);
  if (scope.some((p) => registry.get(p.head)?.children === 'body' || p.head === 'use')) return [];
  const parent = scope.at(-1)?.head;
  const line = prefix.trimStart();
  if (line.startsWith('//')) return [];
  const brace = line.lastIndexOf('{');
  const inline = brace >= 0;
  const head = inline ? line.split(/\s+/, 1)[0] : parent;
  const def = head ? registry.get(head) : undefined;
  if (inline && (!/\s$/.test(line.slice(0, brace)) || (!def && head !== 'style' && head !== 'use')))
    return [];
  const fragment = inline ? line.slice(Math.max(brace, line.lastIndexOf(',')) + 1).trimStart() : line;
  const match = /^(?:([A-Za-z][\w-]*)\s*:\s*)?(\/?[A-Za-z-]*)$/.exec(fragment);
  if (!match) return [];
  const [, key, typed = ''] = match;
  const items: SyntaxItem[] = [];
  const config = first === 'config' && !inline && !parent;
  const keys = new Set(config ? [...CONFIG_KEYS, 'hide'] : COMMON_ATTRS);
  if (!config && !inline && !parent) {
    for (const name of BLOCK_ATTRS) if (name !== 'hide' || first.startsWith('define ')) keys.add(name);
  } else if (!config && head !== 'style') {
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
        if (!single || previous.some((l) => /^define\s/.test(l))) keyword('use', 'use 카드');
        if (!indent) keyword('define', 'define 카드\n  box $제목');
      }
      if (!indent) keyword('style', 'style accent {fill: lightblue}');
      if (!first && !indent) {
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
