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
    expect(result.stderr).toMatch(/origin\/main 에 태그가 없다/);
    expect(existsSync(out)).toBe(false);
  }, 60_000);

  it('없는 태그면 멈춘다', () => {
    const { work, out } = fixture();
    const result = artifact(work, out, '9.9.9');
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/태그 9\.9\.9 가 없다/);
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
