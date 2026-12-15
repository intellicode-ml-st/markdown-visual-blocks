/**
 * PNG 용 글자 나누기. resvg 는 대체 글꼴을 `<text>` 하나 단위로 고른다. 한 `<text>` 안에 첫 글꼴에 없는 글자
 * (macOS 의 한글 글꼴에 없는 악센트 문자 `é`, 이모지 등)가 하나라도 있으면, 모든 글자를 담은 다른 글꼴로
 * 통째로 넘어가 같은 줄의 한글도 굵기를 잃는다. tspan 으로 나눠도 같다.
 * 그래서 그런 글자가 섞인 `<text>` 를 종류별 `<text>` 여럿으로 나누고, 조각마다 맞는 글꼴과 자리(x)를 준다.
 * 자리는 조각의 폭으로 정한다. 폭은 부르는 쪽이 준 측정 함수로 잰다(실제로는 resvg 로 그려 잰다).
 * 엔진의 SVG 출력은 바꾸지 않는다. PNG 를 만들 때만 쓴다.
 */

/** 한글 글꼴에 없는 라틴 문자(악센트 문자 등)를 그릴 글꼴. 모두 굵은 꼴이 있다. 없는 이름은 resvg 가 건너뛴다 */
export const LATIN_FONTS = ['Helvetica Neue', 'Arial', 'Segoe UI', 'Noto Sans', 'DejaVu Sans'];

/**
 * 이모지 조각의 글꼴. resvg 는 macOS 의 컬러 이모지(Apple Color Emoji, 비트맵)를 그리지 못해, 글꼴을 모두 훑은 끝에
 * 모든 글자를 상자로 그리는 .LastResort 로 그린다. 훑는 데 줄마다 약 0.17초가 든다(192MB 이모지 글꼴도 읽음).
 * 처음부터 .LastResort 를 주면 같은 그림을 훑지 않고 그린다. 다른 운영체제에는 이 글꼴이 없어 건너뛴다.
 * 그래서 어떤 글꼴로도 그릴 수 없는 글자(emoji 조각)에만 준다. symbol 조각에 주면 실제 기호가 상자가 된다
 */
export const EMOJI_FONTS = ['.LastResort'];

/**
 * 조각의 종류.
 * - base: svg 의 글꼴(한글 글꼴)로 그린다. 한글, 가나, 한자, 키릴, 그리스, 흔한 문장부호와 기호는 한글 글꼴에 있다
 * - latin: ASCII 가 아닌 라틴 문자(é, ñ, ß 등). macOS 의 한글 글꼴에는 거의 없다
 * - emoji: 기본 다국어 평면(BMP) 밖의 그림 모양 글자(😀 🔥), 키캡, 피부색, 국기. 컬러 이모지 글꼴로만 그릴 수 있어
 *   상자로 그려진다
 * - symbol: BMP 안의 그림 모양 글자(⌚ ⚡ ☕), 그리고 고르기 문자(FE0E, FE0F)가 붙은 기호(✔️ ❤️ ⚡︎).
 *   기호 자체가 보통 글꼴에 있는 경우가 많아 대체 글꼴로 실제 기호가 그려진다(없으면 상자). 이모지처럼 따로 떼어
 *   재지만 글꼴은 svg 의 것을 따른다
 */
type Group = 'base' | 'latin' | 'emoji' | 'symbol';

/** 따로 떼어 두는 조각. 대체 글꼴로 그려지므로 ASCII 도 붙이지 않는다 */
const apart = (group: Group | 'neutral'): boolean => group === 'emoji' || group === 'symbol';

export interface Run {
  text: string;
  group: Group;
}

/** 재야 할 조각 하나. 폭은 글자, 글꼴(font-family 목록), 크기, 굵기로 정해진다 */
export interface RunMeasure {
  text: string;
  /** 조각에 줄 font-family. 없으면 svg 의 것을 따른다 */
  fontFamily?: string;
  fontSize: number;
  bold: boolean;
  /** 이모지나 기호 조각인가. 대체 글꼴로 그려지므로 재는 방법이 다르다 */
  emoji: boolean;
}

/**
 * BMP 밖의 그림 모양 글자, 키캡, 피부색, 국기 글자. macOS 의 시스템 글꼴에서 BMP 밖의 그림 모양 글자는 모두
 * 컬러 이모지 글꼴에만 있다(전수 조사). BMP 안의 것은 ⌚ ⚡ ☕ 처럼 기호 글꼴에 있는 것이 섞여 있어 넣지 않는다
 */
const PICTURE = /\p{Emoji_Presentation}/u;
const EMOJI_MARK = /\u20e3|\p{Emoji_Modifier}|\p{Regional_Indicator}/u;
const isEmoji = (grapheme: string): boolean =>
  EMOJI_MARK.test(grapheme) || [...grapheme].some((ch) => ch.codePointAt(0)! > 0xffff && PICTURE.test(ch));
/** BMP 안의 그림 모양 글자와 고르기 문자(VS15 글자 모양, VS16 그림 모양). 이모지가 아니면 symbol 이다 */
const SYMBOL = /\p{Emoji_Presentation}|\ufe0e|\ufe0f/u;
const LATIN = /\p{Script=Latin}/u;
const ASCII = /^[ -~]$/;

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** 글자 묶음(grapheme) 하나의 종류. ASCII 한 글자는 neutral: 이웃 조각에 붙는다 */
function groupOf(grapheme: string): Group | 'neutral' {
  if (isEmoji(grapheme)) return 'emoji';
  if (SYMBOL.test(grapheme)) return 'symbol';
  if (ASCII.test(grapheme)) return 'neutral';
  // 분해형 악센트(e + 결합 문자)처럼 ASCII 바탕에 결합 문자가 붙은 것도 라틴이다
  const base = String.fromCodePoint(grapheme.codePointAt(0)!);
  if (LATIN.test(base)) return 'latin';
  return 'base';
}

/**
 * 종류별 조각으로 나눈다. 글자 묶음 단위로 판정하므로 결합 문자, 키캡, 이음(ZWJ) 이모지는 쪼개지지 않는다.
 * ASCII 는 앞 조각에 붙고, 앞 조각이 없으면 뒤 조각에 붙는다. 다만 이모지와 기호 조각에는 붙지 않는다
 * (이모지 조각은 대체 글꼴로 그려지므로, 공백까지 그 글꼴로 넘기면 폭이 달라진다). 종류가 하나뿐이면 조각도 하나
 */
export function splitRuns(text: string): Run[] {
  const runs: Run[] = [];
  let pending = '';
  const flush = (): void => {
    if (pending) runs.push({ text: pending, group: 'base' });
    pending = '';
  };
  for (const { segment } of segmenter.segment(text)) {
    const group = groupOf(segment);
    const last = runs.at(-1);
    if (group === 'neutral') {
      if (last && !apart(last.group) && !pending) last.text += segment;
      else pending += segment;
    } else if (apart(group)) {
      flush();
      if (runs.at(-1)?.group === group) runs.at(-1)!.text += segment;
      else runs.push({ text: segment, group });
    } else if (last?.group === group && !pending) {
      last.text += segment;
    } else {
      runs.push({ text: pending + segment, group });
      pending = '';
    }
  }
  flush();
  return runs;
}

const unescape = (text: string): string =>
  text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');

/** 글자 내용의 이스케이프. `]]>` 도 안전하도록 > 까지 바꾼다 */
export const escapeText = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * SVG 의 기본 공백 처리(xml:space="default")와 같게 접는다: 줄바꿈은 지우고, 탭은 공백으로, 앞뒤 공백은 지우고,
 * 이어진 공백은 하나로. 나눈 조각에는 앞뒤 공백을 지키라고(preserve) 적으므로, 나누기 전에 미리 접어 둔다.
 * 그래야 나눈 줄도 원래 줄과 같은 글자를 그린다
 */
export const collapseSpaces = (text: string): string =>
  text
    .replace(/[\r\n]/g, '')
    .replace(/\t/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim();

const attr = (attrs: string, name: string): string | undefined =>
  new RegExp(`\\s${name}="([^"]*)"`).exec(attrs)?.[1];
const withoutAttr = (attrs: string, name: string): string =>
  attrs.replace(new RegExp(`\\s${name}="[^"]*"`), '');

const num = (n: number): string => String(Math.round(n * 100) / 100);

/**
 * 한글 글꼴에 없는 글자가 섞인 `<text>` 를 종류별 `<text>` 로 나눈다. 안에 다른 요소가 든 `<text>` 는 건드리지 않는다.
 * - 한글 글꼴로 그릴 글자만 있으면: 그대로 둔다
 * - 라틴 문자만 있으면(한글 글꼴로 그릴 글자가 ASCII 뿐): 나누지 않고 그 `<text>` 에 라틴 글꼴을 준다
 * - 그 밖에는 조각마다 `<text>` 를 만든다. 라틴 조각에는 라틴 글꼴을, 이모지 조각에는 이모지 글꼴을 주고,
 *   나머지(기호 조각 포함)는 svg 의 글꼴을 따른다
 * measure 는 조각들의 폭(px)을 같은 순서로 돌려준다. 모든 줄의 조각을 모아 한 번 부른다
 */
export function splitMixedText(svg: string, measure: (runs: RunMeasure[]) => number[]): string {
  const rootFamily = /^<svg\b[^>]*?\bfont-family="([^"]*)"/.exec(svg)?.[1] ?? 'sans-serif';
  const rootSize = Number(/^<svg\b[^>]*?\bfont-size="([^"]*)"/.exec(svg)?.[1] ?? 16);
  const familyOf = (fonts: string[]): string =>
    `${fonts.map((f) => `'${f}'`).join(', ')}, ${rootFamily}`.replace(/"/g, "'");
  const latinFamily = familyOf(LATIN_FONTS);
  const emojiFamily = familyOf(EMOJI_FONTS);

  interface Job {
    attrs: string;
    runs: Run[];
    measures: RunMeasure[];
  }
  const jobs: Job[] = [];
  let out = svg.replace(/<text\b([^>]*)>([^<]*)<\/text>/g, (match, attrs: string, content: string) => {
    const text = unescape(content);
    const runs = splitRuns(text);
    const groups = new Set(runs.map((r) => r.group));
    if ([...groups].every((group) => group === 'base')) return match;
    if (runs.length === 1 && runs[0]!.group === 'latin') {
      return `<text${attrs} font-family="${latinFamily}">${content}</text>`;
    }
    const fontSize = Number(attr(attrs, 'font-size') ?? rootSize);
    const bold = attr(attrs, 'font-weight') === 'bold';
    const collapsed = splitRuns(collapseSpaces(text));
    const measures = collapsed.map((run) => ({
      text: run.text,
      ...(run.group === 'latin'
        ? { fontFamily: latinFamily }
        : run.group === 'emoji'
          ? { fontFamily: emojiFamily }
          : {}),
      fontSize,
      bold,
      emoji: apart(run.group),
    }));
    jobs.push({ attrs, runs: collapsed, measures });
    // 폭을 모두 잰 뒤에 바꿔 넣는다. 자리표를 남긴다
    return `\u0000${jobs.length - 1}\u0000`;
  });
  if (jobs.length === 0) return out;

  const widths = measure(jobs.flatMap((job) => job.measures));
  let k = 0;
  for (const [index, job] of jobs.entries()) {
    const own = job.runs.map(() => widths[k++] ?? 0);
    const total = own.reduce((a, b) => a + b, 0);
    const x = Number(attr(job.attrs, 'x') ?? 0);
    const anchor = attr(job.attrs, 'text-anchor') ?? 'start';
    let at = anchor === 'middle' ? x - total / 2 : anchor === 'end' ? x - total : x;
    const rest = withoutAttr(withoutAttr(job.attrs, 'x'), 'text-anchor');
    const parts = job.runs.map((run, i) => {
      const family = job.measures[i]!.fontFamily;
      const font = family ? ` font-family="${family}"` : '';
      // 조각 앞뒤의 공백은 기본 규칙으로 지워진다. 잰 폭에는 공백이 들어 있으므로 지키게 한다(이미 접어 둠)
      const part = `<text x="${num(at)}" xml:space="preserve"${rest}${font}>${escapeText(run.text)}</text>`;
      at += own[i]!;
      return part;
    });
    // 글자에 $ 가 있어도 바꿔 넣기 규칙으로 읽히지 않게 함수로 넘긴다
    const group = `<g data-mdv-runs="${job.runs.length}">${parts.join('')}</g>`;
    out = out.replace(`\u0000${index}\u0000`, () => group);
  }
  return out;
}
