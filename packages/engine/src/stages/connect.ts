/**
 * 4 연결선. 배치가 끝난 오브젝트의 가장자리를 찾아 선의 경로를 계산한다.
 * 가장자리의 모양은 종류 정의에 묻는다.
 */
import { parseAmount, parseColor } from '../attrs';
import { BORDERS, COLORS, DEFAULTS, WEIGHTS } from '../tables';
import type { KindRegistry } from '../kinds/registry';
import type { Connection, ConnectorLine, PlacedNode, Point, Warning, SourceValue } from '../model';
import { referenceHints } from '../suggest';
import { makeWarning } from '../warn';

/** 연결선과 라벨 사이의 거리 */
const LABEL_OFFSET = 10;
const BASE_FONT = DEFAULTS.fontSize + DEFAULTS.labelFontDelta;

type Attributes = Record<string, SourceValue> | undefined;
function appearance(conn: Connection, warnings: Warning[]) {
  function read<T>(attrs: Attributes, key: string, parse: (value: string) => T | undefined): T | undefined {
    const attr = attrs?.[key];
    if (!attr) return;
    const value = parse(attr.value);
    if (value === undefined) warnings.push(makeWarning('bad-value', attr.line, `${key}: ${attr.value}`));
    return value;
  }
  const color = (value: string) => parseColor(value, COLORS);
  const stroke = read(conn.lineAttrs, 'stroke', color);
  const border = read(conn.lineAttrs, 'border', (v) => BORDERS.find((b) => v === b));
  const ink = read(conn.labelAttrs, 'color', color);
  const bold = read(conn.labelAttrs, 'font-weight', (v) => WEIGHTS.find((w) => w === v)) === 'bold';
  const size = read(conn.labelAttrs, 'font-size', (v) => {
    const n = parseAmount(v);
    if (!n || !Number.isFinite(n.value)) return;
    return Math.max(1, n.delta ? BASE_FONT + n.value : n.value);
  });
  return { stroke, border, bold, color: ink === 'none' ? undefined : ink, fontSize: size ?? BASE_FONT };
}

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

  const hintFor = referenceHints([byName.keys()]);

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
    const { stroke, border, color, bold, fontSize } = appearance(conn, warnings);
    const line: ConnectorLine = { from: start, to: end, kind: conn.kind, stroke, border };
    const length = Math.hypot(end.x - start.x, end.y - start.y);
    if (conn.label && length > 0) {
      // 라벨은 선의 가운데에서 선과 직각으로 조금 띄운다. 위쪽을 고른다
      let nx = -(end.y - start.y) / length;
      let ny = (end.x - start.x) / length;
      if (ny > 0 || (ny === 0 && nx < 0)) {
        nx = -nx;
        ny = -ny;
      }
      const offset = LABEL_OFFSET + (Math.max(0, fontSize - BASE_FONT) * DEFAULTS.lineHeightRatio) / 2;
      line.label = {
        color,
        bold,
        fontSize,
        text: conn.label,
        at: { x: (start.x + end.x) / 2 + nx * offset, y: (start.y + end.y) / 2 + ny * offset },
        // 세로에 가까운 선의 라벨은 선 옆에서 시작한다
        anchor: Math.abs(nx) > 0.7 ? 'start' : 'middle',
      };
    }
    lines.push(line);
  }
  return { lines, warnings };
}
