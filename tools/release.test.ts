import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { DESIGN_DOCS } from './design-review.mts';
import { fixtureRepo, git } from './release-fixture.ts';
import { projectVersion, readVersions } from './release/versions.mts';

const REPO = fileURLToPath(new URL('..', import.meta.url));
const release = (cwd: string, ...args: string[]) =>
  spawnSync(process.execPath, ['tools/release.mjs', ...args], { cwd, encoding: 'utf8' });

let dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  dirs = [];
});

// 판을 바꾸기 전에 멈추는 경우만 본다. 바꾸고 검사까지 도는 길은 실제 판 올리기에서 확인한다
describe('판 올리기 명령이 아무것도 바꾸지 않고 멈추는 경우', () => {
  it.each<[string, string[], RegExp]>([
    ['판을 주지 않음', [], /판/],
    ['앞에 v 를 붙임', ['v0.1.0'], /v 를 붙이지 않는다/],
    ['꼴이 틀림', ['0.1'], /판 꼴/],
    ['지금 판과 같음', [projectVersion(REPO)], /지금 판/],
    ['지금 판보다 낮음', ['0.0.0'], /지금 판/],
  ])('%s', (_, args, message) => {
    const before = readVersions(REPO);
    const result = release(REPO, ...args);
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(message);
    expect(readVersions(REPO)).toEqual(before);
  });

  /** 판 올리기 명령만 든 작은 저장소. 원격에 dev 와 main 이 있다 */
  function fixture(): string {
    const { base, work } = fixtureRepo('0.0.1', [
      'tools/release.mjs',
      'tools/release/versions.mts',
      'tools/design-review.mts',
    ]);
    dirs.push(base);
    git(work, 'switch', '--quiet', '--create', 'chore/release');
    return work;
  }
  function expectStopped(work: string, message: RegExp): void {
    const before = readVersions(work);
    const result = release(work, '0.0.2');
    expect(result.status, result.stdout).toBe(2);
    expect(result.stderr).toMatch(message);
    expect(readVersions(work)).toEqual(before);
  }

  it('추적하는 파일에 커밋하지 않은 변경이 있음', () => {
    const work = fixture();
    appendFileSync(join(work, 'package.json'), '\n');
    expectStopped(work, /커밋하지 않은 변경/);
  }, 60_000);

  it('dev 에서 실행함', () => {
    const work = fixture();
    git(work, 'switch', '--quiet', 'dev');
    expectStopped(work, /dev 에서 브랜치를 따서/);
  }, 60_000);

  it('원격에 같은 태그가 있음 (버린 번호 포함)', () => {
    const work = fixture();
    git(work, 'tag', '0.0.2');
    git(work, 'push', '--quiet', 'origin', 'refs/tags/0.0.2');
    git(work, 'tag', '--delete', '0.0.2');
    expectStopped(work, /이미 쓴 번호/);
  }, 60_000);

  it('판의 첫 자리를 올리는데 설계서의 검토 표시가 지난 첫 자리임', () => {
    const work = fixture();
    for (const file of DESIGN_DOCS) {
      mkdirSync(dirname(join(work, file)), { recursive: true });
      writeFileSync(join(work, file), '# 제목\n\n> 설계 검토: 판 0.x (2026-12-15)\n');
    }
    const before = readVersions(work);
    const result = release(work, '1.0.0');
    expect(result.status, result.stdout).toBe(2);
    expect(result.stderr).toMatch(/설계서를 재검토/);
    expect(result.stderr).toContain('docs/architecture.md: 설계 검토가 판 0.x 기준이다');
    expect(readVersions(work)).toEqual(before);
  }, 60_000);
});
