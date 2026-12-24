/**
 * 편집기에 보일 진단. 문서의 글에서 전용 블록의 경고를 줄 번호와 함께 모은다.
 * 화면 없이 돈다. 글자 폭을 추정하므로, 넘침처럼 크기에 달린 경고는 미리보기와 다를 수 있다.
 */
import { findSlots, makeWarning, render, type ImageTable, type Warning } from '@mdv/engine';
import { findBlocks } from './fences';

export interface Diagnosis {
  /** 문서 기준 줄 번호 (1부터) */
  line: number;
  /** 진단 번호. 예: MDV1004 */
  ref: string;
  message: string;
  /** 그림을 그리지 못하게 하는 오류인가 */
  fatal: boolean;
}

/** 편집기가 알 수 없는 것에 달린 경고. 파일을 읽어야 아는 것이라, 이미지 표를 받지 않으면 알리지 않는다 */
const UNKNOWABLE = new Set(['image-not-found']);

/**
 * 문서에서 표에 null 로 적힌(없는) 이미지. 엔진에 표를 넘기지 않고 여기서 찾는다.
 * 엔진은 정의 블록에서 온 것의 경고를 "정의 블록을 볼 것" 한 줄로 묶는데, 없는 파일은 값을 적은 블록에 있어
 * 어느 파일인지 알 수 없게 된다. 그래서 정의에 바로 적은 경로는 정의의 줄에, 채운 경로는 부르는 블록의 줄에 알린다
 */
function missingImages(blocks: ReturnType<typeof findBlocks>, images: ImageTable): Warning[] {
  const slots = findSlots(blocks)
    .map((slot) => ({ ...slot, source: slot.source.trim() }))
    .filter((slot) => slot.kind === 'image' && images[slot.source] === null);
  const ownerOf = (line: number) => blocks.filter((block) => block.startLine <= line).at(-1)!;
  const isOwn = (slot: (typeof slots)[number]): boolean => ownerOf(slot.line).id === slot.blockId;
  const own = slots.filter(isOwn);
  const filled = slots.filter(
    (slot) => !isOwn(slot) && !own.some((o) => o.line === slot.line && o.source === slot.source),
  );
  return [
    ...own.map((slot) => makeWarning('image-not-found', slot.line, slot.source)),
    ...filled.map((slot) =>
      makeWarning(
        'image-not-found',
        blocks.find((block) => block.id === slot.blockId)!.startLine,
        slot.source,
      ),
    ),
  ];
}

/**
 * single: 단독 파일(.mdv). 글 전체가 블록 하나다.
 * images: 파일을 읽을 수 있는 쪽(명령줄)이 넘기는 이미지 표. 없는 파일은 null 이고, 그 이미지를 알린다.
 * 단독 파일에서는 그림에 넣을 이미지의 표라서, 있는 이미지도 모두 담아야 한다. 표에 없으면 없는 것으로 본다
 */
export function diagnose(text: string, single = false, images?: ImageTable): Diagnosis[] {
  // 문서의 블록은 미리보기에서 보이는 대로 본다. 단독 파일에만 있는 제약은 단독 파일에서만 알린다
  let warnings: Warning[];
  if (single) {
    const blocks = [{ id: 'file', source: text, startLine: 1 }];
    warnings = render({ blocks, mode: 'standalone', images }).blocks.flatMap((r) => r.warnings);
  } else {
    const blocks = findBlocks(text);
    if (blocks.length === 0) return [];
    warnings = render({ blocks, mode: 'embedded' }).blocks.flatMap((r) => r.warnings);
    if (images) warnings.push(...missingImages(blocks, images));
  }
  const seen = new Set<string>();
  const found: Diagnosis[] = [];
  for (const warning of warnings) {
    if (!images && UNKNOWABLE.has(warning.code)) continue;
    const key = `${warning.line}:${warning.ref}:${warning.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    found.push({
      line: Math.max(1, warning.line),
      ref: warning.ref,
      message: warning.message,
      fatal: warning.severity === 'fatal',
    });
  }
  return found.sort((a, b) => a.line - b.line);
}
