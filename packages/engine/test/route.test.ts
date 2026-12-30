import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createEstimator, render } from '../src';
import { createDefaultRegistry } from '../src/kinds';
import type { Box, ConnectorLine, PlacedNode, Point } from '../src/model';
import { findRoute } from '../src/route';
import { connect } from '../src/stages/connect';
import { layout } from '../src/stages/layout';
import { parse } from '../src/stages/parse';
import { DEFAULTS } from '../src/tables';

const registry = createDefaultRegistry();
const measurer = createEstimator();

function routed(source: string) {
  const parsed = parse({ id: 'b', source, startLine: 1 }, registry);
  const laid = layout(parsed, { registry, measurer, mode: 'embedded', defaults: DEFAULTS });
  const { lines, warnings } = connect(laid, parsed.connections, registry, measurer, parsed.attrs);
  const boxes: Record<string, Box> = {};
  const nodes: PlacedNode[] = [];
  const walk = (p: PlacedNode): void => {
    nodes.push(p);
    if (p.node.name) boxes[p.node.name] = p.box;
    p.children.forEach(walk);
  };
  laid.roots.forEach(walk);
  const paths = lines.map((l) => [l.from, ...(l.bends ?? []), l.to]);
  return { laid, lines, warnings, boxes, nodes, paths };
}

const segments = (path: Point[]): [Point, Point][] => path.slice(1).map((p, i) => [path[i]!, p]);
/** 선이 상자 안을 지나는가. 가장자리에 닿기만 한 것은 뺀다 */
const crosses = (path: Point[], b: Box): boolean =>
  segments(path).some(
    ([p, q]) =>
      Math.max(p.x, q.x) > b.x + 0.1 &&
      Math.min(p.x, q.x) < b.x + b.width - 0.1 &&
      Math.max(p.y, q.y) > b.y + 0.1 &&
      Math.min(p.y, q.y) < b.y + b.height - 0.1,
  );
const straight = (path: Point[]): boolean => segments(path).every(([p, q]) => p.x === q.x || p.y === q.y);
/** 두 길이 같은 줄 위에서 겹치는 길이 */
const overlap = (a: Point[], b: Point[]): number =>
  Math.max(
    0,
    ...segments(a).flatMap(([p, q]) =>
      segments(b).map(([r, s]) => {
        const along = p.y === q.y && r.y === s.y && p.y === r.y ? 'x' : 'y';
        if (along === 'y' && !(p.x === q.x && r.x === s.x && p.x === r.x)) return 0;
        return (
          Math.min(Math.max(p[along], q[along]), Math.max(r[along], s[along])) -
          Math.max(Math.min(p[along], q[along]), Math.min(r[along], s[along]))
        );
      }),
    ),
  );

const outline = ({ x, y, width, height }: Box): Point[] => [
  { x, y },
  { x: x + width, y },
  { x: x + width, y: y + height },
  { x, y: y + height },
  { x, y },
];
/** 자식을 담은 도형의 제목 글자가 놓이는 자리 */
const titleOf = ({ box, style, lines = [], lineHeight = 0 }: PlacedNode): Box => {
  const width = Math.max(
    ...lines.map((l) => measurer.measureText(l, { fontSize: style.fontSize, bold: style.bold }).width),
  );
  const x = {
    left: box.x + style.padding.left,
    center: box.x + (box.width - width) / 2,
    right: box.x + box.width - style.padding.right - width,
  }[style.align];
  return { x, y: box.y + style.padding.top, width, height: lines.length * lineHeight };
};
/** 라벨 글자가 놓이는 자리 */
const areaOf = (label: NonNullable<ConnectorLine['label']>): Box => {
  const { width, lineHeight } = measurer.measureText(label.text, {
    fontSize: label.fontSize,
    bold: label.bold,
  });
  const x = label.at.x - { start: 0, middle: width / 2, end: width }[label.anchor];
  return { x, y: label.at.y - lineHeight / 2, width, height: lineHeight };
};
const overlaps = (a: Box, b: Box): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const three = 'cols {gap: 40}\n  box #a 요청\n  box #b 검사\n  box #c 저장\n';

describe('꺾인 선이 다른 오브젝트를 피한다', () => {
  const cases: [string, string, string[]][] = [
    ['가로로 늘어놓은 상자 (#71)', three + '#a -> #c {route: elbow}', ['b']],
    ['세로로 쌓은 상자', 'rows\n  box #a 가\n  box #b 나\n  box #c 다\n#a -> #c {route: elbow}', ['b']],
    [
      '폭을 꽉 채운 칸',
      'cols\n  box #a 가 @30%\n  box #b 나 @40%\n  box #c 다 @30%\n#a -> #c {route: elbow}',
      ['b'],
    ],
    [
      '높이를 고정한 그림',
      'ratio: 16:9\nrows\n  box #a 가 @30%\n  box #b 나 @40%\n  box #c 다 @30%\n#a -> #c {route: elbow}',
      ['b'],
    ],
    ['글자', 'cols {gap: 40}\n  box #a 가\n  text #b 나\n  box #c 다\n#a -> #c {route: elbow}', ['b']],
    ['md', 'cols\n  box #a 가 @25%\n  md #b\n    본문\n  box #c 다 @25%\n#a -> #c {route: elbow}', ['b']],
    [
      '다른 묶음',
      'cols {gap: 40}\n  box #a 가\n  group #b 묶음\n    box 나\n  box #c 다\n#a -> #c {route: elbow}',
      ['b'],
    ],
    [
      '표',
      'cols {gap: 40}\n  box #a 가 @20%\n  table #b\n    | 하나 | 둘 |\n    | 셋 | 넷 |\n  box #c 다 @20%\n#a -> #c {route: elbow}',
      ['b'],
    ],
    [
      '배경이 있는 영역',
      'cols {gap: 40}\n  box #a 가\n  rows #b {fill: lightblue}\n    box 나\n    box 라\n  box #c 다\n#a -> #c {route: elbow}',
      ['b'],
    ],
  ];
  it.each(cases)('%s', (_, source, avoided) => {
    const { paths, boxes, warnings, laid } = routed(source);
    const [path] = paths;
    expect(warnings).toEqual([]);
    expect(path!.length).toBeGreaterThan(2);
    expect(straight(path!)).toBe(true);
    for (const name of [...avoided, 'a', 'c']) expect(crosses(path!, boxes[name]!), name).toBe(false);
    for (const p of path!) {
      expect(p.x).toBeGreaterThan(0);
      expect(p.x).toBeLessThan(laid.size.width);
      expect(p.y).toBeGreaterThan(0);
      expect(p.y).toBeLessThan(laid.size.height);
    }
  });

  it.each(registry.names().filter((n) => registry.get(n)!.shape))('%s 의 변에서 나가고 들어온다', (kind) => {
    const { paths, boxes } = routed(
      `cols {gap: 40}\n  ${kind} #a 가\n  box #b 나\n  ${kind} #c 다\n#a -> #c {route: elbow}`,
    );
    const path = paths[0]!;
    expect(crosses(path, boxes['b']!)).toBe(false);
    for (const [end, b] of [
      [path[0]!, boxes['a']!],
      [path.at(-1)!, boxes['c']!],
    ] as const) {
      expect(end.x).toBeCloseTo(b.x + b.width / 2, 1);
      expect([b.y, b.y + b.height].some((y) => Math.abs(y - end.y) < 0.01)).toBe(true);
    }
  });

  it('묶음 안의 상자와 바깥을 잇는 선은 그 묶음의 테두리만 지난다', () => {
    const { paths, boxes } = routed(
      'cols {gap: 40}\n  box #u 사용자\n  group #g 서버\n    box #a 인증\n    box #o 주문\n#u -> #o {route: elbow}',
    );
    expect(crosses(paths[0]!, boxes['a']!)).toBe(false);
    expect(crosses(paths[0]!, boxes['o']!)).toBe(false);
    expect(straight(paths[0]!)).toBe(true);
  });

  it('제목 위로 올라가지 않는다', () => {
    const { paths, laid } = routed('title: 제목\n' + three + '#a -> #c {route: elbow}');
    const title = laid.title!;
    for (const p of paths[0]!) expect(p.y).toBeGreaterThan(title.y + title.lines.length * title.lineHeight);
  });

  it('무작위 배치에서 구간은 모두 가로나 세로이고, 상자를 지나지 않으며, 다시 그려도 같다', () => {
    const scene = fc.tuple(
      fc.array(
        fc.array(fc.constantFrom('box', 'circle', 'diamond', 'text'), { minLength: 1, maxLength: 4 }),
        {
          minLength: 1,
          maxLength: 4,
        },
      ),
      fc.constantFrom(24, 30, 60),
      fc.array(fc.tuple(fc.nat(), fc.nat()), { minLength: 1, maxLength: 4 }),
    );
    fc.assert(
      fc.property(scene, ([rows, gap, pairs]) => {
        const count = rows.flat().length;
        let n = 0;
        const source = [
          `rows {gap: ${gap}}`,
          ...rows.flatMap((row) => [
            `  cols {gap: ${gap}}`,
            ...row.map((kind) => `    ${kind} #n${n} 글${'자'.repeat(n++ % 5)}`),
          ]),
          ...pairs.map(([a, b]) => `#n${a % count} -> #n${b % count} {route: elbow}`),
        ].join('\n');
        const { paths, boxes } = routed(source);
        expect(routed(source).paths).toEqual(paths);
        pairs.forEach(([a, b], i) => {
          if (a % count === b % count) return;
          expect(straight(paths[i]!), source).toBe(true);
          for (const box of Object.values(boxes)) expect(crosses(paths[i]!, box), source).toBe(false);
        });
      }),
      { seed: 71, numRuns: 300 },
    );
  });
});

describe('꺾인 선의 모양', () => {
  it('마주 보고 사이가 비었으면 직선이다. 간격이 좁아도 돌아가지 않는다', () => {
    for (const gap of [4, 10, 24, 60]) {
      const { lines } = routed(`cols {gap: ${gap}}\n  box #a 가\n  box #b 나\n#a -> #b {route: elbow}`);
      expect(lines[0]!.bends, `gap ${gap}`).toBeUndefined();
    }
  });

  it('오가는 두 선은 서로 겹치지 않는다', () => {
    const { paths } = routed(three + '#a -> #c {route: elbow}\n#c -> #a {route: elbow}');
    expect(overlap(paths[0]!, paths[1]!)).toBeLessThanOrEqual(0);
    const near = routed(
      'cols {gap: 40}\n  box #a 가\n  box #b 나\n#a -> #b {route: elbow}\n#b -> #a {route: elbow}',
    );
    expect(overlap(near.paths[0]!, near.paths[1]!)).toBeLessThanOrEqual(0);
  });

  it('직선으로 둔 선과도 겹치지 않는다. 적은 차례와 상관없다', () => {
    const [go, back] = ['#a -> #b', '#b -> #a {route: elbow}'];
    for (const order of [
      [go, back],
      [back, go],
    ]) {
      const { paths, lines } = routed(['cols {gap: 40}\n  box #a 가\n  box #b 나', ...order].join('\n'));
      expect(lines.filter((l) => l.bends)).toHaveLength(1);
      expect(overlap(paths[0]!, paths[1]!)).toBeLessThanOrEqual(0);
    }
  });

  it.each([
    ...[24, 32, 40, 47].map((gap) => [
      `반씩 나눈 두 칸, 간격 ${gap}`,
      `cols {gap: ${gap}}\n  box #a 요청 @50%\n  box #b 검사 @50%\n`,
    ]),
    ...[400, 2000, 30000, 3_000_000].map((height) => [
      `위아래로 놓은 높이 ${height}`,
      `rows\n  box #a 요청 {height: ${height}}\n  box #b 검사 {height: ${height}}\n`,
    ]),
  ])('상자가 커서 멀리 돌아가도 가는 선과 겹치지 않는다: %s', (_, boxes) => {
    for (const way of ['', ' {route: elbow}']) {
      const { paths } = routed(`${boxes}#a -> #b${way}\n#b -> #a {route: elbow}`);
      expect(overlap(paths[0]!, paths[1]!), way).toBeLessThanOrEqual(0);
    }
  });

  it('다른 선이 자리를 차지해 돌아가는 길이 비싸도 가는 선과 겹치지 않는다', () => {
    const boxes = ['a', 'b', 'c'].map((name) => `  box #${name} 글 {height: 8000}`);
    const links = ['#a -> #c', '#c -> #a', '#a -> #c', '#a -> #b', '#b -> #a'].map(
      (link) => `${link} {route: elbow}`,
    );
    const { paths } = routed(['rows', ...boxes, ...links].join('\n'));
    expect(overlap(paths[3]!, paths[4]!)).toBeLessThanOrEqual(0);
  });

  it.each([
    [
      '선이 많아 돌아가는 길이 비싼 그림',
      'rows',
      '40 14 04 05 14 03 03 51 41 31 15 40 51 31 40 03 31 50 03 15 24 42',
    ],
    ['간격이 좁아 덜 띄워야 남은 변에 닿는 그림', 'rows {gap: 16}', '01 20 02 02 34 45'],
  ])('남은 변으로 갈 길이 있으면 같은 짝이 쓴 변을 다시 쓰지 않는다: %s', (_, head, links) => {
    const pairs = links.split(' ');
    const { paths } = routed(
      [
        head,
        ...[0, 1, 2, 3, 4, 5].map((i) => `  box #n${i} 글`),
        ...pairs.map(([a, b]) => `#n${a} -> #n${b} {route: elbow}`),
      ].join('\n'),
    );
    for (const pair of ['24', '02']) {
      const ends = paths.flatMap((path, i) =>
        [...pairs[i]!].sort().join('') === pair ? [path[0]!, path.at(-1)!] : [],
      );
      expect(new Set(ends.map((p) => `${p.x} ${p.y}`)).size, pair).toBe(ends.length);
    }
  });

  const steps =
    'cols\n  round #w 구조를 적는다\n  round #p 미리보기에서 본다\n  round #e 이미지로 내보낸다\n';
  const grid = 'rows\n  cols\n    box #a 가\n    box #b 나\n  cols\n    box #c 다\n    box #d 라\n';
  it.each([
    ['들어오는 변', steps + '#w -> #p\n#p -> #e\n#w -> #e {route: elbow}'],
    ['나가는 변', grid + '#b -> #d\n#b -> #c {route: elbow}'],
    ['한 선이 들어온 변으로 다른 선이 나감', grid + '#d -> #a {route: elbow}\n#b -> #d'],
    ['바로 잇는 선을 뒤에 적음', 'route: elbow\n' + steps + '#w -> #e\n#w -> #p\n#p -> #e'],
    [
      '비키는 길이 조금 더 멂',
      'cols\n  box #a 가\n  box #b 나\n  box #c 다 {width: 200}\n#b -> #c\n#a -> #c {route: elbow}',
    ],
  ])('다른 오브젝트로 가는 선이 닿은 변을 비킨다: %s', (_, source) => {
    const { paths } = routed(source);
    paths.forEach((path, i) => {
      for (const other of paths.slice(i + 1)) expect(overlap(path, other)).toBe(0);
    });
  });

  it('비키는 길이 훨씬 멀면 다른 선이 닿은 변을 함께 쓴다', () => {
    const { paths, boxes } = routed(
      'cols\n  box #a 가 {width: 80}\n  box #b 나 {width: 80}\n  box #c 다 {width: 600}\n#b -> #c\n#a -> #c {route: elbow}',
    );
    expect(paths[1]!.length).toBeGreaterThan(2);
    expect(paths[1]!.at(-1)).toEqual(paths[0]!.at(-1));
    expect(paths[1]!.at(-1)!.x).toBeCloseTo(boxes.c!.x);
  });

  it('상자 사이를 지날 때는 가운데로 간다', () => {
    const { boxes, lines } = routed(
      'rows {gap: 40}\n  cols {gap: 60}\n    box #a 가\n    box #b 나\n  cols {gap: 60}\n    box #c 다\n    box #d 라\n#a -> #d {route: elbow}',
    );
    const middle = (boxes.a!.y + boxes.a!.height + boxes.d!.y) / 2;
    expect(lines[0]!.bends!.map((p) => p.y)).toEqual([expect.closeTo(middle, 2), expect.closeTo(middle, 2)]);
  });

  it.each([
    ['비어 있는 영역은 지나간다', '', false],
    ['경계선이 있는 영역은 피한다', ', divider: solid', true],
    ['테두리가 있는 영역은 피한다', ', stroke: red', true],
    ['stroke: none 이면 테두리가 없다', ', stroke: none', false],
    ['stroke: none 이면 border 를 적어도 없다', ', border: solid, stroke: none', false],
    ['stroke: none 이면 경계선도 없다', ', divider: solid, stroke: none', false],
  ])('%s', (_, divider, bent) => {
    const { lines } = routed(
      `cols {gap: 40}\n  box #a 가\n  rows {gap: 60${divider}}\n    box 나\n    box 다\n  box #d 라\n#a -> #d {route: elbow}`,
    );
    expect(lines[0]!.bends !== undefined).toBe(bent);
  });

  it('묶음의 테두리를 따라가지 않는다', () => {
    const { paths, boxes } = routed(
      'cols {gap: 60}\n  box #u 사용자\n  group #g 서버\n    box #a 인증\n    box #o 주문\n#u -> #o {route: elbow}\n#u -> #a {route: elbow}',
    );
    for (const path of paths) expect(overlap(path, outline(boxes['g']!))).toBeLessThanOrEqual(0);
  });

  it('한쪽이 다른 쪽을 품거나 같은 오브젝트면 직선으로 둔다', () => {
    const { lines } = routed('group #g 묶음\n  box #a 가\n#g -> #a {route: elbow}\n#a -> #a {route: elbow}');
    expect(lines.map((l) => l.bends)).toEqual([undefined, undefined]);
  });

  it('사방이 막혀 길이 없으면 경고 없이 직선으로 긋는다', () => {
    const row = (...names: string[]) => ['  cols {gap: 0}', ...names.map((n) => `    box #${n} 글자`)];
    const { lines, warnings } = routed(
      ['rows {gap: 0}', ...row('a', 'b', 'c'), ...row('d', 'e', 'f'), ...row('g', 'h', 'i')]
        .concat('#e -> #a {route: elbow}')
        .join('\n'),
    );
    expect(lines[0]!.bends).toBeUndefined();
    expect(warnings).toEqual([]);
  });

  it('제목 바로 아래로 돌아갈 자리가 모자라면 그림을 늘리고 선과 상자를 함께 내린다', () => {
    const head = 'title: 제목\ngap: 0\n';
    const plain = routed(head + three + '#a -> #c');
    const { paths, boxes, laid } = routed(head + three + '#a -> #c {route: elbow}');
    const added = laid.size.height - plain.laid.size.height;
    expect(added).toBeGreaterThan(0);
    expect(boxes['b']!.y - plain.boxes['b']!.y).toBeCloseTo(added);
    const title = laid.title!;
    for (const p of paths[0]!) expect(p.y).toBeGreaterThan(title.y + title.lines.length * title.lineHeight);
    expect(paths[0]![0]!.y).toBeCloseTo(boxes['a']!.y, 2);
    expect(paths[0]!.at(-1)!.y).toBeCloseTo(boxes['c']!.y, 2);
    expect(crosses(paths[0]!, boxes['b']!)).toBe(false);
  });
});

describe('그림의 가장자리', () => {
  const inside = (area: Box, { width, height }: { width: number; height: number }, top = 0) => {
    expect(area.x).toBeGreaterThanOrEqual(0);
    expect(area.x + area.width).toBeLessThanOrEqual(width);
    expect(area.y).toBeGreaterThanOrEqual(top);
    expect(area.y + area.height).toBeLessThanOrEqual(height + 0.01);
  };
  const rows = (first: string, last: string) =>
    `rows\n  box #a 요청 @30% ${first}\n  box #b 검사 @40%\n  box #c 저장 @30% ${last}\n#a -> #c {route: elbow} : 아주 긴 이름의 라벨`;

  it('라벨은 그림의 폭 밖으로 나가지 않는다', () => {
    const { lines, laid } = routed('ratio: 16:9\npadding: 40\n' + rows('', ''));
    inside(areaOf(lines[0]!.label!), laid.size);
  });

  it.each(['', 'title: 제목\n'])('높이를 고정하면 선과 라벨이 위아래와 제목을 넘지 않는다: %j', (title) => {
    const { paths, lines, laid } = routed(
      `${title}ratio: 16:9\ncols\n  box #a 요청 @30%\n  box #b 검사 @40%\n  box #c 저장 @30%\n#a -> #c {route: elbow} : 바로`,
    );
    const top = laid.title ? laid.title.y + laid.title.lines.length * laid.title.lineHeight : 0;
    inside(areaOf(lines[0]!.label!), laid.size, top);
    for (const p of paths[0]!) {
      expect(p.y).toBeGreaterThanOrEqual(top + 4);
      expect(p.y).toBeLessThanOrEqual(laid.size.height - 4);
    }
  });

  it('아래로 돌아간 선의 라벨이 들어가게 그림을 늘린다', () => {
    const { lines, laid } = routed(`${three}#a -> #c {route: elbow}\n#c -> #a {route: elbow} : 다시`);
    expect(laid.size.height).toBeGreaterThan(routed(three).laid.size.height);
    inside(areaOf(lines[1]!.label!), laid.size);
  });
});

describe('묶음 안의 꺾인 선', () => {
  const kinds = ['group', 'box', 'round'];
  const back = '#c -> #a {route: elbow}';
  const stacked = '\n  box #a 인증\n  box #b 주문\n  box #c 결제\n';
  const lined = '\n  cols {gap: 40}\n    box #a 인증\n    box #b 주문\n    box #c 결제\n';

  it.each(
    kinds.flatMap((kind) =>
      ['', ' 서버'].flatMap((title) => [
        [`${kind}${title} 세로`, `${kind} #g${title}${stacked}`],
        [`${kind}${title} 가로`, `${kind} #g${title}${lined}`],
        // 폭을 꽉 채워 바깥의 자리가 좁다
        [
          `${kind}${title} 꽉 찬 폭`,
          `${kind} #g${title}${stacked.replace(/(인증|주문|결제)/g, '$1 {width: 744}')}`,
        ],
      ]),
    ),
  )('묶음의 테두리에 얹히지 않는다: %s', (name, source) => {
    for (const line of [back, '#a -> #c {route: elbow}']) {
      const { paths, boxes, laid } = routed(source + line);
      const g = boxes.g!;
      if (name.endsWith('꽉 찬 폭')) expect(g.width).toBeCloseTo(laid.size.width - 32);
      // 테두리와 나란히 가는 구간은 테두리에서 8 이상 떨어진다
      for (const [p, q] of segments(paths[0]!)) {
        const far = p.x === q.x ? [p.x - g.x, p.x - g.x - g.width] : [p.y - g.y, p.y - g.y - g.height];
        for (const d of far) expect(Math.abs(d), line).toBeGreaterThanOrEqual(8);
      }
      expect(crosses(paths[0]!, boxes.b!)).toBe(false);
      for (const p of paths[0]!) {
        expect(p.x).toBeGreaterThan(0);
        expect(p.x).toBeLessThan(laid.size.width);
      }
    }
  });

  it('되돌아가는 선이 가는 선과도 겹치지 않는다', () => {
    const { paths } = routed(`group #g 서버${stacked}#a -> #b\n#b -> #c\n${back} : 다시`);
    for (const path of paths.slice(0, 2)) expect(overlap(path, paths[2]!)).toBeLessThanOrEqual(0);
  });

  it.each([
    ['가운데 맞춤', ''],
    ['왼쪽 맞춤', ' {align: left}'],
    ['오른쪽 맞춤', ' {align: right}'],
  ])('선과 라벨이 묶음의 제목을 지나지 않는다: %s', (_, align) => {
    for (const source of [
      `group #g 서버 구성 요소와 흐름${align}${lined}#a -> #c {route: elbow} : 바로`,
      `rows {gap: 40}\n  box #u 사용자\n  group #g 서버 이름${align}\n    box #a 인증\n    box #o 주문\n#u -> #a {route: elbow} : 요청`,
    ]) {
      for (const kind of kinds) {
        const { paths, lines, nodes } = routed(source.replace('group', kind));
        const title = titleOf(nodes.find((p) => p.node.name === 'g')!);
        expect(crosses(paths[0]!, title), kind).toBe(false);
        expect(overlaps(areaOf(lines[0]!.label!), title), kind).toBe(false);
      }
    }
  });

  it.each(['left', 'right'])('제목이 있어도 비켜 지날 자리가 있으면 위로 드나든다: %s', (align) => {
    const { paths, boxes } = routed(
      `rows {gap: 40}\n  box #u 사용자\n  group #g 이름 {align: ${align}, width: 400}\n    box #a 인증\n#u -> #a {route: elbow}`,
    );
    expect(paths[0]).toHaveLength(2);
    expect(paths[0]!.at(-1)!.y).toBeCloseTo(boxes.a!.y, 2);
  });

  it.each([
    [
      '바깥으로 나가는 선',
      'cols {gap: 60}\n  group #g 묶음\n    box #a 글자\n    box #b 글\n    box #c 글\n  box #d 바깥\n  box #e 바깥\n#b -> #d {route: elbow} : 라벨',
    ],
    ['되돌아가는 선', `group #g 서버${stacked}#a -> #b\n#b -> #c\n${back} : 다시`],
  ])('라벨이 묶음의 테두리에 걸치지 않는다: %s', (_, source) => {
    const { lines, boxes } = routed(source);
    expect(crosses(outline(boxes.g!), areaOf(lines.at(-1)!.label!))).toBe(false);
  });

  it('라벨이 칸 사이의 경계선에 걸치지 않는다', () => {
    const row = (...names: string[]) => ['  cols {gap: 60}', ...names.map((n) => `    box #${n} 글자`)];
    for (const line of ['#a -> #f', '#c -> #d', '#a -> #e']) {
      const { lines, nodes } = routed(
        ['rows {gap: 60, divider: solid}', ...row('a', 'b', 'c'), ...row('d', 'e', 'f')]
          .concat(`${line} {route: elbow} : 라벨`)
          .join('\n'),
      );
      const [divider] = nodes.flatMap((p) => p.dividers ?? []);
      const { x1, y1, x2, y2 } = divider!;
      expect(
        crosses(
          [
            { x: x1, y: y1 },
            { x: x2, y: y2 },
          ],
          areaOf(lines[0]!.label!),
        ),
        line,
      ).toBe(false);
    }
  });

  it.each([24, 40])('칸 사이의 경계선에 얹히지 않는다: 간격 %s', (gap) => {
    const row = (...names: string[]) => [`  cols {gap: ${gap}}`, ...names.map((n) => `    box #${n} 글자`)];
    for (const line of ['#a -> #f', '#c -> #d', '#a -> #c', '#a -> #e']) {
      const { paths, nodes } = routed(
        [`rows {gap: ${gap}, divider: solid}`, ...row('a', 'b', 'c'), ...row('d', 'e', 'f')]
          .concat(`${line} {route: elbow}`)
          .join('\n'),
      );
      for (const { x1, y1, x2, y2 } of nodes.flatMap((p) => p.dividers ?? []))
        expect(
          overlap(paths[0]!, [
            { x: x1, y: y1 },
            { x: x2, y: y2 },
          ]),
          line,
        ).toBeLessThanOrEqual(0);
    }
  });
});

it('겹친 묶음의 두 테두리에 모두 얹히지 않는다', () => {
  const { paths, nodes } = routed(
    'group #o\n  group #g\n    box #a 가\n    box #b 나\n    box #c 다\n  box #d 라\n#a -> #c {route: elbow}',
  );
  for (const p of nodes.filter((p) => p.children.length > 0))
    expect(overlap(paths[0]!, outline(p.box)), p.node.name).toBeLessThanOrEqual(0);
});

it('무작위로 겹친 묶음과 칸에서 오브젝트와 제목을 지나지 않고, 테두리와 경계선에 얹히지 않는다', () => {
  type Item = { kind: string; text: string; items?: Item[] };
  const leaf = fc.record({
    kind: fc.constantFrom('box', 'box', 'circle', 'diamond', 'text'),
    text: fc.constantFrom('글', '글자', '긴 글자입니다'),
  });
  const holder = (items: fc.Arbitrary<Item>): fc.Arbitrary<Item> =>
    fc.record({
      kind: fc.constantFrom(
        'group',
        'round',
        'rows {gap: 32}',
        'cols {gap: 32}',
        'rows {gap: 32, divider: solid}',
      ),
      text: fc.constantFrom('', '제목', '긴 묶음 제목입니다'),
      items: fc.array(items, { minLength: 2, maxLength: 3 }),
    });
  const scene = fc.record({
    head: fc.constantFrom('', 'title: 제목', 'ratio: 16:9'),
    way: fc.constantFrom('rows', 'cols'),
    items: fc.array(fc.oneof(leaf, holder(leaf), holder(fc.oneof(leaf, holder(leaf)))), {
      minLength: 2,
      maxLength: 3,
    }),
    pair: fc.tuple(fc.nat(), fc.nat()),
  });
  let bent = 0;
  fc.assert(
    fc.property(scene, ({ head, way, items, pair }) => {
      let n = 0;
      const write = (list: Item[], indent: string): string[] =>
        list.flatMap(({ kind, text, items: inner }) =>
          inner
            ? [`${indent}${kind}${kind.includes('{') ? '' : ` ${text}`}`, ...write(inner, indent + '  ')]
            : [`${indent}${kind} #n${n++} ${text}`],
        );
      const body = write(items, '  ');
      const [a, b] = pair.map((v) => `n${v % n}`);
      fc.pre(a !== b);
      const source = [
        ...(head ? [head] : []),
        `${way} {gap: 40}`,
        ...body,
        `#${a} -> #${b} {route: elbow}`,
      ].join('\n');
      const { paths, lines, nodes, boxes } = routed(source);
      if (!lines[0]!.bends) return;
      bent++;
      const path = paths[0]!;
      const holds = (p: PlacedNode, name: string): boolean =>
        p.node.name === name || p.children.some((c) => holds(c, name));
      for (const p of nodes) {
        const shape = registry.get(p.node.kind)!.shape;
        if (p.children.length === 0) expect(crosses(path, p.box), source).toBe(false);
        else if (shape && (holds(p, a!) || holds(p, b!))) {
          expect(overlap(path, outline(p.box)), source).toBeLessThanOrEqual(8);
          if (p.lines?.some(Boolean)) expect(crosses(path, titleOf(p)), source).toBe(false);
        } else if (shape) expect(crosses(path, p.box), source).toBe(false);
      }
      expect(Object.keys(boxes)).toHaveLength(n);
    }),
    { seed: 79, numRuns: 400 },
  );
  expect(bent).toBeGreaterThan(200);
});

describe('나눈 칸의 오브젝트', () => {
  const near = (path: Point[], b: Box): boolean =>
    path.every(
      (p) => p.x > b.x - 20 && p.x < b.x + b.width + 20 && p.y > b.y - 20 && p.y < b.y + b.height + 20,
    );
  it.each([
    ['원', 'circle #b 검사 @50%'],
    ['높이를 적은 도형', 'box #b 검사 @50% {height: 60}'],
    ['배경 없는 md', 'md #b @50%\n    본문 한 줄'],
  ])('그려진 자리만 피하고 칸 전체를 돌지 않는다: %s', (_, middle) => {
    const { paths, boxes } = routed(
      `ratio: 16:9\ncols {gap: 20}\n  box #a 요청 @25% {height: 40}\n  ${middle}\n  box #c 저장 @25% {height: 40}\n#a -> #c {route: elbow}`,
    );
    const { a, b, c } = boxes as Record<'a' | 'b' | 'c', Box>;
    expect(crosses(paths[0]!, b)).toBe(false);
    const top = Math.min(a.y, b.y);
    const height = Math.max(a.y + a.height, b.y + b.height) - top;
    expect(near(paths[0]!, { x: a.x, y: top, width: c.x + c.width - a.x, height })).toBe(true);
  });

  it('배경을 그린 칸은 칸 전체를 피한다', () => {
    const { paths, nodes } = routed(
      'ratio: 16:9\ncols {gap: 40}\n  box #a 요청 @25%\n  md #b @50% {fill: lightblue}\n    본문 한 줄\n  box #c 저장 @25%\n#a -> #c {route: elbow}',
    );
    const b = nodes.find((p) => p.node.name === 'b')!;
    expect(b.frame!.height).toBeGreaterThan(b.box.height + 40);
    expect(crosses(paths[0]!, b.frame!)).toBe(false);
  });
});

describe('route 를 적는 자리', () => {
  const bent = (...sources: string[]) => {
    const { blocks } = render({
      mode: 'embedded',
      blocks: sources.map((source, i) => ({ id: String(i), source, startLine: i * 100 + 1 })),
    });
    return blocks.map((b) => ({ bent: /<polyline /.test(b.svg ?? ''), warnings: b.warnings }));
  };
  const last = (...sources: string[]) => bent(...sources).at(-1)!;

  it('선, 스타일, 블록 맨 위, 문서 설정에 적을 수 있다', () => {
    const line = '#a -> #c';
    expect(last(three + line)).toEqual({ bent: false, warnings: [] });
    for (const sources of [
      [three + line + ' {route: elbow}'],
      ['style 돌기 {route: elbow}\n' + three + '.돌기 ' + line],
      ['route: elbow\n' + three + line],
      ['config\nroute: elbow', three + line],
      ['config\nstyle 돌기 {route: elbow}', three + '.돌기 ' + line],
    ])
      expect(last(...sources), sources.join('\n---\n')).toEqual({ bent: true, warnings: [] });
  });

  it('가까이 적은 것이 이긴다', () => {
    expect(last('config\nroute: elbow', 'route: straight\n' + three + '#a -> #c').bent).toBe(false);
    expect(last('route: elbow\n' + three + '#a -> #c {route: straight}').bent).toBe(false);
    expect(last('route: straight\n' + three + '#a -> #c {route: elbow}').bent).toBe(true);
  });

  it('정의한 양식을 쓰는 블록에도 적용된다', () => {
    const define = 'define 틀\nroute: elbow\n' + three + '#a -> #c : $라벨';
    expect(last(define, 'use 틀\n$라벨 = 값')).toEqual({ bent: true, warnings: [] });
  });

  it('틀린 값은 적은 줄에서 한 번 경고하고 후보를 알린다', () => {
    const wrong = last(three + '#a -> #c {route: elbo}');
    expect(wrong.warnings).toHaveLength(1);
    expect(wrong.warnings[0]).toMatchObject({ code: 'bad-value', line: 5 });
    expect(wrong.warnings[0]!.message).toContain('elbow');
    // 선이 여럿이거나 없어도 한 번이다
    expect(last('route: elbo\n' + three + '#a -> #c\n#a -> #b').warnings).toHaveLength(1);
    expect(last('route: elbo\n' + three).warnings).toHaveLength(1);
  });

  it('도형이나 라벨에는 쓰지 않는다', () => {
    expect(last(three + '#a -> #c : 글 {route: elbow}').warnings[0]).toMatchObject({ code: 'unknown-attr' });
    expect(last('cols\n  box #a 가 {route: elbow}').warnings[0]).toMatchObject({ code: 'unknown-attr' });
  });
});

describe('꺾인 선 그리기', () => {
  const svgOf = (line: string) =>
    render({
      mode: 'embedded',
      colors: 'fixed',
      blocks: [{ id: 'x', source: three + line, startLine: 1 }],
    }).blocks[0]!.svg!;

  it('선 하나로 잇고, 화살촉은 마지막 구간의 방향을 따른다', () => {
    const svg = svgOf('#a -> #c {route: elbow}');
    expect(svg.match(/<polyline /g)).toHaveLength(1);
    expect(svg).toMatch(/<polyline [^>]*fill="none"/);
    const { paths } = routed(three + '#a -> #c {route: elbow}');
    const tip = paths[0]!.at(-1)!;
    const before = paths[0]!.at(-2)!;
    expect(before.x).toBe(tip.x); // 위나 아래에서 들어온다
    const head = /<polygon points="([^"]*)"/
      .exec(svg)![1]!
      .split(' ')
      .map((p) => p.split(',').map(Number));
    expect(head[0]![1]).toBeCloseTo(tip.y, 1);
    expect(head[1]![1]).toBe(head[2]![1]); // 밑변이 가로로 눕는다
    expect(Math.sign(head[1]![1]! - head[0]![1]!)).toBe(Math.sign(before.y - tip.y));
  });

  it('양쪽 화살표, 화살표 없음, 점선, 색, 숨김을 직선과 같이 따른다', () => {
    expect(svgOf('#a <-> #c {route: elbow}').match(/<polygon /g)).toHaveLength(2);
    expect(svgOf('#a -- #c {route: elbow}')).not.toContain('<polygon');
    const styled = svgOf('#a -> #c {route: elbow, border: dashed, stroke: red}');
    expect(styled).toMatch(/<polyline [^>]*stroke="#d9534f"[^>]*stroke-dasharray="6 4"/);
    expect(styled).toMatch(/<polygon [^>]*fill="#d9534f"/);
    const hidden = svgOf('#a -> #c {route: elbow, border: none} : 글');
    expect(hidden).not.toMatch(/<polyline|<polygon/);
    expect(hidden).toContain('>글</text>');
  });

  it('라벨은 가장 긴 구간 옆에 놓고, 자리가 있으면 상자의 글자를 가리지 않는다', () => {
    for (const source of [
      three + '#a -> #c {route: elbow} : 바로 저장',
      'rows\n  box #a 요청\n  box #b 검사\n  box #c 저장\n#a -> #c {route: elbow} : 바로 저장',
      'rows\n  box #a 요청\n  box #b 검사\n  box #c 저장\n#a -> #c {route: elbow}\n#c -> #a {route: elbow} : 다시',
    ]) {
      const { lines, boxes, laid } = routed(source);
      const label = lines.at(-1)!.label!;
      const { width, lineHeight } = measurer.measureText(label.text, {
        fontSize: label.fontSize,
        bold: label.bold,
      });
      const left = label.at.x - { start: 0, middle: width / 2, end: width }[label.anchor];
      const area = [
        { x: left, y: label.at.y },
        { x: left + width, y: label.at.y },
      ];
      for (const b of Object.values(boxes)) expect(crosses(area, b), source).toBe(false);
      expect(label.at.y - lineHeight / 2).toBeGreaterThanOrEqual(-0.01);
      expect(label.at.y + lineHeight / 2).toBeLessThanOrEqual(laid.size.height + 0.01);
    }
  });
});

it.each([
  [
    '한 변에 모인 선',
    ['  diamond #q 재고 있음?', '  cols {gap: 80}', '    box #y 발송', '    box #n 주문 넣기'],
    ['#q -> #y : 예', '#q -> #n : 아니오', '#n -> #q : 다시 확인'],
  ],
  [
    '같은 틈을 지나는 선',
    [
      '  cols {gap: 40}\n    box #a 가\n    box #b 나\n    box #c 다',
      '  cols {gap: 40}\n    box #d 라\n    box #e 마\n    box #f 바',
    ],
    ['#d -> #f : 다시 확인', '#e -> #a : 아니오'],
  ],
  [
    '곧은 선과 그것을 가로지르는 선',
    [
      '  cols {gap: 40}\n    box #a 가\n    box #b 나\n    box #c 다',
      '  cols {gap: 40}\n    box #d 라\n    box #e 마\n    box #f 바',
    ],
    ['#b -> #e : 다시 확인', '#c -> #d : 아니오'],
  ],
])('가까이 모인 라벨은 서로, 그리고 다른 선과 겹치지 않는다: %s', (_, objects, connections) => {
  const { lines, paths } = routed(['route: elbow', 'rows {gap: 40}', ...objects, ...connections].join('\n'));
  const areas = lines.map(({ label }) => areaOf(label!));
  areas.forEach((area, i) => {
    for (const path of paths) expect(crosses(path, area), lines[i]!.label!.text).toBe(false);
    for (const b of areas.slice(i + 1)) expect(overlaps(area, b)).toBe(false);
  });
});

describe('findRoute', () => {
  const sides = (b: Box): Point[] => [
    { x: b.x + b.width, y: b.y + b.height / 2 },
    { x: b.x + b.width / 2, y: b.y + b.height },
    { x: b.x, y: b.y + b.height / 2 },
    { x: b.x + b.width / 2, y: b.y },
  ];
  const from = { x: 20, y: 20, width: 40, height: 20 };
  const to = { x: 200, y: 20, width: 40, height: 20 };
  const ask = (walls: Box[], bounds: { top: number; bottom: number }, drawn: Point[][] = [], end = to) =>
    findRoute({
      obstacles: [from, end, ...walls],
      from: sides(from),
      to: sides(end),
      bounds: { left: 0, right: 300, ...bounds },
      drawn,
    });

  it('좌표만으로 길을 찾고, 막혀 있으면 없다고 답한다', () => {
    const wall = { x: 100, y: 0, width: 20, height: 100 };
    const path = ask([wall], { top: 0, bottom: 150 })!;
    expect(path[0]).toEqual({ x: 40, y: 40 });
    expect(path.some((p) => p.y >= 112)).toBe(true);
    expect(ask([wall], { top: 0, bottom: 100 })).toBeUndefined();
  });

  it('좁은 틈은 덜 띄우고 지난다', () => {
    const walls = [
      { x: 100, y: 0, width: 20, height: 60 },
      { x: 100, y: 80, width: 20, height: 60 },
    ];
    const path = ask(walls, { top: 0, bottom: 140 })!;
    expect(path.filter((p) => p.y >= 68 && p.y <= 72)).toHaveLength(2);
    // 띄울 거리(8)의 두 배보다 좁으면 지나지 않는다
    expect(ask([walls[0]!, { ...walls[1]!, y: 75 }], { top: 0, bottom: 135 })).toBeUndefined();
  });

  it('이미 그은 선과 같은 줄을 피해 다른 쪽으로 돌아간다', () => {
    const wall = { x: 100, y: 0, width: 20, height: 60 };
    const open = { top: -100, bottom: 200 };
    const first = ask([wall], open)!;
    const second = ask([wall], open, [first])!;
    expect(overlap(first, second)).toBe(0);
  });

  it('띄우는 거리를 줄여도 다른 선에 얹히면 넉넉히 띄운 길을 쓴다', () => {
    const wall = { x: 100, y: 0, width: 20, height: 60 };
    // 12 띄운 줄(-12)과 8 띄운 줄(-8)에 모두 가깝다
    const line = [
      { x: 0, y: -10 },
      { x: 300, y: -10 },
    ];
    const path = ask([wall], { top: -14, bottom: 60 }, [line])!;
    expect(Math.min(...path.map((p) => p.y))).toBe(-12);
  });

  it('이미 그은 선이 아무리 쌓여도 남은 변으로 돌아간다', () => {
    const [a, b] = [0, 100].map((y) => ({ x: 100, y, width: 60, height: 40 }));
    // 두 상자를 둘러싼 통로에 선을 거듭 긋는다. 지나는 비용이 선마다 몇 배씩 늘어난다
    const around = [8, 12].map((gap) =>
      outline({ x: 100 - gap, y: -gap, width: 60 + 2 * gap, height: 140 + 2 * gap }),
    );
    const path = findRoute({
      obstacles: [a!, b!],
      from: sides(a!),
      to: sides(b!),
      bounds: { left: 0, right: 300, top: -100, bottom: 300 },
      drawn: Array.from({ length: 60 }, () => around).flat(),
      usedFrom: [1],
      usedTo: [3],
    })!;
    expect(path[0]).not.toEqual(sides(a!)[1]);
    expect(path.at(-1)).not.toEqual(sides(b!)[3]);
  });

  it('무작위 요청에서 다시 쓴 변의 수는 갈 수 있는 길 가운데 가장 적다', () => {
    const used = fc.subarray([0, 1, 2, 3], { maxLength: 3 });
    const request = fc.record({
      gap: fc.constantFrom(16, 20, 24, 40),
      margin: fc.constantFrom(4, 8, 12, 60),
      ends: fc.tuple(fc.nat(8), fc.nat(8)).filter(([a, b]) => a !== b),
      usedFrom: used,
      usedTo: used,
      stacked: fc.array(fc.tuple(fc.nat(8), fc.constantFrom(8, 12), fc.nat(40)), { maxLength: 6 }),
    });
    fc.assert(
      fc.property(request, ({ gap, margin, ends, usedFrom, usedTo, stacked }) => {
        const boxes = Array.from({ length: 9 }, (_, i) => ({
          x: (i % 3) * (60 + gap),
          y: Math.floor(i / 3) * (40 + gap),
          width: 60,
          height: 40,
        }));
        const [a, b] = ends.map((i) => boxes[i]!) as [Box, Box];
        // 막은 변은 상자 안으로 옮겨 나갈 수 없게 한다
        const open = (box: Box, closed: number[]): Point[] =>
          sides(box).map((p, i) =>
            closed.includes(i) ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : p,
          );
        const go = (
          closedFrom: number[],
          closedTo: number[],
          more: Partial<Parameters<typeof findRoute>[0]>,
        ) =>
          findRoute({
            obstacles: boxes,
            from: open(a, closedFrom),
            to: open(b, closedTo),
            bounds: {
              left: -margin,
              right: 180 + 2 * gap + margin,
              top: -margin,
              bottom: 120 + 2 * gap + margin,
            },
            usedFrom: closedFrom,
            usedTo: closedTo,
            ...more,
          });
        const path = go([], [], {
          usedFrom,
          usedTo,
          drawn: stacked.flatMap(([i, far, times]) => {
            const { x, y, width, height } = boxes[i]!;
            const ring = { x: x - far, y: y - far, width: width + 2 * far, height: height + 2 * far };
            return Array.from({ length: times }, () => outline(ring));
          }),
        });
        const least = go(usedFrom, usedTo, {}) ? 0 : go(usedFrom, [], {}) || go([], usedTo, {}) ? 1 : 2;
        const again = (box: Box, sidesUsed: number[], end: Point) =>
          Number(sidesUsed.some((i) => sides(box)[i]!.x === end.x && sides(box)[i]!.y === end.y));
        if (path) expect(again(a, usedFrom, path[0]!) + again(b, usedTo, path.at(-1)!)).toBe(least);
        else expect(go([], [], {})).toBeUndefined();
      }),
      { seed: 80, numRuns: 300 },
    );
  });

  describe('다른 선이 닿은 변의 비용은 선마다 한 번 꺾는 비용과 같다', () => {
    // 벽의 위로도 아래로도 두 번 꺾어 갈 수 있고, 아래로 가면 farther 만큼 더 멀다. 옆의 변은 벽이 막는다
    const around = (farther: number, above: number, below: number, back = false) => {
      const wall = { x: 70, y: -20, width: 120, height: 100 + farther / 2 };
      const touch = (y: number, away: number) => [
        { x: 220, y },
        { x: 220, y: y + away },
      ];
      const [a, b] = back ? [to, from] : [from, to];
      const path = findRoute({
        obstacles: [from, to, wall],
        from: sides(a),
        to: sides(b),
        bounds: { left: 0, right: 260, top: -100, bottom: 300 },
        drawn: [
          ...Array.from({ length: above }, () => touch(20, -8)),
          ...Array.from({ length: below }, () => touch(40, 8)),
        ],
      })!;
      expect(path).toHaveLength(4);
      return path[1]!.y < wall.y ? '위' : '아래';
    };

    it.each([
      ['들어가는 변', false],
      ['나가는 변', true],
    ])('%s', (_, back) => {
      expect(around(36, 0, 0, back)).toBe('위');
      expect(around(36, 1, 0, back)).toBe('아래');
      expect(around(44, 1, 0, back)).toBe('위');
      expect(around(76, 2, 0, back)).toBe('아래');
      expect(around(84, 2, 0, back)).toBe('위');
    });

    it('두 변에 모두 닿았으면 비용을 더한 뒤에도 가까운 쪽으로 간다', () => {
      for (const back of [false, true]) {
        expect(around(20, 1, 1, back)).toBe('위');
        expect(around(20, 2, 1, back)).toBe('아래');
      }
    });
  });

  it('계산 오차만큼 어긋난 두 끝은 곧게 잇는다', () => {
    expect(ask([], { top: 0, bottom: 100 }, [], { ...to, y: 20 + 1e-9 })).toEqual([
      { x: 60, y: 30 },
      { x: 200, y: 30 },
    ]);
  });
});
