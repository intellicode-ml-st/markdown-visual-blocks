/**
 * 편집기에 보일 진단. 문서의 글에서 전용 블록의 경고를 줄 번호와 함께 모은다.
 * 화면 없이 돈다. 글자 폭을 추정하므로, 넘침처럼 크기에 달린 경고는 미리보기와 다를 수 있다.
 */
import { render, type ImageTable, type Warning } from '@mdv/engine';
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
 * single: 단독 파일(.mdv). 글 전체가 블록 하나다.
 * images: 파일을 읽을 수 있는 쪽(명령줄)이 넘기는 이미지 표. 없는 파일은 null 이고, 그 이미지를 알린다
 */
export function diagnose(text: string, single = false, images?: ImageTable): Diagnosis[] {
  const blocks = single ? [{ id: 'file', source: text, startLine: 1 }] : findBlocks(text);
  if (blocks.length === 0) return [];
  // 문서의 블록은 미리보기에서 보이는 대로 본다. 단독 파일에만 있는 제약은 단독 파일에서만 알린다
  const results = single
    ? render({ blocks, mode: 'standalone', images }).blocks
    : render({ blocks, mode: 'embedded', images }).blocks;
  const seen = new Set<string>();
  const found: Diagnosis[] = [];
  for (const warning of results.flatMap((r): Warning[] => r.warnings)) {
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
