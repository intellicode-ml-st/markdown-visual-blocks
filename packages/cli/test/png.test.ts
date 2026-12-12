import { Resvg } from '@resvg/resvg-js';
import { describe, expect, it } from 'vitest';
import { measureRuns, preparePngSvg, toPng, withPngFonts } from '../src/png';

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

  // 글자 종류가 섞인 줄. 나누기 전에는 굵은 글자/보통 글자 픽셀 비가 1.00 이었다 (#23)
  it
    .runIf(process.platform === 'darwin' || process.platform === 'win32')
    .each(['한글 é 굵게', '한글 😀 굵게', 'Hello é'])(
    '글자 종류가 섞인 줄 "%s" 도 굵게 나온다',
    async (text) => {
      const mixed = (weight: string): string =>
        `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="60" viewBox="0 0 400 60" font-family="system-ui, sans-serif" font-size="28"><rect width="400" height="60" fill="white"/><text x="200" y="30" text-anchor="middle" dominant-baseline="central" font-weight="${weight}">${text}</text></svg>`;
      const dark = (w: string): number => {
        const px = new Resvg(preparePngSvg(Resvg, mixed(w)), { font: { loadSystemFonts: true } }).render()
          .pixels;
        let n = 0;
        for (let i = 0; i < px.length; i += 4) if (px[i]! < 128) n++;
        return n;
      };
      expect(dark('bold')).toBeGreaterThan(dark('normal') * 1.1);
    },
    30000,
  );

  it.runIf(process.platform === 'darwin' || process.platform === 'win32')(
    '조각의 폭은 끝의 공백까지 잰다',
    () => {
      const run = { fontSize: 20, bold: false, bars: true };
      const [plain, spaced] = measureRuns(Resvg, 'sans-serif', [
        { ...run, text: '가나' },
        { ...run, text: '가나 ' },
      ]);
      expect(plain!).toBeGreaterThan(20);
      expect(spaced!).toBeGreaterThan(plain! + 2);
    },
    30000,
  );
});
