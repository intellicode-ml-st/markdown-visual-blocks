/**
 * 설계 검토 관문. 판의 첫 자리(major)를 올리려면 docs 의 설계서(ACAD 산출물 다섯 개)를 재검토하고 갱신해야 한다.
 * 설계서마다 첫 `# ` 제목 바로 아래(빈 줄은 건너뜀)에 표시 줄을 두고, 판 올리기 명령(tools/release.mjs)이
 * 새 첫 자리와 같은지 확인한다. 그 자리의 줄만 표시로 본다. 본문에 같은 꼴의 예시가 있어도 표시로 치지 않는다.
 *
 *   # 제목
 *
 *   > 설계 검토: 판 1.x (2027-03-02)
 *
 * 표시만 바꾸고 내용을 보지 않는 것은 막지 못한다. 실제 검토는 그 PR 의 리뷰가 확인한다(docs/workflow.md).
 * 설계서는 dev 에만 있으므로 이 모듈도 개발 전용이다(dev-only.json).
 *
 * Node 가 형식 표시를 지우고 바로 실행하므로, 지울 수 있는 TypeScript 문법만 쓴다.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** 설계서. 저장소 기준 경로다 */
export const DESIGN_DOCS: readonly string[] = [
  'docs/arch-story.md',
  'docs/architecture-drivers.md',
  'docs/architecture.md',
  'docs/validation-report.md',
  'docs/implementation-plan.md',
];

/** 알림에 보이는 표시 줄의 꼴 */
export const DESIGN_REVIEW_FORMAT = '> 설계 검토: 판 <첫 자리>.x (YYYY-MM-DD)';
const MARK = /^> 설계 검토: 판 (\d+)\.x \(\d{4}-\d{2}-\d{2}\)$/;

/**
 * 표시 줄이 가리키는 첫 자리. 첫 `# ` 제목 다음의 비어 있지 않은 첫 줄이 표시 꼴이 아니면 undefined.
 * 줄 끝의 공백과 CRLF 는 받아 준다.
 */
export function reviewedMajor(text: string): number | undefined {
  const lines = text.split(/\r?\n/).map((line) => line.trimEnd());
  const title = lines.findIndex((line) => line.startsWith('# '));
  if (title < 0) return undefined;
  const mark = lines.slice(title + 1).find((line) => line !== '');
  const match = mark === undefined ? null : MARK.exec(mark);
  return match ? Number(match[1]) : undefined;
}

/** 판의 첫 자리. 판 꼴은 부르는 쪽이 먼저 확인한다 */
const majorOf = (version: string): number => Number(version.split('.')[0]);

/**
 * current 에서 next 로 판을 올려도 되는가. 첫 자리를 올리지 않으면 표시를 보지 않는다.
 * 올리면 설계서마다 표시의 첫 자리가 새 첫 자리와 같아야 한다. 문제를 한 줄씩 돌려주고, 빈 배열이면 통과다.
 */
export function checkDesignReview(root: string, current: string, next: string): string[] {
  const major = majorOf(next);
  if (major <= majorOf(current)) return [];
  const problems: string[] = [];
  for (const file of DESIGN_DOCS) {
    const path = join(root, file);
    if (!existsSync(path)) {
      problems.push(`${file}: 파일이 없다`);
      continue;
    }
    const reviewed = reviewedMajor(readFileSync(path, 'utf8'));
    if (reviewed === undefined)
      problems.push(`${file}: 제목 바로 아래에 설계 검토 표시가 없다. 꼴: ${DESIGN_REVIEW_FORMAT}`);
    else if (reviewed !== major)
      problems.push(`${file}: 설계 검토가 판 ${reviewed}.x 기준이다. ${major}.x 로 재검토한다`);
  }
  return problems;
}
