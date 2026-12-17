/**
 * 플레이그라운드의 예제 목록. 가이드를 그리는 것과 같은 markdown-it 으로 읽어, 목록과 가이드에 보이는 블록이
 * 어긋나지 않게 한다. 긴 울타리, 여는 것보다 긴 닫는 줄, 닫는 줄 뒤의 빈칸, 닫는 줄이 없는 울타리(문서 끝까지),
 * 다른 언어 울타리 안의 mdv 울타리를 가이드와 같게 다룬다. 정보 글의 첫 낱말이 mdv 인 울타리만 예제다.
 * 예제를 여는 원문은 artifact 의 withDefinitions 에서 정의 덧붙이기만 뺀 것과 같다(감싸는 규칙은 artifact 의 fences.mts).
 *
 * artifact 페이지(tools/artifact, dev 전용)도 같은 규칙으로 읽는다. 이 파일은 main 에도 가므로 그쪽을 가져다 쓰지
 * 않고, 두 쪽이 같은지는 tools/artifact/examples.test.ts 가 대조한다.
 */
import MarkdownIt from 'markdown-it';

export interface Example {
  /** 바로 앞의 ## 또는 ### 제목. 같은 제목 아래 둘째부터는 '제목 (2)' */
  label: string;
  /**
   * 울타리 안의 원문 (끝 줄바꿈 없이). 원문에 mdv 울타리가 있으면(md 본문에 적은 예) 플레이그라운드가 그 원문을
   * 문서로 읽어 바깥 블록을 잃으므로, 안쪽보다 긴 울타리로 감싼 블록 하나짜리 문서로 둔다
   */
  source: string;
}

/** 예제를 모으는 원고. 저장소 뿌리에서의 경로이고, 이 차례로 목록에 넣는다 */
export const GUIDE_EXAMPLE_FILES = [
  ['docs', 'guide', 'syntax.md'],
  ['examples', '11-authoring.md'],
];

/** 가이드(render.ts)와 같은 설정. html 을 끄면 HTML 덩어리가 울타리를 삼키지 않는다 */
const md = new MarkdownIt({ html: false, linkify: true });

const isMdv = (info: string): boolean => info.trim().split(/\s+/)[0] === 'mdv';

/** 글에 mdv 울타리가 하나라도 있으면 문서다 (가이드와 같은 규칙) */
const isDocument = (text: string): boolean =>
  md.parse(text, {}).some((token) => token.type === 'fence' && isMdv(token.info));

/** 원문 안의 어떤 백틱 줄보다 긴 울타리로 감싼다. 그래서 원문 전체가 블록 하나가 된다 */
function fenced(source: string): string {
  const longest = Math.max(0, ...[...source.matchAll(/^\s*(`+)/gm)].map((m) => m[1]?.length ?? 0));
  const fence = '`'.repeat(Math.max(3, longest + 1));
  return `${fence}mdv\n${source}\n${fence}\n`;
}

export function examplesOf(markdown: string): Example[] {
  const tokens = md.parse(markdown, {});
  const found: { heading: string; source: string }[] = [];
  let heading = '';
  tokens.forEach((token, i) => {
    if (token.type === 'heading_open' && (token.tag === 'h2' || token.tag === 'h3')) {
      heading = tokens[i + 1]?.content.trim() ?? '';
    } else if (token.type === 'fence' && isMdv(token.info)) {
      found.push({ heading, source: token.content.replace(/\n$/, '') });
    }
  });
  return found.map(({ heading, source }, i) => {
    const nth = found.slice(0, i).filter((f) => f.heading === heading).length;
    return {
      label: nth ? `${heading} (${nth + 1})` : heading,
      source: isDocument(source) ? fenced(source) : source,
    };
  });
}
