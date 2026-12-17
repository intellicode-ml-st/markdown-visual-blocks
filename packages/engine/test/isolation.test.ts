/** 엔진이 한 블록에서 무너져도 같은 호출의 다른 블록은 결과를 낸다 (ADR-012) */
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/stages/parse', async (original) => {
  const real = await original<typeof import('../src/stages/parse')>();
  const parse: typeof real.parse = (block, ...rest) => {
    if (block.source.includes('해석에서무너짐')) throw new Error('일부러 낸 오류');
    return real.parse(block, ...rest);
  };
  return { ...real, parse };
});
vi.mock('../src/stages/resolve', async (original) => {
  const real = await original<typeof import('../src/stages/resolve')>();
  const resolve: typeof real.resolve = (blocks, registry) => {
    if (blocks.some((b) => !b.fatal && b.roots.some((n) => n.text.includes('채우기에서무너짐')))) {
      throw new Error('일부러 낸 오류');
    }
    return real.resolve(blocks, registry);
  };
  return { ...real, resolve };
});

const { describeBlock, findSlots, render } = await import('../src/index');

const blocksWith = (bad: string) => [
  { id: 'a', source: 'box 정상', startLine: 1 },
  { id: 'bad', source: bad, startLine: 10 },
  { id: 'd', source: 'define 양식\nbox $이름', startLine: 20 },
  { id: 'u', source: 'use 양식\n$이름 = 김', startLine: 30 },
];

describe('한 블록의 내부 오류가 다른 블록을 막지 않는다', () => {
  for (const [stage, bad] of [
    ['해석', 'box 해석에서무너짐'],
    ['채우기', 'box 채우기에서무너짐'],
  ] as const) {
    it(`${stage} 단계`, () => {
      const blocks = blocksWith(bad);
      const result = render({ blocks, mode: 'embedded' }).blocks;
      expect(result.map((b) => b.status)).toEqual(['drawn', 'failed', 'drawn', 'drawn']);
      expect(result[1]!.warnings).toHaveLength(1);
      expect(result[1]!.warnings[0]).toMatchObject({ code: 'internal', severity: 'fatal', line: 10 });
      expect(result[3]!.warnings).toEqual([]);
      expect(() => findSlots(blocks)).not.toThrow();
    });
  }

  it('역할을 묻는 함수도 예외를 내지 않는다', () => {
    expect(describeBlock('box 해석에서무너짐')).toEqual({ role: 'draw', shared: false, refers: false });
  });
});
