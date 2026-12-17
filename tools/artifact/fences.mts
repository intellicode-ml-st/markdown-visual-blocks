/**
 * Markdown 의 mdv 울타리 읽기. 가이드를 그리는 markdown-it 으로 읽어, 예제 목록과 가이드에 보이는 블록이
 * 어긋나지 않게 한다. 줄바꿈(CRLF), 인용문과 목록 안의 울타리, 들여쓴 울타리의 앞 빈칸, 닫는 줄이 없는 울타리
 * (문서 끝까지)를 가이드와 같게 다룬다. 정보 글의 첫 낱말이 mdv 인 울타리만 예제다(packages/markdown 의 hook 과 같은 조건).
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

export function mdvFences(markdown: string): MdvFence[] {
  const tokens = md.parse(markdown, {});
  const found: MdvFence[] = [];
  let heading = '';
  tokens.forEach((token, i) => {
    if (token.type === 'heading_open' && (token.tag === 'h2' || token.tag === 'h3')) {
      heading = tokens[i + 1]?.content.trim() ?? '';
    } else if (token.type === 'fence' && token.info.trim().split(/\s+/)[0] === 'mdv') {
      found.push({ heading, source: token.content.replace(/\n$/, '') });
    }
  });
  return found;
}
