import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { render } from '../src/index';
import { createDefaultRegistry } from '../src/kinds';
import type { PlacedNode } from '../src/model';
import { layout } from '../src/stages/layout';
import { parse } from '../src/stages/parse';
import { createEstimator } from '../src/estimator';
import { DEFAULTS } from '../src/tables';

const registry = createDefaultRegistry();
const example = (name: string): string =>
  readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), 'utf8');

function draw(source: string, mode: 'embedded' | 'standalone' = 'standalone', colors?: 'fixed' | 'host') {
  const block = render({ blocks: [{ id: 'b', source, startLine: 1 }], mode, colors }).blocks[0]!;
  return { block, svg: block.svg ?? '', codes: block.warnings.map((w) => [w.code, w.line]) };
}

function lay(source: string) {
  const parsed = parse({ id: 'b', source, startLine: 1 }, registry);
  const block = layout(parsed, {
    registry,
    measurer: createEstimator(),
    mode: 'embedded',
    defaults: DEFAULTS,
  });
  const all: PlacedNode[] = [];
  const walk = (p: PlacedNode): void => {
    all.push(p);
    p.children.forEach(walk);
  };
  block.roots.forEach(walk);
  return {
    block,
    named: (name: string) => all.find((p) => p.node.name === name)!,
    warnings: [...parsed.warnings, ...block.warnings],
  };
}

describe('종류마다 예제가 그려진다 (ADR-005)', () => {
  for (const name of registry.names()) {
    it(`${name}: 예제가 경고 없이 그려진다`, () => {
      const { block, codes } = draw(registry.get(name)!.helpExample, 'embedded');
      expect(codes).toEqual([]);
      expect(block.status).toBe('drawn');
    });
  }

  it('도형마다 제 모양으로 그린다', () => {
    expect(draw('round 가').svg).toMatch(/<rect [^>]*rx="8"/);
    expect(draw('circle 가').svg).toContain('<ellipse ');
    expect(draw('diamond 가').svg).toMatch(/<polygon points="[^"]+" fill="#ffffff"/);
    expect(draw('text 가').svg.match(/<rect /g)!.length).toBe(1); // 배경뿐
  });

  it('짧은 글자의 circle 은 원이다', () => {
    const { named } = lay('circle #c DB');
    expect(named('c').box.width).toBeCloseTo(named('c').box.height);
  });

  it('circle 은 나눈 칸에 들어가도 늘어나지 않고 칸의 가운데에 놓인다', () => {
    const { named } = lay('cols\n  circle #c 김\n  md\n    소개');
    const c = named('c').box;
    expect(c.width).toBeCloseTo(c.height);
    // 칸은 왼쪽 절반이다. 원의 가운데가 칸의 가운데와 같다
    expect(c.x + c.width / 2).toBeCloseTo(16 + (800 - 32 - 24) / 4);
    // 크기를 직접 적으면 그 크기다
    expect(lay('cols\n  circle #c 김 {width: 200}\n  md\n    소개').named('c').box.width).toBe(200);
  });

  it('마름모와 타원의 연결선은 가장자리에서 시작한다', () => {
    const { named } = lay('cols\n  diamond #d 가나다\n  circle #c 라마바\n#d -> #c');
    const d = named('d').box;
    const def = registry.get('diamond')!;
    const point = def.anchor(d, { x: d.x + d.width * 5, y: d.y + d.height / 2 });
    expect(point.x).toBeCloseTo(d.x + d.width);
    expect(point.y).toBeCloseTo(d.y + d.height / 2);
    const c = named('c').box;
    const top = registry.get('circle')!.anchor(c, { x: c.x + c.width / 2, y: c.y - 100 });
    expect(top.y).toBeCloseTo(c.y);
  });
});

describe('자식을 담는 도형', () => {
  it('group 은 제목 아래에 자식을 위에서 아래로 놓고 자식을 감싼다', () => {
    const { named, warnings } = lay('group #g 서버\n  box #a 인증\n  box #b 주문 처리');
    expect(warnings).toEqual([]);
    const g = named('g').box;
    const a = named('a').box;
    const b = named('b').box;
    expect(a.y).toBeGreaterThan(g.y + 14); // 제목 한 줄의 아래
    expect(b.y).toBeGreaterThan(a.y + a.height);
    for (const child of [a, b]) {
      expect(child.x).toBeGreaterThanOrEqual(g.x + 12);
      expect(child.x + child.width).toBeLessThanOrEqual(g.x + g.width - 12 + 0.01);
      expect(child.y + child.height).toBeLessThanOrEqual(g.y + g.height - 12 + 0.01);
    }
    expect(g.width).toBeLessThan(300); // 내용 크기를 따른다
  });

  it('제목이 자식보다 길면 제목에 맞춰 넓어진다', () => {
    const { named } = lay('group #g 아주 긴 제목이 붙은 묶음\n  box 가');
    expect(named('g').box.width).toBeGreaterThan(14 * 10);
  });

  it('옆으로 놓으려면 안에 cols 를 둔다', () => {
    const { named } = lay('group #g 서버\n  cols\n    box #a 가\n    box #b 나');
    expect(named('a').box.y).toBe(named('b').box.y);
    expect(named('b').box.x).toBeGreaterThan(named('a').box.x);
  });

  it('도형의 중첩이 세 단계를 넘으면 넘는 줄에 경고하되 그린다', () => {
    const { block, codes } = draw('box 하나\n  box 둘\n    box 셋\n      box 넷');
    expect(codes).toEqual([['too-deep', 4]]);
    expect(block.status).toBe('drawn');
  });

  it('자식을 받지 않는 도형 아래에 오브젝트를 두면 경고한다', () => {
    expect(draw('diamond 위\n  box 아래').codes).toEqual([['no-children', 2]]);
  });
});

describe('색과 테두리 (ADR-015)', () => {
  it('지정한 색은 문서 삽입에서도 그대로다. 글자색은 채움색의 밝기에 맞춘다', () => {
    const light = draw('box 가 {fill: lightblue}', 'embedded').svg;
    expect(light).toContain('fill="#d0e7f9" stroke="currentColor"');
    expect(light).toContain('fill="#222222">가</text>');
    const dark = draw('box 가 {fill: navy}', 'embedded').svg;
    expect(dark).toContain('fill="#ffffff">가</text>');
    expect(draw('box 가 {fill: #abc, color: red, stroke: #123456}', 'embedded').svg).toContain(
      'fill="#aabbcc" stroke="#123456"',
    );
  });

  it('border 로 테두리의 모양을 고른다', () => {
    expect(draw('box 가 {border: dashed}').svg).toContain('stroke-dasharray="6 4"');
    expect(draw('box 가 {border: none}').svg).toContain('stroke="none"');
  });

  it('블록에 적은 색은 도형들의 기본이 된다', () => {
    const svg = draw('fill: lightgray\ncols\n  box 가\n  box 나 {fill: white}').svg;
    expect(svg.match(/fill="#d3d3d3"/g)!.length).toBe(1);
    expect(svg).toContain('fill="#ffffff" stroke="#333333"');
  });

  it('모르는 색과 모르는 속성은 그 줄에 경고한다', () => {
    expect(draw('box 가\n  fill: skyish\n  shadow: big').codes).toEqual([
      ['bad-value', 2],
      ['unknown-attr', 3],
    ]);
  });
});

describe('연결선과 제목', () => {
  const pair = 'cols\n  box #a 가\n  box #b 나\n';

  it('-- 는 화살촉이 없고 <-> 는 양쪽에 있다', () => {
    expect(draw(pair + '#a -- #b').svg).not.toContain('<polygon');
    expect(draw(pair + '#a -> #b').svg.match(/<polygon/g)!.length).toBe(1);
    expect(draw(pair + '#a <-> #b').svg.match(/<polygon/g)!.length).toBe(2);
  });

  it('라벨은 선의 가운데 위에 놓인다', () => {
    const { named } = lay(pair);
    const svg = draw(pair + '#a -> #b : 저장').svg;
    const match = /<text x="([\d.]+)" y="([\d.]+)" text-anchor="middle"[^>]*>저장<\/text>/.exec(svg)!;
    const a = named('a').box;
    const b = named('b').box;
    expect(Number(match[1])).toBeCloseTo((a.x + a.width + b.x) / 2, 0);
    expect(Number(match[2])).toBeLessThan(a.y + a.height / 2);
  });

  it('title 은 블록 위쪽 가운데에 굵게 놓이고 그만큼 내용이 내려간다', () => {
    const plain = lay('box #a 가');
    const titled = lay('title: 요청 처리 흐름\nbox #a 가');
    expect(titled.block.title).toMatchObject({ lines: ['요청 처리 흐름'], x: 400, y: 16 });
    expect(titled.named('a').box.y).toBeGreaterThan(plain.named('a').box.y + 20);
    expect(draw('title: 요청 처리 흐름\nbox 가').svg).toMatch(/font-weight="bold"[^>]*>요청 처리 흐름</);
  });

  it('id 와 size 는 #이름, @크기 를 풀어 적은 것이다', () => {
    const { named, warnings } = lay('cols\n  box 가\n    id: a\n    size: 25%\n  md\n    나');
    expect(warnings).toEqual([]);
    expect(named('a').box.width).toBe(186);
  });
});

describe('기준 예제', () => {
  it('요청 처리 흐름 도식이 경고 없이 그려진다', () => {
    const { block, svg, codes } = draw(example('flow.mdv'));
    expect(codes).toEqual([]);
    expect(block.status).toBe('drawn');
    expect(svg.match(/<line /g)!.length).toBe(3);
    expect(svg).toContain('>저장</text>');
    expect(svg).toContain('<ellipse ');
    expect(block.height).toBeLessThan(300);
  });

  it('화면 분할 예제가 16:9 화면으로 그려진다', () => {
    const { block } = draw(example('screen.mdv'), 'embedded');
    expect(block.warnings).toEqual([]);
    expect(block.height).toBe(450);
    expect(block.slots.map((s) => s.kind)).toEqual(['image', 'image', 'image']);
    const [a, b, c] = block.slots;
    expect(a!.width).toBe(372);
    expect(b!.x).toBe(412);
    expect(c!.y + c!.height).toBeCloseTo(434);
  });
});

describe('기본 세로 묶음 성질 (의존 규칙 5)', () => {
  it('정확히 한 종류에만 켜져 있고, 그것이 rows 다', () => {
    const marked = registry.names().filter((name) => registry.get(name)!.defaultStack);
    expect(marked).toEqual(['rows']);
    expect(registry.defaultStack()).toBe('rows');
  });
});
