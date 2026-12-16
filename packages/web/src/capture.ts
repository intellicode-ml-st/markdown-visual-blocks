/**
 * 화면에 그려진 블록 하나를 파일로 옮길 수 있는 SVG 한 장으로 만든다 (블록 이미지 저장, ADR-011).
 * 그림은 엔진의 SVG 그대로이고, 칸 안의 Markdown 과 이미지는 foreignObject 로 같은 자리에 넣는다.
 * 파일에는 화면의 스타일이 따라가지 않으므로, 칸 안의 글에 쓰는 스타일을 여기서 정해 그림에 함께 넣는다.
 */
import type { BlockResult } from '@mdv/engine';
import { nameHeadings } from './headings';

/** 칸 안의 글의 모양. 결과 창에서 잴 때와 파일 안에서 그릴 때 같은 것을 쓴다 */
export const FRAGMENT_CLASS = 'mdv-md';
export const FRAGMENT_CSS = `
.mdv-md { font: 14px/1.6 system-ui, sans-serif; color: #222222; overflow-wrap: break-word; }
.mdv-md p, .mdv-md ul, .mdv-md ol, .mdv-md pre, .mdv-md table, .mdv-md blockquote { margin: 0 0 8px; }
.mdv-md h1, .mdv-md h2, .mdv-md h3, .mdv-md h4 { margin: 0 0 8px; line-height: 1.3; }
.mdv-md h1 { font-size: 22px; } .mdv-md h2 { font-size: 18px; } .mdv-md h3 { font-size: 16px; } .mdv-md h4 { font-size: 14px; }
.mdv-md ul, .mdv-md ol { padding-left: 22px; }
.mdv-md a { color: #0969da; text-decoration: none; }
.mdv-md code { font: 12px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; background: rgba(127, 127, 127, 0.18); padding: 1px 4px; border-radius: 3px; }
.mdv-md pre { background: #f3f4f6; padding: 8px 10px; border-radius: 4px; white-space: pre-wrap; }
.mdv-md pre code { background: none; padding: 0; }
.mdv-md blockquote { padding-left: 10px; border-left: 3px solid #c8ccd1; color: #555555; }
.mdv-md table { border-collapse: collapse; }
.mdv-md th, .mdv-md td { border: 1px solid #c8ccd1; padding: 3px 8px; }
.mdv-md img { max-width: 100%; }
.mdv-md > :first-child { margin-top: 0; } .mdv-md > :last-child { margin-bottom: 0; }
`;

/** 변환한 문서의 모양. 화면의 스타일이 따라가지 않으므로 여기서 정한다. 폭은 그림을 잰 폭과 같다 */
const PAGE_CSS = `
body { margin: 0; background: #ffffff; color: #222222; font: 16px/1.7 system-ui, sans-serif; }
main { box-sizing: content-box; max-width: 800px; margin: 0 auto; padding: 32px 24px 64px; overflow-wrap: break-word; }
h1, h2, h3, h4 { line-height: 1.3; margin: 1.6em 0 0.6em; }
h1, h2 { padding-bottom: 0.3em; border-bottom: 1px solid #d8dee4; }
a { color: #0969da; }
code { font: 0.875em/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; background: rgba(127, 127, 127, 0.15); padding: 1px 4px; border-radius: 3px; }
pre { background: #f6f8fa; padding: 12px 14px; border-radius: 6px; overflow: auto; }
pre code { background: none; padding: 0; }
blockquote { margin: 0; padding-left: 14px; border-left: 4px solid #d0d7de; color: #57606a; }
table { border-collapse: collapse; }
th, td { border: 1px solid #d0d7de; padding: 6px 12px; }
img { max-width: 100%; }
.mdv-figure { margin: 16px 0; }
.mdv-figure > svg { display: block; max-width: 100%; height: auto; }
`;

const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** 변환한 본문을 파일 하나로 열리는 HTML 문서로 만든다. 스크립트는 넣지 않는다 */
export function convertedPage(title: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>${PAGE_CSS}</style>
</head>
<body>
<main>
${body}
</main>
</body>
</html>
`;
}

export function composeSvg(
  block: BlockResult,
  slots: ReadonlyMap<string, HTMLElement>,
  reserved: ReadonlySet<string> = new Set(),
): string {
  if (!block.svg) return '';
  const serializer = new XMLSerializer();
  let inner = '';
  for (const placement of block.slots) {
    const slot = slots.get(placement.slotId);
    const body = slot?.firstElementChild;
    if (!slot || !body) continue;
    const box = slot.ownerDocument.createElement('div');
    box.style.cssText = `box-sizing: border-box; width: ${placement.width}px; height: ${placement.height}px; overflow: ${placement.clip ? 'hidden' : 'visible'};`;
    if (placement.color) box.style.color = placement.color;
    box.appendChild(body.cloneNode(true));
    // 변환본에서는 함께 열린 미리보기나 다른 변환 작업의 ID를 제외한다.
    nameHeadings(box, placement.slotId, (id) => reserved.has(id));
    inner += `<foreignObject x="${placement.x}" y="${placement.y}" width="${placement.width}" height="${placement.height}">${serializer.serializeToString(box)}</foreignObject>`;
  }
  if (inner === '') return block.svg;
  const style = `<style>${FRAGMENT_CSS.replace(/</g, '&lt;')}</style>`;
  // 치환 문자열이 아니라 함수로 넣는다. 칸 내용의 $$, $& 가 치환 표기로 읽히지 않는다
  return block.svg.replace(/<\/svg>\s*$/, () => `${style}${inner}</svg>`);
}
