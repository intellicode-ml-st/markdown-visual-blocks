/**
 * 4 연결선. 배치가 끝난 오브젝트의 가장자리를 찾아 선의 경로를 계산한다.
 * 가장자리의 모양은 종류 정의에 묻는다.
 */
import { attributeReaders } from '../attrs';
import { shift } from '../geometry';
import type { Measurer } from '../measurer';
import { BORDERS, DEFAULTS, WEIGHTS } from '../tables';
import type { KindRegistry } from '../kinds/registry';
import type { Connection, ConnectorLine, PlacedNode, Point, Warning, LaidOutBlock } from '../model';
import { referenceHints } from '../suggest';
import { makeWarning, pushUnique } from '../warn';

/** 연결선과 라벨 사이의 거리 */
const LABEL_OFFSET = 10;
/** 이보다 짧은 선은 길이 0으로 본다. 맞닿은 끝점의 거리가 계산 오차로 0이 아니게 나와도 선과 라벨을 그리지 않는다 */
const MIN_LENGTH = 1e-6;
const BASE_FONT = DEFAULTS.fontSize + DEFAULTS.labelFontDelta;

/** 자동 높이인 그림에만 필요한 공간을 더한다. 제목은 제자리에 남긴다. */
function fitLabels(laid: LaidOutBlock, lines: ConnectorLine[], measurer: Measurer) {
  if (laid.fixedHeight) return;
  const title = laid.title;
  const top = title ? title.y + title.lines.length * title.lineHeight : 0;
  let above = 0;
  let below = 0;
  for (const { label } of lines) {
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
    if (line.label) line.label.at.y += above;
  }
}

export function connect(
  laid: LaidOutBlock,
  connections: Connection[],
  registry: KindRegistry,
  measurer: Measurer,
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
    const stroke = colorOf(conn.lineAttrs ?? {}, 'stroke');
    const border = choice(conn.lineAttrs ?? {}, 'border', BORDERS);
    const attrs = conn.labelAttrs ?? {};
    const ink = colorOf(attrs, 'color');
    const bold = choice(attrs, 'font-weight', WEIGHTS) === 'bold';
    const fontSize = Math.max(1, applied(attrs, 'font-size', BASE_FONT));
    const length = Math.hypot(end.x - start.x, end.y - start.y);
    // 짧은 선은 끝점을 시작점에 맞춘다. 그리기 단계는 길이가 0인 선을 건너뛴다.
    // 두 끝은 따로 둔다. 같은 객체면 라벨 자리를 늘릴 때(fitLabels) 그 점이 두 번 옮겨진다
    const line: ConnectorLine = {
      from: start,
      to: length > MIN_LENGTH ? end : { ...start },
      kind: conn.kind,
      stroke,
      border,
    };
    if (conn.label && length > MIN_LENGTH) {
      // 라벨은 선의 가운데에서 선과 직각으로 조금 띄운다. 위쪽을 고른다
      let nx = -(end.y - start.y) / length;
      let ny = (end.x - start.x) / length;
      if (ny > 0 || (ny === 0 && nx < 0)) {
        nx = -nx;
        ny = -ny;
      }
      const offset = LABEL_OFFSET + (Math.max(0, fontSize - BASE_FONT) * DEFAULTS.lineHeightRatio) / 2;
      line.label = {
        color: ink === 'none' ? undefined : ink,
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
  fitLabels(laid, lines, measurer);
  return { lines, warnings };
}
