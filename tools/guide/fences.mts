/**
 * Markdown 의 mdv 울타리 읽기. 가이드를 그리는 것과 같은 markdown-it 으로 읽어, 예제 목록과 가이드에 보이는 블록이
 * 어긋나지 않게 한다. 긴 울타리, 여는 것보다 긴 닫는 줄, 닫는 줄 뒤의 빈칸, 닫는 줄이 없는 울타리(문서 끝까지),
 * 다른 언어 울타리 안의 mdv 울타리를 가이드와 같게 다룬다. 정보 글의 첫 낱말이 mdv 인 울타리만 블록이다.
 *
 * artifact 페이지(tools/artifact, dev 전용)의 fences.mts 와 같은 규칙이다. 이 파일은 main 에도 가므로 그쪽을
 * 가져다 쓰지 않고, 두 쪽이 같은지는 tools/artifact 의 examples.test.ts 와 definitions.test.ts 가 대조한다.
 * 가이드 빌드가 예제를 모을 때와, 플레이그라운드(playground.ts)가 입력이 문서인지 가리고 블록 하나를 감쌀 때 쓴다.
 * 플레이그라운드는 markdown-it 을 원래 묶으므로 더 커지지 않는다. 가이드 페이지(page.ts)에는 묶지 않는다.
 */
import MarkdownIt from 'markdown-it';

export interface MdvFence {
  /** 바로 앞의 ## 또는 ### 제목 */
  heading: string;
  /** 울타리 안의 원문 (끝 줄바꿈 없이) */
  source: string;
}

/** 가이드(render.ts)와 같은 설정. html 을 끄면 HTML 덩어리가 울타리를 삼키지 않는다 */
const md = new MarkdownIt({ html: false, linkify: true });

const isMdv = (info: string): boolean => info.trim().split(/\s+/)[0] === 'mdv';

export function mdvFences(markdown: string): MdvFence[] {
  const tokens = md.parse(markdown, {});
  const found: MdvFence[] = [];
  let heading = '';
  tokens.forEach((token, i) => {
    if (token.type === 'heading_open' && (token.tag === 'h2' || token.tag === 'h3')) {
      heading = tokens[i + 1]?.content.trim() ?? '';
    } else if (token.type === 'fence' && isMdv(token.info)) {
      found.push({ heading, source: token.content.replace(/\n$/, '') });
    }
  });
  return found;
}

/**
 * 글이 Markdown 문서인가(mdv 울타리가 하나라도 있다), 블록 하나의 내용인가. 블록 하나인데 md 본문에 mdv 울타리를
 * 적은 글은 이것만으로는 가를 수 없어 문서로 본다. 블록 하나임을 아는 곳은 fenced 로 감싸 두면 된다
 */
export const isDocument = (text: string): boolean => mdvFences(text).length > 0;

/** 원문 안의 어떤 백틱 줄보다 긴 울타리로 감싼다. 그래서 원문 전체가 블록 하나가 된다 */
export function fenced(source: string): string {
  const longest = Math.max(0, ...[...source.matchAll(/^\s*(`+)/gm)].map((m) => m[1]?.length ?? 0));
  const fence = '`'.repeat(Math.max(3, longest + 1));
  return `${fence}mdv\n${source}\n${fence}\n`;
}
