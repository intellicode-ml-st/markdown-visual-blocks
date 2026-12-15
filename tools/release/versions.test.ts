import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ENGINE_SOURCE,
  VERSION_FILES,
  compareVersions,
  isReleaseVersion,
  projectVersion,
  readVersions,
  setVersion,
} from './versions.mjs';

const REPO = fileURLToPath(new URL('../..', import.meta.url));

let dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  dirs = [];
});

/** 판 번호가 든 파일만 같은 경로로 옮긴 임시 저장소 */
function copyFixture(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'mdv-versions-')));
  dirs.push(dir);
  for (const file of [...VERSION_FILES, ENGINE_SOURCE, 'package-lock.json']) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    copyFileSync(join(REPO, file), join(dir, file));
  }
  return dir;
}

/** 저장소의 파일과 임시 저장소의 파일에서 서로 다른 줄의 수 */
function changedLines(file: string, dir: string): number {
  const before = readFileSync(join(REPO, file), 'utf8').split('\n');
  const after = readFileSync(join(dir, file), 'utf8').split('\n');
  expect(after.length, file).toBe(before.length);
  return before.filter((line, i) => line !== after[i]).length;
}

/** 한 파일의 판 줄만 손으로 바꾼다 */
function rewriteVersion(path: string, version: string): void {
  const text = readFileSync(path, 'utf8');
  writeFileSync(path, text.replace(/^( {2}"version": ")[^"]*(")/m, `$1${version}$2`));
}

describe('판 꼴', () => {
  it.each(['0.1.0', '1.2.3', '0.1.0-rc.1', '0.1.0-beta.12', '10.20.30'])('%s 는 받는다', (v) =>
    expect(isReleaseVersion(v)).toBe(true),
  );
  it.each(['v0.1.0', '0.1', '01.0.0', '0.1.0-rc', '0.1.0-RC.1', '0.1.0+build', '0.1.0-rc.01', ''])(
    '%s 는 받지 않는다',
    (v) => expect(isReleaseVersion(v)).toBe(false),
  );
});

describe('판 비교', () => {
  it('정식판이 같은 번호의 예비판보다 크다', () =>
    expect(compareVersions('0.1.0', '0.1.0-rc.2')).toBeGreaterThan(0));
  it('예비판 번호는 수로 비교한다', () =>
    expect(compareVersions('0.1.0-rc.10', '0.1.0-rc.9')).toBeGreaterThan(0));
  it('식별자는 글자순이다', () => expect(compareVersions('0.1.0-beta.5', '0.1.0-rc.1')).toBeLessThan(0));
  it('각 자리는 수로 비교한다', () => expect(compareVersions('0.10.0', '0.9.0')).toBeGreaterThan(0));
  it('같으면 0', () => expect(compareVersions('0.1.0-rc.1', '0.1.0-rc.1')).toBe(0));
});

describe('저장소', () => {
  it('일곱 곳과 잠금 파일의 판이 모두 같다', () => {
    expect(isReleaseVersion(projectVersion(REPO))).toBe(true);
    expect(readVersions(REPO).size).toBe(14);
  });

  it('엔진이 SVG 에 적는 판(ENGINE_VERSION)도 저장소의 판과 같다', () =>
    expect(readVersions(REPO).get(ENGINE_SOURCE)).toBe(projectVersion(REPO)));
});

describe('판 바꾸기', () => {
  it('일곱 파일은 판 줄 하나씩, 잠금 파일은 여섯 줄만 바뀐다', () => {
    const dir = copyFixture();
    setVersion(dir, '9.8.7-rc.1');
    expect(projectVersion(dir)).toBe('9.8.7-rc.1');
    for (const file of VERSION_FILES) expect(changedLines(file, dir), file).toBe(1);
    expect(changedLines('package-lock.json', dir)).toBe(6);
  });

  it('엔진 소스는 ENGINE_VERSION 줄 하나만 바뀐다', () => {
    const dir = copyFixture();
    setVersion(dir, '9.8.7-rc.1');
    expect(changedLines(ENGINE_SOURCE, dir)).toBe(1);
    expect(readFileSync(join(dir, ENGINE_SOURCE), 'utf8')).toContain(
      "export const ENGINE_VERSION = '9.8.7-rc.1';",
    );
  });

  it('엔진 소스의 판만 달라도 그 파일 이름을 대며 멈춘다', () => {
    const dir = copyFixture();
    setVersion(dir, '9.8.7');
    const path = join(dir, ENGINE_SOURCE);
    writeFileSync(
      path,
      readFileSync(path, 'utf8').replace("ENGINE_VERSION = '9.8.7'", "ENGINE_VERSION = '9.8.6'"),
    );
    expect(() => projectVersion(dir)).toThrow(/packages\/engine\/src\/index\.ts: 9\.8\.6/);
  });

  it('한 곳이라도 다르면 그 파일 이름을 대며 멈춘다', () => {
    const dir = copyFixture();
    setVersion(dir, '9.8.7');
    rewriteVersion(join(dir, 'packages/obsidian/manifest.json'), '9.8.6');
    expect(() => projectVersion(dir)).toThrow(/packages\/obsidian\/manifest\.json/);
  });

  it('꼴에 맞지 않는 판으로는 바꾸지 않는다', () => {
    const dir = copyFixture();
    expect(() => setVersion(dir, 'v1.0.0')).toThrow(/v1\.0\.0/);
    expect(projectVersion(dir)).toBe(projectVersion(REPO));
  });
});
