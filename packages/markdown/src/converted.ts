/**
 * 변환본. 원문은 건드리지 않고 문서 옆에 따로 만든다.
 * 블록 자리를 바꿔 쓰는 일은 여기서 한다. 무엇으로 바꿀지(그림, 이미지 참조)는 부르는 쪽이 정한다.
 */
import type { FoundBlock } from './fences';

/** 변환본의 자리: 문서 옆의 `이름_converted.html` (또는 `.md`). 원문은 건드리지 않는다 */
export function convertedPath(path: string, format: 'html' | 'md' = 'html'): string {
  return `${path.replace(/\.[^./]+$/, '')}_converted.${format}`;
}

/**
 * 블록 이미지의 파일 이름(확장자 없이): `문서이름-mdv-N`. N 은 문서에서 몇 번째 전용 블록인지 (1부터).
 * 블록 이미지 저장, 명령줄의 --image, GitHub용 변환이 같은 이름을 쓴다
 */
export function blockImageName(path: string, number: number): string {
  return `${path.replace(/\.[^./\\]+$/, '')}-mdv-${number}`;
}

/**
 * 이미지 참조의 주소. 경로의 부분마다 인코딩한다.
 * encodeURI 는 #, ?, : 를 남겨 링크가 잘리고, 괄호는 encodeURIComponent 도 남긴다
 */
export function linkTarget(name: string): string {
  return name
    .split('/')
    .map((part) =>
      encodeURIComponent(part).replace(/[()]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`),
    )
    .join('/');
}

/** 이미지 참조 한 줄: `![대체 글](주소)` */
export function imageLink(alt: string, name: string): string {
  return `![${alt.replace(/[[\]]/g, '')}](${linkTarget(name)})`;
}

/** 블록 하나를 어떻게 바꿀지. keep: 원문 코드 블록 그대로. remove: 뺀다. line: 그 한 줄로 바꾼다 */
export type BlockReplacement = { kind: 'keep' } | { kind: 'remove' } | { kind: 'line'; text: string };

/**
 * 블록 자리를 바꿔 쓴 Markdown 을 돌려준다.
 * 바꾼 줄은 앞뒤에 빈 줄을 두고, 인용문이나 목록 안의 블록은 그 앞머리를 지켜 넣는다.
 * 그래서 그 줄이 인용문과 목록 밖으로 빠지지 않고, HTML 한 덩어리로 읽힌다
 */
export function replaceBlocks(
  markdown: string,
  blocks: readonly FoundBlock[],
  decide: (block: FoundBlock, index: number) => BlockReplacement,
): string {
  const lines = markdown.split(/\r?\n/);
  // 뒤에서부터 바꿔야 앞 블록의 줄 번호가 밀리지 않는다
  for (let i = blocks.length - 1; i >= 0; i--) {
    const block = blocks[i]!;
    const replacement = decide(block, i);
    const count = block.close - block.open + 1;
    if (replacement.kind === 'remove') {
      lines.splice(block.open, count);
    } else if (replacement.kind === 'line') {
      const blank = block.rest.trimEnd();
      lines.splice(block.open, count, blank, block.lead + replacement.text, blank);
    }
  }
  return lines.join('\n');
}
