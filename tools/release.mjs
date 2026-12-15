/**
 * 판 번호를 한 번에 올린다. 판이 적힌 일곱 파일과 잠금 파일을 바꾸고, 검사와 포장과 배포물 확인을 돌린다.
 * 개발 전용이다(dev-only.json). 릴리스 자체는 main 에 판 번호 태그가 올라가면 GitHub Actions 가 만든다.
 *
 * 실행: npm run release -- <판>      예: npm run release -- 0.1.0-rc.1
 * 종료 코드: 0 성공, 1 바꾼 뒤 검사가 실패함(바뀐 파일은 살펴보도록 남긴다), 2 실행할 수 없는 상태(아무것도 바꾸지 않는다).
 *
 * 순서: dev 에서 브랜치를 따고 이 명령을 돌린다 → 커밋하고 dev 로 PR → 병합 →
 *       npm run publish:main -- --push --tag 로 main 에 올리고 태그를 건다.
 *
 * 판의 첫 자리(major)를 올리려면 설계서를 재검토하고 표시 줄을 새 첫 자리로 고쳐 둔다. 아니면 멈춘다
 * (tools/design-review.mts, docs/workflow.md).
 *
 * 한 번 쓴 번호는 다시 쓰지 않는다. 태그를 올린 뒤 릴리스가 실패하면 그 번호는 버리고 다음 번호로 간다
 * (예: 0.1.0-rc.1 이 실패하면 고쳐서 0.1.0-rc.2). 판 번호 태그는 지우거나 옮길 수 없게 막혀 있다.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkDesignReview } from './design-review.mts';
import { compareVersions, isReleaseVersion, projectVersion, setVersion } from './release/versions.mts';

const root = fileURLToPath(new URL('..', import.meta.url));
const git = (args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const stop = (code, message) => {
  console.error(message);
  process.exit(code);
};

const version = process.argv[2];
if (!version) stop(2, '올릴 판을 준다. 예: npm run release -- 0.1.0-rc.1');
if (version.startsWith('v'))
  stop(2, `${version}: 판 앞에 v 를 붙이지 않는다. Obsidian 은 태그와 판이 같기를 바란다`);
if (!isReleaseVersion(version)) stop(2, `${version} 은 판 꼴이 아니다. 예: 0.1.0, 0.1.0-rc.1`);
const current = projectVersion(root);
if (compareVersions(version, current) <= 0) stop(2, `${version} 은 지금 판 ${current} 보다 커야 한다`);
const design = checkDesignReview(root, current, version);
if (design.length) {
  stop(
    2,
    `판의 첫 자리를 올리려면 설계서를 재검토하고 표시를 고친다 (docs/workflow.md)\n${design.map((line) => `- ${line}`).join('\n')}`,
  );
}

if (git(['status', '--porcelain', '--untracked-files=no']) !== '')
  stop(2, '커밋하지 않은 변경이 있다. 정리한 뒤 다시 실행한다');
const branch = git(['branch', '--show-current']);
if (branch === 'dev' || branch === 'main')
  stop(2, 'dev 에서 브랜치를 따서 실행한다. dev 와 main 에는 직접 커밋하지 않는다');
if (git(['ls-remote', '--tags', 'origin', `refs/tags/${version}`]) !== '') {
  stop(2, `${version} 은 이미 쓴 번호다. 버린 번호도 다시 쓰지 않는다. 다음 번호를 쓴다`);
}

setVersion(root, version);
console.log(`판을 ${current} 에서 ${version} 으로 바꿨다. 검사, 포장, 배포물 확인을 돌린다`);
const run = (command, args) => spawnSync(command, args, { cwd: root, stdio: 'inherit' }).status === 0;
if (
  !run('npm', ['run', 'check']) ||
  !run('npm', ['run', 'package']) ||
  !run('node', ['tools/release/verify.mjs'])
) {
  stop(
    1,
    '검사가 실패했다. 바뀐 판 번호 파일은 살펴보도록 남겨 둔다 (되돌리기: git checkout -- packages package-lock.json)',
  );
}
console.log(`판 ${version} 준비 끝. 다음 할 일:
  1. 커밋하고 dev 로 PR 을 연다
  2. 병합한다
  3. dev 에서 npm run publish:main -- --push --tag 로 main 에 올리고 태그 ${version} 을 건다`);
