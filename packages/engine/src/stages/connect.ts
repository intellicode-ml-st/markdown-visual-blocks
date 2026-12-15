/**
 * 4 연결선. 배치가 끝난 오브젝트의 가장자리를 찾아 선의 경로를 계산한다.
 * 가장자리의 모양은 종류 정의에 묻는다.
 */
import type { KindRegistry } from '../kinds/registry';
import type { Connection, ConnectorLine, PlacedNode, Point, Warning } from '../model';
import { closest } from '../suggest';
import { makeWarning } from '../warn';

/** 연결선과 라벨 사이의 거리 */
const LABEL_OFFSET = 10;
/** 잘못된 연결이 많아도 블록 하나에서 이름을 비교하는 횟수를 제한한다. */
const MAX_HINT_COMPARISONS = 10_000;

export function connect(
  roots: PlacedNode[],
  connections: Connection[],
  registry: KindRegistry,
): { lines: ConnectorLine[]; warnings: Warning[] } {
  const byName = new Map<string, PlacedNode>();
  const walk = (placed: PlacedNode): void => {
    // 이름이 겹치면 먼저 적은 쪽을 쓴다
    if (placed.node.name && !byName.has(placed.node.name)) byName.set(placed.node.name, placed);
    placed.children.forEach(walk);
  };
  roots.forEach(walk);

  const hints = new Map<string, string | undefined>();
  const hintFor = (name: string): string | undefined => {
    if (!byName.size) return;
    if (!hints.has(name)) {
      // 일부만 보면 동점이나 더 가까운 이름을 놓칠 수 있어 후보 전체를 볼 수 있을 때만 추천한다.
      if ((hints.size + 1) * byName.size > MAX_HINT_COMPARISONS) return;
      hints.set(name, closest(name, byName.keys()));
    }
    return hints.get(name);
  };

  const centerOf = (p: PlacedNode): Point => ({
    x: p.box.x + p.box.width / 2,
    y: p.box.y + p.box.height / 2,
  });

  const lines: ConnectorLine[] = [];
  const warnings: Warning[] = [];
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
    const start = fromDef.anchor(from.box, centerOf(to));
    const end = toDef.anchor(to.box, centerOf(from));
    const line: ConnectorLine = { from: start, to: end, kind: conn.kind };
    const length = Math.hypot(end.x - start.x, end.y - start.y);
    if (conn.label && length > 0) {
      // 라벨은 선의 가운데에서 선과 직각으로 조금 띄운다. 위쪽을 고른다
      let nx = -(end.y - start.y) / length;
      let ny = (end.x - start.x) / length;
      if (ny > 0 || (ny === 0 && nx < 0)) {
        nx = -nx;
        ny = -ny;
      }
      line.label = {
        text: conn.label,
        at: { x: (start.x + end.x) / 2 + nx * LABEL_OFFSET, y: (start.y + end.y) / 2 + ny * LABEL_OFFSET },
        // 세로에 가까운 선의 라벨은 선 옆에서 시작한다
        anchor: Math.abs(nx) > 0.7 ? 'start' : 'middle',
      };
    }
    lines.push(line);
  }
  return { lines, warnings };
}
