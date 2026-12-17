import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { fixtureRepo, git } from '../release-fixture.ts';

const REPO = fileURLToPath(new URL('../..', import.meta.url));
const BUILD = join(REPO, 'tools/artifact/build.mjs');

let dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  dirs = [];
});

/** 원격에 dev 와 main 이 있는 작은 저장소. 태그는 없다 */
function fixture(): { base: string; work: string; out: string } {
  const repo = fixtureRepo('0.1.0', []);
  dirs.push(repo.base);
  return { base: repo.base, work: repo.work, out: join(repo.base, 'out.html') };
}
const artifact = (work: string, out: string, ...args: string[]) =>
  spawnSync(process.execPath, [BUILD, ...args, '--out', out], { cwd: work, encoding: 'utf8' });

describe('artifact 빌드가 main 의 내용만 쓴다', () => {
  it('태그가 하나도 없으면 멈춘다', () => {
    const { work, out } = fixture();
    const result = artifact(work, out);
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/origin\/main 에 판 번호 태그가 없다/);
    expect(existsSync(out)).toBe(false);
  }, 60_000);

  it('없는 태그면 멈춘다', () => {
    const { work, out } = fixture();
    const result = artifact(work, out, '9.9.9');
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/9\.9\.9 는 origin 의 판 번호 태그가 아니다/);
    expect(existsSync(out)).toBe(false);
  }, 60_000);

  it('로컬에만 있는 태그는 고르지 않는다. 더 새 것이어도, 직접 줘도', () => {
    const { work, out } = fixture();
    git(work, 'tag', '-a', '0.1.0', '-m', '0.1.0', 'origin/main');
    git(work, 'push', '--quiet', 'origin', '0.1.0');
    git(work, 'tag', '-a', '9.9.9', '-m', '로컬에만', 'origin/main');
    const chosen = artifact(work, out);
    // 고른 판을 꺼내는 단계까지 가는지만 본다 (작은 저장소라 묶기에서 멈춘다)
    expect(chosen.stdout).toMatch(/태그 0\.1\.0 를 꺼내/);
    expect(chosen.stdout).not.toMatch(/9\.9\.9/);
    const local = artifact(work, out, '9.9.9');
    expect(local.status).toBe(2);
    expect(local.stderr).toMatch(/9\.9\.9 는 origin 의 판 번호 태그가 아니다/);
    expect(existsSync(out)).toBe(false);
  }, 120_000);

  it('같은 이름의 로컬 태그가 다른 커밋을 가리켜도 origin 의 태그 커밋으로 빌드하고, 로컬 태그는 그대로 둔다', () => {
    const { work, out } = fixture();
    git(work, 'tag', '-a', '0.1.0', '-m', '0.1.0', 'origin/main');
    git(work, 'push', '--quiet', 'origin', '0.1.0');
    const remote = git(work, 'rev-parse', '0.1.0^{commit}');
    git(work, 'tag', '-d', '0.1.0');
    git(work, 'commit', '--quiet', '--allow-empty', '-m', '로컬에만 있는 변경');
    git(work, 'tag', '-a', '0.1.0', '-m', '로컬의 다른 0.1.0');
    const local = git(work, 'rev-parse', '0.1.0^{commit}');
    for (const args of [[], ['0.1.0']]) {
      const result = artifact(work, out, ...args);
      expect(result.stderr).not.toMatch(/받지 못했다/);
      // 고른 판을 꺼내는 단계까지 가는지만 본다 (작은 저장소라 묶기에서 멈춘다)
      expect(result.stdout).toMatch(/태그 0\.1\.0 를 꺼내/);
      expect(result.stdout).toContain(`커밋 ${remote.slice(0, 12)}`);
    }
    expect(git(work, 'rev-parse', '0.1.0^{commit}')).toBe(local);
  }, 120_000);

  it('브랜치 이름은 받지 않는다 (페이지의 판과 소스 주소가 태그가 아니게 된다)', () => {
    const { work, out } = fixture();
    const result = artifact(work, out, 'origin/main');
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/origin\/main 는 origin 의 판 번호 태그가 아니다/);
    expect(existsSync(out)).toBe(false);
  }, 60_000);

  it('main 에 없는 태그(dev 에만 있는 판)면 멈춘다', () => {
    const { work, out } = fixture();
    git(work, 'commit', '--quiet', '--allow-empty', '-m', 'dev 에만 있는 변경');
    git(work, 'tag', '-a', '0.2.0', '-m', '0.2.0');
    git(work, 'push', '--quiet', 'origin', 'dev', '0.2.0');
    const result = artifact(work, out, '0.2.0');
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/태그 0\.2\.0 는 origin\/main 에 없다/);
    expect(existsSync(out)).toBe(false);
  }, 60_000);
});

describe('artifact 빌드 도구는 dev 전용이다', () => {
  it('main 공개에서 빠지도록 등록돼 있다', () => {
    const devOnly = JSON.parse(readFileSync(join(REPO, 'dev-only.json'), 'utf8')) as {
      paths: string[];
      scripts: string[];
    };
    expect(devOnly.paths).toContain('tools/artifact/');
    expect(devOnly.scripts).toContain('artifact');
    const manifest = JSON.parse(readFileSync(join(REPO, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
    };
    expect(manifest.scripts.artifact).toBe('node tools/artifact/build.mjs');
  });
});
