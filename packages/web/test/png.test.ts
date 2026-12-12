// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { svgToPngBase64 } from '../src/png';

/** 그림은 곧바로 읽히고, 캔버스는 주어진 값을 돌려주는 흉내 */
function fakeCanvas(dataUrl: string): void {
  vi.stubGlobal(
    'Image',
    class {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_: string) {
        queueMicrotask(() => this.onload?.());
      }
    },
  );
  const create = document.createElement.bind(document);
  vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
    if (tag !== 'canvas') return create(tag);
    return {
      width: 0,
      height: 0,
      getContext: () => ({ drawImage: () => undefined }),
      toDataURL: () => dataUrl,
    } as unknown as HTMLCanvasElement;
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('SVG 를 PNG 로', () => {
  it('PNG 자료를 앞머리 없이 돌려준다', async () => {
    fakeCanvas('data:image/png;base64,UE5H');
    await expect(svgToPngBase64('<svg/>', 10, 10)).resolves.toBe('UE5H');
  });

  it('그릴 수 없는 캔버스가 "data:," 를 돌려주면 실패로 본다', async () => {
    fakeCanvas('data:,');
    await expect(svgToPngBase64('<svg/>', 100000, 100000)).rejects.toThrow(/PNG 를 만들지 못했다/);
  });
});
