/** SVG 출력의 정규화 도구. 같은 입력에 글자 단위로 같은 출력을 내기 위한 것이다 (ADR-010). */
export function num(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return (Object.is(rounded, -0) ? 0 : rounded).toString();
}

export function esc(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
