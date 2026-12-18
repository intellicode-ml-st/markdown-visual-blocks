/**
 * 플레이그라운드에서 여는 원문. 예제 목록과, 가이드 쪽 블록의 '직접 고쳐 보기'가 같은 원문을 연다.
 * 울타리는 가이드를 그리는 것과 같은 규칙(fences.mts)으로 읽고, 다른 블록의 정의를 쓰는 블록은 그 정의 블록과
 * 함께 연다(definitions.mts). artifact 페이지(tools/artifact, dev 전용)의 예제 목록과 같은 결과다. 이 파일은
 * main 에도 가므로 그쪽을 가져다 쓰지 않고, 두 쪽이 같은지는 tools/artifact/examples.test.ts 가 대조한다.
 */
import { withDefinitions } from './definitions.mts';
import { mdvFences } from './fences.mts';

export interface Example {
  /** 바로 앞의 ## 또는 ### 제목. 같은 제목 아래 둘째부터는 '제목 (2)' */
  label: string;
  /**
   * 플레이그라운드에 넣을 원문. 보통은 울타리 안의 원문(끝 줄바꿈 없이)이다. 다른 블록의 정의를 쓰면 그 정의 블록과
   * 함께 연 Markdown 문서이고, 원문에 mdv 울타리가 있으면(md 본문에 적은 예) 안쪽보다 긴 울타리로 감싼 문서다.
   * 그대로 열면 플레이그라운드가 안쪽 울타리를 보고 문서로 읽어 바깥 블록을 잃는다
   */
  source: string;
}

/** 예제를 모으는 원고. 저장소 뿌리에서의 경로이고, 이 차례로 목록에 넣는다 */
export const GUIDE_EXAMPLE_FILES = [
  ['docs', 'guide', 'syntax.md'],
  ['examples', '11-authoring.md'],
];

export function examplesOf(markdown: string): Example[] {
  const fences = mdvFences(markdown);
  const all = fences.map((f) => f.source);
  return fences.map(({ heading, source }, i) => {
    const nth = fences.slice(0, i).filter((f) => f.heading === heading).length;
    return { label: nth ? `${heading} (${nth + 1})` : heading, source: withDefinitions(source, all) };
  });
}

/**
 * 가이드 한 쪽에서 '직접 고쳐 보기'가 열 원문. 열쇠는 블록의 원문(끝 줄바꿈 없이), 값은 예제 목록과 같은 연 원문.
 * 그대로 여는 블록은 넣지 않는다. 빌드가 계산해 페이지에 넣으므로 페이지 스크립트는 markdown-it 을 묶지 않는다
 */
export function openedSources(markdown: string): Record<string, string> {
  const all = mdvFences(markdown).map((f) => f.source);
  return Object.fromEntries(
    all.flatMap((source) => {
      const opened = withDefinitions(source, all);
      return opened === source ? [] : [[source, opened]];
    }),
  );
}
