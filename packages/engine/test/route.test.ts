import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createEstimator, render } from '../src';
import { createDefaultRegistry } from '../src/kinds';
import type { Box, PlacedNode, Point } from '../src/model';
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
  const walk = (p: PlacedNode): void => {
    if (p.node.name) boxes[p.node.name] = p.box;
    p.children.forEach(walk);
  };
  laid.roots.forEach(walk);
  const paths = lines.map((l) => [l.from, ...(l.bends ?? []), l.to]);
  return { laid, lines, warnings, boxes, paths };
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

  it('무작위 배치에서 구간은 모두 가로나 세로이고, 상자를 지나지 않으며, 거꾸로 그려도 같다', () => {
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
    const g = boxes['g']!;
    const corners = [
      { x: g.x, y: g.y },
      { x: g.x + g.width, y: g.y },
      { x: g.x + g.width, y: g.y + g.height },
      { x: g.x, y: g.y + g.height },
      { x: g.x, y: g.y },
    ];
    for (const path of paths) expect(overlap(path, corners)).toBeLessThanOrEqual(0);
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
  const areas = lines.map(({ label }) => {
    const { width, lineHeight } = measurer.measureText(label!.text, {
      fontSize: label!.fontSize,
      bold: false,
    });
    const x = label!.at.x - { start: 0, middle: width / 2, end: width }[label!.anchor];
    return { x, y: label!.at.y - lineHeight / 2, width, height: lineHeight };
  });
  areas.forEach((area, i) => {
    for (const path of paths) expect(crosses(path, area), lines[i]!.label!.text).toBe(false);
    for (const b of areas.slice(i + 1))
      expect(
        area.x < b.x + b.width &&
          b.x < area.x + area.width &&
          area.y < b.y + b.height &&
          b.y < area.y + area.height,
      ).toBe(false);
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

  it('계산 오차만큼 어긋난 두 끝은 곧게 잇는다', () => {
    expect(ask([], { top: 0, bottom: 100 }, [], { ...to, y: 20 + 1e-9 })).toEqual([
      { x: 60, y: 30 },
      { x: 200, y: 30 },
    ]);
  });
});
