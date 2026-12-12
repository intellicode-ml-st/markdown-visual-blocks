/**
 * SVG 를 PNG 로 바꾼다 (@resvg/resvg-js). 변환기가 없으면 undefined.
 * 엔진의 SVG 는 글꼴을 'system-ui, sans-serif' 로만 적는다. 브라우저는 이것을 시스템 글꼴로 풀지만
 * resvg 는 system-ui 를 모르고 sans-serif 는 굵은 꼴이 없는 글꼴로 풀려서 굵은 글자가 굵게 나오지 않는다.
 * 그래서 PNG 를 만들 때만 굵은 꼴이 있는 글꼴 이름을 앞에 붙인다 (없는 이름은 resvg 가 건너뛴다).
 * 엔진의 SVG 출력은 바꾸지 않는다.
 *
 * resvg 는 대체 글꼴을 `<text>` 하나 단위로 고른다. 한 줄에 첫 글꼴에 없는 글자(악센트 문자 `é`, 이모지 등)가
 * 섞이면 줄 전체가 굵은 꼴이 없는 글꼴로 넘어간다. 기본 글꼴 중 한글, 악센트 문자, 굵은 꼴을 모두 갖춘 것이 없어
 * 글꼴 순서로는 풀리지 않는다. 그래서 그런 줄은 글자 종류별 `<text>` 로 나눈다 (png-runs.ts).
 */
import { splitMixedText, type RunMeasure } from './png-runs';

export const PNG_FONTS = [
  'Apple SD Gothic Neo', // macOS
  'Malgun Gothic', // Windows
  'Noto Sans CJK KR',
  'Noto Sans KR',
  'Noto Sans',
  'DejaVu Sans',
];

/** 맨 바깥 svg 요소의 font-family 앞에 PNG 용 글꼴을 붙인다 */
export function withPngFonts(svg: string): string {
  const quoted = PNG_FONTS.map((f) => `'${f}'`).join(', ');
  return svg.replace(
    /^(<svg\b[^>]*?\bfont-family=")([^"]*)"/,
    (_m, head: string, rest: string) => `${head}${quoted}, ${rest}"`,
  );
}

type ResvgClass = typeof import('@resvg/resvg-js').Resvg;

/** 측정 그림의 확대 배율. 폭을 1/ZOOM px 단위로 잰다 */
const ZOOM = 4;

/**
 * 조각들의 폭을 resvg 로 잰다. 조각마다 `|조각|` 과 `||` 를 한 줄씩 그려 칠해진 너비의 차를 폭으로 삼는다.
 * 그러면 글자 앞뒤 여백과 조각 끝의 공백까지 들어간다. 글꼴을 읽는 데 시간이 들어 모든 줄을 한 장에 그린다.
 * 이모지 조각은 막대 없이 글자만 그린다(막대까지 대체 글꼴로 넘어가 폭이 틀어진다)
 */
export function measureRuns(Resvg: ResvgClass, rootFamily: string, runs: RunMeasure[]): number[] {
  if (runs.length === 0) return [];
  // 막대를 붙일 수 없는 조각(이모지)은 글자만 그려 칠해진 너비를 폭으로 삼고, 빼는 줄은 빈 줄로 둔다
  const rows = runs.flatMap((run) =>
    (run.bars ? [`|${run.text}|`, '||'] : [run.text, '']).map((text) => ({ ...run, text })),
  );
  const height = (run: RunMeasure): number => Math.ceil(run.fontSize * 2);
  const width = Math.ceil(Math.max(...rows.map((r) => r.text.length * r.fontSize * 2))) + 20;
  let top = 0;
  const lines = rows.map((row) => {
    const y = top + height(row) / 2;
    top += height(row);
    const family = (row.fontFamily ?? rootFamily).replace(/"/g, "'");
    const weight = row.bold ? ' font-weight="bold"' : '';
    const text = row.text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    return `<text x="10" y="${y}" dominant-baseline="central" font-family="${family}" font-size="${row.fontSize}"${weight}>${text}</text>`;
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${top}">${lines.join('')}</svg>`;
  const image = new Resvg(svg, {
    fitTo: { mode: 'zoom', value: ZOOM },
    font: { loadSystemFonts: true },
  }).render();
  const { pixels, width: w } = image;
  // 줄마다 칠해진 가장 왼쪽과 가장 오른쪽
  const extents: number[] = [];
  top = 0;
  for (const row of rows) {
    const from = Math.round(top * ZOOM);
    top += height(row);
    const to = Math.round(top * ZOOM);
    let left = Infinity;
    let right = -Infinity;
    for (let y = from; y < to; y++)
      for (let x = 0; x < w; x++)
        if (pixels[(y * w + x) * 4 + 3]! > 0) {
          left = Math.min(left, x);
          right = Math.max(right, x);
        }
    extents.push(right >= left ? right - left + 1 : 0);
  }
  return runs.map((_, i) => Math.max(0, (extents[2 * i]! - extents[2 * i + 1]!) / ZOOM));
}

/** PNG 로 그릴 SVG: PNG 용 글꼴을 붙이고, 글자 종류가 섞인 줄을 나눈다 */
export function preparePngSvg(Resvg: ResvgClass, svg: string): string {
  const fonted = withPngFonts(svg);
  const rootFamily = /^<svg\b[^>]*?\bfont-family="([^"]*)"/.exec(fonted)?.[1] ?? 'sans-serif';
  return splitMixedText(fonted, (runs) => measureRuns(Resvg, rootFamily, runs));
}

export async function toPng(svg: string, scale: number): Promise<Buffer | undefined> {
  try {
    const { Resvg } = await import('@resvg/resvg-js');
    return new Resvg(preparePngSvg(Resvg, svg), {
      fitTo: { mode: 'zoom', value: scale },
      font: { loadSystemFonts: true },
    })
      .render()
      .asPng();
  } catch {
    return undefined;
  }
}
