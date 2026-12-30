/**
 * 가로와 세로로만 가는 길 찾기. 좌표만 다루고 오브젝트의 종류와 배치를 모른다 (ADR-034).
 * 상자의 모서리에서 나온 좌표로 성긴 격자를 만들고, 비용(길이, 꺾임, 겹침)이 가장 적은 길을 고른다.
 * 같은 두 오브젝트를 잇는 다른 선이 쓴 변을 다시 쓰는 것은 비용에 더하지 않고, 그 수를 비용보다 먼저 견준다.
 * 비용은 상자의 크기와 이미 그은 선의 수만큼 늘어나, 정한 값을 더하면 언젠가 그 값을 넘는다.
 * 비용이 같으면 격자의 번호가 앞선 쪽을 골라, 같은 입력에는 늘 같은 길을 낸다.
 */
import type { Box, Point } from './model';

/** 변의 차례이자 나아가는 방향: 오른쪽, 아래, 왼쪽, 위 */
export const SIDES = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
] as const;

/** 상자에서 띄우는 거리. 자리가 없으면 다음 값으로 다시 찾는다. 화살촉(8)보다 짧은 끝 구간은 만들지 않는다 */
const CLEARANCES = [12, 8];
/** 한 번 꺾을 때의 비용. 다른 선이 이미 닿은 변으로 드나들 때도 그 선마다 더한다. 한 번 더 꺾고 더 멀기까지 하면 비키지 않는다 */
const BEND = 40;
/** 이미 자리를 잡은 선이나 테두리를 따라가는 길이의 비용 배수. 여러 선이 겹친 자리는 선마다 거듭 곱한다 */
const ALONG = 3;
/** 이보다 가까우면 따라가는 것으로 본다 */
const NEAR = 4;
/** 상자 사이의 가운데가 아닌 줄의 비용 배수. 길이가 같으면 가운데로 간다 */
const OFF_CENTER = 1.02;
/** 좌표 계산의 오차로 가장자리에 닿은 선을 막힌 것으로 보지 않게 한다 */
const SLACK = 0.01;

export interface RouteRequest {
  /** 피할 상자. 두 끝의 상자도 넣는다 */
  obstacles: Box[];
  /** 두 끝에서 변마다 나가는 점. 차례는 SIDES 와 같다 */
  from: Point[];
  to: Point[];
  /** 길이 나갈 수 없는 바깥. 늘릴 수 있는 쪽은 무한대로 준다 */
  bounds: { left: number; right: number; top: number; bottom: number };
  /** 지나갈 수 있지만 테두리가 보이는 상자. 두 끝을 품은 묶음이다. 테두리를 따라가지 않게 그 바깥으로도 길을 낸다 */
  frames?: Box[];
  /** 따라가지 않으면 좋은 선: 직선, 바로 이어진 꺾인 선, 앞에 그은 꺾인 선, 칸 사이의 경계선. 비스듬한 구간은 보지 않는다 */
  drawn?: Point[][];
  /** 같은 두 오브젝트를 잇는 다른 선이 쓴 변의 번호 */
  usedFrom?: readonly number[];
  usedTo?: readonly number[];
}

/** 소수점 아래 셋째 자리로 맞춘다. 같은 자리가 계산 오차로 두 줄이 되지 않게 한다 */
const snap = (v: number): number => Math.round(v * 1000) / 1000;

const outline = ({ x, y, width, height }: Box): Point[] => [
  { x, y },
  { x: x + width, y },
  { x: x + width, y: y + height },
  { x, y: y + height },
  { x, y },
];

/** 두 구간 ab 와 pq 가 along 방향으로 나란히 얹히는가 */
const rides = (a: Point, b: Point, p: Point, q: Point, along: 'x' | 'y', across: 'x' | 'y'): boolean =>
  a[across] === b[across] &&
  p[across] === q[across] &&
  Math.abs(a[across] - p[across]) < NEAR - SLACK &&
  Math.min(Math.max(a[along], b[along]), Math.max(p[along], q[along])) >
    Math.max(Math.min(a[along], b[along]), Math.min(p[along], q[along])) + SLACK;

/** 길이 이미 있는 선에 얹혀 가는가. 엇갈리는 것은 세지 않는다. 변마다 모든 선과 견주므로 구간의 목록을 새로 만들지 않는다 */
function follows(path: Point[], line: Point[]): boolean {
  for (let i = 1; i < path.length; i++)
    for (let k = 1; k < line.length; k++) {
      const [a, b, p, q] = [path[i - 1]!, path[i]!, line[k - 1]!, line[k]!];
      if (rides(a, b, p, q, 'x', 'y') || rides(a, b, p, q, 'y', 'x')) return true;
    }
  return false;
}

/** 겹치지 않게 늘어놓은 구간들 사이 빈틈의 가운데 */
function middles(spans: [number, number][]): number[] {
  const sorted = [...spans].sort((a, b) => a[0] - b[0]);
  const found: number[] = [];
  let reach = sorted[0]?.[1] ?? 0;
  for (const [start, end] of sorted) {
    if (start > reach) found.push(snap((reach + start) / 2));
    reach = Math.max(reach, end);
  }
  return found;
}

/** 범위 안의 줄을 차례로 늘어놓고, 좌표로 번호를 찾게 한다 */
function axis(values: number[], low: number, high: number): { at: number[]; index: Map<number, number> } {
  const at = [...new Set(values)].filter((v) => v >= low && v <= high).sort((a, b) => a - b);
  return { at, index: new Map(at.map((v, i) => [v, i])) };
}

/** 찾는 중인 길. reused 는 다시 쓴 변의 수다 */
interface Step {
  reused: number;
  cost: number;
  state: number;
}

/** 다시 쓴 변이 적은 것, 비용이 작은 것, 번호가 앞선 것부터 꺼낸다 */
class Queue {
  private readonly items: Step[] = [];

  private before(a: number, b: number): boolean {
    const x = this.items[a]!;
    const y = this.items[b]!;
    return (x.reused - y.reused || x.cost - y.cost || x.state - y.state) < 0;
  }

  private swap(a: number, b: number): void {
    [this.items[a], this.items[b]] = [this.items[b]!, this.items[a]!];
  }

  push(step: Step): void {
    let i = this.items.push(step) - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!this.before(i, parent)) break;
      this.swap(i, parent);
      i = parent;
    }
  }

  pop(): Step | undefined {
    const top = this.items[0];
    const last = this.items.pop();
    if (top && last && this.items.length > 0) {
      this.items[0] = last;
      for (let i = 0; ;) {
        let least = i;
        for (const child of [2 * i + 1, 2 * i + 2])
          if (child < this.items.length && this.before(child, least)) least = child;
        if (least === i) break;
        this.swap(i, least);
        i = least;
      }
    }
    return top;
  }
}

/** 마주 보는 두 변 사이가 비어 있으면 그대로 잇는다. 간격이 띄울 거리보다 좁은 이웃도 돌아가지 않는다 */
function facing(request: RouteRequest, from: Point[], to: Point[]): Point[] | undefined {
  for (const [side, [dx, dy]] of SIDES.entries()) {
    const back = (side + 2) % 4;
    if (request.usedFrom?.includes(side) || request.usedTo?.includes(back)) continue;
    const a = from[side]!;
    const b = to[back]!;
    const ahead = (b.x - a.x) * dx + (b.y - a.y) * dy;
    if (ahead < 0 || (dx === 0 ? a.x !== b.x : a.y !== b.y)) continue;
    const blocked = request.obstacles.some(
      (o) =>
        Math.max(a.x, b.x) > o.x + SLACK &&
        Math.min(a.x, b.x) < o.x + o.width - SLACK &&
        Math.max(a.y, b.y) > o.y + SLACK &&
        Math.min(a.y, b.y) < o.y + o.height - SLACK,
    );
    if (!blocked) return [a, b];
  }
  return undefined;
}

function search(
  request: RouteRequest,
  from: Point[],
  to: Point[],
  gap: number,
  drawn: Point[][],
): { path: Point[]; reused: number } | undefined {
  const { obstacles, bounds, frames = [] } = request;
  const out = (p: Point, side: number): Point => ({
    x: snap(p.x + SIDES[side]![0] * gap),
    y: snap(p.y + SIDES[side]![1] * gap),
  });
  const starts = from.map(out);
  const ends = to.map(out);

  const centerX = middles(obstacles.map((o) => [o.x, o.x + o.width]));
  const centerY = middles(obstacles.map((o) => [o.y, o.y + o.height]));
  // 두 끝 사이의 가운데. 사이에 다른 상자가 있어 위의 빈틈으로는 나오지 않을 수 있다
  for (const [a, b] of [
    [from[0]!, to[2]!],
    [to[0]!, from[2]!],
  ] as const)
    if (a.x < b.x) centerX.push(snap((a.x + b.x) / 2));
  for (const [a, b] of [
    [from[1]!, to[3]!],
    [to[1]!, from[3]!],
  ] as const)
    if (a.y < b.y) centerY.push(snap((a.y + b.y) / 2));

  // 묶음의 안쪽 여백이 띄우는 거리와 같으면 안쪽 줄은 테두리에 얹힌다. 바깥 줄도 둔다
  const boxes = [...obstacles, ...frames];
  const ports = [...starts, ...ends];
  const xs = axis(
    [
      ...centerX,
      ...ports.map((p) => p.x),
      ...boxes.flatMap((o) => [snap(o.x - gap), snap(o.x + o.width + gap)]),
    ],
    bounds.left,
    bounds.right,
  );
  const ys = axis(
    [
      ...centerY,
      ...ports.map((p) => p.y),
      ...boxes.flatMap((o) => [snap(o.y - gap), snap(o.y + o.height + gap)]),
    ],
    bounds.top,
    bounds.bottom,
  );
  const X = xs.at;
  const Y = ys.at;
  const W = X.length;
  const H = Y.length;
  if (W === 0 || H === 0) return undefined;

  // 칸 사이마다 지나는 비용의 배수. 0 이면 막혔다. across 는 오른쪽 칸으로, down 은 아래 칸으로 가는 길
  const centers = { x: new Set(centerX), y: new Set(centerY) };
  const across = new Float64Array(W * H);
  const down = new Float64Array(W * H);
  const inside = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) across.fill(centers.y.has(Y[j]!) ? 1 : OFF_CENTER, j * W, (j + 1) * W);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) down[j * W + i] = centers.x.has(X[i]!) ? 1 : OFF_CENTER;
  /** 값이 low 보다 큰 첫 줄의 번호 */
  const after = (line: number[], low: number): number => {
    let a = 0;
    let b = line.length;
    while (a < b) {
      const mid = (a + b) >> 1;
      if (line[mid]! > low) b = mid;
      else a = mid + 1;
    }
    return a;
  };
  for (const o of obstacles) {
    const left = o.x - gap + SLACK;
    const right = o.x + o.width + gap - SLACK;
    const top = o.y - gap + SLACK;
    const bottom = o.y + o.height + gap - SLACK;
    const i0 = after(X, left);
    const j0 = after(Y, top);
    for (let j = j0; j < H && Y[j]! < bottom; j++) {
      for (let i = Math.max(0, i0 - 1); i < W && X[i]! < right; i++) across[j * W + i] = 0;
      for (let i = i0; i < W && X[i]! < right; i++) inside[j * W + i] = 1;
    }
    for (let i = i0; i < W && X[i]! < right; i++)
      for (let j = Math.max(0, j0 - 1); j < H && Y[j]! < bottom; j++) down[j * W + i] = 0;
  }
  for (const line of drawn) {
    for (let k = 1; k < line.length; k++) {
      const p = line[k - 1]!;
      const q = line[k]!;
      const [x0, x1, y0, y1] = [
        Math.min(p.x, q.x),
        Math.max(p.x, q.x),
        Math.min(p.y, q.y),
        Math.max(p.y, q.y),
      ];
      if (p.y === q.y)
        for (let j = after(Y, y0 - NEAR); j < H && Y[j]! < y0 + NEAR; j++)
          for (let i = Math.max(0, after(X, x0) - 1); i < W && X[i]! < x1; i++) across[j * W + i]! *= ALONG;
      else if (p.x === q.x)
        for (let i = after(X, x0 - NEAR); i < W && X[i]! < x0 + NEAR; i++)
          for (let j = Math.max(0, after(Y, y0) - 1); j < H && Y[j]! < y1; j++) down[j * W + i]! *= ALONG;
    }
  }

  // 상태는 칸과 나아가는 방향이다
  const cellOf = (p: Point): number | undefined => {
    const i = xs.index.get(p.x);
    const j = ys.index.get(p.y);
    if (i === undefined || j === undefined || inside[j * W + i]) return undefined;
    return j * W + i;
  };
  const best = new Float64Array(W * H * 4).fill(Infinity);
  /** 상태마다 best 의 길이 다시 쓴 변의 수. 닿지 않은 상태는 있을 수 있는 수(2)보다 크다 */
  const least = new Uint8Array(W * H * 4).fill(3);
  const came = new Int32Array(W * H * 4).fill(-1);
  const queue = new Queue();
  const reach = (step: Step, previous: number): void => {
    const { reused, cost, state } = step;
    if (reused > least[state]! || (reused === least[state] && cost >= best[state]!)) return;
    least[state] = reused;
    best[state] = cost;
    came[state] = previous;
    queue.push(step);
  };
  /** 변에서 띄운 점까지는 격자에 없어 따라가는 비용이 들지 않는다. 그 구간에 얹힌 선을 따로 센다 */
  const shared = (port: Point, p: Point): number =>
    BEND * drawn.filter((line) => follows([port, p], line)).length;
  const again = (used: readonly number[] | undefined, side: number) => Number(used?.includes(side) ?? false);
  starts.forEach((p, side) => {
    const cell = cellOf(p);
    if (cell !== undefined)
      reach(
        { reused: again(request.usedFrom, side), cost: shared(from[side]!, p), state: cell * 4 + side },
        -1,
      );
  });
  /** 끝에 닿는 상태마다 마지막으로 더할, 다시 쓴 변의 수와 비용 */
  const goals = new Map<number, { reused: number; cost: number }>();
  ends.forEach((p, side) => {
    const cell = cellOf(p);
    if (cell !== undefined)
      goals.set(cell * 4 + ((side + 2) % 4), {
        reused: again(request.usedTo, side),
        cost: shared(to[side]!, p),
      });
  });
  if (goals.size === 0) return undefined;

  let goal: Step | undefined;
  const beats = (reused: number, cost: number): boolean =>
    !goal || reused < goal.reused || (reused === goal.reused && cost < goal.cost);
  for (let next = queue.pop(); next && beats(next.reused, next.cost); next = queue.pop()) {
    const { reused, cost, state } = next;
    if (reused > least[state]! || cost > best[state]!) continue;
    const last = goals.get(state);
    if (last && beats(reused + last.reused, cost + last.cost))
      goal = { reused: reused + last.reused, cost: cost + last.cost, state };
    const side = state % 4;
    const cell = (state - side) / 4;
    const i = cell % W;
    const j = (cell - i) / W;
    const [dx, dy] = SIDES[side]!;
    const ni = i + dx;
    const nj = j + dy;
    if (ni >= 0 && ni < W && nj >= 0 && nj < H) {
      const rate = dx !== 0 ? across[j * W + Math.min(i, ni)]! : down[Math.min(j, nj) * W + i]!;
      const length = dx !== 0 ? Math.abs(X[ni]! - X[i]!) : Math.abs(Y[nj]! - Y[j]!);
      if (rate > 0) reach({ reused, cost: cost + length * rate, state: (nj * W + ni) * 4 + side }, state);
    }
    for (const turn of [1, 3])
      reach({ reused, cost: cost + BEND, state: cell * 4 + ((side + turn) % 4) }, state);
  }
  if (!goal) return undefined;

  const path: Point[] = [to[((goal.state % 4) + 2) % 4]!];
  let first = goal.state;
  for (let state = goal.state; state !== -1; state = came[state]!) {
    const cell = (state - (state % 4)) / 4;
    path.unshift({ x: X[cell % W]!, y: Y[Math.floor(cell / W)]! });
    first = state;
  }
  path.unshift(from[first % 4]!);
  // 같은 자리와, 곧게 이어지는 가운데 점을 뺀다
  const kept: Point[] = [];
  for (const p of path) {
    const b = kept.at(-1);
    const a = kept.at(-2);
    if (b && b.x === p.x && b.y === p.y) continue;
    if (a && b && ((a.x === b.x && b.x === p.x) || (a.y === b.y && b.y === p.y))) kept.pop();
    kept.push(p);
  }
  return { path: kept, reused: goal.reused };
}

const snapped = ({ x, y }: Point): Point => ({ x: snap(x), y: snap(y) });

/** 마주 보고 사이가 비어 바로 잇는 길. 다른 짝을 잇는 선이 어디에 있든 달라지지 않는다. 바로 이을 수 없으면 undefined */
export const directRoute = (request: RouteRequest): Point[] | undefined =>
  facing(request, request.from.map(snapped), request.to.map(snapped));

/** 두 끝을 잇는 가로와 세로의 길. 첫 점과 마지막 점은 두 끝의 변 위에 있다. 길이 없으면 undefined */
export function findRoute(request: RouteRequest): Point[] | undefined {
  const from = request.from.map(snapped);
  const to = request.to.map(snapped);
  const direct = facing(request, from, to);
  if (direct) return direct;
  const drawn = [...(request.drawn ?? []), ...(request.frames ?? []).map(outline)];
  let usable: { path: Point[]; reused: number; along: number } | undefined;
  for (const gap of CLEARANCES) {
    const found = search(request, from, to, gap, drawn);
    if (!found) continue;
    // 쓴 변을 다시 쓰거나 다른 선에 얹힌 길은 덜 띄운 길이 더 낫지 않을 때만 쓴다
    const next = { ...found, along: Number(drawn.some((line) => follows(found.path, line))) };
    if (!usable || (next.reused - usable.reused || next.along - usable.along) < 0) usable = next;
    if (usable.reused + usable.along === 0) break;
  }
  return usable?.path;
}
