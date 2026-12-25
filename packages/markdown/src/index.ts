/**
 * 문서 공통부. Markdown 원문을 다루는 것 중 호스트와 화면을 모르는 것들이다.
 * 어댑터들(VS Code, Obsidian, 명령줄)과 가이드 도구가 함께 쓴다.
 */
export { extendMarkdownIt, LANGUAGE, type HookOptions, type MarkdownItLike } from './hook';
export { findBlocks, type FoundBlock } from './fences';
export { fromAttribute, imageMarkdown, imageNames } from './imageNames';
export { readImageInfo } from './imageSize';
export {
  blockImageName,
  convertedPath,
  imageLink,
  linkBlockImages,
  linkTarget,
  replaceBlocks,
  type BlockReplacement,
  type FigureOutcome,
} from './converted';
export { diagnose, type Diagnosis } from './diagnose';
export { editsWith, fixText, type FixResult, type TextEdit } from './fix';
export { completeAt, type Completion } from './completion';
