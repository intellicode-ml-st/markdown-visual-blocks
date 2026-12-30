/**
 * 엔진 진입점. 바깥에서 엔진을 쓰는 유일한 문이다 (의존 규칙 3).
 * 엔진은 상태를 갖지 않고 화면 조작과 파일 접근을 하지 않는다 (의존 규칙 7, ADR-006).
 */
import { readableOn } from './color';
import { createEstimator } from './estimator';
import { createDefaultRegistry } from './kinds';
import type { ImageTable, KindRegistry } from './kinds/registry';
import type { Measurer } from './measurer';
import { own } from './dict';
import type {
  AstNode,
  BlockRole,
  LayoutNode,
  ParsedBlock,
  RenderMode,
  SlotPlacement,
  SourceBlock,
  Warning,
} from './model';
import { connect } from './stages/connect';
import { draw } from './stages/draw';
import { describeLayout, layout } from './stages/layout';
import { parse } from './stages/parse';
import { resolve } from './stages/resolve';
import { DEFAULTS, HELP_SUMMARY, HIDE_VALUES, PALETTES, type ColorScheme } from './tables';
import { closest } from './suggest';
import { makeWarning } from './warn';

export const ENGINE_VERSION = '0.1.1-rc.1';

export interface RenderInput {
  /** 문서의 전용 블록들. 정의와 설정 블록 포함 */
  blocks: SourceBlock[];
  /** 없으면 내장 추정 측정기 */
  measurer?: Measurer;
  /** 미리보기용 배치와 원문 위치를 함께 돌려준다. SVG에는 포함하지 않는다. */
  includeLayout?: boolean;
  mode: RenderMode;
  /** 지정하지 않은 색의 기준. 없으면 문서 삽입은 host, 단독 파일은 fixed (ADR-015) */
  colors?: ColorScheme;
  /**
   * 단독 방식으로 그리되 blocks 가 한 문서의 블록들임을 알린다 (블록 이미지 저장).
   * 문서가 있으므로 define, use, config 를 쓸 수 있다.
   */
  document?: boolean;
  /** 단독 방식에서 그림에 넣을 이미지. 원문에 적힌 경로가 열쇠다. 엔진은 파일을 읽지 않는다 */
  images?: ImageTable;
}

export interface HelpContent {
  /** 줄의 종류와 속성을 간추린 글 */
  summary: string;
  /** 종류마다 예제와 그 그림 */
  examples: { kind: string; source: string; svg: string; width: number; height: number }[];
}

export interface BlockResult {
  id: string;
  /**
   * failed: 구조를 알 수 없는 오류. hidden: hide: yes 를 적은 정의 블록과 설정 블록 (그림도 원문도 보이지 않는다).
   * source: 그림이 없는 블록(설정). 원문을 코드 블록 그대로 보인다. help: /help 블록
   */
  status: 'drawn' | 'failed' | 'hidden' | 'source' | 'help';
  /** 숨긴 설정·정의의 선언 위치. 블록이 이동해도 쓸 수 있게 내용 첫 줄부터의 거리를 담는다. */
  hiddenDeclaration?: { role: 'config'; offset: number } | { role: 'define'; name: string; offset: number };
  help?: HelpContent;
  svg?: string;
  width: number;
  height: number;
  slots: SlotPlacement[];
  layout?: LayoutNode[];
  warnings: Warning[];
  /** 참조한 정의, 설정 블록의 id. 결과 재사용의 비교에 쓴다 */
  dependsOn: string[];
}

export interface RenderResult {
  engineVersion: string;
  blocks: BlockResult[];
}

export interface SlotSource {
  blockId: string;
  slotId: string;
  kind: 'md' | 'image';
  source: string;
  line: number;
  /** 원문이 $이름 하나에 채운 값일 때: 그 값을 적은 줄 */
  valueLine?: number;
}

function failed(id: string, warnings: Warning[]): BlockResult {
  return { id, status: 'failed', width: 0, height: 0, slots: [], warnings, dependsOn: [] };
}

/** 해석하다 엔진이 무너진 블록. 그 블록만 오류로 두고 나머지는 계속한다 (ADR-012) */
function broken(block: SourceBlock, error: unknown): ParsedBlock {
  const reason = error instanceof Error ? error.message : String(error);
  const line = Math.max(1, block.startLine);
  return {
    id: block.id,
    role: 'draw',
    attrs: {},
    roots: [],
    connections: [],
    values: {},
    warnings: [makeWarning('internal', line, reason, 'fatal')],
    fatal: true,
    line,
  };
}

/**
 * 문서의 블록들을 해석한다. 설정 블록이 스타일을 정의했으면 다른 블록이 그것을 쓸 수 있게 다시 해석한다.
 */
function parseAll(blocks: SourceBlock[], registry: KindRegistry): ParsedBlock[] {
  const safely = (block: SourceBlock, shared?: ParsedBlock['styles']): ParsedBlock => {
    try {
      return shared ? parse(block, registry, shared) : parse(block, registry);
    } catch (error) {
      return broken(block, error);
    }
  };
  const first = blocks.map((block) => safely(block));
  const shared = first.find((b) => b.role === 'config')?.styles;
  if (!shared || Object.keys(shared).length === 0) return first;
  return first.map((block, i) => (block.role === 'config' ? block : safely(blocks[i]!, shared)));
}

/**
 * 해석하고 채운다. 채우기는 문서의 블록을 함께 보므로, 무너지면 무너뜨리는 블록을 찾아 그것만 오류로 둔다.
 */
function prepare(blocks: SourceBlock[], registry: KindRegistry): ParsedBlock[] {
  const parsed = parseAll(blocks, registry);
  const attempt = (list: ParsedBlock[]): ParsedBlock[] | undefined => {
    try {
      return resolve(list, registry);
    } catch {
      return undefined;
    }
  };
  const whole = attempt(parsed);
  if (whole) return whole;
  // 원인을 가린다. 드문 길이라 느려도 된다. 먼저 혼자서도 무너지는 블록을 오류로 둔다
  const alone = parsed.map((block, i): ParsedBlock => {
    if (block.fatal) return block;
    try {
      resolve([block], registry);
      return block;
    } catch (error) {
      return broken(blocks[i]!, error);
    }
  });
  const rest = attempt(alone);
  if (rest) return rest;
  // 다른 블록과 만나야 무너지는 경우. 앞에서부터 하나씩 더해 가며, 더했을 때 무너지는 블록을 오류로 둔다
  const kept: ParsedBlock[] = [];
  alone.forEach((block, i) => {
    kept.push(block);
    if (!attempt(kept)) kept[i] = broken(blocks[i]!, '채우기 단계의 오류');
  });
  return attempt(kept) ?? blocks.map((block) => broken(block, '채우기 단계의 오류'));
}

/** /help 의 내용. 종류 정의의 예제를 그대로 그려 보인다 (AD-U003) */
function helpContent(input: RenderInput): HelpContent {
  const registry = createDefaultRegistry();
  const examples = registry.names().map((kind) => {
    const source = registry.get(kind)!.helpExample;
    const block = render({
      blocks: [{ id: 'help', source, startLine: 1 }],
      mode: 'standalone',
      colors: input.colors ?? (input.mode === 'embedded' ? 'host' : 'fixed'),
    }).blocks[0]!;
    return { kind, source, svg: block.svg ?? '', width: block.width, height: block.height };
  });
  return { summary: HELP_SUMMARY, examples };
}

export function render(input: RenderInput): RenderResult {
  const registry = createDefaultRegistry();
  const measurer = input.measurer ?? createEstimator();
  const palette = PALETTES[input.colors ?? (input.mode === 'embedded' ? 'host' : 'fixed')];
  const parsed = prepare(input.blocks, registry);

  const blocks = parsed.map((block, index): BlockResult => {
    const dependsOn = block.dependsOn ?? [];
    const fail = (warnings: Warning[]): BlockResult => ({ ...failed(block.id, warnings), dependsOn });
    const hideBlock = (): BlockResult => {
      const offset = block.line - Math.max(1, input.blocks[index]!.startLine);
      return {
        ...failed(block.id, []),
        status: 'hidden',
        hiddenDeclaration:
          block.role === 'config'
            ? { role: 'config', offset }
            : { role: 'define', name: block.refName!, offset },
        dependsOn,
      };
    };
    try {
      // 단독 파일에는 문서가 없어 참조할 정의가 없다. "정의가 없다"보다 이 안내가 먼저다
      if (block.role === 'use' && input.mode === 'standalone' && !input.document) {
        const own = block.warnings.filter((w) => w.code !== 'unknown-define');
        return fail([...own, makeWarning('no-ref-standalone', block.line, '', 'fatal')]);
      }
      if (block.fatal) return fail(block.warnings);
      if (block.role === 'help') {
        return { ...failed(block.id, block.warnings), status: 'help', help: helpContent(input), dependsOn };
      }
      // 숨김은 명시할 때만 한다 (hide: yes). 정의 블록과 설정 블록에 쓴다 (syntax-spec 10절)
      let hidden = false;
      const hide = block.attrs['hide'];
      if (hide && (block.role === 'define' || block.role === 'config')) {
        if (!HIDE_VALUES.includes(hide.value)) {
          block.warnings.push(
            makeWarning(
              'bad-value',
              hide.line,
              `hide: ${hide.value}`,
              'recoverable',
              closest(hide.value, HIDE_VALUES),
            ),
          );
        } else {
          hidden = hide.value === 'yes' || hide.value === 'true';
        }
      }
      // 설정 블록은 그림이 없다. 원문을 코드 블록 그대로 보인다
      if (block.role === 'config') {
        if (block.warnings.length > 0) return fail(block.warnings);
        return hidden ? hideBlock() : { ...failed(block.id, []), status: 'source', dependsOn };
      }
      if (block.roots.length === 0) {
        return fail([...block.warnings, makeWarning('empty', block.line, '', 'fatal')]);
      }
      const laid = layout(block, {
        registry,
        measurer,
        mode: input.mode,
        defaults: DEFAULTS,
        ...(input.images ? { images: input.images } : {}),
      });
      const connected = connect(laid, block.connections, registry, measurer, block.attrs);
      // 블록의 배경색을 적었으면 그 위에서 읽히는 색을 기본으로 쓴다. 테마를 따르지 않는다 (ADR-015)
      const ink = laid.background ? readableOn(laid.background) : undefined;
      const blockPalette =
        laid.background && ink
          ? {
              background: laid.background,
              fill: 'none',
              text: ink,
              stroke: ink === '#ffffff' ? '#ffffff' : '#333333',
            }
          : palette;
      const svg = draw(
        laid.size,
        laid.roots,
        connected.lines,
        laid.title,
        registry,
        {
          mode: input.mode,
          defaults: DEFAULTS,
          palette: blockPalette,
          ...(input.images ? { images: input.images } : {}),
        },
        ENGINE_VERSION,
      );
      let warnings = [...block.warnings];
      const later = [...laid.warnings, ...connected.warnings];
      if (block.definedBy === undefined) {
        warnings.push(...later);
      } else if (later.length > 0 && !warnings.some((w) => w.code === 'define-has-errors')) {
        // 배치와 연결선의 경고는 정의 블록의 줄을 가리킨다. 그쪽에 표시되므로 여기서는 한 줄로 알린다
        warnings.push(makeWarning('define-has-errors', block.line, block.refName));
      }
      warnings = warnings.sort((a, b) => a.line - b.line);
      // 경고가 하나라도 있으면 숨기지 않고 그려서 알린다
      if (hidden && warnings.length === 0) {
        return hideBlock();
      }
      return {
        id: block.id,
        status: 'drawn',
        svg,
        width: laid.size.width,
        height: laid.size.height,
        slots: laid.slots,
        ...(input.includeLayout ? { layout: describeLayout(laid, registry, block.refName) } : {}),
        warnings,
        dependsOn,
      };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      return fail([...block.warnings, makeWarning('internal', block.line, reason, 'fatal')]);
    }
  });

  return { engineVersion: ENGINE_VERSION, blocks };
}

/**
 * 미리보기 연결부가 빈자리의 원문을 찾을 때 쓴다. 해석과 채우기 단계만 돈다.
 * 사용 블록의 빈자리는 정의와 값을 합쳐야 알 수 있으므로 문서의 블록을 모두 받는다.
 */
export function findSlots(blocks: SourceBlock[]): SlotSource[] {
  const registry = createDefaultRegistry();
  const resolved = prepare(blocks, registry);
  const found: SlotSource[] = [];
  for (const block of resolved) {
    if (block.fatal) continue;
    const walk = (nodes: typeof block.roots): void => {
      for (const node of nodes) {
        const kind = registry.get(node.kind)?.slot;
        if (kind && node.slotId) {
          found.push({
            blockId: block.id,
            slotId: node.slotId,
            kind,
            source: node.body ?? node.text,
            line: node.line,
            ...(node.valueLine === undefined ? {} : { valueLine: node.valueLine }),
          });
        }
        walk(node.children);
      }
    };
    walk(block.roots);
  }
  return found;
}

export interface BlockTraits {
  role: BlockRole;
  /** 문서의 다른 블록이 기대는 블록인가 (문서의 정의, 문서 설정) */
  shared: boolean;
  /** 문서의 정의 블록과 한 묶음으로 봐야 하는가. 정의 블록이거나, 이 블록에 없는 조각을 쓴다 */
  refers: boolean;
  /** 정의 블록의 이름. 이름이 같은 정의는 문서에서 먼저 나온 것만 쓰고 뒤의 것은 중복이다. 정의 블록이 아니거나 이름이 없으면 칸이 없다 */
  name?: string;
}

/**
 * 블록 하나의 역할, 참조 여부, 정의 이름. 해석 단계만 돈다.
 * 무엇이 정의이고 무엇이 참조인지, 정의의 이름이 무엇인지는 엔진이 판단한다. 바깥은 원문을 따로 읽어 짐작하지 않는다.
 */
export function describeBlock(source: string): BlockTraits {
  const registry = createDefaultRegistry();
  const block = parseAll([{ id: 'x', source, startLine: 1 }], registry)[0]!;
  const role = block.role;
  // 조각을 쓰는 줄의 종류 이름. 같은 이름의 종류가 등록되어 있으면 그 종류의 줄이다
  const isUse = (node: AstNode): boolean => node.kind === 'use' && registry.get('use') === undefined;
  const outside = (nodes: AstNode[]): boolean =>
    nodes.some((node) => (isUse(node) && !own(block.parts, node.text.trim())) || outside(node.children));
  const refers =
    role === 'define' ||
    role === 'use' ||
    outside(block.roots) ||
    Object.values(block.parts ?? {}).some((part) => outside(part.nodes));
  const traits: BlockTraits = { role, shared: role === 'define' || role === 'config', refers };
  if (role === 'define' && block.refName !== undefined) traits.name = block.refName;
  return traits;
}

export { createEstimator } from './estimator';
export { DEFAULTS, PALETTES } from './tables';
export { formatWarning, makeWarning } from './warn';
export type { ColorScheme } from './tables';
export type { Measurer, TextStyle } from './measurer';
export type {
  Box,
  LayoutNode,
  LineFix,
  Location,
  BlockRole,
  RenderMode,
  SlotPlacement,
  SourceBlock,
  Warning,
} from './model';
export type { ImageTable } from './kinds/registry';
export { completeSyntax, type SyntaxItem } from './completion';
