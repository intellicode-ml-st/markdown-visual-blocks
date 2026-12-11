/**
 * 도형 종류들이 함께 쓰는 것: 가장자리 계산과 색.
 */
import { readableOn } from '../color';
import type { Box, PlacedNode, Point } from '../model';
import { num } from '../svg';
import type { DrawContext } from './registry';

export function center(box: Box): Point {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** 사각형의 중심에서 toward 로 가는 선이 가장자리와 만나는 점 */
export function rectAnchor(box: Box, toward: Point): Point {
  const c = center(box);
  const dx = toward.x - c.x;
  const dy = toward.y - c.y;
  if (dx === 0 && dy === 0) return c;
  const scaleX = dx === 0 ? Infinity : box.width / 2 / Math.abs(dx);
  const scaleY = dy === 0 ? Infinity : box.height / 2 / Math.abs(dy);
  const scale = Math.min(scaleX, scaleY);
  return { x: c.x + dx * scale, y: c.y + dy * scale };
}

export function ellipseAnchor(box: Box, toward: Point): Point {
  const c = center(box);
  const dx = toward.x - c.x;
  const dy = toward.y - c.y;
  const a = box.width / 2;
  const b = box.height / 2;
  if ((dx === 0 && dy === 0) || a === 0 || b === 0) return c;
  const scale = 1 / Math.hypot(dx / a, dy / b);
  return { x: c.x + dx * scale, y: c.y + dy * scale };
}

export function diamondAnchor(box: Box, toward: Point): Point {
  const c = center(box);
  const dx = toward.x - c.x;
  const dy = toward.y - c.y;
  const a = box.width / 2;
  const b = box.height / 2;
  if ((dx === 0 && dy === 0) || a === 0 || b === 0) return c;
  const scale = 1 / (Math.abs(dx) / a + Math.abs(dy) / b);
  return { x: c.x + dx * scale, y: c.y + dy * scale };
}

/** 채움과 테두리의 SVG 속성 */
export function shapePaint(placed: PlacedNode, ctx: DrawContext): string {
  const paint = placed.style.paint;
  const fill = paint.fill ?? ctx.palette.fill;
  const border = paint.border ?? 'solid';
  const stroke = border === 'none' ? 'none' : lineColor(placed, ctx);
  const dash =
    border === 'dashed' ? ' stroke-dasharray="6 4"' : border === 'dotted' ? ' stroke-dasharray="2 3"' : '';
  return `fill="${fill}" stroke="${stroke}" stroke-width="${num(ctx.defaults.strokeWidth)}"${dash}`;
}

/**
 * 글자색. 채움색을 지정한 도형의 글자는 테마를 따르지 않고 채움색의 밝기에 맞춰 고정한다 (ADR-015).
 */
export function textColor(placed: PlacedNode, ctx: DrawContext): string {
  const paint = placed.style.paint;
  if (paint.color) return paint.color;
  if (placed.style.backdrop) return readableOn(placed.style.backdrop);
  return ctx.palette.text;
}

/**
 * 색을 적지 않은 선의 색. 바깥 오브젝트의 채움색 위에 놓인 선은 테마가 아니라 그 색 위에서 보이는 색을 쓴다.
 * 어두운 테마의 밝은 선이 밝은 채움색 위에서 사라지지 않게 한다.
 */
export function lineColor(placed: PlacedNode, ctx: DrawContext): string {
  const paint = placed.style.paint;
  if (paint.stroke) return paint.stroke;
  // 자신의 채움색은 테두리의 안쪽이다. 테두리는 바깥(테마나 바깥 오브젝트의 채움색) 위에 놓인다
  const own = paint.fill && paint.fill !== 'none';
  if (own || !placed.style.backdrop) return ctx.palette.stroke;
  return readableOn(placed.style.backdrop) === '#ffffff' ? '#ffffff' : '#333333';
}
