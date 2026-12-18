/**
 * 판의 examples/ 에서 번호 붙은 예제 파일(01-flow.md 같은)을 읽는다. 소개 첫 그림의 예제 참조(- 01-flow 2)가 쓴다.
 * 예제 폴더가 없는 판이면 빈 묶음을 돌려준다. 그러면 참조한 사례는 빌드가 경고를 찍고 뺀다(빌드는 멈추지 않는다).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** 열쇠는 .md 를 뺀 파일 이름(01-flow), 값은 파일 전체 */
export function readExampleFiles(dir: string): Record<string, string> {
  if (!existsSync(dir)) return {};
  return Object.fromEntries(
    readdirSync(dir)
      .filter((name) => /^\d\d-.+\.md$/.test(name))
      .map((name) => [name.replace(/\.md$/, ''), readFileSync(join(dir, name), 'utf8')]),
  );
}

/**
 * 플레이그라운드 예제 목록의 원고. 판의 가이드 빌드(tools/guide/build.mjs)가 모으는 곳과 차례가 같다.
 * 문법 가이드, 그리고 판에 있으면 반복 작성 예제(0.1.0-rc.1 뒤에 생겼다. 문법 가이드가 목록에서 고르라고 안내한다)
 */
export const GUIDE_EXAMPLE_FILES = [
  ['docs', 'guide', 'syntax.md'],
  ['examples', '11-authoring.md'],
];

/** root: 꺼낸 판의 폴더. 있는 원고의 글만 차례대로 */
export function guideExampleSources(root: string): string[] {
  return GUIDE_EXAMPLE_FILES.map((parts) => join(root, ...parts))
    .filter((file) => existsSync(file))
    .map((file) => readFileSync(file, 'utf8'));
}
