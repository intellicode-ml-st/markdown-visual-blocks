/**
 * 가이드 원고(Markdown)를 HTML 본문으로 바꾼다.
 * 미리보기 연결부를 그대로 써서, 가이드의 예제가 실제 미리보기와 같은 경로로 그려지게 한다.
 */
import { embedSample } from './sample-image';
import MarkdownIt from 'markdown-it';
import { extendMarkdownIt } from '../../packages/markdown/src/index';

export interface Heading {
  level: number;
  text: string;
  id: string;
}

export function renderGuide(source: string): { body: string; headings: Heading[] } {
  const md = extendMarkdownIt(new MarkdownIt({ html: false, linkify: true }));
  const headings: Heading[] = [];
  const tokens = md.parse(source, {});
  tokens.forEach((token, i) => {
    if (token.type !== 'heading_open') return;
    // 목차에 쓰는 글자다. 원문(content)에는 백틱 같은 기호가 남으므로 조각의 글자만 잇는다
    const text = (tokens[i + 1]?.children ?? []).map((child) => child.content).join('');
    const id = `h-${headings.length + 1}`;
    token.attrSet('id', id);
    headings.push({ level: Number(token.tag.slice(1)), text, id });
  });
  return { body: embedSample(md.renderer.render(tokens, md.options, {})), headings };
}
