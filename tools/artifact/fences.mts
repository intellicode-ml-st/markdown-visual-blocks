/**
 * Markdown 의 mdv 울타리 읽기. 가이드를 그리는 markdown-it 으로 읽어, 예제 목록과 가이드에 보이는 블록이
 * 어긋나지 않게 한다. 줄바꿈(CRLF), 인용문과 목록 안의 울타리, 들여쓴 울타리의 앞 빈칸, 닫는 줄이 없는 울타리
 * (문서 끝까지)를 가이드와 같게 다룬다. 정보 글의 첫 낱말이 mdv 인 울타리만 예제다(packages/markdown 의 hook 과 같은 조건).
 *
 * 빌드(예제 목록, 소개)와 페이지(플레이그라운드 입력)가 같이 쓴다. 그래서 빌드가 이 파일도 태그 폴더로 복사해 묶는다.
 * 가져오는 것은 markdown-it 뿐이다.
 */
import MarkdownIt from 'markdown-it';

export interface MdvFence {
  /** 바로 앞의 ## 또는 ### 제목 */
  heading: string;
  /** 울타리 안의 원문 (끝 줄바꿈 없이) */
  source: string;
}

/** 가이드(tools/guide/render.ts)와 같은 설정. html 을 끄면 HTML 덩어리가 울타리를 삼키지 않는다 */
const md = new MarkdownIt({ html: false, linkify: true });

/** 울타리와 그 줄 범위. start 는 여는 줄, end 는 닫는 줄 다음 줄(0부터). 닫는 줄이 없으면 end 는 문서 끝 */
export interface MdvFenceSpan extends MdvFence {
  start: number;
  end: number;
}

/** 언어와 상관없는 울타리. mdv 는 정보 글의 첫 낱말이 mdv 인 것 */
export interface FenceSpan extends MdvFenceSpan {
  mdv: boolean;
}

/** 문서의 모든 울타리(코드 블록). 그 안의 줄은 제목이나 목록이 아니라 글이다 */
export function fenceSpans(markdown: string): FenceSpan[] {
  const tokens = md.parse(markdown, {});
  const found: FenceSpan[] = [];
  let heading = '';
  tokens.forEach((token, i) => {
    if (token.type === 'heading_open' && (token.tag === 'h2' || token.tag === 'h3')) {
      heading = tokens[i + 1]?.content.trim() ?? '';
    } else if (token.type === 'fence') {
      const [start, end] = token.map ?? [0, 0];
      const mdv = token.info.trim().split(/\s+/)[0] === 'mdv';
      found.push({ heading, source: token.content.replace(/\n$/, ''), start, end, mdv });
    }
  });
  return found;
}

export const mdvFenceSpans = (markdown: string): MdvFenceSpan[] =>
  fenceSpans(markdown).flatMap(({ mdv, ...span }) => (mdv ? [span] : []));

export const mdvFences = (markdown: string): MdvFence[] =>
  mdvFenceSpans(markdown).map(({ heading, source }) => ({ heading, source }));

/**
 * 글이 Markdown 문서인가(mdv 울타리가 하나라도 있다), 블록 하나의 내용인가. 가이드와 같은 규칙으로 읽으므로
 * 인용문과 목록 안의 울타리도 센다. 블록 하나인데 md 본문에 mdv 울타리를 적은 글은 이것만으로는 가를 수 없어
 * 문서로 본다. 블록 하나임을 아는 곳은 fenced 로 감싸 두면 된다(withDefinitions 가 그렇게 한다)
 */
export const isDocument = (text: string): boolean => mdvFences(text).length > 0;

/** 원문 안의 어떤 백틱 줄보다 긴 울타리로 감싼다. 그래서 원문 전체가 블록 하나가 된다 */
export function fenced(source: string): string {
  const longest = Math.max(0, ...[...source.matchAll(/^\s*(`+)/gm)].map((m) => m[1]?.length ?? 0));
  const fence = '`'.repeat(Math.max(3, longest + 1));
  return `${fence}mdv\n${source}\n${fence}\n`;
}
