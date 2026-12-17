/** 원문과 편집기에는 상대 경로를 남기고, 실제 그림은 HTML 하나만 열어도 보이게 한다. */
declare const GUIDE_SAMPLE_PNG: string;
export function embedSample(html: string): string {
  if (typeof GUIDE_SAMPLE_PNG === 'undefined' || !GUIDE_SAMPLE_PNG) return html;
  return html.replaceAll('<img src="../../examples/assets/fig-a.png"', `<img src="${GUIDE_SAMPLE_PNG}"`);
}
