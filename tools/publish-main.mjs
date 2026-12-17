/**
 * dev 의 내용에서 개발 전용인 것(dev-only.json)을 뺀 것을 main 에 커밋 하나로 올린다.
 * main 은 사람이 직접 합치지 않는다. 직접 넣은 커밋은 다음 공개에서 덮어쓰인다.
 *
 * 실행: npm run publish:main            만들고 검사한 뒤 무엇이 바뀌는지만 보인다
 *       npm run publish:main -- --tag   위와 같고, 걸 태그도 미리 확인한다
 *       npm run publish:main -- --push --tag [--notes 파일]
 *                                       검사를 통과하면 main 에 커밋하고 그 커밋에 판 번호 태그(주석 있는 태그)를
 *                                       걸어, main 과 태그를
 *                                       한 번에 올린다(git push --atomic). 원격이 하나라도 거부하면 둘 다
 *                                       올라가지 않는다. 판은 패키지 파일에서 읽는다. 태그가 올라가면
 *                                       GitHub Actions 가 릴리스를 만든다. 주석은 --notes 파일의 내용이고(# 줄도
 *                                       그대로 둔다), 없으면 "MD Visual Block <판>" 이다. 한 번 쓴 번호는 다시
 *                                       쓰지 않으므로, 같은 태그가 원격이나 로컬에 있으면 멈춘다.
 * main 을 공개할 때마다 판을 올린다. 그래서 --push 는 --tag 와 함께만 쓴다. 태그 없이 올리면 이미 공개된
 * 판 번호로 다른 내용이 main 에 올라가므로 멈춘다(docs/workflow.md 1, 2절).
 * 종료 코드: 0 성공(또는 바뀐 것 없음), 1 뺀 결과가 검사를 통과하지 못함 또는 태그를 만들거나 올리지 못함,
 *           2 실행할 수 없는 상태.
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

if (push && !tag) stop(2, 'main 을 공개할 때마다 판을 올리고 태그를 건다. --push 는 --tag 와 함께 쓴다');
if (git(['status', '--porcelain']) !== '') stop(2, '커밋하지 않은 변경이 있다. 정리한 뒤 다시 실행한다');
if (git(['branch', '--show-current']) !== 'dev') stop(2, 'dev 브랜치에서 실행한다');
git(['fetch', '--quiet', 'origin']);
if (git(['rev-parse', 'dev']) !== git(['rev-parse', 'origin/dev'])) stop(2, 'dev 가 원격과 다르다. 먼저 맞춘다');

// 태그를 걸 수 없는 상태면 검사를 돌리기 전에 멈춘다. 늦게 알면 검사 시간만 버린다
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
  // 로컬에만 같은 태그가 있으면(예: 손으로 만든 것) git tag 가 실패해 아무것도 올라가지 않는다.
  // 무엇을 지울지 분명히 알리려고 미리 멈춘다
  if (spawnSync('git', ['rev-parse', '--quiet', '--verify', `refs/tags/${version}`], { cwd: root }).status === 0) {
    stop(2, `태그 ${version} 이 로컬에 이미 있다(원격에는 없다). 무엇인지 확인하고 git tag --delete ${version} 으로 지운 뒤 다시 실행한다`);
  }
  if (notesAt >= 0 && (!notesFile || !existsSync(notesFile)))
    stop(2, `--notes 파일이 없다: ${notesFile ?? ''}`);
  message = notesFile ? readFileSync(notesFile, 'utf8').trim() : `MD Visual Block ${version}`;
}
/**
 * commit 에 판 번호 태그를 만들고(--tag 일 때), refs 와 함께 원격에 한 번에 올린다. 성공하면 true.
 * 태그를 먼저 만들므로 서명 실패 같은 로컬 실패에서는 아무것도 올라가지 않는다. --atomic 이므로 원격이 한 참조라도
 * 거부하면(태그 보호 규칙 등) 아무것도 올라가지 않는다. 그때는 만든 로컬 태그도 지운다. 남기면 다음 실행이 멈춘다.
 */
const publishRefs = (commit, refs, cwd) => {
  if (tag) {
    // verbatim: 주석의 # 줄(Markdown 제목, #42 같은 이슈 번호)을 지우지 않는다. 릴리스 본문에 그대로 들어간다
    const made = spawnSync('git', ['tag', '--annotate', '--cleanup=verbatim', '--message', message, version, commit], {
      cwd: root,
      encoding: 'utf8',
    });
    if (made.status !== 0) {
      console.error(`태그 ${version} 을 만들지 못했다. 아무것도 올리지 않았다\n${made.stderr}`);
      return false;
    }
    refs = [...refs, `refs/tags/${version}`];
  }
  const pushed = spawnSync('git', ['push', '--quiet', '--atomic', 'origin', ...refs], { cwd, encoding: 'utf8' });
  if (pushed.status !== 0) {
    if (tag) spawnSync('git', ['tag', '--delete', version], { cwd: root });
    console.error(`원격이 받지 않았다. 아무것도 올라가지 않았다\n${pushed.stderr}`);
    return false;
  }
  if (tag) {
    console.log(`태그 ${version} 을 ${commit.slice(0, 7)} 에 걸어 올렸다. GitHub Actions 가 릴리스를 만든다`);
    console.log('다음: npm run artifact 로 이 판의 페이지를 만들고 artifact 를 갱신한다 (docs/workflow.md 2절)');
  }
  return true;
};
const tagPlan = () => tag && console.log(`태그 ${version} 을 걸 예정이다. --push 와 함께 실행하면 건다`);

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
    if (tag && !push) tagPlan();
    else if (tag && !publishRefs(git(['rev-parse', 'origin/main']), [], root)) code = 1;
  } else {
    console.log(`main 에서 바뀌는 것 (dev ${source} 기준):\n${changed}`);
    // 뺀 결과가 혼자서도 성립하는지 본다. 빠진 것을 가리키는 곳이 남아 있으면 여기서 드러난다
    const run = (command, args) => spawnSync(command, args, { cwd: work, stdio: 'inherit' }).status === 0;
    const install = existsSync(join(work, 'package-lock.json')) ? ['ci', '--prefer-offline', '--no-audit', '--no-fund'] : ['install'];
    if (!run('npm', install) || !run('npm', ['run', 'check'])) {
      console.error('뺀 결과가 검사를 통과하지 못했다. main 에 올리지 않는다');
      code = 1;
    } else if (!push) {
      console.log('검사 통과. 올리려면 --push --tag 를 붙여 다시 실행한다');
      tagPlan();
    } else {
      git(['commit', '--quiet', '-m', `공개: dev ${source}`], work);
      const commit = git(['rev-parse', 'HEAD'], work);
      if (publishRefs(commit, ['HEAD:main'], work)) console.log(`main 에 올렸다 (${commit.slice(0, 7)})`);
      else code = 1;
    }
  }
} finally {
  spawnSync('git', ['worktree', 'remove', '--force', work], { cwd: root });
  rmSync(work, { recursive: true, force: true });
}
process.exit(code);
