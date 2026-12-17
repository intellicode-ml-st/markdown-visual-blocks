import type { PlacedNode } from './model';

/** 배치한 오브젝트와 그 안에 속한 좌표를 함께 옮긴다. */
export function shift(placed: PlacedNode, dx: number, dy: number): void {
  placed.box.x += dx;
  placed.box.y += dy;
  for (const extra of [placed.content, placed.frame]) {
    if (!extra) continue;
    extra.x += dx;
    extra.y += dy;
  }
  for (const line of placed.dividers ?? []) {
    line.x1 += dx;
    line.x2 += dx;
    line.y1 += dy;
    line.y2 += dy;
  }
  for (const child of placed.children) shift(child, dx, dy);
}
