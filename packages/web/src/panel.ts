/**
 * 결과 창 화면부. 그림을 보여 주고 PNG 로 바꿔 저장할 자료를 돌려준다.
 * 블록 이미지 저장에서는 화면 실행부를 그대로 써서 미리보기와 같은 방식으로 재고 그린다 (ADR-011).
 * 호스트의 기능은 post 함수로만 받는다 (의존 규칙 2).
 */
import { formatWarning, type Warning } from '@mdv/engine';
import { composeSvg } from './capture';
import { captureDocument, convertDocument, stageDocument } from './convert';
import type { FromPanel, ToPanel } from './messages';
import { BLOCK_SELECTOR, resultOf } from './mount';
import { svgToPngBase64 } from './png';

export function startPanel(doc: Document, post: (message: FromPanel) => void): void {
  const stage = doc.getElementById('stage');
  const notes = doc.getElementById('warnings');
  if (!stage) return;

  const show = (svg: string, width: number, height: number, lines: string[]): void => {
    const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml');
    stage.replaceChildren(doc.importNode(parsed.documentElement, true));
    notes?.replaceChildren(
      ...lines.map((line) => {
        const item = doc.createElement('li');
        item.textContent = line;
        return item;
      }),
    );
    svgToPngBase64(svg, width, height)
      .then((pngBase64) => post({ type: 'result', svg, pngBase64, warnings: lines.length }))
      .catch((error: Error) => post({ type: 'error', message: error.message }));
  };

  const capture = async (html: string, line: number): Promise<void> => {
    const { work, lines } = await stageDocument(doc, html, false);
    const target = work.querySelector<HTMLElement>(`${BLOCK_SELECTOR}[data-mdv-line="${line}"]`);
    const result = target ? resultOf(target) : undefined;
    if (!result) throw new Error('대상 블록을 찾을 수 없음');
    const { block, slots } = result;
    const warnings: Warning[] = block.warnings;
    if (block.status !== 'drawn' || !block.svg) {
      throw new Error(warnings.map(formatWarning).join(' / ') || '그림이 없는 블록임');
    }
    const svg = composeSvg(block, slots);
    work.remove();
    show(svg, block.width, block.height, [...warnings.map(formatWarning), ...lines]);
  };

  const figures = async (html: string): Promise<void> => {
    const { figures: all, lines } = await captureDocument(doc, html);
    const withPng = [];
    for (const figure of all) {
      withPng.push(
        figure.svg
          ? { ...figure, pngBase64: await svgToPngBase64(figure.svg, figure.width, figure.height) }
          : figure,
      );
    }
    post({ type: 'figures', figures: withPng, lines });
  };

  window.addEventListener('message', (event: MessageEvent<ToPanel>) => {
    const message = event.data;
    if (message.type === 'show') {
      show(message.svg, message.width, message.height, message.warnings.map(formatWarning));
    } else if (message.type === 'capture') {
      capture(message.html, message.line).catch((error: Error) =>
        post({ type: 'error', message: error.message }),
      );
    } else if (message.type === 'figures') {
      figures(message.html).catch((error: Error) => post({ type: 'error', message: error.message }));
    } else if (message.type === 'convert') {
      convertDocument(doc, message.html)
        .then((result) => post({ type: 'converted', ...result }))
        .catch((error: Error) => post({ type: 'error', message: error.message }));
    }
  });

  post({ type: 'ready' });
}
