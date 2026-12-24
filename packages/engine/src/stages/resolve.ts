/**
 * 2 참조, 설정, placeholder 채우기 (syntax-spec 10절).
 * 문서의 모든 블록을 함께 받아, 사용 블록에 정의의 모양을 가져오고 $이름 자리에 값을 채운다.
 * 문서 설정 블록(config)의 값은 다른 블록의 기본으로 깐다.
 */
import { parseAmounts } from '../attrs';
import { joinText } from '../display-text';
import { dict, own } from '../dict';
import type { KindRegistry } from '../kinds/registry';
import type { AstNode, Location, ParsedBlock, SourceValue, TextPart } from '../model';
import { CONFIG_KEYS, MAX_DEPTH, type MessageCode } from '../tables';
import { closest, referenceBudget, referenceHints } from '../suggest';
import { makeWarning } from '../warn';

/** 조각을 쓰는 줄의 종류 이름. 해석 단계가 만들고 여기서 조각으로 바꾼다 */
const USE_KIND = 'use';
const WIDTH = /^(?:\*|\d+(?:\.\d+)?%?)$/;
type Parts = ParsedBlock['parts'];
function clone(node: AstNode): AstNode {
  const attrs: Record<string, SourceValue> = dict();
  for (const [key, value] of Object.entries(node.attrs)) attrs[key] = { ...value };
  const copy: AstNode = { ...node, attrs, children: node.children.map(clone) };
  if (node.values) {
    copy.values = dict();
    for (const [key, value] of Object.entries(node.values)) copy.values[key] = { ...value };
  }
  return copy;
}

// 인용 안에서 조사까지 이름으로 읽었을 때 가장 긴 기존 이름의 끝을 보여 준다.
function variableHint(name: string, values: Record<string, SourceValue>): string | undefined {
  if (name.length > 64) return;
  for (let end = name.length - 1; end > 0; end--) {
    const prefix = name.slice(0, end);
    if (own(values, prefix)) return '${' + prefix + '}' + name.slice(end);
  }
}

// 참조 하나를 한 단계만 채운다. 받은 문자열은 다시 식으로 읽지 않는다.
function fillText(
  parts: TextPart[],
  values: Record<string, SourceValue>,
  used: Set<string>,
  missing?: (name: string, line?: number, hint?: string) => void,
  body = false,
): TextPart[] {
  return parts.map((part) => {
    if (typeof part === 'string') return part;
    const entry = own(values, part.name);
    if (!entry) {
      // 조각에서 못 채운 자리는 바깥 값까지 확인한 뒤에만 알린다.
      const hint = part.hint ?? (part.unbraced ? variableHint(part.name, values) : undefined);
      if (!missing && hint) return { ...part, hint };
      missing?.(part.name, part.line, hint);
      return part;
    }
    used.add(part.name);
    if (entry.reference) return { name: entry.reference, raw: entry.value, line: entry.line };
    return body
      ? entry.value
      : entry.value
          .split('\n')
          .map((s) => s.trim())
          .join('\n');
  });
}

function substitute(
  node: AstNode,
  values: Record<string, SourceValue>,
  used: Set<string>,
  missing?: (name: string, line?: number, hint?: string) => void,
): void {
  if (!node.template) return;
  // 내용 전체가 값 하나면 고칠 곳은 이 줄이 아니라 값을 적은 줄이다. 값이 또 다른 $이름이면 다음 채우기가 덮어쓴다
  const [only, ...others] = node.template;
  if (typeof only === 'object' && others.length === 0) {
    const entry = own(values, only.name);
    if (entry) node.valueLine = entry.line;
  }
  node.template = fillText(node.template, values, used, missing, node.body !== undefined);
  if (node.body !== undefined) node.body = joinText(node.template);
  else node.text = joinText(node.template);
}

export function resolve(blocks: ParsedBlock[], registry: KindRegistry): ParsedBlock[] {
  // 같은 이름의 정의가 둘 이상이면 첫 정의를 쓰고 둘째부터 경고한다
  const definitions = new Map<string, ParsedBlock>();
  const duplicates = new Set<ParsedBlock>();
  for (const block of blocks) {
    if (block.role !== 'define' || block.refName === undefined) continue;
    if (definitions.has(block.refName)) duplicates.add(block);
    else definitions.set(block.refName, block);
  }

  // 문서 설정 블록은 하나만 쓴다. 둘째부터는 경고하고 쓰지 않는다
  const config = blocks.find((b) => b.role === 'config');
  /** 설정의 값을 블록의 기본으로 깐다. 블록에 적은 것이 이긴다 (기본값의 세 층) */
  const defaults: Record<string, SourceValue> = dict();
  const unknownKeys: SourceValue[] = [];
  for (const [key, value] of Object.entries(config?.attrs ?? {})) {
    if (key === 'hide') continue; // 설정 블록 자신의 숨김. 다른 블록의 기본이 아니다
    if (CONFIG_KEYS.has(key)) defaults[key] = value;
    else unknownKeys.push({ value: key, line: value.line });
  }
  /**
   * 블록 맨 위의 증감 표기는 설정값을 기준으로 한다 (syntax-spec 4절).
   * 설정이 font-size: 20 이고 블록이 font-size: +2 이면 22 다. 설정에 그 값이 없으면 엔진 기본값이 기준이다.
   */
  const onConfig = (attrs: Record<string, SourceValue>): Record<string, SourceValue> => {
    const merged: Record<string, SourceValue> = dict();
    for (const [key, attr] of Object.entries(attrs)) {
      merged[key] = attr;
      const base = own(defaults, key);
      const deltas = parseAmounts(attr.value);
      const bases = base ? parseAmounts(base.value) : undefined;
      if (!deltas || !bases || !deltas.every((d) => d.delta)) continue;
      if (deltas.length !== 1 && deltas.length !== bases.length) continue;
      const values = bases.map((b, i) => {
        const d = deltas[deltas.length === 1 ? 0 : i]!;
        const sum = b.value + d.value;
        // 설정도 증감이면 증감끼리 더한다. 기준은 엔진 기본값이다
        if (b.delta) return `${sum >= 0 ? '+' : '-'}${Math.abs(sum)}`;
        return sum < 0 ? undefined : String(sum);
      });
      // 0보다 작아지는 것은 배치 단계가 경고한다. 여기서는 그대로 넘긴다
      if (values.every((v): v is string => v !== undefined))
        merged[key] = { ...attr, value: values.join(' ') };
    }
    return merged;
  };
  const withConfig = (block: ParsedBlock): ParsedBlock =>
    config
      ? {
          ...block,
          attrs: { ...defaults, ...onConfig(block.attrs) },
          dependsOn: [...(block.dependsOn ?? []), config.id],
        }
      : block;

  return blocks.map((block): ParsedBlock => {
    const warnings = [...block.warnings];
    const warn = (
      code: MessageCode,
      line: number,
      arg = '',
      severity: 'recoverable' | 'fatal' = 'recoverable',
      suggestion?: string,
    ): void => {
      warnings.push(makeWarning(code, line, arg, severity, suggestion));
    };

    const depends = new Set<string>();
    const isUse = (node: AstNode): boolean => node.kind === USE_KIND && !registry.get(USE_KIND);
    // 문서 정의를 펼치면 보이는 조각 목록이 달라진다. 최초 오류에서만 후보를 모은다.
    const budget = referenceBudget();
    const hints = new Map<Parts, ReturnType<typeof referenceHints>>();
    const partHint = (name: string, parts?: Parts) => {
      let suggest = hints.get(parts);
      if (!suggest) {
        suggest = referenceHints([definitions.keys(), Object.keys(parts ?? {})], budget);
        hints.set(parts, suggest);
      }
      return suggest(name);
    };

    /**
     * 조각을 쓰는 줄을 조각의 내용으로 바꾼다. parts 는 그 줄이 적힌 블록의 조각들이다.
     * 같은 블록의 조각을 먼저 찾고, 없으면 문서의 정의 블록을 조각으로 쓴다.
     */
    const expand = (
      nodes: AstNode[],
      parts: Parts,
      trail: string[],
      depth: number,
      owner = block.id,
      uses: Location[] = [],
    ): AstNode[] =>
      nodes.flatMap((node): AstNode[] => {
        const def = registry.get(node.kind);
        if (!isUse(node)) {
          if (uses.length) {
            node.origin = { blockId: owner, line: node.line };
            node.uses = uses;
          }
          node.children = expand(
            node.children,
            parts,
            trail,
            depth + (def?.countsAsDepth ? 1 : 0),
            owner,
            uses,
          );
          return [node];
        }
        const name = node.text.trim();
        const local = own(parts, name);
        const outer = local ? undefined : definitions.get(name);
        const key = local ? `${trail[0] ?? ''}/${name}` : `doc/${name}`;
        if (!local && (!outer || outer.fatal)) {
          warn('unknown-part', node.line, name, 'recoverable', partHint(name, parts));
          return [];
        }
        if (trail.includes(key)) {
          warn('part-cycle', node.line, name);
          return [];
        }
        if (outer) depends.add(outer.id);
        const copies = (local ? local.nodes : outer!.roots).map(clone);
        // 값을 채운다. 값이 없는 자리는 그대로 두어 블록의 값(--- 아래)이 채울 수 있게 한다
        const used = new Set<string>();
        const values = node.values ?? {};
        const fillPart = (inner: AstNode): void => {
          if (isUse(inner)) {
            // 조각 안의 $이름 = $담당자는 현재 조각에 주어진 값만 한 번 넘긴다.
            for (const entry of Object.values(inner.values ?? {})) {
              if (!entry.reference) continue;
              const given = own(values, entry.reference);
              if (given) {
                used.add(entry.reference);
                entry.value = given.value;
                entry.line = given.line;
                entry.reference = given.reference;
              }
            }
          } else {
            substitute(inner, values, used);
          }
          // 조각 안쪽의 이름은 바깥에서 가리킬 수 없다. 여러 번 쓰여도 겹치지 않게 지운다
          if (inner.name) inner.localName = inner.name;
          delete inner.name;
          inner.children.forEach(fillPart);
        };
        copies.forEach(fillPart);
        for (const [valueName, value] of Object.entries(values)) {
          if (!used.has(valueName)) warn('unused-value', value.line, valueName);
        }
        const inner = expand(
          copies,
          outer ? outer.parts : parts,
          [outer ? `doc/${name}` : (trail[0] ?? ''), ...trail, key],
          depth,
          outer?.id ?? owner,
          [...uses, { blockId: owner, line: node.line }],
        );
        if (inner.length === 0) return [];
        const root: AstNode =
          inner.length === 1
            ? inner[0]!
            : {
                kind: registry.defaultStack(),
                text: '',
                attrs: {},
                children: inner,
                line: node.line,
                origin: { blockId: outer?.id ?? owner, line: (local ?? outer!).line },
                uses: [...uses, { blockId: owner, line: node.line }],
              };
        root.attrs = { ...(node.inherited ?? {}), ...root.attrs, ...node.attrs };
        root.definitions = [name, ...(root.definitions ?? [])];
        if (node.localName) root.localName = node.localName;
        if (node.name !== undefined) root.name = node.name;
        if (node.size !== undefined) root.size = node.size;
        const deepest = (n: AstNode, at: number): number => {
          const own = at + (registry.get(n.kind)?.countsAsDepth ? 1 : 0);
          return Math.max(own, ...n.children.map((child) => deepest(child, own)));
        };
        if (deepest(root, depth) > MAX_DEPTH) warn('too-deep', node.line, String(MAX_DEPTH));
        return [root];
      });

    /** widths: 좌우로 놓는 자리의 칸 폭을 한 번에 적는다. 위아래로 놓는 자리에 적으면 그 아래의 줄마다 적용한다 */
    const spreadWidths = (nodes: AstNode[]): void => {
      for (const node of nodes) {
        const attr = node.attrs['widths'];
        const flow = registry.get(node.kind)?.flow;
        if (attr && flow) {
          const sizes = attr.value.split(/\s+/).filter(Boolean);
          const bad = sizes.find((size) => !WIDTH.test(size));
          if (bad !== undefined) warn('bad-value', attr.line, `widths: ${attr.value}`);
          else {
            const targets =
              flow === 'row' ? [node] : node.children.filter((c) => registry.get(c.kind)?.flow === 'row');
            for (const target of targets) {
              target.children.forEach((child, i) => {
                const size = sizes[i];
                if (size !== undefined && size !== '*' && child.size === undefined) child.size = size;
              });
            }
          }
          delete node.attrs['widths'];
        }
        spreadWidths(node.children);
      }
    };

    /** 빈자리의 번호를 그려지는 순서대로 다시 매긴다. 조각을 펼치면 같은 번호가 여러 번 나오기 때문이다 */
    const renumber = (nodes: AstNode[]): void => {
      let count = 0;
      const visit = (node: AstNode): void => {
        if (node.slotId !== undefined) node.slotId = `${block.id}:${count++}`;
        node.children.forEach(visit);
      };
      nodes.forEach(visit);
    };
    const withDepends = (resolved: ParsedBlock): ParsedBlock =>
      depends.size > 0
        ? { ...resolved, dependsOn: [...new Set([...(resolved.dependsOn ?? []), ...depends])] }
        : resolved;

    if (block.role === 'define') {
      // 정의 블록은 $이름 이 보이는 그대로 그린다. 양식의 모양을 확인하는 용도다
      if (duplicates.has(block)) warn('duplicate-define', block.line, block.refName);
      if (block.fatal) return withConfig({ ...block, warnings });
      const roots = expand(block.roots.map(clone), block.parts, [`${block.id}`], 0);
      spreadWidths(roots);
      renumber(roots);
      return withConfig(withDepends({ ...block, roots, warnings }));
    }
    if (block.role === 'config') {
      if (block !== config) warn('duplicate-config', block.line);
      else
        for (const key of unknownKeys)
          warn(
            'unknown-attr',
            key.line,
            key.value,
            'recoverable',
            closest(key.value, [...CONFIG_KEYS, 'hide']),
          );
      return { ...block, warnings };
    }
    if (block.role !== 'draw' && block.role !== 'use') return block;
    if (block.fatal) return block;

    let roots = block.roots;
    let connections = block.connections;
    let attrs = block.attrs;
    let definition: ParsedBlock | undefined;
    if (block.role === 'use') {
      definition = block.refName === undefined ? undefined : definitions.get(block.refName);
      if (!definition) {
        warn('unknown-define', block.line, block.refName, 'fatal', partHint(block.refName ?? ''));
        return { ...block, warnings, fatal: true };
      }
      if (definition.fatal) {
        warn('define-broken', block.line, block.refName, 'fatal');
        return { ...block, warnings, fatal: true, dependsOn: [definition.id] };
      }
      if (definition.warnings.length > 0) warn('define-has-errors', block.line, block.refName);
      roots = definition.roots.map(clone);
      connections = definition.connections;
      attrs = definition.attrs;
    } else {
      roots = roots.map(clone);
    }
    roots = expand(
      roots,
      definition ? definition.parts : block.parts,
      [(definition ?? block).id],
      0,
      (definition ?? block).id,
      definition ? [{ blockId: block.id, line: block.line }] : [],
    );
    spreadWidths(roots);
    renumber(roots);

    // $이름 자리에 값을 채운다
    const used = new Set<string>();
    const fill = (node: AstNode): void => {
      substitute(node, block.values, used, (name, line, hint) =>
        warn('missing-value', definition ? block.line : (line ?? node.line), name, 'recoverable', hint),
      );
      node.children.forEach(fill);
    };
    roots.forEach(fill);
    connections = connections.map((conn) => {
      if (!conn.template) return conn;
      const parts = fillText(conn.template, block.values, used, (name, _line, hint) =>
        warn('missing-value', definition ? block.line : conn.line, name, 'recoverable', hint),
      );
      return { ...conn, label: joinText(parts) };
    });
    const title = attrs['title'];
    if (title?.template) {
      const parts = fillText(title.template, block.values, used, (name, _line, hint) =>
        warn('missing-value', definition ? block.line : title.line, name, 'recoverable', hint),
      );
      attrs = { ...attrs, title: { ...title, value: joinText(parts) } };
    }
    for (const [name, value] of Object.entries(block.values)) {
      if (!used.has(name)) warn('unused-value', value.line, name);
    }

    const resolved: ParsedBlock = { ...block, roots, connections, attrs, warnings };
    if (definition) {
      resolved.dependsOn = [definition.id];
      resolved.definedBy = definition.id;
    }
    return withConfig(withDepends(resolved));
  });
}
