import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { WORKSPACES } from './release/versions.mjs';

const REPO = fileURLToPath(new URL('..', import.meta.url));

let dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  dirs = [];
});

const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
function write(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

/**
 * 원격(bare 저장소)과, 그것을 받은 작은 저장소. dev 와 main 이 원격에 있다.
 * 맨 위 package.json 에 외부 의존성이 없어 네트워크 없이 설치되고, 검사(check)는 바로 통과한다.
 */
function fixture(version: string): { origin: string; work: string } {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'mdv-publish-')));
  dirs.push(base);
  const origin = join(base, 'origin.git');
  const work = join(base, 'work');
  git(base, 'init', '--quiet', '--bare', origin);
  git(base, 'init', '--quiet', '--initial-branch', 'dev', work);
  for (const [key, value] of [
    ['user.name', 'test'],
    ['user.email', 'test@example.com'],
    ['commit.gpgsign', 'false'],
    ['tag.gpgsign', 'false'],
  ]) {
    git(work, 'config', key!, value!);
  }
  for (const file of ['tools/publish-main.mjs', 'tools/release/versions.mts']) {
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
  execFileSync('npm', ['install', '--package-lock-only', '--offline', '--no-audit', '--no-fund'], {
    cwd: work,
  });
  git(work, 'add', '-A');
  git(work, 'commit', '--quiet', '-m', '처음');
  git(work, 'remote', 'add', 'origin', origin);
  git(work, 'push', '--quiet', 'origin', 'dev', 'dev:main');
  return { origin, work };
}

const publish = (work: string, ...args: string[]) =>
  spawnSync(process.execPath, ['tools/publish-main.mjs', ...args], { cwd: work, encoding: 'utf8' });

describe('publish:main --tag', () => {
  it('main 에 올린 커밋에 저장소의 판으로 주석 있는 태그를 걸고 원격에 올린다', () => {
    const { origin, work } = fixture('0.0.1');
    const notes = join(dirname(work), 'notes.md');
    writeFileSync(notes, '첫 예비판\n\n- 무엇이 바뀌었나\n');
    const result = publish(work, '--push', '--tag', '--notes', notes);
    expect(result.status, result.stderr).toBe(0);
    expect(git(origin, 'rev-parse', '0.0.1^{commit}')).toBe(git(origin, 'rev-parse', 'main'));
    expect(git(origin, 'cat-file', '-t', '0.0.1')).toBe('tag');
    expect(git(origin, 'tag', '-l', '--format=%(contents)', '0.0.1')).toBe('첫 예비판\n\n- 무엇이 바뀌었나');
  }, 60_000);

  it('같은 태그가 원격에 이미 있으면 main 에 올리기 전에 멈춘다', () => {
    const { origin, work } = fixture('0.0.1');
    expect(publish(work, '--push', '--tag').status).toBe(0);
    expect(git(origin, 'tag', '-l', '--format=%(contents)', '0.0.1')).toBe('MD Visual Block 0.0.1');
    const main = git(origin, 'rev-parse', 'main');
    const again = publish(work, '--push', '--tag');
    expect(again.status).toBe(2);
    expect(again.stderr).toMatch(/이미/);
    expect(git(origin, 'rev-parse', 'main')).toBe(main);
  }, 60_000);

  it('판이 판 꼴이 아니면 main 에 올리기 전에 멈춘다', () => {
    const { origin, work } = fixture('0.0.1-RC');
    const main = git(origin, 'rev-parse', 'main');
    const result = publish(work, '--push', '--tag');
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/0\.0\.1-RC/);
    expect(git(origin, 'rev-parse', 'main')).toBe(main);
    expect(git(origin, 'tag', '-l')).toBe('');
  }, 60_000);

  it('주석 파일이 없으면 main 에 올리기 전에 멈춘다', () => {
    const { origin, work } = fixture('0.0.1');
    const main = git(origin, 'rev-parse', 'main');
    const result = publish(work, '--push', '--tag', '--notes', join(work, '없는 파일.md'));
    expect(result.status).toBe(2);
    expect(git(origin, 'rev-parse', 'main')).toBe(main);
  }, 60_000);
});
