/**
 * SVG 를 PNG 로 바꾼다 (@resvg/resvg-js). 변환기가 없으면 undefined.
 * 엔진의 SVG 는 글꼴을 'system-ui, sans-serif' 로만 적는다. 브라우저는 이것을 시스템 글꼴로 풀지만
 * resvg 는 system-ui 를 모르고 sans-serif 는 굵은 꼴이 없는 글꼴로 풀려서 굵은 글자가 굵게 나오지 않는다.
 * 그래서 PNG 를 만들 때만 굵은 꼴이 있는 글꼴 이름을 앞에 붙인다 (없는 이름은 resvg 가 건너뛴다).
 * 엔진의 SVG 출력은 바꾸지 않는다.
 *
 * 남은 한계: resvg 는 글자 하나씩이 아니라 글자 한 덩어리 단위로 글꼴을 고른다. 덩어리 안에 첫 글꼴에 없는
 * 글자(악센트 문자 `é`, 이모지 등)가 하나라도 있으면 덩어리 전체가 굵은 꼴이 없는 sans-serif 로 넘어가
 * 같은 덩어리의 한글도 굵기를 잃는다. 기본 글꼴 중 한글, 악센트 문자, 굵은 꼴을 모두 갖춘 것이 없어
 * 글꼴 순서로는 풀리지 않는다. 고치려면 글자 종류별로 tspan 을 나눠 글꼴을 따로 줘야 한다 (별도 작업).
 */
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

export async function toPng(svg: string, scale: number): Promise<Buffer | undefined> {
  try {
    const { Resvg } = await import('@resvg/resvg-js');
    return new Resvg(withPngFonts(svg), {
      fitTo: { mode: 'zoom', value: scale },
      font: { loadSystemFonts: true },
    })
      .render()
      .asPng();
  } catch {
    return undefined;
  }
}
