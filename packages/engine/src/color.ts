/**
 * 색의 밝기 판단. 채움색 위의 글자색을 고를 때 쓴다 (ADR-015).
 */

/** #rrggbb 가 밝은 색인가 */
export function isLight(hex: string): boolean {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 >= 140;
}

/** 채움색 위에서 읽히는 글자색 */
export function readableOn(fill: string): string {
  return isLight(fill) ? '#222222' : '#ffffff';
}
