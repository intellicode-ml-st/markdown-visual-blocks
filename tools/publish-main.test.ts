import { spawnSync } from 'node:child_process';
import { chmodSync, rmSync, writeFileSync } from 'node:fs';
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

  it('태그까지 올리면 다음 단계(artifact 갱신)를 안내하고, 미리보기에서는 안내하지 않는다', () => {
    const preview = publish(fixture('0.0.1').work, '--tag');
    expect(preview.status, preview.stderr).toBe(0);
    expect(preview.stdout).not.toMatch(/npm run artifact/);
    const pushed = publish(fixture('0.0.1').work, '--push', '--tag');
    expect(pushed.status, pushed.stderr).toBe(0);
    expect(pushed.stdout).toMatch(/다음: npm run artifact 로 이 판의 페이지를 만들고 artifact 를 갱신한다/);
  }, 60_000);

  it('주석의 # 줄(Markdown 제목, #42 같은 이슈 번호)을 지우지 않는다', () => {
    const { base, origin, work } = fixture('0.0.1');
    const notes = join(base, 'notes.md');
    writeFileSync(notes, '## 바뀐 것\n\n#42 블록 겹침 고침\n- 하나\n');
    const result = publish(work, '--push', '--tag', '--notes', notes);
    expect(result.status, result.stderr).toBe(0);
    expect(git(origin, 'tag', '-l', '--format=%(contents)', '0.0.1')).toBe(
      '## 바뀐 것\n\n#42 블록 겹침 고침\n- 하나',
    );
  }, 60_000);

  // main 과 태그는 함께 올라가거나 함께 안 올라간다. 한쪽만 올라가면 태그 없는 공개가 남는다
  it.each<[string, (repo: { origin: string; work: string }) => void]>([
    [
      '원격이 태그를 거부함 (태그 보호 규칙과 같은 상황)',
      ({ origin }) => {
        // update 훅은 참조마다 따로 판정한다. 한 번에 올리지 않으면 main 만 받아들여진다
        const hook = join(origin, 'hooks', 'update');
        writeFileSync(hook, '#!/bin/sh\ncase "$1" in refs/tags/*) echo "태그 거부" >&2; exit 1 ;; esac\n');
        chmodSync(hook, 0o755);
      },
    ],
    [
      '태그를 만들지 못함 (서명 실패)',
      ({ work }) => {
        git(work, 'config', 'tag.gpgsign', 'true');
        git(work, 'config', 'gpg.program', 'false');
      },
    ],
  ])(
    '%s: main 도 태그도 올라가지 않고, 로컬에도 태그가 남지 않는다',
    (_, breakIt) => {
      const repo = fixture('0.0.1');
      breakIt(repo);
      const main = git(repo.origin, 'rev-parse', 'main');
      const result = publish(repo.work, '--push', '--tag');
      expect(result.status).toBe(1);
      expect(git(repo.origin, 'rev-parse', 'main')).toBe(main);
      expect(git(repo.origin, 'tag', '-l')).toBe('');
      expect(git(repo.work, 'tag', '-l')).toBe('');
    },
    60_000,
  );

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

  it('--tag 없이 --push 하면 main 에 올리기 전에 멈춘다 (공개할 때마다 판을 올린다)', () => {
    const { origin, work } = fixture('0.0.1');
    const main = git(origin, 'rev-parse', 'main');
    const result = publish(work, '--push');
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/--push 는 --tag 와 함께/);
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
