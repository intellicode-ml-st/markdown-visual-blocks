/**
 * 플레이그라운드의 예제 목록. 가이드를 그리는 것과 같은 markdown-it 으로 읽어, 목록과 가이드에 보이는 블록이
 * 어긋나지 않게 한다. 긴 울타리, 여는 것보다 긴 닫는 줄, 닫는 줄 뒤의 빈칸, 닫는 줄이 없는 울타리(문서 끝까지),
 * 다른 언어 울타리 안의 mdv 울타리를 가이드와 같게 다룬다. 정보 글의 첫 낱말이 mdv 인 울타리만 예제다.
 *
 * artifact 페이지(tools/artifact, dev 전용)도 같은 규칙으로 읽는다. 이 파일은 main 에도 가므로 그쪽을 가져다 쓰지
 * 않고, 두 쪽이 같은지는 tools/artifact/examples.test.ts 가 대조한다.
 */
import MarkdownIt from 'markdown-it';

export interface Example {
  /** 바로 앞의 ## 또는 ### 제목. 같은 제목 아래 둘째부터는 '제목 (2)' */
  label: string;
  /** 울타리 안의 원문 (끝 줄바꿈 없이) */
  source: string;
}

/** 예제를 모으는 원고. 저장소 뿌리에서의 경로이고, 이 차례로 목록에 넣는다 */
export const GUIDE_EXAMPLE_FILES = [
  ['docs', 'guide', 'syntax.md'],
  ['examples', '11-authoring.md'],
];

/** 가이드(render.ts)와 같은 설정. html 을 끄면 HTML 덩어리가 울타리를 삼키지 않는다 */
const md = new MarkdownIt({ html: false, linkify: true });

export function examplesOf(markdown: string): Example[] {
  const tokens = md.parse(markdown, {});
  const found: { heading: string; source: string }[] = [];
  let heading = '';
  tokens.forEach((token, i) => {
    if (token.type === 'heading_open' && (token.tag === 'h2' || token.tag === 'h3')) {
      heading = tokens[i + 1]?.content.trim() ?? '';
    } else if (token.type === 'fence' && token.info.trim().split(/\s+/)[0] === 'mdv') {
      found.push({ heading, source: token.content.replace(/\n$/, '') });
    }
  });
  return found.map(({ heading, source }, i) => {
    const nth = found.slice(0, i).filter((f) => f.heading === heading).length;
    return { label: nth ? `${heading} (${nth + 1})` : heading, source };
  });
}
