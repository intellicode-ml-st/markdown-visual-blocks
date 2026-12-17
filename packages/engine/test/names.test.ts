import { describe, expect, it } from 'vitest';
import { findSlots, render } from '../src/index';

/** 객체가 물려받는 속성의 이름. 사용자가 적는 이름으로 들어와도 값이나 조각, 색으로 읽히면 안 된다 */
const NAMES = ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf'];

const forms = (n: string): string[] => [
  `box $${n}`,
  `md\n  $${n}`,
  `define 카드\n  box 가\nuse ${n}`,
  `define ${n}\n  box 가\nuse ${n}`,
  `use ${n}`,
  `use ${n}\n$${n} = 값`,
  `define ${n}\nbox $${n}`,
  `box #${n} 가\nbox #b 나\n#${n} -> #b`,
  `box 가\n#가 -> #${n}`,
  `style ${n} {fill: red}\nbox .${n} 가`,
  `box .${n} 가`,
  `box 가 {fill: ${n}, stroke: ${n}, border: ${n}, align: ${n}, font-weight: ${n}, overflow: ${n}}`,
  `box 가 {${n}: 1}`,
  `${n}: 1\nbox 가`,
  `${n} 가`,
  `config\n${n}: 1\nstyle ${n} {fill: red}`,
  `image ${n}`,
  `table {head: 1, aligns: ${n}, head-style: ${n}}\n  | .${n} 가 | $${n} |\n  $${n} = box 나`,
  `cols {widths: ${n}, each: ${n}, arrange: ${n}, divider: ${n}}\n  box 가`,
  `title: ${n}\nbackground: ${n}\nbox 가`,
];

describe('물려받는 속성의 이름을 사용자가 적어도 엔진이 무너지지 않는다 (ADR-012)', () => {
  for (const name of NAMES) {
    it(name, () => {
      for (const source of forms(name)) {
        for (const mode of ['embedded', 'standalone'] as const) {
          const blocks = [
            { id: 'ok', source: 'box 정상', startLine: 1 },
            { id: 'x', source, startLine: 10 },
            { id: 'cfg', source: `config\nfill: lightyellow`, startLine: 40 },
          ];
          const result = render({ blocks, mode, document: true, images: {} });
          // 예외 없이 블록마다 결과가 있고, 정상 블록은 그려진다
          expect(result.blocks.map((b) => b.id)).toEqual(['ok', 'x', 'cfg']);
          expect(result.blocks[0]!.status, source).toBe('drawn');
          const mine = result.blocks[1]!;
          expect(
            mine.warnings.filter((w) => w.code === 'internal'),
            source,
          ).toEqual([]);
          // 함수의 글자가 그림에 새어 나오지 않는다
          expect(mine.svg ?? '', source).not.toMatch(/native code|function /);
          expect(() => findSlots(blocks)).not.toThrow();
        }
      }
    });
  }
});
