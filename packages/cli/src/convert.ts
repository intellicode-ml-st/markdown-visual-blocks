/**
 * 명령줄의 문서 변환. 화면 없이 돈다: 글자 폭은 추정하고, 같은 입력에는 어느 PC 에서나 같은 결과를 낸다.
 * 파일을 읽고 쓰지 않는다. 글자를 받아 글자를 돌려준다. 파일은 main.ts 가 맡는다.
 */
import { findSlots, formatWarning, render, type ImageTable } from '@mdv/engine';
import { findBlocks, type FoundBlock } from '@mdv/markdown';

export type Format = 'html' | 'md';

export interface Converted {
  /** html: 본문을 HTML 로 바꾸기 전의 Markdown 과 끼워 넣을 그림들. md: 완성된 Markdown */
  markdown: string;
  /** html 형식에서 자리 표시를 그림으로 바꾼다. md 형식에서는 받은 것을 그대로 돌려준다 */
  finish: (body: string) => string;
  warnings: string[];
  /** 그림으로 바뀐 블록 수 */
  figures: number;
  /** 이미지 참조로 바꿨을 때, 따로 저장할 그림들. number 는 문서에서 몇 번째 전용 블록인지 (1부터) */
  images: { number: number; svg: string }[];
}

/** 블록들이 쓰는 로컬 이미지의 경로. main.ts 가 읽어서 표로 만들어 넘긴다 */
export function imagePaths(markdown: string, single = false): string[] {
  const paths = new Set<string>();
  const blocks = single ? [{ id: 'file', source: markdown, startLine: 1 }] : findBlocks(markdown);
  for (const slot of findSlots(blocks)) {
    const source = slot.source.trim();
    if (slot.kind === 'image' && !/^https?:\/\//i.test(source)) paths.add(source);
  }
  return [...paths];
}

const mark = (index: number): string => `<!--mdv-figure-${index}-->`;

/** 이미지 참조의 주소. 빈칸과 괄호가 있어도 Markdown 의 링크가 끊기지 않게 한다 */
// 경로의 부분마다 인코딩한다. encodeURI 는 #, ?, : 를 남겨 링크가 잘린다. 괄호는 encodeURIComponent 도 남긴다
export const linkTarget = (name: string): string =>
  name
    .split('/')
    .map((part) =>
      encodeURIComponent(part).replace(/[()]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`),
    )
    .join('/');

/**
 * imageName: md 형식에서, 그림을 문서에 넣지 않고 이미지 파일의 참조로 바꾼다.
 * 블록 번호를 받아 그 파일의 이름(문서에서 본 상대 경로)을 돌려준다. 저장할 그림은 images 로 돌려준다.
 * Markdown 안의 SVG 를 지우는 곳(GitHub 등)에 올릴 때 쓴다
 */
export function convertMarkdown(
  markdown: string,
  format: Format,
  images: ImageTable = {},
  imageName?: (number: number) => string,
): Converted {
  const linked = format === 'md' ? imageName : undefined;
  const saved: Converted['images'] = [];
  const blocks: FoundBlock[] = findBlocks(markdown);
  const results = render({ blocks, mode: 'standalone', document: true, images }).blocks;
  const lines = markdown.split(/\r?\n/);
  const figures = new Map<number, string>();
  const warnings: string[] = [];

  // 뒤에서부터 바꿔야 앞 블록의 줄 번호가 밀리지 않는다
  for (let i = blocks.length - 1; i >= 0; i--) {
    const block = blocks[i]!;
    const result = results[i];
    if (!result) continue;
    warnings.unshift(...result.warnings.map(formatWarning));
    const count = block.close - block.open + 1;
    if (result.status === 'hidden') {
      lines.splice(block.open, count);
    } else if (result.status === 'drawn' && result.svg) {
      // 한 줄로 만든다. 빈 줄이 끼면 Markdown 이 HTML 덩어리를 거기서 끊는다
      const figure = `<div class="mdv-figure">${result.svg.replace(/\s*\n\s*/g, ' ')}</div>`;
      figures.set(i, figure);
      // 인용문이나 목록 안의 블록은 그 앞머리를 지켜 넣는다. 그림이 인용문과 목록 밖으로 빠지지 않는다
      const blank = block.rest.trimEnd();
      if (linked) saved.unshift({ number: i + 1, svg: result.svg });
      const body = linked
        ? `![그림 ${i + 1}](${linkTarget(linked(i + 1))})`
        : format === 'md'
          ? figure
          : mark(i);
      lines.splice(block.open, count, blank, block.lead + body, blank);
    }
    // 그리지 못한 블록은 원문 코드 블록으로 남는다
  }

  return {
    markdown: lines.join('\n'),
    finish: (body) =>
      format === 'md'
        ? body
        : body.replace(/<!--mdv-figure-(\d+)-->/g, (all, n: string) => figures.get(Number(n)) ?? all),
    warnings,
    figures: figures.size,
    images: saved,
  };
}

/** 이미지로 저장할 블록 하나 */
export interface BlockImage {
  /** 문서에서 몇 번째 전용 블록인지 (1부터). 파일 이름의 번호다 */
  number: number;
  /** 여는 울타리와 닫는 울타리의 줄 (1부터). --line 으로 고를 때 쓴다 */
  from: number;
  to: number;
  /** 그림. 그려지지 않은 블록(설정, 숨김, 실패)에는 없다 */
  svg?: string;
  width: number;
  height: number;
  warnings: string[];
}

/**
 * 블록마다 그림 한 장을 만든다. 문서의 정의, 사용, 설정이 적용된다.
 * single: 단독 파일(.mdv). 글 전체가 블록 하나다
 */
export function renderImages(text: string, images: ImageTable = {}, single = false): BlockImage[] {
  const total = text.split(/\r?\n/).length;
  const blocks = single
    ? [{ id: 'file', source: text, startLine: 1, open: 0, close: total - 1 }]
    : findBlocks(text);
  const results = render({
    blocks,
    mode: 'standalone',
    ...(single ? {} : { document: true }),
    images,
  }).blocks;
  return blocks.map((block, i) => {
    const result = results[i];
    return {
      number: i + 1,
      from: block.open + 1,
      to: block.close + 1,
      ...(result?.status === 'drawn' && result.svg ? { svg: result.svg } : {}),
      width: result?.width ?? 0,
      height: result?.height ?? 0,
      warnings: (result?.warnings ?? []).map(formatWarning),
    };
  });
}

/** 고른 블록만 남긴다. numbers: 블록 번호들. line: 그 줄이 든 블록. 둘 다 없으면 전부 */
export function pickBlocks(all: BlockImage[], numbers: number[], line?: number): BlockImage[] {
  if (numbers.length === 0 && line === undefined) return all;
  return all.filter(
    (b) => numbers.includes(b.number) || (line !== undefined && line >= b.from && line <= b.to),
  );
}
