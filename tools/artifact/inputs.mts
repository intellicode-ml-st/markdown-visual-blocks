/**
 * 묶인 입력 검사. artifact 페이지에는 main 의 한 판(태그)의 코드만 들어가야 한다.
 * 빌드는 태그를 임시 폴더에 꺼내 그 안에서 묶으므로, 묶인 파일은 모두 그 폴더 안에 있어야 한다.
 * 밖에 있는 파일이 있으면 dev 체크아웃의 코드(예: node_modules/@mdv 연결이 가리키는 packages)가 섞인 것이다.
 */
import { isAbsolute, relative, resolve, sep } from 'node:path';
import type { Metafile } from '../../packages/third-party-notices.mts';

/** 빌드가 뺀 파일 자리. 내용이 들어가지 않는다 */
const DISABLED = '(disabled):';

/** 묶인 입력 가운데 workDir 밖에 있는 것. metafile 의 경로는 workDir 기준이다 */
export function outsideInputs(metafile: Metafile, workDir: string): string[] {
  const outside = new Set<string>();
  for (const output of Object.values(metafile.outputs)) {
    for (const input of Object.keys(output.inputs)) {
      if (input.startsWith(DISABLED)) continue;
      const path = relative(workDir, resolve(workDir, input));
      if (path === '..' || path.startsWith(`..${sep}`) || isAbsolute(path)) outside.add(input);
    }
  }
  return [...outside].sort();
}
