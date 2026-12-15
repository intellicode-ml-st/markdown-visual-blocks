/**
 * dev 의 내용에서 개발 전용인 것(dev-only.json)을 뺀 것을 main 에 커밋 하나로 올린다.
 * main 은 사람이 직접 합치지 않는다. 직접 넣은 커밋은 다음 공개에서 덮어쓰인다.
 *
 * 실행: npm run publish:main            만들고 검사한 뒤 무엇이 바뀌는지만 보인다
 *       npm run publish:main -- --push  검사를 통과하면 main 에 커밋하고 원격에 올린다
 *       npm run publish:main -- --push --tag [--notes 파일]
 *                                       올린 뒤 그 커밋에 판 번호 태그(주석 있는 태그)를 걸고 원격에 올린다.
 *                                       판은 패키지 파일에서 읽는다. 태그가 올라가면 GitHub Actions 가 릴리스를
 *                                       만든다. 주석은 --notes 파일의 내용이고, 없으면 "MD Visual Block <판>" 이다.
 *                                       한 번 쓴 번호는 다시 쓰지 않으므로, 같은 태그가 원격에 있으면 멈춘다.
 * 종료 코드: 0 성공(또는 바뀐 것 없음), 1 뺀 결과가 검사를 통과하지 못함, 2 실행할 수 없는 상태.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isReleaseVersion, projectVersion } from './release/versions.mts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const push = process.argv.includes('--push');
const tag = process.argv.includes('--tag');
const notesAt = process.argv.indexOf('--notes');
const notesFile = notesAt >= 0 ? process.argv[notesAt + 1] : undefined;
const git = (args, cwd = root) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const stop = (code, message) => {
  console.error(message);
  process.exit(code);
};

if (git(['status', '--porcelain']) !== '') stop(2, '커밋하지 않은 변경이 있다. 정리한 뒤 다시 실행한다');
if (git(['branch', '--show-current']) !== 'dev') stop(2, 'dev 브랜치에서 실행한다');
git(['fetch', '--quiet', 'origin']);
if (git(['rev-parse', 'dev']) !== git(['rev-parse', 'origin/dev'])) stop(2, 'dev 가 원격과 다르다. 먼저 맞춘다');

// 태그를 걸 수 없는 상태면 main 에 올리기 전에 멈춘다. 올린 뒤에 멈추면 태그 없는 공개가 남는다
let version;
let message;
if (tag) {
  version = projectVersion(root);
  if (!isReleaseVersion(version)) stop(2, `저장소의 판 ${version} 이 판 꼴(예: 0.1.0, 0.1.0-rc.1)이 아니다`);
  if (git(['ls-remote', '--tags', 'origin', `refs/tags/${version}`]) !== '') {
    stop(
      2,
      `태그 ${version} 이 원격에 이미 있다. 한 번 쓴 번호는 다시 쓰지 않는다. npm run release 로 다음 번호를 올린다`,
    );
  }
  // 로컬에만 있는 태그(예: 만든 뒤 원격에 올리지 못한 것)가 있으면 main 을 올린 뒤 git tag 에서 멈춘다
  if (spawnSync('git', ['rev-parse', '--quiet', '--verify', `refs/tags/${version}`], { cwd: root }).status === 0) {
    stop(2, `태그 ${version} 이 로컬에 이미 있다(원격에는 없다). 무엇인지 확인하고 git tag --delete ${version} 으로 지운 뒤 다시 실행한다`);
  }
  if (notesAt >= 0 && (!notesFile || !existsSync(notesFile)))
    stop(2, `--notes 파일이 없다: ${notesFile ?? ''}`);
  message = notesFile ? readFileSync(notesFile, 'utf8').trim() : `MD Visual Block ${version}`;
}
/** 공개한 커밋에 판 번호 태그를 걸고 원격에 올린다 */
const tagCommit = (commit) => {
  if (!tag) return;
  if (!push) {
    console.log(`태그 ${version} 을 걸 예정이다. --push 와 함께 실행하면 건다`);
    return;
  }
  git(['tag', '--annotate', '--message', message, version, commit]);
  git(['push', '--quiet', 'origin', `refs/tags/${version}`]);
  console.log(
    `태그 ${version} 을 ${commit.slice(0, 7)} 에 걸고 원격에 올렸다. GitHub Actions 가 릴리스를 만든다`,
  );
};

const { paths, scripts } = JSON.parse(readFileSync(join(root, 'dev-only.json'), 'utf8'));
const source = git(['rev-parse', '--short', 'dev']);
const work = mkdtempSync(join(tmpdir(), 'mdv-publish-'));
let code = 0;
try {
  // 원격의 main 에서 시작한다. 어느 브랜치에도 묶이지 않은 작업 폴더다
  git(['worktree', 'add', '--quiet', '--detach', work, 'origin/main']);
  for (const entry of readdirSync(work)) if (entry !== '.git') rmSync(join(work, entry), { recursive: true, force: true });
  const archive = spawnSync('sh', ['-c', `git archive dev | tar -x -C "${work}"`], { cwd: root, encoding: 'utf8' });
  if (archive.status !== 0) stop(2, `dev 의 내용을 꺼내지 못했다\n${archive.stderr}`);

  for (const path of paths) rmSync(join(work, path), { recursive: true, force: true });
  const manifest = JSON.parse(readFileSync(join(work, 'package.json'), 'utf8'));
  for (const name of scripts) delete manifest.scripts[name];
  writeFileSync(join(work, 'package.json'), JSON.stringify(manifest, null, 2) + '\n');

  git(['add', '-A'], work);
  const changed = git(['status', '--porcelain'], work);
  if (changed === '') {
    console.log('main 에 올릴 변화가 없다');
    tagCommit(git(['rev-parse', 'origin/main']));
  } else {
    console.log(`main 에서 바뀌는 것 (dev ${source} 기준):\n${changed}`);
    // 뺀 결과가 혼자서도 성립하는지 본다. 빠진 것을 가리키는 곳이 남아 있으면 여기서 드러난다
    const run = (command, args) => spawnSync(command, args, { cwd: work, stdio: 'inherit' }).status === 0;
    const install = existsSync(join(work, 'package-lock.json')) ? ['ci', '--prefer-offline', '--no-audit', '--no-fund'] : ['install'];
    if (!run('npm', install) || !run('npm', ['run', 'check'])) {
      console.error('뺀 결과가 검사를 통과하지 못했다. main 에 올리지 않는다');
      code = 1;
    } else if (!push) {
      console.log('검사 통과. 올리려면 --push 를 붙여 다시 실행한다');
      tagCommit('');
    } else {
      git(['commit', '--quiet', '-m', `공개: dev ${source}`], work);
      git(['push', '--quiet', 'origin', 'HEAD:main'], work);
      console.log(`main 에 올렸다 (${git(['rev-parse', '--short', 'HEAD'], work)})`);
      tagCommit(git(['rev-parse', 'HEAD'], work));
    }
  }
} finally {
  spawnSync('git', ['worktree', 'remove', '--force', work], { cwd: root });
  rmSync(work, { recursive: true, force: true });
}
process.exit(code);
