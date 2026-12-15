import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WORKSPACES } from './release/versions.mts';

const REPO = fileURLToPath(new URL('..', import.meta.url));

export const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

function write(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

/**
 * 판 번호 도구를 시험할 작은 저장소. 원격(bare 저장소)에 dev 와 main 이 있다.
 * copies 는 저장소에서 같은 경로로 복사해 올 파일이다(시험할 스크립트와 그것이 가져오는 모듈).
 * 맨 위 package.json 에 외부 의존성이 없어 네트워크 없이 설치되고, 검사(check)는 바로 통과한다.
 * base 폴더를 지우는 것은 부르는 쪽이 한다.
 */
export function fixtureRepo(
  version: string,
  copies: string[],
): { base: string; origin: string; work: string } {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'mdv-fixture-')));
  const origin = join(base, 'origin.git');
  const work = join(base, 'work');
  git(base, 'init', '--quiet', '--bare', origin);
  git(base, 'init', '--quiet', '--initial-branch', 'dev', work);
  // 사용자의 전역 설정(서명 등)에 흔들리지 않게 한다
  for (const [key, value] of [
    ['user.name', 'test'],
    ['user.email', 'test@example.com'],
    ['commit.gpgsign', 'false'],
    ['tag.gpgsign', 'false'],
  ] as const) {
    git(work, 'config', key, value);
  }
  for (const file of copies) {
    mkdirSync(dirname(join(work, file)), { recursive: true });
    copyFileSync(join(REPO, file), join(work, file));
  }
  write(join(work, 'dev-only.json'), JSON.stringify({ paths: ['dev-only.json'], scripts: [] }));
  write(
    join(work, 'package.json'),
    JSON.stringify({
      name: 'fixture',
      private: true,
      workspaces: ['packages/*'],
      scripts: { check: 'node -e 0' },
    }),
  );
  for (const workspace of WORKSPACES) {
    write(
      join(work, workspace, 'package.json'),
      JSON.stringify({ name: `fixture-${workspace.split('/')[1]}`, version }, null, 2),
    );
  }
  write(join(work, 'packages/obsidian/manifest.json'), JSON.stringify({ id: 'mdv', version }, null, 2));
  write(join(work, 'packages/engine/src/index.ts'), `export const ENGINE_VERSION = '${version}';\n`);
  execFileSync('npm', ['install', '--package-lock-only', '--offline', '--no-audit', '--no-fund'], {
    cwd: work,
  });
  git(work, 'add', '-A');
  git(work, 'commit', '--quiet', '-m', '처음');
  git(work, 'remote', 'add', 'origin', origin);
  git(work, 'push', '--quiet', 'origin', 'dev', 'dev:main');
  return { base, origin, work };
}
