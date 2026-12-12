/**
 * SVG 를 PNG 로 바꾼다 (@resvg/resvg-js). 만들지 못하면 까닭을 돌려준다.
 * 엔진의 SVG 는 글꼴을 'system-ui, sans-serif' 로만 적는다. 브라우저는 이것을 시스템 글꼴로 풀지만
 * resvg 는 system-ui 를 모르고 sans-serif 는 굵은 꼴이 없는 글꼴로 풀려서 굵은 글자가 굵게 나오지 않는다.
 * 그래서 PNG 를 만들 때만 굵은 꼴이 있는 글꼴 이름을 앞에 붙인다 (없는 이름은 resvg 가 건너뛴다).
 * 엔진의 SVG 출력은 바꾸지 않는다.
 *
 * resvg 는 대체 글꼴을 `<text>` 하나 단위로 고른다. 한 줄에 첫 글꼴에 없는 글자(악센트 문자 `é`, 이모지 등)가
 * 섞이면 줄 전체가 굵은 꼴이 없는 글꼴로 넘어간다. 기본 글꼴 중 한글, 악센트 문자, 굵은 꼴을 모두 갖춘 것이 없어
 * 글꼴 순서로는 풀리지 않는다. 그래서 그런 줄은 글자 종류별 `<text>` 로 나눈다 (png-runs.ts).
 */
import { escapeText, splitMixedText, type RunMeasure } from './png-runs';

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
const ZOOM = 2;
/** 측정 그림 한 장의 픽셀 수 상한(배율을 곱한 뒤). 넘으면 여러 장으로 나눠 그린다. 4백만 픽셀 = 16MB */
export const MAX_SHEET_PIXELS = 4_000_000;

/** 측정 그림의 한 줄: 그릴 글자와 글꼴. 같은 줄은 한 번만 그린다 */
export interface MeasureRow {
  text: string;
  family: string;
  fontSize: number;
  bold: boolean;
}

const rowKey = (row: MeasureRow): string => JSON.stringify([row.text, row.family, row.fontSize, row.bold]);
const rowHeight = (row: MeasureRow): number => Math.ceil(row.fontSize * 1.5);
/** 줄의 넉넉한 폭. 글자 하나(UTF-16 단위 하나)를 1em 으로 잡는다. 이모지는 2단위라 2em 이 된다 */
const rowWidth = (row: MeasureRow): number =>
  Math.ceil(row.text.length * row.fontSize + row.fontSize * 2 + 20);

/**
 * 줄들을 측정 그림 여러 장으로 나눈다. 한 장의 픽셀 수(배율을 곱한 뒤)가 maxPixels 를 넘지 않게 채운다.
 * 한 줄만으로 넘으면(아주 큰 글자 등) 그리기 전에, 곧 메모리를 잡기 전에 예외를 던진다.
 * 부르는 쪽(toPng)은 그때 나누지 않은 그림으로 PNG 를 만든다
 */
export function planSheets(rows: MeasureRow[], maxPixels = MAX_SHEET_PIXELS): MeasureRow[][] {
  const sheets: MeasureRow[][] = [];
  let sheet: MeasureRow[] = [];
  let width = 0;
  let height = 0;
  for (const row of rows) {
    const alone = rowWidth(row) * ZOOM * rowHeight(row) * ZOOM;
    if (alone > maxPixels)
      throw new Error(`측정 줄이 너무 큼 (글자 크기 ${row.fontSize}, ${alone} 픽셀, 상한 ${maxPixels})`);
    const w = Math.max(width, rowWidth(row));
    const h = height + rowHeight(row);
    if (sheet.length > 0 && w * ZOOM * h * ZOOM > maxPixels) {
      sheets.push(sheet);
      sheet = [];
      width = 0;
      height = 0;
    }
    sheet.push(row);
    width = Math.max(width, rowWidth(row));
    height += rowHeight(row);
  }
  if (sheet.length > 0) sheets.push(sheet);
  return sheets;
}

/** 측정 그림 한 장을 그려 줄마다 칠해진 너비(px)를 돌려준다 */
function inkWidths(Resvg: ResvgClass, rows: MeasureRow[]): number[] {
  const width = Math.max(...rows.map(rowWidth));
  let top = 0;
  const lines = rows.map((row) => {
    const y = top + rowHeight(row) / 2;
    top += rowHeight(row);
    const weight = row.bold ? ' font-weight="bold"' : '';
    // 측정 줄도 공백을 지킨다. 나눈 조각과 같은 글자를 그린다
    return `<text x="10" y="${y}" xml:space="preserve" dominant-baseline="central" font-family="${row.family}" font-size="${row.fontSize}"${weight}>${escapeText(row.text)}</text>`;
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${top}">${lines.join('')}</svg>`;
  const { pixels, width: w } = new Resvg(svg, {
    fitTo: { mode: 'zoom', value: ZOOM },
    font: { loadSystemFonts: true },
  }).render();
  const out: number[] = [];
  top = 0;
  for (const row of rows) {
    const from = Math.round(top * ZOOM);
    top += rowHeight(row);
    const to = Math.round(top * ZOOM);
    const span = Math.min(w, Math.ceil(rowWidth(row) * ZOOM));
    let left = Infinity;
    let right = -Infinity;
    for (let y = from; y < to; y++)
      for (let x = 0; x < span; x++)
        if (pixels[(y * w + x) * 4 + 3]! > 0) {
          if (x < left) left = x;
          if (x > right) right = x;
        }
    out.push(right >= left ? (right - left + 1) / ZOOM : 0);
  }
  return out;
}

/**
 * 조각들의 폭(진행 폭)을 resvg 로 잰다. 글자 앞뒤 여백과 조각 끝의 공백까지 들어간다.
 * - 보통 조각: `|조각|` 의 칠해진 너비에서 같은 글꼴의 `||` 를 뺀다. `||` 는 글꼴 조합마다 한 번만 그린다
 * - 이모지 조각: `|RR|` 에서 `|R|` 을 뺀다. 이모지는 줄 전체를 대체 글꼴로 넘기므로 막대도 그 글꼴로 그려진다.
 *   두 줄 모두 이모지가 들어 같은 글꼴로 그려지므로 차가 곧 진행 폭이다
 * 같은 줄은 한 번만 그리고, 모든 줄을 픽셀 수 상한 안의 몇 장에 모아 그린다(글꼴을 읽는 데 시간이 든다)
 */
export function measureRuns(Resvg: ResvgClass, rootFamily: string, runs: RunMeasure[]): number[] {
  if (runs.length === 0) return [];
  const rows = new Map<string, MeasureRow>();
  const add = (row: MeasureRow): string => {
    const key = rowKey(row);
    if (!rows.has(key)) rows.set(key, row);
    return key;
  };
  const pairs = runs.map((run) => {
    const base = { family: run.fontFamily ?? rootFamily, fontSize: run.fontSize, bold: run.bold };
    return run.emoji
      ? {
          plus: add({ ...base, text: `|${run.text}${run.text}|` }),
          minus: add({ ...base, text: `|${run.text}|` }),
        }
      : { plus: add({ ...base, text: `|${run.text}|` }), minus: add({ ...base, text: '||' }) };
  });
  const all = [...rows.values()];
  const ink = new Map<string, number>();
  for (const sheet of planSheets(all)) {
    const widths = inkWidths(Resvg, sheet);
    sheet.forEach((row, i) => ink.set(rowKey(row), widths[i]!));
  }
  return pairs.map(({ plus, minus }) => Math.max(0, ink.get(plus)! - ink.get(minus)!));
}

/** PNG 로 그릴 SVG: PNG 용 글꼴을 붙이고, 한글 글꼴에 없는 글자가 섞인 줄을 나눈다 */
export function preparePngSvg(Resvg: ResvgClass, svg: string): string {
  const fonted = withPngFonts(svg);
  const rootFamily = /^<svg\b[^>]*?\bfont-family="([^"]*)"/.exec(fonted)?.[1] ?? 'sans-serif';
  return splitMixedText(fonted, (runs) => measureRuns(Resvg, rootFamily, runs));
}

/**
 * PNG 변환의 결과.
 * - png: 만든 PNG. note 가 있으면 줄 나누기에 실패해 나누지 않고 그렸다는 뜻이다(나누기 전과 같은 그림)
 * - reason: PNG 를 만들지 못한 까닭. missing 이면 변환기(@resvg/resvg-js)를 불러오지 못했다
 */
export type PngResult =
  { png: Buffer; note?: string } | { png?: undefined; reason: string; missing: boolean };

const message = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export async function toPng(svg: string, scale: number): Promise<PngResult> {
  let Resvg: ResvgClass;
  try {
    ({ Resvg } = await import('@resvg/resvg-js'));
  } catch {
    return { reason: 'PNG 변환기가 없어 SVG 만 저장', missing: true };
  }
  const render = (source: string): Buffer =>
    new Resvg(source, { fitTo: { mode: 'zoom', value: scale }, font: { loadSystemFonts: true } })
      .render()
      .asPng();
  let prepared: string;
  let note: string | undefined;
  try {
    prepared = preparePngSvg(Resvg, svg);
  } catch (error) {
    // 나누기에 실패해도 PNG 는 만든다. 나누기 전과 같은 그림이다
    prepared = withPngFonts(svg);
    note = `글자 나누기에 실패해 나누지 않고 그림: ${message(error)}`;
  }
  try {
    return note ? { png: render(prepared), note } : { png: render(prepared) };
  } catch (error) {
    return { reason: `PNG 생성 실패, SVG 만 저장: ${message(error)}`, missing: false };
  }
}
