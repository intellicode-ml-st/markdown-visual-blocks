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
