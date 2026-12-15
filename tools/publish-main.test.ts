import { spawnSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { fixtureRepo, git } from './release-fixture.ts';

let dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  dirs = [];
});

function fixture(version: string): { base: string; origin: string; work: string } {
  const repo = fixtureRepo(version, ['tools/publish-main.mjs', 'tools/release/versions.mts']);
  dirs.push(repo.base);
  return repo;
}

const publish = (work: string, ...args: string[]) =>
  spawnSync(process.execPath, ['tools/publish-main.mjs', ...args], { cwd: work, encoding: 'utf8' });

describe('publish:main --tag', () => {
  it('main 에 올린 커밋에 저장소의 판으로 주석 있는 태그를 걸고 원격에 올린다', () => {
    const { base, origin, work } = fixture('0.0.1');
    const notes = join(base, 'notes.md');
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

  it('같은 태그가 로컬에만 있어도 main 에 올리기 전에 멈춘다', () => {
    // 예: 지난번에 태그를 만든 뒤 원격에 올리지 못한 경우. 올린 뒤에 git tag 에서 멈추면 태그 없는 공개가 남는다
    const { origin, work } = fixture('0.0.1');
    git(work, 'tag', '0.0.1');
    const main = git(origin, 'rev-parse', 'main');
    const result = publish(work, '--push', '--tag');
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/로컬/);
    expect(git(origin, 'rev-parse', 'main')).toBe(main);
    expect(git(origin, 'tag', '-l')).toBe('');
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
