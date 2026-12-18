import { render } from '@mdv/engine';
import { Resvg } from '@resvg/resvg-js';
import { describe, expect, it } from 'vitest';
import {
  MAX_SHEET_PIXELS,
  measureRuns,
  planSheets,
  pngFontOptions,
  preparePngSvg,
  toPng,
  withPngFonts,
} from '../src/png';

const DESKTOP = process.platform === 'darwin' || process.platform === 'win32';
/** PNG 용 글꼴을 붙인 뒤의 글꼴 목록 */
const PNG_FAMILY = /font-family="([^"]*)"/.exec(
  withPngFonts('<svg font-family="system-ui, sans-serif">'),
)![1]!;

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

  // 굵은 꼴이 있는 글꼴이 없는 환경(글꼴 없는 CI 등)에서는 비교할 수 없어 macOS, Windows 에서만 본다.
  // 시스템 글꼴을 모두 읽어 세 번 그린다. GitHub 의 macOS 러너에서 4~6초 걸려 기본 제한(5초)을 넘을 수 있다
  it.runIf(process.platform === 'darwin' || process.platform === 'win32')(
    '굵은 글자는 보통 글자보다 칠해진 픽셀이 많다',
    async () => {
      expect((await toPng(svg('bold'), 1)).png).toBeDefined();
      const dark = async (w: string): Promise<number> => {
        const px = new Resvg(withPngFonts(svg(w)), { font: { loadSystemFonts: true } }).render().pixels;
        let n = 0;
        for (let i = 0; i < px.length; i += 4) if (px[i]! < 128) n++;
        return n;
      };
      expect(await dark('bold')).toBeGreaterThan((await dark('normal')) * 1.1);
    },
    30000,
  );

  // 글자 종류가 섞인 줄. 나누기 전에는 굵은 글자/보통 글자 픽셀 비가 1.00 이었다 (#23).
  // 가나와 한자는 나누지 않아야 굵기를 지킨다(라틴 글꼴로 보내면 굵기를 잃는다)
  it
    .runIf(DESKTOP)
    // 이모지 자리는 굵기와 상관없이 같은 상자로 그려져 비가 묽어진다. 그래서 이모지가 든 줄은 기준을 낮춘다
    .each([
      ['한글 é 굵게', 1.25],
      ['Hello é', 1.25],
      ['한글 Cafe\u0301 굵게', 1.25],
      ['한글 カタカナ', 1.25],
      ['東京 굵게', 1.25],
      ['한글 😀 굵게', 1.1],
      ['한글 1\ufe0f\u20e3 굵게', 1.1],
    ] as const)(
    '글자 종류가 섞인 줄 "%s" 도 굵게 나온다',
    (text, least) => {
      const mixed = (weight: string): string =>
        `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="60" viewBox="0 0 400 60" font-family="system-ui, sans-serif" font-size="28"><rect width="400" height="60" fill="white"/><text x="200" y="30" text-anchor="middle" dominant-baseline="central" font-weight="${weight}">${text}</text></svg>`;
      const dark = (w: string): number => {
        const px = new Resvg(preparePngSvg(Resvg, mixed(w)), { font: { loadSystemFonts: true } }).render()
          .pixels;
        let n = 0;
        for (let i = 0; i < px.length; i += 4) if (px[i]! < 128) n++;
        return n;
      };
      expect(dark('bold')).toBeGreaterThan(dark('normal') * least);
    },
    30000,
  );

  it.runIf(DESKTOP)(
    '조각의 폭은 끝의 공백까지 재고, 이모지는 진행 폭으로 잰다',
    () => {
      const run = { fontSize: 20, bold: false, emoji: false };
      const [plain, spaced, one, two] = measureRuns(Resvg, PNG_FAMILY, [
        { ...run, text: '가나' },
        { ...run, text: '가나 ' },
        { ...run, text: '😀', emoji: true },
        { ...run, text: '😀😀', emoji: true },
      ]);
      expect(plain!).toBeGreaterThan(20);
      expect(spaced!).toBeGreaterThan(plain! + 2);
      // 진행 폭은 이어 놓으면 그대로 더해진다 (칠해진 너비로 재면 둘째부터 여백만큼 어긋난다)
      expect(Math.abs(two! - 2 * one!)).toBeLessThanOrEqual(1);
    },
    30000,
  );

  // 키캡과 이어 붙인 이모지는 표지 글자까지 상자로 그려져 잉크가 진행 폭보다 넓다. 잉크 끝까지 폭으로 잡아야 다음 글자와 겹치지 않는다
  it.runIf(process.platform === 'darwin')(
    '이모지 조각의 폭은 그려지는 상자 끝까지 잡는다',
    () => {
      const run = { fontSize: 28, bold: false, emoji: true, fontFamily: `'.LastResort', ${PNG_FAMILY}` };
      const [face, keycap, family] = measureRuns(Resvg, PNG_FAMILY, [
        { ...run, text: '😀' },
        { ...run, text: '1\ufe0f\u20e3' },
        { ...run, text: '\u{1f468}\u200d\u{1f469}\u200d\u{1f467}' },
      ]);
      expect(keycap!).toBeGreaterThan(face! * 1.5);
      expect(family!).toBeGreaterThan(face! * 2.5);
    },
    30000,
  );

  // ✔️ ❤️ ©️ 는 FE0F 가 붙어도 기호 자체는 보통 글꼴에 있다. ⌚ ⚡ ☕ 는 그림 모양이 기본이지만 기호 글꼴에 있다.
  // 상자(.LastResort)로 그리면 안 된다. 고르기 문자(FE0E, FE0F)가 붙어도 없는 것과 같게 그린다
  it.runIf(process.platform === 'darwin').each(['\u2714', '\u2764', '\u00a9', '\u231a', '\u26a1', '\u2615'])(
    '기호 %s 는 실제 기호로 그리고, 고르기 문자가 붙어도 같게 그린다',
    (symbol) => {
      const dark = (text: string, family = 'system-ui, sans-serif', prepare = true): number => {
        const one = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60" font-family="${family}" font-size="28"><rect width="120" height="60" fill="white"/><text x="10" y="40">${text}</text></svg>`;
        const source = prepare ? preparePngSvg(Resvg, one) : one;
        const px = new Resvg(source, { font: pngFontOptions() }).render().pixels;
        let n = 0;
        for (let i = 0; i < px.length; i += 4) if (px[i]! < 128) n++;
        return n;
      };
      const plain = dark(symbol);
      expect(plain).not.toBe(dark(symbol, "'.LastResort'", false));
      expect(dark(`${symbol}\ufe0f`)).toBe(plain);
      expect(dark(`${symbol}\ufe0e`)).toBe(plain);
    },
    30000,
  );

  // 섞인 줄 40개. 글꼴 모음에서 떼어 둔 글꼴과 이모지 글꼴 지정 전에는 14초 남짓 걸렸다 (#27).
  // 지금은 0.6초 안팎이다. 기계 부하로 흔들리지 않게 여유를 두되, 되돌아가면(7초 이상) 걸리게 5초로 둔다
  it.runIf(process.platform === 'darwin')(
    '섞인 줄이 많아도 PNG 를 빨리 만든다',
    async () => {
      await toPng(svg('bold'), 1);
      const rows = Array.from(
        { length: 40 },
        (_, i) =>
          `<text x="400" y="${20 + i * 20}" text-anchor="middle" font-weight="bold">항목 ${i} Café é 메뉴 😀 설명 ${i}</text>`,
      ).join('');
      const many = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="840" font-family="system-ui, sans-serif" font-size="14"><rect width="800" height="840" fill="white"/>${rows}</svg>`;
      const started = performance.now();
      const result = await toPng(many, 2);
      expect(result.png).toBeDefined();
      expect(performance.now() - started).toBeLessThan(5000);
    },
    30000,
  );

  it('글자에 ]]> 가 있어도 PNG 를 만든다', async () => {
    const text = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="40" font-family="system-ui, sans-serif" font-size="14"><text x="5" y="20">한글 é ]]&gt; 끝</text></svg>`;
    const result = await toPng(text, 1);
    expect(result.png).toBeDefined();
    expect(result.png ? result.note : result.reason).toBeUndefined();
  });
});

/** 측정 그림을 그리지 않고 크기와 줄 수만 적어 두는 가짜 Resvg */
function fakeResvg() {
  const sheets: { pixels: number; rows: number }[] = [];
  class Fake {
    private readonly w: number;
    private readonly h: number;
    constructor(svg: string, options: { fitTo?: { value: number } }) {
      const zoom = options.fitTo?.value ?? 1;
      this.w = Math.round(Number(/width="([^"]+)"/.exec(svg)![1]) * zoom);
      this.h = Math.round(Number(/height="([^"]+)"/.exec(svg)![1]) * zoom);
      sheets.push({ pixels: this.w * this.h, rows: svg.match(/<text/g)?.length ?? 0 });
    }
    render() {
      return { pixels: new Uint8Array(this.w * this.h * 4), width: this.w };
    }
  }
  return { Resvg: Fake as unknown as typeof Resvg, sheets };
}

describe('측정 그림의 크기', () => {
  const run = { fontSize: 14, bold: false, emoji: false };

  it('같은 조각과 같은 글꼴의 막대 줄은 한 번만 그린다', () => {
    const { Resvg: Fake, sheets } = fakeResvg();
    measureRuns(
      Fake,
      PNG_FAMILY,
      Array.from({ length: 40 }, () => ({ ...run, text: '한글 ' })),
    );
    // '|한글 |' 와 '||' 두 줄
    expect(sheets).toEqual([{ pixels: expect.any(Number), rows: 2 }]);
  });

  it('줄이 많으면 픽셀 수 상한 안의 여러 장으로 나눈다', () => {
    const { Resvg: Fake, sheets } = fakeResvg();
    const runs = Array.from({ length: 400 }, (_, i) => ({ ...run, text: `조각 ${i} 의 글자가 조금 길다 ` }));
    measureRuns(Fake, PNG_FAMILY, runs);
    expect(sheets.length).toBeGreaterThan(1);
    for (const sheet of sheets) expect(sheet.pixels).toBeLessThanOrEqual(MAX_SHEET_PIXELS);
    expect(sheets.reduce((n, s) => n + s.rows, 0)).toBe(401);
  });

  it('상한에 맞춰 줄을 장으로 나눈다', () => {
    const row = { text: 'x', family: 'a', fontSize: 10, bold: false };
    // 한 줄: 폭 50 × 높이 15, 배율 2 → 3000 픽셀. 두 줄이면 6000
    expect(planSheets([row, row, row], 6000)).toEqual([[row, row], [row]]);
  });

  it('한 줄만으로 상한을 넘으면 그리기 전에 예외를 던진다', () => {
    const { Resvg: Fake, sheets } = fakeResvg();
    const big = { text: '😀😀😀', fontSize: 500, bold: false, emoji: true };
    expect(() => measureRuns(Fake, PNG_FAMILY, [big])).toThrow(/측정 줄이 너무 큼/);
    expect(sheets).toEqual([]);
  });

  it('아주 큰 글자의 섞인 줄은 나누지 않은 그림으로 PNG 를 만든다', async () => {
    const text = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200" font-family="system-ui, sans-serif"><text x="5" y="150" font-size="500">한 😀😀😀</text></svg>`;
    const result = await toPng(text, 1);
    expect(result.png).toBeDefined();
    expect(result.png && result.note).toMatch(/^글자 나누기에 실패해 나누지 않고 그림: 측정 줄이 너무 큼/);
  });
});

it.runIf(DESKTOP)(
  '단독 Markdown은 PNG 글꼴이 예상보다 넓어도 양옆 칸을 덮지 않는다',
  () => {
    const source = `cols {gap: 0}
  box 첫째 @550
  md ${'j'.repeat(60)} {color: #ff0000}
  text 끝 @50`;
    const { svg } = render({ mode: 'standalone', blocks: [{ id: 'b', startLine: 1, source }] }).blocks[0]!;
    const { pixels, width } = new Resvg(preparePngSvg(Resvg, svg!), {
      font: pngFontOptions(),
      fitTo: { mode: 'zoom', value: 2 },
    }).render();
    let left = Infinity,
      right = -Infinity;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i]! <= pixels[i + 1]! + 20) continue;
      const x = (i / 4) % width;
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
    expect(left).toBeLessThanOrEqual(right);
    expect(right).toBeLessThan(734 * 2);
    expect(left).toBeGreaterThanOrEqual(566 * 2);
  },
  30000,
);
