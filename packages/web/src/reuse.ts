/**
 * 결과 재사용. 입력이 같은 블록은 엔진을 다시 부르지 않는다 (AD-P001).
 * 화면을 만지지 않는다. 엔진을 부르는 함수를 받아서 쓴다.
 *
 * - 다른 블록을 참조하지 않는 블록은 하나씩 따로 그리고 따로 기억한다.
 * - 정의와 사용 블록은 서로의 내용에 따라 결과가 달라지므로 한 묶음으로 그리고 기억한다.
 * - 블록의 위치(줄 번호)만 바뀐 경우에는 다시 그리지 않고 경고의 줄 번호만 옮긴다.
 * - 문서 설정 블록은 모든 블록의 결과를 바꾼다. 설정이 바뀌면 전부 다시 그리고, 엔진을 부를 때마다 함께 넘긴다.
 */
import {
  describeBlock,
  type LayoutNode,
  type Location,
  type BlockResult,
  type BlockTraits,
  type SourceBlock,
} from '@mdv/engine';

export interface ReuseInput extends SourceBlock {
  /** 호스트가 그린 조각의 내용. 같은 원문이라도 조각이 달라지면 높이가 달라진다 */
  fragments: string;
}

interface Remembered {
  id: string;
  startLine: number;
  result: BlockResult;
}

export type RenderBlocks = (blocks: SourceBlock[]) => BlockResult[];

const SEP = '\u0000';

/**
 * 조각의 내용을 비교할 때 쓰는 모양으로 바꾼다.
 * 호스트는 조각을 넣은 뒤에도 표식을 붙였다 뗀다 (불러오는 중인 이미지의 class, 요소 번호, 메뉴용 자료, 코드 블록의 복사 단추).
 * 이런 것은 크기를 바꾸지 않으므로 뺀다. 내용이 늘거나 바뀌는 것(늦게 그려지는 도식)은 그대로 드러난다.
 */
export function fragmentSignature(html: string): string {
  return html
    .replace(/<button\b[\s\S]*?<\/button>/g, '') // 코드 블록에 붙는 복사 단추
    .replace(/\s(?:class|id|tabindex|data-[\w-]+)="[^"]*"/g, '');
}

/** 원문마다 엔진에 한 번만 묻는다. 화면이 바뀔 때마다 같은 원문으로 불린다 */
const traits = new Map<string, BlockTraits>();
const MAX_REMEMBERED = 500;
function traitsOf(source: string): BlockTraits {
  let found = traits.get(source);
  if (!found) {
    if (traits.size >= MAX_REMEMBERED) traits.clear();
    traits.set(source, (found = describeBlock(source)));
  }
  return found;
}

/** 문서의 정의 블록과 한 묶음으로 봐야 하는가. 판정은 엔진이 한다 */
export function usesReference(source: string): boolean {
  return traitsOf(source).refers;
}

/** 문서 설정 블록인가. 설정은 문서의 모든 블록의 결과를 바꾼다 */
export function isConfig(source: string): boolean {
  return traitsOf(source).role === 'config';
}

function moveLayout(layout: LayoutNode[], move: (loc: Location) => Location): LayoutNode[] {
  return layout.map((node) => ({
    ...node,
    source: move(node.source),
    uses: node.uses.map(move),
    children: moveLayout(node.children, move),
  }));
}

function rebase(
  kept: Remembered,
  to: SourceBlock,
  ids: Map<string, { id: string; delta: number }>,
): BlockResult {
  const delta = to.startLine - kept.startLine;
  const prefix = `${kept.id}:`;
  const result = kept.result;
  return {
    ...result,
    id: to.id,
    ...(result.layout
      ? {
          layout: moveLayout(result.layout, (loc) => {
            const moved = ids.get(loc.blockId);
            return moved ? { blockId: moved.id, line: loc.line + moved.delta } : loc;
          }),
        }
      : {}),
    slots: result.slots.map((slot) =>
      slot.slotId.startsWith(prefix)
        ? { ...slot, slotId: `${to.id}:${slot.slotId.slice(prefix.length)}` }
        : slot,
    ),
    warnings: delta === 0 ? result.warnings : result.warnings.map((w) => ({ ...w, line: w.line + delta })),
    dependsOn: result.dependsOn.map((id) => ids.get(id)?.id ?? id),
  };
}

export interface Reuse {
  /** 블록마다 "무엇이 같으면 결과가 같은가"를 나타내는 열쇠. 줄 번호와 블록 번호는 들어가지 않는다 */
  keysOf(inputs: ReuseInput[]): string[];
  /** 결과를 입력 순서대로 돌려준다. force 에 든 블록(과 그 묶음)은 기억을 쓰지 않는다 */
  run(inputs: ReuseInput[], renderBlocks: RenderBlocks, force?: ReadonlySet<string>): BlockResult[];
}

export function createReuse(): Reuse {
  let memory = new Map<string, Remembered[]>();

  const own = (input: ReuseInput): string => `${input.source}${SEP}${input.fragments}`;

  function plan(inputs: ReuseInput[]): {
    keys: string[];
    groupKey: string;
    group: number[];
    configs: number[];
    configKey: string;
  } {
    const group: number[] = [];
    const configs: number[] = [];
    inputs.forEach((input, i) => {
      if (isConfig(input.source)) configs.push(i);
      else if (usesReference(input.source)) group.push(i);
    });
    const configKey = `config${SEP}${configs.map((i) => inputs[i]!.source).join(SEP + SEP)}`;
    // 설정이 있으면 모든 블록의 열쇠에 설정의 내용이 들어간다
    const under = configs.length > 0 ? `${configKey}${SEP}` : '';
    const groupKey = `${under}group${SEP}${group.map((i) => own(inputs[i]!)).join(SEP + SEP)}`;
    const keys = inputs.map((input, i) => {
      if (configs.includes(i)) return `${configKey}${SEP}#${configs.indexOf(i)}`;
      if (group.includes(i)) return `${groupKey}${SEP}#${group.indexOf(i)}`;
      return `${under}${own(input)}`;
    });
    return { keys, groupKey, group, configs, configKey };
  }

  return {
    keysOf: (inputs) => plan(inputs).keys,

    run(inputs, renderBlocks, force = new Set()) {
      const { groupKey, group, configs, configKey } = plan(inputs);
      const under = configs.length > 0 ? `${configKey}${SEP}` : '';
      const configBlocks = configs.map((i) => inputs[i]!);
      const next = new Map<string, Remembered[]>();
      const results = new Array<BlockResult>(inputs.length);
      const plain = (input: ReuseInput): SourceBlock => ({
        id: input.id,
        source: input.source,
        startLine: input.startLine,
      });

      const settle = (key: string, indexes: number[], withConfig = true): void => {
        const members = indexes.map((i) => inputs[i]!);
        const forced = members.some((m) => force.has(m.id));
        // 같은 내용의 블록이 문서에 둘 있으면 이미 이번에 그린 것을 쓴다
        const kept = (!forced && next.get(key)) || (!forced && memory.get(key)) || undefined;
        if (kept && kept.length === members.length) {
          const ids = new Map(
            kept.map((k, n) => [k.id, { id: members[n]!.id, delta: members[n]!.startLine - k.startLine }]),
          );
          indexes.forEach((i, n) => (results[i] = rebase(kept[n]!, inputs[i]!, ids)));
          next.set(key, kept);
          return;
        }
        // 설정 블록을 앞에 붙여 넘기고, 결과에서는 떼어 낸다
        const lead = withConfig ? configBlocks : [];
        const fresh = renderBlocks([...lead, ...members].map(plain)).slice(lead.length);
        next.set(
          key,
          members.map((m, n) => ({ id: m.id, startLine: m.startLine, result: fresh[n]! })),
        );
        indexes.forEach((i, n) => (results[i] = fresh[n]!));
      };

      if (configs.length > 0) settle(configKey, configs, false);
      if (group.length > 0) settle(groupKey, group);
      inputs.forEach((input, i) => {
        if (!group.includes(i) && !configs.includes(i)) settle(`${under}${own(input)}`, [i]);
      });
      // 이번에 쓰인 것만 남긴다. 기억이 문서의 크기를 넘어 자라지 않는다
      memory = next;
      return results;
    },
  };
}
