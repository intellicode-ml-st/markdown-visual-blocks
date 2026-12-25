/**
 * happy-dom 에는 그리는 캔버스와 그림 읽기가 없다. 검사에서 PNG 를 만드는 길을 지나가게 하는 흉내.
 * 그림은 곧바로 읽히고, 캔버스는 글자 폭을 글자 수로 재며, PNG 로는 정해진 자료(`PNG` 세 글자)를 돌려준다.
 * 화면 공통부와 두 호스트 어댑터의 검사가 함께 쓴다. 되돌리기는 vi.restoreAllMocks, vi.unstubAllGlobals
 */
import { vi } from 'vitest';

export const STUB_PNG_BASE64 = 'UE5H';
/** 크기를 읽을 수 있는 진짜 PNG (1x1). 보관함에 둘 이미지 파일로 쓴다 */
export const DOT_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

export function stubCanvas(dataUrl = `data:image/png;base64,${STUB_PNG_BASE64}`): void {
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
  // 원래 함수는 원형에서 가져온다. 여러 번 걸어도 흉내가 흉내를 부르지 않는다
  const create = Document.prototype.createElement;
  vi.spyOn(document, 'createElement').mockImplementation(((tag: string, options?: ElementCreationOptions) => {
    if (tag !== 'canvas') return create.call(document, tag, options);
    return {
      width: 0,
      height: 0,
      getContext: () => ({
        font: '',
        drawImage: () => undefined,
        measureText: (text: string) => ({ width: text.length * 7 }),
      }),
      toDataURL: () => dataUrl,
    } as unknown as HTMLCanvasElement;
  }) as typeof document.createElement);
}
