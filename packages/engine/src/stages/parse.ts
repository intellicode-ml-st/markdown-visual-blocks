/**
 * 1 해석. 원문을 줄 단위로 읽어 오브젝트의 트리로 만든다 (syntax-spec 2~5절, 9~10절).
 * 틀린 줄은 건너뛰고 계속 해석한다. 건너뛴 줄 아래에서 비롯된 경고는 내지 않는다 (ADR-012).
 * 블록 전체를 못 그리는 것은 뒤따르는 모든 줄의 뜻이 바뀌는 경우뿐이다 (닫히지 않은 """ 등).
 */
import {
  ASSIGNMENT,
  assignmentFence,
  ATTRIBUTE,
  CONNECTION,
  connectionFix,
  valueFixes,
  STYLE_USE,
  STYLE_DEFINITION,
  blockContext,
  objectPrefix,
  leadingStyles,
  STYLE,
  readSourceLine,
  readStatement,
  ownerOf,
  objectParent,
  inspectBlock,
  isNoise,
  TEXT_FENCE,
} from '../block-syntax';
import { PLACEHOLDER, readText, scanLine } from '../display-text';
import { splitRow } from '../pipe-row';
import { dict } from '../dict';
import { objectAttributes, type KindRegistry } from '../kinds/registry';
import type {
  AstNode,
  Connection,
  ConnectionKind,
  LineFix,
  ParsedBlock,
  SourceBlock,
  SourceValue,
  Warning,
} from '../model';
import {
  LINE_KEYS,
  LABEL_KEYS,
  COMMON_ATTRS,
  BLOCK_ATTRS,
  CONFIG_KEYS,
  MAX_DEPTH,
  STYLE_ATTRS,
  type MessageCode,
} from '../tables';
import { attributeHint, closest, referenceHints } from '../suggest';
import { makeWarning } from '../warn';

const SEPARATOR = '---';
/** 연결 줄 진단에서 보는 .스타일 하나. 이름의 글자는 STYLE_USE와 같다(.강조:특수, .강조::특수, .:특수 를 받는다).
 *  다만 이름 끝에 붙은 콜론은 라벨 구분으로 본다(.선: 처럼 붙여 쓴 줄은 띄어 쓴 .선 : 과 같은 안내를 받는다) */
const HINT_STYLE = String.raw`\.[^\s.{}@#]*[^\s.{}@#:]`;
/** 연결 줄 진단에서 보는 앞부분: #출발점, 연결 기호, #도착점 */
const HINT_ENDS = String.raw`^#[^\s#<>:{}-][^\s#<>:{}]*?\s*(?:<->|->|--)\s*#[^\s#<>:{}-][^\s#<>:{}]*`;
/** 점만으로 된 낱말(.., ...). STYLE_USE는 점 다음에 이름 글자가 있어야 스타일로 읽으므로 라벨 글자다.
 *  점 하나(. 실패)나 점 뒤에 글자가 붙은 것(..강조, ...대기)은 이름을 빠뜨리거나 점을 더 친 스타일과 가릴 수 없어 넣지 않는다 */
const DOTS_WORD = String.raw`\.{2,}(?=\s|$)`;
/** 양 끝은 맞는데 도착점 뒤에 라벨 글자가 오는 줄(라벨 앞 콜론이 빠짐). 도착점 뒤의 .스타일은 라벨 스타일로 보고 건너뛴다(1번 묶음).
 *  그다음이 {, :, 화살표, #이름이면 라벨이 아니다(연쇄 연결 #a -> #b -> #c 는 콜론으로 고쳐지지 않는다).
 *  점으로 시작하면 점만으로 된 낱말일 때만 라벨이다 */
const LABEL_WITHOUT_COLON = new RegExp(
  String.raw`${HINT_ENDS}((?:\s+${HINT_STYLE})*)\s+(?!<->|->|--|#)(?:[^\s.{:]|${DOTS_WORD})`,
);
/** 선 속성 뒤에서 스타일을 건너뛴 나머지가 라벨 글자로 시작하는지. LABEL_WITHOUT_COLON과 같은 글자를 보되 { 는 라벨 속성으로 본다 */
const LABEL_AFTER_LINE_ATTRS = new RegExp(String.raw`^(?!<->|->|--|#)(?:[^:.]|${DOTS_WORD})`);
/** 양 끝은 맞는데 도착점 뒤의 .스타일 다음에 콜론이 오는 줄. 해석 단계는 그 스타일이 선의 것인지 라벨의 것인지 모른다.
 *  이름 끝에 붙은 콜론은 뒤가 공백이나 줄 끝일 때만 구분으로 본다(.강조:실패 는 이름이 강조:실패 인 스타일이다) */
const STYLES_BEFORE_COLON = new RegExp(String.raw`${HINT_ENDS}(?:\s+${HINT_STYLE})+(?:\s+:|:(?=\s|$))`);
/** 선 속성의 닫는 } 뒤. 앞의 .스타일(1번 묶음)과 나머지(2번 묶음)로 나눈다. 스타일에 콜론을 붙여 써도(.선: 실패) 스타일로 본다.
 *  붙은 콜론은 STYLES_BEFORE_COLON과 같이 뒤가 공백이나 줄 끝일 때만 구분으로 본다.
 *  s 플래그: 줄은 LF와 CRLF로만 나누므로 줄 안에 CR, U+2028, U+2029가 남을 수 있다. 나머지가 이들을 넘어야 언제나 맞는다 */
const AFTER_LINE_ATTRS = new RegExp(String.raw`^((?:${HINT_STYLE}(?:\s+|(?=:(?:\s|$))|$))*)(.*)$`, 's');
const SIZE = /(?:^|\s)@(\S+)$/;
const SIZE_VALUE = /^(?:auto|\d+(?:\.\d+)?%?)$/;
interface Line {
  indent: number;
  text: string;
  /** 문서 기준 줄 번호 */
  line: number;
  /** 앞 공백을 그대로 둔 원문 (탭은 공백으로 바꾼 것) */
  raw: string;
}

interface Open {
  indent: number;
  node: AstNode;
  /** 이 오브젝트에 속한 줄들이 쓰는 들여쓰기 */
  childIndent?: number;
  depth: number;
}

function indentOf(raw: string): number {
  return raw.length - raw.trimStart().length;
}

function dedent(lines: string[]): string {
  const kept = [...lines];
  while (kept.length > 0 && kept[kept.length - 1]!.trim() === '') kept.pop();
  while (kept.length > 0 && kept[0]!.trim() === '') kept.shift();
  let common = Infinity;
  for (const line of kept) {
    if (line.trim() !== '') common = Math.min(common, indentOf(line));
  }
  if (!Number.isFinite(common)) common = 0;
  return kept.map((line) => line.slice(common)).join('\n');
}

export type SharedStyles = Record<string, Record<string, SourceValue>>;

/** 조각을 쓰는 줄. 등록된 종류가 아니라 해석 단계가 아는 줄 모양이다. 채우기 단계가 조각으로 바꾼다 */
const USE_KIND = 'use';

/**
 * shared: 문서 설정 블록이 정의한 스타일.
 * fragment: 블록 전체가 아니라 오브젝트 줄 몇 개를 해석한다 (종류가 자신을 풀 때). 첫 줄로 역할을 가리지 않는다.
 */
export function parse(
  block: SourceBlock,
  registry: KindRegistry,
  shared: SharedStyles = {},
  fragment = false,
): ParsedBlock {
  const objectKeys = (kind: string) => [...COMMON_ATTRS, ...objectAttributes(registry.get(kind))];
  const warnings: Warning[] = [];
  const result: ParsedBlock = {
    id: block.id,
    role: 'draw',
    attrs: dict(),
    roots: [],
    connections: [],
    values: dict(),
    warnings,
    fatal: false,
    line: block.startLine > 0 ? block.startLine : 1,
  };
  const warn = (
    code: MessageCode,
    line: number,
    arg = '',
    severity: Warning['severity'] = 'recoverable',
    suggestion?: string,
    fix?: LineFix,
  ): void => {
    warnings.push(makeWarning(code, line, arg, severity, suggestion, fix));
    if (severity === 'fatal') result.fatal = true;
  };

  const base = block.startLine > 0 ? block.startLine : 1;
  const lines: Line[] = block.source.split(/\r?\n/).map((source, index) => {
    const parsed = readSourceLine(source);
    const line = base + index;
    if (parsed.raw !== source) warn('tab', line);
    return { ...parsed, line };
  });

  /** from 의 다음 줄부터 닫는 """ 까지 모은다. 닫는 줄의 위치를 돌려준다. 없으면 -1 */
  function collectFenced(from: number): { body: string[]; end: number } {
    const body: string[] = [];
    for (let j = from + 1; j < lines.length; j++) {
      if (lines[j]!.text === TEXT_FENCE) return { body, end: j };
      body.push(lines[j]!.raw);
    }
    return { body, end: -1 };
  }

  /** 값을 적는 자리마다의 고침 */
  const fixesBy = new Map<Record<string, SourceValue>, ReturnType<typeof valueFixes>>();

  /** 조각에서만 오른쪽의 단일 변수를 바깥 참조로 본다. 최종 값과 여러 줄은 원문이다. */
  function assignment(i: number, into: Record<string, SourceValue>, local = false): number {
    const l = lines[i]!;
    const match = ASSIGNMENT.exec(l.text);
    if (!match) {
      let valueFix = fixesBy.get(into);
      if (!valueFix) fixesBy.set(into, (valueFix = valueFixes((name) => into[name]?.line)));
      warn('bad-value-line', l.line, l.text, 'recoverable', undefined, valueFix(l.text, l.line));
      return i;
    }
    const value = match[2]!;
    const opener = assignmentFence(lines, i, value);
    const entry: SourceValue = { value, line: l.line };
    if (opener >= 0) {
      const fenced = collectFenced(opener);
      if (fenced.end < 0) {
        warn('unclosed-text', lines[opener]!.line, '', 'fatal');
        return lines.length;
      }
      entry.value = dedent(fenced.body);
      i = fenced.end;
    } else if (local) {
      const ref = PLACEHOLDER.exec(value)?.[1];
      if (ref) entry.reference = ref;
    }
    into[match[1]!] = entry;
    return i;
  }

  function parseValues(from: number): void {
    for (let i = from; i < lines.length; i++) if (!isNoise(lines[i]!)) i = assignment(i, result.values);
  }

  // 본문, 경로, 여러 줄은 전체가 하나의 자리일 때만 채운다.
  function rawContent(node: AstNode) {
    const raw = (node.body ?? node.text).trim();
    const name = PLACEHOLDER.exec(raw)?.[1];
    if (name) node.template = [{ name, raw }];
    else delete node.template;
  }

  /** each 는 묶음 줄에 직접 적는다(syntax-spec 4절). 스타일 정의에 적으면 읽는 자리에서 그 줄에 경고하고 넣지 않는다.
   *  다 읽은 뒤에 고르면 뒤의 정의나 줄이 덮은 앞 줄을 놓친다 */
  function putStyleAttr(style: Record<string, SourceValue>, key: string, value: SourceValue) {
    if (key === 'each') {
      const hint = '스타일이 아닌 묶음 줄에 직접 적으세요. 예) cols {each: 이름}';
      warn('unknown-attr', value.line, 'each', 'recoverable', hint);
      return;
    }
    style[key] = value;
  }

  function parseStyleAttrs(text: string, line: number, style: Record<string, SourceValue>) {
    const read: Record<string, SourceValue> = dict();
    parseInlineAttrs(text, line, read);
    for (const [key, value] of Object.entries(read)) putStyleAttr(style, key, value);
  }

  // 반대쪽에서만 쓰는 키라면 구분자만 고쳐도 유효한 속성이 되지 않는다.
  function positionHint(key: string, allowed: Iterable<string>) {
    if (allowed === LINE_KEYS && LABEL_KEYS.includes(key)) return '콜론 뒤 라벨의 속성에 적으세요.';
    if (allowed === LABEL_KEYS && LINE_KEYS.includes(key)) return '도착점 뒤 선의 속성에 적으세요.';
  }

  function parseInlineAttrs(
    text: string,
    line: number,
    into: Record<string, SourceValue>,
    keys: Iterable<string> = STYLE_ATTRS,
  ): void {
    for (const part of text.split(',')) {
      const piece = part.trim();
      if (piece === '') continue;
      const match = ATTRIBUTE.exec(piece);
      if (!match) {
        warn(
          'bad-attr',
          line,
          piece,
          'recoverable',
          positionHint(piece.split(/[\s:=]/, 1)[0]!, keys) ?? attributeHint(piece, keys),
        );
        continue;
      }
      into[match[1]!] = { value: (match[2] ?? '').trim(), line };
    }
  }

  const {
    start: firstIndex,
    meaningful,
    parts: partLines,
    role,
    name: refName,
  } = inspectBlock(lines, registry, fragment);
  let start = firstIndex;
  if (start < 0) return result;
  const first = lines[start]!;
  result.line = first.line;
  result.role = role;
  if (role === 'help') return result;
  if (role === 'config') {
    // 설정 블록: 키: 값 줄과 스타일 정의만 받는다 (syntax-spec 10절)
    result.styles = dict();
    let open: Record<string, SourceValue> | undefined;
    for (const l of lines.slice(start + 1)) {
      if (isNoise(l)) continue;
      const attribute = ATTRIBUTE.exec(l.text);
      const inStyle = l.indent > 0 && open !== undefined;
      if (inStyle && open && attribute) {
        putStyleAttr(open, attribute[1]!, { value: (attribute[2] ?? '').trim(), line: l.line });
        continue;
      }
      open = undefined;
      const style = l.indent === 0 ? STYLE_DEFINITION.exec(l.text) : null;
      if (style) {
        if (result.styles[style[1]!]) warn('duplicate-style', l.line, style[1]!);
        open = {};
        if (style[2] !== undefined) parseStyleAttrs(style[2], l.line, open);
        result.styles[style[1]!] = open;
      } else if (attribute && l.indent === 0) {
        result.attrs[attribute[1]!] = { value: (attribute[2] ?? '').trim(), line: l.line };
      } else {
        warn(
          'bad-config-line',
          l.line,
          l.text,
          'recoverable',
          attributeHint(l.text, inStyle ? STYLE_ATTRS : [...CONFIG_KEYS, 'hide']),
        );
      }
    }
    return result;
  }
  if (role === 'define' || role === 'use') {
    if (refName === '') {
      warn('missing-ref-name', first.line, role, 'fatal');
      return result;
    }
    result.refName = refName;
    start += 1;
    if (role === 'use') {
      parseValues(start);
      return result;
    }
  }

  const stack: Open[] = [];
  /** 이름은 조각마다 따로 센다. 조각 안의 이름은 바깥의 같은 이름과 겹치지 않는다 */
  const namesBy = new Map<AstNode | undefined, Set<string>>();
  const namesIn = (scope: AstNode | undefined): Set<string> => {
    let found = namesBy.get(scope);
    if (!found) namesBy.set(scope, (found = new Set()));
    return found;
  };
  /** 지금 읽는 줄이 속한 조각. 조각 밖이면 undefined */
  const scopeNow = (): AstNode | undefined => stack.find((open) => partNodes.has(open.node))?.node;
  /** 조각의 정의를 담는 임시 오브젝트와, 조각을 쓰는 줄 */
  const partNodes = new Set<AstNode>();
  const useNodes = new Set<AstNode>();
  const childrenOf = (node: AstNode): 'none' | 'objects' | 'body' | undefined =>
    partNodes.has(node) ? 'objects' : useNodes.has(node) ? 'none' : registry.get(node.kind)?.children;
  /** 종류가 자신을 다른 오브젝트로 푸는 일은 스타일을 다 모은 뒤에 한다 */
  const pending: { node: AstNode; siblings: AstNode[] }[] = [];

  // 연결선과 라벨도 나중에 정의한 스타일을 쓸 수 있다.
  const pendingLines: { connection: Connection; lineNames: string[]; labelNames: string[] }[] = [];

  // 스타일: 블록 안에서 이름을 붙여 둔 속성 묶음 (syntax-spec 6절).
  // 정의의 위치는 쓰는 곳의 앞이든 뒤든 상관없다. 이름만 먼저 모으고, 적용은 끝에서 한다
  const hasStyleKind = registry.get('style') !== undefined;
  const styles = new Map<string, Record<string, SourceValue>>(Object.entries(shared));
  const styleNames = hasStyleKind ? new Set<string>() : blockContext(lines, registry, partLines).styles;
  for (const name of styles.keys()) styleNames.add(name);
  const localStyles = new Set<string>();
  const applied = new Map<AstNode, string[]>();
  let openStyle: Record<string, SourceValue> | undefined;
  let skipDeeperThan = -1;
  let slotCount = 0;

  function noteChildIndent(owner: Open | undefined, l: Line): void {
    if (!owner) return;
    if (owner.childIndent === undefined) owner.childIndent = l.indent;
    else if (owner.childIndent !== l.indent) warn('indent-mismatch', l.line);
  }

  /** id 와 size 는 #이름, @크기 를 풀어 적은 것이다 (syntax-spec 4절) */
  function shorthand(node: AstNode, key: string, attr: SourceValue): boolean {
    if (key === 'id') {
      const name = attr.value.replace(/^#/, '');
      if (name === '') return true;
      const names = namesIn(scopeNow());
      if (names.has(name) && node.name !== name) warn('duplicate-name', attr.line, name);
      names.add(name);
      node.name = name;
      return true;
    }
    if (key === 'size') {
      const size = attr.value.replace(/^@/, '');
      if (SIZE_VALUE.test(size)) node.size = size;
      else warn('bad-size', attr.line, size);
      return true;
    }
    return false;
  }

  /** 중간 영역 없이 자료 행마다 조각 사용 한 개를 같은 자리에 넣는다. */
  function repeat(from: number, template: AstNode, siblings: AstNode[]): number {
    const first = lines[from]!;
    let end = from;
    const rows: Line[] = [];
    while (end + 1 < lines.length) {
      const next = lines[end + 1]!;
      if (!isNoise(next) && next.indent <= first.indent) break;
      if (!isNoise(next)) rows.push(next);
      end++;
    }
    if (!template.text) return end;
    const header = rows.shift();
    const keys = header?.text.startsWith('|') ? splitRow(header.text) : [];
    const invalid = keys.find((key) => key !== '#' && key !== '.' && !PLACEHOLDER.test(key));
    if (!keys.length || invalid !== undefined || new Set(keys).size !== keys.length) {
      warn('repeat-header', header?.line ?? first.line);
      return end;
    }
    if (!rows.length) warn('repeat-empty', header!.line);
    for (const row of rows) {
      const cells = row.text.startsWith('|') ? splitRow(row.text) : [];
      if (cells.length !== keys.length) {
        warn('repeat-columns', row.line, `${keys.length}칸 필요, ${cells.length}칸 입력`);
        continue;
      }
      const values: Record<string, SourceValue> = dict();
      const item: AstNode = {
        ...template,
        attrs: { ...template.attrs },
        children: [],
        values,
        line: row.line,
      };
      const styles = [...(applied.get(template) ?? [])];
      keys.forEach((key, i) => {
        const value = cells[i]!;
        if (key === '#') {
          if (value && !/^#[^\s#<>:-][^\s#<>:]*$/.test(value)) warn('repeat-name', row.line, value);
          else if (value) shorthand(item, 'id', { value, line: row.line });
        } else if (key === '.') {
          for (const token of value.split(/\s+/).filter(Boolean)) {
            if (STYLE_USE.test(token)) styles.push(token.slice(1));
            else warn('repeat-style', row.line, token);
          }
        } else {
          const reference = PLACEHOLDER.exec(value)?.[1];
          values[key.slice(1)] = { value, line: row.line, reference };
        }
      });
      applied.set(item, styles);
      useNodes.add(item);
      siblings.push(item);
    }
    return end;
  }

  for (let i = start; i < lines.length; i++) {
    const l = lines[i]!;
    if (isNoise(l)) continue;
    if (skipDeeperThan >= 0) {
      if (l.indent > skipDeeperThan) continue;
      skipDeeperThan = -1;
    }
    if (l.indent === 0 && l.text === SEPARATOR) {
      parseValues(i + 1);
      break;
    }

    // 스타일 정의: style 이름 {속성} 또는 아래에 들여쓴 속성 줄
    if (l.indent === 0) openStyle = undefined;
    else if (openStyle) {
      const attribute = ATTRIBUTE.exec(l.text);
      if (attribute)
        putStyleAttr(openStyle, attribute[1]!, { value: (attribute[2] ?? '').trim(), line: l.line });
      else warn('bad-attr', l.line, l.text, 'recoverable', attributeHint(l.text, STYLE_ATTRS));
      continue;
    }
    const styleLine = !hasStyleKind && l.indent === 0 ? STYLE.exec(l.text) : null;
    if (styleLine) {
      const parts = STYLE_DEFINITION.exec(l.text);
      if (!parts) {
        warn('bad-style', l.line, l.text);
        continue;
      }
      if (localStyles.has(parts[1]!)) warn('duplicate-style', l.line, parts[1]!);
      localStyles.add(parts[1]!);
      openStyle = {};
      if (parts[2] !== undefined) parseStyleAttrs(parts[2], l.line, openStyle);
      styles.set(parts[1]!, openStyle);
      continue;
    }

    // 조각의 정의를 연다
    if (partLines.has(i)) {
      const name = partLines.get(i)!;
      stack.length = 0;
      if (name === '') {
        warn('missing-ref-name', l.line, 'define');
        skipDeeperThan = l.indent;
        continue;
      }
      result.parts ??= dict();
      if (result.parts[name]) {
        warn('duplicate-define', l.line, name);
        skipDeeperThan = l.indent;
        continue;
      }
      const holder: AstNode = { kind: 'define', text: name, attrs: {}, children: [], line: l.line };
      partNodes.add(holder);
      result.parts[name] = { nodes: holder.children, line: l.line };
      stack.push({ indent: l.indent, node: holder, depth: 0 });
      continue;
    }

    const parent = ownerOf(stack, l.indent);
    if (parent && useNodes.has(parent.node)) {
      i = assignment(i, (parent.node.values ??= dict()), true);
      continue;
    }

    // 여러 줄 글자
    if (l.text === TEXT_FENCE) {
      const fenced = collectFenced(i);
      if (fenced.end < 0) {
        warn('unclosed-text', l.line, '', 'fatal');
        break;
      }
      if (!parent) warn('stray-text', l.line);
      else if (childrenOf(parent.node) === 'body') parent.node.body = dedent(fenced.body);
      else parent.node.text = fenced.body.map((raw) => raw.trim()).join('\n');
      if (parent) rawContent(parent.node);
      i = fenced.end;
      continue;
    }

    const statement = readStatement(l.text, registry);
    const { head, space, def, isUse, isRepeat } = statement;
    if (!def) {
      const { attribute, prefix, conn, badConnection } = statement;
      if (attribute) {
        noteChildIndent(parent, l);
        const value: SourceValue = { value: (attribute[2] ?? '').trim(), line: l.line };
        if (!parent && attribute[1] === 'title') {
          const parsed = readText(value.value, l.line, warn);
          value.value = parsed.text;
          value.template = parsed.template;
        }
        if (!parent || !shorthand(parent.node, attribute[1]!, value)) {
          (parent ? parent.node.attrs : result.attrs)[attribute[1]!] = value;
        }
        continue;
      }
      if (conn) {
        if (l.indent > 0 && stack[0] && partNodes.has(stack[0].node)) {
          warn('part-connection', l.line);
          continue;
        }
        if (l.indent > 0) warn('connection-indent', l.line);
        const connection: Connection = {
          from: conn[1]!,
          to: conn[3]!,
          kind: conn[2] as ConnectionKind,
          line: l.line,
        };
        if (conn[4] !== undefined)
          parseInlineAttrs(conn[4], l.line, (connection.lineAttrs = dict()), LINE_KEYS);
        const label = leadingStyles((conn[5] ?? '').trim());
        let source = label.rest;
        const { outside } = scanLine(source);
        const attrs = /(?:^|\s)\{([^{}]*)\}$/.exec(outside);
        if (attrs) {
          const open = outside.lastIndexOf('{');
          parseInlineAttrs(source.slice(open + 1, -1), l.line, (connection.labelAttrs = dict()), LABEL_KEYS);
          source = source.slice(0, open).trim();
        } else if (/(?:^|\s)\{[^}]*$/.test(outside)) {
          warn('unclosed-brace', l.line);
          source = source.slice(0, outside.lastIndexOf('{')).trim();
        }
        if (source) {
          const parsed = readText(source, l.line, warn);
          connection.label = parsed.text;
          if (parsed.template) connection.template = parsed.template;
        }
        pendingLines.push({ connection, lineNames: prefix.names, labelNames: label.names });
        result.connections.push(connection);
        continue;
      }
      if (badConnection) {
        const open = prefix.rest.indexOf('{');
        const ends = open > 0 && CONNECTION.exec(prefix.rest.slice(0, open).trimEnd());
        let problem = '';
        if (ends && ends[5] === undefined) {
          const close = prefix.rest.indexOf('}', open);
          if (!/\s/.test(prefix.rest[open - 1]!)) problem = 'space';
          else if (close < 0) problem = 'brace';
          else {
            // 닫는 } 뒤의 .스타일은 건너뛰고 본다. 그다음이 화살표나 #이름이면 라벨이 아니라 연쇄 연결이다(콜론을 넣으면 "-> #c"가 라벨이 된다).
            // 스타일 다음에 라벨 글자가 오면 선 속성이 없는 줄과 같은 라벨 스타일 안내를 낸다.
            // 스타일로 읽지 못한 점(.강조->#c)은 점만으로 된 낱말(...)이 아니면 라벨 글자로 보지 않는다(선 속성이 없는 줄과 같다).
            // { 는 남긴다: 선 속성을 이미 썼으면 뒤의 { 는 라벨 속성이고, 라벨 속성의 자리는 콜론 뒤다
            const [, styles, rest] = AFTER_LINE_ATTRS.exec(prefix.rest.slice(close + 1).trimStart())!;
            if (LABEL_AFTER_LINE_ATTRS.test(rest!)) problem = styles ? 'label-style-colon' : 'colon';
            // 스타일 다음이 콜론이면 선 속성이 없는 줄과 같이 두 자리를 함께 알린다
            else if (styles && rest!.startsWith(':')) problem = 'style-before-colon';
          }
        } else {
          const label = LABEL_WITHOUT_COLON.exec(prefix.rest);
          // 라벨 스타일을 건너뛰었으면 스타일도 콜론 뒤에 둔다고 알린다. 글자 앞에만 넣으면 선 스타일이 된다
          if (label) problem = label[1] ? 'label-style-colon' : 'label-colon';
          // 스타일 다음이 콜론이면 출발점 앞으로만 보내지 않는다. 라벨의 스타일이었다면 경고 없이 글자색이 빠진다
          else if (STYLES_BEFORE_COLON.test(prefix.rest)) problem = 'style-before-colon';
        }
        warn('bad-connection', l.line, problem, 'recoverable', undefined, connectionFix(l.text));
        continue;
      }
      const choices = [...registry.names(), USE_KIND, 'repeat'];
      if (l.indent === 0) {
        choices.push('style', 'define');
        if (l === first && !fragment) {
          choices.push('config');
          if (meaningful === 1) choices.push('/help');
        }
      }
      const keys = parent ? objectKeys(parent.node.kind) : [...COMMON_ATTRS, ...BLOCK_ATTRS];
      const hint = attributeHint(l.text, keys) ?? closest(head, choices);
      warn('unknown-line', l.line, head, 'recoverable', hint);
      skipDeeperThan = l.indent;
      continue;
    }

    // 오브젝트 줄: 종류 #이름 내용 @크기 {속성}
    let rest = space < 0 ? '' : l.text.slice(space).trim();
    const node: AstNode = {
      kind: isRepeat ? USE_KIND : head,
      text: '',
      attrs: dict(),
      children: [],
      line: l.line,
    };

    const inline: Record<string, SourceValue> = dict();
    let { outside } = scanLine(rest, def, styleNames);
    if (outside.endsWith('}')) {
      const open = outside.lastIndexOf('{');
      if (open >= 0 && (open === 0 || /\s/.test(rest[open - 1]!))) {
        parseInlineAttrs(rest.slice(open + 1, -1), l.line, inline, objectKeys(head));
        rest = rest.slice(0, open).trim();
      }
    } else {
      const open = outside.search(/(?:^|\s)\{[^}]*$/);
      if (open >= 0) {
        warn('unclosed-brace', l.line);
        rest = rest.slice(0, open).trim();
      }
    }
    outside = outside.slice(0, rest.length);
    const size = SIZE.exec(outside);
    if (size) {
      if (SIZE_VALUE.test(size[1]!)) node.size = size[1]!;
      else warn('bad-size', l.line, size[1]!);
      rest = rest.slice(0, size.index).trim();
    }
    // 조각을 쓰는 줄은 조각의 이름이 먼저 온다: use 이름 #이름 .스타일
    let partName = '';
    if (isUse) {
      const target = /^(\S+)\s*(.*)$/.exec(rest);
      partName = target?.[1] ?? '';
      rest = (target?.[2] ?? '').trim();
      if (partName === '') warn('missing-ref-name', l.line, head);
    }
    if (isRepeat && rest) {
      for (const token of rest.split(/\s+/)) {
        if (token.startsWith('.')) {
          const name = token.slice(1);
          if (styleNames.has(name)) applied.set(node, [...(applied.get(node) ?? []), name]);
          else warn('unknown-style', l.line, name);
        } else if (token.startsWith('#')) warn('repeat-name', l.line);
        else warn('bad-attr', l.line, token);
      }
      rest = '';
    } else {
      const prefix = objectPrefix(rest, styleNames);
      if (prefix.name) node.name = prefix.name;
      if (prefix.names.length) applied.set(node, prefix.names);
      rest = prefix.rest;
    }

    if (def.children === 'body') {
      const bodyLines: string[] = [];
      let j = i + 1;
      for (; j < lines.length; j++) {
        const next = lines[j]!;
        if (next.text !== '' && next.indent <= l.indent) break;
        if (next.text !== '' && node.bodyLine === undefined) node.bodyLine = next.line;
        bodyLines.push(next.raw);
      }
      const inner = bodyLines.filter((raw) => raw.trim() !== '');
      const fencedBody =
        inner.length >= 2 &&
        inner[0]!.trim() === TEXT_FENCE &&
        inner[inner.length - 1]!.trim() === TEXT_FENCE;
      const body = fencedBody
        ? dedent(
            bodyLines.slice(
              bodyLines.indexOf(inner[0]!) + 1,
              bodyLines.lastIndexOf(inner[inner.length - 1]!),
            ),
          )
        : dedent(bodyLines);
      node.body = rest ? (body ? `${rest}\n${body}` : rest) : body;
      i = j - 1;
    } else {
      if (isUse) node.text = partName;
      else if (def.slot || !def.shape) node.text = rest;
      else Object.assign(node, readText(rest, l.line, warn));
    }

    if (!isUse && (def.slot || def.children === 'body')) rawContent(node);
    const owner = objectParent(stack, l.indent, (p) => childrenOf(p.node) === 'objects');
    if (owner && childrenOf(owner.node) !== 'objects') {
      warn('no-children', l.line, owner.node.kind);
      skipDeeperThan = l.indent;
      continue;
    }
    noteChildIndent(owner, l);

    const depth = (owner?.depth ?? 0) + (def.countsAsDepth ? 1 : 0);
    if (def.countsAsDepth && depth > MAX_DEPTH) warn('too-deep', l.line, String(MAX_DEPTH));
    if (node.name) {
      const names = namesIn(scopeNow());
      if (names.has(node.name)) warn('duplicate-name', l.line, node.name);
      names.add(node.name);
    }
    // 한 줄 속성은 먼저 넣는다. 뒤에 오는 속성 줄이 같은 키를 덮어쓴다 (syntax-spec 4절)
    for (const [key, value] of Object.entries(inline)) {
      if (isRepeat && key === 'id') warn('repeat-name', l.line);
      else if (!shorthand(node, key, value)) node.attrs[key] = value;
    }
    if (def.slot) node.slotId = `${block.id}:${slotCount++}`;
    if (isUse) useNodes.add(node);

    const siblings = owner ? owner.node.children : result.roots;
    if (isRepeat) {
      i = repeat(i, node, siblings);
      continue;
    }
    siblings.push(node);
    if (def.expand) pending.push({ node, siblings });
    stack.push({ indent: l.indent, node, depth });
  }

  // 편의 표기인 종류를 다른 오브젝트들로 푼다. 스타일 이름을 다 모은 뒤라 정의의 위치와 무관하다
  const sharedNow = Object.fromEntries(styles);
  for (const { node, siblings } of pending) {
    const replaced = registry.get(node.kind)?.expand?.(node, {
      warn: (code, line, arg, fix) => warn(code, line, arg, 'recoverable', undefined, fix),
      styleNames,
      useStyle: (target, name) => applied.set(target, [...(applied.get(target) ?? []), name]),
      parseObjects: (source, line) => {
        const sub = parse({ id: block.id, source, startLine: line }, registry, sharedNow, true);
        warnings.push(...sub.warnings);
        if (sub.fatal) result.fatal = true;
        return sub.roots;
      },
    });
    const at = siblings.indexOf(node);
    if (replaced && at >= 0) {
      if (replaced !== node) replaced.sourceKind = node.kind;
      siblings[at] = replaced;
      // 줄에 적은 .스타일은 바뀐 오브젝트가 이어받는다
      const carried = applied.get(node);
      if (carried && replaced !== node) applied.set(replaced, [...carried, ...(applied.get(replaced) ?? [])]);
    }
  }

  // 스타일 적용. 우선순위: 오브젝트에 직접 적은 속성 > 오브젝트의 .스타일 > 부모의 each
  const styleHint = referenceHints([styles.keys()]);
  const fromStyles = (list: string[], line: number): Record<string, SourceValue> => {
    const merged: Record<string, SourceValue> = dict();
    for (const name of list) {
      const style = styles.get(name);
      if (style) Object.assign(merged, style);
      else warn('unknown-style', line, name, 'recoverable', styleHint(name));
    }
    return merged;
  };
  // 한 스타일을 양쪽에서 쓸 수 있다. 해당 자리의 속성만 골라 직접 속성보다 먼저 적용한다.
  for (const { connection, lineNames, labelNames } of pendingLines) {
    function apply(key: 'lineAttrs' | 'labelAttrs', names: string[], allowed: string[]) {
      const direct = connection[key];
      if (!direct && !names.length) return;
      const merged: Record<string, SourceValue> = dict();
      for (const [k, v] of Object.entries(fromStyles(names, connection.line))) {
        if (allowed.includes(k)) merged[k] = v;
      }
      for (const [k, v] of Object.entries(direct ?? {})) {
        if (allowed.includes(k)) merged[k] = v;
        else warn('unknown-attr', v.line, k, 'recoverable', positionHint(k, allowed) ?? closest(k, allowed));
      }
      connection[key] = merged;
    }
    apply('lineAttrs', lineNames, LINE_KEYS);
    apply('labelAttrs', labelNames, LABEL_KEYS);
  }

  const applyStyles = (nodes: AstNode[], each: Record<string, SourceValue>): void => {
    for (const node of nodes) {
      const own = node.attrs;
      if (useNodes.has(node)) {
        // 부모의 each 는 조각 자신의 속성보다 약하다. 따로 넘겨 채우기 단계가 순서를 지킨다
        node.inherited = each;
        node.attrs = { ...fromStyles(applied.get(node) ?? [], node.line), ...own };
      } else {
        node.attrs = { ...each, ...fromStyles(applied.get(node) ?? [], node.line), ...own };
      }
      const forChildren = own['each'];
      delete node.attrs['each'];
      applyStyles(
        node.children,
        forChildren ? fromStyles(forChildren.value.split(/[\s,]+/).filter(Boolean), forChildren.line) : {},
      );
    }
  };
  if (!hasStyleKind) {
    applyStyles(result.roots, {});
    for (const part of Object.values(result.parts ?? {})) applyStyles(part.nodes, {});
  }

  return result;
}
