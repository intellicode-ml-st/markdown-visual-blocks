import { describe, expect, it } from 'vitest';
import { collapseSpaces, splitMixedText, splitRuns, type RunMeasure } from '../src/png-runs';

const svg = (inner: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" font-family="'A', sans-serif" font-size="10">${inner}</svg>`;
/** 글자 묶음 하나를 10px 로 재는 측정 함수. 받은 조각을 모아 둔다 */
function fakeMeasure() {
  const seen: RunMeasure[] = [];
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  const measure = (runs: RunMeasure[]): number[] => {
    seen.push(...runs);
    return runs.map((r) => [...segmenter.segment(r.text)].length * 10);
  };
  return { seen, measure };
}
const groups = (text: string): [string, string][] => splitRuns(text).map((r) => [r.text, r.group]);

describe('글자 종류별 조각', () => {
  it('ASCII 는 앞 조각에 붙고, 맨 앞의 ASCII 는 뒤 조각에 붙는다', () => {
    expect(groups('한글 é 굵게')).toEqual([
      ['한글 ', 'base'],
      ['é ', 'latin'],
      ['굵게', 'base'],
    ]);
    expect(groups('(é) 한')).toEqual([
      ['(é) ', 'latin'],
      ['한', 'base'],
    ]);
  });

  it('한글 글꼴에 있는 글자(가나, 한자, 문장부호, 글자 모양 기호)는 나누지 않는다', () => {
    for (const text of [
      '한글 カタカナ',
      '東京 굵게',
      '한글 … 끝',
      '한글 → 다음 · 끝',
      'Brand™ 한글 ©',
      'Привет 한글',
    ])
      expect(groups(text)).toEqual([[text, 'base']]);
  });

  it('라틴 문자만 있으면 조각 하나다', () => {
    expect(groups('Café')).toEqual([['Café', 'latin']]);
  });

  it('분해형 악센트(e + 결합 문자)도 라틴이다', () => {
    expect(groups('한글 Café 굵게')).toEqual([
      ['한글 Caf', 'base'],
      ['é ', 'latin'],
      ['굵게', 'base'],
    ]);
  });

  it('이모지 조각에는 이모지만 둔다. 키캡, 피부색, 이음(ZWJ) 이모지는 쪼개지 않는다', () => {
    expect(groups('한 😀 끝')).toEqual([
      ['한 ', 'base'],
      ['😀', 'emoji'],
      [' 끝', 'base'],
    ]);
    expect(groups('한글 1️⃣ 굵게')).toEqual([
      ['한글 ', 'base'],
      ['1️⃣', 'emoji'],
      [' 굵게', 'base'],
    ]);
    expect(groups('\u{1f44d}\u{1f3fb} OK')).toEqual([
      ['\u{1f44d}\u{1f3fb}', 'emoji'],
      [' OK', 'base'],
    ]);
    const family = '\u{1f468}‍\u{1f469}‍\u{1f467}';
    expect(groups(family)).toEqual([[family, 'emoji']]);
  });

  it('글자 모양 기호에 그림 모양 고르기(FE0F)가 붙은 것은 기호 조각이다. 그림 모양이 기본인 글자가 섞이면 이모지다', () => {
    expect(groups('확인 \u2714\ufe0f\u2764\ufe0f 끝')).toEqual([
      ['확인 ', 'base'],
      ['\u2714\ufe0f\u2764\ufe0f', 'symbol'],
      [' 끝', 'base'],
    ]);
    // 기호와 이모지가 붙어 있으면 다른 조각이다
    expect(groups('\u00a9\ufe0f\u{1f600}')).toEqual([
      ['\u00a9\ufe0f', 'symbol'],
      ['\u{1f600}', 'emoji'],
    ]);
    // BMP 안의 그림 모양 글자는 기호 글꼴에 있는 것이 섞여 있어 기호 조각이다. 글자 모양 고르기(FE0E)도 같다
    expect(groups('\u231a\u26a1\u2615 \u26a1\ufe0e')).toEqual([
      ['\u231a\u26a1\u2615', 'symbol'],
      [' ', 'base'],
      ['\u26a1\ufe0e', 'symbol'],
    ]);
    // 글자 모양이 기본인 기호에 FE0E 가 붙어도 기호 조각이다
    expect(groups('\ud55c \u2714\ufe0e')).toEqual([
      ['\ud55c ', 'base'],
      ['\u2714\ufe0e', 'symbol'],
    ]);
    // 이음(ZWJ) 묶음에 BMP 밖의 그림 모양 글자(🔥)가 있으면 이모지다
    expect(groups('\u2764\ufe0f\u200d\u{1f525}')).toEqual([['\u2764\ufe0f\u200d\u{1f525}', 'emoji']]);
  });
});

describe('공백 접기', () => {
  it('SVG 기본 규칙처럼 줄바꿈은 지우고, 탭은 공백으로, 이어진 공백은 하나로, 앞뒤는 지운다', () => {
    expect(collapseSpaces('  한글    é\t\t굵게\n ')).toBe('한글 é 굵게');
  });
});

describe('섞인 줄 나누기', () => {
  it('한글 글꼴로 그릴 글자만 있는 줄은 건드리지 않고, 재지도 않는다', () => {
    const { seen, measure } = fakeMeasure();
    const input = svg('<text x="5" y="5">Hello 한글 東京 … ™</text>');
    expect(splitMixedText(input, measure)).toBe(input);
    expect(seen).toEqual([]);
  });

  it('라틴 문자만 있는 줄은 나누지 않고 라틴 글꼴을 준다', () => {
    const out = splitMixedText(svg('<text x="5" y="5">Café</text>'), fakeMeasure().measure);
    expect(out).toContain(
      `<text x="5" y="5" font-family="'Helvetica Neue', 'Arial', 'Segoe UI', 'Noto Sans', 'DejaVu Sans', 'A', sans-serif">Café</text>`,
    );
  });

  it('섞인 줄은 조각마다 text 를 두고, 잰 폭만큼 이어 놓는다. 다른 속성은 그대로 따른다', () => {
    const { seen, measure } = fakeMeasure();
    const out = splitMixedText(
      svg('<text x="100" y="7" text-anchor="start" font-weight="bold" fill="#222">한글 é 굵게</text>'),
      measure,
    );
    expect(out).toContain('<g data-mdv-runs="3">');
    const xs = [...out.matchAll(/<text x="([^"]+)"/g)].map((m) => Number(m[1]));
    expect(xs).toEqual([100, 130, 150]);
    expect(out).not.toContain('text-anchor');
    expect(out.match(/font-weight="bold"/g)).toHaveLength(3);
    expect(out.match(/xml:space="preserve"/g)).toHaveLength(3);
    expect(seen.map((r) => [r.text, !!r.fontFamily, r.fontSize, r.bold, r.emoji])).toEqual([
      ['한글 ', false, 10, true, false],
      ['é ', true, 10, true, false],
      ['굵게', false, 10, true, false],
    ]);
  });

  it('나누기 전에 공백을 접는다. 연속 공백 뒤 조각이 공백 폭만큼 어긋나지 않는다', () => {
    const { seen, measure } = fakeMeasure();
    splitMixedText(svg('<text x="0" y="0">  한글    é  </text>'), measure);
    expect(seen.map((r) => r.text)).toEqual(['한글 ', 'é']);
  });

  it('가운데와 끝 맞춤은 전체 폭으로 시작 자리를 정한다', () => {
    const at = (anchor: string): number => {
      const out = splitMixedText(
        svg(`<text x="100" y="0" text-anchor="${anchor}">가é</text>`),
        fakeMeasure().measure,
      );
      return Number(/<text x="([^"]+)"/.exec(out)![1]);
    };
    expect(at('middle')).toBe(90);
    expect(at('end')).toBe(80);
  });

  it('이모지 조각에는 이모지 글꼴(.LastResort)을 앞에 붙여 주고, 이모지로 재게 표시한다', () => {
    const { seen, measure } = fakeMeasure();
    const out = splitMixedText(svg('<text x="0" y="0" font-size="20">한 😀</text>'), measure);
    expect(seen.map((r) => [r.text, r.fontSize, r.fontFamily, r.emoji])).toEqual([
      ['한 ', 20, undefined, false],
      ['😀', 20, "'.LastResort', 'A', sans-serif", true],
    ]);
    expect(out).toContain(`font-family="'.LastResort', 'A', sans-serif">😀</text>`);
  });

  it('기호 조각에는 이모지 글꼴을 주지 않고 svg 의 글꼴을 따르게 한다. 재는 방법은 이모지와 같다', () => {
    const { seen, measure } = fakeMeasure();
    const out = splitMixedText(svg('<text x="0" y="0" font-size="20">한 \u2714\ufe0f</text>'), measure);
    expect(seen.map((r) => [r.text, r.fontFamily, r.emoji])).toEqual([
      ['한 ', undefined, false],
      ['\u2714\ufe0f', undefined, true],
    ]);
    expect(out).not.toContain('LastResort');
  });

  it('특수 문자는 > 까지 다시 이스케이프하고, $ 는 바꿔 넣기 규칙으로 읽지 않는다', () => {
    const out = splitMixedText(
      svg('<text x="0" y="0">가 é ]]&gt; &amp; $&amp; $1 &lt;</text>'),
      fakeMeasure().measure,
    );
    expect(out).toContain('>é ]]&gt; &amp; $&amp; $1 &lt;</text>');
    expect(out).not.toContain(']]>');
  });

  it('여러 줄을 한 번에 잰다', () => {
    let calls = 0;
    const measure = (runs: RunMeasure[]): number[] => {
      calls++;
      return runs.map(() => 10);
    };
    const out = splitMixedText(svg('<text x="0" y="0">가é</text><text x="0" y="20">나é</text>'), measure);
    expect(calls).toBe(1);
    expect(out.match(/data-mdv-runs/g)).toHaveLength(2);
  });

  it('안에 다른 요소가 든 text 는 건드리지 않는다', () => {
    const input = svg('<text x="0" y="0"><tspan>가é</tspan></text>');
    expect(splitMixedText(input, fakeMeasure().measure)).toBe(input);
  });
});
