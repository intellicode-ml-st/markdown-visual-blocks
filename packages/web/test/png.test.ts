// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { svgToPngBase64 } from '../src/png';
import { stubCanvas } from './stub-canvas';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('SVG 를 PNG 로', () => {
  it('PNG 자료를 앞머리 없이 돌려준다', async () => {
    stubCanvas('data:image/png;base64,UE5H');
    await expect(svgToPngBase64('<svg/>', 10, 10)).resolves.toBe('UE5H');
  });

  it('그릴 수 없는 캔버스가 "data:," 를 돌려주면 실패로 본다', async () => {
    stubCanvas('data:,');
    await expect(svgToPngBase64('<svg/>', 100000, 100000)).rejects.toThrow(/PNG 를 만들지 못했다/);
  });
});
