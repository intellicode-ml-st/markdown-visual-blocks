/**
 * 화면 측정기. 측정기 인터페이스의 구현 중 하나다.
 * 화면에서 글자열의 실제 폭과 빈자리 내용의 실제 높이를 잰다.
 */
import { DEFAULTS, type Measurer } from '@mdv/engine';

export function createDomMeasurer(doc: Document, slotElements: Map<string, HTMLElement>): Measurer {
  const canvas = doc.createElement('canvas').getContext('2d');
  return {
    measureText(text, style) {
      const lineHeight = style.fontSize * DEFAULTS.lineHeightRatio;
      if (!canvas) return { width: text.length * style.fontSize, lineHeight };
      canvas.font = `${style.bold ? 'bold ' : ''}${style.fontSize}px ${DEFAULTS.fontFamily}`;
      return { width: canvas.measureText(text).width, lineHeight };
    },
    measureSlot(slotId, width) {
      const element = slotElements.get(slotId);
      if (!element) return { height: 0 };
      element.style.width = `${width}px`;
      return { height: element.getBoundingClientRect().height };
    },
  };
}
