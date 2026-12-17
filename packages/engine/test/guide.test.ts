import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { findSlots, render, type SourceBlock } from '../src/index';

/**
 * 가이드의 예제는 문법이 바뀌면 함께 바뀌어야 한다.
 * 가이드 원고의 전용 블록이 모두 경고 없이 그려지는지 본다.
 * 일부러 틀린 예제는 울타리에 "mdv 경고예제" 라고 적는다.
 */
function blocksOf(file: string): { blocks: SourceBlock[]; intended: Set<string> } {
  const text = readFileSync(fileURLToPath(new URL(`../../../${file}`, import.meta.url)), 'utf8');
  const lines = text.split('\n');
  const blocks: SourceBlock[] = [];
  const intended = new Set<string>();
  for (let i = 0; i < lines.length; i++) {
    const open = /^```mdv(\s+\S+)?\s*$/.exec(lines[i]!);
    if (!open) continue;
    const end = lines.indexOf('```', i + 1);
    const id = `b${i}`;
    blocks.push({ id, source: lines.slice(i + 1, end).join('\n'), startLine: i + 2 });
    if (open[1]) intended.add(id);
    i = end;
  }
  return { blocks, intended };
}

describe('가이드의 예제', () => {
  it('단독 파일로 변환한 주문 처리 예제의 단계 이름이 한 줄에 남는다', () => {
    const { blocks } = blocksOf('examples/11-authoring.md');
    const results = render({ blocks, mode: 'standalone', document: true }).blocks;
    for (const block of results.slice(1)) {
      for (const title of ['주문 접수', '결제 확인', '상품 검수'])
        expect(block.svg).toContain(`>${title}</text>`);
    }
  });

  it('주문 처리 예제에서 표 밖의 Markdown과 use가 같은 순서와 내용으로 그려진다', () => {
    const { blocks } = blocksOf('examples/11-authoring.md');
    expect(blocks).toHaveLength(3);
    const { blocks: results } = render({ blocks, mode: 'embedded', includeLayout: true });
    for (const block of results) {
      expect(block.warnings).toEqual([]);
      expect(block.status).toBe('drawn');
      expect(block.layout![0]!.children.map((n) => n.name)).toEqual(['접수', '결제', '검수', '출고']);
    }
    const slots = (block: SourceBlock) => findSlots([block]).map((slot) => slot.source);
    const bodies = slots(blocks[1]!);
    expect(bodies).toHaveLength(4);
    expect(bodies[2]).toContain('**포장 전 확인**\n\n- ');
    expect(slots(blocks[2]!)).toEqual(bodies);
    const plain = blocks[2]!.source.replace(' {fill: lightyellow}', '');
    const draw = (source: string) =>
      render({ blocks: [{ ...blocks[1]!, source }], mode: 'embedded' }).blocks[0]!.svg;
    expect(draw(plain)).toEqual(draw(blocks[1]!.source));
  });

  for (const file of ['docs/guide/syntax.md', 'docs/guide/usage.md']) {
    it(`${file}: 모든 예제가 경고 없이 그려진다`, () => {
      const { blocks, intended } = blocksOf(file);
      expect(blocks.length).toBeGreaterThan(5);
      const result = render({ blocks, mode: 'embedded' });
      for (const block of result.blocks) {
        if (intended.has(block.id)) {
          expect(block.warnings.length, `경고 예제 ${block.id}`).toBeGreaterThan(0);
          continue;
        }
        const first = blocks.find((b) => b.id === block.id)!;
        expect(block.warnings, `${file} ${first.startLine}번째 줄의 예제`).toEqual([]);
        expect(['drawn', 'hidden', 'source', 'help']).toContain(block.status);
      }
    });
  }
});

/**
 * 문법 명세의 예제도 엔진과 어긋나면 안 된다. 명세의 코드 블록(언어 이름 없는 울타리)을 한 문서로 그려 본다.
 * 명세에는 정의와 사용, 설정 블록의 예제가 있어서 함께 그려야 서로를 찾는다.
 */
describe('문법 명세의 예제', () => {
  it('syntax-spec.md: 모든 예제가 경고 없이 그려진다', () => {
    const path = fileURLToPath(new URL('../../../docs/syntax-spec.md', import.meta.url));
    const lines = readFileSync(path, 'utf8').split('\n');
    const blocks: SourceBlock[] = [];
    for (let i = 0; i < lines.length; i++) {
      if (lines[i] !== '```') continue;
      const end = lines.indexOf('```', i + 1);
      expect(end, `${i + 1}번째 줄의 울타리가 닫히지 않음`).toBeGreaterThan(i);
      blocks.push({ id: `b${i}`, source: lines.slice(i + 1, end).join('\n'), startLine: i + 2 });
      i = end;
    }
    expect(blocks.length).toBeGreaterThan(10);
    const result = render({ blocks, mode: 'embedded' });
    for (const block of result.blocks) {
      const first = blocks.find((b) => b.id === block.id)!;
      expect(block.warnings, `syntax-spec.md ${first.startLine}번째 줄의 예제`).toEqual([]);
      expect(['drawn', 'hidden', 'source', 'help']).toContain(block.status);
    }
  });
});

it('그림 교체 안내의 한 줄을 그대로 쓰면 표에 이미지 자리가 생긴다', () => {
  const guide = readFileSync(new URL('../../../docs/guide/syntax.md', import.meta.url), 'utf8');
  const assignment = /`([^`\n]*image \.\/fig-a\.png)`/.exec(guide)?.[1];
  const source = 'table\n  | $그림 |\n  ' + assignment;
  const b = render({ mode: 'embedded', blocks: [{ id: 'image', source, startLine: 1 }] }).blocks[0]!;
  expect(b.warnings).toEqual([]);
  expect(b.slots).toMatchObject([{ source: './fig-a.png' }]);
});
