/**
 * 그린 결과의 요약. 캡처만으로는 기계가 읽을 수 없는 것(블록 수, 경고)을 화면에 남긴다.
 * 그림이 0개인 것과 다 그리지 못한 것을 성공과 구별하려는 것이다 (R018).
 */
import { BLOCK_SELECTOR, resultOf } from '../../packages/web/src/index';

export interface PreviewWarning {
  line: number;
  ref: string;
  severity: string;
  message: string;
}

export interface PreviewResult {
  done: boolean;
  /** 전용 블록 수 */
  blocks: number;
  /** 그림이 그려진 블록 수 */
  figures: number;
  warnings: PreviewWarning[];
  /** 화면에서 난 예외 */
  errors: string[];
  /** 문서 전체의 높이. 캡처할 크기를 정하는 데 쓴다 */
  height: number;
}

export const RESULT_ID = 'mdv-preview-result';

export function summarize(doc: Document, errors: readonly string[], done: boolean): PreviewResult {
  const wrappers = Array.from(doc.querySelectorAll<HTMLElement>(BLOCK_SELECTOR));
  const warnings: PreviewWarning[] = [];
  for (const wrapper of wrappers) {
    for (const warning of resultOf(wrapper)?.block.warnings ?? []) {
      warnings.push({
        line: warning.line,
        ref: warning.ref,
        severity: warning.severity,
        message: warning.message,
      });
    }
  }
  return {
    done,
    blocks: wrappers.length,
    // 그림은 격리 경계(shadow root) 안에 있어 밖에서 찾을 수 없다. 그림을 담는 자리가 붙었는지로 센다
    figures: wrappers.filter(
      (wrapper) => resultOf(wrapper)?.block.status === 'drawn' && wrapper.querySelector('.mdv-view .mdv-host'),
    ).length,
    warnings,
    errors: [...errors],
    height: Math.ceil(doc.documentElement.scrollHeight),
  };
}

export function publish(doc: Document, result: PreviewResult): void {
  const holder = doc.getElementById(RESULT_ID);
  if (holder) holder.textContent = JSON.stringify(result);
}
