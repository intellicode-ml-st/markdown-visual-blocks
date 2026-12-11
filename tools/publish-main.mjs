/**
 * dev 의 내용에서 개발 전용인 것(dev-only.json)을 뺀 것을 main 에 커밋 하나로 올린다.
 * main 은 사람이 직접 합치지 않는다. 직접 넣은 커밋은 다음 공개에서 덮어쓰인다.
 *
 * 실행: npm run publish:main            만들고 검사한 뒤 무엇이 바뀌는지만 보인다
 *       npm run publish:main -- --push  검사를 통과하면 main 에 커밋하고 원격에 올린다
 * 종료 코드: 0 성공(또는 바뀐 것 없음), 1 뺀 결과가 검사를 통과하지 못함, 2 실행할 수 없는 상태.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const push = process.argv.includes('--push');
const git = (args, cwd = root) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const stop = (code, message) => {
  console.error(message);
  process.exit(code);
};

if (git(['status', '--porcelain']) !== '') stop(2, '커밋하지 않은 변경이 있다. 정리한 뒤 다시 실행한다');
if (git(['branch', '--show-current']) !== 'dev') stop(2, 'dev 브랜치에서 실행한다');
git(['fetch', '--quiet', 'origin']);
if (git(['rev-parse', 'dev']) !== git(['rev-parse', 'origin/dev'])) stop(2, 'dev 가 원격과 다르다. 먼저 맞춘다');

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
    } else {
      git(['commit', '--quiet', '-m', `공개: dev ${source}`], work);
      git(['push', '--quiet', 'origin', 'HEAD:main'], work);
      console.log(`main 에 올렸다 (${git(['rev-parse', '--short', 'HEAD'], work)})`);
    }
  }
} finally {
  spawnSync('git', ['worktree', 'remove', '--force', work], { cwd: root });
  rmSync(work, { recursive: true, force: true });
}
process.exit(code);
