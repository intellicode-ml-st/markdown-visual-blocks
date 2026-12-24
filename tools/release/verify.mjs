/**
 * 릴리스에 붙일 네 파일(release/)을 확인한다. PR 검사와 릴리스 워크플로가 함께 돌린다.
 *
 * 실행: node tools/release/verify.mjs              저장소의 판으로 확인한다
 *       node tools/release/verify.mjs --tag 0.1.0  태그가 저장소의 판과 같은지도 본다
 * 종료 코드: 0 통과, 1 문제가 있음(한 줄씩 출력한다).
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  RELEASE_DIR,
  checkCliPackage,
  checkObsidian,
  checkReleaseDir,
  checkTag,
  checkVsix,
  cliFileName,
  readTgz,
  readZip,
  vsixFileName,
} from './artifacts.mts';
import { projectVersion } from './versions.mts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const dir = join(root, RELEASE_DIR);
const at = process.argv.indexOf('--tag');
const tag = at >= 0 ? process.argv[at + 1] : undefined;

const version = projectVersion(root);
const license = readFileSync(join(root, 'LICENSE'), 'utf8');
const guide = readFileSync(join(root, 'docs', 'guide', 'agents.md'), 'utf8');
const file = (name) => join(dir, name);
const problems = [];
if (at >= 0) problems.push(...(tag ? checkTag(tag, version) : ['--tag 다음에 태그 이름이 없다']));
if (!existsSync(dir)) {
  problems.push(`${RELEASE_DIR}/ 가 없다. npm run package 로 만든다`);
} else {
  problems.push(...checkReleaseDir(readdirSync(dir), version));
  const vsix = file(vsixFileName(version));
  const tgz = file(cliFileName(version));
  if (existsSync(vsix)) problems.push(...checkVsix(readZip(vsix), version, license));
  if (existsSync(tgz)) problems.push(...checkCliPackage(readTgz(tgz), version, license, guide));
  if (existsSync(file('main.js')) && existsSync(file('manifest.json'))) {
    problems.push(
      ...checkObsidian(
        readFileSync(file('main.js'), 'utf8'),
        readFileSync(file('manifest.json'), 'utf8'),
        version,
      ),
    );
  }
}

if (problems.length) {
  console.error(`배포물 확인 실패 (판 ${version}):\n${problems.map((problem) => `- ${problem}`).join('\n')}`);
  process.exit(1);
}
console.log(`배포물 확인 통과 (판 ${version}): ${readdirSync(dir).sort().join(', ')}`);
