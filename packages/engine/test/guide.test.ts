import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { render, type SourceBlock } from '../src/index';

/**
 * 가이드의 예제는 문법이 바뀌면 함께 바뀌어야 한다.
 * 가이드 원고의 전용 블록이 모두 경고 없이 그려지는지 본다.
 * 일부러 틀린 예제는 울타리에 "mdv 경고예제" 라고 적는다.
 */
function blocksOf(file: string): { blocks: SourceBlock[]; intended: Set<string> } {
  const text = readFileSync(fileURLToPath(new URL(`../../../docs/guide/${file}`, import.meta.url)), 'utf8');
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
  for (const file of ['syntax.md', 'usage.md']) {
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
