/**
 * 5 그리기. 좌표가 확정된 결과를 SVG 로 만든다. 출력을 정규화한다 (ADR-010).
 * 빈자리는 그리지 않는다. 바깥이 채운다.
 */
import { own } from '../dict';
import type { DrawContext, KindRegistry } from '../kinds/registry';
import type { ConnectorLine, PlacedNode, PlacedTitle, Point, Size } from '../model';
import { esc, num } from '../svg';

function head(tip: Point, ux: number, uy: number, size: number, color: string): string {
  const baseX = tip.x - ux * size;
  const baseY = tip.y - uy * size;
  const half = size / 2;
  const points = [
    `${num(tip.x)},${num(tip.y)}`,
    `${num(baseX - uy * half)},${num(baseY + ux * half)}`,
    `${num(baseX + uy * half)},${num(baseY - ux * half)}`,
  ].join(' ');
  return `<polygon points="${points}" fill="${color}"/>`;
}

/** 한 구간의 길이와, 길이가 1인 방향 */
function direction(a: Point, b: Point): { x: number; y: number; length: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  return { x: dx / length, y: dy / length, length };
}

/** 연결선 하나. 화살촉이 있는 끝은 선을 화살촉의 밑변까지만 긋는다 */
function connector(line: ConnectorLine, ctx: DrawContext): string {
  const d = ctx.defaults;
  const { from, to } = line;
  const bends = line.bends ?? [];
  // 화살촉은 닿는 구간의 방향을 따른다. 직선이면 두 구간이 같다
  const first = direction(from, bends[0] ?? to);
  const last = direction(bends.at(-1) ?? from, to);
  if (first.length === 0) return '';
  const heads = line.kind === '--' ? 0 : line.kind === '<->' ? 2 : 1;
  const room = bends.length > 0 ? Math.min(first.length, last.length) : last.length / Math.max(1, heads);
  const size = Math.min(d.arrowSize, room);
  const endTrim = heads >= 1 ? size : 0;
  const startTrim = heads === 2 ? size : 0;
  const color = line.stroke ?? ctx.palette.stroke;
  let out = '';
  if (line.border !== 'none' && color !== 'none') {
    const dash = own(DASHES, line.border ?? 'solid') ?? '';
    const start = { x: from.x + first.x * startTrim, y: from.y + first.y * startTrim };
    const end = { x: to.x - last.x * endTrim, y: to.y - last.y * endTrim };
    const stroke = `stroke="${color}" stroke-width="${num(d.strokeWidth)}"${dash}`;
    if (bends.length > 0) {
      const points = [start, ...bends, end].map((p) => `${num(p.x)},${num(p.y)}`).join(' ');
      out = `<polyline points="${points}" fill="none" ${stroke}/>`;
    } else {
      out = `<line x1="${num(start.x)}" y1="${num(start.y)}" x2="${num(end.x)}" y2="${num(end.y)}" ${stroke}/>`;
    }
    if (heads >= 1) out += head(to, last.x, last.y, size, color);
    if (heads === 2) out += head(from, -first.x, -first.y, size, color);
  }
  if (line.label) {
    const weight = line.label.bold ? ' font-weight="bold"' : '';
    out += `<text x="${num(line.label.at.x)}" y="${num(line.label.at.y)}" text-anchor="${line.label.anchor}" dominant-baseline="central" font-size="${num(line.label.fontSize)}"${weight} fill="${line.label.color ?? ctx.palette.text}">${esc(line.label.text)}</text>`;
  }
  return out;
}

const DASHES: Record<string, string> = {
  dashed: ' stroke-dasharray="6 4"',
  dotted: ' stroke-dasharray="2 3"',
};

/**
 * 영역의 배경과 테두리. 지정했을 때만 그린다. 나눈 칸이면 칸 전체에 그린다.
 * 배경은 안의 것들보다 먼저, 테두리는 나중에 그린다. 안쪽 칸의 배경이 테두리를 반쯤 덮지 않는다.
 */
function regionFrame(placed: PlacedNode, ctx: DrawContext, part: 'fill' | 'stroke'): string {
  const paint = placed.style.paint;
  const b = placed.frame ?? placed.box;
  const rect = `<rect x="${num(b.x)}" y="${num(b.y)}" width="${num(b.width)}" height="${num(b.height)}"`;
  if (part === 'fill') {
    return paint.fill !== undefined && paint.fill !== 'none' ? `${rect} fill="${paint.fill}"/>` : '';
  }
  const border = paint.border ?? (paint.stroke ? 'solid' : 'none');
  if (border === 'none') return '';
  return `${rect} fill="none" stroke="${paint.stroke ?? ctx.palette.stroke}" stroke-width="${num(ctx.defaults.strokeWidth)}"${own(DASHES, border) ?? ''}/>`;
}

function dividerLines(placed: PlacedNode, ctx: DrawContext): string {
  const stroke = placed.style.paint.stroke ?? ctx.palette.stroke;
  const dash = own(DASHES, placed.style.divider) ?? '';
  return (placed.dividers ?? [])
    .map(
      (l) =>
        `<line x1="${num(l.x1)}" y1="${num(l.y1)}" x2="${num(l.x2)}" y2="${num(l.y2)}" stroke="${stroke}" stroke-width="${num(ctx.defaults.strokeWidth)}"${dash}/>`,
    )
    .join('');
}

function titleText(title: PlacedTitle, ctx: DrawContext): string {
  return title.lines
    .map(
      (line, i) =>
        `<text x="${num(title.x)}" y="${num(title.y + title.lineHeight * (i + 0.5))}" text-anchor="middle" dominant-baseline="central" font-size="${num(title.fontSize)}" font-weight="bold" fill="${ctx.palette.text}">${esc(line)}</text>`,
    )
    .join('');
}

export function draw(
  size: Size,
  roots: PlacedNode[],
  lines: ConnectorLine[],
  title: PlacedTitle | undefined,
  registry: KindRegistry,
  ctx: DrawContext,
  engineVersion: string,
): string {
  const d = ctx.defaults;
  const parts: string[] = [];
  const walk = (placed: PlacedNode): void => {
    const def = registry.get(placed.node.kind);
    if (def && !def.shape) parts.push(regionFrame(placed, ctx, 'fill'));
    if (def) parts.push(def.draw(placed, ctx));
    placed.children.forEach(walk);
    if (placed.dividers) parts.push(dividerLines(placed, ctx));
    if (def && !def.shape) parts.push(regionFrame(placed, ctx, 'stroke'));
  };
  roots.forEach(walk);
  for (const line of lines) parts.push(connector(line, ctx));
  if (title) parts.push(titleText(title, ctx));

  const w = num(size.width);
  const h = num(size.height);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="${esc(d.fontFamily)}" font-size="${num(d.fontSize)}" data-mdv-engine="${esc(engineVersion)}">` +
    (ctx.palette.background === 'none'
      ? ''
      : `<rect x="0" y="0" width="${w}" height="${h}" fill="${ctx.palette.background}"/>`) +
    parts.filter((p) => p !== '').join('') +
    `</svg>`
  );
}
