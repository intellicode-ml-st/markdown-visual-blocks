import { Resvg } from '@resvg/resvg-js';
import { describe, expect, it } from 'vitest';
import { toPng, withPngFonts } from '../src/png';

const svg = (weight: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="60" viewBox="0 0 300 60" font-family="system-ui, sans-serif" font-size="28"><rect width="300" height="60" fill="white"/><text x="10" y="40" font-weight="${weight}">Hello World</text></svg>`;

describe('PNG 변환의 글꼴', () => {
  it('맨 바깥 svg 의 font-family 앞에만 PNG 용 글꼴을 붙이고 원래 목록은 남긴다', () => {
    const out = withPngFonts('<svg width="1" font-family="system-ui, sans-serif"><g font-family="x"/></svg>');
    expect(out).toMatch(
      /^<svg width="1" font-family="'Apple SD Gothic Neo', .*, system-ui, sans-serif"><g font-family="x"\/>/,
    );
  });

  it('font-family 가 없으면 그대로 둔다', () => {
    expect(withPngFonts('<svg width="1"></svg>')).toBe('<svg width="1"></svg>');
  });

  // 굵은 꼴이 있는 글꼴이 없는 환경(글꼴 없는 CI 등)에서는 비교할 수 없어 macOS, Windows 에서만 본다
  it.runIf(process.platform === 'darwin' || process.platform === 'win32')(
    '굵은 글자는 보통 글자보다 칠해진 픽셀이 많다',
    async () => {
      expect(await toPng(svg('bold'), 1)).toBeDefined();
      const dark = async (w: string): Promise<number> => {
        const px = new Resvg(withPngFonts(svg(w)), { font: { loadSystemFonts: true } }).render().pixels;
        let n = 0;
        for (let i = 0; i < px.length; i += 4) if (px[i]! < 128) n++;
        return n;
      };
      expect(await dark('bold')).toBeGreaterThan((await dark('normal')) * 1.1);
    },
  );

  // 테스트 보완 TODO: 글자 한 덩어리에 첫 글꼴에 없는 글자가 섞이면 덩어리 전체가 굵기를 잃는다.
  // macOS 에서 'Hello é', '한글 é', '한글 😀' 의 굵은 글자/보통 글자 픽셀 비는 1.00 이다 (png.ts 의 남은 한계)
  it.todo('악센트 문자나 이모지가 섞인 덩어리의 한글도 굵게 나온다');
});
