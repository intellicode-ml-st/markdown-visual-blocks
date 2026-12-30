/**
 * 4 연결선. 배치가 끝난 오브젝트의 가장자리를 찾아 선의 경로를 계산한다.
 * 가장자리의 모양은 종류 정의에 묻는다.
 */
import { attributeReaders } from '../attrs';
import { shift } from '../geometry';
import type { Measurer } from '../measurer';
import { directRoute, findRoute, SIDES } from '../route';
import { BORDERS, DEFAULTS, ROUTES, WEIGHTS } from '../tables';
import type { KindRegistry } from '../kinds/registry';
import type {
  Box,
  Connection,
  ConnectorLine,
  LaidOutBlock,
  PlacedNode,
  Point,
  Segment,
  SourceValue,
  Warning,
} from '../model';
import { referenceHints } from '../suggest';
import { makeWarning, pushUnique } from '../warn';

/** 연결선과 라벨 사이의 거리 */
const LABEL_OFFSET = 10;
/** 이보다 짧은 선은 길이 0으로 본다. 맞닿은 끝점의 거리가 계산 오차로 0이 아니게 나와도 선과 라벨을 그리지 않는다 */
const MIN_LENGTH = 1e-6;
/** 꺾인 선이 그림의 가장자리와 제목에서 떨어지는 거리 */
const EDGE = 4;
/** 변의 가운데를 물을 때 가리키는 먼 점까지의 거리 */
const FAR = 1e6;
const BASE_FONT = DEFAULTS.fontSize + DEFAULTS.labelFontDelta;

/** 제목이 끝나는 높이. 제목이 없으면 0 */
const titleBottom = ({ title }: LaidOutBlock): number =>
  title ? title.y + title.lines.length * title.lineHeight : 0;

const segmentsOf = (path: Point[]): [Point, Point][] => path.slice(1).map((p, i) => [path[i]!, p]);

interface Route {
  path: Point[];
  /** 길이 피한 상자. 라벨도 가리지 않게 한다 */
  obstacles: Box[];
  /** 길이 지나간 묶음의 테두리와 칸 사이의 경계선. 라벨이 걸치지 않게 한다 */
  edges: Box[];
}

/** 배치 결과에서 길 찾기에 필요한 것을 꺼낸다. 피할 것은 종류의 이름이 아니라 성질로 가른다 */
function routeFinder(laid: LaidOutBlock, registry: KindRegistry, measurer: Measurer) {
  const drawn: Point[][] = [];
  /** 이미 이은 두 오브젝트와 그때 쓴 변 */
  const links: { ends: [PlacedNode, PlacedNode]; sides: [number, number] }[] = [];

  const holds = (outer: PlacedNode, inner: PlacedNode): boolean =>
    outer === inner || outer.children.some((child) => holds(child, inner));
  /** 영역에 배경이나 테두리가 보이는가 */
  const painted = ({ style: { paint } }: PlacedNode): boolean =>
    (paint.fill !== undefined && paint.fill !== 'none') ||
    (paint.stroke !== 'none' && (paint.border ?? (paint.stroke ? 'solid' : 'none')) !== 'none');
  const dividersOf = ({ style, dividers = [] }: PlacedNode): Segment[] =>
    style.paint.stroke === 'none' ? [] : dividers;
  /**
   * 그려지는 자리. 도형과 내용은 box 에, 영역의 배경과 테두리는 나눈 칸 전체(frame)에 그린다.
   * 자식을 놓기만 하는 영역은 비어 있어 undefined 다
   */
  const visible = (placed: PlacedNode): Box | undefined => {
    const def = registry.get(placed.node.kind);
    if (def && !def.shape && painted(placed)) return placed.frame ?? placed.box;
    return !def || def.shape || def.children !== 'objects' ? placed.box : undefined;
  };
  const titleOf = (placed: PlacedNode): Box | undefined =>
    registry.get(placed.node.kind)?.titleArea?.(placed, measurer);
  const portsOf = (placed: PlacedNode): Point[] | undefined => {
    const def = registry.get(placed.node.kind);
    const { x, y, width, height } = placed.box;
    return (
      def &&
      SIDES.map(([dx, dy]) =>
        def.anchor(placed.box, { x: x + width / 2 + dx * FAR, y: y + height / 2 + dy * FAR }),
      )
    );
  };
  const sideAt = (ports: Point[], p: Point): number => {
    const far = ports.map((q) => Math.abs(q.x - p.x) + Math.abs(q.y - p.y));
    return far.indexOf(Math.min(...far));
  };

  /** 그은 선을 적어 둔다. 뒤의 꺾인 선이 겹치지 않게 비킨다 */
  const record = (from: PlacedNode, to: PlacedNode, path: Point[]): void => {
    const fromPorts = portsOf(from);
    const toPorts = portsOf(to);
    if (!fromPorts || !toPorts) return;
    drawn.push(path);
    links.push({ ends: [from, to], sides: [sideAt(fromPorts, path[0]!), sideAt(toPorts, path.at(-1)!)] });
  };

  const find = (from: PlacedNode, to: PlacedNode, search = findRoute): Route | undefined => {
    if (holds(from, to) || holds(to, from)) return undefined;
    const fromPorts = portsOf(from);
    const toPorts = portsOf(to);
    if (!fromPorts || !toPorts) return undefined;
    const obstacles: Box[] = [];
    const frames: Box[] = [];
    const dividers: Segment[] = [];
    const walk = (placed: PlacedNode): void => {
      const box = visible(placed);
      const inner = dividersOf(placed);
      if (placed === from || placed === to) obstacles.push(placed.box);
      else if (holds(placed, from) || holds(placed, to)) {
        // 끝을 품은 것은 지나되 제목은 비키고, 테두리와 경계선을 따라가지는 않는다
        if (box) frames.push(box);
        dividers.push(...inner);
        const title = placed.children.length > 0 && titleOf(placed);
        if (title) obstacles.push(title);
        placed.children.forEach(walk);
      } else if (box || inner.length > 0) obstacles.push(box ?? placed.box);
      else placed.children.forEach(walk);
    };
    laid.roots.forEach(walk);

    const same = links.filter(({ ends }) => ends.includes(from) && ends.includes(to));
    const used = (end: PlacedNode): number[] => same.map(({ ends, sides }) => sides[ends.indexOf(end)]!);
    const path = search({
      obstacles,
      from: fromPorts,
      to: toPorts,
      bounds: {
        left: EDGE,
        right: laid.size.width - EDGE,
        // 자동 높이면 위아래는 나중에 늘린다
        top: laid.fixedHeight ? titleBottom(laid) + EDGE : -Infinity,
        bottom: laid.fixedHeight ? laid.size.height - EDGE : Infinity,
      },
      frames,
      drawn: [
        ...drawn,
        ...dividers.map(({ x1, y1, x2, y2 }) => [
          { x: x1, y: y1 },
          { x: x2, y: y2 },
        ]),
      ],
      usedFrom: used(from),
      usedTo: used(to),
    });
    if (!path) return undefined;
    record(from, to, path);
    const edges = [
      ...frames.flatMap(({ x, y, width, height }) => [
        { x, y, width, height: 0 },
        { x, y: y + height, width, height: 0 },
        { x, y, width: 0, height },
        { x: x + width, y, width: 0, height },
      ]),
      ...dividers.map(({ x1, y1, x2, y2 }) => ({ x: x1, y: y1, width: x2 - x1, height: y2 - y1 })),
    ];
    return { path, obstacles, edges };
  };
  return { find, record };
}

type Label = NonNullable<ConnectorLine['label']>;
type LabelSpot = Pick<Label, 'at' | 'anchor'>;

/** 라벨은 구간의 가운데에서 구간과 직각으로 조금 띄운다. 위쪽(세로면 오른쪽)을 고른다. other 면 반대쪽이다 */
function beside(start: Point, end: Point, offset: number, other = false): LabelSpot {
  const length = Math.hypot(end.x - start.x, end.y - start.y);
  let nx = -(end.y - start.y) / length;
  let ny = (end.x - start.x) / length;
  if (ny > 0 || (ny === 0 && nx < 0)) {
    nx = -nx;
    ny = -ny;
  }
  if (other) {
    nx = -nx;
    ny = -ny;
  }
  return {
    at: { x: (start.x + end.x) / 2 + nx * offset, y: (start.y + end.y) / 2 + ny * offset },
    // 세로에 가까운 선의 라벨은 선 옆에서 시작한다. 반대쪽이면 선 옆에서 끝난다
    anchor: Math.abs(nx) > 0.7 ? (other ? 'end' : 'start') : 'middle',
  };
}

interface TextSize {
  width: number;
  lineHeight: number;
}

const labelArea = ({ at, anchor }: LabelSpot, { width, lineHeight }: TextSize): Box => ({
  x: at.x - { start: 0, middle: width / 2, end: width }[anchor],
  y: at.y - lineHeight / 2,
  width,
  height: lineHeight,
});

const overlaps = (a: Box, b: Box): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/**
 * 길을 찾아 이은 선의 라벨 자리. 긴 구간부터 가운데, 앞 절반, 뒤 절반의 양옆을 보고, 오브젝트와 다른 선, 라벨, 묶음의 테두리를 모두 비킨 첫 자리를 고른다.
 * 그런 자리가 없으면 오브젝트만 비킨 자리, 그것도 없으면 그림 안의 자리, 끝으로 가장 긴 구간의 위쪽이다
 */
function clearSpot(
  laid: LaidOutBlock,
  { path, obstacles }: Route,
  taken: Box[],
  offset: number,
  text: TextSize,
): LabelSpot {
  const lengthOf = ([a, b]: [Point, Point]): number => Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
  const spots = segmentsOf(path)
    .sort((a, b) => lengthOf(b) - lengthOf(a))
    .flatMap(([a, b]) => {
      const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      return [
        [a, b],
        [a, middle],
        [middle, b],
      ] as const;
    })
    .flatMap(([a, b]) => [beside(a, b, offset), beside(a, b, offset, true)]);
  const inside = spots.filter((spot) => {
    const area = labelArea(spot, text);
    if (area.x < 0 || area.x + area.width > laid.size.width) return false;
    return !laid.fixedHeight || (area.y >= titleBottom(laid) && area.y + area.height <= laid.size.height);
  });
  const clear = (among: LabelSpot[], blocks: Box[]): LabelSpot[] =>
    among.filter((spot) => !blocks.some((b) => overlaps(labelArea(spot, text), b)));
  const open = clear(inside, obstacles);
  return clear(open, taken)[0] ?? open[0] ?? inside[0] ?? spots[0]!;
}

/** 길을 찾아 이은 선의 라벨을 차례로 놓는다. 비스듬한 직선은 비킬 것으로 세지 않는다 */
function placeLabels(
  laid: LaidOutBlock,
  lines: ConnectorLine[],
  waiting: { label: Label; routed: Route; offset: number }[],
  measurer: Measurer,
): void {
  if (waiting.length === 0) return;
  const sizeOf = (label: Label): TextSize =>
    measurer.measureText(label.text, { fontSize: label.fontSize, bold: label.bold });
  const late = new Set(waiting.map(({ label }) => label));
  const taken: Box[] = [];
  for (const { from, to, bends = [], label } of lines) {
    for (const [a, b] of segmentsOf([from, ...bends, to]))
      if (a.x === b.x || a.y === b.y)
        taken.push({
          x: Math.min(a.x, b.x),
          y: Math.min(a.y, b.y),
          width: Math.abs(b.x - a.x),
          height: Math.abs(b.y - a.y),
        });
    if (label && !late.has(label)) taken.push(labelArea(label, sizeOf(label)));
  }
  for (const { label, routed, offset } of waiting) {
    const size = sizeOf(label);
    Object.assign(label, clearSpot(laid, routed, [...taken, ...routed.edges], offset, size));
    taken.push(labelArea(label, size));
  }
}

/** 자동 높이인 그림에만 필요한 공간을 더한다. 제목은 제자리에 남긴다. */
function fitLines(laid: LaidOutBlock, lines: ConnectorLine[], measurer: Measurer) {
  if (laid.fixedHeight) return;
  const top = titleBottom(laid);
  let above = 0;
  let below = 0;
  for (const { label, bends = [] } of lines) {
    for (const p of bends) {
      above = Math.max(above, top + EDGE - p.y);
      below = Math.max(below, p.y + EDGE - laid.size.height);
    }
    if (!label) continue;
    const half =
      measurer.measureText(label.text, { fontSize: label.fontSize, bold: label.bold }).lineHeight / 2;
    above = Math.max(above, top - (label.at.y - half));
    below = Math.max(below, label.at.y + half - laid.size.height);
  }
  laid.size.height += above + below;
  if (!above) return;
  for (const root of laid.roots) shift(root, 0, above);
  for (const slot of laid.slots) slot.y += above;
  for (const line of lines) {
    line.from.y += above;
    line.to.y += above;
    for (const p of line.bends ?? []) p.y += above;
    if (line.label) line.label.at.y += above;
  }
}

export function connect(
  laid: LaidOutBlock,
  connections: Connection[],
  registry: KindRegistry,
  measurer: Measurer,
  blockAttrs: Record<string, SourceValue> = {},
): { lines: ConnectorLine[]; warnings: Warning[] } {
  const byName = new Map<string, PlacedNode>();
  const walk = (placed: PlacedNode): void => {
    // 이름이 겹치면 먼저 적은 쪽을 쓴다
    if (placed.node.name && !byName.has(placed.node.name)) byName.set(placed.node.name, placed);
    placed.children.forEach(walk);
  };
  laid.roots.forEach(walk);

  const hintFor = referenceHints([byName.keys()]);

  const centerOf = (p: PlacedNode): Point => ({
    x: p.box.x + p.box.width / 2,
    y: p.box.y + p.box.height / 2,
  });

  const lines: ConnectorLine[] = [];
  const warnings: Warning[] = [];
  const { choice, applied, colorOf } = attributeReaders((code, line, arg, hint) =>
    pushUnique(warnings, makeWarning(code, line, arg, 'recoverable', hint)),
  );
  const usualRoute = choice(blockAttrs, 'route', ROUTES);
  const bent = (conn: Connection): boolean =>
    (choice(conn.lineAttrs ?? {}, 'route', ROUTES) ?? usualRoute) === 'elbow';
  const routes = routeFinder(laid, registry, measurer);
  // 직선은 자리가 정해져 있다. 뒤에 적은 것도 먼저 알려 꺾인 선이 비키게 한다
  for (const conn of connections) {
    const from = byName.get(conn.from);
    const to = byName.get(conn.to);
    if (!from || !to || bent(conn)) continue;
    const start = registry.get(from.node.kind)?.anchor(from.box, centerOf(to));
    const end = registry.get(to.node.kind)?.anchor(to.box, centerOf(from));
    if (start && end) routes.record(from, to, [start, end]);
  }
  // 바로 잇는 꺾인 선도 자리가 정해져 있다. 돌아가는 선보다 먼저 알린다
  const direct = new Map<Connection, Route>();
  for (const conn of connections) {
    const from = byName.get(conn.from);
    const to = byName.get(conn.to);
    const route = from && to && bent(conn) && routes.find(from, to, directRoute);
    if (route) direct.set(conn, route);
  }
  /** 길을 찾아 이은 선의 라벨. 선을 모두 그은 뒤에 놓는다 */
  const waiting: { label: Label; routed: Route; offset: number }[] = [];
  for (const conn of connections) {
    const from = byName.get(conn.from);
    const to = byName.get(conn.to);
    if (!from || !to) {
      const name = from ? conn.to : conn.from;
      warnings.push(makeWarning('unknown-name', conn.line, name, 'recoverable', hintFor(name)));
      continue;
    }
    const fromDef = registry.get(from.node.kind);
    const toDef = registry.get(to.node.kind);
    if (!fromDef || !toDef) continue;
    const routed = bent(conn) ? (direct.get(conn) ?? routes.find(from, to)) : undefined;
    const start = routed?.path[0] ?? fromDef.anchor(from.box, centerOf(to));
    const end = routed?.path.at(-1) ?? toDef.anchor(to.box, centerOf(from));
    const bends = routed?.path.slice(1, -1) ?? [];
    const stroke = colorOf(conn.lineAttrs ?? {}, 'stroke');
    const border = choice(conn.lineAttrs ?? {}, 'border', BORDERS);
    const attrs = conn.labelAttrs ?? {};
    const ink = colorOf(attrs, 'color');
    const bold = choice(attrs, 'font-weight', WEIGHTS) === 'bold';
    const fontSize = Math.max(1, applied(attrs, 'font-size', BASE_FONT));
    const length = Math.hypot(end.x - start.x, end.y - start.y);
    // 짧은 선은 끝점을 시작점에 맞춘다. 그리기 단계는 길이가 0인 선을 건너뛴다.
    // 두 끝은 따로 둔다. 같은 객체면 라벨 자리를 늘릴 때(fitLines) 그 점이 두 번 옮겨진다
    const line: ConnectorLine = {
      from: start,
      to: length > MIN_LENGTH ? end : { ...start },
      ...(bends.length > 0 ? { bends } : {}),
      kind: conn.kind,
      stroke,
      border,
    };
    if (conn.label && length > MIN_LENGTH) {
      const offset = LABEL_OFFSET + (Math.max(0, fontSize - BASE_FONT) * DEFAULTS.lineHeightRatio) / 2;
      line.label = {
        color: ink === 'none' ? undefined : ink,
        bold,
        fontSize,
        text: conn.label,
        ...beside(start, end, offset),
      };
      if (routed) waiting.push({ label: line.label, routed, offset });
    }
    lines.push(line);
  }
  placeLabels(laid, lines, waiting, measurer);
  fitLines(laid, lines, measurer);
  return { lines, warnings };
}
