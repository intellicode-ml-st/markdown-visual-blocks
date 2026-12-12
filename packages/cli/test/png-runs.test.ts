import { describe, expect, it } from 'vitest';
import { splitMixedText, splitRuns, type RunMeasure } from '../src/png-runs';

const svg = (inner: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" font-family="'A', sans-serif" font-size="10">${inner}</svg>`;
/** 글자 하나를 10px 로 재는 측정 함수. 받은 조각을 모아 둔다 */
function fakeMeasure() {
  const seen: RunMeasure[] = [];
  const measure = (runs: RunMeasure[]): number[] => {
    seen.push(...runs);
    return runs.map((r) => [...r.text].length * 10);
  };
  return { seen, measure };
}

describe('글자 종류별 조각', () => {
  it('ASCII 는 앞 조각에 붙고, 맨 앞의 ASCII 는 뒤 조각에 붙는다', () => {
    expect(splitRuns('한글 é 굵게')).toEqual([
      { text: '한글 ', group: 'hangul' },
      { text: 'é ', group: 'latin' },
      { text: '굵게', group: 'hangul' },
    ]);
    expect(splitRuns('(é) 한')).toEqual([
      { text: '(é) ', group: 'latin' },
      { text: '한', group: 'hangul' },
    ]);
  });

  it('종류가 하나뿐이면 조각도 하나다', () => {
    expect(splitRuns('Hello 한글 1,000원')).toEqual([{ text: 'Hello 한글 1,000원', group: 'hangul' }]);
    expect(splitRuns('Café')).toEqual([{ text: 'Café', group: 'latin' }]);
  });

  it('이모지 조각에는 이모지와 이음 글자만 둔다. 앞뒤의 ASCII 는 따로 조각이 된다', () => {
    expect(splitRuns('한 😀 끝')).toEqual([
      { text: '한 ', group: 'hangul' },
      { text: '😀', group: 'emoji' },
      { text: ' 끝', group: 'hangul' },
    ]);
    expect(splitRuns('👍🏻 OK')).toEqual([
      { text: '👍🏻', group: 'emoji' },
      { text: ' OK', group: 'hangul' },
    ]);
    // 이음(ZWJ)으로 이은 이모지는 한 조각이다
    const family = '\u{1f468}\u200d\u{1f469}\u200d\u{1f467}';
    expect(splitRuns(family)).toEqual([{ text: family, group: 'emoji' }]);
  });

  it('결합 문자는 앞 글자에 붙는다', () => {
    expect(splitRuns('한e\u0301')).toEqual([{ text: '한e\u0301', group: 'hangul' }]);
  });
});

describe('섞인 줄 나누기', () => {
  it('한글과 ASCII 만 있는 줄은 건드리지 않고, 재지도 않는다', () => {
    const { seen, measure } = fakeMeasure();
    const input = svg('<text x="5" y="5">Hello 한글</text>');
    expect(splitMixedText(input, measure)).toBe(input);
    expect(seen).toEqual([]);
  });

  it('한글 글꼴에 없는 글자만 있는 줄은 나누지 않고 라틴 글꼴을 준다', () => {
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
    // 라틴 조각만 라틴 글꼴, 굵기와 크기는 줄의 것을 잰다
    expect(seen.map((r) => [r.text, !!r.fontFamily, r.fontSize, r.bold, r.bars])).toEqual([
      ['한글 ', false, 10, true, true],
      ['é ', true, 10, true, true],
      ['굵게', false, 10, true, true],
    ]);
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

  it('이모지는 떼어 놓고 막대 없이 잰다. 글꼴은 svg 의 것을 따른다', () => {
    const { seen, measure } = fakeMeasure();
    const out = splitMixedText(svg('<text x="0" y="0" font-size="20">한 😀</text>'), measure);
    expect(seen.map((r) => [r.text, r.fontSize, r.bars])).toEqual([
      ['한 ', 20, true],
      ['😀', 20, false],
    ]);
    expect(out).toContain('>😀</text>');
  });

  it('특수 문자는 다시 이스케이프하고, $ 는 바꿔 넣기 규칙으로 읽지 않는다', () => {
    const out = splitMixedText(
      svg('<text x="0" y="0">가 &lt;é&gt; &amp; $&amp; $1</text>'),
      fakeMeasure().measure,
    );
    // < 는 ASCII 라 앞 조각에 붙는다
    expect(out).toContain('>가 &lt;</text>');
    expect(out).toContain('>é&gt; &amp; $&amp; $1</text>');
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
