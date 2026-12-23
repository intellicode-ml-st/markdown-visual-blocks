import { expect, it } from 'vitest';
import { createEstimator } from '../src';
import { createDefaultRegistry } from '../src/kinds';
import { connect } from '../src/stages/connect';
import { layout } from '../src/stages/layout';
import { parse } from '../src/stages/parse';
import { DEFAULTS } from '../src/tables';

const registry = createDefaultRegistry();
const measurer = createEstimator();

function connected(source: string) {
  const parsed = parse({ id: 'b', source, startLine: 1 }, registry);
  const laid = layout(parsed, { registry, measurer, mode: 'embedded', defaults: DEFAULTS });
  const { lines } = connect(laid, parsed.connections, registry, measurer);
  const a = laid.roots[0]!.children[0]!.box;
  return { lines, middle: a.y + a.height / 2 };
}

it('라벨 자리를 위로 늘려도 맞닿은 상자의 짧은 선은 상자와 같은 만큼만 내려간다', () => {
  // PR #58 리뷰: 짧은 선은 두 끝이 같은 객체라서, 라벨 자리를 늘릴 때 그 점이 두 번 옮겨졌다
  const boxes = 'cols {gap:0}\n  box #a a\n  box #b b\n  box #c c\n#a -> #b\n';
  const plain = connected(boxes + '#a -> #c : OK');
  const tall = connected(boxes + '#a -> #c : OK {font-size:80}');
  expect(tall.middle).toBeGreaterThan(plain.middle); // 큰 라벨이 그림 위로 넘쳐 전체를 내렸다
  const [short, long] = tall.lines;
  expect(short!.from.y).toBeCloseTo(tall.middle);
  expect(short!.to.y).toBeCloseTo(tall.middle);
  expect(long!.from.y).toBeCloseTo(tall.middle);
});
